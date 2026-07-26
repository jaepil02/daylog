# 11_testing — 테스트 정본

> **대상**: DayLog(데이로그) — 기능 150 · REQ 243 · AC 11 전수를 실행 가능한 검증 단위로 상세화한 테스트 설계 정본
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 결정0726(태스크 생성 권한 축소·협업 표면 신설)로 기능·REQ·에러 코드 수 갱신
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). 에러 코드 71 → **72종** · ADR 28 → **29건** · 컬럼 가드 잠금 4 → **6컬럼**. TC 총수는 [07_feature_test_matrix.md](./07_feature_test_matrix.md)가 정본이며 1351 → **1358**이다(TC-TEAM-02-N1 중복 해소·S10b→S13 재채번 포함)
> **개정일**: 2026-07-26 — TC ID 채번 정정(TC-TEAM-02-N1 중복 → N4 · S10b → S13)으로 TC 총수 1356 → **1360**(D-18 인수인계 대상 제외 TC 2건 포함). 목차 표의 **REQ-EFF 15 → 16**(D-17의 REQ-EFF-16 신설 반영 누락분)
> **원천**: [../02_features](../02_features/README.md)(기능 150 정본) · [../03_requirements](../03_requirements/README.md)(REQ 243 + AC 11 정본) · [../05_database](../05_database/README.md)(스키마·RLS·함수) · [../06_api](../06_api/README.md) · [../07_screen](../07_screen/README.md) · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)(에러 코드 72종) · .omc/handoffs/design_contract.md · .omc/handoffs/rbac_task_creation_change.md · .omc/handoffs/metric_integrity_guard.md

이 폴더는 DayLog를 **설계대로 만들었는지 판정하는 기준**이다. 구현 착수 전이므로 테스트 러너를 아직 도입하지 않았고, 1차 실행 경로는 **실브라우저 조작 + DB 상태 직접 대조**다. 자동화 3레이어(단위·통합·E2E)는 도입 예정 설계로 [01_test_strategy.md](./01_test_strategy.md)에 둔다.

**이 문서군의 관통 원칙은 하나다 — 화면 조작만으로 통과 판정하지 않는다.** RLS·컬럼 가드·감사 로그·함수 반환 타입은 화면에 나타나지 않으며, 이 설계가 막으려는 실패는 대부분 "에러가 나지 않고 조용히 틀린 값이 나오는" 형태다. 팀장이 팀원 기록을 조회했을 때 에러가 아니라 0행이 오고, 화면은 그것을 "기록을 안 한 팀원"으로 표시한다. 그래서 모든 변이·권한 케이스는 **기대 DB 상태**를 함께 적는다.

## 두 계층 구성

| 계층 | 파일 | 역할 |
|------|------|------|
| 크로스커팅·인덱스 | 01~08 | 전략·검증 SQL 정본·UI 공통·골든패스·AC 매핑·불변식·커버리지 매트릭스·배포 |
| 도메인 상세 케이스 | 10~22 | 기능(F-*)·요구사항(REQ-*)마다 8유형(정상·경계·오류·보안·동시성·시간대·상태전이·엣지)을 열거한 표 |

## 파일 목차

### 크로스커팅·인덱스 (01~08)

| 파일 | 내용 |
|------|------|
| [01_test_strategy.md](./01_test_strategy.md) | 검증 원칙(DB 대조 강제)·케이스 유형 taxonomy·TC ID 규약·계정 매트릭스·뷰포트 4종·자동화 도입 설계 |
| [02_backend_testing.md](./02_backend_testing.md) | 데이터·DB 무결성 **공통 참조 정본**(스키마·RLS·트리거·함수·제약 + 검증 SQL 앵커 DATA-*) |
| [03_frontend_testing.md](./03_frontend_testing.md) | UI·반응형·상태·스크롤 격리·콘솔·접근성 **크로스스크린 공통**(UI-*) |
| [04_e2e_testing.md](./04_e2e_testing.md) | E2E **골든패스 통합 시나리오**(도메인 횡단 E2E-01~08 + 화면별 E2E-{도메인}-NN) |
| [05_acceptance_criteria_map.md](./05_acceptance_criteria_map.md) | 인수 기준 AC-01~11 ↔ 검증 방법 ↔ TC 매핑 |
| [06_critical_test_cases.md](./06_critical_test_cases.md) | 보안·정합 **불변식 공통**(CT-*) + 에러 코드 72종 전수 + 설정값 전수 |
| [07_feature_test_matrix.md](./07_feature_test_matrix.md) | **커버리지 매트릭스**(기능 150 + REQ 243 + AC 11 → 테스트 앵커, 누락 0 증빙) |
| [08_production_deployment_checklist.md](./08_production_deployment_checklist.md) | 프로덕션(Vercel) 배포 환경 전용 체크리스트(PROD-*) |

### 도메인별 상세 케이스 (10~22)

