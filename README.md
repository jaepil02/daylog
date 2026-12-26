# DayLog

> 30분 단위로 업무를 기록하면 타임테이블 · AI 요약 · 효율 지표로 돌려주는 **사내 업무관리 웹 서비스**

![Next.js](https://img.shields.io/badge/Next.js-16.2-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19.2-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

개인은 하루를 기록하고 돌아보며, 팀장은 업무를 나누고 계획을 살피고, 관리자는 계정과 조직을 운영합니다.
출퇴근을 재는 **근태 시스템이 아닙니다.**

> [!IMPORTANT]
> **지금은 운영하지 않는 프로젝트입니다.** 접속할 수 있는 서비스 주소가 없고, 예전 Supabase도 닫혀 데이터와 계정이 남아 있지 않습니다.
> 실행하려면 [시작하기](#시작하기)를 따라 **Supabase를 새로 세팅**해야 합니다.

**바로 가기** · [주요 기능](#주요-기능) · [권한](#권한) · [구조](#구조) · [시작하기](#시작하기) · [환경 변수](#환경-변수) · [정기 작업](#정기-작업) · [폴더 구조](#폴더-구조) · [문서](#문서)

---

## 주요 기능

| 구분 | 기능 | 설명 |
|---|---|---|
| **기록** | 타임테이블 | 30분 칸에 카테고리 · 메모 · 태스크를 기록. 한 칸에 여러 업무 가능, 일간 · 주간 보기 |
| | 빠른 기록 | 어느 화면에서든 버튼 하나로 지금 시간대의 업무를 기록 |
| **업무** | 보드 | 같은 태스크를 **칸반 · 간트 · WBS** 세 가지로 보기 |
| | 태스크 | 난이도 · 마감 시각 · 선후행 관계 · 댓글 · 첨부, 이슈를 새 태스크로 승격 |
| | 프로젝트 | 투입 인력 · 마일스톤 · 산출물 버전과 승인 · 체크리스트 |
| **회고** | 대시보드 | 오늘의 기록률, 카테고리 분포, 놓친 시간대, 내 태스크 |
| | AI 요약 | 오늘 · 이번 주 · 지난 주 업무를 Claude가 요약. 편집과 마크다운 복사 가능 |
| | 효율 지표 | 점수와 A~D 등급, 기간별 추이 |
| **소통** | 알림 | 실시간 알림센터, 다시 알림(스누즈), 탭을 닫아도 오는 OS 알림 |
| | 메일 | 일일 리포트와 미기록 리마인더 |
| **관리** | 팀 · 직원 · 타임시트 | 팀 현황, 초대 발급, 퇴사자 업무 인수인계, 기간별 기록 조회 |
| | 버그 리포트 | 전 직원이 제보하고 시스템 관리자가 처리 |

<details>
<summary><b>효율 점수는 어떻게 계산하나요?</b></summary>

<br>

| 축 | 비중 | 의미 |
|---|:---:|---|
| 납기 준수율 | 45 | 마감 시각을 지켰는가 (난이도로 가중) |
| 기록 충실도 | 30 | 근무시간을 얼마나 기록했는가 |
| 이행 난이도 비중 | 25 | 끝냈어야 할 난이도 중 얼마나 끝냈는가 |

등급 기본값은 **A** 85점 이상 · **B** 70점 이상 · **C** 55점 이상 · **D** 그 아래입니다.
계산식은 [setup.sql](./db_migration/setup.sql)의 `private.calc_efficiency_core` 함수 한 곳에만 정의합니다.

</details>

## 권한

위 단계가 아래 단계의 권한을 모두 포함합니다.

| 역할 | 할 수 있는 일 |
|---|---|
| **시스템 관리자** | 관리자 계정 발급, 버그 리포트 처리 |
| **관리자** | 직원 · 팀 관리, 타임시트 조회, 카테고리와 회사 근무 정책 설정 |
| **팀장** | 태스크 생성 · 배정 · 일정 조정, 팀원 집계 조회 |
| **팀원** | 업무 기록, 맡은 태스크의 상태 변경, 이슈 보고, 댓글 |

- **업무 기록 원문은 본인만 봅니다.** 팀장과 관리자에게는 메모를 뺀 집계만 보입니다.
- **회원가입이 없습니다.** 계정은 초대 메일로만 만듭니다.
- 프로젝트 역할(PM · PL · MEMBER · VIEWER)은 위 단계와 별개로 프로젝트마다 정합니다.

## 구조

```mermaid
flowchart LR
  B["브라우저<br/>React · TanStack Query"]

  subgraph V["Vercel"]
    P["proxy.ts<br/>로그인 · 권한별 화면 이동"]
    A["API Route<br/>비밀 키가 필요한 작업"]
    C["Cron<br/>정기 작업"]
  end

  subgraph S["Supabase"]
    D[("PostgreSQL<br/>RLS · 함수 · 트리거")]
    U["Auth"]
    R["Realtime · Storage"]
  end

  X["Claude · 네이버 SMTP<br/>공휴일 API"]

  B --> P --> U
  B -->|"조회 · 저장"| D
  B <--> R
  B --> A
  C --> A
  A --> D
  A --> X
```

- **권한과 집계는 DB가 판정합니다.** 화면과 `proxy.ts`의 권한 검사는 편의 장치이고, 최종 차단은 RLS(행 단위 접근 제어)가 합니다.
- 브라우저는 Supabase에 직접 읽고 씁니다. AI · 메일 · 계정 관리처럼 비밀 키가 필요한 일만 API Route를 거칩니다.
- 시각은 UTC로 저장하고 사용자 시간대로 표시합니다.

| 영역 | 기술 |
|---|---|
| 화면 | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 |
| 데이터 | Supabase (PostgreSQL · Auth · Realtime · Storage) · TanStack Query 5 · Zod 4 |
| 시각화 | DHTMLX Gantt · Recharts · dnd-kit |
| AI · 알림 | AI SDK + Claude · Nodemailer · Web Push |
| 배포 | Vercel |

## 시작하기

**준비물** — Node.js 20.9 이상, `psql`, 그리고 Docker(로컬) 또는 Supabase 계정(클라우드)

### 1. Supabase 준비

둘 중 하나를 고릅니다. 둘러보기만 할 때는 계정이 필요 없는 **로컬**이 간단합니다.

<details open>
<summary><b>로컬 (Docker)</b></summary>

<br>

저장소 밖의 빈 폴더에서 실행합니다. 처음에는 이미지를 받느라 시간이 걸립니다.

```bash
mkdir ~/daylog-db && cd ~/daylog-db
npx supabase init
npx supabase start
npx supabase status   # 아래 표의 값을 다시 볼 때
```

</details>

<details>
<summary><b>클라우드 (supabase.com)</b></summary>

<br>

[대시보드](https://supabase.com/dashboard)에서 새 프로젝트를 만듭니다. 초대 메일과 비밀번호 재설정까지 쓰려면 Auth 설정의 Redirect URLs에 `<앱 주소>/invite`와 `<앱 주소>/reset-password`를 추가합니다.

</details>

다음 단계에서 쓸 값은 여기에 있습니다.

| 값 | 로컬 (`supabase status`) | 클라우드 (대시보드) |
|---|---|---|
| DB 연결 문자열 | Database → URL | Connect → Session pooler |
| 프로젝트 주소 | Project URL | Project URL |
| 공개 키 | Publishable | Settings → API Keys → Publishable key |
| 비밀 키 | Secret | Settings → API Keys → Secret key |

### 2. DB 만들기

테이블 · 권한 · 파일 저장소 · 초기 데이터가 [`setup.sql`](./db_migration/setup.sql) 하나에 들어 있습니다. **빈 프로젝트에 한 번만** 실행합니다.

```bash
git clone https://github.com/jaepil02/daylog.git
cd daylog
export DATABASE_URL='<DB 연결 문자열>'
psql "$DATABASE_URL" -f db_migration/setup.sql
```

마지막에 `COMMIT`이 보이면 성공입니다. 실패하면 전부 취소되므로 원인을 고친 뒤 다시 실행하면 됩니다.

### 3. 관리자 비밀번호 정하기

첫 계정 `sys_admin@daylog.it.kr`은 비밀번호를 정해야 로그인할 수 있습니다. `새비밀번호`를 바꿔 실행하세요.

```bash
psql "$DATABASE_URL" -c "update auth.users
  set encrypted_password = extensions.crypt('새비밀번호', extensions.gen_salt('bf'))
  where email = 'sys_admin@daylog.it.kr';"
```

`UPDATE 1`이 나오면 됩니다.

### 4. 앱 실행

앱은 저장소 루트가 아니라 **`daylog/` 폴더** 안에 있습니다. `daylog/.env.local` 파일을 만들고 값을 넣습니다.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=<프로젝트 주소>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<공개 키>
SUPABASE_SERVICE_ROLE_KEY=<비밀 키>
```

```bash
cd daylog
npm ci
npm run dev
```

http://localhost:3000 에서 3단계의 계정으로 로그인합니다. 팀과 직원은 `팀`, `직원 관리` 화면에서 추가합니다.

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 프로덕션 빌드 (타입 검사 포함) |
| `npm run start` | 빌드한 앱 실행 |
| `npm run lint` | ESLint 검사 |

자동화 테스트는 없습니다. 실제 화면을 조작하고 DB 값을 대조해 확인하며, 기준은 [인수 기준](./docs/03_requirements/14_acceptance_criteria.md)에 있습니다.

## 환경 변수

시작하기에서 넣은 세 값이면 기본 기능이 동작합니다. 나머지는 쓰려는 기능에 맞춰 채웁니다.

| 기능 | 변수 | 비고 |
|---|---|---|
| **기본 (필수)** | `NEXT_PUBLIC_SUPABASE_URL`<br>`NEXT_PUBLIC_SUPABASE_ANON_KEY` | 프로젝트 주소와 공개 키 |
| 계정 관리 · 정기 작업 | `SUPABASE_SERVICE_ROLE_KEY` | 비밀 키. RLS를 우회하므로 서버 전용 |
| 링크 주소 | `NEXT_PUBLIC_SITE_URL` | 초대 · 재설정 · 메일 링크에 쓰는 앱 주소 |
| AI 요약 | `LLM_API_KEY`<br>`LLM_MODEL` | Anthropic API 키. 모델은 비우면 코드 기본값 |
| 메일 | `NAVER_SMTP_HOST`<br>`NAVER_SMTP_PORT`<br>`NAVER_SMTP_USER`<br>`NAVER_SMTP_PASS`<br>`MAIL_FROM` | 포트 기본값 465. `MAIL_FROM`을 비우면 SMTP 계정으로 발송 |
| 정기 작업 | `CRON_SECRET` | 없으면 크론 API가 503으로 거부 |
| 공휴일 | `HOLIDAY_API_KEY` | 공공데이터포털 키. 없으면 공개 API(Nager.Date) 사용 |
| OS 알림 | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`<br>`VAPID_PRIVATE_KEY`<br>`VAPID_SUBJECT`<br>`PUSH_DISPATCH_SECRET` | DB의 `private.push_config`에도 발송 주소와 같은 시크릿을 넣고 `enabled`를 켜야 동작 |

> [!WARNING]
> `NEXT_PUBLIC_`으로 시작하는 값은 브라우저에 공개됩니다. 비밀 키에는 이 접두사를 붙이지 마세요.

## 정기 작업

[`daylog/vercel.json`](./daylog/vercel.json)에 등록된 Vercel Cron입니다. **Vercel에 배포했을 때만** 자동으로 돌며, 지금은 실행되지 않습니다.

| 작업 | 한국 시간 | 내용 |
|---|---|---|
| `daily-notify` | 매일 09:00 | 마감 임박, 팀 현황, 초대 만료, 메일 실패 알림 |
| `daily-report` | 매일 17:00 | 일일 리포트 메일 |
| `log-reminder` | 매일 21:00 | 기록이 빠진 사람에게 리마인더 메일 |
| `sync-holidays` | 일요일 17:00 | 올해와 내년 공휴일 갱신 |

## 폴더 구조

```text
.
├── daylog/                 Next.js 앱
│   ├── src/
│   │   ├── app/            화면과 API
│   │   │   ├── (app)/      로그인 후 화면
│   │   │   └── api/        admin · auth · cron · mail · push · summary
│   │   ├── components/     기능별 컴포넌트 (공용은 ui/)
│   │   ├── lib/            데이터 조회 · 저장, Supabase, 메일, 크론, 푸시
│   │   └── proxy.ts        로그인 · 권한별 화면 이동
│   └── vercel.json         정기 작업 등록
├── db_migration/           DB 전체를 만드는 setup.sql
├── docs/                   설계 문서
├── account.md              첫 계정과 권한 계층
└── components.md           컴포넌트 목록과 사용처
```

## 문서

처음이라면 **제품 개요 → 기술 스택 → 아키텍처** 순서로 읽는 것을 권합니다.

| 알고 싶은 것 | 문서 |
|---|---|
| 무엇을 왜 만들었나 | [제품 개요](./docs/01_overview/README.md) · [기술 스택](./docs/08_tech_stack/README.md) |
| 어떤 기능이 있나 | [기능](./docs/02_features/README.md) · [요구사항](./docs/03_requirements/README.md) · [화면](./docs/07_screen/README.md) |
| 어떻게 돌아가나 | [아키텍처](./docs/04_architecture/README.md) · [데이터베이스](./docs/05_database/README.md) · [API](./docs/06_api/README.md) · [보안](./docs/10_security/README.md) |
| 용어나 에러 코드 | [용어집](./docs/09_glossary/README.md) |
| 남은 작업 | [우선순위와 잔여 작업](./docs/01_overview/05_priorities_roadmap.md) |

문서에 나오는 "라이브"와 "프로덕션"은 운영하던 때의 기록입니다. 기능을 바꾸면 관련 문서도 함께 고칩니다. 규칙은 [docs/CLAUDE.md](./docs/CLAUDE.md)를 따릅니다.

## 라이선스 유의

간트 차트는 **DHTMLX Gantt 평가판**(`@dhx/trial-gantt`)을 씁니다. 평가 목적으로만 쓸 수 있으므로 계속 사용하려면 상용 라이선스를 구매하고 `@dhx/gantt`로 바꿔야 합니다. 조건은 설치된 패키지의 `daylog/node_modules/@dhx/trial-gantt/license.txt`에 있습니다.
