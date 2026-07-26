-- 0070_mail.sql
-- mail_logs(append-only 메일 발송 이력).
-- (근거: docs/05_database/06_mail.md — 테이블 12 명세 / 07_constraints_integrity.md — ON DELETE 정책·인덱스
--  / 10_migrations_seed.md — 0070_mail.sql)
--
-- 수신 설정(mail_settings)은 이 파일이 아니라 0010_profiles_settings.sql이 만든다.
-- 인덱스((user_id, sent_on) · (sent_on))는 0110, RLS는 0210이 담당한다.

-- ---------------------------------------------------------------------------
-- mail_logs — 메일 발송 이력 (append-only)
--   발송 1건당 1행. 발송량 상한 검사·실패 통지·크론 멱등 확인의 원장이다.
--   RLS는 소유자 SELECT 정책만 두고 INSERT·UPDATE·DELETE 정책을 두지 않는다(0210) —
--   이 테이블이 전 사용자 합산 상한의 원장이라 사용자 세션 쓰기를 허용하면
--   한 사용자가 공유 상한을 고갈시킬 수 있다. 기록은 service role이 담당한다.
--   append 성격이라 updated_at을 두지 않는다.
-- ---------------------------------------------------------------------------
create table if not exists public.mail_logs (
  id            uuid        not null default gen_random_uuid(),
  -- 소유자 = 수신 대상
  user_id       uuid        not null,
  -- DAILY_REPORT(일일 리포트 크론) / ON_DEMAND(지금 보내기) / REMINDER(미기록 리마인더 크론).
  -- 공휴일 동기화 크론은 메일을 보내지 않으므로 이 enum에 값을 두지 않는다.
  kind          public.mail_kind not null,
  -- 수신자 = 가입자 본인 이메일 고정. 임의 수신자 지정 컬럼·입력 경로를 두지 않아
  -- 임의 발송 구조를 스키마에서 원천 차단한다.
  recipient     text        not null,
  -- 상태 enum을 두지 않는다 — 값이 성공·실패 둘뿐이고 실패 사유가 별도 컬럼에 있다.
  -- 재시도는 상태를 고치는 것이 아니라 새 행을 INSERT한다.
  success       boolean     not null,
  error_message text,
  -- 발송 일자(사용자 시간대 기준). 상한·크론 멱등은 일자 단위 판정이라 date 컬럼으로 인덱스를 태운다 —
  -- timestamptz에 시간대 함수를 씌워 판정하면 인덱스를 못 타고 세션 시간대에 판정이 흔들린다.
  sent_on       date        not null,
  -- 실제 발송 시각. 실패 재검증·시차 추적에 쓴다.
  created_at    timestamptz not null default now(),
  constraint mail_logs_pkey primary key (id),
  constraint mail_logs_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade
);

-- 제목을 저장하지 않는다 — kind + sent_on으로 식별한다. 제목이 kind별 템플릿에서
-- 결정론적으로 생성되고 수신자가 본인 하나라 이력 화면이 얻는 정보가 kind 이상이 아니다.
--
-- 발송량 상한은 두 층이며 둘 다 이 테이블의 이력을 근거로 판정한다
-- (사용자별 온디맨드 = (user_id, sent_on) · 전 사용자 합산 = (sent_on)).
-- 상한 소모는 claim_mail_send RPC(0530)가 조회·판정·INSERT를 묶어 원자로 처리한다.
