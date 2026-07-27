# 권한 매트릭스

> **대상**: DayLog 전 도메인 화면·데이터 접근 권한 매트릭스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 INSERT·DELETE를 팀장·관리자로 옮기고 task_comments·task_attachments·task-files 버킷을 등재한다
> **개정일**: 2026-07-26 — 컬럼 가드 잠금 컬럼을 4 → 6(+ start_date · due_date)으로 넓히고 타인 배정 태스크의 팀 필수 조건을 반영한다(D-18)
> **개정일**: 2026-07-26 — TASK-DETAIL·TEAM-MEMBER 표면을 제자리 패널로 재규정하고 화면 내 요소 표기를 좌측 네비로 정합
> **원천**: 설계 문서군 작업 계약(.omc/handoffs/design_contract.md) 4·5·6·7절 · 태스크 권한·협업 표면 작업 계약(.omc/handoffs/rbac_task_creation_change.md) 6·10절 · reference/features.md(역할별 권한 참고) · **정책 정본** [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)

> **이 문서의 지위**: 본 매트릭스는 RLS 정책 정본([../05_database/08_rls_policies.md](../05_database/08_rls_policies.md))에서 파생한 **요약 뷰**다. 두 문서가 어긋나면 **05_database가 우선**하며 본 문서를 근거로 정책을 구현하지 않는다. 정책 SQL·헬퍼 정의·마이그레이션 순서는 05_database가 정본이다.
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. work_log_entries의 INSERT 가드가 건너뜀 슬롯 하나로 줄어든다

역할 계층은 **관리자 ⊃ 팀장 ⊃ 팀원**이며 판정은 하이브리드다 — 관리자 여부는 profiles.is_admin 전역 판정, 팀장·팀원은 team_members.role 팀별 부여다. 기본 접근은 소유자 본인(user_id = auth.uid())이고 확장은 명시 정책으로만 연다. 확장 축은 세 가지다. ① 팀장은 리딩 팀 구성원의, 관리자는 전사의 **tasks · leaves · notification_settings · daily_work_schedules 4종**을 읽기 확장한다. ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀 열람은 반환 타입에 메모를 담지 않는 security definer 집계 함수만 통하며 호출은 감사 로그를 남긴다. ③ 쓰기는 원칙적으로 본인만이고 예외(팀장·관리자의 태스크 생성·할당·기간 조정·삭제·첨부 등록, 관리자 관리, 확정 스냅샷 생성)만 명시한다. 모든 판정은 애플리케이션 코드가 아니라 DB 계층에서 강제한다 — RLS + private security definer 헬퍼 + BEFORE UPDATE 컬럼 가드다. 계정 발급·비활성화·인수인계만 service role Route Handler 예외이며 서버가 관리자 가드를 재확인한다.

---

## 역할 정의

| 역할 | 부여 | 권한 요약 |
|------|------|-----------|
| **팀원(MEMBER)** | 계정 발급 시 관리자가 지정 | 본인 데이터만 읽고 쓴다. **할당받은 태스크를 수행**(상태 전이·기록 연결·제목/설명/우선순위 편집)하고 **이슈를 보고·해결 처리**하며, **댓글로 진행 상황을 공유하고 이슈를 논의**하고, **첨부파일을 내려받는다**. **태스크 기간(시작일·마감일)을 직접 조정하지 않고 이슈로 요청한다**(F-TASK-04). 본인 휴가/근무시간을 관리한다. **태스크를 생성·삭제하지 않는다** |
| **팀장(LEADER)** | 계정 발급 시 지정 또는 관리자가 역할 변경 | 팀원 권한 + 리딩 팀 구성원의 태스크·휴가·알림 설정·일별 근무시간 읽기, 집계 함수 경유 기록 열람, 업무 할당·난이도/제한 시간/기간 편집, 타인 이슈 해결, 팀원 효율 조회 |
| **관리자(ADMIN)** | 시드 또는 다른 관리자가 profiles.is_admin 부여 | 팀장 권한의 상위집합이며 **열람 범위가 전사**다. 추가로 계정 발급·비활성화·인수인계·팀 생성/삭제·역할 변경·프로필 관리·카테고리 관리·회사 정책 변경·타임시트 확정 |

