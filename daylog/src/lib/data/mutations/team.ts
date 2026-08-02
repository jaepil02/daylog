"use client";

// 팀·권한 변이 래퍼 (W1 E1) — docs/06_api/12_team.md 표면 #3·3b·4·5·6·7 + 07_screen/12_team.md
// "프로필 수정(ADMIN)" 행.
//
// 계약(정본 12_team.md):
//  - 팀 배정·제명·역할 변경은 team_members 직접 write. RLS(insert/update/delete = is_admin())가
//    최종 강제이며 앱의 역할 분기는 UX 보조다.
//  - 담당자 재지정만 원자 RPC(reassign_task) — 연결 work_log_entries 해제 + 담당자 변경을
//    한 트랜잭션에서. 앱 RPC 14종 중 유일한 security definer다.
//  - 이슈 보고·해결은 task_issues write. **신 스키마에서 보고자(reporter_id)와 담당자(user_id)가
//    별도 컬럼**이라 팀장이 팀원 태스크에 이슈를 다는 것이 정상 경로다(해결은 보고자 OR 관할 리더).
//  - 성공 후 invalidateAll() — 역할·소속 변경은 tasks·profiles 가시성까지 바꾼다.
//
// 에러 계약(12_team.md "42501 판별 규칙"):
//  - team_members·teams write의 42501은 auth.forbidden이 아니라 **team.not_admin/403**이다.
//  - UPDATE·DELETE는 RLS USING 불통과 시 에러가 아니라 **0행**으로 끝난다 —
//    영향 행 수를 확인하지 않으면 권한 없는 시도가 "성공"으로 보인다(아래 assertAffected).

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll, invalidateKeys } from "@/lib/query/provider";
import { qk } from "@/lib/data/keys";
import { dbToTaskIssue, dbToTeam } from "@/lib/data/mappers";
import { ApiError, type TaskIssue, type Team } from "@/lib/types";
import type { Enums } from "@/lib/supabase/types";

/**
 * team_members.role에 실제로 쓸 수 있는 값 — DB enum user_role은 **LEADER · MEMBER 둘뿐**이다.
 * 도메인 UserRole은 "ADMIN"을 포함하지만 admin은 팀 소속 역할이 아니라 profiles.is_admin
 * 단일 컬럼으로 판정하는 전역 플래그라(private.is_admin) 이 테이블에 저장되지 않는다.
 * 도메인 타입을 그대로 받으면 "ADMIN"이 22P02(enum 캐스팅 실패)로 떨어지므로 여기서 좁힌다.
 */
export type TeamMemberRole = Enums<"user_role">;

function sb() {
  return getSupabaseBrowserClient();
}

