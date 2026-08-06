# 08_rls_policies — RLS 정책 정본

> **대상**: DayLog — public 32테이블의 RLS 정책 95개 + storage.objects 정책 9개 전수
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06(3차) — **sys_admin ⊃ admin(0860 · 0861)**: `private.is_admin()`이 `is_admin OR is_sys_admin`이 되면서 **is_admin()을 쓰는 정책 37건이 그대로 sys_admin에게 열린다**. 정책 표현식·정책 총수(**95**)는 불변이다 — 포함관계를 정책이 아니라 헬퍼 함수 한 곳에서 구현했기 때문이다. 라이브 실측(RLS 세션 시뮬레이션, 0860 적용 후): sys_admin 세션의 projects 0 → **1** · teams 0 → **1** · team_members 0 → **3** · tasks 0 → **2**(전건), 반면 bug_reports는 admin 세션에서 여전히 **0**(전체 1건)이다. **⚠ private.is_admin()의 authenticated EXECUTE를 revoke하면 이 정책들이 42501로 전부 실패한다**(정책 표현식은 질의 롤 권한으로 평가된다) — 0861이 그 회귀를 복구했다
> **개정일**: 2026-08-06(2차) — **profiles_select에 sys_admin 축 추가(0850)**: id = uid OR shares_team(id) OR is_admin() OR **is_sys_admin()** 4축. 0840이 두 전역 축을 상호배타로 가르면서 sys_admin은 **어느 팀에도 속하지 않고 is_admin도 아닌 계정**이 됐고, 종전 3축으로는 자기 프로필 외에 아무도 읽지 못해 ① 버그리포트 목록의 작성자명이 전부 "확인 불가"로 뜨고 ② sys_admin이 관리할 admin 계정 목록도 빈 목록이 됐다(실화면 실측). 제보 본문은 이미 전량 열려 있는데 작성자 이름만 가리는 것은 보호가 아니라 결손이며, 가려도 reporter_id는 보여 익명성이 생기지도 않는다. **UPDATE 축은 건드리지 않았다** — sys_admin은 남의 프로필을 고칠 일이 없다. 정책 총수는 재정의라 **95 불변**
> **개정일**: 2026-08-06 — 버그리포트 축(0810) 반영: bug_reports 4 · bug_report_attachments 3 정책 추가로 88 → **95**(SELECT 32 · INSERT 24 · UPDATE 22 · DELETE 17) · storage에 bug-files 3정책 추가로 6 → **9** · private 헬퍼 12 → **13종**(is_sys_admin) · **tasks_select 개정**(프로젝트 축 my_project_ids → led_project_ids, 0830)
> **개정일**: 2026-08-02(3차) — 산출물 체크리스트(Phase 3-W2 · 0790) 반영: project_checklist_items 4정책 추가로 84 → **88**(SELECT 30 · INSERT 22 · UPDATE 21 · DELETE 15)
> **개정일**: 2026-08-02(2차) — 산출물 축(D-31 Phase 2) 반영: documents 4 · document_versions 1 · document_access_logs 1 · project_milestones 4 정책 추가로 74 → **84** · storage에 project-docs 3정책 추가로 3 → **6** · private 헬퍼 11 → **12종**(can_author_project) · 봉인 테이블에 document_versions·document_access_logs 추가
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: projects·project_members 정책 8종 추가로 66 → **74** · private 헬퍼 5 → **11종**(프로젝트 6종 신설) · tasks 정책 4종 재정의(프로젝트 축 OR 추가) · task_links 쓰기 3종 재정의(프로젝트 PM/PL 축 추가) · 컬럼 가드 잠금 9 → **10컬럼**
> **개정일**: 2026-08-01 — task_links 정책 4종(0680) 추가로 62 → 66 · 역할별 가시 행수 실측 결과 반영 · 컬럼 가드 잠금 9컬럼(0650) 정정
> **원천**: 라이브 Supabase 실측(2026-08-01 · 2026-08-02 — pg_policies qual·with_check 전문 · pg_class.relrowsecurity/relforcerowsecurity · SET LOCAL ROLE authenticated + request.jwt.claims 주입으로 역할별 SELECT 가시 행수 측정) · db_migration/0200_rls_helpers.sql · db_migration/0210_rls_policies.sql · db_migration/0210_tasks_insert_team_required_fix.sql · db_migration/0600_notifications.sql · db_migration/0610_remove_timesheets.sql · db_migration/1000_storage_buckets_and_realtime.sql · db_migration/0640_drop_unused_objects.sql · db_migration/0680_task_links.sql · db_migration/0710_project_rls.sql · db_migration/0720_tasks_project_axis.sql

접근 통제의 정본이다. **32테이블 전부 ROW LEVEL SECURITY가 ENABLE이고 FORCE는 0개**이며, public 정책은 **95개**(SELECT 32 · INSERT 24 · UPDATE 22 · DELETE 17), storage.objects 정책은 **9개**다.

**전 정책의 대상 롤이 authenticated 단일이다.** anon·service_role용 정책이 하나도 없으므로 미인증 세션은 어떤 행도 보지 못한다.

---

## 표기 규약

