# 06_api / 13 자율출근제 근무시간 (SET·LOG)

> **대상**: 일별 근무 window 조회·저장·해제(daily_work_schedules), 회사 근무 정책 조회·수정(app_settings 단일 행), 근무 window 결정 규칙
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 폐지된 set_daily_schedule RPC 서술 제거(DB·생성 타입 어디에도 없다) · 시각 입력 10분 단위 반영 · 근무 window 소비처 중 주간 히트맵이 일별 오버라이드를 반영하지 않는 비대칭 등재
> **원천**: daylog/src/lib/data/work-schedules.ts · daylog/src/lib/work-slots.ts(resolveDayWindow · computeCheckoutHm) · daylog/src/components/timetable/WorkScheduleDialog.tsx · daylog/src/components/settings/CompanyPolicySection.tsx (.omc/handoffs/asbuilt/app_facts.md §0.3 · component_facts.md §8.2·§8.6)

DayLog는 자율출근제다 — 출퇴근 실적을 기록하지 않고, 그날의 근무 window(효율 분모 산정 범위)만 자기 선언으로 정한다. 전사 정책값(출근 창·기준 근무 시간·휴게 시간)은 app_settings 단일 행이며 admin이 바꾼다. 일별 근무 window(daily_work_schedules)는 본인만 쓰며, 회사 정책값을 참고해 퇴근 시각을 자동 제안받되 최종 저장값은 사용자가 정한다.

이 도메인의 전 표면은 **직접 쿼리**다. daily_work_schedules.upsert(onConflict user_id,work_date) / delete와 app_settings.update(id=1)가 실제 경로이며, 클라이언트가 퇴근 시각을 먼저 계산해 함께 저장한다. **set_daily_schedule RPC는 존재하지 않는다** — 호출부도 생성 타입 Functions 19종에도 없다(2026-08-01 실측). 구 문서가 "DB에는 있으나 앱이 호출하지 않는다"고 적었던 서술은 폐기한다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 쓰기 권한 | daily_work_schedules는 **본인 전용** 쓰기다 — 리더도 못 쓴다. 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다. app_settings는 **admin 전용** 쓰기다 |
| 읽기 권한 | daily_work_schedules 읽기는 본인 또는 관할 리더·admin(리더 읽기 확장 4종 중 하나). app_settings는 인증 사용자 전원 읽기 |
| 근무 window 결정 | 그날 **daily_work_schedules** 행이 있으면 그 start~end(벽시계), 없으면 **profiles.work_start~work_end** 폴백. 정의처는 resolveDayWindow(lib/work-slots.ts)다. 이 규칙을 따르는 소비처는 **3곳**이다 — 타임라인 렌더(WeekCanvas.tsx) · 메일 일일 리포트(api/mail/send) · DB의 private.calc_efficiency_core(같은 순서를 적용한다). **주간 히트맵(WeekHeatmap.tsx)은 이 규칙을 따르지 않는다** — 아래 비대칭 항목 참조 |
| ⚠ 소비처 비대칭 | 주간 히트맵은 resolveDayWindow도 useWorkSchedules도 호출하지 않고 **profiles.work_start~work_end 개인 기본값만** 쓴다. 같은 날짜를 타임라인과 히트맵으로 보면 근무 window 경계가 다르게 그려질 수 있다(코드 정독으로 확인 — grep 결과 0건) |
| 시각 입력 단위 | 화면의 출퇴근·출근 창 입력은 **10분 단위**다(시 셀렉트 + 분 셀렉트 6선택지). 2026-07-31 커밋 7f9182c에서 브라우저 네이티브 time 입력을 이 조합으로 교체했다 — 네이티브 피커의 step 속성은 스피너 간격에만 반영될 뿐 선택지를 좁히지 못하기 때문이다. 저장 값 계약은 HH:MM 문자열 그대로이며 **DB에 격자 제약은 없다** |
| 퇴근 자동 계산 | computeCheckoutHm(lib/work-slots.ts) = 출근 + app_settings.base_work_minutes + break_minutes, 24:00 − 1분 클램프(자정 넘김 미지원). 사용자가 퇴근을 직접 고친 뒤에는 출근 변경이 그 값을 덮어쓰지 않는다 |
| 소프트 제약 | 출근 창(checkin_window_start~end)은 소프트 제약이다 — 창 밖 시각도 저장되며 화면이 경고 스타일로 구분 표시만 한다. DB CHECK로 막지 않는다 |
| 소급 없음 | 회사 정책 변경은 과거 daily_work_schedules 행에 소급 적용되지 않는다 |
| 전역 규약 | 쿼리 키·에러 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)를 따른다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | 직접 쿼리(조회) | useAppSettings — 회사 근무 정책 단일 행 조회 | 전 역할(읽기) | — | F-SET-07 |
| 2 | 직접 쿼리(조회) | useWorkSchedules(from, to, userId?) — 기간 내 일별 근무 window | 본인 + 리더·admin 읽기 확장 | 범위 쿼리 | F-LOG-18 |
| 3 | 직접 쿼리(변이) | upsertWorkSchedule({workDate, startTime, endTime}) | 본인 | — | F-LOG-18 |
| 4 | 직접 쿼리(변이) | deleteWorkSchedule(workDate) | 본인 | — | F-LOG-18 |
| 5 | 직접 쿼리(변이) | updateAppSettings({checkinWindowStart, checkinWindowEnd, baseWorkMinutes, breakMinutes}) | admin | — | F-SET-07 |

