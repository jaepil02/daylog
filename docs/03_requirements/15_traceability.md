# 15. 추적성 매트릭스 (Traceability)

> **대상**: DayLog — 전 도메인 REQ ↔ 기능ID ↔ 화면 코드 ↔ 핵심 테이블 추적성
> **작성일**: 2026-07-25
> **개정일**: 2026-08-02(2차) — Phase 3-W2 등재: 기능 196 → **201**(F-CHK 3 · F-PMB-08 · F-NTF-13) · REQ 367 → **374**(REQ-CHK 4 · REQ-PRJ-24 · REQ-NTF-21·22) · 화면 25 → **26본**(PROJ-CHECKLIST) · 테이블 29 → **30개** · 에러 70 → **71종**
> **개정일**: 2026-08-02 — 산출물·마일스톤 도메인(D-31 Phase 2) 등재: 기능 177 → **194**(F-DOC 11 · F-MS 6) · REQ 343 → **365**(REQ-DOC 15 · REQ-MS 7 신설) · 화면 23 → **25본**(PROJ-DOCS · PROJ-MILESTONE) · 테이블 25 → **29개**
> **개정일**: 2026-08-02 — 프로젝트 도메인(D-30 Phase 1) 등재: 기능 161 → **177**(F-PRJ 10 · F-PMB 6) · REQ **343**(REQ-PRJ 22 신설 + 종전 표기 316의 실측 정정) · 화면 20 → **23본**(PROJ 3) · 테이블 23 → **25개**
> **개정일**: 2026-08-01 — 기능 재채번(152 → 161)·REQ 316개·화면 20본·테이블 23개로 **전면 재작성**. 폐지된 화면코드와 폐지된 기능을 걷어내고, 대응 기능이 사라진 REQ와 아직 REQ가 없는 신설 기능을 §5에 분리 등재
> **원천**: [../02_features/README.md](../02_features/README.md)(201기능 채번 정본) · 본 폴더 요구사항 전체(REQ 정본) · [../07_screen/02_traceability.md](../07_screen/02_traceability.md)(기능 → 화면 정본) · [../07_screen/README.md](../07_screen/README.md)(화면 26본) · [../05_database/README.md](../05_database/README.md)(테이블 30) · .omc/handoffs/asbuilt/feature_renumber_20260801.md

전 요구사항 영역(15 도메인 + GLB·NFR·TEC·AC)의 기능ID·화면 코드·핵심 테이블을 단일 매트릭스로 관리한다. §2에서 기능 201개를 전수 매핑하며 미매핑이 0임을 보장한다. 미매핑이 생기면 이 문서에서 먼저 식별하고 §5에 사유와 함께 남긴다.

**본 문서의 범위**: REQ ↔ 기능 매핑은 각 요구사항 파일의 기능 단위 절 구성에서 파생한다. 화면 코드는 [../07_screen/02_traceability.md](../07_screen/02_traceability.md)가 정본이며 §2·§4가 그 값을 인용한다. 세 축이 어긋나면 02_features(기능) → 07_screen(화면) → 본 문서 순으로 우선한다.

---

## 고정 기준

| 항목 | 값 |
|------|----|
| 기능 | **201개** — P0 119 · P1 74 · P2 8 (정본 [../02_features/README.md](../02_features/README.md)) |
| REQ | **374개** — 도메인 REQ 335 + REQ-GLB 24 + REQ-NFR 7 + REQ-TEC 8 (2026-08-02 각 파일 ID 열 직접 계수) |
| 문서 도메인 | 15개 — AUTH·ONB / DASH / LOG / QUICK / WEEK / BOARD·TASK / AI / EFF / SET / MAIL / CMN / TEAM / NTF / PRJ·PMB / **DOC·MS·CHK** |
| 기능 접두사 | 20종(화면 코드 전용 ADMIN·PROJ 별도) |
| 화면 | **26본** — 라우트 23 + 비라우트 3. 메일 리포트는 SET-MAIN 내 섹션 |
| 테이블 | **30개** + Supabase 관리 auth.users |
| 인수 기준 | AC-01~12 |
| 에러 코드 | 71종 · 14 네임스페이스 |

접두사별 REQ 수: AUTH 23 · ONB 10 · DASH 10 · LOG 39 · QUICK 11 · WEEK 13 · BOARD 30 · TASK 16 · AI 17 · EFF 18 · SET 15 · MAIL 11 · CMN 18 · TEAM 32 · NTF 22 · PRJ 24 · **DOC 15 · MS 7 · CHK 4** · GLB 24 · NFR 7 · TEC 8.
23+10+10+39+11+13+30+16+17+18+15+11+18+32+22+24+15+7+4 = **335**(도메인) · 335+24+7+8 = **374**(전체).

결번 ID는 없다 — 접두사별 01부터 연속 채번했고 폐기된 ID가 존재하지 않는다. **REQ ID는 재채번하지 않는다** — 2026-08-02에는 REQ-PRJ 24개 · REQ-DOC 15 · REQ-MS 7 · REQ-CHK 4개를 신설하고 REQ-LOG·REQ-NTF에 번호를 이어 붙였을 뿐 기존 ID는 그대로다. reference 문서군의 LAND·CHAT·POST·NOTI·REPORT 접두사는 애초에 채번하지 않았다(결번이 아니라 미사용). **PROJ는 2026-08-02부터 화면 코드 접두사로 쓴다**(기능·요구사항 접두사는 PRJ·PMB·DOC·MS·CHK와 REQ-PRJ·REQ-DOC·REQ-MS·REQ-CHK다).

---

## 1. 도메인별 추적성 개괄

