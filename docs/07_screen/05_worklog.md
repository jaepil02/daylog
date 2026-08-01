# 05. 업무기록 (LOG)

> **대상**: LOG-DAY (+ 화면 내 요소 3종 — SlotEditDialog · WorkScheduleDialog · LeaveDialog)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — WorkScheduleDialog의 시각 입력을 네이티브 time에서 **10분 단위 시·분 셀렉트**로 정정(커밋 7f9182c) · 건너뜀 생성 경로가 QUICK-MODAL 단독임을 명시
> **원천**: daylog/src/app/(app)/timetable/page.tsx · components/timetable/{TimetableView,WeekCanvas,SlotEditDialog,WorkScheduleDialog}.tsx · components/leave/LeaveDialog.tsx · lib/data/mutations/{worklog,leaves,work-schedules}.ts (.omc/handoffs/asbuilt/component_facts.md §8·§9.10 · screen_verify_20260801.md §2.2 · app_facts.md §1.3)

LOG-DAY는 타임라인(일간)과 히트맵(주간) 두 뷰를 SegmentedButton으로 토글하는 **단일 화면**이다. 히트맵 뷰의 상세 명세는 [07_weekly.md](./07_weekly.md)가 별도로 담당하며, 본 문서는 타임라인 뷰·날짜 내비게이션·슬롯 편집·휴가·자율출근 근무시간을 담는다. 구 WEEK-HEATMAP 화면코드는 폐지되어 라우트/timetable/week는 리다이렉트 스텁으로만 남는다(README 참조).

---

## LOG-DAY — 타임테이블(일간 타임라인 + 주간 히트맵 뷰 토글)

| 항목 | 내용 |
|------|------|
| 화면코드 | LOG-DAY |
| 라우트 | /timetable |
| 접근권한 | 비인증 차단→/login / 팀원·팀장·관리자 전원 허용(본인). 역할 게이트 없음(roleGateOf가 null 반환) |
| 우선순위 | P0 |

**목적**: 30분 슬롯 단위로 업무를 기록·조회·수정하고, 휴가·자율출근 근무시간을 관리한다.

**진입경로**: 네비 "타임테이블", 대시보드 미기록 슬롯 딥링크(?date=&slot=), 알림 딥링크.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 타임테이블 화면 진입·날짜 내비게이션 | /timetable?date=&slot=(date 정규식 불일치는 오늘 폴백, URL이 정본). 데스크톱 7컬럼/±7일, 모바일 1컬럼/±1일. 날짜 라벨 클릭→네이티브 date picker, ←/→=±1일·t=오늘·Esc=범위 취소 키보드 단축키, 모바일 요일 칩 피커, 요일 헤더 클릭→포커스 이동 | F-LOG-01 |
| 일·주 합계 및 안내 표시 | 요일별 일 합계(기록 슬롯×30분, 휴가·공휴일은 뱃지로 대체), 이번 주 총 기록 시간, 사용 안내 문구 | F-LOG-02 |
| 빈 슬롯 기록 작성·기존 블록 편집 진입 | + 버튼으로 SlotEditDialog(단일). 기록 블록 클릭 시 블록이 덮는 슬롯 전체 + 기존 로그로 편집창(휴가일이어도 기존 기록 편집은 막지 않는 의도적 비대칭) | F-LOG-03 |
| 연속 동일 기록 블록 병합 표시 | 인접 슬롯의 **항목 배열 전체**(카테고리+메모+태스크, 순서 포함)가 같으면 하나의 블록으로 span 렌더 | F-LOG-04 |
| 범위 선택 일괄 입력 | 세로 드래그(마우스 전용)·"범위 선택" 버튼(터치 대체)·Shift+클릭 3경로. 미리보기 하이라이트, 휴가·공휴일 슬롯 자동 배제(0개면 열지 않음), 기존 기록 포함 시 덮어쓰기 경고 배너 | F-LOG-05 |
| 건너뜀 슬롯 표시·해제·재기록 | skipped=true거나 항목 0개 슬롯을 "건너뜀" 라벨로 렌더, 셀 안 "해제"로 deleteWorkLog(슬롯 행 삭제=빈 슬롯 복귀), 클릭 시 새 입력 취급. **이 화면에는 건너뜀을 만드는 경로가 없다** — 생성은 QUICK-MODAL의 "건너뛰기" 버튼 하나뿐이고(앱 전체 유일), 타임라인·히트맵은 해제와 덮어쓰기만 한다. SlotEditDialog에도 건너뜀 토글이 없다 | F-LOG-11 |
| 24시간 확장 구간 | 상단(00:00~근무시작)·하단(근무종료~24:00) 펼침/접기. 근무 외 기록이 1건이라도 있으면 기본 펼침, 접힌 라벨에 "· 기록 N건" | F-LOG-12 |
| 현재 시각 라인·근무 window 톤다운·제외/주말 표시 | 오늘이 표시 범위에 있으면 현재 슬롯 위치에 라인(1분 갱신), 근무 window 밖 슬롯은 톤다운, 제외 시간대·주말 표시(입력은 막지 않음) | F-LOG-13 |
| 동시 진행 시각 표현·블록 툴팁 | 단일 카드는 대표 항목+"+N" 뱃지, 병합 블록은 시간범위→태스크→메모→카테고리 점(최대 4개)+"외 N건 동시". 툴팁에 항목 전체 목록 | F-LOG-14 |
| ?slot= 딥링크 자동 편집 + 스크롤 | 대시보드 미기록 링크 등 진입 시 해당 슬롯 편집창 자동 열기, 근무 외면 확장 구간을 펼친 뒤 scrollIntoView | F-LOG-15 |
| 휴가 등록·변경·취소 | LeaveDialog 진입(H3 참조) | F-LOG-16 |
| 휴가·공휴일 슬롯 차단·표시 | 공휴일이면 하루 전체, 휴가면 유형별 범위의 빈 슬롯을 disabled(회색+aria-label). **기존 기록 편집 경로는 열려 있음**. 반차 경계는 효율 분모 산식과 동일 산출, 요일 헤더에 공휴일·휴가 뱃지 | F-LOG-17 |
| 자율출근 근무시간 설정 | WorkScheduleDialog 진입(H3 참조) | F-LOG-18 |
| 기록 저장 데이터 계약 | upsert_work_log RPC 전량 교체(부분 수정 없음), 낙관적 캐시 패치+실패 롤백, 30분 경계·항목 배열 선검증, 에러 문안 정제 | F-LOG-19 |

