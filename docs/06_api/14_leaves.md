# 06_api / 14 휴가·공휴일 (LOG)

> **대상**: 휴가 등록·취소(set_leave · delete_leave RPC), 본인·팀원 휴가 조회, 공휴일 조회(쓰기 표면 없음), refineLeaveError 정제
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 앱 호출 RPC 전수를 29 → **30종**으로 갱신(이 도메인의 쓰기 경로 2종은 불변)
> **개정일**: 2026-08-01 — set_leave·delete_leave 2종이 이 도메인의 유일한 쓰기 경로임을 앱 RPC 전수와 대조해 재확인 · 휴가 다이얼로그의 인라인 취소 확인 흐름 반영
> **원천**: daylog/src/lib/data/mutations/leaves.ts · daylog/src/lib/data/leaves.ts · daylog/src/components/leave/LeaveDialog.tsx · daylog/src/components/leave/leave-slots.ts (.omc/handoffs/asbuilt/app_facts.md §4 · component_facts.md §9.10)

휴가(leaves)와 공휴일(holidays)은 성격이 다른 두 자원이다. 휴가는 사용자 입력이며 **일 단위 행 모델**(UNIQUE(user_id, leave_date))이고 승인 절차 없는 통보 방식이다. 공휴일은 소유자가 없는 전역 lookup이며 **사용자 세션 쓰기 표면 자체가 없다** — 기록 경로는 service role 크론뿐이다([11_cron_jobs.md](./11_cron_jobs.md)). 둘 다 효율 분모의 제외 축이라 쓰기 권한이 점수와 직결된다 — 휴가는 읽기만 팀에 확장하고 쓰기는 본인 전용이며, 공휴일은 애초에 앱에서 쓰지 않는다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 휴가 모델 | 일 단위 행이다. 기간 입력은 set_leave RPC가 일자별로 전개해 저장하며 기간 자체를 저장하지 않는다 |
| 휴가 유형 | FULL(종일) · HALF_AM(오전 반차) · HALF_PM(오후 반차) — 유형과 반일 구분을 겸하는 단일 축이다. 구 사유 분류(VACATION·SICK 등)는 없다 — 사유가 필요하면 메모에 적는다 |
| 휴가 쓰기 | **본인 전용**이다. 리더·admin도 대리 등록·취소를 하지 않는다 — 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다 |
| 휴가 읽기 | 본인 + is_my_member(user_id)로 판정한 관할 팀원(admin은 전사) — 리더 읽기 확장 4종 중 하나다 |
| 상한 2종 | 기간 역전(from > to) · 366일 초과. **DB(RPC)가 정본**이며 클라이언트 선검증은 왕복을 아끼는 UX 보조일 뿐이다 |
| 공휴일 쓰기 | 표면이 없다 — INSERT·UPDATE·DELETE 정책이 없어 사용자 세션은 전역 달력을 오염시킬 수 없다 |
| 공휴일 읽기 | 인증 사용자 전원(holidays_select가 true) |
| 승인 | 절차가 없다 — 등록이 곧 반영이며 결재·반려 상태를 두지 않는다. leaves에 상태 컬럼이 없고 승인 표면도 없다 |
| 쓰기 경로 2종뿐 | 앱 호출 RPC 30종 중 이 도메인이 쓰는 것은 set_leave·delete_leave 둘이다. 휴가 테이블에 대한 직접 INSERT·UPDATE·DELETE 경로는 앱에 없다 |
| 취소 확인 | 휴가 다이얼로그는 취소 확인을 **별도 팝업으로 겹치지 않고** 같은 다이얼로그 안의 인라인 상태 전환으로 처리한다(팝업 내 팝업 금지 원칙) |
| 전역 규약 | 쿼리 키·에러 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)를 따른다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | RPC | set_leave(p_from, p_to, p_type, p_memo) | 본인 | — | F-LOG-16 |
| 2 | RPC | delete_leave(p_from, p_to) | 본인 | — | F-LOG-16 |
| 3 | 직접 쿼리(조회) | useLeaves(from, to, userId?) | 본인 + 리더·admin 읽기 확장 | 범위 쿼리 | F-LOG-16·17 |
| 4 | 직접 쿼리(조회) | useHolidays(from, to) | 전 역할(읽기) | 범위 쿼리 | F-LOG-17 |

표면 4개 — 직접 쿼리(조회) 2 · RPC 2. 직접 쿼리(변이)·Route Handler는 없다. 공휴일 쓰기 표면이 없는 것이 이 도메인의 특징이다.

## 상세

### 1. set_leave — 휴가 등록·변경 (RPC · F-LOG-16)

