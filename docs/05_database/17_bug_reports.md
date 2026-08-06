# 17_bug_reports — 버그리포트·시스템 관리자 축

> **대상**: DayLog — 버그리포트 2테이블(bug_reports · bug_report_attachments) + sys_admin 권한 축(profiles.is_sys_admin · private.is_sys_admin())
> **작성일**: 2026-08-06
> **개정일**: 2026-08-06(3차) — **sys_admin ⊃ admin 재정의(0860 · 0861)**: `private.is_admin()`을 `is_admin OR is_sys_admin`으로 넓혀 admin 권한 전체를 sys_admin에게 연다(정책 재작성 없음 — 37정책이 전부 이 함수를 경유) · **profiles_admin_guard·profiles_is_sys_admin_guard의 축을 sys_admin으로 고정**(0840의 admin 이관을 되돌림, 에러 **team.not_sys_admin**) · **profiles_last_sys_admin_guard 신설** · profiles_last_admin_guard 계수를 `is_admin OR is_sys_admin`으로 확장 · private.notify_person_label의 열람 축도 확장 · 상호배타 CHECK **유지** · **0861은 0860이 실수로 revoke한 private.is_admin()의 authenticated EXECUTE 복구**
> **개정일**: 2026-08-06(2차) — **admin·sys_admin 권한 분리(D-34 · 0840 · 0850 · 1040)**: 두 축 상호배타 CHECK 신설 · is_sys_admin 부여 권한을 sys_admin → **admin**으로 이관(가드 에러 코드도 bug_report.not_sys_admin → **team.not_admin**) · profiles_select에 sys_admin 축 추가(0850) · 1030 무효화 및 **1040 전용 계정 시드**로 대체
> **원천**: db_migration/0800_bug_reports.sql · 0810_bug_report_rls.sql · 0820_rpc_bug_reports.sql · 1020_bug_files_bucket.sql · 1030_sys_admin_bootstrap.sql · 라이브 Supabase 실측(2026-08-06 — information_schema.columns 17컬럼 · pg_policies qual·with_check 전문 7정책 + storage 3 · pg_proc prosecdef·proacl·proconfig · pg_trigger 4 · pg_constraint 집계 · storage.buckets · get_advisors security)

사용자가 제품 결함을 제보하고 시스템 관리자가 처리하는 축이다. 기존 도메인과 세 가지가 다르다 — **팀에도 프로젝트에도 귀속되지 않고**, 작성 권한이 **인증 사용자 전원**에게 열려 있으며, 처리 권한이 팀 축(LEADER·MEMBER)·운영 축(is_admin)과 별개인 **세 번째 권한 축(sys_admin)** 위에 선다.

**2026-08-06 신설**: 테이블 2종(31·32번째) · 컬럼 17 · enum 1종 · RLS 정책 7 + storage 3 · 함수 5종 · 트리거 4 · 인덱스 2 · Storage 버킷 1종(bug-files) · 알림 kind 3종.

---

## sys_admin — 세 번째 권한 축

**user_role enum에 값을 더하지 않았고 is_admin을 재사용하지도 않았다.** profiles.is_sys_admin 단일 컬럼을 신설하고 private.is_sys_admin()이 그 컬럼만 보는, private.is_admin()과 완전 동형의 축을 하나 더 세웠다.

| 축 | 정본 | 판정 헬퍼 | 범위 |
|----|------|-----------|------|
| 전역 운영 관리 | profiles.**is_admin** | private.is_admin() | 계정 발급·팀 편성·카테고리·정책 |
| **시스템 관리(신설)** | profiles.**is_sys_admin** | **private.is_sys_admin()** | 버그리포트 열람·상태 전이·해결내역 + **admin 계정 관리**. 그 밖의 admin 능력은 `private.is_admin()`이 이 컬럼도 보므로(0860) 자동으로 포함된다 |
| 팀 역할 | team_members.role | private.is_my_member() 등 | 팀별 LEADER·MEMBER |
| 프로젝트 역할 | project_members.role | private.led_project_ids() 등 | 프로젝트별 PM·PL·MEMBER·VIEWER |

**축을 나눈 이유**: user_role에 값을 더하는 길은 0002 헤더가 봉인했고(ALTER TYPE DROP VALUE 불가), is_admin을 재사용하면 "계정·팀·정책 관리자"와 "버그 처리 담당"이 한 플래그에 묶여 **한쪽만 주는 운영이 불가능**해진다.

**profiles.is_sys_admin**은 boolean NOT NULL DEFAULT false이며 profiles를 11 → **12컬럼**으로 넓혔다([01_profiles_settings.md](./01_profiles_settings.md)).

**private.is_sys_admin()**은 STABLE · security definer · SET search_path = '' 이고 authenticated에만 EXECUTE가 있다(public·anon revoke) — private.is_admin()과 같은 형태다. definer인 이유도 같다: 판정이 profiles를 읽어야 하는데 invoker면 profiles_select 범위(본인 OR shares_team OR is_admin)에 가려 판정이 흔들린다. 반환이 boolean뿐이라 행 내용이 새지 않고, auth.uid()가 NULL이면 exists가 false라 fail-closed다.

### sys_admin ⊃ admin — 포함관계 (0860, 2026-08-06 확정)

**사용자 확정 요구**: sys_admin은 admin 권한을 **전부 포함하는 최상위 권한**이다. 차이는 정확히 둘 — ① 버그리포트 해결 처리 ② admin 계정 관리. 그 밖의 admin 능력(팀·프로젝트·카테고리·회사 정책·타임시트·직원 관리)은 sys_admin도 전부 갖는다.

**구현 지점은 `private.is_admin()` 한 곳이다.**

