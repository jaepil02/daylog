"use client";

// 팀원 현황 테이블 (docs/07_screen/12_team.md F-TEAM-04·F-EFF-11).
//
// **하이브리드 구성**(port_contract 확정 3건 ②):
//   · 기간 무관 축(GROUP BY 파동) — 표시명·이메일·역할·근무시간·최근 기록일·미해결 이슈·미완료 태스크
//   · 현재 스냅샷 축(team_overview RPC 1회) — 효율 점수·등급·마감 초과 태스크·오늘 휴가
// team_overview에는 **기간 인자가 없다**(당월 1일~오늘 고정). 그래서 이 표에는 기간 피커를
// 걸지 않고, 기간별 조회는 팀원 드릴다운(member_summary)이 담당한다 — 값이 바뀌지 않는데
// 바뀐 줄 알게 만드는 컨트롤을 두지 않는다.
//
// 역할 셀렉트는 행 인라인이며 ADMIN 전용이다. **선택지는 LEADER·MEMBER 둘뿐**이다 —
// DB enum user_role이 그 둘이고 admin은 profiles.is_admin 전역 플래그라 team_members에
// 저장되지 않는다(ADMIN을 보내면 22P02로 떨어진다). 표시는 실효 역할로 하되 쓰기는 두 값만 쓴다.

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { useToast } from "@/components/ui/Toast";
import {
  updateMemberRole,
  type TeamMemberRole,
} from "@/lib/data/mutations/team";
import { TEAM_PERIOD_DAYS } from "@/lib/data/queries";
import { formatDateKo } from "@/lib/time";
import {
  USER_ROLE_LABEL,
  type EfficiencyGrade,
  type TeamMemberRow,
  type UserRole,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { teamErrorMessage } from "./errors";
import { MetricDialog, type MetricTarget } from "./MetricDialog";
import { MemberProfileDialog, RemoveMemberDialog } from "./TeamDialogs";

type SortKey =
  | "displayName"
  | "email"
  | "role"
  | "workStart"
  | "lastLoggedOn"
  | "openIssueCount"
  | "openTaskCount"
  | "overdueTaskCount"
  | "score"
  | "leaveDays";

interface ColumnDef {
  key: SortKey;
  label: string;
  /** 수치 열 — 우측 정렬 */
  numeric?: boolean;
}

const COLUMNS: ColumnDef[] = [
  { key: "displayName", label: "표시명" },
  { key: "email", label: "이메일" },
  { key: "role", label: "역할" },
  { key: "workStart", label: "근무시간" },
  { key: "lastLoggedOn", label: "최근 기록일" },
  { key: "openIssueCount", label: "미해결 이슈", numeric: true },
  { key: "openTaskCount", label: "미완료 태스크", numeric: true },
  { key: "overdueTaskCount", label: "마감 초과", numeric: true },
  { key: "score", label: "효율(현재)", numeric: true },
  // 휴가만 기간 의존 축이며 기간은 lib 기본값(최근 N일) 고정이다 — 표에 피커가 없기 때문이다
  { key: "leaveDays", label: `휴가(최근 ${TEAM_PERIOD_DAYS}일)`, numeric: true },
];

/** team_members에 실제로 쓸 수 있는 역할 — DB enum user_role(LEADER|MEMBER)과 1:1 */
const ASSIGNABLE_ROLES: TeamMemberRole[] = ["LEADER", "MEMBER"];

const ROLE_RANK: Record<UserRole, number> = { MEMBER: 1, LEADER: 2, ADMIN: 3 };

const ROLE_BADGE: Record<UserRole, "primary" | "secondary" | "neutral"> = {
  ADMIN: "primary",
  LEADER: "secondary",
  MEMBER: "neutral",
};

/** 등급 색 — 문자와 점수를 함께 표기하므로 색은 보조 축이다 */
const GRADE_BADGE: Record<
  EfficiencyGrade,
  "success" | "primary" | "warning" | "error"
> = {
  A: "success",
  B: "primary",
  C: "warning",
  D: "error",
};

/** null은 방향과 무관하게 항상 뒤로 보낸다 — "기록 없음"이 상위로 올라오면 정렬이 무의미하다 */
function compare(a: TeamMemberRow, b: TeamMemberRow, key: SortKey): number {
  switch (key) {
    case "role":
      return ROLE_RANK[b.role] - ROLE_RANK[a.role];
    case "openIssueCount":
    case "openTaskCount":
    case "overdueTaskCount":
    case "leaveDays":
      return a[key] - b[key];
    case "score": {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return a.score - b.score;
    }
    case "lastLoggedOn": {
      if (a.lastLoggedOn === null && b.lastLoggedOn === null) return 0;
      if (a.lastLoggedOn === null) return 1;
      if (b.lastLoggedOn === null) return -1;
      return a.lastLoggedOn.localeCompare(b.lastLoggedOn);
    }
    default:
      return String(a[key]).localeCompare(String(b[key]), "ko");
  }
}

function formatDays(days: number): string {
  return `${Number.isInteger(days) ? days : days.toFixed(1)}일`;
}

interface TeamMemberTableProps {
  teamId: string;
  members: TeamMemberRow[];
  isAdmin: boolean;
  onOpenMember: (member: TeamMemberRow) => void;
}

export function TeamMemberTable({
  teamId,
  members,
  isAdmin,
  onOpenMember,
}: TeamMemberTableProps) {
  const toast = useToast();
  const [sortKey, setSortKey] = useState<SortKey>("displayName");
  const [asc, setAsc] = useState(true);
  /** 역할 변경 중인 user_id — 왕복 동안 셀렉트를 잠근다 */
  const [pendingRole, setPendingRole] = useState<string | null>(null);
  const [profileTarget, setProfileTarget] = useState<TeamMemberRow | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamMemberRow | null>(null);
  /** 지표 상세 팝업 대상 — 행 클릭(드릴다운 드로어)과 별도 상태다(동시 오픈 금지) */
  const [metricTarget, setMetricTarget] = useState<MetricTarget | null>(null);

  const openMetric = (member: TeamMemberRow, kind: MetricTarget["kind"]) => {
    setMetricTarget({ teamId, member, kind });
  };

  const sorted = useMemo(() => {
    const rows = [...members];
    rows.sort((a, b) => {
      const base = compare(a, b, sortKey);
      // 동률은 표시명으로 tie-break — 없으면 렌더마다 행 순서가 뒤바뀐다(비결정 정렬 금지)
      const resolved = base !== 0 ? base : a.displayName.localeCompare(b.displayName, "ko");
      return asc ? resolved : -resolved;
    });
    return rows;
  }, [members, sortKey, asc]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) setAsc((v) => !v);
    else {
      setSortKey(key);
      setAsc(true);
    }
  };

  const changeRole = async (
    member: TeamMemberRow,
    role: TeamMemberRole,
  ) => {
    if (role === member.role) return;
    setPendingRole(member.userId);
    try {
      await updateMemberRole({ teamId, userId: member.userId, role });
      toast.success(
        `${member.displayName}님의 역할을 '${USER_ROLE_LABEL[role]}'(으)로 변경했습니다.`,
      );
    } catch (err) {
      // 마지막 ADMIN 강등은 DB 가드가 거부한다 — 사유를 함께 보여 준다
      const message = teamErrorMessage(err);
      if (message) toast.error(message);
      else toast.apiError(err);
    } finally {
      setPendingRole(null);
    }
  };

  return (
    <>
      {/* 총 팀원 수 — 직원 관리의 카운트와 같은 규약(role=status로 변화를 알린다) */}
      <p className="team-table__meta" role="status">
        총 <strong>{members.length}</strong>명
        <span className="team-table__meta-sub">
          {" "}
          · 리더 {members.filter((m) => m.role === "LEADER").length} · 팀원{" "}
          {members.filter((m) => m.role === "MEMBER").length}
        </span>
      </p>
      {/* 표 본문만 스크롤을 소유한다(UI/UX 원칙 2) — 헤더 행은 sticky로 남는다 */}
      <div className="team-table__scroll">
        <table className="team-table">
          <caption className="sr-only">
            팀원 현황 — 표시명·이메일·역할·근무시간·최근 기록일·미해결 이슈 수·미완료
            태스크 수·마감 초과 태스크 수·현재 효율 점수와 등급·기간 내 휴가일 수
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    sortKey === col.key
                      ? asc
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className={cn(col.numeric && "team-table__cell--num")}
                >
                  <button
                    type="button"
                    className="team-table__sort"
                    onClick={() => toggleSort(col.key)}
                  >
                    {col.label}
                    <Icon
                      name={
                        sortKey === col.key
                          ? asc
                            ? "arrow_upward"
                            : "arrow_downward"
                          : "unfold_more"
                      }
                      size={14}
                      className={cn(
                        "team-table__sort-icon",
                        sortKey === col.key && "team-table__sort-icon--active",
                      )}
                    />
                  </button>
                </th>
              ))}
              {isAdmin && (
                <th scope="col" className="team-table__cell--actions">
                  관리
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sorted.map((member) => (
              <tr
                key={member.userId}
                tabIndex={0}
                className="team-table__row"
                aria-label={`${member.displayName} 상세 보기`}
                onClick={() => onOpenMember(member)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenMember(member);
                  }
                }}
              >
                <td>
                  <span className="team-table__name">
                    <span className="team-table__avatar" aria-hidden>
                      {member.displayName.slice(0, 1)}
                    </span>
                    {member.displayName}
                    {/* 오늘 휴가는 이름 옆 뱃지다 — 열을 하나 더 늘리는 대신 시선이 먼저 닿는 자리에 붙인다 */}
                    {member.onLeaveToday && (
                      <Badge variant="secondary" icon="beach_access">
                        오늘 휴가
                      </Badge>
                    )}
                  </span>
                </td>
                <td className="team-table__email">{member.email}</td>
                <td onClick={(e) => e.stopPropagation()}>
                  {isAdmin ? (
                    <select
                      className="team-table__role-select"
                      aria-label={`${member.displayName} 역할`}
                      value={member.role === "ADMIN" ? "LEADER" : member.role}
                      disabled={pendingRole === member.userId}
                      onChange={(e) =>
                        void changeRole(
                          member,
                          e.target.value as TeamMemberRole,
                        )
                      }
                    >
                      {ASSIGNABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {USER_ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge variant={ROLE_BADGE[member.role]}>
                      {USER_ROLE_LABEL[member.role]}
                    </Badge>
                  )}
                </td>
                <td className="team-table__work">
                  {member.workStart}~{member.workEnd}
                </td>
                <td>
                  {member.lastLoggedOn ? (
                    formatDateKo(member.lastLoggedOn, false)
                  ) : (
                    <span className="team-table__muted">기록 없음</span>
                  )}
                </td>
                <td className="team-table__cell--num">
                  {member.openIssueCount > 0 ? (
                    <button
                      type="button"
                      className={cn("team-table__metric", "team-table__metric--badge")}
                      aria-label={`${member.displayName} 미해결 이슈 ${member.openIssueCount}건 상세`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openMetric(member, "issues");
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <Badge variant="warning" icon="warning">
                        {member.openIssueCount}
                      </Badge>
                    </button>
                  ) : (
                    <span className="team-table__muted">0</span>
                  )}
                </td>
                <td className="team-table__cell--num">
                  {member.openTaskCount > 0 ? (
                    <button
                      type="button"
                      className={cn("team-table__metric", "team-table__metric--plain")}
                      aria-label={`${member.displayName} 미완료 태스크 ${member.openTaskCount}건 상세`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openMetric(member, "tasks");
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {member.openTaskCount}
                    </button>
                  ) : (
                    <span className="team-table__muted">0</span>
                  )}
                </td>
                <td className="team-table__cell--num">
                  {member.overdueTaskCount > 0 ? (
                    <button
                      type="button"
                      className={cn("team-table__metric", "team-table__metric--badge")}
                      aria-label={`${member.displayName} 마감 초과 태스크 ${member.overdueTaskCount}건 상세`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openMetric(member, "overdue");
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <Badge variant="error" icon="event_busy">
                        {member.overdueTaskCount}
                      </Badge>
                    </button>
                  ) : (
                    <span className="team-table__muted">0</span>
                  )}
                </td>
                <td className="team-table__cell--num">
                  {member.score === null ? (
                    <span className="team-table__muted" title="표본 부족">
                      —
                    </span>
                  ) : (
                    <span className="team-table__score">
                      {member.score.toFixed(1)}
                      {member.grade && (
                        <Badge variant={GRADE_BADGE[member.grade]}>
                          {member.grade}
                        </Badge>
                      )}
                    </span>
                  )}
                </td>
                <td className="team-table__cell--num">
                  {member.leaveDays > 0 ? (
                    <button
                      type="button"
                      className={cn("team-table__metric", "team-table__metric--plain")}
                      aria-label={`${member.displayName} 휴가 ${formatDays(member.leaveDays)} 상세`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openMetric(member, "leaves");
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {formatDays(member.leaveDays)}
                    </button>
                  ) : (
                    <span className="team-table__muted">0일</span>
                  )}
                </td>
                {isAdmin && (
                  <td
                    className="team-table__cell--actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconButton
                      icon="manage_accounts"
                      label={`${member.displayName} 프로필 수정`}
                      size="sm"
                      onClick={() => setProfileTarget(member)}
                    />
                    <IconButton
                      icon="person_remove"
                      label={`${member.displayName} 제명`}
                      size="sm"
                      onClick={() => setRemoveTarget(member)}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* isAdmin 분기 밖 — 리더도 지표 상세를 봐야 한다 */}
      <MetricDialog
        target={metricTarget}
        onClose={() => setMetricTarget(null)}
      />

      {isAdmin && (
        <>
          <MemberProfileDialog
            member={profileTarget}
            onClose={() => setProfileTarget(null)}
          />
          <RemoveMemberDialog
            teamId={teamId}
            member={removeTarget}
            onClose={() => setRemoveTarget(null)}
          />
        </>
      )}
    </>
  );
}
