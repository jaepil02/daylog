# DayLog 설계 문서 (docs)

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(3단계 RBAC·업무 할당·계획 뷰)을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-25
> **성격**: 구현의 정본(source of truth). 코드보다 본 문서가 앞선다 — 기능을 구현·수정하기 전 해당 문서를 먼저 확인한다.
> **원천**: [../feature-list.md](../feature-list.md)(기능 범위 정본) · [../0724_meet.md](../0724_meet.md)(미팅 요구 13항) · 사용자 확정 의사결정 18건(2026-07-25 15건 + 2026-07-26 3건 — 정본 [01_overview/06_design_decisions.md](./01_overview/06_design_decisions.md)) · reference/(형식·스키마·구현 참조 자산)
> **개정일**: 2026-07-26 — 태스크 생성·삭제를 팀장·관리자로 한정하고 팀원 협업 표면(댓글·첨부·이슈 처리 내용)을 신설한 D-16 반영
> **개정일**: 2026-07-26 — 배분 분 폐기·동시 진행 2축(투입 분·점유 분) 전환, 효율 6축(공수 소화율 신설)과 REQ 242·의사결정 17·ADR 28 반영(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단. 컬럼 가드를 6컬럼으로 넓히고(+ start_date · due_date) 타인 배정 시 team_id를 필수로 하며 에러 72·의사결정 18·ADR 29 반영(D-18)
> **개정일**: 2026-07-26 — 실행 의미론 충돌 2건 해소(D-19 · ADR-30). 효율 래퍼를 definer로 승격해 **security definer 17**, PROMOTED_FROM_ISSUE 기록을 트리거로 일원화, 전사 카테고리 시드 5종(기념일 추가) · 창립기념일 4월 10일 · 메일 상한 5·500 확정

본 문서군은 DayLog를 **설계 → 구현 → 검증 → 배포**까지 끌고 갈 수 있도록 목적별로 나눈 정본이다. 현재는 **구현 착수 전**이며, 본 문서가 스키마·API·화면·보안·테스트의 정본이자 이후 구현의 정합 기준이 된다.

## 현재 상태

- 코드는 아직 없다. 본 문서군은 **설계 정본**이며 진행 상태 보고서가 아니다. 전 문서를 설계 시제로 쓴다.
- 범위는 [../feature-list.md](../feature-list.md)와 [../0724_meet.md](../0724_meet.md) 두 원천으로 한정된다. 범위 밖 항목은 [01_overview/02_goals_scope.md](./01_overview/02_goals_scope.md)의 Out 범위 절에만 등장한다.
- 저장소의 reference/는 더 넓은 범위를 다룬 **다른 프로젝트의 자산**이다 — 문서 형식(reference/docs)·스키마 원문(reference/db_migration)·구현 패턴(reference/daylog)을 참조하되 범위는 가져오지 않는다.

## 문서 지도

| 폴더 | 내용 | 핵심 독자 |
|------|------|-----------|
| [01_overview](./01_overview/README.md) | 제품 요약·목표·범위·페르소나·도메인 지도·우선순위·확정 의사결정 | 전원·평가자 |
| [02_features](./02_features/README.md) | 12개 도메인 기능 명세·권한 매트릭스·정기작업 | 전 개발 |
| [03_requirements](./03_requirements/README.md) | 요구사항 정본(REQ-*)·인수기준(AC-01~11)·추적성 | 전 개발·QA |
| [04_architecture](./04_architecture/README.md) | 시스템 구조·세션·RLS·데이터 흐름·시간·LLM·메일·Realtime/Storage·배포·기술결정(ADR) | 전 개발 |
| [05_database](./05_database/README.md) | 22개 테이블 명세·ERD·제약·RLS·함수·마이그레이션 | 전 개발 |
| [06_api](./06_api/README.md) | 조회 쿼리·변이(브라우저 클라이언트 write·RPC)·Route Handler 청사진(입출력·권한·에러) | 전 개발 |
| [07_screen](./07_screen/README.md) | 22개 화면 명세(UI 요소·기능·연동·추적성)·화면 표준 | 전 개발 |
| [08_tech_stack](./08_tech_stack/README.md) | 기술 스택·선정 사유 | 전 개발 |
| [09_glossary](./09_glossary/README.md) | 도메인 용어·에러코드·enum/상태머신·ID 규약·단위·시간 | 전원(단일 참조점) |
| [10_security](./10_security/README.md) | 인증·RLS·팀 RBAC·시크릿·LLM 보안·메일 보안·위협모델 | 전 개발 |
| [11_testing](./11_testing/README.md) | 테스트 전략·레이어별·E2E·인수기준 매핑·기능 테스트 매트릭스 | 전 개발·QA |

## 읽는 순서 (권장)

1. **맥락 잡기** — 01_overview → 08_tech_stack → 04_architecture
2. **무엇을 만드나** — 02_features → 03_requirements → 07_screen
3. **어떻게 만드나** — 05_database → 06_api → 10_security
4. **어떻게 검증하나** — 11_testing
5. 용어·코드·ID가 막히면 언제든 → 09_glossary

## 고정 기준 (전 문서 공통)

문서 간 수치·식별자가 어긋나지 않도록 다음 기준을 모든 문서가 동일하게 인용한다.

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 12개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한·타임시트(TEAM) |
| 기능 접두사 | 14종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM. 화면 코드 전용 접두사로 ADMIN을 추가로 쓴다(기능 접두사가 아니다) |
| 기능 | 150개 — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 (정본 [02_features/README.md](./02_features/README.md)) |
| 기능 출처 | 5종 — 명세(feature-list.md) · 결정0725(2026-07-25 확정 의사결정 15건) · 미팅0724(0724_meet.md 13항) · 편의(핵심 흐름 보완으로 존치가 승인된 5종) · 결정0726(2026-07-26 확정 의사결정 중 기능을 신설한 D-16 — D-17·D-18은 기능을 신설하지 않는다) |
| 요구사항 | 243개 + AC 11개 — 접두사 17종(기능 14 + 횡단 3: REQ-GLB · REQ-NFR · REQ-TEC). AI 13 · AUTH 20 · BOARD 26 · CMN 11 · DASH 8 · EFF 16 · GLB 20 · LOG 26 · MAIL 10 · NFR 7 · ONB 7 · QUICK 12 · SET 15 · TASK 14 · TEAM 24 · TEC 8 · WEEK 6 (정본 [03_requirements/README.md](./03_requirements/README.md)) |
| 에러 코드 | 72종 · 13도메인 — common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team (전수 정본 [09_glossary/02_error_codes.md](./09_glossary/02_error_codes.md)) |
| 데이터 모델 | 컬럼 173 · RLS 정책 62 · 트리거 함수 12 · **security definer 17** · 마이그레이션 27 (정본 [05_database/README.md](./05_database/README.md)) |
| 함수 구성 | 집계 6(그중 calc_efficiency만 definer · 나머지 5 invoker) · 산출 코어 1(private · 세션 실행 권한 없음) · 팀 집계 definer 4 · private 헬퍼 5 · 앱 RPC 14 (정본 [05_database/09_functions_triggers.md](./05_database/09_functions_triggers.md)) |
| 기술결정 | **ADR 30건** (정본 [04_architecture/09_decision_records.md](./04_architecture/09_decision_records.md)) |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | 10종 |
| Storage 버킷 | 2종 — avatars(공개 읽기) · task-files(비공개 · 서명 URL) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |
| 완료 기준 | 11항목 (AC-01~11 — 정본 [03_requirements/14_acceptance_criteria.md](./03_requirements/14_acceptance_criteria.md)) |

## ID·표기 규약

| 종류 | 형식 | 예 |
|------|------|-----|
| 기능 ID | F-{접두사}-NN | F-LOG-05 |
| 요구사항 ID | REQ-{접두사}-NN | REQ-QUICK-03 |
| 화면 코드 | {도메인}-{의미} | LOG-DAY |
| 에러 코드 | {domain}.{snake_case} + HTTP 상태 | ai.daily_limit_exceeded |
| 기술결정 | ADR-NN | ADR-02 |
| 인수 기준 | AC-NN | AC-03 |
| 테이블·컬럼 | snake_case | work_logs |
| 마이그레이션 | NNNN_{name}.sql | 0030_work_logs.sql |

새 ID는 각 정본 문서에서만 채번한다. 접두사별 01부터 연속 채번하며 결번을 만들지 않는다. 횡단 요구사항 접두사는 REQ-GLB(전역 규칙) · REQ-NFR(비기능) · REQ-TEC(기술·운영) 3종이다.

## 전역 불변식

| 항목 | 규칙 |
|------|------|
| 시각 | timestamptz — UTC 저장, 표시·경계 판정은 사용자 시간대(profiles.timezone). 시간대 변경 시 기존 기록의 절대 시각은 불변이다. 기록별 시간대를 따로 저장하지 않는다 |
| 슬롯 | 30분 단위 — logged_at은 UTC 30분 그리드(분 ∈ {0, 30}·초 0, date_bin CHECK). 동일 (user_id, logged_at) 중복 불가(UNIQUE + upsert) |
| 슬롯 다중 기록 | 한 슬롯에 여러 업무를 기록할 수 있다. 구조는 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks** 이며 슬롯 원장은 여전히 1행이다. 항목이 여럿인 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이라 30분을 쪼개 나누지 않는다 — 시간은 **투입 분**(항목이 놓인 슬롯당 30 · 업무별 소요)과 **점유 분**(기록 슬롯 수 × 30 · 사용자가 소비한 시간) 두 축이며, 병행 정도는 **동시 진행 밀도**(Σ항목 수 ÷ 기록 슬롯 수)로 따로 낸다. 카테고리별 시간·태스크 실투입 시간·타임시트 스냅샷·AI 요약 입력 **투입 분 소비처 넷**이 투입 분을 쓰고, 타임시트 정산 근거·메일 리포트 총 기록 시간·기록률·공수 소화율 분모는 점유 분을 쓴다. 셋 다 저장하지 않고 조회 시 산출한다 |
| 소유·접근 | 전 테이블 RLS 활성 — 기본은 소유자 본인(auth.uid())의 데이터 접근이며 확장은 명시 정책으로만 허용한다. ① 팀장·관리자는 리딩 팀 구성원의 **tasks · leaves · notification_settings · daily_work_schedules 4종**을 읽기 확장한다, ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀원 기록의 열람은 memo를 반환하지 않는 security definer 집계 함수만 통하며 호출 시 team_access_logs에 감사 행을 남긴다, ③ 쓰기는 원칙적으로 본인만이며 예외는 tasks(**생성·삭제·할당·수정 모두 팀장·관리자** — 팀원에게는 생성·삭제 경로가 없다)·task_issues(보고자 또는 팀장·관리자의 해결 처리·처리 내용 기록)·task_comments(대상 태스크 가시성 상속 + 작성자 본인 — 수정·삭제 정책 없음)·task_attachments(등록은 팀장·관리자, 삭제는 업로더 또는 팀장·관리자)·team_members/teams/categories/app_settings/timesheets(관리자)·profiles(본인 또는 관리자 — is_admin 컬럼은 관리자만)로 한정, ④ 공유·전역 자원은 별도 등재 — categories(전원 읽기·관리자 쓰기)·holidays(전원 읽기·쓰기 정책 없음)·app_settings(전원 읽기·관리자 쓰기)·profiles(본인·같은 팀·관리자 읽기). 모든 판정은 애플리케이션 코드가 아닌 DB 계층(RLS + private security definer 헬퍼 5종 + BEFORE UPDATE 컬럼 가드)에서 강제한다. ⑤ **효율 성분의 입력 컬럼은 담당자가 쓰지 못한다** — tasks의 **difficulty · estimated_minutes · user_id · team_id · start_date · due_date 6컬럼**을 팀 태스크에서 팀장·관리자로 잠그고, **타인에게 배정하는 태스크는 team_id를 필수**로 해 개인 태스크가 본인 담당으로만 생기게 한다(D-18). productivity_weight를 관리자 전용으로 둔 것과 같은 축이다 |
| 역할 | **하이브리드 — 관리자는 profiles.is_admin 전역 판정(팀 소속 의무 없음), 팀 내 역할은 team_members.role(LEADER ⊃ MEMBER, 팀별 부여)**. 계층은 ADMIN ⊃ LEADER ⊃ MEMBER이며 관리자의 열람 범위는 전사다. user_role enum에 ADMIN 값을 두지 않는다. 계정은 관리자가 초대(inviteUserByEmail)로 발급하고 퇴사자는 비활성화(ban)가 기본이며, 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개다 |
| 카테고리 | 전사 공용 단일 세트다 — 소유자가 없고 인증 사용자 전원이 읽으며 관리자만 쓴다. productivity_weight(0~1)가 업무 집중 비중 산출의 입력이다 |
| 근무 window | 자율출근제 — 그날의 daily_work_schedules 우선, 미설정일은 개인 기본값(profiles.work_start~work_end). 전사 정책값(출근 창·기준 근무·휴게)은 app_settings 단일 행이며 관리자가 바꾼다. 출근 창은 소프트 제약이라 창 밖 입력을 허용하고 구분 표시만 한다. 휴게 시간은 퇴근 시각 자동 계산 전용이며 효율 분모 성분이 아니다 |
| 효율 분모 | 근무 window의 30분 슬롯 − 제외 시간대(notification_settings.exclusions) − 주말(exclude_weekends) − 공휴일(holidays) − 휴가(leaves 종일 0·반차 반일). 이 분모가 기록 의무 범위·효율·대시보드 기록률·주간 히트맵·미기록 리마인더 대상·메일 리포트 기록률 · 빠른 기록 질의 대상 판정의 **단일 정본**이며 소비처는 참조만 하고 재정의하지 않는다 |
| 효율 산식 | 성과 중심 6축 — 기록 충실도 15 · 업무 집중 비중 15 · 계획 이행률 22 · 납기 준수율 18 · 공수 정확도 18 · 공수 소화율 12. NULL 성분은 가용 가중치로 재정규화하고 기간 내 기록 슬롯 < 4면 점수를 NULL로 반환한다. 표시는 A/B/C/D 절대평가 등급이며 컷오프는 app_settings에 둔다. 산식은 PostgreSQL 함수 **3계층**이다 — 유일한 정의처는 private 스키마의 security definer 산출 코어이며 세션 실행 권한을 회수하고, 공개 표면은 **대상 지정 인자가 없는 본인 전용 definer 래퍼**와 열람 감사를 남기는 definer 팀 집계 2종뿐이다. 업무 기록에 팀 읽기 확장이 없어 invoker 함수로 타인을 지정하면 거부가 아니라 **성분 0**이 반환되므로, 인자를 두지 않아 잘못된 호출을 시그니처 수준에서 막는다 |
| LLM | 서버 경유만(Route Handler, Node 런타임). Zod 구조화 출력(generateObject). 1일 상한 서버 강제. 모델명은 env로 분리하고 코드에 하드코딩하지 않는다 |
| 집계 | DB에서 수행한다. 클라이언트 집계를 두지 않는다 |
| 조회 | 주간 등 기간 조회는 단일 범위 쿼리(N+1 금지). 대량 목록은 페이지네이션한다 |
| 휴일·휴가 | 공휴일·회사 휴일은 전역 holidays(배치 크론 수집·service role 기록), 휴가는 사용자 입력 leaves(일 단위 행). 승인 절차가 없는 통보 방식이다 |
| 메일 | 수신자 = 사용자 본인 고정. Node.js 런타임 고정. 발송 await(유실 방지). 발송량 상한을 둔다 |
| 기간·소요 | 기간값은 저장값·파생값을 통틀어 integer 분(minute)이며 **numeric 예외를 두지 않는다** — 파생 시간값인 **투입 분·점유 분도 30의 배수라 정수 분**이다. numeric인 것은 비율·계수(동시 진행 밀도 · 효율 성분 · 생산성 가중치 · 효율 점수)뿐이며 이들은 기간값이 아니다. 두 시간 축은 어디에도 저장하지 않고 조회 시 산출한다 |

상세 정의는 [09_glossary](./09_glossary/README.md)에 둔다.

## 문서 작성 규약

본 docs/에 문서를 추가·수정할 때 다음을 지킨다. 세부 작업 규약은 [CLAUDE.md](./CLAUDE.md)를 참조한다.

- 폴더 인덱스 파일명은 **README.md**로 한다. 세부 파일은 NN_snake_case.md 번호 접두.
- 코드·식별자·경로·테이블/컬럼명은 평문 또는 굵게로 표기한다 — **인라인 백틱은 사용하지 않는다**(여러 줄 코드·SQL·다이어그램의 펜스 코드 블록은 허용).
- 각 문서는 **필요한 정보만 간결·구조적으로** 담는다 — 중복·과설명 배제, 표·목록 우선.
- 문서 간 링크는 상대경로만 쓰며 기본은 docs/ 내부다. 저장소 루트의 원천 문서(feature-list.md · 0724_meet.md)와 reference/ 참조 자산은 근거 인용 목적으로 예외 허용한다. 외부 URL은 [03_requirements/16_official_references.md](./03_requirements/16_official_references.md)에만 두고 레이블 붙인 링크로 적는다.
- 도메인 순서·카운트·ID 표기는 위 고정 기준을 따른다.