```sql
-- 0860
select exists (select 1 from public.profiles p
                where p.id = (select auth.uid())
                  and (p.is_admin or p.is_sys_admin));
```

라이브 실측(2026-08-06 pg_policies 전수)으로 **admin 축을 보는 정책 37건이 전부 이 함수를 경유하고, is_admin 컬럼을 직접 보는 정책은 0건**이었다. 헬퍼(can_author_project · can_write_project · is_my_member)와 RPC·트리거 가드도 같은 함수를 거친다. 그래서 함수 하나를 넓히면 admin 권한 전체가 sys_admin에게 열리며, 정책 37건을 개별 재작성할 때 생기는 누락 구멍이 원천적으로 없다.

**①은 영향을 받지 않는다** — bug_reports_select(0810)와 update_bug_report_status·bug_reports_column_guard(0820)는 `private.is_sys_admin()`을 보므로 admin은 여전히 남의 리포트를 읽지도 상태를 바꾸지도 못한다. 실측(RLS 세션 시뮬레이션, 0860 적용 후): admin 세션 `select count(*) from bug_reports` = **0**(전체 1건), sys_admin 세션 = 1.

**⚠ private.is_admin()의 authenticated EXECUTE 권한을 절대 revoke하지 마라(0861).** RLS 정책 표현식은 질의를 실행하는 롤의 권한으로 평가되므로, authenticated에 EXECUTE가 없으면 이 함수를 참조하는 모든 정책이 데이터 판정 이전에 **42501 permission denied for function is_admin**으로 실패한다 — 로그인 사용자 전원의 조회가 막힌다. 0860이 실수로 revoke했고 0861이 `grant execute … to authenticated`로 복구했다(0200_rls_helpers.sql:93-94의 원래 계약).

### 상호배타 CHECK는 유지된다 (D-34 · 0840)

**profiles_admin_axes_exclusive_chk**가 not (is_admin and is_sys_admin)을 강제한다. 0860은 이 CHECK를 건드리지 않았다 — **데이터는 배타(한 사람의 등급은 하나), 권한은 코드의 포함관계**로 표현한다. 그래야 "관리자 목록"(listAccounts adminOnly = `is_admin = true`)과 마지막 관리자 계수 같은 집계가 단순하게 유지되고, 두 컬럼이 동시에 true인 상태를 각 호출부가 어떻게 다룰지 매번 결정할 필요가 없다.

트리거가 아니라 **CHECK 제약**으로 둔 이유는 판정이 같은 행의 두 컬럼만 보므로 표현식으로 끝나기 때문이다. 그리고 CHECK에는 **우회구가 없다** — 가드 트리거들이 auth.uid() NULL 경로(마이그레이션·service role)를 통과시키는 것과 달리, 이 규칙은 어느 경로로도 뚫리지 않는다. 위반은 SQLSTATE **23514**로 올라오며 앱이 한국어 문안으로 정제한다.

권한 계층은 **sys_admin → admin 계정 발급 → admin이 팀장·팀원 발급**이다. 그래서 **1030이 admin에게 부여했던 is_sys_admin은 0840이 회수했다**(is_admin을 남기고 is_sys_admin을 뗐다 — 운영 관리자의 기존 권한을 끊는 쪽이 훨씬 파괴적이므로).

### 부여 통제 — 두 가드 모두 sys_admin 축이다 (0860)

profiles BEFORE UPDATE OF에 붙는 definer 가드 두 개(**profiles_admin_guard** = is_admin · **profiles_is_sys_admin_guard** = is_sys_admin)는 세 분기의 순서·의미가 같다.

1. 값이 그대로면 통과(BEFORE UPDATE OF는 컬럼이 UPDATE 목록에 있기만 해도 발화한다)
2. auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role Route Handler)는 우회 — 계정 발급 API가 이 구멍을 통과한다
3. 그 외에는 **sys_admin 세션만** 변경할 수 있다 — 에러 **team.not_sys_admin(P0001)**

**③이 0860의 핵심 개정이다.** 0840은 profiles_is_sys_admin_guard의 축을 sys_admin → admin으로 옮겼고 그 근거는 "상호배타 아래에서 sys_admin 0명이면 첫 부여가 불가능해 교착"이었다. 그 논거는 **부트스트랩 문제이지 권한 설계가 아니며**, 실제 부트스트랩은 1030·1040이 auth.uid() NULL 우회구로 이미 해결하고 있었다. 요구 ②("admin 계정 관리는 sys_admin만")를 지키려면 두 가드 모두 sys_admin 축이어야 한다 — 0840판을 그대로 두면 0860으로 넓어진 `private.is_admin()` 때문에 **admin이 admin을, admin이 sys_admin을 발급할 수 있게 된다**. 교착 방지는 축 이관이 아니라 **마지막 sys_admin 보호**로 푼다(아래).

에러 코드를 team.not_admin → **team.not_sys_admin**으로 바꾼 이유: 요구 권한이 sys_admin이므로 종전 코드는 "관리자인데 관리자 권한이 없다"는 문안을 낳는다. team.not_sys_admin은 2026-08-06 신설된 등재 코드이며 앱 매핑(managers/route.ts SEED_ERROR_TEXT)이 이미 문안을 갖고 있다.

**라이브 검증**(RLS 세션 시뮬레이션, 0860 적용 후):

| 시도 | 결과 |
|---|---|
| admin이 sys_admin 계정의 is_admin을 켬 | **P0001 team.not_sys_admin** (profiles_admin_guard) |
| admin이 일반 직원에게 is_sys_admin 부여 | **P0001 team.not_sys_admin** (profiles_is_sys_admin_guard) |
| sys_admin이 일반 직원에게 is_admin 부여 | **성공**(is_admin=true 반환) |

