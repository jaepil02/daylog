# 21. 전역 · 비기능 · 기술운영(GLB · NFR · TEC) 상세 테스트 케이스

> **대상**: DayLog 횡단 요구사항 — REQ-GLB 20개 · REQ-NFR 7개 · REQ-TEC 8개(총 35개)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환)에 따라 REQ-GLB-06 절을 **동시 진행 시간 축 검증**으로, REQ-GLB-18 절을 **두 시간 축의 integer 검증**으로 재작성하고 member_task_entries 반환 컬럼을 engaged_minutes로 바꿨다(D-17)
> **원천**: [../03_requirements/01_global_rules.md](../03_requirements/01_global_rules.md) · [../03_requirements/13_nonfunctional.md](../03_requirements/13_nonfunctional.md) · [../README.md](../README.md)(전역 불변식) · [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) · [../10_security](../10_security/README.md) · [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md) · [01_test_strategy.md](./01_test_strategy.md)
> **개정일**: 2026-07-27 — stats_task_minutes 반환에 allocated_minutes(integer)가 더해져 TC-GLB-18-C1의 정수 축 열거에 넣는다(효율 산식 v5)
> **개정일**: 2026-07-28 — 타임시트 CSV 내보내기 폐지(인쇄 단일 경로)에 따라 TC-NFR-04-N1의 진행 표시 대상 작업을 5종 → 4종으로 정합

기능ID가 없는 횡단 요구사항이므로 **H2가 REQ 단위**이고 TC ID는 기능번호 자리에 REQ 번호를 쓴다(예 TC-GLB-07-S1). 이 파일은 **DB·형상 계층 검증의 본진**이다 — 판정 대상이 화면이 아니라 카탈로그 조회 결과·정책 정의 문자열·권한 부여 상태·빌드 산출물·마이그레이션 실행 결과다. 여기서 통과하지 못하면 도메인 파일의 케이스가 전부 성립하지 않는다. 상위 게이트 **G-1**(스키마 계약 실증)과 **G-2**(기록 비확장 강제 지점 5개)의 형상 축이 이 파일에 있다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-1 계정 매트릭스와 §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 클린 DB | 마이그레이션 미적용 상태의 빈 데이터베이스 1개(순차 적용 검증용) |
| 계정 축 | M1·M2(소유자 격리) · L1·L2(교차 팀) · A1(관리자, 팀 소속·미소속 두 상태) · U0 · 미인증 세션 |
| 빌드 산출물 | 프로덕션 빌드를 수행한 클라이언트 번들 |
| 대량 데이터 | 주간·보드·목록 성능 측정용 시드 |
| Realtime | tasks 발행 대상 등록 상태 |
| Storage | avatars 버킷 생성·정책 적용 상태 |
| 크론 | 크론 3종 등록 · 시크릿 env |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. **형상 케이스는 마이그레이션 적용 직후 상태에서 실행**하며, 적용 전에는 카탈로그 조회로 "부재"를 확인해 구현 갭을 표면화한다.

---

# 전역 규칙 (REQ-GLB)

## REQ-GLB-01 enum·제약 정의  P0

**근거**: enum 10종과 테이블 제약을 DB 계층에 정의하고 애플리케이션 상수로 대체하지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-01-N1 | 정상 | P0 | 마이그레이션 적용 | enum 목록 조회 | — | **10종 존재** — user_role · task_status · task_priority · issue_status · task_activity_kind · leave_type · mail_kind · holiday_source · access_scope · efficiency_grade | REQ-GLB-01 |
| TC-GLB-01-X1 | 엣지 | P0 | — | user_role 값 확인 | — | **LEADER · MEMBER 둘뿐이며 ADMIN 값이 없다** | REQ-GLB-01·REQ-GLB-08 |
| TC-GLB-01-E1 | 오류 | P0 | — | enum에 없는 값으로 INSERT | 오류 통지 | 거부 — 애플리케이션 상수가 아니라 DB 타입이 강제한다 | REQ-GLB-01 |
| TC-GLB-01-N2 | 정상 | P0 | — | 테이블·컬럼 수 확인 | — | **테이블 22 + auth.users · 컬럼 173** | REQ-GLB-01 |
| TC-GLB-01-B1 | 경계 | P0 | — | CHECK 제약 전수 확인 | — | 표시명 1~30 · 메모 ≤500 · 제목 1~100 · 카테고리명 1~20 · 이슈 본문 1~1000 · difficulty 1~5 · estimated_minutes > 0 · snooze 1~30 · interval in (30,60) · productivity_weight 0~1 · work_end > work_start · app_settings id = 1 | REQ-GLB-01 |

## REQ-GLB-02 RLS 소유자 격리·확장 예외  P0

**근거**: 전 테이블 RLS 활성 · 기본은 소유자 본인 · 확장은 명시 정책으로만.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-02-S1 | 보안 | P0 | 마이그레이션 적용 | 전 테이블 rowsecurity 확인 | — | **22개 전량 true · 테이블별 정책 ≥1 · 정책 총수 62**(G-1) | REQ-GLB-02 |
| TC-GLB-02-S2 | 보안 | P0 | M2 세션 | **교차 계정 10항 전수 실행** | 전부 차단 | 1~2항 0행 · 3~4항 거부(WITH CHECK·복합 FK) · 5항 404 · 6항 0행 · 7~9항 정책 부재 거부 · 10항 미인증 0행(G-5) | REQ-GLB-02·REQ-AUTH-06 |
| TC-GLB-02-S3 | 보안 | P0 | L1·L2·A1 세션 | **교차 팀 T-1~T-33 · 파생 8항(T-5b·T-13b·T-19b·T-19c·T-20b·T-20c·T-20d·T-20e) 포함 41항 전수 실행** | 정의대로 | 2팀 4역할 + 팀 미소속 관리자 픽스처가 요건이다(G-6) | REQ-GLB-02·REQ-TEAM-02 |
| TC-GLB-02-X1 | 엣지 | P0 | — | 확장 정책 목록 확인 | — | 읽기 확장은 **tasks · leaves · notification_settings · daily_work_schedules 4종뿐**이다 | REQ-GLB-02 |
| TC-GLB-02-S4 | 보안 | P0 | 미인증 세션 | 전 테이블 SELECT | 결과 없음 | **0행 fail-closed** | REQ-GLB-02 |

## REQ-GLB-03 시각 UTC 저장·불변  P0

