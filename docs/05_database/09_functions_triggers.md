# 09_functions_triggers — 함수·트리거

> **대상**: DayLog — 함수 53종(public 44 + private 9) · security definer 29 · 트리거 38 · 효율 산식 v5 코어
> **작성일**: 2026-07-29
> **원천**: 라이브 Supabase 실측(2026-07-29 — pg_proc · pg_trigger · pg_proc.proacl 전수 조회, 함수 본문 md5 대조) · db_migration/0200_rls_helpers.sql · 0300_trigger_functions.sql · 0300_no_personal_tasks_guard_fix.sql · 0310_triggers.sql · 0310_team_members_delete_guard_fix.sql · 0400_efficiency.sql · 0410_stats_functions.sql · 0420_team_aggregates.sql · 0430_efficiency_skipped_slots_fix.sql · 0431_member_summary_skipped_axis_fix.sql · 0432_efficiency_v5_weighted_allocation.sql · 0500~0560 RPC · 0600~0602 알림 · 0610 · 0620

**집계는 DB에서 수행한다.** 효율 6축 산식의 유일한 정의처는 private.calc_efficiency_core이며, 본인 조회는 definer 래퍼 public.calc_efficiency가, 타인 조회는 팀 집계 definer 2종이 코어를 호출한다. 여기에 역할 판정 헬퍼, 상태 자동화·컬럼 가드 트리거, 알림 발화 트리거, 원자 연산 RPC가 더해진다.

**53종 전부 SET search_path = '' 를 갖는다**(예외 없음). 모든 객체 참조를 public. · private. · auth. 로 한정해 search_path 주입을 막는다.

---

## 함수 구성과 security 속성

| 구분 | 종수 | 목록 | definer |
|------|:----:|------|:-------:|
| private 헬퍼 | 5 | is_admin · is_my_member · led_team_ids · my_team_ids · shares_team | **5** |
| private 산출 코어 | 1 | calc_efficiency_core | **1** |
| private 알림 | 3 | push_notification · notify_person_label · notify_status_label | 2 |
| public 팀 집계 | 4 | team_overview · member_summary · member_task_entries · my_access_history | **4** |
| public 본인 효율 래퍼 | 1 | calc_efficiency | **1** |
| public 보조 집계 | 5 | stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree | 0 |
| public 앱 RPC | 14 | complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · handover_user | 3 |
| public 트리거 함수 | 20 | 아래 트리거 함수 절 참조 | **13** |

- public 44 = 트리거 함수 20 + 호출형 24(팀 집계 4 + 래퍼 1 + 보조 집계 5 + 앱 RPC 14). private 9 = 헬퍼 5 + 코어 1 + 알림 3.
- private 9종 중 **notify_status_label만 invoker**다 — 인자로 받은 문자열을 라벨로 바꿀 뿐 테이블을 읽지 않는다.
- 앱 RPC 14종 중 definer는 complete_onboarding · reassign_task · handover_user 3종이다.

### security definer 전수 29종

| 구분 | 수 | 목록 |
|------|:--:|------|
| private | **8** | calc_efficiency_core · is_admin · is_my_member · led_team_ids · my_team_ids · notify_person_label · push_notification · shares_team |
| public 호출형 | **8** | calc_efficiency · complete_onboarding · handover_user · member_summary · member_task_entries · my_access_history · reassign_task · team_overview |
| public 트리거 함수 | **13** | notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member · profiles_admin_guard · profiles_last_admin_guard · task_activity_log · tasks_hierarchy_guard · team_members_delete_guard |

8 + 8 + 13 = **29**이며 public 21 + private 8로도 같은 값이다.

**판정 기준은 "invoker면 판정이 틀리는가" 하나다.**

