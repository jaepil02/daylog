-- 0760_rpc_documents.sql
-- 산출물 버전관리 ③ — RPC 5종: 문서 채번 · 버전 추가 · 검토 요청 · 승인/반려 · 접근 감사
-- (2026-08-02, D-31).
--
-- 경로 설계:
--   register_document        invoker — 최종 강제는 documents_insert 정책. RPC는 번호 원자 채번만 보탠다
--   add_document_version     definer — versions에 INSERT 정책이 없어 이 함수가 유일한 쓰기 경로.
--                            권한 검사(can_author)를 함수 첫머리에서 직접 한다
--   request_document_review  definer — 상태 전이 규칙(DRAFT→IN_REVIEW·업로더 본인)을 강제
--   review_document_version  definer — 승인/반려 + 정본 포인터 갱신 + 구본 OBSOLETE를 한 트랜잭션으로
--   log_document_access      definer — access_logs의 유일한 기록 경로(team_access_logs 선례)
--
-- 정본 갱신 규약: documents.current_version_id는 GUC(app.doc_version_sync='1') 신호를 세운
-- 경로만 documents_column_guard(0740)를 통과한다. 신호는 트랜잭션 로컬이라 자동 해제된다.
--
-- 신규 에러 코드: document.field_locked(0740) · document.not_author · document.archived ·
--                document.invalid_transition · document.comment_required
-- 신규 알림 kind: DOC_REVIEW_REQUESTED · DOC_APPROVED · DOC_REJECTED

-- ── 1. register_document — 문서 등록 + {코드}-{분류}-{NNN} 원자 채번 ────────
create or replace function public.register_document(
  p_project_id        uuid,
  p_title             text,
  p_doc_type          public.document_type,
  p_requires_approval boolean default true,
  p_is_deliverable    boolean default false
)
returns public.documents
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_proj public.projects;
  v_seq  integer;
  v_row  public.documents;
begin
  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_proj.status = 'CLOSED' or v_proj.archived_at is not null then
    raise exception 'project.closed' using errcode = 'P0001';
  end if;

  -- 같은 프로젝트·분류의 채번을 직렬화한다.
  perform pg_advisory_xact_lock(hashtext('doc_no_' || p_project_id::text || '_' || p_doc_type::text));

  select coalesce(max(substring(d.doc_no from '[0-9]{3}$')::integer), 0) + 1
    into v_seq
    from public.documents d
   where d.project_id = p_project_id
     and d.doc_type = p_doc_type;

  insert into public.documents (project_id, doc_no, title, doc_type, requires_approval, is_deliverable)
  values (p_project_id,
          v_proj.code || '-' || p_doc_type::text || '-' || lpad(v_seq::text, 3, '0'),
          p_title, p_doc_type,
          -- 납품 대상은 승인 필수를 여기서도 세운다(CHECK가 최종 강제)
          p_requires_approval or p_is_deliverable,
          p_is_deliverable)
  returning * into v_row;

  return v_row;
end $$;

revoke all on function public.register_document(uuid, text, public.document_type, boolean, boolean) from public, anon;
grant execute on function public.register_document(uuid, text, public.document_type, boolean, boolean) to authenticated;

-- ── 2. add_document_version — 버전 추가(유일한 쓰기 경로) ──────────────────
create or replace function public.add_document_version(
  p_document_id uuid,
  p_storage_path text,
  p_file_name    text,
  p_file_size    integer,
  p_mime_type    text,
  p_change_note  text,
  p_major        boolean default false
)
returns public.document_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid       uuid := (select auth.uid());
  v_doc     public.documents;
  v_major   integer;
  v_minor   integer;
  v_row     public.document_versions;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_doc from public.documents d where d.id = p_document_id;
  if v_doc.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_doc.archived_at is not null then
    raise exception 'document.archived' using errcode = 'P0001';
  end if;
  -- definer가 정책을 우회하므로 여기 검사가 최종 강제다.
  if not (select private.can_author_project(v_doc.project_id)) then
    raise exception 'document.not_author' using errcode = 'P0001';
  end if;

  -- 같은 문서의 버전 채번을 직렬화한다.
  perform pg_advisory_xact_lock(hashtext('doc_ver_' || p_document_id::text));

  select coalesce(max(v.major), 0) into v_major
    from public.document_versions v where v.document_id = p_document_id;

  if v_major = 0 then
    v_major := 1; v_minor := 0;                    -- 초판은 1.0
  elsif p_major then
    v_major := v_major + 1; v_minor := 0;          -- 중대 변경 → 다음 major
  else
    select coalesce(max(v.minor), -1) + 1 into v_minor
      from public.document_versions v
     where v.document_id = p_document_id and v.major = v_major;  -- 경미 수정 → minor+1
  end if;

  insert into public.document_versions
    (document_id, major, minor, storage_path, file_name, file_size, mime_type, change_note, uploader_id)
  values
    (p_document_id, v_major, v_minor, p_storage_path, p_file_name, p_file_size, p_mime_type, p_change_note, uid)
  returning * into v_row;

  -- 승인 불필요 문서는 업로드 즉시 정본이다(D-31) — 구 정본은 OBSOLETE로 물린다.
  if not v_doc.requires_approval then
    update public.document_versions v set status = 'APPROVED' where v.id = v_row.id;
    update public.document_versions v set status = 'OBSOLETE'
     where v.document_id = p_document_id and v.id <> v_row.id and v.status = 'APPROVED';
    perform set_config('app.doc_version_sync', '1', true);
    update public.documents d set current_version_id = v_row.id where d.id = p_document_id;
    -- 신호를 즉시 되돌린다 — 같은 트랜잭션의 후속 문장이 잔존 신호로 가드를 통과하면 안 된다.
    perform set_config('app.doc_version_sync', '0', true);
    select * into v_row from public.document_versions v where v.id = v_row.id;
  end if;

  return v_row;
