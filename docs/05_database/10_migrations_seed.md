# 10_migrations_seed — 마이그레이션·시드

> **대상**: DayLog — 마이그레이션 파일 71개 ↔ 적용 70버전 매핑 · 번호 규약 · 시드 · GUC 실효값
> **작성일**: 2026-07-29
> **개정일**: 2026-12-26 — 번호별 파일 통합과 운영 종료에 따라 이 문서를 통합 전 기록으로 전환 · 적용 후 검수 기준을 setup.sql 실측값으로 갱신
> **개정일**: 2026-08-02(3차) — Phase 3-W2: **0790_project_checklist** 추가로 파일 **71** · 적용 **70**
> **개정일**: 2026-08-02(2차) — Phase 3-W1: **0780_worklog_project_snapshot** 추가로 파일 **70** · 적용 **69**
> **개정일**: 2026-08-02 — 파일 51 → **69** · 적용 58 → **68**(프로젝트 축 0700~0731 5본 · 산출물 축 0740~0770 4본 · 1010 버킷 · **뒤늦은 채번 8본** — 파일 없이 적용됐던 2건의 본문 복원 0690·0691, 완전 초기화 재구축 시드 0930~0970, 리셋 유틸 0999) · 어긋남 절에 뒤늦은 채번 절 추가
> **개정일**: 2026-08-01 — 파일 47 → 51 · 적용 53 → 58로 대조표 전면 갱신(0650 · 0660 · 0670 · 0680 추가, 번호가 벗겨져 등록된 4건과 파일 없는 7건을 분리 표기)
> **원천**: db_migration/ 71파일(ls 계수) · 라이브 supabase_migrations.schema_migrations 전수 조회(2026-08-02 · version 오름차순 70행 · name ↔ 파일명 comm 대조) · pg_db_role_setting · get_advisors · 라이브 시드 행 실측

> **⚠ 통합 전 기록이다.** 2026-12-26에 번호별 파일을 db_migration/setup.sql 하나로 합쳤고 운영 DB도 닫혔다. 새 환경은 setup.sql만 실행하면 되며 아래 순서를 따를 필요가 없다. 이 문서는 다른 문서와 코드 주석이 인용하는 번호(0630 등)가 무엇인지 찾는 용도로 남긴다. 원본 파일은 git 커밋 38f5eba에 있다.

스키마의 원천은 리포지토리의 db_migration/ 디렉터리였고, 실제 적용 이력은 supabase_migrations.schema_migrations에 남았다. **둘이 완전히 일치하지는 않는다** — 파일은 **71개**, 적용 버전은 **70개**이며, 그 차이가 어디서 나는지를 이 문서가 고정한다.

**적용 순서는 파일명 번호 순서와 다르다.** 보정 파일이 같은 번호를 달고 뒤에 붙기 때문에 파일명 사전순 정렬로는 적용 순서를 재현할 수 없다.

---

## 개요

| 축 | 값 |
|----|----|
| 리포지토리 파일 | **71개** (db_migration/NNNN_{name}.sql) |
| 라이브 적용 버전 | **69개** (schema_migrations.version 오름차순) |
| 파일과 이름이 그대로 대응하는 적용 | **58개** |
| **파일명 앞 번호가 벗겨진 채 등록된 적용** | **4개** — 파일은 있으나 등록된 name에 NNNN_ 접두가 없다(0630 · 0631 · 0650 · 0660 대응) |
| **등록 name 그대로의 파일이 없는 적용** | **7개** — 그중 2건(0530_ai_daily_limit_20 · 0910_seed_org_gotrue_token_columns_fix)은 2026-08-02에 본문을 **0690 · 0691로 뒤늦게 채번해 복원**했다(등록명과 파일명이 다를 뿐 본문은 리포지토리에 있다). 나머지 5건은 statements에만 남아 있다 |
| **적용 이력에 없는 파일(뒤늦은 채번)** | **8개** — 복원 2(0690 · 0691) + 완전 초기화 재구축 시드 5(0930~0970 — 마이그레이션 트랙 밖에서 직접 실행) + 리셋 유틸 1(0999 — 자동 실행 대상 아님) |
| 적용됐으나 산출물이 이후 제거된 파일 | **2개** — 0100_timesheets · 0550_timesheet_snapshot_ext |
| 라이브 실측 복원 파일 | **3개** — 1000_storage_buckets_and_realtime · 0690 · 0691 |
| 같은 번호를 공유하는 파일 쌍 | **5쌍** (원본 + _fix) |

