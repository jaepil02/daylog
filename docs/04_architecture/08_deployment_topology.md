# 08 배포 토폴로지 (Deployment Topology)

> **대상**: Vercel·Supabase 배포 구성 · 크론 등록 · Storage/Realtime 토폴로지 · 환경변수 목록과 클라이언트 노출 구분 · 마이그레이션 형상 관리
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — task-files 버킷 프로비저닝 항목 추가 · 테이블 22 · 정책 62 반영(ADR-27)
> **원천**: .omc/handoffs/design_contract.md(10절 기술 스택 · D-13 · D-15) · .omc/handoffs/rbac_task_creation_change.md(5-4절 버킷 규약) · [09_decision_records.md](./09_decision_records.md)(ADR-01·18·19·23·27) · [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) · [../../reference/docs/04_architecture/08_deployment_topology.md](../../reference/docs/04_architecture/08_deployment_topology.md)(형식 정본)

DayLog는 **Vercel**(Next.js 16.2 애플리케이션 · 크론)과 **Supabase**(PostgreSQL 17 · Auth · Realtime · Storage) 두 플랫폼에 배포한다. 별도 서버·컨테이너 인프라를 두지 않으며, 외부 의존은 LLM 프로바이더 · 네이버 SMTP · 공공 특일 정보 셋이다.

본 문서는 **배포 계획**이다 — 구현 착수 전이므로 운영 URL·실측 수치를 담지 않고 구성과 계약만 고정한다.

---

## 배포 다이어그램

```mermaid
flowchart LR
    subgraph V["Vercel"]
        APP["Next.js 16.2 애플리케이션<br/>서버 컴포넌트 · 프록시"]
        RH["Route Handler (Node.js)<br/>/api/summary · /api/mail/send<br/>/api/cron/* · /api/admin/*"]
        CR["크론 3종 — 분리 등록"]
    end

    subgraph S["Supabase"]
        PG[("PostgreSQL 17<br/>22테이블 · RLS 62정책<br/>함수 계층")]
        AU["Auth — 세션·초대·ban"]
        RT["Realtime — tasks publication"]
        ST["Storage — avatars · task-files"]
    end

    subgraph X["외부"]
        LLM["LLM 프로바이더"]
        SM["네이버 SMTP"]
        HL["공공 특일 정보"]
    end

    B["브라우저"] --> APP
    B -->|select · write · rpc| PG
    B --> AU
    B <--> RT
    B --> ST
    APP --> AU
    RH --> PG
    RH --> LLM
    RH --> SM
    CR --> RH
    RH --> HL
    RT --- PG
```

---

## 배포 구성

| 항목 | 구성 |
|------|------|
| 애플리케이션 | Vercel — Next.js 16.2 App Router. 프리뷰·운영 환경을 브랜치 기준으로 분리한다 |
| 런타임 | 기본은 플랫폼 기본값을 쓰되 **Route Handler 6종은 Node.js 런타임을 명시**한다(메일 SMTP·LLM SDK·service role 경로) |
| 데이터 | Supabase PostgreSQL 17. gen_random_uuid()가 코어 제공이라 별도 확장이 필요 없다 |
| 인증 | Supabase Auth — 이메일·비밀번호 · 초대 발급 · 비밀번호 재설정 · 계정 비활성화 |
| 실시간 | Supabase Realtime — **publication 대상 tasks 1테이블** |
| 저장소 | Supabase Storage — **버킷 2종**(avatars 공개 읽기 · task-files 비공개) |
| 크론 | Vercel 크론 **3개 분리 등록** |
| 환경 분리 | 운영·프리뷰의 Supabase 프로젝트와 SMTP 계정을 분리하는 것을 기본으로 한다 — 프리뷰가 운영 데이터를 읽거나 실제 메일을 보내지 않게 한다 |

---

## 크론 등록 (분리 3개 · ADR-23)

| 라우트 | 주기(UTC) | 대응 현지 시각대 | 우선순위 |
|--------|-----------|-----------------|:--------:|
| GET /api/cron/sync-holidays | 주 1회 | 주말 오후 창 | P1 |
| GET /api/cron/daily-report | 매일 오전 창 | 현지 업무 종료 시간대 | P2 |
| GET /api/cron/log-reminder | 매일 낮 창 | 현지 저녁 시간대 | P2 |

