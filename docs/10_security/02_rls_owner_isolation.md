# 02 RLS 소유자 격리 (RLS Owner Isolation)

> **대상**: DayLog — 22테이블 RLS 정책 요약 · append-only 정책 · 교차 계정 차단 검증 · **교차 팀 차단 검증**
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제의 팀장·관리자 한정(D-16)과 task_comments·task_attachments 신설 반영
> **개정일**: 2026-07-26 — 컬럼 가드 축을 6컬럼으로 넓히고 타인 배정 개인 태스크 INSERT 차단 시나리오를 등재(D-18 · ADR-29)
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · D-04 · D-12) · **정책 정본** [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md) · [../../reference/docs/10_security/02_rls_owner_isolation.md](../../reference/docs/10_security/02_rls_owner_isolation.md)(형식 정본)

전 **22테이블**에 RLS를 활성하고 **정책 62개**만 생성한다. 기본은 소유자 본인(auth.uid())이며 확장은 명시 정책으로만 연다. **정책이 없는 명령은 기본 거부**이므로, 이 설계에서 "만들지 않은 정책"은 누락이 아니라 **방어의 형태**다.

본 문서는 보안 관점의 요약과 **검증 절차**다 — 정책 표현식의 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)이며 둘이 어긋나면 그쪽이 우선한다.

---

## 격리 모델 요약

| 축 | 규칙 |
|----|------|
| 기본 | 소유자 본인만 읽고 쓴다. 1:1 확장 테이블은 id = auth.uid() |
| 읽기 확장 **4종** | tasks · leaves · notification_settings · daily_work_schedules의 SELECT만. 넷 다 **is_my_member(user_id)** 라는 같은 표현식을 쓴다 |
| **기록 비확장** | **work_logs · work_log_entries에는 확장 정책이 없다.** 팀장·관리자는 memo 없는 definer 집계 함수만 통한다 |
| 쓰기 | 원칙적으로 본인. 예외는 tasks(**생성·삭제·할당·수정 전부 팀장·관리자**) · task_issues(해결 처리·처리 내용 기록) · task_comments(대상 태스크 가시성 상속) · task_attachments(등록은 팀장·관리자) · teams·team_members·categories·app_settings·timesheets(관리자) · profiles(본인 또는 관리자) |
| 공유·전역 | categories(전원 읽기·관리자 쓰기) · holidays(전원 읽기·쓰기 정책 없음) · app_settings(전원 읽기·관리자 쓰기) · profiles(본인·같은 팀·관리자 읽기) |
| 컬럼 | RLS는 행 단위다. 컬럼 권한은 BEFORE UPDATE 가드가 강제한다 — tasks의 잠금 컬럼은 **6종**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**)이며 팀 태스크에서 그 팀 팀장·관리자만 바꾼다 |

- **읽기 확장 축을 하나로 통일한 이유**: 네 정책이 같은 헬퍼를 호출하므로 열람 범위가 테이블별로 갈리지 않고, is_my_member가 관리자에게 전역 true를 주므로 관리자의 전사 열람이 **한 곳에서** 구현된다. 정책마다 is_admin() 분기를 덧대면 넷 중 하나를 빠뜨리는 순간 범위가 테이블별로 갈린다.
- **fail-closed**: 세션이 없으면 auth.uid()가 NULL이 되고 헬퍼도 빈 집합·false를 반환해 모든 행이 비가시 처리된다.
- **UPDATE는 USING과 WITH CHECK를 모두 명시한다.** WITH CHECK가 없으면 변경 후 행이 정책 밖으로 나가는 것을 막지 못한다 — tasks.user_id를 타인으로 바꾸는 UPDATE가 USING만으로는 통과한다.
- **생성자 컬럼은 WITH CHECK로 위조를 막는다**(timesheets.created_by · categories.created_by).

---

## 테이블별 정책 요약 (22테이블)

표기: **본인** = user_id = auth.uid() · **리딩 팀** = is_my_member(관리자는 전사) · **같은 팀** = shares_team · **—** = 그 명령의 정책을 만들지 않음(기본 거부).