계수: 59(이름 일치) + 4(번호 벗겨짐) + 7(name 그대로의 파일 없음) = **70** ✓ · 파일 기준으로는 59 + 4 + 8(뒤늦은 채번) = **71** ✓ (2026-08-02 comm 대조 + 0780 + 0790).

> 적용 버전 수의 정본은 supabase_migrations.schema_migrations의 행수 **69**이다. 2026-08-02 완전 초기화는 **데이터만** 지웠고(0999 성격의 리셋) 스키마·적용 이력은 보존됐다 — first version이 여전히 20260726071451인 것이 그 증거다.

---

## 번호 구간 규약

| 구간 | 용도 |
|------|------|
| 0001~0002 | 기반 — 확장 자리표시자 · enum(현재 11종) |
| 0010~0100 | 테이블 DDL(의존 순) |
| 0110 | 인덱스 |
| 0200~0210 | RLS 헬퍼 · 정책 |
| 0300~0310 | 트리거 함수 · 트리거 부착 |
| 0400~0432 | 효율 산식 v4·v5 · 보조 집계 · 팀 집계 |
| 0500~0620 | 앱 RPC · 알림 · 정리 |
| 0630~0680 | 효율 v6 전환 · 미사용 객체 정리 · 권한 강화 · 승격 계보 · 간트 링크 |
| 0690~0691 | **뒤늦은 채번 복원** — 파일 없이 적용됐던 2건의 본문을 파일로 고정(라이브 재실행 불요) |
| 0700~0731 | **프로젝트 축(D-30 Phase 1)** — projects · RLS 헬퍼 · tasks 2축 귀속 · RPC · 과투입 집계 |
| 0740~0770 | **산출물 축(D-31 Phase 2)** — documents 3테이블 · RLS · RPC 5종 · 마일스톤 |
| 0780 | **공수 축(D6 Phase 3-W1)** — 프로젝트 스냅샷 · 가동률 집계 |
| 0790 | **산출물 체크리스트(Phase 3-W2)** — 항목 기반 · 문서 연결 = 체크 · 교차 프로젝트 가드 |
| 0900~0970 | 시드(전역 · 조직 · 검증 계정 · 재구축 세트 0930~0970) |
| 0999 | **전체 초기화 유틸 — 파괴적 · 자동 실행 대상 아님**(적용 이력에 등재하지 않는다) |
| 1000~1010 | Storage 버킷(task-files · project-docs) · realtime 등재 |

- **보정은 같은 번호에 _fix 접미를 붙여 새 파일로 만든다.** 원본 파일을 고치지 않는 이유는 이미 적용된 마이그레이션의 본문을 바꾸면 적용 이력과 파일이 어긋나기 때문이다.
- **0001_extensions.sql은 아무 확장도 설치하지 않는다** — 자리표시자다. gen_random_uuid·date_bin을 PostgreSQL 17 코어가 제공하므로 uuid-ossp·pgcrypto가 필요 없다. 라이브 확장 5종은 전부 Supabase 기본 제공분이다.

---

## 파일 71 ↔ 적용 70 매핑

적용 순서(schema_migrations.version 오름차순)대로다. "파일" 열의 ✔는 리포지토리에 대응 파일이 있음을, ✘는 없음을, **△**는 파일은 있으나 **등록된 name에 번호 접두가 벗겨져 있음**을 뜻한다.

