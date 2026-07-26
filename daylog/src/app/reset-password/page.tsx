"use client";

// AUTH-RESET (/reset-password) — 복구 링크로 새 비밀번호 설정 (F-AUTH-05)
// 인증 상태에서도 머무는 공개 경로다(proxy AUTHED_PUBLIC_PATHS) — 복구 링크가 세션을 만든 뒤
// 도달하는 화면이라 인증됨을 이유로 대시보드로 되돌리면 비밀번호를 바꿀 수 없다.

import { use } from "react";
import { ResetPassword } from "@/components/auth/ResetPassword";

export default function ResetPasswordPage({
  searchParams,
}: {
  // Next 16: searchParams는 Promise — 클라이언트 페이지에서는 use()로 언랩.
  // 복구 링크는 token_hash+type(권장) 또는 code(PKCE)를 싣고, 실패 시 error를 되돌려 보낸다.
  searchParams: Promise<{
    token_hash?: string;
    type?: string;
    code?: string;
    error?: string;
  }>;
}) {
  const params = use(searchParams);
  return (
    <ResetPassword
      tokenHash={params.token_hash}
      type={params.type}
      code={params.code}
      error={params.error}
    />
  );
}
