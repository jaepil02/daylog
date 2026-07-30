// 팀 관리 변이 실패 문구 보정 — 같은 도메인 코드가 여러 사유를 뜻하는 경우만 다룬다.
//
// team.not_admin은 ① 비ADMIN 시도(RLS 42501) ② **마지막 ADMIN의 강등·제명**
// (team_members_last_admin_guard) 두 경로에서 난다(06_api/12_team.md #3b·#4).
// 관리 컨트롤은 ADMIN에게만 렌더되므로 화면에서 실제로 보게 되는 것은 대부분 ②다 —
// 06_api/12_team.md:140이 요구하는 "마지막 관리자는 강등할 수 없다"는 사유를 함께 표시한다.

import { ApiError } from "@/lib/types";

const LAST_ADMIN_HINT =
  "마지막 관리자는 강등·제명할 수 없습니다. 관리자가 0명이 되면 역할·공지·타임시트 관리 경로가 잠깁니다.";

/** ApiError면 코드별 보정 문구, 아니면 null(호출부가 toast.apiError로 폴백) */
export function teamErrorMessage(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  // 코드는 문구에 붙이지 않는다 — 이 함수의 반환값은 그대로 토스트로 가고, 토스트는
  // 에러 코드를 노출하지 않는다(Toast.apiError와 같은 규칙 · 2026-07-30 사용자 지시).
  switch (err.code) {
    case "team.not_admin":
      return LAST_ADMIN_HINT;
    case "common.conflict":
      return "이미 해당 팀에 배정된 사용자입니다. 역할만 바꾸려면 역할 변경을 사용하세요.";
    default:
      return null;
  }
}
