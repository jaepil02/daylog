# 07. 기능 · 요구사항 커버리지 매트릭스

> **대상**: DayLog — 기능 150 + REQ 243 + AC 11 → 테스트 케이스 전수 매핑(누락 0 증빙)
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 결정0726(태스크 생성 권한 축소·협업 표면 신설)로 기능·REQ·에러 코드·TC 수 갱신
> **개정일**: 2026-07-26 — 동시 진행 전환(D-17). REQ 241 → **242**(REQ-EFF-16 신설) · EFF REQ 15 → **16** · TC 1343 → **1351**(EFF 91 → 98 · GLB 86 → 87) · F-LOG-05 명칭 변경
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). 에러 코드 71 → **72종**(team.assignment_requires_team 422 신설 · team 11 → 12) · TC 1351 → **1356**(TEAM 161 → 165 · BOARD 128 → 129). 기능 150 · REQ 242 · AC 11은 불변이다
> **개정일**: 2026-07-26 — TC ID 채번 정정으로 **TEAM 접두 실측 차이 해소**. TC-TEAM-02-N1 중복을 N4로 분리하고 규약 밖 채번 S10b를 S13으로 재채번했다. TC 1356 → **1360**(TEAM 165 → 167) · **행 수 = 유일 ID 수 = 1360**이 되어 중복 0 · 미해소 차이 0이다
> **개정일**: 2026-07-26 — F-CMN-02 기능명을 표준 레이아웃 · 콘텐츠 전면 사용으로 정합(UI/UX 원칙 7항)
> **원천**: [../02_features/README.md](../02_features/README.md)(기능 150 **채번 정본**) · [../03_requirements/README.md](../03_requirements/README.md)(REQ 243 + AC 11 **채번 정본**) · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)(에러 코드 72종) · 도메인 상세 케이스 파일(10~22)

이 문서는 **누락 기능 0 · 누락 REQ 0 · 누락 AC 0**을 실측 대조로 증빙한다. 수치는 도메인 케이스 파일에서 **직접 수집한 실측값**이며 추정치를 쓰지 않는다.

> **정합 담당 주석**: 본 파일은 doc-test가 실측으로 채운 상태이며 **추적성 최종 정합은 doc-trace 소관**이다. 03_requirements/15_traceability.md · 07_screen/02_traceability.md와의 교차 정합에서 수치가 조정될 수 있다. **미매핑이 발견되면 숨기지 않고 §5에 드러낸다.**
> **개정일**: 2026-07-27 — F-LOG-04의 기능명을 **슬롯 항목 가드**로 개정한다(효율 산식 v5 상한 폐지). **TC 수·접두별 수·총수는 그대로다** — 케이스 기대값만 바뀐다

## 검증 규칙

- 모든 기능ID는 [../02_features](../02_features/README.md)의 채번과 **1:1 대응**한다(추가·누락·재채번 금지).
- 기능 **150** · REQ **243** · AC **11** · 에러 코드 **72종**이 각각 ≥1 TC로 매핑된다.
- TC ID는 **TC-{도메인접두}-{기능번호}-{유형코드}{n}** 이며 전역 유일하다.
- 앵커는 **정의처가 실재해야 한다** — TC-*는 도메인 파일(10~22), DATA-*는 [02](./02_backend_testing.md), CT-*는 [06](./06_critical_test_cases.md), UI-*는 [03](./03_frontend_testing.md), E2E-*는 [04](./04_e2e_testing.md), PROD-*는 [08](./08_production_deployment_checklist.md)이 정의처다. 정의처에 없는 번호를 인용하면 커버리지가 명목상만 채워진다.
- 상위 게이트(**G-1~G-15** · 교차 계정 10항 · 교차 팀 **T-1~T-33 · 파생 8항 포함 41항**)는 [../10_security](../10_security/README.md)가 채번 정본이며 본 폴더는 **인용만** 한다.

---

## 0. 도메인 → 상세 케이스 파일 매핑

| 도메인 | 기능수 | REQ수 | 상세 케이스 파일 | 정의 TC수 |
|--------|:---:|:---:|------------------|:--:|
| AUTH · ONB | 16 | 26 | [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md) | 133 |
| DASH | 6 | 8 | [11_tc_dashboard.md](./11_tc_dashboard.md) | 47 |
| LOG | 17 | 26 | [12_tc_worklog.md](./12_tc_worklog.md) | 130 |
| QUICK | 9 | 12 | [13_tc_quick_record.md](./13_tc_quick_record.md) | 68 |
| WEEK | 5 | 6 | [14_tc_weekly.md](./14_tc_weekly.md) | 38 |
| BOARD · TASK | 26 | 40 | [15_tc_board_tasks.md](./15_tc_board_tasks.md) | 214 |
| AI | 11 | 13 | [16_tc_ai_summary.md](./16_tc_ai_summary.md) | 71 |
| EFF | 11 | 16 | [17_tc_efficiency.md](./17_tc_efficiency.md) | 98 |
| SET | 11 | 15 | [18_tc_settings.md](./18_tc_settings.md) | 93 |
| MAIL | 9 | 10 | [19_tc_mail.md](./19_tc_mail.md) | 67 |
| CMN | 11 | 11 | [20_tc_common.md](./20_tc_common.md) | 81 |
| GLB · NFR · TEC | — | 35 | [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) | 151 |
| TEAM | 18 | 24 | [22_tc_team.md](./22_tc_team.md) | 167 |
| **합계** | **150** | **243** | **13파일** | **1360** |

> GLB · NFR · TEC는 기능ID가 없는 횡단 요구사항이라 기능수를 "—"로 둔다(REQ 35 = GLB 20 + NFR 7 + TEC 8). 09번은 결번이 아니라 **채번하지 않은 번호**이며 크로스커팅 구간(01~08)과 도메인 구간(10~)의 경계를 비워 둔 배치다.

### TC 접두별 정의 수 (전역 유일 1360)

