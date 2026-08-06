-- 0800_bug_reports.sql
-- 버그리포트 ① — sys_admin 축 신설 + enum + bug_reports · bug_report_attachments
--                + 인덱스 + 트리거 3종(updated_at · 컬럼 가드 · 접수 알림) (2026-08-06).
--
-- (근거: .omc/handoffs/bug_reports_contract.md §0 확정 의사결정 · §1 DB 계약)
--
-- ⚠ 선행 전제: 0010(profiles) · 0200(private 헬퍼) · 0300(set_updated_at) · 0600(private.push_notification)이
--   적용된 상태다. 접수 알림 트리거가 push_notification을, 가드가 private.is_sys_admin()을 호출한다.
--
-- 설계 결정 5가지:
--  ① **sys_admin 축을 새로 만든다 — user_role enum도 is_admin도 건드리지 않는다.**
--     user_role에 값을 더하는 길은 0002 헤더가 봉인했고(ALTER TYPE DROP VALUE 불가),
--     is_admin을 재사용하면 "계정·팀·정책 관리자"와 "버그 처리 담당"이 한 플래그에 묶여
--     한쪽만 주는 운영이 불가능해진다. profiles.is_sys_admin 단일 컬럼 + private.is_sys_admin()으로
--     private.is_admin()과 완전 동형의 축을 하나 더 세운다(0200 §3).
--  ② **첨부는 append-only다** — bug_report_attachments에 updated_at을 두지 않고 UPDATE 정책도 만들지 않는다
--     (0810). 교체는 삭제 후 재업로드다(task_attachments 선례 — 0210:352).
--  ③ **상태·해결내역 축은 사용자에게 열지 않는다.** bug_reports_update 정책(0810)이 작성자·PENDING으로
--     행을 좁히고, 이 파일의 bug_reports_column_guard가 content 외 컬럼 변경을 거부한다.
--     상태 전이의 유일한 경로는 definer RPC(0820)다.
--  ④ FK는 기존 규약 그대로 — **소유 축 cascade / 귀속 축 set null**(0600 §1).
--     reporter_id·report_id = cascade(계정·리포트가 사라지면 동반 소멸), resolver_id·uploader_id = set null
--     (처리 이력의 사람만 지워지고 리포트·첨부는 남는다).
--  ⑤ 접수 알림은 트리거가, 상태 전이 알림은 RPC(0820)가 발화한다. 접수는 INSERT 한 경로뿐이라
--     트리거가 누락 없이 덮고, 전이는 RPC 밖에 경로가 없어 함수 안에서 문맥(이전 상태)을 갖고 만든다.
--
-- 이 파일이 **만들지 않는** 것과 근거
--  · **last_sys_admin 보호 가드**(profiles_last_admin_guard 대응물) — is_admin은 0명이 되면 계정 발급·팀·
--    카테고리·정책이 전부 잠기고 자기 승격 경로가 없어 스스로 복구되지 않는다(0300:398). sys_admin이 0명이면
--    막히는 것은 버그리포트 처리 하나뿐이고, 1030_sys_admin_bootstrap.sql의 멱등 UPDATE(is_admin → is_sys_admin)와
--    auth.uid() NULL 신뢰 경로가 그대로 복구 수단이라 같은 논증이 서지 않는다.
--  · **is_sys_admin 컬럼의 별도 RLS 정책** — profiles의 정책은 0210이 이미 갖고 있고 컬럼 단위 정책은
--    PostgreSQL에 없다. 승격 권한 통제는 가드 트리거가 전담한다.
--    ※ 그 결과 실질 승격 권한은 **is_admin ∧ is_sys_admin**이다 — 타인 profiles 행 UPDATE 자체가
--      profiles_update 정책(본인 OR is_admin, 0210:84)을 통과해야 하기 때문이다. 부트스트랩(1030)이
--      전 is_admin 계정에 is_sys_admin을 주므로 초기 상태에서 두 조건은 같은 집합이다.
--  · **bug_reports의 상태 인덱스·전체 목록 정렬 인덱스** — 아래 5절에 근거를 적는다.
--  · **kind enum** — 알림 kind는 text다(0600:29 enum 봉인 관례). BUG_REPORT_* 3종에 DDL이 필요 없다.
--
-- 재적용 안전: enum은 DO 블록 · add column if not exists · create table if not exists
--   · create index if not exists · create or replace function · drop trigger if exists 선행.

