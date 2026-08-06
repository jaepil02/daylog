"use client";

// /board 허브 공통 담당자 필터 (F-TEAM-06, 리더 전용) — W3에서 BoardView 로컬 상태를
// 허브 layout 소유로 승급했다. 칸반·간트·WBS 3뷰가 같은 선택 상태를 공유하고 탭 전환에도
// 유지된다(07_screen/08 비고 — "선택 상태는 탭 전환 시에도 유지"). 필터는 이미 로드된
// tasks의 클라이언트 필터링이라 추가 쿼리가 없다.
//
// **담당자 후보**의 팀 축은 useTeamMemberOptions와 동일한 리딩 첫 팀 단일 축이다(ledTeams[0]) —
// 담당자 필터는 리더가 팀원을 골라 보는 기능이라 리딩 팀 기준이 맞다.
//
// 그 위에 예고대로 **팀 선택 상태 하나를 이 컨텍스트에 더했다**(teamFilter, 2026-08-06).
// 다만 후보 축은 리딩 팀도 소속 팀도 아닌 **로드된 태스크의 team_id 집합**이다 — 팀 없는
// admin(설계상 정상 상태)도 필터를 쓸 수 있어야 하기 때문이다(BoardTeamFilter 주석 참조).
//
// **Realtime 구독은 이 축을 쓰지 않는다**(E5-D1) — 구독은 소속 팀 전체(my_team_ids)라야
// MEMBER도 수신한다. 허브 layout이 useTeamRole().allTeams에서 따로 도출한다.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Chip } from "@/components/ui/Chip";
import {
  useTeamMemberOptions,
  type TeamMemberOption,
} from "@/components/team/useTeamMemberOptions";
import { useTeamNames } from "@/lib/data/displayNames";
import { useProjects, useTasks } from "@/lib/data/queries";
import "./BoardView.css"; // .board-filter — 칸반 시절 스타일 재사용(칩 행)

export interface BoardHubState {
  /** 담당자 필터 — null이면 전체 */
  assigneeFilter: string | null;
  setAssigneeFilter: (userId: string | null) => void;
  members: TeamMemberOption[];
  isLeader: boolean;
  /**
   * 프로젝트 필터(D-30) — null=전체, "none"=미배정(project_id NULL)만, uuid=그 프로젝트.
   * 담당자 필터와 달리 **리더 게이트가 없다**(BoardProjectFilter 참조) — 프로젝트는 팀 소속과
   * 무관한 전사 공용 실행 축이라 전원이 자신이 보는 태스크를 프로젝트로 좁혀 볼 수 있어야 한다.
   * "미배정" 센티널을 둔 이유: project_id가 NULL인 태스크(사내·간접 업무, 0720 주석)만 따로
   * 보고 싶은 수요가 실무적으로 있다 — null(전체)과 구분되는 별도 값이 필요하다.
   */
  projectFilter: string | null;
  setProjectFilter: (projectId: string | null) => void;
  /**
   * 팀 필터 — null=전체, uuid=그 팀. 프로젝트 필터와 같이 **게이트가 없다**
   * (BoardTeamFilter 참조 — 내가 이미 보는 태스크를 좁히는 기능이라 권한과 무관하다).
   *
   * 프로젝트 필터의 "none"(미배정)에 해당하는 센티널을 두지 않는 이유: tasks.team_id는
   * **NOT NULL**이라 팀 미배정 태스크가 존재할 수 없다(db_migration/0040_tasks_team_required_fix.sql
   * — 라이브 information_schema 실측 `is_nullable = NO`, 2026-08-06). 고를 수 없는 칩이 된다.
   */
  teamFilter: string | null;
  setTeamFilter: (teamId: string | null) => void;
  /**
   * 제자리 상세로 열린 태스크 — null이면 닫힘 (UI 원칙 5: 네비에 없는 화면으로
   * 라우트 이동하지 않는다). **URL 쿼리 `?task=`에서 파생**되므로 3뷰가 자동으로
   * 같은 값을 보고, 새로고침·뒤로가기·딥링크가 그대로 보전된다.
   */
  openTaskId: string | null;
  openTask: (taskId: string) => void;
  closeTask: () => void;
}

