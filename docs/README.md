# DayLog 설계 문서 (docs)

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(하이브리드 RBAC·업무 할당·계획 뷰)과 인앱 알림을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-29
> **개정일**: 2026-12-26 — 운영 종료와 SQL 단일 파일 통합(db_migration/setup.sql) 반영
> **개정일**: 2026-08-06(2차) — **sys_admin ⊃ admin 재정의(D-35 · 0860 · 0861)**: 시스템 관리자를 관리자의 **상위집합**으로 확정한다. 차이는 ① 버그리포트 해결 처리 ② 관리자 계정 관리 **둘뿐**이며, 포함관계는 `private.is_admin()` = `is_admin OR is_sys_admin` 한 곳에서 구현한다(admin 축 RLS 37정책·proxy·requireAdmin·useIsAdmin 모두 이 식을 따른다). is_admin·is_sys_admin 부여 축을 둘 다 **sys_admin**으로 고정하고(에러 **team.not_sys_admin**) **profiles_last_sys_admin_guard**를 신설했다. 두 **컬럼**의 상호배타 CHECK는 유지된다(데이터는 배타, 권한은 포함관계). 라이브 실측 재계산: 함수 76 → **77** · definer 51 → **52** · 트리거 52 → **53** · 마이그레이션 80/79 → **82/81**(정책 95+9 · CHECK 51 불변)
> **개정일**: 2026-08-07 — Web Push 전달 경로 신설: 알림이 브라우저 탭이 닫혀 있어도 OS 알림으로 전달된다. push_subscriptions(33번째 테이블) · pg_net 디스패치 트리거 · 서비스 워커 · /api/push/send 라우트 신설. 고정 기준 변화: 기능 **211 → 212**(F-NTF-14) · 테이블 **32 → 33** · Route Handler **17 → 18본**
> **개정일**: 2026-08-06 — **버그 리포트 도메인과 시스템 관리자 축 신설(D-33 · D-34)**: bug_reports·bug_report_attachments(31·32번째 테이블) · profiles.is_sys_admin(세 번째 권한 축, is_admin과 **상호배타**) · bug-files 버킷 · 화면 2본(BUG-MAIN · ADMIN-MANAGERS) · 계정 발급 계층(sys_admin → admin → 팀장·팀원). **기존 결함 3건도 함께 고쳤다** — tasks_select의 프로젝트 축을 투입자 전원에서 PM·PL 한정으로 축소(0830 · 팀원에게 동료 태스크가 보이던 문제) · 담당자 표시명 결손 해소(태스크 상세·WBS) · 보드 3뷰 팀 필터 신설. 고정 기준 재계산: 도메인 **16** · 접두사 **21**(BUG) · 기능 **211** · REQ **388** · 화면 **28본** · 화면 내 요소 **35종** · 테이블 **32** · 컬럼 **269** · RLS **95+9** · 함수 **76** · definer **51** · 트리거 **52** · 인덱스 **82** · enum **17/72** · 마이그레이션 **80/79** · 앱 RPC **30** · RH **17본** · 에러 **80종 15네임스페이스** · 알림 kind **29종** · Storage 버킷 **3**
> **개정일**: 2026-08-02(4차) — **산출물 체크리스트·크론형 알림·투입 정보 변경·재개 Phase 3-W2 반영**: project_checklist_items(0790 · 항목 기반·연결이 곧 체크) · 크론 daily-notify(알림 4종 — 로컬 실발화 미검증) · F-PMB-08 · F-PRJ-05/06 재개·보관 해제. 기능 **201** · REQ **374** · 화면 **26본** · 테이블 **30** · 컬럼 **251** · RLS **88+6** · 함수 **71** · definer **47** · 트리거 **48** · 인덱스 **77** · FK **57** · 마이그레이션 **71/70** · 에러 **71종** · 알림 kind **26종** · RH **16본**
> **개정일**: 2026-08-02(3차) — **공수 스냅샷·가동률 Phase 3-W1 반영(D6)**: work_log_entries.project_id(0780 · 기록 시점 스냅샷·서버 강제 상속) · project_workload RPC · F-MS-06 연결 표면. 기능 **196** · REQ **367** · 컬럼 **242** · 함수 **70** · definer **46** · 인덱스 **75** · 마이그레이션 **70/69** · 앱 RPC **29**
> **개정일**: 2026-08-02(2차) — **산출물 문서·버전관리·마일스톤 Phase 2 반영(D-31)**: documents·document_versions·document_access_logs·project_milestones 신설 · tasks.milestone_id(잠금 11컬럼) · project-docs 버킷 · RPC 5종 · 화면 2본(산출물·마일스톤). 고정 기준 재계산: 문서 도메인 **15** · 기능 접두사 **19** · 화면 **25본** · 테이블 **29** · 컬럼 **241** · RLS **84+6** · 함수 **69** · definer **45** · 트리거 **46** · enum **16/69** · 마이그레이션 **69/68** · 앱 RPC **28** · 에러 코드 **70종 14네임스페이스** · 알림 kind **22종** · Storage 버킷 **2**
> **개정일**: 2026-08-02 — **프로젝트 축 도입 Phase 1 반영(D-30)**: projects·project_members 신설 · tasks.project_id · RLS 헬퍼 6종 · 가드 3종 개정(잠금 10컬럼·링크 경계 프로젝트 전환) · RPC 4종 · 화면 3본(/projects·상세·투입 인력) · **상세 명세 6폴더 등재 완료**. 고정 기준 재계산: 문서 도메인 **14** · 기능 접두사 **17** · 기능 **177** · 화면 **23본** · 화면 내 요소 **27종** · 테이블 **25** · 컬럼 **198** · RLS **74+3** · 함수 **61** · definer **39** · 트리거 **42** · enum **13/50** · 마이그레이션 **64/63** · 앱 RPC **23** · 에러 코드 **61종 13네임스페이스** · 알림 kind **19종** · REQ **343**
> **(직전 개정)**: 2026-08-01 — 고정 기준 전 축 재계산 · 효율 v5 6축 → v6 3축 · 시간 축 3 → 2 · task_links 신설 · 간트 dhtmlx 전환 · 설정 입력 10분 단위 반영
> **성격**: **구현 정합 정본(as-built)**. 사실의 원천은 daylog/src(앱)·db_migration/(스키마)·라이브 Supabase이며, 본 문서군은 그 실측을 구조화한 정본이다. 이후 변경은 코드와 문서를 같은 단위로 갱신한다.
> **원천**: 코드·라이브 DB 전수 실측 + **실브라우저 조작 ↔ DB 행 대조**(2026-08-01) — 상세 근거는 각 문서의 원천 표기를 따른다

