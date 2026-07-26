// 구성요소 6분해 카드 — 기록 충실도(15)·업무 집중 비중(15)·계획 이행률(22)·납기 준수율(18)
// ·공수 정확도(18)·공수 소화율(12) (F-EFF-06 · 산식 v4 = D-17. v2 4요소 30/20/20/30은 폐기됐다)
//
// 가중치·라벨·NULL 사유·재정규화·기여도 산출은 전부 ./breakdown 계약 모듈이 정한다 —
// 이 파일은 그 행 모델을 그리기만 한다. /team 드릴다운 효율 탭도 같은 모듈을 쓴다.
//
// 표시 규칙(02_features/08_efficiency.md F-EFF-06):
//   · 성분마다 퍼센트 + **가중치 반영 기여도**를 함께 낸다.
//   · 산출 불가 성분은 값 대신 사유를 적고, 가중치가 재정규화됐다는 사실을 명시한다.
// 총점은 여기서 만들지 않는다 — 기여도를 합해 점수를 내보이면 클라이언트 재합산이 된다.
// 점수·등급은 ScoreCard가 서버 반환값(합계 행 score·grade)을 그대로 표시한다.
//
// 성분이 6개로 늘어 카드가 길어졌다 — 화면 전체 스크롤을 만들지 않도록(UI/UX 원칙 2)
// 성분 목록만 카드 안에서 스크롤을 소유한다.

import type { EfficiencySummary } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { buildEfficiencyBreakdown, EFF_WEIGHTS } from "./breakdown";
import "./BreakdownCard.css";

/** 산식 문안 — 가중치는 계약 모듈 값을 그대로 읽어 문안과 계산이 갈리지 않게 한다 */
const FORMULA = [
  `${EFF_WEIGHTS.logRate} 기록 충실도`,
  `${EFF_WEIGHTS.focusRate} 업무 집중 비중`,
  `${EFF_WEIGHTS.planRate} 계획 이행률`,
  `${EFF_WEIGHTS.dueRate} 납기 준수율`,
  `${EFF_WEIGHTS.estimateRate} 공수 정확도`,
  `${EFF_WEIGHTS.throughputRate} 공수 소화율`,
].join(" + ");

export function BreakdownCard({ summary }: { summary: EfficiencySummary }) {
  const { rows, availableWeight, renormalized } =
    buildEfficiencyBreakdown(summary);

  return (
    <Card variant="outlined" className="eff-breakdown">
      <div className="eff-breakdown__head">
        <h2 className="eff-breakdown__title">구성요소 분해</h2>
        <span className="eff-breakdown__formula">{FORMULA}</span>
      </div>

      {renormalized && (
        <p className="eff-breakdown__renorm">
          <Icon name="functions" size={16} />
          산출할 수 없는 성분이 있어 가중치를 재정규화했습니다 — 가용 가중치{" "}
          <strong>{availableWeight}점</strong>을 100점으로 환산해 점수를 냅니다.
        </p>
      )}

      <ul className="eff-breakdown__list">
        {rows.map((row) => (
          <li key={row.key} className="eff-breakdown__row">
            <div className="eff-breakdown__row-head">
              <span className="eff-breakdown__label">
                {row.label}
                <span className="eff-breakdown__weight">{row.weight}%</span>
              </span>
              <span
                className={
                  row.rate === null
                    ? "eff-breakdown__value eff-breakdown__value--na"
                    : "eff-breakdown__value"
                }
              >
                {row.rate === null
                  ? "산출 불가"
                  : `${Math.round(row.rate * 100)}%`}
              </span>
            </div>

            {row.rate === null ? (
              <p className="eff-breakdown__desc">
                {row.nullReason} 이 성분의 가중치 {row.weight}점은 나머지 성분으로
                재분배됩니다.
              </p>
            ) : (
              <>
                <ProgressBar value={Math.min(100, row.rate * 100)} size="sm" />
                <p className="eff-breakdown__contrib">
                  기여{" "}
                  <strong>{(row.contribution ?? 0).toFixed(1)}점</strong>
                  <span className="eff-breakdown__sep">·</span>
                  실효 가중치 {Math.round(row.effectiveWeight)}%
                  {renormalized && (
                    <span className="eff-breakdown__renorm-tag">재정규화</span>
                  )}
                </p>
                <p className="eff-breakdown__desc">{row.desc}</p>
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
