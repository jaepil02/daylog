# 13. 관리자 (ADMIN·TEAM)

> **대상**: ADMIN-USERS · **ADMIN-MANAGERS** · TEAM-TIMESHEET (+ 화면 내 요소 7종 — 초대 발급 · 재발송·취소 · 비활성화 · 재활성화 · 인수인계 · **관리자 발급** · TimesheetDayDialog)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — **ADMIN-MANAGERS 신설**(/admin/managers · sys_admin 단독 · 관리자 계정 목록·발급) · ADMIN-USERS의 "발급 시 관리자 권한 부여"가 **폐지**됨을 반영(계정 계층 sys_admin → admin → 팀장·팀원 확정) · 네비 활성 판정을 /admin/ 접두에서 /admin/users로 좁힌 근거 등재
> **개정일**: 2026-08-01 — ADMIN-USERS 목록 조회를 프로덕션에서 검증(쓰기 경로는 비파괴 원칙에 따라 미실행) · TEAM-TIMESHEET의 기록률 표시 규칙과 제한 시간 열 폐지 반영 · AdminUserDialogs를 5종으로 분해
> **원천**: daylog/src/app/(app)/admin/users/page.tsx · **app/(app)/admin/managers/page.tsx** · app/(app)/timesheet/page.tsx · components/{admin/AdminUsersView,**admin/AdminManagersView**,**admin/AdminManagerDialogs**,timesheet/TimesheetView}.tsx · app/api/admin/*(**managers/route.ts · _lib/accounts.ts · _lib/guard.ts** 정독 2026-08-06) · daylog/src/proxy.ts · db_migration/0840_admin_sys_admin_exclusive.sql · 1040_seed_sys_admin_account.sql (.omc/handoffs/asbuilt/component_facts.md §4·§9.4 · screen_verify_20260801.md §2.9·§3 · app_facts.md §1.12.B·§1.12.C·§2)

---

## ADMIN-USERS — 직원 관리

| 항목 | 내용 |
|------|------|
| 화면코드 | ADMIN-USERS |
| 라우트 | /admin/users |
| 접근권한 | 비인증 차단→/login / 팀원·팀장 차단→403 / **관리자 단독** |
| 우선순위 | P0 |

**목적**: 계정을 초대 발급하고 비활성화·재활성화·인수인계로 생명주기를 관리한다.

**진입경로**: 네비 "직원 관리"(관리자만 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 직원 관리 접근 게이트 | proxy가 비admin을 /dashboard로 돌리고, 모든 /api/admin/*는 **세션으로 profiles.is_admin을 먼저 판정한 뒤에만** service role 클라이언트를 만든다(미인증 401/비admin 403) — 이 순서가 뒤집히면 가드가 근거를 잃는다 | F-TEAM-09 |
| 직원 목록 조회 | profiles+team_members+auth.users(Admin API listUsers 페이지 순회)를 합성. 상태는 ban→INACTIVE, 미수락→INVITED, 그 외 ACTIVE. 24h 초과 미수락은 "만료" 뱃지. 여러 팀 소속이면 LEADER를 대표값으로 | F-TEAM-10 |
| 상태 필터 칩·이름/이메일 검색 | 전체·활성·초대중·비활성 4종 칩(클라이언트 필터), 소문자 부분일치 검색(표시명·이메일 동시) | F-TEAM-10 |
| 총원·표시 인원 카운트 | 필터 걸리면 "표시 N명·총 M명", 아니면 "총 M명"(role="status") | F-TEAM-10 |
| 관리자·본인 표식 | is_admin이면 "관리자" 뱃지, 세션 사용자면 "나" 표식(자기 비활성화 차단의 근거 표시) | F-TEAM-10 |
| 직원 추가(초대 발급) | 이메일·이름(1~30자)·팀·역할로 inviteUserByEmail(리다이렉트 {SITE_URL}/invite) 후 profiles·team_members·notification_settings·mail_settings 4건 멱등 시드. 시드 실패 시 계정 보상 삭제. 중복 이메일은 auth.email_already_registered(409) | F-TEAM-11 |
| ~~발급 시 관리자 권한 부여~~ | **2026-08-06 폐지.** 발급 폼의 "관리자 권한 부여" 스위치가 제거됐고 서버도 body.isAdmin===true를 **team.not_sys_admin(403)으로 거부**한다("관리자 계정은 이 경로로 발급할 수 없습니다. 시스템 관리자의 '관리자 관리'에서 발급합니다."). 조용히 무시하지 않고 거부하는 이유는 호출부가 "권한을 줬다"고 오해한 채 권한 없는 계정을 발급하게 되기 때문이다. 관리자 발급은 ADMIN-MANAGERS로 옮겨졌다 | F-TEAM-11 · F-TEAM-19 |
| 미수락 초대 재발송 | 수락 여부 확인(이미 수락이면 400) → 이름·팀·역할·is_admin 보존 → **계정 삭제 후 재초대·재시드**(GoTrue가 기존 계정 재초대를 거부하므로). 계정 id가 바뀐다 | F-TEAM-12 |
| 미수락 초대 취소 | 확인 다이얼로그 후 계정·시드를 함께 삭제(FK CASCADE). 이미 수락된 계정은 400+비활성화 안내, 자기 계정 취소는 403 | F-TEAM-12 |
| 계정 비활성화 | 확인 후 ban_duration=876000h(≈100년)로 로그인만 차단(기록·태스크·보고는 보존). **자기 자신**과 **마지막 관리자**는 403 거부 | F-TEAM-13 |
| 계정 재활성화 | ban_duration="none". 프로필·팀 소속은 그대로 복구, 인수인계로 넘어간 업무는 자동 역이관하지 않음. 성공 후 대상자에게 ACCOUNT_REACTIVATED 알림(actor==수신자면 생략, 실패해도 응답을 막지 않음) | F-TEAM-13 |
| 업무 일괄 인수인계 | 활성 계정 중 대상자 본인을 뺀 후보에서 인수자 선택 → handover_user RPC를 **세션 클라이언트로** 호출(service role이면 auth.uid()=NULL이라 거부). 미완료 태스크와 딸린 이슈만 옮기고 업무 기록은 연결만 해제. 단일 트랜잭션(부분 성공 불허) | F-TEAM-14 |
| 인수인계 대상 미리보기 | 대상자 선택 시 미완료 태스크 건수 미리 표시(0건이면 "멱등이라 실행해도 안전") — 실행 조건과 동일해 건수가 어긋나지 않는다 | F-TEAM-14 |
| 목록 로딩·에러·빈 상태 | 로딩 스켈레톤 6줄, 에러 "다시 시도"(refetch), 0건은 "직원 없음"과 "조건에 맞는 직원 없음"을 갈라 표시 | F-TEAM-10 |

**주요 UI 요소**: 상태 필터 칩, 검색창, 총원/필터결과 카운트, 표(표시명·이메일·팀·역할·상태·최근로그인·관리메뉴), 행별 Menu, "직원 추가" 버튼.

**레이아웃·스크롤·모바일**: 액션바·필터·검색 고정, 표 본문만 내부 스크롤. 폭 상한 없음. 768px 미만은 <table>을 data-label 기반 카드 목록으로 CSS 전환, 검색창 flex:1 확장.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 스켈레톤 6줄 |
| 빈 상태 | 최초 0건 "아직 발급된 직원 계정이 없습니다", 필터/검색 0건 "조건에 맞는 직원이 없습니다" |
| 에러 | EmptyState+재시도 |
| 권한거부 | UI 없음(도달 자체가 서버 차단) |

**데이터 연동**

- useAdminUsers()(GET **/api/admin/users**), useAdminTeams(GET **/api/admin/teams**), useHandoverPreview(GET **/api/admin/handover/preview**), inviteUser/resendInvite/cancelInvite/deactivateUser/reactivateUser/handoverUser(전부 POST Route Handler+invalidateAdminUsers()) → **profiles**·**team_members**·**notification_settings**·**mail_settings**·auth.users(service role). 전 변이는 서버 확정 후 목록 재조회(**낙관적 갱신 없음**).

