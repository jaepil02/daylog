# 03 RLS 기본 소유·명시 확장 (RLS Owner Isolation)

> **대상**: 기본 소유(auth.uid()) 정책 패턴 + 명시 확장 4종 · 기록 비확장(D-04) · private definer 헬퍼 5종 · 컬럼 가드 · 착수 시점 RLS 활성 · 교차 계정/교차 팀 검증
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — tasks 생성·삭제 축 통일과 task_comments·task_attachments 신설 반영 · 정책 62개(ADR-27)
> **개정일**: 2026-07-26 — 컬럼 가드 잠금 컬럼을 6종으로 넓히고 tasks_insert의 타인 배정 시 팀 필수 조건을 반영(ADR-29 · D-18)
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · D-02 · D-04 · D-12) · .omc/handoffs/rbac_task_creation_change.md(6절 정책 확정안) · **정책 정본** [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [09_decision_records.md](./09_decision_records.md)(ADR-12·13·14·15) · [../../reference/docs/04_architecture/03_rls_owner_isolation.md](../../reference/docs/04_architecture/03_rls_owner_isolation.md)(형식 정본)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. work_log_entries의 트리거 가드가 건너뜀 슬롯 하나로 줄어든다

DayLog의 격리는 애플리케이션 코드가 아니라 **DB 계층의 RLS**로 강제한다. 기본은 소유자 본인(auth.uid()) 접근이고, 확장은 **명시 정책으로만** 연다. 본 문서는 접근 모델의 아키텍처 서술이며 **정책 표현식의 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)** 다 — 둘이 어긋나면 05_database가 우선한다.

이 모델의 특징은 확장의 폭이 아니라 **확장하지 않은 것**에 있다. 업무 기록 2테이블은 어떤 확장 정책도 갖지 않으며, 그 배제를 "정책 부재"로 표현한 것이 D-04의 구조적 강제 지점이다.

---

## 접근 모델 — 기본 소유 + 명시 확장 4종

| 축 | 규칙 |
|----|------|
| 기본(소유) | 전 업무 데이터는 소유자 본인만 읽고 쓴다. 1:1 확장 테이블은 id = auth.uid() |
| **리더·admin 읽기 확장** | 리딩 팀 구성원(admin은 전사)의 **tasks · leaves · notification_settings · daily_work_schedules 4종** SELECT만 확장한다. 넷 모두 **is_my_member(user_id)** 라는 같은 표현식을 쓴다 |
| **기록 비확장(D-04)** | **work_logs · work_log_entries는 확장하지 않는다.** 팀장·admin은 definer 집계 함수만 통해 본다 |
| 집계 노출 | 팀원 기록 열람은 **team_overview · member_summary · member_task_entries**(전부 definer)가 담당하며 **반환 타입에 memo를 포함하지 않는다**. 호출 시 team_access_logs에 감사 행을 남긴다 |
| 쓰기 예외 | **tasks(리더·admin의 생성·할당·수정·삭제 — 생성과 삭제가 같은 축 is_my_member이며 팀원에게는 둘 다 열리지 않는다. 담당자 본인 UPDATE는 열려 있으나 컬럼 가드가 잠그는 6컬럼은 제외되고, 타인 배정 시 team_id가 필수라 **이 경로로 생기는 개인 태스크는 생성자 본인 담당뿐이다**)** · task_issues(보고자 또는 리더·admin의 해결 처리 — resolution 포함) · **task_comments(가시성 상속 + 작성자 본인 INSERT · UPDATE·DELETE 정책 없음)** · **task_attachments(INSERT·DELETE는 is_my_member · UPDATE 정책 없음)** · team_members·teams·categories·app_settings·timesheets(admin) · profiles(본인 또는 admin — is_admin 컬럼은 admin만) |
| **가시성 상속** | task_activities · **task_comments** · **task_attachments** 3종은 대상 태스크가 invoker에게 보이는지로 판정한다. 정책의 EXISTS가 invoker라 tasks_select가 그대로 걸리며, 읽기 확장 4종과 달리 헬퍼를 호출하지 않는다 — **확장이 아니라 상속이므로 읽기 확장은 여전히 4종이다** |
| 공유·전역 자원 | categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·쓰기 정책 없음) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기) |
| 강제 위치 | RLS + private definer 헬퍼 5종 + BEFORE UPDATE 컬럼 가드. 계정 발급·비활성화·인수인계만 service role Route Handler 예외이며 admin 가드를 서버에서 재확인한다 |

