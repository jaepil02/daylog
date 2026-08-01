# 에러 코드 사전

> **대상**: DayLog 변이·RPC·Route Handler·집계 함수가 반환하는 도메인 에러 코드 전수
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 간트 선후행 링크(db_migration/0680_task_links.sql) 신설로 board 네임스페이스가 2종에서 7종으로 늘고 DB 전용 코드 판정으로 전수를 51종에서 **56종**으로 재확정. 라이브 pg_proc RAISE 전수(29종) 대조로 DB 전용 등재 기준(발화 가능성)을 명문화
> **원천**: daylog/src 전수 grep(따옴표로 감싼 소문자 점 표기 리터럴 전수 · 확장자 형태 제외) · daylog/src/lib/data/session.ts(toApiError 판정 순서) · daylog/src/lib/data/mutations/taskLinks.ts(refineLinkError) · 라이브 pg_proc.prosrc RAISE 전수(29종) · .omc/handoffs/asbuilt/db_facts.md §9-1 · app_facts.md §4

에러는 **{namespace}.{snake_case} 코드 + HTTP 상태**로 반환한다. 로그인 실패는 계정 존재 여부를 구분하지 않는 통일 응답을 쓰고 비소유 자원은 404로 존재를 감춘다. 클라이언트 검증은 UX 보조이며 **서버 검증(RLS·CHECK·트리거·RPC)이 최종 판단**이다. 본 표는 DayLog 전 문서에 등장하는 명시 에러 코드의 **유일 정본**이며, 새 코드는 여기서만 채번한다 — [06_api/02_errors.md](../06_api/02_errors.md)는 미러다.

전수는 **56종 · 12네임스페이스**다: auth · common · cron · team · task · log · board · mail · ai · settings · onb · efficiency.

## 정본 산식

**앱 소스 전수 grep 55종 + 앱에 문자열이 없고 DB 함수 RAISE로만 존재하는 1종의 합집합으로 56종**이다. 종수와 네임스페이스 수 모두 두 산출을 더한다.

| 산출 | 종수 | 네임스페이스 | 근거 |
|------|:----:|:----:|------|
| daylog/src 전수 grep | 55 | 11 | 앱 실사용 코드. 문자열 리터럴 기준이며 컬럼 참조(tasks.team_id)는 제외한다 |
| DB 전용(앱 소스에 문자열 없음) | 1 | 1 | efficiency.invalid_period — efficiency 네임스페이스는 **앱 소스에 등장하지 않는다** |
| **합집합** | **56** | **12** | |

**세는 기준을 밝히는 이유**: 앱 소스만 grep하면 55종 · 11네임스페이스가 나오고(.omc/handoffs/asbuilt/app_facts.md §5의 독립 측정과 네임스페이스별 종수까지 일치한다), 여기에 DB 전용 1종을 더해야 56종 · 12네임스페이스가 된다. **두 값은 어긋난 것이 아니라 산출 범위가 다르다** — 앱 계약만 볼 때는 55종 · 11네임스페이스, DB RAISE까지 포함한 전수는 56종 · 12네임스페이스다. 본 문서는 사용자에게 도달하는 코드의 전수를 다루므로 **후자를 정본으로 삼는다**.

앱 기준 네임스페이스별 종수: ai 3 · auth 5 · board 7 · common 5 · cron 1 · log 8 · mail 4 · onb 1 · settings 3 · task 7 · team 11 = **55**.

### DB 전용 코드의 등재 기준 — 발화 가능성

라이브 pg_proc의 RAISE 문자열은 **29종**이며(2026-08-01 실측) 그중 26종은 src grep 결과에 이미 포함된다. 앱 소스에 없는 나머지 **3종** 중 **1종만 등재한다**.

등재 기준은 **앱 경로에서 실제로 발화할 수 있는가**다. 발화할 수 없는 코드를 계약에 올리면 구현자가 없는 분기를 만들고 검증자는 재현되지 않는 항목을 붙들게 된다.

| DB 전용 후보 | 발화 지점 | 등재 | 근거(2026-08-01 실측) |
|------|------|:---:|------|
| efficiency.invalid_period | public.calc_efficiency · public.member_summary · public.team_overview의 기간 검증 | **등재** | 앱이 사용자 선택 기간으로 이 셋을 호출한다 — 366/365일 초과 입력이 실제로 도달한다 |
| team.last_admin_protected | public.profiles_last_admin_guard(BEFORE UPDATE OF is_admin) | 미등재 | **앱에 profiles.is_admin을 UPDATE하는 경로가 없다.** profiles UPDATE는 표시명·근무시각뿐이고(mutations/team.ts · settings.ts), 계정 발급은 INSERT라 BEFORE UPDATE 가드가 발화하지 않으며, /api/admin/users는 GET만 있다. 마지막 관리자 보호의 앱 표면은 api/admin/deactivate/route.ts의 자체 검사가 내는 **team.not_admin(403)**이다 |
| notification.field_locked | public.notifications_column_guard | 미등재 | 앱의 notifications 갱신 경로는 read_at·snooze_until 두 컬럼뿐이며 가드가 허용하는 컬럼과 정확히 일치한다 — 앱에서 발화시킬 수 없는 내부 무결성 가드다 |

