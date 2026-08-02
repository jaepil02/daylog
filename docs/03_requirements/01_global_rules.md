# REQ-GLB — 전역 규칙·불변식

> **대상**: DayLog 전 도메인에 적용되는 공통 규칙 — enum·RLS 소유 격리·시간 2축·슬롯 규약·팀 열람 경계·LLM·집계·에러 규약
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 효율 v6 3축(45/30/25) 전환으로 시간 축을 셋에서 **둘**로 축소하고 폐지 개념(productivity_weight · estimated_minutes · 배분 투입 분 · 전역 스누즈)을 제거. task_links 신설·컬럼 가드 9컬럼(0650)·입력 단위 이원화 반영. 수치를 라이브 실측으로 갱신
> **원천**: db_migration/0200_rls_helpers.sql · 0210_rls_policies.sql · 0300_trigger_functions.sql · 0630_efficiency_v6_three_axes.sql · 0640_drop_unused_objects.sql · 0650_member_status_only_guard.sql · 0680_task_links.sql · daylog/src/lib/data/session.ts · daylog/src/lib/time.ts · 라이브 Supabase 실측(2026-08-01) · [../README.md](../README.md) 전역 불변식

전 도메인 요구사항은 본 문서의 불변식을 전제로 한다. DayLog는 사내 업무관리 도구이지만 **기본은 소유자 본인(auth.uid())의 데이터 접근**이며 확장 범위는 명시 정책으로만 연다. 팀장·관리자는 리딩 팀(관리자는 전사) 구성원의 tasks · leaves · notification_settings · daily_work_schedules · task_issues 5종만 읽기 확장하고, 업무 기록(work_logs · work_log_entries)은 **확장하지 않는다** — 팀원 기록은 메모를 반환하지 않는 security definer 집계 함수를 통해서만 본다. 모든 판정은 애플리케이션 코드가 아니라 PostgreSQL RLS 정책 66개(+ storage.objects 3개) + private security definer 헬퍼 5종 + BEFORE 트리거 가드 9종에서 강제한다. enum 정본은 [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md), 에러 코드 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## enum 11종 (요약 인용)

정본은 [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)이며 본 문서는 전역 참조용으로만 인용한다. user_role에 ADMIN 값을 두지 않는 것이 이 프로젝트의 특징이다 — 관리자 판정의 단일 정본은 profiles.is_admin이다(REQ-GLB-08).

| enum 명 | 값 | 사용 |
|---------|----|------|
| user_role | LEADER · MEMBER | team_members.role — 팀별 부여. ADMIN 값을 두지 않는다 |
| task_status | BACKLOG · TODO · IN_PROGRESS · DONE | tasks.status — 대기·예정·진행·완료 |
| task_priority | LOW · MEDIUM · HIGH | tasks.priority |
| issue_status | OPEN · RESOLVED | task_issues.status |
| task_activity_kind | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE | task_activities.kind — append-only 이력 종류. ESTIMATE_CHANGED는 근거 컬럼 삭제로 **발화 경로가 없는 죽은 라벨**이며 라벨 수에는 포함한다 |
| task_link_type | FS · SS · FF · SF | task_links.link_type — 간트 선후행 의존관계(종료-시작·시작-시작·종료-종료·시작-종료) |
| leave_type | FULL · HALF_AM · HALF_PM | leaves.leave_type — 종일·오전 반차·오후 반차 |
| mail_kind | DAILY_REPORT · ON_DEMAND · REMINDER | mail_logs.kind — 정기·요청형·미기록 리마인더 |
| holiday_source | API · COMPANY · MANUAL | holidays.source — 배치 수집·회사 지정·수동 보정 |
| access_scope | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE | team_access_logs.scope — 열람 감사 범위 |
| efficiency_grade | A · B · C · D | 효율 절대평가 등급 |

notifications.kind는 enum이 아니라 text + CHECK(kind = upper(kind))이며 값 집합 17종의 정본은 [18_notifications.md](./18_notifications.md)다. ai_usage_logs.kind도 같은 이유로 text다.

---

## 접근 권한 표기

전 도메인 요구사항 표의 접근 권한 열은 다음 값만 사용한다.