| definer 대상 | 근거 |
|--------------|------|
| private 헬퍼 5종 | team_members·profiles를 RLS 없이 읽어 **정책 재귀를 끊는다**. 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다 |
| calc_efficiency_core | 대상자의 work_logs·work_log_entries를 읽는데 그 행들은 소유자 본인에게만 열려 있다. invoker면 타인 조회가 에러 없이 **0으로 채워진 성분**을 낸다 — 조용히 틀린 값이 나오는 실패 양상이다 |
| calc_efficiency(래퍼) | 코어의 EXECUTE가 authenticated에서 회수돼 있어 invoker로는 코어를 호출할 수 없다(42501). **대상 지정 인자가 없어** definer로 두어도 타인을 고를 수 없다 |
| team_overview · member_summary | 코어를 호출해야 하고 감사 행을 정책 부재 테이블에 써야 한다. 반환에 memo가 없고 감사를 남기는 것이 안전성 근거다 |
| member_task_entries | 코어는 부르지 않지만 타인 소유 work_log_entries를 직접 읽어야 한다. invoker면 거부가 아니라 0행이 돌아와 "투입 없는 태스크"로 오독된다 |
| my_access_history | 열람자 표시명을 붙여야 하는데 profiles_select의 shares_team 축에 가려 타 팀 리더·admin이 0행으로 보인다 |
| push_notification · notify_person_label | notifications에 INSERT 정책이 없고, 라벨 해석이 profiles·team_members를 가로질러 읽는다 |
| tasks_hierarchy_guard | parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모가 될 수 있다(FK는 RLS를 우회한다). invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회된다 |
| profiles_admin_guard · profiles_last_admin_guard | 마지막 admin 판정이 **전역 COUNT**다. invoker면 다른 팀의 admin이 안 보여 오판한다 |
| team_members_delete_guard | 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어난다. invoker면 대상 tasks가 안 보여 가드가 조용히 통과한다 |
| task_activity_log | task_activities에 세션 INSERT 정책이 없다. 이력 행을 만들 유일한 경로다 |
| notify_* 8종 | notifications에 INSERT 정책이 없고 수신자 판정이 team_members를 가로질러 읽는다 |
| complete_onboarding | push_notification에 authenticated EXECUTE가 없어 invoker로는 MEMBER_ONBOARDED를 발화할 수 없다. 모든 쓰기 키가 auth.uid()에서 나와 승격이 범위를 넓히지 않는다 |
| reassign_task | work_log_entries가 본인 쓰기 정책만 가져 리더 세션으로는 팀원 항목의 task_id를 해제할 수 없다 |
| handover_user | 위와 같고, admin 권한으로 여러 사용자의 태스크·이슈를 한 트랜잭션에서 이관해야 한다 |

**invoker인 컬럼 가드 6종**: set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · task_issues_guard · work_log_entries_limit_guard. **notifications_column_guard도 invoker다** — 전부 OLD·NEW 튜플 비교나 본인 소유 행 조회만 해서 RLS 우회가 필요 없다.

### EXECUTE 권한 실측

| ACL 형태 | 함수 |
|----------|------|
| postgres만 | private: calc_efficiency_core · notify_person_label · notify_status_label · push_notification |
| postgres, authenticated | private: is_admin · is_my_member · led_team_ids · my_team_ids · shares_team |
| postgres, service_role만 (0601 하드닝) | notifications_column_guard · notify_leave_deleted · notify_leave_inserted · notify_leave_updated · notify_task_activity · notify_task_attachment · notify_task_comment · notify_task_issue · notify_team_member |
| postgres, authenticated, service_role (PUBLIC·anon 회수됨) | calc_efficiency · complete_onboarding · dashboard_today · handover_user · member_summary · member_task_entries · my_access_history · reassign_task · stats_category_minutes · stats_task_minutes · wbs_tree · week_grid |
| **PUBLIC 기본 grant 잔존(anon 포함)** | add_subtask · auto_start_task · claim_ai_usage · claim_mail_send · copy_previous_slot · delete_leave · move_task · profiles_admin_guard · profiles_last_admin_guard · promote_issue_to_task · set_daily_schedule · set_leave · set_task_dates · set_updated_at · sync_completed_at · task_activity_log · task_issues_guard · tasks_column_guard · tasks_hierarchy_guard · team_members_delete_guard · team_overview · upsert_work_log · work_log_entries_limit_guard |

- **calc_efficiency_core는 authenticated에 EXECUTE가 없다.** 세션이 코어를 직접 부를 수 없어야 대상 지정이 불가능해진다 — 래퍼가 definer일 수밖에 없는 이유이자 접근 통제의 축이다.
- **push_notification도 마찬가지다** — 세션이 알림을 만들 수 없다는 성질을 EXECUTE 회수와 INSERT 정책 부재가 이중으로 보장한다.
- **PUBLIC grant가 남은 함수들 중 트리거 함수는 반환형이 trigger라 직접 호출이 0A000으로 실패한다.** 0601이 알림 계열만 회수하고 0300 시대의 기존 함수는 "이 파일의 소유가 아니다"라며 남겼다.
- **team_overview는 anon EXECUTE가 열려 있다** — 0620이 시그니처를 (uuid)에서 (uuid, date, date)로 바꾸며 revoke·grant를 다시 걸지 않아 생긴 상태다. 함수 본문 첫 줄이 auth.uid() IS NULL을 28000으로 끊어 fail-closed이므로 실질 피해는 없으나, 0602가 complete_onboarding에 대해 같은 문제를 고친 선례가 있어 후속 정리 대상이다(잔여 목록의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)).

