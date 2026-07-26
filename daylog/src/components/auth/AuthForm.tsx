"use client";

// AUTH-LOGIN (/login) — 로그인 전용 폼 (F-AUTH-02·13).
// 회원가입(/signup)·랜딩(/)·OTP 확인은 B2B 전환으로 제거됐다 — 계정은 admin이 발급한다.
// 로그인 성공: onboarded ? (redirectTo | /dashboard) : /onboarding.
// 실패는 서버 단일 문구(auth.invalid_credentials) 그대로 노출한다(이메일 열거 방지).

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { login } from "@/lib/data/mutations/auth";
import { ApiError } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { safeInternalPath, useAuthGuard } from "./useAuthGuard";
import "./AuthForm.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthFormProps {
  /** 로그인 성공 후 복귀할 내부 경로 (F-AUTH-04) */
  redirectTo?: string;
}

export function AuthForm({ redirectTo }: AuthFormProps) {
  const router = useRouter();
  const toast = useToast();
  const { ready } = useAuthGuard("guest", redirectTo);
  const safeRedirect = safeInternalPath(redirectTo);

  // Supabase 메일 링크의 implicit 폴백 복구 — redirect_to가 Auth 허용 목록에 없으면
  // GoTrue가 토큰·오류를 **URL 해시**에 실어 Site URL로 보내고, 서버 리다이렉트가 해시를
  // 끌고 로그인까지 온다(2026-07-27 프로덕션 실측). 해시는 서버(proxy)가 볼 수 없으므로
  // 여기(클라이언트)가 마지막 안전망이다 — 전용 화면으로 해시를 보존해 넘긴다.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.length < 2) return;
    const p = new URLSearchParams(hash.slice(1));
    if (
      !p.has("access_token") &&
      !p.has("token_hash") &&
      !p.has("error") &&
      !p.has("error_code")
    ) {
      return;
    }
    const dest = p.get("type") === "recovery" ? "/reset-password" : "/invite";
    router.replace(dest + hash);
  }, [router]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const afterLogin = (onboarded: boolean) => {
    router.replace(onboarded ? (safeRedirect ?? "/dashboard") : "/onboarding");
  };

  const handleServerError = (err: unknown) => {
    if (err instanceof ApiError) {
      // 로그인 실패는 서버 단일 문구 그대로 노출(이메일 열거 방지)
      setFormError(err.message);
    } else {
      toast.apiError(err);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    let valid = true;
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError("올바른 이메일 형식이 아닙니다.");
      valid = false;
    }
    if (password.length === 0) {
      setPasswordError("비밀번호를 입력해 주세요.");
      valid = false;
    }
    if (!valid) return;

    setFormError(null);
    setSubmitting(true);
    try {
      const { onboarded } = await login(trimmedEmail, password);
      afterLogin(onboarded);
      // 성공 시 라우트 전환까지 로딩 유지 — submitting 초기화 생략
    } catch (err) {
      setSubmitting(false);
      handleServerError(err);
    }
  };

  if (!ready) {
    return (
      <div className="auth-page auth-page--loading">
        <Spinner size={36} className="text-primary" />
      </div>
    );
  }

  return (
    <div className="auth-page">
      <main className="auth-page__inner animate-enter">
        <div className="auth-page__logo" aria-label="DayLog">
          <span className="auth-page__logo-mark">
            <Icon name="schedule" size={22} />
          </span>
          <span className="auth-page__logo-text">DayLog</span>
        </div>

        <Card variant="elevated" padded={false} className="auth-card">
          <div className="auth-card__body">
            <div>
              <h1 className="text-headline-sm font-bold">다시 만나서 반가워요</h1>
              <p className="mt-1 text-body-md text-on-surface-variant">
                발급받은 이메일과 비밀번호로 로그인하세요.
              </p>
            </div>

            {formError && (
              <div className="auth-card__error" role="alert">
                <Icon name="error" size={18} />
                <span>{formError}</span>
              </div>
            )}

            <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
              <TextField
                label="이메일"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                autoFocus
                leadingIcon="mail"
                value={email}
                error={emailError}
                disabled={submitting}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
              />
              <TextField
                label="비밀번호"
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                placeholder="비밀번호"
                required
                leadingIcon="lock"
                value={password}
                error={passwordError}
                disabled={submitting}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                trailing={
                  <IconButton
                    icon={showPassword ? "visibility_off" : "visibility"}
                    label={showPassword ? "비밀번호 숨기기" : "비밀번호 표시"}
                    size="sm"
                    disabled={submitting}
                    onClick={() => setShowPassword((v) => !v)}
                  />
                }
              />
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={submitting}
                className="auth-card__submit"
              >
                로그인
              </Button>
            </form>

            {/* 비밀번호 재설정 진입점 — 폼 하단 링크(F-AUTH-05, 화면 명세 AUTH-LOGIN) */}
            <p className="auth-card__switch text-body-sm">
              <Link href="/forgot-password">비밀번호를 잊으셨나요?</Link>
            </p>

            <p className="auth-card__notice text-body-sm text-on-surface-variant">
              <Icon name="info" size={16} />
              계정은 관리자가 발급합니다. 계정이 필요하면 관리자에게 문의하세요.
            </p>
          </div>
        </Card>
      </main>
    </div>
  );
}
