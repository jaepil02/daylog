# 05_database — 데이터베이스 설계

> **대상**: DayLog — 30분 단위 업무 기록·AI 요약·효율 지표·팀 협업을 제공하는 사내 업무관리 웹 서비스
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5~9절 — 테이블 20종·enum 10종·RLS 축·효율 산식·함수 목록) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(5~8절 — 태스크 생성·삭제 권한 축소 · 협업 표면 신설) · [../../feature-list.md](../../feature-list.md)(기능 범위 원천) · [../../0724_meet.md](../../0724_meet.md)(미팅 요구 13항) · [../../reference/db_migration](../../reference/db_migration)(스키마 자산 — 명명·제약·정책 승계) · [../README.md](../README.md)(고정 기준)
> **개정일**: 2026-07-26 — 결정0726 반영. 테이블 22개 · RLS 정책 62개 · 마이그레이션 27개 · Storage 버킷 2종 · set_updated_at 12/10으로 갱신
> **개정일**: 2026-07-26 — 배분 분 폐기. 단위 규약을 점유 분·투입 분 2축 + 동시 진행 밀도로 바꾸고, 효율 가중치를 6축 15/15/22/18/18/12로, 슬롯 항목 상한 기본값을 6으로 갱신(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단. 컬럼 가드 잠금 컬럼을 4 → **6**(+ start_date · due_date)으로, tasks_insert에 타인 배정 시 team_id 필수 조건을 더하고 에러 코드를 **72종**으로 갱신(D-18). **테이블 22 · 정책 62 · 마이그레이션 27 · 트리거 함수 12 · definer 16 · enum 10 · 앱 RPC 14는 전부 그대로다**
> **개정일**: 2026-07-26 — 실행 의미론 충돌 2건 해소(D-19). **security definer를 16 → 17종**으로 갱신한다(public.calc_efficiency 래퍼가 invoker → definer). PROMOTED_FROM_ISSUE 기록 주체를 RPC → task_activity_log 트리거로 옮긴다. 전사 카테고리 시드 기본 세트를 4 → **5종**(기념일 추가)으로 넓힌다. **테이블 22 · 정책 62 · 마이그레이션 27 · 트리거 함수 12 · enum 10 · 앱 RPC 14는 그대로다**
> **개정일**: 2026-07-27 — 고정 기준의 슬롯 항목 상한을 **없음**으로 바꾼다(효율 산식 v5 — 배분 규약이 산식 팽창을 막으므로 개수를 막을 근거가 사라졌다). app_settings.max_entries_per_slot 컬럼과 기본값 6은 하위 호환으로만 남는다. **테이블 22 · 정책 62 · 트리거 함수 12 · enum 10 · 앱 RPC 14 · 마이그레이션 27은 전부 그대로다** — 0432는 0430·0431과 같은 후속 픽스 파일이라 기준 27종에 들지 않는다

본 폴더는 DayLog의 데이터베이스 설계 정본이다. **PostgreSQL 17**(Supabase 프로비저닝 기준) 위에 **22개 업무 테이블**(+ Supabase Auth가 관리하는 auth.users)을 두고, 컬럼 명세·제약·RLS 정책·함수·트리거·마이그레이션을 도메인별로 나눠 담는다. 구현 착수 전 설계이므로 전 문서를 설계 시제로 쓴다.

접근 모델은 **기본 소유 + 리더·admin 읽기 확장 + 집계 노출**이다. 개인 업무 데이터는 소유자 본인만 읽고 쓰며, 확장은 명시 정책으로만 연다. **업무 기록(work_logs·work_log_entries)은 팀 읽기 확장을 하지 않는다** — 팀장·admin은 메모 원문을 볼 수 없고, 반환 타입에 메모를 담지 않는 security definer 집계 함수만 통해 팀원 데이터를 본다.

| 축 | 규칙 |
|----|------|
| 기본(소유) | 전 업무 데이터는 소유자 본인(user_id = auth.uid())만 접근한다. 1:1 확장 테이블은 id = auth.uid()로 대조한다 |
| 리더·admin 읽기 확장 | 리딩 팀 구성원(admin은 전사)의 **tasks · leaves · notification_settings · daily_work_schedules 4종**만 읽기 확장한다. work_logs·work_log_entries는 확장하지 않는다 |
| 집계 노출 | 팀원 기록의 열람은 team_overview · member_summary · member_task_entries가 담당한다. 세 함수는 security definer이며 **반환 타입에 memo를 포함하지 않는다**. 호출 시 team_access_logs에 감사 행을 남긴다 |
| 쓰기 예외 | tasks(**리더·admin의 생성·할당·수정·삭제** — 팀원은 생성도 삭제도 하지 않고, **난이도·제한 시간·담당자·팀·기간(start_date·due_date) 6컬럼**은 팀 태스크에서 리더·admin만 바꾼다. **타인 배정 시 team_id가 필수**라 개인 태스크는 본인 담당인 것만 존재한다) · task_issues(보고자 또는 리더·admin의 해결 처리 · **처리 내용 기록**) · **task_comments**(대상 태스크가 보이는 사람의 작성 — 수정·삭제 경로 없음) · **task_attachments**(리더·admin 업로드 · 업로더 본인 또는 리더·admin 삭제) · team_members(admin) · profiles(본인 또는 admin — is_admin 컬럼은 admin만) · timesheets(admin 생성) · teams(admin) · categories(admin) · app_settings(admin) |
| 가시성 상속 | task_activities · task_comments · task_attachments는 소유자 컬럼이 아니라 **대상 태스크의 가시성을 EXISTS로 상속**한다. 부속 자원의 노출 폭은 대상이 정하고 부속이 스스로 넓히거나 좁히지 않는다 — 단 task_attachments의 **쓰기**는 상속이 아니라 is_my_member로 좁힌다 |
| 공유·전역 자원 | categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·쓰기 정책 없음) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기) |
| 강제 위치 | 애플리케이션 코드가 아니라 DB 계층 — RLS + private security definer 헬퍼 5종 + BEFORE 컬럼 가드(팀 태스크 **6컬럼**)다 |

