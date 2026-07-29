# 10_migrations_seed — 마이그레이션·시드

> **대상**: DayLog — 마이그레이션 파일 47개 ↔ 적용 53버전 매핑 · 번호 규약 · 시드 · GUC 실효값
> **작성일**: 2026-07-29
> **원천**: db_migration/ 47파일 · 라이브 supabase_migrations.schema_migrations 전수 조회(2026-07-29) · pg_db_role_setting · 라이브 시드 행 실측

스키마의 원천은 리포지토리의 db_migration/ 디렉터리이고, 실제 적용 이력은 supabase_migrations.schema_migrations에 남는다. **둘이 완전히 일치하지는 않는다** — 파일은 **47개**, 적용 버전은 **53개**이며, 그 차이가 어디서 나는지를 이 문서가 고정한다.

**적용 순서는 파일명 번호 순서와 다르다.** 보정 파일이 같은 번호를 달고 뒤에 붙기 때문에 파일명 사전순 정렬로는 적용 순서를 재현할 수 없다.

---

## 개요

| 축 | 값 |
|----|----|
| 리포지토리 파일 | **47개** (db_migration/NNNN_{name}.sql) |
| 라이브 적용 버전 | **53개** (schema_migrations.version 오름차순) |
| 파일 없이 적용된 버전 | **6개** — 본문이 schema_migrations.statements에만 남아 있다 |
| 적용됐으나 산출물이 이후 제거된 파일 | **2개** — 0100_timesheets · 0550_timesheet_snapshot_ext |
| 라이브 실측 복원 파일 | **1개** — 1000_storage_buckets_and_realtime |
| 같은 번호를 공유하는 파일 쌍 | **5쌍** (원본 + _fix) |

---

## 번호 구간 규약

| 구간 | 용도 |
|------|------|
| 0001~0002 | 기반 — 확장 자리표시자 · enum 10종 |
| 0010~0100 | 테이블 DDL(의존 순) |
| 0110 | 인덱스 |
| 0200~0210 | RLS 헬퍼 · 정책 |
| 0300~0310 | 트리거 함수 · 트리거 부착 |
| 0400~0432 | 효율 산식 · 보조 집계 · 팀 집계 |
| 0500~0620 | 앱 RPC · 알림 · 정리 |
| 0900~0920 | 시드(전역 · 조직 · 검증 계정) |
| 1000 | Storage 버킷 · realtime 등재 |

- **보정은 같은 번호에 _fix 접미를 붙여 새 파일로 만든다.** 원본 파일을 고치지 않는 이유는 이미 적용된 마이그레이션의 본문을 바꾸면 적용 이력과 파일이 어긋나기 때문이다.
- **0001_extensions.sql은 아무 확장도 설치하지 않는다** — 자리표시자다. gen_random_uuid·date_bin을 PostgreSQL 17 코어가 제공하므로 uuid-ossp·pgcrypto가 필요 없다. 라이브 확장 5종은 전부 Supabase 기본 제공분이다.

---

## 파일 47 ↔ 적용 53 매핑

적용 순서대로다. "파일" 열의 ✔는 리포지토리에 대응 파일이 있음을, ✘는 없음을 뜻한다.

| 순 | name | 파일 | 한 줄 요약 |
|:--:|------|:----:|-----------|
| 1 | 0001_extensions | ✔ | 확장 설치 자리표시자(본문이 비어 있다) |
| 2 | 0002_enums | ✔ | enum 10종 생성(DO 블록 멱등) |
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
| 16 | 0210_rls_policies | ✔ | 22테이블 RLS ENABLE + 정책 생성 |
| 17 | 0300_trigger_functions | ✔ | 트리거 함수 정의 |
| 18 | 0310_triggers | ✔ | 트리거 부착 |
| 19 | 0400_efficiency | ✔ | calc_efficiency_core(v4) + calc_efficiency 래퍼 |
| 20 | 0410_stats_functions | ✔ | 보조 집계 5종 |
| 21 | 0420_team_aggregates | ✔ | 팀 집계 definer 4종 + 감사 INSERT 계약 |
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
| 51 | 0630_efficiency_v6_three_axes | ✔ | **효율 v5 → v6**(3축·배점 45/30/25 — due_rate·log_rate·difficulty_rate) · 마감을 date(due_date) → timestamptz(due_at)로 전환 · 폐기 축의 입력이던 categories.productivity_weight · tasks.estimated_minutes 컬럼도 DROP |
| 52 | 0631_due_at_legacy_realign | ✔ | 0630 백필 due_at을 익일 00:00 → 당일 18:00으로 재정렬(표시 밀림 수정, 일회성 데이터 보정) |
| 53 | 0640_drop_unused_objects | ✔ | 미사용 RPC 6종 · 컬럼 5종(snooze_minutes · max_entries_per_slot · teams.description · ai_summaries.generated_at · profiles.avatar_url) 삭제 · team_overview 재생성(avatar_url 반환 제거) · avatars·task-attachments 버킷 삭제 |

