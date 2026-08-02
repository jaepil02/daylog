-- 0740_documents.sql
-- 산출물 버전관리 ① — documents · document_versions · document_access_logs (2026-08-02, D-31).
--
-- 왜 2계층인가: 문서(논리 엔티티)와 파일(버전)을 가르지 않으면 "요구사항정의서"라는
-- 정체성이 파일마다 흩어진다. documents가 번호·분류·담당·정본 포인터를 갖고,
-- 파일·해시·변경사유는 버전 행이 갖는다. **버전은 append-only다** — 교체·삭제 대신
-- 새 버전을 쌓고, 폐기는 상태(OBSOLETE)로 표현한다.
--
-- 설계 결정 5가지:
--  ① task_attachments를 확장하지 않는다(D-31) — 그쪽은 task 삭제에 CASCADE로 따라가는
--     협업 임시 파일이고, 산출물은 프로젝트 생명주기를 따르는 납품 자산이라 축이 다르다.
--  ② documents.project_id는 on delete restrict — 프로젝트 하드 삭제(admin 예외 경로)가
--     납품 산출물을 연쇄 소멸시키지 않는다. 정리하려면 문서를 먼저 처리해야 한다.
--  ③ 승인 필요 여부는 문서 단위(requires_approval)다 — 회의록까지 결재를 태우지 않는다.
--     단 납품 대상(is_deliverable)은 승인 필수를 CHECK로 강제한다(D-31).
--  ④ current_version_id(정본 포인터)는 RPC(0760)만 갱신한다 — documents_column_guard가
--     GUC(app.doc_version_sync) 신호 없는 변경을 막는다. "지금 정본이 무엇인가"가
--     사용자 손으로 어긋나는 경로를 없앤다.
--  ⑤ document_versions에는 INSERT·UPDATE·DELETE 정책을 두지 않는다 — 쓰기는 전부
--     definer RPC(0760) 경유다. 버전 채번 원자성과 상태 전이 규칙이 그 안에 있다
--     (notifications의 "기록 경로는 definer뿐" 선례).

-- ── 1. enum ────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'document_type') then
    create type public.document_type as enum
      ('REQ', 'DESIGN', 'DEV', 'TEST', 'MINUTES', 'REPORT', 'CONTRACT', 'ETC');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'document_version_status') then
    create type public.document_version_status as enum
      ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'OBSOLETE');
  end if;
end $$;

comment on type public.document_type is
  '산출물 분류 — REQ(요구사항)·DESIGN(설계)·DEV(개발)·TEST(테스트)·MINUTES(회의록)·REPORT(보고서)·CONTRACT(계약·검수)·ETC(기타). 문서번호 채번({코드}-{분류}-{NNN})의 분류 축';
comment on type public.document_version_status is
  '버전 상태 — DRAFT(작성)·IN_REVIEW(검토중)·APPROVED(승인=정본)·REJECTED(반려)·OBSOLETE(구버전·폐기). 전이는 RPC(0760)만 수행한다';

-- ── 2. documents — 논리 문서 ───────────────────────────────────────────────
create table if not exists public.documents (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects(id) on delete restrict,
  -- {프로젝트코드}-{분류}-{NNN}. 형식은 CHECK, 순번 원자성은 register_document RPC(0760).
  doc_no             text not null,
  title              text not null,
  doc_type           public.document_type not null,
  owner_id           uuid default auth.uid() references auth.users(id) on delete set null,
  requires_approval  boolean not null default true,
  is_deliverable     boolean not null default false,
  -- 정본 버전 포인터(설계 ④). 승인 필요 문서는 승인본만, 불필요 문서는 최신본을 가리킨다.
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint documents_doc_no_uniq   unique (doc_no),
  constraint documents_doc_no_chk    check (doc_no ~ '^P[0-9]{2}-[0-9]{3}-[A-Z]+-[0-9]{3}$'),
  constraint documents_title_len_chk check (char_length(title) between 1 and 100),
  -- 납품 대상은 승인 절차를 뺄 수 없다(설계 ③)
  constraint documents_deliverable_approval_chk check (not is_deliverable or requires_approval)
);

comment on table public.documents is
  '프로젝트 산출물(논리 문서, D-31) — 파일은 갖지 않고 버전(document_versions)이 갖는다. 정본은 current_version_id가 가리키며 RPC만 갱신한다';

