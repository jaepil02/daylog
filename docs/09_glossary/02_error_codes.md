# 에러 코드 사전

> **대상**: DayLog 변이·RPC·Route Handler·집계 함수가 반환하는 도메인 에러 코드 전수
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 버그리포트 축(0800·0810·0820·1020) · 계정 계층(0840) 반영: **bug_report 네임스페이스 8종 신설** · **team.not_sys_admin 신설**(team 11 → **12종**)로 전수 71 → **80종 · 14 → 15네임스페이스**. 앱 소스 grep 산출도 70 → **79종 · 13 → 14네임스페이스**로 재확정(2026-08-06 실측 grep). 상호배타 CHECK(profiles_admin_axes_exclusive_chk) 위반이 **23514 기본 매핑**으로 올라오는 경로를 등재
> **개정일**: 2026-08-02(3차) — 산출물 체크리스트(Phase 3-W2 · 0790) 반영: **project.checklist_mismatch 신설**(project 6 → **7종**)로 전수 70 → **71종**(네임스페이스는 14 그대로) · project.milestone_mismatch의 "연결 표면 없음" 단서를 Phase 3-W1 구현으로 해소
> **개정일**: 2026-08-02(2차) — 산출물 축(D-31 Phase 2) 반영: **document 네임스페이스 8종 신설** · project.milestone_mismatch 추가(5 → 6종) · **board.link_cross_project가 taskLinks.ts 정제 표에 등재돼 DB 전용에서 src 산출로 이동**(같은 날 결함 수정)으로 전수 61 → **70종 · 14네임스페이스**
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: **project 네임스페이스 5종 신설** · board.link_cross_project 신설 · **board.link_cross_team 폐지**(DB에 발화 지점이 사라졌다)로 전수 56 → **61종 · 13네임스페이스**
> **개정일**: 2026-08-01 — 간트 선후행 링크(db_migration/0680_task_links.sql) 신설로 board 네임스페이스가 2종에서 7종으로 늘고 DB 전용 코드 판정으로 전수를 51종에서 **56종**으로 재확정. 라이브 pg_proc RAISE 전수(29종) 대조로 DB 전용 등재 기준(발화 가능성)을 명문화
> **원천**: daylog/src 전수 grep(따옴표로 감싼 소문자 점 표기 리터럴 전수 · 확장자 형태 제외) · daylog/src/lib/data/session.ts(toApiError 판정 순서) · daylog/src/lib/data/mutations/taskLinks.ts(refineLinkError) · **daylog/src/lib/data/mutations/projects.ts(refineProjectError · PROJECT_ERROR_TEXT)** · **daylog/src/lib/data/mutations/bug-reports.ts(refineBugReportError · BUG_REPORT_ERROR_TEXT · toBugStorageError)** · **daylog/src/app/api/admin/_lib/guard.ts(requireSysAdmin)** · db_migration/0710·0720·0730 RAISE 전수 · **db_migration/0800·0820·0840 RAISE 전수** · 라이브 pg_proc.prosrc RAISE 전수 · .omc/handoffs/asbuilt/db_facts.md §9-1 · app_facts.md §4

에러는 **{namespace}.{snake_case} 코드 + HTTP 상태**로 반환한다. 로그인 실패는 계정 존재 여부를 구분하지 않는 통일 응답을 쓰고 비소유 자원은 404로 존재를 감춘다. 클라이언트 검증은 UX 보조이며 **서버 검증(RLS·CHECK·트리거·RPC)이 최종 판단**이다. 본 표는 DayLog 전 문서에 등장하는 명시 에러 코드의 **유일 정본**이며, 새 코드는 여기서만 채번한다 — [06_api/02_errors.md](../06_api/02_errors.md)는 미러다.

전수는 **80종 · 15네임스페이스**다: auth · common · cron · team · task · log · board · mail · ai · settings · onb · efficiency · project · document · **bug_report**.

## 정본 산식

**앱 소스 전수 grep 79종 + 앱에 문자열이 없고 DB 함수 RAISE로만 존재하는 1종의 합집합으로 80종**이다. 종수는 두 산출을 더하고, 네임스페이스는 src 14(project·document·bug_report 포함) + DB 전용에서만 등장하는 efficiency 1 = 15다.

| 산출 | 종수 | 네임스페이스 | 근거 |
|------|:----:|:----:|------|
| daylog/src 전수 grep | 79 | 14 | 앱 실사용 코드. 문자열 리터럴 기준이며 컬럼 참조(tasks.team_id · work_log_entries.task_id)는 제외한다. **폐지된 board.link_cross_team은 2026-08-02 taskLinks.ts 매핑에서 리터럴이 제거됐다**(주석 언급만 남음 — 아래 폐지 절). board.link_cross_project는 같은 날 정제 표에 등재돼 **이 산출로 이동**했고, project.checklist_mismatch는 Phase 3-W2에 checklist.ts 정제 표(CHECKLIST_ERROR_TEXT)와 함께 신설됐다. **2026-08-06 bug_report 8종 · team.not_sys_admin 1종이 더해져 70 → 79가 됐다** |
| DB 전용(앱 소스에 문자열 없음) | 1 | 1 | efficiency.invalid_period — efficiency 네임스페이스는 앱 소스에 등장하지 않는다 |
| **합집합** | **80** | **15** | |

**세는 기준을 밝히는 이유**: 앱 소스만 grep하면 79종 · 14네임스페이스가 나오고, 여기에 DB 전용 1종을 더해야 80종 · 15네임스페이스가 된다. **두 값은 어긋난 것이 아니라 산출 범위가 다르다** — 앱 계약만 볼 때는 79종 · 14네임스페이스, DB RAISE까지 포함한 전수는 80종 · 15네임스페이스다. 본 문서는 사용자에게 도달하는 코드의 전수를 다루므로 **후자를 정본으로 삼는다**.

