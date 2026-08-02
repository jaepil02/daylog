// POST /api/admin/handover — 퇴사자 업무 일괄 인수인계. (docs/06_api/15_admin.md §4 · F-AUTH-10 · REQ-AUTH-16)
//
// 문서 계약(부분 성공 불허·전량 성공 또는 전량 롤백)을 지키기 위해 **단일 트랜잭션 RPC**
// public.handover_user(0540)로 처리한다. RPC는 security definer지만 auth.uid()=세션 admin을
// 요구하므로(내부 admin 게이트 + tasks_column_guard의 is_admin() 통과) **세션 클라이언트**로
// 부른다 — service role로 부르면 auth.uid()=NULL이 되어 RPC가 team.not_admin으로 거부한다.
// 이관 순서·규약(미완료 태스크만·work_logs 미이관·이슈 동반 이관·멤버 행 보존)은 RPC 본문이 정본이다.
// preview는 별도 라우트 유지(같은 status <> 'DONE' 조건으로 센다).

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

/**
 * handover_user(0540)가 반환하는 jsonb. 이관 건수 요약이다.
 * project_count는 D-30(2026-08-02) 0730에서 함수가 확장되며 추가된다 — main 세션 구현 예정.
 * RPC가 아직 이 필드를 돌려주지 않는 배포 창에서도 죽지 않도록 응답 조립부에서 옵셔널로 받는다.
 */
interface HandoverRpcResult {
  task_count: number;
  issue_count: number;
  entry_unlinked: number;
  project_count?: number;
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse(
      "common.validation_failed",
      400,
      "요청 본문을 읽을 수 없습니다.",
    );
  }
  const fromUserId = String(body.fromUserId ?? "");
  const toUserId = String(body.toUserId ?? "");
  if (!fromUserId || !toUserId) {
    return errorResponse(
      "common.validation_failed",
      400,
      "이관 대상과 인수자가 필요합니다.",
    );
  }

  // 세션 클라이언트로 단일 트랜잭션 RPC 호출(admin·인수자 유효성·이관을 함수가 원자 수행).
  const { data, error } = await guard.session.rpc("handover_user", {
    p_from: fromUserId,
    p_to: toUserId,
  });

  if (error) {
    const msg = error.message ?? "";
    // 팀 소속 검증(0560)이 invalid_target보다 구체적이라 먼저 매칭한다.
    if (msg.includes("team.handover_target_not_member")) {
      return errorResponse(
        "team.handover_target_not_member",
        422,
        "인수자가 이관 대상 태스크의 소속 팀에 속해 있지 않습니다. 먼저 팀에 배정하세요.",
      );
    }
    if (msg.includes("team.handover_invalid_target")) {
      return errorResponse(
        "team.handover_invalid_target",
        422,
        "인수자가 부재·비활성 계정이거나 대상자 본인입니다.",
      );
    }
    if (msg.includes("team.not_admin")) {
      return errorResponse("team.not_admin", 403, "관리자 권한이 필요합니다.");
    }
    if (msg.includes("auth.unauthenticated")) {
      return errorResponse("auth.unauthenticated", 401, "로그인이 필요합니다.");
    }
    if (msg.includes("common.not_found")) {
      return errorResponse("common.not_found", 404, "대상 계정을 찾을 수 없습니다.");
    }
    return errorResponse("common.unknown", 500, "인수인계에 실패했습니다.");
  }

  // 응답은 **태스크 + 프로젝트 투입** 두 축이다 — 클라이언트 계약(lib/data/admin.ts
  // HandoverResult)과 같은 키다. project_count는 D-30(0730)에서 RPC에 추가된다(위 인터페이스
  // 주석 참조). boards 축은 범위 밖이라 여전히 테이블 자체가 없다.
  // RPC는 issue_count·entry_unlinked도 돌려주지만(이관의 원자 기록) 소비처가 없어 응답에 싣지 않는다 —
  // "기록은 옮기지 않고 연결만 끊었다"(REQ-AUTH-16)를 화면이 설명해야 하면 그때 계약과 함께 넓힌다.
  const rpc = data as HandoverRpcResult | null;
  return okResponse({
    taskCount: rpc?.task_count ?? 0,
    projectCount: rpc?.project_count ?? 0,
  });
}
