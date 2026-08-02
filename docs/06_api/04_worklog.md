# 06_api / 04 업무기록 (LOG·QUICK·WEEK)

> **대상**: LOG·QUICK·WEEK 도메인의 데이터 표면 — 일간·기간 슬롯 조회, 최근 메모, 카테고리, upsert_work_log 전량 교체 변이, 건너뜀·삭제
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 폐지된 week_grid·copy_previous_slot RPC 서술 제거(DB·생성 타입 어디에도 없다) · 앱 호출 RPC 19종으로 정정 · 슬롯 UTC 30분 그리드 저장을 실브라우저·DB 대조로 확정 · 효율 v6에서 폐지된 카테고리 생산성 가중치 서술 정리
> **원천**: daylog/src/lib/data/queries.ts · daylog/src/lib/data/keys.ts · daylog/src/lib/data/mappers.ts · daylog/src/lib/data/session.ts · daylog/src/lib/data/mutations/worklog.ts · daylog/src/components/timetable/slotModel.ts · daylog/src/components/timetable/SlotEditDialog.tsx · daylog/src/components/timetable/WeekCanvas.tsx · daylog/src/components/timetable/WeekHeatmap.tsx · daylog/src/components/quick/QuickRecordHost.tsx · db_migration/0500_rpc_onboarding_worklog.sql (.omc/handoffs/asbuilt/app_facts.md §0.3·§4 · screen_verify_20260801.md §2.2)

업무 기록은 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks** 구조이며(항목은 project_id 스냅샷 귀속을 갖는다 — 0780 · D6), 이 도메인의 데이터 접근은 **직접 쿼리 조회 4 · RPC 변이 3(호출 RPC는 upsert_work_log 1종) · 직접 쿼리 변이 1**로 이뤄진다. Route Handler는 없다.

