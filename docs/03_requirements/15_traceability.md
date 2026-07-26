# 15. 추적성 매트릭스 (Traceability)

> **대상**: DayLog — 전 도메인 REQ ↔ 기능ID ↔ 화면 코드 ↔ 핵심 테이블 추적성
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 기능 150개·REQ 242개로 전수 매핑을 확장하고 F-TASK-07~09 · REQ-TASK-09~14를 등재한다
> **개정일**: 2026-07-26 — REQ-EFF-16(공수 소화율)을 등재해 REQ를 242개로 올리고, 배분 분 표기를 동시 진행 시간 축으로 교체(D-17)
> **원천**: [../02_features/README.md](../02_features/README.md)(기능 150개 채번 정본) · 본 폴더 요구사항 전체 · 설계 문서군 작업 계약 4절 화면 인벤토리 22본 · 태스크 권한·협업 표면 작업 계약 3·4절(2026-07-26 — 테이블 22종)

전 요구사항 영역(12 도메인 + GLB·NFR·TEC·AC)의 기능ID·화면 코드·핵심 테이블을 단일 매트릭스로 관리한다. §2에서 기능 150개를 전수 매핑하며 미매핑이 0임을 보장한다. 미매핑이 생기면 이 문서에서 먼저 식별·해소한다.

**본 문서의 현재 범위**: REQ ↔ 기능 매핑은 요구사항 정본에서 확정한 값이라 완결 상태다. 화면 코드는 [07_screen/02_traceability.md](../07_screen/02_traceability.md)(화면 코드 ↔ 기능 정본)와 §2·§4에서 전수 정합한다. 테스트 앵커·AC·에러 코드·테이블 정본과의 교차 정합 축과 실측값은 §5에 정리한다.

---

## 고정 기준

| 항목 | 값 |
|------|----|
| 기능 | 150개 — P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 |
| 문서 도메인 | 12개 — AUTH·ONB / DASH / LOG / QUICK / WEEK / BOARD·TASK / AI / EFF / SET / MAIL / CMN / TEAM |
| 기능 접두사 | 14종(화면 코드 전용 ADMIN 별도) |
| 화면 | 22본 (+ 메일 리포트는 SET-MAIN 내 섹션) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| REQ | **243개** — 도메인 REQ 208 + REQ-GLB 20 + REQ-NFR 7 + REQ-TEC 8 |
| 인수 기준 | AC-01~11 |

결번 ID는 없다 — 신규 프로젝트라 폐기된 ID가 존재하지 않으며 접두사별 01부터 연속 채번했다. reference 문서군의 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사는 애초에 채번하지 않았다(결번이 아니라 미사용).

---

## 1. 도메인별 추적성 개괄

**이 절은 도메인 단위 개괄이며 화면·테이블 열은 전수 열거가 아니다.** 각 도메인의 주 무대와 핵심 저장소를 한눈에 보여 주는 것이 목적이고, 도메인 안의 개별 기능이 닿는 화면을 모두 담지는 않는다 — 예로 CMN은 전 화면 공통이라 22본을 낱낱이 적지 않는다. **기능 단위 전수 매핑의 정본은 §2**이며, 화면 코드의 정본은 [../07_screen/02_traceability.md](../07_screen/02_traceability.md)다. 구현 대상 화면을 판단할 때는 이 절이 아니라 §2를 본다.

이 절을 §2의 합집합으로 맞추지 않는 이유는 **같은 사실의 정본을 둘로 만들지 않기 위해서**다. 두 열거가 병존하면 한쪽만 갱신되어 조용히 갈라진다.

### 인증·계정 발급·온보딩 (AUTH·ONB)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-AUTH-01~19 · REQ-ONB-01~07 | F-AUTH-01~12 · F-ONB-01~04 | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP · ADMIN-USERS | auth.users · profiles(is_admin·onboarded_at·disclosure_ack_at) · teams · team_members · notification_settings · mail_settings · tasks(인수인계) |

### 대시보드 (DASH)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-DASH-01~08 | F-DASH-01~06 | DASH-HOME · LOG-DAY · TASK-DETAIL | work_logs · work_log_entries · categories · tasks · profiles · daily_work_schedules · notification_settings · leaves · holidays |