| 순 | name(등록된 값) | 파일 | 한 줄 요약 |
|:--:|------|:----:|-----------|
| 1 | 0001_extensions | ✔ | 확장 설치 자리표시자(본문이 비어 있다) |
| 2 | 0002_enums | ✔ | 당시 enum 10종 생성(DO 블록 멱등). 11번째 task_link_type은 0680이 더한다 |
| 3 | 0010_profiles_settings | ✔ | profiles · notification_settings · mail_settings |
| 4 | 0020_teams | ✔ | teams · team_members · team_access_logs + 역순 인덱스 |
| 5 | 0030_categories | ✔ | categories(전사 공용, user_id 없음) |
| 6 | 0040_tasks | ✔ | tasks · task_issues · task_activities |
| 7 | 0045_task_collab | ✔ | task_comments · task_attachments(복합 FK 포함) |
| 8 | 0050_work_logs | ✔ | work_logs · work_log_entries(30분 격자 CHECK) |
| 9 | 0060_ai | ✔ | ai_summaries · ai_usage_logs |
| 10 | 0070_mail | ✔ | mail_logs |
| 11 | 0080_calendar | ✔ | holidays · leaves |
| 12 | 0090_work_schedules_policy | ✔ | daily_work_schedules · app_settings |
| 13 | 0100_timesheets | ✔ **죽은 파일** | timesheets 생성 — 0610이 전면 제거했다 |
| 14 | 0110_indexes | ✔ | 조회·FK 인덱스 |
| 15 | 0200_rls_helpers | ✔ | private 스키마 + 헬퍼 5종(definer) + grant/revoke |
| 16 | 0210_rls_policies | ✔ | 당시 22테이블 RLS ENABLE + 정책 생성 |
| 17 | 0300_trigger_functions | ✔ | 트리거 함수 정의 |
| 18 | 0310_triggers | ✔ | 트리거 부착 |
| 19 | 0400_efficiency | ✔ | calc_efficiency_core(v4) + calc_efficiency 래퍼 |
| 20 | 0410_stats_functions | ✔ | 당시 보조 집계 5종(이후 0640이 미사용 3종 제거) |
| 21 | 0420_team_aggregates | ✔ | 당시 팀 집계 definer 4종 + 감사 INSERT 계약(이후 0640이 my_access_history 제거) |
| 22 | 0500_rpc_onboarding_worklog | ✔ | complete_onboarding · upsert_work_log · copy_previous_slot |
| 23 | 0510_rpc_tasks | ✔ | move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task |
| 24 | 0520_rpc_calendar_schedule | ✔ | set_leave · delete_leave · set_daily_schedule |
| 25 | 0530_rpc_ops | ✔ | claim_ai_usage · claim_mail_send · create_timesheet(이후 제거됨) |
| 26 | 0400_efficiency_wrapper_definer_fix | **✘** | calc_efficiency를 invoker → **definer**로 교체(코어 EXECUTE 회수로 42501 발생) |
| 27 | 0300_task_activity_log_promotion_fix | **✘** | task_activity_log가 promoted_task_id 전이로 PROMOTED_FROM_ISSUE를 남기도록 교체 |
| 28 | 0530_mail_limits_reference_values | **✘** | claim_mail_send 폴백을 3 → **5**, 100 → **500**으로 교체 |
| 29 | 0300_no_personal_tasks_guard_fix | ✔ | 개인 태스크 폐지(트리거 계층) — tasks_column_guard 교체 · team_members_delete_guard 신설 |
| 30 | 0310_team_members_delete_guard_fix | ✔ | 제명 가드 부착 교체(AFTER DELETE → BEFORE DELETE) |
| 31 | 0040_tasks_team_required_fix | ✔ | tasks.team_id NOT NULL 승격(스키마 계층) |
| 32 | 0210_tasks_insert_team_required_fix | ✔ | tasks_insert 정책 교체(팀 필수·리더/admin 조건) |
| 33 | 0530_ai_daily_limit_20 | **✘** | claim_ai_usage 폴백 10 → **20**으로 교체 |
| 34 | 0900_seed_global | ✔ | app_settings 1행 · 카테고리 5종 · 창립기념일 2행 |
| 35 | 1000_storage_buckets_and_realtime | ✔ **복원본** | 버킷 2종 · storage 정책 7개 · realtime에 tasks 등재 |
| 36 | 0910_seed_org | ✔ | 최초 팀 1행 + 지정 이메일을 LEADER·is_admin으로 승격 |
| 37 | 0910_seed_org_gotrue_token_columns_fix | **✘** | auth.users 토큰 8컬럼 NULL → 빈 문자열 보정 |
| 38 | 0430_efficiency_skipped_slots_fix | ✔ | 코어 반환에 skipped_slots 추가(13 → 14컬럼, 산식 불변) |
| 39 | 0431_member_summary_skipped_axis_fix | ✔ | member_summary가 skipped를 자체 계산하지 않고 코어 값을 싣도록 교체 |
| 40 | 0500_complete_onboarding_disclosure_guard_fix | ✔ | p_disclosure_ack 인자 추가 · onb.disclosure_required 판정을 RPC 안으로 |
| 41 | 0920_seed_test_accounts | **✘** | 검증 계정 2종 auth.users 직접 삽입 + identities |
| 42 | 0540_handover_rpc | ✔ | handover_user 신설 + task_issues_guard 최소 개정(user_id 이관 허용) |
| 43 | 0550_timesheet_snapshot_ext | ✔ **죽은 파일** | create_timesheet 스냅샷 확장 — 0610이 함수 자체를 제거했다 |
| 44 | 0560_handover_team_check | ✔ | 인수자 팀 소속 검증 추가(team.handover_target_not_member) |
| 45 | 0432_efficiency_v5_weighted_allocation | ✔ | **효율 v4 → v5**(생산성 가중치 비례 배분) · stats_task_minutes에 allocated_minutes 추가 · 슬롯 항목 상한 폐지 |
| 46 | 0600_notifications | ✔ | notifications 테이블 · RLS 3 · 컬럼 가드 · push_notification · 발화 트리거 · RPC 2종 개정 · realtime 등재 |
| 47 | 0601_notifications_grant_hardening | ✔ | 알림 트리거 함수 9 + 컬럼 가드 EXECUTE 회수 · complete_onboarding anon 회수 |
| 48 | 0602_complete_onboarding_public_revoke | ✔ | complete_onboarding의 **PUBLIC 기본 grant** 회수(0601의 anon 회수만으로는 남았다) |
| 49 | 0610_remove_timesheets | ✔ | **타임시트 전면 제거** — 트리거 2 · 함수 3 · 정책 3 · 테이블 1 · TIMESHEET_CONFIRMED 알림 삭제 |
| 50 | 0620_team_overview_period_args | ✔ | team_overview에 선택적 기간 인자 추가(시그니처 교체) |
| 51 | efficiency_v6_three_axes | **△** 0630_efficiency_v6_three_axes.sql | **효율 v5 → v6**(3축·배점 45/30/25 — due_rate 45 · log_rate 30 · difficulty_rate 25) · 마감을 date(due_date) → timestamptz(due_at)로 전환 · 폐기 축의 입력이던 categories.productivity_weight · tasks.estimated_minutes 컬럼도 DROP · 함수 10종 교체 · 이력 트리거 재부착 · PostgREST 스키마 리로드 |
| 52 | due_at_legacy_realign | **△** 0631_due_at_legacy_realign.sql | 0630 백필 due_at을 익일 00:00 → 당일 18:00으로 재정렬(표시 밀림 수정, 일회성 데이터 보정) |
| 53 | 0640_drop_unused_objects | ✔ | 미사용 RPC 6종 · 컬럼 5종(snooze_minutes · max_entries_per_slot · teams.description · ai_summaries.generated_at · profiles.avatar_url) 삭제 · team_overview 재생성(avatar_url 반환 제거) · avatars·task-attachments 버킷 삭제 |
| 54 | member_status_only_guard | **△** 0650_member_status_only_guard.sql | tasks_column_guard의 리더 전용 컬럼을 **5 → 9**로 확장(priority · title · description · parent_id 추가). MEMBER에게 남는 편집 권한은 status 하나 |
| 55 | task_promotion_chain | **△** 0660_task_promotion_chain.sql | 승격 계보 조회 함수 신설(security **invoker** · 재귀 상한 32단) |
| 56 | task_promotion_chain_rename_spawned_issue | **✘** | task_promotion_chain 반환 컬럼명을 spawned_issue_* 로 변경 |
| 57 | 0670_member_summary_daily_score | ✔ | member_summary.by_day에 score · grade · due_rate · difficulty_rate 4키 추가(계산 로직 불변 · 이미 코어가 낸 값의 노출) |
| 58 | 0680_task_links | ✔ | **task_links 신설** — enum task_link_type · 테이블 6컬럼 · UQ(source,target) · CHECK no_self · 인덱스 2 · RLS 정책 4 · 가드 트리거 task_links_guard(definer) · realtime 등재 |
| 59 | 0700_projects | ✔ | **projects · project_members 신설**(D-30) — enum 2종 · CHECK 7 · 인덱스 6 |
| 60 | 0710_project_rls | ✔ | private 프로젝트 헬퍼 6종 · 두 테이블 정책 8 |
| 61 | 0720_tasks_project_axis | ✔ | tasks.project_id · tasks RLS 4정책 재정의 · 컬럼 가드 잠금 9 → 10 · **링크 경계 팀 → 프로젝트 교체**(board.link_cross_team 폐지) · tasks_project_link_guard 신설 |
| 62 | 0730_rpc_projects | ✔ | create_project(연도별 원자 채번) · assign/remove_project_member(definer + 알림) · handover_user에 프로젝트 이관·PM 승계 추가 |
| 63 | 0731_user_allocation_totals | ✔ | 교차 프로젝트 투입률 합계 definer 집계(수치만 반환) |
| 64 | 0740_documents | ✔ | **documents · document_versions · document_access_logs 신설**(D-31) — enum 2종 · documents_column_guard(GUC 신호) · 순환 FK |
| 65 | 0750_document_rls | ✔ | private.can_author_project(VIEWER 제외 참여) · 정책 6(documents 4 · versions/access_logs SELECT만) |
| 66 | 0760_rpc_documents | ✔ | 문서 RPC 5종 — register_document(invoker 채번) · add_document_version(버전 채번 + 즉시 정본) · request/review(전이 + 알림) · log_document_access(감사 유일 경로) |
| 67 | 0770_milestones | ✔ | **project_milestones 신설** · tasks.milestone_id · 컬럼 가드 잠금 10 → **11** · tasks_milestone_guard(definer) |
| 68 | 1010_project_docs_bucket | ✔ | **project-docs 버킷**(50MB · MIME 18종 · HWP 포함) + storage 정책 3(UPDATE 없음 — append-only) |
| 69 | 0780_worklog_project_snapshot | ✔ | **공수 프로젝트 스냅샷**(D6) — work_log_entries.project_id(SET NULL·부분 인덱스·백필 52행) · upsert_work_log 개정(태스크 항목 서버 강제 상속·직접 지정은 my_project_ids 검증) · **project_workload** 집계(definer·수치만) |
| 70 | 0790_project_checklist | ✔ | **project_checklist_items 신설**(Phase 3-W2 — 30번째 테이블) — 항목 기반 체크리스트(문서 연결이 곧 체크·완료는 조회 파생) · RLS 4정책(마일스톤과 동일 축) · checklist_document_guard(definer · project.checklist_mismatch) |

