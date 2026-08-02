# 도메인 지도

> **대상**: 전 개발·신규 합류자
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02 — **15 산출물·마일스톤 도메인 신설**(DOC 11 · MS 6)로 도메인 14 → **15** · 기능 접두사 17 → **19** · 기능 177 → **194** · 화면 23 → **25본**. 접두사 × 도메인 매핑 표에 빠져 있던 PRJ·PMB 행을 채우고 합계 161을 194로 정정했다
> **개정일**: 2026-08-02 — **14 프로젝트 도메인 신설**(PRJ 10 · PMB 6)로 도메인 13 → **14** · 기능 접두사 15 → **17** · 기능 161 → **177** · 화면 20 → **23본**
> **개정일**: 2026-08-01 — 기능 152 → **161**로 도메인별·접두사별 집계 재계산(BOARD 20 → 28 · TASK 9 → 10 · NTF 11 → 12 · EFF 9 → 8) · 효율 입력 흐름을 v6 3축으로 교체 · 선후행 의존(task_links)·승격 계보를 보드 도메인에 반영
> **원천**: [../README.md](../README.md)(고정 기준) · [../02_features/README.md](../02_features/README.md)(기능 채번 정본) · db_migration/0630 · 0650 · 0660 · 0670 · 0680 · 0700~0770 · 1010

DayLog를 15개 문서 도메인으로 나누고 각 도메인의 기능 접두사·화면·의존 관계를 정리한다. 도메인 경계가 곧 문서 소유권 경계이며, 기능 ID의 채번은 각 도메인 파일에서만 수행한다.

## 15개 문서 도메인

| # | 도메인명 | 접두사 | 기능 수 | 화면 코드 | 기능 명세 파일 |
|---|----------|--------|:-------:|-----------|----------------|
| 01 | 인증·계정 발급·온보딩 | AUTH · ONB | 15 | AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP · ADMIN-USERS | [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) |
| 02 | 대시보드 | DASH | 5 | DASH-HOME | [../02_features/02_dashboard.md](../02_features/02_dashboard.md) |
| 03 | 업무기록 | LOG | 19 | LOG-DAY | [../02_features/03_worklog.md](../02_features/03_worklog.md) |
| 04 | 빠른기록 | QUICK | 7 | QUICK-MODAL | [../02_features/04_quick_record.md](../02_features/04_quick_record.md) |
| 05 | 주간 | WEEK | 7 | LOG-DAY 내 히트맵 뷰 | [../02_features/05_weekly.md](../02_features/05_weekly.md) |
| 06 | 보드·태스크 | BOARD · TASK | 38 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL | [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) |
| 07 | AI요약 | AI | 9 | AI-SUMMARY | [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md) |
| 08 | 효율지표 | EFF | 8 | EFF-STATS | [../02_features/08_efficiency.md](../02_features/08_efficiency.md) |
| 09 | 설정 | SET | 8 | SET-MAIN | [../02_features/09_settings.md](../02_features/09_settings.md) |
| 10 | 메일 | MAIL | 6 | SET-MAIN 내 섹션 | [../02_features/10_mail.md](../02_features/10_mail.md) |
| 11 | 공통 | CMN | 9 | 전 화면 공통 | [../02_features/11_common.md](../02_features/11_common.md) |
| 12 | 팀·권한 | TEAM | 18 | TEAM-MAIN · TEAM-MEMBER · TEAM-TIMESHEET · ADMIN-USERS | [../02_features/14_team.md](../02_features/14_team.md) |
| 13 | 알림 | NTF | 12 | NOTIF-LIST | [../02_features/15_notifications.md](../02_features/15_notifications.md) |
| 14 | 프로젝트 | PRJ · PMB | 16 | PROJ-LIST · PROJ-DETAIL · PROJ-MEMBERS | [../02_features/16_projects.md](../02_features/16_projects.md) |
| **15** | **산출물·마일스톤** | **DOC · MS** | **17** | PROJ-DOCS · PROJ-MILESTONE | [../02_features/17_documents.md](../02_features/17_documents.md) |

합계: 기능 접두사 **20종** · 기능 **201개** · 화면 **26본**.