조회는 슬롯 행에 항목을 임베드한 직접 select 두 갈래다 — 일간(useDayLogs)과 기간 범위(useRangeLogs)다. 타임테이블·주간 히트맵은 둘 다 기간 범위 조회를 쓰고, 일간 조회는 빠른기록과 대시보드가 쓴다. 쓰기는 upsert_work_log RPC 하나로 수렴하며, 예외는 슬롯 행을 지우는 deleteWorkLog 직접 delete뿐이다. **항목 jsonb에 project_id 키가 있다**(0780 · F-LOG-20) — task_id가 있는 항목은 서버가 태스크의 프로젝트를 강제 상속하고(클라이언트 값 무시), 없는 항목만 직접 지정이 유효하며 본인 활성 투입(my_project_ids) 밖이면 project.not_member(422)다. 미지정은 간접 업무(NULL)이고 귀속은 기록 시점 스냅샷이라 이후 태스크 이동에 불변이다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 슬롯 시각 | 캐시·컴포넌트가 다루는 loggedAt은 사용자 시간대 벽시계 문자열 YYYY-MM-DDTHH:mm:00이다. 쓰기 직전 localSlotToUtc가, 읽기 직후 utcToLocalSlot이 환산한다(daylog/src/lib/data/mappers.ts). **저장 정본은 UTC 30분 그리드**다 — 2026-08-01 실측에서 KST 09:00 슬롯이 work_logs.logged_at 2026-07-26 00:00:00+00으로 저장됐다 |
| 날짜 경계 | rangeUtcBounds가 [from 00:00, to+1일 00:00)을 UTC 절대 시각으로 먼저 환산한 뒤 범위 술어로 조회한다. 컬럼에 시간대 변환을 씌우지 않는다 |
| 시간대 원천 | 조회는 useProfile이 실은 profiles.timezone, 변이는 currentTimezone()(프로필 캐시 → 브라우저 시간대 → Asia/Seoul 폴백)이다 |
| 시간 축 | 이 문서의 표면은 **분을 반환하지 않는다** — 슬롯 행과 항목 배열만 준다. 투입 분·점유 분·배분 투입 분은 소비처가 그 배열에서 산출하거나 효율·통계 함수가 낸다([08_efficiency.md](./08_efficiency.md)) |
| 권한 | 전 표면 본인 고정이다. work_logs·work_log_entries에는 팀 읽기 확장 정책이 없어 직접 select는 타인 행을 0행으로 돌려준다 |
| 캐시 | staleTime 15초 · 포커스 리페치 없음 · 재시도 1회. 변이 성공 시 invalidateAll()로 전 조회를 무효화한다(실패 경로에서 추가로 무효화하는 것은 #6뿐이다) |
| 기록 쓰기 경로 | upsert_work_log **단 하나**다. 주간 격자 전용 함수도, 직전 슬롯 복사 전용 함수도 없다 — 상세 절 끝에 실제 경로를 적는다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | 직접 쿼리(조회) | useDayLogs(date) — 일간 슬롯 + 항목 | 본인 | 범위 쿼리 | F-QUICK-01 · F-QUICK-02 · F-QUICK-05 |
| 2 | 직접 쿼리(조회) | useRangeLogs(from, to) — 기간 슬롯 + 항목 | 본인 | 범위 쿼리 | F-LOG-01 · F-LOG-02 · F-LOG-04 · F-WEEK-02 · F-WEEK-03 · F-WEEK-06 |
| 3 | 직접 쿼리(조회) | useRecentMemos(limit) — 최근 메모 칩 | 본인 | 고정 왕복 | F-QUICK-04 |
| 4 | 직접 쿼리(조회) | useAllCategories / useCategories — 카테고리 | 전원(전사 공용) | — | F-LOG-06 · F-QUICK-03 · F-WEEK-04 |
| 5 | RPC | upsert_work_log(p_logged_at, p_skipped, p_entries) — upsertWorkLog | 본인 | — | F-LOG-03 · F-LOG-06 · F-LOG-08 · F-LOG-09 · F-LOG-10 · F-LOG-19 · F-QUICK-02 · F-WEEK-05 |
| 6 | RPC | upsertWorkLogRange — 구간 슬롯마다 upsert_work_log 1회 | 본인 | — | F-LOG-05 · F-LOG-10 · F-LOG-19 |
| 7 | RPC | skipSlot — upsert_work_log(p_skipped=true, p_entries=[]) | 본인 | — | F-QUICK-06 |
| 8 | 직접 쿼리(변이) | deleteWorkLog(loggedAt) — 슬롯 행 삭제 | 본인 | — | F-LOG-10 · F-LOG-11 |

- 계층별 집계는 **직접 쿼리(조회) 4 · 직접 쿼리(변이) 1 · RPC 3 · Route Handler 0**으로 표면 8개다. #5·#6·#7은 서로 다른 변이 래퍼지만 부르는 RPC는 upsert_work_log 한 종이다(앱 호출 RPC **28종** 중 1종으로 센다).
- 목록 조회는 전부 범위 쿼리다. 오프셋·커서 쪽 나눔을 두지 않는다 — 하루 48슬롯·주 7일로 상한이 이미 고정돼 있어 쪽을 나누면 그리드가 잘린다.

## 상세

### 1. useDayLogs — 일간 슬롯 조회 (직접 쿼리(조회) · F-QUICK-01·02·05)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.dayLogs(date) = ["logs", date] |
| select | work_logs 전 컬럼 + work_log_entries(id, category_id, memo, task_id, sort_order) 임베드 |
| 조건 | user_id = 본인 uid · logged_at >= gte · logged_at < lt(rangeUtcBounds(date, date, tz)) · logged_at 오름차순 |
| 게이트 | 프로필의 timezone·id가 확정되기 전에는 질의를 보류한다(enabled=false → 훅이 null 반환 = 로딩) |
| 반환 | WorkLog[] — { id, loggedAt(로컬 슬롯 문자열), skipped, entries[] }. entries는 sortOrder → id 순으로 정렬해 { id, categoryId, memo, taskId, sortOrder } |

- 소비처는 빠른기록 호스트(현재 슬롯 프리필·직전 기록 판정)와 대시보드 3위젯이다([05_dashboard_stats.md](./05_dashboard_stats.md)). 타임테이블은 이 훅을 쓰지 않는다.
- 항목 임베드를 빼면 카테고리·메모·태스크가 통째로 사라지므로 select 문자열을 모듈 상수 하나로 둔다.
- memo는 본인 세션의 직접 조회(#1·#2·#3)에서만 원문으로 나온다. 팀 열람 경로인 security definer 집계 함수 3종은 memo를 반환하지 않는다([12_team.md](./12_team.md)).

### 2. useRangeLogs — 기간 범위 조회 (직접 쿼리(조회) · F-LOG-01·02·04 · F-WEEK-02·03·06)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.rangeLogs(from, to) = ["logs-range", from, to] |
| 조건 | #1과 같은 select·필터. 경계는 rangeUtcBounds(from, to, tz)로 [from, to] 양끝 포함 |
| 후처리 | UTC 행을 사용자 시간대 벽시계로 매핑한 뒤 inRange(날짜, from, to)로 한 번 더 거른다 — 시간대 환산으로 경계 밖 슬롯이 섞여 들어오는 것을 막는다 |
| 소비처 | 타임테이블 캔버스(월요일~일요일 7일) · 주간 히트맵(이번 주 1회 + 지난주 대비용 1회, 합 2회) |

- **주간 히트맵은 week_grid RPC가 아니라 이 단일 범위 쿼리로 그려진다.** 히트맵은 useRangeLogs(weekStart, weekStart+6일)과 useRangeLogs(weekStart−7일, weekStart−1일)을 부르며, 두 번째 호출이 "지난주 대비" 증감의 원천이다(F-WEEK-02). 슬롯 목록을 받아 항목을 다시 조회하는 N+1 경로는 없다 — 항목이 처음부터 임베드돼 온다.
- 연속 블록 병합(F-LOG-04)·연속 셀 연결(F-WEEK-06)은 서버가 아니라 클라이언트 렌더 모델이 판정한다. 타임라인은 **항목 배열 전체 일치**(카테고리·메모·태스크·순서)를, 히트맵은 **대표 항목의 카테고리 일치**를 기준으로 삼아 두 뷰의 병합 단위가 다르다(daylog/src/components/timetable/slotModel.ts · WeekHeatmap.tsx).
- 히트맵은 근무 window를 profiles.work_start~work_end 고정으로만 잡고 daily_work_schedules를 반영하지 않는다. 자율출근 설정이 걸린 주는 두 뷰의 세로 범위가 갈릴 수 있다([13_work_schedules.md](./13_work_schedules.md)).

### 3. useRecentMemos — 최근 메모 칩 (직접 쿼리(조회) · F-QUICK-04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.recentMemos = ["recent-memos"] |
| 조건 | user_id = 본인 uid · skipped = false · logged_at 내림차순 · limit 80(슬롯 기준) |
| select | logged_at, work_log_entries(memo, sort_order) |
| 후처리 | 슬롯을 최신순으로 훑으며 항목을 sort_order대로 펴고 빈 메모·중복을 제거한 뒤 상위 limit개를 자른다 |
| 호출 인자 | 빠른기록 호스트가 useRecentMemos(5)로 부른다. 훅 기본값은 8이며 그 값을 쓰는 호출부는 없다 |

- PostgREST의 임베드 정렬은 부모 행 순서를 바꾸지 못해 부모(슬롯)를 최신순으로 읽고 항목을 편다. 슬롯 80건은 서버 limit이고 메모 개수는 클라이언트 slice라 두 축의 상한이 다르다.

### 4. useAllCategories · useCategories — 카테고리 (직접 쿼리(조회) · F-LOG-06 · F-QUICK-03 · F-WEEK-04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.categories = ["categories"] — **사용자 축이 없다**(전사 공용 단일 세트) |
| 조건 | categories 전 행을 sort_order 오름차순으로. 필터를 걸지 않는다 |
| useCategories | useAllCategories 결과에서 archivedAt이 없는 행만 남긴 파생값이다 |
| 권한 | categories_select 정책이 true라 인증 사용자 전원이 같은 행을 읽는다. 쓰기는 admin만이며 소유 문서는 [09_settings.md](./09_settings.md)다 |

- 입력 표면은 활성 카테고리(useCategories)만 보이고, 표시 표면(히트맵 범례·대시보드 도넛)은 보관 카테고리 이름·색까지 필요하므로 useAllCategories를 쓴다.
- 기존 기록이 보관 카테고리를 가리키면 슬롯 편집 초안이 categoryId를 빈 값으로 떨어뜨려 재선택을 강제한다 — 그대로 보내면 RPC가 log.category_archived로 거부한다.

### 5. upsert_work_log — 슬롯 항목 전량 교체 (RPC · F-LOG-03·06·08·09·10·19 · F-QUICK-02 · F-WEEK-05)

```
upsert_work_log(
  p_logged_at timestamptz,
  p_skipped   boolean,
  p_entries   jsonb        -- [{ category_id, task_id, memo }, …]
) RETURNS uuid             -- work_logs.id
```

security invoker이며 기록 쓰기의 유일한 RPC다. 작성·수정·건너뛰기가 전부 이 함수로 수렴한다.

| 항목 | 내용 |
|------|------|
| 인자 조립 | 앱은 sort_order를 보내지 않는다 — **배열 순서가 곧 sort_order**다(함수가 with ordinality로 채운다). memo는 trim 후 빈 문자열이면 null로 보낸다 |
| 처리 순서 | ① 미인증 거부 ② p_entries 배열 여부 확인 ③ date_bin 30분 격자 확인 ④ p_skipped와 항목 동시 존재 거부 ⑤ 보관 카테고리 확인 ⑥ work_logs upsert(ON CONFLICT (user_id, logged_at)) ⑦ 기존 항목 전량 DELETE ⑧ 신규 항목 INSERT |
| 의미론 | **전량 교체**다. p_entries가 그 슬롯의 최종 상태이며 부분 추가·부분 수정 경로가 없다 |
| 반환 | 슬롯 id 하나. 항목 id는 돌려주지 않아 래퍼가 입력으로 도메인 객체를 조립하고, 서버 정본은 뒤따르는 invalidateAll 재조회가 회수한다 |
| 선검증(클라이언트) | 30분 경계 → log.invalid_slot(422) · 항목 0개 → common.validation_failed(400) · 메모 500자 초과 → common.validation_failed(400) · 슬롯 내 taskId 중복 → log.duplicate_task_entry(409). **항목 수 상한은 검증하지 않는다** |
| 낙관적 갱신 | ["logs", date]·["logs-range", from, to] 두 계열 캐시에 대상 슬롯을 즉시 반영하고 스냅샷을 보관한다. 실패 시 스냅샷 복원 후 정제한 에러를 다시 던진다 |

- **항목 수 상한이 없다.** DB 트리거(work_log_entries_limit_guard)가 상한 검사를 버리고 건너뜀 가드만 남겼으며, app_settings.max_entries_per_slot 컬럼은 남되 읽히지 않는다. 효율 v6의 3축(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)에는 **항목 수나 카테고리 가중치를 입력으로 쓰는 성분이 아예 없어** 항목을 늘려 점수를 부풀릴 여지도 없다 — 구 v5의 배분 투입 축과 categories.productivity_weight 컬럼은 함께 폐지됐다.
- **삭제를 먼저 하는 이유**: 가드가 교체 도중의 중간 상태를 보지 않게 하기 위해서다.
- 보관 카테고리 검증은 이 함수 안에 있다 — 보관이 행 삭제가 아니라 archived_at 갱신이라 FK로 표현할 수 없어서다. 직접 INSERT 경로로는 통과할 수 있다는 것이 등재된 한계다.
- 같은 슬롯에 같은 태스크를 두 번 연결하면 부분 UNIQUE(work_log_entries_slot_task_uidx)가 거부한다. 정상 경로에서는 클라이언트 선검증이 먼저 잡아 log.duplicate_task_entry(409)를 낸다.
- 항목에 태스크 연결이 새로 생기면 work_log_entries_auto_start_task 트리거가 대상 태스크를 진행 상태로 전이시킨다([06_board_tasks.md](./06_board_tasks.md)).
- 빠른기록은 **대표 항목만** 편집하므로 기존 항목의 두 번째 이후를 그대로 뒤에 붙여 보낸다 — 전량 교체 계약에서 동시 진행 항목을 잃지 않기 위한 호출부 규약이다(F-QUICK-02).
- **직전 기록 복사(F-LOG-09)와 이어가기(F-QUICK-05)는 전용 RPC 없이 클라이언트가 수행한다.** 이미 캐시에 있는 직전 비-건너뜀 슬롯(findPrevRecorded)의 항목 배열을 읽어, 슬롯 편집에서는 편집 초안으로 채우고(보관 카테고리 항목은 제외) 빠른기록에서는 곧바로 이 RPC로 저장한다. **memo까지 함께 복사된다.**

### 6. upsertWorkLogRange — 구간 일괄 저장 (RPC · F-LOG-05·10·19)

| 항목 | 내용 |
|------|------|
| 입력 | 슬롯 시각 배열 + 공통 항목 배열 |
| 호출 | 슬롯마다 upsert_work_log 1회를 Promise.all로 병렬 발사한다. **다중 슬롯을 받는 RPC가 없어 한 트랜잭션이 아니다** |
| 원자성 | 구간 원자성을 보장하지 않는다. 중간 실패 시 앞서 성공한 슬롯의 저장이 서버에 남는다 |
| 실패 처리 | 캐시는 구간 전체를 롤백하되, 서버가 부분 반영 상태이므로 실패 경로에서도 invalidateAll로 정본을 회수한다. 회수 자체의 실패가 원인 에러를 가리지 않게 별도 try로 감싼다 |

- 범위 선택(세로 드래그·범위 모드 버튼·Shift 클릭)이 이 표면 하나로 수렴한다. 휴가·공휴일 슬롯은 편집창을 열기 전에 배열에서 잘려 나간다([14_leaves.md](./14_leaves.md)).

### 7. skipSlot — 슬롯 건너뜀 설정 (RPC · F-QUICK-06)

| 항목 | 내용 |
|------|------|
| 호출 | upsert_work_log(p_skipped=true, p_entries=[]) |
| 의미 | 건너뜀은 셋째 상태이며 항목을 가질 수 없다. 기존 항목이 있던 슬롯이면 RPC의 전량 DELETE가 함께 비운다 |
| 유일 호출부 | 빠른기록 모달의 건너뛰기다. 타임테이블에는 건너뜀을 **만드는** 경로가 없고 표시·해제만 있다 |
| 해제 | 건너뜀 해제는 이 표면이 아니라 #8(슬롯 행 삭제)이다 — 행이 사라지며 빈 슬롯으로 돌아간다 |

- 건너뜀과 항목을 함께 보내면 RPC가 항목 삽입 전에 common.validation_failed(400)로 거부한다. log.entry_on_skipped_slot(409)은 건너뜀 슬롯에 work_log_entries가 직접 INSERT될 때 트리거가 던지는 코드이며, upsert_work_log는 항목을 넣기 전에 슬롯의 skipped를 함께 갱신하므로 앱의 쓰기 경로에서는 이 코드가 발화하지 않는다.

### 8. deleteWorkLog — 슬롯 삭제 (직접 쿼리(변이) · F-LOG-10·11)

| 항목 | 내용 |
|------|------|
| 대상 | work_logs에서 user_id = 본인 uid AND logged_at = localSlotToUtc(loggedAt, tz)인 행 |
| 항목 | 복합 FK (user_id, work_log_id) ON DELETE CASCADE로 함께 사라진다 — 항목만 지우는 표면을 두지 않는다 |
| 권한 | work_logs_delete 정책(user_id = uid) |
| 멱등 | 0행 삭제도 성공이다. 삭제 대상 부재를 에러로 올리지 않는다 |
| 낙관적 갱신 | 대상 슬롯을 캐시에서 즉시 제거하고 실패 시 스냅샷을 복원한다 |

- 병합 블록이나 구간을 지울 때는 호출부가 슬롯 수만큼 이 함수를 병렬 호출한다(슬롯 단위 삭제만 존재).
- 슬롯을 남기고 항목만 비우는 것(항목 0개)과 슬롯 자체를 지우는 것(미기록 복귀)은 의미가 다르므로 경로를 나눠 둔다.
- **삭제는 항목만이 아니라 슬롯 원장까지 지운다.** 2026-08-01 실측에서 화면의 삭제 버튼을 누른 뒤 그 일자의 work_logs가 0행이 됐다(work_log_entries만 비는 것이 아니다). 슬롯 편집 다이얼로그는 **기존 기록을 열었을 때만** 삭제 버튼을 추가로 낸다 — 신규 입력에는 없다.

**주간 격자·직전 슬롯 복사 전용 RPC는 존재하지 않는다.** week_grid·copy_previous_slot은 호출부도 생성 타입 Functions에도 없다(2026-08-01 실측). 구 문서가 "DB에 존재하지만 앱이 호출하지 않는다"고 적었던 서술은 폐기한다. 주간 화면의 실제 원천은 #2의 단일 범위 쿼리이고, 직전 기록 복사의 실제 경로는 #5 상세에 적은 클라이언트 복사 + upsert_work_log 저장이다.

## 에러 코드

| 코드 | HTTP | 발생 조건 |
|------|:----:|------|
| log.invalid_slot | 422 | 슬롯 시각의 분이 0·30이 아니거나 초가 0이 아님. 클라이언트 선검증과 RPC의 date_bin 판정 양쪽에서 난다 |
| log.category_archived | 422 | 항목의 category_id가 없거나 보관된 카테고리를 가리킴(RPC ⑤) |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 work_log_entries 직접 INSERT(work_log_entries_limit_guard 트리거). 앱의 쓰기 경로는 항목 삽입 전에 슬롯 skipped를 갱신해 이 조건을 만들지 않는다 |
| log.duplicate_task_entry | 409 | 한 슬롯의 항목들이 같은 taskId를 중복 지정(클라이언트 선검증) |
| log.task_not_yours | 422 | 복합 FK work_log_entries_task_fk 위반 — 타인 담당 태스크 연결 시도. 제약명 매핑으로 승격한다 |
| log.entry_limit_exceeded | 422 | **현재 서버가 던지지 않는다**(트리거가 상한 검사를 버렸다). 정제 표에 하위 호환 매핑만 존치한다 — 지우면 구 세대 서버가 던졌을 때 문안이 코드 문자열로 노출된다 |
| common.validation_failed | 400 | 항목 0개 · 메모 500자 초과(클라이언트) · p_entries가 배열이 아님 · 건너뜀에 항목 동봉(RPC) |
| auth.unauthenticated | 401 | 미인증 상태의 조회·변이 |

- 등재 코드는 **8종**이다. RPC가 raise exception으로 던진 코드는 toApiError가 status 400·message=코드 문자열로 승격하므로, refineLogError가 위 표의 상태·한국어 문안으로 되돌린다. 되돌림은 **message가 코드 문자열과 같을 때만** 적용해 호출부가 지정한 문안을 보존한다.
- 표에 없는 SQLSTATE는 전역 기본 매핑으로 떨어진다 — 23505→common.conflict(409) · 23514→common.validation_failed(400) · 23503→common.invalid_reference(422) · 42501→auth.forbidden(403) · 그 외→common.unknown([02_errors.md](./02_errors.md)).

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|--------|------|----------|
| work_logs | 조회 select · RPC upsert · 직접 delete | 4정책 전부 user_id = auth.uid(). 팀 읽기 확장이 없다 |
| work_log_entries | 조회 임베드 select · RPC 내부 delete/insert | 4정책 전부 user_id = auth.uid(). 트리거 3(건너뜀 가드 · 자동 착수 · updated_at) |
| categories | 조회 select | categories_select가 true — 전원 읽기. 쓰기는 admin(insert·update, delete 정책 없음) |
| tasks | 항목의 task_id 참조 · 편집 다이얼로그 선택지 | tasks_select는 user_id = uid OR is_my_member(user_id). 항목 연결은 복합 FK로 본인 담당만 허용 |
| profiles | timezone·work_start·work_end 조회 | profiles_select는 본인·같은 팀·admin |

## 추적성

| 기능ID | 표면 # |
|--------|--------|
| F-LOG-01 · F-LOG-02 · F-LOG-04 | #2 |
| F-LOG-03 | #2 · #5 |
| F-LOG-05 | #6 |
| F-LOG-06 | #4 · #5 |
| F-LOG-08 · F-LOG-09 | #2 · #5 |
| F-LOG-10 | #5 · #6 · #8 |
| F-LOG-11 | #7 · #8 |
| F-LOG-14 | #2 |
| F-LOG-19 | #5 · #6 · #7 |
| F-QUICK-01 · F-QUICK-02 · F-QUICK-05 | #1 · #5 |
| F-QUICK-03 | #4 · #5 |
| F-QUICK-04 | #3 |
| F-QUICK-06 | #7 |
| F-WEEK-02 · F-WEEK-03 · F-WEEK-06 | #2 |
| F-WEEK-04 | #2 · #4 |
| F-WEEK-05 | #5 |

- 데이터 표면이 없는 화면 전용 기능 — F-LOG-12(24시간 확장) · F-LOG-13(현재 시각 라인·톤다운) · F-LOG-15(?slot= 딥링크) · F-QUICK-07(닫기·중복 실행 방지·자정 갱신) · F-WEEK-01(뷰 전환 선호 영속) · F-WEEK-07(24시간 확장·오늘 강조·빈 상태). 정본은 [../02_features/03_worklog.md](../02_features/03_worklog.md) · [../02_features/04_quick_record.md](../02_features/04_quick_record.md) · [../02_features/05_weekly.md](../02_features/05_weekly.md)다.
- 다른 문서가 소유하는 기능 — F-LOG-07(태스크 인라인 생성) → [06_board_tasks.md](./06_board_tasks.md) · F-LOG-16·17(휴가·공휴일) → [14_leaves.md](./14_leaves.md) · F-LOG-18(자율출근 근무시간) → [13_work_schedules.md](./13_work_schedules.md).

## 관련 문서

- 계층 정의·쿼리 키·낙관적 갱신 규약 → [01_conventions.md](./01_conventions.md)
- 에러 포맷·판정 순서 → [02_errors.md](./02_errors.md)
- 일간 조회를 함께 쓰는 대시보드 → [05_dashboard_stats.md](./05_dashboard_stats.md)
- 태스크 연결·자동 착수 → [06_board_tasks.md](./06_board_tasks.md)
- 카테고리 관리(생성·이름·색·순서·보관) → [09_settings.md](./09_settings.md)
- 근무 window 결정 → [13_work_schedules.md](./13_work_schedules.md)
- 휴가·공휴일 슬롯 차단 → [14_leaves.md](./14_leaves.md)
- 슬롯·항목 스키마 → [../05_database/03_work_logs.md](../05_database/03_work_logs.md)
- RPC·트리거 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 에러 코드 전수 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 시간 축·단위 → [../09_glossary/05_units_and_time.md](../09_glossary/05_units_and_time.md)
