// 등급 색 토큰 — 점수 카드와 팀 효율 개요가 **같은 표를 쓴다**.
// 두 표면이 각자 색을 정하면 같은 등급이 화면마다 다른 색으로 보인다.
//
// 색은 보조 축이다(§5-2): 어느 표면이든 등급 문자를 함께 적고 색만으로 구분하지 않는다.
// D에 오류색을 쓰지 않는 것도 규약이다 — 낙인 문안 금지와 같은 취지로 중립색까지만 간다.

import type { EfficiencyGrade } from "@/lib/types";

export const GRADE_TONE: Record<EfficiencyGrade, string> = {
  A: "eff-grade--a",
  B: "eff-grade--b",
  C: "eff-grade--c",
  D: "eff-grade--d",
};
