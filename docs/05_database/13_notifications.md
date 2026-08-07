# 13_notifications — 인앱 알림

> **대상**: DayLog — 인앱 알림 수신함(notifications)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — realtime 등재 2 → 3종(task_links) · kind 17종의 발화 경로 분해(push_notification 16 + service role 직접 1) 명시 · ESTIMATE_CHANGED가 죽은 라벨이 된 사실 반영 · 라이브 kind 분포 등재
> **원천**: db_migration/0600_notifications.sql · db_migration/0601_notifications_grant_hardening.sql · db_migration/0602_complete_onboarding_public_revoke.sql · db_migration/0610_remove_timesheets.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0640_drop_unused_objects.sql · db_migration/0680_task_links.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼·인덱스·트리거 · push_notification prosrc 정독 · kind 정규식 추출 · pg_publication_tables · notifications 행 분포)

사용자별 인앱 알림 수신함이다. **기록 채널은 인앱 하나**이며 메일 병행이 없다. 발화는 전부 DB 트리거·RPC·service role에서 일어나고 사용자는 읽음·스누즈 2컬럼만 갱신한다.

**전달 수단은 2026-08-07에 둘이 됐다** — 탭이 보이면 화면 토스트, 가려졌거나 닫혀 있으면 **Web Push로 OS 알림**이다(F-NTF-14 · 0890·0891). 종전의 "브라우저 푸시를 쓰지 않는다"는 서술은 폐기됐다. 전달 수단이 무엇이든 **알림 행은 항상 여기 쌓인다** — 권한이 없어도 기록은 남는다.

**INSERT 정책이 없는 것이 이 테이블의 설계 축이다.** 기록 경로는 **private.push_notification(security definer)** 과 service role 둘뿐이고, 사용자 세션은 알림을 만들 수 없다. 갱신도 컬럼 가드가 read_at·snooze_until 2컬럼으로 좁힌다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 20 | notifications | 인앱 알림 — 수신자·종류·행위자·태스크·제목·본문·딥링크·코얼레싱 키·읽음·스누즈 | uuid |

---

## 테이블 명세

### 20. notifications — 인앱 알림 수신함

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 수신자. 소유 축 |
| kind | text | N | | 알림 종류 17종(그중 16종이 push_notification 경유). **enum이 아니다** · CHECK kind = upper(kind) |
| actor_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 행위자. service role 발화는 NULL |
| task_id | uuid | Y | FK → tasks.id (**CASCADE**) | 태스크 축 알림만 값을 갖는다. 태스크가 지워지면 알림도 사라진다 |
| title | text | N | | 제목. 저장 시 left(120)으로 자른다 |
| body | text | Y | | 본문. 저장 시 left(300)으로 자른다. **memo·AI 요약 원문을 담지 않는다** |
| link_path | text | N | | 딥링크 경로 |
| dedupe_key | text | Y | | 코얼레싱 키. NULL이면 항상 새 행이 생긴다 |
| item_count | smallint | N | | 코얼레싱 누적 건수. DEFAULT 1. 증가 시 32767에서 멈춘다 |
| read_at | timestamptz | Y | | 읽은 시각. NULL = 미읽음. **사용자가 쓸 수 있는 2컬럼 중 하나** |
| snooze_until | timestamptz | Y | | 스누즈 만료 시각. **사용자가 쓸 수 있는 2컬럼 중 하나** |
| created_at | timestamptz | N | | DEFAULT now(). 코얼레싱 시 최신 발화 시각으로 갱신된다 |
| updated_at | timestamptz | N | | DEFAULT now() + notifications_set_updated_at 트리거 |

