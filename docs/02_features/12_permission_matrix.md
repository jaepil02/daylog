# 권한 매트릭스

> **대상**: DayLog 전 도메인 화면·데이터 접근 권한 매트릭스
> **작성일**: 2026-07-29
> **원천**: Supabase 라이브 실측(pg_policies·pg_proc·pg_trigger, 2026-08-01) · db_migration/0002~0680 · daylog/src/proxy.ts
> **개정일**: 2026-08-01 — 테이블 23·RLS 정책 66(+storage 3)로 갱신 · task_links(0680) 등재 · tasks 컬럼 가드를 6종에서 **9종**으로 정정(0650) · Storage 버킷을 task-files 1개로 정정(avatars·task-attachments 삭제) · 삭제된 컬럼·RPC 반영 · 화면 내 요소 23종으로 정정

> **이 문서의 지위**: 본 매트릭스는 RLS 정책 정본([../05_database/08_rls_policies.md](../05_database/08_rls_policies.md))에서 파생한 **요약 뷰**다. 두 문서가 어긋나면 05_database가 우선하며 본 문서를 근거로 정책을 구현하지 않는다.

역할 계층은 **관리자 ⊃ 팀장 ⊃ 팀원**이며 판정은 하이브리드다 — 관리자 여부는 profiles.is_admin 전역 판정, 팀장·팀원은 team_members.role 팀별 부여다. 기본 접근은 소유자 본인(user_id = auth.uid())이고 확장은 명시 정책으로만 연다. 확장 축은 셋이다. ① 팀장(리딩 팀)·관리자(전사)는 **tasks · leaves · notification_settings · daily_work_schedules 4종**을 읽기 확장한다. ② **work_logs·work_log_entries는 읽기 확장하지 않는다** — 팀 열람은 메모를 반환하지 않는 security definer 집계 함수(team_overview·member_summary·member_task_entries)만 통하며 호출은 team_access_logs에 감사 행을 남긴다. ③ 쓰기 예외는 tasks(생성은 리더·admin, **9컬럼 가드**) · task_links(리더·admin) · task_issues·task_comments(수정·삭제 정책 없음) · task_attachments · teams/team_members/categories/app_settings(admin) · profiles(본인 또는 admin)로 한정한다. 모든 판정은 애플리케이션 코드가 아니라 DB 계층(RLS 66정책 + private 헬퍼 5종 + BEFORE 트리거 가드 9종)에서 강제한다. 계정 발급·비활성화·인수인계만 service role Route Handler 예외이며 서버가 관리자 가드를 재확인한다.

---

## 역할 정의

| 역할 | 부여 | 권한 요약 |
|------|------|-----------|
| **팀원(MEMBER)** | 계정 발급 시 관리자가 지정 | 본인 데이터만 읽고 쓴다. 할당받은 태스크의 **상태(status)만** 바꾸고(기록 연결로 자동 착수 포함) 이슈를 보고·해결하며 댓글로 진행 상황을 공유·논의하고 첨부파일을 내려받는다. 제목·설명·우선순위·난이도·기간·담당자·계층·의존 링크는 직접 조정하지 않고 이슈로 요청한다. 태스크를 생성·삭제하지 않는다 |
| **팀장(LEADER)** | 계정 발급 시 지정 또는 관리자가 역할 변경 | 팀원 권한 + 리딩 팀 구성원의 태스크·휴가·알림 설정·일별 근무시간 읽기, 집계 함수 경유 기록 열람, 업무 생성·할당·잠금 컬럼 편집, 담당자 재지정, 의존 링크 생성·삭제, 타인 이슈 해결·첨부 업로드, 팀원 효율 조회 |
| **관리자(ADMIN)** | 시드 또는 다른 관리자가 profiles.is_admin 부여 | 팀장 권한의 상위집합이며 **열람 범위가 전사**다. 추가로 계정 발급·비활성화·인수인계·팀 생성·역할 변경·제명·프로필 관리·카테고리 관리·회사 정책 변경·타임시트 온디맨드 조회·태스크 팀 이동 |

