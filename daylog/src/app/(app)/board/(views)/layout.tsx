"use client";

// /board 허브 셸 (W3a · design_w0_gantt_e2e.md §2) — 칸반·간트·WBS 3뷰가 공유하는 것들을
// 이 layout이 소유한다. URL이 곧 탭 상태다(route group이라 경로에는 나타나지 않는다).
//  - PageHeader(경로별 제목) + BoardTabs + 담당자 필터 칩(BoardHubProvider — 탭 전환에도 유지)
//  - 팀 tasks Realtime 구독(TeamTasksSubscriptions — W1b BoardRealtimeMount에서 이관.
//    탭을 오가도 채널이 재생성되지 않는다. 캐시 결합은 무효화만 — DELETE 이벤트 RLS 미적용)
//  - 태스크 추가 버튼 + TaskCreateDialog(3뷰 어디서든 생성 가능)
//  - **태스크 상세 다이얼로그**(TaskDetailDialog) — 상세가 라우트에서 제자리 팝업으로
//    바뀌면서(UI 원칙 5) 3뷰가 공유하는 열림 상태를 이 셸이 렌더한다.
//    구 `/board/[id]`는 `?task=<id>` 딥링크로 리다이렉트되어 여기로 합류한다.

import { Suspense, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { BoardTabs } from "@/components/board/BoardTabs";
import {
  BoardAssigneeFilter,
  BoardHubProvider,
  useBoardHub,
} from "@/components/board/BoardHubFilter";
import { TaskCreateDialog } from "@/components/board/TaskCreateDialog";
import { TaskDetailDialog } from "@/components/board/TaskDetailView";
import { useTaskCreateTeams } from "@/components/board/useTaskCreateTeams";
import { useTeamRole } from "@/components/team/useTeamRole";
import { TeamTasksSubscriptions } from "@/lib/realtime";

const HUB_HEADER = {
  kanban: {
    title: "칸반보드",
    description: "드래그로 태스크의 상태와 순서를 관리하세요",
  },
  gantt: {
    title: "간트차트",
    description: "태스크 기간을 한눈에 보고 드래그로 조정하세요",
  },
  wbs: {
    title: "WBS",
    description: "태스크를 계층 구조로 분해해 관리하세요",
  },
} as const;

function headerFor(pathname: string) {
  if (pathname.startsWith("/board/gantt")) return HUB_HEADER.gantt;
  if (pathname.startsWith("/board/wbs")) return HUB_HEADER.wbs;
  return HUB_HEADER.kanban;
}

function BoardHubShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  /**
   * 구독 대상 = **내가 속한 모든 팀**(my_team_ids 축, MEMBER 포함) — E5-D1.
   *
   * 예전에는 담당자 필터와 같은 리딩 첫 팀(ledTeams[0])을 썼는데, MEMBER는 리딩 팀이 없어
   * teamId가 null이 되고 구독이 아예 서지 않았다. 그래서 팀장이 할당한 태스크가 팀원 화면에
   * 새로고침 전까지 나타나지 않았다(GATE-E5 ④). 필터 칩은 리더 기능이라 ledTeams 축 그대로고,
   * **구독 축만** 넓힌다 — 내 보드에 뜨는 태스크의 범위가 곧 소속 팀 범위이기 때문이다.
   */
  const { allTeams } = useTeamRole();
  const teamIds = useMemo(() => allTeams.map((t) => t.id), [allTeams]);

  /**
   * 생성 표면은 리더·admin에게만 낸다 — RLS tasks_insert가 팀원의 INSERT를 정책 단계에서
   * 거부하므로(board.create_forbidden) 버튼을 보여 주면 누를 때마다 실패 토스트만 뜬다.
   */
  const { canCreate } = useTaskCreateTeams();
  const { openTaskId, openTask, closeTask } = useBoardHub();

  const [createOpen, setCreateOpen] = useState(false);
  const header = headerFor(pathname);

  return (
    /* 허브 셸도 flex 사슬의 일부다 (QM-11) — 헤더·탭·필터가 쓰고 남은 높이를
       children(칸반·간트·WBS)이 flex-1로 받아 내부 스크롤한다 */
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <TeamTasksSubscriptions teamIds={teamIds} />
      <PageHeader
        title={header.title}
        description={header.description}
        actions={
          canCreate ? (
            <Button icon="add" onClick={() => setCreateOpen(true)}>
              태스크 추가
            </Button>
          ) : undefined
        }
      />
      <BoardTabs />
      <BoardAssigneeFilter />
      {children}
      {/* 조건부 마운트 — 폼 초기화를 이펙트가 아니라 마운트로 처리한다(LeaveDialog와 동일 계약) */}
      {createOpen && (
        <TaskCreateDialog
          onClose={() => setCreateOpen(false)}
          onCreated={openTask}
        />
      )}
      {/* 제자리 상세(UI 원칙 5) — 라우트 이동 대신 같은 화면 위에 띄운다 */}
      <TaskDetailDialog
        taskId={openTaskId}
        onClose={closeTask}
        onOpenTask={openTask}
      />
    </div>
  );
}

export default function BoardViewsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    /* BoardHubProvider가 `?task=` 딥링크를 useSearchParams로 읽는다 — 프리렌더 시
       Suspense 경계 밖이면 빌드가 막히므로 여기서 감싼다(timetable/page.tsx 선례) */
    <Suspense fallback={null}>
      <BoardHubProvider>
        <BoardHubShell>{children}</BoardHubShell>
      </BoardHubProvider>
    </Suspense>
  );
}
