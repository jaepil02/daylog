# 09_glossary — 용어·코드 사전

> **대상**: DayLog 전 문서의 단일 참조점
> **작성일**: 2026-07-29
> **원천**: [../README.md](../README.md)(고정 기준) · [../02_features](../02_features/README.md)(기능·에러 코드 원천) · [../05_database](../05_database/README.md)(스키마·enum)

DayLog 설계 문서 전반에서 반복 인용되는 **도메인 용어 · 에러 코드 · enum/상태머신 · ID 규약 · 단위·시간 규칙**을 한곳에 모은 사전이다. 다른 문서가 용어·코드·식별자를 각자 정의하지 않고 본 폴더를 가리킬 수 있도록 정의는 여기서만 단일하게 유지한다. 값이 문서 간 어긋나면 본 사전이 정본이며, 특히 에러 코드는 [02_error_codes.md](./02_error_codes.md)가 유일 등재처다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_domain_terms.md](./01_domain_terms.md) | 도메인 용어 정의 — 슬롯·기록 항목·동시 진행·점유 분·투입 분·배분 투입 분·동시 진행 밀도·근무 window·효율 분모·6축 성분·등급·리딩 팀·읽기 확장·집계 함수·감사 로그·타임시트·**알림(코얼레싱·스누즈·재부상)** 등 8그룹 |
| [02_error_codes.md](./02_error_codes.md) | {namespace}.{snake_case} 에러 코드 **전수 정본 — 51종 · 12네임스페이스** + toApiError 판정 순서 + HTTP 상태 규약 |
| [03_enums_state_machines.md](./03_enums_state_machines.md) | **enum 10종 전값(라벨 38)** + 주요 상태전이도. notifications.kind는 enum이 아니라 text임을 명시 |
| [04_id_conventions.md](./04_id_conventions.md) | F-* / REQ-* / 화면 코드 / 에러 코드 / ADR / D / AC / 테이블 / 마이그레이션 ID 형식 · 접두사 15종 → 13 도메인 매핑 |
| [05_units_and_time.md](./05_units_and_time.md) | 단위(분·timestamptz) · 30분 슬롯 · 시간 축 규약(투입 분·점유 분·배분 투입 분·동시 진행 밀도) · 자율출근제 근무시간 · UTC 저장/사용자 시간대 표시 · 날짜 경계 · 크론 UTC 제약 |

## 고정 기준(전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 13개 |
| 기능 접두사 | 15종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF. 화면 코드 전용 접두사로 ADMIN을 추가로 쓴다 |
| 기능 | 152개 — AUTH 10 · ONB 5 · DASH 5 · LOG 19 · QUICK 7 · WEEK 7 · BOARD 20 · TASK 9 · AI 9 · EFF 9 · SET 8 · MAIL 6 · CMN 9 · TEAM 18 · NTF 11 |
| 화면 | 20본 — 라우트 17 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | **10종 · 라벨 38** (정본 [03_enums_state_machines.md](./03_enums_state_machines.md)) |
| 에러 코드 | **51종 · 12네임스페이스** (정본 [02_error_codes.md](./02_error_codes.md)) |
| 알림 kind | 17종(그룹 4) · 발화 트리거 11 · 스누즈 가능 4종 |
| Storage 버킷 | 정본 2종 — avatars(공개·5MB) · task-files(비공개·10MB·60초 서명 URL) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |

## 이 사전의 원칙

- **중복 정의 금지** — 용어·코드·식별자의 정의는 본 폴더에만 둔다. 다른 문서는 정의를 다시 쓰지 않고 링크한다.
- **에러 코드는 여기서만 채번한다** — 도메인 기능 문서는 자기 도메인이 쓰는 코드를 등재하고, 전수·최종 등재는 [02_error_codes.md](./02_error_codes.md)가 판정한다.
- **TC/DATA/CT/E2E/UI/PROD 채번 체계는 두지 않는다** — 자동화 테스트 러너 없이 실브라우저 조작 + Supabase DB 행 대조로 검증하므로 테스트 케이스 전용 ID가 필요하지 않다.

## 관련 문서

- [../README.md](../README.md) — 고정 기준·전역 불변식
- [../02_features/README.md](../02_features/README.md) — 기능 채번 정본
- [../05_database/README.md](../05_database/README.md) — 스키마·제약·함수 정본
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 폴더의 미러)
