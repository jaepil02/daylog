-- 0810_bug_report_rls.sql
-- 버그리포트 ② — bug_reports · bug_report_attachments RLS enable + 정책 7개 (2026-08-06).
--
-- (근거: .omc/handoffs/bug_reports_contract.md §1 RLS 표)
--
-- ⚠ 순서 규약: 0800 → 0810. 정책이 private.is_sys_admin()과 두 테이블을 참조하므로 0800이 먼저다
--   (0200 → 0210 규약과 같은 이유 — 헬퍼가 없으면 정책 생성 자체가 실패한다).
--
-- 권한 매트릭스:
--   열람   = 작성자 본인 + 전 sys_admin
--   작성   = 인증 사용자 전원(본인 명의로만)
--   수정   = 작성자 본인 · **PENDING 한정** · content만(컬럼 가드 0800)
--   삭제   = 작성자 본인 · PENDING 한정
--   상태·해결내역 전이 = sys_admin 전용 definer RPC(0820) — 직접 UPDATE 경로가 없다
--
-- 표기 관용구는 0210 그대로다: (select auth.uid()) · (select private.fn())으로 감싸 initPlan 캐싱을 받고,
-- UPDATE는 USING과 WITH CHECK를 **모두** 명시한다. 대상 롤은 전부 authenticated다.
--
-- ★ 이 파일이 **만들지 않는** 정책 (부재가 곧 설계다 — RLS는 정책 없는 명령을 기본 거부한다)
--  · bug_report_attachments의 **UPDATE** — 교체는 삭제 후 재업로드다(task_attachments 선례, 0210:352).
--    경로만 바꾸는 UPDATE를 열면 메타와 Storage 실물이 어긋난다.
--  · bug_reports의 **sys_admin UPDATE·DELETE** — sys_admin이 남의 리포트 행을 직접 고칠 경로를 두지 않는다.
--    상태 전이는 전부 RPC(0820) 경유여야 알림 발화·해결내역 초기화가 한 트랜잭션에서 보장된다
--    (documents의 "쓰기는 전부 definer RPC" 선례, 0740 설계 ⑤). 하드 삭제는 제품 기능이 아니다.
--  · **작성자의 RESOLVED·IN_PROGRESS 리포트 수정·삭제** — 정책식의 status = 'PENDING'이 이것을 막는다.
--    처리에 들어간 뒤 제보 원문이 바뀌면 sys_admin이 본 근거와 남은 기록이 갈린다.
--  · **첨부의 sys_admin 쓰기 축** — 처리자는 열람만 한다(SELECT는 부모 가시성을 상속해 이미 열려 있다).
--
-- 재적용 안전: drop policy if exists 선행 + enable row level security는 멱등이다.

-- ===========================================================================
-- 0. RLS 활성
-- ===========================================================================
alter table public.bug_reports            enable row level security;
alter table public.bug_report_attachments enable row level security;

-- ===========================================================================
-- 1. bug_reports (4)
-- ===========================================================================

-- 열람 두 축: 작성자 본인 · sys_admin 전역. 팀·리더 확장은 없다 —
-- 제보 본문에는 사용자가 겪은 화면·데이터가 그대로 적히므로 처리 담당 외에 넓히지 않는다.
drop policy if exists bug_reports_select on public.bug_reports;
create policy bug_reports_select on public.bug_reports
  for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or (select private.is_sys_admin())
  );

-- 작성은 전원에게 열려 있다(계약 §3 — 접근권한: 인증 사용자 전원). 명의 위조만 막는다.
drop policy if exists bug_reports_insert on public.bug_reports;
create policy bug_reports_insert on public.bug_reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

-- 수정은 본인 + PENDING으로 행을 좁힌다. **어느 컬럼을 바꾸는지는 정책이 판정하지 못하므로**
-- bug_reports_column_guard(0800)가 content 외 변경을 bug_report.field_locked로 거부한다.
-- WITH CHECK에 같은 식을 다시 쓰는 이유: 없으면 변경 후 행이 정책 밖으로 나가는 것을 막지 못한다
-- (0210:17). 다만 status·reporter_id 변경은 컬럼 가드가 먼저 잡으므로 실제로는 이중 방어다.
drop policy if exists bug_reports_update on public.bug_reports;
create policy bug_reports_update on public.bug_reports
  for update to authenticated
  using (
    reporter_id = (select auth.uid())
    and status = 'PENDING'
  )
  with check (
    reporter_id = (select auth.uid())
    and status = 'PENDING'
  );

drop policy if exists bug_reports_delete on public.bug_reports;
create policy bug_reports_delete on public.bug_reports
  for delete to authenticated
  using (
    reporter_id = (select auth.uid())
    and status = 'PENDING'
  );

-- ===========================================================================
-- 2. bug_report_attachments (3 — SELECT · INSERT · DELETE)
-- ===========================================================================

-- 읽기 = 부모 가시성 상속. EXISTS 서브쿼리가 public.bug_reports를 **invoker로** 읽으므로
-- bug_reports_select 정책이 그대로 가시성을 결정한다(task_attachments_select · document_versions_select 선례).
-- 여기에 조건을 덧대면 두 곳에서 가시성을 정의하게 되고, 나중에 한쪽만 고쳐 어긋난다.
drop policy if exists bug_report_attachments_select on public.bug_report_attachments;
create policy bug_report_attachments_select on public.bug_report_attachments
  for select to authenticated
  using (
    exists (select 1 from public.bug_reports b
             where b.id = bug_report_attachments.report_id)
  );

-- 쓰기 = 부모가 본인 소유 + PENDING. 명의(uploader_id) 위조도 함께 막는다.
-- 읽기와 쓰기의 축이 다른 자리다 — 읽기는 sys_admin에게도 열리지만 쓰기는 작성자 전용이다.
drop policy if exists bug_report_attachments_insert on public.bug_report_attachments;
create policy bug_report_attachments_insert on public.bug_report_attachments
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (select 1 from public.bug_reports b
                 where b.id = bug_report_attachments.report_id
                   and b.reporter_id = (select auth.uid())
                   and b.status = 'PENDING')
  );

-- 삭제 = INSERT와 같은 축(본인 소유 부모 + PENDING).
-- uploader_id 조건을 다시 걸지 않는 이유: INSERT 정책이 uploader_id = 작성자를 이미 강제하므로
-- 부모 축이 곧 업로더 축이다. 조건을 더하면 uploader_id가 SET NULL된 행(계정 정리 후)만
-- 아무도 못 지우는 잔여가 된다. task_attachments_delete가 업로더 축을 OR로 남긴 것은
-- 거기서는 쓰기 축(is_my_member)과 업로더가 갈릴 수 있기 때문이고, 여기서는 갈리지 않는다.
drop policy if exists bug_report_attachments_delete on public.bug_report_attachments;
create policy bug_report_attachments_delete on public.bug_report_attachments
  for delete to authenticated
  using (
    exists (select 1 from public.bug_reports b
             where b.id = bug_report_attachments.report_id
               and b.reporter_id = (select auth.uid())
               and b.status = 'PENDING')
  );
