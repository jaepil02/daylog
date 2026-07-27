# 09_functions_triggers — 함수·트리거

> **대상**: DayLog — 효율 산식 v5(정본) · 집계 함수 6종 · 팀 집계 definer 4종 · private 헬퍼 5종 + 산출 코어 1종 · 트리거 함수 12종 · 앱 RPC 14종
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — create_timesheet 처리 순서에 ③′(leave_dates·holiday_dates 2키 추가)와 위임하지 않는 근거를 명문화(F-TEAM-17 이행 방식)
> **원천**: .omc/handoffs/design_contract.md(8절 효율 산식 · 9절 함수·트리거·RPC 목록 · D-04 팀장 열람 범위 · D-12 열람 감사) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(7절 트리거 변경) · [../../reference/db_migration/0300_functions.sql](../../reference/db_migration/0300_functions.sql) · [../../reference/db_migration/0750_efficiency_v2.sql](../../reference/db_migration/0750_efficiency_v2.sql) · [../../reference/db_migration/0950_efficiency_v21.sql](../../reference/db_migration/0950_efficiency_v21.sql) · [../../reference/db_migration/0740_triggers_team.sql](../../reference/db_migration/0740_triggers_team.sql)
> **개정일**: 2026-07-26 — 결정0726 반영. task_issues_guard 허용 컬럼에 resolution 추가, tasks_column_guard의 INSERT 분기 재서술. **트리거 함수는 12종 · security definer는 16종 그대로다**
> **개정일**: 2026-07-26 — tasks_column_guard의 잠금 컬럼을 4 → **6**(+ start_date · due_date)으로 넓히고 set_task_dates가 가드를 그대로 통과함을 명시(D-18). **트리거 함수 12종 · security definer 16종 · 앱 RPC 14종은 전부 그대로다** — 기존 가드 본문의 컬럼 목록만 넓힌다
> **개정일**: 2026-07-26 — 효율 산식 v3 → **v4**. 배분 분 폐기(동시 진행 전환)에 따라 focus_rate를 슬롯 균등 평균으로, 실투입을 투입 분 합으로 바꾸고 **공수 소화율(throughput_rate)을 6번째 성분으로 신설**해 가중을 15/15/22/18/18/12로 재배분했다. **함수 종수·security 속성은 전부 그대로다**(D-17)
> **개정일**: 2026-07-26 — **실행 의미론 충돌 2건 해소**(D-19). ① public.calc_efficiency를 invoker → **definer**로 바꾼다 — invoker 본문은 호출자 권한으로 실행되므로 execute가 revoke된 코어를 부를 수 없어 호출이 42501로 실패했다. security definer 전수가 16 → **17종**이 된다. ② PROMOTED_FROM_ISSUE 기록 주체를 promote_issue_to_task RPC → **task_activity_log 트리거**로 옮긴다 — RPC가 invoker라 세션 INSERT 정책이 없는 task_activities에 직접 쓸 수 없었다. **트리거 함수 12종 · 앱 RPC 14종 · 정책 62개는 그대로다**
> **개정일**: 2026-07-27 — 효율 산식 v4 → **v5**(가중 배분 전환). ① calc_efficiency_core의 공수 2성분이 태스크 투입을 세는 축을 항목당 상수 30에서 **배분 투입 분**(슬롯 30분 × 생산성 가중치 ÷ 슬롯 내 가중치 합)으로 바꾼다. ② stats_task_minutes 반환에 allocated_minutes를 더해 3 → **4컬럼**이 된다. ③ work_log_entries_limit_guard에서 슬롯 항목 수 상한 검사를 빼고 건너뜀 가드만 남긴다. **함수 종수·security 속성·성분 6축·가중치·분모 window·게이트·등급 컷오프는 전부 그대로다**

**집계는 DB에서 수행한다.** 효율 6축 산식의 유일한 정의처는 **private.calc_efficiency_core**(security definer)이며, 본인 조회는 definer 래퍼 public.calc_efficiency가, 타인 조회는 팀 집계 definer 함수 2종이 코어를 호출한다. 여기에 역할 판정을 위한 private 헬퍼, 상태 자동화·컬럼 가드 트리거, 원자 연산 RPC가 더해진다.

**"타인 집계는 definer 경로만"이 화면 계약이 아니라 함수 시그니처로 강제된다** — public.calc_efficiency에 대상 지정 인자가 없으므로 세션에서 타인을 지정할 방법 자체가 없다. D-04를 정책 부재로 표현한 것과 같은 급의 강제력이다.

이 문서는 함수 시그니처·규약·알고리즘 골격을 고정하는 **설계 정본**이다. 실행 가능한 SQL 본문은 마이그레이션에서 확정하며, 아래 계약을 그대로 구현해야 한다.

---

## 함수 구성과 security 속성

| 구분 | 종수 | 목록 | security |
|------|:----:|------|:--------:|
| 집계 함수 | 6 | calc_efficiency · stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree | **calc_efficiency만 definer** |
| **private 산출 코어** | 1 | **calc_efficiency_core** | **definer** |
| 팀 집계 | 4 | team_overview · member_summary · **member_task_entries** · my_access_history | **definer** |
| private 헬퍼 | 5 | led_team_ids · my_team_ids · is_admin · is_my_member · shares_team | **definer** |
| 트리거 함수 | 12 | set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · **timesheets_supersede_guard** · team_members_cleanup · task_activity_log | 5종만 definer |
| 앱 RPC | 14 | complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · create_timesheet | reassign_task만 definer |

**security definer 전수는 17종이다** — private 헬퍼 5 · **산출 코어 1** · **본인 조회 래퍼 1(calc_efficiency)** · 팀 집계 4 · 트리거 5(tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard · team_members_cleanup · task_activity_log) · RPC 1(reassign_task). 이 표가 security 속성의 정본이다.

**래퍼가 definer인 것은 편의가 아니라 유일한 성립 형태다**(D-19). 코어의 execute를 authenticated에서 revoke하는 것과 래퍼를 invoker로 두는 것은 **동시에 성립하지 않는다** — invoker 함수의 본문은 호출자 권한(current_user = authenticated)으로 실행되므로 revoke된 코어 호출이 42501로 끊긴다. 코어를 grant하면 세션이 임의 대상 집계를 직접 부를 수 있어 접근 통제가 무너지므로, 남는 선택지는 래퍼를 definer로 두는 것뿐이다. **권한이 넓어져도 대상은 여전히 고를 수 없다** — 래퍼에 대상 지정 인자가 없다는 점이 안전성 근거이며, 그래서 definer 승격이 노출면을 늘리지 않는다.

| definer 대상 | definer가 필요한 이유 |
|--------------|----------------------|
| private 헬퍼 5종 | team_members·profiles를 RLS 없이 읽어 **정책 재귀를 끊는다**. 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다 |
| **calc_efficiency_core** | 산식이 대상자의 work_logs·work_log_entries를 읽는데 그 행들은 **소유자 본인에게만 열려 있다**(D-04). invoker면 타인 조회가 에러 없이 **0으로 채워진 성분**을 낸다 — 조용히 틀린 값이 나오는 실패 양상이라 화면이 그것을 정상값으로 표시한다 |
| **calc_efficiency(래퍼)** | 코어의 execute가 authenticated에서 revoke돼 있어 **invoker로는 코어를 호출할 수 없다**(42501). 대상 지정 인자가 없어 definer로 두어도 타인을 지정할 방법이 없으므로 노출면이 늘지 않는다(D-19) |
| team_overview · member_summary | 위와 같은 이유로 코어를 호출해야 하고, 감사 행 INSERT도 정책 부재 테이블에 써야 한다. 반환 타입에 memo가 없고 감사 행을 남기는 것이 안전성의 근거다 |
| **member_task_entries** | 코어는 부르지 않지만 **대상 태스크에 연결된 타인 소유 work_log_entries를 직접 읽어야** 하는데 그 행들은 소유자 본인에게만 열려 있다(D-04). invoker면 거부가 아니라 **0행**이 돌아와 "투입 기록이 없는 태스크"로 조용히 오독된다. 감사 행 INSERT도 정책 부재 테이블에 써야 한다. 반환 타입에서 memo를 뺀 것이 안전성의 근거이며 **본인 경로와 memo 하나만 다르다** |
| my_access_history | 열람자의 표시명을 붙여야 하는데 profiles_select의 shares_team 축에 가려 admin·타 팀 리더가 0행으로 보인다 |
| tasks_hierarchy_guard | parent_id가 단일 컬럼 FK라 **가시성 밖 태스크도 부모로 지정할 수 있고**(FK 검사는 RLS를 우회한다), invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회된다 |
| profiles_admin_guard · profiles_last_admin_guard | 마지막 admin 판정은 **전역 카운트**다. invoker면 profiles select 범위에 가려 남은 admin이 안 보여 마지막으로 오판한다 |
| team_members_cleanup | 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어난다. invoker면 회수 대상 tasks가 안 보여 회수가 조용히 실패한다 |
| task_activity_log | task_activities에 **사용자 세션 INSERT 정책이 없다**. 이력 행을 만들 유일한 경로다 |
| reassign_task | work_log_entries는 본인만 쓰기 정책이라 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없다 |

- **판정 기준은 "invoker면 판정이 틀리는가" 하나다.** definer는 RLS를 우회하므로 목록을 넓힐수록 공격면이 커진다.
- **컬럼 가드는 전부 invoker다** — set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · task_issues_guard · work_log_entries_limit_guard · timesheets_supersede_guard. 트리거가 이미 받은 OLD·NEW 튜플을 비교하거나 본인 소유 행만 읽으므로 definer로 둘 근거가 없다.
- **definer 함수는 전부 SET search_path = '' 로 선언하고 모든 객체를 public. · private. · auth. 로 한정한다.** search_path 주입을 막는 정본 규약이며 invoker 함수에도 같은 규약을 적용한다.

---

## 효율 산식 v5 — private.calc_efficiency_core (정본) + 래퍼

효율 점수를 일자별로 산출한다. **성과 중심 6축**이며, 기록률에 낮은 배점을 주고 표본 부족 게이트로 쓰는 것이 이 산식의 성격을 규정한다. v4에서 **공수 소화율**이 6번째 성분으로 들어와 동시 진행의 성과가 점수에 반영된다(D-17). v5는 성분·가중치를 건드리지 않고 **공수 2성분이 태스크 투입을 세는 축만** 바꾼다 — 항목당 상수 30에서 **배분 투입 분**(슬롯 30분의 생산성 가중치 비례 배분)으로 옮기고, 그 대가로 슬롯 항목 수 상한을 폐지한다.

**산식의 정의처는 하나다.** private.calc_efficiency_core가 6축 산식의 유일한 구현이고, 그것을 부르는 경로가 셋이다.

| 경로 | 함수 | security | 대상 | 감사 |
|------|------|:--------:|------|:----:|
| 본인 조회 | **public.calc_efficiency(p_from, p_to)** | **definer 래퍼** | auth.uid() **고정** | — |
| 팀원 상세 | **member_summary(p_user_id, p_from, p_to, p_scope)** | definer | 검증된 팀원 | 1행 |
| 팀 목록 | **team_overview(p_team_id)** | definer | 팀 구성원 전원 | 1인 1행 |

- **public.calc_efficiency에 대상 지정 인자가 없다.** 죽은 인자를 남기면 "리더 검증은 통과했는데 숫자는 0"이라는 **최악의 실패 양상**이 계속 가능하다 — 에러가 나지 않으므로 화면이 0을 정상값으로 표시하고, 팀장은 팀원이 기록을 안 한 것으로 읽는다. **조용히 틀린 값보다 호출 불가가 낫다.**
- 이 구조가 "타인 집계는 definer 경로만"을 **함수 시그니처로 강제**한다. 06_api·07_screen이 지켜 줘야 성립하는 화면 계약이 아니라, 세션에서 타인을 지정할 방법 자체가 없는 상태다.
- **팀 효율 다건 조회용 별도 invoker 함수를 두지 않는다.** team_overview가 이미 구성원별 score·grade를 반환하므로 "팀 효율 다건 조회"의 실체는 team_overview이며, 같은 일을 하는 invoker 함수를 병행하면 잘못된 경로가 계속 열려 있게 된다.

