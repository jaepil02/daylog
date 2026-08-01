# 12. 팀 (TEAM)

> **대상**: TEAM-MAIN · TEAM-MEMBER (+ 화면 내 요소 5종 — MetricDialog · 팀 만들기 · 팀원 배정 · 팀원 제명 · 팀원 프로필 수정)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 팀원 표를 역할별 11열·10열로 확정하고 전 셀 중앙 정렬 반영(커밋 7f9182c) · TEAM-MEMBER 효율 탭을 v6 3축으로 교체 · 관리 다이얼로그 4종을 화면 내 요소로 등재
> **원천**: daylog/src/app/(app)/team/page.tsx · components/team/{TeamView,TeamMemberTable,MemberDrilldown,MetricDialog,TeamDialogs}.tsx (.omc/handoffs/asbuilt/component_facts.md §7 · screen_verify_20260801.md §2.8 · app_facts.md §1.12.A)

---

## TEAM-MAIN — 팀 관리

| 항목 | 내용 |
|------|------|
| 화면코드 | TEAM-MAIN |
| 라우트 | /team |
| 접근권한 | 비인증 차단→/login / 팀원 차단→403 / 팀장 허용(리딩 팀) / 관리자 허용(전사) |
| 우선순위 | P0 |

**목적**: 팀장·관리자가 팀원 현황을 조회하고 배정·역할·제명을 관리한다.

