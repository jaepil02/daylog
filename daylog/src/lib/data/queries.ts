"use client";

// 조회 훅 — TanStack Query + Supabase 직접 select(RLS 신뢰).
// 훅은 `T | null` 계약을 지킨다(null = 로딩). 변이 후 invalidateAll()로 갱신된다(@/lib/query/provider).
//
// 신 스키마 정합 요점:
//  - work_logs는 슬롯(work_logs) + 항목(work_log_entries) 2단이라 **항상 항목을 임베드**해 읽는다.
//  - categories는 전사 공용 단일 세트다(user_id 컬럼 없음) — 사용자 필터를 걸지 않는다.
//  - 효율 본인 경로는 calc_efficiency(p_from, p_to) 2인자 래퍼이고, 팀원 대상 조회는
//    member_summary(p_user_id, …) jsonb 경로다. 대상 지정 인자를 가진 효율 함수는 없다.

import {
  keepPreviousData,
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { addDays, inRange, todayStr } from "@/lib/time";
import type {
  AiSummary,
  AppNotification,
  Category,
  ChecklistItem,
  CategoryMinutes,
  EfficiencyGrade,
  EfficiencySummary,
  Leave,
  MailLog,
  MailSettings,
  NotificationGroup,
  NotificationSettings,
  NotificationTab,
  DocumentVersion,
  Milestone,
  Profile,
  Project,
  ProjectDocument,
  ProjectMember,
  Task,
  TaskIssue,
  TaskMinutes,
  TaskPromotionStep,
  TaskStatus,
  Team,
  TeamMember,
  TeamMemberRow,
  TimesheetSnapshot,
  UserRole,
  WorkLog,
} from "@/lib/types";
import { LEAVE_TYPE_WEIGHT, NOTIFICATION_GROUP_KINDS } from "@/lib/types";
import {
  dbToAiSummary,
  dbToCategory,
  dbToChecklistItem,
  dbToLeave,
  dbToMailLog,
  dbToMailSettings,
  dbToNotification,
  dbToNotificationSettings,
  dbToDocumentVersion,
  dbToMilestone,
  dbToProfile,
  dbToProject,
  dbToProjectDocument,
  dbToProjectMember,
  dbToTask,
  dbToTaskIssue,
  dbToTeam,
  dbToTeamMember,
  dbToWorkLog,
  parseTimesheetSnapshot,
  rangeUtcBounds,
  rpcToCategoryMinutes,
  rpcToEfficiencySummary,
  rpcToTaskMinutes,
  snapshotToEfficiencySummary,
  taskStatusFromDb,
  utcToLocalSlot,
} from "./mappers";
import type { WorkLogRow } from "./mappers";
import type { Database } from "@/lib/supabase/types";
import { qk } from "./keys";

// 정본 20 — DB claim_ai_usage 기본값(GUC app.ai_daily_limit 우선). 실측 2026-07-26.
const AI_DAILY_LIMIT = 20;
const MAIL_DAILY_QUOTA = 5;

/**
 * work_logs 조회의 공통 select — 슬롯 컬럼 + 항목 임베드.
 * 항목을 빼먹으면 카테고리·메모·태스크가 통째로 null이 되므로 조회부마다 다시 적지 않는다.
 */
const WORK_LOG_SELECT =
  "*, work_log_entries(id, category_id, memo, task_id, sort_order)";

function sb() {
  return getSupabaseBrowserClient();
}

/** 호환 스텁 — 조회 반응성은 쿼리 훅이 담당하므로 상수 반환(소비처 점진 제거). */
export function useDbVersion(): number {
  return 0;
}

export function useProfile(): Profile | null {
  const query = useQuery({
    queryKey: qk.profile,
    queryFn: async () => {
      const {
        data: { user },
      } = await sb().auth.getUser();
      if (!user) return null;
      const { data, error } = await sb()
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return dbToProfile(data, user.email ?? "");
    },
  });
  return query.data ?? null;
}

// categories는 **전사 공용 단일 세트**다(0030 — user_id 컬럼을 두지 않는다).
// 사용자별 분류를 두면 팀장 드릴다운과 팀 간 분포 비교가 무의미해지기 때문이며,
// 그래서 본인 화면과 팀 열람이 같은 행을 읽는다.
export function useCategories(): Category[] | null {
  const all = useAllCategories();
  return useMemo(() => all?.filter((c) => !c.archivedAt) ?? null, [all]);
}

export function useAllCategories(): Category[] | null {
  const query = useQuery({
    queryKey: qk.categories,
    queryFn: async () => {
      const { data, error } = await sb()
        .from("categories")
        .select("*")
        .order("sort_order");
      if (error) throw error;
      return data.map(dbToCategory);
    },
  });
  return query.data ?? null;
}

/**
 * 팀 열람용 카테고리(보관 포함).
 * 전사 공용 세트로 바뀌어 대상자별 차이가 없으므로 useAllCategories와 같은 행을 돌려준다 —
 * 호출부 시그니처를 유지하기 위해 남긴 얇은 별칭이다.
 */
export function useMemberCategories(
  _targetId: string | null,
): Category[] | null {
  return useAllCategories();
}

/** 특정 일자 기록(사용자 시간대 벽시계 기준 loggedAt 오름차순) */
export function useDayLogs(date: string): WorkLog[] | null {
  const profile = useProfile();
  const tz = profile?.timezone;
  const uid = profile?.id;
  const query = useQuery({
    queryKey: qk.dayLogs(date),
    enabled: Boolean(tz && uid),
    queryFn: async () => {
      const { gte, lt } = rangeUtcBounds(date, date, tz!);
      const { data, error } = await sb()
        .from("work_logs")
        .select(WORK_LOG_SELECT)
        .eq("user_id", uid!)
        .gte("logged_at", gte)
        .lt("logged_at", lt)
        .order("logged_at");
      if (error) throw error;
      return (data as WorkLogRow[])
        .map((r) => dbToWorkLog(r, tz!))
        .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    },
  });
  return query.data ?? null;
}

/** 기간 범위 기록 [from, to] 양끝 포함 */
export function useRangeLogs(from: string, to: string): WorkLog[] | null {
  const profile = useProfile();
  const tz = profile?.timezone;
  const uid = profile?.id;
  const query = useQuery({
    queryKey: qk.rangeLogs(from, to),
    enabled: Boolean(tz && uid),
    queryFn: async () => {
      const { gte, lt } = rangeUtcBounds(from, to, tz!);
      const { data, error } = await sb()
        .from("work_logs")
        .select(WORK_LOG_SELECT)
        .eq("user_id", uid!)
        .gte("logged_at", gte)
        .lt("logged_at", lt)
        .order("logged_at");
      if (error) throw error;
      return (data as WorkLogRow[])
        .map((r) => dbToWorkLog(r, tz!))
        .filter((l) => inRange(l.loggedAt.slice(0, 10), from, to))
        .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    },
  });
  return query.data ?? null;
}

export function useTasks(): Task[] | null {
  const query = useQuery({
    queryKey: qk.tasks,
    queryFn: async () => {
      const { data, error } = await sb().from("tasks").select("*");
      if (error) throw error;
      return data.map(dbToTask);
    },
  });
  if (!query.data) return null;
  return [...query.data].sort(
    (a, b) =>
      a.status.localeCompare(b.status) ||
      a.sortKey - b.sortKey ||
      a.id.localeCompare(b.id),
  );
}

export function useTask(id: string): Task | null | undefined {
  const query = useQuery({
    queryKey: qk.task(id),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("tasks")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data ? dbToTask(data) : null;
    },
  });
  return query.data; // undefined=로딩, null=없음, Task=존재
}