**이 절은 도메인 단위 개괄이며 화면·테이블 열은 전수 열거가 아니다.** 각 도메인의 주 무대와 핵심 저장소를 한눈에 보여 주는 것이 목적이다. **기능 단위 전수 매핑의 정본은 §2**이며, 화면 코드의 정본은 [../07_screen/02_traceability.md](../07_screen/02_traceability.md)다. 구현 대상 화면을 판단할 때는 이 절이 아니라 §2를 본다.

이 절을 §2의 합집합으로 맞추지 않는 이유는 **같은 사실의 정본을 둘로 만들지 않기 위해서**다. 두 열거가 병존하면 한쪽만 갱신되어 조용히 갈라진다.

| 도메인 | 요구사항 범위 | 기능ID | 화면 코드 | 핵심 테이블 |
|--------|--------------|--------|-----------|-------------|
| 인증·계정 발급·온보딩 | REQ-AUTH-01~22 · REQ-ONB-01~10 | F-AUTH-01~10 · F-ONB-01~05 | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP | auth.users · profiles · teams · team_members · notification_settings · mail_settings |
| 대시보드 | REQ-DASH-01~10 | F-DASH-01~05 | DASH-HOME · LOG-DAY · TASK-DETAIL | work_logs · work_log_entries · categories · tasks · profiles · daily_work_schedules · notification_settings · leaves · holidays |
| 업무 기록 | REQ-LOG-01~38 | F-LOG-01~19 | LOG-DAY · QUICK-MODAL · DASH-HOME | work_logs · work_log_entries · categories · tasks · leaves · holidays · daily_work_schedules · profiles · app_settings |
| 빠른 기록 | REQ-QUICK-01~11 | F-QUICK-01~07 | QUICK-MODAL · LOG-DAY | work_logs · work_log_entries · categories |
| 주간 | REQ-WEEK-01~11 | F-WEEK-01~07 | LOG-DAY(히트맵 뷰) | work_logs · work_log_entries · categories · leaves · holidays · profiles |
| 보드·태스크 | REQ-BOARD-01~30 · REQ-TASK-01~16 | F-BOARD-01~28 · F-TASK-01~10 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL · LOG-DAY(연결 진입점) | tasks · **task_links** · work_log_entries · task_issues · task_comments · task_attachments · task_activities · teams · team_members · profiles + Storage task-files |
| AI 요약 | REQ-AI-01~16 | F-AI-01~09 | AI-SUMMARY | ai_summaries · ai_usage_logs · work_logs · work_log_entries · categories · tasks |
| 효율 지표 | REQ-EFF-01~18 | F-EFF-01~08 | EFF-STATS · TEAM-MEMBER · TASK-DETAIL | work_logs · work_log_entries · tasks · daily_work_schedules · profiles · notification_settings · leaves · holidays · app_settings · team_members · team_access_logs |
| 설정 | REQ-SET-01~15 | F-SET-01~08 | SET-MAIN · ONB-SETUP · LOG-DAY · TEAM-MAIN | profiles · notification_settings · mail_settings · categories · app_settings |
| 메일 | REQ-MAIL-01~10 | F-MAIL-01~06 | SET-MAIN(메일 리포트 섹션 — 별도 화면 코드 없음) | mail_logs · mail_settings · profiles · work_logs · work_log_entries · categories · tasks · ai_summaries · daily_work_schedules · notification_settings · leaves · holidays |
| 공통 | REQ-CMN-01~18 | F-CMN-01~09 | (전 인증 화면 공통 — 20본) | profiles · team_members · app_settings · (전 테이블) |
| 팀·권한 | REQ-TEAM-01~32 | F-TEAM-01~18 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET · ADMIN-USERS · TASK-DETAIL | teams · team_members · team_access_logs · tasks · task_issues · profiles · leaves · daily_work_schedules · holidays · work_logs·work_log_entries(집계 함수 내부 원천 — 직접 열람 대상 아님) |
| 알림 | REQ-NTF-01~20 | F-NTF-01~12 | NOTIF-LIST | notifications · tasks · task_issues · task_comments · task_attachments · team_members · leaves · profiles |
| **프로젝트** | REQ-PRJ-01~22 | F-PRJ-01~10 · F-PMB-01~06 | PROJ-LIST · PROJ-DETAIL · PROJ-MEMBERS · BOARD-KANBAN·GANTT·WBS · TASK-DETAIL · NOTIF-LIST · ADMIN-USERS | **projects** · **project_members** · tasks(project_id) · task_links · profiles · notifications |
| **산출물·마일스톤** | REQ-DOC-01~15 · REQ-MS-01~07 | F-DOC-01~11 · F-MS-01~06 | PROJ-DOCS · PROJ-MILESTONE · NOTIF-LIST | **documents** · **document_versions** · **document_access_logs** · **project_milestones** · tasks(milestone_id) · projects · project_members · profiles · notifications + Storage project-docs |
| 횡단 GLB | REQ-GLB-01~24 | (전 도메인 불변식) | (전 화면 공통) | (전 30테이블) |
| 횡단 NFR | REQ-NFR-01~07 | (성능·상태 3종·모바일·진행 표시·접근성·안정성·Realtime) | (전 화면 공통) | (전 30테이블 + 인덱스) |
| 횡단 TEC | REQ-TEC-01~08 | (마이그레이션·배포·env·크론 4종·시크릿·시드) | — | (전 30테이블 + Storage task-files · project-docs) |

**폐지된 저장소 축**: 구 매트릭스가 인용하던 timesheets 테이블과 Storage avatars 버킷은 존재하지 않는다 — 타임시트 확정 기능이 폐지됐고 아바타 버킷은 0640에서 삭제됐다.

---

## 2. 기능 201개 전수 매핑 (미매핑 0)

