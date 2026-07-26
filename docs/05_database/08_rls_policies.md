# 08_rls_policies — RLS 정책 정본

> **대상**: DayLog — 22개 테이블 전 정책의 명령별 USING·WITH CHECK 표현식
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · D-02 하이브리드 RBAC · D-04 팀장 열람 범위 · D-12 열람 감사) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(6절 RLS 정책 확정안) · 본 폴더 도메인 명세(01~06·11~14) · [../../reference/db_migration/0200_rls.sql](../../reference/db_migration/0200_rls.sql) · [../../reference/db_migration/0730_rls_team.sql](../../reference/db_migration/0730_rls_team.sql)
> **개정일**: 2026-07-26 — 결정0726 반영. tasks_insert 본인 분기 삭제 · tasks_delete를 is_my_member 축으로 교체 · task_comments 2정책 · task_attachments 3정책 신설(총 62개)
> **개정일**: 2026-07-26 — tasks_insert에 타인 배정 시 team_id 필수 조건을 더하고 컬럼 가드 축을 6컬럼으로 갱신(D-18). **정책 총수는 62개 그대로다** — 조건이 하나 늘 뿐 정책 개수는 변하지 않는다

DayLog의 격리는 애플리케이션 코드가 아닌 **DB 계층의 RLS**로 강제한다. 기본은 소유자 본인(auth.uid()) 접근이고, 확장은 **명시 정책으로만** 연다. 역할 판정은 private 스키마 security definer 헬퍼 5종으로만 하고(무한 재귀 방지), 컬럼 수준 권한은 BEFORE UPDATE 트리거가 담당한다. RLS는 개발 착수 시점부터 활성화한다.

이 문서는 **RLS 마이그레이션이 실제로 생성해야 하는 정책의 선언**이다(설명이 아니다).

---

## 표기 규약

| 표기 | 뜻 |
|------|-----|
| **—** | **그 명령의 정책을 생성하지 않는다.** RLS는 정책이 없는 명령을 기본 거부하므로, 대시(—)는 "허용하지 않는다"가 아니라 "**정책을 만들지 않는다**"는 지시다 |
| uid | (select auth.uid()) — 서브쿼리로 감싸 initPlan 캐싱을 유도하는 관용구 |
| is_my_member(x) | (select private.is_my_member(x)) — boolean 헬퍼 호출도 같은 관용구로 감싼다 |
| ∈ led_team_ids() | in (select private.led_team_ids()) — 집합 반환 헬퍼는 IN 서브쿼리로 쓴다 |
| USING / WITH CHECK | 각각 "읽을 수 있는 행" / "쓸 수 있는 결과 행"의 조건. UPDATE는 **양쪽을 모두 명시**한다 |

- **정책이 없는 명령은 기본 거부다.** 표에 적힌 명령의 정책만 만들고 나머지는 만들지 않는다. append-only 테이블(ai_usage_logs · mail_logs · task_activities · team_access_logs)과 이력 보존 테이블(task_issues · **task_comments** · timesheets), 그리고 **task_attachments의 UPDATE 부재**가 이 규칙 위에 서 있다.
- **UPDATE는 USING과 WITH CHECK를 모두 명시한다.** WITH CHECK가 없으면 변경 **후** 행이 정책 밖으로 나가는 것을 막지 못한다 — 예를 들어 tasks의 user_id를 타인으로 바꾸는 UPDATE가 USING만으로는 통과한다.
- **생성자 컬럼은 WITH CHECK로 위조를 막는다**: timesheets.created_by = uid, categories.created_by = uid. 강제하지 않으면 권한 있는 사용자가 타인 명의로 행을 만들 수 있고, 생성자 기준 판정이 함께 무너진다. tasks.created_by는 DEFAULT auth.uid()가 같은 역할을 한다.
- **fail-closed**: 세션이 없으면 auth.uid()가 NULL이 되고 헬퍼도 빈 집합·false를 반환해 모든 행이 비가시 처리된다.

---

## 설계 원칙