**0630·0631(효율 v6·due_at 전환)은 이 문서의 마이그레이션 매핑에만 반영했다** — v5 → v6에 따른 productivity_weight·estimated_minutes·6축 산식 등 도메인 문서 전반의 서술 갱신은 별도 작업 스트림 소관이라 이 문서 밖에서는 손대지 않았다.

---

## 어긋남 4종 (재생 시 주의)

### 1. 파일 없이 적용된 6건

0400_efficiency_wrapper_definer_fix · 0300_task_activity_log_promotion_fix · 0530_mail_limits_reference_values · 0530_ai_daily_limit_20 · 0910_seed_org_gotrue_token_columns_fix · 0920_seed_test_accounts.

**리포지토리를 처음부터 재생하면 이 6건의 효과가 재현되지 않는다.** 본문은 schema_migrations.statements에만 남아 있다. 실질 영향은 다음과 같다.

| 누락되는 효과 | 결과 |
|--------------|------|
| calc_efficiency의 definer 승격 | 본인 효율 조회가 42501로 실패한다 |
| task_activity_log의 승격 이력 처리 | PROMOTED_FROM_ISSUE 이력이 남지 않는다 |
| 메일 상한 5/500 | **파일이 이미 5/500으로 갱신돼 있어 재생해도 같은 값이 나온다**(이 한 건만 파일에 반영됨) |
| AI 상한 20 | 파일 폴백이 10이라 재생 시 상한이 10이 된다 |
| GoTrue 토큰 컬럼 보정 | 시드 계정 로그인이 500 Database error querying schema로 실패한다 |
| 검증 계정 2종 | 검증 계정이 생기지 않는다 |

### 2. 함수 본문 드리프트 1건

0640 이전 53개 함수 전부에 대해 본문 md5를 대조한 결과 **claim_ai_usage 1건만 라이브와 파일이 다르다** — 파일(0530_rpc_ops.sql)은 폴백 10, 라이브는 20이다. 나머지 52개는 md5까지 일치하므로 **효율 코어 v5를 포함한 함수 계층의 as-built는 리포지토리 파일과 같다**. 0640이 그중 미사용 6종을 제거해 현재는 **47개**다.

### 3. 죽은 파일 2건

0100_timesheets.sql · 0550_timesheet_snapshot_ext.sql은 적용됐으나 그 산출물을 0610이 전부 되돌렸다. 라이브에 timesheets 테이블 · create_timesheet · notify_timesheet · timesheets_supersede_guard가 **하나도 없다**. 두 파일은 이력 보존용으로만 남아 있으며, 리포지토리를 재생하면 timesheets가 생겼다가 다시 사라진다.

**타임시트 확정 기능은 현행이 아니다.** /timesheet 화면은 관리자 전용 온디맨드 조회 화면으로만 존치한다.

### 4. 복원본 1건

1000_storage_buckets_and_realtime.sql은 원본 파일이 리포지토리에 남지 않아 **2026-07-28에 라이브를 조회해 재구성한 파일**이다(파일 헤더가 이를 명시한다). 원본 주석·서술은 복원 대상이 아니다.

### 동명이번 _fix 관행

같은 4자리 번호를 갖는 파일 쌍이 5쌍이다 — 0040 · 0210 · 0300 · 0310 · 0500. 여기에 파일이 없는 0910_seed_org_gotrue_token_columns_fix까지 더하면 6쌍이 같은 번호를 공유한다.

**파일명 사전순으로는 적용 순서를 재현할 수 없다.** 예를 들어 0040_tasks_team_required_fix.sql은 사전순으로 0040_tasks.sql보다 앞서지만 실제 적용은 6번째 → 31번째로 25단계 뒤다. 적용 순서의 정본은 schema_migrations.version이다.