본 문서군은 구현된 DayLog의 스키마·API·화면·보안이 **무엇이고 왜 그렇게 만들어졌는지**를 목적별 10폴더로 나눠 담는다. 진행 상태 보고서나 변경 이력 관리 문서가 아니며, 현재 시점의 구현만 기술한다.

## 현재 상태

- **현재 운영하지 않는다.** 예전 Supabase 프로젝트는 닫혔고 데이터와 계정도 남아 있지 않다. 다시 쓰려면 새 Supabase를 세팅한다 — 절차는 [루트 README](../README.md)가 정본이다.
- 본문의 "라이브"와 "프로덕션"은 운영하던 당시의 환경을 가리키며 그 실측값은 당시 기록이다.
- DB는 [db_migration/setup.sql](../db_migration/setup.sql) 파일 하나로 만든다. 본문의 0630 같은 4자리 번호는 통합 전 마이그레이션 파일이며 git 커밋 38f5eba에 있다.
- 앱은 Next.js 16.2 단일 웹 서비스로 구현돼 있다.
- 2026-08-02 프로젝트 축(D-30)이 도입됐다 — 팀(조직 축)과 병존하는 실행 축이며, 태스크는 team_id(필수)·project_id(선택) 2축 귀속이다. **같은 날 산출물 문서·버전관리·마일스톤(D-31)도 구현·검증됐다** — 문서(논리)·버전(파일) 2계층 append-only 모델에 major.minor 채번·단일 승인·정본 포인터·접근 감사·project-docs 버킷을 더했다. **공수의 프로젝트 스냅샷·가동률(D6 · Phase 3-W1)도 같은 날 구현·검증됐다** — 기록 항목이 프로젝트에 귀속되고(태스크 상속·직접 지정) 투입 인력 화면이 실적을 보인다. **Phase 3-W2(산출물 체크리스트·크론형 알림 4종·활성 멤버 투입 정보 변경·CLOSED 재개/보관 해제)도 같은 날 구현됐다** — 체크리스트·멤버 변경·재개는 실브라우저 ↔ DB 대조로 검증했고, **크론형 알림은 로컬 실발화를 검증하지 못했다**(서버 전용 자격 증명이 배포 환경에만 있어 대상 선정 SQL 동형 검증까지만 수행). 잔여 정본은 [01_overview/05_priorities_roadmap.md](./01_overview/05_priorities_roadmap.md)다.
- 문서는 구현된 것만 담는다. 알려진 미구현·잔여 작업의 정본은 [01_overview/05_priorities_roadmap.md](./01_overview/05_priorities_roadmap.md)의 잔여 작업 절이다.
- 역사적 원천(루트 feature-list.md · 0724_meet.md · components.md · account.md)은 배경 인용만 하며 범위 정본이 아니다.

