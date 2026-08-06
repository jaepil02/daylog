# 01_conventions — API 공통 규약

> **대상**: docs/06_api 전 문서가 공유하는 규약 — 표면 3계층 · Supabase 클라이언트 3종 · 인증 · 에러 응답 규격 · toApiError 판정 순서 · refine 정제 계층 · 쿼리 키 · 캐시·낙관적 갱신 · 페이지네이션 · 시간·직렬화
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06(2차) — **sys_admin ⊃ admin(D-35 · 0860)**: requireAdmin의 판정식을 `is_admin OR is_sys_admin`으로, requireSysAdmin은 **is_sys_admin 단독**(포함관계 없음)으로 명시한다. 가드 2종·에러 코드는 불변
> **개정일**: 2026-08-06 — 앱 RPC 29 → **30종**(update_bug_report_status) · definer 15 → **16** · Route Handler 16 → **17본**(/api/admin/managers) · 관리자 가드 2종(requireAdmin · requireSysAdmin) · refine 계층에 refineBugReportError 추가
> **개정일**: 2026-08-02 — 앱 RPC 19 → **23종**(프로젝트 축 4종) · definer 7 → **10** · refine 계층 8 → **9종**(refineProjectError) · RLS 정책 수 62 → **74** 정정
> **개정일**: 2026-08-01 — 앱 RPC 18종 → 19종(task_promotion_chain 반영) · 폐지 함수 절 정정 · Realtime 등재 테이블 3종 · 시간 축 2종(배분 투입 분 폐지) · refine 계층 8종
> **원천**: daylog/src/lib/supabase/client.ts · server.ts · service.ts · daylog/src/lib/data/session.ts · keys.ts · mappers.ts · daylog/src/lib/query/provider.tsx · daylog/src/lib/data/mutations/ 18파일 · daylog/src/app/api/admin/_lib/guard.ts · respond.ts · seed.ts · daylog/src/lib/cron/auth.ts · daylog/src/lib/realtime/ 5파일 · daylog/src/proxy.ts

DayLog는 별도의 애플리케이션 서버를 두지 않는다. 브라우저가 Supabase에 직접 말하고 그 접근을 RLS가 강제하며, 브라우저가 해서는 안 되는 일(LLM 호출·메일 발송·관리자 계정 조작·크론)만 Next.js Route Handler로 올린다. 이 문서는 그 세 표면이 공유하는 규약을 정의한다. 각 도메인 문서는 여기를 인용하고 다시 정의하지 않는다.

## 표면 3계층

| 계층 | 방식 | 무결성 강제 | 규모 |
|---|---|---|---|
| ① 직접 쿼리 | 브라우저 Supabase 클라이언트의 select · insert · update · upsert · delete. 조회는 TanStack Query 훅, 변이는 lib/data/mutations 아래의 async 함수 | RLS 74정책 + DB CHECK + BEFORE 트리거 컬럼 가드 | 조회 대부분 · 단순 변이 대부분 |
| ② RPC | .rpc() — 단일 Postgres 함수 한 트랜잭션 | 함수 초입 검증 + RLS(invoker) 또는 함수 내부 권한 검사(definer) | **30종** |
| ③ Route Handler | app/api 아래 route.ts — 전부 Node.js 런타임 | 세션 검증 · 관리자 가드 · 시스템 관리자 가드 · Bearer 크론 시크릿 | **17본** |

**Server Actions는 쓰지 않는다.** 클라이언트 번들에 LLM API 키와 Supabase service role 키를 포함하지 않는다.

계층 선택 기준은 하나다 — **한 트랜잭션이어야 하는가.** 여러 행·여러 테이블이 원자적으로 바뀌어야 하면 RPC이고, 한 테이블의 한 행이면 직접 쿼리다. 브라우저에 두면 안 되는 자격 증명이 필요하면 Route Handler다.

