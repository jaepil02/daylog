# 06_api / 17 프로젝트·투입 인력 (PRJ·PMB)

> **대상**: 프로젝트 도메인의 데이터 표면 — RPC 4종(create_project · assign_project_member · remove_project_member · user_allocation_totals), projects·project_members 직접 쿼리, 태스크 프로젝트 귀속의 쓰기 경로
> **작성일**: 2026-08-02
> **개정일**: 2026-08-02(2차) — Phase 3-W2 반영: **unarchiveProject** 신설(표면 15개) · updateProjectStatus의 CLOSED 재개 경로 서술 · assign_project_member의 변경 모드 재사용(F-PMB-08) 등재
> **원천**: daylog/src/lib/data/mutations/projects.ts · daylog/src/lib/data/queries.ts(useProjects · useProject · useProjectMembers) · keys.ts · mappers.ts · daylog/src/lib/data/mutations/tasks.ts · daylog/src/lib/supabase/types.ts(생성 타입) · db_migration/0700_projects.sql · 0710_project_rls.sql · 0720_tasks_project_axis.sql · 0730_rpc_projects.sql · 0731_user_allocation_totals.sql · 라이브 Supabase 실측(2026-08-02 — pg_proc prosecdef·proconfig·proacl)

프로젝트 도메인의 쓰기는 **두 갈래**다. 서버에서만 할 수 있는 계산이 있으면 RPC이고 없으면 직접 DML이다 — create_project는 P{YY}-{NNN} **연도별 순번 원자 채번**(advisory xact lock)이, assign·remove는 **upsert·철수 + 알림이 한 트랜잭션**이어야 한다는 요건이 있다. 반면 이름·기간·설명 수정과 상태 전환·보관은 서버 계산이 없어 직접 UPDATE로 충분하고 RLS(projects_update)와 projects_column_guard가 최종 강제한다(taskLinks.ts의 "RPC 없음" 논증과 대칭).

**조회 훅 3종만 UseQueryResult를 그대로 반환한다.** 다른 도메인 훅은 **T | null** 계약인데 프로젝트 화면은 로딩·빈·오류·권한없음·정상 **5상태**를 구분 렌더해야 하므로 null 하나로 로딩과 오류를 뭉개면 "다시 시도" 표면을 만들 수 없다. 기존 계약을 소급 변경하지 않기 위해 신규 도메인에만 적용했다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 두 축 독립 | 프로젝트 역할(PM·PL·MEMBER·VIEWER)은 조직 역할과 독립이며 서로를 참조하지 않는다. 권한 판정은 private 헬퍼 7종이 전부 진다 |
| definer 통제 | assign·remove·user_allocation_totals·project_workload 4종이 definer다. definer는 RLS를 우회하므로 **함수 첫머리의 can_write_project 검사가 최종 강제**다 — assign·remove가 definer인 이유는 authenticated에 실행권이 없는 private.push_notification을 불러야 해서다(reassign_task 선례) |
| invoker 유지 | create_project는 **invoker**다. 최종 강제는 projects_insert 정책(admin 전용)이고 RPC는 원자 채번만 보탠다 — definer로 만들면 정책 우회 경로가 하나 늘 뿐이다 |
| 에러 정제 | mutations/projects.ts의 refineProjectError가 RAISE 원문(message === code)만 골라 HTTP 상태·한국어 문안으로 교체하고 42501은 project.forbidden으로 오버라이드한다. **보드 경로(태스크 생성·수정)에는 이 정제가 없다** — 아래 에러 코드 절 참조 |
| 갱신 정책 | 낙관적 갱신을 두지 않는다. 6개 변이 전부 성공 후 invalidateAll()이다 — 프로젝트 변경은 tasks 가시성·보드 필터 후보까지 바꾼다 |
| 임베드 불가 | project_members.user_id가 auth.users 참조라 PostgREST to-one 임베드가 성립하지 않는다. profiles를 별도 조회해 클라이언트에서 합친다 |
| 전역 규약 | 클라이언트 3종·에러 규격·toApiError 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)가 정본이다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|------|------|
| 1 | RPC | create_project(p_name, p_manager_id, p_client_name, p_start_date, p_end_date, p_description) — **invoker** | 관리자 | — | F-PRJ-02 |
| 2 | RPC | assign_project_member(p_project_id, p_user_id, p_role, p_allocation_pct) — **definer** | 그 프로젝트 PM · 관리자 | — | F-PMB-02 · F-PMB-08 |
| 3 | RPC | remove_project_member(p_project_id, p_user_id) — **definer** | 그 프로젝트 PM · 관리자 | — | F-PMB-03 |
| 4 | RPC | user_allocation_totals(p_user_ids uuid[]) — **definer** | 인증 사용자 전원(집계 수치만 반환) | 고정 왕복 | F-PMB-04 |
| 5 | 직접 쿼리(조회) | useProjects — 보관 제외 전건, 코드 역순 | 투입자·관리자·팀장(읽기) | 고정 왕복 | F-PRJ-01 · F-PRJ-08 · F-PRJ-09 |
| 6 | 직접 쿼리(조회) | useProject(id) — 단건(maybeSingle) | 위와 같음 | — | F-PRJ-03 · F-PMB-01 |
| 7 | 직접 쿼리(조회) | useProjectMembers(projectId) — 투입 목록 + 표시명·과투입 합계 합성 | 위와 같음 | 고정 왕복 | F-PMB-01 · F-PMB-04 |
| 8 | 직접 쿼리(변이) | updateProject(id, patch) — 이름·고객사·기간·설명 | 관리자 · 그 프로젝트 PM | — | F-PRJ-04 |
| 9 | 직접 쿼리(변이) | updateProjectStatus(id, status) | 관리자 | — | F-PRJ-05 |
| 10 | 직접 쿼리(변이) | archiveProject(id) — archived_at 기록(soft delete) | 관리자 | — | F-PRJ-06 |
| 11 | 직접 쿼리(변이) | createTask·updateTask의 project_id 축 | 관리자 · 관련 프로젝트 PM/PL · (팀 축은 별도) | — | F-PRJ-08 |
| 12 | Route Handler | POST /api/admin/handover · GET /api/admin/handover/preview의 프로젝트 축 | 관리자 | — | F-PMB-06 |
| 13 | RPC | project_workload(p_project_id) — **definer** | 프로젝트 가시 3축(수치만 반환) | — | F-PMB-07 |
| 14 | 직접 쿼리(조회) | useProjectWorkload(projectId) — 인원별 투입 분 Map | 위와 같음 | — | F-PMB-07 |
| 15 | 직접 쿼리(변이) | unarchiveProject(id) — archived_at NULL 복원 | 관리자 | — | F-PRJ-06 |

