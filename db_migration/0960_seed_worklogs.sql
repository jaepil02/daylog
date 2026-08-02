-- 0960_seed_worklogs.sql
--
-- ═══ 업무 기록 — work_logs 455 · work_log_entries 430 ═══
--
-- **왜 이 번호인가 — 뒤늦은 채번(2026-08-02)**
--   2026-08-02 라이브를 계정 포함 완전 초기화하고 재구축했다. 그때 쓴 SQL이 세션
--   스크래치패드에만 있어 D-01 규약에 맞춰 정식 채번했다. **라이브에는 이미 적용된
--   상태**라 기존 환경에서 재실행할 필요가 없다.
--
-- **선행**: 0900_seed_global(categories) · 0930_seed_accounts · 0950_seed_tasks
--
-- ▣ 2026-08-02 실행 후 보정을 이 파일에 통합했다
--   최초 실행 시 task_id 연결률이 24.2%로 목표(34%)에 미달했다. 원인은 관리자2가 담당
--   태스크 0개라 연결 대상이 없어서다 — 34% x (3/4 계정) ≈ 25.5%가 상한이었다.
--   그래서 §3 보정 UPDATE를 한 번 더 돌려 33.0%를 얻었다. 파일 한 번 실행으로 같은
--   결과가 나오도록 그 보정을 아래에 포함시켰다.
--
--   **결정성**: 최초 보정은 `hashtext(e.id::text)`를 썼는데 e.id가 gen_random_uuid()라
--   재실행 때 다른 행이 뽑힌다. 아래에서는 (user_id, logged_at) — work_logs의 UNIQUE 키 —
--   를 해시 입력으로 바꿔 **몇 번을 돌려도 같은 행이 선택되게** 고쳤다.
--

-- ---------------------------------------------------------------------------
-- 1. work_logs — 슬롯 생성
-- ---------------------------------------------------------------------------
insert into public.work_logs (user_id, logged_at, skipped)
select
  s.uid,
  ((s.wd + make_interval(mins => s.start_min + s.i * 30)) at time zone 'Asia/Seoul'),
  (s.bucket >= 65 and s.bucket < 69)          -- 65~68 → skipped(약 4%)
from (
  select
    u.uid,
    d.wd,
    sl.i,
    -- 자율출근: 팀원1 2026-07-23은 10:00 시작(기본 09:00)
    case when u.uid = 'c78f51a9-93b0-4291-9c7a-b9d71da4493f'::uuid
              and d.wd = '2026-07-23'::date
         then 600 else 540 end as start_min,
    abs(hashtext(u.uid::text || d.wd::text || sl.i::text)) % 100 as bucket
  from (values
      ('ee285d14-caca-469a-9931-6a7c03c235c4'::uuid),   -- 관리자
      ('50cb9820-8960-4f0c-b6a7-7ed44f4ad051'::uuid),   -- 관리자2
      ('1e04a43c-2d52-449d-ab2a-199fe29f15d5'::uuid),   -- 팀장1
      ('c78f51a9-93b0-4291-9c7a-b9d71da4493f'::uuid)    -- 팀원1
    ) as u(uid)
  cross join (
    select d::date as wd
    from generate_series('2026-07-13'::date, '2026-07-24'::date, '1 day') d
    where extract(isodow from d) < 6                     -- 평일만
  ) as d
  cross join generate_series(0, 17) as sl(i)             -- 09:00~17:30, 18슬롯
) s
where s.bucket < 69                                       -- 0~64 기록 / 65~68 skipped
  -- ── 휴가 반영 ────────────────────────────────────────────────────────────
  -- 팀원1 07-21 종일 연차 → 전 슬롯 제외
  and not (s.uid = 'c78f51a9-93b0-4291-9c7a-b9d71da4493f'::uuid
           and s.wd = '2026-07-21'::date)
  -- 팀장1 07-22 오전 반차 → 오전(i 0~7 = 09:00~12:30) 제외
  and not (s.uid = '1e04a43c-2d52-449d-ab2a-199fe29f15d5'::uuid
           and s.wd = '2026-07-22'::date and s.i < 8)
  -- 팀원1 07-24 오후 반차 → 오후(i 8~17 = 13:00~17:30) 제외
  and not (s.uid = 'c78f51a9-93b0-4291-9c7a-b9d71da4493f'::uuid
           and s.wd = '2026-07-24'::date and s.i >= 8);

