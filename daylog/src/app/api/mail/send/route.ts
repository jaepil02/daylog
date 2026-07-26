// F-MAIL-05 — 일일 업무 리포트 즉시 발송(온디맨드).
// 흐름: 인증 → 메일 수신 확인 → 상한(본인 5회/일 + 전 사용자 500건/일)
//       → 오늘 기록·태스크로 리포트 데이터 계산(report-data) → HTML 템플릿(report-template)
//       → 네이버 SMTP 발송 → service role로 mail_logs 기록 → MailLog 반환.
// mail_logs INSERT는 RLS상 service role 전용. SMTP·service role 키는 이 라우트에서만 사용.

import nodemailer from "nodemailer";
import { formatInTimeZone } from "date-fns-tz";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { dbToMailLog, rangeUtcBounds } from "@/lib/data/mappers";
import { buildReportHtml, buildReportSubject } from "@/lib/mail/report-template";
import {
  computeReport,
  toLeaveDayPart,
  type RawTask,
} from "@/lib/mail/report-data";
import {
  GLOBAL_DAILY_LIMIT,
  countGlobalSentToday,
  resolveFrom,
} from "@/lib/cron/mailer";
import { resolveDayWindow } from "@/lib/work-slots";
import type { TimeRange } from "@/lib/types";

export const runtime = "nodejs";

// 수신 토글·개인 온디맨드 상한은 **claim_mail_send RPC**(0530)가 원자로 판정한다 — 앱이 조회와
// 판정을 나누면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다. 상한 수치도 GUC가 갖는다.
// 전역 상한은 축이 다르다: kind 무관 전 경로 합산 · KST 자정 고정 · service role 집계.
// RPC의 합산 분기는 invoker RLS에 걸려 본인 행만 세므로(0530 주석), 진짜 합산은 아래
// countGlobalSentToday(service role)가 보완한다 — 크론과 같은 원장·같은 함수를 공유한다.

function errorJson(code: string, status: number, message: string): Response {
  return Response.json({ code, message }, { status });
}