// ── 프로젝트 (D-30 실행 축) ──────────────────────────────────────────────────
// 이 3개 훅만 `T | null` 계약이 아니라 UseQueryResult를 그대로 반환한다 — 프로젝트 화면은
// 5상태(로딩·빈·오류·권한없음·정상)를 구분 렌더해야 해서(품질 기준), null 하나로 로딩과
// 오류를 뭉개면 "재시도" 표면을 만들 수 없다. 기존 훅 계약을 소급 변경하지 않기 위해
// 신규 도메인에만 새 계약을 적용한다.

/**
 * 내 활성 투입 프로젝트(D6 · 0780) — 공수 직접 지정 셀렉트의 후보 축.
 * useProjects(가시 전체 — 팀장은 팀원 참여분까지 보인다)와 다르다: 직접 지정의 서버
 * 검증이 my_project_ids(본인 활성 투입)이므로 후보도 그 집합과 일치해야 한다.
 * uid 확정 전에는 질의를 보류한다(useNotificationSettings 선례).
 */
export function useMyProjects(): UseQueryResult<Project[]> {
  const profile = useProfile();
  const uid = profile?.id ?? "";
  return useQuery({
    queryKey: qk.myProjects(uid),
    enabled: uid.length > 0,
    queryFn: async () => {
      const { data: rows, error } = await sb()
        .from("project_members")
        .select("project_id")
        .eq("user_id", uid)
        .is("left_at", null);
      if (error) throw error;
      const ids = rows.map((r) => r.project_id);
      if (ids.length === 0) return [];
      const { data: projects, error: pErr } = await sb()
        .from("projects")
        .select("*")
        .in("id", ids)
        .is("archived_at", null)
        .order("code", { ascending: false });
      if (pErr) throw pErr;
      return projects.map(dbToProject);
    },
  });
}

/**
 * 프로젝트 공수 집계(가동률 축 · 0780) — project_workload RPC(definer · 수치만).
 * 반환은 인원별 투입 분 Map이다. 이름 해석은 소비처가 이미 든 멤버 목록으로 한다(왕복 불증).
 */
export function useProjectWorkload(
  projectId: string,
): UseQueryResult<Map<string, number>> {
  return useQuery({
    queryKey: qk.projectWorkload(projectId),
    queryFn: async () => {
      const { data, error } = await sb().rpc("project_workload", {
        p_project_id: projectId,
      });
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.user_id, r.minutes]));
    },
  });
}

export function useProjects(): UseQueryResult<Project[]> {
  return useQuery({
    queryKey: qk.projects,
    queryFn: async () => {
      const { data, error } = await sb()
        .from("projects")
        .select("*")
        .is("archived_at", null)
        .order("code", { ascending: false });
      if (error) throw error;
      return data.map(dbToProject);
    },
  });
}

export function useProject(id: string): UseQueryResult<Project | null> {
  return useQuery({
    queryKey: qk.project(id),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("projects")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data ? dbToProject(data) : null;
    },
  });
}

export function useProjectMembers(
  projectId: string,
): UseQueryResult<ProjectMember[]> {
  return useQuery({
    queryKey: qk.projectMembers(projectId),
    queryFn: async () => {
      // project_members.user_id는 auth.users 참조라 PostgREST 임베드가 없다 —
      // profiles를 별도 조회해 클라이언트에서 합친다(displayNames 선례).
      const { data: rows, error } = await sb()
        .from("project_members")
        .select("*")
        .eq("project_id", projectId)
        .order("joined_at");
      if (error) throw error;
      const ids = [...new Set(rows.map((r) => r.user_id))];
      if (ids.length === 0) return [];
      // 과투입 합계는 definer RPC(0731)로 받는다 — 비admin PM은 RLS상 타 프로젝트
      // 행이 안 보여 클라이언트 합산이 부분값이 되고, 부분값 경고는 오판을 만든다.
      const [profilesRes, totalsRes] = await Promise.all([
        sb().from("profiles").select("id, display_name, email").in("id", ids),
        sb().rpc("user_allocation_totals", { p_user_ids: ids }),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (totalsRes.error) throw totalsRes.error;
      const byId = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
      const totals = new Map(
        (totalsRes.data ?? []).map((t) => [t.user_id, t.total_pct]),
      );
      return rows.map((r) =>
        dbToProjectMember(r, byId.get(r.user_id), totals.get(r.user_id) ?? 0),
      );
    },
  });
}

export function useProjectDocuments(
  projectId: string,
): UseQueryResult<ProjectDocument[]> {
  return useQuery({
    queryKey: qk.projectDocuments(projectId),
    queryFn: async () => {
      // 정본 버전은 FK 임베드로 함께 받는다(N+1 금지). owner는 auth.users 참조라
      // 임베드가 없어 profiles를 별도 조회해 합친다(useProjectMembers 선례).
      const { data: rows, error } = await sb()
        .from("documents")
        .select("*, current_version:document_versions!documents_current_version_fk(version_no, status)")
        .eq("project_id", projectId)
        .is("archived_at", null)
        .order("doc_no");
      if (error) throw error;
      const ids = [...new Set(rows.map((r) => r.owner_id).filter((v): v is string => v !== null))];
      const { data: profiles, error: pErr } = ids.length
        ? await sb().from("profiles").select("id, display_name").in("id", ids)
        : { data: [], error: null };
      if (pErr) throw pErr;
      const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
      return rows.map((r) =>
        dbToProjectDocument(r, r.owner_id ? byId.get(r.owner_id) : undefined),
      );
    },
  });
}

export function useDocumentVersions(
  documentId: string,
): UseQueryResult<DocumentVersion[]> {
  return useQuery({
    queryKey: qk.documentVersions(documentId),
    queryFn: async () => {
      const { data: rows, error } = await sb()
        .from("document_versions")
        .select("*")
        .eq("document_id", documentId)
        .order("major", { ascending: false })
        .order("minor", { ascending: false });
      if (error) throw error;
      const ids = [
        ...new Set(
          rows
            .flatMap((r) => [r.uploader_id, r.reviewer_id])
            .filter((v): v is string => v !== null),
        ),
      ];
      const { data: profiles, error: pErr } = ids.length
        ? await sb().from("profiles").select("id, display_name").in("id", ids)
        : { data: [], error: null };
      if (pErr) throw pErr;
      const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
      return rows.map((r) =>
        dbToDocumentVersion(
          r,
          r.uploader_id ? byId.get(r.uploader_id) : undefined,
          r.reviewer_id ? byId.get(r.reviewer_id) : undefined,
        ),
      );
    },
  });
}

export function useMilestones(projectId: string): UseQueryResult<Milestone[]> {
  return useQuery({
    queryKey: qk.milestones(projectId),
    // 태스크 다이얼로그가 프로젝트 미선택 상태에서 ""로 부른다(훅 규칙상 조건부 호출 불가)
    // — uuid 컬럼에 빈 문자열 필터는 400을 내므로 질의를 보류한다.
    enabled: projectId.length > 0,
    queryFn: async () => {
      // 진척은 연결 태스크에서 파생한다 — 마일스톤 수가 작으므로(프로젝트당 수 개)
      // tasks를 한 번 더 읽어 클라이언트 집계한다(마일스톤별 질의 반복 = N+1 금지).
      const [msRes, taskRes] = await Promise.all([
        sb()
          .from("project_milestones")
          .select("*")
          .eq("project_id", projectId)
          .order("sort_order")
          .order("due_date", { ascending: true, nullsFirst: false }),
        sb()
          .from("tasks")
          .select("milestone_id, status")
          .eq("project_id", projectId)
          .not("milestone_id", "is", null),
      ]);
      if (msRes.error) throw msRes.error;
      if (taskRes.error) throw taskRes.error;
      const counts = new Map<string, { total: number; done: number }>();
      for (const t of taskRes.data) {
        if (!t.milestone_id) continue;
        const c = counts.get(t.milestone_id) ?? { total: 0, done: 0 };
        c.total += 1;
        if (t.status === "DONE") c.done += 1;
        counts.set(t.milestone_id, c);
      }
      return msRes.data.map((r) => {
        const c = counts.get(r.id) ?? { total: 0, done: 0 };
        return dbToMilestone(r, c.total, c.done);
      });
    },
  });
}

/**
 * 산출물 체크리스트(0790) — 연결 문서(정본 상태 포함)를 임베드해 done을 파생한다.
 * 문서 임베드는 FK 자동 해석(단일 FK)이고, 그 안의 정본은 이름 지정 임베드다(순환 FK).
 */
export function useChecklist(projectId: string): UseQueryResult<ChecklistItem[]> {
  return useQuery({
    queryKey: qk.checklist(projectId),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("project_checklist_items")
        .select(
          "*, document:documents(doc_no, requires_approval, current_version:document_versions!documents_current_version_fk(status))",
        )
        .eq("project_id", projectId)
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      // 중첩 이름 지정 임베드는 타입 추론이 unknown으로 떨어진다 — 매퍼 인자 형태로 확정한다
      return (data as Parameters<typeof dbToChecklistItem>[0][]).map(
        dbToChecklistItem,
      );
    },
  });
}

export function useAiSummaries(): AiSummary[] | null {
  const query = useQuery({
    queryKey: qk.aiSummaries,
    queryFn: async () => {
      const { data, error } = await sb()
        .from("ai_summaries")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map(dbToAiSummary);
    },
  });
  return query.data ?? null;
}

export function useNotificationSettings(): NotificationSettings | null {
  // 본인 uid로 좁힌다 — notification_settings는 리더 읽기 확장 테이블이라 리더·admin 세션에서
  // RLS가 팀원 행까지 돌려준다. 필터 없이 .maybeSingle()을 부르면 여러 행이 와 PGRST116으로
  // 실패하고, 이를 소비하는 화면이 영구 로딩에 갇힌다. uid 확정 전에는 질의를 보류한다.
  const profile = useProfile();
  const uid = profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.notificationSettings,
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("notification_settings")
        .select("*")
        .eq("user_id", uid!)
        .maybeSingle();
      if (error) throw error;
      return data ? dbToNotificationSettings(data) : null;
    },
  });
  return query.data ?? null;
}

