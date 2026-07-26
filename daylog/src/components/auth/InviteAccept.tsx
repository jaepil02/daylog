"use client";

// AUTH-INVITE — 초대 수락·비밀번호 설정 (F-AUTH-07 · REQ-AUTH-13).
// 흐름: 링크 토큰 → 세션 수립(verifyInviteToken) → 발급 정보(이름·팀·역할) 읽기 전용 표시
//       → 비밀번호 설정(setInvitePassword) → /onboarding(최초 로그인 초기 확인).
// 이 화면은 계정을 만들지 않는다 — 계정은 admin 발급 시점에 이미 있고 여기선 비밀번호만 정한다.
// 만료·재사용 링크는 전용 앱 코드 없이 재발송 안내로 유도한다(문안은 화면 명세).

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  setInvitePassword,
  verifyInviteToken,
} from "@/lib/data/mutations/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ApiError } from "@/lib/types";
import { USER_ROLE_LABEL, type UserRole } from "@/lib/types";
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

interface InviteAcceptProps {
  tokenHash?: string;
  type?: string;
  code?: string;
}

interface IssuedInfo {
  email: string | null;
  displayName: string | null;
  teamName: string | null;
  role: UserRole | null;
}

type Phase = "verifying" | "ready" | "invalid";

export function InviteAccept({ tokenHash, type, code }: InviteAcceptProps) {
  const router = useRouter();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("verifying");
  const [info, setInfo] = useState<IssuedInfo | null>(null);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();

    (async () => {
      try {
        // 세션 수립(이미 세션이 있으면 통과) — 실패는 만료·재사용·위조로 간주
        await verifyInviteToken({ tokenHash, type, code });
      } catch {
        if (active) setPhase("invalid");
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        setPhase("invalid");
        return;
      }

      // 이미 최초 확인까지 마친 사용자가 초대 링크로 진입 → 대시보드
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, onboarded_at")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      if (profile?.onboarded_at) {
        router.replace("/dashboard");
        return;
      }

      // 발급 정보(팀·역할) — 읽기 전용 표시
      const { data: membership } = await supabase
        .from("team_members")
        .select("role, teams(name)")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active) return;

      // PostgREST to-one 임베드는 객체지만, 관계 추론에 따라 배열로 오는 경우도 방어한다
      const t = (
        membership as {
          teams?: { name?: string } | { name?: string }[] | null;
        } | null
      )?.teams;
      const teamName = Array.isArray(t)
        ? (t[0]?.name ?? null)
        : (t?.name ?? null);

      setInfo({
        email: user.email ?? null,
        displayName: profile?.display_name ?? null,
        teamName,
        role: (membership?.role as UserRole | null) ?? null,
      });
      setPhase("ready");
    })();

    return () => {
      active = false;
    };
    // 링크 파라미터는 마운트 시점 값으로 고정한다(초대 수락은 1회성)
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
      const { onboarded } = await setInvitePassword(password);
      router.replace(onboarded ? "/dashboard" : "/onboarding");
      // 성공 시 라우트 전환까지 로딩 유지
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) {
        // 세션 만료(auth.invalid_credentials)는 재발송 안내로 유도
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
                  유효한 초대 링크가 아닙니다
                </h1>
                <p className="mt-2 text-body-md text-on-surface-variant">
                  초대 링크가 만료되었거나 이미 사용되었습니다. 관리자에게 초대
                  재발송을 요청해 주세요.
                </p>
              </div>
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
                DayLog에 오신 것을 환영해요
              </h1>
              <p className="mt-1 text-body-md text-on-surface-variant">
                아래 정보로 계정이 발급되었습니다. 비밀번호를 설정하면 시작할 수
                있어요.
              </p>
            </div>

            {/* 발급 정보 — 읽기 전용(잘못됐으면 관리자에게 수정 요청) */}
            <dl className="invite-info">
              <div className="invite-info__row">
                <dt>이메일</dt>
                <dd>{info?.email ?? "—"}</dd>
              </div>
              <div className="invite-info__row">
                <dt>이름</dt>
                <dd>{info?.displayName ?? "—"}</dd>
              </div>
              <div className="invite-info__row">
                <dt>팀</dt>
                <dd>{info?.teamName ?? "—"}</dd>
              </div>
              <div className="invite-info__row">
                <dt>역할</dt>
                <dd>{info?.role ? USER_ROLE_LABEL[info.role] : "—"}</dd>
              </div>
            </dl>

            {formError && (
              <div className="auth-card__error" role="alert">
                <Icon name="error" size={18} />
                <span>{formError}</span>
              </div>
            )}

            <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
              <TextField
                label="비밀번호"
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
              <p
                className={`invite-rule ${meetsLength ? "invite-rule--ok" : ""}`}
              >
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
                비밀번호 설정하고 시작하기
              </Button>
            </form>
          </div>
        </Card>
      </main>
    </div>
  );
}
