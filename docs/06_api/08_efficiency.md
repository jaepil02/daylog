# 06_api / 08 효율 지표 (EFF)

> **대상**: EFF 도메인의 데이터 표면 — 본인 효율 산출(calc_efficiency), 카테고리·태스크 통계 2종, 그리고 EFF-STATS 화면이 참조하는 팀 집계 표면(team_overview · member_summary)의 입출력·권한·감사 계약
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/efficiency/page.tsx · daylog/src/lib/data/queries.ts · daylog/src/lib/data/keys.ts · daylog/src/lib/data/mappers.ts · daylog/src/lib/work-slots.ts · daylog/src/components/efficiency/ · daylog/src/components/team/useTeamRole.ts · db_migration/0400_efficiency.sql · db_migration/0410_stats_functions.sql · db_migration/0430_efficiency_skipped_slots_fix.sql · db_migration/0431_member_summary_skipped_axis_fix.sql · db_migration/0432_efficiency_v5_weighted_allocation.sql · db_migration/0620_team_overview_period_args.sql

효율 지표의 데이터 접근은 **RPC 단일 계층**이다. 산식 정의는 private.calc_efficiency_core 하나뿐이고 세션에는 그 함수의 EXECUTE 권한이 없다. 공개 표면은 코어를 감싼 security definer 래퍼 셋(calc_efficiency · team_overview · member_summary)과, 코어와 무관하게 투입 분만 세는 security invoker 보조 집계 둘(stats_category_minutes · stats_task_minutes)이다.

**대상 지정 인자를 가진 표면은 팀 집계 둘뿐이다.** calc_efficiency · stats_category_minutes · stats_task_minutes 셋 다 대상자 인자가 없어 대상이 auth.uid()로 고정되며, 시그니처상 타인 효율을 조회하는 표면이 만들어지지 않는다. 팀원 조회는 열람 감사를 남기는 definer 집계(member_summary · team_overview)만 통하고 그 반환에는 memo 키가 없다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 대상 지정 | calc_efficiency(p_from, p_to) · stats_category_minutes(p_from, p_to) · stats_task_minutes(p_task_id, p_from, p_to)에는 대상자 인자가 없다. 권한이 넓어져도 대상을 고를 수 없는 것이 안전 근거다 |
| 산식 정본 | private.calc_efficiency_core 하나다. 본 문서는 **표면 계약(입출력·권한·감사)만** 적고 산식을 재정의하지 않는다 — 정의처는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) |
| 기간 상한 | 허용 최대치는 366일이다. p_from·p_to가 NULL이거나 p_from이 p_to보다 뒤이거나 두 일자의 차이가 365를 넘으면 efficiency.invalid_period로 거부한다. calc_efficiency · member_summary · team_overview가 같은 상한을 쓴다 |
| 클라이언트 재합산 금지 | 화면은 등급을 계산하지 않고 총점을 다시 만들지 않는다. 성분 기여도·실효 가중치는 표시용 파생값이며 합해서 총점을 조립하지 않는다 |
| 기간 합계 행 | calc_efficiency 반환은 일자별 행 + **기간 합계 행 1개**이고 합계 행은 day가 NULL이다. 정렬상 합계 행이 마지막이다. 총점·6분해 카드는 합계 행을, 추이 차트는 day가 NULL이 아닌 행만 쓴다 |
| 시간 축 | 셋을 섞지 않는다 — 투입 분(항목이 놓인 슬롯당 30) · 점유 분(기록 슬롯 수 × 30) · 배분 투입 분(v5 가중 배분, 공수 2성분 전용). 어느 축을 쓰는 자리인지 먼저 판별한다 |
| 쿼리 키 | efficiency는 **4원소 고정**이다 — 본인 조회도 userId 자리를 채운다. 3원소·4원소를 섞으면 접두 일치 무효화가 서로를 덮어 팀원 캐시가 본인 데이터로 갱신된다 |
| 감사 | 팀 집계 호출이 곧 team_access_logs 감사 행이다. 본인 대상 호출은 감사를 남기지 않는다 |
| 분모 복제본 | daylog/src/lib/work-slots.ts는 크론 경로(세션이 없어 RPC를 부를 수 없다)가 쓰는 분모 규칙 복제본이며 **API 표면이 아니다** |
| 전역 규약 | 클라이언트 3종·에러 규격·toApiError 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)가 정본이다 |