- 역할 enum(user_role)에 ADMIN 값을 두지 않는다 — 관리자 판정은 profiles.is_admin 단일 정본이다.
- 관리자는 팀에 소속되지 않아도 전역 권한을 갖는다. 계정 탈취 시 전사 데이터가 노출되는 잔여 위험은 보안 문서가 다룬다.
- 역할·멤버십 판정 헬퍼(private · security definer): **led_team_ids()** · **my_team_ids()** · **is_admin()** · **is_my_member(대상)** · **shares_team(대상)**. is_my_member는 관리자면 전역 참을 반환해 관리자 ⊃ 팀장 계층을 한 곳에서 구현한다. 실행 권한은 인증 롤에만 부여한다.

---

## 화면 접근 권한 (22화면)

| 화면 코드 | 화면명 | 라우트 | 비인증 | 팀원 | 팀장 | 관리자 |
|-----------|--------|--------|:------:|:----:|:----:|:------:|
| AUTH-LOGIN | 로그인 | /login | 허용 | 리다이렉트→대시보드 | 〃 | 〃 |
| AUTH-INVITE | 초대 수락·비밀번호 설정 | /invite | 허용(유효 초대) | 리다이렉트→대시보드 | 〃 | 〃 |
| AUTH-FORGOT | 비밀번호 재설정 요청 | /forgot-password | 허용 | 허용 | 허용 | 허용 |
| AUTH-RESET | 비밀번호 재설정 | /reset-password | 허용(유효 링크) | 허용 | 허용 | 허용 |
| ONB-SETUP | 최초 로그인 초기 확인 | /onboarding | 차단→/login | 허용(미완료 시) | 〃 | 〃 |
| DASH-HOME | 대시보드 | /dashboard | 차단→/login | 허용 | 허용 | 허용 |
| LOG-DAY | 일간 타임테이블 | /timetable | 차단→/login | 허용 | 허용 | 허용 |
| WEEK-HEATMAP | 주간 타임테이블 | /timetable/week | 차단→/login | 허용 | 허용 | 허용 |
| QUICK-MODAL | 빠른 기록(전역 오버레이) | (오버레이) | 차단 | 허용 | 허용 | 허용 |
| BOARD-KANBAN | 칸반보드 | /board | 차단→/login | 허용(읽기·상태 전이 — 생성·삭제 제외) | 허용 | 허용 |
| BOARD-TODO | 할 일 | /board/todo | 차단→/login | 허용(읽기·상태 전이) | 허용 | 허용 |
| BOARD-GANTT | 간트 차트 | /board/gantt | 차단→/login | 허용(읽기) | 허용(기간 편집) | 허용 |
| BOARD-WBS | WBS 트리 | /board/wbs | 차단→/login | 허용(읽기) | 허용(인라인 편집·하위 추가) | 허용 |
| TASK-DETAIL | 태스크 상세 | (보드 계열 화면 내 제자리 패널) | 차단→/login | 허용(본인·가시 — 댓글·첨부 다운로드·이슈 보고·해결 처리 내용 작성 포함, 삭제 제외) | 허용(리딩 팀) | 허용(전사) |
| AI-SUMMARY | AI 업무 요약 | /summary | 차단→/login | 허용(본인) | 허용(본인) | 허용(본인) |
| EFF-STATS | 효율 지표 | /efficiency | 차단→/login | 허용(본인) | 허용(+팀원) | 허용(전사) |
| TEAM-MAIN | 팀 관리 | /team | 차단→/login | 차단→403 | 허용(조회·할당) | 허용(전사) |
| TEAM-MEMBER | 팀원 상세 | (TEAM-MAIN 내 제자리 패널) | 차단→/login | 차단→403 | 허용(리딩 팀) | 허용(전사) |
| TEAM-TIMESHEET | 타임시트(달력) | /timesheet | 차단→/login | 차단→403 | 차단→403 | 허용(생성·전체) |
| ADMIN-USERS | 직원 관리 | /admin/users | 차단→/login | 차단→403 | 차단→403 | 허용 |
| ADMIN-TEAMS | 팀 관리(전사) | /admin/teams | 차단→/login | 차단→403 | 차단→403 | 허용 |
| SET-MAIN | 설정 | /settings | 차단→/login | 허용 | 허용 | 허용(+회사 정책) |

