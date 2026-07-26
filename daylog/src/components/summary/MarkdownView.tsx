import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import "./MarkdownView.css";

// 수정본(markdown) 표시용 최소 렌더러 — #/##/###·불릿·**굵게**·인용만 처리 (F-AI-10, 라이브러리 미사용)

function renderInline(text: string): ReactNode[] {
  return text
    .split("**")
    .map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

function renderBlocks(markdown: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  let list: { depth: number; text: string }[] = [];

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`}>
        {list.map((item, i) => (
          <li key={i} className={item.depth > 0 ? "md-view__li--nested" : undefined}>
            {renderInline(item.text)}
          </li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of markdown.split(/\r?\n/)) {
    const bullet = raw.match(/^(\s*)- (.*)$/);
    if (bullet) {
      list.push({
        depth: Math.floor((bullet[1] ?? "").length / 2),
        text: bullet[2] ?? "",
      });
      continue;
    }
    flushList();
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("### ")) {
      blocks.push(<h3 key={blocks.length}>{renderInline(line.slice(4))}</h3>);
    } else if (line.startsWith("## ")) {
      blocks.push(<h2 key={blocks.length}>{renderInline(line.slice(3))}</h2>);
    } else if (line.startsWith("# ")) {
      blocks.push(<h1 key={blocks.length}>{renderInline(line.slice(2))}</h1>);
    } else if (line.startsWith("> ")) {
      blocks.push(
        <blockquote key={blocks.length}>{renderInline(line.slice(2))}</blockquote>,
      );
    } else {
      blocks.push(<p key={blocks.length}>{renderInline(line)}</p>);
    }
  }
  flushList();
  return blocks;
}

export function MarkdownView({
  markdown,
  className,
}: {
  markdown: string;
  className?: string;
}) {
  return <div className={cn("md-view", className)}>{renderBlocks(markdown)}</div>;
}