### 업무 기록 (LOG)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-LOG-01~26 (05~09 슬롯 다중 기록·동시 진행 시간 축 · 19~22 휴가 · 23~26 자율출근제) | F-LOG-01~17 | LOG-DAY · DASH-HOME · WEEK-HEATMAP | work_logs · work_log_entries · categories · tasks · leaves · holidays · daily_work_schedules · profiles · app_settings |

### 빠른 기록 (QUICK)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-QUICK-01~12 | F-QUICK-01~09 | QUICK-MODAL · LOG-DAY | work_logs · work_log_entries · notification_settings · categories · tasks · daily_work_schedules · profiles · leaves · holidays |

### 주간 (WEEK)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-WEEK-01~06 | F-WEEK-01~05 | WEEK-HEATMAP · LOG-DAY | work_logs · work_log_entries · categories · leaves · holidays · daily_work_schedules · profiles |

### 보드·태스크 (BOARD·TASK)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-BOARD-01~26 (03~04 생성·삭제 권한 · 11~12 허브 4탭 · 14~16 간트 · 17~21 WBS · 23~26 기록 연결·자동 착수) · REQ-TASK-01~14 (09 이슈 처리 내용 · 10~11 댓글 · 12~14 첨부) | F-BOARD-01~17 · F-TASK-01~09 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS · TASK-DETAIL · LOG-DAY(연결 진입점 — 생성 진입점은 팀장·관리자 세션 전용) | tasks · work_log_entries · task_issues · task_comments · task_attachments · task_activities · teams · team_members · profiles + Storage task-files |

### AI 요약 (AI)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-AI-01~13 | F-AI-01~11 | AI-SUMMARY · SET-MAIN(메일 리포트 참조) | ai_summaries · ai_usage_logs · work_logs · work_log_entries · categories · tasks |

### 효율 지표 (EFF)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-EFF-01~16 (01~03 6축·공수 정확도·재정규화 · 05~06 분모 단일 정본 · 14~15 타인 조회 · 16 공수 소화율) | F-EFF-01~11 | EFF-STATS · TEAM-MAIN · TEAM-MEMBER · DASH-HOME | work_logs · work_log_entries · categories · tasks · daily_work_schedules · profiles · notification_settings · leaves · holidays · app_settings · team_members · team_access_logs |

### 설정 (SET)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-SET-01~15 (08~11 전사 공용 카테고리 · 12~13 회사 정책 · 14~15 열람 고지·피열람 이력) | F-SET-01~11 | SET-MAIN · ONB-SETUP(동일 고지 문안) | profiles · notification_settings · mail_settings · categories · app_settings · team_access_logs · timesheets + Storage avatars |

### 메일 (MAIL)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-MAIL-01~10 (05 정기 크론 · 08 미기록 리마인더) | F-MAIL-01~09 | SET-MAIN(메일 리포트 섹션 — 별도 화면 코드 없음) | mail_logs · mail_settings · profiles · work_logs · work_log_entries · categories · tasks · ai_summaries · daily_work_schedules · notification_settings · leaves · holidays |

### 공통 (CMN)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-CMN-01~11 | F-CMN-01~11 | (전 화면 공통 — 22본) | profiles · team_members · app_settings · (전 테이블) |

### 팀·권한·타임시트 (TEAM)

| 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------------|--------|-----------|-------------|
| REQ-TEAM-01~24 (02~03 읽기 확장 4종·기록 미확장 · 07~09 집계 드릴다운·감사 · 21~24 타임시트) | F-TEAM-01~18 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET · ADMIN-TEAMS · ADMIN-USERS · SET-MAIN(내 타임시트·피열람 이력) · BOARD-KANBAN · TASK-DETAIL | teams · team_members · team_access_logs · timesheets · tasks · task_issues · profiles · leaves · daily_work_schedules · holidays · work_logs·work_log_entries(집계 함수 내부 원천 — 직접 열람 대상 아님) |

### 횡단 (GLB·NFR·TEC)