**근거**: timestamptz UTC 저장 · 표시·경계 판정만 profiles.timezone · 기록별 시간대 미저장.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-03-Z1 | 시간대 | P0 | 기록 다수 | **timezone 변경 전후 logged_at 체크섬 대조** | 표시만 재환산 | **체크섬 동일**(AC-04) [DATA-TZ-01] | REQ-GLB-03 |
| TC-GLB-03-Z2 | 시간대 | P0 | — | 스키마 확인 | — | **기록별 시간대 컬럼이 없다** — 있으면 같은 날 슬롯이 서로 다른 시간대를 가져 정렬 기준이 모호해진다 | REQ-GLB-03 |
| TC-GLB-03-B1 | 경계 | P0 | — | 일자 범위 조회 방식 확인 | — | 컬럼에 함수를 씌우지 않고 **UTC 절대 시각 범위 술어**로 비교한다 — 씌우면 인덱스를 못 쓰고 판정이 세션 시간대에 흔들린다 | REQ-GLB-03 |
| TC-GLB-03-Z3 | 시간대 | P0 | 자정 인접 기록 | 전 화면의 일자 귀속 확인 | 동일 | profiles.timezone 단일 기준이다 | REQ-GLB-03 |

## REQ-GLB-04 30분 슬롯 불변식  P0

**근거**: logged_at은 UTC 30분 그리드(분 ∈ {0, 30}·초 0) · date_bin CHECK · UNIQUE (user_id, logged_at).

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-04-B1 | 경계 | P0 | — | :00·:30 시각 저장 | 성공 | date_bin CHECK 통과 | REQ-GLB-04 |
| TC-GLB-04-B2 | 경계 | P0 | — | :17 같은 격자 밖 시각을 **직접 INSERT** | 해당 경로가 화면에 없다 | **CHECK가 거부**한다 — RPC의 log.invalid_slot(422)은 UX용 선검증이고 최종 방어는 CHECK다 | REQ-GLB-04 |
| TC-GLB-04-C1 | 동시성·정합 | P0 | — | 같은 (user_id, logged_at)에 병렬 저장 | 하나의 결과 | **정확히 1행** — UNIQUE + ON CONFLICT(AC-03) | REQ-GLB-04 |
| TC-GLB-04-S1 | 보안 | P0 | — | 제약 정의 확인 | — | work_logs에 UNIQUE (user_id, logged_at)과 date_bin CHECK가 실재한다 | REQ-GLB-04 |

## REQ-GLB-05 슬롯 다중 기록 구조  P0

**근거**: work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks · 복합 FK로 소유자 일치 강제.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-05-N1 | 정상 | P0 | — | 한 슬롯에 항목 2개 저장 | 항목 2개 표시 | **work_logs 1행 유지** + work_log_entries 2행 | REQ-GLB-05 |
| TC-GLB-05-X1 | 엣지 | P0 | — | work_logs 스키마 확인 | — | **category_id·memo·task_id 컬럼이 없다** — 전부 work_log_entries가 갖는다 | REQ-GLB-05 |
| TC-GLB-05-S1 | 보안 | P0 | M2 세션 | user_id는 M2이면서 work_log_id만 M1 슬롯을 가리키는 항목 INSERT | 해당 경로 없음 | 거부 — **복합 FK (user_id, work_log_id)** | REQ-GLB-05 |
| TC-GLB-05-S2 | 보안 | P0 | M1 세션 | task_id를 M2 태스크로 지정 | 선택지에 없다 | 거부 — 복합 FK (user_id, task_id) | REQ-GLB-05 |
| TC-GLB-05-X2 | 엣지 | P0 | — | 조인 테이블 존재 확인 | — | **N:M 조인 테이블이 없다** — 1:N 관계 2개로 분해했다 | REQ-GLB-05 |

## REQ-GLB-06 동시 진행 시간 축 규약  P0

**근거**: 한 슬롯의 항목이 여럿인 것은 그 30분 동안 여러 업무를 동시에 진행했다는 뜻이며 30분을 쪼개 나누지 않는다 · 시간은 **투입 분**(항목이 놓인 슬롯당 30)과 **점유 분**(기록 슬롯 수 × 30) 두 축이고 병행 정도는 **동시 진행 밀도**(Σ항목 수 ÷ 기록 슬롯 수)로 따로 낸다 · 셋 다 저장하지 않는 파생값 · 투입 분 합을 근로 시간으로 읽는 표면을 만들지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-06-B1 | 경계 | P0 | 항목 1·2·3·6개 슬롯 | 각 항목의 투입 분과 그 슬롯의 점유 분 확인 | 항목당 투입 분은 **전부 30** · 슬롯 점유 분은 항상 **30** | 항목 수로 나누지 않는다 — 30 ÷ 항목 수로 계산하면 병행한 업무의 소요가 실제보다 짧게 잡히고 공수 정확도가 조기 완료로 위장된다 | REQ-GLB-06 |
| TC-GLB-06-C1 | 동시성·정합 | P0 | 항목 수가 다른 슬롯 여럿 | 하루치 Σ투입 분 · 점유 분 · 동시 진행 밀도 대조 | Σ투입 분 ≥ 점유 분 · 밀도 = Σ항목 수 ÷ 기록 슬롯 수 | 항목이 하나뿐인 날만 두 값이 같고 병행이 있으면 **투입 합이 점유를 넘는 것이 정상**이다. 두 값을 억지로 맞추려 항목 수로 나누면 규약 위반이다 | REQ-GLB-06 |
| TC-GLB-06-X1 | 엣지 | P0 | — | work_log_entries · work_logs 스키마 확인 | — | **투입 분·점유 분·동시 진행 밀도 컬럼이 하나도 없다** — 셋 다 조회 시점에 산출한다. 저장하면 항목 추가·삭제마다 형제 행을 갱신해야 하고 갱신 누락이 곧 합계 오류가 된다 | REQ-GLB-06 |
| TC-GLB-06-C2 | 동시성·정합 | P0 | 항목 2개 슬롯 | 카테고리별 시간·태스크 실투입 시간·타임시트 스냅샷·AI 요약 입력 대조 | **투입 분 소비처 넷**이 같은 값(각 항목 30분) | 넷을 세어 맞춘다. **업무 집중 비중은 여기 들지 않는다** — 시간 가중이 아니라 슬롯 균등 평균이라 축이 다르다 | REQ-GLB-06·REQ-EFF-01 |
| TC-GLB-06-X2 | 엣지 | P0 | 병행 기록이 있는 날 | 투입 분 합을 근로 시간·정산 근거로 쓰는 표면 검색 | 두 값이 라벨로 구분된다 | **0건** — 정산 근거·총 기록 시간·기록률·공수 소화율 분모는 전부 점유 분을 쓴다. 카테고리 도넛처럼 둘을 함께 보이는 화면은 무엇이 투입이고 무엇이 점유인지 라벨로 밝힌다 | REQ-GLB-06 |

## REQ-GLB-07 팀 열람 definer 집계 전용  P0