두 미등재 코드는 **DB 계층에는 살아 있다** — 서버 롤·마이그레이션·향후 관리 화면이 해당 컬럼을 건드리면 발화한다. 앱에 그 경로가 생기면 그때 전수에 편입한다.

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

2단계의 400 고정은 **toApiError가 반환한 직후의 값**이며, 호출부가 그 위에서 상태·문안을 다시 지정할 수 있다. 링크 축이 이 경로를 쓴다 — daylog/src/lib/data/mutations/taskLinks.ts의 refineLinkError가 RAISE 원문(message가 code와 같은 경우)만 골라 상태와 한국어 문안으로 교체한다. 그래서 board.link_cycle·board.link_cross_team은 400이 아니라 **422**로 나간다. mutations/tasks.ts의 refineTaskDatesError가 같은 계약이다.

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
| board | 계층·기간 조작 검증 | 태스크 생성·삭제 권한 위반은 board 전용 코드가 아니라 auth.forbidden(RLS 기본 매핑)으로 나간다 |
| ai | 요약 생성·기간·상한 | LLM 경로 고유 |
| efficiency | 조회 기간 검증 | DB RAISE 전용 — 앱이 문안을 정제하지 않는다 |
| settings | 근무시간·근무 정책 검증·관리자 전용 판정 | 카테고리·프로필 사진 관련 코드는 없다(해당 검증 표면 미구현) |
| mail | 발송 가능 여부·상한·SMTP 결과 | 발송 경로 고유 |
| onb | 온보딩 완료 절차 | 열람 범위 고지 미수락 1종만 남는다 |

**설계에 없는 표면에는 네임스페이스를 만들지 않는다.** 12종은 실제로 코드를 발생시키는 표면의 전수다.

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

### team — 팀·권한 (11종)

| 코드 | HTTP | 발생 위치(대표) | 의미 |
|------|:----:|-----------|------|
| team.not_admin | 403 | api/admin/_lib/guard.ts · deactivate/route.ts · invite/cancel/route.ts · handover/route.ts · mutations/team.ts · lib/data/session.ts · components/team/errors.ts | 관리자 권한 필요(마지막 관리자 보호 포함) |
| team.not_leader | 403 | mutations/team.ts | 팀장 권한 필요 |
| team.not_member | 403 | mutations/team.ts | 대상 사용자가 그 팀 소속이 아님 |
| team.field_locked | 403 | mutations/team.ts · tasks_column_guard · task_issues_guard 트리거 | 리더 전용 **9컬럼**(담당자·팀·제목·설명·중요도·난이도·시작일·마감 시각·상위 태스크) 변경 시도. 팀 이동(team_id)은 리더로도 부족하고 관리자 전용이다 |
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
| board.link_cross_team | 422 | task_links_guard 트리거 RAISE → refineLinkError 정제 | 서로 다른 팀의 태스크 연결 |
| board.link_forbidden | 403 | mutations/taskLinks.ts — RLS task_links_insert/update/delete 위반(42501) | 의존관계 편집 권한 없음(리더·관리자 전용) |

- 링크 5종은 **db_migration/0680_task_links.sql**이 도입한 간트 선후행 의존관계 축이다. 무결성은 제약 2종(task_links_no_self · task_links_pair_uniq)과 트리거 task_links_guard가, 권한은 RLS가 강제하며 앱은 문안만 정제한다.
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
| board | **7** | src(링크 5종 신설 포함) |
| common | 5 | src |
| cron | 1 | src |
| efficiency | 1 | DB 전용 |
| log | 8 | src |
| mail | 4 | src |
| onb | 1 | src |
| settings | 3 | src |
| task | 7 | src |
| team | 11 | src |
| **합계** | **56** | src 55 + DB 전용 1 |

검산: 3+5+7+5+1+1+8+4+1+3+7+11 = **56**.
산출별 검산 — src 3+5+7+5+1+8+4+1+3+7+11 = **55**, DB 전용 efficiency.invalid_period **1**, 합 **56**.

## 관련 문서

- [04_id_conventions.md](./04_id_conventions.md) — 에러 코드 형식·채번 규약
- [03_enums_state_machines.md](./03_enums_state_machines.md) — 상태 전이와 대응 코드
- [../02_features/README.md](../02_features/README.md) — 도메인별 에러 코드 등재 위치
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 문서의 미러)