앱 기준 네임스페이스별 종수: ai 3 · auth 5 · board **7** · **bug_report 8** · common 5 · cron 1 · **document 8** · log 8 · mail 4 · onb 1 · **project 7** · settings 3 · task 7 · **team 12** = **79**(2026-08-06 실측 grep).

### DB 전용 코드의 등재 기준 — 발화 가능성

라이브 pg_proc의 RAISE 문자열은 2026-08-01 실측 시점에 **29종**이었고 그중 26종이 src grep 결과에 포함됐다. 앱 소스에 없는 나머지 3종 중 1종(efficiency.invalid_period)만 등재했다. 2026-08-02 프로젝트 축이 board.link_cross_project를 더해 DB 전용 등재가 한때 2종이 됐으나, **같은 날 taskLinks.ts의 정제 표(LINK_ERROR_TEXT)에 등재돼 src 산출로 이동해 DB 전용은 다시 1종이다.** Phase 2 마이그레이션(0740~0770)의 RAISE는 전부 앱 매핑에 문자열이 있어 DB 전용을 늘리지 않았다(2026-08-02 대조).

2026-08-06 버그리포트·계정 계층 마이그레이션(0800·0820·0840·**0860**)의 RAISE는 **전부 앱 매핑에 문자열이 있어 DB 전용을 늘리지 않았다** — bug_report 3종은 BUG_REPORT_ERROR_TEXT에, 0840이 재정의한 profiles_is_sys_admin_guard의 team.not_admin도 기존 등재 코드였다. **0860이 그 가드와 profiles_admin_guard를 team.not_sys_admin으로 바꾸고 profiles_last_sys_admin_guard(team.last_admin_protected)를 더했지만 둘 다 이미 등재된 코드라 종수는 그대로다**(라이브 pg_proc 실측 2026-08-06). **DB 전용은 여전히 efficiency.invalid_period 1종이다.**

등재 기준은 **앱 경로에서 실제로 발화할 수 있는가**다. 발화할 수 없는 코드를 계약에 올리면 구현자가 없는 분기를 만들고 검증자는 재현되지 않는 항목을 붙들게 된다.

| DB 전용 후보 | 발화 지점 | 등재 | 근거(2026-08-01 실측) |
|------|------|:---:|------|
| efficiency.invalid_period | public.calc_efficiency · public.member_summary · public.team_overview의 기간 검증 | **등재** | 앱이 사용자 선택 기간으로 이 셋을 호출한다 — 366/365일 초과 입력이 실제로 도달한다 |
| team.last_admin_protected | public.profiles_last_admin_guard(BEFORE UPDATE OF is_admin) · **public.profiles_last_sys_admin_guard(BEFORE UPDATE OF is_sys_admin — 0860 신설)** | 미등재 | **앱에 profiles.is_admin·is_sys_admin을 UPDATE하는 경로가 없다.** profiles UPDATE는 표시명·근무시각뿐이고(mutations/team.ts · settings.ts), 계정 발급은 INSERT라 BEFORE UPDATE 가드가 발화하지 않으며, /api/admin/users는 GET만 있다. 마지막 관리자 보호의 앱 표면은 api/admin/deactivate/route.ts의 자체 검사가 내는 **team.not_admin(403)**이다. **0860이 발화처를 하나 더 늘렸다**(마지막 sys_admin 회수 — 실측: `P0001: team.last_admin_protected`) — 앱 경로가 없다는 판정은 그대로다 |
| notification.field_locked | public.notifications_column_guard | 미등재 | 앱의 notifications 갱신 경로는 read_at·snooze_until 두 컬럼뿐이며 가드가 허용하는 컬럼과 정확히 일치한다 — 앱에서 발화시킬 수 없는 내부 무결성 가드다 |
| **board.link_cross_project** | public.task_links_guard · public.tasks_project_link_guard | **등재(→ src 이동)** | 간트에서 프로젝트 경계를 넘는 링크를 긋거나 링크 걸린 태스크의 프로젝트를 옮기면 실제로 도달한다. **2026-08-02 taskLinks.ts LINK_ERROR_TEXT에 등재돼 이제 앱 소스에 문자열이 있다** — 이 표에는 이력으로만 남긴다 |

두 미등재 코드는 **DB 계층에는 살아 있다** — 서버 롤·마이그레이션·향후 관리 화면이 해당 컬럼을 건드리면 발화한다. 앱에 그 경로가 생기면 그때 전수에 편입한다.

**같은 기준이 profiles_is_sys_admin_guard(0800 → 0840 → 0860)에도 적용된다.** 이 가드가 내는 코드는 **0860에서 team.not_admin → team.not_sys_admin으로 바뀌었고**(축이 admin에서 sys_admin으로 복원됐다) 같은 개정에서 profiles_admin_guard도 같은 코드로 갈아탔다. 둘 다 다른 지점에서 이미 등재된 코드라 **종수에는 영향이 없다**. 그리고 **두 가드 모두 앱 발화 경로는 없다** — is_admin·is_sys_admin을 UPDATE하는 앱 코드가 없기 때문이다(2026-08-06 전수 grep: src의 두 컬럼 참조는 전부 select·판정이고 쓰기는 0건). 계정 발급 경로는 INSERT라 BEFORE UPDATE 가드가 발화하지 않고, service role 경로는 auth.uid()가 NULL이라 우회구를 탄다. **관리자 등급 변경 화면이 생기면 그때 발화 경로가 열린다**(그때 정제 대상은 team.not_sys_admin·team.last_admin_protected 둘이다).

정의처 주의: efficiency.invalid_period의 RAISE는 **private.calc_efficiency_core에 없다** — 그 함수는 language sql이라 RAISE를 두지 않고, 기간 검증은 전부 위 세 호출측 래퍼가 한다.

## toApiError 판정 순서 (daylog/src/lib/data/session.ts)

브라우저 클라이언트 write·RPC 호출이 던지는 PostgREST 오류를 도메인 코드로 승격하는 규칙이다. 5단계를 순서대로 시도한다.