- 비인증 허용은 **AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET 4본**이다. 나머지 18화면은 인증 전용이며 미인증 루트(/) 접근은 /login으로 보낸다.
- 자기 회원가입 경로(/signup)를 두지 않는다 — 계정은 관리자 발급으로만 생긴다.
- AI 요약은 역할과 무관하게 **본인 기록 한정**이다. 팀원 기록의 요약 생성 경로가 없다.
- TEAM-TIMESHEET·ADMIN-USERS·ADMIN-TEAMS는 관리자 단독 라우트다. 본인 타임시트 확정본 열람은 별도 화면이 아니라 SET-MAIN의 내 타임시트 섹션이 담당한다.
- 화면 노출 제어는 사용성 장치이고 판정은 서버·DB다 — 네비에서 감춘 화면도 직접 진입 시 정책·가드가 다시 거부한다.
- 화면 코드가 없는 화면 내 요소 **10종**: 기록 작성·수정 모달, 휴가 등록 다이얼로그, 근무시간 설정 다이얼로그, 태스크 생성 모달, 이슈 스레드, **태스크 댓글 섹션**, **첨부파일 섹션**, 태스크 이력 섹션, 좌측 2depth 네비게이션 바, 모바일 드로어. 메일 리포트는 SET-MAIN 내 섹션이다.
- 태스크 생성 모달의 진입점 4개(칸반 컬럼 하단 빠른 추가 · 칸반 헤더 생성 버튼 · WBS 최상위·하위 추가 · 타임테이블 슬롯의 새 업무 만들기)와 삭제 액션은 **팀장·관리자 세션에만 렌더링**한다. 태스크 댓글 섹션은 열람 권한이 있는 전 역할에 보이고, 첨부파일 섹션은 전 역할이 목록·다운로드를 쓰되 업로드 컨트롤만 팀장·관리자에게 노출한다.

---

## 데이터 접근 권한 (22테이블 + auth.users)

표기: **본인** = user_id = auth.uid() · **리딩 팀** = 소유자가 요청자의 리딩 팀 구성원(관리자는 전사 — is_my_member) · **같은 팀** = 팀 공유(shares_team) · **정책 없음** = 해당 명령의 RLS 정책을 만들지 않아 사용자 세션은 전부 거부되고 서버 전용 경로(크론·트리거·service role)만 수행.

