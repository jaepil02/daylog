-- 0860_sys_admin_includes_admin.sql
-- **sys_admin ⊃ admin** — 시스템 관리자를 운영 관리자의 상위 집합으로 재정의한다 (2026-08-06).
--
-- ⚠ 이 파일은 0840이 세운 "두 축은 서로 다른 일을 한다"는 해석을 **개정한다.**
--   0840·0850·1030은 수정하지 않는다(기존 파일 불변 규약) — 이 파일이 뒤에 와서 재정의한다.
--
-- ── 사용자 확정 요구(2026-08-06) ────────────────────────────────────────────
--   sys_admin은 admin 권한을 **전부** 포함하는 최상위 권한이다.
--   sys_admin과 admin의 차이는 **정확히 두 가지**뿐이다:
--     ① 버그 리포트 해결 처리 — sys_admin만
--     ② admin 계정 관리(is_admin·is_sys_admin 부여·회수) — sys_admin만
--   그 밖의 admin 능력(팀·프로젝트·카테고리·회사 정책·타임시트·직원 관리 등)은
--   sys_admin도 전부 가진다.
--
-- ── 어디서 포함관계를 구현하나 — private.is_admin() 한 곳 ──────────────────
--   실측(2026-08-06 pg_policies 전수): admin 축을 보는 **RLS 정책 37건이 전부**
--   `private.is_admin()`을 경유한다. is_admin **컬럼**을 직접 보는 정책은 0건이다.
--   헬퍼(can_author_project · can_write_project · is_my_member)와 RPC·트리거 가드
--   (handover_user · reassign_task · tasks_column_guard · projects_column_guard ·
--    task_issues_guard · team_overview · project_workload · log_document_access ·
--    request_document_review · review_document_version)도 같은 함수를 경유한다.
--   그래서 **이 함수 하나만 넓히면 admin 권한 전체가 sys_admin에게 열린다** —
--   정책 37건을 개별 재작성하면 누락 하나가 조용한 구멍이 되므로 그렇게 하지 않는다.
--
--   ①(버그리포트)은 이 변경의 영향을 받지 않는다: bug_reports_select(0810)와
--   update_bug_report_status·bug_reports_column_guard(0820)는 `private.is_sys_admin()`을
--   보므로 admin은 여전히 남의 리포트를 못 읽고 상태 전이도 못 한다. 실측으로 확인한다(§5).
--
-- ── ②를 강제하는 곳 — 두 가드의 축을 sys_admin으로 되돌린다 ────────────────
--   0840은 profiles_is_sys_admin_guard의 축을 sys_admin → admin으로 옮겼다. 근거는
--   "상호배타 아래서 sys_admin 0명이면 첫 부여가 불가능해 교착"이었다. 그 논거는
--   **부트스트랩 문제이지 권한 설계가 아니고**, 실제 부트스트랩은 이미 마이그레이션
--   (1030·1040)이 auth.uid() IS NULL 우회구로 해결하고 있다. 요구 ②를 지키려면
--   두 가드 모두 sys_admin 축이어야 한다 — 그러지 않으면 admin이 admin을 발급할 수 있다.
--
--   교착 방지는 축 이관이 아니라 **마지막 sys_admin 보호**(§4)로 푼다. 우회구
--   (auth.uid() IS NULL — 마이그레이션·service role)는 0840·0300과 동일하게 유지하므로
--   최악의 경우에도 운영자가 SQL로 복구할 수 있다.
--
-- ── 상호배타 CHECK(profiles_admin_axes_exclusive_chk)를 **유지하는** 이유 ───
--   제거해야 할 실측 근거를 찾지 못했다. 포함관계는 **권한 판정 코드**가 표현하고
--   (is_admin() = is_admin OR is_sys_admin), 데이터는 "한 사람의 등급은 하나"로 두는 편이
--   목록·집계(예: listAccounts의 adminOnly 필터, 마지막 관리자 계수)를 단순하게 유지한다.
--   두 컬럼이 동시에 true인 상태를 허용하면 "admin 목록"에 sys_admin이 섞이는지가
--   호출부마다 갈리는데, 지금 그 결정을 강제할 필요가 없다.
--
-- 재적용 안전: 전부 create or replace · 트리거는 drop if exists 선행 · 데이터 변경 없음.

