# 03_requirements — 요구사항 정본

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(하이브리드 RBAC·업무 할당·계획 뷰)과 인앱 알림을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 버그 리포트 도메인(D-33 · D-34) 신설: [21_bug_reports.md](./21_bug_reports.md) 등재 · **REQ-BUG-01~14 채번**(14개) · REQ 총수 374 → **388** · 문서 도메인 15 → **16** · 기능 접두사 20 → **21**(BUG) · 에러 코드 71 → **80종 15네임스페이스** · 알림 kind 26 → **29종** · 앱 RPC 29 → **30종** · Route Handler 16 → **17본**
> **개정일**: 2026-08-02(4차) — Phase 3-W2 반영: **REQ-CHK-01~04(체크리스트) · REQ-PRJ-24(투입 정보 변경) · REQ-NTF-21·22(크론형 알림) 채번** · REQ 총수 367 → **374**(전 파일 ID 열 재계수 실측 일치) · 접두사 19 → **20**(CHK) · 에러 코드 70 → **71종** · 알림 kind 22 → **26종**
> **개정일**: 2026-08-02(3차) — Phase 3-W1 반영: **REQ-LOG-39(항목 프로젝트 귀속) · REQ-PRJ-23(공수 실적·가동률) 채번** · REQ 총수 365 → **367**
> **개정일**: 2026-08-02 — 산출물·마일스톤 도메인(D-31 Phase 2) 신설: [20_documents.md](./20_documents.md) 등재 · **REQ-DOC-01~15 · REQ-MS-01~07 채번**(22개) · 문서 도메인 14 → **15** · 기능 접두사 17 → **19** · REQ 총수 343 → **365** · 고정 기준 전 축을 Phase 2 실측으로 갱신
> **개정일**: 2026-08-02 — 프로젝트 도메인(D-30 Phase 1) 신설: [19_projects.md](./19_projects.md) 등재 · **REQ-PRJ-01~22 채번** · 문서 도메인 13 → **14** · 기능 접두사 15 → **17** · 고정 기준 전 축을 Phase 1 실측으로 갱신. **REQ 총수는 각 파일의 ID 열을 직접 세어 321 → 343으로 확정**했다(종전 표기 313·316은 실측과 어긋나 있었다)
> **개정일**: 2026-08-01 — 효율 v6 3축·시간 축 2종 전환과 task_links 신설을 반영하고 고정 기준 수치를 라이브 실측으로 갱신. 기능 총수는 재채번 중이라 정본 문서를 가리키는 서술로 바꿈
> **원천**: daylog/src(앱 구현 전수) · db_migration/(스키마 정본) · 라이브 Supabase 실측(2026-08-01) · [../02_features/README.md](../02_features/README.md)(기능 채번 정본) · [../README.md](../README.md)(고정 기준·전역 불변식)

본 폴더는 DayLog 15개 도메인의 기능·비기능·기술 운영 요구사항 정본(REQ-*)을 담는다. [../02_features](../02_features/README.md)가 "무엇을 제공하는가(기능)"라면 본 문서군은 **"그 기능이 성립하려면 시스템이 무엇을 검증·저장·차단·자동 처리하는가(요구사항)"** 를 기술한다. 각 요구사항은 **실브라우저 조작 또는 DB 행 대조로 참·거짓을 가릴 수 있는 단위**로 쓰며 구현된 것만 담는다. DayLog는 소유자 본인 접근이 기본이고 팀 범위 예외는 명시 정책으로만 열리며, 격리는 RLS 88정책(+ storage.objects 6) + private security definer 헬퍼 12종(팀 5 · 프로젝트 6 · 산출물 1) + BEFORE 트리거 가드 14종에서 강제한다.

## 파일 목차

