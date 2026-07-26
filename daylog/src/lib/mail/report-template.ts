// 일일 업무 리포트 메일 — 제목·프리헤더·HTML 생성(프레젠테이션 전용, 순수 함수).
// 이메일 클라이언트 견고성: 테이블 레이아웃 · 전 인라인 CSS · 600px 카드 · 이미지 없는
// 시각화 · 프리헤더 숨김 · color-scheme 메타. 타임라인은 타임테이블 화면처럼(시간축+색상 블록),
// 태스크는 보드 화면처럼(상태 컬럼+카드) 구성한다.

import { formatMinutes } from "@/lib/time";

export interface DailyReportData {
  displayName: string;
  dateLabel: string; // "2026년 7월 18일 (토)"
  dateShort: string; // "7/18"
  totalMinutes: number;
  loggedSlots: number;
  workSlots: number;
  recordRatePct: number | null;
  focusPct: number | null;
  categories: { name: string; color: string; minutes: number; pct: number }[];
  blocks: {
    catId: string;
    start: string;
    end: string;
    durationMin: number;
    name: string;
    color: string;
    memo: string;
  }[];
  board: {
    label: string;
    tasks: { title: string; priority: string; isDone: boolean }[];
  }[];
  doneToday: string[];
  inProgress: string[];
  appUrl: string;
}

