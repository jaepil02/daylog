# LOG — 업무기록

> **대상**: 업무기록(LOG) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/timetable · daylog/src/components/timetable · daylog/src/lib/data/mutations/worklog.ts · daylog/src/lib/data/mutations/leaves.ts · daylog/src/lib/data/work-schedules.ts
> **개정일**: 2026-08-01 — 배분 투입 분·productivity_weight 폐지 반영(효율 v6) · 일별 근무시간 저장 경로를 직접 upsert로 정정(set_daily_schedule RPC 삭제) · 시각 입력 10분 단위 반영 · 건너뜀 생성 경로가 빠른기록 전용임을 명시 · 기능 ID 재채번(LOG는 번호 불변)

30분 슬롯 단위 타임테이블(LOG-DAY · /timetable)이다. 한 슬롯에 업무를 여러 개 기록할 수 있으며, 슬롯 원장(work_logs)은 슬롯당 1행을 유지하고 항목(work_log_entries)이 카테고리·메모·태스크 연결·표시 순서를 갖는다. logged_at은 UTC 30분 그리드(date_bin CHECK)의 timestamptz로 단일 저장하고 표시·경계 판정만 사용자 시간대로 변환하므로, 시간대를 바꿔도 기존 기록의 절대 시각은 변하지 않는다. 근무 window는 자율출근제에 따라 그날의 daily_work_schedules를 우선하고 없으면 개인 기본값(profiles.work_start~work_end)으로 폴백한다. 저장은 upsert_work_log RPC 1회가 항목 배열을 전량 교체하는 방식이다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-LOG-01** | 타임테이블 화면·날짜 내비게이션(피커·단축키·요일 칩·URL 정본) | /timetable?date=&slot=. date가 YYYY-MM-DD 정규식 불일치면 오늘로 폴백한다. 데스크톱 7컬럼(주 전체)·모바일 1컬럼(선택일), 이전/다음 이동은 데스크톱 ±7일·모바일 ±1일로 단일 navigate() 진입점을 지나며 URL이 정본이다. "이번 주"/"오늘" 리셋, 날짜 라벨 클릭 시 네이티브 date picker(showPicker()), 키보드 단축키(←/→=±1일·t/T=오늘·Esc=범위 취소), 모바일 요일 칩 피커, 데스크톱 요일 헤더 클릭 시 날짜 포커스 이동(title에 공휴일명·휴가 라벨 병기) | P0 |
| **F-LOG-02** | 일·주 합계 및 안내 표시 | 요일별 일 합계(기록 슬롯 수 × 30분, 0이면 "—", 휴가·공휴일 있으면 배지)와 이번 주 총 기록 시간을 툴바에 표기하고 사용 안내 문구를 상단에 둔다 | P1 |
| **F-LOG-03** | 빈 슬롯 기록 작성·기존 블록 편집 진입 | 빈 슬롯 "+" 클릭으로 그 슬롯 1개 대상 SlotEditDialog를 연다(휴가·공휴일 슬롯은 진입 차단). 기록 블록 클릭은 블록이 덮는 슬롯 전체와 기존 로그를 실어 편집창을 연다 — 휴가일이어도 기존 기록 편집은 막지 않는 의도적 비대칭이다 | P0 |
| **F-LOG-04** | 연속 동일 기록 블록 병합 표시 | 인접 슬롯의 항목 배열 전체(카테고리+메모+태스크, 순서 포함)가 같으면 하나의 블록으로 span 렌더한다 | P1 |
| **F-LOG-05** | 범위 선택 일괄 입력(드래그·버튼·Shift — 미리보기·차단 슬롯 배제·덮어쓰기 경고) | 세로 드래그(마우스 전용, 빈 칸 pointerdown→같은 요일 컬럼 내 드래그→pointerup), "범위 선택" 버튼 토글 경로(터치용), Shift+클릭 3가지로 범위를 선택한다. 앵커~hover 구간을 미리보기 하이라이트하고, 확정 범위에서 휴가·공휴일 슬롯을 자동 배제(0개면 열지 않음)하며, 이미 기록된 슬롯이 있으면 "범위에 기존 기록 N개가 포함되어 있어 저장 시 덮어써집니다" 배너를 띄운다 | P0 |
| **F-LOG-06** | 슬롯 편집 — 카테고리·메모(500자)·태스크 연결(중복 차단) | 활성 카테고리만 칩 라디오로 고르고(보관 제외), 메모는 500자+카운터(trim 후 빈 문자열은 null)다. 태스크 연결 선택지는 본인 담당 IN_PROGRESS·PLANNED·BACKLOG + 이 창에서 만든 태스크 + 초안이 가리키는 태스크다. 다른 항목이 이미 고른 태스크는 disabled로 남기고("이 슬롯의 다른 항목에 연결됨"), 저장 전 재검증은 log.duplicate_task_entry(409)다 | P0 |
| **F-LOG-07** | 슬롯 편집 중 새 태스크 인라인 생성·연결(리더·admin) | 인라인 토글 → 제목(100자) 입력 → createTask({title, teamId}) 성공 시 자동 연결 + 옵션 목록 추가. **LEADER·ADMIN 전용**(UI+RLS) — MEMBER는 tasks_insert RLS로 막혀 표면 자체가 없다. 소속 팀이 없으면 "태스크를 만들 팀이 없습니다" | P1 |
| **F-LOG-08** | 동시 진행 다중 항목(상한 없음·행 전환·삭제) | 빈 초안 push + 새 항목 활성화, 버튼에 현재 항목 수 뱃지. **개수 상한 없음**(2026-07-27 전환) — 상한 판정에 쓰이던 app_settings.max_entries_per_slot 컬럼은 0640에서 삭제됐고 work_log_entries_limit_guard는 이름과 달리 개수를 세지 않는다. 항목 2개 이상이면 압축 행 목록(role=tablist)으로 전환하고 클릭으로 활성 전환하며, 각 행 ×로 삭제한다(마지막 1개는 삭제 불가) | P0 |
| **F-LOG-09** | 직전 기록 복사 | 직전 비-skip 로그의 항목 전체를 초안으로 덮어쓴다. 보관 카테고리 항목은 제외하고 남는 게 0개면 버튼이 disabled다 | P1 |
| **F-LOG-10** | 저장·삭제(단일/범위 분기·보관 카테고리 낙하·제목 표기) | 전 항목 카테고리 필수 검증 통과 시 즉시 닫고 hms 길이에 따라 upsertWorkLogRange/upsertWorkLog를 호출한다(낙관적 UI). 기존 기록이 있을 때만 "삭제"가 노출되며 즉시 닫고 hms 전 슬롯을 Promise.all로 삭제한다. 기존 기록이 보관 카테고리를 가리키면 초안 categoryId를 ""로 낙하해 재선택을 강제한다(log.category_archived 회피). 다이얼로그 제목은 범위면 "HH:MM~HH:MM · N시간 M분", 단일이면 "HH:MM~HH:MM 기록"이다 | P0 |
| **F-LOG-11** | 건너뜀 슬롯 표시·해제·재기록(생성 경로 없음) | skipped=true거나 항목 0개인 슬롯을 "건너뜀" 라벨 셀로 렌더한다. 셀 안 "해제"는 deleteWorkLog로 행을 삭제해 빈 슬롯으로 복귀시키고, 셀 본체 클릭은 새 기록 입력으로 취급한다. **타임테이블에는 건너뜀을 만드는 표면이 없다** — skipped=true를 세우는 유일한 경로는 빠른기록 모달의 "건너뛰기"이며(F-QUICK-06) 슬롯 편집창에도 건너뜀 토글이 없다. 히트맵에는 해제 버튼이 없고 셀 스타일만 있다 | P1 |
| **F-LOG-12** | 24시간 확장 구간(기록 있으면 자동 펼침) | 상단(00:00~근무시작)·하단(근무종료~24:00) 확장 로우를 클릭으로 펼침/접기 한다. 근무 외 기록이 1건이라도 있으면 기본 펼침이고, 접힌 라벨에는 "· 기록 N건"을 붙인다 | P1 |
| **F-LOG-13** | 현재 시각 라인·근무 window 톤다운·제외/주말 표시 | 오늘이 표시 범위에 있고 현재 슬롯이 렌더 목록에 있을 때만 현재 시각 라인을 그린다(1분 간격 + 탭 복귀 갱신). 요일별 근무 window 밖 슬롯은 톤다운 처리(입력은 막지 않음), 제외 시간대·주말도 표시만 한다 | P1 |
| **F-LOG-14** | 동시 진행 시각 표현·블록 툴팁 | 단일 카드는 대표 태스크(entries[0], 없으면 메모→카테고리명) + "+N" 뱃지 + "30분"을 보인다. 병합 블록은 시간범위·듀레이션→태스크→메모(clamp 1~6)→카테고리 점 최대 4개+"외 N건 동시" 순으로 구성하고, 툴팁(title)에 항목 전체(카테고리·태스크·메모)를 나열한다 | P1 |
| **F-LOG-15** | ?slot= 딥링크 자동 편집·스크롤 | 대시보드 미기록 링크 등으로 ?slot= 진입 시 해당 슬롯 편집창을 자동으로 열고, 근무 외 슬롯이면 확장 구간을 펼친 뒤 scrollIntoView(block:"center")로 스크롤한다 | P1 |
| **F-LOG-16** | 휴가 등록·변경·취소(기간 전개 RPC·유형 3종·메모·검증) | 날짜 헤더 우측 진입 버튼(휴가 있으면 "휴가 변경·취소", 없으면 "휴가 등록"). 시작·종료 date 입력(자동 보정), 역전·366일 초과는 각각 log.leave_invalid_range·log.leave_range_too_long(422)로 차단한다. 유형은 FULL·HALF_AM·HALF_PM 3종이고 메모는 200자다. set_leave RPC가 기간을 일자별 행으로 전개해 멱등 upsert하고, 취소는 2단계 확인 후 delete_leave RPC로 처리한다(366일 상한은 삭제에 미적용) | P0 |
| **F-LOG-17** | 휴가·공휴일 슬롯 차단·표시(반차 경계·잔존 기록 경고·헤더 뱃지) | 공휴일이면 하루 전체, 휴가면 유형별 범위의 빈 슬롯을 disabled 회색 처리한다(기존 기록 편집 경로는 열려 있다). 반차 경계는 제외 시간대 중 근무시간 중앙과 겹치는 구간으로 산출한다(없으면 중앙을 30분 내림). 휴가일에 기록이 남아 있으면 삭제하지 않고 경고 토스트만 띄우며, 요일 헤더는 공휴일을 우선 표시하고 없으면 휴가 뱃지(종일/오전 반차/오후 반차)를 붙인다 | P0 |
| **F-LOG-18** | 자율출근 일별 근무시간 설정(10분 단위 셀렉트·퇴근 자동 계산·소프트 창·되돌리기) | 그날 설정이 있으면 tonal "근무 09:20~18:20", 없으면 outlined "기본 09:00~18:00"을 보인다(본인 전용 — 리더도 못 쓴다). 출근 시각 프리셋 칩(회사 출근 창 사이 30분 간격)과 직접 입력을 제공하며, **직접 입력은 네이티브 time 입력이 아니라 시·분 셀렉트(10분 단위)** 다(커밋 7f9182c). 퇴근은 출근+기준 근무+휴게로 자동 계산해 제안하되 사용자가 직접 고친 뒤에는 덮어쓰지 않는다. 회사 출근 창 밖은 소프트 경고(에러 아님)이고 퇴근≤출근은 settings.invalid_work_schedule(422)로 차단한다. **저장은 RPC가 아니라 daily_work_schedules 직접 upsert**(하루 1행 · RLS가 본인만 허용)이고 "기본값으로 되돌리기"는 그날 행을 삭제해 개인 기본값으로 폴백한다 | P0 |
| **F-LOG-19** | 기록 저장 데이터 계약(upsert_work_log 전량 교체·낙관 패치·선검증·에러 정제) | 30분 경계·항목 검증 → 낙관적 캐시 패치 → upsert_work_log RPC → invalidateAll() 순으로 저장한다. 항목 배열은 전량 교체이며(부분 수정 경로 없음) 배열 순서가 곧 sort_order다. 연속 구간 저장은 슬롯당 RPC 1회(Promise.all)라 한 트랜잭션이 아니다 — 중간 실패 시 앞선 저장이 남지만 실패 경로에서도 invalidateAll로 서버 정본을 회수한다. 30분 경계 검증(log.invalid_slot/422), 항목 배열 선검증(0개→400·메모 500자 초과→400·taskId 중복→log.duplicate_task_entry/409, 항목 수 상한 검사는 없음), RAISE 원문 코드를 상태·한국어 문안으로 승격하는 에러 정제를 거친다 | P0 |
| **F-LOG-20** | 항목 프로젝트 귀속(D6 스냅샷 · 직접 지정·자동 상속) | 기록 항목의 프로젝트 귀속이다(0780 · work_log_entries.project_id). **태스크를 고른 항목에는 필드가 없다** — 서버(upsert_work_log)가 태스크의 프로젝트를 강제 상속하며 클라이언트 값을 무시한다. 태스크 없는 항목에만 셀렉트가 뜨고(첫 옵션 "선택 안 함(간접 업무)") 후보는 **본인 활성 투입 프로젝트**뿐이다(후보 0건이면 셀렉트 자체 미노출 · 서버 검증은 my_project_ids — 위반은 project.not_member 422). 귀속은 **기록 시점 스냅샷**이라 이후 태스크의 프로젝트를 옮겨도 과거 기록은 불변이다(2026-08-02 실브라우저 ↔ DB 대조로 실증). 인접 블록 병합 판정(sameEntry)이 귀속 차이를 포함한다 — 빠뜨리면 범위 저장이 뒤 슬롯 귀속을 덮는다 | P1 |

