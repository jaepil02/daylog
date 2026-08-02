# 제품 한 장 요약

> **대상**: 전원·신규 합류자·평가자
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 시간 축을 둘로 줄이고(배분 투입 분 폐지) 효율 v6 3축·10분 입력 격자·의존관계 링크·dhtmlx 간트를 반영했으며, 폐지된 제한 시간·생산성 가중치 서술을 걷어냈다
> **원천**: [../README.md](../README.md)(고정 기준·전역 불변식) · [06_design_decisions.md](./06_design_decisions.md)(확정 의사결정 D-01~D-29) · 라이브 실측(2026-08-01 · HEAD 7f9182c)

DayLog가 무엇이고 누구를 위한 것이며 어떤 흐름으로 쓰이는지를 한 장으로 담는다. 세부 기능은 [../02_features/README.md](../02_features/README.md), 화면은 [../07_screen/README.md](../07_screen/README.md)가 정본이다.

## 무엇인가

**DayLog(데이로그)**는 30분 단위로 업무를 질의·기록하고 그 기록을 타임테이블·AI 요약·효율 지표로 되돌려 주는 **사내 업무관리 웹 서비스**다. 개인의 기록 루프를 팀 루프(할당 → 수행·이슈·협업 → 계획 뷰 → 관리)가 감싸고, 그 위를 인앱 알림이 실시간으로 연결하며, 관리자·팀장·팀원 3단계 하이브리드 RBAC 위에서 동작한다.

기록의 최소 단위는 **30분 슬롯**이다. 한 슬롯에 업무를 여러 개 기록하는 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이며, 30분을 쪼개 나누지 않고 각 항목이 30분을 온전히 갖는다. 시간을 두 축으로 본다 — **투입 분**(항목이 놓인 슬롯당 30 · 업무별 소요)이 카테고리 분포·태스크 투입 시간의 입력이 되고, **점유 분**(기록 슬롯 수 × 30 · 사용자가 소비한 시간)이 기록률·총 기록 시간의 근거가 된다. 병행 정도는 **동시 진행 밀도**로 따로 내며 표시 전용이다.

입력 격자는 자리마다 다르다 — 업무 기록 슬롯은 **30분 고정**, 근무시간·제외 시간대·출근 창 같은 설정 계열은 **10분 단위**, 태스크 마감은 **정시 단위 시각(due_at)** 이다.

DayLog는 **근태 시스템이 아니다.** 자율출근제의 일별 근무시간은 "그날 근무하기로 한 시간대"를 선언하는 값이며 출근 사실을 기록하지 않는다. 효율 지표의 분모도 출근 여부가 아니라 선언된 근무 window와 달력(주말·공휴일·휴가)만으로 결정한다.

검증은 자동화 테스트가 아니라 **실브라우저 조작 + Supabase DB 행 대조**로 수행한다.

## 누구를 위한 것인가

| 사용자 | 역할 | 주요 목적 |
|--------|------|-----------|
| 팀원 | MEMBER | 30분 단위 업무 기록·회고·효율 추적. 할당받은 태스크 수행·이슈 보고, 댓글·첨부로 협업 참여, 알림센터로 이벤트 확인. **태스크에서 바꿀 수 있는 것은 진행 상태 하나다** |
| 팀장 | LEADER | 업무 할당·난이도·기간(시작일·마감 시각) 지정, 태스크 선후행 링크 편집, 팀원 집계 조회, 간트·WBS 계획 조망, 이슈 해결·태스크 승격 |
| 관리자 | ADMIN | 팀장 권한 전체 + 계정 발급·비활성화·인수인계, 역할·팀 관리, 카테고리·회사 근무 정책, 타임시트 온디맨드 조회 |

역할은 3단계 계층(관리자 ⊃ 팀장 ⊃ 팀원)이며 **하이브리드**로 부여한다 — 관리자는 profiles.is_admin으로 전역 판정하고 팀장·팀원은 team_members.role로 팀별 부여한다. 다만 계층이 열어 주는 것은 **집계**이며, 팀원 업무 기록의 메모 원문은 누구에게도 열지 않는다(D-04). 상세는 [03_personas_roles.md](./03_personas_roles.md)를 따른다.

## 핵심 흐름

```
관리자 계정 발급(이메일·이름·팀·역할 지정) → 초대 수락·비밀번호 설정
  → 최초 로그인 초기 확인(시간대·근무시간·열람 범위 고지)
    → 팀장 업무 할당(난이도·시작일·마감 시각 부여, 선후행 링크 연결)
      → 일별 근무시간 설정 → 그날의 근무 window 확정
        → 전역 FAB 수동 빠른 기록(카테고리·메모·태스크 연결, 한 슬롯 다중 항목)
          → 일간·주간(뷰 토글) 타임테이블 회고 → 대시보드 당일 지표
            → 칸반·간트·WBS로 계획 조망 → 이슈 보고·해결·태스크 승격 → 댓글·첨부로 협업
              → AI 업무 요약 → 효율 지표 3축·A~D 등급
                → 팀 관리 화면 집계 드릴다운(감사 로그 기록) → 타임시트 온디맨드 조회
                  → 메일 리포트·미기록 리마인더 · 알림센터 실시간 도달·스누즈
                    → 퇴사 시 업무 인수인계 + 계정 비활성화
```