- **기본 소유자 격리 + 명시 확장 4종**: 전 테이블에 RLS 활성. 기본은 소유자 본인의 행만 접근하며 비소유 행은 0행으로 반환된다(존재 노출 방지 — common.not_found 404로 통일). **소유자 컬럼을 두고 그 축을 넓히는 SELECT 확장은 tasks · leaves · notification_settings · daily_work_schedules 4종**뿐이며, 넷 모두 **private.is_my_member(user_id)** 라는 같은 표현식을 쓴다.
- **가시성 상속 3종은 다른 축이다**: task_activities · task_comments · task_attachments는 소유자 컬럼이 아니라 **대상 태스크의 가시성을 EXISTS로 상속**한다. 이 셋은 위 확장 4종에 들어가지 않는다 — 부속 자원의 노출 폭은 대상이 정하고 부속이 스스로 넓히거나 좁히지 않는다는 별개 규칙이다. **다만 task_attachments의 쓰기(INSERT·DELETE)는 상속이 아니라 is_my_member로 좁힌다.**
- **work_logs · work_log_entries는 확장하지 않는다(D-04)**: RLS로 행을 열면 memo 컬럼이 따라 열린다 — RLS는 행 단위라 컬럼 마스킹을 표현할 수 없다. 두 테이블에는 소유자 4정책만 두고, 팀장·admin의 팀원 기록 열람은 **반환 타입에 memo가 없는 security definer 집계 함수**만 통한다. 배제를 "정책 부재"로 표현했기 때문에 이후 누군가 memo를 감추려다 실수할 여지가 없다.
- **역할·멤버십 헬퍼 5종**: 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀한다. private 스키마 security definer 헬퍼로만 판정한다 — led_team_ids() · my_team_ids() · is_admin() · is_my_member(p_user_id) · shares_team(p_user_id). 정책은 서브쿼리를 쓰지 않고 이 다섯만 호출한다.
- **admin 판정은 하이브리드다(D-02)**: is_admin()은 profiles.is_admin = true인지만 본다. 그리고 **is_my_member는 호출자가 admin이면 대상과 무관하게 true를 반환**하므로, 리더 읽기 확장 4종이 admin에게 전사로 자동 확대된다 — 정책마다 is_admin() 분기를 덧대면 네 정책 중 한 곳을 빠뜨리는 순간 admin의 열람 범위가 테이블별로 갈린다. **admin의 전사 열람이 헬퍼 한 곳에 구현된다**는 것이 이 설계의 핵심이다.
- **집합 반환과 boolean 반환의 쓰임이 다르다**: 스캔 대상 테이블의 **컬럼**으로 판정하는 축은 집합 헬퍼 + IN으로(tasks.team_id ∈ led_team_ids()), 인자가 고정된 판정은 boolean으로 쓴다. 전자를 boolean 헬퍼로 쓰면 컬럼 값이 행마다 달라 **스캔 행 수만큼 함수가 평가**된다.
- **컬럼 수준 권한은 트리거로**: RLS는 행 단위라 컬럼 권한을 표현하지 못한다. tasks의 **리더 전용 6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**) · task_issues의 content와 **resolution**(1회 기록 후 불변) · profiles의 is_admin · timesheets의 superseded_at 외 전 컬럼은 BEFORE 가드가 비권한 변경을 거부한다([09_functions_triggers.md](./09_functions_triggers.md)).
- **DB 계층 강제**: 조회는 브라우저 클라이언트 select(RLS 신뢰), 단순 CRUD 변이는 브라우저 클라이언트 write, 원자·복합 연산은 security invoker RPC, 서버 시크릿 파이프라인(LLM·SMTP·크론)은 Route Handler로 처리한다. Server Actions는 채택하지 않는다 — 어느 경로든 최종 격리는 RLS가 강제한다.
- **정책 표기 관용구**: 조건은 (select auth.uid())로 감싸 쓴다. 서브쿼리로 감싸면 값을 한 번만 평가한다(initPlan 캐싱). 팀 헬퍼도 (select private.fn()) 형태로 감싸 스캔 행마다 재평가되지 않게 한다.
- **service role 최소화**: 크론(일일 리포트·휴일 동기화·리마인더)만 service role을 쓴다. 계정 발급·비활성화·인수인계는 Route Handler 예외이며 admin 가드를 서버에서 재확인한다. service role 키는 클라이언트 번들에 절대 노출하지 않는다.

---

## 테이블별 정책 전수

### 개인 설정 (profiles · notification_settings · mail_settings)

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| profiles | profiles_select | SELECT | id = uid **OR** shares_team(profiles.id) **OR** is_admin() | — |
| profiles | profiles_insert | INSERT | — | id = uid |
| profiles | profiles_update | UPDATE | id = uid **OR** is_admin() | id = uid **OR** is_admin() |
| profiles | — | DELETE | — | — |
| notification_settings | notification_settings_select | SELECT | user_id = uid **OR** is_my_member(notification_settings.user_id) | — |
| notification_settings | notification_settings_insert | INSERT | — | user_id = uid |
| notification_settings | notification_settings_update | UPDATE | user_id = uid | user_id = uid |
| notification_settings | — | DELETE | — | — |
| mail_settings | mail_settings_select | SELECT | user_id = uid | — |
| mail_settings | mail_settings_insert | INSERT | — | user_id = uid |
| mail_settings | mail_settings_update | UPDATE | user_id = uid | user_id = uid |
| mail_settings | — | DELETE | — | — |

- **profiles에 INSERT 정책이 필요한 이유**: complete_onboarding이 security invoker라 **호출자의 INSERT 정책을 그대로 통과해야 한다**. 세 테이블 중 하나라도 INSERT 정책이 없으면 초기 확인이 100% 실패한다.
- **profiles select에 is_admin()을 더하는 근거**: **미배정 사용자 배정은 admin의 전 사용자 조회를 전제한다**. 신규 발급 계정은 팀 미배정으로 시작하므로 shares_team이 어떤 admin에 대해서도 거짓이고, 팀 축만으로는 배정 대상이 배정 UI에 나타나지 않아 배정 자체가 성립하지 않는다. is_admin()은 이미 profiles UPDATE에 열린 축이라 **읽기 축을 쓰기 축에 맞추는 정정**이다.
- **profiles UPDATE를 admin에게 여는 이유**: 계정 관리(표시명 정정·비활성 처리 준비·is_admin 부여)가 admin의 관리 행위다. 읽기 축만 넓히고 쓰기를 본인 전용으로 두면 admin이 배정 대상을 볼 수는 있어도 고칠 수 없어 관리가 0행 갱신으로 조용히 실패한다.
- **is_admin 컬럼은 정책 위에 가드가 따로 잠근다**: UPDATE 정책(본인 OR admin)을 통과해도 profiles_admin_guard가 admin 세션이 아니면 is_admin 변경을 거부한다. **이 가드가 없으면 전 사용자가 자기 행을 UPDATE해 스스로 admin이 된다** — 이 도메인의 최상위 방어다.
- **mail_settings에는 팀 확장이 없다**: 메일 수신 설정은 효율 분모 입력이 아니라 순수 개인 설정이라 팀장이 읽을 근거가 없다. notification_settings와 대비되는 지점이다.
- DELETE 정책을 두지 않는다 — 세 테이블 모두 계정 CASCADE로만 사라진다.

### 카테고리 (전사 공용)

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| categories | categories_select | SELECT | **true** | — |
| categories | categories_insert | INSERT | — | is_admin() **AND** created_by = uid |
| categories | categories_update | UPDATE | is_admin() | is_admin() |
| categories | — | DELETE | — | — |

- **SELECT가 true다**: 전사 공용 단일 세트라 소유자 대조 축이 없다. 팀장 드릴다운을 위한 is_my_member 확장도 불필요해진다 — 사용자별 카테고리였다면 필요했을 확장이 전환으로 사라졌다([02_categories.md](./02_categories.md)).
- **INSERT WITH CHECK에 created_by = uid를 함께 건다**: admin이 타인 명의로 분류를 만드는 것을 막는다. 생성자 컬럼 위조 방지 공통 규칙이다.
- **DELETE 정책을 두지 않는다**: 정리는 archived_at UPDATE(soft delete)로만 한다. work_log_entries가 NO ACTION으로 참조하므로 물리 삭제는 어차피 FK가 막지만, 참조되지 않은 카테고리까지 지울 수 있게 열면 분류 체계가 조용히 사라진다.

