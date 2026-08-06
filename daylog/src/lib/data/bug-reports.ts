"use client";

// 버그리포트 조회 훅 (BUG-MAIN) — 계약 .omc/handoffs/bug_reports_contract.md §2.
//
// 도메인 전용 조회는 attachments.ts·task-logs.ts 선례대로 **별도 파일**로 둔다
// (queries.ts는 웨이브당 1인 append 규약이라 신규 도메인을 섞지 않는다).
//
// 훅 계약은 queries.ts와 같은 UseQueryResult<T>다 — 화면이 5상태(로딩·에러·0건·필터 0건·정상)를
// 구분해야 해서 `T | null`로는 부족하다(useAttachments 주석의 같은 논증).
//
// 권한 축(계약 §1 RLS):
//  - bug_reports_select = `reporter_id = auth.uid() or private.is_sys_admin()`.
//    scope="all"은 **화면 분기용**이고 최종 강제는 RLS다 — 일반 사용자가 "all"을 불러도
//    서버가 본인 것만 돌려준다(권한 상승 경로가 아니다).
//  - 첨부 select는 부모 리포트 가시성을 상속한다.

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { qk } from "@/lib/data/keys";
import { toApiError } from "@/lib/data/session";
import type { BugReport, BugReportAttachment } from "@/lib/types";
import type { Tables } from "@/lib/supabase/types";

function sb() {
  return getSupabaseBrowserClient();
}

// ── 매핑 ────────────────────────────────────────────────────────────────────
//
// mappers.ts는 이번 웨이브에서 다른 소유자의 파일이라 매핑을 이 파일에 둔다.
// 형식은 mappers.dbToTaskAttachment(:484)와 같다 — snake_case row → camelCase 도메인.

function dbToBugReportAttachment(
  row: Tables<"bug_report_attachments">,
): BugReportAttachment {
  return {
    id: row.id,
    fileName: row.file_name,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    storagePath: row.storage_path,
    createdAt: row.created_at,
  };
}

function dbToBugReport(
  row: Tables<"bug_reports">,
  reporterName: string | null,
  attachments: BugReportAttachment[],
): BugReport {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    reporterName,
    content: row.content,
    status: row.status,
    resolution: row.resolution,
    resolverId: row.resolver_id,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    attachments,
  };
}

/**
 * 작성자 표시명 해석 — profiles를 별도 조회해 클라이언트에서 합친다.
 *
 * useDisplayNames(data/displayNames.ts)를 그대로 부를 수 없는 이유: 훅이라 queryFn 안에서
 * 호출할 수 없다. 대신 그 훅과 **같은 조회**(profiles: id, display_name in ids)를 쓴다 —
 * useProjectMembers·useProjectDocuments(queries.ts:343·378)가 "displayNames 선례"로 인용하는
 * 그 방식이다.
 *
 * 실패해도 목록 전체를 실패시키지 않는다: profiles_select는 `본인 | 같은 팀 | admin`이라
 * sys_admin이어도 타 팀 작성자의 프로필이 보이지 않을 수 있다. 그 경우 이름만 null이 되고
 * (계약의 `reporterName: string | null`), 리포트 본문은 그대로 보인다.
 */
async function resolveReporterNames(
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const { data, error } = await sb()
    .from("profiles")
    .select("id, display_name")
    .in("id", userIds);
  if (error || !data) return new Map();
  return new Map(data.map((p) => [p.id, p.display_name]));
}

/**
 * 버그리포트 목록 — 최신순(created_at desc).
 *
 * scope="mine"은 reporter_id를 명시로 좁힌다(RLS로도 격리되지만, sys_admin이 "내 리포트" 탭을
 * 볼 때 서버가 전건을 돌려주므로 클라이언트가 아니라 **쿼리**에서 좁혀야 한다).
 *
 * 첨부는 2쿼리 조합이다(중첩 select 아님): FK 이름 기반 임베드는 생성 타입의 Relationships에
 * 의존하는데 그 이름은 아직 실측되지 않은 추정값이다(supabase/types.ts 헤더의 수기 추가 주석).
 * 목록 1회 + 첨부 1회로 왕복은 상수이며 N+1이 아니다.
 */
export function useBugReports(scope: "mine" | "all"): UseQueryResult<BugReport[]> {
  return useQuery({
    queryKey: qk.bugReports(scope),
    queryFn: async (): Promise<BugReport[]> => {
      const {
        data: { user },
      } = await sb().auth.getUser();
      // 미인증이면 빈 목록 — 라우트 가드(proxy)가 이미 막지만 훅이 스스로도 성립해야 한다.
      if (!user) return [];

      // 필터를 먼저 걸고 정렬을 붙인다 — 빌더는 체인마다 자신을 돌려주므로(this) 순서가
      // 타입상 자유롭지만, 분기 대상을 "필터 전" 빌더로 좁혀 두면 분기 후 실수가 줄어든다.
      const select = sb().from("bug_reports").select("*");
      const filtered =
        scope === "mine" ? select.eq("reporter_id", user.id) : select;
      const { data: rows, error } = await filtered.order("created_at", {
        ascending: false,
      });
      if (error) throw toApiError(error);
      if (!rows || rows.length === 0) return [];

      const reportIds = rows.map((r) => r.id);
      const reporterIds = [...new Set(rows.map((r) => r.reporter_id))];

      const [attachRes, names] = await Promise.all([
        sb()
          .from("bug_report_attachments")
          .select("*")
          .in("report_id", reportIds)
          .order("created_at"),
        resolveReporterNames(reporterIds),
      ]);
      if (attachRes.error) throw toApiError(attachRes.error);

      const byReport = new Map<string, BugReportAttachment[]>();
      for (const row of attachRes.data ?? []) {
        const list = byReport.get(row.report_id);
        const mapped = dbToBugReportAttachment(row);
        if (list) list.push(mapped);
        else byReport.set(row.report_id, [mapped]);
      }

      return rows.map((row) =>
        dbToBugReport(
          row,
          names.get(row.reporter_id) ?? null,
          byReport.get(row.id) ?? [],
        ),
      );
    },
  });
}

/**
 * 시스템 관리자 판정 — **profiles.is_sys_admin** 단일 정본. null = 로딩.
 *
 * useIsAdmin(queries.ts:969)과 같은 형태·같은 성격이다: 화면 분기(전체 탭·상태 전환 컨트롤)의
 * 근거일 뿐 신뢰 경계가 아니며, 최종 강제는 RLS와 update_bug_report_status RPC의
 * `private.is_sys_admin()` 검사다.
 *
 * **useIsAdmin으로 대체할 수 없다**(0860) — sys_admin은 admin의 상위 집합이라 useIsAdmin은
 * `is_admin OR is_sys_admin`을 돌려주지만, 버그리포트 해결 처리는 포함관계의 **예외**로
 * sys_admin만 할 수 있다. 그 예외를 표현하려면 is_sys_admin 컬럼을 단독으로 봐야 한다.
 */
export function useIsSysAdmin(): boolean | null {
  const query = useQuery({
    queryKey: qk.isSysAdmin,
    queryFn: async () => {
      const {
        data: { user },
      } = await sb().auth.getUser();
      if (!user) return false;
      const { data, error } = await sb()
        .from("profiles")
        .select("is_sys_admin")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw toApiError(error);
      return Boolean(data?.is_sys_admin);
    },
  });
  return query.data ?? null;
}
