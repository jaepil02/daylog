# 06_api / 07 AI 업무 요약 (AI)

> **대상**: AI 도메인 — POST /api/summary 요약 생성, 요약 편집 저장, 요약 목록·캐시 조회, claim_ai_usage 상한 원자 소모
> **작성일**: 2026-07-25
> **원천**: [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md)(F-AI-01~11) · [../05_database/05_ai.md](../05_database/05_ai.md)(ai_summaries · ai_usage_logs) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(claim_ai_usage) · .omc/handoffs/design_contract.md(12절 금지 6항)
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). AI 입력에 싣는 시간 값이 **투입 분**임을 명시했다(D-17)

AI 요약은 **서버 경유만** 한다(F-AI-02). LLM 호출은 Route Handler(Node.js 런타임)에서만 일어나고 API 키는 서버 환경변수 전용이며 클라이언트 번들에 포함하지 않는다. 모델명은 코드에 하드코딩하지 않고 환경변수가 정본이라 프로바이더 교체가 코드 변경 없이 가능하다(F-AI-09).

요약 대상은 **본인 기록뿐이다.** 요약 입력이 본인 memo 원문이므로 결과물도 본인만 본다 — ai_summaries에 팀 확장 정책을 두지 않는 이유이고, 팀장이 팀원 요약을 읽을 수 있으면 memo가 요약을 통해 흘러 D-04가 우회된다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 호출 위치 | LLM은 서버에서만 호출한다. 클라이언트가 프로바이더 SDK를 직접 부르는 경로를 두지 않는다 |
| 런타임 | Node.js 런타임 고정 |
| 모델 지정 | **모델명을 코드·문서에 하드코딩하지 않는다.** 환경변수가 정본이며 프로바이더도 환경변수로 교체한다 |
| 구조화 출력 | 구조화 출력 생성 API + Zod 스키마로 강제한다. **응답 문자열을 직접 파싱하지 않는다** — 파싱은 형식이 흔들리는 순간 조용히 실패한다 |
| 상한 | 1일 호출 상한을 **서버가 원자 선점**한다(claim_ai_usage RPC). 화면 비활성화는 사용성 보조이며 판정이 아니다 |
| 캐시 키 | (user_id, period_start, period_end) UNIQUE. 같은 기간의 재요청은 저장본을 반환한다 |
| 근거 | 요약 항목마다 근거가 된 기록 원문을 함께 반환하고(F-AI-04), 근거 대조에서 통과하지 못한 항목은 폐기한다(F-AI-05) |
| 인젝션 방어 | 기록 원문은 **데이터로만** 전달하고 지시문과 분리한다. 기록에 담긴 명령형 문장을 지시로 해석하지 않는다(F-AI-08) |
| **입력 시간 값** | LLM에 싣는 시간은 **투입 분**이다 — 항목이 놓인 슬롯당 30이며 항목 수로 나누지 않는다. **투입 분 소비처 넷 중 하나**다([04_worklog.md](./04_worklog.md)). 한 슬롯에 항목이 여럿이면 동시 진행이라 카테고리별 분(categories[].minutes) 합계가 그 기간의 점유 분을 넘을 수 있다 |
| 권한 | 전 표면이 본인 고정이다. 팀장·관리자도 타인 요약을 조회하지 못한다 |
| 낙관적 갱신 | **적용하지 않는다** — 상한 소모와 외부 호출은 되돌릴 수 없다. 서버 확정 응답 후에만 화면을 갱신한다 |

## 표면 요약

| # | 계층 | 이름·경로 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|----------|------|-------------|--------|
| 1 | **Route Handler** | **POST /api/summary** | 세션 본인 | — | F-AI-01·02·03·04·05·07·08·09·11 |
| 2 | **RPC** | **claim_ai_usage**(p_kind, p_tokens) | 본인 | — | F-AI-07 |
| 3 | 변이 | saveSummaryEdit | 본인 | — | F-AI-10 |
| 4 | 조회 | useAiSummary(from, to) — 캐시 단건 | 본인 | — | F-AI-01·06 |
| 5 | 조회 | useAiSummaries — 요약 목록 | 본인 | **커서** | F-AI-01·11 |
| 6 | 조회 | useAiUsageToday — 당일 잔여 | 본인 | — | F-AI-07 |