### 업무 기록 (work_logs · work_log_entries) — 팀 확장 없음

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| work_logs | work_logs_select | SELECT | user_id = uid | — |
| work_logs | work_logs_insert | INSERT | — | user_id = uid |
| work_logs | work_logs_update | UPDATE | user_id = uid | user_id = uid |
| work_logs | work_logs_delete | DELETE | user_id = uid | — |
| work_log_entries | work_log_entries_select | SELECT | user_id = uid | — |
| work_log_entries | work_log_entries_insert | INSERT | — | user_id = uid |
| work_log_entries | work_log_entries_update | UPDATE | user_id = uid | user_id = uid |
| work_log_entries | work_log_entries_delete | DELETE | user_id = uid | — |

```sql
-- 이 두 정책에 is_my_member 분기를 더하지 않는 것이 D-04의 구조적 강제 지점이다.
create policy work_log_entries_select on public.work_log_entries
  for select to authenticated
  using (user_id = (select auth.uid()));
```

- **is_my_member 분기가 없다**: 팀장·admin은 이 두 테이블의 어떤 행도 보지 못한다. 리더 읽기 확장 4종에 들어가지 않는 유일한 업무 데이터이며, admin의 전사 권한도 여기에는 미치지 않는다.
- **팀 열람은 definer 함수만 통한다**: team_overview · member_summary · member_task_entries **셋 모두** 반환 타입에 memo를 포함하지 않으며, 호출 시 team_access_logs에 감사 행을 남긴다. **타입 수준에서 유출 경로가 사라지는 것**이 이 설계의 목적이다([09_functions_triggers.md](./09_functions_triggers.md)).
- **RLS만으로 막히지 않는 경로가 하나 있다**: user_id는 본인이면서 work_log_id·task_id만 타 계정 자원을 가리키는 INSERT다. WITH CHECK는 user_id만 보고 FK 검사는 RLS를 우회하므로, 이 경로는 **복합 FK**가 막는다([07_constraints_integrity.md](./07_constraints_integrity.md)).

### 태스크·이슈·이력·협업

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| tasks | tasks_select | SELECT | user_id = uid **OR** is_my_member(tasks.user_id) | — |
| tasks | tasks_insert | INSERT | — | 아래 단일 분기 |
| tasks | tasks_update | UPDATE | user_id = uid **OR** is_my_member(tasks.user_id) | user_id = uid **OR** is_my_member(tasks.user_id) |
| tasks | tasks_delete | DELETE | **is_my_member(tasks.user_id)** | — |
| task_issues | task_issues_select | SELECT | user_id = uid **OR** reporter_id = uid **OR** is_my_member(task_issues.user_id) | — |
| task_issues | task_issues_insert | INSERT | — | reporter_id = uid **AND** (user_id = uid **OR** is_my_member(task_issues.user_id)) |
| task_issues | task_issues_update | UPDATE | reporter_id = uid **OR** is_my_member(task_issues.user_id) | reporter_id = uid **OR** is_my_member(task_issues.user_id) |
| task_issues | — | DELETE | — | — |
| task_activities | task_activities_select | SELECT | EXISTS(select 1 from public.tasks t where t.id = task_activities.task_id) | — |
| task_activities | — | INSERT · UPDATE · DELETE | — | — |
| task_comments | task_comments_select | SELECT | EXISTS(select 1 from public.tasks t where t.id = task_comments.task_id) | — |
| task_comments | task_comments_insert | INSERT | — | author_id = uid **AND** EXISTS(select 1 from public.tasks t where t.id = task_comments.task_id) |
| task_comments | — | UPDATE · DELETE | — | — |
| task_attachments | task_attachments_select | SELECT | EXISTS(select 1 from public.tasks t where t.id = task_attachments.task_id) | — |
| task_attachments | task_attachments_insert | INSERT | — | uploader_id = uid **AND** EXISTS(대상 태스크 **AND** is_my_member(t.user_id)) |
| task_attachments | task_attachments_delete | DELETE | uploader_id = uid **OR** EXISTS(대상 태스크 **AND** is_my_member(t.user_id)) | — |
| task_attachments | — | UPDATE | — | — |

```sql
-- tasks_insert — 리더·admin 할당 단일 분기(팀원 생성 경로 없음)
--                + 타인 배정 시 팀 필수(개인 태스크는 본인 담당만)
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.is_my_member(tasks.user_id))
    and (team_id is null
         or team_id in (select private.led_team_ids())
         or (select private.is_admin()))
    -- 타인을 담당자로 지정하면 반드시 팀 태스크여야 한다
    and (user_id = (select auth.uid()) or team_id is not null)
  );

create policy tasks_delete on public.tasks
  for delete to authenticated
  using ((select private.is_my_member(tasks.user_id)));
```