```sql
-- 6축 산식의 유일한 정의처
CREATE OR REPLACE FUNCTION private.calc_efficiency_core(
  p_user_id uuid,
  p_from    date,
  p_to      date
)
RETURNS TABLE (
  day              date,             -- 일자. 기간 합계 행은 NULL
  score            numeric,          -- 0~100, 표본 부족 시 NULL
  grade            public.efficiency_grade,  -- A/B/C/D. score NULL이면 NULL
  log_rate         numeric,          -- 기록 충실도 (가중 15)
  focus_rate       numeric,          -- 업무 집중 비중 (가중 15)
  plan_rate        numeric,          -- 계획 이행률 (가중 22). 모집단 0이면 NULL
  due_rate         numeric,          -- 납기 준수율 (가중 18). 모집단 0이면 NULL
  estimate_rate    numeric,          -- 공수 정확도 (가중 18). 모집단 0이면 NULL
  throughput_rate  numeric,          -- 공수 소화율 (가중 12). 모집단 0이면 NULL
  logged_slots     integer,
  skipped_slots    integer,          -- 분모에서 뺀 건너뜀 슬롯 수(**근무 window 안** 기준). 분모가 왜 줄었는지 드러낸다(R-16)
  total_slots      integer,
  occupied_minutes integer,          -- 점유 분 = logged_slots × 30
  concurrency      numeric           -- 동시 진행 밀도 = Σ항목 수 ÷ logged_slots. 표시 전용(성분 아님)
)
LANGUAGE sql
STABLE                    -- 읽기 전용 집계. 감사 기록은 호출자(팀 집계 함수)가 진다
SECURITY DEFINER          -- 대상자의 work_logs·work_log_entries는 소유자에게만 열려 있다(D-04)
SET search_path = ''
AS $$
  -- ※ 코어는 권한을 판정하지 않는다. 대상 지정 권한은 전적으로 호출자의 책임이다.
  -- 1) cfg  — profiles(tz·폴백 window)·notification_settings(exclusions·주말) LEFT JOIN
  -- 2) cal  — generate_series(p_from, least(p_to, 사용자 시간대 오늘))로 일자 축
  -- 3) day_win — daily_work_schedules(p_user_id, 그날) 우선, 없으면 profiles 폴백
  --              경계를 30분 격자로 스냅: 시작 floor(ws/30)*30 · 끝 ceil(we/30)*30
  -- 4) day_slots — day_win을 30분 슬롯으로 전개한 뒤
  --                주말·공휴일·종일휴가 → 0행 · exclusions·반차 구간 제외
  -- 5) elig — 슬롯 경계를 UTC 절대 시각으로 환산(범위 술어로 인덱스 사용)
  -- 6) ent  — 기간 내 work_log_entries + work_logs 조인. 항목별 투입 분은 **상수 30**이다
  --           (동시 진행 — 슬롯의 항목 수로 나누지 않는다)
  --           점유 분 = count(distinct work_log_id) * 30
  --           밀도    = count(*) / nullif(count(distinct work_log_id), 0)
  -- 6-b) alloc — **배분 투입 분**(v5 · 공수 2성분 전용 축). 대상자 전 항목에 대해
  --           30 * (그 항목의 productivity_weight / 슬롯 내 가중치 합) — 슬롯 합은 항상 30.
  --           가중치 합이 0인 퇴화 슬롯은 30 / 항목 수로 균등 분할한다.
  --           기간으로 자르지 않는다(자르는 쪽은 공수 소화율의 소비 시점이다).
  -- 7) 성분 6종 산출(아래 표) · NULL 성분은 가용 가중치로 재정규화
  -- 8) score = round(100 * Σ(가중×성분) / Σ(가용 가중), 1)
  --    logged_slots < 4 이면 score NULL · grade NULL
  -- 9) grade = app_settings 컷오프로 산출(A ≥ grade_a_min ≥ B ≥ grade_b_min ≥ C ≥ grade_c_min > D)
  -- 10) 기간 합계 행(day IS NULL) 1행을 덧붙이고 order by (day is null), day
  --
  -- 본문 SQL은 마이그레이션에서 확정한다. 이 블록은 시그니처·규약·알고리즘 골격을
  -- 고정하는 설계 스케치이며 그대로 실행 가능한 정의가 아니다.
$$;

-- 본인 조회 래퍼 — 대상 지정 인자가 없다
CREATE OR REPLACE FUNCTION public.calc_efficiency(p_from date, p_to date)
RETURNS TABLE (/* 코어와 동일한 14컬럼 */)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER          -- 코어 execute revoke를 유지한 채 코어를 부를 수 있는 유일한 형태(D-19)
SET search_path = ''
AS $$
BEGIN
  IF (select auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'auth.unauthenticated' USING errcode = '28000';
  END IF;
  RETURN QUERY
    SELECT * FROM private.calc_efficiency_core((select auth.uid()), p_from, p_to);
END;
$$;
```

- **래퍼가 대상을 하드코딩한다.** 코어는 definer라 RLS를 우회하므로, 코어를 직접 호출할 수 있는 경로를 세션에 열어 두면 임의 사용자 집계가 노출된다. private 스키마는 authenticated에 usage만 주고 **코어의 execute는 authenticated에서 revoke한다** — 코어를 부를 수 있는 것은 같은 소유자의 래퍼·팀 집계 함수뿐이다. 이것이 헬퍼 5종과 다른 점이며(그쪽은 정책이 직접 호출해야 해서 execute를 grant한다), 반환이 행 집합이라 노출면이 넓기 때문에 권한을 더 좁힌다.
- **그래서 래퍼는 definer여야 한다**(D-19). "코어 execute revoke"와 "래퍼는 invoker"를 함께 두면 래퍼 본문이 호출자 권한으로 코어를 부르다 42501로 끊긴다 — 두 규정이 동시에 성립하지 않는다. 코어를 grant해 invoker 래퍼를 살리는 방향은 임의 대상 집계를 세션에 여는 것이라 채택할 수 없으므로, 래퍼를 definer로 두고 **대상 지정 인자 부재**를 안전성 근거로 삼는다. definer 승격이 여는 것은 "코어를 부를 권한"뿐이고 "대상을 고를 능력"이 아니다.
- **권한 판정을 코어에 두지 않는 이유**: 코어에 리더 검증을 넣으면 본인 조회 래퍼에서도 그 검증이 돌아야 하고, 검증 주체가 코어인지 호출자인지가 흐려진다. 접근 통제는 **호출자 셋의 초입 검증**이 전담한다 — 래퍼는 대상을 auth.uid()로 고정하고, 팀 집계 2종은 is_my_member·led_team_ids로 검증한다.

### 성분·가중치

| 성분 | 반환 컬럼 | 가중 | 산출 |
|------|-----------|:----:|------|
| 기록 충실도 | log_rate | **15** | logged_slots(기록 슬롯 · skipped 제외) ÷ **total_slots**(건너뜀까지 뺀 분모) |
| 업무 집중 비중 | focus_rate | **15** | Σ_슬롯(그 슬롯 항목들의 productivity_weight 평균) ÷ logged_slots — **슬롯 균등 평균** |
| 계획 이행률 | plan_rate | **22** | 기간 내 DONE ÷ (기간 내 DONE + 기간 내 마감 도래 미완료). 모집단 0 → NULL |
| 납기 준수율 | due_rate | **18** | due_date 있는 기간 내 DONE 중 완료일 ≤ due_date 비율. 모집단 0 → NULL |
| 공수 정확도 | estimate_rate | **18** | 아래 산출(배분 축). 모집단 0 → NULL |
| 공수 소화율 | throughput_rate | **12** | 아래 산출(배분 축). 모집단 0 → NULL |
| **합계** | score | **100** | score = 100 × Σ(가중 × 성분) ÷ Σ(가용 가중) |

**배분 투입 분(v5)** — 공수 2성분만 쓰는 내부 축이며 표시 축이 아니다.

```
항목의 배분 투입 분 = 30 × (그 항목의 productivity_weight ÷ 그 슬롯 항목 가중치 합)
슬롯의 배분 합      = 항상 30                -- 가중치가 같으면 균등 분할
가중치 합이 0이면   = 30 ÷ 그 슬롯 항목 수    -- 0 나눗셈 방어(퇴화 처리)
```

- **왜 도입하는가**: 상수 30 축에서는 한 슬롯에 태스크를 여러 개 등록하는 것만으로 공수 소화율의 분자가 등록 수에 비례해 팽창한다. 슬롯 항목 수 상한이 그 팽창 폭을 묶고 있었으므로 **상한 폐지와 배분 도입은 한 몸이다** — 상한만 없애면 산식이 뚫리고, 배분만 넣으면 상한이 무의미해진다.
- **왜 productivity_weight인가**: 비중이 사용자가 만들 수 있는 값이면 배분 자체가 조작 표면이 된다. productivity_weight는 admin만 편집하므로(02_categories.md) 계수가 정책값으로 고정되고, 규약도 한 줄로 설명된다.
- **표시 축은 바뀌지 않는다**: 투입 분 소비처 넷과 점유 분·동시 진행 밀도는 그대로다([03_work_logs.md](./03_work_logs.md)). 배분 축이 반환면에 나오는 자리는 stats_task_minutes의 allocated_minutes 하나이며, 그것도 원시 투입 total_minutes와 나란히 실린다.

- **기록률에 15점만 주는 이유**: 기록률에 높은 배점을 주면 "기록 성실도 = 인사고과"가 되어 등급이 왜곡된다. 기록률은 **신뢰 전제**이므로 배점을 낮추고 표본 부족 게이트(< 4슬롯 → NULL)로 쓴다.
- **업무 집중 비중은 슬롯 균등 평균이다**: 슬롯마다 그 안 항목들의 productivity_weight 평균을 구하고, 그 값들을 **슬롯 단위로 다시 평균**한다. 시간 가중이 아니므로 **투입 분 소비처 넷에 들어가지 않는다**([03_work_logs.md](./03_work_logs.md)). 항목별 투입 분(상수 30)으로 시간 가중 평균을 내면 30이 약분되어 **항목 수 가중**이 되고, 항목을 많이 적은 슬롯이 성분을 지배해 자기 채점 여지가 생긴다 — 슬롯 균등이라야 "어떤 분류의 일을 했는가"만 남는다. productivity_weight는 admin만 편집하므로 계수 자체도 조작할 수 없다([02_categories.md](./02_categories.md)).
  - **v3의 배분 분 산식과 값이 같다**: 종전 Σ(배분 분 × w) ÷ Σ(배분 분)에서 배분 분 30/n을 전개하면 30이 약분되어 슬롯별 평균 가중치의 슬롯 균등 평균으로 정리된다. 배분 분을 폐기해도 이 성분의 점수는 변하지 않는다.