| 표기 | 의미 |
|------|------|
| 비인증 | 세션 없이 접근 가능한 공개 경로. /login · /invite · /forgot-password · /reset-password 4개뿐이다 |
| 본인 | auth.uid() = 자원 소유자. RLS로 DB 계층 강제 |
| 팀장 | 리딩 팀(private.led_team_ids())의 자원 접근 — 팀원 태스크·휴가·알림 설정·일별 근무시간·이슈 읽기 확장, 태스크 생성·할당·난이도/기간 지정, 선후행 링크 편집, 이슈 해결. private.is_my_member()로 판정 |
| 관리자 | 팀장의 상위집합이며 범위가 전사다 — 계정 발급·비활성화·인수인계·역할 변경·팀 관리·카테고리·회사 정책·타임시트 조회. private.is_admin()로 판정하며 판정 소스는 profiles.is_admin이다 |
| 팀 | 같은 팀 소속(private.my_team_ids())의 공유 자원 조회 — profiles 표시명·team_members·teams |
| 전원 | authenticated 전원 열람 — categories · holidays · app_settings |
| 서버 | 서버 전용 컨텍스트 — LLM·메일·관리 경로는 Route Handler 16본(Node.js 런타임), 원자·복합 연산은 RPC 29종. 단순 변이는 RLS가 걸린 브라우저 클라이언트 write로 처리한다(Server Actions 미채택) |
| 시스템 | Vercel 크론 3종이 CRON_SECRET 검증 후 service role로 수행하거나 DB 트리거 39개·security definer 29종이 자동 처리한다 |

---

## 전역 요구사항 (REQ-GLB)