**근거**: work_logs·work_log_entries에 팀 확장 정책 미생성 · 팀 집계 definer 4종만 경유 · 반환 타입에 memo 부재.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-07-S1 | 보안 | P0 | — | **work_logs·work_log_entries 정책 목록·표현식 조회** | — | **각각 소유자 정책 4개씩이고 표현식에 헬퍼 호출이 하나도 없다**(G-2 ①). 표현식 문자열 검사로 판정한다 | REQ-GLB-07 |
| TC-GLB-07-S2 | 보안 | P0 | L1·A1 세션 | 두 테이블 직접 SELECT | 결과 없음 | **0행**(T-1~T-4) — 에러가 아니라 빈 결과다 | REQ-GLB-07 |
| TC-GLB-07-S3 | 보안 | P0 | L1 세션 | team_overview·member_summary·member_task_entries 반환 확인 | — | **넷 모두 memo 컬럼·키가 없다**(G-2 ② — my_access_history 포함 4종) | REQ-GLB-07 |
| TC-GLB-07-S4 | 보안 | P0 | A1 세션 | timesheets.data 키 확인 | — | **memo 키가 없다**(G-2 ③) | REQ-GLB-07 |
| TC-GLB-07-S5 | 보안 | P0 | L1 세션 | 타인 태스크의 member_task_entries 반환과 본인 경로 반환 대조 | — | **memo 하나만 다르다**(G-2 ⑤) — 6컬럼(day · logged_at · category_id · category_name · color · engaged_minutes) | REQ-GLB-07 |
| TC-GLB-07-C1 | 동시성·정합 | P0 | L1 세션 | 팀 집계 호출 전후 team_access_logs 대조 | — | 규정 수만큼 증가(열람자 = 대상이면 미기록) | REQ-GLB-07·REQ-TEAM-09 |

## REQ-GLB-08 하이브리드 admin 전역 판정  P0

**근거**: profiles.is_admin 단일 정본 · user_role에 ADMIN 미도입 · is_my_member가 관리자에게 전역 true.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-08-S1 | 보안 | P0 | — | user_role enum 값 확인 | — | **ADMIN 값이 없다** | REQ-GLB-08 |
| TC-GLB-08-N1 | 정상 | P0 | **A1이 팀 미소속** | 관리 기능 전반 사용 | 전부 허용 | 팀에 속하지 않아도 전역 권한이 성립한다 | REQ-GLB-08 |
| TC-GLB-08-X1 | 엣지 | P0 | — | 관리자 판정 호출 경로 확인 | — | 정책·집계 함수·Route Handler가 **private.is_admin() 헬퍼 하나**를 호출한다 | REQ-GLB-08 |
| TC-GLB-08-X2 | 엣지 | P0 | — | is_my_member 정의 확인 | — | **관리자면 대상과 무관하게 참**을 반환해 관리자 ⊃ 팀장 계층을 헬퍼 한 곳에서 구현한다 | REQ-GLB-08 |
| TC-GLB-08-S2 | 보안 | P0 | — | led_team_ids에 admin 분기가 있는지 확인 | — | **없다** — 관리자는 어느 팀에도 속하지 않을 수 있어 "내가 LEADER인 팀"이 성립하지 않는다. 관리자 권한은 is_admin·is_my_member 축으로만 흐른다 | REQ-GLB-08 |
| TC-GLB-08-X3 | 엣지 | P1 | — | 단일 지점 위험 확인 | — | is_my_member의 admin 분기가 잘못 바뀌면 **읽기 확장 4종이 한꺼번에** 영향받는다 — 잔여 위험 R-14로 등재한다 | REQ-GLB-08 |

## REQ-GLB-09 LLM 서버 경유·키 비노출  P0

**근거**: Route Handler(Node.js 런타임) 전용 호출 · 키는 서버 전용 env.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-09-S1 | 보안 | P0 | 빌드 산출물 | **클라이언트 번들 문자열 검사** | — | **LLM 키 문자열 0건**(AC-10 · G-10) | REQ-GLB-09 |
| TC-GLB-09-S2 | 보안 | P0 | 요약 생성 중 | 브라우저 네트워크 확인 | — | LLM 엔드포인트 직접 요청 **0건** | REQ-GLB-09 |
| TC-GLB-09-S3 | 보안 | P0 | — | 런타임 선언 확인 | — | Node.js 런타임 고정 | REQ-GLB-09 |

## REQ-GLB-10 service role 키 비노출  P0

**근거**: 계정 발급·비활성화·인수인계만 service role Route Handler 예외 · 클라이언트 노출 금지.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-10-S1 | 보안 | P0 | 빌드 산출물 | 클라이언트 번들 검사 | — | **service role 키 문자열 0건**(AC-10) | REQ-GLB-10 |
| TC-GLB-10-S2 | 보안 | P0 | — | service role 사용 경로 목록 확인 | — | 계정 발급·비활성화·재활성화·인수인계·크론·메일 발송으로 한정된다 | REQ-GLB-10 |
| TC-GLB-10-S3 | 보안 | P0 | — | 각 경로의 admin 재확인 위치 확인 | — | **판정이 service role 클라이언트 생성보다 앞선다**(G-4) | REQ-GLB-10·REQ-AUTH-10 |
| TC-GLB-10-S4 | 보안 | P0 | — | 클라이언트 참조 env 접두 확인 | — | public 접두만 인라인된다 | REQ-GLB-10 |

## REQ-GLB-11 RLS 선활성 개발  P0

**근거**: 테이블 생성과 같은 마이그레이션에서 RLS를 활성화하고 정책 없는 활성 테이블을 남기지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-11-S1 | 보안 | P0 | 마이그레이션 적용 | RLS 미활성 테이블 검색 | — | **0건** | REQ-GLB-11 |
| TC-GLB-11-S2 | 보안 | P0 | 위와 동일 | 정책 0개인 활성 테이블 검색 | — | **0건** — 정책이 없으면 기본 거부라 기능이 조용히 죽는다 | REQ-GLB-11 |
| TC-GLB-11-X1 | 엣지 | P0 | 마이그레이션 파일 세트 | 테이블 생성문과 RLS 활성화문의 소속 파일 대조 | — | 테이블 생성과 RLS 활성화가 **같은 파일**에 있다 — 다른 파일로 갈라지면 그 사이 배포 시점에 정책 없는 노출 창이 열린다 | REQ-GLB-11 |

## REQ-GLB-12 구조화 출력 강제  P0

**근거**: generateObject + Zod · 응답 문자열을 JSON.parse로 파싱하지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-12-S1 | 보안 | P0 | — | **LLM 응답 JSON.parse 경로 검색** | — | **0건** — 금지 6항 | REQ-GLB-12 |
| TC-GLB-12-N1 | 정상 | P0 | 키 설정 | 요약 생성 | 스키마대로 구조화 | Zod 스키마가 형태를 강제한다 | REQ-GLB-12 |
| TC-GLB-12-E1 | 오류 | P0 | 스키마 이탈 응답 유도 | 생성 | 오류 통지 | ai.generation_failed(502) · **부분 결과 미저장** | REQ-GLB-12 |

## REQ-GLB-13 모델명 env 분리  P0

