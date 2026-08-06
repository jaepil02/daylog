# 권한 매트릭스

> **대상**: DayLog 전 도메인 화면·데이터 접근 권한 매트릭스
> **작성일**: 2026-07-29
> **원천**: Supabase 라이브 실측(pg_policies·pg_proc·pg_trigger·pg_constraint·pg_enum, 2026-08-01 · 2026-08-02 · **2026-08-06**) · db_migration/0002~**0861** · 1010 · 1020 · 1030 · 1040 · daylog/src/proxy.ts · daylog/src/app/api/admin/_lib/guard.ts
> **개정일**: 2026-08-06(2차) — **sys_admin ⊃ admin으로 재정의(0860 · 0861)**: sys_admin은 admin 권한을 **전부 포함하는 최상위 권한**이며, 차이는 ① 버그리포트 해결 처리 ② admin 계정 관리 **딱 두 가지**뿐이다. 포함관계는 `private.is_admin() = is_admin OR is_sys_admin` 한 곳에서 구현한다(admin 축 RLS **37정책**이 전부 이 함수를 경유하므로 정책 재작성이 없다 — 정책 총수 **95 불변**) · **admin 계정 관리 축을 sys_admin으로 고정**(profiles_admin_guard·profiles_is_sys_admin_guard가 `private.is_sys_admin()`을 요구, 에러 **team.not_sys_admin**) · **profiles_last_sys_admin_guard 신설**(가드 트리거 16 → **17종** · 전 트리거 52 → **53**) · profiles_last_admin_guard의 계수를 `is_admin OR is_sys_admin`으로 확장 · private.notify_person_label 열람 축 확장 · 상호배타 CHECK는 **유지**(데이터는 배타, 권한은 코드의 포함관계) · 함수 76 → **77** · definer 51 → **52** · 마이그레이션 80/79 → **82/81**
> **개정일**: 2026-08-06 — **sys_admin 축·버그리포트 축 반영**: 역할 정의에 **시스템 관리자(직교 축)** 추가 · 테이블 30 → **32**(bug_reports · bug_report_attachments) · RLS public 88 → **95**(+storage 6 → **9**) · 화면 26 → **28본**(BUG-MAIN · ADMIN-MANAGERS) · 가드 트리거 14 → **16종**(bug_reports_column_guard · profiles_is_sys_admin_guard) · security definer 45 → **51** · 화면 내 오버레이 30 → **34종** · Storage 버킷 2 → **3** · Route Handler 16 → **17본**(requireSysAdmin 1본) · profiles_select에 sys_admin 축 추가(0850) · tasks_select의 프로젝트 축을 **PM·PL 한정**으로 정정(0830)
> **개정일**: 2026-08-02 — 프로젝트(Phase 1)·산출물(Phase 2) 축 반영: 테이블 23 → **29** · RLS public **84**(+storage **6**) · 화면 20 → **25본**(PROJ 5 등재) · tasks 컬럼 가드 9 → **11종** · 가드 트리거 11 → **13종** · security definer **45** · 화면 내 오버레이 **30종**으로 정정. 종전 개정에서 빠져 있던 projects·project_members 행과 PROJ 화면 3본을 함께 채웠다
> **개정일**: 2026-08-01 — 테이블 23·RLS 정책 66(+storage 3)로 갱신 · task_links(0680) 등재 · tasks 컬럼 가드를 6종에서 **9종**으로 정정(0650) · Storage 버킷을 task-files 1개로 정정(avatars·task-attachments 삭제) · 삭제된 컬럼·RPC 반영 · 화면 내 요소 23종으로 정정

> **이 문서의 지위**: 본 매트릭스는 RLS 정책 정본([../05_database/08_rls_policies.md](../05_database/08_rls_policies.md))에서 파생한 **요약 뷰**다. 두 문서가 어긋나면 05_database가 우선하며 본 문서를 근거로 정책을 구현하지 않는다.

역할 계층은 **시스템 관리자 ⊃ 관리자 ⊃ 팀장 ⊃ 팀원**이며 판정은 하이브리드다 — 관리자 여부는 profiles의 관리자 두 컬럼(**`is_admin OR is_sys_admin`** · 0860) 전역 판정, 팀장·팀원은 team_members.role 팀별 부여다. **아래 표의 "관리자" 열은 sys_admin에게도 그대로 적용된다**(포함관계의 예외는 ADMIN-MANAGERS 진입과 BUG-MAIN의 전체 열람·처리 둘뿐이다). 기본 접근은 소유자 본인(user_id = auth.uid())이고 확장은 명시 정책으로만 연다. 확장 축은 셋이다. ① 팀장(리딩 팀)·관리자(전사)는 **tasks · leaves · notification_settings · daily_work_schedules 4종**을 읽기 확장한다. ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀 열람은 메모를 반환하지 않는 security definer 집계 함수(team_overview·member_summary·member_task_entries)만 통하며 호출은 team_access_logs에 감사 행을 남긴다. ③ 쓰기 예외는 tasks(생성은 리더·admin·프로젝트 PM/PL, **11컬럼 가드**) · task_links(팀 리더·프로젝트 PM/PL·admin) · task_issues·task_comments(수정·삭제 정책 없음) · task_attachments · teams/team_members/categories/app_settings(admin) · profiles(본인 또는 admin) · projects(admin 또는 PM 본인, **4컬럼 가드**) · project_members(그 프로젝트 PM 또는 admin) · documents(등록은 VIEWER 제외 참여자, 수정·폐기는 PM·admin, **3컬럼 가드**) · project_milestones·project_checklist_items(그 프로젝트 PM/PL·admin)로 한정한다. **④ 프로젝트 축은 소유자 컬럼 없이 투입 여부로 판정하고**(내 활성 투입 OR admin OR 내 리딩 팀원이 참여한 프로젝트 — 정본 [16_projects.md](./16_projects.md)) **산출물 5테이블은 그 판정을 그대로 상속한다**(정본 [17_documents.md](./17_documents.md)). **⑤ document_versions·document_access_logs에는 쓰기 정책이 아예 없다** — 버전 채번·상태 전이·감사 기록은 definer RPC가 유일한 경로이며 notifications의 선례와 같은 축이다. **⑥ bug_reports·bug_report_attachments는 팀도 프로젝트도 아닌 작성자 개인 축이고 확장이 sys_admin 하나뿐이다** — 읽기는 작성자 + 전 sys_admin, 쓰기는 작성자 + PENDING 한정이며 상태 전이는 definer RPC 전용이다(정본 [18_bug_reports.md](./18_bug_reports.md)). 모든 판정은 애플리케이션 코드가 아니라 DB 계층(RLS **95**정책 + storage **9** + private 헬퍼 **13종** + BEFORE 트리거 가드 **17종**(전 트리거 **53** 중 — 0860이 profiles_last_sys_admin_guard를 더했다) + definer RPC 내부 검사)에서 강제한다. 계정 발급·비활성화·인수인계만 service role Route Handler 예외이며 서버가 관리자(또는 시스템 관리자) 가드를 재확인한다.

