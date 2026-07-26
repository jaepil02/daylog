# 01_overview — 제품 개요

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(3단계 RBAC·업무 할당·계획 뷰)을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — D-18 신설에 따라 확정 의사결정 18건 · 에러 코드 72종으로 갱신
> **원천**: [../../feature-list.md](../../feature-list.md)(기능 범위 원천) · [../../0724_meet.md](../../0724_meet.md)(미팅 요구 13항) · 사용자 확정 의사결정 18건(2026-07-25 15건 + 2026-07-26 3건 — 정본 [06_design_decisions.md](./06_design_decisions.md))

신규 합류자와 평가자가 가장 먼저 읽는 폴더다. 제품이 무엇이고 누구를 위한 것이며 어떤 기능을 어떤 순서로 만드는지 맥락을 잡는다. 여기서 맥락을 잡은 뒤 [02_features](../02_features/README.md) → [03_requirements](../03_requirements/README.md) → [04_architecture](../04_architecture/README.md) 순으로 넘어간다.

DayLog는 **구현 착수 전**이다. 본 폴더를 포함한 docs/ 전체는 앞으로 만들 것을 규정하는 설계 정본이며 진행 상태 보고서가 아니다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_product_summary.md](./01_product_summary.md) | 무엇·누구·핵심 흐름 — 제품 한 장 요약(22화면) |
| [02_goals_scope.md](./02_goals_scope.md) | 목표·완료 기준 11항목·In 범위·**Out 범위**(범위 밖 항목의 유일한 등재처) |
| [03_personas_roles.md](./03_personas_roles.md) | 페르소나 3종(팀원·팀장·관리자)·접근 권한 4단계·하이브리드 RBAC |
| [04_domain_map.md](./04_domain_map.md) | 12 문서 도메인 지도·14 접두사 매핑·도메인 간 의존 관계 |
| [05_priorities_roadmap.md](./05_priorities_roadmap.md) | P0/P1/P2 정의·도메인×우선순위 기능 ID 표·구현 순서 로드맵 S1~S7 |
| [06_design_decisions.md](./06_design_decisions.md) | 확정 의사결정 18건(D-01~D-18) 원문·미팅 요구 13항 반영 위치·무효화된 설계 |

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 12개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한·타임시트(TEAM) |
| 기능 접두사 | 14종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM. 화면 코드 전용 접두사로 ADMIN을 추가로 쓴다(기능 접두사가 아니다) |
| 기능 | 150개 — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 (정본 [../02_features/README.md](../02_features/README.md)) |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | 10종 |
| Storage 버킷 | 2종 — avatars(공개 읽기) · task-files(비공개 · 서명 URL) |
| 에러 코드 | 72종 · 13도메인 (정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |
| 완료 기준 | 11항목 (AC-01~11 — 정본 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)) |

## 관련 문서

- [../README.md](../README.md) — 문서 지도·읽는 순서·전역 불변식
- [../02_features/README.md](../02_features/README.md) — 150개 기능 채번 정본
- [../08_tech_stack/README.md](../08_tech_stack/README.md) — 기술 스택
- [../09_glossary/README.md](../09_glossary/README.md) — 용어·에러코드·enum·ID 규약 사전