화면 코드 열은 [../07_screen/02_traceability.md](../07_screen/02_traceability.md)와 전 행 일치한다. REQ 열이 "—"인 행은 **아직 REQ가 채번되지 않은 신설 기능**이며 §5-2에 사유를 남긴다.

### AUTH (10) · ONB (5)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-AUTH-01 | REQ-AUTH-01 | AUTH-LOGIN |
| F-AUTH-02 | REQ-AUTH-02 | AUTH-LOGIN · (서버) |
| F-AUTH-03 | REQ-AUTH-03·04·05 | AUTH-LOGIN |
| F-AUTH-04 | REQ-AUTH-06·07·08 | AUTH-FORGOT · AUTH-LOGIN(진입점) |
| F-AUTH-05 | REQ-AUTH-09·10 | AUTH-RESET |
| F-AUTH-06 | REQ-AUTH-11·12 | AUTH-INVITE |
| F-AUTH-07 | REQ-AUTH-13·14·15 | AUTH-INVITE |
| F-AUTH-08 | REQ-AUTH-16·17 | AUTH-LOGIN · AUTH-INVITE · AUTH-RESET · (서버) |
| F-AUTH-09 | REQ-AUTH-18·19·20·21 | **(서버)** |
| F-AUTH-10 | REQ-AUTH-22 | **(전역)** |
| F-ONB-01 | REQ-ONB-01 | ONB-SETUP |
| F-ONB-02 | REQ-ONB-02·03 | ONB-SETUP |
| F-ONB-03 | REQ-ONB-04·05·06 | ONB-SETUP |
| F-ONB-04 | REQ-ONB-07·08 | ONB-SETUP · SET-MAIN(같은 문안 모듈) |
| F-ONB-05 | REQ-ONB-09·10 | ONB-SETUP · (서버) |

### DASH (5)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-DASH-01 | REQ-DASH-01·02 | DASH-HOME |
| F-DASH-02 | REQ-DASH-03·04 | DASH-HOME |
| F-DASH-03 | REQ-DASH-05·06 | DASH-HOME |
| F-DASH-04 | REQ-DASH-07·08 | DASH-HOME · LOG-DAY(딥링크 대상) |
| F-DASH-05 | REQ-DASH-09·10 | DASH-HOME · TASK-DETAIL |

### LOG (19)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-LOG-01 | REQ-LOG-01·02·03 | LOG-DAY |
| F-LOG-02 | REQ-LOG-04·05 | LOG-DAY |
| F-LOG-03 | REQ-LOG-06·07 | LOG-DAY |
| F-LOG-04 | REQ-LOG-08 | LOG-DAY |
| F-LOG-05 | REQ-LOG-09·10·11 | LOG-DAY |
| F-LOG-06 | REQ-LOG-12·13·14 | LOG-DAY |
| F-LOG-07 | REQ-LOG-15 | LOG-DAY |
| F-LOG-08 | REQ-LOG-16·17 | LOG-DAY |
| F-LOG-09 | REQ-LOG-18 | LOG-DAY |
| F-LOG-10 | REQ-LOG-19·20·21 | LOG-DAY |
| F-LOG-11 | REQ-LOG-22 | LOG-DAY · QUICK-MODAL(생성 경로) |
| F-LOG-12 | REQ-LOG-23 | LOG-DAY |
| F-LOG-13 | REQ-LOG-24·25 | LOG-DAY |
| F-LOG-14 | REQ-LOG-26 | LOG-DAY |
| F-LOG-15 | REQ-LOG-27 | LOG-DAY · DASH-HOME(진입점) |
| F-LOG-16 | REQ-LOG-28·29·30 | LOG-DAY |
| F-LOG-17 | REQ-LOG-31·32 | LOG-DAY |
| F-LOG-18 | REQ-LOG-33·34·35 | LOG-DAY |
| F-LOG-19 | REQ-LOG-36·37·38 | LOG-DAY · QUICK-MODAL · (서버) |

### QUICK (7)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-QUICK-01 | REQ-QUICK-01·02 | QUICK-MODAL |
| F-QUICK-02 | REQ-QUICK-03·04 | QUICK-MODAL |
| F-QUICK-03 | REQ-QUICK-05·06 | QUICK-MODAL |
| F-QUICK-04 | REQ-QUICK-07 | QUICK-MODAL |
| F-QUICK-05 | REQ-QUICK-08 | QUICK-MODAL |
| F-QUICK-06 | REQ-QUICK-09 | QUICK-MODAL · LOG-DAY(상태 표시·해제) |
| F-QUICK-07 | REQ-QUICK-10·11 | QUICK-MODAL |

### WEEK (7)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-WEEK-01 | REQ-WEEK-01·02 | LOG-DAY |
| F-WEEK-02 | REQ-WEEK-03·04 | LOG-DAY |
| F-WEEK-03 | REQ-WEEK-05 | LOG-DAY |
| F-WEEK-04 | REQ-WEEK-06·07 | LOG-DAY |
| F-WEEK-05 | REQ-WEEK-08 | LOG-DAY |
| F-WEEK-06 | REQ-WEEK-09·10 | LOG-DAY |
| F-WEEK-07 | REQ-WEEK-11 | LOG-DAY |

