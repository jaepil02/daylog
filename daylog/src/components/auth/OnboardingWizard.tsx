"use client";

// ONB-SETUP — 최초 로그인 초기 확인 (F-ONB-01·02·04·05).
// **자기 온보딩이 아니다** — 표시명·팀·역할·기본 카테고리는 발급 시점에 서버가 이미 시드했다(F-ONB-03).
// 사용자가 하는 일은: ① 표시명·시간대·근무시간 확인·조정 ② 열람 범위 고지 수락뿐이다.
// → completeOnboarding(complete_onboarding RPC, 발급 시드와 겹쳐도 멱등) → /dashboard.
//
// 열람 범위 고지는 완료 단계에 있고 확인해야 완료된다(REQ-ONB-07 · REQ-TEAM-17). 팀 범위 읽기
// 확장(ADR-16)을 수용하기 위한 전제라 "고지 없이 배포 금지"가 요구사항에 박혀 있어, 노출로 끝내지
// 않고 체크 없이는 완료 버튼이 눌리지 않게 막는다. 확인 사실은 profiles.disclosure_ack_at에 남고
// 게이트도 UI에만 있지 않다 — complete_onboarding이 p_disclosure_ack=false를 어떤 쓰기보다 먼저
// 거부한다(0500). 사후 열람은 설정 화면 상시 노출 섹션이 담당한다(같은 문안 모듈 공유).

import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { completeOnboarding, logout } from "@/lib/data/mutations/auth";
import { useMyTeams, useProfile } from "@/lib/data/queries";
import { ApiError, USER_ROLE_LABEL } from "@/lib/types";
import {
  WorkTimeFields,
  validateWorkTime,
} from "@/components/settings/WorkTimeFields";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { DisclosureContent } from "@/components/disclosure/DisclosureContent";
import "./OnboardingWizard.css";

const STEPS = [
  { key: "confirm", label: "계정 확인" },
  { key: "work", label: "근무 시간" },
  { key: "disclosure", label: "열람 범위" },
] as const;

const TIMEZONES: { value: string; label: string }[] = [
  { value: "Asia/Seoul", label: "Asia/Seoul (서울, UTC+9)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (도쿄, UTC+9)" },
  { value: "Asia/Shanghai", label: "Asia/Shanghai (상하이, UTC+8)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (싱가포르, UTC+8)" },
  { value: "Asia/Bangkok", label: "Asia/Bangkok (방콕, UTC+7)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (인도, UTC+5:30)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (두바이, UTC+4)" },
  { value: "Europe/London", label: "Europe/London (런던, UTC+0/+1)" },
  { value: "Europe/Paris", label: "Europe/Paris (파리, UTC+1/+2)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (베를린, UTC+1/+2)" },
  { value: "America/New_York", label: "America/New_York (뉴욕, UTC-5/-4)" },
  { value: "America/Chicago", label: "America/Chicago (시카고, UTC-6/-5)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (LA, UTC-8/-7)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (시드니, UTC+10/+11)" },
  { value: "UTC", label: "UTC (협정 세계시)" },
];

// 발급 시 시드된 기본 카테고리 미리보기(complete_onboarding·발급 시드가 만드는 4종과 동일)
const DEFAULT_CATEGORY_PREVIEW: { name: string; color: string }[] = [
  { name: "일반 업무", color: "#7E57C2" },
  { name: "회의", color: "#00897B" },
  { name: "학습", color: "#E8871E" },
  { name: "기타", color: "#78909C" },
];

