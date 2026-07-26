-- 0210_rls_policies.sql
-- 22테이블 ENABLE ROW LEVEL SECURITY + RLS 정책 62개 전수
-- (SELECT 22 · INSERT 17 · UPDATE 15 · DELETE 8).
-- (근거: docs/05_database/08_rls_policies.md — "테이블별 정책 전수" 표·정책 수 요약표(정본)
--        docs/05_database/09_functions_triggers.md — private 헬퍼 5종
--        docs/05_database/10_migrations_seed.md — 0210_rls_policies.sql · 적용 후 검수 기준)
--
-- ⚠ 순서 규약
--   · 0200(헬퍼) → 0210. 정책이 헬퍼를 호출하므로 헬퍼가 먼저 있어야 한다.
--   · 0210 → 0300 → 0310을 **단일 배치로 연속 적용**한다. 이 파일이 tasks의 팀 읽기·쓰기 확장을
--     열지만 컬럼 가드(0310)는 아직 없다. 두 파일 사이에 시간 간격을 두면 난이도·제한 시간·담당자·
--     team_id·기간(start_date·due_date)이 아무 제약 없이 열린 창이 생긴다. 중간에 트래픽을 받지 않는다.
--
-- 표기 관용구
--   · (select auth.uid()) · (select private.fn()) 로 감싼다 — initPlan 캐싱으로 스캔 행마다
--     재평가되지 않는다. 집합 반환 헬퍼는 in (select private.fn()) 형태로 쓴다.
--   · UPDATE는 USING과 WITH CHECK를 **모두** 명시한다. WITH CHECK가 없으면 변경 후 행이 정책 밖으로
--     나가는 것을 막지 못한다(예: tasks.user_id를 타인으로 바꾸는 UPDATE).
--   · 정책 대상 롤은 전부 authenticated다.
--
-- ★ 이 파일이 **만들지 않는** 정책 (정책 부재가 곧 설계다 — RLS는 정책 없는 명령을 기본 거부한다)
--   · work_logs · work_log_entries의 팀 확장 정책 (D-04) — 두 테이블 정책식에 헬퍼 호출이 하나도 없다.
--   · profiles · notification_settings · mail_settings · categories의 DELETE
--   · task_activities의 INSERT·UPDATE·DELETE   (definer 트리거만이 유일한 기록 경로)
--   · task_comments의 UPDATE·DELETE            (논의 이력 보존 — 정정은 새 댓글)
--   · task_attachments의 UPDATE                (교체는 삭제 후 재업로드)
--   · task_issues의 DELETE · ai_summaries의 DELETE
--   · ai_usage_logs의 UPDATE·DELETE            (상한 원장 무결성)
--   · mail_logs의 INSERT·UPDATE·DELETE         (전 사용자 합산 상한 원장 — service role 전용)
--   · holidays의 INSERT·UPDATE·DELETE          (전역 달력 — service role 배치 크론 전용)
--   · team_access_logs의 INSERT·UPDATE·DELETE  (감사 위조·누락 차단 — definer 집계 함수 전용)
--   · timesheets의 DELETE                      (정산 근거 자료 보존)
--   · app_settings의 INSERT·DELETE             (행이 사라지면 자율출근제·효율 등급이 판정 불능)

-- ===========================================================================
-- 0. RLS 활성 — 22테이블 전수 (미활성 테이블 0개가 검수 기준이다)
-- ===========================================================================
alter table public.profiles              enable row level security;
alter table public.notification_settings enable row level security;
alter table public.mail_settings         enable row level security;
alter table public.categories            enable row level security;
alter table public.work_logs             enable row level security;
alter table public.work_log_entries      enable row level security;
alter table public.tasks                 enable row level security;
alter table public.task_issues           enable row level security;
alter table public.task_activities       enable row level security;
alter table public.task_comments         enable row level security;
alter table public.task_attachments      enable row level security;
alter table public.ai_summaries          enable row level security;
alter table public.ai_usage_logs         enable row level security;
alter table public.mail_logs             enable row level security;
alter table public.holidays              enable row level security;
alter table public.leaves                enable row level security;
alter table public.teams                 enable row level security;
alter table public.team_members          enable row level security;
alter table public.team_access_logs      enable row level security;
alter table public.timesheets            enable row level security;
alter table public.daily_work_schedules  enable row level security;
alter table public.app_settings          enable row level security;