### BOARD (28) · TASK (10)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-BOARD-01 | REQ-BOARD-01 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-02 | REQ-BOARD-02·03·04 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-03 | REQ-BOARD-05 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-04 | REQ-BOARD-06 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL · DASH-HOME · EFF-STATS |
| F-BOARD-05 | REQ-BOARD-07 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · (서버) |
| F-BOARD-06 | REQ-BOARD-08 | BOARD-KANBAN |
| F-BOARD-07 | REQ-BOARD-09·10·11·12 | BOARD-KANBAN |
| F-BOARD-08 | REQ-BOARD-13 | BOARD-KANBAN |
| F-BOARD-09 | REQ-BOARD-14 | BOARD-KANBAN |
| F-BOARD-10 | REQ-BOARD-15 | BOARD-KANBAN |
| F-BOARD-11 | REQ-BOARD-16 | BOARD-KANBAN · TASK-DETAIL |
| F-BOARD-12 | REQ-BOARD-17 | BOARD-KANBAN |
| F-BOARD-13 | — | BOARD-GANTT · (서버) |
| F-BOARD-14 | — | BOARD-GANTT |
| F-BOARD-15 | — | BOARD-GANTT |
| F-BOARD-16 | REQ-BOARD-19·20 | BOARD-GANTT |
| F-BOARD-17 | — | BOARD-GANTT |
| F-BOARD-18 | — | BOARD-GANTT · (서버) |
| F-BOARD-19 | — | BOARD-GANTT |
| F-BOARD-20 | — | BOARD-GANTT |
| F-BOARD-21 | REQ-BOARD-18 | BOARD-GANTT |
| F-BOARD-22 | REQ-BOARD-21·22 | BOARD-GANTT |
| F-BOARD-23 | REQ-BOARD-23 | BOARD-GANTT |
| F-BOARD-24 | REQ-BOARD-24·25 | BOARD-WBS |
| F-BOARD-25 | REQ-BOARD-26·27 | BOARD-WBS |
| F-BOARD-26 | REQ-BOARD-28·29 | BOARD-WBS |
| F-BOARD-27 | REQ-BOARD-30 | BOARD-WBS |
| F-BOARD-28 | — | TASK-DETAIL · BOARD-WBS · BOARD-GANTT · (서버) |
| F-TASK-01 | REQ-TASK-01·02·03 | TASK-DETAIL |
| F-TASK-02 | REQ-TASK-04(부분 — 상태) | TASK-DETAIL |
| F-TASK-03 | REQ-TASK-04(부분 — 제목·설명·우선순위) · REQ-TASK-05·06 | TASK-DETAIL |
| F-TASK-04 | — | TASK-DETAIL |
| F-TASK-05 | REQ-TASK-07·08 | TASK-DETAIL |
| F-TASK-06 | REQ-TASK-09·10 | TASK-DETAIL |
| F-TASK-07 | REQ-TASK-11 | TASK-DETAIL |
| F-TASK-08 | REQ-TASK-12 | TASK-DETAIL |
| F-TASK-09 | REQ-TASK-13·14 | TASK-DETAIL |
| F-TASK-10 | REQ-TASK-15·16 | TASK-DETAIL |

### AI (9)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-AI-01 | REQ-AI-01·02 | AI-SUMMARY |
| F-AI-02 | REQ-AI-03·04 | AI-SUMMARY · (서버) |
| F-AI-03 | REQ-AI-05 | AI-SUMMARY |
| F-AI-04 | REQ-AI-06·07 | AI-SUMMARY · (서버) |
| F-AI-05 | REQ-AI-08·09·10 | AI-SUMMARY · (서버) |
| F-AI-06 | REQ-AI-11·12 | AI-SUMMARY |
| F-AI-07 | REQ-AI-13 | AI-SUMMARY |
| F-AI-08 | REQ-AI-14 | AI-SUMMARY |
| F-AI-09 | REQ-AI-15·16 | AI-SUMMARY · (서버) |

### EFF (8)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-EFF-01 | REQ-EFF-01·02 | EFF-STATS |
| F-EFF-02 | REQ-EFF-03·04 | EFF-STATS · (서버) |
| F-EFF-03 | REQ-EFF-05·06·07 | EFF-STATS · TEAM-MEMBER(효율 탭) |
| F-EFF-04 | REQ-EFF-08·09·10 | EFF-STATS · TEAM-MEMBER(효율 탭) |
| F-EFF-05 | REQ-EFF-11 | EFF-STATS |
| F-EFF-06 | REQ-EFF-14 | EFF-STATS · TASK-DETAIL |
| F-EFF-07 | REQ-EFF-15·16 | EFF-STATS |
| F-EFF-08 | REQ-EFF-17·18 | EFF-STATS · (서버) |

REQ-EFF-12·13은 폐지된 기능(구 F-EFF-06 공수 정확도 드릴다운)을 서술하므로 어느 기능에도 매핑하지 않는다 — §5-1을 본다.

### SET (8)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-SET-01 | REQ-SET-01·02 | SET-MAIN |
| F-SET-02 | REQ-SET-03 · REQ-SET-04(부분 — 표시명) | SET-MAIN |
| F-SET-03 | REQ-SET-04(부분 — 10분 단위 격자·공유 검증) | SET-MAIN · LOG-DAY · ONB-SETUP · TEAM-MAIN |
| F-SET-04 | REQ-SET-05·06·07 | SET-MAIN |
| F-SET-05 | REQ-SET-08·09·10·11 | SET-MAIN |
| F-SET-06 | REQ-SET-13 | SET-MAIN · ONB-SETUP(같은 문안 모듈) |
| F-SET-07 | REQ-SET-14 | SET-MAIN |
| F-SET-08 | REQ-SET-15 | SET-MAIN |

REQ-SET-12는 요구사항 본문 자체가 "이 표면은 존재하지 않는다"로 재작성된 폐지 REQ이므로 매핑하지 않는다 — §5-1을 본다.

### MAIL (6)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-MAIL-01 | REQ-MAIL-01·02 | SET-MAIN |
| F-MAIL-02 | REQ-MAIL-03 | SET-MAIN |
| F-MAIL-03 | REQ-MAIL-04·05 | SET-MAIN · (서버) |
| F-MAIL-04 | REQ-MAIL-06 | SET-MAIN |
| F-MAIL-05 | REQ-MAIL-07 | SET-MAIN · (서버) |
| F-MAIL-06 | REQ-MAIL-08·09·10 | **(서버)** · **(크론)** |

