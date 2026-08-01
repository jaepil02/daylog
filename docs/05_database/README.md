# 05_database — 데이터베이스

> **대상**: DayLog — PostgreSQL 17(Supabase) 위의 업무 테이블 23종·제약·RLS·함수·트리거·마이그레이션
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 고정 기준 전 축 재계산(테이블 23 · 컬럼 178 · 정책 66 · 함수 49 · definer 29 · 트리거 39 · enum 11/42 · 인덱스 55 · CHECK 27 · FK 39 · 마이그레이션 51/58 · realtime 3) · 효율 v5 6축 → v6 3축 · 컬럼 가드 잠금 9컬럼 · 시간 축 3 → 2로 갱신
> **원천**: db_migration/(스키마 정본 51파일) · 라이브 Supabase 전수 실측(2026-08-01 — pg_class · information_schema.columns · pg_policies qual 전문 · pg_proc prosrc·proacl·proconfig · pg_trigger · pg_constraint contype 집계 · pg_publication_tables · storage.buckets · supabase_migrations.schema_migrations · get_advisors · 역할별 RLS 실동작 시험) · [../README.md](../README.md)(고정 기준)

본 폴더는 DayLog 데이터베이스의 **구현 정합 정본**이다. 라이브 DB는 PostgreSQL **17.6**이며 public 스키마에 업무 테이블 **23개**(+ Supabase Auth가 관리하는 auth.users), 컬럼 **178개**, RLS 정책 **66개**(+ storage.objects 3), 함수 **49개**, 트리거 **39개**를 두고 마이그레이션 파일 **51개**(적용 58버전)로 만들어져 있다. 설치 확장은 Supabase 기본 5종(plpgsql · uuid-ossp · pgcrypto · pg_stat_statements · supabase_vault)뿐이고, 스키마가 쓰는 gen_random_uuid·date_bin은 PostgreSQL 17 코어가 제공한다.

## 테이블 23종 (이름 집합 — 대조 정본)

ai_summaries · ai_usage_logs · app_settings · categories · daily_work_schedules · holidays · leaves · mail_logs · mail_settings · notification_settings · notifications · profiles · task_activities · task_attachments · task_comments · task_issues · **task_links** · tasks · team_access_logs · team_members · teams · work_log_entries · work_logs

**timesheets는 없다** — db_migration/0610_remove_timesheets.sql이 테이블·함수·정책·알림을 전면 제거했다. **task_links가 있다** — db_migration/0680_task_links.sql이 간트 선후행 의존관계를 담는 23번째 테이블로 신설했다(2026-07-31). 23테이블 전부 ROW LEVEL SECURITY가 ENABLE이고 FORCE는 0개다.

---

## 접근 모델 — 소유 + 확장 + 집계

기본은 **소유자 본인**이고, 확장은 명시 정책으로만 열린다. **업무 기록(work_logs · work_log_entries)은 읽기 확장을 하지 않는다** — 팀장·관리자는 팀원 기록의 memo 원문을 볼 수 없으며, 반환 타입에 memo를 담지 않는 security definer 집계 함수만 통해 팀원 데이터를 본다.

| 축 | 규칙 |
|----|------|
| 기본(소유) | 전 업무 데이터는 소유자 본인(user_id = auth.uid())만 접근한다. 1:1 확장 테이블은 PK를 auth.uid()와 대조한다 |
| 리더·admin 읽기 확장 | private.is_my_member(user_id) 축으로 **tasks · leaves · notification_settings · daily_work_schedules 4종**만 넓힌다. work_logs·work_log_entries·notifications는 넓히지 않는다 |
| 집계 노출 | 팀원 기록 열람은 team_overview · member_summary · member_task_entries 셋이 담당한다. 전부 security definer이고 **반환 타입에 memo가 없으며** 호출 시 team_access_logs에 감사 행을 남긴다 |
| 가시성 상속 | task_activities · task_comments · task_attachments · task_links는 소유자 컬럼이 아니라 **대상 태스크의 가시성을 EXISTS로 상속**한다(task_links는 source·target 양쪽). 단 task_attachments·task_links의 쓰기는 상속이 아니라 is_my_member·led_team_ids로 좁힌다 |
| 쓰기 예외 | tasks(생성은 리더·admin, **9컬럼 가드**) · task_links(생성·수정·삭제 전부 양쪽 태스크의 리더·admin) · task_issues(보고자 또는 관할 리더·admin) · task_comments(대상 태스크가 보이면 작성 — 수정·삭제 정책 없음) · task_attachments(is_my_member 업로드 · 업로더 또는 리더·admin 삭제) · teams·team_members·categories·app_settings(admin) · profiles(본인 또는 admin) |
| 전역 자원 | categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·**쓰기 정책 없음**) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기) |
| 봉인 테이블 | task_activities · mail_logs · team_access_logs는 SELECT 정책만, notifications는 INSERT 정책만 없다. 기록 경로가 definer 함수 또는 service role로 한정된다 |
| 강제 위치 | 애플리케이션이 아니라 DB 계층 — RLS 정책 66 + private 헬퍼 5종 + BEFORE 가드 트리거 9종 |