**효율 산식 v5 — 6축 가중치(합 100)**

| 성분 | 가중 | 표면상 의미 | 모집단 0일 때 |
|------|:---:|------|------|
| log_rate 기록 충실도 | 15 | 기록 슬롯 ÷ 근무 슬롯 | 근무 슬롯 0이면 NULL |
| focus_rate 업무 집중 비중 | 15 | 슬롯별 카테고리 생산성 가중치 평균 | 기록 슬롯 0이면 NULL |
| plan_rate 계획 이행률 | 22 | 완료 ÷ (완료 + 기간 내 마감 도래 미완료) | 모집단 0이면 NULL |
| due_rate 납기 준수율 | 18 | 마감일 있는 완료 중 기한 내 완료 비율 | 0건이면 NULL |
| estimate_rate 공수 정확도 | 18 | 태스크별 점수를 난이도로 가중 평균 — 실투입 축은 **배분 투입 분** | 0건이면 NULL |
| throughput_rate 공수 소화율 | 12 | Σ min(기간 내 배분 투입 분, 제한 시간) ÷ 점유 분 | 모집단 0 또는 점유 0이면 NULL |

- **표본 부족 게이트** — 기간 내 기록 슬롯이 4 미만이면 score를 NULL로 반환하고 grade도 함께 NULL이다.
- **NULL 성분 재정규화** — 가용 가중치는 NULL이 아닌 성분의 명목 가중치 합이며, 총점은 그 합으로 나눠 재정규화한다. 태스크 계열 4축이 전부 NULL이면 가용 가중치는 30이다.
- **등급 컷오프** — 85 이상이 A, 70 이상이 B, 55 이상이 C, 그 밖이 D다. 세 값은 app_settings 단일 행의 grade_a_min · grade_b_min · grade_c_min이며 행이 없으면 85/70/55로 폴백한다. score가 NULL이면 grade도 NULL이다.
- **매퍼의 NULL 좁힘** — log_rate·focus_rate는 매퍼가 0으로 좁히고, 태스크 계열 4축의 NULL은 그대로 둔다(0으로 채우면 재정규화 설명과 어긋난다).

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|------|------|
| 1 | RPC | calc_efficiency(p_from date, p_to date) — security definer | 본인 고정(auth.uid()) | 범위 쿼리 | F-EFF-03 · F-EFF-04 · F-EFF-05 |
| 2 | RPC | stats_category_minutes(p_from date, p_to date) — security invoker | 본인 고정(auth.uid()) | 범위 쿼리 | F-EFF-07 |
| 3 | RPC | stats_task_minutes(p_task_id uuid, p_from date, p_to date) — security invoker | 본인 고정(auth.uid()) | 범위 쿼리 | F-EFF-06 · F-EFF-07 |
| 4 | RPC | team_overview(p_team_id uuid, p_from date, p_to date) — security definer | 리딩 팀 리더 또는 관리자 | 범위 쿼리 | F-EFF-08 |
| 5 | RPC | member_summary(p_user_id uuid, p_from date, p_to date, p_scope access_scope) — security definer | 본인 또는 리딩 팀 리더·관리자 | 범위 쿼리 | F-EFF-02 |
| 6 | 직접 쿼리(조회) | useTeamMembers(teamId) — 대상자 셀렉트 명단 | 리더·관리자 | 고정 왕복 | F-EFF-02 |
| 7 | Route Handler | GET /api/admin/teams — 관리자 팀 셀렉트 원천 | 관리자 | — | F-EFF-02 |
| 8 | 직접 쿼리(조회) | useTasks — 공수 정확도 모집단·상태 병합 | 본인·팀 가시 범위 | — | F-EFF-06 |