---

## 슬롯·항목 모델

| 항목 | 규칙 |
|------|------|
| 슬롯 원장 | work_logs — 슬롯당 1행. UNIQUE(user_id, logged_at)로 중복 저장을 DB가 막는다. 카테고리·메모·태스크 연결을 갖지 않는다 |
| 기록 항목 | work_log_entries — 슬롯 1행에 항목 N행. 카테고리(필수)·메모(선택·500자)·태스크 연결(선택)·표시 순서를 갖는다 |
| 항목 상한 | **없다**. 상한 판정에 쓰이던 app_settings.max_entries_per_slot 컬럼은 0640에서 삭제됐고, work_log_entries_limit_guard는 이름과 달리 개수를 세지 않고 건너뜀 슬롯 여부만 본다 |
| 건너뜀 | work_logs.skipped=true는 기록도 미기록도 아닌 셋째 상태이며 분모에서 빠진다. 건너뜀 슬롯은 항목을 가질 수 없다(log.entry_on_skipped_slot·409). 생성 경로는 빠른기록 모달 하나뿐이다(F-QUICK-06) |
| 투입 분 | 항목이 놓인 슬롯당 30. 여러 업무에 걸쳐 합산하면 슬롯당 30이 중복 계상된다 |
| 점유 분 | 기록 슬롯 수 × 30. 항목 수와 무관하게 항상 30분이라 완전 가산이다 |
| 폐지된 축 | **배분 투입 분**(슬롯 30분을 카테고리 productivity_weight 비례로 나누던 축)은 효율 v6에서 폐지됐다. categories.productivity_weight 컬럼도 0630에서 삭제됐다 — 시간 축은 투입 분·점유 분 **둘뿐**이다 |
| 동시 진행 밀도 | Σ항목 수 ÷ 기록 슬롯 수(표시 전용) |
| 중복 연결 | 같은 슬롯에 같은 태스크를 두 번 연결할 수 없다(부분 UNIQUE work_log_entries_slot_task_uidx) |
| 저장 경로 | upsert_work_log RPC가 슬롯 upsert + 항목 전량 교체를 처리한다(원자적 단일 슬롯 단위) |

