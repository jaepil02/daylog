# 01_overview — 제품 개요

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(하이브리드 RBAC·업무 할당·계획 뷰)과 인앱 알림을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-29
> **개정일**: 2026-12-26 — 운영 종료와 SQL 단일 파일 통합(db_migration/setup.sql) 반영
> **개정일**: 2026-08-02 — 프로젝트 도메인(D-30 Phase 1) 등재로 고정 기준 전 축 재계산(도메인 14 · 접두사 17 · 기능 **177** · 화면 **23본** · 테이블 **25**/컬럼 198 · enum **13/50** · RLS **74** · 함수 **61**/definer 39/트리거 42 · 앱 RPC **23** · 에러 **61종 13네임스페이스** · 알림 kind 19)
> **개정일**: 2026-08-01 — 고정 기준 전 축 재계산(기능 161 · 테이블 23 · enum 11종/라벨 42 · Storage 1종 · realtime 3 · 에러 56종) · 효율 v6 3축과 DB·API 규모 축 신규 등재 · 의사결정 D-01~D-29로 확장
> **원천**: [../README.md](../README.md)(고정 기준·전역 불변식) · [06_design_decisions.md](./06_design_decisions.md)(확정 의사결정 D-01~D-29) · [../02_features/README.md](../02_features/README.md)(기능 채번 정본) · [../05_database/README.md](../05_database/README.md)(스키마 정본)

신규 합류자와 평가자가 가장 먼저 읽는 폴더다. 제품이 무엇이고 누구를 위한 것이며 현재 구현이 어떤 근거로 이렇게 만들어졌는지 맥락을 잡는다. 여기서 맥락을 잡은 뒤 [02_features](../02_features/README.md) → [03_requirements](../03_requirements/README.md) → [04_architecture](../04_architecture/README.md) 순으로 넘어간다.

DayLog는 구현됐으나 **현재 운영하지 않는다**. 본 폴더를 포함한 docs/ 전체는 현재 구현이 무엇이고 왜 그렇게 만들어졌는지를 기술하는 **구현 정합 정본(as-built)**이며 진행 상태 보고서가 아니다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_product_summary.md](./01_product_summary.md) | 무엇·누구·핵심 흐름 — 제품 한 장 요약(20화면) |
| [02_goals_scope.md](./02_goals_scope.md) | 목표·In 범위(구현된 13도메인)·**Out 범위**(범위 밖 항목의 유일한 등재처) |
| [03_personas_roles.md](./03_personas_roles.md) | 페르소나 3종(팀원·팀장·관리자)·접근 권한 4단계·하이브리드 RBAC |
| [04_domain_map.md](./04_domain_map.md) | 14 문서 도메인 지도·17 접두사 매핑·도메인 간 의존 관계 |
| [05_priorities_roadmap.md](./05_priorities_roadmap.md) | P0/P1/P2 분포·**잔여 작업 정본** |
| [06_design_decisions.md](./06_design_decisions.md) | 확정 의사결정 **D-01~D-29** 원문·무효화된 설계 |

## 고정 기준(전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 14개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) · **14 프로젝트(PRJ·PMB)** |
| 기능 접두사 | 17종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF · **PRJ · PMB**. 화면 코드 전용 접두사로 ADMIN·**PROJ**를 추가로 쓴다(기능 접두사가 아니다) |
| 기능 | **194개** — AUTH 10 · ONB 5 · DASH 5 · LOG 19 · QUICK 7 · WEEK 7 · BOARD 28 · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · TEAM 18 · NTF 12 · PRJ 10 · PMB 6 · **DOC 11 · MS 6** (정본 [../02_features/README.md](../02_features/README.md) · 우선순위 분포는 [05_priorities_roadmap.md](./05_priorities_roadmap.md)) |
| 화면 | **23본** — 라우트 20 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER). 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 화면 내 요소 | **27종** (정본 [../07_screen/README.md](../07_screen/README.md)) |
| 테이블 | **25개** + Supabase 관리 auth.users · 컬럼 **198** (정본 [../05_database/README.md](../05_database/README.md)) |
| enum | **16종 · 라벨 69** |
| RLS 정책 | **public 74 + storage.objects 3** |
| DB 함수 | **61종** · security definer **39** · 트리거 **42** |
| 마이그레이션 | **파일 64 · 적용 63버전**(2026-08-02 Phase 1 적용 직후) |
| 앱 호출 RPC | **29종** · Route Handler **16본** (정본 [../06_api/README.md](../06_api/README.md)) |
| 효율 지표 | **v6 3축** — 납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25 = 100 · 등급 A~D |
| Storage 버킷 | 정본 **1종** — task-files(비공개 · 10MB · mime 15종 · 60초 서명 URL) |
| realtime 등재 | **3종** — 태스크 · 알림 · 선후행 의존 |
| 알림 | kind **19종**(그룹 4) · 발화 트리거 11 · 스누즈 가능 4종 |
| 에러 코드 | **61종 · 13네임스페이스** (정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 우선순위 | P0(핵심 경로) · P1(실사용 보완) · P2(선택·후속) |

## 관련 문서

- [../README.md](../README.md) — 문서 지도·읽는 순서·전역 불변식
- [../02_features/README.md](../02_features/README.md) — 194개 기능 채번 정본
- [../08_tech_stack/README.md](../08_tech_stack/README.md) — 기술 스택
- [../09_glossary/README.md](../09_glossary/README.md) — 용어·에러코드·enum·ID 규약 사전
