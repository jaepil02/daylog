# 06_api / 09 설정 (SET)

> **대상**: SET 도메인 — 프로필·프로필 사진·비밀번호 변경, 알림 설정, 카테고리 관리(관리자), 열람 범위 고지, 피열람 이력 진입
> **작성일**: 2026-07-25
> **개정일**: 2026-07-29 — 알림 설정에서 **스누즈 시간 항목을 뺀다**. 스누즈는 알림센터의 알림별 축(notifications.snooze_until)뿐이고 전역 기본값은 소비처가 없다. notification_settings.snooze_minutes는 하위 호환 존치 컬럼이 되며 저장 경로가 값을 싣지 않는다
> **원천**: [../02_features/09_settings.md](../02_features/09_settings.md)(F-SET-01~11) · [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) · [../05_database/02_categories.md](../05_database/02_categories.md) · .omc/handoffs/design_contract.md(D-10 카테고리 전사 공용 · D-12 열람 감사) · [../../0724_meet.md](../../0724_meet.md)(2번 프로필 사진 · 3번 카테고리 관리자 전용)

설정 화면은 개인 설정과 전사 설정이 한 화면에 있으나 권한 축이 다르다. 프로필·알림·메일 수신은 본인 전용이고, **카테고리와 회사 근무 정책은 관리자만 쓴다**(전원 읽기).

**카테고리는 전사 공용 단일 세트다**(D-10) — user_id가 없고 인증 사용자 전원이 읽으며 관리자만 쓴다. 사용자별 카테고리가 아니므로 팀장 드릴다운·팀 간 분포 비교가 성립하고, productivity_weight를 관리자만 편집하므로 자기 채점이 불가능하다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 개인 설정 쓰기 | profiles · notification_settings · mail_settings는 본인만 쓴다. 팀장·관리자가 대신 설정하지 않는다 — 알림 설정은 효율 분모 입력이라 타인이 쓰면 그 사람의 점수를 조작할 수 있다 |
| profiles 관리자 축 | 관리자는 profiles를 읽고 쓸 수 있다(계정 관리). 단 **is_admin 컬럼은 가드가 따로 잠근다** — 본인 UPDATE에서의 변경은 거부되고 마지막 관리자의 강등도 거부된다 |
| 전사 설정 쓰기 | categories · app_settings는 관리자만 쓴다(settings.admin_only 403). 화면 비활성화는 사용성이고 판정은 RLS다 |
| 보관 = soft delete | 카테고리 정리는 archived_at UPDATE다. **DELETE 정책이 없다** — 물리 삭제는 기록이 참조하는 한 FK가 막고, 참조되지 않은 카테고리까지 지울 수 있게 열면 분류 체계가 조용히 사라진다 |
| Storage | 아바타는 avatars 버킷을 쓴다. 경로 규약 {user_id}/{filename}이며 읽기는 인증 사용자 전원, 쓰기·삭제는 경로 첫 세그먼트가 본인이거나 관리자다. 태스크 첨부용 task-files 버킷은 이 설정 표면과 무관하다(정본 [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)) |
| 알림 설정 값 | interval_minutes ∈ {30, 60} · exclusions는 jsonb 배열. 위반은 settings.invalid_notification_config(422). snooze_minutes는 갱신 대상이 아니다(미사용 존치 컬럼) |
| 낙관적 갱신 | 토글 계열(알림 켬·끔, 주말 제외)에만 적용한다. 카테고리 생성·보관·순서 변경은 서버 확정 후 갱신한다 |
| 무효화 | 알림 설정·근무시간 변경 후 ['dashboard-today'] · ['efficiency', …] · ['logs-week', …]을 함께 무효화한다 — 분모 입력이 바뀌면 기록률이 바뀐다 |

## 표면 요약

| # | 계층 | 이름 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|-------------|--------|
| 1 | 조회 | useProfile — 프로필 조회 | 본인 | — | F-SET-01 |
| 2 | 변이 | updateProfile | 본인·관리자 | — | F-SET-01 |
| 3 | 변이(Storage) | uploadAvatar · removeAvatar | 본인·관리자 | — | F-SET-02 |
| 4 | 변이 | changePassword | 본인 | — | F-SET-03 |
| 5 | 조회 | useNotificationSettings | 본인 | — | F-SET-04 |
| 6 | 변이 | updateNotificationSettings | 본인 | — | F-SET-04 |
| 7 | 조회 | useCategories | 전 역할(읽기) | — | F-SET-06 |
| 8 | 변이 | createCategory | **관리자** | — | F-SET-06 |
| 9 | 변이 | updateCategory(이름·색·가중치) | **관리자** | — | F-SET-06·08 |
| 10 | 변이 | archiveCategory · restoreCategory | **관리자** | — | F-SET-07 |
| 11 | 변이 | reorderCategories | **관리자** | — | F-SET-06 |
| 12 | 변이 | acknowledgeDisclosure — 열람 범위 고지 확인 | 본인 | — | F-SET-10 |
| 13 | 조회(참조) | 피열람 이력 — **my_access_history() 경유** | 본인 | 오프셋 | F-SET-11 |
| 14 | 조회(참조) | 회사 근무 정책 — **app_settings 경유** | 전 역할 읽기·관리자 쓰기 | — | F-SET-09 |