-- ===========================================================================
-- 1. profiles.is_sys_admin — sys_admin 판정 정본 컬럼
-- ===========================================================================

alter table public.profiles
  add column if not exists is_sys_admin boolean not null default false;

comment on column public.profiles.is_sys_admin is
  '시스템 관리자(버그리포트 처리) 판정 정본. private.is_sys_admin()이 이 컬럼만 본다 — is_admin(운영 관리)과 별개 축이며, 변경은 profiles_is_sys_admin_guard가 통제한다';

-- ===========================================================================
-- 2. private.is_sys_admin() — private.is_admin()과 완전 동형(0200 §3)
--    language sql · stable · security definer · set search_path = '' · grant/revoke 2줄 세트.
--
--    definer인 이유도 같다: 판정이 profiles를 읽어야 하는데 invoker면 profiles_select 범위
--    (본인 OR shares_team OR is_admin)에 가려 판정이 흔들린다. 반환이 boolean뿐이라 행 내용이 새지 않는다.
--    fail-closed: auth.uid()가 NULL이면 exists가 false다.
-- ===========================================================================

create or replace function private.is_sys_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.is_sys_admin);
$$;

revoke all on function private.is_sys_admin() from public, anon;
grant execute on function private.is_sys_admin() to authenticated;

-- ===========================================================================
-- 3. profiles_is_sys_admin_guard — 자기 상향 차단 (BEFORE UPDATE OF is_sys_admin · definer)
--    profiles_admin_guard(0300:361)와 완전 동형이다 — 세 분기의 순서·의미가 같다.
--      ① 값이 그대로면 통과(BEFORE UPDATE OF는 컬럼이 UPDATE 목록에 있기만 해도 발화한다)
--      ② auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role)는 우회구 —
--         1030_sys_admin_bootstrap.sql의 최초 승격이 이 우회구를 통과한다
--      ③ 그 외에는 sys_admin 세션만 변경할 수 있다(자기 상향 차단)
--
--    definer인 이유: 판정이 profiles를 읽어야 하는데 invoker면 profiles_select 범위에 가려 흔들린다.
--
--    에러 코드는 계약이 정한 bug_report.not_sys_admin(P0001)을 그대로 쓴다 — 새 코드를 만들면
--    FE 문안 맵(BUG_REPORT_ERROR_TEXT, 계약 §2)이 같은 의미의 코드 둘을 들고 가야 한다.
--
--    ⚠ 트리거 발화 순서는 이름 알파벳 순이다. profiles BEFORE UPDATE 기준
--       profiles_admin_guard → profiles_is_sys_admin_guard → profiles_last_admin_guard
--       → profiles_set_updated_at 이 되도록 이름을 잡았다(i < l < se). 기존 3개가 지켜 온
--       "거부 판정이 set_updated_at보다 먼저"를 그대로 유지한다. 세 가드는 서로 다른 컬럼을
--       보므로 가드끼리의 상대 순서에는 의존이 없다.
-- ===========================================================================

create or replace function public.profiles_is_sys_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_sys_admin is not distinct from old.is_sys_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if not (select private.is_sys_admin()) then
    raise exception 'bug_report.not_sys_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.profiles_is_sys_admin_guard() is
  'profiles.is_sys_admin 변경을 sys_admin 세션으로 한정한다(자기 상향 차단). auth.uid() NULL 경로는 우회구다.';

-- 트리거 함수는 PostgREST가 /rest/v1/rpc/{name}으로 노출하므로 authenticated까지 회수한다(0601 관례).
-- 트리거 발화에는 EXECUTE 권한이 필요 없다 — 권한 검사는 CREATE TRIGGER 시점뿐이다(0601:8).
revoke all on function public.profiles_is_sys_admin_guard() from public, anon, authenticated;

