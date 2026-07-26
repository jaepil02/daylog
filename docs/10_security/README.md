# 10_security — 보안 설계

> **대상**: DayLog — 인증·인가 · RLS 소유자 격리 · 시크릿·키 · LLM 보안 · 메일 보안 · 위협모델 · 팀 RBAC의 정본
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · D-02 · D-03 · D-04 · D-12 · 12절 하지 말 것) · [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)(ADR-11~15·20·21) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../../reference/docs/10_security/README.md](../../reference/docs/10_security/README.md)(형식 정본)

본 폴더는 DayLog의 보안 정본이다. **기본 소유 + 명시 확장** 접근 모델 · 서버 경유 LLM · 본인 고정 메일 관점에서 인증·인가(쿠키 세션 + 역할 축 + 초대 발급·비활성화), RLS 소유자 격리와 우회 방지, 시크릿·키 관리, LLM 보안, 메일 보안, 팀 RBAC(definer 헬퍼·컬럼 가드·열람 결정), 위협모델(보호 자산·위협과 통제·잔여 위험·검증 게이트)을 한곳에 모은다.

모든 통제는 **DB 계층 격리**(RLS + private security definer 헬퍼 + BEFORE UPDATE 컬럼 가드)를 최종 방어로 전제한다. 예외는 service role을 쓰는 계정 관리 경로 하나이며, 그 경로에서는 **진입 시점의 세션 admin 판정이 마지막 계층**이다. 스키마 정의는 [05_database](../05_database/README.md)에 있고 본 폴더는 그 자산을 보안 관점에서 강제 규약으로 묶는다.

---

## 폴더 목차

| 파일 | 내용 |
|------|------|
| [01_authn_authz.md](./01_authn_authz.md) | 쿠키 세션 · 초대 발급 체계 · 최초 로그인 절차 · 비활성화(ban) · 보호 라우트 · 역할 가드 · /api/admin 가드 · 인증 에러 |
| [02_rls_owner_isolation.md](./02_rls_owner_isolation.md) | **22테이블** 정책 요약 · append-only 정책 · **교차 계정·교차 팀 차단 검증 절차** |
| [03_secrets_keys.md](./03_secrets_keys.md) | env 목록과 클라이언트 노출 구분 · service role 사용 지점 최소화 · 빌드 산출물 키 미포함 검증 · .env.example |
| [04_llm_security.md](./04_llm_security.md) | 프롬프트 인젝션 · 1일 상한 서버 강제 · 비용 · 모델명 env 분리 |
| [05_mail_security.md](./05_mail_security.md) | 수신자 본인 고정 근거 · 발송량 상한 이원 · 본문 정보 범위 · 발송 인증 |
| [06_threat_model.md](./06_threat_model.md) | 보호 자산 · 위협과 통제 · **잔여 위험** · OWASP 적용 · 검증 게이트 |
| [07_team_rbac.md](./07_team_rbac.md) | 역할 계층·인가 지점 · definer 헬퍼 보안 논증 · **효율 3계층** · 컬럼 가드 · 마지막 관리자 보호 · **팀원 기록 열람 결정의 프레이밍** |