-- ===========================================================================
-- 1. private.is_admin() — 포함관계의 단일 구현 지점
--    0210 원본은 `p.is_admin`만 봤다. 여기에 `or p.is_sys_admin`을 더한다.
--    같은 행(profiles PK 조회)의 컬럼 하나를 더 읽을 뿐이라 계획·비용은 그대로다.
-- ===========================================================================

create or replace function private.is_admin()
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and (p.is_admin or p.is_sys_admin));
$$;

comment on function private.is_admin() is
  '운영 관리자 권한 보유 여부 — sys_admin은 admin의 상위 집합이므로 is_admin OR is_sys_admin이다(0860). admin 축 RLS·헬퍼·RPC 전체가 이 함수를 경유하므로 포함관계는 여기 한 곳에서만 정의된다.';

revoke all on function private.is_admin() from public, anon, authenticated;

-- ===========================================================================
-- 2. profiles_admin_guard — is_admin 부여·회수를 **sys_admin 전용**으로 좁힌다
--    0300 원본은 `private.is_admin()`이었다. §1로 그 함수가 넓어졌으므로 그대로 두면
--    admin이 admin을 발급할 수 있고(요구 ② 위반), 게다가 sys_admin까지 자동 통과해
--    "누가 admin을 만드는가"가 흐려진다. 축을 명시적으로 is_sys_admin으로 고정한다.
--
--    에러 코드를 team.not_admin → **team.not_sys_admin**으로 바꾼다. 요구하는 권한이
--    sys_admin이므로 종전 코드는 사실과 어긋난다("관리자인데 관리자 권한이 없다"는 문안이
--    나온다 — 09_glossary/02_error_codes.md가 bug_report.not_sys_admin을 가른 것과 같은 이유).
--    team.not_sys_admin은 2026-08-06 신설된 등재 코드이며 앱 매핑
--    (managers/route.ts SEED_ERROR_TEXT)이 이미 문안을 갖고 있다.
--
--    분기 순서는 0300·0840판과 같다: ① 값 무변화 통과 ② auth.uid() NULL 우회구
--    (마이그레이션·service role — 계정 발급 INSERT 이후 경로와 복구 경로) ③ sys_admin만 허용.
-- ===========================================================================

create or replace function public.profiles_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if not (select private.is_sys_admin()) then
    raise exception 'team.not_sys_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.profiles_admin_guard() is
  'profiles.is_admin 부여·회수를 sys_admin 세션으로 한정한다(0860 개정 — admin 계정 관리는 sys_admin 전용). auth.uid() NULL 경로는 우회구다.';

revoke all on function public.profiles_admin_guard() from public, anon, authenticated;

drop trigger if exists profiles_admin_guard on public.profiles;
create trigger profiles_admin_guard
  before update of is_admin on public.profiles
  for each row execute function public.profiles_admin_guard();

-- ===========================================================================
-- 3. profiles_is_sys_admin_guard — 축을 sys_admin으로 되돌린다
--    0840이 admin으로 옮겼던 축(위 머리말의 근거 참조)을 요구 ②에 맞춰 복원한다.
--    §1로 private.is_admin()이 넓어졌으므로 0840판을 그대로 두면 admin이 sys_admin을
--    발급할 수 있다 — 계정 계층(sys_admin → admin → 팀장·팀원)이 뒤집힌다.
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
    raise exception 'team.not_sys_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.profiles_is_sys_admin_guard() is
  'profiles.is_sys_admin 부여·회수를 sys_admin 세션으로 한정한다(0860 개정 — 0840이 admin으로 옮겼던 축을 복원). 마지막 sys_admin 회수는 profiles_last_sys_admin_guard가 따로 막는다. auth.uid() NULL 경로는 우회구다.';