// ── 에러 정제 ───────────────────────────────────────────────────────────────
//
// DB 트리거·RPC는 도메인 코드를 `raise exception 'team.not_admin'` 형태로 던진다.
// toApiError는 그 메시지를 코드로 승격하지만(판정 순서 ②) status는 400 고정이고 message가
// 코드 문자열 그대로라 토스트에 "team.not_admin"이 노출된다. 여기서 12_team.md 에러 표의
// HTTP 상태와 한국어 문안으로 되돌린다(session.ts는 동결 — 호출부에서 정제한다).
const TEAM_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "team.not_admin": {
    status: 403,
    message: "관리자만 수행할 수 있습니다. (마지막 관리자는 강등·제명할 수 없습니다)",
  },
  "team.not_leader": { status: 403, message: "팀장 권한이 필요합니다." },
  "team.not_member": {
    status: 403,
    message: "대상 사용자가 해당 팀 소속이 아닙니다.",
  },
  "team.field_locked": {
    status: 403,
    message: "팀장만 변경할 수 있는 항목입니다.",
  },
  "team.reassign_blocked": {
    status: 409,
    message:
      "연결된 업무 기록이 있어 담당자를 직접 바꿀 수 없습니다. 담당자 재지정 기능을 사용해 주세요.",
  },
  // 프로젝트 축(0720) — 보드의 태스크 변이(createTask·updateTask)도 이 정제를 타므로
  // project 코드 2종을 여기서도 매핑한다. 프로젝트 화면 경로(mutations/projects.ts)와
  // 문안을 같게 유지한다 — 같은 코드가 화면에 따라 다른 문안이면 사용자가 다른 오류로 오인한다.
  "project.field_locked": {
    status: 403,
    message: "프로젝트 배정은 해당 프로젝트 PM·PL 또는 관리자만 변경할 수 있습니다.",
  },
  "project.not_member": {
    status: 422,
    message: "담당자가 해당 프로젝트에 투입되어 있지 않습니다.",
  },
  // 마일스톤 연결 축(F-MS-06) — 태스크와 다른 프로젝트의 마일스톤에는 연결할 수 없다
  // (tasks_milestone_guard). 보드 경로(createTask·updateTask)도 이 정제를 타므로 여기서 매핑한다.
  "project.milestone_mismatch": {
    status: 422,
    message: "다른 프로젝트의 마일스톤에는 연결할 수 없습니다.",
  },
  // 제명 가드(team_members_delete_guard, 0300_no_personal_tasks_guard_fix.sql).
  // 개인 태스크가 폐지되면서 제명 시 team_id를 NULL로 회수하던 경로가 사라지고,
  // 대신 미완료 태스크(status <> DONE)가 남아 있으면 제명 자체를 거부한다.
  "team.member_has_tasks": {
    status: 409,
    message:
      "담당 중인 미완료 태스크가 있어 제명할 수 없습니다. 담당자를 재지정한 뒤 다시 시도해 주세요.",
  },
  // 팀 삭제 거부 — tasks_team_fk가 ON DELETE RESTRICT다(0040_tasks_team_required_fix.sql).
  "team.team_has_tasks": {
    status: 409,
    message: "태스크가 남아 있는 팀은 삭제할 수 없습니다.",
  },
  // 팀 미지정 생성 시도 — 개인 태스크 폐지로 의미가 "타인 배정 시 팀 미지정"에서 넓어졌다.
  "team.assignment_requires_team": {
    status: 422,
    message: "태스크는 반드시 팀에 속해야 합니다. 팀을 선택해 주세요.",
  },
  "team.issue_already_promoted": {
    status: 409,
    message: "이미 태스크로 승격된 이슈입니다.",
  },
  "task.issue_content_immutable": {
    status: 403,
    message: "이슈 본문은 작성 후 수정할 수 없습니다.",
  },
  "task.issue_resolution_immutable": {
    status: 403,
    message: "이미 기록된 처리 내용은 수정할 수 없습니다.",
  },
  "common.not_found": { status: 404, message: "대상을 찾을 수 없습니다." },
  "common.validation_failed": {
    status: 400,
    message: "입력값이 제약 조건을 위반했습니다.",
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
  "auth.forbidden": { status: 403, message: "권한이 없습니다." },
};

/**
 * RAISE로 올라온 도메인 코드에 12_team.md의 HTTP 상태·한국어 문안을 입힌다.
 * 이미 상태·문안이 갖춰진 ApiError(호출부가 만든 것)는 message가 코드와 다르므로 그대로 둔다.
 */
export function refineTeamError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = TEAM_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

function notAdmin(action: string): ApiError {
  return new ApiError(
    "team.not_admin",
    403,
    `${action}은(는) 관리자만 수행할 수 있습니다.`,
  );
}

/** team_members·profiles write의 42501 오버라이드 묶음 */
function adminOverride(action: string) {
  return { on42501: () => notAdmin(action) };
}

/**
 * UPDATE·DELETE의 RLS USING 불통과는 에러가 아니라 0행이다.
 * 권한 없는 시도가 조용히 성공으로 보이지 않도록 영향 행 수를 확인한다.
 */
function assertAffected(rows: unknown[] | null, onEmpty: ApiError): void {
  if (!rows || rows.length === 0) throw onEmpty;
}

// ── 팀 생성 (ADMIN — 기존 F-TEAM-13의 앱 표면) ───────────────────────────────