표면 5개 — 직접 쿼리(조회) 2 · 직접 쿼리(변이) 3. RPC·Route Handler는 없다.

## 상세

### 1. useAppSettings — 회사 근무 정책 조회 (직접 쿼리(조회) · F-SET-07)

| 항목 | 내용 |
|------|------|
| 쿼리 | app_settings.select("*").eq("id", 1).maybeSingle() |
| 쿼리 키 | qk.appSettings. staleTime 5분(전사 공통·변경 드묾, admin 저장 시 invalidateAll로 즉시 갱신) |
| 반환 | 행이 없으면 null — **하드코딩 기본값으로 대체하지 않는다.** null이면 WorkScheduleDialog가 퇴근 자동 계산·출근 프리셋을 제공하지 않는다 |
| 소비처 | 일별 근무시간 다이얼로그(프리셋·자동 계산) · 설정 화면 회사 정책 섹션 · 효율 분모(DB 함수가 직접 조회) |

### 2. useWorkSchedules — 기간 내 일별 근무 window 조회 (직접 쿼리(조회) · F-LOG-18)

| 항목 | 내용 |
|------|------|
| 쿼리 | daily_work_schedules.select("*").eq("user_id", targetId).gte("work_date", from).lte("work_date", to).order("work_date") |
| 쿼리 키 | qk.workSchedules(from, to, userId ?? null) — **키에는 null(본인), 질의에는 확정 uid**를 쓴다. daily_work_schedules_select RLS가 "본인 OR is_my_member"라 필터 없이 조회하면 리더 세션에 팀원 행이 섞인다 |
| userId 생략 | 본인(프로필 확정 전에는 질의를 보류한다 — enabled: Boolean(targetId)) |

### 3. upsertWorkSchedule — 일별 근무시간 저장 (직접 쿼리(변이) · F-LOG-18)

| 항목 | 내용 |
|------|------|
| 입력 | workDate(YYYY-MM-DD) · startTime(HH:MM) · endTime(HH:MM — 호출부가 출근+기준근무+휴게로 미리 계산해 전달) |
| 검증 | endTime > startTime — 위반 시 settings.invalid_work_schedule(422)를 클라이언트가 먼저 던진다 |
| 처리 | daily_work_schedules.upsert({user_id, work_date, start_time, end_time}, {onConflict: "user_id,work_date"}) — 하루 1행 |
| 무결성 | 최종 순서 검증은 DB CHECK(end_time > start_time)가 강제한다 |
| 화면 계약 | WorkScheduleDialog가 출근 변경 시 computeCheckoutHm으로 퇴근을 재계산해 제안하되, 사용자가 퇴근을 직접 고친 뒤에는(endEdited) 재계산이 그 값을 덮지 않는다. 출근 창 밖 입력은 에러가 아니라 경고 스타일로만 표시한다(소프트 제약) |
| 무효화 | 성공 후 invalidateAll() — 근무 window가 바뀌면 효율·대시보드·주간 조회의 분모가 바뀐다 |

- 이 표면의 실제 경로는 daily_work_schedules에 대한 **직접 upsert 하나뿐**이다. 경유하는 RPC가 없다.

### 4. deleteWorkSchedule — 일별 설정 해제 (직접 쿼리(변이) · F-LOG-18)

| 항목 | 내용 |
|------|------|
| 처리 | daily_work_schedules.delete().eq("user_id", userId).eq("work_date", workDate) |
| 의미 | 그날 행 삭제 → 근무 window가 개인 기본값(profiles.work_start~work_end)으로 폴백한다 |
| 멱등 | 0행 삭제도 성공으로 처리한다(이미 기본값 상태에서 다시 눌러도 오류가 아니다) |
| 화면 | WorkScheduleDialog의 "기본값으로 되돌리기" — 기존 행이 있을 때만 노출된다 |

