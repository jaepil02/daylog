"use client";

// 인증·초대 수락·온보딩 변이 — Supabase auth/RPC.
// (docs/06_api/03_auth.md · docs/02_features/01_auth_onboarding.md)
//
// B2B 전환(2026-07-23): 자가 회원가입(/signup)·OTP 확인을 제거했다. 계정은 admin이 발급하고
// (/api/admin/invite), 수신자는 초대 수락 화면(/invite)에서 비밀번호만 설정한다. 이 파일은
// 사용자 쪽 변이(로그인·로그아웃·초대 수락·최초 로그인 확인)만 담는다.

import type { EmailOtpType } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { hmToMinutes } from "@/lib/time";
import { ApiError } from "@/lib/types";

/** 만료·재사용·위조 초대 링크 — Supabase Auth 응답을 이 단일 코드로 통일(존재 비노출) */
const INVITE_LINK_INVALID =
  "초대 링크가 만료되었거나 이미 사용되었습니다. 관리자에게 재발송을 요청해 주세요.";
const PASSWORD_MIN_LENGTH = 8;

function validationError(message: string): ApiError {
  return new ApiError("common.validation_failed", 400, message);
}

// ---------------------------------------------------------------------------
// 세션 (AUTH)
// ---------------------------------------------------------------------------

/** 현재 세션 이메일 — 온보딩 화면 인사말 등에 사용. 미인증이면 null. */
export async function getSessionEmail(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.email ?? null;
}

/** 로그인 실패 단일 문구 — 사유(미존재·불일치·비활성 ban) 무관(이메일 열거 방지) */
const LOGIN_FAILED = "이메일 또는 비밀번호가 올바르지 않습니다.";

/**
 * 로그인 (F-AUTH-02) — **서버 Route Handler(/api/auth/login) 경유**로 비밀번호를 검증한다.
 * 브라우저가 GoTrue를 직접 호출하면 실패 응답 바디가 사유별로 갈려(invalid_credentials vs
 * user_banned) 네트워크 레벨에서 계정 상태가 열거된다 — 서버 경유로 GoTrue 원 응답을 차단하고
 * 정규화된 단일 실패(auth.invalid_credentials/401)만 노출한다(REQ-AUTH-03·10·15).
 * 세션 쿠키는 서버가 Set-Cookie로 심으므로, 이후 브라우저 클라이언트는 쿠키에서 세션을 읽는다
 * (@supabase/ssr 쿠키 스킴 공유). onboarded는 서버 응답값을 사용한다.
 */
export async function login(
  email: string,
  password: string,
): Promise<{ onboarded: boolean }> {
  const normalized = email.trim().toLowerCase();
  let response: Response;
  try {
    response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: normalized, password }),
    });
  } catch {
    // 네트워크 장애 — 사유 노출 없이 동일 단일 실패로 흡수(기존 signInWithPassword 실패와 동형)
    throw new ApiError("auth.invalid_credentials", 401, LOGIN_FAILED);
  }

  if (!response.ok) {
    // 오답·미존재·비활성 ban 전부 서버가 단일 응답으로 흡수 — 바디를 신뢰하지 않고 고정 문구 사용
    throw new ApiError("auth.invalid_credentials", 401, LOGIN_FAILED);
  }

  const result = (await response.json().catch(() => null)) as {
    ok?: boolean;
    onboarded?: boolean;
  } | null;
  if (!result?.ok) {
    throw new ApiError("auth.invalid_credentials", 401, LOGIN_FAILED);
  }

  // 세션은 서버가 쿠키로 심었다. 브라우저 클라이언트 조회는 쿠키에서 세션을 재수화한다
  // (getUser는 매 호출 저장소(쿠키)를 읽는다). 후속 이동은 프록시가 쿠키로 인증을 재확인한다.
  await invalidateAll();
  return { onboarded: Boolean(result.onboarded) };
}

/** 로그아웃 — 세션 종료 후 전체 조회 무효화(캐시 잔존 방지). 이동 대상은 /login. */
export async function logout(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw toApiError(error);
  await invalidateAll();
}

// ---------------------------------------------------------------------------
// 초대 수락 (AUTH-INVITE)
// ---------------------------------------------------------------------------

export interface InviteTokenParams {
  tokenHash?: string | null;
  /** Supabase 이메일 OTP 유형 — 초대는 'invite', 비밀번호 재설정은 'recovery' */
  type?: string | null;
  /** PKCE 코드(폴백 경로) */
  code?: string | null;
}

/**
 * 초대 링크 토큰 → 세션 수립 (REQ-AUTH-13). 비밀번호 설정(F-AUTH-07)의 선행 단계다.
 *  1) 이미 세션이 있으면(detectSessionInUrl가 해시 토큰을 처리) 그대로 통과
 *  2) token_hash + type → verifyOtp(권장 경로 — 03_auth.md)
 *  3) code(PKCE) → exchangeCodeForSession(폴백)
 * 만료·재사용·위조·토큰 부재는 전부 auth.invalid_credentials/401로 통일한다(전용 앱 코드 없음).
 */
