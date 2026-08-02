# 05_database — 데이터베이스

> **대상**: DayLog — PostgreSQL 17(Supabase) 위의 업무 테이블 30종·제약·RLS·함수·트리거·마이그레이션
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02(4차) — 산출물 체크리스트(Phase 3-W2 · 0790) 반영: **project_checklist_items**(30번째 테이블 · 항목 기반 · 문서 연결이 곧 체크) · checklist_document_guard(definer) 신설. 테이블 29 → **30** · 컬럼 242 → **251** · 정책 84 → **88** · 함수 70 → **71** · definer 46 → **47** · 트리거 46 → **48** · CHECK 44 → **45** · FK 55 → **57** · 인덱스 75 → **77** · 마이그레이션 **71/70**
> **개정일**: 2026-08-02(3차) — 공수 스냅샷·가동률(D6 Phase 3-W1 · 0780) 반영: work_log_entries.**project_id**(스냅샷·백필 52행) · upsert_work_log 개정(서버 강제 상속) · **project_workload** 집계 신설. 컬럼 241 → **242** · 함수 69 → **70**(호출형 29) · definer 45 → **46** · 인덱스 74 → **75** · FK 54 → **55** · 마이그레이션 **70/69**
> **개정일**: 2026-08-02(2차) — 산출물·마일스톤(D-31 Phase 2) 반영으로 고정 기준 재계산(테이블 **29** · 컬럼 **241** · 정책 **84**+storage 6 · 함수 **69** · definer **45** · 트리거 **46** · enum **16/69** · 인덱스 74 · CHECK 44 · UNIQUE 13 · FK 54 · 마이그레이션 69/68) · 컬럼 가드 잠금 10 → **11컬럼**(+milestone_id) · 버킷 1 → **2종**(+project-docs) · 도메인 파일 [16_documents.md](./16_documents.md) 신설
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영으로 고정 기준 재계산(테이블 **25** · 컬럼 **198** · 정책 **74** · 함수 **61** · definer **39** · 트리거 **42** · enum **13/50** · 인덱스 62 · CHECK 34 · UNIQUE 10 · FK 44) · 컬럼 가드 잠금 9 → **10컬럼** · 링크 경계 팀 → **프로젝트**
> **개정일**: 2026-08-01 — 고정 기준 전 축 재계산(테이블 23 · 컬럼 178 · 정책 66 · 함수 49 · definer 29 · 트리거 39 · enum 11/42 · 인덱스 55 · CHECK 27 · FK 39 · 마이그레이션 51/58 · realtime 3) · 효율 v5 6축 → v6 3축 · 컬럼 가드 잠금 9컬럼 · 시간 축 3 → 2로 갱신
> **원천**: db_migration/(스키마 정본) · 라이브 Supabase 전수 실측(2026-08-01 · **2026-08-02 Phase 1 적용 직후** — pg_class · information_schema.columns · pg_policies qual 전문 · pg_proc prosrc·proacl·proconfig · pg_trigger · pg_constraint contype 집계 · pg_publication_tables · storage.buckets · supabase_migrations.schema_migrations · get_advisors · 역할별 RLS 실동작 시험) · [../README.md](../README.md)(고정 기준)

본 폴더는 DayLog 데이터베이스의 **구현 정합 정본**이다. 라이브 DB는 PostgreSQL **17.6**이며 public 스키마에 업무 테이블 **30개**(+ Supabase Auth가 관리하는 auth.users), 컬럼 **251개**, RLS 정책 **88개**(+ storage.objects 6), 함수 **71개**, 트리거 **48개**를 둔다. 설치 확장은 Supabase 기본 5종(plpgsql · uuid-ossp · pgcrypto · pg_stat_statements · supabase_vault)뿐이고, 스키마가 쓰는 gen_random_uuid·date_bin은 PostgreSQL 17 코어가 제공한다.

## 테이블 30종 (이름 집합 — 대조 정본)

ai_summaries · ai_usage_logs · app_settings · categories · daily_work_schedules · **document_access_logs** · **document_versions** · **documents** · holidays · leaves · mail_logs · mail_settings · notification_settings · notifications · profiles · **project_checklist_items** · **project_members** · **project_milestones** · **projects** · task_activities · task_attachments · task_comments · task_issues · **task_links** · tasks · team_access_logs · team_members · teams · work_log_entries · work_logs

