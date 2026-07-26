import type { Metadata } from "next";
import { Noto_Sans_KR } from "next/font/google";
import "material-symbols/outlined.css";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { QueryProvider } from "@/lib/query/provider";

const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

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
    <html lang="ko" className={`${notoSansKr.variable} h-full antialiased`}>
      <body className="min-h-full">
        <QueryProvider>
          <ToastProvider>{children}</ToastProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