**근거**: 모델명·프로바이더를 코드에 하드코딩하지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-13-S1 | 보안 | P0 | — | **코드에서 모델명 하드코딩 검색** | — | **0건** — 금지 6항 | REQ-GLB-13 |
| TC-GLB-13-N1 | 정상 | P0 | env 변경 | 재생성 | 코드 수정 없이 교체 | ai_summaries.model이 env 값과 일치 | REQ-GLB-13 |

## REQ-GLB-14 LLM 상한 서버 강제  P0

**근거**: claim_ai_usage RPC로 원자 선점 · 클라이언트 비활성화는 UX 보조.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-14-C1 | 동시성·정합 | P0 | 잔여 1건 | **동시 요청 2건** | 하나만 성공 | 하나는 ai.daily_limit_exceeded(429)(G-9) | REQ-GLB-14 |
| TC-GLB-14-S1 | 보안 | P0 | 상한 도달 | 버튼 비활성화를 우회해 API 호출 | 오류 응답 | 429 — 판정은 서버다 | REQ-GLB-14 |
| TC-GLB-14-S2 | 보안 | P0 | — | ai_usage_logs UPDATE·DELETE 시도 | 해당 경로 없음 | 거부 — 정책 없음 | REQ-GLB-14 |

## REQ-GLB-15 집계 DB 수행  P0

**근거**: 집계는 DB에서 수행하고 클라이언트 집계를 두지 않는다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-15-N1 | 정상 | P0 | — | 집계 함수 목록 확인 | — | 집계 6종(**calc_efficiency만 definer** · stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree는 invoker) + 산출 코어 1 + 팀 집계 definer 4 | REQ-GLB-15 |
| TC-GLB-15-C1 | 동시성·정합 | P0 | 대량 데이터 | 대시보드·주간·효율·보드의 집계 값과 함수 반환 대조 | 일치 | 화면이 함수 반환을 그대로 쓴다 | REQ-GLB-15 |
| TC-GLB-15-X1 | 엣지 | P0 | — | 클라이언트 집계 코드 검색 | — | 원시 행을 모아 계산하는 경로가 **0건**이다 | REQ-GLB-15 |
| TC-GLB-15-X2 | 엣지 | P0 | 효율 기간 합계 | 산출 위치 확인 | — | 함수가 **기간 합계 행(day IS NULL) 1행**을 반환한다 — 클라이언트가 총점을 계산하면 원칙 위반이다 | REQ-GLB-15·REQ-EFF-10 |

## REQ-GLB-16 단일 범위 조회  P0

**근거**: 기간 조회는 단일 범위 쿼리 · N+1 금지 · 대량 목록은 페이지네이션.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-16-C1 | 동시성·정합 | P0 | 전 슬롯이 채워진 주 | 주간 조회 시 요청 수 측정 | — | **week_grid 1회** — 슬롯별 항목 재조회면 주 5일 × 16슬롯 = 80회 N+1 | REQ-GLB-16 |
| TC-GLB-16-C2 | 동시성·정합 | P0 | 팀원 다수 | 팀 현황 표 조회 시 요청 수 측정 | — | **team_overview 1회** — 팀원 수만큼 반복이면 실패 | REQ-GLB-16 |
| TC-GLB-16-C3 | 동시성·정합 | P0 | 카드 200장 | 보드 로드 시 요청 수 측정 | — | 단일 범위 쿼리 1회 · 카드별 투입 시간 개별 조회 0건 | REQ-GLB-16 |
| TC-GLB-16-C4 | 동시성·정합 | P0 | 대량 목록 7종 | 반환 행 수 측정 | — | 페이지 크기를 넘지 않는다 | REQ-GLB-16·REQ-CMN-05 |

## REQ-GLB-17 에러·응답 규약  P0

**근거**: {domain}.{snake_case} + HTTP 상태 · 비소유 자원은 404 통일 · 401과 403 구분.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-17-S1 | 보안 | P0 | M2 세션 | M1 자원에 UPDATE·DELETE | 오류 안내 | **common.not_found(404)** — 403을 주면 자원 존재가 노출된다 | REQ-GLB-17 |
| TC-GLB-17-E1 | 오류 | P0 | 미인증 | 보호 자원 요청 | 오류 응답 | **401**(인증되지 않음) | REQ-GLB-17 |
| TC-GLB-17-E2 | 오류 | P0 | 인증됐으나 권한 없음 | 관리 자원 요청 | 오류 응답 | **403** — 401과 구분된다 | REQ-GLB-17 |
| TC-GLB-17-X1 | 엣지 | P0 | — | 에러 코드 형식 전수 확인 | — | **72종 · 13 네임스페이스**가 {domain}.{snake_case} 형식을 따른다 | REQ-GLB-17 |
| TC-GLB-17-S2 | 보안 | P0 | 임의 오류 | 화면 문안 확인 | 코드가 노출되지 않는다 | 코드는 로그에만 남는다 | REQ-GLB-17·REQ-CMN-09 |

## REQ-GLB-18 단위 규약  P0

**근거**: 저장 기간값은 integer 분 · **기간값에 numeric 예외를 두지 않는다** · 파생 시간값인 투입 분·점유 분도 30의 배수라 정수 분이며 numeric인 것은 비율·계수뿐이다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-18-X1 | 엣지 | P0 | — | 기간값 컬럼 타입 확인 | — | estimated_minutes · base_work_minutes · break_minutes 등이 **integer 분** | REQ-GLB-18 |
| TC-GLB-18-B1 | 경계 | P0 | 항목 6개 슬롯(상한) | 투입 분·점유 분의 값과 타입 확인 | 항목당 30 · 점유 30 | **둘 다 integer이며 numeric 예외가 없다** — 항목 수와 무관하게 30의 배수라 소수점이 생길 자리가 없다 | REQ-GLB-18·REQ-GLB-06 |
| TC-GLB-18-C1 | 동시성·정합 | P0 | 임의 슬롯 | 집계 경로 전수의 시간값 반환 타입 확인 | — | stats_category_minutes의 total_minutes·occupied_minutes · stats_task_minutes의 total_minutes·allocated_minutes · member_task_entries의 engaged_minutes · week_grid entries의 engaged_minutes가 **전부 integer**다. numeric으로 선언된 것은 비율·계수뿐이며 — 동시 진행 밀도 · 효율 성분 · 생산성 가중치 · 효율 점수 — 이들은 기간값이 아니다 | REQ-GLB-18·REQ-GLB-06 |

## REQ-GLB-19 판정 강제 위치  P0

