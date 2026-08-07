"use client";

// OS 알림 권한 안내 배너 (2026-08-07) — 알림 화면 상단에만 낸다.
//
// **권한을 자동으로 묻지 않는 이유**: 브라우저는 사용자 제스처 없이 부른 requestPermission을
// 무시하거나 차단한다(Chrome은 자동 요청을 거부한다). 그래서 "켜기" 버튼이 반드시 필요하고,
// 그 버튼을 알림 화면에 두는 것이 맥락상 가장 자연스럽다.
//
// **거부(denied) 상태에서는 버튼을 내지 않는다.** 한 번 거부되면 코드로 되돌릴 수 없고
// 브라우저·OS 설정에서 사용자가 직접 풀어야 한다 — 눌러도 아무 일이 없는 버튼을 두면
// "고장난 것"으로 읽힌다. 대신 어디서 푸는지 안내한다.
//
// 권한이 꺼져 있어도 **알림 기록은 그대로 쌓인다**(사용자 확정 2026-08-07) — 이 배너는
// 전달 수단에 대한 안내이지 알림 수신 자체의 조건이 아니다.

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import {
  enablePushNotifications,
  readPushState,
  type PushState,
} from "@/lib/push/client";

/** 권한은 이벤트로 바뀌지 않는다 — 구독할 대상이 없어 해지 함수만 돌려준다 */
const subscribeNoop = () => () => {};
/** 서버 렌더에는 Notification이 없다 — null이면 배너를 그리지 않아 하이드레이션이 어긋나지 않는다 */
const serverSnapshot = (): PushState | null => null;

export function PushPermissionBanner() {
  /**
   * 브라우저 권한 값 읽기.
   *
   * useEffect + setState로 하지 않는 이유: 이펙트 안 setState는 렌더 연쇄를 만들고
   * (react-hooks 린트가 잡는다), 이런 "React 밖의 값"을 읽는 정식 수단이
   * useSyncExternalStore다 — SSR 스냅샷을 따로 줄 수 있어 하이드레이션 불일치도 없다.
   */
  const detected = useSyncExternalStore(
    subscribeNoop,
    readPushState,
    serverSnapshot,
  );
  /** 켜기 버튼의 결과를 즉시 반영하는 덮어쓰기 값(권한 변경은 이벤트가 없어 재조회가 안 된다) */
  const [override, setOverride] = useState<PushState | null>(null);
  const state = override ?? detected;
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

  // 배너를 낼 이유가 없는 상태들 — 이미 켰거나, 이 브라우저가 지원하지 않거나, 키가 없다.
  // 키 미설정(로컬·미구성 배포)에서 켜기 버튼을 보이면 눌러도 실패만 한다.
  if (state === null || state === "granted" || state === "unsupported") return null;
  if (!vapidKey) return null;

  const enable = async () => {
    setBusy(true);
    try {
      const next = await enablePushNotifications(vapidKey);
      setOverride(next);
      if (next === "granted") {
        toast.success("OS 알림을 켰습니다. 이제 창을 닫아도 알림이 전달됩니다.");
      } else if (next === "denied") {
        toast.error("브라우저에서 알림이 차단되어 있습니다.");
      }
    } catch {
      toast.error("알림 권한을 설정하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="notif__push-banner" role="status">
      <Icon name={state === "denied" ? "notifications_off" : "notifications_active"} size={18} />
      {state === "denied" ? (
        <span className="notif__push-banner-text">
          OS 알림이 차단되어 있습니다. 브라우저 주소창의 자물쇠 아이콘 → 알림에서
          허용으로 바꾸면 창을 닫아도 알림을 받습니다. 차단 상태에서도 알림 내역은
          이 화면에 그대로 쌓입니다.
        </span>
      ) : (
        <>
          <span className="notif__push-banner-text">
            OS 알림을 켜면 창을 닫아 두어도 새 알림을 받습니다. 켜지 않아도 내역은
            이 화면에 쌓입니다.
          </span>
          <Button size="sm" variant="tonal" loading={busy} onClick={() => void enable()}>
            OS 알림 켜기
          </Button>
        </>
      )}
    </div>
  );
}