-- ===========================================================================
-- 1. 개인 설정 — profiles(3) · notification_settings(3) · mail_settings(3)
-- ===========================================================================

-- ── profiles (공유 PK — 대조 컬럼이 user_id가 아니라 id다) ────────────────────
-- INSERT 정책이 없으면 security invoker인 complete_onboarding이 통과하지 못해 초기 확인이 전량 실패한다.
-- select에 is_admin()을 더하는 근거: 미배정 사용자 배정은 admin의 전 사용자 조회를 전제한다.
-- 신규 발급 계정은 팀 미배정이라 shares_team이 어떤 admin에 대해서도 거짓이다.
-- is_admin 컬럼 자체는 profiles_admin_guard(0310)가 따로 잠근다 — 이 정책만으로는 자기 승격이 열린다.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.shares_team(profiles.id))
    or (select private.is_admin())
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
  )
  with check (
    id = (select auth.uid())
    or (select private.is_admin())
  );

-- ── notification_settings (리더 읽기 확장 4종 중 하나 — 효율 분모 exclusions 원천) ──
-- 쓰기는 본인 전용이다: 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다.
drop policy if exists notification_settings_select on public.notification_settings;
create policy notification_settings_select on public.notification_settings
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(notification_settings.user_id))
  );

drop policy if exists notification_settings_insert on public.notification_settings;
create policy notification_settings_insert on public.notification_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists notification_settings_update on public.notification_settings;
create policy notification_settings_update on public.notification_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ── mail_settings (팀 확장이 없다 — 메일 수신 설정은 순수 개인 설정이다) ────────
drop policy if exists mail_settings_select on public.mail_settings;
create policy mail_settings_select on public.mail_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists mail_settings_insert on public.mail_settings;
create policy mail_settings_insert on public.mail_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists mail_settings_update on public.mail_settings;
create policy mail_settings_update on public.mail_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ===========================================================================
-- 2. 카테고리 — categories(3) · 전사 공용
-- ===========================================================================

-- SELECT가 true다: 전사 공용 단일 세트라 소유자 대조 축이 없다.
-- INSERT에 created_by = uid를 함께 걸어 admin이 타인 명의로 분류를 만드는 것을 막는다.
-- DELETE 정책을 두지 않는다 — 정리는 archived_at UPDATE(soft delete)로만 한다.
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories
  for select to authenticated
  using (true);

drop policy if exists categories_insert on public.categories;
create policy categories_insert on public.categories
  for insert to authenticated
  with check (
    (select private.is_admin())
    and created_by = (select auth.uid())
  );

drop policy if exists categories_update on public.categories;
create policy categories_update on public.categories
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ===========================================================================
-- 3. 업무 기록 — work_logs(4) · work_log_entries(4) · **팀 확장 없음(D-04)**
-- ===========================================================================
--
-- ★ 이 여덟 정책에 헬퍼 호출이 **하나도 없다**. RLS로 행을 열면 memo 컬럼이 따라 열리는데
--   RLS는 행 단위라 컬럼 마스킹을 표현할 수 없다. 팀장·admin의 팀원 기록 열람은 반환 타입에
--   memo가 없는 security definer 집계 함수(team_overview · member_summary · member_task_entries)만
--   통한다. 배제를 "정책 부재"로 표현했기 때문에 이후 누군가 memo를 감추려다 실수할 여지가 없다.
--   **admin의 전사 권한도 여기에는 미치지 않는다.**
--
-- user_id는 본인이면서 work_log_id·task_id만 타 계정 자원을 가리키는 INSERT는 RLS로 막히지 않는다 —
-- 그 경로는 복합 FK가 막는다(0050).

