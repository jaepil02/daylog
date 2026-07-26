# 제품 한 장 요약

> **대상**: 전원·신규 합류자·평가자
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — TASK-DETAIL·TEAM-MEMBER 표면을 제자리 패널로 재규정하고 화면 내 요소 표기를 좌측 네비로 정합
> **원천**: [../../feature-list.md](../../feature-list.md) · [../../0724_meet.md](../../0724_meet.md) · 확정 의사결정 18건([06_design_decisions.md](./06_design_decisions.md))
> **개정일**: 2026-07-26 — 배분 분 폐기·동시 진행 2축 전환과 효율 6축 반영(D-17)

DayLog가 무엇이고 누구를 위한 것이며 어떤 흐름으로 쓰이는지를 한 장으로 담는다. 세부 기능은 [../02_features/README.md](../02_features/README.md), 화면은 [../07_screen/README.md](../07_screen/README.md)가 정본이다.

## 무엇인가

**DayLog(데이로그)** 는 30분 단위로 업무를 질의·기록하고 그 기록을 타임테이블·AI 요약·효율 지표로 되돌려 주는 **사내 업무관리 웹 서비스**다. 개인의 기록 루프를 팀 루프(할당 → 수행·이슈 → 계획 뷰 → 관리·정산)가 감싸며, 관리자·팀장·팀원 3단계 RBAC 위에서 동작한다.

기록의 최소 단위는 **30분 슬롯**이다. 한 슬롯에 업무를 여러 개 기록하는 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이며, 30분을 쪼개 나누지 않고 각 항목이 30분을 온전히 갖는다. 그래서 시간을 두 축으로 본다 — **투입 분**(항목이 놓인 슬롯당 30 · 업무별 소요)이 카테고리 분포·태스크 투입 시간의 입력이 되고, **점유 분**(기록 슬롯 수 × 30 · 사용자가 소비한 시간)이 정산·기록률의 근거가 된다. 병행 정도는 **동시 진행 밀도**로 따로 표시한다.

DayLog는 **근태 시스템이 아니다.** 자율출근제의 일별 근무시간은 "그날 근무하기로 한 시간대"를 선언하는 값이며 출근 사실을 기록하지 않는다. 효율 지표의 분모도 출근 여부가 아니라 선언된 근무 window와 달력(주말·공휴일·휴가)만으로 결정한다.

## 누구를 위한 것인가

| 사용자 | 역할 | 주요 목적 |
|--------|------|-----------|
| 팀원 | MEMBER | 30분 단위 업무 기록·회고·효율 추적. 할당받은 태스크 수행·이슈 보고 |
| 팀장 | LEADER | 업무 할당·난이도·제한 시간 지정, 팀원 집계 조회, 간트·WBS 계획 조망, 이슈 해결 |
| 관리자 | ADMIN | 팀장 권한 전체 + 계정 발급·비활성화·인수인계, 역할·팀 관리, 카테고리·회사 근무 정책, 타임시트 확정 |

역할은 3단계 계층(관리자 ⊃ 팀장 ⊃ 팀원)이며 **하이브리드**로 부여한다 — 관리자는 profiles.is_admin으로 전역 판정하고 팀장·팀원은 team_members.role로 팀별 부여한다. 다만 계층이 열어 주는 것은 **집계**이며, 팀원 업무 기록의 메모 원문은 누구에게도 열지 않는다(D-04). 상세는 [03_personas_roles.md](./03_personas_roles.md)를 따른다.

## 핵심 흐름

```
관리자 계정 발급(이메일·이름·팀·역할 지정) → 초대 수락·비밀번호 설정
  → 최초 로그인 초기 확인(시간대·근무시간·열람 범위 고지)
    → 팀장 업무 할당(난이도·제한 시간 부여)
      → 일별 근무시간 설정 → 그날의 근무 window 확정
        → 30분 경계 알림 → 빠른 기록(카테고리·메모·태스크 연결, 한 슬롯 다중 항목)
          → 일간·주간 타임테이블 회고 → 대시보드 당일 지표
            → 칸반·할 일·간트·WBS로 계획 조망 → 이슈 보고·태스크 승격
              → AI 업무 요약 → 효율 지표 6축·A~D 등급
                → 팀 관리 화면 집계 드릴다운(감사 로그 기록) → 타임시트 확정
                  → 메일 리포트·미기록 리마인더
                    → 퇴사 시 업무 인수인계 + 계정 비활성화
```

