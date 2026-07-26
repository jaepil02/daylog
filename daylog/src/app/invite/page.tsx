"use client";

// AUTH-INVITE (/invite) — 초대 수락·비밀번호 설정 (F-AUTH-07)
// 초대 메일 링크의 토큰(token_hash·type 또는 PKCE code)으로 세션을 수립하고 비밀번호를 설정한다.

import { use } from "react";
import { InviteAccept } from "@/components/auth/InviteAccept";

export default function InvitePage({
  searchParams,
}: {
  // Next 16: searchParams는 Promise. Supabase 초대 링크는 token_hash+type(권장) 또는 code(PKCE)를 싣는다.
  searchParams: Promise<{
    token_hash?: string;
    type?: string;
    code?: string;
  }>;
}) {
  const params = use(searchParams);
  return (
    <InviteAccept
      tokenHash={params.token_hash}
      type={params.type}
      code={params.code}
    />
  );
}