| 요구사항 범위 | 적용 대상 | 화면 코드 | 핵심 테이블 |
|--------------|-----------|-----------|-------------|
| REQ-GLB-01~20 | 전 도메인 불변식(enum·RLS·시간·슬롯 다중 기록·동시 진행 시간 축·팀 열람 경계·하이브리드 admin·LLM 금지 6항·집계·조회·에러·단위·판정 위치·형상) | (전 화면 공통) | (전 22테이블) |
| REQ-NFR-01~07 | 성능·상태 3종·모바일 375px·진행 표시·접근성·안정성·Realtime | (전 화면 공통) | (전 22테이블 + 인덱스) |
| REQ-TEC-01~08 | 마이그레이션·배포·env·크론 3종·빌드 키 미포함·README·Storage·시드 | — | (전 22테이블 + Storage avatars · task-files) |

---

## 2. 기능 150개 전수 매핑 (미매핑 0)

### AUTH (12) · ONB (4)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-AUTH-01 | REQ-AUTH-01·02 | AUTH-LOGIN |
| F-AUTH-02 | REQ-AUTH-03 | AUTH-LOGIN · AUTH-INVITE · AUTH-RESET |
| F-AUTH-03 | REQ-AUTH-04·05 | AUTH-LOGIN · (전역) |
| F-AUTH-04 | REQ-AUTH-06 | **(서버)** |
| F-AUTH-05 | REQ-AUTH-07·08 | AUTH-FORGOT · AUTH-RESET · AUTH-LOGIN(진입점) · SET-MAIN(경로 구분 안내) |
| F-AUTH-06 | REQ-AUTH-09·10 | ADMIN-USERS |
| F-AUTH-07 | REQ-AUTH-11·12 | AUTH-INVITE |
| F-AUTH-08 | REQ-AUTH-13 | ADMIN-USERS · AUTH-INVITE(만료 안내) |
| F-AUTH-09 | REQ-AUTH-14 | ADMIN-USERS · AUTH-LOGIN(차단 응답) |
| F-AUTH-10 | REQ-AUTH-15·16·20 | ADMIN-USERS |
| F-AUTH-11 | REQ-AUTH-17 | ADMIN-USERS |
| F-AUTH-12 | REQ-AUTH-18·19 | **(서버)** |
| F-ONB-01 | REQ-ONB-01·02 | ONB-SETUP |
| F-ONB-02 | REQ-ONB-03 | ONB-SETUP · AUTH-LOGIN · (전역) |
| F-ONB-03 | REQ-ONB-04·05 | ADMIN-USERS · AUTH-INVITE(표시) · (서버) |
| F-ONB-04 | REQ-ONB-06·07 | ONB-SETUP · SET-MAIN(상시 고지) |

### DASH (6)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-DASH-01 | REQ-DASH-01·02 | DASH-HOME |
| F-DASH-02 | REQ-DASH-03 | DASH-HOME |
| F-DASH-03 | REQ-DASH-04·05 | DASH-HOME |
| F-DASH-04 | REQ-DASH-06 | DASH-HOME |
| F-DASH-05 | REQ-DASH-07 | DASH-HOME |
| F-DASH-06 | REQ-DASH-08 | DASH-HOME · 01_standards §5-4 |

### LOG (17)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-LOG-01 | REQ-LOG-01·02 | LOG-DAY |
| F-LOG-02 | REQ-LOG-03·04 | LOG-DAY |
| F-LOG-03 | REQ-LOG-05·06 | LOG-DAY · QUICK-MODAL |
| F-LOG-04 | REQ-LOG-07·08 | LOG-DAY · QUICK-MODAL · (서버) |
| F-LOG-05 | REQ-LOG-09 | LOG-DAY · QUICK-MODAL · DASH-HOME(소비) · WEEK-HEATMAP(소비) · TASK-DETAIL(소비) · EFF-STATS(소비) |
| F-LOG-06 | REQ-LOG-10·11 | LOG-DAY · QUICK-MODAL · (서버) |
| F-LOG-07 | REQ-LOG-12 | LOG-DAY |
| F-LOG-08 | REQ-LOG-13 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-09 | REQ-LOG-14 | LOG-DAY |
| F-LOG-10 | REQ-LOG-15 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-11 | REQ-LOG-16 | LOG-DAY |
| F-LOG-12 | REQ-LOG-17 | LOG-DAY |
| F-LOG-13 | REQ-LOG-18 | LOG-DAY |
| F-LOG-14 | REQ-LOG-19·20 | LOG-DAY |
| F-LOG-15 | REQ-LOG-21·22 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-16 | REQ-LOG-23·24 | LOG-DAY · DASH-HOME(진입점) |
| F-LOG-17 | REQ-LOG-25·26 | LOG-DAY · WEEK-HEATMAP |