```
set_leave(
  p_from date,
  p_to   date,
  p_type leave_type,
  p_memo text
) RETURNS integer   -- 전개된 행 수
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산 · security invoker |
| 처리 | p_from~p_to를 **일자별 leaves 행으로 전개**하고 ON CONFLICT (user_id, leave_date) DO UPDATE로 멱등 upsert한다 |
| 출력 | 전개된 행 수. 재입력(멱등 갱신)도 같은 수를 돌려준다 |
| 클라이언트 선검증 | from > to → log.leave_invalid_range(422) · 전개 일수 > 366 → log.leave_range_too_long(422). 메모 200자 초과 → common.validation_failed(400) |
| 메모 | trim 후 빈 문자열이면 null로 보낸다 — "지웠다"와 "없다"가 구분되도록 빈 문자열을 그대로 저장하지 않는다 |
| 낙관적 갱신 | 적용하지 않는다 — 등록 다이얼로그는 전개 행 수(피드백)를 받은 뒤에만 닫힌다 |
| 무효화 | 성공 후 invalidateAll() — 휴가는 효율 분모(종일=그날 0 · 반차=반일 제외)를 바꾼다 |

- **기간을 저장하지 않고 전개하는 이유**: 분모 판정이 일자 단위라 기간 행을 두면 매 조회마다 기간을 일자로 펼쳐야 하고, 겹치는 기간 등록에서 어느 유형이 이기는지가 모호해진다. 일 단위 UNIQUE면 겹침이 upsert로 자연히 해소된다.
- 같은 날짜에 다른 유형을 등록하면 덮어쓴다(반차 → 종일 변경이 정상 경로다).

### 2. delete_leave — 휴가 취소 (RPC · F-LOG-16)

```
delete_leave(p_from date, p_to date) RETURNS integer   -- 삭제된 행 수
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산 · security invoker |
| 처리 | 기간 내 본인 행을 삭제하고 삭제 행 수를 반환한다 |
| 클라이언트 선검증 | from > to → log.leave_invalid_range(422)만 적용한다. **366일 상한은 삭제에 걸지 않는다**(역전 판정만) |
| 출력 | 삭제된 행 수 — 0이어도 오류가 아니다("취소할 휴가가 없습니다" 안내로 처리) |
| 확인 UX | 2단계 확인(취소 → 인라인 "취소 확인"/"되돌리기") 후 호출한다 |
| 무효화 | 성공 후 invalidateAll() |

- 하루 단위 취소도 이 함수를 쓴다(p_from = p_to) — 단건 삭제 표면을 따로 두지 않는다.

### 3. useLeaves — 휴가 조회 (직접 쿼리(조회) · F-LOG-16·17)

| 항목 | 내용 |
|------|------|
| 쿼리 | leaves.select("*").eq("user_id", targetId).gte("leave_date", from).lte("leave_date", to).order("leave_date") |
| 쿼리 키 | qk.leaves(from, to, userId ?? null) — **키에는 null(본인), 질의에는 확정 uid**를 쓴다. leaves_select RLS가 "본인 OR is_my_member"라 필터 없이 조회하면 리더 세션에 팀원 휴가가 본인 캘린더에 섞인다 |
| userId 생략 | 본인(프로필 확정 전에는 질의를 보류한다) |
| 반환 | user_id · leave_date · leave_type · memo |
| 소비처 | 타임테이블의 휴가·공휴일 슬롯 차단·헤더 뱃지 표시(F-LOG-17). 팀장이 팀원 휴가를 보는 경로의 정본 소비처는 useTeamDrilldown([12_team.md](./12_team.md))이며 이 훅은 타임테이블 표시용 축이다 |

- **팀장이 팀원 휴가를 쓰는 경로는 없다** — 정책이 쓰기를 본인으로 한정하며, 이 조회 결과에 편집 UI를 붙이지 않는다.
- memo는 본인이 남긴 휴가 사유이며 기록 메모(work_log_entries.memo)와는 다른 자원이다.

### 4. useHolidays — 공휴일 조회 (직접 쿼리(조회) · F-LOG-17)

| 항목 | 내용 |
|------|------|
| 쿼리 | holidays.select("*").gte("holiday_date", from).lte("holiday_date", to).order("holiday_date") |
| 쿼리 키 | qk.holidays(from, to) — 사용자 축이 없는 전역 lookup |
| 반환 | holiday_date · name · source(API·COMPANY·MANUAL) |
| 권한 | 인증 사용자 전원. 대상자 축이 없다 |
| **쓰기** | **표면이 없다.** holidays에 등록·수정·삭제 정책이 없어 사용자 세션은 어떤 경로로도 쓸 수 없다. 데이터 공급은 sync-holidays 크론(service role)뿐이다([11_cron_jobs.md](./11_cron_jobs.md)) |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름(등록·취소 공통) |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과(등록에만 적용) |
| auth.unauthenticated | 401 | 미인증 등록·취소 시도 |
| common.validation_failed | 400 | 메모 200자 초과 |

- **refineLeaveError**(mutations/leaves.ts)가 RPC RAISE 원문(toApiError가 status 400·message=코드로 승격한 것)에 위 상태·한국어 문안을 입힌다. message가 코드 문자열 그대로일 때만 정제하고, 호출부가 이미 지정한 문안은 보존한다.

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **leaves** | 휴가 일 단위 행((user_id, leave_date) UNIQUE · 쓰기 본인 전용 · 읽기 리더 확장) |
| **holidays** | 전역 공휴일 lookup(holiday_date PK · 전원 읽기 · 쓰기 정책 없음) |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-LOG-16 | #1 · #2 · #3 | LOG-DAY |
| F-LOG-17 | #3 · #4 | LOG-DAY |

- F-TEAM-07(팀 지표 팝업의 휴가 축)은 [12_team.md](./12_team.md)가 소유하는 별도 조회(leaves 테이블에 대한 팀 화면 전용 집계 질의)를 쓴다 — useLeaves와 다른 표면이다.
- 반차 경계·근무 window 표시는 [13_work_schedules.md](./13_work_schedules.md)의 근무 window 결정 규칙을 참조한다.

## 관련 문서

- 전역 규약(계층·에러 판정·캐시) → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 공휴일 데이터 공급 크론 → [11_cron_jobs.md](./11_cron_jobs.md)
- 근무 window·반차 경계 산출 → [13_work_schedules.md](./13_work_schedules.md)
- 효율 분모 소비 → [08_efficiency.md](./08_efficiency.md)
- 팀원 휴가 집계·감사 → [12_team.md](./12_team.md)
