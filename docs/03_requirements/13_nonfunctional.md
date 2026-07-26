# REQ-NFR·REQ-TEC — 비기능·기술 운영 요구사항

> **대상**: DayLog 비기능(성능·상태 3종·모바일·접근성·안정성)·기술 운영(마이그레이션·배포·env·크론·시크릿·시드) 요구사항
> **작성일**: 2026-07-25
> **원천**: [../../feature-list.md](../../feature-list.md) 공통 요건 · [../README.md](../README.md) 고정 기준 · 설계 문서군 작업 계약 10절 기술 스택 · D-13·D-15 · 금지 6항

기능 요구사항(REQ-{도메인})과 별개로 전 시스템이 충족해야 할 품질 목표(REQ-NFR)와 기술·운영 요구사항(REQ-TEC)을 정의한다. 검증 수단이 없는 정성 목표는 두지 않고 측정·확인 가능한 조건으로만 서술한다.

---

## 비기능 요구사항 (REQ-NFR)

| 요구사항ID | 요구사항명 | 설명 | 접근 권한 | 우선순위 |
|-----------|-----------|------|----------|----------|
| REQ-NFR-01 | 성능·집계 | 집계는 DB에서 수행하고(REQ-GLB-15) 기간 조회는 단일 범위 쿼리·기간 인자 함수 1회 호출로 N+1을 금지한다(REQ-GLB-16). 조회 인덱스 — work_logs (user_id, logged_at) · work_log_entries (work_log_id) · work_log_entries (task_id) WHERE task_id IS NOT NULL · tasks (user_id, status, sort_key) · tasks (team_id) · tasks (parent_id) · leaves (user_id, leave_date) · ai_usage_logs (user_id, used_on) · mail_logs (user_id, sent_on) · team_access_logs (target_user_id, accessed_at) · task_comments (task_id, created_at) · task_comments (issue_id) WHERE issue_id IS NOT NULL · task_attachments (task_id, created_at) — 를 두어 목록·집계 응답을 실사용 규모에서 즉시 수준으로 유지한다. | 서버 | P0 |
| REQ-NFR-02 | 상태 3종 UI 공통 요건 | 전 화면이 **빈 상태(REQ-CMN-07)·진행 상태(REQ-CMN-08)·오류 상태(REQ-CMN-09)** 세 가지를 모두 갖춘다. 데이터가 없어도 화면이 깨지지 않고 다음 행동을 안내하며, 3초 이상 작업은 진행 표시와 중복 실행 차단을 두고, 오류는 사용자 문안으로 통지하며 코드는 노출하지 않는다. AI 생성 콘텐츠는 생성 표기를 함께 둔다(REQ-AI-13). 검증은 화면 22본 각각에 대해 세 상태를 확인하는 방식으로 수행한다. | 본인 | P1 |
| REQ-NFR-03 | 모바일 375px | 최소 375px 폭에서 화면 22본 전체가 정상 표시되고 주요 조작이 터치로 가능하다(REQ-CMN-10). 간트·WBS·타임시트·주간 히트맵은 가로 스크롤 컨테이너 + 최소 폭 보장으로 처리하고 헤더·제목 컬럼을 고정한다. 칸반은 좁은 폭에서 드래그 없는 상태 변경을 주 경로로 제공한다. 빈 상태와 데이터 있음 두 상태를 모두 검증 대상으로 둔다. | 본인 | P1 |
| REQ-NFR-04 | 진행·응답 표시 | 사용자 입력에 대한 반응을 즉시 보여준다 — 기록 저장·카드 이동은 낙관적 UI로 우선 반영하고 실패 시 롤백한다(REQ-LOG-14 · REQ-BOARD-08). 서버 왕복이 불가피한 작업(AI 요약·메일 발송·타임시트 확정·인수인계)은 진행 표시로 대체한다. 낙관적 반영과 진행 표시를 같은 화면에서 혼용할 때는 어느 것이 확정 상태인지 구분 표기한다. | 본인 | P1 |
| REQ-NFR-05 | 접근성·키보드 | 핵심 흐름(빠른 기록·타임테이블·보드)은 마우스 없이 키보드로 완결할 수 있다(REQ-QUICK-11 · REQ-BOARD-06 · REQ-WEEK-06). 포커스 표시·포커스 트랩(모달)·스크린 리더 레이블·색 대비를 확보하고 **정보를 색만으로 전달하지 않는다**(마감 임박·상태·등급은 텍스트·아이콘 병행 — REQ-BOARD-10). 드래그를 유일한 조작 수단으로 두는 기능을 만들지 않는다. | 본인 | P1 |
| REQ-NFR-06 | 가용성·안정성 | 서버리스 함수 조기 종료로 인한 메일 유실을 방지하고(발송 await — REQ-MAIL-01), 외부 의존(LLM·SMTP·공휴일 API) 장애는 502·429로 명확히 통지하며, **앱의 핵심 루프(기록 입력·조회)는 외부 장애와 무관하게 동작한다**. 크론 부분 실패는 멱등 재개로 수렴시키고 재실행이 중복 결과를 만들지 않게 한다. | 서버 | P1 |
| REQ-NFR-07 | Realtime·정책 성능 | 팀 동기화 Realtime 구독 수와 무료 티어 커넥션 한도를 배포 환경에서 확인한다(REQ-TEAM-20). RLS 정책의 역할 헬퍼 5종은 stable로 정의해 초기 계획 캐싱이 걸리게 하고, tasks.team_id 비정규화로 팀 정책 조인 비용을 줄인다. 정책을 추가·변경한 뒤에는 **소유 격리 검증을 전량 재실행**한다 — 정책 확장은 격리 회귀 위험이 가장 큰 변경이다. | 서버 | P1 |

