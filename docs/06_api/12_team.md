# 06_api / 12 팀·권한 (TEAM)

> **대상**: TEAM 도메인의 데이터 표면 — 팀 집계 definer 2종(team_overview · member_summary), 담당자 재지정 RPC, 팀·팀원 직접 쿼리, 팀 지표 팝업, 관리자 전용 조회 타임시트
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — efficiency.invalid_period가 드는 에러 코드 전수를 61 → **80종**으로 갱신. **tasks_select의 프로젝트 축이 led_project_ids로 좁아져**(0830) 팀원이 같은 프로젝트 동료의 태스크를 더는 볼 수 없다 — 조직 축과 대칭이 됐다
> **개정일**: 2026-08-01 — team_overview 반환 12컬럼 → **11컬럼**(avatar_url 없음) · member_summary 반환 5키 → **7키**(휴가·공휴일 포함)와 by_day의 점수·등급 반환(0670) 반영 · 효율 축 6 → **3** · 잠금 컬럼 6 → **5**(제한 시간 폐지) · 마감 초과 판정을 시각 경과로 · my_access_history를 폐지 함수로 정정
> **원천**: daylog/src/lib/data/{queries,keys,session,mappers,team-metrics,timesheets}.ts · daylog/src/lib/data/mutations/team.ts · daylog/src/lib/supabase/types.ts(생성 타입 — 반환 컬럼 실측) · daylog/src/components/{team,timesheet}/ · db_migration/{0610_remove_timesheets,0620_team_overview_period_args,0630_efficiency_v6_three_axes,0640_drop_unused_functions,0670_member_summary_by_day_score}.sql

팀 화면의 데이터 접근은 두 갈래다. **팀원의 업무 기록은 security definer 집계 함수만 연다** — work_logs·work_log_entries의 SELECT 정책이 본인 전용이라 리더·관리자가 직접 select하면 오류가 아니라 조용한 0행이 온다. 그 밖의 팀 축(팀·소속·프로필·태스크·이슈·휴가)은 RLS 확장 정책이 받쳐 주므로 직접 쿼리로 읽고 쓴다.

definer 집계는 셋이고 그중 둘을 본 문서가 소유한다 — team_overview · member_summary가 여기, member_task_entries는 [06_board_tasks.md](./06_board_tasks.md)다. **셋 다 memo를 반환하지 않으며 타인 열람 시 호출이 곧 team_access_logs 감사 행이다.**

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 하이브리드 RBAC | 관리자는 profiles.is_admin 전역 판정, LEADER·MEMBER는 team_members.role 팀별 부여다. user_role enum에 ADMIN 값이 없어 팀 역할로는 관리자를 알 수 없다. private.is_my_member가 관리자면 전역 true를 내어 포함 관계가 한 곳에서 성립한다 |
| definer 통제 | definer 함수에는 RLS가 걸리지 않으므로 초입 검증이 유일한 접근 통제다. 반환 타입에 memo 키가 없어 메모 미유출은 화면 계약이 아니라 스키마가 강제한다 |
| 감사 | team_access_logs에 세션 INSERT 정책이 없다 — 함수를 거치지 않은 열람은 기록될 수 없고 거친 열람은 반드시 기록된다. **열람자와 대상이 같으면 남기지 않는다** |
| 팀 쓰기 | teams · team_members 쓰기는 **관리자 전용**이다. UPDATE·DELETE의 RLS 불통과는 오류가 아니라 0행이라 변이 래퍼가 영향 행 수를 확인해 team.not_admin으로 승격한다 |
| 담당자 변경 | tasks.user_id 직접 UPDATE로 담당자를 바꾸지 않는다 — **reassign_task RPC가 유일한 경로**다 |
| 타임시트 | 관리자 전용 **조회 전용** 표면이다. 확정·스냅샷·인쇄 경로를 두지 않으며 값은 언제나 지금 기록 기준 온디맨드 집계다 |
| 갱신 정책 | 낙관적 갱신을 쓰지 않는다. 팀 생성만 myTeams·adminTeams 두 키를 좁혀 무효화하고 나머지 변이는 invalidateAll()이다 — 소속·역할 변경은 tasks·profiles 가시성까지 바꾼다 |
| 전역 규약 | 클라이언트 3종·에러 규격·toApiError 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)가 정본이다 |

