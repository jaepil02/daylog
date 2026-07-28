# 03 RLS 기본 소유·명시 확장 (RLS Owner Isolation)

> **대상**: RLS 62정책의 접근 모델 — 기본 소유(auth.uid()) · 읽기 확장 4종 · 쓰기 예외 · 기록 비확장 · private definer 헬퍼 5종 · BEFORE 트리거 가드 8종 · service role 표면
> **작성일**: 2026-07-29
> **원천**: db_migration/0200_rls_helpers.sql · 0210_rls_policies.sql · 0210_tasks_insert_team_required_fix.sql · 0300_no_personal_tasks_guard_fix.sql · 0600_notifications.sql · 라이브 pg_policies·pg_proc·pg_trigger 전수 실측(2026-07-28)

DayLog의 격리는 애플리케이션 코드가 아니라 **DB 계층의 RLS**로 강제한다. 22테이블 전부 ROW LEVEL SECURITY가 ENABLE이고(FORCE는 0), 정책은 **public 62개**뿐이다(SELECT 22 · INSERT 16 · UPDATE 15 · DELETE 9). 기본은 소유자 본인 접근이며 확장은 명시 정책으로만 연다. 정책 표현식의 전수 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)이며, 둘이 어긋나면 그쪽이 우선한다.

이 모델의 특징은 확장의 폭이 아니라 **확장하지 않은 것**에 있다. 업무 기록 2테이블은 어떤 확장 정책도 갖지 않으며, 그 배제를 "정책 부재"로 표현한 것이 격리의 구조적 강제 지점이다.

---

## 접근 모델 — 3계층

| 계층 | 수단 | 판정 대상 |
|------|------|-----------|
| 행 접근 | RLS 정책 62개(전 정책 대상 롤 authenticated) | 어떤 행을 읽고 쓰는가 |
| 판정 보조 | private security definer 헬퍼 5종 | 관리자 여부 · 소속 팀 · 리딩 팀 · 팀 공유 · 관할 팀원 여부 |
| 컬럼·무결성 | BEFORE 트리거 가드 8종 | 어떤 컬럼을 바꿀 수 있는가 · 어떤 전이가 허용되는가 |

전 정책이 (select auth.uid()) initPlan 캐싱 관용구를 쓴다 — 행마다 함수를 재평가하지 않게 하는 표준 패턴이며 62개 전부 예외가 없다.

---

## 기본 소유 (auth.uid())

소유자 본인만 접근하는 테이블은 다음과 같다.

| 테이블 | S · I · U · D | 비고 |
|--------|---------------|------|
| work_logs · work_log_entries | 4 · 4 | **읽기 확장 없음** — 아래 절 참조 |
| ai_summaries | S·I·U(3) | DELETE 정책 없음 |
| ai_usage_logs | S·I(2) | UPDATE 없음 — 사후 토큰 보정 경로가 없다 |
| mail_settings | S·I·U(3) | — |
| mail_logs | S(1) | 쓰기 봉인 — service role 전용 원장 |
| notifications | S·U·D(3) | **INSERT 정책 없음** — 기록은 definer·service role뿐 |

---

## 읽기 확장 4종

리더(리딩 팀)·관리자(전사)에게 열리는 SELECT 확장은 **네 테이블뿐**이다.

| 테이블 | 확장 조건 | 확장의 목적 |
|--------|-----------|-------------|
| tasks | user_id = uid OR is_my_member(user_id) | 팀 업무 관리·보드 |
| leaves | 〃 | 팀 휴가 현황 |
| notification_settings | 〃 | 제외 시간대·주말 제외를 분모 계산에 쓰는 팀 집계 |
| daily_work_schedules | 〃 | 자율출근 근무 window를 쓰는 팀 집계 |

전역 자원의 읽기는 확장이 아니라 애초에 전원 공개다 — categories · holidays · app_settings는 USING true이며, profiles는 id = uid OR shares_team(id) OR is_admin()이다.

---

## 기록 비확장 — 정책을 만들지 않은 것이 통제다