**timesheets는 없다** — db_migration/0610_remove_timesheets.sql이 테이블·함수·정책·알림을 전면 제거했다. **task_links가 있다** — db_migration/0680_task_links.sql이 간트 선후행 의존관계를 담는 23번째 테이블로 신설했다(2026-07-31). **projects·project_members가 24·25번째다** — db_migration/0700_projects.sql이 팀과 병존하는 실행 축으로 신설했다(2026-08-02 · D-30). **documents·document_versions·document_access_logs·project_milestones가 26~29번째다** — db_migration/0740·0770이 산출물 버전관리·마일스톤 축으로 신설했다(2026-08-02 · D-31). **project_checklist_items가 30번째다** — db_migration/0790_project_checklist.sql이 산출물 체크리스트(항목 기반)로 신설했다(2026-08-02 · Phase 3-W2). 30테이블 전부 ROW LEVEL SECURITY가 ENABLE이고 FORCE는 0개다.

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
| 봉인 테이블 | task_activities · mail_logs · team_access_logs · **document_versions · document_access_logs**는 SELECT 정책만, notifications는 INSERT 정책만 없다. 기록 경로가 definer 함수 또는 service role로 한정된다 |
| 실행 축(프로젝트) | projects·project_members는 **소유자 컬럼이 없다** — 읽기는 내 활성 투입 OR admin OR 내 리딩 팀원이 참여한 프로젝트, 쓰기는 admin·PM 축이다. tasks는 team_id(필수)·project_id(선택) 2축 귀속이며 정책에 프로젝트 축이 OR로 더해졌다(정본 [15_projects.md](./15_projects.md)) |
| 산출물 축(문서) | documents·project_milestones·project_checklist_items의 열람은 프로젝트 가시성 축 그대로다. 문서 등록·버전 업로드는 **VIEWER 제외 참여자**(can_author_project), 속성 수정·폐기는 PM·admin, 승인·반려·마일스톤·체크리스트 관리는 PM·PL·admin이다. **버전은 append-only**이며 상태 전이·감사 기록은 definer RPC만 수행한다(정본 [16_documents.md](./16_documents.md)) |
| 강제 위치 | 애플리케이션이 아니라 DB 계층 — RLS 정책 88 + private 헬퍼 12종(팀 5 · 프로젝트 7) + BEFORE 가드 트리거 14종 |

**admin 판정은 하이브리드다.** 전역 admin의 정본은 profiles.is_admin 컬럼이고, private.is_admin()이 이 컬럼만 본다. LEADER·MEMBER는 team_members.role로 팀별 부여되며 user_role enum에 ADMIN 값이 없다. admin ⊃ leader 포함관계는 **private.is_my_member 한 곳**에서 구현된다. 정책 전수는 [08_rls_policies.md](./08_rls_policies.md), 함수 전수는 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.

**담당자가 바꿀 수 있는 태스크 메타 컬럼은 진행 상태 하나뿐이다.** tasks의 difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id · project_id · **milestone_id 11컬럼**은 관할 리더·admin 또는 관련 프로젝트 PM/PL만 바꾸고, team_id 변경은 admin 전용, project_id 변경은 admin 또는 이동 전후 프로젝트 양쪽의 PM/PL 전용이다(tasks_column_guard · 0650 · 0720 · 0770). sort_key는 상태 변경과 같은 UPDATE에 실리므로 의도적으로 잠그지 않는다. tasks.team_id는 NOT NULL이라 무팀 개인 태스크가 존재하지 않고, project_id는 nullable이라 미배정(사내·간접 업무) 태스크는 존재한다.

---

## 함수 구성 — 71종

public **55종**(트리거 함수 26 + 호출형 29) + private **16종** = 71종이며, **70종이 SET search_path = '' 를 갖고 예외는 task_links_guard 하나**(search_path = public, pg_temp)다.

