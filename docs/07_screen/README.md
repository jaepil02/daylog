# 07_screen — 화면 명세

> **대상**: DayLog 28개 화면 명세 인벤토리 — 화면코드·라우트·역할별 접근·우선순위·도메인 파일 목차
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 화면 2본 신설로 **26 → 28본**: **BUG-MAIN**(/bug-reports · 인증 전원 · 상세 명세 [17_bug_reports.md](./17_bug_reports.md) 신설) · **ADMIN-MANAGERS**(/admin/managers · **sys_admin 전용** · [13_admin.md](./13_admin.md)에 등재). 화면 내 요소 32 → **35종**(버그 제보·수정 폼 · 버그 리포트 상세 · 관리자 발급 — 오버레이 축 31 → **34**) · proxy 역할 게이트에 **SYS_ADMIN** 추가 · 고정 기준을 2026-08-06 실측으로 갱신
> **개정일**: 2026-08-02(3차) — 산출물 체크리스트 화면 1본(**PROJ-CHECKLIST**) 등재로 **25 → 26본** · 화면 내 요소 31 → **32종**(체크리스트 항목 다이얼로그 — 오버레이 축 30 → 31) · 프로젝트 하위 메뉴 4 → **5탭** · 고정 기준을 Phase 3-W2 실측으로 갱신
> **개정일**: 2026-08-02(2차) — 산출물·마일스톤 화면 2본(PROJ-DOCS · PROJ-MILESTONE) 등재로 **23 → 25본** · 상세 명세 본문 [16_documents.md](./16_documents.md) 신설 · 화면 내 요소 27 → **31종**(다이얼로그 4종 추가 — 오버레이 축 26 → 30) · 고정 기준을 Phase 2 실측으로 갱신
> **개정일**: 2026-08-02 — 프로젝트 화면 3본(PROJ-LIST · PROJ-DETAIL · PROJ-MEMBERS) 등재로 **20 → 23본** · 상세 명세 본문 [15_projects.md](./15_projects.md) 신설 · 화면 내 요소 24 → **27종**(다이얼로그 3종 추가) · 고정 기준을 Phase 1 실측으로 갱신
> **개정일**: 2026-08-01 — 화면 내 요소를 13종에서 **24종**으로 재산정 · BOARD-GANTT 접근권한을 UI 게이트 구현 상태로 정정
> **원천**: daylog/src 전수 실측(.omc/handoffs/asbuilt/screen_facts.md · master_numbering.md §2·§6 · daylog/src/app/(app)/projects · components/projects 정독 2026-08-02 · **app/(app)/bug-reports · components/bug-reports · app/(app)/admin/managers · components/admin/AdminManagersView·AdminManagerDialogs · proxy.ts · Sidebar.tsx 정독 2026-08-06**) · [../README.md](../README.md)(고정 기준) · [../02_features/README.md](../02_features/README.md)(211기능)

DayLog는 단일 Next.js 16.2 웹 앱이다. 화면 코드는 앱 접두사 없이 {도메인}-{의미} 형식으로 적고 **28본으로 고정**한다. 화면 코드 전용 접두사로 ADMIN·PROJ를 쓰며 둘 다 기능 접두사가 아니다(프로젝트 도메인의 기능 접두사는 PRJ·PMB, 산출물·마일스톤·체크리스트 도메인은 DOC·MS·CHK다). **BUG는 기능·화면 양쪽에서 쓰는 접두사다**(TEAM·BOARD와 같은 축 — 화면 전용인 ADMIN·PROJ와 구분한다). 모달·다이얼로그·드로어·오버레이 섹션은 화면 코드 없는 화면 내 요소이고 정본은 [01_standards.md](./01_standards.md) §1-5다. 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.

## 화면 인벤토리 (28본)

