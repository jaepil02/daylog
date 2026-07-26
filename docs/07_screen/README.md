# 07_screen — 화면 명세

> **대상**: DayLog 22개 화면 명세 인벤토리 — 화면코드·라우트·역할별 접근·우선순위·도메인 파일 목차
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제 권한을 팀장·관리자로 축소, 태스크 댓글·첨부파일 화면 내 요소 신설(화면 내 요소 8종 → 10종, 기능 150개)
> **개정일**: 2026-07-26 — UI/UX 원칙 7항 반영: 네비를 좌측 고정 2depth 네비게이션 바로 개정, 네비 밖 라우트 전환 금지에 따라 TASK-DETAIL·TEAM-MEMBER 표면을 제자리 패널로 재규정(화면 총수 22본 불변), F-CMN-05 적용 화면 수 표기 정정(7본 → 9본)
> **원천**: 설계 문서군 작업 계약(.omc/handoffs/design_contract.md) 4절 화면 인벤토리 22본 · [../02_features](../02_features/README.md)(150기능) · [../../0724_meet.md](../../0724_meet.md)(미팅 요구 13항) · .omc/handoffs/rbac_task_creation_change.md(9절 화면 변경 — 태스크 생성 권한 축소 + 협업 표면 신설)

DayLog는 단일 Next.js 16.2 웹 앱이다. 화면 코드는 앱 접두사 없이 {도메인}-{의미} 형식으로 적고 **22본으로 고정**한다. 화면 코드 전용 접두사로 ADMIN을 쓰며 이는 기능 접두사가 아니다. 모달·다이얼로그·드로어·오버레이 섹션은 화면 코드 없는 화면 내 요소이고 정본은 [01_standards.md](./01_standards.md) §1-5다. 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.

## 화면 인벤토리 (22본)

| 화면코드 | 화면명 | 라우트 | 비인증 | 팀원 | 팀장 | 관리자 | 우선순위 |
|----------|--------|--------|--------|------|------|--------|:--------:|
| AUTH-LOGIN | 로그인 | /login | 허용 | 리다이렉트→대시보드 | 〃 | 〃 | P0 |
| AUTH-INVITE | 초대 수락·비밀번호 설정 | /invite | 허용(유효 초대) | 리다이렉트→대시보드 | 〃 | 〃 | P0 |
| AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password | 허용 | 허용 | 허용 | 허용 | P1 |
| AUTH-RESET | 비밀번호 재설정 | /reset-password | 허용(유효 링크) | 허용 | 허용 | 허용 | P1 |
| ONB-SETUP | 최초 로그인 초기 확인 | /onboarding | 차단→/login | 허용(미완료 시) | 〃 | 〃 | P0 |
| DASH-HOME | 대시보드 | /dashboard | 차단→/login | 허용 | 허용 | 허용 | P0 |
| LOG-DAY | 일간 타임테이블 | /timetable | 차단→/login | 허용 | 허용 | 허용 | P0 |
| WEEK-HEATMAP | 주간 타임테이블 | /timetable/week | 차단→/login | 허용 | 허용 | 허용 | P0 |
| QUICK-MODAL | 빠른 기록(전역 오버레이) | (전역 오버레이) | 차단 | 허용 | 허용 | 허용 | P0 |
| BOARD-KANBAN | 칸반보드 | /board | 차단→/login | 허용(읽기·상태 전이) | 허용 | 허용 | P0 |
| BOARD-TODO | 할 일 | /board/todo | 차단→/login | 허용(읽기·상태 전이) | 허용 | 허용 | P1 |
| BOARD-GANTT | 간트 차트 | /board/gantt | 차단→/login | 허용(읽기) | 허용(기간 편집) | 허용 | P1 |
| BOARD-WBS | WBS 트리 | /board/wbs | 차단→/login | 허용(읽기) | 허용(인라인 편집) | 허용 | P1 |
| TASK-DETAIL | 태스크 상세 | (보드 계열 화면 내 제자리 패널) | 차단→/login | 허용(본인·가시) | 허용(리딩 팀) | 허용(전사) | P0 |
| AI-SUMMARY | AI 업무 요약 | /summary | 차단→/login | 허용(본인) | 허용(본인) | 허용(본인) | P0 |
| EFF-STATS | 효율 지표 | /efficiency | 차단→/login | 허용(본인) | 허용(+팀원) | 허용(전사) | P0 |
| TEAM-MAIN | 팀 관리 | /team | 차단→/login | 차단→403 | 허용(조회·할당) | 허용(전사) | P0 |
| TEAM-MEMBER | 팀원 상세 | (TEAM-MAIN 내 제자리 패널) | 차단→/login | 차단→403 | 허용(리딩 팀) | 허용(전사) | P0 |
| TEAM-TIMESHEET | 타임시트(달력) | /timesheet | 차단→/login | 차단→403 | 차단→403 | 허용(생성·전체) | P1 |
| ADMIN-USERS | 직원 관리 | /admin/users | 차단→/login | 차단→403 | 차단→403 | 허용 | P1 |
| ADMIN-TEAMS | 팀 관리(전사) | /admin/teams | 차단→/login | 차단→403 | 차단→403 | 허용 | P0 |
| SET-MAIN | 설정 | /settings | 차단→/login | 허용 | 허용 | 허용(+회사 정책) | P0 |

