// DHTMLX Gantt 인스턴스 설정 — config·templates·columns·zoom·layout을 한자리에 모은다.
// 여기에는 **이벤트 배선이 없다**(DhtmlxGantt.tsx 소관) — 설정은 멱등이라 컨텍스트가 바뀔
// 때마다 다시 불러도 안전해야 하고, 이벤트는 attach/detach 수명 관리가 필요해 성격이 다르다.
//
// 비근무일 처리 방침(중요): `gantt.config.work_time`을 켜지 **않는다**. 켜면 dhtmlx가 기간
// 계산에서 비근무 시간을 건너뛰어, 주말에 시작하는 태스크가 월요일로 밀리는 등 **데이터가
// 바뀐다**. DayLog의 기간은 달력 그대로의 날짜라 그런 보정을 원하지 않는다. 그래서 주말·
// 공휴일은 오직 **음영(템플릿 CSS 클래스)** 으로만 표현하고 스케줄링에는 관여시키지 않는다.

import {
  escapeHTML,
  type GanttStatic,
  type ZoomLevel,
} from "@dhx/trial-gantt";
import { formatDateKo, toDateStr } from "@/lib/time";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  TASK_STATUSES,
  type TaskStatus,
} from "@/lib/types";
import type { GanttTaskRow } from "./gantt-adapter";
import { GANTT_LOCALE_KO } from "./gantt-locale";

// ── 줌 레벨 ────────────────────────────────────────────────────────────────

export type GanttZoom = "day" | "week" | "month" | "quarter";

export const GANTT_ZOOM_ORDER: GanttZoom[] = ["day", "week", "month", "quarter"];

export const GANTT_ZOOM_LABEL: Record<GanttZoom, string> = {
  day: "일",
  week: "주",
  month: "월",
  quarter: "분기",
};

/** 분기 라벨 — dhtmlx가 셀 구간의 시작일을 넘겨 준다 */
function quarterLabel(date: Date): string {
  return `${date.getFullYear()}년 ${Math.floor(date.getMonth() / 3) + 1}분기`;
}

/**
 * 줌 레벨 정의. 일(day) 레벨의 날짜 칸만 비근무일 css를 받는다 — 나머지 레벨은 한 칸이
 * 여러 날을 덮으므로 칸 하나를 통째로 칠할 근거가 없다(templates.scale_cell_class 대신
 * 레벨별 `css`를 쓰는 이유이기도 하다 — 전역 템플릿은 모든 스케일 행에 함께 걸린다).
 */
function buildZoomLevels(isOff: (date: Date) => boolean): ZoomLevel[] {
  // ScaleArray는 "0번 원소가 반드시 있다"는 튜플 제약이라, 배열 리터럴을 그대로 넘기면
  // 추론이 일반 배열이 되어 대입되지 않는다. 레벨마다 scales를 명시 타입으로 고정한다.
  const levels: ZoomLevel[] = [
  {
    name: "day",
    scale_height: 56,
    min_column_width: 44,
    scales: [
      { unit: "month", step: 1, format: "%Y년 %n월" },
      {
        unit: "day",
        step: 1,
        format: "%j",
        css: (date: Date) => (isOff(date) ? "dlg-offday-head" : ""),
      },
    ],
  },
  {
    name: "week",
    scale_height: 56,
    min_column_width: 60,
    scales: [
      { unit: "month", step: 1, format: "%Y년 %n월" },
      {
        unit: "week",
        step: 1,
        format: (date: Date) => `${date.getMonth() + 1}/${date.getDate()}~`,
      },
    ],
  },
  {
    name: "month",
    scale_height: 56,
    min_column_width: 90,
    scales: [
      { unit: "year", step: 1, format: "%Y년" },
      { unit: "month", step: 1, format: "%n월" },
    ],
  },
  {
    name: "quarter",
    scale_height: 56,
    min_column_width: 110,
    scales: [
      { unit: "year", step: 1, format: "%Y년" },
      { unit: "quarter", step: 1, format: quarterLabel },
    ],
  },
  ];
  return levels;
}

