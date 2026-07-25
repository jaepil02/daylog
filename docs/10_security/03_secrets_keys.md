# 03 시크릿·키 관리 (Secrets & Keys)

> **대상**: DayLog — 환경변수 목록과 클라이언트 노출 구분 · service role 사용 지점 최소화 · 빌드 산출물 키 미포함 검증 · .env.example
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(10절 기술 스택 · 12절 하지 말 것 금지 1·2항) · [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md) · [../04_architecture/02_authn_session.md](../04_architecture/02_authn_session.md) · [../../reference/docs/10_security/03_secrets_keys.md](../../reference/docs/10_security/03_secrets_keys.md)(형식 정본)

시크릿 관리는 세 가지를 강제한다. **LLM 키와 Supabase service role 키를 클라이언트 번들에 노출하지 않는다**(금지 1·2항). **service role 키의 사용 지점을 최소화한다.** **빌드 산출물에 키가 포함되지 않음을 검증한다.** 노출 구분은 Next.js의 NEXT_PUBLIC_ 접두 규약으로 명확히 한다.

---

## 클라이언트 노출 구분 (금지 1·2항)

**NEXT_PUBLIC_ 접두가 붙은 변수만 클라이언트 번들에 포함된다.** 민감 키는 접두 없이 서버 전용으로 둔다.

| 변수 | 노출 | 근거 |
|------|:----:|------|
| NEXT_PUBLIC_SUPABASE_URL | 클라이언트 | 프로젝트 URL. 공개 가능 |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | 클라이언트 | 조회·변이용. **권한은 RLS가 제한**한다 |
| NEXT_PUBLIC_SITE_URL | 클라이언트 | 메일 본문 링크의 base. 공개 가능 |
| SUPABASE_SERVICE_ROLE_KEY | **서버 전용** | **RLS 우회 키**. 노출 시 권한 제어가 통째로 무력화된다(**금지 2항**) |
| LLM_PROVIDER | **서버 전용** | 프로바이더 선택. 모델명 하드코딩 금지의 짝(**금지 5항**) |
| LLM_MODEL | **서버 전용** | 모델 식별자. 코드에 상수로 두지 않는다(**금지 5항**) |
| LLM_API_KEY | **서버 전용** | 노출 시 키 공개·무단 사용(**금지 1항**) |
| SMTP_HOST · SMTP_PORT | **서버 전용** | 네이버 SMTP 접속 정보 |
| SMTP_USER · SMTP_PASS | **서버 전용** | SMTP 자격. 비밀번호는 앱 비밀번호를 쓴다 |
| MAIL_FROM | 서버 전용(선택) | 발신자 표기. 인증 계정과 일치해야 발송이 거부되지 않는다 |
| CRON_SECRET | **서버 전용** | 크론 요청 인증. **3개 엔드포인트 공용** |

- **anon 키와 service role 키는 노출 경계가 다르다.** anon 키는 공개돼도 RLS가 소유자 격리를 강제하므로 타 사용자 데이터가 열리지 않는다. service role 키는 RLS를 우회하므로 노출 시 전체 격리가 무너진다 — 같은 "Supabase 키"라도 취급이 정반대다.
- **LLM·SMTP 자격이 클라이언트로 갈 이유가 없다.** 두 호출 모두 Route Handler(Node.js 런타임) 전용이다. Server Actions를 채택하지 않았으므로 서버 시크릿이 필요한 경로는 Route Handler 하나로 모인다.
- 접두 있는 변수에 민감 값을 넣지 않는다 — 접두는 노출 스위치이지 보안 표시가 아니다.

---

## service role 사용 지점 최소화

service role은 RLS를 우회하는 키이므로 **어디에서 쓰는지**가 곧 공격면이다.

| 지점 | 사용 | 사유 |
|------|:----:|------|
| 일반 조회(브라우저 select) | 미사용 | authenticated 롤 + RLS로 충분하다 |
| 단순 변이(브라우저 write) | 미사용 | 세션 롤로 RLS + CHECK를 통과한다 |
| 앱 RPC 14종 | 미사용 | security invoker라 호출자 권한으로 동작한다 |
| 팀 집계 함수 4종 | 미사용 | **security definer 함수**로 해결한다 — 키가 아니라 함수 권한이다 |
| AI 요약 Route Handler | 미사용 | 세션 컨텍스트로 본인 데이터만 접근한다 |
| **메일 상한 집계·이력 기록** | **사용** | 상한이 **전 사용자 합산**이라 소유자 스코프 RLS로는 집계가 불가능하다 |
| **크론 3종** | **사용** | 세션이 없어 auth.uid()가 없다. 대상 조회·mail_logs·holidays 기록에 필요하다 |
| **계정 관리 Route Handler(/api/admin)** | **사용** | Auth Admin 호출·비활성화·타인 소유 자원의 소유자 변경은 어떤 세션 권한으로도 표현되지 않는다 |

**service role 사용 지점은 전수 5개다** — 크론 3종(공휴일 동기화 · 일일 리포트 · 미기록 리마인더) · 메일 합산 상한 집계·이력 기록 · 계정 관리(발급·비활성화·인수인계). 이 목록이 곧 RLS 밖 표면의 전수이며, 늘리려면 **왜 세션 권한·definer 함수로 표현할 수 없는지**를 먼저 논증한다.

### 세 계열의 위험도가 같지 않다

