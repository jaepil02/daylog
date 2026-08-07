"use client";

// 알림 변이 래퍼 — .omc/handoffs/notifications_contract.md §3 시그니처 고정.
//
// notifications는 append-only 정본이라 **INSERT 정책이 없다**(alarm.md §5.2 — 기록은
// definer 트리거·definer RPC·service role만). 그래서 이 파일은 read_at·snooze_until 갱신과
// 삭제만 다룬다. BEFORE UPDATE 컬럼 가드(계약 §2)가 그 외 컬럼 변경을 거부하므로, 여기서
// update()에 싣는 값은 항상 read_at·snooze_until뿐이어야 한다.
//
// 소유자 격리는 RLS(notifications_update/delete = 본인만)가 최종 강제한다 — tasks.ts
// deleteTask와 같은 관례로 .eq("id", …)만 걸고 user_id 재검증은 원칙적으로 생략하되,
// id 없이 전체를 건드리는 markAllNotificationsRead만 예외로 user_id 필터를 명시한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";

function sb() {
  return getSupabaseBrowserClient();
}

/** 알림 읽음 처리(다건) — 목록 다중 선택·행 클릭(딥링크 이동 전 읽음) 공용 */
export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await requireUserId();
  try {
    const { error } = await sb()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", ids);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** 알림 안읽음 되돌리기(단건 — 행 액션의 읽음/안읽음 토글) */
export async function markNotificationUnread(id: string): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb()
      .from("notifications")
      .update({ read_at: null })
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/**
 * 미읽음 전체 읽음 처리(PageHeader "모두 읽음" 액션).
 * **스누즈 포함** — snooze_until 조건 없이 read_at IS NULL 전체를 읽음으로 돌린다(계약 §3 주석).
 */
export async function markAllNotificationsRead(): Promise<void> {
  const uid = await requireUserId();
  try {
    const { error } = await sb()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", uid)
      .is("read_at", null);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** 알림 삭제(단건 — 개별 삭제. 읽음 일괄 삭제는 소비처가 이 함수를 반복 호출한다) */
export async function deleteNotification(id: string): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().from("notifications").delete().eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/**
 * 알림 스누즈(alarm.md §4.2) — 지정 시각까지 벨 배지·기본 목록에서 숨기고 스누즈됨 탭으로 옮긴다.
 *
 * **kind·읽음 여부를 가리지 않는다**(2026-08-07 F-NTF-06 개정). 종전에는 화면이
 * SNOOZABLE_KINDS로 버튼을 감추고 여기서 read_at IS NULL을 최종 방어로 걸었는데, 그 두 겹이
 * 겹쳐 admin 계정에서는 스누즈가 아예 닿지 않았다(types.ts SNOOZABLE_KINDS 삭제 주석 참조).
 * 이제 어떤 알림을 미룰지는 수신자가 정하고, 서버가 강제하는 것은 "본인 행의 snooze_until만
 * 바꿀 수 있다"는 notifications_column_guard(0600)뿐이다.
 *
 * 이미 스누즈 중인 알림에 다시 부르면 시각이 갱신된다(재설정) — 별도 경로를 두지 않는다.
 */
export async function snoozeNotification(
  id: string,
  untilIso: string,
): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb()
      .from("notifications")
      .update({ snooze_until: untilIso })
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}

/** 스누즈 해제 — 접힘 섹션에서 만료 전 수동으로 꺼내 보기 */
export async function unsnoozeNotification(id: string): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb()
      .from("notifications")
      .update({ snooze_until: null })
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}