-- ── work_logs (슬롯 원장 — 소유자 4정책) ─────────────────────────────────────
drop policy if exists work_logs_select on public.work_logs;
create policy work_logs_select on public.work_logs
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists work_logs_insert on public.work_logs;
create policy work_logs_insert on public.work_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists work_logs_update on public.work_logs;
create policy work_logs_update on public.work_logs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists work_logs_delete on public.work_logs;
create policy work_logs_delete on public.work_logs
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ── work_log_entries (기록 항목 — 소유자 4정책) ──────────────────────────────
drop policy if exists work_log_entries_select on public.work_log_entries;
create policy work_log_entries_select on public.work_log_entries
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists work_log_entries_insert on public.work_log_entries;
create policy work_log_entries_insert on public.work_log_entries
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists work_log_entries_update on public.work_log_entries;
create policy work_log_entries_update on public.work_log_entries
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists work_log_entries_delete on public.work_log_entries;
create policy work_log_entries_delete on public.work_log_entries
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ===========================================================================
-- 4. 태스크·이슈·이력·협업
--    tasks(4) · task_issues(3) · task_activities(1) · task_comments(2) · task_attachments(3)
-- ===========================================================================

-- ── tasks ───────────────────────────────────────────────────────────────────
-- 읽기 확장 축은 is_my_member(user_id)다. team_id 축으로 판정하면 팀원의 개인 태스크(team_id NULL)가
-- 리더에게 안 보여 리더 대시보드가 반쪽이 된다.
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
  );

-- tasks_insert — **리더·admin 할당 단일 분기**(팀원 생성 경로 없음 · 결정0726)
--                + 타인 배정 시 팀 필수(D-18). 네 조건이다.
--  ① created_by = uid              생성자 위조 방지
--  ② is_my_member(user_id)         팀원이 막히는 지점 — 팀원은 자기 자신에 대해서도 거짓이라
--                                  개인 태스크(team_id NULL)조차 만들 수 없다(board.create_forbidden 403)
--  ③ team_id NULL 또는 리딩 팀 또는 admin
--                                  종전 본인 분기(my_team_ids)보다 **좁다** — 리딩 팀 밖 team_id는 통과하지 못한다.
--                                  is_admin() OR가 없으면 팀 미소속 admin이 팀 태스크를 못 만든다.
--  ④ user_id = uid 또는 team_id IS NOT NULL
--                                  타인 배정 개인 태스크를 닫는다(team.assignment_requires_team 422).
--                                  ③이 team_id NULL을 무조건 허용하므로 이 조건이 없으면
--                                  리더가 team_id NULL 태스크를 팀원에게 배정할 수 있다.
-- ※ WITH CHECK에 my_team_ids 호출이 없다(검수 기준 3-b) — 본인 분기가 삭제됐다는 증거다.
-- ※ 담당자가 **그 팀** 소속인지는 tasks_column_guard(0310)가 최종 강제한다(team.not_member 403).
drop policy if exists tasks_insert on public.tasks;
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

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
  )
  with check (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
  );

-- tasks_delete — **is_my_member(tasks.user_id) 단일 조건**(결정0726).
-- 종전의 담당자 본인 전용에서 관할 팀장·관리자로 옮긴다. 만든 사람이 지운다는 대칭이 성립하고,
-- 팀원은 생성도 삭제도 못 한다(board.delete_forbidden 403). 삭제는 되돌릴 수 없고 이력·댓글·
-- 첨부 메타가 CASCADE로 함께 사라지므로 축을 넓히는 것이 아니라 책임 있는 역할로 옮기는 변경이다.
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using ((select private.is_my_member(tasks.user_id)));

-- ── task_issues (세 축: user_id 담당자 · reporter_id 보고자 · is_my_member 관할) ──
-- DELETE 정책이 없다 — 이력 보존. UPDATE 허용 컬럼은 task_issues_guard(0310)가 넷으로 좁힌다.
drop policy if exists task_issues_select on public.task_issues;
create policy task_issues_select on public.task_issues
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or reporter_id = (select auth.uid())
    or (select private.is_my_member(task_issues.user_id))
  );

drop policy if exists task_issues_insert on public.task_issues;
create policy task_issues_insert on public.task_issues
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (
      user_id = (select auth.uid())
      or (select private.is_my_member(task_issues.user_id))
    )
  );

drop policy if exists task_issues_update on public.task_issues;
create policy task_issues_update on public.task_issues
  for update to authenticated
  using (
    reporter_id = (select auth.uid())
    or (select private.is_my_member(task_issues.user_id))
  )
  with check (
    reporter_id = (select auth.uid())
    or (select private.is_my_member(task_issues.user_id))
  );