- 표면 15개 = RPC 5(1~4·13) · 직접 쿼리(조회) 4(5~7·14) · 직접 쿼리(변이) 5(8~11·15) · Route Handler 1(12). 본 문서 소유는 **13개**이고 11번은 [06_board_tasks.md](./06_board_tasks.md), 12번은 [15_admin.md](./15_admin.md) 소유다.
- **Phase 3-W2가 더한 표면은 unarchiveProject 하나뿐이다** — CLOSED 재개는 updateProjectStatus(9번) 재사용이고, 활성 멤버의 투입 정보 변경(F-PMB-08)은 assign_project_member(2번)의 upsert 경로 재사용이라 새 표면이 아니다(같은 PK 행의 role·allocation_pct를 덮는다 — 화면만 변경 모드 다이얼로그로 갈린다). **project_workload(0780 · Phase 3-W1)는 투입 분(항목이 놓인 슬롯당 30 · 같은 슬롯 같은 프로젝트 중복 미계상)을 인원별로 집계**하며 — definer인 이유는 work_log_entries가 소유자 본인 RLS뿐이라서고, 반환이 수치 2컬럼뿐이라 memo가 새지 않는다(user_allocation_totals 논증 · 감사 원장 없음). 소비처는 PROJ-MEMBERS 실적 열·PROJ-DETAIL 총 공수 줄이다.
- **프로젝트 삭제 표면이 없다.** RLS상 admin에게 DELETE가 열려 있으나 앱에 호출부를 두지 않았다(감사 보존). 정리는 archiveProject뿐이다.

## 상세

### 1. create_project — 프로젝트 등록 (RPC · F-PRJ-02)

