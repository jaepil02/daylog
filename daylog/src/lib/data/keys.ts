// TanStack Query 키 팩토리 — 전 도메인 공용. 변이 후 무효화 기준.
//
//  - 사용자 지정 인자를 받는 키(leaves·efficiency·work-schedules 등)는 **대상자 id를 마지막 자리**에 둔다
//    — 접두 일치로 무효화 범위를 잡기 위함.
//  - **efficiency는 4원소 고정**이다. 본인 조회도 userId 자리를 채운다(null 금지 — useEfficiency가
//    내부에서 본인 uid를 확정해 넣는다). 3원소·4원소를 섞으면 접두 일치 무효화가 서로를 덮어
//    팀원 캐시가 본인 데이터로 갱신되는 사고가 난다.
//  - 범위 밖 도메인(채팅·공지·보고·멘션)의 키는 두지 않는다 — 대응 테이블이 없다.
//    프로젝트는 2026-08-02 D-30으로 범위 안에 들어왔다(projects·project-members 키 참조).

import type { NotificationGroup, NotificationTab } from "@/lib/types";

export const qk = {
  // ── 프로필·설정 ──────────────────────────────────────────────────────────
  profile: ["profile"] as const,
  /** 전역 admin 판정(profiles.is_admin) */
  isAdmin: ["is-admin"] as const,
  /**
   * 시스템 관리자 판정(profiles.is_sys_admin) — 버그리포트 처리 축.
   * isAdmin과 **별도 키**다: 두 축은 서로 포함 관계가 아니며(부트스트랩으로 초기값만 겹친다),
   * 같은 키를 쓰면 한쪽 화면 분기가 다른 쪽 캐시로 갱신된다.
   */
  isSysAdmin: ["is-sys-admin"] as const,
  /** categories는 전사 공용 단일 세트다 — 사용자 축이 없다 */
  categories: ["categories"] as const,
  notificationSettings: ["notification-settings"] as const,
  mailSettings: ["mail-settings"] as const,

  // ── 업무기록 ─────────────────────────────────────────────────────────────
  dayLogs: (date: string) => ["logs", date] as const,
  weekLogs: (weekStart: string) => ["logs-week", weekStart] as const,
  rangeLogs: (from: string, to: string) => ["logs-range", from, to] as const,
  recentMemos: ["recent-memos"] as const,
  /** 태스크에 연결된 기록 */
  taskLogs: (taskId: string) => ["task-logs", taskId] as const,

  // ── 휴가·공휴일 ──────────────────────────────────────────────────────────
  /** 대상자 id는 마지막 자리 — 본인 조회는 null */
  leaves: (from: string, to: string, userId?: string | null) =>
    ["leaves", from, to, userId ?? null] as const,
  /** 공휴일 범위 조회 — 전역 lookup(사용자 축 없음) */
  holidays: (from: string, to: string) => ["holidays", from, to] as const,

  // ── 태스크 ───────────────────────────────────────────────────────────────
  tasks: ["tasks"] as const,
  task: (id: string) => ["task", id] as const,
  taskMinutes: (taskId?: string, from?: string, to?: string) =>
    ["task-minutes", taskId ?? null, from ?? null, to ?? null] as const,
  /**
   * 간트 선후행 링크(task_links) — 인자 없는 전건 조회다.
   *
   * 기간 창으로 좁히지 않는 이유: 링크는 두 태스크를 잇는 관계라 "창 안"이라는 개념이 없다.
   * 한쪽 끝만 창에 들어온 링크를 서버에서 잘라내면 화살표의 반대쪽이 사라져 화면이 어긋난다.
   * DHTMLX 간트가 타임라인 창을 스스로 관리하므로 클라이언트가 전건을 들고 있는 편이 맞다
   * (RLS가 팀 범위로 이미 좁혀 준다).
   */
  taskLinks: ["task-links"] as const,
  /**
   * id → 표시명 해석(profiles). 대상 id 목록이 그대로 키에 들어간다 — 목록이 바뀌면
   * 다른 질의이기 때문이다. 호출부가 정렬·중복 제거를 마친 배열을 넘긴다.
   */
  displayNames: (userIds: readonly string[]) =>
    ["display-names", userIds] as const,
  /** WBS — 전 태스크 + parent_id로 클라이언트 트리 구성 */
  wbsTree: ["wbs-tree"] as const,
  /** 첨부 메타 */
  attachments: (taskId: string) => ["attachments", taskId] as const,
  /** 태스크 댓글(task_comments) — 대상은 태스크뿐이다(게시글 도메인 없음) */
  comments: (taskId: string) => ["comments", taskId] as const,

  // ── 프로젝트 (D-30 실행 축) ──────────────────────────────────────────────
  /** 프로젝트 목록 — RLS 가시 범위 전건(참여자·admin·팀장 열람) */
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  /** 투입 인력 — 철수자 포함 전건. 철수/재투입 구분은 leftAt이 담당한다 */
  projectMembers: (projectId: string) =>
    ["project-members", projectId] as const,
  /** 산출물 목록(D-31) — 정본 버전 임베드 포함 */
  projectDocuments: (projectId: string) =>
    ["project-documents", projectId] as const,
  /** 버전 타임라인 — 최신순 전건(append-only라 페이지 경계가 안정적) */
  documentVersions: (documentId: string) =>
    ["document-versions", documentId] as const,
  /** 마일스톤 — 연결 태스크 진척 집계 포함 */
  milestones: (projectId: string) => ["milestones", projectId] as const,
  /** 내 활성 투입 프로젝트(D6 · 0780) — 공수 직접 지정 셀렉트의 후보 축 */
  myProjects: (userId: string) => ["my-projects", userId] as const,
  /** 프로젝트 공수 집계(가동률 축) — project_workload RPC */
  projectWorkload: (projectId: string) =>
    ["project-workload", projectId] as const,
  /** 산출물 체크리스트(0790) — 연결 문서 임베드 포함 */
  checklist: (projectId: string) => ["checklist", projectId] as const,

  // ── 효율 ─────────────────────────────────────────────────────────────────
  /** 4원소 고정 — 본인 경로(calc_efficiency) 전용. userId는 useEfficiency가 확정한 실 uid */
  efficiency: (from: string, to: string, userId: string | null) =>
    ["efficiency", from, to, userId] as const,
  /**
   * 팀원 상세 집계(member_summary jsonb) — 효율 대상자 경로·타임시트 preview 공용 키다.
   * 두 소비처가 같은 키를 쓰므로 왕복도 감사 행도 1건으로 합쳐진다(RPC가 VOLATILE·감사 기록).
   */
  memberSummary: (userId: string, from: string, to: string) =>
    ["member-summary", userId, from, to] as const,
  categoryMinutes: (from: string, to: string) =>
    ["category-minutes", from, to] as const,

  // ── AI·메일 ──────────────────────────────────────────────────────────────
  aiSummaries: ["ai-summaries"] as const,
  aiUsageToday: ["ai-usage-today"] as const,
  mailLogs: ["mail-logs"] as const,
  mailQuota: ["mail-quota"] as const,

  // ── 알림 ─────────────────────────────────────────────────────────────────
  /** 목록 조회 — 탭·그룹·페이지가 서버측 필터·range라 전부 키에 들어간다(qk 규약대로 마지막 자리 없음 —
   *  대상자가 항상 본인이라 대상자 축이 필요 없다) */
  notifications: (
    tab: NotificationTab,
    group: NotificationGroup | null,
    page: number,
    perPage: number,
  ) => ["notifications", tab, group ?? null, page, perPage] as const,
  /** 벨·네비 배지 카운트 — head:true count exact */
  notificationUnreadCount: ["notification-unread-count"] as const,

  // ── 직원 관리(ADMIN-USERS) ────────────────────────────────────────────────
  /** service role Route Handler로 합성한 직원 목록(계정·초대 상태) */
  adminUsers: ["admin-users"] as const,
  /**
   * 관리자(is_admin) 계정 목록 — sys_admin 전용 화면(D-32).
   * adminUsers와 **별도 키**다: 같은 합성이지만 서버가 필터한 결과가 달라(전건 vs is_admin만)
   * 키를 공유하면 한쪽 화면이 다른 쪽 캐시를 덮어 목록이 뒤바뀐다. 두 화면은 상호배타 축의
   * 사용자가 각각 보므로(admin ↔ sys_admin) 캐시를 합칠 이득도 없다.
   */
  adminManagers: ["admin-managers"] as const,
  /** 발급·역할 폼용 전체 팀 목록(service role) */
  adminTeams: ["admin-teams"] as const,
  /** 인수인계 미리보기 — 대상자 id 마지막 자리 */
  adminHandoverPreview: (userId: string) =>
    ["admin-handover-preview", userId] as const,

  // ── 팀·권한 ──────────────────────────────────────────────────────────────
  myTeams: ["my-teams"] as const,
  teamMembers: (teamId: string) => ["team-members", teamId] as const,
  /**
   * 팀 id → 팀명 해석(teams). displayNames와 **같은 규약**이다 — 대상 id 목록이 그대로 키에
   * 들어가고(목록이 다르면 다른 질의다), 호출부가 정렬·중복 제거를 마친 배열을 넘긴다.
   *
   * myTeams와 키를 나누는 이유: 저쪽은 "내가 속한 팀"(소속 축)이고 이쪽은 "화면에 뜬 대상의
   * 팀 이름"(해석 축)이다. admin은 소속 밖 팀의 태스크도 보므로 소속 목록으로는 그 이름을
   * 채울 수 없다 — 같은 키에 담으면 한쪽이 다른 쪽의 부분집합으로 캐시를 덮는다.
   */
  teamNames: (teamIds: readonly string[]) => ["team-names", teamIds] as const,
  /**
   * team_overview RPC. 기간을 주면 효율 축이 그 기간으로 집계되므로 **기간까지 키에 넣는다** —
   * 넣지 않으면 기간을 바꿔도 첫 조회 결과가 그대로 재사용된다. 기간 없는 호출(팀 관리 표)은
   * 두 자리가 undefined인 별도 키가 된다.
   */
  teamOverview: (teamId: string, from?: string, to?: string) =>
    ["team-overview", teamId, from, to] as const,
  /** 기간 내 휴가 일수 축 — 팀 테이블의 유일한 기간 의존 열 */
  teamLeaveDays: (from: string, to: string, userIds: readonly string[]) =>
    ["team-leave-days", from, to, userIds] as const,
  /** ADMIN 전용 — 팀 미배정 사용자 목록 */
  unassignedUsers: ["unassigned-users"] as const,
  /** 팀 집계 모드는 taskId = null */
  taskIssues: (taskId?: string | null) =>
    ["task-issues", taskId ?? null] as const,
  /** 이슈 승격 계보(0660) — 대상 태스크 한 건의 사슬 */
  taskPromotionChain: (taskId?: string | null) =>
    ["task-promotion-chain", taskId ?? null] as const,
  /** 멤버 드릴다운(기록·휴가 탭) — 대상자 id가 앞, 기간이 뒤 */
  teamDrilldown: (userId: string, from: string, to: string) =>
    ["team-drilldown", userId, from, to] as const,
  /**
   * 지표 팝업 전용 — 선택 팀 한정 미완료 태스크 **한 쪽**(서버 쪽 나눔).
   * scope로 미완료("open")·마감 초과("overdue") 캐시를 가른다. 마감 초과는 미완료의 부분집합이지만
   * 서버에서 좁혀 자르므로 캐시를 공유할 수 없다 — 공유하면 서버에서 자를 수 없기 때문이다.
   * 대상자 id는 keys.ts 규약대로 마지막 자리다(접두 일치 무효화).
   *
   * **perPage가 키에 들어가는 이유**: 쪽 크기는 상수가 아니라 가용 높이에서 산출된 가변값이다.
   * 키에서 빼면 창 크기가 바뀌어 perPage가 6→12가 돼도 키가 같아 캐시가 적중해 **낡은 6행이
   * 그대로 나온다**(재조회 트리거도 없다 — react-query는 키 변화로만 다시 부르지, queryFn
   * 클로저가 바뀐 건 모른다). query-core로 실측 재현함(2026-07-28).
   */
  teamMemberTasks: (
    teamId: string,
    scope: "open" | "overdue",
    page: number,
    perPage: number,
    userId: string,
  ) => ["team-member-tasks", teamId, scope, page, perPage, userId] as const,
  /** 지표 팝업 전용 — 선택 팀 한정 미해결 이슈 **한 쪽**(서버 쪽 나눔). perPage 포함 이유는 위와 같다 */
  teamMemberIssues: (
    teamId: string,
    page: number,
    perPage: number,
    userId: string,
  ) => ["team-member-issues", teamId, page, perPage, userId] as const,

  // ── 타임시트 ─────────────────────────────────────────────────────────────
  /**
   * 타임시트 화면 집계. memberSummary와 키를 나누는 이유: 이 값은 member_summary 반환에
   * 휴가·공휴일을 덧붙인 것이라 같은 키에 담으면 어느 쪽이 먼저 채우느냐에 따라
   * leaveDates가 비는 경합이 생긴다.
   */
  timesheetPreview: (userId: string, from: string, to: string) =>
    ["timesheet-preview", userId, from, to] as const,

  // ── 버그 리포트 ───────────────────────────────────────────────────────────
  /**
   * 버그리포트 목록 — scope("mine" | "all")가 키에 들어간다.
   *
   * 두 스코프가 캐시를 공유할 수 없는 이유: "all"은 sys_admin 화면 분기 전용이고 서버(RLS)가
   * 이미 범위를 좁혀 돌려주므로, 같은 키를 쓰면 내 리포트 탭이 전체 목록으로 덮인다.
   * 대상자 축은 항상 본인/전체 둘뿐이라 keys.ts의 "대상자 id 마지막 자리" 규약 대상이 아니다.
   */
  bugReports: (scope: "mine" | "all") => ["bug-reports", scope] as const,

  // ── 근무 스케줄·회사 정책 ─────────────────────────────────────────────────
  /** 일별 근무 window — 대상자 id 마지막 자리(본인은 null) */
  workSchedules: (from: string, to: string, userId?: string | null) =>
    ["work-schedules", from, to, userId ?? null] as const,
  /** 전사 근무 정책 단일 행 — 인자 없음 */
  appSettings: ["app-settings"] as const,
};
