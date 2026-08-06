# 09_glossary — 용어·코드 사전

> **대상**: DayLog 전 문서의 단일 참조점
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 버그리포트 축(0800~0820 · 1020) · 계정 계층(0840~0850 · 1030~1040) 반영: 에러 코드 **80종 15네임스페이스**(bug_report 8 신설 · team.not_sys_admin) · enum **17종/라벨 72**(bug_report_status) · 테이블 **32개** · 알림 kind **29종** · Storage 버킷 **3종**(bug-files) · 역할 축에 **시스템 관리자(sys_admin)** 추가
> **개정일**: 2026-08-02(2차) — 산출물 축(D-31 Phase 2) 반영: 에러 코드 **70종 14네임스페이스**(document 8 신설 · project 6 · link_cross_project 정제 등재) · enum **16종/라벨 69**(document_type · document_version_status · milestone_phase) · 테이블 29개 · 알림 kind 22종
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: 에러 코드 **61종 13네임스페이스**(project 5 신설 · board.link_cross_project 신설 · board.link_cross_team 폐지) · enum **13종/라벨 50**(project_status · project_role) · 테이블 25개 · 문서 도메인 14 · 기능 접두사 17종 · 알림 kind 19종
> **개정일**: 2026-08-01 — 에러 코드 56종·enum 11종/라벨 42·테이블 23개로 실측 갱신. 시간 축 축소와 입력 단위 분화 반영
> **원천**: [../README.md](../README.md)(고정 기준) · [../02_features](../02_features/README.md)(기능·에러 코드 원천) · [../05_database](../05_database/README.md)(스키마·enum) · .omc/handoffs/asbuilt/db_facts.md(라이브 실측 2026-08-01)

DayLog 설계 문서 전반에서 반복 인용되는 **도메인 용어 · 에러 코드 · enum/상태머신 · ID 규약 · 단위·시간 규칙**을 한곳에 모은 사전이다. 다른 문서가 용어·코드·식별자를 각자 정의하지 않고 본 폴더를 가리킬 수 있도록 정의는 여기서만 단일하게 유지한다. 값이 문서 간 어긋나면 본 사전이 정본이며, 특히 에러 코드는 [02_error_codes.md](./02_error_codes.md)가 유일 등재처다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_domain_terms.md](./01_domain_terms.md) | 도메인 용어 정의 — 슬롯·기록 항목·동시 진행·점유 분·투입 분·동시 진행 밀도·근무 window·효율 분모·**v6 3축 성분**·등급·마감 시각·**선후행 의존**·**승격 체인**·리딩 팀·읽기 확장·집계 함수·감사 로그·타임시트·**알림(코얼레싱·스누즈·재부상)** 등 8그룹 |
| [02_error_codes.md](./02_error_codes.md) | {namespace}.{snake_case} 에러 코드 **전수 정본 — 80종 · 15네임스페이스** + toApiError 판정 순서·호출부 정제 + HTTP 상태 규약 |
| [03_enums_state_machines.md](./03_enums_state_machines.md) | **enum 17종 전값(라벨 72)** + 주요 상태전이도(문서 버전 · **버그 제보** 상태머신 포함). notifications.kind는 enum이 아니라 text임을 명시 |
| [04_id_conventions.md](./04_id_conventions.md) | F-* / REQ-* / 화면 코드 / 에러 코드 / ADR / D / AC / 테이블 / 마이그레이션 ID 형식 · 접두사 19종 → 15 도메인 매핑 |
| [05_units_and_time.md](./05_units_and_time.md) | 단위(분·timestamptz) · **입력 단위 3축(기록 30분·설정 10분·마감 정시)** · 시간 축 규약(점유 분·투입 분) · 자율출근제 근무시간 · UTC 저장/사용자 시간대 표시 · 날짜 경계 · 크론 UTC 제약 |

