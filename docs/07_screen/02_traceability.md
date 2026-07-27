# 추적성 매트릭스 — 기능ID → 화면코드 (02_traceability)

> **대상**: DayLog 12개 도메인 150개 기능ID → 화면코드 매핑(미매핑 0)
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — F-TASK-07·08·09 신설(TASK-DETAIL 매핑) 반영, 기능 147 → 150
> **개정일**: 2026-07-26 — F-LOG-05 기능명을 "슬롯 시간 축 규약"으로 갱신(배분 분 폐기, 화면 매핑 변화 없음)(D-17)
> **개정일**: 2026-07-26 — F-CMN-02 기능명을 표준 레이아웃 · 콘텐츠 전면 사용으로 정합(UI/UX 원칙 7항)
> **원천**: [../02_features](../02_features/README.md) 전 15파일(150기능 채번 정본) · [README.md](./README.md)(화면 인벤토리 22본) · [01_standards.md](./01_standards.md)(접근권한·요소 규약) · 03~13 도메인 화면 명세 · .omc/handoffs/rbac_task_creation_change.md 4-1절

> **이 문서의 지위**: **뼈대**다. 매핑의 화면 측 근거는 각 도메인 파일의 담은 기능ID이고 기능 측 정본은 02_features다. 두 쪽과 이 표의 최종 정합 검증은 추적성 담당자가 수행한다 — 어긋나면 02_features(기능)와 03~13(화면)이 우선하며 이 표를 근거로 기능·화면을 바꾸지 않는다.
> **개정일**: 2026-07-27 — F-LOG-04의 기능명을 슬롯 항목 수 상한 → **슬롯 항목 가드**로 개정한다(효율 산식 v5 상한 폐지). 매핑 화면·기능ID 수는 그대로다

**보장 조건**: 150개 기능ID 전부가 ≥ 1개 화면코드 또는 (서버)·(전역)·(크론)에 매핑된다(미매핑 0건).

| 표기 | 뜻 |
|------|-----|
| 화면코드 | 그 화면에 사용자가 보거나 조작하는 표면이 있다 |
| (서버) | 전용 UI 없는 서버·DB 계층 처리·구현 규약. 화면은 결과만 소비한다 |
| (전역) | 특정 화면에 귀속되지 않고 전 인증 화면에 적용되는 공통 규약 |
| (크론) | 정기 작업이 수행하며 화면 표면이 없다. 설정 토글·이력 조회는 별도 기능ID가 담는다 |
| 병기 | 서버·크론이 강제·수행하지만 화면에 발현이 있는 기능. 화면코드와 함께 적는다 |
| (소비) | 그 화면이 결과·규약을 소비하지만 자체 표면은 아니다. 화면 표면 유무 판정에 넣지 않는다 |

**집계**: 화면 표면이 있는 기능 **132**개, 화면 표면이 없는 기능 **18**개((서버) 8 · (전역) 8 · (크론) 2). 합계 150.

**접두사별 건수**: AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 = 150.

---

## 01. 인증·계정 발급·온보딩 (AUTH · ONB)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-AUTH-01 | 로그인 · 로그아웃 | AUTH-LOGIN |
| F-AUTH-02 | 쿠키 기반 세션 관리 | AUTH-LOGIN · AUTH-INVITE · AUTH-RESET |
| F-AUTH-03 | 보호 라우트 접근 차단 · 공개 경로 한정 | AUTH-LOGIN · (전역) |
| F-AUTH-04 | RLS 소유자 격리 | **(서버)** |
| F-AUTH-05 | 비밀번호 재설정 | AUTH-FORGOT · AUTH-RESET · AUTH-LOGIN(진입점) · SET-MAIN(경로 구분 안내) |
| F-AUTH-06 | 관리자 계정 발급 | ADMIN-USERS |
| F-AUTH-07 | 초대 수락 · 비밀번호 설정 | AUTH-INVITE |
| F-AUTH-08 | 초대 상태 관리 · 재발송 · 취소 | ADMIN-USERS · AUTH-INVITE(만료 안내) |
| F-AUTH-09 | 계정 비활성화 · 재활성화 | ADMIN-USERS · AUTH-LOGIN(차단 응답) |
| F-AUTH-10 | 퇴사자 업무 일괄 인수인계 | ADMIN-USERS |
| F-AUTH-11 | 직원 관리 화면 | ADMIN-USERS |
| F-AUTH-12 | 하이브리드 admin 전역 판정 | **(서버)** |
| F-ONB-01 | 최초 로그인 초기 확인 | ONB-SETUP |
| F-ONB-02 | 온보딩 완료 판정 · 재진입 방지 | ONB-SETUP · AUTH-LOGIN · (전역) |
| F-ONB-03 | 발급 시 계정 원자 시드 | ADMIN-USERS · AUTH-INVITE(표시) · (서버) |
| F-ONB-04 | 열람 범위 고지 | ONB-SETUP · SET-MAIN(상시 고지) |

