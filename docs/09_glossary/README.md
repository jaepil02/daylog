# 09_glossary — 용어·코드 사전

> **대상**: DayLog 전 문서의 단일 참조점
> **작성일**: 2026-07-25
> **원천**: [../02_features](../02_features/README.md)(기능·에러 코드 원천) · [../05_database](../05_database/README.md)(스키마·enum) · 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md))
> **개정일**: 2026-07-26 — 파일 목차의 배분 분·5축 표기를 동시 진행 시간 축·6축으로 교체(D-17)

DayLog 설계 문서 전반에서 반복 인용되는 **도메인 용어 · 에러 코드 · enum/상태머신 · ID 규약 · 단위·시간 규칙**을 한곳에 모은 사전이다. 다른 문서가 용어·코드·식별자를 각자 정의하지 않고 본 폴더를 가리킬 수 있도록 정의는 여기서만 단일하게 유지한다. 값이 문서 간 어긋나면 본 사전이 정본이며, 특히 에러 코드는 [02_error_codes.md](./02_error_codes.md)가 유일 등재처다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_domain_terms.md](./01_domain_terms.md) | 도메인 용어 정의 — 슬롯·기록 항목·동시 진행·점유 분·투입 분·동시 진행 밀도·근무 window·효율 분모·6축 성분·등급·리딩 팀·읽기 확장·집계 함수·감사 로그·타임시트 등 7그룹 |
| [02_error_codes.md](./02_error_codes.md) | {domain}.{snake_case} 에러 코드 **전수 정본 — 72종 · 13도메인** + HTTP 상태 규약 |
| [03_enums_state_machines.md](./03_enums_state_machines.md) | **enum 10종 전값** + 주요 상태전이도 |
| [04_id_conventions.md](./04_id_conventions.md) | F-* / REQ-* / 화면 코드 / 에러 코드 / ADR / AC / 테이블 / 마이그레이션 ID 형식 · 접두사 14종 → 12 도메인 매핑 |
| [05_units_and_time.md](./05_units_and_time.md) | 단위(분·timestamptz) · 30분 슬롯 · 시간 축 규약(투입 분·점유 분·동시 진행 밀도) · 자율출근제 근무시간 · UTC 저장/사용자 시간대 표시 · 날짜 경계 · 크론 UTC 제약 |

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 12개 |
| 기능 접두사 | 14종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM. 화면 코드 전용 접두사로 ADMIN을 추가로 쓴다 |
| 기능 | 150개 — P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | **10종** (정본 [03_enums_state_machines.md](./03_enums_state_machines.md)) |
| 에러 코드 | **72종 · 13도메인** (정본 [02_error_codes.md](./02_error_codes.md)) |
| Storage 버킷 | 2종 — avatars(공개 읽기) · task-files(비공개 · 서명 URL) |
| 역할 | 3단계 — 관리자 ⊃ 팀장 ⊃ 팀원 |
| 우선순위 | P0(핵심 경로) · P1(실사용 보완) · P2(선택·후속) |
| 완료 기준 | 11항목 (AC-01~11) |

## 이 사전의 원칙

- **중복 정의 금지** — 용어·코드·식별자의 정의는 본 폴더에만 둔다. 다른 문서는 정의를 다시 쓰지 않고 링크한다.
- **결번을 두지 않는다** — 신규 프로젝트라 폐기된 ID가 없다. 접두사별 01부터 연속 채번한다.
- **에러 코드는 여기서만 채번한다** — 도메인 기능 문서는 자기 도메인이 쓰는 코드를 등재하고, 전수·최종 등재는 [02_error_codes.md](./02_error_codes.md)가 판정한다.

## 관련 문서

- [../README.md](../README.md) — 고정 기준·전역 불변식
- [../02_features/README.md](../02_features/README.md) — 기능 채번 정본
- [../05_database/README.md](../05_database/README.md) — 스키마·제약·함수 정본
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 폴더의 미러)
