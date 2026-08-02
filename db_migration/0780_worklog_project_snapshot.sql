-- 0780_worklog_project_snapshot.sql
-- Phase 3 ① — 공수의 프로젝트 귀속 스냅샷 + 가동률 집계 (2026-08-02, D-30 §D6).
--
-- 설계(D6 하이브리드):
--  · work_log_entries.project_id는 **기록 시점 스냅샷**이다 — 나중에 태스크의 프로젝트를
--    옮겨도 과거 집계는 불변이다(원가 이력의 안정성).
--  · task_id가 있는 항목은 **서버가 태스크의 project_id를 읽어 강제 상속**한다(클라이언트
--    값 무시 — 신뢰하지 않는다). task_id가 없는 항목만 클라이언트 지정을 받는다.
--  · 직접 지정은 **본인의 활성 투입 프로젝트만** 허용한다(my_project_ids) — 임의 uuid로
--    타 프로젝트에 공수를 사칭 귀속시키는 집계 오염을 막는다. 위반은 project.not_member
--    재사용(전용 코드를 새로 만들지 않는다 — assign의 team.not_admin 재사용 선례).
--  · 미지정(NULL) = 사내·간접 업무다(tasks.project_id NULL과 같은 의미 축).
--
-- ON DELETE SET NULL인 이유: 공수 행은 과거 사실 기록(사용자 소유)이라 프로젝트 하드
-- 삭제(admin 예외 경로)가 시간 기록 자체를 지우면 안 된다 — 귀속만 간접업무로 낙하한다.
-- tasks.project_id가 RESTRICT인 것과 다른 이유: 태스크는 현재 진행형 실행 계획이고
-- 공수는 이미 일어난 일이다.
--
-- 백필: 도입 시점(2026-08-02)의 기존 항목 중 task_id가 걸린 행에 한해 **현재 태스크의
-- project_id를 1회 소급**한다. "기록 시점 스냅샷" 원칙의 예외지만, 프로젝트 축 자체가
-- 이날 도입돼 기록·태스크 모두 같은 날의 상태라 왜곡이 없고, 이후로는 스냅샷 원칙만 적용된다.

-- ── 1. 컬럼 + 인덱스 + 백필 ────────────────────────────────────────────────
alter table public.work_log_entries
  add column if not exists project_id uuid references public.projects(id) on delete set null;

comment on column public.work_log_entries.project_id is
  '공수의 프로젝트 귀속(D6 · 기록 시점 스냅샷). task_id가 있으면 upsert_work_log가 태스크에서 강제 상속하고, 없으면 본인 활성 투입 프로젝트만 직접 지정할 수 있다. NULL = 사내·간접 업무';

-- 집계 축 전용이라 부분 인덱스로 충분하다(NULL 행이 다수).
create index if not exists work_log_entries_project_idx
  on public.work_log_entries (project_id)
  where project_id is not null;

-- 1회성 백필(위 주석 참조). 재실행해도 이미 채워진 행은 조건에서 빠져 멱등이다.
update public.work_log_entries e
   set project_id = t.project_id
  from public.tasks t
 where e.task_id = t.id
   and e.project_id is null
   and t.project_id is not null;

