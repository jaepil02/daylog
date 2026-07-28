# 01_profiles_settings — 프로필·알림 설정·메일 수신 설정

> **대상**: DayLog — 사용자 1:1 확장 테이블 3종(profiles · notification_settings · mail_settings)
> **작성일**: 2026-07-29
> **원천**: db_migration/0010_profiles_settings.sql · db_migration/0110_indexes.sql · db_migration/0210_rls_policies.sql · db_migration/0300_trigger_functions.sql · db_migration/0310_triggers.sql · 라이브 Supabase 실측(2026-07-29)

Supabase Auth가 관리하는 auth.users를 세 갈래로 확장한다. 셋 다 **auth.users의 PK를 그대로 공유하는 1:1 확장**이며 별도 대리키를 두지 않는다 — 사용자당 최대 1행이라는 규칙을 애플리케이션이 아니라 PK가 강제한다.

**auth 스키마에 커스텀 트리거가 0개다.** handle_new_user 류의 auth.users AFTER INSERT 트리거가 없으므로 이 세 행을 만드는 경로는 **complete_onboarding RPC(정상 경로)** 또는 시드·service role의 직접 삽입뿐이다. 계정을 발급해도 온보딩을 마치기 전에는 세 행이 존재하지 않으며, 그것이 미온보딩 판정의 근거다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 1 | profiles | 표시명·이메일 사본·사진 경로·시간대·개인 기본 근무시간·전역 admin 판정·온보딩/고지 확인 시각 | uuid (auth.users 공유) |
| 2 | notification_settings | 슬롯 리마인더 사용 여부·질의 주기·제외 시간대·주말 제외 | uuid (auth.users 공유) |
| 3 | mail_settings | 메일 수신 마스터·일일 리포트·미기록 리마인더 | uuid (auth.users 공유) |

---

## 테이블 명세

### 1. profiles — 사용자 프로필

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK · FK → auth.users.id (**CASCADE**) | 사용자 식별자. 대리키를 두지 않고 auth.users의 PK를 공유한다 |
| display_name | text | N | | 표시명. CHECK 1~30자 |
| email | text | N | | auth.users.email 사본. authenticated 롤은 auth.users를 직접 SELECT할 수 없어 팀 화면·직원 관리가 이 사본을 읽는다 |
| avatar_url | text | Y | | Storage avatars 버킷 경로 {user_id}/{filename}. URL이 아니라 경로다 |
| timezone | text | N | | IANA 시간대. DEFAULT 'Asia/Seoul'. 표시·일자 경계 판정의 기준이며 저장된 UTC 값은 변경해도 재기록하지 않는다 |
| work_start | time | N | | 개인 기본 근무 시작. DEFAULT '09:00:00' |
| work_end | time | N | | 개인 기본 근무 종료. DEFAULT '18:00:00'. CHECK work_end > work_start |
| is_admin | boolean | N | | **전역 admin 판정의 정본**. DEFAULT false. private.is_admin()이 이 컬럼만 본다 |
| onboarded_at | timestamptz | Y | | 온보딩 완료 시각. NULL이면 미완료로 판정한다 |
| disclosure_ack_at | timestamptz | Y | | 열람 범위 고지 확인 시각 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + profiles_set_updated_at 트리거 |

- 제약 4종: PK(id) · FK id → auth.users **CASCADE** · CHECK profiles_display_name_len_chk(1~30자) · CHECK profiles_work_range_chk(work_end > work_start).
- 인덱스는 profiles_pkey 하나뿐이다. 조회 축이 PK 또는 팀 소속 조인이라 별도 인덱스가 없다.
- 트리거 3종: **profiles_admin_guard**(BEFORE UPDATE OF is_admin — admin 세션이 아니면 is_admin 변경 거부, 자기 승격 차단 · team.not_admin) · **profiles_last_admin_guard**(BEFORE UPDATE OF is_admin — 전역 admin이 1명뿐일 때 true → false 강등 거부 · team.last_admin_protected) · profiles_set_updated_at. 앞 둘은 security definer다.
- 두 가드 모두 auth.uid()가 NULL이면(시드·service role) 우회한다. 부트스트랩 경로를 열어 두기 위한 의도된 구멍이며 세션 경로에서는 항상 걸린다.
- **is_admin이 전역 축인 것이 하이브리드 RBAC의 절반이다** — 나머지 절반인 LEADER·MEMBER는 team_members.role이 팀별로 갖는다. user_role enum에 ADMIN 값이 없다([12_teams.md](./12_teams.md)).
- avatar_url 컬럼은 있으나 **avatars 버킷은 현재 쓰이지 않는다** — 프로필 사진 업로드가 구현되어 있지 않다(잔여 목록의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)).

