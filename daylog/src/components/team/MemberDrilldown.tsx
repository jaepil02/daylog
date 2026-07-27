"use client";

// 팀원 드릴다운 드로어 — 기록·분포·휴가·효율 4탭 (F-TEAM-05·07·F-EFF-11).
//
// ── 이 화면이 볼 수 있는 것의 경계(신 스키마의 구조적 제약) ──────────────────
// work_logs·work_log_entries의 SELECT 정책은 `user_id = auth.uid()` **본인 전용**이며 리더
// 읽기 확장이 없다. 그래서 팀 열람의 유일한 정본 경로는 definer 집계 함수(member_summary)이고
// 그 함수는 **memo를 반환 타입에 담지 않는다**(D-04 — 메모 원문 미유출을 타입으로 강제).
// 즉 이 드로어에 "기록 원문" 탭은 구조적으로 존재할 수 없으며, 기록 탭은 일자별 집계
// (점유 분·항목 수·기록률)와 카테고리·태스크 분포로 구성된다. 구 구현의 메모 목록은 폐기다.
//
// ── 기간 피커가 여기 있는 이유(확정 3건 ②) ──────────────────────────────────
// 팀원 표는 team_overview(기간 인자 없는 현재 스냅샷)로 채우므로 기간을 고를 수 없다.
// 기간별 조회는 member_summary를 부르는 이 드릴다운 전용이다 — 그래서 피커를 여기 둔다.
//
// 효율 탭의 가중치·라벨·NULL 사유·재정규화·기여도는 components/efficiency/breakdown 계약
// 모듈이 정본이고 여기서는 그 행 모델을 드로어 스타일로 그리기만 한다. BreakdownCard를
// 통째로 끼워 넣지 않은 것은 드로어가 카드 chrome(테두리·제목 블록)을 떠안게 되기 때문이며,
// 갈라지면 안 되는 것은 마크업이 아니라 수치·문안 계약이라 그 층만 공유한다.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { buildEfficiencyBreakdown } from "@/components/efficiency/breakdown";
// 쪽 나눔은 w2-board가 세운 공용 구현을 그대로 쓴다(복제 금지 — import만).
// 같은 원칙(팝업 무스크롤)을 두 팀이 각자 구현하면 쪽 크기·컨트롤 위치가 화면마다 갈린다.
import {
  SectionPager,
  usePaged,
} from "@/components/board/SectionPager";
import { useEfficiency, useTeamDrilldown } from "@/lib/data/queries";
import { formatDateKo, formatMinutes } from "@/lib/time";
import {
  LEAVE_TYPE_LABEL,
  LEAVE_TYPE_WEIGHT,
  USER_ROLE_LABEL,
  type EfficiencyGrade,
  type EfficiencySummary,
  type Leave,
  type SnapshotCategory,
  type SnapshotTask,
  type TeamMemberRow,
  type TimesheetSnapshot,
} from "@/lib/types";
import {
  formatRangeLabel,
  rangeError,
  shiftMonthRange,
  type DateRange,
} from "./period";

type DrilldownTab = "logs" | "mix" | "leaves" | "efficiency";

const TABS: TabItem<DrilldownTab>[] = [
  { value: "logs", label: "기록", icon: "history_edu" },
  { value: "mix", label: "분포", icon: "donut_small" },
  { value: "leaves", label: "휴가", icon: "beach_access" },
  { value: "efficiency", label: "효율", icon: "monitoring" },
];

/** 슬롯 1칸 = 30분 (타임테이블 계약). 항목 1건도 그 슬롯의 30분을 온전히 갖는다 */
const SLOT_MINUTES = 30;

