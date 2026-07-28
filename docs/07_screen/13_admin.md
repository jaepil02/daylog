# 13. 관리자 (ADMIN·TEAM)

> **대상**: ADMIN-USERS · TEAM-TIMESHEET (+ 화면 내 요소 2종 — AdminUserDialogs · TimesheetDayDialog)
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/admin/users/page.tsx · app/(app)/timesheet/page.tsx · components/{admin/AdminUsersView,team/TimesheetView}.tsx · app/api/admin/* (.omc/handoffs/asbuilt/app_facts.md §1.12.B·§1.12.C·§2 · screen_facts.md §2.16·2.18)

---

## ADMIN-USERS — 직원 관리

| 항목 | 내용 |
|------|------|
| 화면코드 | ADMIN-USERS |
| 라우트 | /admin/users |
| 접근권한 | 비인증 차단→/login / 팀원·팀장 차단→403 / **관리자 단독** |
| 우선순위 | P0 |

**목적**: 계정을 초대 발급하고 비활성화·재활성화·인수인계로 생명주기를 관리한다.

**진입경로**: 네비 "직원 관리"(관리자만 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 직원 관리 접근 게이트 | proxy가 비admin을 /dashboard로 돌리고, 모든 /api/admin/*는 **세션으로 profiles.is_admin을 먼저 판정한 뒤에만** service role 클라이언트를 만든다(미인증 401/비admin 403) — 이 순서가 뒤집히면 가드가 근거를 잃는다 | F-TEAM-09 |
| 직원 목록 조회 | profiles+team_members+auth.users(Admin API listUsers 페이지 순회)를 합성. 상태는 ban→INACTIVE, 미수락→INVITED, 그 외 ACTIVE. 24h 초과 미수락은 "만료" 뱃지. 여러 팀 소속이면 LEADER를 대표값으로 | F-TEAM-10 |
| 상태 필터 칩·이름/이메일 검색 | 전체·활성·초대중·비활성 4종 칩(클라이언트 필터), 소문자 부분일치 검색(표시명·이메일 동시) | F-TEAM-10 |
| 총원·표시 인원 카운트 | 필터 걸리면 "표시 N명·총 M명", 아니면 "총 M명"(role="status") | F-TEAM-10 |
| 관리자·본인 표식 | is_admin이면 "관리자" 뱃지, 세션 사용자면 "나" 표식(자기 비활성화 차단의 근거 표시) | F-TEAM-10 |
| 직원 추가(초대 발급) | 이메일·이름(1~30자)·팀·역할로 inviteUserByEmail(리다이렉트 {SITE_URL}/invite) 후 profiles·team_members·notification_settings·mail_settings 4건 멱등 시드. 시드 실패 시 계정 보상 삭제. 중복 이메일은 auth.email_already_registered(409) | F-TEAM-11 |
| 발급 시 관리자 권한 부여 | 발급 폼 스위치로 profiles.is_admin=true(서버는 body.isAdmin===true만 인정, 팀 역할로는 ADMIN을 발급하지 않는다) | F-TEAM-11 |
| 미수락 초대 재발송 | 수락 여부 확인(이미 수락이면 400) → 이름·팀·역할·is_admin 보존 → **계정 삭제 후 재초대·재시드**(GoTrue가 기존 계정 재초대를 거부하므로). 계정 id가 바뀐다 | F-TEAM-12 |
| 미수락 초대 취소 | 확인 다이얼로그 후 계정·시드를 함께 삭제(FK CASCADE). 이미 수락된 계정은 400+비활성화 안내, 자기 계정 취소는 403 | F-TEAM-12 |
| 계정 비활성화 | 확인 후 ban_duration=876000h(≈100년)로 로그인만 차단(기록·태스크·보고는 보존). **자기 자신**과 **마지막 관리자**는 403 거부 | F-TEAM-13 |
| 계정 재활성화 | ban_duration="none". 프로필·팀 소속은 그대로 복구, 인수인계로 넘어간 업무는 자동 역이관하지 않음. 성공 후 대상자에게 ACCOUNT_REACTIVATED 알림(actor==수신자면 생략, 실패해도 응답을 막지 않음) | F-TEAM-13 |
| 업무 일괄 인수인계 | 활성 계정 중 대상자 본인을 뺀 후보에서 인수자 선택 → handover_user RPC를 **세션 클라이언트로** 호출(service role이면 auth.uid()=NULL이라 거부). 미완료 태스크와 딸린 이슈만 옮기고 업무 기록은 연결만 해제. 단일 트랜잭션(부분 성공 불허) | F-TEAM-14 |
| 인수인계 대상 미리보기 | 대상자 선택 시 미완료 태스크 건수 미리 표시(0건이면 "멱등이라 실행해도 안전") — 실행 조건과 동일해 건수가 어긋나지 않는다 | F-TEAM-14 |
| 목록 로딩·에러·빈 상태 | 로딩 스켈레톤 6줄, 에러 "다시 시도"(refetch), 0건은 "직원 없음"과 "조건에 맞는 직원 없음"을 갈라 표시 | F-TEAM-10 |

**주요 UI 요소**: 상태 필터 칩, 검색창, 총원/필터결과 카운트, 표(표시명·이메일·팀·역할·상태·최근로그인·관리메뉴), 행별 Menu, "직원 추가" 버튼.

**레이아웃·스크롤·모바일**: 액션바·필터·검색 고정, 표 본문만 내부 스크롤. 폭 상한 없음. 768px 미만은 <table>을 data-label 기반 카드 목록으로 CSS 전환, 검색창 flex:1 확장.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 스켈레톤 6줄 |
| 빈 상태 | 최초 0건 "아직 발급된 직원 계정이 없습니다", 필터/검색 0건 "조건에 맞는 직원이 없습니다" |
| 에러 | EmptyState+재시도 |
| 권한거부 | UI 없음(도달 자체가 서버 차단) |

**데이터 연동**

- useAdminUsers()(GET **/api/admin/users**), useAdminTeams(GET **/api/admin/teams**), useHandoverPreview(GET **/api/admin/handover/preview**), inviteUser/resendInvite/cancelInvite/deactivateUser/reactivateUser/handoverUser(전부 POST Route Handler+invalidateAdminUsers()) → **profiles**·**team_members**·**notification_settings**·**mail_settings**·auth.users(service role). 전 변이는 서버 확정 후 목록 재조회(**낙관적 갱신 없음**).