- **각각 독립 라우트로 등록한다.** 한 라우트에서 시각으로 분기하면 그 라우트의 장애가 세 작업을 함께 죽이고 로그·재실행 단위가 흐려진다.
- 스케줄 표현식은 **UTC 고정**이며 지정 시각 정각이 아니라 **시 단위 실행 창**을 전제한다 — 분 단위 정확도를 요구하는 설계를 두지 않는다.
- 인증은 세 라우트 공용으로 **Bearer CRON_SECRET** 검증이며 불일치는 cron.unauthorized(401)다.
- 실행 시간 상한이 있으므로 대상이 많은 작업은 배치로 나누고 **멱등 재개**를 기본으로 한다.

---

## Storage·Realtime 토폴로지

### Storage — 버킷 2종 (ADR-19 · ADR-27)

**avatars — 공개 읽기**

| 항목 | 구성 |
|------|------|
| 경로 규약 | {user_id}/{filename} — 첫 세그먼트가 소유자 판정 축이다 |
| 읽기 | 인증 사용자 전원(팀 화면·담당자 표시·카드 아바타) |
| 쓰기·삭제 | 경로 첫 세그먼트가 auth.uid()와 일치하는 본인 또는 admin |
| 저장 값 | profiles.avatar_url에는 **경로만** 저장한다. URL은 조회 시점에 만든다 |

**task-files — 비공개**

| 항목 | 구성 |
|------|------|
| 공개 여부 | **public = false**. avatars와 다르다 |
| 경로 규약 | {task_id}/{uuid}_{file_name} — 첫 세그먼트가 task_id다 |
| 읽기 | 경로 첫 세그먼트 태스크가 **invoker RLS로 보이는 사용자**. 다운로드는 **수명 60초 서명 URL** |
| 쓰기 | 그 태스크 담당자에 대해 private.is_my_member가 참인 사용자(팀장·관리자) |
| 삭제 | 업로더 본인 또는 위 쓰기 권한자 |
| 상한 | **file_size_limit 10MB** · **allowed_mime_types 허용 목록** |
| 저장 값 | task_attachments에 경로·표시명·크기·형식을 담는다. 서명 URL은 저장하지 않는다 |

- **프로비저닝은 두 버킷 모두 SQL 마이그레이션 범위 밖**이다 — Supabase Storage 설정으로 만들고 배포 체크리스트에 등재한다. task-files는 버킷·정책에 더해 **용량 상한과 MIME 허용 목록까지** 설정해야 1차 상한이 성립한다.

### Realtime — 팀 동기화 한정 (ADR-18)

| 항목 | 구성 |
|------|------|
| publication | **tasks 1테이블**. 채팅·알림 push 용도로 확대하지 않는다 |
| 권한 | 별도 구독 권한 체계를 만들지 않는다 — RLS를 그대로 적용받는 전송 경로다 |
| 전제 DDL | publication 등록 · 대상 테이블 grant · RLS 활성이 함께 서 있어야 구독이 성립한다 |
| 한도 | 동시 커넥션·메시지 수는 플랜 한도에 걸리므로 **구독 대상을 늘리지 않는 것이 1차 통제**다 |
| DELETE | DELETE 이벤트에는 RLS가 적용되지 않으므로 구독으로 처리하지 않는다 |

---

## 환경변수 목록·클라이언트 노출 구분

NEXT_PUBLIC_ 접두가 붙은 변수만 클라이언트 번들에 포함된다. 민감 키는 접두 없이 서버 전용으로 둔다.

| 변수 | 노출 | 용도·근거 |
|------|:----:|----------|
| NEXT_PUBLIC_SUPABASE_URL | 클라이언트 | 프로젝트 URL(공개 가능) |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | 클라이언트 | 조회·변이용. 권한은 RLS가 제한한다 |
| NEXT_PUBLIC_SITE_URL | 클라이언트 | 메일 링크 base. 배포 시 설정 |
| SUPABASE_SERVICE_ROLE_KEY | **서버 전용** | RLS 우회 키. 크론·메일 원장·계정 관리 Route Handler 전용. 클라이언트 컴포넌트에서 import되지 않도록 모듈을 분리한다 |
| LLM_PROVIDER · LLM_MODEL | **서버 전용** | 프로바이더·모델 분리(모델명 하드코딩 금지) |
| LLM_API_KEY | **서버 전용** | 노출 시 무단 사용 |
| SMTP_HOST · SMTP_PORT · SMTP_USER · SMTP_PASS | **서버 전용** | 네이버 SMTP 자격. 비밀번호는 앱 비밀번호 |
| MAIL_FROM | 서버 전용(선택) | 발신자 표기. 인증 계정과 일치해야 거부되지 않는다 |
| CRON_SECRET | **서버 전용** | 크론 요청 인증(3종 공용) |