---

## 어긋남 5종 (재생 시 주의)

### 1. 파일명 번호가 벗겨진 채 등록된 4건

| 적용 version | 등록된 name | 대응 파일 |
|---|---|---|
| 20260729122315 | efficiency_v6_three_axes | 0630_efficiency_v6_three_axes.sql |
| 20260729124404 | due_at_legacy_realign | 0631_due_at_legacy_realign.sql |
| 20260730125215 | member_status_only_guard | 0650_member_status_only_guard.sql |
| 20260730132527 | task_promotion_chain | 0660_task_promotion_chain.sql |

파일을 만든 뒤 CLI로 별도 등록한 흔적이다. **본문은 리포지토리에 온전히 있으므로 재생에는 영향이 없고**, 이름만으로 파일을 찾을 때 헷갈릴 뿐이다. 대조는 version이 아니라 본문으로 한다.

### 2. 등록 name 그대로의 파일이 없는 7건 (그중 2건은 0690·0691로 본문 복원됨)

| version | name | 성격 |
|---|---|---|
| 20260726074652 | 0400_efficiency_wrapper_definer_fix | 핫픽스 |
| 20260726074724 | 0300_task_activity_log_promotion_fix | 핫픽스 |
| 20260726074739 | 0530_mail_limits_reference_values | 값 조정 |
| 20260726082043 | 0530_ai_daily_limit_20 | 값 조정 |
| 20260726083458 | 0910_seed_org_gotrue_token_columns_fix | 시드 핫픽스(GoTrue 토큰 컬럼) |
| 20260726094423 | 0920_seed_test_accounts | 테스트 계정 시드 |
| 20260730132650 | task_promotion_chain_rename_spawned_issue | 반환 컬럼명 변경 |