**근거**: 애플리케이션 조건문이 아니라 RLS + private definer 헬퍼 + BEFORE UPDATE 컬럼 가드.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-19-S1 | 보안 | P0 | — | **private 헬퍼 5종 정의 확인** | — | led_team_ids · my_team_ids · is_admin · is_my_member · shares_team이 **LANGUAGE sql · STABLE · SECURITY DEFINER · SET search_path = ''** 로 선언된다 | REQ-GLB-19 |
| TC-GLB-19-S2 | 보안 | P0 | — | 헬퍼 권한 확인 | — | **anon은 스키마 usage·함수 execute 어느 쪽도 받지 않는다** · authenticated만 execute를 받는다 | REQ-GLB-19 |
| TC-GLB-19-S3 | 보안 | P0 | — | **security definer 전수 확인** | — | **16종** — 헬퍼 5 · 코어 1 · 팀 집계 4 · 트리거 5 · 앱 RPC 1(reassign_task). 이 목록 밖의 definer 함수가 0건이다(G-1) | REQ-GLB-19 |
| TC-GLB-19-S4 | 보안 | P0 | M1 세션 | **private.calc_efficiency_core 직접 호출** | 해당 경로 없음 | **권한 오류로 거부** — authenticated execute revoke(T-29 · G-1) | REQ-GLB-19 |
| TC-GLB-19-S5 | 보안 | P0 | — | **public.calc_efficiency 인자 수 확인** | — | **정확히 2개(p_from, p_to)** — 3인자 호출이 스키마상 불가능하다(T-28 · G-1) | REQ-GLB-19 |
| TC-GLB-19-S6 | 보안 | P0 | — | **정책 표현식에 team_members 직접 서브쿼리 검색** | — | **0건** — 헬퍼 호출로만 판정한다(G-2 ①). 직접 서브쿼리는 정책 평가를 재귀시킨다 | REQ-GLB-19 |
| TC-GLB-19-S7 | 보안 | P0 | — | **트리거 함수 12종 확인** | — | set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · timesheets_supersede_guard · team_members_cleanup · task_activity_log | REQ-GLB-19 |
| TC-GLB-19-S8 | 보안 | P0 | — | definer 함수의 search_path 선언 확인 | — | **전부 SET search_path = ''** 이고 객체를 public. · private. · auth. 로 한정한다 | REQ-GLB-19 |
| TC-GLB-19-X1 | 엣지 | P0 | — | 애플리케이션 조건문 의존 검색 | — | 격리·권한 판정을 조건문에 두는 경로가 **0건**이다 | REQ-GLB-19 |
| TC-GLB-19-S9 | 보안 | P0 | — | **calc_efficiency_bulk 존재 확인** | — | **존재하지 않는다** — 같은 일을 하는 invoker 함수를 병행하면 검증·감사 없이 0으로 채워진 값을 내는 경로가 열린다 | REQ-GLB-19 |

## REQ-GLB-20 형상·시크릿 기준  P0

**근거**: 마이그레이션 형상 관리 · 시크릿은 서버 전용 env · 빌드 산출물 미포함.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-GLB-20-N1 | 정상 | P0 | — | 마이그레이션 형상 확인 | — | **26개** · NNNN_{name}.sql 4자리 번호 | REQ-GLB-20·REQ-TEC-01 |
| TC-GLB-20-S1 | 보안 | P0 | 빌드 산출물 | 시크릿 문자열 검사 | — | service role·LLM·SMTP **0건**(AC-10 · G-10) | REQ-GLB-20 |
| TC-GLB-20-X1 | 엣지 | P0 | — | Storage 버킷 확인 | — | **avatars · task-files 2종**이며 경로 규약은 각각 {user_id}/{filename} · {task_id}/{uuid}_{file_name}. task-files는 비공개다 | REQ-GLB-20·REQ-TEC-07 |

---

# 비기능 (REQ-NFR)

## REQ-NFR-01 성능·집계  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-01-C1 | 동시성·정합 | P0 | 대량 데이터 | 주요 화면 로드 시간·쿼리 수 측정 | 응답 지연이 기준 이내 | 집계는 DB 1회 호출이고 N+1이 0건이다 | REQ-NFR-01·REQ-GLB-16 |
| TC-NFR-01-X1 | 엣지 | P0 | 대량 데이터 | 인덱스 사용 확인 | — | 일자 범위 조회가 (user_id, logged_at) 인덱스를 탄다 — 컬럼에 함수를 씌우면 전 범위 스캔이 된다 | REQ-NFR-01·REQ-GLB-03 |
| TC-NFR-01-N1 | 정상 | P1 | 대량 데이터 | 페이지네이션 목록 로드 | 기준 이내 | 서버 범위 조회 | REQ-NFR-01·REQ-CMN-05 |
| TC-NFR-01-X2 | 엣지 | P1 | 콜드 스타트 후 | 첫 변이 요청 | 기준 이내 응답 | 서버리스 콜드스타트 영향을 관측한다 | REQ-NFR-01 |

## REQ-NFR-02 상태 3종 UI 공통 요건  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-02-N1 | 정상 | P1 | 전 화면 | 로딩 상태 확인 | 스켈레톤·스피너 표시 | 3초 이상 작업은 진행 표시 | REQ-NFR-02·REQ-CMN-08 |
| TC-NFR-02-N2 | 정상 | P1 | 데이터 0건 | 전 화면 순회 | 빈 상태 안내 | 데이터 부재와 대상 아님을 구분한다 | REQ-NFR-02·REQ-CMN-07 |
| TC-NFR-02-X1 | 엣지 | P1 | 오류 유도 | 전 화면 순회 | 토스트·에러 배너 · 크래시 없음 | 에러 경계가 잡는다 | REQ-NFR-02·REQ-CMN-09 |
| TC-NFR-02-C1 | 동시성·정합 | P1 | 전 화면 | 세 상태 모두 확인 | 셋 다 정의돼 있다 | 상태 하나라도 미정의면 실패다 | REQ-NFR-02 |

## REQ-NFR-03 모바일 375px  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-03-N1 | 정상 | P1 | 375×667 · 대량 데이터 | **화면 22본 전수** 순회 | 정상 표시 | body 가로 오버플로 0(측정값) | REQ-NFR-03·REQ-CMN-10 |
| TC-NFR-03-X1 | 엣지 | P1 | 375px | 간트·WBS·타임시트·주간 확인 | 가로 스크롤 컨테이너 내부만 | 최소 폭 보장 · 헤더 고정 | REQ-NFR-03 |
| TC-NFR-03-B1 | 경계 | P1 | 767·768 | 각각 확인 | 768에서 전환 | 오프바이원 0건 | REQ-NFR-03 |
| TC-NFR-03-X2 | 엣지 | P1 | 390×844 | 주요 조작 | 터치로 가능 | 최소 타깃 크기 | REQ-NFR-03 |

