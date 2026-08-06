"use client";

// ADMIN-MANAGERS (/admin/managers) — 관리자 계정 관리(목록·발급). 2026-08-06 D-32.
//
// **sys_admin 전용**이다 — proxy 가드의 SYS_ADMIN 게이트가 비sys_admin(admin 포함)을
// /dashboard로 돌려 화면 도달 자체가 없다. 최종 강제는 Route Handler 가드
// (requireSysAdmin — service role 진입 전 profiles.is_sys_admin 재확인)다.
//
// 계정 계층: sys_admin → **admin**(이 화면에서 발급) → 팀장·팀원(/admin/users에서 admin이 발급).
//
// 화면 골격·5상태 분기·표 레이아웃·CSS는 AdminUsersView.tsx를 그대로 따른다 —
// **같은 AdminUsersView.css를 import해 같은 admin-users__* 클래스를 쓴다**(새 CSS·새 프리미티브
// 없음). 같은 관리 축의 형제 화면이라 시각·조작 규격이 갈라질 이유가 없고, 갈라지면 §5-4
// (영역 내부 스크롤)·768 미만 카드 전환 같은 규격을 두 곳에서 따로 유지해야 한다.
//
// AdminUsersView와 다른 곳은 셋뿐이고, 모두 도메인 차이에서 온다:
//  ① 팀·역할 컬럼이 없다 — admin은 조직 축에서 전역이라 team_members 행이 없다(0840 주석 실측).
//     대신 발급일(createdAt)을 둔다: 팀이 없으니 "언제 발급된 관리자인가"가 남는 관리 정보다.
//  ② 행 액션 메뉴가 없다 — 아래 "이 화면이 하지 않는 것" 참조.
//  ③ '나' 표식이 없다 — 두 축이 상호배타라 sys_admin 자신은 이 목록에 결코 나타나지 않는다.
//
// ── 이 화면이 하지 않는 것과 근거 ────────────────────────────────────────────
//  · **초대 재발송** — /api/admin/invite/resend는 대상의 team_members(팀·역할)를 읽어 재시드하고
//    없으면 400으로 거부한다(resend/route.ts:67). 관리자 계정은 정의상 팀이 없어 그 경로에
//    태울 수 없다. 재발송을 붙이려면 그 라우트의 재시드 계약부터 바꿔야 해 이번 범위 밖이다.
//  · **초대 취소·비활성화·재활성화·인수인계** — 해당 라우트들은 모두 requireAdmin이라
//    sys_admin 세션은 403이다. 계층상으로도 이 조작들은 계정 운영(admin의 일)이며,
//    admin은 /admin/users에서 관리자 계정을 포함한 전건을 이미 다룰 수 있다.
//  두 축 모두 "가드를 넓히는" 변경이라 발급 경로와 함께 열면 검증 표면이 커진다.

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import {
  useAdminManagers,
  type AdminUser,
  type AdminUserStatus,
} from "@/lib/data/admin";
import { cn } from "@/lib/utils";
import { InviteManagerDialog } from "./AdminManagerDialogs";
import "./AdminUsersView.css";

type StatusFilter = "ALL" | AdminUserStatus;

// AdminUsersView.tsx:42와 같은 필터 세트 — 상태 축(활성·초대중·비활성)이 동일하다.
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "ACTIVE", label: "활성" },
  { value: "INVITED", label: "초대중" },
  { value: "INACTIVE", label: "비활성" },
];

type BadgeVariant = "success" | "warning" | "error" | "neutral";

// AdminUsersView.tsx:51의 statusBadge와 같은 판정·같은 아이콘 — 같은 상태값을 같은 배지로 읽는다.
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

export function AdminManagersView() {
  const { users, isLoading, isError, refetch } = useAdminManagers();

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);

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

  // 총 관리자 수 — 로딩·에러 중에는 표시하지 않는다(§상태 처리).
  const showCount = !isLoading && !isError && users !== null;
  const isFiltered = filter !== "ALL" || search.trim().length > 0;
  const totalCount = users?.length ?? 0;
  // 표 본문이 실제로 렌더링되는 상태에서만 패널이 내용 높이만큼 차오르다 스크롤로 전환된다
  // (AdminUsersView와 같은 --fit 규칙).
  const showTable = !isLoading && !isError && filtered.length > 0;
  // 0건과 "필터로 0건"을 구분한다 — 전자는 발급을 유도하고 후자는 조건 완화를 유도한다.
  const isEmptyAll = users !== null && users.length === 0;

  return (
    <div className="admin-users">
      <PageHeader
        title="관리자 관리"
        description="관리자 계정을 발급하고 계정 상태를 확인합니다."
        actions={
          <Button icon="shield_person" onClick={() => setInviteOpen(true)}>
            관리자 추가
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

      <div
        className={cn("admin-users__panel", showTable && "admin-users__panel--fit")}
      >
        {isLoading ? (
          <div className="admin-users__skeleton" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon="error"
            title="관리자 목록을 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button variant="tonal" icon="refresh" onClick={refetch}>
                다시 시도
              </Button>
            }
            className="admin-users__empty"
          />
        ) : filtered.length === 0 ? (
          isEmptyAll ? (
            <EmptyState
              icon="shield_person"
              title="아직 발급된 관리자 계정이 없습니다"
              description="'관리자 추가'로 초대 메일을 보내 관리자 계정을 발급하세요."
              action={
                <Button icon="shield_person" onClick={() => setInviteOpen(true)}>
                  관리자 추가
                </Button>
              }
              className="admin-users__empty"
            />
          ) : (
            <EmptyState
              icon="search_off"
              title="조건에 맞는 관리자가 없습니다"
              description="상태 필터나 검색어를 바꿔 보세요."
              className="admin-users__empty"
            />
          )
        ) : (
          <div className="admin-users__scroll">
            <table className="admin-users__table">
              <caption className="sr-only">
                관리자 목록 — 표시명·이메일·상태·발급일·최근 로그인
              </caption>
              <thead>
                <tr>
                  <th scope="col">표시명</th>
                  <th scope="col">이메일</th>
                  <th scope="col">상태</th>
                  <th scope="col">발급일</th>
                  <th scope="col">최근 로그인</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const badge = statusBadge(u);
                  return (
                    <tr key={u.id}>
                      <td data-label="표시명">
                        <span className="admin-users__name">
                          <span className="admin-users__avatar" aria-hidden>
                            {u.displayName.slice(0, 1)}
                          </span>
                          <span className="admin-users__name-text">
                            {u.displayName}
                            <Badge variant="primary" icon="shield_person">
                              관리자
                            </Badge>
                          </span>
                        </span>
                      </td>
                      <td data-label="이메일" className="admin-users__email">
                        {u.email}
                      </td>
                      <td data-label="상태">
                        <Badge variant={badge.variant} icon={badge.icon}>
                          {badge.label}
                        </Badge>
                      </td>
                      <td data-label="발급일">{fmtDate(u.createdAt || null)}</td>
                      <td data-label="최근 로그인">
                        {u.status === "INVITED" ? (
                          <span className="admin-users__muted">미접속</span>
                        ) : (
                          fmtDate(u.lastSignInAt)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <InviteManagerDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
      />
    </div>
  );
}
