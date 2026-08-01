# 06_api / 09 설정 (SET)

> **대상**: SET 도메인 — 프로필 저장, 슬롯 리마인더 알림 설정, 카테고리 관리(관리자), 열람 범위 고지 상시 노출. 회사 근무 정책·메일 수신 설정은 요약만 싣는다(소유는 각각 13_work_schedules·10_mail)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 카테고리 생산성 가중치(구 F-SET-05) 표면 폐지 반영(앱 전수 0건) · 시각 입력 10분 단위 정정 · 프로필 사진·비밀번호 변경 표면이 없음을 명시 · 카테고리 이름 중복의 실제 응답 코드 정정
> **원천**: daylog/src/components/settings/{SettingsLayout,ProfileSection,NotificationSection,CategorySection,DisclosureSection,WorkTimeFields}.tsx · daylog/src/lib/data/mutations/settings.ts · daylog/src/lib/data/queries.ts · daylog/src/lib/data/work-schedules.ts (.omc/handoffs/asbuilt/component_facts.md §6 · screen_verify_20260801.md §2.7)

설정 화면(/settings)은 개인 설정과 전사 설정을 2단 배치 한 화면에 담되 쓰기 권한 축이 다르다. profiles·notification_settings·mail_settings는 전부 직접 쿼리로 **본인만** 쓴다. categories·app_settings는 전사 공용 단일 자원이라 **admin만** 쓰고 전원이 읽는다. 좌측 목차 6섹션(프로필·알림·메일 리포트·열람 범위 고지·카테고리·회사 정책) 중 카테고리·회사 정책은 admin에게만 렌더된다(SettingsLayout.tsx의 SECTIONS 필터).

이 문서는 SET 도메인이 소유하는 표면(프로필·알림·카테고리·열람 범위 고지)을 상세히 정의한다. 메일 수신 설정은 [10_mail.md](./10_mail.md)가, 회사 근무 정책은 [13_work_schedules.md](./13_work_schedules.md)가 소유하므로 여기서는 표면 목록과 한 줄 요약만 싣는다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 개인 설정 쓰기 | profiles·notification_settings는 **본인 전용** 쓰기다. notification_settings의 exclusions·exclude_weekends는 효율 분모 입력이라 타인(리더·admin)은 읽기만 하고 쓰지 못한다 |
| 전사 자원 쓰기 | categories·app_settings는 admin만 쓴다. 42501은 도메인 코드(settings.admin_only)로 좁혀 매핑한다 |
| 카테고리 삭제 없음 | categories에는 DELETE 정책이 없다 — 정리는 archived_at UPDATE(보관)뿐이며 기존 기록은 보존된다. 보관한 카테고리는 목록·기록 입력 선택지에서 빠지되 기존 기록의 표시에는 남는다 |
| 시각 입력 단위 | 근무 시작·종료와 알림 제외 시간대의 시각 입력은 **10분 단위**다(시 셀렉트 + 분 셀렉트 00·10·20·30·40·50 6선택지). 근무시간 검증 함수는 프로필·온보딩·팀원 프로필 수정 **3표면이 공유**한다. **DB에 격자 제약은 없다** — 화면이 선택지를 좁히는 방식이며, 단위 변경 전에 저장된 값은 그대로 선택지에 얹혀 값이 조용히 바뀌지 않는다 |
| 없는 표면 | 프로필 사진 업로드와 비밀번호 변경은 **표면 자체가 없다.** profiles.avatar_url 컬럼은 남아 있으나 업로드 UI가 없고, 계정 섹션(비밀번호 변경)은 컴포넌트가 없어 섹션 목록에 들지 않는다 |
| 낙관적 갱신 없음 | 이 도메인의 변이는 전부 성공 응답 후 invalidateAll()로 갱신한다. 캐시를 먼저 바꾸고 되돌리는 낙관적 패치는 쓰지 않는다 |
| 전역 규약 | 쿼리 키·에러 판정 순서(toApiError)·캐시 정책은 [01_conventions.md](./01_conventions.md)를 따른다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | 직접 쿼리(조회) | useProfile — 프로필 조회 | 본인 | — | F-SET-02 |
| 2 | 직접 쿼리(변이) | updateProfile — 표시명·시간대·근무시간 저장 | 본인 | — | F-SET-02 |
| 3 | 직접 쿼리(조회) | useIsAdmin — 관리자 판정(섹션 게이트) | 전 역할 | — | F-SET-08 |
| 4 | 직접 쿼리(조회) | useNotificationSettings | 본인 + 리더·admin 읽기 확장 | — | F-SET-03 |
| 5 | 직접 쿼리(변이) | updateNotificationSettings | 본인 | — | F-SET-03 |
| 6 | 직접 쿼리(조회) | useAllCategories / useCategories — 카테고리 목록 | 전 역할(읽기) | — | F-SET-04 |
| 7 | 직접 쿼리(변이) | createCategory | admin | — | F-SET-04 |
| 8 | 직접 쿼리(변이) | updateCategory — 이름·색 | admin | — | F-SET-04 |
| 9 | 직접 쿼리(변이) | archiveCategory | admin | — | F-SET-04 |
| 10 | 직접 쿼리(변이) | reorderCategories | admin | — | F-SET-04 |
| 11 | 직접 쿼리(조회) | useMailSettings → [10_mail.md](./10_mail.md) 소유 | 본인 | — | — |
| 12 | 직접 쿼리(변이) | updateMailSettings → [10_mail.md](./10_mail.md) 소유 | 본인 | — | — |
| 13 | 직접 쿼리(조회) | useAppSettings — 회사 근무 정책 → [13_work_schedules.md](./13_work_schedules.md) 소유 | 전 역할(읽기) | — | F-SET-07 |
| 14 | 직접 쿼리(변이) | updateAppSettings → [13_work_schedules.md](./13_work_schedules.md) 소유 | admin | — | F-SET-07 |

