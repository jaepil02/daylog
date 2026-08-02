# 10_security — 보안 설계

> **대상**: DayLog — 인증·인가 · RLS 소유자 격리 · 시크릿·키 · LLM 보안 · 메일 보안 · 위협모델 · 팀 RBAC의 정본
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 2026-08-01 라이브 실측(db_facts·app_facts)으로 전 절 수치 정합(테이블23·RLS66+3·트리거가드9종·에러코드56종·12네임스페이스 등)
> **원천**: db_migration/*.sql 51파일 · daylog/src 전수 · .omc/handoffs/asbuilt/{db_facts,app_facts,db_verify_20260801}.md(라이브 pg_policies·pg_proc.proacl·get_advisors(security) 실측 2026-08-01)

본 폴더는 DayLog의 보안 정본이다. **기본 소유 + 명시 확장** 접근 모델 · 서버 경유 LLM · 본인 고정 메일 · 인앱 알림 단일 채널 관점에서 인증·인가, RLS 소유자 격리와 우회 방지, 시크릿·키 관리, LLM 보안, 메일 보안, 팀 RBAC(헬퍼·컬럼 가드·열람 결정·감사), 위협모델(보호 자산·위협과 통제·잔여 위험·검증 절차)을 한곳에 모은다.

모든 통제는 **DB 계층 격리**(RLS 88정책+storage 3 + private definer 헬퍼 12종 + BEFORE 트리거 가드 14종)를 최종 방어로 전제한다. 예외는 service role을 쓰는 관리·크론 경로이며, 그곳에서는 **진입 시점의 가드가 마지막 계층**이다. 스키마 정의는 [../05_database/README.md](../05_database/README.md)에 있고 본 폴더는 그 자산을 보안 관점의 강제 규약으로 묶는다.

---

## 폴더 목차

| 파일 | 내용 |
|------|------|
| [01_authn_authz.md](./01_authn_authz.md) | 쿠키 세션 · 계정 열거 방지 · 초대 발급·생애주기 · **가드 3계층**(프록시 → Route Handler → RLS) · 역할 기반 인가(리더·팀원 차단은 /dashboard 리다이렉트) · 인증 에러 |
| [02_rls_owner_isolation.md](./02_rls_owner_isolation.md) | 정책 public 66 + storage 3 요약 · 업무 기록 비확장 · task_links 4정책 · 쓰기 봉인 목록 · 감사 3함수 · 교차 계정/교차 팀 검증 절차 · 알려진 한계 |
| [03_secrets_keys.md](./03_secrets_keys.md) | 환경변수 13종 노출 구분(LLM_PROVIDER 코드 미사용) · service role 사용처 한정 · 크론 시크릿 fail-closed · 빌드 산출물 검증 |
| [04_llm_security.md](./04_llm_security.md) | 키 서버 전용 · 구조화 출력 · 상한 원자 강제 · 모델명 분리 · **인젝션 방어 실태와 한계** |
| [05_mail_security.md](./05_mail_security.md) | 수신자 본인 고정 · 상한 2축 · 본문 범위 · SMTP 자격 · 원장 봉인과 멱등 |
| [06_threat_model.md](./06_threat_model.md) | 보호 자산 10 · 주요 위협과 통제 25 · 도메인별 특이 위협 · **잔여 위험 11**(팀 개요 함수 anon EXECUTE는 해소 확인) · OWASP 적용 · 검증 절차 18 |
| [07_team_rbac.md](./07_team_rbac.md) | 역할 계층 · 헬퍼 보안 논증 · 효율 3계층(v6) · **컬럼 가드 9종(0650 팀원 상태 전용 가드)** · 자기 신고 축의 근거 · 마지막 관리자 보호 · **팀원 기록 열람 결정** · 감사 로그 |

---

## 고정 기준 (전 문서 공통)

전역 고정 기준의 정본은 [../README.md](../README.md)다. 본 폴더가 자주 인용하는 값은 다음과 같다.

| 항목 | 값 |
|------|-----|
| 테이블·RLS | 23테이블 전부 활성(FORCE 0) · 정책 **public 66**(S23·I17·U16·D10) + storage.objects **3**(전부 task-files) |
| 판정 보조 | private definer 헬퍼 **5종** · BEFORE 트리거 가드 **9종**(task_links_guard 포함) · security definer **29종**(public 21 + private 8) |
| 컬럼 잠금 | tasks **9컬럼**(difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id, 0650에서 5→9 확대). team_id 변경은 admin 전용. **MEMBER의 실질 편집은 status(+sort_key) 하나뿐** |
| 역할 | 3단계 — ADMIN(profiles.is_admin 전역) ⊃ LEADER ⊃ MEMBER(team_members.role 팀별). user_role enum에 ADMIN 없음 |
| 공개 경로 | **4개** — /login · /invite · /forgot-password · /reset-password |
| service role 표면 | Route Handler 전용 — 계정 관리 · 메일 원장·전역 합산 · 크론(단 /api/admin/teams·handover는 세션만으로 처리) |
| 상한 | AI 20회/일 · 메일 개인 5 · 메일 전역 500건/일(전부 DB 함수 폴백이 실효값) |
| 에러 코드 | **61종 · 13네임스페이스**(DB RAISE 전용 2종 efficiency.invalid_period · board.link_cross_project 포함) — 정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) |
| 감사 | team_access_logs — 기록 경로는 팀 집계 definer **3종**뿐 |
| 알림 | notifications에 **INSERT 정책 없음** · 사용자 갱신 가능 컬럼 2종(read_at·snooze_until) |
| Storage | 정본 **1버킷**(task-files, 정책 3). avatars는 0640에서 카탈로그 삭제, task-attachments는 코드 미사용 잔재 |

---

## 보안 핵심 원칙

1. **판정은 DB가 한다.** 브라우저 write 경로가 존재하므로 애플리케이션 검증을 통제로 삼지 않는다.
2. **유출은 좁히지 말고 표현 불가능하게 만든다.** 정책 부재 · 반환 타입 · 함수 시그니처가 강제 지점이다.
3. **정책이 없는 명령은 기본 거부다.** 만들지 않은 정책은 누락이 아니라 방어다.
4. **원장은 세션이 쓰지 못한다.** 감사·상한·이력·알림의 기록 경로를 definer 또는 service role로 단일화한다.
5. **미설정은 통과가 아니라 거부다.** 시크릿 부재·역할 조회 실패·팀 미배정은 전부 불통과다.
6. **우회 권한은 짧게 쥔다.** service role은 라우트가 필요한 시점에 만들고 사용처를 열거해 관리한다.
7. **사후 통제를 명시한다.** 사전에 좁힐 수 없는 관리자 전사 열람은 감사 로그가 받는다.
8. **잔여 위험을 숨기지 않는다.** 실측으로 드러난 권한 잔존·형상 어긋남을 등재하고 추적한다.

---

## 금지 6항과 통제 대응

| 금지 | 대응 |
|------|------|
| 클라이언트 번들에 LLM API 키 노출 | 서버 전용 환경변수 + Route Handler 단독 호출 |
| Supabase service role 키 노출 | 서버 전용 모듈(클라이언트 지시자 없음) + 키 부재 시 생성 예외 |
| RLS 비활성 상태 개발 | 23/23 활성(FORCE는 0). 새 테이블은 정책보다 활성이 먼저다 |
| LLM 응답을 JSON.parse로 파싱 | 구조화 출력 — 파싱 경로 부재 |
| 코드에 LLM 모델명 하드코딩 | 환경변수 분리(GA 폴백 상수만 안전망) |
| 호출 상한 없는 LLM 노출 | 상한 RPC 원자 강제 + 캐시 우선 |

여기에 이 프로젝트 고유의 금지가 하나 더 있다 — **팀장·관리자에게 팀원 업무 기록의 메모 원문을 여는 서술과 구현을 두지 않는다.** 팀 열람은 memo를 반환하지 않는 definer 집계만 통한다.

---

## 관련 문서

- 접근 모델 아키텍처 → [../04_architecture/03_rls_owner_isolation.md](../04_architecture/03_rls_owner_isolation.md)
- 인증·세션 흐름 → [../04_architecture/02_authn_session.md](../04_architecture/02_authn_session.md)
- 기술결정(ADR) → [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)
- 정책·함수 정본 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 전역 고정 기준 → [../README.md](../README.md)