**담은 기능ID**: F-TEAM-09 · F-TEAM-10 · F-TEAM-11 · F-TEAM-12 · F-TEAM-13 · F-TEAM-14

**비고**: **⚠ 실측 미구현**([01_standards.md](./01_standards.md) §3-2 표) — 페이지네이션(20건 등)이 없다. useAdminUsers()가 /api/admin/users 전체 응답을 한 번에 받아 클라이언트 useMemo 필터만 적용한다(page/limit/offset 파라미터·slice 분할 코드가 전혀 없다). 표 패널이 내용 높이만큼 차오르다 내부 스크롤로 전환되는 방식으로 대체된다.

---

### ADMIN-USERS 내 요소 — AdminUserDialogs

**노출 위치**: AdminUsersView.tsx가 5개 다이얼로그(초대/비활성화/재활성화/재발송·취소/인수인계)를 렌더, 트리거는 헤더 버튼 또는 행별 Menu.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 계정 발급 다이얼로그 | 이메일·이름1~30자·팀필수·역할·관리자권한 스위치, 팀 없으면 발급 자체 차단 | F-TEAM-11 |
| 재발송·초대 취소 다이얼로그 | 재발송은 확인 없이 즉시, 취소는 "발급된 계정과 초기 설정이 함께 제거됩니다" 경고 | F-TEAM-12 |
| 비활성화·재활성화 다이얼로그 | 비활성화는 본인 계정이면 메뉴에서 disabled로 사전 차단 | F-TEAM-13 |
| 인수인계 다이얼로그 | 활성 계정 중 본인 제외 인수자 선택, 미완료 태스크 수 미리보기, "이관 축은 미완료 태스크 하나뿐 — 업무 기록은 이관하지 않고 연결만 해제" | F-TEAM-14 |

**주요 UI 요소**: 5종 모달 폼, saving 상태 표시.

**상태·에러**: 전 다이얼로그가 saving으로 중복 제출 방지(닫기도 saving 중 차단), 실패 시 토스트. 파괴적 조작이지만 같은 다이얼로그 내 상태 전환으로 확인하며 별도 확인 모달을 새로 띄우지 않는다(모달 위 모달 금지 원칙과 일치).

