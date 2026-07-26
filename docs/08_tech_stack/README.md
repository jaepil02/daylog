# 08_tech_stack — 기술 스택

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-25
> **원천**: 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)) · [../../feature-list.md](../../feature-list.md) 13장(공통 요건) · reference/daylog(구현 자산의 의존성 실측)

DayLog가 채택하는 기술 스택을 계층별로 정리한다. 선정 이유는 [06_decisions_rationale.md](./06_decisions_rationale.md)에, 기술결정 번호(ADR)는 [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)에 둔다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_frontend.md](./01_frontend.md) | Next.js 16.2 App Router · TypeScript strict · Tailwind CSS · Material Symbols · TanStack Query · dnd-kit · Recharts · 간트/WBS 자체 구현 |
| [02_backend_data.md](./02_backend_data.md) | Supabase(PostgreSQL 17 · Auth · RLS · Realtime · Storage) · 데이터 접근 패턴 · RPC · Route Handler |
| [03_llm.md](./03_llm.md) | Vercel AI SDK · @ai-sdk/google · generateObject · Zod · 모델명 env 정본 원칙 |
| [04_mail.md](./04_mail.md) | Nodemailer · 네이버 SMTP · Node.js 런타임 고정 · 발송 상한 |
| [05_tooling_devops.md](./05_tooling_devops.md) | 패키지 관리 · 코드 품질 · 테스트 · Vercel 배포 · 크론 3종 · 로컬 개발 환경 |
| [06_decisions_rationale.md](./06_decisions_rationale.md) | 카테고리별 기술 선정 근거 |

## 핵심 스택 한눈에

| 구분 | 기술 | 역할 |
|------|------|------|
| 프레임워크 | **Next.js 16.2** (App Router) | 풀스택 웹 프레임워크 — 서버 컴포넌트·Route Handlers 통합 |
| 언어 | **TypeScript** (strict) | 전 계층 정적 타입 |
| DB·인증 | **Supabase** (PostgreSQL 17 · Auth · RLS) | 데이터 저장·사용자 인증·행 수준 격리(기본 소유 + 팀 예외) |
| 실시간 | **Supabase Realtime** | 팀 태스크 동기화(RLS가 적용된 구독) |
| 파일 | **Supabase Storage** | 프로필 사진(avatars) · 태스크 첨부(task-files · 비공개) — **버킷 2종** |
| 배포 | **Vercel** | Git 연동 자동 배포 · Cron Jobs 3종 |
| 서버 상태 | **TanStack Query** | 조회·캐싱, 변이 성공 후 무효화 |
| UI 스타일링 | **Tailwind CSS** | 유틸리티 기반 스타일링 |
| 아이콘 | **Material Symbols** | 아이콘 세트 |
| 드래그앤드롭 | **dnd-kit** | 칸반 카드 이동 + 간트 바 기간 조정(포인터 핸들링 재사용) |
| 계획 뷰 | **CSS grid 자체 구현** | 간트·WBS — 외부 간트 라이브러리를 채택하지 않는다 |
| 날짜 | **date-fns** + **date-fns-tz** | UTC 저장·사용자 시간대 표시 |
| 차트 | **Recharts** | 효율 지표·추이 시각화 |
| 스키마 검증 | **Zod** | LLM 구조화 출력(generateObject) 검증·입력 선검증 |
| LLM | **Vercel AI SDK** (ai + @ai-sdk/google) | AI 업무 요약 생성 — 기본 Gemini, env로 교체 |
| 메일 | **Nodemailer** + 네이버 SMTP | 업무 요약 리포트·미기록 리마인더 발송 |

UI 컴포넌트 라이브러리를 별도로 두지 않는다 — Tailwind 유틸리티 + 자체 컴포넌트 + Material Symbols 아이콘으로 구성한다. 팝업 중첩 금지·단일 레이어 정책(미팅 요구 8)을 지키려면 오버레이 스택을 직접 통제해야 하는데, 외부 컴포넌트 라이브러리의 포털·중첩 기본 동작을 우회하는 비용이 자체 구현보다 크다.

## 데이터 접근 3경로

| 경로 | 대상 | 수단 |
|------|------|------|
| 조회 | 전 화면의 읽기 | TanStack Query + Supabase 브라우저 클라이언트 select. 집계는 DB 함수 호출 |
| 변이 | 사용자 데이터 쓰기 | 브라우저 클라이언트 write(RLS + CHECK로 무결성 강제) + 원자·복합 연산 RPC |
| 서버 전용 | LLM · 메일 · 크론 · 관리자 관리 행위 | Route Handler(Node.js 런타임). 서버 시크릿·service role은 이 경로에만 존재한다 |

**Server Actions는 채택하지 않는다.** 세 경로의 성격이 서로 달라 하나의 추상으로 묶으면 어느 쪽도 자연스럽지 않다 — 조회는 캐시 전략이, 변이는 RLS 신뢰가, 서버 전용은 시크릿 격리가 핵심인데 Server Actions는 그중 어느 것도 특별히 유리하게 만들지 않으면서 경계를 흐린다.

## 아키텍처 개요

```mermaid
flowchart TB
    subgraph 클라이언트
        Browser["브라우저<br/>Next.js 16.2 App Router<br/>Tailwind CSS · Material Symbols<br/>TanStack Query · Realtime 구독<br/>dnd-kit · CSS grid 간트 · Recharts"]
    end

    subgraph 서버["서버 (Next.js 16.2)"]
        RH["Route Handlers<br/>Node.js 런타임<br/>LLM · 메일 · 크론 · 관리자"]
    end

    subgraph 외부["외부 서비스"]
        Supabase["Supabase<br/>PostgreSQL 17 · Auth · RLS"]
        Realtime["Supabase Realtime<br/>tasks"]
        Storage["Supabase Storage<br/>버킷 avatars"]
        LLM["LLM 프로바이더<br/>(Vercel AI SDK)"]
        SMTP["네이버 SMTP<br/>Nodemailer"]
        Holiday["공휴일 소스"]
        Vercel["Vercel<br/>자동 배포 · Cron 3종"]
    end

    Browser -->|"조회 select · 변이 write/RPC (RLS + CHECK)"| Supabase
    Browser -->|"구독(RLS 적용)"| Realtime
    Browser -->|"업로드 · 조회"| Storage
    Browser -->|"AI·메일 요청"| RH
    RH --> Supabase
    RH --> LLM
    RH --> SMTP
    RH -->|"주 1회 동기화"| Holiday
    Realtime --> Supabase
    Vercel -->|"UTC 크론 3종"| RH
```

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 12개 |
| 기능 접두사 | 14종 + 화면 코드 전용 ADMIN |
| 기능 | 150개 — P0 62 · P1 70 · P2 18 / 출처: 명세 90 · 결정0725 30 · 미팅0724 22 · 편의 5 · 결정0726 3 |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | 10종 |
| Storage 버킷 | 2종 — avatars(공개 읽기) · task-files(비공개 · 서명 URL) |
| 에러 코드 | 72종 · 13도메인 |
| 역할 | 3단계 — 관리자 ⊃ 팀장 ⊃ 팀원 |
| 완료 기준 | 11항목 (AC-01~11) |
| 스택 표기 | **Next.js 16.2** 로 통일한다 |

## 관련 문서

- [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) — 확정 의사결정 18건(D-01~D-18)
- [../04_architecture/README.md](../04_architecture/README.md) — 시스템 구조·데이터 흐름·ADR
- [../06_api/README.md](../06_api/README.md) — 조회·변이·Route Handler 명세
- [../09_glossary/README.md](../09_glossary/README.md) — 용어·에러코드·단위 사전