- **읽기 확장 축을 is_my_member(user_id)로 둔다**: 리더 읽기 확장 4종이 전부 같은 헬퍼 한 개로 판정되어 열람 범위가 테이블별로 갈리지 않고, is_my_member가 admin에게 전역 true를 주므로 admin의 전사 열람이 자동으로 성립한다. team_id 축(team_id ∈ led_team_ids())으로 판정하면 **팀원의 개인 태스크(team_id NULL)가 리더에게 안 보여** 리더 대시보드가 반쪽이 된다.
- **tasks_insert의 분기가 하나로 줄었다**(결정0726): 종전 본인 분기(user_id = uid AND team_id ∈ my_team_ids())를 삭제한다. **팀원이 막히는 지점**은 private.is_my_member다 — 이 헬퍼는 "호출자가 admin이거나, 대상이 호출자의 리딩 팀 소속"인데 팀원은 led_team_ids()가 빈 집합이고 admin도 아니므로 **자기 자신에 대해서도 거짓**이다. 개인 태스크(team_id NULL)조차 만들 수 없으며, 결정1이 헬퍼 한 곳에서 강제된다.
- **팀장·관리자 본인 태스크는 막히지 않는다**: 팀장은 자기 리딩 팀의 team_members 행(role = LEADER)을 가지므로 is_my_member(팀장 본인)이 그 행을 찾아 참이고, team_id NULL이면 세 번째 조건도 통과한다. 관리자는 is_my_member의 admin 분기가 전역 참을 주고 team_id 조건도 is_admin() OR로 통과하므로, 어느 팀에도 속하지 않아도 성립한다.
- **종전 본인 분기의 팀 소속 검증(my_team_ids)이 사라져도 우회가 생기지 않는다**: 남은 분기의 team_id 조건이 led_team_ids() 또는 is_admin()이라 종전보다 **좁다**. "자기 태스크를 아무 팀에나 꽂는" 경로는 리딩 팀 밖 team_id가 애초에 통과하지 못해 막힌다.
- **리더 분기의 team_id 조건에 is_admin()을 OR로 둔다**: admin은 팀에 소속되지 않을 수 있어 led_team_ids()가 빈 집합이다. 이 분기가 없으면 admin이 팀 태스크를 만들지 못한다.
- **네 번째 조건이 타인 배정 개인 태스크를 닫는다**(D-18): 개인 태스크(team_id NULL)는 user_id = auth.uid()일 때만 통과하므로, 리더·admin이 자기 개인 태스크를 만드는 경로는 그대로 열리고 **타인에게 배정하는 개인 태스크는 만들 수 없다**. 세 번째 조건이 team_id IS NULL을 무조건 허용하기 때문에 이 조건이 없으면 리더가 team_id NULL 태스크를 팀원에게 배정할 수 있다. 위반은 **team.assignment_requires_team(422)** 이다 — 권한이 없는 것이 아니라 입력이 불완전한 것이라 403이 아니다.
- **이 조건이 컬럼 가드 1항의 전제를 복원한다**: "개인 태스크는 소유자 자유 편집"이 안전한 이유는 개인 태스크의 소유자가 곧 생성자이기 때문이었다. D-16으로 팀원 생성이 막히면서 이 전제가 깨져 있었고(리더가 만든 타인 담당 개인 태스크는 소유자 ≠ 생성자다), 이 조건이 다시 참으로 만든다. 가드를 개인 태스크로 확장하는 대안은 created_by ≠ user_id 판정 축이 늘고 팀 소속 판정이 없어 편집 권한자가 애매해지므로 택하지 않는다([09_functions_triggers.md](./09_functions_triggers.md)).
- **정책 개수는 62 그대로다** — 조건이 하나 늘 뿐이며 tasks는 여전히 4정책이다.
- **담당자가 그 팀 소속인지는 정책이 아니라 가드가 최종 강제한다**: is_my_member는 "내 리딩 팀 **중 어느 한 팀**의 소속"까지만 보므로, 두 팀 이상을 리딩하는 리더가 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 정책만으로는 통과한다. tasks_column_guard가 INSERT 시 담당자의 그 팀 소속을 검증한다(team.not_member 403).
- **DELETE를 생성과 같은 축(is_my_member)에 맞춘다**(결정0726): 종전의 담당자 본인 전용에서 **관할 팀장·관리자**로 옮긴다. 만든 사람이 지운다는 대칭이 성립하고, 팀원은 생성도 삭제도 못 한다. 팀장은 리딩 팀 구성원 담당 태스크와 자기 담당 태스크를, 관리자는 전사를 삭제한다. 삭제는 되돌릴 수 없고 이력·댓글·첨부 메타가 CASCADE로 함께 사라지므로 축을 넓히는 것이 아니라 **책임 있는 역할로 옮기는** 변경이다.
- **task_issues의 세 축**: user_id(대상 태스크 담당자) · reporter_id(보고자) · is_my_member(담당자 관할). 담당자·보고자·관할 리더 셋이 같은 스레드를 본다. INSERT는 보고자 위조를 막고(reporter_id = uid) 대상이 본인 태스크이거나 관할 팀원 태스크여야 한다. **UPDATE 허용 컬럼에 resolution이 더해진다** — 정책은 그대로이고 컬럼 가드(task_issues_guard)가 허용 컬럼을 넷으로 넓힌다([09_functions_triggers.md](./09_functions_triggers.md)).
- **task_issues에 DELETE 정책이 없다** — 이력 보존이다.
- **task_activities는 SELECT 하나뿐이다**: 쓰기 정책을 전부 두지 않아 **task_activity_log(definer) 트리거만이 유일한 기록 경로**가 된다. SELECT는 EXISTS로 tasks를 조회해 **대상 태스크의 가시성을 그대로 상속**한다 — invoker EXISTS라 tasks_select가 걸러 0행이면 이력도 보이지 않는다. 부속 자원의 노출 폭은 대상이 정하고 부속이 스스로 넓히거나 좁히지 않는다.

```sql
create policy task_comments_select on public.task_comments
  for select to authenticated
  using (exists (select 1 from public.tasks t
                  where t.id = task_comments.task_id));

create policy task_comments_insert on public.task_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.tasks t
                 where t.id = task_comments.task_id)
  );
```

- **task_comments에 UPDATE·DELETE 정책을 두지 않는다.** RLS 기본 거부가 이력 보존을 강제한다 — task_issues.content와 같은 원칙이며 정정은 새 댓글이 받는다.
- **가시성 상속의 근거**: EXISTS가 invoker라 tasks_select가 그대로 걸린다. 대상 태스크가 0행이면 댓글도 보이지 않고 달 수도 없다 — task_activities_select와 같은 패턴이다.
- **작성 권한을 별도로 좁히지 않는다**: 태스크가 보이는 사람은 댓글을 달 수 있다. 담당자(팀원)·관할 팀장·관리자 셋이 같은 스레드에서 논의한다는 것이 이 표면의 목적이다. author_id = uid는 작성자 위조를 막는 공통 규칙이다.
- **이슈 교차 삽입은 정책이 아니라 복합 FK가 막는다**: 가시 태스크의 댓글에 타 태스크 이슈 uuid를 끼워 넣는 경로는 (task_id, issue_id) → task_issues(task_id, id)가 거부한다([07_constraints_integrity.md](./07_constraints_integrity.md)).

