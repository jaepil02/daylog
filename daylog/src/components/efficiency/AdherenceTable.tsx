// 태스크별 **공수 정확도**(estimate_rate) 드릴다운 표 (F-EFF-09)
// 4열 계약: 제한 시간 · 실투입 · 난이도 · task_score
//
// 표 머리의 공수 정확도 수치는 **서버 반환값**(합계 행 estimate_rate)이다 — 아래 행들을
// 가중 평균해 다시 만들지 않는다. 표는 그 값의 내역을 보여 근거를 대는 역할만 한다.
//
// 제목 링크는 **`/board?task={id}`**다 — 구 `/board/[id]` 라우트는 폐지됐고 태스크 상세는
// /board 허브 위의 제자리 다이얼로그가 됐다(UI/UX 원칙 5). /board는 네비에 있는 화면이라
// 이 이동은 허용되며 허브의 BoardHubProvider가 `?task=`를 읽어 상세를 연다.

import Link from "next/link";
import { formatMinutes } from "@/lib/time";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { StarRating } from "@/components/ui/StarRating";
import { EFF_WEIGHTS } from "./breakdown";
import type { AdherenceRow } from "./adherence";
import "./AdherenceTable.css";

interface AdherenceTableProps {
  rows: AdherenceRow[];
  /** 서버 반환 공수 정확도 성분(0~1). null이면 모집단 0이라 성분에서 빠진 상태다 */
  estimateRate: number | null;
}

export function AdherenceTable({ rows, estimateRate }: AdherenceTableProps) {
  if (rows.length === 0) {
    return (
      <p className="adherence__empty">
        이 기간에 완료된 태스크가 없어 공수 정확도를 산출하지 않았습니다.
        <span className="adherence__empty-sub">
          제한 시간이 정해지고 실투입이 기록된 완료 태스크만 모집단에 들어가며, 모집단이
          비면 공수 정확도 {EFF_WEIGHTS.estimateRate}점은 다른 성분으로 재분배됩니다.
        </span>
      </p>
    );
  }

  return (
    <>
      <p className="adherence__summary">
        <Icon name="verified" size={16} />
        기간 공수 정확도{" "}
        <strong>
          {estimateRate === null
            ? "산출 불가"
            : `${Math.round(estimateRate * 100)}%`}
        </strong>
        <span className="adherence__summary-note">
          — 아래 {rows.length}건의 task_score를 난이도로 가중 평균한 서버 산출값입니다
          (상한 1.0).
        </span>
      </p>

      <div className="adherence__scroll">
        <table className="adherence">
          <thead>
            <tr>
              <th>태스크</th>
              <th className="adherence__num">제한 시간</th>
              <th className="adherence__num">실투입</th>
              <th>난이도</th>
              <th className="adherence__num">task_score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.taskId}>
                <td>
                  <Link
                    href={`/board?task=${encodeURIComponent(row.taskId)}`}
                    className="adherence__title"
                  >
                    {row.title}
                  </Link>
                </td>
                <td className="adherence__num">
                  {formatMinutes(row.estimatedMinutes)}
                </td>
                <td className="adherence__num">
                  <span
                    className={
                      row.ratio < 1 ? "adherence__over" : "adherence__under"
                    }
                  >
                    {formatMinutes(row.actualMinutes)}
                  </span>
                </td>
                <td>
                  <span className="adherence__difficulty">
                    <StarRating value={row.difficulty} size={14} />
                    <span className="adherence__cap">상한 {row.cap.toFixed(1)}</span>
                  </span>
                </td>
                <td className="adherence__num">
                  <span className="adherence__score">
                    {row.taskScore.toFixed(2)}
                    {row.capped && (
                      <Badge variant="neutral">상한 적용</Badge>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="adherence__caption">
        준수율 r = 제한 시간 ÷ 실투입 · 난이도 상한 cap = 1 + 0.1 × 난이도 ·
        task_score = min(r, cap). 실투입은 조회 기간이 아니라 그 태스크에 연결된 전
        기간 기록(슬롯 × 30분)입니다 — 기간을 걸쳐 진행된 태스크의 투입이 잘리면
        준수율이 부풀기 때문입니다. 기간 내 투입을 보는 축은 공수 소화율입니다.
      </p>
    </>
  );
}
