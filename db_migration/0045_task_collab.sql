-- 0045_task_collab.sql
-- 역할: 태스크 협업 표면 2테이블 생성 — task_comments(댓글, 평면 스레드) · task_attachments(첨부 메타 원장).
--       task_comments의 복합 FK (task_id, issue_id) → task_issues(task_id, id)가 교차 태스크 참조를 차단한다.
-- 근거 문서:
--   docs/05_database/04_tasks.md                — 테이블 21·22 컬럼 명세(타입·NULL·DEFAULT)
--   docs/05_database/07_constraints_integrity.md — CHECK · UNIQUE · FK ON DELETE · 복합 FK 정본
--   docs/05_database/10_migrations_seed.md       — 0045 파일 계약 · 0040 → 0045 순서 강제 조건
--   docs/05_database/erd.md                      — 관계 확인
-- 선행 전제: 0040(tasks · task_issues). task_comments의 복합 FK 대상 키 UQ (task_id, id)가 task_issues에,
--            task_id 단일 FK·task_attachments.task_id의 대상이 tasks에 있다.
--            auth.users는 Supabase Auth가 관리하므로 생성하지 않고 FK 대상으로만 참조한다.
-- 범위 밖: 조회 인덱스는 0110, RLS 활성·정책은 0210이 담당한다. 두 테이블 모두 UPDATE 정책을 만들지 않으므로
--          updated_at 컬럼을 두지 않으며(append 성격), task-files 버킷 설정은 SQL 마이그레이션 범위 밖이다.

-- ---------------------------------------------------------------------------
-- 21. task_comments — 태스크 댓글
--     issue_id가 NULL이면 태스크 진행 코멘트, NOT NULL이면 그 이슈의 논의다.
--     대댓글(parent_comment_id)·멘션은 범위 밖이라 두지 않는다.
-- ---------------------------------------------------------------------------

create table if not exists public.task_comments (
  id         uuid        not null default gen_random_uuid(),
  task_id    uuid        not null,
  -- 연결 이슈. NULL이면 태스크 진행 코멘트다.
  issue_id   uuid,
  -- 작성자. 탈퇴해도 논의 맥락은 남는다(표시명 자리는 "탈퇴한 사용자"로 대체).
  author_id  uuid,
  -- 작성 후 불변. UPDATE·DELETE 정책을 0210에서 만들지 않는 것이 불변의 형태다.
  content    text        not null,
  created_at timestamptz not null default now(),

  constraint task_comments_pkey primary key (id),

  constraint task_comments_content_len_chk
    check (char_length(content) between 1 and 1000),

  -- 태스크 삭제 시 댓글 동반 삭제. task_id 자체는 단일 컬럼 FK로 tasks를 참조한다.
  constraint task_comments_task_fk foreign key (task_id)
    references public.tasks (id) on delete cascade,
  -- 차단 축이 소유자가 아니라 태스크다 — 댓글이 가리키는 이슈가 그 댓글의 태스크에 속함을 강제해,
  -- 가시 태스크의 댓글에 타 태스크 이슈 uuid를 끼워 넣는 교차 삽입을 막는다.
  -- MATCH SIMPLE 기본 동작상 issue_id가 NULL이면 검사를 건너뛰므로 진행 코멘트가 그대로 통과한다.
  -- 소유자 축을 쓰지 않는 이유는 댓글을 담당자 아닌 사람(관할 팀장·관리자)도 달기 때문이다.
  constraint task_comments_issue_fk foreign key (task_id, issue_id)
    references public.task_issues (task_id, id) on delete cascade,
  -- 계정이 지워져도 논의 맥락은 남아야 하므로 nullable + SET NULL이다(task_activities.actor_id와 동일 논증).
  constraint task_comments_author_fk foreign key (author_id)
    references auth.users (id) on delete set null
);

-- ---------------------------------------------------------------------------
-- 22. task_attachments — 태스크 첨부파일 메타 원장
--     실물은 task-files 비공개 버킷에 있고 이 테이블은 경로·표시명·크기·형식을 담는다.
--     삭제 경로는 객체 삭제 → 행 삭제 순이며, 태스크 CASCADE로 행만 사라진 고아 객체는 한계로 등재한다.
-- ---------------------------------------------------------------------------

create table if not exists public.task_attachments (
  id           uuid        not null default gen_random_uuid(),
  task_id      uuid        not null,
  -- 업로더. 탈퇴해도 첨부는 남는다.
  uploader_id  uuid,
  -- 버킷 내 경로. 규약 {task_id}/{uuid}_{file_name}.
  storage_path text        not null,
  file_name    text        not null,
  file_size    integer     not null,
  -- 허용 목록 판정은 버킷 설정이 1차, 애플리케이션이 2차이며 CHECK는 형식 길이만 본다.
  mime_type    text        not null,
  created_at   timestamptz not null default now(),

  constraint task_attachments_pkey primary key (id),

  -- 두 메타 행이 같은 실물 객체를 가리키면 한쪽 삭제가 다른 쪽의 다운로드를 깨뜨린다.
  constraint task_attachments_storage_path_key unique (storage_path),

  constraint task_attachments_file_name_len_chk
    check (char_length(file_name) between 1 and 255),
  -- 용량 상한(10MB)을 app_settings 정책값이 아니라 CHECK 고정값으로 둔다 — 정책값으로 두면
  -- CHECK가 타 테이블을 참조할 수 없어 트리거가 하나 더 필요해진다(work_log_entries_limit_guard 선례).
  constraint task_attachments_file_size_chk
    check (file_size > 0 and file_size <= 10485760),
  constraint task_attachments_mime_type_len_chk
    check (char_length(mime_type) between 1 and 255),

  -- 태스크 삭제 시 첨부 메타 행 동반 삭제(버킷 객체는 남는다 — 한계 등재).
  constraint task_attachments_task_fk foreign key (task_id)
    references public.tasks (id) on delete cascade,
  constraint task_attachments_uploader_fk foreign key (uploader_id)
    references auth.users (id) on delete set null
);