- **확장 축을 is_my_member(user_id) 하나로 통일한 이유**: 네 정책이 같은 헬퍼를 호출하므로 열람 범위가 테이블별로 갈리지 않고, is_my_member가 admin에게 전역 true를 주므로 **admin의 전사 열람이 헬퍼 한 곳에서 구현된다**(ADR-12). team_id 축으로 판정하면 팀원의 개인 태스크(team_id NULL)가 리더에게 보이지 않아 리더 화면이 반쪽이 된다.
- **정책이 없는 명령은 기본 거부**다. append-only 테이블(ai_usage_logs · mail_logs · task_activities · team_access_logs · **task_comments**)과 이력 보존 테이블(task_issues · timesheets)의 방어가 이 규칙 위에 서 있다.
- **UPDATE는 USING과 WITH CHECK를 모두 명시한다.** WITH CHECK가 없으면 변경 후 행이 정책 밖으로 나가는 것을 막지 못한다.

---

## 기록 비확장의 구조 (D-04 · ADR-14)

**RLS는 행 단위라 컬럼 마스킹을 표현할 수 없다.** 확장 정책을 두는 순간 행이 열리고 memo 컬럼이 따라 열린다.

```sql
-- work_log_entries에 is_my_member 분기를 더하지 않는 것이 D-04의 강제 지점이다.
create policy work_log_entries_select on public.work_log_entries
  for select to authenticated
  using (user_id = (select auth.uid()));
```

| 접근 | 결과 |
|------|------|
| 본인이 자기 work_logs·work_log_entries SELECT | 허용 |
| **팀장이 팀원 work_logs·work_log_entries SELECT** | **0행** — 확장 정책이 아예 없다 |
| **admin이 임의 사용자 work_log_entries SELECT** | **0행** — admin의 전사 권한도 여기에는 미치지 않는다 |
| 팀장·admin이 팀원 집계 조회 | team_overview · member_summary(definer) — memo 없는 집계 + 감사 행 |
| 팀장·admin이 팀원 태스크의 투입 내역 조회 | **member_task_entries**(definer) — 슬롯 단위 내역이되 **반환에 memo 컬럼이 없다** + 감사 행. 본인 경로(work_log_entries 직접 select)와 컬럼만 다르다 |

- **AI 요약도 팀 확장이 없다.** 요약 입력이 본인 memo 원문이므로 결과물이 열리면 memo가 요약을 통해 흐른다.
- **타임시트 확정은 admin이 하되 집계는 definer 함수에 위임**한다 — invoker로는 admin이 만든 스냅샷이 항상 빈 값이 되기 때문이다.
- 이 배제를 "정책을 좁게 쓴다"가 아니라 **"정책을 만들지 않는다"** 로 표현했기 때문에, 이후 누군가 memo를 감추려다 실수할 여지가 없다.

---

## 역할 판정 — private security definer 헬퍼 5종 (ADR-13)

정책이 team_members를 직접 서브쿼리하면 정책 평가가 **재귀한다**. 판정은 private 스키마 definer 헬퍼로만 하고 정책은 헬퍼 호출만 쓴다.

| 함수 | 반환 | 용도 |
|------|------|------|
| private.led_team_ids() | setof uuid | 내가 LEADER인 팀 id 집합 — tasks_insert **단일 분기**의 팀 스코프. 팀원은 이 집합이 비어 있어 is_my_member가 자기 자신에 대해서도 거짓이 된다 |
| private.my_team_ids() | setof uuid | 내가 소속된 팀 id 집합 — teams·team_members 가시성, 본인 태스크의 팀 제한 |
| private.is_admin() | boolean | profiles.is_admin = true 여부 — 전역 admin 판정 |
| private.is_my_member(p_user_id) | boolean | **admin이면 전역 true**, 아니면 대상이 내 리딩 팀 소속인지 — **읽기 확장 4종 전부** |
| private.shares_team(p_user_id) | boolean | 대상과 같은 팀 공유 여부 — profiles_select의 팀 축 |