**트리거 발화 순서는 이름 알파벳 순이다.** profiles BEFORE UPDATE 기준 profiles_admin_guard → profiles_is_sys_admin_guard → profiles_last_admin_guard → **profiles_last_sys_admin_guard** → profiles_set_updated_at이다(0860 신설분 포함 · a < i < la < ls < se — 라이브 pg_trigger 실측). 권한 판정(is_sys_admin_guard)이 잠금 판정(last_sys_admin_guard)보다 **먼저** 오므로, 권한 없는 세션에는 잠금 사유가 아니라 권한 부족이 보고된다. "거부 판정이 set_updated_at보다 먼저"도 유지된다.

### 첫 sys_admin은 데이터로 심는다 (1040)

상호배타 + "admin이 부여" 규칙 아래에서 **첫 sys_admin은 SQL로만 만들 수 있다**(admin이 화면에서 부여할 수도 있으나, 0840 직후에는 sys_admin이 0명이라 버그리포트 처리 경로가 잠긴 상태가 된다). 그래서 1040_seed_sys_admin_account.sql이 sys_admin@daylog.it.kr 계정 1개를 0930의 계정 시드 패턴 그대로 만든다 — auth.users(GoTrue 토큰 8컬럼을 ''로 채움) · auth.identities · profiles(is_sys_admin=true · is_admin=false · 온보딩 완료) · 설정 2종. **is_sys_admin을 INSERT로 세우는 것이 안전한 이유**는 가드가 BEFORE UPDATE OF라 INSERT에 발화하지 않기 때문이다(0930이 is_admin을 같은 이유로 INSERT에 세운 것과 동형).

1030은 그 시점의 부트스트랩이었고 0840이 그 결과를 회수했으므로, **신규 환경에서 1030은 사실상 무효 단계다**(멱등 UPDATE가 0행을 갱신하고 지나간다). 실효 부트스트랩은 1040이다.

### sys_admin은 조직 축과 독립이다

team_members.role(LEADER·MEMBER)과 is_sys_admin은 서로 다른 컬럼이므로 **sys_admin도 팀장·팀원으로 배정될 수 있다** — 별도 DDL이 필요 없다. 다만 **0860 이후 배정이 필수는 아니다**: 화면 역할 승격(useTeamRole → useIsAdmin)이 `is_admin OR is_sys_admin`을 보므로 sys_admin은 admin과 똑같이 "팀 소속 없이 전역"으로 동작한다. 종전 문서의 "sys_admin은 조직 화면에서 자기 팀 역할 그대로 동작한다"는 서술은 0860으로 **폐기됐다**.

### 마지막 한 명 보호 — 두 가드 (0860)

**profiles_last_sys_admin_guard [신설]**. 0860으로 두 축의 부여 권한이 모두 sys_admin에게 모였으므로 **sys_admin 0명은 admin·sys_admin 발급 경로의 영구 잠금**이다(복구는 SQL 우회구뿐). 마지막 한 명의 회수를 막아 그 상태에 도달하지 않게 한다. 인수인계는 가능하다 — 새 sys_admin을 먼저 부여하면 계수가 2가 되어 회수가 열린다. profiles_last_admin_guard와 같은 구조·같은 우회구(auth.uid() NULL)를 쓰고, 에러 코드도 기존 **team.last_admin_protected**를 재사용한다(보호 대상이 "마지막 최상위 관리자"로 같고, 새 코드를 만들면 앱 매핑 없는 미등재 코드가 하나 더 는다).

> 종전 문서의 "last_sys_admin 보호 가드를 두지 않았다"는 근거는 **폐기됐다.** 그 논거("admin이 부여 권한을 갖고 있어 언제든 다시 세울 수 있다")가 0860으로 성립하지 않는다.

**profiles_last_admin_guard [개정]**. 0300판은 `is_admin` 계수만 봤다. 포함관계 도입 후 그 계수는 보호하려는 불변식과 어긋난다 — 지키려는 것은 "is_admin 컬럼이 하나 이상"이 아니라 **"운영 권한을 가진 계정이 하나 이상"** 이고 sys_admin이 그 권한을 전부 갖기 때문이다. 계수를 `is_admin or is_sys_admin`으로 넓혔다. 결과적으로 sys_admin이 존재하면 마지막 admin의 강등이 허용되는데, 그 상태에서도 팀·프로젝트·정책 관리는 sys_admin이 그대로 수행하므로 잠금이 아니다.

**라이브 검증**(RLS 세션 시뮬레이션, 0860 적용 후):

| 시도 | 결과 |
|---|---|
| 마지막 sys_admin이 자기 is_sys_admin 회수 | **P0001 team.last_admin_protected** (profiles_last_sys_admin_guard) |
| sys_admin이 마지막 admin을 강등 | **성공**(is_admin=false 반환 — sys_admin이 남아 잠금이 아니다) |

앱 표면인 `/api/admin/deactivate`의 자체 검사는 여전히 is_admin 계수만 보므로 더 엄격하다 — 이 가드가 느슨해져도 그 경로의 동작은 바뀌지 않는다.

---

## 테이블 목록

| # | 테이블 | 테이블 번호 | 보관 내용 | 컬럼 |
|---|--------|:----------:|----------|:----:|
| 1 | bug_reports | 31 | 제보 본문·상태·해결내역·처리자 | 9 |
| 2 | bug_report_attachments | 32 | 제보 첨부 메타(append-only) | 8 |

컬럼 합계 **17**이다. 신설 테이블이 기존 30개의 번호를 밀지 않도록 맨 뒤에 붙이는 규약을 그대로 따랐다(task_links 23 · projects 24·25 · documents 26~29 · project_checklist_items 30의 선례).

---

## enum — bug_report_status

