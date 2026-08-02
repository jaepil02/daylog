-- 0750_document_rls.sql
-- 산출물 버전관리 ② — 작성 권한 헬퍼 + documents·versions·access_logs 정책 (2026-08-02, D-31).
--
-- 권한 매트릭스(D-31):
--   문서 등록·버전 업로드 = 프로젝트 멤버 중 VIEWER 제외(PM·PL·MEMBER)
--   문서 속성 수정·폐기   = PM·admin
--   승인·반려             = PM·PL·admin (RPC 내부 검사 — 0760)
--   열람                  = 프로젝트 가시성 축 그대로(참여자·admin·팀장 열람)
--
-- document_versions에 쓰기 정책이 **없는** 것은 누락이 아니라 설계다(0740 설계 ⑤) —
-- 버전 채번·상태 전이는 definer RPC(0760)만 수행한다. access_logs도 같다.

-- ── 1. 헬퍼 — 작성 권한(VIEWER 제외 참여) ─────────────────────────────────
create or replace function private.can_author_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_admin())
      or exists (
           select 1
             from public.project_members pm
            where pm.project_id = p_project_id
              and pm.user_id = (select auth.uid())
              and pm.role in ('PM', 'PL', 'MEMBER')
              and pm.left_at is null);
$$;

revoke all on function private.can_author_project(uuid) from public, anon;
grant execute on function private.can_author_project(uuid) to authenticated;

-- ── 2. documents 정책 ──────────────────────────────────────────────────────

-- 열람 = 프로젝트 가시성 축(projects_select와 동일 3분기).
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (
    project_id in (select private.my_project_ids())
    or (select private.is_admin())
    or project_id in (select private.led_member_project_ids())
  );

-- 등록 = VIEWER 제외 참여자. doc_no 형식·순번은 register_document RPC(0760)가 담당하지만
-- 직접 INSERT도 형식 CHECK를 통과하면 유효하다(admin 부트스트랩·복구 경로).
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    (select private.can_author_project(documents.project_id))
    and (owner_id = (select auth.uid()) or (select private.is_admin()))
  );

-- 속성 수정·폐기(archived_at) = PM·admin. 정본 포인터·번호는 documents_column_guard(0740)가 지킨다.
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents
  for update to authenticated
  using ((select private.can_write_project(documents.project_id)))
  with check ((select private.can_write_project(documents.project_id)));

-- 하드 삭제 = admin 전용 예외 경로(projects_delete 선례). 통상 경로는 archived_at.
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete to authenticated
  using ((select private.is_admin()));

-- ── 3. document_versions 정책 — SELECT만 ───────────────────────────────────
-- 문서가 보이면 그 버전도 보인다 — documents의 RLS가 하위 질의에 그대로 적용된다
-- (task_links_select 선례). 쓰기 정책은 의도적으로 없다(전부 RPC).
drop policy if exists document_versions_select on public.document_versions;
create policy document_versions_select on public.document_versions
  for select to authenticated
  using (
    exists (select 1 from public.documents d where d.id = document_versions.document_id)
  );

-- ── 4. document_access_logs 정책 — SELECT만 ────────────────────────────────
-- 감사 열람 = admin + 그 프로젝트 PM(자기 프로젝트 산출물의 반출 추적). INSERT는 definer만.
drop policy if exists document_access_logs_select on public.document_access_logs;
create policy document_access_logs_select on public.document_access_logs
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
         select 1
           from public.document_versions v
           join public.documents d on d.id = v.document_id
          where v.id = document_access_logs.version_id
            and (select private.is_project_manager(d.project_id))
       )
  );