| 구분 | 종수 | 목록 | definer |
|------|:----:|------|:-------:|
| private 팀 헬퍼 | 5 | is_admin · is_my_member · led_team_ids · my_team_ids · shares_team | 5 |
| private 프로젝트 헬퍼 | 7 | my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids · **can_author_project** | 7 |
| private 산출 코어 | 1 | calc_efficiency_core — 효율 **v6 3축** 산식의 유일한 정의처(반환 11컬럼) | 1 |
| private 알림 | 3 | push_notification · notify_person_label · notify_status_label | 2 (notify_status_label만 invoker) |
| public 팀 집계 | 3 | team_overview · member_summary · member_task_entries | 3 |
| public 본인 효율 래퍼 | 1 | calc_efficiency — 대상 지정 인자가 없다 | 1 |
| public 보조 집계·조회 | 5 | stats_category_minutes · stats_task_minutes · task_promotion_chain · **user_allocation_totals** · **project_workload** | 2 (user_allocation_totals · project_workload) |
| public 앱 RPC | 20 | complete_onboarding · upsert_work_log · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · claim_ai_usage · claim_mail_send · handover_user · **create_project** · **assign_project_member** · **remove_project_member** · **register_document** · **add_document_version** · **request_document_review** · **review_document_version** · **log_document_access** | 9 (complete_onboarding · reassign_task · handover_user · assign_project_member · remove_project_member · add_document_version · request_document_review · review_document_version · log_document_access) |
| public 트리거 함수 | 26 | set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · tasks_hierarchy_guard · task_issues_guard · **task_links_guard** · **projects_column_guard** · **tasks_project_link_guard** · **documents_column_guard** · **tasks_milestone_guard** · **checklist_document_guard** · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · team_members_delete_guard · notifications_column_guard · task_activity_log · notify_task_activity · notify_task_issue · notify_task_comment · notify_task_attachment · notify_team_member · notify_leave_inserted · notify_leave_updated · notify_leave_deleted | 17 |

호출형 공개 함수 29 = 팀 집계 3 + 본인 래퍼 1 + 보조 집계·조회 5 + 앱 RPC 20이다. 앱 RPC 20종 중 definer는 9종이며 나머지 11종은 invoker다 — **create_project·register_document는 invoker**로, 최종 강제를 INSERT 정책에 맡기고 RPC는 번호 원자 채번만 보탠다.

**0640이 미사용 RPC 6종(dashboard_today · my_access_history · set_daily_schedule · wbs_tree · week_grid · copy_previous_slot)을 DROP했고, 0660이 task_promotion_chain을 · 0680이 task_links_guard를 · 0710·0730·0731이 프로젝트 축 12종을 · 0750·0760·0770이 산출물 축 8종(can_author_project · documents_column_guard · RPC 5 · tasks_milestone_guard)을 · 0790이 checklist_document_guard를 더했다** — 위 표는 그 결과다([10_migrations_seed.md](./10_migrations_seed.md)).

### security definer 전수 47종

**private 15** — calc_efficiency_core · **can_author_project** · **can_write_project** · is_admin · is_my_member · **is_project_manager** · **is_project_member** · led_team_ids · **led_member_project_ids** · **led_project_ids** · **my_project_ids** · my_team_ids · notify_person_label · push_notification · shares_team

**public 호출형 15** — **add_document_version** · **assign_project_member** · calc_efficiency · complete_onboarding · handover_user · **log_document_access** · member_summary · member_task_entries · **project_workload** · reassign_task · **remove_project_member** · **request_document_review** · **review_document_version** · team_overview · **user_allocation_totals**

**public 트리거 함수 17** — **checklist_document_guard** · notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member · profiles_admin_guard · profiles_last_admin_guard · task_activity_log · **task_links_guard** · **tasks_milestone_guard** · **tasks_project_link_guard** · tasks_hierarchy_guard · team_members_delete_guard

15 + 15 + 17 = **47**. 판정 기준은 "invoker면 판정이 틀리는가" 하나다 — 컬럼 가드 8종(set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · **projects_column_guard** · **documents_column_guard** · task_issues_guard · work_log_entries_limit_guard)은 OLD·NEW 튜플 비교와 is_admin 호출·GUC 검사뿐이라 invoker다. **notifications_column_guard도 invoker다.** task_promotion_chain은 definer로 두면 권한 밖 태스크 제목이 계보를 통해 새어 나가므로 invoker다. **tasks_project_link_guard·tasks_milestone_guard·checklist_document_guard는 definer다** — RLS로 가려진 링크·마일스톤·문서를 못 보면 경계 위반을 통과시킨다(task_links_guard와 같은 논증). **project_workload가 definer인 이유는 work_log_entries가 소유자 본인 RLS뿐이라 invoker로는 타인 공수가 0행으로 보여서다** — 반환은 수치 2컬럼뿐이라 memo가 새지 않는다(user_allocation_totals 논증). 문서 RPC 4종이 definer인 이유는 document_versions·document_access_logs에 쓰기 정책이 없어 definer가 유일한 쓰기 경로라서다.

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