---

## 기술·운영 요구사항 (REQ-TEC)

| 요구사항ID | 요구사항명 | 설명 | 접근 권한 | 우선순위 |
|-----------|-----------|------|----------|----------|
| REQ-TEC-01 | 마이그레이션 형상 관리 | 모든 스키마 변경을 supabase/migrations/ 아래 **NNNN_{name}.sql 4자리 번호** 파일로 형상 관리한다. RLS 정책·CHECK 제약·트리거를 테이블 생성 마이그레이션에 함께 담아 RLS 선활성 상태를 유지한다(REQ-GLB-11). 마이그레이션은 재현 가능해야 하며 순서 의존을 파일 번호로 표현한다. 이미 적용한 파일은 수정하지 않고 새 번호로 보정하며 번호를 재사용하지 않는다. 적용 순서는 enum → 테이블 → 제약·인덱스 → 헬퍼 → RLS → 트리거 → 함수·RPC → 시드다. | 서버 | P0 |
| REQ-TEC-02 | Vercel 배포 파이프라인 | GitHub 연동 자동 배포로 운영 환경을 구성한다. Route Handler 런타임(LLM·메일·크론·관리 경로)은 **Node.js로 고정**하고 Edge 런타임을 쓰지 않는다 — SMTP 연결 계층과 일부 Node API가 지원되지 않는다. 크론은 배포 설정 파일에 등록한다. 프리뷰 배포와 운영 배포가 서로 다른 Supabase 프로젝트·환경변수를 쓰도록 분리한다. | 서버 | P0 |
| REQ-TEC-03 | env·시크릿 관리 | 서버 전용 환경변수(LLM API 키·모델명·프로바이더 · Supabase service role 키 · CRON_SECRET · 네이버 SMTP 자격증명 · 발신 주소)와 클라이언트 노출 변수(Supabase URL · anon 키 · 사이트 URL)를 명확히 분리한다. **모델명은 환경변수로만 지정하고 코드에 하드코딩하지 않는다**(REQ-GLB-13). 저장소에 예시 환경변수 파일을 제공하되 실제 값은 담지 않는다. 서버 전용 변수에 클라이언트 노출 접두사를 붙이지 않는다. | 서버 | P0 |
| REQ-TEC-04 | 크론 등록 3종 | 정기 작업 3종을 **각각 독립 라우트로 분리 등록**한다 — 공휴일 동기화(주 1회) · 일일 리포트 메일(하루 1회) · 미기록 리마인더(하루 1회)다. 스케줄·실패·로그 단위를 작업과 1:1로 맞춰 한 작업의 장애가 다른 작업을 막지 않게 한다. 스케줄 표현식은 **UTC 고정**이며 지정 시각 정각이 아니라 시 단위 실행 창 안에서 실행되므로 분 단위 정확도를 전제한 설계를 두지 않는다. 세 라우트 모두 Authorization 헤더의 Bearer CRON_SECRET을 검증하고 불일치는 cron.unauthorized(401)로 거부한다. 함수 실행 시간 상한을 넘길 수 있는 작업은 대상을 배치로 나눈다. | 시스템 | P0 |
| REQ-TEC-05 | 빌드 산출물 키 미포함 | 프로덕션 빌드의 클라이언트 번들에 LLM API 키·Supabase service role 키가 포함되지 않음을 검증한다(REQ-GLB-09·10). 검증은 배포 전 절차에 포함하고 산출물 문자열 검사로 확인한다. 인수 기준(AC-10)의 확인 대상이다. | 서버 | P0 |
| REQ-TEC-06 | README 로컬 구동 | 저장소 README 절차만으로 신규 개발자가 로컬 구동에 도달할 수 있어야 한다 — 환경변수 예시·Supabase 프로젝트 구성·마이그레이션 적용·개발 서버 실행 절차를 문서화한다. 절차에 저장소 밖 사전 지식을 요구하지 않는다. 인수 기준(AC-11)의 확인 대상이다. | 서버 | P0 |
| REQ-TEC-07 | Storage 버킷 형상 | Storage 버킷 **2종**(avatars · task-files)을 마이그레이션·설정 절차로 형상 관리한다. **avatars**는 공개 읽기이며 정책은 경로 첫 세그먼트 기준 본인·관리자 쓰기, 인증 사용자 전원 읽기다(REQ-SET-02·03). **task-files**는 비공개이며 경로 첫 세그먼트가 태스크 식별자다 — 읽기는 그 태스크가 보이는 사용자이고 다운로드는 수명 60초 서명 URL로 발급하며, 쓰기·삭제는 그 태스크 담당자에 대해 is_my_member가 참인 팀장·관리자다(REQ-TASK-12·13·14). 두 버킷 모두 용량·MIME 제한을 버킷 설정으로 명시하고 애플리케이션 검증에 동일 규칙을 걸어 직접 업로드 경로가 우회되지 않게 한다. | 서버 | P1 |
| REQ-TEC-08 | 초기 시드 | 최초 관리자 계정과 전사 공용 카테고리 기본 세트, app_settings 단일 행(id = 1)을 시드 마이그레이션으로 생성한다. **app_settings 단일 행 시드는 이후 마이그레이션·함수가 행 존재를 전제해도 되도록 선행 적용**한다. 최초 관리자는 profiles.is_admin = true로 만들며 팀 소속은 선택이다(REQ-GLB-08) — 자기 회원가입 경로가 없으므로 시드 관리자가 없으면 어떤 계정도 만들 수 없다. 시드는 재현 가능하며 지정 이메일은 환경·문서로 관리한다. | 서버 | P1 |