**진입경로**: 네비 "팀"(팀장·관리자만 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 팀 관리 접근·관리 대상 팀 선택 | useTeamRole(=useMyTeams+useIsAdmin)로 실효 역할 판정. ADMIN은 /api/admin/teams 전체, LEADER는 리딩 팀만(2개 이상이면 셀렉트, 1개면 이름만). 리딩 팀이 사라진 강등 상태는 team.not_leader 안내 | F-TEAM-01 |
| 팀 만들기(admin) | 이름 1~50자 검증 후 teams INSERT+RETURNING, 생성 팀을 곧바로 선택. 비ADMIN 시도는 team.not_admin(403) | F-TEAM-02 |
| 팀원 배정(admin) | 어느 팀에도 속하지 않은 사용자 목록에서 사용자·팀·역할(LEADER/MEMBER) 선택 → team_members INSERT. 이미 배정된 사용자는 common.conflict(409, "역할 변경을 쓰라"로 정제) | F-TEAM-03 |
| 팀원 현황 표 조회(역할별 11열·10열) | 지표 10열은 표시명·이메일·역할·근무시간·최근 기록일·미해결 이슈·미완료 태스크·마감 초과·효율(현재)·휴가(최근 30일)이고, **관리자에게만 "관리" 열이 하나 더 붙어 11열**이 된다(팀장은 10열). 고정 왕복 3축(기간 무관 GROUP BY + team_overview RPC 1회 + 휴가 집계 1회)으로 팀원 수와 무관하게 조회한다. **헤더·본문 전 셀이 가운데 정렬**이다(2026-07-31 커밋 7f9182c — 숫자·액션 열의 우측 정렬 예외를 없앴다) | F-TEAM-04 |
| 열 정렬 토글·총 팀원 수 표시 | 헤더 클릭으로 정렬 키·방향 전환(null은 항상 뒤로, 동률은 표시명 tie-break). "총 N명·리더 x·팀원 y"(role="status") | F-TEAM-04 |
| 인라인 역할 변경(admin) | 역할 셀이 select(LEADER/MEMBER만). 마지막 관리자 강등은 DB 가드가 거부(team.not_admin 사유 힌트). 부수효과 ROLE_CHANGED 알림 | F-TEAM-05 |
| 팀원 프로필 수정(admin) | 표시명(1~30자)·근무시간 수정(종료>시작 검증, 23514→settings.invalid_work_hours/422). 시간대는 본인만 변경 가능 안내 | F-TEAM-05 |
| 팀원 제명(admin) | 확인 다이얼로그 후 team_members DELETE. **미완료 태스크가 있으면 DB 가드가 team.member_has_tasks(409)로 거부**(기록·휴가는 보존) | F-TEAM-06 |
| 팀 지표 팝업 4종 | 이슈·태스크·마감초과 배지 클릭 → 선택 팀 한정 서버측 쪽나눔 목록. 마감 초과는 대상자 시간대 기준 오늘로 서버가 좁혀 "N일 지남" 표기, 휴가는 클라이언트 usePaged(30일 상한). 실측 가용 높이 기반 행 수 산출(§3-2) | F-TEAM-07 |
| 팝업 행 → 태스크 보드 열기 | 이슈·태스크 팝업 행 클릭·Enter·Space로 팝업이 닫히고 /board?task={id} 이동(휴가 팝업에는 없음) | F-TEAM-07 |
| 팀원 드릴다운 열기·닫기·딥링크 | 행 클릭으로 ?member={userId} URL을 실어 드로어 오픈(TEAM-MEMBER 참조) | F-TEAM-08 |
| 팀 없음/권한 없음 분기 안내 | ADMIN+팀 0개="팀 만들기" 유도, 리딩 팀 사라짐="team.not_leader"+재로그인 안내, 팀원 0명="ADMIN이 배정하면 표시된다" | F-TEAM-01 |

**주요 UI 요소**: 팀 셀렉트(복수 팀만)·팀명, "팀 만들기"·"팀원 배정" 버튼(관리자), 멤버 표(지표 10열 + 관리자 전용 관리 열), 행 인라인 역할 셀렉트(관리자), MetricDialog 트리거 지표 셀, 정렬 토글 헤더.

**레이아웃·스크롤·모바일**: 표 본문만 스크롤 소유, 헤더 sticky, 가로 스크롤 허용. 전 셀 가운데 정렬. 드릴다운은 우측 슬라이드 드로어(width:min(520px,100%), 모바일 전체폭). 768px 미만 툴바 세로 스택.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 표 스켈레톤 |
| 빈 상태 | admin+팀 0개 / 비admin+리딩팀 없음(team.not_leader) / 멤버 0명 3분기 |
| 에러 | 역할 변경 실패는 코드별 안내(예: 마지막 admin 강등 보호) |
| 권한거부 | **화면 내 403 UI는 없다** — proxy가 아예 돌려보내 도달 자체가 안 됨. "가드 통과 후 강등" 예외 케이스만 EmptyState(team.not_leader) |

**데이터 연동**

- useTeamMembers(teamId)(기간무관 GROUP BY 축 + **team_overview** RPC 1회 + 휴가 집계, **기간 피커 없음 — 고의**). useAdminTeams(isAdmin)(/api/admin/teams 경유). updateMemberRole/assignTeamMember/removeTeamMember/updateMemberProfile → **team_members**·**profiles**.

**담은 기능ID**: F-TEAM-01 · F-TEAM-02 · F-TEAM-03 · F-TEAM-04 · F-TEAM-05 · F-TEAM-06 · F-TEAM-07

**비고**: **⚠ 실측 불일치(U-5)** — 제명 다이얼로그는 "태스크가 개인 태스크로 회수된다"고 안내하지만, 실제 가드는 미완료 태스크가 있으면 **제명 자체를 거부**한다(team.member_has_tasks/409) — "회수" 경로는 존재하지 않는다. **메모 원문 미노출 확인**: work_logs/work_log_entries SELECT RLS는 본인 전용이고 리더 확장이 없다 — 팀 열람의 유일 경로는 member_summary(definer, 메모를 반환 타입에 담지 않음). 휴가 메모는 별도 개념으로 정상 노출된다. **구 ADMIN-TEAMS 관련 사실**: /api/admin/teams는 Route Handler 하나뿐이고 페이지 디렉터리(admin/teams/)는 존재하지 않는다 — TeamView(admin 전사 팀 셀렉트/생성 대상)와 TimesheetView(admin 대상 팀 셀렉트) 2곳에서만 소비된다.

---

### TEAM-MAIN 내 요소 — MetricDialog

**노출 위치**: TeamMemberTable.tsx에서 isAdmin 분기 밖(리더도 봄) 항상 렌더, 표의 지표 셀(이슈·미완료·마감초과·휴가) 클릭으로 오픈.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 지표별 상세 목록 4종 | 미해결이슈/미완료태스크/마감초과/휴가. 태스크·이슈는 **서버 쪽 페이지네이션**(useMemberOpenTasks/useMemberOpenIssues), 휴가는 클라이언트 usePaged | F-TEAM-07 |
| 선택 팀 한정 재계산 | 표의 수치와 동일 기준으로 선택 팀만 필터(예: 마감초과를 team_overview 전체가 아니라 선택 팀만 재계산) | F-TEAM-07 |
| 행 클릭 → 태스크 보드 열기 | 이슈·태스크 행에서 /board?task={id} 이동(휴가에는 없음) | F-TEAM-07 |
| 쪽 나눔 실측 행수 | 다이얼로그 가용 CSS 높이와 표본 행 높이를 실측해 5~30 사이에서 연속 산출, PGRST103(416)은 총건수 재조회로 흡수 | F-TEAM-07 |

**상태·에러**: 확인 못 함(개별 팝업 조회 실패 UI는 코드 실측 범위 밖).

**데이터 연동**: **tasks**·**task_issues** 직접 SELECT(RLS is_my_member 포함이라 definer 불필요), 휴가는 useLeaves 재사용 → **leaves**.

---

### TEAM-MAIN 내 요소 — 팀 관리 다이얼로그 4종

**노출 위치**: 전부 **관리자 전용**이다. 팀 만들기·팀원 배정은 페이지 헤더 액션 버튼(팀원 배정은 관리 대상 팀이 1개 이상일 때만), 팀원 제명·프로필 수정은 표의 관리 열 아이콘 버튼이 연다.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 팀 만들기 | 팀 이름 1~50자. 보조 문안 "1~50자. 만든 뒤 '팀원 배정'으로 구성원을 추가하세요." 검증 실패는 "팀 이름은 1~50자여야 합니다." | F-TEAM-02 |
| 팀원 배정 | 미배정 사용자·팀·역할(LEADER 또는 MEMBER) 3셀렉트. 역할 보조 문안 "기본은 팀원입니다. 관리자 권한은 팀 역할과 별개입니다." 후보가 없으면 "배정할 사용자가 없습니다 / 모든 가입자가 이미 팀에 배정되어 있습니다." | F-TEAM-03 |
| 팀원 제명 | 확인 문구와 함께 "해당 팀원의 태스크는 삭제되지 않고 개인 태스크로 회수되며, 팀장 열람 범위에서 빠집니다. 업무 기록·휴가 기록은 그대로 보존됩니다."를 안내한다(**아래 비고의 U-5 참조 — 이 안내는 실제 가드와 다르다**) | F-TEAM-06 |
| 팀원 프로필 수정 | 표시명 1~30자와 근무시간(10분 단위 시·분 셀렉트)을 편집한다. 안내 "근무시간은 효율 분모에 반영됩니다. 시간대는 본인만 변경할 수 있습니다." | F-TEAM-05 |

**주요 UI 요소**: 4종 모달 폼, 저장 중 중복 제출 잠금.

**상태·에러**: 역할 셀렉트 후보에 ADMIN이 없다(팀 역할로는 관리자를 부여하지 않는다). 공용 실패 보정이 두 코드를 문안으로 바꾼다 — team.not_admin은 "마지막 관리자는 강등·제명할 수 없습니다. 관리자가 0명이 되면 역할·공지·타임시트 관리 경로가 잠깁니다.", common.conflict는 "이미 해당 팀에 배정된 사용자입니다. 역할만 바꾸려면 역할 변경을 사용하세요."

**데이터 연동**: createTeam/assignTeamMember/removeTeamMember/updateMemberProfile → **teams**·**team_members**·**profiles**. 미배정 후보는 useUnassignedUsers.

---

## TEAM-MEMBER — 팀원 상세(제자리 패널)

| 항목 | 내용 |
|------|------|
| 화면코드 | TEAM-MEMBER |
| 라우트 | /team?member={userId}(TEAM-MAIN 제자리 패널) |
| 접근권한 | 비인증 차단→/login / 팀원 차단→403 / 팀장 허용(리딩 팀) / 관리자 허용(전사) |
| 우선순위 | P0 |

**목적**: 팀원 1명의 기록·분포·휴가·효율을 기간별로 드릴다운 조회한다.

**진입경로**: TEAM-MAIN 팀원 표 행 클릭.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 드릴다운 열기·닫기·딥링크 | TeamView에서 MemberDrilldown이 TeamMembersPanel 안에 항상 마운트, 열림 상태는 **URL ?member={userId}가 정본**(최초=push, 전환=replace, 범위 밖 id는 조용히 제거) | F-TEAM-08 |
| 드릴다운 기간 피커 | 이전/다음 달 버튼+시작·종료일 직접 입력(월 단위). from>to는 조회를 보내지 않는다(잘못된 열람 감사 기록 방지). 팀원을 바꿔도 기간 유지 | F-TEAM-08 |
| 기록 탭 | 점유 시간·투입 시간·기록 충실도·건너뜀 4칸 요약+일자별 표(쪽 나눔 기본 6행). 메모 원문은 반환 타입에 없다는 고지 병기 | F-TEAM-08 |
| 분포 탭 | 카테고리별 투입 시간(색·비중 바)과 태스크별 실투입 두 목록 각 4행 쪽 나눔. **제한 시간 축은 폐지됐다**(효율 v6) | F-TEAM-08 |
| 휴가 탭 | 기간 내 휴가 최신순 6행 쪽 나눔+반차 0.5 가중 합계(전체 기준) | F-TEAM-08 |
| 효율 탭 | 점수·등급 + **v6 3축 성분**(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)의 가중치·비율·기여 점수. EFF-STATS와 **같은 계약 모듈**을 써서 가중치 수치·성분 순서·산출 불가 사유 문안·재정규화 규칙이 두 화면에서 갈리지 않는다. 표본 부족(기록 슬롯 4개 미만)이면 "기간 내 기록 슬롯이 4개 미만이라 점수·등급을 산출하지 않았습니다.", 산출 불가 성분은 "산출 불가"·"모집단 없음 · 가중치 재분배", 재정규화 시 "산출 불가 성분이 있어 가용 가중치 N점을 100점으로 재정규화했습니다."를 낸다. 성분 목록은 쪽 나눔 대상이 아니다 | F-TEAM-08 |
| 메모 원문 미열람·감사 고지 | 화면 상단 공지+기록 탭 캡션 양쪽에서 "메모 원문은 열람 대상이 아니며 집계 조회는 감사 원장에 남는다" 명시 | F-TEAM-08 |

**주요 UI 요소**: 헤더(아바타·이름·역할뱃지·이메일), 기간 네비, 탭바(기록/분포/휴가/효율), 탭별 본문, 모든 목록 SectionPager.

**레이아웃·스크롤·모바일**: 우측 슬라이드 드로어(§3-1 무스크롤 계약, 탭 전환+SectionPager로 수납). 모바일 전체폭.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | TabSkeleton |
| 빈 상태 | 탭별 EmptyState |
| 에러 | 기간 입력 오류 인라인 안내 |
| 권한거부 | member_summary(definer)가 대상자 검증(is_my_member), 실패 시 team.not_leader |

**데이터 연동**

- useTeamDrilldown(userId,from,to)(**member_summary** RPC + **leaves**), useEfficiency(from,to,userId)(같은 member_summary 키 공유). RPC 경유, 호출 1건당 **team_access_logs** 1행.

**담은 기능ID**: F-TEAM-08

**비고**: 기록 탭은 일자별 집계뿐이며 원문 메모 탭 자체가 구조적으로 없다(타입 레벨로 유출 방지).