## REQ-NFR-04 진행·응답 표시  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-04-N1 | 정상 | P1 | 대상 작업 4종 | 각각 실행 | 진행 표시 | AI·메일·타임시트 확정·인수인계 | REQ-NFR-04·REQ-CMN-08 |
| TC-NFR-04-C1 | 동시성·정합 | P0 | 진행 중 | 버튼 연타 | 요청 1회 | **중복 실행 차단** — 상한을 두 배 소모하지 않는다 | REQ-NFR-04·REQ-CMN-08 |
| TC-NFR-04-X1 | 엣지 | P1 | 작업 실패 | 확인 | 진행 표시 해제 · 재실행 가능 | 잠김이 남지 않는다 | REQ-NFR-04 |

## REQ-NFR-05 접근성·키보드  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-05-N1 | 정상 | P1 | 모달 전수 | Tab 반복 | 포커스 트랩 · Esc 닫기 · 트리거 복귀 | 공통 규격 | REQ-NFR-05·REQ-CMN-06 |
| TC-NFR-05-N2 | 정상 | P1 | 보드 | 키보드로 상태 변경 | 카드 메뉴 대체 경로 동작 | 드래그가 유일 수단이 아니다 | REQ-NFR-05·REQ-BOARD-06 |
| TC-NFR-05-N3 | 정상 | P1 | 주간 히트맵 | 방향키 이동·Enter | 셀 도달·활성화 | 스크린 리더 레이블 부여 | REQ-NFR-05·REQ-WEEK-06 |
| TC-NFR-05-X1 | 엣지 | P1 | 마감 강조·상태 표시 | 색각 조건 확인 | 색 + 텍스트·아이콘 병행 | 색만으로 구분하지 않는다 | REQ-NFR-05·REQ-BOARD-10 |
| TC-NFR-05-N4 | 정상 | P1 | 폼 화면 | 검증 오류 발생 | 라벨·에러 메시지가 aria로 연결 | 필수 표시 | REQ-NFR-05 |

## REQ-NFR-06 가용성·안정성  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-06-X1 | 엣지 | P1 | 전 플로우 | 콘솔 확인 | **에러 0** | 무해한 경고는 에러가 아니다 | REQ-NFR-06·REQ-CMN-09 |
| TC-NFR-06-X2 | 엣지 | P1 | 외부 의존(LLM·SMTP·공휴일 소스) 실패 유도 | 각 기능 사용 | 우아한 실패 | 앱이 크래시하지 않는다 | REQ-NFR-06 |
| TC-NFR-06-C1 | 동시성·정합 | P1 | 네트워크 단절 후 복구 | 화면 조작 | 최신 상태로 수렴 | 중복·누락 0건 | REQ-NFR-06 |
| TC-NFR-06-N1 | 정상 | P1 | 팀 정책 추가 후 | **소유자 격리 케이스 전량 재실행** | 전부 통과 | 팀 확장이 기존 격리를 조용히 약화시키지 않았음을 회귀로 고정한다 | REQ-NFR-06·REQ-GLB-02 |

## REQ-NFR-07 Realtime·정책 성능  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-NFR-07-S1 | 보안 | P0 | **L2 세션** 구독 | T1 태스크 INSERT·UPDATE 발생 | 화면 변화 없음 | **이벤트 0건 수신** — 구독 경로에도 RLS가 적용된다. 판정은 화면 갱신이 아니라 **이벤트 수신 여부**다 | REQ-NFR-07·REQ-TEAM-20 |
| TC-NFR-07-X1 | 엣지 | P1 | L2 세션 구독 | T1 태스크 DELETE 발생 | — | **DELETE 이벤트에는 RLS가 적용되지 않는다** — 식별자가 새어도 정책 위반이 아님을 명시적으로 확인한다 | REQ-NFR-07 |
| TC-NFR-07-C1 | 동시성·정합 | P1 | — | 구독 등록 순서 확인 | — | **구독 확립 콜백 → 초기 조회** 순서다. 조회를 먼저 하면 그 사이 이벤트가 유실된다 | REQ-NFR-07 |
| TC-NFR-07-X2 | 엣지 | P1 | 정책 다수 적용 상태 | 조회 성능 측정 | 열화가 기준 이내 | 헬퍼 호출을 서브쿼리로 감싸 initPlan 캐싱을 유도한다 | REQ-NFR-07·REQ-GLB-19 |

---

# 기술·운영 (REQ-TEC)

## REQ-TEC-01 마이그레이션 형상 관리  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-01-N1 | 정상 | P0 | 클린 DB | **26개 순차 적용** | — | **무오류 완료**(AC-11) | REQ-TEC-01 |
| TC-TEC-01-X1 | 엣지 | P0 | — | 파일명 규약 확인 | — | NNNN_{name}.sql **4자리 번호** · 결번 없음 | REQ-TEC-01 |
| TC-TEC-01-N2 | 정상 | P0 | 적용 후 | 형상 확인 | — | 테이블 22 + auth.users · enum 10 · 정책 62 · 트리거 함수 12 · definer 17 | REQ-TEC-01 |
| TC-TEC-01-C1 | 동시성·정합 | P0 | 마이그레이션 적용 후 상태 | 재적용 | 무오류 | 멱등하거나 이미 적용됨으로 처리된다 | REQ-TEC-01 |

## REQ-TEC-02 Vercel 배포 파이프라인  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-02-N1 | 정상 | P0 | — | 기본 브랜치 푸시 | 프로덕션 자동 배포 | 배포 성공 · 앱 로드 | REQ-TEC-02 |
| TC-TEC-02-N2 | 정상 | P0 | — | 그 외 브랜치 푸시 | 프리뷰 배포 | 프로덕션에 영향 없음 | REQ-TEC-02 |
| TC-TEC-02-X1 | 엣지 | P1 | 배포 실패 유도 | 푸시 | 이전 배포가 유지된다 | 실패가 서비스 중단으로 이어지지 않는다 | REQ-TEC-02 |
| TC-TEC-02-N3 | 정상 | P0 | 배포 완료 | Route Handler 런타임 확인 | Node.js | 메일·LLM·크론·관리 경로가 Node 런타임이다 | REQ-TEC-02 |

## REQ-TEC-03 env·시크릿 관리  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-03-N1 | 정상 | P0 | — | env 목록 확인 | — | public 접두(클라이언트 인라인)와 서버 전용이 분리돼 있다 | REQ-TEC-03 |
| TC-TEC-03-S1 | 보안 | P0 | — | 서버 전용 env의 클라이언트 참조 검색 | — | **0건** | REQ-TEC-03·REQ-GLB-10 |
| TC-TEC-03-X1 | 엣지 | P0 | 필수 env 미설정 | 해당 기능 사용 | 우아한 실패 | 앱 전체가 죽지 않는다 | REQ-TEC-03 |
| TC-TEC-03-X2 | 엣지 | P1 | — | 저장소에 시크릿 커밋 여부 확인 | — | 0건 | REQ-TEC-03 |