| 화면코드 | 화면명 | 라우트/표면 | 접근권한 | 우선순위 |
|----------|--------|--------|--------|:--------:|
| AUTH-LOGIN | 로그인 | /login | 비인증 허용 / 팀원·팀장·관리자 리다이렉트→대시보드 | P0 |
| AUTH-INVITE | 초대 수락·비밀번호 설정 | /invite | 비인증 허용(유효 초대) / 인증 통과(완료자는 화면이 스스로 /dashboard로 이탈) | P0 |
| AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password | 비인증·인증 상태 무관 항상 허용 | P1 |
| AUTH-RESET | 비밀번호 재설정 | /reset-password | 비인증 허용(유효 링크) / 인증·미온보딩 상태도 강제 이탈 없이 통과(유일 예외) | P1 |
| ONB-SETUP | 최초 로그인 초기 확인 | /onboarding | 인증 + 미온보딩 전용. 완료자는 /dashboard로 이탈 | P0 |
| DASH-HOME | 대시보드 | /dashboard | 전원(본인) | P0 |
| LOG-DAY | 타임테이블(일간 타임라인 + 주간 히트맵 뷰 토글) | /timetable | 전원(본인) | P0 |
| QUICK-MODAL | 빠른 기록 | 전역 오버레이(FAB) | 전원(본인). 수동 전용 | P0 |
| BOARD-KANBAN | 칸반보드 | /board (route group (views), URL 미노출) | 전원(팀원은 읽기·상태 전이만, 생성·삭제는 팀장·관리자) | P0 |
| BOARD-GANTT | 간트 차트 | /board/gantt | 전원(읽기 + 상태 열 인라인 편집). 기간·의존관계 편집은 팀장·관리자 — **UI 게이트 구현됨** | P1 |
| BOARD-WBS | WBS 트리 | /board/wbs | 전원(읽기). 편집은 팀장·admin — 셀 단위 UI 게이트 구현됨 | P1 |
| TASK-DETAIL | 태스크 상세 | /board?task={id} 등 소속 화면 제자리 패널 | 가시 범위(본인·리딩 팀 팀장·전사 관리자) | P0 |
| AI-SUMMARY | AI 업무 요약 | /summary | 전원(본인 한정 — 팀원 기록 요약 경로 없음) | P0 |
| EFF-STATS | 효율 지표 | /efficiency | 전원(본인) · 팀장(+리딩 팀) · 관리자(전사) | P0 |
| TEAM-MAIN | 팀 관리 | /team | 팀원 차단→403 / 팀장(리딩 팀)·관리자(전사) 허용 | P0 |
| TEAM-MEMBER | 팀원 상세 | /team?member={id} 소속 화면 제자리 패널 | 팀원 차단→403 / 팀장(리딩 팀)·관리자(전사) | P0 |
| TEAM-TIMESHEET | 타임시트(조회 전용) | /timesheet | **관리자 단독**(팀장도 차단→403). 확정 기능 폐지, 온디맨드 집계 조회만 | P1 |
| NOTIF-LIST | 알림센터 | /notifications | 전원(본인). 역할 게이트 없음(사적 수신함) — **신설** | P0 |
| SET-MAIN | 설정 | /settings | 전원. 카테고리·회사 정책 섹션은 관리자만 노출 | P0 |
| ADMIN-USERS | 직원 관리 | /admin/users | **관리자 단독**(팀장·팀원 차단→403) | P0 |
| ADMIN-MANAGERS | 관리자 관리 | /admin/managers | **sys_admin 단독**(관리자도 차단→/dashboard — proxy SYS_ADMIN 게이트) | P1 |
| BUG-MAIN | 버그 리포트 | /bug-reports | 인증 전원(본인 리포트). **sys_admin은 전사 + 상태 전이** — 역할 게이트 없음 | P1 |
| PROJ-LIST | 프로젝트 목록 | /projects | 전원(**역할 게이트 없음** — 보이는 범위를 RLS가 가른다). 등록 액션만 관리자 | P0 |
| PROJ-DETAIL | 프로젝트 개요 | /projects/[id] | 가시 범위(투입자·관리자·리딩 팀원이 참여한 프로젝트). 수정·상태 전환·보관은 관리자 | P0 |
| PROJ-MEMBERS | 투입 인력 | /projects/[id]/members | 위와 같음. 투입·철수는 **그 프로젝트 PM 또는 관리자** | P0 |
| PROJ-DOCS | 산출물 | /projects/[id]/documents | 프로젝트 가시 범위. 등록·업로드는 VIEWER 제외 참여자, 승인·반려는 PM·PL·관리자, 속성·폐기는 PM·관리자 | P0 |
| PROJ-CHECKLIST | 산출물 체크리스트 | /projects/[id]/checklist | 프로젝트 가시 범위. 항목 관리·문서 연결은 PM·PL·관리자 | P0 |
| PROJ-MILESTONE | 마일스톤 | /projects/[id]/milestones | 프로젝트 가시 범위. 관리는 PM·PL·관리자 | P1 |