| 순서 | 판정 | 결과 |
|:---:|------|------|
| 1 | ApiError 인스턴스면 그대로 통과 | 이미 도메인 코드가 붙은 오류 |
| 2 | RPC RAISE 메시지가 {namespace}.{snake_case} 정규식과 일치 | 그 코드를 그대로 쓴다(HTTP 상태는 **400 고정**) |
| 3 | 제약명(byConstraint) 매핑 | 도메인별 오버라이드가 정의한 코드 |
| 4 | SQLSTATE 기본 매핑 | 23505→common.conflict(409) · 23514→common.validation_failed(400) · 23503→common.invalid_reference(422) · 42501→auth.forbidden(403) |
| 5 | 그 외 | common.unknown(HTTP는 e.status ?? 500) |

2단계가 3단계보다 먼저인 이유는 RPC가 명시한 코드를 도메인별 오버라이드가 덮어쓰지 않게 하기 위해서다. **efficiency.invalid_period는 2단계에서 그대로 노출되며 도메인 오버라이드가 문안을 정제하지 않는다** — HTTP 상태가 400으로 고정되고 메시지가 코드 문자열 그대로 클라이언트에 닿는다.

### 호출부 정제(refine) — 2단계 400 고정의 예외

2단계의 400 고정은 **toApiError가 반환한 직후의 값**이며, 호출부가 그 위에서 상태·문안을 다시 지정할 수 있다. 링크 축이 이 경로를 쓴다 — daylog/src/lib/data/mutations/taskLinks.ts의 refineLinkError가 RAISE 원문(message가 code와 같은 경우)만 골라 상태와 한국어 문안으로 교체한다. 그래서 board.link_cycle·**board.link_cross_project**는 400이 아니라 **422**로 나간다(후자는 2026-08-02 등재). mutations/tasks.ts의 refineTaskDatesError · mutations/projects.ts의 refineProjectError · **mutations/documents.ts의 refineDocError · mutations/milestones.ts의 refineMsError · mutations/bug-reports.ts의 refineBugReportError**가 같은 계약이다. 버그리포트 축도 이 경로로 bug_report.invalid_transition을 400이 아니라 **422**로 내보낸다.

정제 대상 판정은 **message === code**일 때로 한정한다 — 이미 문안이 붙은 오류를 덮어쓰지 않기 위해서다.

## HTTP 상태 규약

| 상태 | 의미 |
|------|------|
| 400 | 입력 형식 검증 실패 · RPC RAISE 메시지를 그대로 노출하는 경로(2단계) |
| 401 | 미인증(세션 부재) · 크론 시크릿 불일치 |
| 403 | 권한 없음(RLS 위반 기본 매핑·역할 부족·컬럼 가드) |
| 404 | 리소스 부재(비소유 자원 포함 — 존재 노출 방지) |
| 409 | 충돌(unique 위반·상태 불일치·이미 처리됨) |
| 422 | 검증 불가(FK 위반·의미상 처리 불가·업로드 용량·형식) |
| 429 | 상한 초과(호출·발송 rate limit) |
| 502 | 외부 서비스(LLM·SMTP) 처리 실패 |
| 503 | 크론 시크릿 미설정(fail-closed) |
| 500 | 미분류 서버 오류 |

- **401과 403의 구분**: 인증되지 않았으면 401, 인증됐으나 권한이 없으면 403이다.
- **404와 403의 구분**: 소유·가시 대상이 아니어서 RLS가 0행을 반환하면 common.not_found(404)다 — 403을 주면 그 자원이 존재한다는 사실이 노출된다. 대상의 존재를 이미 아는 상태에서 역할이 모자란 경우(team.field_locked 등)는 403이다.
- **task.attachment_too_large·task.attachment_type_not_allowed가 413·415가 아니라 422인 이유**: 판정 지점이 업로드 요청 자체가 아니라 task_attachments 메타 행의 애플리케이션 2차 검증이다(daylog/src/lib/data/mutations/attachments.ts).
- **cron.unauthorized만 두 상태를 갖는다**: CRON_SECRET 환경변수 미설정은 fail-closed 503, 설정됐으나 Authorization 헤더 불일치는 401이다(daylog/src/lib/cron/auth.ts).

## 네임스페이스 배정 규칙