const BoardHubContext = createContext<BoardHubState | null>(null);

export function BoardHubProvider({ children }: { children: ReactNode }) {
  const { members, isLeader } = useTeamMemberOptions();
  const [assigneeFilter, setAssigneeFilter] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [teamFilter, setTeamFilter] = useState<string | null>(null);

  /**
   * 상세 열림 상태의 **정본은 URL 쿼리 `?task=<id>` 하나다**
   * (docs/07_screen/08_board_tasks.md — 라우트 전환이 아니라 쿼리 동기화).
   * 로컬 state를 함께 두지 않는 이유: 두 정본이 생기면 새로고침·뒤로가기에서
   * 어긋난다. URL만 읽으면 딥링크·새로고침·뒤로가기가 공짜로 보전된다.
   *
   * 들어오는 입구는 셋이다 — 구 `/board/[id]` 북마크(리다이렉트 스텁),
   * 소유 밖 화면(효율 표·대시보드)의 `/board?task=`, 그리고 3뷰 안의 카드 클릭.
   *
   * **경로는 현재 탭을 유지한다**(`/board`·`/board/gantt`·`/board/wbs` + `?task=`).
   * 허브 경로 하나로 통일하면 간트에서 연 순간 칸반으로 튀어 보던 뷰가 바뀐다 —
   * 탭 상태도 URL이 정본이기 때문이다. 규약(`?task=`)은 어느 탭에서든 동일하고,
   * 외부에서 들어오는 정본 진입 URL만 기본 탭인 `/board?task={id}`로 고정한다.
   */
  const router = useRouter();
  const pathname = usePathname();
  const openTaskId = useSearchParams().get("task");

  /** 열기는 push — 뒤로가기가 곧 "닫기"가 된다 */
  const openTask = useCallback(
    (taskId: string) => {
      router.push(`${pathname}?task=${encodeURIComponent(taskId)}`);
    },
    [pathname, router],
  );

  /**
   * 닫기는 replace — 열린 URL을 히스토리에 남기지 않는다.
   * push로 닫으면 뒤로가기가 방금 닫은 다이얼로그를 도로 열어 사용자가 갇힌다.
   */
  const closeTask = useCallback(() => {
    router.replace(pathname);
  }, [pathname, router]);

  const value = useMemo<BoardHubState>(
    () => ({
      assigneeFilter,
      setAssigneeFilter,
      members,
      isLeader,
      projectFilter,
      setProjectFilter,
      teamFilter,
      setTeamFilter,
      openTaskId,
      openTask,
      closeTask,
    }),
    [
      assigneeFilter,
      members,
      isLeader,
      projectFilter,
      teamFilter,
      openTaskId,
      openTask,
      closeTask,
    ],
  );
  return (
    <BoardHubContext.Provider value={value}>
      {children}
    </BoardHubContext.Provider>
  );
}

export function useBoardHub(): BoardHubState {
  const ctx = useContext(BoardHubContext);
  if (!ctx) {
    throw new Error(
      "useBoardHub는 BoardHubProvider((views)/layout) 내부에서만 사용할 수 있습니다.",
    );
  }
  return ctx;
}

/**
 * 담당자 필터 칩 행 — 비리더에게는 렌더 자체를 생략한다(오류 표시가 아님).
 *
 * **이 컴포넌트가 프로젝트 필터도 함께 그린다**(D-30, 2026-08-02) — 허브 셸
 * ((views)/layout.tsx)이 필터 칩 자리에 이 컴포넌트 하나만 부르고, layout.tsx는 이번
 * 프로젝트 축 웨이브의 수정 대상이 아니다. 두 필터는 게이트가 다르므로(담당자=리더 전용,
 * 프로젝트=전원) 이름은 그대로 두되 본문에서 담당자 칩 블록만 조건부로 감싸고
 * BoardProjectFilter는 항상(프로젝트가 있으면) 그린다.
 *
 * **팀 필터(BoardTeamFilter)도 같은 자리에 붙는다**(2026-08-06) — 같은 이유다. layout.tsx는
 * 이번 팀 축 웨이브의 수정 대상이 아니므로 칩 행을 여기서 늘린다.
 */