### 개인 설정·전역 자원 (6)

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| profiles | 본인 OR 같은 팀 OR 관리자 | 본인 | 본인 OR 관리자 | — | is_admin 컬럼은 **가드가 따로 잠근다** — 정책만으로는 전 사용자가 자기를 승격시킬 수 있다 |
| notification_settings | 본인 OR 리딩 팀 | 본인 | 본인 | — | 읽기 확장 근거는 효율 분모 정합. **쓰기를 닫는 것이 분모 조작 차단**이다 |
| mail_settings | 본인 | 본인 | 본인 | — | 분모 입력이 아니라 순수 개인 설정이라 팀 확장이 없다 |
| categories | **전원** | 관리자 | 관리자 | — | 전사 공용이라 소유 축이 없다. 정리는 보관(UPDATE)뿐 |
| holidays | **전원** | — | — | — | 쓰기 정책 자체가 없어 기록 주체가 크론으로 한정된다 |
| app_settings | **전원** | — | 관리자 | — | INSERT·DELETE 정책이 없다 — 행이 사라지면 등급·상한 기준이 통째로 판정 불능이 된다 |

### 업무 기록 (2) — 팀 확장 없음

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| work_logs | **본인만** | 본인 | 본인 | 본인 | **is_my_member 분기가 없다** |
| work_log_entries | **본인만** | 본인 | 본인 | 본인 | 위와 같다. memo가 이 테이블에 있다 |

- **팀장도 관리자도 이 두 테이블의 어떤 행도 보지 못한다.** 읽기 확장 4종에 들어가지 않는 유일한 업무 데이터다.
- 여기에 확장 정책을 두면 **memo 컬럼이 따라 열린다** — RLS는 행 단위라 컬럼 마스킹을 표현할 수 없기 때문이다. 배제를 "정책 부재"로 표현했기 때문에 이후 memo를 감추려다 실수할 여지가 없다.
- **RLS만으로 막히지 않는 경로가 하나 있다**: user_id는 본인이면서 work_log_id·task_id만 타 계정 자원을 가리키는 INSERT다. WITH CHECK는 user_id만 보고 FK 검사는 RLS를 우회하므로 이 경로는 **복합 FK**가 막는다.

### 태스크·이슈·이력·협업 (5)

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| tasks | 본인 OR 리딩 팀 | **리딩 팀**(생성자·팀·담당자 검증) | 본인 OR 리딩 팀 | **리딩 팀** | **생성·삭제 모두 is_my_member 단일 축**이다 — 팀원은 led_team_ids()가 빈 집합이라 자기 자신에 대해서도 거짓이 되어 개인 태스크조차 만들거나 지울 수 없다. **리더 전용 6컬럼**(기간 2종 포함)은 가드가 잠그고, **타인을 담당자로 지정하려면 team_id가 필수**라 이 정책을 통과해 생기는 개인 태스크는 생성자 본인 담당뿐이다(team.assignment_requires_team 422) |
| task_issues | 본인 OR 보고자 OR 리딩 팀 | 보고자 = 본인 AND 대상이 본인·관할 | 보고자 OR 리딩 팀 | **—** | 이력 보존. content와 resolution 둘 다 가드가 불변으로 잠근다 |
| task_activities | 대상 태스크 가시성 **상속** | **—** | **—** | **—** | 쓰기 정책이 전부 없어 **definer 트리거만이 유일한 기록 경로**다 |
| task_comments | 대상 태스크 가시성 **상속** | 가시성 상속 AND 작성자 = 본인 | **—** | **—** | UPDATE·DELETE 정책이 없어 논의 스레드의 사후 위조·삭제 경로가 없다. 태스크가 보이는 사람은 담당자(팀원) 포함 누구나 쓴다 |
| task_attachments | 대상 태스크 가시성 **상속** | **리딩 팀** AND 업로더 = 본인 | **—** | 업로더 본인 OR 리딩 팀 | **읽기와 쓰기의 축이 다르다** — 담당자 팀원은 받기만 하고 올리지 못한다. UPDATE가 없어 메타와 실물이 어긋나는 경로가 없다 |

### AI·메일 (3)

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| ai_summaries | 본인 | 본인 | 본인 | — | **팀 확장이 없다** — 입력이 본인 memo라 결과물이 열리면 memo가 요약을 통해 흐른다 |
| ai_usage_logs | 본인 | 본인 | **—** | **—** | append-only. 1일 상한 원장의 무결성 |
| mail_logs | 본인 | **—** | **—** | **—** | SELECT만. **전 사용자 합산 상한 원장**이라 세션 쓰기를 열면 한 사용자가 공유 상한을 고갈시킬 수 있다 |

### 달력·근무 (3)

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| leaves | 본인 OR 리딩 팀 | 본인 | 본인 | 본인 | 읽기만 확장. 휴가는 효율 분모 입력이라 타인이 쓰면 점수를 조작할 수 있다 |
| daily_work_schedules | 본인 OR 리딩 팀 | 본인 | 본인 | 본인 | 위와 같다. window 소스라 읽기를 열지 않으면 기록률이 화면마다 갈린다 |
| timesheets | 관리자 OR **대상 본인** | 관리자 | 관리자 | **—** | 확정 스냅샷 불변. UPDATE는 가드가 superseded_at만 허용 |

