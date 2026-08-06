# CMN — 공통

> **대상**: 공통(CMN) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/layout.tsx · daylog/src/app/(app)/layout.tsx · daylog/src/components/layout · daylog/src/components/ui · daylog/src/lib/hooks/use-breakpoint.ts · daylog/src/lib/realtime/channel.ts
> **개정일**: 2026-08-06 — 네비 항목 10 → **13개**로 정정(2026-08-02 프로젝트 · 2026-08-06 관리자 관리·버그 리포트 신설분이 F-CMN-03에 반영돼 있지 않았다) · 게이팅 축을 **minRole 단일에서 minRole + sysAdminOnly 2축**으로 갱신(F-CMN-03)
> **개정일**: 2026-08-01 — ui 프리미티브 실측(파일 23개)과 시각 셀렉트(TimeSelect) 반영 · 네비 항목 10개 전수 확정 · 연계 기능 ID를 재채번 결과로 갱신(CMN은 번호 불변)

전 화면에 공통으로 적용되는 유틸·레이아웃·상호작용 규약이다. 데스크톱은 좌측 고정 사이드바 + 콘텐츠 2단이며 페이지 전체 스크롤을 만들지 않는다(가변 목록만 카드·패널 내부에서 스크롤). 모바일은 상단 앱바 + 햄버거 드로어이며 콘텐츠 영역이 페이지 스크롤을 소유한다(하단 탭바 없음). 팝업은 내부 스크롤을 만들지 않고 팝업 위에 팝업을 얹지 않는 단일 레이어 원칙을 지킨다. 조회 캐시(TanStack Query)와 실시간 구독(Supabase Realtime)의 공용 코어도 이 도메인이 정의한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-CMN-01** | 앱 전역 문서·폰트 셀프호스팅·프로바이더·로딩 게이트 | lang="ko", 기본 타이틀 "DayLog — 30분 단위 업무 기록"과 %s \| DayLog 템플릿, 셀프호스팅 폰트(fontsource)·Material Symbols를 로드하고 전역 Query·Toast 프로바이더를 마운트한다. 인증 영역은 프로필 확정 전 중앙 스피너만 보이고 확정 후 AppShell + 화면 + 빠른 기록 호스트를 렌더한다(라우팅 가드는 proxy 담당) | P0 |
| **F-CMN-02** | 앱 셸(데스크톱 사이드바/모바일 앱바·무스크롤 원칙·폭 제한 금지) | 데스크톱은 좌측 사이드바 + 콘텐츠(화면 전체 스크롤 금지), 모바일은 상단 앱바(햄버거·브랜드·벨) + 콘텐츠가 페이지 스크롤을 소유한다(하단 탭바 없음). 콘텐츠 영역에 폭 제한(mx-auto max-w-*)을 두지 않는다 | P0 |
| **F-CMN-03** | 사이드바 3섹션 네비·역할 노출·접기 영속 | 항목 **13개**를 3섹션으로 나눈다(NAV_ITEMS 실측 2026-08-06) — 업무 7(대시보드·알림·타임테이블·**프로젝트**·칸반보드·AI 요약·효율 지표) / 관리 4(팀·직원 관리·타임시트·**관리자 관리**) / 설정 2(설정·**버그 리포트**). 하단 로그아웃 버튼은 배열 밖이라 화면상 14줄이다. 게이팅 축은 **둘**이다 — ① minRole 사다리(팀=LEADER 이상, 직원 관리·타임시트=ADMIN) ② **sysAdminOnly 플래그**(관리자 관리 — MEMBER → LEADER → ADMIN 랭크 비교가 성립하지 않는 직교 축이라 별도 필드다). 두 축 모두 **판정 중에는 렌더하지 않아** 깜빡임을 막고, 두 조회의 완료 시점이 달라 로딩 상태도 분리한다(하나로 합치면 늦은 쪽이 빠른 쪽 항목까지 붙잡는다). 역할이 null(팀 미배정)이면 ADMIN 항목만 감추고 LEADER 항목은 그대로 노출한다 — 최종 판정은 proxy 게이트와 RLS다. 섹션 접기/펼치기는 localStorage에 영속한다(초기 렌더는 항상 펼침) | P0 |
| **F-CMN-04** | 모바일 내비 드로어(접근성·라우트 자동 닫힘)·앱바 벨 | 앱바 햄버거로 여는 유일한 모바일 내비게이션이며 사이드바와 같은 역할 게이트·항목·배지를 재사용한다. 열릴 때 패널로 포커스 진입, Tab 순환, Esc·스크림 클릭 닫기, 닫을 때 열기 전 요소로 포커스 복원(role=dialog aria-modal=true)하고 라우트 변경 시 자동으로 닫힌다. 모바일 앱바 알림 벨은 미읽음 배지(99 초과 "99+", 0이면 미렌더)를 단다 | P0 |
| **F-CMN-05** | 페이지 헤더·404 화면 | 전 화면 공용 제목·설명·우측 액션 슬롯(PageHeader)과 "페이지를 찾을 수 없습니다" + 대시보드 이동 링크(404)를 제공한다 | P1 |
| **F-CMN-06** | 전역 토스트(3종·액션·apiError 규약) | info/success/error 3종, 최대 3건 유지, 자동 소멸 4초(액션 있으면 6초), 닫기 버튼 상시, aria-live="polite"다. 액션 있는 토스트("보기" 등)는 누르면 닫히고 콜백을 실행한다. toast.apiError(err)는 ApiError면 "메시지 (코드)", 아니면 "요청을 처리하지 못했습니다"를 보인다 | P0 |
| **F-CMN-07** | 공통 UI 프리미티브(다이얼로그·메뉴·데이트내비·시각 셀렉트·빈 상태·로딩·폼 접근성·컨트롤·표시 요소) | daylog/src/components/ui의 **파일 23개**가 공통 프리미티브를 이룬다 — 공통 다이얼로그(포털·스크림·Esc/바깥 클릭 닫기·body 스크롤 잠금·포커스 트랩/복원), 드롭다운 메뉴, 날짜 내비게이터(네이티브 showPicker()), **시각 셀렉트(TimeSelect — 시·분 2셀렉트, 분은 10분 단위 6옵션)**, 빈 상태 안내(아이콘+제목+설명+CTA), 로딩(스켈레톤·스피너), 폼 입력 접근성(TextField·TextArea·Select — aria-invalid+aria-describedby), 토글·선택 컨트롤(스위치·세그먼티드·탭·칩), 표시 요소(배지·카드·버튼·아이콘 버튼·링크 버튼·진행바·별점·카테고리 색점)를 제공한다. 화면 내 다이얼로그·오버레이는 **23종**(공통 다이얼로그 기반 21 + 자체 포털 드로어 2 — 팀원 드릴다운·모바일 내비)이다 | P0 |
| **F-CMN-08** | 반응형 분기 정본(BREAKPOINT 미러)·드래프트 동기화 | BREAKPOINT={sm:640, md:768, lg:1024}를 CSS 토큰과 미러링하고 useMediaQuery/useIsDesktop으로 JS 분기한다(SSR은 fallback, 마운트 후 실제 값으로 교정). 인라인 편집 드래프트는 서버 값이 갱신되면(리페치·Realtime·롤백) 렌더 단계에서 되맞춰 중간 상태가 화면에 나가지 않게 한다 | P1 |
| **F-CMN-09** | 조회 캐시 정책·실시간 구독 코어(refCount) | 조회 캐시는 staleTime 15초·창 포커스 리페치 없음·실패 1회 재시도이며 변이 성공 시 invalidateAll()(부분 갱신은 invalidateKeys). 실시간 구독 코어는 채널명당 refCount 공유(중복 구독 방지), bind→subscribe 순서 강제, SUBSCRIBED마다 onReady 재발화(끊긴 구간 복구), 언마운트 시 microtask 지연 해제로 StrictMode 왕복을 흡수한다 | P0 |

