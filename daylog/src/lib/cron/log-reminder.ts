// F-MAIL-07 미기록 리마인더 — 크론 log-reminder의 작업 로직(라우트에서 분리).
// (06_api/11_cron_jobs.md #2 · 03_requirements/11_mail.md REQ-MAIL-10 · 04_architecture/07_mail_pipeline.md)
//
// 대상 = 수신 마스터와 리마인더 수신이 모두 켜진 사용자(receive_enabled AND reminder_enabled —
//   0010:102~104) 중 **근무시간에 미기록 슬롯이 있는 사람**.
//   근무 슬롯 정의는 work-slots.ts가 calc_efficiency v2 분모에서 그대로 가져온다(재정의 없음).
//   **출근 여부는 판정에 쓰지 않는다** — 근태 도메인 삭제로 미출근일 개념이 없다.
//   daily_report_enabled는 보지 않는다 — 그것은 정기 리포트 축이고 리마인더는 별개 종류다.
// 멱등 = **실행일 REMINDER 이력**이 있는 사용자를 매번 제외한다. 축은 mail_logs.sent_on(date,
//   수신자 시간대 — 0070)이며 판정 대상 일자(date override)가 아니라 now()에서 파생되므로
//   date override로 "하루 한 통" 계약을 우회할 수 없다. 성공·실패 모두 원장에 남으므로
//   중단 후 재실행은 남은 대상만 처리한다.
// in-app 알림은 만들지 않는다 — notifications 도메인이 이번 범위 밖이라 테이블 자체가 없다.

import { formatInTimeZone } from "date-fns-tz";
import { buildReminderHtml, buildReminderSubject } from "@/lib/mail/reminder-template";
import { rangeUtcBounds, utcToLocalSlot } from "@/lib/data/mappers";
import { formatFullDateKo, hmToMinutes } from "@/lib/time";
import type { TimeRange } from "@/lib/types";
import {
  GLOBAL_DAILY_LIMIT,
  countGlobalSentToday,
  sendAndLog,
  tzDayWindow,
  type ServiceClient,
} from "./mailer";
import { workSlotsForDay } from "@/lib/work-slots";
import { toLeaveDayPart } from "@/lib/mail/report-data";

export interface LogReminderResult {
  reminded: number;
  skipped: number;
  failed: number;
  date: string;
  dry?: true;
  quota_exceeded?: true;
  /** dry 실행에서만 채운다 — 대상 판정 결과를 눈으로 대조하기 위한 내역. */
  detail?: {
    user_id: string;
    email: string;
    date: string;
    total_slots: number;
    logged_slots: number;
    missing_slots: number;
    decision: string;
  }[];
}