end $$;

revoke all on function public.add_document_version(uuid, text, text, integer, text, text, boolean) from public, anon;
grant execute on function public.add_document_version(uuid, text, text, integer, text, text, boolean) to authenticated;

-- ── 3. request_document_review — DRAFT → IN_REVIEW (업로더 본인) ───────────
create or replace function public.request_document_review(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := (select auth.uid());
  v_ver public.document_versions;
  v_doc public.documents;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_ver from public.document_versions v where v.id = p_version_id;
  if v_ver.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_ver.uploader_id is distinct from uid and not (select private.is_admin()) then
    raise exception 'document.not_author' using errcode = 'P0001';
  end if;
  if v_ver.status <> 'DRAFT' then
    raise exception 'document.invalid_transition' using errcode = 'P0001';
  end if;

  select * into v_doc from public.documents d where d.id = v_ver.document_id;

  update public.document_versions v set status = 'IN_REVIEW' where v.id = p_version_id;

  -- 승인 권한자(그 프로젝트의 활성 PM·PL, 요청자 제외)에게 알림.
  perform private.push_notification(
    pm.user_id, 'DOC_REVIEW_REQUESTED',
    v_doc.doc_no || ' 검토 요청',
    v_doc.title || ' v' || v_ver.version_no,
    '/projects/' || v_doc.project_id::text || '/documents', uid, null, null)
    from public.project_members pm
   where pm.project_id = v_doc.project_id
     and pm.role in ('PM', 'PL')
     and pm.left_at is null
     and pm.user_id <> uid;
end $$;

revoke all on function public.request_document_review(uuid) from public, anon;
grant execute on function public.request_document_review(uuid) to authenticated;

-- ── 4. review_document_version — 승인/반려 (PM·PL·admin) ───────────────────
create or replace function public.review_document_version(
  p_version_id uuid,
  p_approve    boolean,
  p_comment    text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := (select auth.uid());
  v_ver public.document_versions;
  v_doc public.documents;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_ver from public.document_versions v where v.id = p_version_id;
  if v_ver.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  select * into v_doc from public.documents d where d.id = v_ver.document_id;

  if not ((select private.is_admin())
          or v_doc.project_id in (select private.led_project_ids())) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;
  if v_ver.status <> 'IN_REVIEW' then
    raise exception 'document.invalid_transition' using errcode = 'P0001';
  end if;
  -- 반려 사유는 필수다 — 사유 없는 반려는 재작업 방향을 주지 못한다.
  if not p_approve and (p_comment is null or length(trim(p_comment)) = 0) then
    raise exception 'document.comment_required' using errcode = 'P0001';
  end if;

  if p_approve then
    update public.document_versions v
       set status = 'APPROVED', reviewer_id = uid, reviewed_at = now(), review_comment = p_comment
     where v.id = p_version_id;
    update public.document_versions v set status = 'OBSOLETE'
     where v.document_id = v_ver.document_id and v.id <> p_version_id and v.status = 'APPROVED';
    perform set_config('app.doc_version_sync', '1', true);
    update public.documents d set current_version_id = p_version_id where d.id = v_ver.document_id;
    perform set_config('app.doc_version_sync', '0', true);
  else
    update public.document_versions v
       set status = 'REJECTED', reviewer_id = uid, reviewed_at = now(), review_comment = p_comment
     where v.id = p_version_id;
  end if;

  if v_ver.uploader_id is not null and v_ver.uploader_id <> uid then
    perform private.push_notification(
      v_ver.uploader_id,
      case when p_approve then 'DOC_APPROVED' else 'DOC_REJECTED' end,
      v_doc.doc_no || ' v' || v_ver.version_no
        || case when p_approve then ' 승인됨' else ' 반려됨' end,
      case when p_approve then v_doc.title else coalesce(p_comment, v_doc.title) end,
      '/projects/' || v_doc.project_id::text || '/documents', uid, null, null);
  end if;
end $$;

revoke all on function public.review_document_version(uuid, boolean, text) from public, anon;
grant execute on function public.review_document_version(uuid, boolean, text) to authenticated;

-- ── 5. log_document_access — 접근 감사의 유일한 기록 경로 ──────────────────
create or replace function public.log_document_access(
  p_version_id uuid,
  p_action     text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  if p_action not in ('VIEW', 'DOWNLOAD') then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;
  -- 가시성 검사: 버전이 보이는 사용자만 기록을 남길 수 있다(definer라 직접 확인).
  if not exists (
    select 1
      from public.document_versions v
      join public.documents d on d.id = v.document_id
     where v.id = p_version_id
       and (d.project_id in (select private.my_project_ids())
            or (select private.is_admin())
            or d.project_id in (select private.led_member_project_ids()))
  ) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  insert into public.document_access_logs (version_id, user_id, action)
  values (p_version_id, uid, p_action);
end $$;

revoke all on function public.log_document_access(uuid, text) from public, anon;
grant execute on function public.log_document_access(uuid, text) to authenticated;
