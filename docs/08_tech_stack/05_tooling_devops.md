# 05 툴링·DevOps

> **대상**: DayLog(데이로그) — 패키지 관리 · 코드 품질 · Vercel 배포 · 크론 3종 · 마이그레이션 수동 적용
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 마이그레이션 파일·적용 수치를 51/58로 정합, @dhx 사설 레지스트리(.npmrc) 반영
> **원천**: daylog/package.json · daylog/package-lock.json · daylog/.npmrc · vercel.json · db_migration/ · .omc/handoffs/asbuilt/{app_facts,db_facts}.md

개발·검증·배포 도구 구성과 정기 작업 등록 방식을 정한다. 검증 방법의 정본은 [../README.md](../README.md)와 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)다.

## 패키지 관리

| 항목 | 내용 |
|------|------|
| 패키지 매니저 | **npm**(package-lock.json 기준) |
| 버전 고정 | next(16.2.10)·eslint-config-next(16.2.10)는 정확한 버전, react·react-dom(19.2.4)도 정확한 버전으로 고정한다. 그 외 dependencies는 캐럿(^) 범위다 |
| 사설 레지스트리(.npmrc) | **@dhx 스코프만** DHTMLX 사설 레지스트리(npm.dhtmlx.com)로 보낸다. 나머지 패키지는 기본 npmjs다. **@dhx/trial-gantt는 DHTMLX 평가판(trial) 패키지**이며 인증 없이 받을 수 있어 CI·Vercel 빌드가 그대로 통과한다. 상용 전환 시 @dhx/gantt로 교체하고 스코프 인증(npm login --registry=... --scope=@dhx)이 필요하다(daylog/.npmrc 주석 명시) |

## 코드 품질

| 도구 | 버전 | 역할 |
|------|------|------|
| **TypeScript** | ^5 | strict 모드. 전 계층 정적 타입 |
| **ESLint** | ^9 | eslint-config-next(16.2.10) 기반 정적 분석. lint 스크립트로 실행한다 |
| **React Compiler** | babel-plugin-react-compiler 1.0.0 | next.config.ts의 reactCompiler: true로 활성화 |

Prettier는 devDependencies에 없다 — 별도 포맷터를 채택하지 않는다.

## 검증 — 자동화 테스트 러너를 두지 않는다

**DayLog는 Vitest·Playwright 등 자동화 테스트 러너를 채택하지 않는다.** package.json의 scripts는 dev·build·start·lint 4개뿐이며 test 스크립트가 없다. 검증은 다음 두 축으로 수행한다.

| 축 | 방법 |
|----|------|
| 화면 조작 | 실브라우저(Playwright MCP 등 대화형 조작)로 화면을 직접 눌러 확인한다 |
| 데이터 대조 | Supabase MCP(list_tables·execute_sql·get_advisors)로 조작 후 DB 행 상태를 직접 대조한다 |

화면 조작만으로 통과 판정하지 않는다 — 조작 후 DB 상태를 함께 대조해야 완료로 본다. 인수 기준·검증 절차의 정본은 [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)다.

## 배포·인프라

| 항목 | 내용 |
|------|------|
| 배포 플랫폼 | **Vercel** — Git 연동 자동 배포 |
| DB 마이그레이션 | db_migration/의 NNNN_{name}.sql 형상 관리. **적용은 수동 절차**다 — **파일 51개가 적용 버전 58건**을 구성하며 파일 없는 적용 7건·죽은 파일 2건이 있다. 적용 순서 정본은 파일명 사전순이 아니라 supabase_migrations.schema_migrations 이력이다(상세 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)) |
| 환경변수 | 배포 플랫폼 대시보드에서 관리한다. NEXT_PUBLIC_ 접두 3종(SUPABASE_URL·SUPABASE_ANON_KEY·SITE_URL)만 공개고 나머지 10종(SUPABASE_SERVICE_ROLE_KEY·LLM_MODEL·LLM_API_KEY·NAVER_SMTP_*·MAIL_FROM·CRON_SECRET·HOLIDAY_API_KEY)은 서버 전용이며 **클라이언트 번들에 포함하지 않는다** |
| 환경변수 총수 | **13종** |

## Vercel Cron 설정(vercel.json)

정기 작업 3종을 각자 독립 라우트로 등록한다.

```json
{ "crons": [
  { "path": "/api/cron/daily-report",  "schedule": "0 8 * * *" },
  { "path": "/api/cron/log-reminder",  "schedule": "0 12 * * *" },
  { "path": "/api/cron/sync-holidays", "schedule": "0 8 * * 0" }
]}
```

| 작업 | UTC 스케줄 | KST 환산 | 역할 |
|------|------|------|------|
| daily-report | 0 8 * * * | 매일 17시대 | 정기 리포트 발송 |
| log-reminder | 0 12 * * * | 매일 21시대 | 미기록 리마인더 |
| sync-holidays | 0 8 * * 0 | 일요일 17시대 | 당해+익년 공휴일 upsert |

| 항목 | 규칙 |
|------|------|
| 시각 기준 | 스케줄 표현식은 UTC 고정이다 |
| 실행 창 | ±59분 창 안에서 실행되므로 정시를 전제한 판정을 두지 않는다 |
| 인증 | Authorization 헤더의 Bearer 크론 시크릿(CRON_SECRET)을 timingSafeEqual로 비교한다. 미설정은 fail-closed 503, 불일치는 401 — cron.unauthorized가 세 라우트 공용이다 |
| 런타임 | 세 라우트 모두 runtime=nodejs · maxDuration=300 |
| 로직 분리 | 실제 작업 함수를 lib/cron/*로 분리한다 — 라우트는 인증·호출만 담당한다 |
| pg_cron·Edge Function | 미사용 — 정기 작업은 Vercel Cron 3종뿐이다 |

## 로컬 개발 환경

| 항목 | 내용 |
|------|------|
| 개발 서버 | npm run dev(next dev) |
| 빌드 | npm run build |
| 환경변수 | 로컬 환경 파일에 Supabase URL·공개 키·LLM 키·SMTP 자격 증명·크론 시크릿을 둔다. 저장소에 커밋하지 않는다 |
| Supabase | 라이브 프로젝트를 대상으로 개발한다 — db_migration/ 파일을 번호 순으로 수동 적용해 스키마를 맞춘다 |

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [04_mail.md](./04_mail.md) — 메일 발송 상한·멱등
- [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) — 정기작업 명세
- [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) — 마이그레이션·시드 정본
- [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md) — 크론 라우트 명세
- [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md) — 인수 기준·검증 방법 정본