개인 루프("30분 기록 → 회고 → 효율")를 팀 루프("할당 → 수행·이슈 → 계획 뷰 → 관리·정산")가 감싸고, 그 바깥을 조직 루프("계정 발급 → 팀 편성 → 인수인계")가 감싼다.

## 22화면 구성

| # | 화면 코드 | 한글명 | 라우트 |
|---|-----------|--------|--------|
| 1 | AUTH-LOGIN | 로그인 | /login |
| 2 | AUTH-INVITE | 초대 수락·비밀번호 설정 | /invite |
| 3 | AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password |
| 4 | AUTH-RESET | 비밀번호 재설정 | /reset-password |
| 5 | ONB-SETUP | 최초 로그인 초기 확인 | /onboarding |
| 6 | DASH-HOME | 대시보드 | /dashboard |
| 7 | LOG-DAY | 일간 타임테이블 | /timetable |
| 8 | WEEK-HEATMAP | 주간 타임테이블 | /timetable/week |
| 9 | QUICK-MODAL | 빠른 기록 | (전역 오버레이) |
| 10 | BOARD-KANBAN | 칸반보드 | /board |
| 11 | BOARD-TODO | 할 일 | /board/todo |
| 12 | BOARD-GANTT | 간트 차트 | /board/gantt |
| 13 | BOARD-WBS | WBS 트리 | /board/wbs |
| 14 | TASK-DETAIL | 태스크 상세 | (보드 계열 화면 내 제자리 패널) |
| 15 | AI-SUMMARY | AI 업무 요약 | /summary |
| 16 | EFF-STATS | 효율 지표 | /efficiency |
| 17 | TEAM-MAIN | 팀 관리 | /team |
| 18 | TEAM-MEMBER | 팀원 상세 | (TEAM-MAIN 내 제자리 패널) |
| 19 | TEAM-TIMESHEET | 타임시트(달력) | /timesheet |
| 20 | ADMIN-USERS | 직원 관리 | /admin/users |
| 21 | ADMIN-TEAMS | 팀 관리(전사) | /admin/teams |
| 22 | SET-MAIN | 설정 | /settings |

- 비인증 접근을 허용하는 화면은 AUTH-LOGIN·AUTH-INVITE·AUTH-FORGOT·AUTH-RESET 4본이며, 미인증 루트(/) 접근은 /login으로 보낸다.
- 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.
- 화면 코드 없는 화면 내 요소: 기록 작성·수정 모달, 휴가 등록 다이얼로그, 근무시간 설정 다이얼로그, 태스크 생성 모달, 이슈 스레드, 태스크 이력 섹션, 좌측 2depth 네비게이션 바, 모바일 드로어, **태스크 댓글 섹션, 첨부파일 섹션**(결정0726 — TASK-DETAIL 내 요소로 흡수, 화면 코드 신설 없음).
- /board는 칸반·할 일·간트·WBS 4탭 허브이며 별도 생성 페이지를 두지 않는다(D-14).

## 기술 스택 요약

**Next.js 16.2**(App Router) · TypeScript(strict) · **Supabase**(PostgreSQL 17 · Auth · RLS · Realtime · Storage) · **Vercel**(배포·크론) · TanStack Query · Tailwind CSS · dnd-kit · Recharts · date-fns + date-fns-tz · Zod · **Vercel AI SDK**(@ai-sdk/google 기본, env 교체) · **Nodemailer**(네이버 SMTP) · Material Symbols.

조회는 TanStack Query + Supabase 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write(RLS + CHECK)와 원자·복합 연산 RPC, LLM·메일·크론·관리자 경로는 Route Handler(Node.js 런타임)다. Server Actions는 채택하지 않는다. 상세는 [../08_tech_stack/README.md](../08_tech_stack/README.md)를 따른다.

## 관련 문서

- [02_goals_scope.md](./02_goals_scope.md) — 목표·완료 기준·In/Out 범위
- [03_personas_roles.md](./03_personas_roles.md) — 역할 3단계·접근 권한 4단계
- [04_domain_map.md](./04_domain_map.md) — 12 도메인 지도·의존 관계
- [06_design_decisions.md](./06_design_decisions.md) — 확정 의사결정 18건
- [../02_features/README.md](../02_features/README.md) — 150개 기능 전체 명세
- [../07_screen/README.md](../07_screen/README.md) — 22화면 명세 정본