- **BOARD-KANBAN·BOARD-TODO의 팀원 허용은 읽기·상태 전이로 한정된다** — 생성·삭제는 팀장·관리자 전용이다(결정0726). BOARD-GANTT·BOARD-WBS는 종전대로 팀원 읽기 전용이며 변경이 없다.
- **비인증 허용은 4본**이다 — AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET. 나머지 18본은 인증 전용이며 미인증 루트(/) 접근은 /login으로 보낸다. 자기 회원가입 경로는 두지 않는다.
- **차단→/login**은 미인증이라 인증 경계가 되돌리는 경우, **차단→403**은 인증은 됐으나 역할이 부족한 경우다. 판정 규약은 [01_standards.md](./01_standards.md) §1-2다.
- **관리자 단독 라우트는 3본**이다 — TEAM-TIMESHEET · ADMIN-USERS · ADMIN-TEAMS. 본인 타임시트 확정본 열람은 별도 화면이 아니라 SET-MAIN 내 내 타임시트 섹션이 담당한다.
- **라우트를 갖지 않는 화면은 3본**이다 — QUICK-MODAL(전역 오버레이) · TASK-DETAIL · TEAM-MEMBER(제자리 패널). 네비에 없는 화면으로 라우트 전환을 두지 않는 원칙에 따르며([01_standards.md](./01_standards.md) §4-2), 열림 상태는 소속 화면 라우트의 쿼리 파라미터로 동기화한다(/board?task={id} · /team?member={userId}). 화면 코드와 담은 기능ID는 유지되므로 **화면 총수는 22본 그대로**다.
- **팀장·관리자 화면은 팀원 기록의 메모 원문을 표시하지 않는다.** TEAM-MAIN·TEAM-MEMBER·TEAM-TIMESHEET은 메모를 반환하지 않는 집계 함수의 결과만 보여주며 화면에 메모 열을 두지 않는다(§1-4).
- AI 요약은 역할과 무관하게 **본인 기록 한정**이다 — 팀원 기록의 요약 생성 경로가 없다.
- 우선순위는 그 화면이 담는 기능의 최고 우선순위를 따른다. 화면이 P1이라도 안에 P0 기능이 있으면 P0으로 올린다.

## 도메인 파일

| 파일 | 담는 화면코드 |
|------|-------------|
| [01_standards.md](./01_standards.md) | 공통 표준·UI/UX 품질 기준(화면 없음) |
| [02_traceability.md](./02_traceability.md) | 기능ID → 화면코드 추적성(화면 없음) |
| [03_auth_onboarding.md](./03_auth_onboarding.md) | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP |
| [04_dashboard.md](./04_dashboard.md) | DASH-HOME |
| [05_worklog.md](./05_worklog.md) | LOG-DAY |
| [06_quick_record.md](./06_quick_record.md) | QUICK-MODAL |
| [07_weekly.md](./07_weekly.md) | WEEK-HEATMAP |
| [08_board_tasks.md](./08_board_tasks.md) | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS · TASK-DETAIL |
| [09_ai_summary.md](./09_ai_summary.md) | AI-SUMMARY |
| [10_efficiency.md](./10_efficiency.md) | EFF-STATS |
| [11_settings.md](./11_settings.md) | SET-MAIN |
| [12_team.md](./12_team.md) | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET |
| [13_admin.md](./13_admin.md) | ADMIN-USERS · ADMIN-TEAMS |

합계 5 + 1 + 1 + 1 + 1 + 5 + 1 + 1 + 1 + 3 + 2 = **22본**이다. 파일 번호는 01부터 13까지 연속이며 결번을 두지 않는다.

## 화면 코드 없는 화면 내 요소

