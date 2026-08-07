"use client";

// 알림 목록의 한 행 — 아이콘(그룹 톤)·제목·본문 1줄·상대 시각·상태 라벨·행 액션.
// (계약 .omc/handoffs/notifications_contract.md §4)
//
// **행 열기와 행 액션을 형제로 둔다.** 행 전체를 클릭 대상으로 만들면 그 안의 액션 버튼이
// 중첩 인터랙티브가 되고(button 안 button은 무효 마크업), tabIndex+role="button"으로 흉내
// 내면 ul>li의 목록 시맨틱이 깨진다. 그래서 li는 순수 listitem으로 두고, 열기 영역만
// 진짜 <button>으로 만들어 액션 영역과 나란히 배치한다 — 네이티브 버튼이라 Enter·Space·
// 포커스 링·스크린리더 안내가 전부 공짜로 따라오고 stopPropagation도 필요 없다.
//
// 높이는 모든 행이 같아야 한다 — 목록 쪽 크기(perPage)를 표본 행 하나의 높이로 산출하기
// 때문이다(NotificationsView.measurePerPage). 그래서 제목·본문은 각각 1줄 말줄임이고
// 배지는 줄바꿈하지 않는다(NotificationsView.css).

import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import {
  formatAbsoluteTime,
  formatRelativeTime,
  formatSnoozeUntil,
  isResurfaced,
  isSnoozed,
  notificationGroupOf,
  notificationIcon,
  notificationKindLabel,
  snoozeOptions,
} from "@/lib/notifications/meta";
import { type AppNotification } from "@/lib/types";
import { cn } from "@/lib/utils";

interface NotificationRowProps {
  notification: AppNotification;
  /** 수신자 timezone — 상대 시각·스누즈 시각의 기준(계약 §4) */
  timeZone: string;
  /** 수신자 근무 시작 시각 "HH:MM" — "내일 아침" 프리셋 산출 입력 */
  workStart: string;
  /** 목록 전체가 공유하는 "지금". 행마다 new Date()를 부르면 같은 화면에서 기준이 갈린다 */
  now: Date;
  /** 이 행의 뮤테이션이 왕복 중 — 연타로 중복 요청이 나가지 않게 잠근다 */
  busy: boolean;
  /** 아래쪽 행 — 드롭다운을 위로 편다(화면 밖으로 나가 잘리는 것을 막는다) */
  flipMenu: boolean;
  onOpen: () => void;
  onToggleRead: () => void;
  onSnooze: (untilIso: string) => void;
  /** "날짜·시각 직접 지정…" 선택 — 행은 다이얼로그를 소유하지 않고 열기만 요청한다 */
  onSnoozeCustom: () => void;
  onUnsnooze: () => void;
  onDelete: () => void;
}