**work_logs · work_log_entries에는 확장 정책이 없다.** 팀장도 관리자도 팀원 기록의 행을 직접 읽지 못한다.

- RLS는 행 단위라 컬럼 마스킹을 표현하지 못한다. 확장 정책을 두는 순간 행이 열리고 memo 컬럼이 따라 열린다 — 이후 어떤 방식으로 memo를 가려도 그것은 애플리케이션 규약이지 DB 강제가 아니다.
- 그래서 팀 열람은 **반환 타입에 memo가 없는 security definer 집계 3종**으로만 연다 — team_overview · member_summary · member_task_entries. 반환 타입 변경은 함수 시그니처 변경이라 조용히 일어나지 않는다.
- **is_my_member의 admin 전역 true 분기조차 이 두 테이블의 정책에 존재하지 않는다.** 관리자의 전사 권한이 여기에는 미치지 않는다.
- AI 요약도 같은 이유로 확장을 두지 않는다 — 요약 입력이 본인 memo 원문이라 결과물이 열리면 memo가 요약을 통해 흐른다.

---

## 쓰기 예외

기본 소유 밖에서 쓰기가 열리는 지점은 다음으로 한정한다.

| 테이블 | 쓰기 규칙 |
|--------|-----------|
| tasks | INSERT created_by = uid AND is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin()) — 생성은 리더·admin 전용. UPDATE는 담당자 또는 관할 리더, DELETE는 관할 리더·admin |
| task_issues | 보고는 본인 또는 관할 팀원 대상, 수정은 보고자 또는 관할 리더. DELETE 정책 없음 |
| task_comments | 작성자 본인 + 태스크 가시 범위. **UPDATE·DELETE 정책 없음**(수정·삭제 불가) |
| task_attachments | 업로더 본인 + 관할 팀 태스크. 삭제는 업로더 또는 관할 리더. UPDATE 정책 없음 |
| task_activities | SELECT만(tasks RLS 상속) — 기록은 definer 트리거 전용 |
| teams · team_members | 전 명령 is_admin() |
| categories · app_settings | 읽기 전원 · 쓰기 admin. **DELETE 정책 없음**(보관만) |
| profiles | id = uid OR is_admin() — 컬럼 권한은 가드가 따로 잠근다 |
| holidays | SELECT만 — 쓰기 정책이 없어 크론의 service role만 기록한다 |
| team_access_logs | SELECT만, 그것도 target_user_id = uid OR is_admin() — 감사는 감시받는 쪽의 권리다 |

**정책을 만들지 않은 것이 설계인 지점**: task_activities · mail_logs · team_access_logs · holidays는 SELECT만 있고, notifications에는 INSERT가 없으며, categories · ai_summaries · app_settings · task_comments · task_issues에는 DELETE가 없다.

---

## private definer 헬퍼 5종

| 헬퍼 | 반환 | 정의 |
|------|------|------|
| is_admin() | boolean | 호출자의 profiles.is_admin — **전역 admin 판정 정본** |
| my_team_ids() | SETOF uuid | 호출자가 속한 팀 |
| led_team_ids() | SETOF uuid | 호출자가 LEADER로 속한 팀 |
| shares_team(p_user_id) | boolean | 대상과 팀을 공유하는가 |
| is_my_member(p_user_id) | boolean | is_admin() OR 대상이 내 리딩 팀 소속 — **admin ⊃ leader 하이브리드의 유일한 구현처** |

- 다섯 모두 security definer · STABLE · set search_path = ''이며 EXECUTE는 postgres와 authenticated에만 있다.
- **반환이 boolean 또는 팀 id 집합뿐이다.** definer 안전성의 근거가 "행 내용이 새지 않는다"이므로 레코드를 반환하도록 확장하지 않는다.
- 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀한다 — 헬퍼가 그 재귀를 끊는다.

---

## BEFORE 트리거 가드 8종

RLS는 행 단위라 "이 컬럼만 리더가 바꿀 수 있다"를 표현하지 못한다. 컬럼·전이 권한은 트리거가 강제한다.