- 표면 8개 = 직접 쿼리(조회) 2 · 직접 쿼리(변이) 0 · RPC 5 · Route Handler 1. **효율 도메인에는 변이 표면이 없다** — 지표는 조회 시점 산출이며 저장하는 값이 아니다.
- 본 문서가 소유하는 표면은 1·2·3 셋이다. 4·5·6은 [12_team.md](./12_team.md), 7은 [15_admin.md](./15_admin.md), 8은 [06_board_tasks.md](./06_board_tasks.md)가 소유하며 여기서는 효율 화면이 쓰는 계약만 요약한다.
- 기간 프리셋·커스텀 기간 검증(F-EFF-01)과 고지·본인 통계 숨김·빈 상태·레이아웃(F-EFF-09)은 클라이언트 전용이라 서버 표면이 없다.
- **사용자 조작형 정렬·페이징·내보내기 표면은 없다.** 표 정렬은 전부 고정이고 CSV 내보내기 경로를 두지 않는다.

## 상세

### 1. calc_efficiency — 본인 효율 산출 (RPC · F-EFF-03 · F-EFF-04 · F-EFF-05)

```
calc_efficiency(p_from date, p_to date)
  returns table (
    day date, score numeric, grade efficiency_grade,
    log_rate numeric, focus_rate numeric, plan_rate numeric,
    due_rate numeric, estimate_rate numeric, throughput_rate numeric,
    logged_slots integer, skipped_slots integer, total_slots integer,
    occupied_minutes integer, concurrency numeric
  )
  language plpgsql · stable · security definer · set search_path = ''
```

| 항목 | 내용 |
|------|------|
| 계층 | RPC(브라우저 클라이언트 rpc 호출) |
| security | **definer**. 코어의 EXECUTE 회수를 유지한 채 래퍼가 코어를 부를 수 있는 유일한 형태다 |
| 대상 | **대상 지정 인자가 없다**. 함수 본문이 auth.uid()를 코어에 넘긴다 |
| 초입 검증 | ① auth.uid()가 NULL이면 auth.unauthenticated(SQLSTATE 28000) ② 기간이 NULL이거나 역전이거나 두 일자 차이가 365를 넘으면 efficiency.invalid_period(SQLSTATE P0001) |
| 반환 | **14컬럼** · 일자별 행 + 기간 합계 행 1개. 합계 행은 day가 NULL이다 |
| 호출 훅 | useEfficiency(from, to, userId?) — userId가 없거나 본인이면 이 경로, 팀원이면 5번 경로로 내부 분기한다 |
| 쿼리 키 | ['efficiency', from, to, userId] — **4원소 고정**. userId 자리는 훅이 확정한 본인 uuid다 |
| 매퍼 | rpcToEfficiencySummary가 day가 NULL인 행을 스칼라 축으로, 나머지를 days 배열로 가른다 |
| 조회 조건 | 화면은 시작일이 종료일 이하일 때만 조회 범위를 갱신하므로 역전 기간이 서버에 도달하지 않는다 |
| EXECUTE | postgres · authenticated · service_role. PUBLIC과 anon은 회수돼 있다 |
| 감사 | 없다(본인 조회) |

- **일자별 행에도 6축과 score가 실린다** — 팀원 경로(5번)와 갈리는 지점이며, 그래서 점수 추이 차트는 본인 조회에서만 성립한다.
- 크론 경로는 세션이 없어 이 RPC를 부를 수 없다. 그 자리를 daylog/src/lib/work-slots.ts의 분모 복제본이 메우며, 그 모듈의 소비처는 미기록 리마인더 대상 판정과 일일 리포트 기록률 둘이다([11_cron_jobs.md](./11_cron_jobs.md) · [10_mail.md](./10_mail.md)).

### 2. stats_category_minutes — 카테고리별 누적 분 (RPC · F-EFF-07)

```
stats_category_minutes(p_from date, p_to date)
  returns table (category_id uuid, category_name text, color text,
                 total_minutes integer, occupied_minutes integer)
  stable · security invoker
```

