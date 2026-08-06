# 02 RLS 소유자 격리 (RLS Owner Isolation)

> **대상**: DayLog — 32테이블 RLS 정책 95개(+storage 9) 요약 · 업무 기록 비확장 · 쓰기 봉인 테이블 · 감사 함수·감사 원장 · 교차 계정/교차 팀 차단 검증 · 알려진 한계
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — **버그리포트 축과 sys_admin 권한 축 반영(D-33 · D-34)**: bug_reports·bug_report_attachments 정책 7 · bug-files 버킷 정책 3 추가로 정책 88 → **95**(+storage 6 → **9**) · 테이블 30 → **32** · 가드 13 → **16종**. **tasks_select의 프로젝트 축이 투입자 전원 → PM/PL 한정으로 좁혀졌다**(0830 — 팀원이 같은 프로젝트 동료의 태스크를 보던 실측 결함을 조직 축과 대칭이 되게 고쳤다). **profiles_select는 4축이 됐다**(본인·같은 팀·admin·**sys_admin** · 0850). 상태 전이는 sys_admin 전용 definer RPC가 유일 경로이며 bug_reports에 sys_admin UPDATE 정책 자체가 없다(쓰기 봉인의 새 사례)
> **개정일**: 2026-08-02 — 산출물 축(D-31 Phase 2) 반영: 문서 도메인 4테이블 정책 10 · project-docs 버킷 정책 3 · 봉인 테이블 2종(document_versions · document_access_logs) · 반출 감사 원장(document_access_logs) 추가. 정책 74 → **84**(+storage 3 → **6**) · 가드 11 → **13종**
> **개정일**: 2026-08-01 — 2026-08-01 라이브 실측(db_facts)으로 정책 수·task_links·팀원 상태 전용 가드 반영
> **원천**: db_migration/0200_rls_helpers.sql · 0210_rls_policies.sql · 0420_team_aggregates.sql · 0600_notifications.sql · 0650_member_status_only_guard.sql · 0680_task_links.sql · .omc/handoffs/asbuilt/{db_facts,db_verify_20260801}.md(라이브 pg_policies·pg_class.relrowsecurity 전수 실측 2026-08-01)

전 **25테이블**에 RLS가 활성돼 있고(FORCE는 0) 정책은 **74개**다 — SELECT 25 · INSERT 19 · UPDATE 18 · DELETE 12(+storage.objects **3**정책, 전부 task-files). 기본은 소유자 본인(auth.uid())이며 확장은 명시 정책으로만 연다. **정책이 없는 명령은 기본 거부**이므로 이 설계에서 "만들지 않은 정책"은 누락이 아니라 **방어의 형태**다.

본 문서는 보안 관점의 요약과 검증 절차다 — 정책 표현식의 전수 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)이며 둘이 어긋나면 그쪽이 우선한다.

---

## 핵심 원칙

**1. 확장하지 않은 것이 통제다.** 업무 기록 2테이블은 어떤 확장 정책도 갖지 않는다. RLS는 행 단위라 컬럼 마스킹을 표현할 수 없으므로, 확장 정책을 두는 순간 memo가 따라 열린다. 그래서 열지 않는다.

**2. 확장은 헬퍼 한 곳을 통한다.** 읽기 확장 4종은 전부 같은 헬퍼(is_my_member)를 쓴다. admin ⊃ leader 포함관계가 헬퍼 안에 있으므로 정책마다 관리자 분기를 덧대지 않는다 — 하나를 빠뜨리면 열람 범위가 테이블별로 갈린다.

**3. 원장은 세션이 쓰지 못한다.** 감사·이력·상한 원장은 SELECT만 두고 쓰기 정책을 만들지 않는다. 세션이 쓸 수 있으면 원장을 부풀리거나 지워 통제 자체가 무의미해진다.

**4. 정책이 표현하지 못하는 것은 트리거가 강제한다.** 컬럼 권한·상태 전이·계층 상한·프로젝트 경계·정본 포인터는 BEFORE 트리거 가드 **13종**이 진다(2026-08-02 projects_column_guard · tasks_project_link_guard · **documents_column_guard · tasks_milestone_guard** 신설).

---

## 격리 모델 요약

