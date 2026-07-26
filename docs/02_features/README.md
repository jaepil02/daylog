# 02_features — 도메인별 기능 명세

> **대상**: DayLog — 12개 문서 도메인 기능 명세(150기능)·권한 매트릭스·정기작업
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제 권한을 팀장·관리자로 축소하고 태스크 댓글·첨부파일을 범위에 편입한다(F-TASK-07·08·09 신설)
> **개정일**: 2026-07-26 — 배분 분 폐기. 슬롯 다중 기록을 동시 진행으로 재정의해 점유 분·투입 분 2축으로 바꿨다(D-17)
> **개정일**: 2026-07-26 — 컬럼 가드 잠금 컬럼을 4 → 6으로 넓히고 타인 배정 시 팀 필수 조건을 반영한다(F-BOARD-02·11·14 · F-TEAM-09·11 내용 갱신, 기능 150 불변, D-18)
> **원천**: feature-list.md(기능 범위 원천) · 0724_meet.md(미팅 요구 13항) · 설계 문서군 작업 계약(.omc/handoffs/design_contract.md 확정 의사결정 15건) · 태스크 권한·협업 표면 작업 계약(.omc/handoffs/rbac_task_creation_change.md 확정 결정 4건)

12개 문서 도메인에 150개 기능을 배분한 명세 폴더다. **기능 ID(F-{접두사}-NN)의 채번 정본은 이 폴더**이며 요구사항·화면·API·테스트 문서는 여기서 채번한 ID를 참조만 한다. 접두사별로 01부터 연속 채번하며 결번을 만들지 않는다. 요구사항 정본은 [../03_requirements/README.md](../03_requirements/README.md), 화면 정본은 [../07_screen/README.md](../07_screen/README.md), 데이터 모델 정본은 [../05_database/README.md](../05_database/README.md)다.

## 파일 목차

| 파일 | 도메인 | 접두사 |
|------|--------|--------|
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 인증·계정 발급·온보딩 | AUTH · ONB |
| [02_dashboard.md](./02_dashboard.md) | 대시보드 | DASH |
| [03_worklog.md](./03_worklog.md) | 업무기록 | LOG |
| [04_quick_record.md](./04_quick_record.md) | 빠른기록 | QUICK |
| [05_weekly.md](./05_weekly.md) | 주간 | WEEK |
| [06_board_tasks.md](./06_board_tasks.md) | 보드·태스크 | BOARD · TASK |
| [07_ai_summary.md](./07_ai_summary.md) | AI요약 | AI |
| [08_efficiency.md](./08_efficiency.md) | 효율지표 | EFF |
| [09_settings.md](./09_settings.md) | 설정 | SET |
| [10_mail.md](./10_mail.md) | 메일 | MAIL |
| [11_common.md](./11_common.md) | 공통 | CMN |
| [14_team.md](./14_team.md) | 팀·권한·타임시트 | TEAM |
| [12_permission_matrix.md](./12_permission_matrix.md) | 권한 매트릭스 | — |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 정기작업 | — |

팀 도메인의 파일 번호가 14인 이유는 권한 매트릭스·정기작업이 이미 12·13 파일 번호를 쓰기 때문이며, 문서 도메인 번호(12번째 도메인)와는 별개다. **파일 번호 15 이상은 쓰지 않는다.**

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | 150개 — P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 |
| 문서 도메인 | 12개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한·타임시트(TEAM) |
| 기능 접두사 | 14종(AUTH·ONB·DASH·LOG·QUICK·WEEK·BOARD·TASK·AI·EFF·SET·MAIL·CMN·TEAM). 화면 코드 전용 접두사 ADMIN은 기능 접두사가 아니다 |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users + Storage 버킷 2종(avatars · task-files) |
| enum | 10종 |
| 우선순위 | P0(핵심 경로 — 없으면 서비스가 성립하지 않음) · P1(실사용 보완) · P2(선택·후속) |
| 출처 | **5종** — 명세(feature-list.md에 있는 기능) · 결정0725(2026-07-25 확정 의사결정 15건에서 나온 기능) · 미팅0724(0724_meet.md 13항에서 나온 기능) · 편의(두 원천 밖이나 핵심 흐름 보완으로 존치가 승인된 5종) · 결정0726(2026-07-26 확정 결정 4건에서 나온 기능 3종 — F-TASK-07·08·09) |
| 완료 기준 | 11항목 |

## 접두사별 기능 수 (총 150)

| 접두사 | 수 | 접두사 | 수 | 접두사 | 수 |
|--------|:--:|--------|:--:|--------|:--:|
| AUTH | 12 | WEEK | 5 | SET | 11 |
| ONB | 4 | BOARD | 17 | MAIL | 9 |
| DASH | 6 | TASK | 9 | CMN | 11 |
| LOG | 17 | AI | 11 | TEAM | 18 |
| QUICK | 9 | EFF | 11 | | |