- **계획 이행률과 납기 준수율은 다른 것을 잰다**: 전자는 "기간에 끝내기로 한 것을 끝냈는가"(분모에 미완료 포함), 후자는 "끝낸 것을 기한 안에 끝냈는가"(분모가 완료분 중 due_date 보유분)다. 마감 없는 태스크만 하는 사람은 due_rate가 NULL이 되어 재정규화로 빠진다.
- **"마감 도래"의 상한은 오늘로 클램프한다**: 미완료 태스크가 plan_rate 분모에 들어가는 조건은 due_date ≤ **least(p_to, 사용자 시간대 오늘)** 이다. 상한을 p_to로만 두면 아직 마감이 오지 않은 태스크가 미달로 잡혀 이행률이 구조적으로 낮아지고, 같은 기간을 나중에 다시 조회하면 값이 달라진다.
- **두 성분의 입력인 due_date는 담당자가 쓰지 못한다**(D-18): plan_rate의 마감 도래 판정과 due_rate의 기준일이 같은 컬럼이라 **가중 40/100이 한 값에 걸린다**. 팀 태스크에서 이 컬럼은 tasks_column_guard가 팀장·관리자로 잠그므로 담당자가 마감을 미래로 밀어 두 성분을 동시에 올리는 경로가 없다 — estimated_minutes를 잠가 throughput_rate의 분자 상한을 지키는 것, productivity_weight를 admin 전용으로 두어 focus_rate의 계수를 지키는 것과 같은 방어다([04_tasks.md](./04_tasks.md)).

**공수 정확도 산출**

```
모집단      = 기간 내 DONE 중 estimated_minutes IS NOT NULL AND 배분 실투입 > 0
배분 실투입 = 그 태스크에 연결된 work_log_entries의 **배분 투입 분 합**
              (조회 기간으로 자르지 않는다)
준수율 r    = estimated_minutes ÷ 배분 실투입   -- r > 1 조기 완료 · r < 1 초과
난이도 상한 = 1 + 0.1 × difficulty              -- 난이도 1 → 1.1 … 5 → 1.5
task_score  = clamp(r, 0, 난이도 상한)
공수 정확도 = min(1.0, Σ(task_score × difficulty) ÷ Σ(difficulty))
```

- **분모를 배분 축으로 옮긴 이유**(v5): 상수 30 축은 한 슬롯의 30분을 병행 태스크 각각에 온전히 주므로 슬롯 하나가 만들어 내는 총 실투입이 항목 수에 비례해 늘어난다. 상한이 없어진 뒤에는 그것이 실투입 팽창 경로가 되고, 팽창한 실투입은 r을 낮춰 성분을 깎는다 — 정직하게 병행 기록을 남긴 사람이 손해를 본다. 배분 축은 슬롯이 만들어 내는 총량을 30분으로 묶어 그 왜곡을 없앤다.
- **반대 방향의 조작은 상한 두 겹이 막는다**: 항목을 잘게 늘려 배분 실투입을 줄이면 r이 커지지만, task_score가 난이도 상한(최대 1.5)에서 잘리고 성분 전체가 다시 min(1.0)에서 잘린다. 항목을 늘려 성분을 1.0 위로 올릴 방법은 없다.
- **v3·v4와의 관계**: v3의 배분 분은 슬롯 30분을 **항목 수로 균등 분할**했고, v4는 배분을 폐기해 상수 30을 주었으며, v5는 다시 배분하되 **가중치 비례**로 나눈다. v3이 폐기된 이유는 균등 분할이 병행 태스크의 실투입을 기계적으로 반토막 내 r을 부풀린 것이었는데, v5는 그 값을 산식의 조작 방어에 쓰면서 상한 두 겹으로 상승을 묶어 같은 함정에 빠지지 않는다.
- **배분 실투입을 조회 기간으로 자르지 않는다**: 기간을 걸치며 진행된 태스크의 투입이 잘리면 r이 부풀어 공수 정확도가 과대평가된다. 조인이 task_id로 좁혀져 부분 인덱스를 타므로 전 기간이어도 전량 스캔은 아니다.
- **상한(min 1.0)은 가중 평균 산출 후에 적용된다**: 개별 태스크의 cap 초과분은 task_score 단계에서 이미 잘리고, 남은 초과 여지는 **다른 태스크의 미달을 상쇄하는 데** 쓰인다. 즉 "어려운 태스크 조기완료"의 보상은 미달분을 메우는 범위까지만 실효이며, 전 태스크가 이미 준수 상태면 추가 보상이 점수에 나타나지 않는다.
- **하한 클램프는 형식적이다**: r은 양수 실수라 0 미만이 나올 수 없다. clamp의 하한 0은 방어값이다.

**공수 소화율 산출** (v4 신설 · D-17 / v5에서 배분 축으로 전환)

```
모집단      = 기간 내 DONE 중 estimated_minutes IS NOT NULL
기간 내 투입 = 그 태스크의 기간 내·skipped 제외 **배분 투입 분 합**
소화 공수   = Σ_task min(그 태스크의 기간 내 투입, estimated_minutes)
공수 소화율 = min(1.0, 소화 공수 ÷ 점유 분)     -- 점유 분 = logged_slots × 30
```

- **동시 진행의 성과를 재는 축이다**: 같은 점유 시간에 더 많은 예정 공수를 소화하면 값이 오른다. 다만 v5에서는 한 슬롯이 낼 수 있는 소화 공수가 배분 합 30분으로 묶이므로, 성분이 오르는 것은 여러 계획 공수를 실제로 같은 점유 시간에 진척시킨 경우이며 **등록 수를 늘리는 것만으로는 오르지 않는다**.
- **v4에서 이 성분이 뚫려 있었다**: 상수 30 축에서 소화 공수 Σ min(기간 내 투입, 제한 시간)이 등록 수에 비례해 팽창했다. 실측(0432 적용 전)에서 기록된 10개 슬롯에 완료 태스크 둘을 덧등록하자 이 성분이 0.0000에서 0.4186으로 올랐고 총점이 51.0(D)에서 63.0(C)으로 뛰었다. 같은 데이터에 배분 축을 적용하면 0.1319로 떨어진다.
- **분자를 기간 안으로 한정한다 — 공수 정확도와 정반대다**: 두 성분 다 배분 축을 쓰지만 기간 취급이 반대다. 공수 정확도는 견적 대비 실제를 재므로 태스크의 전 기간 투입을 봐야 하고, 공수 소화율은 **그 기간에 얼마나 소화했는가**를 재므로 기간 내 투입만 센다. 제한 시간 전액을 완료 시점 기간에 몰아주면 어제 대부분 진행한 태스크를 오늘 완료했다는 이유로 오늘 점수가 만점이 된다.
- **min(투입 분, 제한 시간)이 조작 상한이다**: 태스크 하나가 낼 수 있는 공수는 estimated_minutes를 넘지 못한다. 이 값은 **팀 태스크에서 팀장·관리자만 편집**하므로 본인이 분자를 만들어낼 수 없다 — productivity_weight를 admin 전용으로 둔 것과 같은 방어다([04_tasks.md](./04_tasks.md)).
- **동시 진행 밀도를 성분으로 쓰지 않는 이유가 여기 있다**: 밀도는 사용자가 입력하는 항목 수가 곧 분자라 항목을 많이 적는 것 자체가 가점이 된다. 소화율은 **완료라는 결과**와 **팀장이 부여한 제한 시간**을 통과해야 오르므로 같은 의도를 조작 불가능한 형태로 잰다.
- **분모는 전체 점유 분이다**: 태스크에 연결되지 않은 기록(회의·문서 등)도 분모에 들어간다. 근무 시간 전체를 어떻게 썼는지를 묻는 성분이라 분모를 태스크 작업 슬롯으로 좁히지 않는다.
- **분자와 분모의 슬롯 집합이 완전히 같지는 않다**: 분자는 기간 내 건너뜀 아닌 슬롯 전부를 세지만 분모(logged_slots)는 **근무 window와 맞물린 슬롯만** 센다. 근무 시간 밖에 남긴 기록은 분자에만 들어가므로 비율이 1을 넘을 수 있고, 그때는 min(1.0)이 잘라 낸다. v4부터 있던 성질이며 배분 전환이 바꾸지 않는다 — 분모를 넓히면 근무 외 기록이 기록 충실도 분모까지 흔들어 분모 window 단일 정본이 깨진다.
- **상한 1.0은 곧 목표 배수 1.0이다** — 점유 시간만큼의 예정 공수를 소화하면 만점이다. 배수를 조정할 필요가 생기면 등급 컷오프처럼 app_settings 정책값으로 옮긴다(현재는 상수라 산식에 나타나지 않는다).
- **모집단이 0이면 NULL**이라 태스크를 쓰지 않는 사용자는 재정규화로 빠진다.

### 분모 window (단일 정본)

| 축 | 원천 | 처리 |
|----|------|------|
| **근무 window** | daily_work_schedules(target, 그날) 우선 · profiles.work_start~work_end 폴백 | **30분 격자로 스냅**(시작 내림 · 끝 올림)한 뒤 30분 슬롯으로 전개 |
| 제외 시간대 | notification_settings.exclusions | 해당 구간 슬롯을 뺀다 |
| 주말 | notification_settings.exclude_weekends | 참이고 토·일이면 total_slots = 0 |
| 공휴일 | holidays에 해당 일자 존재 | total_slots = 0 |
| 휴가 | leaves | FULL이면 0 · HALF_AM·HALF_PM은 해당 반일 슬롯만 제외 |
| **건너뜀** | work_logs.skipped = true | 해당 슬롯을 뺀다. **분자(logged_slots)에서도 함께 빠진다** — 분자에서만 빼면 건너뛸수록 기록률이 내려가 허위 기록을 유발한다(REQ-QUICK-08). 뺀 수는 **skipped_slots로 함께 반환**해 분모가 왜 줄었는지 드러낸다(잔여 위험 R-16) |

- **total_slots는 위 다섯 축을 모두 뺀 뒤의 슬롯 수다.** "근무 슬롯"이라는 표현이 나오면 스냅 후 전개한 원시 슬롯이고, 분모로 쓰는 값은 언제나 total_slots다. 둘을 혼용하면 건너뜀이 분모에 남아 같은 하루가 표면마다 다른 기록률을 낸다.
- **격자 스냅이 필요한 이유**: daily_work_schedules가 분 단위 값을 허용하므로 원시 시각으로 슬롯을 만들면 09:15 출근이 09:15·09:45 슬롯을 만들어 **:00·:30에만 있는 기록과 하나도 맞물리지 않는다**. 시작 내림·끝 올림으로 스냅하고 부분 슬롯도 분모에 포함한다. 격자 위 window에서는 내림·올림이 항등이라 무회귀다.
- **반차 경계는 스냅 전 원시 window의 중앙**을 쓴다. 스냅 후 값을 쓰면 경계가 30분 밀려 반차 제외 범위가 어긋난다([11_calendar.md](./11_calendar.md)).
- **휴게 시간(app_settings.break_minutes)은 분모 성분이 아니다** — 퇴근 시각 자동 계산 전용이다. exclusions와 겹쳐 빼면 휴게가 두 번 차감되어 기록률이 부풀려진다.
- **여섯 소비처가 이 분모를 참조만 하고 재정의하지 않는다**: 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정. **분모 정의는 이 절이 유일 정본**이며, RPC를 호출하지 못해 산식을 자체 구현하는 크론 경로도 정의를 여기서 가져오고 이 절이 개정되면 같은 변경 단위에서 동반 갱신한다.

### 재정규화·게이트·등급

- **NULL 성분은 분자에서 빠지는 만큼 분모(가중치 합)에서도 뺀다.** 0으로 채우면 "자료가 없다"가 곧 감점이 되어 태스크를 안 쓰는 사용자가 구조적으로 낮게 나온다. log_rate·focus_rate는 (기록이 있으면) 항상 가용해 기본 가중 합이 **30**이고, 여기에 22·18·18·12가 조건부로 붙는다.
  - 태스크 계열 네 성분이 전부 NULL이면 score = 100 × (15·log + 15·focus) ÷ **30**이다.