| 파일 | 내용 | REQ 영역 |
|------|------|----------|
| [01_global_rules.md](./01_global_rules.md) | 전역 규칙 — enum·RLS 소유 격리·원장 봉인·시간 2축·슬롯 규약·팀 열람 경계·효율 정의처·LLM·집계·알림 기록 경로·에러 규약 | REQ-GLB |
| [02_auth_onboarding.md](./02_auth_onboarding.md) | 로그인·세션·보호 라우트·비밀번호 재설정·초대 수락·최초 확인·열람 고지 | REQ-AUTH · REQ-ONB |
| [03_dashboard.md](./03_dashboard.md) | 당일 기록률·카테고리 분포·미기록 시간대·진행 중 태스크·무스크롤 배치 | REQ-DASH |
| [04_worklog.md](./04_worklog.md) | 30분 타임테이블·슬롯 다중 기록·범위 입력·건너뜀·휴가·자율출근 근무시간·저장 계약 | REQ-LOG |
| [05_quick_record.md](./05_quick_record.md) | 전역 FAB 수동 기록·대표 항목 편집·숫자키·이어가기·건너뛰기 | REQ-QUICK |
| [06_weekly.md](./06_weekly.md) | 히트맵 뷰 전환·주간 기록률·인사이트·카테고리 필터·제자리 편집 | REQ-WEEK |
| [07_board_tasks.md](./07_board_tasks.md) | 업무 허브 3탭·칸반·간트·WBS·태스크 상세·이슈·댓글·첨부 | REQ-BOARD · REQ-TASK |
| [08_ai_summary.md](./08_ai_summary.md) | 기간별 요약·구조화 출력·캐시·1일 상한·수정본·인젝션 방어 | REQ-AI |
| [09_efficiency.md](./09_efficiency.md) | v6 3축 산식·표본 게이트·재정규화·카테고리/태스크 통계·팀 개요·감사 | REQ-EFF |
| [10_settings.md](./10_settings.md) | 프로필·알림·전사 공용 카테고리·열람 고지·회사 근무 정책 | REQ-SET |
| [11_mail.md](./11_mail.md) | 수신 설정·요청 발송·상한 3축·발송 이력·실패 원장·리포트 구성 | REQ-MAIL |
| [12_common.md](./12_common.md) | 앱 셸·네비·토스트·다이얼로그·상태 3종·반응형 정본·캐시·실시간 구독 코어 | REQ-CMN |
| [13_nonfunctional.md](./13_nonfunctional.md) | 성능·상태 3종·무스크롤·모바일·접근성·안정성 / 마이그레이션·배포·env 13종·크론 3종·시크릿·시드 | REQ-NFR · REQ-TEC |
| [14_acceptance_criteria.md](./14_acceptance_criteria.md) | 완료 기준 12항목 Given/When/Then·검증 방법(실브라우저 + DB 대조)·대응 REQ | AC-01~12 |
| [15_traceability.md](./15_traceability.md) | REQ ↔ 기능ID ↔ 화면 ↔ 테이블 매트릭스(기능 201 전수 매핑) | 전 도메인 |
| [16_official_references.md](./16_official_references.md) | 프레임워크·SDK·라이브러리 공식 문서(외부 URL이 허용되는 유일한 문서) | 공식 참고 |
| [17_team.md](./17_team.md) | 멀티팀 멤버십·하이브리드 RBAC·팀원 집계 열람·감사·계정 발급·비활성화·인수인계·타임시트 | REQ-TEAM |
| [18_notifications.md](./18_notifications.md) | 알림센터·탭·그룹 필터·무스크롤 쪽 나눔·읽음·스누즈·삭제·실시간 도착·미읽음 배지·이벤트 발화 | REQ-NTF |
| [19_projects.md](./19_projects.md) | 프로젝트 수명주기·투입/철수·과투입 경고·태스크 2축 귀속·보드 프로젝트 필터·프로젝트 경계 링크·인수인계 이관 | REQ-PRJ |
| [20_documents.md](./20_documents.md) | 문서 2계층·버전 append-only·검토/승인 상태기계·정본 포인터·반출 감사·폐기 / 마일스톤 단계·납기·진척·태스크 연결 축 / 산출물 체크리스트(항목 기반·연결이 곧 체크) | REQ-DOC · REQ-MS · REQ-CHK |
| [21_bug_reports.md](./21_bug_reports.md) | 제보 작성·2계층 임시저장·목록/상세·본인 수정·삭제(대기중 한정)·sys_admin 상태 전이·첨부·알림 3종·시스템 관리자 권한 축 | REQ-BUG |

