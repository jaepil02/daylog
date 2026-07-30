"use client";

// 전역 토스트(스낵바) — ToastProvider는 루트 레이아웃에 마운트된다.
// 사용: const toast = useToast(); toast.error("실패했습니다"); toast.success("저장 완료");

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "@/lib/types";
import { Icon } from "./Icon";
import "./Toast.css";

type ToastVariant = "info" | "success" | "error";

/**
 * 토스트 안의 단일 액션(선택). 알림 도착 토스트의 "보기"처럼 **토스트를 닫는 것 말고
 * 할 일이 하나 더 있을 때만** 쓴다 — 누르면 실행 후 토스트가 닫힌다.
 */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastOptions {
  action?: ToastAction;
}

interface ToastEntry {
  id: number;
  message: string;
  variant: ToastVariant;
  action?: ToastAction;
}

/** 기본 표시 시간. 액션이 있으면 누를 시간이 필요해 조금 길게 잡는다 */
const AUTO_DISMISS_MS = 4000;
const AUTO_DISMISS_WITH_ACTION_MS = 6000;

interface ToastApi {
  /** options는 뒤에 붙은 선택 인자다 — 기존 호출부(show(msg) · show(msg, "error"))는 그대로 동작한다 */
  show: (
    message: string,
    variant?: ToastVariant,
    options?: ToastOptions,
  ) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  /** ApiError면 그 메시지를, 그 외는 기본 문구를 토스트로 표시 */
  apiError: (err: unknown, fallback?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const VARIANT_ICON: Record<ToastVariant, string> = {
  info: "info",
  success: "check_circle",
  error: "error",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message: string, variant: ToastVariant = "info", options?: ToastOptions) => {
      seq.current += 1;
      const id = seq.current;
      const action = options?.action;
      setToasts((prev) => [...prev.slice(-2), { id, message, variant, action }]);
      window.setTimeout(
        () => dismiss(id),
        action ? AUTO_DISMISS_WITH_ACTION_MS : AUTO_DISMISS_MS,
      );
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (m) => show(m, "success"),
      error: (m) => show(m, "error"),
      apiError: (err, fallback = "요청을 처리하지 못했습니다.") => {
        // 에러 코드(mail.empty_period 등)는 토스트에 붙이지 않는다 — 사용자가 취할 행동을
        // 바꾸지 못하는 내부 식별자라 안내 문구만 흐려진다(2026-07-30 사용자 지시).
        // 코드가 필요한 진단은 서버 로그와 mail_logs.error_message가 갖는다.
        if (err instanceof ApiError) {
          show(err.message, "error");
        } else {
          show(fallback, "error");
        }
      },
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="m3-toast__viewport" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`m3-toast m3-toast--${t.variant}`}>
            <Icon name={VARIANT_ICON[t.variant]} size={20} className="m3-toast__icon" />
            <span className="m3-toast__message">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="m3-toast__action"
                onClick={() => {
                  dismiss(t.id);
                  t.action?.onClick();
                }}
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="닫기"
              className="m3-toast__close"
              onClick={() => dismiss(t.id)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast는 ToastProvider 내부에서만 사용할 수 있습니다.");
  }
  return ctx;
}
