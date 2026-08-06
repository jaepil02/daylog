// DayLog 도메인 타입 정본 — 신규 스키마(daylog/src/lib/supabase/types.ts)의 camelCase 대응.
// 개인 도메인은 user_id를 세션 사용자로 암묵 고정하고, 팀 확장 도메인은 대상자 id를
// 명시 필드로 갖는다(팀 열람·타임시트 등).
//
// 이 파일의 정합 기준은 **DB 스키마 정본**이다(테이블 22 · RPC 24 · enum 10).
// 범위 밖 도메인(채팅·공지·프로젝트·보고)은 스키마에 대응 테이블이 없어 제거했다.
// 알림(notifications)은 2026-07-28 이벤트 알림 도입으로 재편입됐다(alarm.md · .omc/handoffs/notifications_contract.md).

/** 도메인은 "PLANNED"를 쓰고 DB는 "TODO"를 쓴다 — 변환은 mappers.taskStatusToDb/FromDb 전담 */
export type TaskStatus = "BACKLOG" | "PLANNED" | "IN_PROGRESS" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";
/** AI 요약 기간 프리셋 — DB enum이 아니라 화면 선택값이다(ai_summaries는 period_start/end만 갖는다) */
export type SummaryPeriod = "TODAY" | "THIS_WEEK" | "LAST_WEEK";
/** mail_kind — 구 SCHEDULED가 DAILY_REPORT로 바뀌었다 */
export type MailKind = "DAILY_REPORT" | "ON_DEMAND" | "REMINDER";

// ── 팀·권한 enum ────────────────────────────────────────────────────────────
/** DB user_role은 LEADER|MEMBER뿐이다 — ADMIN은 profiles.is_admin으로 판정해 실효 역할로 승격한다 */
export type UserRole = "ADMIN" | "LEADER" | "MEMBER";
/** task_issues.status — issue_status enum(단방향 전이) */
export type TaskIssueStatus = "OPEN" | "RESOLVED";
/** leave_type — 구 사유(VACATION/SICK…)·dayPart 축을 대체한 단일 축이다 */
export type LeaveType = "FULL" | "HALF_AM" | "HALF_PM";
/** efficiency_grade — app_settings 컷오프로 산출한다(점수 null이면 등급도 null) */
export type EfficiencyGrade = "A" | "B" | "C" | "D";
/** 태스크 난이도 별점 1~5 (효율 이행 난이도 비중 축의 가중치) */
export type TaskDifficulty = 1 | 2 | 3 | 4 | 5;

export const TASK_STATUSES: TaskStatus[] = [
  "BACKLOG",
  "PLANNED",
  "IN_PROGRESS",
  "DONE",
];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  BACKLOG: "대기",
  PLANNED: "예정",
  IN_PROGRESS: "진행",
  DONE: "완료",
};

export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  LOW: "낮음",
  MEDIUM: "보통",
  HIGH: "높음",
};

export const SUMMARY_PERIOD_LABEL: Record<SummaryPeriod, string> = {
  TODAY: "오늘",
  THIS_WEEK: "이번 주",
  LAST_WEEK: "지난 주",
};

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "관리자",
  LEADER: "팀장",
  MEMBER: "팀원",
};

export const TASK_ISSUE_STATUS_LABEL: Record<TaskIssueStatus, string> = {
  OPEN: "미해결",
  RESOLVED: "해결",
};

/** 휴가 유형 라벨 — 종일/반차가 한 축에 모였다(구 LEAVE_DAY_PART_LABEL은 폐기) */
export const LEAVE_TYPE_LABEL: Record<LeaveType, string> = {
  FULL: "종일",
  HALF_AM: "오전 반차",
  HALF_PM: "오후 반차",
};

/** 분모 제외 가중 — 종일 1일, 반차 0.5일 */
export const LEAVE_TYPE_WEIGHT: Record<LeaveType, number> = {
  FULL: 1,
  HALF_AM: 0.5,
  HALF_PM: 0.5,
};

export const EFFICIENCY_GRADE_LABEL: Record<EfficiencyGrade, string> = {
  A: "A",
  B: "B",
  C: "C",
  D: "D",
};

export interface Profile {
  id: string;
  email: string;
  displayName: string;
  /** IANA 시간대 — 슬롯 벽시계 환산의 단일 축 */
  timezone: string;
  /** HH:MM (벽시계) */
  workStart: string;
  /** HH:MM (벽시계) */
  workEnd: string;
  /** ISO — null이면 온보딩 미완료 */
  onboardedAt: string | null;
  /** 전역 admin 판정의 단일 정본(팀 역할과 독립) */
  isAdmin: boolean;
}

/** 전사 공용 단일 세트 — categories에 user_id가 없다(사용자별 분류를 두지 않는다) */
export interface Category {
  id: string;
  name: string;
  /** hex #RRGGBB */
  color: string;
  sortOrder: number;
  /** ISO — null이면 활성, 값이 있으면 보관(soft delete) */
  archivedAt: string | null;
}

