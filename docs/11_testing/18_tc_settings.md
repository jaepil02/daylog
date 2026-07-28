# 18. 설정(SET) 상세 테스트 케이스

> **대상**: DayLog 설정 도메인 — 기능 11개(F-SET-01~11) · 요구사항 15개(REQ-SET-01~15)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). 업무 집중 비중을 **슬롯 균등 평균**으로 고치고 항목 상한 기본값을 6으로 갱신했다(D-17)
> **개정일**: 2026-07-29 — 알림 설정에서 **스누즈 시간 항목을 뺀다**. 스누즈는 알림센터의 알림별 축(notifications.snooze_until)뿐이고 전역 기본값은 소비처가 없다. notification_settings.snooze_minutes는 하위 호환 존치 컬럼이 되며 저장 경로가 값을 싣지 않는다
> **원천**: [../02_features/09_settings.md](../02_features/09_settings.md) · [../03_requirements/10_settings.md](../03_requirements/10_settings.md) · [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) · [../05_database/02_categories.md](../05_database/02_categories.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md) · [../06_api/09_settings.md](../06_api/09_settings.md) · [../07_screen/11_settings.md](../07_screen/11_settings.md) · [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md) · [01_test_strategy.md](./01_test_strategy.md)

SET-MAIN(/settings)은 개인 설정과 **전사 정책**이 한 화면에 섞이는 곳이다. 검증의 핵심은 둘이다 — ① **관리자 전용 쓰기가 화면이 아니라 RLS로 강제되는가**(카테고리·회사 정책은 비관리자에게 진입점을 감추지만, 그것만으로 통과 판정하면 직접 write 경로가 열려 있는지 알 수 없다) ② **설정 변경이 파생 값을 함께 바꾸는가**(제외 시간대는 빠른 기록 질의 제외이자 효율 분모 제외라는 이중 용도라서, 한쪽만 갱신되면 화면 간 기록률이 어긋난다). 여기에 시간대 변경 시 **저장된 절대 시각이 불변**이라는 AC-04 축이 더해진다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-1 계정 매트릭스와 §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | M1(팀원) · L1(팀장) · A1(관리자) · M2(T2 팀원 — 소유자 격리) |
| 기록 | M1의 과거 기록 다수(시간대 변경 전후 체크섬 대조용) |
| 카테고리 | 전사 공용 활성 4종(productivity_weight 1.00·1.00·0.50·0.00) + **보관 1종** + **기록이 연결된 카테고리 1종**(물리 삭제 시도용) |
| 아바타 | 허용 형식·용량 내 이미지 1개 · **용량 초과 1개** · **허용 밖 형식 1개** |
| 회사 정책 | app_settings 기본값(출근 창 08:30~10:30 · 기준 근무 450 · 휴게 60 · **항목 상한 6** · 등급 컷오프 85·70·55) |
| 비소급 검증 | 항목 6개 슬롯 1개(상한 하향 후 조회용) · 확정 타임시트 1건(컷오프 변경 후 대조용) |
| 피열람 이력 | L1·A1이 M1을 열람해 남긴 team_access_logs 행 다수 |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. 아바타 케이스는 Storage avatars 버킷 생성·정책 적용이 선행 조건이다. **메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드가 없다** — 메일 설정 상세는 [19_tc_mail.md](./19_tc_mail.md) 소관이므로 본 파일은 진입점만 다룬다.

---

## F-SET-01 프로필 설정  P0

