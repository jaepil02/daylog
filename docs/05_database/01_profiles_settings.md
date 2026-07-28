# 01_profiles_settings — 프로필·알림 설정·메일 수신 설정

> **대상**: DayLog — 사용자 계정에 1:1로 딸리는 개인 설정 도메인
> **작성일**: 2026-07-25
> **개정일**: 2026-07-29 — 알림 설정에서 **스누즈 시간 항목을 뺀다**. 스누즈는 알림센터의 알림별 축(notifications.snooze_until)뿐이고 전역 기본값은 소비처가 없다. notification_settings.snooze_minutes는 하위 호환 존치 컬럼이 되며 저장 경로가 값을 싣지 않는다
> **원천**: .omc/handoffs/design_contract.md(5.1~5.3 · 7절 컬럼 가드) · [../../0724_meet.md](../../0724_meet.md)(미팅 2 — 프로필 사진) · [../../reference/db_migration/0010_profiles_settings.sql](../../reference/db_migration/0010_profiles_settings.sql) · [../../reference/db_migration/0880_profiles_admin.sql](../../reference/db_migration/0880_profiles_admin.sql)

사용자 계정에 1:1로 딸리는 개인 설정 영역이다. profiles는 표시명·이메일 사본·프로필 사진·시간대·개인 기본 근무시간을 담아 타임테이블 렌더 범위와 시각 표시의 기준이 되고, notification_settings는 빠른 기록 질의(QUICK) 주기·제외 조건을, mail_settings는 메일 수신 토글을 담는다. profiles는 개인 설정에 더해 **전역 admin 판정의 정본 컬럼(is_admin)** 을 갖는다 — 하이브리드 RBAC에서 admin만 전역 축이고 LEADER·MEMBER는 team_members.role의 팀별 축에 남는다. 세 테이블 모두 auth.users와 공유 PK(1:1)로 연결되며 auth.users는 Supabase Auth가 관리한다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 1 | profiles | 사용자 프로필 — 표시명·이메일·사진·시간대·개인 기본 근무시간·admin 판정·온보딩/고지 확인 시각 | uuid (공유 PK) |
| 2 | notification_settings | 알림 설정 — 사용 여부·주기·제외 시간대·주말 제외 | uuid (공유 PK) |
| 3 | mail_settings | 메일 수신 설정 — 수신 여부·일일 리포트·미기록 리마인더 | uuid (공유 PK) |

---

## 테이블 명세

### 1. profiles — 사용자 프로필

