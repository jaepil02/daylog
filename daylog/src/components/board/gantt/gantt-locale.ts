// DHTMLX Gantt 한국어 로케일 — 번들에 ko가 없어 직접 정의한다(en 기준 전 키 대응).
//
// 화면에서 실제로 노출되는 키만 번역해도 동작하지만, 라이브러리 갱신 시 빠진 키를 찾기
// 어려워지므로 GanttLocaleLabels 전 필드를 채운다(미사용 키에도 값이 있는 편이 안전하다).
//
// 날짜 포맷은 DayLog 표기(formatDateKo — "M월 D일 (요일)")와 완전히 같지는 않다. 간트의
// 스케일 헤더는 폭이 좁아 요일 표기를 넣으면 잘리므로, 축 라벨은 짧은 형태를 따로 쓰고
// 툴팁·팝업의 문장형 표기만 lib/time 유틸로 맞춘다.

import type { GanttLocale } from "@dhx/trial-gantt";

export const GANTT_LOCALE_KO: GanttLocale = {
  date: {
    month_full: [
      "1월", "2월", "3월", "4월", "5월", "6월",
      "7월", "8월", "9월", "10월", "11월", "12월",
    ],
    month_short: [
      "1월", "2월", "3월", "4월", "5월", "6월",
      "7월", "8월", "9월", "10월", "11월", "12월",
    ],
    day_full: [
      "일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일",
    ],
    day_short: ["일", "월", "화", "수", "목", "금", "토"],
  },
  labels: {
    new_task: "새 태스크",
    icon_save: "저장",
    icon_cancel: "취소",
    icon_details: "상세",
    icon_edit: "수정",
    icon_delete: "삭제",
    confirm_closing: "",
    confirm_deleting: "삭제하시겠습니까?",
    section_description: "설명",
    section_time: "기간",
    section_type: "유형",
    section_deadline: "마감",
    section_baselines: "기준선",

    /* 그리드 열 머리글 */
    column_wbs: "WBS",
    column_text: "태스크",
    column_start_date: "시작",
    column_duration: "기간",
    column_add: "",

    /* 링크 삭제 확인 */
    link: "의존관계",
    confirm_link_deleting: "삭제하시겠습니까?",
    link_start: " (시작)",
    link_end: " (종료)",

    type_task: "태스크",
    type_project: "묶음",
    type_milestone: "마일스톤",

    minutes: "분",
    hours: "시간",
    days: "일",
    weeks: "주",
    months: "개월",
    years: "년",

    /* 메시지 팝업 */
    message_ok: "확인",
    message_cancel: "취소",

    /* 제약(자동 스케줄링 — 미사용이나 키는 채운다) */
    section_constraint: "제약 조건",
    constraint_type: "제약 유형",
    constraint_date: "제약 일자",
    asap: "가능한 빨리",
    alap: "가능한 늦게",
    snet: "이 날짜 이후 시작",
    snlt: "이 날짜 이전 시작",
    fnet: "이 날짜 이후 종료",
    fnlt: "이 날짜 이전 종료",
    mso: "지정일 시작",
    mfo: "지정일 종료",

    /* 리소스 패널 */
    resources_filter_placeholder: "숨기기",
    resources_filter_label: "숨김",
  },
};
