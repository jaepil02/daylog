-- 0820_rpc_bug_reports.sql
-- 버그리포트 ③ — update_bug_report_status RPC (sys_admin 전용 · definer) (2026-08-06).
--
-- (근거: .omc/handoffs/bug_reports_contract.md §1 RPC · §1 알림 표)
--
-- ⚠ 선행 전제: 0800(테이블·헬퍼) · 0810(RLS) · 0600(private.push_notification)이 적용된 상태다.
--
-- 경로 설계:
--   update_bug_report_status  definer — bug_reports에 sys_admin용 UPDATE 정책이 **없어**(0810)
--                             이 함수가 상태 전이의 유일한 쓰기 경로다. definer가 정책을 우회하므로
--                             함수 첫머리의 권한 검사가 최종 강제다(add_document_version 선례 0760:103).
--
-- 검사 순서(0760 관용구 그대로):
--   미인증 auth.unauthenticated(28000) → 권한 bug_report.not_sys_admin(P0001)
--   → 미존재 common.not_found(P0002) → 상태 bug_report.invalid_transition(P0001) → 전이
--   권한을 존재 확인보다 먼저 두는 이유: 순서를 바꾸면 권한 없는 사용자가 not_found / P0001의
--   차이로 특정 id의 리포트 존재 여부를 알아낼 수 있다.
--
-- 신규 에러 코드: bug_report.not_sys_admin · bug_report.invalid_transition
--                (bug_report.field_locked는 0800의 컬럼 가드가 갖는다)
-- 신규 알림 kind: BUG_REPORT_RESOLVED · BUG_REPORT_STATUS_CHANGED
--                (BUG_REPORT_SUBMITTED는 0800의 접수 트리거가 갖는다)
--
-- 이 파일이 **만들지 않는** 것과 근거:
--  · 리포트 생성·수정·삭제 RPC — 전부 RLS로 충분하다(0810). definer로 감싸야 할 원자성이나
--    권한 승격이 없는데 RPC를 두면 정책과 함수 두 곳이 같은 규칙을 갖게 된다.
--  · 상태 라벨 헬퍼(private.notify_status_label 대응물) — 쓰이는 곳이 이 함수 한 군데뿐이라
--    전역 객체를 만들지 않고 case 식을 인라인한다. task_status는 알림 함수 여럿이 공유해 헬퍼가 필요했다.
--
-- 재적용 안전: create or replace function + grant/revoke 2줄 세트(0601 관례).

create or replace function public.update_bug_report_status(
  p_report_id  uuid,
  p_status     public.bug_report_status,
  p_resolution text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid          uuid := (select auth.uid());
  v_report     public.bug_reports;
  v_resolution text;
  v_from       text;
  v_to         text;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- definer라 RLS가 걸리지 않는다 — 이 검사가 최종 강제다.
  if not (select private.is_sys_admin()) then
    raise exception 'bug_report.not_sys_admin' using errcode = 'P0001';
  end if;

  select * into v_report from public.bug_reports b where b.id = p_report_id;
  if v_report.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- 같은 상태로의 전이는 거부한다. 통과시키면 resolved_at·resolver_id가 조용히 갱신되고
  -- 작성자에게 같은 알림이 매번 다시 간다.
  if v_report.status = p_status then
    raise exception 'bug_report.invalid_transition' using errcode = 'P0001';
  end if;

  if p_status = 'RESOLVED' then
    -- 해결내역은 **선택 입력**이다(사용자 결정 2026-08-06) — 공백만 넣은 경우도 NULL로 접는다.
    -- 필수로 강제하지 않는 이유: 한 줄로 끝나는 수정까지 서술을 요구하면 형식적인 문자열이 쌓인다.
    v_resolution := nullif(trim(p_resolution), '');

    update public.bug_reports b
       set status      = p_status,
           resolution  = v_resolution,
           resolver_id = uid,
           resolved_at = now()
     where b.id = p_report_id;
  else
    -- RESOLVED에서 벗어나는 전이(재오픈·되돌림)는 처리 흔적 3종을 초기화한다.
    -- 남겨 두면 "대기중인데 해결내역이 있는" 행이 생기고, 화면은 그것을 해결로 읽는다.
    -- 이전 상태가 RESOLVED가 아니면 세 컬럼이 이미 NULL이라 이 UPDATE는 무해한 no-op이다.
    update public.bug_reports b
       set status      = p_status,
           resolution  = null,
           resolver_id = null,
           resolved_at = null
     where b.id = p_report_id;
  end if;

  v_from := case v_report.status
              when 'PENDING'     then '대기중'
              when 'IN_PROGRESS' then '진행중'
              else '해결'
            end;
  v_to   := case p_status
              when 'PENDING'     then '대기중'
              when 'IN_PROGRESS' then '진행중'
              else '해결'
            end;

  -- 작성자 알림. 수신자 == 처리자(sys_admin이 자기 제보를 처리한 경우)인 발화는
  -- push_notification의 억제 가드가 걸러 낸다(0600:238) — 여기서 따로 분기하지 않는다.
  -- p_task_id는 항상 null이다 — notifications.task_id는 public.tasks FK다(0600:50).
  -- dedupe_key도 null이다 — 상태 전이는 건마다 독립 사건이라 코얼레싱하면 중간 전이가 가려진다.
  if p_status = 'RESOLVED' then
    perform private.push_notification(
      v_report.reporter_id, 'BUG_REPORT_RESOLVED', '버그 리포트가 해결되었습니다',
      coalesce(v_resolution, v_from || ' → ' || v_to),
      '/bug-reports?report=' || p_report_id::text,
      uid, null, null);
  else
    perform private.push_notification(
      v_report.reporter_id, 'BUG_REPORT_STATUS_CHANGED', '버그 리포트 상태가 변경되었습니다',
      v_from || ' → ' || v_to,
      '/bug-reports?report=' || p_report_id::text,
      uid, null, null);
  end if;
end $$;

comment on function public.update_bug_report_status(uuid, public.bug_report_status, text) is
  '버그리포트 상태 전이(sys_admin 전용). RESOLVED 전이는 해결내역(선택)·처리자·해결시각을 기록하고, 벗어나면 셋을 초기화한다. 전이 후 작성자에게 알림을 발화한다.';

revoke all on function public.update_bug_report_status(uuid, public.bug_report_status, text)
  from public, anon;
grant execute on function public.update_bug_report_status(uuid, public.bug_report_status, text)
  to authenticated;