| 표기 | 뜻 |
|------|-----|
| **—** | 그 명령의 정책이 **없다**. RLS는 정책 없는 명령을 기본 거부하므로 대시는 "그 명령이 봉인돼 있다"는 뜻이다 |
| uid | (select auth.uid()) — 서브쿼리로 감싸 initPlan 캐싱을 유도하는 관용구. **auth.uid()를 참조하는 정책 전부가 이 형태를 쓴다** |
| is_admin() | (select private.is_admin()) — **0860부터 `is_admin OR is_sys_admin`이다**(sys_admin ⊃ admin). 아래 표에서 is_admin()이 나오는 **37개 정책 전부가 sys_admin에게도 열린다.** 정책 표현식 자체는 하나도 바뀌지 않았다 |
| **is_sys_admin()** | (select private.is_sys_admin()) — profiles.is_sys_admin **단독** 판정. is_admin()과 달리 포함관계가 없어 **admin은 통과하지 못한다**. 포함관계의 예외 둘(버그리포트 열람·처리, admin 계정 관리 가드)에만 쓰인다 |
| is_my_member(x) | (select private.is_my_member(x)) — admin이면 전역 true |
| shares_team(x) | (select private.shares_team(x)) |
| ∈ my_team_ids() / led_team_ids() | in (select private.my_team_ids()) / led_team_ids() |
| ∈ my_project_ids() / led_project_ids() / led_member_project_ids() | in (select private.my_project_ids()) 등 — 각각 내 활성 투입 · 내가 PM·PL인 프로젝트 · 내 리딩 팀원이 참여한 프로젝트 |
| can_write_project(x) | (select private.can_write_project(x)) — **admin이면 전역 true**(is_my_member와 같은 관용) |
| USING / WITH CHECK | 각각 "읽을 수 있는 행" / "쓸 수 있는 결과 행"의 조건. UPDATE는 양쪽을 모두 명시한다 |

- **UPDATE는 USING과 WITH CHECK를 모두 갖는다.** WITH CHECK가 없으면 변경 **후** 행이 정책 밖으로 나가는 것을 막지 못한다 — tasks의 user_id를 타인으로 바꾸는 UPDATE가 USING만으로는 통과한다.
- **생성자 컬럼은 WITH CHECK로 위조를 막는다**: categories.created_by = uid · task_attachments.uploader_id = uid · task_comments.author_id = uid · task_issues.reporter_id = uid. tasks.created_by는 DEFAULT auth.uid()가 같은 역할을 한다.
- **fail-closed**: 세션이 없으면 auth.uid()가 NULL이고 헬퍼도 빈 집합·false를 반환해 모든 행이 비가시가 된다.

---

## 설계 원칙

- **기본 소유자 격리 + 명시 확장 4종**: 소유자 컬럼의 축을 넓히는 SELECT 확장은 **tasks · leaves · notification_settings · daily_work_schedules** 4종뿐이며, 넷 다 같은 표현식 is_my_member(user_id)를 쓴다.
- **work_logs·work_log_entries·notifications는 확장하지 않는다.** 앞 둘은 memo 원문을 담고 뒤엣것은 개인 수신함이다. 팀원 기록 열람은 memo를 반환하지 않는 definer 집계 함수만 통한다.
- **가시성 상속 5종**: task_activities · task_comments · task_attachments · task_links · **bug_report_attachments**의 SELECT는 소유자 컬럼이 아니라 EXISTS(SELECT 1 FROM 부모 …)로 표현돼 부모 테이블의 정책을 그대로 물려받는다. 부속이 노출 폭을 스스로 정하지 않는다. task_links만 그 조건을 **source·target 양쪽**에 요구하고, bug_report_attachments는 tasks가 아니라 **bug_reports를 상속**한다.
- **헬퍼는 전부 private 스키마의 definer이며 13종이다**: 팀 축 5(is_admin · is_my_member · shares_team · my_team_ids · led_team_ids) + **프로젝트 축 7**(my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids · can_author_project) + **시스템 관리 축 1**(is_sys_admin). 정책이 team_members·project_members·profiles를 직접 조회하면 그 테이블 자신의 정책이 다시 평가되어 **무한 재귀**가 되거나(앞 둘) 판정이 자기 가시 범위에 가려 흔들린다(profiles).
- **프로젝트 축은 소유자 컬럼이 없다**: projects·project_members의 읽기는 user_id가 아니라 **투입 여부**로 판정한다(내 활성 투입 OR admin OR 내 리딩 팀원이 참여한 프로젝트). 소유 격리의 예외가 아니라 소유 개념 자체가 다른 축이다.
- **비소유 행은 0행으로 반환된다** — 거부가 아니라 부재로 보이므로 존재 자체가 노출되지 않는다. 앱은 이를 common.not_found(404)로 통일해 표면화한다.

---

## 테이블별 정책 전수 95개

### 개인 설정 (profiles · notification_settings · mail_settings) — 9

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 1 | profiles | profiles_select | SELECT | id = uid OR shares_team(id) OR is_admin() **OR is_sys_admin()** | — |
| 2 | profiles | profiles_insert | INSERT | — | id = uid |
| 3 | profiles | profiles_update | UPDATE | id = uid OR is_admin() | id = uid OR is_admin() |
| 4 | notification_settings | notification_settings_select | SELECT | user_id = uid **OR is_my_member(user_id)** | — |
| 5 | notification_settings | notification_settings_insert | INSERT | — | user_id = uid |
| 6 | notification_settings | notification_settings_update | UPDATE | user_id = uid | user_id = uid |
| 7 | mail_settings | mail_settings_select | SELECT | user_id = uid | — |
| 8 | mail_settings | mail_settings_insert | INSERT | — | user_id = uid |
| 9 | mail_settings | mail_settings_update | UPDATE | user_id = uid | user_id = uid |

셋 다 **DELETE 정책이 없다** — 1:1 확장 행은 계정 CASCADE로만 사라진다. profiles만 읽기 축이 셋(본인·같은 팀·admin)이고 쓰기에 admin이 더해진다. is_admin 컬럼은 정책 위에 BEFORE 가드 2종이 겹친다.

### 카테고리 (전사 공용) — 3

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 10 | categories | categories_select | SELECT | **true** | — |
| 11 | categories | categories_insert | INSERT | — | is_admin() AND created_by = uid |
| 12 | categories | categories_update | UPDATE | is_admin() | is_admin() |

**DELETE 정책이 없다** — 정리는 보관(archived_at)으로만 한다. SELECT가 true인 이유는 소유자가 없는 전사 자원이기 때문이다.