**2026-08-02에 이 갭의 일부를 뒤늦은 채번으로 메웠다.** 0530_ai_daily_limit_20의 본문은 **0690_ai_daily_limit_20.sql**로, 0910_seed_org_gotrue_token_columns_fix의 본문은 **0691_gotrue_token_columns_fix.sql**로 복원했고(두 파일 헤더가 "라이브에는 이미 적용됨 · 신규 환경에서만 실행"을 명시한다), 0920_seed_test_accounts는 완전 초기화 재구축 시드 **0930_seed_accounts.sql**(+0940~0970)이 대체한다. 나머지 3건(0400_efficiency_wrapper_definer_fix · 0300_task_activity_log_promotion_fix · task_promotion_chain_rename_spawned_issue)과 0530_mail_limits_reference_values의 본문은 여전히 schema_migrations.statements에만 있다. 신규 환경 재생 시 실질 영향은 다음과 같다(복원된 항목은 해소 표기).

| 누락되는 효과 | 결과 |
|--------------|------|
| calc_efficiency의 definer 승격 | 본인 효율 조회가 42501로 실패한다 |
| task_activity_log의 승격 이력 처리 | PROMOTED_FROM_ISSUE 이력이 남지 않는다 |
| 메일 상한 5/500 | **파일이 이미 5/500으로 갱신돼 있어 재생해도 같은 값이 나온다**(이 한 건만 파일에 반영됨) |
| AI 상한 20 | ~~파일 폴백이 10이라 재생 시 상한이 10이 된다~~ → **0690이 해소**(2026-08-02) |
| GoTrue 토큰 컬럼 보정 | ~~시드 계정 로그인이 500으로 실패한다~~ → **0691이 해소**(2026-08-02) |
| 검증 계정 2종 | ~~검증 계정이 생기지 않는다~~ → **0930_seed_accounts가 대체**(2026-08-02 · 4계정) |
| task_promotion_chain 반환 컬럼명 | 반환 컬럼이 0660 원본 이름으로 남아 앱의 spawned_issue_* 참조가 깨진다 |