## 문서 지도

| 폴더 | 내용 | 핵심 독자 |
|------|------|-----------|
| [01_overview](./01_overview/README.md) | 제품 요약·목표·범위·페르소나·도메인 지도·잔여 작업·확정 의사결정 | 전원·평가자 |
| [02_features](./02_features/README.md) | 16개 도메인 기능 명세·권한 매트릭스·정기작업 | 전 개발 |
| [03_requirements](./03_requirements/README.md) | 요구사항 정본(REQ-*)·인수기준(AC)·추적성 | 전 개발·QA |
| [04_architecture](./04_architecture/README.md) | 시스템 구조·세션·RLS·데이터 흐름·시간·LLM·메일·Realtime/Storage·배포·기술결정(ADR) | 전 개발 |
| [05_database](./05_database/README.md) | 32개 테이블 명세·ERD·제약·RLS·함수·마이그레이션 | 전 개발 |
| [06_api](./06_api/README.md) | 조회 쿼리·변이(브라우저 클라이언트 write·RPC 30종)·Route Handler 17본(입출력·권한·에러) | 전 개발 |
| [07_screen](./07_screen/README.md) | 28개 화면 명세(UI 요소·기능·연동·추적성)·화면 표준 | 전 개발 |
| [08_tech_stack](./08_tech_stack/README.md) | 기술 스택·선정 사유 | 전 개발 |
| [09_glossary](./09_glossary/README.md) | 도메인 용어·에러코드·enum/상태머신·ID 규약·단위·시간 | 전원(단일 참조점) |
| [10_security](./10_security/README.md) | 인증·RLS·팀 RBAC·시크릿·LLM 보안·메일 보안·위협모델 | 전 개발 |

검증은 자동화 테스트가 아니라 **실브라우저 조작 + Supabase DB 행 대조**로 수행한다. 인수 기준과 검증 방법의 정본은 [03_requirements/14_acceptance_criteria.md](./03_requirements/14_acceptance_criteria.md)다.

## 읽는 순서 (권장)

1. **맥락 잡기** — 01_overview → 08_tech_stack → 04_architecture
2. **무엇이 있나** — 02_features → 03_requirements → 07_screen
3. **어떻게 되어 있나** — 05_database → 06_api → 10_security
4. 용어·코드·ID가 막히면 언제든 → 09_glossary

## 고정 기준 (전 문서 공통 — 2026-08-02 Phase 1·2·3-W1·3-W2 라이브 실측)

