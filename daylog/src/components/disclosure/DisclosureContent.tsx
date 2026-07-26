"use client";

// 열람 범위 고지 — **문안 정본 단일 소스** (REQ-TEAM-17 · ADR-16 · D26).
//
// 소비처가 둘이다:
//   · ONB-SETUP 완료 단계 — 확인 후 완료(docs/07_screen/03_auth_onboarding.md:128 "열람 범위 고지")
//   · SET-MAIN '열람 범위 고지' 섹션 — 상시 노출(docs/07_screen/11_settings.md:50·58)
// 두 화면이 같은 내용을 각자 적으면 한쪽만 개정돼 **고지 문안이 갈라진다**. 고지는 팀 범위
// 읽기 확장(ADR-16)을 수용하기 위한 법적 성격의 약속이라 그 불일치가 곧 고지 실패다.
// 그래서 문안도 렌더도 여기 하나로 두고, 소비처는 감싸는 껍데기(카드·단계)만 갖는다.
//
// 이 컴포넌트에 **접기/닫기 상태를 두지 않는다** — 상태를 두는 순간 고지가 아니라 배너가 된다.
// 설정 화면의 "닫아도 다음 진입에 다시 보인다"(REQ-TEAM-17)는 애초에 닫을 수 없게 해 만족시킨다.
//
// 열람 범위는 **6종**이다(2026-07-23 B2B 2차 확장 — 5종에서 확장, +일별 근무 스케줄 · REQ-GLB-20).
// 카테고리·알림 설정 근무값·일별 근무 스케줄은 팀원이 "쓴 기록"이 아니라 드릴다운 표시·효율 분모
// 계산에 쓰이는 부속 데이터지만, 열람되는 것은 사실이므로 고지 대상에 포함한다.

import { Icon } from "@/components/ui/Icon";
import "./DisclosureContent.css";

export interface DisclosureItem {
  icon: string;
  title: string;
  detail: string;
}

/** 열람 범위 6종 — REQ-TEAM-17·REQ-GLB-20 정본(07_screen/12_team.md 비고·11_settings.md:58과 같은 목록) */
export const DISCLOSURE_SCOPE: DisclosureItem[] = [
  {
    icon: "edit_note",
    title: "업무 기록 (메모 원문 포함)",
    detail:
      "30분 슬롯별 기록과 메모 원문이 그대로 보입니다. 요약이나 가공본이 아니라 작성한 문장 그대로입니다.",
  },
  {
    icon: "beach_access",
    title: "휴가 내역 (종류·메모)",
    detail:
      "휴가 일자와 종류(연차·병가·공가·기타), 반차 구분, 휴가 메모가 보입니다.",
  },
  {
    icon: "task_alt",
    title: "태스크",
    detail:
      "팀에 연결된 태스크의 제목·상태·기한·난이도·제한 시간과 진행 상황이 보입니다.",
  },
  {
    icon: "palette",
    title: "카테고리 이름·색 (부속)",
    detail:
      "업무 기록 드릴다운에서 어떤 카테고리에 기록했는지 표시하기 위한 부속 데이터입니다.",
  },
  {
    icon: "notifications",
    title: "알림 설정의 근무 관련 값 (부속)",
    detail:
      "제외 시간대·주말 제외 설정이 보입니다. 효율 점수의 분모(기록 의무 슬롯)를 계산하는 데 쓰입니다.",
  },
  {
    icon: "punch_clock",
    title: "일별 근무 스케줄 (출퇴근 시각)",
    detail:
      "자율출근제로 설정한 날짜별 출근·퇴근 시각이 보입니다. 효율 점수의 분모(근무 window)와 기록률 계산 기준으로 쓰입니다.",
  },
];

/** 열람 불가 범위 — 무엇이 보이는지만 적고 무엇이 보이지 않는지를 빼면 고지가 과대 해석된다 */
export const DISCLOSURE_HIDDEN: string[] = [
  "다른 팀의 리더는 내 기록을 열람할 수 없습니다.",
  "같은 팀이라도 일반 구성원(MEMBER)끼리는 서로의 기록을 열람할 수 없습니다.",
  "타임시트 확정본은 관리자와 대상 본인만 열람합니다 — 설정 화면의 '내 타임시트' 섹션이 본인 열람 경로입니다.",
];

/**
 * 고지 본문. 껍데기(설정 섹션 카드 / 온보딩 단계 블록)는 소비처가 씌운다.
 *
 * 목적 문장을 함께 싣는 이유: 열람 사실만 나열하면 감시로 읽힌다. 03_auth_onboarding.md:128이
 * "감시가 아니라 협업·업무 배분을 위한 열람임을 함께 밝힌다"를 요구하며, 11_settings.md:58은
 * "효율 점수는 리더가 조회하는 관리 지표임을 함께 밝힌다"를 요구한다 — 둘 다 여기 담는다.
 */
export function DisclosureContent() {
  return (
    <div className="disc">
      <p className="disc__intro">
        내가 속한 팀의 <strong>리더</strong>와 <strong>관리자(admin)</strong>는 아래 6종을
        열람할 수 있습니다. 감시가 아니라 <strong>협업과 업무 배분</strong>을 위한 열람이며,
        효율 점수는 리더가 조회하는 관리 지표입니다.
      </p>

      <ul className="disc__list">
        {DISCLOSURE_SCOPE.map((item) => (
          <li key={item.title} className="disc__item">
            <span className="disc__item-icon">
              <Icon name={item.icon} size={18} />
            </span>
            <div className="disc__item-text">
              <p className="disc__item-title">{item.title}</p>
              <p className="disc__item-detail">{item.detail}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="disc__block disc__block--filled">
        <p className="disc__block-title">
          <Icon name="badge" size={16} />
          같은 팀 구성원에게 보이는 정보
        </p>
        <p className="disc__block-body">
          프로필의 <strong>표시명과 이메일</strong>은 같은 팀 구성원에게 보입니다.
        </p>
      </div>

      <div className="disc__block">
        <p className="disc__block-title">
          <Icon name="visibility_off" size={16} />
          열람할 수 없는 범위
        </p>
        <ul className="disc__hidden">
          {DISCLOSURE_HIDDEN.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