export async function sendLogReminders(
  service: ServiceClient,
  opts: { dry?: boolean; dateOverride?: string } = {},
): Promise<LogReminderResult> {
  const now = new Date();
  const runDay = tzDayWindow("Asia/Seoul", now);
  const result: LogReminderResult = {
    reminded: 0,
    skipped: 0,
    failed: 0,
    date: opts.dateOverride ?? runDay.date,
  };
  if (opts.dry) {
    result.dry = true;
    result.detail = [];
  }

  const { data: targets, error: tErr } = await service
    .from("mail_settings")
    .select("user_id")
    .eq("receive_enabled", true)
    .eq("reminder_enabled", true);
  if (tErr) throw new Error(`대상 조회 실패: ${tErr.message}`);
  if (!targets || targets.length === 0) return result;

  const userIds = targets.map((t) => t.user_id);

  const [{ data: profiles, error: pErr }, { data: settings }] = await Promise.all([
    service
      .from("profiles")
      .select("id, display_name, email, timezone, work_start, work_end")
      .in("id", userIds),
    service
      .from("notification_settings")
      .select("user_id, exclusions, exclude_weekends")
      .in("user_id", userIds),
  ]);
  if (pErr) throw new Error(`프로필 조회 실패: ${pErr.message}`);

  const settingsByUser = new Map((settings ?? []).map((s) => [s.user_id, s]));

  // 판정 일자는 사용자 시간대마다 다를 수 있으므로 후보 일자를 모아 공휴일·휴가를 한 번에 읽는다.
  const dateByUser = new Map<string, string>();
  for (const p of profiles ?? []) {
    dateByUser.set(
      p.id,
      opts.dateOverride ?? formatInTimeZone(now, p.timezone ?? "Asia/Seoul", "yyyy-MM-dd"),
    );
  }
  const candidateDates = [...new Set(dateByUser.values())].sort();

  const { data: holidayRows } = await service
    .from("holidays")
    .select("holiday_date")
    .in("holiday_date", candidateDates);
  const holidayDates = new Set((holidayRows ?? []).map((h) => h.holiday_date));

  const { data: leaveRows } = await service
    .from("leaves")
    .select("user_id, leave_date, leave_type")
    .in("user_id", userIds)
    .in("leave_date", candidateDates);
  const leaveByKey = new Map(
    (leaveRows ?? []).map((l) => [
      `${l.user_id}|${l.leave_date}`,
      toLeaveDayPart(l.leave_type),
    ]),
  );

  let globalSent = await countGlobalSentToday(service, now);

  const appUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );

  const record = (
    p: { id: string; email: string | null },
    date: string,
    totalSlots: number,
    loggedSlots: number,
    missingSlots: number,
    decision: string,
  ) => {
    result.detail?.push({
      user_id: p.id,
      email: p.email ?? "",
      date,
      total_slots: totalSlots,
      logged_slots: loggedSlots,
      missing_slots: missingSlots,
      decision,
    });
  };

  for (const profile of profiles ?? []) {
    const tz = profile.timezone ?? "Asia/Seoul";
    const date = dateByUser.get(profile.id) as string;
    const ns = settingsByUser.get(profile.id);
    const exclusions = (ns?.exclusions as unknown as TimeRange[]) ?? [];
    const excludeWeekends = ns?.exclude_weekends ?? true;

    // 당일 판정 상한 LEAST(work_end, now()) — 아직 도래하지 않은 슬롯은 미기록이 아니다.
    // 지난 날짜를 판정할 때는 상한이 없다(그 날은 이미 전부 도래했다).
    const nowInTz = formatInTimeZone(now, tz, "yyyy-MM-dd HH:mm");
    const todayInTz = nowInTz.slice(0, 10);
    const elapsedUntilMin =
      date > todayInTz
        ? 0 // 미래 일자 — 도래한 슬롯이 없다
        : date === todayInTz
          ? hmToMinutes(nowInTz.slice(11, 16))
          : null;

    const slots = workSlotsForDay({
      dateStr: date,
      workStart: (profile.work_start ?? "09:00:00").slice(0, 5),
      workEnd: (profile.work_end ?? "18:00:00").slice(0, 5),
      exclusions,
      excludeWeekends,
      isHoliday: holidayDates.has(date),
      leaveDayPart: leaveByKey.get(`${profile.id}|${date}`) ?? null,
      elapsedUntilMin,
    });

    if (slots.length === 0) {
      // 주말·공휴일·종일 휴가·아직 근무 시작 전 — 판정 대상 슬롯 자체가 없다
      result.skipped += 1;
      record(profile, date, 0, 0, 0, "no_eligible_slots");
      continue;
    }

    // 판정 일자 하루의 UTC 경계(사용자 시간대 자정 기준) — 범위 술어로 (user_id, logged_at) 인덱스를 탄다
    const { gte, lt } = rangeUtcBounds(date, date, tz);
    // 리마인더 판정에 필요한 것은 "그 슬롯이 기록되었는가" 하나라 카테고리·메모를 읽지 않는다.
    // 항목 유무만 보면 되므로 work_log_entries는 존재 확인용으로만 조인한다(0050).
    const { data: logs, error: lErr } = await service
      .from("work_logs")
      .select("logged_at, skipped, entries:work_log_entries(id)")
      .eq("user_id", profile.id)
      .gte("logged_at", gte)
      .lt("logged_at", lt);
    if (lErr) {
      result.failed += 1;
      record(profile, date, slots.length, 0, 0, "work_logs_query_failed");
      continue;
    }

    // 기록 슬롯 판정은 분모와 같은 기준이다 — skipped=false AND 항목 1개 이상.
    // 신 스키마에서 "카테고리 없는 슬롯"이 아니라 "항목 없는 슬롯"이 건너뜀의 정의다(0050).
    const loggedHm = new Set(
      (logs ?? [])
        .filter((l) => !l.skipped && (l.entries?.length ?? 0) > 0)
        .map((l) => utcToLocalSlot(l.logged_at, tz).slice(11, 16)),
    );
    const missing = slots.filter((hm) => !loggedHm.has(hm));
    const loggedInWork = slots.length - missing.length;

    if (missing.length === 0) {
      result.skipped += 1;
      record(profile, date, slots.length, loggedInWork, 0, "no_gap");
      continue;
    }

    // 멱등 — **실행일**(수신자 시간대) 기준 REMINDER 이력. 하루 한 통이 상한이자 재개 근거다.
    // 축이 now()에서 파생된 todayInTz라 date override로는 이 게이트를 우회할 수 없다.
    const { count: already, error: cErr } = await service
      .from("mail_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("kind", "REMINDER")
      .eq("sent_on", todayInTz);
    if (cErr) {
      result.failed += 1;
      record(profile, date, slots.length, loggedInWork, missing.length, "mail_logs_query_failed");
      continue;
    }
    if ((already ?? 0) > 0) {
      result.skipped += 1;
      record(profile, date, slots.length, loggedInWork, missing.length, "already_sent_today");
      continue;
    }

    const recipient = profile.email ?? "";
    if (!recipient) {
      result.skipped += 1;
      record(profile, date, slots.length, loggedInWork, missing.length, "no_recipient");
      continue;
    }

    if (globalSent >= GLOBAL_DAILY_LIMIT) {
      result.skipped += 1;
      result.quota_exceeded = true;
      record(profile, date, slots.length, loggedInWork, missing.length, "quota_exceeded");
      continue;
    }

    if (opts.dry) {
      result.reminded += 1;
      globalSent += 1;
      record(profile, date, slots.length, loggedInWork, missing.length, "would_remind");
      continue;
    }

    const data = {
      displayName: profile.display_name ?? "",
      dateLabel: formatFullDateKo(date),
      dateShort: `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`,
      date,
      missingSlots: missing,
      totalSlots: slots.length,
      appUrl,
    };

    const sendResult = await sendAndLog(service, {
      userId: profile.id,
      kind: "REMINDER",
      recipient,
      subject: buildReminderSubject(data),
      html: buildReminderHtml(data),
      sentOn: todayInTz,
    });
    globalSent += 1;
    if (sendResult.ok) result.reminded += 1;
    else result.failed += 1;
  }

  return result;
}
