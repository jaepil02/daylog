// service role Supabase 클라이언트 — 서버 전용(RLS 우회). 메일 이력 기록·전 사용자 합산 상한
// 집계 등 최소 지점만 사용한다. 절대 클라이언트 번들/브라우저에 노출 금지.
// 이 모듈은 "use client"를 붙이지 않으며, Route Handler(Node 런타임)에서만 import한다.

import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

export function createServiceRoleClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY 미설정 — .env.local에 service role 키를 넣어 주세요.",
    );
  }
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
