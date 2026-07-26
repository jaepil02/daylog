"use client";

// AUTH-FORGOT (/forgot-password) — 비밀번호 재설정 요청 (F-AUTH-05)
// 공개 경로다(proxy PUBLIC_PATHS). 계정 존재 여부는 응답으로 구분하지 않는다.

import { ForgotPassword } from "@/components/auth/ForgotPassword";

export default function ForgotPasswordPage() {
  return <ForgotPassword />;
}