**admin 판정은 하이브리드다** — admin만 전역이며 정본은 **profiles.is_admin**이고, LEADER·MEMBER는 team_members.role로 팀별 부여된다. private.is_my_member는 호출자가 admin이면 전역 true를 반환하므로, admin의 전사 열람이 헬퍼 한 곳에서 구현된다. 정책 정본은 [08_rls_policies.md](./08_rls_policies.md), 함수 정본은 [09_functions_triggers.md](./09_functions_triggers.md)다.

---

## 함수 구성

| 구분 | 종수 | 목록 |
|------|:----:|------|
| 집계 함수 | **6종** | **calc_efficiency(본인 전용 래퍼 — definer)** · stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree(이상 5종 invoker) |
| **산출 코어(security definer)** | **1종** | **calc_efficiency_core** — 효율 6축 산식의 유일한 정의처 |
| 팀 집계(security definer · 메모 미유출 · 감사 기록) | **4종** | team_overview · member_summary · **member_task_entries** · my_access_history |
| private 헬퍼(security definer) | **5종** | led_team_ids · my_team_ids · is_admin · is_my_member · shares_team |
| 트리거 함수 | **12종** | set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · timesheets_supersede_guard · team_members_cleanup · task_activity_log |
| 앱 RPC(security invoker 원칙) | **14종** | complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · create_timesheet |

