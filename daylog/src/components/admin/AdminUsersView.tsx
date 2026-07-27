"use client";

// ADMIN-USERS (/admin/users) — 직원 관리(발급·초대 상태·비활성화·인수인계).
// (docs/07_screen/13_admin.md · F-AUTH-06·08·09·10·11)
//
// admin 전용이다 — proxy 가드가 비admin을 /dashboard로 돌려 화면 도달 자체가 없다. 최종 강제는
// Route Handler 가드(service role 진입 전 profiles.is_admin 재확인)다. 이 화면의 role 게이트는 UX다.
//
// 레이아웃(§5-4·§5-5): 액션 바·필터·테이블 헤더 고정, 표 본문만 세로 스크롤. 풀폭. 768 미만은
// 표를 카드 목록으로 전환(CSS data-label). 모든 파괴적 조작은 확인 다이얼로그 + 중복 제출 방지.

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useProfile } from "@/lib/data/queries";
import {
  useAdminUsers,
  type AdminUser,
  type AdminUserStatus,
} from "@/lib/data/admin";
import { USER_ROLE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  DeactivateDialog,
  HandoverDialog,
  InviteDialog,
  ReactivateDialog,
  ResendCancelDialog,
} from "./AdminUserDialogs";
import "./AdminUsersView.css";

type StatusFilter = "ALL" | AdminUserStatus;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "ACTIVE", label: "활성" },
  { value: "INVITED", label: "초대중" },
  { value: "INACTIVE", label: "비활성" },
];

type BadgeVariant = "success" | "warning" | "error" | "neutral";

function statusBadge(u: AdminUser): {
  label: string;
  variant: BadgeVariant;
  icon: string;
} {
  if (u.status === "ACTIVE")
    return { label: "활성", variant: "success", icon: "check_circle" };
  if (u.status === "INACTIVE")
    return { label: "비활성", variant: "error", icon: "block" };
  // INVITED
  return u.inviteExpired
    ? { label: "만료", variant: "neutral", icon: "schedule" }
    : { label: "초대중", variant: "warning", icon: "mail" };
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(d);
}

