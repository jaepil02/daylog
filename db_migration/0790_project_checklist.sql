-- 0790_project_checklist.sql
-- Phase 3-W2 ① — 산출물 체크리스트(항목 기반) (2026-08-02, D-30 로드맵 Phase 3 항목).
--
-- 설계(2026-08-02 사용자 확정 — 항목 기반):
--  · 프로젝트별로 "내야 할 산출물" 항목을 이름 단위로 등록한다(예: "화면설계서" —
--    분류(doc_type)보다 세밀한 실무 추적 단위다).
--  · **문서 연결이 곧 체크다** — 수동 체크 컬럼을 두지 않는다. 완료 판정은 저장하지 않고
--    조회 시 파생한다: document_id가 연결되고, 그 문서가 승인 불필요면 정본 존재 ·
--    승인 필요면 정본 상태 APPROVED일 때 완료다. 판정을 저장하면 문서 상태 전이
--    (승인·반려·폐기)마다 동기화 트리거가 필요해진다.
--  · 항목 관리는 PM·PL·admin(마일스톤과 같은 계획 축 등급 — led_project_ids).
--  · document_id는 SET NULL — 문서가 하드 삭제돼도 "내야 할 항목"은 남는다(미완으로 복귀).
create table if not exists public.project_checklist_items (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  name        text not null,
  -- 참고 분류(선택) — 문서번호 채번 축과 같은 enum을 재사용한다. 필터·정렬 보조용이며
  -- 완료 판정에는 쓰지 않는다(판정은 연결 문서가 전담한다).
  doc_type    public.document_type,
  required    boolean not null default true,
  document_id uuid references public.documents(id) on delete set null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint project_checklist_items_name_len_chk check (char_length(name) between 1 and 100)
);

comment on table public.project_checklist_items is
  '산출물 체크리스트(항목 기반) — 프로젝트가 내야 할 산출물 목록. 문서 연결(document_id)이 곧 체크이며 완료 판정은 조회 시 파생한다(승인 필요 문서는 APPROVED여야 완료). 관리는 PM·PL·admin';

create index if not exists project_checklist_items_project_idx
  on public.project_checklist_items (project_id);

drop trigger if exists project_checklist_items_set_updated_at on public.project_checklist_items;
create trigger project_checklist_items_set_updated_at
  before update on public.project_checklist_items
  for each row execute function public.set_updated_at();

-- ── RLS — 마일스톤과 동일 축 ───────────────────────────────────────────────
alter table public.project_checklist_items enable row level security;

drop policy if exists project_checklist_items_select on public.project_checklist_items;
create policy project_checklist_items_select on public.project_checklist_items
  for select to authenticated
  using (
    project_id in (select private.my_project_ids())
    or (select private.is_admin())
    or project_id in (select private.led_member_project_ids())
  );

drop policy if exists project_checklist_items_insert on public.project_checklist_items;
create policy project_checklist_items_insert on public.project_checklist_items
  for insert to authenticated
  with check (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

drop policy if exists project_checklist_items_update on public.project_checklist_items;
create policy project_checklist_items_update on public.project_checklist_items
  for update to authenticated
  using (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  )
  with check (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

drop policy if exists project_checklist_items_delete on public.project_checklist_items;
create policy project_checklist_items_delete on public.project_checklist_items
  for delete to authenticated
  using (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

-- ── 가드 — 연결 문서의 프로젝트 일치 강제 ──────────────────────────────────
-- 교차 프로젝트 문서를 연결하면 대조표가 오염된다(tasks_milestone_guard와 같은 논증).
-- definer인 이유도 같다 — RLS로 가려진 문서를 못 보면 존재·소속 오판이 난다.
-- 에러 코드 신설: project.checklist_mismatch — milestone_mismatch는 마일스톤 전용
-- 의미라 재사용하지 않는다(문안이 갈려야 사용자가 원인을 특정한다).
create or replace function public.checklist_document_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc_project uuid;
begin
  if new.document_id is null then
    return new;
  end if;
  select d.project_id into v_doc_project
    from public.documents d where d.id = new.document_id;
  if v_doc_project is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if new.project_id is distinct from v_doc_project then
    raise exception 'project.checklist_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function public.checklist_document_guard() from public, anon, authenticated;

drop trigger if exists checklist_document_guard on public.project_checklist_items;
create trigger checklist_document_guard
  before insert or update of document_id, project_id on public.project_checklist_items
  for each row execute function public.checklist_document_guard();
