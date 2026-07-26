"use client";

// 메일 변이 래퍼 — mock api.ts(MAIL 섹션)의 sendMailNow와 동일 시그니처.
// 실제 SMTP 발송·상한·이력 기록은 서버(Route Handler /api/mail/send)에서 수행하고,
// 여기서는 호출·에러 매핑·조회 무효화만 담당한다.
// (getMailQuotaToday는 제거 — MailSection이 useMailQuota 훅을 사용한다.)

import { toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { ApiError } from "@/lib/types";
import type { MailLog } from "@/lib/types";

/** F-MAIL-05 — 즉시 발송. 상한 초과·수신 꺼짐·발송 실패는 Route Handler가 ApiError 코드로 응답. */
export async function sendMailNow(): Promise<MailLog> {
  try {
    const res = await fetch("/api/mail/send", { method: "POST" });
    const body = (await res.json().catch(() => null)) as
      | (MailLog & { code?: string; message?: string })
      | null;
    if (!res.ok) {
      throw new ApiError(
        body?.code ?? "mail.send_failed",
        res.status,
        body?.message ?? "메일 발송에 실패했습니다.",
      );
    }
    await invalidateAll();
    return body as MailLog;
  } catch (e) {
    throw toApiError(e);
  }
}
