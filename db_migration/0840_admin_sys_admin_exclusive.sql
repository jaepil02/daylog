-- 0840_admin_sys_admin_exclusive.sql
-- 운영 관리자(is_admin)와 시스템 관리자(is_sys_admin)를 **상호배타**로 분리한다 (2026-08-06).
--
-- ⚠ 이 파일은 0800이 세운 sys_admin 축의 **부여 규칙을 개정한다.** 0800·1030은 수정하지 않는다
--   (기존 파일 불변 규약) — 이 파일이 뒤에 와서 가드를 재정의하고 데이터를 정리한다.
--
-- ── 무엇을 바꾸나 ────────────────────────────────────────────────────────
--  ① 한 사람이 두 축을 동시에 가질 수 없다 — CHECK로 강제한다.
--  ② 그래서 1030이 admin에게 준 is_sys_admin을 **회수한다**(제약을 걸기 전에 정리해야
--     기존 행이 CHECK를 위반하지 않는다).
--  ③ **부여 권한 축을 sys_admin → admin으로 옮긴다.** 0800의 가드는 "sys_admin만
--     is_sys_admin을 바꾼다"였는데, 상호배타 아래에서는 그 규칙이 **교착**이 된다:
--     sys_admin이 0명이면 아무도 첫 sys_admin을 만들 수 없고, admin은 정의상
--     sys_admin이 될 수 없어 스스로 부트스트랩할 수도 없다.
--     계정 발급·역할 변경이 원래 admin의 일이므로(0210 profiles_update = 본인 OR admin)
--     부여·회수도 같은 손에 둔다. 자기 상향 차단은 그대로 유지된다 —
--     admin은 자기 자신에게 sys_admin을 줄 수 없다(CHECK가 막는다).
--
-- ── 두 축의 성격 (문서화) ────────────────────────────────────────────────
--  · is_admin      = 운영 관리자. 계정 발급·팀·프로젝트·카테고리·회사 정책·타임시트.
--                    조직 축에서 **전역**이며 팀에 소속되지 않아도 된다.
--  · is_sys_admin  = 시스템 관리자. **버그리포트 처리 하나뿐**이다.
--                    조직 축에서는 일반 구성원이라 **팀장(LEADER)·팀원(MEMBER)으로
--                    배정될 수 있고 배정되어야 한다** — team_members.role은 이 컬럼과
--                    독립이므로 별도 DDL이 필요 없다(0020 team_members 그대로).
--                    화면 역할 승격(useTeamRole)도 is_admin만 보므로 sys_admin은
--                    조직 화면에서 자기 팀 역할 그대로 동작한다.
--
-- ── 이 파일이 **하지 않는** 것과 근거 ───────────────────────────────────
--  · **첫 sys_admin 지정** — 누구를 지정할지는 제품 운영 판단이라 마이그레이션이 정하지
--    않는다. admin이 직원 관리 화면에서 부여한다. 그때까지 sys_admin은 0명이고,
--    그 상태에서 접수 알림은 아무에게도 가지 않으며 상태 전이 RPC는 전원 거부된다
--    (bug_report.not_sys_admin) — 제보 작성·본인 조회는 그대로 동작한다.
--  · **is_admin 쪽 가드(profiles_admin_guard) 개정** — 그쪽 규칙(admin만 admin을 준다)은
--    상호배타와 충돌하지 않는다. sys_admin인 사람을 admin으로 올리려는 시도는 CHECK가
--    23514로 막으며, 앱은 그 코드를 문안으로 정제한다.
--  · **회수 시 정합 정리** — is_sys_admin을 잃은 사람이 처리한 과거 리포트의
--    resolver_id는 그대로 둔다. 처리 이력은 당시 사실이고 권한 변경이 과거를 바꾸지 않는다.
--
-- 재적용 안전: UPDATE는 멱등(WHERE로 대상 한정) · 제약은 존재 검사 후 추가 ·
--   함수는 create or replace · 트리거는 drop if exists 선행.