### QUICK (9)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-QUICK-01 | REQ-QUICK-01 | QUICK-MODAL |
| F-QUICK-02 | REQ-QUICK-02·03 | QUICK-MODAL |
| F-QUICK-03 | REQ-QUICK-04 | QUICK-MODAL |
| F-QUICK-04 | REQ-QUICK-05·06·07 | QUICK-MODAL |
| F-QUICK-05 | REQ-QUICK-08 | QUICK-MODAL · LOG-DAY(상태 표시) |
| F-QUICK-06 | REQ-QUICK-09 | QUICK-MODAL |
| F-QUICK-07 | REQ-QUICK-10 | QUICK-MODAL |
| F-QUICK-08 | REQ-QUICK-11 | QUICK-MODAL |
| F-QUICK-09 | REQ-QUICK-12 | QUICK-MODAL |

### WEEK (5)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-WEEK-01 | REQ-WEEK-01·02 | WEEK-HEATMAP |
| F-WEEK-02 | REQ-WEEK-03 | WEEK-HEATMAP |
| F-WEEK-03 | REQ-WEEK-04 | WEEK-HEATMAP |
| F-WEEK-04 | REQ-WEEK-05 | WEEK-HEATMAP |
| F-WEEK-05 | REQ-WEEK-06 | WEEK-HEATMAP |

### BOARD (17) · TASK (9)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-BOARD-01 | REQ-BOARD-01·02 | BOARD-KANBAN |
| F-BOARD-02 | REQ-BOARD-03·04 | BOARD-KANBAN · BOARD-TODO · TASK-DETAIL |
| F-BOARD-03 | REQ-BOARD-05·06 | BOARD-KANBAN |
| F-BOARD-04 | REQ-BOARD-07 | BOARD-KANBAN · (서버) |
| F-BOARD-05 | REQ-BOARD-08 | BOARD-KANBAN |
| F-BOARD-06 | REQ-BOARD-09 | BOARD-KANBAN · BOARD-TODO |
| F-BOARD-07 | REQ-BOARD-10 | BOARD-KANBAN |
| F-BOARD-08 | REQ-BOARD-11·12 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS |
| F-BOARD-09 | REQ-BOARD-13 | BOARD-TODO |
| F-BOARD-10 | REQ-BOARD-14·15 | BOARD-GANTT |
| F-BOARD-11 | REQ-BOARD-16 | BOARD-GANTT |
| F-BOARD-12 | REQ-BOARD-17·18 | BOARD-WBS |
| F-BOARD-13 | REQ-BOARD-19 | BOARD-WBS |
| F-BOARD-14 | REQ-BOARD-20·21 | BOARD-WBS |
| F-BOARD-15 | REQ-BOARD-22 | BOARD-KANBAN · BOARD-WBS · LOG-DAY(팀장·관리자 세션 전용 진입점) |
| F-BOARD-16 | REQ-BOARD-23·24 | LOG-DAY · QUICK-MODAL · TASK-DETAIL |
| F-BOARD-17 | REQ-BOARD-25·26 | LOG-DAY · QUICK-MODAL · TASK-DETAIL(이력) · (서버) |
| F-TASK-01 | REQ-TASK-01·02 | TASK-DETAIL |
| F-TASK-02 | REQ-TASK-03 | TASK-DETAIL |
| F-TASK-03 | REQ-TASK-04·05 | TASK-DETAIL · (서버) |
| F-TASK-04 | REQ-TASK-06 | TASK-DETAIL |
| F-TASK-05 | REQ-TASK-07 | TASK-DETAIL |
| F-TASK-06 | REQ-TASK-08 | TASK-DETAIL |
| F-TASK-07 | REQ-TASK-09 | TASK-DETAIL(이슈 스레드 — 해결 처리 시 처리 내용 입력) |
| F-TASK-08 | REQ-TASK-10·11 | TASK-DETAIL(댓글 섹션 · 이슈 스레드 내 논의) |
| F-TASK-09 | REQ-TASK-12·13·14 | TASK-DETAIL(첨부파일 섹션) |

