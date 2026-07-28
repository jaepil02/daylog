"use client";

// 설정·카테고리 변이 래퍼 — mock api.ts(SETTINGS 섹션)와 동일 이름·시그니처.
// 검증 문구는 mock을 재사용하고, 최종 무결성은 DB CHECK/부분 UQ/RLS가 강제한다.
// 성공 후 invalidateAll()로 관련 조회를 갱신한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToCategory } from "@/lib/data/mappers";
import { hmToMinutes } from "@/lib/time";
import { ApiError } from "@/lib/types";
import type {
  Category,
  MailSettings,
  NotificationSettings,
} from "@/lib/types";
import type { Json, TablesUpdate } from "@/lib/supabase/types";

function sb() {
  return getSupabaseBrowserClient();
}

function validationError(message: string): ApiError {
  return new ApiError("common.validation_failed", 400, message);
}

// ── 프로필 ───────────────────────────────────────────────────────────────────
export interface UpdateProfileInput {
  displayName: string;
  timezone: string;
  /** "HH:MM" (벽시계) */
  workStart: string;
  /** "HH:MM" (벽시계) */
  workEnd: string;
  /**
   * 프로필 사진 경로(avatars 버킷). 생략하면 건드리지 않고, null이면 지운다 —
   * "안 보냄"과 "비움"이 구분되어야 사진 없는 저장이 기존 사진을 지우지 않는다.
   * is_admin·email·disclosure_ack_at은 여기서 다루지 않는다(각각 profiles_admin_guard·
   * 발급 경로·complete_onboarding 소관).
   */
  avatarUrl?: string | null;
}

/** F-SET-01 — 표시명·시간대·근무시간 저장. work_start/end는 "HH:MM" 그대로 time 컬럼에 저장. */
export async function updateProfile(input: UpdateProfileInput): Promise<void> {
  const supabase = sb();
  const userId = await requireUserId();
  const name = input.displayName.trim();
  if (name.length < 1 || name.length > 30) {
    throw validationError("표시명은 1~30자여야 합니다.");
  }
  if (hmToMinutes(input.workEnd) <= hmToMinutes(input.workStart)) {
    throw validationError("근무 종료 시각은 시작 시각보다 늦어야 합니다.");
  }
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: name,
        timezone: input.timezone,
        work_start: input.workStart,
        work_end: input.workEnd,
        ...(input.avatarUrl !== undefined
          ? { avatar_url: input.avatarUrl }
          : {}),
      })
      .eq("id", userId);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

// ── 카테고리 ─────────────────────────────────────────────────────────────────
//
// **전사 공용 단일 세트다** — categories에 user_id 컬럼이 없다(db_migration/0030_categories.sql).
// 읽기는 인증 사용자 전원, 쓰기는 admin 전용이며(categories_insert = is_admin() AND
// created_by = auth.uid()) 활성 명칭 유일성도 사용자별이 아니라 **전역**이다.
// DELETE 정책이 없어 정리는 archived_at UPDATE(보관)로만 한다.

/** F-SET-02 — 카테고리 추가(admin). sort_order = 활성 카테고리 최대 + 1. */
export async function createCategory(input: {
  name: string;
  color: string;
}): Promise<Category> {
  const supabase = sb();
  const userId = await requireUserId();
  const name = input.name.trim();
  if (name.length < 1 || name.length > 20) {
    throw validationError("카테고리 이름은 1~20자여야 합니다.");
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) {
    throw validationError("색상은 #RRGGBB 형식이어야 합니다.");
  }
  try {
    // 활성 카테고리로 중복 이름 검사 + 다음 sort_order 산출(부분 UQ와 동일 기준)
    const { data: active, error: selError } = await supabase
      .from("categories")
      .select("name, sort_order")
      .is("archived_at", null);
    if (selError) throw toApiError(selError);
    if ((active ?? []).some((c) => c.name === name)) {
      throw validationError("같은 이름의 카테고리가 이미 있습니다.");
    }
    const nextSort =
      Math.max(0, ...(active ?? []).map((c) => c.sort_order)) + 1;

    const { data, error } = await supabase
      .from("categories")
      .insert({
        name,
        color: input.color,
        sort_order: nextSort,
        // WITH CHECK가 created_by = auth.uid()를 요구한다 — 타인 명의 생성 차단
        created_by: userId,
      })
      .select()
      .single();
    if (error) throw toApiError(error);
    await invalidateAll();
    return dbToCategory(data);
  } catch (e) {
    throw toApiError(e);
  }
}

/**
 * F-SET-03 · F-SET-08 — 이름/색/생산성 가중치 편집.
 * 이름은 활성 중복 차단, 색은 #RRGGBB 형식, 가중치는 0~1이다.
 *
 * **가중치가 여기 있는 이유**: productivity_weight는 효율의 업무 집중 비중 산출 입력이고
 * (REQ-SET-11) 쓰기는 admin 전용이다(categories_update = is_admin()). 카테고리 이름으로
 * 업무 여부를 판단하는 로직을 두지 않기 위한 축이라, 이름·색과 같은 편집 경로에 둔다.
 */
