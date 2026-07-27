# 06_api / 02 에러 응답 (Errors)

> **대상**: DayLog 변이 함수(ApiError) · RPC · Route Handler의 에러 포맷·상태코드·도메인별 코드 미러
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제 권한 축소 + 협업 표면(댓글·첨부·이슈 처리 내용) 신설로 board·task 도메인에 7종 추가(64→71종)
> **개정일**: 2026-07-26 — 타인 배정 태스크의 team_id 필수화(tasks_insert 네 번째 조건)로 team.assignment_requires_team 1종 신설(71→72종, D-18)
> **원천**: .omc/handoffs/design_contract.md(11절 채번 정책 — 에러 코드 도메인 13종) · [../02_features](../02_features/README.md) 각 도메인 에러 표 · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · .omc/handoffs/rbac_task_creation_change.md(4-3절 — 신규 에러 코드 7종 채번 정본) · .omc/handoffs/metric_integrity_guard.md(4-1절 — team.assignment_requires_team 채번 정본)

에러는 {domain}.{snake_case} 코드로 식별한다. 변이 함수는 실패 시 ApiError(code, status, message)를 throw하고 소비처가 잡아 통지하며, RPC는 같은 코드를 RAISE해 클라이언트 데이터 계층이 ApiError로 재구성하고, Route Handler는 { code, message } JSON을 HTTP 상태와 함께 반환한다. 세 경로가 같은 코드 공간을 쓴다 — 같은 사유에 두 코드를 두면 클라이언트 분기가 갈린다.

> **본 문서는 미러다.** 아래 도메인별 코드 표는 **정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)** 를 그대로 옮긴 것이다. 신규 코드는 정본에 먼저 등재한 뒤 이 문서에 반영한다 — 반대 순서로 진행하면 미러가 정본을 앞질러 두 문서가 갈린다. 정본 파일의 소유자와 본 문서의 소유자가 다르므로 **여기서 코드를 신설·개명·폐기하지 않는다.**
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. log.entry_limit_exceeded는 사전 등재만 유지하고 발화 지점이 없다 — **에러 코드 수는 그대로다**

---

## 응답 본문 포맷

**변이 함수·RPC 에러 (ApiError)** — 변이 함수는 성공 봉투를 반환하지 않고 실패 시 ApiError를 throw한다. 인스턴스가 담는 필드는 다음과 같다.

```json
{
  "code": "auth.unauthenticated",
  "status": 401,
  "message": "로그인이 필요하다."
}
```

**Route Handler 에러 JSON** — AI·메일·크론·관리자 경로의 에러는 HTTP 상태로 실패를 알리고 본문에 코드와 메시지를 담는다.