- 표면 14개 중 조회 5 · 변이 9이며 RPC·Route Handler는 없다. #13·#14는 다른 문서가 소유하는 표면으로의 참조다.
- 테스트 알림 발송(F-SET-05)은 브라우저 알림 API 호출이라 서버 표면이 없다.

## 상세

### 1·2. useProfile · updateProfile — 프로필 (F-SET-01)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(select) · 변이(update) |
| 쿼리 키 | ['profile'] |
| 편집 컬럼 | display_name(1~30자) · timezone · work_start · work_end(개인 기본 근무시간) · avatar_url |
| 잠금 컬럼 | **is_admin** — 본인 UPDATE에서의 변경은 profiles_admin_guard가 거부한다(team.not_admin 403). email은 인증 계정의 사본이라 앱에서 바꾸지 않는다 |
| 관리자 축 | 관리자는 타인 프로필의 표시명을 정정하고 is_admin을 부여·해제할 수 있다. 마지막 관리자의 해제는 profiles_last_admin_guard가 거부한다(team.last_admin_protected 409) |
| 검증 | work_end > work_start. 위반은 settings.invalid_work_policy(422) |
| 무효화 | 근무시간 변경은 분모를 바꾸므로 대시보드·효율·주간 키를 함께 무효화한다 |

- **개인 기본 근무시간은 폴백값이다** — 그날의 daily_work_schedules 행이 있으면 그것이 우선한다([13_work_schedules.md](./13_work_schedules.md)).
- **시간대를 바꿔도 기존 기록의 절대 시각은 불변**이며 표시만 달라진다(D-11). 기록별 시간대를 따로 저장하지 않는다.

