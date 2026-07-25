# 16. 공식 참고 자료 (Official References)

> **대상**: DayLog — 구현 근거가 되는 프레임워크·SDK·라이브러리 공식 문서 링크
> **작성일**: 2026-07-25
> **원천**: [../08_tech_stack/README.md](../08_tech_stack/README.md) · 설계 문서군 작업 계약 10절 기술 스택 · 각 REQ 근거

본 파일은 docs/ 전체에서 **외부 URL이 허용되는 유일한 문서**다. 구현 시 SDK·프레임워크·라이브러리 사용법은 기억이 아니라 아래 공식 문서로 확인한다. 각 링크가 근거하는 REQ를 함께 표기해 요구사항과 공식 근거를 연결한다. 링크는 레이블 붙인 형식으로만 적고 맨 URL을 쓰지 않는다.

---

## 프레임워크·런타임

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Next.js 16.2 (App Router) | [Next.js 문서](https://nextjs.org/docs) | REQ-TEC-02 · REQ-CMN-02 |
| App Router 라우팅·레이아웃 | [Routing 가이드](https://nextjs.org/docs/app/building-your-application/routing) | REQ-AUTH-05 · REQ-BOARD-11 |
| Route Handlers | [Route Handlers 가이드](https://nextjs.org/docs/app/building-your-application/routing/route-handlers) | REQ-AI-03 · REQ-MAIL-01 · REQ-AUTH-10 |
| 미들웨어(보호 라우트 가드) | [Middleware 가이드](https://nextjs.org/docs/app/building-your-application/routing/middleware) | REQ-AUTH-04·05 |
| TypeScript strict 설정 | [TypeScript 가이드](https://nextjs.org/docs/app/api-reference/config/typescript) | REQ-TEC-01 |

---

## Supabase (Auth · RLS · 함수 · Storage)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Supabase Auth | [Auth 가이드](https://supabase.com/docs/guides/auth) | REQ-AUTH-01·07·11 |
| 사용자 초대(관리 API) | [Admin API — inviteUserByEmail](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail) | REQ-AUTH-09 · REQ-ONB-04 |
| 서버 사이드 인증(@supabase/ssr) | [Next.js 서버 사이드 Auth](https://supabase.com/docs/guides/auth/server-side/nextjs) | REQ-AUTH-03·04 |
| Row Level Security | [RLS 가이드](https://supabase.com/docs/guides/database/postgres/row-level-security) | REQ-GLB-02·07·11 · REQ-AUTH-06 |
| 데이터 API(조회·변이) | [JavaScript 클라이언트 레퍼런스](https://supabase.com/docs/reference/javascript/select) | REQ-LOG-03 · REQ-BOARD-03 · REQ-SET-01 |
| Database Functions·RPC | [Database Functions 가이드](https://supabase.com/docs/guides/database/functions) | REQ-EFF-04 · REQ-LOG-06 |
| SECURITY INVOKER · DEFINER | [PostgreSQL CREATE FUNCTION](https://www.postgresql.org/docs/current/sql-createfunction.html) | REQ-EFF-04 · REQ-GLB-07·19 |
| 재귀 CTE(WBS 계층 코드) | [PostgreSQL WITH 질의](https://www.postgresql.org/docs/current/queries-with.html) | REQ-BOARD-17 |
| date_bin(30분 그리드 판정) | [PostgreSQL 날짜·시간 함수](https://www.postgresql.org/docs/current/functions-datetime.html) | REQ-GLB-04 |
| 마이그레이션 | [Database Migrations 가이드](https://supabase.com/docs/guides/deployment/database-migrations) | REQ-TEC-01 |
| Storage 접근 제어 | [Storage 접근 제어 가이드](https://supabase.com/docs/guides/storage/security/access-control) | REQ-SET-02·03 · REQ-TEC-07 |
| Realtime 구독 | [Realtime Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) | REQ-TEAM-20 · REQ-NFR-07 |
| 인증 메일 SMTP 설정 | [Custom SMTP 가이드](https://supabase.com/docs/guides/auth/auth-smtp) | REQ-AUTH-09 · REQ-AUTH-07 |

---

## Vercel (배포 · 크론 · 런타임)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Vercel Cron Jobs | [Cron Jobs 가이드](https://vercel.com/docs/cron-jobs) | REQ-TEC-04 · REQ-MAIL-05·08 |
| 크론 관리·시간대(UTC) | [Cron Jobs 관리](https://vercel.com/docs/cron-jobs/manage-cron-jobs) | REQ-TEC-04 |
| Node.js 런타임 | [Node.js 런타임 문서](https://vercel.com/docs/functions/runtimes/node-js) | REQ-TEC-02 · REQ-MAIL-01 · REQ-AI-03 |
| 함수 설정·실행 시간 | [Functions 설정 문서](https://vercel.com/docs/functions/configuring-functions/duration) | REQ-TEC-04 · REQ-NFR-06 |
| 환경 변수 | [Environment Variables 문서](https://vercel.com/docs/projects/environment-variables) | REQ-TEC-03 · REQ-GLB-13 |

---

## LLM (Vercel AI SDK · Zod)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Vercel AI SDK | [AI SDK 문서](https://ai-sdk.dev/docs) | REQ-AI-03·04 |
| generateObject(구조화 출력) | [generateObject 레퍼런스](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-object) | REQ-AI-04 · REQ-GLB-12 |
| Google Generative AI 프로바이더 | [@ai-sdk/google 문서](https://ai-sdk.dev/providers/ai-sdk-providers/google-generative-ai) | REQ-AI-11 · REQ-GLB-13 |
| 프로바이더 교체 개요 | [AI SDK Providers 개요](https://ai-sdk.dev/providers/ai-sdk-providers) | REQ-AI-11 |
| Zod 스키마 | [Zod 문서](https://zod.dev/) | REQ-AI-04 · REQ-LOG-03 · REQ-BOARD-03 · REQ-SET-05 |

---

## 프런트엔드 라이브러리

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| TanStack Query | [TanStack Query 문서](https://tanstack.com/query/latest/docs/framework/react/overview) | REQ-LOG-14 · REQ-BOARD-08·26 |
| 낙관적 업데이트 | [Optimistic Updates 가이드](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates) | REQ-LOG-14 · REQ-BOARD-08 |
| dnd-kit | [dnd-kit 문서](https://docs.dndkit.com/) | REQ-BOARD-05·06·16 |
| dnd-kit 접근성·키보드 센서 | [dnd-kit 접근성 가이드](https://docs.dndkit.com/guides/accessibility) | REQ-BOARD-06 · REQ-NFR-05 |
| Recharts | [Recharts API 문서](https://recharts.org/en-US/api) | REQ-DASH-03 · REQ-EFF-10 |
| date-fns | [date-fns 문서](https://date-fns.org/docs/Getting-Started) | REQ-CMN-01 · REQ-LOG-13 |
| date-fns-tz | [date-fns-tz 저장소 문서](https://github.com/marnusw/date-fns-tz) | REQ-GLB-03 · REQ-CMN-01 |
| Tailwind CSS | [Tailwind CSS 문서](https://tailwindcss.com/docs) | REQ-CMN-02·10 · REQ-NFR-03 |
| Material Symbols | [Material Symbols 가이드](https://developers.google.com/fonts/docs/material_symbols) | REQ-CMN-02 |
| Notification API | [MDN — Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API) | REQ-QUICK-04 |
| Page Visibility API | [MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) | REQ-QUICK-01·09 |
| WAI-ARIA 실무 가이드 | [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/) | REQ-NFR-05 · REQ-CMN-06 |

---

## 메일 (네이버 SMTP · Nodemailer)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Nodemailer | [Nodemailer 문서](https://nodemailer.com/) | REQ-MAIL-01 |
| SMTP 전송 설정 | [Nodemailer SMTP 문서](https://nodemailer.com/smtp/) | REQ-MAIL-01 · REQ-TEC-03 |
| 네이버 메일 SMTP 설정 안내 | [네이버 고객센터 — SMTP 설정](https://help.naver.com/service/5626/contents/8290) | REQ-MAIL-01 |

---

## 관련 문서

- [../08_tech_stack/README.md](../08_tech_stack/README.md) — 기술 스택 선정 사유
- [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md) — 기술 결정(ADR)
- [13_nonfunctional.md](./13_nonfunctional.md) — 배포·크론·env 요구사항
- [01_global_rules.md](./01_global_rules.md) — LLM 금지 6항의 전역 요구사항