**set_updated_at 부착 17개** = updated_at 컬럼 보유 테이블 17개와 정확히 1:1이다 — ai_summaries · app_settings · categories · daily_work_schedules · **documents** · leaves · mail_settings · notification_settings · notifications · profiles · **project_checklist_items** · **project_milestones** · **projects** · tasks · teams · work_log_entries · work_logs. **미보유 13개**(부착 없음): ai_usage_logs · **document_access_logs** · **document_versions** · holidays · mail_logs · **project_members** · task_activities · task_attachments · task_comments · task_issues · **task_links** · team_access_logs · team_members. 17 + 13 = 30으로 전 테이블을 남김없이 분류한다.

### Storage 버킷

정본은 **2종**이다 — task-files · **project-docs**. storage.objects 정책은 **6개**이며 db_migration/1000_storage_buckets_and_realtime.sql(task-files 3)·1010_project_docs_bucket.sql(project-docs 3)이 만들었다.

| 버킷 | 공개 | 상한 | 경로 규약 | 읽기 | 쓰기·삭제 |
|------|:----:|------|-----------|------|-----------|
| **task-files** | 비공개 | 10MB · mime 15종 | {task_id}/{uuid}_{file_name} | 첫 세그먼트 태스크가 invoker RLS로 보이는 사용자. 다운로드는 수명 60초 서명 URL | 업로드는 private.is_my_member(태스크 담당자)가 참인 사용자, 삭제는 객체 owner 또는 같은 조건. **UPDATE 정책이 없다** — 교체는 삭제 후 재업로드다 |
| **project-docs** | 비공개 | 50MB · mime 18종(HWP 3종 포함) | {project_id}/{document_id}/{uuid}_{file_name} | 첫 세그먼트 프로젝트의 가시성 축(참여자·admin·팀장 열람). 다운로드는 수명 60초 서명 URL — 발급 전 log_document_access가 감사 행을 먼저 남긴다 | 업로드는 private.can_author_project(VIEWER 제외 참여자), 삭제는 admin 전용. **UPDATE 정책이 없다** — 버전은 append-only라 교체 개념 자체가 없다([16_documents.md](./16_documents.md)) |

- **avatars 버킷·정책 4종과 reference 프로젝트 시절의 잔재 버킷 task-attachments는 0640에서 함께 제거됐다** — avatars는 프로필 사진 업로드가 구현된 적이 없어 객체 0개였고, task-attachments는 2026-07-22 reference 프로젝트 시절에 만들어져 객체 2건이 남아 있었으나 어느 마이그레이션도 소유하지 않고 **정책이 0개**라 authenticated로는 접근 경로가 없었다. 현행 첨부 경로는 task-files뿐이다.
- 버킷의 file_size_limit·allowed_mime_types는 버킷 설정이라 SQL로 강제되지 않는다. 메타 원장 task_attachments가 CHECK로 같은 10MB 상한을 DB에서도 강제한다([04_tasks.md](./04_tasks.md)).

### realtime

supabase_realtime publication 등재는 **3종**이다 — public.tasks(1000_storage_buckets_and_realtime.sql) · public.notifications(0600_notifications.sql의 조건부 DO 블록) · **public.task_links**(0680_task_links.sql). 간트 화면이 다른 세션의 링크 변경을 즉시 반영하기 위해 세 번째가 더해졌다.

---

## 전역 ERD

전체 개체·관계 다이어그램(**30테이블 + auth.users**)·표기 규약·관계 요약의 정본은 [erd.md](./erd.md)다. 소유권 척추는 auth.users이며 그 아래로 프로필·설정·업무 기록·태스크·AI·메일·휴가·일별 근무시간·알림이 매달린다. 그 위에 팀 축(teams · team_members)과 실행 축(projects · project_members)이 얹히고, 실행 축 위에 산출물 축(documents · document_versions · document_access_logs · project_milestones · project_checklist_items)이 쌓인다. **categories · holidays · app_settings** 셋만 소유자 FK 없이 전역 자원으로 독립한다. 부분 다이어그램은 [15_projects.md](./15_projects.md)·[16_documents.md](./16_documents.md)가 담는다.

