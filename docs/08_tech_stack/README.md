# 08_tech_stack — 기술 스택

> **대상**: DayLog(데이로그) — 30분 단위 업무 기록·AI 요약·효율 지표에 팀 협업과 인앱 알림을 더한 사내 업무관리 웹 서비스
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 실측 반영(테이블 25 · RLS 74+3 · 함수 61 · RPC 23 · 에러 코드 61 · enum 13/50 · 기능 177 · 화면 23본)
> **개정일**: 2026-08-01 — 2026-08-01 라이브 실측(테이블23·RLS66+3·함수49·RPC19·에러코드55 등)과 @dhx/trial-gantt 신규 의존성으로 전 절 정합
> **원천**: daylog/package.json · daylog/next.config.ts · daylog/vercel.json · [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) · .omc/handoffs/asbuilt/{app_facts,db_facts,component_facts}.md

DayLog가 채택하는 기술 스택을 계층별로 정리한다. 선정 이유는 [06_decisions_rationale.md](./06_decisions_rationale.md)에, 기술결정 번호(ADR)는 [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)에 둔다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_frontend.md](./01_frontend.md) | Next.js 16.2.10 · React 19.2.4 · reactCompiler · Tailwind v4 · fontsource 셀프호스팅 · material-symbols · TanStack Query 5 · dnd-kit(칸반 전용) · **@dhx/trial-gantt(DHTMLX, 간트)** · Recharts · date-fns · WBS 자체 구현 |
| [02_backend_data.md](./02_backend_data.md) | Supabase(PostgreSQL 17.6 · Auth · RLS · Realtime · Storage) · @supabase/ssr·supabase-js · 클라이언트 3종 · 데이터 접근 패턴 · RPC 29종 · Route Handler 16본 |
| [03_llm.md](./03_llm.md) | ai SDK 7 · @ai-sdk/anthropic(Claude) · generateObject · Zod 4 · env 모델명 정본 · GA 폴백 |
| [04_mail.md](./04_mail.md) | nodemailer 9 · 네이버 SMTP 465 · Node.js 런타임 고정 · 발송 상한 · env 4종 |
| [05_tooling_devops.md](./05_tooling_devops.md) | npm · @dhx 사설 레지스트리(.npmrc) · TypeScript 5 · ESLint 9 · Vercel 배포 · 크론 4종 · db_migration 수동 적용 체계(파일 71 · 적용 70) · 테스트 러너 없음(실브라우저+DB 대조 검증) |
| [06_decisions_rationale.md](./06_decisions_rationale.md) | 카테고리별 기술 선정 근거(간트 DHTMLX 전환 포함) |

## 핵심 스택 한눈에

| 구분 | 기술 | 역할 |
|------|------|------|
| 프레임워크 | **Next.js 16.2**(16.2.10, App Router) | 풀스택 웹 프레임워크 — 서버 컴포넌트·Route Handlers 통합, proxy.ts(구 middleware) |
| 런타임 라이브러리 | **React 19.2**(19.2.4) | Next.js 16.2가 요구하는 버전 축 |
| 언어 | **TypeScript**(strict, ^5) | 전 계층 정적 타입 |
| DB·인증 | **Supabase**(PostgreSQL 17.6 · Auth · RLS) | 데이터 저장·사용자 인증·행 수준 격리(기본 소유 + 팀 예외) |
| 실시간 | **Supabase Realtime** | tasks · notifications · task_links **3채널**(RLS 적용 구독) |
| 파일 | **Supabase Storage** | task-files(비공개) — 정본 **1버킷**. avatars는 0640에서 카탈로그 삭제 |
| 배포 | **Vercel** | Git 연동 자동 배포 · Cron Jobs 3종 |
| 서버 상태 | **TanStack Query 5** | 조회·캐싱, 변이 성공 후 무효화 |
| UI 스타일링 | **Tailwind CSS v4** | 유틸리티 기반 스타일링 |
| 아이콘 | **material-symbols** | 아이콘 세트 |
| 폰트 | **@fontsource-variable/noto-sans-kr** | 셀프호스팅(next/font/google 대체) |
| 드래그앤드롭 | **dnd-kit** | **칸반 카드 이동 전용**(BoardCard·BoardColumn·BoardView) |
| 간트 | **@dhx/trial-gantt**(DHTMLX Gantt, trial) | 바 드래그·리사이즈·선후행 링크·언두/리두·리소스 부하 히스토그램. 간트 자체 CSS grid 구현에서 전환(2026-07-31) |
| WBS | **트리 테이블 자체 구현** | 들여쓰기 + 인라인 편집. 외부 라이브러리 미채택 |
| 날짜 | **date-fns 4** + **date-fns-tz 3** | UTC 저장·사용자 시간대 표시 |
| 차트 | **Recharts 3** | 효율 지표·추이 시각화 |
| 스키마 검증 | **Zod 4** | LLM 구조화 출력(generateObject) 검증·입력 선검증 |
| LLM | **ai 7** + **@ai-sdk/anthropic** | AI 업무 요약 생성 — Claude 단일 연동, 모델명은 env 정본 |
| 메일 | **nodemailer 9** + 네이버 SMTP | 업무 요약 리포트·미기록 리마인더 발송 |

