"use client";

// LOG-DAY / WEEK-HEATMAP 통합 — 타임테이블 (/timetable?date=YYYY-MM-DD&slot=HH:MM)
// 한 주의 데이터를 타임라인(Tempo 캔버스) 또는 히트맵으로 전환해 본다.
// date = 내비게이션(URL 정본), view = 표시 선호(localStorage로 기억).
// 히트맵 셀 클릭 → 해당 날·슬롯의 타임라인으로 진입(?slot= 은 타임라인 강제).
//
// URL 쿼리(date·slot)는 useSearchParams로 읽는다 — 클라이언트 컴포넌트에서 page의
// searchParams prop을 use()로 풀면 소프트 내비게이션(router.replace) 뒤에도 값이 갱신되지
// 않아(부분 렌더 stale) "URL은 바뀌는데 화면은 그대로"가 된다. 훅은 라우터 상태를 구독하므로
// 이동마다 date가 갱신되고, 이전/다음도 매번 현재 date에서 다시 계산돼 연속 이동이 된다.

import { useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { addDays, formatDateKo, mondayOf, todayStr } from "@/lib/time";
import { useIsDesktop } from "@/lib/hooks/use-breakpoint";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { DateNavigator } from "@/components/ui/DateNavigator";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { WeekCanvas } from "@/components/timetable/WeekCanvas";
import { WeekHeatmap } from "@/components/timetable/WeekHeatmap";
import { WorkScheduleDialog } from "@/components/timetable/WorkScheduleDialog";
import { LeaveDialog } from "@/components/leave/LeaveDialog";
import { TaskCreateDialog } from "@/components/board/TaskCreateDialog";
import { useLeaves } from "@/lib/data/leaves";
import { useProfile } from "@/lib/data/queries";
import { useAppSettings, useWorkSchedules } from "@/lib/data/work-schedules";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type TtView = "timeline" | "heatmap";
const VIEW_KEY = "daylog.timetable.view";

const VIEW_OPTIONS = [
  { value: "timeline" as const, label: "타임라인", icon: "calendar_view_week" },
  { value: "heatmap" as const, label: "히트맵", icon: "grid_view" },
];

function readStoredView(): TtView {
  if (typeof window === "undefined") return "timeline";
  return window.localStorage.getItem(VIEW_KEY) === "heatmap"
    ? "heatmap"
    : "timeline";
}

export function TimetableView() {
  const router = useRouter();
  // URL 쿼리는 반응형 훅으로 읽는다(위 파일 주석 참조) — router.replace 뒤 곧바로 갱신된다.
  const searchParams = useSearchParams();
  const dateParam = searchParams.get("date");
  const slot = searchParams.get("slot") ?? undefined;
  const date = dateParam && DATE_RE.test(dateParam) ? dateParam : todayStr();
  const weekStart = mondayOf(date);
  const weekEnd = addDays(weekStart, 6);

  /**
   * 뷰별 이동 폭 (QM-08) — 데스크톱은 주간 7컬럼이라 ±7일(주 단위), 모바일은 선택일
   * 1컬럼(일간 뷰)이라 ±1일이다. 경계(md=768)는 WeekCanvas의 컬럼 분기와 같은 정본을 쓴다.
   */
  const isDesktop = useIsDesktop();
  const step = isDesktop ? 7 : 1;

  // 뷰 상태 — localStorage에서 초기화(클라이언트 전용 렌더라 안전), 변경 시 영속.
  // ?slot= 진입은 마운트 시점부터 타임라인으로 연다(저장된 선호보다 URL이 우선).
  const [view, setView] = useState<TtView>(() =>
    slot ? "timeline" : readStoredView(),
  );

  // 휴가 등록 (F-LOG-15 / PV-11) — 진입점은 07_screen/05_worklog.md:51이 정한
  // "날짜 헤더(이전·다음 버튼·날짜 표시·오늘 버튼·**휴가 등록 액션**)"다.
  // 조회 범위를 주 단위로 잡아 WeekCanvas의 표시용 조회와 같은 캐시 키를 공유한다.
  const [leaveOpen, setLeaveOpen] = useState(false);
  const leaves = useLeaves(weekStart, weekEnd);
  const leaveOfDate = leaves?.find((l) => l.leaveDate === date) ?? null;

  // 자율출근제(F-LOG-19~22) — 그날의 근무 window 설정. 요약 칩 겸 진입 버튼을 날짜 헤더에 둔다.
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // 타임테이블에서 업무 생성(F-BOARD-24) — 보드를 거치지 않는 진입점.
  const [taskCreateOpen, setTaskCreateOpen] = useState(false);
  const profile = useProfile();
  const appSettings = useAppSettings();
  const schedules = useWorkSchedules(weekStart, weekEnd);
  const scheduleOfDate = schedules?.find((s) => s.workDate === date) ?? null;
  const fallbackStart = profile?.workStart ?? "09:00";
  const fallbackEnd = profile?.workEnd ?? "18:00";
  const winStart = scheduleOfDate?.startTime ?? fallbackStart;
  const winEnd = scheduleOfDate?.endTime ?? fallbackEnd;

  // 마운트 이후의 ?slot= 진입(뒤로가기·앱 내 링크)도 타임라인으로 유도한다.
  // URL이 곧 입력이므로 렌더 중 1회 조정으로 처리한다 — 이펙트로 하면 히트맵을 한 번
  // 그린 뒤 타임라인으로 바뀌어 깜빡인다.
  const urlKey = `${date}|${slot ?? ""}`;
  const [seenUrlKey, setSeenUrlKey] = useState(urlKey);
  if (seenUrlKey !== urlKey) {
    setSeenUrlKey(urlKey);
    if (slot) setView("timeline");
  }

  const changeView = useCallback((v: TtView) => {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      // 저장 실패는 무시 — 세션 내 전환은 정상 동작
    }
  }, []);

  /**
   * 일자 전환 **단일 진입점** (QM-07).
   *
   * 5경로(이전·다음 버튼 · 키보드 단축키 · 히트맵 요일 피커 · date picker · URL 직접 입력)가
   * 전부 이 함수를 지난다 — 경로마다 따로 router.replace를 부르면 이동 폭·슬롯 유지 규칙이
   * 갈라진다(±7일 고정 버그가 그렇게 생겼다). 날짜 산술은 lib/time의 로컬 파서(addDays)만
   * 쓴다: Date 생성자로 "YYYY-MM-DD"를 직접 파싱하면 UTC로 해석돼 시간대에 따라 하루 밀린다.
   *
   * 날짜만 옮길 때는 ?slot=을 떨군다 — 그 슬롯은 옮기기 전 날짜의 것이라 따라갈 대상이 없다.
   * 히트맵 셀 클릭처럼 슬롯까지 지정하는 진입만 두 번째 인자를 준다.
   *
   * scroll: false — 날짜 이동은 같은 화면 내 데이터 교체라 스크롤을 맨 위로 되돌리지 않는다.
   */
  const navigate = useCallback(
    (d: string, slotHm?: string) => {
      router.replace(
        slotHm ? `/timetable?date=${d}&slot=${slotHm}` : `/timetable?date=${d}`,
        { scroll: false },
      );
    },
    [router],
  );

  // 히트맵 셀 클릭 → 그 날·슬롯의 타임라인 편집으로 진입 (일자 전환 + 슬롯 지정)
  const openSlot = useCallback(
    (d: string, hm: string) => {
      setView("timeline");
      navigate(d, hm);
    },
    [navigate],
  );

  // 히트맵 요일 헤더 클릭(요일 피커) → 그 날짜의 타임라인으로
  const openDay = useCallback(
    (d: string) => {
      setView("timeline");
      navigate(d);
    },
    [navigate],
  );

  return (
    /* 풀폭 표준 레이아웃 (F-CMN-10 / QM-10) — 폭 제한은 AppShell이 소유한다 */
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      <PageHeader
        title="타임테이블"
        description="30분 단위로 한 주의 업무를 기록하고, 히트맵으로 패턴을 살펴봅니다."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* 라벨도 뷰를 따라간다 — 모바일에서 주 범위를 그대로 두면 ±1일 이동이
            화면에 드러나지 않아 "눌러도 안 바뀐다"로 읽힌다 */}
        <DateNavigator
          label={
            isDesktop
              ? `${formatDateKo(weekStart, false)} ~ ${formatDateKo(weekEnd, false)}`
              : formatDateKo(date, true)
          }
          onPrev={() => navigate(addDays(date, -step))}
          onNext={() => navigate(addDays(date, step))}
          onToday={() => navigate(todayStr())}
          todayLabel={isDesktop ? "이번 주" : "오늘"}
          pickerValue={date}
          onPickDate={navigate}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={scheduleOfDate ? "tonal" : "outlined"}
            size="sm"
            icon="schedule"
            onClick={() => setScheduleOpen(true)}
            title={`${formatDateKo(date, false)}의 출퇴근 시각을 설정합니다`}
          >
            {scheduleOfDate
              ? `근무 ${winStart}~${winEnd}`
              : `기본 ${winStart}~${winEnd}`}
          </Button>
          <Button
            variant={leaveOfDate ? "tonal" : "outlined"}
            size="sm"
            icon="beach_access"
            onClick={() => setLeaveOpen(true)}
            title={`${formatDateKo(date, false)} 기준으로 휴가를 등록하거나 변경합니다`}
          >
            {leaveOfDate ? "휴가 변경·취소" : "휴가 등록"}
          </Button>
          <Button
            size="sm"
            icon="add_task"
            onClick={() => setTaskCreateOpen(true)}
            title="보드를 거치지 않고 태스크를 만듭니다"
          >
            태스크 추가
          </Button>
          <SegmentedButton
            size="sm"
            options={VIEW_OPTIONS}
            value={view}
            onChange={changeView}
          />
        </div>
      </div>

      {view === "timeline" ? (
        <WeekCanvas date={date} focusSlot={slot} onNavigateDate={navigate} />
      ) : (
        <WeekHeatmap
          weekStart={weekStart}
          onCellClick={openSlot}
          onDayOpen={openDay}
          onGoTimeline={() => changeView("timeline")}
        />
      )}

      {/* 조건부 마운트 + key — 폼 초기화를 이펙트가 아니라 마운트로 처리한다.
          날짜나 대상 휴가가 바뀌면 key가 바뀌어 폼이 새 초기값으로 다시 선다. */}
      {leaveOpen && (
        <LeaveDialog
          key={`${date}|${leaveOfDate?.id ?? "new"}`}
          date={date}
          existing={leaveOfDate}
          onClose={() => setLeaveOpen(false)}
        />
      )}

      {scheduleOpen && (
        <WorkScheduleDialog
          key={`${date}|${scheduleOfDate ? `${scheduleOfDate.startTime}-${scheduleOfDate.endTime}` : "new"}`}
          date={date}
          existing={scheduleOfDate}
          appSettings={appSettings}
          fallbackStart={fallbackStart}
          fallbackEnd={fallbackEnd}
          onClose={() => setScheduleOpen(false)}
        />
      )}

      {/* 타임테이블 업무 생성(F-BOARD-24) — 조건부 마운트(폼 초기화 = 마운트) */}
      {taskCreateOpen && (
        <TaskCreateDialog onClose={() => setTaskCreateOpen(false)} />
      )}
    </div>
  );
}
