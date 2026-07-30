-- 0680_task_links.sql
-- 간트 선후행 의존관계(링크) — 칸반보드 간트 탭을 DHTMLX Gantt로 교체하면서 신설(2026-07-31).
--
-- 왜 새 테이블인가: tasks.parent_id는 **포함 관계(WBS)**지 순서 관계가 아니다. 간트가 그리는
-- 화살표는 "A가 끝나야 B가 시작"이라는 **시간 선후 제약**이라 축이 다르고, 한 태스크가
-- 여러 선행/후행을 가질 수 있어 컬럼으로는 표현되지 않는다.
--
-- 설계 결정 4가지:
--  ① link_type — dhtmlx의 4종(FS/SS/FF/SF)을 그대로 enum으로 받는다. dhtmlx 유선 값은
--     "0".."3" 문자열이지만 DB에는 의미가 드러나는 이름으로 저장하고 매핑은 앱 계층이 한다.
--  ② lag(지연) 컬럼을 두지 않는다 — 자동 스케줄링을 켜지 않으므로 lag가 화면·계산 어디에도
--     쓰이지 않는다. 죽은 컬럼을 남기지 않고, 필요해지면 그때 추가한다.
--  ③ 쓰기 권한 축 = **start_date·due_at와 동일**(리더·admin). 링크는 일정 제약이므로
--     tasks_column_guard ③이 기간을 리더 전용으로 잠근 것과 같은 축에 있어야 한다.
--     팀원에게만 링크 생성을 열어 두면 기간은 못 바꾸면서 제약만 거는 모순이 생긴다.
--  ④ 순환 방지는 트리거가 최종 강제한다(tasks_hierarchy_guard 선례). 클라이언트 선검증은
--     UX용 1차 방어일 뿐이다.
--
-- 재적용 안전: 타입·테이블·정책·트리거 전부 존재 검사 또는 drop if exists 선행.

-- ── 1. enum ────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type t
                   join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'task_link_type') then
    create type public.task_link_type as enum ('FS', 'SS', 'FF', 'SF');
  end if;
end $$;

comment on type public.task_link_type is
  '선후행 링크 종류 — FS(종료-시작)·SS(시작-시작)·FF(종료-종료)·SF(시작-종료). dhtmlx 유선값 0~3에 대응';

-- ── 2. 테이블 ──────────────────────────────────────────────────────────────
create table if not exists public.task_links (
  id         uuid primary key default gen_random_uuid(),
  -- 선행(source)이 끝나야/시작해야 후행(target)이 시작/끝난다. 화살표 방향 = source → target.
  source_id  uuid not null references public.tasks(id) on delete cascade,
  target_id  uuid not null references public.tasks(id) on delete cascade,
  link_type  public.task_link_type not null default 'FS',
  -- 태스크와 같은 축(tasks_created_by_fk) — auth.users를 참조하고 계정 삭제 시 NULL로 남긴다.
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint task_links_no_self check (source_id <> target_id),
  -- 같은 쌍에 종류만 다른 링크를 두 개 두지 않는다 — 화면상 화살표가 겹쳐 구분되지 않는다.
  constraint task_links_pair_uniq unique (source_id, target_id)
);

comment on table public.task_links is
  '간트 선후행 의존관계 — tasks.parent_id(포함 관계)와 다른 축이다. 쓰기는 리더·admin 전용(기간 컬럼과 같은 축)';

create index if not exists task_links_source_idx on public.task_links (source_id);
create index if not exists task_links_target_idx on public.task_links (target_id);

-- ── 3. 가드 트리거 — 같은 팀 · 순환 금지 ───────────────────────────────────
--
-- SECURITY DEFINER인 이유: 순환 탐색이 RLS로 가려진 행을 못 보면 **가드가 헐거워진다**
-- (보이지 않는 링크를 지나는 순환을 통과시킨다). 가드는 항상 전 행을 보고 판정해야 한다.
-- 반대 방향(권한 확대)의 위험은 없다 — 이 함수는 판정만 하고 아무것도 쓰지 않는다.
create or replace function public.task_links_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_src_team uuid;
  v_tgt_team uuid;
  v_cycle    boolean;
begin
  select t.team_id into v_src_team from public.tasks t where t.id = new.source_id;
  select t.team_id into v_tgt_team from public.tasks t where t.id = new.target_id;

  -- FK가 존재를 보장하지만 SECURITY DEFINER라 방어적으로 둔다(FK 검사보다 트리거가 먼저 돈다).
  if v_src_team is null or v_tgt_team is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- 팀 경계를 넘는 링크를 막는 이유: tasks_select가 팀 축이라 한쪽만 보이는 링크가 생기고,
  -- 그러면 간트에 "출발점 없는 화살표"가 남는다.
  if v_src_team <> v_tgt_team then
    raise exception 'board.link_cross_team' using errcode = 'P0001';
  end if;

  -- 순환 판정: 후행(target)에서 출발해 링크를 따라가다 선행(source)에 닿으면 순환이다.
  -- lvl 상한 64는 폭주 방지용 — 실제 사슬이 이보다 길면 순환이 아니어도 거절되지만,
  -- tasks 규모(팀 단위 수백 건)에서 64단 사슬은 데이터 오류로 보는 편이 안전하다.
  with recursive walk as (
    select l.target_id as id, 1 as lvl
      from public.task_links l
     where l.source_id = new.target_id
    union all
    select l.target_id, w.lvl + 1
      from public.task_links l
      join walk w on l.source_id = w.id
     where w.lvl < 64
  )
  select exists (select 1 from walk where id = new.source_id) into v_cycle;

  if v_cycle then
    raise exception 'board.link_cycle' using errcode = 'P0001';
  end if;

  return new;
end
$$;

revoke all on function public.task_links_guard() from public, anon, authenticated;

drop trigger if exists task_links_guard_trg on public.task_links;
create trigger task_links_guard_trg
  before insert or update of source_id, target_id on public.task_links
  for each row execute function public.task_links_guard();

-- ── 4. RLS ─────────────────────────────────────────────────────────────────
alter table public.task_links enable row level security;

-- 읽기: 양쪽 태스크가 **모두** 보일 때만. tasks의 RLS가 하위 질의에 그대로 적용되므로
-- 여기서 팀 조건을 다시 쓰지 않는다(task_comments_select 선례).
drop policy if exists task_links_select on public.task_links;
create policy task_links_select on public.task_links
  for select to authenticated
  using (
    exists (select 1 from public.tasks t where t.id = task_links.source_id)
    and exists (select 1 from public.tasks t where t.id = task_links.target_id)
  );

-- 쓰기: 양쪽 태스크가 **내가 리딩하는 팀** 소속이거나 admin. 기간 컬럼과 같은 축이다(설계 ③).
drop policy if exists task_links_insert on public.task_links;
create policy task_links_insert on public.task_links
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.target_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
  );

drop policy if exists task_links_update on public.task_links;
create policy task_links_update on public.task_links
  for update to authenticated
  using (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.target_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
  );

drop policy if exists task_links_delete on public.task_links;
create policy task_links_delete on public.task_links
  for delete to authenticated
  using (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids()) or (select private.is_admin()))
    )
  );

-- ── 5. realtime publication 등재 ───────────────────────────────────────────
-- 3뷰가 공유하는 team-tasks 채널이 tasks와 함께 이 테이블도 듣는다(1000_… §3과 같은 조건부 블록).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'task_links') then
    alter publication supabase_realtime add table public.task_links;
  end if;
end $$;