```sql
create policy task_attachments_select on public.task_attachments
  for select to authenticated
  using (exists (select 1 from public.tasks t
                  where t.id = task_attachments.task_id));

create policy task_attachments_insert on public.task_attachments
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (select 1 from public.tasks t
                 where t.id = task_attachments.task_id
                   and (select private.is_my_member(t.user_id)))
  );

create policy task_attachments_delete on public.task_attachments
  for delete to authenticated
  using (
    uploader_id = (select auth.uid())
    or exists (select 1 from public.tasks t
                where t.id = task_attachments.task_id
                  and (select private.is_my_member(t.user_id)))
  );
```

- **읽기와 쓰기의 축이 다르다**: 읽기는 태스크 가시성 상속(담당자 팀원도 받는다), 쓰기는 is_my_member(팀장·관리자)다. "팀장·관리자가 올리고 담당자가 받는다"가 정책 두 줄로 갈린다 — 같은 테이블에서 두 축이 갈리는 자리는 여기뿐이며, 다른 테이블은 읽기·쓰기가 같은 축이거나 쓰기를 본인으로 좁힌다.
- **UPDATE 정책을 두지 않는다** — 교체는 삭제 후 재업로드다. 경로만 바꾸는 UPDATE를 열면 메타와 실물이 어긋난다.
- **DELETE에 업로더 본인 축을 OR로 남긴다**: 업로더가 리딩 팀에서 빠지거나 관리자 권한을 잃어도 자기가 올린 파일은 회수할 수 있어야 한다. is_my_member 축만 두면 그 상태에서 삭제 주체가 사라진다.
- **실물 삭제와 행 삭제는 별개다**: 정책이 여는 것은 메타 행뿐이고 버킷 객체는 Storage 정책이 판정한다. 삭제 경로는 객체 삭제 → 행 삭제 순이며, 태스크 CASCADE로 행만 사라진 고아 객체는 한계로 등재한다([07_constraints_integrity.md](./07_constraints_integrity.md)).

### AI·메일

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| ai_summaries | ai_summaries_select | SELECT | user_id = uid | — |
| ai_summaries | ai_summaries_insert | INSERT | — | user_id = uid |
| ai_summaries | ai_summaries_update | UPDATE | user_id = uid | user_id = uid |
| ai_summaries | — | DELETE | — | — |
| ai_usage_logs | ai_usage_logs_select | SELECT | user_id = uid | — |
| ai_usage_logs | ai_usage_logs_insert | INSERT | — | user_id = uid |
| ai_usage_logs | — | UPDATE · DELETE | — | — |
| mail_logs | mail_logs_select | SELECT | user_id = uid | — |
| mail_logs | — | INSERT · UPDATE · DELETE | — | — |

- **ai_summaries에 팀 확장이 없다**: 요약 입력이 본인 기록의 memo 원문이므로 결과물도 본인만 본다. 팀장이 팀원 요약을 읽을 수 있으면 memo가 요약을 통해 흘러 D-04가 우회된다.
- **ai_usage_logs는 append-only**: UPDATE·DELETE 정책이 없어 상한 원장의 무결성이 지켜진다. INSERT는 claim_ai_usage RPC(invoker)가 이 정책을 통과해 수행한다.
- **mail_logs는 SELECT만 둔다**: 이 테이블이 **전 사용자 합산 상한의 원장**이라 사용자 세션 쓰기를 허용하면 한 사용자가 공유 상한을 고갈시킬 수 있다. 기록은 크론·온디맨드 모두 service role 전용이다.

### 달력

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| holidays | holidays_select | SELECT | **true** | — |
| holidays | — | INSERT · UPDATE · DELETE | — | — |
| leaves | leaves_select | SELECT | user_id = uid **OR** is_my_member(leaves.user_id) | — |
| leaves | leaves_insert | INSERT | — | user_id = uid |
| leaves | leaves_update | UPDATE | user_id = uid | user_id = uid |
| leaves | leaves_delete | DELETE | user_id = uid | — |

- **holidays에 쓰기 정책을 두지 않아 기록 주체를 service role 배치 크론으로 한정한다** — 사용자 세션이 전역 휴일을 오염시킬 경로를 스키마에서 차단한다. 전역 lookup이라 소유 축이 성립하지 않으므로 SELECT는 true다.
- **leaves는 읽기만 확장한다**: 휴가는 효율 분모의 입력값이라 타인이 쓰면 그 사람의 점수를 조작할 수 있다. DELETE를 본인에게 여는 이유는 휴가 취소가 정상 경로이기 때문이다.

### 팀·감사

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| teams | teams_select | SELECT | id ∈ my_team_ids() **OR** is_admin() | — |
| teams | teams_insert | INSERT | — | is_admin() |
| teams | teams_update | UPDATE | is_admin() | is_admin() |
| teams | teams_delete | DELETE | is_admin() | — |
| team_members | team_members_select | SELECT | team_id ∈ my_team_ids() **OR** is_admin() | — |
| team_members | team_members_insert | INSERT | — | is_admin() |
| team_members | team_members_update | UPDATE | is_admin() | is_admin() |
| team_members | team_members_delete | DELETE | is_admin() | — |
| team_access_logs | team_access_logs_select | SELECT | target_user_id = uid **OR** is_admin() | — |
| team_access_logs | — | INSERT · UPDATE · DELETE | — | — |

- **teams SELECT에 is_admin() 축이 필요한 이유**: admin은 팀 소속 의무가 없어 my_team_ids()가 빈 집합일 수 있다. 이 축이 없으면 **admin이 전사 팀 목록을 못 보고**, 팀 생성 직후의 INSERT … RETURNING도 0행이 된다(생성자는 새 팀의 멤버가 아니다).
- **team_members 쓰기가 admin 전용인 이유**: 팀장이 자기 팀에 사람을 넣고 빼면 팀 경계를 팀장이 스스로 정하게 되어 admin의 조직 편성 권한이 무의미해진다. 제명 시 tasks.team_id 회수는 team_members_cleanup 트리거가 담당한다.
- **team_access_logs에 쓰기 정책이 없다**: 감사 행을 만드는 유일한 경로는 definer 팀 집계 함수다. 세션이 감사 행을 넣을 수 있으면 열람 없이 행을 심거나 정책을 우회한 열람이 기록 없이 지나갈 수 있다.
- **SELECT는 열람 **대상**에게 열린다**: target_user_id = uid이며, 열람자가 자기 열람 이력을 보는 축은 두지 않는다 — 감사는 감시받는 쪽의 권리다. admin은 전사 감사를 위해 열려 있다.