문서 간 수치·식별자가 어긋나지 않도록 다음 기준을 모든 문서가 동일하게 인용한다.

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 16개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) · 14 프로젝트(PRJ·PMB) · **15 산출물·마일스톤·체크리스트(DOC·MS·CHK)** · **16 버그 리포트(BUG)** |
| 기능 접두사 | 21종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF · PRJ · PMB · DOC · MS · CHK · **BUG**. BUG는 기능·화면 양쪽에서 같은 접두사를 쓴다(TEAM·BOARD와 같은 축). 화면 코드 전용 접두사로 ADMIN·PROJ를 추가로 쓴다(기능 접두사가 아니다) |
| 기능 | **211개** — AUTH 10 · ONB 5 · DASH 5 · LOG 20 · QUICK 7 · WEEK 7 · **BOARD 29** · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · **TEAM 19** · NTF 13 · PRJ 10 · PMB 8 · DOC 11 · MS 6 · CHK 3 · **BUG 8**. 세는 기준은 [02_features](./02_features/README.md)의 도메인 파일 기능 목록 표 행 수이며 P0 119 · P1 **83** · P2 **9**다 |
| 요구사항 | **388개** — 도메인 **349** + GLB 24 + NFR 7 + TEC 8. 세는 기준은 각 요구사항 파일의 ID 열 행 수다(2026-08-06 직접 계수 · **REQ-BUG 14 추가**). 정본 [03_requirements/README.md](./03_requirements/README.md) |
| 에러 코드 | **80종 · 15네임스페이스** — 세는 기준은 "앱 경로에서 발화할 수 있는가"이며 앱 소스 전수 grep 79종(네임스페이스 14)에 DB 함수 RAISE로만 존재하는 1종(efficiency.invalid_period)을 더한 값이다. 네임스페이스별은 auth 5 · common 5 · cron 1 · **team 12** · task 7 · log 8 · board 7 · mail 4 · ai 3 · settings 3 · onb 1 · efficiency 1 · project 7 · document 8 · **bug_report 8**. **board.link_cross_team은 폐지**돼 세지 않는다 (전수 정본 [09_glossary/02_error_codes.md](./09_glossary/02_error_codes.md)) |
| 화면 | **28본** — 라우트 **25** + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER). 2026-08-06에 **BUG-MAIN**(/bug-reports) · **ADMIN-MANAGERS**(/admin/managers) 2본이 더해졌다. 주간 히트맵은 LOG-DAY 내 뷰, 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 요소 | **35종**(화면 코드 없는 요소 축 — 2026-08-06 버그 제보/수정 폼 · 버그 리포트 상세 · 관리자 발급 다이얼로그 추가). 오버레이 축으로 세면 **34종**이며 두 집합은 다르다 — 정의와 대조는 [07_screen/README.md](./07_screen/README.md)를 따르고 두 수치를 섞어 쓰지 않는다 |
| 테이블 | **32개** + Supabase 관리 auth.users — 이름 집합 정본은 [05_database/README.md](./05_database/README.md)(**bug_reports · bug_report_attachments** · documents · document_versions · document_access_logs · project_milestones · project_checklist_items · projects · project_members · task_links 포함 · timesheets 없음) |
| 데이터 모델 | 컬럼 **269** · RLS 정책 public **95**(+storage **9**) · 트리거 **52** · 함수 **76**(public 59 + private 17) · **security definer 51** · CHECK **51** · UNIQUE **14** · FK **61** · 인덱스 **82** · enum **17종 · 라벨 72** · Storage 버킷 **3** · 마이그레이션 파일 **80**(적용 **79**) (정본 [05_database/README.md](./05_database/README.md)) |
| 앱 표면 | Route Handler **16본**(admin 9 · auth 1 · cron 4 · mail 1 · summary 1) · 앱 호출 RPC **29종**(definer 15 · invoker 14) (정본 [06_api/README.md](./06_api/README.md)) |
| 알림 | kind **26종**(그룹 4 — task 6 · issue_comment 7 · team_account 11 · leave 2. 크론형 4종 중 마감 임박은 업무 그룹·나머지 셋은 팀·계정 그룹) · 스누즈 가능 **5종** · 스누즈는 알림별 snooze_until 단일 축 (정본 [02_features/15_notifications.md](./02_features/15_notifications.md)) |
| enum | **16종 · 라벨 69** (정본 [09_glossary/03_enums_state_machines.md](./09_glossary/03_enums_state_machines.md)) |
| Storage 버킷 | 정본 **2종** — task-files(10MB · mime 15종) · **project-docs(50MB · mime 18종 · HWP 포함 · append-only)**. 둘 다 비공개 · 60초 서명 URL. avatars와 task-attachments는 0640에서 제거됐다 |
| realtime | **3종** — tasks · notifications · **task_links** |
| 역할 | 3단계 — 관리자(ADMIN, profiles.is_admin 전역) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)(team_members.role 팀별). **프로젝트 역할(PM · PL · MEMBER · VIEWER)은 이 계층과 독립 축**이며 태스크 편집권에 OR로 더해진다 |
| 운영 상한 | AI 생성 20회/일 · 메일 개인(온디맨드) 5회/일 · 메일 전역 500건/일 — 전부 DB 함수 폴백값이 실효값(GUC 영구 설정 없음) |
| 크론 | Vercel 크론 **4종** — daily-report(매일 08 UTC) · log-reminder(매일 12 UTC) · sync-holidays(일요일 08 UTC) · **daily-notify(매일 00 UTC = KST 09시 · 인앱 알림 4종)**. pg_cron·Edge Function 미사용 |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |

## ID·표기 규약

| 종류 | 형식 | 예 |
|------|------|-----|
| 기능 ID | F-{접두사}-NN | F-LOG-05 |
| 요구사항 ID | REQ-{접두사}-NN | REQ-QUICK-03 |
| 화면 코드 | {도메인}-{의미} | LOG-DAY |
| 에러 코드 | {namespace}.{snake_case} + HTTP 상태 | ai.daily_limit_exceeded |
| 기술결정 | ADR-NN | ADR-02 |
| 인수 기준 | AC-NN | AC-03 |
| 테이블·컬럼 | snake_case | work_logs |
| 마이그레이션(통합 전 인용) | NNNN_{name}.sql | 0680_task_links.sql |

새 ID는 각 정본 문서에서만 채번한다. 접두사별 01부터 연속 채번하며 결번을 만들지 않는다. 횡단 요구사항 접두사는 REQ-GLB(전역 규칙) · REQ-NFR(비기능) · REQ-TEC(기술·운영) 3종이다.

## 전역 불변식

| 항목 | 규칙 |
|------|------|
| 시각 | timestamptz — UTC 저장, 표시·경계 판정은 사용자 시간대(profiles.timezone). 시간대 변경 시 기존 기록의 절대 시각은 불변이다 |
| 입력 단위 | 셋을 구분한다 — **업무 기록 슬롯은 30분 고정**(work_logs.logged_at의 UTC 30분 그리드 CHECK), **설정 계열 시간 입력은 10분 단위**(근무시간 · 제외 시간대 · 출근 창 — daylog/src/lib/time.ts의 TIME_STEP_MINUTES), **태스크 마감(tasks.due_at)은 정시 단위 timestamptz**다 |
| 슬롯 | 30분 단위 — 동일 (user_id, logged_at) 중복 불가(UNIQUE + upsert). 저장은 upsert_work_log RPC가 항목 배열을 전량 교체한다. 삭제는 항목만이 아니라 슬롯 원장 행까지 지운다 |
| 슬롯 다중 기록 | 한 슬롯에 여러 업무를 기록할 수 있고 항목 수 상한은 없다. 구조는 work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks. **시간 축은 둘이다** — **투입 분**(항목이 놓인 슬롯당 30) · **점유 분**(기록 슬롯 수 × 30). v5의 제3축이던 배분 투입 분은 0630에서 폐지됐다. 병행 정도는 동시 진행 밀도(Σ항목 수 ÷ 기록 슬롯 수, 표시 전용)로 따로 낸다. 둘 다 저장하지 않고 조회 시 산출한다 |
| 소유·접근 | 전 30테이블 RLS 활성(FORCE 0) — 기본은 소유자 본인(auth.uid())이며 확장은 명시 정책으로만 허용한다. ① 팀장(리딩 팀)·관리자(전사)는 tasks · leaves · notification_settings · daily_work_schedules 4종을 읽기 확장한다, ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀원 기록의 열람은 memo를 반환하지 않는 security definer 집계 함수(team_overview · member_summary · member_task_entries)만 통하며 호출 시 team_access_logs에 감사 행을 남긴다, ③ 쓰기 예외는 tasks(생성은 리더·admin·프로젝트 PM/PL, 컬럼 가드) · task_issues · task_comments(수정·삭제 정책 없음) · task_attachments · task_links · teams/team_members/categories/app_settings(admin) · profiles(본인 또는 admin) · **projects(admin 또는 PM 본인, 컬럼 가드)** · **project_members(그 프로젝트 PM 또는 admin)** · **documents(등록은 VIEWER 제외 참여자 · 수정·폐기는 PM·admin, 컬럼 가드)** · **project_milestones·project_checklist_items(PM·PL·admin)** 로 한정, ④ 전역 자원은 categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·쓰기 정책 없음 — service role 전용) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기). ⑤ **프로젝트·산출물 축은 소유자 컬럼이 없다** — 읽기는 내 활성 투입 OR admin OR 내 리딩 팀원이 참여한 프로젝트 3축이고, **document_versions·document_access_logs는 SELECT만 있으며 쓰기는 definer RPC 전용**(append-only)이다. 모든 판정은 DB 계층(RLS 88정책 + private 헬퍼 12종 + BEFORE 트리거 가드 14종)에서 강제한다. ⑥ **팀원(MEMBER)은 태스크 메타 중 상태만 바꾼다**(0650·0720·0770) — 잠금 **11컬럼** 집합의 정본은 [05_database/04_tasks.md](./05_database/04_tasks.md)다. 태스크는 team_id NOT NULL이라 개인(무팀) 태스크가 존재하지 않고, project_id·milestone_id는 nullable이라 미배정(사내·간접 업무) 태스크는 존재한다 |
| 역할 | 하이브리드 — 관리자는 profiles.is_admin 전역 판정(팀 소속 의무 없음), 팀 내 역할은 team_members.role(LEADER ⊃ MEMBER, 팀별 부여). user_role enum에 ADMIN 값이 없다. admin ⊃ leader 포함관계는 private.is_my_member와 앱의 useTeamRole(ROLE_RANK) 두 곳에서 같은 방향으로 구현된다. 계정은 관리자가 초대(inviteUserByEmail)로 발급하고 퇴사자는 비활성화(ban)가 기본이며, 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개다. 미들웨어는 proxy.ts이며 UX 보조 가드다 — 비권한자는 403이 아니라 /dashboard로 되돌린다. **최종 강제는 RLS다** |
| 카테고리 | 전사 공용 단일 세트다 — 소유자가 없고 인증 사용자 전원이 읽으며 admin만 쓴다. 삭제가 없고 **보관(archived_at)** 만 있다 — 보관하면 입력 선택지에서 빠지되 기존 기록의 표시에는 남는다. v5의 productivity_weight는 0630에서 삭제됐다 |
| 근무 window | 자율출근제 — 그날의 daily_work_schedules 우선, 미설정일은 개인 기본값(profiles.work_start~work_end). 전사 정책값(출근 창 08:30~10:30·기준 근무 450분·휴게 60분)은 app_settings 단일 행이며 admin이 바꾼다. 출근 창은 소프트 제약이라 창 밖 입력을 허용하고 구분 표시만 한다. 휴게 시간은 퇴근 시각 자동 계산 전용이며 효율 분모 성분이 아니다 |
| 효율 분모 | 근무 window의 30분 슬롯 − 제외 시간대(notification_settings.exclusions) − 주말(exclude_weekends) − 공휴일(holidays) − 휴가(leaves 종일 전부·반차 반일) − 건너뜀 슬롯, 미래 일자는 제외. 정의처는 private.calc_efficiency_core 하나이며(크론 경로는 세션이 없어 daylog/src/lib/work-slots.ts가 같은 규칙을 복제) 소비처는 참조만 하고 재정의하지 않는다. **주간 히트맵의 기록률은 이 분모와 다르다** — 건너뜀 슬롯을 분모에서 빼지 않는다([07_screen/07_weekly.md](./07_screen/07_weekly.md)) |
| 효율 산식 | **v6** — 3축 가중치 **45(납기 준수율)/30(기록 충실도)/25(이행 난이도 비중)**. 납기 준수율은 마감 **시각**(due_at) 준수 여부를 난이도로 가중하고, 이행 난이도 비중은 완료한 난이도가 "완료 + 마감 도래 미완료" 중 차지하는 몫이다. NULL 성분은 가용 가중치로 재정규화하고 기간 내 기록 슬롯 < 4면 점수를 NULL로 반환한다. 표시는 A/B/C/D 절대평가 등급이며 컷오프(85/70/55)는 app_settings에 둔다. 산식은 3계층이다 — 유일한 정의처는 private.calc_efficiency_core(definer·세션 실행 권한 없음·반환 11컬럼)이고, 공개 표면은 대상 지정 인자가 없는 본인 전용 definer 래퍼(calc_efficiency)와 열람 감사를 남기는 definer 팀 집계뿐이다. v5의 업무 집중 비중·계획 이행률·공수 정확도·공수 소화율 4축과 그 입력이던 categories.productivity_weight·tasks.estimated_minutes는 0630에서 함께 폐지됐다 |
| 태스크 의존 | 선후행 의존은 task_links가 담는다(0680) — enum task_link_type 4값(FS · SS · FF · SF)이며 간트에서 바 끝점 드래그로 만들고 지운다. 자기참조·중복쌍·순환·**프로젝트 경계**는 CHECK·UNIQUE와 task_links_guard·tasks_project_link_guard 트리거가 막고, 위반은 서버가 거부한 뒤 화면이 롤백한다. **경계는 2026-08-02에 팀 동일성에서 프로젝트 동일성으로 교체됐다**(0720 · 양쪽 미배정이면 허용) |
| 알림 | 인앱 알림 단일 채널(메일 병행 없음). 기록 경로는 private.push_notification(definer)와 service role뿐이며 notifications에 INSERT 정책이 없다. 사용자는 read_at·snooze_until 2컬럼만 갱신한다(컬럼 가드). 스누즈는 알림별 서버 영속 축(snooze_until) 하나다 — 전역 스누즈 시간 설정은 없다. 재부상은 서버 발화 없이 조회 시점 필터로 판정한다 |
| LLM | 서버 경유만(Route Handler, Node 런타임). Anthropic(Claude) 단일 연동이며 프로바이더 분기를 두지 않는다. Zod 구조화 출력(generateObject). 1일 상한을 claim_ai_usage가 원자 강제. 모델명은 env(LLM_MODEL)로 분리하고 코드에 하드코딩하지 않는다(GA 폴백 상수는 예외적 안전망) |
| 집계 | DB에서 수행한다. 클라이언트 집계를 두지 않는다(표시용 파생값 제외) |
| 조회 | 주간 등 기간 조회는 단일 범위 쿼리(N+1 금지). 대량 목록은 서버측 쪽 나눔 또는 고정 왕복으로 조회한다 |
| 휴일·휴가 | 공휴일·회사 휴일은 전역 holidays(크론 수집·service role 기록), 휴가는 사용자 입력 leaves(일 단위 행·UNIQUE(user_id, leave_date)). 승인 절차가 없는 통보 방식이다 |
| 메일 | 수신자 = 사용자 본인 고정. 네이버 SMTP + nodemailer, Node.js 런타임 고정. 발송 await(유실 방지), 성공·실패 모두 mail_logs에 기록한다(멱등 근거). 상한은 개인 5/전역 500 |
| 기간·소요 | 기간값은 저장값·파생값을 통틀어 integer 분(minute)이다. numeric인 것은 비율·계수(동시 진행 밀도 · 효율 성분 · 효율 점수 · sort_key)뿐이다 |

상세 정의는 [09_glossary](./09_glossary/README.md)에 둔다.

## 문서 작성 규약

본 docs/에 문서를 추가·수정할 때 다음을 지킨다. 세부 작업 규약은 [CLAUDE.md](./CLAUDE.md)를 참조한다.

- 폴더 인덱스 파일명은 **README.md**로 한다. 세부 파일은 NN_snake_case.md 번호 접두.
- 코드·식별자·경로·테이블/컬럼명은 평문 또는 굵게로 표기한다 — **인라인 백틱은 사용하지 않는다**(여러 줄 코드·SQL·다이어그램의 펜스 코드 블록은 허용).
- 각 문서는 **필요한 정보만 간결·구조적으로** 담는다 — 중복·과설명 배제, 표·목록 우선.
- 문서 간 링크는 상대경로만 쓰며 기본은 docs/ 내부다. 구현 근거는 저장소 경로(daylog/src/... · db_migration/...)를 평문으로 표기해 인용한다. 외부 URL은 [03_requirements/16_official_references.md](./03_requirements/16_official_references.md)에만 두고 레이블 붙인 링크로 적는다.
- 도메인 순서·카운트·ID 표기는 위 고정 기준을 따른다.
