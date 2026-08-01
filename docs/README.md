# DayLog 설계 문서 (docs)

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(하이브리드 RBAC·업무 할당·계획 뷰)과 인앱 알림을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 고정 기준 전 축 재계산(테이블 23 · 컬럼 178 · RLS 66+3 · 함수 49 · definer 29 · 트리거 39 · enum 11/42 · 마이그레이션 51/58 · RPC 19 · 에러 56 · 기능 161 · 화면 내 요소 24) · 효율 v5 6축 → **v6 3축** · 시간 축 3 → 2 · task_links 신설 · 간트 dhtmlx 전환 · 설정 입력 10분 단위 반영
> **성격**: **구현 정합 정본(as-built)**. 사실의 원천은 daylog/src(앱)·db_migration/(스키마)·라이브 Supabase이며, 본 문서군은 그 실측을 구조화한 정본이다. 이후 변경은 코드와 문서를 같은 단위로 갱신한다.
> **원천**: 코드·라이브 DB 전수 실측 + **실브라우저 조작 ↔ DB 행 대조**(2026-08-01) — 상세 근거는 각 문서의 원천 표기를 따른다

본 문서군은 구현·배포된 DayLog의 스키마·API·화면·보안이 **무엇이고 왜 그렇게 만들어졌는지**를 목적별 10폴더로 나눠 담는다. 진행 상태 보고서나 변경 이력 관리 문서가 아니며, 현재 시점의 구현만 기술한다.

## 현재 상태

- 앱은 Next.js 16.2 단일 웹 서비스로 구현·배포 상태이고, DB는 Supabase(PostgreSQL 17.6)에 테이블 23종·마이그레이션 51파일(적용 58버전)로 라이브다.
- 문서는 구현된 것만 담는다. 알려진 미구현·잔여 작업의 정본은 [01_overview/05_priorities_roadmap.md](./01_overview/05_priorities_roadmap.md)의 잔여 작업 절이다.
- 역사적 원천(루트 feature-list.md · 0724_meet.md · components.md · account.md)은 배경 인용만 하며 범위 정본이 아니다.

## 문서 지도

| 폴더 | 내용 | 핵심 독자 |
|------|------|-----------|
| [01_overview](./01_overview/README.md) | 제품 요약·목표·범위·페르소나·도메인 지도·잔여 작업·확정 의사결정 | 전원·평가자 |
| [02_features](./02_features/README.md) | 13개 도메인 기능 명세(161기능)·권한 매트릭스·정기작업 | 전 개발 |
| [03_requirements](./03_requirements/README.md) | 요구사항 정본(REQ-*)·인수기준(AC)·추적성 | 전 개발·QA |
| [04_architecture](./04_architecture/README.md) | 시스템 구조·세션·RLS·데이터 흐름·시간·LLM·메일·Realtime/Storage·배포·기술결정(ADR) | 전 개발 |
| [05_database](./05_database/README.md) | 23개 테이블 명세·ERD·제약·RLS·함수·마이그레이션 | 전 개발 |
| [06_api](./06_api/README.md) | 조회 쿼리·변이(브라우저 클라이언트 write·RPC 19종)·Route Handler 15본(입출력·권한·에러) | 전 개발 |
| [07_screen](./07_screen/README.md) | 20개 화면 명세(UI 요소·기능·연동·추적성)·화면 표준 | 전 개발 |
| [08_tech_stack](./08_tech_stack/README.md) | 기술 스택·선정 사유 | 전 개발 |
| [09_glossary](./09_glossary/README.md) | 도메인 용어·에러코드·enum/상태머신·ID 규약·단위·시간 | 전원(단일 참조점) |
| [10_security](./10_security/README.md) | 인증·RLS·팀 RBAC·시크릿·LLM 보안·메일 보안·위협모델 | 전 개발 |

검증은 자동화 테스트가 아니라 **실브라우저 조작 + Supabase DB 행 대조**로 수행한다. 인수 기준과 검증 방법의 정본은 [03_requirements/14_acceptance_criteria.md](./03_requirements/14_acceptance_criteria.md)다.

## 읽는 순서 (권장)

1. **맥락 잡기** — 01_overview → 08_tech_stack → 04_architecture
2. **무엇이 있나** — 02_features → 03_requirements → 07_screen
3. **어떻게 되어 있나** — 05_database → 06_api → 10_security
4. 용어·코드·ID가 막히면 언제든 → 09_glossary

## 고정 기준 (전 문서 공통 — 2026-08-01 라이브 실측)

