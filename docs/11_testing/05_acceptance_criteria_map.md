# 05. 인수 기준(AC-01~11) ↔ 테스트 매핑

> **대상**: DayLog — 완료 기준 11항목의 검증 방법과 대응 테스트 케이스 매핑
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 효율 산식 v4 반영. AC-07 매핑에 **공수 소화율(REQ-EFF-16) 케이스 6건**과 DATA-EFF-11을 더하고 재정규화 가중을 30으로 고쳤다(D-17)
> **원천**: [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)(AC 원문·검증 방법·대응 REQ **정본**) · [04_e2e_testing.md](./04_e2e_testing.md) · [02_backend_testing.md](./02_backend_testing.md) · 도메인 상세 케이스(10~22)

완료 기준 11항목은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)가 정본이며 이 문서는 **각 AC를 어느 케이스가 판정하는지**만 연결한다. AC 문안·개수·대응 REQ를 여기서 재정의하지 않는다.

**AC는 기능 우선순위와 별개다** — P1·P2 기능이 포함된 시나리오(AC-02의 누락 큐 · AC-08의 정기 발송)도 인수 대상이며, 11항목 중 하나라도 불합격이면 완료로 보지 않는다.

## AC-01 판정 문구에 관한 주석

원천의 1번 항목은 자기 회원가입을 전제하나 D-03으로 공개 가입 경로가 없어졌으므로, 03_requirements가 판정 문구를 **"신규 사용자가 계정 확보 → 초기 확인 → 기록 1건까지 지원 없이 완료"** 로 재서술했다. **판정 대상 성질은 원문과 동일하다** — 원 기준이 재려던 것은 가입 경로의 존재가 아니라 온보딩 마찰의 부재이므로 완화가 아니다. 본 문서는 그 문구를 그대로 인용하며 재해석을 새로 하지 않는다.

---

## AC ↔ 검증 방법 ↔ 테스트 매핑

| AC | 시나리오 | 검증 방법(정본 요약) | 골든패스 | 상세 케이스 | DB 앵커 |
|----|----------|---------------------|----------|-------------|---------|
| **AC-01** | 계정 확보 → 초기 확인 → 기록 1건 | 실계정 E2E — 발급 → 메일 링크 수락 → 초기 확인 → 첫 기록. 완료 후 **7개 테이블 생성 행** 확인 | [E2E-01](./04_e2e_testing.md) 1~8단계 | [10](./10_tc_auth_onboarding.md) TC-AUTH-06-N1 · TC-AUTH-07-N1 · TC-ONB-01-N1 · TC-ONB-03-N1 · TC-ONB-04-N1·C1 · [12](./12_tc_worklog.md) TC-LOG-02-N1 | DATA-ONB-01·02 · DATA-LOG-02 |
| **AC-02** | 30분 경계 알림·스누즈·누락 처리 | 시각을 경계로 이동시켜 모달 표시 확인 · 세 경로 각각 실행 후 work_logs 상태 조회 · 탭 비활성 후 복귀로 누락 큐 확인 | [E2E-02](./04_e2e_testing.md) 1~6단계 | [13](./13_tc_quick_record.md) TC-QUICK-01-N1·X1 · TC-QUICK-04-N1·**N2**·**N3**·X1·**C2** · TC-QUICK-06-N1 | DATA-LOG-02 |
| **AC-03** | 동일 시점 중복 저장 방지 | 동일 슬롯에 동시 저장을 병렬로 보내고 work_logs 행 수가 **1**인지 확인 | [E2E-02](./04_e2e_testing.md) 7단계 | [12](./12_tc_worklog.md) TC-LOG-06-C1·C2·C3 · [13](./13_tc_quick_record.md) TC-QUICK-02-C1 | DATA-LOG-05 · DATA-CONSTRAINT-01 |
| **AC-04** | 시간대 변경 후 표시 시각 유지 | 기록 생성 → timezone 변경 → 저장된 logged_at **체크섬 동일성**과 화면 재환산을 함께 확인 | — | [18](./18_tc_settings.md) **TC-SET-01-Z1** · [12](./12_tc_worklog.md) TC-LOG-10-Z1·Z2·Z3 · [21](./21_tc_global_nfr_tec.md) TC-GLB-03-Z1·Z2 | **DATA-TZ-01** |
| **AC-05** | 카드 순서 변경 갱신 행 최소 | 카드 이동 전후 tasks 행의 updated_at·sort_key 변화를 조회해 **갱신 행이 1행**인지 확인 | [E2E-03](./04_e2e_testing.md) 6단계 | [15](./15_tc_board_tasks.md) **TC-BOARD-04-C1** · B1~B4 · X2·X3 | DATA-BOARD-02 |
| **AC-06** | AI 요약·재조회 미호출·1일 상한 | 생성 → 동일 기간 재조회 시 **LLM 호출 부재 확인** → 상한 초과까지 반복해 429 확인 | [E2E-06](./04_e2e_testing.md) 1~6단계 | [16](./16_tc_ai_summary.md) TC-AI-01-N1 · **TC-AI-06-N1·X1** · TC-AI-07-E1·**C1**·S1·S2 | DATA-AI-01·02·03 |
| **AC-07** | 효율 지표 산출·표시 | 기록 슬롯 4개 이상·미만 두 기간을 조회해 산출과 NULL 반환을 확인하고, 성분 하나를 모집단 0으로 만들어 **재정규화** 결과를 확인 | [E2E-04](./04_e2e_testing.md) 5~9단계 | [17](./17_tc_efficiency.md) TC-EFF-01-N1~N6 · **N9·N10·B4·B5·C1·X5**(공수 소화율 — REQ-EFF-16) · **X1**(재정규화 가중 30) · TC-EFF-04-B1~B4 · **TC-EFF-05-B1·B2** · TC-EFF-06-N1 | DATA-EFF-01~05 · **DATA-EFF-11** |
| **AC-08** | 메일 발송·설계 근거 제출 | 요청형 발송 후 수신 확인과 mail_logs 행 확인. 크론 라우트를 인증 헤더와 함께 호출해 정기 발송 경로 확인 | [E2E-07](./04_e2e_testing.md) 1~9단계 | [19](./19_tc_mail.md) TC-MAIL-05-N1 · TC-MAIL-01-N1·**S1**(수신자 파라미터 부재) · TC-MAIL-04-N1·E1 · TC-MAIL-06-N1 | DATA-MAIL-01·02 |
| **AC-09** | 타 계정·타 팀 데이터 조회·생성 불가 | 계정 2개로 교차 접근을 전 테이블에 수행해 0행·404 확인. **팀장 계정으로 팀원 메모에 도달하는 경로가 없음을 정책·함수 반환 타입으로 확인** | [E2E-05](./04_e2e_testing.md) 1~7단계 · [E2E-08](./04_e2e_testing.md) 4~5단계 | [22](./22_tc_team.md) **TC-TEAM-02-S1~S5** · TC-TEAM-05-S2 · [10](./10_tc_auth_onboarding.md) TC-AUTH-04-S1~X1 · [21](./21_tc_global_nfr_tec.md) TC-GLB-02-S2·S3 · TC-GLB-07-S1~S5 | DATA-TEAM-01~05 · DATA-SCHEMA-03 |
| **AC-10** | 빌드 산출물 키 미포함 | 프로덕션 빌드 산출물에 대한 키 문자열 검사 | [E2E-08](./04_e2e_testing.md) 8단계 | [21](./21_tc_global_nfr_tec.md) **TC-TEC-05-S1·S2** · TC-GLB-09-S1 · TC-GLB-10-S1 · [16](./16_tc_ai_summary.md) TC-AI-02-S1 · [19](./19_tc_mail.md) TC-MAIL-01-S4 | — |
| **AC-11** | README 로컬 구동 | 클린 환경에서 README 절차를 그대로 수행 | [E2E-08](./04_e2e_testing.md) 1·9단계 | [21](./21_tc_global_nfr_tec.md) **TC-TEC-01-N1** · **TC-TEC-06-N1**·X1·X2 | DATA-SCHEMA-04 |