- **anon 키와 service role 키의 노출 경계가 다른 이유**: anon 키는 공개돼도 RLS가 소유자 격리를 강제하지만, service role 키는 RLS를 우회하므로 노출 시 전체 격리가 무너진다.
- Supabase 클라이언트는 **브라우저 · 서버 쿠키 · service role 세 종으로 모듈을 분리**한다.
- 저장소에는 값 없는 **.env.example**만 두고 실제 값은 플랫폼 환경변수로 관리한다.

---

## 마이그레이션 형상 관리

| 항목 | 규약 |
|------|------|
| 경로 | **supabase/migrations/** |
| 파일명 | **NNNN_{snake_case_name}.sql**(4자리 번호 접두). 번호가 실행 순서다 |
| 채번 | 이 프로젝트용으로 **0001부터 새로 채번**한다 |
| 구간 | 0001~0009 기반 · 0010~0109 테이블 · 0110~0199 인덱스 · 0200~0299 RLS · 0300~0399 트리거 · 0400~0499 함수 · 0500~0599 RPC · 0900~0999 시드 |
| 수정 금지 | 한번 적용한 마이그레이션은 고치지 않고 **새 번호의 보정 파일**을 추가한다 |
| 재적용 안전 | IF NOT EXISTS · CREATE OR REPLACE · DO 블록 멱등화 |
| 단일 배치 | **0200 → 0210 → 0300 → 0310을 연속 적용**하고 그 사이에 애플리케이션 트래픽을 받지 않는다 — 정책은 열렸는데 컬럼 가드가 아직 없는 창을 만들지 않기 위해서다 |

파일 목록·실행 순서·시드 규약의 정본은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)다.

---

## 배포 체크리스트

| # | 항목 | 확인 |
|:-:|------|------|
| 1 | 마이그레이션 전량 적용 · 검수 기준 8항 통과 | RLS 미활성 0 · **정책 62** · definer 17 · calc_efficiency 인자 2 등 |
| 2 | 조직 시드 성공 | app_settings 1행 · 활성 categories ≥ 1 · profiles.is_admin = true ≥ 1 |
| 3 | Storage **avatars** 버킷·정책 생성 | SQL 범위 밖이므로 별도 확인 |
| 4 | Storage **task-files** 버킷 생성 | **public = false**로 생성됐는지 확인 — 공개로 만들면 서명 URL 규약이 무의미해진다 |
| 5 | task-files **용량 상한·MIME 허용 목록** 설정 | file_size_limit **10MB** · allowed_mime_types 허용 목록. 비어 있으면 1차 상한이 없는 상태다 |
| 6 | task-files **접근 정책 4종** 생성 | 읽기(경로 첫 세그먼트 태스크의 invoker 가시성) · 쓰기·삭제(is_my_member) · 업로더 본인 삭제. SQL 범위 밖이라 정책 표현식을 직접 확인한다 |
| 7 | Realtime publication에 tasks 등록 | 구독 성립 전제 DDL 3종. **tasks 외 테이블을 올리지 않았는지 함께 확인** |
| 8 | 환경변수 설정 | 서버 전용 변수에 NEXT_PUBLIC_ 접두가 붙지 않았는지 확인 |
| 9 | **빌드 산출물 시크릿 스캔** | 클라이언트 청크에서 service role·LLM·SMTP 문자열 0건 |
| 10 | 크론 3개 등록 | 라우트·주기·CRON_SECRET |
| 11 | Route Handler 런타임 Node.js 지정 | 메일·LLM·관리 경로 |
| 12 | 교차 계정·교차 팀 차단 게이트 실행 | 2팀 4역할 + admin 계정 |

- **3~6이 전부 SQL 범위 밖**이다. 누락되면 마이그레이션 검수는 통과하는데 프로필 사진 업로드와 태스크 첨부만 조용히 실패한다 — 체크리스트가 유일한 확인 수단인 항목이다.

---

## 관련 문서

- 전체 구조 → [01_system_architecture.md](./01_system_architecture.md)
- 크론 시각 규약 → [05_time_and_scheduling.md](./05_time_and_scheduling.md)
- Realtime·Storage 설계 → [10_realtime_storage.md](./10_realtime_storage.md)
- 마이그레이션·시드 정본 → [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)
- 시크릿·키 관리 → [../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)
- 기술 스택 → [../08_tech_stack/README.md](../08_tech_stack/README.md)