-- ── task_activities (SELECT 하나뿐 — 쓰기 정책을 전부 두지 않는다) ─────────────
-- 쓰기 정책 부재가 task_activity_log(definer) 트리거를 **유일한 기록 경로**로 만든다.
-- SELECT는 EXISTS로 tasks를 조회해 대상 태스크의 가시성을 그대로 상속한다 — invoker EXISTS라
-- tasks_select가 걸러 0행이면 이력도 보이지 않는다.
drop policy if exists task_activities_select on public.task_activities;
create policy task_activities_select on public.task_activities
  for select to authenticated
  using (
    exists (select 1 from public.tasks t
             where t.id = task_activities.task_id)
  );

-- ── task_comments (2정책 — SELECT · INSERT만) ────────────────────────────────
-- **UPDATE·DELETE 정책을 두지 않는다.** RLS 기본 거부가 이력 보존을 강제한다 —
-- task_issues.content와 같은 원칙이며 정정은 새 댓글이 받는다.
-- 작성 권한을 별도로 좁히지 않는다: 태스크가 보이는 사람은 댓글을 달 수 있다(담당자·관할 팀장·관리자).
-- 가시 태스크의 댓글에 타 태스크 이슈 uuid를 끼워 넣는 경로는 복합 FK가 막는다(0045).
drop policy if exists task_comments_select on public.task_comments;
create policy task_comments_select on public.task_comments
  for select to authenticated
  using (
    exists (select 1 from public.tasks t
             where t.id = task_comments.task_id)
  );

drop policy if exists task_comments_insert on public.task_comments;
create policy task_comments_insert on public.task_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.tasks t
                 where t.id = task_comments.task_id)
  );

-- ── task_attachments (3정책 — SELECT · INSERT · DELETE만) ────────────────────
-- **읽기와 쓰기의 축이 다르다**: 읽기는 태스크 가시성 상속(담당자 팀원도 받는다),
-- 쓰기는 is_my_member(팀장·관리자)다. 같은 테이블에서 두 축이 갈리는 자리는 여기뿐이다.
-- **UPDATE 정책을 두지 않는다** — 교체는 삭제 후 재업로드다. 경로만 바꾸는 UPDATE를 열면
-- 메타와 실물이 어긋난다.
-- DELETE에 업로더 본인 축을 OR로 남기는 이유: 업로더가 리딩 팀에서 빠지거나 관리자 권한을 잃어도
-- 자기가 올린 파일은 회수할 수 있어야 한다.
drop policy if exists task_attachments_select on public.task_attachments;
create policy task_attachments_select on public.task_attachments
  for select to authenticated
  using (
    exists (select 1 from public.tasks t
             where t.id = task_attachments.task_id)
  );

drop policy if exists task_attachments_insert on public.task_attachments;
create policy task_attachments_insert on public.task_attachments
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (select 1 from public.tasks t
                 where t.id = task_attachments.task_id
                   and (select private.is_my_member(t.user_id)))
  );

drop policy if exists task_attachments_delete on public.task_attachments;
create policy task_attachments_delete on public.task_attachments
  for delete to authenticated
  using (
    uploader_id = (select auth.uid())
    or exists (select 1 from public.tasks t
                where t.id = task_attachments.task_id
                  and (select private.is_my_member(t.user_id)))
  );

-- ===========================================================================
-- 5. AI·메일 — ai_summaries(3) · ai_usage_logs(2) · mail_logs(1)
-- ===========================================================================

