# 04_architecture — 시스템 아키텍처

> **대상**: DayLog — 시스템 구조·세션·RLS·데이터 흐름·시간·LLM·메일·배포·기술결정(ADR)·Realtime/Storage의 정본
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 기능 150 · 테이블 22 · 정책 62 · 에러 71종 · Storage 버킷 2종 · ADR 27건 반영(ADR-27)
> **개정일**: 2026-07-26 — 슬롯 다중 기록을 동시 진행 2축(투입 분·점유 분)으로, 효율 산식을 6축으로 교체하고 ADR 28건으로 갱신(ADR-28 · D-17)
> **개정일**: 2026-07-26 — 효율 성분 입력 컬럼의 잠금을 6컬럼으로 넓히고 타인 배정 태스크에 팀을 필수화. 에러 72종 · ADR 29건으로 갱신(ADR-29 · D-18)
> **개정일**: 2026-07-26 — 실행 의미론 충돌 2건 해소. 효율 래퍼를 definer로 승격(**definer 17종**)하고 PROMOTED_FROM_ISSUE 기록을 트리거로 일원화. **ADR 30건**으로 갱신(ADR-30 · D-19)
> **원천**: .omc/handoffs/design_contract.md(확정 의사결정 15건 · 7절 접근 모델 · 10절 기술 스택) · [../05_database/README.md](../05_database/README.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) · [../../reference/docs/04_architecture/README.md](../../reference/docs/04_architecture/README.md)(형식 정본)

DayLog의 **전체 시스템 구조와 설계 원칙**을 정의하는 폴더다. **Next.js 16.2**(App Router) 클라이언트가 Vercel에서 실행되고 Supabase(PostgreSQL 17 · Auth · RLS · Realtime · Storage)가 데이터·인증·실시간·파일을, 외부 LLM 프로바이더와 네이버 SMTP와 공공 특일 정보가 요약·메일·공휴일을 담당한다. **@supabase/ssr 쿠키 세션 + 초대 기반 계정 발급 + 역할 라우트 가드** · **전 22테이블 RLS(기본 소유 + 명시 확장)** · **하이브리드 데이터 접근(조회 select · 변이 write + RPC · 서버 파이프라인 Route Handler)** · **UTC 저장·사용자 시간대 표시** · **서버 경유 LLM** · **Node 런타임 메일** · **핵심 기술결정(ADR-01~29)** 을 하나의 청사진으로 묶는다.

스키마 세부는 [05_database](../05_database/README.md), 위협모델·보안 논증은 [10_security](../10_security/README.md)를 가리킨다(정의 중복 금지). 본 문서군은 **구현 착수 전 설계 정본**이므로 전 문서를 설계 시제로 쓴다.

---

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_system_architecture.md](./01_system_architecture.md) | 전체 구조·컴포넌트 다이어그램·계층 책임·핵심 설계 원칙·횡단 관심사 |
| [02_authn_session.md](./02_authn_session.md) | @supabase/ssr 쿠키 세션·계정 발급(초대)·초대 수락·최초 로그인 확인·보호 라우트 프록시·역할 가드·비활성화 세션·service role 표면 |
| [03_rls_owner_isolation.md](./03_rls_owner_isolation.md) | 기본 소유(auth.uid()) + 명시 확장 4종·기록 비확장(D-04)·private 헬퍼 5종·컬럼 가드·착수 시점 RLS 활성·교차 계정/교차 팀 검증 |
| [04_request_data_flow.md](./04_request_data_flow.md) | 조회(select)·변이(write + RPC 14종)·캐시 무효화·서버 전용 파이프라인(LLM·메일·크론·계정 관리)·팀 집계 열람 흐름 |
| [05_time_and_scheduling.md](./05_time_and_scheduling.md) | UTC 저장·사용자 시간대 표시(단일 기준)·30분 경계 감지·누락 큐·효율 분모 단일 정본·크론 3종 분리 등록 |
| [06_llm_pipeline.md](./06_llm_pipeline.md) | 서버 경유 → 상한 원자 선점 → 구조화 출력 → 캐시 → 이력 기록·인젝션 방어·프로바이더 교체 |
| [07_mail_pipeline.md](./07_mail_pipeline.md) | 네이버 SMTP + Nodemailer·Node 런타임 고정·await 유실 방지·발송량 상한 이원·정기/온디맨드/리마인더 경로 |
| [08_deployment_topology.md](./08_deployment_topology.md) | Vercel·Supabase 배포 구성·크론 등록·Storage/Realtime 토폴로지·환경변수 노출 구분·마이그레이션 형상 관리 |
| [09_decision_records.md](./09_decision_records.md) | 핵심 기술결정 **ADR-01~29**(채번 정본) — 스택·데이터 접근·슬롯 모델·효율 3계층·하이브리드 admin·팀 열람·감사·계정 발급·자율출근제·크론·라우트·감사 FK의 RI 예외·태스크 생성 권한 축소와 협업 표면 신설·동시 진행 2축과 효율 v4 6축·**효율 성분 입력 컬럼의 잠금 확대** |
| [10_realtime_storage.md](./10_realtime_storage.md) | Realtime 채널(팀 동기화 한정)·RLS 적용 구독·재연결 + Storage **버킷 2종**(avatars · task-files)·경로 규약·업로드/다운로드 흐름 |

