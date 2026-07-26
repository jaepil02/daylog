"use client";

// 변이 래퍼 공용 헬퍼 — 현재 사용자·시간대·에러 매핑.
// 변이 함수(@/lib/data/mutations/*)와 시간대 의존 쓰기에서 사용한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getQueryClient } from "@/lib/query/provider";
import { ApiError } from "@/lib/types";
import type { Profile } from "@/lib/types";
import { qk } from "./keys";

/** 현재 로그인 사용자 id. 미인증이면 ApiError(401). */
export async function requireUserId(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new ApiError("auth.unauthenticated", 401, "로그인이 필요합니다.");
  }
  return user.id;
}

/** 캐시된 프로필의 시간대(동기). 없으면 브라우저 시간대 → Asia/Seoul. */
export function currentTimezone(): string {
  const cached = getQueryClient()?.getQueryData<Profile | null>(qk.profile);
  if (cached?.timezone) return cached.timezone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Seoul";
  } catch {
    return "Asia/Seoul";
  }
}

type PgLikeError = {
  code?: string;
  message?: string;
  details?: string;
  status?: number;
};

/**
 * 호출 컨텍스트별 에러 매핑 오버라이드 — 같은 SQLSTATE가 화면마다 다른 도메인 코드를
 * 뜻하는 경우에만 쓴다(docs/06_api/02_errors.md · 09_glossary/02_error_codes.md).
 *
 * 사용 예:
 *   catch (e) { throw toApiError(e, { on42501: () => new ApiError("team.not_admin", 403, "…") }) }
 */
export interface ApiErrorOverride {
  /** insufficient_privilege — RLS 정책 위반 */
  on42501?: () => ApiError;
  /** unique_violation */
  on23505?: () => ApiError;
  /** check_violation */
  on23514?: () => ApiError;
  /** foreign_key_violation */
  on23503?: () => ApiError;
  /** 제약명 → ApiError. SQLSTATE 콜백보다 우선한다(더 좁은 판정) */
  byConstraint?: Record<string, () => ApiError>;
}

/**
 * PostgREST 에러 문자열에서 위반 제약명을 뽑는다.
 * supabase-js v2의 PostgrestError는 {message, details, hint, code} 4필드뿐이고
 * constraint 독립 필드가 없어 message → details 순으로 정규식 추출한다.
 */
function constraintNameOf(e: PgLikeError): string | null {
  const re = /constraint "([^"]+)"/;
  return e.message?.match(re)?.[1] ?? e.details?.match(re)?.[1] ?? null;
}

/**
 * Postgres/PostgREST 에러 → 도메인 ApiError(토스트 표시용 한국어 메시지).
 *
 * 판정 순서(변경 금지):
 *   ① ApiError 통과 → ② RPC RAISE 정규식(오버라이드보다 먼저 — RPC가 명시한 코드를 보호)
 *   → ③ byConstraint(제약명) → ④ SQLSTATE 콜백 → ⑤ 기본 매핑 폴백
 *
 * override는 선택 인자다 — 기존 1인자 호출부는 무수정으로 동작한다.
 */
export function toApiError(
  error: unknown,
  override?: ApiErrorOverride,
): ApiError {
  // ① 이미 도메인 에러면 그대로
  if (error instanceof ApiError) return error;
  const e = (error ?? {}) as PgLikeError;
  const code = e.code ?? "";
  const msg = e.message ?? "";

  // ② RPC RAISE(예: 'log.invalid_slot')·앱 에러코드가 메시지에 실려오는 경우.
  //    RPC가 스스로 코드를 명시했으면 호출부 오버라이드보다 그 코드가 정확하다.
  if (/^[a-z_]+\.[a-z_]+$/.test(msg)) {
    return new ApiError(msg, 400, msg);
  }

  // ③ 제약명 매핑 — SQLSTATE보다 좁으므로 먼저 판정한다
  //    (예: 23503 + work_logs_task_fk → team.reassign_blocked)
  if (override?.byConstraint) {
    const name = constraintNameOf(e);
    const hit = name ? override.byConstraint[name] : undefined;
    if (hit) return hit();
  }

  // ④ SQLSTATE 콜백 → ⑤ 기본 매핑 폴백
  switch (code) {
    case "23505": // unique_violation
      return (
        override?.on23505?.() ??
        new ApiError("common.conflict", 409, "이미 존재하는 항목입니다.")
      );
    case "23514": // check_violation
      return (
        override?.on23514?.() ??
        new ApiError(
          "common.validation_failed",
          400,
          "입력값이 제약 조건을 위반했습니다.",
        )
      );
    case "23503": // foreign_key_violation
      return (
        override?.on23503?.() ??
        new ApiError(
          "common.invalid_reference",
          422,
          "참조 대상을 찾을 수 없습니다.",
        )
      );
    case "42501": // insufficient_privilege (RLS)
      return (
        override?.on42501?.() ??
        new ApiError("auth.forbidden", 403, "권한이 없습니다.")
      );
    default:
      return new ApiError(
        "common.unknown",
        e.status ?? 500,
        msg || "요청을 처리하지 못했습니다.",
      );
  }
}
