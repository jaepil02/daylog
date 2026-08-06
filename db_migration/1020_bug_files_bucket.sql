-- 1020_bug_files_bucket.sql
-- 버그리포트 ④ — bug-files 버킷 + storage.objects 정책 3개 (2026-08-06).
--
-- (근거: .omc/handoffs/bug_reports_contract.md §1 Storage 버킷)
--
-- ⚠ 선행 전제: 0800(bug_reports) · 0810(RLS)이 적용된 상태다. 정책이 public.bug_reports를 참조한다.
--
-- 왜 task-files를 재사용하지 않는가: task-files의 권한 축은 "그 태스크가 보이는가/담당자에 대해
-- is_my_member인가"다(1000:127-170). 버그리포트에는 태스크가 없어 축 자체가 성립하지 않고,
-- 경로 첫 세그먼트를 리포트 id로 쓰면 같은 버킷 안에 판정 규칙이 둘 섞인다.
-- 용량·MIME은 태스크 첨부와 같은 성격(스크린샷·로그·문서)이라 **task-files와 동일하게** 맞춘다 —
-- 10MB · MIME 15종(1000:48-64에서 그대로 복사). project-docs의 HWP 3종·50MB는 납품 산출물 축이라 쓰지 않는다.
--
-- 정책 설계:
--   SELECT = 부모 리포트 가시성 상속(invoker EXISTS → bug_reports_select가 판정) — 작성자 + sys_admin
--   INSERT = 본인 소유 리포트 + PENDING (bug_report_attachments_insert와 같은 축)
--   DELETE = INSERT와 같은 축
--   **UPDATE 정책은 없다** — 교체는 삭제 후 재업로드다(task-files와 같은 규약, 1000:124).
--
-- ⚠ 삭제 순서 주의(FE 계약에 영향): DELETE 정책이 부모 리포트의 존재·PENDING을 요구하므로
--   **리포트 행을 먼저 지우면 그 리포트의 오브젝트는 더 이상 지울 수 없다**(고아 오브젝트로 남는다).
--   리포트 삭제 시에는 Storage 오브젝트를 먼저 정리한 뒤 리포트를 지워야 한다.
--   owner = auth.uid() 축을 OR로 열어 이 문제를 피하는 길(task_files_delete 선례)은 택하지 않았다 —
--   그러면 IN_PROGRESS·RESOLVED 리포트의 첨부 실물을 작성자가 언제든 지울 수 있게 되고,
--   메타(bug_report_attachments)는 PENDING이 아니면 못 지우므로 **처리 중인 제보의 증빙만 사라진다.**
--   고아 오브젝트(비가시·용량만 점유)보다 이쪽이 나쁘다.
--
-- 재적용 안전: 버킷은 on conflict do update, 정책은 drop policy if exists 선행.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-files', 'bug-files', false, 10485760,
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

-- 경로 규약: {bug_report_id}/{uuid}_{safe_file_name}
-- 첫 세그먼트(storage.foldername(name))[1] = bug_reports.id 가 권한 축이다.
-- uuid 정규식을 먼저 거는 이유: ::uuid 캐스팅이 실패하면 정책 평가 자체가 22P02로 터져
-- 다른 버킷의 오브젝트 조회까지 말려든다(task_files_* 선례 1000:132).
-- 파일명 앞에 uuid를 붙이는 이유: 같은 이름의 파일을 두 번 올려도 경로가 충돌하지 않게 한다.
-- 원본 파일명은 bug_report_attachments.file_name이 보존한다.

drop policy if exists bug_files_select on storage.objects;
create policy bug_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid)
  );

drop policy if exists bug_files_insert on storage.objects;
create policy bug_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid
         and b.reporter_id = (select auth.uid())
         and b.status = 'PENDING')
  );

drop policy if exists bug_files_delete on storage.objects;
create policy bug_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid
         and b.reporter_id = (select auth.uid())
         and b.status = 'PENDING')
  );