### AI (11)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-AI-01 | REQ-AI-01·02 | AI-SUMMARY |
| F-AI-02 | REQ-AI-03 | **(서버)** |
| F-AI-03 | REQ-AI-04 | **(서버)** |
| F-AI-04 | REQ-AI-05 | AI-SUMMARY |
| F-AI-05 | REQ-AI-06 | AI-SUMMARY · (서버) |
| F-AI-06 | REQ-AI-07 | AI-SUMMARY |
| F-AI-07 | REQ-AI-08·09 | AI-SUMMARY(안내) · (서버) |
| F-AI-08 | REQ-AI-10 | **(서버)** |
| F-AI-09 | REQ-AI-11 | **(서버)** |
| F-AI-10 | REQ-AI-12 | AI-SUMMARY |
| F-AI-11 | REQ-AI-13 | AI-SUMMARY |

### EFF (11)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-EFF-01 | REQ-EFF-01·02·03·16 | EFF-STATS |
| F-EFF-02 | REQ-EFF-04 | **(서버)** |
| F-EFF-03 | REQ-EFF-05·06 | EFF-STATS · DASH-HOME(소비) · WEEK-HEATMAP(소비) · QUICK-MODAL(소비) · TEAM-MEMBER(소비) · (서버) |
| F-EFF-04 | REQ-EFF-07 | EFF-STATS · TEAM-MAIN(등급 표기) · TEAM-MEMBER(등급 표기) |
| F-EFF-05 | REQ-EFF-08 | EFF-STATS · TEAM-MEMBER |
| F-EFF-06 | REQ-EFF-09 | EFF-STATS · TEAM-MEMBER |
| F-EFF-07 | REQ-EFF-10 | EFF-STATS |
| F-EFF-08 | REQ-EFF-11 | EFF-STATS |
| F-EFF-09 | REQ-EFF-12 | EFF-STATS |
| F-EFF-10 | REQ-EFF-13 | EFF-STATS |
| F-EFF-11 | REQ-EFF-14·15 | EFF-STATS · TEAM-MAIN · TEAM-MEMBER |

### SET (11)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-SET-01 | REQ-SET-01 | SET-MAIN |
| F-SET-02 | REQ-SET-02·03 | SET-MAIN |
| F-SET-03 | REQ-SET-04 | SET-MAIN |
| F-SET-04 | REQ-SET-05·06 | SET-MAIN |
| F-SET-05 | REQ-SET-07 | SET-MAIN |
| F-SET-06 | REQ-SET-08·09 | SET-MAIN(관리자 전용 섹션) |
| F-SET-07 | REQ-SET-10 | SET-MAIN(관리자 전용 섹션) |
| F-SET-08 | REQ-SET-11 | SET-MAIN(관리자 전용 섹션) |
| F-SET-09 | REQ-SET-12·13 | SET-MAIN(관리자 전용 섹션) |
| F-SET-10 | REQ-SET-14 | SET-MAIN |
| F-SET-11 | REQ-SET-15 | SET-MAIN |

### MAIL (9)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-MAIL-01 | REQ-MAIL-01·02 | SET-MAIN · (서버) |
| F-MAIL-02 | REQ-MAIL-03 | SET-MAIN(안내) · (서버) |
| F-MAIL-03 | REQ-MAIL-04 | SET-MAIN(통지·이력) · (서버) |
| F-MAIL-04 | REQ-MAIL-05 | **(크론)** |
| F-MAIL-05 | REQ-MAIL-06 | SET-MAIN |
| F-MAIL-06 | REQ-MAIL-07 | SET-MAIN |
| F-MAIL-07 | REQ-MAIL-08 | **(크론)** |
| F-MAIL-08 | REQ-MAIL-09 | SET-MAIN |
| F-MAIL-09 | REQ-MAIL-10 | SET-MAIN(요청형 안내) · (크론) |

