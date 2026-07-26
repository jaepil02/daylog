// ADMIN-USERS (/admin/users) — 직원 관리 (docs/07_screen/13_admin.md)
// 접근권한 admin — proxy 가드가 비admin을 /dashboard로 돌린다(최종 강제는 Route Handler 가드·RLS).

import type { Metadata } from "next";
import { AdminUsersView } from "@/components/admin/AdminUsersView";

export const metadata: Metadata = {
  title: "직원 관리",
  description: "직원 계정을 발급·관리하고 비활성화·인수인계를 처리합니다.",
};

export default function AdminUsersPage() {
  return <AdminUsersView />;
}
