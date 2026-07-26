"use client";

// AUTH-LOGIN (/login) — 로그인 전용(회원가입/signup 제거, B2B 전환)

import { use } from "react";
import { AuthForm } from "@/components/auth/AuthForm";

export default function LoginPage({
  searchParams,
}: {
  // Next 16: searchParams는 Promise — 클라이언트 페이지에서는 use()로 언랩
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const { redirectTo } = use(searchParams);
  return <AuthForm redirectTo={redirectTo} />;
}
