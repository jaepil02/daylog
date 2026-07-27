# REQ-GLB — 전역 규칙·불변식

> **대상**: DayLog 전 도메인에 적용되는 공통 규칙 — enum·RLS 소유자 격리·시간·슬롯 다중 기록·팀 열람 경계·LLM·집계·에러 규약
> **작성일**: 2026-07-25
> **원천**: [../README.md](../README.md) 전역 불변식 · [../../feature-list.md](../../feature-list.md) 공통 요건 · [../../0724_meet.md](../../0724_meet.md) 요구 1 · 설계 문서군 작업 계약(확정 의사결정 15건 · 금지 6항)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다(REQ-GLB-05). 슬롯 원장 구조·중복 방지 제약은 그대로다

전 도메인 요구사항은 본 문서의 불변식을 전제로 한다. DayLog는 사내 업무관리 도구이지만 **기본은 소유자 본인(auth.uid())의 데이터 접근**이며 확장 범위는 명시 정책으로만 연다. 팀장·관리자는 리딩 팀(관리자는 전사) 구성원의 tasks · leaves · notification_settings · daily_work_schedules 4종만 읽기 확장하고, 업무 기록(work_logs · work_log_entries)은 **확장하지 않는다** — 팀원 기록은 메모를 반환하지 않는 security definer 집계 함수를 통해서만 본다. 모든 판정은 애플리케이션 코드가 아니라 PostgreSQL RLS + private security definer 헬퍼 + BEFORE UPDATE 컬럼 가드에서 강제한다. enum 정본은 [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md), 에러 코드 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## enum 10종 (요약 인용)

정본은 [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)이며 본 문서는 전역 참조용으로만 인용한다. user_role에 ADMIN 값을 두지 않는 것이 이 프로젝트의 특징이다 — 관리자 판정의 단일 정본은 profiles.is_admin이다(REQ-GLB-08).

| enum 명 | 값 | 사용 |
|---------|----|------|
| user_role | LEADER · MEMBER | team_members.role — 팀별 부여. ADMIN 값을 두지 않는다 |
| task_status | BACKLOG · TODO · IN_PROGRESS · DONE | tasks.status — 대기·예정·진행·완료 |
| task_priority | LOW · MEDIUM · HIGH | tasks.priority |
| issue_status | OPEN · RESOLVED | task_issues.status |
| task_activity_kind | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE | task_activities.kind — append-only 이력 종류 |
| leave_type | FULL · HALF_AM · HALF_PM | leaves.leave_type — 종일·오전 반차·오후 반차 |
| mail_kind | DAILY_REPORT · ON_DEMAND · REMINDER | mail_logs.kind — 정기·요청형·미기록 리마인더 |
| holiday_source | API · COMPANY · MANUAL | holidays.source — 배치 수집·회사 지정·수동 보정 |
| access_scope | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE | team_access_logs.scope — 열람 감사 범위 |
| efficiency_grade | A · B · C · D | 효율 절대평가 등급 |

---

## 접근 권한 표기

전 도메인 요구사항 표의 접근 권한 열은 다음 값만 사용한다.

| 표기 | 의미 |
|------|------|
| 비인증 | 세션 없이 접근 가능한 공개 경로. /login · /invite · /forgot-password · /reset-password 4개뿐이다 |
| 본인 | auth.uid() = 자원 소유자. RLS로 DB 계층 강제 |
| 팀장 | 리딩 팀(led_team_ids())의 자원 접근 — 팀원 태스크·휴가·알림 설정·일별 근무시간 읽기 확장, 할당·난이도/제한 시간 지정, 이슈 해결. security definer 헬퍼로 판정 |
| 관리자 | 팀장의 상위집합이며 범위가 전사다 — 계정 발급·비활성화·인수인계·역할 변경·팀 관리·카테고리·회사 정책·타임시트 확정. is_admin()로 판정하며 판정 소스는 profiles.is_admin이다 |
| 팀 | 같은 팀 소속(my_team_ids())의 공유 자원 조회 — profiles 표시명·team_members |
| 전원 | authenticated 전원 열람 — categories · holidays · app_settings |
| 서버 | 서버 전용 컨텍스트 — LLM·메일·관리 경로는 Route Handler(Node.js 런타임), 원자·복합 연산은 RPC. 단순 변이는 RLS가 걸린 브라우저 클라이언트 write로 처리한다(Server Actions 미채택) |
| 시스템 | Vercel 크론이 CRON_SECRET 검증 후 service role로 수행하거나 DB 트리거·security definer가 자동 처리한다 |