-- ---------------------------------------------------------------------------
-- 2. work_log_entries — 기록된 슬롯에 1개씩
--    ※ skipped 슬롯은 제외(work_log_entries_limit_guard)
-- ---------------------------------------------------------------------------
insert into public.work_log_entries
  (work_log_id, user_id, category_id, task_id, memo, sort_order)
select
  wl.id,
  wl.user_id,
  -- 카테고리 분포
  case
    when e.cat_bucket < 77 then (select id from public.categories where name = '일반 업무')
    when e.cat_bucket < 85 then (select id from public.categories where name = '학습')
    when e.cat_bucket < 92 then (select id from public.categories where name = '회의')
    when e.cat_bucket < 99 then (select id from public.categories where name = '기타')
    else                       (select id from public.categories where name = '기념일')
  end,
  -- task 연결 34% — 반드시 **본인이 담당한 DONE·IN_PROGRESS 태스크**만
  -- (복합 FK (user_id, task_id) 준수 + auto_start_task 무영향)
  case when e.task_bucket < 34 then e.picked_task else null end,
  -- 메모는 회의·학습에만(전체의 약 15%)
  case
    when e.cat_bucket >= 85 and e.cat_bucket < 92 then '팀 동기화 미팅'
    when e.cat_bucket >= 77 and e.cat_bucket < 85 then '문서·레퍼런스 학습'
    else null
  end,
  0
from public.work_logs wl
cross join lateral (
  select
    abs(hashtext(wl.user_id::text || wl.logged_at::text || 'cat')) % 100  as cat_bucket,
    abs(hashtext(wl.user_id::text || wl.logged_at::text || 'task')) % 100 as task_bucket,
    (
      -- 담당자별 DONE·IN_PROGRESS 태스크 풀에서 결정적으로 1개 선택
      select t.id
      from public.tasks t
      where t.user_id = wl.user_id
        and t.status in ('DONE', 'IN_PROGRESS')
      order by (abs(hashtext(wl.logged_at::text || t.id::text)))
      limit 1
    ) as picked_task
) e
where wl.skipped = false;

-- ---------------------------------------------------------------------------
-- 3. 방어: auto_start_task가 상태를 바꾸지 않았는지 확인하고 원복
--    (task 연결을 DONE·IN_PROGRESS로 제한했으므로 정상적으로는 0행이 갱신된다)
-- ---------------------------------------------------------------------------
update public.tasks set status = 'TODO'
 where id in ('a1000005-0000-4000-8000-000000000005',   -- 주간 보고 자동화 검토
              'a1000006-0000-4000-8000-000000000006',   -- 위젯 QA 체크리스트
              'a100000a-0000-4000-8000-00000000000a',   -- 성능 프로파일링
              'a100000b-0000-4000-8000-00000000000b')   -- 드로어 접근성 검증
   and status <> 'TODO';

update public.tasks set status = 'BACKLOG'
 where id = 'a1000007-0000-4000-8000-000000000007'      -- 보안 점검 백로그
   and status <> 'BACKLOG';


-- ---------------------------------------------------------------------------
-- 4. task_id 연결률 보정 — 24.2% → 33.0%
--    담당 태스크가 있는 계정(관리자·팀장1·팀원1)의 미연결 엔트리 중 17%를 추가 연결한다.
--    해시 입력이 (user_id, logged_at)이라 재실행해도 같은 행이 선택된다(결정적).
--    연결 대상을 DONE·IN_PROGRESS로 한정해 auto_start_task가 상태를 바꾸지 않는다.
-- ---------------------------------------------------------------------------
update public.work_log_entries e
set task_id = (
      select t.id from public.tasks t
       where t.user_id = e.user_id and t.status in ('DONE', 'IN_PROGRESS')
       order by abs(hashtext(w.logged_at::text || t.id::text))
       limit 1)
from public.work_logs w
where w.id = e.work_log_id
  and e.task_id is null
  and exists (select 1 from public.tasks t
               where t.user_id = e.user_id and t.status in ('DONE', 'IN_PROGRESS'))
  and abs(hashtext(e.user_id::text || w.logged_at::text || 'fill')) % 100 < 17;


-- ---------------------------------------------------------------------------
-- 검증
--   select count(*) filter (where not skipped), count(*) filter (where skipped)
--     from work_logs;                                       -- 기대 430 · 25
--   select round(100.0*count(task_id)/count(*),1) from work_log_entries;  -- 기대 33 부근
--   select status, count(*) from tasks group by status;     -- 기대 DONE 7·IN_PROGRESS 2·TODO 4·BACKLOG 1
-- ---------------------------------------------------------------------------