UI 컴포넌트 라이브러리를 별도로 두지 않는다 — Tailwind 유틸리티 + 자체 컴포넌트 + material-symbols 아이콘으로 구성한다.

## 데이터 접근 3경로

| 경로 | 대상 | 수단 |
|------|------|------|
| 조회 | 전 화면의 읽기 | TanStack Query + Supabase 브라우저 클라이언트 select. 집계는 DB 함수 호출 |
| 변이 | 사용자 데이터 쓰기 | 브라우저 클라이언트 write(RLS + CHECK로 무결성 강제) + 원자·복합 연산 RPC(앱 호출 19종) |
| 서버 전용 | LLM · 메일 · 크론 · 관리자 관리 행위 | Route Handler(Node.js 런타임, 16본). 서버 시크릿·service role은 이 경로에만 존재한다 |

**Server Actions는 채택하지 않는다.**

## 아키텍처 개요

```mermaid
flowchart TB
    subgraph 클라이언트
        Browser["브라우저<br/>Next.js 16.2 App Router<br/>Tailwind CSS v4 · material-symbols<br/>TanStack Query 5 · Realtime 구독 3종<br/>dnd-kit(칸반) · DHTMLX Gantt(간트) · WBS 자체구현 · Recharts"]
    end

    subgraph 서버["서버 (Next.js 16.2)"]
        RH["Route Handlers 16본<br/>Node.js 런타임<br/>LLM · 메일 · 크론 · 관리자"]
    end

    subgraph 외부["외부 서비스"]
        Supabase["Supabase<br/>PostgreSQL 17.6 · Auth · RLS"]
        Realtime["Supabase Realtime<br/>tasks · notifications · task_links"]
        Storage["Supabase Storage<br/>task-files"]
        LLM["Claude<br/>(ai SDK + @ai-sdk/anthropic)"]
        SMTP["네이버 SMTP<br/>nodemailer"]
        Holiday["공휴일 소스"]
        Vercel["Vercel<br/>자동 배포 · Cron 3종"]
    end

    Browser -->|"조회 select · 변이 write/RPC 29종 (RLS + CHECK)"| Supabase
    Browser -->|"구독(RLS 적용)"| Realtime
    Browser -->|"업로드 · 조회"| Storage
    Browser -->|"AI·메일 요청"| RH
    RH --> Supabase
    RH --> LLM
    RH --> SMTP
    RH -->|"주 1회 동기화"| Holiday
    Realtime --> Supabase
    Vercel -->|"UTC 크론 4종"| RH
```

## 고정 기준(전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 14개 |
| 기능 접두사 | 17종 + 화면 코드 전용 ADMIN·PROJ |
| 기능 | 201개 |
| 화면 | 23본 |
| 테이블 | 25개 + Supabase 관리 auth.users |
| enum | 13종 · 라벨 50 |
| Storage 버킷 | 정본 2종 — task-files(10MB) · project-docs(50MB · HWP 포함). 둘 다 비공개 · 60초 서명 URL |
| 에러 코드 | 61종 · 13네임스페이스 |
| 알림 kind | 19종(그룹 4) · 발화 트리거 11 |
| 역할 | 3단계 — 관리자 ⊃ 팀장 ⊃ 팀원 |
| 스택 표기 | **Next.js 16.2** 로 통일한다 |

## 관련 문서

- [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) — 확정 의사결정 D-01~D-23
- [../04_architecture/README.md](../04_architecture/README.md) — 시스템 구조·데이터 흐름·ADR
- [../06_api/README.md](../06_api/README.md) — 조회·변이·Route Handler 명세
- [../09_glossary/README.md](../09_glossary/README.md) — 용어·에러코드·단위 사전