/**
 * 슬롯 안의 항목 1개 — (카테고리 · 메모 · 태스크 연결) 튜플.
 * 한 슬롯에 여러 항목 = 같은 30분을 여러 업무가 동시에 점유한 현실의 표현이다
 * (F-LOG-04 · 미팅 요구 1). 투입 분 축에서는 각 항목이 슬롯의 30분을 온전히 받고,
 * 점유(경과) 분 축에서는 슬롯이 30분 1회다 — 두 축을 섞어 합산하지 않는다.
 */
export interface WorkLogEntry {
  /** work_log_entries.id — 낙관적 표현에서는 임시 값이며 재조회가 서버 값으로 교체한다 */
  id: string;
  categoryId: string;
  memo: string | null;
  taskId: string | null;
  sortOrder: number;
  /**
   * 공수의 프로젝트 귀속(D6 · 0780 — **기록 시점 스냅샷**). taskId가 있으면 서버가
   * 태스크에서 강제 상속하므로 클라이언트 값은 무시되고, 없을 때만 직접 지정이
   * 유효하다(본인 활성 투입 프로젝트만). NULL = 사내·간접 업무.
   */
  projectId: string | null;
}

/**
 * 업무 기록 1슬롯 — work_logs(슬롯 원장 1행) + work_log_entries(항목 N행, 2026-07-27
 * 다중 항목 UI 전환). 첫 항목(entries[0])이 대표 항목이다 — 카드 색·히트맵 색이 이를 쓴다.
 */
export interface WorkLog {
  id: string;
  /** 슬롯 시작 시각 — 로컬 ISO "YYYY-MM-DDTHH:mm:00" (분 ∈ {0,30}) */
  loggedAt: string;
  skipped: boolean;
  /** sort_order 오름차순. 건너뜀 슬롯은 빈 배열이 정의다 */
  entries: WorkLogEntry[];
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  /**
   * 마감 시각 — ISO timestamptz(정시 단위). **정본은 이쪽이다**.
   * 마감 초과 판정은 어디서나 `dueAt < now()`(시각 경과)이며 날짜 문자열 비교를 쓰지 않는다.
   */
  dueAt: string | null;
  /**
   * YYYY-MM-DD — **파생 값(뷰어 로컬 날짜)**이다. dbToTask가 dueAt에서 1회 환산해 채우며
   * 이 필드로 쓰기를 하지 않는다(변이는 dueAt만 받는다).
   *
   * 파생 필드를 남기는 근거: 간트 기하(gantt-geometry)·WBS 트리·태스크 표기(task-format)·
   * 대시보드 위젯이 전부 날짜 문자열 연산(비교·addDays·컬럼 인덱스)이라, 이 값이 없으면
   * 그 계산들을 전부 시각 축으로 갈아엎어야 한다. 표시 축은 날짜, 판정 축은 시각으로 나눈다.
   */
  dueDate: string | null;
  /** fractional ordering — 컬럼(status) 내 상대 순서 */
  sortKey: number;
  /** DONE 진입 시 기록, 이탈 시 null */
  completedAt: string | null;
  createdAt: string;
  /** 담당자(assignee) — 별도 assignee_id 없이 user_id가 담당자다 */
  userId: string;
  /** 소속 팀 — DB NOT NULL이다(개인 태스크 경로 없음) */
  teamId: string;
  /** 난이도 별점 1~5, DEFAULT 3 (효율 이행 난이도 비중의 가중치) */
  difficulty: TaskDifficulty;
  /** YYYY-MM-DD — 간트 시작일 */
  startDate: string | null;
  /** WBS 상위 태스크 */
  parentId: string | null;
  /**
   * 실행 축 귀속(D-30) — NULL은 사내·간접 업무다. teamId(조직 축)와 병존하는 매트릭스이며
   * 변경은 admin·관련 프로젝트 PM/PL 전용(tasks_column_guard ④-2)이다.
   */
  projectId: string | null;
  /**
   * 마일스톤 연결(D-31 · 0770). 태스크와 같은 프로젝트의 마일스톤만 허용되며
   * (tasks_milestone_guard — project.milestone_mismatch), 잠금 11번째 컬럼이라
   * 변경은 리더·admin·관련 프로젝트 PM/PL 전용이다. NULL = 마일스톤 없음.
   */
  milestoneId: string | null;
}

/**
 * 선후행 링크 종류 (task_link_type · db_migration/0680_task_links.sql).
 * 앞 글자가 선행(source)의 어느 끝, 뒷 글자가 후행(target)의 어느 끝을 묶는지를 뜻한다 —
 * FS = 선행 종료(Finish) → 후행 시작(Start).
 */
export type TaskLinkType = "FS" | "SS" | "FF" | "SF";

export const TASK_LINK_TYPE_LABEL: Record<TaskLinkType, string> = {
  FS: "종료 → 시작",
  SS: "시작 → 시작",
  FF: "종료 → 종료",
  SF: "시작 → 종료",
};