### CMN (9)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-CMN-01 | REQ-CMN-01·02 | **(전역)** |
| F-CMN-02 | REQ-CMN-03 | **(전역)** |
| F-CMN-03 | REQ-CMN-04·05·06 | **(전역)** |
| F-CMN-04 | REQ-CMN-07·08 | **(전역)** |
| F-CMN-05 | REQ-CMN-09 | **(전역)** |
| F-CMN-06 | REQ-CMN-10·11 | **(전역)** |
| F-CMN-07 | REQ-CMN-12·13·14 | **(전역)** |
| F-CMN-08 | REQ-CMN-15·16 | **(전역)** |
| F-CMN-09 | REQ-CMN-17·18 | **(전역)** · (서버) |

### TEAM (18)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-TEAM-01 | REQ-TEAM-01·02 | TEAM-MAIN |
| F-TEAM-02 | REQ-TEAM-03 | TEAM-MAIN |
| F-TEAM-03 | REQ-TEAM-04 | TEAM-MAIN |
| F-TEAM-04 | REQ-TEAM-05·06 | TEAM-MAIN |
| F-TEAM-05 | REQ-TEAM-07·08 | TEAM-MAIN |
| F-TEAM-06 | REQ-TEAM-09 | TEAM-MAIN |
| F-TEAM-07 | REQ-TEAM-10·11 | TEAM-MAIN · TASK-DETAIL(이슈 행 이동) |
| F-TEAM-08 | REQ-TEAM-12·13·14·15 | TEAM-MEMBER |
| F-TEAM-09 | REQ-TEAM-16 | ADMIN-USERS · (서버) |
| F-TEAM-10 | REQ-TEAM-17·18 | ADMIN-USERS |
| F-TEAM-11 | REQ-TEAM-19·20 | ADMIN-USERS |
| F-TEAM-12 | REQ-TEAM-21·22 | ADMIN-USERS |
| F-TEAM-13 | REQ-TEAM-23·24 | ADMIN-USERS |
| F-TEAM-14 | REQ-TEAM-25·26 | ADMIN-USERS |
| F-TEAM-15 | REQ-TEAM-27 | TEAM-TIMESHEET |
| F-TEAM-16 | REQ-TEAM-28·29 | TEAM-TIMESHEET |
| F-TEAM-17 | REQ-TEAM-30·31 | TEAM-TIMESHEET |
| F-TEAM-18 | REQ-TEAM-32 | TEAM-TIMESHEET |

### NTF (12)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-NTF-01 | REQ-NTF-01·02 | NOTIF-LIST |
| F-NTF-02 | REQ-NTF-03 | NOTIF-LIST |
| F-NTF-03 | REQ-NTF-04·05 | NOTIF-LIST |
| F-NTF-04 | REQ-NTF-06(부분 — 행 열기·읽음) · REQ-NTF-07·08 | NOTIF-LIST |
| F-NTF-05 | REQ-NTF-06(부분 — 열기 이후 표면·바로가기) | NOTIF-LIST |
| F-NTF-06 | REQ-NTF-09·10 | NOTIF-LIST |
| F-NTF-07 | REQ-NTF-11 | NOTIF-LIST |
| F-NTF-08 | REQ-NTF-12·13 | NOTIF-LIST |
| F-NTF-09 | REQ-NTF-14·15 | NOTIF-LIST · (전역) |
| F-NTF-10 | REQ-NTF-16 | NOTIF-LIST · (전역) |
| F-NTF-11 | REQ-NTF-17·18·19 | NOTIF-LIST · (서버) |
| F-NTF-12 | REQ-NTF-20 | NOTIF-LIST |

---

### PRJ (10) · PMB (6)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-PRJ-01 | REQ-PRJ-01·02 | PROJ-LIST |
| F-PRJ-02 | REQ-PRJ-03·04 | PROJ-LIST |
| F-PRJ-03 | REQ-PRJ-05·06 | PROJ-DETAIL |
| F-PRJ-04 | REQ-PRJ-07 | PROJ-DETAIL |
| F-PRJ-05 | REQ-PRJ-08 | PROJ-DETAIL |
| F-PRJ-06 | REQ-PRJ-09 | PROJ-DETAIL |
| F-PRJ-07 | REQ-PRJ-10·11 | PROJ-LIST · PROJ-DETAIL · (서버) |
| F-PRJ-08 | REQ-PRJ-12·13 | TASK-DETAIL · BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-PRJ-09 | REQ-PRJ-14 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-PRJ-10 | REQ-PRJ-15·16 | BOARD-GANTT · (서버) |
| F-PMB-01 | REQ-PRJ-17 | PROJ-MEMBERS |
| F-PMB-02 | REQ-PRJ-18 | PROJ-MEMBERS |
| F-PMB-03 | REQ-PRJ-19 | PROJ-MEMBERS |
| F-PMB-04 | REQ-PRJ-20 | PROJ-MEMBERS |
| F-PMB-05 | REQ-PRJ-21 | NOTIF-LIST · (서버) |
| F-PMB-06 | REQ-PRJ-22 | ADMIN-USERS · (서버) |
| F-PMB-07 | REQ-PRJ-23 | PROJ-MEMBERS · PROJ-DETAIL · (서버) |
| F-PMB-08 | REQ-PRJ-24 | PROJ-MEMBERS |
| F-LOG-20 | REQ-LOG-39 | LOG-DAY · QUICK-MODAL · (서버) |

