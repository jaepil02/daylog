-- 0600_notifications.sql
-- 알림 도메인 — notifications 테이블 + RLS 3정책 + 컬럼 가드 + private.push_notification 단일 진입점
-- + 발화 트리거 12개(task_activities · task_issues · task_comments · task_attachments · timesheets
--   · team_members · leaves) + RPC 2종 개정(handover_user · complete_onboarding) + realtime 등재.
--
-- (근거: .omc/handoffs/notifications_contract.md §1 kind 정본 18종 · §2 DB 스키마 확정 사항 · §5 소유권
--        alarm.md §3 카탈로그(제목·본문 템플릿) · §4 스누즈 · §5.1 DDL · §5.2 RLS · §5.3 발화 경로
--        docs/05_database/10_migrations_seed.md — 번호 구간 규약(0110 인덱스 · 0200~0299 RLS ·
--          0300~0399 트리거 · 0500~0599 RPC). **알림은 한 도메인이 이 네 구간을 모두 쓰므로
--          단일 파일 0600으로 묶는다** — 계약 §2가 "문서에 지침 없으면 0600_notifications.sql"로 정했다)
--
-- ⚠ 선행 전제: 0200(private 헬퍼) · 0210(RLS) · 0300/0310(트리거) · 0500~0560(RPC) ·
--   1000(realtime publication)이 적용된 상태다.
--
-- 이 파일이 **만들지 않는** 것 (부재가 곧 설계다)
--   · notifications의 INSERT 정책 — append-only 원장 관례(task_activities·mail_logs와 동일).
--     기록 경로는 private.push_notification(definer) · service role 둘뿐이다.
--   · 리더·admin 확장 SELECT 정책 — 알림은 사적 수신함이다(alarm.md §5.2).
--   · 크론형 kind(NTF-DUE·다이제스트·리마인드)의 발화 경로 — 계약 §0으로 이번 라운드 제외.
--   · activity_prefs 설정 컬럼 — 계약 §0으로 이번 라운드 제외.
--
-- 재적용 안전: create table if not exists · create index if not exists · drop policy if exists 선행
--   · create or replace function · drop trigger if exists 선행 · publication 등재는 조건부 DO 블록.

-- ===========================================================================
-- 1. notifications 테이블 (alarm.md §5.1 DDL)
--    기존 관례 준수: uuid PK(gen_random_uuid) · FK는 auth.users 직접 참조 ·
--    소유 축 cascade / 귀속 축 set null · 갱신형이라 updated_at + set_updated_at 부착 ·
--    kind는 enum이 아니라 text + CHECK(0002 헤더의 enum 봉인 관례 — 미확정 축을 굳히지 않는다).
-- ===========================================================================

create table if not exists public.notifications (
  id           uuid        not null default gen_random_uuid(),
  user_id      uuid        not null,              -- 수신자 (소유 축)
  kind         text        not null,              -- 'TASK_ASSIGNED' 등 18종 — 계약 §1
  actor_id     uuid,                              -- 행위자 (귀속 축, 크론·service role 발화는 NULL)
  task_id      uuid,                              -- 태스크 축 알림의 원본 참조(정리·재검증용)
  title        text        not null,              -- ≤ 40자 · 『』 자원명 규약
  body         text,                              -- 1줄 스냅샷. memo·AI 요약 금지(alarm.md §2-P2)
  link_path    text        not null,              -- 딥링크 — 계약 §2 정본
  dedupe_key   text,                              -- 코얼레싱 키 — 계약 §2 정본
  item_count   smallint    not null default 1,    -- 코얼레싱 누적 건수
  read_at      timestamptz,
  snooze_until timestamptz,                       -- 알림 스누즈(alarm.md §4)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint notifications_pkey     primary key (id),
  constraint notifications_user_fk  foreign key (user_id)  references auth.users (id) on delete cascade,
  constraint notifications_actor_fk foreign key (actor_id) references auth.users (id) on delete set null,
  constraint notifications_task_fk  foreign key (task_id)  references public.tasks (id) on delete cascade,
  constraint notifications_kind_chk check (kind = upper(kind))
);

comment on table public.notifications is
  '인앱 알림 수신함. 기록은 private.push_notification(definer)·service role만, 사용자는 read_at·snooze_until만 갱신한다.';

-- 인덱스 2종 (alarm.md §5.1)
-- ① 목록·배지 조회 축. 미읽음만 담아 인덱스를 작게 유지한다.
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

-- ② 코얼레싱 원자성 — 부분 UNIQUE가 on conflict의 추론 대상이다.
create unique index if not exists notifications_dedupe_uidx
  on public.notifications (user_id, dedupe_key)
  where read_at is null and dedupe_key is not null;

-- ===========================================================================
-- 2. RLS — 개인 소유 + 쓰기 제한 혼합형 (alarm.md §5.2 · 0210 관례)
--    정책명 notifications_{op} · 대상 롤 authenticated · (select auth.uid()) initPlan 캐싱 관용구.
-- ===========================================================================