| 값 | 뜻 |
|----|-----|
| PENDING | 대기중(기본값) — 작성자가 수정·삭제할 수 있는 유일한 상태 |
| IN_PROGRESS | 진행중 |
| RESOLVED | 해결 — resolution·resolver_id·resolved_at이 함께 채워진다 |

전이는 update_bug_report_status RPC만 수행한다. 라벨 3개가 더해져 enum이 16 → **17종 · 라벨 69 → 72**가 됐다([07_constraints_integrity.md](./07_constraints_integrity.md)).

---

## 테이블 명세

### 1. bug_reports — 사용자 버그 제보

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | DEFAULT gen_random_uuid() |
| reporter_id | uuid | N | FK → auth.users.id (**CASCADE**) | 작성자. 소유 축이라 계정이 사라지면 리포트도 함께 사라진다 |
| content | text | N | | 제보 본문. CHECK 1~4000자 |
| status | bug_report_status | N | | DEFAULT 'PENDING'. 전이는 RPC 전용 |
| resolution | text | Y | | 해결내역(**선택 입력**). CHECK 2000자 이하. RESOLVED에서 벗어나면 NULL로 초기화된다 |
| resolver_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 처리자. 귀속 축이라 계정이 사라져도 "해결됨"이라는 사실은 남는다 |
| resolved_at | timestamptz | Y | | 해결 시각 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + bug_reports_set_updated_at 트리거 |

- 제약 5종: PK(id) · FK 2 · CHECK bug_reports_content_len_chk(1~4000) · CHECK bug_reports_resolution_len_chk(NULL 또는 2000자 이하).
- **resolution을 NOT NULL로 두지 않았다** — 해결내역은 선택 입력이다(사용자 결정 2026-08-06). 한 줄로 끝나는 오탈자 수정까지 서술을 강제하면 형식적인 문자열이 쌓인다.
- 트리거 3종: bug_reports_column_guard(BEFORE UPDATE) · bug_reports_set_updated_at(BEFORE UPDATE) · bug_reports_notify_insert(AFTER INSERT).

### 2. bug_report_attachments — 제보 첨부(append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | DEFAULT gen_random_uuid() |
| report_id | uuid | N | FK → bug_reports.id (**CASCADE**) | 부모 리포트 |
| uploader_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 업로더 |
| file_name | text | N | | 원본 파일명. CHECK 1~255자 |
| file_size | bigint | N | | CHECK 0 초과 · 10485760(10MB) 이하 |
| mime_type | text | N | | CHECK 1~255자 |
| storage_path | text | N | **UQ** | bug-files 버킷 경로. bug_report_attachments_path_uniq |
| created_at | timestamptz | N | | DEFAULT now() |

- **updated_at이 없고 set_updated_at도 붙지 않는다** — append-only라서다. 교체는 삭제 후 재업로드이며 UPDATE 정책도 만들지 않았다(task_attachments 선례).
- **file_size 상한 10MB가 버킷 설정과 CHECK 두 곳에 있다.** 버킷 제한은 Storage 업로드를, CHECK는 메타 INSERT를 막는다 — 업로드 없이 REST로 행만 삽입하는 경로를 버킷 설정은 보지 못한다.

---

## 인덱스 2개

| 인덱스 | 대상 | 용도 |
|--------|------|------|
| bug_reports_reporter_created_idx | bug_reports (reporter_id, created_at desc) | 내 리포트 목록 최신순 + 계정 삭제 시 CASCADE 탐색 |
| bug_report_attachments_report_created_idx | bug_report_attachments (report_id, created_at) | 상세의 첨부 목록 + 리포트 삭제 CASCADE 탐색 |

**만들지 않은 인덱스와 근거**(0110 관례)

- bug_reports (created_at desc) — 전체 스코프 목록은 sys_admin 화면 한정이고 조직 전체 제보 총량이 작다. 정렬 전용 인덱스는 쓰기마다 비용을 무는데 읽기 이득이 seq scan + sort와 갈리지 않는다.
- bug_reports (status) — 상태 칩은 이미 가져온 목록 위의 필터라 별도 조회 축이 아니고 값이 3종뿐이라 선택도도 낮다.
- bug_reports.resolver_id · bug_report_attachments.uploader_id — 둘 다 SET NULL 축이고 계정 삭제는 제품 기능이 아니라 운영 경로다.
- profiles (is_sys_admin) 부분 인덱스 — 접수 알림 트리거가 매 INSERT마다 sys_admin을 훑지만 profiles는 조직 인원 규모라 전체 스캔이 인덱스 조회보다 싸다.

---

## RLS 정책 7개

두 테이블 다 ROW LEVEL SECURITY ENABLE이고 FORCE는 없다. 대상 롤은 전부 authenticated다.

| # | 테이블 | 정책명 | cmd | USING | WITH CHECK |
|---|--------|--------|-----|-------|------------|
| 1 | bug_reports | bug_reports_select | SELECT | reporter_id = uid **OR is_sys_admin()** | — |
| 2 | bug_reports | bug_reports_insert | INSERT | — | reporter_id = uid |
| 3 | bug_reports | bug_reports_update | UPDATE | reporter_id = uid AND **status = 'PENDING'** | 같은 조건 |
| 4 | bug_reports | bug_reports_delete | DELETE | reporter_id = uid AND **status = 'PENDING'** | — |
| 5 | bug_report_attachments | bug_report_attachments_select | SELECT | EXISTS(bug_reports b WHERE b.id = report_id) — 부모 가시성 상속 | — |
| 6 | bug_report_attachments | bug_report_attachments_insert | INSERT | — | uploader_id = uid AND EXISTS(b WHERE b.id = report_id AND b.reporter_id = uid AND b.status = 'PENDING') |
| 7 | bug_report_attachments | bug_report_attachments_delete | DELETE | EXISTS(b WHERE b.id = report_id AND b.reporter_id = uid AND b.status = 'PENDING') | — |