**admin 판정은 하이브리드다.** 전역 admin의 정본은 profiles.is_admin 컬럼이고, private.is_admin()이 이 컬럼만 본다. LEADER·MEMBER는 team_members.role로 팀별 부여되며 user_role enum에 ADMIN 값이 없다. admin ⊃ leader 포함관계는 **private.is_my_member 한 곳**에서 구현된다. 정책 전수는 [08_rls_policies.md](./08_rls_policies.md), 함수 전수는 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.

**담당자가 바꿀 수 있는 태스크 메타 컬럼은 진행 상태 하나뿐이다.** tasks의 difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id **9컬럼**은 관할 리더·admin만 바꾸고, team_id 변경은 admin 전용이다(tasks_column_guard · 0650). sort_key는 상태 변경과 같은 UPDATE에 실리므로 의도적으로 잠그지 않는다. tasks.team_id는 NOT NULL이라 무팀 개인 태스크가 존재하지 않는다.

---

## 함수 구성 — 49종

public **40종**(트리거 함수 21 + 호출형 19) + private **9종** = 49종이며, **48종이 SET search_path = '' 를 갖고 예외는 task_links_guard 하나**(search_path = public, pg_temp)다.

| 구분 | 종수 | 목록 | definer |
|------|:----:|------|:-------:|
| private 헬퍼 | 5 | is_admin · is_my_member · led_team_ids · my_team_ids · shares_team | 5 |
| private 산출 코어 | 1 | calc_efficiency_core — 효율 **v6 3축** 산식의 유일한 정의처(반환 11컬럼) | 1 |
| private 알림 | 3 | push_notification · notify_person_label · notify_status_label | 2 (notify_status_label만 invoker) |
| public 팀 집계 | 3 | team_overview · member_summary · member_task_entries | 3 |
| public 본인 효율 래퍼 | 1 | calc_efficiency — 대상 지정 인자가 없다 | 1 |
| public 보조 집계·조회 | 3 | stats_category_minutes · stats_task_minutes · task_promotion_chain | 0 |
| public 앱 RPC | 12 | complete_onboarding · upsert_work_log · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · claim_ai_usage · claim_mail_send · handover_user | 3 (complete_onboarding · reassign_task · handover_user) |
| public 트리거 함수 | 21 | set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · tasks_hierarchy_guard · task_issues_guard · **task_links_guard** · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · team_members_delete_guard · notifications_column_guard · task_activity_log · notify_task_activity · notify_task_issue · notify_task_comment · notify_task_attachment · notify_team_member · notify_leave_inserted · notify_leave_updated · notify_leave_deleted | 14 |

호출형 공개 함수 19 = 팀 집계 3 + 본인 래퍼 1 + 보조 집계·조회 3 + 앱 RPC 12다. 앱 RPC 12종 중 definer는 complete_onboarding · reassign_task · handover_user 3종이며, 나머지 9종은 invoker다.

**0640이 미사용 RPC 6종(dashboard_today · my_access_history · set_daily_schedule · wbs_tree · week_grid · copy_previous_slot)을 DROP했고, 0660이 task_promotion_chain을 · 0680이 task_links_guard를 더했다** — 위 표는 그 결과다([10_migrations_seed.md](./10_migrations_seed.md)).

### security definer 전수 29종

**private 8** — calc_efficiency_core · is_admin · is_my_member · led_team_ids · my_team_ids · notify_person_label · push_notification · shares_team

**public 호출형 7** — calc_efficiency · complete_onboarding · handover_user · member_summary · member_task_entries · reassign_task · team_overview