표면 14개 — 직접 쿼리(조회) 6 · 직접 쿼리(변이) 8. RPC·Route Handler는 없다. #11·#12·#13·#14는 다른 문서가 소유하는 표면으로의 참조다.

## 상세

### 1·2. useProfile · updateProfile — 프로필 저장 (F-SET-02)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | 조회 qk.profile · 변이 후 invalidateAll() |
| 편집 컬럼 | display_name(1~30자) · timezone(고정 13종 목록) · work_start·work_end("HH:MM") · avatarUrl(옵션 — 지정하지 않으면 건드리지 않고, null이면 지운다. **업로드 UI는 없다**) |
| 검증 | 표시명 1~30자, 근무시간은 빈값 → 10분 단위 이탈 → 종료 ≤ 시작 순서로 차단 — 위반 시 common.validation_failed(400). 이메일 필드는 읽기 전용이며 수신 주소는 가입 계정으로 고정된다 |
| 저장 방식 | **저장 버튼**으로 커밋한다(알림 섹션의 변경 즉시 저장과 다르다) |
| 무효화 | 성공 후 invalidateAll() — 근무시간은 효율 분모 폴백값이라 대시보드·효율·주간 조회도 함께 갱신된다 |

- **개인 기본 근무시간은 폴백값이다** — 그날의 daily_work_schedules 행이 있으면 그것이 우선한다([13_work_schedules.md](./13_work_schedules.md)).
- is_admin·email·disclosure_ack_at은 이 표면에서 다루지 않는다(각각 profiles_admin_guard·발급 경로·complete_onboarding 소관).

### 3. useIsAdmin — 관리자 판정 (F-SET-08)

| 항목 | 내용 |
|------|------|
| 쿼리 | profiles.select("is_admin").eq("id", user.id) |
| 반환 | boolean(null=로딩) |
| 소비처 | SettingsLayout.tsx가 이 값으로 카테고리·회사 정책 섹션의 목차·본문 노출을 필터링한다. 로딩 중(null)에는 미노출(깜빡임 방지) |

- **화면 게이트일 뿐이다.** 실제 쓰기 권한은 categories_update·app_settings_update RLS 정책(is_admin())이 다시 판정한다.

### 4·5. 알림 설정 조회·저장 (F-SET-03)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.notificationSettings |
| 컬럼 | enabled · interval_minutes(30·60) · exclusions(jsonb 배열, 시작·종료 **10분 단위**) · exclude_weekends |
| 즉시 저장 | 스위치·세그먼티드·토글 항목은 버튼 없이 변경 즉시 저장된다. 제외 시간대 추가는 "추가" 버튼 클릭 시 |
| 검증 | interval_minutes ∈ {30, 60} 아니면 common.validation_failed. 제외 구간은 종료 > 시작이어야 하며 위반 시 같은 코드 |
| 브라우저 테스트 알림 | Notification API로 로컬 알림을 띄우는 클라이언트 전용 기능이다. 서버 발송이 아니며 데이터 표면이 없다 |
| **전역 스누즈 시간 폐기** | 이 화면에 스누즈 항목이 없다. notification_settings.snooze_minutes 컬럼은 DB에 남아 있으나 이 변이는 **읽지도 쓰지도 않는다**. 스누즈는 알림센터의 알림별 축(notifications.snooze_until) 하나뿐이다 |