---

## 역할 정의

| 역할 | 부여 | 권한 요약 |
|------|------|-----------|
| **팀원(MEMBER)** | 계정 발급 시 관리자가 지정 | 본인 데이터만 읽고 쓴다. 할당받은 태스크의 **상태(status)만** 바꾸고(기록 연결로 자동 착수 포함) 이슈를 보고·해결하며 댓글로 진행 상황을 공유·논의하고 첨부파일을 내려받는다. 제목·설명·우선순위·난이도·기간·담당자·계층·의존 링크는 직접 조정하지 않고 이슈로 요청한다. 태스크를 생성·삭제하지 않는다 |
| **팀장(LEADER)** | 계정 발급 시 지정 또는 관리자가 역할 변경 | 팀원 권한 + 리딩 팀 구성원의 태스크·휴가·알림 설정·일별 근무시간 읽기, 집계 함수 경유 기록 열람, 업무 생성·할당·잠금 컬럼 편집, 담당자 재지정, 의존 링크 생성·삭제, 타인 이슈 해결·첨부 업로드, 팀원 효율 조회 |
| **관리자(ADMIN)** | 시드 또는 다른 관리자가 profiles.is_admin 부여 | 팀장 권한의 상위집합이며 **열람 범위가 전사**다. 추가로 계정 발급·비활성화·인수인계·팀 생성·역할 변경·제명·프로필 관리·카테고리 관리·회사 정책 변경·타임시트 온디맨드 조회·태스크 팀 이동 |

**사다리 맨 위의 최상위 축**(2026-08-06 신설 · **0860에서 포함관계로 재정의**):

| 역할 | 부여 | 권한 요약 |
|------|------|-----------|
| **시스템 관리자(sys_admin)** | 데이터 시드(1040) 또는 **다른 sys_admin**이 profiles.is_sys_admin 부여(0860이 부여 축을 admin에서 sys_admin으로 되돌렸다) | **관리자 권한의 상위집합**이다 — `private.is_admin()`이 `is_admin OR is_sys_admin`이라(0860) 팀·프로젝트·카테고리·회사 정책·타임시트·직원 관리 등 admin이 하는 모든 것을 그대로 한다. **admin에게 없는 것은 딱 둘** — ① 전사 버그리포트 열람·상태 전이 ② 관리자(admin) 계정 발급·목록 조회·is_admin 부여·회수. 조직 축에서는 admin과 같아 팀 소속 없이 전역이며, 팀장·팀원으로 배정될 수도 있다(team_members.role은 독립 컬럼이다) |

역할 계층은 결국 **sys_admin ⊃ 관리자 ⊃ 팀장 ⊃ 팀원**이다.

- 역할 enum(user_role)에 ADMIN 값을 두지 않는다 — 관리자 판정은 profiles의 관리자 두 컬럼(`is_admin OR is_sys_admin`)이 정본이며 enum 값은 LEADER·MEMBER 2종뿐이다. **sys_admin도 enum 값이 아니다** — user_role에 값을 더하는 길은 0002가 봉인했고(ALTER TYPE DROP VALUE 불가), 두 컬럼을 하나로 합치면 "버그 처리·admin 계정 관리"를 admin과 분리해 줄 수단이 사라진다.
- **is_admin과 is_sys_admin은 여전히 상호배타다**(CHECK profiles_admin_axes_exclusive_chk — 0840, 라이브 실측). 0860은 이 CHECK를 건드리지 않았다: **데이터는 배타(한 사람의 등급은 하나), 권한은 코드의 포함관계**로 표현한다. 그래서 "관리자 목록"(listAccounts adminOnly = `is_admin = true`)에 sys_admin이 섞이지 않고, 계수·목록 로직이 단순하게 유지된다.
- **UserRole 랭크(MEMBER<LEADER<ADMIN)에는 sys_admin을 끼워 넣지 않는다** — 랭크는 팀 역할 축의 타입이고 sys_admin 값이 없다. 화면에서는 useIsAdmin이 `is_admin OR is_sys_admin`을 돌려주므로 sys_admin이 실효 ADMIN으로 승격되고, 포함관계의 **예외**(admin 계정 관리)만 useIsSysAdmin이 따로 판정한다(Sidebar의 `sysAdminOnly` 필드).
- **sys_admin이 0명이 되면 안 된다**(0860에서 변경). 두 축의 부여 권한이 모두 sys_admin에게 모였으므로 0명은 admin·sys_admin 발급 경로의 영구 잠금이다. 그래서 **profiles_last_sys_admin_guard를 신설해** 마지막 한 명의 회수를 막는다(에러 team.last_admin_protected). 인수인계는 새 sys_admin을 먼저 부여하면 열린다. 종전 문서의 "last_sys_admin 보호 가드를 두지 않았다"는 서술은 **폐기됐다** — 그 논거("admin이 다시 세울 수 있다")가 0860으로 성립하지 않는다.
- 거꾸로 **is_admin은 0명이어도 잠금이 아니다** — sys_admin이 admin 권한을 전부 가지기 때문이다. profiles_last_admin_guard의 계수도 `is_admin OR is_sys_admin`으로 넓혀 이 사실을 반영했다(0860). 다만 앱 표면인 `/api/admin/deactivate`의 자체 검사는 여전히 is_admin 계수만 보므로 더 엄격하다.
- 관리자는 팀에 소속되지 않아도 전역 권한을 갖는다. 화면 판정도 같은 축이라 **팀 0개 관리자도 간트 편집 권한이 열린다**. 다만 팀 목록에서 파생되는 표면(담당자 필터 칩·태스크 생성)은 함께 열리지 않는다 — 축이 다르기 때문이다. **보드 팀 필터(F-BOARD-29)는 여기서 갈라진다** — 후보를 소속 팀이 아니라 화면에 뜬 태스크의 team_id 집합에서 뽑아 팀 없는 관리자도 쓸 수 있다.
- 역할·멤버십 판정 헬퍼는 **13종**이다(private·security definer, 실행 권한은 authenticated에만 부여). 조직 축 5종 — **is_admin()** · **my_team_ids()** · **led_team_ids()** · **shares_team(대상)** · **is_my_member(대상)**. is_my_member는 관리자면 전역 참을 반환해 관리자 ⊃ 팀장 계층을 한 곳에서 구현한다. 프로젝트 축 6종 — my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids(정본 [16_projects.md](./16_projects.md)). 산출물 축 1종 — **can_author_project**(VIEWER 제외 참여 판정 · 0750). 시스템 관리 축 1종 — **is_sys_admin()**(0800 · is_admin()과 완전 동형 — language sql · stable · definer · search_path 빈 문자열 · fail-closed). 정책이 대상 테이블을 직접 서브쿼리하지 않고 전부 이 헬퍼를 거치는 이유는 자기 정책과의 무한 재귀를 피하기 위해서다.