**담은 기능ID**: F-TEAM-09 · F-TEAM-10 · F-TEAM-11 · F-TEAM-12 · F-TEAM-13 · F-TEAM-14

**비고**

- **목록 조회는 2026-08-01 프로덕션(daylog.it.kr)에서 검증했다.** GET /api/admin/users가 정상 응답하고 표가 7열(표시명·이메일·팀·역할·상태·최근 로그인·관리)·상태 필터 4종(전체·활성·초대중·비활성)으로 렌더되며, 활성 6·비활성 1이 표시됐다. 로컬에서는 SUPABASE_SERVICE_ROLE_KEY가 없어 같은 경로가 500으로 끝나므로(개발 서버 로그 근거) **로컬 검증만으로는 이 화면을 확인할 수 없다.**
- **⚠ 쓰기 경로는 여전히 미검증이다** — 초대 발급·재발송·취소 · 비활성화·재활성화 · 인수인계는 실제 메일 발송·계정 차단·업무 대량 이관을 일으켜 되돌릴 수 없으므로 프로덕션에서 **의도적으로 실행하지 않았다**. 위 표의 해당 서술은 **코드 정독 기준**이며 실동작으로 단정하지 않는다.
- **⚠ 실측 미구현**([01_standards.md](./01_standards.md) §3-2 표) — 페이지네이션(20건 등)이 없다. useAdminUsers()가 /api/admin/users 전체 응답을 한 번에 받아 클라이언트 필터만 적용한다(page·limit·offset 파라미터나 분할 코드가 전혀 없다). 표 패널이 내용 높이만큼 차오르다 내부 스크롤로 전환되는 방식으로 대체된다.
- **네비 활성 판정을 좁혔다**(2026-08-06) — "직원 관리" 항목의 match가 /admin/ 접두 전체에서 **/admin/users**로 바뀌었다. 형제 라우트 /admin/managers가 생기면서 넓은 접두가 다른 화면에서 이 항목을 활성으로 표시하기 때문이다. admin에게는 달라지는 것이 없다 — SYS_ADMIN 게이트가 막아 admin이 도달할 수 있는 /admin/* 경로는 여전히 /admin/users뿐이다.

---

## ADMIN-MANAGERS — 관리자 관리

| 항목 | 내용 |
|------|------|
| 화면코드 | ADMIN-MANAGERS |
| 라우트 | /admin/managers |
| 접근권한 | 비인증 차단→/login / 팀원·팀장 차단→/dashboard / **관리자도 차단→/dashboard** / sys_admin 단독 허용 |
| 우선순위 | P1 |

**목적**: 관리자(is_admin) 계정을 발급하고 그 계정들의 상태를 확인한다. 계정 계층 **sys_admin → admin → 팀장·팀원**의 첫 단계를 담당한다.

**진입경로**: 네비 "관리" 섹션 맨 뒤의 "관리자 관리"(sysAdminOnly — sys_admin에게만 렌더).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 관리자 관리 접근 게이트(sys_admin) | proxy.ts roleGateOf가 /admin/managers를 **일반 /admin/ 규칙보다 먼저** SYS_ADMIN으로 판정해 비sys_admin(관리자 포함)을 /dashboard로 돌린다. 최종 강제는 Route Handler의 **requireSysAdmin** — requireAdmin과 같은 순서(세션 확인 → 같은 세션 클라이언트로 profiles.is_sys_admin 조회)로 service role 생성 **전에** 재확인한다 | F-TEAM-19 |
| 관리자 목록 조회 | /api/admin/managers GET → listAccounts(adminOnly: true). 직원 관리와 **같은 합성 모듈**을 쓰고 필터만 라우트가 정한다 — 로직을 복제하면 초대 만료 휴리스틱·상태 판정이 두 곳에서 흘러 같은 계정이 화면마다 다른 상태로 보인다 | F-TEAM-19 |
| 상태 필터 칩·이름/이메일 검색·카운트 | ADMIN-USERS와 같은 4칩(전체·활성·초대중·비활성)·같은 소문자 부분일치 검색·같은 "표시 N명 · 총 M명" 표기 | F-TEAM-19 |
| 표 5열 | 표시명(+"관리자" 배지)·이메일·상태·**발급일**·최근 로그인. ADMIN-USERS와 달리 **팀·역할 열이 없다** — admin은 조직 축에서 전역이라 team_members 행이 없다(실측 확인). 그 자리를 발급일이 대신한다 — 팀이 없으니 "언제 발급된 관리자인가"가 남는 관리 정보다 | F-TEAM-19 |
| 관리자 추가(발급) | 헤더 "관리자 추가" → InviteManagerDialog. 입력은 **이메일·이름 2종뿐**이고 팀·역할이 없다 | F-TEAM-19 |
| 목록 로딩·에러·빈 상태 | 스켈레톤 6줄, 에러 "다시 시도"(refetch), 0건은 "아직 발급된 관리자 계정이 없습니다"(+발급 CTA)와 "조건에 맞는 관리자가 없습니다"를 갈라 표시 | F-TEAM-19 |

**주요 UI 요소**: PageHeader(+"관리자 추가" Button, icon shield_person), 상태 필터 Chip 행, 검색창, 카운트, 표(5열), InviteManagerDialog.

**레이아웃·스크롤·모바일**: **AdminUsersView.css를 그대로 import해 같은 admin-users__* 클래스를 쓴다**(새 CSS·새 프리미티브 없음). 같은 관리 축의 형제 화면이라 시각·조작 규격이 갈라질 이유가 없고, 갈라지면 §5-4(영역 내부 스크롤)·768 미만 카드 전환 규격을 두 곳에서 따로 유지해야 한다. 따라서 배치는 ADMIN-USERS와 동일하다 — 액션바·필터·검색 고정, 표 본문만 내부 스크롤, 폭 상한 없음, 768px 미만 data-label 카드 전환.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 스켈레톤 6줄 |
| 빈 상태 | 최초 0건 "아직 발급된 관리자 계정이 없습니다" + 발급 CTA, 필터/검색 0건 "조건에 맞는 관리자가 없습니다" |
| 에러 | EmptyState + 다시 시도 |
| 권한거부 | UI 없음(도달 자체가 proxy·Route Handler 차단) |

**데이터 연동**

- useAdminManagers()(GET **/api/admin/managers**, 쿼리 키 admin-managers) · inviteManager(POST 같은 경로) → **profiles**(is_admin=true 필터)·auth.users(service role Admin API). 발급은 inviteUserByEmail → seedInvitedAccount(is_admin=true, **팀 없음**) → 시드 실패 시 계정 보상 삭제 순이며 **낙관적 갱신 없음**(서버 확정 후 목록 재조회). 무효화 대상은 adminManagers **와** adminUsers 둘 다다 — 발급된 계정은 관리자 목록에도 직원 목록에도 나타난다.