// ── 설정 컨텍스트 ──────────────────────────────────────────────────────────

export interface GanttMember {
  userId: string;
  displayName: string;
}

export interface GanttSetupContext {
  /**
   * 기간·의존관계를 편집할 수 있는가 = 리더·admin.
   * 근거: tasks_column_guard ③이 start_date·due_at을 리더 전용으로 잠그고,
   * task_links의 쓰기 정책도 같은 축이다(0680 설계 ③). 팀원에게 드래그를 열어 두면
   * 손을 뗄 때마다 team.field_locked 토스트만 뜬다 — 아예 잡히지 않게 한다.
   */
  canEdit: boolean;
  /** 음영 대상 일자 "YYYY-MM-DD" — 주말 + 공휴일 */
  nonWorkingDates: Set<string>;
  /**
   * 비근무일 음영을 실제로 칠할지. 일(day) 줌에서만 true다 — 주·월·분기 줌은 한 칸이
   * 여러 날을 덮어, 칸의 시작일 하나로 칠하면 사실과 다른 면적이 칠해진다.
   */
  shadeOffDays: boolean;
  members: GanttMember[];
  /** 하단 리소스 부하 패널 표시 여부 — layout이 바뀌므로 재초기화가 필요하다 */
  showResources: boolean;
  /** 담당자별 부하 과다 판정 기준(동시 진행 태스크 수) */
  overloadThreshold: number;
}

/** 담당자별 일자 부하의 기본 상한 — 넘으면 히스토그램 칸이 빨갛게 뜬다 */
export const DEFAULT_OVERLOAD_THRESHOLD = 3;

/** 비근무일 판정 — 음영이 꺼진 줌에서는 항상 false다(칠하지도, 용량을 0으로 두지도 않는다) */
function offDayPredicate(ctx: GanttSetupContext): (date: Date) => boolean {
  if (!ctx.shadeOffDays) return () => false;
  return (date: Date) => ctx.nonWorkingDates.has(toDateStr(date));
}

const STATUS_OPTIONS = TASK_STATUSES.map((key) => ({
  key,
  label: TASK_STATUS_LABEL[key],
}));

/** dhtmlx 행 객체는 GanttTaskRow의 필드를 그대로 갖는다(parse로 넣은 그대로) */
type Row = GanttTaskRow & { $virtual?: boolean };

function isRow(task: unknown): task is Row {
  return Boolean(task && typeof task === "object" && "status" in task);
}

// ── 본체 ───────────────────────────────────────────────────────────────────

/**
 * 인스턴스에 설정을 밀어 넣는다. **멱등**이라 컨텍스트가 바뀔 때마다 다시 호출해도 된다.
 * layout은 showResources에 따라 달라지므로, 호출부가 그 값이 바뀐 경우에만 재초기화한다.
 */
