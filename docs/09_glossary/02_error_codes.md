# 에러 코드 사전

> **대상**: DayLog 변이·RPC·Route Handler·집계 함수가 반환하는 도메인 에러 코드 전수
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제 권한 축소와 협업 표면(댓글·첨부·이슈 처리 내용) 신설에 따른 에러 코드 7종 등재(결정0726)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18)에 따라 team.assignment_requires_team 1종을 신설해 71종 → 72종으로 갱신한다
> **원천**: [../02_features](../02_features/README.md) 15파일의 에러 코드 절 전수 수집 · 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md))
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. log.entry_limit_exceeded는 발화 지점이 없어졌으나 **사전에서 지우지 않는다** — 등재된 코드를 지우면 클라이언트 매핑에 결번이 생긴다. 에러 코드 수는 그대로다

에러는 **{domain}.{snake_case} 코드 + HTTP 상태**로 반환한다. 사용자 열거·정보 비노출 원칙을 지키고(로그인 실패는 통일 코드, 비소유 자원은 404) 클라이언트 검증은 UX 보조이며 **서버 검증이 최종 판단**이다. 본 표는 DayLog 전 문서에 등장하는 명시 에러 코드의 **유일 정본**이며, 새 코드는 여기서만 채번한다 — [../06_api/02_errors.md](../06_api/02_errors.md)는 미러다.

전수는 **72종 · 13 네임스페이스**다: common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team.

**네임스페이스 수는 13종 그대로다** — 2026-07-26에 신설한 7종은 전부 기존 board·task 네임스페이스로, D-18로 더한 team.assignment_requires_team 1종은 기존 team 네임스페이스로 들어간다. 새 표면이 생겼다고 네임스페이스를 늘리지 않는다.

## 네임스페이스 배정 규칙

신규 표면이 어느 네임스페이스로 가는지의 판정 근거다. 이 규칙과 다르게 코드를 붙이지 않는다.

| 표면 | 네임스페이스 | 근거 |
|------|------------|------|
| 계정 수명주기(로그인·세션·초대 발급·재설정·비활성 상태) | auth | 인증 축이다. 온보딩 진입 전제 위반도 auth.onboarding_required로 인증 축에 둔다 |
| 최초 로그인 확인 절차 자체(고지 확인·완료 상태·원자 시드) | onb | 절차가 인증과 분리된 단계이며 실패 원인도 다르다 |
| 슬롯·기록 항목·휴가·일별 근무시간 입력 | log | 업무 기록 도메인의 입력 검증이다. 회사 정책값 검증은 설정 축이므로 settings로 간다 |
| 슬롯 도래 여부·브라우저 알림 권한 | quick | 빠른 기록 고유의 타이밍·권한 상태다. 슬롯 형식 위반 자체는 log를 재사용한다 |
| 칸반·간트·WBS의 정렬·계층·기간·상태 조작 · **태스크 생성·삭제 권한** | board | 보드 뷰의 조작 검증이다. 태스크 자원 자체의 생성·삭제 권한도 보드 도메인이 소유한다(F-BOARD-02) |
| 이슈 스레드(보고·해결·본문 불변·**처리 내용 불변**) · **태스크 댓글** · **태스크 첨부** | task | 태스크에 종속한 자원(이슈·댓글·첨부)의 권한·상태 판정이다 |
| 요약 생성·캐시·상한·근거 대조 | ai | LLM 경로 고유다 |
| 효율 조회 기간 검증 | efficiency | 산식 입력 검증이다. 타인 조회 권한 위반은 팀 축이므로 team.not_leader를 쓴다 |
| 카테고리·회사 근무 정책·알림 설정·프로필 사진 | settings | 설정 화면이 쓰는 값 검증과 관리자 전용 판정이다 |
| 발송 가능 여부·상한·SMTP 결과 | mail | 발송 경로 고유다 |
| 정기 작업 인증·실행·외부 소스 | cron | 세션 사용자가 없는 서버 경로다 |
| 팀 역할 판정·할당·인수인계·타임시트 | team | **타임시트 전용 도메인을 두지 않는다** — 타임시트는 TEAM 도메인 소속이므로 team.* 로 흡수한다 |

