-- 1010_project_docs_bucket.sql
-- 산출물 버전관리 ⑤ — project-docs 버킷 + storage.objects 정책 3개 (2026-08-02, D-31).
--
-- 왜 task-files를 재사용하지 않는가(D-31): 산출물은 보존 기간(프로젝트 생명주기)·경로
-- 규약({project_id}/{document_id}/{version}_{name})·허용 MIME(HWP 등 추가)·용량(50MB)이
-- 태스크 첨부와 전부 다르고, 무엇보다 task 삭제 CASCADE가 산출물에 닿으면 안 된다.
--
-- 정책 설계:
--   SELECT = 프로젝트 가시성 축(참여자·admin·팀장 열람) — 경로 첫 세그먼트가 project_id다
--   INSERT = 작성 권한(can_author_project — VIEWER 제외 참여자·admin)
--   DELETE = admin 전용 정리 경로. **UPDATE 정책은 없다** — 버전은 append-only라
--            교체 개념 자체가 없다(task-files의 "교체=삭제 후 재업로드"보다 더 엄격).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-docs', 'project-docs', false, 52428800,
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
    'application/zip',
    'application/x-hwp',
    'application/haansofthwp',
    'application/vnd.hancom.hwp'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 경로 규약: {project_id}/{document_id}/{uuid}_{safe_file_name}
-- 첫 세그먼트(storage.foldername(name))[1] = project_id 가 권한 축이다.
-- 버전 번호가 아니라 uuid인 이유: 번호는 add_document_version RPC가 채번하는데
-- Storage 업로드가 그보다 먼저다(메타 먼저 쓰면 깨진 버전이 목록에 뜬다 — attachments 선례).
-- 원본 파일명은 document_versions.file_name이 보존한다.

drop policy if exists project_docs_select on storage.objects;
create policy project_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-docs'
    and (
      ((storage.foldername(name))[1])::uuid in (select private.my_project_ids())
      or (select private.is_admin())
      or ((storage.foldername(name))[1])::uuid in (select private.led_member_project_ids())
    )
  );

drop policy if exists project_docs_insert on storage.objects;
create policy project_docs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-docs'
    and (select private.can_author_project(((storage.foldername(name))[1])::uuid))
  );

drop policy if exists project_docs_delete on storage.objects;
create policy project_docs_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-docs'
    and (select private.is_admin())
  );