/**
 * 탭별 고정 표시 행 수 — **무스크롤 수납의 조절 손잡이다**(사용자 확정 원칙 1: 팝업류 표면은
 * 절대 무스크롤. 12_team.md: 수납 수단은 탭 전환과 목록 쪽 나눔이다).
 *
 * 산출 근거(375px · 667dvh 기준): 드로어 chrome(헤더 72 + 기간 피커 108 + 탭바 48) ≈ 228px를
 * 빼면 탭 본문 가용 높이 ≈ 440px다. 데스크톱은 여유가 크므로 좁은 쪽에 맞춰 잡았다.
 * 실측에서 잘리거나 남으면 **이 숫자만 고치면 된다** — 레이아웃을 손댈 필요가 없다.
 */
const ROWS_PER_PAGE = {
  /** 기록 탭: 요약 4칸(2×2 ≈ 145) + 캡션 + 표 헤더를 뺀 몫 */
  days: 6,
  /** 분포 탭은 두 목록이 한 화면을 나눠 쓴다 */
  categories: 4,
  tasks: 4,
  leaves: 6,
} as const;

/** 등급 색 — 문자와 점수를 함께 표기하므로 색은 보조 축이다.
    D는 오류색을 쓰지 않는다 — 효율 화면의 등급 토큰(grade.ts)과 같은 규약(낙인 금지 §5-2). */
const GRADE_BADGE: Record<
  EfficiencyGrade,
  "success" | "primary" | "warning" | "neutral"
> = {
  A: "success",
  B: "primary",
  C: "warning",
  D: "neutral",
};

interface MemberDrilldownProps {
  member: TeamMemberRow | null;
  range: DateRange;
  onRangeChange: (next: DateRange) => void;
  onClose: () => void;
}