auth.users와 1:1(profiles.id → auth.users.id). 계정은 admin이 초대 발급하며, 초대 수락 직후 서버가 이 행을 원자 시드한다. 최초 로그인의 초기 확인(ONB)에서 표시명·시간대·근무시간을 확정한다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK, FK → auth.users.id (CASCADE) | 사용자(로그인 계정과 동일 UUID) |
| display_name | text | N | | 표시명. CHECK 1~30자 |
| email | text | N | | auth.users.email 사본(팀 UI 표시용). authenticated 롤은 auth.users를 직접 SELECT할 수 없어 복제한다 |
| avatar_url | text | Y | | Storage avatars 버킷 경로 {user_id}/{filename}(미팅 2). NULL이면 이니셜 아바타를 렌더한다 |
| timezone | text | N | | IANA 시간대. DEFAULT 'Asia/Seoul'. 표시·경계 판정 기준 |
| work_start | time | N | | 개인 기본 근무 시작. DEFAULT '09:00'. **일별 미설정일의 폴백 기본값**(효율 분모) |
| work_end | time | N | | 개인 기본 근무 종료. DEFAULT '18:00'. CHECK work_end > work_start |
| is_admin | boolean | N | | **전역 admin 판정 정본**. DEFAULT false. 변경은 profiles_admin_guard·profiles_last_admin_guard가 통제 |
| onboarded_at | timestamptz | Y | | 최초 로그인 초기 확인 완료 시각. NULL = 미완료 |
| disclosure_ack_at | timestamptz | Y | | 열람 범위 고지 확인 시각. NULL = 미확인 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- timezone은 표시·경계 판정에만 쓰이며, 변경해도 기존 work_logs.logged_at(UTC 절대 시각)은 불변이다. 절대 시각은 그대로 두고 벽시계 표시만 새 시간대로 바뀐다.
- 초기 확인 완료 판정은 onboarded_at 단일 기준이다. **행 자체가 없는 상태는 존재하지 않는다** — 계정 발급이 초대 경로 하나이고 서버가 profiles·notification_settings·mail_settings를 함께 원자 시드하기 때문이다. 다만 조회는 방어적으로 0행을 미완료로 처리하고, 미완료면 보호 라우트 진입 시 초기 확인 화면으로 유도한다(auth.onboarding_required 403).
- **disclosure_ack_at은 D-04 계약의 짝이다**: 팀장·admin이 집계 함수로 본인 기록의 요약을 열람한다는 사실을 최초 로그인에서 고지하고 확인 시각을 남긴다. 열람 감사(team_access_logs)와 함께 사후 통제를 구성하며, 사용자는 설정 화면에서 자기 피열람 이력을 조회한다([12_teams.md](./12_teams.md)).
- work_start·work_end는 타임테이블 기본 표시 범위와 효율 분모의 **폴백 기준선**이다. 그날의 daily_work_schedules 행이 있으면 그 값이 우선하고, 없을 때만 이 두 컬럼이 쓰인다([14_work_schedules_policy.md](./14_work_schedules_policy.md)). 근무시간 밖 슬롯도 기록 자체는 허용하며, 화면은 근무 범위 밖 00:00~23:30 구간을 접힌 확장 구간으로 표시한다 — 기록률·효율 분모만 근무 슬롯 한정을 유지한다.
- **avatar_url은 경로만 담는다**: 서명 URL·공개 URL을 저장하지 않는다. 서명 URL은 만료되고 공개 URL은 버킷 정책 변경에 함께 흔들리므로, 경로를 저장하고 조회 시점에 URL을 만든다. 업로드·삭제 권한은 Storage 정책이 경로 첫 세그먼트와 auth.uid()를 대조해 강제한다.
- **팀 select 확장**: profiles의 SELECT는 **본인 OR 같은 팀 공유(shares_team(id)) OR admin**이다. 팀 관리 표·할당 UI·카드 아바타가 팀원 표시명·이메일·사진을 필요로 하기 때문이다. admin 축이 없으면 **미배정 사용자 배정이 성립하지 않는다** — 신규 발급 계정은 팀 미배정으로 시작하므로 shares_team이 어떤 admin에 대해서도 거짓이고, 팀 축만으로는 배정 대상이 배정 UI에 나타나지 않는다. UPDATE도 본인 OR admin으로 두어 읽기 축과 쓰기 축을 맞춘다([08_rls_policies.md](./08_rls_policies.md)).

#### is_admin — 하이브리드 admin의 판정 축