**security definer 전수는 17종으로 한정한다** — private 헬퍼 5종 · 산출 코어 1종 · **본인 조회 래퍼 1종(calc_efficiency)** · 팀 집계 4종 · 트리거 함수 5종(tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard · team_members_cleanup · task_activity_log) · 앱 RPC 1종(reassign_task)이다. 그 밖의 함수·트리거는 전부 invoker이며, 컬럼 가드는 OLD·NEW 튜플만 비교하므로 definer로 둘 근거가 없다. 판정 기준은 "invoker면 판정이 틀리는가" 하나다 — **래퍼는 그 기준이 아니라 "invoker면 실행 자체가 불가능한가"로 등재된 예외이며**(코어 execute가 revoke돼 있다), 대상 지정 인자가 없어 권한이 넓어져도 타인을 고를 수 없다(D-19).

**타인 효율 집계는 함수 시그니처로 강제된다**: public.calc_efficiency에는 대상 지정 인자가 없어(본인 전용) 세션에서 타인을 지정할 방법이 없고, 팀원 효율은 검증·감사를 진 팀 집계 definer 2종만 반환한다. 화면 계약이 아니라 스키마가 강제하는 구조다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## 단위·식별자 규약

| 항목 | 규약 |
|------|------|
| 시각 | **timestamptz** — UTC 저장, 표시·경계 판정은 사용자 시간대(profiles.timezone) 변환 |
| 기간·소요 | **integer** — 분(minute) 단위 정수 |
| 투입 분·점유 분 | **integer** — 투입 분(engaged_minutes)은 항목이 놓인 슬롯당 30, 점유 분(occupied_minutes)은 기록 슬롯 수 × 30이다. 둘 다 30의 배수라 소수점이 없다([03_work_logs.md](./03_work_logs.md)) |
| 동시 진행 밀도 | **numeric** — concurrency = Σ항목 수 ÷ 기록 슬롯 수. 시간이 아니라 비율이라 정수가 아니다 |
| 일자·기간 경계 | **date** — 사용자 시간대 기준 산출(used_on · sent_on · due_date · period_start · leave_date · start_date · work_date). holiday_date는 한국 공휴일 달력의 자연 일자 |
| 색상 | **text** — hex #RRGGBB CHECK |
| 슬롯 시각 | **timestamptz** — logged_at은 UTC 30분 그리드(date_bin CHECK). 근무시간 제한 없음 — 00:00~23:30 전 슬롯 입력 가능 |
| PK | **uuid** — gen_random_uuid()(별도 표기 없으면). 1:1 확장 테이블은 소유 테이블의 PK를 공유. 관계 테이블(team_members · daily_work_schedules)은 복합 PK. holidays는 holiday_date 단일 PK, app_settings만 smallint 단일 행(id = 1)이다 |

NULL 열 표기: **N** = 필수(NOT NULL), **Y** = 선택(nullable). 키 표기: **PK**(기본키) / **FK → table.col (정책)**(외래키·ON DELETE 정책) / **UQ**(고유 제약). created_at·updated_at은 timestamptz NOT NULL DEFAULT now()가 기본이며, updated_at 보유 테이블은 set_updated_at() 트리거가 자동 갱신한다.

**set_updated_at 대상 12개**: profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · ai_summaries · leaves · teams · daily_work_schedules · app_settings. **배제 10개**: append-only인 ai_usage_logs · mail_logs · task_activities · team_access_logs · **task_comments · task_attachments**, service role 갱신형 holidays, 관리 행위만 있는 team_members, 이력 보존인 task_issues · timesheets. 12 + 10 = 22로 전 테이블을 남김없이 분류한다([09_functions_triggers.md](./09_functions_triggers.md)).

### Storage 버킷

**2종**이다 — avatars · task-files.