**담은 기능ID**: F-TEAM-19

**비고**

- **이 화면이 하지 않는 것과 근거**(모두 코드 정독으로 확인). ① **초대 재발송** — /api/admin/invite/resend는 대상의 team_members(팀·역할)를 읽어 재시드하고 없으면 400으로 거부한다. 관리자 계정은 정의상 팀이 없어 그 경로에 태울 수 없다. ② **초대 취소·비활성화·재활성화·인수인계** — 해당 라우트는 전부 requireAdmin이라 sys_admin 세션은 403이다. 계층상으로도 이 조작들은 계정 운영(admin의 일)이며, admin은 ADMIN-USERS에서 관리자 계정을 포함한 전건을 이미 다룬다. 두 축 모두 "가드를 넓히는" 변경이라 발급 경로와 함께 열면 검증 표면이 커진다.
- **행 액션 메뉴가 없고 "나" 표식도 없다.** 후자는 목록이 `is_admin = true`로 좁혀지는데(listAccounts adminOnly) 상호배타 CHECK가 유지되어 sys_admin 자신은 결코 이 목록에 나타나지 않기 때문이다(0860 이후에도 그대로 — 0860은 권한만 포함관계로 바꿨고 컬럼 배타는 유지했다).
- **admin이 admin을 만들 수 없는 것은 3중으로 강제된다** — ① 이 라우트의 requireSysAdmin ② /api/admin/invite의 isAdmin 플래그 폐지(403) ③ DB(profiles_admin_guard가 is_admin UPDATE를 admin 세션으로 한정하고 profiles_admin_axes_exclusive_chk가 두 축 겸임을 23514로 막는다). 화면 노출·proxy 가드는 UX 보조이고 ①이 최종 강제다.
- **경로를 /admin/managers로 둔 이유**: 기존 /admin/users와 형제인 계정 관리 화면이라 같은 상위 경로가 정보 구조상 일관된다. 접근 축이 다르다는 이유로 상위 경로를 나누면(예: /sys-admin/*) "계정을 다루는 화면"이 두 트리로 흩어진다 — **접근 축은 경로가 아니라 가드가 표현한다**.
- **⚠ 검증 못 함** — 목록 조회·발급 모두 실브라우저·프로덕션에서 실행하지 않았다. 발급은 실제 메일 발송과 계정 생성을 일으켜 되돌릴 수 없고, 로컬에는 SUPABASE_SERVICE_ROLE_KEY가 없어 같은 경로가 500으로 끝난다(ADMIN-USERS와 같은 제약). 위 서술은 **코드·마이그레이션 정독 + 라이브 DB 스키마 실측 기준**이며 실동작으로 단정하지 않는다.

---

### ADMIN-MANAGERS 내 요소 — 관리자 발급 다이얼로그(InviteManagerDialog)

**노출 위치**: ADMIN-MANAGERS 헤더 "관리자 추가"(sys_admin). open=false면 폼을 언마운트해 열 때마다 빈 상태에서 시작한다(AdminUserDialogs의 InviteDialog와 같은 구조).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 관리자 발급 | 이메일(형식 검증)·이름(1~30자) 2필드만 받는다. 제출 시 inviteUserByEmail(리다이렉트 {SITE_URL}/invite) → is_admin=true 원자 시드(**team_members 단계를 건너뛴다**) → 실패 시 보상 삭제. 성공 토스트는 "초대 메일을 보냈습니다." | F-TEAM-19 |
| 팀·역할 필드 부재 안내 | 안내 문구가 사유를 밝힌다 — "관리자는 직원·팀·프로젝트·타임시트 등 전사 관리 권한을 갖습니다. 권한 범위가 전역이라 **팀 배정은 하지 않습니다**. 비밀번호는 수신자가 초대 메일 링크에서 직접 설정합니다." | F-TEAM-19 |

**주요 UI 요소**: Dialog(제목 "관리자 추가", icon shield_person), 이메일 TextField(leadingIcon mail, autoFocus), 이름 TextField(leadingIcon person, maxLength 30, supportingText "1~30자"), 안내 hint(admin-dialog__hint), 액션 줄(취소 · "초대 메일 발송").

**상태·에러**: 제출 중에는 버튼과 닫기를 함께 잠가 중복 제출을 막는다. 검증 문안은 "올바른 이메일 형식이 아닙니다." · "이름은 1~30자여야 합니다."이며 서버도 같은 규칙을 다시 본다. **서버가 이미 한국어 문안으로 정제해 내려주므로 원시 코드(23514·P0001·Postgres 원문)가 노출되지 않는다** — 중복 이메일은 "이미 등록된 이메일입니다."(409), 겸임 CHECK 위반은 "한 계정이 관리자와 시스템 관리자를 겸할 수 없습니다.", 보상 삭제까지 실패하면 "정리도 완료하지 못했으니 직원 관리에서 해당 계정을 확인해 주세요."로 수동 정리를 유도한다.

**데이터 연동**: inviteManager(lib/data/admin.ts → POST **/api/admin/managers**) → **profiles**·**notification_settings**·**mail_settings**·auth.users(service role). 성공 시 adminManagers·adminUsers 두 쿼리 키를 함께 무효화한다.