---

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 기능 | **150개** — P0 62 · P1 70 · P2 18 (정본 [../02_features/README.md](../02_features/README.md)) |
| 문서 도메인 | **12개** — 01 인증·계정 발급·온보딩(AUTH·ONB) · 02 대시보드(DASH) · 03 업무기록(LOG) · 04 빠른기록(QUICK) · 05 주간(WEEK) · 06 보드·태스크(BOARD·TASK) · 07 AI요약(AI) · 08 효율지표(EFF) · 09 설정(SET) · 10 메일(MAIL) · 11 공통(CMN) · 12 팀·권한·타임시트(TEAM) |
| 기능 접두사 | **14종** + 화면 코드 전용 ADMIN(기능 접두사가 아니다) |
| 화면 | **22본** + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | **22개** + Supabase 관리 auth.users |
| enum | **10종** |
| 에러 코드 | **72종 · 13도메인** (정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)) |
| Storage 버킷 | **2종** — avatars(공개 읽기) · task-files(비공개) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |
| 완료 기준 | 11항목 (AC-01~11 — 정본 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)) |

---

## 아키텍처 불변식 (구조로 강제)

| 항목 | 규칙 |
|------|------|
| 인증 | @supabase/ssr 쿠키 세션. 서버 컴포넌트·Route Handler·프록시에서 사용자 식별. 프록시가 보호 라우트를 차단하고 로그인 후 원경로로 복귀한다. **공개 경로는 /login · /invite · /forgot-password · /reset-password 4개**이며 자기 회원가입 경로를 두지 않는다 — [ADR-20](./09_decision_records.md#adr-20--계정-발급--초대inviteuserbyemail--서버-원자-시드) |
| 계정 수명주기 | 발급 = admin 초대(inviteUserByEmail) + 서버 원자 시드, 비밀번호는 본인 설정. 퇴사는 **비활성화(ban) + 인수인계**가 기본이고 삭제는 최후 수단. 발급·비활성화·인수인계만 service role Route Handler이며 그 경로만 RLS가 뒤를 받치지 않는다 — [ADR-20·21](./09_decision_records.md) |
| 소유·접근 | 전 **22테이블** RLS 활성(**정책 62개**). 기본은 소유자 본인(auth.uid())이며 확장은 명시 정책으로만 연다 — 리더·admin 읽기 확장은 **tasks · leaves · notification_settings · daily_work_schedules 4종**뿐이다. **work_logs·work_log_entries는 확장하지 않는다.** 역할 판정은 private security definer 헬퍼 **5종**, 컬럼 권한은 BEFORE UPDATE 가드다 — tasks의 리더 전용 잠금 컬럼은 **6종**(difficulty · estimated_minutes · user_id · team_id · start_date · due_date)이며 **세션 INSERT 경로로 생기는 개인 태스크는 생성자 본인 담당뿐이다**(tasks_insert가 타인 배정 시 team_id를 요구한다 — service role 인수인계는 RLS 밖 표면이라 예외다). 애플리케이션이 아니라 DB 계층이 강제하며 착수 시점부터 활성이다 — [ADR-13·14·29](./09_decision_records.md) |
| 기록 열람 경계 | 팀장·admin은 팀원 업무 기록의 **메모 원문을 보지 못한다**. 확장 정책을 좁히는 것이 아니라 **아예 만들지 않는 것**이 강제 수단이며, 강제 지점은 **5개**다 — ① 팀 확장 정책 부재 ② 팀 집계 함수의 반환 타입에 memo 없음 ③ 타임시트 jsonb 스냅샷에 memo 미포함 ④ 산출 코어의 execute revoke + 공개 래퍼의 대상 인자 부재 ⑤ 화면·API 조회 경로의 **반환 타입 분리**(본인 태스크일 때만 메모를 포함하는 조회를 쓴다). 팀 열람 호출은 team_access_logs에 감사 행을 남긴다 — [ADR-14·15](./09_decision_records.md) |
| 역할 | **하이브리드** — 관리자는 profiles.is_admin 전역 판정(팀 소속 의무 없음), 팀 내 역할은 team_members.role 팀별 부여다. 계층은 ADMIN ⊃ LEADER ⊃ MEMBER이며 관리자의 열람 범위는 전사다. user_role enum에 ADMIN 값을 두지 않는다 — [ADR-12](./09_decision_records.md#adr-12--하이브리드-admin-판정--profilesis_admin-전역-정본) |
| 데이터 접근 | 조회 = TanStack Query + Supabase select(RLS 신뢰) · 변이 = 브라우저 클라이언트 write(RLS + CHECK) + 원자 **RPC 14종** · LLM·메일·크론 = Route Handler(Node.js 런타임) · 계정 관리 = service role Route Handler. **Server Actions는 채택하지 않는다** — [ADR-02](./09_decision_records.md#adr-02--하이브리드-데이터-접근--server-actions-미채택) |
| 시각 | timestamptz — UTC 저장. 표시·경계 판정은 사용자 시간대(profiles.timezone) 단일 기준이며 date-fns-tz로 변환한다. 시간대 변경 시 기존 기록의 절대 시각은 불변이고 기록별 시간대를 따로 저장하지 않는다 — [ADR-03](./09_decision_records.md#adr-03--work_logs-utc-timestamptz--unique--upsert) |
| 슬롯 | 30분 단위 — logged_at은 UTC 30분 그리드(date_bin CHECK). 동일 (user_id, logged_at) 중복 불가(UNIQUE + upsert) |
| 슬롯 다중 기록 | **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks**. N:M 조인 의미론을 쓰지 않는다. 항목이 여럿인 것은 그 30분을 **동시에 진행**한 것이라 30분을 쪼개 나누지 않는다 — 시간은 **투입 분**(항목이 놓인 슬롯당 30)과 **점유 분**(기록 슬롯 수 × 30) 2축이고 병행 정도는 **동시 진행 밀도**로 따로 낸다. 카테고리별 시간·태스크 실투입 시간·타임시트 스냅샷·AI 요약 입력 **투입 분 소비처 넷**이 투입 분을, 정산 근거·총 기록 시간·기록률·공수 소화율 분모가 점유 분을 쓴다 — [ADR-04·28](./09_decision_records.md) |
| 효율 분모 | 근무 window(그날의 daily_work_schedules 우선 · profiles 폴백)의 30분 슬롯 − 제외 시간대 − 주말 − 공휴일 − 휴가. **여섯 소비처가 참조만 하고 재정의하지 않는다** — 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정. 휴게 시간은 퇴근 시각 자동 계산 전용이며 분모 성분이 아니다. **실제 출근 여부는 어떤 성분에도 들어가지 않는다** — [ADR-22](./09_decision_records.md#adr-22--자율출근제--일별-근무시간-우선--소프트-출근-창) |
| 효율 산식 | 성과 중심 6축 — 기록 충실도 15 · 업무 집중 비중 15 · 계획 이행률 22 · 납기 준수율 18 · 공수 정확도 18 · 공수 소화율 12. NULL 성분은 가용 가중치로 재정규화하고 기록 슬롯 < 4면 NULL이다. 표시는 A/B/C/D 절대평가이며 컷오프는 app_settings에 둔다. 구현은 **3계층** — private definer 코어 · 본인 전용 definer 래퍼(대상 지정 인자 없음) · 팀 definer 집계 — [ADR-10·11·28](./09_decision_records.md) |
| 정기 작업 | 크론 3종(공휴일 동기화 P1 · 일일 리포트 P2 · 미기록 리마인더 P2)을 **각각 분리 등록**한다. 스케줄은 UTC 고정이며 시 단위 실행 창을 전제한다. CRON_SECRET은 전 크론 공용 — [ADR-23](./09_decision_records.md#adr-23--크론-3종-분리-등록) |
| 실시간·저장소 | Realtime은 **팀 동기화 용도로만** 쓰며 RLS를 그대로 적용받는 전송 경로다 — publication 대상은 tasks 하나이고 댓글·첨부를 올리지 않는다. Storage는 **버킷 2종**이며 경로만 저장하고 URL은 조회 시점에 만든다 — avatars는 공개 읽기, **task-files는 비공개라 다운로드가 수명 60초 서명 URL**이다 — [ADR-18·19·27](./09_decision_records.md) |
| LLM | 서버 경유만(Route Handler · Node.js 런타임). 구조화 출력(Zod)으로 받고 응답을 JSON.parse로 파싱하지 않는다. 1일 상한을 서버가 원자로 강제하고 모델명은 env로 분리한다 — [ADR-08](./09_decision_records.md#adr-08--llm-프로바이더모델-env-교체) |
| 메일 | 수신자 = 사용자 본인 고정. Node.js 런타임 고정. 발송 await(유실 방지). 발송량 상한 이원(사용자별 온디맨드 · 전 사용자 합산) — [ADR-09](./09_decision_records.md#adr-09--메일--smtp--node-런타임--await--수신자-본인-고정) |
| 집계 | DB에서 수행한다. 클라이언트 집계를 두지 않으며 기간 조회는 단일 범위 쿼리다(N+1 금지) |
| 시크릿 | LLM 키·Supabase service role 키는 클라이언트 번들에 포함하지 않는다. NEXT_PUBLIC_ 접두만 클라이언트 노출이다 |

---

## 관련 문서

- 스키마·제약·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md)
- 권한 매트릭스(요약 뷰) → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 정기작업 명세 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
- 보안 설계·위협모델 → [../10_security/README.md](../10_security/README.md)
- 기술 스택 선정 사유 → [../08_tech_stack/README.md](../08_tech_stack/README.md)
- 화면 표준·라우트 → [../07_screen/01_standards.md](../07_screen/01_standards.md)