## 고정 기준(전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 15개 |
| 기능 접두사 | 19종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF · PRJ · PMB · **DOC · MS**. 화면 코드 전용 접두사로 ADMIN·PROJ를 추가로 쓴다 |
| 기능 | 총수·접두사별 개수는 [../02_features](../02_features/README.md)가 확정한다 |
| 화면 | 25본 — 라우트 22 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER) |
| 테이블 | **32개** + Supabase 관리 auth.users (bug_reports · bug_report_attachments 신설 — 2026-08-06 라이브 실측) |
| enum | **17종 · 라벨 72** (정본 [03_enums_state_machines.md](./03_enums_state_machines.md)) |
| 에러 코드 | **80종 · 15네임스페이스** (정본 [02_error_codes.md](./02_error_codes.md)) |
| 알림 kind | **29종**(그룹 4 — PROJECT_* 2종은 팀·계정 그룹, **DOC_* 3종과 BUG_REPORT_* 3종은 이슈·댓글 그룹**) · 스누즈 가능 4종 |
| 알림 발화원 | **트리거 부착 12개**(함수 9종 — 한 함수가 여러 테이블·이벤트에 붙는다) + **RPC 본문 7종**(complete_onboarding · handover_user · assign_project_member · remove_project_member · request_document_review · review_document_version · **update_bug_report_status**) + **크론 4종**(service role 직접 INSERT — push_notification을 거치지 않는다). 2026-08-06 라이브 실측(pg_proc.prosrc의 push_notification 참조 + pg_trigger 부착 수) |
| Storage 버킷 | **라이브 3종** — task-files(10MB·15종) · project-docs(50MB·18종) · **bug-files(10MB·15종)**. 셋 다 비공개·60초 서명 URL |
| 역할 | **4단계 — 시스템 관리자(sys_admin) ⊃ 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)**(0860 · D-35). 프로젝트 역할(PM·PL·MEMBER·VIEWER)은 독립 축. **시스템 관리자는 운영 관리자 권한을 전부 포함**하며(`private.is_admin()` = `is_admin OR is_sys_admin`) 차이는 버그리포트 해결 처리 · 관리자 계정 관리 둘뿐이다. 두 판정 **컬럼**은 상호배타다(0840 — 데이터는 배타, 권한은 포함관계) |

위 표는 09_glossary가 확정하는 값과 타 폴더 정본을 인용하는 값이 섞여 있다. enum·에러 코드는 본 폴더가 정본이고, 기능·화면·테이블은 각 정본 문서를 가리킨다. **테이블 32개·Storage 3종·에러 80종·enum 17종·알림 kind 29종은 2026-08-06 라이브 실측값이며**(pg_type·pg_enum·storage.buckets 전수 조회 + daylog/src 전수 grep) [../README.md](../README.md)·[../CLAUDE.md](../CLAUDE.md)의 고정 기준과 같은 값으로 맞춘다.

## 이 사전의 원칙

- **중복 정의 금지** — 용어·코드·식별자의 정의는 본 폴더에만 둔다. 다른 문서는 정의를 다시 쓰지 않고 링크한다.
- **에러 코드는 여기서만 채번한다** — 도메인 기능 문서는 자기 도메인이 쓰는 코드를 등재하고, 전수·최종 등재는 [02_error_codes.md](./02_error_codes.md)가 판정한다.
- **TC/DATA/CT/E2E/UI/PROD 채번 체계는 두지 않는다** — 자동화 테스트 러너 없이 실브라우저 조작 + Supabase DB 행 대조로 검증하므로 테스트 케이스 전용 ID가 필요하지 않다.

## 관련 문서

- [../README.md](../README.md) — 고정 기준·전역 불변식
- [../02_features/README.md](../02_features/README.md) — 기능 채번 정본
- [../05_database/README.md](../05_database/README.md) — 스키마·제약·함수 정본
- [../06_api/02_errors.md](../06_api/02_errors.md) — API 에러 응답 규약(본 폴더의 미러)
