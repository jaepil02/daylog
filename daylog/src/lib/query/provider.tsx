"use client";

// 전역 TanStack Query 프로바이더 + 모듈 싱글턴 queryClient.
// 변이 래퍼(@/lib/data/*)는 성공 후 invalidateAll()을 호출해 관련 조회를 갱신한다
// (현 mock의 notifyChange() 모델을 보존 — 변이 소비처는 무변경).

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";

let singleton: QueryClient | null = null;

/** 변이 래퍼에서 조회 무효화에 쓰는 클라이언트. 프로바이더 마운트 후 유효. */
export function getQueryClient(): QueryClient | null {
  return singleton;
}

/** 전체 조회 무효화 — 변이 성공 후 호출(가장 안전한 갱신, 개인 규모라 비용 무시 가능). */
export async function invalidateAll(): Promise<void> {
  await singleton?.invalidateQueries();
}

/** 특정 키 접두만 무효화하고 싶을 때. */
export async function invalidateKeys(...keys: readonly unknown[][]): Promise<void> {
  if (!singleton) return;
  await Promise.all(
    keys.map((key) => singleton!.invalidateQueries({ queryKey: key })),
  );
}

export function QueryProvider({ children }: { children: ReactNode }) {
  // 초기화 함수는 순수하게 유지한다 — StrictMode(dev)가 초기화를 이중 호출해도
  // 폐기된 인스턴스가 singleton을 오염시키지 않도록, 실제 커밋된 client를
  // useEffect에서 등록한다(변이는 마운트 이후에만 일어나므로 타이밍 안전).
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );
  useEffect(() => {
    singleton = client;
    return () => {
      if (singleton === client) singleton = null;
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