**팀원 기록 열람은 ①이 성립하지 않는다.** work_logs · work_log_entries에 팀 읽기 확장 정책이 없어 직접 select는 0행을 돌려준다. 여는 수단은 security definer 집계 함수 3종(team_overview · member_summary · member_task_entries)뿐이고, 셋 다 반환 타입에 memo가 없으며 호출이 곧 team_access_logs 감사 행이다.

### RPC 30종 · security 구분

| security | 수 | 함수 |
|---|---|---|
| definer | **16** | calc_efficiency · team_overview · member_summary · member_task_entries · reassign_task · complete_onboarding · handover_user · **assign_project_member** · **remove_project_member** · **user_allocation_totals** · **add_document_version** · **request_document_review** · **review_document_version** · **log_document_access** · **project_workload** · **update_bug_report_status** |
| invoker | **14** | upsert_work_log · move_task · set_task_dates · add_subtask · promote_issue_to_task · **task_promotion_chain** · stats_category_minutes · stats_task_minutes · set_leave · delete_leave · claim_ai_usage · claim_mail_send · **create_project** · **register_document** |

definer **16종 중 15종**은 함수 본문이 스스로 권한을 판정한다 — 효율·팀 집계 4종은 본인 또는 private.is_my_member로, reassign_task와 handover_user는 리더·관리자 검증으로, assign·remove는 private.can_write_project로, 문서 4종은 can_author_project·업로더 본인·led_project_ids·가시성 EXISTS로, **update_bug_report_status는 private.is_sys_admin()으로**, complete_onboarding은 auth.uid()가 NULL이면 즉시 거부한다. **나머지 하나인 user_allocation_totals에는 권한 검사가 없다** — 반환이 집계 수치 2컬럼(user_id · 합계)뿐이라 열람 경계 침해로 보지 않았다는 판단이며, 그래서 이 함수만 "definer지만 권한 검사가 없는" 예외다([17_projects.md](./17_projects.md)).

**create_project·register_document는 invoker다** — 최종 강제를 각 INSERT 정책(admin 전용 · VIEWER 제외 참여자)에 맡기고 RPC는 번호 원자 채번만 보탠다.

task_promotion_chain은 invoker라 **보이는 태스크·이슈만** 사슬에 들어온다. 권한 밖 구간은 오류가 아니라 조용히 빠지므로 화면은 "보이는 범위의 계보"를 그린다.

### 폐지된 함수 7종

copy_previous_slot · week_grid · dashboard_today · wbs_tree · my_access_history · set_daily_schedule · create_timesheet은 마이그레이션 0640이 DROP했다. **DB에도 앱 코드에도 없다.** 종전 문서가 이들을 미호출 함수로 적었으나 그것도 사실이 아니다 — 호출하지 않는 것이 아니라 존재하지 않는다. 각 도메인 문서는 대체 경로만 기술한다. 함수 실체의 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

## Supabase 클라이언트 3종

| 모듈 | 생성 | 인증 축 | 쓰는 곳 |
|---|---|---|---|
| lib/supabase/client.ts | getSupabaseBrowserClient() — 모듈 싱글턴 | 브라우저 세션(PKCE) | 조회 훅 · 변이 함수 · RPC · supabase.auth |
| lib/supabase/server.ts | createServerSupabaseClient() — next/headers 쿠키 | 쿠키 세션(auth.uid() 유효) | Route Handler · 서버 컴포넌트. 서버 컴포넌트에서는 쿠키 set이 무시된다(세션 갱신은 proxy.ts 담당) |
| lib/supabase/service.ts | createServiceRoleClient() | **service role — RLS 우회** | 메일 이력 기록·전역 합산 · Admin API · 크론. autoRefreshToken false · persistSession false. 키가 없으면 throw |

service role 모듈에는 "use client"가 없고 Route Handler에서만 import한다. **service role은 RLS를 우회하므로 권한 판정을 대신하지 않는다** — 관리자 라우트는 세션으로 판정을 끝낸 뒤에만 이 클라이언트를 만든다.

주의할 반례가 하나 있다. **인수인계 RPC는 관리자 라우트에서도 세션 클라이언트로 부른다** — service role로 부르면 auth.uid()가 NULL이라 handover_user가 스스로 거부한다.

