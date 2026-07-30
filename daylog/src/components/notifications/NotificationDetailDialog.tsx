"use client";

// 알림 상세 팝업 — 알림센터에서 행을 선택하면 **이 팝업만** 열린다(2026-07-30 사용자 확정).
//
// 종전에는 행 선택이 곧 딥링크 이동이었다(router.push). 그래서 알림 내용을 끝까지 읽기 전에
// 화면이 바뀌고, 목록에서 1줄로 잘린 본문을 확인하려면 되돌아와야 했다. 이제 화면 전환은
// **사용자가 바로가기를 눌렀을 때만** 일어난다 — 읽기와 이동을 분리한 것이 이 팝업의 목적이다.
//
// 팝업 안에 또 팝업을 띄우지 않는다(UI 원칙) — 스누즈·삭제 같은 행 액션은 목록 행의 메뉴가
// 계속 담당하고, 여기에는 읽기와 이동만 둔다. 본문은 실측상 45자 이내라(notifications 테이블)
// 내부 스크롤 축을 만들지 않는다. 그래도 긴 본문이 들어오면 팝업이 늘어나되 줄바꿈으로
// 흘러가도록 pre-wrap + overflow-wrap만 둔다.

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import {
  formatAbsoluteTime,
  formatRelativeTime,
  formatSnoozeUntil,
  isResurfaced,
  isSnoozed,
  notificationGroupOf,
  notificationIcon,
  notificationKindLabel,
  notificationLinkLabel,
  NOTIFICATION_GROUP_LABEL,
} from "@/lib/notifications/meta";
import type { AppNotification } from "@/lib/types";
import { cn } from "@/lib/utils";
import "./NotificationDetailDialog.css";

interface NotificationDetailDialogProps {
  notification: AppNotification;
  /** 수신자 timezone — 시각 표기 기준(목록 행과 같은 기준을 쓴다) */
  timeZone: string;
  /** 목록이 공유하는 "지금" — 상대 시각·스누즈 판정이 목록과 어긋나지 않게 그대로 받는다 */
  now: Date;
  onClose: () => void;
  /** 바로가기 — 이동은 이 콜백을 부른 뒤에만 일어난다 */
  onNavigate: () => void;
}

export function NotificationDetailDialog({
  notification: n,
  timeZone,
  now,
  onClose,
  onNavigate,
}: NotificationDetailDialogProps) {
  const group = notificationGroupOf(n.kind);
  const unread = n.readAt === null;
  const snoozed = isSnoozed(n, now);
  const resurfaced = isResurfaced(n, now);

  return (
    <Dialog
      open
      onClose={onClose}
      title="알림 상세"
      icon="notifications"
      size="sm"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            닫기
          </Button>
          {/* 화면 전환의 유일한 진입점 — 누르지 않으면 이 화면에 머문다 */}
          <Button
            icon="open_in_new"
            onClick={onNavigate}
            title={`${notificationLinkLabel(n.linkPath)} — 알림과 연결된 화면으로 이동합니다`}
          >
            {notificationLinkLabel(n.linkPath)}
          </Button>
        </>
      }
    >
      <div className="notif-detail">
        <div className="notif-detail__head">
          <span
            className={cn("notif-detail__icon", `notif-row__icon--${group}`)}
            aria-hidden
          >
            <Icon name={notificationIcon(n.kind)} size={22} />
          </span>
          <div className="notif-detail__heading">
            <p className="notif-detail__kind">
              {NOTIFICATION_GROUP_LABEL[group]} · {notificationKindLabel(n.kind)}
            </p>
            {/* 제목은 목록에서 1줄로 잘리므로 여기서는 전문을 보여준다 */}
            <h3 className="notif-detail__title">{n.title}</h3>
          </div>
        </div>

        <div className="notif-detail__badges">
          <Badge
            variant={unread ? "primary" : "neutral"}
            icon={unread ? "mark_email_unread" : "mark_email_read"}
          >
            {unread ? "미읽음" : "읽음"}
          </Badge>
          {n.itemCount > 1 && (
            <Badge variant="primary">{n.itemCount}건 묶임</Badge>
          )}
          {resurfaced && (
            <Badge variant="warning" icon="notifications_active">
              다시 알림
            </Badge>
          )}
          {snoozed && n.snoozeUntil && (
            <Badge variant="neutral" icon="snooze">
              {formatSnoozeUntil(n.snoozeUntil, timeZone, now)}까지 스누즈
            </Badge>
          )}
        </div>

        {n.body && <p className="notif-detail__body">{n.body}</p>}

        <dl className="notif-detail__meta">
          <div className="notif-detail__meta-row">
            <dt>도착</dt>
            <dd>
              <time dateTime={n.createdAt}>
                {formatAbsoluteTime(n.createdAt, timeZone)}
              </time>
              <span className="notif-detail__meta-rel">
                {formatRelativeTime(n.createdAt, timeZone, now)}
              </span>
            </dd>
          </div>
          {n.readAt && (
            <div className="notif-detail__meta-row">
              <dt>읽음</dt>
              <dd>
                <time dateTime={n.readAt}>
                  {formatAbsoluteTime(n.readAt, timeZone)}
                </time>
              </dd>
            </div>
          )}
        </dl>
      </div>
    </Dialog>
  );
}
