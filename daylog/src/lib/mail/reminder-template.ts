// 미기록 리마인더 메일 — 제목·HTML 생성(프레젠테이션 전용, 순수 함수).
// 리포트 템플릿과 달리 지표를 싣지 않고 **미기록 슬롯 안내 + CTA 중심으로 경량 구성**한다
// (06_api/10_mail.md — "리마인더 본문은 리포트 템플릿과 달리 미기록 슬롯 안내·CTA 중심". LLM 미호출).
// 이메일 클라이언트 견고성 규약은 report-template과 동일: 테이블 레이아웃·전 인라인 CSS·
// 600px 카드·이미지 없음·프리헤더 숨김.

const C = {
  bg: "#EEF0F4",
  card: "#FFFFFF",
  ink: "#1B1F29",
  sub: "#5B6472",
  faint: "#9AA1AE",
  line: "#ECEEF2",
  brand: "#6750A4",
  brandSoft: "#F3F0FA",
  slotBg: "#F8F9FB",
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

export interface ReminderData {
  displayName: string;
  dateLabel: string; // "2026년 7월 22일 (수)"
  dateShort: string; // "7/22"
  date: string; // "2026-07-22"
  missingSlots: string[]; // ["09:00", "09:30", ...]
  totalSlots: number;
  appUrl: string;
}

export function buildReminderSubject(d: ReminderData): string {
  const name = d.displayName || "회원";
  return `${name}님, ${d.dateShort} 미기록 ${d.missingSlots.length}칸이 남아 있어요`;
}

/** 미기록 슬롯을 연속 구간으로 묶는다(09:00, 09:30, 10:00 → "09:00–10:30"). */
export function mergeSlotRanges(slots: string[]): string[] {
  const toMin = (hm: string) => {
    const [h, m] = hm.split(":").map(Number);
    return h * 60 + m;
  };
  const toHm = (min: number) =>
    `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

  const mins = [...slots].map(toMin).sort((a, b) => a - b);
  const out: string[] = [];
  let start: number | null = null;
  let prev: number | null = null;
  for (const m of mins) {
    if (start == null) {
      start = m;
    } else if (prev != null && m !== prev + 30) {
      out.push(`${toHm(start)}–${toHm(prev + 30)}`);
      start = m;
    }
    prev = m;
  }
  if (start != null && prev != null) out.push(`${toHm(start)}–${toHm(prev + 30)}`);
  return out;
}

export function buildReminderHtml(d: ReminderData): string {
  const name = esc(d.displayName || "회원");
  const missing = d.missingSlots.length;
  const logged = Math.max(0, d.totalSlots - missing);
  const ranges = mergeSlotRanges(d.missingSlots);
  const link = `${d.appUrl}/timetable?date=${d.date}`;

  const chips = ranges
    .map(
      (r) =>
        `<span style="display:inline-block;background:${C.brandSoft};color:${C.brand};font:600 13px/1.4 ${FONT};padding:6px 11px;border-radius:999px;margin:0 6px 6px 0;">${esc(r)}</span>`,
    )
    .join("");

  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>타임테이블 등록 안내</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(d.dateLabel)} 근무시간 중 ${missing}칸이 비어 있어요. 지금 기록을 완성해 보세요.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:28px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:${C.card};border-radius:16px;overflow:hidden;">

    <tr><td style="padding:26px 28px 20px;border-bottom:1px solid ${C.line};">
      <div style="font:700 19px/1.3 ${FONT};color:${C.ink};letter-spacing:-.01em;">타임테이블 등록 안내</div>
      <div style="font:400 14px/1.5 ${FONT};color:${C.sub};margin-top:5px;">${esc(d.dateLabel)}</div>
    </td></tr>

    <tr><td style="padding:24px 28px 6px;">
      <div style="font:400 15px/1.65 ${FONT};color:${C.ink};">
        ${name}님, 오늘 근무시간 중 <strong style="color:${C.brand};">${missing}칸</strong>이 아직 비어 있어요.
      </div>
      <div style="font:400 14px/1.6 ${FONT};color:${C.sub};margin-top:7px;">
        기록 ${logged}칸 / 근무 슬롯 ${d.totalSlots}칸 · 지금 채우면 오늘 기록률이 올라갑니다.
      </div>
    </td></tr>

    <tr><td style="padding:18px 28px 4px;">
      <div style="background:${C.slotBg};border-radius:12px;padding:16px 16px 10px;">
        <div style="font:600 13px/1.4 ${FONT};color:${C.faint};margin-bottom:11px;letter-spacing:.02em;">비어 있는 시간</div>
        ${chips}
      </div>
    </td></tr>

    <tr><td align="center" style="padding:22px 28px 28px;">
      <a href="${esc(link)}" style="display:inline-block;background:${C.brand};color:#FFFFFF;font:600 15px/1 ${FONT};text-decoration:none;padding:14px 30px;border-radius:999px;">타임테이블에서 기록하기</a>
    </td></tr>

    <tr><td style="padding:16px 28px 22px;border-top:1px solid ${C.line};">
      <div style="font:400 12px/1.6 ${FONT};color:${C.faint};">
        이 안내는 근무시간에 미기록 슬롯이 있을 때 하루 한 번 발송됩니다. 설정 &gt; 메일 리포트에서 수신을 끌 수 있습니다.
      </div>
    </td></tr>

  </table>
</td></tr></table>
</body></html>`;
}