export function NotificationRow({
  notification: n,
  timeZone,
  workStart,
  now,
  busy,
  flipMenu,
  onOpen,
  onToggleRead,
  onSnooze,
  onSnoozeCustom,
  onUnsnooze,
  onDelete,
}: NotificationRowProps) {
  const group = notificationGroupOf(n.kind);
  const unread = n.readAt === null;
  const snoozed = isSnoozed(n, now);
  const resurfaced = isResurfaced(n, now);
  const relative = formatRelativeTime(n.createdAt, timeZone, now);
  const absolute = formatAbsoluteTime(n.createdAt, timeZone);

  const items: MenuItem[] = [];
  // 스누즈는 **모든 알림에 낸다**(2026-08-07 F-NTF-06 개정 — 종전에는 행동 요구형 6종·미읽음
  // 한정이었고, 그 결과 계정에 따라 메뉴에 스누즈가 한 번도 뜨지 않았다. 근거는 types.ts의
  // SNOOZABLE_KINDS 삭제 주석). 이미 스누즈 중이어도 프리셋을 그대로 내 **시각 재설정**이
  // 되게 한다 — 30분 미뤘다가 더 미루려면 해제 후 다시 걸어야 하는 왕복이 사라진다.
  for (const option of snoozeOptions(now, timeZone, workStart)) {
    items.push({
      icon: "snooze",
      label: option.label,
      onSelect: () => onSnooze(option.untilIso),
      disabled: busy,
    });
  }
  // 직접 지정(2026-08-07) — 프리셋 4종은 "얼마나 미룰까"만 고르게 한다. 다음 주 화요일
  // 회의 직전 같은 시점은 어느 프리셋에도 없어 사용자가 시각을 직접 정할 표면이 필요하다.
  // 프리셋 바로 뒤에 두어 "미루기" 항목끼리 모이게 한다(삭제 앞 구분선이 경계다).
  items.push({
    icon: "edit_calendar",
    label: "날짜·시각 직접 지정…",
    onSelect: onSnoozeCustom,
    disabled: busy,
  });
  if (snoozed) {
    items.push({
      icon: "notifications_active",
      label: "스누즈 해제 · 지금 다시 알림",
      onSelect: onUnsnooze,
      disabled: busy,
    });
  }
  // 삭제는 즉시 hard delete이며 실행 취소가 없다(계약 §4) — 확인 팝업을 겹치는 대신
  // 항목 문면에 되돌릴 수 없음을 명시한다(팝업 내 팝업 금지 원칙).
  items.push({
    icon: "delete",
    label: "삭제 · 되돌릴 수 없습니다",
    danger: true,
    disabled: busy,
    onSelect: onDelete,
    dividerBefore: items.length > 0,
  });

  return (
    <li
      className={cn(
        "notif-row",
        unread && "notif-row--unread",
        busy && "notif-row--busy",
      )}
    >
      <button
        type="button"
        className="notif-row__open state-layer"
        // 선택은 상세 팝업만 연다 — 화면 전환은 팝업의 바로가기 버튼이 담당한다
        // (2026-07-30 사용자 확정). 안내 문구가 실제 동작과 어긋나면 스크린리더
        // 사용자는 "이동한다"는 예고를 믿고 누른 뒤 방향을 잃는다.
        aria-label={`${notificationKindLabel(n.kind)} — ${n.title}. ${absolute}. 선택하면 상세 내용을 봅니다.`}
        onClick={onOpen}
      >
        <span
          className={cn("notif-row__icon", `notif-row__icon--${group}`)}
          aria-hidden
        >
          <Icon name={notificationIcon(n.kind)} size={20} />
        </span>

        <span className="notif-row__main">
          <span className="notif-row__head">
            {unread && <span className="notif-row__dot" aria-hidden />}
            <span className="notif-row__title" title={n.title}>
              {n.title}
            </span>
            {n.itemCount > 1 && (
              <Badge variant="primary" className="notif-row__badge">
                {n.itemCount}건
              </Badge>
            )}
            {resurfaced && (
              <Badge
                variant="warning"
                icon="notifications_active"
                className="notif-row__badge"
              >
                다시 알림
              </Badge>
            )}
            {snoozed && n.snoozeUntil && (
              <Badge
                variant="neutral"
                icon="snooze"
                className="notif-row__badge"
              >
                {formatSnoozeUntil(n.snoozeUntil, timeZone, now)}까지 스누즈
              </Badge>
            )}
          </span>
          {n.body && (
            <span className="notif-row__body" title={n.body}>
              {n.body}
            </span>
          )}
        </span>

        <time
          className="notif-row__time"
          dateTime={n.createdAt}
          title={absolute}
        >
          {relative}
        </time>
      </button>

      <span className="notif-row__actions">
        <IconButton
          icon={unread ? "mark_email_read" : "mark_email_unread"}
          label={
            unread
              ? `'${n.title}' 읽음으로 표시`
              : `'${n.title}' 읽지 않음으로 표시`
          }
          size="sm"
          disabled={busy}
          onClick={onToggleRead}
        />
        <Menu
          align="right"
          className={cn("notif-row__menu", flipMenu && "notif-row__menu--up")}
          items={items}
          trigger={({ toggle }) => (
            <IconButton
              icon="more_vert"
              label={`'${n.title}' 알림 관리 메뉴`}
              size="sm"
              onClick={toggle}
            />
          )}
        />
      </span>
    </li>
  );
}