/**
 * 간트 의존관계 1건 — `parentId`(포함 관계)와 축이 다르다. 이쪽은 **시간 선후 제약**이다.
 * 쓰기 권한은 start_date·due_at와 같은 리더·admin 축이다(0680 설계 ③).
 */
export interface TaskLink {
  id: string;
  /** 선행 태스크 — 화살표가 나가는 쪽 */
  sourceId: string;
  /** 후행 태스크 — 화살표가 들어오는 쪽 */
  targetId: string;
  type: TaskLinkType;
}

/**
 * 산출물 체크리스트 항목(0790 · 항목 기반 — 2026-08-02 확정).
 * **문서 연결이 곧 체크다** — 수동 체크 축이 없고, 완료 판정(done)은 조회 계층이
 * 연결 문서의 정본 상태에서 파생한다(승인 필요 문서는 APPROVED여야 완료).
 */
export interface ChecklistItem {
  id: string;
  projectId: string;
  name: string;
  /** 참고 분류(선택) — 완료 판정에는 쓰지 않는다 */
  docType: DocumentType | null;
  required: boolean;
  /** 연결 문서 — SET NULL이라 문서가 사라지면 미완으로 복귀한다 */
  documentId: string | null;
  sortOrder: number;
  /** 파생 — 연결 문서의 정본 상태로 조회 계층이 계산한다(저장 안 함) */
  done: boolean;
  /** 파생 — 연결 문서의 문서번호(표시용). 미연결이면 null */
  docNo: string | null;
}

/** 프로젝트 상태 (project_status · db_migration/0700_projects.sql) */
export type ProjectStatus = "PLANNED" | "ACTIVE" | "ON_HOLD" | "CLOSED";

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  PLANNED: "준비",
  ACTIVE: "수행 중",
  ON_HOLD: "중단",
  CLOSED: "종료",
};

/**
 * 프로젝트 역할 — 조직 역할(UserRole)과 **독립 축**이다(D-30 매트릭스).
 * PM(관리·투입·승인) · PL(태스크·일정) · MEMBER(수행) · VIEWER(열람 전용).
 */
export type ProjectRole = "PM" | "PL" | "MEMBER" | "VIEWER";

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  PM: "PM",
  PL: "PL",
  MEMBER: "멤버",
  VIEWER: "열람",
};

/**
 * 프로젝트(수주 건) — 팀과 병존하는 실행 축(D-30).
 * 생성·종료·PM 지정은 admin, 정보 수정은 PM도 가능(projects_column_guard가 컬럼을 가른다).
 */
export interface Project {
  id: string;
  /** P{YY}-{NNN} — 회사 차원 식별자. create_project RPC가 원자 채번한다 */
  code: string;
  name: string;
  clientName: string | null;
  status: ProjectStatus;
  /** YYYY-MM-DD — 계약 기간 */
  startDate: string | null;
  endDate: string | null;
  /** PM 계정. 지정·변경은 admin 전용 */
  managerId: string | null;
  description: string | null;
  /** soft delete 축 — 채워지면 목록 기본 뷰에서 숨긴다(하드 삭제는 admin 예외 경로) */
  archivedAt: string | null;
  createdAt: string;
}

/**
 * 프로젝트 투입 1건 — 철수는 행 삭제가 아니라 leftAt 기록이다(이력 보존).
 * displayName·email은 profiles 임베드로 채운다(mappers.dbToProjectMember).
 */
export interface ProjectMember {
  projectId: string;
  userId: string;
  role: ProjectRole;
  /** 투입률 0~100%. 인당 합계 100 초과는 DB가 막지 않는다 — 표시 계층이 경고한다 */
  allocationPct: number;
  joinedAt: string;
  /** 철수 시각 — null이면 현재 투입 중 */
  leftAt: string | null;
  displayName: string;
  email: string;
  /**
   * 이 사람의 **전 프로젝트 활성 투입률 합계**(user_allocation_totals RPC · 0731).
   * 프로젝트 내 값(allocationPct)은 CHECK로 100 이하가 강제되지만 교차 프로젝트 합계는
   * 100을 넘을 수 있다 — >100이면 과투입 경고 배지를 띄운다(차단은 하지 않는다, D-30).
   */
  totalAllocationPct: number;
}

/** 산출물 분류 (document_type · db_migration/0740_documents.sql) — 문서번호의 분류 축 */
export type DocumentType =
  | "REQ" | "DESIGN" | "DEV" | "TEST" | "MINUTES" | "REPORT" | "CONTRACT" | "ETC";

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  REQ: "요구사항",
  DESIGN: "설계",
  DEV: "개발",
  TEST: "테스트",
  MINUTES: "회의록",
  REPORT: "보고서",
  CONTRACT: "계약·검수",
  ETC: "기타",
};

