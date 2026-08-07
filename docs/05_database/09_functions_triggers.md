# 09_functions_triggers — 함수·트리거

> **대상**: DayLog — **라이브 실측 총계(2026-08-07): 함수 81종(public 63 + private 18) · security definer 56 · 트리거 58** · 효율 산식 v6 코어
> **⚠ 본문의 구성표·전수 목록은 아직 71함수/48트리거 기준(0790까지)이다.** 총계와의 차이 10함수·10트리거는 버그리포트 축(0800~0830 — 정본 [17_bug_reports.md](./17_bug_reports.md))과 자동 착수 전환(0870 — 정본 [15_projects.md](./15_projects.md))이며, 이 문서의 본문 재수록은 아직 하지 않았다. **총계를 쓸 때는 이 머리말의 실측치를, 개별 함수 속성을 쓸 때는 각 정본 문서를 본다.**
> **작성일**: 2026-07-29
> **개정일**: 2026-08-07 — **자동 착수 전환(0870)** 반영: 트리거 함수 3종(**tasks_activate_project · task_issues_activate_project · work_log_entries_activate_project** — 전부 definer, anon·authenticated EXECUTE 회수) + private 헬퍼 1종(**activate_project** — definer, postgres만 EXECUTE) 신설로 함수 77 → **81** · definer 52 → **56** · 트리거 53 → **58**(신규 5: tasks 2 · task_issues 1 · work_log_entries 2). **가드 1종 개정** — **projects_column_guard**가 status를 code·manager_id·archived_at과 분리해, GUC app.project_auto_activate='1' **이면서** 전이가 PLANNED → ACTIVE일 때만 비admin 경로를 통과시킨다(invoker 유지 — GUC·튜플 비교뿐이라 RLS 우회가 필요 없다)
> **개정일**: 2026-08-06 — **sys_admin ⊃ admin(0860 · 0861)**. 이 문서는 아직 버그리포트 축(0800~0830)의 신설 함수를 반영하지 않았다(그 전수는 [17_bug_reports.md](./17_bug_reports.md)가 정본). 여기서는 **0860이 바꾼 기존 함수만** 갱신한다 — private.is_admin(판정식 `is_admin OR is_sys_admin`) · profiles_admin_guard(축 admin → **sys_admin**) · profiles_last_admin_guard(계수 `is_admin OR is_sys_admin`) · private.notify_person_label(열람 축 확장) · **profiles_last_sys_admin_guard 신설**. **0861**은 0860이 실수로 revoke한 private.is_admin()의 authenticated EXECUTE를 복구했다(아래 proacl 표의 authenticated 목록에 is_admin이 있어야 한다 — 없으면 admin 축 RLS 37정책이 42501로 전부 실패한다)
> **개정일**: 2026-08-02(4차) — 산출물 체크리스트(Phase 3-W2 · 0790) 반영: 트리거 함수 **checklist_document_guard**(definer — 항목·연결 문서의 프로젝트 일치 강제) 신설. 함수 70 → **71** · definer 46 → **47** · 트리거 46 → **48**(가드 14 · set_updated_at 17)
> **개정일**: 2026-08-02(3차) — 공수 축(D6 Phase 3-W1 · 0780) 반영: **project_workload** 신설(definer 보조 집계 — 인원별 투입 분·수치만 반환·가시성 3축 검사) · **upsert_work_log 재정의**(항목 project_id — 태스크 상속·직접 지정 검증·스냅샷). 함수 69 → **70** · definer 45 → **46**
> **개정일**: 2026-08-02(2차) — 산출물 축(D-31 Phase 2) 반영: private 헬퍼 1종(can_author_project) · 앱 RPC 5종(register_document · add_document_version · request_document_review · review_document_version · log_document_access) · 트리거 함수 2종(documents_column_guard · tasks_milestone_guard) 신설로 함수 61 → **69** · definer 39 → **45** · 트리거 42 → **46**. **가드 1종 개정** — tasks_column_guard 잠금 10 → 11컬럼(+milestone_id). 개별 함수 상세는 [16_documents.md](./16_documents.md)·[../06_api/18_documents.md](../06_api/18_documents.md)가 담는다
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: private 헬퍼 6종 · 앱 RPC 4종 · 트리거 함수 2종(projects_column_guard · tasks_project_link_guard) 신설로 함수 49 → **61** · definer 29 → **39** · 트리거 39 → **42**. **가드 2종 개정** — tasks_column_guard 잠금 9 → 10컬럼(+ 프로젝트 규칙 3항) · task_links_guard 경계를 팀 동일성 → **프로젝트 동일성**으로 교체. handover_user에 프로젝트 이관·PM 승계 추가
> **개정일**: 2026-08-01 — 효율 v5 6축 → **v6 3축**(0630) 전면 교체 · 함수 47 → 49 · definer 28 → 29 · 트리거 38 → 39(task_links_guard_trg) · task_promotion_chain(0660)·member_summary by_day 확장(0670) 반영 · stats_task_minutes 반환 3컬럼 정정 · 앱 호출 RPC를 19종(호출형 전수)으로 정정 — member_task_entries 미호출 서술은 한 줄짜리 .rpc( 만 잡은 grep 오류였다
> **원천**: 라이브 Supabase 실측(2026-08-01 — pg_proc · pg_trigger · pg_proc.proacl · proconfig 전수 조회, 함수 본문 prosrc 정독, definer 분해 전용 집계 쿼리, calc_efficiency·member_summary·team_overview·task_promotion_chain 실행 검산) · db_migration/0200_rls_helpers.sql · 0300_trigger_functions.sql · 0300_no_personal_tasks_guard_fix.sql · 0310_triggers.sql · 0310_team_members_delete_guard_fix.sql · 0400_efficiency.sql · 0410_stats_functions.sql · 0420_team_aggregates.sql · 0430_efficiency_skipped_slots_fix.sql · 0431_member_summary_skipped_axis_fix.sql · 0500~0560 RPC · 0600~0602 알림 · 0610 · 0620 · 0630_efficiency_v6_three_axes.sql · 0640_drop_unused_objects.sql · 0650_member_status_only_guard.sql · 0660_task_promotion_chain.sql · 0670_member_summary_daily_score.sql · 0680_task_links.sql

**집계는 DB에서 수행한다.** 효율 **3축** 산식의 유일한 정의처는 private.calc_efficiency_core이며(산출 구간은 greatest(요청 시작일, 계정 생성 로컬 일자) ~ least(요청 종료일, 오늘) — 0880), 본인 조회는 definer 래퍼 public.calc_efficiency가, 타인 조회는 팀 집계 definer 2종이 코어를 호출한다. 여기에 역할 판정 헬퍼, 상태 자동화·컬럼 가드 트리거, 알림 발화 트리거, 원자 연산 RPC가 더해진다.

**71종 중 70종이 SET search_path = '' 를 갖는다.** 모든 객체 참조를 public. · private. · auth. 로 한정해 search_path 주입을 막는 규약이며, **예외는 public.task_links_guard() 하나**로 이 함수만 search_path = public, pg_temp다 — 0680이 그렇게 만들었고 0720의 경계 교체(팀 → 프로젝트)에서도 그 선언을 그대로 옮겼다. 본문이 스키마 한정 참조를 쓰고 있어 실질 위험은 낮다. search_path가 아예 없는 함수는 **0종**이다.

---

## 함수 구성과 security 속성

| 구분 | 종수 | 목록 | definer |
|------|:----:|------|:-------:|
| private 팀 헬퍼 | 5 | is_admin · is_my_member · led_team_ids · my_team_ids · shares_team | **5** |
| **private 프로젝트 헬퍼** | **7** | my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids · **can_author_project** | **7** |
| private 산출 코어 | 1 | calc_efficiency_core | **1** |
| private 알림 | 3 | push_notification · notify_person_label · notify_status_label | 2 |
| public 팀 집계 | 3 | team_overview · member_summary · member_task_entries | **3** |
| public 본인 효율 래퍼 | 1 | calc_efficiency | **1** |
| public 보조 집계·조회 | 5 | stats_category_minutes · stats_task_minutes · task_promotion_chain · **user_allocation_totals** · **project_workload** | **2** |
| public 앱 RPC | 20 | complete_onboarding · upsert_work_log · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · claim_ai_usage · claim_mail_send · handover_user · **create_project** · **assign_project_member** · **remove_project_member** · **register_document** · **add_document_version** · **request_document_review** · **review_document_version** · **log_document_access** | **9** |
| public 트리거 함수 | 26 | 아래 트리거 함수 절 참조 | **17** |

- public 55 = 트리거 함수 26 + 호출형 29(팀 집계 3 + 래퍼 1 + 보조 집계·조회 5 + 앱 RPC 20). private 16 = 팀 헬퍼 5 + 프로젝트 헬퍼 7 + 코어 1 + 알림 3. 합계 **71**.
- private 16종 중 **notify_status_label만 invoker**다 — 인자로 받은 문자열을 라벨로 바꿀 뿐 테이블을 읽지 않는다. **프로젝트 헬퍼 7종은 전부 definer**이며 반환이 id 집합 또는 boolean뿐이라 행 내용이 새지 않는다. can_author_project(0750)는 VIEWER 제외 참여(PM·PL·MEMBER 활성 투입)를 판정한다.
- 앱 RPC 20종 중 definer는 complete_onboarding · reassign_task · handover_user · **assign_project_member** · **remove_project_member** · **add_document_version** · **request_document_review** · **review_document_version** · **log_document_access** 9종이다. **create_project·register_document는 invoker**다 — 최종 강제는 각 INSERT 정책이고 RPC는 번호 원자 채번만 보태므로 definer로 만들면 정책 우회 경로가 하나 늘 뿐이다. 문서 RPC 4종이 definer인 이유는 document_versions·document_access_logs에 쓰기 정책 자체가 없어 definer가 유일한 쓰기 경로라서다([16_documents.md](./16_documents.md)).
- **user_allocation_totals는 보조 집계인데 definer다** — 비admin PM에게 타 프로젝트 project_members 행이 보이지 않아 클라이언트 합산이 부분값이 되기 때문이며, 대신 집계 수치(user_id, 합계)만 반환해 어디에 얼마로 투입됐는지는 노출하지 않는다. **project_workload(0780)도 같은 논증의 definer다** — work_log_entries가 소유자 본인 RLS뿐이라 invoker로는 타인 공수가 0행으로 보이며, 가시성 3축 검사 후 인원별 투입 분 수치 2컬럼만 반환해 memo가 새지 않는다.
- **0640이 미사용 RPC 6종(dashboard_today · my_access_history · set_daily_schedule · wbs_tree · week_grid · copy_previous_slot)을 DROP했고, 이후 0660이 task_promotion_chain을 · 0680이 트리거 함수 task_links_guard를 더했다** — 앞의 함수 구성표는 그 결과다([10_migrations_seed.md](./10_migrations_seed.md)).

### security definer 전수 47종

| 구분 | 수 | 목록 |
|------|:--:|------|
| private | **15** | calc_efficiency_core · **can_author_project** · **can_write_project** · is_admin · is_my_member · **is_project_manager** · **is_project_member** · **led_member_project_ids** · **led_project_ids** · led_team_ids · **my_project_ids** · my_team_ids · notify_person_label · push_notification · shares_team |
| public 호출형 | **15** | **add_document_version** · **assign_project_member** · calc_efficiency · complete_onboarding · handover_user · **log_document_access** · member_summary · member_task_entries · **project_workload** · reassign_task · **remove_project_member** · **request_document_review** · **review_document_version** · team_overview · **user_allocation_totals** |
| public 트리거 함수 | **17** | **checklist_document_guard** · notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member · profiles_admin_guard · profiles_last_admin_guard · task_activity_log · **task_links_guard** · **tasks_milestone_guard** · **tasks_project_link_guard** · tasks_hierarchy_guard · team_members_delete_guard |

15 + 15 + 17 = **47**이며 public 32 + private 15로도 같은 값이다. **0710·0730·0731이 10종을 더해 29 → 39가, 0750·0760·0770이 6종(can_author_project · 문서 RPC 4 · tasks_milestone_guard)을 더해 39 → 45가, 0780(project_workload)·0790(checklist_document_guard)이 각 1종을 더해 45 → 47이 됐다.** 수치는 pg_proc.prosecdef 전용 집계 쿼리로 확정했다(2026-08-02 재실측).

**프로젝트·산출물 축에서 definer가 아닌 셋**: create_project·register_document(정책이 최종 강제) · projects_column_guard·documents_column_guard(OLD·NEW 튜플 비교 + is_admin·GUC 검사뿐이라 invoker로 충분하다) — 판정 기준은 종전과 같은 "invoker면 판정이 틀리는가" 하나다.

**판정 기준은 "invoker면 판정이 틀리는가" 하나다.**

| definer 대상 | 근거 |
|--------------|------|
| private 헬퍼 12종 | team_members·profiles·project_members를 RLS 없이 읽어 **정책 재귀를 끊는다**. 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다 |
| calc_efficiency_core | 대상자의 work_logs·work_log_entries를 읽는데 그 행들은 소유자 본인에게만 열려 있다. invoker면 타인 조회가 에러 없이 **0으로 채워진 성분**을 낸다 — 조용히 틀린 값이 나오는 실패 양상이다 |
| calc_efficiency(래퍼) | 코어의 EXECUTE가 authenticated에서 회수돼 있어 invoker로는 코어를 호출할 수 없다(42501). **대상 지정 인자가 없어** definer로 두어도 타인을 고를 수 없다 |
| team_overview · member_summary | 코어를 호출해야 하고 감사 행을 정책 부재 테이블에 써야 한다. 반환에 memo가 없고 감사를 남기는 것이 안전성 근거다 |
| member_task_entries | 코어는 부르지 않지만 타인 소유 work_log_entries를 직접 읽어야 한다. invoker면 거부가 아니라 0행이 돌아와 "투입 없는 태스크"로 오독된다. 태스크 투입 내역 화면(daylog/src/lib/data/task-logs.ts)이 실제로 호출한다 |
| push_notification · notify_person_label | notifications에 INSERT 정책이 없고, 라벨 해석이 profiles·team_members를 가로질러 읽는다 |
| tasks_hierarchy_guard | parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모가 될 수 있다(FK는 RLS를 우회한다). invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회된다 |
| task_links_guard | RLS로 가려진 링크를 못 보면 **보이지 않는 링크를 지나는 순환**을 통과시킨다. 판정만 하고 쓰지 않으므로 권한 확대 위험이 없다 |
| profiles_admin_guard · profiles_last_admin_guard · **profiles_is_sys_admin_guard · profiles_last_sys_admin_guard** | 마지막 관리자 판정이 **전역 COUNT**다. invoker면 다른 팀의 admin이 안 보여 오판한다(0860 신설분도 같은 이유로 definer) |
| team_members_delete_guard | 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어난다. invoker면 대상 tasks가 안 보여 가드가 조용히 통과한다 |
| task_activity_log | task_activities에 세션 INSERT 정책이 없다. 이력 행을 만들 유일한 경로다 |
| notify_* 8종 | notifications에 INSERT 정책이 없고 수신자 판정이 team_members를 가로질러 읽는다 |
| complete_onboarding | push_notification에 authenticated EXECUTE가 없어 invoker로는 MEMBER_ONBOARDED를 발화할 수 없다. 모든 쓰기 키가 auth.uid()에서 나와 승격이 범위를 넓히지 않는다 |
| reassign_task | work_log_entries가 본인 쓰기 정책만 가져 리더 세션으로는 팀원 항목의 task_id를 해제할 수 없다 |
| handover_user | 위와 같고, admin 권한으로 여러 사용자의 태스크·이슈를 한 트랜잭션에서 이관해야 한다 |
| 문서 RPC 4종(add_document_version · request_document_review · review_document_version · log_document_access) | document_versions·document_access_logs에 쓰기 정책이 없어 definer가 유일한 쓰기 경로다. 권한은 함수 첫머리가 can_author_project·업로더 본인·led_project_ids·가시성 EXISTS로 직접 판정한다([16_documents.md](./16_documents.md)) |
| tasks_milestone_guard | RLS로 가려진 마일스톤을 못 보면 프로젝트 일치 검사가 common.not_found로 오판된다 — 존재·소속을 정확히 보려면 RLS 우회가 필요하다(task_links_guard와 같은 논증) |

**invoker인 컬럼 가드 8종**: set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · projects_column_guard · **documents_column_guard** · task_issues_guard · work_log_entries_limit_guard. **notifications_column_guard도 invoker다** — 전부 OLD·NEW 튜플 비교나 본인 소유 행 조회·GUC 검사만 해서 RLS 우회가 필요 없다.

### EXECUTE 권한 실측

| ACL 형태 | 함수 |
|----------|------|
| postgres만 | private: calc_efficiency_core · notify_person_label · notify_status_label · push_notification |
| postgres, authenticated | private: is_admin · is_my_member · led_team_ids · my_team_ids · shares_team · **can_write_project · is_project_manager · is_project_member · led_member_project_ids · led_project_ids · my_project_ids · can_author_project** |
| postgres, service_role만 (0601·0680·0710·0720·0740·0770·0790 하드닝) | notifications_column_guard · notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member · **task_links_guard** · **projects_column_guard** · **tasks_project_link_guard** · **documents_column_guard** · **tasks_milestone_guard** · **checklist_document_guard** |
| postgres, authenticated, service_role (PUBLIC·anon 회수됨) | calc_efficiency · complete_onboarding · handover_user · member_summary · member_task_entries · reassign_task · **set_task_dates** · stats_category_minutes · stats_task_minutes · team_overview · **create_project** · **assign_project_member** · **remove_project_member** · **user_allocation_totals** · **register_document** · **add_document_version** · **request_document_review** · **review_document_version** · **log_document_access** |
| **PUBLIC 기본 grant 잔존(anon 포함)** | add_subtask · auto_start_task · claim_ai_usage · claim_mail_send · delete_leave · move_task · profiles_admin_guard · profiles_last_admin_guard · promote_issue_to_task · set_leave · set_updated_at · sync_completed_at · task_activity_log · task_issues_guard · **task_promotion_chain** · tasks_column_guard · tasks_hierarchy_guard · team_members_delete_guard · upsert_work_log · work_log_entries_limit_guard |

- **calc_efficiency_core는 authenticated에 EXECUTE가 없다.** 세션이 코어를 직접 부를 수 없어야 대상 지정이 불가능해진다 — 래퍼가 definer일 수밖에 없는 이유이자 접근 통제의 축이다.
- **push_notification도 마찬가지다** — 세션이 알림을 만들 수 없다는 성질을 EXECUTE 회수와 INSERT 정책 부재가 이중으로 보장한다.
- **definer 호출형 10종은 전부 anon에서 REVOKE돼 있다.** invoker인데도 anon이 회수된 것이 둘 있다 — set_task_dates(0630이 시그니처를 (uuid, date, **timestamptz**)로 바꾸며 정리)와 **create_project**(0730이 처음부터 revoke·grant를 명시)다. **프로젝트 축 신설 함수 10종 전부가 revoke·grant를 명시**해 team_overview 같은 잔존 노출이 생기지 않았다(2026-08-02 proacl 실측).
- **PUBLIC grant가 남은 함수들 중 트리거 함수는 반환형이 trigger라 직접 호출이 0A000으로 실패한다.** 0601이 알림 계열만 회수하고 0300 시대의 기존 함수는 "이 파일의 소유가 아니다"라며 남겼다.
- **트리거 전용 definer에 PUBLIC EXECUTE가 잔존한다 — 2026-08-06(0860) 기준 5종 → 3종**: ~~profiles_admin_guard · profiles_last_admin_guard~~ · task_activity_log · tasks_hierarchy_guard · team_members_delete_guard. 0860이 profiles 계열 가드 4종(admin_guard · last_admin_guard · is_sys_admin_guard · **last_sys_admin_guard**)을 재정의하면서 `revoke all … from public, anon, authenticated`를 함께 걸어 앞의 둘이 목록에서 빠졌다(라이브 proacl 실측: 네 함수 모두 `postgres=X | service_role=X`). Supabase 어드바이저의 anon_security_definer_function_executable·authenticated_security_definer_function_executable WARN도 그만큼 줄었다(2026-08-06 get_advisors 실측 — 남은 3종만 보고된다).
  > ⚠ **이 revoke 관용구는 트리거 전용 함수에만 안전하다.** 정책 표현식에서 호출되는 헬퍼(private.is_admin 등)에 같은 구문을 쓰면 authenticated가 EXECUTE를 잃어 해당 정책이 42501로 실패한다 — 0860이 실제로 그 사고를 냈고 0861이 복구했다. 인자 없는 trigger 반환 함수라 RPC로 직접 불러도 실질 악용은 어렵지만 노출면을 줄이려면 REVOKE ALL … FROM public, anon, authenticated가 필요하다. **최신 마이그레이션의 관행은 이미 REVOKE다** — 0601의 notifications_column_guard와 0680의 task_links_guard는 회수돼 있어 어드바이저에 잡히지 않는다.
- **team_overview의 anon EXECUTE는 0640에서 닫혔다** — 0620이 시그니처를 (uuid)에서 (uuid, date, date)로 바꾸며 revoke·grant를 다시 걸지 않아 anon EXECUTE가 열려 있었다(함수 본문 첫 줄이 auth.uid() IS NULL을 28000으로 끊어 fail-closed였으므로 실질 피해는 없었다). 0640이 반환 타입에서 avatar_url을 빼려고 함수를 DROP 후 재생성하면서 revoke all(public·anon) → grant(authenticated·service_role)를 다시 걸어 정리했다.
- **어드바이저 security 결과는 17건 전부 WARN이고 ERROR·CRITICAL은 0건이다**(2026-08-01 get_advisors 실측). 위 definer 5종 + 의도된 RPC 노출면 definer 7종 + Supabase Auth 대시보드 설정인 auth_leaked_password_protection 1건이다. rls_disabled_in_public·auth_rls_initplan·multiple_permissive_policies 지적은 **0건**이다.

---

## 효율 산식 v6 — private.calc_efficiency_core

정의처는 db_migration/0630_efficiency_v6_three_axes.sql이다. 0432의 v5(6축)를 **3축으로 접고 마감 기준을 date에서 timestamptz로 바꿨다**.

시그니처는 (p_user_id uuid, p_from date, p_to date)이고 language sql · stable · security definer · search_path = '' 이며, **권한 판정을 하지 않는다** — 판정은 호출자 셋이 각자 한다.

**반환 11컬럼**: day(기간 합계 행은 NULL) · score · grade · log_rate · due_rate · difficulty_rate · logged_slots · skipped_slots · total_slots · occupied_minutes · concurrency. v5의 14컬럼에서 focus_rate · plan_rate · estimate_rate · throughput_rate가 빠지고 difficulty_rate가 들어왔다.

출력은 일자별 행 + **기간 합계 행 1개**(day IS NULL)이며 정렬이 (day is null), day라 합계 행이 마지막에 온다. 합계 행은 일자별 값의 평균이 아니라 **합산 성분으로 재계산**한다.

### v5에서 v6으로 바뀐 이유 (0630 헤더)

| # | v5의 구멍 | v6의 처리 |
|:-:|-----------|----------|
| ① | 마감이 **일자**라 하루 안의 지각이 보이지 않았다 — 마감일 23:59 완료가 09:00 마감과 같은 준수로 계상됐다 | due_at(timestamptz) 도입 · 판정을 원시 시각 비교로 |
| ② | 공수 2성분(공수 정확도·공수 소화율)의 분자·분모가 모두 **담당자가 적는 estimated_minutes**에서 나왔다 | 두 축과 estimated_minutes 컬럼을 함께 폐기 |
| ③ | 업무 집중 비중이 **admin이 정한 카테고리 계수 하나**로 결정돼, 담당자가 통제할 수 없는 값이 가중 15를 지배했다 | 축과 categories.productivity_weight 컬럼을 함께 폐기 |
| ④ | 계획 이행률과 납기 준수율의 **모집단이 겹쳐** 가중 22+18 = 40이 같은 사실에 두 번 매겨졌다 | difficulty_rate 하나로 접고 난이도로 가중해 "쉬운 것만 골라 닫는" 경로를 막았다 |

**바뀌지 않은 것**: 분모 window 전개(근무 슬롯·주말·공휴일·휴가·제외 시간대·30분 격자 스냅) · 표본 부족 게이트 · 등급 컷오프 · NULL 축 재정규화 · 표시 축(점유 분·동시 진행 밀도)이 전부 v5와 같다.

### 분모 window (단일 정본 · v5에서 불변)

CTE 파이프라인은 cfg → cut → bounds → excl → cal → day_win → lunch → day_slots → elig → wl → slot_rec → ent → per_day → done → due_c → overdue_open → diff_c → day_rows → rows_all → base → scored 순이다.

1. **cfg** — profiles(timezone · work_start · work_end) + notification_settings(exclude_weekends · exclusions)를 **LEFT JOIN**한다. 설정 행이 없으면 exclude_weekends = true, exclusions = 점심 12:30~13:30으로 폴백한다.
2. **bounds** — from_utc = 대상자 시간대의 p_from 0시, to_utc = p_to 다음 날 0시, **day_max = least(p_to, 대상자 시간대 오늘)**. 미래 일자는 분모에 들어가지 않는다.
3. **day_win** — 그날 daily_work_schedules 행이 있으면 그 window, 없으면 profiles 기본 window.
4. **day_slots** — window를 30분 격자로 스냅해 전개한 뒤(시작 내림·끝 올림) 다음 5종을 뺀다.
   - exclude_weekends이고 isodow가 6·7인 날
   - holidays에 그 날짜가 있는 날
   - leaves가 FULL인 날 전체
   - exclusions 구간에 걸린 슬롯 — **notification_settings.exclusions가 유일한 제외 시간대 경로다**
   - 반차 — HALF_AM은 점심 시작 이전 슬롯, HALF_PM은 점심 종료 이후 슬롯. 점심 구간은 window 중앙점을 포함하는 exclusion이며 없으면 중앙점을 30분 내림한 값이 경계가 된다
5. **total_slots = 가용 슬롯 − 건너뜀 슬롯**. 건너뜀 수는 skipped_slots로 함께 반환한다.

**정의처는 이 함수 하나다.** 크론 경로만 예외인데, 세션이 없어 이 함수를 쓸 수 없어 애플리케이션의 슬롯 산출 모듈이 같은 규칙을 복제한다 — 같은 규칙의 구현이 둘이라는 점을 한계로 등재한다.

### 3축 성분 (가중 합 100)

| 축 | 가중 | 분자 ÷ 분모 | 모집단 0 |
|----|:----:|------------|----------|
| **due_rate** 납기 준수율 | **45** | 기간 내 완료(completed_at 기준) 중 due_at이 있는 것에 대해 Σ difficulty(completed_at ≤ due_at) ÷ Σ difficulty | 대상 0건이면 NULL |
| **log_rate** 기록 충실도 | **30** | logged_slots ÷ total_slots | total = 0이면 NULL |
| **difficulty_rate** 이행 난이도 비중 | **25** | 기간 내 완료 **전체**의 Σ difficulty ÷ (그 값 + 마감 지난 미완료의 Σ difficulty) | 분모 0이면 NULL |

**due_rate — 납기 준수율**

- 모집단은 **기간 내 완료(status = DONE · completed_at이 [from_utc, to_utc) 안) 중 due_at이 있는 것**이다.
- 판정은 completed_at ≤ due_at의 **원시 timestamptz 비교**다. 어느 쪽도 일자로 절사하지 않는다 — 절사하면 하루 안의 지각이 사라져 v6의 목적이 무너진다.
- 분자·분모 모두 difficulty로 가중한다. 쉬운 태스크를 다량 정시 완료해 어려운 태스크의 지각을 희석하지 못하게 한다. difficulty가 1~5 NOT NULL이라 대상이 1건이어도 분모가 0이 되지 않는다.

**difficulty_rate — 이행 난이도 비중**

- 분자는 기간 내 완료 **전체**의 난이도 합이다(due_at 유무와 무관).
- 분모는 분자 + **마감 지난 미완료**의 난이도 합이다. 미이행으로 계상하는 조건은 셋이 모두 참일 때다 — completed_at IS NULL · due_at IS NOT NULL · **due_at < now()**.
- 여기에 기간 클램프가 걸린다: 마감의 로컬 일자가 [p_from, day_max] 안이어야 한다. **기간 밖의 해묵은 연체가 이번 기간 점수를 지배하지 않게 하는 장치**이며 v5 계획 이행률의 클램프를 그대로 승계했다.
- **due_at이 오늘이어도 시각이 지나지 않았으면 미이행이 아니다** — 마감을 시각으로 옮긴 것이 여기서도 판정을 바꾼다.

**log_rate — 기록 충실도**

- v5와 산식이 완전히 같다. 다만 항목 집계 CTE에서 **categories 조인이 삭제됐다** — 조인의 유일한 목적이 productivity_weight였고 그 축이 폐기됐다. work_log_entries.category_id가 NOT NULL + FK라 그 INNER JOIN이 1:1 무손실이었으므로 항목 수는 변하지 않는다.

**태스크 계열 2축은 기간 단일값이다.** due_rate·difficulty_rate는 base CTE에서 cross join으로 붙어 **일자별 행에도 같은 기간 값이 broadcast**된다. 일자별로 다시 쪼개지 않으며, 이것이 0670이 member_summary의 by_day에 두 값을 그대로 실을 수 있었던 근거다.

### 표본 게이트·재정규화·등급

```
score = NULL                                    IF logged_slots < 4      -- 표본 부족 게이트
      = round( least(100, greatest(0,
          100 × ( coalesce(45 × due_rate, 0)
                + coalesce(30 × log_rate, 0)
                + coalesce(25 × difficulty_rate, 0) )
              ÷ nullif( (due_rate        is null ? 0 : 45)
                      + (log_rate        is null ? 0 : 30)
                      + (difficulty_rate is null ? 0 : 25), 0)          -- 재정규화
        )), 1 )

grade = 'A' if score >= app_settings.grade_a_min (85)
        'B' if score >= grade_b_min (70)
        'C' if score >= grade_c_min (55)
        'D' otherwise ;   score가 NULL이면 grade도 NULL
```

- **재정규화가 없으면 NULL 성분이 감점이 된다** — 마감 시각 없는 태스크만 가진 사람이 납기 준수율 0점을 받는다. 가용 가중치로 나눠 존재하는 축만으로 100점 만점을 재구성한다.
- **가능한 재정규화 분모는 {100, 55, 30} 3종뿐이며 근거가 함수 본문 주석에 적혀 있다.**
  - log_rate(30)는 score를 내는 상황에서 절대 NULL이 아니다 — total_slots = 0이면 logged_slots = 0 < 4라 게이트가 먼저 끊는다. 즉 분모는 항상 30을 포함한다.
  - due_rate(45)가 살아 있으면 difficulty_rate(25)도 반드시 살아 있다 — due 대상 1건 = 기간 내 완료 1건 이상 = difficulty 분자 > 0. **축3만 NULL인 조합은 존재하지 않는다.**
  - 따라서 조합은 30+45+25 = 100, 30+25 = 55, 30 셋이다.
- **표본 부족 게이트는 기록 슬롯 4개 미만**이다. 하루 두 시간 기록한 사람에게 등급을 매기면 표본 오차가 등급 폭보다 커진다.
- 컷오프는 app_settings 단일 행에서 읽고 행이 없으면 85/70/55로 폴백한다.
- occupied_minutes = logged_slots × 30, concurrency = 항목 수 ÷ logged_slots(표시 전용, 성분이 아니다 · logged_slots = 0이면 NULL).
- 합계 행은 WHERE가 아니라 **HAVING exists 절**로 걸러 프로필이 없는 대상에게 0으로 채워진 유령 합계 행이 남지 않게 한다.

### 라이브 실행 검산 (2026-08-01)

팀원1 본인 조회 · 2026-07-27~31 구간.

| day | score | grade | log_rate | due_rate | difficulty_rate | logged | skipped | total | occupied | concurrency |
|---|---|---|---|---|---|---|---|---|---|---|
| 07-27 | 43.3 | D | 0.93333 | 0.0 | 0.61111 | 14 | 1 | 15 | 420 | 1.0 |
| 07-30 | **null** | **null** | 0.06250 | 0.0 | 0.61111 | 1 | 0 | 16 | 30 | 1.0 |
| 07-31 | **null** | **null** | 0.0 | 0.0 | 0.61111 | 0 | 0 | 16 | 0 | **null** |
| 합계(day = NULL) | **32.0** | D | 0.55844 | 0.0 | 0.61111 | 43 | 3 | 77 | 1290 | 1.0 |

- 07-27 검산: 100 × (45×0 + 30×0.93333 + 25×0.61111) ÷ 100 = 43.28 → **43.3** ✓
- 합계 검산: 30×0.55844 + 25×0.61111 = 32.03 → **32.0** ✓ (합계는 재계산이지 일자 평균이 아니다)
- 07-30은 logged_slots 1 < 4라 게이트에 걸려 score·grade가 NULL ✓
- difficulty_rate가 전 일자에 동일(0.61111) — **기간 단일값 broadcast 확인** ✓
- 라이브 due_rate가 전 계정 0인 것은 0630 백필 due_at을 0631이 당일 18:00으로 옮긴 결과와 정합한다 — 준수 판정(completed_at ≤ due_at)을 만족하는 완료 태스크가 아직 0건이다([10_migrations_seed.md](./10_migrations_seed.md)).

**호출자는 셋뿐이다** — public.calc_efficiency(본인 래퍼) · public.team_overview · public.member_summary.

---

## 보조 집계·조회 함수 4종 (invoker 3 · definer 1)

| 함수 | 반환 | 내용 |
|------|------|------|
| stats_category_minutes(p_from, p_to) | TABLE 5 | category_id · category_name · color · total_minutes(**투입 분**) · occupied_minutes(**점유 분**). 근무 외 슬롯도 포함한다 |
| stats_task_minutes(p_task_id, p_from, p_to) | TABLE **3** | task_id · title · total_minutes(**투입 분** — 놓인 슬롯 수 × 30). 기간 인자를 생략하면 전 기간이며, 기간 밖 항목만 가진 태스크는 제외된다 |
| task_promotion_chain(p_task_id) | TABLE **7** | depth · task_id · task_title · task_status · spawned_issue_id · spawned_issue_content · spawned_issue_created_at |
| **user_allocation_totals(p_user_ids uuid[])** | TABLE **2** | user_id · total_pct — 인당 **교차 프로젝트 활성 투입률 합계**. left_at IS NULL만 세고 CLOSED·보관 프로젝트 투입은 뺀다. **STABLE · security definer** |

- 앞의 셋은 invoker다 — 본인 또는 가시 범위 데이터만 읽으므로 RLS가 그대로 옳은 답을 낸다.
- **user_allocation_totals만 definer다**(0731): 비admin PM에게 타 프로젝트의 project_members 행이 RLS로 보이지 않아 클라이언트 합산이 부분값이 되고, 부분값 경고는 "없다"와 구별되지 않아 오판을 만든다. 대신 **반환을 집계 수치 2컬럼으로 한정**해 어떤 프로젝트에 얼마로 투입됐는지는 노출하지 않는다(private 헬퍼의 "행 내용을 반환하지 않는다" 논증과 같은 계약). **권한 검사가 없어** 임의 uuid 배열로 사내 누구의 합계든 조회할 수 있으며, 반환이 총합 정수 하나뿐이라 열람 경계 침해로 보지 않았다는 판단이다.
- **stats_task_minutes의 allocated_minutes는 0630에서 사라졌다** — 배분 투입 분 축의 폐기와 함께 반환이 4컬럼에서 3컬럼으로 줄었다. 시간 축은 이제 투입 분·점유 분 둘뿐이다([03_work_logs.md](./03_work_logs.md)).
- **task_promotion_chain(0660)은 승격 계보를 거슬러 올라간다**: task_issues.promoted_task_id 링크를 재귀 CTE(상한 32단)로 따라가 depth 0 = 사슬의 근원, depth N = 인자로 준 태스크로 정렬해 준다. spawned_issue_* 는 그 행의 태스크에서 발생해 다음 행의 태스크를 만든 이슈이므로 **마지막 행은 항상 NULL**이다. **definer로 두지 않은 이유는 권한 밖 태스크 제목이 계보를 통해 새어 나가기 때문**이다(0660 주석). 반환 컬럼명은 후속 마이그레이션 task_promotion_chain_rename_spawned_issue에서 지금 형태가 됐다([04_tasks.md](./04_tasks.md)).
- **0640이 앱 미호출 6종(dashboard_today · week_grid · wbs_tree · copy_previous_slot · set_daily_schedule · my_access_history)을 모두 제거했다.** 그 결과 **남은 호출형 29종을 앱이 전부 호출한다** — 죽은 RPC 노출면이 0이며 0730·0731이 더한 4종·0760이 더한 5종·0780의 project_workload도 전부 호출부를 갖는다. 다만 **RPC 호출 표면의 정본은 [../06_api/README.md](../06_api/README.md)** 이며, 본 문서가 고정하는 것은 함수 전수 71종과 definer 47종의 분류다.

---

## private 헬퍼 12종 (security definer)

**팀 축 5종**

| 함수 | 반환 | 내용 |
|------|------|------|
| is_admin() | boolean | **`profiles.is_admin OR profiles.is_sys_admin`**(0860 — sys_admin ⊃ admin). **전역 admin 판정의 유일한 구현이며 포함관계도 여기 한 곳에서만 정의된다** — admin 축 RLS 37정책·헬퍼·RPC가 전부 이 함수를 경유하므로 정책을 하나도 고치지 않고 sys_admin에게 admin 권한 전체가 열렸다 |
| my_team_ids() | SETOF uuid | 내가 속한 팀 id 집합 |
| led_team_ids() | SETOF uuid | 내가 LEADER인 팀 id 집합 |
| shares_team(p_user_id) | boolean | 대상이 나와 같은 팀에 있는지 |
| is_my_member(p_user_id) | boolean | **is_admin() OR 대상이 내가 리딩하는 팀에 있는지** — admin ⊃ leader의 단일 구현처 |

**프로젝트 축 7종**(0710 · 0750 · D-30·D-31)

| 함수 | 반환 | 내용 |
|------|------|------|
| my_project_ids() | SETOF uuid | 내가 현재 투입 중(left_at IS NULL)인 프로젝트 id 집합 — projects_select·tasks_select의 기본 축 |
| led_project_ids() | SETOF uuid | 내가 PM 또는 PL인(철수 전) 프로젝트 id 집합 — 태스크·링크 편집권의 프로젝트 축. **admin 분기를 담지 않는다**(led_team_ids 선례 — admin은 정책에서 OR로 명시) |
| is_project_manager(p_project_id) | boolean | 내가 그 프로젝트의 활성 PM인지 — 투입·철수 권한 판정의 원자 |
| is_project_member(p_project_id, p_user_id) | boolean | 지정 사용자가 그 프로젝트의 현재 멤버인지 — tasks_insert·tasks_column_guard의 담당자 검증용 |
| can_write_project(p_project_id) | boolean | **is_admin() OR is_project_manager()** — admin 우회를 안에 담는다(is_my_member 선례) |
| led_member_project_ids() | SETOF uuid | 내 리딩 팀 소속원이 참여한 프로젝트 id 집합 — **팀장 읽기 가시성 전용**이며 쓰기 정책에는 쓰이지 않는다 |

- 열한 종 다 STABLE · definer · SET search_path = '' 이며 authenticated에만 EXECUTE가 부여돼 있다(public·anon revoke). 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다 — **이 헬퍼가 행을 반환하도록 확장하면 재귀 차단의 안전 논증이 깨지므로 금지한다.**
- **is_my_member 하나를 고치면 팀 확장 범위 전체가, can_write_project 하나를 고치면 투입·철수 권한 전체가 움직인다** — 두 지점이 변경 영향 반경이 가장 넓다.
- **led_member_project_ids만 left_at을 보지 않는다.** 철수한 팀원이 있던 프로젝트도 팀장에게 계속 보인다 — 과거 맥락 열람이 목적이라 의도된 동작이지만 다른 다섯과 조건이 다르다.

---

## 팀 집계 함수 3종 (security definer · memo 미유출 · 감사 기록)

| 함수 | 반환 | 감사 | 내용 |
|------|------|:----:|------|
| team_overview(p_team_id, p_from, p_to) | TABLE 11 | 팀원 **1인당 1행**(뷰어 자신 제외) | 리더·admin 검증 → 팀원별 코어 합계 행 + 미완료·지연 태스크 수 + OPEN 이슈 수 + 오늘 휴가 여부. 기간 인자는 0620이 더한 선택 인자이며 **한쪽만 주면 거부**한다. 생략 시 구성원별 로컬 당월 1일~오늘 |
| member_summary(p_user_id, p_from, p_to, p_scope) | jsonb | 타인 열람 시 1행 | jsonb **5키 고정** — period · totals · by_day · by_category · by_task. **memo 키를 두지 않는다**. skipped 축은 코어 값을 그대로 싣는다 |
| member_task_entries(p_task_id, p_from, p_to) | TABLE 6 | 타인 열람 시 1행 | 태스크 1건의 투입 내역(day · logged_at · category_id · category_name · color · engaged_minutes = 30 고정). skipped = false만, memo 미반환 |

**두 성질을 명시적으로 강제한다.**

1. **memo가 반환 타입에 없다** — 정책을 넓히지 않은 것과 반환 타입에서 뺀 것이 이중으로 겹친다. member_summary의 jsonb 5키 고정이 특히 강한 형태다(키를 더하려면 함수를 고쳐야 한다). 라이브 반환을 전수 확인해 어느 키에도 memo가 없음을 재검증했다.
2. **감사 행을 남긴다** — team_access_logs에 INSERT 정책이 없어 세션이 위조·삭제할 수 없다. **본인 조회는 감사를 남기지 않는다** — member_summary·member_task_entries는 대상이 뷰어 자신이 아닐 때만 INSERT하고, team_overview는 뷰어 자신을 제외한 팀원 수만큼(N−1행) 남긴다. calc_efficiency(본인 래퍼)와 invoker인 task_promotion_chain은 감사를 남기지 않는다.

**team_overview의 반환 11컬럼**: user_id · display_name · logged_slots · total_slots · log_rate · score · grade · open_task_count · overdue_task_count · open_issue_count · on_leave_today. 0640에서 12 → 11로 줄었다(구현된 적 없는 avatar_url 제거 · 반환 타입 변경이라 DROP 후 재생성 + grant 재부여).

- **overdue_task_count의 판정은 status <> 'DONE' AND due_at IS NOT NULL AND due_at < now()** 다 — 오늘 마감이라도 시각 전이면 지연이 아니다.
- 반환 행에는 **뷰어 자신도 포함**된다(감사 행만 제외한다).
- 게이트 순서: auth.unauthenticated(28000) → 기간 인자 한쪽만 준 경우 common.validation_failed → 기간 365일 상한 efficiency.invalid_period → 팀 존재 common.not_found → 리더·admin이 아니면 team.not_leader.

**member_summary의 by_day가 0670에서 넓어졌다.** 종전 by_day는 log_rate 계열만 실었으나, 코어가 이미 모든 날에 대해 계산해 둔 값을 노출만 하도록 바꿔 **score · grade · due_rate · difficulty_rate 4키를 더했다** — 새 산식이 아니라 기존 계산값의 노출이라 계산 로직 변경이 없다. 효율 화면에서 admin이 전 구성원, 리더가 팀원의 일자별 점수 추이를 보기 위한 변경이다.

| 키 | 구조 |
|----|------|
| period | {from, to} |
| totals | {logged_slots, skipped_slots, total_slots, occupied_minutes, concurrency, log_rate, due_rate, difficulty_rate, score, grade} — 코어의 day IS NULL 행. 없으면 {} |
| by_day[] | {day, logged_slots, skipped_slots, total_slots, occupied_minutes, log_rate, entry_count, **score, grade, due_rate, difficulty_rate**} (day ASC). entry_count는 별도 CTE에서 오며 **건너뜀 슬롯도 포함**해 코어의 항목 수와 축이 다르다 |
| by_category[] | {category_id, name, color, minutes, share} (minutes DESC) — minutes = count(distinct work_log_id) × 30, skipped = false만 |
| by_task[] | {task_id, title, status, actual_minutes} (actual_minutes DESC) |

- **by_day의 due_rate·difficulty_rate는 기간 단일값이 일자마다 반복 실린 것**이다(코어의 broadcast). 일자별로 다시 쪼갠 값이 아니다.
- 게이트 순서: auth.unauthenticated → 기간 검증(NULL·역전·365일 초과 → efficiency.invalid_period) → 대상이 내 관할이 아니면 team.not_leader → 대상 timezone 부재 시 common.not_found → 그다음 감사 INSERT.

**my_access_history()는 0640에서 제거됐다** — team_access_logs의 유일한 읽기 경로였고 코드·DB 양측 참조가 0건으로 재확인돼 삭제됐다. 이로써 team_access_logs는 감사 전용(write-only) 인프라로 확정됐다 — 기록 경로(이 절의 definer 3종)만 있고 조회 경로는 없다([12_teams.md](./12_teams.md)).

**초입 검증**: 셋 다 auth.uid()가 NULL이면 auth.unauthenticated(28000)로 끊고, 리더·admin 여부를 team.not_leader로, 대상 존재를 common.not_found로 검사한다. 기간 검증은 efficiency.invalid_period다.

---

## 트리거 함수 25종

### 공통·자동화 3종 (invoker)

| 함수 | 부착 | 내용 |
|------|------|------|
| set_updated_at | 16테이블 BEFORE UPDATE | new.updated_at := now() |
| sync_completed_at | tasks BEFORE I/U | DONE 진입 → now() · DONE 유지 → 기존 값 · DONE 이탈 → NULL |
| auto_start_task | work_log_entries AFTER I/U OF task_id | 연결된 태스크가 BACKLOG·TODO면 IN_PROGRESS로 전이 + sort_key를 IN_PROGRESS 맨 뒤로 |

### 가드 14종

| 함수 | definer | 부착 | 내용 | 에러 |
|------|:-------:|------|------|------|
| tasks_column_guard | ✗ | tasks BEFORE I/U | INSERT는 담당자 팀 소속 검증(+ 프로젝트가 지정되면 발행자가 그 PM/PL·admin인지와 담당자가 그 프로젝트 멤버인지 2검사), UPDATE는 **11컬럼 잠금**(difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id · project_id · **milestone_id**). team_id 변경은 admin 전용이고 **project_id 변경은 admin 또는 old·new 중 non-null인 프로젝트 전부의 PM/PL**이며 배정 시 담당자 투입 여부를 함께 본다. 판정 기준은 변경 전 축(OLD.team_id · OLD.project_id)이며 auth.uid()가 NULL이면 우회. **2026-08-02 개정 — 종전 잠금은 9컬럼이었고 프로젝트 분기가 없었다. 같은 날 0770이 milestone_id를 더해 11컬럼이 됐다** | team.not_member · team.field_locked · **project.field_locked** · **project.not_member** |
| **documents_column_guard** | ✗ | documents BEFORE UPDATE | doc_no·project_id는 발급 후 불변. current_version_id(정본 포인터)는 GUC(app.doc_version_sync = '1') 신호를 세운 RPC 경로만 통과 — RPC는 갱신 직후 신호를 '0'으로 되돌린다(트랜잭션 내 잔존 신호로 후속 직접 UPDATE가 통과하는 결함을 실측으로 잡아 수정했다). auth.uid()가 NULL이면 우회 | document.field_locked |
| **tasks_milestone_guard** | **✔** | tasks BEFORE I/U OF milestone_id, project_id | 마일스톤 존재 확인 후 **태스크와 마일스톤의 project_id 일치를 강제**한다. 마일스톤이 걸린 태스크를 다른 프로젝트로 옮기는 경로도 같은 가드가 막는다(UPDATE OF에 project_id 포함). definer인 이유는 RLS로 가려진 마일스톤의 존재·소속 오판 방지 | common.not_found(P0002) · **project.milestone_mismatch** |
| **checklist_document_guard** | **✔** | project_checklist_items BEFORE I/U OF document_id, project_id | 연결 문서 존재 확인 후 **항목과 문서의 project_id 일치를 강제**한다(0790). document_id NULL은 통과(연결 해제 허용). definer인 이유는 tasks_milestone_guard와 같다 — RLS로 가려진 문서의 존재·소속 오판 방지 | common.not_found(P0002) · **project.checklist_mismatch** |
| **projects_column_guard** | ✗ | projects BEFORE UPDATE | code · manager_id · status · archived_at 중 하나라도 바뀌면 admin인지 검사한다. RLS UPDATE 정책은 행 단위라 컬럼을 못 가르므로 트리거가 가른다(tasks_column_guard 선례). auth.uid()가 NULL이면 우회 | project.field_locked |
| **tasks_project_link_guard** | **✔** | tasks BEFORE UPDATE OF project_id (WHEN 값이 실제로 바뀔 때) | 그 태스크에 걸린 링크의 반대쪽 태스크와 project_id가 달라지면 **변경 자체를 거부**한다. task_links_guard가 링크 쪽 쓰기만 보므로 태스크 쪽 이동 경로에 생기는 구멍을 막는다. 링크 자동 삭제가 아니라 차단인 이유는 의존관계 정리가 계획 행위이기 때문 | board.link_cross_project |
| tasks_hierarchy_guard | **✔** | tasks BEFORE I/U OF parent_id | 자기 참조 거부 · 재귀 CTE(상한 16) 순환 판정 · 조상+후손 깊이 합이 2를 넘으면 거부(3단계 상한) | board.invalid_hierarchy |
| task_issues_guard | ✗ | task_issues BEFORE U | 허용 컬럼을 status·resolved_at·promoted_task_id·resolution + user_id로 한정 · content 불변 · resolution 1회 · 재오픈 거부 · resolved_by 강제 · user_id 변경은 관할 리더·admin만 | task.issue_content_immutable · task.issue_resolution_immutable · team.field_locked |
| **task_links_guard** | **✔** | task_links BEFORE I / U OF source_id, target_id | 양쪽 태스크 존재 확인 · **같은 프로젝트 강제**(is distinct from이 NULL-safe라 양쪽 미배정이면 허용) · 재귀 탐색(상한 64) 순환 판정. **61종 중 유일하게 search_path = public, pg_temp다**. **2026-08-02 개정 — 종전에는 같은 팀을 강제하고 board.link_cross_team을 던졌으며, 존재 검사를 team_id NOT NULL이 겸했다**(project_id는 정당하게 NULL일 수 있어 존재 검사를 분리했다) | common.not_found(P0002) · **board.link_cross_project** · board.link_cycle |
| profiles_admin_guard | **✔** | profiles BEFORE U OF is_admin | **sys_admin 세션이 아니면** is_admin 변경 거부(0860 개정 — 0300 원본은 admin 세션이었다. admin 계정 관리는 sys_admin 전용) | **team.not_sys_admin** |
| profiles_last_admin_guard | **✔** | profiles BEFORE U OF is_admin | **`is_admin OR is_sys_admin` 보유자가 1명뿐일 때** 강등 거부(0860 개정 — 지키는 불변식은 "운영 권한 보유자 ≥ 1"이고 sys_admin이 그 권한을 전부 갖는다) | team.last_admin_protected |
| **profiles_is_sys_admin_guard** | **✔** | profiles BEFORE U OF is_sys_admin | **sys_admin 세션이 아니면** is_sys_admin 변경 거부(0800 신설 → 0840 admin 이관 → **0860 sys_admin 복원**) | **team.not_sys_admin** |
| **profiles_last_sys_admin_guard** | **✔** | profiles BEFORE U OF is_sys_admin | **0860 신설** — 마지막 sys_admin의 회수 거부(sys_admin 0명 = admin·sys_admin 발급 경로 영구 잠금) | team.last_admin_protected |
| work_log_entries_limit_guard | ✗ | work_log_entries BEFORE INSERT | 건너뜀 슬롯에 항목 추가 거부. **항목 수 상한 검사는 없다 — 이름과 동작이 어긋난다** | log.entry_on_skipped_slot |
| team_members_delete_guard | **✔** | team_members BEFORE DELETE | 팀이 이미 사라졌으면 통과(CASCADE 경로). 그 팀에서 담당한 미완료 태스크가 있으면 제명 거부 | team.member_has_tasks |
| notifications_column_guard | ✗ | notifications BEFORE UPDATE | id·user_id·kind·actor_id·task_id·title·body·link_path·dedupe_key·item_count·created_at **11컬럼** 변경 거부 → 사용자가 쓸 수 있는 것은 read_at·snooze_until 2컬럼. app.notify_writer = '1'이면 면제 | notification.field_locked |

**라이브 실효성 검증(2026-08-01 · 전 시도 롤백)**: 격자 밖 슬롯 · 슬롯 중복 · 건너뜀 슬롯 항목 · 자기 링크 · 링크 쌍 중복 · 교차 팀 링크 · 순환 링크 · 이슈 content 변경 · 알림 title 변경 · 미완료 태스크 보유 팀원 제명 · app_settings 2행 삽입 — **11개 시도 전부 거부**됨을 확인했다. 그중 **교차 팀 링크 항목은 2026-08-02 이후 성립하지 않는다** — 경계가 프로젝트로 바뀌어 같은 프로젝트(또는 양쪽 미배정)의 서로 다른 팀 태스크는 이제 연결된다.

**프로젝트 축 가드 검증(2026-08-02 · Phase 1 적용 직후)**: 팀원 세션의 project_id 변경 → **team.field_locked 실측**(잠금 10컬럼 반영 확인) · 기존 링크(양쪽 project_id NULL)의 유효성 유지 · 서로 다른 프로젝트 태스크 간 링크 → board.link_cross_project · 링크 걸린 태스크 한쪽만 프로젝트 배정 → 변경 차단. 네 항목은 마이그레이션 헤더가 명시한 적용 직후 검증 목록이며 **4계정 실브라우저 + DB 행 대조로 확인됐다**.

**체크리스트 가드 검증(2026-08-02 · Phase 3-W2 적용 직후)**: 타 프로젝트 문서를 항목에 연결 시도 → **project.checklist_mismatch 실측 발화**(트랜잭션 내 임시 프로젝트·문서 생성 후 UPDATE 시도 — 예외로 전체 롤백해 흔적 없음).

### 이력 1종

**task_activity_log**(definer)가 tasks AFTER INSERT / AFTER UPDATE OF **4컬럼**(status · user_id · due_at · difficulty), task_issues AFTER INSERT / AFTER UPDATE OF status·promoted_task_id 네 자리에 붙어 task_activities에 이력을 남기는 **유일한 경로**다. tasks에서는 CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · DIFFICULTY_CHANGED를, task_issues에서는 ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE(promoted_task_id NULL → 값 전이)를 기록한다.

- 0630 ④가 감시 컬럼을 due_date → due_at으로 재부착하고 estimated_minutes를 감시에서 뺐다. 그 결과 **ESTIMATE_CHANGED는 발화 경로가 없는 죽은 enum 라벨**이 됐다(라이브 분포 0건).

### 알림 8종 (전부 definer)

| 함수 | 부착 | 내용 |
|------|------|------|
| notify_task_activity | task_activities AFTER INSERT | kind 5종만 처리(CREATED·PROMOTED_FROM_ISSUE → TASK_ASSIGNED, ASSIGNED → TASK_ASSIGNED + TASK_UNASSIGNED, DUE_DATE_CHANGED, STATUS_CHANGED). **app.notify_suppress_task_axis = '1'이면 전체 스킵**(인수인계용). DIFFICULTY_CHANGED는 무알림 |
| notify_task_issue | task_issues AFTER I / AFTER U OF status | INSERT는 담당자 + 관할 팀 LEADER 전원(담당자 제외)에게 ISSUE_REPORTED, OPEN → RESOLVED 전이는 보고자에게 ISSUE_RESOLVED |
| notify_task_comment | task_comments AFTER INSERT | 담당자 ∪ 같은 태스크 선행 댓글 작성자. dedupe_key로 코얼레싱 |
| notify_task_attachment | task_attachments AFTER INSERT | 담당자에게 ATTACHMENT_ADDED. dedupe_key로 코얼레싱 |
| notify_team_member | team_members AFTER I / U OF role / D | INSERT는 본인 TEAM_ASSIGNED + 팀 LEADER 전원 TEAM_MEMBER_JOINED, DELETE는 TEAM_REMOVED, UPDATE는 role이 실제로 바뀐 경우만 ROLE_CHANGED. 팀이 CASCADE로 사라져 이름을 못 읽으면 무발송 |
| notify_leave_inserted | leaves AFTER INSERT **STATEMENT** | transition table을 사용자별로 집계(min·max 일자)해 관할 LEADER에게 LEAVE_REGISTERED 1건 |
| notify_leave_updated | leaves AFTER UPDATE **STATEMENT** | 같은 방식으로 LEAVE_REGISTERED |
| notify_leave_deleted | leaves AFTER DELETE **STATEMENT** | LEAVE_CANCELED |

발화는 전부 private.push_notification을 거친다. 상세 계약은 [13_notifications.md](./13_notifications.md)가 정본이다.

---

## 트리거 48개 전수

**분해: set_updated_at 17 + 가드 14 + 자동화 2 + 이력 4 + 알림 11 = 48.**

| 부류 | 수 | 트리거 |
|------|:--:|--------|
| set_updated_at | **17** | ai_summaries · app_settings · categories · daily_work_schedules · **documents** · leaves · mail_settings · notification_settings · notifications · profiles · **project_checklist_items** · **project_milestones** · **projects** · tasks · teams · work_log_entries · work_logs 각 1개(BEFORE UPDATE · ROW) |
| 가드 | **14** | **checklist_document_guard** · **documents_column_guard** · notifications_column_guard · profiles_admin_guard · profiles_last_admin_guard · **projects_column_guard** · task_issues_guard · **task_links_guard_trg** · tasks_column_guard · tasks_hierarchy_guard · **tasks_milestone_guard** · **tasks_project_link_guard** · team_members_delete_guard · work_log_entries_limit_guard |
| 자동화 | **2** | tasks_sync_completed_at · work_log_entries_auto_start_task |
| 이력 | **4** | tasks_activity_log_insert · tasks_activity_log_update · task_issues_activity_log_insert · task_issues_activity_log_update |
| 알림 | **11** | task_activities_notify_insert 1 · task_attachments_notify_insert 1 · task_comments_notify_insert 1 · task_issues_notify_insert/update 2 · team_members_notify_insert/update/delete 3 · leaves_notify_insert/update/delete 3 |

- **set_updated_at 17개는 updated_at 컬럼 보유 테이블 17개와 정확히 1:1이다.** 미보유 **13개**(ai_usage_logs · **document_access_logs** · **document_versions** · holidays · mail_logs · **project_members** · task_activities · task_attachments · task_comments · task_issues · **task_links** · team_access_logs · team_members)에는 부착이 없다. 17 + 13 = **30**으로 전 테이블을 남김없이 분류한다.
- **테이블별 트리거 수**: tasks **8** · task_issues 5 · leaves 4 · team_members 4 · profiles 3 · work_log_entries 3 · notifications 2 · **projects 2** · **documents 2** · **project_checklist_items 2** · ai_summaries·app_settings·categories·daily_work_schedules·mail_settings·notification_settings·**project_milestones**·task_activities·task_attachments·task_comments·task_links·teams·work_logs 각 1(13테이블) · **트리거가 0개인 테이블 7종**(ai_usage_logs · **document_access_logs** · **document_versions** · holidays · mail_logs · **project_members** · team_access_logs). 8+5+4+4+3+3+2+2+2+2+13 = **48** ✓
- **statement 트리거는 leaves의 알림 3종뿐이다.** 나머지 45개는 전부 ROW 트리거다.
- **UPDATE OF 컬럼 한정 트리거 7개**: profiles_admin_guard · profiles_last_admin_guard(is_admin) · tasks_activity_log_update(status, user_id, due_at, difficulty) · **tasks_project_link_guard(project_id · WHEN 절로 실제 변경만)** · task_issues_activity_log_update(status, promoted_task_id) · task_issues_notify_update(status) · team_members_notify_update(role). 여기에 **INSERT OR UPDATE OF 형태 5개**가 더 있다 — tasks_hierarchy_guard(parent_id) · task_links_guard_trg(source_id, target_id) · work_log_entries_auto_start_task(task_id) · **tasks_milestone_guard(milestone_id, project_id)** · **checklist_document_guard(document_id, project_id)**.
- **tasks의 트리거가 7 → 8이 됐다** — tasks_milestone_guard 1개가 붙었다(Phase 1의 tasks_project_link_guard에 이어 두 번째 증분). projects는 2개(set_updated_at · column_guard) · documents도 2개(같은 구성) · **project_checklist_items도 2개**(set_updated_at · checklist_document_guard) · project_milestones는 1개(set_updated_at)이고 **project_members·document_versions·document_access_logs는 0개**다 — 투입·철수 알림과 버전 상태 전이·감사 기록은 트리거가 아니라 RPC 본문이 수행한다.
- **auth 스키마에 커스텀 트리거가 0개다** — handle_new_user 류가 없다. profiles·notification_settings·mail_settings 행은 complete_onboarding 또는 시드·service role만 만든다.
- storage 스키마에는 Supabase 기본 트리거 4개가 있으나 이 프로젝트가 만든 것이 아니다.

---

## 앱 RPC 20종

| 함수 | definer | 내용 | 에러 |
|------|:-------:|------|------|
| complete_onboarding(p_display_name, p_timezone, p_work_start, p_work_end, p_disclosure_ack) | **✔** | profiles·notification_settings·mail_settings upsert + onboarded_at·disclosure_ack_at 기록. p_disclosure_ack이 true가 아니면 거부. 이후 관할 LEADER + admin 전원에게 MEMBER_ONBOARDED(겸직자는 배열로 중복 제외) | auth.unauthenticated · onb.disclosure_required |
| upsert_work_log(p_logged_at, p_skipped, p_entries) | ✗ | 30분 격자·보관 카테고리 선검증 → work_logs upsert → 항목 **전량 삭제 후 재삽입**. 반환은 슬롯 id | auth.unauthenticated · common.validation_failed · log.invalid_slot · log.category_archived |
| move_task(p_id, p_to_status, p_to_index) | ✗ | 이웃 sort_key 중간값 산출 → **1행만 UPDATE**. completed_at은 건드리지 않는다 | auth.unauthenticated · common.not_found |
| set_task_dates(p_id uuid, p_start date, p_due **timestamptz**) | ✗ | start_date·due_at을 한 UPDATE로 반영. **권한 판정은 tasks_column_guard가 전담**한다. 0630이 마감 인자를 date → timestamptz로 바꿨다 | auth.unauthenticated · common.not_found · board.invalid_date_range |
| add_subtask(p_parent_id, p_title, p_user_id) | ✗ | 부모의 team_id·담당자 상속, sort_key는 담당자 BACKLOG 맨 뒤. 깊이 검증은 조기 실패용이고 최종 판정은 tasks_hierarchy_guard | auth.unauthenticated · common.not_found · team.not_leader · board.invalid_hierarchy |
| reassign_task(p_task_id, p_new_user_id) | **✔** | 연결 항목의 task_id 해제 후 담당자 변경. 리더·admin 검증 + 인수자 팀 소속 검증이 권한 경계 | auth.unauthenticated · common.not_found · team.not_leader · team.not_member |
| promote_issue_to_task(p_issue_id) | ✗ | 같은 팀·같은 담당자로 태스크 생성 + promoted_task_id 기록. **이슈를 자동 RESOLVED로 바꾸지 않는다** | auth.unauthenticated · common.not_found · team.issue_already_promoted |
| set_leave(p_from, p_to, p_type, p_memo) | ✗ | 기간을 일자별 leaves 행으로 전개해 한 statement로 멱등 upsert. 반환은 전개 행 수 | auth.unauthenticated · log.leave_invalid_range · log.leave_range_too_long |
| delete_leave(p_from, p_to) | ✗ | 기간 내 본인 휴가 삭제, 삭제 행 수 반환 | auth.unauthenticated · log.leave_invalid_range |
| claim_ai_usage(p_kind, p_tokens) | ✗ | pg_advisory_xact_lock 후 사용자 시간대 오늘 건수 카운트 → 상한 미만이면 1행 INSERT하고 잔여 반환. **상한 폴백 20** | auth.unauthenticated · ai.daily_limit_exceeded |
| claim_mail_send(p_kind) | ✗ | 수신 마스터 확인 → 개인 축(사용자 시간대, 폴백 5) + 전역 축(서비스 시간대, 폴백 500) 판정. **판정만 하고 mail_logs INSERT는 service role이 한다** | auth.unauthenticated · mail.disabled · mail.daily_quota_exceeded |
| handover_user(p_from, p_to) | **✔** | admin 검증 → 인수자 적격(존재·본인 아님·이관 대상 태스크의 모든 팀에 소속) → work_log_entries.task_id 해제 → 태스크 축 알림 억제 GUC를 세운 채 tasks·task_issues 담당자 일괄 이관 → **프로젝트 멤버십 이관(퇴사자 철수 + 인수자 등재)** → **PM 승계**(manager_id 이전 + 인수자 role을 PM으로 승격) → HANDOVER_RECEIVED 1건. 반환 jsonb(task_count · issue_count · entry_unlinked · **project_count**). **2026-08-02 개정 — 태스크 0건일 때의 조기 반환을 제거했다**(PM인데 담당 태스크가 없는 퇴사자가 존재한다) | auth.unauthenticated · common.not_found · team.not_admin · team.handover_invalid_target · team.handover_target_not_member |
| **create_project(p_name, p_manager_id, p_client_name, p_start_date, p_end_date, p_description)** | ✗ | pg_advisory_xact_lock으로 연도별 채번을 직렬화 → 그 해 최대 순번 + 1로 P{YY}-{NNN} INSERT(연도는 KST) → **PM을 project_members에 PM 역할로 자동 등재**. 반환은 projects 행. **invoker이며 최종 강제는 projects_insert 정책(admin 전용)** | common.validation_failed(CHECK) · RLS 거부(42501 → 앱이 project.forbidden으로 정제) |
| **assign_project_member(p_project_id, p_user_id, p_role, p_allocation_pct)** | **✔** | can_write_project 검사 → 프로젝트 존재·CLOSED·보관 검사 → 대상 존재 검사 → ON CONFLICT upsert(**left_at을 비우고 철수 상태였을 때만 joined_at 갱신**) → 대상자 + admin 전원에게 PROJECT_ASSIGNED. definer인 이유는 push_notification 호출 | auth.unauthenticated · team.not_admin · common.not_found · project.closed |
| **remove_project_member(p_project_id, p_user_id)** | **✔** | can_write_project 검사 → 프로젝트 존재 검사 → **PM(manager_id) 본인이면 거부** → 활성 행의 left_at = now()(0행이면 not_found) → 대상자 + admin 전원에게 PROJECT_REMOVED | auth.unauthenticated · team.not_admin · common.not_found · project.manager_locked |
| **upsert_work_log 개정(0780)** | ✗ | 항목 jsonb에 project_id 키 — ③-2 직접 지정 검증(task 없는 항목 · my_project_ids 밖이면 project.not_member) · ⑥ task_id 있는 항목은 태스크의 project_id를 **서버가 강제 상속**(클라이언트 값 무시 · D6 스냅샷) | 기존 + project.not_member |
| **register_document(p_project_id, p_title, p_doc_type, p_requires_approval, p_is_deliverable)** | ✗ | 프로젝트 존재·CLOSED·보관 검사 → advisory xact lock으로 프로젝트·분류별 채번 직렬화 → {코드}-{분류}-{NNN} INSERT(납품 대상이면 승인 필수를 함께 세운다). 반환은 documents 행. **invoker이며 최종 강제는 documents_insert 정책**(VIEWER 제외 참여자) | common.not_found · project.closed · RLS 거부(42501 → 앱이 document.forbidden으로 정제) |
| **add_document_version(p_document_id, p_storage_path, p_file_name, p_file_size, p_mime_type, p_change_note, p_major)** | **✔** | can_author_project 검사 → 폐기 문서 거부 → advisory xact lock으로 문서별 버전 채번 직렬화(초판 1.0 · minor+1 · major+1) → INSERT → **승인 불필요 문서는 즉시 APPROVED + 구본 OBSOLETE + 정본 갱신**(GUC 신호를 세웠다 즉시 되돌린다). document_versions의 유일한 쓰기 경로 | auth.unauthenticated · common.not_found · document.archived · document.not_author |
| **request_document_review(p_version_id)** | **✔** | 업로더 본인(또는 admin) 검사 → DRAFT에서만 IN_REVIEW 전이 → 그 프로젝트의 활성 PM·PL(요청자 제외)에게 DOC_REVIEW_REQUESTED | auth.unauthenticated · common.not_found · document.not_author · document.invalid_transition |
| **review_document_version(p_version_id, p_approve, p_comment)** | **✔** | PM·PL·admin 검사 → IN_REVIEW에서만 전이 → **반려는 사유 필수** → 승인이면 APPROVED + 구본 OBSOLETE + 정본 갱신을 한 트랜잭션으로, 반려면 REJECTED → 업로더에게 DOC_APPROVED/DOC_REJECTED | auth.unauthenticated · common.not_found · team.not_admin · document.invalid_transition · document.comment_required |
| **log_document_access(p_version_id, p_action)** | **✔** | VIEW·DOWNLOAD 검증 → 버전 가시성(프로젝트 3축) 검사 → document_access_logs INSERT. **감사 원장의 유일한 기록 경로**이며 앱은 다운로드 서명 URL 발급 전에 이 함수를 먼저 부른다 | auth.unauthenticated · common.validation_failed · common.not_found |

- **원자성이 RPC를 두는 이유다**: 슬롯 전량 교체 · 기간 전개 upsert · 상한 카운트와 삽입 · 담당자 이관과 항목 해제는 전부 여러 문장이 한 트랜잭션에 묶여야 한다.
- **판정처를 하나로 둔다**: set_task_dates가 권한 분기를 갖지 않는 것, promote_issue_to_task가 이력을 직접 쓰지 않고 트리거에 맡기는 것, move_task가 completed_at을 건드리지 않는 것이 같은 원칙이다.
- **copy_previous_slot·set_daily_schedule은 0640에서 제거됐다** — 앱이 호출한 적이 없었고(copy_previous_slot은 memo 유실 버그까지 있었다), set_daily_schedule과 같은 로직은 클라이언트(daylog/src/lib/data/work-schedules.ts)가 직접 upsert로 구현하고 있었다.
- **claim_ai_usage의 라이브 본문과 리포지토리 파일이 어긋난다** — 파일(0530_rpc_ops.sql)은 폴백 10, 라이브는 20이다. 파일 없이 적용된 마이그레이션 0530_ai_daily_limit_20이 라이브를 20으로 덮었고 파일에 반영되지 않았다([10_migrations_seed.md](./10_migrations_seed.md)).
- **프로젝트 RPC 3종의 security 선택이 갈린 이유**: create_project는 정책이 이미 admin을 강제하므로 invoker로 두어 우회 경로를 늘리지 않았고, assign·remove는 authenticated 실행권이 없는 private.push_notification을 불러야 해 definer가 됐다(reassign_task 선례) — 그래서 **함수 첫머리의 can_write_project 검사가 최종 강제**다.
- **쓰기 RPC 20종 중 12종은 이번 실측에서 실행 검증하지 않았다** — 시그니처·EXECUTE 권한·definer 여부만 라이브에서 확인했다. 프로젝트 RPC 3종은 2026-08-02 Phase 1 검증에서(등록·투입·철수), **문서 RPC 5종은 같은 날 Phase 2 검증에서**(등록 채번 P26-001-DESIGN-001 · 버전 1.0/1.1/2.0 채번 · 즉시 정본 · 검토→승인→정본 전환 · 반려 사유 강제 · 감사 2행) 실브라우저 조작 ↔ DB 행 대조로 확인됐다. 실행 결과가 근거인 서술은 그 범위 안에서만 둔다.

---

## 관련 문서

- 효율 분모 입력(근무 window·제외 축) → [14_work_schedules_policy.md](./14_work_schedules_policy.md) · [01_profiles_settings.md](./01_profiles_settings.md) · [11_calendar.md](./11_calendar.md)
- 카테고리(v6에서 채점 입력이 아니다) → [02_categories.md](./02_categories.md)
- 시간 2축 정의 → [03_work_logs.md](./03_work_logs.md)
- 가드가 지키는 컬럼·계층·선후행 링크 → [04_tasks.md](./04_tasks.md)
- 알림 발화 계약 → [13_notifications.md](./13_notifications.md)
- RLS 정책 전수·헬퍼 소비처 → [08_rls_policies.md](./08_rls_policies.md)
- 함수를 만든 마이그레이션 → [10_migrations_seed.md](./10_migrations_seed.md)
- 앱 호출 RPC 표면 → [../06_api/README.md](../06_api/README.md)
- 에러 코드 전수 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
