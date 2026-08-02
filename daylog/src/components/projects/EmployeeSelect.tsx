"use client";

// 직원 선택 셀렉트 — PM 지정(프로젝트 등록)·투입 인력 추가가 공유한다.
//
// **admin 라우트(service role)를 쓰지 않는 이유**: PM 후보에 필요한 것은 표시명·이메일뿐이라
// profiles 조회로 충분하며, 그렇게 하면 로컬 환경 의존이 사라진다. 종전에는 useAdminUsers
// (/api/admin/users)를 썼는데 그 라우트는 SUPABASE_SERVICE_ROLE_KEY가 필수라 키가 없는
// 로컬에서 500으로 항상 깨졌다(2026-08-02 실브라우저 실측). 직원 관리 화면은 auth 메타
// (banned·초대 상태 등)가 필요해 그 라우트를 계속 쓰지만, 여기서는 필요 없는 의존이었다.
//
// **원천을 역할로 가르는 이유**: profiles RLS SELECT가 `본인 | shares_team | is_admin`이라
// 같은 쿼리라도 세션에 따라 보이는 범위가 다르다. admin은 전 행이 보이므로 profiles를 직접
// 읽고, 비admin(프로젝트 PM)은 기존 useTeamMemberOptions(리딩 첫 팀)를 그대로 쓴다.
// 컴포넌트를 갈라 각 훅이 해당 세션에서만 마운트되게 한다 — 조건부 훅 호출이 아니라
// 조건부 렌더라 훅 규칙과 충돌하지 않는다.
//
// **PM은 자신에게 보이는 직원 중에서만 투입 가능하다(profiles RLS 축).** 비admin PM에게
// 전 직원을 여는 것은 profiles RLS 확장이 필요한 별건이며 Phase 1 범위 밖이다
// (2026-08-02 확정) — 여기서 권한을 넓히지 않는다.

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useTeamRole } from "@/components/team/useTeamRole";
import { useTeamMemberOptions } from "@/components/team/useTeamMemberOptions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface EmployeeOption {
  id: string;
  displayName: string;
  /** 이름 뒤 괄호에 붙는 꼬리표(초대중 등) */
  note?: string;
}

interface EmployeeSelectProps {
  label: string;
  /** 선택된 사용자 id. 미선택은 빈 문자열 */
  value: string;
  onChange: (userId: string) => void;
  required?: boolean;
  supportingText?: string;
  error?: string | null;
  disabled?: boolean;
  /** 후보에서 제외할 id(이미 투입 중인 인원 등) */
  excludeIds?: readonly string[];
  /**
   * 후보마다 이름 뒤에 덧붙일 꼬리표. null이면 붙이지 않는다
   * (철수자 재투입 표기 등 호출부 사정을 여기 넣지 않기 위한 훅)
   */
  decorate?: (userId: string) => string | null;
}

/** 로딩·에러·빈 목록까지 한 프레임 안에서 처리하는 공용 표면 */
function SelectFrame({
  props,
  options,
  loading,
  errored,
  onRetry,
  emptyText,
}: {
  props: EmployeeSelectProps;
  options: EmployeeOption[];
  loading: boolean;
  errored: boolean;
  onRetry?: () => void;
  emptyText: string;
}): ReactNode {
  const { label, value, onChange, required, supportingText, error, disabled, decorate } =
    props;
  const exclude = new Set(props.excludeIds ?? []);
  const visible = options.filter((o) => !exclude.has(o.id) || o.id === value);

  // 원문 에러 코드를 노출하지 않는다(요구 3) — 사용자가 취할 행동만 적는다
  const state = errored
    ? "직원 목록을 불러오지 못했습니다."
    : loading
      ? "직원 목록을 불러오는 중입니다."
      : visible.length === 0
        ? emptyText
        : null;

  return (
    <div className="project-field">
      <Select
        label={label}
        required={required}
        value={value}
        disabled={disabled || loading || errored || visible.length === 0}
        error={error}
        supportingText={state ?? supportingText}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">선택하세요</option>
        {visible.map((o) => {
          const extra = decorate?.(o.id) ?? o.note ?? null;
          return (
            <option key={o.id} value={o.id}>
              {extra ? `${o.displayName} (${extra})` : o.displayName}
            </option>
          );
        })}
      </Select>
      {errored && onRetry && (
        <Button variant="text" size="sm" icon="refresh" onClick={onRetry}>
          직원 목록 다시 불러오기
        </Button>
      )}
    </div>
  );
}