---

## 효율 산식 v5 — private.calc_efficiency_core

정의처는 db_migration/0432_efficiency_v5_weighted_allocation.sql이며, **라이브 함수 본문이 파일 정의와 정규화 md5까지 일치함을 실측 확인했다**(다만 라이브 소스에는 한국어 인라인 주석이 없다 — 적용 시 주석 제거본이 들어갔다).

시그니처는 (p_user_id uuid, p_from date, p_to date)이고 language sql · stable · security definer · search_path = '' 이며, **권한 판정을 하지 않는다** — 판정은 호출자 셋이 각자 한다.

**반환 14컬럼**: day(기간 합계 행은 NULL) · score · grade · log_rate · focus_rate · plan_rate · due_rate · estimate_rate · throughput_rate · logged_slots · skipped_slots · total_slots · occupied_minutes · concurrency.

출력은 일자별 행 + **기간 합계 행 1개**(day IS NULL)이며 정렬이 (day is null), day라 합계 행이 마지막에 온다.

### 분모 window (단일 정본)

1. **cfg** — profiles(timezone · work_start · work_end) + notification_settings(exclude_weekends · exclusions). 설정 행이 없으면 exclude_weekends = true, exclusions = 점심 12:30~13:30으로 폴백한다.
2. **bounds** — from_utc = 대상자 시간대의 p_from 0시, to_utc = p_to 다음 날 0시, **day_max = least(p_to, 대상자 시간대 오늘)**. 미래 일자는 분모에 들어가지 않는다.
3. **day_win** — 그날 daily_work_schedules 행이 있으면 그 window, 없으면 profiles 기본 window.
4. **day_slots** — window를 30분 격자로 스냅해 전개한 뒤 다음을 뺀다.
   - exclude_weekends이고 isodow가 6·7인 날
   - holidays에 그 날짜가 있는 날
   - leaves가 FULL인 날 전체
   - exclusions 구간에 걸린 슬롯
   - 반차 — HALF_AM은 점심 시작 이전 슬롯, HALF_PM은 점심 종료 이후 슬롯. 점심 구간은 window 중앙점을 포함하는 exclusion이며 없으면 중앙점을 30분 내림한다
5. **total_slots = 가용 슬롯 − 건너뜀 슬롯**. 건너뜀 수는 skipped_slots로 함께 반환한다.

**정의처는 이 함수 하나다.** 크론 경로만 예외인데, 세션이 없어 이 함수를 쓸 수 없어 애플리케이션의 슬롯 산출 모듈이 같은 규칙을 복제한다 — 같은 규칙의 구현이 둘이라는 점을 한계로 등재한다.

### 6축 성분 (가중 합 100)

| 축 | 가중 | 분자 ÷ 분모 | 모집단 0 |
|----|:----:|------------|----------|
| log_rate 기록 충실도 | **15** | logged_slots ÷ total_slots | total = 0이면 NULL |
| focus_rate 업무 집중 비중 | **15** | Σ(슬롯별 카테고리 productivity_weight 평균) ÷ logged_slots — **슬롯 균등 평균**(배분 축이 아니다) | logged = 0이면 NULL |
| plan_rate 계획 이행률 | **22** | 완료 수 ÷ (완료 수 + 기간 내 미완료이면서 due_date가 있는 태스크 수) | 모집단 0이면 NULL |
| due_rate 납기 준수율 | **18** | (완료일 ≤ due_date)인 완료 수 ÷ due_date가 있는 완료 수 | 0건이면 NULL |
| estimate_rate 공수 정확도 | **18** | least(1.0, Σ(least(greatest(예상÷실투입, 0), 1 + 0.1 × difficulty) × difficulty) ÷ Σ difficulty) — **실투입 = 배분 투입 분 합(전 기간, 기간으로 자르지 않는다)**, 실투입이 0보다 큰 행만 | 0건이면 NULL |
| throughput_rate 공수 소화율 | **12** | least(1.0, Σ min(기간 내 배분 투입 분, estimated_minutes) ÷ occupied_minutes) — 분모 occupied_minutes = logged_slots × 30 | 모집단 0 또는 분모 0이면 NULL |

