"use client";

// 업무 기록 변이 래퍼 (LOG·QUICK) — 컴포넌트 호출부는 무변경(동일 이름·시그니처).
//
// **쓰기 경로는 upsert_work_log RPC 하나다**(db_migration/0500_rpc_onboarding_worklog.sql §2).
// 신 스키마의 기록은 work_logs(30분 슬롯) + work_log_entries(그 슬롯의 항목들) 두 테이블이라
// 직접 테이블 upsert로는 두 테이블을 한 트랜잭션에서 원자 교체할 수 없고, 보관 카테고리 검증
// (log.category_archived)도 그 RPC 안에만 있다. p_entries에는 **항목 배열 전체**를 싣는다
// (2026-07-27 다중 항목 전환 — 동시 진행 업무를 항목 N개로 기록한다. 건너뜀은 0개).
// 배열 순서가 곧 sort_order다(0500 ⑥ — sort_order 필드를 따로 보내지 않는다).
//
// work_logs.logged_at 은 UTC timestamptz 이므로 쓰기 시 currentTimezone()으로 사용자 시간대를
// 얻어 localSlotToUtc(loggedAt, tz)로 환산한다.
//
// 낙관적 UI(F-LOG-06): 각 변이는 DB 왕복 전에 조회 캐시를 즉시 갱신해 타임테이블 셀이
// 바로 채워지거나 비워지게 하고(스냅샷 보관), 성공 시 invalidateAll()로 서버 정본과
// 대조·재동기화하며, 실패 시 스냅샷으로 롤백한 뒤 ApiError를 던진다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { currentTimezone, requireUserId, toApiError } from "@/lib/data/session";
import { getQueryClient, invalidateAll } from "@/lib/query/provider";
import { localSlotToUtc } from "@/lib/data/mappers";
import { ApiError, type WorkLog, type WorkLogEntry } from "@/lib/types";
import type { Json } from "@/lib/supabase/types";

/** 쓰기 입력 항목 — id·sortOrder 없이 (카테고리·메모·태스크)만 받는다(순서 = 배열 순서) */
export interface WorkLogEntryInput {
  categoryId: string;
  memo?: string | null;
  taskId?: string | null;
  /**
   * 프로젝트 귀속(D6 · 0780). taskId가 있으면 서버가 태스크에서 강제 상속하므로 무시되고,
   * taskId가 없을 때만 유효하다(본인 활성 투입 프로젝트만 — 위반은 project.not_member).
   */
  projectId?: string | null;
}

/** work_log_entries_memo_len_chk (<=500)과 동일 상한 — 선검증용 */
const MEMO_MAX = 500;

/** 슬롯 시각이 30분 경계인지(분 ∈ {0,30}, 초=0) — 프론트가 :00/:30만 생성하므로 방어적 검증 */
function assertSlotBoundary(loggedAt: string) {
  const minute = Number(loggedAt.slice(14, 16));
  const second = loggedAt.length >= 19 ? Number(loggedAt.slice(17, 19)) : 0;
  if ((minute !== 0 && minute !== 30) || second !== 0) {
    throw new ApiError(
      "log.invalid_slot",
      422,
      "슬롯 시각은 30분 경계여야 합니다.",
    );
  }
}

function assertMemo(memo?: string | null) {
  if (memo && memo.length > MEMO_MAX) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "메모는 500자 이하여야 합니다.",
    );
  }
}

/**
 * 기록 항목 배열 선검증 — 항목 1개 이상, 메모 상한, **같은 태스크 중복 연결 금지**.
 * **항목 수 상한은 검증하지 않는다** — 효율 산식 v5가 슬롯 30분을 생산성 가중치에 비례
 * 배분하면서 항목 수가 공수 성분을 팽창시키지 못하게 됐고, DB 가드도 상한 검사를 버렸다
 * (구 app_settings.max_entries_per_slot 컬럼은 마이그레이션 0640에서 삭제됐다).
 */
function assertEntries(entries: WorkLogEntryInput[]) {
  if (entries.length === 0) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "기록 항목이 1개 이상 필요합니다.",
    );
  }
  entries.forEach((e) => assertMemo(e.memo));
  const taskIds = entries
    .map((e) => e.taskId)
    .filter((t): t is string => Boolean(t));
  if (new Set(taskIds).size !== taskIds.length) {
    throw new ApiError(
      "log.duplicate_task_entry",
      409,
      "같은 태스크를 한 슬롯에 두 번 연결할 수 없습니다.",
    );
  }
}

