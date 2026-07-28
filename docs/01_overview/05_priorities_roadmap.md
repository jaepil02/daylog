# 우선순위·잔여 작업

> **대상**: 전 개발·평가자
> **작성일**: 2026-07-29
> **원천**: .omc/handoffs/asbuilt/master_numbering.md §6(F-ID 채번표 — P값 정본) · docs/CLAUDE.md(범위 규약) · .omc/handoffs/asbuilt/{screen_facts,notifications_facts}.md(발견 사항)

152개 기능의 우선순위 분포와, 구현되지 않았거나 부분 구현에 그친 항목의 정본을 담는다. 우선순위 값은 [../02_features](../02_features/README.md)의 각 도메인 파일이 F-ID별로 확정하며, 본 문서는 그 값을 도메인별로 재계수한 결과다.

## 우선순위 정의

| 등급 | 정의 |
|------|------|
| **P0** | 핵심 경로. 없으면 서비스가 성립하지 않거나 매일의 주 사용 흐름이 끊긴다 |
| **P1** | 실사용 보완. 제품 가치를 크게 높이지만 없어도 핵심 흐름은 돈다 |
| **P2** | 선택·후속. 특정 상황에서만 쓰이거나 다른 수단으로 대체 가능하다 |

## 도메인 × 우선순위 분포

| 도메인 | 접두사 | P0 | P1 | P2 | 합계 |
|--------|--------|:--:|:--:|:--:|:--:|
| 01 인증·계정 발급·온보딩 | AUTH | 7 | 3 | 0 | 10 |
| 01 인증·계정 발급·온보딩 | ONB | 5 | 0 | 0 | 5 |
| 02 대시보드 | DASH | 4 | 1 | 0 | 5 |
| 03 업무기록 | LOG | 10 | 9 | 0 | 19 |
| 04 빠른기록 | QUICK | 3 | 4 | 0 | 7 |
| 05 주간 | WEEK | 3 | 4 | 0 | 7 |
| 06 보드·태스크 | BOARD | 6 | 12 | 2 | 20 |
| 06 보드·태스크 | TASK | 5 | 4 | 0 | 9 |
| 07 AI요약 | AI | 6 | 2 | 1 | 9 |
| 08 효율지표 | EFF | 6 | 3 | 0 | 9 |
| 09 설정 | SET | 6 | 2 | 0 | 8 |
| 10 메일 | MAIL | 4 | 2 | 0 | 6 |
| 11 공통 | CMN | 7 | 2 | 0 | 9 |
| 12 팀·권한 | TEAM | 12 | 6 | 0 | 18 |
| 13 알림 | NTF | 8 | 3 | 0 | 11 |
| **합계** | | **92** | **57** | **3** | **152** |

P0가 다수인 이유는 as-built 정본의 특성이다 — 이미 구현·배포된 기능 152개 대부분이 매일의 주 사용 흐름(기록·조회·협업·알림)에 직결된다. P2는 간트 빈 상태 3분기(F-BOARD-16)·WBS 롤업 요약(F-BOARD-20)·AI 요약 마크다운 복사(F-AI-07) 3건뿐이다.

## 잔여 작업 정본

as-built 문서군은 구현된 것만 현행으로 서술한다. 아래는 설계·계약(alarm.md · .omc/handoffs/notifications_contract.md 등 역사적 원천)에는 있으나 현재 미구현이거나, 코드 정독으로 발견된 부분 구현·결함이다. 이 절이 유일한 등재처이며 다른 문서는 이 항목들을 현행 기능처럼 서술하지 않는다.

### 계정·설정 잔여

| 항목 | 상태 |
|------|------|
| 비밀번호 변경(계정 섹션) | 설정 화면에 컴포넌트가 없다 — SETTINGS의 SECTIONS 배열에 항목 자체가 없다 |
| 피열람 이력 화면 | private.my_access_history 함수는 존재하나 앱 어디서도 호출하지 않는다 — 팀원이 자기 열람 이력을 조회할 화면이 없다 |
| 프로필 사진 업로드 | avatars Storage 버킷은 생성돼 있으나(정책 4종) 앱 코드에서 업로드 UI·호출이 없다(객체 수 0) |

### 알림 잔여(W2·W3)

| 항목 | 상태 |
|------|------|
| 크론형 kind 4종 | 마감 임박·다이제스트(팀·전사)·초대 만료·발송 실패 알림 — vercel.json에 대응 크론이 없고 lib/cron/* 4파일 중 notifications 테이블을 건드리는 코드가 0건이다 |
| activity_prefs 설정 | notification_settings.activity_prefs jsonb 컬럼 자체가 없다 — 그룹별 인앱/메일 토글 UI가 없고 발화는 전부 무조건이다 |
| 메일 병행 | 알림 kind 어디에도 메일 발송 로직이 연결돼 있지 않다. 기존 daily-report·log-reminder 메일 크론은 알림 도메인과 무관하게 독립 존속한다 |
| 보존 정리 크론 | "읽음 후 90일 경과 hard delete" 주간 크론이 코드에 없다 |

### 발견된 미구현·부분 구현(코드 정독 발견 사항)

| 항목 | 근거 |
|------|------|
| 간트 역할별 read-only 분기 없음 | 팀원도 바 드래그 인터랙션 자체는 가능하다 — 서버(team.field_locked)만 최종 차단한다. WBS는 셀 단위 canEdit·canEditScoring·canAssign 분기가 실제로 구현돼 있어 간트만 뒤처져 있다 |
| 칸반 완료 컬럼 페이지네이션 없음 | useTasks()가 전량 로드하고 컬럼 내부 스크롤로만 처리한다 — "더 보기" 쪽 나눔이 없다 |
| ADMIN-USERS 페이지네이션 없음 | 직원 목록을 전량 로드하고 클라이언트 필터만 적용한다 |
| EFF-STATS 명시적 오류 UI 없음 | RPC 에러 시 화면이 isError를 참조하지 않아 로딩 스켈레톤에 머무른다 |
| WeekHeatmap이 daily_work_schedules를 반영하지 않음 | 히트맵은 profile.workStart/End 고정값만 쓴다 — 같은 주를 일간 타임라인과 히트맵 두 뷰로 보면 자율출근제 반영 여부가 갈릴 수 있다 |
| WeekHeatmap에 휴가·공휴일 슬롯 차단이 없음 | useLeaves·useHolidays를 import하지 않아, 일간 타임라인에서 막히는 입력이 히트맵에서는 통과한다 |
| TaskDetailView의 팀원 기록 탭이 팀장 조회 시 항상 빈 상태 | member_task_entries(타인 조회용 definer 함수) 대신 useTaskLogs(본인 전용 RLS)만 사용해, 팀장이 팀원 태스크를 열면 연결 업무 기록 탭이 구조적으로 채워지지 않는다 |
| AttachmentSection 업로드 버튼에 역할 게이트 없음 | 설계는 팀장·관리자 전용 업로드이나 화면에는 게이트가 없고 RLS만 최종 강제한다 — 팀원도 버튼은 누를 수 있고 서버에서 거부된다 |

## 관련 문서

- [02_goals_scope.md](./02_goals_scope.md) — Out 범위(영구 제외 항목 — 본 절의 "잔여 작업"과는 구분된다)
- [04_domain_map.md](./04_domain_map.md) — 도메인별 기능 수·의존 관계
- [06_design_decisions.md](./06_design_decisions.md) — 확정 의사결정 D-01~D-23
- [../02_features/README.md](../02_features/README.md) — 152개 기능 전체 명세·F-ID별 우선순위 정본
- [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md) — 인수 기준·검증 방법
