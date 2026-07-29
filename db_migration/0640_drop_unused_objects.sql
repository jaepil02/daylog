-- 0640_drop_unused_objects.sql — 미사용 DB 오브젝트 정리
--
-- 근거: 리포지토리 루트 `데이터베이스_정리.md`(2026-07-29 실측 분석).
-- 판정 기준은 실행 경로(daylog/src + 살아있는 DB 오브젝트)뿐이며, 아래 제거 대상은
-- 코드·DB 양측 참조 0건이 재검증된 것들이다.
--
-- 존치 결정(2026-07-29 사용자): created_at·updated_at 계열은 이력 관리 목적으로 전부 남긴다.
-- 따라서 데이터베이스_정리.md §3.1의 created_at 10종·teams.created_at은 이 파일에서 다루지 않는다.
--
-- 재생 유의: 0900_seed_global.sql이 app_settings.max_entries_per_slot을 INSERT 컬럼에
-- 포함하므로, 사전순 재생 시 이 파일이 0900보다 먼저 실행되면 시드가 깨진다.
-- 적용 순서의 정본은 파일명 사전순이 아니라 supabase_migrations 적용 이력이다
-- (categories.productivity_weight를 DROP한 0630과 같은 전례 — docs/05_database/10_migrations_seed.md).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) 미사용 RPC 6종 — src 호출 0건(생성 타입 정의·주석 언급뿐), PostgREST 노출면만 차지
--    · dashboard_today          참조 컬럼이 calc_efficiency_core와 완전 중복
--    · my_access_history        team_access_logs의 유일한 읽기 경로였음 → 테이블은 감사
--                               전용(write-only)으로 확정. definer 집계 3종이 계속 기록한다
--    · set_daily_schedule       코드가 같은 로직을 클라이언트에서 구현(work-schedules.ts 직접 upsert)
--    · wbs_tree / week_grid     참조 컬럼 전부 src 직접 select·사용 RPC가 커버
--    · copy_previous_slot       본문에 memo 유실 버그가 있던 미사용 복제 RPC
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.dashboard_today();
drop function if exists public.my_access_history();
drop function if exists public.set_daily_schedule(date, time, time);
drop function if exists public.wbs_tree(uuid);
drop function if exists public.week_grid(date, date);
drop function if exists public.copy_previous_slot(timestamptz);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) 미사용 컬럼 3종 — 단일 컬럼 CHECK는 컬럼과 함께 자동 소멸
-- ─────────────────────────────────────────────────────────────────────────────
-- c9f7860("무동작 스누즈 설정 제거")로 고아화 — 스누즈 실기능은 notifications.snooze_until 축.
-- 전 행 DEFAULT(5) 그대로였음. notification_settings_snooze_chk 동반 소멸.
alter table public.notification_settings drop column if exists snooze_minutes;

-- 0432에서 슬롯당 항목 상한 강제가 폐지된 잔재 — work_log_entries_limit_guard 본문에
-- 상한 로직 없음(실측). app_settings_max_entries_chk 동반 소멸.
alter table public.app_settings drop column if exists max_entries_per_slot;

-- 팀 설명 — 쓰기 UI 없음(TeamDialogs는 name만 전송), 읽기 소비 0건. 라이브 2행의 값은
-- 시드 산출물. 관련 제약 없음(teams_name_key·teams_name_len_chk·pkey뿐 — 실측).
alter table public.teams drop column if exists description;

-- 요약 생성 시각 — 매퍼까지만 배관되고 소비 0건. 표시·정렬은 created_at 축.
alter table public.ai_summaries drop column if exists generated_at;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) 아바타 기능 제거 — 업로드 UI·렌더 모두 미구현(아바타 표시는 전부 이니셜 span),
--    profiles.avatar_url 전 행 NULL, avatars 버킷 객체 0개.
-- ─────────────────────────────────────────────────────────────────────────────
-- 3-1) team_overview 반환에서 avatar_url 제거.
--      반환 타입 변경은 create or replace가 불가하므로 DROP 후 재생성한다.
--      본문은 2026-07-29 라이브 실측본(pg_get_functiondef)에서 avatar 축만 걷어낸 것이다.
drop function public.team_overview(uuid, date, date);

