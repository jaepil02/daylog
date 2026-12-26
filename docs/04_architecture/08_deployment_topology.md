# 08 배포 토폴로지 (Deployment Topology)

> **대상**: Vercel·Supabase 2플랫폼 구성 · 런타임 규약 · 크론 등록 · 환경변수 14종과 노출 구분 · Storage/Realtime 프로비저닝 · 마이그레이션 형상 관리
> **작성일**: 2026-07-29
> **개정일**: 2026-12-26 — 운영 종료와 SQL 단일 파일 통합(db_migration/setup.sql) 반영
> **개정일**: 2026-08-01 — 마이그레이션 형상(파일 51 · 적용 58 · 파일 없는 7건)과 Storage/Realtime 프로비저닝(버킷 1 · 정책 3 · 등재 3)을 실측에 맞추고 환경변수를 14종으로 정정했다
> **원천**: daylog/vercel.json · daylog/next.config.ts · daylog/package.json · daylog/src/app/api/** · daylog/src/lib/cron/auth.ts · daylog/src/lib/supabase/service.ts · db_migration/*.sql 51파일 · 라이브 supabase_migrations·storage.buckets·pg_publication_tables 실측(2026-08-01)

DayLog는 **Vercel**(Next.js 애플리케이션 · 크론)과 **Supabase**(PostgreSQL 17.6 · Auth · Realtime · Storage) 두 플랫폼에 배포하는 구조다. **현재는 운영하지 않으며** 본문의 라이브 수치는 운영 당시 기록이다. 별도 서버·컨테이너 인프라를 두지 않으며 외부 의존은 Claude · 네이버 SMTP · 공휴일 API 셋이다.

**pg_cron과 Supabase Edge Function은 쓰지 않는다.** 정기 실행의 단일 등록처는 vercel.json이고, 서버 로직의 단일 실행처는 Next.js Route Handler다.

---

## 배포 다이어그램

```mermaid
flowchart LR
  subgraph V["Vercel"]
    APP["Next.js 16.2 앱<br/>reactCompiler"]
    PROXY["proxy.ts"]
    API["Route Handler 16본<br/>runtime nodejs"]
    CRON["Vercel Cron 3종"]
  end

  subgraph S["Supabase 프로젝트"]
    PG["PostgreSQL 17.6<br/>테이블 30 · 정책 88 · 함수 71"]
    GT["Auth (GoTrue)"]
    RTM["Realtime<br/>tasks · notifications · task_links"]
    STG["Storage<br/>task-files"]
  end

  subgraph X["외부"]
    G["Claude"]
    N["네이버 SMTP"]
    H["공휴일 API 2원천"]
  end

  APP --> PROXY --> GT
  APP --> PG
  APP --> RTM
  APP --> STG
  APP --> API
  CRON --> API
  API --> PG
  API --> GT
  API --> G
  API --> N
  API --> H
```

---

## 배포 구성

| 항목 | 값 |
|------|-----|
| 앱 플랫폼 | Vercel — Next.js 16.2.10 · React 19.2.4 · Node 런타임 |
| 빌드 | next build. next.config.ts의 유일한 설정은 reactCompiler: true다 |
| 폰트 | @fontsource-variable 패키지로 **셀프호스팅**한다 — 빌드 시점 외부 폰트 네트워크 의존이 없다 |
| DB 플랫폼 | Supabase — PostgreSQL 17.6. 설치 확장은 Supabase 기본 5종뿐이며 프로젝트가 추가 설치한 확장은 없다 |
| 런타임 | 전 Route Handler가 nodejs. maxDuration은 크론 4본 300 · 요약 1본 60이며 나머지 11본은 선언하지 않는다 |
| 세션 | @supabase/ssr 쿠키 세션. Auth Redirect URLs가 NEXT_PUBLIC_SITE_URL과 일치해야 한다 |
| 롤 타임아웃 | Supabase 기본값 — anon 3초 · authenticated 8초 statement_timeout |

---

## 크론 등록

vercel.json이 크론 4종을 등록한다(스케줄과 환산은 [05_time_and_scheduling.md](./05_time_and_scheduling.md)의 표가 정본이다).

**크론 인증 계약**

| 항목 | 규약 |
|------|------|
| 형식 | Authorization: Bearer {CRON_SECRET}. 쿼리 파라미터 방식은 로그·리퍼러 노출 위험 때문에 쓰지 않는다 |
| 비교 | node:crypto의 상수 시간 비교. 길이가 다르면 비교 자체를 하지 않는다 |
| 미설정 | **fail-closed 503** — 401(시크릿 불일치)과 구분해 "서버 미구성"을 로그에서 분간한다 |
| 불일치 | 401 |

세 라우트를 하나로 묶지 않는 이유는 실패 격리다 — 메일 발송 실패가 공휴일 동기화를 막지 않고, 실행 로그도 경로별로 분리된다.

---

## 환경변수 14종

코드가 실제로 읽는 것을 전수로 센 값이다(daylog/src의 process.env 참조 29곳 → 키 14종). 이 중 **배포 환경에 설정하는 것은 13종**이고 NODE_ENV는 프레임워크가 제공한다.

| 변수 | 노출 | 폴백 | 비고 |
|------|------|------|------|
| NEXT_PUBLIC_SUPABASE_URL | **공개** | 없음 | 프록시·클라이언트·서버·service role 전부가 쓴다 |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | **공개** | 없음 | RLS 전제의 공개 키 |
| SUPABASE_SERVICE_ROLE_KEY | 서버 전용 | 없음 — **미설정 시 클라이언트 생성이 throw** | RLS 우회. Route Handler에서만 import한다 |
| NEXT_PUBLIC_SITE_URL | **공개** | 라우트는 요청 origin · 메일은 localhost · 클라이언트는 window origin | 초대·복구 링크 도메인의 정본 |
| LLM_MODEL | 서버 전용 | GA 폴백 상수 | 무효 ID면 GA 모델로 1회 재시도한다 |
| LLM_API_KEY | 서버 전용 | 없음 — 미설정 시 500 | 상한 소모 전에 끊는다 |
| NAVER_SMTP_HOST | 서버 전용 | 없음 | — |
| NAVER_SMTP_PORT | 서버 전용 | 465 | secure 고정 |
| NAVER_SMTP_USER | 서버 전용 | 빈 값 | 발신자 주소로도 쓰인다 |
| NAVER_SMTP_PASS | 서버 전용 | 없음 | — |
| MAIL_FROM | 서버 전용 | 빈 값 → SMTP 계정 | 네이버는 발신 이메일이 인증 계정과 일치해야 한다 |
| CRON_SECRET | 서버 전용 | 없음 — **미설정 시 fail-closed 503** | Bearer · 상수 시간 비교 |
| HOLIDAY_API_KEY | 서버 전용 | 없음 → 키 불요 공개 API 폴백 | 1순위 공공데이터포털 특일정보 |
| NODE_ENV | — | Next 기본 | 프레임워크 제공값. 간트 컴포넌트가 개발 모드 분기에만 쓴다 |

- **NEXT_PUBLIC_ 접두가 붙은 넷만 클라이언트 번들에 들어간다.** 나머지 아홉은 서버 전용이며 시크릿 4종(SUPABASE_SERVICE_ROLE_KEY · CRON_SECRET · LLM_API_KEY · NAVER_SMTP_PASS)은 전부 서버 전용 모듈에서만 참조된다.
- LLM_PROVIDER는 코드에 존재하지 않는다 — Claude 단일 연동이라 분기 축이 없다. 설정해도 동작에 영향을 주지 않는다.
- **SUPABASE_SERVICE_ROLE_KEY가 없으면 클라이언트 생성이 throw된다.** Route Handler가 이 예외를 잡지 않으므로 응답이 {code, message} 규격이 아니라 500이 된다 — admin 라우트 7본과 메일·크론이 이 제약을 함께 받는다. requireAdmin()이 service role 생성보다 **앞**이라 비admin은 그대로 403을 받으므로 권한 경계는 무르지 않는다.

---

## Storage·Realtime 프로비저닝

| 자원 | 상태 |
|------|------|
| task-files 버킷 | 비공개 · 10MB · mime 15종 허용 · 정책 3개(UPDATE 없음). 경로 규약은 {task_id}/{uuid}_{file_name}. 현재 객체 0건 |
| storage.objects 정책 | **3개** — 전부 task-files. avatars 정책 4종은 0640에서 버킷과 함께 삭제됐다 |
| Realtime publication | public.tasks · public.notifications · public.task_links **3건** 등재. 전체 테이블 등재가 아니다 |

버킷과 storage 정책의 최초 생성처는 마이그레이션 1000이다. 이 파일은 원본이 저장소에 남지 않아 **2026-07-28에 라이브를 조회해 재구성한 복원본**이며 파일 헤더가 그 사실을 명시한다. notifications의 realtime 등재는 0600이, task_links 등재는 0680이 수행한다. 0640이 avatars·task-attachments 버킷 행을 지울 때는 storage.protect_delete() 트리거를 우회해야 해서 그 부분만 마이그레이션 트랜잭션과 분리해 적용했다.

---

## 스키마 형상 관리

스키마는 db_migration/setup.sql 파일 하나로 관리한다. 빈 Supabase 프로젝트에 한 번 실행하면 스키마 · 권한 · 버킷 · Realtime 등재 · 초기 데이터가 모두 만들어지며, 전체가 한 트랜잭션이라 실패하면 아무것도 남지 않는다.

2026-12-26 이전의 번호별 파일과 적용 이력은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)에 기록으로 남긴다.

---

## 배포 체크리스트

1. Vercel 환경변수 13종을 환경별로 설정한다 — NEXT_PUBLIC_ 넷 외에는 서버 전용으로 둔다(NODE_ENV는 프레임워크가 제공한다).
2. Supabase Auth의 Redirect URLs에 NEXT_PUBLIC_SITE_URL 기반 /invite · /reset-password를 등록한다.
3. 빈 Supabase 프로젝트에 db_migration/setup.sql을 실행하고 시스템 관리자 비밀번호를 정한다(루트 README의 시작하기).
4. Storage 버킷 3종과 정책 9개, Realtime 등재 3건을 확인한다.
5. CRON_SECRET을 설정한다 — 없으면 크론 4본이 전부 503으로 닫힌다.
6. 크론 4종이 등록됐는지 Vercel 대시보드에서 확인하고 각 라우트를 dry 모드로 1회 호출해 판정 결과를 확인한다.
7. 관리자 계정 1개 이상이 존재하는지 확인한다 — 마지막 관리자 보호 가드가 걸려 있어 0명이 되면 관리 기능이 잠긴다.

---

## 관련 문서

- 시스템 구조 → [01_system_architecture.md](./01_system_architecture.md)
- 시크릿 취급 → [../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)
- 마이그레이션·시드 정본 → [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)
- Realtime·Storage → [10_realtime_storage.md](./10_realtime_storage.md)
- 크론 API → [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md)
- 도구·운영 스택 → [../08_tech_stack/05_tooling_devops.md](../08_tech_stack/05_tooling_devops.md)