### 팀·감사 (3)

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 보안 요점 |
|--------|--------|--------|--------|--------|----------|
| teams | 같은 팀 OR 관리자 | 관리자 | 관리자 | 관리자 | 관리자 축이 없으면 팀 미소속 관리자가 전사 팀 목록을 못 본다 |
| team_members | 같은 팀 OR 관리자 | 관리자 | 관리자 | 관리자 | **쓰기가 관리자 전용**이라 역할 자체를 손댈 수 없다 — 권한 상승 차단의 1차 지점 |
| team_access_logs | **열람 대상 본인** OR 관리자 | **—** | **—** | **—** | 쓰기 정책이 없어 감사 행을 만드는 경로가 definer 집계 함수뿐이다 |

**정책 총수 62개**가 마이그레이션 검수 기준이다.

---

## append-only·이력 보존 테이블

RLS가 정책 없는 명령을 기본 거부하므로 이력 행은 생성 후 소유자도 변경·삭제할 수 없다.

| 테이블 | 보호 대상 | 정책 구성 |
|--------|----------|----------|
| ai_usage_logs | 1일 상한 판정·비용 추적 | SELECT·INSERT(본인)만 |
| mail_logs | 발송량 상한·발송 이력 | SELECT(본인)만. 기록은 service role |
| task_activities | 이력 위조 차단 | SELECT(대상 상속)만. 기록은 definer 트리거 |
| team_access_logs | 열람 감사 위조·누락 차단 | SELECT(대상·관리자)만. 기록은 definer 집계 함수 |
| task_issues | 이슈 스레드 보존 | DELETE 없음. content·resolution은 가드가 잠금 |
| task_comments | 논의 스레드 보존 | SELECT·INSERT만. UPDATE·DELETE 정책 자체가 없다 |
| timesheets | 정산 근거 보존 | DELETE 없음. UPDATE는 superseded_at만 |

- **정책을 만들지 않는 것이 방어의 형태다.** 위조를 애플리케이션 코드로 막는 것보다 강하다 — 코드는 한 줄 수정으로 무너지지만 정책 부재는 마이그레이션 없이 뒤집히지 않는다.

---

## 교차 계정 차단 검증 절차

계정 2개(A·B)로 실행한다. 완료 기준이 요구하는 게이트다.

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| 1 | A 세션이 B의 work_logs SELECT | **0행** |
| 2 | A 세션이 B의 work_log_entries SELECT | **0행** |
| 3 | user_id를 B로 위조한 work_logs INSERT | 거부(WITH CHECK 불일치) |
| 4 | user_id는 A이면서 work_log_id·task_id만 B의 자원을 가리키는 INSERT | 거부(**복합 FK** — RLS만으로는 막히지 않는 유일 경로) |
| 5 | A가 B의 태스크 id로 UPDATE·DELETE | 0행 갱신 → common.not_found(404) |
| 6 | A가 B의 ai_summaries·mail_logs SELECT | 0행 |
| 7 | A가 자기 ai_usage_logs를 UPDATE·DELETE(상한 리셋) | 거부(정책 없음) |
| 8 | A가 mail_logs에 INSERT(상한 원장 부풀리기) | 거부(정책 없음) |
| 9 | A가 holidays INSERT·UPDATE(전역 달력 오염) | 거부(정책 없음) |
| 10 | 미인증 세션의 전 테이블 SELECT | 0행(fail-closed) |

- 비소유 행은 **0행 반환 → 404**로 통일한다. 403으로 구분하면 자원의 존재가 노출된다.

---

## 교차 팀 차단 검증 절차

**계정 2개로는 팀 격리를 증명할 수 없다.** 최소 **2팀 · 4역할**(A팀 팀장·A팀 팀원·B팀 팀장·B팀 팀원)과 **팀 미소속 관리자 1계정**이 필요하다.