**비고**: **InviteForm을 mode 분기로 재사용하지 않았다** — 두 폼의 입력 집합이 겹치지 않아(관리자 발급에는 팀 목록 조회·"팀 없음" 빈 상태·팀/역할 셀렉트·그 검증이 통째로 빠진다) 조건부로 감싸면 직원 발급(주 경로) 폼이 분기투성이가 된다. 대신 **UI 프리미티브와 CSS는 100% 공유한다**.

---

### ADMIN-USERS 내 요소 — 계정 관리 다이얼로그 5종

**노출 위치**: AdminUsersView.tsx가 5종을 렌더한다. 초대 발급은 헤더 "직원 추가" 버튼, 나머지 4종은 행별 메뉴가 연다. 메뉴 항목은 상태로 갈린다 — 초대중이면 재발송·취소만, 그 밖에는 인수인계와 비활성화(활성) 또는 재활성화(비활성)가 뜬다.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 초대 발급 | 이메일·이름(1~30자)·팀(필수)·역할. 안내 "비밀번호는 수신자가 초대 메일 링크에서 직접 설정합니다. 이름·팀·역할은 발급 시점에 확정됩니다." 팀이 없으면 발급 자체를 차단하고 팀 생성을 유도한다. **"관리자 권한 부여" 스위치는 2026-08-06에 제거됐다** — 관리자 발급은 sys_admin의 ADMIN-MANAGERS가 맡고 서버도 이 경로의 isAdmin을 403으로 거부한다 | F-TEAM-11 |
| 재발송·초대 취소 | 단일 컴포넌트가 모드로 갈린다. 취소는 "발급된 계정과 초기 설정이 함께 제거됩니다. 필요하면 나중에 다시 발급할 수 있습니다." 경고를 낸다 | F-TEAM-12 |
| 계정 비활성화 | "로그인만 차단되고 기록·태스크·보고는 그대로 보존됩니다. 진행 중인 업무가 있다면 먼저 인수인계하는 것을 권장합니다. 재활성화로 언제든 되돌릴 수 있습니다." 본인 계정은 메뉴에서 비활성으로 사전 차단한다 | F-TEAM-13 |
| 계정 재활성화 | "프로필·팀 소속은 비활성화 시점 그대로 복구됩니다. 인수인계로 넘어간 업무는 자동으로 돌아오지 않습니다." | F-TEAM-13 |
| 업무 일괄 인수인계 | 활성 계정 중 본인을 뺀 후보에서 인수자를 고른다. 안내 "미완료 태스크와 그에 달린 이슈를 아래 인수자에게 이관합니다. 업무 기록은 이관하지 않고 태스크 연결만 해제되어 원 작성자에게 남습니다." 대상 미리보기가 미완료 태스크 건수를 먼저 보여주고, 0건이면 "이관할 미완료 태스크가 없습니다. 실행해도 안전합니다(멱등)."를 낸다 | F-TEAM-14 |

