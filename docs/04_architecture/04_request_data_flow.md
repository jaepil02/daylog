# 04 요청·데이터 흐름 (Request & Data Flow)

> **대상**: 하이브리드 데이터 접근 — 조회(TanStack Query + select) · 변이(브라우저 write + RPC 18종) · Route Handler 15본 · 낙관적 갱신과 캐시 무효화 · 팀 집계 열람 · 실시간 반영
> **작성일**: 2026-07-29
> **원천**: daylog/src/lib/data/**(queries.ts · keys.ts · session.ts · mappers.ts · mutations/ 12파일) · daylog/src/lib/query/provider.tsx · daylog/src/lib/realtime/* · daylog/src/app/api/** · db_migration/0410·0420·0500~0560·0600·0620 · 라이브 함수 실측(2026-07-28)

DayLog의 데이터 접근은 네 경로다 — **조회**는 TanStack Query + Supabase select, **단순 변이**는 브라우저 클라이언트 write, **원자·복합 연산**은 RPC **18종**, **서버 시크릿·관리 행위**는 Route Handler **15본**이다. **Server Actions는 채택하지 않는다.** 어느 경로를 타든 최종 격리는 RLS가 강제한다.

여기에 경로가 하나 더 있다 — **팀원 집계 열람**이다. 이것만 security definer 함수를 통하며 열람과 감사 기록이 같은 트랜잭션에 묶인다.

---

## 조회 흐름 (TanStack Query + select)

```
화면 훅 → qk.* 쿼리 키 → Supabase 브라우저 클라이언트 .from(...).select(...)
        → RLS가 행을 자른다 → mappers.* 로 도메인 타입 변환 → 캐시
```

| 항목 | 값 |
|------|-----|
| staleTime | 15초 |
| 포커스 리페치 | 없음 |
| 재시도 | 1회 |
| 로딩 계약 | 훅이 null을 반환하면 로딩 — 화면은 자체 스켈레톤을 그린다 |

**쿼리 키 규약 3가지**

1. 대상자 인자를 받는 키(leaves · efficiency · workSchedules 등)는 **대상자 id를 마지막 자리**에 둔다 — 접두 일치로 무효화 범위를 잡기 위함이다.
2. **efficiency는 4원소 고정**이다. 본인 조회도 userId 자리를 채우며 null을 넣지 않는다 — 3원소와 4원소를 섞으면 접두 일치 무효화가 서로를 덮어 팀원 캐시가 본인 데이터로 갱신된다.
3. 서버측에서 좁혀 자르는 축은 전부 키에 넣는다 — 알림 목록의 탭·그룹·페이지·perPage, 팀 지표 팝업의 scope·perPage, team_overview의 기간이 그렇다. **perPage가 가용 높이에서 산출되는 가변값**이라 키에서 빼면 창 크기가 바뀌어도 낡은 행수가 그대로 적중한다.

대량·기간 조회는 단일 범위 쿼리로 처리해 N+1을 만들지 않는다. 팀 화면의 팀원 표는 **고정 왕복 3축**으로 조회하고, 목록형 팝업은 서버측 range로 쪽을 나눈다.

---

## 변이 흐름 — 브라우저 write와 RPC 18종

**브라우저 클라이언트 write**를 쓰는 것은 무결성이 RLS + CHECK + 트리거 가드로 이미 강제되는 단순 변이다 — 태스크 필드 인라인 편집 · 이슈 보고·해결 · 댓글 · 첨부 메타 · 설정 저장 · 카테고리 관리 · 팀원 역할 변경 따위다.

**RPC 18종**은 원자성·서버 판정·다행 연산이 필요한 지점이다.

| 분류 | RPC | 호출부 |
|------|-----|--------|
| 기록 | upsert_work_log | lib/data/mutations/worklog.ts |
| 휴가 | set_leave · delete_leave | lib/data/mutations/leaves.ts |
| 태스크 | move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task | mutations/tasks.ts · plan.ts · team.ts |
| 온보딩 | complete_onboarding | mutations/auth.ts |
| 집계 조회 | calc_efficiency · stats_category_minutes · stats_task_minutes · member_summary · team_overview · member_task_entries | queries.ts · task-logs.ts |
| 운영 상한 | claim_ai_usage · claim_mail_send | app/api/summary · app/api/mail/send |
| 관리 | handover_user | app/api/admin/handover |

- **upsert_work_log는 슬롯 항목 배열을 전량 교체한다.** 부분 수정 경로를 두지 않아 "무엇을 지웠는지" 계산을 클라이언트가 지지 않는다. 배열 순서가 곧 sort_order이며 건너뜀이면 빈 배열을 넘긴다.
- **move_task는 이웃 sort_key의 중간값을 서버 트랜잭션 안에서 산출해 1행만 갱신한다.** 클라이언트는 키가 아니라 목표 인덱스를 넘긴다. 도메인 상태 PLANNED는 DB enum TODO로 변환해 보낸다 — 변환하지 않으면 PostgREST가 22P02로 끊는다.
- **set_task_dates는 start와 due를 한 UPDATE에 함께 반영한다.** 하나씩 바꾸면 중간 상태가 due < start를 거쳐 제약에 걸린다.
- **reassign_task는 앱이 부르는 RPC 중 유일한 security definer**다. 연결 기록의 task_id 해제와 담당자 변경을 원자로 처리하되 기록 소유권은 이관하지 않는다.
- **claim_ai_usage · claim_mail_send는 판정을 원자로 한다.** 조회·판정·기록을 앱에서 나누면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다.

DB에는 호출형 함수가 24종 있고 그중 6종(dashboard_today · week_grid · wbs_tree · copy_previous_slot · set_daily_schedule · my_access_history)은 현재 앱이 부르지 않는다 — 해당 화면이 직접 select 또는 직접 write로 같은 일을 처리한다.

---

## 에러 정제 계층

DB 트리거·RPC는 도메인 코드를 예외 메시지로 던진다. 이를 화면 문안까지 되돌리는 계층이 둘이다.

```
DB RAISE 'team.not_admin'
  → toApiError(session.ts)  판정 순서 5단(변경 금지)
      ① ApiError 통과 → ② RPC RAISE 정규식 → ③ 제약명 매핑 → ④ SQLSTATE 콜백 → ⑤ 기본 폴백
  → 도메인별 refine*Error 7종이 status·한국어 문안 부여
  → toast.apiError
```

- RPC RAISE 판정이 오버라이드보다 **먼저** 온다 — RPC가 명시한 코드를 제약·SQLSTATE 추론이 덮지 못하게 한다.
- 기본 SQLSTATE 매핑: 23505 → common.conflict(409) · 23514 → common.validation_failed(400) · 23503 → common.invalid_reference(422) · 42501 → auth.forbidden(403) · 그 외 common.unknown.
- 정제 함수 7종: refineTeamError · refineLogError · refineLeaveError · refinePlanError · refineCommentError · refineTaskDatesError · refineOnboardingError.

---

## 변이 후 갱신 — 낙관적 반영 + 재검증

| 패턴 | 적용 지점 |
|------|-----------|
| 낙관적 패치 후 롤백 | 칸반 드래그(move_task) · 간트 바 드래그·리사이즈(set_task_dates) · 슬롯 저장(upsert_work_log) · 알림 읽음/스누즈 |
| 접두 일치 무효화 | 도메인 키 그룹 단위 — 태스크 변이는 tasks · ganttTasks · wbsTree를 함께 무효화한다 |
| 전체 무효화(invalidateAll) | **세션 경계에서만** — 로그인 성공 · 로그아웃 · 초대 수락 후. 사용자가 바뀌었는데 이전 캐시가 남는 사고를 원천 차단한다 |

낙관적 반영은 서버 응답을 기다리지 않고 화면을 먼저 바꾼 뒤 실패하면 되돌린다. 되돌림이 가능한 것은 변이가 **1행 갱신** 또는 **전량 교체**처럼 역연산이 명확한 형태이기 때문이다.

---

## 팀원 집계 열람 흐름 (definer 경로)

```
리더·admin 화면
  └ team_overview(팀, 기간?)      → 리더·admin 검증 → 팀원 수만큼 감사 1행씩 → 팀원별 코어 합계 + 미완료·지연·이슈·오늘 휴가
  └ member_summary(대상, 기간)    → 검증 → 감사 1행 → jsonb 5키(period·totals·by_day·by_category·by_task)
  └ member_task_entries(태스크, 기간?) → 검증 → 감사 1행 → 슬롯 단위 투입 내역
```

- 셋 다 security definer이며 **반환에 memo가 없다.** member_summary는 jsonb 5키가 고정이라 키를 추가하지 않는 한 memo가 실릴 자리가 없다.
- 열람자와 대상이 같으면 감사를 남기지 않는다.
- 감사 기록이 열람과 같은 트랜잭션에 있으므로 세 함수는 STABLE이 아니라 **VOLATILE**이다 — 플랜 캐시 최적화를 포기하고 감사 무결성을 택했다.
- 효율 화면의 대상자 조회와 타임시트 조회는 **member_summary 키를 공유**해 왕복과 감사 행이 1건으로 합쳐진다.
- team_overview의 기간 인자는 선택이며 **한쪽만 주면 거부**한다(common.validation_failed).

---

## 서버 전용 파이프라인 (Route Handler 15본)

| 그룹 | 라우트 | 성격 |
|------|--------|------|
| auth 1 | /api/auth/login | 계정 열거 방지를 위한 응답 통제 |
| summary 1 | /api/summary | LLM 키 보호 + 상한 원자 소모 |
| mail 1 | /api/mail/send | SMTP 자격 보호 + 전역 합산(service role) |
| cron 3 | /api/cron/daily-report · log-reminder · sync-holidays | Bearer 시크릿 · service role · maxDuration 300 |
| admin 9 | invite · invite/resend · invite/cancel · deactivate · reactivate · handover · handover/preview · teams · users | requireAdmin() + 필요한 지점만 service role |

- 전 라우트가 runtime nodejs다.
- 실패 응답은 { code, message } 단일 규격이며 Supabase 원문 오류·키·내부 식별자를 싣지 않는다.
- **service role 클라이언트는 가드가 만들지 않는다** — 통과한 라우트가 필요한 시점에 직접 생성한다.

---

## 실시간 반영 흐름

| 채널 | 결합 방식 |
|------|-----------|
| notifications:{uid} | INSERT는 **페이로드를 신뢰**해 목록에 반영하고 알림 키를 무효화한다(구독 필터가 select 정책과 같은 축이다). UPDATE·DELETE는 무효화만 한다 |
| team-tasks:{teamId} | **무효화만** 한다. INSERT·UPDATE에는 RLS가 적용되지만 **DELETE 이벤트에는 적용되지 않아** 페이로드를 믿으면 격리가 깨진다 |

구독은 소속 팀 수만큼 마운트한다 — 리딩 팀 축으로 두면 팀원 세션에서는 구독이 서지 않아 배정받은 태스크가 새로고침 전까지 나타나지 않는다.

---

## 관련 문서

- API 규약·에러 → [../06_api/01_conventions.md](../06_api/01_conventions.md) · [../06_api/02_errors.md](../06_api/02_errors.md)
- 함수·RPC 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 접근 모델 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 실시간·파일 → [10_realtime_storage.md](./10_realtime_storage.md)
- 기술결정 → [09_decision_records.md](./09_decision_records.md)
