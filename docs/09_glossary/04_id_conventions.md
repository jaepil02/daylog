# ID·표기 규약

> **대상**: DayLog 전 문서·구현의 식별자·번호 체계
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 기능 150·에러 71종·테이블 22·Storage 버킷 2종·화면 내 요소 10종·D-16 반영(결정0726)
> **개정일**: 2026-07-26 — 화면 내 요소 표기를 좌측 2depth 네비게이션 바로 정합
> **원천**: [../README.md](../README.md)(ID 규약) · [../02_features/README.md](../02_features/README.md)(기능 채번 정본) · 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md))

기능·요구사항·화면·에러·마이그레이션 식별자의 형식을 단일하게 규정한다. 문서 간 식별자가 어긋나지 않도록 본 규약이 정본이며, 새 ID는 각 소유 문서에서만 채번한다.

## ID 형식 요약

| 종류 | 형식 | 예 | 채번 정본 |
|------|------|-----|-----------|
| 기능 ID | F-{접두사}-NN | F-LOG-05 | [../02_features](../02_features/README.md)의 해당 도메인 파일 |
| 요구사항 ID | REQ-{접두사}-NN | REQ-QUICK-03 | [../03_requirements](../03_requirements/README.md)의 해당 도메인 파일 |
| 화면 코드 | {도메인}-{의미} | LOG-DAY | [../07_screen/README.md](../07_screen/README.md) |
| 에러 코드 | {domain}.{snake_case} + HTTP 상태 | ai.daily_limit_exceeded | [02_error_codes.md](./02_error_codes.md) |
| 기술결정 | ADR-NN | ADR-02 | [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md) |
| 확정 의사결정 | D-NN (01~16) | D-07 | [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) |
| 인수 기준 | AC-NN (01~11) | AC-03 | [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md) |
| 테이블·컬럼 | snake_case | work_logs | [../05_database](../05_database/README.md) |
| 마이그레이션 | NNNN_{name}.sql (4자리) | 0030_work_logs.sql | [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) |

각 ID는 **자기 정본 문서에서만** 채번한다. 타 폴더 문서는 참조만 하며, 정본 밖에서 새 번호를 만들지 않는다.

## 결번을 두지 않는다

**이 프로젝트는 결번 ID를 두지 않는다.** 신규 프로젝트라 폐기된 ID가 없기 때문이다.

| 상황 | 처리 |
|------|------|
| 접두사별 채번 | 01부터 연속 채번하며 번호를 건너뛰지 않는다 |
| reference 문서군의 접두사(LAND · CHAT · POST · NOTI · PROJ · REPORT) | **애초에 채번하지 않는다** — 결번이 아니라 **미사용**이다. 접두사 수 14종에도 넣지 않는다 |
| 설계 과정에서 채택하지 않은 안 | 번호를 부여하기 전에 배제됐다. 폐기 번호가 생기지 않는다 |

"결번"과 "미사용"의 구분이 중요하다 — 결번은 한때 쓰였다가 폐기돼 **재사용을 금지해야 하는** 번호이고, 미사용은 처음부터 존재하지 않은 번호다. 이 프로젝트에는 전자가 없다. 따라서 영구 결번 목록도 두지 않으며, 향후 ID를 폐기하는 변경이 생기면 그때 이 절에 결번 목록을 신설한다.

## 기능 접두사 (14종 → 12 문서 도메인)

기능 접두사는 14종이며 12개 문서 도메인으로 매핑된다.

| 번호 | 문서 도메인 | 기능 접두사 | 기능 수 |
|:----:|-------------|------------|:-------:|
| 01 | 인증·계정 발급·온보딩 | AUTH · ONB | 16 |
| 02 | 대시보드 | DASH | 6 |
| 03 | 업무기록 | LOG | 17 |
| 04 | 빠른기록 | QUICK | 9 |
| 05 | 주간 | WEEK | 5 |
| 06 | 보드·태스크 | BOARD · TASK | 26 |
| 07 | AI요약 | AI | 11 |
| 08 | 효율지표 | EFF | 11 |
| 09 | 설정 | SET | 11 |
| 10 | 메일 | MAIL | 9 |
| 11 | 공통 | CMN | 11 |
| 12 | 팀·권한·타임시트 | TEAM | 18 |

접두사별 기능 수: AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 = **150**.

- **ADMIN은 화면 코드 전용 접두사**이며 기능 접두사가 아니다. 직원 관리(ADMIN-USERS)·전사 팀 관리(ADMIN-TEAMS) 화면의 기능 본체는 각각 AUTH·TEAM으로 채번한다 — 화면 코드에 AUTH를 쓰면 인증 플로우 화면과 섞여 인벤토리 가독성이 떨어진다.
- 문서 도메인 번호(12)와 기능 명세 파일 번호(14)는 별개다 — 권한 매트릭스·정기작업이 파일 번호 12·13을 선점했다. 기능 명세 폴더의 **파일 번호 15 이상은 쓰지 않는다**.

## 요구사항 ID (REQ-*)

- 형식은 REQ-{접두사}-NN이며 기능 도메인 접두사 14종을 그대로 쓴다.
- 도메인에 속하지 않는 횡단 요구사항은 전용 접두사 3종을 쓴다.

| 접두사 | 범위 |
|--------|------|
| REQ-GLB | 전역 규칙 — 금지 사항·공통 요건·RLS 원칙 |
| REQ-NFR | 비기능 — 성능·접근성·보안 |
| REQ-TEC | 기술·운영 — 마이그레이션 형상·배포·환경변수 |

