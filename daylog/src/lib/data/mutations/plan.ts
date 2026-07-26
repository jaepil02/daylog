"use client";

// 계획 뷰(WBS) 변이 래퍼 — W3b. docs/06_api/06_board_tasks.md §8(add_subtask)·§10.
//
// 계약:
//  - 하위 추가 = add_subtask RPC. 부모의 team_id·담당자를 상속하고 sort_key는 담당자
//    BACKLOG 컬럼 맨 뒤(max + 1000)에 둔다 — 산출은 전부 서버 몫이라 클라이언트가
//    보내는 값이 없다(db_migration/0510_rpc_tasks.sql §3). team_id도 부모에서 상속하므로
//    createTask와 달리 팀을 넘기지 않는다.
//  - 승격/강등 = tasks.parent_id **직접 UPDATE**. RPC를 두지 않는 이유는 계층 검증의 정본이
//    RPC가 아니라 tasks_hierarchy_guard BEFORE 트리거라서다 — 직접 UPDATE 경로도 같은
//    트리거가 막으므로 RPC를 우회해도 잘못된 트리를 만들 수 없다(docs 06_api §8 말미).
//  - 성공 후 invalidateAll() — 칸반·간트·WBS가 같은 tasks 정본을 읽으므로 한 변이가
//    세 뷰에 반영돼야 한다(ADR-17, 요구 7).
//
// 에러: 트리거·RPC가 `raise exception 'board.invalid_hierarchy'` 형태로 도메인 코드를 던지고
// toApiError가 그것을 코드로 승격한다(판정 순서 ②). 다만 status는 400 고정·message가 코드
// 문자열이라 그대로 두면 토스트에 "board.invalid_hierarchy"가 노출된다 — team.ts의
// refineTeamError와 같은 방식으로 여기서 상태·문안을 입힌다(session.ts는 동결).

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToTask } from "@/lib/data/mappers";
import { refineTeamError } from "@/lib/data/mutations/team";
import { ApiError, type Task } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/** 계획 뷰 고유 코드의 상태·문안. team.* / common.* / auth.*는 refineTeamError가 덮는다. */
const PLAN_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "board.invalid_hierarchy": {
    status: 422,
    message:
      "계층 규칙을 위반했습니다. 하위 태스크는 3단계까지만 만들 수 있고, 자기 자신이나 하위 태스크를 상위로 지정할 수 없습니다.",
  },
  // board.invalid_date_range는 여기 두지 않는다 — 기간 변이의 정본이 mutations/tasks.ts로
  // 통합되면서 그쪽 TASK_DATES_ERROR_TEXT가 문안을 소유한다. 양쪽에 두면 같은 코드에
  // 서로 다른 문구가 남아 어느 쪽이 뜰지 호출 경로에 따라 갈린다.
};

/**
 * RAISE로 올라온 도메인 코드에 상태·한국어 문안을 입힌다.
 * board.* 를 먼저 보고, 나머지(team.not_leader·common.not_found 등)는 refineTeamError에 위임한다.
 */
export function refinePlanError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = PLAN_ERROR_TEXT[api.code];
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (known && api.message === api.code) {
    return new ApiError(api.code, known.status, known.message);
  }
  return refineTeamError(api);
}

export interface AddSubtaskInput {
  parentId: string;
  title: string;
  /**
   * 담당자 — 생략하면 **부모의 담당자를 상속**한다(RPC 기본값). 리더가 팀원 uuid를 주면
   * 그 담당자로 대체되며, 범위 밖 uuid는 RPC 초입 검증이 team.not_leader로 끊는다.
   */
  userId?: string;
}

/**
 * WBS 하위 태스크 추가 (F-BOARD-20·21).
 *
 * add_subtask는 생성된 태스크의 **id만** 돌려준다(0510 RETURNS uuid). 소비처는 낙관적 반영
 * 대신 서버 정본을 그대로 받는 편이 안전하므로 여기서 한 번 더 읽어 Task로 돌려준다 —
 * team_id·sort_key·difficulty가 전부 서버 산출값이라 클라이언트가 조립할 수 없다.
 *
 * 깊이·순환은 RPC의 사전 검증과 tasks_hierarchy_guard 트리거가 이중으로 막는다(정본은 트리거).
 */
export async function addSubtask(input: AddSubtaskInput): Promise<Task> {
  const title = input.title.trim();
  // createTask와 동일한 경계 — 최종 강제는 DB CHECK다
  if (title.length < 1 || title.length > 100) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "제목은 1~100자여야 합니다.",
    );
  }
  await requireUserId();
  try {
    const { data: newId, error } = await sb().rpc("add_subtask", {
      p_parent_id: input.parentId,
      p_title: title,
      ...(input.userId ? { p_user_id: input.userId } : {}),
    });
    if (error) throw toApiError(error);

    const { data, error: readError } = await sb()
      .from("tasks")
      .select("*")
      .eq("id", newId)
      .single();
    if (readError) throw toApiError(readError);

    await invalidateAll();
    return dbToTask(data);
  } catch (e) {
    throw refinePlanError(e);
  }
}

// 기간(시작일·마감일) 저장 — WBS 기간 열 인라인 편집(F-BOARD-21 "기간")도 간트와
// 같은 set_task_dates 계약이다. 구현 정본은 mutations/tasks.ts 하나로 통합했다
// (W3 웨이브 종료 시 중복 래퍼 제거 — team-lead).
export { setTaskDates, type SetTaskDatesInput } from "./tasks";

export interface ReparentTaskInput {
  id: string;
  /** 새 상위 태스크. null이면 루트로 승격한다 */
  parentId: string | null;
}

/**
 * 승격/강등 — parent_id 직접 UPDATE (F-BOARD-21).
 *
 * 계층 검증의 정본은 tasks_hierarchy_guard 트리거다. 클라이언트는 UX 선제 차단(깊이 상한
 * 버튼 비활성)만 하고, 뚫린 경로는 트리거가 board.invalid_hierarchy로 끊는다.
 *
 * **0행 확인이 필요하다**: UPDATE는 RLS USING 불통과 시 에러가 아니라 0행으로 끝나므로
 * 영향 행 수를 보지 않으면 권한 없는 시도가 "성공"으로 보인다(team.ts assertAffected와 동일 계약).
 */
export async function reparentTask(input: ReparentTaskInput): Promise<void> {
  if (input.parentId === input.id) {
    throw new ApiError(
      "board.invalid_hierarchy",
      422,
      "자기 자신을 상위 태스크로 지정할 수 없습니다.",
    );
  }
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("tasks")
      .update({ parent_id: input.parentId })
      .eq("id", input.id)
      .select("id");
    if (error) throw toApiError(error);
    if (!data || data.length === 0) {
      throw new ApiError(
        "common.not_found",
        404,
        "대상 태스크를 찾을 수 없거나 변경 권한이 없습니다.",
      );
    }
    await invalidateAll();
  } catch (e) {
    throw refinePlanError(e);
  }
}