---

## 자율출근제

| 항목 | 규칙 |
|------|------|
| 저장 | daily_work_schedules — (user_id, work_date) PK · 시작·종료 시각 · 종료 > 시작 CHECK. 쓰기는 본인만(RPC 없이 직접 upsert·delete), 읽기는 본인과 리딩 팀 팀장·관리자 |
| 자동 계산 | 퇴근 = 출근 + 기준 근무(app_settings.base_work_minutes, 기본 450분) + 휴게(break_minutes, 기본 60분) |
| 휴게 | 퇴근 시각 자동 계산 전용이며 효율 분모의 성분이 아니다. 분모에서 특정 구간을 빼려면 알림 설정의 제외 시간대를 쓴다 |
| 출근 창 | 회사 정책의 출근 창(checkin_window_start~end, 기본 08:30~10:30)은 소프트 제약이라 창 밖 입력을 차단하지 않고 구분 표시만 한다 |
| 폴백 | 미설정일은 profiles.work_start~work_end. 화면·효율·리마인더가 같은 폴백을 쓴다(private.calc_efficiency_core가 정의처, lib/work-slots.ts는 크론 경로 복제본) |

---

## 관련 테이블

**work_logs**(슬롯 원장) · **work_log_entries**(기록 항목) · **categories**(전사 공용) · **tasks**(항목의 태스크 연결) · **leaves**(휴가 일 단위 행) · **holidays**(공휴일) · **daily_work_schedules**(일별 근무 window) · **profiles**(개인 기본 근무시간·시간대) · **app_settings**(출근 창·기준 근무·휴게)