---

## 02. 대시보드 (DASH)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-DASH-01 | 당일 기록률 | DASH-HOME |
| F-DASH-02 | 카테고리 분포 | DASH-HOME |
| F-DASH-03 | 미기록 시간대 안내 | DASH-HOME |
| F-DASH-04 | 진행 중 태스크 위젯 | DASH-HOME |
| F-DASH-05 | 오늘 근무시간 카드 | DASH-HOME |
| F-DASH-06 | 카드 높이 제한 · 무스크롤 배치 | DASH-HOME · 01_standards §5-4 |

---

## 03. 업무기록 (LOG)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-LOG-01 | 30분 슬롯 타임테이블 | LOG-DAY |
| F-LOG-02 | 슬롯 기록 작성 · 편집 · 삭제 | LOG-DAY |
| F-LOG-03 | 슬롯 다중 업무 기록 | LOG-DAY · QUICK-MODAL |
| F-LOG-04 | 슬롯 항목 가드 | LOG-DAY · QUICK-MODAL · (서버) |
| F-LOG-05 | 슬롯 시간 축 규약 | LOG-DAY · QUICK-MODAL · DASH-HOME(소비) · WEEK-HEATMAP(소비) · TASK-DETAIL(소비) · EFF-STATS(소비) |
| F-LOG-06 | 동일 시점 중복 기록 방지 | LOG-DAY · QUICK-MODAL · (서버) |
| F-LOG-07 | 연속 구간 일괄 입력 | LOG-DAY |
| F-LOG-08 | 날짜 이동 · 단일 진입점 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-09 | 낙관적 UI 갱신 · 롤백 | LOG-DAY |
| F-LOG-10 | 시간대 불변 표시 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-11 | 직전 기록 복사 | LOG-DAY |
| F-LOG-12 | 타임테이블 표시 보조 | LOG-DAY |
| F-LOG-13 | 슬롯 시간 선택 UI 개선 | LOG-DAY |
| F-LOG-14 | 휴가 등록 · 취소 | LOG-DAY |
| F-LOG-15 | 휴가 · 공휴일 일자 표시 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-16 | 일별 출근 · 퇴근 시각 설정 | LOG-DAY · DASH-HOME(진입점) |
| F-LOG-17 | 일별 근무 window 기준 그리드 렌더링 | LOG-DAY · WEEK-HEATMAP |

---

## 04. 빠른기록 (QUICK)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-QUICK-01 | 30분 경계 감지 | QUICK-MODAL |
| F-QUICK-02 | 빠른 기록 모달 | QUICK-MODAL |
| F-QUICK-03 | 브라우저 알림 · 권한 거부 폴백 | QUICK-MODAL |
| F-QUICK-04 | 저장 · 스누즈 · 건너뛰기 | QUICK-MODAL |
| F-QUICK-05 | 건너뜀 셋째 상태 | QUICK-MODAL · LOG-DAY(상태 표시) |
| F-QUICK-06 | 누락 구간 순차 질의 | QUICK-MODAL |
| F-QUICK-07 | 제외 시간대 · 주말 · 휴가 · 공휴일 제외 | QUICK-MODAL |
| F-QUICK-08 | 3초 이내 기록 UX | QUICK-MODAL |
| F-QUICK-09 | 최근 메모 제안 · 직전 기록 이어가기 | QUICK-MODAL |

