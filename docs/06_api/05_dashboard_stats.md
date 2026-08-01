# 06_api / 05 대시보드 통계 (DASH)

> **대상**: DASH 도메인의 데이터 표면 — 당일 기록률·카테고리 분포·미기록 시간대·진행 중 태스크 4위젯이 소비하는 조회와 그 파생 집계
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 폐지된 dashboard_today RPC 서술 제거(DB·생성 타입 어디에도 없다) · 진행 중 태스크 위젯의 범위가 RLS 가시 범위 전량임을 실측으로 확정
> **원천**: daylog/src/app/(app)/dashboard/page.tsx · daylog/src/components/dashboard/RecordRateCard.tsx · CategoryDonutCard.tsx · MissedSlotsCard.tsx · TasksWidget.tsx · daylog/src/lib/data/queries.ts · daylog/src/lib/data/keys.ts · daylog/src/lib/time.ts (.omc/handoffs/asbuilt/app_facts.md §0.3·§4 · screen_verify_20260801.md 갭 1)

대시보드는 **전용 표면을 하나도 갖지 않는다.** 4위젯은 다른 도메인이 소유하는 조회 훅 다섯을 그대로 구독하고, 화면에 필요한 수치를 각 컴포넌트가 렌더 시점에 산출한다. 대시보드 전용 RPC·Route Handler·변이는 없으며 읽기 전용 화면이다.