- **리더·admin은 읽기만 한다** — daily_work_schedules와 함께 리더 읽기 확장 4종에 포함돼 팀 효율 집계가 같은 분모 입력을 참조할 수 있지만, 쓰기는 본인 전용이다(타인이 쓰면 그 사람의 효율 점수를 조작할 수 있어서).

### 6. useAllCategories · useCategories — 카테고리 목록 (F-SET-04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.categories(전사 공용 단일 세트 — 사용자 축 없음) |
| 반환 | id · name · color · sort_order · archived_at, sort_order 오름차순 |
| useCategories | useAllCategories 결과에서 archivedAt이 없는 행만 걸러 반환(기록 입력 화면용) |
| 권한 | 인증 사용자 전원 읽기(categories_select = true) |

### 7~10. 카테고리 관리 (admin · F-SET-04)

| # | 표면 | 처리 | 실패 |
|:-:|------|------|------|
| 7 | createCategory | 활성 목록에서 이름 중복 검사(부분 UNIQUE와 같은 기준) → name(1~20자) · color(#RRGGBB) · sort_order(활성 최대+1) · created_by=본인으로 INSERT | common.validation_failed(400) — 이름 길이·색 형식·**이름 중복**(클라이언트 선검사) |
| 8 | updateCategory | name·color 부분 갱신. 이름을 바꾸면 자기 자신을 제외한 활성 목록에서 중복을 다시 검사한다 | common.validation_failed(400) |
| 9 | archiveCategory | archived_at = now() UPDATE(soft delete) | — |
| 10 | reorderCategories | 순서 배열대로 sort_order를 1..n으로 재부여(Promise.all 병렬 UPDATE) | — |

- **물리 삭제 표면이 없다.** categories에 DELETE 정책이 없어 정리는 archive뿐이다. 이름 중복 판정은 활성 행(archived_at IS NULL)에만 걸린다.
- **이름 중복은 클라이언트 선검사가 먼저 잡아 400을 낸다**("같은 이름의 카테고리가 이미 있습니다."). 409(common.conflict)는 선검사와 INSERT 사이의 경합으로 부분 UNIQUE가 직접 거부한 경우에만 나온다 — 정상 경로에서는 400이다.
- **⚠ 생산성 가중치 편집 표면(구 F-SET-05)은 폐지됐다.** 효율 산식이 v6 3축(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)으로 개편되며 업무 집중 비중·공수 배분 축이 사라졌고, 그 계수이던 categories.productivity_weight 컬럼이 0630에서 삭제됐다. **앱 소스 전수에서 productivity_weight·productivityWeight 참조가 0건**이며 updateCategory의 인자도 name·color 둘뿐이다(2026-08-01 실측). 담은 기능ID는 재채번 웨이브에서 일괄 정리한다.
- CategorySection.tsx 컴포넌트 자체에는 admin 게이트 코드가 없다 — SettingsLayout.tsx의 SECTIONS 필터(#3 useIsAdmin)에만 의존한다.
- **UPDATE 계열(#8·#9·#10)의 RLS 격리는 오류가 아니라 침묵으로 나타난다.** categories_update의 USING·WITH CHECK가 둘 다 is_admin()이라, 비관리자가 이 함수를 직접 호출하면(예: devtools) USING이 대상 행을 먼저 걸러 **0행 UPDATE로 조용히 성공**한다(라이브 SQL로 실측 확인 — 42501은 발생하지 않는다). INSERT(#7 createCategory)는 사전 행이 없어 USING이 없고 WITH CHECK만 평가되므로 비관리자 시도가 실제로 42501(→ 기본 매핑 auth.forbidden 403)을 던진다. 이 화면의 실질적 방어선은 UI 게이트(#3 useIsAdmin)뿐이다.

### 11. 열람 범위 고지 상시 노출 (F-SET-06)

DisclosureSection.tsx는 팀 리더·관리자가 볼 수 있는 범위 6종과 열람 **불가** 3항목을 카드로 상시 표시한다. **닫기·접기 컨트롤이 없다** — 팀장 열람이 성립하는 전제가 "당사자가 언제든 확인할 수 있는 고지"이기 때문이다.

| 항목 | 내용 |
|------|------|
| 데이터 표면 | 없음 — 정적 문안 표시뿐이며 조회·변이 호출이 없다 |
| 문안 공유 | 온보딩(ONB-SETUP)과 같은 모듈(components/disclosure/DisclosureContent)을 쓴다 — 두 화면의 문안이 갈리지 않게 한다 |
| 최초 기록 | disclosure_ack_at은 온보딩의 complete_onboarding RPC가 1회 기록한다([03_auth.md](./03_auth.md) F-ONB-04). 설정 화면에서 다시 확인하는 별도 커밋 동작은 없다 |

### 12·13. 메일 수신 설정 (참조)

**본 문서는 이 표면을 정의하지 않는다.** 정의는 [10_mail.md](./10_mail.md)의 useMailSettings·updateMailSettings에 있다. 설정 화면의 "메일 리포트" 섹션이 이 표면을 소비한다.

### 14·15. 회사 근무 정책 (참조 · F-SET-07)

**본 문서는 이 표면을 정의하지 않는다.** 정의는 [13_work_schedules.md](./13_work_schedules.md)의 useAppSettings·updateAppSettings에 있다.

| 항목 | 내용 |
|------|------|
| 대상 | app_settings 단일 행 — 출근 창(checkin_window_start·end) · base_work_minutes · break_minutes |
| 권한 | 읽기는 인증 사용자 전원, 쓰기는 admin만(RLS는 UPDATE라 비관리자 시도는 에러 없이 0행 UPDATE — 실질 방어선은 UI 게이트) |
| 실패 | settings.invalid_work_schedule(422) · common.validation_failed(400) |
| 화면 | 설정 화면의 "회사 정책" 섹션(admin에게만 노출) |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| common.validation_failed | 400 | 표시명·근무시간·카테고리 이름/색 형식·알림 주기·제외 구간 검증 실패 |
| common.conflict | 409 | 활성 카테고리 이름 중복이 **클라이언트 선검사를 뚫고** 부분 UNIQUE에 걸린 경우(23505 기본 매핑). 정상 경로에서는 선검사가 400으로 먼저 잡는다 |
| auth.forbidden | 403 | 비관리자의 카테고리 **생성**(createCategory, INSERT WITH CHECK 위반 → 42501 기본 매핑) 시도 |

- **카테고리·회사 정책의 UPDATE 계열 쓰기(updateCategory·archiveCategory·reorderCategories·회사 정책 저장)는 비관리자가 시도해도 에러 코드가 나지 않는다** — RLS의 USING이 대상 행을 먼저 제외해 0행 UPDATE로 조용히 성공한다(실측 확인). 이 경로들의 실질적 방어선은 UI 게이트(useIsAdmin)뿐이며, 코드가 선언한 settings.admin_only(403) 매핑은 INSERT가 아닌 이 UPDATE 경로들에서는 발화하지 않는다.

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **profiles** | 표시명·시간대·개인 기본 근무시간·avatar_url |
| **notification_settings** | 알림 사용·주기·제외 시간대·주말 제외(snooze_minutes는 이 화면이 다루지 않는다) |
| **categories** | 전사 공용 카테고리(이름·색·순서·보관). 생산성 가중치 컬럼은 0630에서 삭제됐다 |
| **mail_settings** | 메일 수신 설정 → 표면은 [10_mail.md](./10_mail.md) 소유 |
| **app_settings** | 회사 근무 정책 → 표면은 [13_work_schedules.md](./13_work_schedules.md) 소유 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-SET-01 | — (화면 레이아웃·목차 추종, API 표면 없음) | SET-MAIN |
| F-SET-02 | #1 · #2 | SET-MAIN |
| F-SET-03 | #4 · #5 | SET-MAIN |
| F-SET-04 | #6 · #7 · #8 · #9 · #10 | SET-MAIN |
| F-SET-05 | — (생산성 가중치 편집 — **표면 폐지**, 위 #7~10 비고 참조) | SET-MAIN |
| F-SET-06 | #11 | SET-MAIN · ONB-SETUP |
| F-SET-07 | #13 · #14 → [13_work_schedules.md](./13_work_schedules.md) | SET-MAIN |
| F-SET-08 | #3 | SET-MAIN |

## 관련 문서

- 전역 규약(계층·에러 판정·캐시) → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 로그인·초대 수락·온보딩 완료 → [03_auth.md](./03_auth.md)
- 메일 수신 설정·발송 이력 → [10_mail.md](./10_mail.md)
- 회사 근무 정책·일별 근무시간 → [13_work_schedules.md](./13_work_schedules.md)
- 효율 v6 3축 산식 → [08_efficiency.md](./08_efficiency.md)