### v5 배분 축 — 공수 2성분 전용

```
항목 배분 투입 분 = 30 × ( 그 항목 카테고리의 productivity_weight
                          ÷ 같은 work_log_id 안 항목 가중치 합 )

슬롯 가중치 합이 0이면 → 30 × (1.0 ÷ 슬롯 내 항목 수)   -- 균등 분할(0 나눗셈 방지)
```

- **슬롯 합계는 항상 30분이다.** 한 슬롯에 태스크를 여러 개 적어도 공수가 팽창하지 않는다 — "시간은 창조되지 않는다"가 이 축의 규약이며, 그 대가로 슬롯 항목 수 상한이 폐지됐다.
- 배분은 work_log_id 파티션으로 계산하며 **기간으로 자르지 않는다**. 자르는 쪽은 소비자다 — throughput_rate의 기간 내 합만 logged_at이 [from_utc, to_utc) 안이고 skipped = false인 슬롯으로 제한한다.
- **v4 대비 바뀐 것은 이 축 하나뿐이다.** 가중치 15/15/22/18/18/12 · 게이트 · 등급 컷오프 · log_rate · focus_rate · plan_rate · due_rate · concurrency · 분모 window는 전부 불변이다.

### 표본 게이트·재정규화·등급

```
score = NULL                                    IF logged_slots < 4      -- 표본 부족 게이트
      = round( least(100, greatest(0,
          100 × Σ(가중 × 성분, NULL 성분은 0으로)
              ÷ nullif(Σ(성분이 NULL이 아닌 축의 가중), 0)               -- 재정규화
        )), 1 )

grade = 'A' if score >= app_settings.grade_a_min (85)
        'B' if score >= grade_b_min (70)
        'C' if score >= grade_c_min (55)
        'D' otherwise ;   score가 NULL이면 grade도 NULL
```

- **재정규화가 없으면 NULL 성분이 감점이 된다** — 마감일 없는 태스크만 가진 사람이 납기 준수율 0점을 받는다. 가용 가중치로 나눠 존재하는 축만으로 100점 만점을 재구성한다.
- **표본 부족 게이트는 기록 슬롯 4개 미만**이다. 하루 두 시간 기록한 사람에게 등급을 매기면 표본 오차가 등급 폭보다 커진다.
- 컷오프는 app_settings 단일 행에서 읽고 행이 없으면 85/70/55로 폴백한다.
- occupied_minutes = logged_slots × 30, concurrency = 항목 수 ÷ logged_slots(표시 전용, 성분이 아니다).

**호출자는 셋뿐이다** — public.calc_efficiency(본인 래퍼) · public.team_overview · public.member_summary.

---

## 보조 집계 함수 5종 (security invoker)

| 함수 | 반환 | 내용 |
|------|------|------|
| stats_category_minutes(p_from, p_to) | TABLE 5 | 카테고리별 **투입 분** + 기간 점유 분. 근무 외 슬롯도 포함한다 |
| stats_task_minutes(p_task_id, p_from, p_to) | TABLE 4 | total_minutes(**투입 분** — 놓인 슬롯 수 × 30) + **allocated_minutes(배분 투입 분)**. 기간 인자를 생략하면 전 기간이며, 기간 밖 항목만 가진 태스크는 제외된다 |
| week_grid(p_from, p_to) | TABLE 6 | 주간 슬롯+항목 단일 조회(N+1 금지). entries jsonb에 **memo를 담지 않는다** |
| dashboard_today() | TABLE 10 | 대시보드 단일 왕복 — 기록 슬롯·총 슬롯·기록률·항목 수·점유 분·동시 진행 밀도·최다 카테고리·미완료/지연 태스크 수·다음 마감일 |
| wbs_tree(p_root_id) | TABLE 8 | 재귀 CTE(상한 16)로 depth·계층 코드(1.2.3 형식)·정렬 경로 산출 |

- 다섯 다 invoker다 — 본인 데이터만 읽으므로 RLS가 그대로 옳은 답을 낸다.
- **stats_task_minutes가 두 축을 함께 주는 것이 v5의 표면이다**: 화면은 사람이 읽는 투입 분과 점수에 쓰이는 배분 투입 분을 나란히 보여 줘 산식의 근거를 드러낸다.
- **dashboard_today · week_grid · wbs_tree · copy_previous_slot · set_daily_schedule · my_access_history 6종은 현재 앱이 호출하지 않는다** — DB 호출형 24종 중 앱 호출 RPC는 18종이다([../06_api/README.md](../06_api/README.md)).

