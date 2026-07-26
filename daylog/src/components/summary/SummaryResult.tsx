"use client";

// AI 요약 결과 표시 — 헤드라인·항목(근거 기록 펼치기)·인사이트 (F-AI-03·F-AI-04)
// editedContent가 있으면 구조화 본문 대신 수정본 마크다운을 렌더한다 (F-AI-10)

import { useState } from "react";
import type { AiSummary } from "@/lib/types";
import { formatDateKo, formatMinutes, parseSlotIso } from "@/lib/time";
import { Card } from "@/components/ui/Card";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { Chip } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { MarkdownView } from "./MarkdownView";
import "./SummaryResult.css";

interface SummaryResultProps {
  summary: AiSummary;
  /** 기간이 하루를 넘으면 근거 기록에 날짜를 함께 표시 */
  showSourceDate?: boolean;
}

export function SummaryResult({ summary, showSourceDate = false }: SummaryResultProps) {
  const [openItems, setOpenItems] = useState<Record<number, boolean>>({});

  if (summary.editedContent) {
    return (
      <Card variant="outlined" className="animate-enter">
        <MarkdownView markdown={summary.editedContent} />
      </Card>
    );
  }

  const { content } = summary;
  const toggleItem = (index: number) =>
    setOpenItems((prev) => ({ ...prev, [index]: !prev[index] }));

  return (
    <div className="flex flex-col gap-4 animate-enter">
      <Card variant="filled" className="summary-headline">
        <p className="summary-headline__text">{content.headline}</p>
        <p className="summary-headline__total">
          <Icon name="timer" size={18} />총 {formatMinutes(content.totalMinutes)}
        </p>
      </Card>

      <div className="flex flex-col gap-3">
        {content.items.map((item, index) => {
          const open = Boolean(openItems[index]);
          return (
            <Card key={index} variant="outlined" className="summary-item">
              <div className="summary-item__head">
                <Chip asStatic size="sm">
                  <CategoryDot color={item.categoryColor} name={item.categoryName} />
                </Chip>
                <span className="summary-item__minutes">
                  {formatMinutes(item.minutes)}
                </span>
              </div>
              <p className="summary-item__title">{item.title}</p>
              <p className="summary-item__desc">{item.description}</p>
              {item.sourceLogs.length > 0 && (
                <>
                  <button
                    type="button"
                    className="summary-item__toggle state-layer"
                    aria-expanded={open}
                    onClick={() => toggleItem(index)}
                  >
                    <Icon name={open ? "expand_less" : "expand_more"} size={18} />
                    근거 기록 {item.sourceLogs.length}건
                  </button>
                  {open && (
                    <ul className="summary-item__sources">
                      {item.sourceLogs.map((log, i) => {
                        const { date, hm } = parseSlotIso(log.loggedAt);
                        return (
                          <li key={i}>
                            <span className="summary-item__source-time">
                              {showSourceDate ? `${formatDateKo(date, false)} ${hm}` : hm}
                            </span>{" "}
                            · {log.memo}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </Card>
          );
        })}
      </div>

      <Card variant="outlined">
        <p className="summary-insights__title">
          <Icon name="lightbulb" size={18} />
          인사이트
        </p>
        <ul className="summary-insights__list">
          {content.insights.map((insight, i) => (
            <li key={i}>{insight}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