---

## 05. 주간 (WEEK)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-WEEK-01 | 주간 히트맵 | WEEK-HEATMAP |
| F-WEEK-02 | 주간 단일 조회 | WEEK-HEATMAP |
| F-WEEK-03 | 셀 · 요일 헤더 이동 | WEEK-HEATMAP |
| F-WEEK-04 | 휴가 · 공휴일 표기 | WEEK-HEATMAP |
| F-WEEK-05 | 열 폭 균등 · 셀 접근성 | WEEK-HEATMAP |

---

## 06. 보드·태스크 (BOARD · TASK)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-BOARD-01 | 4단계 칸반 보드 | BOARD-KANBAN |
| F-BOARD-02 | 태스크 생성 · 수정 · 삭제 | BOARD-KANBAN · BOARD-TODO · TASK-DETAIL |
| F-BOARD-03 | 드래그 상태 · 순서 변경 | BOARD-KANBAN |
| F-BOARD-04 | 순서 갱신 행 수 최소화 | BOARD-KANBAN · (서버) |
| F-BOARD-05 | 드래그 실패 복원 | BOARD-KANBAN |
| F-BOARD-06 | 카드 시간 정보 표시 | BOARD-KANBAN · BOARD-TODO |
| F-BOARD-07 | 마감 임박 강조 · 컬럼 카드 수 | BOARD-KANBAN |
| F-BOARD-08 | 업무 허브 4탭 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS |
| F-BOARD-09 | 할 일 뷰 | BOARD-TODO |
| F-BOARD-10 | 간트 차트 뷰 | BOARD-GANTT |
| F-BOARD-11 | 간트 기간 드래그 조정 | BOARD-GANTT |
| F-BOARD-12 | WBS 트리 뷰 | BOARD-WBS |
| F-BOARD-13 | WBS 롤업 요약 · 진척률 | BOARD-WBS |
| F-BOARD-14 | WBS 인라인 편집 · 하위 추가 · 승격/강등 | BOARD-WBS |
| F-BOARD-15 | 태스크 생성 모달 단일 레이어 | BOARD-KANBAN · BOARD-WBS · LOG-DAY |
| F-BOARD-16 | 태스크 ↔ 기록 항목 연결 | LOG-DAY · QUICK-MODAL · TASK-DETAIL |
| F-BOARD-17 | 기록 저장 시 자동 착수 전이 | LOG-DAY · QUICK-MODAL · TASK-DETAIL(이력) · (서버) |
| F-TASK-01 | 태스크 상세 화면 | TASK-DETAIL |
| F-TASK-02 | 태스크 투입 시간 조회 | TASK-DETAIL |
| F-TASK-03 | 태스크 이력 기록 · 조회 | TASK-DETAIL · (서버) |
| F-TASK-04 | 이슈 보고 | TASK-DETAIL |
| F-TASK-05 | 이슈 해결 처리 | TASK-DETAIL |
| F-TASK-06 | 이슈 태스크 승격 | TASK-DETAIL |
| F-TASK-07 | 이슈 처리 내용 작성 | TASK-DETAIL |
| F-TASK-08 | 태스크 댓글 — 진행 상황 공유·이슈 논의 | TASK-DETAIL |
| F-TASK-09 | 태스크 첨부파일 | TASK-DETAIL |

---

## 07. AI요약 (AI)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-AI-01 | 기간별 요약 생성 · 기간 이동 | AI-SUMMARY |
| F-AI-02 | 서버 경유 LLM 호출 | **(서버)** |
| F-AI-03 | 구조화 출력 강제 | **(서버)** |
| F-AI-04 | 근거 기록 원문 반환 | AI-SUMMARY |
| F-AI-05 | 근거 대조 검증 | AI-SUMMARY · (서버) |
| F-AI-06 | 요약 결과 캐싱 | AI-SUMMARY |
| F-AI-07 | 1일 호출 상한 서버 강제 | AI-SUMMARY(안내) · (서버) |
| F-AI-08 | 프롬프트 인젝션 방어 | **(서버)** |
| F-AI-09 | 프로바이더 교체 가능 구조 | **(서버)** |
| F-AI-10 | 요약 결과 편집 · 복사 | AI-SUMMARY |
| F-AI-11 | AI 생성 표기 · 생성 시각 | AI-SUMMARY |