- **표본 부족**: 해당 기간(일자별 행은 그 일자)의 기록 슬롯이 **4 미만이면 score·grade를 NULL**로 반환한다. 두세 슬롯짜리 표본으로 100점·0점이 나와 지표가 튀는 것을 막는다. 화면은 점수 대신 안내를 표시한다.
- **등급**: score ≥ grade_a_min → A · ≥ grade_b_min → B · ≥ grade_c_min → C · 미만 → D. 컷오프는 **app_settings에서 읽는다**(기본 85·70·55). 함수에 하드코딩하면 조정마다 마이그레이션이 필요하고 화면과 값이 갈린다. score가 NULL이면 grade도 NULL이다.
- **score는 소수 1자리로 반올림한다.** 클라이언트가 자릿수를 정하면 화면·메일·API가 서로 다른 값을 보인다. 성분(log_rate 등)은 0~1 비율 원값으로 반환하고 반올림하지 않는다.
- **일자 축은 generate_series로 만든다**: 기록을 GROUP BY하는 것만으로는 기록 0인 날의 행이 사라져 추이 차트에 구멍이 생기고 total_slots 반환 계약이 성립하지 않는다. 상한은 **least(p_to, 사용자 시간대 오늘)** 로 잘라 미래 일자를 반환하지 않는다.
- **기간 합계 행(day IS NULL) 1행을 항상 덧붙인다**: 기록률 = Σlogged ÷ Σtotal, 집중 비중은 **기간 전체 슬롯에 대한 슬롯 균등 평균**(일자별 값을 다시 평균하지 않는다 — 슬롯 수가 다른 날이 같은 무게를 갖게 된다), plan·due·estimate·throughput은 기간 단일값이고, 점유 분과 밀도도 기간 전체로 재집계한다. score는 **합산 성분으로 재계산**하며 Σlogged < 4면 NULL이다. 총점 계산을 클라이언트가 하면 "집계는 DB에서" 원칙을 위반한다.
- **코어를 definer로 두고 노출을 래퍼로 좁히는 것이 이 산식의 접근 통제 구조다.** 산식 전체를 invoker로 두면 **work_logs·work_log_entries에 팀 확장이 없으므로**(D-04) 타인 대상 조회가 에러 없이 0으로 채워진 성분을 낸다 — 리더 검증을 통과시켜도 숫자가 0이라 화면이 그것을 "기록을 안 한 팀원"으로 표시한다. 반대로 코어만 definer로 두고 대상 지정을 래퍼에서 제거하면, 타인 집계는 검증·감사를 진 팀 집계 함수 2종을 통해서만 가능해진다.

---

## 보조 집계 함수 (security invoker)

| 함수 | 반환 | 역할 |
|------|------|------|
| **stats_category_minutes(p_from date, p_to date)** | TABLE (category_id uuid, category_name text, color text, total_minutes integer, occupied_minutes integer) | 기간 내 카테고리별 **투입 분 합계**와 **점유 분**(전 카테고리 공통 단일값 — 도넛 라벨의 "총 N시간(점유 M시간)" 표기용). categories를 조인해 이름·색까지 반환하므로 클라이언트가 추가 조회 없이 차트를 그린다. 근무 외 슬롯도 포함한다(분모 한정은 기록률·효율에만 적용) |
| **stats_task_minutes(p_task_id uuid DEFAULT NULL, p_from date DEFAULT NULL, p_to date DEFAULT NULL)** | TABLE (task_id uuid, title text, total_minutes integer, **allocated_minutes integer**) | 태스크별 **투입 분 합계** = 그 태스크가 놓인 슬롯 수 × 30, 그리고 **배분 투입 분 합계**(효율 공수 2성분이 쓰는 축). p_task_id를 주면 단건, NULL이면 전 태스크 목록. 기간 인자는 선택 |
| **week_grid(p_from date, p_to date)** | TABLE (day date, slot_min integer, logged_at timestamptz, skipped boolean, entry_count integer, entries jsonb) | 주간 히트맵·주간 타임테이블의 **단일 조회**. 슬롯별로 항목 요약을 jsonb 배열로 접어 반환한다 |
| **dashboard_today()** | TABLE (logged_slots integer, total_slots integer, log_rate numeric, entry_count integer, occupied_minutes integer, concurrency numeric, top_category_id uuid, open_task_count integer, overdue_task_count integer, next_due_date date) | 대시보드 한 화면이 요구하는 값 전부를 1회 왕복으로 반환한다. **점유 분과 동시 진행 밀도를 함께 반환**해 클라이언트가 entry_count ÷ logged_slots를 직접 나누지 않게 한다(집계는 DB에서) |
| **wbs_tree(p_root_id uuid DEFAULT NULL)** | TABLE (id uuid, parent_id uuid, depth integer, wbs_code text, sort_path numeric[], title text, status task_status, user_id uuid) | WBS 계층 코드(1.2.3)를 **재귀 CTE로 계산**해 반환한다 |

- **세 함수 모두 STABLE로 선언한다** — 읽기 전용 집계라 같은 스냅샷 안의 재호출에서 플랜 캐시를 허용한다. 선언을 생략하면 VOLATILE이 되어 최적화가 막힌다.
- **투입 분을 반환값에 쓰고 점유 분을 함께 실어 보낸다**: 항목별 투입 분은 상수 30이므로 카테고리별·태스크별 합계는 **그 카테고리·태스크가 놓인 슬롯 수 × 30**이다. 동시 진행 때문에 이 합계들의 총합은 점유 분을 넘을 수 있고 그것이 정상이다 — 그래서 stats_category_minutes가 점유 분을 함께 반환해 화면이 두 값을 나란히 표시할 수 있게 한다. **투입 분 합계를 근로 시간으로 읽는 표면을 만들지 않는다**([03_work_logs.md](./03_work_logs.md)).
- **stats_task_minutes가 두 시간 축을 함께 반환하는 이유**(v5): 공수 정확도 드릴다운(F-EFF-09)은 이 함수와 tasks를 합쳐 서버 성분의 **근거 표**를 만든다. 서버가 배분 축으로 성분을 내는데 함수가 원시 투입만 주면 표의 task_score가 서버 값과 재구성되지 않아 표가 근거 구실을 못 한다. 그렇다고 원시 투입을 배분 값으로 갈아 끼우면 태스크별 투입 시간 표(F-EFF-08)와 값이 갈리므로, **두 축을 나란히 반환하고 화면이 어느 쪽이 점수 축인지 밝힌다**.
- **stats_task_minutes를 단건 전용으로 두지 않는 이유**: 화면이 요구하는 것은 "카드 목록의 투입 시간"과 "태스크별 투입 시간 목록"이다. 단건 함수만 두면 태스크 수만큼 RPC를 왕복(N+1)해야 하고, 그 우회로 클라이언트 집계를 하게 되어 카드 값과 상세 값이 어긋난다.
- **week_grid가 N+1 금지의 근거다**: 슬롯 원장과 항목이 두 테이블로 나뉘면서, 클라이언트가 슬롯 목록을 받고 항목을 다시 조회하면 **N+1이 슬롯 수만큼** 발생한다(주 5일 × 16슬롯 = 80회). 함수가 슬롯 축과 항목 배열을 한 번에 접어 반환하고, entries jsonb에는 항목 id·category_id·category_name·color·task_id·task_title·**engaged_minutes**(상수 30)를 담는다. 주간 화면이 메모를 표시하지 않으므로 **memo는 entries에 넣지 않는다** — 일간 상세만 원본 행을 조회한다.
- **dashboard_today가 한 함수인 이유**: 대시보드는 기록률 카드·근무시간 카드·태스크 카드를 함께 그린다. 카드별로 조회하면 3~4회 왕복이 생기고 각 카드가 서로 다른 시점의 데이터를 보일 수 있다.
- **wbs_tree는 계층 코드를 저장하지 않는 설계의 짝이다**: parent_id + sort_key로 재귀 CTE를 돌며 depth와 **형제 순번을 누적해 1.2.3 문자열을 조립**한다. sort_path(numeric 배열)를 함께 반환해 클라이언트가 트리 순서로 정렬할 수 있게 한다. p_root_id가 NULL이면 가시 범위의 전 루트를, 지정하면 그 하위만 반환한다. **재귀 깊이에 상한(예: 16)을 함께 걸어** 손상된 데이터에서 무한 순회하지 않게 한다 — 3단계 상한은 트리거가 강제하지만 함수는 그것을 신뢰하지 않는다.
- 반환 컬럼명·타입은 API 반환 형태의 정본이며 06_api의 예시와 일치해야 한다.

---

## 날짜 경계 규약 (집계 함수 공통)

집계 함수의 파라미터(p_from·p_to)는 **사용자 시간대 기준 date**이고 work_logs.logged_at은 **UTC timestamptz**다. 이 둘을 잇는 방식이 인덱스 사용과 결정성을 좌우한다.

| 방식 | 판정 |
|------|------|
| (logged_at AT TIME ZONE tz)::date BETWEEN p_from AND p_to | **금지**. 컬럼에 함수를 씌워 (user_id, logged_at) 인덱스를 쓰지 못하고 전 범위를 스캔한다. 세션 시간대에 의존하는 STABLE 표현식이라 판정도 흔들린다 |
| logged_at >= (p_from의 tz 자정 UTC) AND logged_at < (p_to + 1일의 tz 자정 UTC) | **채택**. 경계를 먼저 UTC 절대 시각으로 환산한 뒤 **범위 술어**로 비교하므로 인덱스를 그대로 타고 결정적이다 |

- 30분 격자 CHECK를 date_bin으로 고정한 것과 같은 논리다 — **시각 판정은 절대 시각 연산으로 한다**.
- 경계 환산에 쓰는 시간대는 profiles.timezone이며 함수는 target의 프로필에서 읽는다. 일자 판정은 전 함수가 이 단일 기준을 쓴다.

---

## private 역할·멤버십 헬퍼 5종 (security definer)

RLS 정책이 team_members를 **직접 서브쿼리하면 정책 평가가 재귀한다**. 역할·멤버십 판정은 전부 private 스키마의 definer 헬퍼로만 수행하고 정책은 헬퍼 호출만 쓴다. 헬퍼는 **팀 id 집합 또는 boolean만 반환**하는 최소 권한 definer이며 행 데이터를 반환하지 않는다.

| # | 함수 | 시그니처 | 반환 한정 | 역할 |
|---|------|----------|----------|------|
| 1 | private.led_team_ids() | () RETURNS setof uuid | 내가 LEADER인 팀의 id 집합 | tasks_insert 단일 분기의 팀 스코프, team_overview 초입 검증, is_my_member 내부 |
| 2 | private.my_team_ids() | () RETURNS setof uuid | 내가 소속된 팀의 id 집합(역할 무관) | **teams_select · team_members_select 두 정책의 가시성 축뿐이다** — 결정0726으로 tasks_insert 본인 분기가 사라지면서 태스크 축에서는 더 이상 호출되지 않는다 |
| 3 | private.is_admin() | () RETURNS boolean | **profiles.is_admin = true 여부** | 전역 admin 판정(팀·카테고리·정책·타임시트 관리) |
| 4 | private.is_my_member(p_user_id) | (uuid) RETURNS boolean | **admin이면 전역 true**, 아니면 대상이 내 리딩 팀 소속인지 | **리더 읽기 확장 4종 전부**, task_issues 정책, 팀 집계·효율 함수의 리더 검증 |
| 5 | private.shares_team(p_user_id) | (uuid) RETURNS boolean | 대상과 내가 같은 팀을 공유하는지(역할 무관) | profiles_select의 팀 축 |

```sql
CREATE OR REPLACE FUNCTION private.is_my_member(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE                    -- 같은 스냅샷 내 재평가 회피
SECURITY DEFINER          -- team_members·profiles를 RLS 없이 읽어 정책 재귀를 끊는다
SET search_path = ''      -- search_path 주입 차단(정본 규약)
AS $$
  select
    -- admin이면 대상과 무관하게 참 — D-02의 "admin 열람 범위는 전사"를 헬퍼 한 곳에서 구현한다
    (select private.is_admin())
    or exists (
      select 1 from public.team_members tm
       where tm.user_id = p_user_id
         and tm.team_id in (select private.led_team_ids()));
$$;
```

