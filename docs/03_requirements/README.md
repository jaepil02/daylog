# 03_requirements — 요구사항 정본

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업(3단계 RBAC·업무 할당·계획 뷰)을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제 권한 축소와 협업 표면 편입에 맞춰 REQ-TASK-09~14를 신설하고 고정 기준 수치를 갱신한다
> **개정일**: 2026-07-26 — REQ-EFF-16(공수 소화율) 신설로 REQ 총수 242 · EFF 16으로 갱신하고 효율 산식을 6축으로 교체(D-17)
> **개정일**: 2026-07-26 — 에러 코드 71종 → 72종(team.assignment_requires_team 신설, D-18). REQ 총수 242는 그대로이며 REQ-BOARD-03·16·20 · REQ-TEAM-12·15의 내용만 바뀐다
> **원천**: [../02_features/README.md](../02_features/README.md)(기능 150개 채번 정본) · [../README.md](../README.md)(고정 기준·전역 불변식) · [../../feature-list.md](../../feature-list.md) · [../../0724_meet.md](../../0724_meet.md) · 설계 문서군 작업 계약(확정 의사결정 15건) · 태스크 권한·협업 표면 작업 계약(확정 결정 4건 — 2026-07-26)

본 폴더는 DayLog 12개 도메인의 기능·비기능·기술 운영 요구사항 정본(REQ-*)을 담는다. [../02_features](../02_features/README.md)가 "무엇을 제공하는가(기능)"라면 본 문서군은 **"그 기능을 완성하려면 시스템이 무엇을 검증·저장·차단·자동 처리해야 하는가(요구사항)"** 를 정의한다. 각 요구사항은 테스트로 참·거짓을 가릴 수 있는 단위로 쓴다. DayLog는 소유자 본인 접근이 기본이며 팀 범위 예외는 명시 정책으로만 허용하고, 격리는 RLS + private security definer 헬퍼 + BEFORE UPDATE 컬럼 가드 계층에서 보장한다.

## 파일 목차

| 파일 | 내용 | REQ 영역 |
|------|------|----------|
| [01_global_rules.md](./01_global_rules.md) | 전역 규칙·enum·RLS 소유자 격리·시간·슬롯 다중 기록·동시 진행 시간 축·팀 열람 경계·LLM·집계·에러 규약 | REQ-GLB |
| [02_auth_onboarding.md](./02_auth_onboarding.md) | 로그인·세션·보호 라우트·초대 발급·초대 수락·비활성화·인수인계·최초 확인·열람 고지 | REQ-AUTH · REQ-ONB |
| [03_dashboard.md](./03_dashboard.md) | 기록률·카테고리 분포·미기록 안내·진행 태스크·오늘 근무시간 | REQ-DASH |
| [04_worklog.md](./04_worklog.md) | 30분 타임테이블·슬롯 다중 기록·중복 방지·시간대 불변·휴가·자율출근제 | REQ-LOG |
| [05_quick_record.md](./05_quick_record.md) | 경계 감지·알림 모달·저장/스누즈/건너뛰기·누락 큐·제외 판정 | REQ-QUICK |
| [06_weekly.md](./06_weekly.md) | 주간 히트맵·단일 범위 조회·셀 이동·휴가/공휴일 표기 | REQ-WEEK |
| [07_board_tasks.md](./07_board_tasks.md) | 4단계 칸반·업무 허브 4탭·간트·WBS·순서 갱신 최소화·태스크 상세·이슈·처리 내용·댓글·첨부파일·이력 | REQ-BOARD · REQ-TASK |
| [08_ai_summary.md](./08_ai_summary.md) | 기간별 요약·구조화 출력·근거 대조·캐싱·1일 상한·인젝션 방어 | REQ-AI |
| [09_efficiency.md](./09_efficiency.md) | 성과 중심 6축 산식·DB 함수(security invoker)·분모 단일 정본·A~D 등급·팀원 조회 | REQ-EFF |
| [10_settings.md](./10_settings.md) | 프로필·프로필 사진·알림·전사 공용 카테고리·회사 정책·열람 고지·피열람 이력 | REQ-SET |
| [11_mail.md](./11_mail.md) | 메일 발송·수신자 고정·상한·정기 발송·요청 발송·이력·미기록 리마인더 | REQ-MAIL |
| [12_common.md](./12_common.md) | 시간대 유틸·레이아웃·2depth 네비·역할 노출·페이지네이션·모달·상태 3종·모바일·실행 취소 | REQ-CMN |
| [13_nonfunctional.md](./13_nonfunctional.md) | 성능·상태 3종·모바일 375px·접근성·안정성 / 마이그레이션·배포·env·크론 3종·시크릿·시드 | REQ-NFR · REQ-TEC |
| [14_acceptance_criteria.md](./14_acceptance_criteria.md) | 완료 기준 11항목 Given/When/Then·검증 방법·대응 REQ | AC-01~11 |
| [15_traceability.md](./15_traceability.md) | REQ ↔ 기능ID ↔ 화면 ↔ 테이블 매트릭스(기능 150개 전수 매핑) | 전 도메인 |
| [16_official_references.md](./16_official_references.md) | 프레임워크·SDK·라이브러리 공식 문서(외부 URL이 허용되는 유일한 문서) | 공식 참고 |
| [17_team.md](./17_team.md) | 멀티팀 멤버십·하이브리드 RBAC·팀원 집계 열람·열람 감사·할당·재지정·팀 운영·타임시트 | REQ-TEAM |