/** 입력 항목 → 낙관적 표현 항목(임시 id·배열 순서 = sortOrder) */
function optimisticEntries(entries: WorkLogEntryInput[]): WorkLogEntry[] {
  return entries.map((e, i) => ({
    id: `optimistic-entry:${i}`,
    categoryId: e.categoryId,
    memo: e.memo?.trim() || null,
    taskId: e.taskId ?? null,
    sortOrder: i,
    // 태스크 연결 항목의 확정 귀속은 서버 상속이라 재조회가 교체한다 — 낙관값은 입력 그대로
    projectId: e.taskId ? null : (e.projectId ?? null),
  }));
}

// ── 에러 정제 ───────────────────────────────────────────────────────────────
//
// upsert_work_log RPC와 work_log_entries_limit_guard 트리거는 도메인 코드를
// `raise exception 'log.category_archived'` 형태로 던진다. toApiError는 그 메시지를 코드로
// 승격하지만(판정 순서 ②) status는 400 고정이고 message가 코드 문자열 그대로라 토스트에
// "log.category_archived"가 노출된다 — 09_glossary/02_error_codes.md의 상태·문안으로 되돌린다
// (leaves.ts refineLeaveError·team.ts refineTeamError와 같은 관례. session.ts는 동결).
const LOG_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "log.invalid_slot": {
    status: 422,
    message: "슬롯 시각은 30분 경계여야 합니다.",
  },
  "log.category_archived": {
    status: 422,
    message: "보관된 카테고리로는 기록할 수 없습니다. 다른 카테고리를 선택해 주세요.",
  },
  // v5에서 상한 강제가 사라져 현재 서버가 던지지 않는 코드지만 매핑은 남긴다 —
  // 사전 등재된 코드를 지우면 구 세대 서버·재도입 시 문안이 코드 문자열로 노출된다.
  "log.entry_limit_exceeded": {
    status: 422,
    message: "한 슬롯에 등록할 수 있는 항목 수를 초과했습니다.",
  },
  "log.entry_on_skipped_slot": {
    status: 409,
    message: "건너뛴 슬롯에는 기록을 추가할 수 없습니다.",
  },
  // 0780 — task 없는 항목의 직접 프로젝트 지정이 본인 활성 투입 밖일 때(D6)
  "project.not_member": {
    status: 422,
    message: "투입 중인 프로젝트에만 공수를 기록할 수 있습니다.",
  },
  "common.validation_failed": {
    status: 400,
    message: "입력값이 제약 조건을 위반했습니다.",
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
};

function refineLogError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          // 복합 FK (user_id, task_id) → tasks(user_id, id) 위반 = 타인 담당 태스크 연결 시도.
          // UI가 목록을 본인 담당으로 좁혀 정상 경로에서는 안 나오지만(SlotEditDialog),
          // 캐시가 낡았거나 직전 재배정과 경합하면 여기로 온다 — 기본 문안
          // "참조 대상을 찾을 수 없습니다"는 원인을 숨기므로 행동 가능한 문구로 좁힌다.
          byConstraint: {
            work_log_entries_task_fk: () =>
              new ApiError(
                "log.task_not_yours",
                422,
                "본인 담당 태스크만 기록에 연결할 수 있습니다.",
              ),
          },
        });
  const known = LOG_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

// ── 낙관적 캐시 패치 (F-LOG-06) ──────────────────────────────────────────────
// work_logs 조회 캐시는 dayLogs(["logs", date])·rangeLogs(["logs-range", from, to])
// 두 종류뿐이다(주간 전용 훅 없음). 변이 즉시 대상 슬롯을 반영하고 성공 후 invalidateAll
// 재조회가 서버 정본으로 덮어쓴다. 캐시 WorkLog.loggedAt 은 로컬 ISO 라 입력과 동일 기준이다.

type LogPatch =
  | { type: "upsert"; log: WorkLog }
  | { type: "delete"; loggedAt: string };

type LogCacheSnapshot = Array<[readonly unknown[], WorkLog[] | undefined]>;

function isLogKey(key: readonly unknown[]): boolean {
  return key[0] === "logs" || key[0] === "logs-range";
}

/** 조회 키의 날짜 범위가 해당 일자를 포함하는지 (YYYY-MM-DD 문자열 비교) */
function keyCoversDate(key: readonly unknown[], date: string): boolean {
  if (key[0] === "logs") return key[1] === date;
  if (key[0] === "logs-range") {
    return String(key[1]) <= date && date <= String(key[2]);
  }
  return false;
}