| 지점 | 대상 결정 주체 | 방어 |
|------|---------------|------|
| 메일·크론 | **서버가 스스로 정한다**(본인 또는 배치 전체) | 작업 범위를 두 플래그·CRON_SECRET로 좁히고 그 밖의 테이블을 건드리지 않는다 |
| 계정 관리 | **요청자가 지정한다** | **세션 관리자 판정을 진입 시점에 먼저 끝내고 통과한 뒤에만 service role 클라이언트를 만든다.** 순서가 뒤집히면 검증되지 않은 요청이 전권 컨텍스트를 만나며, 이 경로에는 뒤를 받쳐 줄 계층이 없다 |

- **Supabase 클라이언트를 세 종으로 분리한다** — 브라우저 · 서버 쿠키 · service role. service role 모듈은 서버 파일에 국한하고 **클라이언트 컴포넌트에서 import되지 않도록** 경로·명명으로 분리한다.
- service role로 수행하는 쿼리에 **필터 없는 전체 갱신을 두지 않는다.** 인수인계는 대상 범위를 요청이 지정한 사용자로 한정한다.

---

## 빌드 산출물 키 미포함 검증

완료 기준은 빌드 산출물에 API 키가 포함되지 않음을 확인하도록 요구한다.

| 검증 | 방법 | 기대 |
|------|------|------|
| 번들 내 서버 키 부재 | 클라이언트 청크에서 service role 키·LLM 키·SMTP 비밀 문자열을 검색 | **0건** |
| 노출 변수 확인 | 클라이언트에서 참조하는 env가 NEXT_PUBLIC_ 접두만인지 확인 | 접두 없는 변수 참조 0건 |
| 모듈 경계 확인 | service role 클라이언트 모듈이 클라이언트 컴포넌트 의존 그래프에 없는지 확인 | 참조 0건 |
| 배포 게이트 | 빌드 산출물 시크릿 스캔을 배포 전 게이트로 둔다 | 실패 시 배포 중단 |

- anon 키·프로젝트 URL은 번들에 포함돼도 무방하다. **검색 대상은 서버 전용 키**다.
- 검색을 문자열 일치로만 하면 값이 바뀔 때 놓치므로, **변수명 기준 참조 검사와 값 기준 문자열 검사를 함께** 둔다.
- 이 검증은 위협모델의 검증 게이트에 포함된다([06_threat_model.md](./06_threat_model.md)).

---

## 시크릿 취급 규약

| 규칙 | 내용 |
|------|------|
| 저장 위치 | 값은 배포 플랫폼의 환경변수로 관리한다. 저장소에 실제 값을 커밋하지 않는다 |
| 로컬 | .env.local(.gitignore)에 값을 채운다 |
| 로그 | 시크릿을 로그·에러 메시지에 남기지 않는다. 외부 호출 실패는 사유만 기록하고 자격증명을 담지 않는다 |
| 회전 | 노출이 의심되면 즉시 회전한다. **CRON_SECRET은 3개 엔드포인트 공용**이라 회전 대상이 단일 값이다 |
| 환경 분리 | 운영·프리뷰의 Supabase 프로젝트와 SMTP 계정을 분리한다 — 프리뷰가 운영 데이터를 읽거나 실제 메일을 보내지 않게 한다 |
| 모델명 | LLM 모델은 상수가 아니라 env다. 생성에 쓴 모델명은 ai_summaries.model에 남겨 추적한다 |

---

## .env.example (저장소 제공)

실제 값 없이 변수 목록·형식만 담은 예시를 저장소에 둔다. 로컬 구동은 이 파일을 .env.local로 복사해 값을 채운다.

```bash
# 공개(NEXT_PUBLIC_ 접두 — 클라이언트 번들 포함)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_SITE_URL=            # 배포 시 운영 URL

# 서버 전용(접두 없음 — 번들 미포함)
SUPABASE_SERVICE_ROLE_KEY=       # RLS 우회. 크론·메일 원장·계정 관리 전용

# LLM — 프로바이더·모델·키를 전부 분리한다(모델명 하드코딩 금지)
LLM_PROVIDER=
LLM_MODEL=
LLM_API_KEY=

# 네이버 SMTP
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=                       # 앱 비밀번호
MAIL_FROM=                       # 선택. 인증 계정과 일치해야 발송이 거부되지 않는다

# 크론 (3개 엔드포인트 공용)
CRON_SECRET=
```

- **계정 발급 메일이 업무 메일과 같은 SMTP 계정을 쓰면 발송량 상한을 공유한다.** 발급이 몰리는 시점에 리포트 발송이 잠기거나 그 반대가 될 수 있으므로, 발신 계정을 분리하거나 초대 메일을 Auth 기본 발송으로 두는 것을 배포 시 판단한다([05_mail_security.md](./05_mail_security.md)).
- 초대 메일 수신 자체가 이메일 소유의 증명이므로 별도 가입 확인 설정에 의존하지 않는다.

---

## 관련 문서

- 배포·환경변수 구성 → [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md)
- LLM 보안 → [04_llm_security.md](./04_llm_security.md)
- 메일 보안 → [05_mail_security.md](./05_mail_security.md)
- 위협모델·검증 게이트 → [06_threat_model.md](./06_threat_model.md)
- /api/admin 가드 → [01_authn_authz.md](./01_authn_authz.md)
- service role 사용 지점(정책 관점) → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
</content>