export function BoardAssigneeFilter() {
  const { assigneeFilter, setAssigneeFilter, members, isLeader } =
    useBoardHub();
  const showAssignee = isLeader && members.length > 0;
  return (
    // 두 필터 행이 함께 뜰 때 붙어 보이지 않도록 세로 gap을 준다(.board-filter 자체에는
    // 상하 여백이 없다 — 원래 한 줄만 그리던 자리였다).
    <div className="flex flex-col gap-2">
      {showAssignee && (
        <div className="board-filter" role="group" aria-label="담당자 필터">
          <Chip
            icon="group"
            selected={assigneeFilter === null}
            onClick={() => setAssigneeFilter(null)}
          >
            전체
          </Chip>
          {members.map((m) => (
            <Chip
              key={m.userId}
              selected={assigneeFilter === m.userId}
              onClick={() =>
                setAssigneeFilter(assigneeFilter === m.userId ? null : m.userId)
              }
            >
              {m.displayName}
            </Chip>
          ))}
        </div>
      )}
      <BoardProjectFilter />
      <BoardTeamFilter />
    </div>
  );
}

/**
 * 프로젝트 필터 칩 행(D-30) — **담당자 필터와 달리 리더 게이트가 없다**. 프로젝트는
 * team_members와 완전 독립인 실행 축(0700 주석 ①)이라 소속 팀·리더 여부와 무관하게
 * 전원이 자신이 보는 태스크를 프로젝트로 좁혀 볼 수 있어야 맞다.
 *
 * "전체"·"미배정" 두 센티널 칩 + 프로젝트별 칩. 상태 구분 없이(ACTIVE·PLANNED·ON_HOLD·
 * CLOSED 전부) 후보로 낸다 — 필터는 "보이는 것을 좁히는" 기능이라 CLOSED 프로젝트에
 * 남아 있는 과거 태스크도 찾아볼 수 있어야 한다(TaskCreateDialog의 배정 후보와는
 * 다른 축 — 거긴 "새로 배정할 수 있는" 프로젝트만 보여준다).
 */
export function BoardProjectFilter() {
  const { projectFilter, setProjectFilter } = useBoardHub();
  const { data: projects } = useProjects();
  const candidates = projects ?? [];
  if (candidates.length === 0) return null;
  return (
    <div className="board-filter" role="group" aria-label="프로젝트 필터">
      <Chip
        icon="workspaces"
        selected={projectFilter === null}
        onClick={() => setProjectFilter(null)}
      >
        전체
      </Chip>
      <Chip
        selected={projectFilter === "none"}
        onClick={() =>
          setProjectFilter(projectFilter === "none" ? null : "none")
        }
      >
        미배정
      </Chip>
      {candidates.map((p) => (
        <Chip
          key={p.id}
          selected={projectFilter === p.id}
          onClick={() =>
            setProjectFilter(projectFilter === p.id ? null : p.id)
          }
        >
          {p.code} · {p.name}
        </Chip>
      ))}
    </div>
  );
}