기록 작성·수정 모달 · 휴가 등록 다이얼로그 · 근무시간 설정 다이얼로그 · 태스크 생성 모달 · 이슈 스레드 섹션 · **태스크 댓글 섹션 · 첨부파일 섹션** · 태스크 이력 섹션 · 좌측 2depth 네비게이션 바 · 모바일 드로어 **10종**이다(정본 [01_standards.md](./01_standards.md) §1-5).

SET-MAIN 내 메일 리포트·내 타임시트·열람 이력은 **화면 내 섹션이지 위 10종에 들지 않는다** — 위 목록은 여러 화면에 걸쳐 재사용되는 공통 요소이고, 이 셋은 SET-MAIN 한 화면의 구성 섹션이다. 두 축을 한 목록에 섞으면 개수가 갈린다.

정본은 [01_standards.md](./01_standards.md) §1-5이고 블록 템플릿은 §2-2다. QUICK-MODAL은 전역 오버레이지만 독립 기능군(F-QUICK-01~09)을 담아 화면 코드를 갖는 예외다. TASK-DETAIL·TEAM-MEMBER도 표면이 제자리 패널이지만 같은 사유로 화면 코드를 유지하며 위 10종에 들지 않는다.

## 미팅 요구 13항 반영 위치

| # | 요구 | 반영 위치 |
|---|------|-----------|
| 1 | 한 타임에 task 2개 이상 | [05_worklog.md](./05_worklog.md) LOG-DAY 기록 모달 · [06_quick_record.md](./06_quick_record.md) |
| 2 | 프로필 사진 | [11_settings.md](./11_settings.md) SET-MAIN 프로필 섹션 |
| 3 | 카테고리 관리자 전용 | [11_settings.md](./11_settings.md) — 비관리자에게 카테고리 관리 섹션 자체를 노출하지 않는다 |
| 4 | task 이력 | [08_board_tasks.md](./08_board_tasks.md) TASK-DETAIL 이력 섹션 |
| 5 | 메뉴 2depth | [01_standards.md](./01_standards.md) §4 네비게이션 구조 — 좌측 고정 네비 바 2depth(§4-1 무스크롤 · §4-2 네비 밖 전환 금지) |
| 6 | 대시보드 스크롤 제거 | [01_standards.md](./01_standards.md) §5-4 — 전 화면 무스크롤 일반 원칙으로 승격(폼 예외 폐지) · [04_dashboard.md](./04_dashboard.md) |
| 7 | 타임테이블 시간 선택 UI 개선 | [05_worklog.md](./05_worklog.md) LOG-DAY 그리드 직접 선택·범위 드래그 |
| 8 | 팝업 무스크롤·중첩 금지 | [01_standards.md](./01_standards.md) §3-1 모달 단일 레이어 규약 |
| 9 | 효율 A~D 등급 | [10_efficiency.md](./10_efficiency.md) EFF-STATS |
| 10 | 페이지네이션 | [01_standards.md](./01_standards.md) §3-2 + 적용 화면 9본·목록 12종 |
| 11 | 타임시트 달력 구현 | [12_team.md](./12_team.md) TEAM-TIMESHEET |
| 12 | 이슈 → task 생성 | [08_board_tasks.md](./08_board_tasks.md) TASK-DETAIL 이슈 스레드 |
| 13 | WBS 현업 수준 | [08_board_tasks.md](./08_board_tasks.md) BOARD-WBS |

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 요소 | 10종(8종 → 10종) — 태스크 댓글 섹션 · 첨부파일 섹션 신설(결정0726) |
| 기능 | 150개 — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | 12개 |
| 기능 접두사 | 14종 + 화면 코드 전용 접두사 ADMIN |
| 테이블 | 22개 + Supabase 관리 auth.users + Storage 버킷 2종(avatars · task-files) |
| enum | 10종 |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 뷰포트 | 4종 — 1920×1080 · 1440 이상 · 768 경계 · 390×844(최소 지원 375px) |
| 우선순위 | P0(핵심 경로) · P1(실사용 보완) · P2(선택·후속) |

reference 문서군이 쓰던 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사와 그에 딸린 화면은 이 프로젝트에서 애초에 채번하지 않는다 — 결번이 아니라 미사용이다.

## 관련 문서

- 화면 공통 표준·UI/UX 품질 기준 → [01_standards.md](./01_standards.md)
- 기능ID 추적성 → [02_traceability.md](./02_traceability.md)
- 기능 명세 정본 → [../02_features/README.md](../02_features/README.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 요구사항 정본 → [../03_requirements/README.md](../03_requirements/README.md)
- API 청사진 → [../06_api/README.md](../06_api/README.md)
- 데이터 모델 → [../05_database/README.md](../05_database/README.md)