### 업무 기록 (work_logs · work_log_entries) — 8 · 팀 확장 없음

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 13 | work_logs | work_logs_select | SELECT | user_id = uid | — |
| 14 | work_logs | work_logs_insert | INSERT | — | user_id = uid |
| 15 | work_logs | work_logs_update | UPDATE | user_id = uid | user_id = uid |
| 16 | work_logs | work_logs_delete | DELETE | user_id = uid | — |
| 17 | work_log_entries | work_log_entries_select | SELECT | user_id = uid | — |
| 18 | work_log_entries | work_log_entries_insert | INSERT | — | user_id = uid |
| 19 | work_log_entries | work_log_entries_update | UPDATE | user_id = uid | user_id = uid |
| 20 | work_log_entries | work_log_entries_delete | DELETE | user_id = uid | — |

**8정책 전부 소유 축 하나이고 확장 조건이 없다.** 이 부재가 팀 열람 설계의 근거다 — 넓히는 순간 memo 원문이 팀장에게 열린다.

### 태스크·이슈·이력·협업·링크 — 17

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 21 | tasks | tasks_select | SELECT | user_id = uid OR is_my_member(user_id) **OR project_id ∈ led_project_ids()** | — |
| 22 | tasks | tasks_insert | INSERT | — | created_by = uid AND ( **조직 경로**(is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin())) **OR 프로젝트 경로**(project_id IS NOT NULL AND (project_id ∈ led_project_ids() OR is_admin()) AND is_project_member(project_id, user_id)) ) |
| 23 | tasks | tasks_update | UPDATE | user_id = uid OR is_my_member(user_id) **OR project_id ∈ led_project_ids()** | 같은 조건 |
| 24 | tasks | tasks_delete | DELETE | is_my_member(user_id) **OR project_id ∈ led_project_ids()** | — |
| 25 | task_issues | task_issues_select | SELECT | user_id = uid OR reporter_id = uid OR is_my_member(user_id) | — |
| 26 | task_issues | task_issues_insert | INSERT | — | reporter_id = uid AND (user_id = uid OR is_my_member(user_id)) |
| 27 | task_issues | task_issues_update | UPDATE | reporter_id = uid OR is_my_member(user_id) | reporter_id = uid OR is_my_member(user_id) |
| 28 | task_activities | task_activities_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 29 | task_comments | task_comments_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 30 | task_comments | task_comments_insert | INSERT | — | author_id = uid AND EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) |
| 31 | task_attachments | task_attachments_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 32 | task_attachments | task_attachments_insert | INSERT | — | uploader_id = uid AND EXISTS(tasks t WHERE t.id = task_id AND is_my_member(t.user_id)) |
| 33 | task_attachments | task_attachments_delete | DELETE | uploader_id = uid OR EXISTS(tasks t WHERE t.id = task_id AND is_my_member(t.user_id)) | — |
| 34 | task_links | task_links_select | SELECT | EXISTS(tasks t WHERE t.id = source_id) AND EXISTS(tasks t WHERE t.id = target_id) | — |
| 35 | task_links | task_links_insert | INSERT | — | created_by = uid AND EXISTS(tasks t WHERE t.id = source_id AND (t.team_id ∈ led_team_ids() **OR t.project_id ∈ led_project_ids()** OR is_admin())) AND 같은 조건을 target_id에도 |
| 36 | task_links | task_links_update | UPDATE | EXISTS(tasks t WHERE t.id = source_id AND (t.team_id ∈ led_team_ids() **OR t.project_id ∈ led_project_ids()** OR is_admin())) | source·target **양쪽**에 같은 조건 |
| 37 | task_links | task_links_delete | DELETE | EXISTS(tasks t WHERE t.id = source_id AND (t.team_id ∈ led_team_ids() **OR t.project_id ∈ led_project_ids()** OR is_admin())) | — |

- **tasks_insert가 가장 조건이 많다**: 생성자 위조 차단 + (조직 경로 — 담당자가 내 관할 AND 팀이 내가 리딩하는 팀 또는 admin) **OR** (프로젝트 경로 — 프로젝트가 지정됐고 내가 그 PM/PL 또는 admin이며 담당자가 그 프로젝트 멤버). 팀원은 어느 경로로도 태스크를 만들 수 없고 리더도 남의 팀에 못 만든다. **프로젝트 경로로 들어와도 tasks_column_guard가 "담당자 ∈ new.team_id"를 별도 강제**하므로 팀 소속 없는 태스크는 생기지 않는다.
- **tasks_delete는 담당자 본인 축이 없다** — is_my_member(user_id) 또는 프로젝트 PM/PL뿐이라 팀원은 자기 태스크도 지우지 못한다.
- **tasks 4정책 전부에 프로젝트 축이 OR로 더해졌다**(0720). 팀 축 표현식은 한 글자도 바뀌지 않았고 새 축이 나란히 붙은 형태다 — 기존 팀 흐름의 회귀 위험을 없애기 위한 형태다.
- **tasks_select의 프로젝트 축이 2026-08-06(0830)에 좁혀졌다 — my_project_ids(투입자 전원) → led_project_ids(PM·PL 한정)다.** 0720이 정한 D-30 읽기 축의 일부를 의도적으로 뒤집은 개정이며, 이로써 **tasks 4정책의 프로젝트 축이 전부 led_project_ids로 일치**한다(종전에는 읽기만 my_project_ids여서 읽기·쓰기 축이 어긋나 있었다). 경위와 실측 근거는 [04_tasks.md](./04_tasks.md)가 정본이다. **하위 테이블은 자동으로 따라온다** — task_comments·task_attachments·task_activities는 EXISTS로 tasks 가시성을 invoker 상속하고 task_links는 양쪽 태스크에 같은 EXISTS를 걸므로, 0830은 tasks_select 하나만 재정의했다. **task_issues_select는 애초에 프로젝트 축이 없어**(본인·보고자·is_my_member 3축) 무영향이다.
- **task_issues만 reporter_id 축을 갖는다**: 다른 팀 사람도 이슈를 보고할 수 있고 자기가 낸 이슈는 볼 수 있어야 한다. **DELETE 정책이 없어** 보고된 이슈는 지워지지 않는다.
- **task_comments는 SELECT·INSERT 2정책뿐이다** — 수정·삭제 경로가 없는 평면 구조다.
- **task_attachments는 읽기와 쓰기의 축이 다르다**: 읽기는 태스크 가시성 상속, 쓰기는 is_my_member로 좁힌다. **UPDATE 정책이 없어** 교체는 삭제 후 재업로드다.
- **task_activities는 SELECT 하나뿐이다** — INSERT 경로가 task_activity_log(definer)로 봉인돼 이력 위조가 불가능하다.
- **task_links는 태스크 부속 중 유일하게 4정책을 다 갖는다**: 읽기는 가시성 상속인데 쓰기는 **led_team_ids() OR led_project_ids() 축**이라 팀 리더·프로젝트 PM/PL·admin 전용이다 — 링크가 일정 제약이므로 start_date·due_at을 잠근 축과 같아야 한다는 판단이다(0680 설계 ③ · 0720이 프로젝트 축을 더했다). INSERT·UPDATE의 WITH CHECK가 source·target 양쪽을 요구해 **한쪽만 관할인 리더가 남의 태스크로 화살표를 뻗지 못한다**. 경계 위반·순환은 그 위에 task_links_guard가 한 겹 더 막는다 — **그 경계는 2026-08-02에 팀 동일성에서 프로젝트 동일성으로 교체됐다**.

