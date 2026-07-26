"use client";

// SET-MAIN '열람 범위 고지' 섹션 (docs/07_screen/11_settings.md:50·58, REQ-TEAM-17 · ADR-16 · D26).
//
// **상시 노출이며 닫는 컨트롤을 두지 않는다.** 온보딩 1회 고지(ONB-SETUP)와 별개로, 사용자가
// 닫아도 다음 진입에 다시 보여야 한다는 것이 요구사항이다 — 팀장 열람(메모 원문 포함 전체 공개)이
// 성립하는 전제 조건이 "당사자가 언제든 확인할 수 있는 고지"이기 때문이다(ADR-16 전제).
//
// 문안·렌더는 온보딩과 **같은 모듈**을 쓴다(components/disclosure/DisclosureContent) — 이 파일은
// 설정 화면의 섹션 카드 껍데기만 담당한다. 고지 내용을 여기 다시 적으면 두 화면의 문안이 갈라진다.

import { SettingsSection } from "@/components/settings/SettingsSection";
import { DisclosureContent } from "@/components/disclosure/DisclosureContent";

export function DisclosureSection() {
  return (
    <SettingsSection
      title="열람 범위 고지"
      description="팀 리더와 관리자가 내 데이터 중 무엇을 볼 수 있는지 안내합니다."
      icon="visibility"
    >
      <DisclosureContent />
    </SettingsSection>
  );
}
