# 08_rls_policies — RLS 정책 정본

> **대상**: DayLog — public 22테이블의 RLS 정책 62개 + storage.objects 정책 7개 전수
> **작성일**: 2026-07-29
> **원천**: 라이브 Supabase 실측(2026-07-29 — pg_policies · pg_class.relrowsecurity 전수 조회) · db_migration/0200_rls_helpers.sql · db_migration/0210_rls_policies.sql · db_migration/0210_tasks_insert_team_required_fix.sql · db_migration/0600_notifications.sql · db_migration/0610_remove_timesheets.sql · db_migration/1000_storage_buckets_and_realtime.sql

접근 통제의 정본이다. **22테이블 전부 ROW LEVEL SECURITY가 ENABLE이고 FORCE는 0개**이며, public 정책은 **62개**(SELECT 22 · INSERT 16 · UPDATE 15 · DELETE 9), storage.objects 정책은 **7개**다.

**전 정책의 대상 롤이 authenticated 단일이다.** anon 정책이 하나도 없으므로 미인증 세션은 어떤 행도 보지 못한다.

---

## 표기 규약

| 표기 | 뜻 |
|------|-----|
| **—** | 그 명령의 정책이 **없다**. RLS는 정책 없는 명령을 기본 거부하므로 대시는 "그 명령이 봉인돼 있다"는 뜻이다 |
| uid | (select auth.uid()) — 서브쿼리로 감싸 initPlan 캐싱을 유도하는 관용구. **62정책 전부 이 형태를 쓴다** |
| is_admin() | (select private.is_admin()) |
| is_my_member(x) | (select private.is_my_member(x)) — admin이면 전역 true |
| shares_team(x) | (select private.shares_team(x)) |
| ∈ my_team_ids() / led_team_ids() | in (select private.my_team_ids()) / led_team_ids() |
| USING / WITH CHECK | 각각 "읽을 수 있는 행" / "쓸 수 있는 결과 행"의 조건. UPDATE는 양쪽을 모두 명시한다 |

- **UPDATE는 USING과 WITH CHECK를 모두 갖는다.** WITH CHECK가 없으면 변경 **후** 행이 정책 밖으로 나가는 것을 막지 못한다 — tasks의 user_id를 타인으로 바꾸는 UPDATE가 USING만으로는 통과한다.
- **생성자 컬럼은 WITH CHECK로 위조를 막는다**: categories.created_by = uid · task_attachments.uploader_id = uid · task_comments.author_id = uid · task_issues.reporter_id = uid. tasks.created_by는 DEFAULT auth.uid()가 같은 역할을 한다.
- **fail-closed**: 세션이 없으면 auth.uid()가 NULL이고 헬퍼도 빈 집합·false를 반환해 모든 행이 비가시가 된다.

---

## 설계 원칙

- **기본 소유자 격리 + 명시 확장 4종**: 소유자 컬럼의 축을 넓히는 SELECT 확장은 **tasks · leaves · notification_settings · daily_work_schedules** 4종뿐이며, 넷 다 같은 표현식 is_my_member(user_id)를 쓴다.
- **work_logs·work_log_entries·notifications는 확장하지 않는다.** 앞 둘은 memo 원문을 담고 뒤엣것은 개인 수신함이다. 팀원 기록 열람은 memo를 반환하지 않는 definer 집계 함수만 통한다.
- **가시성 상속 3종**: task_activities · task_comments · task_attachments의 SELECT는 소유자 컬럼이 아니라 EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id)로 표현돼 tasks의 정책을 그대로 물려받는다. 부속이 노출 폭을 스스로 정하지 않는다.
- **헬퍼는 전부 private 스키마의 definer다**: is_admin · is_my_member · shares_team · my_team_ids · led_team_ids. 정책이 team_members를 직접 조회하면 team_members 자신의 정책이 다시 평가되어 **무한 재귀**가 된다.
- **비소유 행은 0행으로 반환된다** — 거부가 아니라 부재로 보이므로 존재 자체가 노출되지 않는다. 앱은 이를 common.not_found(404)로 통일해 표면화한다.

---

## 테이블별 정책 전수 62개