PRJ·PMB 18기능은 전부 화면 표면을 가진다 — (서버) 병기는 있으나 (서버)·(전역) 단독 행은 없다. **DOC·MS·CHK도 2026-08-02 Phase 3-W1 이후 같다**(F-MS-06이 화면 표면을 얻었다).

---

### DOC (11) · MS (6) · CHK (3)

| 기능ID | REQ | 화면 코드 |
|--------|-----|-----------|
| F-DOC-01 | REQ-DOC-01·02 | PROJ-DOCS |
| F-DOC-02 | REQ-DOC-03·04 | PROJ-DOCS |
| F-DOC-03 | REQ-DOC-05 | PROJ-DOCS |
| F-DOC-04 | REQ-DOC-06·07 | PROJ-DOCS |
| F-DOC-05 | REQ-DOC-08 | PROJ-DOCS · (서버) |
| F-DOC-06 | REQ-DOC-09 | PROJ-DOCS · (서버) |
| F-DOC-07 | REQ-DOC-10·11 | PROJ-DOCS · (서버) |
| F-DOC-08 | REQ-DOC-12 | PROJ-DOCS · (서버) |
| F-DOC-09 | REQ-DOC-13 | PROJ-DOCS |
| F-DOC-10 | REQ-DOC-14 | PROJ-DOCS |
| F-DOC-11 | REQ-DOC-15 | NOTIF-LIST · (서버) |
| F-MS-01 | REQ-MS-01·02 | PROJ-MILESTONE |
| F-MS-02 | REQ-MS-03 | PROJ-MILESTONE |
| F-MS-03 | REQ-MS-04 | PROJ-MILESTONE |
| F-MS-04 | REQ-MS-05 | PROJ-MILESTONE |
| F-MS-05 | REQ-MS-06 | PROJ-MILESTONE |
| F-MS-06 | REQ-MS-07 | TASK-DETAIL · BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · (서버) |
| F-CHK-01 | REQ-CHK-01·02 | PROJ-CHECKLIST |
| F-CHK-02 | REQ-CHK-03 | PROJ-CHECKLIST |
| F-CHK-03 | REQ-CHK-04 | PROJ-CHECKLIST · (서버) |

**F-MS-06만 화면 표면이 없다.** tasks.milestone_id의 프로젝트 일치 가드와 잠금 11번째 컬럼은 구현되어 있으나 milestone_id를 지정하는 앱 경로가 없어 화면에 매핑할 대상이 없다 — 미매핑이 아니라 (서버) 단독 매핑이며 사유는 §5-4에 남긴다.

---

## 3. 인수 기준 ↔ REQ ↔ 기능

AC는 12항목이며 정본은 [14_acceptance_criteria.md](./14_acceptance_criteria.md)다. 아래 기능 열은 재채번 결과를 반영한 값이다.

| AC | 시나리오 | 근거 REQ | 관련 기능 |
|----|----------|----------|-----------|
| AC-01 | 계정 발급 → 초대 수락 → 초기 확인 → 첫 기록 | REQ-AUTH-11·13 · REQ-ONB-01·08·09 · REQ-TEAM-19 · REQ-LOG-19 | F-TEAM-11 · F-AUTH-06·07 · F-ONB-01·04·05 · F-LOG-10 |
| AC-02 | 슬롯 다중 기록·전량 교체·중복 방지 | REQ-GLB-05·06 · REQ-LOG-14·36·38 | F-LOG-06·08·10·19 |
| AC-03 | 건너뜀 생성·해제와 지표 반영 | REQ-QUICK-09 · REQ-LOG-22 · REQ-DASH-07 · REQ-GLB-11 | F-QUICK-06 · F-LOG-11 · F-DASH-04 · F-EFF-03 |
| AC-04 | 시간대 변경 후 절대 시각 불변 | REQ-GLB-04 · REQ-SET-03 · REQ-AI-01 | F-SET-02 · F-LOG-01 · F-AI-01 |
| AC-05 | 카드 순서 변경 시 갱신 행 1행 | REQ-BOARD-09·10·11 | F-BOARD-07 |
| AC-06 | AI 요약 캐시 재사용·상한 원자 강제 | REQ-AI-03·04·07·08·11 · REQ-GLB-15 | F-AI-02·04·05·06 |
| AC-07 | 효율 v6 산출·게이트·재정규화 | REQ-EFF-05·06·08·10·12 · REQ-GLB-07·10 | F-EFF-03·04 |
| AC-08 | 팀 열람 경계·메모 미열람·감사 원장 | REQ-GLB-02·08·19 · REQ-TEAM-14·15 · REQ-TASK-05 · REQ-EFF-03 | F-TEAM-08 · F-EFF-02·07·08 · F-BOARD-28 · F-TASK-03 |
| AC-09 | 알림 발화·스누즈·배지 일치 | REQ-NTF-09·14·16·17·18 | F-NTF-06·09·10·11 |
| AC-10 | 메일 발송·상한·원장 | REQ-MAIL-01·03·04·07 | F-MAIL-01·02·03·05 |
| AC-11 | 계정 비활성화·인수인계 원자성 | REQ-TEAM-09·23·25·26 | F-TEAM-06·13·14 |
| AC-12 | 시크릿 미노출·크론 인증·형상 재현 | REQ-TEC-03·04·05 · REQ-GLB-09 | F-AI-05 · F-MAIL-06 |

AC-07의 근거 REQ에 남아 있는 REQ-EFF-12는 폐지된 드릴다운을 서술한다 — 재정규화 판정의 근거로는 REQ-EFF-08~10을 쓴다(§5-1).

---

## 4. 화면 26본 ↔ 요구사항