| 요구사항ID | 요구사항명 | 설명 | 접근 권한 | 우선순위 |
|-----------|-----------|------|----------|----------|
| REQ-GLB-01 | enum·CHECK 값 집합 고정 | 위 enum 11종(라벨 42)을 PostgreSQL enum 타입으로 정의하고 전 도메인이 동일 값을 공유한다. user_role에는 ADMIN 값을 만들지 않는다 — 관리자 판정은 profiles.is_admin 단일 정본이므로 역할 enum에 값을 두면 판정 소스가 둘이 된다(REQ-GLB-08). 값 집합이 아직 굳지 않은 축(notifications.kind · ai_usage_logs.kind)은 enum이 아니라 text로 두고 notifications.kind만 CHECK(kind = upper(kind))로 표기 규약을 강제한다. | 시스템 | P0 |
| REQ-GLB-02 | RLS 소유 격리·확장 예외 | 23개 테이블 전체에 RLS를 ENABLE하고(FORCE는 쓰지 않는다) 기본을 user_id = auth.uid() 소유자 정책으로 건다. 전 정책의 대상 롤은 authenticated 단일이며 조건식은 (select auth.uid()) 관용구로 initPlan 캐싱이 걸리게 쓴다. 확장은 명시 정책으로만 허용한다 — ① 팀장은 리딩 팀 구성원의, 관리자는 전사의 tasks · leaves · notification_settings · daily_work_schedules · task_issues **5종**을 읽기 확장한다(SELECT 정책이 private.is_my_member를 직접 부르는 테이블의 전수다. profiles는 축이 달라 private.shares_team을 쓰고, task_activities · task_comments · task_attachments · task_links는 자체 확장 없이 tasks의 가시성을 상속한다), ② **work_logs · work_log_entries는 읽기 확장 대상이 아니다**(REQ-GLB-07), ③ 쓰기 예외는 tasks(생성은 팀장·관리자, **9컬럼 가드**) · task_links(팀장·관리자) · task_issues · task_comments(UPDATE·DELETE 정책 없음) · task_attachments(등록은 관할 팀장·관리자, 삭제는 업로더 또는 관할 팀장·관리자) · teams · team_members · categories · app_settings(관리자) · profiles(본인 또는 관리자)로 한정한다, ④ 전역 자원은 categories(전원 SELECT · 관리자 쓰기) · holidays(전원 SELECT · 쓰기 정책 없음) · app_settings(전원 SELECT · 관리자 UPDATE) · profiles(본인 · 같은 팀 · 관리자 SELECT)다. 비소유 자원은 0행 반환으로 존재조차 노출하지 않고 API 응답은 common.not_found(404)로 통일한다. | 본인 / 팀장 | P0 |
| REQ-GLB-03 | 쓰기 정책 부재로 봉인하는 원장 | append-only 원장 4종은 INSERT·UPDATE·DELETE 정책을 만들지 않아 세션 경로를 구조적으로 봉인한다 — task_activities(트리거 task_activity_log만 기록) · mail_logs(service role만) · team_access_logs(팀 집계 definer만) · holidays(크론 service role만)는 SELECT 정책 하나씩만 갖는다. notifications는 INSERT 정책이 없어 private.push_notification(definer)과 service role만 기록한다(REQ-GLB-18). categories · ai_summaries · app_settings · task_comments · task_issues에는 DELETE 정책을 두지 않는다 — 이력·기록 보존이 목적이며 카테고리는 보관(archived_at)으로 대체한다. | 시스템 | P0 |
| REQ-GLB-04 | 시각 UTC 저장·불변 | 모든 시각은 timestamptz로 UTC 저장하고 표시·경계 판정만 profiles.timezone(IANA 문자열) 기준으로 환산한다. 사용자가 시간대를 변경해도 기존 기록의 절대 시각(work_logs.logged_at)은 불변이며 표시 시각만 재환산된다. 기록별 시간대를 따로 저장하지 않는다. 벽시계 문자열이나 사용자 로컬 오프셋 저장은 시간대 변경 시 과거 기록을 전부 밀리게 하므로 쓰지 않는다. | 시스템 | P0 |
| REQ-GLB-05 | 30분 슬롯 불변식 | work_logs.logged_at은 UTC 30분 그리드(분 ∈ {0, 30} · 초 = 0)만 허용하며 date_bin 기준 CHECK 제약으로 강제한다. 동일 (user_id, logged_at)은 UNIQUE 제약으로 중복 불가하고 저장은 upsert_work_log RPC의 ON CONFLICT (user_id, logged_at) upsert로 수행한다. 애플리케이션 레벨의 "존재 확인 후 INSERT"는 동시 요청 경합을 막지 못하므로 DB 유니크 제약이 최종 방어다. 클라이언트 선검증 위반은 log.invalid_slot(422). | 본인 | P0 |
| REQ-GLB-06 | 슬롯 다중 기록 구조 | 한 슬롯에 업무를 여러 개 기록하되 구조는 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks**로 고정한다. 카테고리·메모·태스크 연결은 전부 work_log_entries가 갖는다. **슬롯당 항목 수 상한은 없다** — 효율 v6 3축이 항목 수에 의존하지 않아 항목을 늘려도 점수가 팽창하지 않으므로 개수 제한이 불필요하고, work_log_entries_limit_guard도 상한 검사를 하지 않는다(근거 컬럼 app_settings.max_entries_per_slot은 db_migration/0640에서 삭제됐고, 가드는 이름과 달리 건너뜀 슬롯 차단만 수행한다). skipped = true인 슬롯은 항목을 가질 수 없다(log.entry_on_skipped_slot 409). 같은 슬롯에 같은 태스크를 두 번 연결하는 것은 부분 UNIQUE (work_log_id, task_id) WHERE task_id IS NOT NULL이 차단한다(log.duplicate_task_entry 409). 저장은 항목 배열 **전량 교체**이며 배열 순서가 곧 sort_order다 — 부분 수정 경로를 두지 않는다. | 본인 | P0 |
| REQ-GLB-07 | 동시 진행 시간 2축 규약 | 한 슬롯에 항목을 여럿 두는 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이다. 시간 축은 **둘**이며 어느 축을 쓰는 자리인지 표면마다 판별한다 — **투입 분**(항목이 놓인 슬롯당 30 · 업무별 소요) · **점유 분**(기록 슬롯 수 × 30 · 사용자가 소비한 시간). 효율 v6가 공수 2성분을 폐지하면서 **배분 투입 분 축이 함께 사라졌다** — 그 축의 계수였던 categories.productivity_weight도 삭제됐다. 병행 정도는 **동시 진행 밀도**(Σ항목 수 ÷ 기록 슬롯 수)로 따로 내되 이는 **비율이라 시간 축이 아니며** 표시 전용이고 점수 성분이 아니다. 시간 축 둘은 저장하지 않고 조회 시 산출하며 정수 분이다. **투입 분 합을 근로 시간으로 읽는 표면을 만들지 않는다** — 동시 진행이면 투입 분 합이 점유 분을 넘는 것이 정상이고, 두 값을 함께 보이는 화면은 무엇이 점유이고 무엇이 투입인지 라벨로 구분한다. 항목별로 다른 시간을 직접 입력받는 경로는 두지 않는다. | 본인 | P0 |
| REQ-GLB-08 | 팀 열람 definer 집계 전용 | 팀장·관리자는 팀원 업무 기록의 **메모 원문을 열람하지 않는다**. work_logs·work_log_entries에 팀 읽기 확장 정책을 만들지 않고, 팀원 기록의 열람은 **반환 타입에 memo를 포함하지 않는 security definer 함수로만** 제공한다 — 집계는 team_overview · member_summary(jsonb 5키 고정 · memo 키 없음), 태스크 하나의 슬롯 단위 내역은 member_task_entries다. 본인 전용 calc_efficiency는 대상 지정 인자가 없어 타인 조회 경로가 아니며, 산출 코어 private.calc_efficiency_core는 authenticated에 EXECUTE가 없어 세션에서 직접 호출할 수 없다. 앞 셋은 호출 시 team_access_logs에 열람자·대상자·범위·시각을 남긴다(team_overview는 구성원 수만큼). 화면·API는 팀 맥락에서 work_log_entries를 직접 select하는 경로를 만들지 않는다 — 행을 열면 memo 컬럼이 따라 열리므로 타입·구조 수준에서 유출 경로를 없앤다. | 팀장 / 관리자 | P0 |
| REQ-GLB-09 | 하이브리드 admin 전역 판정 | 관리자 여부의 단일 정본은 profiles.is_admin이며 판정 범위는 전역이다. LEADER·MEMBER는 team_members.role에 팀별로 두어 한 사용자가 A팀 팀장이자 B팀 팀원일 수 있게 하고, 계층 관리자 ⊃ 팀장 ⊃ 팀원은 **private.is_my_member() 한 곳**에서 is_admin() OR 리딩 팀 소속으로 구현한다. 관리자는 팀 소속 의무가 없다. profiles.is_admin은 profiles_admin_guard(관리자 세션이 아니면 변경 거부)와 profiles_last_admin_guard(전역 관리자가 1명일 때 강등 거부)가 이중으로 보호하고, 계정 비활성화 경로도 마지막 관리자를 거부한다 — 관리자가 0명이 되면 관리 경로가 영구 잠긴다. | 본인 / 관리자 | P0 |
| REQ-GLB-10 | 효율 산식 정의처 단일화 | 효율 산식의 유일한 정의처는 private.calc_efficiency_core(security definer · STABLE · authenticated EXECUTE 없음)다. 공개 표면은 셋뿐이다 — 본인 전용 래퍼 calc_efficiency(대상 지정 인자 없음 · auth.uid() 고정) · 팀 집계 team_overview · 팀원 상세 member_summary이며 세 함수 모두 코어에 위임하고 산식을 재구현하지 않는다. 산식은 **v6 3축 가중치 45(납기 준수율)/30(기록 충실도)/25(이행 난이도 비중)**다. 납기 준수율은 마감 시각이 있는 기간 내 완료 태스크를 대상으로 완료 시각 ≤ 마감 시각인 것의 난이도 합 비율이며 **원시 timestamptz 비교로 판정하고 어느 쪽도 일자로 절사하지 않는다**. 이행 난이도 비중은 기간 내 완료의 난이도 합을 그 값과 마감 지난 미완료의 난이도 합의 합으로 나눈 값이다. 태스크 계열 2축은 **기간 단일값**이라 일자별 행에도 같은 값을 싣는다. NULL 성분은 가용 가중치로 재정규화하며 **가능한 분모는 100 · 55 · 30 셋뿐이다**(기록 충실도는 점수가 산출되는 상황에서 NULL일 수 없고, 납기 준수율이 살아 있으면 이행 난이도 비중도 반드시 살아 있다). 기간 내 기록 슬롯이 4 미만이면 점수·등급을 NULL로 반환한다. 등급 컷오프(A 85 · B 70 · C 55)는 app_settings에서 읽고 행이 없으면 같은 값으로 폴백한다. 크론 경로는 세션이 없어 코어를 부를 수 없으므로 lib/work-slots.ts가 분모 규칙만 복제하며, 이 복제본은 산식이 아니라 분모 계산에 한정한다. | 서버 | P0 |
| REQ-GLB-11 | 효율 분모 window 단일 정본 | 효율·기록률의 분모는 그날 근무 window의 30분 슬롯에서 다음을 뺀 집합이다 — 제외 시간대(notification_settings.exclusions) · 주말(exclude_weekends) · 공휴일(holidays) · 휴가(leaves 종일은 전부 · 반차는 해당 반일) · 건너뜀 슬롯. 미래 일자는 분모에 넣지 않는다(상한은 대상자 시간대 오늘). 근무 window는 그날 daily_work_schedules 행이 있으면 그 값, 없으면 profiles의 개인 기본값(work_start~work_end)이다. 설정 행이 없으면 exclude_weekends = true · exclusions = 12:30~13:30으로 폴백한다. 반차 경계의 점심 구간은 window 중앙점을 포함하는 exclusion(없으면 중앙점을 30분 내림)으로 산출한다. 이 정의를 소비하는 표면(대시보드 기록률 · 주간 기록률 · 메일 리포트 · 타임시트)은 참조만 하고 재정의하지 않는다. | 본인 | P0 |
| REQ-GLB-12 | 전사 공용 카테고리 | 카테고리는 소유자가 없는 **전사 공용 단일 세트**다 — categories에 user_id 컬럼을 두지 않고, 인증 사용자 전원이 읽으며 관리자만 쓴다(INSERT는 is_admin() AND created_by = auth.uid()). DELETE 정책이 없어 삭제 경로가 존재하지 않으며 보관(archived_at)으로만 비활성화한다 — 보관 카테고리는 새 기록에 쓸 수 없고(log.category_archived 422) 과거 기록의 이름·색은 그대로 유지된다. 카테고리 컬럼은 이름·색·정렬 순서·보관 시각이며 **효율 점수에 들어가는 계수를 갖지 않는다** — v5의 productivity_weight는 그 축(업무 집중 비중·배분)과 함께 db_migration/0630에서 삭제됐다. | 전원 / 관리자 | P0 |
| REQ-GLB-13 | 자율출근 근무 window·회사 정책 | 근무 시간은 자율출근제다 — 그날의 daily_work_schedules가 우선하고 미설정일은 개인 기본값을 쓴다. 전사 정책값(출근 창 checkin_window_start~end · 기준 근무 base_work_minutes · 휴게 break_minutes · 등급 컷오프)은 app_settings **단일 행(id = 1)**이며 관리자만 UPDATE한다(위반은 settings.admin_only 403 · CHECK 위반은 settings.invalid_work_schedule 422). 출근 창은 **소프트 제약**이라 창 밖 시각의 저장을 막지 않고 구분 표시만 한다. 휴게 시간은 퇴근 시각 자동 계산(출근 + 기준 근무 + 휴게)에만 쓰고 효율 분모의 성분이 아니다. 정책 변경은 소급 적용하지 않는다. | 전원 / 관리자 | P0 |
| REQ-GLB-14 | 계정 발급·공개 경로 | 자기 회원가입 경로를 두지 않는다 — 계정은 관리자가 inviteUserByEmail로 발급하고 초대 수락 화면에서 비밀번호만 설정한다. 퇴사자는 삭제가 아니라 비활성화(ban)가 기본이며 기록·태스크·이슈는 보존된다. 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개뿐이고 그 밖의 모든 경로는 세션을 요구한다. 라우트 가드(proxy.ts)는 fail-closed로 동작하되 **UX 보조**이며 최종 강제는 RLS다 — 화면 게이트만으로 권한을 판정하는 요구를 두지 않는다. | 비인증 / 관리자 | P0 |
| REQ-GLB-15 | LLM 서버 경유·키 비노출·구조화 출력 | LLM 호출은 Route Handler(Node.js 런타임)에서만 수행하고 API 키·모델명을 클라이언트 번들에 포함하지 않는다. 응답은 Vercel AI SDK의 generateObject + Zod 스키마로 강제하며 응답 문자열을 JSON.parse로 파싱하지 않는다. 모델명은 환경변수 LLM_MODEL로 분리하고 코드에 하드코딩하지 않는다 — 무효 모델 ID일 때만 GA 폴백 상수로 1회 재시도하며 실제 사용 모델을 ai_summaries.model에 기록한다. 1일 호출 상한은 LLM 호출 **직전** claim_ai_usage RPC의 원자 선점으로 강제하고 클라이언트 버튼 비활성화만으로 대체하지 않는다(초과는 ai.daily_limit_exceeded 429). 프롬프트는 사용자 데이터(메모·태스크 제목)를 지시가 아닌 데이터로 취급하도록 명시한다. | 서버 | P0 |
| REQ-GLB-16 | service role 키 비노출·서버 재검증 | Supabase service role 키는 클라이언트 번들에 포함하지 않으며 서버 전용 경로(계정 발급·재발송·취소·비활성화·재활성화·인수인계 미리보기·직원 목록·메일 원장 기록·크론)에서만 사용한다. service role은 RLS를 우회하므로 **세션으로 관리자 여부를 먼저 판정한 뒤에만** 생성한다 — 판정 순서가 뒤집히면 가드가 근거를 잃는다. 클라이언트는 anon 키 + RLS로만 접근한다. | 서버 | P0 |
| REQ-GLB-17 | 집계 DB 수행·단일 범위 조회 | 카테고리·태스크·효율·팀 집계는 DB에서 수행하고 클라이언트 집계를 두지 않는다. 이미 로드한 단일 조회 결과에서 비율·목록을 파생하는 표시 계산은 집계 재구현이 아니므로 허용한다. 주간 등 기간 조회는 일자별 반복 조회(N+1)를 금지하고 단일 범위 쿼리 또는 기간 인자 함수 1회 호출로 수행한다 — 팀 인원 단위 반복 호출도 같은 금지 대상이며 다인 조회는 team_overview 1회로 처리한다. 대량 목록은 서버측 range 쪽 나눔 또는 축별 고정 왕복으로 조회하고, PostgREST 범위 초과(PGRST103)는 총건수 재조회로 흡수한다. | 서버 | P0 |
| REQ-GLB-18 | 알림 기록 경로 단일화 | 인앱 알림은 단일 채널이며 메일 병행을 두지 않는다. notifications에 INSERT 정책을 만들지 않아 기록 경로를 private.push_notification(definer · authenticated EXECUTE 없음)과 service role 둘로 한정한다. 사용자는 read_at·snooze_until 2컬럼만 갱신할 수 있고 그 밖의 컬럼 변경은 notifications_column_guard가 notification.field_locked로 거부한다 — 코얼레싱 UPDATE는 push_notification이 트랜잭션 로컬 GUC app.notify_writer로 스스로 면제받는다. 스누즈는 알림별 서버 영속 축(snooze_until) 하나이며 전역 스누즈 시간 설정을 두지 않는다. 재부상은 서버 발화 없이 조회 시점 필터로 판정한다. | 본인 / 시스템 | P0 |
| REQ-GLB-19 | 열람 감사 원장 | 타인 데이터의 집계 열람은 team_access_logs에 열람자·대상자·팀·범위(access_scope)·시각을 남긴다 — team_overview는 구성원 수만큼, member_summary·member_task_entries는 호출 1건당 1행이다. 감사 원장은 append-only이며 SELECT 정책은 대상자 본인 또는 관리자로 한정한다. 열람 사실을 남긴다는 점을 화면 문안으로 고지하고, 잘못된 입력(기간 역전 등)으로는 조회를 보내지 않아 무의미한 감사 행이 쌓이지 않게 한다. | 팀장 / 관리자 | P0 |
| REQ-GLB-20 | 에러 코드 규약·정제 계층 | 에러 코드는 {namespace}.{snake_case} + HTTP 상태 형식이며 전수는 **61종 13네임스페이스**다(앱 소스 grep 59종 · 12네임스페이스 + DB 함수 RAISE 전용 2종). DB 트리거·RPC는 도메인 코드 문자열을 RAISE하고, 데이터 계층의 toApiError가 ① ApiError 통과 → ② RPC RAISE 정규식 → ③ 제약명 매핑 → ④ SQLSTATE 콜백 → ⑤ 기본 매핑 순으로 판정한다(순서 변경 금지 — RPC가 명시한 코드가 오버라이드보다 먼저 보호돼야 한다). 기본 SQLSTATE 매핑은 23505 → common.conflict(409) · 23514 → common.validation_failed(400) · 23503 → common.invalid_reference(422) · 42501 → auth.forbidden(403) · 그 외 common.unknown이다. toApiError는 상태 400·메시지=코드 문자열로 떨어뜨리므로 각 도메인 모듈이 refine 함수로 상태와 한국어 문안을 되돌린다 — 코드 문자열이 그대로 사용자 문안이 되는 경로를 남기지 않는다. Route Handler 실패 응답 포맷은 {code, message} 단일 규격이며 Supabase 원문 오류·키·내부 식별자를 싣지 않는다. | 서버 | P0 |
| REQ-GLB-21 | 기간·소요 단위 | 기간값은 저장값·파생값을 통틀어 integer 분(minute)이다. numeric을 쓰는 것은 비율·계수뿐이다 — 동시 진행 밀도 · 효율 성분 3종 · 효율 점수 · tasks.sort_key. 화면 표기는 분을 "N시간 M분"으로 포맷하되 저장·전달 계약은 분 정수를 유지한다. | 시스템 | P0 |
| REQ-GLB-22 | 입력 단위 이원화 | 시간 입력 단위는 하나가 아니며 강제 지점도 다르다. **① 업무 기록 슬롯은 30분 고정**이며 work_logs.logged_at의 UTC 30분 그리드 CHECK가 DB 계층에서 강제한다(REQ-GLB-05). **② 설정 계열 시간은 10분 단위**다 — 개인 근무시간·일별 근무시간·제외 시간대·출근 창이 대상이며 daylog/src/lib/time.ts의 TIME_STEP_MINUTES = 10과 isTimeStepBoundary가 **앱에서만** 검증한다(DB는 end > start 순서 CHECK만 본다). 종전의 설정 계열 30분 격자 강제는 폐지됐다. **③ 마감(tasks.due_at)은 정시 단위 timestamptz**이며 화면이 0~23시 셀렉트로 입력받고 기본값은 18시다(DEFAULT_DUE_HOUR) — DB에 시각 단위 CHECK는 없다. 세 축을 섞지 않는다: 근무시간을 10분 단위로 정해도 기록 슬롯은 30분 격자에 스냅되며, 효율 분모는 근무 window를 30분 격자로 내림·올림해 전개한다. ②·③은 앱 검증이라 서버가 최종 방어선이 아니라는 점을 설계에 반영한다. | 본인 / 관리자 | P0 |
| REQ-GLB-23 | 선후행 의존관계 분리 | 태스크 간 **시간 선후 제약**은 tasks.parent_id(포함 관계 · WBS)와 축이 다르므로 별도 테이블 task_links로 둔다 — 한 태스크가 선행·후행을 여럿 가질 수 있어 컬럼으로 표현되지 않는다. 종류는 task_link_type 4값(FS·SS·FF·SF)이고 기본값은 FS이며 **지연(lag) 컬럼을 두지 않는다**(자동 스케줄링을 켜지 않아 소비처가 없다). 무결성은 DB가 최종 강제한다 — 자기참조는 CHECK(source_id <> target_id), 중복 쌍은 UNIQUE(source_id, target_id), **프로젝트 경계**와 순환은 task_links_guard 트리거(**board.link_cross_project** · board.link_cycle)가 막고 링크 걸린 태스크의 프로젝트 이동은 tasks_project_link_guard가 차단한다(2026-08-02 · 0720 — 종전 팀 경계와 board.link_cross_team은 폐지됐다). 순환 탐색 트리거는 RLS로 가려진 링크까지 봐야 판정이 헐거워지지 않으므로 security definer다. **쓰기 권한은 기간 컬럼(start_date · due_at)과 같은 축**(팀장·관리자)이다 — 팀원에게 링크만 열면 기간은 못 바꾸면서 제약만 거는 모순이 생긴다. | 팀장 / 관리자 | P0 |
| REQ-GLB-24 | 팀원 진행 상태 전용 편집 | 팀 태스크에서 담당자(팀원)가 바꿀 수 있는 메타 컬럼은 **진행 상태(status) 하나뿐**이다. tasks_column_guard가 리더 전용 **9컬럼**(담당자 · 팀 · 제목 · 설명 · 중요도 · 난이도 · 시작일 · 마감 시각 · 상위 태스크)의 변경을 team.field_locked(403)로 거부하며, 판정 기준은 **변경 전 팀(OLD.team_id)**이라 팀을 옮기며 권한을 만들어내는 우회가 불가능하다. 팀 이동(team_id)은 가시성 경계를 바꾸는 행위라 팀장으로도 부족하고 관리자 전용이다. **정렬 키(sort_key)는 의도적으로 잠그지 않는다** — 상태 변경과 같은 UPDATE에 실리므로 잠그면 팀원의 상태 변경 자체가 막힌다. 세션 사용자가 없는 신뢰 경로(마이그레이션 · service role)는 가드 첫 분기에서 통과시킨다. | 본인 / 팀장 | P0 |

