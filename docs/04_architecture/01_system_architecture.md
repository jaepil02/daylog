# 01 시스템 아키텍처 (System Architecture)

> **대상**: DayLog 전체 구조 · 컴포넌트 구성 · 계층 책임 · 횡단 관심사 · 범위 경계
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 데이터베이스·앱 표면 수치를 라이브 실측(테이블 23 · RLS 66+3 · 함수 49 · 트리거 39 · RPC 19 · realtime 3 · 버킷 1)에 맞추고 간트 dhtmlx 전환을 반영했다
> **원천**: daylog/src/proxy.ts · daylog/src/app/** · daylog/src/lib/supabase/* · daylog/next.config.ts · daylog/package.json · daylog/vercel.json · db_migration/0200_rls_helpers.sql · db_migration/0210_rls_policies.sql · 0640_drop_unused_objects.sql · 0680_task_links.sql · 라이브 Supabase 실측(2026-08-01)

DayLog는 **Next.js 16.2**(App Router) 단일 애플리케이션이 Vercel에서 실행되고, **Supabase**(PostgreSQL 17.6 · Auth · RLS · Realtime · Storage)가 데이터·인증·실시간·파일을 담당하는 구조다. 별도 백엔드 서버·컨테이너를 두지 않으며, 격리·무결성·집계의 최종 판정은 전부 DB 계층에서 이뤄진다. 외부 의존은 **Claude(LLM) · 네이버 SMTP · 공휴일 API** 셋이고 전부 서버 경유다.

이 구조의 성격은 한 문장으로 요약된다 — **애플리케이션 코드는 판정하지 않고 표현한다.** 소유자 격리는 RLS 88정책이, 컬럼 권한은 BEFORE 트리거 가드 14종이, 산식과 집계는 DB 함수 71종이, 열람 감사는 security definer 팀 집계 3종이 판정하며, 클라이언트·프록시 가드는 사용성 장치다.

---

## 컴포넌트 구성

| 계층 | 구성 요소 | 실측 근거 |
|------|-----------|-----------|
| 클라이언트 | React 19.2 컴포넌트(App Router · 클라이언트 컴포넌트 중심) · TanStack Query 5 조회 캐시 · Tailwind v4 · dhtmlx 간트 · recharts · dnd-kit · material-symbols · fontsource 셀프호스팅 폰트 | daylog/package.json |
| 프록시 | daylog/src/proxy.ts — Next 16 Proxy(구 middleware). 세션 갱신 + 공개 경로 4 · 온보딩 · 역할 게이트 판정 | proxy.ts:76-193 |
| 서버 표면 | Route Handler **16본**(admin 9 · auth 1 · cron 4 · mail 1 · summary 1). 전부 runtime nodejs이며 크론 4본은 maxDuration 300 · 요약 1본은 60 | daylog/src/app/api/** |
| 데이터 접근 | Supabase 클라이언트 **3종** — 브라우저 세션 · 서버 쿠키 세션 · service role. 조회는 직접 select, 변이는 직접 write와 RPC **29종** | lib/supabase/{client,server,service}.ts · lib/data/** |
| 데이터베이스 | 테이블 **23** + auth.users · RLS 정책 **66**(+storage.objects **3**) · 함수 **49**(public 40 + private 9, security definer 29) · 트리거 **39** · enum **11**(라벨 42) · 마이그레이션 파일 **51**(적용 **58**) | 라이브 실측 |
| 실시간·파일 | Realtime 등재 **3종**(tasks · notifications · task_links) · Storage 버킷 **1종**(task-files 비공개 10MB · mime 15) | pg_publication_tables · storage.buckets |
| 외부 | Claude(ai SDK + @ai-sdk/anthropic) · 네이버 SMTP(nodemailer) · 공공데이터포털 특일정보 → Nager.Date 폴백 | app/api/summary/route.ts · lib/cron/mailer.ts · lib/cron/sync-holidays.ts |

빌드 설정은 **reactCompiler: true 한 항목뿐**이다(daylog/next.config.ts). 이미지·리라이트·헤더 커스터마이즈를 두지 않으며, 렌더 최적화를 수동 메모이제이션이 아니라 컴파일러에 맡긴다.

---

## 컴포넌트 다이어그램

```mermaid
flowchart TB
  subgraph Browser["브라우저"]
    UI["React 19 화면 20본"]
    RQ["TanStack Query 캐시"]
    RT["Realtime 채널 2종 · 구독 3테이블 · refCount 코어"]
  end

  subgraph Vercel["Vercel — Next.js 16.2"]
    PX["proxy.ts — 세션 갱신 · fail-closed 가드"]
    RH["Route Handler 16본 · runtime nodejs"]
  end

  subgraph Supabase["Supabase — PostgreSQL 17.6"]
    AUTH["Auth (GoTrue)"]
    PGRST["PostgREST — select · RPC 29종"]
    RLS["RLS 88정책 + private 헬퍼 12"]
    FN["함수 49종 · definer 29 · 트리거 39"]
    ST["Storage — task-files"]
    RTS["Realtime — tasks · notifications · task_links"]
  end

  subgraph External["외부"]
    LLM["Claude"]
    SMTP["네이버 SMTP"]
    HOL["공휴일 API"]
  end

  UI --> RQ --> PGRST
  UI --> PX
  PX --> AUTH
  UI --> RH
  RH --> AUTH
  RH --> PGRST
  RH --> LLM
  RH --> SMTP
  RH --> HOL
  PGRST --> RLS --> FN
  UI --> ST
  RTS --> RT --> RQ
```

브라우저는 조회·단순 변이·RPC를 **PostgREST로 직접** 부른다. Route Handler를 거치는 것은 서버 시크릿이 필요하거나(LLM · SMTP · service role) 계정 열거 방지를 위해 응답을 통제해야 하는 경로뿐이다.

---

## 계층 책임

| 계층 | 책임 | 하지 않는 것 |
|------|------|--------------|
| 화면 | 표시 · 입력 수집 · 낙관적 반영 · 역할별 요소 노출 | 권한 판정 · 집계 정의 |
| 프록시 | 세션 쿠키 갱신 · 인증/온보딩/역할 라우트 분기 · 메일 링크 복구 안전망 | 데이터 접근 판정 — 가드 실패는 리다이렉트일 뿐이고 데이터는 RLS가 막는다 |
| Route Handler | 서버 시크릿 사용 · service role 조작 · 크론 진입 · 응답 형태 통제 | 도메인 규칙 재정의 — 권한·상한은 DB 함수가 판정한다 |
| lib/data | 쿼리 키 · 매핑 · 에러 정제 · 캐시 무효화 | 소유자 필터의 최종 보증(RLS가 진다) |
| DB | 행 접근(RLS) · 컬럼 권한(트리거 가드) · 원자 연산(RPC) · 산식과 집계(definer 함수) · 감사 기록 | 표시 서식 |

---

## 핵심 설계 원칙

1. **판정은 DB에서 한다.** 브라우저가 직접 쓰는 경로가 있으므로 애플리케이션 검증을 통제로 삼는 설계를 어디에도 두지 않는다.
2. **유출을 표현할 수 없게 만든다.** 업무 기록 2테이블에 팀 확장 정책을 만들지 않고, 팀 열람은 반환 타입에 memo가 없는 definer 집계 3종으로만 연다.
3. **같은 사실의 정의처를 하나로 둔다.** 효율 분모·산식의 정의처는 private.calc_efficiency_core 하나이며, 세션이 없어 RPC를 부를 수 없는 크론 경로만 lib/work-slots.ts가 같은 규칙을 복제한다.
4. **상한은 원자로 강제한다.** AI 20회/일과 메일 개인 5·전역 500건/일은 DB 함수가 판정하고 앱은 표시만 한다.
5. **집계는 서버에서 한다.** 클라이언트 집계는 표시용 파생값에 한정한다.
6. **좁은 표면이 1차 통제다.** Realtime 등재 3테이블 · Storage 버킷 2종 · 공개 경로 4개 · Route Handler 16본 · 앱 RPC 29종 — 넓히지 않는 것 자체가 방어다. 쓰지 않게 된 표면은 남겨 두지 않고 지운다(0640이 미사용 RPC 6종·버킷 2종·정책 4종을 회수했다).

---

## 횡단 관심사 (cross-cutting)

| 관심사 | 구현 위치 | 규약 |
|--------|-----------|------|
| 인증 세션 | @supabase/ssr 쿠키 세션 · proxy.ts가 갱신·이월 | 리다이렉트도 갱신 쿠키를 이월한다(proxy.ts:61-74) |
| 시간 | timestamptz UTC 저장 · profiles.timezone 표시 · 슬롯 30분 격자 · 시각 입력 10분 · 마감 정시 | 정본 [05_time_and_scheduling.md](./05_time_and_scheduling.md) |
| 에러 | {namespace}.{snake_case} 71종 14네임스페이스 · toApiError 판정 5단 + 도메인별 정제 12종(2026-08-02 refineProjectError·refineDocError·refineMsError·체크리스트 정제 추가) | 정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) |
| 캐시 | TanStack Query staleTime 15초 · 포커스 리페치 없음 · 재시도 1회 · invalidateAll | 정본 [04_request_data_flow.md](./04_request_data_flow.md) |
| 실시간 | 채널명당 refCount 레지스트리 · 첫 소비자만 bind · onReady에서 초기 select | 정본 [10_realtime_storage.md](./10_realtime_storage.md) |
| 감사 | team_access_logs — definer 팀 집계 3종만 기록 | 정본 [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md) |
| 알림 | private.push_notification 단일 진입점 · 발화 트리거 11 · RPC 2 · 라우트 1 | 정본 [../02_features/15_notifications.md](../02_features/15_notifications.md) |

---

## 범위 경계

- **서버 렌더 데이터 페칭을 쓰지 않는다.** 화면 데이터는 브라우저에서 TanStack Query로 가져오며, 서버 컴포넌트는 리다이렉트 스텁·레이아웃 골격에 한정한다.
- **Server Actions를 채택하지 않는다.** 변이는 브라우저 write · RPC · Route Handler 셋으로만 간다.
- **Edge 런타임을 쓰지 않는다.** 전 Route Handler가 nodejs 런타임이다(SMTP · service role · node:crypto 의존).
- **Supabase Edge Function과 pg_cron을 쓰지 않는다.** 정기 실행은 Vercel 크론 4종이다.
- **자기 회원가입 경로를 두지 않는다.** 계정은 관리자 초대로만 생긴다.

---

## 관련 문서

- 인증·세션 흐름 → [02_authn_session.md](./02_authn_session.md)
- 접근 모델 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 배포 구성 → [08_deployment_topology.md](./08_deployment_topology.md)
- 기술결정 → [09_decision_records.md](./09_decision_records.md)
- 스키마 정본 → [../05_database/README.md](../05_database/README.md)
- 기술 스택 → [../08_tech_stack/README.md](../08_tech_stack/README.md)