RLS는 **정책이 없는 명령을 기본 거부**한다. 아래 표의 "—"는 "허용 대상이 없음"이 아니라 **정책을 생성하지 않음**을 뜻한다.

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 비고 |
|--------|--------|--------|--------|--------|------|
| profiles | 본인 OR 같은 팀 OR 관리자 | 정책 없음(발급 시 서버 원자 시드) | 본인 OR 관리자(is_admin 컬럼은 관리자만) | — | 같은 팀 조회는 담당자 표시·아바타용이다. is_admin이 관리자 판정 정본이라 본인이 자기 값을 올리지 못하도록 컬럼 가드가 막는다 |
| notification_settings | 본인 OR 리딩 팀 | 본인 | 본인 | — | 1:1 확장. 읽기 확장 근거는 효율 분모 정합이다 — 제외 시간대·주말 설정이 이 테이블에 있어 팀장이 못 읽으면 같은 사람의 기록률이 화면마다 갈린다. 쓰기는 본인 전용 |
| mail_settings | 본인 | 본인 | 본인 | — | 1:1 확장. 팀 읽기 확장 대상이 아니다 |
| categories | 인증 사용자 전원 | 관리자 | 관리자 | — | 전사 공용 단일 세트. 보관은 삭제가 아니라 보관 시각 UPDATE다 |
| work_logs | **본인만** | 본인 | 본인 | 본인 | **팀 읽기 확장 없음**. 팀 열람은 집계 함수만 통한다 |
| work_log_entries | **본인만** | 본인 | 본인 | 본인 | 슬롯 소유자와 동일 판정(소유자 비정규화 컬럼). 항목 상한·건너뜀 슬롯 가드는 트리거 |
| tasks | 본인 OR 리딩 팀 | **팀장·관리자(관할)** | 본인 OR 팀장 | **팀장·관리자(관할)** | **생성·삭제가 팀원에게 열리지 않는다.** 팀원은 할당받은 태스크의 자유 컬럼·상태만 바꾸며 **팀 태스크의 기간(시작일·마감일)은 팀장·관리자 전용**이다(컬럼 가드 6컬럼). 생성·삭제 모두 is_my_member 단일 축이라 만든 사람이 지운다는 대칭이 성립한다. INSERT는 **타인을 담당자로 지정하면 팀 지정을 필수**로 해 개인 태스크(team_id NULL)가 본인 담당으로만 생기게 한다 — 위반은 team.assignment_requires_team(422)이다 |
| task_issues | 본인 OR 보고자 본인 OR 해당 태스크 담당자가 리딩 팀 | 보고자 본인(대상 태스크가 본인 담당이거나 리딩 팀일 것) | 보고자 OR 팀장·관리자(해결 처리 + **처리 내용 기록**) | **—** | 이력 보존을 위해 삭제 정책을 두지 않는다. UPDATE 허용 컬럼은 상태·해결 시각·승격 연결·**resolution**이며 본문·처리 내용 모두 기록 후 불변이다 |
| **task_comments** | 대상 태스크 가시성 상속 | 대상 태스크 가시성 상속 + 작성자 본인 | **—** | **—** | 이력 보존. 대댓글·멘션 없음. issue_id가 NULL이면 태스크 진행 코멘트, NOT NULL이면 그 이슈의 논의다 |
| **task_attachments** | 대상 태스크 가시성 상속 | **팀장·관리자(관할)** | **—** | 업로더 본인 OR 팀장·관리자(관할) | 실물은 task-files 버킷. 읽기와 쓰기의 축이 다르다 — 읽기는 태스크 가시성 상속, 쓰기는 is_my_member다. 교체는 삭제 후 재업로드다 |
| task_activities | 대상 태스크 가시성 상속 | **정책 없음**(definer 트리거) | **—** | **—** | append-only. 사용자 세션 쓰기 경로가 없어 이력 위조가 불가능하다 |
| ai_summaries | 본인 | 본인 | 본인 | — | (사용자, 기간) 유니크 캐시 키 |
| ai_usage_logs | 본인 | 본인 | — | — | append-only. 1일 상한 판정 원장 |
| mail_logs | 본인 | 정책 없음(service role) | 정책 없음(service role) | 정책 없음(service role) | 전 사용자 합산 상한 원장이라 세션 쓰기를 열지 않는다 |
| holidays | 인증 사용자 전원 | 정책 없음(크론) | 정책 없음(크론) | 정책 없음(크론) | 소유권 없는 전역 lookup. 앱에 수동 등록 경로가 없다 |
| leaves | 본인 OR 리딩 팀 | 본인 | 본인 | 본인 | 팀장·관리자는 조회만 한다. 등록·취소는 본인 전용이며 승인 절차가 없다 |
| teams | 같은 팀 OR 관리자 | 관리자 | 관리자 | 관리자 | 삭제 시 해당 팀 태스크는 팀 연결이 끊겨 개인 태스크로 남는다 |
| team_members | 같은 팀 OR 관리자 | 관리자 | 관리자(역할 변경) | 관리자(제명) | (팀, 사용자) 복합 키. 제명 시 해당 사용자 태스크의 팀 연결을 끊는 AFTER DELETE 트리거를 둔다. 마지막 관리자 보호는 별도 가드 |
| team_access_logs | 본인이 열람 대상인 행 OR 관리자 | **정책 없음**(definer 집계 함수) | — | — | append-only 감사 원장. 열람자가 자기 열람 기록을 지우거나 위조할 경로가 없다 |
| timesheets | 관리자 OR 대상 본인 | 관리자 | 관리자(대체 시각만) | **—** | 확정 스냅샷 불변. 재확정은 대체 시각 표시 + 새 행이며 유효 확정본에만 부분 유니크가 걸린다 |
| daily_work_schedules | 본인 OR 리딩 팀 | 본인 | 본인 | 본인 | (사용자, 일자) 복합 키. 팀장은 열람만 하고 대신 설정하지 않는다 |
| app_settings | 인증 사용자 전원 | 정책 없음(시드) | 관리자 | — | 단일 행. 출근 창·기준 근무·휴게·항목 상한·등급 컷오프 |