| 부류 | 테이블 | 규칙 |
|------|--------|------|
| 소유자 전용 | work_logs · work_log_entries · ai_summaries · ai_usage_logs · mail_settings · notifications | 본인 행만. 확장 없음 |
| 소유자 + 읽기 확장 | tasks · leaves · notification_settings · daily_work_schedules | user_id = uid OR is_my_member(user_id)(tasks는 프로젝트 축 OR 추가). tasks 쓰기(UPDATE)는 소유자·관할 팀원 전원이 가능하나 **11컬럼**(difficulty·user_id·team_id·start_date·due_at·priority·title·description·parent_id·project_id·milestone_id)은 BEFORE 트리거(tasks_column_guard, 0650·0720·0770)가 관할 리더·admin·관련 PM/PL로 추가로 좁힌다 — **MEMBER에게 남는 실질 편집은 status(+sort_key) 하나뿐**이다 |
| 태스크 상속 | task_activities · task_attachments · task_comments · task_issues | 상위 tasks의 가시성을 상속하고 쓰기 주체를 각자 좁힌다 |
| **선후행 링크**(신설, 0680) | **task_links** — 정책 4개(S·I·U·D) | SELECT는 양쪽 태스크가 모두 보일 때만. 쓰기는 양쪽 태스크의 관할 **리더·admin만**(tasks의 기간 컬럼과 같은 축). 팀 경계 이탈·순환은 RLS가 아니라 트리거 task_links_guard(definer)가 막는다 |
| 전역 자원 | categories · holidays · app_settings | 읽기 전원 · 쓰기 admin(holidays는 쓰기 정책 없음) |
| 조직 | teams · team_members | 읽기는 내 팀 또는 admin · 쓰기는 전부 admin |
| **실행 축**(신설, 0700~0731) | **projects · project_members** | 소유자 컬럼이 없다 — 읽기는 내 활성 투입 OR admin OR 내 리딩 팀원이 참여한 프로젝트 3축, 쓰기는 admin·해당 PM(can_write_project). 상세는 [../05_database/15_projects.md](../05_database/15_projects.md) |
| **산출물 축**(신설, 0740~0770) | **documents · project_milestones** | 열람은 프로젝트 가시성 축 그대로. 문서 등록·버전 업로드는 VIEWER 제외 참여자(can_author_project) · 속성 수정·폐기는 PM·admin · 마일스톤 관리는 PM·PL·admin. **document_versions·document_access_logs는 SELECT만 있고 쓰기는 definer RPC 전용**([../05_database/16_documents.md](../05_database/16_documents.md)) |
| 프로필 | profiles | 읽기는 본인·같은 팀·admin · 쓰기는 본인 또는 admin(컬럼 가드 별도) |
| 원장 | mail_logs · team_access_logs · task_activities · **document_access_logs** | SELECT만. 감사 원장은 **대상 본인과 admin**(반출 감사는 admin과 그 프로젝트 PM)만 읽는다 |

---

## 업무 기록 비확장의 구조

work_logs · work_log_entries는 각각 소유자 4정책(S·I·U·D)만 갖는다.

| 강제 지점 | 내용 |
|-----------|------|
| 정책 부재 | 팀장·admin 확장 정책이 존재하지 않는다. **헬퍼의 admin 전역 분기조차 이 두 테이블에 없다** |
| 반환 타입 | 팀 열람은 memo를 반환하지 않는 definer 집계 3종으로만 연다. 반환 타입 변경은 시그니처 변경이라 조용히 일어나지 않는다 |
| 코어 EXECUTE 회수 | 효율 산출 코어는 세션 실행 권한이 없어 대상자를 지정한 직접 호출이 불가능하다 |
| 공개 래퍼 시그니처 | 본인 전용 래퍼에 **대상 지정 인자가 없다** — 타인을 지정할 방법 자체가 없다 |
| 조회 경로 분리 | 타인 태스크의 연결 기록은 본인 경로가 아니라 definer 함수를 쓰며 반환에 memo가 없다 |
| AI 요약 | 요약 입력이 memo 원문이므로 ai_summaries에도 팀 확장을 두지 않는다 |

---

## 쓰기 봉인·정책 부재 목록

| 테이블 | 없는 정책 | 이유 |
|--------|-----------|------|
| notifications | **INSERT** | 알림 위조 차단. 기록 경로는 definer 진입점과 service role 둘뿐이다 |
| team_access_logs | INSERT · UPDATE · DELETE | 감사를 세션이 심거나 지울 수 없어야 한다 |
| mail_logs | INSERT · UPDATE · DELETE | 합산 상한 원장을 세션이 부풀릴 수 없어야 한다 |
| task_activities | INSERT · UPDATE · DELETE | 이력의 유일한 기록 경로는 definer 트리거다 |
| holidays | INSERT · UPDATE · DELETE | 크론의 service role만 기록한다 |
| ai_usage_logs | UPDATE · DELETE | 상한 원장의 사후 조작을 막는다(토큰 사후 보정도 그래서 없다) |
| task_comments | UPDATE · DELETE | 협업 기록이 사후에 바뀌면 경위가 재구성되지 않는다 |
| task_issues | DELETE | 보고 사실 자체를 지울 수 없다 |
| categories · app_settings | DELETE | 참조 무결성 보호 — 정리는 보관으로 한다 |
| ai_summaries | DELETE | 캐시 정본을 임의로 지우지 않는다(재생성으로 대체) |
| **document_versions** | INSERT · UPDATE · DELETE | 버전은 append-only. 채번·상태 전이의 유일한 경로는 definer RPC 4종(0760) — 세션이 직접 쓰면 버전 번호·정본 포인터·구본 OBSOLETE의 원자성이 깨진다 |
| **document_access_logs** | INSERT · UPDATE · DELETE | 반출 감사를 세션이 심거나 지울 수 없어야 한다. 기록은 log_document_access(definer)만 |
| storage task-files | UPDATE | 교체는 삭제 후 재업로드 |
| storage project-docs | UPDATE (+삭제는 admin 전용) | 버전 append-only — 교체 개념 자체가 없고, 잘못 올린 파일은 새 버전으로 덮는다 |