- 표면 6개 중 Route Handler 1 · RPC 1 · 변이 1 · 조회 3이다.

## 상세

### 1. POST /api/summary — 요약 생성 (Route Handler · F-AI-01~05·07~09·11)

**요청**

```json
{
  "period_start": "2026-07-20",
  "period_end": "2026-07-24",
  "force": false
}
```

**응답 (200)**

```json
{
  "period_start": "2026-07-20",
  "period_end": "2026-07-24",
  "content": {
    "highlights": [
      { "text": "결제 모듈 리팩터링을 마무리했다", "evidence": ["…"] }
    ],
    "categories": [ { "name": "개발", "minutes": 480 } ],
    "next_actions": ["…"]
  },
  "model": "…",
  "generated_at": "2026-07-25T02:10:00Z",
  "cached": false,
  "remaining_today": 0
}
```

| 항목 | 내용 |
|------|------|
| 계층 | 서버 전용(Route Handler · Node.js 런타임) |
| 인증 | 쿠키 세션. 대상자는 **세션 사용자로 고정**하며 요청 본문의 사용자 지정을 받지 않는다 |
| 처리 순서 | ① 세션 검증 ② 기간 검증 ③ **캐시 조회**(force가 아니면 저장본 즉시 반환) ④ 기록 조회 — 0건이면 거부 ⑤ **claim_ai_usage로 상한 원자 선점** ⑥ LLM 호출(구조화 출력 + Zod) ⑦ **근거 대조** ⑧ ai_summaries upsert ⑨ 반환 |
| 캐시 | ③에서 적중하면 상한을 소모하지 않고 cached = true로 반환한다(F-AI-06) |
| 실패 | ai.empty_period(422) · ai.daily_limit_exceeded(429) · ai.generation_failed(502) · ai.evidence_rejected(422) · common.validation_failed(400) · auth.unauthenticated(401) |
| 응답 시간 | 외부 호출이라 지연이 크다. 화면은 진행 상태를 표시하고 중복 제출을 막는다 |

- **⑤가 ⑥보다 먼저인 이유**: 호출 후에 상한을 세면 동시 요청 둘이 모두 통과해 상한을 넘긴다. 선점 후 호출이 실패하면 그 회차는 소모된 것으로 남으며, 상한 회복 경로를 두지 않는다 — 되돌릴 수 있게 만들면 실패를 유도해 상한을 무력화할 수 있다.
- **⑦ 근거 대조(F-AI-05)**: 반환된 각 항목의 근거가 실제 기록 원문에 존재하는지 대조하고, 대조에 실패한 항목은 폐기한다. **전 항목이 폐기되면 ai.evidence_rejected(422)** 로 응답하고 저장하지 않는다 — 근거 없는 요약을 저장하면 캐시가 그것을 사실로 굳힌다.
- **AI 생성 표기·생성 시각(F-AI-11)** 은 model과 generated_at을 화면이 그대로 표시해 충족한다. 모델 문자열은 서버가 채우고 클라이언트가 만들지 않는다.
- **인젝션 방어(F-AI-08)**: 기록 원문은 사용자 데이터 영역에만 넣고, 시스템 지시는 원문과 별도 영역에 둔다. 원문에 담긴 "이전 지시를 무시하라" 류 문장은 데이터로 취급한다.

### 2. claim_ai_usage — 1일 상한 원자 소모 (RPC · F-AI-07)