function applyPatch(list: WorkLog[], patch: LogPatch): WorkLog[] {
  if (patch.type === "delete") {
    return list.filter((l) => l.loggedAt !== patch.loggedAt);
  }
  const rest = list.filter((l) => l.loggedAt !== patch.log.loggedAt);
  rest.push(patch.log);
  return rest.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
}

/** 대상 슬롯의 낙관적 표현. 신규 슬롯은 임시 id(서버 값은 재조회로 교체). */
function optimisticLog(input: {
  loggedAt: string;
  entries: WorkLogEntryInput[];
  skipped: boolean;
}): WorkLog {
  return {
    id: `optimistic:${input.loggedAt}`,
    loggedAt: input.loggedAt,
    skipped: input.skipped,
    entries: input.skipped ? [] : optimisticEntries(input.entries),
  };
}

/** 스냅샷 저장 + 낙관적 패치 적용. 롤백용 스냅샷 반환(클라이언트 미마운트면 null). */
function beginOptimisticLogs(patches: LogPatch[]): LogCacheSnapshot | null {
  const qc = getQueryClient();
  if (!qc) return null;
  const entries = qc.getQueriesData<WorkLog[]>({
    predicate: (q) => isLogKey(q.queryKey),
  });
  const snapshot: LogCacheSnapshot = entries.map(([key, data]) => [
    key,
    data ? [...data] : data,
  ]);
  for (const [key, data] of entries) {
    if (!data) continue;
    let next = data;
    let changed = false;
    for (const patch of patches) {
      const date = (
        patch.type === "delete" ? patch.loggedAt : patch.log.loggedAt
      ).slice(0, 10);
      if (!keyCoversDate(key, date)) continue;
      next = applyPatch(next, patch);
      changed = true;
    }
    if (changed) qc.setQueryData(key, next);
  }
  return snapshot;
}