| 항목 | 내용 |
|------|------|
| 계층 | RPC |
| security | invoker — 호출자 RLS가 그대로 적용된다. work_logs·work_log_entries가 소유자 전용이라 결과가 본인 기록으로 한정된다 |
| 대상 | **대상자 인자가 없다**(auth.uid() 고정) |
| 반환 | 5컬럼. 매퍼 rpcToCategoryMinutes는 categoryId·name·color·minutes 넷만 쓰고 occupied_minutes는 소비하지 않는다 |
| 시간 축 | 투입 분 — 그 카테고리가 놓인 슬롯 수 × 30. 근무 window 밖 슬롯도 포함한다 |
| 쿼리 키 | ['category-minutes', from, to] — **대상자 축이 없다** |
| 화면 | 팀원을 대상자로 고른 상태에서는 렌더하지 않는다 — 대상자 인자가 없어 조회자 본인 데이터가 팀원 것처럼 표시될 위험이 있기 때문이다 |

- 대시보드의 카테고리 분포도 같은 RPC를 쓴다 — 그 소비 계약은 [05_dashboard_stats.md](./05_dashboard_stats.md)에 있다.

### 3. stats_task_minutes — 태스크별 투입 분 (RPC · F-EFF-06 · F-EFF-07)

```
stats_task_minutes(p_task_id uuid default null,
                   p_from    date default null,
                   p_to      date default null)
  returns table (task_id uuid, title text,
                 total_minutes integer, allocated_minutes integer)
  stable · security invoker
```

| 항목 | 내용 |
|------|------|
| 계층 | RPC |
| security | invoker · 대상자 인자 없음(auth.uid() 고정) |
| 인자 모드 | 세 인자가 전부 선택이다. p_task_id를 주면 단건, 생략하면 목록. 기간을 생략하면 전 기간 집계다 |
| total_minutes | **원시 투입 분** — 그 태스크가 놓인 슬롯 수 × 30 |
| allocated_minutes | **배분 투입 분** — 슬롯 30분을 카테고리 생산성 가중치 비례로 항목에 배분한 합. 슬롯 합계가 항상 30이라 한 슬롯에 여러 태스크를 적어도 공수가 팽창하지 않는다 |
| 호출 축 | 화면이 **두 번** 부른다 — ① 기간 인자를 실어 태스크별 투입 시간 표를 만들고 ② **기간 인자 없이** 한 번 더 불러 전 기간 합계를 공수 정확도의 실투입으로 쓴다 |
| 쿼리 키 | ['task-minutes', taskId ?? null, from ?? null, to ?? null] — 두 호출이 키로 갈려 서로 섞이지 않는다 |
| 병합 | 훅이 useTasks 결과에서 status·estimatedMinutes를 붙인다(8번) |
| 화면 | 팀원 조회 시 카테고리 통계와 함께 숨긴다(사유는 2번과 같다) |

- 공수 정확도 표는 서버 성분값의 **내역 표시**이며 성분을 재산출하지 않는다. 실투입 축이 둘이라(배분 = 점수 축, 원시 = 표시 축) 화면이 두 값을 함께 보여 준다.
- 태스크 상세의 투입 시간 배너도 이 RPC를 쓴다 — 그 소비 계약은 [06_board_tasks.md](./06_board_tasks.md)에 있다.

### 4. team_overview — 팀 효율 개요 (RPC · F-EFF-08)

**소유 문서는 [12_team.md](./12_team.md)다.** 여기서는 효율 화면이 쓰는 계약만 요약한다.

```
team_overview(p_team_id uuid, p_from date default null, p_to date default null)
  returns table (12컬럼) · volatile · security definer
```