**my_access_history()와 create_timesheet()는 마이그레이션 0640이 DROP했다 — DB에도 앱에도 없다.** 피열람 이력 화면과 타임시트 확정 기능이 없어 소비처가 사라졌고 함수도 함께 걷어냈다. 표면 요약에 등재하지 않으며 현행 기능처럼 서술하지 않는다.

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|------|------|
| 1 | RPC | team_overview(p_team_id, p_from, p_to) — definer | 리딩 팀 리더·관리자 | 범위 쿼리 | F-TEAM-04 · F-EFF-07 |
| 2 | RPC | member_summary(p_user_id, p_from, p_to, p_scope) — definer | 본인 또는 리딩 팀 리더·관리자 | 범위 쿼리 | F-TEAM-08 · F-TEAM-16·17 · F-EFF-02 |
| 3 | RPC | reassign_task(p_task_id, p_new_user_id) — definer | 관할 팀 리더·관리자 | — | F-TASK-03 |
| 4 | 직접 쿼리(조회) | useMyTeams — 내 소속 팀·역할 | 본인 | — | F-TEAM-01 |
| 5 | 직접 쿼리(조회) | useIsAdmin — profiles.is_admin 판정 | 본인 | — | F-TEAM-01 |
| 6 | 직접 쿼리(조회) | useTeamMembers(teamId, from?, to?) — 팀원 현황 3축 | 리더·관리자 | 고정 왕복 | F-TEAM-04 |
| 7 | 직접 쿼리(조회) | useUnassignedUsers — 미배정 사용자 | 관리자 | 고정 왕복 | F-TEAM-03 |
| 8 | 직접 쿼리(조회) | useMemberOpenTasks — 미완료·마감 초과 팝업 | 리더·관리자 | 오프셋(.range) | F-TEAM-07 |
| 9 | 직접 쿼리(조회) | useMemberOpenIssues — 미해결 이슈 팝업 | 리더·관리자 | 오프셋(.range) | F-TEAM-07 |
| 10 | 직접 쿼리(조회) | useTaskIssues(null) — 팀 집계 모드 OPEN 이슈 | 보고자·담당자·관할 리더·관리자 | — | F-BOARD-09 |
| 11 | 직접 쿼리(조회) | useTeamDrilldown — 드릴다운 휴가 축(집계 축은 2번) | 리더·관리자 | 범위 쿼리 | F-TEAM-08 |
| 12 | 직접 쿼리(조회) | useTimesheetPreview · useTimesheetMonthSnapshot — 휴가·공휴일 축(집계 축은 2번) | 관리자 | 범위 쿼리 | F-TEAM-16·17·18 |
| 13 | 직접 쿼리(변이) | createTeam | 관리자 | — | F-TEAM-02 |
| 14 | 직접 쿼리(변이) | assignTeamMember | 관리자 | — | F-TEAM-03 |
| 15 | 직접 쿼리(변이) | updateMemberRole | 관리자 | — | F-TEAM-05 |
| 16 | 직접 쿼리(변이) | updateMemberProfile | 관리자 | — | F-TEAM-05 |
| 17 | 직접 쿼리(변이) | removeTeamMember | 관리자 | — | F-TEAM-06 |
| 18 | 직접 쿼리(조회) | useLeaves(from, to, userId) — 휴가 팝업·드릴다운 휴가 탭 | 본인 또는 내 팀원 | 범위 쿼리 | F-TEAM-07·08 |
| 19 | Route Handler | GET /api/admin/teams — 관리자 전체 팀 목록 | 관리자 | — | F-TEAM-01 · F-TEAM-15 |

- 표면 19개 = 직접 쿼리(조회) 10(4·5·6·7·8·9·10·11·12·18) · 직접 쿼리(변이) 5(13~17) · RPC 3(1~3) · Route Handler 1(19). 본 문서 소유는 16개이고 10번은 [06_board_tasks.md](./06_board_tasks.md), 18번은 [14_leaves.md](./14_leaves.md), 19번은 [15_admin.md](./15_admin.md) 소유다.
- **이슈 보고·해결·승격(createTaskIssue · resolveTaskIssue · promoteIssueToTask)은 코드상 mutations/team.ts에 있으나 표면 소유는 [06_board_tasks.md](./06_board_tasks.md)다.** 본 문서는 그 셋이 지나는 refineTeamError 정제 표만 싣는다.
- **handover_user와 직원 관리 Route Handler 9본(F-TEAM-09~14)은 [15_admin.md](./15_admin.md), 팀원 태스크 투입 내역 member_task_entries는 [06_board_tasks.md](./06_board_tasks.md) 소유다.**

## 상세

### 1. team_overview — 팀 구성원 개요 (RPC · F-TEAM-04 · F-EFF-07)