**public 트리거 함수 14** — notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member · profiles_admin_guard · profiles_last_admin_guard · task_activity_log · **task_links_guard** · tasks_hierarchy_guard · team_members_delete_guard

8 + 7 + 14 = **29**. 판정 기준은 "invoker면 판정이 틀리는가" 하나다 — 컬럼 가드 6종(set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · task_issues_guard · work_log_entries_limit_guard)은 OLD·NEW 튜플만 비교하므로 invoker다. **notifications_column_guard도 invoker다.** task_promotion_chain은 definer로 두면 권한 밖 태스크 제목이 계보를 통해 새어 나가므로 invoker다.

**타인 효율 집계는 함수 시그니처가 강제한다** — public.calc_efficiency에는 대상 지정 인자가 없어 세션에서 타인을 지정할 방법이 없고, 팀원 효율은 검증·감사를 진 팀 집계 definer 2종(team_overview · member_summary)만 반환한다.

---

## 단위·식별자 규약

| 항목 | 규약 |
|------|------|
| 시각 | **timestamptz** — UTC 저장, 표시·경계 판정은 사용자 시간대(profiles.timezone) 변환 |
| 슬롯 시각 | **timestamptz** — work_logs.logged_at은 UTC 30분 그리드다(CHECK date_bin). 근무시간 제한이 없어 00:00~23:30 전 슬롯을 입력할 수 있다 |
| 기간·소요 | **integer** — 분(minute) 단위 정수. numeric인 것은 비율·계수뿐이다 |
| 시간 2축 | **투입 분** = 항목이 놓인 슬롯당 30 · **점유 분** = 기록 슬롯 수 × 30. 둘 다 저장하지 않고 조회 시 산출한다. v5의 제3축이던 **배분 투입 분은 폐지됐다**(0630 — 그 값을 먹던 공수 2성분과 categories.productivity_weight가 함께 사라졌다) |
| 동시 진행 밀도 | **numeric** — Σ항목 수 ÷ 기록 슬롯 수. 시간이 아니라 비율이라 정수가 아니며 효율 성분도 아니다(표시 전용 · 기록 슬롯 0이면 NULL) |
| 마감 | **timestamptz** — tasks.due_at. 0630이 date(due_date) → timestamptz(due_at)로 옮겼고 준수 판정은 completed_at ≤ due_at의 원시 시각 비교다 |
| 일자·기간 경계 | **date** — 사용자 시간대 기준 산출(used_on · sent_on · start_date · period_start · period_end · leave_date · work_date). holiday_date는 달력의 자연 일자 |
| 색상 | **text** — CHECK 정규식 ^#[0-9a-fA-F]{6}$ |
| PK | **uuid** DEFAULT gen_random_uuid()가 기본. 1:1 확장 테이블(profiles · notification_settings · mail_settings)은 auth.users의 PK를 공유하고, 복합 PK는 team_members(team_id, user_id) · daily_work_schedules(user_id, work_date) 둘이다. holidays는 holiday_date 단일 PK, app_settings는 smallint 단일 행(CHECK id = 1)이다 |

NULL 열 표기: **N** = 필수(NOT NULL), **Y** = 선택(nullable). 키 표기: **PK**(기본키) · **FK → table.col (정책)**(외래키와 ON DELETE 정책) · **UQ**(고유 제약). created_at·updated_at은 timestamptz NOT NULL DEFAULT now()가 기본이다.

**set_updated_at 부착 13개** = updated_at 컬럼 보유 테이블 13개와 정확히 1:1이다 — ai_summaries · app_settings · categories · daily_work_schedules · leaves · mail_settings · notification_settings · notifications · profiles · tasks · teams · work_log_entries · work_logs. **미보유 10개**(부착 없음): ai_usage_logs · holidays · mail_logs · task_activities · task_attachments · task_comments · task_issues · **task_links** · team_access_logs · team_members. 13 + 10 = 23으로 전 테이블을 남김없이 분류한다.

### Storage 버킷

정본은 **1종**이다 — task-files. storage.objects 정책은 **3개**이며 db_migration/1000_storage_buckets_and_realtime.sql이 만들었다.

| 버킷 | 공개 | 상한 | 경로 규약 | 읽기 | 쓰기·삭제 |
|------|:----:|------|-----------|------|-----------|
| **task-files** | 비공개 | 10MB · mime 15종 | {task_id}/{uuid}_{file_name} | 첫 세그먼트 태스크가 invoker RLS로 보이는 사용자. 다운로드는 수명 60초 서명 URL | 업로드는 private.is_my_member(태스크 담당자)가 참인 사용자, 삭제는 객체 owner 또는 같은 조건. **UPDATE 정책이 없다** — 교체는 삭제 후 재업로드다 |