권한 매트릭스로 접으면 이렇다.

| 행위 | 주체 |
|------|------|
| 작성 | **인증 사용자 전원**(본인 명의로만 — WITH CHECK가 위조를 막는다) |
| 열람 | 작성자 본인 + **전 sys_admin**(팀·리더 확장 없음) |
| 수정 | 작성자 본인 · **PENDING 한정** · **content 컬럼만**(컬럼 가드) |
| 삭제 | 작성자 본인 · PENDING 한정 |
| 상태 전이·해결내역 | **sys_admin 전용 definer RPC가 유일 경로** |

- **열람을 팀·리더로 넓히지 않은 이유**: 제보 본문에는 사용자가 겪은 화면·데이터가 그대로 적히므로 처리 담당 외에 넓히지 않는다.
- **첨부는 읽기와 쓰기의 축이 다르다** — 읽기는 부모 가시성 상속이라 sys_admin에게도 열리지만, 쓰기는 작성자 전용이다.
- **bug_report_attachments_delete에 uploader_id 조건을 다시 걸지 않았다** — INSERT 정책이 uploader_id = 작성자를 이미 강제하므로 부모 축이 곧 업로더 축이다. 조건을 더하면 uploader_id가 SET NULL된 행(계정 정리 후)만 아무도 못 지우는 잔여가 된다. task_attachments_delete가 업로더 축을 OR로 남긴 것은 거기서는 쓰기 축(is_my_member)과 업로더가 갈릴 수 있기 때문이고, 여기서는 갈리지 않는다.

### 만들지 않은 정책 — 부재가 곧 설계다

| 대상 | 없는 명령 | 근거 |
|------|-----------|------|
| bug_report_attachments | **UPDATE** | 교체는 삭제 후 재업로드(task_attachments 선례). 경로만 바꾸는 UPDATE를 열면 메타와 Storage 실물이 어긋난다 |
| bug_reports | **sys_admin UPDATE** | sys_admin이 남의 리포트 행을 직접 고칠 경로를 두지 않는다. 상태 전이가 전부 RPC 경유여야 알림 발화·해결내역 초기화가 한 트랜잭션에서 보장된다(documents의 "쓰기는 전부 definer RPC" 선례) |
| bug_reports | **sys_admin DELETE** | 하드 삭제는 제품 기능이 아니다 |
| bug_reports | 작성자의 **RESOLVED·IN_PROGRESS 수정·삭제** | 정책식의 status = 'PENDING'이 막는다. 처리에 들어간 뒤 제보 원문이 바뀌면 sys_admin이 본 근거와 남은 기록이 갈린다 |
| bug_report_attachments | **sys_admin 쓰기** | 처리자는 열람만 한다(SELECT는 부모 가시성 상속으로 이미 열려 있다) |

---

## 트리거 4종

| 트리거 | 함수 | definer | 부착 | 내용 | 에러 |
|--------|------|:-------:|------|------|------|
| profiles_is_sys_admin_guard | profiles_is_sys_admin_guard | **✔** | profiles BEFORE UPDATE OF is_sys_admin | **sys_admin 세션만** 부여·회수 가능(**0860에서 축 복원** — 0840의 admin 이관을 되돌렸다). 자기 상향은 상호배타 CHECK가 막는다. auth.uid() NULL 우회 | **team.not_sys_admin** |
| profiles_admin_guard | profiles_admin_guard | **✔** | profiles BEFORE UPDATE OF is_admin | **sys_admin 세션만** 부여·회수 가능(**0860 개정** — 0300 원본은 admin 세션이었다). auth.uid() NULL 우회 | **team.not_sys_admin** |
| profiles_last_sys_admin_guard | profiles_last_sys_admin_guard | **✔** | profiles BEFORE UPDATE OF is_sys_admin | **0860 신설** — 마지막 sys_admin의 회수를 막는다(0명 = 발급 경로 영구 잠금). auth.uid() NULL 우회 | **team.last_admin_protected** |
| bug_reports_column_guard | bug_reports_column_guard | ✗ | bug_reports BEFORE UPDATE | id·reporter_id·status·resolution·resolver_id·resolved_at·created_at **7컬럼 변경 거부** → 작성자에게 열린 컬럼은 content 하나. sys_admin 세션과 auth.uid() NULL 경로는 면제 | bug_report.field_locked |
| bug_reports_set_updated_at | set_updated_at | ✗ | bug_reports BEFORE UPDATE | new.updated_at := now() | — |
| bug_reports_notify_insert | notify_bug_report | **✔** | bug_reports AFTER INSERT | 전 sys_admin에게 BUG_REPORT_SUBMITTED 발화 | — |

**발화 순서(이름 알파벳 순)**: bug_reports_column_guard → bug_reports_set_updated_at (c < s) — 거부가 먼저 판정된다. bug_reports_notify_insert는 이벤트가 달라 순서 의존이 없다.

**bug_reports_column_guard가 invoker인 이유**: 0300의 판정 기준("invoker면 판정이 틀리는가")을 그대로 적용한다. 이 함수는 OLD·NEW 튜플 비교와 definer 헬퍼 호출뿐이라 호출자 컨텍스트에서도 판정이 같다(documents_column_guard·notifications_column_guard와 같은 분류). updated_at은 검사 대상에서 뺀다 — set_updated_at이 덮어쓴다.