### AI·메일 — 6

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 38 | ai_summaries | ai_summaries_select | SELECT | user_id = uid | — |
| 39 | ai_summaries | ai_summaries_insert | INSERT | — | user_id = uid |
| 40 | ai_summaries | ai_summaries_update | UPDATE | user_id = uid | user_id = uid |
| 41 | ai_usage_logs | ai_usage_logs_select | SELECT | user_id = uid | — |
| 42 | ai_usage_logs | ai_usage_logs_insert | INSERT | — | user_id = uid |
| 43 | mail_logs | mail_logs_select | SELECT | user_id = uid | — |

- ai_summaries는 **DELETE가 없다**(덮어쓰기만), ai_usage_logs는 **UPDATE·DELETE가 없다**(상한 원장 변조 차단), mail_logs는 **SELECT만 있다**(기록은 service role 전용).
- 셋 다 팀 확장이 없다. AI 요약은 업무 기록 파생이라 확장하면 work_logs를 열지 않은 의미가 사라진다.

### 달력 — 5

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 44 | holidays | holidays_select | SELECT | **true** | — |
| 45 | leaves | leaves_select | SELECT | user_id = uid **OR is_my_member(user_id)** | — |
| 46 | leaves | leaves_insert | INSERT | — | user_id = uid |
| 47 | leaves | leaves_update | UPDATE | user_id = uid | user_id = uid |
| 48 | leaves | leaves_delete | DELETE | user_id = uid | — |

holidays는 **쓰기 정책이 전무하다** — 전역 달력을 개인이 고칠 수 없다는 뜻이며 기록 경로는 크론(service role)뿐이다.

### 팀·감사 — 9

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 49 | teams | teams_select | SELECT | id ∈ my_team_ids() OR is_admin() | — |
| 50 | teams | teams_insert | INSERT | — | is_admin() |
| 51 | teams | teams_update | UPDATE | is_admin() | is_admin() |
| 52 | teams | teams_delete | DELETE | is_admin() | — |
| 53 | team_members | team_members_select | SELECT | team_id ∈ my_team_ids() OR is_admin() | — |
| 54 | team_members | team_members_insert | INSERT | — | is_admin() |
| 55 | team_members | team_members_update | UPDATE | is_admin() | is_admin() |
| 56 | team_members | team_members_delete | DELETE | is_admin() | — |
| 57 | team_access_logs | team_access_logs_select | SELECT | **target_user_id = uid** OR is_admin() | — |

- 조직 편성(팀 생성·배정·역할 변경·제명)이 전부 admin 전용이다 — **팀장은 자기 팀 구성원을 바꾸지 못한다**.
- team_access_logs의 소유 축이 **피열람자**인 것이 감사의 성질이다. 열람자 본인은 admin이 아닌 한 자기 열람 이력을 못 보고, **INSERT 정책이 없어** 감사 행을 위조할 수 없다.

### 알림 — 3

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 58 | notifications | notifications_select | SELECT | user_id = uid | — |
| 59 | notifications | notifications_update | UPDATE | user_id = uid | user_id = uid |
| 60 | notifications | notifications_delete | DELETE | user_id = uid | — |

**INSERT 정책이 없다** — 발화 경로는 private.push_notification(definer)과 service role뿐이다. UPDATE는 정책이 소유를, notifications_column_guard가 컬럼 범위(read_at·snooze_until)를 좁히는 2단 구조다([13_notifications.md](./13_notifications.md)).

### 근무 정책 — 6

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 61 | daily_work_schedules | daily_work_schedules_select | SELECT | user_id = uid **OR is_my_member(user_id)** | — |
| 62 | daily_work_schedules | daily_work_schedules_insert | INSERT | — | user_id = uid |
| 63 | daily_work_schedules | daily_work_schedules_update | UPDATE | user_id = uid | user_id = uid |
| 64 | daily_work_schedules | daily_work_schedules_delete | DELETE | user_id = uid | — |
| 65 | app_settings | app_settings_select | SELECT | **true** | — |
| 66 | app_settings | app_settings_update | UPDATE | is_admin() | is_admin() |

app_settings는 **INSERT·DELETE가 없다** — CHECK id = 1과 함께 싱글턴을 이중 보장한다.