alter table public.notifications enable row level security;

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

-- UPDATE가 본인에게 열려 있어도 notifications_column_guard가 read_at·snooze_until 외 변경을 거부한다.
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ===========================================================================
-- 3. 컬럼 가드 — BEFORE UPDATE (invoker · 0300의 tasks_column_guard 패턴)
--    사용자에게 열린 컬럼은 read_at · snooze_until 둘뿐이다.
--
--    **내부 쓰기(코얼레싱 UPDATE) 면제**: private.push_notification()이
--    set_config('app.notify_writer','1', true) 로 트랜잭션 로컬 GUC를 세우고 이 가드가 그것을 보고 빠진다.
--    · 왜 GUC인가 — 코얼레싱은 on conflict do update라 INSERT 경로가 아니라 UPDATE 경로를 탄다.
--      가드를 definer 여부로 분기할 수단이 트리거 안에 없고(트리거는 항상 호출자 컨텍스트를 물려받는다),
--      current_user로 분기하면 definer 함수의 소유자 롤(postgres)과 service role 직접 쓰기를 구분 못 한다.
--    · 왜 안전한가 — set_config(..., is_local => true)는 **현재 트랜잭션 안에서만** 유효하고
--      push_notification이 upsert 직후 '0'으로 되돌린다. authenticated 세션이 이 GUC를 스스로 세우려면
--      set_config를 호출해야 하는데 그 순간 자기 알림 한 건의 title을 고칠 수 있을 뿐이고
--      (RLS로 user_id = auth.uid() 행만 UPDATE 가능) 타인 알림 위조·신규 발행은 여전히 불가능하다
--      — INSERT 정책이 없기 때문이다. 즉 이 GUC는 무결성 축이지 권한 축이 아니다.
--    · updated_at은 검사 대상에서 뺀다 — notifications_set_updated_at(BEFORE UPDATE)이 덮어쓴다.
-- ===========================================================================

create or replace function public.notifications_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.notify_writer', true), '') = '1' then
    return new;
  end if;

  if new.id         is distinct from old.id
     or new.user_id    is distinct from old.user_id
     or new.kind       is distinct from old.kind
     or new.actor_id   is distinct from old.actor_id
     or new.task_id    is distinct from old.task_id
     or new.title      is distinct from old.title
     or new.body       is distinct from old.body
     or new.link_path  is distinct from old.link_path
     or new.dedupe_key is distinct from old.dedupe_key
     or new.item_count is distinct from old.item_count
     or new.created_at is distinct from old.created_at then
    raise exception 'notification.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.notifications_column_guard() is
  'notifications의 read_at·snooze_until 외 컬럼 변경 거부. app.notify_writer=1(트랜잭션 로컬)이면 면제.';

-- 발화 순서: 같은 시점·이벤트의 트리거는 이름 알파벳 순이다.
--   notifications_column_guard → notifications_set_updated_at (c < s) — 거부가 먼저 판정된다.
drop trigger if exists notifications_column_guard on public.notifications;
create trigger notifications_column_guard
  before update on public.notifications
  for each row execute function public.notifications_column_guard();

drop trigger if exists notifications_set_updated_at on public.notifications;
create trigger notifications_set_updated_at
  before update on public.notifications
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- 4. 표시 헬퍼 2종 (private · definer · 내부 전용 — authenticated에 execute를 주지 않는다)
-- ===========================================================================