### 3. 함수 본문 드리프트 1건

**claim_ai_usage 1건만 라이브와 파일이 다르다** — 파일(0530_rpc_ops.sql)은 GUC app.ai_daily_limit을 읽고 없으면 **10**으로 폴백하는데, 파일 없이 적용된 0530_ai_daily_limit_20이 라이브를 20으로 덮었고 그 결과가 파일에 반영되지 않았다.

### 4. 죽은 파일 2건

0100_timesheets.sql · 0550_timesheet_snapshot_ext.sql은 적용됐으나 그 산출물을 0610이 전부 되돌렸다. 라이브에 timesheets 테이블 · create_timesheet · notify_timesheet · timesheets_supersede_guard가 **하나도 없다**. 두 파일은 이력 보존용으로만 남아 있으며, 리포지토리를 재생하면 timesheets가 생겼다가 다시 사라진다.

**타임시트 확정 기능은 현행이 아니다.** /timesheet 화면은 관리자 전용 온디맨드 조회 화면으로만 존치한다.

### 5. 복원본 1건

1000_storage_buckets_and_realtime.sql은 원본 파일이 리포지토리에 남지 않아 **2026-07-28에 라이브를 조회해 재구성한 파일**이다(파일 헤더가 이를 명시한다). 원본 주석·서술은 복원 대상이 아니다.

### 동명이번 _fix 관행

같은 4자리 번호를 갖는 파일 쌍이 5쌍이다 — 0040 · 0210 · 0300 · 0310 · 0500. 여기에 파일이 없는 0910_seed_org_gotrue_token_columns_fix까지 더하면 6쌍이 같은 번호를 공유한다.

**파일명 사전순으로는 적용 순서를 재현할 수 없다.** 예를 들어 0040_tasks_team_required_fix.sql은 사전순으로 0040_tasks.sql보다 앞서지만 실제 적용은 6번째 → 31번째로 25단계 뒤다. **적용 순서의 정본은 schema_migrations.version이다.**

**0640도 같은 함정을 갖는다**: 0900_seed_global.sql이 app_settings.max_entries_per_slot을 INSERT 컬럼에 포함하므로, 사전순으로 재생하면 0640(53번째 적용)이 0900(34번째 적용)보다 먼저 실행돼 시드가 깨진다 — categories.productivity_weight를 DROP한 0630과 같은 전례다. 0640 헤더가 이 사실을 명시한다.

### 파일 헤더 주석의 수치는 현행이 아니다

여러 파일의 헤더가 작성 당시 수치를 적어 두었고 그 값이 지금과 다르다. **문서로 옮길 때 헤더 주석을 근거로 삼지 않는다.**