| 네임스페이스 | 범위 | 비고 |
|------|------|------|
| auth | 계정 수명주기(로그인·세션·초대 발급·비활성) · RLS 위반 기본 매핑(42501) | forbidden은 도메인 오버라이드가 없는 자리의 기본값이다 |
| common | 스키마 검증·미분류 오류·SQLSTATE 기본 매핑 3종(unique·not_found·FK) | 전 도메인 공유 |
| cron | 정기 작업 인증 | 세션 사용자가 없는 서버 경로 |
| team | 팀 역할 판정·할당·재지정·제명·인수인계·이슈 승격 | 타임시트 전용 네임스페이스를 두지 않는다 — TEAM-TIMESHEET는 조회 전용 화면으로 축소돼 확정 관련 에러가 없다 |
| task | 이슈 본문·처리 내용 불변 · 댓글 · 첨부 | 태스크에 종속한 자원의 권한·상태 판정 |
| log | 슬롯·기록 항목·휴가 입력 검증 | 빠른 기록은 전용 네임스페이스가 없다 — 자동 30분 경계 루프가 폐지되면서 quick 네임스페이스가 소멸했고 슬롯 형식 위반은 log를 그대로 쓴다 |
| board | 계층·기간 조작·선후행 링크 검증 | 태스크 생성·삭제 권한 위반은 board 전용 코드가 아니라 auth.forbidden(RLS 기본 매핑)으로 나간다. 링크 경계 코드는 2026-08-02에 팀 축에서 프로젝트 축으로 교체됐다 |
| ai | 요약 생성·기간·상한 | LLM 경로 고유 |
| efficiency | 조회 기간 검증 | DB RAISE 전용 — 앱이 문안을 정제하지 않는다 |
| settings | 근무시간·근무 정책 검증·관리자 전용 판정 | 카테고리·프로필 사진 관련 코드는 없다(해당 검증 표면 미구현) |
| mail | 발송 가능 여부·상한·SMTP 결과 | 발송 경로 고유 |
| onb | 온보딩 완료 절차 | 열람 범위 고지 미수락 1종만 남는다 |
| **project** | 프로젝트 컬럼 잠금·투입/철수 상태 판정·마일스톤 경계·프로젝트 변이 권한 | 투입·철수의 **권한 실패는 team.not_admin을 재사용**한다 — project 전용 권한 코드를 새로 만들지 않았다. 마일스톤은 프로젝트 하위 개체라 전용 네임스페이스 없이 project를 쓴다 |
| **document** | 산출물 문서·버전의 번호/정본 잠금·작성 권한·상태 전이·업로드 검증 | 승인·반려의 권한 실패는 **team.not_admin을 재사용**한다(project 선례). 폐기 문서·검토 전이·반려 사유는 전용 코드를 갖는다 |
| **bug_report** | 버그 제보의 상태 전이 권한·컬럼 잠금·전이 유효성·본인 PENDING 편집 경계·첨부 검증 | project·document가 권한 실패에 team.not_admin을 재사용한 것과 **달리 전용 코드 bug_report.not_sys_admin을 둔다** — 판정 축이 is_admin이 아니라 is_sys_admin이고 둘은 상호배타(0840)라, team.not_admin을 쓰면 "관리자인데 관리자 권한이 없다"는 문안이 나온다. 계정 발급 축의 sys_admin 권한 부족만 team.not_sys_admin으로 갈라 쓴다(아래 team 절) |

**설계에 없는 표면에는 네임스페이스를 만들지 않는다.** 15종은 실제로 코드를 발생시키는 표면의 전수다.

## 에러 코드 전수

### auth — 인증·계정 (5종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| auth.unauthenticated | 401 | api/admin/_lib/guard.ts · api/summary/route.ts · api/mail/send/route.ts · lib/data/session.ts · mutations/{auth,team,leaves,comments,worklog,attachments,tasks}.ts · api/admin/handover/route.ts | 세션 없음 |
| auth.invalid_credentials | 401 | api/auth/login/route.ts · mutations/auth.ts · InviteAccept.tsx · ResetPassword.tsx | 로그인 실패 단일 응답 · 초대·복구 토큰 무효 |
| auth.forbidden | 403 | lib/data/session.ts(42501 기본 매핑) · mutations/team.ts | RLS 정책 위반의 기본 매핑 — 팀원의 태스크 생성·삭제 시도도 이 코드로 나간다 |
| auth.email_already_registered | 409 | api/admin/invite/route.ts | 중복 이메일로 계정 발급 시도 |
| auth.invite_failed | 502 | api/admin/invite/route.ts · api/admin/invite/resend/route.ts | 초대 메일 발송·Auth 사용자 생성·재시드 실패 |