- 접근권한 값 정의(비인증/팀원/팀장/관리자 4값과 차단→/login·차단→403의 구분)는 [01_standards.md](./01_standards.md) §1-2가 정본이다.
- **비인증 허용은 4본**이다 — AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET. 나머지 24본은 인증 전용이며 미인증 루트(/) 접근은 /login으로 수렴한다. 자기 회원가입 경로는 두지 않는다.
- **관리자 단독 라우트는 2본**이다 — TEAM-TIMESHEET · ADMIN-USERS. **0860 이후 이 둘은 sys_admin에게도 열린다**(ADMIN 게이트 판정식이 `is_admin OR is_sys_admin`이다). **sys_admin 단독 라우트는 ADMIN-MANAGERS 1본**이며 이 경로만 포함관계의 예외라 **관리자는 통과하지 못한다**(2026-08-06 신설 — proxy.ts roleGateOf가 /admin/managers를 일반 /admin/ 규칙보다 **먼저** 판정한다. 순서가 뒤집히면 통과해선 안 될 admin이 들어온다). **구 인벤토리에 있던 ADMIN-TEAMS(팀 관리·전사)는 화면으로 존재하지 않는다** — 대응 API Route Handler(/api/admin/teams)만 있고 페이지 라우트가 없다. 기능은 TEAM-MAIN의 admin 분기(전사 팀 셀렉트·생성)와 TEAM-TIMESHEET의 팀 셀렉트 데이터 소스로 흡수됐다.
- **본인 타임시트 확정본 열람 화면은 없다.** SET-MAIN 내 "내 타임시트" 섹션은 2026-07-28(커밋 b5377a8, 타임시트 확정 기능 전면 폐지)에 코드에서 완전히 제거됐다. TEAM-TIMESHEET는 순수 온디맨드 조회 화면으로 축소됐다.
- 우선순위는 그 화면이 담는 기능의 최고 우선순위를 따른다. 화면이 P1이라도 안에 P0 기능이 있으면 P0으로 올린다.

## 비라우트 3본

| 화면코드 | 표면 형태 | 정본 |
|---|---|---|
| QUICK-MODAL | 전역 오버레이 — (app) 레이아웃에 <QuickRecordHost/>로 상시 마운트, FAB 클릭으로 열림 | 독립 로컬 state(URL 비동기화) |
| TASK-DETAIL | 소속 화면(BOARD-KANBAN·BOARD-GANTT·BOARD-WBS)의 제자리 패널 | URL 쿼리 ?task={id} 단일 정본 |
| TEAM-MEMBER | TEAM-MAIN의 제자리 패널 | URL 쿼리 ?member={userId} 단일 정본 |

이 3본은 "네비 밖 라우트 전환 금지" 원칙([01_standards.md](./01_standards.md) §4-2)에 따라 독립 라우트를 갖지 않지만, 각각 독립 기능군(F-QUICK-01~07 · F-TASK-01~09 · F-TEAM-08)을 담으므로 화면 코드를 유지한다. QUICK-MODAL은 30분 슬롯 수동 입력이라는 독립 기능군을 담는 예외이고, TASK-DETAIL·TEAM-MEMBER는 §4-2의 표면 재규정으로 라우트를 잃은 예외다.

## 리다이렉트 스텁 3본 (화면 아님)

| 경로 | 리다이렉트 대상 | 비고 |
|---|---|---|
| / | 미인증→/login, 인증 완료→/dashboard | 프레임워크 폴백(page.tsx가 무조건 redirect) |
| /timetable/week | /timetable?date={date} | 구 WEEK-HEATMAP 전용 라우트. 코드 내 실제 참조 0건이나 북마크·공유 링크 호환용으로 존치. **기능(히트맵 뷰) 자체는 완전 구현**돼 있고 위치만 /timetable 뷰 토글로 이전됨 |
| /board/{id} | /board?task={id} | 구 TASK-DETAIL 전용 라우트. redirect() 한 줄만 있고 TaskDetailView를 렌더하지 않는다 |

404(not-found.tsx)도 화면이 아니다 — Next.js App Router 표준 폴백이며 "페이지를 찾을 수 없습니다" + 대시보드 이동 링크만 렌더한다(F-CMN-05가 담은 기능).

## 화면 코드 없는 화면 내 요소 (35종)

오버레이 31종 — SlotEditDialog · WorkScheduleDialog · LeaveDialog · TaskCreateDialog · 태스크 삭제 확인 · 요약 재생성 확인 · 카테고리 보관 확인 · MetricDialog · 팀 만들기 · 팀원 배정 · 팀원 제명 · 팀원 프로필 수정 · 초대 발급 · 재발송·초대 취소 · 계정 비활성화 · 계정 재활성화 · 업무 인수인계 · TimesheetDayDialog · 알림 상세 · 모바일 드로어(NavDrawer) · 프로젝트 등록 · 프로젝트 수정 · 인력 투입/변경 · 산출물 등록 · 버전 올리기 · 문서 속성 수정 · 마일스톤 추가/수정 · 체크리스트 항목 · **버그 제보·수정 폼** · **버그 리포트 상세** · **관리자 발급**.
섹션·전역 요소 4종 — 이슈 스레드 섹션 · 댓글 섹션 · 첨부 섹션 · 좌측 2depth 네비게이션 바(Sidebar).
합쳐 **35종**이다. **제자리 전환 9종**(프로젝트 보관 확인 줄 · 보관 해제 확인 줄 · 철수 행 인라인 확인 · 반려 사유 입력 줄 · 문서 폐기 확인 줄 · 마일스톤 삭제 확인 · 체크리스트 삭제 확인 · **버그 리포트 삭제 확인** · **버그 처리 전이 확인**)은 오버레이가 아니라 화면 안 인라인 전환이라 이 목록에 넣지 않는다.