export function useMailSettings(): MailSettings | null {
  const profile = useProfile();
  const uid = profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.mailSettings,
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("mail_settings")
        .select("*")
        .eq("user_id", uid!)
        .maybeSingle();
      if (error) throw error;
      return data ? dbToMailSettings(data) : null;
    },
  });
  return query.data ?? null;
}

export function useMailLogs(): MailLog[] | null {
  const query = useQuery({
    queryKey: qk.mailLogs,
    queryFn: async () => {
      // sent_on은 date라 같은 날 여러 건의 순서를 가르지 못한다 — created_at을 2차 키로 둔다
      const { data, error } = await sb()
        .from("mail_logs")
        .select("*")
        .order("sent_on", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map(dbToMailLog);
    },
  });
  return query.data ?? null;
}

// ── 효율·통계(RPC) ─────────────────────────────────────────────────────────

/**
 * 팀원 상세 집계(member_summary) 원문 조회.
 *
 * 효율 대상자 경로와 타임시트 preview가 **같은 키·같은 함수**를 공유한다. member_summary는
 * VOLATILE이고 호출 1건당 team_access_logs 1행을 남기므로, 경로마다 따로 부르면 같은 열람이
 * 감사 로그에 두 번 찍힌다. 본인 대상 호출은 감사를 남기지 않는다(RPC 초입 분기).
 */
export async function fetchMemberSummary(
  userId: string,
  from: string,
  to: string,
): Promise<TimesheetSnapshot> {
  const { data, error } = await sb().rpc("member_summary", {
    p_user_id: userId,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return parseTimesheetSnapshot(data, { from, to });
}

/** 팀원 상세 집계 — 효율 6축·일자별 기록률·카테고리/태스크 분포. null=로딩 */
export function useMemberSummary(
  userId: string | null | undefined,
  from: string,
  to: string,
): TimesheetSnapshot | null {
  const query = useQuery({
    queryKey: qk.memberSummary(userId ?? "", from, to),
    enabled: Boolean(userId) && from <= to,
    queryFn: () => fetchMemberSummary(userId!, from, to),
  });
  return query.data ?? null;
}

/**
 * 효율 지표 — userId 생략 시 본인.
 *
 * 경로가 둘이다:
 *   · 본인  → calc_efficiency(p_from, p_to). **대상 지정 인자가 없는 2인자 래퍼**이며
 *             대상은 auth.uid()로 고정된다(0430 — 권한이 넓어져도 대상을 고를 수 없는 것이 안전 근거).
 *   · 팀원  → member_summary(p_user_id, …) jsonb. totals에 6축+score+grade가 실린다.
 *
 * 일자별 행의 성분이 두 경로에서 다르다 — 팀원 경로의 days[]는 기록률 축만 채워진다
 * (snapshotToEfficiencySummary 주석 참조). 프로필 확정 전에는 양쪽 다 보류한다:
 * 본인 uid를 모르면 "본인인지 팀원인지"를 판정할 수 없어 잘못된 경로로 새어 나간다.
 */
export function useEfficiency(
  from: string,
  to: string,
  userId?: string,
): EfficiencySummary | null {
  const profile = useProfile();
  const selfId = profile?.id ?? null;
  const targetId = userId ?? selfId;
  const isSelf = Boolean(selfId) && (!userId || userId === selfId);

  const selfQuery = useQuery({
    queryKey: qk.efficiency(from, to, targetId),
    enabled: isSelf,
    queryFn: async () => {
      const { data, error } = await sb().rpc("calc_efficiency", {
        p_from: from,
        p_to: to,
      });
      if (error) throw error;
      return rpcToEfficiencySummary((data ?? []) as never);
    },
  });

  const memberQuery = useQuery({
    queryKey: qk.memberSummary(targetId ?? "", from, to),
    enabled: Boolean(selfId) && Boolean(userId) && !isSelf,
    queryFn: () => fetchMemberSummary(userId!, from, to),
    select: snapshotToEfficiencySummary,
  });

  return (isSelf ? selfQuery.data : memberQuery.data) ?? null;
}

export function useCategoryMinutes(
  from: string,
  to: string,
): CategoryMinutes[] | null {
  const query = useQuery({
    queryKey: qk.categoryMinutes(from, to),
    queryFn: async () => {
      const { data, error } = await sb().rpc("stats_category_minutes", {
        p_from: from,
        p_to: to,
      });
      if (error) throw error;
      return rpcToCategoryMinutes((data ?? []) as never);
    },
  });
  return query.data ?? null;
}

/** 태스크 투입 시간 — RPC 결과에 태스크 status 병합 */
export function useTaskMinutes(
  from?: string,
  to?: string,
  taskId?: string,
): TaskMinutes[] | null {
  const tasks = useTasks();
  const query = useQuery({
    queryKey: qk.taskMinutes(taskId, from, to),
    enabled: tasks !== null,
    queryFn: async () => {
      const args: { p_task_id?: string; p_from?: string; p_to?: string } = {};
      if (taskId) args.p_task_id = taskId;
      if (from) args.p_from = from;
      if (to) args.p_to = to;
      const { data, error } = await sb().rpc("stats_task_minutes", args);
      if (error) throw error;
      const byId = new Map<string, { status: TaskStatus }>();
      (tasks ?? []).forEach((t) => byId.set(t.id, { status: t.status }));
      return rpcToTaskMinutes((data ?? []) as never, byId);
    },
  });
  return query.data ?? null;
}

// ── 파생 소량 조회 ─────────────────────────────────────────────────────────

/**
 * 최근 메모 — 메모는 work_log_entries에 있고 시각은 work_logs에 있다.
 * PostgREST의 임베드 정렬은 부모 행 순서를 바꾸지 못하므로, **부모(슬롯)를 최신순으로 읽고**
 * 항목 메모를 그 순서대로 편다.
 */
export function useRecentMemos(limit = 8): string[] | null {
  const profile = useProfile();
  const uid = profile?.id;
  const query = useQuery({
    queryKey: qk.recentMemos,
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("work_logs")
        .select("logged_at, work_log_entries(memo, sort_order)")
        .eq("user_id", uid!)
        .eq("skipped", false)
        .order("logged_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      const seen = new Set<string>();
      const result: string[] = [];
      for (const row of data ?? []) {
        const entries = [...(row.work_log_entries ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order,
        );
        for (const e of entries) {
          const memo = e.memo;
          if (!memo || seen.has(memo)) continue;
          seen.add(memo);
          result.push(memo);
        }
      }
      return result;
    },
  });
  if (!query.data) return null;
  return query.data.slice(0, limit);
}

export function useAiUsageToday(): { used: number; limit: number } | null {
  const profile = useProfile();
  const tz = profile?.timezone;
  const query = useQuery({
    queryKey: qk.aiUsageToday,
    enabled: Boolean(tz),
    queryFn: async () => {
      const today = formatInTimeZone(new Date(), tz!, "yyyy-MM-dd");
      const { count, error } = await sb()
        .from("ai_usage_logs")
        .select("id", { count: "exact", head: true })
        .eq("used_on", today);
      if (error) throw error;
      return { used: count ?? 0, limit: AI_DAILY_LIMIT };
    },
  });
  return query.data ?? null;
}

export function useMailQuota(): { used: number; limit: number } | null {
  const profile = useProfile();
  const tz = profile?.timezone;
  const query = useQuery({
    queryKey: qk.mailQuota,
    enabled: Boolean(tz),
    queryFn: async () => {
      // mail_logs.sent_on은 **사용자 시간대 기준 date**다(claim_mail_send가 그렇게 채운다).
      // 그래서 UTC 경계 환산 없이 오늘 일자와 등치 비교하는 것이 정본과 같은 축이다.
      const today = formatInTimeZone(new Date(), tz!, "yyyy-MM-dd");
      const { count, error } = await sb()
        .from("mail_logs")
        .select("id", { count: "exact", head: true })
        .eq("kind", "ON_DEMAND")
        .eq("sent_on", today);
      if (error) throw error;
      return { used: count ?? 0, limit: MAIL_DAILY_QUOTA };
    },
  });
  return query.data ?? null;
}

// ── 알림 ─────────────────────────────────────────────────────────────────
//
// 정본: .omc/handoffs/notifications_contract.md §3. tab·group·페이지는 서버측에서 좁힌다
// (클라 필터가 아니다 — 배지 카운트와 목록이 다른 판정을 쓰면 "1을 눌렀는데 목록이 빈다" 류
// 사고가 난다는 게 이 코드베이스의 반복된 교훈이다: useTeamMembers 축1 주석 참조).

export interface NotificationPage {
  rows: AppNotification[];
  total: number;
}

/** offset/limit 경계 — PostgREST `.range(from, to)`는 양끝 포함이라 -1 (team-metrics.ts rangeBounds와 동일 관례) */
function notificationRangeBounds(page: number, perPage: number): [number, number] {
  const from = page * perPage;
  return [from, from + perPage - 1];
}

/** PGRST103(요청 offset이 총건수를 초과) — team-metrics.ts isRangeNotSatisfiable과 동일 판정 */
function isRangeNotSatisfiable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST103";
}

/**
 * 알림 목록 — 서버측 필터·range(F-NTF `/notifications` 화면). null=로딩.
 *
 * tab 판정식:
 *   unread  = read_at IS NULL AND (snooze_until IS NULL OR snooze_until <= now())
 *   snoozed = snooze_until > now()            ← 2026-08-07 F-NTF-06 개정
 *   all     = 전체(탭 필터 없음)
 *
 * **스누즈됨에서 read_at IS NULL을 뺀 이유**: 읽은 알림도 스누즈할 수 있게 되면서
 * (types.ts SNOOZABLE_KINDS 삭제 주석) 그 조건을 남기면 방금 미뤄 둔 알림이 어느 탭에도
 * 보이지 않는다 — 미룬 것을 되찾을 표면이 사라진다. **미읽음 탭과 벨 배지의 판정식은
 * 그대로다**(미읽음 ∧ 비스누즈). 두 탭이 겹치지 않는 성질도 유지된다 — 미읽음은
 * 비스누즈만, 스누즈됨은 스누즈만 담기 때문이다.
 * group이 있으면 kind in NOTIFICATION_GROUP_KINDS[group]로 좁힌다. 정렬 created_at desc(+id 동률 tie-break).
 *
 * **PGRST103 방어**: 목록이 줄어 현재 page가 범위를 벗어나면 PostgREST가 200 빈 배열이 아니라
 * 416을 준다(team-metrics.ts에서 실측). 그 경우 총건수만 재조회해 소비처가 다음 렌더에서
 * 스스로 마지막 쪽으로 접히게 한다 — 정상 경로는 여전히 왕복 1회다.
 */
export function useNotifications(
  tab: NotificationTab,
  group: NotificationGroup | null,
  page: number,
  perPage: number,
): NotificationPage | null {
  const profile = useProfile();
  const uid = profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.notifications(tab, group, page, perPage),
    enabled: Boolean(uid),
    // 쪽을 넘길 때 목록이 비워지며 깜빡이지 않게 이전 쪽을 유지한다.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<NotificationPage> => {
      const [from, to] = notificationRangeBounds(page, perPage);
      const nowIso = new Date().toISOString();
      // 쪽 질의와 총건수 재조회(PGRST103 복구)가 같은 필터를 쓰도록 한 곳에서 만든다.
      const build = (head: boolean) => {
        let q = sb()
          .from("notifications")
          .select("*", { count: "exact", head })
          .eq("user_id", uid!);
        if (tab === "unread") {
          q = q
            .is("read_at", null)
            .or(`snooze_until.is.null,snooze_until.lte.${nowIso}`);
        } else if (tab === "snoozed") {
          q = q.gt("snooze_until", nowIso);
        }
        if (group) q = q.in("kind", NOTIFICATION_GROUP_KINDS[group]);
        return q;
      };
      const { data, error, count } = await build(false)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (error) {
        if (!isRangeNotSatisfiable(error)) throw error;
        const { count: total, error: countError } = await build(true);
        if (countError) throw countError;
        return { rows: [], total: total ?? 0 };
      }
      return { rows: (data ?? []).map(dbToNotification), total: count ?? 0 };
    },
  });
  return query.data ?? null;
}

