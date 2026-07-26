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

interface ToastEntry {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastApi {
  show: (message: string, variant?: ToastVariant) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  /** ApiError면 메시지·코드를, 그 외는 기본 문구를 토스트로 표시 */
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
    (message: string, variant: ToastVariant = "info") => {
      seq.current += 1;
      const id = seq.current;
      setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
      window.setTimeout(() => dismiss(id), 4000);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (m) => show(m, "success"),
      error: (m) => show(m, "error"),
      apiError: (err, fallback = "요청을 처리하지 못했습니다.") => {
        if (err instanceof ApiError) {
          show(`${err.message} (${err.code})`, "error");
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