export function MemberDrilldown({
  member,
  range,
  onRangeChange,
  onClose,
}: MemberDrilldownProps) {
  // esc 닫기·배경 스크롤 잠금은 열려 있을 때만 건다
  useEffect(() => {
    if (!member) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [member, onClose]);

  if (!member || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="team-drawer__scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${member.displayName} 상세`}
        className="team-drawer"
      >
        <DrilldownBody
          key={member.userId}
          member={member}
          range={range}
          onRangeChange={onRangeChange}
          onClose={onClose}
        />
      </aside>
    </div>,
    document.body,
  );
}

function DrilldownBody({
  member,
  range,
  onRangeChange,
  onClose,
}: {
  member: TeamMemberRow;
  range: DateRange;
  onRangeChange: (next: DateRange) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DrilldownTab>("logs");
  const rangeMsg = rangeError(range);

  /**
   * 조회에 실제로 쓰는 기간 — **마지막으로 유효했던 값**이다.
   * 날짜 입력을 고치는 도중(from > to)에 그대로 질의하면 member_summary가 뒤집힌 구간으로
   * 불리고, 그 호출도 감사 원장에 1행을 남긴다. 잘못된 열람 기록을 만들지 않도록 여기서 막는다.
   * (렌더 중 setState — 입력이 유효해진 그 렌더에서 곧바로 반영하는 표준 패턴이다.)
   */
  const [applied, setApplied] = useState<DateRange>(() => range);
  if (!rangeMsg && (applied.from !== range.from || applied.to !== range.to)) {
    setApplied(range);
  }

  // 기록·분포·휴가는 드릴다운 전용 단건 조회(멤버 클릭 시점에만 발생)
  const drilldown = useTeamDrilldown(member.userId, applied.from, applied.to);
  // 효율은 같은 member_summary 키를 공유한다 — 왕복·감사 행이 하나로 합쳐진다
  const efficiency = useEfficiency(applied.from, applied.to, member.userId);

  return (
    <>
      <header className="team-drawer__header">
        <span className="team-drawer__avatar" aria-hidden>
          {member.displayName.slice(0, 1)}
        </span>
        <div className="team-drawer__heading">
          <h2 className="team-drawer__name">
            {member.displayName}
            <Badge variant="neutral">{USER_ROLE_LABEL[member.role]}</Badge>
          </h2>
          <p className="team-drawer__sub">{member.email}</p>
        </div>
        <IconButton icon="close" label="닫기" onClick={onClose} />
      </header>

      {/* 기간 피커는 드릴다운 전용이다 — 팀원 표(team_overview)는 기간 인자를 받지 않는다 */}
      <div className="team-drawer__period">
        <div className="team-drawer__period-head">
          <IconButton
            icon="chevron_left"
            label="이전 달"
            size="sm"
            onClick={() => onRangeChange(shiftMonthRange(range, -1))}
          />
          <span className="team-drawer__period-label">
            {formatRangeLabel(range)}
          </span>
          <IconButton
            icon="chevron_right"
            label="다음 달"
            size="sm"
            onClick={() => onRangeChange(shiftMonthRange(range, 1))}
          />
        </div>
        <div className="team-drawer__period-fields">
          <TextField
            label="시작일"
            type="date"
            value={range.from}
            onChange={(e) => onRangeChange({ ...range, from: e.target.value })}
          />
          <TextField
            label="종료일"
            type="date"
            value={range.to}
            error={rangeMsg}
            onChange={(e) => onRangeChange({ ...range, to: e.target.value })}
          />
        </div>
      </div>

      <Tabs
        tabs={TABS}
        value={tab}
        onChange={setTab}
        className="team-drawer__tabs"
      />

      {/* 드로어 자체는 스크롤하지 않는다 — 각 탭 본문이 스크롤 소유자다(UI/UX 원칙 1·2) */}
      <div className="team-drawer__body">
        {rangeMsg ? (
          <div className="team-drawer__pane">
            <EmptyState
              icon="event_busy"
              title="기간을 확인해 주세요"
              description={rangeMsg}
              className="py-8"
            />
          </div>
        ) : (
          <>
            {tab === "logs" && (
              <LogsTab summary={drilldown?.summary ?? null} />
            )}
            {tab === "mix" && <MixTab summary={drilldown?.summary ?? null} />}
            {tab === "leaves" && (
              <LeavesTab
                leaves={drilldown?.leaves ?? null}
                loading={drilldown === null}
              />
            )}
            {tab === "efficiency" && <EfficiencyTab summary={efficiency} />}
          </>
        )}
      </div>
    </>
  );
}

// ── 기록 탭 — 일자별 집계(원문 없음) ────────────────────────────────────────

/** 투입 분 = 항목 수 × 30. 점유 분(슬롯 × 30)과 다른 축이라 함께 낸다(동시 진행) */
function workedMinutes(summary: TimesheetSnapshot): number {
  return summary.byDay.reduce((sum, d) => sum + d.entryCount * SLOT_MINUTES, 0);
}

function LogsTab({ summary }: { summary: TimesheetSnapshot | null }) {
  // 훅은 조기 반환보다 먼저 부른다(로딩·빈 상태에서도 호출 순서가 같아야 한다).
  // usePaged는 source가 null이면 빈 쪽을 돌려주므로 로딩 중에도 그대로 넘긴다.
  const paged = usePaged(summary?.byDay ?? null, ROWS_PER_PAGE.days);

  if (summary === null) return <TabSkeleton />;

  const t = summary.totals;
  // 건너뜀은 분모에서 빠지므로 기록률만 보면 분모가 왜 줄었는지 알 수 없다(R-16 완화)
  const skipDenominator = t.totalSlots + t.skippedSlots;
  const skipRatio = skipDenominator > 0 ? t.skippedSlots / skipDenominator : 0;

  if (summary.byDay.length === 0) {
    return (
      <div className="team-drawer__pane">
        <EmptyState
          icon="event_busy"
          title="기간 내 기록이 없습니다"
          description="선택한 기간에 이 팀원이 남긴 업무 기록이 없습니다."
          className="py-8"
        />
      </div>
    );
  }

  return (
    <div className="team-drawer__pane">
      <p className="team-drawer__caption">
        <Icon name="visibility_off" size={14} />
        집계만 열람합니다 — 업무 기록의 메모 원문은 반환 타입에 없습니다. 이 조회는 감사
        원장에 남습니다.
      </p>

      <div className="team-drawer__stats">
        <Stat label="점유 시간" value={formatMinutes(t.occupiedMinutes)} />
        <Stat label="투입 시간" value={formatMinutes(workedMinutes(summary))} />
        <Stat
          label="기록 충실도"
          value={`${Math.round(t.logRate * 100)}%`}
          sub={`${t.loggedSlots}/${t.totalSlots} 슬롯`}
        />
        <Stat
          label="건너뜀"
          value={`${t.skippedSlots}슬롯`}
          sub={`${Math.round(skipRatio * 100)}% · 분모에서 제외`}
        />
      </div>

      <table className="team-drawer__table">
        <caption className="sr-only">
          일자별 점유 시간·항목 수·기록 충실도
        </caption>
        <thead>
          <tr>
            <th>날짜</th>
            <th className="team-drawer__num">점유</th>
            <th className="team-drawer__num">항목</th>
            <th className="team-drawer__num">기록률</th>
          </tr>
        </thead>
        <tbody>
          {paged.items.map((d) => (
            <tr key={d.day}>
              <td>{formatDateKo(d.day, false)}</td>
              <td className="team-drawer__num">
                {formatMinutes(d.occupiedMinutes)}
              </td>
              <td className="team-drawer__num">{d.entryCount}</td>
              <td className="team-drawer__num">
                {d.totalSlots > 0 ? `${Math.round(d.logRate * 100)}%` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <SectionPager
        pageIndex={paged.pageIndex}
        pageCount={paged.pageCount}
        total={paged.total}
        unit="일"
        onChange={paged.setPageIndex}
      />
    </div>
  );
}

// ── 분포 탭 — 카테고리·태스크 ───────────────────────────────────────────────

function MixTab({ summary }: { summary: TimesheetSnapshot | null }) {
  // 두 목록이 한 탭을 나눠 쓰므로 각각 따로 넘긴다(한쪽을 넘겨도 다른 쪽은 그대로)
  const cats = usePaged(summary?.byCategory ?? null, ROWS_PER_PAGE.categories);
  const tasks = usePaged(summary?.byTask ?? null, ROWS_PER_PAGE.tasks);

  if (summary === null) return <TabSkeleton />;

  const { byCategory, byTask } = summary;
  if (byCategory.length === 0 && byTask.length === 0) {
    return (
      <div className="team-drawer__pane">
        <EmptyState
          icon="donut_small"
          title="분포를 만들 기록이 없습니다"
          description="선택한 기간에 카테고리·태스크에 연결된 기록이 없습니다."
          className="py-8"
        />
      </div>
    );
  }

  return (
    <div className="team-drawer__pane">
      <section className="team-drawer__section">
        <h3 className="team-drawer__section-title">카테고리별 투입 시간</h3>
        {byCategory.length === 0 ? (
          <p className="team-drawer__empty">
            카테고리가 지정된 기록이 없습니다.
          </p>
        ) : (
          <ul className="team-drawer__mix">
            {cats.items.map((c: SnapshotCategory) => (
              <li key={c.categoryId} className="team-drawer__mix-row">
                <div className="team-drawer__mix-head">
                  <span className="team-drawer__mix-label">
                    <span
                      className="team-drawer__dot"
                      style={{ background: c.color }}
                      aria-hidden
                    />
                    {c.name}
                  </span>
                  <span className="team-drawer__mix-value">
                    {formatMinutes(c.minutes)}
                    {/* share는 서버 산출값(투입 분 합 대비)이다 — 화면이 다시 나누지 않는다 */}
                    {c.share !== null && ` · ${Math.round(c.share * 100)}%`}
                  </span>
                </div>
                <ProgressBar
                  value={Math.min(100, (c.share ?? 0) * 100)}
                  size="sm"
                  color={c.color}
                />
              </li>
            ))}
          </ul>
        )}
        <SectionPager
          pageIndex={cats.pageIndex}
          pageCount={cats.pageCount}
          total={cats.total}
          unit="개"
          onChange={cats.setPageIndex}
        />
      </section>

      <section className="team-drawer__section">
        <h3 className="team-drawer__section-title">태스크별 투입 시간</h3>
        {byTask.length === 0 ? (
          <p className="team-drawer__empty">
            태스크에 연결된 기록이 없습니다.
          </p>
        ) : (
          <table className="team-drawer__table">
            <thead>
              <tr>
                <th>태스크</th>
                <th className="team-drawer__num">제한</th>
                <th className="team-drawer__num">실투입</th>
              </tr>
            </thead>
            <tbody>
              {tasks.items.map((t: SnapshotTask) => (
                <tr key={t.taskId}>
                  <td>{t.title}</td>
                  <td className="team-drawer__num">
                    {t.estimatedMinutes === null
                      ? "—"
                      : formatMinutes(t.estimatedMinutes)}
                  </td>
                  <td className="team-drawer__num">
                    {formatMinutes(t.actualMinutes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <SectionPager
          pageIndex={tasks.pageIndex}
          pageCount={tasks.pageCount}
          total={tasks.total}
          unit="개"
          onChange={tasks.setPageIndex}
        />
      </section>
    </div>
  );
}

// ── 휴가 탭 ─────────────────────────────────────────────────────────────────

function LeavesTab({
  leaves,
  loading,
}: {
  leaves: Leave[] | null;
  loading: boolean;
}) {
  const sorted = useMemo(
    () =>
      [...(leaves ?? [])].sort((a, b) =>
        b.leaveDate.localeCompare(a.leaveDate),
      ),
    [leaves],
  );
  const paged = usePaged(sorted, ROWS_PER_PAGE.leaves);

  if (loading) return <TabSkeleton />;

  if (sorted.length === 0) {
    return (
      <div className="team-drawer__pane">
        <EmptyState
          icon="beach_access"
          title="기간 내 휴가가 없습니다"
          description="선택한 기간에 등록된 휴가가 없습니다."
          className="py-8"
        />
      </div>
    );
  }

  // 반차 0.5 가중은 효율 분모·팀 표와 같은 규약이다(LEAVE_TYPE_WEIGHT 단일 정본).
  // **합계는 전체 기준**이다 — 현재 장만 더하면 페이지를 넘길 때마다 합계가 바뀐다.
  const totalDays = sorted.reduce(
    (sum, l) => sum + LEAVE_TYPE_WEIGHT[l.leaveType],
    0,
  );

  return (
    <div className="team-drawer__pane">
      <p className="team-drawer__caption">
        <Icon name="functions" size={14} />
        합계 {Number.isInteger(totalDays) ? totalDays : totalDays.toFixed(1)}일
        (반차는 0.5일로 계산)
      </p>
      <ul className="team-leaves">
        {paged.items.map((leave) => (
          <li key={leave.id} className="team-leaves__item">
            <span className="team-leaves__date">
              {formatDateKo(leave.leaveDate)}
            </span>
            {/* 종일·반차가 leave_type 한 축에 모였다 — 뱃지 하나로 표기한다 */}
            <Badge variant="secondary">{LEAVE_TYPE_LABEL[leave.leaveType]}</Badge>
            {leave.memo && (
              <span className="team-leaves__memo">{leave.memo}</span>
            )}
          </li>
        ))}
      </ul>
      <SectionPager
        pageIndex={paged.pageIndex}
        pageCount={paged.pageCount}
        total={paged.total}
        unit="건"
        onChange={paged.setPageIndex}
      />
    </div>
  );
}

// ── 효율 탭 ─────────────────────────────────────────────────────────────────

/**
 * 효율 탭 — 6축은 페이지네이션 대상이 아니다(성분을 나눠 보이면 총점의 근거가 흩어진다).
 * 대신 **행을 압축해** 6개가 한 화면에 들어오게 한다: 기여 점수를 값 옆에 붙이고, 산출 불가
 * 성분의 긴 사유 문안은 한 줄 요약으로 줄인다. 전체 사유·산식 설명은 /efficiency의
 * BreakdownCard가 정본으로 갖고 있고, 같은 대상·기간을 그 화면에서 이어 볼 수 있다
 * (12_team.md: 네비에 있는 화면으로의 이동이라 허용).
 */
function EfficiencyTab({ summary }: { summary: EfficiencySummary | null }) {
  if (summary === null) return <TabSkeleton />;

  // 가중치·라벨·NULL 사유·기여도는 계약 모듈이 정본이다(v4 15/15/22/18/18/12 · D-17).
  // 점수·등급은 서버 반환 합계 행 값을 그대로 낸다 — 성분을 합해 다시 만들지 않는다.
  const { rows, availableWeight, renormalized } =
    buildEfficiencyBreakdown(summary);

  return (
    <div className="team-drawer__pane">
      <div className="team-eff">
        <div className="team-eff__score">
          <span className="team-eff__score-value">
            {summary.score === null ? "—" : summary.score.toFixed(1)}
          </span>
          <span className="team-eff__score-unit">/ 100</span>
          {summary.grade && (
            <Badge variant={GRADE_BADGE[summary.grade]}>
              {summary.grade}등급
            </Badge>
          )}
        </div>
        {summary.score === null ? (
          <p className="team-eff__note">
            기간 내 기록 슬롯이 4개 미만이라 점수·등급을 산출하지 않았습니다.
          </p>
        ) : (
          <p className="team-eff__note">
            기록 슬롯 {summary.loggedSlots} / {summary.totalSlots} · 점유{" "}
            {formatMinutes(summary.occupiedMinutes)}
            {summary.concurrency !== null &&
              ` · 동시 진행 ${summary.concurrency.toFixed(2)}배`}
          </p>
        )}
        {renormalized && (
          <p className="team-eff__note">
            <Icon name="functions" size={14} />
            산출 불가 성분이 있어 가용 가중치 {availableWeight}점을 100점으로 재정규화했습니다.
          </p>
        )}
        <ul className="team-eff__list">
          {rows.map((row) => (
            <li key={row.key} className="team-eff__row">
              <div className="team-eff__row-head">
                <span className="team-eff__label">
                  {row.label}
                  <span className="team-eff__weight">{row.weight}%</span>
                </span>
                <span className="team-eff__value">
                  {row.rate === null ? (
                    "산출 불가"
                  ) : (
                    <>
                      {Math.round(row.rate * 100)}%
                      <span className="team-eff__contrib">
                        기여 {(row.contribution ?? 0).toFixed(1)}점
                      </span>
                    </>
                  )}
                </span>
              </div>
              {row.rate === null ? (
                <p className="team-eff__desc">모집단 없음 · 가중치 재분배</p>
              ) : (
                <ProgressBar value={Math.min(100, row.rate * 100)} size="sm" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ── 공용 ────────────────────────────────────────────────────────────────────

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="team-drawer__stat">
      <span className="team-drawer__stat-label">{label}</span>
      <strong className="team-drawer__stat-value">{value}</strong>
      {sub && <span className="team-drawer__stat-sub">{sub}</span>}
    </div>
  );
}

function TabSkeleton() {
  return (
    <div className="team-drawer__pane gap-3" aria-hidden>
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-16 w-full rounded-m3-sm" />
      <Skeleton className="h-16 w-full rounded-m3-sm" />
      <Skeleton className="h-16 w-full rounded-m3-sm" />
    </div>
  );
}
