# 03 LLM 스택

> **대상**: DayLog(데이로그) — Vercel AI SDK · @ai-sdk/google · generateObject · Zod
> **작성일**: 2026-07-25
> **원천**: 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)) · [../../feature-list.md](../../feature-list.md) 6장(AI 업무 요약)·13장(공통 요건) · [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md)

AI 업무 요약이 쓰는 LLM 계층의 구성과 금지 사항을 정한다. 파이프라인 아키텍처는 [../04_architecture](../04_architecture/README.md), 라우트 명세는 [../06_api](../06_api/README.md)가 담당한다.

## LLM 스택 구성

| 항목 | 내용 |
|------|------|
| SDK | **Vercel AI SDK** (ai 패키지) — 서버 경유 LLM 호출 전용 |
| 기본 프로바이더 | **@ai-sdk/google**(Gemini) — 무료 티어와 구조화 출력 지원이 요약 용도에 맞는다. 환경변수 교체로 다른 프로바이더로 전환한다 |
| 모델명 | **환경변수가 정본**이다 — 코드·문서 어디에도 특정 모델명을 확정해 적지 않는다 |
| 구조화 출력 | **generateObject + Zod 스키마** — 응답 문자열을 JSON.parse로 파싱하지 않는다 |
| 호출 경로 | Route Handler(Node.js 런타임). 클라이언트 번들에 LLM API 키를 포함하지 않는다 |
| 호출 상한 | 1일 상한을 **서버가** 강제한다. ai_usage_logs가 판정 원장이며 버튼 비활성화만으로 처리하지 않는다 |

## 금지 사항

이 절의 4항은 전 문서·전 구현에서 예외를 두지 않는다.

| 금지 | 이유 |
|------|------|
| 클라이언트 번들에 LLM API 키 노출 | 배포된 정적 자산에서 키를 그대로 추출할 수 있다. 호출은 서버 경유만 허용한다 |
| LLM 응답을 JSON.parse로 파싱 | 모델은 형식을 어길 수 있고 파싱 실패가 런타임 예외로 새어 나간다. 스키마 강제 출력이 실패를 호출 시점에 잡는다 |
| 코드에 모델명 하드코딩 | 프로바이더의 모델 수명주기가 프로젝트 갱신 주기보다 짧아, 박아 둔 모델명은 곧 종료된 값이 되고 그 값이 정본처럼 인용된다 |
| 상한 없는 LLM 노출 | 호출당 비용이 발생하고 무료 티어는 한도가 있다. 상한 없이 열면 한 사용자의 반복 호출이 전원의 기능을 멈춘다 |

## 모델 수명주기와 env 정본 원칙

모델명의 유일한 정본은 **환경변수**다. 문서에는 값을 적지 않고 선택 기준만 남긴다.

| 항목 | 규칙 |
|------|------|
| 선택 기준 | 무료 티어 제공 여부 · 구조화 출력(스키마 강제) 지원 · 요약 길이에서의 응답 속도 |
| 확정 시점 | 실제 호출로 확인한 뒤 환경변수 값으로 확정한다. 문서를 고치는 것이 아니라 배포 환경변수를 고친다 |
| 종료 대응 | 지정 모델이 제공 중단되면 살아 있는 후보로 폴백한다. 폴백은 **방향만** 규정하고 특정 버전 쌍을 코드에 고정하지 않는다 — 버전 매핑을 박아 두면 수명주기가 바뀔 때 폴백이 역방향이 된다 |
| 배포 검증 | 환경변수의 모델 값이 유효한지는 배포 검증 항목이다. 값이 종료된 모델을 가리키면 요약 경로 전체가 실패한다 |

## 프로바이더·모델 교체 구조

환경변수 변경만으로 프로바이더·모델을 교체한다.

```
LLM_PROVIDER=google   # 프로바이더 선택. 미설정 시 존재하는 키로 분기
LLM_MODEL=<모델명>     # 정본은 이 값이다 — 문서·코드에 특정 모델을 확정해 적지 않는다
LLM_API_KEY=...       # 서버 전용. 클라이언트 번들에 포함하지 않는다
```

라우트는 표준 무접두 변수를 먼저 읽고 없으면 프로바이더별 접두 변수를 폴백으로 읽는다. 프로바이더 어댑터를 추가로 설치해 두면 교체는 값 변경만으로 끝난다.

## AI 요약 파이프라인

| 단계 | 처리 |
|------|------|
| 1. 캐시 확인 | ai_summaries의 (user_id, period_start, period_end) UNIQUE로 캐시를 조회한다. 히트면 LLM·상한을 소비하지 않고 저장본을 반환한다 |
| 2. 상한 검사 | 신규·재생성 시 ai_usage_logs에서 사용자 시간대 기준 당일 사용 횟수를 확인한다. 초과 시 ai.daily_limit_exceeded(429) |
| 3. 기록 조회 | 대상 기간의 기록을 조회한다. 기록이 없으면 ai.empty_period(422) |
| 4. 프롬프트 구성 | 사용자 메모를 **지시가 아닌 데이터로** 취급하도록 구성한다 — 프롬프트 인젝션 방어 |
| 5. 구조화 생성 | generateObject + Zod 스키마로 출력을 강제한다. 호출·검증 실패는 ai.generation_failed(502) |
| 6. 근거 대조 | 각 항목의 근거를 실제 기록과 대조해 미확인 항목을 폐기한다. 전 항목이 폐기되면 ai.evidence_rejected(422) |
| 7. 결과 저장 | ai_summaries에 기간·모델명·content를 저장한다 — 모델명은 생성 시점 값을 데이터로 남긴다 |
| 8. 이력 기록 | ai_usage_logs에 사용 일자·종류·토큰 수를 append한다 |

- 캐시 무효화는 명시적 재생성만 한다 — 기록을 고칠 때마다 자동 재생성하면 상한이 사용자 의도 없이 소진된다.
- 저장하는 모델명은 "그 요약이 어느 모델에서 나왔는가"의 이력이다. 이는 코드 하드코딩과 다르다 — 판정에 쓰지 않고 기록으로만 남는다.

## Zod 출력 스키마 골격

```typescript
const summarySchema = z.object({
  items: z.array(z.object({
    title: z.string(),
    description: z.string(),
    evidence: z.array(z.string()),   // 근거로 삼은 기록 원문
  })),
  period_summary: z.string(),
});
```

근거 배열을 스키마에 포함해 LLM이 반드시 반환하도록 강제한다 — 근거가 없으면 6단계 대조가 성립하지 않는다.

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md) — AI 요약 기능 명세
- [../04_architecture/06_llm_pipeline.md](../04_architecture/06_llm_pipeline.md) — LLM 파이프라인 아키텍처
- [../06_api/07_ai_summary.md](../06_api/07_ai_summary.md) — 요약 Route Handler 명세
- [../10_security/README.md](../10_security/README.md) — LLM 보안·시크릿 관리