### 프로젝트 (실행 축) — 8

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 67 | projects | projects_select | SELECT | id ∈ my_project_ids() OR is_admin() OR id ∈ led_member_project_ids() | — |
| 68 | projects | projects_insert | INSERT | — | is_admin() AND created_by = uid |
| 69 | projects | projects_update | UPDATE | is_admin() OR manager_id = uid | is_admin() OR manager_id = uid |
| 70 | projects | projects_delete | DELETE | is_admin() | — |
| 71 | project_members | project_members_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() | — |
| 72 | project_members | project_members_insert | INSERT | — | can_write_project(project_id) |
| 73 | project_members | project_members_update | UPDATE | can_write_project(project_id) | can_write_project(project_id) |
| 74 | project_members | project_members_delete | DELETE | can_write_project(project_id) | — |

- **두 테이블의 SELECT 축이 같다** — 참여자는 같은 프로젝트의 다른 멤버를 본다. 세 번째 항(led_member_project_ids)이 팀장 읽기 확장이며 **쓰기에는 어디에도 나타나지 않는다**.
- **projects_update가 컬럼을 가르지 못한다.** 정책은 admin 또는 PM 본인까지만 열고, 그 안에서 code·manager_id·status·archived_at 4컬럼은 projects_column_guard(BEFORE UPDATE)가 admin 전용으로 잠근다 — tasks_column_guard와 같은 2단 구조다.
- **projects_insert에 직접 INSERT 경로를 남긴 이유**는 부트스트랩·복구에서 create_project RPC 우회가 필요할 수 있어서다. 그 경로로 들어와도 code CHECK가 형식은 강제한다.
- **project_members에 DELETE 정책이 있지만 앱은 쓰지 않는다** — 철수의 정본 경로는 remove_project_member(left_at UPDATE)이며 행 삭제는 이력을 지운다.
- **can_write_project가 admin 우회를 안에 담는다**(is_my_member 선례) — 정책 표현식이 짧아지고 admin 분기가 네 정책에 흩어지지 않는다.

### 산출물 (문서·마일스톤) — 10

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 75 | documents | documents_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() | — |
| 76 | documents | documents_insert | INSERT | — | can_author_project(project_id) AND (owner_id = uid OR is_admin()) |
| 77 | documents | documents_update | UPDATE | can_write_project(project_id) | can_write_project(project_id) |
| 78 | documents | documents_delete | DELETE | is_admin() | — |
| 79 | document_versions | document_versions_select | SELECT | EXISTS(documents d WHERE d.id = document_id) — documents RLS 상속 | — |
| 80 | document_access_logs | document_access_logs_select | SELECT | is_admin() OR 그 버전이 속한 프로젝트의 is_project_manager() | — |
| 81 | project_milestones | project_milestones_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() | — |
| 82 | project_milestones | project_milestones_insert | INSERT | — | project_id ∈ led_project_ids() OR is_admin() |
| 83 | project_milestones | project_milestones_update | UPDATE | project_id ∈ led_project_ids() OR is_admin() | 좌동 |
| 84 | project_milestones | project_milestones_delete | DELETE | project_id ∈ led_project_ids() OR is_admin() | — |
| 85 | project_checklist_items | project_checklist_items_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() | — |
| 86 | project_checklist_items | project_checklist_items_insert | INSERT | — | project_id ∈ led_project_ids() OR is_admin() |
| 87 | project_checklist_items | project_checklist_items_update | UPDATE | project_id ∈ led_project_ids() OR is_admin() | 좌동 |
| 88 | project_checklist_items | project_checklist_items_delete | DELETE | project_id ∈ led_project_ids() OR is_admin() | — |

- **열람은 전부 프로젝트 가시성 축 그대로다** — 문서·버전·마일스톤·체크리스트에 별도 열람 등급을 두지 않는다. document_versions_select의 EXISTS는 task_links_select와 같은 상속 패턴이다. project_checklist_items 4정책은 project_milestones와 문구까지 동일하다(같은 계획 축 등급 — 0790).
- **document_versions·document_access_logs에 쓰기 정책이 없는 것은 설계다**(0740 설계 ⑤) — 버전 채번·상태 전이·감사 기록은 definer RPC(0760)만 수행한다. 아래 "정책이 없는 것이 설계인 지점" 표에 등재했다.
- **문서 등록만 can_author_project(VIEWER 제외 참여자)이고 속성 수정·폐기는 can_write_project(PM·admin)다** — 등록·업로드는 실행 행위, 속성·폐기는 관리 행위라는 등급 구분이며, 승인·반려(PM·PL·admin)는 RPC 내부 검사가 진다. 상세는 [16_documents.md](./16_documents.md).

### 버그리포트 (제보 축) — 7

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 89 | bug_reports | bug_reports_select | SELECT | reporter_id = uid **OR is_sys_admin()** | — |
| 90 | bug_reports | bug_reports_insert | INSERT | — | reporter_id = uid |
| 91 | bug_reports | bug_reports_update | UPDATE | reporter_id = uid AND **status = 'PENDING'** | 좌동 |
| 92 | bug_reports | bug_reports_delete | DELETE | reporter_id = uid AND **status = 'PENDING'** | — |
| 93 | bug_report_attachments | bug_report_attachments_select | SELECT | EXISTS(bug_reports b WHERE b.id = report_id) — **부모 가시성 상속** | — |
| 94 | bug_report_attachments | bug_report_attachments_insert | INSERT | — | uploader_id = uid AND EXISTS(b WHERE b.id = report_id AND b.reporter_id = uid AND b.status = 'PENDING') |
| 95 | bug_report_attachments | bug_report_attachments_delete | DELETE | EXISTS(b WHERE b.id = report_id AND b.reporter_id = uid AND b.status = 'PENDING') | — |