---

## 08. 효율지표 (EFF)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-EFF-01 | 효율 점수 산출 | EFF-STATS |
| F-EFF-02 | DB 함수 기반 산출 | **(서버)** |
| F-EFF-03 | 분모 window 단일 정본 | EFF-STATS · DASH-HOME(소비) · WEEK-HEATMAP(소비) · QUICK-MODAL(소비) · TEAM-MEMBER(소비) · (서버) |
| F-EFF-04 | A~D 등급 판정 | EFF-STATS · TEAM-MAIN(등급 표기) · TEAM-MEMBER(등급 표기) |
| F-EFF-05 | 표본 부족 게이트 · 안내 | EFF-STATS · TEAM-MEMBER |
| F-EFF-06 | 구성요소 분해 표시 | EFF-STATS · TEAM-MEMBER |
| F-EFF-07 | 일자별 추이 차트 | EFF-STATS |
| F-EFF-08 | 기초 통계 | EFF-STATS |
| F-EFF-09 | 공수 정확도 태스크 드릴다운 | EFF-STATS |
| F-EFF-10 | 조회 기간 선택 · 이동 | EFF-STATS |
| F-EFF-11 | 팀원 · 전사 효율 조회 | EFF-STATS · TEAM-MAIN · TEAM-MEMBER |

---

## 09. 설정 (SET)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-SET-01 | 프로필 설정 | SET-MAIN |
| F-SET-02 | 프로필 사진 설정 | SET-MAIN |
| F-SET-03 | 비밀번호 변경 | SET-MAIN |
| F-SET-04 | 알림 설정 | SET-MAIN |
| F-SET-05 | 테스트 알림 발송 | SET-MAIN |
| F-SET-06 | 카테고리 관리 | SET-MAIN(관리자 전용 섹션) |
| F-SET-07 | 카테고리 보관 · 복원 | SET-MAIN(관리자 전용 섹션) |
| F-SET-08 | 카테고리 생산성 가중치 설정 | SET-MAIN(관리자 전용 섹션) |
| F-SET-09 | 회사 정책 설정 | SET-MAIN(관리자 전용 섹션) |
| F-SET-10 | 열람 범위 고지 상시 확인 | SET-MAIN |
| F-SET-11 | 피열람 이력 조회 | SET-MAIN |

---

## 10. 메일 (MAIL)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-MAIL-01 | 메일 리포트 발송 | SET-MAIN · (서버) |
| F-MAIL-02 | 발송량 상한 | SET-MAIN(안내) · (서버) |
| F-MAIL-03 | 발송 실패 처리 | SET-MAIN(통지·이력) · (서버) |
| F-MAIL-04 | 정기 발송 | **(크론)** |
| F-MAIL-05 | 사용자 요청 발송 | SET-MAIN |
| F-MAIL-06 | 메일 발송 이력 | SET-MAIN |
| F-MAIL-07 | 미기록 리마인더 메일 | **(크론)** |
| F-MAIL-08 | 메일 수신 · 정기 발송 설정 | SET-MAIN |
| F-MAIL-09 | 기록 0건 미발송 | SET-MAIN(요청형 안내) · (크론) |

---