RPC **3종**: **upsert_work_log** · **set_leave** · **delete_leave**. 일별 근무시간은 RPC를 쓰지 않는다 — set_daily_schedule은 0640에서 삭제됐고 화면이 daily_work_schedules를 직접 upsert·delete한다. 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md), 스키마 정본은 [../05_database/03_work_logs.md](../05_database/03_work_logs.md) · [../05_database/11_calendar.md](../05_database/11_calendar.md) · [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| log.invalid_slot | 422 | 30분 경계가 아닌 시각 입력(F-LOG-19) |
| project.not_member | 422 | 투입 중이 아닌 프로젝트를 직접 지정한 저장 시도(F-LOG-20 — 0780) |
| log.category_archived | 422 | 보관된 카테고리로 신규 기록 시도(F-LOG-06·10) |
| log.entry_limit_exceeded | 422 | 슬롯 항목 수 상한 초과 코드 — **상한을 폐지해 현재 발화하지 않으며** 앱의 하위 호환 매핑만 존치한다 |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 항목 추가 시도(F-LOG-08) |
| log.duplicate_task_entry | 409 | 같은 슬롯에 같은 태스크를 중복 연결(F-LOG-06) |
| log.task_not_yours | 422 | 복합 FK 위반 — 타인 담당 태스크 연결 시도(F-LOG-06) |
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름(F-LOG-16) |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과(F-LOG-16) |
| settings.invalid_work_schedule | 422 | 일별 근무 window CHECK 위반 — 퇴근 ≤ 출근(F-LOG-18) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |
| common.not_found | 404 | 소유 자원 아님(RLS 0행) |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [04_quick_record.md](./04_quick_record.md) | 빠른 기록이 같은 upsert_work_log 경로를 공유한다 |
| [06_board_tasks.md](./06_board_tasks.md) | 항목의 태스크 연결·투입 시간 집계·자동 착수 전이(auto_start_task), 슬롯 편집 중 태스크 신규 생성(F-LOG-07 — 생성 권한은 F-BOARD-02와 같은 축) |
| [05_weekly.md](./05_weekly.md) | 히트맵 뷰가 같은 타임테이블 화면 안의 뷰 토글이다 |
| [02_dashboard.md](./02_dashboard.md) | 당일 기록률·카테고리 분포의 집계 근거 |
| [07_ai_summary.md](./07_ai_summary.md) | 기간 내 기록 항목을 요약 입력으로 사용 |
| [08_efficiency.md](./08_efficiency.md) | 기록 충실도(가중 30)의 산출 근거, 근무 window 소스 공유. 폐지된 업무 집중 비중·공수 정확도는 더 이상 이 도메인을 입력으로 쓰지 않는다 |
| [09_settings.md](./09_settings.md) | 카테고리 목록·회사 근무 정책의 정본(F-SET-05·07) · 시각 입력 10분 단위 컨트롤 공유(F-SET-03) |
| [14_team.md](./14_team.md) | 팀장·관리자는 기록 원문이 아니라 집계 함수 반환값만 본다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/04_worklog.md](../03_requirements/04_worklog.md)
- 화면 정본: [../07_screen/05_worklog.md](../07_screen/05_worklog.md)
- 데이터 정본: [../05_database/03_work_logs.md](../05_database/03_work_logs.md) · [../05_database/11_calendar.md](../05_database/11_calendar.md)
- API 정본: [../06_api/04_worklog.md](../06_api/04_worklog.md) · [../06_api/13_work_schedules.md](../06_api/13_work_schedules.md) · [../06_api/14_leaves.md](../06_api/14_leaves.md)