도메인별 합: 15 + 5 + 19 + 7 + 7 + 38 + 9 + 8 + 8 + 6 + 9 + 18 + 12 + 16 + 17 = **194**.

- 문서 도메인 번호(15)와 기능 명세 파일 번호는 별개다 — 권한 매트릭스(12)·정기작업(13)이 도메인 번호를 앞질러 파일 번호를 선점했고, 알림은 파일 번호 15를, 프로젝트는 16을, 산출물·마일스톤은 17을 쓴다. 기능 명세 폴더의 **파일 번호 18 이상은 쓰지 않는다**(종전 "17 이상 금지"는 2026-08-02에 개정됐다).
- 화면 코드 전용 접두사 **ADMIN**(ADMIN-USERS)·**PROJ**(PROJ-LIST·PROJ-DETAIL·PROJ-MEMBERS·PROJ-DOCS·PROJ-MILESTONE)는 기능 접두사가 아니다. 각 화면의 기능 본체는 AUTH·TEAM과 PRJ·PMB·DOC·MS 접두사로 채번한다.
- **14 프로젝트는 팀(12)과 병존하는 실행 축이다**(D-30) — 두 도메인은 서로를 참조하지 않고 tasks에서만 만난다. 효율·집계는 여전히 조직 축(12)이 전담하며 프로젝트별 공수·가동률은 Phase 3 잔여다.
- **15 산출물·마일스톤은 14의 하위 계층이다**(D-31) — 자체 가시성 축을 만들지 않고 프로젝트 3축을 그대로 상속하며 라우트도 프로젝트 하위(/projects/[id]/documents · milestones)다. 별도 도메인으로 가른 이유는 저장소 4테이블·상태기계·권한 3등급·Storage 버킷이 프로젝트 축과 독립해 커졌기 때문이다. **효율·집계와는 연계가 없다.**
- 권한 매트릭스([../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md))와 정기작업([../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md))은 접두사를 갖지 않는 횡단 문서다.
- 05 주간은 물리 라우트를 갖지 않는다 — /timetable(LOG-DAY)의 뷰 토글로 통합됐고 구 화면코드 WEEK-HEATMAP은 폐지됐다(D-21). 기능 집합은 여전히 별도 도메인으로 채번한다.

## 기능 접두사 × 도메인 매핑

| 접두사 | 기능 수 | 도메인 |
|--------|:-------:|--------|
| AUTH | 10 | 01 인증·계정 발급·온보딩 |
| ONB | 5 | 01 인증·계정 발급·온보딩 |
| DASH | 5 | 02 대시보드 |
| LOG | 19 | 03 업무기록 |
| QUICK | 7 | 04 빠른기록 |
| WEEK | 7 | 05 주간 |
| BOARD | 28 | 06 보드·태스크 |
| TASK | 10 | 06 보드·태스크 |
| AI | 9 | 07 AI요약 |
| EFF | 8 | 08 효율지표 |
| SET | 8 | 09 설정 |
| MAIL | 6 | 10 메일 |
| CMN | 9 | 11 공통 |
| TEAM | 18 | 12 팀·권한 |
| NTF | 12 | 13 알림 |
| **PRJ** | **10** | **14 프로젝트** |
| **PMB** | **6** | **14 프로젝트** |
| **DOC** | **11** | **15 산출물·마일스톤** |
| **MS** | **6** | **15 산출물·마일스톤** |
| **합계** | **194** | |

접두사별로 01부터 연속 채번하며 결번을 만들지 않는다. 상세는 [../09_glossary/04_id_conventions.md](../09_glossary/04_id_conventions.md)를 따른다. **2026-08-02 이전의 이 표에는 PRJ·PMB 행이 빠진 채 합계만 161로 남아 있었다** — Phase 2 등재 시점에 네 접두사를 모두 채워 194로 맞췄다.

## 도메인 간 의존 관계