### 3. uploadAvatar · removeAvatar — 프로필 사진 (Storage · F-SET-02 · 미팅 2)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(Supabase Storage) |
| 버킷 | **avatars**(공개 읽기). 태스크 첨부용 task-files는 이 표면과 무관하다 |
| 경로 | {user_id}/{filename} — 첫 세그먼트가 소유 판정 축이다 |
| 권한 | 읽기는 인증 사용자 전원(팀 화면의 아바타 표시), 쓰기·삭제는 경로 첫 세그먼트가 본인이거나 관리자 |
| 검증 | 용량·MIME를 앱에서 선검증하고 Storage 정책이 이중으로 막는다. 초과는 settings.avatar_too_large(413), 허용 목록 밖 형식은 settings.avatar_type_blocked(415) |
| 후처리 | 업로드 성공 후 profiles.avatar_url에 경로를 기록한다(#2 변이). 두 단계가 나뉘므로 업로드만 성공하고 경로 기록이 실패하면 고아 오브젝트가 남는다 — 같은 경로에 덮어쓰므로 다음 업로드가 회수한다 |
| 삭제 | 오브젝트 삭제 후 avatar_url을 NULL로 되돌린다 |

- **읽기를 인증 사용자 전원에게 여는 이유**: 팀 화면·태스크 카드의 담당자 아바타가 같은 팀 밖 사용자에게도 보여야 하는 경우(관리자 화면)가 있고, 아바타는 표시명과 같은 급의 공개 식별 정보다.

### 4. changePassword — 비밀번호 변경 (F-SET-03)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | 현재 비밀번호 · 새 비밀번호 |
| 처리 | 현재 비밀번호로 재인증한 뒤 새 비밀번호를 설정한다 |
| 실패 | auth.invalid_credentials(401) — 현재 비밀번호 불일치 · common.validation_failed(400) — 정책 미달 |
| 구분 | 로그인 상태의 변경이라 재인증이 필요하다. 링크 기반 재설정은 [03_auth.md](./03_auth.md)가 소유한다 |

### 5·6. 알림 설정 (F-SET-04)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(select) · 변이(update) |
| 쿼리 키 | ['notification-settings'] |
| 컬럼 | enabled · interval_minutes(30·60) · exclusions(jsonb 배열) · exclude_weekends (snooze_minutes는 보내지 않는다) |
| 권한 | **쓰기는 본인만**이다. 읽기는 본인 또는 관할 리더·관리자(리더 읽기 확장 4종) |
| 리더 읽기 근거 | exclusions·exclude_weekends가 **효율 분모 입력**이라 리더가 못 읽으면 팀 집계에서 폴백으로 떨어져 같은 하루의 기록률이 갈린다 |
| 실패 | settings.invalid_notification_config(422) — 주기가 허용 값이 아니거나 제외 구간 형식 오류 |
| 무효화 | 분모가 바뀌므로 대시보드·효율·주간 키를 함께 무효화한다 |

- 제외 시간대는 기본값으로 점심 1구간을 둔다. 휴게 시간(app_settings.break_minutes)과 겹쳐 빼지 않는다 — 휴게는 분모 성분이 아니라 퇴근 시각 자동 계산 전용이며, 겹쳐 빼면 두 번 차감된다.

### 7. useCategories — 카테고리 목록 (F-SET-06)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['categories'] |
| 권한 | **인증 사용자 전원**(categories_select가 true) |
| 반환 | id · name · color · sort_order · productivity_weight · archived_at |
| 정렬 | sort_order · id |
| 필터 | 기록 입력 화면은 archived_at IS NULL만 표시하고, 설정 화면은 보관본까지 표시한다 |

### 8~11. 카테고리 관리 (관리자 · F-SET-06·07·08)

| # | 표면 | 처리 | 실패 |
|:-:|------|------|------|
| 8 | createCategory | name(1~20자) · color(#RRGGBB) · sort_order · productivity_weight(0~1)로 INSERT. **created_by는 세션 사용자로 강제**된다 | settings.admin_only(403) · settings.duplicate_category(409) · common.validation_failed(400) |
| 9 | updateCategory | name · color · productivity_weight 변경 | settings.admin_only(403) · settings.duplicate_category(409) |
| 10 | archiveCategory · restoreCategory | archived_at을 now() 또는 NULL로 UPDATE | settings.admin_only(403) |
| 11 | reorderCategories | sort_order 재배열(정수 재배열 허용) | settings.admin_only(403) |

- **이름 중복은 활성 행에만 걸린다** — 부분 UNIQUE(name) WHERE archived_at IS NULL이다. 보관본과 같은 이름의 새 카테고리를 만들 수 있고, 보관본을 복원할 때 같은 이름의 활성 카테고리가 있으면 거부된다(settings.duplicate_category 409).
- **물리 삭제 표면을 두지 않는다.** 삭제 요청은 보관으로 유도하며, 기록이 참조하는 카테고리의 삭제 시도는 settings.category_in_use(409)로 응답한다.
- **productivity_weight(F-SET-08)** 는 업무 집중 비중의 입력이다. 관리자만 편집하므로 사용자가 자기 점수를 올릴 수 없다 — 이 격리가 효율 지표의 신뢰 근거다([08_efficiency.md](./08_efficiency.md)).
- 순서 변경은 정수 재배열이라 여러 행을 함께 UPDATE한다. 카테고리 수가 작아 fractional ordering이 필요 없다.

### 12. acknowledgeDisclosure — 열람 범위 고지 확인 (F-SET-10 · D-12)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 update) |
| 대상 | profiles.disclosure_ack_at |
| 처리 | 고지 내용을 표시하고 확인 시 시각을 기록한다. 이미 값이 있으면 갱신하며 최초 확인 시각을 보존하지 않는다 |
| 관계 | 최초 확인(온보딩)에서 이미 기록되며([03_auth.md](./03_auth.md)), 이 표면은 **상시 재확인** 경로다 |
| 실패 | common.not_found(404) |

- 고지 내용은 "팀장·관리자가 집계 형태로 열람하며 그 사실이 기록된다"는 사실과, 열람 이력을 본인이 조회할 수 있다는 안내를 포함한다.

### 13. 피열람 이력 조회 (참조 · F-SET-11)

**본 문서는 이 표면을 정의하지 않는다.** 정의는 [12_team.md](./12_team.md)의 my_access_history()에 있다.

| 항목 | 내용 |
|------|------|
| 함수 | my_access_history() RETURNS TABLE (accessed_at, viewer_name, scope, team_name) |
| 권한 | 본인 고정 — 인자가 없고 target_user_id = auth.uid()로 고정 조회한다 |
| 감사 | **자기 이력 조회는 감사 행을 남기지 않는다**(본인이 자기 이력을 보는 행위다) |
| 페이지네이션 | 오프셋(기본 20 · 상한 100) |
| 화면 | 설정 화면(SET-MAIN)의 열람 이력 섹션에서 표시한다 |

- **감사는 감시받는 쪽의 권리다** — team_access_logs의 SELECT 정책은 열람 대상(target_user_id)에게 열리고 열람자 자신에게는 열리지 않는다. 관리자는 전사 감사를 위해 예외다.

### 14. 회사 근무 정책 (참조 · F-SET-09)

**본 문서는 이 표면을 정의하지 않는다.** 정의는 [13_work_schedules.md](./13_work_schedules.md)의 app_settings 조회·수정에 있다.

| 항목 | 내용 |
|------|------|
| 대상 | app_settings 단일 행 — 출근 창 · 기준 근무 · 휴게 · 등급 컷오프 · 슬롯 항목 상한 |
| 권한 | 읽기는 인증 사용자 전원, 쓰기는 관리자만 |
| 실패 | settings.admin_only(403) · settings.invalid_work_policy(422) · settings.invalid_grade_thresholds(422) |
| 화면 | 설정 화면의 회사 정책 섹션(관리자에게만 노출) |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| settings.admin_only | 403 | 카테고리·회사 정책 변경을 비관리자가 시도 |
| settings.duplicate_category | 409 | 활성 카테고리와 이름이 중복 |
| settings.category_in_use | 409 | 기록이 연결된 카테고리의 물리 삭제 시도 — 보관으로 유도한다 |
| settings.invalid_notification_config | 422 | 주기가 허용 값(30·60)이 아니거나 제외 구간 형식 오류 |
| settings.invalid_work_policy | 422 | 출근 창 역전 · 음수 분 · 항목 상한 0 이하 · 개인 근무시간 역전 |
| settings.invalid_grade_thresholds | 422 | 등급 컷오프가 A > B > C 순서를 지키지 않음 |
| settings.avatar_too_large | 413 | 프로필 사진 용량 상한 초과 |
| settings.avatar_type_blocked | 415 | 허용되지 않은 이미지 형식 |
| auth.invalid_credentials | 401 | 비밀번호 변경 시 현재 비밀번호 불일치 |
| team.not_admin | 403 | is_admin 컬럼 변경 시도(자기 승격 포함) |
| team.last_admin_protected | 409 | 마지막 관리자의 권한 해제 시도 |
| common.not_found | 404 | 설정 행 부재(RLS 0행) |
| common.validation_failed | 400 | 표시명 길이·색 형식·비밀번호 정책 미달 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **profiles** | 표시명·시간대·개인 기본 근무시간·avatar_url·is_admin·disclosure_ack_at |
| **notification_settings** | 알림 주기·제외 시간대·주말 제외 |
| **mail_settings** | 메일 수신·정기 발송 토글 → 표면은 [10_mail.md](./10_mail.md)가 소유한다 |
| **categories** | 전사 공용 카테고리(이름·색·순서·생산성 가중치·보관) |
| **app_settings** | 회사 근무 정책 → 표면은 [13_work_schedules.md](./13_work_schedules.md)가 소유한다 |
| **team_access_logs** | 피열람 이력 → 표면은 [12_team.md](./12_team.md)가 소유한다 |
| Storage **avatars** | 프로필 사진 오브젝트 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-SET-01 | #1 · #2 | SET-MAIN |
| F-SET-02 | #3 | SET-MAIN |
| F-SET-03 | #4 | SET-MAIN |
| F-SET-04 | #5 · #6 | SET-MAIN |
| F-SET-05 | — (브라우저 알림 호출 · API 표면 없음) | SET-MAIN |
| F-SET-06 | #7 · #8 · #9 · #11 | SET-MAIN |
| F-SET-07 | #10 | SET-MAIN |
| F-SET-08 | #9 | SET-MAIN |
| F-SET-09 | #14 → [13_work_schedules.md](./13_work_schedules.md) | SET-MAIN |
| F-SET-10 | #12 | SET-MAIN · ONB-SETUP |
| F-SET-11 | #13 → [12_team.md](./12_team.md) | SET-MAIN |

## 관련 문서

- 계층 규약·낙관적 갱신 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 비밀번호 재설정·초대 수락 → [03_auth.md](./03_auth.md)
- 메일 수신 설정 → [10_mail.md](./10_mail.md)
- 회사 근무 정책·일별 근무시간 → [13_work_schedules.md](./13_work_schedules.md)
- 피열람 이력 함수 → [12_team.md](./12_team.md)
- 기능 정본 → [../02_features/09_settings.md](../02_features/09_settings.md)
- 프로필·설정 스키마 → [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md)
- 카테고리 스키마 → [../05_database/02_categories.md](../05_database/02_categories.md)