- **is_my_member의 admin 분기가 D-02의 구현 지점이다.** 리더 읽기 확장 4종(tasks · leaves · notification_settings · daily_work_schedules)의 정책이 전부 이 헬퍼 하나를 호출하므로, **admin의 전사 열람이 헬퍼 한 곳에서 구현된다** — 정책마다 is_admin() 분기를 덧대면 네 정책 중 한 곳을 빠뜨리는 순간 admin의 열람 범위가 테이블별로 갈린다. 팀 집계 함수와 calc_efficiency의 리더 검증도 같은 헬퍼를 쓰므로 판정이 단일하다.
- **led_team_ids()에 admin 분기를 넣지 않는다**: admin은 어느 팀에도 속하지 않을 수 있어 "내가 LEADER인 팀"이라는 정의가 성립하지 않는다. 이 헬퍼는 소속 기반 그대로 두고, admin 권한은 is_admin()·is_my_member() 축으로만 흐른다. 정책에서 팀 id 집합이 필요하면서 admin 전역이 필요한 곳은 **is_admin()을 OR로 별도 명시**한다(tasks_insert 리더 분기가 그 예다).
- **집합 반환과 boolean 반환의 쓰임이 다르다**: 스캔 대상 테이블의 **컬럼**으로 판정하는 축은 집합 헬퍼 + IN으로, 인자가 고정된 판정은 boolean으로 쓴다. 전자를 boolean 헬퍼로 쓰면 컬럼 값이 행마다 달라 스캔 행 수만큼 함수가 평가된다.
- **반환 한정이 definer 안전성의 근거**: definer는 RLS를 우회하지만 반환값이 id 집합·boolean뿐이라 행 내용이 새지 않는다. **헬퍼가 레코드를 반환하도록 확장하면 이 논증이 깨지므로 금지한다.**
- **5종 전부 LANGUAGE sql · STABLE · SECURITY DEFINER · SET search_path = '' 로 선언한다.**

**grant/revoke 계약**

```sql
REVOKE ALL ON SCHEMA private FROM public, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
-- 함수 5종 각각
REVOKE ALL ON FUNCTION private.<fn>(...) FROM public, anon;
GRANT EXECUTE ON FUNCTION private.<fn>(...) TO authenticated;
```

- **anon은 스키마 usage·함수 execute 어느 쪽도 받지 않는다** — 미인증 세션에서 헬퍼가 호출될 경로 자체를 없앤다. authenticated만 execute를 받으며, auth.uid()가 NULL이면 헬퍼는 빈 집합·false를 반환해 fail-closed로 동작한다.
- 정책에서는 **(select private.led_team_ids())** 처럼 서브쿼리로 감싸 호출한다 — 스캔 행마다 재평가되지 않게 하는 initPlan 캐싱 관용구다.

### private 산출 코어 1종 — calc_efficiency_core

**private.calc_efficiency_core(p_user_id uuid, p_from date, p_to date)** 는 효율 6축 산식의 유일한 정의처다(위 효율 절). LANGUAGE sql · STABLE · SECURITY DEFINER · SET search_path = '' 선언 규약은 헬퍼 5종과 같다.

- **헬퍼 5종과 같은 수치로 세지 않는다**: 5종은 "정책이 team_members를 직접 서브쿼리하면 재귀하므로 역할·멤버십 판정을 definer로 뺀다"는 **하나의 논증으로 묶인 집합**이고, 이 함수는 그 논증에 속하지 않는다 — RLS 정책이 호출하지 않고 래퍼·팀 집계 함수가 호출한다. 5종은 머릿수가 아니라 그 계약을 가리키는 수치이므로 6종으로 올리지 않고 별도 항목으로 둔다.
- **반환 한정 논증이 성립하지 않는다**: 헬퍼 5종의 definer 안전성 근거는 "id 집합·boolean만 반환한다"였는데, 코어는 **행 집합을 반환**한다. 그래서 안전성 근거를 반환 한정이 아니라 **호출 경로 한정**에 둔다 — execute 권한을 authenticated에서 revoke해 세션이 직접 부를 수 없게 하고, 부를 수 있는 셋(래퍼·team_overview·member_summary)이 각각 대상 고정 또는 초입 검증을 진다.
- **반환에 memo가 없다**: 코어는 슬롯·항목을 세고 productivity_weight를 평균해 비율을 내지 항목 원문을 읽어 내보내지 않는다. 팀 집계 함수의 memo 미반환 계약이 코어 수준에서 이미 지켜지므로, 호출자가 실수로 원문을 흘릴 여지가 없다.

---

## 팀 집계 함수 4종 (security definer · 메모 미유출 · 감사 기록)

팀장·admin이 팀원 데이터를 보는 **유일한 경로**다 — 넷 중 팀원 데이터를 반환하는 것은 감사 행을 남기는 셋(team_overview · member_summary · member_task_entries)이고, my_access_history는 열람자 본인의 피열람 이력을 읽는다. work_logs·work_log_entries에 팀 확장 정책이 없으므로(D-04) 이 함수들이 없으면 팀 화면이 성립하지 않고, 이 함수들이 memo를 반환하면 D-04가 무의미해진다.

**넷 중 코어를 호출하는 것은 team_overview·member_summary 둘뿐이다.** member_task_entries는 투입 분 내역만 반환하고 점수 산출과 무관하며, my_access_history는 감사 원장을 읽는다 — 이 둘이 계열에 드는 이유는 코어 호출이 아니라 **대상이 타인 데이터이고 감사·검증이 필요해서**다. **효율 성분은 두 함수가 각자 계산하지 않고 private.calc_efficiency_core를 호출해 받는다.** team_overview의 score·grade, member_summary의 totals·by_day가 전부 코어의 반환이다. 산식을 함수마다 다시 쓰면 가중치·게이트·등급 컷오프가 세 곳에서 따로 흘러 **같은 사람의 점수가 팀 목록과 팀원 상세에서 달라진다** — 코어 단일화의 실질 이득이 여기에 있다.

| 함수 | 시그니처 | 반환 |
|------|----------|------|
| **team_overview** | (p_team_id uuid) RETURNS TABLE (user_id uuid, display_name text, avatar_url text, logged_slots integer, total_slots integer, log_rate numeric, score numeric, grade efficiency_grade, open_task_count integer, overdue_task_count integer, open_issue_count integer, on_leave_today boolean) | 팀 화면의 구성원 요약 표 |
| **member_summary** | (p_user_id uuid, p_from date, p_to date, p_scope access_scope DEFAULT 'MEMBER_DETAIL') RETURNS jsonb | 팀원 상세의 집계 묶음 |
| **member_task_entries** | (p_task_id uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL) RETURNS TABLE (day date, logged_at timestamptz, category_id uuid, category_name text, color text, engaged_minutes integer) | 태스크 하나의 기록 항목 내역 — **memo 컬럼이 반환 타입에 없다** |
| **my_access_history** | () RETURNS TABLE (accessed_at timestamptz, viewer_name text, scope access_scope, team_name text) | 본인이 열람당한 이력 |

### 두 성질을 명시적으로 강제한다

**① 반환 타입에 memo를 절대 포함하지 않는다.**

- team_overview의 반환 컬럼 12개 어디에도 텍스트 기록이 없다 — 표시명·사진 경로와 정수·비율뿐이다.
- member_summary가 반환하는 jsonb의 키는 **period · totals · by_day[] · by_category[] · by_task[]** 다.
  - totals: logged_slots · **skipped_slots** · total_slots · **occupied_minutes** · **concurrency** · log_rate · focus_rate · plan_rate · due_rate · estimate_rate · **throughput_rate** · score · grade
  - by_day[]: day · logged_slots · **skipped_slots** · total_slots · **occupied_minutes** · log_rate · entry_count
  - by_category[]: category_id · name · color · minutes · share
  - by_task[]: task_id · title · status · estimated_minutes · actual_minutes
  - **memo 키가 없고 항목 원문을 담는 키도 없다.** 태스크 제목은 담당자가 지은 업무명이라 팀장이 이미 tasks_select로 볼 수 있는 값이고, 기록 메모는 그렇지 않다 — 이 경계가 반환 스키마에 굳어 있다.
  - **totals는 코어 14컬럼의 성분 6개를 남김없이 싣는다**(D-17). throughput_rate가 빠지면 score가 6축 가중합인데 성분 5개만 노출돼 **팀장이 점수를 분해할 수 없다**. occupied_minutes·concurrency를 함께 싣는 이유는 타임시트 스냅샷이 일자별 점유 분·동시 진행 밀도를 담아야 하는데 확정 경로가 이 함수 하나이기 때문이다([13_timesheets.md](./13_timesheets.md)) — by_day[]의 logged_slots·entry_count로 유도할 수 있더라도 유도식을 소비처에 두면 소비처마다 정의가 갈린다.
- **이것이 D-04의 구조적 강제 지점이다**: RLS로 행을 열면 memo 컬럼이 따라 열리지만(RLS는 행 단위), 반환 타입에 memo를 넣지 않는 definer 함수만 노출하면 **타입·구조 수준에서 유출 경로가 사라진다**. 이후 누군가 memo를 감추려다 실수할 여지가 없다 — 반환 타입을 바꾸는 것은 함수 시그니처 변경이라 조용히 일어나지 않는다.
- **반환을 레코드·jsonb 원문으로 확장하면 이 논증이 깨진다.** member_summary가 jsonb를 반환하는 것은 위 5키 구조에 한정되며, 원시 행 배열을 담는 것은 금지한다.

**② 호출 시 team_access_logs에 감사 행을 기록한다.**

| 함수 | scope | 기록 행 수 |
|------|-------|-----------|
| team_overview(p_team_id) | TEAM_OVERVIEW | 그 팀 구성원 수만큼(1인 1행). 열람자 자신은 제외 |
| member_summary(…, p_scope) | p_scope 인자값 | 1행. 열람자 = 대상이면 기록하지 않는다 |
| **member_task_entries(p_task_id, …)** | MEMBER_DETAIL | **1행**(target_user_id = 태스크 담당자 · team_id = tasks.team_id). 열람자 = 담당자면 기록하지 않는다 |
| my_access_history() | — | **기록하지 않는다**(본인이 자기 이력을 보는 행위) |

- **감사 행을 만들 수 있는 유일한 경로가 이 세 함수다**(team_overview · member_summary · member_task_entries). team_access_logs에는 사용자 세션 INSERT 정책이 없으므로(definer 없이는 아무도 쓸 수 없다), 함수를 거치지 않은 열람은 기록될 수 없고 함수를 거친 열람은 반드시 기록된다 — **열람과 기록이 같은 트랜잭션에 묶인다.**
- **열람자 = 대상이면 기록하지 않는다.** 팀장이 자기를 포함한 팀 집계를 볼 때 자기 행까지 남기면 감사 로그가 자기 조회로 채워져 실제 타인 열람이 묻힌다.
- **감사 INSERT를 하는 앞 셋(team_overview · member_summary · member_task_entries)은 STABLE이 아니라 VOLATILE이다** — 읽기 전용이 아니기 때문이다. 그래서 이 셋은 다른 집계 함수와 달리 플랜 캐시 최적화를 받지 않으며, 그것이 감사를 함수 안에 둔 대가다. my_access_history는 감사 행을 남기지 않으므로 이 제약을 받지 않는다.
- **p_scope 인자**: 화면이 어느 축으로 진입했는지를 넘긴다(효율 탭 EFFICIENCY · 휴가 탭 LEAVE · 근무시간 탭 SCHEDULE · 기본 MEMBER_DETAIL). 팀장이 값을 속여 넘길 수 있지만 **열람 사실 자체는 남으므로** 감사 목적("누가 누구를 언제 봤는가")은 달성된다.

