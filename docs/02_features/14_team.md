# TEAM — 팀·권한

> **대상**: 팀·권한(TEAM) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/team · daylog/src/app/(app)/admin/users · **daylog/src/app/(app)/admin/managers** · daylog/src/app/(app)/timesheet · daylog/src/components/team · daylog/src/components/admin(**AdminManagersView · AdminManagerDialogs** 포함) · daylog/src/components/timesheet · daylog/src/lib/data/mutations/team.ts · daylog/src/lib/data/admin.ts · **daylog/src/app/api/admin/managers/route.ts · _lib/accounts.ts · _lib/guard.ts · invite/route.ts** · db_migration/0840 · 1040
> **개정일**: 2026-08-06 — **계정 계층 3단 확정**(D-34 운영/시스템 관리자 분리 · sys_admin → admin → 팀장·팀원): **F-TEAM-19 신설**(관리자 계정 발급·목록 — ADMIN-MANAGERS · requireSysAdmin)으로 18 → **19기능** · F-TEAM-11의 "admin 부여" 축 **폐지**(발급 폼 스위치 제거 · 서버가 403 거부) · 에러 코드 **team.not_sys_admin** 등재로 team 11 → **12종**
> **개정일**: 2026-08-01 — 팀원 현황 표를 11열(관리자)/10열(팀장)·전 셀 중앙 정렬로 정정(커밋 7f9182c) · 타임시트 기록률이 기록 있는 날에만 표시됨을 반영 · 태스크 잠금 컬럼을 9종으로 갱신 · 연계 기능 ID를 재채번 결과로 갱신(TEAM은 번호 불변)