export function OnboardingWizard() {
  const router = useRouter();
  const toast = useToast();
  const profile = useProfile();
  const myTeams = useMyTeams();

  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Seoul");
  const [workStart, setWorkStart] = useState("09:00");
  const [workEnd, setWorkEnd] = useState("18:00");
  const [nameError, setNameError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // 열람 범위 고지 확인 — 완료 게이트(REQ-ONB-07). completeOnboarding에 그대로 실려 간다.
  const [disclosureAcked, setDisclosureAcked] = useState(false);
  // 시드된 값으로 폼을 1회 프리필한다(발급 시점 값 확인·조정)
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (profile && !hydrated) {
      setDisplayName(profile.displayName ?? "");
      setTimezone(profile.timezone || "Asia/Seoul");
      setWorkStart(profile.workStart || "09:00");
      setWorkEnd(profile.workEnd || "18:00");
      setHydrated(true);
    }
  }, [profile, hydrated]);

  // 발급 시 지정된 팀·역할(읽기 전용 확인)
  const seededTeam =
    myTeams && myTeams.length > 0 ? myTeams[0] : null;

  const validateProfile = () => {
    const name = displayName.trim();
    if (name.length < 1 || name.length > 30) {
      setNameError("표시명은 1~30자여야 합니다.");
      return false;
    }
    return true;
  };

  const validateWork = () => {
    const wErr = validateWorkTime(workStart, workEnd);
    setTimeError(wErr);
    return wErr === null;
  };

  const goNext = () => {
    if (step === 0 && !validateProfile()) return;
    if (step === 1 && !validateWork()) return;
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const goPrev = () => setStep((s) => Math.max(s - 1, 0));

  const handleComplete = async () => {
    if (submitting) return;
    if (!validateProfile()) {
      setStep(0);
      return;
    }
    if (!validateWork()) {
      setStep(1);
      return;
    }
    // 버튼이 이미 비활성이라 정상 경로로는 닿지 않는다 — 키보드·프로그램적 호출까지 막는 방어다.
    if (!disclosureAcked) {
      setSubmitError("열람 범위 고지를 확인해 주세요.");
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await completeOnboarding({
        displayName: displayName.trim(),
        timezone,
        workStart,
        workEnd,
        // RPC가 어떤 쓰기보다 먼저 검사한다 — false면 onb.disclosure_required/403
        // (db_migration/0500_complete_onboarding_disclosure_guard_fix.sql)
        disclosureAck: disclosureAcked,
      });
      router.replace("/dashboard");
      // 성공 시 라우트 전환까지 로딩 유지 — submitting 초기화 생략
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) setSubmitError(err.message);
      else toast.apiError(err);
    }
  };

  const handleLogout = async () => {
    if (submitting) return;
    try {
      await logout();
      router.replace("/login");
    } catch (err) {
      toast.apiError(err);
    }
  };

  return (
    <div className="onb-page">
      <main className="onb-page__inner animate-enter">
        <div className="onb-page__head">
          <span className="onb-page__logo-mark">
            <Icon name="schedule" size={22} />
          </span>
          <div>
            <h1 className="text-headline-sm font-bold">DayLog 시작하기</h1>
            <p className="mt-1 text-body-md text-on-surface-variant">
              {profile?.email ? `${profile.email} 계정의 ` : ""}시간대·근무시간을
              확인하고 열람 범위 고지에 동의하면 바로 시작할 수 있어요.
            </p>
          </div>
        </div>

        <ol className="onb-stepper" aria-label="초기 확인 진행 단계">
          {STEPS.map((s, i) => (
            <Fragment key={s.key}>
              {i > 0 && (
                <li
                  aria-hidden
                  className={cn(
                    "onb-stepper__line",
                    i <= step && "onb-stepper__line--done",
                  )}
                />
              )}
              <li
                className={cn(
                  "onb-stepper__item",
                  i === step && "onb-stepper__item--active",
                  i < step && "onb-stepper__item--done",
                )}
                aria-current={i === step ? "step" : undefined}
              >
                <span className="onb-stepper__dot">
                  {i < step ? <Icon name="check" size={16} /> : i + 1}
                </span>
                <span className="onb-stepper__label">{s.label}</span>
              </li>
            </Fragment>
          ))}
        </ol>

        <Card variant="elevated" padded={false} className="onb-card">
          <div className="onb-card__body">
            {step === 0 && (
              <div className="onb-step">
                <div>
                  <h2 className="text-title-lg font-bold">
                    발급된 계정을 확인하세요
                  </h2>
                  <p className="mt-1 text-body-md text-on-surface-variant">
                    이름·팀·역할은 관리자가 지정했어요. 표시명은 필요하면 조정할 수
                    있어요(팀·역할 변경은 관리자에게 요청).
                  </p>
                </div>
                <TextField
                  label="표시명"
                  required
                  placeholder="예: 김데이"
                  leadingIcon="person"
                  value={displayName}
                  error={nameError}
                  supportingText="대시보드 인사·메일 리포트에 사용돼요. 1~30자"
                  maxLength={30}
                  autoFocus
                  disabled={submitting}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                />
                <div className="onb-recap">
                  <div className="onb-recap__row">
                    <span className="onb-recap__key">팀</span>
                    <span>{seededTeam?.team.name ?? "미배정"}</span>
                  </div>
                  <div className="onb-recap__row">
                    <span className="onb-recap__key">역할</span>
                    <span>
                      {seededTeam ? USER_ROLE_LABEL[seededTeam.role] : "—"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="onb-step">
                <div>
                  <h2 className="text-title-lg font-bold">근무 시간을 확인하세요</h2>
                  <p className="mt-1 text-body-md text-on-surface-variant">
                    이 시간 범위에 30분 단위 기록 슬롯이 생성돼요. 설정에서 언제든
                    바꿀 수 있어요.
                  </p>
                </div>
                <Select
                  label="시간대"
                  required
                  leadingIcon="public"
                  value={timezone}
                  disabled={submitting}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </Select>
                <WorkTimeFields
                  className="onb-times"
                  withIcon
                  disabled={submitting}
                  workStart={workStart}
                  workEnd={workEnd}
                  error={timeError}
                  onChange={(p) => {
                    if (p.workStart !== undefined) setWorkStart(p.workStart);
                    if (p.workEnd !== undefined) setWorkEnd(p.workEnd);
                    if (timeError) setTimeError(null);
                  }}
                />
              </div>
            )}

            {step === 2 && (
              <div className="onb-step onb-step--disclosure">
                <div>
                  <h2 className="text-title-lg font-bold">
                    열람 범위를 확인하세요
                  </h2>
                  <p className="mt-1 text-body-md text-on-surface-variant">
                    협업·업무 배분을 위해 팀 리더·관리자가 아래 데이터를 열람할 수
                    있어요. 확인 후 시작할 수 있어요.
                  </p>
                </div>

                {/* 열람 범위 고지 — 문안·렌더는 설정 화면과 공유하는 단일 모듈이다.
                    **이 박스가 이 화면의 유일한 스크롤 소유자다**(화면 명세 레이아웃 항) —
                    문안이 길어져도 페이지는 늘어나지 않고 시작하기 버튼도 밀려나지 않는다. */}
                <section
                  className="onb-disclosure"
                  aria-labelledby="onb-disclosure-title"
                >
                  <h3
                    id="onb-disclosure-title"
                    className="onb-disclosure__title"
                  >
                    <Icon name="visibility" size={18} />팀 리더·관리자 열람 범위 안내
                  </h3>
                  <div className="onb-disclosure__scroll">
                    <DisclosureContent />
                  </div>
                </section>

                {/* 확인 체크·안내는 넓은 화면에서 고지 박스 옆 열로 간다(2단 격자) */}
                <div className="onb-step__side">
                  <label className="onb-ack">
                    <input
                      type="checkbox"
                      className="onb-ack__box"
                      checked={disclosureAcked}
                      disabled={submitting}
                      onChange={(e) => {
                        setDisclosureAcked(e.target.checked);
                        if (submitError) setSubmitError(null);
                      }}
                    />
                    <span>
                      위 열람 범위를 확인했으며, 팀 리더·관리자가 해당 데이터를
                      열람할 수 있음에 동의합니다.
                    </span>
                  </label>

                  <div className="onb-recap">
                    <p className="onb-recap__note">
                      기본 카테고리는 이미 만들어져 있어요(설정에서 추가·수정 가능).
                    </p>
                    <ul className="onb-cats">
                      {DEFAULT_CATEGORY_PREVIEW.map((c) => (
                        <li key={c.name} className="onb-cat">
                          <CategoryDot color={c.color} name={c.name} />
                        </li>
                      ))}
                    </ul>
                  </div>

                  {submitError && (
                    <div className="onb-error" role="alert">
                      <Icon name="error" size={18} />
                      <span>{submitError}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="onb-actions">
              {step > 0 ? (
                <Button
                  variant="outlined"
                  icon="chevron_left"
                  onClick={goPrev}
                  disabled={submitting}
                >
                  이전
                </Button>
              ) : (
                <span className="onb-actions__spacer" aria-hidden />
              )}
              {step < STEPS.length - 1 ? (
                <Button onClick={goNext}>다음</Button>
              ) : (
                <Button
                  loading={submitting}
                  disabled={!disclosureAcked}
                  onClick={handleComplete}
                >
                  확인 완료하고 시작하기
                </Button>
              )}
            </div>
          </div>
        </Card>

        <button
          type="button"
          className="onb-page__logout"
          onClick={handleLogout}
          disabled={submitting}
        >
          다른 계정으로 로그인
        </button>
      </main>
    </div>
  );
}
