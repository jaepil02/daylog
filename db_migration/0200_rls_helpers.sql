-- 0200_rls_helpers.sql
-- private 스키마 생성 + 역할·멤버십 헬퍼 5종(security definer) + grant/revoke 계약.
-- (근거: docs/05_database/09_functions_triggers.md — "private 역할·멤버십 헬퍼 5종" 표·정의·grant/revoke 계약
--        docs/05_database/08_rls_policies.md — 설계 원칙(역할·멤버십 헬퍼 5종 · admin 하이브리드 판정)
--        docs/05_database/10_migrations_seed.md — 0200_rls_helpers.sql)
--
-- ⚠ 순서 규약: 0200 → 0210. 정책이 이 헬퍼를 호출하므로 헬퍼가 없으면 정책 생성 자체가 실패한다.
--   순서를 지키지 않으면 "정책이 만들어지지 않은 채 마이그레이션이 성공"하는 상태가 생기고,
--   RLS는 활성인데 정책이 없어 전 접근이 막힌다.
--
-- 왜 definer인가: RLS 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀한다.
--   역할·멤버십 판정을 전부 private definer 헬퍼로 빼서 재귀를 끊는다.
-- 왜 안전한가: 반환이 팀 id 집합 또는 boolean뿐이라 행 내용이 새지 않는다.
--   **헬퍼가 레코드를 반환하도록 확장하면 이 논증이 깨지므로 금지한다.**
-- 5종 전부 language sql · stable · security definer · set search_path = '' 로 선언한다.

-- ---------------------------------------------------------------------------
-- 0. private 스키마 + 스키마 권한
--    anon은 스키마 usage를 받지 않는다 — 미인증 세션에서 헬퍼가 호출될 경로 자체를 없앤다.
-- ---------------------------------------------------------------------------

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. private.led_team_ids() — 내가 LEADER인 팀의 id 집합
--    쓰임: tasks_insert 단일 분기의 팀 스코프 · team_overview 초입 검증 · is_my_member 내부
--
--    admin 분기를 넣지 않는다: admin은 어느 팀에도 속하지 않을 수 있어 "내가 LEADER인 팀"이라는
--    정의가 성립하지 않는다. 이 헬퍼는 소속 기반 그대로 두고, admin 권한은 is_admin()·is_my_member()
--    축으로만 흐른다. 팀 id 집합이 필요하면서 admin 전역도 필요한 곳은 is_admin()을 OR로 별도 명시한다
--    (tasks_insert의 team_id 조건이 그 예다).
-- ---------------------------------------------------------------------------
create or replace function private.led_team_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tm.team_id
    from public.team_members tm
   where tm.user_id = (select auth.uid())
     and tm.role = 'LEADER';
$$;

revoke all on function private.led_team_ids() from public, anon;
grant execute on function private.led_team_ids() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. private.my_team_ids() — 내가 소속된 팀의 id 집합(역할 무관)
--    쓰임: teams_select · team_members_select 두 정책의 가시성 축뿐이다.
--    결정0726으로 tasks_insert 본인 분기가 사라지면서 태스크 축에서는 더 이상 호출되지 않는다.
-- ---------------------------------------------------------------------------
create or replace function private.my_team_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tm.team_id
    from public.team_members tm
   where tm.user_id = (select auth.uid());
$$;

revoke all on function private.my_team_ids() from public, anon;
grant execute on function private.my_team_ids() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. private.is_admin() — profiles.is_admin = true 여부
--    쓰임: 전역 admin 판정(팀·카테고리·정책·타임시트 관리)
--
--    판정 정본은 profiles.is_admin 단일 컬럼이다(D-02 하이브리드 RBAC).
--    team_members.role에는 ADMIN 값이 없으므로 역할 enum을 보지 않는다.
-- ---------------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.is_admin);
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. private.is_my_member(p_user_id) — admin이면 전역 true, 아니면 대상이 내 리딩 팀 소속인지
--    쓰임: 리더 읽기 확장 4종 전부(tasks · leaves · notification_settings · daily_work_schedules) ·
--          task_issues 정책 · task_attachments 쓰기 · tasks insert/delete · 팀 집계·효율 함수의 리더 검증
--
--    **admin 분기가 D-02의 구현 지점이다.** 리더 읽기 확장 4종이 전부 이 헬퍼 하나를 호출하므로
--    admin의 전사 열람이 헬퍼 한 곳에서 구현된다 — 정책마다 is_admin() 분기를 덧대면 네 정책 중
--    한 곳을 빠뜨리는 순간 admin의 열람 범위가 테이블별로 갈린다.
--
--    팀원은 led_team_ids()가 빈 집합이고 admin도 아니므로 **자기 자신에 대해서도 거짓**이다.
--    이것이 tasks_insert·tasks_delete에서 팀원이 막히는 지점이다(결정0726).
-- ---------------------------------------------------------------------------
create or replace function private.is_my_member(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.is_admin())
    or exists (
      select 1
        from public.team_members tm
       where tm.user_id = p_user_id
         and tm.team_id in (select private.led_team_ids()));
$$;

revoke all on function private.is_my_member(uuid) from public, anon;
grant execute on function private.is_my_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. private.shares_team(p_user_id) — 대상과 내가 같은 팀을 공유하는지(역할 무관)
--    쓰임: profiles_select의 팀 축
-- ---------------------------------------------------------------------------
create or replace function private.shares_team(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.team_members tm
     where tm.user_id = p_user_id
       and tm.team_id in (select private.my_team_ids()));
$$;

revoke all on function private.shares_team(uuid) from public, anon;
grant execute on function private.shares_team(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- fail-closed 확인: auth.uid()가 NULL이면 led_team_ids·my_team_ids는 빈 집합,
-- is_admin·is_my_member·shares_team은 false를 반환해 모든 행이 비가시 처리된다.
-- ---------------------------------------------------------------------------