/**
 * 팀 필터 칩 행(2026-08-06) — 프로젝트 필터와 같이 **역할 게이트가 없다**. 팀 필터는
 * "내가 이미 보고 있는 태스크를 좁히는" 기능이라 권한 축과 무관하고, 좁힐 대상은 RLS가
 * 이미 정해 놓았다.
 *
 * **후보를 useTeamRole().allTeams(내 소속 팀)에서 뽑지 않는 이유**가 이 컴포넌트의 핵심이다.
 * 팀에 소속되지 않은 admin은 전사 태스크를 보면서도 allTeams가 비어 필터를 아예 못 쓴다 —
 * 그리고 팀 없는 admin은 설계상 정상 상태다(docs/02_features/12_permission_matrix.md —
 * ADMIN 권한 범위는 팀 스코프가 아니라 전역이다). 그래서 후보는 **실제로 로드된 태스크의
 * team_id 집합**에서 도출하고, 이름만 useTeamNames가 따로 채운다. 반대 방향의 이점도 있다 —
 * 소속돼 있지만 그 팀 태스크가 화면에 하나도 없는 팀은 후보에서 빠져 빈 칩이 생기지 않는다.
 *
 * **후보의 원천은 필터 이전의 useTasks 전건이다.** 필터가 적용된 목록에서 뽑으면 팀을 하나
 * 고른 순간 후보가 그 팀 하나로 줄어, 다른 팀으로 옮겨 갈 칩이 사라지고 "전체"로만 되돌릴 수
 * 있게 된다. 추가 왕복은 사실상 없다 — 칸반·간트가 같은 qk.tasks 캐시를 쓰고(WBS만 별도
 * qk.wbsTree), 탭을 오가도 재조회되지 않는다.
 *
 * **이름이 해석되지 않은 팀은 칩을 그리지 않는다.** teams_select가 `id ∈ my_team_ids() |
 * is_admin()`이라, 내가 리딩하는 팀의 팀원이 **다른 팀**에도 속해 있으면 그쪽 팀 태스크는
 * 보이지만 팀 이름은 못 읽는 조합이 실제로 성립한다. 이때 "이름 확인 불가" 칩을 내지 않는
 * 근거는 BoardProjectFilter의 판정과 같다 — 저쪽도 읽을 수 있는 projects만 후보로 낸다.
 * 코드베이스의 "알 수 없음"·"미지정" 폴백(WbsView·TaskIssueSection·gantt-adapter)은 전부
 * **이미 그려야 하는 행의 표시 셀**용이지 고를 수 있는 선택지를 만드는 자리가 아니다.
 * 이름 없는 칩은 무엇을 거르는지 알 수 없고, 그런 팀이 둘이면 구분 불가능한 칩이 둘 생긴다.
 */
export function BoardTeamFilter() {
  const { teamFilter, setTeamFilter } = useBoardHub();
  const tasks = useTasks();

  /** 해석 훅의 캐시 키가 되는 배열 — 태스크가 갱신돼도 집합이 같으면 재조회하지 않게 안정화 */
  const teamIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tasks ?? []) ids.add(t.teamId);
    return [...ids].sort();
  }, [tasks]);

  const teamNames = useTeamNames(teamIds);

  const candidates = useMemo(() => {
    if (!teamNames) return [];
    return teamIds
      .flatMap((id) => {
        const name = teamNames.get(id);
        return name ? [{ id, name }] : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }, [teamIds, teamNames]);

  // 후보가 없을 때만 숨긴다 — **하나뿐이어도 그린다.**
  // 종전에는 `< 2`로 잘라 냈으나(선택지가 하나면 "전체"와 결과가 같다는 논리) 형제 필터 둘의
  // 판정과 어긋났다: BoardProjectFilter는 프로젝트가 1개여도 칩을 내고, 담당자 필터도 팀원이
  // 1명이면 그대로 낸다. 그 결과 팀이 하나인 조직에서는 팀 필터만 통째로 사라져 "만들지 않은
  // 기능"으로 읽혔다(2026-08-06 실측 — 팀 1개 환경에서 담당자·프로젝트 행만 렌더).
  // 칩 하나가 주는 정보("이 화면의 태스크는 전부 이 팀이다")도 그 자체로 읽을 값이 있다.
  if (candidates.length === 0) return null;

  return (
    // 아이콘은 diversity_3 — 앱 전역의 팀 아이콘은 groups지만(사이드바 /team·TeamView),
    // 바로 위 담당자 칩이 group이라 18px에서 groups/group이 사실상 구별되지 않는다.
    // 세 칩 행을 한눈에 가르는 쪽을 택했다.
    <div className="board-filter" role="group" aria-label="팀 필터">
      <Chip
        icon="diversity_3"
        selected={teamFilter === null}
        onClick={() => setTeamFilter(null)}
      >
        전체
      </Chip>
      {candidates.map((t) => (
        <Chip
          key={t.id}
          selected={teamFilter === t.id}
          onClick={() => setTeamFilter(teamFilter === t.id ? null : t.id)}
        >
          {t.name}
        </Chip>
      ))}
    </div>
  );
}