---

## 감사 3함수

팀 집계 definer 3종이 **열람과 같은 트랜잭션에서** team_access_logs에 행을 남긴다.

| 함수 | 감사 행 수 | 범위 |
|------|-----------|------|
| team_overview | 팀 구성원 수만큼 | 팀 개요 |
| member_summary | 1행 | 팀원 상세 |
| member_task_entries | 1행 | 태스크 투입 내역 |

- 열람자와 대상이 같으면 기록하지 않는다.
- 감사 원장의 SELECT는 **열람 대상 본인과 admin**에게만 열린다 — 감사는 감시받는 쪽의 권리다.
- 세 함수 모두 VOLATILE이다. 감사 기록이 부수 효과라 STABLE로 둘 수 없으며, 플랜 캐시 최적화를 포기한 대가로 감사 무결성을 얻는다.

---

## 교차 계정 차단 검증 절차

계정 두 개(A·B, 같은 팀이 아닌 상태)로 다음을 확인한다. 기대 결과는 전부 **0행 또는 오류**다.

| # | 시도 | 기대 |
|---|------|------|
| 1 | B 세션으로 A의 work_logs·work_log_entries SELECT | 0행 |
| 2 | B 세션으로 A의 ai_summaries SELECT | 0행 |
| 3 | B 세션으로 A의 notifications SELECT | 0행 |
| 4 | B 세션으로 A의 mail_settings·notification_settings SELECT | 0행 |
| 5 | B 세션으로 user_id를 A로 지정한 work_logs INSERT | 정책 위반 오류 |
| 6 | B 세션으로 A의 profiles UPDATE | 0행 갱신 |
| 7 | B 세션으로 자기 profiles의 is_admin을 true로 UPDATE | **team.not_sys_admin**(0860 개정 — profiles_admin_guard의 축이 admin → sys_admin. ~~team.not_admin~~은 0840판까지의 기대값이다) |
| 8 | B 세션으로 notifications INSERT 시도 | 정책 부재로 거부 |
| 9 | B 세션으로 team_access_logs·mail_logs INSERT 시도 | 정책 부재로 거부 |
| **10** | **B 세션으로 자기 profiles의 is_sys_admin을 true로 UPDATE** | **team.not_sys_admin**(0860 가드 — 부여 권한은 **sys_admin**에게 있다. 0840이 admin으로 옮겼던 축을 되돌렸다) |
| **16** | **마지막 sys_admin 세션으로 자기 is_sys_admin을 false로 UPDATE** | **team.last_admin_protected**(0860 신설 profiles_last_sys_admin_guard) |
| **11** | **admin 계정에 is_sys_admin을 부여**(또는 sys_admin 계정에 is_admin 부여) | **23514**(상호배타 CHECK — 신뢰 경로도 예외 없다) |
| **12** | **B 세션으로 A의 bug_reports SELECT**(B는 sys_admin이 아님) | **0행** |
| **13** | **비sys_admin 세션으로 update_bug_report_status 호출** | **bug_report.not_sys_admin** |
| **14** | **작성자 세션으로 자기 리포트의 status·resolution 직접 UPDATE** | **bug_report.field_locked**(컬럼 가드) |
| **15** | **작성자 세션으로 PENDING이 아닌 자기 리포트 수정·삭제** | **0행**(정책식의 status='PENDING') |

10~15는 2026-08-06에 라이브 실측으로 확인했다(JWT 시뮬레이션 + 실브라우저). **7·10·16은 0860 적용 후 같은 날 재실측했다** — 일반 사용자 세션의 `update profiles set is_admin = true` → `P0001 team.not_sys_admin`(profiles_admin_guard), `set is_sys_admin = true` → `P0001 team.not_sys_admin`(profiles_is_sys_admin_guard), 마지막 sys_admin의 자기 회수 → `P0001 team.last_admin_protected`(profiles_last_sys_admin_guard).