---

## 판정 시 주의 — 화면으로 구별되지 않는 AC

아래 넷은 **화면 결과가 동일한 채로 불합격일 수 있다.** 각각의 판정 근거를 여기에 못 박는다.

| AC | 화면에서 보이는 것 | 실제 판정 근거 |
|----|-------------------|---------------|
| **AC-02** | 저장·스누즈·건너뛰기 셋 다 "모달이 닫힌다" | **work_logs 행 수** — 저장 1행(항목 있음) · 건너뛰기 1행(항목 0 · skipped) · **스누즈 0행** |
| **AC-03** | 어느 쪽이든 슬롯에 기록이 하나 보인다 | 병렬 저장 후 **행 수가 정확히 1** |
| **AC-05** | 카드가 드롭 지점에 앉는다 | 이동 전후 **updated_at이 바뀐 행 수가 1** |
| **AC-06** | 캐시 히트와 재호출이 같은 속도로 같은 요약을 낸다 | **ai_usage_logs 행 증가 여부** |
| **AC-09** | 팀원 상세가 평소처럼 렌더링된다 | **함수 반환 타입에 memo 키·컬럼이 없음** + work_logs 팀 조회가 **0행** |

---

## 검증 대상 체크

- [ ] **AC-01** 발급 → 수락 → 초기 확인 → 첫 기록. 7개 테이블 생성 행 확인. **고지 미확인 시 완료 차단**도 함께 확인한다
- [ ] **AC-02** 30분 경계 모달 · **스누즈 무행** · 건너뛰기 skipped · 탭 복귀 누락 큐
- [ ] **AC-03** 동시 저장 후 슬롯 1행(UNIQUE + upsert)
- [ ] **AC-04** 시간대 변경 전후 logged_at **체크섬 동일** · 기록별 시간대 컬럼 부재
- [ ] **AC-05** 카드 이동 갱신 행 1행(sort_key 중간값)
- [ ] **AC-06** 요약 생성 · 재조회 시 원장 불변 · 상한 초과 429 · 동시 요청 이중 통과 없음
- [ ] **AC-07** **6축** 산출(공수 소화율 포함) · 재정규화(태스크 계열 네 성분 NULL이면 가중 30) · A~D 등급 · 표본 부족 NULL
- [ ] **AC-08** 본인 수신 발송 · mail_logs 이력 · **수신자 지정 파라미터 부재** · 크론 경로 · 메일 설계 근거 문서 제출
- [ ] **AC-09** 교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항(T-5b·T-13b·T-19b·T-19c·T-20b·T-20c·T-20d·T-20e) 포함 41항 · **팀장 메모 도달 경로 0**
- [ ] **AC-10** 클라이언트 번들 시크릿 0건
- [ ] **AC-11** 마이그레이션 27개 순차 적용 무오류 + README 절차 구동

---

## 관련 문서

- AC 원문·검증 방법·대응 REQ 정본 → [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)
- 골든패스 시나리오 → [04_e2e_testing.md](./04_e2e_testing.md)
- DB 대조 앵커 → [02_backend_testing.md](./02_backend_testing.md)
- 불변식(CT-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