- **타임시트 전용 네임스페이스를 두지 않는 이유**: 타임시트는 별도 권한 축이 아니라 팀·권한 도메인의 산출물이다. 코드를 나누면 같은 관리자 판정이 team.not_admin과 별도 코드 둘로 갈려 클라이언트 분기가 두 벌이 된다.
- **설계에 없는 표면에는 네임스페이스를 만들지 않는다.** 13종은 실제로 코드를 발생시키는 표면의 전수이며, 표면이 없는 축에 빈 네임스페이스를 예약해 두지 않는다.
- **출근 창 밖 입력은 에러가 아니다.** 소프트 제약이라 저장은 성공하고 화면이 구분 표시만 한다. 따라서 대응 코드가 **없는 것이 정상**이며 누락으로 보지 않는다. log.invalid_work_schedule이 잡는 것은 시각 역전 같은 정의 불가 입력뿐이다.

## HTTP 상태 규약

| 상태 | 의미 |
|------|------|
| 400 | 입력 형식·요청 파라미터 검증 실패 |
| 401 | 미인증(세션 부재·인증 실패·크론 시크릿 불일치) |
| 403 | 권한 없음(인증됐으나 접근 거부·전제 미충족) |
| 404 | 리소스 부재(비소유 자원 포함 — 존재 노출 방지) |
| 409 | 충돌(중복·상태 불일치·이미 처리됨) |
| 413 | 페이로드 초과(업로드 용량 상한) |
| 415 | 미지원 형식(업로드 MIME 차단) |
| 422 | 검증 불가(의미상 처리 불가·경계/전제 미충족) |
| 429 | 상한 초과(호출·발송 rate limit) |
| 500 | 서버 내부 오류(미분류 예외·부분 실패 롤백) |
| 502 | 외부 서비스(LLM·SMTP·공휴일 소스) 처리 실패 |

- **401과 403의 구분**: 인증되지 않았으면 401, 인증됐으나 권한이 없으면 403이다.
- **404와 403의 구분**: 소유·가시 대상이 아니어서 RLS가 0행을 반환하면 **404**다 — 403을 주면 "그 자원이 존재한다"는 사실이 노출된다. 반대로 **대상의 존재를 이미 아는 상태**(자기 화면에 보이는 태스크)에서 역할이 모자란 경우는 **403**이다 — 아래 board·task의 권한 코드 계열이 여기 해당한다.
- **422와 400의 구분**: 스키마 수준 형식 오류는 400, 형식은 맞으나 의미상 처리할 수 없으면 422다.
- **413·415와 422의 구분**: 413·415는 **업로드 요청 자체**를 거부하는 표면의 상태다(프로필 사진 — settings.avatar_too_large · settings.avatar_type_blocked). 태스크 첨부의 용량·형식 위반은 판정 지점이 요청 표면이 아니라 **task_attachments 메타 행의 CHECK와 애플리케이션 2차 판정**이라 **422**를 쓴다.

## 에러 코드 전수

### common — 공통 (4종)