개인 루프("30분 기록 → 회고 → 효율")를 팀 루프("할당 → 수행·이슈·협업 → 계획 뷰 → 관리")가 감싸고, 알림이 그 사이를 실시간으로 잇는다. 그 바깥을 조직 루프("계정 발급 → 팀 편성 → 인수인계")가 감싼다.

## 20화면 구성

| # | 화면 코드 | 한글명 | 라우트/표면 |
|---|-----------|--------|--------|
| 1 | AUTH-LOGIN | 로그인 | /login |
| 2 | AUTH-INVITE | 초대 수락·비밀번호 설정 | /invite |
| 3 | AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password |
| 4 | AUTH-RESET | 비밀번호 재설정 | /reset-password |
| 5 | ONB-SETUP | 최초 로그인 초기 확인 | /onboarding |
| 6 | DASH-HOME | 대시보드 | /dashboard |
| 7 | LOG-DAY | 타임테이블(일간 + 주간 히트맵 뷰) | /timetable |
| 8 | QUICK-MODAL | 빠른 기록 | 전역 오버레이(FAB) |
| 9 | BOARD-KANBAN | 칸반보드 | /board |
| 10 | BOARD-GANTT | 간트 차트 | /board/gantt |
| 11 | BOARD-WBS | WBS 트리 | /board/wbs |
| 12 | TASK-DETAIL | 태스크 상세 | /board?task={id} 제자리 패널 |
| 13 | AI-SUMMARY | AI 업무 요약 | /summary |
| 14 | EFF-STATS | 효율 지표 | /efficiency |
| 15 | TEAM-MAIN | 팀 관리 | /team |
| 16 | TEAM-MEMBER | 팀원 상세 | /team?member={id} 제자리 패널 |
| 17 | TEAM-TIMESHEET | 타임시트(온디맨드 조회) | /timesheet |
| 18 | NOTIF-LIST | 알림센터 | /notifications |
| 19 | SET-MAIN | 설정 | /settings |
| 20 | ADMIN-USERS | 직원 관리 | /admin/users |

- 비인증 접근을 허용하는 화면은 AUTH-LOGIN·AUTH-INVITE·AUTH-FORGOT·AUTH-RESET 4본이며, 미인증 루트(/) 접근은 /login으로 보낸다.
- 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.
- 화면 코드 없는 화면 내 요소는 **24종**(오버레이 20 + 섹션·전역 4)이며 전수 정본은 [../07_screen/README.md](../07_screen/README.md)다. 오버레이 축으로만 세면 23종이고 **두 집합은 다르므로 수치를 섞어 쓰지 않는다**.
- /board는 칸반·간트·WBS 3탭 허브다(D-20). /timetable/week·/board/[id]는 리다이렉트 스텁이며 화면이 아니다.

## 기술 스택 요약

**Next.js 16.2**(16.2.10, App Router) · React 19.2 · TypeScript(strict) · **Supabase**(PostgreSQL 17 · Auth · RLS · Realtime 등재 3종 · Storage 버킷 2종) · **Vercel**(배포·크론 4종) · TanStack Query 5 · Tailwind CSS v4 · **dhtmlx 간트** · dnd-kit · Recharts · date-fns + date-fns-tz · Zod 4 · **ai SDK**(@ai-sdk/anthropic, 모델명 env 교체) · **nodemailer**(네이버 SMTP) · material-symbols · fontsource 셀프호스팅.

조회는 TanStack Query + Supabase 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write(RLS + CHECK)와 원자·복합 연산 RPC(29종), LLM·메일·크론·관리자 경로는 Route Handler(Node.js 런타임, 16본)다. Server Actions는 채택하지 않는다. 상세는 [../08_tech_stack/README.md](../08_tech_stack/README.md)를 따른다.

## 관련 문서

- [02_goals_scope.md](./02_goals_scope.md) — 목표·In/Out 범위
- [03_personas_roles.md](./03_personas_roles.md) — 역할 3단계·접근 권한 4단계
- [04_domain_map.md](./04_domain_map.md) — 13 도메인 지도·의존 관계
- [06_design_decisions.md](./06_design_decisions.md) — 확정 의사결정 D-01~D-29
- [../02_features/README.md](../02_features/README.md) — 161개 기능 전체 명세
- [../07_screen/README.md](../07_screen/README.md) — 20화면 명세 정본