정본은 [01_standards.md](./01_standards.md) §1-5이고 블록 템플릿은 §2-2다. 13종에서 늘어난 것은 요소가 새로 생겨서가 아니라 세는 단위를 바로잡았기 때문이며(AdminUserDialogs 분해 +4 · 미등재 다이얼로그 등재 +8 · 대응 컴포넌트 없는 "태스크 이력 섹션" −1), 이후 Phase 1이 3종·Phase 2가 4종·Phase 3-W2가 1종을, **2026-08-06 버그리포트·관리자 관리가 3종**을 실제 신설로 더했다. **BugReportFormDialog는 작성·수정 두 모드를 겸용하므로 요소 수가 하나만 는다** — 인력 투입 다이얼로그의 변경 모드 겸용(F-PMB-08)과 같은 계수 규약이다.

**오버레이 축으로 세면 34종**(공용 Dialog 기반 32 + 포털 드로어 2)이며 위 35종과 집합이 다르다 — 화면 코드를 가진 3종(TASK-DETAIL·QUICK-MODAL·TEAM-MEMBER)을 포함하고 섹션·전역 요소 3종을 빼기 때문이다. 두 수치를 섞어 쓰지 않는다(§1-5 참조).

## 도메인 파일

| 파일 | 담는 화면코드 |
|------|-------------|
| [01_standards.md](./01_standards.md) | 공통 표준·UI/UX 품질 기준·F-CMN 9종(화면 없음) |
| [03_auth_onboarding.md](./03_auth_onboarding.md) | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP |
| [04_dashboard.md](./04_dashboard.md) | DASH-HOME |
| [05_worklog.md](./05_worklog.md) | LOG-DAY(+ SlotEditDialog · WorkScheduleDialog · LeaveDialog) |
| [06_quick_record.md](./06_quick_record.md) | QUICK-MODAL |
| [07_weekly.md](./07_weekly.md) | LOG-DAY 내 히트맵 뷰 상세(화면 없음 — 05의 화면코드를 재사용, 뷰 상세만 이 파일이 담당) |
| [08_board_tasks.md](./08_board_tasks.md) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL(+ TaskCreateDialog · 태스크 삭제 확인 · 이슈 스레드 · 댓글 · 첨부 섹션) |
| [09_ai_summary.md](./09_ai_summary.md) | AI-SUMMARY(+ 요약 재생성 확인) |
| [10_efficiency.md](./10_efficiency.md) | EFF-STATS |
| [11_settings.md](./11_settings.md) | SET-MAIN(메일 리포트 섹션 포함 · + 카테고리 보관 확인) |
| [12_team.md](./12_team.md) | TEAM-MAIN · TEAM-MEMBER(+ MetricDialog · 팀 만들기 · 팀원 배정 · 팀원 제명 · 팀원 프로필 수정) |
| [13_admin.md](./13_admin.md) | ADMIN-USERS · **ADMIN-MANAGERS** · TEAM-TIMESHEET(+ 초대 발급 · 재발송·취소 · 비활성화 · 재활성화 · 인수인계 · **관리자 발급** · TimesheetDayDialog) |
| [14_notifications.md](./14_notifications.md) | NOTIF-LIST(+ 알림 상세) |
| [15_projects.md](./15_projects.md) | PROJ-LIST · PROJ-DETAIL · PROJ-MEMBERS(+ 프로젝트 등록 · 프로젝트 수정 · 인력 투입/변경 다이얼로그) |
| [16_documents.md](./16_documents.md) | PROJ-DOCS · **PROJ-CHECKLIST** · PROJ-MILESTONE(+ 산출물 등록 · 버전 올리기 · 문서 속성 수정 · 마일스톤 추가/수정 · 체크리스트 항목 다이얼로그) |
| [17_bug_reports.md](./17_bug_reports.md) | **BUG-MAIN**(+ 버그 제보·수정 폼 · 버그 리포트 상세 다이얼로그) |

