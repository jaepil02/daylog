"use client";

// 태스크 변이 래퍼 — mock api.ts의 createTask·updateTask·deleteTask·moveTask 를
// Supabase 실연동으로 재구현. 컴포넌트 호출부는 무변경(동일 이름·시그니처).
// 검증 문구는 mock 재사용, 최종 무결성은 DB CHECK/RLS 가 강제한다.
// completed_at 은 sync_completed_at 트리거가 자동 처리하므로 여기서 다루지 않는다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { getQueryClient, invalidateAll } from "@/lib/query/provider";
import { dbToTask, taskStatusToDb } from "@/lib/data/mappers";
import { refineTeamError } from "@/lib/data/mutations/team";
import { qk } from "@/lib/data/keys";
import { dueAtToLocalParts } from "@/lib/time";
import type { TablesUpdate } from "@/lib/supabase/types";
import {
  ApiError,
  type Task,
  type TaskDifficulty,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/types";

function validationError(message: string): ApiError {
  return new ApiError("common.validation_failed", 400, message);
}

/** 난이도는 1~5 정수(DB CHECK가 최종 강제) — 경계 밖 값은 왕복 전에 잘라낸다 */
function assertDifficulty(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw validationError("난이도는 1~5 사이의 정수여야 합니다.");
  }
}

/**
 * 팀 확장 에러 오버라이드 (docs/06_api/12_team.md "5. reassignTask" 산출 경로).
 *
 * 연결 기록이 있는 태스크의 담당자를 직접 UPDATE하면 복합 FK
 * work_log_entries(user_id, task_id) → tasks(user_id, id) 위반으로 23503이 난다. 기본 매핑은
 * common.invalid_reference/422지만 이 제약에 한해 **team.reassign_blocked/409**로 좁힌다 —
 * "입력이 틀렸다"가 아니라 "reassign_task RPC로 이관하라"는 절차 충돌 신호이기 때문이다.
 * 그 밖의 23503(category_id·team_id FK 등)은 기본값을 그대로 쓴다.
 *
 * 제약명은 신 스키마 기준 **work_log_entries_task_fk**다(db_migration/0050_work_logs.sql —
 * 기록이 슬롯 + 항목 두 테이블로 갈리면서 복합 FK가 항목 쪽으로 내려갔다).
 * task_issues도 같은 축의 복합 FK(task_issues_task_fk)를 갖고 ON UPDATE가 NO ACTION이라
 * 이슈가 달린 태스크의 담당자 직접 변경도 같은 절차 충돌로 거부된다(0510 ④ 주석) — 함께 좁힌다.
 *
 * 컬럼 가드(difficulty·user_id·team_id·start_date·due_at)의
 * team.field_locked는 트리거가 RAISE로 코드를 실어 보내므로 별도 오버라이드 없이 전달되고,
 * 상태·문안만 refineTeamError가 채운다.
 */
const REASSIGN_BLOCKED = () =>
  new ApiError(
    "team.reassign_blocked",
    409,
    "연결된 업무 기록이 있어 담당자를 직접 바꿀 수 없습니다. 담당자 재지정 기능을 사용해 주세요.",
  );

const TASK_TEAM_OVERRIDE = {
  byConstraint: {
    work_log_entries_task_fk: REASSIGN_BLOCKED,
    task_issues_task_fk: REASSIGN_BLOCKED,
  },
} as const;

/** 대상 status 컬럼의 sort_key 초기값 = 최대 + 1000 (없으면 1000).
 *  캐시된 useTasks 데이터가 있으면 그것으로, 없으면 select max 로 계산한다.
 *  DB 조회는 도메인 PLANNED가 아니라 DB TODO로 대조해야 하므로 taskStatusToDb를 거친다. */
async function nextSortKey(status: TaskStatus): Promise<number> {
  const cached = getQueryClient()?.getQueryData<Task[]>(qk.tasks);
  if (cached) {
    const keys = cached
      .filter((t) => t.status === status)
      .map((t) => t.sortKey);
    return (keys.length ? Math.max(...keys) : 0) + 1000;
  }
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("sort_key")
    .eq("status", taskStatusToDb(status))
    .order("sort_key", { ascending: false })
    .limit(1);
  if (error) throw toApiError(error);
  const max = data && data.length ? Number(data[0].sort_key) : 0;
  return max + 1000;
}