**면제 축이 GUC가 아니라 private.is_sys_admin()인 이유**: 0600(app.notify_writer)·0740(app.doc_version_sync)이 트랜잭션 로컬 GUC를 쓴 것은 쓰기 주체의 권한을 가드 안에서 표현할 수단이 없었기 때문이다. 여기서는 쓰기 주체의 권한 축이 그대로 sys_admin이라 헬퍼 한 번으로 판정된다 — 신호를 세우고 되돌리는 상태 관리가 통째로 필요 없다. definer 함수 안에서도 auth.uid()는 호출자 JWT를 그대로 읽으므로 RPC 경로에서 참이 된다.

**면제가 권한을 넓히지 않는 이유**: sys_admin에게는 bug_reports UPDATE 정책 자체가 없다. 자기가 쓴 PENDING 리포트만이 유일한 직접 UPDATE 경로이고, 그 경우 RPC로 할 수 있는 일과 같다.

---

## RPC — update_bug_report_status (sys_admin 전용 · definer)

시그니처는 (p_report_id uuid, p_status public.bug_report_status, p_resolution text DEFAULT NULL) → void이며 security definer · SET search_path = '' 이고 authenticated에만 EXECUTE가 있다(public·anon revoke).

**bug_reports에 sys_admin용 UPDATE 정책이 없어 이 함수가 상태 전이의 유일한 쓰기 경로다.** definer가 정책을 우회하므로 함수 첫머리의 권한 검사가 최종 강제다(add_document_version 선례).

**검사 순서**

1. 미인증 → auth.unauthenticated(28000)
2. 권한 → **bug_report.not_sys_admin**(P0001)
3. 미존재 → common.not_found(P0002)
4. 같은 상태로의 전이 → **bug_report.invalid_transition**(P0001)
5. 전이 수행

**권한을 존재 확인보다 먼저 두는 이유**: 순서를 바꾸면 권한 없는 사용자가 not_found / P0001의 차이로 특정 id의 리포트 존재 여부를 알아낼 수 있다.

**같은 상태로의 전이를 거부하는 이유**: 통과시키면 resolved_at·resolver_id가 조용히 갱신되고 작성자에게 같은 알림이 매번 다시 간다.

**전이 결과**

| 대상 상태 | 처리 |
|-----------|------|
| RESOLVED | resolution = nullif(trim(p_resolution), '') · resolver_id = 호출자 · resolved_at = now() |
| 그 외(PENDING · IN_PROGRESS) | resolution · resolver_id · resolved_at **3종 초기화** |

RESOLVED에서 벗어나는 전이(재오픈·되돌림)가 처리 흔적을 지우는 이유는, 남겨 두면 "대기중인데 해결내역이 있는" 행이 생기고 화면이 그것을 해결로 읽기 때문이다. 이전 상태가 RESOLVED가 아니면 세 컬럼이 이미 NULL이라 무해한 no-op이다.

**만들지 않은 것과 근거**

- 리포트 생성·수정·삭제 RPC — 전부 RLS로 충분하다. definer로 감싸야 할 원자성이나 권한 승격이 없는데 RPC를 두면 정책과 함수 두 곳이 같은 규칙을 갖게 된다.
- 상태 라벨 헬퍼(private.notify_status_label 대응물) — 쓰이는 곳이 이 함수 한 군데뿐이라 전역 객체를 만들지 않고 case 식을 인라인한다. task_status는 알림 함수 여럿이 공유해 헬퍼가 필요했다.

---

## 알림 kind 3종

알림 kind는 text이므로(0600의 enum 봉인 관례) DDL이 필요 없다.

| kind | 발화 지점 | 수신자 | 본문 |
|------|-----------|--------|------|
| **BUG_REPORT_SUBMITTED** | notify_bug_report 트리거(AFTER INSERT) | **전 sys_admin** | 작성자 표시명 · 본문 앞 80자 |
| **BUG_REPORT_RESOLVED** | update_bug_report_status(RESOLVED 전이) | 작성자 | 해결내역, 없으면 "이전 → 해결" |
| **BUG_REPORT_STATUS_CHANGED** | update_bug_report_status(그 외 전이) | 작성자 | "이전 → 이후"(대기중·진행중·해결) |

- **link_path는 /bug-reports?report={id}** 이며, **notifications.task_id는 항상 null이다** — 그 컬럼이 public.tasks FK라 리포트 id를 넣으면 FK 위반으로 제보 자체가 실패한다.
- **dedupe_key도 null이다** — 제보와 상태 전이는 건마다 독립 사안이라 코얼레싱하면 앞 건·중간 전이가 가려진다. NULL이면 부분 UNIQUE 대상 밖이라 항상 새 행이 생긴다.
- **접수는 트리거가, 전이는 RPC가 발화한다.** 접수는 INSERT 한 경로뿐이라 트리거가 누락 없이 덮고, 전이는 RPC 밖에 경로가 없어 함수 안에서 문맥(이전 상태)을 갖고 만든다.
- **자기 자신 발화 억제는 push_notification이 이미 한다**(actor == 수신자면 return) — sys_admin이 스스로 제보하거나 자기 제보를 처리한 경우가 여기에 해당한다.
- **작성자 표시명에 private.notify_person_label을 쓰지 않는다.** 그 헬퍼는 수신자가 볼 자격이 없는 사람의 실명을 역할 라벨로 가리는 장치인데, 여기 수신자는 sys_admin이고 bug_reports_select로 본문과 reporter_id를 이미 읽는다 — 가릴 대상이 없다. 표시명 조회가 실패해도 알림은 나가야 하므로 coalesce로 '알 수 없음'을 채운다.

---

## Storage — bug-files 버킷

| 항목 | 값 |
|------|-----|
| 공개 여부 | **비공개** |
| 용량 상한 | **10MB**(10485760) |
| 허용 MIME | **15종** — task-files와 동일(이미지 4 · PDF · 텍스트 3 · Office 6 · zip) |
| 경로 규약 | **{bug_report_id}/{uuid}_{safe_file_name}** |
| 정책 | SELECT · INSERT · DELETE **3개**(UPDATE 없음) |