**주요 UI 요소**: PageHeader, DateNavigator, 근무시간 설정 버튼, 휴가 등록 버튼, 뷰 전환 SegmentedButton(타임라인/히트맵), WeekCanvas 그리드(요일×슬롯).

**레이아웃·스크롤·모바일**: 루트가 AppShell 잔여 높이를 받는 flex 컨테이너. 타임라인은 .tc-canvas{flex:1;min-height:0;overflow:auto} 자체 스크롤(헤더 행 sticky), 히트맵은 .wh-grid-wrap 동일 원칙. 페이지 자체는 스크롤하지 않는다(§5-4). 모바일은 useIsDesktop()(md=768) 기준 1컬럼+±1일 이동+요일 칩 피커로 전환.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | profile·categories·allCategories·logs·tasks·settings·leaves·holidays·schedules 9종 도착까지 캔버스형 스켈레톤(휴가·공휴일도 게이트에 포함해 클릭 통과 방지) |
| 빈 상태 | 히트맵은 logs.length===0이면 EmptyState(+타임라인 전환 CTA). 타임라인은 빈 슬롯이 곧 화면(전용 빈 상태 없음) |
| 에러 | mutation 실패 시 toast.apiError. 화면 레벨(조회 자체) 에러 바운더리는 확인 못 함 |
| 권한거부 | 해당 없음(역할 가드 없음) |

**데이터 연동**

- useCategories/useAllCategories/useTasks/useNotificationSettings/useProfile/useRangeLogs/useLeaves/useHolidays/useWorkSchedules 조회. **낙관적 갱신**: work_logs 계열(upsertWorkLog/upsertWorkLogRange/deleteWorkLog)은 낙관적(beginOptimisticLogs/rollbackLogs). **휴가·근무시간 mutation은 낙관적이 아니다**(명시 주석 "낙관적으로 닫지 않는다"). 저장 → RPC **upsert_work_log** → **work_logs**·**work_log_entries**(전량 교체, sort_order=배열 순서) → invalidateAll().

**담은 기능ID**: F-LOG-01 · F-LOG-02 · F-LOG-03 · F-LOG-04 · F-LOG-05 · F-LOG-06 · F-LOG-07 · F-LOG-08 · F-LOG-09 · F-LOG-10 · F-LOG-11 · F-LOG-12 · F-LOG-13 · F-LOG-14 · F-LOG-15 · F-LOG-16 · F-LOG-17 · F-LOG-18 · F-LOG-19