기준 일자는 서버·프로필이 아니라 **브라우저 로컬 날짜**다 — 페이지가 todayStr()로 오늘을 정해 4위젯에 같은 값을 주입한다. 기간 선택 UI는 없고 당일 고정이다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 기준 일자 | 클라이언트 로컬 날짜(todayStr) 1개를 페이지가 4위젯에 주입한다. profiles.timezone은 이 축에 쓰이지 않는다 — 슬롯 조회 내부의 경계 환산에만 쓰인다 |
| 집계 위치 | 전역 불변식은 "집계는 DB에서 수행한다(표시용 파생값 제외)"이고, 대시보드의 4수치는 **그 예외인 표시용 파생값**이다. 클라이언트가 슬롯 배열을 세어 비율·분·목록을 만든다 |
| 근무 window | 세 위젯 모두 profiles.work_start~work_end만 쓴다. **daily_work_schedules·공휴일·휴가를 반영하지 않는다** — 효율 분모 정본과 축이 다르다([08_efficiency.md](./08_efficiency.md)) |
| 권한 | 전 표면 인증 사용자 본인 기준이다. 다만 진행 중 태스크 위젯은 담당자 필터가 없어 RLS 가시 범위를 그대로 싣는다(#5 참조) |
| 로딩·실패 | 조회 훅은 로딩과 실패를 모두 null로 돌려주고 위젯은 그 상태에서 스켈레톤을 그린다 — 위젯에 오류 표시가 없다 |
| 무효화 | 전용 캐시 키가 없다. 어떤 변이든 성공 후 invalidateAll()이 걸리면 위젯이 함께 갱신된다 |
| 대시보드 전용 집계 함수 | 없다. stats_category_minutes도 대시보드는 쓰지 않는다 — 도넛은 슬롯 배열에서 직접 산출한다(상세 절 끝 참조) |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | 직접 쿼리(조회) | useDayLogs(오늘) — 당일 슬롯 + 항목 | 본인 | 범위 쿼리 | F-DASH-02 · F-DASH-03 · F-DASH-04 |
| 2 | 직접 쿼리(조회) | useProfile — 근무 window·시간대 | 본인 | — | F-DASH-02 · F-DASH-04 |
| 3 | 직접 쿼리(조회) | useNotificationSettings — 제외 시간대·주말 제외 | 본인 | — | F-DASH-02 · F-DASH-04 |
| 4 | 직접 쿼리(조회) | useAllCategories — 카테고리 이름·색 | 전원(전사 공용) | — | F-DASH-03 |
| 5 | 직접 쿼리(조회) | useTasks — 태스크 전량 | RLS 가시 범위 | — | F-DASH-05 |

- 계층별 집계는 **직접 쿼리(조회) 5 · 직접 쿼리(변이) 0 · RPC 0 · Route Handler 0**이다.
- 다섯 표면 모두 다른 문서가 소유한다 — #1·#4는 [04_worklog.md](./04_worklog.md), #2는 [03_auth.md](./03_auth.md), #3은 [09_settings.md](./09_settings.md), #5는 [06_board_tasks.md](./06_board_tasks.md)다. 이 문서는 대시보드가 그 값들을 어떻게 파생시키는지를 기술한다.

## 상세

위젯 4종의 파생 집계는 다음과 같다. 어느 것도 서버가 계산해 주지 않으며 값은 전부 렌더 시점에 만들어진다.

| 위젯 | 소비 표면 | 파생 계산 | 시간 축 |
|------|-----------|-----------|---------|
| 당일 기록률(F-DASH-02) | #1 · #2 · #3 | 분모 = 근무 슬롯 − 제외 시간대(주말 제외 설정 + 주말이면 0). 분자 = 건너뜀이 아니고 항목이 1개 이상인 슬롯 수. 백분율은 반올림 | 슬롯 수 |
| 카테고리 분포(F-DASH-03) | #1 · #4 | 기록 슬롯마다 30분을 **항목 수로 균등 분할**해 카테고리에 합산 → 반올림 후 0분 조각 제외 → 내림차순. 중앙 총계 = 기록 슬롯 수 × 30 | **점유 분** |
| 미기록 시간대(F-DASH-04) | #1 · #2 · #3 | 근무 슬롯 중 ①제외 시간대 아님 ②현재 슬롯보다 이른 시각 ③그 시각의 work_logs 행 없음인 슬롯 목록(상한 6건 표시 + 잔여 안내) | 슬롯 목록 |
| 진행 중 태스크(F-DASH-05) | #5 | 태스크 전량에서 status가 진행인 것만 필터. 조회 훅의 status → sortKey → id 정렬을 그대로 유지 | — |

### 1. useDayLogs(오늘) — 당일 슬롯 조회 (직접 쿼리(조회) · F-DASH-02·03·04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | ["logs", 오늘] — 빠른기록 호스트와 같은 키를 공유한다 |
| 소유 | [04_worklog.md](./04_worklog.md) #1. 시그니처·조건·반환은 그 문서가 정본이다 |
| 대시보드 사용 | 기록률 카드·카테고리 도넛·미기록 카드 셋이 각각 독립 구독한다. 같은 키라 왕복은 1회다 |

- 세 위젯이 같은 캐시를 보므로 카드 간 시점 불일치가 생기지 않는다.
- 도넛은 항목이 여럿인 슬롯의 30분을 **항목 수로 균등 분할**한다. 카테고리 합계가 총 기록 시간과 일치해야 하는 점유 분 축이기 때문이며, 항목마다 30분을 온전히 세는 투입 분 축은 태스크·효율 쪽 몫이다. 조각 키는 카테고리 id 고정이다 — 이름 해석에 실패한 카테고리가 둘 이상이면 표시명이 겹쳐 이름 기반 키가 충돌한다.

### 2. useProfile — 근무 window·시간대 (직접 쿼리(조회) · F-DASH-02·04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | ["profile"] |
| 대시보드 사용 | work_start·work_end로 근무 슬롯을 30분 격자로 전개한다(slotsBetween — 종료 시각은 미포함 경계) |
| 소유 | [03_auth.md](./03_auth.md) |

- **그날의 daily_work_schedules를 보지 않는다.** 자율출근으로 그날 근무시간을 바꿔도 대시보드 분모·미기록 목록은 개인 기본값을 쓴다([13_work_schedules.md](./13_work_schedules.md)).

### 3. useNotificationSettings — 제외 시간대·주말 제외 (직접 쿼리(조회) · F-DASH-02·04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | ["notification-settings"] |
| 조건 | user_id를 본인 uid로 좁혀 단건 조회한다 — notification_settings는 리더 읽기 확장 테이블이라 필터 없이 단건을 부르면 리더 세션에서 여러 행이 와 실패한다 |
| 대시보드 사용 | exclusions로 근무 슬롯을 걸러내고, exclude_weekends가 켜진 주말이면 기록률 분모를 0으로·미기록 목록을 빈 배열로 둔 뒤 안내 문구를 그린다 |
| 소유 | [09_settings.md](./09_settings.md) |

### 4. useAllCategories — 카테고리 이름·색 (직접 쿼리(조회) · F-DASH-03)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | ["categories"] — 사용자 축이 없는 전사 공용 단일 세트다 |
| 대시보드 사용 | 도넛 조각·범례의 이름과 색을 붙인다. 보관 카테고리도 표시해야 하므로 활성 필터본이 아니라 전량을 쓴다 |
| 폴백 | 이름을 못 찾으면 표시명 미분류·기본 회색으로 그린다 |
| 소유 | [04_worklog.md](./04_worklog.md) #4 |

- 도넛이 쓰는 컬럼은 id·name·color뿐이다. 구 카테고리 생산성 가중치 컬럼은 효율 v6 개편으로 삭제됐다([09_settings.md](./09_settings.md)).

### 5. useTasks — 진행 중 태스크 (직접 쿼리(조회) · F-DASH-05)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | ["tasks"] — 보드 화면과 캐시를 공유한다 |
| 조건 | tasks 전 행 select. **담당자 필터를 걸지 않는다** |
| 권한 | tasks_select 정책(user_id = auth.uid() OR is_my_member(user_id))이 가시 범위를 정한다 — **팀장 세션에는 리딩 팀원의 태스크가, 관리자 세션에는 전사 태스크가 함께 실린다** |
| 대시보드 사용 | 진행 상태만 필터해 목록으로 그린다. 마감 강조(기한 초과·오늘 마감)는 dueDate와 기준 일자의 문자열 비교다 |
| 소유 | [06_board_tasks.md](./06_board_tasks.md) |

- **이 위젯은 본인 태스크만 보여주지 않는다.** 위젯 코드가 진행 상태로만 거르고 담당자 조건을 걸지 않으며, useTasks가 RLS 가시 범위 전량을 반환하기 때문이다. 2026-08-01 실브라우저 실측에서 관리자 화면에 6건이 떴고 그중 1건이 다른 사용자 소유·다른 팀 태스크였다(본인 진행 중은 5건). 나머지 3위젯은 본인 기록만 본다 — **한 화면 안에서 위젯마다 범위 축이 다르다.**
- 요약 카운트(미완료 수·지연 수·다음 마감일)를 받아오는 표면이 없어 위젯은 목록만 그린다. 행 클릭은 화면을 떠나지 않고 태스크 상세 팝업을 열고, 그 팝업의 "칸반보드에서 열기"를 눌렀을 때만 보드 허브로 이동한다(경로 쿼리 task=).

**대시보드 전용 집계 함수는 없다.** 기록 슬롯·총 슬롯·기록률·점유 분 따위를 한 번에 돌려주는 dashboard_today 함수는 **DB에도 생성 타입에도 존재하지 않는다**(호출부 0건·생성 타입 0건, 2026-08-01 실측). 위 4위젯이 각자 클라이언트에서 값을 만들며, 그 대가로 근무 window 축이 효율 분모 정본과 갈리고 집계가 클라이언트에 남는다. **stats_category_minutes도 대시보드는 호출하지 않는다** — 도넛은 #1의 슬롯 배열에서 직접 산출하며, 그 RPC의 소유 문서는 [08_efficiency.md](./08_efficiency.md)다.

## 에러 코드

이 문서의 표면은 **도메인 에러 코드를 발화하지 않는다.** 다섯 조회 모두 브라우저 클라이언트의 직접 select이고, 실패하면 PostgREST 오류가 그대로 TanStack Query의 오류 상태가 된다. 훅은 그 경우에도 null을 돌려주므로 위젯은 스켈레톤에 머문다 — 로딩과 실패가 화면에서 구분되지 않는다.

| 상황 | 결과 |
|------|------|
| 미인증 | 프로필 조회가 null → 의존 훅이 질의를 보류. 라우트 접근 자체는 프록시 가드가 로그인으로 돌린다 |
| RLS 0행 | 오류가 아니라 빈 결과다 — 기록률 0%·도넛 빈 상태·미기록 전량으로 그려진다 |
| 조회 실패 | 훅 null → 위젯 스켈레톤 유지. 재시도 1회 후 포커스 리페치 없음 |

전역 에러 포맷과 코드 전수는 [02_errors.md](./02_errors.md) · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)에 있다.

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|--------|------|----------|
| work_logs · work_log_entries | 조회 select(항목 임베드) | 각 4정책 전부 user_id = auth.uid(). 팀 읽기 확장 없음 |
| profiles | 조회 select(단건) | profiles_select는 본인·같은 팀·admin |
| notification_settings | 조회 select(본인 uid로 좁힌 단건) | select가 본인 OR is_my_member(user_id) — 좁히지 않으면 리더 세션에서 다행 |
| categories | 조회 select | categories_select가 true — 전원 읽기, 쓰기는 admin |
| tasks | 조회 select(필터 없음) | tasks_select는 user_id = uid OR is_my_member(user_id) |