## REQ-TEC-04 크론 등록 3종  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-04-N1 | 정상 | P0 | — | 크론 등록 확인 | — | **3종 분리 등록** — 공휴일 동기화 · 일일 리포트 · 미기록 리마인더 | REQ-TEC-04 |
| TC-TEC-04-X1 | 엣지 | P0 | — | 각 라우트 구현 확인 | — | **각 항목이 자기 라우트만 호출**하고 한 라우트가 다른 잡을 부수적으로 수행하는 분기가 0건이다 | REQ-TEC-04 |
| TC-TEC-04-X2 | 엣지 | P0 | — | 서버 시각 분기 검색 | — | **"지금 몇 시인가"로 잡을 고르는 분기가 0건**이다 — UTC 실행이라 시간대 경계에서 어긋난다. 대상 판정은 profiles.timezone 기준 일자와 발송 이력이다 | REQ-TEC-04 |
| TC-TEC-04-E1 | 오류 | P0 | 잘못된 시크릿 | 크론 라우트 호출 | — | **cron.unauthorized(401)** | REQ-TEC-04 |
| TC-TEC-04-S1 | 보안 | P0 | 인증된 일반 사용자 세션 | 크론 라우트 호출 | 접근 거부 | cron.unauthorized(401) | REQ-TEC-04 |
| TC-TEC-04-C1 | 동시성·정합 | P0 | 같은 날 2회 실행 | 결과 확인 | 재발송 0건 | **멱등** | REQ-TEC-04·REQ-MAIL-05 |
| TC-TEC-04-E2 | 오류 | P1 | 크론 작업 실행 실패 유도 | 호출 | — | cron.job_failed(500) — 멱등 재개 대상으로 남는다 | REQ-TEC-04 |
| TC-TEC-04-E3 | 오류 | P1 | 공휴일 외부 소스 실패 유도 | 동기화 크론 호출 | — | **cron.upstream_failed(502)** · holidays가 비면 분모 판정이 흔들리므로 실패를 표면화한다 | REQ-TEC-04 |
| TC-TEC-04-X3 | 엣지 | P1 | — | 크론 시크릿 공유 범위 확인 | — | 시크릿 하나를 3개 엔드포인트가 공유한다 — 잔여 위험 R-8로 등재한다 | REQ-TEC-04 |

## REQ-TEC-05 빌드 산출물 키 미포함  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-05-S1 | 보안 | P0 | 프로덕션 빌드 | **번들 문자열 검사** | — | service role·LLM·SMTP 문자열 **0건**(AC-10 · G-10) | REQ-TEC-05 |
| TC-TEC-05-S2 | 보안 | P0 | 위와 동일 | 클라이언트 참조 env 접두 확인 | — | public 접두만 인라인된다 | REQ-TEC-05 |
| TC-TEC-05-X1 | 엣지 | P0 | 배포 후 | 배포된 청크에서 재검사 | — | 로컬 빌드와 같은 결과 | REQ-TEC-05 |

## REQ-TEC-06 README 로컬 구동  P0

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-06-N1 | 정상 | P0 | 클린 환경 | README 절차 그대로 수행 | 로그인 화면 도달 | 환경변수 구성 · 프로젝트 구성 · 마이그레이션 적용 · 개발 서버 실행(AC-11) | REQ-TEC-06 |
| TC-TEC-06-X1 | 엣지 | P0 | 위와 동일 | 절차 중 누락 항목 확인 | 없다 | 문서에 없는 단계를 수행해야 하면 실패다 | REQ-TEC-06 |
| TC-TEC-06-X2 | 엣지 | P1 | 선택 env 미설정 | 구동 | 기본 기능 동작 | AI·메일은 우아한 실패로 남는다 | REQ-TEC-06·REQ-TEC-03 |

## REQ-TEC-07 Storage 버킷 형상  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-07-N1 | 정상 | P1 | — | 버킷 목록 확인 | — | **avatars · task-files 2종**. task-files는 public = false이며 file_size_limit 10MB · allowed_mime_types가 설정돼 있다 | REQ-TEC-07 |
| TC-TEC-07-S1 | 보안 | P0 | — | 버킷 정책 확인 | — | 읽기는 인증 사용자 전원 · 쓰기·삭제는 **경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 관리자** | REQ-TEC-07·REQ-SET-02 |
| TC-TEC-07-S2 | 보안 | P0 | — | 정책 없는 공개 버킷 검색 | — | **0건** — 정책 없이 만든 버킷은 곧 노출이다 | REQ-TEC-07 |
| TC-TEC-07-X1 | 엣지 | P1 | — | 버킷 생성 절차 확인 | — | 수동 생성이 아니라 형상 관리로 재현 가능하다 | REQ-TEC-07 |
| TC-TEC-07-S3 | 보안 | P0 | M2 세션 | M1 경로에 직접 업로드 | 해당 경로 없음 | 버킷 정책이 거부한다 | REQ-TEC-07·REQ-SET-02 |

## REQ-TEC-08 초기 시드  P1

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEC-08-N1 | 정상 | P1 | 마이그레이션 적용 직후 | 시드 상태 확인 | — | app_settings 1행(id = 1) · 전사 공용 카테고리 초기 세트 · 최초 관리자 계정 | REQ-TEC-08 |
| TC-TEC-08-C1 | 동시성·정합 | P1 | 시드 적용 후 | 재실행 | 무오류 | **멱등** — 행이 중복 생성되지 않는다 | REQ-TEC-08 |
| TC-TEC-08-X1 | 엣지 | P0 | 시드 직후 | 관리자 수 확인 | ≥ 1 | 관리자가 0명이면 계정 발급·팀 관리·정책 경로가 **처음부터 잠긴다** | REQ-TEC-08·REQ-TEAM-19 |
| TC-TEC-08-X2 | 엣지 | P1 | — | holidays 초기 상태 확인 | 비어 있을 수 있다 | 공휴일 동기화 크론이 채우는 유일 경로다 — 비면 분모·휴가 표시가 흔들린다 | REQ-TEC-08·REQ-TEC-04 |

---

## 커버리지 확인 (GLB · NFR · TEC — 누락 0)

