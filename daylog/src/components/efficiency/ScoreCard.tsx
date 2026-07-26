// 효율 점수 카드 — 대형 숫자 + **서버 등급(A~D)** (F-EFF-01 · F-EFF-04 · F-EFF-05)
//
// **등급을 여기서 계산하지 않는다.** 컷오프는 회사 정책값(app_settings.grade_a/b/c_min)이라
// 화면이 상수로 들고 있으면 정책을 바꿔도 표시가 따라가지 않고, 같은 점수가 화면마다 다른
// 등급으로 보인다. calc_efficiency·member_summary가 그 컷오프로 이미 판정한 grade를 그대로 쓴다
// (점수가 NULL이면 등급도 NULL이다 — 표본 부족 게이트, F-EFF-05).

import {
  type EfficiencyGrade,
  type EfficiencySummary,
} from "@/lib/types";
import { formatMinutes } from "@/lib/time";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import "./ScoreCard.css";

/** 등급 색 — 문자와 점수를 함께 표기하므로 색은 보조 축이다(색만으로 구분하지 않는다) */
const GRADE_VARIANT: Record<
  EfficiencyGrade,
  "success" | "primary" | "warning" | "error"
> = {
  A: "success",
  B: "primary",
  C: "warning",
  D: "error",
};

export function ScoreCard({ summary }: { summary: EfficiencySummary }) {
  const { score, grade, concurrency } = summary;
  return (
    <Card variant="filled" className="eff-score">
      <h2 className="eff-score__label">효율 점수</h2>
      {score === null ? (
        // 표본 부족(기록 슬롯 < 4) 안내 (F-EFF-05)
        <div className="eff-score__insufficient">
          <Icon name="info" size={28} />
          <p className="eff-score__insufficient-title">
            기록이 부족하여 점수를 산출할 수 없습니다
          </p>
          <p className="eff-score__hint">
            기간 내 기록 슬롯이 4개 이상 쌓이면 점수와 등급이 계산됩니다.
          </p>
        </div>
      ) : (
        <div className="eff-score__body">
          <div className="eff-score__value-row">
            <span className="eff-score__value">{score}</span>
            <span className="eff-score__max">/ 100</span>
          </div>
          {grade === null ? (
            <p className="eff-score__hint">등급 미산출</p>
          ) : (
            <Badge variant={GRADE_VARIANT[grade]} className="eff-score__grade">
              {grade}등급
            </Badge>
          )}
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