**0640도 같은 함정을 갖는다**: 0900_seed_global.sql이 app_settings.max_entries_per_slot을 INSERT 컬럼에 포함하므로, 사전순으로 재생하면 0640(53번째 적용)이 0900(34번째 적용)보다 먼저 실행돼 시드가 깨진다 — categories.productivity_weight를 DROP한 0630과 같은 전례다.

### 파일 헤더 주석의 수치는 현행이 아니다

여러 파일의 헤더가 작성 당시 수치를 적어 두었고 그 값이 지금과 다르다. **문서로 옮길 때 헤더 주석을 근거로 삼지 않는다.**

| 파일 헤더 주장 | 현행 실측 |
|---------------|-----------|
| 0210 — 정책 62(S22 · I17 · U15 · D8) | 62(S22 · I16 · U15 · **D9**) — timesheets 제거·notifications 추가로 재구성됐다 |
| 0300 — 트리거 함수 12종 | **20종** |
| 0310 — 트리거 26개 · set_updated_at 12개 | **38개** · **13개** |
| 0400_..._fix — definer 16 → 17종 | 현재 **28종**(0640이 my_access_history 삭제로 29 → 28) |
| 0400 — 효율 산식 v4 | 현재 **v5** |
| 1000 — storage 정책 6개 · realtime 1건 | 현재 **3개**(0640이 avatars 4종 삭제로 7 → 3) · **2건**(tasks · notifications) |
| 0110 — 인덱스 16개 | 독립 인덱스 **21개** |
| 0530 — app.ai_daily_limit 기본 10 | 라이브 폴백 **20** |

---

## 시드

### 전역 시드 (0900_seed_global)

| 대상 | 내용 |
|------|------|
| app_settings | 단일 행 1개 — 출근 창 08:30~10:30 · 기준 근무 450분 · 휴게 60분 · 등급 컷오프 85/70/55 |
| categories | **5종** — 일반 업무(#4F8EF7) · 회의(#F2994A) · 학습(#27AE60) · 기념일(#9B51E0) · 기타(#9B9B9B). 전부 productivity_weight 1.00 · created_by NULL |
| holidays | 창립기념일 2행(당해·익년 04-10, source COMPANY) |

**카테고리 시드가 전역 1회인 것이 전사 공용 전환의 결과다** — 사용자별 기본 세트 생성이 없고 온보딩이 카테고리를 만들지 않는다.

**5행 전부 가중치가 1.00이라 현재 라이브에서 v5 배분은 균등 분할과 같게 동작한다.** 가중치 차등은 설정 화면의 admin 편집으로 넣는다.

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

새 마이그레이션을 적용한 뒤 다음 수치를 다시 세어 문서와 맞춘다. 어긋나면 문서가 아니라 실측이 정본이다.

| 축 | 현행 기준 | 확인 |
|----|:---------:|------|
| public 테이블 | 22 | pg_class relkind = 'r' |
| 컬럼 총수 | 174 | information_schema.columns |
| RLS 미적용 테이블 | 0 | pg_class.relrowsecurity |
| public 정책 | 62 | pg_policies |
| storage.objects 정책 | 3 | pg_policies |
| 함수 | 47(public 38 + private 9) | pg_proc |
| security definer | 28 | pg_proc.prosecdef |
| 트리거 | 38 | pg_trigger WHERE NOT tgisinternal |
| enum | 10(라벨 38) | pg_type typtype = 'e' |
| 인덱스 | 51 | pg_indexes |
| CHECK | 28 | pg_constraint contype = 'c' |
| FK | 36 | pg_constraint contype = 'f' |
| Storage 버킷 | 정본 1 | storage.buckets |
| realtime 등재 | 2 | pg_publication_tables |

**search_path 규약**: 새 함수는 예외 없이 SET search_path = '' 를 갖고 모든 객체를 스키마 한정으로 참조한다. 새 definer 함수를 만들 때는 EXECUTE 권한을 명시적으로 회수·부여한다 — 0620이 그것을 빠뜨려 team_overview에 anon 접근이 열린 선례가 있다(0640이 함수를 DROP 후 재생성하며 정리했다).

---

## 관련 문서

- 테이블·컬럼 명세 → [README.md](./README.md)의 폴더 목차
- 제약·인덱스 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 알림 도메인(0600~0602) → [13_notifications.md](./13_notifications.md)
- 배포 토폴로지·환경변수 → [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md)