| 가드 | 부착 | 강제 내용 | 오류 코드 |
|------|------|-----------|-----------|
| tasks_column_guard | tasks BEFORE I/U | INSERT는 담당자의 team_id 소속 검증. UPDATE는 **6컬럼**(difficulty · estimated_minutes · user_id · team_id · start_date · due_date)을 관할 리더·admin으로 한정하고 **team_id 변경은 admin 전용** | team.not_member · team.field_locked |
| tasks_hierarchy_guard | tasks BEFORE I/U OF parent_id | 자기참조 거부 · 순환 판정 · 조상+후손 깊이 합으로 **3단계 상한** 강제 | board.invalid_hierarchy |
| task_issues_guard | task_issues BEFORE U | content 불변 · resolution 1회 기록 · 재오픈 거부 · resolved_by 강제 · user_id 이관은 관할 리더·admin | task.issue_content_immutable · task.issue_resolution_immutable · team.field_locked |
| profiles_admin_guard | profiles BEFORE U OF is_admin | admin 세션이 아니면 is_admin 변경 거부(자기 승격 차단) | team.not_admin |
| profiles_last_admin_guard | profiles BEFORE U OF is_admin | 전역 admin이 1명뿐일 때 강등 거부 | team.last_admin_protected |
| team_members_delete_guard | team_members BEFORE DELETE | 그 팀에서 미완료 태스크를 담당 중이면 제명 거부(팀 CASCADE 경로는 통과) | team.member_has_tasks |
| work_log_entries_limit_guard | work_log_entries BEFORE INSERT | **건너뜀 슬롯에 항목 추가 거부** 하나만 남았다 — 항목 수 상한 검사는 효율 v5에서 제거됐다 | log.entry_on_skipped_slot |
| notifications_column_guard | notifications BEFORE U | read_at · snooze_until · updated_at 외 컬럼 변경 거부. 트랜잭션 로컬 GUC app.notify_writer='1'이면 면제 | notification.field_locked |

profiles의 두 가드를 한 함수로 묶지 않는 이유는 책임이 다르기 때문이다 — 승격 차단은 권한 획득을, 마지막 관리자 강등 차단은 권한 소멸을 막는다. 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고, 그때 남는 것은 전원이 관리자가 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다. 트리거명 알파벳 순 발화로 승격 판정이 먼저 선다.

---

## storage.objects 정책 7개

| 버킷 | 정책 | 판정 축 |
|------|------|---------|
| avatars(공개) | SELECT · INSERT · UPDATE · DELETE 4개 | 읽기는 버킷 전체 공개, 쓰기는 경로 첫 세그먼트가 본인 uid이거나 admin |
| task-files(비공개) | SELECT · INSERT · DELETE 3개 | 경로 첫 세그먼트를 uuid로 파싱해 tasks 행 존재 + 관할 여부. **UPDATE 정책이 없다**(교체는 삭제 후 재업로드) |
| task-attachments | 0개 | reference 시절 잔재 버킷 — 접근 경로가 없다 |

---

## service role — RLS 밖의 유일한 표면

service role 키는 RLS를 우회한다. 사용처는 **메일 이력 기록·전역 합산 · Admin API · 크론 · 관리자 조회**로 한정하며 Route Handler(Node 런타임)에서만 import한다. 클라이언트 번들에 들어가는 경로가 없고, 키 미설정 시 클라이언트 생성 자체가 throw된다.

service role 경로에는 RLS가 뒤를 받치지 않으므로 **진입 시점의 requireAdmin() 또는 requireCronSecret()이 마지막 계층**이다. 그래서 인수인계처럼 세션 admin의 신원이 판정에 쓰이는 연산은 일부러 **세션 클라이언트로 RPC를 부른다** — service role로 부르면 auth.uid()가 NULL이라 함수가 스스로 거부한다.

---

## 관련 문서

- 정책 표현식 전수 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거 전수 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 보안 관점 요약·검증 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)
- 팀 RBAC 논증 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- 데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 기술결정 → [09_decision_records.md](./09_decision_records.md)