---

## 화면 접근 권한 (28본)

| 화면 코드 | 화면명 | 라우트/표면 | 비인증 | 팀원 | 팀장 | 관리자 |
|-----------|--------|--------|:------:|:----:|:----:|:------:|
| AUTH-LOGIN | 로그인 | /login | 허용 | 리다이렉트→대시보드 | 〃 | 〃 |
| AUTH-INVITE | 초대 수락 | /invite | 허용(유효 초대) | 리다이렉트→대시보드 | 〃 | 〃 |
| AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password | 허용 | 허용 | 허용 | 허용 |
| AUTH-RESET | 비밀번호 재설정 | /reset-password | 허용(유효 링크) | 허용 | 허용 | 허용 |
| ONB-SETUP | 최초 로그인 초기 확인 | /onboarding | 차단→/login | 허용(미완료 시) | 〃 | 〃 |
| DASH-HOME | 대시보드 | /dashboard | 차단→/login | 허용(본인 태스크) | 허용(+리딩 팀 태스크) | 허용(+전사 태스크) |
| LOG-DAY | 타임테이블(일간+주간 히트맵 뷰) | /timetable | 차단→/login | 허용 | 허용 | 허용 |
| QUICK-MODAL | 빠른 기록(전역 오버레이) | (오버레이) | 차단 | 허용 | 허용 | 허용 |
| BOARD-KANBAN | 칸반보드 | /board | 차단→/login | 허용(읽기·상태 전이 — 생성·삭제 제외) | 허용 | 허용 |
| BOARD-GANTT | 간트 차트 | /board/gantt | 차단→/login | 허용(읽기 + 그리드 상태 셀만 편집) | 허용(기간·의존 링크·실행취소) | 허용(전역 판정) |
| BOARD-WBS | WBS 트리 | /board/wbs | 차단→/login | 허용(읽기 + 상태 셀만 편집) | 허용(인라인 편집·하위 추가·계층 이동) | 허용 |
| TASK-DETAIL | 태스크 상세 | /board?task={id} 제자리 패널 | 차단→/login | 허용(본인·가시 — 상태 변경·댓글·첨부 다운로드·이슈 보고/해결 포함, 삭제 제외) | 허용(리딩 팀) | 허용(전사) |
| AI-SUMMARY | AI 업무 요약 | /summary | 차단→/login | 허용(본인) | 허용(본인) | 허용(본인) |
| EFF-STATS | 효율 지표 | /efficiency | 차단→/login | 허용(본인) | 허용(+팀원) | 허용(전사) |
| TEAM-MAIN | 팀 관리 | /team | 차단→/login | 차단→/dashboard | 허용(조회·역할 표시 — 10열) | 허용(전사 · 관리 열 포함 11열) |
| TEAM-MEMBER | 팀원 상세 | /team?member={id} 제자리 드로어 | 차단→/login | 차단 | 허용(리딩 팀) | 허용(전사) |
| TEAM-TIMESHEET | 타임시트(온디맨드 조회) | /timesheet | 차단→/login | 차단→/dashboard | 차단→/dashboard | 허용 |
| NOTIF-LIST | 알림센터 | /notifications | 차단→/login | 허용(본인) | 허용(본인) | 허용(본인) |
| SET-MAIN | 설정 | /settings | 차단→/login | 허용(4섹션) | 허용(4섹션) | 허용(+카테고리·회사 정책 = 6섹션) |
| ADMIN-USERS | 직원 관리 | /admin/users | 차단→/login | 차단→/dashboard | 차단→/dashboard | 허용 |
| **ADMIN-MANAGERS** | 관리자 관리 | /admin/managers | 차단→/login | 차단→/dashboard | 차단→/dashboard | **차단→/dashboard**(sys_admin 단독) |
| **BUG-MAIN** | 버그 리포트 | /bug-reports | 차단→/login | 허용(본인 리포트 · 제보·수정·삭제) | 좌동 | 좌동(**전사 열람·상태 전이는 sys_admin 단독**) |
| **PROJ-LIST** | 프로젝트 목록 | /projects | 차단→/login | 허용(내 활성 투입 프로젝트) | 허용(+내 팀원이 참여한 프로젝트 — 읽기) | 허용(전사 · 등록 버튼 포함) |
| **PROJ-DETAIL** | 프로젝트 개요 | /projects/[id] | 차단→/login | 허용(가시 범위 내 읽기) | 허용(가시 범위 내 읽기) | 허용(+수정·상태 전환·보관) |
| **PROJ-MEMBERS** | 투입 인력 | /projects/[id]/members | 차단→/login | 허용(읽기) | 허용(읽기) | 허용(+투입·철수 — 해당 PM도 가능) |
| **PROJ-DOCS** | 산출물 | /projects/[id]/documents | 차단→/login | 허용(읽기·다운로드 — VIEWER 제외 참여자는 등록·업로드·검토 요청) | 좌동(팀장 축은 읽기만 넓힌다) | 허용(전사 · 승인·반려·속성 수정·폐기 포함) |
| **PROJ-MILESTONE** | 마일스톤 | /projects/[id]/milestones | 차단→/login | 허용(읽기) | 좌동 | 허용(+추가·수정·완료 전환·삭제 — 해당 PM·PL도 가능) |