export async function createTask(input: {
  title: string;
  /**
   * 소속 팀 — **필수**다. 개인 태스크가 폐지되면서 tasks.team_id가 NOT NULL이 되었고
   * (db_migration/0040_tasks_team_required_fix.sql), team_id를 채우는 트리거가 없다
   * (종전 tasks_team_default는 신 스키마에 존재하지 않는다 — 0300·0310 전수 확인).
   * RLS tasks_insert가 "team_id ∈ 내 리딩 팀 OR admin"까지 함께 요구하므로
   * (0210_tasks_insert_team_required_fix.sql) 호출부는 리더·admin이 고른 팀 uuid를 넘긴다.
   */
  teamId: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  /**
   * 마감 시각 — ISO timestamptz(정시). 화면의 "날짜 + 시" 선택은 호출부가
   * time.localDueToUtc(date, hour)로 환산해 넘긴다. 날짜 문자열을 그대로 넣지 않는다.
   */
  dueAt?: string | null;
  description?: string | null;
  /**
   * 담당자(assignee) — 생략하면 본인. 리더가 팀원 uuid를 지정하면 팀 할당 생성이 된다
   * (F-TEAM-03·REQ-TEAM-06). created_by는 컬럼 DEFAULT auth.uid()가 채운다 —
   * 클라이언트 값을 신뢰하지 않으며 RLS가 created_by = auth.uid()를 함께 강제한다.
   * 담당자의 그 팀 소속 검증은 tasks_column_guard ②가 team.not_member로 끊는다.
   */
  userId?: string;
  /**
   * 난이도 1~5(효율 v6 태스크 2축의 난이도 가중 입력, F-TEAM-05). 생략하면 컬럼 DEFAULT 3.
   *
   * 신 스키마에는 비리더의 값을 되돌리는 강제 초기화 분기가 없다 —
   * tasks_insert 정책이 리더·admin 단일 분기라 팀원의 INSERT 자체가 정책 단계에서 거부되고,
   * 도달 불가 분기를 남기지 않는다는 판단으로 가드에서 제거됐다(0300 §5 주석).
   */
  difficulty?: TaskDifficulty;
  /**
   * 실행 축 귀속(D-30) — 생략·null이면 사내·간접 업무. 지정 시 tasks_column_guard ②가
   * 발행자의 PM/PL·admin 여부(project.field_locked)와 담당자의 프로젝트 멤버 여부
   * (project.not_member)를 최종 강제한다. UI는 그 조건을 셀렉트 후보에서 선반영한다.
   */
  projectId?: string | null;
  /**
   * 마일스톤 연결(D-31 · F-MS-06). 생략·null이면 마일스톤 없음. tasks_milestone_guard가
   * projectId와 같은 프로젝트의 마일스톤인지 강제한다(project.milestone_mismatch/422) —
   * UI는 projectId가 바뀌면 이 값을 함께 비워 교차 프로젝트 잔존값을 만들지 않는다.
   */
  milestoneId?: string | null;
}): Promise<Task> {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 100) {
    throw validationError("제목은 1~100자여야 합니다.");
  }
  if (input.difficulty !== undefined) assertDifficulty(input.difficulty);
  const supabase = getSupabaseBrowserClient();
  const sessionUserId = await requireUserId();
  const status = input.status ?? "BACKLOG";
  try {
    const sortKey = await nextSortKey(status);
    const { data, error } = await supabase
      .from("tasks")
      .insert({
        user_id: input.userId ?? sessionUserId,
        team_id: input.teamId,
        title,
        description: input.description?.trim() || null,
        status: taskStatusToDb(status),
        priority: input.priority ?? "MEDIUM",
        due_at: input.dueAt ?? null,
        project_id: input.projectId ?? null,
        milestone_id: input.milestoneId ?? null,
        // 생략 시 키를 아예 넣지 않아 컬럼 DEFAULT 3이 적용되게 둔다
        ...(input.difficulty !== undefined
          ? { difficulty: input.difficulty }
          : {}),
        sort_key: sortKey,
      })
      .select()
      .single();
    if (error) throw toApiError(error, TASK_TEAM_OVERRIDE);
    await invalidateAll();
    return dbToTask(data);
  } catch (e) {
    throw refineTeamError(e);
  }
}

