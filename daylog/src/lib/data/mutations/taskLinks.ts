"use client";

// 간트 선후행 링크 변이 — task_links 직접 DML(RPC 없음).
//
// RPC를 두지 않는 이유: tasks 변이가 RPC를 타는 건 sort_key 재배치·정시 절사처럼 **서버에서만
// 할 수 있는 계산**이 있어서다. 링크는 (source, target, type) 3필드를 그대로 넣고 빼는 게
// 전부라 서버 계산이 없다. 무결성(팀 경계·순환·자기참조·중복)은 0680의 트리거·제약이 최종
// 강제하고, 권한은 RLS가 끊는다 — task_comments·task_issues와 같은 계층이다.
//
// **id를 호출부가 지정할 수 있다**(createTaskLink.id): 실행 취소(undo)로 되살아난 링크는
// dhtmlx 모델 안에서 원래 서버 id를 그대로 들고 있어, 그 id로 되살려야 화면과 DB가 어긋나지
// 않는다. 생략하면 컬럼 DEFAULT gen_random_uuid()가 채운다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { ApiError, type TaskLinkType } from "@/lib/types";

/**
 * 링크 축 에러 문안 — RAISE 원문(코드 문자열)이 그대로 토스트에 뜨는 걸 막는다.
 * refineTaskDatesError(mutations/tasks.ts)와 같은 계약이다.
 */
const LINK_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "board.link_cycle": {
    status: 422,
    message: "선후 관계가 순환됩니다. 이미 반대 방향으로 이어져 있습니다.",
  },
  // 0720에서 경계가 팀 → 프로젝트로 교체됐다(D-30). 종전 board.link_cross_team은
  // DB가 더 던지지 않으므로 매핑에서 함께 폐지한다.
  "board.link_cross_project": {
    status: 422,
    message:
      "서로 다른 프로젝트의 태스크는 연결할 수 없습니다. 같은 프로젝트(또는 둘 다 미배정)끼리만 가능합니다.",
  },
  "common.not_found": {
    status: 404,
    message: "연결할 태스크를 찾을 수 없습니다.",
  },
};

function refineLinkError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          // RLS(task_links_insert/delete)가 끊은 경우 — 기간 컬럼과 같은 축의 문안을 쓴다
          on42501: () =>
            new ApiError(
              "board.link_forbidden",
              403,
              "의존관계는 팀 리더·관리자만 편집할 수 있습니다.",
            ),
          byConstraint: {
            task_links_pair_uniq: () =>
              new ApiError(
                "board.link_duplicate",
                409,
                "이미 연결된 두 태스크입니다.",
              ),
            task_links_no_self: () =>
              new ApiError(
                "board.link_self",
                422,
                "태스크를 자기 자신과 연결할 수 없습니다.",
              ),
          },
        });
  const known = LINK_ERROR_TEXT[api.code];
  // message === code 인 경우만 RAISE 원문이다 — 위에서 지정한 문안은 보존한다.
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

export interface CreateTaskLinkInput {
  /** 생략하면 DB DEFAULT. undo 복원 경로만 원래 id를 실어 보낸다 */
  id?: string;
  sourceId: string;
  targetId: string;
  type: TaskLinkType;
}

export async function createTaskLink(input: CreateTaskLinkInput): Promise<void> {
  if (input.sourceId === input.targetId) {
    throw new ApiError(
      "board.link_self",
      422,
      "태스크를 자기 자신과 연결할 수 없습니다.",
    );
  }
  const supabase = getSupabaseBrowserClient();
  // created_by는 컬럼 DEFAULT auth.uid()가 채우고 RLS가 = auth.uid()를 함께 강제한다 —
  // 클라이언트 값을 신뢰하지 않는다(tasks.created_by와 같은 계약).
  await requireUserId();
  try {
    const { error } = await supabase.from("task_links").insert({
      ...(input.id ? { id: input.id } : {}),
      source_id: input.sourceId,
      target_id: input.targetId,
      link_type: input.type,
    });
    if (error) throw refineLinkError(error);
    await invalidateAll();
  } catch (e) {
    throw refineLinkError(e);
  }
}

/** UPDATE·DELETE 영향 행 확인 — RLS 불통과(0행)를 성공으로 처리하지 않는다(team.ts와 동일 계약) */
function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) {
    throw new ApiError(
      "board.link_forbidden",
      403,
      "의존관계는 팀 리더·관리자만 편집할 수 있습니다.",
    );
  }
}

/** 종류만 교체 — 양 끝을 바꾸는 건 삭제 후 재생성이다(트리거 순환 판정 축이 달라진다) */
export async function updateTaskLinkType(
  id: string,
  type: TaskLinkType,
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    const { data, error } = await supabase
      .from("task_links")
      .update({ link_type: type })
      .eq("id", id)
      .select("id");
    if (error) throw refineLinkError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineLinkError(e);
  }
}

export async function deleteTaskLink(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    const { data, error } = await supabase
      .from("task_links")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw refineLinkError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineLinkError(e);
  }
}