/**
 * 벨·네비 배지 미읽음 수 — head:true count exact. null=로딩.
 * 판정식은 useNotifications(tab="unread")와 동일 축이다(배지·목록 불일치 방지).
 */
export function useUnreadNotificationCount(): number | null {
  const profile = useProfile();
  const uid = profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.notificationUnreadCount,
    enabled: Boolean(uid),
    queryFn: async () => {
      const nowIso = new Date().toISOString();
      const { count, error } = await sb()
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid!)
        .is("read_at", null)
        .or(`snooze_until.is.null,snooze_until.lte.${nowIso}`);
      if (error) throw error;
      return count ?? 0;
    },
  });
  return query.data ?? null;
}

// ── 팀·권한 ────────────────────────────────────────────────────────────────
//
// 파생 열 집계는 **PostgREST GROUP BY 집계**로 얻는다(`?select=user_id,logged_at.max()` 형태 —
// pgrst.db_aggregates_enabled 활성 전제). 집계가 꺼져 있으면 PGRST123으로 즉시 실패하므로
// 조용한 오작동은 없다. 팀원마다 호출하는 N+1은 어느 경로로도 만들지 않는다.
// 예외는 미완료 태스크 축이다 — 미완료 수와 마감 초과 수를 **한 번의 왕복에서 함께** 내야 하므로
// 집계 대신 (user_id, due_at) 행을 읽어 클라이언트에서 두 수를 함께 센다. 행 수는 "이 팀의
// 미완료 태스크" 규모라 집계와 차이가 미미하다.
//
// team_members ↔ profiles 사이에는 FK가 없다(user_id → auth.users). PostgREST 임베드가
// 성립하지 않으므로 profiles는 별도 조회로 붙이되 같은 병렬 파동에 실어 지연을 늘리지 않는다.