### 개인 설정 (profiles · notification_settings · mail_settings) — 9

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 1 | profiles | profiles_select | SELECT | id = uid OR shares_team(id) OR is_admin() | — |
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

### 태스크·이슈·이력·협업 — 13

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 21 | tasks | tasks_select | SELECT | user_id = uid OR is_my_member(user_id) | — |
| 22 | tasks | tasks_insert | INSERT | — | created_by = uid AND is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin()) |
| 23 | tasks | tasks_update | UPDATE | user_id = uid OR is_my_member(user_id) | user_id = uid OR is_my_member(user_id) |
| 24 | tasks | tasks_delete | DELETE | is_my_member(user_id) | — |
| 25 | task_issues | task_issues_select | SELECT | user_id = uid OR reporter_id = uid OR is_my_member(user_id) | — |
| 26 | task_issues | task_issues_insert | INSERT | — | reporter_id = uid AND (user_id = uid OR is_my_member(user_id)) |
| 27 | task_issues | task_issues_update | UPDATE | reporter_id = uid OR is_my_member(user_id) | reporter_id = uid OR is_my_member(user_id) |
| 28 | task_activities | task_activities_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 29 | task_comments | task_comments_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 30 | task_comments | task_comments_insert | INSERT | — | author_id = uid AND EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) |
| 31 | task_attachments | task_attachments_select | SELECT | EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id) | — |
| 32 | task_attachments | task_attachments_insert | INSERT | — | uploader_id = uid AND EXISTS(tasks t WHERE t.id = task_id AND is_my_member(t.user_id)) |
| 33 | task_attachments | task_attachments_delete | DELETE | uploader_id = uid OR EXISTS(tasks t WHERE t.id = task_id AND is_my_member(t.user_id)) | — |

- **tasks_insert가 가장 조건이 많다**: 생성자 위조 차단 + 담당자가 내 관할 + 팀이 내가 리딩하는 팀(또는 admin). 세 조건이 함께 걸려 팀원은 태스크를 만들 수 없고 리더도 남의 팀에 못 만든다.
- **tasks_delete는 담당자 본인 축이 없다** — is_my_member(user_id)뿐이라 팀원은 자기 태스크도 지우지 못한다. 리더·admin만 삭제한다.
- **task_issues만 reporter_id 축을 갖는다**: 다른 팀 사람도 이슈를 보고할 수 있고 자기가 낸 이슈는 볼 수 있어야 한다. **DELETE 정책이 없어** 보고된 이슈는 지워지지 않는다.
- **task_comments는 SELECT·INSERT 2정책뿐이다** — 수정·삭제 경로가 없는 평면 구조다.
- **task_attachments는 읽기와 쓰기의 축이 다르다**: 읽기는 태스크 가시성 상속, 쓰기는 is_my_member로 좁힌다. **UPDATE 정책이 없어** 교체는 삭제 후 재업로드다.
- **task_activities는 SELECT 하나뿐이다** — INSERT 경로가 task_activity_log(definer)로 봉인돼 이력 위조가 불가능하다.

### AI·메일 — 6

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 34 | ai_summaries | ai_summaries_select | SELECT | user_id = uid | — |
| 35 | ai_summaries | ai_summaries_insert | INSERT | — | user_id = uid |
| 36 | ai_summaries | ai_summaries_update | UPDATE | user_id = uid | user_id = uid |
| 37 | ai_usage_logs | ai_usage_logs_select | SELECT | user_id = uid | — |
| 38 | ai_usage_logs | ai_usage_logs_insert | INSERT | — | user_id = uid |
| 39 | mail_logs | mail_logs_select | SELECT | user_id = uid | — |

- ai_summaries는 **DELETE가 없다**(덮어쓰기만), ai_usage_logs는 **UPDATE·DELETE가 없다**(상한 원장 변조 차단), mail_logs는 **SELECT만 있다**(기록은 service role 전용).
- 셋 다 팀 확장이 없다. AI 요약은 업무 기록 파생이라 확장하면 work_logs를 열지 않은 의미가 사라진다.