export async function verifyInviteToken(
  params: InviteTokenParams,
): Promise<void> {
  const supabase = getSupabaseBrowserClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) return;

  // implicit 플로우 폴백 — GoTrue /verify가 토큰을 쿼리가 아니라 **URL 해시**
  // (#access_token=…&refresh_token=…)로 실어 보내는 경우(2026-07-27 프로덕션 실측).
  // detectSessionInUrl은 클라이언트 생성 시 1회만 돌므로, 로그인 화면을 경유해 라우트가
  // 바뀐 뒤 남은 해시는 여기서 직접 세션으로 소비한다.
  if (
    typeof window !== "undefined" &&
    window.location.hash.includes("access_token=")
  ) {
    const p = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = p.get("access_token");
    const refreshToken = p.get("refresh_token");
    if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      // 성공·실패와 무관하게 토큰을 URL에 남기지 않는다(북마크·히스토리 잔존 방지)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      if (!error) return;
      throw new ApiError("auth.invalid_credentials", 401, INVITE_LINK_INVALID);
    }
  }

  if (params.tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: params.tokenHash,
      type: ((params.type as EmailOtpType) || "invite") as EmailOtpType,
    });
    if (!error) return;
    throw new ApiError("auth.invalid_credentials", 401, INVITE_LINK_INVALID);
  }

  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (!error) return;
    throw new ApiError("auth.invalid_credentials", 401, INVITE_LINK_INVALID);
  }

  throw new ApiError("auth.invalid_credentials", 401, INVITE_LINK_INVALID);
}

/**
 * 초대 수락 — 비밀번호 설정 (F-AUTH-07 · REQ-AUTH-13). 세션이 선 상태에서만 가능하다
 * (verifyInviteToken 선행). 성공 후 최초 확인(/onboarding) 완료 여부를 함께 돌려준다.
 */
export async function setInvitePassword(
  password: string,
): Promise<{ onboarded: boolean }> {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw validationError(
      `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`,
    );
  }
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error || !data.user) {
    // 세션 만료 등 — 재발송 안내로 유도
    throw new ApiError("auth.invalid_credentials", 401, INVITE_LINK_INVALID);
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", data.user.id)
    .maybeSingle();
  await invalidateAll();
  return { onboarded: Boolean(profile?.onboarded_at) };
}

// ---------------------------------------------------------------------------
// 최초 로그인 초기 확인 (ONB)
// ---------------------------------------------------------------------------

export interface OnboardingInput {
  displayName: string;
  timezone: string;
  workStart: string;
  workEnd: string;
  /**
   * 열람 범위 고지 수락 여부(REQ-ONB-07). **true가 아니면 RPC가 어떤 쓰기보다 먼저 거부한다**
   * (onb.disclosure_required/403 — db_migration/0500_complete_onboarding_disclosure_guard_fix.sql).
   * DEFAULT를 두지 않는 것이 그 마이그레이션의 요지라 인자를 빠뜨리면 함수 미발견으로 떨어진다 —
   * 호출 실수와 정책 위반이 구분되게 하려는 설계이므로 여기서도 선택 필드로 두지 않는다.
   */
  disclosureAck: boolean;
}

/**
 * complete_onboarding RPC가 RAISE로 던지는 도메인 코드에 상태·한국어 문안을 입힌다
 * (team.ts refineTeamError와 같은 관례 — toApiError는 코드 승격까지만 하고 status 400 ·
 * message=코드로 두므로 토스트에 코드가 샌다. session.ts는 동결이라 호출부에서 정제한다).
 */
const ONBOARDING_ERROR_TEXT: Record<
  string,
  { status: number; message: string }
> = {
  "onb.disclosure_required": {
    status: 403,
    message: "열람 범위 고지를 확인해야 초기 설정을 완료할 수 있습니다.",
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
};

function refineOnboardingError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = ONBOARDING_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

function validateProfileInput(input: OnboardingInput) {
  const name = input.displayName.trim();
  if (name.length < 1 || name.length > 30) {
    throw validationError("표시명은 1~30자여야 합니다.");
  }
  if (hmToMinutes(input.workEnd) <= hmToMinutes(input.workStart)) {
    throw validationError("근무 종료 시각은 시작 시각보다 늦어야 합니다.");
  }
}

/**
 * 최초 로그인 초기 확인 완료 (REQ-ONB-02) — complete_onboarding RPC가 프로필 확정·알림/메일 설정
 * 초기화·onboarded_at·disclosure_ack_at 기록을 원자적으로 처리한다(발급 시드와 겹쳐도 멱등).
 * work_start/end는 "HH:MM" 문자열 그대로 time 파라미터로 전달.
 *
 * **카테고리는 만들지 않는다** — 카테고리가 전사 공용으로 바뀌어 전역 시드(0900)가 담당하고
 * 온보딩 화면에도 선택 단계가 없다(db_migration/0500 §1 주석).
 */
export async function completeOnboarding(
  input: OnboardingInput,
): Promise<void> {
  validateProfileInput(input);
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc("complete_onboarding", {
    p_display_name: input.displayName.trim(),
    p_timezone: input.timezone,
    p_work_start: input.workStart,
    p_work_end: input.workEnd,
    p_disclosure_ack: input.disclosureAck,
  });
  if (error) throw refineOnboardingError(error);
  await invalidateAll();
}