drop trigger if exists profiles_is_sys_admin_guard on public.profiles;
create trigger profiles_is_sys_admin_guard
  before update of is_sys_admin on public.profiles
  for each row execute function public.profiles_is_sys_admin_guard();

-- ===========================================================================
-- 4. enum + 테이블 2종
-- ===========================================================================

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'bug_report_status') then
    create type public.bug_report_status as enum ('PENDING', 'IN_PROGRESS', 'RESOLVED');
  end if;
end $$;

comment on type public.bug_report_status is
  '버그리포트 상태 — PENDING(대기중)·IN_PROGRESS(진행중)·RESOLVED(해결). 전이는 update_bug_report_status RPC(0820)만 수행한다';

-- ── 4-1. bug_reports ───────────────────────────────────────────────────────
-- resolution을 not null로 두지 않는 이유: 해결내역은 **선택 입력**이다(사용자 결정 2026-08-06).
-- 한 줄로 끝나는 오탈자 수정까지 서술을 강제하면 형식적인 문자열이 쌓인다.
create table if not exists public.bug_reports (
  id          uuid primary key default gen_random_uuid(),
  -- 소유 축 = cascade. 계정이 사라지면 그 사람의 리포트도 함께 사라진다.
  reporter_id uuid not null references auth.users(id) on delete cascade,
  content     text not null,
  status      public.bug_report_status not null default 'PENDING',
  -- 해결내역(선택). RESOLVED에서 벗어나면 RPC가 NULL로 되돌린다(0820).
  resolution  text,
  -- 귀속 축 = set null. 처리자 계정이 사라져도 "해결됨"이라는 사실은 남아야 한다.
  resolver_id uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint bug_reports_content_len_chk
    check (char_length(content) between 1 and 4000),
  constraint bug_reports_resolution_len_chk
    check (resolution is null or char_length(resolution) <= 2000)
);

comment on table public.bug_reports is
  '사용자 버그 제보. 작성자는 PENDING일 때만 내용 수정·삭제할 수 있고(RLS 0810), 상태·해결내역은 sys_admin 전용 RPC(0820)만 바꾼다';
comment on column public.bug_reports.resolution is
  '해결내역(선택 입력). RESOLVED 전이 시에만 채워지며 다른 상태로 나가면 resolver_id·resolved_at와 함께 NULL로 초기화된다';

-- ── 4-2. bug_report_attachments (append-only — updated_at 없음) ────────────
-- file_size 상한 10MB는 bug-files 버킷의 file_size_limit(1020)과 같은 값이다.
-- 두 곳에 두는 이유: 버킷 제한은 Storage 업로드를, CHECK는 메타 INSERT를 막는다.
-- 메타만 위조해 넣는 경로(업로드 없이 REST로 행만 삽입)를 버킷 설정은 보지 못한다.
create table if not exists public.bug_report_attachments (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references public.bug_reports(id) on delete cascade,
  uploader_id  uuid references auth.users(id) on delete set null,
  file_name    text not null,
  file_size    bigint not null,
  mime_type    text not null,
  storage_path text not null,
  created_at   timestamptz not null default now(),
  constraint bug_report_attachments_path_uniq unique (storage_path),
  constraint bug_report_attachments_name_len_chk
    check (char_length(file_name) between 1 and 255),
  constraint bug_report_attachments_size_chk
    check (file_size > 0 and file_size <= 10485760),
  constraint bug_report_attachments_mime_len_chk
    check (char_length(mime_type) between 1 and 255)
);

comment on table public.bug_report_attachments is
  '버그리포트 첨부(append-only) — UPDATE 정책을 두지 않는다(교체 = 삭제 후 재업로드, task_attachments 선례). 실물은 bug-files 버킷(1020)에 있고 이 테이블은 메타만 갖는다';

-- ===========================================================================
-- 5. 인덱스 2개 (0110 관례 — 만들지 않은 인덱스도 근거를 남긴다)
-- ===========================================================================