## 추적성

| 기능ID | 표면 # |
|--------|--------|
| F-DASH-01 | — (페이지 레이아웃·기준 일자 주입 · 데이터 표면 없음) |
| F-DASH-02 | #1 · #2 · #3 |
| F-DASH-03 | #1 · #4 |
| F-DASH-04 | #1 · #2 · #3 |
| F-DASH-05 | #5 |

- DASH 기능 5개를 전부 실었다. F-DASH-01은 무스크롤 격자 배치와 기준 일자 결정이라 조회 표면이 없다 — 화면 정본은 [../07_screen/04_dashboard.md](../07_screen/04_dashboard.md)다.

## 관련 문서

- 계층 정의·쿼리 키·캐시 규약 → [01_conventions.md](./01_conventions.md)
- 에러 포맷 → [02_errors.md](./02_errors.md)
- 프로필 조회 → [03_auth.md](./03_auth.md)
- 슬롯·카테고리 조회 정본 → [04_worklog.md](./04_worklog.md)
- 태스크 조회 정본 → [06_board_tasks.md](./06_board_tasks.md)
- 효율 분모 정본·카테고리 통계 RPC → [08_efficiency.md](./08_efficiency.md)
- 제외 시간대·주말 제외 설정 → [09_settings.md](./09_settings.md)
- 근무 window 결정 → [13_work_schedules.md](./13_work_schedules.md)
- 집계 함수 시그니처 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 기능 정본 → [../02_features/02_dashboard.md](../02_features/02_dashboard.md)
