# 04 메일 스택

> **대상**: DayLog(데이로그) — nodemailer 9 · 네이버 SMTP 465 · Node.js 런타임 고정
> **작성일**: 2026-07-29
> **원천**: daylog/package.json · daylog/src/app/api/mail/send/route.ts · daylog/src/lib/cron/mailer.ts · .omc/handoffs/asbuilt/app_facts.md §5.3·§7

메일 발송 계층의 기술 구성과 운영 제약을 정한다. 기능 정의는 [../02_features/10_mail.md](../02_features/10_mail.md), 크론 등록은 [05_tooling_devops.md](./05_tooling_devops.md)가 담당한다.

## 메일 스택 구성

| 항목 | 내용 |
|------|------|
| 발송 라이브러리 | **nodemailer**(^9.0.3) — Node.js SMTP 클라이언트 |
| SMTP 서버 | **네이버 SMTP** — 포트 465(secure: true 고정) |
| 런타임 | **Node.js 런타임 고정** — Edge 런타임은 SMTP가 쓰는 소켓·TLS 계층을 지원하지 않는다 |
| 정기 발송 | Vercel Cron 2종(daily-report · log-reminder). Authorization 헤더로 무단 호출을 차단한다 |
| 발송 처리 | 서버리스 함수는 응답을 반환하면 실행을 끝내므로 발송을 await한다 |
| 수신자 | **요청자 본인 이메일 고정** — 서버가 인증 정보에서 직접 읽는다. 클라이언트가 수신자를 지정하는 파라미터 자체가 없다 |

## 환경변수 4종

| 변수 | 사용처 | 폴백 |
|---|---|---|
| NAVER_SMTP_HOST | api/mail/send/route.ts · lib/cron/mailer.ts | 없음(undefined 전달) |
| NAVER_SMTP_PORT | 〃 | "465" |
| NAVER_SMTP_USER | 〃(발신자 주소로도 쓰임) | "" |
| NAVER_SMTP_PASS | 〃 | 없음 |

MAIL_FROM은 별도 변수로 발신 표시명을 구성한다("@" 포함이면 그대로, 아니면 "표시명 <smtpUser>") — 네이버는 발신 이메일이 인증 계정과 일치해야 554 오류를 피한다.

## 발송 제한

| 항목 | 축 | 근거 |
|------|----|------|
| 전 사용자 합산 상한 | 500건/일(GUC app.mail_total_daily_limit 폴백) | 공유 SMTP 계정 하나를 지킨다. 계정이 잠기면 복구가 느리다 |
| 개인 요청형 상한 | 5회/일(GUC app.mail_user_daily_limit 폴백) | 개인의 반복 요청·오발송을 막는다 |
| 판정 기준 | claim_mail_send RPC의 원자 판정 + mail_logs 발송 시도 기록 | mail_logs INSERT 자체는 이 함수가 하지 않는다 — 마스터 토글과 상한만 판정한다 |

두 상한은 **축이 다르다** — 합산 상한은 공유 계정을, 개인 상한은 개인을 지킨다. 하루 경계는 GUC app.service_timezone(폴백 Asia/Seoul)로 고정한다.

## 발송 종류와 시점

| 종류 | 시점 | 크론 라우트 |
|------|------|------|
| 정기 리포트 | 매일 1회(UTC 08시, KST 17시대) | /api/cron/daily-report |
| 요청형 | 설정 화면의 "지금 보내기" | /api/mail/send |
| 미기록 리마인더 | 매일 1회(UTC 12시, KST 21시대) | /api/cron/log-reminder |

수신 설정이 꺼져 있으면 세 종류 모두 발송하지 않는다(mail.disabled). 대상 기간의 기록이 0건이면 정기 발송은 조용히 건너뛰고 요청형은 mail.empty_period(409)를 반환한다.

## 발송 내용

일일 업무 요약 리포트는 총 기록 시간·기록률·카테고리 분포·타임라인·완료 태스크로 구성한다. 기록률은 효율 분모 단일 정본을 그대로 쓴다 — 메일이 자체 분모를 다시 정의하지 않는다. 저장된 AI 요약이 있으면 참조하고 없으면 결정론적 집계로 구성하며, **메일 때문에 LLM을 재호출하지 않는다**. 메일 발송은 알림 도메인과 무관하게 독립적으로 동작한다 — 알림 kind 어디에도 메일 발송 로직이 연결돼 있지 않다(메일 병행은 잔여 항목, [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)).

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [05_tooling_devops.md](./05_tooling_devops.md) — Vercel 크론 등록
- [../02_features/10_mail.md](../02_features/10_mail.md) — 메일 기능 명세
- [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) — 정기작업 목록
- [../04_architecture/07_mail_pipeline.md](../04_architecture/07_mail_pipeline.md) — 메일 파이프라인 아키텍처
- [../06_api/10_mail.md](../06_api/10_mail.md) — 메일 Route Handler 명세
