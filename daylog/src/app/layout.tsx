import type { Metadata } from "next";
// next/font/google을 쓰지 않는다 — 빌드 시점에 fonts.gstatic.com을 내려받는 구조라
// CDN 순단이 곧 배포 실패가 된다(Turbopack은 다운로드 실패를 하드 에러로 만든다).
// fontsource 패키지는 lockfile로 고정된 로컬 자산이라 빌드가 네트워크에 의존하지 않고,
// unicode-range 분할(124조각)이 유지돼 브라우저는 필요한 조각만 받는다.
import "@fontsource-variable/noto-sans-kr";
import "material-symbols/outlined.css";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { QueryProvider } from "@/lib/query/provider";

export const metadata: Metadata = {
  title: {
    default: "DayLog — 30분 단위 업무 기록",
    template: "%s | DayLog",
  },
  description:
    "30분 단위로 업무를 기록하고 타임테이블·AI 요약·효율 지표로 하루를 회고하는 개인용 업무 기록 서비스",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">
        <QueryProvider>
          <ToastProvider>{children}</ToastProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