## 인증·권한 판정

| 표면 | 판정 |
|---|---|
| 직접 쿼리 · RPC | 변이 함수는 requireUserId()로 세션을 먼저 확인하고(없으면 auth.unauthenticated 401), 최종 강제는 RLS·트리거가 한다 |
| Route Handler(일반) | 세션 getUser() 확인 |
| Route Handler(관리자 9본) | requireAdmin() — ① 세션 getUser() 실패 시 auth.unauthenticated 401 → ② **같은 세션 클라이언트로** profiles.is_admin 조회, 아니면 team.not_admin 403 |
| Route Handler(시스템 관리자 1본) | requireSysAdmin() — 순서·형식이 위와 같고 판정 컬럼만 **profiles.is_sys_admin 단독**이다(포함관계 없음). 실패는 team.not_sys_admin 403. 두 컬럼이 상호배타(0840)라 admin은 이 가드를 통과하지 못한다. **requireAdmin과 달리 이 가드만 축이 좁다** — requireAdmin은 0860부터 `is_admin OR is_sys_admin`이라 sys_admin도 통과시킨다 |
| Route Handler(크론 4본) | Authorization 헤더의 Bearer 크론 시크릿을 상수 시간 비교 |
| 라우트 접근 | proxy.ts가 인증·온보딩·역할을 fail-closed로 가드한다 |

- 관리자 판정 축은 team_members.role이 아니라 **profiles.is_admin**이다. 팀에 속하지 않은 관리자도 통과해야 하기 때문이다.
- **proxy.ts는 UX 보조 가드다.** 최종 강제는 RLS와 Route Handler 가드이며, 화면 가드만으로 권한을 논하지 않는다.
- 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개다.
- requireUserId()는 캐시가 아니라 supabase.auth.getUser()를 부른다. 변이 함수마다 세션 유효성을 실제로 확인한다는 뜻이다.

## 에러 응답 규격

실패는 전 표면이 같은 모양이다.

```json
{ "code": "team.not_admin", "message": "관리자만 수행할 수 있습니다." }
```

- code는 namespace.snake_case다. 전수 미러는 [02_errors.md](./02_errors.md)이고 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.
- Route Handler는 errorResponse(code, status, message)로 만들고 성공은 okResponse(data, status)다. **Supabase 원문 오류·키·내부 식별자를 응답에 싣지 않는다.**
- 직접 쿼리·RPC 경로는 ApiError(code, status, message) 인스턴스를 throw하고 화면 토스트가 message를 보여준다.

### toApiError 판정 순서 — 변경 금지

Postgres·PostgREST 오류를 도메인 ApiError로 바꾸는 단일 함수다. 순서 자체가 계약이다.

1. **이미 ApiError면 그대로 통과.**
2. **RPC RAISE 정규식** — 메시지가 소문자 점 표기 한 쌍이면 그 문자열을 코드로 승격한다. 오버라이드보다 **먼저** 판정한다 — RPC가 명시한 코드가 호출부 추정보다 정확하기 때문이다.
3. **제약명 매핑**(byConstraint) — SQLSTATE보다 좁은 판정이라 앞에 둔다.
4. **SQLSTATE 오버라이드 콜백**(on23505 · on23514 · on23503 · on42501).
5. **기본 매핑 폴백.**

| SQLSTATE | 기본 코드 | HTTP |
|---|---|---|
| 23505 unique_violation | common.conflict | 409 |
| 23514 check_violation | common.validation_failed | 400 |
| 23503 foreign_key_violation | common.invalid_reference | 422 |
| 42501 insufficient_privilege | auth.forbidden | 403 |
| 그 외 | common.unknown | 원 상태값이 있으면 그 값, 없으면 500 |

제약명은 supabase-js의 PostgrestError에 독립 필드가 없어 message → details 순으로 정규식 추출한다.

### refine 정제 계층 10종