```mermaid
flowchart TD
    AUTH["01 인증·계정 발급·온보딩<br/>AUTH · ONB"]
    TEAM["12 팀·권한<br/>TEAM"]
    NTF["13 알림<br/>NTF"]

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

    subgraph exec["실행 축"]
        PRJ["14 프로젝트<br/>PRJ · PMB"]
        DOC["15 산출물·마일스톤<br/>DOC · MS"]
    end

    AUTH -->|"발급·수락·최초 확인 후 진입"| core
    AUTH --> BOARD
    AUTH --> SET
    AUTH -->|"발급 시 팀·역할 원자 시드"| TEAM
    AUTH -->|"계정 재활성화 통지"| NTF

    TEAM -->|"할당·난이도·기간(시작일·마감 시각)"| BOARD
    TEAM -->|"팀원 효율 조회(집계 함수)"| EFF
    TEAM -->|"팀 집계 드릴다운<br/>메모 미유출 · 감사 기록"| LOG
    TEAM -->|"팀 배정·역할 변경·인수인계·온보딩 완료"| NTF

    QUICK <-->|"수동 진입·슬롯 원장 공유"| LOG
    LOG <-->|"work_log_entries.task_id 연결"| BOARD
    LOG -->|"당일 집계"| DASH
    LOG -->|"기간 단일 범위 조회"| WEEK
    LOG -->|"기록 원문을 요약 입력으로"| AI
    LOG -->|"기록 충실도(가중 30)"| EFF
    LOG -->|"휴가 등록·취소 발화"| NTF
    BOARD -->|"납기 준수율(45)·이행 난이도 비중(25)"| EFF
    BOARD -->|"배정·마감 변경·상태 변경·이슈·댓글·첨부 발화"| NTF
    EFF -->|"리포트 본문 재사용"| MAIL

    LOG -->|"미기록 슬롯 → 리마인더 대상"| MAIL

    SET -->|"제외 시간대"| QUICK
    SET -->|"수신·정기 발송 토글"| MAIL
    SET -->|"카테고리 · 회사 근무 정책"| LOG
    SET -->|"등급 컷오프"| EFF

    PRJ -->|"2축 귀속·필터·경계 링크·편집권 OR"| BOARD
    PRJ -->|"투입·철수 발화"| NTF
    PRJ -->|"가시성 3축·역할 4종·종료 게이트 상속"| DOC
    DOC -->|"마일스톤 연결 축(milestone_id · 가드)"| BOARD
    DOC -->|"검토 요청·승인·반려 발화"| NTF
    TEAM -->|"인수인계의 투입 이관·PM 승계"| PRJ

    CMN -.->|"레이아웃·네비·시간대·빈 상태·오류"| core
    CMN -.-> derived
    CMN -.-> BOARD
    CMN -.-> TEAM
    CMN -.-> NTF
```

핵심 의존 흐름:

- **AUTH → TEAM**: 계정 발급 시 관리자가 팀·역할을 지정하고 서버가 원자 시드한다.
- **QUICK ↔ LOG**: 빠른 기록은 전역 FAB 수동 진입이며 저장은 LOG의 슬롯 원장(work_logs + work_log_entries)에 upsert된다. 두 도메인은 같은 원장을 공유하며 화면만 다르다.
- **LOG ↔ BOARD**: 기록 항목이 태스크에 연결되면(work_log_entries.task_id) 그 태스크의 실투입 시간이 **투입 분 합**으로 산출된다. 같은 슬롯에 같은 태스크를 중복 연결하는 것은 부분 UNIQUE가 막는다.
- **LOG + BOARD → EFF**: 효율 **3축** 중 기록 충실도(가중 30)는 LOG가, 납기 준수율(45)·이행 난이도 비중(25)은 BOARD가 입력을 댄다. 뒤 두 축은 난이도로 가중하며 **마감을 시각으로 비교**한다 — 담당자가 그 입력(난이도·기간)을 스스로 바꾸지 못하는 것이 D-26이 세운 잠금 컬럼이며 그 수는 9에서 프로젝트·마일스톤 축을 거쳐 현재 **11**이다. **분모(근무 window)는 단일 정본**이며 효율·대시보드 기록률·주간 히트맵·미기록 리마인더 대상 판정·메일 리포트 기록률·빠른 기록 질의 대상 판정 여섯 소비처가 참조만 하고 재정의하지 않는다.
- **BOARD 내부의 두 계층 축**: 상위 태스크(parent_id)는 **포함 관계**(WBS 3단 상한)이고 선후행 링크(task_links)는 **시간 순서 관계**다. 두 축은 서로 독립이며 각각 별도 가드가 상한·순환을 판정한다. 이슈를 태스크로 승격하면 그 계보가 **승격 체인 조회**로 거슬러 올라간다 — 사슬은 이슈 행이 이미 갖고 있어 별도 컬럼으로 비정규화하지 않는다.
- **TEAM → LOG·EFF**: 팀장·관리자의 팀원 조회는 RLS 행 확장이 아니라 security definer 집계 함수를 통과한다 — 반환 타입에 메모가 없고 호출은 감사 행을 남긴다. 팀원 상세는 기간 합계뿐 아니라 **일자별 점수·등급 추이**까지 돌려주는데, 이는 새 산식이 아니라 효율 코어가 이미 모든 날에 계산해 둔 값을 노출한 것이다(0670).
- **BOARD·TEAM·LOG·AUTH → NTF**: 알림은 발화만 받는 종단 도메인이다. 태스크(배정·마감·상태·이슈·댓글·첨부) · 팀(배정·역할·인수인계·온보딩) · 휴가(등록·취소) · 계정(재활성화) 이벤트가 private.push_notification 단일 진입점을 거쳐 알림 행을 만든다. NTF 자신은 다른 도메인에 쓰기를 되돌리지 않는다.
- **SET → 전역**: 제외 시간대·카테고리·회사 근무 정책·등급 컷오프가 설정에서 나와 기록·효율·메일 판정에 들어간다. 알림 스누즈는 알림센터 자체의 알림별 서버 축이며 설정 화면과 무관하다(D-18).
- **PRJ → BOARD·NTF**: 프로젝트는 태스크에 두 번째 귀속 축(project_id)을 주고 보드 3뷰의 필터·선후행 링크 경계·태스크 편집권(팀 리더 OR 프로젝트 PM/PL)을 넓힌다. 투입·철수는 대상자와 관리자 전원에게 알림을 발화한다. **TEAM → PRJ**는 인수인계 한 축뿐이다 — 퇴사자의 투입을 이관하고 PM을 승계한다.
- **PRJ → DOC**: 산출물·마일스톤은 프로젝트의 하위 계층이다 — 가시성 3축·역할 4종·종료/보관 게이트를 그대로 상속하고 자체 축을 만들지 않는다. 역할은 산출물 축에서 다시 3등급으로 갈린다(작성 ⊂ 승인 ⊂ 문서 관리).
- **DOC → BOARD·NTF**: 마일스톤은 tasks.milestone_id로 태스크와 만나며 그 연결에 프로젝트 일치 가드와 잠금 11번째 컬럼이 걸린다(연결을 지정하는 앱 표면은 아직 없다 — 잔여 정본은 [05_priorities_roadmap.md](./05_priorities_roadmap.md)). 검토 요청·승인·반려는 알림 3종을 발화하며 이슈·댓글 그룹에 들어간다. **DOC는 EFF와 연계가 없다** — 산출물 진척은 효율 산식의 입력이 아니다.
- **CMN → 전 화면**: 레이아웃·2depth 네비·페이지네이션·빈 상태/오류/로딩·시간대 변환이 전 도메인을 횡단한다.

## 관련 문서

- [../02_features/README.md](../02_features/README.md) — 도메인별 기능 목록·채번 정본
- [../05_database/README.md](../05_database/README.md) — 30개 테이블 스키마
- [05_priorities_roadmap.md](./05_priorities_roadmap.md) — 도메인별 우선순위
- [06_design_decisions.md](./06_design_decisions.md) — D-20·D-21·D-22가 정한 화면 재편의 근거 · D-24(효율 v6)·D-27·D-28(간트·선후행 의존)이 정한 도메인 입력 축의 근거
- [../09_glossary/04_id_conventions.md](../09_glossary/04_id_conventions.md) — 접두사·ID 채번 규약
