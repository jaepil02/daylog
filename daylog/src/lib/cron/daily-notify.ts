// 크론형 알림 4종(Phase 3-W2 · 2026-08-02) — 매일 아침(0 0 * * * UTC = KST 09시) 발화.
//
// 발화 경로: notifications에 INSERT 정책이 없으므로 **service role 직접 INSERT**다
// (api/admin/reactivate의 ACCOUNT_REACTIVATED 선례 — 같은 컬럼 계약을 쓴다).
//
// 중복 방지: notifications_dedupe_uidx(user_id, dedupe_key WHERE read_at IS NULL)가
// **미읽음 중복을 유니크로 차단**한다 — 같은 날 재실행돼도, 사용자가 안 읽었으면 다시
// 쌓이지 않는다(23505를 건별로 무시하고 계속 진행). 읽은 뒤에는 다음 날 새 알림이 온다.
//
// 대상 0건인 종은 무발송이다 — 내용 없는 다이제스트는 소음이다.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type Service = SupabaseClient<Database>;

export interface DailyNotifyResult {
  dueSoon: number;
  teamDigest: number;
  inviteExpiring: number;
  mailFailed: number;
  dry: boolean;
}

interface NotifyRow {
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  link_path: string;
  task_id?: string | null;
  dedupe_key: string;
}

/** 건별 INSERT — dedupe 유니크 충돌(23505)은 "이미 미읽음으로 떠 있음"이므로 성공으로 센다 */
async function insertMany(
  service: Service,
  rows: NotifyRow[],
  dry: boolean,
): Promise<number> {
  if (dry) return rows.length;
  let inserted = 0;
  for (const row of rows) {
    const { error } = await service.from("notifications").insert(row);
    if (!error) {
      inserted += 1;
    } else if (error.code !== "23505") {
      // dedupe 충돌 외 실패는 로그만 남기고 계속 — 한 건이 전체 실행을 죽이지 않는다
      console.error("[cron/daily-notify] insert failed", row.kind, error);
    }
  }
  return inserted;
}

/** admin 수신자 — profiles.is_admin 전역 축 */
async function adminIds(service: Service): Promise<string[]> {
  const { data, error } = await service
    .from("profiles")
    .select("id")
    .eq("is_admin", true);
  if (error) throw error;
  return (data ?? []).map((r) => r.id);
}

/** ① 마감 임박 — 24시간 내 마감·미완료 태스크의 담당자에게(태스크 딥링크·스누즈 가능 kind) */
async function dueSoonRows(service: Service): Promise<NotifyRow[]> {
  const now = new Date();
  const until = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const { data, error } = await service
    .from("tasks")
    .select("id, title, user_id, due_at")
    .neq("status", "DONE")
    .gt("due_at", now.toISOString())
    .lte("due_at", until.toISOString());
  if (error) throw error;
  return (data ?? []).map((t) => ({
    user_id: t.user_id,
    kind: "TASK_DUE_SOON",
    title: `'${t.title}' 마감이 24시간 안입니다`,
    body: t.due_at
      ? `마감 ${new Date(t.due_at).toLocaleString("ko-KR", {
          timeZone: "Asia/Seoul",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}`
      : null,
    link_path: `/board?task=${t.id}`,
    task_id: t.id,
    dedupe_key: `due-soon:${t.id}`,
  }));
}