| 항목 | 내용 |
|------|------|
| 시그니처 | **3인자다**. p_from·p_to는 선택이며 둘 다 주거나 둘 다 생략한다 |
| 기간 축 대 상태 축 | logged_slots · total_slots · log_rate · score · grade는 넘긴 기간을 따르고, open_task_count · overdue_task_count · open_issue_count · on_leave_today는 **항상 현재 기준**이다 |
| 기간 생략 시 | 대상자 시간대의 당월 1일부터 오늘까지를 쓴다 |
| 권한 | p_team_id가 조회자의 리딩 팀이거나 조회자가 관리자여야 한다. 아니면 team.not_leader |
| 검증 순서 | 인증 → 기간을 한쪽만 넘기면 common.validation_failed → 기간 역전·365 초과면 efficiency.invalid_period → 팀 부재면 common.not_found → 권한 |
| 호출 횟수 | 효율 화면은 **1회**만 부른다. 캐시 키에 팀과 기간이 모두 들어가 같은 조합의 반복 호출이 합쳐진다 |
| 쿼리 키 | ['team-overview', teamId, from, to] — 기간을 키에서 빼면 기간을 바꿔도 첫 결과가 재사용된다 |
| 감사 | 호출 1회가 그 팀 구성원 중 **조회자 본인을 제외한 수**만큼 team_access_logs 행을 만든다(scope는 TEAM_OVERVIEW) |
| memo | 반환하지 않는다 |

- 점유 시간 열은 서버가 주지 않는다 — 화면이 기록 슬롯 × 30 항등식으로 환산한다.
- 팀 평균은 score가 있는 구성원만의 단순 평균이며 NULL을 0으로 채우지 않는다.
- overdue_task_count에는 팀 필터가 없어 대상자의 타 팀 태스크까지 센다. 팀 관리 표는 이 값을 쓰지 않고 팀 한정 축에서 다시 센다([12_team.md](./12_team.md)).

### 5. member_summary — 대상자 효율 경로 (RPC · F-EFF-02)

**소유 문서는 [12_team.md](./12_team.md)다.** 여기서는 효율 대상자 조회 계약만 요약한다.

```
member_summary(p_user_id uuid, p_from date, p_to date,
               p_scope public.access_scope default 'MEMBER_DETAIL')
  returns jsonb · volatile · security definer
```

| 항목 | 내용 |
|------|------|
| 호출 인자 | 앱은 앞 세 인자만 넘긴다 — 그래서 앱이 남기는 감사 행의 scope는 항상 MEMBER_DETAIL이다 |
| 권한 | p_user_id가 조회자 본인이 아니면 private.is_my_member(p_user_id)를 통과해야 한다. 실패는 team.not_leader |
| 반환 | jsonb **5키 고정** — period · totals · by_day · by_category · by_task. **memo 키를 두지 않는다** |
| 효율 축 | totals에 6축·score·grade·슬롯·점유 분·동시 진행 밀도가 실린다. 성분은 전부 코어 반환이며 함수가 산식을 재구현하지 않는다 |
| 일자별 한계 | by_day는 기록 축(logged_slots · skipped_slots · total_slots · occupied_minutes · log_rate · entry_count)만 담는다. **점수·등급·태스크 계열 4축이 없다** — 기간 단일값이라 totals에만 있다. 그래서 팀원 조회의 추이 차트는 점수가 아니라 기록 충실도를 그린다 |
| 쿼리 키 | ['member-summary', userId, from, to] — **효율 대상자 경로와 타임시트 preview가 같은 키를 공유**해 왕복도 감사 행도 1건으로 합쳐진다 |
| 감사 | p_user_id가 조회자와 다를 때만 1행이다. 본인 조회는 남기지 않는다 |
| 매퍼 | snapshotToEfficiencySummary가 totals를 스칼라로, by_day를 days로 옮긴다. days의 점수·태스크 4축은 null이며 이는 산출 실패가 아니라 **일자 축에 정의되지 않은 값**이다 |

### 6. 대상자·팀 선택 원천 (직접 쿼리(조회) · Route Handler · F-EFF-02)

