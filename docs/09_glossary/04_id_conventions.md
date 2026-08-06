# ID·표기 규약

> **대상**: DayLog 전 문서·구현의 식별자·번호 체계
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 버그리포트·계정 계층 반영: 에러 코드 71 → **80종 15네임스페이스**(bug_report 8 신설 · team.not_sys_admin). 에러 코드 절의 수치가 2026-08-02 개정 3회분을 반영하지 못한 채 61종 · 13네임스페이스로 남아 있던 것을 함께 정정한다
> **개정일**: 2026-08-02(3차) — 체크리스트(Phase 3-W2) 반영: 기능 접두사 19 → **20종**(CHK) · 에러 코드 70 → **71종 14네임스페이스**(project.checklist_mismatch) · 화면 코드 25 → **26본**(PROJ-CHECKLIST)
> **개정일**: 2026-08-02(2차) — 산출물 도메인 신설 반영: 기능 접두사 17 → **19종**(DOC · MS) · 문서 도메인 14 → **15** · 에러 코드 **70종 14네임스페이스**(document 신설)
> **개정일**: 2026-08-02 — 프로젝트 도메인 신설 반영: 기능 접두사 15 → **17종**(PRJ · PMB) · 문서 도메인 13 → **14** · 화면 코드 접두사에 PROJ 추가 · 에러 코드 **61종 13네임스페이스**
> **개정일**: 2026-08-01 — 에러 코드 56종·테이블 23개·마이그레이션 51파일/58버전으로 실측 갱신. 기능 ID 개수는 재채번 중이라 정본 문서를 가리키는 서술로 바꿈
> **원천**: [../README.md](../README.md)(고정 기준·ID 규약) · [../CLAUDE.md](../CLAUDE.md)(작성 규약) · .omc/handoffs/asbuilt/master_numbering.md(채번 정본) · db_facts.md(라이브 실측 2026-08-01)

기능·요구사항·화면·에러·마이그레이션 식별자의 형식을 단일하게 규정한다. 문서 간 식별자가 어긋나지 않도록 본 규약이 정본이며, 새 ID는 각 소유 문서에서만 채번한다.

## ID 형식 요약

| 종류 | 형식 | 예 | 채번 정본 |
|------|------|-----|-----------|
| 기능 ID | F-{접두사}-NN | F-LOG-05 | [../02_features](../02_features/README.md)의 해당 도메인 파일 |
| 요구사항 ID | REQ-{접두사}-NN | REQ-QUICK-03 | [../03_requirements](../03_requirements/README.md)의 해당 도메인 파일 |
| 화면 코드 | {도메인}-{의미} | LOG-DAY | [../07_screen/README.md](../07_screen/README.md) |
| 에러 코드 | {namespace}.{snake_case} + HTTP 상태 | ai.daily_limit_exceeded | [02_error_codes.md](./02_error_codes.md) |
| 기술결정 | ADR-NN | ADR-02 | [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md) |
| 확정 의사결정 | D-NN | D-07 | [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) |
| 인수 기준 | AC-NN | AC-03 | [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md) |
| 테이블·컬럼 | snake_case | work_logs | [../05_database](../05_database/README.md) |
| 마이그레이션 | NNNN_{name}.sql(4자리) | 0600_notifications.sql | [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) |

각 ID는 **자기 정본 문서에서만** 채번한다. 타 폴더 문서는 참조만 하며, 정본 밖에서 새 번호를 만들지 않는다.

## 결번을 두지 않는다

이 프로젝트는 접두사별 01부터 연속 채번하며 번호를 건너뛰지 않는다. 다만 as-built 전환 과정에서 **폐지된 표면의 ID는 재사용하지 않는다** — 예를 들어 구 화면코드 BOARD-TODO·ADMIN-TEAMS, 구 에러 코드 team.timesheet_immutable·team.timesheet_superseded, 구 F-ID 체계의 개인 태스크 관련 항목은 현행 채번에 다시 등장하지 않는다.

**TC-*·DATA-*·CT-*·E2E-*·UI-*·PROD-* 채번 체계는 폐지됐다.** 자동화 테스트 러너를 두지 않고 실브라우저 조작 + Supabase DB 행 대조로 검증하므로(정본 [../README.md](../README.md)) 테스트 케이스 전용 ID 접두사가 필요하지 않다. 검증 방법과 절차의 정본은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)다.

## 기능 접두사(19종 → 15 문서 도메인)

기능 접두사는 19종이며 15개 문서 도메인으로 매핑된다.

