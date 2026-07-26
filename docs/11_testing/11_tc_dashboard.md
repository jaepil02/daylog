# 11. 대시보드(DASH) 상세 테스트 케이스

> **대상**: DayLog 대시보드 도메인 — 기능 6개(F-DASH-01~06) · 요구사항 8개(REQ-DASH-01~08)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). 카테고리 분포의 기대값을 **항목당 30분 투입 분**으로 뒤집고 TC-DASH-02-B1을 동시 진행 검증으로 재작성했다(D-17)
> **개정일**: 2026-07-26 — TC-DASH-04-N2 기대 결과를 /board?task={id} + 제자리 패널로 개정
> **원천**: [../02_features/02_dashboard.md](../02_features/02_dashboard.md) · [../03_requirements/03_dashboard.md](../03_requirements/03_dashboard.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(dashboard_today · 분모 window) · [../07_screen/04_dashboard.md](../07_screen/04_dashboard.md) · [01_test_strategy.md](./01_test_strategy.md)

DASH-HOME(/dashboard)은 최초 확인 완료 후의 진입점이며 **변이가 없는 조회 전용 화면**이다. 집계는 dashboard_today 함수 1회 호출로 채우므로 검증의 핵심은 "카드에 뜬 숫자가 DB 집계와 같은가"와 "분모가 효율 분모 단일 정본과 같은가" 둘이다. 카드마다 개별 쿼리를 두면 같은 날짜에 서로 다른 분모가 계산될 수 있고, 그 어긋남은 화면에서 보이지 않는다 — 그래서 전 케이스가 **함수 반환값과 화면 표시값의 대조**를 판정 기준으로 둔다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | 계정 M1(팀원 · 최초 확인 완료 · timezone Asia/Seoul) |
| 당일 근무 window | daily_work_schedules 미설정 → profiles 폴백 09:00~18:00(18슬롯) · 제외 점심 2슬롯 → **기준 분모 16슬롯** |
| 당일 기록 | 기록 슬롯 6개(카테고리 2종 이상 분산 · 그중 1개는 항목 2개 · 그중 1개는 **항목 6개**(상한 슬롯 — 동시 진행 검증용)) · skipped 슬롯 1개 · 미기록 슬롯 다수 |
| 보관 카테고리 | archived_at 설정 카테고리 1종 + 그 카테고리로 남긴 당일 기록 1건(이름·색 유지 검증용) |
| 진행 태스크 | M1 담당 status = IN_PROGRESS 태스크 2건 이상(sort_key 동률 1쌍 포함) |
| 근무시간 카드 | daily_work_schedules 설정일(예 10:00~19:00) 1일과 미설정일 1일을 각각 준비 |
| 분모 0 일자 | 공휴일 1일 · 종일 휴가 1일 · 반차(오전) 1일 |
| 대량 데이터 | 미기록 칩 20개 이상 · 진행 태스크 20건 이상(무스크롤·내부 스크롤 검수용) |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. holidays는 시드 또는 공휴일 동기화 크론 1회 실행으로 채워야 분모 검증이 성립한다.

---

## F-DASH-01 당일 기록률  P0

**근거 REQ**: REQ-DASH-01(기록률 산출 — 분모는 REQ-EFF-05 단일 정본 소비 · 미도래 슬롯 제외 · tz 기준 일자 경계) · REQ-DASH-02(백분율·진행 바·미기록 수 표시 · 기록 대상 없음과 아직 기록 없음 구분)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-01-N1 | 정상 | P0 | 당일 기록 6슬롯·근무 종료 이후 시각 | /dashboard 진입 | 기록률 백분율 + 진행 바 + 미기록 슬롯 수 표시 | dashboard_today() 반환의 logged_slots·total_slots·log_rate가 화면 표시값과 일치. 기준 픽스처에서 6 ÷ 16 [DATA-DASH-01] | F-DASH-01·REQ-DASH-01 |
| TC-DASH-01-N2 | 정상 | P0 | skipped 슬롯 1개 존재 | 기록률 분자 확인 | 건너뜀 슬롯이 기록으로 세어지지 않는다 | logged_slots는 skipped = false 행만 센다. skipped 슬롯은 분자·분모 양쪽에서 빠진다 | REQ-DASH-01·REQ-QUICK-08 |
| TC-DASH-01-N3 | 정상 | P0 | 근무 중 시각(예 14:00) | 기록률 분모 확인 | 아직 도래하지 않은 슬롯이 분모에서 빠진다 | total_slots 상한 = 근무 종료 시각과 현재 시각 중 이른 값. 오전에 조회한 값과 종일 조회한 값이 다르며 그것이 정상이다 | REQ-DASH-01 |
| TC-DASH-01-B1 | 경계 | P1 | 근무 window 전량 기록(미기록 0) | /dashboard 진입 | 100% 표시 · 미기록 수 0 | log_rate = 1.0. **1을 초과하지 않는다** | REQ-DASH-02 |
| TC-DASH-01-B2 | 경계 | P1 | 반차(오전) 일자 · 오후 슬롯 전량 기록 | 해당 일자 조회 | 100% 표시 | 반차 제외 후 남은 슬롯이 분모이며 제외 구간의 기록은 분자에서도 빠져 log_rate ≤ 1이 유지된다 | REQ-DASH-02·REQ-EFF-05 |
| TC-DASH-01-Z1 | 시간대 | P0 | timezone Asia/Seoul · 자정 인접 슬롯 존재 | 당일 범위 경계 확인 | KST 당일 범위만 집계 | 일자 경계를 tz 자정으로 잡아 **UTC 절대 시각 범위 술어**로 조회한다. logged_at에 함수를 씌운 일자 변환을 쓰지 않는다 | REQ-DASH-01·REQ-GLB-03 |
| TC-DASH-01-Z2 | 시간대 | P1 | 기록 생성 후 timezone을 Asia/Seoul → UTC로 변경 | /dashboard 재조회 | 기록률 분모·표시 시각이 새 시간대로 재환산 | work_logs.logged_at 값은 불변이며 화면 귀속 일자만 이동한다(AC-04) | REQ-GLB-03 |
| TC-DASH-01-X1 | 엣지 | P0 | 당일 기록 0건 | /dashboard 진입 | "아직 기록 없음" 안내 + 0% | logged_slots = 0 · total_slots > 0. 기록 대상 없음과 **다른 문안**이어야 한다 | REQ-DASH-02·REQ-CMN-07 |
| TC-DASH-01-X2 | 엣지 | P0 | 당일이 공휴일(holidays 등록) | /dashboard 진입 | "기록 대상 없음" 안내 | total_slots = 0. 0%가 아니라 분모 부재 문안이다 | REQ-DASH-01·REQ-EFF-05 |
| TC-DASH-01-X3 | 엣지 | P0 | 당일 종일 휴가(leaves FULL) | /dashboard 진입 | "기록 대상 없음" 안내 | total_slots = 0 | REQ-DASH-01·REQ-EFF-05 |
| TC-DASH-01-X4 | 엣지 | P1 | exclude_weekends = true · 당일 토요일 | /dashboard 진입 | "기록 대상 없음" 안내 | total_slots = 0. exclude_weekends = false로 바꾸면 주말에도 분모가 생긴다 | REQ-DASH-01 |
| TC-DASH-01-X5 | 엣지 | P1 | 그날 daily_work_schedules 설정(10:00~19:00) | /dashboard 진입 | 분모가 개인 기본값이 아닌 그날 값 기준 | 일별 스케줄이 profiles 폴백보다 우선한다 | REQ-DASH-01·REQ-LOG-25 |
| TC-DASH-01-E1 | 오류 | P0 | 최초 확인 미완료(onboarded_at NULL) | /dashboard 진입 | 초기 확인 화면으로 유도 | auth.onboarding_required(403) — 대시보드를 빈 값으로 렌더링하지 않는다 | REQ-ONB-03 |
| TC-DASH-01-S1 | 보안 | P0 | 미인증 | /dashboard 직접 접근 | /login으로 리다이렉트 후 원경로 복귀 | auth.unauthenticated(401) | REQ-AUTH-04 |
| TC-DASH-01-S2 | 보안 | P0 | M2 세션 | M1 기준으로 대시보드 집계 조회 시도 | 해당 진입 경로가 없다 | dashboard_today()는 인자가 없고 auth.uid() 고정이다 — 대상 지정 수단이 시그니처에 없음을 확인한다 | REQ-GLB-02·REQ-AUTH-06 |

---

## F-DASH-02 카테고리 분포  P0

**근거 REQ**: REQ-DASH-03(카테고리별 **투입 분** 합 차트 · **점유 분 병기** · categories.color 사용 · DB 집계 · 보관 카테고리 이름·색 유지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-02-N1 | 정상 | P0 | 당일 카테고리 2종 이상 기록 | /dashboard 진입 | 카테고리별 비중 차트(categories.color 반영) | stats_category_minutes 반환과 화면 값이 일치 [DATA-DASH-02] | F-DASH-02·REQ-DASH-03 |
| TC-DASH-02-N2 | 정상 | P0 | 항목 2개인 슬롯 1개 포함 | 차트 합계 확인 | 그 슬롯 기여분이 카테고리 **둘 다 30분씩**이며 그 슬롯의 카테고리 합계는 60분이다 | **투입 분 = 항목이 놓인 슬롯당 30**이며 항목 수로 나누지 않는다. 그 슬롯의 점유 분은 여전히 30이고 **투입 합이 점유를 넘는 것이 정상**이다 | REQ-DASH-03·REQ-GLB-06 |
| TC-DASH-02-B1 | 경계 | P1 | 한 슬롯에 항목 6개(상한) | 그 슬롯의 투입 분·점유 분·동시 진행 밀도 확인 | 여섯 카테고리에 **각 30분** · 그 슬롯 점유 30분 · 밀도 6.0 | 상한이 6이라도 항목당 투입 분은 30 그대로다 — 항목 수는 밀도에만 반영된다. dashboard_today가 occupied_minutes·concurrency를 함께 반환하므로 클라이언트가 entry_count ÷ logged_slots를 직접 나누지 않는다 | REQ-DASH-03·REQ-GLB-06 |
| TC-DASH-02-N3 | 정상 | P1 | 병행 기록이 있는 당일 | 비중 합계와 시간 라벨 확인 | 비중 합이 100% · 시간 라벨에 **총 N시간(점유 M시간)** 병기 | 비중은 Σ투입 분으로 정규화해 합이 100%가 되고, 절대 시간은 투입 분으로 표기하되 점유 분을 함께 실어 근무 시간으로 오독되지 않게 한다 | REQ-DASH-03·REQ-GLB-06 |
| TC-DASH-02-X1 | 엣지 | P0 | 보관 카테고리로 남긴 당일 기록 존재 | /dashboard 진입 | 보관 카테고리도 원래 이름·색으로 표시 | archived_at IS NOT NULL 행도 조인이 끊기지 않는다(보관은 soft delete) | REQ-DASH-03·REQ-SET-10 |
| TC-DASH-02-X2 | 엣지 | P1 | 당일 기록 0건 | /dashboard 진입 | 빈 차트 + 빈 상태 안내 | 반환 0행 | REQ-DASH-03·REQ-CMN-07 |
| TC-DASH-02-S1 | 보안 | P0 | M2 세션 | M1의 분포가 섞이는지 확인 | M2 자신의 데이터만 표시 | stats_category_minutes는 invoker이며 RLS 소유자 격리를 그대로 통과한다 — 타 계정 기여분 0 | REQ-GLB-02 |

---

## F-DASH-03 미기록 시간대 안내  P1

**근거 REQ**: REQ-DASH-04(빈 슬롯 산출 — 제외 집합이 REQ-DASH-01 분모와 동일 · 미도래 슬롯 제외) · REQ-DASH-05(칩 선택 시 LOG-DAY 해당 슬롯 선택 상태 진입)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-03-N1 | 정상 | P1 | 근무 window 내 미기록 슬롯 존재 | /dashboard 진입 | 미기록 시간 칩 목록 노출 | 근무 슬롯 중 work_logs 행이 없는 logged_at 목록. **skipped 슬롯은 칩에 나타나지 않는다**(기록도 미기록도 아닌 셋째 상태) | F-DASH-03·REQ-DASH-04 |
| TC-DASH-03-N2 | 정상 | P1 | 제외 시간대·주말 설정 반영 | 칩 목록 확인 | 점심 구간·주말 슬롯이 칩에 없다 | 제외 집합이 기록률 분모와 **동일 정의**임을 대조 | REQ-DASH-04 |
| TC-DASH-03-N3 | 정상 | P1 | 칩 존재 | 칩 선택 | 해당 일자 /timetable로 이동하고 그 슬롯이 선택·포커스 상태 | 변이 없음(네비게이션). URL 쿼리와 조회 키가 동기화된다 | REQ-DASH-05·REQ-LOG-13 |
| TC-DASH-03-C1 | 동시성·정합 | P0 | 기록률 100% 상태 | 기록률과 칩 목록 동시 확인 | 100%인데 칩이 남아 있지 않다 | 두 값이 **같은 제외 집합**을 써야 성립하는 모순 부재 판정. 하나라도 어긋나면 실패다 | REQ-DASH-04 |
| TC-DASH-03-Z1 | 시간대 | P1 | timezone Asia/Seoul | 칩 시각 표기 확인 | 칩이 벽시계 시각으로 표시 | UTC 저장분을 tz로 환산해 표시 | REQ-DASH-04·REQ-GLB-03 |
| TC-DASH-03-X1 | 엣지 | P1 | 근무일 전량 기록 완료 | /dashboard 진입 | "미기록 시간대 없음" 빈 상태 | 반환 0행 | REQ-DASH-04·REQ-CMN-07 |
| TC-DASH-03-X2 | 엣지 | P1 | 근무 중 시각 | 칩 목록 확인 | 아직 도래하지 않은 슬롯이 칩에 없다 | 미도래 제외가 기록률 분모와 같은 상한을 쓴다 | REQ-DASH-04 |

---

## F-DASH-04 진행 중 태스크 위젯  P1

**근거 REQ**: REQ-DASH-06(본인 담당 IN_PROGRESS 태스크를 sort_key, id 순 요약 · 제목·우선순위·마감일 · TASK-DETAIL 이동 · 빈 상태)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-04-N1 | 정상 | P1 | IN_PROGRESS 태스크 2건 이상 | /dashboard 진입 | 제목·우선순위·마감일이 sort_key, id 순으로 표시 | tasks에서 user_id = 본인 AND status = IN_PROGRESS 조회 결과와 일치 | F-DASH-04·REQ-DASH-06 |
| TC-DASH-04-N2 | 정상 | P1 | 위젯 항목 존재 | 항목 선택 | /board?task={id} 이동 후 태스크 상세 **패널** 열림 | 변이 없음(네비게이션) · 네비 강조가 업무 보드에 머문다 | REQ-DASH-06 |
| TC-DASH-04-X1 | 엣지 | P1 | IN_PROGRESS 0건 | /dashboard 진입 | 빈 상태 안내 | 반환 0행 | REQ-DASH-06·REQ-CMN-07 |
| TC-DASH-04-X2 | 엣지 | P2 | sort_key 동률 태스크 2건 | 새로고침 반복 | 순서가 매번 동일 | sort_key에 UNIQUE가 없어 동률이 가능하므로 **id 동률 해소**가 정렬을 결정적으로 만든다 | REQ-DASH-06 |
| TC-DASH-04-T1 | 상태전이 | P1 | 기록 항목에 태스크를 새로 연결(BACKLOG 태스크) | /dashboard 재조회 | 그 태스크가 위젯에 나타난다 | auto_start_task 트리거가 BACKLOG·TODO → IN_PROGRESS로 전이시킨 결과가 반영된다 | REQ-BOARD-25 |
| TC-DASH-04-S1 | 보안 | P0 | L1(팀장) 세션 | 대시보드 위젯 확인 | 팀원 태스크가 아니라 **본인 담당** 태스크만 표시 | tasks_select는 팀장에게 팀원 태스크도 열지만 위젯 조회는 user_id = auth.uid()로 좁힌다. 정책 확장이 화면 의미를 바꾸지 않음을 확인 | REQ-DASH-06·REQ-TEAM-02 |

---

## F-DASH-05 오늘 근무시간 카드  P1

**근거 REQ**: REQ-DASH-07(근무 시작·종료·남은 슬롯 수 표시 · daily_work_schedules 우선 profiles 폴백 · **폴백 여부 구분 표기** · 설정 다이얼로그 진입 · 저장 후 캐시 무효화)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-05-N1 | 정상 | P1 | 그날 daily_work_schedules 설정(10:00~19:00) | /dashboard 진입 | 10:00~19:00과 남은 슬롯 수 표시 · **그날 설정값임을 표기** | daily_work_schedules(user_id, work_date) 행 값과 일치 | F-DASH-05·REQ-DASH-07 |
| TC-DASH-05-N2 | 정상 | P1 | 그날 daily_work_schedules 미설정 | /dashboard 진입 | 09:00~18:00 표시 · **기본값 적용임을 구분 표기** | profiles.work_start·work_end 폴백. 두 상태의 표기가 같으면 실패다 | REQ-DASH-07·REQ-LOG-25 |
| TC-DASH-05-N3 | 정상 | P1 | 카드 진입점 존재 | 카드에서 근무시간 설정 열기 | 근무시간 설정 다이얼로그가 **단일 레이어**로 열림 | 모달 위 모달 없음 | REQ-DASH-07·REQ-CMN-06 |
| TC-DASH-05-C1 | 동시성·정합 | P0 | 근무시간을 09:00~18:00에서 09:00~15:00으로 저장 | 저장 직후 대시보드 확인 | 기록률·미기록 칩이 새 분모로 즉시 갱신 | set_daily_schedule 저장 후 **기록률·미기록 칩 캐시가 함께 무효화**된다. 분모만 바뀌고 화면이 옛 값을 유지하면 실패다 | REQ-DASH-07 |
| TC-DASH-05-B1 | 경계 | P1 | 근무 종료 시각 이후 조회 | 남은 슬롯 수 확인 | 0으로 표시(음수 없음) | 남은 슬롯 = max(0, 미도래 슬롯 수) | REQ-DASH-07 |
| TC-DASH-05-X1 | 엣지 | P1 | 출근 창(08:30~10:30) 밖 시각(예 07:00)으로 설정 | 저장 후 카드 확인 | 저장은 성공하고 **창 밖임을 구분 표시**만 한다 | 출근 창은 소프트 제약이라 거부하지 않는다 — 대응 에러 코드가 없는 것이 정상이다 | REQ-LOG-24 |
| TC-DASH-05-E1 | 오류 | P1 | 종료 시각 ≤ 시작 시각으로 저장 시도 | 저장 | 오류 통지 | log.invalid_work_schedule(422). CHECK보다 RPC가 먼저 잡는다 | REQ-LOG-23 |

---

## F-DASH-06 카드 높이 제한 · 무스크롤 배치  P2

**근거 REQ**: REQ-DASH-08(카드 최대 높이 지정 · 넘치는 목록은 카드 내부 스크롤 · 375px 폭 세로 재배치 · 페이지 세로 스크롤 0)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-DASH-06-N1 | 정상 | P2 | 대량 데이터(미기록 칩 20개 이상·진행 태스크 20건 이상) · 1920×1080 | /dashboard 진입 | 페이지 세로 스크롤 0 · 카드가 잔여 높이 안에 배치 | 스크롤 위치 측정값으로 판정한다 — 육안 확인만으로는 1~2px 오버플로를 놓친다 | F-DASH-06·REQ-DASH-08 |
| TC-DASH-06-N2 | 정상 | P2 | 위와 동일 | 넘치는 목록 스크롤 | 미기록 칩·진행 태스크 카드 **내부에서만** 스크롤 | 스크롤 소유자가 데이터 영역 하나다. 조상 요소 중복 스크롤 0건 | REQ-DASH-08·REQ-CMN-02 |
| TC-DASH-06-B1 | 경계 | P2 | 뷰포트 768 경계 | 767·768에서 각각 확인 | 768에서 배치가 전환되고 767에서 모바일 배치 | 오프바이원 0건 | REQ-DASH-08·REQ-CMN-10 |
| TC-DASH-06-X1 | 엣지 | P2 | 뷰포트 375×667 | /dashboard 진입 | 카드가 세로 스택으로 재배치되고 잘림 없음 | body 가로 오버플로 0 | REQ-DASH-08·REQ-NFR-03 |
| TC-DASH-06-X2 | 엣지 | P2 | 1440 이상 광폭 | /dashboard 진입 | 남는 폭을 여백이 아니라 컬럼 수·밀도로 사용 | 불필요한 max-width 잔여 여백 0 | REQ-DASH-08 |

---

## 커버리지 확인 (DASH 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-DASH-01 | 당일 기록률 | P0 | REQ-DASH-01·02 | TC-DASH-01-N1~S2(15) | N·B·Z·X·E·S |
| F-DASH-02 | 카테고리 분포 | P0 | REQ-DASH-03 | TC-DASH-02-N1~S1(7) | N·B·X·S |
| F-DASH-03 | 미기록 시간대 안내 | P1 | REQ-DASH-04·05 | TC-DASH-03-N1~X2(7) | N·C·Z·X |
| F-DASH-04 | 진행 중 태스크 위젯 | P1 | REQ-DASH-06 | TC-DASH-04-N1~S1(6) | N·X·T·S |
| F-DASH-05 | 오늘 근무시간 카드 | P1 | REQ-DASH-07 | TC-DASH-05-N1~E1(7) | N·B·C·X·E |
| F-DASH-06 | 카드 높이 제한 · 무스크롤 배치 | P2 | REQ-DASH-08 | TC-DASH-06-N1~X2(5) | N·B·X |

- **기능 6/6 매핑 · 누락 0** — F-DASH-01~06 전수가 ≥1 TC를 갖는다.
- **REQ 8/8 매핑 · 누락 0** — REQ-DASH-01~08 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **47**.
- 도메인 에러 코드 커버: common.validation_failed(400)·common.not_found(404)는 조회 파라미터·소유 자원 부재 경로로 [21](./21_tc_global_nfr_tec.md)이 전수 담당하고, 본 파일은 auth.unauthenticated(401 — TC-DASH-01-S1) · auth.onboarding_required(403 — TC-DASH-01-E1) · log.invalid_work_schedule(422 — TC-DASH-05-E1)을 커버한다. 조회 전용 도메인이라 고유 변이 에러 코드가 없다.
- **분모 단일 정본 대조**: TC-DASH-01-N1·N3·X2·X3·X4·X5와 TC-DASH-03-C1이 대시보드 쪽 증빙이며, 여섯 소비처 전체 일치 판정은 [06](./06_critical_test_cases.md) CT-WIN-02와 [17](./17_tc_efficiency.md) TC-EFF-03-C1이 담당한다.

## 관련 문서

- 기록 슬롯·근무 window 원천 → [12_tc_worklog.md](./12_tc_worklog.md)
- 분모 단일 정본 전수 검증 → [17_tc_efficiency.md](./17_tc_efficiency.md) · [06_critical_test_cases.md](./06_critical_test_cases.md) CT-WIN-*
- 진행 태스크 원천 → [15_tc_board_tasks.md](./15_tc_board_tasks.md)
- 검증 SQL(DATA-DASH-*) → [02_backend_testing.md](./02_backend_testing.md)
- 무스크롤·스크롤 격리 공통 → [03_frontend_testing.md](./03_frontend_testing.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