```
create_project(p_name text, p_manager_id uuid,
               p_client_name text default null,
               p_start_date date default null,
               p_end_date date default null,
               p_description text default null)
  returns public.projects
  plpgsql · volatile · security invoker · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 권한 | **invoker다.** 최종 강제는 projects_insert 정책(is_admin() AND created_by = uid)이며 함수는 별도 admin 검사를 하지 않는다 — 정책이 이미 그 일을 한다 |
| 원자 채번 | pg_advisory_xact_lock(hashtext('projects_code_' || YY))으로 같은 연도 채번을 직렬화한다. 락 안에서 그 해 최대 순번 + 1을 뽑아 P{YY}-{NNN}(3자리 zero-pad)으로 INSERT하며 락은 트랜잭션 종료 시 자동 해제된다 |
| 연도 기준 | to_char(now() at time zone 'Asia/Seoul', 'YY') — **세션 시간대가 아니라 KST 고정**이다. 연말 자정 경계에서 코드 연도가 흔들리지 않는다 |
| 부수 효과 | 같은 트랜잭션에서 PM을 project_members에 role='PM'으로 등재한다. **이 등재가 없으면 is_project_manager가 거짓이라 PM이 아무것도 못 한다** |
| 반환 | projects 행 전체(RETURNING *). 앱은 dbToProject로 매핑해 성공 토스트에 코드를 싣는다 |
| 실행 권한 | public·anon revoke · authenticated grant |
| 호출부 | createProject(input) — 선택 인자는 값이 있을 때만 키를 실어 보내 DB DEFAULT 경로를 보존한다 |

- **code를 인자로 받지 않는다.** 고를 수 없는 값을 고를 수 있는 것처럼 보이는 입력을 두지 않는다는 화면 규약과 짝이다.
- 이름·고객사·설명 길이와 기간 역전은 **CHECK가 최종 강제**하고 화면이 같은 조건을 선검증한다. CHECK 위반은 23514 → common.validation_failed(400)다.

### 2. assign_project_member — 인력 투입·재투입 (RPC · F-PMB-02)

```
assign_project_member(p_project_id uuid, p_user_id uuid,
                      p_role public.project_role default 'MEMBER',
                      p_allocation_pct smallint default 100)
  returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 순서 | ① auth.uid() NULL → auth.unauthenticated(28000) ② can_write_project 불통과 → **team.not_admin** ③ 프로젝트 부재 → common.not_found ④ status = CLOSED 또는 archived_at 있음 → **project.closed** ⑤ 대상 profiles 부재 → common.not_found |
| definer 사유 | private.push_notification에 authenticated 실행권이 없어 알림 발화가 함수 안에서만 가능하다. definer가 RLS를 우회하므로 ②의 검사가 최종 강제다 |
| upsert | ON CONFLICT (project_id, user_id) DO UPDATE — role·allocation_pct를 새 값으로 덮고 **left_at을 NULL로 되돌리며**, 철수 상태였을 때만 joined_at을 now()로 갱신한다(계속 투입 중이던 사람의 최초 투입일은 보존한다) |
| 알림 | 대상자에게 PROJECT_ASSIGNED 1건(행위자 본인이면 생략) + **관리자 전원**에게 1건씩(행위자·대상자 제외). 제목은 코드 기준이고 본문은 이름 · 역할 · 투입률이며 링크는 /projects/{id} |
| 투입률 | 0~100 정수. CHECK가 프로젝트 **내** 값만 가두므로 교차 프로젝트 합계 100 초과는 **거부하지 않는다**(D-30) |
| 실행 권한 | public·anon revoke · authenticated grant |

- **권한 코드로 team.not_admin을 재사용한다** — 프로젝트 축 전용 권한 코드를 새로 채번하지 않았고 앱이 "프로젝트 관리 권한이 없습니다(PM·관리자 전용)."로 정제한다.
- 화면은 CLOSED·보관 프로젝트에서 투입 버튼 자체를 감추므로 ④는 우회 시도에서만 관측된다.

### 3. remove_project_member — 철수 (RPC · F-PMB-03)

```
remove_project_member(p_project_id uuid, p_user_id uuid)
  returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 순서 | ① 미인증 → auth.unauthenticated ② can_write_project 불통과 → team.not_admin ③ 프로젝트 부재 → common.not_found ④ 대상이 projects.manager_id → **project.manager_locked** ⑤ 활성 투입 행 없음(UPDATE 0행) → common.not_found |
| 철수의 정의 | **행 삭제가 아니라 left_at = now() UPDATE**다(WHERE left_at IS NULL). 이미 철수한 행을 다시 철수하면 0행이라 ⑤로 떨어진다 — 멱등이 아니라 명시적 실패다 |
| PM 잠금 | manager_id 본인은 승계 없이 빼면 관리 공백이 생기므로 거부한다. 되돌리려면 admin이 manager_id를 먼저 바꿔야 한다. 화면은 반드시 실패할 버튼을 두지 않고 그 자리에 "PM 고정"과 사유를 적는다 |
| 알림 | assign과 대칭 — 대상자 PROJECT_REMOVED 1건(본인 행위면 생략) + 관리자 전원 1건씩 |
| 실행 권한 | public·anon revoke · authenticated grant |

- **재투입은 이 함수의 역이 아니다.** 되돌리기는 assign_project_member(2번)가 left_at을 비우는 방식으로 처리한다.

### 4. user_allocation_totals — 인당 활성 투입률 합계 (RPC · F-PMB-04)

```
user_allocation_totals(p_user_ids uuid[])
  returns table (user_id uuid, total_pct integer)
  sql · stable · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 반환 | 인자로 받은 사용자별 **활성 투입률 합계**. 투입이 없는 사용자는 행 자체가 없으므로 호출부가 0으로 채운다 |
