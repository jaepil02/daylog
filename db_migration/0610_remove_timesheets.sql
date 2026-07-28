-- 0610_remove_timesheets — 타임시트 확정 기능 전면 제거
--
-- 배경: 확정은 원본 기록을 잠그지 않는다는 것이 실측으로 확인됐고(대상자는 확정 기간의
--       work_logs·work_log_entries를 자유롭게 추가·수정·삭제할 수 있다), 사용자 결정으로
--       확정·재확정·확정 이력·확정 스냅샷·확정 알림을 전면 제거한다.
--       /timesheet 화면은 **관리자 전용 조회 화면으로 존치**한다(온디맨드 집계).
--
-- 존치: member_summary(definer) · private.calc_efficiency_core — 효율 지표 등 다른 소비처가 있다.
--       private.push_notification · private.notify_person_label — 알림 도메인 공용 헬퍼다.
--
-- 규약: 이 프로젝트의 마이그레이션은 append-only 등록 이력이다(_fix 계열 관행).
--       과거 파일(0100·0210·0300·0310·0530·0550·0600)을 편집하지 않고 이 파일을 추가한다.
--
-- 삭제 데이터: timesheets 7행(현행 확정본 3 + 대체된 이력 4). 복구 불가.

-- ── ① 트리거 먼저 — 함수 의존을 끊는다 ──────────────────────────────────────
drop trigger if exists timesheets_notify_insert   on public.timesheets;
drop trigger if exists timesheets_supersede_guard on public.timesheets;

-- ── ② 트리거 함수 ───────────────────────────────────────────────────────────
-- notify_timesheet: 확정 시 대상자에게 TIMESHEET_CONFIRMED 알림을 발송하던 definer 함수.
--   0601이 이 함수에 걸어 둔 revoke는 함수와 함께 사라진다(별도 정리 불필요).
drop function if exists public.notify_timesheet();
-- timesheets_supersede_guard: 확정 스냅샷 불변 가드(invoker). 지킬 대상이 사라진다.
drop function if exists public.timesheets_supersede_guard();

-- ── ③ 확정 RPC ──────────────────────────────────────────────────────────────
-- create_timesheet(invoker)는 집계를 member_summary에 위임했을 뿐이므로,
-- 이 함수를 지워도 member_summary와 그 소비처(효율·팀 집계)는 영향을 받지 않는다.
drop function if exists public.create_timesheet(uuid, date, date);

-- ── ④ RLS 정책 ──────────────────────────────────────────────────────────────
-- 테이블 DROP이 정책을 함께 지우지만, 무엇이 사라지는지 이력에 남기려고 명시한다.
drop policy if exists timesheets_select on public.timesheets;
drop policy if exists timesheets_insert on public.timesheets;
drop policy if exists timesheets_update on public.timesheets;

-- ── ⑤ 테이블 ────────────────────────────────────────────────────────────────
-- inbound FK 0건(실측)이라 CASCADE가 필요 없다. 인덱스 2종(timesheets_pkey ·
-- timesheets_target_period_uidx)과 테이블 권한도 함께 사라진다.
drop table if exists public.timesheets;

-- ── ⑥ 잔여 알림 행 정리 ─────────────────────────────────────────────────────
-- notifications.kind는 enum이 아니라 text이므로 타입 수술이 필요 없다.
-- 현재 TIMESHEET_CONFIRMED 행은 0건이지만(실측), 재실행 안전을 위해 조건부로 지운다.
delete from public.notifications where kind = 'TIMESHEET_CONFIRMED';
