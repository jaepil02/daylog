"use client";

// AUTH-FORGOT (/forgot-password) — 비밀번호 재설정 요청 (F-AUTH-05).
// docs/07_screen/03_auth_onboarding.md §AUTH-FORGOT · docs/02_features/01_auth_onboarding.md F-AUTH-05.
//
// **계정 존재 여부를 응답으로 구분하지 않는다** — 존재할 때만 성공 문안을 주면 이 화면이
// 재직자 이메일 조회 도구가 된다(화면 명세 비고). 그래서 resetPasswordForEmail의 성공·실패를
// 가리지 않고 같은 조건형 완료 안내로 수렴시킨다. 형식 검증(common.validation_failed)만
// 제출 전에 인라인으로 돌려주고, 제출 이후에는 어떤 분기도 화면에 드러내지 않는다.
//
// 재요청 제한: 연속 요청 시 GoTrue가 429로 끊지만 그 응답도 노출하지 않는다 — 완료 안내로
// 흡수하고 재전송 버튼만 카운트다운 동안 비활성으로 둔다(명세 "재요청 제한 안내").
//
// 링크 회신 주소는 /reset-password다. 절대 URL이 필요해 NEXT_PUBLIC_SITE_URL을 우선 쓰고,
// 미설정 개발 환경에서는 window.location.origin으로 떨어진다(cron·mail 계층과 같은 관례).

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { TextField } from "@/components/ui/TextField";
import "./AuthForm.css";
import "./InviteAccept.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** 재전송 대기 — GoTrue 기본 메일 발송 간격(60초)과 같은 값 */
const RESEND_COOLDOWN_SEC = 60;

function resetRedirectUrl(): string {
  const base = (
    process.env.NEXT_PUBLIC_SITE_URL ??
    (typeof window !== "undefined" ? window.location.origin : "")
  ).replace(/\/$/, "");
  return `${base}/reset-password`;
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const request = async (address: string) => {
    setSubmitting(true);
    try {
      // 반환 error는 의도적으로 무시한다 — 미등록 주소·발송 실패·요청 제한을 구분해 보여주면
      // 계정 존재가 새어 나간다. 앱 테이블 쓰기가 없어 재시도 부작용도 없다.
      await getSupabaseBrowserClient().auth.resetPasswordForEmail(address, {
        redirectTo: resetRedirectUrl(),
      });
    } catch {
      // 네트워크 장애도 같은 완료 안내로 흡수한다(사유 노출 금지)
    } finally {
      setSubmitting(false);
      setSent(true);
      setCooldown(RESEND_COOLDOWN_SEC);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError("올바른 이메일 형식이 아닙니다.");
      return;
    }
    await request(trimmed);
  };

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
            {sent ? (
              /* 완료 안내 — 폼을 같은 화면에서 교체한다(별도 화면·모달을 만들지 않는다) */
              <>
                <div>
                  <h1 className="text-headline-sm font-bold">
                    메일을 확인해 주세요
                  </h1>
                  <p className="mt-2 text-body-md text-on-surface-variant">
                    입력한 주소가 등록되어 있으면 비밀번호 재설정 링크를
                    보냈습니다. 메일이 보이지 않으면 스팸함도 확인해 주세요.
                  </p>
                </div>
                <p className="auth-card__notice text-body-sm text-on-surface-variant">
                  <Icon name="info" size={16} />
                  링크는 일정 시간이 지나면 만료됩니다. 만료되면 이 화면에서 다시
                  요청할 수 있어요.
                </p>
                <Button
                  variant="outlined"
                  size="lg"
                  icon="refresh"
                  className="auth-card__submit"
                  loading={submitting}
                  disabled={submitting || cooldown > 0}
                  onClick={() => void request(email.trim().toLowerCase())}
                >
                  {cooldown > 0 ? `다시 보내기 (${cooldown}초)` : "다시 보내기"}
                </Button>
                <Link href="/login" className="invite-invalid__link text-center">
                  로그인 화면으로
                </Link>
              </>
            ) : (
              <>
                <div>
                  <h1 className="text-headline-sm font-bold">
                    비밀번호를 잊으셨나요
                  </h1>
                  <p className="mt-1 text-body-md text-on-surface-variant">
                    가입된 이메일 주소를 입력하면 비밀번호를 다시 설정할 수 있는
                    링크를 보내드려요.
                  </p>
                </div>

                <form
                  className="auth-card__form"
                  onSubmit={handleSubmit}
                  noValidate
                >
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
                  <Button
                    type="submit"
                    size="lg"
                    loading={submitting}
                    disabled={submitting}
                    className="auth-card__submit"
                  >
                    재설정 링크 받기
                  </Button>
                </form>

                <Link href="/login" className="invite-invalid__link text-center">
                  로그인 화면으로
                </Link>
              </>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}
