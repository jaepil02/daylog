// 효율 등급 카드 — **대형 등급 문자(A~D)** + 보조 점수 표기 (F-EFF-01 · F-EFF-04 · F-EFF-05)
//
// **등급이 주인공이다**(미팅 요구 9 — 인사고과 형식). 종전에는 점수가 대형이고 등급이 배지였는데,
// 사용자가 먼저 읽어야 하는 값은 등급이므로 크기를 뒤집었다 — 등급을 크게, 점수를 "87.5점 / 100"
// 보조 표기로 둔다. 점수를 지우지는 않는다: 등급만 남기면 컷오프 근처의 차이가 보이지 않는다.
//
// **등급을 여기서 계산하지 않는다.** 컷오프는 회사 정책값(app_settings.grade_a/b/c_min)이라
// 화면이 상수로 들고 있으면 정책을 바꿔도 표시가 따라가지 않고, 같은 점수가 화면마다 다른
// 등급으로 보인다. calc_efficiency·member_summary가 그 컷오프로 이미 판정한 grade를 그대로 쓴다
// (점수가 NULL이면 등급도 NULL이다 — 표본 부족 게이트, F-EFF-05).
//
// **색은 보조 축이다**(§5-2): 등급 문자와 점수 수치를 함께 적으므로 색만으로 구분하지 않는다.
// D 등급에 낙인 문안을 쓰지 않는다 — 상태를 적고 개선 여지는 성분 분해 카드가 설명한다.

import { type EfficiencySummary } from "@/lib/types";
import { formatMinutes } from "@/lib/time";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { GRADE_TONE } from "./grade";
import "./grade.css";
import "./ScoreCard.css";

export function ScoreCard({ summary }: { summary: EfficiencySummary }) {
  const { score, grade, concurrency } = summary;
  return (
    <Card variant="filled" className="eff-score">
      <h2 className="eff-score__label">효율 등급</h2>
      {score === null ? (
        // 표본 부족(기록 슬롯 < 4) 안내 (F-EFF-05)
        <div className="eff-score__insufficient">
          <Icon name="info" size={28} />
          <p className="eff-score__insufficient-title">
            기록이 부족하여 등급을 산출할 수 없습니다
          </p>
          <p className="eff-score__hint">
            기간 내 기록 슬롯이 4개 이상 쌓이면 등급과 점수가 계산됩니다.
          </p>
        </div>
      ) : (
        <div className="eff-score__body">
          {grade === null ? (
            <p className="eff-score__grade-none">등급 미산출</p>
          ) : (
            <p
              className={`eff-score__grade ${GRADE_TONE[grade]}`}
              aria-label={`${grade}등급`}
            >
              {grade}
            </p>
          )}
          <p className="eff-score__value-row">
            <span className="eff-score__value">{score}점</span>
            <span className="eff-score__max">/ 100</span>
          </p>
          <p className="eff-score__hint">
            회사 정책 컷오프 기준 절대평가입니다.
          </p>
        </div>
      )}
      <p className="eff-score__meta">
        기록 {summary.loggedSlots}/{summary.totalSlots} 슬롯 · 점유{" "}
        {formatMinutes(summary.occupiedMinutes)}
        {summary.skippedSlots > 0 && ` · 건너뜀 ${summary.skippedSlots}슬롯`}
        {/* 동시 진행 밀도는 점수 성분이 아니라 표시 전용이다 — 투입 합계가 근무 시간으로
            오독되지 않게 함께 낸다(F-EFF-08) */}
        {concurrency !== null && ` · 동시 진행 ${concurrency.toFixed(2)}배`}
      </p>
    </Card>
  );
}