합계 5 + 1 + 1 + 1 + 0 + 4 + 1 + 1 + 1 + 2 + 3 + 1 + 3 + 3 + 1 = **28본**이다(07_weekly.md는 05_worklog.md의 LOG-DAY를 상세히 부연하는 파일이라 H2 화면 블록을 새로 세지 않는다). 파일 번호는 01부터 17까지다.

[02_traceability.md](./02_traceability.md)는 2026-08-06에 BUG-MAIN·ADMIN-MANAGERS까지 반영해 갱신했다 — 기능ID → 화면코드 매핑과 화면별 담은 기능 수 파생 집계의 정본이다.

## 고정 기준 (전 문서 공통 — 정본은 [../README.md](../README.md))

| 항목 | 기준 |
|------|------|
| 화면 | 28본(라우트 25 + 비라우트 3) + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 요소 | 35종(오버레이 31 + 섹션·전역 4). 오버레이 축으로만 세면 34종 — 축이 다르다 |
| 리다이렉트 스텁 | 3본(화면 아님) |
| 기능 | 211개 — AUTH 10 · ONB 5 · DASH 5 · LOG 20 · QUICK 7 · WEEK 7 · BOARD **29** · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · TEAM **19** · NTF 13 · PRJ 10 · PMB 8 · DOC 11 · MS 6 · CHK 3 · **BUG 8** (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | 16개(15 산출물·마일스톤·체크리스트에 이어 **16 버그리포트**) |
| 기능 접두사 | 21종(+**BUG**) + 화면 코드 전용 접두사 ADMIN·PROJ |
| 테이블 | 32개 + Supabase 관리 auth.users(**bug_reports · bug_report_attachments** · documents · document_versions · document_access_logs · project_milestones · project_checklist_items · projects · project_members · task_links 포함·timesheets 없음) |
| enum | 17종(+**bug_report_status** 3라벨) · 라벨 72 |
| 역할 | **4단계 — 시스템 관리자(sys_admin) ⊃ 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)**(0860 · D-35). sys_admin은 관리자 권한을 전부 포함하며 차이는 버그리포트 해결 처리 · 관리자 계정 관리 둘뿐이다. profiles의 두 **컬럼**은 상호배타다(CHECK) |
| 뷰포트 | 4종 — 1920×1080 · 1440 이상 · 768 경계 · 390×844(최소 지원 375px) |
| 우선순위 | P0(핵심 경로) · P1(실사용 보완) · P2(선택·후속) |

reference 문서군이 쓰던 LAND·CHAT·POST·NOTI·REPORT 접두사와 그에 딸린 화면은 이 프로젝트에서 애초에 채번하지 않는다 — 결번이 아니라 미사용이다.

**BUG 접두사는 2026-08-06에 채번을 개시했다**(화면 BUG-MAIN 1본 · 기능 F-BUG-01~08). 같은 날 화면 코드 전용 접두사 ADMIN에 **ADMIN-MANAGERS**가 더해져 ADMIN 화면은 2본이 됐다. 두 화면의 접근 축은 포함관계다(0860) — ADMIN-USERS는 `is_admin OR is_sys_admin`, ADMIN-MANAGERS는 sys_admin 단독이라 **sys_admin에게는 두 항목이 함께 보이고 admin에게는 ADMIN-USERS만 보인다**(종전의 "함께 보이는 일이 없다"는 서술은 폐기됐다).

**PROJ 접두사는 2026-08-02 Phase 1 구현과 함께 채번을 개시했고 같은 날 Phase 2가 2본, Phase 3-W2가 1본을 더했다**(D-30·D-31·체크리스트). 프로젝트 상세의 하위 메뉴 **5항목**은 소유가 갈린다 — 개요·투입 인력은 [15_projects.md](./15_projects.md), **산출물(PROJ-DOCS)·체크리스트(PROJ-CHECKLIST)·마일스톤(PROJ-MILESTONE)은 [16_documents.md](./16_documents.md)** 가 정본이다.

## 관련 문서

- 화면 공통 표준·UI/UX 품질 기준 → [01_standards.md](./01_standards.md)
- 기능 명세 정본 → [../02_features/README.md](../02_features/README.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 요구사항 정본 → [../03_requirements/README.md](../03_requirements/README.md)
- API 청사진 → [../06_api/README.md](../06_api/README.md)
- 데이터 모델 → [../05_database/README.md](../05_database/README.md)
- 알림 도메인 상세 → [14_notifications.md](./14_notifications.md)
- 버그 리포트 화면 상세 → [17_bug_reports.md](./17_bug_reports.md)