- 역할 enum(user_role)에 ADMIN 값을 두지 않는다 — 관리자 판정은 profiles.is_admin 단일 정본이며 값은 LEADER·MEMBER 2종뿐이다.
- 관리자는 팀에 소속되지 않아도 전역 권한을 갖는다. 화면 판정도 같은 축이라 **팀 0개 관리자도 간트 편집 권한이 열린다**. 다만 팀 목록에서 파생되는 표면(담당자 필터 칩·태스크 생성)은 함께 열리지 않는다 — 축이 다르기 때문이다.
- 역할·멤버십 판정 헬퍼(private·security definer, 실행 권한은 authenticated에만 부여): **is_admin()** · **my_team_ids()** · **led_team_ids()** · **shares_team(대상)** · **is_my_member(대상)**. is_my_member는 관리자면 전역 참을 반환해 관리자 ⊃ 팀장 계층을 한 곳에서 구현한다.

---

## 화면 접근 권한 (20본)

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

- 비인증 허용은 **AUTH-LOGIN·AUTH-INVITE·AUTH-FORGOT·AUTH-RESET 4본**뿐이다. 자기 회원가입 경로(/signup)는 없다.
- proxy.ts의 역할 게이트는 /timesheet* · /admin* = ADMIN, /team* = LEADER(admin 포함)뿐이다 — **NOTIF-LIST·SET-MAIN에는 역할 게이트가 없다**(전원 접근, RLS로 격리). 차단은 403 화면이 아니라 /dashboard 리다이렉트다.
- proxy는 /api/**를 타지 않는다 — Route Handler 15본의 인증은 각 라우트가 스스로 진다.
- 화면 노출 제어는 사용성 장치이고 판정은 서버·DB다 — 네비에서 감춘 화면도 직접 진입 시 정책·가드가 다시 거부한다.
- 화면 코드가 없는 화면 내 다이얼로그·오버레이는 **23종**이다 — 공통 다이얼로그 기반 21종(태스크 생성·태스크 상세·태스크 삭제 확인·슬롯 편집·근무시간·휴가·빠른기록·타임시트 일자 상세·알림 상세·카테고리 보관 확인·요약 재생성 확인·팀 생성·팀원 배정·제명·팀원 프로필·팀 지표·직원 초대·비활성화·재활성화·초대 재발송/취소·인수인계)과 자체 포털 드로어 2종(팀원 드릴다운·모바일 내비). 삭제·승격·해결 확인 등은 팝업 내 팝업 금지 원칙에 따라 인라인 전환으로 처리한다.

---

## 데이터 접근 권한 (23테이블 + auth.users)

표기: **본인**=user_id(또는 그에 준하는 소유 축)=auth.uid() · **리딩 팀**=is_my_member(대상)(관리자는 전역 참) · **같은 팀**=shares_team(대상) · **—**=해당 명령의 RLS 정책이 없어 사용자 세션은 전부 거부되고 서버 전용 경로(크론·definer 함수·service role)만 수행한다.

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 비고 |
|--------|--------|--------|--------|--------|------|
| profiles | 본인 OR 같은 팀 OR 관리자 | 본인(id=uid) | 본인 OR 관리자(is_admin 컬럼은 관리자만·컬럼 가드) | — | is_admin 컬럼 자기 상향은 profiles_admin_guard가, 마지막 관리자 강등은 profiles_last_admin_guard가 거부. avatar_url 컬럼은 0640에서 삭제 |
| notification_settings | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | — | 팀 확장 근거는 효율 분모 정합(제외 시간대·주말 설정이 여기 있어 팀장이 못 읽으면 같은 사람의 기록률이 화면마다 갈린다). snooze_minutes 컬럼은 0640에서 삭제 |
| mail_settings | 본인 | 본인 | 본인 | — | 팀 읽기 확장 대상이 아니다 |
| categories | 전원(인증 사용자) | 관리자(created_by=uid AND is_admin) | 관리자 | — | 전사 공용 단일 세트. 삭제 정책 없음(보관만). productivity_weight 컬럼은 0630에서 삭제 |
| daily_work_schedules | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | 본인 | 팀장은 열람만 하고 대신 설정하지 않는다. RPC 없이 직접 DML한다 |
| holidays | 전원 | — | — | — | 소유권 없는 전역 lookup. 쓰기는 크론(service role) 전용 |
| leaves | 본인 **OR 리딩 팀**(읽기 확장) | 본인 | 본인 | 본인 | 등록·취소는 본인 전용, 승인 절차 없음 |
| tasks | 본인 **OR 리딩 팀**(읽기 확장) | **관할 리더·관리자**(created_by=uid AND is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin)) | 본인 OR 리딩 팀(**9컬럼 제외**는 컬럼 가드) | **관할 리더·관리자**(is_my_member(user_id)) | 생성·삭제 축이 동일(is_my_member)이라 만든 사람이 지운다는 대칭이 성립 |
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

- 정책 총수는 **public 66**(SELECT 23 · INSERT 17 · UPDATE 16 · DELETE 10)이며 23테이블 전부 RLS ENABLE이다(FORCE는 0).
- auth.users는 Supabase Auth가 관리한다. 계정 비활성화·재활성화는 앱 테이블이 아니라 service role Route Handler가 Auth 상태(ban_duration)로 처리한다.
- Storage 버킷은 **task-files 하나뿐**이다(비공개·10MB). 정책 3개 — 읽기는 경로 첫 세그먼트 태스크가 보이는 사용자(다운로드는 60초 서명 URL), 쓰기는 그 태스크 담당자에 대해 is_my_member가 참인 사용자, 삭제는 오브젝트 소유자 또는 같은 조건. **UPDATE 정책 없음**(교체=삭제 후 재업로드). **avatars·task-attachments 버킷은 0640에서 삭제**됐고 프로필 사진 기능 자체가 없다.

---

## 컬럼 수준 권한 (BEFORE UPDATE 가드)

RLS는 행 단위만 표현하므로 컬럼 권한은 BEFORE 트리거로 강제한다. 판정식·트리거명 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

| 테이블 | 가드 컬럼 | 규칙 | 위반 코드 |
|--------|-----------|------|-----------|
| profiles | is_admin | 본인 UPDATE에서 변경 거부(profiles_admin_guard). 마지막 관리자의 강등은 별도 가드(profiles_last_admin_guard)가 거부 | team.not_admin(403). 후자가 던지는 team.last_admin_protected(409)는 **앱 경로가 도달하지 못한다** — is_admin을 UPDATE하는 표면이 없어(발급은 INSERT 시드, 비활성화는 SELECT 검사, 프로필 저장은 이 컬럼을 제외) 에러 코드 전수에 넣지 않는다 |
| tasks | user_id·team_id·difficulty·start_date·due_at·priority·title·description·parent_id(**9컬럼**) | 변경 주체가 **변경 전** 팀의 리더·관리자가 아니면 거부(tasks_column_guard). team_id 변경은 리더로도 부족하고 admin 전용. INSERT 시에는 담당자의 그 팀 소속을 검사한다 | team.field_locked(403) · team.not_member(403) |
| tasks | parent_id | 자기참조·순환·3단계 초과 차단(tasks_hierarchy_guard) | board.invalid_hierarchy(422) |
| task_links | source_id·target_id | 양쪽 태스크 존재·팀 동일·순환 없음(task_links_guard·definer) | common.not_found(404) · board.link_cross_team(422) · board.link_cycle(422) |
| task_issues | content·resolution·상태 재오픈·식별 컬럼 | 본문 불변 · 처리 내용 NULL→값 1회 · RESOLVED에서의 재오픈 거부 · resolved_by/at 강제 세팅(task_issues_guard) | task.issue_content_immutable(403) · task.issue_resolution_immutable(403) · team.field_locked(403) |
| notifications | read_at·snooze_until 외 **11컬럼** | 트랜잭션 로컬 GUC가 세팅된 push_notification 경로만 예외 통과(notifications_column_guard) | notification.field_locked(내부 가드 — 앱 표면 코드 없음) |
| work_log_entries | (INSERT 시) 건너뜀 슬롯 | 건너뜀 슬롯의 항목 추가 거부(work_log_entries_limit_guard) — **이름과 달리 항목 수는 세지 않는다**(상한 폐지) | log.entry_on_skipped_slot(409) |
| team_members | (DELETE 시) 미완료 태스크 | 그 팀에서 그 사용자의 미완료 태스크가 남아 있으면 제명 거부(team_members_delete_guard) | team.member_has_tasks(409) |

**tasks의 잠금 컬럼이 9개인 근거**: due_at은 납기 준수율(가중 45)의 준수 판정 기준이자 이행 난이도 비중(가중 25)의 마감 도래 판정 입력이라, 담당자가 마감을 미루면 가중 70/100을 자기 채점하게 된다. 난이도는 두 축 모두의 가중치라 같은 논리로 잠근다. start_date는 산식의 직접 입력이 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다. 0650에서 제목·설명·우선순위·상위가 추가돼 **팀원에게 남는 태스크 편집 권한은 status 하나**가 됐다. sort_key는 **의도적으로 잠그지 않는다** — 상태 변경과 같은 UPDATE에 실리므로 잠그면 팀원의 상태 변경 자체가 막힌다.

---

## 공유·전역 자원 정책 요약

| 자원 | 열람 | 쓰기 | 근거 |
|------|------|------|------|
| categories | 인증 사용자 전원 | 관리자 | 전사 공용 단일 세트여야 팀 드릴다운·팀 간 분포 비교가 성립한다 |
| holidays | 인증 사용자 전원 | 정책 없음(크론 service role) | 소유권 없는 전역 lookup |
| app_settings | 인증 사용자 전원 | 관리자 | 회사 정책 단일 행 — 출근 창·기준 근무·휴게·등급 컷오프 |
| profiles | 본인·같은 팀·관리자 | 본인·관리자(is_admin은 관리자만) | 담당자 표시·팀 화면 표시명 |
| task-files(Storage) | 대상 태스크 가시성 상속(서명 URL 60초) | 관할 팀장·관리자(업로드) | 첨부는 팀장·관리자가 배포하고 담당자가 받는다 |
| 팀 집계(함수) | 팀장(리딩 팀)·관리자(전사) | — | 반환 타입에 메모를 담지 않는 definer 함수만 노출하고 호출 시 감사 로그를 남긴다 |

---

## 서버 전용 경로

크론 3종과 관리 경로 9종은 Authorization 헤더의 Bearer CRON_SECRET 또는 세션+관리자 재확인으로 보호한다. 상세는 [13_scheduled_jobs.md](./13_scheduled_jobs.md)를 본다. Route Handler는 총 **15본**이며 전부 Node.js 런타임이다.

| 경로 | 인증 수단 | 설명 |
|------|-----------|------|
| GET /api/cron/sync-holidays·daily-report·log-reminder | Bearer CRON_SECRET | 크론 3종(§13). 미설정은 503, 불일치는 401로 구분한다 |
| POST /api/auth/login | 없음(공개 표면) | 로그인 — 실패를 401 단일 응답으로 수렴시킨다 |
| POST /api/summary | 세션(본인) | AI 요약 생성 — 1일 상한 서버 원자 선점 |
| POST /api/mail/send | 세션(본인) | 온디맨드 메일 발송 — 수신·개인 상한 판정 후에야 service role을 만든다 |
| POST /api/admin/invite·invite/resend·invite/cancel·deactivate·reactivate·handover | 세션 + requireAdmin() | 계정 발급·관리 |
| GET /api/admin/handover/preview·teams·users | 세션 + requireAdmin() | 조회 전용 |

requireAdmin()은 ①세션 확인 실패 시 auth.unauthenticated(401) ②같은 세션 클라이언트로 profiles.is_admin 조회 실패 시 team.not_admin(403) 순으로 판정한다. **service role 클라이언트는 가드 통과 후 필요 시점에만 생성**한다 — 순서를 뒤집으면 판정이 RLS 밖에서 이뤄져 가드가 근거를 잃는다. 인수인계와 팀 목록 조회는 service role을 쓰지 않는다(전자는 RPC가 세션 사용자를 요구하고, 후자는 admin 세션이면 RLS로 전체가 보인다).

---

## RLS 핵심 원칙

| 원칙 | 내용 |
|------|------|
| 기본 거부 | 전 테이블(23종) RLS ENABLE + 명시 정책만 허용. 정책이 없는 명령은 거부다 |
| 소유자 기본 | 기본은 소유자 본인이며 팀·전사 확장은 명시 정책으로만 연다 |
| 기록 비확장 | work_logs·work_log_entries는 팀 읽기 확장 대상이 아니다. 팀 열람은 메모를 반환하지 않는 definer 집계 함수 전용이며 호출은 감사 로그를 남긴다 |
| 역할 헬퍼 | 역할·멤버십 판정은 private security definer 헬퍼로만 수행해 정책 재귀를 피한다 |
| 컬럼 가드 | RLS로 표현할 수 없는 컬럼 권한은 BEFORE 트리거로 강제한다(가드 9종) |
| 불변식 가드 | 관리자 최소 1명은 트리거(profiles_last_admin_guard)가 지킨다 |
| 이력 불변 | task_activities·team_access_logs·ai_usage_logs·mail_logs·notifications는 append-only이며 사용자 세션 쓰기·삭제 경로가 제한적이다. task_comments는 INSERT만 열려 사후 위조·삭제 경로가 없다 |
| 효율 함수 3계층 | 산식의 유일한 정의처는 private.calc_efficiency_core(definer)이며 세션 실행 권한을 회수한다. 공개 표면은 본인 전용 definer 래퍼 calc_efficiency(대상 지정 인자 없음)와 팀 집계 definer 2종뿐이다 |
| definer 총수 | security definer 함수는 **29종**(public 21 + private 8)이며 search_path 미설정 함수는 0개다 |
| service role | 크론·계정 관리 경로 전용이다. 클라이언트 번들에 키를 노출하지 않는다 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [14_team.md](./14_team.md) | 팀·역할·할당·집계 열람·계정 관리 권한(F-TEAM 전체) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 인증 경계·관리자 전역 판정·관리 경로 가드(F-AUTH-09) |
| [06_board_tasks.md](./06_board_tasks.md) | 태스크 쓰기 예외·잠금 9컬럼·의존 링크 쓰기 축·이슈/댓글/첨부 접근 축(F-BOARD-13·17·28) |
| [09_settings.md](./09_settings.md) | 카테고리·회사 정책의 관리자 전용 쓰기(F-SET-05·07) |
| [08_efficiency.md](./08_efficiency.md) | 효율 함수의 3계층 원칙과 타인 조회 검증(F-EFF-02·07) |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 서버 전용 크론 경로 상세 |
| [15_notifications.md](./15_notifications.md) | notifications의 INSERT 정책 부재·컬럼 가드 11종 |

---

## 관련 문서

- 정책 SQL 정본: [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 정본: [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 팀 RBAC 위협 모델: [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- RLS 소유자 격리 아키텍처: [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md)
