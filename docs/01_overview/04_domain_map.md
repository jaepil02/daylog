# 도메인 지도

> **대상**: 전 개발·신규 합류자
> **작성일**: 2026-07-25
> **원천**: [../README.md](../README.md)(고정 기준) · [../02_features/README.md](../02_features/README.md)(기능 채번 정본) · 확정 의사결정 18건([06_design_decisions.md](./06_design_decisions.md))
> **개정일**: 2026-07-26 — LOG↔BOARD 시간 산출을 투입 분으로, 효율을 6축(공수 소화율 추가)으로 교체(D-17)

DayLog를 12개 문서 도메인으로 나누고 각 도메인의 기능 접두사·화면·의존 관계를 정리한다. 도메인 경계가 곧 문서 소유권 경계이며, 기능 ID의 채번은 각 도메인 파일에서만 수행한다.

## 12개 문서 도메인

| # | 도메인명 | 접두사 | 기능 수 | 화면 코드 | 기능 명세 파일 |
|---|----------|--------|:-------:|-----------|----------------|
| 01 | 인증·계정 발급·온보딩 | AUTH · ONB | 16 | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP · ADMIN-USERS | [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) |
| 02 | 대시보드 | DASH | 6 | DASH-HOME | [../02_features/02_dashboard.md](../02_features/02_dashboard.md) |
| 03 | 업무기록 | LOG | 17 | LOG-DAY | [../02_features/03_worklog.md](../02_features/03_worklog.md) |
| 04 | 빠른기록 | QUICK | 9 | QUICK-MODAL | [../02_features/04_quick_record.md](../02_features/04_quick_record.md) |
| 05 | 주간 | WEEK | 5 | WEEK-HEATMAP | [../02_features/05_weekly.md](../02_features/05_weekly.md) |
| 06 | 보드·태스크 | BOARD · TASK | 26 | BOARD-KANBAN · BOARD-TODO · BOARD-GANTT · BOARD-WBS · TASK-DETAIL | [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) |
| 07 | AI요약 | AI | 11 | AI-SUMMARY | [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md) |
| 08 | 효율지표 | EFF | 11 | EFF-STATS | [../02_features/08_efficiency.md](../02_features/08_efficiency.md) |
| 09 | 설정 | SET | 11 | SET-MAIN | [../02_features/09_settings.md](../02_features/09_settings.md) |
| 10 | 메일 | MAIL | 9 | (SET-MAIN 내 섹션) | [../02_features/10_mail.md](../02_features/10_mail.md) |
| 11 | 공통 | CMN | 11 | (전 화면 공통) | [../02_features/11_common.md](../02_features/11_common.md) |
| 12 | 팀·권한·타임시트 | TEAM | 18 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET · ADMIN-TEAMS | [../02_features/14_team.md](../02_features/14_team.md) |

합계: 기능 접두사 **14종** · 기능 **150개** · 화면 **22본**.

- 문서 도메인 번호(12)와 기능 명세 파일 번호(14)는 별개다 — 권한 매트릭스·정기작업이 파일 번호 12·13을 선점했다.
- 화면 코드 전용 접두사 **ADMIN**(ADMIN-USERS · ADMIN-TEAMS)은 기능 접두사가 아니다. 두 화면의 기능 본체는 각각 AUTH·TEAM 접두사로 채번한다.
- 권한 매트릭스([../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md))와 정기작업([../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md))은 접두사를 갖지 않는 횡단 문서다 — 다른 도메인이 채번한 기능을 관점만 바꿔 정리한다.

## 기능 접두사 × 도메인 매핑

| 접두사 | 기능 수 | 도메인 |
|--------|:-------:|--------|
| AUTH | 12 | 01 인증·계정 발급·온보딩 |
| ONB | 4 | 01 인증·계정 발급·온보딩 |
| DASH | 6 | 02 대시보드 |
| LOG | 17 | 03 업무기록 |
| QUICK | 9 | 04 빠른기록 |
| WEEK | 5 | 05 주간 |
| BOARD | 17 | 06 보드·태스크 |
| TASK | 9 | 06 보드·태스크 |
| AI | 11 | 07 AI요약 |
| EFF | 11 | 08 효율지표 |
| SET | 11 | 09 설정 |
| MAIL | 9 | 10 메일 |
| CMN | 11 | 11 공통 |
| TEAM | 18 | 12 팀·권한·타임시트 |
| **합계** | **150** | |

접두사별로 01부터 연속 채번하며 **결번을 만들지 않는다** — 신규 프로젝트라 폐기된 ID가 없다. 상세는 [../09_glossary/04_id_conventions.md](../09_glossary/04_id_conventions.md)를 따른다.

## 도메인 간 의존 관계

