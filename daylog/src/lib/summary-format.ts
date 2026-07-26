// AI 요약 content → 클립보드 복사·편집용 markdown 변환.
// mock/summarize.ts 의 summaryToMarkdown 을 그대로 이관(요약 화면 전용).
// 생성 로직(buildSummaryContent)은 서버 Route Handler 의 실 LLM 이 대체하므로 이관하지 않는다.

import type { AiSummaryContent } from "@/lib/types";
import { formatMinutes } from "@/lib/time";

/** 요약 content → 클립보드 복사용 markdown */
export function summaryToMarkdown(content: AiSummaryContent): string {
  const lines: string[] = [
    `# 업무 요약`,
    "",
    `> ${content.headline}`,
    "",
    `## 항목별 정리`,
    "",
  ];
  for (const item of content.items) {
    lines.push(
      `- **[${item.categoryName}] ${item.title}** (${formatMinutes(item.minutes)})`,
      `  - ${item.description}`,
    );
  }
  lines.push("", "## 인사이트", "");
  for (const ins of content.insights) lines.push(`- ${ins}`);
  return lines.join("\n");
}