- **작성이 인증 사용자 전원에게 열린 유일한 업무 테이블이다.** tasks는 리더·admin·PM/PL만, documents는 VIEWER 제외 참여자만 만드는데 bug_reports_insert는 명의 위조(reporter_id = uid)만 막고 나머지를 열어 둔다 — 결함 제보를 조직 구조의 하위에 두지 않는다는 판단이다.
- **읽기 확장이 팀·프로젝트가 아니라 전역 축 하나다** — is_my_member·my_project_ids 같은 관계 헬퍼가 나타나지 않고 is_sys_admin() 하나만 온다. 제보 본문에는 사용자가 겪은 화면·데이터가 그대로 적히므로 처리 담당 외에 넓히지 않는다.
- **수정·삭제가 상태에 걸린 유일한 정책이다** — status = 'PENDING'이 USING과 WITH CHECK 양쪽에 있다. 처리에 들어간 뒤 제보 원문이 바뀌면 sys_admin이 본 근거와 남은 기록이 갈린다.
- **어느 컬럼을 바꾸는지는 정책이 판정하지 못하므로** bug_reports_column_guard(0800)가 content 외 7컬럼 변경을 bug_report.field_locked로 거부한다 — projects·documents와 같은 "정책은 행, 트리거는 컬럼" 2단 구조다.
- **첨부는 읽기와 쓰기의 축이 다르다** — 읽기는 부모 상속이라 sys_admin에게도 열리지만 쓰기는 작성자 전용이다. **DELETE에 uploader_id 조건을 다시 걸지 않은 이유**는 INSERT가 uploader_id = 작성자를 이미 강제해 부모 축이 곧 업로더 축이기 때문이다 — 조건을 더하면 uploader_id가 SET NULL된 행만 아무도 못 지우는 잔여가 된다(task_attachments_delete가 업로더 축을 OR로 남긴 것은 거기서는 쓰기 축과 업로더가 갈릴 수 있기 때문이다).
- **bug_reports에 sys_admin UPDATE·DELETE 정책이 없는 것은 설계다** — 상태 전이가 전부 definer RPC(update_bug_report_status · 0820) 경유여야 알림 발화·해결내역 초기화가 한 트랜잭션에서 보장된다. 아래 "정책이 없는 것이 설계인 지점" 표에 등재했다. 상세는 [17_bug_reports.md](./17_bug_reports.md).

---

## 정책 수 요약

| 테이블 | S | I | U | D | 계 |
|--------|:-:|:-:|:-:|:-:|:--:|
| ai_summaries | 1 | 1 | 1 | 0 | 3 |
| ai_usage_logs | 1 | 1 | 0 | 0 | 2 |
| app_settings | 1 | 0 | 1 | 0 | 2 |
| **bug_report_attachments** | 1 | 1 | 0 | 1 | 3 |
| **bug_reports** | 1 | 1 | 1 | 1 | 4 |
| categories | 1 | 1 | 1 | 0 | 3 |
| daily_work_schedules | 1 | 1 | 1 | 1 | 4 |
| **document_access_logs** | 1 | 0 | 0 | 0 | 1 |
| **document_versions** | 1 | 0 | 0 | 0 | 1 |
| **documents** | 1 | 1 | 1 | 1 | 4 |
| holidays | 1 | 0 | 0 | 0 | 1 |
| leaves | 1 | 1 | 1 | 1 | 4 |
| mail_logs | 1 | 0 | 0 | 0 | 1 |
| mail_settings | 1 | 1 | 1 | 0 | 3 |
| notification_settings | 1 | 1 | 1 | 0 | 3 |
| notifications | 1 | 0 | 1 | 1 | 3 |
| profiles | 1 | 1 | 1 | 0 | 3 |
| **project_checklist_items** | 1 | 1 | 1 | 1 | 4 |
| **project_members** | 1 | 1 | 1 | 1 | 4 |
| **project_milestones** | 1 | 1 | 1 | 1 | 4 |
| **projects** | 1 | 1 | 1 | 1 | 4 |
| task_activities | 1 | 0 | 0 | 0 | 1 |
| task_attachments | 1 | 1 | 0 | 1 | 3 |
| task_comments | 1 | 1 | 0 | 0 | 2 |
| task_issues | 1 | 1 | 1 | 0 | 3 |
| task_links | 1 | 1 | 1 | 1 | 4 |
| tasks | 1 | 1 | 1 | 1 | 4 |
| team_access_logs | 1 | 0 | 0 | 0 | 1 |
| team_members | 1 | 1 | 1 | 1 | 4 |
| teams | 1 | 1 | 1 | 1 | 4 |
| work_log_entries | 1 | 1 | 1 | 1 | 4 |
| work_logs | 1 | 1 | 1 | 1 | 4 |
| **합계** | **32** | **24** | **22** | **17** | **95** |

**SELECT는 32테이블 전부에 정확히 1개씩 있다.** 읽기 축이 없는 테이블은 없고, 대신 조건이 테이블마다 다르다. 4정책을 다 갖는 테이블은 **14개**(**bug_reports** · daily_work_schedules · **documents** · leaves · **project_checklist_items** · **project_members** · **project_milestones** · **projects** · task_links · tasks · team_members · teams · work_log_entries · work_logs)다.

---

## 역할별 가시 행수 실측 (2026-08-01)

SET LOCAL ROLE authenticated + request.jwt.claims 주입으로 계정별 SELECT 결과 행수를 측정했다. **정책 문구가 아니라 실제 동작으로 확인한 값이다.**