| 버킷 | 공개 여부 | 경로 규약 | 읽기 | 쓰기·삭제 |
|------|-----------|-----------|------|-----------|
| **avatars** | 공개 | {user_id}/{filename} | 인증 사용자 전원(프로필 표시) | 경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 admin(미팅 2 — 프로필 사진) |
| **task-files** | **비공개**(public = false) | {task_id}/{uuid}_{file_name} — 첫 세그먼트가 task_id다 | 경로 첫 세그먼트 태스크가 **invoker RLS로 보이는 사용자**. 다운로드는 **수명 60초 서명 URL**로 발급한다 | 쓰기는 그 태스크 담당자에 대해 **private.is_my_member(t.user_id)** 가 참인 사용자(팀장·admin), 삭제는 업로더 본인 또는 위 쓰기 권한자 |

- **task-files의 상한**(file_size_limit 10MB · allowed_mime_types 허용 목록)은 버킷 설정이라 **SQL 마이그레이션 범위 밖**이며 배포 체크리스트로 관리한다(avatars와 동일 취급). 메타 원장 task_attachments는 별도 CHECK로 같은 상한을 DB에서도 강제한다([04_tasks.md](./04_tasks.md)).
- **읽기가 공개인지 여부가 두 버킷의 갈림점이다**: 아바타는 팀 UI 어디서나 표시되므로 공개, 첨부는 태스크 가시성을 상속해야 하므로 비공개 + 서명 URL이다.

---

## 전역 ERD

전체 개체·관계 다이어그램(**22테이블 + auth.users**)·표기 규약·관계 요약의 정본은 **[erd.md](./erd.md)** 다. 소유권 척추는 auth.users이며, 그 아래로 프로필·설정·업무 기록·태스크·AI·메일·휴가·일별 근무시간이 매달린다. 그 위에 **팀 축**(teams · team_members — tasks · leaves · notification_settings · daily_work_schedules의 읽기 확장 근거)이 얹히고, **categories · holidays · app_settings** 세 테이블만 소유자 FK 없이 전역 자원으로 독립한다.

---

## 폴더 목차

| 파일 | 도메인 | 테이블 수 |
|------|--------|:---------:|
| [erd.md](./erd.md) | **전역 ERD** — 조감도·표기 규약·관계 요약 | — |
| [01_profiles_settings.md](./01_profiles_settings.md) | 프로필·알림 설정·메일 수신 설정 | 3 (profiles · notification_settings · mail_settings) |
| [02_categories.md](./02_categories.md) | 업무 카테고리(전사 공용) | 1 (categories) |
| [03_work_logs.md](./03_work_logs.md) | 업무 기록(핵심) | 2 (work_logs · work_log_entries) |
| [04_tasks.md](./04_tasks.md) | 태스크·이슈·이력·협업(댓글·첨부) | **5** (tasks · task_issues · task_activities · **task_comments · task_attachments**) |
| [05_ai.md](./05_ai.md) | AI 요약·사용 이력 | 2 (ai_summaries · ai_usage_logs) |
| [06_mail.md](./06_mail.md) | 메일 발송 이력 | 1 (mail_logs) |
| [11_calendar.md](./11_calendar.md) | 공휴일·휴가 | 2 (holidays · leaves) |
| [12_teams.md](./12_teams.md) | 팀·역할(RBAC)·열람 감사 | 3 (teams · team_members · team_access_logs) |
| [13_timesheets.md](./13_timesheets.md) | 타임시트(확정 스냅샷) | 1 (timesheets) |
| [14_work_schedules_policy.md](./14_work_schedules_policy.md) | 자율출근제·회사 정책 | 2 (daily_work_schedules · app_settings) |
| [07_constraints_integrity.md](./07_constraints_integrity.md) | enum·CHECK·UNIQUE·인덱스·FK ON DELETE·복합 FK | — |
| [08_rls_policies.md](./08_rls_policies.md) | RLS 정책 정본(22테이블 전 정책 62개) | — |
| [09_functions_triggers.md](./09_functions_triggers.md) | 효율 함수·집계·헬퍼·트리거·앱 RPC | — |
| [10_migrations_seed.md](./10_migrations_seed.md) | supabase/migrations/ 목록·실행 순서·시드 | — |