export function AdminUsersView() {
  const me = useProfile();
  const { users, isLoading, isError, refetch } = useAdminUsers();

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");

  // 다이얼로그 대상
  const [inviteOpen, setInviteOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<AdminUser | null>(
    null,
  );
  const [reactivateTarget, setReactivateTarget] = useState<AdminUser | null>(
    null,
  );
  const [resendCancelTarget, setResendCancelTarget] = useState<{
    user: AdminUser;
    mode: "resend" | "cancel";
  } | null>(null);
  const [handoverTarget, setHandoverTarget] = useState<AdminUser | null>(null);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filter !== "ALL" && u.status !== filter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, filter, search]);

  // 총 직원 수 — 로딩·에러 중에는 표시하지 않는다(§상태 처리).
  const showCount = !isLoading && !isError && users !== null;
  const isFiltered = filter !== "ALL" || search.trim().length > 0;
  const totalCount = users?.length ?? 0;
  // 표 본문이 실제로 렌더링되는 상태에서만 패널이 내용 높이만큼 차오르다 스크롤로
  // 전환된다 — 로딩·에러·빈 상태는 기존처럼 가용 영역을 채워 중앙 정렬을 유지한다.
  const showTable = !isLoading && !isError && filtered.length > 0;

  const menuItemsFor = (u: AdminUser): MenuItem[] => {
    const items: MenuItem[] = [];
    if (u.status === "INVITED") {
      items.push({
        icon: "outgoing_mail",
        label: "초대 재발송",
        onSelect: () => setResendCancelTarget({ user: u, mode: "resend" }),
      });
      items.push({
        icon: "person_off",
        label: "초대 취소",
        danger: true,
        onSelect: () => setResendCancelTarget({ user: u, mode: "cancel" }),
      });
      return items;
    }
    // ACTIVE · INACTIVE 공통 — 인수인계
    items.push({
      icon: "swap_horiz",
      label: "업무 인수인계",
      onSelect: () => setHandoverTarget(u),
    });
    if (u.status === "ACTIVE") {
      const isSelf = me?.id === u.id;
      items.push({
        icon: "block",
        label: "계정 비활성화",
        danger: true,
        disabled: isSelf,
        onSelect: () => setDeactivateTarget(u),
        dividerBefore: true,
      });
    } else {
      items.push({
        icon: "undo",
        label: "계정 재활성화",
        onSelect: () => setReactivateTarget(u),
        dividerBefore: true,
      });
    }
    return items;
  };

  const onlySelf =
    users !== null && users.length <= 1 && (users[0]?.id === me?.id || users.length === 0);

  return (
    <div className="admin-users">
      <PageHeader
        title="직원 관리"
        description="직원 계정을 발급·관리하고 비활성화·인수인계를 처리합니다."
        actions={
          <Button icon="person_add" onClick={() => setInviteOpen(true)}>
            직원 추가
          </Button>
        }
      />

      <div className="admin-users__toolbar">
        <div className="admin-users__filters" role="group" aria-label="상태 필터">
          {STATUS_FILTERS.map((f) => (
            <Chip
              key={f.value}
              selected={filter === f.value}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </Chip>
          ))}
        </div>
        <div className="admin-users__search-group">
          {showCount && (
            <span className="admin-users__count" role="status">
              {isFiltered ? (
                <>
                  표시 <strong>{filtered.length}</strong>명 · 총{" "}
                  <strong>{totalCount}</strong>명
                </>
              ) : (
                <>
                  총 <strong>{totalCount}</strong>명
                </>
              )}
            </span>
          )}
          <TextField
            label="이름·이메일 검색"
            leadingIcon="search"
            placeholder="이름 또는 이메일"
            value={search}
            className="admin-users__search"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className={cn("admin-users__panel", showTable && "admin-users__panel--fit")}>
        {isLoading ? (
          <div className="admin-users__skeleton" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon="error"
            title="직원 목록을 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button variant="tonal" icon="refresh" onClick={refetch}>
                다시 시도
              </Button>
            }
            className="admin-users__empty"
          />
        ) : filtered.length === 0 ? (
          onlySelf && filter === "ALL" && !search.trim() ? (
            <EmptyState
              icon="group_add"
              title="아직 발급된 직원 계정이 없습니다"
              description="'직원 추가'로 초대 메일을 보내 계정을 발급하세요."
              action={
                <Button icon="person_add" onClick={() => setInviteOpen(true)}>
                  직원 추가
                </Button>
              }
              className="admin-users__empty"
            />
          ) : (
            <EmptyState
              icon="search_off"
              title="조건에 맞는 직원이 없습니다"
              description="상태 필터나 검색어를 바꿔 보세요."
              className="admin-users__empty"
            />
          )
        ) : (
          <div className="admin-users__scroll">
            <table className="admin-users__table">
              <caption className="sr-only">
                직원 목록 — 표시명·이메일·팀·역할·상태·최근 로그인
              </caption>
              <thead>
                <tr>
                  <th scope="col">표시명</th>
                  <th scope="col">이메일</th>
                  <th scope="col">팀</th>
                  <th scope="col">역할</th>
                  <th scope="col">상태</th>
                  <th scope="col">최근 로그인</th>
                  <th scope="col" className="admin-users__cell--actions">
                    관리
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const badge = statusBadge(u);
                  const isSelf = me?.id === u.id;
                  return (
                    <tr key={u.id}>
                      <td data-label="표시명">
                        <span className="admin-users__name">
                          <span className="admin-users__avatar" aria-hidden>
                            {u.displayName.slice(0, 1)}
                          </span>
                          <span className="admin-users__name-text">
                            {u.displayName}
                            {u.isAdmin && (
                              <Badge variant="primary" icon="shield_person">
                                관리자
                              </Badge>
                            )}
                            {isSelf && (
                              <span className="admin-users__self">나</span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td data-label="이메일" className="admin-users__email">
                        {u.email}
                      </td>
                      <td data-label="팀">
                        {u.teamName ?? (
                          <span className="admin-users__muted">미배정</span>
                        )}
                      </td>
                      <td data-label="역할">
                        {u.role ? (
                          USER_ROLE_LABEL[u.role]
                        ) : (
                          <span className="admin-users__muted">—</span>
                        )}
                      </td>
                      <td data-label="상태">
                        <Badge variant={badge.variant} icon={badge.icon}>
                          {badge.label}
                        </Badge>
                      </td>
                      <td data-label="최근 로그인">
                        {u.status === "INVITED" ? (
                          <span className="admin-users__muted">미접속</span>
                        ) : (
                          fmtDate(u.lastSignInAt)
                        )}
                      </td>
                      <td
                        data-label="관리"
                        className="admin-users__cell--actions"
                      >
                        <Menu
                          align="right"
                          items={menuItemsFor(u)}
                          trigger={({ toggle }) => (
                            <IconButton
                              icon="more_vert"
                              label={`${u.displayName} 관리 메뉴`}
                              size="sm"
                              onClick={toggle}
                            />
                          )}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <DeactivateDialog
        user={deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
      />
      <ReactivateDialog
        user={reactivateTarget}
        onClose={() => setReactivateTarget(null)}
      />
      <ResendCancelDialog
        target={resendCancelTarget}
        onClose={() => setResendCancelTarget(null)}
      />
      <HandoverDialog
        user={handoverTarget}
        candidates={users}
        onClose={() => setHandoverTarget(null)}
      />
    </div>
  );
}