---

## 전역 요구사항 (REQ-GLB)

| 요구사항ID | 요구사항명 | 설명 | 접근 권한 | 우선순위 |
|-----------|-----------|------|----------|----------|
| REQ-GLB-01 | enum·제약 정의 | 위 enum 10종을 PostgreSQL enum 타입 또는 CHECK 제약으로 정의하고 전 도메인이 동일 값을 공유한다. user_role에는 ADMIN 값을 만들지 않는다 — 관리자 판정은 profiles.is_admin 단일 정본이므로 역할 enum에 값을 두면 판정 소스가 둘이 된다(REQ-GLB-08). enum 종수·값 집합의 최종 정본은 [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)이며 스키마 확정 시 동일 값으로 동반 갱신한다. | 시스템 | P0 |
| REQ-GLB-02 | RLS 소유자 격리·확장 예외 | 22개 테이블 전체에 RLS를 활성화하고 기본을 user_id = auth.uid()(1:1 확장 테이블은 PK가 곧 user_id) 소유자 정책으로 SELECT·INSERT·UPDATE·DELETE 전부에 건다. 확장은 명시 정책으로만 허용한다 — ① 팀장은 리딩 팀 구성원의, 관리자는 전사의 tasks · leaves · notification_settings · daily_work_schedules **4종**을 읽기 확장한다, ② **work_logs · work_log_entries는 읽기 확장 대상이 아니다**(REQ-GLB-07), ③ 쓰기는 원칙적으로 본인이며 예외는 tasks(**INSERT·DELETE·할당·수정 전부 팀장·관리자** — 팀원에게는 생성·삭제 정책 분기가 없다)·task_issues(보고자 또는 팀장·관리자의 해결 처리·처리 내용 기록)·task_comments(대상 태스크 가시성 상속 + 작성자 본인 · UPDATE·DELETE 정책 없음)·task_attachments(등록은 팀장·관리자, 삭제는 업로더 또는 팀장·관리자)·teams·team_members·categories·app_settings·timesheets(관리자)·profiles(본인 또는 관리자 — is_admin 컬럼은 관리자만)로 한정한다, ④ 공유·전역 자원은 별도 정책 — categories(전원 SELECT·관리자 쓰기)·holidays(전원 SELECT·쓰기 정책 없음)·app_settings(전원 SELECT·관리자 쓰기)·profiles(본인·같은 팀·관리자 SELECT). 비소유 자원은 0행 반환으로 존재조차 노출하지 않고 API 응답은 common.not_found(404)로 통일한다. | 본인 / 팀장 | P0 |
| REQ-GLB-03 | 시각 UTC 저장·불변 | 모든 시각은 timestamptz로 UTC 저장하고 표시·경계 판정만 profiles.timezone(IANA 문자열) 기준으로 환산한다. 사용자가 시간대를 변경해도 기존 기록의 절대 시각(work_logs.logged_at)은 불변이며 표시 시각만 재환산된다. 기록별 시간대를 따로 저장하지 않는다 — 같은 날의 슬롯이 서로 다른 시간대를 갖게 되면 정렬 기준이 모호해진다. 벽시계 문자열이나 사용자 로컬 오프셋 저장은 시간대 변경 시 과거 기록을 전부 밀리게 하므로 금지한다. | 시스템 | P0 |
| REQ-GLB-04 | 30분 슬롯 불변식 | work_logs.logged_at은 UTC 30분 그리드(분 ∈ {0, 30} · 초 = 0)만 허용하며 date_bin 기준 CHECK 제약으로 강제한다. 동일 (user_id, logged_at)은 UNIQUE 제약으로 중복 불가하고 저장은 ON CONFLICT (user_id, logged_at) upsert로 수행한다. 애플리케이션 레벨의 "존재 확인 후 INSERT"는 동시 요청 경합을 막지 못하므로 DB 유니크 제약이 최종 방어다. 위반은 log.invalid_slot(422). | 본인 | P0 |
| REQ-GLB-05 | 슬롯 다중 기록 구조 | 한 슬롯에 업무를 여러 개 기록하되 구조는 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks**로 고정한다. 1:N 관계 2개로 분해하며 N:M 조인 테이블 의미론을 쓰지 않는다. 카테고리·메모·태스크 연결은 work_logs가 아니라 전부 work_log_entries가 갖는다. 슬롯 원장이 1행을 유지하므로 REQ-GLB-04의 중복 방지 제약과 기록률·카테고리 분포·효율 분모가 DISTINCT 없이 그대로 성립한다. 슬롯당 항목 수에는 상한을 두지 않으며(효율 산식 v5 — 배분 규약이 산식 팽창을 막는다), skipped = true인 슬롯은 항목을 가질 수 없다. 같은 슬롯에 같은 태스크를 두 번 연결하는 것은 부분 UNIQUE (work_log_id, task_id) WHERE task_id IS NOT NULL이 차단한다. | 본인 | P0 |
| REQ-GLB-06 | 동시 진행 시간 축 규약 | 한 슬롯에 항목을 여럿 두는 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이며 30분을 쪼개 나누지 않는다. 시간은 두 축이다 — **투입 분**(항목이 놓인 슬롯당 30 · 업무별 소요)과 **점유 분**(기록 슬롯 수 × 30 · 사용자가 소비한 시간)이고, 병행 정도는 **동시 진행 밀도**(Σ항목 수 ÷ 기록 슬롯 수)로 따로 낸다. 셋 다 저장하지 않는 파생값이며 두 시간 축은 정수 분이다. 카테고리별 시간·태스크 실투입 시간·타임시트 스냅샷·AI 요약 입력 **넷**이 투입 분을 쓰고, 정산·총 기록 시간·기록률·공수 소화율 분모는 점유 분을 쓴다. **투입 분 합을 근로 시간으로 읽는 표면을 만들지 않는다** — 동시 진행이면 투입 분 합이 점유 분을 넘는 것이 정상이며, 두 값을 함께 보이는 화면은 무엇이 점유이고 무엇이 투입인지 라벨로 구분한다. 항목별로 다른 시간을 직접 입력받는 경로는 두지 않는다. | 본인 | P0 |
| REQ-GLB-07 | 팀 열람 definer 집계 전용 | 팀장·관리자는 팀원 업무 기록의 **메모 원문을 열람하지 않는다**. work_logs·work_log_entries에는 팀 읽기 확장 정책을 만들지 않고, 팀원 기록의 열람은 **반환 타입에 memo를 포함하지 않는 security definer 함수로만** 제공한다 — 집계는 team_overview · member_summary, 태스크 하나의 슬롯 단위 내역은 member_task_entries다. 본인 전용 calc_efficiency는 대상 지정 인자가 없어 타인 조회 경로가 아니며, 산출 코어(calc_efficiency_core)는 세션 실행 권한을 회수해 직접 호출할 수 없다. 팀 집계 함수(team_overview · member_summary · member_task_entries · my_access_history)는 security definer이며, 앞 셋은 호출 시 team_access_logs에 열람자·대상자·범위·시각을 남긴다. 화면·API는 팀 맥락에서 work_log_entries를 직접 select하는 경로를 만들지 않는다 — 행을 열면 memo 컬럼이 따라 열리므로 타입·구조 수준에서 유출 경로를 없앤다. | 팀장 / 관리자 | P0 |
| REQ-GLB-08 | 하이브리드 admin 전역 판정 | 관리자 여부의 단일 정본은 profiles.is_admin이며 판정 범위는 전역이다. LEADER·MEMBER는 team_members.role에 팀별로 두어 한 사용자가 A팀 팀장이자 B팀 팀원일 수 있게 하고, 계층 관리자 ⊃ 팀장 ⊃ 팀원은 private.is_my_member() 헬퍼가 관리자에게 전역 true를 반환하는 방식으로 한 곳에서 구현한다. 관리자는 팀 소속 의무가 없다. is_admin 컬럼은 본인 UPDATE로 올릴 수 없도록 컬럼 가드가 막고, 마지막 관리자의 강등·비활성화는 별도 가드가 거부한다 — 관리자가 0명이 되면 관리 경로가 영구 잠긴다. | 본인 / 관리자 | P0 |
| REQ-GLB-09 | LLM 서버 경유·키 비노출 | LLM 호출은 Route Handler(Node.js 런타임)에서만 수행하고 API 키를 클라이언트 번들에 포함하지 않는다(금지 1항). 키는 서버 전용 환경변수로만 접근한다. 위반 여부는 빌드 산출물 검증(REQ-TEC-05)에서 차단한다. | 서버 | P0 |
| REQ-GLB-10 | service role 키 비노출 | Supabase service role 키는 클라이언트 번들에 포함하지 않으며(금지 2항) 서버 전용 파이프라인(계정 발급·비활성화·인수인계·크론·메일)에서만 사용한다. 클라이언트는 anon 키 + RLS로만 접근한다. service role 경로는 서버에서 관리자 여부를 재확인한다. | 서버 | P0 |
| REQ-GLB-11 | RLS 선활성 개발 | 개발 착수 시점부터 전 테이블 RLS를 활성화한 상태로 진행한다(금지 3항). 사후 활성화는 대규모 수정을 유발하므로 테이블 생성 마이그레이션에 정책을 함께 포함한다. RLS가 꺼진 상태로 동작하는 개발 단계를 두지 않는다. | 시스템 | P0 |
| REQ-GLB-12 | 구조화 출력 강제 | LLM 응답은 Vercel AI SDK의 generateObject + Zod 스키마로 강제하며 응답 문자열을 JSON.parse로 파싱하지 않는다(금지 4항). 스키마 검증 실패는 ai.generation_failed(502)로 처리한다. | 서버 | P0 |
| REQ-GLB-13 | 모델명 env 분리 | LLM 모델명·프로바이더를 코드에 하드코딩하지 않고 환경변수로 분리한다(금지 5항). 환경변수 변경만으로 프로바이더를 교체할 수 있어야 하며, 생성 결과에는 실제 사용 모델명을 ai_summaries.model에 기록한다. | 서버 | P0 |
| REQ-GLB-14 | LLM 상한 서버 강제 | 상한 없이 LLM API를 노출하지 않는다(금지 6항). 1일 호출 상한은 ai_usage_logs를 근거로 호출 전 원자 선점(claim_ai_usage)으로 검사하며 클라이언트 버튼 비활성화만으로는 불충분하다. 초과는 ai.daily_limit_exceeded(429). | 서버 | P0 |
| REQ-GLB-15 | 집계 DB 수행 | 카테고리·태스크·효율·팀 집계는 DB에서 수행하고 클라이언트 집계를 두지 않는다. 효율 산식의 유일한 정의처는 private.calc_efficiency_core(**definer** · 세션 실행 권한 회수)이며, 공개 표면은 본인 전용 definer 래퍼와 초입 검증·감사를 진 definer 팀 집계뿐이다 — 코어를 definer로 두고도 접근 제어가 유지되는 근거는 반환 한정이 아니라 **호출 경로 한정**이다. 당일 단일 조회 범위의 화면 파생 표시(로드된 결과에서 비율·빈 슬롯 목록 산출)는 집계 재구현이 아니므로 허용한다. | 서버 | P0 |
| REQ-GLB-16 | 단일 범위 조회 | 주간 등 기간 조회는 일자별 반복 조회(N+1)를 금지하고 (user_id, logged_at) 인덱스를 사용한 단일 범위 쿼리 또는 기간 인자 함수 1회 호출로 수행한다. 팀 인원 단위 반복 호출도 같은 금지 대상이며 다인 조회는 일괄 산출 함수를 쓴다. 대량 목록은 공통 페이지네이션 규약으로 범위 조회한다. | 본인 | P0 |
| REQ-GLB-17 | 에러·응답 규약 | 에러는 {domain}.{snake_case} 코드 + 적정 HTTP 상태(400 검증 · 401 미인증 · 403 권한 · 404 부재 · 409 충돌 · 413 용량 · 415 형식 · 422 검증불가 · 429 상한 · 500 서버 · 502 외부 장애)로 반환한다. 사용자 열거 방지를 지켜 로그인 실패·비밀번호 재설정 요청은 계정 존재 여부를 구분하지 않는다. 클라이언트 검증은 UX 보조이며 서버 검증이 최종 판단이다. 에러 도메인은 common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team **13종**이며 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다. | 시스템 | P0 |
| REQ-GLB-18 | 단위 규약 | **저장하는** 기간·소요는 integer 분(minute) 단위 정수다(tasks.estimated_minutes · app_settings.base_work_minutes · break_minutes 등). 색상은 #RRGGBB hex, 시간대는 IANA 문자열, 근무 시작·종료는 time 타입, 휴가·공휴일은 date 타입으로 저장하며 생산성 가중치는 numeric(3,2) 0~1, 등급 컷오프는 numeric 백분위 값이다. **기간값에 numeric 예외를 두지 않는다**: 파생 시간값인 투입 분·점유 분도 30의 배수라 정수 분이다(REQ-GLB-06 · REQ-LOG-09). numeric인 것은 비율·계수뿐이며 — 동시 진행 밀도 · 효율 성분 · 생산성 가중치 · 효율 점수 — 이들은 기간값이 아니다. | 시스템 | P0 |
| REQ-GLB-19 | 판정 강제 위치 | 역할·멤버십 판정은 private 스키마 security definer 헬퍼 5종(led_team_ids · my_team_ids · is_admin · is_my_member · shares_team)으로만 수행해 team_members 직접 서브쿼리로 인한 정책 무한 재귀를 피한다. 헬퍼는 stable · search_path 고정으로 정의하고 authenticated 롤에만 execute를 grant한다(anon 배제). RLS로 표현할 수 없는 컬럼 수준 권한은 BEFORE UPDATE 트리거로 강제한다 — profiles.is_admin, tasks.difficulty·estimated_minutes·user_id·team_id·start_date·due_date·parent_id, task_issues.content, timesheets의 superseded_at 외 전 컬럼, work_log_entries의 슬롯 항목 수·skipped 슬롯 가드가 대상이다. | 본인 / 팀장 | P0 |
| REQ-GLB-20 | 형상·시크릿 기준 | 스키마 변경은 supabase/migrations/ 아래 NNNN_{name}.sql 마이그레이션으로 형상 관리하고 RLS 정책을 테이블 생성 마이그레이션에 함께 담는다. 빌드 산출물에 어떤 키도 포함하지 않는다. 상세 요구사항은 [13_nonfunctional.md](./13_nonfunctional.md)의 REQ-TEC로 전개한다. | 서버 | P0 |