/** 멤버 테이블 기간 의존 열(휴가 일수)의 기본 기간 — 오늘 포함 최근 30일 */
export const TEAM_PERIOD_DAYS = 30;

/** 프로필을 못 읽었을 때의 시간대 폴백 — 일자 환산(최근 기록일·마감 초과)이 같은 값을 쓴다 */
const FALLBACK_TIMEZONE = "Asia/Seoul";

/** 기간 선택 컨트롤은 드릴다운 소유다 — 멤버 테이블은 기본 기간을 쓴다 */
export function defaultTeamPeriod(): { from: string; to: string } {
  const to = todayStr();
  return { from: addDays(to, -(TEAM_PERIOD_DAYS - 1)), to };
}

export interface MyTeamEntry {
  team: Team;
  /** 그 팀에서의 내 역할 */
  role: UserRole;
  joinedAt: string;
}

/**
 * 내 소속 팀·역할. 네비게이션 '관리' 섹션 노출 기준이 된다
 * — 팀(TEAM-MAIN)은 role ∈ {LEADER, ADMIN}, 타임시트는 ADMIN 단독.
 *
 * team_members_select 정책은 "내 팀의 **모든** 행"을 돌려주므로 본인 행만 남기려면
 * user_id 필터가 필요하다 — RLS만 믿고 생략하면 팀원 전원이 섞인다.
 */
export function useMyTeams(): MyTeamEntry[] | null {
  const profile = useProfile();
  const uid = profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.myTeams,
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("team_members")
        .select("team_id, user_id, role, joined_at, teams(*)")
        .eq("user_id", uid!)
        .order("joined_at");
      if (error) throw error;
      return (data ?? []).flatMap<MyTeamEntry>((row) =>
        row.teams
          ? [
              {
                team: dbToTeam(row.teams),
                role: row.role,
                joinedAt: row.joined_at,
              },
            ]
          : [],
      );
    },
  });
  return query.data ?? null;
}

/** 내 역할이 리더 이상인 팀(할당·드릴다운 대상) */
export function useLedTeams(): MyTeamEntry[] | null {
  const teams = useMyTeams();
  if (!teams) return null;
  return teams.filter((t) => t.role === "LEADER" || t.role === "ADMIN");
}

/**
 * 전역 admin 권한 판정 — **`is_admin OR is_sys_admin`** (2026-08-06 · db_migration/0860).
 *
 * sys_admin은 admin의 **상위 집합**이다: admin이 할 수 있는 모든 것(팀·프로젝트·카테고리·
 * 회사 정책·타임시트·직원 관리)을 sys_admin도 할 수 있고, 반대로 sys_admin만 할 수 있는 것은
 * 버그리포트 해결 처리와 admin 계정 관리 둘뿐이다. 그 두 가지는 이 훅이 아니라
 * `useIsSysAdmin()`(lib/data/bug-reports.ts)이 판정한다.
 *
 * DB의 `private.is_admin()`이 같은 식(`is_admin or is_sys_admin`)이므로 화면과 RLS의 판정이
 * 일치한다 — 여기만 좁게 두면 sys_admin에게 데이터는 열려 있는데 UI가 잠기는 어긋남이 생긴다.
 * DB user_role에는 ADMIN 값이 없어 팀 역할로는 admin을 알 수 없다. null=로딩.
 * 이 값은 화면 분기의 근거이며 신뢰 경계가 아니다 — 최종 강제는 RLS·proxy 가드다.
 */
export function useIsAdmin(): boolean | null {
  const query = useQuery({
    queryKey: qk.isAdmin,
    queryFn: async () => {
      const {
        data: { user },
      } = await sb().auth.getUser();
      if (!user) return false;
      const { data, error } = await sb()
        .from("profiles")
        .select("is_admin, is_sys_admin")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data?.is_admin) || Boolean(data?.is_sys_admin);
    },
  });
  return query.data ?? null;
}

/**
 * team_overview 반환의 실제 nullability.
 * 생성 타입은 score·grade를 non-null로 선언하지만, score는 표본 부족(기록 슬롯 < 4)
 * 시 NULL이고 grade는 score가 NULL이면 함께 NULL이다
 * (0430 scored CTE · 0420 eff CTE). 좁은 쪽을 그대로 믿으면 화면이 null을 0으로 오독한다.
 */
type TeamOverviewRpcRow = Omit<
  Database["public"]["Functions"]["team_overview"]["Returns"][number],
  "score" | "grade"
> & {
  score: number | null;
  grade: EfficiencyGrade | null;
};