| 번호 | 문서 도메인 | 기능 접두사 |
|:----:|-------------|------------|
| 01 | 인증·계정 발급·온보딩 | AUTH · ONB |
| 02 | 대시보드 | DASH |
| 03 | 업무기록 | LOG |
| 04 | 빠른기록 | QUICK |
| 05 | 주간 | WEEK |
| 06 | 보드·태스크 | BOARD · TASK |
| 07 | AI요약 | AI |
| 08 | 효율지표 | EFF |
| 09 | 설정 | SET |
| 10 | 메일 | MAIL |
| 11 | 공통 | CMN |
| 12 | 팀·권한 | TEAM |
| 13 | 알림 | NTF |
| 14 | 프로젝트 | PRJ · PMB |
| 15 | **산출물·마일스톤** | **DOC · MS** |

**접두사별 기능 수와 총수는 [../02_features](../02_features/README.md)가 확정한다.** 본 문서는 형식·매핑 규약만 규정하고 개수를 자체 인용하지 않는다 — 정본이 재채번 중일 때 파생 집계가 조용히 갈라지는 것을 막기 위해서다.

- **ADMIN·PROJ는 화면 코드 전용 접두사**이며 기능 접두사가 아니다. 직원 관리(ADMIN-USERS) 화면의 기능 본체는 AUTH·TEAM으로, 프로젝트 화면(PROJ-LIST·PROJ-DETAIL·PROJ-MEMBERS)의 기능 본체는 PRJ·PMB로, 산출물·마일스톤 화면(PROJ-DOCS·PROJ-MILESTONE)의 기능 본체는 **DOC·MS**로 채번한다.
- 문서 도메인 번호(14)와 기능 명세 파일 번호는 별개다 — 권한 매트릭스·정기작업·알림이 파일 번호를 추가로 차지한다. 기능 명세 폴더의 **파일 번호 17 이상은 쓰지 않는다**(프로젝트가 16을 받으며 종전 "16 이상 금지"가 2026-08-02에 개정됐다).

## 요구사항 ID(REQ-*)

- 형식은 REQ-{접두사}-NN이며 기능 도메인 접두사를 그대로 쓴다. **예외 1건** — 프로젝트 도메인은 기능 접두사가 PRJ·PMB 둘이지만 요구사항은 **REQ-PRJ 하나로만 채번**한다(REQ-PMB는 채번하지 않는다).
- 도메인에 속하지 않는 횡단 요구사항은 전용 접두사 3종을 쓴다.

| 접두사 | 범위 |
|--------|------|
| REQ-GLB | 전역 규칙 — 금지 사항·공통 요건·RLS 원칙 |
| REQ-NFR | 비기능 — 성능·접근성·보안 |
| REQ-TEC | 기술·운영 — 마이그레이션 형상·배포·환경변수 |

기능 명세 폴더의 **파일 번호 19 이상은 쓰지 않는다**. 요구사항 ID는 기능 ID와 추적된다. 총수는 [../03_requirements](../03_requirements/README.md)가 확정하며 추적 관계는 [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md)가 정본이다.

## 화면 코드

- 형식은 {도메인}-{의미}다. 끝은 순번이 아니라 **의미형 토큰**을 쓴다(LOG-DAY · QUICK-MODAL · NOTIF-LIST). 단일 웹 앱이므로 앱 접두사를 두지 않는다.
- 총 **20본**이다 — 라우트 실화면 17 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER).
- 화면 코드는 **논리 단위**이며 물리 라우트와 1:1이 아니다 — 주간 히트맵은 LOG-DAY 내 뷰 토글로 흡수되고(구 WEEK-HEATMAP 폐지), /timetable/week · /board/[id]는 리다이렉트 스텁이라 화면이 아니다.
- 화면 코드가 없는 화면 내 요소 **13종**: SlotEditDialog · WorkScheduleDialog · LeaveDialog · TaskCreateDialog · 이슈 스레드 섹션 · 댓글 섹션 · 첨부 섹션 · 태스크 이력 섹션 · 좌측 2depth 네비 · 모바일 드로어 · MetricDialog · TimesheetDayDialog · AdminUserDialogs.
- 화면 코드 접두사는 기능 접두사 17종 + 화면 전용 **ADMIN·PROJ** 2종이다. PROJ는 기능 접두사가 아니다 — 프로젝트 도메인의 기능 접두사는 PRJ·PMB이고 화면 코드만 PROJ-*를 쓴다.
- **폐지된 화면코드**: BOARD-TODO(라우트·네비·죽은 참조 전부 없음) · ADMIN-TEAMS(API Route Handler만 남고 페이지 라우트 없음 — 기능은 TEAM-MAIN admin 분기·TEAM-TIMESHEET 팀 셀렉트로 흡수) · WEEK-HEATMAP(LOG-DAY 내 뷰로 통합). 이 셋은 현행 화면 인벤토리에 다시 채번하지 않는다.

## 에러 코드

