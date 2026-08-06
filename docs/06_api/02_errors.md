# 06_api / 02 에러 응답 (Errors)

> **대상**: DayLog 변이 함수(ApiError) · RPC · Route Handler의 에러 포맷·상태코드·네임스페이스별 코드 미러
> **개정일**: 2026-08-06 — 정본 재동기화: **bug_report 네임스페이스 8종 등재** · team 11 → **12종**(not_sys_admin)으로 전수 71 → **80종 · 네임스페이스 14 → 15종**. 상호배타 CHECK(23514) 경로와 관리자 가드 2종의 코드 분리 근거를 함께 적는다
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 협업 표면 신설로 board·task 도메인 코드 추가
> **개정일**: 2026-08-02(2차) — Phase 2·3 미러 재동기화: **document 네임스페이스 8종** 등재 · project 5 → **7종**(milestone_mismatch · checklist_mismatch) · board.link_cross_project의 src 이동 반영으로 전수 61 → **71종 · 네임스페이스 14종**
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: **project 네임스페이스 5종 신설** · board.link_cross_project 신설 · **board.link_cross_team 폐지**로 전수 56 → **61종 · 네임스페이스 13종**
> **개정일**: 2026-08-01 — **전면 재작성**. 구 미러(13도메인 72종)를 실측값 **56종 · 네임스페이스 12종**으로 교체한다. 앱 소스에 문자열이 없는 코드를 걷어내고 board.link 계열 5종을 반영한다
> **원천**: daylog/src 전수 grep(namespace.snake_case 문자열 — **79종** · 2026-08-06 실측) · db_migration 함수 RAISE 전용 1종 · daylog/src/lib/data/session.ts(toApiError) · daylog/src/lib/data/mutations/ **18파일**(bug-reports.ts 추가) · daylog/src/app/api/ **17본** · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)(정본)

에러는 {namespace}.{snake_case} 코드로 식별한다. 변이 함수는 실패 시 ApiError(code, status, message)를 throw하고 소비처가 잡아 통지하며, RPC는 같은 코드를 RAISE해 클라이언트 데이터 계층이 ApiError로 재구성하고, Route Handler는 code와 message를 담은 JSON을 HTTP 상태와 함께 반환한다. 세 경로가 같은 코드 공간을 쓴다 — 같은 사유에 두 코드를 두면 클라이언트 분기가 갈린다.

> **본 문서는 미러다.** 아래 표는 **정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)** 를 옮긴 것이다. 신규 코드는 정본에 먼저 등재한 뒤 이 문서에 반영한다 — 반대 순서로 진행하면 미러가 정본을 앞질러 두 문서가 갈린다. 정본 파일의 소유자와 본 문서의 소유자가 다르므로 **여기서 코드를 신설·개명·폐기하지 않는다.**

**전수의 산식은 합집합이다** — 앱 소스에 문자열이 있는 **79종**에, 앱에는 문자열이 없고 DB 함수 RAISE로만 존재하되 앱이 실제로 도달시키는 **1종**(efficiency.invalid_period)을 더해 **80종**이다. 두 축을 나누는 기준은 "코드가 발화할 수 있는가"이지 "앱 소스에 문자열이 있는가"가 아니다. 그래서 다음 두 코드는 전수에서 **제외한다** — DB에 가드가 있어도 앱에 발화 경로가 없기 때문이다.

| 제외 코드 | 제외 근거 |
|-----------|----------|
| team.last_admin_protected | 앱에 profiles.is_admin을 UPDATE하는 경로가 없다. 발급 시드는 upsert(ignoreDuplicates)라 INSERT 경로이고 가드는 BEFORE UPDATE OF is_admin이라 미발화한다. 마지막 관리자 보호는 비활성화 라우트가 **앱 레벨에서 team.not_admin**으로 처리하며, 설정 변이는 is_admin·email·disclosure_ack_at을 명시적으로 제외한다 |
| notification.field_locked | 앱의 알림 갱신은 read_at·snooze_until 두 컬럼뿐이라 컬럼 가드가 허용하는 집합과 정확히 일치한다 |