---

## 교차 팀 차단 검증 절차

팀 X의 리더 L과 팀 Y의 팀원 M으로 확인한다.

| # | 시도 | 기대 |
|---|------|------|
| 1 | L 세션으로 M의 tasks SELECT | 0행(관할 아님) |
| 2 | L 세션으로 team_overview(팀 Y) 호출 | team.not_leader |
| 3 | L 세션으로 member_summary(M) 호출 | team.not_leader |
| 4 | L 세션으로 M의 leaves·daily_work_schedules SELECT | 0행 |
| 5 | 팀 X 리더가 팀 X 팀원의 work_logs SELECT | **0행** — 관할이어도 기록은 열리지 않는다 |
| 6 | 팀 X 리더가 팀 X 팀원 집계를 definer 함수로 조회 | 성공 + **감사 행 생성 확인** |
| 7 | 리더가 팀원 태스크의 잠긴 9컬럼 중 하나를 자기 팀 밖 태스크에 UPDATE | team.field_locked |
| 8 | 담당자(MEMBER)가 자기 태스크의 마감일·난이도 UPDATE(status 외) | team.field_locked |
| 9 | 리더가 team_id를 다른 팀으로 UPDATE | team.field_locked(admin 전용) |
| 10 | 미완료 태스크를 담당 중인 팀원을 제명 | team.member_has_tasks |

**검증은 정의가 아니라 행위로 한다.** 정책 정의를 읽는 것과 실제 세션으로 시도하는 것은 다른 검증이며, 완료 판정은 실제 세션 조작 결과로 한다.

---

## 알려진 한계 · 잔여 위험

| 항목 | 내용 | 상태 |
|------|------|------|
| 읽기 확장 4종은 감사에 잡히지 않는다 | 원시 SELECT는 함수 호출이 없어 DB가 가로챌 수 없다 | **구조적 한계** — 팀원 데이터를 보는 화면은 집계 함수를 경유하도록 설계한다 |
| ~~팀 개요 함수의 실행 권한 회귀~~ | **해소됨(2026-08-01 재확인)** — 0601·0602 grant hardening으로 호출형 definer 7종(calc_efficiency·complete_onboarding·handover_user·member_summary·member_task_entries·reassign_task·**team_overview**)이 전부 anon에서 REVOKE됐다. 라이브 실측(has_function_privilege)으로 team_overview의 anon EXECUTE 부재를 직접 확인했다 | **해소** |
| **트리거 전용 definer 함수 5종에 PUBLIC EXECUTE 잔존**(0300·0310 시대) | profiles_admin_guard · profiles_last_admin_guard · task_activity_log · tasks_hierarchy_guard · team_members_delete_guard 5종에 기본 grant가 남아 있다. 최신 마이그레이션(0601·0680)의 관행은 REVOKE ALL … FROM public, anon, authenticated인데 초기 생성분에는 적용되지 않았다(get_advisors security 17건 중 이 5종이 anon_security_definer_function_executable로 지적됨) | **잔여 위험** — 반환형이 trigger라 직접 호출은 0A000으로 실패하지만 노출 표면으로 남아 있다. 후속 회수 대상 |
| **task_links_guard의 search_path가 다르다** | 49개 함수 중 48개가 search_path=""인데 public.task_links_guard()만 search_path = public, pg_temp다. 본문이 public. 스키마 한정을 쓰고 있어 실질 위험은 낮다 | **관행 이탈** — 라이브가 0680 원문과 일치하므로 드리프트는 아니나 프로젝트 관행에서 벗어난 유일한 함수다 |
| 잔재 Storage 버킷 | 정책 0개 상태의 버킷 하나에 객체 2건이 남아 있다 | **등재** — 정책이 없어 세션 접근 경로가 없다 |
| service role 경로 | RLS 밖이다 | **설계** — 진입 가드가 마지막 계층이며 사용 지점을 최소화한다 |

---

## 재검증 원칙

- 정책·헬퍼·트리거 가드를 고치면 위 두 검증 절차를 **다시 전수로** 수행한다. 부분 검증은 확장을 넓히는 변경에서 특히 위험하다.
- 새 테이블을 만들면 RLS 활성이 기본이며 정책을 만들기 전까지는 접근이 없다. **정책을 먼저 만들고 활성화하지 않는다.**
- 확장 정책을 추가하려면 그것이 열어 주는 컬럼 전부를 열거하고, 그중 memo 계열이 있는지 먼저 확인한다.

---

## 관련 문서

- 정책 표현식 전수 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 전수 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 접근 모델 아키텍처 → [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md)
- 팀 RBAC 논증 → [07_team_rbac.md](./07_team_rbac.md)
- 위협모델 → [06_threat_model.md](./06_threat_model.md)