- auth.users는 Supabase Auth가 관리한다. 계정 비활성화는 앱 테이블이 아니라 service role Route Handler가 Auth 상태로 처리한다.
- Storage **avatars** 버킷: 읽기는 인증 사용자 전원, 쓰기·삭제는 경로 첫 세그먼트가 본인 식별자와 일치하는 본인 또는 관리자다.
- Storage **task-files** 버킷: 비공개다. 읽기는 경로 첫 세그먼트 태스크가 보이는 사용자이며 다운로드는 수명 60초 서명 URL로 발급한다. 쓰기는 그 태스크 담당자에 대해 is_my_member가 참인 팀장·관리자, 삭제는 업로더 본인 또는 그 쓰기 권한자다.
- 생성자 위조 방지 공통 규칙: created_by 계열 컬럼은 정책의 WITH CHECK에서 요청자 식별자와 일치를 강제한다.

---

## 컬럼 수준 권한 (BEFORE UPDATE 가드)

RLS는 행 단위만 표현하므로 컬럼 권한은 BEFORE UPDATE 트리거로 강제한다. 판정식·트리거명 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

| 테이블 | 가드 컬럼 | 규칙 | 위반 코드 |
|--------|-----------|------|-----------|
| profiles | is_admin | 본인 UPDATE에서 변경 거부. 관리자만 변경하며 마지막 관리자의 강등은 별도 가드가 거부한다 | team.not_admin(403) · team.last_admin_protected(409) |
| tasks | difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**(6컬럼) | 팀 태스크(팀 연결 있음)에서 변경 주체가 그 팀 팀장·관리자가 아니면 거부. 판정 기준은 변경 **전** 팀이라 팀을 옮기며 권한을 만들어내는 우회가 불가능하다. 개인 태스크는 소유자 자유 편집이며, INSERT가 타인 배정 개인 태스크를 막으므로 개인 태스크의 소유자는 곧 생성자다 | team.field_locked(403) |
| tasks | parent_id | 자기참조·순환·3단계 초과 차단 | board.invalid_hierarchy(422) |
| task_issues | content | 해결 처리 UPDATE에서 본문 변경 거부. 처리자는 트리거가 요청자로 강제한다 | task.issue_content_immutable(403) |
| task_issues | resolution | NULL → 값 1회 기록만 허용. 값이 있는 행의 다른 값으로의 변경과 값 → NULL 되돌림을 거부한다 | task.issue_resolution_immutable(403) |
| timesheets | 대체 시각 외 전 컬럼 | 관리자 UPDATE도 대체 표시만 허용 — 확정 스냅샷은 불변이다 | team.timesheet_immutable(403) |
| work_log_entries | (INSERT 시) 건너뜀 슬롯 | 건너뜀 슬롯의 항목 추가 거부. 항목 수는 세지 않는다(v5 상한 폐지) | log.entry_on_skipped_slot(409) |

