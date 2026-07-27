# 02 백엔드·데이터 스택

> **대상**: DayLog(데이로그) — Supabase(PostgreSQL 17 · Auth · RLS · Realtime · Storage) 기반 백엔드
> **작성일**: 2026-07-25
> **원천**: 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)) · [../05_database/README.md](../05_database/README.md) · reference/db_migration(스키마 자산)
> **개정일**: 2026-07-26 — 산출 코어 설명을 효율 6축으로 교체(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. work_log_entries의 INSERT 가드가 건너뜀 슬롯 하나로 줄어든다

백엔드·데이터 계층의 구성과 접근 패턴을 정한다. 테이블·제약·RLS 정책·함수의 명세 정본은 [../05_database](../05_database/README.md)이며 본 문서는 스택 관점의 구성만 담는다.

## Supabase

| 구성 | 역할 |
|------|------|
| **PostgreSQL 17** | 22개 테이블 + enum 10종 + 집계 함수·트리거. 집계는 전부 DB에서 수행한다 |
| **Auth** | 이메일·비밀번호 인증, 초대 발급(inviteUserByEmail), 비밀번호 재설정. auth.users는 Supabase 관리 테이블이며 profiles가 1:1로 확장한다 |
| **RLS** | 전 테이블 활성. 기본은 소유자 본인이며 확장은 명시 정책으로만 연다 |
| **Realtime** | 팀 태스크 동기화. 구독에도 RLS가 적용되므로 권한 밖 행은 애초에 전달되지 않는다 |
| **Storage** | 프로필 사진(avatars · 공개 읽기) · 태스크 첨부(task-files · 비공개 · 서명 URL) — **버킷 2종** |

## 접근 모델

| 축 | 규칙 |
|----|------|
| 기본(소유) | 전 업무 데이터는 소유자 본인(user_id = auth.uid())만 읽고 쓴다. 1:1 확장 테이블은 id = auth.uid() |
| 팀장·관리자 읽기 확장 | 리딩 팀 구성원(관리자는 전사)의 **tasks · leaves · notification_settings · daily_work_schedules 4종**만 읽기 확장한다 |
| 기록 열람 | **work_logs · work_log_entries는 확장하지 않는다.** 팀원 기록의 열람은 반환 타입에 memo를 포함하지 않는 security definer 집계 함수만 통하며 호출 시 team_access_logs에 감사 행을 남긴다 |
| 쓰기 예외 | tasks(**생성·삭제·할당·수정 전부 팀장·관리자** — 팀원에게 생성·삭제 경로가 없다) · task_issues(보고자 또는 팀장·관리자의 해결 처리·처리 내용 기록) · task_comments(대상 태스크 가시성 상속 · UPDATE·DELETE 정책 없음) · task_attachments(등록은 팀장·관리자, 삭제는 업로더 또는 팀장·관리자) · teams/team_members/categories/app_settings/timesheets(관리자) · profiles(본인 또는 관리자 — is_admin 컬럼은 관리자만) |
| 공유·전역 자원 | categories(전원 읽기·관리자 쓰기) · holidays(전원 읽기·쓰기 정책 없음) · app_settings(전원 읽기·관리자 쓰기) · profiles(본인·같은 팀·관리자 읽기) |
| 강제 위치 | 애플리케이션 코드가 아니라 **DB 계층** — RLS + private security definer 헬퍼 5종 + BEFORE UPDATE 컬럼 가드 |

private security definer 헬퍼 5종: led_team_ids · my_team_ids · is_admin · is_my_member · shares_team. is_my_member는 관리자면 전역 true를 반환해 관리자 ⊃ 팀장 계층을 한 곳에서 구현한다. authenticated 롤에만 실행 권한을 부여한다.

RLS 정책이 team_members를 직접 서브쿼리하면 정책 평가가 무한 재귀한다 — 역할 판정을 private 스키마 definer 헬퍼로만 수행해 재귀를 끊는다. 헬퍼는 팀 멤버십 정보만 반환하는 최소 권한 함수다.

## 컬럼 수준 가드

RLS는 행 단위라 컬럼 권한을 표현하지 못한다. 컬럼 권한은 BEFORE UPDATE 트리거가 담당한다.

| 테이블 | 가드 대상 | 규칙 |
|--------|-----------|------|
| profiles | is_admin | 본인 UPDATE에서 변경 거부. 관리자만 변경하며 마지막 관리자 강등은 별도 가드가 거부한다 |
| tasks | difficulty · estimated_minutes · user_id · team_id · **start_date · due_date** | 팀 태스크에서 변경 주체가 그 팀 팀장·관리자가 아니면 거부한다. 기간 2종은 마감일이 계획 이행률(22)·납기 준수율(18)의 입력이라 담당자 자기 채점을 막으려 D-18로 편입했다. 개인 태스크는 소유자가 자유 편집하며, 타인 배정 시 팀이 필수라 개인 태스크의 소유자는 곧 생성자다 |
| tasks | parent_id | 자기참조·순환·3단계 초과를 차단한다 |
| task_issues | content · resolution | 해결 처리 UPDATE에서 본문 변경을 거부하고, 처리 내용은 NULL → 값 1회 기록만 허용한다. resolved_by는 트리거가 강제 기록한다 |
| timesheets | superseded_at 외 전 컬럼 | 관리자 UPDATE도 대체 마킹만 허용한다 — 확정 스냅샷은 불변이다 |
| work_log_entries | 건너뜀 슬롯 | 건너뜀 슬롯 항목 추가를 INSERT 시점에 거부한다. 항목 수 상한은 두지 않는다(v5) |

## 데이터 접근 패턴

**Server Actions는 채택하지 않는다.** 세 경로를 성격에 맞게 나눈다.

| 경로 | 대상 | 구현 |
|------|------|------|
| 조회 | 전 화면 읽기·집계 | TanStack Query + Supabase 브라우저 클라이언트 select / 집계 함수 호출. RLS를 신뢰하고 애플리케이션에서 소유자 필터를 중복 작성하지 않는다 |
| 변이(단순) | 단일 테이블 쓰기 | 브라우저 클라이언트 write. 무결성은 DB CHECK·RLS가 판정하고 클라이언트 검증은 UX 보조다 |
| 변이(원자·복합) | 여러 테이블·여러 행을 한 트랜잭션으로 바꿔야 하는 연산 | RPC(security invoker). 슬롯 + 항목 원자 교체, 휴가 기간 전개, 이슈 승격 등 |
| 서버 전용 | LLM · 메일 · 크론 · 관리자 관리 행위 | Route Handler(Node.js 런타임). 서버 시크릿과 service role은 이 경로에만 존재한다 |

## 함수 구성

| 구분 | 성격 | 목록 |
|------|------|------|
| 집계 함수 | security **invoker** | calc_efficiency(본인 전용 래퍼) · stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree |
| 산출 코어 | security **definer** | calc_efficiency_core — 효율 6축 산식의 유일한 정의처. 세션 실행 권한을 회수해 타인 집계 우회를 막는다 |
| 팀 집계 **4종** | security **definer** | team_overview · member_summary · **member_task_entries** · my_access_history — 반환 타입에 기록 메모가 없고 앞 셋은 호출이 열람 감사에 남는다 |
| private 헬퍼 | security definer | led_team_ids · my_team_ids · is_admin · is_my_member · shares_team |
| 앱 RPC | security invoker | complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · create_timesheet |
| 트리거 함수 | — | set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · **timesheets_supersede_guard** · team_members_cleanup · task_activity_log |

- **공개 집계 함수는 invoker가 원칙이고 예외는 명시 등재한다** — definer면 소유자 권한으로 실행돼 RLS를 우회하기 때문이다. 효율 산식만은 코어를 definer로 두되 세션 execute를 회수하고, 타인 조회는 초입 검증·감사를 진 definer 팀 집계 함수가 전담한다. **공개 래퍼에는 대상 지정 인자가 없어 타인 조회 경로 자체가 없다.**
- definer 예외는 **전수 16종**이며 등재 기준은 "invoker면 판정이 틀리는가" 하나다 — 재귀를 끊는 판정 헬퍼 5 · 산식 유일 정의처인 산출 코어 1 · 메모를 빼고 반환해야 하는 팀 집계 4 · 조상 체인이나 전 사용자를 읽어야 하는 가드 트리거 5 · 팀원 소유 행을 정리해야 하는 reassign_task 1. 편의를 이유로 넓히지 않는다.

## Realtime

| 항목 | 내용 |
|------|------|
| 대상 | tasks — 팀장이 할당한 태스크가 팀원 화면에 새로고침 없이 도달한다 |
| 정책 | 구독에도 RLS가 적용된다. 권한 밖 행은 이벤트 자체가 전달되지 않으므로 클라이언트 필터링에 의존하지 않는다 |
| 패턴 | 초기 로드는 select, 이후 증분만 구독한다. 이벤트 수신 시 해당 TanStack Query 키를 무효화한다 |
| 범위 | work_logs·work_log_entries는 구독 대상이 아니다 — 본인만 쓰는 데이터라 실시간으로 받을 상대가 없다 |

## Storage

| 항목 | **avatars** | **task-files** |
|------|-------------|----------------|
| 공개 여부 | 공개 읽기 | **비공개**(public = false) |
| 경로 규약 | {user_id}/{filename} — 첫 세그먼트가 소유자 판정 키다 | {task_id}/{uuid}_{file_name} — 첫 세그먼트가 태스크 판정 키다 |
| 읽기 | 인증 사용자 전원(팀 화면·태스크 카드의 프로필 표시) | 경로 첫 세그먼트 태스크가 보이는 사용자. 다운로드는 **수명 60초 서명 URL** |
| 쓰기·삭제 | 경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 관리자 | 그 태스크 담당자에 대해 is_my_member가 참인 팀장·관리자(삭제는 업로더 본인도 가능) |
| 검증 | 용량 상한 초과는 settings.avatar_too_large(413), 허용되지 않은 형식은 settings.avatar_type_blocked(415)로 거부한다 | 용량 초과는 task.attachment_too_large(422), 허용 목록 밖 형식은 task.attachment_type_not_allowed(422)로 거부한다. 메타 원장은 task_attachments다 |

- **읽기가 공개인지 여부가 두 버킷의 갈림점이다** — 아바타는 팀 UI 어디서나 표시되므로 공개, 첨부는 태스크 가시성을 상속해야 하므로 비공개 + 서명 URL이다.
- 버킷 생성·용량 상한·MIME 허용 목록은 **SQL 마이그레이션 범위 밖**이라 배포 체크리스트로 관리한다.

## 마이그레이션

- 경로는 supabase/migrations/이며 파일명은 NNNN_{name}.sql 4자리 번호다. 실행 순서는 번호로 읽는다.
- 스키마 변경은 마이그레이션 파일로만 한다 — 대시보드 직접 수정은 형상 관리 밖에 놓인다.
- 개별 번호·파일명·내용의 정본은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)다.
- **RLS를 끈 상태로 개발하지 않는다.** 처음부터 활성화해 사후 대규모 정책 소급 작성을 피한다.

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [01_frontend.md](./01_frontend.md) — 클라이언트 계층
- [../05_database/README.md](../05_database/README.md) — 22개 테이블·제약·RLS·함수 정본
- [../06_api/README.md](../06_api/README.md) — 조회·변이·Route Handler 명세
- [../10_security/README.md](../10_security/README.md) — RLS·팀 RBAC 보안 상세