- **반환 한정이 definer 안전성의 근거다.** 헬퍼는 RLS를 우회하지만 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다. **레코드를 반환하도록 확장하면 이 논증이 깨지므로 금지한다.**
- **집합 반환과 boolean 반환의 쓰임이 다르다.** 스캔 대상 테이블의 컬럼으로 판정하는 축은 집합 헬퍼 + IN으로, 인자가 고정된 판정은 boolean으로 쓴다 — 전자를 boolean으로 쓰면 컬럼 값이 행마다 달라 스캔 행 수만큼 함수가 평가된다.
- **선언 규약**: LANGUAGE sql · STABLE · SECURITY DEFINER · **SET search_path = ''**. execute는 authenticated에만 grant하고 anon에서 revoke한다.
- 정책에서는 (select private.fn()) 형태로 감싸 호출한다 — 스캔 행마다 재평가되지 않게 하는 initPlan 캐싱 관용구다.

---

## 컬럼 수준 권한 — BEFORE UPDATE 가드

RLS가 표현하지 못하는 컬럼 권한은 트리거가 강제한다. 판정식·트리거명 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

| 테이블 | 가드 컬럼 | 규칙 |
|--------|-----------|------|
| profiles | is_admin | 본인 UPDATE에서 변경 거부(**자기 승격 차단 — 최상위 방어**). 마지막 admin 강등은 별도 가드가 거부 |
| tasks | **difficulty · estimated_minutes · user_id · team_id · start_date · due_date**(6컬럼) | 팀 태스크에서 변경 주체가 그 팀 리더·admin이 아니면 거부. 개인 태스크는 소유자 자유 편집 |
| tasks | parent_id | 자기참조·순환·3단계 초과 차단 |
| task_issues | content | 해결 처리 UPDATE에서 본문 변경 거부. 처리자는 트리거가 강제 |
| task_issues | **resolution** | NULL → 값 **1회만** 허용. 값 → 다른 값, 값 → NULL 모두 거부(task.issue_resolution_immutable 403) |
| timesheets | superseded_at 외 전 컬럼 | admin UPDATE도 마킹만 허용 — 확정 스냅샷 불변 |
| work_log_entries | (INSERT 시) 건너뜀 슬롯 | 건너뜀 슬롯 항목 거부. 항목 수 상한은 두지 않는다(v5) |

- **기간 두 컬럼(start_date · due_date)이 잠금 목록에 있는 이유**: due_date는 **계획 이행률(가중 22)의 마감 도래 판정**과 **납기 준수율(가중 18)의 기준일** 두 곳의 입력이라, 담당자가 마감을 미루면 그 태스크가 계획 이행률 분모에서 빠지고 납기 준수율이 만점이 되어 **가중 40/100이 자기 채점된다**. difficulty를 잠근 근거와 같은 논리다. start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다 — 한쪽만 잠그면 리사이즈 핸들이 한 방향으로만 동작하는 UI가 된다(ADR-29 · D-18). 간트 기간 조정 RPC(set_task_dates)는 invoker라 이 가드를 그대로 통과해야 하며 **RPC에 별도 권한 분기를 두지 않는다**.
- **개인 태스크를 가드에서 면제하는 1항의 전제는 tasks_insert가 지킨다**: 면제가 안전한 근거는 "개인 태스크의 소유자가 곧 생성자"라는 것인데, tasks_insert의 **타인 배정 시 team_id 필수** 조건이 **세션 INSERT 경로에서** 그 전제를 참으로 유지한다(team.assignment_requires_team 422). 이 조건이 없으면 리더가 team_id NULL 태스크를 팀원에게 배정할 수 있고 그 태스크에서는 6컬럼이 전부 담당자에게 열린다. **전제가 성립하지 않는 표면이 하나 남는다** — service role 인수인계는 tasks.user_id를 이관하므로 팀장의 개인 태스크가 팀원에게 넘어갈 수 있고, auth.uid()가 NULL이라 가드도 적용되지 않는다. RLS 밖 표면이라는 성질이 그대로 드러나는 자리이며 대상 선정에서 다룬다.
- **timesheets 가드에는 참조 무결성 예외가 있다**: created_by는 확정자 계정 삭제 시 SET NULL 대상이면서 동시에 가드가 잠그는 컬럼이라, 예외가 없으면 계정 삭제가 가드에 걸려 문장 전체가 롤백된다. 가드는 중첩 실행 깊이로 참조 무결성 액션과 사용자의 직접 UPDATE를 구분하며, 수동 NULL화와 확정자 위조는 계속 거부한다. **이 조합은 스키마 전체에서 timesheets.created_by 하나뿐**이므로 감사 컬럼을 잠그는 가드를 새로 더할 때 같은 상호작용을 검토한다([../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md)).
- **profiles 가드를 둘로 나눈 이유**: 하나는 승격 차단(권한 획득), 다른 하나는 강등 차단(권한 소멸)이다. 한 함수로 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고, 그때 남는 것은 전 사용자가 admin이 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다.
- **컬럼 가드는 원칙적으로 invoker**다 — OLD·NEW 튜플만 비교하거나 본인 소유 행만 읽으므로 definer 근거가 없다. 예외는 전역 카운트가 필요한 profiles 가드 2종과 가시성 밖 행을 탐색해야 하는 tasks_hierarchy_guard·team_members_cleanup·task_activity_log다.

