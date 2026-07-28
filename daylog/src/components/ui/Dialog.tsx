"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import "./Dialog.css";

// 포커스 순환 대상 — disabled·tabindex -1 제외
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** material symbols 아이콘 이름 — 헤더 좌측 */
  icon?: string;
  size?: "sm" | "md" | "lg";
  /** 하단 액션 버튼 영역 */
  actions?: ReactNode;
  /** 헤더 우측 닫기 버튼 표시 */
  showClose?: boolean;
  /**
   * 패널(.m3-dialog)에 추가로 붙는 클래스 — 옵셔널이라 기존 호출부는 그대로 동작한다.
   * 공용 사이즈 프리셋(sm/md/lg)을 건드리지 않고 **특정 다이얼로그 하나만** 예외적으로
   * 상한을 조정해야 할 때 쓴다(예: 팀 지표 팝업 — team-metric-pagination.md 3차 계약).
   * 소비처 CSS에서 `.m3-dialog.<그 클래스>` 형태의 복합 셀렉터로 덮어써야 소스 순서와
   * 무관하게 `.m3-dialog--md` 같은 프리셋을 확실히 이긴다(단일 클래스는 동률 특이도라
   * 스타일시트 로드 순서에 좌우된다).
   */
  className?: string;
  children: ReactNode;
}

/** M3 다이얼로그 — portal + scrim + esc/외부 클릭 닫기 + 스크롤 잠금 */
export function Dialog({
  open,
  onClose,
  title,
  icon,
  size = "md",
  actions,
  showClose = false,
  className,
  children,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // onClose는 호출부 대부분이 인라인 화살표라 리렌더마다 아이덴티티가 바뀐다 — 이펙트
  // 의존성에 넣으면 부모 state 타이핑마다 재실행돼 panel.focus()가 입력 포커스를
  // 강탈한다(입력 유실 회귀). 최신 참조는 ref로 들고 이펙트는 open 전이에만 묶는다.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // 복원 대상은 "열리기 직전" 포커스(트리거)다 — 이펙트 시점에는 자식 autoFocus가 이미
  // 커밋돼 다이얼로그 내부 입력이 잡히고, 그 노드는 닫힐 때 제거돼 복원이 불가하다(body
  // 낙하 회귀). 닫힘→열림 전이를 렌더 단계에서 감지해 자식 마운트 전에 캡처한다.
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current) {
    wasOpenRef.current = true;
    if (typeof document !== "undefined") {
      const ae = document.activeElement as HTMLElement | null;
      prevFocusRef.current = ae && ae !== document.body ? ae : null;
    }
  } else if (!open && wasOpenRef.current) {
    wasOpenRef.current = false;
  }

  // StrictMode 초기 마운트 이중 실행 대응 — 가짜 cleanup은 포털 ref까지 분리된 뒤라
  // 패널 생존 검사로는 판별할 수 없다(실측). 복원을 마이크로태스크로 미루고, 가짜
  // cleanup 직후 동기로 도는 두 번째 setup이 취소한다. 실제 닫힘·언마운트는 뒤따르는
  // setup이 없어 복원이 그대로 실행된다.
  const cancelRestoreRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    cancelRestoreRef.current = true;
    // 포커스 가둠(aria-modal 실효 조건) — 열릴 때 포커스를 패널 안으로 들이고, Tab은
    // 패널 안에서 순환, 닫히면 열기 전 요소로 복원한다. 자식이 autoFocus로 이미 패널
    // 안에 포커스를 잡았으면 존중한다(즉시 타이핑 UX — 패널 focus로 덮지 않는다).
    const openPanel = panelRef.current;
    if (openPanel && !openPanel.contains(document.activeElement)) {
      openPanel.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active != null && panel.contains(active);
      if (e.shiftKey) {
        if (!inside || active === first || active === panel) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      cancelRestoreRef.current = false;
      const prev = prevFocusRef.current;
      queueMicrotask(() => {
        if (cancelRestoreRef.current) return; // 가짜 cleanup — 재-setup이 취소함
        if (prev?.isConnected) prev.focus();
      });
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="m3-dialog__scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          // mousedown 기본동작의 포커스 이동(body)이 닫힘 후 트리거 복원과 경합한다
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn("m3-dialog", `m3-dialog--${size}`, className)}
      >
        <div className="m3-dialog__header">
          {icon && <Icon name={icon} size={24} className="m3-dialog__icon" />}
          <h2 className="m3-dialog__title">{title}</h2>
          {showClose && (
            <IconButton icon="close" label="닫기" size="sm" onClick={onClose} />
          )}
        </div>
        <div className="m3-dialog__body">{children}</div>
        {actions && <div className="m3-dialog__actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
