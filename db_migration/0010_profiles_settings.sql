-- 0010_profiles_settings.sql
-- profiles · notification_settings · mail_settings — auth.users와 1:1(공유 PK)인 개인 설정 3종.
-- (근거: docs/05_database/01_profiles_settings.md — 테이블 명세 / 07_constraints_integrity.md — CHECK·UNIQUE·FK ON DELETE)

-- auth.users는 Supabase Auth가 관리하므로 생성하지 않고 FK 대상으로만 참조한다.
-- RLS ENABLE·정책은 0210, set_updated_at 트리거 부착은 0310이 담당한다(이 파일은 컬럼만 만든다).

-- ---------------------------------------------------------------------------
-- 1. profiles — 사용자 프로필 (+ 전역 admin 판정 정본 is_admin)
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id                uuid        not null,
  display_name      text        not null,
  -- authenticated 롤은 auth.users를 직접 SELECT할 수 없어 팀 UI 표시용으로 복제한다
  email             text        not null,
  -- Storage avatars 버킷 경로 {user_id}/{filename}. 서명·공개 URL이 아니라 경로만 담는다.
  -- NULL이면 이니셜 아바타를 렌더한다.
  avatar_url        text,
  timezone          text        not null default 'Asia/Seoul',
  -- 일별 미설정일의 효율 분모 폴백 기준선(daily_work_schedules 행이 있으면 그쪽이 우선)
  work_start        time        not null default '09:00',
  work_end          time        not null default '18:00',
  -- 전역 admin 판정 정본. 변경은 profiles_admin_guard·profiles_last_admin_guard가 통제한다(0300·0310).
  is_admin          boolean     not null default false,
  -- 최초 로그인 초기 확인 완료 시각. NULL = 미완료
  onboarded_at      timestamptz,
  -- 열람 범위 고지 확인 시각(D-04의 짝). NULL = 미확인
  disclosure_ack_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint profiles_pkey primary key (id),
  -- 계정당 프로필 1개(공유 PK). 계정 삭제 시 동반 삭제한다.
  constraint profiles_id_fk foreign key (id)
    references auth.users (id) on delete cascade,
  constraint profiles_display_name_len_chk
    check (char_length(display_name) between 1 and 30),
  constraint profiles_work_range_chk
    check (work_end > work_start)
);

comment on table public.profiles is
  '사용자 프로필 — 표시명·이메일 사본·사진·시간대·개인 기본 근무시간·admin 판정·온보딩/고지 확인 시각. auth.users와 공유 PK 1:1';
comment on column public.profiles.email is
  'auth.users.email 사본(팀 UI 표시용). authenticated 롤이 auth.users를 직접 SELECT할 수 없어 복제한다';
comment on column public.profiles.avatar_url is
  'Storage avatars 버킷 경로 {user_id}/{filename}. 서명 URL은 만료되고 공개 URL은 버킷 정책에 흔들리므로 경로만 저장한다';
comment on column public.profiles.timezone is
  'IANA 시간대. 표시·경계 판정 기준이며 변경해도 저장된 절대 시각(UTC)은 재기록하지 않는다';
comment on column public.profiles.is_admin is
  '전역 admin 판정 정본. private.is_admin()이 이 컬럼만 본다 — user_role enum에 ADMIN 값을 두지 않는 근거';
comment on column public.profiles.onboarded_at is
  '최초 로그인 초기 확인 완료 시각. NULL = 미완료(auth.onboarding_required 403)';
comment on column public.profiles.disclosure_ack_at is
  '열람 범위 고지 확인 시각. 열람 감사(team_access_logs)와 함께 D-04의 사후 통제를 구성한다';

-- ---------------------------------------------------------------------------
-- 2. notification_settings — 알림 설정
--    효율 분모의 제외 축 두 개(exclusions · exclude_weekends)를 함께 소유한다.
-- ---------------------------------------------------------------------------

create table if not exists public.notification_settings (
  user_id          uuid        not null,
  enabled          boolean     not null default true,
  interval_minutes smallint    not null default 30,
  -- 제외 시간대 배열(벽시계 기준). 기본은 점심 1구간.
  exclusions       jsonb       not null default '[{"start":"12:30","end":"13:30"}]'::jsonb,
  snooze_minutes   smallint    not null default 5,
  exclude_weekends boolean     not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint notification_settings_pkey primary key (user_id),
  constraint notification_settings_user_fk foreign key (user_id)
    references auth.users (id) on delete cascade,
  -- 슬롯 경계(logged_at의 분 ∈ {0,30})와 정합을 위해 임의 주기를 두지 않는다
  constraint notification_settings_interval_chk
    check (interval_minutes in (30, 60)),
  constraint notification_settings_snooze_chk
    check (snooze_minutes between 1 and 30),
  -- 형식이 오염되면 슬롯 산출 전체가 깨지므로 배열 여부는 DB에서 방어한다.
  -- 원소 상세 검증({start, end} HH:MM)은 변이 함수의 클라이언트 검증 몫이다.
  constraint notification_settings_exclusions_array_chk
    check (jsonb_typeof(exclusions) = 'array')
);

comment on table public.notification_settings is
  '알림 설정 — 사용 여부·질의 주기·제외 시간대·스누즈·주말 제외. auth.users와 공유 PK 1:1';
comment on column public.notification_settings.exclusions is
  '제외 시간대 배열(벽시계 기준). 알림 미발송 구간이자 효율·기록률 분모에서 슬롯을 빼는 유일 경로다';
comment on column public.notification_settings.snooze_minutes is
  '스누즈 지속(분) 설정값. 스누즈 상태 자체는 저장하지 않고 클라이언트 타이머 재질의로만 처리한다';
comment on column public.notification_settings.exclude_weekends is
  '주말 제외 여부. exclusions와 함께 효율 분모의 제외 축을 이룬다';

-- ---------------------------------------------------------------------------
-- 3. mail_settings — 메일 수신 설정
-- ---------------------------------------------------------------------------

create table if not exists public.mail_settings (
  user_id              uuid        not null,
  -- 마스터 토글. false면 발송 요청 자체를 거부한다(mail.disabled 409).
  receive_enabled      boolean     not null default true,
  daily_report_enabled boolean     not null default false,
  reminder_enabled     boolean     not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint mail_settings_pkey primary key (user_id),
  constraint mail_settings_user_fk foreign key (user_id)
    references auth.users (id) on delete cascade
);

comment on table public.mail_settings is
  '메일 수신 설정 — 수신 여부(마스터)·일일 리포트·미기록 리마인더. auth.users와 공유 PK 1:1';
comment on column public.mail_settings.receive_enabled is
  '수신 마스터 토글. 일일 리포트·리마인더·온디맨드 전 경로가 이 플래그를 선행 검사한다(mail.disabled 409)';
comment on column public.mail_settings.daily_report_enabled is
  '일일 리포트 정기 발송 여부. 크론 대상 조건은 receive_enabled AND daily_report_enabled다';
comment on column public.mail_settings.reminder_enabled is
  '미기록 리마인더 수신 여부. 크론 대상 조건은 receive_enabled AND reminder_enabled다';