export async function updateTask(
  id: string,
  patch: Partial<
    Pick<
      Task,
      | "title"
      | "description"
      | "status"
      | "priority"
      /**
       * 마감 — **정본 필드(dueAt · ISO timestamptz)만 받는다.** 파생 dueDate는 읽기 전용이라
       * 여기에 넣어도 쓸 컬럼이 없다. 리더 전용 컬럼이라 아래 difficulty와 같은 가드를 받는다.
       */
      | "dueAt"
      /**
       * 난이도 — difficulty·due_at은 리더 전용 컬럼이라 tasks_column_guard가
       * team.field_locked/403으로 강제한다(0630 §3-9 — 잠금 컬럼 5개).
       * 소비처는 그 조건을 UX 선검증으로 미리 반영하고, 우회 시도는 이 경로가 토스트로 받는다.
       */
      | "difficulty"
    >
  > & {
    /**
     * 담당자 변경 — 리더 전용 컬럼이라 tasks_column_guard가 team.field_locked로 강제한다.
     * **연결 기록·이슈가 있으면 이 경로는 DB가 거부한다**(23503 → team.reassign_blocked/409):
     * 그 경우 소비처는 reassignTask(reassign_task RPC)로 전환해야 한다.
     * 기록이 없는 태스크의 재배정은 이 경로로 충분하다.
     */
    userId?: string;
    /**
     * 프로젝트 재배정(D-30) — admin·관련 프로젝트(이동 전후) PM/PL 전용 컬럼이다.
     * tasks_column_guard ④-2가 project.field_locked로, 담당자 미투입은 project.not_member로,
     * 링크가 걸린 태스크의 단독 이동은 tasks_project_link_guard가 board.link_cross_project로
     * 끊는다. null = 프로젝트에서 빼서 사내 업무로 되돌린다.
     */
    projectId?: string | null;
    /**
     * 마일스톤 재배정(D-31 · F-MS-06) — 잠금 11번째 컬럼(project와 같은 canManage 축).
     * tasks_milestone_guard가 태스크의 프로젝트와 같은 마일스톤인지 강제한다
     * (project.milestone_mismatch/422). null = 마일스톤 연결 해제. 호출부는 projectId를
     * 바꿀 때 이 값도 함께 null로 보내 교차 프로젝트 잔존값을 만들지 않는다.
     */
    milestoneId?: string | null;
  },
): Promise<Task> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();

  const update: TablesUpdate<"tasks"> = {};
  if (patch.userId !== undefined) update.user_id = patch.userId;
  if (patch.projectId !== undefined) update.project_id = patch.projectId;
  if (patch.milestoneId !== undefined) update.milestone_id = patch.milestoneId;
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (title.length < 1 || title.length > 100) {
      throw validationError("제목은 1~100자여야 합니다.");
    }
    update.title = title;
  }
  if (patch.description !== undefined) {
    update.description = patch.description?.trim() || null;
  }
  if (patch.priority !== undefined) update.priority = patch.priority;
  if (patch.dueAt !== undefined) update.due_at = patch.dueAt;
  if (patch.difficulty !== undefined) {
    assertDifficulty(patch.difficulty);
    update.difficulty = patch.difficulty;
  }

  try {
    // status 변경 시 대상 컬럼 맨 뒤로 배치(sort_key 최대+1000).
    // completed_at 은 sync_completed_at 트리거가 자동 기록/해제한다.
    // 도메인 PLANNED는 DB TODO다 — 쓰기 전에 반드시 변환한다.
    if (patch.status !== undefined) {
      update.status = taskStatusToDb(patch.status);
      update.sort_key = await nextSortKey(patch.status);
    }
    const { data, error } = await supabase
      .from("tasks")
      .update(update)
      .eq("id", id)
      .select()
      .single();
    if (error) throw toApiError(error, TASK_TEAM_OVERRIDE);
    await invalidateAll();
    return dbToTask(data);
  } catch (e) {
    throw refineTeamError(e);
  }
}