문서 간 수치·식별자가 어긋나지 않도록 다음 기준을 모든 문서가 동일하게 인용한다.

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 13개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) |
| 기능 접두사 | 15종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF. 화면 코드 전용 접두사로 ADMIN을 추가로 쓴다(기능 접두사가 아니다) |
| 기능 | **161개** — AUTH 10 · ONB 5 · DASH 5 · LOG 19 · QUICK 7 · WEEK 7 · BOARD 28 · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · TEAM 18 · NTF 12 (정본 [02_features/README.md](./02_features/README.md)) |
| 요구사항 | 정본 [03_requirements/README.md](./03_requirements/README.md)가 확정한 수를 싣는다 |
| 에러 코드 | **56종 · 12네임스페이스** — 앱 소스 전수 55종(네임스페이스 11)에 앱에 문자열이 없고 DB 함수 RAISE로만 존재하는 efficiency.invalid_period 1종을 더한 값이다. 네임스페이스별은 auth 5 · common 5 · cron 1 · team 11 · task 7 · log 8 · board 7 · mail 4 · ai 3 · settings 3 · onb 1 · efficiency 1 (전수 정본 [09_glossary/02_error_codes.md](./09_glossary/02_error_codes.md)) |
| 화면 | **20본** — 라우트 17 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER). 주간 히트맵은 LOG-DAY 내 뷰, 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 요소 | **24종**(화면 코드 없는 요소 축). 오버레이 축으로 세면 23종이며 두 집합은 다르다 — 정의와 대조는 [07_screen/README.md](./07_screen/README.md)를 따르고 두 수치를 섞어 쓰지 않는다 |
| 테이블 | **23개** + Supabase 관리 auth.users — 이름 집합 정본은 [05_database/README.md](./05_database/README.md)(notifications · **task_links** 포함 · timesheets 없음) |
| 데이터 모델 | 컬럼 **178** · RLS 정책 public **66**(+storage 3) · 트리거 **39** · 함수 **49**(public 40 + private 9) · **security definer 29** · CHECK 27 · UNIQUE 9 · FK 39 · 인덱스 55 · 마이그레이션 파일 **51**(적용 **58**) (정본 [05_database/README.md](./05_database/README.md)) |
| 앱 표면 | Route Handler **15본**(admin 9 · auth 1 · cron 3 · mail 1 · summary 1) · 앱 호출 RPC **19종** (정본 [06_api/README.md](./06_api/README.md)) |
| 알림 | kind **17종**(그룹 4 — task · issue_comment · team_account · leave) · 스누즈는 알림별 snooze_until 단일 축 (정본 [02_features/15_notifications.md](./02_features/15_notifications.md)) |
| enum | **11종 · 라벨 42** (정본 [09_glossary/03_enums_state_machines.md](./09_glossary/03_enums_state_machines.md)) |
| Storage 버킷 | 정본 **1종** — task-files(비공개 · 10MB · mime 15종 · 60초 서명 URL). avatars와 task-attachments는 0640에서 제거됐다 |
| realtime | **3종** — tasks · notifications · **task_links** |
| 역할 | 3단계 — 관리자(ADMIN, profiles.is_admin 전역) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)(team_members.role 팀별) |
| 운영 상한 | AI 생성 20회/일 · 메일 개인(온디맨드) 5회/일 · 메일 전역 500건/일 — 전부 DB 함수 폴백값이 실효값(GUC 영구 설정 없음) |
| 크론 | Vercel 크론 3종 — daily-report(매일 08 UTC) · log-reminder(매일 12 UTC) · sync-holidays(일요일 08 UTC). pg_cron·Edge Function 미사용 |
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
| 마이그레이션 | NNNN_{name}.sql | 0680_task_links.sql |

새 ID는 각 정본 문서에서만 채번한다. 접두사별 01부터 연속 채번하며 결번을 만들지 않는다. 횡단 요구사항 접두사는 REQ-GLB(전역 규칙) · REQ-NFR(비기능) · REQ-TEC(기술·운영) 3종이다.

## 전역 불변식