**근거 REQ**: REQ-SET-01(표시명 1~30자·시간대 IANA·개인 기본 근무 시작/종료를 profiles에 저장 · work_end > work_start 앱·DB 이중 강제 · **시간대 변경은 표시 기준만 바꾸고 기존 기록의 절대 시각을 바꾸지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-01-N1 | 정상 | P0 | M1 세션 | 표시명 변경 | 반영 | profiles.display_name 갱신 · updated_at 자동 갱신 | F-SET-01·REQ-SET-01 |
| TC-SET-01-B1 | 경계 | P0 | — | 표시명 1자·30자 저장 | 성공 | CHECK 1~30자 통과 | REQ-SET-01 |
| TC-SET-01-B2 | 경계 | P0 | — | 표시명 0자·31자 저장 시도 | 오류 통지 | common.validation_failed(400) | REQ-SET-01 |
| TC-SET-01-N2 | 정상 | P0 | — | 개인 기본 근무시간 변경 | 반영 | work_start·work_end 갱신 | REQ-SET-01 |
| TC-SET-01-E1 | 오류 | P0 | — | work_end ≤ work_start 저장 | 오류 통지 | common.validation_failed(400) · profiles CHECK work_end > work_start **이중 강제** | REQ-SET-01 |
| TC-SET-01-Z1 | 시간대 | P0 | 과거 기록 다수 | **시간대 변경 전 work_logs.logged_at 체크섬 기록 → 변경 → 재산출** | 표시 시각만 재환산 | **체크섬 동일**(AC-04) — 절대 시각이 바뀌면 실패다 [DATA-TZ-01] | REQ-SET-01·REQ-LOG-15 |
| TC-SET-01-Z2 | 시간대 | P0 | 위와 동일 | 변경 후 대시보드·타임테이블·효율 확인 | 전 화면이 새 경계로 일관 | 일자 경계 판정이 profiles.timezone 단일 기준이다 | REQ-SET-01·REQ-GLB-03 |
| TC-SET-01-B3 | 경계 | P1 | — | 유효하지 않은 시간대 문자열 저장 | 오류 통지 | common.validation_failed(400) — IANA 문자열 검증 | REQ-SET-01 |
| TC-SET-01-C1 | 동시성·정합 | P1 | 개인 기본 근무시간 변경 직후 | 기록률·효율 확인 | 새 분모로 갱신 | 폴백 window가 바뀌므로 캐시를 교차 무효화한다 | REQ-SET-01·REQ-LOG-25 |
| TC-SET-01-S1 | 보안 | P0 | M2 세션 | M1의 profiles UPDATE 시도 | 해당 경로가 없다 | 0행 갱신 — profiles_update USING id = uid OR is_admin() | REQ-SET-01·REQ-GLB-02 |

---

## F-SET-02 프로필 사진 설정  P1

**근거 REQ**: REQ-SET-02(Storage avatars 버킷에 **{user_id}/{filename}** 경로 규약으로 업로드·교체·삭제 · profiles.avatar_url에 경로 저장 · **버킷 정책은 경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 관리자에게만 쓰기·삭제** · 읽기는 인증 사용자 전원) · REQ-SET-03(용량·MIME을 **앱과 버킷 정책 이중** 검사 · 413·415 · 교체 시 이전 파일 정리)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-02-N1 | 정상 | P1 | 허용 이미지 | 아바타 업로드 | 사진 표시 | Storage 객체 경로가 **{user_id}/{filename}** · profiles.avatar_url 갱신 | F-SET-02·REQ-SET-02 |
| TC-SET-02-N2 | 정상 | P1 | 아바타 존재 | 교체 | 새 사진 표시 | **이전 파일이 정리**된다 — 사용하지 않는 객체가 누적되지 않는다 | REQ-SET-03 |
| TC-SET-02-N3 | 정상 | P1 | 아바타 존재 | 삭제 | 기본 표시로 복귀 | 객체 제거 · avatar_url NULL | REQ-SET-02 |
| TC-SET-02-E1 | 오류 | P1 | 용량 초과 이미지 | 업로드 | 오류 통지 | **settings.avatar_too_large(413)** | REQ-SET-03 |
| TC-SET-02-E2 | 오류 | P1 | 허용 밖 형식 | 업로드 | 오류 통지 | **settings.avatar_type_blocked(415)** | REQ-SET-03 |
| TC-SET-02-S1 | 보안 | P0 | M2 세션 | **{M1의 user_id}/ 경로로 직접 업로드** 시도 | 해당 경로가 화면에 없다 | **버킷 정책이 거부**한다 — 경로 첫 세그먼트가 auth.uid()와 일치해야 한다 | REQ-SET-02 |
| TC-SET-02-S2 | 보안 | P0 | M2 세션 | M1의 아바타 객체 삭제 시도 | 해당 경로가 없다 | 거부 — 쓰기·삭제는 본인 또는 관리자 | REQ-SET-02 |
| TC-SET-02-S3 | 보안 | P0 | 앱 검증을 우회해 | 용량 초과·허용 밖 형식을 **직접 업로드** | 해당 경로가 화면에 없다 | **버킷 정책이 거부**한다 — 화면 검증만 두면 직접 업로드로 우회된다(이중 방어) | REQ-SET-03·REQ-GLB-19 |
| TC-SET-02-N4 | 정상 | P1 | M1의 아바타 존재 | M2 세션으로 팀 화면에서 조회 | 표시된다 | **읽기는 인증 사용자 전원**이다(프로필 표시 목적) | REQ-SET-02 |
| TC-SET-02-X1 | 엣지 | P1 | 미인증 세션 | 아바타 객체 직접 접근 | 거부 | 익명 접근 차단 | REQ-SET-02 |

---

## F-SET-03 비밀번호 변경  P1

**근거 REQ**: REQ-SET-04(로그인 상태에서 **현재 비밀번호 확인 후** 새 비밀번호로 변경 · 불일치는 auth.invalid_credentials(401) · 세션 탈취 상황에서 비밀번호만 바꾸지 못하게 하는 것이 목적이므로 **이 단계를 생략하지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-03-N1 | 정상 | P1 | 로그인 상태 | 현재 비밀번호 + 새 비밀번호로 변경 | 성공 안내 | 비밀번호 갱신 | F-SET-03·REQ-SET-04 |
| TC-SET-03-E1 | 오류 | P1 | — | 현재 비밀번호를 틀리게 입력 | 실패 안내 | **auth.invalid_credentials(401)** — 로그인 실패와 같은 통일 코드다 | REQ-SET-04 |
| TC-SET-03-S1 | 보안 | P0 | — | 현재 비밀번호 입력란 존재 확인 | 있다 | **생략할 수 없다** — 세션 탈취 상황에서 비밀번호만 바꿔 계정을 빼앗는 것을 막는 단계다 | REQ-SET-04 |
| TC-SET-03-B1 | 경계 | P1 | — | 새 비밀번호 정책 미달 값 제출 | 오류 통지 | common.validation_failed(400) | REQ-SET-04 |
| TC-SET-03-N2 | 정상 | P1 | 변경 성공 | 새 비밀번호로 재로그인 | 성공 | 이전 비밀번호로는 실패한다 | REQ-SET-04 |
| TC-SET-03-S2 | 보안 | P1 | 미인증 | 비밀번호 변경 API 호출 | 오류 응답 | auth.unauthenticated(401) — 재설정 경로(F-AUTH-05)와 구분된다 | REQ-SET-04 |

---

## F-SET-04 알림 설정  P0

**근거 REQ**: REQ-SET-05(enabled·질의 주기 30·60분·exclusions JSON 배열·exclude_weekends를 notification_settings에 저장 · 허용 밖 값·형식 오류는 settings.invalid_notification_config(422) · DB CHECK 이중) · REQ-SET-06(**제외 시간대는 빠른 기록 질의 제외이자 기록률 분모 제외** — 이중 용도 · 저장 전 안내 · 저장 후 관련 캐시 교차 무효화)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-04-N1 | 정상 | P0 | M1 세션 | 알림 사용 여부·주기·주말 제외 저장 | 반영 | notification_settings 갱신 | F-SET-04·REQ-SET-05 |
| TC-SET-04-B1 | 경계 | P0 | — | 주기 30·60 저장 | 성공 | CHECK interval_minutes in (30, 60) | REQ-SET-05 |
| TC-SET-04-B2 | 경계 | P0 | — | 주기 45 저장 시도 | 오류 통지 | **settings.invalid_notification_config(422)** | REQ-SET-05 |
| TC-SET-04-B3 | 경계 | P0 | — | 알림 설정 저장 요청에 snooze_minutes를 싣지 않는다 | — | 갱신 페이로드에 snooze_minutes 부재(미사용 존치 컬럼 · 값 불변) | REQ-SET-05 |
| TC-SET-04-E1 | 오류 | P0 | — | exclusions를 배열이 아닌 형태로 저장 | 오류 통지 | settings.invalid_notification_config(422) — CHECK jsonb_typeof = 'array' | REQ-SET-05 |
| TC-SET-04-E2 | 오류 | P1 | — | 제외 구간의 시작 > 종료로 저장 | 오류 통지 | settings.invalid_notification_config(422) | REQ-SET-05 |
| TC-SET-04-N2 | 정상 | P0 | 제외 시간대 변경 화면 | 저장 전 확인 | **이중 용도 안내가 표시**된다 | 알림·효율 분모·대시보드 기록률·리마인더 대상이 함께 바뀐다는 사실을 저장 전에 알린다 | REQ-SET-06 |
| TC-SET-04-C1 | 동시성·정합 | P0 | 제외 시간대를 1구간에서 2구간으로 변경 | 저장 후 **빠른 기록 질의 대상과 기록률 분모를 함께 확인** | 두 값이 함께 바뀐다 | **이중 용도**다 — 한쪽만 갱신되면 "묻지 않은 슬롯이 미기록으로 잡힌다" | REQ-SET-06·REQ-EFF-05 |
| TC-SET-04-C2 | 동시성·정합 | P0 | 위와 동일 | 대시보드·효율·주간·리마인더 판정 확인 | 네 값이 모두 새 분모 기준 | 관련 캐시를 **교차 무효화**한다 | REQ-SET-06·REQ-EFF-06 |
| TC-SET-04-S1 | 보안 | P0 | L1(팀장) 세션 | M1의 notification_settings UPDATE 시도 | 해당 경로가 화면에 없다 | 거부 — 읽기만 확장되고 쓰기는 본인이다(T-11). 팀장이 제외 시간대를 바꾸면 **분모를 조작**할 수 있다 | REQ-SET-05·REQ-TEAM-02 |
| TC-SET-04-X1 | 엣지 | P1 | enabled false | 경계 도달 | 오버레이가 뜨지 않는다 | 상위 스위치가 꺼지면 질의하지 않는다 | REQ-SET-05·REQ-QUICK-01 |

---

## F-SET-05 테스트 알림 발송  P2

**근거 REQ**: REQ-SET-07(설정 화면에서 테스트 알림 즉시 발송 · 권한 미허용이면 요청 흐름으로 유도하고 거부면 앱 내 표시로 폴백 · **테스트 발송은 슬롯을 만들지 않고 기록률·분모에 영향을 주지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-05-N1 | 정상 | P2 | 알림 권한 허용 | 테스트 알림 발송 | 브라우저 알림 표시 | 변이 없음 | F-SET-05·REQ-SET-07 |
| TC-SET-05-X1 | 엣지 | P0 | 테스트 발송 직후 | **work_logs 행 수 확인** | — | **행이 늘지 않는다** — 테스트 발송이 슬롯을 만들면 기록률·분모가 오염된다 | REQ-SET-07 |
| TC-SET-05-N2 | 정상 | P2 | 권한 미결정 | 테스트 알림 발송 | 권한 요청 흐름 | 변이 없음 | REQ-SET-07 |
| TC-SET-05-E1 | 오류 | P2 | 권한 거부 | 테스트 알림 발송 | 앱 내 표시로 폴백 | quick.notification_denied(403) | REQ-SET-07·REQ-QUICK-04 |
| TC-SET-05-X2 | 엣지 | P2 | 테스트 발송 후 | 기록률 확인 | 변하지 않는다 | 분모·분자 모두 영향 없음 | REQ-SET-07 |

---

## F-SET-06 카테고리 관리  P0

**근거 REQ**: REQ-SET-08(이름 1~20자·색상 #RRGGBB·표시 순서 추가·수정 · **categories는 전사 공용 단일 세트로 user_id 컬럼을 두지 않는다** · 활성 행 이름 중복은 부분 UNIQUE가 막고 settings.duplicate_category(409)) · REQ-SET-09(**쓰기는 관리자 전용** · 팀장·팀원은 읽기만 · 비관리자에게 편집 진입점 미노출하되 **판정은 화면이 아니라 RLS**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-06-N1 | 정상 | P0 | A1 세션 | 카테고리 추가 | 목록에 추가 | categories 1행 · **created_by = A1** · categories_insert WITH CHECK is_admin() AND created_by = uid | F-SET-06·REQ-SET-08 |
| TC-SET-06-N2 | 정상 | P0 | A1 세션 | 이름·색상·순서 수정 | 반영 | 해당 행 갱신 | REQ-SET-08 |
| TC-SET-06-X1 | 엣지 | P0 | — | categories 스키마 확인 | — | **user_id 컬럼이 없다** — 전사 공용 단일 세트다. 사용자별 카테고리는 팀 드릴다운·팀 간 비교를 무의미하게 만든다 | REQ-SET-08 |
| TC-SET-06-B1 | 경계 | P1 | — | 이름 1자·20자 / 0자·21자 | 성공 / 오류 | CHECK 1~20자 · common.validation_failed(400) | REQ-SET-08 |
| TC-SET-06-B2 | 경계 | P1 | — | 색상 #RRGGBB / 형식 위반 | 성공 / 오류 | CHECK hex 형식 | REQ-SET-08 |
| TC-SET-06-E1 | 오류 | P0 | 활성 카테고리 "회의" 존재 | 같은 이름으로 추가 | 오류 통지 | **settings.duplicate_category(409)** — 활성 행 부분 UNIQUE(name) WHERE archived_at IS NULL | REQ-SET-08 |
| TC-SET-06-B3 | 경계 | P1 | **보관된** 카테고리 "회의" 존재 | 같은 이름으로 추가 | **성공** | 부분 UNIQUE는 활성 행에만 걸린다 | REQ-SET-08 |
| TC-SET-06-S1 | 보안 | P0 | M1(팀원) 세션 | 설정 화면 확인 | 편집 진입점 미노출 | UI 노출은 **편의**다 | REQ-SET-09·REQ-CMN-04 |
| TC-SET-06-S2 | 보안 | P0 | M1 세션 | **categories에 직접 INSERT·UPDATE** | 해당 경로가 없다 | **0행 → settings.admin_only(403)**. 진입점 미노출만으로 통과 판정하면 직접 write 경로가 열려 있는지 알 수 없다(T-17) | REQ-SET-09·REQ-GLB-19 |
| TC-SET-06-S3 | 보안 | P0 | L1(팀장) 세션 | 위와 동일 | 거부 | 팀장도 쓰기 권한이 없다 | REQ-SET-09 |
| TC-SET-06-N3 | 정상 | P0 | M1 세션 | 카테고리 목록 조회 | 전체 표시 | categories_select USING true — 인증 사용자 전원 읽기 | REQ-SET-09 |

---

## F-SET-07 카테고리 보관 · 복원  P1

**근거 REQ**: REQ-SET-10(보관은 archived_at 표시로 처리해 선택 목록에서 감추되 **과거 기록의 카테고리 참조는 그대로 유지** — 물리 삭제하면 지난 분포·통계가 소급 변경된다 · 보관 카테고리로 신규 기록은 log.category_archived(422) · 보관 목록에서 복원)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-07-N1 | 정상 | P1 | A1 세션 · 활성 카테고리 | 보관 | 선택 목록에서 사라짐 | **archived_at 설정** — 행은 남는다 | F-SET-07·REQ-SET-10 |
| TC-SET-07-X1 | 엣지 | P0 | 보관 카테고리로 남긴 과거 기록 | 분포·통계 확인 | 이름·색이 그대로 표시 | **과거 기록의 참조가 유지된다** — 물리 삭제하면 지난 분포가 소급 변경된다 | REQ-SET-10 |
| TC-SET-07-E1 | 오류 | P0 | 보관 카테고리 | 그 카테고리로 신규 기록 저장 | 오류 통지 | **log.category_archived(422)** — upsert_work_log가 활성 여부를 확인한다 | REQ-SET-10·REQ-LOG-03 |
| TC-SET-07-N2 | 정상 | P1 | 보관 카테고리 | 복원 | 선택 목록에 재등장 | archived_at NULL | REQ-SET-10 |
| TC-SET-07-E2 | 오류 | P1 | **기록이 연결된 카테고리** | 물리 삭제 시도 | 오류 통지 + 보관 유도 | **settings.category_in_use(409)** — FK ON DELETE NO ACTION | REQ-SET-10 |
| TC-SET-07-X2 | 엣지 | P0 | — | categories의 DELETE 정책 확인 | — | **DELETE 정책이 없다** — 물리 삭제 경로 자체가 없고 보관이 soft delete다 | REQ-SET-10 |
| TC-SET-07-B1 | 경계 | P1 | 보관 후 같은 이름 활성 카테고리 생성 | 복원 시도 | 오류 통지 | settings.duplicate_category(409) — 복원 시 활성 이름 중복이 생긴다 | REQ-SET-10·REQ-SET-08 |

---

## F-SET-08 카테고리 생산성 가중치 설정  P1

**근거 REQ**: REQ-SET-11(카테고리마다 0~1 생산성 가중치(numeric(3,2)) 지정 · 효율의 **업무 집중 비중 산출 입력** · **업무 여부를 카테고리 이름으로 판단하는 로직을 두지 않는다** — 이름 규칙에 의존하면 이름을 바꿀 때마다 점수가 흔들린다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-08-N1 | 정상 | P1 | A1 세션 | 가중치 0.50 저장 | 반영 | productivity_weight 갱신 | F-SET-08·REQ-SET-11 |
| TC-SET-08-B1 | 경계 | P1 | — | 0.00·1.00 저장 | 성공 | CHECK 0~1 | REQ-SET-11 |
| TC-SET-08-B2 | 경계 | P1 | — | −0.01·1.01 저장 시도 | 오류 통지 | common.validation_failed(400) | REQ-SET-11 |
| TC-SET-08-C1 | 동시성·정합 | P0 | 기록 존재 · 가중치 1.00 → 0.50 변경 | 효율 재조회 | **업무 집중 비중이 바뀐다** | focus_rate = Σ_슬롯(그 슬롯 항목들의 productivity_weight 평균) ÷ logged_slots — **슬롯 균등 평균**이며 시간 가중이 아니다. 값이 그대로면 함수가 가중치를 읽지 않는 것이다 | REQ-SET-11·REQ-EFF-01 |
| TC-SET-08-X1 | 엣지 | P0 | — | 업무 여부 판정 로직 확인 | — | **카테고리 이름으로 판단하는 로직이 0건**이다 — 이름 규칙에 의존하면 이름 변경마다 점수가 흔들린다 | REQ-SET-11 |
| TC-SET-08-S1 | 보안 | P0 | M1(팀원) 세션 | 가중치 변경 시도 | 해당 경로가 없다 | settings.admin_only(403) — **관리자만 편집하므로 자기 채점이 불가능**하다 | REQ-SET-11·REQ-SET-09 |
| TC-SET-08-X2 | 엣지 | P1 | 가중치 0.00 카테고리만 기록 | 효율 확인 | focus_rate 0 | 정상 산출이며 NULL이 아니다 | REQ-SET-11·REQ-EFF-01 |

---

## F-SET-09 회사 정책 설정  P1

**근거 REQ**: REQ-SET-12(출근 창·기준 근무·휴게·항목 상한·등급 컷오프를 **app_settings 단일 행(id = 1 CHECK)** 에 저장 · 출근 창 역전·음수 분·상한 0 이하는 settings.invalid_work_policy(422) · 컷오프 A > B > C 위반은 settings.invalid_grade_thresholds(422)) · REQ-SET-13(**비소급 적용** — 이후 입력의 기본 제안과 이후 계산에만 적용하고 과거 기록·확정본을 소급 변경하지 않는다 · 다만 출근 창 밖 표기는 조회 시점 판정)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-09-N1 | 정상 | P1 | A1 세션 | 회사 정책 값 변경 | 반영 | app_settings 단일 행 갱신 | F-SET-09·REQ-SET-12 |
| TC-SET-09-X1 | 엣지 | P0 | — | app_settings 행 수·정책 확인 | — | **행이 항상 1개**(id = 1 CHECK)이고 **INSERT·DELETE 정책이 없다**(T-18) — 행이 사라지면 등급·상한이 판정 불능이 된다 | REQ-SET-12 |
| TC-SET-09-E1 | 오류 | P1 | — | 출근 창 종료 ≤ 시작 저장 | 오류 통지 | **settings.invalid_work_policy(422)** | REQ-SET-12 |
| TC-SET-09-E2 | 오류 | P1 | — | 기준 근무·휴게에 음수 저장 | 오류 통지 | settings.invalid_work_policy(422) | REQ-SET-12 |
| TC-SET-09-E3 | 오류 | P1 | — | 항목 상한 0 이하 저장 | 오류 통지 | settings.invalid_work_policy(422) | REQ-SET-12 |
| TC-SET-09-E4 | 오류 | P1 | — | 등급 컷오프 A 80 · B 85로 저장 | 오류 통지 | **settings.invalid_grade_thresholds(422)** — A > B > C 순서 위반 | REQ-SET-12 |
| TC-SET-09-S1 | 보안 | P0 | L1(팀장) 세션 | 회사 정책 변경 시도 | 진입점 미노출 + 직접 호출 거부 | settings.admin_only(403) — app_settings_update USING is_admin()(T-17) | REQ-SET-12·REQ-SET-09 |
| TC-SET-09-X2 | 엣지 | P0 | **항목 6개 슬롯 존재** · 상한을 2로 하향 | 그 슬롯 조회 | 6항목이 그대로 보인다 | **비소급** — 저장된 슬롯을 소급 정리하지 않는다 | REQ-SET-13·REQ-LOG-07 |
| TC-SET-09-X3 | 엣지 | P0 | **확정 타임시트 존재** · 등급 컷오프 변경 | 그 스냅샷 확인 | 값이 그대로 | **저장된 스냅샷을 다시 계산하지 않는다** | REQ-SET-13·REQ-TEAM-23 |
| TC-SET-09-X4 | 엣지 | P1 | 출근 창 밖으로 저장된 근무시간 존재 · 출근 창 확대 | 그 행 재조회 | 창 안으로 표기가 바뀐다 | 출근 창 밖 표기만 **조회 시점 판정**이라 비소급의 예외다 | REQ-SET-13·REQ-LOG-24 |
| TC-SET-09-C1 | 동시성·정합 | P1 | 등급 컷오프 변경 | 효율 재조회 | 등급이 새 컷오프로 판정 | 함수가 **app_settings에서 읽는다** — 하드코딩이면 값이 바뀌지 않는다 | REQ-SET-12·REQ-EFF-07 |
| TC-SET-09-N2 | 정상 | P1 | M1 세션 | 회사 정책 값 조회 | 표시된다 | app_settings_select USING true — 전원 읽기 | REQ-SET-12 |

---

## F-SET-10 열람 범위 고지 상시 확인  P2

**근거 REQ**: REQ-SET-14(팀장·관리자가 열람하는 항목(집계 지표·태스크·휴가·알림 설정·일별 근무시간)과 **업무 기록 메모 원문은 열람 대상이 아니라는 사실**을 설정 화면에 상시 노출 · 문안은 온보딩 고지와 **같은 원문**을 쓰며 한 곳에서 관리)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-10-N1 | 정상 | P2 | M1 세션 | 설정 화면 확인 | 열람 범위 고지가 **상시 노출** | 변이 없음 | F-SET-10·REQ-SET-14 |
| TC-SET-10-X1 | 엣지 | P0 | 위와 동일 | 문안 전수 확인 | 읽기 확장 4종이 열거된다 | tasks · leaves · notification_settings · daily_work_schedules가 전부 등장한다 | REQ-SET-14·REQ-TEAM-02 |
| TC-SET-10-X2 | 엣지 | P0 | 위와 동일 | 메모 관련 서술 확인 | **"업무 기록의 메모 원문은 열람 대상이 아니다"** 가 명시된다 | 이 문장이 없으면 사용자가 메모까지 열람된다고 오해한다 | REQ-SET-14 |
| TC-SET-10-C1 | 동시성·정합 | P0 | — | **온보딩 고지 문안과 설정 고지 문안을 대조** | 동일 | **같은 원문을 한 곳에서 관리**한다 — 두 화면이 갈라지면 어느 쪽이 사실인지 알 수 없다 | REQ-SET-14·REQ-ONB-06 |
| TC-SET-10-X3 | 엣지 | P2 | 읽기 확장 목록이 바뀌는 상황 가정 | 문안 갱신 절차 확인 | 같은 변경 단위에서 갱신 | 고지 없이 확장을 배포하지 않는다 | REQ-SET-14·REQ-TEAM-02 |

---

## F-SET-11 피열람 이력 조회  P1

**근거 REQ**: REQ-SET-15(본인이 열람 대상이 된 이력(열람자 표시명·범위·시각)을 **my_access_history 함수**로 조회 · team_access_logs SELECT 정책은 target_user_id = auth.uid() 또는 관리자 · **사용자 세션의 INSERT·UPDATE·DELETE 정책 미도입** — 기록은 팀 집계 definer 함수만 남긴다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-SET-11-N1 | 정상 | P1 | M1이 열람당한 이력 존재 | M1 세션으로 피열람 이력 조회 | 열람자·범위·시각 표시 | my_access_history() 반환과 일치(T-25) | F-SET-11·REQ-SET-15 |
| TC-SET-11-X1 | 엣지 | P0 | 위와 동일 | 조회 전후 team_access_logs 행 수 대조 | — | **증가 없음** — 본인이 자기 이력을 보는 행위는 감사 대상이 아니다 | REQ-SET-15·REQ-TEAM-09 |
| TC-SET-11-S1 | 보안 | P0 | — | my_access_history의 인자 확인 | — | **인자가 없다** — target_user_id = auth.uid()로 고정 조회하므로 타인 이력을 조회하는 경로가 시그니처에 없다 | REQ-SET-15 |
| TC-SET-11-S2 | 보안 | P0 | L1 세션 | 자기가 **열람자**인 team_access_logs 행 SELECT | 0행 | SELECT는 **열람 대상**에게만 열린다(T-24) | REQ-SET-15 |
| TC-SET-11-S3 | 보안 | P0 | M1 세션 | team_access_logs에 직접 INSERT | 해당 경로가 없다 | 거부 — **INSERT 정책이 없다**(T-23). 위조가 불가능하다 | REQ-SET-15 |
| TC-SET-11-S4 | 보안 | P0 | M1 세션 | 자기 피열람 행 DELETE·UPDATE 시도 | 해당 경로가 없다 | 거부 — append-only. 대상자도 지울 수 없다 | REQ-SET-15 |
| TC-SET-11-X2 | 엣지 | P1 | — | my_access_history의 security 속성 확인 | — | **definer** — 열람자 표시명을 붙여야 하는데 profiles_select의 shares_team 축에 가려 관리자·타 팀 팀장이 0행으로 보인다 | REQ-SET-15 |
| TC-SET-11-B1 | 경계 | P1 | 이력 100건 이상 | 목록 확인 | 페이지 단위로 끊긴다 | 공통 페이지네이션 규약 | REQ-SET-15·REQ-CMN-05 |
| TC-SET-11-X3 | 엣지 | P1 | 열람 이력 0건 | 조회 | 빈 상태 안내 | 반환 0행 | REQ-SET-15·REQ-CMN-07 |

---

## 커버리지 확인 (SET 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-SET-01 | 프로필 설정 | P0 | REQ-SET-01 | TC-SET-01-N1~S1(10) | N·B·E·Z·C·S |
| F-SET-02 | 프로필 사진 설정 | P1 | REQ-SET-02·03 | TC-SET-02-N1~X1(10) | N·E·S·X |
| F-SET-03 | 비밀번호 변경 | P1 | REQ-SET-04 | TC-SET-03-N1~S2(6) | N·E·S·B |
| F-SET-04 | 알림 설정 | P0 | REQ-SET-05·06 | TC-SET-04-N1~X1(11) | N·B·E·C·S·X |
| F-SET-05 | 테스트 알림 발송 | P2 | REQ-SET-07 | TC-SET-05-N1~X2(5) | N·X·E |
| F-SET-06 | 카테고리 관리 | P0 | REQ-SET-08·09 | TC-SET-06-N1~N3(11) | N·X·B·E·S |
| F-SET-07 | 카테고리 보관 · 복원 | P1 | REQ-SET-10 | TC-SET-07-N1~B1(7) | N·X·E·B |
| F-SET-08 | 카테고리 생산성 가중치 설정 | P1 | REQ-SET-11 | TC-SET-08-N1~X2(7) | N·B·C·X·S |
| F-SET-09 | 회사 정책 설정 | P1 | REQ-SET-12·13 | TC-SET-09-N1~N2(12) | N·X·E·S·C |
| F-SET-10 | 열람 범위 고지 상시 확인 | P2 | REQ-SET-14 | TC-SET-10-N1~X3(5) | N·X·C |
| F-SET-11 | 피열람 이력 조회 | P1 | REQ-SET-15 | TC-SET-11-N1~X3(9) | N·X·S·B |

- **기능 11/11 매핑 · 누락 0** — F-SET-01~11 전수가 ≥1 TC를 갖는다.
- **REQ 15/15 매핑 · 누락 0** — REQ-SET-01~15 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **93**.
- **도메인 에러 코드 8종 전수 커버**: settings.admin_only(403 — TC-SET-06-S2·TC-SET-08-S1·TC-SET-09-S1) · settings.duplicate_category(409 — TC-SET-06-E1) · settings.category_in_use(409 — TC-SET-07-E2) · settings.invalid_work_policy(422 — TC-SET-09-E1~E3) · settings.invalid_grade_thresholds(422 — TC-SET-09-E4) · settings.avatar_too_large(413 — TC-SET-02-E1) · settings.avatar_type_blocked(415 — TC-SET-02-E2) · settings.invalid_notification_config(422 — TC-SET-04-B2·E1·E2). 여기에 auth.invalid_credentials(401 — TC-SET-03-E1) · quick.notification_denied(403 — TC-SET-05-E1) · log.category_archived(422 — TC-SET-07-E1) · common.validation_failed(400 — TC-SET-01-B2)를 더한다.
- **상위 게이트 연결**: T-17(TC-SET-06-S2·TC-SET-09-S1) · T-18(TC-SET-09-X1) · T-11(TC-SET-04-S1) · T-23·T-24·T-25(TC-SET-11-S3·S2·N1) · G-7 컬럼 가드 인접(app_settings·categories 쓰기 경계).
- **AC 연결**: **AC-04**(시간대 변경 후 절대 시각 불변 — TC-SET-01-Z1이 체크섬 대조로 직접 판정한다).
- **분모 이중 용도 대조**: TC-SET-04-C1·C2가 제외 시간대 변경이 질의 대상과 기록률 분모를 함께 바꾸는지 판정하며, 여섯 소비처 전체 일치는 [06](./06_critical_test_cases.md) CT-WIN-02가 담당한다.
- **범위 주석**: 메일 리포트 섹션은 SET-MAIN 내 섹션이며 화면 코드가 없다 — 수신·정기·리마인더 토글의 상세 케이스는 [19_tc_mail.md](./19_tc_mail.md) F-MAIL-08 소관이므로 본 파일에서 중복하지 않는다.

## 관련 문서

- 온보딩 고지 문안 원본 → [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md) F-ONB-04
- 감사 기록 생성 축 → [22_tc_team.md](./22_tc_team.md) F-TEAM-06
- 등급 컷오프·생산성 가중치 소비처 → [17_tc_efficiency.md](./17_tc_efficiency.md)
- 제외 시간대 소비처 → [13_tc_quick_record.md](./13_tc_quick_record.md) · [11_tc_dashboard.md](./11_tc_dashboard.md)
- 메일 설정 상세 → [19_tc_mail.md](./19_tc_mail.md)
- 검증 SQL(DATA-SET-*) → [02_backend_testing.md](./02_backend_testing.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
