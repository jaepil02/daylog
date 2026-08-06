// 시간·슬롯 유틸 — mock 환경은 브라우저 로컬 시간 = 사용자 시간대로 단순화한다.
// 슬롯 시각 문자열은 "YYYY-MM-DDTHH:mm:00" 로컬 ISO(타임존 접미사 없음)로 통일한다.

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Date → YYYY-MM-DD (로컬) */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** YYYY-MM-DD → Date (로컬 자정) */
export function fromDateStr(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayStr(): string {
  return toDateStr(new Date());
}

/** 날짜 문자열에 일수 더하기 */
export function addDays(dateStr: string, days: number): string {
  const d = fromDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

/** 해당 주(월요일 시작)의 월요일 날짜 */
export function mondayOf(dateStr: string): string {
  const d = fromDateStr(dateStr);
  const day = d.getDay(); // 0=일
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toDateStr(d);
}

/** 주 시작일(월) 기준 7일 배열 */
export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** "HH:MM" → 자정 기준 분 */
export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** 자정 기준 분 → "HH:MM" */
export function minutesToHm(min: number): string {
  return `${pad2(Math.floor(min / 60) % 24)}:${pad2(min % 60)}`;
}

/**
 * 근무시간 범위의 30분 슬롯 시작 시각("HH:MM") 목록.
 * work_end는 미포함 경계다 (09:00~18:00 → 09:00, 09:30, ..., 17:30).
 */
export function slotsBetween(workStart: string, workEnd: string): string[] {
  const start = hmToMinutes(workStart);
  const end = hmToMinutes(workEnd);
  const slots: string[] = [];
  for (let t = start; t < end; t += 30) slots.push(minutesToHm(t));
  return slots;
}

/** 날짜 + 슬롯 시각 → loggedAt 로컬 ISO */
export function slotIso(dateStr: string, slotHm: string): string {
  return `${dateStr}T${slotHm}:00`;
}

/** loggedAt → { date, hm } 분해 */
export function parseSlotIso(loggedAt: string): { date: string; hm: string } {
  return { date: loggedAt.slice(0, 10), hm: loggedAt.slice(11, 16) };
}

/**
 * "HH:MM"이 30분 슬롯 경계인지(분 ∈ {0, 30}).
 *
 * 개인 기본 근무시간은 30분 격자 위에만 놓인다 — 입력받는 표면(온보딩 위저드·설정 프로필·
 * 팀 멤버 편집)이 같은 규칙으로 막아야 표면마다 다른 값이 들어오지 않는다.
 * 최종 강제는 서버(RPC·DB)지만, 여기서 막아야 사용자가 이유를 알 수 있다.
 *
 * 예외: 일별 근무시간(daily_work_schedules)은 분 단위 값을 허용한다(REQ-LOG-22 —
 * 09:20 출근을 표현해야 한다). 슬롯을 만드는 소비처(그리드·효율 분모·리마인더)는
 * window를 floorToSlotHm/ceilToSlotHm으로 격자에 스냅해 부분 슬롯을 포함한다(REQ-LOG-26).
 */
export function isSlotBoundary(hm: string): boolean {
  const minute = Number(hm.slice(3, 5));
  return minute === 0 || minute === 30;
}

// ── 시각 입력 단위 (2026-07-30 사용자 확정) ─────────────────────────────────
//
// 시각을 고르는 UI는 **10분 단위**로 통일한다. 종전에는 표면마다 달랐다 —
// 근무 시작·종료와 알림 제외 시간대는 30분(step=1800), 회사 정책의 출근 창은 브라우저
// 기본값인 1분, 일별 근무 스케줄만 10분(step=600)이었다.
//
// 30분 강제를 풀어도 되는 근거(2026-07-30 실측):
//   · DB에 격자 제약이 없다 — profiles/app_settings/daily_work_schedules 모두 순서 CHECK뿐이고
//     notification_settings.exclusions는 배열 타입 검사뿐이다.
//   · 서버 효율 분모(private.calc_efficiency_core의 day_slots)가 이미 분 단위 window를
//     `(ws_min/30)*30 … ((we_min+29)/30)*30`으로 격자에 스냅한다. 클라이언트의
//     floorToSlotHm/ceilToSlotHm과 같은 규칙이다(REQ-LOG-26).
//   · 제외 시간대 판정은 서버·클라이언트 모두 **슬롯 시작 시각**이 [start, end)에 드는지를
//     보므로(isExcluded) 경계가 10분 단위여도 판정이 흔들리지 않는다.
// 즉 30분 격자는 슬롯 축의 규칙이지 window 입력의 규칙이 아니었고, 그 강제는 클라이언트
// UI에만 남아 있던 잔재다.

/** 시각 입력의 단위(분) — step 속성과 검증이 같은 값을 본다 */
export const TIME_STEP_MINUTES = 10;

/** `<input type="time">`의 step 속성값(초) */
export const TIME_STEP_SECONDS = TIME_STEP_MINUTES * 60;

/** "HH:MM"이 시각 입력 단위(10분) 위에 있는지 */
export function isTimeStepBoundary(hm: string): boolean {
  return hmToMinutes(hm) % TIME_STEP_MINUTES === 0;
}

/** 근무 window 시작을 30분 격자로 내림 — 부분 슬롯 포함(REQ-LOG-26) */
export function floorToSlotHm(hm: string): string {
  return minutesToHm(Math.floor(hmToMinutes(hm) / 30) * 30);
}

/** 근무 window 끝을 30분 격자로 올림 — 부분 슬롯 포함(REQ-LOG-26) */
export function ceilToSlotHm(hm: string): string {
  return minutesToHm(Math.ceil(hmToMinutes(hm) / 30) * 30);
}

/** 슬롯 시각이 제외 시간대에 속하는지 */
export function isExcluded(
  slotHm: string,
  exclusions: { start: string; end: string }[],
): boolean {
  const t = hmToMinutes(slotHm);
  return exclusions.some(
    (r) => t >= hmToMinutes(r.start) && t < hmToMinutes(r.end),
  );
}

/** 주말 여부 */
export function isWeekend(dateStr: string): boolean {
  const day = fromDateStr(dateStr).getDay();
  return day === 0 || day === 6;
}

/**
 * 주말 종류 — "sat"(토)·"sun"(일), 평일은 null.
 *
 * 날짜가 나오는 화면(타임테이블·히트맵·타임시트)의 주말 시각 강조(토=청·일=적, 한국 달력
 * 관례)가 전부 이 함수 하나로만 판정한다 — 화면마다 `getDay()`를 따로 부르면 판정이
 * 갈릴 수 있다(2026-08-06 사용자 확정). 공휴일·휴가가 있는 날은 그 표시가 우선이므로,
 * 이 값을 쓰는 쪽에서 해당 날짜에 한해 결과를 무시(null 취급)한다.
 */
export type WeekendKind = "sat" | "sun" | null;
export function weekendKind(dateStr: string): WeekendKind {
  const day = fromDateStr(dateStr).getDay();
  if (day === 6) return "sat";
  if (day === 0) return "sun";
  return null;
}

/** 현재 시각이 속한(방금 지난) 슬롯 시작 "HH:MM" */
export function currentSlotHm(now = new Date()): string {
  const m = now.getMinutes() >= 30 ? 30 : 0;
  return `${pad2(now.getHours())}:${pad2(m)}`;
}

/** "HH:MM" 슬롯의 종료 시각 "HH:MM" */
export function slotEndHm(slotHm: string): string {
  return minutesToHm(hmToMinutes(slotHm) + 30);
}

/** 2026-07-17 → "7월 17일 (금)" */
export function formatDateKo(dateStr: string, withWeekday = true): string {
  const d = fromDateStr(dateStr);
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return withWeekday ? `${base} (${WEEKDAY_KO[d.getDay()]})` : base;
}

/** 2026-07-17 → "2026년 7월 17일 (금)" */
export function formatFullDateKo(dateStr: string): string {
  const d = fromDateStr(dateStr);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY_KO[d.getDay()]})`;
}

export function weekdayKo(dateStr: string): string {
  return WEEKDAY_KO[fromDateStr(dateStr).getDay()];
}

/**
 * ISO → "M월 d일 HH:mm".
 * UTC(Z)·오프셋 포함 타임스탬프(toISOString 산출물)는 로컬 시각으로 변환하고,
 * 타임존 표기 없는 로컬 ISO(슬롯 시각 등)는 문자열 그대로 해석한다.
 */
export function formatDateTimeKo(iso: string): string {
  if (/Z|[+-]\d{2}:\d{2}$/.test(iso)) {
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  const date = iso.slice(0, 10);
  const hm = iso.slice(11, 16);
  return `${formatDateKo(date, false)} ${hm}`;
}

/** 분 → "N시간 M분" (0 처리 포함) */
export function formatMinutes(min: number): string {
  if (min <= 0) return "0분";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

// ── 마감 시각(tasks.due_at) ────────────────────────────────────────────────
//
// 마감은 "몇 시까지"로만 약속한다 — 분 단위 마감은 실무에서 지킬 수도 잴 수도 없어
// DB(set_task_dates)가 담당자 시간대 기준 정시로 절사한다(0630 §3-4).
// 아래 두 함수는 **뷰어 로컬 시간대**로 환산한다(슬롯 시각이 담당자 tz를 쓰는 것과 다른 축).
// 화면에서 고르는 "날짜 + 시" 는 보는 사람의 벽시계이고, 대부분의 소비처가 본인 태스크를
// 본인 시간대에서 다루므로 두 축이 갈리지 않는다.

/** 시 미선택 시 기본 마감 시각 — 근무 종료 관행(18시)을 따른다 */
export const DEFAULT_DUE_HOUR = 18;

/** 뷰어 로컬 날짜(YYYY-MM-DD) + 정시(0~23) → UTC ISO 문자열(저장용) */
export function localDueToUtc(date: string, hour: number): string {
  const d = fromDateStr(date);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

/** UTC ISO 마감 → 뷰어 로컬 { 날짜, 시 }. localDueToUtc의 역변환 */
export function dueAtToLocalParts(dueAt: string): { date: string; hour: number } {
  const d = new Date(dueAt);
  return { date: toDateStr(d), hour: d.getHours() };
}

/**
 * 기간 프리셋 → [from, to] (YYYY-MM-DD, 양끝 포함).
 * today 기본값은 실행 환경의 로컬 날짜다 — 브라우저에서는 그대로 쓰면 되지만,
 * 서버(UTC)에서는 사용자 시간대 날짜(mappers.todayInTz)를 명시적으로 넘겨야 한다.
 */
export function periodRange(
  period: "TODAY" | "THIS_WEEK" | "LAST_WEEK",
  today: string = todayStr(),
): [string, string] {
  if (period === "TODAY") return [today, today];
  const monday = mondayOf(today);
  if (period === "THIS_WEEK") return [monday, addDays(monday, 6)];
  const lastMonday = addDays(monday, -7);
  return [lastMonday, addDays(lastMonday, 6)];
}

/** from ≤ d ≤ to 판정 (문자열 비교로 충분 — 동일 포맷 보장) */
export function inRange(d: string, from: string, to: string): boolean {
  return d >= from && d <= to;
}