| 항목 | 규칙 |
|------|------|
| 시각 | timestamptz — UTC 저장, 표시·경계 판정은 사용자 시간대(profiles.timezone). 시간대 변경 시 기존 기록의 절대 시각은 불변이다 |
| 입력 단위 | 셋을 구분한다 — **업무 기록 슬롯은 30분 고정**(work_logs.logged_at의 UTC 30분 그리드 CHECK), **설정 계열 시간 입력은 10분 단위**(근무시간 · 제외 시간대 · 출근 창 — daylog/src/lib/time.ts의 TIME_STEP_MINUTES), **태스크 마감(tasks.due_at)은 정시 단위 timestamptz**다 |
| 슬롯 | 30분 단위 — 동일 (user_id, logged_at) 중복 불가(UNIQUE + upsert). 저장은 upsert_work_log RPC가 항목 배열을 전량 교체한다. 삭제는 항목만이 아니라 슬롯 원장 행까지 지운다 |
| 슬롯 다중 기록 | 한 슬롯에 여러 업무를 기록할 수 있고 항목 수 상한은 없다. 구조는 work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks. **시간 축은 둘이다** — **투입 분**(항목이 놓인 슬롯당 30) · **점유 분**(기록 슬롯 수 × 30). v5의 제3축이던 배분 투입 분은 0630에서 폐지됐다. 병행 정도는 동시 진행 밀도(Σ항목 수 ÷ 기록 슬롯 수, 표시 전용)로 따로 낸다. 둘 다 저장하지 않고 조회 시 산출한다 |
| 소유·접근 | 전 23테이블 RLS 활성(FORCE 0) — 기본은 소유자 본인(auth.uid())이며 확장은 명시 정책으로만 허용한다. ① 팀장(리딩 팀)·관리자(전사)는 tasks · leaves · notification_settings · daily_work_schedules 4종을 읽기 확장한다, ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀원 기록의 열람은 memo를 반환하지 않는 security definer 집계 함수(team_overview · member_summary · member_task_entries)만 통하며 호출 시 team_access_logs에 감사 행을 남긴다, ③ 쓰기 예외는 tasks(생성은 리더·admin, 컬럼 가드) · task_issues · task_comments(수정·삭제 정책 없음) · task_attachments · task_links · teams/team_members/categories/app_settings(admin) · profiles(본인 또는 admin)로 한정, ④ 전역 자원은 categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·쓰기 정책 없음 — service role 전용) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기). 모든 판정은 DB 계층(RLS 66정책 + private 헬퍼 5종 + BEFORE 트리거 가드)에서 강제한다. ⑤ **팀원(MEMBER)은 태스크 메타 중 상태만 바꾼다**(0650) — 잠금 컬럼 집합의 정본은 [05_database/04_tasks.md](./05_database/04_tasks.md)다. 태스크는 team_id NOT NULL이라 개인(무팀) 태스크가 존재하지 않는다 |
| 역할 | 하이브리드 — 관리자는 profiles.is_admin 전역 판정(팀 소속 의무 없음), 팀 내 역할은 team_members.role(LEADER ⊃ MEMBER, 팀별 부여). user_role enum에 ADMIN 값이 없다. admin ⊃ leader 포함관계는 private.is_my_member와 앱의 useTeamRole(ROLE_RANK) 두 곳에서 같은 방향으로 구현된다. 계정은 관리자가 초대(inviteUserByEmail)로 발급하고 퇴사자는 비활성화(ban)가 기본이며, 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개다. 미들웨어는 proxy.ts이며 UX 보조 가드다 — 비권한자는 403이 아니라 /dashboard로 되돌린다. **최종 강제는 RLS다** |
| 카테고리 | 전사 공용 단일 세트다 — 소유자가 없고 인증 사용자 전원이 읽으며 admin만 쓴다. 삭제가 없고 **보관(archived_at)** 만 있다 — 보관하면 입력 선택지에서 빠지되 기존 기록의 표시에는 남는다. v5의 productivity_weight는 0630에서 삭제됐다 |
| 근무 window | 자율출근제 — 그날의 daily_work_schedules 우선, 미설정일은 개인 기본값(profiles.work_start~work_end). 전사 정책값(출근 창 08:30~10:30·기준 근무 450분·휴게 60분)은 app_settings 단일 행이며 admin이 바꾼다. 출근 창은 소프트 제약이라 창 밖 입력을 허용하고 구분 표시만 한다. 휴게 시간은 퇴근 시각 자동 계산 전용이며 효율 분모 성분이 아니다 |
| 효율 분모 | 근무 window의 30분 슬롯 − 제외 시간대(notification_settings.exclusions) − 주말(exclude_weekends) − 공휴일(holidays) − 휴가(leaves 종일 전부·반차 반일) − 건너뜀 슬롯, 미래 일자는 제외. 정의처는 private.calc_efficiency_core 하나이며(크론 경로는 세션이 없어 daylog/src/lib/work-slots.ts가 같은 규칙을 복제) 소비처는 참조만 하고 재정의하지 않는다. **주간 히트맵의 기록률은 이 분모와 다르다** — 건너뜀 슬롯을 분모에서 빼지 않는다([07_screen/07_weekly.md](./07_screen/07_weekly.md)) |
| 효율 산식 | **v6** — 3축 가중치 **45(납기 준수율)/30(기록 충실도)/25(이행 난이도 비중)**. 납기 준수율은 마감 **시각**(due_at) 준수 여부를 난이도로 가중하고, 이행 난이도 비중은 완료한 난이도가 "완료 + 마감 도래 미완료" 중 차지하는 몫이다. NULL 성분은 가용 가중치로 재정규화하고 기간 내 기록 슬롯 < 4면 점수를 NULL로 반환한다. 표시는 A/B/C/D 절대평가 등급이며 컷오프(85/70/55)는 app_settings에 둔다. 산식은 3계층이다 — 유일한 정의처는 private.calc_efficiency_core(definer·세션 실행 권한 없음·반환 11컬럼)이고, 공개 표면은 대상 지정 인자가 없는 본인 전용 definer 래퍼(calc_efficiency)와 열람 감사를 남기는 definer 팀 집계뿐이다. v5의 업무 집중 비중·계획 이행률·공수 정확도·공수 소화율 4축과 그 입력이던 categories.productivity_weight·tasks.estimated_minutes는 0630에서 함께 폐지됐다 |
| 태스크 의존 | 선후행 의존은 task_links가 담는다(0680) — enum task_link_type 4값(FS · SS · FF · SF)이며 간트에서 바 끝점 드래그로 만들고 지운다. 자기참조·중복쌍·순환·팀 경계는 CHECK·UNIQUE와 task_links_guard 트리거가 막고, 위반은 서버가 거부한 뒤 화면이 롤백한다 |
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
