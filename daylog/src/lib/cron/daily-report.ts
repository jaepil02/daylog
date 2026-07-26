// F-MAIL-04 정기 리포트 발송 — 크론 daily-report의 작업 로직(라우트에서 분리).
// (06_api/11_cron_jobs.md #1 · 03_requirements/11_mail.md REQ-MAIL-06·07)
//
// 대상: mail_settings.receive_enabled = true AND daily_report_enabled = true(0010:102~104).
// 기록 0건인 사용자는 빈 리포트를 보내지 않고 조용히 건너뛴다(F-MAIL-09).
// 멱등: 사용자별 "당일 DAILY_REPORT 이력 없음"을 매 실행마다 다시 계산한다 — 커서·체크포인트를
//   두지 않으므로 maxDuration 초과로 중단돼도 다음 실행이 남은 대상부터 이어서 처리한다.
// 리포트 산출은 온디맨드(/api/mail/send)와 동일한 computeReport·템플릿을 쓴다. 차이는
//   조회 클라이언트뿐이다 — 크론에는 세션이 없어 service role로 읽고 user_id를 명시 필터한다
//   (RLS가 걸어 주던 소유자 스코프를 코드가 직접 진다).

import { buildReportHtml, buildReportSubject } from "@/lib/mail/report-template";
import {
  computeReport,
  toLeaveDayPart,
  type RawTask,
} from "@/lib/mail/report-data";
import type { TimeRange } from "@/lib/types";
import {
  GLOBAL_DAILY_LIMIT,
  countGlobalSentToday,
  sendAndLog,
  tzDayWindow,
  type ServiceClient,
} from "./mailer";

export interface DailyReportResult {
  sent: number;
  skipped: number;
  failed: number;
  date: string;
  quota_exceeded?: true;
}

export async function sendScheduledReports(
  service: ServiceClient,
  opts: { dry?: boolean } = {},
): Promise<DailyReportResult> {
  const now = new Date();
  const runDate = tzDayWindow("Asia/Seoul", now).date;
  const result: DailyReportResult = { sent: 0, skipped: 0, failed: 0, date: runDate };

  const { data: targets, error: tErr } = await service
    .from("mail_settings")
    .select("user_id")
    .eq("receive_enabled", true)
    .eq("daily_report_enabled", true);
  if (tErr) throw new Error(`대상 조회 실패: ${tErr.message}`);
  if (!targets || targets.length === 0) return result;

  const userIds = targets.map((t) => t.user_id);

  const { data: profiles, error: pErr } = await service
    .from("profiles")
    .select("id, display_name, email, timezone, work_start, work_end")
    .in("id", userIds);
  if (pErr) throw new Error(`프로필 조회 실패: ${pErr.message}`);

  const { data: settings } = await service
    .from("notification_settings")
    .select("user_id, exclusions, exclude_weekends")
    .in("user_id", userIds);
  const settingsByUser = new Map((settings ?? []).map((s) => [s.user_id, s]));

  // 기록률 분모 차감용 공휴일·휴가(REQ-MAIL-02 분모 정본). 사용자 시간대가 달라 '오늘'이
  // 갈릴 수 있으므로 후보 일자를 모아 한 번에 읽는다.
  const dateByUser = new Map(
    (profiles ?? []).map((p) => [
      p.id,
      tzDayWindow(p.timezone ?? "Asia/Seoul", now).date,
    ]),
  );
  const candidateDates = [...new Set(dateByUser.values())];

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

  // 상한은 루프 안에서 증분 관리한다 — 발송할 때마다 mail_logs를 다시 세면 대상자 수만큼
  // 왕복이 늘고, 같은 실행 안의 발송이 반영되지 않으면 상한을 넘겨 보낼 수 있다.
  let globalSent = await countGlobalSentToday(service, now);

  const appUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );

  for (const profile of profiles ?? []) {
    const tz = profile.timezone ?? "Asia/Seoul";
    const { date: today, gte, lt } = tzDayWindow(tz, now);

    // 멱등 — 당일(사용자 시간대) DAILY_REPORT 이력이 있으면 이미 처리된 대상이다.
    // sent_on은 date라 등가비교다 — 아래 INSERT가 쓰는 축(수신자 시간대 일자)과 같아야 한다.
    const { count: already, error: cErr } = await service
      .from("mail_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("kind", "DAILY_REPORT")
      .eq("sent_on", today);
    if (cErr) {
      result.failed += 1;
      continue;
    }
    if ((already ?? 0) > 0) {
      result.skipped += 1;
      continue;
    }

    const recipient = profile.email ?? "";
    if (!recipient) {
      result.skipped += 1;
      continue;
    }

    if (globalSent >= GLOBAL_DAILY_LIMIT) {
      // 상한 도달 — 남은 대상은 발송하지 않는다. 다음 실행이 "이력 없는 대상"으로 다시 잡는다.
      result.skipped += 1;
      result.quota_exceeded = true;
      continue;
    }

    const [{ data: logs }, { data: cats }, { data: tasks }] = await Promise.all([
      service
        .from("work_logs")
        // 카테고리·메모는 work_log_entries가 갖는다(0050) — 조인해서 읽는다.
        .select(
          "logged_at, skipped, entries:work_log_entries(category_id, memo, sort_order)",
        )
        .eq("user_id", profile.id)
        .gte("logged_at", gte)
        .lt("logged_at", lt)
        .order("logged_at"),
      // categories는 전사 공용 단일 세트다(user_id 컬럼 없음 — 0030).
      service.from("categories").select("id, name, color"),
      service
        .from("tasks")
        .select("title, status, priority, completed_at")
        .eq("user_id", profile.id),
    ]);

    const report = computeReport({
      displayName: profile.display_name ?? "",
      today,
      tz,
      workStart: (profile.work_start ?? "09:00:00").slice(0, 5),
      workEnd: (profile.work_end ?? "18:00:00").slice(0, 5),
      exclusions: (settingsByUser.get(profile.id)?.exclusions as unknown as TimeRange[]) ?? [],
      excludeWeekends: settingsByUser.get(profile.id)?.exclude_weekends ?? true,
      isHoliday: holidayDates.has(today),
      leaveDayPart: leaveByKey.get(`${profile.id}|${today}`) ?? null,
      logs: logs ?? [],
      cats: cats ?? [],
      tasks: (tasks ?? []) as RawTask[],
      appUrl,
    });

    // F-MAIL-09 — 기록 0건이면 빈 리포트를 보내지 않고 조용히 건너뛴다.
    // 이력을 남기지 않으므로 그날 늦게 기록이 생기면 다음 실행이 다시 대상으로 잡는다.
    if (report.loggedSlots === 0) {
      result.skipped += 1;
      continue;
    }

    if (opts.dry) {
      result.sent += 1;
      globalSent += 1;
      continue;
    }

    const sendResult = await sendAndLog(service, {
      userId: profile.id,
      kind: "DAILY_REPORT",
      recipient,
      subject: buildReportSubject(report),
      html: buildReportHtml(report),
      sentOn: today,
    });
    globalSent += 1; // 시도 기준 계수(성공·실패 모두 원장에 남는다)
    if (sendResult.ok) result.sent += 1;
    else result.failed += 1;
  }

  return result;
}
