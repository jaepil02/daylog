-- 0731_user_allocation_totals.sql
-- 인당 활성 투입률 합계 집계 — 과투입(>100%) 경고 표시용 (2026-08-02, D-30 보완).
--
-- 왜 definer RPC인가: project_members_alloc_chk가 프로젝트 **내** 투입률만 0~100으로
-- 강제하므로 과투입은 **교차 프로젝트 합계**로만 드러난다. 그런데 비admin PM은 RLS상
-- 타 프로젝트의 project_members 행이 보이지 않아 클라이언트 합산이 부분값이 된다 —
-- 부분값 경고는 "없다"와 구별되지 않아 오히려 오판을 만든다.
-- definer로 전 행을 보되 **집계 수치(user_id, 합계)만** 반환한다 — 어떤 프로젝트에
-- 얼마로 투입됐는지는 새지 않는다(0200 헬퍼의 "행 내용을 반환하지 않는다" 논증과 동일).
--
-- 차단은 하지 않는다(D-30): 일시적 과배정 후 조정이 실무 흐름이라 DB가 막지 않고
-- 표시 계층이 경고한다. 가동률 관리 뷰는 Phase 3 몫이다.

create or replace function public.user_allocation_totals(p_user_ids uuid[])
returns table (user_id uuid, total_pct integer)
language sql
stable
security definer
set search_path = ''
as $$
  select pm.user_id, sum(pm.allocation_pct)::integer as total_pct
    from public.project_members pm
    join public.projects p on p.id = pm.project_id
   where pm.user_id = any (p_user_ids)
     and pm.left_at is null
     -- 종료·보관 프로젝트의 투입은 실부하가 아니다 — 합계에서 뺀다
     and p.status <> 'CLOSED'
     and p.archived_at is null
   group by pm.user_id;
$$;

revoke all on function public.user_allocation_totals(uuid[]) from public, anon;
grant execute on function public.user_allocation_totals(uuid[]) to authenticated;

comment on function public.user_allocation_totals(uuid[]) is
  '인당 활성 투입률 합계(교차 프로젝트) — 과투입 경고 표시용. definer지만 집계 수치만 반환한다. CLOSED·보관 프로젝트 투입은 제외';
