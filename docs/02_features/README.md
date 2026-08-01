# 02_features — 도메인별 기능 명세

> **대상**: DayLog — 13개 문서 도메인 기능 명세(161기능)·권한 매트릭스·정기작업
> **작성일**: 2026-07-29
> **원천**: daylog/src(앱 구현) 전수 정독 · db_migration/*.sql · 라이브 Supabase 실측(2026-08-01) · 실브라우저 조작 ↔ DB 행 대조(2026-08-01 · HEAD 7f9182c)
> **개정일**: 2026-08-01 — 기능 152 → **161**로 전면 재채번(신설 11 · 폐지 2) · 고정 기준 수치를 2026-08-01 실측으로 갱신 · 효율 v6 3축 반영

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

## 고정 기준 (전 문서 공통 · 2026-08-01 실측)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 13개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) |
| 기능 접두사 | 15종 — AUTH·ONB·DASH·LOG·QUICK·WEEK·BOARD·TASK·AI·EFF·SET·MAIL·CMN·TEAM·NTF. 화면 코드 전용 접두사 ADMIN은 기능 접두사가 아니다 |
| 기능 | **161개**(아래 접두사별 집계) |
| 화면 | 20본 — 라우트 17 + 비라우트 3(QUICK-MODAL·TASK-DETAIL·TEAM-MEMBER). 주간 히트맵은 LOG-DAY 내 뷰, 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 오버레이 | **23종** — 공통 다이얼로그 기반 21 + 자체 포털 드로어 2(팀원 드릴다운·모바일 내비) |
| 테이블 | **23개** + Supabase 관리 auth.users(task_links 포함·timesheets 없음) |
| RLS | 23/23 ENABLE · public 정책 **66** · storage.objects 정책 **3**(전부 task-files) |
| 함수 | public 40(트리거 21 + 호출형 19) + private 9 · security definer **29** · 앱이 호출하는 RPC **19종** |
| 트리거 | **39**(가드 9 · 알림 8 · 이력 4 · 자동화 2 · updated_at 13 등) |
| enum | **11종 · 라벨 42** |
| Storage 버킷 | **1**(task-files · 비공개 · 10MB) — avatars·task-attachments는 0640에서 삭제 |
| Route Handler | **15본**(전부 Node.js 런타임) |
| 에러 코드 | **56종 · 12 네임스페이스** — 앱 소스 매핑 55종(ai 3 · auth 5 · board 7 · common 5 · cron 1 · log 8 · mail 4 · onb 1 · settings 3 · task 7 · team 11) + DB 함수 RAISE 전용 1종(efficiency 1 = efficiency.invalid_period) |
| 알림 kind | **17종**(DB 함수 본문에 발화 경로가 있는 것은 16종, 나머지 1종은 Route Handler가 만든다) |
| 효율 산식 | **v6 3축** — 납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25 |
| 우선순위 | P0(핵심 경로 — 없으면 서비스가 성립하지 않음) · P1(실사용 보완) · P2(선택·후속) |
| 완료 기준 | 기능 목록·에러 코드·관련 테이블이 코드·라이브 DB 실측과 일치하고, 접두사별 집계가 표에서 직접 센 값과 161에 대조돼야 한다 |

---

## 접두사별 기능 수 (총 161)

| 접두사 | 수 | 접두사 | 수 | 접두사 | 수 |
|--------|:--:|--------|:--:|--------|:--:|
| AUTH | 10 | WEEK | 7 | SET | 8 |
| ONB | 5 | BOARD | 28 | MAIL | 6 |
| DASH | 5 | TASK | 10 | CMN | 9 |
| LOG | 19 | AI | 9 | TEAM | 18 |
| QUICK | 7 | EFF | 8 | NTF | 12 |

10 + 5 + 5 + 19 + 7 + 7 + 28 + 10 + 9 + 8 + 8 + 6 + 9 + 18 + 12 = **161**.

reference 문서군이 쓰던 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사는 이 프로젝트에서 **애초에 채번하지 않는다** — 결번이 아니라 미사용이다. NOTI가 아니라 **NTF**로 채번한다.

---

## 우선순위 분포

| 등급 | 기능 수 | 정의 |
|------|:-------:|------|
| P0 | 98 | 핵심 경로. 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 |
| P1 | 59 | 실사용 보완. 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 |
| P2 | 4 | 선택·후속. 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다(F-BOARD-20·F-BOARD-23·F-BOARD-27·F-AI-07) |

98 + 59 + 4 = **161**.

---

## 2026-08-01 재채번 요약

| 구분 | 수 | 내역 |
|------|:--:|------|
| 신설 | **11** | 간트 편집 권한 게이트(F-BOARD-13) · 간트 시간축 제어(14) · 간트 그리드 인라인 편집(15) · 간트 의존 링크(17) · 링크 가드·롤백(18) · 실행 취소·다시 실행(19) · 담당자 그룹핑·부하 뷰(20) · 태스크 메타 잠금 9컬럼 화면 반영(28) · 이슈 승격 체인 시각화(F-TASK-04) · 시각 입력 10분 단위 공통 컨트롤(F-SET-03) · 알림 상세 다이얼로그(F-NTF-05) |
| 폐지 | **2** | 태스크별 공수 정확도 드릴다운(구 F-EFF-06 — 효율 v6에서 축 자체가 폐지) · 카테고리 생산성 가중치 편집(구 F-SET-05 — 컬럼·UI 모두 삭제) |
| 번호 이동 | — | BOARD·TASK·EFF·SET·NTF 5접두사에서 발생. 구 ID → 신 ID 매핑표는 .omc/handoffs/asbuilt/feature_renumber_20260801.md |
| 번호 불변 | 10접두사 | AUTH·ONB·DASH·LOG·QUICK·WEEK·AI·MAIL·CMN·TEAM |

---

## 전 도메인 공통 제약 (전역 불변식 요약)

| 제약 | 내용 |
|------|------|
| 소유·접근 | 전 23테이블 RLS 활성. 기본은 소유자 본인이며 확장은 명시 정책으로만 — 팀장(리딩 팀)·관리자(전사)의 tasks·leaves·notification_settings·daily_work_schedules 4종 읽기 확장, 쓰기 예외(태스크 생성·할당·삭제·의존 링크·첨부 등록·관리자 관리), 공유 자원(categories·holidays·app_settings·profiles). 정본 [12_permission_matrix.md](./12_permission_matrix.md) |
| 기록 열람 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀장·관리자는 메모 원문을 반환하지 않는 security definer 집계 함수로만 팀원 기록을 보며 호출은 team_access_logs에 감사 행을 남긴다 |
| 역할 | 하이브리드 — 관리자는 profiles.is_admin 전역 판정, 팀장·팀원은 team_members.role 팀별 부여. 계층은 관리자 ⊃ 팀장 ⊃ 팀원이며 관리자의 열람 범위는 전사다. tasks의 잠금 컬럼은 담당자·팀·난이도·시작일·마감 시각·우선순위·제목·설명·상위 **9컬럼**이고 팀원에게 남는 편집 축은 status 하나다 |
| 계정 수명주기 | 자기 회원가입 없음 — 관리자 초대 발급 → 초대 수락(비밀번호 설정) → 최초 로그인 확인. 퇴사는 삭제가 아니라 비활성화 + 업무 일괄 인수인계다. 발급·비활성화·인수인계는 관리자 가드를 통과한 Route Handler 전용이다 |
| 슬롯·항목 | 업무 기록은 슬롯 원장 1행(work_logs) + 항목 N행(work_log_entries) 구조다. 슬롯당 항목 수 상한은 없다. 시간 축은 **둘** — 투입 분(항목이 놓인 슬롯당 30)·점유 분(기록 슬롯 수 × 30). 배분 투입 분은 효율 v6에서 폐지됐다 |
| 시간 단위 | 기록 슬롯 격자는 **30분**, 시각 입력(근무시간·제외 시간대·출근 창)은 **10분**, 태스크 마감 시각은 **정시**(0~23시)다 — 세 축을 섞지 않는다 |
| 시간대 | 시각은 UTC 30분 그리드(timestamptz)로 단일 저장하고 표시·경계 판정만 사용자 시간대로 변환한다. 시간대를 바꿔도 기존 기록의 절대 시각은 불변이다 |
| 분모 정본 | 근무 window(일별 근무시간 우선·개인 기본값 폴백) − 제외 시간대 − 주말 − 공휴일 − 휴가 − 건너뜀이 유일한 분모다. 정의처는 private.calc_efficiency_core 하나이며 효율·대시보드 기록률·메일 리포트·미기록 리마인더가 참조만 하고 재정의하지 않는다. 주간 히트맵 기록률만 건너뜀을 빼지 않는 별도 축이다 |
| 변이·갱신 | 조회는 TanStack Query + 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write(RLS+CHECK)와 원자·복합 연산 RPC(**19종**)다. LLM·메일·크론·인증·관리 경로만 Route Handler(Node.js 런타임, 15본)다 |
| LLM | 서버 경유만(Node 런타임). Zod 구조화 출력(generateObject). 1일 상한을 claim_ai_usage가 원자 강제. 모델명은 env(LLM_MODEL)로 분리한다 |
| 집계 | 집계는 DB에서 수행한다(표시용 파생값 예외). 효율 산식은 security definer 3계층 함수이며 클라이언트 재합산을 두지 않는다 — 총점은 언제나 서버 반환값이다 |
| 조회 | 기간 조회는 단일 범위 쿼리(N+1 금지). 목록 화면은 서버측 쪽 나눔 규약을 따른다 |
| 알림 | 인앱 단일 채널(메일 병행 없음). 기록 경로는 private.push_notification(definer)과 service role뿐이며 notifications에 INSERT 정책이 없다. 스누즈는 알림별 서버 영속 축 하나이며 전역 스누즈 시간 설정은 없다 |

수치는 [../README.md](../README.md)의 고정 기준·전역 불변식과 일치해야 한다 — 2026-08-01 재채번 시점에 그쪽 문서는 아직 152·22테이블·enum 10 등 구 수치를 싣고 있으므로 후속 웨이브에서 본 표를 기준으로 갱신한다.

---

## 에러 코드

각 도메인 파일의 에러 코드 절이 그 도메인에서 **실제로 발생하는** 코드를 등재한다(namespace가 다른 코드라도 그 동작이 일어나는 도메인 파일에 싣는다 — 예: team.field_locked는 보드·태스크 도메인에서 발생하므로 06_board_tasks.md에 있다). 형식은 {네임스페이스}.{snake_case} + HTTP 상태다.

전수는 **56종 · 12 네임스페이스**다.

| 네임스페이스 | 수 | 네임스페이스 | 수 | 네임스페이스 | 수 |
|---|:--:|---|:--:|---|:--:|
| auth | 5 | log | 8 | ai | 3 |
| common | 5 | board | 7 | settings | 3 |
| cron | 1 | mail | 4 | onb | 1 |
| team | 11 | task | 7 | efficiency | 1 |

5 + 5 + 1 + 11 + 7 + 8 + 7 + 4 + 3 + 3 + 1 + 1 = **56**. 이 중 55종은 앱 소스가 문안·HTTP 상태로 매핑하고, **efficiency.invalid_period 1종만 DB 함수 RAISE 전용**이라 앱이 별도로 정제하지 않는다.

**전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)**이며 신규 코드의 최종 등재는 그 문서를 따른다. notification 도메인은 네임스페이스를 채번하지 않는다 — 컬럼 가드가 던지는 notification.field_locked는 앱 경로가 도달할 수 없는 내부 가드라 전수에 넣지 않는다(15_notifications.md 참조). profiles의 마지막 관리자 가드가 던지는 team.last_admin_protected도 같은 이유로 제외한다 — 앱에 profiles.is_admin을 UPDATE하는 경로가 없어 BEFORE UPDATE 가드가 발화하지 않는다.

2026-07-31의 task_links 신설로 board 네임스페이스에 **5종**이 늘었다 — board.link_cross_team · board.link_cycle · board.link_duplicate · board.link_self · board.link_forbidden.

---

## 추적성

기능 ID를 추가·변경하면 같은 변경 단위에서 아래 2축을 갱신한다.

- [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md) — 요구사항 ↔ 기능 ID ↔ 화면 ↔ 테이블
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능 ID → 화면 코드(미매핑 0 보장). 같은 파일 끝의 화면별 담은 기능 수 표는 파생 집계이므로 함께 갱신한다

11_testing 체계(TC-*·DATA-*·CT-*·E2E-*·UI-*·PROD-*)는 폐지됐다 — 인수 기준과 검증 방법의 정본은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)이며 검증은 실브라우저 조작 + Supabase DB 행 대조로 수행한다.