| 파일 | 도메인 | 기능 / REQ |
|------|--------|-----------|
| [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md) | 인증·계정 발급·온보딩 | F-AUTH 12 · F-ONB 4 / REQ-AUTH 20 · REQ-ONB 7 |
| [11_tc_dashboard.md](./11_tc_dashboard.md) | 대시보드 | F-DASH 6 / REQ-DASH 8 |
| [12_tc_worklog.md](./12_tc_worklog.md) | 업무 기록 | F-LOG 17 / REQ-LOG 26 |
| [13_tc_quick_record.md](./13_tc_quick_record.md) | 빠른 기록 | F-QUICK 9 / REQ-QUICK 12 |
| [14_tc_weekly.md](./14_tc_weekly.md) | 주간 | F-WEEK 5 / REQ-WEEK 6 |
| [15_tc_board_tasks.md](./15_tc_board_tasks.md) | 보드·태스크 | F-BOARD 17 · F-TASK 9 / REQ-BOARD 26 · REQ-TASK 14 |
| [16_tc_ai_summary.md](./16_tc_ai_summary.md) | AI 요약 | F-AI 11 / REQ-AI 13 |
| [17_tc_efficiency.md](./17_tc_efficiency.md) | 효율 지표 | F-EFF 11 / REQ-EFF 16 |
| [18_tc_settings.md](./18_tc_settings.md) | 설정 | F-SET 11 / REQ-SET 15 |
| [19_tc_mail.md](./19_tc_mail.md) | 메일 | F-MAIL 9 / REQ-MAIL 10 |
| [20_tc_common.md](./20_tc_common.md) | 공통 | F-CMN 11 / REQ-CMN 11 |
| [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) | 전역·비기능·기술운영 | REQ-GLB 20 · REQ-NFR 7 · REQ-TEC 8 |
| [22_tc_team.md](./22_tc_team.md) | 팀·권한·타임시트 | F-TEAM 18 / REQ-TEAM 24 |

- 09번은 결번이 아니라 **채번하지 않은 번호**다. 크로스커팅 구간(01~08)과 도메인 구간(10~)의 경계를 비워 두는 배치이며, 새 도메인 파일은 22 다음 번호로 채번한다.
- TC 총수·기능ID → TC 앵커 매핑의 **정본은 [07_feature_test_matrix.md](./07_feature_test_matrix.md)**다. 각 도메인 파일 말미의 "커버리지 확인"은 도메인 단위 0누락 증빙을 담당한다.

## 범례

| 표기 | 의미 |
|------|------|
| - [ ] | 실행 대상 체크리스트 항목(01~08 크로스커팅) |
| **식별자** | 테이블·컬럼·함수·환경변수·경로 등 식별자(굵게 — 인라인 백틱을 쓰지 않는 문서 규약) |
| DATA-* · CT-* · E2E-* · UI-* · PROD-* | 크로스커팅 체크리스트 ID(각 영역 접두) |
| TC-{도메인}-{기능번호}-{유형}{n} | 도메인 상세 케이스 ID(예 TC-LOG-03-N1) |
| 유형 N·B·E·S·C·Z·T·X | 정상·경계·오류·보안·동시성·시간대·상태전이·엣지 |

## 고정 기준 (전 문서 공통)

수치 정본은 [../README.md](../README.md)의 고정 기준이며 본 폴더는 그 값을 그대로 인용한다.

| 항목 | 기준 |
|------|------|
| 기능 | **150개** — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 |
| 요구사항 | **243개 + AC 11개** — 접두사 17종(기능 14 + 횡단 3: GLB 20 · NFR 7 · TEC 8) |
| 화면 | **22본** + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 데이터 모델 | 테이블 **22** + auth.users · 컬럼 173 · RLS 정책 **62** · 트리거 함수 **12** · security definer **17** · enum **10** · 마이그레이션 **27** · Storage 버킷 **2**(avatars · task-files) |
| 에러 코드 | **72종 · 13 네임스페이스** — common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team |
| 기술결정 | ADR **29건** |
| 컬럼 가드 | tasks_column_guard의 잠금 컬럼 **6종** — difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**. 팀 태스크에서 그 팀 팀장·관리자만 변경한다(team.field_locked 403). 개인 태스크는 가드 미발화이며 tasks_insert가 **타인 배정 시 team_id를 필수**로 해 개인 태스크가 본인 담당으로만 생기게 한다(D-18) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER). 관리자 판정은 profiles.is_admin 전역 단일 정본 |
| 앱 RPC | **14종** — complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · create_timesheet. **집계 함수 6종·팀 집계 definer 4종·private 헬퍼 5종·산출 코어 1종·트리거 함수 12종은 앱 RPC가 아니라 별도 계열**이다 |
| 팀 집계 definer | **4종** — team_overview · member_summary · **member_task_entries** · my_access_history. 넷 모두 **반환 타입에 memo가 없고** 앞 셋은 호출이 곧 team_access_logs 감사 행이다(my_access_history는 본인 이력 조회라 기록하지 않는다) |
| 효율 함수 | 3계층 — private.calc_efficiency_core(p_user_id, p_from, p_to · definer · execute revoke) 코어 1종 + public.calc_efficiency(**p_from, p_to — 인자 2개**) 래퍼 + team_overview·member_summary. **calc_efficiency_bulk는 존재하지 않는다** |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |

## 관련 문서

- 완료 기준 원문(AC-01~11) → [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)
- 기능 정본 → [../02_features/README.md](../02_features/README.md)
- 스키마·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 화면 표준(뷰포트·스크롤 격리·모달) → [../07_screen/01_standards.md](../07_screen/01_standards.md)
