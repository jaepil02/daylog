# 03 LLM 스택

> **대상**: DayLog(데이로그) — ai SDK 7 · @ai-sdk/anthropic(Claude) · generateObject · Zod 4
> **작성일**: 2026-07-29
> **개정일**: 2026-07-31 — LLM 프로바이더를 Gemini에서 Anthropic(Claude)으로 전환
> **원천**: daylog/package.json · daylog/src/app/api/summary/route.ts 전문 · node_modules/@ai-sdk/anthropic/dist/index.d.ts(모델 ID 유니온 실측)

AI 업무 요약이 쓰는 LLM 계층의 구성과 금지 사항을 정한다. 파이프라인 아키텍처는 [../04_architecture](../04_architecture/README.md), 라우트 명세는 [../06_api](../06_api/README.md)가 담당한다.

## LLM 스택 구성

| 항목 | 내용 |
|------|------|
| SDK | **ai**(^7.0.31) — 서버 경유 LLM 호출 전용, generateObject로 구조화 출력을 강제한다 |
| 프로바이더 | **@ai-sdk/anthropic**(^4.0.25) — createAnthropic. **Claude 단일 연동**이며 다른 프로바이더 어댑터는 설치돼 있지 않다 |
| 모델명 | **LLM_MODEL 환경변수가 정본**이다. 무효 ID면 GA_FALLBACK_MODEL(claude-opus-4-8)로 1회 자동 재시도한다 |
| 출력 토큰 한도 | **maxOutputTokens를 코드가 명시**한다(16000). 미지정 시 어댑터가 모델 최대치(claude-opus-5 → 128000)를 그대로 max_tokens로 보내고, 비스트리밍 generateObject가 HTTP 타임아웃까지 늘어질 수 있다 |
| 함수 제한 | 라우트가 maxDuration 60을 선언한다 — Claude Opus 5는 thinking이 기본 활성이라 한 번의 생성이 수십 초까지 늘어난다 |
| 구조화 출력 | **generateObject + Zod 4 스키마** — 응답 문자열을 JSON.parse로 파싱하지 않는다 |
| 호출 경로 | app/api/summary/route.ts(Route Handler, Node.js 런타임). 클라이언트 번들에 LLM API 키를 포함하지 않는다 |
| 호출 상한 | 1일 상한을 claim_ai_usage RPC가 **원자 강제**한다(ai_usage_logs가 판정 원장, GUC 폴백 20회) |

LLM_PROVIDER 환경변수는 코드에 존재하지 않는다 — 프로바이더 분기 축이 없어 설정해도 동작에 영향을 주지 않는다. 프로바이더를 바꾸려면 env가 아니라 route.ts의 어댑터를 교체한다.

## 금지 사항

이 절의 4항은 전 문서·전 구현에서 예외를 두지 않는다.

| 금지 | 이유 |
|------|------|
| 클라이언트 번들에 LLM API 키 노출 | 배포된 정적 자산에서 키를 그대로 추출할 수 있다. 호출은 서버 경유만 허용한다 |
| LLM 응답을 JSON.parse로 파싱 | 모델은 형식을 어길 수 있고 파싱 실패가 런타임 예외로 새어 나간다. 스키마 강제 출력이 실패를 호출 시점에 잡는다 |
| 코드에 모델명 하드코딩 | 프로바이더의 모델 수명주기가 프로젝트 갱신 주기보다 짧다. GA_FALLBACK_MODEL 상수는 폴백 전용 안전망이며 정본 모델명이 아니다 |
| 상한 없는 LLM 노출 | 호출당 비용이 발생한다. claim_ai_usage가 LLM 호출 직전에 원자로 소모를 확인한다 |

## AI 요약 파이프라인(app/api/summary/route.ts)

| 단계 | 처리 |
|------|------|
| 1. 캐시 확인 | ai_summaries의 (user_id, period_start, period_end) UNIQUE로 캐시를 조회한다. 히트면 LLM·상한을 소비하지 않고 저장본을 반환한다 |
| 2. 상한 소모 | claim_ai_usage(p_kind: SUMMARY)를 LLM 호출 직전에 호출한다. used_on은 함수가 profiles.timezone으로 산출한다 |
| 3. 기록 조회 | 대상 기간의 기록을 조회한다. 기록이 없으면 ai.empty_period(422) |
| 4. 프롬프트 구성 | 사용자 메모를 지시가 아닌 데이터로 취급하도록 구성한다 — 프롬프트 인젝션 방어 |
| 5. 구조화 생성 | generateObject + Zod 스키마로 출력을 강제한다. 모델 ID가 무효하면 GA_FALLBACK_MODEL로 1회 재시도한다. 실패는 ai.generation_failed(502) |
| 6. 결과 저장 | ai_summaries에 기간·모델명·content를 저장한다 — 모델명은 생성 시점 값을 이력으로 남긴다 |
| 7. 이력 기록 | ai_usage_logs에 사용 일자·종류를 append한다(토큰 수는 사후 보정 경로가 없어 NULL) |

캐시 무효화는 force 파라미터를 통한 명시적 재생성만 한다 — 자동 무효화를 두면 기록을 고칠 때마다 상한이 사용자 의도 없이 소진된다.

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md) — AI 요약 기능 명세
- [../04_architecture/06_llm_pipeline.md](../04_architecture/06_llm_pipeline.md) — LLM 파이프라인 아키텍처
- [../06_api/07_ai_summary.md](../06_api/07_ai_summary.md) — 요약 Route Handler 명세
- [../10_security/README.md](../10_security/README.md) — LLM 보안·시크릿 관리
