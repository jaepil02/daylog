// NOTIF-LIST (/notifications) — 알림센터
// (계약 .omc/handoffs/notifications_contract.md §4 · 설계 alarm.md §6)
//
// 접근권한: 로그인한 전원. 알림은 사적 수신함이라 역할 게이트가 없고(proxy의 roleGateOf에
// 항목을 두지 않는다) 최종 격리는 RLS(notifications_select: user_id = auth.uid())가 한다.
//
// 화면 본문은 클라이언트 컴포넌트다 — 탭·필터·쪽 상태와 가용 높이 실측이 모두 브라우저
// 축에 있다. 이 파일은 라우트 메타데이터만 담당한다(다른 화면과 같은 규약).

import type { Metadata } from "next";
import { NotificationsView } from "@/components/notifications/NotificationsView";

export const metadata: Metadata = {
  title: "알림",
  description:
    "업무 배정·이슈·댓글·팀 변경 알림을 확인하고 읽음·스누즈·삭제를 관리합니다.",
};

export default function NotificationsPage() {
  return <NotificationsView />;
}