| 제외 조건 | left_at IS NULL인 행만 세고, **CLOSED·보관 프로젝트의 투입은 뺀다** — 종료된 건의 투입은 실부하가 아니다 |
| definer 사유 | 비admin PM은 RLS상 타 프로젝트의 project_members 행이 보이지 않아 클라이언트 합산이 **부분값**이 된다. 부분값 경고는 "없다"와 구별되지 않아 오히려 오판을 만든다 |
| 유출 경계 | definer지만 **집계 수치(user_id, 합계)만** 반환한다 — 어떤 프로젝트에 얼마로 투입됐는지는 새지 않는다(private 헬퍼의 "행 내용을 반환하지 않는다" 논증과 같은 계약) |
| 권한 검사 | **없다.** 임의의 uuid 배열로 사내 누구의 합계든 조회할 수 있다 — 반환이 총합 정수 하나뿐이라 열람 경계 침해로 보지 않았다는 판단이다 |
| 소비처 | useProjectMembers가 profiles 조회와 **병렬로** 1회 호출한다(Promise.all). 화면당 왕복은 3회 고정이며 인원 수에 비례하지 않는다 |
| 실행 권한 | public·anon revoke · authenticated grant |

### 5~7. 조회 3종

| 훅 | 쿼리 | 키 | 비고 |
|----|------|----|------|
| useProjects() | projects select * where archived_at is null order by code desc | ['projects'] | **보관 제외가 쿼리 계약이다** — 화면에 보관 토글이 없는 근거다. 목록·보드 필터 후보·태스크 셀렉트 후보가 이 훅 하나를 공유한다 |
| useProject(id) | projects select * eq id **maybeSingle** | ['project', id] | RLS 0행이면 오류가 아니라 null이다 — 화면이 "부재와 권한 밖을 구분하지 않는" 안내로 받는다 |
| useProjectMembers(projectId) | project_members select * eq project_id order joined_at → **profiles in(ids)** + **user_allocation_totals(ids)** 병렬 | ['project-members', projectId] | 3왕복 고정. 임베드가 성립하지 않아 표시명·이메일을 별도 조회해 합친다 |

- 세 훅 다 필터·정렬을 서버에서 끝내고 쪽 나눔은 화면(usePaged)이 한다 — 모집단이 사내 프로젝트·인원 규모라 고정 왕복으로 충분하다.
- **useProjects는 상태로 거르지 않는다.** ACTIVE·PLANNED 제한은 태스크 생성 셀렉트가 화면에서 걸고, 보드 필터·태스크 상세는 전체를 쓴다 — 같은 조회의 소비 축이 셋으로 갈린다.

### 8~10·15. 변이 4종(직접 DML)

| 함수 | 대상 컬럼 | 서버 강제 |
|------|-----------|-----------|
| updateProject(id, patch) | name · client_name · start_date · end_date · description | RLS projects_update(admin OR manager_id = uid) + CHECK 4종 |
| updateProjectStatus(id, status) | status | 위 정책 통과 후 **projects_column_guard가 admin 전용으로 잠근다** |
| archiveProject(id) | archived_at = now() | 위와 같음(잠금 4컬럼 중 하나) |
| unarchiveProject(id) | archived_at = null | 위와 같음 — archiveProject의 역이며 같은 잠금 컬럼이다(Phase 3-W2) |

- 넷 다 .eq("id", id) 단건 UPDATE이며 **.select("id") + assertAffected로 영향 행 수를 확인한다**(2026-08-02 패치) — RLS USING 불통과는 오류가 아니라 0행이므로, 확인하지 않으면 권한 없는 시도가 조용히 성공으로 보인다. 0행이면 project.forbidden(403)을 던진다. 같은 패턴이 taskLinks.ts의 링크 변이 2종과 문서 도메인 변이 4종·체크리스트 변이 3종([18_documents.md](./18_documents.md))에도 적용돼 있다.
- **updateProjectStatus는 CLOSED에서 벗어나는 전환(재개)도 같은 경로다** — 전이 제약이 없어 CLOSED → PLANNED·ACTIVE·ON_HOLD가 그대로 통과하며, 화면이 CLOSED에서 메뉴 라벨만 "재개·상태 전환"으로 바꾼다(F-PRJ-05 · 실브라우저 검증 2026-08-02: CLOSED → PLANNED 재개·보관 → 해제 왕복 확인).