- **avatars 버킷·정책 4종과 reference 프로젝트 시절의 잔재 버킷 task-attachments는 0640에서 함께 제거됐다** — avatars는 프로필 사진 업로드가 구현된 적이 없어 객체 0개였고, task-attachments는 2026-07-22 reference 프로젝트 시절에 만들어져 객체 2건이 남아 있었으나 어느 마이그레이션도 소유하지 않고 **정책이 0개**라 authenticated로는 접근 경로가 없었다. 현행 첨부 경로는 task-files뿐이다.
- 버킷의 file_size_limit·allowed_mime_types는 버킷 설정이라 SQL로 강제되지 않는다. 메타 원장 task_attachments가 CHECK로 같은 10MB 상한을 DB에서도 강제한다([04_tasks.md](./04_tasks.md)).

### realtime

supabase_realtime publication 등재는 **3종**이다 — public.tasks(1000_storage_buckets_and_realtime.sql) · public.notifications(0600_notifications.sql의 조건부 DO 블록) · **public.task_links**(0680_task_links.sql). 간트 화면이 다른 세션의 링크 변경을 즉시 반영하기 위해 세 번째가 더해졌다.

---

## 전역 ERD

전체 개체·관계 다이어그램(**23테이블 + auth.users**)·표기 규약·관계 요약의 정본은 [erd.md](./erd.md)다. 소유권 척추는 auth.users이며 그 아래로 프로필·설정·업무 기록·태스크·AI·메일·휴가·일별 근무시간·알림이 매달린다. 그 위에 팀 축(teams · team_members)이 얹혀 읽기 확장의 근거만 제공하고, **categories · holidays · app_settings** 셋만 소유자 FK 없이 전역 자원으로 독립한다. task_links는 소유자 FK 없이 tasks만 두 번 참조하는 유일한 테이블이다.

---

## 폴더 목차

| 파일 | 도메인 | 테이블 수 | 컬럼 |
|------|--------|:---------:|:----:|
| [erd.md](./erd.md) | **전역 ERD** — 조감도·표기 규약·관계 요약 | — | — |
| [01_profiles_settings.md](./01_profiles_settings.md) | 프로필·알림 설정·메일 수신 설정 | 3 (profiles · notification_settings · mail_settings) | 24 |
| [02_categories.md](./02_categories.md) | 업무 카테고리(전사 공용) | 1 (categories) | 8 |
| [03_work_logs.md](./03_work_logs.md) | 업무 기록(핵심) | 2 (work_logs · work_log_entries) | 15 |
| [04_tasks.md](./04_tasks.md) | 태스크·이슈·이력·협업·선후행 링크 | 6 (tasks · task_issues · task_activities · task_comments · task_attachments · task_links) | 54 |
| [05_ai.md](./05_ai.md) | AI 요약·사용 이력 | 2 (ai_summaries · ai_usage_logs) | 15 |
| [06_mail.md](./06_mail.md) | 메일 발송 이력 | 1 (mail_logs) | 8 |
| [11_calendar.md](./11_calendar.md) | 공휴일·휴가 | 2 (holidays · leaves) | 11 |
| [12_teams.md](./12_teams.md) | 팀·역할(RBAC)·열람 감사 | 3 (teams · team_members · team_access_logs) | 14 |
| [13_notifications.md](./13_notifications.md) | 인앱 알림 수신함 | 1 (notifications) | 14 |
| [14_work_schedules_policy.md](./14_work_schedules_policy.md) | 자율출근제·회사 정책 | 2 (daily_work_schedules · app_settings) | 15 |
| [07_constraints_integrity.md](./07_constraints_integrity.md) | enum·CHECK·UNIQUE·인덱스·FK ON DELETE·복합 FK | — | — |
| [08_rls_policies.md](./08_rls_policies.md) | RLS 정책 전수(public 66 + storage 3) | — | — |
| [09_functions_triggers.md](./09_functions_triggers.md) | 함수 49종·효율 v6 3축 코어·definer 29·트리거 39 | — | — |
| [10_migrations_seed.md](./10_migrations_seed.md) | 마이그레이션 51파일 ↔ 적용 58버전·시드·GUC | — | — |