### CMN (11)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-CMN-01 | REQ-CMN-01 | **(전역)** |
| F-CMN-02 | REQ-CMN-02 | **(전역)** · 01_standards §3·§5-4 |
| F-CMN-03 | REQ-CMN-03 | **(전역)** · 01_standards §4 |
| F-CMN-04 | REQ-CMN-04 | **(전역)** · 01_standards §1-3·§4 |
| F-CMN-05 | REQ-CMN-05 | ADMIN-USERS · ADMIN-TEAMS · TEAM-MAIN · TEAM-TIMESHEET · SET-MAIN · BOARD-KANBAN · BOARD-TODO · TASK-DETAIL · EFF-STATS |
| F-CMN-06 | REQ-CMN-06 | **(전역)** · 01_standards §3-1 |
| F-CMN-07 | REQ-CMN-07 | **(전역)** |
| F-CMN-08 | REQ-CMN-08 | AI-SUMMARY · SET-MAIN · TEAM-TIMESHEET · ADMIN-USERS |
| F-CMN-09 | REQ-CMN-09 | **(전역)** |
| F-CMN-10 | REQ-CMN-10 | **(전역)** · 01_standards §5-5 |
| F-CMN-11 | REQ-CMN-11 | LOG-DAY · BOARD-KANBAN |

### TEAM (18)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-TEAM-01 | REQ-TEAM-01 | TEAM-MAIN · ADMIN-TEAMS |
| F-TEAM-02 | REQ-TEAM-02·03 | **(서버)** · TEAM-MAIN(소비) · TEAM-MEMBER(소비) |
| F-TEAM-03 | REQ-TEAM-04 | TEAM-MAIN |
| F-TEAM-04 | REQ-TEAM-05·06 | TEAM-MAIN |
| F-TEAM-05 | REQ-TEAM-07·08 | TEAM-MEMBER |
| F-TEAM-06 | REQ-TEAM-09 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET(소비) · (서버) |
| F-TEAM-07 | REQ-TEAM-10 | TEAM-MAIN(캘린더) · TEAM-MEMBER(내역) |
| F-TEAM-08 | REQ-TEAM-11 | TEAM-MEMBER |
| F-TEAM-09 | REQ-TEAM-12·13 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS · TEAM-MAIN |
| F-TEAM-10 | REQ-TEAM-14 | TASK-DETAIL · BOARD-WBS |
| F-TEAM-11 | REQ-TEAM-15 | TASK-DETAIL · BOARD-WBS · BOARD-KANBAN(생성 모달) |
| F-TEAM-12 | REQ-TEAM-16 | TEAM-MAIN · TEAM-MEMBER |
| F-TEAM-13 | REQ-TEAM-17 | ADMIN-TEAMS |
| F-TEAM-14 | REQ-TEAM-18·19 | ADMIN-TEAMS · ADMIN-USERS(전역 관리자 권한 축) |
| F-TEAM-15 | REQ-TEAM-20 | BOARD-KANBAN · TEAM-MAIN |
| F-TEAM-16 | REQ-TEAM-21 | TEAM-TIMESHEET |
| F-TEAM-17 | REQ-TEAM-22·23 | TEAM-TIMESHEET |
| F-TEAM-18 | REQ-TEAM-24 | SET-MAIN |

### 신규 협업 표면 REQ 6건 (REQ-TASK-09~14)

2026-07-26 신설분은 저장소가 새 테이블·새 버킷이라 테이블 열을 함께 둔다. 기능 단위 매핑의 정본은 위 §2 표이며 이 표는 신규 6건의 저장소 축만 덧붙인다.

| REQ | 기능ID | 화면 코드 | 핵심 테이블 |
|-----|--------|-----------|-------------|
| REQ-TASK-09 | F-TASK-07 | TASK-DETAIL(이슈 스레드) | task_issues(resolution) |
| REQ-TASK-10 | F-TASK-08 | TASK-DETAIL(댓글 섹션 · 이슈 스레드) | task_comments · tasks · task_issues |
| REQ-TASK-11 | F-TASK-08 | TASK-DETAIL(댓글 섹션) | task_comments |
| REQ-TASK-12 | F-TASK-09 | TASK-DETAIL(첨부파일 섹션 — 업로드 컨트롤) | task_attachments · tasks + Storage task-files |
| REQ-TASK-13 | F-TASK-09 | TASK-DETAIL(첨부파일 섹션 — 목록·다운로드) | task_attachments + Storage task-files |
| REQ-TASK-14 | F-TASK-09 | TASK-DETAIL(첨부파일 섹션 — 삭제 액션) | task_attachments + Storage task-files |

