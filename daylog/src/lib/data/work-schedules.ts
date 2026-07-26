"use client";

// 자율출근제·회사 정책 데이터 계층 — daily_work_schedules · app_settings.
// queries.ts append-only 규칙을 피해 leaves.ts·plan.ts 선례대로 도메인 파일로 분리한다.
//
// 정본: docs/06_api/19_work_schedules.md · docs/05_database/21_work_schedules_policy.md
//  - 쓰기는 본인 전용(리더도 못 쓴다 — 타인이 쓰면 그 사람 효율 분모를 조작). read = 본인 OR is_my_member.
//  - end_time은 클라이언트가 채운다(DB는 order CHECK만). 정책값은 소급되지 않는다.
//  - app_settings는 단일 행(id=1) UPDATE. INSERT/DELETE 정책 없음(시드가 만든다).

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import {
  dbToAppSettings,
  dbToDailyWorkSchedule,
} from "@/lib/data/mappers";
import { useProfile } from "@/lib/data/queries";
import { qk } from "@/lib/data/keys";
import { hmToMinutes } from "@/lib/time";
import { ApiError } from "@/lib/types";
import type { AppSettings, DailyWorkSchedule } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

function validationError(message: string): ApiError {
  return new ApiError("common.validation_failed", 400, message);
}

// ── 조회 ─────────────────────────────────────────────────────────────────────

/** 전사 근무 정책(app_settings 단일 행). 행이 없으면 null(파생 제안 보류 — 하드코딩 기본값 금지). */
export function useAppSettings(): AppSettings | null {
  const query = useQuery({
    queryKey: qk.appSettings,
    // 전사 공통·변경 드묾 — 긴 stale 후 admin 저장 시 invalidateAll로 갱신
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb()
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data ? dbToAppSettings(data) : null;
    },
  });
  return query.data ?? null;
}

/**
 * 기간 내 일별 근무 window. userId 생략 = 본인.
 *
 * **키에는 null(본인)이 들어가고 질의에는 확정 uid가 들어간다** — daily_work_schedules_select가
 * "본인 OR is_my_member"라 필터 없이 조회하면 리더 세션에서 팀원 행이 섞인다(leaves와 같은 규약).
 */
export function useWorkSchedules(
  from: string,
  to: string,
  userId?: string | null,
): DailyWorkSchedule[] | null {
  const profile = useProfile();
  const targetId = userId ?? profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.workSchedules(from, to, userId ?? null),
    enabled: Boolean(targetId),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("daily_work_schedules")
        .select("*")
        .eq("user_id", targetId!)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("work_date");
      if (error) throw error;
      return data.map(dbToDailyWorkSchedule);
    },
  });
  return query.data ?? null;
}

// ── 변이 ─────────────────────────────────────────────────────────────────────

export interface UpsertWorkScheduleInput {
  /** YYYY-MM-DD (사용자 시간대 기준 일자) */
  workDate: string;
  /** HH:MM 출근 */
  startTime: string;
  /** HH:MM 퇴근(호출부가 출근 + 기준 근무 + 휴게로 계산해 전달) */
  endTime: string;
}

/**
 * 일별 근무 window 저장(F-LOG-19·20 / REQ-LOG-22·23). 본인 전용.
 * onConflict (user_id, work_date) — 하루 1행. 최종 무결성은 DB CHECK(end>start)가 강제한다.
 */
export async function upsertWorkSchedule(
  input: UpsertWorkScheduleInput,
): Promise<void> {
  const supabase = sb();
  const userId = await requireUserId();
  if (hmToMinutes(input.endTime) <= hmToMinutes(input.startTime)) {
    throw new ApiError(
      "settings.invalid_work_schedule",
      422,
      "퇴근 시각은 출근 시각보다 늦어야 합니다.",
    );
  }
  try {
    const { error } = await supabase.from("daily_work_schedules").upsert(
      {
        user_id: userId,
        work_date: input.workDate,
        start_time: input.startTime,
        end_time: input.endTime,
      },
      { onConflict: "user_id,work_date" },
    );
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** 그날 설정 제거 → 개인 기본값(profiles) 폴백으로 복귀. 0행 삭제는 멱등 성공. */
export async function deleteWorkSchedule(workDate: string): Promise<void> {
  const supabase = sb();
  const userId = await requireUserId();
  try {
    const { error } = await supabase
      .from("daily_work_schedules")
      .delete()
      .eq("user_id", userId)
      .eq("work_date", workDate);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

export interface UpdateAppSettingsInput {
  /** HH:MM */
  checkinWindowStart: string;
  /** HH:MM */
  checkinWindowEnd: string;
  baseWorkMinutes: number;
  breakMinutes: number;
}

/**
 * 회사 근무 정책 저장(F-SET-06 / REQ-SET-08). admin 전용(RLS·비admin 42501 → settings.admin_only).
 * 단일 행이므로 UPDATE(id=1). 변경은 소급되지 않는다(과거 daily_work_schedules 불변).
 */
export async function updateAppSettings(
  input: UpdateAppSettingsInput,
): Promise<void> {
  const supabase = sb();
  await requireUserId();
  if (
    hmToMinutes(input.checkinWindowEnd) <= hmToMinutes(input.checkinWindowStart)
  ) {
    throw new ApiError(
      "settings.invalid_work_schedule",
      422,
      "출근 창 종료 시각은 시작 시각보다 늦어야 합니다.",
    );
  }
  if (input.baseWorkMinutes < 1 || input.baseWorkMinutes > 1440) {
    throw validationError("기준 근무 시간은 1~1440분이어야 합니다.");
  }
  if (input.breakMinutes < 0 || input.breakMinutes > 480) {
    throw validationError("휴게 시간은 0~480분이어야 합니다.");
  }
  try {
    const { error } = await supabase
      .from("app_settings")
      .update({
        checkin_window_start: input.checkinWindowStart,
        checkin_window_end: input.checkinWindowEnd,
        base_work_minutes: input.baseWorkMinutes,
        break_minutes: input.breakMinutes,
      })
      .eq("id", 1);
    if (error) {
      throw toApiError(error, {
        on42501: () =>
          new ApiError(
            "settings.admin_only",
            403,
            "회사 근무 정책은 관리자만 변경할 수 있습니다.",
          ),
        on23514: () =>
          new ApiError(
            "settings.invalid_work_schedule",
            422,
            "입력값이 정책 제약을 위반했습니다.",
          ),
      });
    }
    await invalidateAll();
  } catch (e) {
    throw toApiError(e, {
      on42501: () =>
        new ApiError(
          "settings.admin_only",
          403,
          "회사 근무 정책은 관리자만 변경할 수 있습니다.",
        ),
    });
  }
}
