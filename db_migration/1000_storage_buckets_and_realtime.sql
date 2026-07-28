-- 1000_storage_buckets_and_realtime.sql
-- Storage 버킷 2종(avatars · task-files) + storage.objects 정책 6개 + realtime publication 등재.
--
-- ⚠ **라이브 실측 복원 파일이다.** 이 마이그레이션은 2026-07-26에 라이브에 직접 적용됐고
--   (supabase_migrations.schema_migrations version = 20260726082231, name = 1000_storage_buckets_and_realtime)
--   리포지토리에는 파일이 남지 않았다. 아래 본문은 2026-07-28에 라이브를 실측해
--   (storage.buckets 조회 · pg_policies(schemaname='storage', tablename='objects') 조회 ·
--    pg_publication_tables 조회) 재구성한 것이며, **원본 파일의 주석·서술은 복원 대상이 아니다.**
--   따라서 이 파일은 "라이브 상태를 그대로 만들어 내는 SQL"이지 원본의 축자 복제가 아니다.
--
-- 실측 근거(2026-07-28):
--   · storage.buckets — avatars(public · 5242880 · mime 4종) / task-files(private · 10485760 · mime 15종)
--     ※ 같은 조회에 나오는 task-attachments(created_at 2026-07-22)는 이 마이그레이션 이전에 생긴
--       reference 프로젝트 잔존 버킷이라 **이 파일의 소유가 아니다** — 만들지도 지우지도 않는다.
--   · storage.objects 정책 6개 — avatars_{select,insert,update,delete} · task_files_{select,insert,delete}
--     (avatars 4 + task-files 3 = 7이 아니라 6인 이유: task-files에는 UPDATE 정책이 없다.
--      docs/05_database/10_migrations_seed.md의 "교체는 삭제 후 재업로드" 규약과 정합한다)
--   · pg_publication_tables — supabase_realtime 에 public.tasks 1건
--
-- (근거: docs/05_database/10_migrations_seed.md — "시드가 만들지 않는 것 > Storage 버킷 정책"
--        (버킷 2종 avatars·task-files · 경로 규약 · 10MB·mime 허용목록 · 서명 URL 60초)
--        alarm.md §1.2 제약 5 · .omc/handoffs/notifications_contract.md §2 realtime)
--
-- 재적용 안전: 버킷은 on conflict do update, 정책은 drop if exists 선행, publication 등재는 조건부 DO 블록.

-- ===========================================================================
-- 1. 버킷 2종
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars', 'avatars', true, 5242880,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'task-files', 'task-files', false, 10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
    'application/zip'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ===========================================================================
-- 2. storage.objects 정책 6개
--    경로 규약: avatars = {user_id}/{filename} · task-files = {task_id}/{uuid}_{file_name}
--    첫 세그먼트(storage.foldername(name))[1]가 소유 축이다.
-- ===========================================================================

-- ── avatars (4) ─────────────────────────────────────────────────────────────
-- SELECT는 버킷 전체 공개다(public = true) — 프로필 사진은 조직 내 공개 자원이다.
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars');

drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );

drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );

drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );

-- ── task-files (3 — UPDATE 정책을 두지 않는다) ───────────────────────────────
-- 읽기: 경로 첫 세그먼트 태스크가 **invoker RLS로 보이는** 사용자.
--   exists 서브쿼리가 public.tasks를 invoker로 읽으므로 tasks_select 정책이 그대로 가시성을 결정한다.
drop policy if exists task_files_select on storage.objects;
create policy task_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.tasks t
       where t.id = ((storage.foldername(objects.name))[1])::uuid)
  );

-- 쓰기: 그 태스크 담당자에 대해 private.is_my_member가 참인 사용자.
drop policy if exists task_files_insert on storage.objects;
create policy task_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.tasks t
       where t.id = ((storage.foldername(objects.name))[1])::uuid
         and (select private.is_my_member(t.user_id)))
  );

-- 삭제: 업로더 본인 또는 위 쓰기 권한자.
drop policy if exists task_files_delete on storage.objects;
create policy task_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-files'
    and (
      owner = (select auth.uid())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and exists (
          select 1
            from public.tasks t
           where t.id = ((storage.foldername(objects.name))[1])::uuid
             and (select private.is_my_member(t.user_id)))
      )
    )
  );

-- ===========================================================================
-- 3. realtime publication — public.tasks 등재
--    supabase_realtime publication 자체는 Supabase 플랫폼이 미리 만들어 둔다(puballtables = false).
--    이미 등재된 상태에서 다시 add 하면 42710이므로 조건부로 감싼다.
-- ===========================================================================

do $$
begin
  if not exists (
       select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  if not exists (
       select 1
         from pg_publication_tables
        where pubname     = 'supabase_realtime'
          and schemaname  = 'public'
          and tablename   = 'tasks') then
    alter publication supabase_realtime add table public.tasks;
  end if;
end $$;
