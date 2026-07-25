# 09 핵심 기술결정 (ADR)

> **대상**: DayLog 아키텍처 결정 기록(Architecture Decision Records) — ADR-01~26
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(확정 의사결정 15건 D-01~D-15 · 8절 효율 산식 · 9절 함수·트리거) · [../05_database/README.md](../05_database/README.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../../feature-list.md](../../feature-list.md) · [../../0724_meet.md](../../0724_meet.md) · [../../reference/docs/04_architecture/09_decision_records.md](../../reference/docs/04_architecture/09_decision_records.md)(형식 정본·대조 대상)

DayLog의 핵심 기술결정을 ADR 형식으로 고정한다. 이 문서가 **ADR 채번의 유일 정본**이며 다른 문서는 번호로 인용만 한다. 각 ADR은 맥락·결정·버린 대안·파급 네 항목으로 구성한다.

**이 프로젝트는 신규다** — 폐기·대체 ADR이 없고 ADR-01부터 연속 채번하며 결번을 만들지 않는다. reference/docs의 ADR 번호와는 **대응하지 않는다**. 특히 팀원 기록 열람(ADR-14)은 reference의 ADR-16과 **정반대 결정**이며, 그 반전을 해당 항목에서 명시적으로 논증한다.

---

## 결정 인덱스