팀 도메인의 파일 번호가 17인 이유는 13~16을 횡단 요구사항·인수 기준·추적성·공식 참고가 이미 쓰기 때문이며 문서 도메인 번호와는 별개다. 알림 도메인은 18, 프로젝트 도메인은 19, **산출물·마일스톤·체크리스트 도메인은 20**으로 잇는다 — 종전의 "파일 번호 20 이상은 쓰지 않는다"는 2026-08-02에 개정됐다. **파일 번호 21 이상은 쓰지 않는다.**

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | **201개** — AUTH 10 · ONB 5 · DASH 5 · LOG 20 · QUICK 7 · WEEK 7 · BOARD 28 · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · TEAM 18 · NTF 13 · PRJ 10 · PMB 8 · **DOC 11 · MS 6 · CHK 3** (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | 15개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한(TEAM) · 13 알림(NTF) · 14 프로젝트(PRJ·PMB) · **15 산출물·마일스톤·체크리스트(DOC·MS·CHK)** |
| 기능 접두사 | 20종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM · NTF · PRJ · PMB · **DOC · MS · CHK**. 화면 코드 전용 접두사 ADMIN·PROJ는 기능 접두사가 아니다 |
| 화면 | **26본** — 라우트 23 + 비라우트 3(QUICK-MODAL · TASK-DETAIL · TEAM-MEMBER). 주간 히트맵은 LOG-DAY 내 뷰, 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | **30개** + Supabase 관리 auth.users (정본 [../05_database/README.md](../05_database/README.md)) |
| 데이터 모델 | RLS 정책 public 88(+storage 6) · 트리거 48 · 함수 71 · security definer 47 · enum 16종(라벨 69) · 앱 RPC 29종 · Route Handler 16본 · Realtime 3종 |
| 에러 코드 | **71종 · 14네임스페이스** — auth 5 · common 5 · cron 1 · team 11 · task 7 · log 8 · board 7 · mail 4 · ai 3 · settings 3 · onb 1 · efficiency 1 · **project 7** · **document 8** (전수 정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| Storage 버킷 | **라이브 2종** — task-files(비공개 · 10MB) · **project-docs**(비공개 · 50MB · MIME 18종). 서명 URL은 둘 다 60초다. avatars는 db_migration/0640에서 삭제됐다 |
| 알림 | kind **26종**(그룹 4) · 발화 트리거 11 · 스누즈 가능 **5종**. Phase 1·2가 더한 5종(투입·철수 2 · 산출물 3)은 RPC 안에서, Phase 3-W2가 더한 4종(크론형)은 크론 라우트에서 발화하므로 트리거 수는 11 그대로다 (정본 [../02_features/15_notifications.md](../02_features/15_notifications.md)) |
| 역할 | 3단계 — 관리자(ADMIN, profiles.is_admin 전역) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)(team_members.role 팀별). 프로젝트 역할(PM·PL·MEMBER·VIEWER)은 이와 독립 축이다 |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |
| **REQ 총수** | **388개** — 도메인 REQ 349 + REQ-GLB 24 + REQ-NFR 7 + REQ-TEC 8 (+ AC 12). **각 요구사항 파일의 ID 열을 직접 센 값**(2026-08-06 — 버그 리포트 14개 추가) |
| 완료 기준 | **12항목**(AC-01~12 — 정본 [14_acceptance_criteria.md](./14_acceptance_criteria.md)) |

## 접두사별 REQ 수 (총 374)

| 접두사 | 수 | 접두사 | 수 | 접두사 | 수 |
|--------|:--:|--------|:--:|--------|:--:|
| GLB | 24 | WEEK | 13 | MAIL | 11 |
| AUTH | 23 | BOARD | 30 | CMN | 18 |
| ONB | 10 | TASK | 16 | TEAM | 32 |
| DASH | 10 | AI | 17 | NTF | **22** |
| LOG | **39** | EFF | 18 | PRJ | **24** |
| QUICK | 11 | SET | 15 | **DOC** | **15** |
| **MS** | **7** | **CHK** | **4** | NFR | 7 |
| TEC | 8 | | | | |

도메인 REQ 소계 **335**(AUTH 23 · ONB 10 · DASH 10 · LOG 39 · QUICK 11 · WEEK 13 · BOARD 30 · TASK 16 · AI 17 · EFF 18 · SET 15 · MAIL 11 · CMN 18 · TEAM 32 · NTF 22 · PRJ 24 · DOC 15 · MS 7 · CHK 4) + 횡단 3종 **39**(GLB 24 · NFR 7 · TEC 8) = **374**.

**2026-08-02 재계수**: 종전 표기(313 · GLB 21 · AUTH 22 · AI 16 · MAIL 10 · WEEK 11)는 각 파일의 실제 ID 열과 어긋나 있었다. Phase 1에서 01~13·17·18 전 파일의 ID 열을 다시 세어 343으로, Phase 2에서 DOC 15 · MS 7을 더해 365로, Phase 3-W1이 LOG·PRJ 각 1을 더해 367로 확정했고, **Phase 3-W2가 NTF +2 · PRJ +1 · CHK 4를 더해 374가 됐다**. 접두사 표의 LOG 38 · PRJ 22 표기는 W1 시점 파생 누락이라 같은 변경 단위에서 39 · 24로 바로잡았다.

접두사별로 01부터 연속 채번하며 **결번이 없다**. 화면 코드 전용 접두사 ADMIN으로는 REQ를 채번하지 않는다.

## 형식 규약

| 항목 | 규약 |
|------|------|
| 요구사항 ID | REQ-{접두사}-NN. 전역은 REQ-GLB, 비기능은 REQ-NFR, 기술·운영은 REQ-TEC. 새 ID는 소유 파일에서만 채번한다 |
| 기능 추적 | 각 도메인 파일의 H2 제목이 곧 기능 하나다 — **H2 = F-{접두사}-NN {기능명} {우선순위}** 형식이며 기능명·우선순위는 02_features와 문자 그대로 일치시킨다 |
| 표 컬럼 | 요구사항ID · 요구사항명 · 설명 · 접근 권한 · 우선순위 (5열 고정) |
| 접근 권한 | 비인증 / 본인 / 팀장 / 관리자 / 팀 / 전원 / 서버 / 시스템 중 택일(정의는 [01_global_rules.md](./01_global_rules.md) 접근 권한 표기) |
| 설명 밀도 | 입력·검증, 저장 테이블·컬럼, 에러 코드·HTTP, 상태 전이, 시간대·upsert·RLS 처리, 엣지 케이스를 한 셀에 압축 서술한다. **참·거짓을 가릴 수 있는 단위**로 쓰고 "잘 동작한다" 같은 서술을 쓰지 않는다 |
| 파일 말미 3절 | 도메인 파일은 관련 테이블 · 관련 화면 코드 · 에러 코드 세 절로 끝낸다(그 뒤에 관련 문서 절을 둔다) |
| 에러 규약 | {namespace}.{snake_case} + HTTP 상태(예: ai.daily_limit_exceeded 429) |
| 링크 | 상대경로만·docs/ 내부가 기본. 구현 근거는 저장소 경로(daylog/src/... · db_migration/...)를 평문으로 표기해 인용한다. **외부 URL은 [16_official_references.md](./16_official_references.md)에만** 두고 레이블 붙인 링크로 적는다 |
| 식별자 표기 | 인라인 백틱을 쓰지 않는다 — 평문 또는 굵게. 여러 줄 코드·SQL·다이어그램의 펜스 코드 블록은 허용한다 |
| 시제 | "~한다" 평서체 현재형. 구현되지 않은 것을 현행처럼 서술하지 않는다 |

## 우선순위 정의

| 코드 | 의미 | 범위 |
|------|------|------|
| P0 | 핵심 경로 — 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 | RLS 소유 격리·계정 발급 체계·30분 슬롯 기록 루프·슬롯 다중 기록·시간 2축·중복 방지·시간대 불변·업무 허브·기록-태스크 연결·AI 구조화 출력과 상한·효율 v6 3축·분모 단일 정본·팀 열람 경계·열람 감사·전사 공용 카테고리·알림 기록 경로와 배지 |
| P1 | 실사용 보완 — 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 | 비밀번호 재설정·초대 재발송·계정 비활성화·범위 입력·직전 기록 복사·휴가 입력·간트·WBS·이슈 보고/해결/승격·댓글·첨부·효율 추이·기초 통계·팀 지표 팝업·타임시트·메일 이력·알림 삭제 |
| P2 | 선택·후속 — 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다 | 간트 빈 상태 분기·WBS 롤업 요약·마크다운 복사·대시보드 무스크롤 세부 배치 |

REQ의 우선순위는 그 REQ가 속한 기능의 우선순위를 승계한다. 기능 우선순위와 REQ 우선순위가 어긋나면 02_features가 정본이다.

## 추적성 동시 갱신

요구사항을 추가·변경하면 같은 변경 단위에서 아래를 갱신하고, **개수를 쓰는 자리는 그 자리에서 다시 센다**.

- [15_traceability.md](./15_traceability.md) — REQ ↔ 기능ID ↔ 화면 ↔ 테이블(기능 201 전수 매핑·미매핑 0 보장)
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능ID → 화면 코드
- 에러 코드 신설 시 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) 등재
- 본 README의 접두사별 REQ 수·총수와 [../README.md](../README.md)의 고정 기준

## 관련 문서

- [../02_features/README.md](../02_features/README.md) — 기능 201 채번 정본
- [../05_database/README.md](../05_database/README.md) — 테이블 30종·제약·RLS·함수 정본
- [../06_api/README.md](../06_api/README.md) — Route Handler 16본·RPC 29종 계약
- [../07_screen/README.md](../07_screen/README.md) — 화면 26본 명세 정본
- [../09_glossary/README.md](../09_glossary/README.md) — 용어·에러 코드·enum·ID 규약
- [../10_security/README.md](../10_security/README.md) — 인증·RLS·팀 RBAC·LLM·메일 보안