/** 버전 상태 — 전이는 전부 RPC(0760)가 수행한다. APPROVED가 곧 정본이다 */
export type DocumentVersionStatus =
  | "DRAFT" | "IN_REVIEW" | "APPROVED" | "REJECTED" | "OBSOLETE";

export const DOCUMENT_VERSION_STATUS_LABEL: Record<DocumentVersionStatus, string> = {
  DRAFT: "작성",
  IN_REVIEW: "검토중",
  APPROVED: "승인",
  REJECTED: "반려",
  OBSOLETE: "구버전",
};

/**
 * 산출물 논리 문서(D-31) — 파일은 버전(DocumentVersion)이 갖는다.
 * currentVersion*는 documents.current_version_id 임베드의 파생 표시값이다.
 */
export interface ProjectDocument {
  id: string;
  projectId: string;
  /** {프로젝트코드}-{분류}-{NNN} — register_document RPC가 원자 채번 */
  docNo: string;
  title: string;
  docType: DocumentType;
  ownerId: string | null;
  ownerName: string;
  /** 승인 필요 여부 — 문서 단위 지정. 납품 대상은 DB CHECK로 승인 필수가 강제된다 */
  requiresApproval: boolean;
  isDeliverable: boolean;
  currentVersionId: string | null;
  currentVersionNo: string | null;
  currentVersionStatus: DocumentVersionStatus | null;
  archivedAt: string | null;
  createdAt: string;
}

/** 산출물 버전 1건 — append-only. 폐기·교체 대신 상태(OBSOLETE)로 표현한다 */
export interface DocumentVersion {
  id: string;
  documentId: string;
  /** "2.1" — DB 생성 컬럼(major.minor)이라 어긋날 수 없다 */
  versionNo: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  changeNote: string;
  uploaderId: string | null;
  uploaderName: string;
  status: DocumentVersionStatus;
  reviewerId: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  createdAt: string;
}

/** 마일스톤 단계 (milestone_phase · 0770) — SI 표준 공정 6단계 */
export type MilestonePhase = "REQ" | "DESIGN" | "DEV" | "TEST" | "DEPLOY" | "ACCEPT";

export const MILESTONE_PHASE_LABEL: Record<MilestonePhase, string> = {
  REQ: "요구분석",
  DESIGN: "설계",
  DEV: "개발",
  TEST: "테스트",
  DEPLOY: "이행",
  ACCEPT: "검수",
};

/** 마일스톤 — 진척(taskCount·doneTaskCount)은 연결 태스크에서 파생한 표시값이다 */
export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  phase: MilestonePhase;
  dueDate: string | null;
  done: boolean;
  sortOrder: number;
  taskCount: number;
  doneTaskCount: number;
}

export interface SummaryItem {
  title: string;
  categoryName: string;
  categoryColor: string;
  minutes: number;
  description: string;
  /** 근거 기록 원문 (F-AI-04) */
  sourceLogs: { loggedAt: string; memo: string }[];
}

export interface AiSummaryContent {
  headline: string;
  totalMinutes: number;
  items: SummaryItem[];
  insights: string[];
}

/** ai_summaries — period_type 컬럼이 없다. 기간 구분이 필요하면 period_start/end 길이로 유도한다 */
export interface AiSummary {
  id: string;
  /** YYYY-MM-DD — 캐시 키 */
  periodStart: string;
  periodEnd: string;
  model: string;
  content: AiSummaryContent;
  /** 사용자 수정본 markdown — 표시 우선 (F-AI-10) */
  editedContent: string | null;
  createdAt: string;
}

export interface TimeRange {
  /** HH:MM */
  start: string;
  /** HH:MM */
  end: string;
}

/**
 * notification_settings 4필드. 스누즈는 알림센터의 알림별 축(AppNotification.snoozeUntil)
 * 뿐이고 전역 기본값은 소비처가 없다(2026-07-29 확정) — 구 snooze_minutes 컬럼은
 * 마이그레이션 0640에서 삭제됐다.
 */
export interface NotificationSettings {
  enabled: boolean;
  intervalMinutes: 30 | 60;
  exclusions: TimeRange[];
  excludeWeekends: boolean;
}

/** mail_settings 3필드 정본 — receive_enabled가 마스터 토글이다 */
export interface MailSettings {
  receiveEnabled: boolean;
  dailyReportEnabled: boolean;
  reminderEnabled: boolean;
}

/** mail_logs — 구 status/sent_at/subject 축이 success/sent_on/recipient로 교체됐다 */
export interface MailLog {
  id: string;
  kind: MailKind;
  success: boolean;
  /** YYYY-MM-DD (발송 판정 일자) */
  sentOn: string;
  recipient: string;
  errorMessage: string | null;
  createdAt: string;
}

// ── 효율 (calc_efficiency 3축 — 가중 45/30/25, 산식 v6) ──────────────────────