| ADR | 결정 | 근거 결정 |
|-----|------|----------|
| [ADR-01](#adr-01--nextjs-162-채택) | Next.js 16.2(App Router) 채택 | 계약 10절 |
| [ADR-02](#adr-02--하이브리드-데이터-접근--server-actions-미채택) | 하이브리드 데이터 접근 — 조회 select · 변이 write+RPC · 서버 파이프라인 Route Handler. Server Actions 미채택 | 계약 10절 |
| [ADR-03](#adr-03--work_logs-utc-timestamptz--unique--upsert) | work_logs = UTC timestamptz 30분 그리드 + UNIQUE(user_id, logged_at) + upsert | D-11 |
| [ADR-04](#adr-04--슬롯-다중-기록--1n-관계-2개-분해) | 슬롯 다중 기록 = work_logs 1:N work_log_entries N:1 tasks. N:M 조인 미채택 · 배분 분 균등 분배 | D-07 |
| [ADR-05](#adr-05--taskssort_key-fractional-ordering) | tasks.sort_key numeric fractional ordering(이동 시 1행 갱신) | 계약 5.7 |
| [ADR-06](#adr-06--30분-경계-감지--폴링--visibilitychange) | 30분 경계 감지 = 30초 폴링 + visibilitychange. 장시간 setTimeout 금지 | 계약 4절 |
| [ADR-07](#adr-07--ai-요약-캐시--unique--명시적-재생성) | AI 캐시 = UNIQUE(user_id, period_start, period_end) + 명시적 재생성만 무효화 | 계약 5.10 |
| [ADR-08](#adr-08--llm-프로바이더모델-env-교체) | LLM = 서버 경유 + 구조화 출력 + 1일 상한 + 프로바이더·모델 env 교체 | 계약 10절 |
| [ADR-09](#adr-09--메일--smtp--node-런타임--await--수신자-본인-고정) | 메일 = 네이버 SMTP + Nodemailer + Node 런타임 + await 발송 + 수신자 본인 고정 | 계약 10절 |
| [ADR-10](#adr-10--효율-산식-v3--성과-중심-5축--ad-절대평가-등급) | 효율 산식 v3 = 성과 중심 5축(15/20/25/20/20) + A~D 절대평가 등급 | D-08 |
| [ADR-11](#adr-11--효율-산식-3계층--definer-코어--invoker-본인-래퍼--definer-팀-집계) | 효율 산식 3계층 — private definer 코어 · 본인 전용 invoker 래퍼 · 팀 definer 집계 | D-04·D-08 |
| [ADR-12](#adr-12--하이브리드-admin-판정--profilesis_admin-전역-정본) | 하이브리드 admin = profiles.is_admin 전역 판정. user_role에 ADMIN 값 미신설 | D-02 |
| [ADR-13](#adr-13--rbac-3단계--private-definer-헬퍼-5종--컬럼-가드) | RBAC 3단계(ADMIN ⊃ LEADER ⊃ MEMBER) + private definer 헬퍼 5종 + BEFORE UPDATE 컬럼 가드 | D-02 |
| [ADR-14](#adr-14--팀장-열람--집계-전용메모-미유출-reference-adr-16의-반전) | **팀장 열람 = 집계 전용·메모 미유출** — 확장 정책을 만들지 않고 반환 타입에 memo가 없는 definer 집계만 노출 | D-04 |
| [ADR-15](#adr-15--열람-감사--team_access_logs--definer-집계-단일-기록-경로) | 열람 감사 = team_access_logs + definer 집계 함수 단일 기록 경로 | D-12 |
| [ADR-16](#adr-16--카테고리--전사-공용-단일-세트) | 카테고리 = 전사 공용 단일 세트(소유자 없음 · admin 쓰기) + productivity_weight | D-10 |
| [ADR-17](#adr-17--간트wbs--tasks-단일-정본-뷰--css-grid-자체-구현) | 간트·WBS = tasks 단일 정본 뷰 + CSS grid 자체 구현 | 미팅0724 13 |
| [ADR-18](#adr-18--supabase-realtime-채택-팀-동기화-한정) | Supabase Realtime 채택 — **팀 동기화 한정** | 계약 2절 편의 5종 |
| [ADR-19](#adr-19--storage--avatars-버킷-1종) | Storage = avatars 버킷 1종. 경로 저장·조회 시 URL 생성 | 미팅0724 2 |
| [ADR-20](#adr-20--계정-발급--초대inviteuserbyemail--서버-원자-시드) | 계정 발급 = admin 초대(inviteUserByEmail) + 서버 원자 시드. 자기 회원가입 경로 부재 | D-03 |
| [ADR-21](#adr-21--퇴사자--비활성화ban--인수인계) | 퇴사자 = 비활성화(ban) + 인수인계. 계정 삭제는 최후 수단 | D-03 |
| [ADR-22](#adr-22--자율출근제--일별-근무시간-우선--소프트-출근-창) | 자율출근제 = daily_work_schedules 우선·profiles 폴백 + 소프트 출근 창. 근태 도메인 미신설 | D-06 |
| [ADR-23](#adr-23--크론-3종-분리-등록) | 크론 3종을 각각 독립 라우트로 분리 등록 | D-13 |
| [ADR-24](#adr-24--타임시트--jsonb-스냅샷--admin-확정) | 타임시트 = jsonb 스냅샷 + admin 확정 + superseded_at 재확정 | 미팅0724 11 |
| [ADR-25](#adr-25--라우트-구조--board-허브-4탭--모달-단일-레이어) | 라우트 구조 = /board 허브 4탭 · /board/new 폐지 · 모달 단일 레이어 | D-14 |
| [ADR-26](#adr-26--감사-fk의-set-null과-컬럼-가드의-ri-예외-패턴) | 감사 FK는 SET NULL · 소유 FK는 CASCADE로 나누고, 감사 컬럼을 잠그는 가드에는 **참조 무결성 액션 예외**를 둔다 | 계약 5.18 · 7절 |

---

## ADR-01 — Next.js 16.2 채택

- **맥락**: feature-list.md의 공통요건은 App Router 기반 Next.js를 요구하고 상한 버전을 고정하지 않는다. 신규 그린필드라 상위 안정 라인에서 시작해도 마이그레이션 비용이 없다.
- **결정**: **Next.js 16.2**(App Router) · TypeScript strict를 채택하고 전 문서가 이 표기로 통일한다. 프록시(proxy.ts)·Route Handler·서버 컴포넌트를 같은 라인에서 맞춘다.
- **버린 대안**: 하위 안정 라인 고정. 시작 시점에 이미 한 세대 뒤인 API 위에 얹으면 착수 직후 업그레이드 작업이 생기고, @supabase/ssr·React 19 조합의 검증을 두 번 하게 된다.
- **파급**: 인증 가드는 미들웨어가 아니라 프록시 규약을 따른다([02_authn_session.md](./02_authn_session.md)). 배포 대상은 Vercel이며 런타임 지정(Node.js)을 라우트 단위로 명시한다([08_deployment_topology.md](./08_deployment_topology.md)).

## ADR-02 — 하이브리드 데이터 접근 · Server Actions 미채택

- **맥락**: 조회와 변이의 요구가 다르다. 조회는 RLS를 신뢰해 직접 읽는 편이 단순하고, 단순 변이의 무결성은 RLS + CHECK가 이미 강제하며, 원자성·서버 시크릿이 필요한 경로만 별도 계층이 필요하다.
- **결정**: 네 경로로 나눈다 — ① 조회 = TanStack Query + Supabase 브라우저 클라이언트 select ② 단순 변이 = 브라우저 클라이언트 write(RLS + CHECK) ③ 원자·복합 연산 = security invoker RPC **14종** ④ LLM·메일·크론·계정 관리 = Route Handler(Node.js 런타임). **Server Actions는 채택하지 않는다.**
- **버린 대안**: 변이 전량을 Server Actions로 두는 안. 단순 CRUD까지 서버 왕복을 만들면서 최종 판정은 어차피 RLS가 하므로 계층만 하나 늘고, 낙관적 반영·에러 코드 전달 경로가 이원화된다.
- **파급**: 어느 경로를 타든 최종 격리는 DB 계층이다 — 클라이언트가 직접 쓰는 경로가 있으므로 무결성을 애플리케이션 검증에 의존하는 설계를 어디에도 두지 않는다([04_request_data_flow.md](./04_request_data_flow.md)).

## ADR-03 — work_logs UTC timestamptz + UNIQUE + upsert

- **맥락**: 동일 시점 중복 기록 방지와 시간대 변경 시 기존 기록의 절대 시각 불변이 완료 기준이다. 애플리케이션 선검사는 동시 요청을 막지 못하고, 벽시계 저장은 시간대를 바꾸는 순간 과거 기록을 밀어낸다.
- **결정**: logged_at을 **timestamptz(UTC 30분 그리드)** 로 단일 저장하고 date_bin 기준 CHECK로 격자를 강제한다. **UNIQUE(user_id, logged_at)** 를 두고 기록은 ON CONFLICT upsert로 처리한다. 표시·경계 판정만 profiles.timezone으로 변환한다.
- **버린 대안**: recorded_tz 이중 저장. 기록별 시간대를 따로 두면 같은 날의 슬롯이 서로 다른 시간대를 갖게 되어 정렬·집계 기준이 모호해지고, 시간대 변경 시 "어느 값이 진실인가"가 행마다 갈린다.
- **파급**: 날짜 경계 판정은 컬럼에 함수를 씌우지 않고 **경계를 UTC 절대 시각으로 환산한 범위 술어**로만 한다 — 인덱스를 그대로 타고 세션 시간대에 흔들리지 않는다([05_time_and_scheduling.md](./05_time_and_scheduling.md)).

## ADR-04 — 슬롯 다중 기록 = 1:N 관계 2개 분해

- **맥락**: 미팅 요구 1은 한 타임에 태스크를 둘 이상 기록하는 것이다. 그런데 완료 기준은 동일 시점 중복 저장 방지를 요구하므로, 슬롯당 여러 행을 허용하면 UNIQUE 제약이 사라지고 기록률·카테고리 분포·효율 분모가 전부 DISTINCT 기준으로 재작성된다.
- **결정**: **work_logs(슬롯당 1행 · UNIQUE 유지) 1:N work_log_entries N:1 tasks** — 1:N 관계 두 개로 분해한다. 카테고리·메모·태스크 연결은 전부 work_log_entries가 갖는다. 투입 시간은 **배분 분 규약**으로 정한다: 한 슬롯의 항목 각각에 30 ÷ (그 슬롯의 항목 수) 분을 배분하며 항목 수 1·2·3·4에 대해 30 · 15 · 10 · 7.5분이다. 슬롯당 항목 수 상한은 app_settings.max_entries_per_slot(기본 4)이고 트리거가 강제한다.
- **버린 대안**: ① 슬롯당 N행 허용 — UNIQUE가 깨져 완료 기준을 잃는다. ② work_logs ↔ tasks의 **N:M 조인 테이블** — 조인 테이블은 "슬롯과 태스크의 대응"만 표현하므로 카테고리·메모가 갈 곳이 없어지고, 태스크 없이 카테고리만 적는 기록(대부분의 사용)이 조인 행을 만들지 못해 별도 경로가 필요해진다. ③ 배분 분을 컬럼으로 저장 — 항목 하나가 늘고 줄 때마다 형제 행 전체를 갱신해야 하고, 그 갱신이 한 번 누락되면 합이 30을 벗어난다.
- **파급**: 배분 분은 저장하지 않고 조회 시 윈도 함수로 산출한다. 카테고리 분포·태스크 실투입 시간·업무 집중 비중·타임시트 스냅샷·AI 요약 입력 **다섯 소비처**가 전부 이 값을 쓰므로 하루 합계가 실근무를 넘지 않는다. 주간 화면은 슬롯 축과 항목 배열을 한 번에 접어 반환하는 week_grid로 N+1을 막는다([04_request_data_flow.md](./04_request_data_flow.md)).

## ADR-05 — tasks.sort_key fractional ordering

- **맥락**: 칸반 드래그 이동에서 갱신 행 수가 카드 수에 비례하면 안 된다. 정수 인덱스 재배열은 이동마다 여러 행을 갱신한다.
- **결정**: tasks.sort_key를 **numeric**으로 두고 두 이웃 사이의 중간값을 **서버가 트랜잭션 안에서** 산출해 이동 대상 1행만 갱신한다(move_task RPC). 클라이언트는 키가 아니라 목표 인덱스를 넘긴다. 정본 정렬은 (sort_key, id)다.
- **버린 대안**: 정수 sort_order 재배열. 카테고리처럼 소량이면 무해하지만 태스크는 컬럼당 수십~수백이라 이동 한 번이 컬럼 전체 UPDATE가 된다. 클라이언트 계산도 버린다 — double 정밀도로는 연속 삽입에서 간격이 소진되고 낡은 키가 경합을 만든다.
- **파급**: 이웃 계산은 invoker RLS 가시 범위에서 수행한다 — 호출자가 보던 컬럼과 서버가 세는 컬럼이 같은 집합이어야 카드가 드롭 지점에 앉는다. WBS 트리 정렬도 같은 키를 재귀 CTE의 sort_path로 재사용한다.

## ADR-06 — 30분 경계 감지 = 폴링 + visibilitychange

- **맥락**: 브라우저는 비활성 탭의 타이머를 지연시키므로 장시간 setTimeout(30분)으로는 경계를 놓친다. 빠른 기록은 경계 도달 즉시 질의해야 의미가 있다.
- **결정**: **30초 주기 폴링**으로 현재 시각과 마지막 처리 슬롯을 비교하고, **visibilitychange 복귀** 시 방치 동안 지난 경계를 스캔해 누락 구간 큐를 만든다. 장시간 setTimeout은 쓰지 않는다.
- **버린 대안**: ① 서버 push(Realtime·웹푸시)로 경계를 알리는 안 — 경계는 사용자별 벽시계 계산이라 서버가 전 사용자 타이머를 돌려야 하고, 알림 도메인이 범위 밖이다. ② 30분 단발 타이머 — 위 지연 문제 그대로다.
- **파급**: 이 루프는 **서버 크론이 아니라 브라우저 루프**다 — 크론 3종 계약(ADR-23)과 무관하며 실행 창 제약도 받지 않는다([05_time_and_scheduling.md](./05_time_and_scheduling.md)).

## ADR-07 — AI 요약 캐시 = UNIQUE + 명시적 재생성

- **맥락**: 같은 기간을 다시 열 때마다 LLM을 호출하면 1일 상한이 조회만으로 소진되고 비용이 조회 수에 비례한다.
- **결정**: ai_summaries에 **UNIQUE(user_id, period_start, period_end)** 를 두어 기간당 1건을 캐시한다. 동일 기간 재조회는 저장된 결과를 반환하며 **무효화는 사용자의 명시적 재생성뿐**이고 그때만 상한을 소모한다. 재생성 시 edited_content(사용자 수정본)는 NULL로 파기한다.
- **버린 대안**: ① 기록 변경 시 자동 무효화 — 슬롯 하나를 고칠 때마다 캐시가 날아가 상한이 의미를 잃는다. ② period_type 컬럼 추가 — 구간 종류는 기간 쌍에서 파생되는 표시값이라 컬럼으로 두면 같은 기간이 두 번 캐시돼 UNIQUE의 의미가 흐려진다.
- **파급**: 캐시 히트는 ai_usage_logs에 이력을 남기지 않는다 — 상한 원장이 실제 호출만 센다([06_llm_pipeline.md](./06_llm_pipeline.md)).

## ADR-08 — LLM 프로바이더·모델 env 교체

- **맥락**: 모델은 종료·개명이 잦고, 프로바이더 교체가 코드 수정으로 번지면 교체 자체가 릴리스 사안이 된다. 동시에 클라이언트 번들 키 노출·상한 없는 노출·응답 문자열 파싱은 금지 항목이다.
- **결정**: LLM 호출은 **Route Handler(Node.js 런타임) 경유만**이며 Vercel AI SDK를 쓴다. 프로바이더는 @ai-sdk/google을 기본으로 하되 **프로바이더·모델·키를 전부 env로 분리**하고 코드에 모델명을 하드코딩하지 않는다. 응답은 Zod 스키마 기반 구조화 출력으로 받고 **JSON.parse 파싱 경로를 두지 않는다**. 1일 호출 상한은 claim_ai_usage RPC가 원자로 강제한다.
- **버린 대안**: ① 클라이언트 직접 호출 — 키가 번들에 들어가며 상한을 서버가 강제할 수 없다. ② 모델명 상수화 — 모델 종료 때마다 코드 변경·재배포가 필요하고, 저장된 요약의 model 값과 코드 상수가 갈린다.
- **파급**: 생성에 쓴 모델명을 ai_summaries.model에 남겨 프로바이더를 바꿔도 어떤 모델의 산출물인지 추적된다([06_llm_pipeline.md](./06_llm_pipeline.md) · [../10_security/04_llm_security.md](../10_security/04_llm_security.md)).

## ADR-09 — 메일 = SMTP + Node 런타임 + await + 수신자 본인 고정

- **맥락**: 메일은 서버리스에서 두 가지로 실패한다 — Edge 런타임이 SMTP가 쓰는 네트워크 계층을 지원하지 않고, 응답을 먼저 반환하면 함수가 종료되며 발송이 유실된다. 여기에 임의 수신자 지정이 열리면 서비스가 스팸 중계가 된다.
- **결정**: **네이버 SMTP + Nodemailer**, 발송 라우트는 **Node.js 런타임 고정**, 발송은 **await로 완료를 기다린 뒤 응답**한다. **수신자는 사용자 본인 이메일로 고정**하며 수신자 지정 입력·컬럼을 두지 않는다. 발송량 상한은 사용자별 온디맨드와 전 사용자 합산 두 층이며 mail_logs가 원장이다.
- **버린 대안**: ① 발송을 백그라운드로 던지고 즉시 200 — 서버리스 종료로 조용히 유실되고 실패가 이력에도 안 남는다. ② 수신자 지정 허용 — 본인 리포트라는 기능 정의를 넘어서고 스팸 남용 경로가 열린다.
- **파급**: mail_logs는 append-only이며 사용자 세션 INSERT 정책을 두지 않는다 — 합산 상한 원장을 세션이 부풀릴 수 없다([07_mail_pipeline.md](./07_mail_pipeline.md) · [../10_security/05_mail_security.md](../10_security/05_mail_security.md)).

## ADR-10 — 효율 산식 v3 = 성과 중심 5축 + A~D 절대평가 등급

- **맥락**: 미팅 요구 9는 효율을 A~D 등급으로 보여 달라는 것이고, 요구 12 계열은 난이도·제한 시간 준수를 지표에 넣는 것이다. 기록률 중심 산식은 "기록 성실도 = 인사고과"가 되어 등급을 왜곡한다.
- **결정**: **성과 중심 5축**으로 확정한다 — 기록 충실도 **15** · 업무 집중 비중 **20** · 계획 이행률 **25** · 납기 준수율 **20** · 공수 정확도 **20**(합 100). NULL 성분은 분자에서 빠지는 만큼 **가용 가중치로 재정규화**하고, 해당 기간 기록 슬롯이 **4 미만이면 score·grade를 NULL**로 반환한다. 표시는 **A/B/C/D 절대평가**이며 컷오프(85·70·55)는 app_settings에서 읽는다.
- **버린 대안**: ① 기록률 고배점 — 위 왜곡. 기록률은 신뢰 전제이므로 배점을 낮추고 표본 부족 게이트로 쓴다. ② **상대평가 등급** — 1~2인 팀에서 의미가 없고, 남의 분포를 통해 타인 데이터가 간접 노출된다. ③ 컷오프 하드코딩 — 조정마다 마이그레이션이 필요하고 화면 표시와 값이 갈린다.
- **파급**: 분모 window는 자율출근제 소스(ADR-22)를 쓰며 **여섯 소비처가 참조만 하고 재정의하지 않는다** — 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정이다. 산식의 유일 정의처는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

## ADR-11 — 효율 산식 3계층 · definer 코어 + invoker 본인 래퍼 + definer 팀 집계

- **맥락**: D-04가 work_logs·work_log_entries에 팀 읽기 확장을 두지 않기로 하면서, "팀장이 팀원 효율을 본다"와 정면으로 충돌한다. 산식을 통째로 security invoker로 두고 p_user_id 인자로 타인을 조회하면 **에러가 나지 않는다** — 대상자의 기록 행이 정책에 걸려 0행으로 읽히고, 산식은 **0으로 채워진 성분**을 낸다. 화면은 그것을 정상값으로 표시하고 팀장은 "기록을 안 한 팀원"으로 읽는다. **조용히 틀린 값**이 가장 나쁜 실패 양상이다.
- **결정**: 산식을 3계층으로 나눈다.

| 계층 | 함수 | security | 대상 | 감사 |
|------|------|:--------:|------|:----:|
| 산출 코어 | **private.calc_efficiency_core(p_user_id, p_from, p_to)** | **definer** | 인자로 받은 사용자 | — |
| 본인 조회 래퍼 | **public.calc_efficiency(p_from, p_to)** | invoker | auth.uid() **고정** | — |
| 팀 집계 | **team_overview · member_summary** | **definer** | 검증된 팀원 | 기록 |

  코어는 5축 산식의 **유일한 정의처**이며 권한을 판정하지 않는다. 공개 래퍼에는 **대상 지정 인자를 두지 않아** 세션에서 타인을 지정할 방법 자체를 없앤다. 코어의 execute는 authenticated에서 revoke해 세션이 직접 부를 수 없게 한다.
- **버린 대안**: ① **invoker 단일 함수 + p_user_id + 내부 리더 검증** — 검증을 통과시켜도 숫자가 0이므로 "리더 검증은 통과했는데 값은 0"이라는 최악의 실패가 계속 가능하다. 잘못된 호출을 **런타임 검증**으로 막는 대신 **시그니처에서 표현 불가능**하게 만드는 편이 강하다. ② 코어에 권한 판정 삽입 — 본인 조회에서도 검증이 돌고 검증 주체가 코어인지 호출자인지 흐려진다. ③ 팀 효율 다건 조회용 별도 invoker 함수 — 같은 일을 하는 잘못된 경로가 계속 열려 있게 된다(team_overview가 이미 구성원별 score·grade를 반환한다).
- **파급**: 효율 축에는 **감사 구멍이 없다** — 팀원 효율을 반환하는 경로가 팀 집계 definer 2종뿐이고 그 호출이 곧 감사 행이다(ADR-15). 이 보장은 화면·API의 준수 여부와 무관하게 **함수 시그니처가 강제**한다. 대가는 산식 정의가 private 스키마에 들어가 마이그레이션 순서 제약(헬퍼·app_settings 선행)이 생기는 것이다.

## ADR-12 — 하이브리드 admin 판정 = profiles.is_admin 전역 정본

- **맥락**: 역할을 team_members.role 하나에 두면 "A팀 팀장·B팀 팀원"은 표현되지만 **어느 팀에도 속하지 않는 조직 관리자**를 표현할 수 없어 전사 관리자를 특정 팀에 억지로 넣어야 한다. 반대로 역할 전체를 profiles로 옮기면 팀별 역할이 사라진다.
- **결정**: **하이브리드**로 나눈다 — admin은 **profiles.is_admin 전역 판정**, LEADER·MEMBER는 **team_members.role 팀별 부여**다. 계층은 **ADMIN ⊃ LEADER ⊃ MEMBER**이며 admin의 열람 범위는 **전사**다. user_role enum에는 **ADMIN 값을 두지 않는다**. admin의 전사 확대는 정책마다 분기를 덧대지 않고 **is_my_member 헬퍼 한 곳**에서 구현한다(호출자가 admin이면 대상과 무관하게 true).
- **버린 대안**: ① user_role에 ADMIN 값 신설 — 판정 축이 둘로 **보이는** 상태가 생긴다. 위험은 금지된 값이 아니라 **효력 없는 표시**다: "role은 ADMIN인데 권한이 없다"는 진단 불가 상황이 만들어진다. 값을 애초에 만들지 않으면 봉인 가드도 필요 없다. ② 정책마다 is_admin() OR 분기 — 네 정책 중 하나를 빠뜨리는 순간 admin의 열람 범위가 테이블별로 갈린다.
- **파급**: profiles는 본인 UPDATE가 열린 테이블이므로 전역 권한 컬럼이 **자기 승격 표면**이 된다 — profiles_admin_guard(승격 차단)와 profiles_last_admin_guard(마지막 admin 강등 차단) **두 가드**가 이를 잠근다(ADR-13). admin 계정 탈취가 전사 노출로 이어지는 것은 잔여 위험으로 등재한다([../10_security/06_threat_model.md](../10_security/06_threat_model.md)).

## ADR-13 — RBAC 3단계 + private definer 헬퍼 5종 + 컬럼 가드

- **맥락**: RLS 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀한다. 그리고 RLS는 **행 단위**라 "이 컬럼만 팀장이 바꿀 수 있다"를 표현하지 못한다.
- **결정**: 세 겹으로 나눈다. ① **정책**은 행 접근을 판정하되 멤버십을 직접 조회하지 않는다. ② **private 스키마 security definer 헬퍼 5종**(led_team_ids · my_team_ids · is_admin · is_my_member · shares_team)이 판정을 전담하며 **팀 id 집합 또는 boolean만 반환**한다. execute는 authenticated에만 grant하고 anon에서 revoke하며 SET search_path = '' 로 선언한다. ③ **BEFORE UPDATE 컬럼 가드**가 컬럼 권한을 강제한다 — profiles.is_admin · tasks의 리더 전용 4컬럼(difficulty · estimated_minutes · user_id · team_id) · task_issues.content · timesheets의 superseded_at 외 전 컬럼 · work_log_entries의 슬롯 항목 수·건너뜀 슬롯이다.
- **버린 대안**: ① 애플리케이션 계층 역할 검사 — 브라우저 클라이언트 write 경로(ADR-02)가 있으므로 우회 가능하다. ② 헬퍼가 레코드를 반환하도록 확장 — definer 안전성의 근거가 "반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다"인데 이 확장은 그 논증을 깨므로 금지한다. ③ 컬럼 권한을 정책으로 표현 — RLS 문법에 그 표현이 없다. ④ **profiles의 is_admin 가드를 한 함수로 묶는 안** — 승격 차단(권한 획득)과 마지막 관리자 강등 차단(권한 소멸)은 **책임이 다르다**. 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고, 그때 남는 것은 **전 사용자가 관리자가 되는 스키마이거나 관리 기능이 영구 잠기는 스키마**다. 둘 다 복구 비용이 비대칭적으로 크므로 profiles_admin_guard·profiles_last_admin_guard **두 트리거로 분리**하고 이름 순 발화로 승격 판정을 먼저 세운다.
- **파급**: security definer 전수를 **16종**으로 한정하고 등재 기준을 **"invoker면 판정이 틀리는가"** 하나로 고정한다 — 헬퍼 5 · 산출 코어 1 · 팀 집계 4 · 트리거 5 · RPC 1이다. 편의를 이유로 목록을 넓히지 않는다([../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)).

## ADR-14 — 팀장 열람 = 집계 전용·메모 미유출 (reference ADR-16의 반전)

- **맥락**: 팀장의 팀원 기록 열람 범위가 프라이버시와 관리 투명성의 트레이드오프다. **reference/docs/04_architecture/09_decision_records.md의 ADR-16은 "팀장이 팀원 work_logs를 메모 원문 포함 전체 조회"로 결정했다.** 그 결정의 근거는 "메모를 가리면 리더가 보는 것이 몇 시에 무슨 카테고리뿐이라 정산 근거가 되지 않는다"였다. **DayLog는 이 결정을 뒤집는다.**
- **결정**: 팀장·admin은 팀원 work_logs·work_log_entries의 **어떤 행도 보지 못한다**. 두 테이블에는 **소유자 4정책만** 두고 **확장 정책을 아예 만들지 않는다**. 팀 열람은 **반환 타입에 memo가 없는 security definer 함수 셋**(team_overview · member_summary · member_task_entries)만 통하며, 반환값은 카테고리별 시간·기록률·효율 성분·미완료 수 같은 집계와 **태스크 하나에 대한 슬롯 단위 내역**(memo 제외)이다.
- **반전의 논증 — 왜 "정책을 좁히는 것"이 아니라 "정책을 만들지 않는 것"인가**: RLS는 **행 단위**라 컬럼 마스킹을 표현할 수 없다. 확장 정책을 두는 순간 행이 열리고 memo 컬럼이 **따라 열린다** — 이후 어떤 방식으로 memo를 가리든 그것은 애플리케이션 규약이지 DB 강제가 아니며, 조회 한 줄만 바꾸면 무너진다. 반면 확장 정책을 만들지 않고 반환 타입에 memo가 없는 definer 함수만 노출하면 **타입·구조 수준에서 유출 경로가 사라진다** — 반환 타입을 바꾸는 것은 함수 시그니처 변경이라 조용히 일어나지 않는다. 즉 이 결정의 실체는 "열람 범위를 좁혔다"가 아니라 **"유출을 표현할 수 없는 구조로 바꿨다"** 이다.
- **버린 대안**: ① **reference ADR-16의 메모 원문 공개** — 사내 도구라는 전제는 같지만, 30분마다 적는 메모는 업무 서술이자 개인의 사고 과정이라 원문 공개가 만드는 자기검열 비용이 정산 이득보다 크다고 판단했다. 정산 근거로 필요한 것은 **투입 시간과 분포**이며 그것은 집계로 충분하다. ② 확장 정책 + 뷰로 memo 제외 — 뷰는 기저 테이블 접근을 막지 못한다(정책이 이미 열려 있다). ③ 확장 정책 + 애플리케이션에서 memo 컬럼 미선택 — 규약일 뿐 강제가 아니다.
- **파급**: ① **admin의 전사 권한도 여기에는 미치지 않는다** — is_my_member의 admin 전역 true 분기조차 이 두 테이블의 정책에 존재하지 않는다. ② AI 요약도 팀 확장을 두지 않는다 — 요약 입력이 본인 memo 원문이므로 결과물이 열리면 memo가 요약을 통해 흐른다. ③ 타임시트 확정은 admin이 하지만 스냅샷 집계를 definer 함수에 위임한다 — invoker로는 admin이 만든 스냅샷이 항상 빈 값이 된다([../05_database/13_timesheets.md](../05_database/13_timesheets.md)). ④ **조회 경로도 반환 타입으로 가른다** — 타인 태스크 상세의 연결 기록은 본인 경로(work_log_entries 직접 select · memo 포함)가 아니라 **member_task_entries(definer)** 를 쓰며 그 반환에는 memo 컬럼이 없다. 두 경로의 행 단위(슬롯)는 같고 **컬럼만 memo 하나가 다르므로** 화면이 열 숨김 분기를 갖지 않는다. ⑤ 열람 범위는 최초 로그인에서 고지하고 확인 시각(disclosure_ack_at)을 남긴다. **강제 지점은 정책 부재 · 팀 집계 반환 타입 · 타임시트 스냅샷 · 코어 execute revoke · 조회 경로 타입 분리 다섯이며**, 프레이밍 전문은 [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)가 소유한다.

## ADR-15 — 열람 감사 = team_access_logs + definer 집계 단일 기록 경로

- **맥락**: admin의 열람 범위가 전사이므로(ADR-12) **사전 통제가 약하다**. 팀장·admin이 팀원 집계를 언제 얼마나 보는지에 대한 통제가 없으면 D-04가 만든 경계는 "무엇을 보는가"만 제한하고 "얼마나 자주 보는가"는 방치한다.
- **결정**: **team_access_logs**(viewer_id · target_user_id · scope · team_id · accessed_at)를 두고, **팀 집계 definer 함수가 열람과 같은 트랜잭션에서 감사 행을 기록**한다. team_overview는 팀 구성원 수만큼(1인 1행), member_summary와 **member_task_entries**는 각각 1행을 남기며 **열람자 = 대상이면 기록하지 않는다**. 사용자 세션 INSERT·UPDATE·DELETE 정책을 **두지 않고**, SELECT는 **열람 대상 본인**(target_user_id = auth.uid())과 admin에게만 연다.
- **버린 대안**: ① 애플리케이션이 감사 행을 INSERT — 세션 INSERT 정책이 필요해지고, 그러면 열람 없이 행을 심거나 함수를 우회한 열람이 기록 없이 지나갈 수 있다. ② 열람자에게 자기 열람 이력 조회를 여는 것 — **감사는 감시받는 쪽의 권리**이므로 축을 대상자에게 둔다. ③ 감사를 트리거로 — 감사 대상이 SELECT라 트리거로 잡을 수 없다.
- **파급**: ① 감사 행을 만들 수 있는 경로가 definer 집계 함수뿐이므로 **열람과 기록이 원자적으로 묶인다**. ② 그 대가로 팀 집계 4종은 STABLE이 아니라 **VOLATILE**이 되어 플랜 캐시 최적화를 받지 못한다. ③ **RLS 읽기 확장 4종**(tasks · leaves · notification_settings · daily_work_schedules)의 원시 SELECT는 함수 호출이 없어 **감사에 잡히지 않는다** — DB가 가로챌 수 없는 구조적 한계이므로 한계로 등재하고, 팀원 데이터를 보는 화면은 집계 함수를 경유하도록 설계한다. ④ 팀원은 설정 화면에서 my_access_history로 자기 피열람 이력을 조회한다.

## ADR-16 — 카테고리 = 전사 공용 단일 세트

- **맥락**: 미팅 요구 3은 카테고리를 admin만 관리하게 하는 것이다. 사용자별 카테고리를 유지한 채 편집만 막으면 세트가 사용자마다 달라 팀장 드릴다운·팀 간 분포 비교가 의미를 잃는다.
- **결정**: categories에서 **user_id를 제거**해 전사 공용 단일 세트로 만든다. SELECT는 인증 사용자 전원(true), 쓰기는 admin 전용이다. 활성 행 부분 UNIQUE(name)로 중복 이름을 막고 정리는 archived_at UPDATE(soft delete)로만 한다. 효율의 업무 집중 비중 입력으로 **productivity_weight(0~1)** 를 신설한다.
- **버린 대안**: ① 사용자별 세트 유지 — 위 비교 불가. ② 전사 세트 + 개인 추가 병행 — 개인 항목이 다시 전사 집계를 퍼뜨려 전환의 목적을 없앤다.
- **파급**: ① 온보딩에서 **카테고리 선택 단계가 사라진다** — 고를 것이 없다(D-14). ② 카테고리 시드가 사용자별 시드에서 **전역 시드 1회**로 바뀐다. ③ productivity_weight를 admin만 편집하므로 **자기 채점이 불가능**하다. ④ 리더 읽기 확장에 categories를 넣을 필요가 없어졌다 — SELECT가 이미 전원이다.

## ADR-17 — 간트·WBS = tasks 단일 정본 뷰 + CSS grid 자체 구현

- **맥락**: 미팅 요구 13은 WBS를 현업 수준으로 요구하고, 보드·간트·WBS가 같은 태스크를 서로 다르게 보여주면 동기화 문제가 생긴다. Next 16 + React 19 조합에서 검증된 간트 라이브러리도 마땅치 않다.
- **결정**: 간트·WBS를 **별도 테이블 없이 tasks 단일 정본의 뷰**로 구현한다(start_date · parent_id · sort_key 재사용). 간트는 **CSS grid 자체 구현**(바·오늘선·기간 드래그 = set_task_dates RPC), WBS는 트리 테이블(인라인 편집·add_subtask RPC)이다. **WBS 계층 코드(1.2.3)는 컬럼으로 저장하지 않고** wbs_tree 함수가 재귀 CTE로 계산한다. 계층은 3단계 상한이며 자기참조·순환을 트리거가 차단한다.
- **버린 대안**: ① 간트·WBS 전용 테이블 — 정본이 둘이 되어 동기화 로직이 생긴다. ② 계층 코드 컬럼 저장 — 트리 순서가 바뀔 때마다 전 행을 갱신해야 한다. ③ 외부 간트 라이브러리 — 버전 호환 리스크가 크고 드래그 상호작용을 우리 RPC 계약에 맞추는 비용이 자체 구현과 비슷하다.
- **파급**: 네 탭이 같은 데이터를 보므로 동기화할 것이 없고, 남는 것은 상태 전이 자동화(auto_start_task)와 캐시 교차 무효화뿐이다. wbs_tree는 트리거가 세운 3단계 상한을 신뢰하지 않고 **재귀 깊이 상한을 함수에도 건다**.

## ADR-18 — Supabase Realtime 채택 (팀 동기화 한정)

- **맥락**: 팀장이 태스크를 할당했을 때 팀원 화면이 새로고침 없이 반영되지 않으면 협업 흐름이 끊긴다. 폴링으로 처리하면 지연과 요청량이 함께 커진다. 이미 Supabase 스택이라 추가 인프라 없이 구독을 쓸 수 있다.
- **결정**: Supabase Realtime을 채택하되 **용도를 팀 동기화(tasks 변경) 하나로 한정**한다. Realtime은 별도 권한 체계가 아니라 **RLS를 그대로 적용받는 전송 경로**이므로 구독 권한 설계를 따로 만들지 않는다. 구독 순서는 구독 시작 → SUBSCRIBED 확인 → 초기 select이며, 편집 중인 폼은 이벤트로 덮지 않고 배너로 고지한 뒤 사용자가 선택한다.
- **버린 대안**: ① 채팅·알림 push 용도 확대 — 두 도메인 모두 **범위 밖**이다. ② 짧은 주기 폴링 — 팀원 수 × 화면 수만큼 요청이 곱해진다. ③ 별도 WebSocket 서버 — 인프라가 하나 늘고 인증·격리를 다시 설계해야 한다.
- **파급**: publication 대상은 tasks 하나이며 구독은 RLS 가시 범위로 자동 격리된다. **DELETE 이벤트에는 RLS가 적용되지 않으므로** 삭제 반영은 구독이 아니라 수행 세션의 캐시 무효화·재조회로 처리한다([10_realtime_storage.md](./10_realtime_storage.md)).

## ADR-19 — Storage = avatars 버킷 1종

- **맥락**: 미팅 요구 2는 프로필 사진이다. 태스크 첨부파일은 **범위 밖**이므로 저장소 요구는 아바타 하나뿐이다.
- **결정**: Storage 버킷을 **avatars 1종**만 둔다. 경로 규약은 **{user_id}/{filename}** 이며, 읽기는 인증 사용자 전원(팀 화면·담당자 표시), 쓰기·삭제는 **경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 admin**이다. profiles.avatar_url에는 **경로만 저장**하고 URL은 조회 시점에 만든다.
- **버린 대안**: ① 서명 URL·공개 URL을 컬럼에 저장 — 서명 URL은 만료되고 공개 URL은 버킷 정책 변경에 함께 흔들린다. ② 메타 테이블 이원 관리 — 아바타는 사용자당 1개이고 목록·뱃지 조회가 없어 메타 테이블이 할 일이 없다. ③ 파일명에 user_id를 넣고 평면 저장 — 경로 첫 세그먼트로 소유자를 판정하는 정책 관용구를 쓸 수 없다.
- **파급**: 버킷과 접근 정책은 SQL 마이그레이션 범위 밖이라 Supabase Storage 설정으로 프로비저닝하며, 그 사실을 배포 체크리스트에 등재한다([10_realtime_storage.md](./10_realtime_storage.md) · [08_deployment_topology.md](./08_deployment_topology.md)).

## ADR-20 — 계정 발급 = 초대(inviteUserByEmail) + 서버 원자 시드

- **맥락**: 사내 도구에서 공개 가입 경로는 통제가 불가능하다. 그렇다고 admin이 임시 비밀번호를 만들어 전달하면 평문 자격증명이 메신저에 남는다.
- **결정**: **자기 회원가입 경로를 두지 않는다**. admin이 이메일·이름·팀·역할을 지정해 **inviteUserByEmail로 초대를 발급**하고, 수락 처리 시 **서버가 profiles·notification_settings·mail_settings를 원자 시드**한다. 비밀번호는 본인이 초대 수락 화면에서 설정한다. 공개 경로는 **/login · /invite · /forgot-password · /reset-password 4개**다. 발급 경로는 service role Route Handler이며 **세션 기반 admin 판정을 진입 시점에 먼저 끝낸 뒤에만** service role 클라이언트를 만든다.
- **버린 대안**: ① 공개 /signup — 통제 불가. ② 임시 비밀번호 발급 — 평문 잔존. ③ 비밀번호 재설정 경로까지 없애는 안 — 분실 복구는 초대 체계와 직교한 요구라 남긴다.
- **파급**: ① profiles 행이 없는 상태가 존재하지 않으므로 온보딩은 "행 생성"이 아니라 **초기 확인**이다. ② 신규 계정은 **팀 미배정**으로 시작하므로 profiles SELECT에 admin 축이 없으면 배정 대상이 배정 UI에 나타나지 않는다 — 이것이 profiles_select에 is_admin()을 더한 근거다. ③ 최초 admin은 애플리케이션 경로로 만들 수 없어 **조직 시드가 부트스트랩**한다([../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)).

## ADR-21 — 퇴사자 = 비활성화(ban) + 인수인계

- **맥락**: 계정을 삭제하면 auth.users CASCADE로 그 사람의 업무 기록·태스크·이력이 함께 사라진다. 정산 근거와 팀 이력이 퇴사와 동시에 소멸하는 것은 사내 도구로서 성립하지 않는다.
- **결정**: 퇴사 처리의 기본은 **비활성화(Supabase Auth ban)** 이며 계정 삭제는 최후 수단이다. 담당 업무는 **인수인계 경로**로 승계자에게 이전한다(대상·범위를 요청이 지정하고 필터 없는 전체 갱신을 두지 않는다). 두 경로 모두 service role Route Handler이며 admin 가드를 서버에서 재확인한다.
- **버린 대안**: ① 삭제 기본 — 위 소멸. ② profiles에 활성 플래그 복제 — 정본이 auth 스키마의 상태값인데 복제하면 두 값이 어긋나는 상태가 생기고, 특히 "차단 표시인데 실제로는 접속되는" 상태가 위험하다.
- **파급**: ① 비활성 여부가 일반 세션 조회 범위 밖이라 일반 화면에서 퇴사자가 구분되지 않는다 — admin 화면만 service role 조회로 합성 표시하며 한계로 등재한다. ② ban은 신규 인증·갱신을 막을 뿐 **이미 발급된 토큰을 무효화하지 않으므로** 토큰 수명만큼의 창이 남는다 — 잔여 위험으로 등재한다. ③ 인수인계는 타인 소유 데이터의 소유자를 바꾸는 유일한 경로라 위험도가 다르다([../10_security/06_threat_model.md](../10_security/06_threat_model.md)).

## ADR-22 — 자율출근제 = 일별 근무시간 우선 + 소프트 출근 창

- **맥락**: 효율 분모는 "그날 기록해야 했던 시간"이어야 한다. 출퇴근 실적(근태)을 분모로 쓰면 "실제로 출근했는가"가 분모에 섞여 쉬는 날에도 분모가 생기고, 단말 시계 조작으로 출근 시각을 위조하는 표면까지 따라온다.
- **결정**: **근태(attendance) 도메인을 두지 않는다.** 근무 window는 **daily_work_schedules(그날) 우선 → profiles.work_start~work_end 폴백**이며 전사 정책값(출근 창·기준 근무·휴게)은 app_settings 단일 행에 둔다. 출근 창은 **소프트 제약**이라 CHECK로 걸지 않고 창 밖 입력을 허용하며 화면이 구분 표시만 한다. **휴게 시간은 퇴근 시각 자동 계산 전용이며 효율 분모 성분이 아니다.**
- **버린 대안**: ① attendance 테이블 + 출퇴근 타각 — 위 문제 전부. ② 출근 창을 CHECK로 강제 — 자율출근제의 취지와 어긋나고, 정책값이 바뀌면 과거 행이 CHECK를 위반한다. ③ 휴게를 분모에서 차감 — 점심이 exclusions에서 한 번, 휴게에서 또 한 번 **이중 차감**되어 기록률이 부풀려진다.
- **파급**: ① 분모 입력이 세 테이블에 나뉘므로(profiles · daily_work_schedules · notification_settings) **셋 모두에 리더 읽기 확장을 적용하고 쓰기는 셋 다 본인 전용**으로 둔다 — 하나라도 닫히면 리더 조회가 컬럼 DEFAULT로 조용히 폴백해 같은 하루의 기록률이 화면마다 갈린다. ② 분 단위 근무시각을 허용하므로 슬롯 전개 전에 **30분 격자로 스냅**한다(시작 내림·끝 올림). ③ 대시보드는 근태 카드 대신 근무시간 카드를 둔다.

## ADR-23 — 크론 3종 분리 등록

- **맥락**: 크론이 3종이다 — 공휴일 동기화(P1) · 일일 리포트 메일(P2) · 미기록 리마인더(P2). 한 라우트에서 시각으로 분기하면 라우트 하나의 장애가 세 작업을 함께 죽인다.
- **결정**: **각각 독립 라우트로 분리 등록**한다(GET /api/cron/sync-holidays · /api/cron/daily-report · /api/cron/log-reminder). 스케줄 표현식은 **UTC 고정**이며 지정 시각 정각이 아니라 **시 단위 실행 창** 안에서 실행된다고 전제한다. 인증은 세 라우트 공용으로 Authorization 헤더의 **Bearer CRON_SECRET** 검증이며 불일치는 cron.unauthorized(401)다. 부분 실패는 **멱등 재개**를 기본으로 한다.
- **버린 대안**: ① 단일 라우트 시각 분기 — 위 동반 장애. 로그·재실행 단위도 흐려진다. ② 크론이 LLM을 호출해 요약을 만드는 안 — 대상 수만큼 호출이 곱해져 상한·비용이 통제되지 않는다. 저장된 요약이 있으면 참조하고 없으면 결정론적 집계로 구성한다.
- **파급**: ① 공휴일 동기화가 **holidays를 채우는 유일 경로**이므로 효율 분모·휴가 표시·리마인더 판정이 전부 여기에 의존한다 — 그래서 P1이다. ② CRON_SECRET 하나를 셋이 공유하므로 유출 시 회전 대상이 단일 값이다(잔여 위험). ③ 크론은 세션이 없어 대상 조회·mail_logs 기록에 service role을 쓰며, 그 지점을 둘로 한정한다. ④ 크론은 RPC를 호출하지 못해 분모 판정을 자체 구현하므로 **정의를 09_functions_triggers에서 가져오고 그 절이 개정되면 같은 변경 단위에서 동반 갱신한다**.

## ADR-24 — 타임시트 = jsonb 스냅샷 + admin 확정

- **맥락**: 미팅 요구 11은 타임시트를 달력 UI로 구현하는 것이다. 정산 근거 자료는 **확정 시점의 값이 보존**되어야 하는데, 원본 기록을 매번 다시 집계하면 이후 기록 수정이 과거 정산을 소급 변경한다.
- **결정**: timesheets.data에 **집계 스냅샷을 jsonb로 확정 저장**하고 생성 권한은 admin이다. 재확정은 UPDATE가 아니라 **기존 행 superseded_at 마킹 + 새 행 INSERT**이며, 부분 UNIQUE(target_user_id, period_start, period_end) WHERE superseded_at IS NULL이 현행본 1건을 강제한다. UPDATE는 컬럼 가드가 **superseded_at만** 허용한다. 스냅샷 집계는 **member_summary(definer)에 위임**한다.
- **버린 대안**: ① 조회 시 재집계 — 소급 변경. ② 확정본 UPDATE 허용 — 정산 근거가 사후 조작 가능해진다. ③ invoker로 스냅샷 생성 — work_logs가 소유자 전용이라 **admin이 만든 스냅샷이 항상 빈 값**이 된다. 에러가 아니라 조용한 빈 값이고 부분 UNIQUE 때문에 그것이 현행 확정본이 된다.
- **파급**: ③의 위임이 세 성질을 한 호출로 확보한다 — 집계가 실제로 채워지고, 반환에 memo가 없어 ADR-14가 유지되며, **감사 행이 함께 남는다**(ADR-15). timesheets SELECT는 admin과 **대상 본인**에게 열려 일방적 열람이 아니다.

## ADR-25 — 라우트 구조 = /board 허브 4탭 · 모달 단일 레이어

- **맥락**: 미팅 요구 8은 팝업에 스크롤을 두지 않고 중첩을 금지하는 것이며, 요구 5는 메뉴 2depth다. 보드 계열 화면이 칸반·할일·간트·WBS 넷으로 늘면서 별도 라우트가 흩어지면 상단 네비가 비대해진다.
- **결정**: **/board를 허브로 두고 4탭**(칸반 /board · 할일 /board/todo · 간트 /board/gantt · WBS /board/wbs)으로 재편한다. **/board/new(별도 생성 페이지)를 폐지**하고 태스크 생성을 모달로 흡수한다. 모달은 **단일 레이어**이며 모달 위에 모달을 띄우지 않는다 — 확인이 필요하면 같은 레이어를 교체한다. 화면 총수는 **22본**이다.
- **버린 대안**: ① /board/new 유지 — 생성 흐름이 페이지 전환이라 보드 컨텍스트가 끊기고, 요구 8의 단일 레이어 정책과 별개로 화면 수만 늘린다. ② 탭마다 독립 라우트 트리 — 상단 네비 2depth 구성이 4항목으로 벌어진다.
- **파급**: 태스크 상세는 /board/[id] 라우트를 유지한다(딥링크·공유 필요). 빠른 기록은 라우트 없는 전역 오버레이이며 화면 코드만 갖는다(QUICK-MODAL). 라우트·화면 코드의 정본은 [../07_screen/01_standards.md](../07_screen/01_standards.md)이며 본 ADR은 구조 결정만 담는다.

## ADR-26 — 감사 FK의 SET NULL과 컬럼 가드의 RI 예외 패턴

- **맥락**: FK의 ON DELETE 정책은 두 성격으로 갈린다 — **소유 축**(그 행의 존폐를 정하는 FK: work_logs.user_id · leaves.user_id 등)은 CASCADE이고, **감사 축**(귀속만 표시하는 FK: timesheets.created_by · categories.created_by · task_activities.actor_id 등)은 SET NULL이다. 감사 축을 CASCADE로 두면 계정 하나가 사라질 때 그 사람이 만든 **타인 소유 자원**까지 함께 사라진다. 그런데 여기에 컬럼 가드가 겹치면 다른 문제가 생긴다 — **ON DELETE SET NULL은 참조 무결성(RI) 액션이 만드는 UPDATE이고, RI 액션에도 사용자 트리거가 발화한다.** 감사 컬럼을 잠그는 BEFORE UPDATE 가드가 있으면 **확정자 계정 삭제가 그 가드에 걸려 문장 전체가 롤백되고, 계정이 조용히 지워지지 않는 상태**가 된다.
- **결정**: ① FK의 ON DELETE를 **소유 축 CASCADE · 감사 축 SET NULL**로 나눈다(감사 FK SET NULL **7종** · 소유권 FK CASCADE **15종**). ② 감사 컬럼을 잠그는 가드에는 **RI 액션 예외**를 둔다 — timesheets_supersede_guard는 **비NULL → NULL 전이이면서 pg_trigger_depth() > 1** 인 경우만 통과시킨다. RI 액션은 원 DELETE가 유발한 중첩 컨텍스트라 depth ≥ 2이고 **사용자의 직접 UPDATE는 depth = 1**이므로, 수동 NULL화와 확정자 위조는 계속 거부된다. **NULL → 비NULL(귀속 날조)과 타인으로의 교체는 depth와 무관하게 막는다.** ③ 이 상호작용의 검토를 **규칙으로 명문화**한다 — 감사 컬럼을 잠그는 가드를 새로 추가하는 변경은 그 컬럼이 SET NULL 대상인지 반드시 확인한다.
- **버린 대안**: ① 감사 FK도 CASCADE — 계정 삭제가 타인 소유 자원을 함께 지운다. ② 감사 컬럼을 NOT NULL로 유지하고 RESTRICT — 확정자가 있는 한 계정을 지울 수 없어 삭제가 영구 불가능해진다. ③ 가드에서 created_by를 잠금 대상에서 제외 — **확정자 위조**(NULL → 타인 또는 본인으로의 귀속 날조)가 열려 확정 스냅샷의 책임 추적이 무너진다. ④ 가드를 조건 없이 통과시키는 예외 — 수동 NULL화로 확정자를 지우는 경로가 함께 열린다. depth 판별은 **"누가 이 UPDATE를 유발했는가"를 세션 상태에 묻지 않고 실행 컨텍스트로 판별**하므로 위조할 수 없다.
- **파급**: ① **"SET NULL 대상이면서 동시에 BEFORE UPDATE 가드가 그 컬럼을 잠그는" 조합은 스키마 전체에서 timesheets.created_by 하나뿐**이다 — 지금은 예외가 한 곳이지만, 규칙을 적어 두지 않으면 다음 감사 컬럼 가드가 계정 삭제를 조용히 막는다. ② 이 가드는 OLD·NEW와 실행 컨텍스트만 보고 테이블을 읽지 않으므로 **invoker**다 — 트리거 함수는 12종이 되지만 **definer 전수에는 더해지지 않는다**. ③ **created_by가 nullable이 되어도 INSERT 경로로는 NULL이 들어가지 않는다** — INSERT 정책의 WITH CHECK가 created_by = auth.uid()이고 NULL 비교는 TRUE가 아니라 RLS가 거부한다. **NULL을 만들 수 있는 유일한 경로가 FK의 SET NULL 액션**이며, 이것이 컬럼이 nullable인데도 생성자 위조·누락이 계속 막히는 근거다.

---

## 관련 문서

- 전체 구조·계층 책임 → [01_system_architecture.md](./01_system_architecture.md)
- 인증·세션·계정 발급 → [02_authn_session.md](./02_authn_session.md)
- RLS 접근 모델·교차 검증 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 요청·데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 시간·크론 → [05_time_and_scheduling.md](./05_time_and_scheduling.md)
- LLM·메일 파이프라인 → [06_llm_pipeline.md](./06_llm_pipeline.md) · [07_mail_pipeline.md](./07_mail_pipeline.md)
- 배포·환경변수 → [08_deployment_topology.md](./08_deployment_topology.md)
- Realtime·Storage → [10_realtime_storage.md](./10_realtime_storage.md)
- 스키마·정책·함수 정본 → [../05_database/README.md](../05_database/README.md)
- 팀 RBAC 보안 논증·열람 결정 프레이밍 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
</content>
</invoke>
