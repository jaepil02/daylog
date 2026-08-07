-- 0890_push_subscriptions.sql
-- Web Push 구독 보관 + 발송 설정 (2026-08-07).
--
-- 배경: 알림 전달이 realtime 구독 하나뿐이라 **브라우저 탭이 닫히면 아무것도 오지 않았다.**
-- 사용자 확정(2026-08-07): 남·시스템이 만든 알림은 탭이 닫혀 있어도 OS 알림으로 뜬다.
-- 그 전제가 브라우저 푸시 구독(endpoint + 키 2종)의 서버 보관이다.
--
-- ⚠ 이 파일은 테이블·RLS·설정만 만든다. pg_net 발송 트리거는 0891이 맡는다
--   (0700→0710 선례 — 테이블과 정책·발화를 파일로 나눈다).
--
-- 설계 결정 5가지:
--  ① **endpoint가 전역 UNIQUE다.** 푸시 서비스가 발급하는 endpoint는 (브라우저 설치 × 사이트)
--     단위로 유일하다. 한 브라우저에서 A가 로그아웃하고 B가 로그인하면 **같은 endpoint가 B에게
--     재등록**돼야 하며, UNIQUE + upsert가 그 이관을 한 문장으로 처리한다. user_id와의 복합키로
--     두면 같은 endpoint에 두 사용자 행이 남아 A에게 B의 알림이 간다.
--  ② **구독은 사용자 소유 자원이다** — RLS는 본인 행만 열고, 발송 경로(service role)는 정책을
--     우회한다. 남의 endpoint를 읽으면 그 사람에게 임의 푸시를 보낼 수 있으므로 조회 축을
--     본인으로 못박는 것이 이 테이블의 보안 논증 전부다.
--  ③ **키 2종(p256dh·auth)은 평문으로 둔다.** 이것은 비밀번호가 아니라 그 브라우저로 보내는
--     메시지를 암호화하기 위한 공개 파라미터이며, 유출 시 위험은 endpoint 유출과 같다
--     (임의 푸시 발송) — 그 위험은 ②의 RLS가 막는다. 별도 암호화 축을 만들지 않는다.
--  ④ **만료 구독은 발송 시점에 정리한다.** 푸시 서비스가 404·410을 주면 그 구독은 죽은 것이라
--     발송 라우트가 즉시 삭제한다. 여기서 TTL·크론 정리를 두지 않는 이유는, 죽은 구독을 아는
--     유일한 시점이 발송 응답이기 때문이다.
--  ⑤ **발송 설정을 private 스키마 단일 행에 둔다.** 트리거(0891)가 앱 URL과 공유 시크릿을
--     읽어야 하는데, 이 값은 환경마다 다르고 사용자에게 보일 이유가 없다. public에 두면
--     RLS를 또 설계해야 하고 실수로 열릴 표면이 하나 는다 — private 스키마는 authenticated에
--     USAGE 자체가 없다(0200 규약).
--
-- 재적용 안전: create table if not exists · drop policy if exists 선행 · 설정은 on conflict do nothing.

-- ── 1. push_subscriptions ──────────────────────────────────────────────────
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  -- 푸시 서비스(FCM·Mozilla·WNS) endpoint. 설계 ①에 따라 전역 유일하다.
  endpoint   text not null,
  -- 메시지 암호화용 공개 파라미터 2종(설계 ③). 브라우저 PushSubscription.getKey()가 준다.
  p256dh     text not null,
  auth       text not null,
  -- 어느 기기·브라우저인지 사용자가 알아볼 단서. 진단용이며 판정에 쓰지 않는다.
  user_agent text,
  created_at timestamptz not null default now(),
  -- 마지막으로 이 구독에 발송이 성공한 시각. 죽은 구독 추적의 보조 축이다.
  last_used_at timestamptz,
  constraint push_subscriptions_endpoint_uniq unique (endpoint)
);

comment on table public.push_subscriptions is
  'Web Push 구독(2026-08-07) — 브라우저 탭이 닫혀 있어도 OS 알림을 보내기 위한 endpoint·암호화 키. endpoint는 전역 UNIQUE라 같은 브라우저의 계정 전환이 upsert 한 문장으로 이관된다. 읽기·쓰기는 본인 행만이며 발송은 service role이 정책을 우회해 수행한다';
comment on column public.push_subscriptions.endpoint is
  '푸시 서비스 endpoint. 전역 UNIQUE — (브라우저 설치 × 사이트) 단위로 유일한 값이다';
comment on column public.push_subscriptions.p256dh is
  '메시지 암호화 공개키(비밀번호가 아니다). 유출 위험은 endpoint와 동급이며 RLS가 조회를 본인으로 막는다';

-- 발송 대상 조회 축 — "이 사용자의 구독 전부"가 유일한 읽기 패턴이다.
create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

-- ── 2. RLS — 본인 행만(설계 ②) ─────────────────────────────────────────────
alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 구독 등록은 브라우저가 직접 한다 — 위조 방지는 user_id = 본인 강제 하나로 충분하다
-- (남의 id로 심어도 그 사람에게 가는 알림을 내 브라우저가 받게 될 뿐인데, 그것을 막는 것이
--  이 조건이다).
drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- 계정 전환 시 같은 endpoint 행의 user_id를 새 사용자로 넘기는 upsert 경로(설계 ①).
-- USING을 본인으로 좁히면 **이관 자체가 막힌다**(직전 소유자가 남이라서) — 그래서 USING은
-- 열고 WITH CHECK로 "결과가 내 행"만 강제한다. 남의 구독을 훔쳐 갈 수는 없다: 이관하려면
-- endpoint를 알아야 하는데 그 값은 자기 브라우저가 발급받은 것뿐이다.
drop policy if exists push_subscriptions_update on public.push_subscriptions;
create policy push_subscriptions_update on public.push_subscriptions
  for update to authenticated
  using (true)
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ── 3. private.push_config — 발송 설정 단일 행(설계 ⑤) ─────────────────────
create table if not exists private.push_config (
  id           smallint primary key default 1,
  -- 앱의 발송 라우트 절대 URL. 예: https://daylog.example.com/api/push/send
  endpoint_url text,
  -- 그 라우트의 Authorization: Bearer 값(PUSH_DISPATCH_SECRET과 같은 값)
  secret       text,
  -- 둘 다 채워지고 이 값이 true일 때만 0891 트리거가 실제로 POST한다.
  enabled      boolean not null default false,
  updated_at   timestamptz not null default now(),
  constraint push_config_singleton_chk check (id = 1)
);

comment on table private.push_config is
  'Web Push 발송 설정(0890) — 0891 디스패치 트리거가 읽는 앱 URL·공유 시크릿. private 스키마라 authenticated에 USAGE가 없어 사용자에게 노출되지 않는다. 값이 비어 있거나 enabled=false면 발송을 건너뛴다(로컬 개발 기본값)';

insert into private.push_config (id, enabled)
values (1, false)
on conflict (id) do nothing;

revoke all on table private.push_config from public, anon, authenticated;
