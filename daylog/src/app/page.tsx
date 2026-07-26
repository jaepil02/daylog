// 루트(/) — 랜딩 제거(F-AUTH-13 · REQ-AUTH-18). 사내 도구에는 공개 소개 화면을 두지 않는다.
// 실질 분기는 proxy가 담당한다: 미인증 → /login · 인증 → /dashboard(또는 미온보딩 시 /onboarding).
// 이 서버 리다이렉트는 proxy를 우회해 도달한 경우의 최종 폴백이다(막다른 길 방지).

import { redirect } from "next/navigation";

export default function RootPage() {
  redirect("/login");
}