| 파일 헤더 주장 | 현행 실측(2026-08-01) |
|---------------|-----------|
| 0210 — 정책 62(S22 · I17 · U15 · D8) | **66**(S23 · I17 · U16 · D10) — timesheets 제거·notifications·task_links 추가로 재구성됐다 |
| 0300 — 트리거 함수 12종 | **21종** |
| 0310 — 트리거 26개 · set_updated_at 12개 | **39개** · **13개** |
| 0400_..._fix — definer 16 → 17종 | 현재 **29종**(0640이 my_access_history 삭제로 29 → 28, 0680이 task_links_guard 추가로 28 → 29) |
| 0400 — 효율 산식 v4 | 현재 **v6 3축** |
| 0432 — 효율 v5 배분 축 | **폐기**(0630) — productivity_weight·estimated_minutes와 함께 사라졌다 |
| 1000 — storage 정책 6개 · realtime 1건 | 현재 **3개**(0640이 avatars 4종 삭제로 7 → 3) · **3건**(tasks · notifications · task_links) |
| 0110 — 인덱스 16개 | 독립 인덱스 **23개**(총 55) |
| 0530 — app.ai_daily_limit 기본 10 | 라이브 폴백 **20** |
| 0650 — 리더 전용 컬럼 5 → 9 | **9**로 일치(이 헤더는 현행이다) |

---

## 시드

### 전역 시드 (0900_seed_global)