②경로가 코드를 승격할 때 **상태는 400 고정이고 message가 코드 문자열 그대로**다. 그대로 두면 토스트에 코드가 샌다. 그래서 각 도메인 모듈이 상태와 한국어 문안을 되돌린다. toApiError는 동결하고 정제를 도메인 쪽에 두는 구조다.

| 정제 함수 | 위치 | 담당 코드군 |
|---|---|---|
| refineTeamError | mutations/team.ts | team 전체 · task.issue 계열 · common 계열 · auth 계열 |
| refineLogError | mutations/worklog.ts | log 계열 · common.validation_failed · auth.unauthenticated + 제약명 work_log_entries_task_fk → log.task_not_yours |
| refineLeaveError | mutations/leaves.ts | log.leave_invalid_range · log.leave_range_too_long · auth.unauthenticated |
| refinePlanError | mutations/plan.ts | board.invalid_hierarchy(나머지는 refineTeamError에 위임) |
| refineCommentError | mutations/comments.ts | task.comment_forbidden · common 계열 · auth 계열 |
| refineTaskDatesError | mutations/tasks.ts | board.invalid_date_range · common.not_found · auth.unauthenticated · team.field_locked |
| refineLinkError | mutations/taskLinks.ts | board.link_cycle · **board.link_cross_project**(422 · 폐지된 board.link_cross_team의 대체) · common.not_found + 42501·제약명 오버라이드 |
| refineProjectError | mutations/projects.ts | project.field_locked · project.closed · project.manager_locked · project.not_member · team.not_admin · common.not_found + 42501 → project.forbidden |
| refineOnboardingError | mutations/auth.ts | onb.disclosure_required · auth.unauthenticated |
| **refineBugReportError** | mutations/bug-reports.ts | bug_report.not_sys_admin · bug_report.field_locked · bug_report.invalid_transition · common.not_found + 42501 → bug_report.forbidden · 23514 → common.validation_failed |

정제 공통 규칙은 하나다 — **message가 code와 같을 때만 덮어쓴다.** 호출부가 이미 지정한 문안은 보존한다. Storage 오류는 SQLSTATE가 없어 toApiError의 분기에 걸리지 않으므로 별도 매퍼 2종(toStorageApiError · mutations/attachments.ts · **toBugStorageError · mutations/bug-reports.ts**)이 상태코드와 메시지 정규식으로 판정한다.

## 쿼리 키 체계 (qk · lib/data/keys.ts)

| 규약 | 내용 |
|---|---|
| 대상자 자리 | 사용자 지정 인자를 받는 키(leaves · efficiency · workSchedules 등)는 **대상자 id를 마지막 자리**에 둔다. 접두 일치로 무효화 범위를 잡기 위해서다 |
| efficiency 4원소 고정 | 본인 조회도 userId 자리를 채운다(null 금지). 3원소와 4원소를 섞으면 접두 일치 무효화가 서로를 덮어 **팀원 캐시가 본인 데이터로 갱신되는 사고**가 난다 |
| 가변 쪽 크기 | 쪽 크기가 상수가 아니라 가용 높이 실측값인 표면(알림 목록 · 팀 지표 팝업)은 perPage까지 키에 넣는다. 빼면 창 크기가 바뀌어도 캐시가 적중해 낡은 행 수가 남고 재조회 트리거도 없다 |
| 기간 포함 | teamOverview는 기간까지 키에 넣는다. 안 넣으면 기간을 바꿔도 첫 결과가 재사용된다 |
| 범위 밖 도메인 | 채팅·공지·프로젝트·보고·멘션의 키는 두지 않는다 — 대응 테이블이 없다 |

**키를 나누는 판단과 합치는 판단이 둘 다 있다.**

- memberSummary(userId, from, to)는 **효율 대상자 조회와 타임시트 미리보기가 공유**한다. 같은 키를 쓰므로 왕복도 감사 행도 1건으로 합쳐진다.
- timesheetPreview는 memberSummary와 키를 **나눈다**. 같은 반환에 휴가·공휴일을 덧붙인 값이라 한 키에 담으면 어느 쪽이 먼저 채우느냐에 따라 휴가 목록이 비는 경합이 생긴다.
- teamMemberTasks의 scope는 미완료와 마감 초과를 가른다. 마감 초과가 미완료의 부분집합이더라도 서버에서 좁혀 자르므로 캐시를 공유할 수 없다.