-- 내 리포트 목록 최신순(useBugReports("mine")) + 계정 삭제 시 CASCADE 탐색.
create index if not exists bug_reports_reporter_created_idx
  on public.bug_reports (reporter_id, created_at desc);

-- 상세의 첨부 목록 조회 + 리포트 삭제 CASCADE 탐색(task_attachments_task_created_idx 선례).
create index if not exists bug_report_attachments_report_created_idx
  on public.bug_report_attachments (report_id, created_at);

-- 만들지 않은 인덱스와 근거:
--  · bug_reports (created_at desc) — 전체 스코프 목록은 sys_admin 화면 한정이고 조직 전체 제보
--    총량이 작다. 정렬 전용 인덱스는 쓰기마다 비용을 무는데 읽기 이득이 seq scan + sort와 갈리지 않는다.
--  · bug_reports (status) — 상태 칩은 이미 가져온 목록 위의 필터라 별도 조회 축이 아니다.
--    값이 3종뿐이라 선택도도 낮다.
--  · bug_reports.resolver_id · bug_report_attachments.uploader_id — 둘 다 SET NULL 축이고,
--    계정 삭제는 제품 기능이 아니라 운영 경로다(0110:13 동일 논증).
--  · profiles (is_sys_admin) 부분 인덱스 — 접수 알림 트리거가 매 INSERT마다 sys_admin을 훑지만
--    profiles는 조직 인원 규모라 전체 스캔이 인덱스 조회보다 싸다.

-- ===========================================================================
-- 6. 컬럼 가드 — 작성자에게 열린 컬럼은 content 하나뿐 (BEFORE UPDATE · invoker)
--
--    bug_reports_update 정책(0810)은 "작성자 본인 + PENDING" 행만 열지만, 그 안에서 어떤 컬럼을
--    바꾸는지는 정책이 판정하지 못한다. 이 가드가 status·resolution·resolver_id·resolved_at ·
--    reporter_id·created_at·id 변경을 거부해 상태 축을 RPC(0820)로 몰아넣는다.
--
--    **면제 축이 GUC가 아니라 private.is_sys_admin()인 이유**: 0600(app.notify_writer)·0740
--    (app.doc_version_sync)이 트랜잭션 로컬 GUC를 쓴 것은 쓰기 주체의 권한을 가드 안에서
--    표현할 수단이 없었기 때문이다(코얼레싱 upsert·정본 포인터 동기화는 "누가"가 아니라
--    "어느 경로"가 축이었다). 여기서는 쓰기 주체의 권한 축이 그대로 sys_admin이라
--    헬퍼 한 번으로 판정된다 — 신호를 세우고 되돌리는 상태 관리가 통째로 필요 없다.
--    definer 함수 안에서도 auth.uid()는 호출자 JWT를 그대로 읽으므로 RPC 경로에서 참이 된다.
--    **면제가 권한을 넓히지 않는 이유**: sys_admin에게는 bug_reports UPDATE 정책 자체가 없다(0810).
--    자기가 쓴 PENDING 리포트만이 유일한 직접 UPDATE 경로이고, 그 경우 RPC로 할 수 있는 일과 같다.
--
--    updated_at은 검사 대상에서 뺀다 — bug_reports_set_updated_at이 덮어쓴다(0600:106 동일).
--    auth.uid() NULL(마이그레이션·service role) 경로는 documents_column_guard(0740:126)와 같이 통과시킨다.
--
--    invoker인 이유: 0300:23의 판정 기준("invoker면 판정이 틀리는가")을 그대로 적용한다.
--    이 함수는 OLD·NEW 튜플 비교와 definer 헬퍼 호출뿐이라 호출자 컨텍스트에서도 판정이 같다
--    (documents_column_guard·notifications_column_guard 둘 다 invoker다).
-- ===========================================================================