팀 도메인의 파일 번호가 17인 이유는 13~16을 횡단 요구사항·인수 기준·추적성·공식 참고가 이미 쓰기 때문이며 문서 도메인 번호(12번째 도메인)와는 별개다. **파일 번호 18 이상은 쓰지 않는다.**

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | 150개 — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | 12개 — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한·타임시트(TEAM) |
| 기능 접두사 | 14종 — AUTH · ONB · DASH · LOG · QUICK · WEEK · BOARD · TASK · AI · EFF · SET · MAIL · CMN · TEAM. 화면 코드 전용 접두사 ADMIN은 기능 접두사가 아니다 |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | 10종 |
| Storage 버킷 | 2종 — avatars · task-files |
| 에러 코드 | **72종** 13도메인 — common · auth · onb · log · quick · board · task · ai · efficiency · settings · mail · cron · team (전수 정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 우선순위 | P0(핵심 경로 — 없으면 서비스 미성립) · P1(실사용 보완) · P2(선택·후속) |
| **REQ 총수** | **243개** — 도메인 REQ 208 + REQ-GLB 20 + REQ-NFR 7 + REQ-TEC 8 (+ AC 11) |
| 완료 기준 | 11항목 (AC-01~11 — 정본 [14_acceptance_criteria.md](./14_acceptance_criteria.md)) |

## 접두사별 REQ 수 (총 243)

| 접두사 | 수 | 접두사 | 수 | 접두사 | 수 |
|--------|:--:|--------|:--:|--------|:--:|
| GLB | 20 | WEEK | 6 | MAIL | 10 |
| AUTH | 20 | BOARD | 26 | CMN | 11 |
| ONB | 7 | TASK | 14 | TEAM | 24 |
| DASH | 8 | AI | 13 | NFR | 7 |
| LOG | 26 | EFF | 16 | TEC | 8 |
| QUICK | 12 | SET | 15 | | |

접두사별로 01부터 연속 채번하며 **결번이 없다** — 신규 프로젝트라 폐기된 ID가 존재하지 않는다. reference 문서군의 LAND·CHAT·POST·NOTI·PROJ·REPORT 접두사는 애초에 채번하지 않았다(결번이 아니라 미사용).

## 형식 규약

| 항목 | 규약 |
|------|------|
| 요구사항 ID | REQ-{접두사}-NN. 전역은 REQ-GLB, 비기능은 REQ-NFR, 기술·운영은 REQ-TEC. 새 ID는 소유 파일에서만 채번한다 |
| 기능 추적 | 각 도메인 파일의 H2 제목이 곧 기능 하나다 — **H2 = F-{접두사}-NN {기능명} {우선순위}** 형식이며 기능명·우선순위는 02_features와 문자 그대로 일치시킨다 |
| 표 컬럼 | 요구사항ID · 요구사항명 · 설명 · 접근 권한 · 우선순위 (5열 고정) |
| 접근 권한 | 비인증 / 본인 / 팀장 / 관리자 / 팀 / 전원 / 서버 / 시스템 중 택일(정의는 [01_global_rules.md](./01_global_rules.md) 접근 권한 표기) |
| 설명 밀도 | 입력·검증(Zod), 저장 테이블·컬럼, 에러 코드·HTTP, 상태 전이, 시간대·upsert·RLS 처리, 엣지 케이스를 한 셀에 압축 서술한다. **테스트로 참·거짓을 가릴 수 있는 단위**로 쓰고 "잘 동작한다" 같은 서술을 쓰지 않는다 |
| 파일 말미 3절 | 도메인 파일은 관련 테이블 · 관련 화면 코드 · 에러 코드 세 절로 끝낸다(그 뒤에 관련 문서 절을 둔다) |
| 에러 규약 | {domain}.{snake_case} + HTTP 상태(예: ai.daily_limit_exceeded 429) |
| 링크 | 상대경로만·docs/ 내부가 기본. 저장소 루트 원천(feature-list.md · 0724_meet.md)과 reference/ 참조 자산은 근거 인용 목적으로 예외 허용한다. **외부 URL은 [16_official_references.md](./16_official_references.md)에만** 두고 레이블 붙인 링크로 적는다 |
| 식별자 표기 | 인라인 백틱을 쓰지 않는다 — 평문 또는 굵게. 여러 줄 코드·SQL·다이어그램의 펜스 코드 블록은 허용한다 |
| 시제 | 설계 시제 "~한다". 구현·검증 완료 시제를 쓰지 않는다 |

## 우선순위 정의

| 코드 | 의미 | 범위 |
|------|------|------|
| P0 | 핵심 경로 — 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 | RLS 소유자 격리·초대 발급 체계·30분 슬롯 기록 루프·슬롯 다중 기록·동시 진행 시간 축·중복 방지·시간대 불변·업무 허브·기록-태스크 연결·AI 구조화 출력·효율 6축(공수 소화율 REQ-EFF-16 포함)·분모 단일 정본·팀 열람 경계·감사 기록·전사 공용 카테고리 |
| P1 | 실사용 보완 — 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 | 비밀번호 재설정·초대 재발송·계정 비활성화·연속 구간 입력·휴가 입력·자율출근제·간트·WBS·이슈 보고/해결/승격·이슈 처리 내용·태스크 댓글·태스크 첨부파일·효율 추이·기초 통계·팀원 조회·타임시트·메일 정기 발송 |
| P2 | 선택·후속 — 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다 | 퇴사자 인수인계·직전 기록 복사·표시 보조·최근 메모 제안·마감 임박 강조·간트 드래그·요약 편집·공수 드릴다운·실행 취소·실시간 동기화·리마인더 메일·열람 고지 상시 노출 |

REQ의 우선순위는 그 REQ가 속한 기능의 우선순위를 승계한다. 기능 우선순위와 REQ 우선순위가 어긋나면 02_features가 정본이다.

## 추적성 동시 갱신

요구사항을 추가·변경하면 같은 변경 단위에서 아래를 갱신한다.

- [15_traceability.md](./15_traceability.md) — REQ ↔ 기능ID ↔ 화면 ↔ 테이블(기능 전수 매핑·미매핑 0 보장)
- [../07_screen/02_traceability.md](../07_screen/02_traceability.md) — 기능ID → 화면 코드
- [../11_testing/07_feature_test_matrix.md](../11_testing/07_feature_test_matrix.md) — 기능ID → 테스트 앵커
- 에러 코드 신설 시 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) 등재

## 관련 문서

- [../02_features/README.md](../02_features/README.md) — 기능 150개 채번 정본
- [../05_database/README.md](../05_database/README.md) — 테이블 22종·제약·RLS·함수 정본
- [../07_screen/README.md](../07_screen/README.md) — 화면 22본 명세 정본
- [../10_security/README.md](../10_security/README.md) — 인증·RLS·팀 RBAC·LLM·메일 보안
- [../11_testing/README.md](../11_testing/README.md) — 테스트 전략·인수 기준 매핑
