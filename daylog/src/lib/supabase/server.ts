// 서버 Supabase 클라이언트 — Route Handler·서버 컴포넌트에서 쿠키 세션으로 생성.
// 사용자 세션(auth.uid())으로 RLS 경로를 탄다. next/headers cookies 사용.

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "./types";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // 서버 컴포넌트에서 호출된 경우 set은 무시된다(세션 갱신은 proxy가 담당).
          }
        },
      },
    },
  );
}