### 5. updateAppSettings — 회사 근무 정책 저장 (직접 쿼리(변이) · F-SET-07)

| 항목 | 내용 |
|------|------|
| 입력 | checkinWindowStart·checkinWindowEnd(HH:MM) · baseWorkMinutes(1~1440) · breakMinutes(0~480) |
| 클라이언트 검증 | 출근 창 순서(end > start) · baseWorkMinutes 범위 · breakMinutes 범위 — 위반 시 settings.invalid_work_schedule(422) 또는 common.validation_failed(400) |
| 처리 | app_settings.update({...}).eq("id", 1) — 단일 행 |
| 코드의 서버 매핑 선언 | 코드는 42501 → settings.admin_only(403) · 23514(CHECK 위반) → settings.invalid_work_schedule(422) 오버라이드를 둔다 |
| **실측(라이브 SQL)** | app_settings_update의 USING·WITH CHECK가 둘 다 is_admin()이라, 비관리자가 이 함수를 직접 호출해도(UI 우회) **USING이 대상 행(id=1)을 먼저 제외해 0행 UPDATE로 조용히 성공한다 — 42501은 발생하지 않는다.** settings.admin_only(403) 오버라이드는 이 UPDATE 경로에서는 발화 조건(42501)이 성립하지 않아 코드상 도달 불가하다. 이 표면의 실질적 방어선은 UI 게이트(useIsAdmin — #3, [09_settings.md](./09_settings.md))뿐이다 |
| 화면 | 설정 화면의 "회사 정책" 섹션(admin에게만 노출). 진입점 컴포넌트 자체도 isAdmin !== true → null 이중 게이트를 둔다 |
| 무효화 | 성공 후 invalidateAll() — 출근 창·기준 근무·휴게가 퇴근 자동 계산과 효율 분모의 입력이다 |

- 등급 컷오프(grade_a_min·grade_b_min·grade_c_min)와 슬롯 항목 상한(max_entries_per_slot)도 같은 app_settings 행에 있지만 이 표면이 편집하지 않는다 — 이 화면은 출근 창·기준 근무·휴게 3항목만 다룬다.
- **INSERT 기반 쓰기와의 차이**: categories 생성(createCategory, [09_settings.md](./09_settings.md) #7)은 사전 행이 없어 USING이 적용되지 않고 WITH CHECK만 평가되므로, 비관리자 시도가 실제로 42501을 던진다(→ 기본 매핑 auth.forbidden 403). app_settings·categories의 UPDATE 계열은 이 논리가 적용되지 않는다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| settings.invalid_work_schedule | 422 | 일별 근무 window 순서 위반(퇴근 ≤ 출근) · 회사 정책 CHECK 위반(23514) |
| settings.admin_only | 403 | 코드가 42501 오버라이드로 선언한 코드다. **실측상 이 UPDATE 경로에서는 발화하지 않는다**(위 #5 실측 항목 참조) — RLS가 42501을 던지지 않고 0행 UPDATE로 조용히 넘어간다 |
| common.validation_failed | 400 | baseWorkMinutes·breakMinutes 범위 위반 |
| auth.unauthenticated | 401 | 세션 없이 변이 호출 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **daily_work_schedules** | 사용자별·일자별 근무 window(start_time·end_time). 하루 1행, UNIQUE(user_id, work_date) |
| **app_settings** | 단일 행(id=1) 전사 근무 정책 — 출근 창·기준 근무 시간·휴게 시간(+ 등급 컷오프·슬롯 항목 상한, 이 표면 밖) |
| **profiles** | work_start·work_end — 일별 설정이 없는 날의 폴백값 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-LOG-18 | #2 · #3 · #4 | LOG-DAY |
| F-SET-07 | #1 · #5 | SET-MAIN |

- F-LOG-18의 화면 진입점(요약 칩·다이얼로그 UI)은 [04_worklog.md](./04_worklog.md)가 소유하는 타임테이블 화면(LOG-DAY)에 있다. 본 문서는 그 데이터 표면만 정의한다.

## 관련 문서

- 전역 규약(계층·에러 판정·캐시) → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 설정 화면·회사 정책 섹션 요약 → [09_settings.md](./09_settings.md)
- 근무 window·타임테이블 렌더 소비처 → [04_worklog.md](./04_worklog.md)
- 효율 분모 산정(같은 window 규칙 참조) → [08_efficiency.md](./08_efficiency.md)