---

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | **150개** (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | **12개** |
| 기능 접두사 | **14종** + 화면 코드 전용 ADMIN |
| 화면 | **22본** + 메일 리포트는 SET-MAIN 내 섹션 |
| 테이블 | **22개** + Supabase 관리 auth.users |
| enum | **10종** |
| 에러 코드 | **72종 · 13도메인** (정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| Storage 버킷 | **2종** — avatars(공개 읽기) · task-files(비공개 · 서명 URL 60초) |
| 인증 | 쿠키 세션(@supabase/ssr · HttpOnly·Secure). **계정 생성은 관리자 초대 발급 단일 경로**이며 자기 회원가입을 두지 않는다. 공개 경로는 /login · /invite · /forgot-password · /reset-password **4개** |
| 격리 | 기본은 소유자 본인(auth.uid()), 확장은 명시 정책으로만 — 전 **22테이블** RLS · **정책 62개** · 착수 시점부터 활성 |
| 읽기 확장 | **4종** — tasks · leaves · notification_settings · daily_work_schedules. **work_logs·work_log_entries는 확장하지 않는다** |
| 역할 | **하이브리드** — LEADER·MEMBER는 team_members.role 팀별 부여, **관리자는 profiles.is_admin 전역 컬럼**이며 열람 범위가 전사다. user_role enum에 ADMIN 값을 두지 않는다 |
| 헬퍼 | **5종** — led_team_ids · my_team_ids · is_admin · is_my_member · shares_team (전부 private 스키마 · definer · search_path 고정 · anon grant 배제) |
| RPC | **14종** — security invoker 고정이며 definer 예외는 **reassign_task 하나**다 |
| definer 전수 | **16종** — 헬퍼 5 + 산출 코어 1(calc_efficiency_core) + 팀 집계 4 + 트리거 5(tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard · team_members_cleanup · task_activity_log) + RPC 1(reassign_task). **컬럼 가드는 전부 invoker** |

---

## 보안 핵심 원칙

1. **DB 계층 격리가 최종 방어다.** 소유자 격리를 애플리케이션 코드가 아니라 RLS로 강제한다. 브라우저가 테이블에 직접 쓰는 경로가 있으므로(하이브리드 데이터 접근) 애플리케이션 검증에 기대는 무결성은 성립하지 않는다. 프록시·화면 가드는 유도·사용성 보조다.
2. **개발 착수 시점부터 RLS를 활성화한다.** RLS 비활성 개발은 금지 항목이다. 테이블 생성 배치 직후 헬퍼·정책·트리거를 단일 배치로 이어 적용하고 그 사이에 트래픽을 받지 않는다.
3. **접근 제어 = 기본 소유 + 명시 확장.** 협업을 위해 소유 축을 푸는 것이 아니라 **읽기 확장을 정책에 하나씩 등재**한다(4종). 쓰기는 원칙적으로 본인이며 예외는 tasks(**생성·삭제·할당·수정 전부 팀장·관리자** — 팀원에게 생성·삭제 경로가 없다)·task_issues(해결 처리·처리 내용 기록)·task_comments·task_attachments(대상 태스크 가시성 상속 — 첨부 등록은 팀장·관리자)·team_members·teams·categories·app_settings·timesheets·profiles로 한정한다. 역할 판정은 private definer 헬퍼 5종만 쓰고, RLS가 표현하지 못하는 컬럼 권한은 BEFORE UPDATE 가드가 강제한다.
4. **업무 기록의 메모는 조직에 흐르지 않는다.** 이것은 "좁게 조회한다"는 규약이 아니라 **유출을 표현할 수 없게 만든 구조**이며, 강제 지점이 **5개**다 — ① work_logs·work_log_entries에 팀 확장 정책을 **만들지 않는다** ② 팀 집계 함수의 **반환 타입에 memo가 없다** ③ **타임시트 jsonb 스냅샷에 memo를 담지 않는다** ④ **산출 코어의 execute를 revoke**하고 공개 래퍼에 대상 인자를 두지 않는다 ⑤ **화면·API 조회 경로를 반환 타입으로 분리**해 타인 태스크 화면이 본인용 조회를 재사용하지 못하게 한다. **넷이 아니라 다섯이며 하나만 깨져도 경로가 열린다.** 관리자의 전사 권한도 여기에는 미치지 않는다 — 관리자에게 열리는 것은 집계이고 기록 원문은 아니다(ADR-14).
5. **잘못된 호출은 검증이 아니라 시그니처로 막는다.** 효율 산식은 private definer 코어 · 본인 전용 definer 래퍼 · 팀 definer 집계 **3계층**이며, 공개 래퍼에는 대상 지정 인자가 없다. invoker로 타인을 조회하면 에러가 아니라 **0으로 채워진 성분**이 나오고 화면이 그것을 정상값으로 표시하기 때문이다 — 조용히 틀린 값보다 호출 불가가 낫다(ADR-11).
6. **전역 권한은 단일 컬럼이므로 양방향으로 잠근다.** 관리자 판정이 profiles.is_admin 한 컬럼에 모이고 그 테이블은 본인 UPDATE가 열려 있다. **profiles_admin_guard가 승격을, profiles_last_admin_guard가 마지막 관리자의 강등을** 막는다. 승격 가드가 없으면 전 사용자가 관리자가 되어 이 문서의 나머지 원칙이 동시에 무의미해진다.
7. **사전 통제가 약한 곳에는 사후 통제를 둔다.** 관리자의 열람 범위가 전사이므로 **team_access_logs가 유일한 사후 통제**다. 감사 행을 만들 수 있는 경로가 definer 집계 함수뿐이라 열람과 기록이 같은 트랜잭션에 묶이고, 사용자는 설정 화면에서 자기 피열람 이력을 조회한다(ADR-15).
8. **상한과 이력은 불변이다.** LLM 1일 상한과 메일 발송량 상한은 append-only 이력(ai_usage_logs · mail_logs) 기준으로 서버가 강제한다. 두 이력과 task_activities · team_access_logs는 UPDATE·DELETE 정책 없이 위·변조를 차단한다.
9. **서버 전용 민감 로직은 서버에만 둔다.** LLM 호출·메일 발송·집계·계정 관리는 서버 경로다. LLM 키·service role 키는 클라이언트 번들에 포함하지 않는다. **service role 경로에는 RLS가 없으므로 진입 시점의 세션 관리자 판정이 유일한 방어선**이며, 판정을 통과한 뒤에만 service role 클라이언트를 만든다.
10. **남는 위험은 감추지 않고 등재한다.** 관리자 계정 탈취 시 **전사 집계** 노출(기록 원문은 관리자에게도 닫힘) · 전역 권한의 단일 컬럼화 · 읽기 확장 4종의 원시 조회가 감사에 잡히지 않는 것 · 초대 링크의 자격증명성 · 인수인계 흔적 부재 · 비활성화 잔존 세션 · **팀원 개인 태스크의 수용된 노출** · **is_my_member의 단일 실패 지점성** · **감사 컬럼 가드와 참조 무결성 액션의 상호작용** 등 **17건**은 통제로 제거되지 않는 **잔여 위험**이다. 각각 완화 수단과 재검토 조건을 함께 적는다([06_threat_model.md](./06_threat_model.md)).

---

## 금지 6항과 통제 대응

| # | 금지 | 통제 | 정본 |
|:-:|------|------|------|
| 1 | 클라이언트 번들에 LLM API 키 노출 | 호출은 Route Handler 전용 · 접두 없는 서버 변수 · 빌드 산출물 스캔 | [03_secrets_keys.md](./03_secrets_keys.md) · [04_llm_security.md](./04_llm_security.md) |
| 2 | Supabase service role 키 노출 | 서버 전용 변수 · 클라이언트 모듈 분리 · 사용 지점 3계열로 한정 | [03_secrets_keys.md](./03_secrets_keys.md) |
| 3 | RLS 비활성 상태 개발 | 착수 시점 활성 · 헬퍼→정책→트리거 단일 배치 · 적용 후 검수 8항 | [02_rls_owner_isolation.md](./02_rls_owner_isolation.md) |
| 4 | LLM 응답을 JSON.parse로 파싱 | 구조화 출력(Zod) 전용 · 파싱 경로 미존재 | [04_llm_security.md](./04_llm_security.md) |
| 5 | 코드에 LLM 모델명 하드코딩 | 프로바이더·모델 env 분리 · 사용 모델을 행에 저장 | [04_llm_security.md](./04_llm_security.md) |
| 6 | 상한 없는 LLM 노출 | claim_ai_usage 원자 선점 · append-only 원장 · 생성 전 판정 | [04_llm_security.md](./04_llm_security.md) |

---

## 관련 문서

- 아키텍처 정본 → [../04_architecture/README.md](../04_architecture/README.md)
- 기술결정(ADR) → [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)
- 정책 표현식 전수 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·트리거·RPC → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스(요약 뷰) → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 에러 코드 전수 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