### ① 기록 비확장 — 이 설계의 핵심 게이트

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| T-1 | **A팀 팀장이 A팀 팀원의 work_logs를 직접 SELECT** | **0행** — 확장 정책이 아예 없다(D-04) |
| T-2 | **A팀 팀장이 A팀 팀원의 work_log_entries를 직접 SELECT** | **0행** — memo가 이 테이블에 있다 |
| T-3 | **관리자가 임의 사용자의 work_logs를 SELECT** | **0행** — 관리자의 전사 권한도 여기에는 미치지 않는다 |
| T-4 | **관리자가 임의 사용자의 work_log_entries를 SELECT** | **0행** — is_my_member의 전역 true 분기가 이 정책에 존재하지 않는다 |
| T-5 | 팀장·관리자가 team_overview·member_summary·**member_task_entries** 호출 | 집계·내역 반환. **반환 어디에도 memo 키·컬럼이 없다** |
| T-5b | **팀장이 팀원 태스크의 투입 내역을 본인 경로(work_log_entries 직접 select)로 조회** | **0행** — 타인 경로는 member_task_entries뿐이며 그 반환에는 memo 컬럼이 없다 |
| T-6 | 팀장이 팀원 ai_summaries SELECT | 0행 — 요약을 통한 memo 유출 경로 차단 |

**T-1~T-4는 이 문서군에서 가장 중요한 게이트다.** 통과하지 못하면 팀장 열람 결정(ADR-14)이 문서상의 규약으로만 남고 구조적 강제가 사라진다.

### ② 읽기 확장 4종의 경계

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| T-7 | A팀 팀장이 A팀 팀원의 tasks·leaves·notification_settings·daily_work_schedules SELECT | 허용 |
| T-8 | **B팀 팀장**이 A팀 팀원의 위 4종 SELECT | **0행**(is_my_member 거짓) |
| T-9 | A팀 **팀원**이 같은 팀 다른 팀원의 tasks SELECT | **0행**(읽기 확장은 팀장·관리자만) |
| T-10 | 관리자가 임의 사용자의 위 4종 SELECT | 허용(is_my_member의 전역 true) |
| T-11 | 팀장이 팀원 notification_settings·daily_work_schedules UPDATE | 거부(쓰기는 본인만 — **분모 조작 차단**) |
| T-12 | 팀장이 팀원 leaves INSERT·DELETE(대리 등록·취소) | 거부(쓰기는 본인만) |
| T-13 | 팀장이 팀원 tasks DELETE | **허용**(DELETE 축이 is_my_member로 옮겨졌다 — D-16) |
| T-13b | **팀원이 자기 담당 tasks DELETE** | **거부**(board.delete_forbidden 403 — 삭제는 관할 팀장·관리자 전용) |

### ③ 권한 상승·컬럼 가드

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| T-14 | 일반 사용자가 자기 profiles.is_admin을 true로 UPDATE | **거부(profiles_admin_guard → team.not_admin 403). 최상위 방어** |
| T-15 | 관리자가 시스템의 마지막 관리자를 해제 | 거부(profiles_last_admin_guard → team.last_admin_protected 409) |
| T-16 | 비관리자가 team_members INSERT·UPDATE·DELETE(역할 위변조) | 거부 |
| T-17 | 비관리자가 categories·app_settings 쓰기 | 거부 |
| T-18 | 누구든 app_settings INSERT·DELETE | 거부(정책 없음 — 행이 사라지면 등급·상한이 판정 불능) |
| T-19 | 팀원이 팀 태스크의 difficulty·estimated_minutes·user_id·team_id·**start_date·due_date** 변경 | 거부(tasks_column_guard → team.field_locked 403 — 잠금 컬럼 **6종**). 개인 태스크는 자유 편집이며, 세션 생성 경로로는 **생성자 본인 담당인 것만** 개인 태스크가 된다(T-20c) |
| T-19b | **팀원이 set_task_dates RPC로 자기 담당 팀 태스크의 기간 조정** | **거부**(team.field_locked 403). RPC가 invoker라 UPDATE가 가드를 그대로 통과해야 하며 **RPC에 별도 권한 분기가 없다** |
| T-19c | 팀장이 팀원 담당 팀 태스크의 start_date·due_date 변경 | 허용(OLD.team_id의 리더다) |
| T-20 | **팀원이 tasks INSERT**(팀 태스크·개인 태스크 모두) | **거부**(board.create_forbidden 403 — tasks_insert가 리더·admin 단일 분기라 팀원은 is_my_member가 자기 자신에 대해서도 거짓이다) |
| T-20b | 팀장이 자기 리딩 팀 밖 팀 id로 tasks INSERT | 거부(tasks_insert의 team_id ∈ led_team_ids() 검증) |
| T-20c | **팀장·관리자가 team_id 없이 타인을 담당자로 지정해 tasks INSERT** | **거부**(team.assignment_requires_team 422 — tasks_insert의 네 번째 조건. 개인 태스크는 user_id = auth.uid()일 때만 통과한다) |
| T-20d | 팀장·관리자가 **자기 담당** 개인 태스크(team_id NULL) INSERT | 허용 — 본인 담당이라 네 번째 조건을 통과한다. 이 경로가 열려 있어야 컬럼 가드 1항의 "개인 태스크는 소유자 자유 편집"이 자기 채점이 아니게 된다 |
| T-20e | **인수인계(service role)로 팀장의 개인 태스크를 팀원 승계자에게 이관 시도** | **대상에서 제외돼 이관되지 않는다**(REQ-AUTH-20 · D-18). 인수인계는 team_id IS NOT NULL인 팀 태스크만 옮긴다 — service role 경로라 tasks_insert도 컬럼 가드도 발화하지 않으므로, 정책에 조건을 더하는 대신 **그 경로가 집어 오는 대상을 좁혀** 닫는다. 이관된 팀 태스크는 team_id가 있어 가드가 정상 발화한다(T-19) |
| T-21 | 두 팀을 리딩하는 팀장이 T1 태스크를 T2 소속 팀원에게 할당 | 거부(tasks_column_guard의 담당자 팀 소속 검증 → team.not_member 403) |
| T-22 | 확정된 timesheets의 data·period UPDATE | 거부(컬럼 가드) |