export async function deleteTask(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    // work_log_entries.task_id 는 컬럼 지정 FK SET NULL 로 자동 처리 —
    // 태스크를 지워도 시간·카테고리·메모는 남고 연결만 끊긴다(0050, F-BOARD-07).
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

export interface MoveTaskInput {
  id: string;
  toStatus: TaskStatus;
  /** 대상 컬럼에서의 목표 인덱스 (0-base, 이동 대상 제외 기준) */
  toIndex: number;
}

// ── 간트 기간 조정 (W3a · docs/06_api/06_board_tasks.md §7) ─────────────────

export interface SetTaskDatesInput {
  id: string;
  /** YYYY-MM-DD | null — 둘 중 하나만 바꾸는 드래그도 나머지 값을 함께 보낸다(RPC가 쌍으로 갱신) */
  start: string | null;
  /**
   * ISO timestamptz | null — 마감은 시각 축이다. 간트 드래그처럼 날짜만 아는 소비처는
   * time.localDueToUtc(date, DEFAULT_DUE_HOUR)로 환산해 넘긴다.
   * 서버가 담당자 시간대 기준 정시로 절사하므로 분·초는 보내도 버려진다(0630 §3-4).
   */
  due: string | null;
}

/**
 * set_task_dates RPC는 도메인 코드를 RAISE로 던진다(board.invalid_date_range 등).
 * toApiError ②가 메시지를 코드로 승격하지만 status 400 고정·message가 코드 원문이라
 * 06_api 에러 표의 HTTP 상태·한국어 문안으로 되돌린다(refineTeamError와 같은 관례 —
 * session.ts는 동결이라 호출부에서 정제한다).
 */
const TASK_DATES_ERROR_TEXT: Record<
  string,
  { status: number; message: string }
> = {
  "board.invalid_date_range": {
    status: 422,
    message: "종료일이 시작일보다 앞설 수 없습니다.",
  },
  "common.not_found": {
    status: 404,
    message: "태스크를 찾을 수 없거나 접근 권한이 없습니다.",
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
  // 기간은 tasks_column_guard의 리더 전용 컬럼이다 — 화면이 입력을 잠그지 못한
  // 경로(간트 드래그 등)로 들어오면 코드 원문 대신 이 문안을 보여 준다.
  "team.field_locked": {
    status: 403,
    message: "기간은 팀 리더·관리자만 변경할 수 있습니다.",
  },
};

function refineTaskDatesError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = TASK_DATES_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/**
 * 간트 바 드래그 종료 — set_task_dates RPC 1행 갱신 (F-BOARD-19, ADR-17).
 *
 * 역전 기간(due < start)은 왕복 전에 클라 선검증으로 끊는다 — 간트 드래그 자체는
 * 핸들 클램프로 역전을 만들 수 없어(gantt-geometry.applyDragDelta) 이 검증은 다른
 * 소비처를 위한 2차 방어이고, 최종 방어는 DB RAISE board.invalid_date_range/422다.
 * **비교는 일자끼리 한다** — due는 시각, start는 날짜라 문자열을 그대로 견주면 항상 어긋난다.
 * 서버도 담당자 시간대로 로컬 일자를 유도해 date끼리 비교하며(0630 §3-4), 여기서는 뷰어
 * 로컬 일자를 쓴다. 두 기준이 갈리는 창(담당자와 뷰어의 시간대가 다른 경계일)은 서버 판정이
 * 정본이고 이 선검증은 통과시켜 넘긴다 — 선검증이 서버보다 엄하면 정상 입력이 막힌다.
 * 낙관적 표시(dragBar 오버라이드)와 캐시 복귀는 호출부(GanttView) 소관이며, 여기서는
 * 칸반 드래그(moveTask)와 동일하게 성공 시 invalidateAll()로 서버 정본을 회수한다
 * — 간트·칸반(마감 표시)·WBS가 같은 tasks를 읽어 교차 무효화가 필요하다.
 */
export async function setTaskDates(input: SetTaskDatesInput): Promise<void> {
  if (
    input.start !== null &&
    input.due !== null &&
    dueAtToLocalParts(input.due).date < input.start
  ) {
    throw new ApiError(
      "board.invalid_date_range",
      422,
      "종료일이 시작일보다 앞설 수 없습니다.",
    );
  }
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    const { error } = await supabase.rpc("set_task_dates", {
      p_id: input.id,
      // gen 타입은 SQL date·timestamptz 인자의 null 허용을 표현하지 못한다(비-옵션 string으로 생성).
      // RPC 본문(db_migration/0630_efficiency_v6_three_axes.sql §3-4)은 null을 정상 입력으로
      // 다루므로 경계에서 한 번만 단언한다.
      p_start: input.start as unknown as string,
      p_due: input.due as unknown as string,
    });
    if (error) throw refineTaskDatesError(error);
    await invalidateAll();
  } catch (e) {
    throw refineTaskDatesError(e);
  }
}

/**
 * 드래그 이동 — 서버 RPC move_task 가 fractional sort_key 재배치를 수행한다.
 * p_to_status는 DB enum(task_status)이라 도메인 PLANNED를 TODO로 변환해 넘긴다 —
 * 변환하지 않으면 PostgREST가 enum 캐스팅에서 22P02로 끊는다.
 */
export async function moveTask(input: MoveTaskInput): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    const { error } = await supabase.rpc("move_task", {
      p_id: input.id,
      p_to_status: taskStatusToDb(input.toStatus),
      p_to_index: input.toIndex,
    });
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}