**tasks의 잠금 컬럼이 6개인 근거**: 가드의 목적은 담당자가 자기 효율 점수의 입력값을 스스로 조작하지 못하게 두는 것이다. **due_date는 계획 이행률(가중 22)의 "마감 도래" 판정과 납기 준수율(가중 18)의 기준일 두 곳의 입력**이라, 담당자가 마감을 미루면 그 태스크가 계획 이행률 분모의 마감 도래 미완료에서 빠지고 납기 준수율이 항상 참이 되어 **가중 40/100을 자기 채점**하게 된다. 난이도를 잠근 근거(난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡힌다)와 같은 논리다. **start_date는 산식의 직접 입력이 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다** — 한쪽만 잠그면 리사이즈 핸들이 한 방향으로만 동작하는 UI가 되고 화면 명세를 다시 갈라야 한다.

- 기간 조정이 필요한 팀원은 직접 바꾸지 않고 이슈로 보고한다(F-TASK-04).
- 간트 기간 조정 RPC(set_task_dates)는 invoker이므로 이 가드를 그대로 통과해야 한다 — RPC에 별도 권한 분기를 두지 않는다. 판정처를 둘로 만들면 두 곳이 갈린다.
- parent_id는 별도 트리거(tasks_hierarchy_guard)가 담당하므로 6컬럼에 넣지 않는다.

---

## 공유 · 전역 자원 정책 요약

| 자원 | 열람 | 쓰기 | 근거 |
|------|------|------|------|
| categories | 인증 사용자 전원 | 관리자 | 전사 공용 단일 세트여야 팀 드릴다운·팀 간 분포 비교가 성립한다 |
| holidays | 인증 사용자 전원 | 정책 없음(크론 service role) | 소유권 없는 전역 lookup. 효율 분모·휴가 표시가 이 데이터에 의존한다 |
| app_settings | 인증 사용자 전원 | 관리자 | 회사 정책 단일 행 — 출근 창·기준 근무·휴게·항목 상한·등급 컷오프 |
| profiles | 본인 · 같은 팀 · 관리자 | 본인 · 관리자(is_admin은 관리자만) | 담당자 표시·팀 화면에 표시명과 이메일이 필요하다 |
| avatars(Storage) | 인증 사용자 전원 | 경로 소유자 본인 또는 관리자 | 프로필 사진은 팀 화면·담당자 표시에 쓰인다 |
| **task-files(Storage)** | 대상 태스크 가시성 상속(서명 URL 60초) | 관할 팀장·관리자 | 첨부는 팀장·관리자가 배포하고 담당자가 받는다 |
| 팀 집계(함수) | 팀장(리딩 팀) · 관리자(전사) | — | 반환 타입에 메모를 담지 않는 definer 함수만 노출하고 호출 시 감사 로그를 남긴다 |

---

## 서버 전용 경로

크론은 라우트별로 분리 등록하고 인증은 Authorization 헤더의 Bearer CRON_SECRET 검증으로 통일한다 — 불일치는 cron.unauthorized(401)다. 상세는 [13_scheduled_jobs.md](./13_scheduled_jobs.md)를 본다.