---

## 개발 착수 시점부터 RLS 활성

- **RLS 비활성 상태로 개발하지 않는다.** 나중에 켜면 그 시점에 대규모 수정이 발생하고, 그때까지 만든 화면·쿼리가 정책 없는 접근을 전제하게 된다.
- 마이그레이션은 **헬퍼(0200) → 정책·활성화(0210) → 트리거 함수(0300) → 트리거(0310)** 를 **단일 배치로 연속 적용**하고 중간에 애플리케이션 트래픽을 받지 않는다 — 0210이 tasks 팀 확장을 열지만 컬럼 가드는 0310이 처음 세우므로, 사이에 간격을 두면 **리더 전용 6컬럼**이 무방비인 창이 생긴다.
- 적용 후 검수 기준: RLS 미활성 테이블 0개 · **정책 총수 62개** · work_logs·work_log_entries의 정책이 소유자 4개씩이고 헬퍼 호출이 하나도 없을 것 · security definer 함수 **17종** · private 스키마의 anon 권한 0 · calc_efficiency_core의 authenticated execute 권한 0 · **public.calc_efficiency가 definer이고 인자 2개이며 authenticated 호출이 42501 없이 성립** · **tasks_insert 정책 표현식에 본인 분기가 남아 있지 않을 것** · **tasks_insert 정책 표현식에 "타인 배정 시 team_id 필수" 조건이 있을 것**(개인 태스크는 user_id = auth.uid()일 때만 통과) · **tasks_column_guard 본문의 잠금 컬럼이 6종일 것**(start_date · due_date 포함) · task_comments·task_attachments의 UPDATE 정책 0개.

---

## 교차 계정 검증 절차

완료 기준은 실제 계정 2개로 타 계정 데이터의 조회·생성·수정이 불가함을 확인하도록 요구한다.

| 시나리오 | 기대 결과 |
|----------|----------|
| 계정 A 세션이 계정 B의 work_logs SELECT | 0행 |
| user_id를 B로 위조한 INSERT | 거부(WITH CHECK 불일치) |
| user_id는 본인이면서 work_log_id·task_id만 타 계정 자원을 가리키는 INSERT | 거부(**복합 FK** — RLS만으로는 막히지 않는 유일 경로) |
| 타 계정 태스크 id로 UPDATE·DELETE | 0행 갱신 → common.not_found(404)로 통일 |

- 비소유 행은 **0행으로 반환**하고 404로 통일한다 — 존재 여부를 노출하지 않는다.
- 복합 FK가 막는 경로가 하나 있다는 사실이 중요하다: WITH CHECK는 user_id만 보고 FK 검사는 RLS를 우회하므로, 소유자 컬럼만 맞춘 교차 참조는 **제약이 막는다**.

---

## 교차 팀 검증 절차

팀 격리는 계정 2개로 증명되지 않는다 — **2팀 · 4역할**(A팀 리더·A팀 팀원·B팀 리더·B팀 팀원) + admin 1계정이 필요하다.