**비고**: **⚠ 실측 결함(U-9)** — 히트맵 뷰(WeekHeatmap)는 useWorkSchedules를 호출하지 않고 profile.workStart/End 고정값만 써서 자율출근제(daily_work_schedules)를 반영하지 않는다. 타임라인(WeekCanvas)은 반영한다 — 같은 주를 두 뷰로 보면 근무 window 기준이 갈릴 수 있다. **⚠ 실측 결함(U-10)** — 히트맵은 useLeaves/useHolidays를 import하지 않아 휴가·공휴일 슬롯 입력 차단이 없다 — 타임라인에서 막히는 입력이 히트맵 셀 클릭에서는 통과한다. 두 건 모두 07_weekly.md에도 병기한다.

---

### LOG-DAY 내 요소 — SlotEditDialog(기록 작성·수정)

**노출 위치**: WeekCanvas 빈 셀/블록/건너뜀 클릭, WeekHeatmap 셀 클릭(뷰 전환 없이 제자리 편집).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 카테고리 선택 | 활성 카테고리만 칩(role=radiogroup), 보관 카테고리 제외 | F-LOG-06 |
| 메모 입력(500자) | maxLength=500 + 카운터, 항목 2개 이상이면 rows 3→2, 저장 시 trim 후 빈 문자열이면 null | F-LOG-06 |
| 태스크 연결 + 중복 차단 | 선택지=본인 담당 IN_PROGRESS·PLANNED·BACKLOG + 이 창에서 만든 태스크. 다른 항목이 쓴 태스크는 disabled+안내, 뚫려도 저장 전 log.duplicate_task_entry(409) | F-LOG-06 |
| 새 태스크 만들어 연결 | 인라인 토글→제목(100자)→createTask({title,teamId}), 성공 시 자동 연결. **리더·admin 전용**(MEMBER는 RLS tasks_insert가 막아 표면 자체를 안 냄) | F-LOG-07 |
| 동시 진행 항목 추가(상한 없음) | 빈 초안 push + 새 항목 활성화, 2026-07-27 v5 전환으로 개수 상한 폐지(가중치 비례 배분) | F-LOG-08 |
| 항목 행 목록·활성 전환·삭제 | 항목 2개 이상일 때만 압축 행 목록(role=tablist), 클릭=활성 전환. 마지막 1개는 삭제 불가 | F-LOG-08 |
| 직전 기록 복사 | 직전 비-skip 로그의 항목 전체를 초안으로 덮어씀. 보관 카테고리 항목 제외, 남는 게 0개면 버튼 disabled | F-LOG-09 |
| 저장(단일/범위 자동 분기) | 전 항목 카테고리 필수 검증 → 통과 시 즉시 닫고 hms 길이에 따라 upsertWorkLogRange/upsertWorkLog | F-LOG-10 |
| 기록 삭제 | 기존 기록이 있을 때만 "삭제" 노출, 즉시 닫고 hms 전 슬롯에 deleteWorkLog를 Promise.all | F-LOG-10 |
| 보관 카테고리 프리필 낙하 | 기존 기록이 보관 카테고리를 가리키면 초안 categoryId를 ""로 낙하해 재선택 강제 | F-LOG-10 |

**주요 UI 요소**: 항목 압축 행 목록, 카테고리 칩, 메모 TextArea, 태스크 연결 Select, "새 태스크 만들어 연결", "동시 진행 항목 추가", 다이얼로그 제목(범위 HH:MM~HH:MM·N시간 M분 / 단일 HH:MM~HH:MM 기록).

**상태·에러**: 범위 저장 시 기존 기록 덮어쓰기 경고. 카테고리 미선택 시 활성화+인라인 에러("항목 N의 카테고리를 선택해 주세요."). 저장은 닫은 뒤 백그라운드 반영(낙관적). 무스크롤은 "압축 행 목록+활성 항목 1개만 편집기 노출" 구조로 CSS 트릭이 아니라 콘텐츠 설계로 확보한다 — 항목 수가 매우 많을 때 실제 잘림 여부는 확인 못 함(브라우저 실측 필요).

**데이터 연동**: upsertWorkLog/upsertWorkLogRange/deleteWorkLog → **work_logs**·**work_log_entries**. createTask(보드 교차, useTaskCreateTeams가 리더는 ledTeams·admin은 전체 팀 후보 제공) → **tasks**.

---

### LOG-DAY 내 요소 — WorkScheduleDialog(근무시간 설정)