export function configureGantt(
  gantt: GanttStatic,
  ctx: GanttSetupContext,
): void {
  gantt.i18n.setLocale(GANTT_LOCALE_KO);

  const cfg = gantt.config;

  // ── 편집 표면 ────────────────────────────────────────────────────────────
  cfg.readonly = !ctx.canEdit;
  cfg.drag_move = ctx.canEdit;
  cfg.drag_resize = ctx.canEdit;
  cfg.drag_links = ctx.canEdit;
  // 진행률은 상태에서 파생한 표시값이라 손으로 끌 대상이 아니다(효율 v6 — 투입/제한 축 폐지)
  cfg.drag_progress = false;
  // 그리드 세로 드래그로 순서를 바꾸지 않는다 — 순서 정본은 sort_key(칸반 move_task)다
  cfg.order_branch = false;
  // 기본 lightbox(태스크 편집 모달)를 쓰지 않는다. 상세는 DayLog의 제자리 다이얼로그다(UI 원칙 5)
  cfg.details_on_dblclick = false;
  cfg.details_on_create = false;
  cfg.show_quick_info = false;

  // ── 표시 ─────────────────────────────────────────────────────────────────
  cfg.row_height = 40;
  cfg.bar_height = 22;
  cfg.scale_height = 56;
  cfg.grid_width = 460;
  cfg.grid_resize = true;
  cfg.min_column_width = 44;
  cfg.open_tree_initially = true;
  cfg.show_progress = true;
  cfg.show_links = true;
  cfg.smart_rendering = true;
  cfg.wai_aria_attributes = true;
  // 데이터가 없어도 축은 이번 달을 보여 준다 — 빈 화면에 눈금조차 없으면 로딩처럼 보인다
  cfg.start_date = undefined;
  cfg.end_date = undefined;
  // 창 양옆 여백 — 바가 가장자리에 붙어 잘려 보이지 않게 한다
  cfg.preserve_scroll = true;

  // ── 실행 취소/재실행 ─────────────────────────────────────────────────────
  cfg.undo = ctx.canEdit;
  cfg.redo = ctx.canEdit;
  cfg.undo_steps = 30;
  // 태스크와 링크 양쪽을 되돌린다(기본값과 같지만 명시해 둔다 — 축이 바뀌면 서버 반영도 바뀐다)
  cfg.undo_types = { task: "task", link: "link" };
  cfg.undo_actions = {
    update: "update",
    remove: "remove",
    add: "add",
    move: "move",
  };

  // ── 그리드 열 ────────────────────────────────────────────────────────────
  const memberOptions = ctx.members.map((m) => ({
    key: m.userId,
    label: m.displayName,
  }));

  cfg.columns = [
    {
      name: "text",
      label: "태스크",
      tree: true,
      width: 200,
      resize: true,
      editor: ctx.canEdit
        ? { type: "text", map_to: "text" }
        : undefined,
      template: (task: unknown) => {
        if (!isRow(task)) return "";
        const title = escapeHTML(task.text ?? "");
        return task.overdue
          ? `<span class="dlg-title dlg-title--overdue">${title}</span>`
          : `<span class="dlg-title">${title}</span>`;
      },
    },
    {
      name: "owner",
      label: "담당자",
      align: "center",
      width: 80,
      resize: true,
      editor:
        ctx.canEdit && memberOptions.length > 0
          ? { type: "select", map_to: "owner", options: memberOptions }
          : undefined,
      template: (task: unknown) =>
        isRow(task) ? escapeHTML(task.ownerName) : "",
    },
    {
      name: "status",
      label: "상태",
      align: "center",
      width: 64,
      resize: true,
      // 상태는 담당자도 바꿀 수 있는 유일한 컬럼이다(tasks_column_guard ③) — canEdit와 무관하게 연다
      editor: { type: "select", map_to: "status", options: STATUS_OPTIONS },
      template: (task: unknown) => {
        if (!isRow(task)) return "";
        const label = TASK_STATUS_LABEL[task.status as TaskStatus] ?? "";
        return `<span class="dlg-status dlg-status--${task.status}">${label}</span>`;
      },
    },
    {
      name: "start_date",
      label: "시작",
      align: "center",
      width: 82,
      resize: true,
      editor: ctx.canEdit
        ? { type: "date", map_to: "start_date" }
        : undefined,
      template: (task: unknown) =>
        isRow(task) ? shortDate(task.start_date) : "",
    },
    {
      name: "due_date",
      label: "마감",
      align: "center",
      width: 82,
      resize: true,
      editor: ctx.canEdit ? { type: "date", map_to: "end_date" } : undefined,
      template: (task: unknown) => {
        if (!isRow(task)) return "";
        // end_date는 배타적이라 표시는 하루 앞을 쓴다(gantt-adapter 계약 ①)
        const shown = new Date(task.end_date);
        shown.setDate(shown.getDate() - 1);
        const text = shortDate(shown);
        return task.overdue
          ? `<span class="dlg-overdue">${text}</span>`
          : text;
      },
    },
  ];

  // ── 템플릿 ───────────────────────────────────────────────────────────────
  const isOff = offDayPredicate(ctx);

  // 타임라인 셀 음영 — 주말·공휴일. **일 단위 줌에서만** 칠한다: 주·월·분기 칸은 한 칸이
  // 여러 날을 덮으므로, 칸의 시작일이 일요일이라는 이유로 그 주 전체를 칠하면 거짓말이 된다.
  gantt.templates.timeline_cell_class = (_task: unknown, date: Date) =>
    isOff(date) ? "dlg-offday" : "";

  // 바 색 — 상태별. 마감 초과는 테두리로 덧입힌다(색을 뺏지 않는다 — 상태 정보가 사라지므로)
  gantt.templates.task_class = (_s: Date, _e: Date, task: unknown) => {
    if ((task as { $virtual?: boolean } | null)?.$virtual) {
      return "dlg-bar--group";
    }
    if (!isRow(task)) return "";
    const cls = [`dlg-bar`, `dlg-bar--${task.status}`];
    if (task.isSummary) cls.push("dlg-bar--summary");
    if (task.overdue) cls.push("dlg-bar--overdue");
    return cls.join(" ");
  };

  // 담당자 그룹핑이 만드는 가상 행($virtual)은 태스크가 아니라 머리글이다 — 따로 칠한다
  const rowClass = (_s: Date, _e: Date, task: unknown) => {
    const virtual = (task as { $virtual?: boolean } | null)?.$virtual;
    if (virtual) return "dlg-row--group";
    return isRow(task) && task.isSummary ? "dlg-row--summary" : "";
  };
  gantt.templates.grid_row_class = rowClass;
  gantt.templates.task_row_class = rowClass;

  // 바 안 텍스트는 비운다 — 짧은 바에서 잘려 읽히지 않고, 제목은 왼쪽 그리드에 이미 있다
  gantt.templates.task_text = () => "";
  // 바 오른쪽에 담당자만 얹는다(그룹핑·리소스 패널을 껐을 때 누구 일인지 바로 보이게)
  gantt.templates.rightside_text = (_s: Date, _e: Date, task: unknown) =>
    isRow(task) && !task.isSummary
      ? escapeHTML(task.ownerName)
      : "";

  gantt.templates.tooltip_text = (_s: Date, _e: Date, task: unknown) => {
    if (!isRow(task)) return "";
        const end = new Date(task.end_date);
    end.setDate(end.getDate() - 1);
    const lines = [
      `<b>${escapeHTML(task.text)}</b>`,
      `담당 ${escapeHTML(task.ownerName)} · ${TASK_STATUS_LABEL[task.status as TaskStatus] ?? "-"} · ${
        TASK_PRIORITY_LABEL[task.priority] ?? "-"
      } · 난이도 ${task.difficulty}`,
      `${formatDateKo(toDateStr(task.start_date))} ~ ${formatDateKo(toDateStr(end))}`,
    ];
    if (task.isSummary) {
      lines.push("하위 태스크 기간을 합친 묶음 행입니다 (직접 이동 불가)");
      if (task.ownStart && task.ownDue) {
        lines.push(
          `자체 기간 ${formatDateKo(task.ownStart)} ~ ${formatDateKo(task.ownDue)}`,
        );
      }
    }
    if (task.singleSided) {
      lines.push("시작일·마감일 중 한쪽만 설정돼 하루로 표시됩니다");
    }
    if (task.overdue) lines.push("마감 시각이 지났습니다");
    lines.push(`진행률 ${Math.round(task.progress * 100)}% (상태 기반 표시값)`);
    lines.push("<i>더블클릭하면 상세가 열립니다</i>");
    return lines.join("<br>");
  };

  // ── 리소스(담당자) 부하 패널 ─────────────────────────────────────────────
  cfg.resources = true;
  cfg.resource_store = "resource";
  cfg.resource_property = "owner";
  cfg.resource_render_empty_cells = true;

  // 부하 = 그 칸(하루)에 걸쳐 있는 담당 태스크 수. 투입 시간이 아닌 이유: 태스크에 배정 시간
  // 필드가 없다(효율 v6에서 제한시간이 폐지됐다). 있는 사실만 센다.
  gantt.templates.histogram_cell_allocated = (
    _start: Date,
    _end: Date,
    _resource: unknown,
    tasks: unknown[],
  ) => tasks.length;

  gantt.templates.histogram_cell_capacity = (start: Date) =>
    isOff(start) ? 0 : ctx.overloadThreshold;

  gantt.templates.histogram_cell_class = (
    start: Date,
    _end: Date,
    _resource: unknown,
    tasks: unknown[],
  ) =>
    !isOff(start) && tasks.length > ctx.overloadThreshold
      ? "dlg-histogram--overload"
      : "";

  gantt.templates.histogram_cell_label = (
    start: Date,
    _end: Date,
    _resource: unknown,
    tasks: unknown[],
  ) => (isOff(start) || tasks.length === 0 ? "" : String(tasks.length));

  cfg.layout = buildLayout(ctx.showResources);
}