/**
 * 전 직원 후보 — profiles 직접 조회. **admin 세션에서만 마운트된다**(비admin이 같은 쿼리를
 * 쏘면 RLS가 본인·같은 팀으로 좁혀 "전 직원"이 아닌 부분 목록이 되므로 축이 흐려진다).
 *
 * 키를 keys.ts에 두지 않은 이유: 그 파일은 데이터 계층 소유라 이 웨이브에서 화면 팀이
 * 건드리지 않는다. 변이 후 갱신은 invalidateAll()이 필터 없이 전 쿼리를 무효화하므로
 * (lib/query/provider.tsx 실측) 로컬 키도 그대로 새로 읽힌다.
 *
 * ⚠ 알려진 한계: profiles에는 계정 비활성 축이 없다(banned는 auth.users 메타라 service
 * role 전용). 그래서 비활성 계정도 후보에 남는다 — 잘못 지정해도 DB 제약 위반은 아니며,
 * 비활성 계정 필터가 필요해지면 그때 별도 축을 받아야 한다.
 */
const EMPLOYEE_OPTIONS_KEY = ["project-employee-options"] as const;

function useAllEmployees() {
  const query = useQuery({
    queryKey: EMPLOYEE_OPTIONS_KEY,
    queryFn: async (): Promise<EmployeeOption[]> => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("profiles")
        .select("id, display_name, email")
        .order("display_name");
      if (error) throw error;
      const rows = data ?? [];
      // 동명이인은 이름만으로 고를 수 없다 — 중복된 표시명에만 이메일을 꼬리표로 붙인다
      // (전원에게 붙이면 셀렉트가 길어져 읽기 어려워진다).
      const dupes = new Set(
        rows
          .map((p) => p.display_name)
          .filter((n, i, all) => all.indexOf(n) !== i),
      );
      return rows.map((p) => ({
        id: p.id,
        displayName: p.display_name,
        note: dupes.has(p.display_name) ? p.email : undefined,
      }));
    },
  });
  return query;
}

function AdminEmployeeSelect(props: EmployeeSelectProps) {
  const query = useAllEmployees();
  // DB order는 Postgres 콜레이션 기준이라 한글 정렬이 앱의 다른 목록과 어긋날 수 있다 —
  // 표시 순서는 ko 로케일로 맞춘다(useTeamMemberOptions와 같은 규약).
  const options = [...(query.data ?? [])].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, "ko"),
  );

  return (
    <SelectFrame
      props={props}
      options={options}
      loading={query.isPending}
      errored={query.isError}
      onRetry={() => void query.refetch()}
      emptyText="선택할 수 있는 직원이 없습니다."
    />
  );
}

/**
 * 비admin(프로젝트 PM) 세션 — 리딩 팀원까지가 profiles RLS의 가시 범위다.
 * PM은 자신에게 보이는 직원 중에서만 투입할 수 있다(Phase 1 확정 제약).
 */
function TeamEmployeeSelect(props: EmployeeSelectProps) {
  const { members, loading } = useTeamMemberOptions();
  const options: EmployeeOption[] = members.map((m) => ({
    id: m.userId,
    displayName: m.displayName,
  }));

  return (
    <SelectFrame
      props={props}
      options={options}
      loading={loading}
      errored={false}
      emptyText="지정할 수 있는 직원이 없습니다. 관리자에게 투입을 요청하세요."
    />
  );
}

export function EmployeeSelect(props: EmployeeSelectProps) {
  const { isAdmin, loading } = useTeamRole();

  // 역할 미확정 구간에 어느 쪽 훅도 마운트하지 않는다 — admin인데 팀 목록을 먼저 붙였다가
  // 전 직원으로 갈아끼우면 고른 값이 후보에서 사라져 선택이 풀린다.
  if (loading) {
    return (
      <SelectFrame
        props={props}
        options={[]}
        loading
        errored={false}
        emptyText=""
      />
    );
  }

  return isAdmin ? (
    <AdminEmployeeSelect {...props} />
  ) : (
    <TeamEmployeeSelect {...props} />
  );
}
