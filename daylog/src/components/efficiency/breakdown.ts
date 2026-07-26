// 효율 v4 **6분해 계약** — 가중치·라벨·산출 불가 사유·재정규화·기여도의 **단일 정본**.
// (docs/02_features/08_efficiency.md "효율 산식(성과 중심 6축 · v4)" 성분·가중치 표)
//
// 소비처는 둘이다 — /efficiency의 BreakdownCard(정본 카드)와 /team 드릴다운 효율 탭.
// **공용화 단위를 마크업이 아니라 이 계약 모듈로 잡은 이유**: 두 소비처는 껍데기가 다르고
// (카드 vs 드로어 패널) 앞으로도 다르게 갈 것이지만, 갈라지면 안 되는 것은 가중치 수치·
// 성분 순서·NULL 사유 문안·재정규화 규칙이다. 카드 컴포넌트를 통째로 드로어에 끼워 넣으면
// 드로어가 카드 chrome을 떠안는 대신 정작 이 수치들은 여전히 각자 하드코딩될 수 있다.
// 계약을 모듈로 뽑으면 "구 4분해 잔존 0"이 import 한 줄로 보장된다.
//
// **클라이언트 재합산 금지**: 총점(score)·등급(grade)과 각 성분값(log_rate·focus_rate·
// plan_rate·due_rate·estimate_rate·throughput_rate)은 DB가 낸 값을 그대로 쓴다.
// 아래 contribution은 "그 성분이 총점 100 중 몇 점을 만들었나"를 **보여주기 위한 파생 표시값**
// 이며, 이것을 합해 총점을 만들어 화면에 내지 않는다 — 총점은 언제나 서버 반환 score다.

import type { EfficiencySummary } from "@/lib/types";

export type BreakdownKey =
  | "logRate"
  | "focusRate"
  | "planRate"
  | "dueRate"
  | "estimateRate"
  | "throughputRate";

/** v4 가중치(D-17) — 합 100. v2 4요소(30/20/20/30)를 대체한다. */
export const EFF_WEIGHTS: Record<BreakdownKey, number> = {
  logRate: 15,
  focusRate: 15,
  planRate: 22,
  dueRate: 18,
  estimateRate: 18,
  throughputRate: 12,
};

export interface BreakdownRow {
  key: BreakdownKey;
  label: string;
  /** 명목 가중치(15/15/22/18/18/12) */
  weight: number;
  /** 0~1 원값. null이면 산출 불가 → 가중치 재정규화 대상 */
  rate: number | null;
  /** 재정규화 후 실효 가중치(%). rate가 null이면 0 */
  effectiveWeight: number;
  /** 총점 100 기준 기여 점수(표시용 파생) — 100 × weight × rate ÷ 가용 가중치 합 */
  contribution: number | null;
  desc: string;
  /** rate === null 일 때 값 대신 표기할 사유 */
  nullReason: string;
}

export interface EfficiencyBreakdown {
  rows: BreakdownRow[];
  /** 가용 가중치 합 — 100이면 재정규화 없음 */
  availableWeight: number;
  renormalized: boolean;
}

interface RowSpec {
  key: BreakdownKey;
  label: string;
  desc: string;
  nullReason: string;
}

/**
 * 표시 순서도 계약이다 — 02_features/08_efficiency.md 산식 표와 같은 순서
 * (기록 충실도 → 업무 집중 비중 → 계획 이행률 → 납기 준수율 → 공수 정확도 → 공수 소화율).
 * 라벨은 그 문서의 성분명을 그대로 쓴다(화면마다 다른 이름을 만들지 않는다).
 */
const ROW_SPECS: RowSpec[] = [
  {
    key: "logRate",
    label: "기록 충실도",
    desc: "기록 슬롯 ÷ 근무 슬롯(건너뜀·제외 시간대·주말·공휴일·휴가는 분모에서 빠집니다)",
    // 기록 충실도·업무 집중 비중은 표본이 4슬롯 이상이면 항상 가용하다 — 사유가 쓰일 일은 없지만 형을 맞춘다
    nullReason: "산출할 근무 슬롯이 없습니다.",
  },
  {
    key: "focusRate",
    label: "업무 집중 비중",
    desc: "슬롯마다 그 슬롯 항목들의 생산성 가중치를 평균해 다시 슬롯 균등 평균한 값",
    nullReason: "기록이 없어 산출하지 않았습니다.",
  },
  {
    key: "planRate",
    label: "계획 이행률",
    desc: "기간 내 완료 ÷ (기간 내 완료 + 기간 내 마감 도래 미완료)",
    nullReason: "기간 내 완료·마감 도래 태스크가 없어 산출하지 않았습니다.",
  },
  {
    key: "dueRate",
    label: "납기 준수율",
    desc: "마감일이 있는 기간 내 완료 태스크 중 완료일 ≤ 마감일인 비율",
    nullReason: "마감일이 지정된 기간 내 완료 태스크가 없어 산출하지 않았습니다.",
  },
  {
    key: "estimateRate",
    label: "공수 정확도",
    desc: "완료 태스크의 제한 시간 ÷ 실투입을 난이도로 가중 평균한 값(상한 1 + 0.1 × 난이도)",
    nullReason:
      "제한 시간이 정해지고 실투입이 기록된 완료 태스크가 없어 산출하지 않았습니다.",
  },
  {
    key: "throughputRate",
    label: "공수 소화율",
    desc: "Σ min(태스크의 기간 내 투입, 제한 시간) ÷ 점유 분 — 동시 진행의 성과가 여기서 오릅니다",
    nullReason:
      "제한 시간이 정해진 기간 내 완료 태스크가 없어 산출하지 않았습니다.",
  },
];

/**
 * 합계 행(day IS NULL) 요약 → 6분해 행 모델.
 *
 * 호출부는 반드시 **기간 합계 행**에서 만든 EfficiencySummary를 넘긴다(일자별 행 평균 금지).
 * 본인 경로는 rpcToEfficiencySummary가 day=null 행을 요약으로, 나머지를 days로 갈라 두고,
 * 팀원 경로는 snapshotToEfficiencySummary가 member_summary의 totals를 그 자리에 넣는다 —
 * 어느 쪽이든 summary를 그대로 넘기면 계약이 지켜진다.
 */
export function buildEfficiencyBreakdown(
  summary: EfficiencySummary,
): EfficiencyBreakdown {
  const rates: Record<BreakdownKey, number | null> = {
    logRate: summary.logRate,
    focusRate: summary.focusRate,
    planRate: summary.planRate,
    dueRate: summary.dueRate,
    estimateRate: summary.estimateRate,
    throughputRate: summary.throughputRate,
  };

  // 재정규화 분모 — NULL 성분의 가중치를 뺀 합.
  // 태스크 계열 4축이 전부 NULL이면 30(=15+15)이 되며 DB의 재정규화와 같은 식이다.
  const availableWeight = ROW_SPECS.reduce(
    (sum, spec) => (rates[spec.key] === null ? sum : sum + EFF_WEIGHTS[spec.key]),
    0,
  );

  const rows = ROW_SPECS.map<BreakdownRow>((spec) => {
    const weight = EFF_WEIGHTS[spec.key];
    const rate = rates[spec.key];
    const usable = rate !== null && availableWeight > 0;
    return {
      key: spec.key,
      label: spec.label,
      weight,
      rate,
      effectiveWeight: usable ? (weight / availableWeight) * 100 : 0,
      contribution: usable ? (100 * weight * rate) / availableWeight : null,
      desc: spec.desc,
      nullReason: spec.nullReason,
    };
  });

  return { rows, availableWeight, renormalized: availableWeight !== 100 };
}