| 원천 | 계층 | 소유 문서 | 계약 |
|------|------|------|------|
| useMyTeams · useIsAdmin(useTeamRole) | 직접 쿼리(조회) | [12_team.md](./12_team.md) | 리딩 팀 목록과 전역 관리자 판정. 관리자는 팀 소속 의무가 없어 두 축이 갈린다 |
| GET /api/admin/teams | Route Handler | [15_admin.md](./15_admin.md) | 관리자에게 전체 팀 셀렉트를 준다. 리더는 리딩 팀만 본다 |
| useTeamMembers(teamId) | 직접 쿼리(조회) | [12_team.md](./12_team.md) | 대상자 셀렉트 옵션. 효율 화면은 **기간을 넘기지 않아** 팀 관리 화면과 같은 ['team-members', teamId] 캐시를 재사용한다 |

- 대상자 셀렉트는 리더 이상에게만 렌더되지만 **그 분기는 UX 보조다**. 비리더가 우회 호출해도 member_summary 초입의 소속 검사가 team.not_leader로 막는다.
- 팀을 바꾸면 대상자를 본인으로 되돌린다 — 이전 팀의 대상자 id가 남으면 새 팀 권한으로 조회되는 모순이 생긴다.

### 7. useTasks — 공수 정확도 모집단 병합 (직접 쿼리(조회) · F-EFF-06)

| 항목 | 내용 |
|------|------|
| 계층 | 직접 쿼리(조회) — tasks select. 소유 문서는 [06_board_tasks.md](./06_board_tasks.md) |
| 용도 | ① stats_task_minutes 반환에 status·estimatedMinutes 병합 ② 공수 정확도 모집단 조립 |
| 모집단 조건 | 담당자가 본인 → 상태 DONE → 완료 시각 있음 → 제한 시간 있음 → 사용자 시간대로 환산한 완료일이 조회 기간 안 → 배분 투입 분이 0보다 큼 |
| 기간 | 모집단 판정만 조회 기간으로 자르고 **실투입 두 축은 자르지 않는다**(전 기간 합계) |

## 에러 코드

| 코드 | HTTP | 발생 조건 | 정제 |
|------|:---:|------|------|
| auth.unauthenticated | 401 | 세션 없이 calc_efficiency · team_overview · member_summary 호출. DB가 SQLSTATE 28000으로 RAISE | 앱 경로에서는 requireUserId가 먼저 401·한국어 문안으로 만든다 |
| efficiency.invalid_period | **400** | 기간 NULL·역전·두 일자 차이 365 초과. calc_efficiency · member_summary · team_overview 공통 | **정제되지 않는다** — 앱 소스에 이 문자열이 없어 toApiError의 RPC RAISE 경로가 status 400·message를 코드 문자열 그대로 통과시킨다 |
| common.validation_failed | 400 | team_overview에 기간을 한쪽만 넘김 | refineTeamError가 400·한국어 문안으로 되돌린다 |
| common.not_found | 404 | team_overview의 p_team_id가 없는 팀 · member_summary의 p_user_id에 프로필이 없음 | refineTeamError |
| team.not_leader | 403 | team_overview의 팀이 리딩 팀도 아니고 조회자가 관리자도 아님 · member_summary의 대상자가 내 팀원이 아님 | refineTeamError |