/** ② 팀 다이제스트 — 팀별(팀 LEADER) + 전사(admin). 전부 0이면 그 수신 단위는 스킵 */
async function digestRows(
  service: Service,
  admins: string[],
  today: string,
): Promise<NotifyRow[]> {
  const nowIso = new Date().toISOString();
  const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [teamsRes, leadersRes, tasksRes] = await Promise.all([
    service.from("teams").select("id, name"),
    service.from("team_members").select("team_id, user_id").eq("role", "LEADER"),
    service
      .from("tasks")
      .select("team_id, status, due_at, completed_at"),
  ]);
  if (teamsRes.error) throw teamsRes.error;
  if (leadersRes.error) throw leadersRes.error;
  if (tasksRes.error) throw tasksRes.error;

  const summarize = (teamId: string | null) => {
    const rows = (tasksRes.data ?? []).filter(
      (t) => teamId === null || t.team_id === teamId,
    );
    const open = rows.filter((t) => t.status !== "DONE").length;
    const overdue = rows.filter(
      (t) => t.status !== "DONE" && t.due_at !== null && t.due_at < nowIso,
    ).length;
    const doneRecent = rows.filter(
      (t) => t.completed_at !== null && t.completed_at >= dayAgoIso,
    ).length;
    return { open, overdue, doneRecent };
  };

  const out: NotifyRow[] = [];

  for (const team of teamsRes.data ?? []) {
    const s = summarize(team.id);
    if (s.open === 0 && s.overdue === 0 && s.doneRecent === 0) continue;
    const leaders = (leadersRes.data ?? []).filter((l) => l.team_id === team.id);
    for (const l of leaders) {
      out.push({
        user_id: l.user_id,
        kind: "TEAM_DIGEST",
        title: `${team.name} 오늘의 업무 요약`,
        body: `미완료 ${s.open} · 마감 초과 ${s.overdue} · 최근 24시간 완료 ${s.doneRecent}`,
        link_path: "/team",
        dedupe_key: `digest:${today}`,
      });
    }
  }

  const all = summarize(null);
  if (all.open > 0 || all.overdue > 0 || all.doneRecent > 0) {
    for (const adminId of admins) {
      out.push({
        user_id: adminId,
        kind: "TEAM_DIGEST",
        title: "전사 오늘의 업무 요약",
        body: `미완료 ${all.open} · 마감 초과 ${all.overdue} · 최근 24시간 완료 ${all.doneRecent}`,
        link_path: "/team",
        dedupe_key: `digest:${today}`,
      });
    }
  }

  return out;
}

/** ③ 초대 만료 — 미수락 상태로 24시간 경과(초대 링크 만료 경과)한 계정을 admin에게 요약 */
async function inviteExpiringRows(
  service: Service,
  admins: string[],
  today: string,
): Promise<NotifyRow[]> {
  // auth 스키마는 PostgREST로 못 읽는다 — GoTrue admin API로 훑는다(직원 관리 라우트 선례).
  // 조직 규모(수십 명)에서 1쪽이면 충분하며, 초과분은 다음 실행이 다시 본다.
  const { data, error } = await service.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (error) throw error;
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const expired = data.users.filter(
    (u) =>
      u.invited_at != null &&
      u.confirmed_at == null &&
      u.email_confirmed_at == null &&
      u.invited_at < cutoff,
  );
  if (expired.length === 0) return [];
  const names = expired
    .slice(0, 3)
    .map((u) => u.email ?? u.id)
    .join(" · ");
  const more = expired.length > 3 ? ` 외 ${expired.length - 3}명` : "";
  return admins.map((adminId) => ({
    user_id: adminId,
    kind: "INVITE_EXPIRING",
    title: `수락되지 않은 초대 ${expired.length}건`,
    body: `${names}${more} — 초대 링크가 만료됐을 수 있습니다. 재발송을 검토하세요.`,
    link_path: "/admin/users",
    dedupe_key: `invite-exp:${today}`,
  }));
}

/** ④ 메일 발송 실패 — 최근 24시간 실패 건수를 admin에게 요약 */
async function mailFailedRows(
  service: Service,
  admins: string[],
  today: string,
): Promise<NotifyRow[]> {
  const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await service
    .from("mail_logs")
    .select("id", { count: "exact", head: true })
    .eq("success", false)
    .gt("created_at", dayAgoIso);
  if (error) throw error;
  if (!count) return [];
  return admins.map((adminId) => ({
    user_id: adminId,
    kind: "MAIL_SEND_FAILED",
    title: `메일 발송 실패 ${count}건`,
    body: "최근 24시간 동안 발송에 실패한 메일이 있습니다. 발송 이력을 확인하세요.",
    link_path: "/settings",
    dedupe_key: `mail-fail:${today}`,
  }));
}

export async function runDailyNotify(
  service: Service,
  opts: { dry: boolean },
): Promise<DailyNotifyResult> {
  const today = new Date().toISOString().slice(0, 10);
  const admins = await adminIds(service);

  const [dueSoon, digest, invite, mailFail] = await Promise.all([
    dueSoonRows(service),
    digestRows(service, admins, today),
    inviteExpiringRows(service, admins, today),
    mailFailedRows(service, admins, today),
  ]);

  return {
    dueSoon: await insertMany(service, dueSoon, opts.dry),
    teamDigest: await insertMany(service, digest, opts.dry),
    inviteExpiring: await insertMany(service, invite, opts.dry),
    mailFailed: await insertMany(service, mailFail, opts.dry),
    dry: opts.dry,
  };
}
