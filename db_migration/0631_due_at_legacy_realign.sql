-- 0631_due_at_legacy_realign.sql
--
-- ═══ 레거시 마감 시각 재정렬 — 익일 00:00 → 당일 18:00 (2026-07-29) ═════════════════════
-- 왜: 0630 ②의 백필은 v5 판정("완료일 ≤ 마감일")과의 등가 보존을 위해 익일 00:00을 골랐다.
--   그 선택은 판정 보존에는 옳았지만 **표시를 하루 밀리게 만든다** — 화면의 파생 마감일
--   (뷰어 로컬 일자)이 리더가 원래 설정한 날짜보다 +1일로 보인다. 7/16 마감으로 만든 태스크가
--   카드·간트에서 "7월 17일 00시"가 된다.
--
-- 당일 18:00으로 옮겨도 안전한 근거(라이브 실측 2026-07-29):
--   · due_at 보유 14행 **전부** 0630 백필분(담당자 tz 자정)이다.
--   · 그중 준수(completed_at ≤ due_at) 판정인 완료 태스크가 **0건** — 어느 방향으로 옮겨도
--     소급 반전이 정확히 0건이다. 완료 4건은 모두 마감을 이미 넘긴 뒤 완료됐다.
--   · 18시는 신규 입력 기본 시각(DEFAULT_DUE_HOUR = 근무 종료 관행)과 같아
--     레거시·신규 행의 표기 관행이 일치한다.
--
-- 일회성: 이 파일은 이 시점의 라이브 데이터에만 의미가 있다(신규 설치엔 레거시 행이 없다).
--   가드로 "담당자 tz 자정" 행만 대상으로 삼는다 — 시각 입력 UI 배포 전이라 자정 마감을
--   의도해 만든 행은 존재하지 않는다.
--
-- 트리거 3종을 떼고 돌리는 근거:
--   · tasks_set_updated_at · tasks_sync_completed_at — 0630 ②와 동일(데이터 이관은 편집이 아니다).
--   · tasks_activity_log_update — **0630 ④가 감시 컬럼을 due_at으로 재부착했으므로**
--     0630 백필 때와 달리 이 UPDATE에 발화한다. 떼지 않으면 행마다 DUE_DATE_CHANGED 이력이
--     쌓이고 notify_task_activity가 전 사용자에게 마감 변경 알림을 대량 발송한다.

alter table public.tasks disable trigger tasks_set_updated_at;
alter table public.tasks disable trigger tasks_sync_completed_at;
alter table public.tasks disable trigger tasks_activity_log_update;

update public.tasks t
   set due_at = timezone(
                  pr.timezone,
                  (((timezone(pr.timezone, t.due_at))::date - 1)::timestamp + interval '18 hours')
                )
  from public.profiles pr
 where pr.id = t.user_id
   and t.due_at is not null
   and timezone(pr.timezone, t.due_at)
       = date_trunc('day', timezone(pr.timezone, t.due_at));

alter table public.tasks enable trigger tasks_activity_log_update;
alter table public.tasks enable trigger tasks_sync_completed_at;
alter table public.tasks enable trigger tasks_set_updated_at;