create function public.team_overview(p_team_id uuid, p_from date default null::date, p_to date default null::date)
 returns table(user_id uuid, display_name text, logged_slots integer, total_slots integer, log_rate numeric, score numeric, grade efficiency_grade, open_task_count integer, overdue_task_count integer, open_issue_count integer, on_leave_today boolean)
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_viewer uuid := (select auth.uid());
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 한쪽만 넘어오면 기간 의도가 불명확하다 — 둘 다 넘기거나 둘 다 생략한다.
  if (p_from is null) <> (p_to is null) then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- member_summary와 같은 상한이다. 상한이 없으면 한 번의 호출이 구성원 수만큼
  -- 임의 길이 구간을 전개한다.
  if p_from is not null and (p_from > p_to or (p_to - p_from) > 365) then
    raise exception 'efficiency.invalid_period' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (p_team_id in (select private.led_team_ids()) or (select private.is_admin())) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  insert into public.team_access_logs (viewer_id, target_user_id, scope, team_id)
  select v_viewer, tm.user_id, 'TEAM_OVERVIEW', p_team_id
  from public.team_members tm
  where tm.team_id = p_team_id
    and tm.user_id <> v_viewer;

  return query
  with mem as (
    select tm.user_id as uid, pr.display_name as dname,
           (timezone(pr.timezone, now()))::date as today
    from public.team_members tm
    join public.profiles pr on pr.id = tm.user_id
    where tm.team_id = p_team_id
  ),
  eff as (
    select m.uid, c.logged_slots as ls, c.total_slots as ts, c.log_rate as lr,
           c.score as sc, c.grade as gr
    from mem m
    cross join lateral private.calc_efficiency_core(
      m.uid,
      coalesce(p_from, date_trunc('month', m.today::timestamp)::date),
      coalesce(p_to,   m.today)
    ) c
    where c.day is null
  )
  select
    m.uid, m.dname,
    e.ls, e.ts, e.lr, e.sc, e.gr,
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'),
    -- 지연 = 마감 **시각**이 이미 지난 미완료. 오늘 마감이라도 그 시각 전이면 지연이 아니다.
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'
        and t.due_at is not null and t.due_at < now()),
    (select count(*)::int from public.task_issues i
      where i.user_id = m.uid and i.status = 'OPEN'),
    exists (select 1 from public.leaves lv
             where lv.user_id = m.uid and lv.leave_date = m.today)
  from mem m
  join eff e on e.uid = m.uid
  order by m.dname;
end;
$function$;

-- DROP 후 재생성이므로 grant를 반드시 다시 적는다(0620의 grant 누락 전례 — 0630 주석 참조).
revoke all on function public.team_overview(uuid, date, date) from public, anon;
grant execute on function public.team_overview(uuid, date, date) to authenticated, service_role;

-- 3-2) profiles.avatar_url 컬럼 제거 (구 team_overview가 유일한 DB측 참조였다 — 위에서 해소)
alter table public.profiles drop column if exists avatar_url;

-- 3-3) avatars 버킷 + storage 정책 4종 제거 (객체 0개 실측)
drop policy if exists avatars_select on storage.objects;
drop policy if exists avatars_insert on storage.objects;
drop policy if exists avatars_update on storage.objects;
drop policy if exists avatars_delete on storage.objects;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) 버킷 행 제거 — avatars + reference 잔존물 task-attachments(객체 2개 포함)
--    task-attachments는 코드 참조 0건, 이 리포지토리 마이그레이션 소유가 아님(1000 파일 헤더).
--    storage 테이블은 storage.protect_delete() 트리거가 직접 DELETE를 막는다 —
--    세션 GUC storage.allow_delete_query='true'가 공식 우회 조건이다(트리거 본문 실측).
--    2026-07-29 라이브에는 아래를 별도 트랜잭션으로 적용했다(마이그레이션 트랜잭션과 분리).
--    유의: 카탈로그 행만 지우므로 task-attachments의 blob 2개(테스트 PNG)는 백엔드에 고아로 남는다.
-- ─────────────────────────────────────────────────────────────────────────────
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'task-attachments';
delete from storage.buckets where id in ('task-attachments', 'avatars');

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) PostgREST 스키마 캐시 리로드 (DROP COLUMN·FUNCTION 반영)
-- ─────────────────────────────────────────────────────────────────────────────
notify pgrst, 'reload schema';