---

## 관련 테이블

| 테이블 | 역할 |
|--------|------|
| (전 22테이블) | RLS 선활성·마이그레이션 형상 관리 대상 |
| app_settings | 단일 행 시드 선행 적용 대상(REQ-TEC-08) |
| categories | 전사 공용 기본 세트 시드 대상 |
| profiles | 최초 관리자 시드(is_admin = true) |
| work_logs · work_log_entries · tasks | 조회 인덱스 성능 기준 대상 |
| ai_usage_logs · mail_logs | append-only 상한 검사 인덱스 |
| team_access_logs | 피열람 이력 조회 인덱스 |

Storage 버킷 2종(avatars · task-files)이 형상 관리 대상에 포함된다.

## 관련 화면 코드

| 화면 코드 | 화면명 |
|----------|-------|
| (전 화면 공통) | 비기능 목표는 화면 22본 전체의 측정 대상이다 |

## 에러 코드

| 에러 코드 | HTTP | 발생 조건 |
|-----------|:--:|----------|
| cron.unauthorized | 401 | Bearer CRON_SECRET 불일치·헤더 부재 |
| cron.job_failed | 500 | 크론 작업 실행 중 처리 실패 — 멱등 재개 대상 |
| cron.upstream_failed | 502 | 공휴일 조회 등 외부 소스 응답 실패 |
| ai.generation_failed | 502 | 외부 LLM 장애 |
| mail.send_failed | 502 | 외부 SMTP 장애 |
| common.internal_error | 500 | 분류되지 않은 서버 오류 |

---

## 관련 문서

- [01_global_rules.md](./01_global_rules.md) — 금지 6항·형상·시크릿 기준의 전역 요구사항
- [16_official_references.md](./16_official_references.md) — 배포·크론·런타임 공식 문서
- [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md) — 배포 구성 정본
- [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md) — 마이그레이션·시드 정본
- [14_acceptance_criteria.md](./14_acceptance_criteria.md) — AC-10(키 미포함) · AC-11(로컬 구동)