---

## 폴더 목차

| 파일 | 도메인 | 테이블 수 | 컬럼 |
|------|--------|:---------:|:----:|
| [erd.md](./erd.md) | **전역 ERD** — 조감도·표기 규약·관계 요약 | — | — |
| [01_profiles_settings.md](./01_profiles_settings.md) | 프로필·알림 설정·메일 수신 설정 | 3 (profiles · notification_settings · mail_settings) | 24 |
| [02_categories.md](./02_categories.md) | 업무 카테고리(전사 공용) | 1 (categories) | 8 |
| [03_work_logs.md](./03_work_logs.md) | 업무 기록(핵심) | 2 (work_logs · work_log_entries) | 16 |
| [04_tasks.md](./04_tasks.md) | 태스크·이슈·이력·협업·선후행 링크 | 6 (tasks · task_issues · task_activities · task_comments · task_attachments · task_links) | 54 |
| [05_ai.md](./05_ai.md) | AI 요약·사용 이력 | 2 (ai_summaries · ai_usage_logs) | 15 |
| [06_mail.md](./06_mail.md) | 메일 발송 이력 | 1 (mail_logs) | 8 |
| [11_calendar.md](./11_calendar.md) | 공휴일·휴가 | 2 (holidays · leaves) | 11 |
| [12_teams.md](./12_teams.md) | 팀·역할(RBAC)·열람 감사 | 3 (teams · team_members · team_access_logs) | 14 |
| [13_notifications.md](./13_notifications.md) | 인앱 알림 수신함 | 1 (notifications) | 14 |
| [14_work_schedules_policy.md](./14_work_schedules_policy.md) | 자율출근제·회사 정책 | 2 (daily_work_schedules · app_settings) | 15 |
| [15_projects.md](./15_projects.md) | 프로젝트·투입 인력(실행 축) | 2 (projects · project_members) | 19 |
| [16_documents.md](./16_documents.md) | 산출물 문서·버전·감사·마일스톤·체크리스트 | 5 (documents · document_versions · document_access_logs · project_milestones · project_checklist_items) | 51 |
| [07_constraints_integrity.md](./07_constraints_integrity.md) | enum·CHECK·UNIQUE·인덱스·FK ON DELETE·복합 FK | — | — |
| [08_rls_policies.md](./08_rls_policies.md) | RLS 정책 전수(public 84 + storage 6) | — | — |
| [09_functions_triggers.md](./09_functions_triggers.md) | 함수 71종·효율 v6 3축 코어·definer 47·트리거 48 | — | — |
| [10_migrations_seed.md](./10_migrations_seed.md) | 마이그레이션 파일 ↔ 적용 버전·시드·GUC | — | — |

테이블 수 합계는 3 + 1 + 2 + 6 + 2 + 1 + 2 + 3 + 1 + 2 + 2 + 5 = **30**, 컬럼 합계는 24 + 8 + **16** + **56** + 15 + 8 + 11 + 14 + 14 + 15 + 19 + **51** = **251**이다(04_tasks.md는 tasks.project_id·milestone_id 신설로 54 → 56, 03_work_logs.md는 work_log_entries.project_id 신설로 15 → 16, 16_documents.md는 project_checklist_items 신설로 42 → 51이다). auth.users는 Supabase Auth가 관리하므로 컬럼 명세를 두지 않고 소유권 앵커로만 참조한다. 도메인 파일 번호가 06 다음 11로 이어지는 이유는 횡단 문서 07~10으로 들어오는 타 폴더 링크를 보존하기 위해서다 — 읽는 순서는 본 목차(01~06 → 11~16 → 07~10)를 따른다.

**task_links는 04_tasks.md가 담되 테이블 번호는 23번을 받는다** — 신설 테이블이 기존 22개의 번호를 밀지 않도록 맨 뒤에 붙였다. **projects·project_members도 같은 규약으로 24·25번**(도메인 파일 15_projects.md), **documents·document_versions·document_access_logs·project_milestones는 26~29번 · project_checklist_items는 30번**(도메인 파일 16_documents.md)이다.

---

## 고정 기준 (본 폴더가 정본인 값)