teams·team_members 위에 역할 3단계(관리자 ⊃ 팀장 ⊃ 팀원)를 얹는다. 역할 모델은 **하이브리드**다 — 관리자 여부만 profiles.is_admin으로 전역 판정하고 팀장·팀원은 team_members.role에 팀별로 둔다. 팀장·관리자는 팀원 업무 기록의 메모 원문을 열람하지 않는다 — 반환 타입에 메모를 담지 않는 security definer 집계 함수(team_overview·member_summary·member_task_entries)만 노출해 타입 수준에서 유출 경로를 없애며, 호출은 team_access_logs에 감사 행을 남긴다. 계정은 관리자가 초대로 발급하고 퇴사자는 비활성화(ban)를 기본으로 하며, 업무 일괄 인수인계가 뒤따른다. 타임시트(TEAM-TIMESHEET · /timesheet)는 **관리자 전용 온디맨드 조회 화면**이다 — 확정·재확정·인쇄는 존재하지 않는다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-TEAM-01** | 팀 관리 접근·관리 대상 팀 선택(리더/admin 원천 분리) | TEAM-MAIN(/team)은 리더 이상만 도달한다(useTeamRole=useMyTeams+useIsAdmin). 리딩 팀이 사라진 강등 상태에서는 team.not_leader 안내를 보인다. ADMIN은 /api/admin/teams 전체를, LEADER는 리딩 팀만 선택 대상으로 삼는다(2개 이상이면 셀렉트, 1개면 이름만) — admin은 팀 소속 의무가 없어 별도 원천을 쓴다 | P0 |
| **F-TEAM-02** | 팀 생성(admin) | 이름 1~50자 검증 후 teams INSERT + RETURNING한다. 성공 시 myTeams·adminTeams만 무효화하고 생성 팀을 곧바로 선택한다. 비ADMIN 시도는 team.not_admin(403, RLS teams_insert=is_admin()) | P0 |
| **F-TEAM-03** | 팀원 배정(admin — 미배정자 목록·중복 정제) | 어느 팀에도 속하지 않은 사용자 목록에서 사용자·팀·역할(LEADER/MEMBER)을 골라 team_members INSERT한다. 이미 배정된 사용자는 common.conflict(409, "역할 변경을 쓰라"로 정제)다. 부수효과로 본인에게 TEAM_ASSIGNED, 팀 리더 전원에게 TEAM_MEMBER_JOINED 알림이 발화한다 | P0 |
| **F-TEAM-04** | 팀원 현황 표(관리자 11열·팀장 10열·중앙 정렬)·정렬·총원 카운트 | 공통 10열은 표시명·이메일·역할·근무시간·최근 기록일·미해결 이슈·미완료 태스크·마감 초과·효율(현재)·휴가(최근 30일)이며 **관리자에게만 "관리" 열이 하나 더 붙어 11열**이 된다. **헤더·본문 전 셀이 중앙 정렬**이고 숫자 열·액션 열의 우측 정렬 예외는 남아 있지 않다(커밋 7f9182c). 축 3개(기간 무관 4종 1왕복 · team_overview RPC 1회 · 휴가 집계 1회)로 팀원 수와 무관한 고정 왕복이다. 헤더 버튼으로 정렬 키·방향을 바꾸며 null은 항상 뒤로(동률은 표시명), "총 N명 · 리더 x · 팀원 y"를 상태 영역으로 표시한다. 마감 초과는 마감 시각이 지난 미완료를 세므로 오늘 마감이라도 시각 전이면 지연이 아니다 | P0 |
| **F-TEAM-05** | 인라인 역할 변경·팀원 프로필 수정(admin) | ADMIN에게만 역할 셀이 <select>(LEADER/MEMBER 두 값)로 열린다. **이 셀렉트는 team_members.role만 바꾸며 관리자 권한을 내리지 못한다** — 관리자 판정 정본은 profiles.is_admin이고 역할 enum에는 ADMIN 값이 없다. 실패 시 화면이 team.not_admin을 "마지막 관리자는 강등·제명할 수 없습니다" 문안으로 정제한다. 팀원 프로필 수정(표시명 1~30자·근무시간, 종료>시작 검증, CHECK 위반은 settings.invalid_work_hours/422로 정제)도 admin 전용이며 시간대는 본인만 변경 가능하다고 안내한다. 역할 변경 성공 시 ROLE_CHANGED 알림이 발화한다 | P0 |
| **F-TEAM-06** | 팀원 제명(미완료 태스크 가드) | 확인 다이얼로그 후 team_members DELETE한다. **미완료 태스크가 있으면 team.member_has_tasks(409)로 제명 자체를 거부한다.** 기록·휴가는 보존된다 | P0 |
| **F-TEAM-07** | 팀 지표 팝업 4종(이슈·미완료·마감 초과·휴가 — 서버 쪽·실측 행수·행 이동) | 미해결 이슈 수·미완료 태스크 수·마감 초과 태스크 수·휴가(최근 30일, 반차 0.5 가중) 수치 셀 클릭 시 서버 쪽 나눔 목록 팝업을 연다. **관리자 분기 밖이라 팀장도 연다.** 이슈 팝업 행은 클릭·Enter·Space로 그 태스크 상세로 이동하며(이동 후 팝업이 닫힌다), 쪽당 행 수는 다이얼로그 가용 CSS 높이를 실측해 5~30 사이에서 연속 산출한다. 각 팝업의 빈 상태는 "표에 표시된 이후 상태가 바뀌었을 수 있습니다" 계열 문구로 표 수치와의 시차를 설명한다 | P1 |
| **F-TEAM-08** | 팀원 드릴다운(4탭·기간 피커·URL 딥링크·감사 고지) | 행 클릭(Enter/Space)으로 ?member={userId}를 URL에 실어 우측 드로어를 연다(URL이 열림 상태의 정본 · 공통 다이얼로그가 아니라 자체 포털 오버레이). 기간 피커(월 이동·직접 입력, from>to면 조회를 보내지 않고 사유만 인라인 표시)와 기록·분포·휴가·효율 4탭을 제공하며, 기록 탭은 member_summary(definer) 값을 쓰고 "집계만 열람합니다 — 업무 기록의 메모 원문은 반환 타입에 없습니다. 이 조회는 감사 원장에 남습니다."를 병기한다. 효율 탭은 v6 3축을 그대로 보이고 표본 부족·재정규화 사유도 함께 적는다. 호출 1건당 team_access_logs에 1행이 남는다 | P0 |
| **F-TEAM-09** | 직원 관리 접근 게이트(proxy+Route Handler 이중) | proxy가 비admin을 /dashboard로 돌리고, 모든 /api/admin/*는 **세션으로 profiles.is_admin을 먼저 판정한 뒤에만** service role 클라이언트를 만든다(미인증 401 / 비admin 403) | P0 |
| **F-TEAM-10** | 직원 목록 조회(상태 합성·필터·검색·카운트·표식) | profiles+team_members+auth.users(Admin API listUsers 페이지 순회)를 합성한다. 상태는 ban→INACTIVE, 미수락→INVITED(24h 초과는 "만료" 뱃지), 그 외 ACTIVE다. 상태 필터 칩 4종(전체·활성·초대중·비활성), 이름·이메일 검색, "표시 N명 · 총 M명" 카운트를 제공한다 | P0 |
| **F-TEAM-11** | 직원 초대 발급(원자 시드·보상 삭제 · **팀장·팀원 전용**) | 이메일·이름(1~30자)·팀·역할로 inviteUserByEmail(리다이렉트 {SITE_URL}/invite) 후 profiles·team_members·notification_settings·mail_settings 4건을 멱등 시드한다. 시드 실패 시 계정을 보상 삭제한다. 중복 이메일은 auth.email_already_registered(409)다. **2026-08-06에 admin 부여 축이 폐지됐다** — 발급 폼의 "관리자 권한 부여" 스위치가 제거됐고 서버도 body.isAdmin===true를 **team.not_sys_admin(403)으로 거부**한다("관리자 계정은 이 경로로 발급할 수 없습니다. 시스템 관리자의 '관리자 관리'에서 발급합니다."). 조용히 무시하지 않고 거부하는 이유는 호출부가 "권한을 줬다"고 오해한 채 권한 없는 계정을 발급하게 되기 때문이다. 이 라우트는 admin 세션이 통과하므로 isAdmin을 계속 받으면 **admin이 admin을 만드는 경로**가 남아 계층이 무너진다. 팀 역할로는 여전히 ADMIN을 발급하지 않는다(user_role에 값이 없다) | P0 |
| **F-TEAM-12** | 초대 재발송·취소 | 미수락 초대 재발송은 이름·팀·역할·is_admin을 보존한 채 계정을 삭제 후 재초대·재시드한다(GoTrue가 기존 계정 재초대를 거부해 계정 id가 바뀐다). 취소는 확인 다이얼로그 후 계정·시드를 함께 삭제한다(이미 수락된 계정은 400, 자기 계정 취소는 403) | P1 |
| **F-TEAM-13** | 계정 비활성화·재활성화(자기/마지막 admin 보호·재활성화 알림) | ban_duration=876000h(≈100년)로 로그인만 차단한다(기록·태스크·보고는 보존). **자기 자신**과 **마지막 관리자**는 403으로 거부한다. 재활성화는 ban_duration="none"이며 성공 후 대상자에게 ACCOUNT_REACTIVATED 알림이 발화한다(actor==수신자면 생략) | P0 |
| **F-TEAM-14** | 업무 일괄 인수인계(단일 트랜잭션·미리보기) | 활성 계정 중 대상자 본인을 뺀 후보에서 인수자를 골라 handover_user RPC를 **세션 클라이언트로** 호출한다(service role로 부르면 auth.uid()=NULL이라 거부). 미완료 태스크와 그에 달린 이슈만 옮기고 업무 기록은 연결만 해제한다. 대상자 선택 시 미완료 태스크 건수를 미리보기로 표시하고(0건이면 멱등 실행 안전) 단일 트랜잭션으로 실행한다. 인수자 팀 미소속(422)·부재/비활성(422)·비admin(403)을 코드별로 구분한다 | P0 |
| **F-TEAM-15** | 타임시트 접근·팀·대상자 선택(admin 전용) | TEAM-TIMESHEET(/timesheet)는 **ADMIN 단독 라우트**다. admin 여부와 전체 팀 로딩을 모두 기다린 뒤 비ADMIN(강등)에는 "열람 권한 없음", ADMIN인데 팀 0개에는 "아직 팀이 없습니다"를 표시한다. 팀 셀렉트는 2개 이상일 때만 노출되며 팀원 0명이면 대상자 셀렉트가 비활성이다 | P1 |
| **F-TEAM-16** | 타임시트 달력(월 이동·드래그 기간 선택·셀 요약·키보드 탐색) | 이전·다음 달·"이번 달" 버튼(월 이동 시 선택 범위를 그 달 전체로 재설정한다)과 "이 달 전체" 버튼을 둔다. **클릭은 읽기(일자 상세), 드래그는 기간 선택**이며(포인터 해제를 창에서 받아 격자 밖에서 놓아도 매달리지 않고 from≤to를 구조로 보장, 터치는 드래그 미사용) 셀은 점유 시간(투입 시간이 다를 때만 병기)·기록률 바·공휴일·휴가 뱃지를 보인다. **기록률은 점유가 있는 날에만 표시**하고 나머지는 바·퍼센트 블록 자체를 렌더하지 않는다 — 미기록일은 점유 칸의 "—"와 "미기록" 라벨이 사실을 전한다(아직 오지 않은 날까지 0%로 채우면 실제 기록이 있는 날의 값이 묻힌다). 로빙 tabindex로 ←→(±1일)·↑↓(±7일)·Home/End·Enter/Space 키보드 탐색을 지원한다 | P1 |
| **F-TEAM-17** | 일자 상세 팝업·기간 지정·선택 요약·집계 표 | 셀 클릭(Enter/Space)으로 점유·투입·기록률·동시 진행 밀도 4칸과 근거(분모)를 펼치는 일자 상세 팝업을 연다. "시작일로 지정"·"종료일로 지정"·"이 날만 선택" 3버튼으로 기간을 지정하고, 선택 요약 스트립(선택 일수·근무일수·휴가일수·총 점유/투입 시간·평균 동시 진행 밀도)과 카테고리별·태스크별 집계 표를 제공한다 | P1 |
| **F-TEAM-18** | 타임시트 조회 전용 원칙(확정·인쇄 폐지·member_summary 단일 원천)·빈 상태 | 확정·재확정·인쇄 기능을 두지 않는다 — 값은 언제나 지금 기록 기준 온디맨드 집계이며, 달력과 표가 같은 member_summary(definer) 결과를 공유해 두 표면의 값이 갈리지 않는다. 기록·휴가·공휴일이 모두 없는 기간도 표를 감추지 않고 0으로 표시하며 사유 문구를 병기한다 | P1 |
| **F-TEAM-19** | 관리자 계정 발급·목록(ADMIN-MANAGERS · sys_admin 전용) | 계정 계층 **sys_admin → admin → 팀장·팀원**의 첫 단계다. /admin/managers는 proxy의 **SYS_ADMIN 게이트**가 비sys_admin(관리자 포함)을 /dashboard로 돌리고, 최종 강제는 Route Handler의 **requireSysAdmin**(requireAdmin과 같은 순서로 service role 생성 전에 profiles.is_sys_admin 재확인)이다. 목록은 /api/admin/managers GET → listAccounts(adminOnly)로 직원 관리와 **같은 합성 모듈**을 쓰고 필터만 라우트가 정한다 — 로직을 복제하면 초대 만료 휴리스틱·상태 판정이 두 곳에서 흘러 같은 계정이 화면마다 다른 상태로 보인다. 표는 5열(표시명·이메일·상태·**발급일**·최근 로그인)이고 **팀·역할 열이 없다** — admin은 조직 축에서 전역이라 team_members 행이 없다(실측). 발급 폼의 입력은 **이메일·이름 2종뿐**이며 팀·역할이 없고, seedInvitedAccount의 team_members 단계를 건너뛴다. 실패 시 계정을 보상 삭제하고 **삭제 전에 원인 문안을 확정**해 보상 삭제가 원인 오류를 덮지 않게 한다. **이 화면이 하지 않는 것**: 초대 재발송(그 라우트가 대상의 team_members를 읽어 재시드하는데 관리자 계정은 정의상 팀이 없다)·초대 취소·비활성화·재활성화·인수인계(전부 requireAdmin이라 sys_admin 세션은 403이고, 계층상 계정 운영은 admin의 일이며 admin은 ADMIN-USERS에서 전건을 다룬다). **admin이 admin을 만들 수 없는 것은 3중 강제**다 — requireSysAdmin · invite의 isAdmin 폐지 · DB(profiles_admin_guard + profiles_admin_axes_exclusive_chk) | P1 |

---

## 열람 경계

| 대상 | 팀원 본인 | 팀장(리딩 팀) | 관리자(전사) |
|------|-----------|---------------|--------------|
| 업무 기록 메모 원문 | 열람 | **불가** | **불가** |
| 카테고리별 시간·기록률·효율 집계 | 열람 | 집계 함수 경유(감사 기록) | 집계 함수 경유(감사 기록) |
| 태스크 | 열람 + **상태(status)만** 수정(잠금 9컬럼 제외) | 읽기 확장 + 생성·할당·잠금 컬럼 편집·의존 링크 편집 | 읽기 확장 + 좌동(범위가 전사) |
| 휴가·일별 근무시간·알림 설정 | 열람·수정 | 읽기 확장(쓰기 불가) | 읽기 확장(쓰기 불가) |
| 타임시트(온디맨드 집계) | 없음(본인 확정본 개념 자체가 없다) | 없음 | 조회 전용 |

- 집계 함수 호출은 예외 없이 team_access_logs에 감사 행을 남긴다.
- 관리자는 팀장 권한의 상위집합이며 차이는 열람 범위가 리딩 팀이 아니라 전사라는 점이다.
- 팀원이 팀 화면·직원 관리·타임시트에 접근하면 proxy 게이트와 RLS·함수 검증이 함께 거부한다.

---

## 흐름

```
계정 계층(2026-08-06 확정):
  sys_admin → 관리자 계정 발급(F-TEAM-19 · ADMIN-MANAGERS · requireSysAdmin)
    → admin → 팀장·팀원 계정 발급(F-TEAM-11 · ADMIN-USERS · requireAdmin)
  ※ admin이 admin을 만드는 경로는 없다(라우트 가드 · isAdmin 플래그 폐지 · DB CHECK 3중)

관리자 계정 발급(F-TEAM-11) → 초대 수락·온보딩(F-AUTH-07·F-ONB-05)
  → 배정 변경·역할 변경·제명(F-TEAM-05·06)

팀장 할당(F-BOARD-02): 담당자=팀원 · 생성자=팀장 · 팀=리딩 팀
  → 팀원 보드에 노출 → 기록 저장 시 자동 착수
    → 담당자 이슈 보고(F-TASK-06) → 해결 또는 태스크 승격(F-TASK-07·08)
    → 재지정이 필요하면 reassign_task(F-BOARD-25) — 기록은 이관하지 않고 연결만 해제

팀 관리(F-TEAM-01·04): 팀원 현황 표 → 팀원 선택
  → 집계 드릴다운(F-TEAM-08) — 메모 원문 없음 · definer 함수 반환값만
    → 열람 감사 기록(team_access_logs)

퇴사: 인수인계 미리보기·실행(F-TEAM-14) → 비활성화(F-TEAM-13) → 재활성화 가능

타임시트(F-TEAM-15~18): 관리자 → 대상자·달력 기간 선택 → member_summary 온디맨드 집계 조회
```

---

## 관련 테이블

**teams** · **team_members**(복합 키·역할) · **team_access_logs**(append-only 열람 감사) · **tasks**(담당자·팀·생성자·난이도·시작일·**마감 시각 due_at** — 제한 시간 컬럼은 0630에서 삭제) · **task_issues**(미해결 집계) · **profiles**(표시명·이메일·관리자 판정) · **leaves**(팀 휴가 캘린더) · **daily_work_schedules**(근무 스케줄 열람) · **holidays**(캘린더·타임시트 표기) · **work_logs**·**work_log_entries**(집계 함수 내부 원천 — 직접 열람 대상 아님)

집계 함수(definer): **team_overview** · **member_summary** · **member_task_entries**. private 헬퍼: **led_team_ids** · **my_team_ids** · **is_admin** · **is_sys_admin**(0800 — 계정 계층 판정) · **is_my_member** · **shares_team**. RPC: **handover_user**. 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../05_database/12_teams.md](../05_database/12_teams.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| team.not_admin | 403 | 관리자 권한이 필요한 작업(팀 생성·역할 변경·제명·발급·비활성화·인수인계)을 비관리자가 시도(F-TEAM-02·05·06·09) · 자기 계정 비활성화·초대 취소 시도 · 마지막 관리자 비활성화 시도(F-TEAM-13) |
| **team.not_sys_admin** | 403 | 비sys_admin이 /api/admin/managers를 호출(requireSysAdmin) · **admin이 /api/admin/invite에 isAdmin=true를 실어 관리자 발급을 시도**(F-TEAM-11·19). 두 경우 모두 서버가 한국어 문안으로 정제해 내려주므로 원시 코드가 화면에 노출되지 않는다 |
| team.not_leader | 403 | 팀장 권한이 필요한 조회를 팀원이 시도, 또는 리딩 팀이 사라진 상태(F-TEAM-01·08) |
| team.member_has_tasks | 409 | 미완료 태스크가 남아 있는 팀원 제명 시도(F-TEAM-06) |
| team.team_has_tasks | 409 | 태스크가 남은 팀 삭제 시도(F-TEAM-02) |
| team.handover_target_not_member | 422 | 인수자가 이관 대상 태스크의 소속 팀에 없음(F-TEAM-14) |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성 계정이거나 대상자 본인(F-TEAM-14) |
| settings.invalid_work_hours | 422 | 팀원 프로필 수정 시 근무 종료 ≤ 시작(F-TEAM-05) |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(F-TEAM-11) |
| auth.invite_failed | 502 | 초대 메일 발송·Auth 사용자 생성·재시드 실패(F-TEAM-11·12) |
| common.conflict | 409 | 이미 배정된 사용자의 중복 배정 시도(F-TEAM-03) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행) |

마지막 관리자 보호는 **앱 경로가 담당한다** — 계정 비활성화 라우트가 관리자 수를 세어 1 이하면 team.not_admin(403)으로 끊는다(F-TEAM-13). DB에도 같은 불변식을 지키는 가드(profiles_last_admin_guard)가 있으나 **앱에 profiles.is_admin을 UPDATE하는 경로가 없어 발화하지 않으므로** 그 코드는 에러 코드 전수에 넣지 않는다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [06_board_tasks.md](./06_board_tasks.md) | 할당·재지정·난이도·이슈는 태스크에 기록되며(F-TASK-06~08) 잠금 9컬럼의 화면 반영도 그쪽 정본이다(F-BOARD-28) |
| [08_efficiency.md](./08_efficiency.md) | 팀원·전사 효율 조회와 열람 감사(F-EFF-07·08) |
| [03_worklog.md](./03_worklog.md) | 집계 함수의 원천이자 타임시트 온디맨드 집계의 유일한 원천 |
| [09_settings.md](./09_settings.md) | 열람 고지 상시 노출의 문안 정본(F-SET-06) · 팀원 프로필 수정이 같은 근무시간 검증을 쓴다(F-SET-03) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 계정 발급 시 팀·역할 지정, 온보딩 완료 알림 수신자(F-ONB-05) |
| [15_notifications.md](./15_notifications.md) | 팀·계정 그룹 알림 6종(TEAM_ASSIGNED·TEAM_MEMBER_JOINED·TEAM_REMOVED·ROLE_CHANGED·MEMBER_ONBOARDED·ACCOUNT_REACTIVATED)의 발화처 |
| [11_common.md](./11_common.md) | 역할 기반 관리 섹션 노출(F-CMN-03) · sysAdminOnly 항목 판정 축 |
| [12_permission_matrix.md](./12_permission_matrix.md) | 역할 × 화면 × 테이블 권한 요약 뷰 |
| [18_bug_reports.md](./18_bug_reports.md) | sys_admin 축의 정의·상호배타 CHECK·부여 경로(0840 → **0860에서 sys_admin으로 복원**)·첫 계정 시드(1040). **0860 이후 sys_admin ⊃ admin**이므로 이 문서(팀 관리)의 admin 표면은 sys_admin에게도 그대로 열린다. 그 축을 쓰는 다른 표면(버그리포트 처리)의 정본이다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/17_team.md](../03_requirements/17_team.md)
- 화면 정본: [../07_screen/12_team.md](../07_screen/12_team.md) · [../07_screen/13_admin.md](../07_screen/13_admin.md)
- 데이터 정본: [../05_database/12_teams.md](../05_database/12_teams.md)
- API 정본: [../06_api/12_team.md](../06_api/12_team.md) · [../06_api/15_admin.md](../06_api/15_admin.md)
- 팀 RBAC 위협 모델: [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