```mermaid
flowchart TD
    AUTH["01 인증·계정 발급·온보딩<br/>AUTH · ONB"]
    TEAM["12 팀·권한·타임시트<br/>TEAM"]

    subgraph core["기록 코어"]
        LOG["03 업무기록<br/>LOG"]
        QUICK["04 빠른기록<br/>QUICK"]
    end

    subgraph derived["기록 파생"]
        DASH["02 대시보드<br/>DASH"]
        WEEK["05 주간<br/>WEEK"]
        AI["07 AI 요약<br/>AI"]
        EFF["08 효율지표<br/>EFF"]
    end

    BOARD["06 보드·태스크<br/>BOARD · TASK"]
    SET["09 설정<br/>SET"]
    MAIL["10 메일<br/>MAIL"]
    CMN["11 공통<br/>CMN"]

    AUTH -->|"발급·수락·최초 확인 후 진입"| core
    AUTH --> BOARD
    AUTH --> SET
    AUTH -->|"발급 시 팀·역할 원자 시드"| TEAM

    TEAM -->|"할당·난이도·제한 시간"| BOARD
    TEAM -->|"팀원 효율 조회(집계 함수)"| EFF
    TEAM -->|"팀 집계 드릴다운<br/>메모 미유출 · 감사 기록"| LOG

    QUICK <-->|"30분 경계 기록·누락 구간"| LOG
    LOG <-->|"work_log_entries.task_id 연결"| BOARD
    LOG -->|"당일 집계"| DASH
    LOG -->|"기간 단일 범위 조회"| WEEK
    LOG -->|"기록 원문을 요약 입력으로"| AI
    LOG -->|"기록 충실도·업무 집중 비중"| EFF
    BOARD -->|"계획 이행률·납기 준수율·공수 정확도"| EFF
    EFF -->|"리포트 본문 재사용"| MAIL

    LOG -->|"기간 집계 스냅샷"| TEAM
    LOG -->|"미기록 슬롯 → 리마인더 대상"| MAIL

    SET -->|"알림 주기·제외 시간대"| QUICK
    SET -->|"수신·정기 발송 토글"| MAIL
    SET -->|"카테고리 · 회사 근무 정책"| LOG
    SET -->|"등급 컷오프"| EFF

    CMN -.->|"레이아웃·네비·시간대·빈 상태·오류"| core
    CMN -.-> derived
    CMN -.-> BOARD
    CMN -.-> TEAM
```

핵심 의존 흐름:

- **AUTH → TEAM**: 계정 발급 시 관리자가 팀·역할을 지정하고 서버가 원자 시드한다. 팀 미배정 신규 사용자는 정상 경로에서 발생하지 않는다.
- **QUICK ↔ LOG**: 30분 경계 감지·누락 구간 큐가 빠른 기록을 띄우고, 저장은 LOG의 슬롯 원장(work_logs + work_log_entries)에 upsert된다. 두 도메인은 같은 원장을 공유하며 화면만 다르다.
- **LOG ↔ BOARD**: 기록 항목이 태스크에 연결되면(work_log_entries.task_id) 그 태스크의 실투입 시간이 **투입 분 합**(그 태스크가 놓인 슬롯 수 × 30)으로 산출된다. 같은 슬롯에 같은 태스크를 중복 연결하는 것은 부분 UNIQUE가 막는다.
- **LOG + BOARD → EFF**: 효율 6축 중 기록 충실도·업무 집중 비중은 LOG가, 계획 이행률·납기 준수율·공수 정확도·**공수 소화율**은 BOARD가 입력을 댄다 — 다만 공수 소화율의 분모인 점유 분은 LOG의 기록 슬롯 수에서 나오므로 이 성분만 두 도메인을 함께 쓴다. **분모(근무 window)는 단일 정본**이며 효율·대시보드 기록률·주간 히트맵·미기록 리마인더 대상 판정·메일 리포트 기록률·빠른 기록 질의 대상 판정 여섯 소비처가 참조만 하고 재정의하지 않는다.
- **TEAM → LOG·EFF**: 팀장·관리자의 팀원 조회는 RLS 행 확장이 아니라 security definer 집계 함수를 통과한다 — 반환 타입에 메모가 없고 호출은 감사 행을 남긴다.
- **LOG → TEAM**: 타임시트는 대상자·기간의 기록 집계(카테고리별·태스크별 투입 분 + 일자별 점유 분·동시 진행 밀도)를 스냅샷으로 확정한다. 확정본은 불변이며 재확정은 대체 마킹 + 새 행이다.
- **SET → 전역**: 알림 주기·제외 시간대·카테고리·회사 근무 정책·등급 컷오프가 설정에서 나와 기록·효율·메일 판정에 들어간다. 설정 변경이 곧 분모·산식 파라미터 변경이다.
- **CMN → 전 화면**: 레이아웃·2depth 네비·페이지네이션·빈 상태/오류/로딩·시간대 변환이 전 도메인을 횡단한다.

## 관련 문서

- [../02_features/README.md](../02_features/README.md) — 도메인별 기능 목록·채번 정본
- [../05_database/README.md](../05_database/README.md) — 22개 테이블 스키마
- [05_priorities_roadmap.md](./05_priorities_roadmap.md) — 도메인별 우선순위·구현 순서
- [../09_glossary/04_id_conventions.md](../09_glossary/04_id_conventions.md) — 접두사·ID 채번 규약