### 달력 — 5

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 40 | holidays | holidays_select | SELECT | **true** | — |
| 41 | leaves | leaves_select | SELECT | user_id = uid **OR is_my_member(user_id)** | — |
| 42 | leaves | leaves_insert | INSERT | — | user_id = uid |
| 43 | leaves | leaves_update | UPDATE | user_id = uid | user_id = uid |
| 44 | leaves | leaves_delete | DELETE | user_id = uid | — |

holidays는 **쓰기 정책이 전무하다** — 전역 달력을 개인이 고칠 수 없다는 뜻이며 기록 경로는 크론(service role)뿐이다.

### 팀·감사 — 9

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 45 | teams | teams_select | SELECT | id ∈ my_team_ids() OR is_admin() | — |
| 46 | teams | teams_insert | INSERT | — | is_admin() |
| 47 | teams | teams_update | UPDATE | is_admin() | is_admin() |
| 48 | teams | teams_delete | DELETE | is_admin() | — |
| 49 | team_members | team_members_select | SELECT | team_id ∈ my_team_ids() OR is_admin() | — |
| 50 | team_members | team_members_insert | INSERT | — | is_admin() |
| 51 | team_members | team_members_update | UPDATE | is_admin() | is_admin() |
| 52 | team_members | team_members_delete | DELETE | is_admin() | — |
| 53 | team_access_logs | team_access_logs_select | SELECT | **target_user_id = uid** OR is_admin() | — |

- 조직 편성(팀 생성·배정·역할 변경·제명)이 전부 admin 전용이다 — **팀장은 자기 팀 구성원을 바꾸지 못한다**.
- team_access_logs의 소유 축이 **피열람자**인 것이 감사의 성질이다. 열람자 본인은 admin이 아닌 한 자기 열람 이력을 못 보고, **INSERT 정책이 없어** 감사 행을 위조할 수 없다.

### 알림 — 3

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 54 | notifications | notifications_select | SELECT | user_id = uid | — |
| 55 | notifications | notifications_update | UPDATE | user_id = uid | user_id = uid |
| 56 | notifications | notifications_delete | DELETE | user_id = uid | — |

**INSERT 정책이 없다** — 발화 경로는 private.push_notification(definer)과 service role뿐이다. UPDATE는 정책이 소유를, notifications_column_guard가 컬럼 범위(read_at·snooze_until)를 좁히는 2단 구조다([13_notifications.md](./13_notifications.md)).

### 근무 정책 — 6

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 57 | daily_work_schedules | daily_work_schedules_select | SELECT | user_id = uid **OR is_my_member(user_id)** | — |
| 58 | daily_work_schedules | daily_work_schedules_insert | INSERT | — | user_id = uid |
| 59 | daily_work_schedules | daily_work_schedules_update | UPDATE | user_id = uid | user_id = uid |
| 60 | daily_work_schedules | daily_work_schedules_delete | DELETE | user_id = uid | — |
| 61 | app_settings | app_settings_select | SELECT | **true** | — |
| 62 | app_settings | app_settings_update | UPDATE | is_admin() | is_admin() |

app_settings는 **INSERT·DELETE가 없다** — CHECK id = 1과 함께 싱글턴을 이중 보장한다.

---

## 정책 수 요약

| 테이블 | S | I | U | D | 계 |
|--------|:-:|:-:|:-:|:-:|:--:|
| ai_summaries | 1 | 1 | 1 | 0 | 3 |
| ai_usage_logs | 1 | 1 | 0 | 0 | 2 |
| app_settings | 1 | 0 | 1 | 0 | 2 |
| categories | 1 | 1 | 1 | 0 | 3 |
| daily_work_schedules | 1 | 1 | 1 | 1 | 4 |
| holidays | 1 | 0 | 0 | 0 | 1 |
| leaves | 1 | 1 | 1 | 1 | 4 |
| mail_logs | 1 | 0 | 0 | 0 | 1 |
| mail_settings | 1 | 1 | 1 | 0 | 3 |
| notification_settings | 1 | 1 | 1 | 0 | 3 |
| notifications | 1 | 0 | 1 | 1 | 3 |
| profiles | 1 | 1 | 1 | 0 | 3 |
| task_activities | 1 | 0 | 0 | 0 | 1 |
| task_attachments | 1 | 1 | 0 | 1 | 3 |
| task_comments | 1 | 1 | 0 | 0 | 2 |
| task_issues | 1 | 1 | 1 | 0 | 3 |
| tasks | 1 | 1 | 1 | 1 | 4 |
| team_access_logs | 1 | 0 | 0 | 0 | 1 |
| team_members | 1 | 1 | 1 | 1 | 4 |
| teams | 1 | 1 | 1 | 1 | 4 |
| work_log_entries | 1 | 1 | 1 | 1 | 4 |
| work_logs | 1 | 1 | 1 | 1 | 4 |
| **합계** | **22** | **16** | **15** | **9** | **62** |

