"use client";

// AI 요약 변이 래퍼.
//  - generateSummary: 서버 Route Handler(POST /api/summary)에 위임(시크릿·LLM 은 서버 전용).
//  - saveSummaryEdit: 사용자 수정본을 ai_summaries.edited_content 에 저장(RLS).
// 성공 후 invalidateAll() 로 useAiSummaries·useAiUsageToday 등을 갱신한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { ApiError, type AiSummary, type SummaryPeriod } from "@/lib/types";

export async function generateSummary(
  period: SummaryPeriod,
  options: { force?: boolean } = {},
): Promise<AiSummary> {
  let res: Response;
  try {
    res = await fetch("/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ period, force: options.force ?? false }),
    });
  } catch {
    throw new ApiError("common.unknown", 500, "요약 생성 요청에 실패했습니다.");
  }

  const json = (await res.json().catch(() => null)) as
    | (AiSummary & { code?: string; message?: string })
    | null;

  if (!res.ok) {
    const code = json?.code ?? "common.unknown";
    const message = json?.message ?? "요약 생성에 실패했습니다.";
    throw new ApiError(code, res.status, message);
  }

  await invalidateAll();
  return json as AiSummary;
}

export async function saveSummaryEdit(
  id: string,
  editedContent: string,
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  await requireUserId();
  try {
    const { error } = await supabase
      .from("ai_summaries")
      .update({ edited_content: editedContent })
      .eq("id", id);
    if (error) throw toApiError(error);
    await invalidateAll();
  } catch (e) {
    throw toApiError(e);
  }
}