**task-files를 재사용하지 않은 이유**: task-files의 권한 축은 "그 태스크가 보이는가 / 담당자에 대해 is_my_member인가"다. 버그리포트에는 태스크가 없어 축 자체가 성립하지 않고, 경로 첫 세그먼트를 리포트 id로 쓰면 같은 버킷 안에 판정 규칙이 둘 섞인다. 용량·MIME은 태스크 첨부와 같은 성격(스크린샷·로그·문서)이라 task-files와 동일하게 맞췄다 — project-docs의 HWP 3종·50MB는 납품 산출물 축이라 쓰지 않는다.

| # | 정책명 | cmd | 조건 |
|---|--------|-----|------|
| 1 | bug_files_select | SELECT | bucket_id = 'bug-files' AND foldername[1]이 uuid 형식 AND EXISTS(bug_reports b WHERE b.id = foldername[1]::uuid) — **부모 가시성 상속** |
| 2 | bug_files_insert | INSERT | 위 조건 + b.reporter_id = uid AND b.status = 'PENDING' |
| 3 | bug_files_delete | DELETE | INSERT와 같은 축 |

- **uuid 정규식(^[0-9a-fA-F-]{36}$)을 캐스팅보다 먼저 거는 이유**: ::uuid 캐스팅이 실패하면 정책 평가 자체가 22P02로 터져 다른 버킷의 오브젝트 조회까지 말려든다(task_files_* 선례).
- **파일명 앞에 uuid를 붙이는 이유**: 같은 이름의 파일을 두 번 올려도 경로가 충돌하지 않게 한다. 원본 파일명은 bug_report_attachments.file_name이 보존한다.
- **UPDATE 정책이 없다** — 교체는 삭제 후 재업로드다(task-files와 같은 규약).

### 알려진 제약 ② — 삭제 순서 계약(오브젝트 먼저 → 행 나중)

**bug_files_delete 정책이 부모 리포트의 존재·PENDING을 요구하므로, 리포트 행을 먼저 지우면 그 리포트의 오브젝트는 더 이상 지울 수 없다**(고아 오브젝트로 남는다). 따라서 **앱은 Storage 오브젝트를 먼저 정리한 뒤 리포트 행을 지운다.** 이 순서는 정책이 강제하지 못하는 애플리케이션 계약이다.

owner = auth.uid() 축을 OR로 열어 이 문제를 피하는 길(task_files_delete 선례)은 택하지 않았다 — 그러면 IN_PROGRESS·RESOLVED 리포트의 첨부 실물을 작성자가 언제든 지울 수 있게 되고, 메타(bug_report_attachments)는 PENDING이 아니면 못 지우므로 **처리 중인 제보의 증빙만 사라진다.** 고아 오브젝트(비가시·용량만 점유)보다 이쪽이 나쁘다는 판단이다.

---

## 에러 코드

| 코드 | 발화처 | 뜻 |
|------|--------|-----|
| **bug_report.not_sys_admin**(P0001) | update_bug_report_status | sys_admin 세션이 아니다 |
| **bug_report.field_locked**(P0001) | bug_reports_column_guard | content 외 컬럼을 바꾸려 했다 |
| **bug_report.invalid_transition**(P0001) | update_bug_report_status | 같은 상태로의 전이다 |
| **team.not_sys_admin**(P0001) | profiles_is_sys_admin_guard · **profiles_admin_guard** | is_sys_admin·is_admin을 바꾸려는 세션이 sys_admin이 아니다(**0860** — 0840판의 team.not_admin을 대체) |
| **team.last_admin_protected**(P0001) | profiles_last_admin_guard · **profiles_last_sys_admin_guard** | 마지막 최상위 관리자를 회수하려 한다(0860 신설분 포함) |
| **team.not_sys_admin**(403) | /api/admin/managers 가드 · /api/admin/invite의 관리자 부여 거부 | Route Handler 계층. DB 코드가 아니다 |
| SQLSTATE **23514** | profiles_admin_axes_exclusive_chk | 두 전역 축을 겸하려 했다(0840). 앱이 한국어 문안으로 정제한다 |
| auth.unauthenticated(28000) | update_bug_report_status | 기존 코드 재사용 |
| common.not_found(P0002) | update_bug_report_status | 기존 코드 재사용 |

위 표는 **DB 계층이 발화하는 것만** 담는다 — 네임스페이스 bug_report는 신설이고 그중 DB 발화는 3종이다. 앱 계층(daylog/src/lib/data/mutations/bug-reports.ts)이 첨부 선검증·권한 판정에서 내는 5종(attachment_too_large · attachment_type_not_allowed · attachment_forbidden · attachment_limit · forbidden)을 더해 **bug_report 네임스페이스 전체는 8종**이다. 이 절은 개괄이며 **전수의 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)** 다(2026-08-06 실측 — 전체 80종 · 15네임스페이스).

**profiles_is_sys_admin_guard의 코드는 두 번 바뀌었다** — 0800: bug_report.not_sys_admin → 0840: team.not_admin(요구 권한이 admin으로 이관) → **0860: team.not_sys_admin**(축이 sys_admin으로 복원). 같은 개정에서 profiles_admin_guard도 team.not_admin → team.not_sys_admin이 됐다. 그 결과 **bug_report.not_sys_admin의 발화처는 update_bug_report_status 단일 지점**이라는 사실은 0840 이후 그대로다.

---

## 부트스트랩 — 1030은 0840이 무효화했고, 실효 경로는 1040이다