export interface CreateTeamInput {
  name: string;
}

/**
 * admin이 앱 UI에서 새 팀을 만든다(F-TEAM-13). teams insert + RETURNING.
 *
 * **created_by를 보내지 않는다** — 신 teams에는 그 컬럼이 없다(0640 정리 후 컬럼은
 * id·name·created_at·updated_at). RLS teams_insert도 is_admin() 하나만 본다.
 * 반환 도메인 `Team`은 `{ id, name, createdAt }` 셋뿐이라(updatedAt 없음)
 * 여기서 조립하지 않고 dbToTeam에 맡긴다 — DB 컬럼과 도메인 필드가 1:1이 아니다.
 * RETURNING(.select())으로 생성 행을 돌려받는 것은 teams_select의 is_admin() 축이 받쳐 준다 —
 * 생성자는 새 팀의 멤버가 아니라 소속 축(my_team_ids())만으로는 그 행이 가려진다.
 *
 * 이름은 teams.name CHECK(1~50자)를 앱에서 선검증한다.
 * 비ADMIN 시도는 42501 → team.not_admin/403(호출 컨텍스트 오버라이드 — 12_team.md "42501 판별 규칙").
 * 성공 후 qk.myTeams(TEAM-MAIN)·qk.adminTeams(발급 다이얼로그 셀렉트)를 무효화한다.
 */
export async function createTeam(input: CreateTeamInput): Promise<Team> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 50) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "팀 이름은 1~50자여야 합니다.",
    );
  }
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("teams")
      .insert({ name })
      .select()
      .single();
    if (error) throw toApiError(error, adminOverride("팀 생성"));
    await invalidateKeys([...qk.myTeams], [...qk.adminTeams]);
    return dbToTeam(data);
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #3 팀 배정 (ADMIN) ──────────────────────────────────────────────────────

export interface AssignTeamMemberInput {
  teamId: string;
  userId: string;
  role?: TeamMemberRole;
}

/**
 * 미배정 사용자를 팀에 배정한다(F-TEAM-13).
 * 동일 팀 재배정은 (team_id, user_id) 복합 PK로 23505 → common.conflict/409.
 * 역할만 바꿀 때는 updateMemberRole을 쓴다.
 */
export async function assignTeamMember(
  input: AssignTeamMemberInput,
): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb()
      .from("team_members")
      .insert({
        team_id: input.teamId,
        user_id: input.userId,
        role: input.role ?? "MEMBER",
      });
    if (error) {
      throw toApiError(error, {
        ...adminOverride("팀원 배정"),
        on23505: () =>
          new ApiError(
            "common.conflict",
            409,
            "이미 해당 팀에 소속된 사용자입니다.",
          ),
      });
    }
    await invalidateAll();
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #3b 제명·탈퇴 (ADMIN) ───────────────────────────────────────────────────

export interface RemoveTeamMemberInput {
  teamId: string;
  userId: string;
}

/**
 * 팀원 제명(F-TEAM-12·13).
 *
 * **신 스키마에서 제명의 의미가 바뀌었다**: 종전 team_members_cleanup은 제명 시 그 사람의
 * tasks.team_id를 NULL로 회수했는데, 개인 태스크가 폐지되면서 그 경로가 곧 개인 태스크 양산이
 * 되어 폐기됐다. 대신 BEFORE DELETE 가드(team_members_delete_guard, definer)가 그 팀에서
 * 그 사람이 담당한 **미완료 태스크(status <> DONE)**가 있으면 team.member_has_tasks로 거부한다.
 * 완료 태스크는 이력이라 판정 대상이 아니다 — 그렇지 않으면 오래된 팀일수록 제명이 영구 불가해진다.
 */