| 경로 | 런타임 | 인증 수단 | 설명 |
|------|--------|-----------|------|
| GET /api/cron/sync-holidays | Node.js | Bearer CRON_SECRET | 공휴일 동기화(P1) |
| GET /api/cron/daily-report | Node.js | Bearer CRON_SECRET | 일일 리포트 메일 정기 발송(P2) |
| GET /api/cron/log-reminder | Node.js | Bearer CRON_SECRET | 미기록 리마인더(P2) |
| POST /api/summary | Node.js | 세션(본인) | AI 요약 생성. 1일 상한을 서버에서 원자 선점 |
| POST /api/mail/send | Node.js | 세션(본인) | 요청형 메일 발송. 상한 집계·이력 기록만 service role |
| POST /api/admin/invite | Node.js | 세션 + 관리자 가드 | 계정 발급·초대 발송(service role) |
| POST /api/admin/invite/resend | Node.js | 세션 + 관리자 가드 | 초대 재발송 |
| POST /api/admin/invite/cancel | Node.js | 세션 + 관리자 가드 | 초대 취소(수락 전 계정 삭제) |
| POST /api/admin/deactivate | Node.js | 세션 + 관리자 가드 | 계정 비활성화 |
| POST /api/admin/reactivate | Node.js | 세션 + 관리자 가드 | 계정 재활성화 |
| GET /api/admin/handover/preview | Node.js | 세션 + 관리자 가드 | 인수인계 대상 건수 미리보기(상태 불변) |
| POST /api/admin/handover | Node.js | 세션 + 관리자 가드 | 퇴사자 업무 일괄 인수인계(단일 트랜잭션 실행) |

관리 경로 공통 규칙: service role 키는 서버 전용이며 클라이언트 번들에 포함하지 않는다. 모든 관리 경로가 세션 사용자의 관리자 여부를 서버에서 재확인하고 불일치 시 team.not_admin(403)을 반환한다 — 화면 가드는 사용성이고 판정은 서버다.

---

## RLS 핵심 원칙

| 원칙 | 내용 |
|------|------|
| 기본 거부 | 전 테이블 RLS 활성 + 명시 정책만 허용. 정책이 없는 명령은 거부다 |
| 소유자 기본 | 기본은 소유자 본인이며 팀·전사 확장은 명시 정책으로만 연다 |
| 기록 비확장 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀 열람은 메모를 반환하지 않는 definer 집계 함수 전용이며 호출은 감사 로그를 남긴다 |
| 역할 헬퍼 | 역할·멤버십 판정은 private security definer 헬퍼로만 수행해 정책 재귀를 피한다. 실행 권한은 인증 롤에만 부여한다 |
| 컬럼 가드 | RLS로 표현할 수 없는 컬럼 권한은 BEFORE UPDATE 트리거로 강제한다 |
| 불변식 가드 | 관리자 최소 1명은 정책이 아니라 트리거가 지킨다 — 마지막 관리자의 강등·제명을 거부한다 |
| 이력 불변 | task_activities·team_access_logs·ai_usage_logs·mail_logs는 append-only이며 사용자 세션 쓰기·삭제 경로를 두지 않는다. task_comments는 INSERT만 열고 UPDATE·DELETE 정책을 두지 않아 댓글 사후 위조·삭제 경로가 없다 |
| 효율 함수 3계층 | 산식의 유일한 정의처는 private.calc_efficiency_core(definer)이며 세션 실행 권한을 회수한다. 공개 표면은 본인 전용 definer 래퍼 calc_efficiency(p_from, p_to)와 팀 집계 definer 2종뿐이고, 래퍼에 대상 지정 인자가 없어 타인 조회가 시그니처 수준에서 불가능하다 |
| service role | 크론·계정 관리 경로 전용이다. 클라이언트 번들에 키를 노출하지 않는다 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [14_team.md](./14_team.md) | 팀·역할·할당·집계 열람·타임시트 권한(F-TEAM 전체) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 인증 경계·관리자 전역 판정·관리 경로 가드(F-AUTH-03·04·12) |
| [09_settings.md](./09_settings.md) | 카테고리·회사 정책의 관리자 전용 쓰기(F-SET-06·09) |
| [08_efficiency.md](./08_efficiency.md) | 효율 함수의 invoker 원칙과 타인 조회 검증(F-EFF-02·11) |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 서버 전용 크론 경로 상세 |
| [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) | 정책 SQL 정본 — 본 문서와 어긋나면 이쪽이 우선한다 |
| [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md) | 팀 RBAC 위협 모델·잔여 위험 |