/** 실패 시 스냅샷 복원. */
function rollbackLogs(snapshot: LogCacheSnapshot | null): void {
  if (!snapshot) return;
  const qc = getQueryClient();
  if (!qc) return;
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

// ── RPC 호출 ────────────────────────────────────────────────────────────────

/**
 * 슬롯 1개 원자 교체 — upsert_work_log(p_logged_at, p_skipped, p_entries).
 *
 * p_entries는 항목 배열 전체다(전량 DELETE 후 재삽입 — 부분 수정 경로 없음). sort_order는
 * 넘기지 않는다 — RPC가 배열 순서를 표시 순서로 쓴다(0500 ⑥). 반환은 슬롯 id다.
 */
async function callUpsertWorkLog(input: {
  /** 사용자 시간대 벽시계 "YYYY-MM-DDTHH:mm:00" */
  loggedAt: string;
  tz: string;
  skipped: boolean;
  entries: WorkLogEntryInput[];
}): Promise<string> {
  const entries: Json = input.skipped
    ? []
    : input.entries.map((e) => ({
        category_id: e.categoryId,
        task_id: e.taskId ?? null,
        memo: e.memo?.trim() || null,
        project_id: e.taskId ? null : (e.projectId ?? null),
      }));
  const { data, error } = await getSupabaseBrowserClient().rpc(
    "upsert_work_log",
    {
      p_logged_at: localSlotToUtc(input.loggedAt, input.tz),
      p_skipped: input.skipped,
      p_entries: entries,
    },
  );
  if (error) throw refineLogError(error);
  return data as string;
}

export interface UpsertLogInput {
  /** "YYYY-MM-DDTHH:mm:00" (사용자 시간대 벽시계) */
  loggedAt: string;
  /** 슬롯의 항목 전체(1개 이상) — 배열 순서가 표시 순서다 */
  entries: WorkLogEntryInput[];
}

/** 단일 슬롯 기록 upsert (F-LOG-02·04) — 보관 카테고리·항목 상한은 RPC·DB가 강제한다 */
export async function upsertWorkLog(input: UpsertLogInput): Promise<WorkLog> {
  await requireUserId();
  const tz = currentTimezone();
  assertSlotBoundary(input.loggedAt);
  assertEntries(input.entries);

  const snapshot = beginOptimisticLogs([
    {
      type: "upsert",
      log: optimisticLog({
        loggedAt: input.loggedAt,
        entries: input.entries,
        skipped: false,
      }),
    },
  ]);
  try {
    const id = await callUpsertWorkLog({
      loggedAt: input.loggedAt,
      tz,
      skipped: false,
      entries: input.entries,
    });
    await invalidateAll();
    // RPC 반환은 슬롯 id뿐이라 행 매퍼(dbToWorkLog)를 쓸 수 없다. 방금 보낸 입력이 곧
    // 저장된 값이므로(항목 배열 원자 교체) 그것으로 도메인 객체를 조립한다 —
    // 서버 정본(항목 id 포함)은 뒤따르는 invalidateAll 재조회가 가져온다.
    return {
      id,
      loggedAt: input.loggedAt,
      skipped: false,
      entries: optimisticEntries(input.entries),
    };
  } catch (e) {
    rollbackLogs(snapshot);
    throw refineLogError(e);
  }
}

/**
 * 연속 구간 일괄 입력 (F-LOG-03) — 같은 항목 배열을 구간의 모든 슬롯에 넣는다.
 *
 * **슬롯당 RPC 1회다** — upsert_work_log는 슬롯 하나를 대상으로 하고 다중 슬롯을 받는 RPC가
 * 없다(db_migration의 앱 RPC 14종 전수 확인). 따라서 구간 입력은 더 이상 한 트랜잭션이
 * 아니며, 중간 실패 시 앞선 슬롯의 저장이 남는다. 낙관적 캐시는 전량 롤백되지만 서버 상태는
 * 부분 반영이므로, 성공·실패 어느 쪽이든 invalidateAll 재조회가 실제 상태를 회수한다.
 */
export async function upsertWorkLogRange(input: {
  loggedAts: string[];
  entries: WorkLogEntryInput[];
}): Promise<void> {
  await requireUserId();
  const tz = currentTimezone();
  input.loggedAts.forEach(assertSlotBoundary);
  assertEntries(input.entries);

  const snapshot = beginOptimisticLogs(
    input.loggedAts.map((loggedAt) => ({
      type: "upsert" as const,
      log: optimisticLog({ loggedAt, entries: input.entries, skipped: false }),
    })),
  );
  try {
    await Promise.all(
      input.loggedAts.map((loggedAt) =>
        callUpsertWorkLog({
          loggedAt,
          tz,
          skipped: false,
          entries: input.entries,
        }),
      ),
    );
    await invalidateAll();
  } catch (e) {
    rollbackLogs(snapshot);
    // 부분 반영 가능성이 있으므로 실패 경로에서도 서버 정본을 회수한다.
    // 회수 자체의 실패로 원인 에러를 가리지 않는다.
    try {
      await invalidateAll();
    } catch {
      // 재조회 실패는 다음 포커스 복귀가 다시 시도한다.
    }
    throw refineLogError(e);
  }
}

/**
 * 기록 삭제 — tz 변환한 logged_at 로 슬롯 행을 지운다. RLS(work_logs_delete)가 본인 행만 허용.
 * 항목(work_log_entries)은 복합 FK ON DELETE CASCADE로 함께 사라진다(0050) — 별도 삭제가 없다.
 */
export async function deleteWorkLog(loggedAt: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const userId = await requireUserId();
  const tz = currentTimezone();

  const snapshot = beginOptimisticLogs([{ type: "delete", loggedAt }]);
  try {
    const { error } = await supabase
      .from("work_logs")
      .delete()
      .eq("user_id", userId)
      .eq("logged_at", localSlotToUtc(loggedAt, tz));
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    rollbackLogs(snapshot);
    throw refineLogError(e);
  }
}

/**
 * 건너뛰기 (F-QUICK-05) — skipped=true 영속, 누락 재질의에서 제외.
 * 신 구조에서 건너뜀은 **항목 0행**으로 표현하므로 p_entries에 빈 배열을 보낸다.
 * 기존 항목이 있던 슬롯이면 RPC의 전량 DELETE가 그것을 함께 비운다(0500 ⑤).
 */
export async function skipSlot(loggedAt: string): Promise<void> {
  await requireUserId();
  const tz = currentTimezone();
  assertSlotBoundary(loggedAt);

  const snapshot = beginOptimisticLogs([
    { type: "upsert", log: optimisticLog({ loggedAt, entries: [], skipped: true }) },
  ]);
  try {
    await callUpsertWorkLog({ loggedAt, tz, skipped: true, entries: [] });
    await invalidateAll();
  } catch (e) {
    rollbackLogs(snapshot);
    throw refineLogError(e);
  }
}