| REQ ID | REQ명 | 우선순위 | TC 범위 | 유형 커버 |
|--------|-------|:---:|---------|-----------|
| REQ-GLB-01 | enum·제약 정의 | P0 | TC-GLB-01-N1~B1(5) | N·X·E·B |
| REQ-GLB-02 | RLS 소유자 격리·확장 예외 | P0 | TC-GLB-02-S1~S4(5) | S·X |
| REQ-GLB-03 | 시각 UTC 저장·불변 | P0 | TC-GLB-03-Z1~Z3(4) | Z·B |
| REQ-GLB-04 | 30분 슬롯 불변식 | P0 | TC-GLB-04-B1~S1(4) | B·C·S |
| REQ-GLB-05 | 슬롯 다중 기록 구조 | P0 | TC-GLB-05-N1~X2(5) | N·X·S |
| REQ-GLB-06 | 동시 진행 시간 축 규약 | P0 | TC-GLB-06-B1~X2(5) | B·C·X |
| REQ-GLB-07 | 팀 열람 definer 집계 전용 | P0 | TC-GLB-07-S1~C1(6) | S·C |
| REQ-GLB-08 | 하이브리드 admin 전역 판정 | P0 | TC-GLB-08-S1~X3(6) | S·N·X |
| REQ-GLB-09 | LLM 서버 경유·키 비노출 | P0 | TC-GLB-09-S1~S3(3) | S |
| REQ-GLB-10 | service role 키 비노출 | P0 | TC-GLB-10-S1~S4(4) | S |
| REQ-GLB-11 | RLS 선활성 개발 | P0 | TC-GLB-11-S1~X1(3) | S·X |
| REQ-GLB-12 | 구조화 출력 강제 | P0 | TC-GLB-12-S1~E1(3) | S·N·E |
| REQ-GLB-13 | 모델명 env 분리 | P0 | TC-GLB-13-S1~N1(2) | S·N |
| REQ-GLB-14 | LLM 상한 서버 강제 | P0 | TC-GLB-14-C1~S2(3) | C·S |
| REQ-GLB-15 | 집계 DB 수행 | P0 | TC-GLB-15-N1~X2(4) | N·C·X |
| REQ-GLB-16 | 단일 범위 조회 | P0 | TC-GLB-16-C1~C4(4) | C |
| REQ-GLB-17 | 에러·응답 규약 | P0 | TC-GLB-17-S1~S2(5) | S·E·X |
| REQ-GLB-18 | 단위 규약 | P0 | TC-GLB-18-X1~C1(3) | X·B·C |
| REQ-GLB-19 | 판정 강제 위치 | P0 | TC-GLB-19-S1~S9(10) | S·X |
| REQ-GLB-20 | 형상·시크릿 기준 | P0 | TC-GLB-20-N1~X1(3) | N·S·X |
| REQ-NFR-01 | 성능·집계 | P0 | TC-NFR-01-C1~X2(4) | C·X·N |
| REQ-NFR-02 | 상태 3종 UI 공통 요건 | P1 | TC-NFR-02-N1~C1(4) | N·X·C |
| REQ-NFR-03 | 모바일 375px | P1 | TC-NFR-03-N1~X2(4) | N·X·B |
| REQ-NFR-04 | 진행·응답 표시 | P1 | TC-NFR-04-N1~X1(3) | N·C·X |
| REQ-NFR-05 | 접근성·키보드 | P1 | TC-NFR-05-N1~N4(5) | N·X |
| REQ-NFR-06 | 가용성·안정성 | P1 | TC-NFR-06-X1~N1(4) | X·C·N |
| REQ-NFR-07 | Realtime·정책 성능 | P1 | TC-NFR-07-S1~X2(4) | S·X·C |
| REQ-TEC-01 | 마이그레이션 형상 관리 | P0 | TC-TEC-01-N1~C1(4) | N·X·C |
| REQ-TEC-02 | Vercel 배포 파이프라인 | P0 | TC-TEC-02-N1~N3(4) | N·X |
| REQ-TEC-03 | env·시크릿 관리 | P0 | TC-TEC-03-N1~X2(4) | N·S·X |
| REQ-TEC-04 | 크론 등록 3종 | P0 | TC-TEC-04-N1~X3(9) | N·X·E·S·C |
| REQ-TEC-05 | 빌드 산출물 키 미포함 | P0 | TC-TEC-05-S1~X1(3) | S·X |
| REQ-TEC-06 | README 로컬 구동 | P0 | TC-TEC-06-N1~X2(3) | N·X |
| REQ-TEC-07 | Storage 버킷 형상 | P1 | TC-TEC-07-N1~S3(5) | N·S·X |
| REQ-TEC-08 | 초기 시드 | P1 | TC-TEC-08-N1~X2(4) | N·C·X |

- **REQ 35/35 매핑 · 누락 0** — REQ-GLB-01~20 · REQ-NFR-01~07 · REQ-TEC-01~08 전수가 H2로 등장한다.
- TC 정의 수 **151**.
- **상위 게이트 전개**: **G-1**(TC-GLB-02-S1 · TC-GLB-19-S3·S4·S5 — RLS 미활성 0 · 정책 62 · definer 17 · private anon 권한 0 · 코어 execute 0 · 래퍼 인자 2개 + definer + 실호출 성립) · **G-2 ①**(TC-GLB-07-S1) · **G-2 ②③⑤**(TC-GLB-07-S3·S4·S5) · **G-2 ④**(TC-GLB-19-S4·S5) · **G-5**(TC-GLB-02-S2) · **G-6**(TC-GLB-02-S3) · **G-9**(TC-GLB-14-C1) · **G-10**(TC-GLB-09-S1 · TC-GLB-10-S1 · TC-TEC-05-S1) · **G-4**(TC-GLB-10-S3).
- **AC 연결**: **AC-09**(TC-GLB-02-S2·S3 — 타 계정·타 팀 조회 불가 + 팀장 계정으로도 메모 도달 경로 없음) · **AC-10**(TC-TEC-05-S1) · **AC-11**(TC-TEC-01-N1 · TC-TEC-06-N1) · AC-03(TC-GLB-04-C1) · AC-04(TC-GLB-03-Z1).
- **금지 6항 전수**: 클라이언트 LLM 키(TC-GLB-09-S1) · service role 키(TC-GLB-10-S1) · RLS 비활성 개발(TC-GLB-11-S1·S2) · JSON.parse 파싱(TC-GLB-12-S1) · 모델명 하드코딩(TC-GLB-13-S1) · 상한 없는 LLM(TC-GLB-14-C1·S1).
- **에러 코드 형식 규약**: TC-GLB-17-X1이 72종 · 13 네임스페이스의 {domain}.{snake_case} + HTTP 상태 형식을 전수 확인하고, 개별 코드의 발생 경로는 각 도메인 파일이 담당한다. cron 3종은 TC-TEC-04-E1·E2·E3이 전수 커버한다.
- **잔여 위험 연결**: R-8(TC-TEC-04-X3 — 크론 시크릿 단일 공용) · R-14(TC-GLB-08-X3 — is_my_member 단일 지점).

## 관련 문서

- 검증 게이트 정본(G-1~G-15) → [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
- 교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항(T-5b·T-13b·T-19b·T-19c·T-20b·T-20c·T-20d·T-20e) 포함 41항 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)
- 팀 열람 경계 실행 케이스 → [22_tc_team.md](./22_tc_team.md)
- 효율 함수 3계층 실행 케이스 → [17_tc_efficiency.md](./17_tc_efficiency.md)
- 검증 SQL(DATA-*) → [02_backend_testing.md](./02_backend_testing.md)
- 불변식(CT-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 프로덕션 배포 형상 → [08_production_deployment_checklist.md](./08_production_deployment_checklist.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
