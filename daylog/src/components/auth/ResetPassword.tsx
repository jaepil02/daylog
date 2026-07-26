"use client";

// AUTH-RESET (/reset-password) — 복구 링크로 새 비밀번호 설정 (F-AUTH-05 · F-AUTH-02).
// docs/07_screen/03_auth_onboarding.md §AUTH-RESET.
//
// 흐름은 AUTH-INVITE와 같다 — 링크 토큰 → 세션 수립 → 비밀번호 설정 → 온보딩 여부로 분기.
// 그래서 토큰 처리(verifyInviteToken)와 비밀번호 갱신(setInvitePassword)을 그대로 재사용하고,
// **다른 것은 실패 문안과 다음 행동뿐이다**: 초대 만료는 관리자 재발송 요청으로, 재설정 만료는
// 사용자가 스스로 재요청(/forgot-password)으로 유도한다(화면 명세 도입부·비고).
//
// 이 화면은 인증 상태에서도 허용된다(proxy AUTHED_PUBLIC_PATHS) — 복구 링크가 세션을 만든 뒤
// 도달하는 화면이라 "인증됨"을 이유로 대시보드로 되돌리면 비밀번호를 바꿀 수 없다.

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  setInvitePassword,
  verifyInviteToken,
} from "@/lib/data/mutations/auth";
import { ApiError } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import "./AuthForm.css";
import "./InviteAccept.css";

const PASSWORD_MIN_LENGTH = 8;

interface ResetPasswordProps {
  tokenHash?: string;
  /** Supabase 이메일 OTP 유형 — 복구 링크는 'recovery' */
  type?: string;
  /** PKCE 코드(@supabase/ssr은 PKCE를 강제한다) */
  code?: string;
  /** GoTrue가 실패를 쿼리로 되돌려 보낸 경우(만료·사용 완료 등) */
  error?: string;
}

type Phase = "verifying" | "ready" | "invalid";

export function ResetPassword({
  tokenHash,
  type,
  code,
  error,
}: ResetPasswordProps) {
  const router = useRouter();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("verifying");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    (async () => {
      // GoTrue가 error 파라미터를 실어 되돌려 보냈으면 토큰 검증을 시도할 것도 없다
      if (error) {
        if (active) setPhase("invalid");
        return;
      }
      try {
        // 세션 수립(이미 세션이 있으면 통과) — 실패는 만료·재사용·위조로 간주.
        // 복구 링크의 기본 type은 'recovery'다(초대의 'invite'와 이 값만 다르다).
        await verifyInviteToken({ tokenHash, type: type ?? "recovery", code });
      } catch {
        if (active) setPhase("invalid");
        return;
      }
      if (active) setPhase("ready");
    })();

    return () => {
      active = false;
    };
    // 링크 파라미터는 마운트 시점 값으로 고정한다(복구 링크는 1회성)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    let valid = true;
    if (password.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(`비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`);
      valid = false;
    }
    if (confirm !== password) {
      setConfirmError("비밀번호가 일치하지 않습니다.");
      valid = false;
    }
    if (!valid) return;

    setFormError(null);
    setSubmitting(true);
    try {
      // 비밀번호 갱신 경로는 초대 수락과 동일하다(auth.updateUser + onboarded 판정)
      const { onboarded } = await setInvitePassword(password);
      router.replace(onboarded ? "/dashboard" : "/onboarding");
      // 성공 시 라우트 전환까지 로딩 유지
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) {
        // 세션 만료(auth.invalid_credentials)는 재요청 안내로 유도
        if (err.code === "auth.invalid_credentials") setPhase("invalid");
        else setFormError(err.message);
      } else {
        toast.apiError(err);
      }
    }
  };

  if (phase === "verifying") {
    return (
      <div className="auth-page auth-page--loading">
        <Spinner size={36} className="text-primary" />
      </div>
    );
  }

  if (phase === "invalid") {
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
            <div className="auth-card__body invite-invalid">
              <span className="invite-invalid__icon">
                <Icon name="link_off" size={28} />
              </span>
              <div>
                <h1 className="text-headline-sm font-bold">
                  유효한 재설정 링크가 아닙니다
                </h1>
                <p className="mt-2 text-body-md text-on-surface-variant">
                  링크가 만료되었거나 이미 사용되었습니다. 아래에서 재설정 메일을
                  다시 요청해 주세요.
                </p>
              </div>
              {/* 초대와 달리 사용자가 직접 다시 요청할 수 있다 — 그 자리에서 이어가게 한다 */}
              <Button
                size="lg"
                icon="mail"
                onClick={() => router.push("/forgot-password")}
              >
                재설정 메일 다시 요청
              </Button>
              <Link href="/login" className="invite-invalid__link">
                로그인 화면으로
              </Link>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  // phase === "ready"
  const meetsLength = password.length >= PASSWORD_MIN_LENGTH;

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
              <h1 className="text-headline-sm font-bold">
                새 비밀번호를 설정하세요
              </h1>
              <p className="mt-1 text-body-md text-on-surface-variant">
                설정을 마치면 새 비밀번호로 바로 로그인된 상태가 됩니다.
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
                label="새 비밀번호"
                type={showPassword ? "text" : "password"}
                name="new-password"
                autoComplete="new-password"
                placeholder={`${PASSWORD_MIN_LENGTH}자 이상`}
                required
                autoFocus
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
              <p className={`invite-rule ${meetsLength ? "invite-rule--ok" : ""}`}>
                <Icon
                  name={meetsLength ? "check_circle" : "radio_button_unchecked"}
                  size={16}
                />
                {PASSWORD_MIN_LENGTH}자 이상
              </p>
              <TextField
                label="비밀번호 확인"
                type={showPassword ? "text" : "password"}
                name="confirm-password"
                autoComplete="new-password"
                placeholder="비밀번호를 한 번 더 입력"
                required
                leadingIcon="lock"
                value={confirm}
                error={confirmError}
                disabled={submitting}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  if (confirmError) setConfirmError(null);
                }}
              />
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={submitting}
                className="auth-card__submit"
              >
                비밀번호 변경
              </Button>
            </form>
          </div>
        </Card>
      </main>
    </div>
  );
}