등재 문서: [../02_features/11_common.md](../02_features/11_common.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| common.validation_failed | 400 | 입력·조회 파라미터 스키마 검증 실패(필드 상세 포함). 클라이언트 선검증과 DB CHECK 위반이 함께 매핑된다 |
| common.not_found | 404 | 소유·가시 자원이 아님(RLS 0행 — 존재 노출 방지) |
| common.invalid_pagination | 400 | 페이지·페이지 크기 파라미터 범위 위반(F-CMN-05) |
| common.internal_error | 500 | 분류되지 않은 서버 오류 — 사용자에게는 일반 문안으로 통지한다 |

### auth — 인증·계정 (7종)

등재 문서: [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) · [../02_features/09_settings.md](../02_features/09_settings.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| auth.invalid_credentials | 401 | 로그인 실패. **계정 존재 여부·비밀번호 불일치·비활성 상태를 구분하지 않는 통일 응답**이다 — 문구뿐 아니라 코드·상태까지 같아야 네트워크 응답으로 재직자 이메일을 열거할 수 없다. 비밀번호 변경 시 현재 비밀번호 불일치에도 같은 코드를 쓴다(F-SET-03) |
| auth.unauthenticated | 401 | 보호 라우트·변이 요청의 미인증 접근(F-AUTH-03) |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(비활성 계정 포함, F-AUTH-06). 노출 지점이 관리자 전용 화면이라 열거 우려가 없다 |
| auth.account_deactivated | 403 | 비활성 계정의 **인증 이후 표면** 접근(F-AUTH-09). 세션 유지 중 비활성 처리에 따른 세션 무효화·관리자 화면 상태 표시·감사 로그 3곳으로 용도를 한정하며 **로그인 응답에는 쓰지 않는다** |
| auth.invite_failed | 502 | 초대 메일 발송 또는 Auth 사용자 생성 실패(F-AUTH-06). 발급 트랜잭션을 롤백해 반쪽 계정을 남기지 않는다 |
| auth.reset_link_invalid | 400 | 만료·사용 완료된 비밀번호 재설정 링크(F-AUTH-05) |
| auth.onboarding_required | 403 | 최초 확인 미완료 상태의 보호 자원 접근(F-ONB-02) |

### onb — 온보딩 (3종)

등재 문서: [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| onb.disclosure_required | 403 | 열람 범위 고지를 확인하지 않은 상태의 온보딩 완료 시도(F-ONB-04) |
| onb.already_completed | 409 | ~~이미 완료된 온보딩의 재완료 요청(F-ONB-02)~~ — **어떤 표면도 발생시키지 않는다**(complete_onboarding 멱등). 등재만 유지하고 화면 분기·테스트 대상으로 삼지 않는다 |
| onb.seed_failed | 500 | 발급 시 원자 시드의 부분 실패 — 전량 롤백 후 반환한다(F-ONB-03) |

### log — 업무 기록 (8종)

등재 문서: [../02_features/03_worklog.md](../02_features/03_worklog.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| log.invalid_slot | 422 | 30분 경계가 아닌 시각 또는 근무 window 범위 밖 입력(F-LOG-01·06) |
| log.entry_limit_exceeded | 422 | 슬롯 항목 수가 회사 정책 상한을 초과(F-LOG-04). **v5에서 상한을 폐지해 현재 발화 지점이 없으며** 사전 등재만 유지한다 — 등재된 코드를 지우면 클라이언트 매핑에 결번이 생긴다 |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 항목 추가 시도(F-LOG-04) |
| log.duplicate_task_entry | 409 | 같은 슬롯에 같은 태스크를 중복 연결(F-LOG-04) |
| log.task_not_yours | 422 | 타인 담당 태스크를 기록에 연결 시도 — 복합 FK work_log_entries_task_fk(user_id, task_id) 위반을 앱이 좁힌 코드. UI는 선택지를 본인 담당으로 제한해 정상 경로에서는 나오지 않는다(F-BOARD-16) |
| log.category_archived | 422 | 보관된 카테고리로 신규 기록 시도(F-LOG-02) |
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름(F-LOG-14) |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과(F-LOG-14) |
| log.invalid_work_schedule | 422 | 일별 근무 window 오류 — 퇴근 시각이 출근 시각 이하(F-LOG-16). **출근 창 밖 입력은 이 코드의 대상이 아니다** |

### quick — 빠른 기록 (2종)

등재 문서: [../02_features/04_quick_record.md](../02_features/04_quick_record.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| quick.slot_not_due | 409 | 아직 도래하지 않은 슬롯에 대한 질의·저장 요청(F-QUICK-01·06) |
| quick.notification_denied | 403 | 브라우저 알림 권한이 거부된 상태의 알림 발송 요청 — 앱 내 모달로 폴백한다(F-QUICK-03) |

빠른 기록의 슬롯 형식 위반은 log.invalid_slot을 재사용한다 — 같은 위반에 코드를 새로 파면 클라이언트 분기가 둘로 갈린다. 항목 수 초과에 쓰던 log.entry_limit_exceeded는 v5 상한 폐지로 발화 지점이 없어졌으나 코드 자체는 사전에 남긴다.

### board — 보드 (6종)

등재 문서: [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| board.invalid_sort_key | 422 | 재정렬 후에도 정렬 키를 산출할 수 없는 예외 상태(F-BOARD-04). 정상 이동 경로에서는 발생하지 않는다 |
| board.invalid_hierarchy | 422 | 자기참조·순환 참조·3단계 초과 계층 조작(F-BOARD-14) |
| board.invalid_date_range | 422 | 마감일이 시작일보다 이름(F-BOARD-11) |
| board.invalid_status | 422 | 정의되지 않은 상태 값으로 전이 시도(F-BOARD-03) |
| **board.create_forbidden** | 403 | 팀원의 태스크 생성 시도. 생성은 팀장·관리자 전용이다(F-BOARD-02). **개인 태스크(team_id NULL)도 같은 코드로 거부한다** |
| **board.delete_forbidden** | 403 | 팀원의 태스크 삭제 시도. 삭제는 관할 팀장·관리자 전용이다(F-BOARD-02) |

### task — 태스크·이슈·댓글·첨부 (8종)

등재 문서: [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| task.issue_forbidden | 403 | 담당자가 아닌 사용자의 이슈 보고, 또는 권한 없는 사용자의 해결 처리(F-TASK-04·05) |
| task.issue_already_resolved | 409 | 이미 해결된 이슈의 재해결 시도(F-TASK-05) |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도 — 해결 처리는 상태·처리 내용 컬럼만 바꾼다(F-TASK-04) |
| **task.issue_resolution_immutable** | 403 | 이미 기록된 이슈 처리 내용의 변경 시도(F-TASK-07). 값 → 다른 값과 값 → NULL을 모두 거부한다 |
| **task.comment_forbidden** | 403 | 가시 범위 밖 태스크·이슈에 대한 댓글 작성 시도(F-TASK-08) |
| **task.attachment_forbidden** | 403 | 업로드 권한 없는 사용자의 첨부 등록, 또는 권한 없는 삭제 시도(F-TASK-09) |
| **task.attachment_too_large** | 422 | 첨부 용량 상한(10MB) 초과(F-TASK-09) |
| **task.attachment_type_not_allowed** | 422 | 허용 목록 밖 MIME 타입 첨부 시도(F-TASK-09) |

**신설 7종이 404가 아니라 403인 이유**: 기존 규약은 "가시 범위 밖 자원은 404로 존재를 감춘다"이다. 위 7종은 **대상의 존재를 이미 아는 상태**에서 권한이 모자란 경우다 — 팀원의 화면에 그 태스크가 이미 보이고 있으므로 존재를 감출 대상이 아니다. 반대로 **가시 범위 자체가 없는 태스크**에 대한 생성·삭제·댓글·첨부 요청은 종전대로 **common.not_found(404)** 다.

### ai — AI 요약 (5종)

등재 문서: [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| ai.daily_limit_exceeded | 429 | 1일 호출 상한 초과(ai_usage_logs 기준, F-AI-07) |
| ai.empty_period | 422 | 요약 대상 기간 내 기록 0건(F-AI-01) |
| ai.generation_failed | 502 | LLM 호출 실패 또는 구조화 출력 스키마 검증 실패(F-AI-03) |
| ai.evidence_rejected | 422 | 근거 대조에서 전 항목의 근거가 폐기됨(F-AI-05) |
| ai.cache_miss | 404 | 저장본 전용 조회(과거 기간 이동)에서 캐시 부재(F-AI-01) |

### efficiency — 효율 지표 (2종)

등재 문서: [../02_features/08_efficiency.md](../02_features/08_efficiency.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| efficiency.invalid_period | 422 | 시작이 종료보다 늦거나 허용 범위를 초과한 기간(F-EFF-10) |
| efficiency.future_period | 422 | 미래 기간 조회 — 서버가 오늘까지로 자른 뒤에도 남는 불일치(F-EFF-10) |

타인 효율 조회의 권한 위반은 팀 축 판정이므로 team.not_leader(403)를 쓴다.

### settings — 설정 (8종)

등재 문서: [../02_features/09_settings.md](../02_features/09_settings.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| settings.admin_only | 403 | 카테고리·회사 근무 정책 변경을 비관리자가 시도(F-SET-06·07·08·09) |
| settings.duplicate_category | 409 | 활성 카테고리와 이름이 중복(F-SET-06) |
| settings.category_in_use | 409 | 기록이 연결된 카테고리의 물리 삭제 시도 — 보관으로 유도한다(F-SET-07) |
| settings.invalid_work_policy | 422 | 출근 창 역전·음수 분·항목 상한 0 이하(F-SET-09) |
| settings.invalid_grade_thresholds | 422 | 등급 컷오프가 A > B > C 순서를 지키지 않음(F-SET-09) |
| settings.avatar_too_large | 413 | 프로필 사진 용량 상한 초과(F-SET-02) |
| settings.avatar_type_blocked | 415 | 허용되지 않은 이미지 형식(F-SET-02) |
| settings.invalid_notification_config | 422 | 알림 주기가 허용 값(30·60)이 아니거나 제외 구간 형식 오류(F-SET-04) |

### mail — 메일 (4종)

등재 문서: [../02_features/10_mail.md](../02_features/10_mail.md) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| mail.disabled | 409 | 수신 설정이 꺼진 상태의 발송 요청(F-MAIL-08) |
| mail.daily_quota_exceeded | 429 | 전 사용자 합산 상한 또는 개인 요청형 상한 초과(F-MAIL-02). 정기·리마인더 크론도 같은 원장으로 판정한다 |
| mail.send_failed | 502 | SMTP 발송 실패(F-MAIL-03) |
| mail.empty_period | 409 | 대상 기간 기록 0건으로 발송 대상 없음(F-MAIL-09) |

### cron — 정기 작업 (3종)

등재 문서: [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) · [../02_features/10_mail.md](../02_features/10_mail.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| cron.unauthorized | 401 | Bearer 크론 시크릿 불일치·헤더 부재. 세 크론 라우트 공용이다 |
| cron.job_failed | 500 | 크론 작업 실행 중 처리 실패 — 멱등 재개 대상으로 남긴다 |
| cron.upstream_failed | 502 | 공휴일 조회 등 외부 소스 응답 실패 |

### team — 팀·권한·타임시트 (12종)

등재 문서: [../02_features/14_team.md](../02_features/14_team.md) · [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) · [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) · [../02_features/08_efficiency.md](../02_features/08_efficiency.md)

| 코드 | HTTP | 발생 맥락 |
|------|:----:|-----------|
| team.not_member | 403 | 팀 미소속 사용자의 팀 자원 접근(F-TEAM-01) |
| team.not_leader | 403 | 팀장 권한이 필요한 조회·할당·컬럼 편집을 팀원이 시도(F-TEAM-05·09·11). 집계 함수 내부의 is_my_member 검증 위반도 이 코드다(F-EFF-11) |
| team.not_admin | 403 | 관리자 권한이 필요한 작업(팀 생성·역할 변경·제명·타임시트 확정·계정 발급·비활성화·인수인계)을 비관리자가 시도(F-TEAM-13·14·17, F-AUTH-06·09·10·12) |
| team.last_admin_protected | 409 | 마지막 관리자의 권한 해제·제명 시도(F-TEAM-14) |
| team.reassign_blocked | 409 | 재지정 RPC를 거치지 않은 담당자 직접 변경(F-TEAM-10) |
| team.field_locked | 403 | 팀 태스크의 담당자·팀·난이도·제한 시간·**시작일·마감일**을 권한 없이 변경(F-TEAM-11·F-BOARD-11·F-BOARD-14). 컬럼 가드가 잠그는 **6컬럼** 전수다 |
| team.member_not_in_team | 422 | 같은 팀이 아닌 사용자를 담당자로 지정(F-TEAM-09) |
| **team.assignment_requires_team** | 422 | 타인을 담당자로 지정하면서 팀을 지정하지 않은 태스크 생성 시도. 개인 태스크(team_id NULL)는 본인 담당인 것만 만들 수 있다(F-TEAM-09) |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성이거나 퇴사자 본인(F-AUTH-10) |
| team.handover_target_not_member | 422 | 인수자가 이관 대상 태스크의 소속 팀에 미소속(0560, 2026-07-26 확정) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도(F-TASK-06) |
| team.timesheet_immutable | 403 | 확정 타임시트 스냅샷의 내용 변경 시도 — 대체 표시만 허용한다(F-TEAM-17) |
| team.timesheet_superseded | 409 | 이미 대체된 확정본에 대한 재확정·수정 요청(F-TEAM-17) |

**team.assignment_requires_team이 403이 아니라 422인 이유**: 권한이 없는 것이 아니라 **입력이 불완전한 것**이다. 팀장은 그 팀원에게 태스크를 만들 권한을 이미 갖고 있고 팀 지정만 빠졌다. 같은 성격의 team.member_not_in_team(422)과 같은 계열에 둔다.

**기존 코드를 재사용하지 않는 이유**: board.create_forbidden(403)은 "생성 권한 없음"이라 생성 권한이 있는 팀장에게 나가면 오해를 부르고, team.not_member(403)는 담당자의 팀 소속 문제라 원인이 다르다. 원인이 다른 거부에 같은 코드를 붙이면 화면이 안내 문구를 갈라 쓸 수 없다.

## 도메인별 집계

| 도메인 | 코드 수 |
|--------|:-------:|
| common | 4 |
| auth | 7 |
| onb | 3 |
| log | 8 |
| quick | 2 |
| board | 6 |
| task | 8 |
| ai | 5 |
| efficiency | 2 |
| settings | 8 |
| mail | 4 |
| cron | 3 |
| team | 12 |
| **합계** | **72** |

**도메인 수는 13종 그대로다.** 2026-07-26 신설분은 board +2 · task +5 · team +1이며 다른 10도메인은 변하지 않는다. HTTP 상태로 보면 **403이 5종 · 422가 3종** 늘어난다 — 422 3종은 task.attachment_too_large · task.attachment_type_not_allowed · team.assignment_requires_team이다.

## 관련 문서

- [04_id_conventions.md](./04_id_conventions.md) — 에러 코드 형식·채번 규약
- [03_enums_state_machines.md](./03_enums_state_machines.md) — 상태 전이와 대응 코드
- [../02_features/README.md](../02_features/README.md) — 도메인별 에러 코드 등재 위치
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 문서의 미러)