const C = {
  bg: "#EEF0F4",
  card: "#FFFFFF",
  ink: "#1B1F29",
  sub: "#5B6472",
  faint: "#9AA1AE",
  line: "#ECEEF2",
  track: "#EEF0F4",
  brand: "#6750A4",
  brandSoft: "#F3F0FA",
  kpiBg: "#F7F8FA",
  slotBg: "#F8F9FB",
  colBg: "#F1F2F5",
  cardBg: "#FFFFFF",
  cardLine: "#E9EBF0",
  good: "#1E8E5A",
};
const PRIO_COLOR: Record<string, string> = {
  높음: "#E5484D",
  보통: "#E8871E",
  낮음: "#9AA1AE",
};

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',Roboto,'Helvetica Neue',Arial,sans-serif";

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
function esc(s: string): string {
  return (s ?? "").replace(/[&<>"']/g, (c) => ESC[c] ?? c);
}
function pctStr(n: number): string {
  return `${Math.round(n)}%`;
}

export function buildReportSubject(d: DailyReportData): string {
  const name = d.displayName || "회원";
  if (d.totalMinutes <= 0) {
    return `${name}님, 오늘 하루는 어떠셨나요? · ${d.dateShort} 리포트`;
  }
  const time = formatMinutes(d.totalMinutes);
  const done = d.doneToday.length ? ` · 완료 ${d.doneToday.length}건` : "";
  return `${name}님의 ${d.dateShort} 업무 리포트 · ${time} 기록${done}`;
}

function preheader(d: DailyReportData): string {
  if (d.totalMinutes <= 0) {
    return "오늘 기록된 업무가 없어요. 지금 첫 기록을 남겨보세요.";
  }
  const top = d.categories[0];
  const bits: string[] = [];
  if (top) bits.push(`가장 집중한 영역 ${top.name}(${formatMinutes(top.minutes)})`);
  if (d.recordRatePct != null) bits.push(`기록률 ${pctStr(d.recordRatePct)}`);
  if (d.doneToday.length) bits.push(`완료 ${d.doneToday.length}건`);
  return `${bits.join(" · ")}. 하루를 돌아보세요.`;
}

/** 가독성 있는 섹션 제목 — 브랜드 색 액센트 바 + 굵은 진한 텍스트 + 우측 힌트. */
function sectionHead(title: string, hint = ""): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:13px;"><tr>
    <td valign="middle" style="font:700 17px/1.3 ${FONT};color:${C.ink};letter-spacing:-.01em;">
      <span style="display:inline-block;width:4px;height:17px;background:${C.brand};border-radius:2px;vertical-align:-3px;margin-right:9px;"></span>${esc(title)}
    </td>
    ${hint ? `<td valign="middle" align="right" style="font:600 12px/1.3 ${FONT};color:${C.faint};white-space:nowrap;">${esc(hint)}</td>` : ""}
  </tr></table>`;
}

function section(title: string, hint: string, inner: string): string {
  return `<tr><td style="padding:26px 32px 0;">
    ${sectionHead(title, hint)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${inner}</table>
  </td></tr>`;
}

function kpiCell(label: string, value: string, accent = false): string {
  return `<td width="25%" valign="top" style="padding:0 4px;">
    <div style="background:${C.kpiBg};border-radius:12px;padding:14px 10px;text-align:center;">
      <div style="font:800 21px/1.15 ${FONT};color:${accent ? C.brand : C.ink};font-variant-numeric:tabular-nums;">${value}</div>
      <div style="font:500 11px/1.3 ${FONT};color:${C.faint};margin-top:5px;">${label}</div>
    </div>
  </td>`;
}

function categoryRows(d: DailyReportData): string {
  return d.categories
    .map(
      (c) => `<tr><td style="padding:11px 0 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font:600 14px/1.4 ${FONT};color:${C.ink};">
          <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c.color};margin-right:8px;"></span>${esc(c.name)}
        </td>
        <td align="right" style="font:500 13px/1.4 ${FONT};color:${C.sub};font-variant-numeric:tabular-nums;white-space:nowrap;">${formatMinutes(c.minutes)} · ${c.pct}%</td>
      </tr></table>
      <div style="height:8px;background:${C.track};border-radius:99px;margin-top:7px;">
        <div style="height:8px;width:${Math.max(4, c.pct)}%;background:${c.color};border-radius:99px;"></div>
      </div>
    </td></tr>`,
    )
    .join("");
}

/** 타임테이블 화면처럼 — 왼쪽 시간축 + 병합 색상 블록(지속 시간 비례 높이). */
function timelineBlocks(d: DailyReportData): string {
  return d.blocks
    .map((b) => {
      const minH = Math.max(46, (b.durationMin / 30) * 24);
      return `<tr>
      <td width="46" valign="top" style="font:600 12px/1.3 ${FONT};color:${C.faint};font-variant-numeric:tabular-nums;padding:0 10px 8px 0;white-space:nowrap;">${b.start}</td>
      <td valign="top" style="padding:0 0 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.slotBg};border-radius:10px;border-left:4px solid ${b.color};">
          <tr><td style="padding:10px 13px;min-height:${minH}px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="font:700 13px/1.4 ${FONT};color:${C.ink};">
                <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${b.color};margin-right:7px;"></span>${esc(b.name)}
              </td>
              <td align="right" style="font:600 12px/1.4 ${FONT};color:${C.sub};font-variant-numeric:tabular-nums;white-space:nowrap;">${b.start}–${b.end} · ${formatMinutes(b.durationMin)}</td>
            </tr></table>
            ${b.memo ? `<div style="font:13px/1.5 ${FONT};color:#4B5563;margin-top:4px;">${esc(b.memo)}</div>` : ""}
          </td></tr>
        </table>
      </td>
    </tr>`;
    })
    .join("");
}

/** 보드 화면처럼 — 상태 컬럼(대기·예정·진행·완료) + 카드. */
function boardColumns(d: DailyReportData): string {
  const col = (c: DailyReportData["board"][number]) => {
    const cards = c.tasks.length
      ? c.tasks
          .map(
            (t) => `<div style="background:${C.cardBg};border:1px solid ${C.cardLine};border-radius:7px;padding:8px 9px;margin-bottom:6px;">
          <div style="font:600 12px/1.4 ${FONT};color:${t.isDone ? C.faint : C.ink};${t.isDone ? "text-decoration:line-through;" : ""}">${esc(t.title)}</div>
          <div style="margin-top:5px;font:700 10px/1.2 ${FONT};color:${t.isDone ? C.good : PRIO_COLOR[t.priority] ?? C.faint};">${t.isDone ? "✓ 완료" : `● ${t.priority}`}</div>
        </div>`,
          )
          .join("")
      : `<div style="font:12px/1.4 ${FONT};color:${C.faint};text-align:center;padding:14px 0;">—</div>`;
    return `<td width="25%" valign="top" style="padding:0 3px;">
      <div style="background:${C.colBg};border-radius:9px 9px 0 0;padding:8px 10px;font:700 12px/1.2 ${FONT};color:${C.sub};">
        ${esc(c.label)} <span style="color:${C.faint};font-weight:600;">${c.tasks.length}</span>
      </div>
      <div style="background:#FBFBFC;border:1px solid ${C.line};border-top:none;border-radius:0 0 9px 9px;padding:7px 6px;">${cards}</div>
    </td>`;
  };
  return `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${d.board
    .map(col)
    .join("")}</tr></table></td></tr>`;
}

function insight(d: DailyReportData): string {
  const lines: string[] = [];
  const top = d.categories[0];
  if (top)
    lines.push(
      `가장 오래 집중한 영역은 <strong>${esc(top.name)}</strong>으로 ${formatMinutes(top.minutes)}을 보냈어요.`,
    );
  if (d.focusPct != null && d.focusPct >= 70)
    lines.push(`긴 집중 블록이 많은 하루였어요 (집중도 ${pctStr(d.focusPct)}).`);
  else if (d.doneToday.length)
    lines.push(`오늘 ${d.doneToday.length}개 태스크를 완료했어요. 잘하고 있어요!`);
  if (!lines.length) return "";
  return `<tr><td style="padding:26px 32px 0;">
    <div style="background:${C.brandSoft};border-radius:12px;padding:15px 17px;font:14px/1.6 ${FONT};color:#4A3F6B;">
      <span style="font-weight:700;">💡 인사이트</span><br/>${lines.join(" ")}
    </div>
  </td></tr>`;
}

export function buildReportHtml(d: DailyReportData): string {
  const hasData = d.totalMinutes > 0;
  const heroTime = hasData ? formatMinutes(d.totalMinutes) : "0분";
  const doneCount = d.doneToday.length;

  const kpis = hasData
    ? `<tr><td style="padding:22px 28px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          ${kpiCell("기록 시간", heroTime, true)}
          ${kpiCell("기록률", d.recordRatePct != null ? pctStr(d.recordRatePct) : "—")}
          ${kpiCell("집중도", d.focusPct != null ? pctStr(d.focusPct) : "—")}
          ${kpiCell("완료 태스크", `${doneCount}건`)}
        </tr></table>
      </td></tr>`
    : "";

  const totalTasks = d.board.reduce((n, c) => n + c.tasks.length, 0);

  const body = hasData
    ? `${kpis}
       ${section("카테고리별 시간", `총 ${formatMinutes(d.totalMinutes)}`, categoryRows(d))}
       ${section("오늘의 타임라인", `${d.loggedSlots}개 슬롯`, timelineBlocks(d))}
       ${totalTasks ? section("태스크 보드", `총 ${totalTasks}개`, boardColumns(d)) : ""}
       ${insight(d)}`
    : `<tr><td style="padding:8px 32px 0;">
        <div style="background:${C.kpiBg};border-radius:12px;padding:22px;text-align:center;font:15px/1.6 ${FONT};color:${C.sub};">
          오늘은 아직 기록된 업무가 없어요.<br/>지금 30분 단위로 첫 기록을 남겨보세요.
        </div>
      </td></tr>`;

  const cta = `<tr><td style="padding:28px 32px 4px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center">
      <a href="${d.appUrl}/dashboard" style="display:inline-block;background:${C.brand};color:#FFFFFF;font:600 15px/1 ${FONT};text-decoration:none;padding:14px 30px;border-radius:99px;">웹에서 자세히 보기 →</a>
    </td></tr></table>
  </td></tr>`;

  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="color-scheme" content="light dark"/>
<meta name="supported-color-schemes" content="light dark"/>
<title>일일 업무 리포트</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;">${esc(preheader(d))}</div>
<div style="display:none;max-height:0;overflow:hidden;">&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};">
<tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:${C.card};border-radius:18px;overflow:hidden;border:1px solid ${C.line};">
    <tr><td style="padding:26px 32px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font:700 15px/1 ${FONT};color:${C.brand};">◷ DayLog</td>
        <td align="right" style="font:500 13px/1 ${FONT};color:${C.faint};">${esc(d.dateLabel)}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:16px 32px 0;">
      <div style="font:600 15px/1.4 ${FONT};color:${C.sub};">${esc(d.displayName || "회원")}님, 오늘 하루를 정리했어요</div>
      <div style="font:800 40px/1.1 ${FONT};color:${C.ink};margin-top:8px;letter-spacing:-.02em;">${heroTime}<span style="font:600 16px/1 ${FONT};color:${C.faint};"> 기록</span></div>
    </td></tr>
    ${body}
    ${cta}
    <tr><td style="padding:20px 32px 28px;">
      <hr style="border:none;border-top:1px solid ${C.line};margin:0 0 14px;"/>
      <div style="font:12px/1.6 ${FONT};color:${C.faint};">
        이 리포트는 DayLog가 회원님의 하루 기록을 정리해 보내드렸어요.<br/>
        발송 설정은 <a href="${d.appUrl}/settings" style="color:${C.sub};text-decoration:underline;">설정 → 메일 리포트</a>에서 변경할 수 있어요.
      </div>
      <div style="font:12px/1.5 ${FONT};color:${C.faint};margin-top:10px;">DayLog · 30분 단위 업무 기록</div>
    </td></tr>
  </table>
  <div style="font:11px/1.5 ${FONT};color:${C.faint};margin-top:14px;">© DayLog</div>
</td></tr>
</table>
</body></html>`;
}