-- ── 2. upsert_work_log 재정의 — 항목 jsonb에 project_id 키 추가 ─────────────
-- 0500 정의에서 ③-2(직접 지정 검증)와 ⑥의 project_id 산출이 더해진 것 외에 동일하다.
create or replace function public.upsert_work_log(
  p_logged_at timestamptz,
  p_skipped   boolean,
  p_entries   jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid        uuid := (select auth.uid());
  v_entries  jsonb := coalesce(p_entries, '[]'::jsonb);
  v_skipped  boolean := coalesce(p_skipped, false);
  v_log_id   uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if jsonb_typeof(v_entries) <> 'array' then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ② 30분 격자 판정(0500과 동일 — date_bin 절대 시각 연산).
  if p_logged_at is null
     or p_logged_at <> date_bin('30 minutes', p_logged_at, timestamptz '2000-01-01 00:00:00+00') then
    raise exception 'log.invalid_slot' using errcode = 'P0001';
  end if;

  if v_skipped and jsonb_array_length(v_entries) > 0 then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ③ 보관 카테고리 차단(0500과 동일).
  if exists (
    select 1
      from jsonb_array_elements(v_entries) as t(e)
     where not exists (
       select 1
         from public.categories c
        where c.id = nullif(t.e ->> 'category_id', '')::uuid
          and c.archived_at is null
     )
  ) then
    raise exception 'log.category_archived' using errcode = 'P0001';
  end if;

  -- ③-2 직접 지정 project_id 검증(신설 · task_id 없는 항목만 대상) — 본인의 활성 투입
  --     프로젝트가 아니면 거부한다. task_id가 있는 항목의 클라이언트 project_id는 어차피
  --     ⑥에서 무시되므로 검사하지 않는다.
  if exists (
    select 1
      from jsonb_array_elements(v_entries) as t(e)
     where nullif(t.e ->> 'task_id', '') is null
       and nullif(t.e ->> 'project_id', '') is not null
       and nullif(t.e ->> 'project_id', '')::uuid not in (select private.my_project_ids())
  ) then
    raise exception 'project.not_member' using errcode = 'P0001';
  end if;

  -- ④ 슬롯 upsert(0500과 동일).
  insert into public.work_logs (user_id, logged_at, skipped)
    values (uid, p_logged_at, v_skipped)
  on conflict (user_id, logged_at) do update
    set skipped = excluded.skipped
  returning id into v_log_id;

  -- ⑤ 기존 항목 전량 삭제(0500과 동일 — 교체 후 개수만 가드가 보게 한다).
  delete from public.work_log_entries e
   where e.work_log_id = v_log_id
     and e.user_id     = uid;

  -- ⑥ 신규 항목 INSERT. project_id는 두 갈래다 —
  --    task_id 있음: 태스크의 project_id를 서버가 읽어 강제 상속(스냅샷).
  --    task_id 없음: 검증(③-2)을 통과한 클라이언트 값. 미지정이면 NULL(간접 업무).
  --    타인 태스크 연결은 복합 FK(work_log_entries_task_fk)가 여전히 최종 강제한다.
  insert into public.work_log_entries (work_log_id, user_id, category_id, task_id, memo, sort_order, project_id)
  select v_log_id,
         uid,
         (t.e ->> 'category_id')::uuid,
         nullif(t.e ->> 'task_id', '')::uuid,
         nullif(t.e ->> 'memo', ''),
         coalesce(nullif(t.e ->> 'sort_order', '')::smallint, (t.ord - 1)::smallint),
         case
           when nullif(t.e ->> 'task_id', '') is not null
             then (select tk.project_id from public.tasks tk
                    where tk.id = nullif(t.e ->> 'task_id', '')::uuid)
           else nullif(t.e ->> 'project_id', '')::uuid
         end
    from jsonb_array_elements(v_entries) with ordinality as t(e, ord);

  return v_log_id;
end;
$$;

comment on function public.upsert_work_log(timestamptz, boolean, jsonb) is
  '슬롯 + 항목 원자 교체 — work_logs upsert 후 work_log_entries 전량 교체(삭제 선행). 30분 격자·보관 카테고리·직접 지정 프로젝트(본인 활성 투입)를 함수가 먼저 검증하고, task_id가 있는 항목의 project_id는 태스크에서 강제 상속한다(D6 스냅샷). security invoker · 반환은 슬롯 id';

-- ── 3. project_workload — 프로젝트 공수 집계(가동률 축) ────────────────────
-- definer인 이유: work_log_entries는 소유자 본인 RLS뿐이라 invoker로는 타인 공수가
-- 0행으로 보인다(member_task_entries와 같은 논증). 반환은 **수치만**(user_id · 투입 분)
-- 이며 memo·기록 내용이 새지 않으므로 열람 등급은 프로젝트 가시 3축 그대로 둔다
-- (user_allocation_totals의 "집계 수치만 반환" 논증). 감사 원장은 두지 않는다 —
-- 팀 축 감사(team_access_logs)는 memo 없는 집계에도 붙지만 그쪽은 인사 축이고,
-- 프로젝트 공수는 참여자 전원이 공유하는 실행 지표다(판단 근거 docs 등재).
--
-- 투입 분 정의(전역 불변식): 항목이 놓인 슬롯당 30분. 같은 슬롯에 같은 프로젝트의
-- 항목이 여러 개여도 30분 1회만 센다 — distinct (user_id, logged_at).
create or replace function public.project_workload(p_project_id uuid)
returns table (user_id uuid, minutes integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 가시성 검사 — 프로젝트가 보이지 않으면 존재를 감춘다(404 규약).
  if not (
       p_project_id in (select private.my_project_ids())
       or (select private.is_admin())
       or p_project_id in (select private.led_member_project_ids())
     ) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  return query
  select s.user_id, (count(*) * 30)::integer as minutes
    from (
      select distinct e.user_id, w.logged_at
        from public.work_log_entries e
        join public.work_logs w on w.id = e.work_log_id
       where e.project_id = p_project_id
    ) s
   group by s.user_id;
end;
$$;

comment on function public.project_workload(uuid) is
  '프로젝트 공수 집계(D6 · 가동률 축) — 인원별 투입 분(항목이 놓인 슬롯당 30 · 슬롯 중복 미계상). security definer이며 반환은 수치 2컬럼뿐이라 memo가 새지 않는다. 열람은 프로젝트 가시 3축';

revoke all on function public.project_workload(uuid) from public, anon;
grant execute on function public.project_workload(uuid) to authenticated;
