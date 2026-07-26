# 01 시스템 아키텍처 (System Architecture)

> **대상**: DayLog 전체 구조·컴포넌트·계층 책임·횡단 관심사
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 테이블 22 · RLS 정책 62 · 에러 71종 · Storage 버킷 2종 반영(ADR-27)
> **원천**: .omc/handoffs/design_contract.md(10절 기술 스택 · 7절 접근 모델) · .omc/handoffs/rbac_task_creation_change.md(결정0726) · [09_decision_records.md](./09_decision_records.md)(ADR-01·02·11·13·14·27) · [../05_database/README.md](../05_database/README.md) · [../../reference/docs/04_architecture/01_system_architecture.md](../../reference/docs/04_architecture/01_system_architecture.md)(형식 정본)

DayLog는 **Next.js 16.2**(App Router) 단일 애플리케이션이 Vercel에서 실행되고, **Supabase**(PostgreSQL 17 · Auth · RLS · Realtime · Storage)가 데이터·인증·실시간·파일을 담당하는 구조다. 별도 백엔드 서버를 두지 않으며 **격리·무결성·집계의 최종 판정은 전부 DB 계층**에서 이뤄진다. 외부 의존은 LLM 프로바이더 · 네이버 SMTP · 공공 특일 정보 셋이며 전부 서버 경유다.

이 구조의 성격은 한 문장으로 요약된다 — **애플리케이션 코드는 판정하지 않고 표현한다.** 소유자 격리는 RLS가, 컬럼 권한은 트리거가, 집계는 DB 함수가, 열람 감사는 definer 함수가 판정하며, 클라이언트 가드는 사용성 장치다.

---

## 컴포넌트 구성

| 계층 | 구성요소 | 책임 |
|------|----------|------|
| 클라이언트 | React 19 컴포넌트 · TanStack Query · dnd-kit · Recharts · date-fns/date-fns-tz · Material Symbols | 화면 렌더·조회 캐시·낙관적 반영·드래그 상호작용·차트·시간대 변환 표시 |
| 애플리케이션(Vercel) | Next.js 16.2 App Router · 프록시(보호 라우트 가드) · Route Handler(Node.js 런타임) | 라우팅·서버 컴포넌트 렌더·보호 라우트 차단·서버 시크릿 파이프라인 |
| 데이터 접근 | Supabase 브라우저 클라이언트 · 서버 쿠키 클라이언트 · service role 클라이언트 | select·write·RPC 호출. 세 클라이언트를 모듈로 분리하고 service role은 서버 파일에 가둔다 |
| 데이터(Supabase) | PostgreSQL 17(22테이블 · enum 10종) · RLS 정책 62개 · private 헬퍼 5종 · 트리거 함수 12종 · 집계 함수 6종 · 산출 코어 1종 · 팀 집계 4종 · 앱 RPC 14종 | 저장·격리·무결성·집계·감사 |
| 인증(Supabase Auth) | 이메일·비밀번호 · 초대 발급(inviteUserByEmail) · 비밀번호 재설정 · 비활성화(ban) | 자격증명·세션 토큰·계정 상태 |
| 실시간·저장소 | Realtime(팀 동기화 한정) · Storage(**버킷 2종** — avatars 공개 읽기 · task-files 비공개) | tasks 변경 구독 · 프로필 사진 · 태스크 첨부 |
| 외부 | LLM 프로바이더(Vercel AI SDK) · 네이버 SMTP(Nodemailer) · 공공 특일 정보 | 요약 생성 · 메일 발송 · 공휴일 수집 |

---

## 컴포넌트 다이어그램

```mermaid
flowchart TB
    subgraph Browser["브라우저"]
        UI["React 19 화면 22본"]
        RQ["TanStack Query 캐시"]
        SBC["Supabase 브라우저 클라이언트"]
        LOOP["30분 경계 감지 루프<br/>폴링 + visibilitychange"]
        RT["Realtime 구독<br/>tasks 변경"]
    end

    subgraph Vercel["Vercel — Next.js 16.2"]
        PROXY["프록시 — 보호 라우트 가드"]
        RSC["서버 컴포넌트"]
        RH["Route Handler (Node.js)<br/>/api/summary · /api/mail · /api/cron/* · /api/admin/*"]
        CRON["Vercel 크론 3종"]
    end

    subgraph Supabase["Supabase"]
        AUTH["Auth — 세션·초대·ban"]
        DB[("PostgreSQL 17<br/>22테이블 · RLS 62정책")]
        FN["함수 계층<br/>헬퍼 5 · 집계 6 · 코어 1 · 팀 집계 4 · RPC 14"]
        STG["Storage<br/>avatars · task-files"]
        RTS["Realtime 서버"]
    end

    subgraph External["외부"]
        LLM["LLM 프로바이더"]
        SMTP["네이버 SMTP"]
        HOL["공공 특일 정보"]
    end

    UI --> RQ --> SBC
    LOOP --> UI
    UI --> PROXY
    PROXY --> RSC
    SBC -->|select · write · rpc| DB
    SBC --> AUTH
    RSC --> AUTH
    RH -->|service role 또는 세션| DB
    RH --> LLM
    RH --> SMTP
    CRON --> RH
    RH --> HOL
    DB --- FN
    RT <--> RTS
    RTS --- DB
    UI --> STG
```

