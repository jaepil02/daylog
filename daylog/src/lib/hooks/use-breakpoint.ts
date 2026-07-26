"use client";

// 브레이크포인트 정본(F-CMN-11 / QM-13) — CSS와 JS가 같은 경계를 쓴다.
//
// CSS 쪽 정본은 globals.css의 @theme --breakpoint-sm/md/lg(640/768/1024)이고,
// 이 파일은 그 값을 JS 분기(컬럼 수·이동 폭 등)에 쓰기 위한 미러다. 두 곳이 갈라지면
// "CSS는 모바일 레이아웃인데 JS는 데스크톱으로 판정"하는 어긋남이 생기므로,
// 새 분기가 필요하면 여기의 BREAKPOINT를 쓰고 임의 픽셀값을 적지 않는다.

import { useEffect, useState } from "react";

export const BREAKPOINT = { sm: 640, md: 768, lg: 1024 } as const;

/**
 * 미디어 쿼리 구독. SSR·최초 렌더에서는 `fallback`을 쓰고, 마운트 후 실제 값으로 맞춘다
 * (서버에는 뷰포트가 없어 hydration 불일치를 피할 수 없으므로 기본을 명시적으로 받는다).
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : fallback,
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);

  return matches;
}

/** ≥768px(md) 여부 — 칸반 4컬럼·타임테이블 주간 7컬럼의 경계다 */
export function useIsDesktop(): boolean {
  return useMediaQuery(`(width >= ${BREAKPOINT.md}px)`);
}
