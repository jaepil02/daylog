// ADMIN-MANAGERS (/admin/managers) — 관리자 계정 관리 (2026-08-06 D-32)
// 접근권한 sys_admin — proxy 가드의 SYS_ADMIN 게이트가 비sys_admin(admin 포함)을 /dashboard로
// 돌린다(최종 강제는 Route Handler의 requireSysAdmin·RLS).
//
// 경로를 /admin/managers로 둔 이유: 기존 /admin/users(직원 관리)와 **형제**인 계정 관리 화면이라
// 같은 상위 경로에 두는 편이 정보 구조가 일관된다. 접근 축이 다르다는 이유로 상위 경로를 나누면
// (예: /sys-admin/*) "계정을 다루는 화면"이 두 트리로 흩어진다 — 접근 축은 경로가 아니라
// 가드가 표현한다(proxy.ts roleGateOf의 SYS_ADMIN 분기).

import type { Metadata } from "next";
import { AdminManagersView } from "@/components/admin/AdminManagersView";

export const metadata: Metadata = {
  title: "관리자 관리",
  description: "관리자 계정을 발급하고 계정 상태를 확인합니다.",
};

export default function AdminManagersPage() {
  return <AdminManagersView />;
}