키 그룹은 프로필·설정 · 업무기록 · 휴가·공휴일 · 태스크 · 효율 · AI·메일 · 알림 · 직원 관리 · 팀·권한 · 타임시트 · 근무 스케줄이다. categories는 전사 공용 단일 세트라 사용자 축이 없다.

## 캐시·무효화·낙관적 갱신

| 항목 | 값 |
|---|---|
| staleTime | 15초 |
| 포커스 리페치 | 없음 |
| 재시도 | 1회 |
| 변이 후 갱신 | 대부분 invalidateAll() — 전체 무효화 |

**전체 무효화가 기본인 이유는 규모다.** 사내 인원 규모의 데이터에서 선택 무효화의 정확성 위험이 재조회 비용보다 크다. 접두만 무효화하는 invalidateKeys도 있으나 예외적으로 쓴다.

낙관적 갱신은 세 곳이다.

| 표면 | 낙관 처리 | 실패 시 |
|---|---|---|
| 보드 카드 드래그(move_task) | 상태·순서를 먼저 반영 | 롤백 |
| 간트 바 드래그·리사이즈(set_task_dates) | 기간을 먼저 반영 | 롤백 |
| 슬롯 저장(upsert_work_log) | 슬롯 항목을 먼저 패치 | 롤백 |

그 밖의 변이는 낙관 갱신 없이 왕복 후 무효화한다. 왕복 중에는 해당 행·버튼을 잠가 연타를 막는다.

## Realtime 구독 규약

채널은 2종이다 — notifications 채널(수신자별)과 team-tasks 채널(팀별). publication에 등재된 테이블은 tasks · notifications · task_links **3종**이다.

team-tasks 채널이 두 테이블을 함께 듣는다. tasks는 team_id 등가 필터를 서버측에 걸지만 **task_links에는 필터를 걸지 않는다** — 이 테이블에는 team_id 컬럼이 없어(양 끝 태스크가 팀을 갖는다) 좁힐 축이 없기 때문이다. 결합이 무효화뿐이라 남의 팀 이벤트를 받아도 재조회가 RLS를 다시 통과하며, 새는 것은 "무언가 바뀌었다"는 사실 하나뿐이다.

| 규약 | 내용 |
|---|---|
| 구독 순서 | 채널 생성 → 바인딩 → subscribe → 성립 콜백 안에서 초기 조회. 초기 조회를 밖에 두면 조회 완료와 구독 성립 사이에 유실 창이 생기고 재연결 시 같은 경로로 복구되지 않는다 |
| 바인딩 시점 | postgres_changes 바인딩은 subscribe 전에만 유효하다. 채널을 **처음 획득한 소비자만** 바인딩하고 후속 소비자는 성립 콜백만 얹는다 |
| 정리 | 채널명당 refCount. 0이 되면 마이크로태스크 지연 후 해제해 개발 모드의 즉시 재마운트를 흡수한다 |
| 페이로드 신뢰 | 알림 INSERT만 페이로드를 쓴다(RLS가 적용되고 필터 축이 select 정책과 같다). **팀 태스크는 무효화만 한다** — DELETE 이벤트에는 RLS가 적용되지 않아 페이로드를 믿으면 격리가 깨진다 |

## 페이지네이션

목록 표면은 셋 중 하나를 쓰고 각 도메인 문서의 표면 표에 표기한다. **커서 방식은 구현에 없다.**

| 방식 | 적용 | 근거 |
|---|---|---|
| 범위 쿼리 | 일간·기간 타임테이블 · 간트 · 휴가·공휴일 · 근무 스케줄 · 효율 추이 | 조회 단위가 기간이라 스스로 상한을 갖는다. 쪽을 나누면 달력·차트가 잘린다 |
| 오프셋(.range) | 알림 목록 · 팀 지표 팝업 4종 · 팀원 목록 | 총 건수와 쪽 이동이 화면 요건이고 모집단이 사내 인원 규모다 |
| 고정 왕복 | 태스크·이슈·댓글·첨부·메일 이력 등 | 전량을 한 번에 받고 화면이 잘라 보인다 |