| 시나리오 | 기대 결과 |
|----------|----------|
| **팀장이 팀원 work_logs·work_log_entries SELECT** | **0행 — D-04. 확장 정책이 아예 없다** |
| **admin이 임의 사용자 work_log_entries SELECT** | **0행 — admin의 전사 권한도 미치지 않는다** |
| 팀장이 팀원 tasks·leaves·notification_settings·daily_work_schedules SELECT | 허용(읽기 확장 4종) |
| 팀장이 팀원 notification_settings·daily_work_schedules UPDATE | 거부(쓰기는 본인만 — 분모 조작 차단) |
| 팀장이 팀원 leaves INSERT·DELETE | 거부(쓰기는 본인만) |
| **다른 팀** 리더가 그 팀원 tasks SELECT | 0행(is_my_member 거짓) |
| 팀원이 같은 팀 다른 팀원의 tasks SELECT | 0행(읽기 확장은 리더·admin만) |
| admin이 임의 사용자 tasks SELECT | 허용(is_my_member의 admin 전역 true) |
| 일반 사용자가 자기 profiles.is_admin을 true로 UPDATE | **거부(profiles_admin_guard). 최상위 방어** |
| admin이 시스템의 마지막 admin을 해제 | 거부(profiles_last_admin_guard) |
| 비admin이 team_members·categories·app_settings 쓰기 | 거부 |
| 팀원이 팀 태스크의 difficulty·estimated_minutes·user_id·team_id 변경 | 거부(tasks_column_guard). 개인 태스크는 자유 편집 |
| **팀원이 자기 담당 팀 태스크의 start_date·due_date 변경** | **거부**(tasks_column_guard의 잠금 컬럼 6종에 기간이 들어간다 — team.field_locked 403). set_task_dates RPC 호출도 invoker라 같은 가드에 걸린다 |
| 팀장이 팀원 담당 팀 태스크의 start_date·due_date 변경 | 허용(OLD.team_id의 리더다) |
| **리더가 team_id 없이 팀원을 담당자로 지정해 tasks INSERT** | **거부**(team.assignment_requires_team 422 — 개인 태스크는 본인 담당인 것만 만들 수 있다) |
| 리더가 자기 담당 개인 태스크(team_id NULL) INSERT | 허용(본인 담당이므로 네 번째 조건을 통과한다) |
| **리더가 팀원 tasks DELETE** | **허용** — DELETE 축이 생성과 같은 is_my_member다 |
| **팀원이 자기 담당 tasks DELETE** | 거부(board.delete_forbidden 403 — 담당자 본인이라는 이유로 통과하지 않는다) |
| **팀원이 tasks INSERT**(팀 태스크·개인 태스크 모두) | 거부(board.create_forbidden 403 — tasks_insert 단일 분기, 팀원은 is_my_member가 거짓) |
| 팀원이 가시 범위 밖 태스크에 댓글·첨부 INSERT | 거부(가시성 상속 — 대상 태스크가 0행이면 EXISTS가 거짓) |
| 팀원이 자기 담당 태스크에 첨부 INSERT | 거부(task.attachment_forbidden 403 — 등록 축은 is_my_member다) |
| 사용자가 team_access_logs·task_activities에 직접 INSERT | 거부(정책 없음 → definer 경로만) |
| 열람자가 자기 team_access_logs 행 SELECT | 0행(SELECT는 열람 **대상**에게만 열린다. admin은 예외) |

전수 게이트는 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)의 교차 차단 표가 정본이며, 보안 관점의 검증 절차는 [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)가 담는다.

---

## service role — RLS 밖의 유일한 표면

| 지점 | 이유 | 최소화 |
|------|------|--------|
| 크론 3종 | 세션이 없어 auth.uid()가 없다 | CRON_SECRET 통과 요청만. 대상 조회·기록 외 다른 쓰기를 하지 않는다 |
| 메일 상한 집계·이력 기록 | 상한이 전 사용자 합산이라 소유자 스코프로는 집계가 불가능하다 | 사용자 식별은 세션으로 끝내고 service role은 카운트·INSERT에만 쓴다 |
| 계정 발급·비활성화·인수인계 | Auth Admin 호출과 타인 소유 자원 변경은 세션 권한으로 표현되지 않는다 | **세션 admin 판정을 먼저 끝낸 뒤에만** service role 클라이언트를 만든다 |

사용자 대면 요청(초기 확인·기록·요약·설정·팀 조회)은 전부 세션 기반이라 service role을 쓰지 않는다.

---

## 관련 문서

- 정책 표현식 전수(정본) → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 헬퍼·트리거·팀 집계 정의 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스(요약 뷰) → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 보안 관점 격리·검증 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)
- 팀 RBAC 보안 논증 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- 결정 근거 → [09_decision_records.md](./09_decision_records.md)