### 초입 검증과 남은 한계

- **네 함수 모두 초입에서 권한을 검증한다.** definer라 RLS가 걸리지 않으므로 이 검증이 유일한 접근 통제다.
  - team_overview: p_team_id ∈ led_team_ids() 또는 is_admin(). 아니면 team.not_leader(403).
  - member_summary: p_user_id = auth.uid() 또는 is_my_member(p_user_id). 아니면 team.not_leader(403).
  - **member_task_entries: p_task_id로 대상 태스크를 조회해(없으면 common.not_found(404)) 그 담당자에 대해 auth.uid() = user_id 또는 is_my_member(user_id)를 검증한다. 아니면 team.not_leader(403).** 대상 지정이 태스크 id라 가시성 판정이 초입에 있으므로 코어와 달리 authenticated에 execute를 grant한다.
  - my_access_history: 인자가 없고 target_user_id = auth.uid()로 고정 조회한다.
- **RLS 읽기 확장 4종의 개별 SELECT는 감사에 잡히지 않는다**(한계 등재). 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없기 때문이다. 그래서 **팀원 데이터를 보는 화면은 definer 집계 함수를 경유하도록 설계**하고, 원시 SELECT는 목록·달력 렌더용으로만 쓴다.
- **효율 축의 감사 구멍은 시그니처로 닫혔다**: public.calc_efficiency에 대상 지정 인자가 없으므로 팀원 효율을 세션에서 조회하는 경로 자체가 없다. 팀원 효율은 member_summary(p_scope = EFFICIENCY)와 team_overview(구성원별 score·grade) **둘만** 반환하며, 그 호출이 곧 감사 행이다 — **화면 계약이 아니라 시그니처가 강제하므로 06_api·07_screen의 준수 여부와 무관하게 성립한다.**
- 남은 감사 구멍은 위 RLS 4종의 원시 SELECT뿐이며, 그것은 DB가 가로챌 수 없는 구조적 한계다.

---

## 트리거 함수 12종

### 공통 (set_updated_at · sync_completed_at)

| 함수 | 시점·대상 | 역할 |
|------|----------|------|
| **set_updated_at()** | BEFORE UPDATE — updated_at 보유 테이블 **12개** | updated_at을 now()로 자동 갱신 |
| **sync_completed_at()** | BEFORE INSERT OR UPDATE ON tasks | status = DONE 진입 시 completed_at을 now()로 기록, **DONE 유지 시 기존 값 보존**, DONE 이탈 시 NULL |

**set_updated_at 대상 12개(정본)**: profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · ai_summaries · leaves · teams · daily_work_schedules · app_settings. **배제 10개**: ai_usage_logs · mail_logs · task_activities · team_access_logs · **task_comments · task_attachments**(append-only 성격 — UPDATE 정책 자체가 없어 갱신 경로가 없다) · holidays(service role 갱신형) · team_members(관리 행위만) · task_issues · timesheets(이력 보존). 12 + 10 = 22로 전 테이블을 남김없이 분류한다.

- **sync_completed_at의 DONE 유지 분기가 핵심이다**: 판정은 세 갈래다 — ① DONE 진입 → now() 기록 ② **DONE 유지 → NEW.completed_at을 OLD.completed_at으로 덮어써 클라이언트 입력을 무시** ③ DONE 이탈 → NULL. ②가 없으면 클라이언트가 status를 DONE으로 둔 채 completed_at을 임의 시각으로 UPDATE할 수 있고, **계획 이행률·납기 준수율이 조작된다** — 완료 시각을 기간 안팎으로 옮겨 점수를 만들어내는 경로다. 완료 시각의 정정 수단은 두지 않는다(DONE 이탈 후 재진입이 정상 경로다).

### 자동화·가드 10종

| 트리거 | 시점·대상 | 판정 | 위반 시 |
|--------|----------|------|---------|
| **auto_start_task** | AFTER INSERT OR UPDATE OF task_id ON work_log_entries | task_id가 새로 연결되면 대상 태스크가 BACKLOG·TODO일 때 IN_PROGRESS로 전이 + IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000) 부여 | — (자동화) |
| **work_log_entries_limit_guard** | BEFORE INSERT ON work_log_entries | 대상 슬롯이 skipped = true면 거부한다. **슬롯 항목 수 상한은 검사하지 않는다**(v5 폐지 — 아래) | log.entry_on_skipped_slot 409 |
| **tasks_column_guard** | BEFORE INSERT OR UPDATE ON tasks | UPDATE에서 **리더 전용 6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**) 변경 권한 + **INSERT에서는 담당자의 그 팀 소속 검증 하나** | team.field_locked 403 · team.not_member 403 |
| **tasks_hierarchy_guard** (definer) | BEFORE INSERT OR UPDATE OF parent_id ON tasks | 자기참조 · 순환(재귀 CTE) · 깊이 3단계 상한 | board.invalid_hierarchy 422 |
| **task_issues_guard** | BEFORE UPDATE ON task_issues | 허용 변경 컬럼 **넷**(status · resolved_at · promoted_task_id · **resolution**) · content 불변 · **resolution은 NULL → 값 1회만 허용** · resolved_by를 auth.uid()로 강제 · **RESOLVED → OPEN 재오픈 거부** | task.issue_content_immutable 403 · **task.issue_resolution_immutable 403** |
| **profiles_admin_guard** (definer) | BEFORE UPDATE OF is_admin ON profiles | is_admin 변경은 admin 세션만(**자기 승격 차단**) | team.not_admin 403 |
| **profiles_last_admin_guard** (definer) | BEFORE UPDATE OF is_admin ON profiles | true → false 전이 시 전역 admin 카운트 ≤ 1이면 거부 | team.last_admin_protected 409 |
| **timesheets_supersede_guard** | BEFORE UPDATE ON timesheets | superseded_at 외 전 컬럼 변경 거부. **단 created_by의 비NULL → NULL이면서 pg_trigger_depth() > 1이면 통과**(RI 액션 예외) | team.timesheet_immutable 403 |
| **team_members_cleanup** (definer) | AFTER DELETE ON team_members | 탈퇴·제명 사용자의 tasks.team_id를 NULL로 회수 | — (정리) |
| **task_activity_log** (definer) | AFTER INSERT ON tasks · AFTER UPDATE OF status·user_id·due_date·estimated_minutes·difficulty ON tasks · AFTER INSERT ON task_issues · AFTER UPDATE OF status ON task_issues | task_activities에 이력 행 생성 | — (기록) |

- **tasks_column_guard 판정 순서**: ① auth.uid()가 NULL이면 통과(신뢰 경로) ② INSERT면 — team_id가 NOT NULL일 때 담당자가 그 팀 소속인지 검증(team.not_member) ③ UPDATE에서 OLD.team_id IS NULL(개인 태스크)이면 통과 ④ **6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**) 중 하나라도 바뀌는데 **OLD.team_id의 리더도 admin도 아니면** 거부 ⑤ team_id 변경은 admin 전용.
  - **start_date · due_date를 넣는 근거**(D-18): due_date는 **plan_rate(가중 22)의 "마감 도래" 판정**과 **due_rate(가중 18)의 기준일** 두 곳의 입력이다. 담당자가 마감을 미루면 그 태스크가 plan_rate 분모의 "기간 내 마감 도래 미완료"에서 빠지고 due_rate의 완료일 ≤ due_date가 항상 참이 되어 **가중 40/100이 자기 채점**된다. difficulty를 잠근 근거("난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡힌다")와 같은 논리이며, 잠그지 않을 이유가 없다. start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다 — 한쪽만 잠그면 리사이즈 핸들이 한 방향으로만 동작하는 UI가 되고 화면 명세를 다시 갈라야 한다.
  - **효율 산식이 최초 due_date를 쓰게 하는 대안은 택하지 않는다**: 산식이 task_activities 이력을 조회해야 해 산출 코어가 복잡해지고, "산식의 유일 정의처" 구조에 이력 의존이 들어온다.
  - **③의 개인 태스크 면제는 전제가 복원된 뒤에야 안전하다**: tasks_insert의 네 번째 조건이 타인 배정 개인 태스크를 막으므로 **개인 태스크의 소유자는 곧 생성자**이며, 자기가 만든 자기 태스크의 자유 편집은 자기 채점이 아니다. 이 전제는 D-16으로 팀원 생성이 막히면서 한때 깨져 있었다 — 리더가 만든 타인 담당 개인 태스크가 면제에 걸려 담당자가 difficulty·estimated_minutes·기간을 전부 열어 쓸 수 있었다([08_rls_policies.md](./08_rls_policies.md)).
  - **판정 기준이 변경 전 팀(OLD.team_id)인 이유**: NEW 기준이면 팀을 옮기며 권한을 만들어내는 우회가 생긴다.
  - **INSERT 시 담당자 팀 소속을 함께 검증하는 이유**: 정책의 is_my_member는 "내 리딩 팀 **중 어느 한 팀**의 소속"까지만 보므로, 두 팀 이상을 리딩하는 리더가 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 정책만으로는 통과한다.
  - **INSERT 경로에 비리더가 도달하지 않는다**(결정0726): tasks_insert 정책이 리더·admin 단일 분기라 팀원의 INSERT는 정책 단계에서 거부된다. 종전 4항의 "비리더가 만드는 팀 태스크는 difficulty 3 · estimated_minutes NULL로 강제 초기화" 분기는 팀원 생성을 허용하던 시절의 완화 장치였으므로 **제거한다** — 도달할 수 없는 분기를 남기면 이후 정책이 다시 넓어졌을 때 그 분기가 조용히 되살아나 자기 채점 경로가 열린다([08_rls_policies.md](./08_rls_policies.md)).
  - parent_id는 tasks_hierarchy_guard가 담당하므로 이 가드의 6컬럼에 넣지 않는다. **트리거 함수 수는 12종 그대로다** — 기존 함수 본문의 컬럼 목록만 넓히고 신규 가드를 만들지 않는다.
- **task_issues_guard의 resolution 분기**: 허용 변경 컬럼을 status · resolved_at · promoted_task_id · **resolution** 넷으로 넓히되, resolution은 **NULL → 값 전이 1회만** 통과시킨다. 값이 이미 있는 행에서 다른 값으로 바꾸거나 값 → NULL로 되돌리면 거부한다(**task.issue_resolution_immutable 403**). content 불변·재오픈 거부 분기와 상태 전이 규칙은 변경하지 않는다.
  - **resolution을 content와 같은 불변 규칙에 두는 이유**: 처리 내용은 책임 추적 대상이다. 나중에 고쳐 쓸 수 있으면 "무엇을 했다고 적었는가"의 기록 가치가 사라진다. 정정은 새 이슈 또는 댓글(task_comments)이 받는다.
  - **트리거 함수 수는 12종 그대로다** — 기존 함수 본문만 넓히고 신규 가드를 만들지 않는다. task_comments·task_attachments에도 트리거를 두지 않는다(UPDATE 정책 자체가 없어 잠글 컬럼이 없다).
