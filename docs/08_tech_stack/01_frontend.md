# 01 프론트엔드 스택

> **대상**: DayLog(데이로그) — Next.js 16.2 App Router 기반 단일 웹 앱
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — @dhx/trial-gantt 신규 의존성(간트 자체 구현 → DHTMLX 교체, 커밋 8396784) 반영
> **원천**: daylog/package.json · daylog/.npmrc · daylog/next.config.ts · daylog/src/components/layout/Sidebar.tsx · daylog/src/components/board/gantt/** · .omc/handoffs/asbuilt/{app_facts,screen_facts,component_facts}.md

DayLog 클라이언트 계층의 기술 구성과 화면 규약을 정한다. 선정 근거는 [06_decisions_rationale.md](./06_decisions_rationale.md)에 둔다.

## 프론트엔드 스택

| 항목 | 버전 | 내용 |
|------|------|------|
| 프레임워크 | **Next.js 16.2**(16.2.10) | App Router — 서버 컴포넌트·Route Handlers를 단일 저장소에서 다룬다. 미들웨어는 Next 16의 breaking change로 proxy.ts(구 middleware.ts)를 쓴다 |
| 런타임 라이브러리 | **React 19.2**(19.2.4) · react-dom 19.2.4 | Next.js 16.2가 요구하는 버전 축 |
| 컴파일러 | **React Compiler**(babel-plugin-react-compiler 1.0.0) | next.config.ts의 reactCompiler: true 옵션으로 활성화. 이것이 next.config.ts의 유일한 설정 항목이다 |
| 언어 | **TypeScript**(strict) | 전 계층 정적 타입 |
| UI 스타일링 | **Tailwind CSS v4**(tailwindcss ^4 + @tailwindcss/postcss ^4) | 유틸리티 기반 스타일링. 외부 UI 컴포넌트 라이브러리를 두지 않는다 |
| 폰트 | **@fontsource-variable/noto-sans-kr**(셀프호스팅) | next/font/google에서 전환한 셀프호스팅 폰트 — 빌드 시 구글 폰트 네트워크 의존을 제거한다 |
| 아이콘 | **material-symbols** | 아이콘 세트 하나로 통일한다 |
| 서버 상태 | **TanStack Query 5**(@tanstack/react-query ^5.101.2) | 조회·캐싱(staleTime 15초·포커스 리페치 없음·재시도 1회), 변이 성공 후 관련 키 무효화 |
| 실시간 | **Supabase Realtime 구독** | tasks·notifications 2채널. 초기 로드는 select, 이후 증분만 구독한다 |
| 드래그앤드롭 | **dnd-kit**(@dnd-kit/core ^6.3.1 · sortable ^10.0.0 · utilities ^3.2.2) | **칸반 카드 이동 전용**(BoardCard·BoardColumn·BoardView) — DragOverlay로 드래그 중 카드를 띄운다. 간트 바 드래그는 DHTMLX가 자체 처리하며 dnd-kit을 쓰지 않는다 |
| 간트 | **@dhx/trial-gantt**(DHTMLX Gantt, ^10.0.0, trial 패키지) | 바 드래그·리사이즈·선후행 링크·인라인 편집·언두/리두·리소스 부하 히스토그램. 간트 자체 CSS grid 구현에서 전환(2026-07-31) — 아래 절 |
| WBS | 외부 라이브러리 미채택 — 트리 테이블 자체 구현 | 들여쓰기 + 인라인 편집. 아래 절 |
| 날짜·시간대 | **date-fns 4**(^4.4.0) + **date-fns-tz 3**(^3.2.0) | date-fns는 lib/notifications/meta.ts(differenceInCalendarDays·format) 1파일 전용. date-fns-tz는 UTC↔사용자 시간대 환산의 유일한 수단(formatInTimeZone·toZonedTime·fromZonedTime, lib/data/mappers·queries·cron 계열 7곳) |
| 차트 | **Recharts 3**(^3.9.2) | components/charts/{CategoryBarChart,DonutChart,TrendChart}.tsx 3종 래퍼. 효율 지표·대시보드에서 소비하며 컴포넌트 자체는 역할 분기·빈 상태 문안을 갖지 않는다(호출부 책임) |
| 입력 검증 | **Zod 4**(^4.4.3) | LLM 구조화 출력 스키마 검증. 변이 선검증은 UX 보조이며 최종 무결성은 DB CHECK·RLS·트리거가 판정한다 |
| 인증 클라이언트 | **@supabase/ssr**(^0.12.3) | 쿠키 기반 세션(PKCE 강제). proxy.ts·서버 컴포넌트에서 사용자를 식별하고 역할 라우트 가드도 여기서 1차 판정한다 |
| DB·RPC 클라이언트 | **@supabase/supabase-js**(^2.110.7) | PostgREST·RPC·Realtime·Storage·Admin API |
| LLM SDK | **ai**(^7.0.31) + **@ai-sdk/anthropic**(^4.0.25) | generateObject 구조화 생성 |
| 메일 | **nodemailer**(^9.0.3) | 네이버 SMTP 발송(서버 전용) |

앱 경계는 단일 웹 서비스다. 별도 앱 접두사 없이 {도메인}-{의미} 형식 화면 코드를 쓴다.

## 간트 — DHTMLX Gantt(trial)

| 항목 | 내용 |
|------|------|
| 채택 사유 | 자체 CSS grid 구현이 선후행 링크·언두/리두·인라인 편집·리소스 부하 뷰를 감당하지 못해 DHTMLX Gantt로 전면 교체했다(2026-07-31). 사유 상세는 [06_decisions_rationale.md](./06_decisions_rationale.md) |
| 패키지·라이선스 | **@dhx/trial-gantt**(^10.0.0) — DHTMLX **평가판(trial)** 패키지다. daylog/.npmrc가 **@dhx 스코프만** 별도 레지스트리(npm.dhtmlx.com)로 돌리고 나머지는 기본 npmjs를 쓴다. 평가판은 인증 없이 내려받을 수 있어 CI·Vercel 빌드가 그대로 통과한다. **상용 전환 시 @dhx/gantt로 교체**하고 레지스트리 인증(npm login --registry=... --scope=@dhx)을 거쳐야 한다 |
| 구성 파일 | GanttView.tsx(상태·데이터 조립) · GanttToolbar.tsx(줌·오늘·전체보기·그룹핑·부하 토글·언두/리두) · DhtmlxGantt.tsx(인스턴스 초기화·이벤트·서버 반영) · gantt-setup.ts(그리드 컬럼·줌 단계·설정 계약) · gantt-adapter.ts(도메인 ↔ dhtmlx 데이터 변환) · gantt-locale.ts(한국어 로케일 전체 수동 정의 — 번들에 ko가 없다) |
| 역할 기반 read-only | canEdit = useTeamRole().isLeader다. **팀별 판정이 아니라 전역 최고 역할 축**이라 리딩 팀이 0개인 admin도 isLeader=true로 편집이 열린다. canEdit이 끄는 것: 인스턴스 readonly·drag_move·drag_resize·drag_links·undo·redo. drag_progress·order_branch는 canEdit과 무관하게 **항상 false**다(진행률은 상태 파생 표시값, 세로 순서 정본은 sort_key) |
| 그리드 5열 | 태스크(인라인 텍스트, canEdit) · 담당자(select, canEdit) · **상태(select, canEdit 무관하게 항상 편집 가능** — tasks_column_guard가 담당자에게도 여는 유일한 컬럼) · 시작(date, canEdit) · 마감(date, canEdit) |
| 바 드래그·리사이즈 | canEdit이면 이동·기간 조정이 가능하고 서버 반영은 set_task_dates RPC. 묶음(자식 보유) 행은 드래그 자체가 막힌다. 진행률 드래그는 항상 금지 |
| 선후행 링크 | 바 끝 핸들 드래그로 생성해 task_links 테이블에 반영한다. 클라이언트 선검증 3종(자기참조·중복·순환)은 화면 깜빡임 방지용이며 **팀 경계 검증은 클라이언트에 없다** — 최종 방어는 서버 트리거 task_links_guard(definer)다. 서버 반영은 조작마다 즉시 커밋하지 않고 단일 reconcile()로 모아 처리한다 |
| 언두/리두 | canEdit일 때만 노출, 30스텝 |
| 줌 | 일·주·월·분기 4단계, **Ctrl+휠로만** 확대·축소한다(일반 휠은 세로 스크롤) |
| 리소스 부하 히스토그램 | "부하" 토글로 노출. 부하 = 그 날짜에 걸친 담당 태스크 **수**다(투입 시간이 아니다 — 태스크에 배정 시간 필드가 없다, 효율 v6에서 제한시간 축이 폐지됐다) |
| lightbox | dhtmlx 기본 상세 팝업(lightbox)은 쓰지 않는다 — 더블클릭은 DayLog 제자리 다이얼로그(TaskDetailDialog)를 연다 |
| 데이터 정본 | 별도 테이블 없이 tasks·task_links 단일 정본의 뷰다. 칸반·간트·WBS 세 탭이 같은 tasks 행을 다르게 그린다 |

## WBS — 트리 테이블 자체 구현

| 항목 | 내용 |
|------|------|
| 구현 | 트리 테이블(들여쓰기 + 인라인 편집), 외부 라이브러리 미채택. 하위 작업 추가는 add_subtask RPC |
| 계층 코드 | 1.2.3 형식은 컬럼으로 저장하지 않고 조회 시 재귀 CTE로 계산한다. 최대 3단계(WBS_MAX_DEPTH) |
| 편집 권한 | canManage = admin 또는 관할(리딩) 팀 · isOwner = 본인 태스크 · canEdit = canManage OR isOwner. 셀 단위로 canEdit·canEditScoring(=canManage)·canAssign(=canManage) 분기가 역할별 편집 가능 여부를 화면에서도 구분한다 |
| 데이터 정본 | 별도 테이블 없이 tasks 단일 정본의 뷰다 |

## 화면 규약

- 화면 코드 형식은 **{도메인}-{의미}**다(예: LOG-DAY · QUICK-MODAL · NOTIF-LIST). 끝은 순번이 아닌 의미형 토큰이다.
- 화면 코드는 **논리 단위**이며 물리 라우트와 1:1이 아니다 — BOARD-KANBAN·BOARD-GANTT·BOARD-WBS는 /board 허브의 탭으로 공존하고, 주간 히트맵은 /timetable(LOG-DAY)의 뷰 토글이다.
- 모달·인라인 편집은 별도 화면 없이 오버레이로 처리한다. QUICK-MODAL은 전역 오버레이다.
- **팝업은 스크롤을 만들지 않고 중첩하지 않는다** — 오버레이는 항상 단일 레이어이며, 모달 안에서 다른 모달을 여는 대신 같은 레이어의 단계 전환으로 처리한다.
- **어떤 화면도 페이지 스크롤을 만들지 않는다** — 세부 콘텐츠 박스에 잔여 높이 비율로 최대 높이를 주고 그 박스 내부에서만 스크롤한다. 설정·직원 관리 화면은 폭 상한(max-width) 없이 잔여 폭을 전면 사용한다.
- 네비게이션은 **좌측 고정 바의 2depth**다(daylog/src/components/layout/Sidebar.tsx의 NAV_ITEMS) — 업무 섹션(대시보드·알림·타임테이블·칸반보드·AI 요약·효율 지표 6항목, 전원) · 관리 섹션(팀=LEADER↑, 직원 관리·타임시트=ADMIN만, 3항목) · 설정 섹션(설정 1항목, 전원). 모바일에서는 세로 드로어(NavDrawer)로 전환하며 하단 탭바를 두지 않는다.
- 총 **20본** 화면 + 화면 코드 없는 화면 내 요소 13종. 메일 리포트는 SET-MAIN 내 섹션이다.
- 최소 375px 폭에 대응한다.

## 성능·품질 규약

| 항목 | 규칙 |
|------|------|
| 기간 조회 | 주간 등 기간 조회는 단일 범위 쿼리로 처리한다(N+1 금지) |
| 집계 | 집계는 DB에서 수행한다. 클라이언트에서 행을 받아 합산하는 경로를 두지 않는다(표시용 파생값 제외) |
| 목록 | 대량 목록은 서버측 쪽 나눔 또는 고정 왕복으로 조회한다. **일부 목록은 아직 전량 로드다** — 칸반 완료 컬럼·ADMIN-USERS 직원 목록이 여기 해당하며 잔여 항목으로 남는다 |
| 낙관적 갱신 | 슬롯 기록·카드 이동은 응답을 기다리지 않고 먼저 반영하고 실패 시 롤백한다 |
| 상태 3종 | 전 화면이 로딩·빈 상태·오류 상태를 갖추는 것이 원칙이나, 효율 지표 화면은 RPC 에러 시 명시적 오류 UI가 없어 로딩 스켈레톤에 머무르는 잔여 결함이 있다 |
| 경계 감지 | 30분 슬롯 경계 감지는 빠른 기록의 수동 진입에는 적용되지 않는다(자동 팝업 루프 자체를 두지 않는다) |

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [02_backend_data.md](./02_backend_data.md) — 데이터 접근 패턴·RPC
- [../07_screen/01_standards.md](../07_screen/01_standards.md) — 화면 표준·공통 패턴 정본
- [../07_screen/README.md](../07_screen/README.md) — 20화면 명세
- [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md) — 잔여 작업 정본