---

## private 헬퍼 5종 (security definer)

| 함수 | 반환 | 내용 |
|------|------|------|
| is_admin() | boolean | profiles.is_admin이 true인지. **전역 admin 판정의 유일한 구현** |
| my_team_ids() | SETOF uuid | 내가 속한 팀 id 집합 |
| led_team_ids() | SETOF uuid | 내가 LEADER인 팀 id 집합 |
| shares_team(p_user_id) | boolean | 대상이 나와 같은 팀에 있는지 |
| is_my_member(p_user_id) | boolean | **is_admin() OR 대상이 내가 리딩하는 팀에 있는지** — admin ⊃ leader의 단일 구현처 |

다섯 다 STABLE이며 authenticated에 EXECUTE가 부여돼 있다. 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다. **is_my_member 하나를 고치면 확장 범위 전체가 움직인다** — 변경 영향 반경이 가장 넓은 지점이다.

---

## 팀 집계 함수 4종 (security definer · memo 미유출 · 감사 기록)

| 함수 | 반환 | 감사 | 내용 |
|------|------|:----:|------|
| team_overview(p_team_id, p_from, p_to) | TABLE 12 | 팀원 **1인당 1행** | 리더·admin 검증 → 팀원별 코어 합계 행 + 미완료·지연 태스크 수 + OPEN 이슈 수 + 오늘 휴가 여부. 기간 인자는 0620이 더한 선택 인자이며 **한쪽만 주면 거부**한다. 생략 시 당월 1일~오늘 |
| member_summary(p_user_id, p_from, p_to, p_scope) | jsonb | 호출당 1행 | jsonb **5키 고정** — period · totals · by_day · by_category · by_task. **memo 키를 두지 않는다**. skipped 축은 코어 값을 그대로 싣는다 |
| member_task_entries(p_task_id, p_from, p_to) | TABLE 6 | 타인 열람 시 1행 | 태스크 1건의 투입 내역(day · logged_at · category · color · engaged_minutes). memo 미반환 |
| my_access_history() | TABLE 4 | **남기지 않는다** | 본인 피열람 이력(accessed_at · viewer_name · scope · team_name) |

**두 성질을 명시적으로 강제한다.**

1. **memo가 반환 타입에 없다** — 정책을 넓히지 않은 것과 반환 타입에서 뺀 것이 이중으로 겹친다. member_summary의 jsonb 5키 고정이 특히 강한 형태다(키를 더하려면 함수를 고쳐야 한다).
2. **감사 행을 남긴다** — team_access_logs에 INSERT 정책이 없어 세션이 위조·삭제할 수 없다. team_overview는 팀원 수만큼 행을 남기므로 감사 원장이 팀 규모에 비례해 쌓인다.

my_access_history가 감사를 남기지 않는 이유는 자기 이력 조회까지 기록하면 원장이 자기 참조로 부풀기 때문이다.

**초입 검증**: 넷 다 auth.uid()가 NULL이면 auth.unauthenticated로 끊고, 팀 집계 3종은 리더·admin 여부를 team.not_leader로, 대상 존재를 common.not_found로 검사한다. 기간 검증은 efficiency.invalid_period다.

---

## 트리거 함수 20종

### 공통·자동화 3종 (invoker)

| 함수 | 부착 | 내용 |
|------|------|------|
| set_updated_at | 13테이블 BEFORE UPDATE | new.updated_at := now() |
| sync_completed_at | tasks BEFORE I/U | DONE 진입 → now() · DONE 유지 → 기존 값 · DONE 이탈 → NULL |
| auto_start_task | work_log_entries AFTER I/U OF task_id | 연결된 태스크가 BACKLOG·TODO면 IN_PROGRESS로 전이 + sort_key를 IN_PROGRESS 맨 뒤로 |

### 가드 8종