### 타임시트·근무 정책

| 테이블 | 정책명 | 명령 | USING | WITH CHECK |
|--------|--------|:----:|-------|-----------|
| timesheets | timesheets_select | SELECT | is_admin() **OR** target_user_id = uid | — |
| timesheets | timesheets_insert | INSERT | — | is_admin() **AND** created_by = uid |
| timesheets | timesheets_update | UPDATE | is_admin() | is_admin() |
| timesheets | — | DELETE | — | — |
| daily_work_schedules | daily_work_schedules_select | SELECT | user_id = uid **OR** is_my_member(daily_work_schedules.user_id) | — |
| daily_work_schedules | daily_work_schedules_insert | INSERT | — | user_id = uid |
| daily_work_schedules | daily_work_schedules_update | UPDATE | user_id = uid | user_id = uid |
| daily_work_schedules | daily_work_schedules_delete | DELETE | user_id = uid | — |
| app_settings | app_settings_select | SELECT | **true** | — |
| app_settings | app_settings_update | UPDATE | is_admin() | is_admin() |
| app_settings | — | INSERT · DELETE | — | — |

- **timesheets UPDATE가 admin에게 열려 있어도 timesheets_supersede_guard가 superseded_at 외 변경을 거부한다** — 확정 스냅샷은 사후 조작되지 않는다. DELETE 정책은 두지 않는다(정산 근거 자료).
- **created_by가 nullable인데도 INSERT로는 NULL이 들어가지 않는다**: WITH CHECK의 created_by = uid가 NULL일 때 NULL로 평가되어 TRUE가 아니므로 RLS가 거부한다. NULL을 만드는 유일한 경로는 FK의 SET NULL 액션이며, 그 경로만 가드가 RI 예외로 통과시킨다([13_timesheets.md](./13_timesheets.md)).
- **daily_work_schedules를 리더에게 여는 근거**: 효율 분모의 window 소스라 리더·admin이 읽지 못하면 팀 집계에서 폴백으로 떨어져 **같은 하루의 기록률이 갈린다**. 쓰기는 본인 전용이다 — 타인이 쓰면 그 사람의 분모를 조작할 수 있다.
- **app_settings에 INSERT·DELETE 정책을 두지 않는다**: 행은 시드가 만들고 이후 UPDATE만 한다. **행이 사라지면 출근 창·기준 근무·등급 컷오프·슬롯 상한의 기준이 없어져 자율출근제와 효율 등급이 통째로 판정 불능**이 되므로, 삭제 가능성 자체를 없앤다. SELECT가 true인 이유는 모든 사용자가 자기 화면의 기본값과 자기 등급 컷오프를 알아야 하기 때문이다.

---

## 정책 수 요약

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 계 |
|--------|:------:|:------:|:------:|:------:|:--:|
| profiles | ● | ● | ● | — | 3 |
| notification_settings | ● | ● | ● | — | 3 |
| mail_settings | ● | ● | ● | — | 3 |
| categories | ● | ● | ● | — | 3 |
| work_logs | ● | ● | ● | ● | 4 |
| work_log_entries | ● | ● | ● | ● | 4 |
| tasks | ● | ● | ● | ● | 4 |
| task_issues | ● | ● | ● | — | 3 |
| task_activities | ● | — | — | — | 1 |
| task_comments | ● | ● | — | — | **2** |
| task_attachments | ● | ● | — | ● | **3** |
| ai_summaries | ● | ● | ● | — | 3 |
| ai_usage_logs | ● | ● | — | — | 2 |
| mail_logs | ● | — | — | — | 1 |
| holidays | ● | — | — | — | 1 |
| leaves | ● | ● | ● | ● | 4 |
| teams | ● | ● | ● | ● | 4 |
| team_members | ● | ● | ● | ● | 4 |
| team_access_logs | ● | — | — | — | 1 |
| timesheets | ● | ● | ● | — | 3 |
| daily_work_schedules | ● | ● | ● | ● | 4 |
| app_settings | ● | — | ● | — | 2 |
| **합계** | **22** | **17** | **15** | **8** | **62** |

전 22테이블에 SELECT 정책이 있고, 나머지 명령은 위 표에 ● 표시된 것만 생성한다. **정책 총수 62개**가 마이그레이션의 검수 기준이다.

- **tasks는 4정책 그대로다** — INSERT의 분기가 둘에서 하나로 줄고 DELETE의 조건이 바뀌었을 뿐 정책 개수는 변하지 않는다. 늘어난 5개는 전부 신설 2테이블(task_comments 2 · task_attachments 3)이다.
- UPDATE 열이 15로 그대로인 이유는 **신설 2테이블 모두 UPDATE 정책을 두지 않기** 때문이다. DELETE는 tasks(조건만 교체)에 task_attachments 하나가 더해져 7 → 8이 된다.

---

## append-only·이력 보존 테이블

RLS가 정책 없는 명령을 기본 거부하므로, 이력 행은 생성 후 소유자도 변경·삭제할 수 없다.