-- ===========================================================================
-- 1. 두 축을 동시에 가진 행 정리 — 제약을 걸기 전에 해야 한다
--    1030이 전 is_admin에게 is_sys_admin을 줬으므로 실제 대상이 존재한다.
--    **is_admin을 남기고 is_sys_admin을 회수한다** — 운영 관리자의 기존 권한(계정·팀·정책)을
--    끊는 쪽이 훨씬 파괴적이기 때문이다. 버그리포트 처리자는 다시 지정하면 된다.
-- ===========================================================================

update public.profiles
   set is_sys_admin = false
 where is_admin
   and is_sys_admin;

-- ===========================================================================
-- 2. 상호배타 CHECK
--    트리거가 아니라 CHECK인 이유: 판정이 같은 행의 두 컬럼만 보므로 표현식으로 끝난다.
--    CHECK는 INSERT·UPDATE 모든 경로(앱·RPC·service role·마이그레이션)에 예외 없이 걸린다 —
--    트리거 가드는 우회구(auth.uid() NULL)를 갖지만 이 규칙에는 우회구를 두지 않는다.
-- ===========================================================================

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'profiles_admin_axes_exclusive_chk'
                    and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles
      add constraint profiles_admin_axes_exclusive_chk
      check (not (is_admin and is_sys_admin));
  end if;
end $$;

comment on constraint profiles_admin_axes_exclusive_chk on public.profiles is
  '운영 관리자(is_admin)와 시스템 관리자(is_sys_admin)는 상호배타다 — 한 사람이 둘을 겸하지 않는다(2026-08-06 D-34).';

-- ===========================================================================
-- 3. 부여 권한 축 이관 — profiles_is_sys_admin_guard 재정의
--    0800판은 `private.is_sys_admin()`을 요구했다. 상호배타 아래에서 그 규칙은
--    첫 부여를 영원히 막으므로 `private.is_admin()`으로 바꾼다.
--
--    분기 순서는 0800판과 같다:
--      ① 값이 그대로면 통과(BEFORE UPDATE OF는 컬럼이 UPDATE 목록에 있기만 해도 발화)
--      ② auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role Route Handler) 우회구 —
--         계정 발급 API가 초대 시점에 sys_admin을 지정하는 경로가 여기를 탄다
--      ③ 그 외에는 admin 세션만 변경할 수 있다
--
--    자기 상향은 여전히 불가능하다 — admin이 자기 행의 is_sys_admin을 켜면 §2의 CHECK가
--    23514로 거부하고, admin이 아닌 사람은 이 가드 ③에서 거부된다.
--
--    에러 코드는 bug_report.not_sys_admin에서 **team.not_admin으로 바꾼다** — 이제 요구하는
--    권한이 admin이라 종전 코드가 사실과 어긋난다. team.not_admin은 기존에 쓰이던 코드다.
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

  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.profiles_is_sys_admin_guard() is
  'profiles.is_sys_admin 부여·회수를 admin 세션으로 한정한다(0840 개정 — 상호배타 도입으로 축을 sys_admin에서 admin으로 이관). 자기 상향은 profiles_admin_axes_exclusive_chk가 막는다. auth.uid() NULL 경로는 우회구다.';

revoke all on function public.profiles_is_sys_admin_guard() from public, anon, authenticated;

drop trigger if exists profiles_is_sys_admin_guard on public.profiles;
create trigger profiles_is_sys_admin_guard
  before update of is_sys_admin on public.profiles
  for each row execute function public.profiles_is_sys_admin_guard();

-- ===========================================================================
-- 4. 적용 결과 로그 — 실측 근거로 남긴다
-- ===========================================================================

do $$
declare
  v_admin     integer;
  v_sys       integer;
  v_both      integer;
begin
  select count(*) into v_admin from public.profiles where is_admin;
  select count(*) into v_sys   from public.profiles where is_sys_admin;
  select count(*) into v_both  from public.profiles where is_admin and is_sys_admin;
  raise notice '0840: is_admin % 명 · is_sys_admin % 명 · 겸임 % 명(0이어야 한다)',
    v_admin, v_sys, v_both;
end $$;