- 형식은 {namespace}.{snake_case} + HTTP 상태다. 네임스페이스 부분은 **소문자**이며 기능 접두사(대문자)와 표기가 다르다.
- 전수·유일 등재는 [02_error_codes.md](./02_error_codes.md)이며 **80종 · 15네임스페이스**다: auth · common · cron · team · task · log · board · mail · ai · settings · onb · efficiency · project · document · **bug_report**. 앱 소스 grep 기준은 **79종 · 14네임스페이스**이며, DB 함수 RAISE로만 존재하는 1종(efficiency.invalid_period)을 더한 값이 전수다. **폐지된 board.link_cross_team은 발화 지점이 없어 세지 않는다**(2026-08-02 앱 매핑에서도 리터럴이 제거됐다).
- **link 전용 네임스페이스를 두지 않는다** — 간트 선후행 의존관계 5종은 board 네임스페이스로 채번한다(board.link_*). 링크는 보드 도메인의 표면이라 축이 같다.
- **타임시트 전용 네임스페이스를 두지 않는다** — TEAM-TIMESHEET는 조회 전용 화면으로 축소돼 확정 관련 에러가 없다.
- **quick 전용 네임스페이스를 두지 않는다** — 빠른 기록의 30분 경계 자동 루프가 폐지되면서 슬롯 형식 위반은 log 네임스페이스를 그대로 쓴다.
- 도메인 기능 문서는 자기 도메인이 쓰는 코드를 등재하고, 최종 등재·채번은 사전이 판정한다.

## 테이블·컬럼

- snake_case를 쓴다. **23개 테이블** + Supabase 관리 auth.users다(2026-08-01 라이브 실측 — task_links 신설).
- created_at·updated_at은 timestamptz NOT NULL DEFAULT now()이며 updated_at은 트리거가 갱신한다. append-only 테이블(ai_usage_logs · mail_logs · task_activities · team_access_logs · task_comments · notifications)과 holidays는 이 규칙에서 각자 성격에 맞는 컬럼만 갖는다.
- PK는 별도 표기가 없으면 uuid 기본값 생성이다. 1:1 확장 테이블(profiles · notification_settings · mail_settings)은 auth.users.id를 공유 PK로 쓰고, 복합 PK는 team_members(team_id, user_id) · daily_work_schedules(user_id, work_date)다. app_settings는 단일 행 강제다.
- 복합 FK 대상 키로 UNIQUE (user_id, id)를 두는 테이블이 있다(work_logs · tasks) — 교차 소유자 참조를 FK 수준에서 차단하기 위한 것이며 중복 PK가 아니다.

## 마이그레이션

- 경로는 **db_migration/**, 파일명은 **NNNN_{name}.sql** 4자리 번호다. 실행 순서는 번호로 읽는다.
- 파일 **51개**가 적용 버전 **58건**으로 구성된다(2026-08-01 실측) — 파일 51개는 전부 적용돼 있고 **파일이 없는 적용이 7건**이며, 그중 4건은 파일명 앞 번호가 벗겨진 채 등록돼 있다. 상세 매핑은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)가 정본이다.
- **적용 순서의 정본은 파일명 사전순이 아니라 적용 이력이다.** 0640이 0900 시드가 참조하는 컬럼을 삭제하므로 사전순으로 재생하면 시드가 깨진다.
- 스키마 변경은 마이그레이션 파일로만 한다. 대시보드 직접 수정은 형상 관리 밖에 놓인다.
- enum 생성은 멱등하게 작성한다 — 타입 생성 구문이 존재 여부 옵션을 지원하지 않으므로 조건 블록으로 감싼다.

## 기타 식별자

| 종류 | 형식 | 비고 |
|------|------|------|
| 확정 의사결정 | D-NN | 제품 차원 결정. 기술결정(ADR)과 번호 축이 다르다. 채번 정본은 [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) |
| 기술결정 | ADR-NN | 아키텍처 문서가 채번한다 |
| 인수 기준 | AC-NN | 완료 기준. 정본은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md) |
| Storage 버킷 | 소문자 복수형(또는 하이픈 연결) | **라이브 1종** — task-files(비공개 · 10MB · 허용 MIME 15종 · 60초 서명 URL · 경로 {task_id}/{uuid}_{file_name}). avatars와 task-attachments 버킷 행은 db_migration/0640에서 삭제됐고 avatars 정책 4종도 함께 사라졌다(2026-08-01 라이브 storage.buckets 실측). 전 문서 고정 기준의 "정본 2종" 표기는 이 값으로 맞춰야 한다 — 조정은 [../README.md](../README.md) 소유자가 수행한다 |

## 관련 문서

- [02_error_codes.md](./02_error_codes.md) — 에러 코드 전수 정본
- [../02_features/README.md](../02_features/README.md) — 기능 ID 채번 정본
- [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md) — REQ ↔ 기능 ↔ 화면 ↔ 테이블 추적
- [../07_screen/README.md](../07_screen/README.md) — 20화면 인벤토리
- [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) — 마이그레이션 번호·시드 정본