| 테이블 | 근거 | 정책 구성 |
|--------|------|----------|
| ai_usage_logs | 1일 상한 판정·비용 추적의 무결성 | SELECT(본인) · INSERT(본인). UPDATE·DELETE 없음 |
| mail_logs | 발송량 상한 판정·발송 이력 감사 | SELECT(본인)만. 기록은 service role 전용 |
| task_activities | 이력 위조 차단 | SELECT(대상 상속)만. 기록은 definer 트리거 전용 |
| team_access_logs | 열람 감사 위조·누락 차단 | SELECT(열람 대상·admin)만. 기록은 definer 집계 함수 전용 |
| task_issues | 이슈 스레드 이력 보존 | DELETE 없음. UPDATE는 컬럼 가드가 content를 잠그고 resolution을 1회 기록으로 잠근다 |
| task_comments | 논의 이력 보존·사후 위조 차단 | SELECT(대상 상속) · INSERT(대상 상속 + 작성자 본인). **UPDATE·DELETE 없음** |
| timesheets | 정산 근거 자료 보존 | DELETE 없음. UPDATE는 컬럼 가드가 superseded_at만 허용 |

- **task_attachments는 이 표에 넣지 않는다** — DELETE 정책이 있어 append-only도 이력 보존도 아니다. 다만 **UPDATE 정책이 없어** 메타 행의 사후 변조(경로 바꿔치기)는 같은 방식으로 닫혀 있다.

---

## service role 사용 지점

RLS를 우회하는 service role은 사용자 세션이 없는 서버 전용 경로에만 쓰며 지점을 최소화한다.

| 지점 | 이유 | 최소화 원칙 |
|------|------|------------|
| 일일 리포트 메일 크론 | 크론은 특정 사용자 세션이 없어 auth.uid()가 없다. 발송 대상 조회(receive_enabled AND daily_report_enabled)·mail_logs INSERT에 필요 | CRON_SECRET 검증 통과 요청만. 대상 범위를 두 플래그로 좁히고 발송 결과 기록 외 다른 쓰기를 하지 않는다 |
| 미기록 리마인더 크론 | 근무 슬롯에 미기록분이 있는 사용자 조회(daily_work_schedules·profiles·notification_settings·work_logs 교차)·mail_logs INSERT에 필요 | CRON_SECRET 검증 통과 요청만. 판정 분모는 효율 분모와 **동일 정의**를 참조만 한다([09_functions_triggers.md](./09_functions_triggers.md)) |
| 공휴일 동기화 크론 | holidays는 전역 테이블이라 쓰기 정책 자체를 두지 않는다 — 기록은 service role만 가능하다 | CRON_SECRET 검증 통과 요청만. 당해 + 익년 공휴일을 upsert하고 다른 테이블 쓰기를 하지 않는다 |
| 메일 발송 상한 집계·이력 기록 | 상한이 **전 사용자 합산**이라 소유자 스코프 RLS로는 집계가 불가능하다 | 사용자 식별은 세션으로 먼저 끝내고, service role은 mail_logs 카운트·INSERT에만 쓴다. 카운트는 건수만 반환한다 |
| 계정 발급·비활성화·인수인계 | 초대 발급(Auth Admin API)·비활성화·타인 소유 자원의 소유자 변경은 어떤 사용자 세션 권한으로도 표현할 수 없다 | **admin 판정을 세션(is_admin())으로 Route Handler 진입에서 먼저 끝내고**, 그 뒤 service role은 Auth Admin 호출과 대상 테이블 쓰기에만 쓴다. 키는 서버 환경변수 전용이다 |

- 사용자 대면 요청(초기 확인·기록·요약·설정·팀 조회)은 모두 세션 기반이라 service role을 쓰지 않는다.
- **크론은 각각 독립 등록한다.** 시각 분기를 한 라우트에 통합하면 그 라우트 하나가 죽을 때 세 작업이 함께 죽는다.

---

## 교차 계정·교차 팀 차단 게이트

완료 기준은 실제 계정 2개로 타 계정 데이터의 조회·생성·수정이 불가함을 확인하도록 요구한다.

