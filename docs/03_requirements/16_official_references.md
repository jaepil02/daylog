# 16. 공식 참고 자료 (Official References)

> **대상**: DayLog — 구현 근거가 되는 프레임워크·SDK·라이브러리 공식 문서 링크
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 간트 라이브러리(@dhx/trial-gantt 10) 공식 문서를 등재하고 LLM 프로바이더가 Anthropic으로 전환된 상태를 재확인
> **원천**: daylog/package.json(의존성 실측 2026-08-01) · daylog/next.config.ts · daylog/vercel.json · [../08_tech_stack/README.md](../08_tech_stack/README.md)

본 파일은 docs/ 전체에서 **외부 URL이 허용되는 유일한 문서**다. SDK·프레임워크·라이브러리 사용법은 기억이 아니라 아래 공식 문서로 확인한다. 각 링크가 근거하는 REQ를 함께 표기해 요구사항과 공식 근거를 연결한다. 링크는 레이블 붙인 형식으로만 적고 맨 URL을 쓰지 않는다. 버전 표기는 실제 설치 버전을 따른다.

---

## 프레임워크·런타임

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Next.js 16.2 (App Router) | [Next.js 문서](https://nextjs.org/docs) | REQ-TEC-03 · REQ-CMN-01 |
| App Router 라우팅·레이아웃 | [App Router 가이드](https://nextjs.org/docs/app) | REQ-BOARD-01 · REQ-CMN-03 |
| Route Handlers(route.ts) | [route.js 파일 규약](https://nextjs.org/docs/app/api-reference/file-conventions/route) | REQ-AI-04 · REQ-MAIL-03 · REQ-TEAM-16 |
| 라우트 가드(proxy.ts — Next 16에서 middleware.ts를 대체) | [proxy.js 파일 규약](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) | REQ-AUTH-18·19·20·21 |
| middleware → proxy 마이그레이션 | [코드모드 가이드](https://nextjs.org/docs/app/guides/upgrading/codemods) | REQ-TEC-03 |
| React 19.2 | [React 문서](https://react.dev/) | REQ-CMN-14 |
| React Compiler | [React Compiler 가이드](https://react.dev/learn/react-compiler) | REQ-TEC-03 |
| TypeScript 설정 | [TypeScript 가이드](https://nextjs.org/docs/app/api-reference/config/typescript) | REQ-TEC-01 |

---

## Supabase (Auth · RLS · 함수 · Storage · Realtime)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Supabase Auth | [Auth 가이드](https://supabase.com/docs/guides/auth) | REQ-AUTH-01·09·11 |
| 사용자 초대(관리 API) | [Admin API — inviteUserByEmail](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail) | REQ-TEAM-19·21 |
| 계정 비활성화(관리 API) | [Admin API — updateUserById](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid) | REQ-TEAM-23·24 |
| 서버 사이드 인증(@supabase/ssr) | [Next.js 서버 사이드 Auth](https://supabase.com/docs/guides/auth/server-side/nextjs) | REQ-AUTH-01·18 |
| OTP·토큰 해시 검증 | [verifyOtp 레퍼런스](https://supabase.com/docs/reference/javascript/auth-verifyotp) | REQ-AUTH-09·11 |
| Row Level Security | [RLS 가이드](https://supabase.com/docs/guides/database/postgres/row-level-security) | REQ-GLB-02·03 · REQ-NFR-07 |
| 데이터 API(조회·변이) | [JavaScript 클라이언트 레퍼런스](https://supabase.com/docs/reference/javascript/introduction) | REQ-LOG-36 · REQ-BOARD-09 |
| 범위 조회(쪽 나눔) | [range 레퍼런스](https://supabase.com/docs/reference/javascript/range) | REQ-NTF-04 · REQ-TEAM-11 |
| Database Functions·RPC | [Database Functions 가이드](https://supabase.com/docs/guides/database/functions) | REQ-EFF-08 · REQ-LOG-36 |
| SECURITY INVOKER·DEFINER | [PostgreSQL CREATE FUNCTION](https://www.postgresql.org/docs/current/sql-createfunction.html) | REQ-GLB-08·10 |
| 재귀 CTE(WBS 계층) | [PostgreSQL WITH 질의](https://www.postgresql.org/docs/current/queries-with.html) | REQ-BOARD-24·29 |
| date_bin(30분 그리드) | [PostgreSQL 날짜·시간 함수](https://www.postgresql.org/docs/current/functions-datetime.html) | REQ-GLB-05 |
| 전이 테이블(statement 트리거) | [PostgreSQL CREATE TRIGGER](https://www.postgresql.org/docs/current/sql-createtrigger.html) | REQ-NTF-17 |
| 어드바이저리 락(원자 상한) | [PostgreSQL 잠금 함수](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS) | REQ-AI-07 |
| 마이그레이션 | [Database Migrations 가이드](https://supabase.com/docs/guides/deployment/database-migrations) | REQ-TEC-01 |
| Storage 접근 제어 | [Storage 접근 제어 가이드](https://supabase.com/docs/guides/storage/security/access-control) | REQ-TEC-07 · REQ-TASK-15 |
| 서명 URL 발급 | [createSignedUrl 레퍼런스](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl) | REQ-TASK-16 |
| Realtime 구독 | [Realtime Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) | REQ-BOARD-07 · REQ-NTF-14 |
| 인증 메일 SMTP 설정 | [Custom SMTP 가이드](https://supabase.com/docs/guides/auth/auth-smtp) | REQ-TEAM-19 |

---

## 배포·정기 작업 (Vercel)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| 배포 파이프라인 | [Vercel 배포 문서](https://vercel.com/docs/deployments) | REQ-TEC-03 |
| Node.js 런타임 고정 | [Node.js 런타임](https://vercel.com/docs/functions/runtimes/node-js) | REQ-TEC-03 · REQ-MAIL-10 |
| 함수 실행 시간 설정 | [함수 설정](https://vercel.com/docs/functions/configuring-functions/duration) | REQ-TEC-05 |
| 크론 작업 등록 | [Cron Jobs 문서](https://vercel.com/docs/cron-jobs) | REQ-TEC-05 |
| 크론 인증 | [Cron Jobs 보안](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs) | REQ-TEC-05 |
| 환경변수 관리 | [환경변수 문서](https://vercel.com/docs/environment-variables) | REQ-TEC-04 |

---

## LLM (AI SDK · Zod)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| AI SDK 개요 | [AI SDK 문서](https://ai-sdk.dev/docs/introduction) | REQ-GLB-15 · REQ-AI-04 |
| 구조화 출력(generateObject) | [generateObject 레퍼런스](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-object) | REQ-GLB-15 · REQ-AI-12 |
| Anthropic 프로바이더 | [Anthropic 프로바이더 문서](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic) | REQ-AI-10 |
| Zod 4 스키마 | [Zod 문서](https://zod.dev/) | REQ-GLB-15 · REQ-AI-12 |

---

## 프런트엔드 라이브러리

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| TanStack Query 5(조회 캐시) | [React Query 문서](https://tanstack.com/query/latest/docs/framework/react/overview) | REQ-CMN-17 |
| DHTMLX Gantt(@dhx/trial-gantt 10 · 간트 뷰) | [DHTMLX Gantt 문서](https://docs.dhtmlx.com/gantt/) | REQ-BOARD-* 간트·선후행 링크 |
| DHTMLX Gantt 링크 API(선후행 의존) | [Gantt Link API](https://docs.dhtmlx.com/gantt/api__refs__gantt_link.html) | REQ-GLB-23 |
| 이전 데이터 유지(쪽 이동) | [placeholderData 가이드](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries) | REQ-NTF-05 |
| Tailwind CSS v4 | [Tailwind CSS 문서](https://tailwindcss.com/docs) | REQ-CMN-15 |
| dnd-kit(칸반 드래그) | [dnd-kit 문서](https://docs.dndkit.com/) | REQ-BOARD-12 |
| Recharts(도넛·막대·추이) | [Recharts API](https://recharts.org/en-US/api) | REQ-DASH-06 · REQ-EFF-11 |
| date-fns 4 | [date-fns 문서](https://date-fns.org/docs/Getting-Started) | REQ-GLB-04 |
| date-fns-tz(시간대 환산) | [date-fns-tz 저장소](https://github.com/marnusw/date-fns-tz) | REQ-GLB-04 · REQ-NTF-13 |
| Fontsource(폰트 셀프호스팅) | [Fontsource 설치 가이드](https://fontsource.org/docs/getting-started/install) | REQ-CMN-01 |
| Material Symbols(아이콘) | [Material Symbols 가이드](https://developers.google.com/fonts/docs/material_symbols) | REQ-CMN-01 |

---

## 웹 표준 (접근성·브라우저 API)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| WAI-ARIA 디자인 패턴 | [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) | REQ-CMN-14 · REQ-NFR-05 |
| 대화상자 패턴(포커스 트랩) | [Dialog 패턴](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | REQ-CMN-12 |
| 격자 패턴(로빙 탭 순서) | [Grid 패턴](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | REQ-TEAM-29 |
| 날짜 선택기 호출(showPicker) | [HTMLInputElement.showPicker](https://developer.mozilla.org/docs/Web/API/HTMLInputElement/showPicker) | REQ-LOG-03 |
| 크기 변화 관찰(ResizeObserver) | [ResizeObserver](https://developer.mozilla.org/docs/Web/API/ResizeObserver) | REQ-NTF-04 · REQ-TEAM-11 |
| 알림 API(테스트 발송) | [Notifications API](https://developer.mozilla.org/docs/Web/API/Notifications_API) | REQ-SET-07 |
| 포인터 이벤트(드래그) | [Pointer events](https://developer.mozilla.org/docs/Web/API/Pointer_events) | REQ-LOG-09 · REQ-BOARD-19 |

---

## 메일 (네이버 SMTP · Nodemailer)

| 대상 | 공식 문서 | 근거 REQ |
|------|-----------|----------|
| Nodemailer | [Nodemailer 문서](https://nodemailer.com/) | REQ-MAIL-10 |
| SMTP 전송 설정 | [SMTP transport 문서](https://nodemailer.com/smtp/) | REQ-MAIL-10 |
| 상수 시간 비교(크론 인증) | [Node.js crypto.timingSafeEqual](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b) | REQ-TEC-05 |

---

## 관련 문서

- [../08_tech_stack/README.md](../08_tech_stack/README.md) — 스택 선정 사유 정본
- [13_nonfunctional.md](./13_nonfunctional.md) — 배포·런타임·env·크론 요구
- [01_global_rules.md](./01_global_rules.md) — LLM·시크릿·집계 전역 규칙