| 테이블 | 전체 | MEMBER(두 팀 소속) | LEADER(1팀) | ADMIN |
|---|---|---|---|---|
| work_logs | 651 | **161**(본인만) | **172**(본인만) | **193**(본인만) |
| work_log_entries | 636 | **154**(본인만) | **155**(본인만) | **209**(본인만) |
| tasks | 22 | 13 | 15 | 22 |
| task_links | 4 | 2 | 2 | 4 |
| task_issues | 9 | 6 | 6 | 9 |
| leaves | 23 | 2(본인) | 3(본인+관할 팀원) | 23 |
| notifications | 56 | 27(본인) | 9(본인) | 9(본인) |
| mail_settings | 7 | 1 | 1 | **1** |
| teams / team_members | 2 / 8 | 2 / 8 | 1 / 3 | 2 / 8 |
| categories · holidays · app_settings | 5 · 3 · 1 | 동일 | 동일 | 동일 |

**여기서 확정되는 사실**

1. **work_logs·work_log_entries에 팀 확장이 전혀 없다** — 리더도 admin도 남의 기록 원본을 직접 읽지 못한다. 팀 열람은 memo를 반환하지 않고 감사를 남기는 definer 집계 함수만 통한다.
2. **mail_settings·notifications는 admin 예외조차 없다** — admin도 본인 것만 본다.
3. **MEMBER가 tasks를 보는 축은 user_id = uid(본인 담당)뿐이다** — is_my_member가 MEMBER에게는 false라 같은 팀 다른 사람의 태스크는 보이지 않는다.
4. **task_links는 양쪽 태스크가 다 보여야 보인다** — MEMBER·LEADER가 4행 중 2행만 보는 것이 그 결과다.
5. **team_access_logs는 감시받는 쪽(target)이 자기 열람 기록을 본다** — 어떤 계정이 많은 행을 본다는 것은 그만큼 열람당했다는 뜻이다.
6. teams·team_members는 my_team_ids() 축이라 리더가 아니어도 소속 팀 전체가 보이고, categories·holidays·app_settings는 USING true라 전원 동일하게 보인다.

**projects·project_members와 산출물 4테이블은 이 측정에 없다** — 2026-08-01 시점에 테이블이 존재하지 않았다. 역할별 가시 행수를 같은 방식(claims 주입)으로는 측정하지 않았고(라이브 표본이 작아 축별 차이가 드러나지 않는다) **정책 문구·마이그레이션 원문 대조와 2026-08-02 실브라우저 검증**(팀원 계정에서 참여 프로젝트만 목록에 뜨는 것, 문서·마일스톤이 프로젝트 가시성을 따르는 것)으로 확인했다.

---

## 정책이 없는 것이 설계인 지점

| 테이블 | 없는 명령 | 근거 |
|--------|-----------|------|
| task_activities | I · U · D | 이력 위조 차단. 기록 경로는 task_activity_log(definer) 하나 |
| mail_logs | I · U · D | 발송 원장. 기록은 service role(메일 Route Handler)만 |
| team_access_logs | I · U · D | 감사 위조·삭제 차단. 기록은 팀 집계 definer 3종만 |
| holidays | I · U · D | 전역 달력. 기록은 크론(service role)과 운영자 |
| notifications | **I** | 알림 위조 차단. 발화는 push_notification(definer)과 service role |
| **document_versions** | I · U · D | 버전 append-only. 채번·상태 전이는 문서 RPC 4종(definer)만([16_documents.md](./16_documents.md)) |
| **document_access_logs** | I · U · D | 반출 감사 위조·삭제 차단. 기록은 log_document_access(definer)만 |
| ai_usage_logs | U · D | 상한 원장 변조 차단(append-only) |
| categories | D | 보관으로만 정리 |
| ai_summaries | D | 덮어쓰기만 |
| app_settings | I · D | 싱글턴 유지 |
| task_comments | U · D | 수정·삭제 경로 없음 |
| task_issues | D | 보고된 이슈는 지우지 않음 |
| task_attachments | U | 교체는 삭제 후 재업로드 |
| profiles · notification_settings · mail_settings | D | 계정 CASCADE로만 소멸 |

**"정책이 없다"는 곧 "그 명령을 세션이 수행할 수 없다"** 는 뜻이다. RLS는 정책 없는 명령을 기본 거부하므로 부재 자체가 강제력이다.

---

## storage.objects 정책 6개

| # | 정책명 | cmd | 조건 |
|---|--------|-----|------|
| 1 | task_files_select | SELECT | bucket_id = 'task-files' AND foldername[1]이 uuid 형식 AND EXISTS(tasks t WHERE t.id = foldername[1]::uuid) |
| 2 | task_files_insert | INSERT | 위 조건 + is_my_member(t.user_id) |
| 3 | task_files_delete | DELETE | bucket_id = 'task-files' AND (owner = uid OR (uuid 폴더 AND EXISTS(tasks … is_my_member(t.user_id)))) |
| 4 | **project_docs_select** | SELECT | bucket_id = 'project-docs' AND (foldername[1]::uuid ∈ my_project_ids() OR is_admin() OR ∈ led_member_project_ids()) |
| 5 | **project_docs_insert** | INSERT | bucket_id = 'project-docs' AND can_author_project(foldername[1]::uuid) |
| 6 | **project_docs_delete** | DELETE | bucket_id = 'project-docs' AND is_admin() |

- cmd별 SELECT 2 · INSERT 2 · DELETE 2 = **6**(2026-08-02 라이브 실측). task-files 3(1000) · project-docs 3(1010).
- **두 버킷 다 UPDATE 정책이 없다** — task-files는 교체 규약이 삭제 후 재업로드라서고, project-docs는 버전이 append-only라 교체 개념 자체가 없어서다(더 엄격하다). **project_docs_select는 tasks 상속이 아니라 헬퍼 직접 판정이다** — 경로 첫 세그먼트가 project_id라 프로젝트 가시성 3축 헬퍼를 그대로 쓴다. 삭제가 admin 전용인 것도 append-only의 일부다 — 잘못 올린 파일은 새 버전으로 덮는 것이 규약이다.
- **task_files_select가 tasks의 RLS를 상속한다**: EXISTS 서브쿼리가 invoker 권한으로 평가되므로 태스크가 안 보이면 첨부 객체도 안 보인다. 경로 첫 세그먼트를 태스크 id로 둔 설계가 이 상속을 가능하게 한다.
- **avatars 버킷·정책 4종(avatars_select·insert·update·delete)과 reference 프로젝트 시절의 잔재 버킷 task-attachments(정책 0개·객체 2건)는 0640에서 함께 제거됐다** — avatars는 프로필 사진 업로드가 구현된 적이 없어 객체 0개였고, task-attachments는 어느 마이그레이션도 소유하지 않던 잔재였다. 현재 정본 버킷은 **task-files · project-docs 2종**이다.