| 접두 | TC | 접두 | TC | 접두 | TC | 접두 | TC |
|------|:--:|------|:--:|------|:--:|------|:--:|
| TEAM | 167 | LOG | 130 | BOARD | 129 | AUTH | 107 |
| EFF | 98 | SET | 93 | GLB | 87 | TASK | 85 |
| CMN | 81 | AI | 71 | QUICK | 68 | MAIL | 67 |
| DASH | 47 | WEEK | 38 | TEC | 36 | ONB | 28 |
| NFR | 28 | — | — | — | — | **합계** | **1360** |

> **실측 방법**: 13개 도메인 케이스 파일에서 **굵게 표기를 제거한 뒤**(sed 's/\*\*//g') 표 행 선두의 TC ID를 전수 수집해 산출했다. 수집 정규식은 **TC-[A-Z]+-[0-9]+-[A-Za-z0-9]+** 로 소문자 접미까지 받아야 한다 — [A-Z][0-9]+ 로 자르면 S10b 같은 규약 밖 ID가 S10으로 접혀 집계가 조용히 틀린다. 집계 시 로케일을 **C로 고정**한다(기본 로케일에서는 한글 값이 동치로 접혀 같은 사고가 난다). **2026-07-26 갱신 ①**: BOARD 126 → 128(F-BOARD-02 보안 TC 2종 추가), TASK 55 → 85(F-TASK-07·08·09 신설 30종 추가) — 결정0726. **2026-07-26 갱신 ②**: EFF 91 → 98(공수 소화율 REQ-EFF-16 케이스 6종 + 공수 정확도 무회귀 1종), GLB 86 → 87(투입 분 오독 방지 TC-GLB-06-X2 신설) — D-17. **2026-07-26 갱신 ③**: TEAM 161 → 165(TC-TEAM-09-E3 · TC-TEAM-11-S4·S5·N4), BOARD 128 → 129(TC-BOARD-11-S1) — D-18. **2026-07-26 갱신 ④**: TEAM 165 → **167** — 채번 정정(TC-TEAM-02-N1 중복을 **N4**로 분리 · 규약 밖 채번 S10b를 **S13**으로 재채번해 집계에 편입). 나머지 접두는 불변이다.
>
> **실측 일치**: 같은 방법의 실측이 **행 1360 · 유일 ID 1360**로 본 표와 일치한다 — **중복 0 · 규약 밖 채번 0 · 미해소 차이 0**이다.

---

## 1. 기능 150 → TC 앵커 (누락 0)

### 1. 인증·계정 발급 (AUTH — 12기능)