- 다섯 코드 모두 **DB 함수 초입 RAISE**가 원천이다. efficiency.invalid_period는 에러 51종 중 앱 소스에 문자열이 없는 유일한 코드이며, 화면 검증(시작일 ≤ 종료일)이 도달을 사실상 막는다.
- stats_category_minutes · stats_task_minutes는 자체 RAISE가 없다 — invoker라 권한 밖 데이터는 오류가 아니라 0행으로 끝난다.
- 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 06_api 미러는 [02_errors.md](./02_errors.md)다.

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|------|------|------|
| work_logs · work_log_entries | 코어가 definer로 읽는다 | SELECT 정책이 **본인 전용**이다. 팀 읽기 확장이 없어 직접 select는 0행이며 definer 집계가 열람의 유일한 경로다 |
| tasks | 코어 · stats_task_minutes · useTasks | 본인 + 팀 확장(리더·관리자). 난이도·제한 시간을 포함한 6컬럼은 담당자가 못 쓴다 |
| categories | 코어(집중 비중·배분 축) · stats_category_minutes | 전원 읽기 · 관리자 쓰기. 전사 공용 단일 세트이며 productivity_weight가 v5 배분 계수다 |
| profiles | 코어(시간대·기본 근무시간) · team_overview(표시명·아바타) | 본인 · 같은 팀 · 관리자 읽기 |
| notification_settings | 코어(주말 제외·제외 시간대) | 본인 또는 내 팀원 읽기 · 본인 쓰기 |
| daily_work_schedules | 코어(그날 근무 window) | 본인 또는 내 팀원 읽기 · 본인 쓰기 |
| holidays | 코어(분모 제외) | 전원 읽기 · 쓰기 정책 없음(service role 전용) |
| leaves | 코어(종일·반차 분모 제외) · team_overview(오늘 휴가) | 본인 또는 내 팀원 |
| app_settings | 코어(등급 컷오프) | 전원 읽기 · 관리자 쓰기 |
| teams · team_members | team_overview(팀 존재 확인·구성원 전개) · 대상자 셀렉트 | 내 팀 범위 읽기 · 쓰기는 관리자 |
| team_access_logs | team_overview · member_summary가 append | 세션 INSERT 정책이 없다. definer 집계 함수만 기록한다 |

## 추적성

| 기능ID | 기능명 | 표면 |
|------|------|------|
| F-EFF-01 | 기간 프리셋 4종·커스텀 기간 검증 | 서버 표면 없음(클라이언트 전용). 서버측 상한은 1·4·5의 366일 검증이 받는다 |
| F-EFF-02 | 대상자(팀원)·팀 선택 | 5 member_summary · 6 useTeamMembers · 7 GET /api/admin/teams |
| F-EFF-03 | 효율 등급 카드 | 1 calc_efficiency(합계 행) · 5 member_summary(totals) |
| F-EFF-04 | 6축 성분 분해 카드 | 1 · 5 |
| F-EFF-05 | 일자별 추이 차트 | 1(일자별 행) · 5(by_day — 기록 충실도 축만) |
| F-EFF-06 | 태스크별 공수 정확도 드릴다운 | 3 stats_task_minutes(전 기간 호출) · 8 useTasks |
| F-EFF-07 | 카테고리·태스크 통계(본인 전용) | 2 stats_category_minutes · 3 stats_task_minutes(기간 호출) |
| F-EFF-08 | 팀 효율 개요 | 4 team_overview |
| F-EFF-09 | 감사·프라이버시 고지·본인 통계 숨김·빈 상태·레이아웃 | 서버 표면 없음. 근거는 4·5의 감사 기록과 2·3의 대상자 인자 부재다 |

- EFF 9기능 전수를 담았다. 대응 화면은 EFF-STATS 하나다.

## 관련 문서

- 전역 규약(클라이언트 3종·에러 규격·캐시) → [01_conventions.md](./01_conventions.md)
- 에러 코드 미러 → [02_errors.md](./02_errors.md)
- 팀 집계 표면 소유(team_overview · member_summary · reassign_task) → [12_team.md](./12_team.md)
- 태스크 조회·member_task_entries → [06_board_tasks.md](./06_board_tasks.md)
- 대시보드의 stats_category_minutes 소비 → [05_dashboard_stats.md](./05_dashboard_stats.md)
- 관리자 팀 목록 Route Handler → [15_admin.md](./15_admin.md)
- 크론·메일의 분모 복제본 소비 → [11_cron_jobs.md](./11_cron_jobs.md) · [10_mail.md](./10_mail.md)
- **산식 정본**(private.calc_efficiency_core) → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 기능 명세 → [../02_features/08_efficiency.md](../02_features/08_efficiency.md)
- 화면 명세 → [../07_screen/10_efficiency.md](../07_screen/10_efficiency.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 팀 RBAC·열람 감사 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- 시간 축·경계 판정 → [../04_architecture/05_time_and_scheduling.md](../04_architecture/05_time_and_scheduling.md)