- CHECK 1종: notifications_kind_chk(kind = upper(kind)). **kind 값 집합 자체를 DB가 열거하지 않는다** — ai_usage_logs.kind와 같은 규약으로, 값이 늘어나는 축을 타입으로 굳히지 않는다.
- 인덱스 3종:
  1. notifications_pkey
  2. **notifications_user_unread_idx** — (user_id, created_at DESC) WHERE read_at IS NULL. 목록·배지 조회 축이며 미읽음만 담아 작게 유지한다.
  3. **notifications_dedupe_uidx** — UNIQUE(user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL. 코얼레싱 ON CONFLICT의 추론 대상이다.
- 트리거 2종: **notifications_column_guard**(BEFORE UPDATE) · notifications_set_updated_at(BEFORE UPDATE). 트리거명 알파벳 순으로 가드가 먼저 판정된다.
- **읽은 알림은 코얼레싱 대상 밖이다**: 부분 UNIQUE의 조건에 read_at IS NULL이 들어 있어, 이미 읽은 알림에 새 이벤트가 붙지 않고 새 행이 생긴다. 읽음이 그 묶음의 종결점 역할을 한다.

#### 컬럼 가드 — 사용자가 쓸 수 있는 것은 2컬럼뿐

notifications_column_guard는 **invoker**이며 BEFORE UPDATE에서 read_at · snooze_until · updated_at 외의 컬럼이 바뀌면 notification.field_locked로 거부한다.

- 예외는 트랜잭션 로컬 GUC **app.notify_writer = '1'** 이 세워져 있을 때다. private.push_notification이 코얼레싱 UPDATE 직전에 이 값을 세우고 upsert 직후 '0'으로 되돌린다.
- **이 GUC가 권한 우회가 아닌 이유**: authenticated 세션이 스스로 set_config를 불러 GUC를 세워도, RLS(user_id = auth.uid())가 자기 알림으로 범위를 묶고 INSERT 정책이 없어 신규 위조가 불가능하다. 최대 피해는 **자기 알림 한 건의 제목을 자기가 고치는 것**이며 타인 알림 조작·알림 생성은 여전히 막힌다.
- 가드가 definer가 아닌 것도 같은 이유다 — OLD·NEW 튜플 비교만 하므로 RLS 우회가 필요 없다.

#### private.push_notification — 단일 진입점

시그니처는 (p_user_id, p_kind, p_title, p_body, p_link_path, p_actor_id, p_task_id, p_dedupe_key)이고 반환은 void다. security definer · SET search_path = '' 이며 **authenticated·anon·PUBLIC 모두 EXECUTE가 회수돼 있다**.

처리 순서는 다음 다섯 단계다.

1. **억제 3종** — ① p_user_id가 NULL이면 무발송 ② p_actor_id = p_user_id(자기 행위)면 무발송 ③ 수신자의 auth.users.banned_until이 유효하거나 deleted_at이 채워져 있으면(비활성 계정) 무발송.
2. app.notify_writer를 '1'로 세운다(트랜잭션 로컬).
3. title을 left(120), body를 left(300)으로 잘라 INSERT한다.
4. ON CONFLICT (user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL → DO UPDATE로 item_count를 1 늘리고(32767 상한) title·body·actor_id를 최신 값으로 바꾸며 created_at·updated_at을 now()로, **snooze_until을 NULL로** 되돌린다.
5. GUC를 '0'으로 복원한다.

- **4단계의 snooze_until 초기화가 재부상의 서버측 근거다** — 스누즈 중인 알림에 같은 dedupe_key 이벤트가 다시 오면 스누즈가 풀리고 즉시 미읽음으로 돌아온다.
- 부속 헬퍼 2종도 private이다: **notify_person_label(대상, 열람자)** 은 열람자가 admin이거나 대상과 팀을 공유하면 실명(display_name), 아니면 역할 라벨(관리자·팀장·팀원)로 익명화한다. **notify_status_label(상태)** 은 task_status를 한국어(대기·예정·진행·완료)로 바꾼다 — private 9종 중 **유일한 invoker**다.
- **표시명은 발화 시점에 스냅샷으로 박힌다**: 라벨 해석 결과가 title·body 문자열에 저장되므로 이후 팀 구성이 바뀌어도 과거 알림 문면은 변하지 않는다.

---

## kind 17종

그룹 4개로 나뉜다 — task 5 · issue_comment 4 · team_account 6 · leave 2 = **17**.

| 그룹 | kind | 발화원 | 수신자 | dedupe_key | 스누즈 |
|------|------|--------|--------|-----------|:------:|
| task | TASK_ASSIGNED | 트리거 notify_task_activity(CREATED · PROMOTED_FROM_ISSUE · ASSIGNED) | 담당자(ASSIGNED는 신규 담당자) | 없음 | **O** |
| task | TASK_UNASSIGNED | 〃 ASSIGNED | 기존 담당자 | 없음 | — |
| task | TASK_DUE_CHANGED | 〃 DUE_DATE_CHANGED | 담당자 | 없음 | **O** |
| task | TASK_STATUS_CHANGED | 〃 STATUS_CHANGED | 담당자 | 없음 | — |
| task | HANDOVER_RECEIVED | RPC handover_user 본문 | 인수자 | 없음 | **O** |
| issue_comment | ISSUE_REPORTED | 트리거 notify_task_issue AFTER INSERT | 담당자 + 관할 팀 LEADER 전원(담당자 제외) | 없음 | **O** |
| issue_comment | ISSUE_RESOLVED | 〃 AFTER UPDATE OF status(OPEN → RESOLVED) | 보고자 | 없음 | — |
| issue_comment | COMMENT_ADDED | 트리거 notify_task_comment | 담당자 + 같은 태스크 선행 댓글 작성자 | **COMMENT_ADDED:{task_id}** | — |
| issue_comment | ATTACHMENT_ADDED | 트리거 notify_task_attachment | 담당자 | **ATTACHMENT_ADDED:{task_id}** | — |
| team_account | TEAM_ASSIGNED | 트리거 notify_team_member AFTER INSERT | 배정된 본인 | 없음 | — |
| team_account | TEAM_MEMBER_JOINED | 〃 AFTER INSERT(리더 루프) | 해당 팀 LEADER 전원 | 없음 | — |
| team_account | TEAM_REMOVED | 〃 AFTER DELETE | 제명된 본인 | 없음 | — |
| team_account | ROLE_CHANGED | 〃 AFTER UPDATE OF role(값이 실제로 바뀐 경우만) | 대상 본인 | 없음 | — |
| team_account | MEMBER_ONBOARDED | RPC complete_onboarding 본문(리더 축 + admin 축) | 관할 LEADER 전원 + admin 전원(중복 제외) | 없음 | — |
| team_account | ACCOUNT_REACTIVATED | **Route Handler**(service role이 테이블에 직접 INSERT — push_notification 미경유) | 재활성화된 본인 | 없음 | — |
| leave | LEAVE_REGISTERED | **statement 트리거** notify_leave_inserted · notify_leave_updated | 관할 팀 LEADER 전원 | **LEAVE_REGISTERED:{uid}:{txid}** | — |
| leave | LEAVE_CANCELED | **statement 트리거** notify_leave_deleted | 관할 팀 LEADER 전원 | **LEAVE_CANCELED:{uid}:{txid}** | — |

**발화 경로는 셋이다** — DB 트리거 **11개**(task_activities 1 · task_issues 2 · task_comments 1 · task_attachments 1 · team_members 3 · leaves 3) · RPC 본문 **2곳**(handover_user · complete_onboarding) · Route Handler **1곳**(ACCOUNT_REACTIVATED). 트리거 함수는 8종이며 여러 트리거가 같은 함수를 공유한다.

**17종 중 16종이 private.push_notification을 거친다.** 라이브 함수 소스에서 push_notification(…, 'KIND', …) 호출을 정규식으로 전수 추출하면 ACCOUNT_REACTIVATED를 뺀 16종이 나온다 — 그 한 종만 service role이 테이블에 직접 INSERT하기 때문이다. push_notification 호출부는 함수 **10종 · 호출 20개**다(notify_task_activity 5 · notify_team_member 4 · notify_task_issue 3 · complete_onboarding 2 · handover_user·notify_leave_inserted·notify_leave_updated·notify_leave_deleted·notify_task_attachment·notify_task_comment 각 1).

**라이브 kind 분포**(2026-08-01 · 56행 · 미읽음 22 / 읽음 34): TASK_DUE_CHANGED 21 · TASK_ASSIGNED 8 · ISSUE_REPORTED 8 · TASK_STATUS_CHANGED 7 · ROLE_CHANGED 2 · TASK_UNASSIGNED 2 · LEAVE_REGISTERED 2 · TEAM_MEMBER_JOINED 2 · COMMENT_ADDED 1 · TEAM_ASSIGNED 1 · ISSUE_RESOLVED 1 · HANDOVER_RECEIVED 1 — **17종 중 12종만 실사용**이며 ATTACHMENT_ADDED · LEAVE_CANCELED · MEMBER_ONBOARDED · TEAM_REMOVED · ACCOUNT_REACTIVATED는 아직 0건이다. snooze_until 보유 3행 · dedupe_key 보유 1행 · 코얼레싱된 행(item_count > 1) 1건이다.

- **DIFFICULTY_CHANGED는 알림이 없다** — task_activities에 이력으로만 남는다. 담당자가 바꿀 수 없는 값이라 통지 실익이 낮다.
- **ESTIMATE_CHANGED는 이력조차 남지 않는다** — 감시 대상 컬럼 tasks.estimated_minutes가 0630에서 삭제되며 발화 경로 자체가 사라진 죽은 enum 라벨이다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **일괄 인수인계는 태스크 축 알림을 억제한다**: handover_user가 재배정 구간을 app.notify_suppress_task_axis GUC로 감싸 notify_task_activity를 통째로 건너뛰게 하고, 대신 HANDOVER_RECEIVED 1건으로 집약한다. 그러지 않으면 이관 태스크 수만큼 TASK_ASSIGNED·TASK_UNASSIGNED가 쏟아진다.
- **휴가 알림이 statement 트리거인 이유**: set_leave가 기간을 일자별 행으로 전개하므로 ROW 트리거면 n일 = n건이 된다. transition table로 사용자별 min·max 일자를 집계해 리더당 1건으로 만든다. dedupe_key에 txid_current()를 넣어 같은 트랜잭션의 발화를 한 행으로 모은다.
- **ACCOUNT_REACTIVATED만 push_notification을 거치지 않는다**: 비활성 계정에는 알림을 넣지 않는다는 억제 규칙이 바로 이 경우를 막기 때문이다(재활성화 시점에 계정은 아직 비활성으로 읽힐 수 있다). 대신 자기 행위 제외 판정을 애플리케이션 코드가 한다.
- **TIMESHEET_CONFIRMED는 존재하지 않는다** — 0610이 타임시트 기능을 제거하며 kind·트리거·함수·잔여 행을 전부 삭제했다.

### 스누즈

- **단일 축이다** — notifications.snooze_until(서버 영속) 하나뿐이다. 앱이 읽지 않던 notification_settings.snooze_minutes 컬럼은 0640에서 제거됐고, 전역 스누즈 시간 설정은 없다([01_profiles_settings.md](./01_profiles_settings.md)).
- 스누즈 가능한 kind에 **제한이 없다**(2026-08-07 — SNOOZABLE_KINDS 삭제). 종전의 "행동 요구형 4종만 · 정보성 알림에는 스누즈 조작 자체가 노출되지 않는다"는 서술은 폐기됐다. **읽음 여부도 보지 않는다** — 읽은 알림도 스누즈할 수 있다. 폐지 근거는 정본 [../02_features/15_notifications.md](../02_features/15_notifications.md) "스누즈 대상" 절.
- 프리셋 4종: 30분 뒤 · 1시간 뒤 · 3시간 뒤 · 내일 아침. 내일 아침은 수신자 시간대로 다음 날로 옮긴 뒤 주말을 건너뛰고 profiles.work_start를 결합해 산출한다 — **공휴일은 건너뛰지 않고**, daily_work_schedules도 보지 않는다.
- **전달 경로가 둘이다**(2026-08-07 · F-NTF-14). 알림 행이 만들어지면 AFTER INSERT 트리거 notifications_push_dispatch(0891)가 pg_net으로 앱 발송 라우트에 **알림 id만** POST하고, 라우트가 push_subscriptions(0890)를 읽어 Web Push를 보낸다. 읽음·스누즈 상태로 태어난 행은 발사하지 않으며, private.push_config가 비어 있거나 enabled=false면 조용히 건너뛴다(로컬 기본값). 화면에 보이는 창이 있으면 서비스 워커가 OS 배너를 생략하고 페이지 토스트가 담당한다.
- **재부상은 서버 발화 없이 조회 시점 필터로 판정한다**: 미읽음 배지·미읽음 탭은 read_at IS NULL AND (snooze_until IS NULL OR snooze_until ≤ now()), 스누즈됨 탭은 **snooze_until > now()** 다(2026-08-07 — read_at IS NULL 조건 제거. 읽은 알림도 스누즈할 수 있게 되면서 그 조건을 남기면 미뤄 둔 알림이 어느 탭에도 보이지 않는다). 두 탭이 겹치지 않는 성질은 유지된다 — 미읽음은 비스누즈만, 스누즈됨은 스누즈만 담기 때문이다. pg_cron이 없고 폴링도 하지 않는다.

---

## RLS 정책

| 정책 | cmd | 조건 |
|------|-----|------|
| notifications_select | SELECT | user_id = auth.uid() |
| notifications_update | UPDATE | USING·WITH CHECK 모두 user_id = auth.uid() |
| notifications_delete | DELETE | user_id = auth.uid() |

- **INSERT 정책이 없다.** task_activities·mail_logs·team_access_logs와 같은 봉인 관례이며, 기록 경로가 definer 함수와 service role로 한정된다.
- **읽기 확장이 없다** — 팀장·admin도 타인의 알림을 못 본다. 개인 수신함이라 확장할 근거가 없다.
- UPDATE는 정책이 소유를, 컬럼 가드가 컬럼 범위를 좁히는 **2단 구조**다.
- DELETE는 hard delete다 — 지우면 복구 경로가 없고 화면이 그 사실을 문면으로 고지한다.

---

## realtime

public.notifications는 supabase_realtime publication에 등재돼 있다(0600의 조건부 DO 블록). 등재 테이블은 **tasks · notifications · task_links 3종**이며 insert·update·delete·truncate 전부 발행한다 — 세 번째는 0680이 간트 화면의 링크 동기화를 위해 더했다.

- 클라이언트는 이 채널로 도착 이벤트를 받아 목록·배지 쿼리를 무효화한다. 서버 타이머·폴링이 없으므로 재조회는 realtime 이벤트·탭 전환·라우트 재진입 시점에만 일어난다.
- 스누즈 만료가 화면을 켜 둔 채 지나가도 자동 갱신되지 않는다는 한계가 여기서 나온다 — 다음 상호작용 전까지 스누즈됨으로 보일 수 있다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ notifications : "receives (user_id)"
    auth_users |o..o{ notifications : "acted (actor_id, SET NULL)"
    tasks ||--o{ notifications : "about (task_id, CASCADE)"
    auth_users {
        uuid id PK "Supabase Auth"
        timestamptz banned_until "비활성이면 발화 억제"
    }
    notifications {
        uuid id PK
        uuid user_id FK "수신자, CASCADE"
        text kind "17종(16종 push_notification 경유), CHECK upper(kind)"
        uuid actor_id FK "행위자, SET NULL"
        uuid task_id FK "tasks, CASCADE"
        text title "left(120)"
        text body "left(300), 원문 미포함"
        text link_path "딥링크"
        text dedupe_key "코얼레싱 키"
        smallint item_count "DEFAULT 1, 상한 32767"
        timestamptz read_at "사용자 갱신 가능"
        timestamptz snooze_until "사용자 갱신 가능"
    }
    tasks {
        uuid id PK
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → notifications (user_id) | 1 : N | **CASCADE** | 수신자. 계정 삭제 시 수신함 삭제 |
| auth.users → notifications (actor_id) | 0..1 : N | **SET NULL** | 행위자. 계정이 지워져도 알림은 남고 행위자만 NULL이 된다 |
| tasks → notifications | 0..1 : N | **CASCADE** | 태스크 축 알림. 태스크를 지우면 그 알림도 사라진다 |

**task_id만 CASCADE인 것이 의도다** — 사라진 태스크로 가는 딥링크는 열어도 404이므로 남겨 둘 실익이 없다. 반면 행위자 계정이 사라진 알림은 문면이 이미 스냅샷으로 박혀 있어 그대로 읽힌다.

---

## 특이사항

- **본문에 원문을 담지 않는다**: body는 300자로 잘리고 memo·AI 요약 본문을 싣지 않는다. 이슈·댓글은 앞 50자만 인용한다 — 알림이 열람 통제를 우회하는 경로가 되지 않게 하기 위해서다.
- **익명화가 발화 시점에 결정된다**: notify_person_label이 수신자 기준으로 실명 여부를 판정해 문면에 박는다. 같은 사건이라도 수신자에 따라 "홍길동"과 "팀원"으로 갈린다.
- **트리거 함수의 EXECUTE가 회수돼 있다**: 0601이 알림 트리거 함수 9종과 notifications_column_guard에서 public·anon·authenticated EXECUTE를 회수했다. 반환형이 trigger라 직접 호출은 어차피 실패하지만 PostgREST 노출 자체를 없앤다. **트리거 발화에는 EXECUTE 권한이 필요 없다**(PostgreSQL은 CREATE TRIGGER 시점에만 검사한다).
- **complete_onboarding이 definer로 승격된 이유가 알림이다**: push_notification에 authenticated EXECUTE가 없어 invoker인 채로는 MEMBER_ONBOARDED를 발화할 경로가 없다. 승격이 동작을 바꾸지 않는 이유는 이 함수의 모든 쓰기 키가 auth.uid()에서 나오고 NULL이면 즉시 거부되기 때문이다. 0601·0602가 그 승격으로 열린 anon·PUBLIC 진입점을 회수했다.
- **코얼레싱이 붙은 kind는 셋뿐이다**: COMMENT_ADDED · ATTACHMENT_ADDED · LEAVE 2종. 나머지는 dedupe_key가 NULL이라 항상 새 행이 생긴다 — 재부상 자동 해제도 코얼레싱이 붙은 kind에만 적용된다.
- **크론형 알림이 없다**: 마감 임박·다이제스트·초대 만료·발송 실패 알림은 구현되어 있지 않다. pg_cron을 쓰지 않고 Vercel 크론 3종도 알림을 만들지 않는다(잔여 목록의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)).

## 관련 문서

- 알림 설정·스누즈 존치 컬럼 → [01_profiles_settings.md](./01_profiles_settings.md)
- 태스크·이슈·댓글·첨부(발화원) → [04_tasks.md](./04_tasks.md)
- 팀 배정·역할 변경·제명(발화원) → [12_teams.md](./12_teams.md)
- 휴가 statement 트리거 → [11_calendar.md](./11_calendar.md)
- push_notification·트리거 함수 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 알림 기능 명세·화면 → [../02_features/15_notifications.md](../02_features/15_notifications.md) · [../07_screen/14_notifications.md](../07_screen/14_notifications.md)