### 신규 효율 성분 REQ 1건 (REQ-EFF-16)

2026-07-26 D-17로 효율 산식이 6축이 되며 공수 소화율이 신설됐다. **새 기능 ID는 채번하지 않았다** — 산출은 기존 F-EFF-01(효율 점수 산출) 안에서 이뤄지므로 기능 수는 150 그대로다. 기능 단위 매핑의 정본은 위 §2 표이며 이 표는 신규 1건의 저장소 축을 덧붙인다.

| REQ | 기능ID | 화면 코드 | 핵심 테이블 |
|-----|--------|-----------|-------------|
| REQ-EFF-16 | F-EFF-01 | EFF-STATS · TEAM-MEMBER(성분 표시) | work_logs(점유 분 — 분모) · work_log_entries(기간 내 투입 분 — 분자) · tasks(기간 내 완료·제한 시간) |

---

## 3. 인수 기준 ↔ REQ ↔ 기능

| AC | 시나리오 | 근거 REQ | 관련 기능 |
|----|----------|----------|-----------|
| AC-01 | 계정 확보→초기 확인→기록 1건 | REQ-AUTH-09·10·11 · REQ-ONB-01·04·06·07 · REQ-LOG-03·06 | F-AUTH-06·07 · F-ONB-01·03·04 · F-LOG-02·03 |
| AC-02 | 30분 경계 알림·스누즈·누락 처리 | REQ-QUICK-01·05·06·07·08·09 | F-QUICK-01·04·05·06 |
| AC-03 | 동일 시점 중복 저장 방지 | REQ-GLB-04 · REQ-LOG-10·11 | F-LOG-06 |
| AC-04 | 시간대 변경 후 표시 시각 유지 | REQ-GLB-03 · REQ-LOG-15 · REQ-SET-01 | F-LOG-10 · F-SET-01 |
| AC-05 | 카드 순서 변경 갱신 행 최소 | REQ-BOARD-05·07 | F-BOARD-03·04 |
| AC-06 | AI 요약·재조회 미호출·1일 상한 | REQ-AI-04·07·08·09 · REQ-GLB-12·14 | F-AI-03·06·07 |
| AC-07 | 효율 지표 산출·표시 | REQ-EFF-01·02·03·04·07·08·09·16 | F-EFF-01·02·04·05·06 |
| AC-08 | 메일 발송·설계 근거 제출 | REQ-MAIL-01·02·05·06·07 | F-MAIL-01·04·05·06 |
| AC-09 | 타 계정·타 팀 데이터 조회·생성 불가 | REQ-GLB-02·07 · REQ-AUTH-06 · REQ-TEAM-02·03·08 | F-AUTH-04 · F-TEAM-02·05 |
| AC-10 | 빌드 산출물 키 미포함 | REQ-GLB-09·10 · REQ-TEC-05 | F-AI-02 |
| AC-11 | README 로컬 구동 | REQ-TEC-01·03·06 | — (기술 운영 요구사항) |

---

## 4. 화면 22본 ↔ 요구사항

