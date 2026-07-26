"use client";

// 소속 팀 전체의 tasks 구독을 한 번에 마운트하는 래퍼 (E5-D1).
//
// 왜 컴포넌트인가: 훅은 개수가 가변일 수 없다(렌더마다 호출 순서가 같아야 한다). 구독 대상이
// "내가 속한 팀 N개"로 늘어났으므로, 팀 하나당 훅 하나를 **렌더 축**으로 펴서 마운트한다.
// 자식은 DOM을 내지 않고 구독 수명만 갖는다.
//
// 채널 계약은 그대로다 — team-tasks:{teamId} 1팀 = 1채널(docs/06_api/01_conventions.md 4계층).
// 팀별로 채널을 나눠야 postgres_changes의 filter(team_id=eq.…)가 서버측에서 걸려,
// 소속되지 않은 팀의 이벤트가 애초에 오지 않는다.
//
// 구독 축이 **소속 팀(my_team_ids)** 인 이유: 이전에는 리딩 첫 팀(ledTeams[0])이었는데,
// MEMBER는 리딩 팀이 없어 teamId가 null이 되고 구독 자체가 서지 않았다 — 팀장이 할당한
// 태스크가 팀원 화면에 새로고침 전까지 나타나지 않는 원인이었다(GATE-E5 ④).
// 실사용 소속은 보통 1팀이라 채널 수는 사실상 1개다.

import { useRealtimeTeamTasks } from "./teamTasks";

/** 팀 1개분 구독 수명 — 렌더 결과는 없다 */
function TeamTasksChannel({ teamId }: { teamId: string }) {
  useRealtimeTeamTasks(teamId);
  return null;
}

/**
 * 소속 팀 목록만큼 구독을 마운트한다.
 *
 * key가 teamId라 멤버십이 실제로 바뀔 때만 채널이 붙고 떨어진다 — 배열 참조가 매 렌더
 * 새로 만들어져도 재구독이 일어나지 않는다(채널 수명은 useRealtimeChannel의 name 기준).
 */
export function TeamTasksSubscriptions({ teamIds }: { teamIds: string[] }) {
  return (
    <>
      {teamIds.map((teamId) => (
        <TeamTasksChannel key={teamId} teamId={teamId} />
      ))}
    </>
  );
}
