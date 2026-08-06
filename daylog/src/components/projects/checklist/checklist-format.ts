// 체크리스트 표시 유틸 — 정렬·요약(milestone-format 선례).

import type { ChecklistItem } from "@/lib/types";

export const CHECKLIST_NAME_MAX = 100;

/**
 * sort_order → **필수 먼저** → 이름(ko) 순 — 마일스톤과 같은 안정 정렬 축.
 *
 * 필수 축이 빠져 있었다(F-CHK-01 명세 불일치 수정). 이 화면의 목적은 "안 낸 것이
 * 드러나는 것"이고 납품 준비도의 정본 표기도 **필수 완료 N/M**이라, 필수 항목이 선택
 * 항목에 밀려 뒤쪽 쪽으로 넘어가면 화면이 제 일을 하지 못한다.
 * id tie-break는 그대로 남긴다 — 렌더마다 순서가 흔들리지 않게 하는 마지막 못이다.
 */
export function sortChecklist(items: ChecklistItem[]): ChecklistItem[] {
  return [...items].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      Number(b.required) - Number(a.required) ||
      a.name.localeCompare(b.name, "ko") ||
      a.id.localeCompare(b.id),
  );
}

export interface ChecklistSummary {
  /** 필수 항목 완료 수 */
  requiredDone: number;
  /** 필수 항목 전체 수 */
  requiredTotal: number;
  /** 선택 항목 완료 수 */
  optionalDone: number;
  /** 선택 항목 전체 수 */
  optionalTotal: number;
}

/**
 * 요약은 필수/선택을 가른다 — "필수 완료 N/M"이 납품 준비도의 정본 표기이고,
 * 선택 항목은 병기만 한다(합쳐 세면 선택 항목이 준비도를 부풀린다).
 */
export function checklistSummary(items: ChecklistItem[]): ChecklistSummary {
  const required = items.filter((i) => i.required);
  const optional = items.filter((i) => !i.required);
  return {
    requiredDone: required.filter((i) => i.done).length,
    requiredTotal: required.length,
    optionalDone: optional.filter((i) => i.done).length,
    optionalTotal: optional.length,
  };
}