- **판정 원천은 이 컬럼 하나다**: private.is_admin()은 profiles.is_admin = true인지만 본다. user_role enum에 ADMIN 값을 두지 않으므로 team_members.role은 LEADER·MEMBER만 담고, 판정 축이 둘로 보이는 상태가 애초에 생기지 않는다. 조직 관리자는 "어느 팀의 관리자"가 아니라 조직 전체의 관리자이므로 전역 컬럼이 맞다.
- **admin은 팀에 소속되지 않아도 된다**: 소속을 요구하면 그 팀 리더 화면에 admin의 태스크·기록이 섞이고 팀 통계 분모에도 들어간다. led_team_ids()는 소속 기반이라 팀 없는 admin에게 빈 집합을 돌려주므로, **admin 권한은 is_admin() 축으로만 흐른다**. 다만 private.is_my_member는 호출자가 admin이면 대상과 무관하게 true를 반환하도록 설계해, 리더 읽기 확장 4종이 admin에게는 전사 범위로 자동 확대된다 — admin의 전사 열람이 헬퍼 한 곳에 구현되어 정책마다 is_admin() 분기를 덧대지 않는다([09_functions_triggers.md](./09_functions_triggers.md)).
- **컬럼 가드가 없으면 전 사용자가 스스로 admin이 된다**: profiles의 UPDATE 정책은 본인에게 열려 있다(표시명·사진·시간대·근무시간을 본인이 고친다). RLS는 행 접근만 판정하고 컬럼을 가리지 못하므로, **profiles_admin_guard BEFORE UPDATE OF is_admin**이 is_admin 값이 바뀌는데 세션이 admin이 아니면 거부한다(team.not_admin 403). 이 도메인에서 가장 우선순위 높은 방어다.
- **마지막 admin 해제는 별도 가드가 거부한다**: profiles_last_admin_guard가 is_admin = true인 행이 시스템에 하나만 남은 상태에서의 해제를 거부한다(team.last_admin_protected 409). admin이 0명이 되면 계정 발급·팀 관리·카테고리·정책 설정이 전부 잠기고, 애플리케이션에는 자기 승격 경로가 없어 스스로 복구되지 않는다. 가드를 둘로 나눈 이유는 **책임이 다르기 때문**이다 — 하나는 승격 차단(권한 획득), 다른 하나는 강등 차단(권한 소멸)이며, 한 함수로 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있다.
- **두 가드는 security definer다**: 마지막 admin 판정은 profiles 전체의 전역 카운트다. invoker면 profiles SELECT 범위(본인 OR shares_team OR is_admin)에 가려 팀을 공유하지 않는 다른 admin이 보이지 않고, **아직 admin이 남았는데도 마지막으로 오판**한다. admin의 팀 소속 의무가 없으므로 이 오판 확률은 낮지 않다. definer 권한은 카운트 조회 하나에만 쓰고 쓰기·행 반환이 없다.
- **admin 지정 경로**: 최초 admin은 조직 시드가 만들고, 이후 지정·해제는 **기존 admin의 profiles UPDATE**로만 이뤄진다. 이 경로가 두 가드가 허용하는 유일한 경로다([10_migrations_seed.md](./10_migrations_seed.md)).

---

### 2. notification_settings — 알림 설정

auth.users와 1:1. 빠른 기록 모달·브라우저 알림의 발동 주기와 제외 조건을 담는다. **효율 분모의 제외 축 두 개(exclusions · exclude_weekends)를 함께 소유한다.**

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | PK, FK → auth.users.id (CASCADE) | 소유자 |
| enabled | boolean | N | | 알림 사용 여부. DEFAULT true |
| interval_minutes | smallint | N | | 질의 주기(분). DEFAULT 30. CHECK IN (30, 60) |
| exclusions | jsonb | N | | 제외 시간대 배열(벽시계 기준). DEFAULT '[{"start":"12:30","end":"13:30"}]' — 점심 1구간. CHECK jsonb_typeof(exclusions) = 'array' |
| snooze_minutes | smallint | N | | **미사용 존치 컬럼**. DEFAULT 5. CHECK 1~30. 앱이 읽지도 쓰지도 않는다 — 스누즈는 알림센터의 알림별 축(notifications.snooze_until)뿐이다(2026-07-29) |
| exclude_weekends | boolean | N | | 주말 제외 여부. DEFAULT true |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- exclusions·exclude_weekends는 누락 구간 재질의 큐와 질의 대상 판정의 제외 조건이며, 동시에 **효율 분모에서 슬롯을 빼는 유일 경로**다. 제외 구간·주말은 슬롯을 만들지 않으므로 기록률 분모에서도 빠진다.
- **휴게 시간(app_settings.break_minutes)과 겹쳐 빼지 않는다**: 휴게 값은 퇴근 시각 자동 계산 전용이며 분모 성분이 아니다. 두 축을 겹쳐 빼면 점심이 exclusions에서 한 번, 휴게에서 또 한 번 이중 차감되어 분모가 실제보다 작아지고 기록률·효율이 부풀려진다([14_work_schedules_policy.md](./14_work_schedules_policy.md)).
- interval_minutes는 30·60만 허용한다. 슬롯 경계(logged_at의 분 ∈ {0,30})와 정합을 위해 임의 주기를 두지 않는다.
- **snooze_minutes는 이 테이블에서 소비되지 않는다**(2026-07-29). 스누즈는 알림센터의 알림별 축(notifications.snooze_until)뿐이며 전역 기본값을 두지 않는다. 컬럼은 하위 호환으로 남되 설정 화면·API가 읽지도 쓰지도 않는다. 이 테이블이 관여하는 영속 처리 상태는 건너뛰기(work_logs.skipped)뿐이다.
- exclusions의 원소 상세 검증({start, end} HH:MM 형식)은 변이 함수의 클라이언트 검증 몫이다. DB는 배열 여부만 방어한다 — 형식이 오염되면 슬롯 산출 전체가 깨지므로 최소 방어를 DB 계층에 둔다.
- **팀 select 확장(리더 읽기 확장 4종 중 하나)**: 조회는 **본인 OR is_my_member(user_id)** 이고 쓰기는 본인 전용이다. 개인 설정인데도 열람 축을 넓히는 이유는 **효율 분모가 daily_work_schedules·profiles(근무 window)와 이 테이블(제외 시간대·주말 제외)에 나뉘어 있기 때문**이다 — 다른 축만 열려 있고 이 테이블이 본인 전용이면, 리더가 팀원을 조회할 때 분모 산출이 0행을 받아 컬럼 DEFAULT로 조용히 폴백하고 **같은 하루의 기록률이 리더 집계와 본인 화면에서 서로 달라진다**(주말 근무 팀원의 토요일: 본인 16슬롯 / 리더 0슬롯). 쓰기를 닫는 이유도 같다 — 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다.

