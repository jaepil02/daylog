-- ═══════════════════════════════════════════════════════════════════════════════════
-- 0660 — 이슈 승격 계보 추적: 이 태스크가 **맨 처음 어느 태스크에서** 시작됐는지
-- ═══════════════════════════════════════════════════════════════════════════════════
--
-- 배경(2026-07-30 사용자 요청): 이슈를 태스크로 승격하고, 그 태스크에서 또 이슈를 내고,
--   다시 승격하는 사슬이 실제로 생긴다. 실측(notifications/task_issues 조회)에서 이미
--   4단 사슬이 있었다:
--     testtest ──이슈──▶ test ──이슈──▶ 테스트 이슈 ──이슈──▶ 테스트 이슈2차
--   그런데 화면에는 각 태스크가 서로 무관한 태스크로만 보였다. 승격으로 만들어진 태스크에
--   출처가 남지 않았기 때문이다.
--
-- **컬럼을 추가하지 않는 근거**
--   사슬은 이미 task_issues(task_id, promoted_task_id)에 온전히 적혀 있다. 승격은
--   promote_issue_to_task가 promoted_task_id를 채우는 것으로 완결되므로
--   `task_issues.promoted_task_id = 대상`인 행의 task_id가 곧 그 태스크의 출처다.
--   origin_task_id 같은 비정규화 컬럼을 두면 같은 사실이 두 곳에 적히고, 승격 취소·
--   태스크 삭제 때 둘을 함께 맞춰야 한다(어긋나면 계보가 거짓을 말한다).
--   그래서 저장은 그대로 두고 **읽는 함수만** 추가한다.
--
-- PostgREST로 재귀 조회는 표현할 수 없어(임베드는 고정 깊이) RPC로 둔다 — 프로젝트의
-- 집계·재귀 조회를 RPC가 담당하는 기존 구조와 같다.
--
-- **security invoker인 근거**
--   호출자에게 보이는 태스크·이슈만 사슬에 들어와야 한다. definer로 뚫으면 권한 밖 태스크의
--   제목이 계보를 통해 새어 나간다. promote_issue_to_task가 원 태스크의 user_id·team_id를
--   그대로 승계하므로(같은 파일의 RPC 본문) 사슬 전체가 같은 팀·같은 담당자이고,
--   tasks_select·task_issues_select가 같은 축(본인 또는 관할 리더)이라 실사용에서는
--   사슬이 온전히 보인다. 리더가 중간 태스크를 다른 담당자로 재배정한 경우에만 담당자
--   시점에서 사슬이 끊기는데, 그것은 "남의 태스크 제목은 보지 않는다"는 기존 정책의 결과다.
--
-- 깊이 상한 32: 승격은 매번 **새** 태스크를 만들어 순환이 생길 수 없지만, 데이터가 어떤
--   이유로든 순환하면 재귀가 멈추지 않는다. 상한이 없으면 그 한 건이 조회를 통째로 잠근다.

-- ---------------------------------------------------------------------------
-- public.task_promotion_chain — 근원 → … → 현재 순서의 승격 계보
--
-- 행 순서: depth 0 = 사슬의 **근원 태스크**, depth N = 인자로 준 태스크(현재).
--
-- spawned_issue_* = 그 행의 태스크에서 발생해 **바로 다음 행의 태스크를 만든** 이슈다.
--   그래서 마지막 행(현재 태스크)의 spawned_issue_*는 항상 NULL이다 — 아직 그 태스크에서
--   승격된 이슈가 없다는 뜻이 아니라, 사슬이 거기서 끝나기 때문이다.
--   이 방향을 고른 이유: 화면의 계보는 `A ──이슈──▶ B` 꼴이고 화살표의 근거 이슈는 항상
--   왼쪽 태스크에서 발생한 것이다. 행마다 "다음으로 가는 이슈"를 들고 있으면 호출부가
--   인접 행을 뒤져 짝을 맞출 필요가 없다.
--
-- 승격 이력이 없는 태스크에 부르면 자기 자신 한 행만 돌아온다(depth 0, spawned_issue_* NULL).
-- 호출부는 행 수가 2 이상일 때만 계보를 그리면 된다.
--
-- (반환 컬럼 이름을 바꾸므로 create or replace로는 교체되지 않는다 — 선행 DROP이 필요하다.)
-- ---------------------------------------------------------------------------

drop function if exists public.task_promotion_chain(uuid);

create function public.task_promotion_chain(p_task_id uuid)
returns table (
  depth                    integer,
  task_id                  uuid,
  task_title               text,
  task_status              public.task_status,
  spawned_issue_id         uuid,
  spawned_issue_content    text,
  spawned_issue_created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive up as (
    -- 시작점 = 현재 태스크. 사슬의 끝이라 "다음으로 가는 이슈"가 없다.
    select 0                    as up_depth,
           t.id                 as t_id,
           t.title              as t_title,
           t.status             as t_status,
           null::uuid           as i_id,
           null::text           as i_content,
           null::timestamptz    as i_created_at
      from public.tasks t
     where t.id = p_task_id
    union all
    -- 한 단 위로 = u를 만들어 낸 이슈(promoted_task_id로 역참조)와 **그 이슈가 달려 있던**
    -- 태스크. 이슈는 부모 태스크에 달려 있으므로, 새로 만드는 행(부모)에 그 이슈를 실으면
    -- 곧 "이 태스크에서 발생해 다음 태스크를 만든 이슈"가 된다.
    -- promoted_task_id에는 유일 제약이 없지만 promote_issue_to_task가 이미 승격된 이슈를
    -- team.issue_already_promoted로 거부하므로 한 태스크를 만든 이슈는 하나다.
    select u.up_depth + 1,
           t.id, t.title, t.status,
           i.id, i.content, i.created_at
      from up u
      join public.task_issues i on i.promoted_task_id = u.t_id
      join public.tasks       t on t.id = i.task_id
     where u.up_depth < 32
  )
  -- up_depth는 현재(0)에서 거슬러 오른 거리다. 표시 순서는 그 반대(근원 0)라 최대값에서 뺀다.
  select (max(up_depth) over () - up_depth)::integer,
         t_id, t_title, t_status, i_id, i_content, i_created_at
    from up
   order by 1;
$$;

comment on function public.task_promotion_chain(uuid) is
  '이슈 승격 계보 — 근원 태스크(depth 0)부터 인자로 준 태스크까지의 사슬을 순서대로 반환한다. spawned_issue_*는 그 행의 태스크에서 발생해 바로 다음 행의 태스크를 만든 이슈이며, 마지막 행(현재 태스크)에서는 NULL이다. task_issues(task_id, promoted_task_id)만으로 역추적하므로 별도 컬럼을 두지 않는다. security invoker — 호출자에게 보이는 태스크·이슈만 사슬에 들어온다. 깊이 상한 32.';

-- 최신 RPC 관례(set_task_dates·stats_task_minutes)와 같이 anon·PUBLIC은 제외한다.
revoke all on function public.task_promotion_chain(uuid) from public;
grant execute on function public.task_promotion_chain(uuid) to authenticated, service_role;