### common — 공통 (5종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| common.validation_failed | 400 | 라우트 다수 + session.ts(23514 기본) + mutations/* 48개소 | 입력 검증 실패 |
| common.unknown | 500 | 라우트 다수 + lib/data/admin.ts · mutations/summary.ts | 미분류 실패(session.ts는 e.status ?? 500) |
| common.not_found | 404 | api/admin/* · mutations/{team,plan,comments,attachments,tasks,taskLinks}.ts | 대상 부재 또는 권한 밖(RLS 0행) |
| common.conflict | 409 | session.ts(23505 기본) · mutations/team.ts · mutations/attachments.ts · components/team/errors.ts | unique 제약 위반 |
| common.invalid_reference | 422 | session.ts(23503 기본) | FK 위반 |

### cron — 정기 작업 (1종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| cron.unauthorized | 503(미설정) / 401(불일치) | lib/cron/auth.ts | CRON_SECRET 미설정은 fail-closed 503, Authorization 헤더 불일치는 401 — 세 크론 라우트(daily-report·log-reminder·sync-holidays) 공용 |

### team — 팀·권한 (12종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| team.not_admin | 403 | api/admin/_lib/guard.ts · deactivate/route.ts · invite/cancel/route.ts · handover/route.ts · mutations/team.ts · lib/data/session.ts · components/team/errors.ts | 관리자 권한 필요(마지막 관리자 보호 포함). **2026-08-06(0860)부터 requireAdmin의 판정식은 `is_admin OR is_sys_admin`이라 sys_admin은 이 403을 받지 않는다**(sys_admin ⊃ admin). ~~0840이 profiles_is_sys_admin_guard에 실었던 이 코드~~는 **0860이 team.not_sys_admin으로 되돌렸다** — DB 트리거 발화처는 이제 없다 |
| **team.not_sys_admin** | 403 · **P0001** | api/admin/_lib/guard.ts(requireSysAdmin) · api/admin/invite/route.ts · api/admin/managers/route.ts(SEED_ERROR_TEXT) — **2026-08-06 신설** · **profiles_admin_guard · profiles_is_sys_admin_guard 트리거(0860 개정 — 라이브 실측)** | 시스템 관리자 권한 필요. /api/admin/managers 두 메서드의 진입 가드가 내고, /api/admin/invite는 **폐지된 isAdmin 플래그가 전달되면** 이 코드로 거부한다. **0860부터 DB 발화처가 둘 생겼다** — is_admin·is_sys_admin 변경을 sys_admin 세션으로 한정하는 두 가드다(실측: admin 세션의 `update profiles set is_admin = true` → `P0001: team.not_sys_admin`). **bug_report.not_sys_admin과 코드를 나눈 이유**: 같은 축(is_sys_admin)을 보지만 실패 지점이 계정 관리라, 버그리포트 도메인 코드를 실으면 사용자·로그가 모두 오독한다 |
| team.not_leader | 403 | mutations/team.ts | 팀장 권한 필요 |
| team.not_member | 403 | mutations/team.ts | 대상 사용자가 그 팀 소속이 아님 |
| team.field_locked | 403 | mutations/team.ts · tasks_column_guard · task_issues_guard 트리거 | 리더·PM/PL 전용 **11컬럼**(담당자·팀·제목·설명·중요도·난이도·시작일·마감 시각·상위 태스크·프로젝트·마일스톤 — 0650·0720·0770) 변경 시도. 팀 이동(team_id)은 리더로도 부족하고 관리자 전용이다 |
| team.reassign_blocked | 409 | mutations/team.ts · mutations/tasks.ts | 연결 기록이 있어 담당자 직접 UPDATE 불가 — reassign_task RPC를 써야 한다 |
| team.member_has_tasks | 409 | mutations/team.ts | 미완료 태스크가 남아 제명 불가 |
| team.team_has_tasks | 409 | mutations/team.ts | tasks_team_fk ON DELETE RESTRICT — 태스크가 남은 팀은 삭제 불가 |
| team.assignment_requires_team | 422 | mutations/team.ts | 타인을 담당자로 지정하는 태스크는 팀 지정이 필수 |
| team.issue_already_promoted | 409 | mutations/team.ts | 이미 승격된 이슈의 재승격 시도 |
| team.handover_target_not_member | 422 | api/admin/handover/route.ts | 인수자가 이관 대상 태스크의 소속 팀에 미소속 |
| team.handover_invalid_target | 422 | api/admin/handover/route.ts | 인수자가 부재·비활성 계정이거나 대상자 본인 |

### task — 태스크·이슈·댓글·첨부 (7종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| task.issue_content_immutable | 403 | mutations/team.ts | 이슈 본문은 작성 후 수정 불가 |
| task.issue_resolution_immutable | 403 | mutations/team.ts | 처리 내용은 NULL → 값 1회만(재기록·NULL화 모두 거부) |
| task.issue_forbidden | 403 | mutations/team.ts(42501 매핑) | 이슈 보고·해결·승격 권한 없음 |
| task.comment_forbidden | 403 | mutations/comments.ts | 댓글 작성 권한 없음(가시 범위 밖) |
| task.attachment_forbidden | 403 | mutations/attachments.ts | 첨부 업로드·삭제 권한 없음 |
| task.attachment_too_large | 422 | mutations/attachments.ts | 10MB 초과 |
| task.attachment_type_not_allowed | 422 | mutations/attachments.ts | 허용 MIME 15종(task-files 버킷) 밖 |

### log — 업무 기록 (8종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| log.invalid_slot | 422 | mutations/worklog.ts | 슬롯 시각이 30분 경계가 아님 |
| log.category_archived | 422 | mutations/worklog.ts | 보관된 카테고리로 기록 시도 |
| log.entry_limit_exceeded | 422 | mutations/worklog.ts | 슬롯 항목 수 상한 초과 — **현재 서버가 던지지 않는다**. 0432가 상한 강제를 폐지했고 0640이 근거 컬럼 app_settings.max_entries_per_slot까지 삭제했다. work_log_entries_limit_guard는 이름과 달리 건너뜀 슬롯 차단만 수행한다. 앱의 하위 호환 매핑만 존치한다 |
| log.entry_on_skipped_slot | 409 | mutations/worklog.ts | 건너뜀 슬롯에 항목 추가 시도 |
| log.duplicate_task_entry | 409 | mutations/worklog.ts | 같은 슬롯에 같은 태스크 중복 연결 |
| log.task_not_yours | 422 | mutations/worklog.ts | 복합 FK work_log_entries_task_fk 위반 — 타인 담당 태스크 연결 시도 |
| log.leave_invalid_range | 422 | mutations/leaves.ts | 휴가 종료일이 시작일보다 이름 |
| log.leave_range_too_long | 422 | mutations/leaves.ts | 휴가 기간 전개 상한(366일) 초과 |

### board — 보드·간트 (7종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| board.invalid_hierarchy | 422 | mutations/plan.ts · tasks_hierarchy_guard 트리거 | 3단계 상한 초과 · 자기·후손을 상위로 지정 |
| board.invalid_date_range | 422 | mutations/tasks.ts | 마감 시각이 시작일보다 이름 |
| board.link_self | 422 | mutations/taskLinks.ts — 클라이언트 선검증 + 제약 task_links_no_self(23514) | 태스크를 자기 자신과 연결 |
| board.link_duplicate | 409 | mutations/taskLinks.ts — 제약 task_links_pair_uniq(23505) | 이미 연결된 (선행, 후행) 쌍의 재등록 |
| board.link_cycle | 422 | task_links_guard 트리거 RAISE → refineLinkError 정제 | 후행에서 링크를 따라가 선행에 닿는 순환 |
| board.link_cross_project | 422 | task_links_guard · tasks_project_link_guard 트리거 RAISE → refineLinkError 정제(**2026-08-02 등재**) | 프로젝트 경계를 넘는 연결, 또는 링크가 걸린 태스크 한쪽만의 project_id 변경. **양쪽 미배정이면 같다고 보아 허용된다**(NULL-safe 비교) |
| board.link_forbidden | 403 | mutations/taskLinks.ts — RLS task_links_insert/update/delete 위반(42501) | 의존관계 편집 권한 없음(팀 리더·프로젝트 PM/PL·관리자 전용) |

**폐지 — board.link_cross_team**

| 코드 | 종전 계약 | 폐지 사유 |
|------|-----------|-----------|
| ~~board.link_cross_team~~ | 422 · task_links_guard RAISE → refineLinkError가 "서로 다른 팀의 태스크는 연결할 수 없습니다."로 정제 | **2026-08-02(0720)** 링크 경계가 팀 동일성에서 프로젝트 동일성으로 교체돼 **DB에 RAISE 지점이 사라졌다**. 여러 팀이 한 프로젝트에 투입되는 매트릭스에서 팀 경계는 "개발팀이 끝나야 QA팀이 시작한다"는 가장 흔한 의존을 막기 때문이다. **같은 날 앱 매핑(LINK_ERROR_TEXT)에서도 리터럴이 제거돼**(link_cross_project로 대체) 앱 소스에 주석 언급만 남는다 — 미등재 2종(team.last_admin_protected · notification.field_locked)에 적용한 "발화 가능성" 기준을 앱 쪽 죽은 코드에도 같게 적용한 결과다 |

- 링크 5종은 **db_migration/0680_task_links.sql**이 도입한 간트 선후행 의존관계 축이고 그중 하나(경계 코드)가 0720에서 교체됐다. 무결성은 제약 2종(task_links_no_self · task_links_pair_uniq)과 트리거 task_links_guard·tasks_project_link_guard가, 권한은 RLS가 강제한다.
- **board.link_cross_project의 정제는 2026-08-02에 갖춰졌다** — taskLinks.ts LINK_ERROR_TEXT가 422·한국어 문안("서로 다른 프로젝트의 태스크는 연결할 수 없습니다…")으로 교체하며, 종전의 폐지 문안(link_cross_team)을 대체했다.
- **board.link_forbidden이 auth.forbidden이 아닌 이유**: 링크 편집 권한은 기간 컬럼(start_date · due_at)과 같은 축이라 도메인 문안을 붙여야 사용자가 무엇을 못 하는지 안다. 42501 기본 매핑을 on42501 훅으로 덮어쓴다.
- 링크 대상 태스크가 보이지 않으면 common.not_found(404)다 — 트리거가 P0002로 RAISE하고 refineLinkError가 404로 정제한다.
- 팀원의 태스크 생성·삭제 시도는 board 전용 코드가 아니라 RLS 위반의 기본 매핑인 auth.forbidden(403)으로 나간다.
- **board.attachment_not_found는 존재하지 않는 코드다.** daylog/src/lib/data/mutations/attachments.ts의 주석 한 줄이 그 이름을 적고 있으나 같은 파일의 attachmentNotFound()가 실제로 던지는 것은 **common.not_found(404)**다(2026-08-01 실측). 낡은 주석이므로 이 이름을 전수에 등재하지 않는다 — 첨부 부재·권한 밖은 common.not_found로 통일한다.

### mail — 메일 (4종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| mail.disabled | 409 | api/mail/send/route.ts | 메일 수신 마스터가 꺼짐 |
| mail.daily_quota_exceeded | 429 | api/mail/send/route.ts | 개인 5회/일 또는 전역 500건/일 초과 |
| mail.empty_period | 409 | api/mail/send/route.ts | 오늘 기록 0건 — 빈 리포트 미발송 |
| mail.send_failed | 502 | api/mail/send/route.ts · mutations/mail.ts | SMTP 발송 실패 |

### ai — AI 요약 (3종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| ai.empty_period | 422 | api/summary/route.ts · summary/page.tsx | 요약 대상 기간 내 기록 0건 |
| ai.daily_limit_exceeded | 429 | api/summary/route.ts · summary/page.tsx | 1일 생성 상한 초과(claim_ai_usage 원자 강제) |
| ai.generation_failed | 502 | api/summary/route.ts | LLM 생성 실패(GA 폴백 재시도 후에도 실패 포함) |

### settings — 설정 (3종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| settings.invalid_work_hours | 422 | mutations/team.ts | 근무 종료 시각이 시작 시각 이하(팀원 프로필 수정) |
| settings.invalid_work_schedule | 422 | lib/data/work-schedules.ts | 일별 근무 window·회사 정책 CHECK 위반(23514) |
| settings.admin_only | 403 | lib/data/work-schedules.ts | 회사 근무 정책 변경은 관리자만 가능(42501) |

### onb — 온보딩 (1종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| onb.disclosure_required | 403 | mutations/auth.ts | 열람 범위 고지를 확인하지 않은 상태의 온보딩 완료 시도 |

### project — 프로젝트·투입 인력·마일스톤·체크리스트 (7종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| project.field_locked | 403 | projects_column_guard · tasks_column_guard 트리거 RAISE → refineProjectError 정제 | admin 전용 컬럼(code · manager_id · status · archived_at) 변경, 또는 권한 없는 tasks.project_id 지정·변경 |
| project.not_member | 422 | tasks_column_guard 트리거 RAISE → refineProjectError 정제 | 태스크 담당자가 지정한 프로젝트의 현재 멤버가 아님 |
| project.closed | 422 | assign_project_member · register_document RPC RAISE → refineProjectError·refineDocError 정제 | 종료(CLOSED)·보관된 프로젝트에 인력 투입 또는 산출물 등록 시도 |
| project.manager_locked | 422 | remove_project_member RPC RAISE → refineProjectError 정제 | PM(projects.manager_id) 본인 철수 시도. 관리자가 PM을 먼저 바꿔야 한다 |
| project.forbidden | 403 | mutations/projects.ts · milestones.ts · checklist.ts — RLS 위반(42501)의 on42501 오버라이드 + 0행(assertAffected) | 프로젝트·마일스톤·체크리스트 변이 권한 없음. **DB RAISE 지점이 없는 앱 전용 코드**다 |
| **project.milestone_mismatch** | 422 | tasks_milestone_guard 트리거 RAISE → refineMsError 정제(**Phase 2 · 0770**) | 태스크와 다른 프로젝트의 마일스톤에 연결 시도(마일스톤이 걸린 태스크의 프로젝트 이동 포함). **2026-08-02 Phase 3-W1이 연결 지정 표면(태스크 생성·상세의 마일스톤 셀렉트 · F-MS-06)을 붙여 두 축 모두로 발화 가능하다** — 종전의 "연결 표면 없음" 단서는 해소됐다 |
| **project.checklist_mismatch** | 422 | checklist_document_guard 트리거 RAISE → CHECKLIST_ERROR_TEXT 정제(**Phase 3-W2 · 0790**) | 체크리스트 항목에 다른 프로젝트의 문서를 연결 시도. 앱 문안은 "다른 프로젝트의 문서는 연결할 수 없습니다." **milestone_mismatch를 재사용하지 않고 신설한 이유는 문안이 갈려야 사용자가 원인을 특정하기 때문**이다. 가드 발화는 실측 확인(2026-08-02 — 임시 프로젝트·문서로 교차 연결 시도 → 예외 후 전체 롤백) |

- 6종 전부 앱 소스(mutations/projects.ts의 PROJECT_ERROR_TEXT · milestones.ts의 MS_ERROR_TEXT)에 문자열이 있으므로 **src 산출**에 든다.
- **정제가 전 경로에 갖춰졌다(2026-08-02)**: mutations/projects.ts 경로에 더해 태스크 생성·수정 경로(refineTeamError의 TEAM_ERROR_TEXT)에도 project.field_locked·project.not_member가 등재돼, 같은 코드가 보드 화면에서도 한국어 문안 403/422로 나간다 — 종전의 "경로마다 다른 정제" 결함은 해소됐다.
- **권한 코드로 team.not_admin을 재사용한다** — assign·remove RPC와 문서 승인·반려 RPC의 권한 불통과는 전용 코드를 새로 만들지 않고 기존 team.not_admin(403)을 던진다.

### document — 산출물 문서·버전 (8종 · Phase 2 신설)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| document.field_locked | 403 | documents_column_guard 트리거 RAISE → refineDocError 정제 | 문서번호(doc_no)·소속 프로젝트 변경 시도, 또는 GUC 신호 없는 정본 포인터(current_version_id) 직접 변경 |
| document.not_author | 403 | add_document_version · request_document_review RPC RAISE → refineDocError 정제 | 작성 권한 없음 — VIEWER 참여자의 버전 업로드, 또는 업로더 아닌 사용자의 검토 요청 |
| document.archived | 422 | add_document_version RPC RAISE → refineDocError 정제 | 폐기(archived_at)된 문서에 버전 추가 시도 |
| document.invalid_transition | 422 | request_document_review · review_document_version RPC RAISE → refineDocError 정제 | 허용되지 않는 상태 전이 — DRAFT 아닌 버전의 검토 요청, IN_REVIEW 아닌 버전의 승인·반려 |
| document.comment_required | 422 | review_document_version RPC RAISE → refineDocError 정제 | 사유 없는 반려 시도 — 반려 사유는 필수다 |
| document.forbidden | 403 | mutations/documents.ts — RLS 위반(42501)의 on42501 오버라이드 + 0행(assertAffected) | 산출물 관리 권한 없음(속성 수정·폐기는 PM·admin). **DB RAISE 지점이 없는 앱 전용 코드**다(project.forbidden 선례) |
| document.too_large | 422 | mutations/documents.ts — 업로드 선검증 | 50MB 초과(버킷 file_size_limit·document_versions_size_chk와 같은 값) |
| document.type_blocked | 422 | mutations/documents.ts — 업로드 선검증 | 허용 MIME 18종(project-docs 버킷) 밖. HWP는 브라우저가 MIME을 못 채우는 일이 잦아 확장자로 보정 후 판정한다 |

- 발생 위치가 셋으로 갈린다 — **트리거 1종**(field_locked) · **RPC 4종**(not_author · archived · invalid_transition · comment_required) · **앱 전용 3종**(forbidden · too_large · type_blocked). 앱 전용 3종은 DB RAISE 지점이 없다.
- 승인·반려의 권한 실패(PM·PL·admin 아님)는 document 코드가 아니라 **team.not_admin**으로 나간다 — refineDocError가 "승인·반려는 PM·PL·관리자만 할 수 있습니다."로 정제한다.
- 문서 부재·가시 범위 밖은 common.not_found(404)로 통일한다(존재 노출 방지 규약 그대로).

### bug_report — 버그 제보 (8종 · 2026-08-06 신설)

버그리포트 축(db_migration/0800·0810·0820 · 버킷 1020)이 도입한 네임스페이스다. 발생 위치가 셋으로 갈린다 — **트리거·RPC RAISE 3종**(not_sys_admin · field_locked · invalid_transition) · **앱 전용 5종**(forbidden · attachment 4종). 앱 전용 5종은 DB RAISE 지점이 없다(project.forbidden · document.forbidden 선례).

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| bug_report.not_sys_admin | 403 | **update_bug_report_status RPC RAISE(P0001) 단일 지점** → refineBugReportError 정제 | 시스템 관리자가 아닌 세션의 상태 전이 시도. 앱 문안은 "버그 처리 권한이 없습니다(시스템 관리자 전용)." **0800은 profiles_is_sys_admin_guard도 이 코드로 RAISE했으나 0840이 그 가드를 team.not_admin으로 바꿨다**(부여 권한 축이 sys_admin → admin으로 이관되면서 종전 코드가 사실과 어긋났기 때문) — 라이브 pg_proc 실측 2026-08-06으로 단일 지점을 확인했다 |
| bug_report.field_locked | 403 | bug_reports_column_guard 트리거 RAISE(P0001) → refineBugReportError 정제 | 작성자에게 열린 컬럼은 content 하나뿐 — status · resolution · resolver_id · resolved_at · reporter_id · created_at · id 변경 거부. sys_admin 세션과 auth.uid() NULL 신뢰 경로는 면제된다 |
| bug_report.invalid_transition | 422 | update_bug_report_status RPC RAISE(P0001) → refineBugReportError 정제 | **같은 상태로의 전이 시도**. 통과시키면 resolver_id·resolved_at가 조용히 갱신되고 작성자에게 같은 알림이 매번 다시 간다. 앱 문안은 "이미 같은 상태입니다. 화면을 새로고침해 주세요." |
| bug_report.forbidden | 403 | mutations/bug-reports.ts — RLS 위반(42501)의 on42501 오버라이드 + 0행(assertAffected) | 리포트 수정·삭제 권한 없음. **DB RAISE 지점이 없는 앱 전용 코드**다. bug_reports_update/delete 정책이 "본인 AND PENDING"이라 처리 중으로 넘어간 리포트는 에러가 아니라 **0행**이 돌아오며, 그대로 두면 화면이 "저장됨"으로 보여 403으로 승격한다 |
| bug_report.attachment_too_large | 422 | mutations/bug-reports.ts toBugStorageError — Storage 413 | 10MB 초과(bug-files 버킷 file_size_limit·bug_report_attachments_size_chk와 같은 값) |
| bug_report.attachment_type_not_allowed | 422 | mutations/bug-reports.ts toBugStorageError — Storage 415 | 허용 MIME 밖. 버킷은 15종을 받고 **앱 선검증(attachments.ts 재사용)은 13종**으로 더 좁다 — 좁은 쪽이 안전하므로 상수를 그대로 재사용한다 |
| bug_report.attachment_forbidden | 403 | mutations/bug-reports.ts toBugStorageError — Storage 403 | 리포트 첨부 접근 권한 없음(bug-files 정책 위반) |
| bug_report.attachment_limit | 422 | mutations/bug-reports.ts assertFileCount — 앱 선검증 | 리포트당 첨부 **5개** 상한 초과. DB 제약이 아니라 화면·데이터 계층의 합의값이다 |

- **첨부 4종이 task.attachment_* 를 재사용하지 않은 이유**: 축이 다른 버킷(bug-files)·다른 권한 정책이라 같은 코드를 쓰면 로그에서 두 도메인이 섞인다. 다만 용량·형식 **상수 자체는** mutations/attachments.ts에서 재수출해 한 곳만 고치면 두 도메인이 함께 따라간다.
- 리포트 부재·가시 범위 밖은 common.not_found(404)로 통일한다(존재 노출 방지 규약 그대로). update_bug_report_status는 **권한 검사를 존재 확인보다 먼저** 둔다 — 순서를 바꾸면 권한 없는 사용자가 not_found와 P0001의 차이로 특정 id의 존재 여부를 알아낼 수 있다(0820 헤더).
- 내용 길이(1~4000자) 위반은 bug_report 코드가 아니라 **common.validation_failed(400)** 이다 — 앱 선검증(assertContent)과 refineBugReportError의 on23514 오버라이드가 같은 문안을 낸다.
- **상호배타 CHECK 위반은 bug_report 코드가 아니다.** profiles_admin_axes_exclusive_chk(0840)는 SQLSTATE **23514**로 올라와 toApiError 4단계의 기본 매핑(common.validation_failed · 400)을 타며, /api/admin/managers의 SEED_ERROR_TEXT가 "한 계정이 관리자와 시스템 관리자를 겸할 수 없습니다."로 정제한다. 전용 코드를 채번하지 않은 이유는 발화 표면이 계정 발급 한 곳이고 그 자리에서 문안이 이미 확정되기 때문이다.

### efficiency — 효율 지표 (1종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| efficiency.invalid_period | 400 | public.calc_efficiency · public.member_summary · public.team_overview(db_migration 0630·0640·0670이 현행 정의) | 366/365일 상한을 넘는 조회 기간. **DB RAISE 전용이며 앱 소스에 문자열이 없다** — toApiError 2단계(RPC RAISE 정규식)를 그대로 통과해 문안이 정제되지 않은 채 노출된다. 문안 정제 필요 여부는 잔여 작업으로 남는다([01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)) |

RAISE 지점은 라이브 pg_proc.prosrc 전수 조회로 확인한 셋이다 — private.calc_efficiency_core는 language sql이라 RAISE를 두지 않고 기간 검증은 전부 호출측 래퍼가 한다.

## 도메인별 집계

| 네임스페이스 | 코드 수 | 산출 |
|--------|:-------:|------|
| ai | 3 | src |
| auth | 5 | src |
| board | **7** | src(link_cross_project는 2026-08-02 DB 전용 → src 이동) |
| **bug_report** | **8** | src(2026-08-06 신설 — RAISE 3 + 앱 전용 5) |
| common | 5 | src |
| cron | 1 | src |
| **document** | **8** | src |
| efficiency | 1 | DB 전용 |
| log | 8 | src |
| mail | 4 | src |
| onb | 1 | src |
| **project** | **7** | src(checklist_mismatch는 2026-08-02 Phase 3-W2 신설) |
| settings | 3 | src |
| task | 7 | src |
| **team** | **12** | src(not_sys_admin은 2026-08-06 신설) |
| **합계** | **80** | src 79 + DB 전용 1 |

검산: 3+5+7+8+5+1+8+1+8+4+1+7+3+7+12 = **80**.
산출별 검산 — src 3+5+7+8+5+1+8+8+4+1+7+3+7+12 = **79**, DB 전용 1종(efficiency.invalid_period), 합 **80**.
**폐지 1종**(board.link_cross_team)은 어느 쪽에도 세지 않는다 — board는 link_cross_team이 빠지고 link_cross_project가 들어와 **7종을 유지**한다.
2026-08-06 증분 **9종** — bug_report 8 + team.not_sys_admin 1. 네임스페이스는 bug_report 하나가 늘어 14 → **15**다.

## 관련 문서

- [04_id_conventions.md](./04_id_conventions.md) — 에러 코드 형식·채번 규약
- [03_enums_state_machines.md](./03_enums_state_machines.md) — 상태 전이와 대응 코드
- [../02_features/README.md](../02_features/README.md) — 도메인별 에러 코드 등재 위치
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 문서의 미러)