export async function POST(): Promise<Response> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorJson("auth.unauthenticated", 401, "로그인이 필요합니다.");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone, work_start, work_end")
    .eq("id", user.id)
    .maybeSingle();
  const tz = profile?.timezone ?? "Asia/Seoul";

  const today = formatInTimeZone(new Date(), tz, "yyyy-MM-dd");
  const { gte, lt } = rangeUtcBounds(today, today, tz);

  // 수신 마스터 토글 + 개인 온디맨드 상한을 한 번에 원자 판정한다(0530).
  // 이 함수는 **판정만** 하며 mail_logs INSERT는 아래 service role이 수행한다.
  const { error: claimErr } = await supabase.rpc("claim_mail_send", {
    p_kind: "ON_DEMAND",
  });
  if (claimErr) {
    const msg = claimErr.message ?? "";
    if (msg.includes("mail.disabled")) {
      return errorJson(
        "mail.disabled",
        409,
        "메일 수신이 꺼져 있어 발송할 수 없습니다.",
      );
    }
    if (msg.includes("mail.daily_quota_exceeded")) {
      return errorJson(
        "mail.daily_quota_exceeded",
        429,
        "일일 발송 한도를 초과했습니다.",
      );
    }
    if (msg.includes("auth.unauthenticated")) {
      return errorJson("auth.unauthenticated", 401, "로그인이 필요합니다.");
    }
    return errorJson("common.unknown", 500, "발송 이력을 확인하지 못했습니다.");
  }

  const service = createServiceRoleClient();

  // 전 사용자 오늘 합산 — **kind 무관**(ON_DEMAND + DAILY_REPORT + REMINDER). 상한이 지키는 대상이
  // 공유 네이버 계정 1개라 경로별로 나눠 세면 합계가 상한의 3배가 된다(06_api/10_mail.md).
  // KST 자정 고정 창이며 크론과 같은 원장·같은 함수를 쓴다.
  let globalCount: number;
  try {
    globalCount = await countGlobalSentToday(service);
  } catch {
    return errorJson("common.unknown", 500, "발송 이력을 확인하지 못했습니다.");
  }
  if (globalCount >= GLOBAL_DAILY_LIMIT) {
    return errorJson(
      "mail.daily_quota_exceeded",
      429,
      `전체 일일 발송 한도(${GLOBAL_DAILY_LIMIT}건)를 초과했습니다.`,
    );
  }

  // 리포트 데이터 소스 — holidays·leaves는 기록률 분모 차감용이다(REQ-MAIL-02 분모 정본 준수).
  // holidays는 전원 열람 전역 lookup, leaves는 소유자 select라 둘 다 세션 클라이언트로 읽는다.
  const [
    { data: logs },
    { data: cats },
    { data: tasks },
    { data: ns },
    { data: holiday },
    { data: leave },
    { data: schedule },
  ] = await Promise.all([
    supabase
      .from("work_logs")
      // 카테고리·메모는 work_log_entries가 갖는다(0050) — 조인해서 읽는다.
      .select(
        "logged_at, skipped, entries:work_log_entries(category_id, memo, sort_order)",
      )
      .gte("logged_at", gte)
      .lt("logged_at", lt)
      .order("logged_at"),
    // categories는 전사 공용 단일 세트다(user_id 컬럼 없음 — 0030). 사용자별 필터를 걸지 않는다.
    supabase.from("categories").select("id, name, color"),
    supabase.from("tasks").select("title, status, priority, completed_at"),
    supabase
      .from("notification_settings")
      .select("exclusions, exclude_weekends")
      .eq("user_id", user.id)
      .maybeSingle(),
    // holidays에는 id 컬럼이 없다 — PK가 holiday_date 단독이다(0080).
    supabase
      .from("holidays")
      .select("holiday_date")
      .eq("holiday_date", today)
      .limit(1),
    supabase
      .from("leaves")
      .select("leave_type")
      .eq("user_id", user.id)
      .eq("leave_date", today)
      .maybeSingle(),
    // 효율 분모 v2.1 — 오늘의 근무 window는 daily_work_schedules 우선, 없으면 profiles 폴백.
    // calc_efficiency(0950)·타임테이블 렌더와 같은 규칙(work-slots.resolveDayWindow).
    supabase
      .from("daily_work_schedules")
      .select("start_time, end_time")
      .eq("user_id", user.id)
      .eq("work_date", today)
      .maybeSingle(),
  ]);

  const scheduleByDate = new Map<string, { startTime: string; endTime: string }>();
  if (schedule) {
    scheduleByDate.set(today, {
      startTime: schedule.start_time.slice(0, 5),
      endTime: schedule.end_time.slice(0, 5),
    });
  }
  const window = resolveDayWindow(
    today,
    scheduleByDate,
    (profile?.work_start ?? "09:00:00").slice(0, 5),
    (profile?.work_end ?? "18:00:00").slice(0, 5),
  );

  const appUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );

  const report = computeReport({
    displayName: profile?.display_name ?? "",
    today,
    tz,
    workStart: window.workStart,
    workEnd: window.workEnd,
    exclusions: (ns?.exclusions as unknown as TimeRange[]) ?? [],
    excludeWeekends: ns?.exclude_weekends ?? true,
    isHoliday: (holiday?.length ?? 0) > 0,
    leaveDayPart: toLeaveDayPart(leave?.leave_type),
    logs: logs ?? [],
    cats: cats ?? [],
    tasks: (tasks ?? []) as RawTask[],
    appUrl,
  });

  // F-MAIL-09 — 기록 0건이면 빈 리포트를 보내지 않는다(요청형은 사유를 반환해 화면이 안내한다).
  // claim_mail_send는 **판정만** 하고 원장에 쓰지 않으므로(0530) 여기서 끊어도 상한은 소모되지 않는다.
  if (report.loggedSlots === 0) {
    return errorJson(
      "mail.empty_period",
      409,
      "오늘 기록된 업무가 없어 발송할 리포트가 없습니다.",
    );
  }

  const recipient = user.email ?? "";
  const subject = buildReportSubject(report);
  const html = buildReportHtml(report);

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.NAVER_SMTP_HOST,
      port: Number(process.env.NAVER_SMTP_PORT ?? "465"),
      secure: true,
      auth: { user: process.env.NAVER_SMTP_USER, pass: process.env.NAVER_SMTP_PASS },
    });
    await transporter.sendMail({ from: resolveFrom(), to: recipient, subject, html });
  } catch (sendErr) {
    // mail_logs는 제목을 저장하지 않고 상태 enum도 두지 않는다 — kind + sent_on으로 식별하고
    // 성공·실패는 success boolean이다(0070). sent_on은 **사용자 시간대 기준 발송 일자**다.
    await service.from("mail_logs").insert({
      user_id: user.id,
      kind: "ON_DEMAND",
      recipient,
      success: false,
      sent_on: today,
      error_message:
        sendErr instanceof Error ? sendErr.message.slice(0, 500) : "메일 발송 실패",
    });
    return errorJson(
      "mail.send_failed",
      502,
      "메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  const { data: inserted, error: insErr } = await service
    .from("mail_logs")
    .insert({
      user_id: user.id,
      kind: "ON_DEMAND",
      recipient,
      success: true,
      sent_on: today,
    })
    .select()
    .single();
  if (insErr || !inserted) {
    return errorJson("common.unknown", 500, "메일은 발송되었으나 이력 기록에 실패했습니다.");
  }

  return Response.json(dbToMailLog(inserted));
}