---

## 네비게이션 구조

| 섹션 | 항목 | 노출 |
|------|------|------|
| 업무 | 대시보드 · 알림 · 타임테이블(일간+주간 뷰) · 칸반보드(간트·WBS 포함 허브) · AI 요약 · 효율 지표 | 전원 |
| 관리 | 팀 관리 | 팀장·관리자 |
| 관리 | 직원 관리 · 타임시트 | 관리자 |
| 설정(하단 고정) | 설정 · 로그아웃 | 전원 |

모바일은 드로어에 같은 그룹 구조를 세로로 펼친다. 사이드바·드로어 모두 자체 스크롤을 만들지 않는다 — 규격 정본은 [../07_screen/01_standards.md](../07_screen/01_standards.md)다.

---

## 관련 테이블

**profiles**(시간대·표시명 — 표시 공통. avatar_url 컬럼은 0640에서 삭제됐고 프로필 사진 기능 자체가 없다) · **team_members**(역할 기반 노출 판정) · **app_settings**(정책값 참조)

역할 판정은 private security definer 헬퍼(is_admin·is_my_member 등)를 통해서만 수행한다 — 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| common.validation_failed | 400 | 입력 스키마 검증 실패(필드 상세 포함) · CHECK 제약 위반(23514) 기본 매핑 |
| common.invalid_reference | 422 | 외래키 위반(23503) 기본 매핑 — 참조 대상 부재. 특정 제약은 도메인 코드로 좁힌다(예: 담당자 직접 UPDATE → team.reassign_blocked) |
| common.conflict | 409 | 유니크 위반(23505) 기본 매핑 — 도메인별로 문안을 정제한다(카테고리 이름 중복·중복 팀 배정 등) |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행 — 존재 노출 방지) |
| common.unknown | 500 | 분류되지 않은 서버 오류 — 사용자에게는 일반 문안으로 통지한다 |

이 도메인은 **SQLSTATE → 에러 코드 기본 매핑의 정의처**다. 23505·23514·23503·42501을 각각 common.conflict·common.validation_failed·common.invalid_reference·auth.forbidden으로 옮기고, 도메인은 제약 이름별 재정의로 더 좁은 코드를 얹는다. 에러 코드 전수(**61종 · 13 네임스페이스**)의 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [15_notifications.md](./15_notifications.md) | 미읽음 배지 판정식·실시간 구독 브리지가 이 도메인의 채널 코어를 사용한다(F-NTF-09·10) |
| [06_board_tasks.md](./06_board_tasks.md) | 태스크·의존 링크 실시간 동기화가 같은 채널 코어를 사용한다(F-BOARD-05) |
| [09_settings.md](./09_settings.md) | 시각 셀렉트(TimeSelect) 프리미티브의 10분 단위 규약과 검증 정본(F-SET-03) |
| [14_team.md](./14_team.md) | 관리 섹션 노출 판정(팀 관리는 팀장 이상·타임시트는 관리자 한정) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 역할 기반 진입점(직원 관리) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 화면 노출과 실제 접근 판정의 분리 원칙 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/12_common.md](../03_requirements/12_common.md)
- 화면 표준 정본: [../07_screen/01_standards.md](../07_screen/01_standards.md)
- 실시간·Storage 아키텍처: [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)
- API 공통 규약: [../06_api/01_conventions.md](../06_api/01_conventions.md) · [../06_api/02_errors.md](../06_api/02_errors.md)