테이블 수 합계는 3 + 1 + 2 + 6 + 2 + 1 + 2 + 3 + 1 + 2 = **23**, 컬럼 합계는 24 + 8 + 15 + 54 + 15 + 8 + 11 + 14 + 14 + 15 = **178**이다. auth.users는 Supabase Auth가 관리하므로 컬럼 명세를 두지 않고 소유권 앵커로만 참조한다. 도메인 파일 번호가 06 다음 11로 이어지는 이유는 횡단 문서 07~10으로 들어오는 타 폴더 링크를 보존하기 위해서다 — 읽는 순서는 본 목차(01~06 → 11~14 → 07~10)를 따른다.

**task_links는 04_tasks.md가 담되 테이블 번호는 23번을 받는다** — 신설 테이블이 기존 22개의 번호를 밀지 않도록 맨 뒤에 붙였다.

---

## 고정 기준 (본 폴더가 정본인 값)

| 항목 | 기준 | 정본 |
|------|------|------|
| 테이블 | **23개** + Supabase 관리 auth.users | 본 문서의 이름 집합 |
| 컬럼 | **178개** | 도메인 파일 01~06·11~14의 컬럼 명세 표 합산 |
| enum | **11종 · 라벨 42** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| CHECK 제약 | **27개** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| PK · UNIQUE | **PK 23 · UNIQUE 9** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| 인덱스 | **55개** — 제약 부수 32(PK 23 + UQ 9) + 독립 23 | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| FK | **39개** — CASCADE 25 · SET NULL 12 · RESTRICT 1 · NO ACTION 1 | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| RLS 정책 | **public 66**(SELECT 23 · INSERT 17 · UPDATE 16 · DELETE 10) + **storage.objects 3** | [08_rls_policies.md](./08_rls_policies.md) |
| 함수 | **49종** — public 40(트리거 21 + 호출형 19) + private 9 | [09_functions_triggers.md](./09_functions_triggers.md) |
| security definer | **29종** — private 8 + public 호출형 7 + public 트리거 14 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 트리거 | **39개** — set_updated_at 13 · 가드 9 · 자동화 2 · 이력 4 · 알림 11 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 마이그레이션 | **파일 51 · 적용 58버전** | [10_migrations_seed.md](./10_migrations_seed.md) |
| Storage 버킷 | 정본 **1종**(task-files · 비공개 · 10MB · mime 15종) | 본 문서 |
| realtime | **3종** — tasks · notifications · task_links | 본 문서 |
| 효율 가중치 | **3축 v6** — 납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25 = 100 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 효율 코어 반환 | **11컬럼** — day · score · grade · log_rate · due_rate · difficulty_rate · logged_slots · skipped_slots · total_slots · occupied_minutes · concurrency | [09_functions_triggers.md](./09_functions_triggers.md) |
| 등급 컷오프 | A ≥ 85 · B ≥ 70 · C ≥ 55 · 미만 D (app_settings 저장값) | [14_work_schedules_policy.md](./14_work_schedules_policy.md) |
| 컬럼 가드 잠금 | **9컬럼** — difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id | [04_tasks.md](./04_tasks.md) |
| 슬롯 항목 상한 | **두지 않는다**. app_settings.max_entries_per_slot 컬럼은 0640에서 제거됐다 | [03_work_logs.md](./03_work_logs.md) |
| 시간 축 | **2축** — 투입 분 · 점유 분. 배분 투입 분은 0630에서 폐지됐다 | [03_work_logs.md](./03_work_logs.md) |
| 운영 상한 | AI 20/일 · 메일 개인 5/일 · 메일 전역 500/일 — **GUC 영구 설정이 0건이라 함수 폴백값이 실효값** | [10_migrations_seed.md](./10_migrations_seed.md) |

기능 161 · 화면 20본 · 에러 코드 56종 같은 폴더 밖 수치의 정본은 [../README.md](../README.md)다.

---

## 관련 문서

- 전역 ERD·관계 요약 → [erd.md](./erd.md)
- 제약·enum·인덱스·FK 정책 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·효율 코어·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 마이그레이션·시드·GUC → [10_migrations_seed.md](./10_migrations_seed.md)
- 조회 쿼리·RPC 호출 표면 → [../06_api/README.md](../06_api/README.md)
- RLS 소유 격리·팀 RBAC 위협 서술 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md) · [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
