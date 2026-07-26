"use client";

// 브라우저 Supabase 클라이언트 — 조회(RLS 신뢰 직접 select)·RPC·인증(supabase.auth)에 사용.
// 컴포넌트/훅은 getSupabaseBrowserClient()로 단일 인스턴스를 공유한다.

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | null =
  null;

export function getSupabaseBrowserClient() {
  if (!browserClient) {
    // @supabase/ssr은 PKCE 플로우를 강제한다(flowType 옵션은 무시됨). 회원가입 확인 코드는
    // confirmation_token이 pkce_ 접두로 저장되지만, verifyOtp({ email, token, type:'signup' })
    // 6~8자리 코드 검증 경로는 이 접두를 처리하므로 OTP 방식이 정상 동작한다(E2E 실증).
    browserClient = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return browserClient;
}
