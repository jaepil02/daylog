-- 0891_push_dispatch.sql
-- 알림 INSERT → 앱 발송 라우트 POST (pg_net 비동기) (2026-08-07).
--
-- ⚠ 0890(push_subscriptions · private.push_config) 선행 필수.
--
-- ── 왜 DB에서 HTTP를 쏘나 ────────────────────────────────────────────────
-- 알림 행을 만드는 주체가 **DB 안에 있다** — private.push_notification(definer)를 부르는
-- 트리거 12개·RPC 7개가 그것이다(02_features/15 F-NTF-11). 앱 서버는 그 경로에 없으므로
-- "알림이 생겼다"는 사실을 알 방법이 DB→HTTP 말고 없다. realtime은 **구독 중인 클라이언트**
-- 에게만 닿아 탭이 닫힌 경우를 덮지 못한다(그것이 이번 작업의 출발점이다).
--
-- 설계 결정 5가지:
--  ① **본문에 알림 id만 싣는다.** 제목·본문을 그대로 실으면 알림 문안이 pg_net 큐
--     (net._http_response)와 앱 접근 로그에 이중으로 남는다. 라우트가 service role로 행을
--     다시 읽으면 되므로 전송 페이로드를 식별자 하나로 줄인다.
--  ② **실패가 INSERT를 되돌리지 않는다.** 알림 기록은 사실 원장이고 푸시는 부가 전달이다.
--     pg_net 호출이 예외를 던지면 트리거가 그것을 삼킨다 — 푸시 인프라 장애가 업무 알림
--     자체를 막으면 안 된다. pg_net은 애초에 비동기라 응답을 기다리지도 않는다.
--  ③ **설정이 비면 조용히 건너뛴다.** 로컬 개발에는 공개 URL이 없어 enabled=false가 기본이며
--     (0890), 그 상태에서 이 트리거는 아무 일도 하지 않는다. "설정 없음"은 오류가 아니다.
--  ④ **읽은 알림은 보내지 않는다.** INSERT 시점에 read_at이 채워진 행은 서버가 직접 심은
--     기록성 알림이라 지금 울릴 이유가 없다. 스누즈가 걸린 채로 만들어진 행도 같다.
--  ⑤ **AFTER INSERT 행 트리거다.** 코얼레싱 UPDATE(item_count 증가)는 발송하지 않는다 —
--     같은 사건이 반복될 때마다 OS 알림을 다시 띄우면 소음이 되고, 코얼레싱의 목적 자체가
--     "묶어서 한 번"이기 때문이다.
--
-- 재적용 안전: create extension if not exists · create or replace · drop trigger if exists.

-- ── 1. pg_net ──────────────────────────────────────────────────────────────
-- **스키마를 지정하지 않는다.** pg_net은 확장 스크립트가 자체적으로 net 스키마를 만들고
-- 함수를 거기 두므로(라이브 실측 2026-08-07 — 확장 자체는 public에 등록되지만 함수는
-- net.http_post다), with schema extensions를 붙이면 함수 위치가 기대와 어긋난다.
create extension if not exists pg_net;

-- ── 2. 디스패치 함수 ───────────────────────────────────────────────────────
create or replace function public.notifications_push_dispatch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
  v_on     boolean;
begin
  -- 설계 ④ — 이미 읽음·스누즈 상태로 태어난 행은 울릴 대상이 아니다.
  if new.read_at is not null or new.snooze_until is not null then
    return null;
  end if;

  select c.endpoint_url, c.secret, c.enabled
    into v_url, v_secret, v_on
    from private.push_config c
   where c.id = 1;

  -- 설계 ③ — 미구성은 정상 상태다.
  if v_on is not true or v_url is null or v_secret is null then
    return null;
  end if;

  -- 설계 ② — 어떤 실패도 알림 INSERT를 되돌리지 않는다.
  begin
    perform net.http_post(
      url     := v_url,
      body    := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'Authorization', 'Bearer ' || v_secret));
  exception when others then
    return null;
  end;

  return null;  -- AFTER 트리거라 반환값은 무시된다
end $$;

comment on function public.notifications_push_dispatch() is
  '알림 INSERT 시 앱 발송 라우트(/api/push/send)에 pg_net으로 알림 id만 POST한다(0891). 미읽음·비스누즈 행만 대상이며, 설정 미구성·HTTP 실패는 조용히 건너뛴다 — 푸시 전달 실패가 알림 기록을 되돌리면 안 된다';

revoke all on function public.notifications_push_dispatch() from public, anon, authenticated;

-- ── 3. 트리거 ──────────────────────────────────────────────────────────────
drop trigger if exists notifications_push_dispatch on public.notifications;
create trigger notifications_push_dispatch
  after insert on public.notifications
  for each row execute function public.notifications_push_dispatch();