- **profiles 가드를 둘로 나눈 이유**: 하나는 **승격 차단**(권한 획득), 다른 하나는 **강등 차단**(권한 소멸)이다. 한 함수로 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고, 그때 남는 것은 전 사용자가 admin이 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다. 두 트리거는 같은 컬럼에 걸리며 **이름 순으로 profiles_admin_guard → profiles_last_admin_guard 순서로 발화**한다 — 승격 권한이 없으면 마지막 admin 판정까지 갈 필요가 없다.
- **세 가드가 auth.uid() IS NULL 경로를 우회구로 둔다**(tasks_column_guard · profiles_admin_guard · profiles_last_admin_guard): 마이그레이션·service role은 이미 RLS를 우회하는 신뢰 경로이자 **유일한 복구 수단**이다. 여기서 막으면 team_members 제명이 유발하는 team_id 회수와 팀 삭제 FK SET NULL이 가드에 걸려 문장 전체가 롤백되고, 마지막 admin 계정의 삭제도 불가능해진다.
- **tasks_hierarchy_guard가 definer인 이유**: 이 트리거가 계층 무결성의 **최종 방어**인데, invoker면 조상·후손 탐색이 tasks_select로 필터링된다. parent_id는 단일 컬럼 FK라 **가시성 밖 태스크도 부모로 지정할 수 있고**(FK 검사는 RLS를 우회한다), 그 경우 조상 사슬이 짧게 보여 4단계 사슬이 3단계 상한을 통과하며 보이지 않는 노드를 지나는 순환도 탐지되지 않는다. definer 권한은 두 재귀 조회에만 쓰며 반환 없이 거부만 하므로 행 내용이 새지 않는다.
- **timesheets_supersede_guard의 RI 예외가 계정 삭제를 성립시킨다**: timesheets.created_by는 ON DELETE SET NULL인데, **RI 액션이 만드는 UPDATE에도 사용자 트리거는 발화**한다. 예외가 없으면 확정자 계정 삭제가 이 가드에 걸려 **문장 전체가 롤백**되고 계정이 지워지지 않는다 — 데이터 소실을 막으려는 SET NULL 전환이 계정 삭제 불가라는 더 나쁜 상태를 만든다.
  - 판별자는 **pg_trigger_depth() > 1** 이다. RI 액션은 원 DELETE 문장이 유발한 중첩 컨텍스트라 depth가 2 이상이고, 사용자의 직접 UPDATE는 depth = 1이다. 따라서 **수동 NULL화·확정자 위조는 계속 거부**되고 예외가 여는 것은 RI 컨텍스트 하나뿐이다.
  - 전이 방향도 함께 본다 — **비NULL → NULL만** 통과시킨다. NULL → 비NULL(귀속 날조)이나 다른 사용자로의 교체는 depth와 무관하게 거부한다.
  - **이 예외가 필요한 컬럼은 스키마 전체에서 이것 하나뿐이다**: SET NULL 대상이면서 동시에 BEFORE UPDATE 가드가 그 컬럼을 잠그는 조합이 timesheets.created_by에만 있다. tasks.created_by · categories.created_by · task_activities.actor_id · **task_comments.author_id · task_attachments.uploader_id**는 잠그는 가드가 없어 RI 액션이 그대로 통과한다.
- **auto_start_task가 AFTER인 이유**: work_log_entries 행이 확정된 뒤 tasks를 갱신해야 복합 FK 검사와 순서가 어긋나지 않는다.
- **work_log_entries_limit_guard가 invoker인 이유**: 읽는 것이 대상 슬롯의 work_logs(본인 소유 — 복합 FK가 이미 소유자 일치를 강제하므로 항상 가시)뿐이라 RLS에 가려질 행이 없다.
- **상한 검사를 뺀 이유**(v5): 상한의 실질 효용은 한 슬롯의 30분이 항목 수만큼 팽창하는 것을 막는 데 있었는데, 효율 산식이 배분 규약으로 그 팽창을 없앴다. 개수를 막을 산식상 근거가 사라졌고 동시 진행 업무가 여섯을 넘는 슬롯이 현실에 존재하므로 상한을 두지 않는다. **app_settings.max_entries_per_slot 컬럼과 CHECK(1~10)는 하위 호환으로 남되 강제되지 않으며**, 에러 코드 log.entry_limit_exceeded도 사전에서 지우지 않는다 — 등재된 코드를 지우면 클라이언트 매핑에 결번이 생긴다. 함수명은 트리거 연결을 유지하려고 그대로 둔다.
- **task_activity_log가 남기는 것**: tasks INSERT → CREATED, status 변경 → STATUS_CHANGED, user_id 변경 → ASSIGNED, due_date → DUE_DATE_CHANGED, estimated_minutes → ESTIMATE_CHANGED, difficulty → DIFFICULTY_CHANGED, task_issues INSERT → ISSUE_REPORTED, OPEN → RESOLVED → ISSUE_RESOLVED, **promoted_task_id NULL → 값 → PROMOTED_FROM_ISSUE**.
  - **PROMOTED_FROM_ISSUE도 이 트리거가 남긴다**(D-19). 종전 서술은 promote_issue_to_task RPC가 직접 기록하도록 했으나, 그 RPC는 invoker이고 task_activities에는 **사용자 세션 INSERT 정책이 없어**(정책 부재가 곧 설계다) 직접 INSERT가 RLS에 막힌다. 기록 경로를 트리거로 일원화해 "definer 트리거만이 유일한 기록 경로"라는 계약을 유지한다.
  - 발화 대상 컬럼에 promoted_task_id가 들어가며(0310), 기록되는 task_id는 이슈가 달린 태스크가 아니라 **승격 결과 태스크**다. to_value에 원본 이슈 id를 실어 출처를 되짚게 한다.
  - **제목·설명·정렬 키 변경은 남기지 않는다**: 이력의 목적이 책임 추적이지 전체 감사가 아니며, 정렬 이동까지 남기면 드래그 한 번에 이력이 쌓여 실제 변경이 묻힌다.
  - actor_id는 auth.uid()로 기록하며, NULL(마이그레이션·service role) 경로에서도 이력은 남긴다.

---

## 앱 RPC 14종

단순 CRUD는 RLS가 걸린 브라우저 클라이언트 write로 처리하지만, 여러 테이블을 한 트랜잭션으로 묶어야 하거나 이웃 행 계산·서버 시각 판정·상한 경합 방지가 필요한 **원자·복합 연산은 함수로 DB에 둔다**. 미인증 호출은 auth.unauthenticated(28000)로 거부한다.

**security invoker 고정이며 definer 예외는 reassign_task 하나뿐이다.**

| # | 함수 | 시그니처 | security | 역할 | 주요 에러 |
|---|------|----------|:--------:|------|----------|
| 1 | **complete_onboarding** | (p_display_name text, p_timezone text, p_work_start time, p_work_end time, **p_disclosure_ack boolean**) RETURNS void | invoker | 최초 로그인 확인 원자 처리 — profiles·notification_settings·mail_settings 생성·갱신 + onboarded_at·disclosure_ack_at 기록. p_disclosure_ack이 true가 아니면(NULL 포함) 어떤 쓰기보다 먼저 onb.disclosure_required로 거부한다(REQ-ONB-07) | — (멱등) |
| 2 | **upsert_work_log** | (p_logged_at timestamptz, p_skipped boolean, p_entries jsonb) RETURNS uuid | invoker | **슬롯 + 항목 원자 교체** — 슬롯 upsert 후 항목 전량 교체 | log.invalid_slot 422 · log.category_archived 422 |
| 3 | **copy_previous_slot** | (p_logged_at timestamptz) RETURNS uuid | invoker | 직전 슬롯의 항목 구성을 그대로 복제해 이 슬롯에 기록 | common.not_found 404 |
| 4 | **move_task** | (p_id uuid, p_to_status task_status, p_to_index integer) RETURNS void | invoker | 드래그 이동 — 이웃 sort_key 중간값 1행 갱신 | common.not_found 404 |
| 5 | **set_task_dates** | (p_id uuid, p_start date, p_due date) RETURNS void | invoker | 간트 기간 조정 — start_date·due_date 1행 갱신. **권한 판정은 tasks_column_guard가 진다** | board.invalid_date_range 422 · **team.field_locked 403** · common.not_found 404 |
| 6 | **add_subtask** | (p_parent_id uuid, p_title text, p_user_id uuid DEFAULT NULL) RETURNS uuid | invoker | WBS 하위 태스크 추가 — 부모 팀·담당자 상속 | board.invalid_hierarchy 422 · team.not_leader 403 |
| 7 | **reassign_task** | (p_task_id uuid, p_new_user_id uuid) RETURNS void | **definer** | 담당자 재지정 — 항목 연결 해제 후 담당자 변경 | team.not_leader 403 · team.not_member 403 |
| 8 | **promote_issue_to_task** | (p_issue_id uuid) RETURNS uuid | invoker | 이슈 → 태스크 승격 + promoted_task_id 기록 + 이력 행 | team.issue_already_promoted 409 · common.not_found 404 |
| 9 | **set_leave** | (p_from date, p_to date, p_type leave_type, p_memo text) RETURNS integer | invoker | 휴가 기간 전개 upsert — 반환은 전개 행 수 | log.leave_invalid_range 422 · log.leave_range_too_long 422 |
| 10 | **delete_leave** | (p_from date, p_to date) RETURNS integer | invoker | 휴가 취소 — 기간 내 본인 행 삭제, 반환은 삭제 행 수 | log.leave_invalid_range 422 |
| 11 | **set_daily_schedule** | (p_work_date date, p_start_time time, p_end_time time DEFAULT NULL) RETURNS void | invoker | 일별 근무시간 upsert. p_end_time이 NULL이면 app_settings로 기본값 산출 | log.invalid_work_schedule 422 |
| 12 | **claim_ai_usage** | (p_kind text, p_tokens integer DEFAULT NULL) RETURNS integer | invoker | AI 1일 상한 원자 소모 — 조회·판정·INSERT를 한 문장에 | ai.daily_limit_exceeded 429 |
| 13 | **claim_mail_send** | (p_kind mail_kind) RETURNS boolean | invoker | 온디맨드 메일 상한 원자 판정 | mail.daily_quota_exceeded 429 · mail.disabled 409 |
| 14 | **create_timesheet** | (p_target_user_id uuid, p_period_start date, p_period_end date) RETURNS uuid | invoker | 타임시트 확정 — 기존 현행본 마킹 + 신규 행 INSERT | team.not_admin 403 · common.validation_failed 400 |

### upsert_work_log — 슬롯 + 항목 원자 교체

기록 편집의 유일한 정상 경로다. p_entries는 [{category_id, task_id, memo, sort_order}, …] 형태의 jsonb 배열이다.

- **처리 순서**: ① 미인증 거부 ② p_logged_at이 30분 격자인지 확인(log.invalid_slot 422 — CHECK보다 먼저 잡아 에러 메시지를 명확히 한다) ③ 항목의 category_id가 전부 **활성 카테고리**인지 확인(log.category_archived 422) ④ work_logs upsert(ON CONFLICT (user_id, logged_at) DO UPDATE SET skipped = excluded.skipped) ⑤ **기존 항목 전량 DELETE** ⑥ 신규 항목 INSERT. 반환은 슬롯 id다.
- **삭제를 먼저 하는 이유**: 상한 가드가 교체 **후** 개수만 보게 하기 위해서다. 개별 INSERT·DELETE로 처리하면 교체 도중의 일시적 초과에 가드가 걸리고, 중간 상태에서 카테고리별 시간과 동시 진행 밀도가 잘못된 값으로 조회된다.
- **p_skipped = true면 p_entries는 비어 있어야 한다**(common.validation_failed 400). 건너뜀은 항목 0행으로 표현되며, 가드가 INSERT를 거부하기 전에 함수가 먼저 잡는다.
- **보관 카테고리 검증이 여기에만 있다**: FK로는 표현할 수 없어(보관은 행 삭제가 아니다) 이 함수가 유일한 방어이고, 직접 INSERT 경로로는 통과할 수 있다 — 한계로 등재한다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- 소유자 격리는 RLS WITH CHECK가 강제한다(invoker).

### copy_previous_slot — 직전 슬롯 복제

- p_logged_at의 30분 앞 슬롯을 찾아 그 항목 구성(category_id · task_id · sort_order)을 복제해 이 슬롯에 upsert한다. **memo는 복제하지 않는다** — 메모는 그 시각에 한 일의 서술이라 복제하면 사실이 아닌 기록이 만들어진다.
- 직전 슬롯이 없거나 skipped이면 common.not_found(404)다.
- 내부적으로 upsert_work_log와 같은 교체 절차를 밟아 상한·보관 검증이 동일하게 적용된다.