-- 4-1. notify_person_label — 행위자·대상자 표시명 해석 (alarm.md §2-P6)
--   수신자(viewer)가 admin이거나 대상과 팀을 공유하면 실명, 아니면 역할 라벨을 준다.
--   private.shares_team()을 쓰지 않는 이유: 그 헬퍼의 "나"는 auth.uid()인데 여기서 필요한 축은
--   (대상, 수신자) 두 사람의 관계다. 발화 주체가 수신자가 아니므로 판정식을 인라인한다.
--   해석 결과는 title/body 문자열에 박혀 저장된다(스냅샷) — 이후 팀이 바뀌어도 과거 알림은 그대로다.
create or replace function private.notify_person_label(p_person uuid, p_viewer uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_person is null then null
    when exists (select 1 from public.profiles v where v.id = p_viewer and v.is_admin)
      or exists (select 1
                   from public.team_members a
                   join public.team_members b on b.team_id = a.team_id
                  where a.user_id = p_person
                    and b.user_id = p_viewer)
      then coalesce((select x.display_name from public.profiles x where x.id = p_person), '알 수 없음')
    when (select x.is_admin from public.profiles x where x.id = p_person) then '관리자'
    when exists (select 1 from public.team_members tm
                  where tm.user_id = p_person and tm.role = 'LEADER') then '팀장'
    else '팀원'
  end;
$$;

revoke all on function private.notify_person_label(uuid, uuid) from public, anon, authenticated;

-- 4-2. notify_status_label — task_status 한국어 라벨 (앱 lib/types.ts TASK_STATUS_LABEL과 정합)
--   DB 'TODO'는 도메인 'PLANNED'이고 표시는 '예정'이다(mappers.taskStatusFromDb).
create or replace function private.notify_status_label(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status
           when 'BACKLOG'     then '대기'
           when 'TODO'        then '예정'
           when 'IN_PROGRESS' then '진행'
           when 'DONE'        then '완료'
           else coalesce(p_status, '-')
         end;
$$;

revoke all on function private.notify_status_label(text) from public, anon, authenticated;

-- ===========================================================================
-- 5. private.push_notification — 모든 발화 경로의 단일 진입점 (계약 §2)
--    returns void · security definer · set search_path = '' · 스키마 한정.
--    "헬퍼는 레코드를 반환하지 않는다"(0200) 조항과 무관하다 — 반환이 void인 쓰기 전용 함수다.
--
--    억제 가드 3종: 수신자 NULL · actor == 수신자(alarm.md §2-P3) · 수신자 비활성(ban·삭제).
--    코얼레싱: 부분 UNIQUE (user_id, dedupe_key) WHERE read_at is null and dedupe_key is not null.
--      → item_count + 1 · title/body/actor 갱신 · created_at·updated_at 갱신 ·
--        **snooze_until은 null로 리셋**(alarm.md §4.2 "재발화하면 스누즈를 해제하고 즉시 재부상").
--    dedupe_key가 NULL이면 부분 인덱스 대상 밖이라 항상 새 행이 생긴다.
-- ===========================================================================

create or replace function private.push_notification(
  p_user_id    uuid,
  p_kind       text,
  p_title      text,
  p_body       text,
  p_link_path  text,
  p_actor_id   uuid default null,
  p_task_id    uuid default null,
  p_dedupe_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active boolean;
begin
  if p_user_id is null then
    return;
  end if;

  if p_actor_id is not null and p_actor_id = p_user_id then
    return;
  end if;

  select (u.banned_until is null or u.banned_until <= now()) and u.deleted_at is null
    into v_active
    from auth.users u
   where u.id = p_user_id;

  if v_active is not true then
    return;
  end if;

  perform set_config('app.notify_writer', '1', true);

  insert into public.notifications as n (
    user_id, kind, actor_id, task_id, title, body, link_path, dedupe_key)
  values (
    p_user_id, p_kind, p_actor_id, p_task_id,
    left(p_title, 120), left(p_body, 300), p_link_path, p_dedupe_key)
  on conflict (user_id, dedupe_key) where read_at is null and dedupe_key is not null
  do update set
    item_count   = least(n.item_count + 1, 32767),
    title        = excluded.title,
    body         = excluded.body,
    actor_id     = excluded.actor_id,
    created_at   = now(),
    updated_at   = now(),
    snooze_until = null;

  perform set_config('app.notify_writer', '0', true);
end $$;

comment on function private.push_notification(uuid, text, text, text, text, uuid, uuid, text) is
  '알림 발화 단일 진입점 — 억제 가드(자기 행위·비활성 수신자) + dedupe_key 코얼레싱 upsert.';

revoke all on function private.push_notification(uuid, text, text, text, text, uuid, uuid, text)
  from public, anon, authenticated;

-- ===========================================================================
-- 6. 발화 트리거 함수 (전부 definer · set search_path = '' · 스키마 한정)
--    AFTER 트리거라 반환값은 무시되며 전부 null을 반환한다.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 6-1. notify_task_activity — AFTER INSERT ON public.task_activities
--   task_activities가 이미 kind 9종의 append-only 이벤트 스트림이라 태스크 축을 이 훅 하나로 덮는다.
--   담당 kind 5종: CREATED · PROMOTED_FROM_ISSUE · ASSIGNED · DUE_DATE_CHANGED · STATUS_CHANGED
--   무알림 kind 2종: ESTIMATE_CHANGED · DIFFICULTY_CHANGED (계약 §1)
--   ISSUE_REPORTED · ISSUE_RESOLVED는 여기서 다루지 않는다 — task_activities에는 이슈 id도
--   reporter_id도 남지 않아(0300 task_activity_log 실측) 수신자·본문을 만들 수 없다. task_issues 직결이다.
--
--   from_value/to_value 실측(0300 라이브 prosrc):
--     ASSIGNED         from = old.user_id::text, to = new.user_id::text  (uuid 문자열)
--     STATUS_CHANGED   from/to = task_status 라벨 텍스트
--     DUE_DATE_CHANGED from/to = date 텍스트(미지정이면 NULL)
--     CREATED          from/to = NULL   PROMOTED_FROM_ISSUE  to = 이슈 id, task_id = 승격으로 생긴 새 태스크
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_user  uuid;
  v_due   date;
  v_prio  text;
  v_link  text;
  v_actor uuid := new.actor_id;
  v_from  uuid;
  v_to    uuid;
begin
  if coalesce(current_setting('app.notify_suppress_task_axis', true), '') = '1' then
    return null;
  end if;

  if new.kind::text not in
     ('CREATED', 'PROMOTED_FROM_ISSUE', 'ASSIGNED', 'DUE_DATE_CHANGED', 'STATUS_CHANGED') then
    return null;
  end if;

  select t.title, t.user_id, t.due_date,
         case t.priority::text when 'HIGH' then '높음' when 'MEDIUM' then '보통' else '낮음' end
    into v_title, v_user, v_due, v_prio
    from public.tasks t
   where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  if new.kind::text in ('CREATED', 'PROMOTED_FROM_ISSUE') then
    perform private.push_notification(
      v_user, 'TASK_ASSIGNED', '새 업무가 배정되었습니다',
      coalesce(private.notify_person_label(v_actor, v_user) || ' · ', '')
        || '『' || v_title || '』 · 마감 ' || coalesce(v_due::text, '미정') || ' · ' || v_prio,
      v_link, v_actor, new.task_id, null);
    return null;
  end if;

  if new.kind::text = 'ASSIGNED' then
    v_from := nullif(new.from_value, '')::uuid;
    v_to   := nullif(new.to_value, '')::uuid;

    perform private.push_notification(
      v_to, 'TASK_ASSIGNED', '새 업무가 배정되었습니다',
      coalesce(private.notify_person_label(v_actor, v_to) || ' · ', '')
        || '『' || v_title || '』 · 마감 ' || coalesce(v_due::text, '미정') || ' · ' || v_prio,
      v_link, v_actor, new.task_id, null);

    perform private.push_notification(
      v_from, 'TASK_UNASSIGNED', '담당 업무가 이관되었습니다',
      '『' || v_title || '』 → ' || coalesce(private.notify_person_label(v_to, v_from), '미지정'),
      v_link, v_actor, new.task_id, null);

    return null;
  end if;

  if new.kind::text = 'DUE_DATE_CHANGED' then
    perform private.push_notification(
      v_user, 'TASK_DUE_CHANGED', '업무 마감일이 변경되었습니다',
      '『' || v_title || '』 ' || coalesce(new.from_value, '미정')
        || ' → ' || coalesce(new.to_value, '미정'),
      v_link, v_actor, new.task_id, null);
    return null;
  end if;

  perform private.push_notification(
    v_user, 'TASK_STATUS_CHANGED', '업무 상태가 변경되었습니다',
    '『' || v_title || '』 ' || private.notify_status_label(new.from_value)
      || ' → ' || private.notify_status_label(new.to_value)
      || coalesce(' · ' || private.notify_person_label(v_actor, v_user), ''),
    v_link, v_actor, new.task_id, null);

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-2. notify_task_issue — AFTER INSERT / AFTER UPDATE OF status ON public.task_issues
--   task_activities가 아니라 이 테이블에 직결하는 이유(선행 조사 결론):
--     · ISSUE_REPORTED 본문에 필요한 content가 task_activities에 없다(from/to 둘 다 NULL 기록).
--     · ISSUE_RESOLVED 수신자인 reporter_id에 닿을 경로가 task_activities에 아예 없다
--       (이슈 id조차 남지 않아 역참조가 불가능하다).
--   수신자 판정: 담당자 = tasks.user_id · 관할 리더 = tasks.team_id의 role='LEADER' 전원.
--   tasks.team_id는 NOT NULL이므로(0040 fix) 팀 라우팅이 항상 성립한다.
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_user  uuid;
  v_team  uuid;
  v_link  text;
  v_actor uuid;
  r       record;
begin
  select t.title, t.user_id, t.team_id
    into v_title, v_user, v_team
    from public.tasks t
   where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  if tg_op = 'INSERT' then
    v_actor := new.reporter_id;

    perform private.push_notification(
      v_user, 'ISSUE_REPORTED', '이슈가 보고되었습니다',
      '『' || v_title || '』 '
        || coalesce(private.notify_person_label(v_actor, v_user) || ': ', '')
        || left(new.content, 50),
      v_link, v_actor, new.task_id, null);

    for r in
      select tm.user_id
        from public.team_members tm
       where tm.team_id = v_team
         and tm.role    = 'LEADER'
         and tm.user_id <> v_user
    loop
      perform private.push_notification(
        r.user_id, 'ISSUE_REPORTED', '팀 업무에 이슈 발생',
        '『' || v_title || '』 담당 '
          || coalesce(private.notify_person_label(v_user, r.user_id), '-')
          || ' · ' || coalesce(private.notify_person_label(v_actor, r.user_id), '-') || ' 보고',
        v_link, v_actor, new.task_id, null);
    end loop;

    return null;
  end if;

  if old.status::text <> 'RESOLVED' and new.status::text = 'RESOLVED' then
    v_actor := coalesce(new.resolved_by, (select auth.uid()));
    perform private.push_notification(
      new.reporter_id, 'ISSUE_RESOLVED', '보고하신 이슈가 해결되었습니다',
      '『' || v_title || '』 ' || coalesce(left(new.resolution, 50), '해결됨'),
      v_link, v_actor, new.task_id, null);
  end if;

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-3. notify_task_comment — AFTER INSERT ON public.task_comments
--   수신자 = 태스크 담당자 + 같은 태스크 선행 댓글 작성자(distinct) − 작성자.
--   dedupe_key로 코얼레싱하므로 미읽음 상태에서 댓글이 쌓이면 item_count만 증가한다
--   (제목은 고정 — 누적 건수는 item_count가 싣고 UI가 "새 댓글 n건"으로 렌더한다).
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_user  uuid;
  v_link  text;
  r       record;
begin
  select t.title, t.user_id into v_title, v_user
    from public.tasks t where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  for r in
    select v_user as uid
    union
    select c.author_id
      from public.task_comments c
     where c.task_id   = new.task_id
       and c.id       <> new.id
       and c.author_id is not null
  loop
    perform private.push_notification(
      r.uid, 'COMMENT_ADDED', '새 댓글이 달렸습니다',
      '『' || v_title || '』 '
        || coalesce(private.notify_person_label(new.author_id, r.uid) || ': ', '')
        || left(new.content, 50),
      v_link, new.author_id, new.task_id,
      'COMMENT_ADDED:' || new.task_id::text);
  end loop;

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-4. notify_task_attachment — AFTER INSERT ON public.task_attachments
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_user  uuid;
begin
  select t.title, t.user_id into v_title, v_user
    from public.tasks t where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  perform private.push_notification(
    v_user, 'ATTACHMENT_ADDED', '파일이 첨부되었습니다',
    '『' || v_title || '』 ' || new.file_name,
    '/board?task=' || new.task_id::text,
    new.uploader_id, new.task_id,
    'ATTACHMENT_ADDED:' || new.task_id::text);

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-5. notify_timesheet — AFTER INSERT ON public.timesheets
--   확정 = 생성 1단계다(create_timesheet RPC). 같은 (대상, 기간)에 다른 행이 이미 있으면
--   그 행은 방금 superseded 처리된 구 확정본이므로 "재확정"으로 표기한다.
--   딥링크는 /settings다 — MEMBER는 /timesheet에 접근 권한이 없다(alarm.md §6 역할 미달 딥링크 방어).
-- ---------------------------------------------------------------------------

create or replace function public.notify_timesheet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_again boolean;
begin
  v_again := exists (
    select 1
      from public.timesheets t
     where t.target_user_id = new.target_user_id
       and t.period_start   = new.period_start
       and t.period_end     = new.period_end
       and t.id            <> new.id);

  perform private.push_notification(
    new.target_user_id, 'TIMESHEET_CONFIRMED', '타임시트가 확정되었습니다',
    new.period_start::text || '~' || new.period_end::text
      || coalesce(' · ' || private.notify_person_label(new.created_by, new.target_user_id), '')
      || ' · ' || case when v_again then '재확정' else '신규 확정' end,
    '/settings', new.created_by, null, null);

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-6. notify_team_member — AFTER INSERT / UPDATE / DELETE ON public.team_members
--   INSERT : 본인 TEAM_ASSIGNED + 해당 팀 리더들 TEAM_MEMBER_JOINED
--   DELETE : 본인 TEAM_REMOVED
--   UPDATE : role이 실제로 바뀐 경우만 ROLE_CHANGED
--
--   actor는 auth.uid()다. 초대 발급 경로(api/admin/_lib/seed.ts)는 service role이라 NULL이 되는데,
--   그때도 본인 통지는 유효하므로 NULL actor를 막지 않는다(자기 행위 가드는 actor가 NULL이면 통과).
--   팀이 사라지는 CASCADE 경로에서는 팀 이름을 못 읽으므로 무발송으로 빠진다.
-- ---------------------------------------------------------------------------

create or replace function public.notify_team_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid := (select auth.uid());
  v_subject uuid;
  v_team    uuid;
  v_name    text;
  v_role    text;
  r         record;
begin
  if tg_op = 'DELETE' then
    v_subject := old.user_id;
    v_team    := old.team_id;
  else
    v_subject := new.user_id;
    v_team    := new.team_id;
  end if;

  select t.name into v_name from public.teams t where t.id = v_team;
  if v_name is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_role := case when new.role::text = 'LEADER' then '팀장' else '팀원' end;

    perform private.push_notification(
      v_subject, 'TEAM_ASSIGNED', '팀에 배정되었습니다',
      '『' || v_name || '』 · 역할 ' || v_role,
      '/dashboard', v_actor, null, null);

    for r in
      select tm.user_id
        from public.team_members tm
       where tm.team_id  = v_team
         and tm.role     = 'LEADER'
         and tm.user_id <> v_subject
    loop
      perform private.push_notification(
        r.user_id, 'TEAM_MEMBER_JOINED', '팀원이 배정되었습니다',
        coalesce(private.notify_person_label(v_subject, r.user_id), '-')
          || ' · 『' || v_name || '』 ' || v_role,
        '/team?member=' || v_subject::text, v_actor, null, null);
    end loop;

    return null;
  end if;

  if tg_op = 'DELETE' then
    perform private.push_notification(
      v_subject, 'TEAM_REMOVED', '팀 배정이 해제되었습니다',
      '『' || v_name || '』',
      '/dashboard', v_actor, null, null);
    return null;
  end if;

  if new.role is distinct from old.role then
    perform private.push_notification(
      v_subject, 'ROLE_CHANGED', '팀 역할이 변경되었습니다',
      '『' || v_name || '』 '
        || (case when old.role::text = 'LEADER' then '팀장' else '팀원' end)
        || ' → '
        || (case when new.role::text = 'LEADER' then '팀장' else '팀원' end),
      '/dashboard', v_actor, null, null);
  end if;

  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 6-7. 휴가 3종 — **statement 트리거 + transition table**
--   set_leave는 generate_series 한 statement로 기간 n일을 upsert한다(0520 라이브 prosrc 실측).
--   row 트리거를 쓰면 n번 발화하므로, transition table로 한 statement를 한 번에 보고
--   (수신자, 등록 액션)당 1건만 만든다. dedupe_key에 txid_current()를 넣어
--   같은 트랜잭션의 INSERT분·UPDATE분이 갈라져도 한 행으로 코얼레싱된다.
--
--   transition table은 이벤트별로만 선언할 수 있어(한 트리거가 여러 이벤트를 겸할 수 없다)
--   함수를 셋으로 나눈다.
--
--   한계(명시): INSERT ON CONFLICT DO UPDATE가 신규분과 기존분을 **동시에** 만들면
--   insert문 트리거와 update문 트리거가 각각 발화한다. 두 발화는 dedupe_key로 한 행에 합쳐지지만
--   본문의 기간 표기는 나중 발화가 본 부분 구간이 되고 item_count가 2가 된다.
--   기간 전체를 새로 등록하거나 전체를 갱신하는 정상 경로에서는 한쪽만 발화한다.
-- ---------------------------------------------------------------------------

create or replace function public.notify_leave_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select n.user_id,
           min(n.leave_date)       as d_from,
           max(n.leave_date)       as d_to,
           min(n.leave_type::text) as lt
      from newtab n
     where exists (select 1 from auth.users u where u.id = n.user_id)
     group by n.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_REGISTERED', '팀원 휴가가 등록되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text || '~' || g.d_to::text
          || ' · ' || case g.lt when 'FULL' then '종일' when 'HALF_AM' then '오전' else '오후' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_REGISTERED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

create or replace function public.notify_leave_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select n.user_id,
           min(n.leave_date)       as d_from,
           max(n.leave_date)       as d_to,
           min(n.leave_type::text) as lt
      from newtab n
      join oldtab o on o.id = n.id
     where (n.leave_type is distinct from o.leave_type
            or n.memo    is distinct from o.memo)
       and exists (select 1 from auth.users u where u.id = n.user_id)
     group by n.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_REGISTERED', '팀원 휴가가 등록되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text || '~' || g.d_to::text
          || ' · ' || case g.lt when 'FULL' then '종일' when 'HALF_AM' then '오전' else '오후' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_REGISTERED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

create or replace function public.notify_leave_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select o.user_id,
           min(o.leave_date) as d_from,
           max(o.leave_date) as d_to
      from oldtab o
     where exists (select 1 from auth.users u where u.id = o.user_id)
     group by o.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_CANCELED', '팀원 휴가가 취소되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text
          || case when g.d_to > g.d_from then '~' || g.d_to::text else '' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_CANCELED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

-- ===========================================================================
-- 7. 트리거 부착 — 명명 규약 {table}_notify_{event}
--    기존 트리거와 이름이 겹치지 않음을 라이브 pg_trigger 조회로 확인했다(2026-07-28).
-- ===========================================================================

drop trigger if exists task_activities_notify_insert on public.task_activities;
create trigger task_activities_notify_insert
  after insert on public.task_activities
  for each row execute function public.notify_task_activity();

drop trigger if exists task_issues_notify_insert on public.task_issues;
create trigger task_issues_notify_insert
  after insert on public.task_issues
  for each row execute function public.notify_task_issue();

drop trigger if exists task_issues_notify_update on public.task_issues;
create trigger task_issues_notify_update
  after update of status on public.task_issues
  for each row execute function public.notify_task_issue();

drop trigger if exists task_comments_notify_insert on public.task_comments;
create trigger task_comments_notify_insert
  after insert on public.task_comments
  for each row execute function public.notify_task_comment();

drop trigger if exists task_attachments_notify_insert on public.task_attachments;
create trigger task_attachments_notify_insert
  after insert on public.task_attachments
  for each row execute function public.notify_task_attachment();

drop trigger if exists timesheets_notify_insert on public.timesheets;
create trigger timesheets_notify_insert
  after insert on public.timesheets
  for each row execute function public.notify_timesheet();

drop trigger if exists team_members_notify_insert on public.team_members;
create trigger team_members_notify_insert
  after insert on public.team_members
  for each row execute function public.notify_team_member();

drop trigger if exists team_members_notify_update on public.team_members;
create trigger team_members_notify_update
  after update of role on public.team_members
  for each row execute function public.notify_team_member();

drop trigger if exists team_members_notify_delete on public.team_members;
create trigger team_members_notify_delete
  after delete on public.team_members
  for each row execute function public.notify_team_member();

drop trigger if exists leaves_notify_insert on public.leaves;
create trigger leaves_notify_insert
  after insert on public.leaves
  referencing new table as newtab
  for each statement execute function public.notify_leave_inserted();

drop trigger if exists leaves_notify_update on public.leaves;
create trigger leaves_notify_update
  after update on public.leaves
  referencing old table as oldtab new table as newtab
  for each statement execute function public.notify_leave_updated();

drop trigger if exists leaves_notify_delete on public.leaves;
create trigger leaves_notify_delete
  after delete on public.leaves
  referencing old table as oldtab
  for each statement execute function public.notify_leave_deleted();

-- ===========================================================================
-- 8. RPC 개정 2종 — 라이브 prosrc(pg_get_functiondef) 기준 create or replace.
--    기존 동작(검증 순서·에러 코드·반환값)은 한 줄도 바꾸지 않고 알림 push만 얹는다.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 8-1. handover_user — 이관 n건 → 인계받는 자에게 HANDOVER_RECEIVED 1건.
--   tasks.user_id UPDATE는 tasks_activity_log_update를 태워 ASSIGNED 활동을 n건 남기고,
--   그것이 6-1을 태우면 TASK_ASSIGNED n건 + TASK_UNASSIGNED n건이 쏟아진다.
--   인수인계는 그 자체가 하나의 사건이므로 태스크 축을 트랜잭션 로컬 GUC로 억제하고
--   집약 알림 1건만 남긴다.
-- ---------------------------------------------------------------------------

create or replace function public.handover_user(p_from uuid, p_to uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid           uuid := (select auth.uid());
  v_task_ids    uuid[];
  v_task_count  integer := 0;
  v_issue_count integer := 0;
  v_unlinked    integer := 0;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  if p_from is null
     or not exists (select 1 from public.profiles p where p.id = p_from) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if p_to is null
     or p_to = p_from
     or not exists (select 1 from public.profiles p where p.id = p_to)
     or exists (
          select 1
            from auth.users u
           where u.id = p_to
             and (u.banned_until > now() or u.deleted_at is not null)) then
    raise exception 'team.handover_invalid_target' using errcode = 'P0001';
  end if;

  select array_agg(t.id)
    into v_task_ids
    from public.tasks t
   where t.user_id = p_from
     and t.status <> 'DONE';

  if v_task_ids is null then
    return jsonb_build_object(
      'task_count', 0, 'issue_count', 0, 'entry_unlinked', 0);
  end if;

  -- ④-1 인수자 팀 소속 검증(0560 신설) — 부분 이관을 만들지 않기 위해 전체 거부.
  if exists (
       select 1
         from public.tasks t
        where t.id = any (v_task_ids)
          and not exists (
                select 1
                  from public.team_members tm
                 where tm.team_id = t.team_id
                   and tm.user_id = p_to)) then
    raise exception 'team.handover_target_not_member' using errcode = 'P0001';
  end if;

  v_task_count := coalesce(array_length(v_task_ids, 1), 0);

  update public.work_log_entries e
     set task_id = null
   where e.user_id = p_from
     and e.task_id = any (v_task_ids);
  get diagnostics v_unlinked = row_count;

  perform set_config('app.notify_suppress_task_axis', '1', true);

  with reassigned as (
    update public.tasks t
       set user_id = p_to
     where t.id = any (v_task_ids)
    returning t.id
  )
  update public.task_issues i
     set user_id = p_to
   where i.task_id = any (v_task_ids)
     and i.user_id = p_from;
  get diagnostics v_issue_count = row_count;

  perform set_config('app.notify_suppress_task_axis', '0', true);

  perform private.push_notification(
    p_to, 'HANDOVER_RECEIVED',
    '업무 ' || v_task_count::text || '건을 인계받았습니다',
    coalesce(private.notify_person_label(p_from, p_to), '-')
      || ' → 나 · 미완료 ' || v_task_count::text || '건',
    '/board', uid, null, null);

  return jsonb_build_object(
    'task_count',     v_task_count,
    'issue_count',    v_issue_count,
    'entry_unlinked', v_unlinked);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8-2. complete_onboarding — 배정 팀 리더 + admin 전원에게 MEMBER_ONBOARDED.
--
--   ⚠ security definer로 승격한다(종전 invoker). 근거:
--     · private.push_notification은 authenticated에 execute를 주지 않는다
--       (private.calc_efficiency_core와 같은 계약 — 실측 acl `postgres=X/postgres`).
--       주는 순간 아무 계정이나 타인 알림을 위조할 수 있어 단일 진입점의 의미가 사라진다.
--     · invoker 함수는 그 함수를 호출한 롤의 권한으로 내부 함수를 호출하므로,
--       execute를 열지 않고 invoker인 채로 push를 부를 방법이 없다.
--     · definer 승격이 동작을 바꾸지 않는 이유: 이 함수의 모든 쓰기 대상 키가 auth.uid()에서 나온다
--       (uid가 NULL이면 첫 줄에서 28000으로 거부). RLS가 검사하던 조건(id = auth.uid())을
--       함수 본문이 그대로 강제하므로 통과 집합이 동일하다. profiles의 admin 가드 트리거 2종은
--       definer 여부와 무관하게 그대로 발화한다.
--     · handover_user·reassign_task 등 교차 사용자 쓰기 RPC는 이미 전부 definer다(관례 정합).
--
--   딥링크는 계약 §2 정본에 따라 리더·admin 양축 모두 /team?member={대상uuid}다
--   (alarm.md §3.4의 /admin/users보다 계약이 우선한다).
--   리더이면서 admin인 사람에게 두 건이 가지 않도록 이미 보낸 수신자를 배열로 누적해 제외한다.
-- ---------------------------------------------------------------------------

create or replace function public.complete_onboarding(
  p_display_name text,
  p_timezone text,
  p_work_start time without time zone,
  p_work_end time without time zone,
  p_disclosure_ack boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid       uuid := (select auth.uid());
  v_teams   text;
  v_role    text;
  v_email   text;
  v_sent    uuid[] := '{}';
  r         record;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- REQ-ONB-07 — 어떤 쓰기보다 먼저 판정한다. NULL도 미확인으로 본다.
  if p_disclosure_ack is not true then
    raise exception 'onb.disclosure_required' using errcode = 'P0001';
  end if;

  insert into public.profiles (
    id, display_name, email, timezone, work_start, work_end, onboarded_at, disclosure_ack_at
  )
  values (
    uid,
    p_display_name,
    (select auth.jwt() ->> 'email'),
    p_timezone,
    p_work_start,
    p_work_end,
    now(),
    now()
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        timezone     = excluded.timezone,
        work_start   = excluded.work_start,
        work_end     = excluded.work_end,
        onboarded_at      = coalesce(profiles.onboarded_at, excluded.onboarded_at),
        disclosure_ack_at = coalesce(profiles.disclosure_ack_at, excluded.disclosure_ack_at);

  insert into public.notification_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;

  insert into public.mail_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;

  select string_agg(t.name, ' · ' order by t.name),
         min(tm.role::text)
    into v_teams, v_role
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
   where tm.user_id = uid;

  select p.email into v_email from public.profiles p where p.id = uid;

  for r in
    select distinct led.user_id as leader
      from public.team_members mine
      join public.team_members led
        on led.team_id = mine.team_id and led.role = 'LEADER'
     where mine.user_id = uid
       and led.user_id <> uid
  loop
    perform private.push_notification(
      r.leader, 'MEMBER_ONBOARDED', '새 팀원이 합류했습니다',
      coalesce(private.notify_person_label(uid, r.leader), p_display_name)
        || ' · 『' || coalesce(v_teams, '미배정') || '』 온보딩 완료',
      '/team?member=' || uid::text, uid, null, null);
    v_sent := v_sent || r.leader;
  end loop;

  for r in
    select p.id as admin_id
      from public.profiles p
     where p.is_admin
       and p.id <> uid
       and not (p.id = any (v_sent))
  loop
    perform private.push_notification(
      r.admin_id, 'MEMBER_ONBOARDED', '발급 계정이 활성화되었습니다',
      coalesce(private.notify_person_label(uid, r.admin_id), p_display_name)
        || '(' || coalesce(v_email, '-') || ') · 『' || coalesce(v_teams, '미배정') || '』 '
        || case v_role when 'LEADER' then '팀장' when 'MEMBER' then '팀원' else '미배정' end,
      '/team?member=' || uid::text, uid, null, null);
  end loop;
end;
$$;

-- ===========================================================================
-- 9. realtime — notifications 등재 (계약 §2 · alarm.md §5.4)
--    채널 notifications:{userId}는 이미 예약된 이름이다(src/lib/realtime/channel.ts:14).
--    RLS가 적용되므로 수신자 본인에게만 페이로드가 전달된다.
-- ===========================================================================

do $$
begin
  if not exists (
       select 1
         from pg_publication_tables
        where pubname    = 'supabase_realtime'
          and schemaname = 'public'
          and tablename  = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