---

### 3. mail_settings — 메일 수신 설정

auth.users와 1:1. 설정 화면 '메일 리포트' 섹션의 토글 상태를 담는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | PK, FK → auth.users.id (CASCADE) | 소유자 |
| receive_enabled | boolean | N | | 수신 여부(마스터 토글). DEFAULT true |
| daily_report_enabled | boolean | N | | 일일 리포트 정기 발송 여부. DEFAULT false |
| reminder_enabled | boolean | N | | 미기록 리마인더 수신 여부. DEFAULT false |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- receive_enabled가 false면 발송 요청 자체를 거부한다(mail.disabled 409). 일일 리포트·리마인더·온디맨드 발송 모두 이 플래그를 선행 검사한다 — **마스터 토글 하나로 전 경로가 멈추는 것이 계약**이다.
- 정기 크론 2종의 대상 조회 조건은 각각 **receive_enabled AND daily_report_enabled**, **receive_enabled AND reminder_enabled**다. 하위 토글만 켜져 있고 마스터가 꺼져 있으면 발송하지 않는다.
- DEFAULT는 마스터만 true이고 하위 둘은 false다 — 계정 발급 직후에는 정기 발송이 일어나지 않고, 사용자가 설정 화면에서 명시적으로 켜야 시작된다. 초대 시드는 이 DEFAULT를 그대로 쓴다.
- 토글은 브라우저 클라이언트 write가 갱신한다(RLS 소유자 UPDATE 통과).

---

## ERD

