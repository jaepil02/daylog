// TanStack Query 키 팩토리 — 전 도메인 공용. 변이 후 무효화 기준.
//
//  - 사용자 지정 인자를 받는 키(leaves·efficiency·work-schedules 등)는 **대상자 id를 마지막 자리**에 둔다
//    — 접두 일치로 무효화 범위를 잡기 위함.
//  - **efficiency는 4원소 고정**이다. 본인 조회도 userId 자리를 채운다(null 금지 — useEfficiency가
//    내부에서 본인 uid를 확정해 넣는다). 3원소·4원소를 섞으면 접두 일치 무효화가 서로를 덮어
//    팀원 캐시가 본인 데이터로 갱신되는 사고가 난다.
//  - 범위 밖 도메인(채팅·공지·알림함·프로젝트·보고·멘션)의 키는 제거했다 — 대응 테이블이 없다.

export const qk = {
  // ── 프로필·설정 ──────────────────────────────────────────────────────────
  profile: ["profile"] as const,
  /** 전역 admin 판정(profiles.is_admin) */
  isAdmin: ["is-admin"] as const,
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
  /** 간트 — start_date·due_date 있는 태스크(+진행률) */
  ganttTasks: (from: string, to: string) => ["gantt-tasks", from, to] as const,
  /** WBS — 전 태스크 + parent_id로 클라이언트 트리 구성 */
  wbsTree: ["wbs-tree"] as const,
  /** 첨부 메타 */
  attachments: (taskId: string) => ["attachments", taskId] as const,
  /** 태스크 댓글(task_comments) — 대상은 태스크뿐이다(게시글 도메인 없음) */
  comments: (taskId: string) => ["comments", taskId] as const,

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

  // ── 직원 관리(ADMIN-USERS) ────────────────────────────────────────────────
  /** service role Route Handler로 합성한 직원 목록(계정·초대 상태) */
  adminUsers: ["admin-users"] as const,
  /** 발급·역할 폼용 전체 팀 목록(service role) */
  adminTeams: ["admin-teams"] as const,
  /** 인수인계 미리보기 — 대상자 id 마지막 자리 */
  adminHandoverPreview: (userId: string) =>
    ["admin-handover-preview", userId] as const,

  // ── 팀·권한 ──────────────────────────────────────────────────────────────
  myTeams: ["my-teams"] as const,
  teamMembers: (teamId: string) => ["team-members", teamId] as const,
  /** team_overview RPC — 기간 인자 없는 현재 스냅샷(점수·등급·연체·오늘 휴가) */
  teamOverview: (teamId: string) => ["team-overview", teamId] as const,
  /** 기간 내 휴가 일수 축 — 팀 테이블의 유일한 기간 의존 열 */
  teamLeaveDays: (from: string, to: string, userIds: readonly string[]) =>
    ["team-leave-days", from, to, userIds] as const,
  /** ADMIN 전용 — 팀 미배정 사용자 목록 */
  unassignedUsers: ["unassigned-users"] as const,
  /** 팀 집계 모드는 taskId = null */
  taskIssues: (taskId?: string | null) =>
    ["task-issues", taskId ?? null] as const,
  /** 멤버 드릴다운(기록·휴가 탭) — 대상자 id가 앞, 기간이 뒤 */
  teamDrilldown: (userId: string, from: string, to: string) =>
    ["team-drilldown", userId, from, to] as const,

  // ── 타임시트 ─────────────────────────────────────────────────────────────
  timesheets: (targetUserId: string) => ["timesheets", targetUserId] as const,
  timesheet: (id: string) => ["timesheet", id] as const,
  /**
   * 확정 전 preview. memberSummary와 키를 나누는 이유: preview는 member_summary 반환에
   * 휴가·공휴일을 덧붙인 값이라 같은 키에 담으면 어느 쪽이 먼저 채우느냐에 따라
   * leaveDates가 비는 경합이 생긴다.
   */
  timesheetPreview: (userId: string, from: string, to: string) =>
    ["timesheet-preview", userId, from, to] as const,
  /** 확정 이력 — period는 "YYYY-MM-DD~YYYY-MM-DD" 등 기간 식별 문자열 */
  timesheetHistory: (userId: string, period: string) =>
    ["timesheet-history", userId, period] as const,

  // ── 근무 스케줄·회사 정책 ─────────────────────────────────────────────────
  /** 일별 근무 window — 대상자 id 마지막 자리(본인은 null) */
  workSchedules: (from: string, to: string, userId?: string | null) =>
    ["work-schedules", from, to, userId ?? null] as const,
  /** 전사 근무 정책 단일 행 — 인자 없음 */
  appSettings: ["app-settings"] as const,
};