create or replace function public.bug_reports_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if (select private.is_sys_admin()) then
    return new;
  end if;

  if new.id          is distinct from old.id
     or new.reporter_id is distinct from old.reporter_id
     or new.status      is distinct from old.status
     or new.resolution  is distinct from old.resolution
     or new.resolver_id is distinct from old.resolver_id
     or new.resolved_at is distinct from old.resolved_at
     or new.created_at  is distinct from old.created_at then
    raise exception 'bug_report.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.bug_reports_column_guard() is
  'bug_reports의 content 외 컬럼 변경 거부(bug_report.field_locked). sys_admin 세션과 auth.uid() NULL 신뢰 경로는 면제 — 상태 전이는 update_bug_report_status RPC(0820)가 담당한다.';

revoke all on function public.bug_reports_column_guard() from public, anon, authenticated;

-- 발화 순서(이름 알파벳 순): bug_reports_column_guard → bug_reports_notify_insert(이벤트가 달라 무관)
--   → bug_reports_set_updated_at (c < s) — 거부가 먼저 판정된다(0600:139 동일 규약).
drop trigger if exists bug_reports_column_guard on public.bug_reports;
create trigger bug_reports_column_guard
  before update on public.bug_reports
  for each row execute function public.bug_reports_column_guard();

drop trigger if exists bug_reports_set_updated_at on public.bug_reports;
create trigger bug_reports_set_updated_at
  before update on public.bug_reports
  for each row execute function public.set_updated_at();

-- bug_report_attachments에는 set_updated_at을 부착하지 않는다 — append-only라 updated_at 컬럼이 없다
-- (0310:29 배제 목록의 task_attachments와 같은 근거).

-- ===========================================================================
-- 7. 접수 알림 — AFTER INSERT ON public.bug_reports (definer)
--    수신자: 전 sys_admin(profiles.is_sys_admin). 발화 지점이 INSERT 하나뿐이라 트리거가 누락 없이 덮는다.
--
--    · p_task_id는 **반드시 null**이다 — notifications.task_id는 public.tasks FK라(0600:50)
--      리포트 id를 넣으면 FK 위반으로 제보 자체가 실패한다.
--    · dedupe_key도 null이다 — 제보는 건마다 독립 사안이라 코얼레싱하면 앞 건이 가려진다.
--      NULL이면 부분 UNIQUE 대상 밖이라 항상 새 행이 생긴다(0600:213).
--    · 자기 자신 발화 억제는 push_notification이 이미 한다(actor == 수신자면 return) —
--      sys_admin이 스스로 제보한 경우가 여기에 해당한다.
--    · 작성자 표시명에 private.notify_person_label을 쓰지 않는다. 그 헬퍼는 수신자가 볼 자격이
--      없는 사람의 실명을 역할 라벨로 가리는 장치인데(0600 §4-1), 여기 수신자는 sys_admin이고
--      bug_reports_select 정책(0810)으로 리포트 본문과 reporter_id를 이미 읽는다 — 가릴 대상이 없다.
--      표시명 조회가 실패해도 알림은 나가야 하므로 coalesce로 '알 수 없음'을 채운다(0600:175 관용구).
-- ===========================================================================

create or replace function public.notify_bug_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reporter text;
  r          record;
begin
  select p.display_name into v_reporter
    from public.profiles p where p.id = new.reporter_id;

  for r in
    select p.id
      from public.profiles p
     where p.is_sys_admin
  loop
    perform private.push_notification(
      r.id, 'BUG_REPORT_SUBMITTED', '버그 리포트가 접수되었습니다',
      coalesce(v_reporter, '알 수 없음') || ' · ' || left(new.content, 80),
      '/bug-reports?report=' || new.id::text,
      new.reporter_id, null, null);
  end loop;

  return null;
end $$;

comment on function public.notify_bug_report() is
  '버그리포트 접수 알림 — 전 sys_admin에게 BUG_REPORT_SUBMITTED를 발화한다. task_id는 tasks FK라 항상 null이다.';

revoke all on function public.notify_bug_report() from public, anon, authenticated;

drop trigger if exists bug_reports_notify_insert on public.bug_reports;
create trigger bug_reports_notify_insert
  after insert on public.bug_reports
  for each row execute function public.notify_bug_report();