**주요 UI 요소**: 5종 모달 폼, 저장 중 상태 표시, 인수인계 미리보기 블록.

**상태·에러**: 전 다이얼로그가 저장 중 중복 제출을 막고(닫기도 차단), 실패 시 토스트로 알린다. 파괴적 조작이지만 같은 다이얼로그 안의 상태 전환으로 확인하며 별도 확인 모달을 겹치지 않는다(모달 위 모달 금지 원칙). 초대 발급 검증 문안은 "올바른 이메일 형식이 아닙니다." · "이름은 1~30자여야 합니다." · "팀을 선택해 주세요."다. **쓰기 5종은 프로덕션에서도 실행하지 않아 미검증**이다(상위 화면 비고 참조).

**데이터 연동**: inviteUser/resendInvite/cancelInvite/deactivateUser/reactivateUser/handoverUser/useAdminTeams/useHandoverPreview(전부 lib/data/admin.ts) → **profiles**·**team_members**·**tasks**(handover)·**task_issues**(handover).

---

## TEAM-TIMESHEET — 타임시트(조회 전용)

| 항목 | 내용 |
|------|------|
| 화면코드 | TEAM-TIMESHEET |
| 라우트 | /timesheet |
| 접근권한 | 비인증 차단→/login / 팀원·팀장 차단→403 / **관리자 단독** |
| 우선순위 | P1 |