### 2. notification_settings — 알림 설정

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | PK · FK → auth.users.id (**CASCADE**) | 소유자 |
| enabled | boolean | N | | 슬롯 리마인더 사용 여부. DEFAULT true |
| interval_minutes | smallint | N | | 질의 주기. DEFAULT 30. CHECK = ANY(ARRAY[30, 60]) |
| exclusions | jsonb | N | | 제외 시간대 배열. DEFAULT 점심 1구간(12:30~13:30). CHECK jsonb_typeof(exclusions) = 'array' |
| snooze_minutes | smallint | N | | DEFAULT 5. CHECK 1~30. **앱이 읽지도 쓰지도 않는 존치 컬럼**이다 |
| exclude_weekends | boolean | N | | 주말 제외. DEFAULT true |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + notification_settings_set_updated_at 트리거 |

- 인덱스는 PK 하나, 트리거는 set_updated_at 하나다.
- **이 테이블은 알림 설정인 동시에 효율 분모의 입력이다.** exclusions는 근무 window에서 슬롯을 빼는 유일한 경로이고 exclude_weekends는 주말 제외 축이다 — 둘 다 private.calc_efficiency_core가 직접 읽는다([09_functions_triggers.md](./09_functions_triggers.md)). 설정 행이 없으면 코어가 exclude_weekends = true, exclusions = 점심 12:30~13:30으로 폴백한다.
- **exclusions는 반차 경계의 기준점도 겸한다** — 코어가 근무 window 중앙점을 포함하는 exclusion 구간을 점심으로 보고 HALF_AM·HALF_PM의 경계로 쓴다. 해당 구간이 없으면 중앙점을 30분 내림한 값을 쓴다.
- **snooze_minutes는 소비처가 없다.** 알림 스누즈의 단일 축은 notifications.snooze_until(알림별 서버 영속)이며 전역 기본 스누즈 시간은 앱에서 폐기됐다. DB 컬럼과 CHECK는 하위 호환으로 존치할 뿐 읽는 코드가 0곳이다([13_notifications.md](./13_notifications.md)).
- RLS SELECT는 소유 축에 더해 **is_my_member(user_id)** 로 넓어진다 — 팀장·admin이 팀원의 제외 설정을 알아야 효율 분모를 읽을 수 있기 때문이다. 쓰기는 본인만이다.

### 3. mail_settings — 메일 수신 설정

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | PK · FK → auth.users.id (**CASCADE**) | 소유자 |
| receive_enabled | boolean | N | | 수신 마스터 토글. DEFAULT true. 전 발송 경로가 선행 검사한다 |
| daily_report_enabled | boolean | N | | 일일 리포트 수신. DEFAULT **false** |
| reminder_enabled | boolean | N | | 미기록 리마인더 수신. DEFAULT **false** |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + mail_settings_set_updated_at 트리거 |

- 인덱스는 PK 하나, 트리거는 set_updated_at 하나다.
- **마스터와 하위 토글이 AND로 결합한다** — 크론 발송 조건은 receive_enabled AND daily_report_enabled(또는 reminder_enabled)이고, 온디맨드 발송은 claim_mail_send가 receive_enabled를 먼저 보고 꺼져 있으면 mail.disabled(409)로 끊는다. 마스터를 끄면 하위 토글 값과 무관하게 전 경로가 막힌다.
- 하위 토글의 기본값이 false인 것은 **정기 발송을 옵트인으로 두기 위해서**다. 계정을 만들자마자 메일이 나가지 않으며 사용자가 설정에서 켜야 시작된다.
- 수신자는 **사용자 본인 고정**이다 — 대상 주소를 고르는 컬럼이 없으므로 이 테이블만으로 타인에게 메일을 보낼 수 없다([06_mail.md](./06_mail.md)).

---

## ERD

