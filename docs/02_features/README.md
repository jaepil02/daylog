# 02_features — 도메인별 기능 명세

> **대상**: DayLog — 13개 문서 도메인 기능 명세(152기능)·권한 매트릭스·정기작업
> **작성일**: 2026-07-29
> **원천**: daylog/src(앱 구현) 전수 정독 · db_migration/*.sql · 라이브 Supabase 실측(2026-07-28)

본 폴더는 **기능 ID(F-{접두사}-NN)의 채번 정본**이다. 요구사항·화면·API·용어 문서는 여기서 채번한 ID를 참조만 한다. 접두사별로 01부터 연속 채번하며 결번을 만들지 않는다. 전 기능의 원천은 코드 실측이며 출처 축(명세/결정 등 이력 구분)은 폐지했다 — 기능 목록 표는 기능ID·기능명·설명·우선순위 4열이다. 요구사항 정본은 [../03_requirements/README.md](../03_requirements/README.md), 화면 정본은 [../07_screen/README.md](../07_screen/README.md), 데이터 모델 정본은 [../05_database/README.md](../05_database/README.md)다.

---

## 파일 목차

| 파일 | 도메인 | 접두사 |
|------|--------|--------|
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 01 인증·계정 발급·온보딩 | AUTH · ONB |
| [02_dashboard.md](./02_dashboard.md) | 02 대시보드 | DASH |
| [03_worklog.md](./03_worklog.md) | 03 업무기록 | LOG |
| [04_quick_record.md](./04_quick_record.md) | 04 빠른기록 | QUICK |
| [05_weekly.md](./05_weekly.md) | 05 주간 | WEEK |
| [06_board_tasks.md](./06_board_tasks.md) | 06 보드·태스크 | BOARD · TASK |
| [07_ai_summary.md](./07_ai_summary.md) | 07 AI요약 | AI |
| [08_efficiency.md](./08_efficiency.md) | 08 효율지표 | EFF |
| [09_settings.md](./09_settings.md) | 09 설정 | SET |
| [10_mail.md](./10_mail.md) | 10 메일 | MAIL |
| [11_common.md](./11_common.md) | 11 공통 | CMN |
| [12_permission_matrix.md](./12_permission_matrix.md) | 권한 매트릭스(횡단 — 도메인 번호 없음) | — |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 정기작업(횡단 — 도메인 번호 없음) | — |
| [14_team.md](./14_team.md) | 12 팀·권한 | TEAM |
| [15_notifications.md](./15_notifications.md) | 13 알림 | NTF |

팀 도메인의 파일 번호가 14, 알림 도메인이 15인 이유는 권한 매트릭스·정기작업이 먼저 12·13 파일 번호를 쓰기 때문이며 문서 도메인 번호(각각 12·13번째 도메인)와는 별개다. **파일 번호 16 이상은 쓰지 않는다.**

---

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 13개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) |
| 기능 접두사 | 15종 — AUTH·ONB·DASH·LOG·QUICK·WEEK·BOARD·TASK·AI·EFF·SET·MAIL·CMN·TEAM·NTF. 화면 코드 전용 접두사 ADMIN은 기능 접두사가 아니다 |
| 기능 | **152개**(아래 접두사별 집계) |
| 화면 | 20본 — 라우트 17 + 비라우트 3(QUICK-MODAL·TASK-DETAIL·TEAM-MEMBER). 주간 히트맵은 LOG-DAY 내 뷰, 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users(notifications 포함·timesheets 없음) |
| enum | 10종·라벨 38 |
| 우선순위 | P0(핵심 경로 — 없으면 서비스가 성립하지 않음) · P1(실사용 보완) · P2(선택·후속) |
| 완료 기준 | 기능 목록·에러 코드·관련 테이블이 코드 실측과 일치하고, 접두사별 집계가 표에서 직접 센 값과 152에 대조돼야 한다 |

---

## 접두사별 기능 수 (총 152)

| 접두사 | 수 | 접두사 | 수 | 접두사 | 수 |
|--------|:--:|--------|:--:|--------|:--:|
| AUTH | 10 | WEEK | 7 | SET | 8 |
| ONB | 5 | BOARD | 20 | MAIL | 6 |
| DASH | 5 | TASK | 9 | CMN | 9 |
| LOG | 19 | AI | 9 | TEAM | 18 |
| QUICK | 7 | EFF | 9 | NTF | 11 |

reference 문서군이 쓰던 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사는 이 프로젝트에서 **애초에 채번하지 않는다** — 결번이 아니라 미사용이다. NOTI가 아니라 **NTF**로 채번한다.

---

## 우선순위 분포

| 등급 | 기능 수 | 정의 |
|------|:-------:|------|
| P0 | 92 | 핵심 경로. 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 |
| P1 | 57 | 실사용 보완. 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 |
| P2 | 3 | 선택·후속. 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다(F-BOARD-16·F-BOARD-20·F-AI-07) |

---

## 전 도메인 공통 제약 (전역 불변식 요약)

| 제약 | 내용 |
|------|------|
| 소유·접근 | 전 22테이블 RLS 활성. 기본은 소유자 본인이며 확장은 명시 정책으로만 — 팀장(리딩 팀)·관리자(전사)의 tasks·leaves·notification_settings·daily_work_schedules 4종 읽기 확장, 쓰기 예외(태스크 생성·할당·삭제·첨부 등록·관리자 관리), 공유 자원(categories·holidays·app_settings·profiles). 정본 [12_permission_matrix.md](./12_permission_matrix.md) |
| 기록 열람 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀장·관리자는 메모 원문을 반환하지 않는 security definer 집계 함수로만 팀원 기록을 보며 호출은 team_access_logs에 감사 행을 남긴다 |
| 역할 | 하이브리드 — 관리자는 profiles.is_admin 전역 판정, 팀장·팀원은 team_members.role 팀별 부여. 계층은 관리자 ⊃ 팀장 ⊃ 팀원이며 관리자의 열람 범위는 전사다. tasks의 잠금 컬럼은 담당자·팀·난이도·제한 시간·시작일·마감일 **6컬럼**이다 |
| 계정 수명주기 | 자기 회원가입 없음 — 관리자 초대 발급 → 초대 수락(비밀번호 설정) → 최초 로그인 확인. 퇴사는 삭제가 아니라 비활성화 + 업무 일괄 인수인계다. 발급·비활성화·인수인계는 service role Route Handler 전용이다 |
| 슬롯·항목 | 업무 기록은 슬롯 원장 1행(work_logs) + 항목 N행(work_log_entries) 구조다. 슬롯당 항목 수 상한은 없다(v5). 시간 축은 셋 — 투입 분(항목이 놓인 슬롯당 30)·점유 분(기록 슬롯 수 × 30)·배분 투입 분(슬롯 30분을 카테고리 productivity_weight 비례로 배분, 효율 v5 공수 2성분 전용) |
| 시간대 | 시각은 UTC 30분 그리드(timestamptz)로 단일 저장하고 표시·경계 판정만 사용자 시간대로 변환한다. 시간대를 바꿔도 기존 기록의 절대 시각은 불변이다 |
| 분모 정본 | 근무 window(일별 근무시간 우선·개인 기본값 폴백) − 제외 시간대 − 주말 − 공휴일 − 휴가가 유일한 분모다. 정의처는 private.calc_efficiency_core 하나이며 효율·대시보드 기록률·주간 히트맵(부분)·메일 리포트·미기록 리마인더가 참조만 하고 재정의하지 않는다 |
| 변이·갱신 | 조회는 TanStack Query + 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write(RLS+CHECK)와 원자·복합 연산 RPC(18종)다. LLM·메일·크론·관리 경로만 Route Handler(Node.js 런타임, 15본)다 |
| LLM | 서버 경유만(Node 런타임). Zod 구조화 출력(generateObject). 1일 상한을 claim_ai_usage가 원자 강제. 모델명은 env(LLM_MODEL)로 분리한다 |
| 집계 | 집계는 DB에서 수행한다(표시용 파생값 예외). 효율 산식은 security definer 3계층 함수이며 클라이언트 재합산을 두지 않는다 |
| 조회 | 기간 조회는 단일 범위 쿼리(N+1 금지). 목록 화면은 서버측 쪽 나눔 규약을 따른다 |
| 알림 | 인앱 단일 채널(메일 병행 없음). 기록 경로는 private.push_notification(definer)과 service role뿐이며 notifications에 INSERT 정책이 없다. 스누즈는 알림별 서버 영속 축(snooze_until) 하나이며 전역 스누즈 시간 설정은 없다 |

수치는 [../README.md](../README.md)의 고정 기준·전역 불변식과 일치한다.

---

## 에러 코드

각 도메인 파일의 에러 코드 절이 그 도메인에서 **실제로 발생하는** 코드를 등재한다(namespace가 다른 코드라도 그 동작이 일어나는 도메인 파일에 싣는다 — 예: team.field_locked는 보드·태스크 도메인에서 발생하므로 06_board_tasks.md에 있다). 형식은 {네임스페이스}.{snake_case} + HTTP 상태이며 네임스페이스는 auth·common·cron·team·task·log·board·mail·ai·settings·onb·efficiency 12종이다. **전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)**이며 신규 코드의 최종 등재는 그 문서를 따른다. notification 도메인은 별도 네임스페이스를 채번하지 않는다(15_notifications.md 참조).

---

## 추적성

기능 ID를 추가·변경하면 같은 변경 단위에서 아래 2축을 갱신한다.

- [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md) — 요구사항 ↔ 기능 ID ↔ 화면 ↔ 테이블
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능 ID → 화면 코드(미매핑 0 보장). 같은 파일 끝의 화면별 담은 기능 수 표는 파생 집계이므로 함께 갱신한다

11_testing 체계(TC-*·DATA-*·CT-*·E2E-*·UI-*·PROD-*)는 폐지됐다 — 인수 기준과 검증 방법의 정본은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)이며 검증은 실브라우저 조작 + Supabase DB 행 대조로 수행한다.
