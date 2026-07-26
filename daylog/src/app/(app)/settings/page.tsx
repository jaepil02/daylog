"use client";

// SET-MAIN — 프로필·알림·메일 리포트·내 타임시트·열람 범위 고지·카테고리·회사 정책.
//
// 메일 리포트·내 타임시트는 별도 화면 코드 없이 이 화면의 섹션으로 통합된다(화면 19 불변,
// docs/07_screen/11_settings.md). 열람 범위 고지는 **상시 노출**이며 닫기 컨트롤이 없다
// (REQ-TEAM-17 — 팀장 열람이 성립하는 전제 조건이라 배너가 아니라 고지여야 한다).
//
// 2단 배치(좌측 섹션 목차 + 우측 폼)·스크롤 소유·모바일 섹션 탭은 SettingsLayout이 갖는다.
// 구 `mx-auto max-w-3xl` 좁힘은 제거했다 — 폼 화면 폭 예외가 폐지됐다(원칙 7).

import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsLayout } from "@/components/settings/SettingsLayout";

export default function SettingsPage() {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      <PageHeader
        title="설정"
        description="프로필·카테고리·알림·메일 리포트·타임시트를 관리하고 열람 범위를 확인합니다."
      />
      <SettingsLayout />
    </div>
  );
}