---

## 관련 테이블

| 테이블 | 역할 |
|--------|------|
| (전 23테이블) | RLS 66정책 적용 대상 — 소유 격리 기본 + 명시 확장 |
| work_logs · work_log_entries | 30분 슬롯 원장·항목 — 팀 읽기 확장 금지 대상(REQ-GLB-08) |
| tasks · leaves · notification_settings · daily_work_schedules · task_issues | 팀장·관리자 읽기 확장 5종(REQ-GLB-02) |
| task_links | 간트 선후행 의존관계 — 팀장·관리자 쓰기(REQ-GLB-23) |
| profiles | 시간대·근무 기본값·is_admin 전역 판정 소스(REQ-GLB-09) |
| team_members · teams | 팀별 역할·소속 — private 헬퍼 5종의 조회 대상 |
| categories | 전사 공용 단일 세트 — 효율 계수 컬럼 없음(REQ-GLB-12) |
| app_settings | 전사 정책 단일 행(REQ-GLB-13) |
| notifications | 알림 원장 — INSERT 정책 없음(REQ-GLB-18) |
| team_access_logs · task_activities · mail_logs · holidays | 쓰기 정책 없는 append-only 원장(REQ-GLB-03·19) |

## 관련 화면 코드

| 화면 코드 | 화면명 |
|----------|-------|
| (전 20본) | 전역 규칙은 전 화면의 전제다 |