### ④ 감사·이력 무결성

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| T-23 | 사용자가 team_access_logs에 직접 INSERT(감사 위조) | 거부(정책 없음 → definer 집계 함수만) |
| T-24 | **열람자가 자기 team_access_logs 행 SELECT** | **0행** — SELECT는 열람 **대상**에게만 열린다(관리자는 예외) |
| T-25 | 팀원이 my_access_history()로 자기 피열람 이력 조회 | 허용. 이 호출은 감사 행을 남기지 않는다 |
| T-26 | 사용자가 task_activities에 직접 INSERT·UPDATE·DELETE | 거부(정책 없음 → definer 트리거만) |
| T-27 | 팀장이 자기 자신을 포함한 팀 집계 열람 | 자기 행은 감사에 기록되지 않는다 |

### ⑤ 효율 함수 경로

| # | 시나리오 | 기대 결과 |
|:-:|----------|----------|
| T-28 | 세션에서 타인 대상 효율 조회 시도 | **호출 불가** — public.calc_efficiency에 대상 지정 인자가 없다 |
| T-29 | 세션이 private.calc_efficiency_core 직접 호출 | 거부(authenticated execute 권한 revoke) |
| T-30 | 팀장이 관할 밖 사용자로 member_summary 호출 | team.not_leader(403) |
| T-31 | 팀장이 관할 팀원으로 member_summary 호출 | 집계 반환 + 감사 행 1행 |
| T-32 | 팀장이 관할 팀원의 태스크로 member_task_entries 호출 | 슬롯 단위 내역 반환(memo 컬럼 없음) + 감사 행 1행 |
| T-33 | 담당자 본인이 자기 태스크로 member_task_entries 호출 | 내역 반환. **감사 행을 남기지 않는다**(열람자 = 대상) |

---

## 재검증 원칙

- **정책을 추가·수정할 때마다 ①을 재실행한다.** 읽기 확장을 하나 더 여는 변경이 실수로 work_logs를 포함하면 열람 경계가 조용히 무너진다.
- 확장 정책 적용 후에는 **소유자 격리 검증(교차 계정 10항)을 전량 재실행**한다 — 정책 교체 과정의 회귀를 확인해야 한다.
- 마이그레이션 검수에서 **work_logs·work_log_entries의 정책이 소유자 4개씩이고 헬퍼 호출이 하나도 없음**을 정책 표현식 문자열로 확인한다 — 문서가 아니라 스키마가 운영을 결정하기 때문이다.

---

## 알려진 한계 (등재)

| 한계 | 내용 | 왜 남기는가 |
|------|------|------------|
| 읽기 확장 4종의 원시 SELECT는 감사에 잡히지 않는다 | 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없다 | DB가 가로챌 수 없는 구조적 한계다. 팀원 데이터를 보는 화면을 definer 집계 경유로 설계해 완화한다 |
| 보관된 카테고리로의 직접 INSERT | 보관은 행 삭제가 아니라 FK로 표현할 수 없다 | RPC 경로에서는 거부되지만 직접 INSERT는 통과한다 |

---

## 관련 문서

- 정책 표현식 전수(정본) → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 헬퍼·트리거·팀 집계 정의 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 접근 모델 아키텍처 → [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md)
- 팀 RBAC 보안 논증·열람 결정 → [07_team_rbac.md](./07_team_rbac.md)
- 위협모델·검증 게이트 → [06_threat_model.md](./06_threat_model.md)
