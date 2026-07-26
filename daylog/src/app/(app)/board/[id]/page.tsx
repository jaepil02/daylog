// 구 TASK-DETAIL(/board/[id]) — **라우트 폐지 후의 호환 셈**이다.
//
// 태스크 상세는 라우트 이동이 아니라 /board 허브 위의 제자리 패널이 됐다
// (UI 원칙 5 · docs/07_screen/08_board_tasks.md — 열림 상태는 `?task={id}` 쿼리가 정본).
// 그래도 이 경로를 지우지 않고 리다이렉트 스텁으로 남기는 이유는 북마크·공유 링크가
// 404로 죽지 않게 하기 위해서다. 허브의 BoardHubProvider가 `?task=`를 읽어 패널을 연다.
//
// 앱 안의 링크는 이 스텁을 거치지 않고 `/board?task={id}`를 직접 가리킨다
// (효율 표 2종은 w2-eff가 최종 URL로 교체 완료. 대시보드 TasksWidget만 아직 이 경로를
// 타는데, 소유 밖이라 손대지 않았고 리다이렉트로 정상 동작한다).
//
// Next 16: params는 Promise다 — 서버 컴포넌트에서 await로 언랩한다.

import { redirect } from "next/navigation";

export default async function TaskDetailRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/board?task=${encodeURIComponent(id)}`);
}