```mermaid
erDiagram
    auth_users ||--|| profiles : owns
    auth_users ||--|| notification_settings : owns
    auth_users ||--|| mail_settings : owns
    auth_users {
        uuid id PK "Supabase Auth"
    }
    profiles {
        uuid id PK,FK "auth.users.id 동일, CASCADE"
        text display_name "1-30자"
        text email "auth.users.email 사본"
        text avatar_url "Storage avatars 경로"
        text timezone "IANA, DEFAULT Asia/Seoul"
        time work_start "DEFAULT 09:00, 일별 미설정 폴백"
        time work_end "work_end > work_start"
        boolean is_admin "DEFAULT false, 전역 admin 판정"
        timestamptz onboarded_at "NULL=미완료"
        timestamptz disclosure_ack_at "열람 범위 고지 확인"
    }
    notification_settings {
        uuid user_id PK,FK "CASCADE"
        boolean enabled "DEFAULT true"
        smallint interval_minutes "IN (30,60)"
        jsonb exclusions "DEFAULT 점심 12:30-13:30"
        smallint snooze_minutes "1-30"
        boolean exclude_weekends "DEFAULT true"
    }
    mail_settings {
        uuid user_id PK,FK "CASCADE"
        boolean receive_enabled "DEFAULT true"
        boolean daily_report_enabled "DEFAULT false"
        boolean reminder_enabled "DEFAULT false"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → profiles | 1 : 1 | **CASCADE** | 계정당 프로필 1개(공유 PK). 계정 삭제 시 동반 삭제 |
| auth.users → notification_settings | 1 : 1 | **CASCADE** | 계정당 알림 설정 1개. 계정 삭제 시 동반 삭제 |
| auth.users → mail_settings | 1 : 1 | **CASCADE** | 계정당 수신 설정 1개. 계정 삭제 시 동반 삭제 |

---

## 특이사항

- **공유 PK 1:1**: profiles.id · notification_settings.user_id · mail_settings.user_id는 PK이면서 auth.users.id를 가리키는 FK다. 별도 대리 키를 두지 않는다.
- **원자 시드**: 세 행은 계정 발급 경로(초대 수락 처리)와 최초 로그인 확인 RPC complete_onboarding이 함께 만든다. 부분 생성 상태를 남기지 않으며, onboarded_at은 마지막에 채운다([09_functions_triggers.md](./09_functions_triggers.md)).
- **시간대 불변식**: timezone 변경은 표시 계층에만 영향한다. 저장된 절대 시각(UTC timestamptz)은 어떤 설정 변경에도 재기록하지 않는다.
- **벽시계 값**: work_start·work_end·exclusions는 사용자 시간대 벽시계(time·문자열)로 저장한다. UTC 변환은 슬롯 범위를 계산하는 조회 시점에 timezone을 적용한다.
- **권한 컬럼이 개인 설정 테이블에 산다**: is_admin은 나머지 컬럼과 성격이 다르다 — 나머지는 본인이 자유롭게 고치는 개인 설정이고, is_admin만 타인이(그것도 admin만) 고치는 권한 값이다. 별도 테이블로 빼지 않는 이유는 판정 축을 하나로 줄이는 것이 이 설계의 목적이기 때문이며, 성격 차이는 **컬럼 가드 둘로 봉인**한다.
- **분모 입력이 세 테이블에 나뉘어 있다**: 근무 window는 daily_work_schedules(우선)·profiles(폴백)에, 제외 시간대·주말 제외는 notification_settings에 있다. 세 테이블의 열람 축이 갈라지면 분모가 표면마다 달라지므로 **셋 모두에 리더 읽기 확장을 적용하고 쓰기는 셋 모두 본인 전용**으로 둔다. exclusions는 원래 "알림을 보내지 않을 시간대"였으나 분모 제외 의미를 겸한다 — 두 의미가 실사용상 같은 구간(점심)을 가리켜 전용 테이블 분리 실익이 없으므로 재사용을 유지하고 과부하만 명시한다.
- **시간대 축은 하나다**: 일자 경계·표시·분모 판정 모두 profiles.timezone 단일 기준이다. 회사 정책용 별도 시간대 축을 두지 않는다.

## 관련 문서

- 업무 기록 슬롯 경계 → [03_work_logs.md](./03_work_logs.md)
- 일별 근무시간·회사 정책(분모 window 소스·휴게) → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 팀·역할·열람 감사 → [12_teams.md](./12_teams.md)
- 휴가·공휴일(분모 제외 축) → [11_calendar.md](./11_calendar.md)
- 제약·CHECK·컬럼 가드 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 → [08_rls_policies.md](./08_rls_policies.md)
- 효율 분모 정의·가드 정의 → [09_functions_triggers.md](./09_functions_triggers.md)
- 계정 시드 → [10_migrations_seed.md](./10_migrations_seed.md)