요구사항 ID는 기능 ID와 추적된다. 총수는 [../03_requirements](../03_requirements/README.md)가 확정하며 추적 관계는 [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md)가 정본이다.

## 화면 코드

- 형식은 {도메인}-{의미}다. 끝은 순번이 아니라 **의미형 토큰**을 쓴다(LOG-DAY · QUICK-MODAL · BOARD-KANBAN). 단일 웹 앱이므로 앱 접두사를 두지 않는다.
- 총 **22본**이다. 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.
- 화면 코드는 **논리 단위**이며 물리 라우트와 1:1이 아니다 — BOARD-KANBAN·BOARD-TODO·BOARD-GANTT·BOARD-WBS는 /board 허브의 4탭으로 공존한다.
- 화면 코드가 없는 화면 내 요소 **10종**: 기록 작성·수정 모달, 휴가 등록 다이얼로그, 근무시간 설정 다이얼로그, 태스크 생성 모달, 이슈 스레드, **태스크 댓글 섹션**, **첨부파일 섹션**, 태스크 이력 섹션, 좌측 2depth 네비게이션 바, 모바일 드로어. 신규 2종은 TASK-DETAIL 본문에 흡수되므로 **화면 총수는 22본 그대로다**.
- 화면 코드 접두사는 기능 접두사 14종 + 화면 전용 ADMIN이다.

## 에러 코드

- 형식은 {domain}.{snake_case} + HTTP 상태다. 도메인 부분은 **소문자**이며 기능 접두사(대문자)와 표기가 다르다 — 둘을 시각적으로 구분하기 위해서다.
- 전수·유일 등재는 [02_error_codes.md](./02_error_codes.md)이며 **72종 · 13 네임스페이스**다: common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team.
- **타임시트 전용 네임스페이스를 두지 않는다** — 타임시트는 TEAM 도메인 소속이므로 team.* 로 흡수한다.
- 도메인 기능 문서는 자기 도메인이 쓰는 코드를 등재하고, 최종 등재·채번은 사전이 판정한다. 여러 도메인이 공유하는 코드(common.* · team.not_admin 등)는 사용처 문서마다 반복 등재하되 정의는 하나다.

## 테이블·컬럼

- snake_case를 쓴다. **22개 테이블** + Supabase 관리 auth.users다.
- 명명은 reference/db_migration을 승계한다(D-05) — work_logs.logged_at · leaves · categories · calc_efficiency 등. 원천 문서의 다른 표기(time_logs · slot_start · vacations)는 쓰지 않는다.
- created_at·updated_at은 timestamptz NOT NULL DEFAULT now()이며 updated_at은 트리거가 갱신한다. append-only 테이블(ai_usage_logs · mail_logs · task_activities · team_access_logs)과 holidays는 생성 시각만 갖는다.
- PK는 별도 표기가 없으면 uuid 기본값 생성이다. 1:1 확장 테이블(profiles · notification_settings · mail_settings)은 auth.users.id를 공유 PK로 쓰고, 복합 PK는 team_members(team_id, user_id) · daily_work_schedules(user_id, work_date)다. app_settings는 단일 행 강제다.
- 복합 FK 대상 키로 UNIQUE (user_id, id)를 두는 테이블이 있다(work_logs · tasks) — 교차 소유자 참조를 FK 수준에서 차단하기 위한 것이며 중복 PK가 아니다.

## 마이그레이션

- 경로는 **supabase/migrations/**, 파일명은 **NNNN_{name}.sql** 4자리 번호다(D-15). 실행 순서는 번호로 읽는다.
- 번호는 도메인별로 구간을 나눠 부여하고 사이에 여유를 둔다 — 나중에 같은 도메인의 마이그레이션을 끼워 넣을 때 뒤 번호를 밀지 않기 위해서다.
- 스키마 변경은 마이그레이션 파일로만 한다. 개별 번호·파일명·내용의 정본은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)다.
- enum 생성은 멱등하게 작성한다 — 타입 생성 구문이 존재 여부 옵션을 지원하지 않으므로 조건 블록으로 감싼다.

## 기타 식별자

| 종류 | 형식 | 비고 |
|------|------|------|
| 확정 의사결정 | D-01 ~ D-16 | 제품 차원 결정. 기술결정(ADR)과 번호 축이 다르다. D-01~15는 2026-07-25, D-16은 2026-07-26 확정이다 |
| 기술결정 | ADR-NN | 아키텍처 문서가 채번한다 |
| 인수 기준 | AC-01 ~ AC-11 | 완료 기준 11항목. 번호가 고정이며 늘어나지 않는다 |
| 로드맵 단계 | S1 ~ S7 | 구현 순서 단계. [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)가 정본 |
| Storage 버킷 | 소문자 복수형(또는 하이픈 연결) | **2종** — avatars(공개 읽기 · 경로 {user_id}/{filename}) · **task-files**(비공개 · 경로 {task_id}/{uuid}_{file_name}). 두 버킷 모두 **첫 세그먼트가 권한 판정 축**이다 |

## 관련 문서

- [02_error_codes.md](./02_error_codes.md) — 에러 코드 전수 정본
- [../02_features/README.md](../02_features/README.md) — 기능 ID 채번 정본
- [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md) — REQ ↔ 기능 ↔ 화면 ↔ 테이블 추적
- [../07_screen/README.md](../07_screen/README.md) — 22화면 인벤토리
- [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) — 마이그레이션 번호·시드 정본
