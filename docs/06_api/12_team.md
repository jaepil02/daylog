# 06_api / 12 팀·권한·타임시트 (TEAM)

> **대상**: TEAM 도메인 — team_overview · member_summary · my_access_history, 팀 관리(생성·배정·역할 변경·제명), 담당자 재지정, 타임시트 확정·조회·내보내기
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — create_timesheet 처리 순서에 ③′(leave_dates·holiday_dates 2키 추가 — data 7키)를 명문화(F-TEAM-17 이행 방식) · team_overview 기간 인자 부재 정합
> **개정일**: 2026-07-28 — #16 타임시트 내보내기를 인쇄 단일 경로로 축소한다(CSV 폐지)
> **원천**: [../02_features/14_team.md](../02_features/14_team.md)(F-TEAM-01~18) · .omc/handoffs/design_contract.md(D-02 하이브리드 RBAC · D-04 팀장 열람 범위 · D-12 열람 감사) · [../05_database/12_teams.md](../05_database/12_teams.md) · [../05_database/13_timesheets.md](../05_database/13_timesheets.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(팀 집계 4종 · reassign_task · create_timesheet) · [../../0724_meet.md](../../0724_meet.md)(11번 타임시트 달력)

**이 문서가 팀 화면 데이터 조회의 정의처다.** work_logs·work_log_entries에는 팀 읽기 확장 정책이 없으므로(D-04) 팀장·관리자가 팀원 기록을 직접 select하면 오류가 아니라 **0행**이 돌아온다. 팀원 데이터를 여는 유일한 수단은 **팀 집계 definer 4종**이며, 그중 감사 행을 남기는 셋(team_overview · member_summary · member_task_entries)이 팀원 데이터를 반환한다. 넷 모두 **반환 타입에 memo가 없다.**

| 팀 화면이 필요로 하는 것 | 계층 | 함수·경로 | memo 반환 | 감사 | 소유 문서 |
|--------------------------|:----:|----------|:---------:|:----:|----------|
| 구성원 요약 표(기록률·효율·등급·미완료·미해결·휴가) | 3 | **team_overview(p_team_id)** | 없음 | 1인 1행 | 본 문서 #3 |
| 팀원 상세 집계(일자별·카테고리별·태스크별·효율 성분) | 3 | **member_summary(p_user_id, p_from, p_to, p_scope)** | 없음 | 1행 | 본 문서 #4 |
| 팀원의 특정 태스크 투입 **내역**(슬롯 단위) | 3 | **member_task_entries(p_task_id, p_from, p_to)** | 없음 | 1행 | [06_board_tasks.md](./06_board_tasks.md) #3c |
| 본인 피열람 이력 | 3 | my_access_history() | 해당 없음 | 없음 | 본 문서 #5 |
| 팀원 tasks · leaves · notification_settings · daily_work_schedules | 1 | 리더 읽기 확장 select | 해당 없음 | 없음 | 본 문서 #13 외 |
| 팀원 work_logs · work_log_entries 원시 행 | — | **경로 없음** | — | — | — |

**리더 읽기 확장 4종의 원시 select는 감사에 잡히지 않는다**(한계 등재) — 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없다. 그래서 팀원 데이터를 집계해 보여주는 화면은 definer 함수를 경유하고, 원시 select는 **목록·달력 렌더용으로만** 쓴다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| **하이브리드 RBAC** | 관리자는 profiles.is_admin 전역 판정, LEADER·MEMBER는 team_members.role 팀별 부여다. 계층은 ADMIN ⊃ LEADER ⊃ MEMBER이며 관리자의 열람 범위는 **전사**다. user_role enum에 ADMIN 값을 두지 않는다 |
| 판정 헬퍼 | private.is_my_member는 **호출자가 관리자면 전역 true**를 반환한다. 리더 읽기 확장 4종과 팀 집계 함수의 검증이 전부 이 헬퍼 하나를 쓰므로 관리자의 전사 열람이 한 곳에서 성립한다 |
| 초입 검증 | definer 함수는 RLS가 걸리지 않으므로 **초입 검증이 유일한 접근 통제**다 — team_overview는 p_team_id ∈ led_team_ids() 또는 is_admin(), member_summary는 p_user_id = 본인 또는 is_my_member(p_user_id)다 |
| memo 미유출 | 팀 집계 definer **넷 모두** 반환 타입에 memo가 없다. 태스크 제목은 팀장이 이미 tasks_select로 보는 값이고 기록 메모는 그렇지 않다 — 이 경계가 반환 스키마에 굳어 있다 |
| 감사 | 열람과 기록이 같은 트랜잭션에 묶인다. team_access_logs에는 사용자 세션 INSERT 정책이 없어 **함수를 거치지 않은 열람은 기록될 수 없고, 거친 열람은 반드시 기록된다** |
| 자기 열람 | 열람자 = 대상이면 감사 행을 남기지 않는다 — 팀장이 자기를 포함한 팀 집계를 볼 때 자기 행까지 남기면 실제 타인 열람이 묻힌다 |
| 팀 쓰기 | teams · team_members 쓰기는 **관리자 전용**이다. 팀장이 자기 팀에 사람을 넣고 빼면 팀 경계를 팀장이 정하게 되어 관리자의 조직 편성 권한이 무의미해진다 |
| 담당자 변경 | tasks.user_id 직접 UPDATE로 담당자를 바꾸지 않는다 — **reassign_task RPC가 유일한 경로**다 |
| 타임시트 | 확정 스냅샷은 불변이다. 재확정은 기존 행 대체 표시 + 새 행 생성이며 UPDATE는 superseded_at만 허용한다 |
| 낙관적 갱신 | **적용하지 않는다.** 배정·역할 변경·제명·재지정·타임시트 확정은 되돌릴 수 없거나 부수 효과(태스크 팀 회수·기록 연결 해제)를 동반한다 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | 조회 | useMyTeams — 내 팀·역할 | 소속 팀원·관리자(전사) | — | F-TEAM-01·02 |
| 2 | 조회 | useTeamMembers(teamId) — 팀원 명단 | 같은 팀·관리자 | 오프셋 | F-TEAM-03 |
| 3 | **RPC(definer)** | **team_overview**(p_team_id) | 팀장(리딩 팀)·관리자 | — | F-TEAM-04·12 |
| 4 | **RPC(definer)** | **member_summary**(p_user_id, p_from, p_to, p_scope) | 본인·팀장(관할)·관리자 | 범위 쿼리 | F-TEAM-05 · F-EFF-11 |
| 5 | **RPC(definer)** | **my_access_history**() | 본인 | 오프셋 | F-TEAM-06 · F-SET-11 |
| 6 | 조회 | useUnassignedUsers — 미배정 사용자 | **관리자** | 오프셋 | F-TEAM-13 |
| 7 | 변이 | createTeam | **관리자** | — | F-TEAM-13 |
| 8 | 변이 | assignTeamMember | **관리자** | — | F-TEAM-13 |
| 9 | 변이 | updateMemberRole | **관리자** | — | F-TEAM-14 |
| 10 | 변이 | removeTeamMember — 제명·탈퇴 | **관리자** | — | F-TEAM-14 |
| 11 | 변이 | assignTask — 팀 태스크 할당·난이도·제한 시간 | 팀장·관리자 | — | F-TEAM-09·11 |
| 12 | **RPC(definer)** | **reassign_task**(p_task_id, p_new_user_id) | 팀장(관할)·관리자 | — | F-TEAM-10 |
| 13 | 조회 | 팀원 휴가·근무 스케줄 — 리더 읽기 확장 | 팀장·관리자 | 범위 쿼리 | F-TEAM-07·08 |
| 14 | **RPC** | **create_timesheet**(p_target_user_id, p_period_start, p_period_end) | **관리자** | — | F-TEAM-17 |
| 15 | 조회 | useTimesheets — 타임시트 목록·상세 | 관리자·대상 본인 | 오프셋 | F-TEAM-16·18 |
| 16 | 조회(파생) | 타임시트 인쇄 내보내기 | 관리자·대상 본인 | — | F-TEAM-17 |
| 17 | 조회(파생) | 실시간 팀 동기화 구독 | 팀장·관리자 | — | F-TEAM-15 |

- 표면 17개 중 조회 7 · 변이 5 · RPC 5(definer 4 · invoker 1)이며 Route Handler는 없다.
- 계정 발급·비활성화·인수인계는 관리자 서버 경로가 소유한다 → [15_admin.md](./15_admin.md)

## 상세

### 1. useMyTeams — 내 팀·역할 조회 (F-TEAM-01·02)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['my-teams'] |
| 반환 | team_id · team_name · **role**(LEADER·MEMBER) · joined_at |
| 권한 | teams_select — id ∈ my_team_ids() OR is_admin(). **관리자는 전사 팀 목록을 본다** |
| 관리자 | 팀 소속 의무가 없어 my_team_ids()가 빈 집합일 수 있다. is_admin() 축이 없으면 관리자가 전사 팀 목록을 못 보고 팀 생성 직후의 반환도 0행이 된다 |
| 소비처 | 네비게이션 팀 메뉴 노출 · 팀 화면 진입 · 팀 선택기 |

### 2. useTeamMembers — 팀원 명단 (F-TEAM-03)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['team-members', teamId] |
| 반환 | user_id · display_name · email · avatar_url · role · joined_at |
| 조인 | profiles(같은 팀 축으로 열려 있다) |
| 권한 | team_members_select — team_id ∈ my_team_ids() OR is_admin() |
| **페이지네이션** | **오프셋**(기본 20 · 상한 100). 사내 인원 규모라 깊은 페이지 비용이 없고 이름 정렬이 안정적이다 |

- **이 조회는 명단이지 집계가 아니다.** 기록률·효율은 여기 없고 #3이 반환한다.

### 3. team_overview — 팀 구성원 요약 (RPC · definer · F-TEAM-04·12)

```
team_overview(p_team_id uuid)
RETURNS TABLE (
  user_id            uuid,
  display_name       text,
  avatar_url         text,
  logged_slots       integer,
  total_slots        integer,
  log_rate           numeric,
  score              numeric,
  grade              efficiency_grade,
  open_task_count    integer,
  overdue_task_count integer,
  open_issue_count   integer,
  on_leave_today     boolean
)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(팀 집계 · **security definer** · VOLATILE) |
| 쿼리 키 | ['team-overview', teamId] |
| **초입 검증** | p_team_id ∈ led_team_ids() **또는** is_admin(). 불통과는 **team.not_leader(403)** |
| **감사** | 그 팀 구성원 수만큼 TEAM_OVERVIEW 행을 남긴다(1인 1행). **열람자 자신은 제외**한다 |
| memo | **반환 컬럼 12개 어디에도 텍스트 기록이 없다** — 표시명·사진 경로와 정수·비율뿐이다 |
| 효율 출처 | score·grade는 이 함수가 자체 계산하지 않고 **private.calc_efficiency_core를 호출해 받는다**. 산식을 다시 쓰면 같은 사람의 점수가 팀 목록과 팀원 상세에서 달라진다 |
| 실패 | team.not_leader(403) · common.not_found(404) — 존재하지 않는 팀 |

- **팀 효율 다건 조회용 별도 RPC를 두지 않는다.** 이 함수가 이미 구성원별 score·grade를 반환하므로 N+1이 없고 감사도 함께 남는다. 같은 일을 하는 invoker 함수를 병행하면 **검증·감사 없이 0으로 채워진 값을 내는 경로**가 계속 열려 있게 된다.
- **미해결 이슈·미완료 태스크 집계(F-TEAM-12)** 는 open_issue_count · open_task_count · overdue_task_count다. 이 값들을 tasks·task_issues 직접 조회로 다시 세지 않는다 — 리더 읽기 확장으로 셀 수는 있으나 그러면 기록률과 다른 시점의 값이 섞인다.
- VOLATILE인 이유는 감사 INSERT를 하기 때문이다. 플랜 캐시 최적화를 받지 못하는 것이 감사를 함수 안에 둔 대가다.

### 4. member_summary — 팀원 상세 집계 (RPC · definer · F-TEAM-05 · F-EFF-11)

```
member_summary(
  p_user_id uuid,
  p_from    date,
  p_to      date,
  p_scope   access_scope DEFAULT 'MEMBER_DETAIL'
) RETURNS jsonb
```

**반환 jsonb 구조 — 5키 고정**

```json
{
  "period": { "from": "2026-07-01", "to": "2026-07-25" },
  "totals": {
    "logged_slots": 210, "skipped_slots": 12, "total_slots": 256, "log_rate": 0.82,
    "focus_rate": 0.79, "plan_rate": 0.6, "due_rate": 0.833,
    "estimate_rate": 0.88, "score": 74.1, "grade": "B"
  },
  "by_day":      [ { "day": "2026-07-01", "logged_slots": 14, "skipped_slots": 1, "total_slots": 16, "log_rate": 0.875, "entry_count": 18 } ],
  "by_category": [ { "category_id": "…", "name": "개발", "color": "#3B82F6", "minutes": 1830, "share": 0.61 } ],
  "by_task":     [ { "task_id": "…", "title": "결제 모듈 리팩터링", "status": "DONE", "estimated_minutes": 480, "actual_minutes": 525 } ]
}
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(팀 집계 · **security definer** · VOLATILE) |
| 쿼리 키 | ['member-summary', from, to, scope, userId] |
| **초입 검증** | p_user_id = auth.uid() **또는** is_my_member(p_user_id). 불통과는 **team.not_leader(403)** |
| **감사** | p_scope 인자값으로 1행. **열람자 = 대상이면 기록하지 않는다** |
| p_scope 값 | MEMBER_DETAIL(기본) · **EFFICIENCY**(효율 탭) · LEAVE(휴가 탭) · SCHEDULE(근무시간 탭) · TEAM_OVERVIEW |
| memo | **memo 키가 없고 항목 원문을 담는 키도 없다.** 반환을 레코드·원시 행 배열로 확장하는 것을 금지한다 |
| 효율 출처 | totals·by_day의 효율 성분은 private.calc_efficiency_core의 반환이다 |
| 실패 | team.not_leader(403) · efficiency.invalid_period(422) · common.not_found(404) |

- **팀원 1인 상세의 효율 경로가 p_scope = EFFICIENCY다**(F-EFF-11) — 팀 구성원 전원의 score·grade는 team_overview가 반환하므로 팀원 효율 반환 경로는 이 둘이다. public.calc_efficiency에는 대상 지정 인자가 없어 팀원 효율을 세션에서 조회하는 경로 자체가 없으며, 그 호출이 곧 감사 행이다 — **화면 계약이 아니라 시그니처가 강제**하므로 06_api·07_screen의 준수 여부와 무관하게 성립한다([08_efficiency.md](./08_efficiency.md)).
- **p_scope는 화면이 어느 축으로 진입했는지를 넘긴다.** 팀장이 값을 속여 넘길 수 있지만 **열람 사실 자체는 남으므로** 감사 목적("누가 누구를 언제 봤는가")은 달성된다.
- **본인 조회에도 이 함수를 쓸 수 있다**(p_user_id = 본인). 이때는 감사 행을 남기지 않으며, 본인 화면은 보통 calc_efficiency + stats_* 조합을 쓴다.
- by_task[]의 title은 담당자가 지은 업무명이라 팀장이 이미 tasks_select로 보는 값이다. by_category[]의 name은 전사 공용 카테고리 이름이다. 둘 다 기록 메모와 성격이 다르다.
- **by_task[]가 타인 태스크 투입 시간의 유일한 원천이다**(F-TASK-02): 태스크 상세를 여는 팀장·관리자는 stats_task_minutes를 부르지 않는다 — invoker라 **호출자 본인의 기록만** 집계되어 오류 없이 잘못된 값을 낸다([06_board_tasks.md](./06_board_tasks.md) #3c).
- **일자별 × 태스크별 교차 내역은 이 함수가 반환하지 않는다**: by_task[]는 태스크 단위 합계, by_day[]는 일자 단위 합계라 둘을 조합해도 "그 태스크에 어느 날 얼마"가 나오지 않는다. **5키 구조는 D-04의 강제 지점이라 키를 늘려 해결하지 않고 별도 함수로 축을 분리한다** — 그 축은 팀 집계 definer 4종 중 하나인 **member_task_entries**가 맡으며 반환 타입에 memo가 없다는 제약은 동일하다([06_board_tasks.md](./06_board_tasks.md) #3c).

### 5. my_access_history — 피열람 이력 (RPC · definer · F-TEAM-06 · F-SET-11)

```
my_access_history()
RETURNS TABLE (accessed_at timestamptz, viewer_name text, scope access_scope, team_name text)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(팀 집계 · **security definer** · VOLATILE) |
| 쿼리 키 | ['access-history', page] |
| 권한 | **인자가 없고 target_user_id = auth.uid()로 고정 조회**한다 |
| **감사** | **기록하지 않는다** — 본인이 자기 이력을 보는 행위다 |
| definer 근거 | 열람자의 표시명을 붙여야 하는데 profiles_select의 팀 축에 가려 관리자·타 팀 리더가 0행으로 보인다 |
| **페이지네이션** | **오프셋**(기본 20 · 상한 100). 총 건수 표시가 화면 요건이다 |
| 정렬 | accessed_at DESC |
| 화면 | 설정 화면(SET-MAIN)의 열람 이력 섹션 |

- **감사는 감시받는 쪽의 권리다** — team_access_logs의 SELECT는 열람 대상(target_user_id)에게 열리고 열람자 자신에게는 열리지 않는다. 관리자는 전사 감사를 위해 예외다.
- 사용자 세션에 INSERT 정책이 없어 감사 행을 심거나 지울 수 없다.

### 6. useUnassignedUsers — 미배정 사용자 조회 (관리자 · F-TEAM-13)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['unassigned-users', page] |
| 조건 | team_members에 행이 없는 profiles |
| 권한 | **관리자**. profiles_select의 is_admin() 축이 이 조회를 성립시킨다 — 신규 발급 계정은 팀 미배정으로 시작하므로 팀 축(shares_team)만으로는 어떤 관리자에게도 보이지 않아 배정 자체가 불가능하다 |
| **페이지네이션** | 오프셋(기본 20 · 상한 100) |

### 7~10. 팀 관리 (관리자 · F-TEAM-13·14)

| # | 표면 | 처리 | 실패 |
|:-:|------|------|------|
| 7 | createTeam | teams INSERT(name 1~30자 UNIQUE · description) | team.not_admin(403) · common.validation_failed(400) |
| 8 | assignTeamMember | team_members INSERT(team_id, user_id, role) | team.not_admin(403) · common.validation_failed(400) — 중복 배정 |
| 9 | updateMemberRole | team_members UPDATE(role: LEADER ↔ MEMBER) | team.not_admin(403) |
| 10 | removeTeamMember | team_members DELETE | team.not_admin(403) · team.last_admin_protected(409) |

- **역할 값은 LEADER·MEMBER 둘뿐이다.** ADMIN 값을 부여하는 경로를 두지 않는다 — 관리자 판정은 profiles.is_admin 단일 정본이며, 관리자 권한 부여·해제는 프로필 표면이다([09_settings.md](./09_settings.md)).
- **제명의 부수 효과**: team_members_cleanup 트리거가 그 사용자의 tasks.team_id를 NULL로 회수한다(팀 태스크가 개인 태스크로 남는다). 클라이언트는 제명 후 ['tasks'] · ['team-overview', teamId]를 무효화한다.
- **팀 삭제는 태스크를 지우지 않는다** — teams DELETE 시 tasks.team_id가 SET NULL로 끊겨 개인 태스크로 남는다.
- 관리자 권한 해제·제명이 시스템의 마지막 관리자를 없애면 profiles_last_admin_guard가 거부한다(team.last_admin_protected 409).

### 11. assignTask — 팀 태스크 할당·난이도·제한 시간 (F-TEAM-09·11)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 insert·update) |
| 할당 생성 | 리더·관리자가 담당자를 지정해 태스크를 만든다 — created_by는 본인, 담당자는 관할, team_id는 리딩 팀(관리자는 전사)이어야 한다([06_board_tasks.md](./06_board_tasks.md) createTask 리더 분기) |
| 리더 전용 컬럼 | **difficulty · estimated_minutes**를 리더·관리자만 바꾼다. 팀원이 바꾸면 tasks_column_guard가 거부한다(team.field_locked 403) |
| 교차 팀 방어 | 두 팀 이상을 리딩하는 리더가 T1 태스크를 T2 소속 팀원에게 할당하는 조합은 정책만으로 통과하므로 **가드가 담당자의 그 팀 소속을 검증**한다(team.not_member 403) |
| 담당자 필터 | 보드의 담당자 필터는 클라이언트 필터다 — 리더 읽기 확장으로 관할 팀원 태스크가 이미 조회에 포함된다 |
| 실패 | team.field_locked(403) · team.not_member(403·422) · common.not_found(404) |

- **난이도는 공수 정확도의 상한 계수다**(1 + 0.1 × difficulty). 담당자가 스스로 올릴 수 있으면 점수를 만들 수 있어 팀 태스크에서는 리더 전용으로 잠근다.

### 12. reassign_task — 담당자 재지정 (RPC · **definer 예외** · F-TEAM-10)

```
reassign_task(p_task_id uuid, p_new_user_id uuid) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 7번 · **security definer** — 14종 중 유일한 definer) |
| 처리 순서 | ① 호출자가 그 태스크 팀의 리더 또는 관리자인지 검증 ② 새 담당자가 같은 팀 소속인지 검증 ③ **연결된 work_log_entries.task_id를 NULL로 해제**(범위를 현 담당자 소유로 좁힌다) ④ tasks.user_id를 새 담당자로 UPDATE |
| definer 근거 | work_log_entries는 **본인만 쓰기 정책**이라 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없다. definer 권한은 ③④에만 쓰고 권한 경계는 ①②의 초입 검증이 세운다 |
| **기록 이관 금지** | 항목의 user_id는 **원 기록자에게 그대로 둔다**. 소유권을 옮기면 두 사람의 효율 지표가 소급 왜곡되고 실제 투입자의 이력이 사라진다 |
| 실패 | team.not_leader(403) · team.not_member(403) · common.not_found(404) |
| 이력 | tasks.user_id 변경이 ASSIGNED 이력 행을 남긴다 |
| 낙관적 갱신 | 적용하지 않는다 — 기록 연결 해제가 함께 일어난다 |
| 무효화 | ['tasks'] · ['task', id] · ['task-activities', …] · ['task-minutes', …] · ['team-overview', teamId]를 함께 무효화한다 |

- **담당자 직접 UPDATE를 막는 이유**: user_id만 바꾸면 이전 담당자의 기록 항목이 복합 FK (user_id, task_id) → tasks (user_id, id)를 위반한다. 그 위반을 team.reassign_blocked(409)로 좁혀 "재지정 RPC를 쓰라"는 신호로 만든다([02_errors.md](./02_errors.md)).
- ③④ 순서면 복합 FK 위반 창이 열리지 않아 FK를 지연 검사로 선언할 필요가 없다.

### 13. 팀원 휴가·근무 스케줄 조회 (F-TEAM-07·08)

리더 읽기 확장 4종 중 둘이며 **1계층 select**다.

| 대상 | 쿼리 키 | 정책 축 | 소유 문서 |
|------|--------|---------|----------|
| 팀원 휴가·팀 휴가 캘린더 | ['leaves', from, to, userId] | leaves_select — user_id = uid OR is_my_member(user_id) | [14_leaves.md](./14_leaves.md) |
| 팀원 일별 근무 스케줄 | ['work-schedules', from, to, userId] | daily_work_schedules_select — 같은 축 | [13_work_schedules.md](./13_work_schedules.md) |

| 항목 | 내용 |
|------|------|
| 권한 | 읽기만 확장한다. **쓰기는 본인 전용**이다 — 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다 |
| 페이지네이션 | 범위 쿼리(달력 단위). 기간 상한을 서버가 검증한다 |
| 감사 | **남지 않는다**(한계). 집계 화면은 member_summary(p_scope = LEAVE·SCHEDULE)를 경유해 감사를 남긴다 |
| 용도 | 팀 휴가 캘린더·근무 스케줄 달력의 **렌더 데이터**로만 쓴다 |

- **나머지 두 확장(tasks · notification_settings)** 도 같은 성격이다 — tasks는 [06_board_tasks.md](./06_board_tasks.md), notification_settings는 [09_settings.md](./09_settings.md)가 소유한다.

### 14. create_timesheet — 타임시트 확정 (RPC · F-TEAM-17)

```
create_timesheet(p_target_user_id uuid, p_period_start date, p_period_end date) RETURNS uuid
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 14번 · security invoker) |
| 권한 | **관리자 전용**(is_admin()). 팀장은 확정할 수 없다 |
| 처리 순서 | ① is_admin() 확인 ② p_period_end >= p_period_start 확인 ③ **member_summary(p_target_user_id, p_period_start, p_period_end)를 호출해 집계 jsonb를 얻는다** ③′ 같은 기간의 **휴가 일자·공휴일 일자를 읽어 leave_dates·holiday_dates 두 키로 더한다** ④ 같은 대상·기간의 현행 확정본이 있으면 superseded_at을 now()로 마킹 ⑤ 새 행 INSERT(created_by = 세션 사용자) |
| 출력 | 새 타임시트 id |
| 실패 | team.not_admin(403) · common.validation_failed(400) · team.timesheet_superseded(409) |
| 낙관적 갱신 | 적용하지 않는다 |

- **③이 이 함수의 핵심이다**: work_logs·work_log_entries가 소유자 전용이라 invoker로는 관리자가 만든 스냅샷이 항상 빈 값이 된다. definer 집계 함수에 위임하면 ㉠ 집계가 실제로 채워지고 ㉡ 반환에 memo가 없어 유출이 없으며 ㉢ **감사 행이 함께 남는다**. 세 성질이 한 호출로 확보된다.
- **③′이 필요한 이유**: member_summary 반환은 period·totals·by_day·by_category·by_task **5키**이고 휴가·공휴일 축을 담지 않는다. 확정 후 원본 휴가가 바뀌면 "이 사람이 이 기간에 며칠 쉬었는가"가 소급 변하므로 확정 시점의 사실로 함께 굳힌다 — data는 **7키**가 된다. 이 두 축은 관리자 세션에서 leaves 리더 확장·holidays 전역 읽기로 읽히므로 definer 위임이 필요하지 않다(집계만 위임한다).
- ④⑤가 한 트랜잭션에 있어야 부분 UNIQUE가 순간적으로 두 현행본을 허용하는 창이 열리지 않는다.
- **스냅샷 = 확정**: data는 생성 시점 집계의 사본이다. 이후 원본 기록이 바뀌어도 확정본은 소급 변경되지 않는다 — 정산 근거 자료의 무결성이 이 불변성에 걸려 있다.
- 확정된 스냅샷의 data·기간을 바꾸려 하면 컬럼 가드가 거부한다(team.timesheet_immutable 403). DELETE 정책도 없다.

### 15. useTimesheets — 타임시트 조회 (F-TEAM-16·18)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['timesheets', page, targetUserId] |
| 권한 | timesheets_select — **is_admin() OR target_user_id = 본인**. 팀장에게는 열리지 않는다 |
| 반환 | id · target_user_id · period_start · period_end · **data**(집계 스냅샷) · created_by · superseded_at · created_at |
| **created_by 타입** | **nullable이다**(확정자 계정 삭제 시 SET NULL). 응답 타입에서 non-null로 가정하지 않는다. 화면은 NULL을 **"확정자 불명"으로 그대로 표시**하고 임의 대체 문구로 덮지 않는다 — 덮으면 감사할 때 실제 확정자가 있는 행과 구분되지 않는다 |
| **페이지네이션** | **오프셋**(기본 20 · 상한 100). 확정일 정렬이 안정적이고 총 건수가 화면 요건이다 |
| 필터 | 현행본만 보려면 superseded_at IS NULL로 좁힌다. 재확정 이력은 대상·기간이 같은 행을 시간순으로 나열해 보여준다 |

- **화면은 달력 형태다**(F-TEAM-16 · 미팅 11): 관리자가 대상자를 고르고 달력에서 기간을 선택하면 일자별 기록 슬롯 수·근무 슬롯 수와 휴가·공휴일 표기가 그려지고, 미리보기 후 확정한다. **미리보기는 member_summary를 직접 호출**하며 그 호출도 감사에 남는다.
- **내 타임시트 확정본 확인(F-TEAM-18)** 은 같은 조회를 target_user_id = 본인으로 쓴다. 대상자 본인은 자기 확정본을 읽을 수 있으나 만들 수는 없다.

### 16. 타임시트 인쇄 내보내기 (파생 · F-TEAM-17)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) — **클라이언트에서 생성한다.** 서버 엔드포인트를 두지 않는다 |
| 원천 | #15가 반환한 data jsonb. **다시 집계하지 않는다** — 확정 스냅샷을 그대로 직렬화해야 인쇄물과 화면이 같은 값을 갖는다 |
| 형식 | 읽기 전용 월 달력 그리드(화면과 같은 표현) + 선택 요약 스트립 + 카테고리별·태스크별 합계 표 |
| 매체 | 브라우저 인쇄(@media print). CSV 등 별도 파일 내보내기 형식은 두지 않는다 |
| 권한 | 조회 권한과 같다(관리자·대상 본인) |
| memo | **인쇄물에도 memo가 없다** — 원천 data에 애초에 없다 |

- **서버 내보내기 표면을 두지 않는 이유**: 스냅샷이 이미 클라이언트에 와 있고, 서버에서 다시 만들면 두 경로의 집계가 갈릴 수 있으며 그 경로가 새로운 감사 사각이 된다.

### 17. 실시간 팀 동기화 (파생 · F-TEAM-15)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) — Supabase Realtime postgres_changes 구독 |
| 대상 | **tasks** 변경(할당 → 팀원 화면 · 착수 → 팀장 화면) |
| 채널 | 팀 단위 채널(team-tasks:{teamId})에 tasks의 INSERT·UPDATE를 구독한다 |
| 격리 | 구독에도 RLS가 적용돼 관할 밖 태스크는 수신되지 않는다. **DELETE 이벤트에는 RLS가 적용되지 않으므로** 격리 계약을 INSERT·UPDATE에 한정하고 DELETE를 격리 전제로 쓰는 로직을 두지 않는다 |
| 순서 | **채널 구성 → 구독 → 구독 성립 확인 → 초기 select** 순서를 지킨다. 초기 select를 먼저 하면 그 사이에 도착한 변경이 어느 쪽에도 잡히지 않는다 |
| 범위 | **work_logs·work_log_entries는 구독하지 않는다** — 팀 확장 정책이 없어 이벤트가 오지 않으며, 온다 해도 D-04 위반이다 |
| 정리 | 화면을 떠날 때 구독을 해제한다 |
| 우선순위 | P2 · 출처는 편의다. 구독이 없어도 화면 재조회로 같은 결과에 도달한다 |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| team.not_member | 403·422 | 팀 미소속 사용자의 팀 자원 접근(403) · 같은 팀이 아닌 사용자를 담당자로 지정(422) |
| team.not_leader | 403 | 리딩 팀이 아닌 팀의 집계 조회 · 관할 밖 팀원 상세 조회 · 권한 없는 재지정 |
| team.not_admin | 403 | 팀 생성·배정·역할 변경·제명·타임시트 확정을 비관리자가 시도 |
| team.field_locked | 403 | 팀 태스크의 난이도·제한 시간·담당자·팀을 권한 없이 변경 |
| team.reassign_blocked | 409 | 재지정 RPC를 거치지 않은 담당자 직접 변경 |
| team.last_admin_protected | 409 | 마지막 관리자의 권한 해제·제명 시도 |
| team.timesheet_immutable | 403 | 확정 타임시트 스냅샷의 내용 변경 시도 |
| team.timesheet_superseded | 409 | 이미 대체된 확정본에 대한 재확정·수정 요청 |
| efficiency.invalid_period | 422 | 팀원 집계의 기간 파라미터 위반 |
| common.not_found | 404 | 팀·팀원·타임시트 부재(RLS 0행 포함) |
| common.validation_failed | 400 | 팀명 길이 위반 · 기간 역전 · 중복 배정 |
| common.invalid_pagination | 400 | 목록 페이지 파라미터 위반 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **teams** | 팀 원장(관리자 전용 쓰기) |
| **team_members** | 팀별 역할(LEADER·MEMBER · 관리자 전용 쓰기). 제명 시 tasks.team_id 회수 트리거 |
| **team_access_logs** | 열람 감사(append-only · definer 집계 함수 전용 기록 · SELECT는 열람 대상·관리자) |
| **timesheets** | 확정 스냅샷(관리자 생성 · 대체 시각만 UPDATE · DELETE 없음) |
| **tasks** · **task_issues** | 팀 태스크 할당·재지정·미완료·미해결 집계 |
| **work_logs** · **work_log_entries** | **팀 집계 함수 내부에서만** 읽는다. 세션 select로는 0행이다 |
| **profiles** | 팀원 표시명·아바타·is_admin(전역 판정) |
| **leaves** · **daily_work_schedules** | 리더 읽기 확장(팀 휴가 캘린더·근무 스케줄) · 팀 집계의 분모 입력 |
| **categories** | 팀원 상세의 카테고리별 집계 이름·색 |
| **app_settings** | 등급 컷오프(팀 집계의 grade 산출) |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-TEAM-01 | #1 | TEAM-MAIN |
| F-TEAM-02 | #1 · #3 · #4 | TEAM-MAIN · TEAM-MEMBER |
| F-TEAM-03 | #2 | TEAM-MAIN |
| F-TEAM-04 | #3 | TEAM-MAIN |
| F-TEAM-05 | #4 | TEAM-MEMBER |
| F-TEAM-06 | #5 | SET-MAIN |
| F-TEAM-07 | #13 | TEAM-MEMBER · TEAM-MAIN |
| F-TEAM-08 | #13 | TEAM-MEMBER |
| F-TEAM-09 | #11 | TEAM-MAIN · BOARD-KANBAN |
| F-TEAM-10 | #12 | TEAM-MEMBER · TASK-DETAIL |
| F-TEAM-11 | #11 | TASK-DETAIL |
| F-TEAM-12 | #3 | TEAM-MAIN |
| F-TEAM-13 | #6 · #7 · #8 | ADMIN-TEAMS |
| F-TEAM-14 | #9 · #10 | ADMIN-TEAMS |
| F-TEAM-15 | #17 | TEAM-MAIN · BOARD-KANBAN |
| F-TEAM-16 | #15 | TEAM-TIMESHEET |
| F-TEAM-17 | #14 · #16 | TEAM-TIMESHEET |
| F-TEAM-18 | #15 | SET-MAIN |
| F-EFF-11 | #3 · #4 | TEAM-MAIN · TEAM-MEMBER · EFF-STATS |
| F-SET-11 | #5 | SET-MAIN |

## 관련 문서

- 계층 규약·팀원 데이터 조회의 단일 규칙 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 본인 효율·산식 → [08_efficiency.md](./08_efficiency.md)
- 태스크 CRUD·컬럼 가드 → [06_board_tasks.md](./06_board_tasks.md)
- 팀원 휴가 조회 → [14_leaves.md](./14_leaves.md) · 팀원 근무 스케줄 → [13_work_schedules.md](./13_work_schedules.md)
- 계정 발급·비활성화·인수인계 → [15_admin.md](./15_admin.md)
- 기능 정본 → [../02_features/14_team.md](../02_features/14_team.md)
- 팀·감사 스키마 → [../05_database/12_teams.md](../05_database/12_teams.md) · 타임시트 → [../05_database/13_timesheets.md](../05_database/13_timesheets.md)
- 팀 집계 함수 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