- 비인증 허용은 **AUTH-LOGIN·AUTH-INVITE·AUTH-FORGOT·AUTH-RESET 4본**뿐이다. 자기 회원가입 경로(/signup)는 없다.
- **PROJ 5본에는 proxy.ts 역할 게이트가 없다** — 조직 역할과 프로젝트 역할이 독립 축이라 팀원도 자기가 투입된 프로젝트에는 들어가야 한다. 가시 범위 밖 진입은 403이 아니라 "프로젝트를 찾을 수 없습니다"로 응답해 대상의 존재를 노출하지 않는다. 위 표의 팀원·팀장 열은 **조직 역할** 기준이며, 산출물·마일스톤의 실제 조작 권한은 그 프로젝트의 역할(PM·PL·MEMBER·VIEWER)이 정한다.
- **표의 "관리자" 열은 `is_admin OR is_sys_admin` 축이다**(0860). sys_admin은 admin의 상위집합이므로 **이 열의 모든 칸을 그대로 상속한다** — 종전의 "sys_admin은 상호배타라 그 열에 들지 않는다"는 서술은 폐기됐다. sys_admin만 갖는 두 예외(ADMIN-MANAGERS 진입 · BUG-MAIN의 전체 열람·처리)는 해당 화면에 비고로 병기했다.
- proxy.ts의 역할 게이트는 **/admin/managers = SYS_ADMIN** · /timesheet*·그 밖의 /admin* = ADMIN · /team* = LEADER(admin 포함)뿐이다 — **NOTIF-LIST·SET-MAIN·BUG-MAIN에는 역할 게이트가 없다**(전원 접근, RLS로 격리). 차단은 403 화면이 아니라 /dashboard 리다이렉트다. **SYS_ADMIN 판정이 일반 /admin/ 규칙보다 먼저 오는 것이 규칙**이다 — 이 경로는 포함관계(sys_admin ⊃ admin)의 **예외**라서, 순서를 뒤집으면 통과해선 안 될 admin이 관리자 관리 화면에 들어온다. **ADMIN·LEADER 게이트의 판정식은 `is_admin OR is_sys_admin`이므로 sys_admin도 통과한다**(0860).
- proxy는 /api/**를 타지 않는다 — Route Handler **17본**의 인증은 각 라우트가 스스로 진다.
- 화면 노출 제어는 사용성 장치이고 판정은 서버·DB다 — 네비에서 감춘 화면도 직접 진입 시 정책·가드가 다시 거부한다.
- 화면 코드가 없는 화면 내 다이얼로그·오버레이는 **34종**이다 — 공통 다이얼로그 기반 32종 + 자체 포털 드로어 2종(팀원 드릴다운·모바일 내비). 2026-08-02에 프로젝트 축 3종·산출물 축 4종·체크리스트 1종이, **2026-08-06에 버그 제보·수정 폼(겸용 1종)·버그 리포트 상세·관리자 발급 3종**이 더해졌다. **이 절은 개괄이며 전수 열거의 정본은 [../07_screen/01_standards.md](../07_screen/01_standards.md) §1-5다** — 화면 코드 없는 요소 축(35종)과 오버레이 축(34종)은 집합이 달라 두 값을 섞어 쓰지 않는다. 삭제·승격·해결·폐기·철수·**버그 처리 전이** 확인 등은 팝업 내 팝업 금지 원칙에 따라 인라인 전환으로 처리한다.

---

## 데이터 접근 권한 (32테이블 + auth.users)

표기: **본인**=user_id(또는 그에 준하는 소유 축)=auth.uid() · **리딩 팀**=is_my_member(대상)(관리자는 전역 참) · **같은 팀**=shares_team(대상) · **—**=해당 명령의 RLS 정책이 없어 사용자 세션은 전부 거부되고 서버 전용 경로(크론·definer 함수·service role)만 수행한다.

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 비고 |
|--------|--------|--------|--------|--------|------|
| profiles | 본인 OR 같은 팀 OR 관리자 **OR sys_admin**(0850) | 본인(id=uid) | 본인 OR 관리자(is_admin·**is_sys_admin** 컬럼은 컬럼 가드) | — | is_admin 컬럼 자기 상향은 profiles_admin_guard가, 마지막 관리자 강등은 profiles_last_admin_guard가, **is_sys_admin 변경은 profiles_is_sys_admin_guard**가 거부한다. 두 축 겸임은 CHECK **profiles_admin_axes_exclusive_chk**가 23514로 막는다. **sys_admin 열람 축을 더한 근거**: 처리자가 제보 작성자와 발급 대상 관리자를 식별해야 그 일이 성립하는데, 제보 본문은 이미 전량 열려 있어 이름만 가리는 것은 보호가 아니라 결손이다(reporter_id는 어차피 보이므로 익명성이 생기지도 않는다). **UPDATE 축은 넓히지 않았다.** avatar_url 컬럼은 0640에서 삭제 |
| notification_settings | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | — | 팀 확장 근거는 효율 분모 정합(제외 시간대·주말 설정이 여기 있어 팀장이 못 읽으면 같은 사람의 기록률이 화면마다 갈린다). snooze_minutes 컬럼은 0640에서 삭제 |
| mail_settings | 본인 | 본인 | 본인 | — | 팀 읽기 확장 대상이 아니다 |
| categories | 전원(인증 사용자) | 관리자(created_by=uid AND is_admin) | 관리자 | — | 전사 공용 단일 세트. 삭제 정책 없음(보관만). productivity_weight 컬럼은 0630에서 삭제 |
| daily_work_schedules | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | 본인 | 팀장은 열람만 하고 대신 설정하지 않는다. RPC 없이 직접 DML한다 |
| holidays | 전원 | — | — | — | 소유권 없는 전역 lookup. 쓰기는 크론(service role) 전용 |
| leaves | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | 본인 | 등록·취소는 본인 전용, 승인 절차 없음 |
| tasks | 본인 **OR 리딩 팀**(읽기 확장) **OR 내가 PM·PL인 프로젝트**(0830이 투입자 전원 → 리드 한정으로 좁혔다) | **관할 리더·관리자**(created_by=uid AND is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin)) | 본인 OR 리딩 팀(**11컬럼 제외**는 컬럼 가드) | **관할 리더·관리자**(is_my_member(user_id)) | 생성·삭제 축이 동일(is_my_member)이라 만든 사람이 지운다는 대칭이 성립 |
| **task_links** | 양쪽 태스크가 모두 보일 때 | **관할 리더·관리자**(created_by=uid AND 양쪽 태스크가 리딩 팀 또는 admin 범위) | 좌동(양쪽 검사) | 선행 태스크가 리딩 팀 또는 admin 범위 | 0680 신설. 무결성(존재·팀 동일·순환)은 task_links_guard(definer)가, 중복·자기참조는 제약이 막는다 |
| task_issues | 본인(user_id) OR 보고자 본인 OR 리딩 팀(is_my_member(user_id)) | 보고자 본인(대상이 본인 OR 리딩 팀) | 보고자 본인 OR 리딩 팀(**content 불변·resolution 1회**) | **—** | 삭제 정책 없음 — 이력 보존. resolved_by·resolved_at은 트리거가 강제 세팅 |
| task_comments | 대상 태스크 가시성 상속 | 작성자 본인(대상 태스크가 보이면) | **—** | **—** | 등록만 열려 있어 사후 위조·삭제 불가 |
| task_attachments | 대상 태스크 가시성 상속 | **관할 리더·관리자**(uploader_id=본인 AND is_my_member(담당자)) | **—** | 업로더 본인 OR 관할 리더·관리자 | 읽기·쓰기 축이 다른 유일한 테이블 |
| task_activities | 대상 태스크 가시성 상속 | **—**(definer 트리거 전용) | **—** | **—** | append-only. 사용자 세션 쓰기 경로 없음 |
| work_logs | **본인만** | 본인 | 본인 | 본인 | **팀 읽기 확장 없음** — 팀 열람은 집계 함수만 |
| work_log_entries | **본인만** | 본인 | 본인 | 본인 | 슬롯 소유자와 동일 판정 |
| ai_summaries | 본인 | 본인 | 본인 | — | (사용자, 기간) 유니크 캐시. 삭제 정책 없음 |
| ai_usage_logs | 본인 | 본인 | — | — | append-only 상한 원장 |
| mail_logs | 본인 | — | — | — | 전 사용자 합산 상한 원장 — service role 전용 쓰기 |
| notifications | 본인 | **—**(definer·service role 전용) | 본인(**read_at·snooze_until만**, 나머지 11컬럼은 컬럼 가드) | 본인 | append-only 원장 관례. INSERT 정책 없음 |
| teams | 같은 팀 OR 관리자 | 관리자 | 관리자 | 관리자 | 삭제 시 남은 태스크가 있으면 tasks의 팀 FK(RESTRICT)가 먼저 거부한다 |
| team_members | 같은 팀 OR 관리자 | 관리자 | 관리자(역할 변경) | 관리자(제명 — 미완료 태스크 가드) | (팀, 사용자) 복합 키 |
| team_access_logs | 본인이 열람 대상 OR 관리자 | **—**(definer 집계 함수 전용) | — | — | append-only 감사 원장 |
| app_settings | 전원 | — | 관리자 | — | 단일 행(id=1) — 출근 창·기준 근무·휴게·등급 컷오프. max_entries_per_slot 컬럼은 0640에서 삭제 |
| **projects** | 내 활성 투입 OR 관리자 OR 내 리딩 팀원이 참여한 프로젝트 | 관리자 | 관리자 OR PM 본인(**4컬럼 제외**는 컬럼 가드) | 관리자 | 소유자 컬럼이 없고 투입 여부로 판정한다. 통상 정리는 하드 삭제가 아니라 archived_at |
| **project_members** | projects와 동일 3축 | 그 프로젝트 PM 또는 관리자(RPC 경유) | 좌동(철수 = left_at 기록) | — | 복합 PK(프로젝트, 사용자). 철수는 행 삭제가 아니라 이력 보존 |
| **documents** | projects와 동일 3축 | **VIEWER 제외 참여자·관리자**(can_author_project AND 담당자 본인 또는 관리자) | 그 프로젝트 PM 또는 관리자(**3컬럼 제외**는 컬럼 가드) | 관리자 | 통상 정리는 archived_at. 프로젝트 FK가 RESTRICT라 산출물이 걸린 프로젝트는 하드 삭제되지 않는다 |
| **document_versions** | 상위 문서 가시성 상속 | **—**(definer RPC 전용) | **—** | **—** | append-only. 버전 채번·상태 전이 규칙이 RPC 안에 있어 직접 DML 정책을 두지 않는다 |
| **document_access_logs** | 관리자 OR 그 프로젝트 PM | **—**(definer 함수 전용) | — | — | append-only 반출 감사 원장. 열람 정책은 열려 있으나 **앱에 조회 화면이 없다** |
| **project_milestones** | projects와 동일 3축 | 그 프로젝트 PM·PL 또는 관리자 | 좌동 | 좌동 | RPC 없이 직접 DML. 삭제 시 연결 태스크의 milestone_id는 FK SET NULL로 풀린다 |
| **bug_reports** | 작성자 본인 OR **sys_admin** | 인증 사용자 전원(reporter_id=uid — 명의 위조만 막는다) | 작성자 본인 **AND status='PENDING'**(**content 외 컬럼은 컬럼 가드**) | 좌동 | 팀·리더 확장이 없다 — 제보 본문에는 사용자가 겪은 화면·데이터가 그대로 적히므로 처리 담당 외에 넓히지 않는다. **sys_admin의 UPDATE·DELETE 정책도 두지 않는다** — 상태 전이는 전부 definer RPC 경유여야 알림 발화·해결내역 초기화가 한 트랜잭션에서 보장되고, 하드 삭제는 제품 기능이 아니다 |
| **bug_report_attachments** | 상위 리포트 가시성 상속 | 부모가 본인 소유 **AND PENDING**(uploader_id=uid) | **—** | 좌동(부모 축) | append-only — UPDATE 정책을 두지 않는다(교체는 삭제 후 재업로드). **읽기와 쓰기의 축이 다르다** — 읽기는 sys_admin에게도 열리지만 쓰기·삭제는 작성자 전용이고 처리자는 열람만 한다 |

- 정책 총수는 **public 95**이며 32테이블 전부 RLS ENABLE이다(FORCE는 0). 버그리포트 2테이블이 그중 **7개**를 갖는다(bug_reports 4 · bug_report_attachments 3 — 2026-08-06 라이브 실측).
- auth.users는 Supabase Auth가 관리한다. 계정 비활성화·재활성화는 앱 테이블이 아니라 service role Route Handler가 Auth 상태(ban_duration)로 처리한다.
- Storage 버킷은 **3개**다(라이브 실측 2026-08-06 · storage 정책 **9**). **task-files**(비공개·10MB·정책 3개) — 읽기는 경로 첫 세그먼트 태스크가 보이는 사용자(다운로드는 60초 서명 URL), 쓰기는 그 태스크 담당자에 대해 is_my_member가 참인 사용자, 삭제는 오브젝트 소유자 또는 같은 조건. **project-docs**(비공개·50MB·MIME 18종·정책 3개) — 읽기는 경로 첫 세그먼트 프로젝트가 보이는 사용자, 쓰기는 그 프로젝트의 작성 권한자(VIEWER 제외 참여·관리자), 삭제는 관리자 전용 정리 경로다. **bug-files**(비공개·10MB·정책 3개) — 경로 첫 세그먼트가 리포트 id이며 읽기는 그 리포트가 보이는 사용자(작성자·sys_admin), 쓰기·삭제는 **그 리포트가 본인 소유이고 PENDING**일 때다. **세 버킷 모두 UPDATE 정책이 없다** — 교체를 삭제 후 재업로드로 처리하거나(task-files·bug-files) 버전이 append-only라 교체 개념 자체가 없다(project-docs). **avatars·task-attachments 버킷은 0640에서 삭제**됐고 프로필 사진 기능 자체가 없다.
- **bug-files 삭제 정책이 리포트 삭제 순서를 강제한다.** 정책이 "그 리포트가 본인 소유 + PENDING"을 EXISTS로 요구하므로 행을 먼저 지우면 그 조건이 영원히 거짓이 되어 오브젝트를 누구도 지울 수 없다(영구 고아). 그래서 앱은 **오브젝트 → 행** 순서로 지운다 — 다른 도메인과 반대인 유일한 자리다.

---

## 컬럼 수준 권한 (BEFORE UPDATE 가드)

RLS는 행 단위만 표현하므로 컬럼 권한은 BEFORE 트리거로 강제한다. 판정식·트리거명 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

| 테이블 | 가드 컬럼 | 규칙 | 위반 코드 |
|--------|-----------|------|-----------|
| profiles | is_admin · **is_sys_admin** | **sys_admin 세션이 아니면 변경 거부**(profiles_admin_guard · profiles_is_sys_admin_guard — 0860이 두 가드의 축을 sys_admin으로 고정). 마지막 관리자·마지막 sys_admin의 강등은 별도 가드(profiles_last_admin_guard · **profiles_last_sys_admin_guard**)가 거부 | **team.not_sys_admin**(403). 후자들이 던지는 team.last_admin_protected(409)는 **앱 경로가 도달하지 못한다** — 두 컬럼을 UPDATE하는 표면이 없어(발급은 INSERT 시드, 비활성화는 SELECT 검사, 프로필 저장은 이 컬럼을 제외) 에러 코드 전수에 넣지 않는다 |
| profiles | **is_sys_admin** | 값이 그대로면 통과 → auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role)는 우회 → 그 밖에는 변경 주체를 제한(profiles_is_sys_admin_guard·definer, BEFORE UPDATE OF). **0840이 그 주체를 sys_admin에서 admin으로 옮겼다** — 상호배타 아래에서 "sys_admin만 바꾼다"는 규칙은 sys_admin이 0명일 때 교착이 되기 때문이다(admin은 정의상 sys_admin이 될 수 없어 자기 부트스트랩도 불가). 자기 상향은 그대로 막힌다 — admin이 자신에게 주려 하면 CHECK가 거부한다. **앱에 이 컬럼을 UPDATE하는 표면은 아직 없다**(첫 계정은 1040이 데이터로 심는다) | bug_report.not_sys_admin(403 · P0001) · **profiles_admin_axes_exclusive_chk 위반 시 23514**(앱이 "한 계정이 관리자와 시스템 관리자를 겸할 수 없습니다."로 정제) |
| **bug_reports** | content 외 전 컬럼(status·resolution·resolver_id·resolved_at·reporter_id 등) | 작성자의 UPDATE는 content만 허용한다(bug_reports_column_guard). updated_at은 검사에서 빼고(set_updated_at이 덮는다), auth.uid() NULL 경로는 통과시킨다. 상태·해결내역 축의 유일한 경로는 definer RPC update_bug_report_status다 | bug_report.field_locked(403) |
| tasks | user_id·team_id·difficulty·start_date·due_at·priority·title·description·parent_id·project_id·milestone_id(**11컬럼**) | 변경 주체가 **변경 전** 팀의 리더·관리자(또는 변경 전 프로젝트의 PM·PL)가 아니면 거부(tasks_column_guard). team_id 변경은 리더로도 부족하고 admin 전용이며, project_id 변경은 admin 또는 이동 전후 프로젝트 양쪽의 PM·PL이다. INSERT 시에는 담당자의 그 팀 소속과 (프로젝트 지정 시) 그 프로젝트 멤버 여부를 검사한다 | team.field_locked(403) · team.not_member(403) · project.field_locked(403) · project.not_member(403) |
| tasks | parent_id | 자기참조·순환·3단계 초과 차단(tasks_hierarchy_guard) | board.invalid_hierarchy(422) |
| tasks | milestone_id | 마일스톤과 태스크의 **프로젝트 일치** 강제(tasks_milestone_guard·definer). milestone_id 또는 project_id가 실린 INSERT·UPDATE에만 걸린다. **milestone_id를 지정하는 앱 표면이 없어 현재 앱 요청으로는 발화하지 않는다** | project.milestone_mismatch(422) · common.not_found(404) |
| tasks | project_id(링크 축) | 선후행 링크가 걸린 태스크의 한쪽만 프로젝트를 옮기는 변경 차단(tasks_project_link_guard) | board.link_cross_project(422 설계값) |
| projects | code·manager_id·status·archived_at(**4컬럼**) | 행 권한은 admin 또는 manager_id 본인까지 열리고 그 안에서 이 4컬럼만 admin 전용으로 잠근다(projects_column_guard) | project.field_locked(403) |
| documents | doc_no·project_id·current_version_id(**3컬럼**) | 번호·소속은 발급 후 불변(대외 인용·감사 추적이 끊긴다). 정본 포인터는 트랜잭션 로컬 GUC 신호를 세운 RPC 경로만 통과한다(documents_column_guard) | document.field_locked(403) |
| task_links | source_id·target_id | 양쪽 태스크 존재·**프로젝트 동일**·순환 없음(task_links_guard·definer) | common.not_found(404) · **board.link_cross_project**(400 현행/422 설계값) · board.link_cycle(422) |
| task_issues | content·resolution·상태 재오픈·식별 컬럼 | 본문 불변 · 처리 내용 NULL→값 1회 · RESOLVED에서의 재오픈 거부 · resolved_by/at 강제 세팅(task_issues_guard) | task.issue_content_immutable(403) · task.issue_resolution_immutable(403) · team.field_locked(403) |
| notifications | read_at·snooze_until 외 **11컬럼** | 트랜잭션 로컬 GUC가 세팅된 push_notification 경로만 예외 통과(notifications_column_guard) | notification.field_locked(내부 가드 — 앱 표면 코드 없음) |
| work_log_entries | (INSERT 시) 건너뜀 슬롯 | 건너뜀 슬롯의 항목 추가 거부(work_log_entries_limit_guard) — **이름과 달리 항목 수는 세지 않는다**(상한 폐지) | log.entry_on_skipped_slot(409) |
| team_members | (DELETE 시) 미완료 태스크 | 그 팀에서 그 사용자의 미완료 태스크가 남아 있으면 제명 거부(team_members_delete_guard) | team.member_has_tasks(409) |

**tasks의 잠금 컬럼이 11개인 근거**: due_at은 납기 준수율(가중 45)의 준수 판정 기준이자 이행 난이도 비중(가중 25)의 마감 도래 판정 입력이라, 담당자가 마감을 미루면 가중 70/100을 자기 채점하게 된다. 난이도는 두 축 모두의 가중치라 같은 논리로 잠근다. start_date는 산식의 직접 입력이 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다. 0650에서 제목·설명·우선순위·상위가 추가돼 **팀원에게 남는 태스크 편집 권한은 status 하나**가 됐다. 0720이 project_id를(팀원의 임의 변경은 가시성 우회다), 0770이 milestone_id를(일정 마디 배정도 계획 축이다) 더해 9 → 10 → 11이 됐다. 판정 기준은 언제나 변경 **전** 축(OLD.team_id·OLD.project_id)이라 팀·프로젝트를 옮기며 권한을 만들어 내는 우회가 성립하지 않는다. sort_key는 **의도적으로 잠그지 않는다** — 상태 변경과 같은 UPDATE에 실리므로 잠그면 팀원의 상태 변경 자체가 막힌다.

---

## 공유·전역 자원 정책 요약

| 자원 | 열람 | 쓰기 | 근거 |
|------|------|------|------|
| categories | 인증 사용자 전원 | 관리자 | 전사 공용 단일 세트여야 팀 드릴다운·팀 간 분포 비교가 성립한다 |
| holidays | 인증 사용자 전원 | 정책 없음(크론 service role) | 소유권 없는 전역 lookup |
| app_settings | 인증 사용자 전원 | 관리자 | 회사 정책 단일 행 — 출근 창·기준 근무·휴게·등급 컷오프 |
| profiles | 본인·같은 팀·관리자·**sys_admin** | 본인·관리자(is_admin·is_sys_admin은 컬럼 가드) | 담당자 표시·팀 화면 표시명 · **버그 처리자의 작성자 식별**(0850) |
| task-files(Storage) | 대상 태스크 가시성 상속(서명 URL 60초) | 관할 팀장·관리자(업로드) | 첨부는 팀장·관리자가 배포하고 담당자가 받는다 |
| project-docs(Storage) | 경로 첫 세그먼트 프로젝트의 가시성 상속(서명 URL 60초) | VIEWER 제외 참여자·관리자(업로드) · 삭제는 관리자 | 납품 산출물은 참여자가 만들고 프로젝트 참여자가 받는다. 반출은 감사 원장에 남는다 |
| **bug-files(Storage)** | 경로 첫 세그먼트 리포트의 가시성 상속(서명 URL 60초 · 작성자·sys_admin) | 작성자 본인 **AND 리포트가 PENDING**(업로드·삭제 동일 축) | 제보 첨부는 제보자가 붙이고 처리자는 읽기만 한다. 처리에 들어간 뒤에는 첨부도 잠긴다 |
| 팀 집계(함수) | 팀장(리딩 팀)·관리자(전사) | — | 반환 타입에 메모를 담지 않는 definer 함수만 노출하고 호출 시 감사 로그를 남긴다 |

---

## 서버 전용 경로

크론 4종과 관리 경로 10종은 Authorization 헤더의 Bearer CRON_SECRET 또는 세션+관리자(또는 시스템 관리자) 재확인으로 보호한다. 상세는 [13_scheduled_jobs.md](./13_scheduled_jobs.md)를 본다. Route Handler는 총 **17본**이며 전부 Node.js 런타임이다.

| 경로 | 인증 수단 | 설명 |
|------|-----------|------|
| GET /api/cron/sync-holidays·daily-report·log-reminder·**daily-notify** | Bearer CRON_SECRET | 크론 4종(§13). 미설정은 503, 불일치는 401로 구분한다 |
| POST /api/auth/login | 없음(공개 표면) | 로그인 — 실패를 401 단일 응답으로 수렴시킨다 |
| POST /api/summary | 세션(본인) | AI 요약 생성 — 1일 상한 서버 원자 선점 |
| POST /api/mail/send | 세션(본인) | 온디맨드 메일 발송 — 수신·개인 상한 판정 후에야 service role을 만든다 |
| POST /api/admin/invite·invite/resend·invite/cancel·deactivate·reactivate·handover | 세션 + requireAdmin() | 계정 발급·관리. **invite는 body.isAdmin===true를 team.not_sys_admin(403)으로 거부한다**(2026-08-06 — 이 경로로 관리자를 만들 수 없다) |
| GET /api/admin/handover/preview·teams·users | 세션 + requireAdmin() | 조회 전용 |
| **GET·POST /api/admin/managers** | 세션 + **requireSysAdmin()** | 관리자(is_admin) 계정 목록·발급. 가드가 requireAdmin이 아닌 **유일한** 관리 라우트다 |

requireAdmin()은 ①세션 확인 실패 시 auth.unauthenticated(401) ②같은 세션 클라이언트로 profiles.is_admin 조회 실패 시 team.not_admin(403) 순으로 판정한다. **requireSysAdmin()은 같은 순서·같은 형식이며 ②에서 profiles.is_sys_admin을 보고 team.not_sys_admin(403)을 던진다.** **service role 클라이언트는 가드 통과 후 필요 시점에만 생성**한다 — 순서를 뒤집으면 판정이 RLS 밖에서 이뤄져 가드가 근거를 잃는다. 인수인계와 팀 목록 조회는 service role을 쓰지 않는다(전자는 RPC가 세션 사용자를 요구하고, 후자는 admin 세션이면 RLS로 전체가 보인다).

**라우트를 나눈 것 자체가 통제다.** 발급 권한 축이 다르므로(/api/admin/invite는 admin이 팀장·팀원을, /api/admin/managers는 sys_admin이 admin을 발급) 한 라우트에 두면 가드가 본문 값에 따라 갈리고, 그런 가드는 한 번의 분기 실수로 admin이 admin을 만드는 경로를 연다. 나누면 **가드가 파일 첫 줄에서 단 하나로 확정된다**. admin이 admin을 만들 수 없는 것은 3중으로 강제된다 — ① requireSysAdmin ② invite의 isAdmin 플래그 폐지 ③ DB(profiles_admin_guard + profiles_admin_axes_exclusive_chk).

---

## RLS 핵심 원칙

| 원칙 | 내용 |
|------|------|
| 기본 거부 | 전 테이블(**32종**) RLS ENABLE + 명시 정책만 허용. 정책이 없는 명령은 거부다 |
| 소유자 기본 | 기본은 소유자 본인이며 팀·전사 확장은 명시 정책으로만 연다 |
| 기록 비확장 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀 열람은 메모를 반환하지 않는 definer 집계 함수 전용이며 호출은 감사 로그를 남긴다 |
| 역할 헬퍼 | 역할·멤버십 판정은 private security definer 헬퍼로만 수행해 정책 재귀를 피한다 |
| 컬럼 가드 | RLS로 표현할 수 없는 컬럼 권한은 BEFORE 트리거로 강제한다(가드 **16종** — 2026-08-02 projects_column_guard · tasks_project_link_guard · documents_column_guard · tasks_milestone_guard, **2026-08-06 bug_reports_column_guard · profiles_is_sys_admin_guard** 신설) |
| 불변식 가드 | 관리자 최소 1명은 트리거(profiles_last_admin_guard)가 지킨다. **sys_admin에는 같은 가드를 두지 않는다** — 0명이 되어도 잠기는 것은 버그리포트 처리 하나뿐이고 admin이 다시 부여할 수 있어 스스로 복구된다. 두 축의 겸임 금지는 트리거가 아니라 **CHECK**가 지킨다 |
| 이력 불변 | task_activities·team_access_logs·ai_usage_logs·mail_logs·notifications·**document_access_logs**는 append-only이며 사용자 세션 쓰기·삭제 경로가 제한적이다. task_comments는 INSERT만 열려 사후 위조·삭제 경로가 없다. **document_versions도 같은 축**이다 — 사용자 세션 쓰기 정책이 아예 없어 definer RPC만 행을 만들고 폐기는 삭제가 아니라 상태(OBSOLETE)로 표현한다. **bug_report_attachments는 UPDATE 정책만 없는 절반 축**이다 — 교체는 삭제 후 재업로드이나 작성자의 삭제 자체는 열려 있다(PENDING 한정) |
| 효율 함수 3계층 | 산식의 유일한 정의처는 private.calc_efficiency_core(definer)이며 세션 실행 권한을 회수한다. 공개 표면은 본인 전용 definer 래퍼 calc_efficiency(대상 지정 인자 없음)와 팀 집계 definer 2종뿐이다 |
| definer 총수 | security definer 함수는 **51종**이다(public + private · 라이브 실측 2026-08-06 · 전수 정본 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)). 산출물 축이 더한 6종은 can_author_project · add_document_version · request_document_review · review_document_version · log_document_access · tasks_milestone_guard이며 **register_document는 invoker**다 — 최종 강제를 documents INSERT 정책에 위임한다(create_project와 같은 논증). 버그리포트 축이 더한 것은 **private.is_sys_admin · update_bug_report_status · profiles_is_sys_admin_guard**이며, **bug_reports_column_guard는 invoker**다(documents_column_guard·notifications_column_guard와 같은 축) |
| service role | 크론·계정 관리 경로 전용이다. 클라이언트 번들에 키를 노출하지 않는다 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [14_team.md](./14_team.md) | 팀·역할·할당·집계 열람·계정 관리 권한(F-TEAM 전체) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 인증 경계·관리자 전역 판정·관리 경로 가드(F-AUTH-09) |
| [06_board_tasks.md](./06_board_tasks.md) | 태스크 쓰기 예외·잠금 11컬럼·의존 링크 쓰기 축·이슈/댓글/첨부 접근 축(F-BOARD-13·17·28) |
| [16_projects.md](./16_projects.md) | 프로젝트 역할 4종·투입 기반 가시성 3축·projects 4컬럼 가드(F-PRJ-04·07·08) |
| [17_documents.md](./17_documents.md) | 산출물 권한 3등급(작성 ⊂ 승인 ⊂ 문서 관리)·버전/감사 테이블의 쓰기 정책 부재·project-docs 버킷·documents 3컬럼 가드(F-DOC-02·06·07·09 · F-MS-02·06) |
| [09_settings.md](./09_settings.md) | 카테고리·회사 정책의 관리자 전용 쓰기(F-SET-05·07) |
| [08_efficiency.md](./08_efficiency.md) | 효율 함수의 3계층 원칙과 타인 조회 검증(F-EFF-02·07) |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 서버 전용 크론 경로 상세 |
| [15_notifications.md](./15_notifications.md) | notifications의 INSERT 정책 부재·컬럼 가드 11종 |
| [18_bug_reports.md](./18_bug_reports.md) | sys_admin 축의 정의·부여 경로·상호배타 CHECK · bug_reports 2테이블 정책 7개 · bug-files 버킷 · 상태 전이 RPC 단일 경로(F-BUG-05·06·07 · F-TEAM-19) |

---

## 관련 문서

- 정책 SQL 정본: [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 정본: [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 팀 RBAC 위협 모델: [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- RLS 소유자 격리 아키텍처: [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md)