**1030_sys_admin_bootstrap.sql**은 기존 is_admin 계정에 is_sys_admin을 부여하는 멱등 UPDATE였다.

```sql
update public.profiles
   set is_sys_admin = true
 where is_admin
   and is_sys_admin is distinct from true;
```

- **번호가 1030인 이유**: 계정 시드(0930)가 profiles 행을 만든 **뒤**여야 승격 대상이 존재한다. 0800에 두면 아직 계정이 없어 0건을 갱신하고 지나간다.
- **가드에 막히지 않는 이유**: profiles_is_sys_admin_guard가 auth.uid() NULL 신뢰 경로를 우회구로 통과시킨다(0910의 최초 admin 승격과 같은 구조).

**⚠ 그러나 0840이 그 결과를 되돌린다.** 상호배타 CHECK를 걸기 전에 겸임 행을 정리해야 하므로, 0840 §1이 is_admin and is_sys_admin인 행에서 is_sys_admin을 회수한다. 따라서 **순서대로 적용하면 1030의 순효과는 0이다** — 신규 환경에서는 1030이 승격한 계정을 0840이 곧바로 강등시키고(번호상 0840이 먼저이므로 실제로는 1030이 나중이지만, 1030이 부여한 뒤에는 CHECK가 이미 있어 **23514로 실패한다**).

> **신규 환경 적용 시 주의**: 0840 적용 후에는 1030이 CHECK 위반으로 실패한다. 신규 구축 순서에서 **1030은 건너뛰고 1040을 쓴다**(db_migration/README.md의 구축 순서 참조).

**1040_seed_sys_admin_account.sql**이 실효 부트스트랩이다 — 겸임이 아닌 **전용 계정** 하나를 만든다.

| 항목 | 값 |
|------|-----|
| 이메일 | sys_admin@daylog.it.kr |
| 표시명 | 시스템 관리자 |
| is_admin / is_sys_admin | **false / true** (상호배타 준수) |
| 팀 배정 | 없음(조직 축과 독립 — 필요하면 팀장·팀원으로 배정할 수 있다) |
| 온보딩 | 완료 상태로 심어 로그인 즉시 대시보드 진입 |

0930의 계정 시드 패턴을 그대로 따른다 — auth.users(GoTrue 토큰 8컬럼을 ''로 채움 · NULL이면 로그인이 500으로 실패한다) · auth.identities(없으면 이메일·비밀번호 로그인이 성립하지 않는다 · email은 생성 컬럼이라 INSERT 제외) · profiles · notification_settings · mail_settings. 멱등이며(같은 이메일이 있으면 건너뛴다) 2026-08-06 실제 로그인으로 검증했다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ bug_reports : "reports (reporter_id, CASCADE)"
    auth_users |o..o{ bug_reports : "resolved (resolver_id, SET NULL)"
    bug_reports ||--o{ bug_report_attachments : "attaches (CASCADE)"
    auth_users |o..o{ bug_report_attachments : "uploaded (uploader_id, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth"
        boolean is_sys_admin "profiles.is_sys_admin — 처리 권한 축"
    }
    bug_reports {
        uuid id PK
        uuid reporter_id FK "작성자, CASCADE"
        text content "1-4000자"
        bug_report_status status "PENDING IN_PROGRESS RESOLVED"
        text resolution "선택, 2000자 이하"
        uuid resolver_id FK "처리자, SET NULL"
        timestamptz resolved_at
    }
    bug_report_attachments {
        uuid id PK
        uuid report_id FK "CASCADE"
        uuid uploader_id FK "SET NULL"
        text storage_path UK "bug-files 경로"
        bigint file_size "10MB 이하"
        text mime_type
    }
```

**팀에도 프로젝트에도 선이 없다.** 소유권 척추(auth.users)에만 매달리는 독립 축이며, 이것이 버그리포트가 조직 구조와 무관하게 전원에게 열려 있는 이유다.

---

## 특이사항

- **작성 권한이 전원인 유일한 업무 테이블이다.** tasks는 리더·admin·PM/PL만, documents는 VIEWER 제외 참여자만 만들 수 있는데 bug_reports는 인증 사용자 전원이 만든다 — 결함 제보는 조직 구조의 하위에 두지 않는다는 판단이다.
- **읽기 확장이 팀·프로젝트가 아니라 전역 축 하나다.** is_my_member·my_project_ids 같은 관계 헬퍼가 정책에 나타나지 않고 is_sys_admin() 하나만 온다. 그 결과 정책 표현식이 기존 어느 테이블보다 짧다.
- **상태 전이 경로가 정확히 하나다.** RLS에 sys_admin UPDATE 정책이 없고 컬럼 가드가 content 외를 잠그므로, definer RPC 밖에서 status를 바꿀 방법이 세션에 존재하지 않는다 — document_versions의 append-only 구조와 같은 형태의 강제다.
- **realtime에 등재하지 않았다.** supabase_realtime publication은 여전히 tasks · notifications · task_links **3종**이다(2026-08-06 pg_publication_tables 실측). 목록 갱신은 알림 수신과 수동 새로고침으로 충분하다는 판단이다.

---

## 관련 문서

- 프로필 컬럼 명세(is_sys_admin) → [01_profiles_settings.md](./01_profiles_settings.md)
- RLS 정책 전수·storage 정책 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 전수·definer 판정 → [09_functions_triggers.md](./09_functions_triggers.md)
- 제약·enum·인덱스·FK 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 마이그레이션 이력(0800~0830 · 1020 · 1030) → [10_migrations_seed.md](./10_migrations_seed.md)
- 알림 발화 계약·push_notification → [13_notifications.md](./13_notifications.md)
- 권한 축 전체 조감 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
- 폴더 정본·고정 기준 → [README.md](./README.md)