/** 그리드 셀용 짧은 날짜 — "7/13" (열 폭 82px에 연도까지 넣으면 잘린다) */
function shortDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** 하단 리소스 패널은 layout 자체를 바꾼다 — 토글 시 gantt.init 재호출이 필요하다 */
function buildLayout(showResources: boolean) {
  const main = {
    gravity: 2,
    cols: [
      { view: "grid", group: "grids", scrollY: "scrollVer" },
      { resizer: true, width: 1 },
      { view: "timeline", scrollX: "scrollHor", scrollY: "scrollVer" },
      { view: "scrollbar", id: "scrollVer", group: "vertical" },
    ],
  };
  const rows: unknown[] = [main];

  if (showResources) {
    rows.push(
      { resizer: true, width: 1, next: "resources" },
      {
        gravity: 1,
        id: "resources",
        config: {
          scale_height: 30,
          row_height: 34,
          columns: [
            {
              name: "name",
              label: "담당자",
              tree: false,
              width: 200,
              template: (resource: { text?: string }) => resource.text ?? "",
            },
          ],
        },
        cols: [
          { view: "resourceGrid", group: "grids", scrollY: "resourceVScroll" },
          { resizer: true, width: 1 },
          {
            view: "resourceHistogram",
            scrollX: "scrollHor",
            scrollY: "resourceVScroll",
          },
          { view: "scrollbar", id: "resourceVScroll", group: "vertical" },
        ],
      },
    );
  }

  rows.push({ view: "scrollbar", id: "scrollHor" });
  return { css: "gantt_container", rows };
}

/**
 * 줌 확장 초기화. 비근무일 판정이 레벨 정의(day 스케일의 css)에 들어가므로 ctx를 함께 받는다.
 * init은 멱등이다 — 같은 인스턴스에 다시 불러도 레벨 배열이 교체될 뿐이다.
 */
export function initZoom(
  gantt: GanttStatic,
  level: GanttZoom,
  ctx: GanttSetupContext,
): void {
  gantt.ext.zoom.init({
    levels: buildZoomLevels(offDayPredicate(ctx)),
    // Ctrl + 휠로만 줌이 걸린다 — 그냥 휠은 세로 스크롤이어야 한다(표준 표 조작감)
    useKey: "ctrlKey",
    trigger: "wheel",
    minColumnWidth: 30,
    maxColumnWidth: 200,
  });
  gantt.ext.zoom.setLevel(level);
}
