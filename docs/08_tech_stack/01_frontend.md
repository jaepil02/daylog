# 01 프론트엔드 스택

> **대상**: DayLog(데이로그) — Next.js 16.2 App Router 기반 단일 웹 앱
> **작성일**: 2026-07-29
> **원천**: daylog/package.json · daylog/next.config.ts · daylog/src/components/layout/Sidebar.tsx · .omc/handoffs/asbuilt/{app_facts,screen_facts}.md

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
| 드래그앤드롭 | **dnd-kit**(@dnd-kit/core ^6.3.1 · sortable ^10.0.0 · utilities ^3.2.2) | 칸반 카드 이동·간트 바 드래그(기간 조정)가 같은 포인터 핸들링을 재사용한다 |
| 간트·WBS | 외부 라이브러리 미채택 — CSS grid 자체 구현 | 아래 절 |
| 날짜·시간대 | **date-fns 4**(^4.4.0) + **date-fns-tz 3**(^3.2.0) | UTC 저장·사용자 시간대 표시, formatInTimeZone 등 환산 |
| 차트 | **Recharts 3**(^3.9.2) | 도넛·막대·추이 차트(전부 isAnimationActive={false}) |
| 입력 검증 | **Zod 4**(^4.4.3) | LLM 구조화 출력 스키마 검증. 변이 선검증은 UX 보조이며 최종 무결성은 DB CHECK·RLS·트리거가 판정한다 |
| 인증 클라이언트 | **@supabase/ssr**(^0.12.3) | 쿠키 기반 세션(PKCE 강제). proxy.ts·서버 컴포넌트에서 사용자를 식별하고 역할 라우트 가드도 여기서 1차 판정한다 |
| DB·RPC 클라이언트 | **@supabase/supabase-js**(^2.110.7) | PostgREST·RPC·Realtime·Storage·Admin API |
| LLM SDK | **ai**(^7.0.31) + **@ai-sdk/anthropic**(^4.0.25) | generateObject 구조화 생성 |
| 메일 | **nodemailer**(^9.0.3) | 네이버 SMTP 발송(서버 전용) |

앱 경계는 단일 웹 서비스다. 별도 앱 접두사 없이 {도메인}-{의미} 형식 화면 코드를 쓴다.

## 간트·WBS — 자체 구현

| 항목 | 내용 |
|------|------|
| 미채택 사유 | Next.js 16 + React 19 조합에서 호환이 검증된 간트 라이브러리가 없다 |
| 간트 구현 | CSS grid — 날짜 축 컬럼 그리드 위에 바·오늘선·진행률을 배치한다. 기간 조정은 바 드래그 → set_task_dates RPC. **역할 기반 read-only 분기가 구현돼 있지 않다** — 팀원도 드래그 인터랙션 자체는 가능하고 최종 차단은 서버(team.field_locked)뿐이다(잔여 항목, [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)) |
| WBS 구현 | 트리 테이블(들여쓰기 + 인라인 편집). 하위 작업 추가는 add_subtask RPC. 계층 코드(1.2.3 형식)는 컬럼으로 저장하지 않고 조회 시 재귀 CTE로 계산한다. 셀 단위 canEdit·canEditScoring·canAssign 분기로 역할별 편집 가능 여부를 화면에서도 구분한다 |
| 데이터 정본 | 별도 테이블 없이 tasks 단일 정본의 뷰다. 칸반·간트·WBS 세 탭이 같은 행을 다르게 그린다 |
| 드래그 재사용 | 간트 바 드래그는 dnd-kit의 포인터 센서·충돌 감지를 재사용한다 |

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