---

## 계층 책임

| 계층 | 하는 일 | 하지 않는 일 |
|------|---------|-------------|
| 화면 | 표시·입력 수집·낙관적 반영·역할별 노출 제어 | 권한 판정(서버·DB가 한다) · 집계 계산 · 시크릿 보관 |
| 프록시 | 미인증 요청 차단과 원경로 복귀 · 역할 라우트 1차 가드 | 데이터 접근 판정(RLS가 최종) |
| Route Handler | 서버 시크릿이 필요한 파이프라인(LLM·SMTP·크론)과 세션으로 표현 불가능한 관리 행위(계정 발급·비활성화·인수인계) | 일반 조회·단순 변이(브라우저 클라이언트가 직접 한다) |
| RPC(invoker) | 원자·복합 연산 — 여러 테이블을 한 트랜잭션으로 묶거나 이웃 행 계산·서버 시각 판정·상한 경합 방지가 필요한 연산 | 권한 창출(호출자 RLS를 그대로 통과한다) |
| 집계 함수 | 효율·통계·주간 그리드·대시보드·WBS 트리 산출 | 감사 기록(팀 집계 4종만 기록한다) |
| 팀 집계(definer) | 팀장·admin의 팀원 열람 — **memo 없는** 집계·내역 반환 + 감사 행 기록 | memo를 포함한 반환 |
| RLS 정책 | 행 접근 판정 | 컬럼 권한(트리거가 한다) |
| 트리거 | 컬럼 권한·불변식·상태 자동화·이력 기록 | 행 접근 판정 |

---

## 핵심 설계 원칙

1. **판정은 DB 계층에서 한다.** 브라우저가 테이블에 직접 쓰는 경로가 있으므로(ADR-02) 애플리케이션 검증에 기대는 무결성은 성립하지 않는다. RLS + CHECK + 트리거가 최종 판정이며 화면 가드는 사용성 장치다.
2. **금지를 규약이 아니라 구조로 표현한다.** 팀원 메모 미유출은 "memo를 조회하지 않는다"는 규약이 아니라 **확장 정책을 만들지 않는 것**으로 표현하고(ADR-14), 타인 효율 조회 차단은 검증이 아니라 **함수 시그니처에서 대상 지정 인자를 없애는 것**으로 표현한다(ADR-11). 규약은 한 줄 수정으로 무너지지만 구조는 시그니처·정책 변경 없이 무너지지 않는다.
3. **정본을 하나만 둔다.** 효율 산식은 private.calc_efficiency_core 하나, 효율 분모 정의는 한 절, admin 판정은 profiles.is_admin 한 컬럼, 태스크는 tasks 한 테이블(간트·WBS는 뷰)이다. 정본이 둘이면 동기화 로직이 생기고 값이 표면마다 갈린다.
4. **조용히 틀린 값보다 호출 불가가 낫다.** invoker 함수로 타인을 조회하면 에러 없이 0으로 채워진 성분이 나오고 화면이 그것을 정상값으로 표시한다 — 실패가 드러나지 않는 설계를 피하고, 불가능해야 하는 호출은 표현 자체를 없앤다.
5. **집계는 DB에서 한다.** 클라이언트 집계를 두지 않으며 기간 조회는 단일 범위 쿼리로 처리한다(N+1 금지). 대량 목록은 페이지네이션한다.
6. **서버 시크릿은 서버 파일에 가둔다.** LLM 키·SMTP 자격·service role 키는 NEXT_PUBLIC_ 접두 없이 두고, service role 클라이언트 모듈이 클라이언트 컴포넌트에서 import되지 않도록 분리한다.
7. **service role 경로에는 뒤를 받치는 계층이 없다.** 계정 발급·비활성화·인수인계는 RLS가 관여하지 않으므로 **진입 시점의 세션 admin 판정이 마지막 방어선**이다 — 판정을 통과한 뒤에만 service role 클라이언트를 만든다.

