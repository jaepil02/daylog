"use client";

// 섹션 목록 쪽 나눔 — **팝업 내부 스크롤 금지**(UI 원칙 1)를 지키면서 길이가 정해지지
// 않은 목록(연결 기록·이슈·첨부·댓글)을 다이얼로그 상한(85vh) 안에 수납하기 위한 장치다.
//
// "최근 N건만 표시"로 자르는 방법도 있지만 그러면 뒷부분에 도달할 경로가 사라진다.
// 자르는 대신 쪽을 나눠 전량 접근을 유지한다 — 스크롤 없이도 목록이 끝까지 열린다.

import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import "./SectionPager.css";

export interface PagedResult<T> {
  /** 현재 쪽에 보일 항목 */
  items: T[];
  pageIndex: number;
  pageCount: number;
  total: number;
  setPageIndex: (index: number) => void;
}

/**
 * 목록을 perPage 단위로 자른다. source가 null(로딩)이면 빈 쪽을 돌려준다.
 *
 * 삭제·필터로 목록이 줄면 보고 있던 쪽이 범위를 넘을 수 있다 — 상태를 이펙트로 되맞추지
 * 않고 **파생에서 조인다**(렌더 한 번에 정합이 맞고 동기화 이펙트가 필요 없다).
 */
export function usePaged<T>(
  source: readonly T[] | null,
  perPage: number,
): PagedResult<T> {
  const [page, setPage] = useState(0);
  const total = source?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const pageIndex = Math.min(page, pageCount - 1);
  const start = pageIndex * perPage;
  return {
    items: (source ?? []).slice(start, start + perPage),
    pageIndex,
    pageCount,
    total,
    setPageIndex: setPage,
  };
}

interface SectionPagerProps {
  pageIndex: number;
  pageCount: number;
  total: number;
  /** "건"·"개" 같은 단위 — 총량 안내에 붙는다 */
  unit: string;
  onChange: (index: number) => void;
}

/** 쪽 이동 컨트롤 — 한 쪽뿐이면 렌더하지 않는다(공간을 먹지 않게) */
export function SectionPager({
  pageIndex,
  pageCount,
  total,
  unit,
  onChange,
}: SectionPagerProps) {
  if (pageCount <= 1) return null;
  return (
    <div className="section-pager">
      <span className="section-pager__count">
        전체 {total}
        {unit} · {pageIndex + 1}/{pageCount}
      </span>
      <IconButton
        icon="chevron_left"
        label="이전 쪽"
        size="sm"
        disabled={pageIndex === 0}
        onClick={() => onChange(pageIndex - 1)}
      />
      <IconButton
        icon="chevron_right"
        label="다음 쪽"
        size="sm"
        disabled={pageIndex >= pageCount - 1}
        onClick={() => onChange(pageIndex + 1)}
      />
    </div>
  );
}