-- ── ai_summaries (팀 확장이 없다 — 요약 입력이 본인 memo 원문이라 결과물도 본인만 본다) ──
-- 팀장이 팀원 요약을 읽을 수 있으면 memo가 요약을 통해 흘러 D-04가 우회된다. DELETE 정책 없음.
drop policy if exists ai_summaries_select on public.ai_summaries;
create policy ai_summaries_select on public.ai_summaries
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists ai_summaries_insert on public.ai_summaries;
create policy ai_summaries_insert on public.ai_summaries
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists ai_summaries_update on public.ai_summaries;
create policy ai_summaries_update on public.ai_summaries
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ── ai_usage_logs (append-only — UPDATE·DELETE 정책이 없어 상한 원장 무결성이 지켜진다) ──
-- INSERT는 claim_ai_usage RPC(invoker)가 이 정책을 통과해 수행한다.
drop policy if exists ai_usage_logs_select on public.ai_usage_logs;
create policy ai_usage_logs_select on public.ai_usage_logs
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists ai_usage_logs_insert on public.ai_usage_logs;
create policy ai_usage_logs_insert on public.ai_usage_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ── mail_logs (SELECT만) ────────────────────────────────────────────────────
-- 이 테이블이 **전 사용자 합산 상한의 원장**이라 사용자 세션 쓰기를 허용하면 한 사용자가
-- 공유 상한을 고갈시킬 수 있다. 기록은 크론·온디맨드 모두 service role 전용이다.
drop policy if exists mail_logs_select on public.mail_logs;
create policy mail_logs_select on public.mail_logs
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ===========================================================================
-- 6. 달력 — holidays(1) · leaves(4)
-- ===========================================================================

-- ── holidays (전역 lookup — 소유 축이 성립하지 않아 SELECT가 true) ─────────────
-- 쓰기 정책을 두지 않아 기록 주체를 service role 배치 크론으로 한정한다.
drop policy if exists holidays_select on public.holidays;
create policy holidays_select on public.holidays
  for select to authenticated
  using (true);

-- ── leaves (읽기만 확장한다 — 휴가는 효율 분모의 입력값이다) ───────────────────
-- 타인이 쓰면 그 사람의 점수를 조작할 수 있어 쓰기 3정책은 본인 전용이다.
-- DELETE를 본인에게 여는 이유는 휴가 취소가 정상 경로이기 때문이다.
drop policy if exists leaves_select on public.leaves;
create policy leaves_select on public.leaves
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(leaves.user_id))
  );

drop policy if exists leaves_insert on public.leaves;
create policy leaves_insert on public.leaves
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists leaves_update on public.leaves;
create policy leaves_update on public.leaves
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists leaves_delete on public.leaves;
create policy leaves_delete on public.leaves
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ===========================================================================
-- 7. 팀·감사 — teams(4) · team_members(4) · team_access_logs(1)
-- ===========================================================================

-- ── teams ───────────────────────────────────────────────────────────────────
-- SELECT에 is_admin() 축이 필요한 이유: admin은 팀 소속 의무가 없어 my_team_ids()가 빈 집합일 수 있다.
-- 이 축이 없으면 admin이 전사 팀 목록을 못 보고, 팀 생성 직후의 INSERT … RETURNING도 0행이 된다.
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select to authenticated
  using (
    id in (select private.my_team_ids())
    or (select private.is_admin())
  );

drop policy if exists teams_insert on public.teams;
create policy teams_insert on public.teams
  for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists teams_update on public.teams;
create policy teams_update on public.teams
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists teams_delete on public.teams;
create policy teams_delete on public.teams
  for delete to authenticated
  using ((select private.is_admin()));

-- ── team_members (쓰기가 admin 전용이다) ─────────────────────────────────────
-- 팀장이 자기 팀에 사람을 넣고 빼면 팀 경계를 팀장이 스스로 정하게 되어 admin의 조직 편성 권한이
-- 무의미해진다. 제명 시 tasks.team_id 회수는 team_members_cleanup 트리거(0310)가 담당한다.
drop policy if exists team_members_select on public.team_members;
create policy team_members_select on public.team_members
  for select to authenticated
  using (
    team_id in (select private.my_team_ids())
    or (select private.is_admin())
  );

drop policy if exists team_members_insert on public.team_members;
create policy team_members_insert on public.team_members
  for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists team_members_update on public.team_members;
create policy team_members_update on public.team_members
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists team_members_delete on public.team_members;
create policy team_members_delete on public.team_members
  for delete to authenticated
  using ((select private.is_admin()));