| 항목 | 기준 | 정본 |
|------|------|------|
| 테이블 | **30개** + Supabase 관리 auth.users | 본 문서의 이름 집합 |
| 컬럼 | **251개** | 도메인 파일 01~06·11~16의 컬럼 명세 표 합산 |
| enum | **16종 · 라벨 69** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| CHECK 제약 | **45개** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| PK · UNIQUE | **PK 30 · UNIQUE 13** | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| 인덱스 | **77개** — 제약 부수 43(PK 30 + UQ 13) + 독립 34 | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| FK | **57개** — CASCADE 32 · SET NULL 21 · RESTRICT 3 · NO ACTION 1 | [07_constraints_integrity.md](./07_constraints_integrity.md) |
| RLS 정책 | **public 88**(SELECT 30 · INSERT 22 · UPDATE 21 · DELETE 15) + **storage.objects 6** | [08_rls_policies.md](./08_rls_policies.md) |
| 함수 | **71종** — public 55(트리거 26 + 호출형 29) + private 16 | [09_functions_triggers.md](./09_functions_triggers.md) |
| security definer | **47종** — private 15 + public 호출형 15 + public 트리거 17 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 트리거 | **48개** — set_updated_at 17 · 가드 14 · 자동화 2 · 이력 4 · 알림 11 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 마이그레이션 | **파일 71 · 적용 70버전**(2026-08-02 Phase 3-W2 적용 직후 실측) | [10_migrations_seed.md](./10_migrations_seed.md) |
| Storage 버킷 | 정본 **2종**(task-files 10MB·15종 · project-docs 50MB·18종 — 둘 다 비공개) | 본 문서 |
| realtime | **3종** — tasks · notifications · task_links | 본 문서 |
| 효율 가중치 | **3축 v6** — 납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25 = 100 | [09_functions_triggers.md](./09_functions_triggers.md) |
| 효율 코어 반환 | **11컬럼** — day · score · grade · log_rate · due_rate · difficulty_rate · logged_slots · skipped_slots · total_slots · occupied_minutes · concurrency | [09_functions_triggers.md](./09_functions_triggers.md) |
| 등급 컷오프 | A ≥ 85 · B ≥ 70 · C ≥ 55 · 미만 D (app_settings 저장값) | [14_work_schedules_policy.md](./14_work_schedules_policy.md) |
| 컬럼 가드 잠금 | **11컬럼** — difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id · project_id · **milestone_id** | [04_tasks.md](./04_tasks.md) |
| 프로젝트 축 | 테이블 2(projects · project_members) · private 헬퍼 6 · RLS 8 · RPC 4 · 가드 신설 2 · 개정 2 | [15_projects.md](./15_projects.md) |
| 산출물 축 | 테이블 5(documents · document_versions · document_access_logs · project_milestones · project_checklist_items) · private 헬퍼 1(can_author_project) · RLS 14 + storage 3 · RPC 5 · 가드 신설 3(documents_column_guard · tasks_milestone_guard · checklist_document_guard) · 개정 1(tasks_column_guard 11컬럼) | [16_documents.md](./16_documents.md) |
| 슬롯 항목 상한 | **두지 않는다**. app_settings.max_entries_per_slot 컬럼은 0640에서 제거됐다 | [03_work_logs.md](./03_work_logs.md) |
| 시간 축 | **2축** — 투입 분 · 점유 분. 배분 투입 분은 0630에서 폐지됐다 | [03_work_logs.md](./03_work_logs.md) |
| 운영 상한 | AI 20/일 · 메일 개인 5/일 · 메일 전역 500/일 — **GUC 영구 설정이 0건이라 함수 폴백값이 실효값** | [10_migrations_seed.md](./10_migrations_seed.md) |

기능·화면·에러 코드 같은 폴더 밖 수치의 정본은 [../README.md](../README.md)다.

---

## 관련 문서

- 전역 ERD·관계 요약 → [erd.md](./erd.md)
- 제약·enum·인덱스·FK 정책 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·효율 코어·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 프로젝트·투입 인력(실행 축) → [15_projects.md](./15_projects.md)
- 산출물 문서·버전·마일스톤 → [16_documents.md](./16_documents.md)
- 마이그레이션·시드·GUC → [10_migrations_seed.md](./10_migrations_seed.md)
- 조회 쿼리·RPC 호출 표면 → [../06_api/README.md](../06_api/README.md)
- RLS 소유 격리·팀 RBAC 위협 서술 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md) · [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