## 에러 코드

| 에러 코드 | HTTP | 발생 조건 |
|-----------|:--:|----------|
| auth.unauthenticated | 401 | 세션 없음 — 전 경로 공통 |
| auth.forbidden | 403 | RLS 정책 위반(42501) 기본 매핑 |
| common.validation_failed | 400 | 입력 검증 실패·CHECK 위반(23514) 기본 매핑 |
| common.not_found | 404 | 대상 부재 또는 권한 밖(0행) |
| common.conflict | 409 | UNIQUE 위반(23505) 기본 매핑 |
| common.invalid_reference | 422 | FK 위반(23503) 기본 매핑 |
| common.unknown | 500 | 미분류 실패 |
| team.field_locked | 403 | 리더 전용 9컬럼 변경 시도(REQ-GLB-24) |
| board.link_cross_project | 400(현행) / 422(설계값) | 프로젝트 경계를 넘는 태스크 연결(REQ-GLB-23). 종전 board.link_cross_team은 폐지됐다 |
| board.link_cycle | 422 | 선후행 링크 순환(REQ-GLB-23) |

---

## 관련 문서

- [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md) — enum·상태 머신 정본
- [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) — 에러 코드 61종 정본
- [../09_glossary/05_units_and_time.md](../09_glossary/05_units_and_time.md) — 입력 단위 3축·시간 축 2종 정본
- [../05_database/README.md](../05_database/README.md) — 테이블·RLS·함수·트리거 정본
- [../10_security/README.md](../10_security/README.md) — 인증·RLS·RBAC·시크릿·LLM 보안
- [09_efficiency.md](./09_efficiency.md) — 효율 산식 v6·분모 소비 규약
- [18_notifications.md](./18_notifications.md) — 알림 kind 17종·발화 계약