create index if not exists documents_project_idx on public.documents (project_id);

drop trigger if exists documents_set_updated_at on public.documents;
create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

-- ── 3. document_versions — append-only 파일 버전 ───────────────────────────
create table if not exists public.document_versions (
  id             uuid primary key default gen_random_uuid(),
  document_id    uuid not null references public.documents(id) on delete cascade,
  major          integer not null,
  minor          integer not null,
  -- 표시·정렬용 파생 문자열("2.1"). 저장 생성 컬럼이라 major·minor와 어긋날 수 없다.
  version_no     text generated always as (major::text || '.' || minor::text) stored,
  storage_path   text not null,
  file_name      text not null,
  file_size      integer not null,
  mime_type      text not null,
  change_note    text not null,
  uploader_id    uuid default auth.uid() references auth.users(id) on delete set null,
  status         public.document_version_status not null default 'DRAFT',
  reviewer_id    uuid references auth.users(id) on delete set null,
  reviewed_at    timestamptz,
  review_comment text,
  created_at     timestamptz not null default now(),
  constraint document_versions_no_uniq       unique (document_id, major, minor),
  constraint document_versions_path_uniq     unique (storage_path),
  constraint document_versions_major_chk     check (major >= 1 and minor >= 0),
  constraint document_versions_size_chk      check (file_size > 0 and file_size <= 52428800),
  constraint document_versions_name_len_chk  check (char_length(file_name) between 1 and 255),
  constraint document_versions_note_len_chk  check (char_length(change_note) between 1 and 300),
  constraint document_versions_comment_chk   check (review_comment is null or char_length(review_comment) <= 300)
);

comment on table public.document_versions is
  '산출물 버전(append-only, D-31) — 새 파일 업로드 = 새 행. 쓰기·상태 전이는 전부 definer RPC(0760) 경유이며 직접 DML 정책이 없다. 변경 사유(change_note)는 필수다';

create index if not exists document_versions_document_idx on public.document_versions (document_id);

-- 순환 FK(문서 ↔ 정본 버전)는 테이블이 둘 다 생긴 뒤에 건다.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'documents_current_version_fk') then
    alter table public.documents
      add constraint documents_current_version_fk
      foreign key (current_version_id) references public.document_versions(id) on delete set null;
  end if;
end $$;

-- ── 4. documents 컬럼 가드 — 정본 포인터·채번 축 보호(설계 ④) ──────────────
create or replace function public.documents_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 문서번호·소속 프로젝트는 발급 후 불변이다 — 바꾸면 대외 인용·감사 추적이 끊긴다.
  if (new.doc_no is distinct from old.doc_no)
     or (new.project_id is distinct from old.project_id) then
    raise exception 'document.field_locked' using errcode = 'P0001';
  end if;

  -- 정본 포인터는 RPC(0760)가 GUC 신호를 세우고 갱신하는 경로만 허용한다.
  if (new.current_version_id is distinct from old.current_version_id)
     and coalesce(current_setting('app.doc_version_sync', true), '') <> '1' then
    raise exception 'document.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

revoke all on function public.documents_column_guard() from public, anon, authenticated;

drop trigger if exists documents_column_guard on public.documents;
create trigger documents_column_guard
  before update on public.documents
  for each row execute function public.documents_column_guard();

-- ── 5. document_access_logs — 열람·다운로드 감사(append-only) ──────────────
create table if not exists public.document_access_logs (
  id         uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.document_versions(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  action     text not null,
  created_at timestamptz not null default now(),
  constraint document_access_logs_action_chk check (action in ('VIEW', 'DOWNLOAD'))
);

comment on table public.document_access_logs is
  '산출물 접근 감사(append-only) — 누가 언제 어느 버전을 열람·다운로드했는지. 기록 경로는 log_document_access(definer, 0760)뿐이다(team_access_logs 선례)';

create index if not exists document_access_logs_version_idx on public.document_access_logs (version_id);

-- ── 6. RLS enable (정책은 0750) ────────────────────────────────────────────
alter table public.documents            enable row level security;
alter table public.document_versions    enable row level security;
alter table public.document_access_logs enable row level security;