**노출 위치**: /timetable 날짜 헤더 "근무 HH:MM~HH:MM"/"기본 HH:MM~HH:MM" 버튼(본인 전용 — 리더도 타인 것을 못 씀).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 출근 시각 프리셋 칩 | app_settings.checkinWindowStart~End 사이 30분 간격 칩. app_settings가 null이면 프리셋 미제공 | F-LOG-18 |
| 퇴근 자동 계산 | 출근+baseWorkMinutes+breakMinutes로 제안(24:00−1분 클램프). 사용자가 직접 고친 뒤에는 덮어쓰지 않음(endEdited) | F-LOG-18 |
| 출근 창 밖 소프트 경고 | checkinWindow 밖이면 경고 스타일 + "저장은 되지만 창 밖으로 표시됩니다." — 에러가 아니다 | F-LOG-18 |
| 근무시간 저장 | daily_work_schedules에 onConflict:user_id,work_date upsert(하루 1행) | F-LOG-18 |
| 기본값으로 되돌리기 | 기존 행이 있을 때만 노출, 그날 행 삭제 → 개인 기본값 폴백(0행 삭제도 멱등 성공) | F-LOG-18 |

**주요 UI 요소**: 출근 프리셋 칩, 출근·퇴근 시각 입력(**시 셀렉트와 분 셀렉트 조합, 분은 10분 단위 6선택지**), 창 밖 경고 문구, 자동계산 안내, 미설정일 폴백 안내("지금은 기본 근무시간(09:00~18:00)이 적용 중"). 2026-07-31 커밋 7f9182c에서 브라우저 네이티브 time 입력을 이 조합으로 교체했다 — 네이티브 피커의 step 속성은 스피너 간격에만 반영될 뿐 선택지 자체를 좁히지 못하고 브라우저마다 동작이 달라, 단위를 강제하려면 선택지를 직접 소유해야 하기 때문이다. 값 계약은 "HH:MM" 문자열 그대로다.

**상태·에러**: 출퇴근 순서 검증(퇴근≤출근 시 필드 에러+토스트, 최종 강제는 DB CHECK → settings.invalid_work_schedule/422). **낙관적 갱신 아님**(await 후 toast, invalidateAll()만).

**데이터 연동**: upsertWorkSchedule/deleteWorkSchedule(직접 테이블 upsert, RPC 아님) → **daily_work_schedules**. 회사 정책 조회는 **app_settings**(id=1 단일 행, staleTime 5분).

---

### LOG-DAY 내 요소 — LeaveDialog(휴가 등록)

**노출 위치**: /timetable 날짜 헤더 "휴가 등록"/"휴가 변경·취소" 버튼(본인 휴가만, useLeaves 본인 uid 필터).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 휴가 기간 입력 + 자동 보정 | 시작·종료 date input, 시작일을 종료일보다 뒤로 옮기면 종료일이 따라 이동. "총 N일이 일자별로 등록됩니다." | F-LOG-16 |
| 휴가 기간 검증(역전·366일) | from>to→log.leave_invalid_range(422), 366일 초과→log.leave_range_too_long(422) | F-LOG-16 |
| 휴가 유형 선택 | FULL·HALF_AM·HALF_PM 3종 Select(단일 축, 구 사유 분류 VACATION/SICK 폐기) | F-LOG-16 |
| 휴가 메모(200자) | maxLength=200+카운터, trim 후 빈 값이면 null | F-LOG-16 |
| 휴가 등록·갱신 | set_leave RPC가 기간을 일자별 행으로 전개, ON CONFLICT (user_id, leave_date) DO UPDATE 멱등 upsert | F-LOG-16 |
| 휴가 취소(2단계 확인) | "휴가 취소"→인라인 확인 문구+"취소 확인"/"되돌리기"→delete_leave RPC | F-LOG-16 |
| 반차 다일 입력 안내 | 기간 2일 이상+유형 FULL 아님이면 "기간 전체에 같은 반차가 적용됩니다."(차단 아닌 안내) | F-LOG-16 |
| 휴가 효율 영향 안내 | "종일은 그날 효율 분모에서 전부, 반차는 해당 반일이 제외됩니다" 캡션 | F-LOG-16 |

**주요 UI 요소**: 시작/종료일, 전개 일수 미리보기, 유형 Select, 메모, **액션은 본문이 아니라 Dialog 고정 푸터**(무스크롤 계약상 낮은 뷰포트 버튼 잘림 방지).

**상태·에러**: 클라이언트는 UX 선검증, 정본은 DB. **낙관적으로 닫지 않는다**(전개 행수가 효율 분모를 바꾸므로 성공 응답까지 대기). 저뷰포트 대응이 세 다이얼로그 중 가장 명시적(@media(height<720px)/(height<680px)/(width<640px) 3단 축소).

**데이터 연동**: set_leave/delete_leave RPC → **leaves**.
