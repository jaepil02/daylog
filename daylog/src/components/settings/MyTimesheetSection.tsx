"use client";

// SET-MAIN '내 타임시트' 섹션 (docs/07_screen/11_settings.md:49·58·80-81) — W5b(E7).
//
// **읽기 전용이다.** 생성·재확정·삭제 컨트롤을 두지 않는다 — 확정은 ADMIN 전용 /timesheet의
// 권한이고(D3), 이 섹션은 "내 정산 근거가 무엇으로 확정됐는지"를 당사자가 확인하는 경로다.
// 화면을 새로 만들지 않고 설정 내 섹션으로 두는 것이 화면 19 불변 제약이다.
//
// 조회는 06_api 정본 useTimesheets를 targetUserId = 본인 uid로 호출한다 — ADMIN 조회와
// **같은 훅·같은 캐시 키 패턴**을 공유한다(11_settings.md:80). RLS select가 "is_admin() OR
// 대상 본인"이라 본인 행이 열리는 것이 근거이며, 앱이 권한 인자를 따로 넘기지 않는다.
//
// 렌더러·CSV·인쇄는 /timesheet와 동일 모듈을 재사용한다(11_settings.md:81) — 같은 확정본이
// 화면마다 다르게 보이면 확정의 의미가 깎인다. /timesheet가 달력 UI로 바뀐 뒤에도 이 원칙은
// 그대로다 — TimesheetGrid의 기본 변형(full)이 **읽기 전용 달력**을 그리므로 확정본의 일자
// 축 표현이 두 화면에서 같다. 여기서는 기간 선택이 없어 선택 UI만 빠진다.

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { TimesheetGrid } from "@/components/timesheet/TimesheetGrid";
import {
  downloadCsv,
  formatConfirmedAt,
  snapshotToCsv,
  timesheetFileName,
  totalOccupiedMinutes,
  type TimesheetCsvMeta,
} from "@/components/timesheet/timesheet-export";
import { useProfile } from "@/lib/data/queries";
import { useTimesheets } from "@/lib/data/timesheets";
import { formatMinutes } from "@/lib/time";
import { cn } from "@/lib/utils";
// 확정본 목록 행(.ts-history__*)·액션 바(.ts-panel__actions)를 /timesheet와 공유한다 —
// 같은 확정본이 두 화면에서 다르게 보이지 않게 스타일도 한 곳에 둔다.
import "@/components/timesheet/TimesheetView.css";

/**
 * 확정자 표시 — timesheets.created_by의 uuid를 실명으로 바꾸려면 profiles 조회가 필요한데,
 * 확정 ADMIN이 본인과 다른 팀이면 profiles_select 범위 밖이라 이름이 나오지 않는다.
 * 전용 쿼리 키도 없으므로 역할 표기로 갈음한다 — 없는 이름을 빈칸으로 두는 것보다
 * "누가 확정했는지"의 성격을 남기는 편이 낫다.
 */
const CREATED_BY_LABEL = "관리자";

export function MyTimesheetSection() {
  const profile = useProfile();
  // useTimesheets는 06_api 정본대로 **현행 확정본만**(superseded_at IS NULL) 돌려준다 —
  // 대체된 과거 세대는 ADMIN의 감사 경로(/timesheet 확정 이력)에만 노출한다. 아래 뱃지가
  // 두 값을 모두 다루는 것은 계약이 넓어져도 표시가 어긋나지 않게 하기 위함이다.
  const timesheets = useTimesheets(profile?.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected =
    timesheets?.find((t) => t.id === selectedId) ?? timesheets?.[0] ?? null;

  function handleCsv() {
    if (!selected || !profile) return;
    const meta: TimesheetCsvMeta = {
      targetName: profile.displayName,
      periodStart: selected.periodStart,
      periodEnd: selected.periodEnd,
      confirmedAt: formatConfirmedAt(selected.createdAt),
      createdByName: CREATED_BY_LABEL,
      superseded: selected.supersededAt !== null,
    };
    downloadCsv(timesheetFileName(meta), snapshotToCsv(meta, selected.data));
  }

  return (
    <SettingsSection
      title="내 타임시트"
      description="나를 대상으로 확정된 타임시트를 확인하고 내보냅니다. 생성·수정은 관리자 권한입니다."
      icon="table_view"
    >
      {timesheets === null ? (
        <Skeleton className="h-20 w-full rounded-xl" />
      ) : timesheets.length === 0 ? (
        <p className="ts-history__empty">확정된 타임시트가 없습니다.</p>
      ) : (
        <>
          <ul className="ts-history__list ts-no-print">
            {timesheets.map((ts) => (
              <li key={ts.id}>
                <button
                  type="button"
                  className={cn(
                    "ts-history__row state-layer",
                    ts.id === selected?.id && "ts-history__row--selected",
                  )}
                  aria-pressed={ts.id === selected?.id}
                  onClick={() => setSelectedId(ts.id)}
                >
                  <Badge variant={ts.supersededAt === null ? "success" : "neutral"}>
                    {ts.supersededAt === null ? "현행" : "대체됨"}
                  </Badge>
                  <span className="ts-history__stamp">
                    {ts.periodStart} ~ {ts.periodEnd}
                  </span>
                  <span className="ts-history__by">
                    확정 {formatConfirmedAt(ts.createdAt)} · {CREATED_BY_LABEL}
                  </span>
                  <span className="ts-history__total">
                    점유 {formatMinutes(totalOccupiedMinutes(ts.data))}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {selected && profile && (
            <>
              <div className="ts-panel__actions ts-no-print">
                <Button variant="outlined" icon="download" onClick={handleCsv}>
                  CSV
                </Button>
                <Button
                  variant="outlined"
                  icon="print"
                  onClick={() => window.print()}
                >
                  인쇄
                </Button>
              </div>
              <TimesheetGrid
                snapshot={selected.data}
                from={selected.periodStart}
                to={selected.periodEnd}
                targetName={profile.displayName}
                statusLabel={
                  selected.supersededAt === null
                    ? "현행 확정본"
                    : "대체됨(재확정으로 무효화된 이력)"
                }
                confirmedAt={formatConfirmedAt(selected.createdAt)}
                createdByName={CREATED_BY_LABEL}
              />
            </>
          )}
        </>
      )}
    </SettingsSection>
  );
}