정의처: [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-AUTH-01 | 로그인 · 로그아웃 | P0 | REQ-AUTH-01 · REQ-AUTH-02 | TC-AUTH-01-* | 9 |
| F-AUTH-02 | 쿠키 기반 세션 관리 | P0 | REQ-AUTH-03 | TC-AUTH-02-* | 7 |
| F-AUTH-03 | 보호 라우트 접근 차단 · 공개 경로 한정 | P0 | REQ-AUTH-04 · REQ-AUTH-05 | TC-AUTH-03-* | 9 |
| F-AUTH-04 | RLS 소유자 격리 | P0 | REQ-AUTH-06 | TC-AUTH-04-* | 10 |
| F-AUTH-05 | 비밀번호 재설정 | P1 | REQ-AUTH-07 · REQ-AUTH-08 | TC-AUTH-05-* | 8 |
| F-AUTH-06 | 관리자 계정 발급 | P0 | REQ-AUTH-09 · REQ-AUTH-10 | TC-AUTH-06-* | 11 |
| F-AUTH-07 | 초대 수락 · 비밀번호 설정 | P0 | REQ-AUTH-11 · REQ-AUTH-12 | TC-AUTH-07-* | 8 |
| F-AUTH-08 | 초대 상태 관리 · 재발송 · 취소 | P1 | REQ-AUTH-13 | TC-AUTH-08-* | 7 |
| F-AUTH-09 | 계정 비활성화 · 재활성화 | P1 | REQ-AUTH-14 | TC-AUTH-09-* | 8 |
| F-AUTH-10 | 퇴사자 업무 일괄 인수인계 | P2 | REQ-AUTH-15 · REQ-AUTH-16 | TC-AUTH-10-* | 10 |
| F-AUTH-11 | 직원 관리 화면 | P1 | REQ-AUTH-17 | TC-AUTH-11-* | 8 |
| F-AUTH-12 | 하이브리드 admin 전역 판정 | P0 | REQ-AUTH-18 · REQ-AUTH-19 | TC-AUTH-12-* | 10 |

### 2. 온보딩 (ONB — 4기능)

정의처: [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-ONB-01 | 최초 로그인 초기 확인 | P0 | REQ-ONB-01 · REQ-ONB-02 | TC-ONB-01-* | 7 |
| F-ONB-02 | 온보딩 완료 판정 · 재진입 방지 | P1 | REQ-ONB-03 | TC-ONB-02-* | 7 |
| F-ONB-03 | 발급 시 계정 원자 시드 | P0 | REQ-ONB-04 · REQ-ONB-05 | TC-ONB-03-* | 7 |
| F-ONB-04 | 열람 범위 고지 | P0 | REQ-ONB-06 · REQ-ONB-07 | TC-ONB-04-* | 7 |

### 3. 대시보드 (DASH — 6기능)

정의처: [11_tc_dashboard.md](./11_tc_dashboard.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-DASH-01 | 당일 기록률 | P0 | REQ-DASH-01 · REQ-DASH-02 | TC-DASH-01-* | 15 |
| F-DASH-02 | 카테고리 분포 | P0 | REQ-DASH-03 | TC-DASH-02-* | 7 |
| F-DASH-03 | 미기록 시간대 안내 | P1 | REQ-DASH-04 · REQ-DASH-05 | TC-DASH-03-* | 7 |
| F-DASH-04 | 진행 중 태스크 위젯 | P1 | REQ-DASH-06 | TC-DASH-04-* | 6 |
| F-DASH-05 | 오늘 근무시간 카드 | P1 | REQ-DASH-07 | TC-DASH-05-* | 7 |
| F-DASH-06 | 카드 높이 제한 · 무스크롤 배치 | P2 | REQ-DASH-08 | TC-DASH-06-* | 5 |

### 4. 업무 기록 (LOG — 17기능)

정의처: [12_tc_worklog.md](./12_tc_worklog.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-LOG-01 | 30분 슬롯 타임테이블 | P0 | REQ-LOG-01 · REQ-LOG-02 | TC-LOG-01-* | 8 |
| F-LOG-02 | 슬롯 기록 작성 · 편집 · 삭제 | P0 | REQ-LOG-03 · REQ-LOG-04 | TC-LOG-02-* | 12 |
| F-LOG-03 | 슬롯 다중 업무 기록 | P0 | REQ-LOG-05 · REQ-LOG-06 | TC-LOG-03-* | 9 |
| F-LOG-04 | 슬롯 항목 가드 | P1 | REQ-LOG-07 · REQ-LOG-08 | TC-LOG-04-* | 8 |
| F-LOG-05 | 슬롯 시간 축 규약 | P0 | REQ-LOG-09 | TC-LOG-05-* | 8 |
| F-LOG-06 | 동일 시점 중복 기록 방지 | P0 | REQ-LOG-10 · REQ-LOG-11 | TC-LOG-06-* | 6 |
| F-LOG-07 | 연속 구간 일괄 입력 | P1 | REQ-LOG-12 | TC-LOG-07-* | 6 |
| F-LOG-08 | 날짜 이동 · 단일 진입점 | P0 | REQ-LOG-13 | TC-LOG-08-* | 7 |
| F-LOG-09 | 낙관적 UI 갱신 · 롤백 | P0 | REQ-LOG-14 | TC-LOG-09-* | 6 |
| F-LOG-10 | 시간대 불변 표시 | P0 | REQ-LOG-15 | TC-LOG-10-* | 6 |
| F-LOG-11 | 직전 기록 복사 | P2 | REQ-LOG-16 | TC-LOG-11-* | 6 |
| F-LOG-12 | 타임테이블 표시 보조 | P2 | REQ-LOG-17 | TC-LOG-12-* | 5 |
| F-LOG-13 | 슬롯 시간 선택 UI 개선 | P1 | REQ-LOG-18 | TC-LOG-13-* | 6 |
| F-LOG-14 | 휴가 등록 · 취소 | P1 | REQ-LOG-19 · REQ-LOG-20 | TC-LOG-14-* | 10 |
| F-LOG-15 | 휴가 · 공휴일 일자 표시 | P1 | REQ-LOG-21 · REQ-LOG-22 | TC-LOG-15-* | 8 |
| F-LOG-16 | 일별 출근 · 퇴근 시각 설정 | P1 | REQ-LOG-23 · REQ-LOG-24 | TC-LOG-16-* | 10 |
| F-LOG-17 | 일별 근무 window 기준 그리드 렌더링 | P0 | REQ-LOG-25 · REQ-LOG-26 | TC-LOG-17-* | 9 |

### 5. 빠른 기록 (QUICK — 9기능)

정의처: [13_tc_quick_record.md](./13_tc_quick_record.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-QUICK-01 | 30분 경계 감지 | P0 | REQ-QUICK-01 | TC-QUICK-01-* | 7 |
| F-QUICK-02 | 빠른 기록 모달 | P0 | REQ-QUICK-02 · REQ-QUICK-03 | TC-QUICK-02-* | 9 |
| F-QUICK-03 | 브라우저 알림 · 권한 거부 폴백 | P1 | REQ-QUICK-04 | TC-QUICK-03-* | 6 |
| F-QUICK-04 | 저장 · 스누즈 · 건너뛰기 | P0 | REQ-QUICK-05 · REQ-QUICK-06 · REQ-QUICK-07 | TC-QUICK-04-* | 10 |
| F-QUICK-05 | 건너뜀 셋째 상태 | P0 | REQ-QUICK-08 | TC-QUICK-05-* | 7 |
| F-QUICK-06 | 누락 구간 순차 질의 | P1 | REQ-QUICK-09 | TC-QUICK-06-* | 7 |
| F-QUICK-07 | 제외 시간대 · 주말 · 휴가 · 공휴일 제외 | P1 | REQ-QUICK-10 | TC-QUICK-07-* | 8 |
| F-QUICK-08 | 3초 이내 기록 UX | P1 | REQ-QUICK-11 | TC-QUICK-08-* | 7 |
| F-QUICK-09 | 최근 메모 제안 · 직전 기록 이어가기 | P2 | REQ-QUICK-12 | TC-QUICK-09-* | 7 |

### 6. 주간 (WEEK — 5기능)

정의처: [14_tc_weekly.md](./14_tc_weekly.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-WEEK-01 | 주간 히트맵 | P0 | REQ-WEEK-01 · REQ-WEEK-02 | TC-WEEK-01-* | 11 |
| F-WEEK-02 | 주간 단일 조회 | P0 | REQ-WEEK-03 | TC-WEEK-02-* | 7 |
| F-WEEK-03 | 셀 · 요일 헤더 이동 | P1 | REQ-WEEK-04 | TC-WEEK-03-* | 6 |
| F-WEEK-04 | 휴가 · 공휴일 표기 | P1 | REQ-WEEK-05 | TC-WEEK-04-* | 7 |
| F-WEEK-05 | 열 폭 균등 · 셀 접근성 | P2 | REQ-WEEK-06 | TC-WEEK-05-* | 7 |

### 7. 보드 (BOARD — 17기능)

정의처: [15_tc_board_tasks.md](./15_tc_board_tasks.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-BOARD-01 | 4단계 칸반 보드 | P0 | REQ-BOARD-01 · REQ-BOARD-02 | TC-BOARD-01-* | 7 |
| F-BOARD-02 | 태스크 생성 · 수정 · 삭제 | P0 | REQ-BOARD-03 · REQ-BOARD-04 | TC-BOARD-02-* | 13 |
| F-BOARD-03 | 드래그 상태 · 순서 변경 | P0 | REQ-BOARD-05 · REQ-BOARD-06 | TC-BOARD-03-* | 9 |
| F-BOARD-04 | 순서 갱신 행 수 최소화 | P0 | REQ-BOARD-07 | TC-BOARD-04-* | 9 |
| F-BOARD-05 | 드래그 실패 복원 | P1 | REQ-BOARD-08 | TC-BOARD-05-* | 6 |
| F-BOARD-06 | 카드 시간 정보 표시 | P1 | REQ-BOARD-09 | TC-BOARD-06-* | 6 |
| F-BOARD-07 | 마감 임박 강조 · 컬럼 카드 수 | P2 | REQ-BOARD-10 | TC-BOARD-07-* | 6 |
| F-BOARD-08 | 업무 허브 4탭 | P0 | REQ-BOARD-11 · REQ-BOARD-12 | TC-BOARD-08-* | 7 |
| F-BOARD-09 | 할 일 뷰 | P1 | REQ-BOARD-13 | TC-BOARD-09-* | 6 |
| F-BOARD-10 | 간트 차트 뷰 | P1 | REQ-BOARD-14 · REQ-BOARD-15 | TC-BOARD-10-* | 7 |
| F-BOARD-11 | 간트 기간 드래그 조정 | P2 | REQ-BOARD-16 | TC-BOARD-11-* | 7 |
| F-BOARD-12 | WBS 트리 뷰 | P1 | REQ-BOARD-17 · REQ-BOARD-18 | TC-BOARD-12-* | 8 |
| F-BOARD-13 | WBS 롤업 요약 · 진척률 | P1 | REQ-BOARD-19 | TC-BOARD-13-* | 6 |
| F-BOARD-14 | WBS 인라인 편집 · 하위 추가 · 승격/강등 | P1 | REQ-BOARD-20 · REQ-BOARD-21 | TC-BOARD-14-* | 11 |
| F-BOARD-15 | 태스크 생성 모달 단일 레이어 | P0 | REQ-BOARD-22 | TC-BOARD-15-* | 6 |
| F-BOARD-16 | 태스크 ↔ 기록 항목 연결 | P0 | REQ-BOARD-23 · REQ-BOARD-24 | TC-BOARD-16-* | 7 |
| F-BOARD-17 | 기록 저장 시 자동 착수 전이 | P1 | REQ-BOARD-25 · REQ-BOARD-26 | TC-BOARD-17-* | 8 |

### 8. 태스크 (TASK — 9기능)

정의처: [15_tc_board_tasks.md](./15_tc_board_tasks.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-TASK-01 | 태스크 상세 화면 | P0 | REQ-TASK-01 · REQ-TASK-02 | TC-TASK-01-* | 9 |
| F-TASK-02 | 태스크 투입 시간 조회 | P0 | REQ-TASK-03 | TC-TASK-02-* | 13 |
| F-TASK-03 | 태스크 이력 기록 · 조회 | P0 | REQ-TASK-04 · REQ-TASK-05 | TC-TASK-03-* | 11 |
| F-TASK-04 | 이슈 보고 | P1 | REQ-TASK-06 | TC-TASK-04-* | 7 |
| F-TASK-05 | 이슈 해결 처리 | P1 | REQ-TASK-07 | TC-TASK-05-* | 7 |
| F-TASK-06 | 이슈 태스크 승격 | P1 | REQ-TASK-08 | TC-TASK-06-* | 8 |
| F-TASK-07 | 이슈 처리 내용 작성 | P1 | REQ-TASK-09 | TC-TASK-07-* | 7 |
| F-TASK-08 | 태스크 댓글 — 진행 상황 공유 · 이슈 논의 | P1 | REQ-TASK-10 · REQ-TASK-11 | TC-TASK-08-* | 11 |
| F-TASK-09 | 태스크 첨부파일 | P1 | REQ-TASK-12 · REQ-TASK-13 · REQ-TASK-14 | TC-TASK-09-* | 12 |

### 9. AI 요약 (AI — 11기능)

정의처: [16_tc_ai_summary.md](./16_tc_ai_summary.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-AI-01 | 기간별 요약 생성 · 기간 이동 | P0 | REQ-AI-01 · REQ-AI-02 | TC-AI-01-* | 10 |
| F-AI-02 | 서버 경유 LLM 호출 | P0 | REQ-AI-03 | TC-AI-02-* | 7 |
| F-AI-03 | 구조화 출력 강제 | P0 | REQ-AI-04 | TC-AI-03-* | 6 |
| F-AI-04 | 근거 기록 원문 반환 | P0 | REQ-AI-05 | TC-AI-04-* | 5 |
| F-AI-05 | 근거 대조 검증 | P1 | REQ-AI-06 | TC-AI-05-* | 6 |
| F-AI-06 | 요약 결과 캐싱 | P0 | REQ-AI-07 | TC-AI-06-* | 6 |
| F-AI-07 | 1일 호출 상한 서버 강제 | P0 | REQ-AI-08 · REQ-AI-09 | TC-AI-07-* | 9 |
| F-AI-08 | 프롬프트 인젝션 방어 | P0 | REQ-AI-10 | TC-AI-08-* | 6 |
| F-AI-09 | 프로바이더 교체 가능 구조 | P1 | REQ-AI-11 | TC-AI-09-* | 5 |
| F-AI-10 | 요약 결과 편집 · 복사 | P2 | REQ-AI-12 | TC-AI-10-* | 5 |
| F-AI-11 | AI 생성 표기 · 생성 시각 | P1 | REQ-AI-13 | TC-AI-11-* | 6 |

### 10. 효율 지표 (EFF — 11기능)

정의처: [17_tc_efficiency.md](./17_tc_efficiency.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-EFF-01 | 효율 점수 산출 | P0 | REQ-EFF-01 · REQ-EFF-02 · REQ-EFF-03 · **REQ-EFF-16** | TC-EFF-01-* | 21 |
| F-EFF-02 | DB 함수 기반 산출 | P0 | REQ-EFF-04 | TC-EFF-02-* | 9 |
| F-EFF-03 | 분모 window 단일 정본 | P0 | REQ-EFF-05 · REQ-EFF-06 | TC-EFF-03-* | 10 |
| F-EFF-04 | A~D 등급 판정 | P0 | REQ-EFF-07 | TC-EFF-04-* | 9 |
| F-EFF-05 | 표본 부족 게이트 · 안내 | P1 | REQ-EFF-08 | TC-EFF-05-* | 6 |
| F-EFF-06 | 구성요소 분해 표시 | P1 | REQ-EFF-09 | TC-EFF-06-* | 5 |
| F-EFF-07 | 일자별 추이 차트 | P1 | REQ-EFF-10 | TC-EFF-07-* | 5 |
| F-EFF-08 | 기초 통계 | P1 | REQ-EFF-11 | TC-EFF-08-* | 7 |
| F-EFF-09 | 공수 정확도 태스크 드릴다운 | P2 | REQ-EFF-12 | TC-EFF-09-* | 6 |
| F-EFF-10 | 조회 기간 선택 · 이동 | P1 | REQ-EFF-13 | TC-EFF-10-* | 7 |
| F-EFF-11 | 팀원 · 전사 효율 조회 | P1 | REQ-EFF-14 · REQ-EFF-15 | TC-EFF-11-* | 13 |

### 11. 설정 (SET — 11기능)

정의처: [18_tc_settings.md](./18_tc_settings.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-SET-01 | 프로필 설정 | P0 | REQ-SET-01 | TC-SET-01-* | 10 |
| F-SET-02 | 프로필 사진 설정 | P1 | REQ-SET-02 · REQ-SET-03 | TC-SET-02-* | 10 |
| F-SET-03 | 비밀번호 변경 | P1 | REQ-SET-04 | TC-SET-03-* | 6 |
| F-SET-04 | 알림 설정 | P0 | REQ-SET-05 · REQ-SET-06 | TC-SET-04-* | 11 |
| F-SET-05 | 테스트 알림 발송 | P2 | REQ-SET-07 | TC-SET-05-* | 5 |
| F-SET-06 | 카테고리 관리 | P0 | REQ-SET-08 · REQ-SET-09 | TC-SET-06-* | 11 |
| F-SET-07 | 카테고리 보관 · 복원 | P1 | REQ-SET-10 | TC-SET-07-* | 7 |
| F-SET-08 | 카테고리 생산성 가중치 설정 | P1 | REQ-SET-11 | TC-SET-08-* | 7 |
| F-SET-09 | 회사 정책 설정 | P1 | REQ-SET-12 · REQ-SET-13 | TC-SET-09-* | 12 |
| F-SET-10 | 열람 범위 고지 상시 확인 | P2 | REQ-SET-14 | TC-SET-10-* | 5 |
| F-SET-11 | 피열람 이력 조회 | P1 | REQ-SET-15 | TC-SET-11-* | 9 |

### 12. 메일 (MAIL — 9기능)

정의처: [19_tc_mail.md](./19_tc_mail.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-MAIL-01 | 메일 리포트 발송 | P0 | REQ-MAIL-01 · REQ-MAIL-02 | TC-MAIL-01-* | 9 |
| F-MAIL-02 | 발송량 상한 | P1 | REQ-MAIL-03 | TC-MAIL-02-* | 8 |
| F-MAIL-03 | 발송 실패 처리 | P2 | REQ-MAIL-04 | TC-MAIL-03-* | 6 |
| F-MAIL-04 | 정기 발송 | P1 | REQ-MAIL-05 | TC-MAIL-04-* | 8 |
| F-MAIL-05 | 사용자 요청 발송 | P1 | REQ-MAIL-06 | TC-MAIL-05-* | 7 |
| F-MAIL-06 | 메일 발송 이력 | P1 | REQ-MAIL-07 | TC-MAIL-06-* | 7 |
| F-MAIL-07 | 미기록 리마인더 메일 | P2 | REQ-MAIL-08 | TC-MAIL-07-* | 10 |
| F-MAIL-08 | 메일 수신 · 정기 발송 설정 | P1 | REQ-MAIL-09 | TC-MAIL-08-* | 7 |
| F-MAIL-09 | 기록 0건 미발송 | P2 | REQ-MAIL-10 | TC-MAIL-09-* | 5 |

### 13. 공통 (CMN — 11기능)

정의처: [20_tc_common.md](./20_tc_common.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-CMN-01 | 시간대 처리 공통 유틸 | P0 | REQ-CMN-01 | TC-CMN-01-* | 7 |
| F-CMN-02 | 표준 레이아웃 · 콘텐츠 전면 사용 | P1 | REQ-CMN-02 | TC-CMN-02-* | 7 |
| F-CMN-03 | 메뉴 2depth 네비게이션 · 모바일 드로어 | P1 | REQ-CMN-03 | TC-CMN-03-* | 7 |
| F-CMN-04 | 역할 기반 네비 노출 | P1 | REQ-CMN-04 | TC-CMN-04-* | 9 |
| F-CMN-05 | 페이지네이션 공통 규약 | P1 | REQ-CMN-05 | TC-CMN-05-* | 8 |
| F-CMN-06 | 모달 단일 레이어 · 무스크롤 | P1 | REQ-CMN-06 | TC-CMN-06-* | 9 |
| F-CMN-07 | 빈 상태 화면 | P1 | REQ-CMN-07 | TC-CMN-07-* | 6 |
| F-CMN-08 | 진행 상태 표시 | P1 | REQ-CMN-08 | TC-CMN-08-* | 7 |
| F-CMN-09 | 오류 통지 | P1 | REQ-CMN-09 | TC-CMN-09-* | 6 |
| F-CMN-10 | 모바일 대응 | P1 | REQ-CMN-10 | TC-CMN-10-* | 8 |
| F-CMN-11 | 실행 취소 | P2 | REQ-CMN-11 | TC-CMN-11-* | 7 |

### 14. 팀·권한·타임시트 (TEAM — 18기능)

정의처: [22_tc_team.md](./22_tc_team.md)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 앵커 | TC수 |
|--------|--------|:---:|----------|---------|:--:|
| F-TEAM-01 | 팀 · 멤버십 모델 | P0 | REQ-TEAM-01 | TC-TEAM-01-* | 9 |
| F-TEAM-02 | 하이브리드 RBAC · 읽기 확장 | P0 | REQ-TEAM-02 · REQ-TEAM-03 | TC-TEAM-02-* | 18 |
| F-TEAM-03 | 팀 관리 화면 | P0 | REQ-TEAM-04 | TC-TEAM-03-* | 7 |
| F-TEAM-04 | 팀원 현황 표 | P0 | REQ-TEAM-05 · REQ-TEAM-06 | TC-TEAM-04-* | 8 |
| F-TEAM-05 | 팀원 집계 드릴다운 | P0 | REQ-TEAM-07 · REQ-TEAM-08 | TC-TEAM-05-* | 12 |
| F-TEAM-06 | 열람 감사 기록 | P0 | REQ-TEAM-09 | TC-TEAM-06-* | 9 |
| F-TEAM-07 | 팀원 휴가 조회 · 팀 휴가 캘린더 | P1 | REQ-TEAM-10 | TC-TEAM-07-* | 7 |
| F-TEAM-08 | 팀원 일별 근무 스케줄 열람 | P1 | REQ-TEAM-11 | TC-TEAM-08-* | 6 |
| F-TEAM-09 | 업무 할당 · 담당자 필터 | P0 | REQ-TEAM-12 · REQ-TEAM-13 | TC-TEAM-09-* | 10 |
| F-TEAM-10 | 담당자 재지정 | P1 | REQ-TEAM-14 | TC-TEAM-10-* | 8 |
| F-TEAM-11 | 난이도 · 제한 시간 지정 | P1 | REQ-TEAM-15 | TC-TEAM-11-* | 12 |
| F-TEAM-12 | 미해결 이슈 · 미완료 태스크 집계 | P1 | REQ-TEAM-16 | TC-TEAM-12-* | 6 |
| F-TEAM-13 | 팀 생성 · 팀원 배정 | P0 | REQ-TEAM-17 | TC-TEAM-13-* | 8 |
| F-TEAM-14 | 역할 변경 · 제명 · 팀원 프로필 관리 | P0 | REQ-TEAM-18 · REQ-TEAM-19 | TC-TEAM-14-* | 12 |
| F-TEAM-15 | 실시간 팀 동기화 | P2 | REQ-TEAM-20 | TC-TEAM-15-* | 6 |
| F-TEAM-16 | 타임시트 달력 화면 | P1 | REQ-TEAM-21 | TC-TEAM-16-* | 8 |
| F-TEAM-17 | 타임시트 확정 · 재확정 이력 | P1 | REQ-TEAM-22 · REQ-TEAM-23 | TC-TEAM-17-* | 15 |
| F-TEAM-18 | 내 타임시트 확정본 확인 | P2 | REQ-TEAM-24 | TC-TEAM-18-* | 6 |

---

## 2. REQ 243 → 상세 케이스 파일 (누락 0)

| 요구사항 범위 | REQ수 | 상세 케이스 파일 | 대표 TC 접두 |
|--------------|:---:|-----------------|-------------|
| REQ-GLB-01~20 | 20 | [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) | TC-GLB-* |
| REQ-AUTH-01~19 | 19 | [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md) | TC-AUTH-* |
| REQ-ONB-01~07 | 7 | [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md) | TC-ONB-* |
| REQ-DASH-01~08 | 8 | [11_tc_dashboard.md](./11_tc_dashboard.md) | TC-DASH-* |
| REQ-LOG-01~26 | 26 | [12_tc_worklog.md](./12_tc_worklog.md) | TC-LOG-* |
| REQ-QUICK-01~12 | 12 | [13_tc_quick_record.md](./13_tc_quick_record.md) | TC-QUICK-* |
| REQ-WEEK-01~06 | 6 | [14_tc_weekly.md](./14_tc_weekly.md) | TC-WEEK-* |
| REQ-BOARD-01~26 | 26 | [15_tc_board_tasks.md](./15_tc_board_tasks.md) | TC-BOARD-* |
| REQ-TASK-01~14 | 14 | [15_tc_board_tasks.md](./15_tc_board_tasks.md) | TC-TASK-* |
| REQ-AI-01~13 | 13 | [16_tc_ai_summary.md](./16_tc_ai_summary.md) | TC-AI-* |
| REQ-EFF-01~16 | 16 | [17_tc_efficiency.md](./17_tc_efficiency.md) | TC-EFF-* |
| REQ-SET-01~15 | 15 | [18_tc_settings.md](./18_tc_settings.md) | TC-SET-* |
| REQ-MAIL-01~10 | 10 | [19_tc_mail.md](./19_tc_mail.md) | TC-MAIL-* |
| REQ-CMN-01~11 | 11 | [20_tc_common.md](./20_tc_common.md) | TC-CMN-* |
| REQ-NFR-01~07 | 7 | [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) | TC-NFR-* |
| REQ-TEC-01~08 | 8 | [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) | TC-TEC-* |
| REQ-TEAM-01~24 | 24 | [22_tc_team.md](./22_tc_team.md) | TC-TEAM-* |
| **합계** | **242** | **13파일** | — |

> **실측 검산**: 도메인 파일에서 REQ 참조를 전수 수집한 결과 접두별 유일 REQ 수가 AI 13 · AUTH 20 · BOARD 26 · CMN 11 · DASH 8 · **EFF 16** · GLB 20 · LOG 26 · MAIL 10 · NFR 7 · ONB 7 · QUICK 12 · SET 15 · **TASK 14** · TEAM 24 · TEC 8 · WEEK 6 = **243**로 채번 정본과 일치한다. **정본에 있으나 케이스에 없는 REQ 0건 · 케이스에 있으나 정본에 없는 REQ 0건**(오타 없음). **2026-07-26 갱신 ①**: TASK 8 → 14(REQ-TASK-09~14 신설, 결정0726). **2026-07-26 갱신 ②**: EFF 15 → 16(REQ-EFF-16 공수 소화율 신설, D-17). REQ-EFF-16은 새 기능 ID 없이 F-EFF-01 안에서 산출하므로 §1의 F-EFF-01 근거 REQ에 더했다.

---

## 3. AC 11 → 테스트 매핑 (누락 0)

상세 매핑은 [05_acceptance_criteria_map.md](./05_acceptance_criteria_map.md)가 정의처다.

| AC | 골든패스 | 대표 판정 케이스 |
|----|----------|-----------------|
| AC-01 | [E2E-01](./04_e2e_testing.md) | TC-AUTH-06-N1 · TC-AUTH-07-N1 · TC-ONB-01-N1 · TC-ONB-03-N1 · TC-ONB-04-N1·C1 · TC-LOG-02-N1 |
| AC-02 | [E2E-02](./04_e2e_testing.md) | TC-QUICK-01-N1·X1 · TC-QUICK-04-N2·N3·X1·C2 · TC-QUICK-06-N1 |
| AC-03 | [E2E-02](./04_e2e_testing.md) | TC-LOG-06-C1·C2·C3 · TC-QUICK-02-C1 · TC-GLB-04-C1 |
| AC-04 | — | TC-SET-01-Z1 · TC-LOG-10-Z1·Z3 · TC-GLB-03-Z1·Z2 |
| AC-05 | [E2E-03](./04_e2e_testing.md) | TC-BOARD-04-C1 · B1~B4 |
| AC-06 | [E2E-06](./04_e2e_testing.md) | TC-AI-06-N1·X1 · TC-AI-07-E1·C1·S1·S2 |
| AC-07 | [E2E-04](./04_e2e_testing.md) | TC-EFF-01-N1~N6·N9·N10·B4·B5·C1·X1·X5 · TC-EFF-04-B1~B4 · TC-EFF-05-B1·B2 |
| AC-08 | [E2E-07](./04_e2e_testing.md) | TC-MAIL-01-N1·S1 · TC-MAIL-04-N1·E1 · TC-MAIL-06-N1 |
| AC-09 | [E2E-05](./04_e2e_testing.md) · [E2E-08](./04_e2e_testing.md) | TC-TEAM-02-S1~S5 · TC-TEAM-05-S2 · TC-AUTH-04-S1~X1 · TC-GLB-02-S2·S3 · TC-GLB-07-S1~S5 |
| AC-10 | [E2E-08](./04_e2e_testing.md) | TC-TEC-05-S1·S2 · TC-GLB-09-S1 · TC-GLB-10-S1 |
| AC-11 | [E2E-08](./04_e2e_testing.md) | TC-TEC-01-N1 · TC-TEC-06-N1 |

**11/11 매핑 · 누락 0.** AC 원문·개수는 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)가 정본이며 여기서 재정의하지 않는다.

---

## 4. 에러 코드 72종 → TC 매핑 (누락 0)

전수 매핑 표는 [06_critical_test_cases.md](./06_critical_test_cases.md) CT-ERR 절이 정의처다.

| 네임스페이스 | 코드 수 | 정의처 파일 |
|--------------|:--:|-------------|
| common | 4 | 각 도메인 파일 분산 + [20](./20_tc_common.md) |
| auth | 7 | [10](./10_tc_auth_onboarding.md) |
| onb | 3 | [10](./10_tc_auth_onboarding.md) |
| log | 8 | [12](./12_tc_worklog.md) |
| quick | 2 | [13](./13_tc_quick_record.md) |
| board | **6** | [15](./15_tc_board_tasks.md) |
| task | **8** | [15](./15_tc_board_tasks.md) |
| ai | 5 | [16](./16_tc_ai_summary.md) |
| efficiency | 2 | [17](./17_tc_efficiency.md) |
| settings | 8 | [18](./18_tc_settings.md) |
| mail | 4 | [19](./19_tc_mail.md) |
| cron | 3 | [19](./19_tc_mail.md) · [21](./21_tc_global_nfr_tec.md) |
| team | **12** | [22](./22_tc_team.md) · [10](./10_tc_auth_onboarding.md) · [15](./15_tc_board_tasks.md) |
| **합계** | **72** | **13 네임스페이스** |

> **2026-07-26 갱신 ①**: board 4 → 6(board.create_forbidden · board.delete_forbidden 신설), task 3 → 8(task.issue_resolution_immutable · task.comment_forbidden · task.attachment_forbidden · task.attachment_too_large · task.attachment_type_not_allowed 신설) — 결정0726. **2026-07-26 갱신 ②**: team 11 → **12**(**team.assignment_requires_team** 422 신설 — 타인을 담당자로 지정하면서 팀을 지정하지 않은 태스크 생성 시도 · 판정 케이스는 [22](./22_tc_team.md) TC-TEAM-09-E3) — D-18. **422인 이유**는 권한이 없는 것이 아니라 입력이 불완전한 것이기 때문이며 같은 계열인 team.member_not_in_team(422)과 짝을 이룬다. 네임스페이스 수는 **13종 그대로**다(board·task·team 기존 네임스페이스 재사용).

> **출근 창 밖 입력은 에러가 아니다** — 소프트 제약이라 저장이 성공하고 화면이 구분 표시만 한다. 대응 코드가 **없는 것이 정상**이며 누락으로 보지 않는다.

---

## 5. 커버리지 통계 · 미매핑 표면화

| 대상 | 총수 | TC 매핑 | 누락 |
|------|:---:|:---:|:---:|
| 기능 F-* | **150** | 150 (§1 전수) | **0** |
| 요구사항 REQ-* | **242** | 242 (§2 전수) | **0** |
| 인수 기준 AC-* | **11** | 11 (§3) | **0** |
| 에러 코드 | **72** | 72 (§4 · [06](./06_critical_test_cases.md) CT-ERR) | **0** |
| 정의 TC(전역 유일) | **1360** | — | 중복 **0** |

### 실측 검증 방법과 결과

| 검증 항목 | 방법 | 결과 |
|-----------|------|------|
| 기능 150 전수 | 02_features의 기능ID·기능명·우선순위와 도메인 파일 H2 제목을 **문자 단위 대조** | **150/150 완전 일치** · 미매핑 0 · 명칭·우선순위 불일치 0 |
| 접두별 검산 | AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · **TASK 9** · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 | 전 접두 **일치**(합 150) |
| 우선순위 검산 | P0 62 · **P1 70** · P2 18 | **일치**(합 150) |
| REQ 243 전수 | 03_requirements의 REQ ID와 도메인 파일 참조를 양방향 대조 | **243/243 매핑** · 정본에만 있는 REQ 0 · 케이스에만 있는 REQ 0 |
| AC 11 전수 | AC-01~11 문자열을 케이스 파일과 [05](./05_acceptance_criteria_map.md)에서 대조 | **11/11 출현** · 미출현 0 |
| TC ID 유일성 | 13개 파일의 표 행 TC ID를 굵게 제거 후 전수 수집(로케일 C · 소문자 접미 포함 정규식)해 중복 검사 | **1360행 = 유일 1360** · 중복 **0** · 규약 밖 채번 **0** |
| 파일별·접두별 합계 정합 | 파일별 합 = 접두별 합 = 본 표 총수 = 실측 유일 수 | 네 값 모두 **1360** 일치 |
| 8열 표 골격 | TC 행의 파이프 구분 컬럼 수 검사 | 위반 0 |
| 인라인 백틱 | 폴더 전 파일 검사(펜스 블록 제외) | **0건** |
| 설계 시제 | 완료 시제 표현 검사 | **0건** |

### 미매핑 · 조정 필요 항목

**현재 미매핑 0건 · 중복 0 · 채번 규약 위반 0건이다.** 아래는 추적성 정합 담당(doc-trace)이 확인해야 할 지점으로 남긴다.

| 구분 | 내용 | 판단 |
|------|------|------|
| 인용 범위 | 교차 팀 게이트가 [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)에 **T-1~T-33 · 파생 8항(T-5b·T-13b·T-19b·T-19c·T-20b·T-20c·T-20d·T-20e)**으로 채번돼 있다(유일 41항) | 본 폴더는 T-1~T-33 · 파생 8항 포함 41항으로 인용한다 |
| 화면 추적성 | 기능ID → 화면코드 매핑은 [../07_screen/02_traceability.md](../07_screen/02_traceability.md) 소관이며 본 매트릭스는 기능ID → TC 축만 담는다 | doc-trace가 교차 정합 |
| **TEAM 접두 실측 차이** | **해소 완료(2026-07-26)**. 결정0726 웨이브가 남긴 **TC-TEAM-02-N1 중복**(읽기 확장 4종 허용 / tasks DELETE 허용 두 케이스가 같은 ID를 썼다)을 DELETE 허용 케이스의 **TC-TEAM-02-N4** 분리로 해소하고, 규약 밖 채번 **TC-TEAM-02-S10b를 TC-TEAM-02-S13**으로 재채번했다. TEAM 접두 **167**로 유일 ID 실측과 일치하며 N1~N4 · S1~S13 · X1이 결번 없이 연속한다 | **조정 불요** — 실측 **1360행 = 유일 1360**이고 파일별 합·접두별 합·본 표 총수가 모두 1360로 일치한다 |
| 재발 방지 | 이 결함은 **집계 정규식이 [A-Z][0-9]+ 로 소문자 접미를 버리면 S10b가 S10으로 접혀 드러나지 않는다**. 실측 시 **TC-[A-Z]+-[0-9]+-[A-Za-z0-9]+** 로 수집하고 uniq -d로 중복을 함께 검사한다 | 접두별 표의 실측 방법 주석에 명시 |

---

## 6. 크로스커팅 앵커 정의처

| 앵커 접두 | 대상 | 정의처 |
|-----------|------|--------|
| **TC-*** | 도메인 상세 케이스 | [10](./10_tc_auth_onboarding.md)~[22](./22_tc_team.md) |
| **DATA-*** | DB 대조 절차 | [02_backend_testing.md](./02_backend_testing.md) |
| **UI-*** | 화면 표시 품질 | [03_frontend_testing.md](./03_frontend_testing.md) |
| **E2E-*** | 골든패스·화면 흐름 | [04_e2e_testing.md](./04_e2e_testing.md) |
| **CT-*** | 횡단 불변식·에러 코드·설정 연쇄 | [06_critical_test_cases.md](./06_critical_test_cases.md) |
| **PROD-*** | 배포 환경 전용 | [08_production_deployment_checklist.md](./08_production_deployment_checklist.md) |
| **G-1~G-15** | 검증 게이트 | [../10_security/06_threat_model.md](../10_security/06_threat_model.md)(**인용만**) |
| **T-1~T-33 · 파생 8항 포함 41항 · 교차 계정 10항** | 격리 게이트 | [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)(**인용만**) |
| **R-1~R-17** | 잔여 위험 | [../10_security/06_threat_model.md](../10_security/06_threat_model.md)(**인용만**) |

---

## 관련 문서

- 기능 채번 정본 → [../02_features/README.md](../02_features/README.md)
- REQ · AC 채번 정본 → [../03_requirements/README.md](../03_requirements/README.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- REQ ↔ 기능 ↔ 화면 ↔ 테이블 추적성 → [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md)
- 기능ID → 화면코드 추적성 → [../07_screen/02_traceability.md](../07_screen/02_traceability.md)
- 검증 원칙·전략 → [01_test_strategy.md](./01_test_strategy.md)
- 인수 기준 매핑 → [05_acceptance_criteria_map.md](./05_acceptance_criteria_map.md)