**SELECT는 22테이블 전부에 정확히 1개씩 있다.** 읽기 축이 없는 테이블은 없고, 대신 조건이 테이블마다 다르다.

---

## 정책이 없는 것이 설계인 지점

| 테이블 | 없는 명령 | 근거 |
|--------|-----------|------|
| task_activities | I · U · D | 이력 위조 차단. 기록 경로는 task_activity_log(definer) 하나 |
| mail_logs | I · U · D | 발송 원장. 기록은 service role(메일 Route Handler)만 |
| team_access_logs | I · U · D | 감사 위조·삭제 차단. 기록은 팀 집계 definer 3종만 |
| holidays | I · U · D | 전역 달력. 기록은 크론(service role)과 운영자 |
| notifications | **I** | 알림 위조 차단. 발화는 push_notification(definer)과 service role |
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

## storage.objects 정책 7개

| # | 정책명 | cmd | 조건 |
|---|--------|-----|------|
| 1 | avatars_select | SELECT | bucket_id = 'avatars' — 버킷 전체 공개 |
| 2 | avatars_insert | INSERT | bucket_id = 'avatars' AND (foldername[1] = uid::text OR is_admin()) |
| 3 | avatars_update | UPDATE | 위와 동일(USING·WITH CHECK 양쪽) |
| 4 | avatars_delete | DELETE | 위와 동일 |
| 5 | task_files_select | SELECT | bucket_id = 'task-files' AND foldername[1]이 uuid 형식 AND EXISTS(tasks t WHERE t.id = foldername[1]::uuid) |
| 6 | task_files_insert | INSERT | 위 조건 + is_my_member(t.user_id) |
| 7 | task_files_delete | DELETE | bucket_id = 'task-files' AND (owner = uid OR (uuid 폴더 AND EXISTS(tasks … is_my_member(t.user_id)))) |

- cmd별 SELECT 2 · INSERT 2 · UPDATE 1 · DELETE 2 = **7**. 버킷별로는 avatars 4 · task-files 3이다.
- **task-files에 UPDATE 정책이 없다** — 교체 규약이 삭제 후 재업로드라 DB의 task_attachments UPDATE 부재와 정합한다.
- **task_files_select가 tasks의 RLS를 상속한다**: EXISTS 서브쿼리가 invoker 권한으로 평가되므로 태스크가 안 보이면 첨부 객체도 안 보인다. 경로 첫 세그먼트를 태스크 id로 둔 설계가 이 상속을 가능하게 한다.
- **task-attachments 버킷에는 정책이 0개다** — reference 프로젝트 시절의 잔재 버킷이며 authenticated로는 접근 경로가 없다(객체 2건이 남아 있다). 어느 마이그레이션도 이 버킷을 만들거나 지우지 않는다.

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
| 자기 난이도·예상 공수 올리기 | — | tasks_update(가시성만 본다) | **tasks_column_guard 6컬럼 잠금** |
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

- private 헬퍼 5종·definer 판정 기준 → [09_functions_triggers.md](./09_functions_triggers.md)
- 제약·복합 FK·트리거 가드 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 팀 축·감사 소유 축 → [12_teams.md](./12_teams.md)
- 알림 컬럼 가드 → [13_notifications.md](./13_notifications.md)
- 정책을 만든 마이그레이션 → [10_migrations_seed.md](./10_migrations_seed.md)
- RLS 소유 격리 아키텍처·위협 모델 → [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md) · [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md) · [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