---

## 횡단 관심사 (cross-cutting)

| 관심사 | 처리 위치 | 규칙 |
|--------|-----------|------|
| 인증 세션 | @supabase/ssr 쿠키 · 프록시 · 서버 컴포넌트 · Route Handler | 세션이 없으면 auth.uid()가 NULL이 되고 헬퍼가 빈 집합·false를 반환해 전 행이 비가시 처리된다(fail-closed) |
| 권한 | RLS 정책 + private 헬퍼 5종 + 컬럼 가드 | 화면·프록시 가드는 유도이고 판정은 DB다. 네비에서 감춘 화면도 직접 진입 시 다시 거부된다 |
| 열람 감사 | 팀 집계 definer 4종 | 감사 행을 만들 수 있는 경로가 그 함수뿐이라 열람과 기록이 같은 트랜잭션에 묶인다. RLS 읽기 확장 4종의 원시 SELECT는 감사에 잡히지 않는다(한계) |
| 시간대 | profiles.timezone 단일 기준 | 저장은 UTC, 표시·경계 판정만 변환. 날짜 경계는 UTC 절대 시각 환산 후 범위 술어로 비교한다 |
| 기록 의무 범위 | 효율 분모 단일 정본 | 여섯 소비처가 참조만 하고 재정의하지 않는다 |
| 에러 | {domain}.{snake_case} + HTTP 상태 **72종 · 13도메인** | 비소유·존재하지 않는 자원은 404로 통일해 존재를 노출하지 않고, **자원은 보이는데 역할이 모자란 경우**는 403으로 구분한다 |
| 캐시 무효화 | TanStack Query 키 · 변이 성공 후 재검증 | 보드·타임테이블·효율이 같은 데이터를 보므로 교차 무효화 대상을 변이별로 명시한다 |
| 실시간 | Realtime 구독(tasks) | 별도 권한 체계를 만들지 않고 RLS를 그대로 적용받는다. 편집 중 폼은 이벤트로 덮지 않는다 |
| 파일 | Storage 버킷 2종(avatars · task-files) | 경로만 저장하고 URL은 조회 시점에 만든다. 판정 축은 **경로 첫 세그먼트**로 같되 대조 대상이 다르다 — avatars는 auth.uid(), task-files는 그 태스크의 가시성·is_my_member다. 비공개 버킷인 task-files의 다운로드는 **수명 60초 서명 URL**이다 |
| 정기 작업 | Vercel 크론 3종(분리 등록) | UTC 고정·시 단위 실행 창·CRON_SECRET 검증·멱등 재개 |

---

## 범위 경계

이 아키텍처가 **다루지 않는 구성요소**를 명시한다 — 설계에 등장하지 않으므로 컴포넌트·흐름·토폴로지 어디에도 자리를 두지 않는다.

- 메시지 브로커·작업 큐·별도 WebSocket 서버를 두지 않는다. 비동기 처리는 크론 3종과 브라우저 루프 2종이 전부다.
- 검색 엔진·캐시 서버(Redis 등)를 두지 않는다. 조회 캐시는 TanStack Query, 집계 캐시는 ai_summaries의 기간 UNIQUE 하나다.
- 세 번째 Storage 버킷을 두지 않는다 — 파일 표면은 프로필 사진(avatars)과 태스크 첨부(task-files) 둘이며, 채팅 첨부·게시판 파일 같은 다른 파일 도메인은 자리를 두지 않는다. 첨부의 미리보기·인라인 렌더도 두지 않고 다운로드만 제공한다.
- 인앱 알림 저장소·푸시 채널을 두지 않는다. Realtime은 팀 동기화 용도로만 쓰며 **댓글 실시간 구독도 만들지 않는다** — publication 대상은 tasks 하나다.

---

## 관련 문서

- 인증·세션·계정 발급 → [02_authn_session.md](./02_authn_session.md)
- 접근 모델·RLS 축 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 요청·데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 시간·크론 → [05_time_and_scheduling.md](./05_time_and_scheduling.md)
- 기술결정 → [09_decision_records.md](./09_decision_records.md)
- 배포 토폴로지·환경변수 → [08_deployment_topology.md](./08_deployment_topology.md)
- 스키마·함수 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 기술 스택 선정 사유 → [../08_tech_stack/README.md](../08_tech_stack/README.md)