/**
 * calc_efficiency 반환 1행.
 *
 * 태스크 계열 2축(due·difficulty)은 **기간 단일값**이라 일자별 행도 같은 값을 싣는다.
 * 모집단이 0인 축은 null이며, 점수 산출에서 가중치까지 함께 빠진다(재정규화).
 * logRate는 분모 0일 때 DB가 null을 주지만 화면 계약 유지를 위해 매퍼가 0으로 좁힌다.
 */
export interface EfficiencyDay {
  /** YYYY-MM-DD */
  day: string;
  /** 0~100(소수 1자리). 표본 부족(기록 슬롯 < 4)이면 null */
  score: number | null;
  /** score가 null이면 null */
  grade: EfficiencyGrade | null;
  /** 기록 충실도 (가중 30) */
  logRate: number;
  /** 납기 준수율 (가중 45) — 완료 시각이 마감 시각을 넘지 않은 몫(난이도 가중) */
  dueRate: number | null;
  /** 이행 난이도 비중 (가중 25) — 완료 난이도가 "완료 + 마감 지난 미완료" 중 차지하는 몫 */
  difficultyRate: number | null;
  loggedSlots: number;
  /** 분모에서 뺀 건너뜀 슬롯 수(근무 window 안 기준) */
  skippedSlots: number;
  totalSlots: number;
  /** 점유 분 = loggedSlots × 30 */
  occupiedMinutes: number;
  /** 동시 진행 밀도 = 항목 수 ÷ loggedSlots. 표시 전용(점수 성분이 아니다) */
  concurrency: number | null;
}

/** 기간 합계 행(day IS NULL) + 일자별 행 목록 */
export interface EfficiencySummary {
  score: number | null;
  grade: EfficiencyGrade | null;
  logRate: number;
  dueRate: number | null;
  difficultyRate: number | null;
  loggedSlots: number;
  skippedSlots: number;
  totalSlots: number;
  occupiedMinutes: number;
  concurrency: number | null;
  days: EfficiencyDay[];
}

export interface CategoryMinutes {
  categoryId: string;
  name: string;
  color: string;
  minutes: number;
}

/**
 * 태스크별 투입 시간. 시간 축은 **원시 투입 분 하나뿐이다** — 배분 투입 분(allocated)은
 * 효율 공수 2성분(산식 v5)만의 내부 축이었고 v6에서 그 성분이 폐기되며 함께 사라졌다.
 */
export interface TaskMinutes {
  taskId: string;
  title: string;
  status: TaskStatus;
  /** 원시 투입 분 — 그 태스크가 놓인 슬롯 수 × 30. 표시 축(불변) */
  minutes: number;
}

// ── 팀·권한 ────────────────────────────────────────────────────────────────

export interface Team {
  id: string;
  name: string;
  createdAt: string;
}

export interface TeamMember {
  teamId: string;
  userId: string;
  role: UserRole;
  joinedAt: string;
}

/**
 * TEAM-MAIN 멤버 테이블 1행.
 * 기간 무관 축(프로필·역할·최근 기록일·이슈·미완료)은 GROUP BY 집계로,
 * 효율 축(score·grade·연체·오늘 휴가)은 team_overview RPC로 채운다(하이브리드).
 */
export interface TeamMemberRow extends TeamMember {
  displayName: string;
  email: string;
  /** HH:MM */
  workStart: string;
  /** HH:MM */
  workEnd: string;
  /** YYYY-MM-DD — 기록이 없으면 null */
  lastLoggedOn: string | null;
  openIssueCount: number;
  openTaskCount: number;
  /**
   * IANA 타임존 — 담당자 벽시계로 환산하는 축(최근 기록일 등)의 기준.
   * 마감 초과 판정에는 쓰지 않는다 — v6부터 `due_at < now()`(시각 경과)라 시간대와 무관하고,
   * 표의 카운트와 팝업 목록이 같은 술어를 써야 "1을 눌렀는데 목록이 빈다"가 안 생긴다.
   */
  timezone: string;
  /** team_overview 기준 현재 점수 — 산출 불가면 null */
  score: number | null;
  /** team_overview 기준 등급 */
  grade: EfficiencyGrade | null;
  /**
   * **선택 팀 한정** · 마감 시각이 이미 지난(due_at < now()) 미완료 태스크 수.
   * team_overview.overdue_task_count(팀 무관)가 아니라 클라이언트 축1에서 센 값이다 —
   * 미해결 이슈·미완료 태스크 열과 기준을 맞추기 위함(useTeamMembers 주석 참조).
   */
  overdueTaskCount: number;
  /** 오늘 휴가 여부 */
  onLeaveToday: boolean;
  /** 기간 내 휴가 일수(반차는 0.5) */
  leaveDays: number;
}

