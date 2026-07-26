"use client";

// ONB-SETUP (/onboarding) — 가입 직후 1회 초기 설정 (F-ONB-01·02)
// 미인증 → /login, 온보딩 완료자 → /dashboard (useAuthGuard)

import { OnboardingWizard } from "@/components/auth/OnboardingWizard";
import { useAuthGuard } from "@/components/auth/useAuthGuard";
import { Spinner } from "@/components/ui/Spinner";

export default function OnboardingPage() {
  const { ready } = useAuthGuard("pending-onboarding");

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-primary">
        <Spinner size={36} />
      </div>
    );
  }

  return <OnboardingWizard />;
}