-- ── team_access_logs (SELECT 하나뿐 — 쓰기는 definer 집계 함수만) ─────────────
-- SELECT는 열람 **대상**에게 열린다(target_user_id = uid). 열람자가 자기 열람 이력을 보는 축은
-- 두지 않는다 — 감사는 감시받는 쪽의 권리다. admin은 전사 감사를 위해 열려 있다.
-- 세션이 감사 행을 넣을 수 있으면 열람 없이 행을 심거나 정책을 우회한 열람이 기록 없이 지나간다.
drop policy if exists team_access_logs_select on public.team_access_logs;
create policy team_access_logs_select on public.team_access_logs
  for select to authenticated
  using (
    target_user_id = (select auth.uid())
    or (select private.is_admin())
  );

-- ===========================================================================
-- 8. 타임시트·근무 정책 — timesheets(3) · daily_work_schedules(4) · app_settings(2)
-- ===========================================================================

-- ── timesheets (확정 스냅샷) ─────────────────────────────────────────────────
-- UPDATE가 admin에게 열려 있어도 timesheets_supersede_guard(0310)가 superseded_at 외 변경을 거부한다.
-- DELETE 정책은 두지 않는다(정산 근거 자료).
-- created_by가 nullable인데도 INSERT로는 NULL이 들어가지 않는다: WITH CHECK의 created_by = uid가
-- NULL일 때 NULL로 평가되어 TRUE가 아니므로 RLS가 거부한다. NULL을 만드는 유일한 경로는 FK SET NULL이다.
drop policy if exists timesheets_select on public.timesheets;
create policy timesheets_select on public.timesheets
  for select to authenticated
  using (
    (select private.is_admin())
    or target_user_id = (select auth.uid())
  );

drop policy if exists timesheets_insert on public.timesheets;
create policy timesheets_insert on public.timesheets
  for insert to authenticated
  with check (
    (select private.is_admin())
    and created_by = (select auth.uid())
  );

drop policy if exists timesheets_update on public.timesheets;
create policy timesheets_update on public.timesheets
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ── daily_work_schedules (리더 읽기 확장 4종 중 하나 — 효율 분모 window 소스) ──
-- 리더·admin이 읽지 못하면 팀 집계에서 폴백으로 떨어져 같은 하루의 기록률이 갈린다.
-- 쓰기는 본인 전용이다 — 타인이 쓰면 그 사람의 분모를 조작할 수 있다.
drop policy if exists daily_work_schedules_select on public.daily_work_schedules;
create policy daily_work_schedules_select on public.daily_work_schedules
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(daily_work_schedules.user_id))
  );

drop policy if exists daily_work_schedules_insert on public.daily_work_schedules;
create policy daily_work_schedules_insert on public.daily_work_schedules
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists daily_work_schedules_update on public.daily_work_schedules;
create policy daily_work_schedules_update on public.daily_work_schedules
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists daily_work_schedules_delete on public.daily_work_schedules;
create policy daily_work_schedules_delete on public.daily_work_schedules
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ── app_settings (SELECT true · UPDATE admin — INSERT·DELETE 정책 없음) ──────
-- 행은 시드(0900)가 만들고 이후 UPDATE만 한다. **행이 사라지면 출근 창·기준 근무·등급 컷오프·
-- 슬롯 상한의 기준이 없어져 자율출근제와 효율 등급이 통째로 판정 불능**이 되므로 삭제 가능성 자체를 없앤다.
-- SELECT가 true인 이유는 모든 사용자가 자기 화면의 기본값과 자기 등급 컷오프를 알아야 하기 때문이다.
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (true);

drop policy if exists app_settings_update on public.app_settings;
create policy app_settings_update on public.app_settings
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ===========================================================================
-- 정책 수 대조 (08_rls_policies.md 정책 수 요약표)
--   SELECT 22 · INSERT 17 · UPDATE 15 · DELETE 8 = **62**
--   profiles 3 · notification_settings 3 · mail_settings 3 · categories 3 ·
--   work_logs 4 · work_log_entries 4 · tasks 4 · task_issues 3 · task_activities 1 ·
--   task_comments 2 · task_attachments 3 · ai_summaries 3 · ai_usage_logs 2 ·
--   mail_logs 1 · holidays 1 · leaves 4 · teams 4 · team_members 4 ·
--   team_access_logs 1 · timesheets 3 · daily_work_schedules 4 · app_settings 2
-- ===========================================================================
