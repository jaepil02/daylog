# 04_architecture — 시스템 아키텍처

> **대상**: DayLog — 시스템 구조 · 인증/세션 · RLS 접근 모델 · 데이터 흐름 · 시간/스케줄링 · LLM · 메일 · 배포 · 기술결정(ADR) · Realtime/Storage의 정본
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 테이블 23·RLS 66+3·함수 49·트리거 39·RPC 19·realtime 3·버킷 1·효율 v6 3축으로 고정 기준을 실측에 맞추고 ADR 총수를 43으로 갱신했다
> **원천**: daylog/src 전수 · db_migration/*.sql 51파일 · daylog/vercel.json · daylog/next.config.ts · 라이브 Supabase 실측(2026-08-01)

DayLog의 **전체 시스템 구조와 설계 원칙**을 담는 폴더다. **Next.js 16.2**(App Router) 단일 앱이 Vercel에서 실행되고 Supabase(PostgreSQL 17.6 · Auth · RLS · Realtime · Storage)가 데이터·인증·실시간·파일을 담당하며, Claude·네이버 SMTP·공휴일 API가 요약·메일·공휴일을 담당한다.

**쿠키 세션 + 초대 기반 계정 발급 + fail-closed 라우트 가드** · **전 30테이블 RLS(기본 소유 + 명시 확장)** · **하이브리드 데이터 접근(조회 select · 변이 write+RPC 29 · Route Handler 16)** · **UTC 저장·사용자 시간대 표시** · **서버 경유 LLM** · **Node 런타임 메일** · **인앱 알림 단일 채널** · **기술결정 ADR-01~43** 을 하나의 청사진으로 묶는다.

---

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_system_architecture.md](./01_system_architecture.md) | 컴포넌트 구성·다이어그램 · 계층 책임 · 핵심 설계 원칙 · 횡단 관심사 · 범위 경계 |
| [02_authn_session.md](./02_authn_session.md) | 쿠키 세션 · 서버 경유 로그인 · 초대 발급·수락 · 비밀번호 재설정 · 프록시 판정 순서 · 역할 가드 · 비활성화 · service role 표면 |
| [03_rls_owner_isolation.md](./03_rls_owner_isolation.md) | 정책 66개의 접근 모델 · 읽기 확장 4종 · 기록 비확장 · 쓰기 예외 · private 헬퍼 5종 · 트리거 가드 9종 · storage 정책 3개 |
| [04_request_data_flow.md](./04_request_data_flow.md) | 조회 흐름·쿼리 키 규약 · RPC 29종 · 에러 정제 계층 · 낙관적 갱신과 무효화 · 팀 집계 열람 · Route Handler 16본 · 실시간 반영 |
| [05_time_and_scheduling.md](./05_time_and_scheduling.md) | UTC 저장·시간대 표시 · 입력 격자 3종 · 시간 2축 · 날짜 경계 · 효율 분모 단일 정본과 복제 · 자율출근제 · 크론 4종 |
| [06_llm_pipeline.md](./06_llm_pipeline.md) | 생성 파이프라인 12단 · 캐시 · 상한 원자 소모 · 모델 폴백 · 구조화 출력 · 인젝션 방어 실태 |
| [07_mail_pipeline.md](./07_mail_pipeline.md) | 발송 경로 3종 · 상한 2축 · 멱등 축 · 리마인더 판정 · 본문 범위 · 공휴일 동기화 |
| [08_deployment_topology.md](./08_deployment_topology.md) | 배포 다이어그램 · 런타임 규약 · 크론 인증 · 환경변수 14종 · Storage/Realtime 프로비저닝 · 마이그레이션 형상 관리 · 배포 체크리스트 |
| [09_decision_records.md](./09_decision_records.md) | **기술결정 ADR-01~43**(채번 유일 정본) |
| [10_realtime_storage.md](./10_realtime_storage.md) | Realtime 등재 3종·채널 규약 · Storage 버킷 2종 · 첨부·산출물 업로드/다운로드 흐름 |

---

## 고정 기준 (전 문서 공통)

전역 고정 기준의 정본은 [../README.md](../README.md)다. 본 폴더가 특히 자주 인용하는 값은 다음과 같다.

| 항목 | 값 |
|------|-----|
| 스택 | Next.js 16.2 · React 19.2 · Tailwind v4 · @supabase/ssr · TanStack Query 5 · ai SDK + @ai-sdk/anthropic(Claude) · dhtmlx 간트 · nodemailer · reactCompiler · proxy.ts |
| 테이블·정책 | 테이블 **23** + auth.users · RLS 정책 public **66**(+storage.objects **3**) |
| 함수 | **49**(public 40 + private 9) · **security definer 29** · 트리거 **39** |
| 앱 표면 | Route Handler **16본** · 앱 호출 RPC **29종** · 화면 26본 |
| enum·마이그레이션 | enum **11종 · 라벨 42** · 마이그레이션 파일 **51**(적용 **58**버전) |
| Realtime·Storage | 등재 **3종**(tasks · notifications · task_links) · 버킷 **1종**(task-files 비공개) |
| 크론 | Vercel 크론 4종. pg_cron·Edge Function 미사용 |
| 환경변수 | 코드가 읽는 것 **14종** — NEXT_PUBLIC_ 접두 4종만 클라이언트 노출 |
| 효율 산식 | **v6** — 3축 45(납기 준수율)/30(기록 충실도)/25(이행 난이도 비중) · 난이도 가중 · 표본 4 미만 게이트 · 컷오프 85/70/55 |
| 에러 코드 | **61종 · 13네임스페이스**(앱 소스 전수 59 + DB RAISE 전용 2) — 정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) |
| **ADR** | **43건**(ADR-01~43 · 결번 없음) — 정본 [09_decision_records.md](./09_decision_records.md) |

---

## 아키텍처 불변식 (구조로 강제)

| 불변식 | 강제 지점 |
|--------|-----------|
| 애플리케이션은 판정하지 않고 표현한다 | RLS 88정책 · 트리거 가드 14종 · definer 함수 47종 |
| 업무 기록은 팀으로 확장되지 않는다 | work_logs·work_log_entries에 확장 정책 부재 · 팀 집계 반환 타입에 memo 없음 |
| 팀원 집계 열람은 감사 없이 일어나지 않는다 | 감사 기록 경로가 definer 집계 3종뿐 |
| 효율 산식·분모의 정의처는 하나다 | private 코어 단일 정의 + 크론 경로 복제의 동반 갱신 규약 |
| 상한은 앱이 아니라 DB가 강제한다 | AI·메일 상한을 RPC가 원자 판정 |
| 알림은 세션이 만들 수 없다 | notifications에 INSERT 정책 부재 · 진입점 definer 단일화 |
| 시각은 UTC로 저장하고 사용자 시간대로 판정한다 | timestamptz + 30분 그리드 CHECK + UNIQUE |
| 태스크는 반드시 팀에 속한다 | tasks.team_id NOT NULL + 생성 정책 팀 조건 + 컬럼 가드 |
| 의존관계 링크는 팀 경계를 넘지도 순환하지도 않는다 | task_links_guard(definer) BEFORE 트리거 + UNIQUE·CHECK + RLS 4정책 |
| 팀원이 바꿀 수 있는 태스크 필드는 상태 하나다 | tasks_column_guard 잠금 컬럼 9(sort_key만 의도적 비잠금) |
| 클라이언트 번들에 서버 시크릿이 없다 | NEXT_PUBLIC_ 접두 규약 · service role은 Route Handler 전용 |

---

## 관련 문서

- 문서 지도·전역 고정 기준 → [../README.md](../README.md)
- 스키마 정본 → [../05_database/README.md](../05_database/README.md)
- API 정본 → [../06_api/README.md](../06_api/README.md)
- 보안 정본 → [../10_security/README.md](../10_security/README.md)
- 기술 스택 → [../08_tech_stack/README.md](../08_tech_stack/README.md)
- 용어·에러·ID 규약 → [../09_glossary/README.md](../09_glossary/README.md)