export interface TaskIssue {
  id: string;
  taskId: string;
  /** 태스크 담당자 — 복합 FK (user_id, task_id) 대상 */
  userId: string;
  /** 보고자 — 담당자와 다를 수 있다(리더가 보고) */
  reporterId: string;
  content: string;
  status: TaskIssueStatus;
  /** 해결 사유 메모 — RESOLVED 전이 시 입력 */
  resolution: string | null;
  /** 이슈를 태스크로 승격했을 때 생성된 태스크 id */
  promotedTaskId: string | null;
  /** 해결자 — 트리거가 auth.uid()로 강제 세팅 */
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

/**
 * 이슈 승격 계보의 한 단계 — RPC task_promotion_chain(0660) 한 행.
 *
 * 사슬은 근원(depth 0)부터 조회 대상 태스크까지 순서대로 온다. spawnedIssue*는 **그 태스크에서
 * 발생해 바로 다음 단계의 태스크를 만든** 이슈이므로 마지막 단계(=조회 대상)에서는 null이다.
 * 승격 이력이 없는 태스크는 자기 자신 한 단계만 돌아온다(호출부는 length > 1로 계보 유무를 판정).
 */
export interface TaskPromotionStep {
  depth: number;
  taskId: string;
  taskTitle: string;
  taskStatus: TaskStatus;
  spawnedIssueId: string | null;
  spawnedIssueContent: string | null;
  spawnedIssueCreatedAt: string | null;
}

// ── 휴가·공휴일 ─────────────────────────────────────────────────────────────

export interface Leave {
  id: string;
  userId: string;
  /** YYYY-MM-DD — 기간 입력은 set_leave가 일자 단위로 전개한다(상한 366일) */
  leaveDate: string;
  /** 종일·오전 반차·오후 반차 단일 축 */
  leaveType: LeaveType;
  memo: string | null;
}

/** holidays는 holiday_date가 PK인 전역 lookup이다 — 대리 키(id) 컬럼이 없다 */
export interface Holiday {
  /** YYYY-MM-DD (PK) */
  holidayDate: string;
  name: string;
}

// ── 집계 스냅샷 (member_summary jsonb 5키 + 휴가·공휴일 확장) ────────────────
//
// 산출 정본은 member_summary(definer) 하나다 — 타임시트 화면의 집계와 팀 집계가
// 같은 함수를 부르므로 두 경로의 값이 갈릴 여지가 없다.
// leaveDates·holidayDates는 투입 0인 날이 미기록인지 휴무인지 가르는 6·7번째 키로,
// 화면이 휴가·공휴일 조회로 채운다.

export interface SnapshotTotals {
  loggedSlots: number;
  skippedSlots: number;
  totalSlots: number;
  occupiedMinutes: number;
  concurrency: number | null;
  logRate: number;
  dueRate: number | null;
  difficultyRate: number | null;
  score: number | null;
  grade: EfficiencyGrade | null;
}

/**
 * by_day[] — 일자별 행(0670).
 * score·grade·dueRate·difficultyRate는 private.calc_efficiency_core가 이미 계산해 둔 값이다 —
 * dueRate·difficultyRate는 기간 단일값을 모든 날에 broadcast한 것이라 날짜별로 다르지 않다.
 */
export interface SnapshotDay {
  /** YYYY-MM-DD */
  day: string;
  /** 0~100(소수 1자리). 표본 부족(기록 슬롯 < 4)이면 null */
  score: number | null;
  /** score가 null이면 null */
  grade: EfficiencyGrade | null;
  loggedSlots: number;
  skippedSlots: number;
  totalSlots: number;
  occupiedMinutes: number;
  logRate: number;
  dueRate: number | null;
  difficultyRate: number | null;
  /** 그날 기록된 항목 수(슬롯 수가 아니다 — 동시 진행 포함) */
  entryCount: number;
}

export interface SnapshotCategory {
  categoryId: string;
  name: string;
  color: string;
  minutes: number;
  /** 기간 총 투입 대비 비중(0~1). 총 투입 0이면 null */
  share: number | null;
}

export interface SnapshotTask {
  taskId: string;
  title: string;
  status: TaskStatus;
  /** 기간 내 실투입 분 */
  actualMinutes: number;
}

export interface SnapshotLeaveDate {
  /** YYYY-MM-DD */
  date: string;
  leaveType: LeaveType;
}

export interface SnapshotHolidayDate {
  /** YYYY-MM-DD */
  date: string;
  name: string;
}

export interface TimesheetSnapshot {
  period: { from: string; to: string };
  totals: SnapshotTotals;
  byDay: SnapshotDay[];
  byCategory: SnapshotCategory[];
  byTask: SnapshotTask[];
  /** 투입 0이 결근인지 휴가인지 구분하기 위한 근거 */
  leaveDates: SnapshotLeaveDate[];
  holidayDates: SnapshotHolidayDate[];
}


// ── 첨부 ────────────────────────────────────────────────────────────────────

export interface TaskAttachment {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  /** Storage 오브젝트 키 {task_id}/{uuid}_{filename} — 버킷명(`task-files`) 미포함 */
  storagePath: string;
  uploaderId: string | null;
  createdAt: string;
}

// ── 근무 스케줄·회사 정책 ───────────────────────────────────────────────────

/** 일별 근무 window 선언값(자율출근제) — 근태가 아니라 효율 분모의 입력값이다 */
export interface DailyWorkSchedule {
  userId: string;
  /** YYYY-MM-DD (사용자 시간대 기준 일자) */
  workDate: string;
  /** HH:MM (벽시계) 출근 */
  startTime: string;
  /** HH:MM (벽시계) 퇴근 */
  endTime: string;
}

/** 전사 공통 근무 정책(app_settings 단일 행 id=1) */
export interface AppSettings {
  /** HH:MM — 출근 창 시작 */
  checkinWindowStart: string;
  /** HH:MM — 출근 창 끝 */
  checkinWindowEnd: string;
  /** 기준 근무(분) */
  baseWorkMinutes: number;
  /** 휴게(분) */
  breakMinutes: number;
}

// ── 알림 ────────────────────────────────────────────────────────────────────
//
// notifications — 이벤트 알림(태스크 배정·이슈·팀/계정·휴가 등) + 서버 영속 스누즈.
// 정본: .omc/handoffs/notifications_contract.md §1(카탈로그)·§3(시그니처). 배경 설계: 루트 alarm.md.

/** 알림 종류 17종 — 계약 §1 표 정본(트리거/RPC 발화 지점은 alarm.md §3 참조) */
export type NotificationKind =
  | "TASK_ASSIGNED"
  | "TASK_UNASSIGNED"
  | "TASK_DUE_CHANGED"
  | "TASK_STATUS_CHANGED"
  | "HANDOVER_RECEIVED"
  | "ISSUE_REPORTED"
  | "ISSUE_RESOLVED"
  | "COMMENT_ADDED"
  | "ATTACHMENT_ADDED"
  | "TEAM_ASSIGNED"
  | "TEAM_MEMBER_JOINED"
  | "TEAM_REMOVED"
  | "ROLE_CHANGED"
  | "MEMBER_ONBOARDED"
  | "ACCOUNT_REACTIVATED"
  | "LEAVE_REGISTERED"
  | "LEAVE_CANCELED"
  // 프로젝트 축(D-30 · 0730_rpc_projects) — 투입·철수. 대상자와 admin(감시)에게 발송된다
  | "PROJECT_ASSIGNED"
  | "PROJECT_REMOVED"
  // 산출물 축(D-31 · 0760_rpc_documents) — 검토 요청은 PM·PL에게, 승인·반려는 업로더에게
  | "DOC_REVIEW_REQUESTED"
  | "DOC_APPROVED"
  | "DOC_REJECTED"
  // 크론형 4종(Phase 3-W2 · /api/cron/daily-notify — service role 직접 INSERT 발화)
  | "TASK_DUE_SOON"
  | "TEAM_DIGEST"
  | "INVITE_EXPIRING"
  | "MAIL_SEND_FAILED"
  // 버그리포트 축(2026-08-06 · 0800 트리거 + 0820 RPC) — 접수는 전 sys_admin에게,
  // 해결·상태 변경은 작성자에게. 딥링크는 `/bug-reports?report={id}`이며 task_id는 싣지 않는다
  // (tasks FK라 리포트 id를 넣을 수 없다 — 계약 §1 알림 표의 ⚠).
  | "BUG_REPORT_SUBMITTED"
  | "BUG_REPORT_RESOLVED"
  | "BUG_REPORT_STATUS_CHANGED";

/** 알림 그룹 — 화면 필터 칩 축(전체/업무/이슈·댓글/팀·계정/휴가) */
export type NotificationGroup = "task" | "issue_comment" | "team_account" | "leave";

/** 알림 목록 조회 탭 — 판정식은 useNotifications 주석 참조 */
export type NotificationTab = "all" | "unread" | "snoozed";

/** 그룹 → kind 매핑(계약 §1 표 그대로) — 그룹 필터·meta 모듈이 공유하는 단일 정본 */
export const NOTIFICATION_GROUP_KINDS: Record<NotificationGroup, NotificationKind[]> = {
  task: [
    "TASK_ASSIGNED",
    "TASK_UNASSIGNED",
    "TASK_DUE_CHANGED",
    "TASK_STATUS_CHANGED",
    "HANDOVER_RECEIVED",
    // 크론형 — 태스크 딥링크 전제를 충족한다(task_id를 싣는다)
    "TASK_DUE_SOON",
  ],
  issue_comment: [
    "ISSUE_REPORTED",
    "ISSUE_RESOLVED",
    "COMMENT_ADDED",
    "ATTACHMENT_ADDED",
    "DOC_REVIEW_REQUESTED",
    "DOC_APPROVED",
    "DOC_REJECTED",
    // 버그리포트 3종도 이 그룹이다 — 제보→처리→해결 흐름이 ISSUE_REPORTED·ISSUE_RESOLVED와
    // 같은 축이고, 딥링크가 태스크가 아니라(/bug-reports?report=) task 그룹의 전제(task_id 적재)를
    // 만족하지 못한다. DOC_* 3종을 여기 둔 것과 같은 논증이다.
    "BUG_REPORT_SUBMITTED",
    "BUG_REPORT_RESOLVED",
    "BUG_REPORT_STATUS_CHANGED",
  ],
  team_account: [
    "TEAM_ASSIGNED",
    "TEAM_MEMBER_JOINED",
    "TEAM_REMOVED",
    "ROLE_CHANGED",
    "MEMBER_ONBOARDED",
    "ACCOUNT_REACTIVATED",
    // 프로젝트 투입·철수는 "소속이 바뀌는 사건"이라 팀·계정 그룹에 둔다(별도 그룹 신설은
    // 필터 칩 5개 초과로 무스크롤 칩 행을 압박한다 — Phase 2에서도 유지)
    "PROJECT_ASSIGNED",
    "PROJECT_REMOVED",
    // 크론형 3종 — 다이제스트·초대·메일은 전부 운영(팀·계정) 축 사건이다
    "TEAM_DIGEST",
    "INVITE_EXPIRING",
    "MAIL_SEND_FAILED",
  ],
  // 산출물 검토·승인·반려는 "업무 진행 사건"이라 업무 그룹이 자연스러우나, task 그룹의
  // kind는 전부 태스크 딥링크 전제라 산출물(프로젝트 딥링크)을 섞으면 링크 축이 갈린다 —
  // 이슈·댓글 그룹(협업 표면 사건)에 둔다.
  leave: ["LEAVE_REGISTERED", "LEAVE_CANCELED"],
};

/** 스누즈 가능 kind 5종(계약 §1 표의 O — 행동 요구형만. TASK_DUE_SOON은 Phase 3-W2 추가) */
export const SNOOZABLE_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  "TASK_ASSIGNED",
  "TASK_DUE_CHANGED",
  "HANDOVER_RECEIVED",
  "ISSUE_REPORTED",
  "TASK_DUE_SOON",
  // 접수 알림만 스누즈 대상이다 — sys_admin이 "나중에 처리"할 수 있는 행동 요구형이라
  // ISSUE_REPORTED와 같은 축이다. BUG_REPORT_RESOLVED·BUG_REPORT_STATUS_CHANGED는 작성자에게
  // 가는 결과 통지(행동 요구 없음)라 이 집합의 정의("행동 요구형만")에 들어가지 않는다.
  "BUG_REPORT_SUBMITTED",
]);