```
team_overview(p_team_id uuid, p_from date default null, p_to date default null)
  returns table (
    user_id uuid, display_name text,
    logged_slots integer, total_slots integer, log_rate numeric,
    score numeric, grade efficiency_grade,
    open_task_count integer, overdue_task_count integer,
    open_issue_count integer, on_leave_today boolean
  )
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 시그니처 | **3인자다.** p_from·p_to는 0620이 더한 선택 인자이며 둘 다 주거나 둘 다 생략한다. **구 시그니처 team_overview(uuid)는 존재하지 않는다** |
| 검증 순서 | ① 미인증 → auth.unauthenticated ② 기간 한쪽만 → common.validation_failed ③ 기간 역전·상한 초과 → 기간 오류 ④ 팀 부재 → common.not_found ⑤ 리딩 팀도 관리자도 아님 → team.not_leader |
| 감사 | 권한 통과 직후 그 팀 구성원 수만큼 team_access_logs에 INSERT(scope는 TEAM_OVERVIEW, team_id는 p_team_id) |
| 반환 | **11컬럼**, 표시명 오름차순, memo 없음. **avatar_url을 반환하지 않는다**(프로필 사진 표면 자체가 없다). 효율 성분은 구성원마다 private.calc_efficiency_core의 기간 합계 행을 취하며 표본 부족이면 score·grade가 NULL이다 — 생성 타입은 둘을 non-null로 선언하므로 앱이 경계에서 타입을 넓혀 받는다 |
| 두 축 | 기간 축(logged_slots · total_slots · log_rate · score · grade)은 넘긴 기간을 따르고 생략 시 대상자 시간대의 당월 1일~오늘이다. 상태 축(open_task_count · overdue_task_count · open_issue_count · on_leave_today)은 **항상 현재 기준**이다 |
| 쿼리 키 | ['team-overview', teamId, from, to] — **기간까지 넣는다.** 빼면 기간을 바꿔도 첫 결과가 재사용된다. 기간 없는 호출은 두 자리가 undefined인 별도 키다 |
| 소비처 | 팀 관리 표(기간 없이 1회) · 효율 화면 팀 개요(기간을 실어 1회). 훅은 기간이 한쪽만 있으면 조회를 만들지 않는다 |

- **overdue_task_count에는 팀 필터가 없어** 타 팀 태스크까지 센다. 팀 관리 표는 이 값 대신 6번의 팀 한정 축을 쓴다.
- **ACL 회귀 미결** — 0620이 구 시그니처를 drop하고 새로 create하면서 revoke·grant를 다시 걸지 않아 anon에 EXECUTE가 남아 있다. 본문 첫 줄이 미인증을 끊어 fail-closed다([../10_security/06_threat_model.md](../10_security/06_threat_model.md)).

### 2. member_summary — 팀원 상세 집계 (RPC · F-TEAM-08 · F-TEAM-16 · F-TEAM-17 · F-EFF-02)

```
member_summary(p_user_id uuid, p_from date, p_to date,
               p_scope public.access_scope default 'MEMBER_DETAIL')
  returns jsonb · plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 호출 인자 | 앱은 앞 세 인자만 넘긴다 — 앱이 남기는 감사 행의 scope는 항상 MEMBER_DETAIL이다 |
| 검증 순서 | ① 미인증 → auth.unauthenticated ② 기간 NULL·역전·상한 초과 → 기간 오류 ③ 대상자가 본인이 아니고 is_my_member도 아님 → team.not_leader ④ 대상자 프로필 없음 → common.not_found |
| 감사 | 대상자가 조회자와 다를 때만 **1행**. team_id에는 조회자의 리딩 팀 중 대상자가 속한 팀을 싣고 관리자의 전사 열람은 NULL일 수 있다 |
| 반환 | jsonb **7키** — period · totals · by_day · by_category · by_task · **leave_dates · holiday_dates**. **memo 키를 두지 않는다** |
| totals | **3축 성분**(log_rate · due_rate · difficulty_rate) · score · grade · logged_slots · skipped_slots · total_slots · occupied_minutes · concurrency. 전부 코어 반환이며 함수가 산식을 재구현하지 않는다 |
| by_day | logged_slots · skipped_slots · total_slots · occupied_minutes · log_rate · entry_count에 더해 **score · grade · due_rate · difficulty_rate**를 담는다(0670). 코어가 본인 경로와 똑같이 계산해 둔 값을 노출한 것이며 새 산식이 아니다. due_rate·difficulty_rate는 기간 단일값을 broadcast한 값이라 날짜별로 다르지 않고 **concurrency만 일자 축에 없어 NULL이다** |
| by_category · by_task | 카테고리별 투입 분·비중, 태스크별 **실투입 분**. 비중은 서버 산출값이며 화면이 다시 나누지 않는다. **제한 시간 축은 v6에서 폐지됐다** |
| 쿼리 키 | ['member-summary', userId, from, to] — **효율 대상자 경로와 타임시트 preview가 공유**해 왕복도 감사 행도 1건으로 합쳐진다 |
| 경계 | 일자·기간 경계는 **대상자 시간대** 기준이며 열람자 시간대로 다시 자르지 않는다 |

- 소비처는 셋이다 — 드릴다운 기록·분포 탭(11번), 드릴다운 효율 탭(useEfficiency의 팀원 분기), 타임시트 달력·집계 표(12번).
- **0670 이후 팀원 조회가 본인과 같은 위젯 구성을 갖는다.** by_day에 score가 실려 추이 차트가 기록 충실도가 아니라 점수를 그리고, by_category·by_task가 함께 와 카테고리 분포와 태스크별 투입도 본인 화면과 동일하게 렌더된다.
- 드릴다운 기간 피커는 시작일이 종료일보다 뒤이면 조회를 보내지 않는다 — 잘못된 기간의 열람 감사를 남기지 않기 위해서다.

### 3. reassign_task — 담당자 재지정 (RPC · F-TASK-03)

