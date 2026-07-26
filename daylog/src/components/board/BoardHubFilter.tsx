"use client";

// /board 허브 공통 담당자 필터 (F-TEAM-06, 리더 전용) — W3에서 BoardView 로컬 상태를
// 허브 layout 소유로 승급했다. 칸반·간트·WBS 3뷰가 같은 선택 상태를 공유하고 탭 전환에도
// 유지된다(07_screen/08 비고 — "선택 상태는 탭 전환 시에도 유지"). 필터는 이미 로드된
// tasks의 클라이언트 필터링이라 추가 쿼리가 없다.
//
// 팀 축은 useTeamMemberOptions와 동일한 **리딩 첫 팀 단일 축**이다(ledTeams[0]) —
// 필터는 리더가 팀원을 골라 보는 기능이라 리딩 팀 기준이 맞다. 복수 리딩 팀의 팀 선택 UI는
// 이 컨텍스트에 상태 하나를 추가하는 것으로 확장한다(이번 웨이브 범위 밖 — 재량 보류).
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
import "./BoardView.css"; // .board-filter — 칸반 시절 스타일 재사용(칩 행)

export interface BoardHubState {
  /** 담당자 필터 — null이면 전체 */
  assigneeFilter: string | null;
  setAssigneeFilter: (userId: string | null) => void;
  members: TeamMemberOption[];
  isLeader: boolean;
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
      openTaskId,
      openTask,
      closeTask,
    }),
    [assigneeFilter, members, isLeader, openTaskId, openTask, closeTask],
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

/** 담당자 필터 칩 행 — 비리더에게는 렌더 자체를 생략한다(오류 표시가 아님) */
export function BoardAssigneeFilter() {
  const { assigneeFilter, setAssigneeFilter, members, isLeader } =
    useBoardHub();
  if (!isLeader || members.length === 0) return null;
  return (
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
  );
}
