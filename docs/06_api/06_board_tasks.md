# 06_api / 06 보드·태스크 (BOARD·TASK)

> **대상**: BOARD·TASK 도메인 — 태스크 CRUD, move_task, set_task_dates, add_subtask, wbs_tree, 이슈 보고·해결, promote_issue_to_task, 태스크 이력 조회
> **작성일**: 2026-07-25
> **원천**: [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md)(F-BOARD-01~17 · F-TASK-01~06) · [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(move_task · set_task_dates · add_subtask · promote_issue_to_task · wbs_tree · stats_task_minutes) · [../../0724_meet.md](../../0724_meet.md)(4번 태스크 이력 · 12번 이슈 태스크 승격 · 13번 WBS)

업무 허브는 한 데이터 원천 위의 4탭(칸반·할일·간트·WBS)이다. 네 탭이 같은 tasks 테이블을 다른 축으로 그리므로 **조회 캐시를 공유**하고, 순서·기간·계층 변경은 이웃 행 계산이 필요해 RPC로 처리한다. /board/new 별도 생성 페이지를 두지 않고 생성 모달이 흡수한다(D-14).

**태스크는 팀 읽기 확장 4종에 들어간다** — 팀장·관리자는 리딩 팀 구성원(관리자는 전사)의 tasks를 1계층 select로 그대로 읽는다. 이는 work_logs와 대비되는 지점이며, 태스크 제목은 담당자가 지은 업무명이라 팀장이 이미 보는 값이고 기록 메모는 그렇지 않다는 경계에서 나온다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 읽기 범위 | 본인 담당 태스크 + is_my_member(user_id)로 판정한 관할 팀원 태스크. 관리자는 전사다. **팀원의 개인 태스크(team_id NULL)도 리더에게 보인다** — 읽기 축이 담당자 기준이라 그렇다 |
| 쓰기 범위 | 생성·수정은 본인 또는 관할 리더·관리자. **DELETE는 담당자 본인만**이다 — 삭제는 되돌릴 수 없고 이력도 함께 사라진다 |
| 컬럼 가드 | 팀 태스크의 difficulty · estimated_minutes · user_id · team_id는 그 팀 리더·관리자만 바꾼다(team.field_locked 403). 개인 태스크는 소유자 자유 편집이다 |
| 담당자 변경 | tasks.user_id 직접 UPDATE로 담당자를 바꾸지 않는다 — 연결된 기록 항목 해제가 함께 일어나야 하므로 **reassign_task RPC**가 유일한 경로다([12_team.md](./12_team.md)) |
| 정렬 | 정본 정렬은 (sort_key, id)다. sort_key에 UNIQUE가 없어 동률이 생길 수 있어 id를 동률 해소 축으로 함께 쓴다 |
| sort_key 산출 | **서버가 이웃 중간값을 산출한다.** 클라이언트는 목표 인덱스만 보내고 키를 계산하지 않는다 |
| 계층 상한 | WBS는 3단계까지다. 자기참조·순환·상한 초과는 트리거가 최종 거부한다(board.invalid_hierarchy 422) |
| 완료 시각 | completed_at은 status DONE 출입에 맞춰 트리거가 동기화한다. **클라이언트가 직접 쓰지 않는다** — 임의 시각으로 옮기면 계획 이행률·납기 준수율이 조작된다 |
| 이력 | task_activities는 append-only이며 definer 트리거만 기록한다. 사용자 세션에 INSERT·UPDATE·DELETE 경로가 없다 |
| **투입 내역 열람** | **태스크 열람 범위와 기록 열람 범위가 다르다.** 태스크는 관할 팀장·관리자에게 열리지만 기록 항목은 소유자뿐이다(D-04). 그래서 태스크 상세의 투입 내역은 **반환 타입이 다른 두 표면**으로 분리한다 — 본인은 원본 행(메모 포함), 타인은 definer 집계(**반환 타입에 memo 컬럼이 없다**). **단일 표면에 역할 분기를 넣지 않는다**: 조건문은 하나가 빠지는 순간 유출되고 타입은 그렇지 않다 |
| 낙관적 갱신 | 칸반 드래그·간트 기간 드래그·**WBS 승격·강등**에 적용한다. 성공·실패 모두 무효화해 서버가 산출한 sort_key·completed_at을 회수하며, WBS는 실패 시 트리 구조를 복원한다(F-BOARD-14) |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | 조회 | useTasks — 보드 전체 조회 | 본인·관할 팀원 | 범위 쿼리 | F-BOARD-01·06·07·08·09 |
| 2 | 조회 | useTask(id) — 단건 상세 | 본인·관할 팀원 | — | F-TASK-01 |
| 3 | **RPC(집계)** | **stats_task_minutes**(p_task_id, p_from, p_to) — **본인 태스크 전용** | 본인 | — | F-TASK-02 · F-BOARD-06 |
| 3b | 조회 | 본인 태스크 투입 내역 — work_log_entries 직접 select(**메모 포함**) | 본인 | 범위 쿼리 | F-TASK-02 |
| 3c | **RPC(definer)** | **member_task_entries**(p_task_id, p_from, p_to) — 타인 태스크 투입 내역(**메모 없음**) | 팀장·관리자 | 범위 쿼리 | F-TASK-02 |
| 4 | 변이 | createTask | 본인·리더·관리자 | — | F-BOARD-02·15 |
| 5 | 변이 | updateTask | 본인·리더·관리자(컬럼 가드) | — | F-BOARD-02 · F-TEAM-11 |
| 6 | 변이 | deleteTask | **담당자 본인만** | — | F-BOARD-02 |
| 7 | **RPC** | **move_task**(p_id, p_to_status, p_to_index) | 본인·관할 리더 | — | F-BOARD-03·04·05 |
| 8 | **RPC** | **set_task_dates**(p_id, p_start, p_due) | 본인·관할 리더 | — | F-BOARD-11 |
| 9 | **RPC** | **add_subtask**(p_parent_id, p_title, p_user_id) | 본인·관할 리더 | — | F-BOARD-14 |
| 10 | **RPC(집계)** | **wbs_tree**(p_root_id) | 가시 범위 | 범위 쿼리 | F-BOARD-12·13 |
| 11 | 조회 | useGanttTasks(from, to) | 본인·관할 팀원 | 범위 쿼리 | F-BOARD-10 |
| 12 | 변이 | createTaskIssue | 담당자·관할 리더 | — | F-TASK-04 |
| 13 | 변이 | resolveTaskIssue | 보고자·관할 리더 | — | F-TASK-05 |
| 14 | 조회 | useTaskIssues(taskId) | 담당자·보고자·관할 리더 | — | F-TASK-04·05 |
| 15 | **RPC** | **promote_issue_to_task**(p_issue_id) | 담당자·관할 리더 | — | F-TASK-06 |
| 16 | 조회 | useTaskActivities(taskId) | 태스크 가시성 상속 | **커서** | F-TASK-03 |
| 17 | 조회(파생) | auto_start_task 트리거 계약 | 본인 | — | F-BOARD-16·17 |

- 표면 19개 중 조회 7 · 변이 5 · RPC 7이며 Route Handler는 없다. #3b·#3c는 태스크 상세 투입 내역의 **반환 타입이 다른 두 표면**이다.
- 목록은 전부 **범위 쿼리**다 — 보드는 상태별 컬럼 전량을, 간트는 기간을, WBS는 트리를 통째로 그려야 해서 페이지를 나누면 뷰가 성립하지 않는다. 유일한 예외가 태스크 이력이며 **커서**를 쓴다.

## 상세

### 1. useTasks — 보드 전체 조회 (F-BOARD-01·06·07·08·09)

칸반·할 일 두 탭이 공유하는 단일 조회다.

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['tasks'] |
| 반환 | id · user_id · team_id · title · status · priority · difficulty · due_date · start_date · estimated_minutes · parent_id · sort_key · completed_at · created_by |
| 조인 | 담당자 표시명·아바타(profiles) · 미해결 이슈 수(task_issues 집계) |
| 정렬 | status → sort_key → id |
| 권한 | tasks_select — 본인 OR is_my_member(user_id) |
| 필터 | 담당자 필터·상태 필터는 클라이언트에서 적용한다(모집단이 팀 단위라 서버 필터로 나눌 이득이 없다) |

- **카드 시간 정보(F-BOARD-06)** 의 투입 시간은 카드마다 조회하지 않고 stats_task_minutes를 목록 모드로 한 번 불러 병합한다.
- **마감 임박 강조·컬럼 카드 수(F-BOARD-07)** 는 반환값으로 클라이언트가 그린다 — 표시 규칙이지 별도 조회가 아니다.
- **4탭이 캐시를 공유한다**(F-BOARD-08): 칸반에서 옮긴 카드가 할 일 탭에서 그대로 보여야 한다. 탭마다 키를 나누면 같은 태스크가 탭별로 다른 상태로 남는다.

### 2. useTask — 단건 상세 (F-TASK-01)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['task', id] |
| 반환 | 태스크 전 컬럼 + 담당자 프로필 + 팀명 + 상위·하위 태스크 목록 |
| 실패 | common.not_found(404) — RLS 0행(비가시 태스크의 존재를 노출하지 않는다) |
| 함께 그리는 것 | 투입 시간·내역(**본인 태스크는 #3 · #3b, 타인 태스크는 #3c**) · 이슈 스레드(#14) · 이력(#16) |
| 표면 선택 | 반환된 user_id가 세션 사용자와 같으면 #3b를, 아니면 #3c를 **마운트**한다. **이 선택은 안전 장치가 아니라 표시 최적화다** — 잘못 골라도 유출되지 않는다(#3b는 타인 태스크에서 0행, #3c는 애초에 memo를 반환하지 않는다) |

### 3. stats_task_minutes — 태스크 투입 시간 (RPC · F-TASK-02 · F-BOARD-06)

```
stats_task_minutes(
  p_task_id uuid DEFAULT NULL,
  p_from    date DEFAULT NULL,
  p_to      date DEFAULT NULL
) RETURNS TABLE (task_id uuid, title text, total_minutes numeric)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['task-minutes', taskId, from, to] — 목록 모드는 taskId 자리에 null |
| 모드 | p_task_id를 주면 단건, NULL이면 **전 태스크 목록**(0분 포함). 기간 인자는 선택 |
| 반환 | 태스크별 **배분 분 합계**(numeric 파생값 — 저장하지 않는다) |
| 권한 | **본인 고정** — invoker라 **호출자 본인의 기록에서만** 산출한다 |
| 금지 | **타인 태스크 상세에서 호출하지 않는다** |

- **목록 모드를 두는 이유**: 단건 함수만 있으면 카드 수만큼 왕복(N+1)해야 하고, 그 우회로 클라이언트 집계를 하게 되어 **카드 값과 상세 값이 어긋난다**.
- 배분 분을 쓰므로 한 슬롯에 태스크 둘을 적어도 각 태스크가 15분씩 받는다.
- **타인 태스크에서 이 함수를 부르면 조용히 틀린 값이 나온다**: invoker라 호출자 본인의 기록만 집계되므로, 팀장이 팀원 태스크 상세에서 호출하면 **팀장 자신이 그 태스크에 적은 분**(보통 0)이 그 태스크의 총 투입 시간처럼 표시된다. 오류가 나지 않아 화면이 그것을 정상값으로 그린다 — 그래서 호출자별로 표면을 갈라 둔다(#3b · #3c).

### 3b·3c. 태스크 상세 투입 내역 — 반환 타입이 다른 두 표면 (F-TASK-02)

태스크 열람 범위는 담당자 본인 + 관할 팀장 + 관리자(전사)인데 **기록 항목의 열람 범위는 소유자뿐이다**(D-04). 두 범위가 다르므로 태스크 상세의 투입 내역을 **반환 타입이 다른 두 표면으로 분리**한다.

**분리 축은 화면 조건문이 아니라 반환 타입이다.** 하나의 표면에 역할 분기를 넣어 memo를 넣거나 빼는 설계를 쓰지 않는다 — **조건문은 하나가 빠지는 순간 유출되고 타입은 그렇지 않다.** D-04가 definer 함수의 반환 타입에서 memo를 없애 유출 경로를 지운 것과 같은 축이며, 여기서도 타인 경로의 반환 타입에 memo 컬럼이 **존재하지 않는다.**

| 대상 | 표면 | 경로 | 반환 | 메모 |
|------|:----:|------|------|:----:|
| **본인 태스크** | **#3b** | work_log_entries 직접 select(소유자 RLS 통과) | day · logged_at · category_id · category_name · color · allocated_minutes · **memo** | **포함** |
| **타인 태스크**(팀장·관리자) | **#3c** | **member_task_entries** — definer 경유 | day · logged_at · category_id · category_name · color · allocated_minutes | **없음** |

- **두 반환 타입은 memo 컬럼 하나만 다르다.** 화면은 같은 표 컴포넌트로 슬롯 단위 내역을 그리고 **메모 열의 유무만 데이터에서 결정된다** — 열을 숨기는 로직을 화면에 두지 않는다.
- 태스크 **합계**는 본인이 #3(stats_task_minutes), 타인이 member_summary의 by_task[]다([12_team.md](./12_team.md)). 합계와 내역은 다른 표면이며 타인 경로도 둘 다 갖는다.

**#3b — 본인 태스크 투입 내역**

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['task-entries', taskId, from, to] |
| 조건 | work_log_entries.task_id = 대상 + work_logs 조인. 소유자 RLS를 그대로 통과한다 |
| 반환 | day · logged_at · category_id · category_name · color · allocated_minutes · **memo** |
| 페이지네이션 | 범위 쿼리 |
| 권한 | 소유자 본인. **타인 태스크에서는 0행**이다 — 잘못 마운트해도 유출이 아니라 빈 결과다 |
| 감사 | 남지 않는다(본인 데이터 조회) |

**#3c — 타인 태스크 투입 내역 (RPC · definer)**

```sql
member_task_entries(
  p_task_id uuid,
  p_from    date DEFAULT NULL,
  p_to      date DEFAULT NULL
)
RETURNS TABLE (
  day               date,
  logged_at         timestamptz,
  category_id       uuid,
  category_name     text,
  color             text,
  allocated_minutes numeric      -- 30 ÷ 그 슬롯의 항목 수
  -- memo 컬럼을 두지 않는다. 이것이 D-04의 강제 지점이다.
)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(**팀 집계 definer 4종 중 하나** · VOLATILE) |
| 쿼리 키 | ['member-task-entries', taskId, from, to] |
| 반환 | day · logged_at · category_id · category_name · color · allocated_minutes — **memo 컬럼이 반환 타입에 없다** |
| **초입 검증** | 대상 태스크 담당자에 대해 auth.uid() = user_id **또는** private.is_my_member(user_id). 불통과는 team.not_leader(403) |
| **감사** | 열람자 ≠ 담당자면 team_access_logs에 MEMBER_DETAIL 1행(target_user_id = 태스크 담당자 · team_id = tasks.team_id). 자기 조회는 기록하지 않는다 |
| execute | authenticated에 grant한다 — 대상 지정이 태스크 id이고 그 가시성 판정이 초입 검증에 이미 있다(calc_efficiency_core처럼 revoke하지 않는다) |
| 페이지네이션 | 범위 쿼리. 기간 인자를 생략하면 전 기간이다 |
| 실패 | team.not_leader(403) — 관할 밖 대상 · common.not_found(404) — 존재하지 않거나 비가시 태스크 |
| VOLATILE 근거 | 감사 INSERT를 하므로 읽기 전용이 아니다. team_overview·member_summary와 같은 이유이며 플랜 캐시 최적화를 받지 못하는 것이 감사를 함수 안에 둔 대가다 |

- **stats_task_minutes를 쓰지 않는다**(#3의 금지 항목): invoker라 호출자 본인의 분만 집계되어 오류 없이 잘못된 값을 낸다.
- **원시 행 조회(#3b)를 붙이지 않는다**: work_log_entries에 팀 확장이 없어 0행이 돌아오고, 화면은 그것을 "기록을 안 한 팀원"으로 그린다.
- **member_summary로 대체하지 않는 이유**: by_task[]는 태스크 단위 합계, by_day[]는 일자 단위 합계라 **교차 축(그 태스크에 어느 날 얼마)이 어느 키에도 없다**. member_summary의 5키 구조는 D-04의 강제 지점이라 **키를 늘려 해결하지 않고 별도 함수로 축을 분리한다.**
- **합계는 여전히 member_summary의 by_task[]가 준다.** 이 함수는 내역 축만 맡으며 합계를 중복 산출하지 않는다.

### 4. createTask — 태스크 생성 (F-BOARD-02·15)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 insert) |
| 입력 | title · description · status · priority · due_date · start_date · team_id · user_id(리더 할당 시) · parent_id |
| 기본값 | status BACKLOG · priority MEDIUM · difficulty 3 · sort_key는 대상 컬럼 맨 뒤 |
| 권한 | 두 분기 — ① 본인 태스크(user_id = 본인, team_id는 **내 소속 팀으로 제한**) ② 리더·관리자 할당(created_by = 본인, 담당자가 관할, team_id는 리딩 팀 또는 관리자) |
| 가드 | 비리더가 만드는 팀 태스크는 거부되지 않고 difficulty 3 · estimated_minutes NULL로 **강제 초기화**된다. team_id가 있으면 담당자의 그 팀 소속을 검증한다(team.not_member 403) |
| 실패 | team.not_member(403) · common.validation_failed(400) — 제목 길이 위반 · common.not_found(404) — 정책 불통과 |
| UI 계약 | 생성은 **단일 레이어 모달**이며 별도 생성 페이지를 두지 않는다(F-BOARD-15 · D-14). 모달 안에서 또 다른 모달을 띄우지 않는다 |

- **본인 분기에도 팀 소속 검증이 걸린다**: 팀 식별자를 알아낸 사용자가 자기 태스크를 아무 팀에나 꽂아 그 팀 보드에 노출시키는 것을 막는다.
- created_by는 클라이언트가 보내지 않고 기본값이 세션 사용자로 채운다.

### 5. updateTask — 태스크 수정 (F-BOARD-02 · F-TEAM-11)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 update) |
| 자유 컬럼 | title · description · priority · due_date · start_date · parent_id · status |
| **가드 컬럼** | difficulty · estimated_minutes · user_id · team_id — 팀 태스크에서 그 팀 리더·관리자가 아니면 거부(team.field_locked 403) |
| 판정 기준 | **변경 전 팀(OLD.team_id)** 이다. 변경 후 기준이면 팀을 옮기며 권한을 만들어내는 우회가 생긴다 |
| team_id 변경 | 관리자 전용 |
| user_id 변경 | 이 표면으로 하지 않는다 → reassign_task RPC. 직접 변경은 연결된 기록 항목이 남아 복합 FK 위반으로 이어지며 team.reassign_blocked(409)로 좁혀 응답한다 |
| completed_at | 입력을 받지 않는다. DONE 유지 상태의 UPDATE에서는 트리거가 기존 값으로 덮어쓴다 |
| 실패 | team.field_locked(403) · board.invalid_date_range(422) · board.invalid_hierarchy(422) · common.not_found(404) |

### 6. deleteTask — 태스크 삭제 (F-BOARD-02)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 delete) |
| 권한 | **담당자 본인만**. 리더·관리자도 타인 담당 태스크를 지우지 못한다 |
| 연쇄 | task_issues · task_activities는 CASCADE로 함께 사라지고, work_log_entries.task_id는 SET NULL로 해제된다(기록 자체는 남는다) |
| 실패 | common.not_found(404) — 비담당자 요청은 RLS가 0행으로 만든다 |
| 확인 | 되돌릴 수 없으므로 확인 단계를 둔다. 낙관적 갱신을 적용하지 않는다 |

### 7. move_task — 드래그 이동 (RPC · F-BOARD-03·04·05)

```
move_task(p_id uuid, p_to_status task_status, p_to_index integer) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 4번 · security invoker) |
| 처리 | 대상 상태 컬럼에서 목표 인덱스의 앞·뒤 이웃 sort_key를 조회해 **중간값**을 산출하고 그 **한 행의** status·sort_key만 갱신한다 |
| 경계 | 빈 컬럼 1000 · 앞 이웃만 있으면 +1000 · 뒤 이웃만 있으면 −1000 · 양쪽이면 평균. 목표 인덱스는 0~기존 개수로 클램프하며 NULL이면 맨 앞으로 해석한다 |
| 이웃 축 | **RLS 가시 범위**다 — 이웃 계산과 대상 조회 모두 invoker RLS에 판정을 맡긴다. 그래야 호출자가 보던 컬럼과 서버가 세는 컬럼이 같은 집합이 되어 카드가 드롭 지점에 앉는다 |
| completed_at | 건드리지 않는다 — DONE 출입 동기화는 트리거 담당이다 |
| 실패 | common.not_found(404) · board.invalid_status(422) |
| 낙관적 갱신 | 적용한다. 실패 시 카드를 원위치로 복원하고, 성공해도 무효화해 서버 sort_key를 회수한다(F-BOARD-05) |

- **1행만 갱신하는 것이 이 함수의 목적이다**(F-BOARD-04). 정수 인덱스를 재배열하면 컬럼 전체를 UPDATE해야 하고, 동시 이동 두 건이 서로의 결과를 덮는다.
- 리더가 팀원 카드를 옮길 때도 같은 함수를 쓴다 — invoker RLS가 tasks_update로 허용하므로 별도 표면이 필요 없다.

### 8. set_task_dates — 간트 기간 조정 (RPC · F-BOARD-11)

```
set_task_dates(p_id uuid, p_start date, p_due date) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 5번 · security invoker) |
| 처리 | start_date·due_date를 **한 행에 함께** 반영한다. 한쪽만 바꾸는 드래그도 나머지 값을 함께 보내 한 번의 UPDATE로 쌍 불변식을 유지한다 |
| 검증 | p_due < p_start면 board.invalid_date_range(422) |
| 실패 | common.not_found(404) — RLS 0행. **조용히 성공시키지 않는다**(반영되지 않은 변경이 반영된 것으로 표시된다) |
| 권한 | 간트 기간 편집은 팀장·관리자 요건이다(팀원은 읽기). 본인 태스크는 본인이 편집한다 |
| 낙관적 갱신 | 적용한다. 실패 시 바를 원위치로 복원한다 |

### 9. add_subtask — WBS 하위 추가 (RPC · F-BOARD-14)

```
add_subtask(p_parent_id uuid, p_title text, p_user_id uuid DEFAULT NULL) RETURNS uuid
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 6번 · security invoker) |
| 처리 | ① 부모 가시성 확인 ② 담당자 범위 확인(본인 또는 is_my_member) ③ 부모 조상 사슬 깊이 사전 검증 ④ 부모의 team_id·담당자를 상속해 INSERT(p_user_id를 주면 그 담당자로 대체), sort_key는 담당자 BACKLOG 컬럼 맨 뒤 |
| 출력 | 새 태스크 id |
| 실패 | common.not_found(404) — 부모 비가시 · team.not_leader(403) — 담당자 범위 밖 · board.invalid_hierarchy(422) — 깊이 초과 |
| 최종 판정 | 깊이 검증은 조기 실패용이며 **최종 판정은 tasks_hierarchy_guard 트리거**다 — parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모로 지정할 수 있고, 그 경우 함수의 사전 검증이 조상 사슬을 짧게 본다 |

- 인라인 편집·승격/강등도 같은 계층 규칙을 따른다 — parent_id UPDATE는 #5를 쓰고 가드가 판정한다.

### 10. wbs_tree — WBS 트리 조회 (RPC · F-BOARD-12·13)

```
wbs_tree(p_root_id uuid DEFAULT NULL)
RETURNS TABLE (id uuid, parent_id uuid, depth integer, wbs_code text,
               sort_path numeric[], title text, status task_status, user_id uuid)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['wbs-tree', rootId] |
| 처리 | parent_id + sort_key로 재귀 CTE를 돌며 depth와 형제 순번을 누적해 **1.2.3 형식 계층 코드를 조립**한다 |
| 범위 | p_root_id가 NULL이면 가시 범위의 전 루트, 지정하면 그 하위만 |
| 정렬 | sort_path(numeric 배열)를 함께 반환해 클라이언트가 트리 순서로 정렬한다 |
| 안전장치 | 재귀 깊이에 상한(16)을 걸어 손상된 데이터에서 무한 순회하지 않는다 — 3단계 상한은 트리거가 강제하지만 함수는 그것을 신뢰하지 않는다 |

- **계층 코드를 컬럼으로 저장하지 않는 설계의 짝이다** — 트리 순서가 바뀔 때마다 전 행을 갱신하지 않기 위해 조회 시 계산한다.
- **롤업 요약·진척률(F-BOARD-13)** 은 이 반환의 status를 하위 트리 단위로 접어 클라이언트가 그린다 — 트리 구조가 이미 한 번에 왔으므로 추가 조회가 없다.

### 11. useGanttTasks — 간트 조회 (F-BOARD-10)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['gantt-tasks', from, to] |
| 조건 | start_date·due_date가 조회 기간과 겹치는 태스크(단일 범위 쿼리) |
| 권한 | 본인·관할 팀원. 팀원은 읽기, 기간 편집은 팀장·관리자 |
| 페이지네이션 | 없음(범위 쿼리). 기간 상한을 서버가 검증한다 |

### 12. createTaskIssue — 이슈 보고 (F-TASK-04)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 insert) |
| 입력 | task_id · content(1~1000자) |
| 채움 | reporter_id는 세션 사용자, user_id는 대상 태스크의 담당자 |
| 권한 | reporter_id = 본인 **AND** (대상이 본인 태스크 OR 관할 팀원 태스크) |
| 실패 | task.issue_forbidden(403) · common.validation_failed(400) · common.not_found(404) |
| 부수 효과 | task_activities에 ISSUE_REPORTED 행이 트리거로 남는다 |

### 13. resolveTaskIssue — 이슈 해결 (F-TASK-05)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 update) |
| 변경 | status를 RESOLVED로, resolved_at을 기록한다 |
| 강제 | resolved_by는 트리거가 세션 사용자로 강제한다. **content는 불변**이다 |
| 권한 | 보고자 또는 관할 리더·관리자 |
| 금지 | RESOLVED → OPEN 재오픈을 거부한다 |
| 실패 | task.issue_content_immutable(403) · task.issue_already_resolved(409) · task.issue_forbidden(403) |
| 부수 효과 | task_activities에 ISSUE_RESOLVED 행이 남는다 |

- 이슈에는 DELETE 정책이 없다 — 이력 보존이다.

### 14. useTaskIssues — 이슈 스레드 조회 (F-TASK-04·05)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['task-issues', taskId] |
| 반환 | id · content · status · reporter(표시명) · resolved_by(표시명) · resolved_at · **promoted_task_id** · created_at |
| 권한 | 담당자(user_id) OR 보고자(reporter_id) OR 관할 리더(is_my_member) 세 축 |
| 정렬 | created_at 오름차순(스레드 순서) |

### 15. promote_issue_to_task — 이슈 태스크 승격 (RPC · F-TASK-06 · 미팅 12)

```
promote_issue_to_task(p_issue_id uuid) RETURNS uuid   -- 새 태스크 id
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 8번 · security invoker) |
| 처리 | ① 이슈 가시성 확인 ② promoted_task_id가 이미 있으면 거부 ③ content 앞부분을 제목(100자 절단)·전문을 설명으로 하는 태스크를 **같은 팀·같은 담당자** 기본값으로 INSERT ④ task_issues.promoted_task_id 기록 ⑤ 새 태스크에 PROMOTED_FROM_ISSUE 이력 행 기록 |
| 출력 | 새 태스크 id. 화면은 그 태스크 상세로 이동한다 |
| 실패 | team.issue_already_promoted(409) · common.not_found(404) |
| 상태 | **이슈를 자동으로 RESOLVED로 바꾸지 않는다** — 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이다 |
| 되돌리기 | 승격 태스크를 지우면 promoted_task_id가 SET NULL로 비워져 재승격이 다시 가능해진다 |

- ⑤는 트리거가 아니라 함수가 직접 기록한다. 태스크 INSERT 트리거가 남기는 CREATED와 함께 **두 행이 생기며 그것이 의도다**(생성 사실과 생성 경위는 다른 정보다).

### 16. useTaskActivities — 태스크 이력 조회 (F-TASK-03 · 미팅 4)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['task-activities', taskId, cursor] |
| **페이지네이션** | **커서**(created_at DESC, id DESC · 기본 20건 · 상한 100). append-only 시계열이라 조회 중 새 행이 앞에 삽입돼 오프셋이면 같은 행이 두 페이지에 나타난다 |
| 반환 | kind · from_value · to_value · actor(표시명) · created_at |
| 권한 | **대상 태스크의 가시성을 그대로 상속**한다 — 정책이 tasks를 EXISTS로 조회하므로 비가시 태스크의 이력은 0행이다 |
| kind | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE |
| 쓰기 | **표면이 없다.** 이력 행은 definer 트리거와 promote_issue_to_task만이 만든다 |

- **제목·설명·정렬 키 변경은 남기지 않는다** — 이력의 목적이 책임 추적이지 전체 감사가 아니며, 정렬 이동까지 남기면 드래그 한 번에 이력이 쌓여 실제 변경이 묻힌다.
- actor_id가 NULL인 행(마이그레이션·service role 경로)도 그대로 표시하며 행위자를 시스템으로 표기한다.

### 17. auto_start_task — 자동 착수 전이 계약 (파생 · F-BOARD-16·17)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) — API 표면이 아니라 트리거 계약이다 |
| 발화 | work_log_entries에 task_id가 새로 연결될 때(AFTER INSERT OR UPDATE OF task_id) |
| 동작 | 대상 태스크가 BACKLOG·TODO면 IN_PROGRESS로 전이하고 IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000)를 부여한다 |
| 클라이언트 계약 | 기록 저장 후 **['tasks'] · ['task', id] · ['task-activities', …]를 무효화**한다 — 저장한 것은 기록인데 태스크 상태가 바뀌므로, 무효화하지 않으면 보드가 옛 상태를 그린다 |
| 이력 | 전이는 STATUS_CHANGED 이력 행을 남긴다 |

- 태스크 ↔ 기록 항목 연결(F-BOARD-16) 자체는 upsert_work_log의 p_entries.task_id로 표현되며 별도 표면이 없다([04_worklog.md](./04_worklog.md)).

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| board.invalid_status | 422 | 정의되지 않은 상태 값으로 전이 시도 |
| board.invalid_sort_key | 422 | 재정렬 후에도 정렬 키를 산출할 수 없는 예외 상태 |
| board.invalid_date_range | 422 | 마감일 < 시작일 |
| board.invalid_hierarchy | 422 | 자기참조·순환·3단계 초과 계층 조작 |
| task.issue_forbidden | 403 | 권한 없는 이슈 보고·해결 처리 |
| task.issue_already_resolved | 409 | 이미 해결된 이슈의 재해결 시도 |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도 |
| team.field_locked | 403 | 팀 태스크의 담당자·팀·난이도·제한 시간을 권한 없이 변경 |
| team.not_member | 422·403 | 같은 팀이 아닌 사용자를 담당자로 지정(422) · 팀 자원 접근 권한 없음(403) |
| team.not_leader | 403 | 하위 추가의 담당자 범위 밖 지정 |
| team.reassign_blocked | 409 | 재지정 RPC를 거치지 않은 담당자 직접 변경 |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도 |
| common.not_found | 404 | 소유·가시 태스크 아님(RLS 0행) |
| common.validation_failed | 400 | 제목·본문 길이 위반, 조회 파라미터 검증 실패 |
| common.invalid_pagination | 400 | 이력 커서·페이지 크기 위반 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **tasks** | 태스크 원장. 상태·우선순위·난이도·기간·계층·정렬 키 |
| **task_issues** | 이슈 스레드. promoted_task_id가 승격 결과를 가리킨다 |
| **task_activities** | 태스크 이력(append-only · definer 트리거 전용 기록) |
| **work_log_entries** | 태스크별 투입 시간(배분 분) 산출·자동 착수 발화 |
| **teams** · **team_members** | 팀 태스크의 팀 판정·담당자 소속 검증 |
| **profiles** | 담당자 표시명·아바타 조인 |
| **app_settings** | (간접) 슬롯 항목 상한 — 투입 시간 산출의 전제 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-BOARD-01 | #1 | BOARD-KANBAN |
| F-BOARD-02 | #4 · #5 · #6 | BOARD-KANBAN · TASK-DETAIL |
| F-BOARD-03 | #7 | BOARD-KANBAN |
| F-BOARD-04 | #7 | BOARD-KANBAN |
| F-BOARD-05 | #7 | BOARD-KANBAN |
| F-BOARD-06 | #1 · #3 | BOARD-KANBAN |
| F-BOARD-07 | #1 | BOARD-KANBAN |
| F-BOARD-08 | #1 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS |
| F-BOARD-09 | #1 | BOARD-TODO |
| F-BOARD-10 | #11 | BOARD-GANTT |
| F-BOARD-11 | #8 | BOARD-GANTT |
| F-BOARD-12 | #10 | BOARD-WBS |
| F-BOARD-13 | #10 | BOARD-WBS |
| F-BOARD-14 | #5 · #9 | BOARD-WBS |
| F-BOARD-15 | #4 | BOARD-KANBAN |
| F-BOARD-16 | #17 | LOG-DAY · TASK-DETAIL |
| F-BOARD-17 | #17 | LOG-DAY · BOARD-KANBAN |
| F-TASK-01 | #2 | TASK-DETAIL |
| F-TASK-02 | #3 · #3b(본인) · #3c(타인 — definer 경유) | TASK-DETAIL |
| F-TASK-03 | #16 | TASK-DETAIL |
| F-TASK-04 | #12 · #14 | TASK-DETAIL |
| F-TASK-05 | #13 · #14 | TASK-DETAIL |
| F-TASK-06 | #15 | TASK-DETAIL |

- F-TEAM-09·10·11(할당·재지정·난이도 지정)은 [12_team.md](./12_team.md)가 소유한다.

## 관련 문서

- 계층 규약·낙관적 갱신·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 담당자 재지정·팀 할당 → [12_team.md](./12_team.md)
- 태스크 연결·자동 착수의 기록 측면 → [04_worklog.md](./04_worklog.md)
- 기능 정본 → [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md)
- 태스크·이슈·이력 스키마 → [../05_database/04_tasks.md](../05_database/04_tasks.md)
- RPC·트리거 시그니처 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