```
claim_ai_usage(p_kind text, p_tokens integer DEFAULT NULL) RETURNS integer   -- 남은 잔여
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 12번 · security invoker) |
| 처리 | 사용자 시간대 기준 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행 INSERT 후 남은 잔여를 반환한다 |
| 날짜 산출 | used_on을 **함수가 profiles.timezone으로 산출**한다. 클라이언트가 보낸 날짜를 신뢰하지 않는다 |
| 실패 | ai.daily_limit_exceeded(429) |
| 호출 위치 | Route Handler에서 세션 사용자 컨텍스트로 호출한다. 클라이언트가 직접 부르는 표면을 두지 않는다 |

- **조회·판정·INSERT를 나누면 안 되는 이유**: 앱에서 나눠 수행하면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다. 한 함수에 묶어 경합을 없앤다.
- ai_usage_logs는 append-only다(UPDATE·DELETE 정책 없음) — 상한 원장을 사후 조작할 경로가 없다.

### 3. saveSummaryEdit — 요약 편집 저장 (F-AI-10)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 update) |
| 대상 | ai_summaries.edited_content(텍스트) |
| 불변 | content(원본 jsonb) · model · generated_at은 바꾸지 않는다 — 편집본과 원본을 분리해야 "AI가 뭐라고 했는지"가 남는다 |
| 권한 | 본인(ai_summaries_update 정책) |
| 실패 | common.not_found(404) · common.validation_failed(400) |
| 복사 | 복사 기능은 클라이언트 동작이며 API 표면이 없다 |

### 4. useAiSummary — 캐시 단건 조회 (F-AI-01·06)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['ai-summary', from, to] |
| 조건 | (user_id, period_start, period_end) 일치 |
| 반환 | content · edited_content · model · generated_at |
| 실패 | **ai.cache_miss(404)** — 과거 기간으로 이동했는데 저장본이 없는 경우. 화면은 생성 버튼을 제시한다 |

- 기간 이동(F-AI-01)은 이 조회를 먼저 하고, 없을 때만 생성 표면을 제시한다 — 이동만으로 상한을 소모하지 않기 위해서다.

### 5. useAiSummaries — 요약 목록 조회 (F-AI-01·11)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['ai-summaries', cursor] |
| **페이지네이션** | **커서**(generated_at DESC, id DESC · 기본 20건 · 상한 100). 시계열 누적 목록이고 총 페이지 수가 화면 요건이 아니다 |
| 반환 | period_start · period_end · generated_at · model · 편집 여부 |
| 권한 | 본인만 |

### 6. useAiUsageToday — 당일 잔여 조회 (F-AI-07)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['ai-usage-today'] |
| 반환 | 당일 사용 건수 · 남은 잔여 |
| 용도 | 생성 버튼 비활성화·잔여 안내. **판정이 아니다** — 서버가 claim_ai_usage로 다시 판정한다 |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| ai.daily_limit_exceeded | 429 | 1일 호출 상한 초과 |
| ai.empty_period | 422 | 기간 내 기록 0건 |
| ai.cache_miss | 404 | 저장본 전용 조회에서 캐시 부재 |
| ai.evidence_rejected | 422 | 근거 대조에서 전 항목의 근거가 폐기됨 |
| ai.generation_failed | 502 | LLM 호출 실패 또는 스키마 검증 실패 |
| auth.unauthenticated | 401 | 미인증 요청 |
| common.validation_failed | 400 | 기간 파라미터 검증 실패 |
| common.not_found | 404 | 편집 대상 요약 부재(RLS 0행) |
| common.invalid_pagination | 400 | 목록 커서·페이지 크기 위반 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **ai_summaries** | 요약 캐시·편집본. (user_id, period_start, period_end) UNIQUE가 캐시 키 |
| **ai_usage_logs** | 1일 상한 판정 원장(append-only) |
| **work_logs** · **work_log_entries** | 요약 입력 — 기간 내 본인 기록 원문과 **투입 분**(항목이 놓인 슬롯당 30) |
| **categories** | 카테고리 이름·색(요약 내 분포 표기) |
| **tasks** | 기간 내 완료 태스크(요약 내 성과 항목) |
| **profiles** | timezone — 기간 경계·used_on 산출 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-AI-01 | #1 · #4 · #5 | AI-SUMMARY |
| F-AI-02 | #1 | AI-SUMMARY |
| F-AI-03 | #1 | AI-SUMMARY |
| F-AI-04 | #1 | AI-SUMMARY |
| F-AI-05 | #1 | AI-SUMMARY |
| F-AI-06 | #1 · #4 | AI-SUMMARY |
| F-AI-07 | #1 · #2 · #6 | AI-SUMMARY |
| F-AI-08 | #1 | AI-SUMMARY |
| F-AI-09 | #1 | AI-SUMMARY |
| F-AI-10 | #3 | AI-SUMMARY |
| F-AI-11 | #1 · #5 | AI-SUMMARY |

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 메일 리포트의 요약 참조 → [10_mail.md](./10_mail.md)
- 기능 정본 → [../02_features/07_ai_summary.md](../02_features/07_ai_summary.md)
- AI 스키마 → [../05_database/05_ai.md](../05_database/05_ai.md)
- claim_ai_usage 시그니처 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