---

## 관련 테이블

| 테이블 | 역할 |
|--------|------|
| work_logs | 30분 슬롯 불변식·UTC 저장·upsert의 핵심 대상. 팀 읽기 확장 대상이 아니다 |
| work_log_entries | 슬롯 다중 기록의 항목 원장·투입 분 산출 단위. 팀 읽기 확장 대상이 아니다 |
| profiles | 소유자 프로필·시간대·개인 기본 근무시간. is_admin이 관리자 판정 단일 정본 |
| team_members | 팀별 역할((team_id, user_id) 복합 PK) — security definer 헬퍼 판정 근거 |
| team_access_logs | 팀 집계 함수 호출의 열람 감사 원장(append-only) |
| ai_usage_logs | LLM 1일 상한 서버 검사 근거 |
| app_settings | 슬롯 항목 상한·근무 정책·등급 컷오프 단일 행 |
| (전 22테이블) | RLS 공통 적용 — 소유자 격리 기본, 팀 읽기 확장 4종·관리자 쓰기·공유 자원(categories·holidays·app_settings·profiles)은 명시 정책 |

## 관련 화면 코드

| 화면 코드 | 화면명 |
|----------|-------|
| (전 화면 공통) | 전역 불변식은 화면 22본 전체에 적용된다 |

## 에러 코드

| 에러 코드 | HTTP | 발생 조건 |
|-----------|:--:|----------|
| common.validation_failed | 400 | 입력 스키마(Zod) 검증 실패 — 필드 상세 포함 |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행 — 존재 노출 방지) |
| common.internal_error | 500 | 분류되지 않은 서버 오류 |

---

## 관련 문서

- [../02_features/README.md](../02_features/README.md) — 기능 150개 채번 정본
- [../04_architecture/README.md](../04_architecture/README.md) — 시스템 구조·세션·RLS·시간 처리
- [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) — RLS 정책 전수
- [../10_security/README.md](../10_security/README.md) — 인증·RLS·LLM·메일 보안
- [13_nonfunctional.md](./13_nonfunctional.md) — 비기능·기술 운영 요구사항