### move_task — 태스크 드래그 이동

- 대상 상태 컬럼에서 목표 인덱스의 앞·뒤 이웃 sort_key를 조회해 **중간값**을 산출하고 그 한 행의 status·sort_key만 갱신한다.
- 경계 처리: 빈 컬럼 1000 · 앞 이웃만 있으면 +1000 · 뒤 이웃만 있으면 −1000 · 양쪽이면 평균. 목표 인덱스는 0~기존 개수로 클램프하며 NULL이면 맨 앞으로 해석한다.
- **이웃 축은 RLS 가시 범위다**: 이웃 계산과 대상 조회 모두 user_id를 명시하지 않고 invoker RLS(tasks_select)에 판정을 맡긴다. 그래야 **호출자가 보고 있던 컬럼과 서버가 세는 컬럼이 같은 집합**이 되어 카드가 드롭 지점에 앉고, 리더가 팀원 카드를 옮길 때 정책이 허용하는 이동이 404로 거부되지 않는다.
- 정본 정렬은 (sort_key, id)다 — sort_key에 UNIQUE가 없어 동률이 생길 수 있다.
- **completed_at은 건드리지 않는다** — DONE 출입 동기화는 sync_completed_at 트리거 담당이다. 이동은 status·sort_key만 바꾸므로 tasks_column_guard의 **잠금 6컬럼**과도 무관하다.

### add_subtask · set_task_dates

- **add_subtask**: ① 부모 가시성 확인(invoker RLS로 0행이면 common.not_found) ② 담당자 범위 확인(본인 또는 is_my_member — 아니면 team.not_leader) ③ 부모 조상 사슬 깊이 사전 검증 ④ 부모의 team_id·담당자를 상속해 INSERT(p_user_id를 주면 그 담당자로 대체), sort_key는 담당자 BACKLOG 컬럼 맨 뒤. **깊이 검증은 UX 조기 실패용이며 최종 판정은 tasks_hierarchy_guard**다.
  - **sort_key 산출의 알려진 한계**: max(sort_key)를 invoker로 구하면 담당자의 태스크 중 호출자에게 보이지 않는 행이 빠져 max가 실제보다 작게 나올 수 있다. 리더 읽기 확장을 is_my_member(user_id) 축으로 둔 결과 **담당자의 전 태스크가 리더에게 보이므로 이 문제는 발생하지 않는다** — team_id 축으로 두었다면 개인 태스크가 빠져 별도 definer 산출 헬퍼가 필요했다. 정책 축 선택이 함수 설계를 단순하게 만든 지점이다([08_rls_policies.md](./08_rls_policies.md)).
- **set_task_dates**: start_date·due_date를 한 행에 함께 반영한다. p_due < p_start면 board.invalid_date_range(422)다. 둘 중 하나만 바꾸는 드래그도 나머지 값을 함께 넘겨 **한 번의 UPDATE로 쌍 불변식을 유지**한다. RLS가 걸러 0행이면 common.not_found(404) — 조용히 성공시키면 클라이언트가 반영되지 않은 변경을 반영된 것으로 표시한다.
  - **RPC에 별도 권한 분기를 두지 않는다**(D-18): 이 함수는 security invoker이므로 내부 UPDATE가 **tasks_column_guard를 그대로 통과해야 한다**. 기간 두 컬럼이 가드의 6컬럼에 들어오면서, 팀 태스크에서 팀원이 호출하면 가드가 team.field_locked(403)로 거부하고 팀장·admin이 호출하면 통과한다. 함수 안에 리더 검증을 다시 넣으면 **판정처가 둘이 되어 갈린다** — 가드가 넓어질 때 함수가 따라가지 않으면 두 경로의 결과가 달라진다. 개인 태스크는 가드가 미적용이라 종전대로 소유자가 조정한다.

### reassign_task — 담당자 재지정 (definer 예외)

- **처리 순서**: ① 호출자가 그 태스크 팀의 리더 또는 admin인지 검증(team.not_leader 403) ② 새 담당자가 같은 팀 소속인지 검증(team.not_member 403) ③ **연결된 work_log_entries.task_id를 NULL로 해제**(범위를 현 담당자 소유로 좁혀 SQL로 직접 한정한다) ④ tasks.user_id를 새 담당자로 UPDATE.
- **definer가 필요한 이유**: work_log_entries는 본인만 쓰기 정책이라 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없다. definer 권한은 ③의 UPDATE와 ④의 경로에만 쓰고, 권한 경계는 ①②의 초입 검증이 세운다.
- **기록은 이관하지 않는다** — 항목의 user_id는 원 기록자에게 그대로 둔다. 소유권을 옮기면 두 사람의 효율 지표가 소급 왜곡되고 실제 투입자의 이력이 사라진다.
- 이 순서면 복합 FK 위반 창이 열리지 않아 FK를 DEFERRABLE로 선언할 필요가 없다.
- definer이므로 execute를 authenticated에만 grant하고 anon에서 revoke한다.

### promote_issue_to_task — 이슈 승격 (미팅 12)

- **처리 순서**: ① 이슈 가시성 확인(invoker RLS로 0행이면 common.not_found 404) ② promoted_task_id가 NOT NULL이면 **team.issue_already_promoted(409)** ③ 이슈의 content 앞부분을 제목(100자 절단)으로, 전문을 설명으로 하는 태스크를 **같은 팀·같은 담당자** 기본값으로 INSERT ④ task_issues.promoted_task_id에 결과 id 기록. 반환은 새 태스크 id다.
- **이슈를 자동으로 RESOLVED로 바꾸지 않는다**: 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이다.
- 승격 태스크를 지우면 promoted_task_id가 SET NULL로 비워져 **재승격이 다시 가능해진다** — 이력은 남기되 잘못된 승격을 되돌릴 경로를 남긴다.
- **PROMOTED_FROM_ISSUE 이력은 이 함수가 남기지 않는다**(D-19). ④의 promoted_task_id 갱신이 task_activity_log(definer) 트리거를 발화시켜 기록한다 — 이 RPC는 invoker라 세션 INSERT 정책이 없는 task_activities에 직접 쓸 수 없기 때문이다. 태스크 INSERT 트리거가 남기는 CREATED와 함께 같은 태스크에 두 행이 생기며, 이것이 의도다(생성 사실과 생성 경위는 다른 정보다).

### set_leave · delete_leave · set_daily_schedule

- **set_leave**: p_from~p_to를 일자별 leaves 행으로 전개하고 ON CONFLICT (user_id, leave_date) DO UPDATE 한다. 반환은 전개 행 수다. **상한 2종을 전개 전에 판정한다** — ① p_from > p_to면 log.leave_invalid_range(422) ② 전개 일수 > 366이면 log.leave_range_too_long(422). 뒤로 미루면 부분 삽입이 남는다.
- **delete_leave**: 기간 내 본인 행을 삭제하고 삭제 행 수를 반환한다. 기간 역전에 같은 첫 판정을 적용하며, where의 user_id는 정책과 같은 판정을 조기 적용하는 이중 방어다.
- **set_daily_schedule**: (user_id, work_date) upsert다. p_end_time이 NULL이면 **app_settings의 base_work_minutes + break_minutes를 p_start_time에 더해** 기본값을 산출한다 — 계산이 저장 시점에 한 번만 일어나므로 이후 정책값 변경이 과거를 소급 재계산하지 않는다([14_work_schedules_policy.md](./14_work_schedules_policy.md)). end_time ≤ start_time이면 log.invalid_work_schedule(422)로 CHECK보다 먼저 잡는다. **출근 창은 검사하지 않는다**(소프트 제약).

### claim_ai_usage · claim_mail_send — 상한 원자 소모

- **claim_ai_usage**: 사용자 시간대 기준 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행을 INSERT한 뒤 **남은 잔여**를 반환한다. 상한 초과면 ai.daily_limit_exceeded(429)다. used_on은 **함수가 profiles.timezone으로 산출**하며 클라이언트가 보낸 날짜를 신뢰하지 않는다.
- **claim_mail_send**: mail_settings.receive_enabled를 먼저 확인하고(mail.disabled 409), 온디맨드면 사용자별 당일 건수를, 전 경로면 전 사용자 당일 합산을 확인해 상한 미만이면 true를 반환한다. **합산 카운트는 소유자 스코프 RLS로는 불가능하므로 이 함수는 판정만 하고 실제 mail_logs INSERT는 service role Route Handler가 수행한다** — 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다.
- **조회·판정·INSERT를 나누면 안 되는 이유**: 앱에서 나눠 수행하면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다. 한 함수에 묶어 경합을 없앤다.

### create_timesheet — 타임시트 확정

- **처리 순서**: ① is_admin() 확인(team.not_admin 403) ② p_period_end >= p_period_start 확인(common.validation_failed 400) ③ **member_summary(p_target_user_id, p_period_start, p_period_end)를 호출해 집계 jsonb를 얻는다** ③′ 같은 기간의 **leaves·holidays 일자를 읽어 leave_dates·holiday_dates 두 키로 더한다**(data는 7키가 된다) ④ 같은 대상·기간의 현행 확정본이 있으면 superseded_at을 now()로 마킹 ⑤ 새 행 INSERT(created_by = auth.uid()). 반환은 새 행 id다.
- **③이 이 함수의 핵심이다**: work_logs·work_log_entries가 소유자 전용이라 invoker로는 admin이 만든 스냅샷이 항상 빈 값이 된다. definer 집계 함수에 위임하면 ㉠ 집계가 실제로 채워지고 ㉡ 반환에 memo가 없어 유출이 없으며 ㉢ **감사 행이 함께 남는다**. 세 성질이 한 호출로 확보된다([13_timesheets.md](./13_timesheets.md)).
- **③′은 위임하지 않는다**: member_summary 반환 5키(period·totals·by_day·by_category·by_task)에 휴가·공휴일 축이 없어 두 키를 더해야 [13_timesheets.md](./13_timesheets.md)가 규정한 data 구성이 채워진다. 확정은 admin 전용이므로 이 세션에서는 is_my_member가 전역 참이라 leaves 리더 확장 축이 열리고 holidays는 authenticated 전원 읽기다 — 소유자 전용인 것은 기록 집계뿐이라 그 부분만 definer에 위임한다.
- ④⑤가 한 트랜잭션에 있어야 부분 UQ가 순간적으로 두 현행본을 허용하는 창이 열리지 않는다.

> **팀 효율 다건 조회용 RPC를 두지 않는다.** 팀 목록 화면의 N명 효율은 **team_overview(p_team_id) 한 번**으로 받는다 — 그 함수가 이미 구성원별 score·grade를 코어에서 산출해 반환하므로 N+1이 발생하지 않고, 감사 행도 함께 남는다. 같은 일을 하는 invoker 함수를 병행하면 **검증·감사 없이 0으로 채워진 값을 내는 경로**가 계속 열려 있게 된다.

---

## 관련 문서

- 시간 축 규약(점유 분·투입 분·동시 진행 밀도)·슬롯 구조 → [03_work_logs.md](./03_work_logs.md)
- 태스크 컬럼 가드·계층·재지정 → [04_tasks.md](./04_tasks.md)
- 생산성 가중치(업무 집중 비중 입력) → [02_categories.md](./02_categories.md)
- 분모 window 소스·격자 스냅·등급 컷오프 → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 분모 제외 축(공휴일·휴가·반차 경계) → [11_calendar.md](./11_calendar.md)
- private 헬퍼 소비처·열람 감사 → [12_teams.md](./12_teams.md)
- 정책에서의 헬퍼 호출·정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 제약·트리거 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 함수 마이그레이션 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