- **기본 쪽 크기 상수가 없다.** 서버 쪽 나눔을 쓰는 표면의 쪽 크기는 패널 가용 높이에서 실측 산출한 가변값이며 그래서 쿼리 키에 들어간다.
- 오프셋이 총건수를 넘으면 PostgREST가 빈 배열이 아니라 416(PGRST103)을 준다. 해당 훅은 총건수만 재조회해 소비처가 다음 렌더에서 마지막 쪽으로 접히게 한다.
- 기간 조회는 **단일 범위 쿼리**로 한다. 날짜별 반복 조회를 두지 않는다.

## 시간·직렬화

| 항목 | 규약 |
|---|---|
| 저장 | timestamptz — UTC. 표시·경계 판정은 사용자 시간대(profiles.timezone) |
| 슬롯 | 30분 그리드. 슬롯 시각 문자열은 타임존 접미사 없는 로컬 ISO로 통일하고 DB로 보낼 때 사용자 시간대 기준으로 UTC로 바꾼다 |
| 기간 조회 | 시작일 자정부터 종료일 다음 날 자정 직전까지를 사용자 시간대로 환산해 UTC 경계를 만든다 |
| 근무 window 경계 | 종료 시각은 **미포함**이다(09:00~18:00이면 마지막 슬롯이 17:30) |
| 기간값 | 저장값·파생값 모두 정수 분이다. numeric인 것은 비율·계수뿐이다 |
| 시간 축 2종 | **투입 분**(항목이 놓인 슬롯당 30 — 동시 진행이면 각 항목이 30을 온전히 받는다) · **점유 분**(기록 슬롯 수 × 30). 어느 축을 쓰는 자리인지 먼저 판별하고 서로 빌려 쓰지 않는다. **배분 투입 분은 폐지됐다** — 효율 v5의 공수 2성분 전용 축이었고 v6에서 그 성분이 사라지며 함께 없어졌다 |
| 서버의 오늘 | 서버는 UTC로 돌아가므로 기간 프리셋을 만들 때 사용자 시간대의 오늘을 명시적으로 넘긴다 |

DB 행과 도메인 타입의 변환은 lib/data/mappers.ts가 전담한다(snake_case ↔ camelCase). 화면·변이 함수는 매퍼가 돌려준 도메인 타입만 다룬다.

## 하지 않는 것

- Server Actions를 쓰지 않는다.
- 클라이언트 번들에 LLM API 키·service role 키를 두지 않는다.
- LLM 응답을 JSON.parse로 파싱하지 않는다(구조화 출력 스키마를 쓴다).
- 코드에 LLM 모델명을 하드코딩하지 않는다(환경변수로 분리한다).
- 호출 상한 없이 LLM·메일을 노출하지 않는다(상한은 DB 함수가 원자적으로 강제한다).
- RLS를 끈 상태로 개발하지 않는다.
- 팀장·관리자에게 팀원 기록의 메모 원문을 여는 표면을 만들지 않는다.
- 크론 시크릿을 쿼리 파라미터로 받지 않는다(로그·리퍼러 노출 위험).

## 관련 문서

- 에러 코드 전수 미러 → [02_errors.md](./02_errors.md)
- 표면 총괄·파일 목차 → [README.md](./README.md)
- RLS 정책·함수 정본 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 인증·세션 구조 → [../04_architecture/02_authn_session.md](../04_architecture/02_authn_session.md)
- 요청·데이터 흐름 → [../04_architecture/04_request_data_flow.md](../04_architecture/04_request_data_flow.md)
- Realtime·Storage → [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 단위·시간 정본 → [../09_glossary/05_units_and_time.md](../09_glossary/05_units_and_time.md)
- 고정 기준·전역 불변식 → [../README.md](../README.md)