| 함수 | definer | 부착 | 내용 | 에러 |
|------|:-------:|------|------|------|
| tasks_column_guard | ✗ | tasks BEFORE I/U | INSERT는 담당자 팀 소속 검증, UPDATE는 6컬럼 잠금(team_id는 admin 전용). auth.uid()가 NULL이면 우회 | team.not_member · team.field_locked |
| tasks_hierarchy_guard | **✔** | tasks BEFORE I/U OF parent_id | 자기 참조 거부 · 재귀 CTE(상한 16) 순환 판정 · 조상+후손 깊이 합이 2를 넘으면 거부(3단계 상한) | board.invalid_hierarchy |
| task_issues_guard | ✗ | task_issues BEFORE U | 허용 컬럼을 status·resolved_at·promoted_task_id·resolution + user_id로 한정 · content 불변 · resolution 1회 · 재오픈 거부 · resolved_by 강제 · user_id 변경은 관할 리더·admin만 | task.issue_content_immutable · task.issue_resolution_immutable · team.field_locked |
| profiles_admin_guard | **✔** | profiles BEFORE U OF is_admin | admin 세션이 아니면 is_admin 변경 거부 | team.not_admin |
| profiles_last_admin_guard | **✔** | profiles BEFORE U OF is_admin | 전역 admin이 1명뿐일 때 강등 거부 | team.last_admin_protected |
| work_log_entries_limit_guard | ✗ | work_log_entries BEFORE INSERT | 건너뜀 슬롯에 항목 추가 거부. **v5에서 항목 수 상한 검사가 제거됐다** | log.entry_on_skipped_slot |
| team_members_delete_guard | **✔** | team_members BEFORE DELETE | 팀이 이미 사라졌으면 통과(CASCADE 경로). 그 팀에서 담당한 미완료 태스크가 있으면 제명 거부 | team.member_has_tasks |
| notifications_column_guard | ✗ | notifications BEFORE UPDATE | read_at·snooze_until·updated_at 외 컬럼 변경 거부. app.notify_writer = '1'이면 면제 | notification.field_locked |

### 이력 1종

**task_activity_log**(definer)가 tasks AFTER INSERT / AFTER UPDATE OF 5컬럼, task_issues AFTER INSERT / AFTER UPDATE OF status·promoted_task_id 네 자리에 붙어 task_activities에 이력을 남기는 **유일한 경로**다. tasks에서는 CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED를, task_issues에서는 ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE(promoted_task_id NULL → 값 전이)를 기록한다.

### 알림 8종 (전부 definer)

| 함수 | 부착 | 내용 |
|------|------|------|
| notify_task_activity | task_activities AFTER INSERT | kind 5종만 처리(CREATED·PROMOTED_FROM_ISSUE → TASK_ASSIGNED, ASSIGNED → TASK_ASSIGNED + TASK_UNASSIGNED, DUE_DATE_CHANGED, STATUS_CHANGED). **app.notify_suppress_task_axis = '1'이면 전체 스킵**(인수인계용). ESTIMATE_CHANGED·DIFFICULTY_CHANGED는 무알림 |
| notify_task_issue | task_issues AFTER I / AFTER U OF status | INSERT는 담당자 + 관할 팀 LEADER 전원(담당자 제외)에게 ISSUE_REPORTED, OPEN → RESOLVED 전이는 보고자에게 ISSUE_RESOLVED |
| notify_task_comment | task_comments AFTER INSERT | 담당자 ∪ 같은 태스크 선행 댓글 작성자. dedupe_key로 코얼레싱 |
| notify_task_attachment | task_attachments AFTER INSERT | 담당자에게 ATTACHMENT_ADDED. dedupe_key로 코얼레싱 |
| notify_team_member | team_members AFTER I / U OF role / D | INSERT는 본인 TEAM_ASSIGNED + 팀 LEADER 전원 TEAM_MEMBER_JOINED, DELETE는 TEAM_REMOVED, UPDATE는 role이 실제로 바뀐 경우만 ROLE_CHANGED. 팀이 CASCADE로 사라져 이름을 못 읽으면 무발송 |
| notify_leave_inserted | leaves AFTER INSERT **STATEMENT** | transition table을 사용자별로 집계(min·max 일자)해 관할 LEADER에게 LEAVE_REGISTERED 1건 |
| notify_leave_updated | leaves AFTER UPDATE **STATEMENT** | 같은 방식으로 LEAVE_REGISTERED |
| notify_leave_deleted | leaves AFTER DELETE **STATEMENT** | LEAVE_CANCELED |

발화는 전부 private.push_notification을 거친다. 상세 계약은 [13_notifications.md](./13_notifications.md)가 정본이다.

---

## 트리거 38개 전수