**데이터 연동**: inviteUser/resendInvite/cancelInvite/deactivateUser/reactivateUser/handoverUser/useAdminTeams/useHandoverPreview(전부 lib/data/admin.ts) → **profiles**·**team_members**·**tasks**(handover)·**task_issues**(handover).

---

## TEAM-TIMESHEET — 타임시트(조회 전용)

| 항목 | 내용 |
|------|------|
| 화면코드 | TEAM-TIMESHEET |
| 라우트 | /timesheet |
| 접근권한 | 비인증 차단→/login / 팀원·팀장 차단→403 / **관리자 단독** |
| 우선순위 | P1 |

**목적**: 팀·대상자·기간별 근태 집계를 달력·표로 온디맨드 조회한다(확정·인쇄 기능 없음).

**진입경로**: 네비 "타임시트"(관리자만 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 타임시트 접근 게이트 | ADMIN 단독 라우트(LEADER 예외 없음). admin 여부와 전체 팀 로딩을 모두 기다린 뒤 비ADMIN(강등)="열람 권한 없음", ADMIN+팀 0개="아직 팀이 없습니다"로 사유를 갈라 표시 | F-TEAM-15 |
| 팀·대상자 선택 | 전체 팀(/api/admin/teams)에서 팀을, 그 팀 팀원 중 대상자를 선택. 팀을 바꾸면 key로 리마운트(이전 선택 미잔존). 팀원 0명이면 셀렉트 비활성+안내 | F-TEAM-15 |
| 표시 월 이동 / 이번 달 | 이전·다음 달, "이번 달" 버튼. 월을 옮기면 **선택 범위를 그 달 전체로 재설정**(달력·집계 대상 불일치 방지) | F-TEAM-16 |
| 달력 드래그 기간 선택 | 셀에서 눌러 끌어 기간 생성. pointerup은 window에서 받아 격자 밖에서 놓아도 매달리지 않고 from≤to를 구조로 보장. 터치는 탭(상세)만 지원(드래그는 페이지 스크롤 보존 위해 미사용) | F-TEAM-16 |
| 달력 셀 일자별 요약 | 점유 시간(압축 h 표기, 점유와 다를 때만 투입 시간 병기)·기록률 바+%·공휴일·휴가 뱃지. 기록 없는 날도 기간 전개로 행이 생겨 "0분인 이유"가 남는다 | F-TEAM-16 |
| 달력 키보드 탐색 | 로빙 tabindex(격자 전체가 탭 정지 1개)로 ←→(±1일)·↑↓(±7일)·Home/End, Enter/Space=상세. role="grid"/gridcell | F-TEAM-16 |
| 일자 상세 팝업·기간 지정 | TimesheetDayDialog(아래 요소 참조) | F-TEAM-17 |
| 이 달 전체 선택 | 선택 범위 스트립의 "이 달 전체"로 표시 월 전 범위 선택(이미 전체면 비활성) — 달 전체면 달력·집계 조회가 1건으로 합쳐짐 | F-TEAM-17 |
| 선택 요약 스트립(6칸) | 선택 일수·근무일수(점유>0)·휴가일수(종일1/반차0.5 가중+건수+공휴일 수)·총 점유 시간(+기록 슬롯)·총 투입 시간·평균 동시 진행 밀도(+효율 점수·등급) | F-TEAM-17 |
| 카테고리별·태스크별 집계 표 | 카테고리(투입 시간·비중)와 태스크(제한 시간·실투입·비중) 두 표. 태스크 비중의 분모는 총 투입 분(점유 분으로 나누면 동시 진행 시 100% 초과) | F-TEAM-17 |
| 빈 기간·대상자 없음 처리 | 기록·휴가·공휴일이 모두 없는 기간도 표를 감추지 않고 0으로 표시+사유 문구. 대상자가 없으면 달력을 비활성 톤으로 유지+팀원 배정 안내 | F-TEAM-18 |
| 조회 전용 원칙 | 확정·확정 이력·인쇄 기능을 두지 않는다. 값은 언제나 지금 기록 기준 온디맨드 집계이며, 달력과 표가 **같은 member_summary(definer) 결과를 공유**해 두 표면의 값이 갈리지 않는다 | F-TEAM-18 |

**주요 UI 요소**: 팀 셀렉트(복수 팀만)·대상자 셀렉트·표시월 네비·선택범위 요약, 선택 요약 스트립 6칸, 달력(TimesheetCalendar), 집계 표 2종.

**레이아웃·스크롤·모바일**: 툴바+선택요약 고정, 본문은 달력|집계 2단 그리드(≥1280px 2컬럼, 1024~1279px 세로 스택+스크롤 소유). 달력은 스크롤 없이 CSS로 셀 표식을 단계적으로 접는다. 집계 표는 자체 가로/세로 스크롤. <1024px 셸이 페이지 스크롤 소유자로 전환, <640px 툴바 필드 100%폭+스트립 2열.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | Skeleton(팀/역할 로딩) |
| 빈 상태 | 팀 0개/권한없음 EmptyState, 대상자 없음은 달력 disabled+안내, 빈 기간은 0으로 표시+사유 문구 |
| 에러 | 확인 못 함(개별 조회 실패 UI는 코드 실측 범위 밖) |
| 권한거부 | 화면 내 "타임시트 열람 권한이 없습니다" EmptyState(가드 통과 후 강등 케이스만) |

**데이터 연동**

- useTimesheetPreview/useTimesheetMonthSnapshot — 둘 다 **member_summary** RPC 기반 동일 함수 별칭(달력·표 값이 갈리지 않음). useAdminTeams(isAdmin)으로 전사 팀 목록.

**담은 기능ID**: F-TEAM-15 · F-TEAM-16 · F-TEAM-17 · F-TEAM-18

**비고**: **⚠ 실측 정정** — "확정" 기능이 2026-07-28(커밋 b5377a8)에 전면 제거됐다: TimesheetConfirm.css·TimesheetConfirmDialog.tsx·TimesheetHistoryList.tsx·mutations/timesheets.ts·settings/MyTimesheetSection.tsx 전부 diff상 완전 삭제, 현재 파일시스템에도 존재하지 않는다. DB도 0610_remove_timesheets.sql로 timesheets 테이블·create_timesheet·notify_timesheet·supersede 가드를 제거했다. 다만 lib/data/timesheets.ts와 mappers.ts의 주석 일부가 여전히 "확정(create_timesheet) 시점에…" 문구를 남기고 있다(동작에는 영향 없는 stale 주석). 본인 타임시트 확정본 열람 경로는 더 이상 없다 — 구 설계의 "SET-MAIN 내 내 타임시트 섹션"도 함께 삭제됐다([01_standards.md](./01_standards.md) §1-5 참조).

---

### TEAM-TIMESHEET 내 요소 — TimesheetDayDialog

**노출 위치**: TimesheetCalendar.tsx 셀 클릭 시 dayDialogDate state로 오픈. **TEAM-TIMESHEET 단독 소비**다(구 설계의 "SET-MAIN 내 타임시트 섹션에서도 읽기 전용으로 열린다"는 서술은 그 섹션 자체가 폐지되어 더 이상 유효하지 않다).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 클릭=상세/드래그=기간선택 | onPointerDown이 드래그 시작, onPointerEnter가 드래그 중 범위 갱신, pointerup에서 drag.moved면 onSelectionChange(기간 확정) 후 suppressClickRef로 뒤따르는 click 1건 억제. 억제되지 않은 순수 클릭에서만 setDayDialogDate 호출 | F-TEAM-17 |
| 일자 상세 카드 | 뱃지(오늘/공휴일/휴가/근무/미기록), 지표 4칸(점유·투입·기록률·동시진행밀도), 사유 안내문 | F-TEAM-17 |
| 기간 재지정 3버튼 | "시작일로 지정"·"종료일로 지정"·"이 날만 선택" — 반대쪽 끝은 현 선택을 최대한 살리고 어긋나면 하루짜리로 접어 from≤to를 계산으로 보장. 지정 후 팝업 닫힘 | F-TEAM-17 |

**주요 UI 요소**: 뱃지, 지표 4칸, 기간 재지정 3버튼(터치·상호작용 모드에서만 노출).

**상태·에러**: 담는 정보가 하루치 요약뿐이라 탭 전환 없이 카드형 정보 하나로 수납한다(§3-1 무스크롤 계약).

**데이터 연동**: 달력이 이미 가진 TimesheetSnapshot에서 파생(별도 조회 없음).