/**
 * team_overview RPC 1행.
 *
 * **두 축이 섞여 있다**(0620): 효율 축(loggedSlots·totalSlots·logRate·score·grade)은 호출 시
 * 넘긴 기간을 따르고, 상태 축(openTaskCount·overdueTaskCount·openIssueCount·onLeaveToday)은
 * 기간과 무관하게 **항상 현재 기준**이다 — 상태를 기간에 묶으면 "지난달 기준 오늘 휴가" 같은
 * 값이 나온다.
 */
export interface TeamOverviewRow {
  userId: string;
  displayName: string;
  loggedSlots: number;
  totalSlots: number;
  logRate: number;
  score: number | null;
  grade: EfficiencyGrade | null;
  openTaskCount: number;
  /**
   * **팀 무관 총합**이다 — RPC에 팀 필터가 없다(`t.user_id = m.uid and t.status <> 'DONE'
   * and t.due_at < now()`). 그래서 팀 관리 표는 이 값을 쓰지 않고 축1(선택 팀 한정)에서
   * 다시 센다(useTeamMembers 주석). RPC 반환의 충실한 매핑으로만 남겨 둔다.
   */
  overdueTaskCount: number;
  openIssueCount: number;
  onLeaveToday: boolean;
}

/**
 * 팀 구성원 개요(team_overview).
 *
 * **기간은 선택이다**(0620) — from·to를 주면 효율 축이 그 기간으로 집계되고, 생략하면 함수가
 * 대상자 시간대 기준 당월 1일~오늘을 쓴다. 효율 화면은 기간 피커 값을 넘기고, 팀 관리 표는
 * 기간 피커가 없는 것이 설계 전제라 생략한다. 둘 중 하나만 주면 RPC가 거부한다.
 *
 * VOLATILE 함수이고 호출마다 구성원 수만큼 감사 행을 남기므로 **기간까지 캐시 키에 넣어**
 * 같은 (팀, 기간) 조회가 한 번으로 합쳐지게 한다.
 */
export function useTeamOverview(
  teamId: string | null | undefined,
  from?: string,
  to?: string,
): TeamOverviewRow[] | null {
  // 한쪽만 있는 상태는 RPC가 거부하므로 조회 자체를 만들지 않는다(입력 중 깜빡임 방지).
  const hasPeriod = Boolean(from) && Boolean(to);
  const periodValid = !hasPeriod || from! <= to!;
  const query = useQuery({
    queryKey: qk.teamOverview(teamId ?? "", hasPeriod ? from : undefined, hasPeriod ? to : undefined),
    enabled: Boolean(teamId) && periodValid,
    queryFn: async (): Promise<TeamOverviewRow[]> => {
      const { data, error } = await sb().rpc("team_overview", {
        p_team_id: teamId!,
        ...(hasPeriod ? { p_from: from!, p_to: to! } : {}),
      });
      if (error) throw error;
      return ((data ?? []) as TeamOverviewRpcRow[]).map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        loggedSlots: Number(r.logged_slots ?? 0),
        totalSlots: Number(r.total_slots ?? 0),
        logRate: Number(r.log_rate ?? 0),
        score: r.score === null ? null : Number(r.score),
        grade: r.grade,
        openTaskCount: Number(r.open_task_count ?? 0),
        overdueTaskCount: Number(r.overdue_task_count ?? 0),
        openIssueCount: Number(r.open_issue_count ?? 0),
        onLeaveToday: Boolean(r.on_leave_today),
      }));
    },
  });
  return query.data ?? null;
}

/** 기간 무관 축 — qk.teamMembers(teamId)에 캐시되는 부분 */
interface TeamMemberBase {
  member: TeamMember;
  displayName: string;
  email: string;
  workStart: string;
  workEnd: string;
  lastLoggedOn: string | null;
  openIssueCount: number;
  openTaskCount: number;
  /** 선택 팀 한정 · 마감 시각이 이미 지난(due_at < now()) 미완료 태스크 수 */
  overdueTaskCount: number;
  /** 프로필 IANA 타임존(없으면 "Asia/Seoul") — 최근 기록일 일자 환산의 근거 */
  timezone: string;
}

/**
 * 팀원 목록 + 관리 테이블(F-TEAM-02·09).
 *
 * **캐시 축을 셋으로 나눈다.**
 *   · 기간 무관(프로필·역할·최근 기록일·이슈·미완료 태스크·마감 초과)
 *       → qk.teamMembers(teamId) · 조회 4종 1파동(프로필 행 · 최근 기록일 집계 · 이슈 집계 · 태스크 행)
 *   · 현재 스냅샷(점수·등급·오늘 휴가)  → qk.teamOverview(teamId) · RPC 1회
 *   · 기간 의존(기간 내 휴가 일수)      → qk.teamLeaveDays(from, to, ids)
 * 점수·등급이 기간 축이 아닌 이유는 team_overview에 기간 인자가 없기 때문이다 — 기간 피커를
 * 움직여도 이 열은 바뀌지 않으며, 기간별 값은 드릴다운에서 본다.
 *
 * **마감 초과는 축2(RPC)가 아니라 축1에서 낸다.** team_overview.overdue_task_count에는 팀
 * 필터가 없어(`t.user_id = m.uid and t.status <> 'DONE' and t.due_at < now()`) 여러 팀에
 * 속한 팀원의 타 팀 태스크까지 세고, 그러면 같은 행에서 "미완료 2건인데 마감 초과 1건"이
 * 나오거나 그 수치를 눌러 연 팝업이 비는 모순이 생긴다(실측 2026-07-28). 축1은 이 팀 태스크만
 * 읽으므로 4종 지표가 모두 "선택 팀 한정"으로 일치한다.
 *
 * 왕복은 팀원 수와 무관한 고정 횟수다(조회 4종 1파동 + RPC 1 + 휴가 집계 1).
 */