## 11. 공통 (CMN)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-CMN-01 | 시간대 처리 공통 유틸 | **(전역)** |
| F-CMN-02 | 표준 레이아웃 · 콘텐츠 전면 사용 | **(전역)** · 01_standards §3·§5-4 |
| F-CMN-03 | 메뉴 2depth 네비게이션 · 모바일 드로어 | **(전역)** · 01_standards §4 |
| F-CMN-04 | 역할 기반 네비 노출 | **(전역)** · 01_standards §1-3·§4 |
| F-CMN-05 | 페이지네이션 공통 규약 | ADMIN-USERS · ADMIN-TEAMS · TEAM-MAIN · TEAM-TIMESHEET · SET-MAIN · BOARD-KANBAN · BOARD-TODO · TASK-DETAIL · EFF-STATS |
| F-CMN-06 | 모달 단일 레이어 · 무스크롤 | **(전역)** · 01_standards §3-1 |
| F-CMN-07 | 빈 상태 화면 | **(전역)** |
| F-CMN-08 | 진행 상태 표시 | AI-SUMMARY · SET-MAIN · TEAM-TIMESHEET · ADMIN-USERS |
| F-CMN-09 | 오류 통지 | **(전역)** |
| F-CMN-10 | 모바일 대응 | **(전역)** · 01_standards §5-5 |
| F-CMN-11 | 실행 취소 | LOG-DAY · BOARD-KANBAN |

---

## 12. 팀·권한·타임시트 (TEAM)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-TEAM-01 | 팀 · 멤버십 모델 | TEAM-MAIN · ADMIN-TEAMS |
| F-TEAM-02 | 하이브리드 RBAC · 읽기 확장 | **(서버)** · TEAM-MAIN(소비) · TEAM-MEMBER(소비) |
| F-TEAM-03 | 팀 관리 화면 | TEAM-MAIN |
| F-TEAM-04 | 팀원 현황 표 | TEAM-MAIN |
| F-TEAM-05 | 팀원 집계 드릴다운 | TEAM-MEMBER |
| F-TEAM-06 | 열람 감사 기록 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET(소비) · (서버) |
| F-TEAM-07 | 팀원 휴가 조회 · 팀 휴가 캘린더 | TEAM-MAIN(캘린더) · TEAM-MEMBER(내역) |
| F-TEAM-08 | 팀원 일별 근무 스케줄 열람 | TEAM-MEMBER |
| F-TEAM-09 | 업무 할당 · 담당자 필터 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS · TEAM-MAIN |
| F-TEAM-10 | 담당자 재지정 | TASK-DETAIL · BOARD-WBS |
| F-TEAM-11 | 난이도 · 제한 시간 지정 | TASK-DETAIL · BOARD-WBS · BOARD-KANBAN(생성 모달) |
| F-TEAM-12 | 미해결 이슈 · 미완료 태스크 집계 | TEAM-MAIN · TEAM-MEMBER |
| F-TEAM-13 | 팀 생성 · 팀원 배정 | ADMIN-TEAMS |
| F-TEAM-14 | 역할 변경 · 제명 · 팀원 프로필 관리 | ADMIN-TEAMS · ADMIN-USERS(전역 관리자 권한 축) |
| F-TEAM-15 | 실시간 팀 동기화 | BOARD-KANBAN · TEAM-MAIN |
| F-TEAM-16 | 타임시트 달력 화면 | TEAM-TIMESHEET |
| F-TEAM-17 | 타임시트 확정 · 재확정 이력 | TEAM-TIMESHEET |
| F-TEAM-18 | 내 타임시트 확정본 확인 | SET-MAIN |

---

## 화면 표면이 없는 기능 18건