**분해: set_updated_at 13 + 가드 8 + 자동화 2 + 이력 4 + 알림 11 = 38.**

| 부류 | 수 | 트리거 |
|------|:--:|--------|
| set_updated_at | **13** | ai_summaries · app_settings · categories · daily_work_schedules · leaves · mail_settings · notification_settings · notifications · profiles · tasks · teams · work_log_entries · work_logs 각 1개(BEFORE UPDATE · ROW) |
| 가드 | **8** | notifications_column_guard · profiles_admin_guard · profiles_last_admin_guard · task_issues_guard · tasks_column_guard · tasks_hierarchy_guard · team_members_delete_guard · work_log_entries_limit_guard |
| 자동화 | **2** | tasks_sync_completed_at · work_log_entries_auto_start_task |
| 이력 | **4** | tasks_activity_log_insert · tasks_activity_log_update · task_issues_activity_log_insert · task_issues_activity_log_update |
| 알림 | **11** | task_activities_notify_insert 1 · task_attachments_notify_insert 1 · task_comments_notify_insert 1 · task_issues_notify_insert/update 2 · team_members_notify_insert/update/delete 3 · leaves_notify_insert/update/delete 3 |

- **set_updated_at 13개는 updated_at 컬럼 보유 테이블 13개와 정확히 1:1이다.** 미보유 9개(ai_usage_logs · holidays · mail_logs · task_activities · task_attachments · task_comments · task_issues · team_access_logs · team_members)에는 부착이 없다. 13 + 9 = 22.
- **statement 트리거는 leaves의 알림 3종뿐이다.** 나머지 35개는 전부 ROW 트리거다.
- **UPDATE OF 컬럼 한정 트리거 8개**: profiles_admin_guard · profiles_last_admin_guard(is_admin) · tasks_hierarchy_guard(parent_id) · tasks_activity_log_update(status, user_id, due_date, estimated_minutes, difficulty) · task_issues_activity_log_update(status, promoted_task_id) · task_issues_notify_update(status) · team_members_notify_update(role) · work_log_entries_auto_start_task(task_id).
- **auth 스키마에 커스텀 트리거가 0개다** — handle_new_user 류가 없다. profiles·notification_settings·mail_settings 행은 complete_onboarding 또는 시드·service role만 만든다.
- storage 스키마에는 Supabase 기본 트리거 4개가 있으나 이 프로젝트가 만든 것이 아니다.

---

## 앱 RPC 14종