revoke all on function public.profiles_is_sys_admin_guard() from public, anon, authenticated;

drop trigger if exists profiles_is_sys_admin_guard on public.profiles;
create trigger profiles_is_sys_admin_guard
  before update of is_sys_admin on public.profiles
  for each row execute function public.profiles_is_sys_admin_guard();

-- ===========================================================================
-- 4. 잠금 방지 — 두 개의 "마지막 한 명" 가드
--
--  4-1. profiles_last_sys_admin_guard **[신설]**
--       §2·§3으로 두 축의 부여 권한이 모두 sys_admin에게 모였다. sys_admin이 0명이 되면
--       앱 경로로는 아무도 admin·sys_admin을 만들 수 없어 계정 계층이 영구 잠긴다
--       (복구는 SQL 우회구뿐이다). 마지막 한 명의 회수를 막아 그 상태에 도달하지 않게 한다.
--       인수인계는 가능하다 — 새 sys_admin을 먼저 부여하면 계수가 2가 되어 회수가 열린다.
--       profiles_last_admin_guard(0300)와 같은 구조·같은 우회구를 쓴다.
--       에러 코드는 기존 team.last_admin_protected를 재사용한다 — 보호 대상이 "마지막
--       최상위 관리자"로 같고, 코드를 새로 만들면 앱 매핑이 없는 미등재 코드가 하나 더 는다.
--
--  4-2. profiles_last_admin_guard **[개정]**
--       0300판은 `is_admin` 계수만 봤다. 포함관계 도입 후 그 계수는 보호하려는 불변식과
--       어긋난다 — 지키려는 것은 "is_admin 컬럼이 하나 이상"이 아니라 **"운영 권한을 가진
--       계정이 하나 이상"** 이고, sys_admin이 그 권한을 전부 갖기 때문이다. 계수를
--       `is_admin or is_sys_admin`으로 넓힌다. 결과적으로 sys_admin이 존재하면 마지막
--       admin의 강등이 허용되는데, 그 상태에서도 팀·프로젝트·정책 관리는 sys_admin이
--       그대로 수행할 수 있으므로 잠금이 아니다.
--       (앱 표면인 api/admin/deactivate/route.ts의 자체 검사는 여전히 is_admin 계수만
--        보므로 더 엄격하다 — 이 가드가 느슨해져도 그 경로의 동작은 바뀌지 않는다.)
-- ===========================================================================

create or replace function public.profiles_last_sys_admin_guard()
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

  if old.is_sys_admin and not new.is_sys_admin then
    if (select count(*) from public.profiles p where p.is_sys_admin) <= 1 then
      raise exception 'team.last_admin_protected' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

comment on function public.profiles_last_sys_admin_guard() is
  '마지막 시스템 관리자의 is_sys_admin 회수를 막는다(0860 신설) — sys_admin 0명은 admin·sys_admin 발급 경로의 영구 잠금이다. auth.uid() NULL 경로는 우회구다.';

revoke all on function public.profiles_last_sys_admin_guard() from public, anon, authenticated;

drop trigger if exists profiles_last_sys_admin_guard on public.profiles;
create trigger profiles_last_sys_admin_guard
  before update of is_sys_admin on public.profiles
  for each row execute function public.profiles_last_sys_admin_guard();

create or replace function public.profiles_last_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if old.is_admin and not new.is_admin then
    if (select count(*) from public.profiles p
         where p.is_admin or p.is_sys_admin) <= 1 then
      raise exception 'team.last_admin_protected' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