| 기능ID | 기능명 | 구분 | 사유 |
|--------|--------|:----:|------|
| F-AUTH-04 | RLS 소유자 격리 | (서버) | DB 계층 정책 강제. 화면은 조회 결과로만 격리를 경험한다 |
| F-AUTH-12 | 하이브리드 admin 전역 판정 | (서버) | 판정 정본은 profiles.is_admin이며 화면은 판정 결과로 노출을 가른다 |
| F-TEAM-02 | 하이브리드 RBAC · 읽기 확장 | (서버) | 정책·헬퍼 설계. TEAM-MAIN·TEAM-MEMBER가 소비만 한다 |
| F-EFF-02 | DB 함수 기반 산출 | (서버) | 산식 구현 위치·security invoker 규약. 결과 표시는 F-EFF-01·06 |
| F-AI-02 | 서버 경유 LLM 호출 | (서버) | Route Handler 런타임·키 격리 규약 |
| F-AI-03 | 구조화 출력 강제 | (서버) | 스키마 강제 생성 규약 |
| F-AI-08 | 프롬프트 인젝션 방어 | (서버) | 서버측 입력 처리·경계 표식 |
| F-AI-09 | 프로바이더 교체 가능 구조 | (서버) | 배포 설정(환경변수) 분리 |
| F-MAIL-04 | 정기 발송 | (크론) | 크론이 수행한다. 수신 토글은 F-MAIL-08, 결과 확인은 F-MAIL-06 |
| F-MAIL-07 | 미기록 리마인더 메일 | (크론) | 크론이 수행한다. 수신 토글은 F-MAIL-08 |
| F-CMN-01 | 시간대 처리 공통 유틸 | (전역) | 전 화면이 쓰는 유틸. 특정 화면 표면이 아니다 |
| F-CMN-02 | 표준 레이아웃 · 콘텐츠 전면 사용 | (전역) | 전 인증 화면 공통 골격(01_standards §3·§5-4) |
| F-CMN-03 | 메뉴 2depth 네비게이션 · 모바일 드로어 | (전역) | 전 인증 화면 공통 네비(01_standards §4) |
| F-CMN-04 | 역할 기반 네비 노출 | (전역) | 전 인증 화면 공통 노출 판정 |
| F-CMN-06 | 모달 단일 레이어 · 무스크롤 | (전역) | 모달을 갖는 전 화면 공통 규약(01_standards §3-1) |
| F-CMN-07 | 빈 상태 화면 | (전역) | 전 화면 상태 처리 표의 빈 상태 행이 개별 구현을 담는다 |
| F-CMN-09 | 오류 통지 | (전역) | 전 화면 토스트·에러 경계 |
| F-CMN-10 | 모바일 대응 | (전역) | 전 화면 반응형 기준(01_standards §5-5) |

(전역) 8건은 화면 코드에 매핑되지 않지만 **01_standards가 규격 정본**이고 각 화면 명세의 레이아웃·스크롤·모바일 절과 상태 처리 표가 그 적용을 담는다 — 규격 없는 미매핑이 아니다.

---

## 화면별 담은 기능 수

| 화면코드 | 담은 기능 수 | 화면코드 | 담은 기능 수 |
|----------|:-----------:|----------|:-----------:|
| AUTH-LOGIN | 6 | AI-SUMMARY | 8 |
| AUTH-INVITE | 4 | EFF-STATS | 12 |
| AUTH-FORGOT | 1 | SET-MAIN | 23 |
| AUTH-RESET | 2 | TEAM-MAIN | 12 |
| ONB-SETUP | 3 | TEAM-MEMBER | 11 |
| DASH-HOME | 9 | TEAM-TIMESHEET | 5 |
| LOG-DAY | 22 | ADMIN-USERS | 9 |
| WEEK-HEATMAP | 11 | ADMIN-TEAMS | 4 |
| QUICK-MODAL | 16 | BOARD-KANBAN | 14 |
| BOARD-TODO | 6 | BOARD-GANTT | 4 |
| BOARD-WBS | 8 | TASK-DETAIL | 16 |

- 수치는 각 도메인 파일의 담은 기능ID 항목을 센 값이며 (소비)·(진입점)·(표기) 병기분을 포함한다. 한 기능이 여러 화면에 표면을 가지면 각 화면에서 함께 센다.
- TASK-DETAIL은 F-TASK-07·08·09 신설로 13 → 16이 됐다(08_board_tasks.md TASK-DETAIL 블록의 담은 기능ID 실측 재계산).
- 합계가 150을 넘는 것은 정상이다 — 이 표는 화면 기준 중복 집계이고 기능 기준 유일 집계는 위 도메인별 표다.

---

## 관련 문서

- 화면 인벤토리 22본 → [README.md](./README.md)
- 화면 공통 표준 → [01_standards.md](./01_standards.md)
- 기능 채번 정본 → [../02_features/README.md](../02_features/README.md)
- 요구사항 ↔ 기능 ↔ 화면 ↔ 테이블 추적성 → [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md)
- 기능ID → 테스트 앵커 → [../11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md)