export async function updateCategory(
  id: string,
  patch: { name?: string; color?: string; productivityWeight?: number },
): Promise<void> {
  const supabase = sb();
  await requireUserId();
  const update: TablesUpdate<"categories"> = {};
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length < 1 || name.length > 20) {
      throw validationError("카테고리 이름은 1~20자여야 합니다.");
    }
    const { data: active, error: selError } = await supabase
      .from("categories")
      .select("id, name")
      .is("archived_at", null);
    if (selError) throw toApiError(selError);
    if ((active ?? []).some((c) => c.id !== id && c.name === name)) {
      throw validationError("같은 이름의 카테고리가 이미 있습니다.");
    }
    update.name = name;
  }
  if (patch.color !== undefined) {
    if (!/^#[0-9a-fA-F]{6}$/.test(patch.color)) {
      throw validationError("색상은 #RRGGBB 형식이어야 합니다.");
    }
    update.color = patch.color;
  }
  if (patch.productivityWeight !== undefined) {
    const weight = patch.productivityWeight;
    if (!Number.isFinite(weight) || weight < 0 || weight > 1) {
      throw validationError("생산성 가중치는 0~1 사이여야 합니다.");
    }
    // 컬럼이 numeric(3,2)라 소수 셋째 자리부터는 DB가 반올림해 저장한다. 화면에 남은 값과
    // 저장된 값이 갈리지 않도록 보내기 전에 같은 자리로 맞춘다.
    update.productivity_weight = Math.round(weight * 100) / 100;
  }
  try {
    const { error } = await supabase
      .from("categories")
      .update(update)
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** F-SET-03 — 카테고리 보관(soft delete). 기존 기록은 보존된다. */
export async function archiveCategory(id: string): Promise<void> {
  const supabase = sb();
  await requireUserId();
  try {
    const { error } = await supabase
      .from("categories")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** F-SET-02 — 순서 변경. orderedIds 순서대로 sort_order를 1..n으로 재부여. */
export async function reorderCategories(orderedIds: string[]): Promise<void> {
  const supabase = sb();
  await requireUserId();
  try {
    // sort_order에 유니크 제약이 없어 재인덱싱 병렬 갱신이 안전하다.
    await Promise.all(
      orderedIds.map(async (id, index) => {
        const { error } = await supabase
          .from("categories")
          .update({ sort_order: index + 1 })
          .eq("id", id);
        if (error) throw toApiError(error);
      }),
    );
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

// ── 알림·메일 설정 ────────────────────────────────────────────────────────────
/** F-SET-04 — 알림 설정 부분 갱신. 주기 30/60, 스누즈 1~30, 제외 시간대 종료>시작. */
export async function updateNotificationSettings(
  patch: Partial<NotificationSettings>,
): Promise<void> {
  const supabase = sb();
  const userId = await requireUserId();
  const update: TablesUpdate<"notification_settings"> = {};
  if (patch.enabled !== undefined) update.enabled = patch.enabled;
  if (patch.intervalMinutes !== undefined) {
    if (patch.intervalMinutes !== 30 && patch.intervalMinutes !== 60) {
      throw validationError("알림 주기는 30분 또는 60분만 가능합니다.");
    }
    update.interval_minutes = patch.intervalMinutes;
  }
  // snooze_minutes는 다루지 않는다 — 스누즈는 알림센터의 알림별 축(notifications.snooze_until)
  // 하나뿐이며, 컬럼은 하위 호환으로만 남아 있다(NotificationSection.tsx 헤더).
  if (patch.excludeWeekends !== undefined) {
    update.exclude_weekends = patch.excludeWeekends;
  }
  if (patch.exclusions !== undefined) {
    for (const range of patch.exclusions) {
      if (hmToMinutes(range.end) <= hmToMinutes(range.start)) {
        throw validationError("제외 시간대의 종료는 시작보다 늦어야 합니다.");
      }
    }
    update.exclusions = patch.exclusions as unknown as Json;
  }
  try {
    const { error } = await supabase
      .from("notification_settings")
      .update(update)
      .eq("user_id", userId);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/**
 * F-MAIL-01 — 메일 설정 부분 갱신.
 *
 * 신 스키마의 mail_settings는 3필드다(db_migration/0010_profiles_settings.sql):
 *   receive_enabled(마스터 수신 토글) · daily_report_enabled(일일 보고) · reminder_enabled(리마인더).
 * 구 scheduled_enabled는 daily_report_enabled로 갈렸고 리마인더가 독립 토글이 되었다.
 *
 * **수신을 끄면 하위 둘도 함께 꺼진다** — 마스터가 꺼진 채 하위가 켜져 있으면 화면은 "받는 중"으로
 * 보이는데 claim_mail_send가 mail.disabled로 전부 끊는다(0530 §2 ①). 계정 발급 직후의 DEFAULT도
 * 같은 형태다(마스터만 true · 하위 둘 false).
 */
export async function updateMailSettings(
  patch: Partial<MailSettings>,
): Promise<void> {
  const supabase = sb();
  const userId = await requireUserId();
  const update: TablesUpdate<"mail_settings"> = {};
  if (patch.receiveEnabled !== undefined) {
    update.receive_enabled = patch.receiveEnabled;
  }
  if (patch.dailyReportEnabled !== undefined) {
    update.daily_report_enabled = patch.dailyReportEnabled;
  }
  if (patch.reminderEnabled !== undefined) {
    update.reminder_enabled = patch.reminderEnabled;
  }
  if (patch.receiveEnabled === false) {
    update.daily_report_enabled = false;
    update.reminder_enabled = false;
  }
  try {
    const { error } = await supabase
      .from("mail_settings")
      .update(update)
      .eq("user_id", userId);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}
