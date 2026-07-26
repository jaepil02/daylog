// Realtime 구독 공개 표면 — 소비처는 이 모듈만 임포트한다.
//
// 채널 규약(docs/06_api/01_conventions.md 4계층)
//  | 훅                         | 채널                 | 캐시 결합                       | 소비 위치           |
//  |----------------------------|----------------------|--------------------------------|---------------------|
//  | useRealtimeTeamTasks       | team-tasks:{teamId}  | 무효화만(DELETE RLS 미적용)     | 팀별 구독 1개 단위   |
//
// /board 허브 layout은 팀 하나가 아니라 **소속 팀 전체**를 구독한다(E5-D1) —
// TeamTasksSubscriptions가 team-tasks:{teamId} 채널을 팀 수만큼 마운트한다.

export { useRealtimeChannel } from "./channel";
export type { RealtimeChannelOptions } from "./channel";
export { useRealtimeTeamTasks } from "./teamTasks";
export { TeamTasksSubscriptions } from "./TeamTasksSubscriptions";