| 시나리오 | 기대 결과 |
|----------|----------|
| 계정 A 세션이 계정 B의 work_logs SELECT | 0행 |
| user_id를 B로 위조한 INSERT | 거부(WITH CHECK 불일치) |
| user_id는 본인이면서 work_log_id·task_id만 타 계정 자원을 가리키는 INSERT | 거부(**복합 FK** — RLS만으로는 막히지 않는 유일 경로) |
| **팀장이 팀원 work_logs·work_log_entries SELECT** | **0행 — D-04. 확장 정책이 아예 없다** |
| **admin이 임의 사용자 work_log_entries SELECT** | **0행 — admin의 전사 권한도 여기에는 미치지 않는다** |
| 팀장이 팀원 tasks·leaves·notification_settings·daily_work_schedules SELECT | 허용(리더 읽기 확장 4종) |
| 팀장이 팀원 notification_settings·daily_work_schedules UPDATE(분모 조작 시도) | 거부(쓰기는 본인만) |
| 팀장이 팀원 leaves INSERT·DELETE(대리 등록·취소) | 거부(쓰기는 본인만) |
| **다른 팀** 리더가 그 팀원 tasks SELECT | 0행(is_my_member 거짓) |
| MEMBER가 같은 팀 다른 MEMBER의 tasks SELECT | 0행(읽기 확장은 리더·admin만) |
| admin이 임의 사용자 tasks SELECT | 허용(is_my_member의 admin 전역 true) |
| 일반 사용자가 자기 profiles.is_admin을 true로 UPDATE(자기 승격) | **거부(profiles_admin_guard → team.not_admin 403). 최상위 방어** |
| admin이 시스템의 마지막 admin을 false로 UPDATE | 거부(profiles_last_admin_guard → team.last_admin_protected 409) |
| 비admin이 team_members INSERT·UPDATE·DELETE | 거부(is_admin() 거짓 → team.not_admin 403) |
| 비admin이 categories INSERT·UPDATE | 거부(settings.admin_only 403) |
| 비admin이 app_settings UPDATE | 거부(settings.admin_only 403) |
| 누구든 app_settings INSERT·DELETE(정책 무력화 시도) | 거부(정책 없음 → 기본 거부. 행이 사라지면 자율출근제·등급이 판정 불능이 된다) |
| MEMBER가 팀 태스크의 difficulty·estimated_minutes·user_id·team_id 변경 | 거부(tasks_column_guard → team.field_locked 403). 개인 태스크는 자유 편집 — **소유자가 곧 생성자라 자기 채점이 아니다**(tasks_insert 네 번째 조건이 그 전제를 세운다) |
| **MEMBER가 자기 담당 팀 태스크의 due_date UPDATE(마감 미루기)** | **거부(tasks_column_guard 6컬럼 → team.field_locked 403). 계획 이행률 22 + 납기 준수율 18의 자기 채점 경로를 닫는다(D-18)** |
| **MEMBER가 자기 담당 팀 태스크의 start_date UPDATE** | **거부(동일). 기간 두 컬럼을 한 쌍으로 잠근다** |
| **MEMBER가 set_task_dates RPC로 팀 태스크 기간 조정** | **거부 — RPC가 invoker라 UPDATE가 가드를 그대로 통과하며 team.field_locked(403)에 걸린다. RPC에 별도 권한 분기를 두지 않는다** |
| **리더·admin이 팀원 담당 팀 태스크의 기간 UPDATE** | **허용(OLD.team_id의 리더 또는 admin)** |
| **MEMBER가 팀 태스크 INSERT(자기 담당으로)** | **거부(tasks_insert 단일 분기 — is_my_member가 자기 자신에 대해서도 거짓 → board.create_forbidden 403)** |
| **리더가 team_id 없이 팀원을 담당자로 지정해 INSERT** | **거부(tasks_insert 네 번째 조건 → team.assignment_requires_team 422). 타인 배정 개인 태스크는 존재할 수 없다(D-18)** |
| **MEMBER가 개인 태스크(team_id NULL) INSERT** | **거부 — 결정0726의 "개인 태스크도 금지"가 같은 헬퍼 하나로 강제된다. team_id 조건이 아니라 is_my_member가 막는다** |
| **MEMBER가 자기 담당 태스크 DELETE** | **거부(tasks_delete가 is_my_member 축 → board.delete_forbidden 403)** |
| **리더가 리딩 팀 팀원 담당 태스크 DELETE** | **허용(is_my_member 참). admin은 전사 삭제** |
| **다른 팀 리더가 그 팀원 담당 태스크 DELETE** | **거부(is_my_member 거짓)** |
| 팀장 본인 담당 태스크 INSERT(team_id NULL) | 허용 — 팀장은 자기 리딩 팀의 team_members 행을 가져 is_my_member(본인)이 참이다. 관리자는 admin 분기로 통과한다. **네 번째 조건도 user_id = uid 축으로 통과한다** |
| 리딩하지 않는 팀 uuid를 team_id로 지정한 INSERT | 거부(tasks_insert의 team_id 조건이 led_team_ids() 또는 is_admin()이라 종전 본인 분기보다 좁다) |
| 두 팀을 리딩하는 리더가 T1 태스크를 T2 소속 팀원에게 할당 | 거부(tasks_column_guard의 담당자 팀 소속 검증 → team.not_member 403) |
| RESOLVED 이슈를 OPEN으로 되돌려 resolved_by 위조 시도 | 거부(task_issues_guard → task.issue_already_resolved 409) |
| **이미 기록된 이슈 resolution을 다른 값으로 UPDATE** | **거부(task_issues_guard → task.issue_resolution_immutable 403). 값 → NULL도 거부** |
| **비가시 태스크에 task_comments INSERT** | **거부(EXISTS가 invoker라 tasks_select로 0행 → 대상 태스크가 없는 것과 같다)** |
| **자기가 단 댓글의 content UPDATE·DELETE** | **거부(정책 없음 → 기본 거부. 정정은 새 댓글)** |
| **가시 태스크의 댓글에 타 태스크 이슈 uuid를 issue_id로 INSERT** | **거부(복합 FK (task_id, issue_id) → task_issues(task_id, id))** |
| **MEMBER가 자기 담당 태스크에 task_attachments INSERT** | **거부(INSERT WITH CHECK의 is_my_member → task.attachment_forbidden 403)** |
| **MEMBER가 자기 담당 태스크의 첨부 SELECT** | **허용 — 읽기는 태스크 가시성 상속이라 쓰기와 축이 다르다** |
| **비가시 태스크의 첨부 SELECT** | **0행(대상 태스크가 0행이면 첨부도 보이지 않는다)** |
| **task_attachments UPDATE(경로 바꿔치기)** | **거부(정책 없음 → 교체는 삭제 후 재업로드)** |
| 사용자가 task_activities에 직접 INSERT·UPDATE·DELETE | 거부(정책 없음 → definer 트리거만) |
| 사용자가 team_access_logs에 직접 INSERT(감사 위조) | 거부(정책 없음 → definer 집계 함수만) |
| 열람자가 자기 team_access_logs 행 SELECT | 0행(SELECT는 열람 **대상**에게만 열린다. admin은 예외) |
| 사용자가 mail_logs INSERT(상한 원장 부풀리기) | 거부(정책 없음 → service role만) |
| 사용자가 ai_usage_logs UPDATE·DELETE(상한 리셋) | 거부(정책 없음) |
| 사용자가 holidays INSERT·UPDATE(전역 달력 오염) | 거부(정책 없음 → service role 크론만) |
| 확정된 timesheets의 data·period UPDATE | 거부(컬럼 가드 → team.timesheet_immutable 403) |
| 사용자가 timesheets DELETE | 거부(정책 없음) |
| 보관된 카테고리로 신규 기록 항목 INSERT(RPC 우회) | **통과 — 제약으로 표현 불가능한 한계**([07_constraints_integrity.md](./07_constraints_integrity.md)). RPC 경로에서는 log.category_archived 422 |

---

## 관련 문서

- 제약·복합 FK·컬럼 가드 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- private 헬퍼 5종 정의·팀 집계 함수·가드 판정식 → [09_functions_triggers.md](./09_functions_triggers.md)
- 업무 기록의 팀 확장 미적용 논증 → [03_work_logs.md](./03_work_logs.md)
- 하이브리드 admin 판정 축 → [01_profiles_settings.md](./01_profiles_settings.md) · [12_teams.md](./12_teams.md)
- 열람 감사(team_access_logs) → [12_teams.md](./12_teams.md)
- 정책 적용 순서(헬퍼 선행) → [10_migrations_seed.md](./10_migrations_seed.md)