export function useTeamMembers(
  teamId: string | null | undefined,
  from?: string,
  to?: string,
): TeamMemberRow[] | null {
  const range = from && to ? { from, to } : defaultTeamPeriod();

  // ── 축 1: 기간 무관 ───────────────────────────────────────────────────────
  const baseQuery = useQuery({
    queryKey: qk.teamMembers(teamId ?? ""),
    enabled: Boolean(teamId),
    queryFn: async (): Promise<TeamMemberBase[]> => {
      const { data: memberRows, error } = await sb()
        .from("team_members")
        .select("team_id, user_id, role, joined_at")
        .eq("team_id", teamId!);
      if (error) throw error;
      const members = (memberRows ?? []).map(dbToTeamMember);
      if (members.length === 0) return [];
      const ids = members.map((m) => m.userId);

      const [profileRes, logRes, issueRes, taskRes] = await Promise.all([
        sb()
          .from("profiles")
          .select("id, display_name, email, work_start, work_end, timezone")
          .in("id", ids),
        // 최근 기록일 — GROUP BY user_id + max(logged_at)
        sb()
          .from("work_logs")
          .select("user_id, last_logged:logged_at.max()")
          .in("user_id", ids),
        // 미해결 이슈 수 — GROUP BY user_id + count.
        // 복합 FK 임베드로 이 팀의 태스크만 센다(타 팀 이슈 혼입 방지). team_id는 등치
        // 필터로 고정돼 있어 그룹 키에 함께 들어가도 실질 그룹은 user_id 단일이다.
        // tasks로 가는 FK가 둘(task_fk·promoted_task_fk)이라 관계를 명시하지 않으면
        // PostgREST가 300으로 거부한다 — 담당 태스크 축(task_issues_task_fk)을 지정한다.
        sb()
          .from("task_issues")
          .select("user_id, open_count:id.count(), tasks!task_issues_task_fk!inner(team_id)")
          .in("user_id", ids)
          .eq("status", "OPEN")
          .eq("tasks.team_id", teamId!),
        // 미완료 태스크 — 이 팀 소속 · status != DONE. **집계가 아니라 행 조회다.**
        // 마감 초과 기준일이 팀원 시간대마다 달라 DB 집계 하나로 두 카운트를 낼 수 없다
        // (담당자별 today가 필요). 같은 파동의 profiles에서 tz를 얻어 클라이언트에서 센다.
        sb()
          .from("tasks")
          .select("user_id, due_at")
          .in("user_id", ids)
          .eq("team_id", teamId!)
          .neq("status", "DONE"),
      ]);
      for (const res of [profileRes, logRes, issueRes, taskRes]) {
        if (res.error) throw res.error;
      }

      const profileById = new Map((profileRes.data ?? []).map((p) => [p.id, p]));
      const lastLogUtcById = new Map<string, string>();
      for (const row of logRes.data ?? []) {
        // supabase-js는 집계 반환을 일괄 number로 추론하지만 max(timestamptz)는 ISO 문자열이다.
        // 타입 추론의 한계라 경계에서 한 번만 좁힌다(런타임 값은 PostgREST가 보장).
        const lastLogged = row.last_logged as unknown as string | null;
        if (lastLogged) lastLogUtcById.set(row.user_id, lastLogged);
      }
      const issueCountById = new Map(
        (issueRes.data ?? []).map((r) => [r.user_id, r.open_count]),
      );

      // 프로필이 없으면 팀 표준시(FALLBACK_TIMEZONE)로 흡수한다 — 기존 lastLoggedOn 환산과 같은 폴백.
      const tzById = new Map(
        members.map((m) => [
          m.userId,
          profileById.get(m.userId)?.timezone ?? FALLBACK_TIMEZONE,
        ]),
      );
      // 마감 초과 판정 = **마감 시각 경과**(due_at < now())로 전면 통일됐다(0630).
      // 담당자 시간대 기준 '오늘'을 유도할 필요가 없다 — 시각 비교는 시간대와 무관하고,
      // team_overview·팝업 목록이 모두 같은 술어를 쓴다.
      // (tzById는 최근 기록일 환산 축으로만 남는다.)
      const nowMs = Date.now();
      // 미완료 태스크 행 → 담당자별 (미완료 수, 마감 초과 수). due_at이 null이면 초과가 아니다.
      const taskCountById = new Map<string, { open: number; overdue: number }>();
      for (const row of taskRes.data ?? []) {
        const acc = taskCountById.get(row.user_id) ?? { open: 0, overdue: 0 };
        acc.open += 1;
        if (row.due_at !== null && new Date(row.due_at).getTime() < nowMs) {
          acc.overdue += 1;
        }
        taskCountById.set(row.user_id, acc);
      }

      return members.map<TeamMemberBase>((m) => {
        const p = profileById.get(m.userId);
        const lastUtc = lastLogUtcById.get(m.userId);
        const tz = tzById.get(m.userId) ?? FALLBACK_TIMEZONE;
        const taskCount = taskCountById.get(m.userId);
        return {
          member: m,
          displayName: p?.display_name ?? "(알 수 없음)",
          email: p?.email ?? "",
          workStart: p?.work_start?.slice(0, 5) ?? "09:00",
          workEnd: p?.work_end?.slice(0, 5) ?? "18:00",
          // 기록 소유자 본인의 시간대로 환산한다 — 일자 경계가 갈리면 "최근 기록일"이 어긋난다
          lastLoggedOn: lastUtc ? utcToLocalSlot(lastUtc, tz).slice(0, 10) : null,
          openIssueCount: issueCountById.get(m.userId) ?? 0,
          openTaskCount: taskCount?.open ?? 0,
          overdueTaskCount: taskCount?.overdue ?? 0,
          timezone: tz,
        };
      });
    },
  });

  // 정렬해야 캐시 키가 안정된다
  const ids = useMemo(
    () => (baseQuery.data ?? []).map((b) => b.member.userId).sort(),
    [baseQuery.data],
  );

  // ── 축 2: 현재 스냅샷(점수·등급·연체·오늘 휴가) ───────────────────────────
  const overview = useTeamOverview(teamId);

  // ── 축 3: 기간 의존(기간 내 휴가 일수) ────────────────────────────────────
  const leaveQuery = useQuery({
    queryKey: qk.teamLeaveDays(range.from, range.to, ids),
    enabled: ids.length > 0,
    queryFn: async (): Promise<Record<string, number>> => {
      // GROUP BY (user_id, leave_type) + count. 반차 0.5 가중이 필요해 leave_type을
      // 그룹 키에 남기고(사용자당 최대 3행) 가중합만 클라에서 한다.
      const { data, error } = await sb()
        .from("leaves")
        .select("user_id, leave_type, day_count:id.count()")
        .in("user_id", ids)
        .gte("leave_date", range.from)
        .lte("leave_date", range.to);
      if (error) throw error;
      const byUser: Record<string, number> = {};
      for (const r of data ?? []) {
        byUser[r.user_id] =
          (byUser[r.user_id] ?? 0) + r.day_count * LEAVE_TYPE_WEIGHT[r.leave_type];
      }
      return byUser;
    },
  });

  const base = baseQuery.data;
  const leaveDaysById = leaveQuery.data;
  return useMemo(() => {
    if (!base) return null;
    if (base.length === 0) return [];
    // 파생 축이 아직이면 점수·휴가일이 0으로 깜빡이지 않도록 로딩을 유지한다
    if (!overview || !leaveDaysById) return null;
    const overviewById = new Map(overview.map((o) => [o.userId, o]));
    return base
      .map<TeamMemberRow>((b) => {
        const o = overviewById.get(b.member.userId);
        return {
          ...b.member,
          displayName: b.displayName,
          email: b.email,
          workStart: b.workStart,
          workEnd: b.workEnd,
          lastLoggedOn: b.lastLoggedOn,
          openIssueCount: b.openIssueCount,
          openTaskCount: b.openTaskCount,
          timezone: b.timezone,
          score: o?.score ?? null,
          grade: o?.grade ?? null,
          // **축2(RPC)의 overdueTaskCount를 쓰지 않는다.** team_overview에는 팀 필터가 없어
          // 타 팀 태스크까지 세므로 같은 행의 미완료·미해결 이슈(선택 팀 한정)와 기준이 어긋난다.
          // 축1 값은 이 팀 태스크만 센 값이다. TeamOverviewRow.overdueTaskCount는 RPC 반환의
          // 충실한 매핑으로 남겨 둔다(다른 소비처가 팀 무관 총합을 필요로 할 수 있다).
          overdueTaskCount: b.overdueTaskCount,
          onLeaveToday: o?.onLeaveToday ?? false,
          leaveDays: leaveDaysById[b.member.userId] ?? 0,
        };
      })
      .sort(
        (x, y) =>
          x.role.localeCompare(y.role) ||
          x.displayName.localeCompare(y.displayName),
      );
  }, [base, overview, leaveDaysById]);
}