comment on function public.profiles_last_admin_guard() is
  '운영 권한 보유자가 0명이 되는 is_admin 회수를 막는다(0860 개정 — 계수를 is_admin OR is_sys_admin으로 넓혔다: sys_admin이 admin 권한을 전부 포함하므로 sys_admin이 남으면 잠금이 아니다). auth.uid() NULL 경로는 우회구다.';

revoke all on function public.profiles_last_admin_guard() from public, anon, authenticated;

-- ===========================================================================
-- 5. private.notify_person_label — 열람 축을 포함관계에 맞춘다
--    이 함수만 is_admin **컬럼**을 직접 본다(실측: pg_proc 전수에서 private.is_admin()을
--    경유하지 않는 유일한 권한 판정 지점). 두 분기 모두 넓힌다:
--      · **뷰어 분기** — admin은 알림 본문에서 모든 사람의 실명을 본다. sys_admin은
--        profiles_select(0850)로 이미 전 직원 프로필을 읽을 수 있으므로, 여기만 좁으면
--        "프로필 화면에는 이름이 보이는데 알림에는 '팀원'으로 뜨는" 불일치가 생긴다.
--      · **대상 분기** — 일반 뷰어에게 admin이 '관리자'로 표기된다. sys_admin은 그보다
--        상위이므로 같은 표기를 쓴다(별도 표기를 만들면 조직도에 없는 등급이 노출된다).
--
--    ⚠ **알림 수신자 목록은 이 파일이 바꾸지 않는다.** complete_onboarding ·
--      assign_project_member · remove_project_member의 `where pr.is_admin` 팬아웃은
--      "누가 무엇을 할 수 있는가"가 아니라 "누구에게 알릴 것인가"라 권한 포함관계의
--      대상이 아니다. sys_admin에게도 운영 알림을 보낼지는 제품 판단이므로 별도 결정에 맡긴다.
-- ===========================================================================

create or replace function private.notify_person_label(p_person uuid, p_viewer uuid)
returns text
language sql
stable security definer
set search_path = ''
as $$
  select case
    when p_person is null then null
    when exists (select 1 from public.profiles v
                  where v.id = p_viewer and (v.is_admin or v.is_sys_admin))
      or exists (select 1
                   from public.team_members a
                   join public.team_members b on b.team_id = a.team_id
                  where a.user_id = p_person
                    and b.user_id = p_viewer)
      then coalesce((select x.display_name from public.profiles x where x.id = p_person), '알 수 없음')
    when (select x.is_admin or x.is_sys_admin from public.profiles x where x.id = p_person) then '관리자'
    when exists (select 1 from public.team_members tm
                  where tm.user_id = p_person and tm.role = 'LEADER') then '팀장'
    else '팀원'
  end;
$$;

comment on function private.notify_person_label(uuid, uuid) is
  '알림 본문의 인물 표기 — 뷰어가 관리자(is_admin OR is_sys_admin)거나 같은 팀이면 실명, 아니면 등급 표기(0860: sys_admin을 admin과 같은 축으로 포함).';

revoke all on function private.notify_person_label(uuid, uuid) from public, anon, authenticated;

-- ===========================================================================
-- 6. 적용 결과 로그 — 실측 근거로 남긴다
-- ===========================================================================

do $$
declare
  v_admin integer;
  v_sys   integer;
  v_both  integer;
begin
  select count(*) into v_admin from public.profiles where is_admin;
  select count(*) into v_sys   from public.profiles where is_sys_admin;
  select count(*) into v_both  from public.profiles where is_admin and is_sys_admin;
  raise notice '0860: is_admin % 명 · is_sys_admin % 명 · 겸임 % 명(상호배타 CHECK 유지이므로 0이어야 한다)',
    v_admin, v_sys, v_both;
  if v_sys = 0 then
    raise notice '0860: ⚠ sys_admin이 0명이다 — is_admin·is_sys_admin 부여가 앱 경로로는 불가능하다(SQL 우회구로만 복구 가능).';
  end if;
end $$;