reference 문서군이 쓰던 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사는 이 프로젝트에서 **애초에 채번하지 않는다** — 결번이 아니라 미사용이다.

## 우선순위 분포

| 등급 | 기능 수 | 정의 |
|------|:-------:|------|
| P0 | 62 | 핵심 경로. 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 |
| P1 | 70 | 실사용 보완. 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 |
| P2 | 18 | 선택·후속. 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다 |

## 전 도메인 공통 제약

| 제약 | 내용 |
|------|------|
| 소유·접근 | 전 테이블 RLS 활성. 기본은 소유자 본인이며 확장은 명시 정책으로만 — 팀장(리딩 팀)·관리자(전사)의 tasks·leaves·notification_settings·daily_work_schedules 4종 읽기 확장, 쓰기 예외(태스크 생성·할당·기간 조정·삭제·첨부 등록·관리자 관리·타임시트 확정), 공유 자원(categories·holidays·app_settings·profiles). 정본 [12_permission_matrix.md](./12_permission_matrix.md) |
| 기록 열람 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀장·관리자는 **메모 원문을 반환하지 않는 security definer 집계 함수**로만 팀원 기록을 보며 호출은 감사 로그를 남긴다 |
| 역할 | 하이브리드 — 관리자는 profiles.is_admin 전역 판정, 팀장·팀원은 team_members.role 팀별 부여. 계층은 관리자 ⊃ 팀장 ⊃ 팀원이며 관리자의 열람 범위는 전사다. 판정은 private security definer 헬퍼, 컬럼 권한은 BEFORE UPDATE 트리거다 — tasks의 잠금 컬럼은 담당자·팀·난이도·제한 시간·시작일·마감일 **6컬럼**이다 |
| 계정 수명주기 | 자기 회원가입 없음 — 관리자 초대 발급 → 초대 수락(비밀번호 설정) → 최초 로그인 확인. 퇴사는 삭제가 아니라 비활성화 + 업무 일괄 인수인계다. 발급·비활성화·인수인계는 service role Route Handler 전용이다 |
| 슬롯·항목 | 업무 기록은 슬롯 원장 1행(work_logs) + 항목 N행(work_log_entries) 구조다. 한 슬롯에 업무를 여러 개 기록하되 슬롯당 1행 유니크는 유지한다. 한 슬롯의 항목 여럿은 **동시 진행**을 뜻하므로 각 항목이 30분을 온전히 갖고(투입 분), 사용자가 소비한 시간은 슬롯 수 × 30(점유 분)이다 |
| 시간대 | 시각은 UTC 30분 그리드(timestamptz)로 단일 저장하고 표시·경계 판정만 사용자 시간대로 변환한다. 시간대를 바꿔도 기존 기록의 절대 시각은 불변이다 |
| 분모 정본 | 근무 window(일별 근무시간 우선·개인 기본값 폴백) − 제외 시간대 − 주말 − 공휴일 − 휴가가 유일한 분모다. 효율·대시보드 기록률·주간 히트맵·미기록 리마인더 대상 판정·메일 리포트 기록률·빠른 기록 질의 대상 판정 여섯 소비처가 참조만 하고 재정의하지 않는다 |
| 변이·갱신 | 조회는 TanStack Query + 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write(RLS + CHECK)와 원자·복합 연산 RPC다. Server Actions는 채택하지 않는다. LLM·메일·크론·관리 경로만 Route Handler(Node.js 런타임)다 |
| LLM | 서버 경유만. 구조화 출력 강제(JSON 문자열 파싱 금지), 1일 상한 서버 강제, 모델명 환경변수 분리, 클라이언트 번들에 키 미포함 |
| 집계 | 집계는 DB에서 수행한다. 효율 산식은 security invoker 함수이며 클라이언트 집계를 두지 않는다 |
| 조회 | 기간 조회는 단일 범위 쿼리(N+1 금지). 목록 화면은 공통 페이지네이션 규약을 따른다 |

## 에러 코드

각 도메인 파일의 에러 코드 절이 그 도메인이 쓰는 코드를 등재한다. 형식은 {도메인}.{snake_case} + HTTP 상태이며 도메인(소문자)은 common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team 13종이다. **전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)** 이며 신규 코드의 최종 등재는 그 문서를 따른다.

## 추적성

기능 ID를 추가·변경하면 같은 변경 단위에서 아래를 갱신한다.

- [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md) — 요구사항 ↔ 기능 ID ↔ 화면 ↔ 테이블
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능 ID → 화면 코드(미매핑 0 보장)
- [../11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md) — 기능 ID → 테스트 앵커