```json
{
  "code": "ai.daily_limit_exceeded",
  "message": "AI 요약 1일 생성 한도를 초과했다. 내일 다시 시도한다."
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| code | string | {domain}.{snake_case}. 클라이언트 분기·메시지 매핑의 기준 |
| status | integer | ApiError.status 또는 Route Handler 응답의 HTTP 상태 |
| message | string | 한국어 기본 메시지. 클라이언트가 다국어로 재매핑할 수 있다 |

- 성공 응답은 도메인 문서가 각자 정의한다. 공통 성공 봉투를 두지 않는다 — 조회는 select 결과, RPC는 함수 반환, Route Handler는 도메인별 JSON이다.
- **메시지는 분기 근거가 아니다.** 클라이언트는 code로만 분기하고 message는 표시에만 쓴다.

---

## 입력 검증 오류

변이 함수·RPC는 각자 인라인으로 입력을 검증하고(형식·길이·경계) 실패 시 common.validation_failed(400) 또는 도메인 코드(log.invalid_slot 등)를 낸다. DB CHECK·부분 UNIQUE·FK·RLS 위반은 Postgres 오류 코드를 도메인 코드로 매핑해 전달한다.

- 클라이언트 인라인 검증은 사용성 보조이며 **DB 제약·RLS가 최종 판단**이다.
- **매핑은 2단계다.** ① Postgres 오류 코드의 기본 매핑을 적용하고 ② **호출 컨텍스트 오버라이드**로 도메인 코드까지 좁힌다. 클라이언트 데이터 계층은 어느 변이·어느 RPC를 호출했는지 알고 있으므로, 같은 오류 코드라도 호출부에 따라 다른 도메인 코드로 재매핑한다.

| Postgres 오류 | 기본 매핑 | 대표 오버라이드 |
|--------------|----------|----------------|
| 23514(CHECK 위반) | common.validation_failed / 400 | **daily_work_schedules write**(일별 근무 window 시각 역전 — 퇴근 ≤ 출근) → **log.invalid_work_schedule / 422** · **app_settings write**(회사 정책값 오류 — 출근 창 역전·기준 근무·휴게 범위 위반) → **settings.invalid_work_policy / 422** · profiles 근무시간 write → settings.invalid_work_policy / 422 |
| 23505(UNIQUE·부분 UNIQUE 위반) | common.validation_failed / 400 | categories 이름 중복 → settings.duplicate_category / 409 · work_log_entries (work_log_id, task_id) → log.duplicate_task_entry / 409 |
| 23503(FK 위반) | common.validation_failed / 400 | work_log_entries의 복합 FK 위반 → team.reassign_blocked / 409(담당자 변경은 reassign_task RPC로만 하라는 신호다) |
| 42501(RLS·권한 위반) | common.not_found / 404 | team_members·teams write → team.not_admin / 403 · categories·app_settings write → settings.admin_only / 403 · 컬럼 가드 → team.field_locked / 403 |
| 28000(미인증) | auth.unauthenticated / 401 | — |

- **42501의 기본값이 403이 아니라 404인 이유**: RLS가 0행으로 만든 비가시 자원은 "권한이 없다"가 아니라 "없다"로 응답해야 존재가 노출되지 않는다. 명시적 권한 판정(가드 트리거·헬퍼 검증)에서 나온 거부만 403으로 좁힌다.
- **오버라이드 매핑표는 각 도메인 문서가 소유한다.** 판별은 호출부 기준으로 하며 에러 코드에서 역산하지 않는다.
- **관리자 Route Handler(/api/admin/*)에서는 42501이 발생하지 않는다** — service role이라 RLS를 통과한다. 실패는 가드 단계(team.not_admin / 403)와 상류 호출 결과(auth.invite_failed · auth.email_already_registered)로 표현된다.

---

## 표준 상태코드

| 상태 | 의미 | 예 |
|:----:|------|-----|
| 200 | 조회·수정 성공 | AI 요약 캐시 적중 · 설정 갱신 |
| 201 | 생성 성공 | 태스크 생성 · 댓글 작성 · 첨부 등록 · 타임시트 확정 · 계정 발급 |
| 400 | 입력 검증 실패 | 인라인 검증 위반 · 페이지네이션 파라미터 범위 위반 |
| 401 | 미인증 | 세션 부재 · 로그인 실패 · CRON_SECRET 불일치 |
| 403 | 권한 없음 | 온보딩 미완료 접근 · 비활성 계정의 인증 이후 접근 · 관리자 전용 경로 · 컬럼 가드 · 팀원의 태스크 생성·삭제 시도 · 이슈 처리 내용 재기록 · 가시 범위 밖 댓글·첨부 접근 |
| 404 | 자원 없음 | 소유·가시 자원 없음(RLS 0행 포함 — 존재 노출 방지) · AI 캐시 부재 |
| 409 | 충돌 | 중복 · 상태 불일치 · 이미 승격된 이슈 · 이미 대체된 타임시트 · 이메일 중복 발급 |
| 413 | 페이로드 초과 | 프로필 사진 용량 상한 초과 |
| 415 | 미지원 형식 | 프로필 사진 MIME 차단 |
| 422 | 검증 불가 | 슬롯 경계 오류 · 기간 역전 · WBS 계층 위반 · 휴가 기간 상한 초과 · 인수자 부적격 · 첨부 용량·형식 위반 |
| 429 | 한도 초과 | AI 1일 상한 · 메일 발송량 상한 |
| 500 | 서버 오류 | 분류되지 않은 실패 · 원자 시드 부분 실패 · 크론 처리 실패 |
| 502 | 상류 실패 | LLM 호출 실패 · SMTP 발송 실패 · 초대 메일 발송 실패 · 공휴일 외부 소스 실패 |

---

## 도메인별 코드 (미러 — 13도메인 72종 전량)

정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다. 아래 13개 표가 **72종 전량을 미러링**한다(발췌가 아니다).

### common (4)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행 — 존재 노출 방지) |
| common.validation_failed | 400 | 입력·조회 파라미터 스키마 검증 실패 |
| common.invalid_pagination | 400 | 페이지·페이지 크기 파라미터 범위 위반(F-CMN-05) |
| common.internal_error | 500 | 분류되지 않은 서버 오류 — 사용자에게는 일반 문안으로 통지한다 |

### auth (7)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 보호 라우트·변이 요청의 미인증 접근(F-AUTH-03) |
| auth.invalid_credentials | 401 | 로그인 실패(계정 존재 여부를 구분하지 않는 통일 응답) · 비밀번호 변경 시 현재 비밀번호 불일치 |
| auth.onboarding_required | 403 | 최초 확인 미완료 상태의 보호 자원 접근(F-ONB-02) |
| auth.account_deactivated | 403 | 비활성 계정의 **인증 이후** 표면 접근 — 로그인 응답에는 쓰지 않는다(F-AUTH-09) |
| auth.reset_link_invalid | 400 | 만료·사용 완료된 비밀번호 재설정 링크(F-AUTH-05) |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(비활성 계정 포함, F-AUTH-06) |
| auth.invite_failed | 502 | 초대 메일 발송 또는 인증 사용자 생성 실패(F-AUTH-06) |

### onb (3)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| onb.already_completed | 409 | ~~이미 완료된 온보딩의 재완료 요청(F-ONB-02)~~ — **현재 어떤 표면도 발생시키지 않는다.** complete_onboarding은 멱등이라 재호출을 거부하지 않는다([03_auth.md](./03_auth.md) §6 멱등). 코드는 등재만 유지하고 **화면에 이 분기를 만들지 않는다** |
| onb.disclosure_required | 403 | 열람 범위 고지 미확인 상태의 온보딩 완료 시도(F-ONB-04) |
| onb.seed_failed | 500 | 발급 시 원자 시드 부분 실패 — 전량 롤백 후 반환(F-ONB-03) |

### log (8)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.invalid_slot | 422 | 30분 경계가 아닌 시각(F-LOG-01·06) |
| log.category_archived | 422 | 보관된 카테고리로 신규 기록 시도(F-LOG-02) |
| log.entry_limit_exceeded | 422 | 슬롯 항목 수가 회사 정책 상한을 초과(F-LOG-04). v5 상한 폐지로 현재 발화하지 않으며 사전 등재만 유지한다 |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 항목 추가 시도(F-LOG-04) |
| log.duplicate_task_entry | 409 | 같은 슬롯에 같은 태스크를 중복 연결(F-LOG-04) |
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름(F-LOG-14) |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과(F-LOG-14) |
| log.invalid_work_schedule | 422 | 일별 근무 window 오류 — 퇴근 ≤ 출근(F-LOG-16) |

### quick (2)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| quick.slot_not_due | 409 | 아직 도래하지 않은 슬롯에 대한 질의·저장 요청(F-QUICK-01·06) |
| quick.notification_denied | 403 | 브라우저 알림 권한 거부 상태의 알림 발송 요청 — 앱 내 모달로 폴백한다(F-QUICK-03) |

### board (6)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| board.invalid_status | 422 | 정의되지 않은 상태 값으로 전이 시도(F-BOARD-03) |
| board.invalid_sort_key | 422 | 재정렬 후에도 정렬 키를 산출할 수 없는 예외 상태(F-BOARD-04) |
| board.invalid_date_range | 422 | 마감일 < 시작일(F-BOARD-11) |
| board.invalid_hierarchy | 422 | 자기참조·순환 참조·3단계 초과 계층 조작(F-BOARD-14) |
| board.create_forbidden | 403 | 팀원의 태스크 생성 시도. 생성은 관할 리더·관리자 전용이다(F-BOARD-02) |
| board.delete_forbidden | 403 | 팀원의 태스크 삭제 시도. 삭제는 관할 리더·관리자 전용이다(F-BOARD-02) |

### task (8)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| task.issue_forbidden | 403 | 담당자가 아닌 사용자의 이슈 보고, 또는 권한 없는 사용자의 해결 처리(F-TASK-04·05) |
| task.issue_already_resolved | 409 | 이미 해결된 이슈의 재해결 시도(F-TASK-05) |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도 — 해결 처리는 상태 컬럼만 바꾼다(F-TASK-04) |
| task.issue_resolution_immutable | 403 | 이미 기록된 이슈 처리 내용의 변경 시도(F-TASK-07) |
| task.comment_forbidden | 403 | 가시 범위 밖 태스크·이슈에 대한 댓글 작성 시도(F-TASK-08) |
| task.attachment_forbidden | 403 | 업로드 권한 없는 사용자의 첨부 등록, 또는 권한 없는 삭제 시도(F-TASK-09) |
| task.attachment_too_large | 422 | 첨부 용량 상한(10MB) 초과(F-TASK-09) |
| task.attachment_type_not_allowed | 422 | 허용 목록 밖 MIME 타입 첨부 시도(F-TASK-09) |

### ai (5)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| ai.daily_limit_exceeded | 429 | 1일 호출 상한 초과(F-AI-07) |
| ai.empty_period | 422 | 기간 내 기록 0건(F-AI-01) |
| ai.cache_miss | 404 | 저장본 전용 조회(과거 기간 이동)에서 캐시 부재(F-AI-01) |
| ai.evidence_rejected | 422 | 근거 대조에서 전 항목의 근거가 폐기됨(F-AI-05) |
| ai.generation_failed | 502 | LLM 호출 실패 또는 스키마 검증 실패(F-AI-03) |

### efficiency (2)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| efficiency.invalid_period | 422 | 시작 > 종료 · 허용 범위 초과 기간(F-EFF-10) |
| efficiency.future_period | 422 | 미래 기간 조회 — 서버가 오늘까지로 자른 뒤에도 남는 불일치(F-EFF-10) |

### settings (8)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| settings.admin_only | 403 | 카테고리·회사 정책 변경을 비관리자가 시도(F-SET-06·07·08·09) |
| settings.duplicate_category | 409 | 활성 카테고리와 이름이 중복(F-SET-06) |
| settings.category_in_use | 409 | 기록이 연결된 카테고리의 물리 삭제 시도 — 보관으로 유도한다(F-SET-07) |
| settings.invalid_notification_config | 422 | 주기가 허용 값(30·60)이 아니거나 제외 구간 형식 오류(F-SET-04) |
| settings.invalid_work_policy | 422 | 출근 창 역전 · 음수 분 · 항목 상한 0 이하(F-SET-09) |
| settings.invalid_grade_thresholds | 422 | 등급 컷오프가 A > B > C 순서를 지키지 않음(F-SET-09) |
| settings.avatar_too_large | 413 | 프로필 사진 용량 상한 초과(F-SET-02) |
| settings.avatar_type_blocked | 415 | 허용되지 않은 이미지 형식(F-SET-02) |

### mail (4)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| mail.disabled | 409 | 수신 설정이 꺼진 상태의 발송 요청(F-MAIL-08) |
| mail.daily_quota_exceeded | 429 | 전 사용자 합산 상한 또는 개인 요청형 상한 초과(F-MAIL-02) |
| mail.empty_period | 409 | 대상 기간 기록 0건으로 발송 대상 없음(F-MAIL-09) |
| mail.send_failed | 502 | SMTP 발송 실패(F-MAIL-03) |

### cron (3)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| cron.unauthorized | 401 | Bearer CRON_SECRET 불일치·헤더 부재 |
| cron.job_failed | 500 | 크론 작업 실행 중 처리 실패 — 멱등 재개 대상으로 남긴다 |
| cron.upstream_failed | 502 | 공휴일 조회 등 외부 소스 응답 실패 |

### team (12)

| 코드 | HTTP | 상황 |
|------|:----:|------|
| team.not_member | 403 | 팀 미소속 사용자의 팀 자원 접근 · 같은 팀이 아닌 담당자 지정(F-TEAM-01) |
| team.not_leader | 403 | 팀장 권한이 필요한 조회·할당·컬럼 편집을 팀원이 시도(F-TEAM-05·09·11) · 리딩 팀 구성원이 아닌 대상의 집계 조회(F-EFF-11) |
| team.not_admin | 403 | 관리자 권한이 필요한 작업(팀 생성·역할 변경·제명·타임시트 확정·계정 발급·비활성화·인수인계)을 비관리자가 시도(F-TEAM-13·14·17 · F-AUTH-06·09·10·12) |
| team.field_locked | 403 | 팀 태스크의 담당자·팀·난이도·제한 시간·기간(시작일·마감일), 이슈 본문, 확정 타임시트 내용을 권한 없이 변경(F-TEAM-11 · F-BOARD-14 · F-TEAM-17) |
| team.member_not_in_team | 422 | 같은 팀이 아닌 사용자를 담당자로 지정(F-TEAM-09) |
| team.assignment_requires_team | 422 | 타인을 담당자로 지정하면서 team_id를 지정하지 않은 태스크 생성 시도 — 개인 태스크(team_id NULL)는 본인 담당인 것만 만들 수 있다(F-TEAM-09) |
| team.reassign_blocked | 409 | 재지정 RPC를 거치지 않은 담당자 직접 변경(F-TEAM-10) |
| team.last_admin_protected | 409 | 마지막 관리자의 권한 해제·제명 시도(F-TEAM-14) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도(F-TASK-06) |
| team.timesheet_immutable | 403 | 확정 타임시트 스냅샷의 내용 변경 시도 — 대체 표시만 허용한다(F-TEAM-17) |
| team.timesheet_superseded | 409 | 이미 대체된 확정본에 대한 재확정·수정 요청(F-TEAM-17) |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성·퇴사자 본인(F-AUTH-10) |

### 도메인별 종수

| 도메인 | common | auth | onb | log | quick | board | task | ai | efficiency | settings | mail | cron | team | 합계 |
|--------|:------:|:----:|:---:|:---:|:-----:|:-----:|:----:|:--:|:----------:|:--------:|:----:|:----:|:----:|:----:|
| 종수 | 4 | 7 | 3 | 8 | 2 | 6 | 8 | 5 | 2 | 8 | 4 | 3 | 12 | **72** |

- **타임시트 전용 도메인을 두지 않는다** — 타임시트는 TEAM 도메인 소속이므로 team.timesheet_immutable · team.timesheet_superseded로 흡수하고, 생성 거부는 team.not_admin이다.
- 관리자 경로의 가드 실패는 **team.not_admin으로 통일**한다. 같은 판정을 DB 계층(team_members write · profiles_admin_guard)에서도 team.not_admin으로 내고 있어 두 코드를 병행하면 클라이언트 분기가 갈린다.

---

## 관련 문서

- 계층 규약·인증·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- RLS 정책·거부 시나리오 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 위반 코드 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