---

## service role 사용 지점

RLS를 우회하는 service role 경로는 다음으로 한정한다. 클라이언트 번들에 service role 키를 노출하지 않는다.

| 지점 | 이유 |
|------|------|
| 메일 Route Handler의 mail_logs INSERT | 정책이 SELECT뿐이라 세션으로는 쓸 수 없다 |
| 크론 sync-holidays의 holidays 갱신 | 쓰기 정책이 없다 |
| 직원 관리 Route Handler(초대 발급·비활성화·재활성화) | Supabase Auth Admin API 호출과 profiles·team_members 시드 |
| 재활성화 알림 INSERT | notifications에 INSERT 정책이 없고, 대상이 비활성으로 읽혀 push_notification의 억제 가드에 걸린다 |
| 크론 daily-report·log-reminder의 대상자 조회 | 세션이 없어 RLS 축이 성립하지 않는다 |

---

## 교차 계정·교차 팀 차단 게이트

같은 사실을 여러 계층이 겹쳐 막는다. 한 층이 뚫려도 다음 층이 남는 구조다.

| 공격 | 1층(제약) | 2층(RLS) | 3층(트리거·함수) |
|------|-----------|----------|------------------|
| 타인 슬롯에 자기 항목 매달기 | 복합 FK (user_id, work_log_id) | work_log_entries_insert(user_id = uid) | — |
| 타인 태스크를 자기 기록에 연결 | 복합 FK (user_id, task_id) | 위와 같음 | — |
| A 태스크 댓글을 B 이슈에 붙이기 | 복합 FK (task_id, issue_id) | task_comments_insert(EXISTS tasks) | — |
| 남의 팀에 태스크 만들기 | tasks.team_id NOT NULL | tasks_insert(team_id ∈ led_team_ids() OR is_admin()) | tasks_column_guard(담당자 팀 소속 검증) |
| 자기 난이도 낮추기·마감 시각 미루기 | — | tasks_update(가시성만 본다) | **tasks_column_guard 10컬럼 잠금** |
| 자기 우선순위·제목·설명·계층 바꾸기 | — | 위와 같음 | 위와 같음(0650이 4컬럼을, 0720이 project_id를 더했다) |
| **태스크를 임의 프로젝트로 옮겨 가시성 넓히기** | tasks_project_fk(RESTRICT) | tasks_update(가시성만 본다) | **tasks_column_guard ④-2**(old·new 양쪽 프로젝트의 PM/PL 또는 admin) + **is_project_member**(담당자 투입 검증) |
| 남의 태스크로 선후행 링크 뻗기 | task_links FK · UQ(source, target) | task_links_insert(source·target **양쪽** 리더/PM·PL/admin) | **task_links_guard**(같은 **프로젝트** 강제 · 순환 판정) |
| **링크 한쪽만 프로젝트를 옮겨 경계 깨기** | — | — | **tasks_project_link_guard**(반대쪽과 project_id가 달라지는 변경 자체를 차단) |
| **PM이 아닌 사람이 인력 투입·철수** | — | project_members_insert/update/delete(can_write_project) | assign·remove RPC 첫머리의 can_write_project(definer라 함수 안 검사가 최종 강제) |
| **PM 몰래 인력 투입** | — | — | assign·remove가 **관리자 전원에게 알림 사본**을 남긴다(감시 축) |
| 프로젝트 코드·상태·PM·보관 임의 변경 | projects_code_uniq · code CHECK | projects_update(admin OR PM 본인) | **projects_column_guard 4컬럼 잠금**(admin 전용) |
| 자기 admin 승격 | — | profiles_update(본인 허용) | **profiles_admin_guard** |
| 마지막 admin 강등 | — | — | **profiles_last_admin_guard** |
| 팀원 기록 memo 열람 | — | **확장 정책 부재** | 집계 함수 반환 타입에 memo 없음 |
| 타인 효율 직접 조회 | — | — | calc_efficiency에 **대상 지정 인자 없음** · 코어 EXECUTE 회수 |
| 이력·감사 위조 | — | **INSERT 정책 부재** | definer 함수만 기록 |
| 알림 위조·타인 알림 조작 | — | **INSERT 정책 부재** + UPDATE 소유 축 | notifications_column_guard 2컬럼 |
| 담당자 없는 태스크 만들기 | — | — | team_members_delete_guard(미완료 태스크 제명 차단) |

**가장 강한 두 지점은 정책의 부재와 함수 시그니처다** — work_logs 확장을 만들지 않은 것, calc_efficiency에 대상 인자를 두지 않은 것. 둘 다 코드로 우회할 수 없다.

---

## 관련 문서

- private 헬퍼 11종·definer 판정 기준 → [09_functions_triggers.md](./09_functions_triggers.md)
- 프로젝트 축 테이블·헬퍼·가드 상세 → [15_projects.md](./15_projects.md)
- 제약·복합 FK·트리거 가드 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 팀 축·감사 소유 축 → [12_teams.md](./12_teams.md)
- 알림 컬럼 가드 → [13_notifications.md](./13_notifications.md)
- 정책을 만든 마이그레이션 → [10_migrations_seed.md](./10_migrations_seed.md)
- RLS 소유 격리 아키텍처·위협 모델 → [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md) · [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md) · [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