**board.attachment_not_found도 전수에 없다** — 코드에 존재하지 않는 문자열이다(첨부 부재 응답은 common.not_found / 404다).

## 응답 본문 포맷

**변이 함수·RPC 에러(ApiError)** — 변이 함수는 성공 봉투를 반환하지 않고 실패 시 ApiError를 throw한다.

```json
{
  "code": "auth.unauthenticated",
  "status": 401,
  "message": "로그인이 필요합니다."
}
```

**Route Handler 에러 JSON** — AI·메일·크론·관리자·인증 경로의 에러는 HTTP 상태로 실패를 알리고 본문에 코드와 메시지를 담는다.

```json
{
  "code": "ai.daily_limit_exceeded",
  "message": "AI 요약 1일 생성 한도를 초과했습니다. 내일 다시 시도해 주세요."
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| code | string | {namespace}.{snake_case}. 클라이언트 분기·메시지 매핑의 기준 |
| status | integer | ApiError.status 또는 Route Handler 응답의 HTTP 상태 |
| message | string | 한국어 기본 메시지. 클라이언트가 다국어로 재매핑할 수 있다 |

- 성공 응답은 도메인 문서가 각자 정의한다. 공통 성공 봉투를 두지 않는다 — 조회는 select 결과, RPC는 함수 반환, Route Handler는 도메인별 JSON이다.
- **메시지는 분기 근거가 아니다.** 클라이언트는 code로만 분기하고 message는 표시에만 쓴다.
- Route Handler는 errorResponse(code, status, message)로 만들고 성공은 okResponse(data, status)다. **Supabase 원문 오류·키·내부 식별자를 응답에 싣지 않는다.**
- **토스트에 코드 문자열을 노출하지 않는다.** 화면 토스트는 message만 보여 준다.

## 입력 검증 오류와 매핑

변이 함수·RPC는 각자 인라인으로 입력을 검증하고(형식·길이·경계) 실패 시 common.validation_failed(400) 또는 도메인 코드(log.invalid_slot 등)를 낸다. DB CHECK·부분 UNIQUE·FK·RLS 위반은 Postgres 오류를 도메인 코드로 매핑해 전달한다. 클라이언트 인라인 검증은 사용성 보조이며 **DB 제약·RLS가 최종 판단**이다.

### toApiError 판정 순서 — 변경 금지

정본 구현은 daylog/src/lib/data/session.ts다. **순서 자체가 계약이다.**

| 단계 | 판정 | 근거 |
|:----:|------|------|
| ① | 이미 ApiError면 그대로 통과 | 호출부가 만든 코드·문안을 보존한다 |
| ② | **RPC RAISE 정규식** — 메시지가 소문자 점 표기 한 쌍이면 그 문자열을 코드로 승격 | 오버라이드보다 **먼저** 판정한다. RPC가 명시한 코드가 호출부 추정보다 정확하다 |
| ③ | **제약명 매핑**(byConstraint) | SQLSTATE보다 좁은 판정이라 앞에 둔다 |
| ④ | **SQLSTATE 오버라이드 콜백**(on23505 · on23514 · on23503 · on42501) | 호출 컨텍스트가 아는 도메인 코드로 좁힌다 |
| ⑤ | **기본 매핑 폴백** | 아래 표 |

②는 상태를 **400 고정**으로 두고 message를 **코드 문자열 그대로** 남긴다. 그대로 두면 토스트에 코드가 샌다 — 그래서 각 도메인 모듈이 refine 계층으로 상태와 한국어 문안을 되돌린다(아래 절). toApiError는 동결하고 정제를 도메인 쪽에 두는 구조다.

### SQLSTATE 기본 매핑

| SQLSTATE | 의미 | 기본 코드 | HTTP |
|----------|------|----------|:----:|
| 23505 | unique_violation | common.conflict | 409 |
| 23514 | check_violation | common.validation_failed | 400 |
| 23503 | foreign_key_violation | common.invalid_reference | 422 |
| 42501 | insufficient_privilege(RLS) | auth.forbidden | 403 |
| 그 외 | — | common.unknown | 원 상태값이 있으면 그 값, 없으면 500 |

제약명은 supabase-js의 PostgrestError에 독립 필드가 없어 message → details 순으로 정규식 추출한다.

### 제약명 오버라이드 8건

| 제약명 | 코드 | HTTP | 호출 컨텍스트 |
|--------|------|:----:|--------------|
| work_log_entries_task_fk | log.task_not_yours | 422 | 슬롯 기록 쓰기 |
| work_log_entries_task_fk | team.reassign_blocked | 409 | 태스크 담당자 직접 변경 |
| task_issues_task_fk | team.reassign_blocked | 409 | 태스크 담당자 직접 변경 |
| task_links_pair_uniq | board.link_duplicate | 409 | 의존관계 생성 |
| task_links_no_self | board.link_self | 422 | 의존관계 생성 |
| task_attachments_file_size_chk | task.attachment_too_large | 422 | 첨부 메타 등록 |
| task_attachments_file_name_len_chk | common.validation_failed | 400 | 첨부 메타 등록 |
| task_attachments_mime_type_len_chk | common.validation_failed | 400 | 첨부 메타 등록 |

**같은 제약이 호출 컨텍스트에 따라 다른 코드로 갈린다.** work_log_entries_task_fk는 기록 쓰기 경로에서 log.task_not_yours이고 담당자 변경 경로에서 team.reassign_blocked다. 판별은 호출부 기준으로 하며 에러 코드에서 역산하지 않는다.

### 42501 컨텍스트 오버라이드 8묶음

| 호출 컨텍스트 | 코드 | HTTP |
|--------------|------|:----:|
| 팀 생성 · 팀원 배정 · 제명 · 역할 변경 · 팀원 프로필 수정 | team.not_admin | 403 |
| 이슈 보고 | task.issue_forbidden | 403 |
| 이슈 태스크 승격 | task.issue_forbidden | 403 |
| 댓글 작성 | task.comment_forbidden | 403 |
| 의존관계 생성·타입 변경·삭제 | board.link_forbidden | 403 |
| 첨부 업로드 · 삭제 | task.attachment_forbidden | 403 |
| 회사 근무 정책 변경 | settings.admin_only | 403 |
| **버그 리포트 내용 수정 · 삭제** | **bug_report.forbidden** | 403 |

**관리자 Route Handler에서는 42501이 발생하지 않는다** — service role이라 RLS를 통과한다. 실패는 가드 단계(team.not_admin · **team.not_sys_admin** / 403)와 상류 호출 결과(auth.invite_failed · auth.email_already_registered), 그리고 **시드 단계의 DB 오류를 정제한 문안**(/api/admin/managers의 SEED_ERROR_TEXT — 23514 상호배타 · 23505 중복)으로 표현된다.

### 0행 승격

UPDATE·DELETE는 RLS의 USING을 통과하지 못하면 오류가 아니라 **0행**으로 끝난다. 영향 행 수를 확인하지 않으면 권한 없는 시도가 성공으로 보인다. 팀 변이(제명·역할 변경·팀원 프로필 수정)는 0행을 team.not_admin / 403으로, 계층 변경·첨부 삭제·이슈 해결은 common.not_found / 404로 승격한다. **버그 리포트 수정·삭제는 bug_report.forbidden / 403으로 승격한다** — 정책이 본인 AND PENDING이라 처리 중으로 넘어간 리포트는 0행이 오고, 그대로 두면 화면이 "저장됨"으로 보인다.

### refine 정제 계층 10종

(종전 판의 제목이 **8종**이었으나 표에 9행이 실려 있었다 — 2026-08-06 실측으로 세어 바로잡고 refineBugReportError를 더해 **10종**으로 확정한다.)

| 정제 함수 | 위치 | 담당 코드군 |
|-----------|------|------------|
| refineTeamError | mutations/team.ts | team 전체 · task.issue 계열 · common 계열 · auth 계열(15종) |
| refineLogError | mutations/worklog.ts | log 계열 · common.validation_failed · auth.unauthenticated + 제약명 1건 |
| refineLeaveError | mutations/leaves.ts | log.leave_invalid_range · log.leave_range_too_long · auth.unauthenticated |
| refineTaskDatesError | mutations/tasks.ts | board.invalid_date_range · common.not_found · auth.unauthenticated · team.field_locked |
| refinePlanError | mutations/plan.ts | board.invalid_hierarchy(나머지는 refineTeamError에 위임) |
| refineLinkError | mutations/taskLinks.ts | board.link_cycle · **board.link_cross_project**(422 · 폐지된 board.link_cross_team을 대체해 2026-08-02 등재 — 종전 판이 "이 표에 없다"고 적었으나 사실이 아니다. 2026-08-06 LINK_ERROR_TEXT 실측으로 정정) · common.not_found + 42501·제약명 오버라이드 |
| refineProjectError | mutations/projects.ts | project.field_locked · project.closed · project.manager_locked · project.not_member · team.not_admin · common.not_found + 42501 → project.forbidden |
| refineCommentError | mutations/comments.ts | task.comment_forbidden · common 계열 · auth 계열 |
| refineOnboardingError | mutations/auth.ts | onb.disclosure_required · auth.unauthenticated |
| **refineBugReportError** | mutations/bug-reports.ts | bug_report.not_sys_admin · bug_report.field_locked · bug_report.invalid_transition · common.not_found + 42501 → bug_report.forbidden · 23514 → common.validation_failed |

정제 공통 규칙은 하나다 — **message가 code와 같을 때만 덮어쓴다.** 호출부가 이미 지정한 문안은 보존한다. Storage 오류는 SQLSTATE가 없어 별도 매퍼(toStorageApiError)가 상태코드와 메시지 정규식으로 판정하며, **버그리포트 축은 같은 계약의 toBugStorageError를 따로 둔다**(bug_report.attachment_* 4종이 여기서 나온다 — task 축과 버킷·정책이 달라 코드를 나눴다).

## 표준 상태코드

| 상태 | 의미 | 예 |
|:----:|------|-----|
| 200 | 조회·수정 성공 | AI 요약 캐시 적중 · 설정 갱신 |
| 201 | 생성 성공 | 계정 발급(/api/admin/invite) |
| 400 | 입력 검증 실패 | 인라인 검증 위반 · 본문 파싱 실패 · 확장자 불일치 |
| 401 | 미인증 | 세션 부재 · 로그인 실패 · 크론 시크릿 불일치 |
| 403 | 권한 없음 | 관리자 전용 경로 · 컬럼 가드 · 열람 범위 고지 미확인 · 가시 범위 밖 댓글·첨부·이슈 접근 |
| 404 | 자원 없음 | 소유·가시 자원 없음(RLS 0행 포함 — 존재 노출 방지) |
| 409 | 충돌 | 중복 · 상태 불일치 · 이미 승격된 이슈 · 이메일 중복 발급 · 미완료 태스크 잔존 |
| 422 | 검증 불가 | 슬롯 경계 오류 · 기간 역전 · 계층 위반 · 휴가 상한 초과 · 인수자 부적격 · 첨부 용량·형식 위반 |
| 429 | 한도 초과 | AI 1일 상한 · 메일 발송량 상한 |
| 500 | 서버 오류 | 분류되지 않은 실패 · 크론 처리 실패 |
| 502 | 상류 실패 | LLM 호출 실패 · SMTP 발송 실패 · 초대 메일 발송 실패 |
| 503 | 서버 미구성 | 크론 시크릿 미설정 — 크론이 비활성이다 |

- **413·415를 쓰지 않는다.** 첨부 용량·형식 위반은 판정 지점이 요청 표면이 아니라 메타 행의 CHECK와 애플리케이션 2차 판정이라 **422**를 쓴다. 프로필 사진 업로드 표면 자체가 없다.
- **cron.unauthorized 하나가 상태 두 개를 갖는다** — 시크릿 미설정은 503, 불일치는 401이다. 운영 로그에서 "서버 미구성"과 "인증 실패"를 분간하기 위한 구분이다.

## 네임스페이스별 코드 (미러 — 80종 전량)

정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다. 아래 **15개 표**가 **80종 전량을 미러링**한다(발췌가 아니다). 앱 소스에 문자열이 없는 코드는 **DB 전용**으로 표기한다.

### common (5)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| common.validation_failed | 400 | 입력 검증 실패 · 본문 파싱 실패. SQLSTATE 23514 기본 매핑 |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행 — 존재 노출 방지) |
| common.conflict | 409 | 중복. SQLSTATE 23505 기본 매핑 |
| common.invalid_reference | 422 | 참조 대상 부재. SQLSTATE 23503 기본 매핑 |
| common.unknown | 500 | 분류되지 않은 서버 오류. toApiError 최종 폴백이며 원 상태값이 있으면 그 값을 쓴다 |

### auth (5)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 보호 표면·변이 요청의 미인증 접근 |
| auth.invalid_credentials | 401 | 로그인 실패 · 초대·복구 링크 만료·재사용·위조. **사유를 구분하지 않는 단일 응답**이다 |
| auth.forbidden | 403 | 42501 기본 매핑. 컨텍스트 오버라이드가 없을 때의 폴백 |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(비활성 계정 포함) |
| auth.invite_failed | 502 | 초대 메일 발송·인증 사용자 생성·재시드 실패 |

### onb (1)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| onb.disclosure_required | 403 | 열람 범위 고지 미확인 상태의 온보딩 완료 시도. complete_onboarding이 어떤 쓰기보다 먼저 거부한다 |

### log (8)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.invalid_slot | 422 | 30분 경계가 아닌 슬롯 시각 |
| log.category_archived | 422 | 보관된 카테고리로 기록 시도 |
| log.entry_limit_exceeded | 422 | 슬롯 항목 수 상한 초과. **효율 v6에서 상한 강제가 폐지돼 현재 발화 지점이 없다** — 사전 등재만 유지한다 |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 항목 추가 시도 |
| log.duplicate_task_entry | 409 | 같은 슬롯에 같은 태스크를 중복 연결 |
| log.task_not_yours | 422 | 본인 담당이 아닌 태스크를 기록에 연결 시도(복합 FK 위반) |
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름 |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과. **취소에는 이 상한을 걸지 않는다** |

### board (7)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| board.invalid_date_range | 422 | 마감일이 시작일보다 앞섬 |
| board.invalid_hierarchy | 422 | 자기참조 · 순환 참조 · 3단계 초과 계층 조작 |
| board.link_cycle | 422 | 의존관계가 순환됨 — 이미 반대 방향으로 이어져 있다 |
| board.link_cross_project | **400(현행)** | **DB 전용** — 프로젝트 경계를 넘는 연결·이동 시도. 양쪽 미배정이면 허용된다. 설계값은 422이나 정제 계층이 없어 코드 문자열이 그대로 나간다 |
| board.link_self | 422 | 태스크를 자기 자신과 연결 시도 |
| board.link_duplicate | 409 | 이미 연결된 두 태스크를 다시 연결 시도 |
| board.link_forbidden | 403 | 팀원의 의존관계 편집 시도. 편집은 팀 리더·관리자 전용이다 |

### project (7)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| project.field_locked | 403 | admin 전용 컬럼(code · manager_id · status · archived_at) 변경 시도 · 권한 없는 tasks.project_id 지정·변경 |
| project.not_member | 422 | 담당자가 그 프로젝트의 현재 멤버가 아닌 상태로 태스크에 프로젝트를 지정 · 투입 중이 아닌 프로젝트를 기록 항목에 직접 지정(0780) |
| project.closed | 422 | 종료·보관된 프로젝트에 인력 투입 또는 산출물 등록 시도 |
| project.manager_locked | 422 | PM 본인 철수 시도 — 관리자가 PM을 먼저 바꿔야 한다 |
| project.forbidden | 403 | **앱 전용** — 프로젝트·마일스톤·체크리스트 변이의 RLS 거부(42501)를 각 refine이 덮어쓴 코드. DB RAISE 지점이 없다 |
| **project.milestone_mismatch** | 422 | 태스크와 다른 프로젝트의 마일스톤 연결 시도(Phase 2 · 0770) |
| **project.checklist_mismatch** | 422 | 체크리스트 항목에 다른 프로젝트의 문서 연결 시도(Phase 3-W2 · 0790) |

**정제가 전 경로에 갖춰졌다(2026-08-02)** — 태스크 생성·수정의 refineTeamError 매핑 표에 project.field_locked·project.not_member가, 간트 링크 경로에 board.link_cross_project가 등재돼 종전의 "보드 경로 정제 없음" 결함은 해소됐다.

### document (8 · Phase 2 신설)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| document.field_locked | 403 | 문서번호·소속 프로젝트 변경 시도 · GUC 신호 없는 정본 포인터 변경 |
| document.not_author | 403 | 작성 권한(VIEWER 제외 참여) 없는 버전 업로드 · 업로더 본인이 아닌 검토 요청 |
| document.archived | 422 | 폐기된 문서에 버전 추가 시도 |
| document.invalid_transition | 422 | DRAFT가 아닌 버전의 검토 요청 · IN_REVIEW가 아닌 버전의 승인·반려 |
| document.comment_required | 422 | 사유 없는 반려 |
| document.forbidden | 403 | **앱 전용** — 문서 변이의 RLS 거부(42501) 또는 UPDATE 0행 |
| document.too_large | 422 | **앱 전용** — 업로드 선검증(50MB 초과) |
| document.type_blocked | 422 | **앱 전용** — 업로드 선검증(허용 MIME 18종 밖) |

### task (7)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| task.issue_forbidden | 403 | 권한 없는 이슈 보고 또는 태스크 승격 시도 |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도 — 작성 후 수정할 수 없다 |
| task.issue_resolution_immutable | 403 | 이미 기록된 처리 내용의 변경 시도. NULL에서 값으로 **1회만** 허용한다 |
| task.comment_forbidden | 403 | 가시 범위 밖 태스크·이슈에 대한 댓글 작성 시도 |
| task.attachment_forbidden | 403 | 업로드 권한 없는 첨부 등록 또는 권한 없는 삭제·조회 시도 |
| task.attachment_too_large | 422 | 첨부 용량 상한(10MB) 초과 |
| task.attachment_type_not_allowed | 422 | 허용 목록(13종) 밖 MIME 타입 첨부 시도 |

### ai (3)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| ai.empty_period | 422 | 기간 내 기록 0건 |
| ai.daily_limit_exceeded | 429 | 1일 생성 상한 초과. claim_ai_usage가 원자적으로 판정한다 |
| ai.generation_failed | 502 | LLM 호출 실패 또는 구조화 출력 검증 실패. GA 폴백 모델까지 실패한 경우를 포함한다 |

### mail (4)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| mail.disabled | 409 | 수신 마스터 토글이 꺼진 상태의 발송 요청 |
| mail.empty_period | 409 | 대상 기간 기록 0건으로 보낼 리포트가 없음 |
| mail.daily_quota_exceeded | 429 | 개인 요청형 상한 또는 전 사용자 합산 상한(500건) 초과 |
| mail.send_failed | 502 | SMTP 발송 실패 |

### cron (1)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| cron.unauthorized | 401 · 503 | Bearer 시크릿 불일치는 **401**, 시크릿 미설정은 **503**이다. 미설정을 통과시키지 않는 fail-closed 설계다 |

### efficiency (1)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| efficiency.invalid_period | 400 | 기간이 NULL이거나 역전이거나 상한(365·366일)을 초과. calc_efficiency · member_summary · team_overview 초입이 공통으로 RAISE한다. **DB 전용 — 앱 소스에 이 문자열이 없다** |

- **앱에 문자열이 없다는 것이 도달 불가를 뜻하지 않는다.** 사용자가 고른 기간이 그대로 세 함수에 실려 가므로 상한 초과 입력이 실제로 서버에 닿는다. 화면 검증은 시작일 ≤ 종료일만 보고 **기간 길이는 보지 않는다.**
- **정제 계층을 거치지 않는 유일한 코드다.** refine 표에 없어 toApiError의 RPC RAISE 승격 결과가 그대로 나간다 — 상태 400 고정에 message가 코드 문자열이라 **토스트에 코드가 노출된다.** 다른 코드는 전부 도메인 모듈이 상태·한국어 문안을 되돌린다.

### settings (3)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| settings.admin_only | 403 | 회사 근무 정책 변경을 비관리자가 시도 |
| settings.invalid_work_hours | 422 | 근무 시각 형식 오류 또는 종료 ≤ 시작 |
| settings.invalid_work_schedule | 422 | 일별 근무 window 역전(퇴근 ≤ 출근) · 출근 창 역전 · 정책값 범위 위반 |

### team (12)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| team.not_admin | 403 | 관리자 권한이 필요한 작업을 비관리자가 시도. **마지막 관리자 보호·자기 계정 조작 차단도 이 코드다.** 판정식은 **0860부터 `is_admin OR is_sys_admin`**이라 sys_admin은 이 403을 받지 않는다. ~~is_sys_admin 부여·회수도 이 코드~~는 **0840판까지의 규칙이고, 0860이 team.not_sys_admin으로 되돌렸다**(is_admin 부여도 같이 옮겨 갔다) |
| **team.not_sys_admin** | 403 | 시스템 관리자 권한이 필요한 작업을 비-sys_admin이 시도 — GET·POST /api/admin/managers 진입 가드, 그리고 **POST /api/admin/invite에 폐지된 isAdmin 플래그를 전달한 경우**(admin이 admin을 만드는 경로 차단) |
| team.not_leader | 403 | 팀장 권한이 필요한 조회·할당·컬럼 편집을 팀원이 시도 |
| team.not_member | 403 | 대상 사용자가 해당 팀 소속이 아님 |
| team.field_locked | 403 | 리더 전용 컬럼(담당자 · 팀 · 난이도 · 시작일 · 마감)을 권한 없이 변경 |
| team.assignment_requires_team | 422 | 태스크에 팀을 지정하지 않은 생성 시도 |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성 계정이거나 대상자 본인 |
| team.handover_target_not_member | 422 | 인수자가 이관 대상 태스크의 소속 팀에 속해 있지 않음 |
| team.reassign_blocked | 409 | 재지정 RPC를 거치지 않은 담당자 직접 변경 |
| team.member_has_tasks | 409 | 담당 중인 미완료 태스크가 있는 팀원의 제명 시도 |
| team.team_has_tasks | 409 | 태스크가 남아 있는 팀의 삭제 시도 |
| team.issue_already_promoted | 409 | 이미 태스크로 승격된 이슈의 재승격 시도 |

### bug_report (8 · 2026-08-06 신설)

발생 위치가 셋으로 갈린다 — **트리거·RPC RAISE 3종**(not_sys_admin · field_locked · invalid_transition) · **앱 전용 5종**(forbidden · attachment 4종).

| 코드 | HTTP | 상황 |
|------|:----:|------|
| bug_report.not_sys_admin | 403 | 시스템 관리자가 아닌 세션의 상태 전이 시도(update_bug_report_status RPC 단일 발화 지점) |
| bug_report.field_locked | 403 | 작성자가 content 외 컬럼(status · resolution · resolver_id · resolved_at · reporter_id · created_at · id)을 변경 시도 |
| bug_report.invalid_transition | 422 | **같은 상태로의 전이 시도**. 통과시키면 처리 흔적이 조용히 갱신되고 작성자에게 같은 알림이 다시 간다 |
| bug_report.forbidden | 403 | 리포트 수정·삭제 권한 없음 — RLS 42501 오버라이드 + **0행 승격**(정책이 본인 AND PENDING이라 처리 중 리포트는 에러가 아니라 0행이 온다) |
| bug_report.attachment_too_large | 422 | 10MB 초과(Storage 413) |
| bug_report.attachment_type_not_allowed | 422 | 허용 MIME 밖(Storage 415) — 버킷 15종 · 앱 선검증 13종 |
| bug_report.attachment_forbidden | 403 | 리포트 첨부 접근 권한 없음(Storage 403) |
| bug_report.attachment_limit | 422 | 리포트당 첨부 5개 상한 초과(앱 선검증) |

- 내용 길이(1~4000자) 위반은 bug_report 코드가 아니라 **common.validation_failed(400)** 이다.
- **상호배타 CHECK 위반(profiles_admin_axes_exclusive_chk)은 SQLSTATE 23514**로 올라와 common.validation_failed(400) 기본 매핑을 타며, /api/admin/managers가 한국어 문안으로 정제한다 — 전용 코드를 채번하지 않았다.

### 네임스페이스별 종수

| 네임스페이스 | common | auth | onb | log | board | task | ai | mail | cron | efficiency | settings | team | project | document | bug_report | 합계 |
|--------------|:------:|:----:|:---:|:---:|:-----:|:----:|:--:|:----:|:----:|:----------:|:--------:|:----:|:-------:|:--------:|:----------:|:----:|
| 종수 | 5 | 5 | 1 | 8 | 7 | 7 | 3 | 4 | 1 | 1 | 3 | 12 | 7 | 8 | 8 | **80** |

- 앱 소스 문자열 **79종** + DB 전용 **1종**(efficiency.invalid_period) = **80종 · 15네임스페이스**다. board는 7종을 유지한다 — link_cross_team이 빠지고 link_cross_project가 들어왔으며, 후자는 2026-08-02 taskLinks.ts 정제 표에 등재돼 DB 전용에서 src 산출로 옮겨 갔다.
- 검산: 5+5+1+8+7+7+3+4+1+1+3+12+7+8+8 = **80**.
- **2026-08-06 증분 9종** — bug_report 8 + team.not_sys_admin 1. 네임스페이스는 bug_report 하나가 늘어 14 → **15**다.
- **타임시트·빠른기록 전용 네임스페이스를 두지 않는다.** 타임시트 확정 기능이 없고, 빠른기록은 슬롯 기록과 같은 log 코드를 쓴다.
- 관리자 경로의 가드 실패는 **team.not_admin으로 통일**한다. 같은 판정을 DB 계층에서도 team.not_admin으로 내고 있어 두 코드를 병행하면 클라이언트 분기가 갈린다. **시스템 관리자 가드만 예외로 team.not_sys_admin을 쓴다** — 판정 컬럼이 is_admin이 아니라 is_sys_admin이고 두 축이 상호배타라, 같은 코드를 쓰면 "관리자인데 관리자 권한이 없다"는 응답이 나온다. 같은 이유로 **버그리포트 도메인의 bug_report.not_sys_admin과도 코드를 나눈다** — 축은 같지만 실패 지점이 계정 발급이라 도메인 코드를 실으면 사용자·로그가 모두 오독한다.
- **board.attachment_not_found는 존재하지 않는다.** 첨부 조회·삭제의 부재 응답은 common.not_found / 404다(daylog/src/lib/data/mutations/attachments.ts의 주석 한 곳이 board 접두로 적었으나 코드가 던지는 값이 아니다).

## 관련 문서

- 계층 규약·인증·판정 순서 상세 → [01_conventions.md](./01_conventions.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- RLS 정책·거부 시나리오 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 위반 코드 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 표면 총괄·파일 목차 → [README.md](./README.md)