전 22테이블은 도메인 파일 01~06·11~14에 있고, auth.users는 Supabase Auth가 관리하므로 컬럼 명세를 두지 않고 소유권 앵커로만 참조한다. 위 표의 테이블 수를 더하면 3 + 1 + 2 + 5 + 2 + 1 + 2 + 3 + 1 + 2 = 22다. 도메인 파일 번호가 06 다음 11로 이어지는 이유는 횡단 문서 07~10으로 들어오는 타 폴더 링크를 보존하기 위해서다 — 읽는 순서는 본 목차(01~06 → 11~14 → 07~10)를 따른다.

---

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | **150개** (정본 [../02_features](../02_features/README.md)) |
| 문서 도메인 | 12개 |
| 기능 접두사 | 14종 |
| 화면 | 22본 |
| 테이블 | **22개** + Supabase 관리 auth.users |
| 컬럼 | **173개** — 도메인 파일 01~06·11~14의 컬럼 명세 표 합산(26 + 9 + 15 + 49 + 16 + 8 + 11 + 15 + 8 + 16). 본 폴더가 이 값의 정본이다 |
| enum | **10종** (정본 [07_constraints_integrity.md](./07_constraints_integrity.md)) |
| RLS 정책 | **62개** — 정본은 [08_rls_policies.md](./08_rls_policies.md)의 정책 수 요약표다(SELECT 22 · INSERT 17 · UPDATE 15 · DELETE 8). 마이그레이션 검수 기준을 겸한다 |
| 트리거 함수 | **12종** — 그중 definer는 5종이다. 정본은 [09_functions_triggers.md](./09_functions_triggers.md) |
| security definer | **17종** — private 헬퍼 5 · 산출 코어 1 · **본인 조회 래퍼 1** · 팀 집계 4 · 트리거 5 · 앱 RPC 1. 정본은 [09_functions_triggers.md](./09_functions_triggers.md) |
| 마이그레이션 | **27개 파일** — 기반 2 · 테이블 11 · 인덱스 1 · RLS 2 · 트리거 2 · 함수 3 · RPC 4 · 시드 2. 정본은 [10_migrations_seed.md](./10_migrations_seed.md) |
| Storage 버킷 | **2종**(avatars · task-files) |
| 에러 코드 | **72종 · 13도메인** (정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)). 본 폴더는 그 부분집합을 인용한다 |
| 컬럼 가드 잠금 컬럼 | **6컬럼** — difficulty · estimated_minutes · user_id · team_id · start_date · due_date (팀 태스크에서 리더·admin만 변경) |
| 완료 기준 | 11항목 |
| 효율 가중치 | **6축** — 기록 충실도 15 · 업무 집중 비중 15 · 계획 이행률 22 · 납기 준수율 18 · 공수 정확도 18 · **공수 소화율 12** = 100 |
| 등급 컷오프 | A ≥ 85 · B ≥ 70 · C ≥ 55 · 미만 D (app_settings 저장값) |
| 슬롯 항목 상한 | **두지 않는다**(효율 산식 v5). app_settings.max_entries_per_slot 컬럼과 기본값 6은 하위 호환으로 남되 강제하지 않는다 |

---

## 관련 문서

- 전역 ERD·관계 요약 → [erd.md](./erd.md)
- 제약·enum·UNIQUE·FK 정책 전체 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 정본 → [08_rls_policies.md](./08_rls_policies.md)
- 효율 함수·헬퍼·트리거·RPC 정본 → [09_functions_triggers.md](./09_functions_triggers.md)
- 마이그레이션·시드(27개 파일) → [10_migrations_seed.md](./10_migrations_seed.md)
- 작업 계약(테이블·enum·산식 확정안) → [../../.omc/handoffs/design_contract.md](../../.omc/handoffs/design_contract.md)
- 작업 계약(태스크 생성·삭제 권한 축소 · 협업 표면 신설) → [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)