| 함수 | definer | 내용 | 에러 |
|------|:-------:|------|------|
| complete_onboarding(p_display_name, p_timezone, p_work_start, p_work_end, p_disclosure_ack) | **✔** | profiles·notification_settings·mail_settings upsert + onboarded_at·disclosure_ack_at 기록. p_disclosure_ack이 true가 아니면 거부. 이후 관할 LEADER + admin 전원에게 MEMBER_ONBOARDED(겸직자는 배열로 중복 제외) | auth.unauthenticated · onb.disclosure_required |
| upsert_work_log(p_logged_at, p_skipped, p_entries) | ✗ | 30분 격자·보관 카테고리 선검증 → work_logs upsert → 항목 **전량 삭제 후 재삽입**. 반환은 슬롯 id | auth.unauthenticated · common.validation_failed · log.invalid_slot · log.category_archived |
| copy_previous_slot(p_logged_at) | ✗ | 직전 슬롯의 항목 구성 복제(**memo 제외**). 교체는 upsert_work_log에 위임 | auth.unauthenticated · common.not_found · log.invalid_slot |
| move_task(p_id, p_to_status, p_to_index) | ✗ | 이웃 sort_key 중간값 산출 → **1행만 UPDATE**. completed_at은 건드리지 않는다 | auth.unauthenticated · common.not_found |
| set_task_dates(p_id, p_start, p_due) | ✗ | start_date·due_date를 한 UPDATE로 반영. **권한 판정은 tasks_column_guard가 전담**한다 | auth.unauthenticated · common.not_found · board.invalid_date_range |
| add_subtask(p_parent_id, p_title, p_user_id) | ✗ | 부모의 team_id·담당자 상속, sort_key는 담당자 BACKLOG 맨 뒤. 깊이 검증은 조기 실패용이고 최종 판정은 tasks_hierarchy_guard | auth.unauthenticated · common.not_found · team.not_leader · board.invalid_hierarchy |
| reassign_task(p_task_id, p_new_user_id) | **✔** | 연결 항목의 task_id 해제 후 담당자 변경. 리더·admin 검증 + 인수자 팀 소속 검증이 권한 경계 | auth.unauthenticated · common.not_found · team.not_leader · team.not_member |
| promote_issue_to_task(p_issue_id) | ✗ | 같은 팀·같은 담당자로 태스크 생성 + promoted_task_id 기록. **이슈를 자동 RESOLVED로 바꾸지 않는다** | auth.unauthenticated · common.not_found · team.issue_already_promoted |
| set_leave(p_from, p_to, p_type, p_memo) | ✗ | 기간을 일자별 leaves 행으로 전개해 한 statement로 멱등 upsert. 반환은 전개 행 수 | auth.unauthenticated · log.leave_invalid_range · log.leave_range_too_long |
| delete_leave(p_from, p_to) | ✗ | 기간 내 본인 휴가 삭제, 삭제 행 수 반환 | auth.unauthenticated · log.leave_invalid_range |
| set_daily_schedule(p_work_date, p_start_time, p_end_time) | ✗ | 일별 근무 window upsert. p_end_time이 NULL이면 base_work_minutes + break_minutes로 **저장 시점에 한 번만** 산출. 출근 창은 검사하지 않는다 | auth.unauthenticated · common.not_found · common.validation_failed · log.invalid_work_schedule |
| claim_ai_usage(p_kind, p_tokens) | ✗ | pg_advisory_xact_lock 후 사용자 시간대 오늘 건수 카운트 → 상한 미만이면 1행 INSERT하고 잔여 반환. **상한 폴백 20** | auth.unauthenticated · ai.daily_limit_exceeded |
| claim_mail_send(p_kind) | ✗ | 수신 마스터 확인 → 개인 축(사용자 시간대, 폴백 5) + 전역 축(서비스 시간대, 폴백 500) 판정. **판정만 하고 mail_logs INSERT는 service role이 한다** | auth.unauthenticated · mail.disabled · mail.daily_quota_exceeded |
| handover_user(p_from, p_to) | **✔** | admin 검증 → 인수자 적격(존재·본인 아님·이관 대상 태스크의 모든 팀에 소속) → work_log_entries.task_id 해제 → 태스크 축 알림 억제 GUC를 세운 채 tasks·task_issues 담당자 일괄 이관 → HANDOVER_RECEIVED 1건. 반환 jsonb(task_count · issue_count · entry_unlinked) | auth.unauthenticated · common.not_found · team.not_admin · team.handover_invalid_target · team.handover_target_not_member |

- **원자성이 RPC를 두는 이유다**: 슬롯 전량 교체 · 기간 전개 upsert · 상한 카운트와 삽입 · 담당자 이관과 항목 해제는 전부 여러 문장이 한 트랜잭션에 묶여야 한다.
- **판정처를 하나로 둔다**: set_task_dates가 권한 분기를 갖지 않는 것, promote_issue_to_task가 이력을 직접 쓰지 않고 트리거에 맡기는 것, move_task가 completed_at을 건드리지 않는 것이 같은 원칙이다.
- **claim_ai_usage의 라이브 본문과 리포지토리 파일이 어긋난다** — 파일(0530_rpc_ops.sql)은 폴백 10, 라이브는 20이다. 파일 없이 적용된 마이그레이션이 라이브를 20으로 덮었고 파일에 반영되지 않았다. **53종 중 본문 md5가 어긋나는 함수는 이 하나뿐이다**([10_migrations_seed.md](./10_migrations_seed.md)).

---

## 관련 문서

- 효율 분모 입력(근무 window·제외 축) → [14_work_schedules_policy.md](./14_work_schedules_policy.md) · [01_profiles_settings.md](./01_profiles_settings.md) · [11_calendar.md](./11_calendar.md)
- 배분 축 계수(productivity_weight) → [02_categories.md](./02_categories.md)
- 시간 3축 정의 → [03_work_logs.md](./03_work_logs.md)
- 가드가 지키는 컬럼·계층 → [04_tasks.md](./04_tasks.md)
- 알림 발화 계약 → [13_notifications.md](./13_notifications.md)
- RLS 정책 전수·헬퍼 소비처 → [08_rls_policies.md](./08_rls_policies.md)
- 함수를 만든 마이그레이션 → [10_migrations_seed.md](./10_migrations_seed.md)
- 앱 호출 RPC 표면 → [../06_api/README.md](../06_api/README.md)
- 에러 코드 전수 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