| 화면 코드 | 주 요구사항 영역 | 보조 요구사항 |
|-----------|-----------------|--------------|
| AUTH-LOGIN | REQ-AUTH-01·02·03·04·05 | REQ-AUTH-06·16·17 |
| AUTH-INVITE | REQ-AUTH-11~15 | REQ-AUTH-16·17 |
| AUTH-FORGOT | REQ-AUTH-06·07·08 | — |
| AUTH-RESET | REQ-AUTH-09·10 | REQ-AUTH-16·17 |
| ONB-SETUP | REQ-ONB-01~10 | REQ-SET-04·13 |
| DASH-HOME | REQ-DASH-01~10 | REQ-LOG-27 · REQ-BOARD-06 |
| LOG-DAY | REQ-LOG-01~38 · REQ-WEEK-01~11 | REQ-QUICK-09 · REQ-SET-04 · REQ-BOARD-02 |
| QUICK-MODAL | REQ-QUICK-01~11 | REQ-LOG-22·36~38 |
| BOARD-KANBAN | REQ-BOARD-01~17 | REQ-TEAM-05·10 · REQ-CMN-12 |
| BOARD-GANTT | REQ-BOARD-01~07·18~23 | REQ-TEAM-14·15 |
| BOARD-WBS | REQ-BOARD-01~07·24~30 | REQ-TEAM-14·15 |
| TASK-DETAIL | REQ-TASK-01~16 | REQ-BOARD-06·16 · REQ-TEAM-10·14·15 · REQ-EFF-14 |
| AI-SUMMARY | REQ-AI-01~16 | REQ-CMN-10·11 |
| EFF-STATS | REQ-EFF-01~11·14~18 | REQ-GLB-07·10 · REQ-CMN-12 |
| TEAM-MAIN | REQ-TEAM-01~11 | REQ-SET-04 · REQ-EFF-05·07 |
| TEAM-MEMBER | REQ-TEAM-12·13·14·15 | REQ-EFF-05·06·08·09·10 |
| TEAM-TIMESHEET | REQ-TEAM-27~32 | REQ-CMN-12·15 |
| NOTIF-LIST | REQ-NTF-01~20 | REQ-CMN-10·17·18 |
| SET-MAIN | REQ-SET-01~15 · REQ-MAIL-01~07 | REQ-ONB-07·08 · REQ-TEAM-13 |
| ADMIN-USERS | REQ-TEAM-16~26 | REQ-AUTH-11 · REQ-CMN-12 · **REQ-PRJ-22** |
| **PROJ-LIST** | REQ-PRJ-01·02·03·04·10·11 | REQ-CMN-12 |
| **PROJ-DETAIL** | REQ-PRJ-05·06·07·08·09·10·11 | REQ-CMN-12 |
| **PROJ-MEMBERS** | REQ-PRJ-17·18·19·20 | REQ-PRJ-10·11 · REQ-CMN-12 |
| **PROJ-DOCS** | REQ-DOC-01~14 | REQ-PRJ-10·11 · REQ-CMN-12 |
| **PROJ-MILESTONE** | REQ-MS-01~06 | REQ-PRJ-10·11 · REQ-CMN-12 |

메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다. 일일 리포트 본문 구성(REQ-MAIL-08~10)·미기록 리마인더·공휴일 동기화는 화면 없는 크론 경로다. **REQ-DOC-15(산출물 알림)와 REQ-MS-07(태스크 연결 축)은 위 두 화면의 주·보조 어디에도 없다** — 전자의 표면은 NOTIF-LIST이고 후자는 화면 표면이 없다.

---

## 5. 재판정이 필요한 축

재채번 과정에서 REQ와 기능이 1:1로 이어지지 않는 지점이 세 갈래로 남았고, Phase 2에서 화면 축이 이어지지 않는 지점 한 갈래가 더해져 **네 갈래**다. 어느 쪽도 임의로 지우지 않고 그대로 등재해 후속 웨이브가 판단하게 한다.

### 5-1. 대응 기능이 사라진 REQ 3건

| REQ | 현재 본문이 요구하는 것 | 판정 | 조치 |
|-----|------------------------|------|------|
| REQ-EFF-12 | 공수 정확도 드릴다운의 모집단·행 산식(제한 시간 ÷ 배분 실투입 · 상한 1+0.1×난이도) | **본문이 stale하다.** 효율 v6에서 공수 정확도 축이 폐지됐고 tasks.estimated_minutes·배분 투입 분이 모두 삭제돼 이 산식을 만족할 구현이 없다 | 매핑을 끊었다. REQ 본문을 폐지형으로 재작성하거나 REQ 자체를 정리해야 한다 — 판단은 요구사항 정본 소유자 |
| REQ-EFF-13 | 같은 드릴다운의 표시·강조·보드 이동 | 〃 | 〃 |
| REQ-SET-12 | 카테고리 생산성 가중치 편집 | **이미 폐지형으로 재작성됐다**("이 표면은 존재하지 않는다") | 매핑 없음이 정상이다. 추가 조치 불필요 |

세 건을 뺀 도메인 REQ **323건**이 기능에 매핑된다(326 − 3). 종전 표기 274(277 − 3)는 Phase 1·2 신설분을 더하기 전 값이었다.

### 5-2. 아직 REQ가 없는 신설 기능 9건

2026-08-01 재채번에서 신설한 11건 중 9건은 대응 REQ가 채번돼 있지 않다. 요구사항 정본에 절이 없으므로 §2의 REQ 열을 "—"로 둔다.