export async function removeTeamMember(
  input: RemoveTeamMemberInput,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("team_members")
      .delete()
      .eq("team_id", input.teamId)
      .eq("user_id", input.userId)
      .select("user_id");
    if (error) throw toApiError(error, adminOverride("팀원 제명"));
    assertAffected(data, notAdmin("팀원 제명"));
    await invalidateAll();
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #4 역할 변경 (ADMIN) ────────────────────────────────────────────────────

export interface UpdateMemberRoleInput {
  teamId: string;
  userId: string;
  role: TeamMemberRole;
}

/**
 * 팀원 역할 변경(F-TEAM-12) — LEADER ↔ MEMBER.
 *
 * ADMIN은 이 축에 없다: 전역 admin 권한은 profiles.is_admin 컬럼이고 그 변경은
 * profiles_admin_guard(자기 승격 차단)·profiles_last_admin_guard(마지막 admin 강등 차단)가 지킨다.
 */
export async function updateMemberRole(
  input: UpdateMemberRoleInput,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("team_members")
      .update({ role: input.role })
      .eq("team_id", input.teamId)
      .eq("user_id", input.userId)
      .select("user_id");
    if (error) throw toApiError(error, adminOverride("역할 변경"));
    assertAffected(data, notAdmin("역할 변경"));
    await invalidateAll();
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── 프로필 관리 (ADMIN — 07_screen/12_team.md "프로필 수정") ─────────────────

export interface UpdateMemberProfileInput {
  /** 대상 팀원 uuid */
  userId: string;
  displayName?: string;
  /** HH:MM */
  workStart?: string;
  /** HH:MM */
  workEnd?: string;
}

const HM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * ADMIN이 팀원 프로필(표시명·근무시간)을 수정한다(F-TEAM-12 / REQ-TEAM-09).
 * RLS profiles_update = 본인 OR is_admin() — 비ADMIN이 타인 행을 고치면 0행으로 끝나므로
 * 영향 행 수를 team.not_admin으로 승격한다.
 *
 * 근무시간은 효율 분모(총 슬롯)의 입력이라 경계를 인라인 선검증하고 최종 판단은 DB CHECK다.
 */
export async function updateMemberProfile(
  patch: UpdateMemberProfileInput,
): Promise<void> {
  await requireUserId();

  const update: {
    display_name?: string;
    work_start?: string;
    work_end?: string;
  } = {};
  if (patch.displayName !== undefined) {
    const name = patch.displayName.trim();
    if (name.length < 1 || name.length > 30) {
      throw new ApiError(
        "common.validation_failed",
        400,
        "표시명은 1~30자여야 합니다.",
      );
    }
    update.display_name = name;
  }
  if (patch.workStart !== undefined) {
    if (!HM_RE.test(patch.workStart)) {
      throw new ApiError(
        "settings.invalid_work_hours",
        422,
        "근무 시작 시각 형식이 올바르지 않습니다.",
      );
    }
    update.work_start = patch.workStart;
  }
  if (patch.workEnd !== undefined) {
    if (!HM_RE.test(patch.workEnd)) {
      throw new ApiError(
        "settings.invalid_work_hours",
        422,
        "근무 종료 시각 형식이 올바르지 않습니다.",
      );
    }
    update.work_end = patch.workEnd;
  }
  if (Object.keys(update).length === 0) return;

  try {
    const { data, error } = await sb()
      .from("profiles")
      .update(update)
      .eq("id", patch.userId)
      .select("id");
    if (error) {
      throw toApiError(error, {
        ...adminOverride("팀원 프로필 수정"),
        on23514: () =>
          new ApiError(
            "settings.invalid_work_hours",
            422,
            "근무 종료 시각은 시작 시각보다 뒤여야 합니다.",
          ),
      });
    }
    assertAffected(data, notAdmin("팀원 프로필 수정"));
    await invalidateAll();
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #5 담당자 재지정 (reassign_task RPC) ────────────────────────────────────

export interface ReassignTaskInput {
  taskId: string;
  /** 같은 팀 팀원 uuid */
  newUserId: string;
}

/**
 * 담당자 재지정(F-TEAM-04). 복합 FK work_log_entries(user_id, task_id) → tasks(user_id, id)
 * 때문에 담당자 직접 UPDATE는 DB가 거부한다(team.reassign_blocked) — 이 RPC가 유일한 정상 경로다.
 * task_issues도 같은 축의 복합 FK를 갖고 ON UPDATE가 NO ACTION이라 이슈가 달린 태스크에서도 같다.
 *
 * RPC가 한 트랜잭션에서 ① 리더·admin 검증 + 새 담당자의 팀 소속 검증 → ② 연결
 * work_log_entries의 task_id 해제 → ③ tasks.user_id와 task_issues.user_id를 한 문장으로 갱신한다.
 * **기록 소유권은 이관하지 않는다** — 항목의 user_id는 원 기록자에게 그대로 둔다(효율 무결성).
 * 앱 RPC 14종 중 유일한 security definer이며, 검증 실패는 team.not_leader·team.not_member로
 * RAISE되어 그 코드가 그대로 전달된다.
 */
export async function reassignTask(input: ReassignTaskInput): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().rpc("reassign_task", {
      p_task_id: input.taskId,
      p_new_user_id: input.newUserId,
    });
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #6 이슈 보고 ────────────────────────────────────────────────────────────

export interface CreateTaskIssueInput {
  taskId: string;
  content: string;
  /**
   * 대상 태스크의 **담당자** uuid. task_issues.user_id는 보고자가 아니라 담당자로 정의된
   * 컬럼이라(0040_tasks.sql — "보고자가 아니라 대상 태스크의 담당자다") 값이 다르면
   * 복합 FK (user_id, task_id) → tasks(user_id, id)가 거부한다.
   * 생략하면 tasks에서 1회 조회해 채운다.
   */
  assigneeId?: string;
}

/**
 * 이슈 보고(F-TASK-04 · F-TEAM-07). OPEN 상태로 생성된다.
 *
 * **보고자와 담당자가 별도 컬럼이다**(신 스키마에서 reporter_id가 추가됐다):
 *   · user_id     = 대상 태스크의 담당자 — 복합 FK가 태스크와의 일치를 강제한다.
 *   · reporter_id = 보고자(NOT NULL) = 세션 사용자. RLS가 reporter_id = auth.uid()를 요구한다.
 * 두 컬럼이 갈린 덕분에 **팀장이 팀원 태스크에 이슈를 다는 경로가 정상 경로**가 된다
 * (task_issues_insert: reporter_id = 본인 AND (담당자가 본인 OR is_my_member(담당자))).
 *
 * 담당자 uuid를 넘기지 않으면 여기서 tasks를 한 번 읽는다 — 안 보이는 태스크는 RLS로 0행이라
 * common.not_found/404가 되고, 그 경로가 곧 "존재를 알려주지 않는" 판정이다.
 */
export async function createTaskIssue(
  input: CreateTaskIssueInput,
): Promise<TaskIssue> {
  const content = input.content.trim();
  if (content.length < 1 || content.length > 1000) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "이슈 내용은 1~1000자여야 합니다.",
    );
  }
  const userId = await requireUserId();
  try {
    let assigneeId = input.assigneeId;
    if (!assigneeId) {
      const { data: task, error: readError } = await sb()
        .from("tasks")
        .select("user_id")
        .eq("id", input.taskId)
        .maybeSingle();
      if (readError) throw toApiError(readError);
      if (!task) {
        throw new ApiError(
          "common.not_found",
          404,
          "태스크를 찾을 수 없거나 접근 권한이 없습니다.",
        );
      }
      assigneeId = task.user_id;
    }

    const { data, error } = await sb()
      .from("task_issues")
      .insert({
        task_id: input.taskId,
        user_id: assigneeId,
        reporter_id: userId,
        content,
      })
      .select()
      .single();
    if (error) {
      throw toApiError(error, {
        on42501: () =>
          new ApiError(
            "task.issue_forbidden",
            403,
            "이 태스크에 이슈를 보고할 권한이 없습니다.",
          ),
        on23503: () =>
          new ApiError(
            "common.not_found",
            404,
            "태스크를 찾을 수 없거나 접근 권한이 없습니다.",
          ),
        on23514: () =>
          new ApiError(
            "common.validation_failed",
            400,
            "이슈 내용은 1~1000자여야 합니다.",
          ),
      });
    }
    await invalidateAll();
    return dbToTaskIssue(data);
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #7 이슈 해결 ────────────────────────────────────────────────────────────

/**
 * 이슈 해결 처리(F-TASK-05 · F-TEAM-08) — 보고자 본인 또는 해당 태스크 담당자의 관할 리더.
 * 재오픈은 없다(재발 시 새 이슈) — RESOLVED → OPEN 전이는 task_issues_guard가 team.field_locked로 끊는다.
 *
 * resolved_by·resolved_at은 task_issues_guard 트리거가 auth.uid()·now()로 강제 세팅하므로
 * 클라이언트 값은 신뢰되지 않는다 — 여기서도 보내지 않는다.
 * **처리 내용(resolution)은 NULL → 값 1회만 허용**된다(값 → 다른 값·값 → NULL 모두 거부,
 * task.issue_resolution_immutable/403). 책임 추적 대상이라 고쳐 쓸 수 없고 정정은 댓글이 받는다.
 * 권한 밖 시도는 RLS USING 불통과로 0행이 되어 common.not_found/404로 떨어진다(12_team.md #7).
 */
export async function resolveTaskIssue(input: {
  id: string;
  /** 처리 내용(1~1000자, 선택) — 한 번 기록하면 수정할 수 없다 */
  resolution?: string | null;
}): Promise<TaskIssue> {
  await requireUserId();
  const resolution = input.resolution?.trim() || null;
  if (resolution !== null && resolution.length > 1000) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "처리 내용은 1~1000자여야 합니다.",
    );
  }
  try {
    const { data, error } = await sb()
      .from("task_issues")
      .update({
        status: "RESOLVED",
        ...(resolution !== null ? { resolution } : {}),
      })
      .eq("id", input.id)
      .select()
      .maybeSingle();
    if (error) throw toApiError(error);
    if (!data) {
      throw new ApiError(
        "common.not_found",
        404,
        "이슈를 찾을 수 없거나 해결 권한이 없습니다.",
      );
    }
    await invalidateAll();
    return dbToTaskIssue(data);
  } catch (e) {
    throw refineTeamError(e);
  }
}

// ── #8 이슈 태스크 승격 ─────────────────────────────────────────────────────

/**
 * 이슈 → 태스크 승격(F-TASK-06 · 미팅 12) — promote_issue_to_task RPC 경유.
 *
 * RPC(0510 §5)가 원자적으로 처리한다: 이슈 content를 제목(100자 절단)·설명으로 하는
 * 태스크를 **같은 팀·같은 담당자** 기본값으로 INSERT하고 task_issues.promoted_task_id에
 * 결과를 연결한다. 이력(PROMOTED_FROM_ISSUE)은 promoted_task_id 갱신을 받은 definer
 * 트리거가 남긴다. **이슈를 자동으로 RESOLVED로 바꾸지 않는다** — 태스크가 생겼다는 것과
 * 문제가 해결됐다는 것은 다른 사실이다.
 *
 * RPC는 invoker라 내부 tasks INSERT에 tasks_insert 정책이 그대로 걸린다 —
 * 실질 권한은 **관할 리더·admin**이고(팀원 세션은 42501), 재승격은
 * team.issue_already_promoted(409)로 거부된다. 반환은 새 태스크 id다.
 */
export async function promoteIssueToTask(issueId: string): Promise<string> {
  await requireUserId();
  try {
    const { data, error } = await sb().rpc("promote_issue_to_task", {
      p_issue_id: issueId,
    });
    if (error) {
      throw toApiError(error, {
        on42501: () =>
          new ApiError(
            "task.issue_forbidden",
            403,
            "이슈를 태스크로 승격할 권한이 없습니다. 승격은 팀 리더·관리자가 합니다.",
          ),
      });
    }
    await invalidateAll();
    return data;
  } catch (e) {
    throw refineTeamError(e);
  }
}