**목적**: 팀·대상자·기간별 근태 집계를 달력·표로 온디맨드 조회한다(확정·인쇄 기능 없음).

**진입경로**: 네비 "타임시트"(관리자만 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 타임시트 접근 게이트 | ADMIN 단독 라우트(LEADER 예외 없음). admin 여부와 전체 팀 로딩을 모두 기다린 뒤 비ADMIN(강등)="열람 권한 없음", ADMIN+팀 0개="아직 팀이 없습니다"로 사유를 갈라 표시 | F-TEAM-15 |
| 팀·대상자 선택 | 전체 팀(/api/admin/teams)에서 팀을, 그 팀 팀원 중 대상자를 선택. 팀을 바꾸면 key로 리마운트(이전 선택 미잔존). 팀원 0명이면 셀렉트 비활성+안내 | F-TEAM-15 |
| 표시 월 이동 / 이번 달 | 이전·다음 달, "이번 달" 버튼. 월을 옮기면 **선택 범위를 그 달 전체로 재설정**(달력·집계 대상 불일치 방지) | F-TEAM-16 |
| 달력 드래그 기간 선택 | 셀에서 눌러 끌어 기간 생성. pointerup은 window에서 받아 격자 밖에서 놓아도 매달리지 않고 from≤to를 구조로 보장. 터치는 탭(상세)만 지원(드래그는 페이지 스크롤 보존 위해 미사용) | F-TEAM-16 |
| 달력 셀 일자별 요약 | 점유 시간(압축 h 표기, 투입이 점유와 다를 때만 투입 시간 병기)·기록률 바와 %·공휴일·휴가 배지·오늘 배지. 기록 없는 날도 기간 전개로 행이 생겨 "0분인 이유"가 남는다 | F-TEAM-16 |
| 기록률은 기록이 있는 날만 표시 | 기록률 바와 %는 **점유 분이 0보다 큰 날에만** 렌더한다. 미기록일은 점유 칸에 "—"만 남고 기록률 표식이 아예 붙지 않으며, 미기록이라는 사실은 셀의 접근성 라벨이 전한다. 아직 오지 않은 날·기록을 안 한 날이 전부 0%로 채워져 실제 값이 묻히던 것을 2026-07-30에 바로잡았다 | F-TEAM-16 |
| 달력 키보드 탐색 | 로빙 tabindex(격자 전체가 탭 정지 1개)로 ←→(±1일)·↑↓(±7일)·Home/End, Enter/Space=상세. role="grid"/gridcell | F-TEAM-16 |
| 일자 상세 팝업·기간 지정 | TimesheetDayDialog(아래 요소 참조) | F-TEAM-17 |
| 이 달 전체 선택 | 선택 범위 스트립의 "이 달 전체"로 표시 월 전 범위 선택(이미 전체면 비활성) — 달 전체면 달력·집계 조회가 1건으로 합쳐짐 | F-TEAM-17 |
| 선택 요약 스트립(6칸) | 선택 일수·근무일수(점유>0)·휴가일수(종일1/반차0.5 가중+건수+공휴일 수)·총 점유 시간(+기록 슬롯)·총 투입 시간·평균 동시 진행 밀도(+효율 점수·등급) | F-TEAM-17 |
| 카테고리별·태스크별 집계 표 | 카테고리(카테고리·투입 시간·비중 3열)와 태스크(태스크·실투입·비중 3열) 두 표. 카테고리 비중은 서버 산출값을 그대로 쓰고, 태스크 비중의 분모는 총 투입 분이다(점유 분으로 나누면 동시 진행 시 100%를 넘는다). **제한 시간 열은 폐지됐다**(효율 v6) | F-TEAM-17 |
| 빈 기간·대상자 없음 처리 | 기록·휴가·공휴일이 모두 없는 기간도 표를 감추지 않고 0으로 표시+사유 문구. 대상자가 없으면 달력을 비활성 톤으로 유지+팀원 배정 안내 | F-TEAM-18 |
| 조회 전용 원칙 | 확정·확정 이력·인쇄 기능을 두지 않는다. 값은 언제나 지금 기록 기준 온디맨드 집계이며, 달력과 표가 **같은 member_summary(definer) 결과를 공유**해 두 표면의 값이 갈리지 않는다 | F-TEAM-18 |

**주요 UI 요소**: 팀 셀렉트(복수 팀만)·대상자 셀렉트·표시월 네비·선택범위 요약, 선택 요약 스트립 6칸, 달력(TimesheetCalendar), 집계 표 2종.

**레이아웃·스크롤·모바일**: 툴바+선택요약 고정, 본문은 달력|집계 2단 그리드(≥1280px 2컬럼, 1024~1279px 세로 스택+스크롤 소유). 달력은 스크롤 없이 CSS로 셀 표식을 단계적으로 접는다. 집계 표는 자체 가로/세로 스크롤. <1024px 셸이 페이지 스크롤 소유자로 전환, <640px 툴바 필드 100%폭+스트립 2열.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | Skeleton(팀/역할 로딩) |
| 빈 상태 | 팀 0개/권한없음 EmptyState, 대상자 없음은 달력 disabled+안내, 빈 기간은 0으로 표시+사유 문구 |
| 에러 | 확인 못 함(개별 조회 실패 UI는 코드 실측 범위 밖) |
| 권한거부 | 화면 내 "타임시트 열람 권한이 없습니다" EmptyState(가드 통과 후 강등 케이스만) |

**데이터 연동**

- useTimesheetPreview/useTimesheetMonthSnapshot — 둘 다 **member_summary** RPC 기반 동일 함수 별칭(달력·표 값이 갈리지 않음). useAdminTeams(isAdmin)으로 전사 팀 목록.

**담은 기능ID**: F-TEAM-15 · F-TEAM-16 · F-TEAM-17 · F-TEAM-18

**비고**: **⚠ 실측 정정** — "확정" 기능이 2026-07-28(커밋 b5377a8)에 전면 제거됐다: TimesheetConfirm.css·TimesheetConfirmDialog.tsx·TimesheetHistoryList.tsx·mutations/timesheets.ts·settings/MyTimesheetSection.tsx 전부 diff상 완전 삭제, 현재 파일시스템에도 존재하지 않는다. DB도 0610_remove_timesheets.sql로 timesheets 테이블·create_timesheet·notify_timesheet·supersede 가드를 제거했다. 다만 lib/data/timesheets.ts와 mappers.ts의 주석 일부가 여전히 "확정(create_timesheet) 시점에…" 문구를 남기고 있다(동작에는 영향 없는 stale 주석). 본인 타임시트 확정본 열람 경로는 더 이상 없다 — 구 설계의 "SET-MAIN 내 내 타임시트 섹션"도 함께 삭제됐다([01_standards.md](./01_standards.md) §1-5 참조).

---

### TEAM-TIMESHEET 내 요소 — TimesheetDayDialog

**노출 위치**: TimesheetCalendar.tsx 셀 클릭 시 dayDialogDate state로 오픈. **TEAM-TIMESHEET 단독 소비**다(구 설계의 "SET-MAIN 내 타임시트 섹션에서도 읽기 전용으로 열린다"는 서술은 그 섹션 자체가 폐지되어 더 이상 유효하지 않다).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 클릭=상세/드래그=기간선택 | onPointerDown이 드래그 시작, onPointerEnter가 드래그 중 범위 갱신, pointerup에서 drag.moved면 onSelectionChange(기간 확정) 후 suppressClickRef로 뒤따르는 click 1건 억제. 억제되지 않은 순수 클릭에서만 setDayDialogDate 호출 | F-TEAM-17 |
| 일자 상세 카드 | 뱃지(오늘/공휴일/휴가/근무/미기록), 지표 4칸(점유·투입·기록률·동시진행밀도), 사유 안내문 | F-TEAM-17 |
| 기간 재지정 3버튼 | "시작일로 지정"·"종료일로 지정"·"이 날만 선택" — 반대쪽 끝은 현 선택을 최대한 살리고 어긋나면 하루짜리로 접어 from≤to를 계산으로 보장. 지정 후 팝업 닫힘 | F-TEAM-17 |

**주요 UI 요소**: 뱃지, 지표 4칸, 기간 재지정 3버튼(터치·상호작용 모드에서만 노출).

**상태·에러**: 담는 정보가 하루치 요약뿐이라 탭 전환 없이 카드형 정보 하나로 수납한다(§3-1 무스크롤 계약).

**데이터 연동**: 달력이 이미 가진 TimesheetSnapshot에서 파생(별도 조회 없음).