| 기능ID | 기능명 | 근거 |
|--------|--------|------|
| F-BOARD-13 | 간트 편집 권한 게이트 | 0650·0680 |
| F-BOARD-14 | 간트 시간축 제어(줌 4단계) | dhtmlx 전환 |
| F-BOARD-15 | 간트 그리드 5열·인라인 편집 | dhtmlx 전환 |
| F-BOARD-17 | 간트 의존 링크 생성·타입 변경·삭제 | 0680 task_links |
| F-BOARD-18 | 간트 링크 가드·강제 재적용 롤백 | 0680 |
| F-BOARD-19 | 간트 실행 취소·다시 실행 | dhtmlx 전환 |
| F-BOARD-20 | 간트 담당자별 그룹핑·리소스 부하 뷰 | dhtmlx 전환 |
| F-BOARD-28 | 태스크 메타 잠금 9컬럼 화면 선반영 | 0650 |
| F-TASK-04 | 이슈 승격 체인 시각화 | 0660 task_promotion_chain |

나머지 신설 2건은 기존 REQ가 이미 그 요건을 담고 있어 매핑이 성립한다 — **F-SET-03**은 REQ-SET-04(10분 단위 격자·공유 검증 함수)가, **F-NTF-05**는 REQ-NTF-06(알림 열기 이후 표면)이 근거다.

### 5-3. 본문이 구현과 어긋난 REQ 2건

매핑은 성립하지만 REQ 본문 서술이 현행 구현과 다르다. 기능 측 정본은 02_features다.

| REQ | 본문 서술 | 현행 구현 |
|-----|-----------|-----------|
| REQ-TASK-04 | 제목·상태·우선순위·설명을 **담당자 본인 또는** 관할 팀장·관리자가 편집한다 | 0650 이후 담당자에게 열린 것은 **상태 하나**다. 제목·설명·우선순위는 잠금 컬럼(0650 기준 9 · 0720·0770을 거쳐 현재 **11**)에 포함돼 리더·관리자 전용이다(F-TASK-02·F-TASK-03 분할의 근거) |
| REQ-NTF-06 | 행 본문 선택 시 읽음 처리를 기다리지 않고 **먼저 딥링크로 이동**한다 | 행 선택은 읽음 처리 + **상세 팝업**이며 화면 전환은 팝업의 바로가기 버튼을 눌러야 일어난다(F-NTF-04·F-NTF-05 분할의 근거) |

### 5-4. 검증하지 못한 축 1건

| 기능ID | REQ | 구현된 축 | 검증하지 못한 축 |
|--------|-----|-----------|------------------|
| F-NTF-13 | REQ-NTF-21·22 | 크론 라우트·작업 모듈·스케줄 등재 · 대상 선정 질의 4종 · 미읽음 유니크 중복 억제 | **로컬 실발화** — 서버 전용 자격 증명이 배포 환경에만 있어 실제 기록·스케줄 트리거를 확인하지 못했다. 대상 선정 질의를 SQL로 재현해 대조하는 데까지만 확인했다 |

이는 **구현 부재가 아니라 검증 부재**다(docs/CLAUDE.md의 구분 규약). **F-MS-06의 종전 미매핑은 해소됐다** — 2026-08-02 Phase 3-W1이 태스크 생성·상세의 마일스톤 셀렉트를 붙여 화면 표면을 얻었고, 그에 따라 PROJ-MILESTONE의 진척 열도 실연결 데이터를 표시하며 project.milestone_mismatch도 앱 경로로 발화할 수 있다. 잔여 등재의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)다.

---

## 6. 교차 정합 축

본 문서는 REQ 채번 정본의 관점에서 작성됐다. 화면 코드 ↔ 기능은 [../07_screen/02_traceability.md](../07_screen/02_traceability.md)를 정본으로 삼아 §2·§4를 전 행 정합했다.

| 축 | 정본 문서 | 일치 기준 | 실측값(2026-08-02) |
|------|---------------|-----------|--------|
| 기능 채번 | [../02_features/README.md](../02_features/README.md) | §2의 기능ID가 정본 201개와 집합으로 일치한다 | 201행 · 미매핑 0 · 유령 0 |
| 화면 코드 ↔ 기능 | [../07_screen/02_traceability.md](../07_screen/02_traceability.md) | §2·§4의 화면 열이 201행 전체에서 07_screen과 일치한다 | 201행 · 불일치 0 |
| REQ 채번 | 본 폴더 01~13·17~20 | 정의된 REQ가 접두사별 01부터 연속이며 결번이 없다 | 374개 · 결번 0(2026-08-02 ID 열 전수 재계수) |
| AC ↔ REQ | [14_acceptance_criteria.md](./14_acceptance_criteria.md) | §3의 AC-01~12가 근거 REQ와 연결된다 | AC 12종 전부 등장 |
| 에러 코드 | [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) | 각 도메인 파일의 에러 코드 절이 전수 정본과 일치한다 | 71종 · 14 네임스페이스 |
| 테이블·컬럼 | [../05_database/README.md](../05_database/README.md) | §1의 핵심 테이블 열이 정본 테이블을 빠짐없이 인용한다 | 30/30 테이블 등장 · 누락 0 |

기능·REQ·화면·테이블·에러코드를 추가·변경하면 같은 변경 단위에서 본 문서와 [../07_screen/02_traceability.md](../07_screen/02_traceability.md) · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)를 함께 갱신한다 — 추적성 동시 갱신 규약의 정본은 [../CLAUDE.md](../CLAUDE.md)다. 자동화 테스트 문서군(구 11_testing)은 폐지됐으므로 테스트 앵커 축은 두지 않는다.

---

## 관련 문서

- [README.md](./README.md) — 요구사항 폴더 목차·고정 기준
- [../02_features/README.md](../02_features/README.md) — 기능 201개 채번 정본
- [14_acceptance_criteria.md](./14_acceptance_criteria.md) — AC-01~12 수용 조건
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능 → 화면 코드 정합
- [../05_database/README.md](../05_database/README.md) — 테이블 30 정본
