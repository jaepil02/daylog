// 크론 발송 공용 — SMTP 전송·발신자 규칙·전 사용자 발송량 상한 원장(KST 자정 고정 창).
// 온디맨드 라우트(/api/mail/send)와 **같은 계약**을 공유한다: 수신자 본인 고정 · await 발송 ·
// mail_logs append-only 기록 · 공유 네이버 계정 1개를 지키는 합산 상한.
// (04_architecture/07_mail_pipeline.md · 06_api/10_mail.md — 발송량 상한)

import nodemailer from "nodemailer";
import { formatInTimeZone } from "date-fns-tz";
import { rangeUtcBounds } from "@/lib/data/mappers";
import type { createServiceRoleClient } from "@/lib/supabase/service";

export type ServiceClient = ReturnType<typeof createServiceRoleClient>;

/**
 * 전 사용자·전 경로 합산 1일 상한. 정기(DAILY_REPORT)·수동(ON_DEMAND)·리마인더(REMINDER)를
 * **kind 무관 합산**한다 — 상한이 지키는 대상이 공유 네이버 계정 1개라서 경로별로 나눠 세면
 * 합계가 상한의 3배가 된다(06_api/10_mail.md 발송량 상한).
 */
export const GLOBAL_DAILY_LIMIT = 500;

/**
 * 전역 상한의 하루 경계는 **KST 자정 고정**이다. 일자 경계 전역 규약(사용자 시간대)의 유일한
 * 예외 — 합산 대상이 전 사용자라 기준 시간대를 한 사용자에게서 가져올 수 없고, 크론에는
 * 세션 사용자가 없다(REQ-MAIL-04 · 09_glossary/05_units_and_time.md).
 */
export const MAIL_QUOTA_TZ = "Asia/Seoul";

/** 발신자 문자열 — 네이버는 발신 이메일이 인증 계정과 일치해야 한다(554 방지). */
export function resolveFrom(): string {
  const smtpUser = process.env.NAVER_SMTP_USER ?? "";
  const raw = (process.env.MAIL_FROM ?? "").trim();
  return raw.includes("@") ? raw : raw ? `${raw} <${smtpUser}>` : smtpUser;
}

/** 지정 시간대 기준 '오늘'(YYYY-MM-DD)과 그 하루의 UTC 경계. */
export function tzDayWindow(
  tz: string,
  at: Date = new Date(),
): { date: string; gte: string; lt: string } {
  const date = formatInTimeZone(at, tz, "yyyy-MM-dd");
  return { date, ...rangeUtcBounds(date, date, tz) };
}

/**
 * 전 사용자 합산 발송 건수(KST 일자, kind 무관). 소유자 스코프 RLS로는 셀 수 없어
 * 집계 전용 service role로 건수만 읽는다(타 사용자 행을 반환하지 않는다).
 * 계수 기준은 **발송 시도**(success 무관)다 — 실패·재시도까지 세야 계정 잠김을 보수적으로 막는다.
 *
 * 판정 축이 timestamptz 범위가 아니라 **date 등가비교**다: mail_logs는 상한·크론 멱등이 일자
 * 단위라 sent_on(date)을 두었고, timestamptz에 시간대 함수를 씌우면 인덱스를 못 탄다(0070).
 */
export async function countGlobalSentToday(
  service: ServiceClient,
  at: Date = new Date(),
): Promise<number> {
  const { date } = tzDayWindow(MAIL_QUOTA_TZ, at);
  const { count, error } = await service
    .from("mail_logs")
    .select("id", { count: "exact", head: true })
    .eq("sent_on", date);
  if (error) throw new Error(`mail_logs 합산 조회 실패: ${error.message}`);
  return count ?? 0;
}

let transporter: nodemailer.Transporter | null = null;

/** 전송기는 크론 1회 실행 안에서 재사용한다(대상자 수만큼 SMTP 핸드셰이크를 새로 열지 않는다). */
function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.NAVER_SMTP_HOST,
      port: Number(process.env.NAVER_SMTP_PORT ?? "465"),
      secure: true,
      auth: { user: process.env.NAVER_SMTP_USER, pass: process.env.NAVER_SMTP_PASS },
    });
  }
  return transporter;
}

/**
 * 발송 + mail_logs 기록을 한 단위로 묶는다. 성공·실패 **모두** 기록해야 멱등이 성립한다
 * (07_mail_pipeline.md — 실패로 기록된 대상은 "시도했다"로 간주돼 재실행에서 다시 시도되지 않는다).
 * 발송은 반드시 await한다 — 서버리스 함수가 응답 후 종료되면 백그라운드 전송이 조용히 유실된다.
 */
export async function sendAndLog(
  service: ServiceClient,
  params: {
    userId: string;
    /** 정기 리포트는 DAILY_REPORT다 — 구 SCHEDULED는 mail_kind enum에 없다(0002). */
    kind: "DAILY_REPORT" | "REMINDER";
    recipient: string;
    subject: string;
    html: string;
    /** 발송 일자 — **수신자 시간대 기준**(0070). 크론 멱등 판정이 읽는 축과 같아야 한다. */
    sentOn: string;
  },
): Promise<{ ok: boolean; error?: string }> {
  const { userId, kind, recipient, subject, html, sentOn } = params;
  try {
    await getTransporter().sendMail({ from: resolveFrom(), to: recipient, subject, html });
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 500) : "메일 발송 실패";
    // 제목은 저장하지 않는다(kind + sent_on으로 식별) · 상태 enum 대신 success boolean이다(0070).
    await service.from("mail_logs").insert({
      user_id: userId,
      kind,
      recipient,
      success: false,
      sent_on: sentOn,
      error_message: message,
    });
    return { ok: false, error: message };
  }

  const { error } = await service
    .from("mail_logs")
    .insert({ user_id: userId, kind, recipient, success: true, sent_on: sentOn });
  if (error) return { ok: false, error: `이력 기록 실패: ${error.message}` };
  return { ok: true };
}