| 대상 | 내용 |
|------|------|
| app_settings | 단일 행 1개 — 출근 창 08:30~10:30 · 기준 근무 450분 · 휴게 60분 · 등급 컷오프 85/70/55 |
| categories | **5종** — 일반 업무(#4F8EF7) · 회의(#F2994A) · 학습(#27AE60) · 기념일(#9B51E0) · 기타(#9B9B9B). created_by 전부 NULL |
| holidays | 창립기념일 2행(당해·익년 04-10, source COMPANY) |

**카테고리 시드가 전역 1회인 것이 전사 공용 전환의 결과다** — 사용자별 기본 세트 생성이 없고 온보딩이 카테고리를 만들지 않는다.

**0900의 INSERT 컬럼 목록이 이후 DROP된 컬럼을 포함한다** — app_settings.max_entries_per_slot(0640 DROP) · categories.productivity_weight(0630 DROP)다. 사전순 재생이 깨지는 원인이며, 적용 순서 정본이 schema_migrations인 이유이기도 하다.

**라이브 categories는 활성 4 · 보관 1이다**(회의가 2026-07-30 보관). holidays는 시드 2행에 수동 등록 1행(2026-08-15 광복절 · MANUAL)이 더해져 3행이며 **source가 API인 행은 0건**이다 — 공휴일 수집 크론이 아직 돌지 않았다.

### 조직 시드 (0910_seed_org)

최초 팀 1행(DayLog팀)을 만들고 지정 이메일 계정을 그 팀의 LEADER이자 profiles.is_admin = true로 승격한다. **부트스트랩 admin이 없으면 admin 전용 경로가 전부 막혀 조직을 만들 수 없으므로** 최초 1명은 시드가 만든다.

### 검증 계정 (0920_seed_test_accounts — 파일 없음)

auth.users에 검증 계정 2종을 직접 삽입하고 identities를 함께 만든다.

**auth.users 직접 삽입의 함정**: 토큰 계열 8컬럼(confirmation_token · recovery_token · email_change_token_new · email_change · email_change_token_current · phone_change · phone_change_token · reauthentication_token)이 NULL이면 GoTrue가 non-nullable로 스캔해 로그인이 500 Database error querying schema로 실패한다. **반드시 빈 문자열로 채워야 한다** — 0910_seed_org_gotrue_token_columns_fix가 이 보정을 담당한다.

### 시드가 만들지 않는 것

- profiles·notification_settings·mail_settings 행 — **auth 스키마에 커스텀 트리거가 0개**라 complete_onboarding RPC 또는 service role만 만든다.
- 팀원 배정 — 최초 admin 1명 외의 소속은 직원 관리 화면에서 만든다.
- 업무 기록·태스크 — 운영 데이터는 시드 대상이 아니다.

---

## GUC 실효값

라이브 pg_db_role_setting을 전수 조회한 결과 **app.* 항목이 한 건도 없다**(있는 것은 Supabase 기본 app.settings.jwt_exp = 3600뿐). 따라서 **실효 상한은 전부 함수 폴백값이다**.

| GUC | 함수 폴백(라이브 기준) | 영구 설정 | 읽는 함수 |
|-----|:---------------------:|:---------:|-----------|
| app.ai_daily_limit | **20** | 없음 | claim_ai_usage |
| app.mail_user_daily_limit | **5** | 없음 | claim_mail_send |
| app.mail_total_daily_limit | **500** | 없음 | claim_mail_send |
| app.service_timezone | **Asia/Seoul** | 없음 | claim_mail_send |
| app.notify_writer | (트랜잭션 로컬 '1'/'0') | 세션 임시 | push_notification ↔ notifications_column_guard |
| app.notify_suppress_task_axis | (트랜잭션 로컬 '1'/'0') | 세션 임시 | handover_user ↔ notify_task_activity |

- 앞 넷은 운영 상한이고 뒤 둘은 **트랜잭션 로컬 신호**다. 뒤 둘은 값을 영구 설정하면 안 된다 — 알림 가드가 상시 무력화되거나 태스크 알림이 영구 억제된다.
- 롤별 영구 설정(참고): anon statement_timeout 3s · authenticated 8s · authenticator 8s + lock_timeout 8s.

---

## 적용 후 검수 기준

빈 Supabase(PostgreSQL 17.12)에 db_migration/setup.sql을 적용해 직접 센 값이다(2026-12-26). 스키마를 바꾸면 다시 세어 맞춘다.

| 축 | 현행 기준 | 확인 |
|----|:---------:|------|
| public 테이블 | **33** | pg_tables |
| 컬럼 총수 | **277** | information_schema.columns |
| RLS 미적용 테이블 | 0 | pg_tables.rowsecurity |
| public 정책 | **99** | pg_policies |
| storage.objects 정책 | **9** | pg_policies |
| 함수 | **82**(public 64 + private 18) | pg_proc(확장 소유 제외) |
| security definer | **57** | pg_proc.prosecdef |
| 트리거 | **59** | pg_trigger WHERE NOT tgisinternal |
| enum | **17**(라벨 72) | pg_type · pg_enum |
| 인덱스 | **85** | pg_class relkind = 'i' |
| CHECK | **51** | pg_constraint contype = 'c' |
| FK | **62** | pg_constraint contype = 'f' |
| PK / UNIQUE | **33 / 15** | pg_constraint contype = 'p' / 'u' |
| Storage 버킷 | **3**(task-files · project-docs · bug-files) | storage.buckets |
| realtime 등재 | **3**(tasks · notifications · task_links) | pg_publication_tables |

**search_path 규약**: 새 함수는 SET search_path = '' 를 갖고 모든 객체를 스키마 한정으로 참조한다. **현재 71종 중 70종이 이 규약을 따르며 예외는 task_links_guard(0680) 하나**로 search_path = public, pg_temp다 — 라이브가 파일 원문과 일치하므로 드리프트는 아니지만 관행에서 벗어난 지점이다.

**새 definer 함수를 만들 때는 EXECUTE 권한을 명시적으로 회수·부여한다** — 0620이 그것을 빠뜨려 team_overview에 anon 접근이 열린 선례가 있다(0640이 함수를 DROP 후 재생성하며 정리했다). 반대로 **0300·0310 시대에 만든 트리거 전용 definer 5종에는 REVOKE가 없어 PUBLIC EXECUTE가 남아 있다**(profiles_admin_guard · profiles_last_admin_guard · task_activity_log · tasks_hierarchy_guard · team_members_delete_guard) — Supabase 어드바이저가 WARN으로 잡는 지점이며 0601·0680의 관행은 이미 REVOKE다([09_functions_triggers.md](./09_functions_triggers.md)).

**0631이 남긴 데이터 사실**: 0631은 0630의 백필값(담당자 시간대 자정 = 원래 마감일 +1일 00:00)을 **당일 18:00**으로 옮겼다. 근거로 "라이브에서 due_at을 가진 14행이 전부 0630 백필분이고 그중 준수 판정(completed_at ≤ due_at) 완료 태스크가 0건이라 소급 반전이 정확히 0건"임을 실측해 두었다. 이 파일은 **tasks_set_updated_at · tasks_sync_completed_at · tasks_activity_log_update 트리거 3종을 disable한 뒤 실행한다** — 부착된 채 실행하면 행마다 DUE_DATE_CHANGED 이력이 쌓이고 notify_task_activity가 전 사용자에게 마감 변경 알림을 대량 발송한다.

---

## 관련 문서

- 테이블·컬럼 명세 → [README.md](./README.md)의 폴더 목차
- 제약·인덱스 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 알림 도메인(0600~0602) → [13_notifications.md](./13_notifications.md)
- 배포 토폴로지·환경변수 → [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md)