| 화면 코드 | 주 요구사항 영역 | 보조 요구사항 |
|-----------|-----------------|--------------|
| AUTH-LOGIN | REQ-AUTH-01·02·03 | REQ-AUTH-05 |
| AUTH-INVITE | REQ-AUTH-11·12 | REQ-AUTH-03·05 |
| AUTH-FORGOT | REQ-AUTH-07 | REQ-AUTH-05 |
| AUTH-RESET | REQ-AUTH-08 | REQ-AUTH-03·05 |
| ONB-SETUP | REQ-ONB-01·02·03·06·07 | REQ-SET-14 |
| DASH-HOME | REQ-DASH-01~08 | REQ-EFF-05·06 · REQ-LOG-13·23 |
| LOG-DAY | REQ-LOG-01~26 | REQ-BOARD-22·23·25 · REQ-CMN-11 |
| WEEK-HEATMAP | REQ-WEEK-01~06 | REQ-LOG-13·21 · REQ-EFF-05 |
| QUICK-MODAL | REQ-QUICK-01~12 | REQ-LOG-05~09 · REQ-BOARD-25 |
| BOARD-KANBAN | REQ-BOARD-01~12·22·26 | REQ-TEAM-12·13·16·20 · REQ-CMN-11 |
| BOARD-TODO | REQ-BOARD-13 | REQ-BOARD-09·11·12 · REQ-CMN-05 |
| BOARD-GANTT | REQ-BOARD-14·15·16 | REQ-BOARD-11·12 |
| BOARD-WBS | REQ-BOARD-17~21 | REQ-BOARD-11·12 · REQ-TEAM-15 |
| TASK-DETAIL | REQ-TASK-01~14 | REQ-BOARD-03·04·24 · REQ-TEAM-14·15 |
| AI-SUMMARY | REQ-AI-01~13 | REQ-CMN-08 |
| EFF-STATS | REQ-EFF-01~16 | REQ-CMN-05 |
| TEAM-MAIN | REQ-TEAM-04·05·06·09·10·16 | REQ-EFF-07·08·14·15 |
| TEAM-MEMBER | REQ-TEAM-07·08·09·10·11 | REQ-EFF-14 |
| TEAM-TIMESHEET | REQ-TEAM-21·22·23 | REQ-CMN-08·10 |
| ADMIN-USERS | REQ-AUTH-13·14·15·16·17 · REQ-ONB-04·05 | REQ-TEAM-18·19 · REQ-CMN-04·05 |
| ADMIN-TEAMS | REQ-TEAM-17·18·19 | REQ-TEAM-01 · REQ-CMN-04 |
| SET-MAIN | REQ-SET-01~15 · REQ-MAIL-06·07·09 | REQ-TEAM-09·24 · REQ-AUTH-18 |

메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다. 미기록 리마인더(REQ-MAIL-08)와 공휴일 동기화는 화면 없는 크론 라우트다.

---

## 5. 교차 정합 축

본 문서는 REQ 채번 정본의 관점에서 작성됐다. 화면 코드 ↔ 기능은 [07_screen/02_traceability.md](../07_screen/02_traceability.md)를 정본으로 삼아 §2·§4를 전 행 정합했다. 아래는 본 문서와 맞물리는 교차 정합 축이며, 각 축은 상시 다음 기준으로 정본 문서와 일치한다.

| 축 | 정본 문서 | 일치 기준 | 실측값 |
|------|---------------|-----------|--------|
| 화면 코드 ↔ 기능 | [../07_screen/02_traceability.md](../07_screen/02_traceability.md) | §2·§4의 화면 열이 150행 전체에서 07_screen과 일치한다 | 150행 · 불일치 0 |
| 테스트 앵커 | [../11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md) | 기능 150개 전원이 TC 앵커에 매핑된다 | 기능 150 · 앵커 매핑 150 · 미매핑 0 |
| AC ↔ 테스트 케이스 | [../11_testing/05_acceptance_criteria_map.md](../11_testing/05_acceptance_criteria_map.md) | §3의 AC-01~11 11종이 테스트 케이스와 연결된다 | AC 11종 전부 등장 |
| 에러 코드 | [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) | 각 도메인 파일의 에러 코드 절이 전수 정본과 일치한다 | 72종 13도메인(auth 7·onb 3·log 8·quick 2·board 6·task 8·ai 5·efficiency 2·settings 8·mail 4·team 12·cron 3·common 4) |
| 테이블·컬럼 | [../05_database/README.md](../05_database/README.md) | §1의 핵심 테이블 열이 정본 테이블을 빠짐없이 인용한다 | 22/22 테이블 등장 · 누락 0 |

기능·REQ·화면·테이블·에러코드를 추가·변경하면 같은 변경 단위에서 본 문서(15_traceability.md) · [07_screen/02_traceability.md](../07_screen/02_traceability.md) · [11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md) · [09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)를 함께 갱신한다 — 추적성 동시 갱신 규약은 [../CLAUDE.md](../CLAUDE.md)에 정본으로 둔다.

---

## 관련 문서

- [README.md](./README.md) — 요구사항 폴더 목차·고정 기준
- [../02_features/README.md](../02_features/README.md) — 기능 150개 채번 정본
- [14_acceptance_criteria.md](./14_acceptance_criteria.md) — AC-01~11 수용 조건
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능 → 화면 코드 정합
- [../11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md) — 기능 → 테스트 앵커