```mermaid
erDiagram
    auth_users ||--|| profiles : owns
    auth_users ||--|| notification_settings : owns
    auth_users ||--|| mail_settings : owns
    auth_users {
        uuid id PK "Supabase Auth"
        text email "원본"
        timestamptz banned_until "비활성화(ban)"
    }
    profiles {
        uuid id PK "= auth.users.id"
        text display_name "1-30자"
        text email "사본"
        text avatar_url "avatars 경로"
        text timezone "IANA, DEFAULT Asia/Seoul"
        time work_start "DEFAULT 09:00"
        time work_end "DEFAULT 18:00, > work_start"
        boolean is_admin "전역 admin 정본"
        timestamptz onboarded_at "NULL = 미완료"
        timestamptz disclosure_ack_at "고지 확인"
    }
    notification_settings {
        uuid user_id PK "= auth.users.id"
        boolean enabled "DEFAULT true"
        smallint interval_minutes "30 또는 60"
        jsonb exclusions "제외 시간대 배열"
        smallint snooze_minutes "존치, 소비처 없음"
        boolean exclude_weekends "효율 분모 제외 축"
    }
    mail_settings {
        uuid user_id PK "= auth.users.id"
        boolean receive_enabled "마스터, DEFAULT true"
        boolean daily_report_enabled "DEFAULT false"
        boolean reminder_enabled "DEFAULT false"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → profiles | 1 : 1 | **CASCADE** | 계정과 프로필의 생명주기가 같다 |
| auth.users → notification_settings | 1 : 1 | **CASCADE** | 〃 |
| auth.users → mail_settings | 1 : 1 | **CASCADE** | 〃 |

세 테이블 다 PK가 곧 FK라 사용자당 1행 이상이 물리적으로 불가능하다. 계정 삭제는 세 행을 함께 지우지만 **운영 규약은 삭제가 아니라 비활성화(ban)** 이므로 실제 CASCADE가 도는 일은 드물다([../10_security/01_authn_authz.md](../10_security/01_authn_authz.md)).

---

## 특이사항

- **1:1 3분할의 이유**: 프로필은 전 화면이 읽고(표시명·시간대), 알림 설정은 효율 코어가 읽으며, 메일 설정은 크론·메일 라우트만 읽는다. 갱신 주체와 읽는 빈도가 달라 한 테이블에 합치면 갱신 충돌 폭이 넓어진다.
- **email 사본을 두는 이유**: authenticated 롤에 auth 스키마 SELECT 권한이 없다. 팀 화면·직원 관리가 이메일을 보여야 하므로 사본이 필요하고, 원본 변경 시 동기화 책임은 계정 발급 경로가 진다.
- **profiles의 두 가드가 definer인 이유**: 마지막 admin 판정은 전역 COUNT다. invoker면 profiles_select 범위(본인 · 같은 팀 · admin)에 가려 다른 팀의 admin이 보이지 않아 판정이 틀린다.
- **profiles의 읽기 범위가 셋이다**: 본인 · shares_team(같은 팀) · is_admin. 팀 화면이 팀원 표시명을 렌더하려면 같은 팀 축이, 직원 관리는 admin 축이 필요하다. 쓰기는 본인 또는 admin이며 is_admin 컬럼만 가드가 한 겹 더 막는다.
- **snooze_minutes와 app_settings.max_entries_per_slot이 같은 부류다** — DDL에 남아 있으나 현행 코드·함수가 읽지 않는 존치 컬럼이다. 지우는 마이그레이션을 두지 않은 이유는 값이 무해하고 되돌릴 비용이 크기 때문이다.
- **온보딩이 세 행을 한 번에 만든다**: complete_onboarding(security definer)이 세 테이블을 upsert하고 onboarded_at·disclosure_ack_at을 같은 트랜잭션에서 기록하며, 완료 후 관할 리더·admin에게 MEMBER_ONBOARDED 알림을 남긴다. p_disclosure_ack이 true가 아니면 onb.disclosure_required로 거부한다([09_functions_triggers.md](./09_functions_triggers.md)).

## 관련 문서

- 효율 분모 window·제외 축 소비처 → [09_functions_triggers.md](./09_functions_triggers.md)
- 자율출근 일별 근무시간(오버라이드 축) → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 알림 스누즈 단일 축 → [13_notifications.md](./13_notifications.md)
- 팀 소속·역할(하이브리드 RBAC의 나머지 절반) → [12_teams.md](./12_teams.md)
- 메일 발송 이력·상한 → [06_mail.md](./06_mail.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- CHECK·FK 정책 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