/**
 * notifications 1행. DOM 전역 `Notification`과 이름이 충돌해 App 접두를 둔다.
 * body는 memo·요약 원문을 담지 않는다(제약 — push 시점에 1줄 스냅샷만 저장).
 */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  /** '/board?task={id}' 형식 — 기존 딥링크 규약 재사용 */
  linkPath: string;
  /** 코얼레싱 누적 건수("새 댓글 N건") — 기본 1 */
  itemCount: number;
  /** ISO — null이면 미읽음 */
  readAt: string | null;
  /** ISO — 알림 스누즈(서버 영속, 슬롯 기록 스누즈와 별개 축) */
  snoozeUntil: string | null;
  createdAt: string;
}

// ── 버그 리포트 ─────────────────────────────────────────────────────────────
//
// bug_reports / bug_report_attachments — 사용자 제보와 sys_admin 처리(계약
// .omc/handoffs/bug_reports_contract.md §1·§2). 권한 축이 둘로 갈린다:
//  - 작성자는 **PENDING일 때만** 내용 수정·첨부 추가/삭제·리포트 삭제가 가능하다(RLS + 컬럼 가드).
//  - status·resolution·resolver_id·resolved_at은 sys_admin RPC(update_bug_report_status) 전용이다 —
//    직접 UPDATE는 컬럼 가드 트리거가 bug_report.field_locked로 막는다.

/** PENDING=대기중 · IN_PROGRESS=진행중 · RESOLVED=해결 (public.bug_report_status) */
export type BugReportStatus = "PENDING" | "IN_PROGRESS" | "RESOLVED";

/** bug_report_attachments 1행 — append-only(UPDATE 정책 없음, 교체 = 삭제 후 재업로드) */
export interface BugReportAttachment {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  /** Storage 오브젝트 키 {bug_report_id}/{uuid}_{filename} — 버킷명(`bug-files`) 미포함 */
  storagePath: string;
  createdAt: string;
}

/** bug_reports 1행 + 첨부 목록 */
export interface BugReport {
  id: string;
  reporterId: string;
  /** 표시명 조회 실패·범위 밖(profiles_select)이면 null — 화면이 "알 수 없음"으로 접는다 */
  reporterName: string | null;
  content: string;
  status: BugReportStatus;
  /** 해결내역(선택) — RESOLVED 전이에서만 채워지고, 다른 상태로 되돌리면 NULL로 초기화된다 */
  resolution: string | null;
  resolverId: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: BugReportAttachment[];
}

/** 공통 에러 — {domain}.{snake_case} 코드 체계 */
export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