export interface UnassignedUser {
  id: string;
  displayName: string;
  email: string;
}

/**
 * 어느 팀에도 속하지 않은 사용자 목록(F-TEAM-13) — 배정 다이얼로그 셀렉트의 원천.
 *
 * profiles select 정책에 OR is_admin()이 있어 ADMIN에게만 미배정 사용자가 보인다
 * (비ADMIN은 본인·같은 팀 행만 → 결과 0행이며 권한 오류가 아니다).
 *
 * profiles ↔ team_members 사이에 FK가 없어 PostgREST NOT EXISTS 조인이 성립하지 않으므로
 * 두 목록의 차집합으로 좁힌다. **알려진 한계**: team_members_select가 ADMIN의 소속 팀으로
 * 제한되므로, ADMIN이 속하지 않은 팀의 구성원은 미배정으로 보인다 — 배정을 시도하면
 * 복합 PK 23505로 common.conflict/409가 나며 잘못된 배정이 성립하지는 않는다.
 */
export function useUnassignedUsers(enabled = true): UnassignedUser[] | null {
  const query = useQuery({
    queryKey: qk.unassignedUsers,
    enabled,
    queryFn: async (): Promise<UnassignedUser[]> => {
      const [profileRes, memberRes] = await Promise.all([
        sb()
          .from("profiles")
          .select("id, display_name, email")
          .order("display_name"),
        sb().from("team_members").select("user_id"),
      ]);
      if (profileRes.error) throw profileRes.error;
      if (memberRes.error) throw memberRes.error;
      const assigned = new Set((memberRes.data ?? []).map((r) => r.user_id));
      return (profileRes.data ?? [])
        .filter((p) => !assigned.has(p.id))
        .map((p) => ({
          id: p.id,
          displayName: p.display_name,
          email: p.email ?? "",
        }));
    },
  });
  return query.data ?? null;
}

/**
 * 이슈 조회(F-TEAM-07·08).
 *  - taskId 지정: TASK-DETAIL 이슈 스레드(전 상태, 최신순)
 *  - taskId 생략·null: **팀 집계 모드** — 가시 범위의 OPEN 이슈 전량(카드 ⚠ n 뱃지·팀 관리 배지)
 *
 * RLS select = 보고자 본인 OR 해당 task가 요청자의 리딩 팀이라 범위는 DB가 좁힌다.
 */
export function useTaskIssues(taskId?: string | null): TaskIssue[] | null {
  const query = useQuery({
    queryKey: qk.taskIssues(taskId),
    queryFn: async () => {
      let q = sb()
        .from("task_issues")
        .select("*")
        .order("created_at", { ascending: false });
      q = taskId ? q.eq("task_id", taskId) : q.eq("status", "OPEN");
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map(dbToTaskIssue);
    },
  });
  return query.data ?? null;
}

/**
 * 이슈 승격 계보 — "이 태스크가 맨 처음 어느 태스크에서 시작됐는지"(0660).
 *
 * 재귀 역추적이라 PostgREST 임베드로는 표현할 수 없어 RPC를 쓴다(임베드는 고정 깊이).
 * RPC가 security invoker라 **보이는 태스크·이슈만** 사슬에 들어온다 — 권한 밖 구간은
 * 조용히 빠지므로 화면은 "보이는 범위의 계보"를 그린다.
 *
 * 승격 이력이 없으면 자기 자신 한 단계만 온다. 호출부는 length > 1로 계보 유무를 판정한다.
 */
export function useTaskPromotionChain(
  taskId?: string | null,
): TaskPromotionStep[] | null {
  const query = useQuery({
    queryKey: qk.taskPromotionChain(taskId),
    // 태스크 상세를 열 때만 필요한 조회다 — id가 없으면 아예 왕복하지 않는다
    enabled: !!taskId,
    queryFn: async () => {
      const { data, error } = await sb().rpc("task_promotion_chain", {
        p_task_id: taskId!,
      });
      if (error) throw error;
      return (data ?? []).map(
        (r): TaskPromotionStep => ({
          depth: r.depth,
          taskId: r.task_id,
          taskTitle: r.task_title,
          // 도메인은 PLANNED, DB는 TODO다 — 매퍼를 거치지 않으면 라벨이 비어 보인다(mappers.ts §매핑 규칙)
          taskStatus: taskStatusFromDb(r.task_status),
          spawnedIssueId: r.spawned_issue_id,
          spawnedIssueContent: r.spawned_issue_content,
          spawnedIssueCreatedAt: r.spawned_issue_created_at,
        }),
      );
    },
  });
  return query.data ?? null;
}

// ── 팀원 드릴다운 (F-TEAM-10·11) ────────────────────────────────────────────

export interface TeamDrilldown {
  /**
   * 기록 탭 — 기간 내 집계(member_summary). **원본 슬롯 목록이 아니다.**
   * by_day(일자별 기록률·항목 수) · by_category(분포) · by_task(태스크별 실투입)로 구성된다.
   */
  summary: TimesheetSnapshot;
  /** 휴가 탭 — 기간 내 leaves(일자 오름차순) */
  leaves: Leave[];
}

/**
 * 팀원 드릴다운 — 멤버 행 클릭 시점에만 발생하는 팀원 단건 조회다.
 *
 * **원본 기록을 직접 읽지 않는다(신 스키마의 구조적 제약).** work_logs·work_log_entries의
 * SELECT 정책은 `user_id = auth.uid()` **본인 전용**이며 리더 읽기 확장이 없다(실측:
 * pg_policies work_logs_select·work_log_entries_select). 그래서 리더가 팀원 슬롯을 직접
 * select 하면 권한 오류가 아니라 **조용한 0행**이 온다 — 구 구현이 그 경로였다.
 * 팀 열람의 유일한 정본 경로는 definer 집계 함수이며, 그 함수들은 memo를 반환하지 않는다
 * (D-04 — 메모 원문 미유출을 함수 반환 타입으로 강제한다).
 *
 * **효율 탭은 이 훅이 담지 않는다** — useEfficiency(from, to, userId)를 쓴다. 그 경로도
 * 같은 member_summary 키를 공유하므로 왕복·감사 행이 하나로 합쳐진다.
 *
 * 일자·기간 경계는 **대상자 시간대** 기준이다(RPC가 profiles.timezone으로 환산한다).
 */
export function useTeamDrilldown(
  userId: string | null | undefined,
  from: string,
  to: string,
): TeamDrilldown | null {
  const summary = useMemberSummary(userId, from, to);
  const leavesQuery = useQuery({
    queryKey: qk.teamDrilldown(userId ?? "", from, to),
    // leaves_select는 "본인 OR is_my_member"라 리더 열람이 성립한다(work_logs와 다른 축)
    enabled: Boolean(userId) && from <= to,
    queryFn: async (): Promise<Leave[]> => {
      const { data, error } = await sb()
        .from("leaves")
        .select("*")
        .eq("user_id", userId!)
        .gte("leave_date", from)
        .lte("leave_date", to)
        .order("leave_date");
      if (error) throw error;
      return (data ?? []).map(dbToLeave);
    },
  });

  const leaves = leavesQuery.data;
  return useMemo(
    () => (summary && leaves ? { summary, leaves } : null),
    [summary, leaves],
  );
}