```
reassign_task(p_task_id uuid, p_new_user_id uuid) returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 단계 | 처리 |
|:---:|------|
| ① | 미인증이면 auth.unauthenticated |
| ② | 태스크 조회, 없으면 common.not_found. definer라 이 조회가 RLS를 통과하므로 ③이 필수 방어다 |
| ③ | 태스크의 팀이 조회자의 리딩 팀이거나 조회자가 관리자여야 한다. 아니면 team.not_leader |
| ④ | 새 담당자가 **그 팀 소속**인지 확인. 아니면 team.not_member |
| ⑤ | 연결된 work_log_entries의 task_id 해제(현 담당자 소유 행으로 스코프를 좁혀 실행) |
| ⑥ | tasks.user_id와 task_issues.user_id 갱신 |

- 여섯 단계가 **한 트랜잭션**이며 부분 성공이 없다. **기록 소유권은 이관하지 않는다** — work_log_entries의 user_id는 원 기록자에게 그대로 둔다(효율 무결성).
- **직접 UPDATE는 막힌다** — work_log_entries와 task_issues가 (user_id, task_id) → tasks(user_id, id) 복합 FK를 갖고 ON UPDATE가 NO ACTION이라 tasks.user_id만 바꾸면 문장 끝 RI 검사가 거부한다. 앱은 그 위반을 team.reassign_blocked(409)로 정제해 이 RPC를 쓰게 한다.
- task_issues.user_id는 보고자가 아니라 **대상 태스크의 담당자**라 함께 옮긴다. 이력(ASSIGNED)과 알림은 트리거가 남긴다. 호출부는 태스크 상세와 WBS 행 인라인 편집 둘이다([06_board_tasks.md](./06_board_tasks.md)).

### 4·5. useMyTeams · useIsAdmin — 역할 판정 원천 (직접 쿼리(조회) · F-TEAM-01)

| 항목 | useMyTeams | useIsAdmin |
|------|------|------|
| 질의 | team_members의 team_id·user_id·role·joined_at + teams 임베드, user_id를 본인으로 좁히고 joined_at 정렬 | auth.getUser() 후 profiles의 is_admin 단건 조회 |
| 쿼리 키 · 반환 | ['my-teams'] · 팀·그 팀에서의 내 역할·가입 시각 | ['is-admin'] · boolean(null은 로딩) |

- team_members_select 정책은 "내 팀의 **모든** 행"을 돌려준다 — 본인 필터를 빼면 팀원 전원이 섞인다.
- 둘을 접합한 useTeamRole이 실효 역할을 낸다. **관리자는 팀 소속 의무가 없어** 팀 셀렉트 원천이 리더(리딩 팀)와 관리자(19번)로 갈린다. 이 값은 화면 분기 근거이며 신뢰 경계가 아니다.
- useLedTeams는 정의만 있고 호출부가 0건이다(useTeamRole의 리딩 팀 축이 대신한다).

### 6. useTeamMembers — 팀원 현황 표 (직접 쿼리(조회) · F-TEAM-04)

캐시 축이 셋이며 팀원 수와 무관한 고정 왕복이다.

| 축 | 내용 | 왕복 | 쿼리 키 |
|:---:|------|:---:|------|
| 1 · 기간 무관 | team_members 조회 후 프로필 행 · 최근 기록일(user_id 그룹 + logged_at 최댓값) · 미해결 이슈 수(그룹 + count) · 미완료 태스크 행(user_id, due_at) 넷을 **한 파동**으로 | 1 + 4 | ['team-members', teamId] |
| 2 · 현재 스냅샷 | team_overview를 기간 없이 1회(점수·등급·오늘 휴가) | 1 | ['team-overview', teamId, undefined, undefined] |
| 3 · 기간 의존 | leaves를 (user_id, leave_type) 그룹 + count로 1회. 반차 0.5 가중은 클라이언트 합산 | 1 | ['team-leave-days', from, to, userIds] |

- 표 10열은 표시명·이메일·역할·근무시간·최근 기록일·미해결 이슈·미완료 태스크·마감 초과·효율·휴가 일수다. 정렬·총원 카운트는 클라이언트 처리이며 null은 방향과 무관하게 뒤로 보낸다.
- **마감 초과는 축2가 아니라 축1에서 낸다** — team_overview 값은 팀 무관이라 같은 행에서 미완료보다 마감 초과가 많거나 팝업이 비는 모순이 생긴다. 축1은 선택 팀만 읽어 4종 지표가 모두 팀 한정으로 일치한다. 판정은 **마감 시각 경과(due_at < now())로 전면 통일됐다**(v6) — 시각 비교는 시간대와 무관하므로 담당자 시간대의 오늘을 유도할 필요가 없고, 표의 카운트와 팝업 목록이 같은 술어를 쓴다. 담당자 시간대는 **최근 기록일 환산 축으로만** 남으며 프로필을 못 읽으면 Asia/Seoul로 폴백한다.
- 이슈 집계는 tasks로 가는 FK가 둘이라 관계(task_issues_task_fk)를 명시한 inner 임베드로 팀을 좁힌다 — 생략하면 PostgREST가 300으로 거부한다. 효율 화면도 이 훅을 **기간 없이** 불러 같은 캐시를 재사용한다(대상자 셀렉트 옵션 전용).

### 7. useUnassignedUsers — 미배정 사용자 (직접 쿼리(조회) · F-TEAM-03)

profiles 전체(표시명 정렬)와 team_members의 user_id 목록을 병렬로 읽어 **차집합**을 낸다 — 둘 사이에 FK가 없어 PostgREST 조인이 성립하지 않는다. 키는 ['unassigned-users']다. profiles_select에 관리자 축이 있어 관리자에게만 보이고 비관리자는 결과가 0행이며 이는 권한 오류가 아니다. **알려진 한계**: team_members_select가 관리자의 소속 팀으로 제한돼 관리자가 속하지 않은 팀의 구성원이 미배정으로 보일 수 있다. 배정을 시도하면 복합 PK 위반이 common.conflict(409)로 끊어 잘못된 배정이 성립하지는 않는다.

### 8·9. 팀 지표 팝업 — 서버 쪽 나눔 (직접 쿼리(조회) · F-TEAM-07)

팝업은 넷이고 그중 셋이 서버 쪽 나눔이다.

| 팝업 | 훅 | 질의 | 정렬 | 쿼리 키 |
|------|------|------|------|------|
| 미완료 태스크 | useMemberOpenTasks(overdueOnly=false) | tasks에서 담당자·팀·상태 DONE 아님, count exact 동반 | due_at 오름차순(null 마지막) → sort_key → id | ['team-member-tasks', teamId, 'open', page, perPage, userId] |
| 마감 초과 | useMemberOpenTasks(overdueOnly=true) | 위에 더해 due_at 비어 있지 않음 + **due_at < now()** 를 **서버에서** 좁힘 | 같음 | ['team-member-tasks', teamId, 'overdue', page, perPage, userId] |
| 미해결 이슈 | useMemberOpenIssues | task_issues에서 담당자·상태 OPEN + tasks 관계 명시 inner 임베드로 팀 좁힘 | created_at 내림차순 → id | ['team-member-issues', teamId, page, perPage, userId] |
| 휴가(최근 30일) | useLeaves + 클라이언트 쪽 나눔 | 18번 참조 | leave_date | ['leaves', from, to, userId] |

- select에 count exact를 실어 **정상 경로 왕복 1회**로 목록과 전체 건수를 함께 받는다. total은 현재 쪽 길이가 아니라 필터 전체 건수이며 표의 카운트와 일치해야 한다.
- **perPage가 쿼리 키에 들어간다** — 쪽 크기가 상수가 아니라 다이얼로그 가용 높이와 표본 행 높이를 실측해 5~30 사이에서 산출한 가변값이라, 키에서 빼면 창 크기가 바뀌어도 키가 같아 낡은 쪽 크기의 결과가 그대로 나온다. scope는 open·overdue 캐시를 가른다(서버에서 좁혀 자르므로 부분집합이라도 공유할 수 없다).
- **id 최종 tie-break**는 (user_id, team_id, sort_key)가 겹치는 조가 실재해 필요하다 — PK로 전순서를 만들어 쪽 경계의 중복·누락을 막는다.
- 마지막 쪽을 보는 중 total이 줄면 PostgREST가 416(PGRST103)으로 거부한다. 오류로 죽이지 않고 흡수해 **총건수만 다시 받아** 올바른 쪽 수를 돌려주면 소비처가 다음 렌더에서 접힌다.
- **기준 시각은 한 번만 찍는다** — 쪽 질의와 총건수 재조회가 각각 now()를 부르면 그 사이 경계를 넘은 태스크가 한쪽에만 들어 total이 어긋난다.
- 팀·대상자가 없으면 질의를 켜지 않는다. 무한 스크롤은 쓰지 않는다(팝업 무스크롤 원칙). 휴가만 클라이언트 쪽 나눔인 것은 최근 30일 상한이 이미 있고 useLeaves가 공용 훅이기 때문이다.
- tasks_select·task_issues_select 모두 is_my_member를 포함해 리더·관리자가 팀원 행을 **직접 select**할 수 있다 — definer 경유가 필요한 것은 work_logs 축뿐이다.

### 10. useTaskIssues — 이슈 목록 (직접 쿼리(조회) · F-BOARD-09)

taskId를 주면 그 태스크의 전 상태 이슈를, 주지 않거나 null이면 **팀 집계 모드**로 status가 OPEN인 이슈 전량을 최신순으로 읽는다. 키는 ['task-issues', taskId ?? null]이며 범위는 task_issues_select(보고자 본인 또는 담당자가 내 팀원)가 좁힌다. 팀 집계 모드의 소비처는 칸반 카드의 미해결 이슈 배지 하나이고, 태스크 스레드 모드와 이슈 변이 계약은 [06_board_tasks.md](./06_board_tasks.md)에 있다.

### 11. useTeamDrilldown — 팀원 드릴다운 (직접 쿼리(조회) + 2번 · F-TEAM-08)

| 축 | 원천 | 비고 |
|------|------|------|
| 기록·분포 | 2번 member_summary | 원본 슬롯 목록이 아니라 집계다. 메모 원문은 반환 타입에 없다 |
| 휴가 | leaves 범위 조회(대상자·기간, leave_date 정렬) · 키는 ['team-drilldown', userId, from, to] | leaves_select가 "본인 또는 내 팀원"이라 직접 select로 성립한다(work_logs와 다른 축) |
| 효율 | 이 훅이 담지 않는다 — useEfficiency(from, to, userId)가 같은 member_summary 키를 공유한다 | 왕복·감사 행이 하나로 합쳐진다 |

- 드릴다운 4탭은 화면 축이고 서버 표면은 위 셋뿐이며, 열림 상태의 정본은 URL 쿼리(member)다.

### 12. 타임시트 집계 — 관리자 전용 조회 (직접 쿼리(조회) + 2번 · F-TEAM-16 · F-TEAM-17 · F-TEAM-18)

**TEAM-TIMESHEET는 관리자 전용 조회 전용 표면이다. 확정·재확정·스냅샷·인쇄 경로를 두지 않는다.**

| 항목 | 내용 |
|------|------|
| 단일 원천 | 집계 본체는 **member_summary(definer) 하나**다. 클라이언트가 축을 다시 계산하면 같은 기간이 화면마다 다른 값으로 보인다 |
| 덧붙이는 축 | 대상자·기간의 leaves와 전역 holidays 두 범위 조회를 병렬로 실어 붙인다 — 투입 0분인 날이 미기록인지 정당한 휴무인지 집계만 보고 구분되게 한다 |
| 우선순위 | member_summary 반환에 leave_dates·holiday_dates가 **이미 비어 있지 않으면 그 값이 정본**이고, 비어 있을 때만 위 두 조회 결과로 채운다. 확정본과 미리보기가 갈리지 않게 하려는 분기다 |
| 쿼리 키 | ['timesheet-preview', userId, from, to] — memberSummary와 **키를 나눈다.** 같은 키에 담으면 어느 쪽이 먼저 채우느냐에 따라 leaveDates가 비는 경합이 생긴다 |
| 달력·집계 공유 | 달력 셀용 월 범위 집계(useTimesheetMonthSnapshot)는 preview의 얇은 별칭이다. 선택이 그 달 전체면 키가 일치해 조회가 1건으로 합쳐진다 |
| 대상자 선택 | 팀은 19번(전체 팀), 대상자는 6번(그 팀 팀원)에서 온다 |

- 관리자가 직접 work_logs를 읽으면 조용히 빈 값이 나온다 — definer 함수 경유가 값이 채워지는 유일한 경로다.
- 확정 테이블·create_timesheet·확정 알림·재확정 가드는 라이브에 존재하지 않는다(0610).

### 13~17. 팀·팀원 변이 (직접 쿼리(변이) · F-TEAM-02 · F-TEAM-03 · F-TEAM-05 · F-TEAM-06)

| # | 함수 | 대상 | 앱 선검증 | 서버 판정 |
|:-:|------|------|------|------|
| 13 | createTeam | teams INSERT + RETURNING | 이름 1~50자 | teams_insert가 관리자만 허용. 42501은 team.not_admin(403)으로 오버라이드 |
| 14 | assignTeamMember | team_members INSERT | — | RLS 관리자. 복합 PK 위반은 common.conflict(409) |
| 15 | updateMemberRole | team_members UPDATE(role) | 값은 LEADER·MEMBER 둘뿐 | RLS 관리자 + 마지막 관리자 강등 가드. 0행이면 team.not_admin |
| 16 | updateMemberProfile | profiles UPDATE(display_name·work_start·work_end) | 표시명 1~30자, 근무시간 HH:MM | profiles_update가 본인 또는 관리자. CHECK 위반은 settings.invalid_work_hours(422). 0행이면 team.not_admin |
| 17 | removeTeamMember | team_members DELETE | — | team_members_delete_guard가 그 팀의 담당 **미완료 태스크**가 있으면 team.member_has_tasks(409)로 거부. 0행이면 team.not_admin |

- **역할 축에 ADMIN이 없다.** 전역 관리자 권한은 profiles.is_admin이고 그 변경은 profiles_admin_guard(자기 승격 차단)·profiles_last_admin_guard(마지막 관리자 강등 차단)가 지킨다. 도메인 타입의 ADMIN을 그대로 보내면 enum 캐스팅이 실패한다.
- **UPDATE·DELETE의 RLS 불통과는 0행이다** — 다섯 변이 중 셋(15·16·17)이 RETURNING 행 수를 검사해 실패로 승격한다. 제명 시 기록·휴가는 보존하며 완료 태스크는 이력이라 가드의 판정 대상이 아니다. 시간대는 본인만 바꾸므로 관리자의 프로필 수정 대상은 표시명과 근무시간 둘이다.
- 배정·역할 변경·제명의 알림(TEAM_ASSIGNED · TEAM_MEMBER_JOINED · ROLE_CHANGED · TEAM_REMOVED)은 team_members에 붙은 definer 트리거가 낸다. 변이 래퍼는 알림을 만들지 않는다.

### 18·19. 참조 표면 (F-TEAM-01 · F-TEAM-07 · F-TEAM-08 · F-TEAM-15)

- **useLeaves(from, to, userId)**([14_leaves.md](./14_leaves.md)) — 휴가 지표 팝업(최근 30일, 반차 0.5 가중 합계는 쪽과 무관하게 전체 기준)과 드릴다운 휴가 탭이 쓴다.
- **GET /api/admin/teams**([15_admin.md](./15_admin.md)) — 관리자의 팀 셀렉트 원천이다. 관리자는 팀 소속 의무가 없어 useMyTeams로는 팀을 얻을 수 없다.

## 에러 코드

DB 트리거·RPC는 도메인 코드를 문자열로 RAISE한다. toApiError가 그 메시지를 코드로 승격하지만 **status는 400 고정이고 message가 코드 문자열 그대로**라 토스트에 코드가 샌다. mutations/team.ts의 **refineTeamError**가 상태와 한국어 문안을 되돌리며, message가 코드와 같을 때(RAISE 원문일 때)만 덮어써 호출부가 지정한 문안은 보존한다. **정제** 열이 그 표다 — ✔인 코드는 HTTP 열의 상태와 한국어 문안으로 되돌아가고, — 인 코드는 호출부가 만든 문안을 그대로 쓰거나 정제 대상이 아니다.

| 코드 | HTTP | 발생 조건 | 정제 |
|------|:---:|------|:--:|
| auth.unauthenticated | 401 | 세션 없이 RPC·변이 호출 | ✔ |
| auth.forbidden | 403 | RLS 위반(42501) 기본 매핑 — 팀 컨텍스트에서는 대개 team.not_admin으로 오버라이드된다 | ✔ |
| team.not_admin | 403 | 비관리자의 teams·team_members·타인 profiles 쓰기, 마지막 관리자 강등·제명 가드 | ✔ |
| team.not_leader | 403 | team_overview의 팀이 관할 밖 · member_summary의 대상자가 내 팀원 아님 · reassign_task의 태스크가 관할 밖 | ✔ |
| team.not_member | 403 | reassign_task의 새 담당자가 그 팀 소속이 아님 | ✔ |
| team.field_locked | 403 | 리더 전용 **잠금 5컬럼**(담당자·팀·난이도·시작일·마감) 변경 시도 | ✔ |
| team.reassign_blocked | 409 | 연결 기록이 있어 담당자 직접 UPDATE 불가 — 문안이 재지정 기능을 안내한다 | ✔ |
| team.member_has_tasks | 409 | 미완료 태스크가 남아 제명 불가 — 문안이 재지정 후 재시도를 안내한다 | ✔ |
| team.team_has_tasks | 409 | 태스크가 남은 팀 삭제 불가(tasks_team_fk가 ON DELETE RESTRICT) | ✔ |
| team.assignment_requires_team | 422 | 태스크에 팀을 지정하지 않음 | ✔ |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도 | ✔ |
| task.issue_content_immutable | 403 | 이슈 본문 수정 시도 | ✔ |
| task.issue_resolution_immutable | 403 | 기록된 처리 내용 수정·삭제 시도 | ✔ |
| settings.invalid_work_hours | 422 | 팀원 프로필 수정에서 근무 종료가 시작 이하이거나 시각 형식 오류 | — |
| **efficiency.invalid_period** | **400** | team_overview·member_summary의 기간 NULL·역전·상한 초과. **DB 전용 코드라 앱 소스에 문자열이 없고 코드 그대로 노출된다** | — |
| common.validation_failed | 400 | 팀 이름 1~50자·표시명 1~30자 위반, team_overview에 기간을 한쪽만 넘김 | ✔ |
| common.conflict | 409 | 이미 그 팀에 소속된 사용자 배정(복합 PK 위반) | — |
| common.not_found | 404 | 팀·대상자·태스크 부재 또는 권한 밖(0행) | ✔ |

- 18종이다 — team 9 · task 2 · common 3 · auth 2 · settings 1 · efficiency 1. refineTeamError 정제 표에 오르는 것은 그중 **15종**이다(settings.invalid_work_hours · common.conflict · efficiency.invalid_period 제외). task 접두 2종은 이슈 표면([06_board_tasks.md](./06_board_tasks.md) 소유)이 같은 정제 함수를 지나기 때문에 여기에 있다.
- **efficiency.invalid_period는 전수 80종에 포함된다.** 앱 소스에 문자열이 없어도 드릴다운·효율 화면의 기간 피커가 상한을 검사하지 않아 **발화 경로가 실재**한다 — 화면은 시작일 ≤ 종료일만 보고 조회를 보낸다. 정제 계층을 거치지 않아 상태 400·코드 문자열이 그대로 토스트에 뜬다.
- 직원 관리 경로의 team.handover_target_not_member · team.handover_invalid_target 2종은 [15_admin.md](./15_admin.md) 소유이며 이 둘을 더하면 team 접두는 11종이 된다.
- 화면 계층 보정이 하나 더 있다 — 관리 컨트롤이 관리자에게만 렌더되므로 team.not_admin은 실제로는 대부분 마지막 관리자 보호이고, common.conflict는 "역할 변경을 쓰라"로 다시 쓴다. 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 06_api 미러는 [02_errors.md](./02_errors.md)다.

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|------|------|------|
| teams | 조회(내 팀·관리자 전체) · INSERT(13) | 소속 또는 관리자 읽기 · 쓰기는 관리자 |
| team_members | 조회(4·6·7) · INSERT·UPDATE·DELETE(14·15·17) | 내 팀의 모든 행 읽기 · 쓰기는 관리자. DELETE 전 가드가 미완료 태스크를 검사한다 |
| team_access_logs | team_overview · member_summary가 append | **세션 INSERT 정책이 없다.** append-only이며 definer 집계 함수만 기록한다 |
| profiles | 조회(4·5·6·7) · UPDATE(16) | 본인·같은 팀·관리자 읽기 · 쓰기는 본인 또는 관리자. is_admin은 가드 2종이 따로 잠근다 |
| tasks | 조회(6·8) · reassign_task가 담당자 갱신 | 본인 + 팀 확장. 컬럼 가드가 리더 전용 **5컬럼**을 잠근다 |
| task_issues | 조회(6·9·10) · reassign_task가 담당자 갱신 | 보고자 본인 또는 담당자가 내 팀원 |
| work_logs · work_log_entries | **직접 접근 없음.** member_summary가 definer로 집계하고 reassign_task가 연결을 해제한다 | SELECT 정책이 본인 전용이며 팀 읽기 확장이 없다 |
| leaves | 조회(6·11·12·18) | 본인 또는 내 팀원 읽기 · 쓰기는 본인 |
| holidays | 조회(12) | 전원 읽기 · 쓰기 정책 없음(service role 전용) |
| categories · app_settings · notification_settings · daily_work_schedules | member_summary·코어가 definer로 읽는다 | 효율 분모·등급 컷오프의 입력이다([08_efficiency.md](./08_efficiency.md)). **배분 계수(categories.productivity_weight)는 v6에서 폐지됐다** |

## 추적성

| 기능ID | 기능명 | 표면 |
|------|------|------|
| F-TEAM-01 | 팀 관리 접근·관리 대상 팀 선택 | 4 · 5 · 19 |
| F-TEAM-02 | 팀 만들기(관리자) | 13 |
| F-TEAM-03 | 팀원 배정(관리자) | 7 · 14 |
| F-TEAM-04 | 팀원 현황 표 10열·정렬·총원 카운트 | 6(축1·축3) · 1(축2) |
| F-TEAM-05 | 인라인 역할 변경·팀원 프로필 수정 | 15 · 16 |
| F-TEAM-06 | 팀원 제명(미완료 태스크 가드) | 17 |
| F-TEAM-07 | 팀 지표 팝업 4종 | 8(2모드) · 9 · 18 |
| F-TEAM-08 | 팀원 드릴다운(4탭·기간 피커·딥링크·감사 고지) | 2 · 11 · 18 |
| F-TEAM-09 ~ F-TEAM-14 | 직원 관리(게이트·목록·초대·재발송·취소·비활성화·재활성화·인수인계) | 소유는 [15_admin.md](./15_admin.md) |
| F-TEAM-15 | 타임시트 접근·팀·대상자 선택 | 19 · 6 |
| F-TEAM-16 | 타임시트 달력(월 이동·드래그·셀 요약·키보드) | 12 · 2 |
| F-TEAM-17 | 일자 상세 팝업·기간 지정·선택 요약·집계 표 | 12 · 2 |
| F-TEAM-18 | 타임시트 조회 전용 원칙·빈 상태 | 12번의 단일 원천 계약(확정·인쇄 표면 없음) |
| F-TASK-03 | 리더 전용 필드 편집 — 담당자 재지정 | 3 |
| F-BOARD-09 | 카드 메타 표시 — 미해결 이슈 배지 | 10 |

- TEAM 18기능 중 본 문서가 표면을 담는 것은 12개(F-TEAM-01~08 · F-TEAM-15~18)이고 나머지 6개(F-TEAM-09~14)는 15_admin 소유다. 다른 접두 2기능(F-TASK-03 · F-BOARD-09)을 더해 표는 15행이다.
- 대응 화면은 TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET 셋이다(ADMIN-USERS는 15_admin).

## 관련 문서

- 전역 규약 → [01_conventions.md](./01_conventions.md) · 에러 코드 미러 → [02_errors.md](./02_errors.md)
- 효율 표면 계약 → [08_efficiency.md](./08_efficiency.md) · 태스크·이슈 표면 → [06_board_tasks.md](./06_board_tasks.md) · 휴가 → [14_leaves.md](./14_leaves.md) · 직원 관리·handover_user → [15_admin.md](./15_admin.md)
- 팀 테이블·감사 원장 → [../05_database/12_teams.md](../05_database/12_teams.md) · 함수·트리거 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · RLS 정책 정본 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 기능 명세 → [../02_features/14_team.md](../02_features/14_team.md) · 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · 화면 명세 → [../07_screen/12_team.md](../07_screen/12_team.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) · 팀 RBAC·열람 감사 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md) · 위협 모델 → [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