## 에러 코드

| 코드 | HTTP | 발생 경로 | 정제 |
|------|:----:|-----------|:----:|
| project.field_locked | 403 | projects_column_guard(code·manager_id·status·archived_at) · tasks_column_guard(project_id 지정·변경) | ✔(projects.ts · 보드 경로 둘 다 — 2026-08-02) |
| project.not_member | 422 | tasks_column_guard — 담당자가 그 프로젝트의 현재 멤버가 아님 | ✔(projects.ts · 보드 경로 둘 다 — 2026-08-02) |
| project.closed | 422 | assign_project_member — CLOSED·보관 프로젝트 투입 | ✔ |
| project.manager_locked | 422 | remove_project_member — PM 본인 철수 | ✔ |
| project.forbidden | 403 | **앱 전용** — refineProjectError의 42501 오버라이드. DB RAISE 지점이 없다 | ✔ |
| board.link_cross_project | 422 | task_links_guard · tasks_project_link_guard | ✔(taskLinks.ts LINK_ERROR_TEXT — 2026-08-02) |
| team.not_admin | 403 | assign·remove의 can_write_project 불통과 | ✔ |
| common.not_found | 404 | 프로젝트·대상 직원·활성 투입 행 부재 | ✔ |
| common.validation_failed | 400 | CHECK 위반(23514) — 이름·고객사·설명 길이, 기간 역전, 투입률 범위 | 기본 매핑 |

- **정제가 전 경로에 갖춰졌다(2026-08-02).** mutations/projects.ts의 PROJECT_ERROR_TEXT에 더해, 보드 경로(태스크 생성·수정)의 refineTeamError 매핑 표(mutations/team.ts TEAM_ERROR_TEXT)에 project.field_locked · project.not_member가, 간트 링크 경로(mutations/taskLinks.ts LINK_ERROR_TEXT)에 board.link_cross_project가 등재됐다 — 세 경로 모두 한국어 문안 403/422로 나간다.
- **board.link_cross_team은 폐지됐다** — 0720이 판정을 프로젝트 동일성으로 교체해 DB에 발화 지점이 없다. taskLinks.ts의 매핑도 2026-08-02에 대체 코드(board.link_cross_project)로 교체돼 폐지 문안이 코드에 남아 있지 않다.
- 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

## 연동 테이블

**projects** · **project_members** · **tasks**(project_id) · **task_links**(경계 판정) · **profiles**(표시명·이메일·관리자 판정) · **notifications**(투입·철수 2종)

private 헬퍼 6종(my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids)이 정책·RPC의 판정을 전담한다. 스키마 정본은 [../05_database/15_projects.md](../05_database/15_projects.md)다.

## 추적성

| 표면 | 기능ID | 화면 |
|------|--------|------|
| create_project | F-PRJ-02 | PROJ-LIST |
| assign_project_member | F-PMB-02 | PROJ-MEMBERS |
| remove_project_member | F-PMB-03 | PROJ-MEMBERS |
| user_allocation_totals | F-PMB-04 | PROJ-MEMBERS |
| useProjects · useProject · useProjectMembers | F-PRJ-01·03·07 · F-PMB-01 | PROJ-LIST · PROJ-DETAIL · PROJ-MEMBERS |
| updateProject · updateProjectStatus · archiveProject · unarchiveProject | F-PRJ-04·05·06 | PROJ-DETAIL |
| assign_project_member(변경 모드 재사용) | F-PMB-08 | PROJ-MEMBERS |
| createTask·updateTask의 project_id | F-PRJ-08 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL |
| handover_user의 프로젝트 축 | F-PMB-06 | ADMIN-USERS |

## 관련 문서

- 스키마·RLS·헬퍼 정본 → [../05_database/15_projects.md](../05_database/15_projects.md)
- 함수·트리거 전수 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 기능 명세 → [../02_features/16_projects.md](../02_features/16_projects.md)
- 화면 명세 → [../07_screen/15_projects.md](../07_screen/15_projects.md)
- 태스크 표면(프로젝트 귀속 포함) → [06_board_tasks.md](./06_board_tasks.md)
- 인수인계 Route Handler → [15_admin.md](./15_admin.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
