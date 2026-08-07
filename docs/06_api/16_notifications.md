# 16_notifications — 알림 API

> **대상**: NTF 도메인의 데이터 표면 — 알림 목록·미읽음 카운트 조회, 읽음·스누즈·삭제 변이 6종, realtime 채널, 기록(발화) 경로
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02 — Phase 1·2·3-W2 알림 축 일괄 반영: kind 17 → **26종**(프로젝트 2 · 산출물 3 · 크론형 4) · 그룹 소계 업무 6·이슈댓글 7·팀계정 11 · 스누즈 가능 4 → **5종**(+TASK_DUE_SOON) · RPC 발화 2 → **6** · Route Handler 발화 1 → **2**(크론 daily-notify) · "크론형 알림 없음" 서술 해소
> **개정일**: 2026-08-01 — realtime 구독 테이블을 2종에서 **3종**으로 정정(task_links 추가) · 알림 kind 17종과 사용자 갱신 가능 컬럼 2종을 재확인 · 행 선택 동작이 딥링크 이동에서 상세 팝업으로 바뀐 사실 반영
> **원천**: daylog/src/lib/data/queries.ts(useNotifications · useUnreadNotificationCount) · daylog/src/lib/data/mutations/notifications.ts · daylog/src/lib/data/keys.ts · daylog/src/lib/realtime/{notifications,channel,teamTasks}.ts · daylog/src/lib/notifications/meta.ts · daylog/src/lib/types.ts · daylog/src/app/api/admin/reactivate/route.ts · db_migration/0600_notifications.sql · db_migration/0601_notifications_hardening.sql (.omc/handoffs/asbuilt/app_facts.md §7.4 · component_facts.md §5 · screen_verify_20260801.md §2.6)

알림은 **읽기와 쓰기의 표면이 갈린다.** 사용자가 만질 수 있는 것은 자기 수신함의 조회와 read_at · snooze_until 두 컬럼의 갱신, 그리고 삭제뿐이다. 알림을 **만드는** 표면은 앱에 없다 — notifications 테이블에 INSERT 정책이 없고, 기록 경로는 private.push_notification(security definer)과 service role 둘뿐이다. 그래서 이 문서의 표면 요약에는 조회 2종과 변이 6종만 오르고, 발화는 별도 절에서 트리거·RPC·Route Handler 축으로 기술한다.

수신함은 사적 자원이다. notifications_select에 리더·관리자 확장이 없어 남의 알림은 어떤 경로로도 열리지 않는다.

## 공통 규약

- 전역 규약(클라이언트 3종·에러 규격·toApiError 판정 순서·쿼리 키·캐시)은 [01_conventions.md](./01_conventions.md)를 따른다.
- 조회·변이 전부 **브라우저 클라이언트 직접 쿼리**다. 알림 도메인에는 RPC도 Route Handler도 없다.
- 격리는 RLS **notifications_select / notifications_update / notifications_delete** 3정책이 user_id = auth.uid()로 강제한다. 변이 함수는 markAllNotificationsRead만 user_id 필터를 명시하고 나머지 단건 함수는 id만 걸어 RLS에 위임한다.
- **BEFORE UPDATE 컬럼 가드**(notifications_column_guard)가 read_at · snooze_until · updated_at 외 컬럼 변경을 거부한다. 앱 변이 6종은 그 두 컬럼만 싣는다.
- 변이 6종 모두 requireUserId() 선행 확인 → Supabase 오류를 toApiError로 정규화 → 성공 시 invalidateAll()이다. 알림 전용 최소 무효화를 두지 않고 앱 전역 관례를 그대로 쓴다.
- 알림 도메인 전용 에러 코드는 없다. 실패는 전역 코드(auth.unauthenticated · auth.forbidden · common.unknown)로 떨어진다.
- 페이지네이션은 **서버측 오프셋**(.range)이다. 쪽 크기는 상수가 아니라 패널 가용 높이에서 실측 산출한 가변값이라 쿼리 키에 perPage까지 들어간다.

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | 직접 쿼리(조회) | useNotifications(tab, group, page, perPage) → { rows, total } \| null | 본인 | 오프셋(.range · perPage 가변) | F-NTF-01 · F-NTF-02 · F-NTF-03 · F-NTF-08 |
| 2 | 직접 쿼리(조회) | useUnreadNotificationCount() → number \| null | 본인 | — | F-NTF-10 |
| 3 | 직접 쿼리(변이) | markNotificationsRead(ids: string[]) | 본인 | — | F-NTF-04 |
| 4 | 직접 쿼리(변이) | markNotificationUnread(id: string) | 본인 | — | F-NTF-04 |
| 5 | 직접 쿼리(변이) | markAllNotificationsRead() | 본인 | — | F-NTF-04 |
| 6 | 직접 쿼리(변이) | snoozeNotification(id: string, untilIso: string) | 본인 | — | F-NTF-06 |
| 7 | 직접 쿼리(변이) | unsnoozeNotification(id: string) | 본인 | — | F-NTF-06 |
| 8 | 직접 쿼리(변이) | deleteNotification(id: string) | 본인 | — | F-NTF-07 |

**조회 2 · 변이 6 = 표면 8.** RPC 0 · **Route Handler 1**(POST /api/push/send — 2026-08-07 신설).

### Web Push 표면 (2026-08-07 · F-NTF-14)

| # | 계층 | 이름 | 권한 | 비고 |
|---|---|---|---|---|
| 9 | 직접 쿼리(변이) | push_subscriptions upsert(onConflict=endpoint) | 본인 | 브라우저가 발급받은 구독을 저장한다. endpoint 전역 UNIQUE라 같은 브라우저의 계정 전환이 한 문장으로 이관된다(0890) |
| 10 | Route Handler | POST /api/push/send | **공유 시크릿**(Authorization: Bearer PUSH_DISPATCH_SECRET) | 호출자는 DB 디스패치 트리거(0891) 하나뿐이다. 본문은 notification_id 하나이며 제목·본문은 서버가 service role로 다시 읽는다 — 문안을 HTTP로 실어 나르면 pg_net 큐와 접근 로그에 이중으로 남는다. 미설정은 fail-closed(503) |

발송 실패 처리: 푸시 서비스가 **404·410**을 주면 그 구독은 죽은 것이라 즉시 삭제한다. 그 밖의 실패(429·5xx)는 일시 장애일 수 있어 구독을 남긴다. 발송 실패가 알림 INSERT를 되돌리지 않는다 — pg_net은 비동기이고 트리거가 예외를 삼킨다(0891 설계 ②).

## 상세

### 1. useNotifications — 알림 목록 조회 (직접 쿼리(조회) · F-NTF-01 · F-NTF-02 · F-NTF-03 · F-NTF-08)

```
useNotifications(
  tab: "all" | "unread" | "snoozed",
  group: "task" | "issue_comment" | "team_account" | "leave" | null,
  page: number,
  perPage: number,
) → { rows: AppNotification[]; total: number } | null
```

notifications 단일 테이블 select다. 탭·그룹·정렬·범위를 **전부 서버에서** 좁힌다 — 클라이언트 필터가 아니다.

| 축 | 질의 |
|---|---|
| 소유 | user_id = 현재 사용자 |
| 탭 unread | read_at IS NULL AND (snooze_until IS NULL OR snooze_until ≤ now) |
| 탭 snoozed | snooze_until > now (2026-08-07 — read_at 조건 제거) |
| 탭 all | 탭 조건 없음 |
| 그룹 | kind IN NOTIFICATION_GROUP_KINDS[group] |
| 정렬 | created_at desc, id desc(동률 tie-break) |
| 범위 | .range(page × perPage, (page+1) × perPage − 1), count exact |

- **now는 클라이언트가 만든 ISO 문자열**이다(질의 시점 new Date().toISOString()). 스누즈 만료 판정 기준 시각이 서버 now()가 아니라 요청 시각이라는 뜻이다.
- **PGRST103 방어** — 목록이 줄어 요청 offset이 총건수를 넘으면 PostgREST가 빈 배열 200이 아니라 416을 준다. 그 경우 같은 필터로 총건수만 재조회해 { rows: [], total } 을 돌려주고, 소비처가 다음 렌더에서 스스로 마지막 쪽으로 접힌다. 정상 경로의 왕복은 1회다.
- 반환 null은 로딩이다. 쪽 이동 중에는 keepPreviousData로 직전 쪽을 유지한다.
- 화면은 탭 3종의 건수를 항상 보이려고 같은 훅을 perPage = 1로 **탭마다 한 번 더** 호출해 total만 취한다. 세 건수 모두 현재 그룹 필터를 반영해 탭 간 기준이 일치한다.
- 쿼리 키는 qk.notifications(tab, group, page, perPage)다. **perPage가 키에 들어가는 이유**는 쪽 크기가 브레이크포인트 상수가 아니라 패널 가용 높이에서 매 렌더 산출되는 값이어서다 — 키에서 빼면 창 크기가 바뀌어 쪽 크기가 달라져도 캐시가 적중해 낡은 행 수가 그대로 남는다.

### 2. useUnreadNotificationCount — 미읽음 배지 카운트 (직접 쿼리(조회) · F-NTF-10)

head: true · count: exact 조회 한 번으로 수만 받는다. 판정식은 **미읽음 ∧ 비스누즈** — read_at IS NULL AND (snooze_until IS NULL OR snooze_until ≤ now)로 unread 탭과 같은 축이다. 배지와 목록이 갈리지 않게 판정식을 한 축으로 묶는 것이 규약이다.

소비처는 사이드바 알림 항목 배지와 모바일 앱바 벨 둘이다. 표시 규칙은 99 초과면 99+, 0 이하이거나 로딩이면 배지를 렌더하지 않는다(빈 배지가 0건 있음으로 오독되는 것을 막는다).

### 3. 읽음 계열 변이 3종 (직접 쿼리(변이) · F-NTF-04)

| 함수 | DB 동작 | 비고 |
|---|---|---|
| markNotificationsRead(ids) | UPDATE read_at = now() WHERE id IN (ids) | ids가 비면 왕복 없이 조기 반환. 다건 서명이라 목록 다중 처리와 행 클릭이 같은 함수를 쓴다 |
| markNotificationUnread(id) | UPDATE read_at = NULL WHERE id = id | 행 액션의 읽음·안읽음 토글 |
| markAllNotificationsRead() | UPDATE read_at = now() WHERE user_id = uid AND read_at IS NULL | **스누즈 중인 알림도 포함**한다(snooze_until 조건 없음). 버튼 활성 판정은 필터와 무관한 전역 미읽음 수다 |

행 본문 클릭(알림 열기)은 **읽음 처리를 보내되 왕복을 기다리지 않고 상세 팝업을 먼저 띄운다.** 팝업 안의 읽음 배지는 낙관적으로 반영하고, 읽음 처리 실패는 토스트로만 알린다(목록은 무효화로 실제 상태를 회수한다). **이 시점에 화면 전환은 일어나지 않는다** — 딥링크 이동은 팝업 하단 바로가기 버튼을 눌렀을 때만 수행하며, 이동 전에 팝업을 닫아 뒤로 돌아왔을 때 잔상이 남지 않게 한다(2026-07-30 확정). 2026-08-01 실측에서 행 클릭 직후 notifications.read_at이 갱신되는 것을 DB로 확인했다.

### 4. 스누즈 변이 2종 (직접 쿼리(변이) · F-NTF-06)

| 함수 | DB 동작 | 비고 |
|---|---|---|
| snoozeNotification(id, untilIso) | UPDATE snooze_until = untilIso WHERE id = id | 2026-08-07 — **read_at IS NULL 조건이 제거됐다**. 읽은 알림도 스누즈할 수 있고, 이미 스누즈 중이면 시각이 갱신된다(재설정). 서버가 강제하는 것은 notifications_column_guard(0600)의 "본인 행의 read_at·snooze_until만" 하나다 |
| unsnoozeNotification(id) | UPDATE snooze_until = NULL WHERE id = id | read_at 조건이 없다 — 읽은 뒤에도 해제 자체는 허용한다 |

**스누즈 축은 notifications.snooze_until 하나뿐이다.** 전역 기본 스누즈 시간 설정은 없다 — notification_settings.snooze_minutes 컬럼은 하위 호환으로 DB에 남아 있으나 앱이 읽지도 쓰지도 않는다.

프리셋은 4종(30분 뒤 · 1시간 뒤 · 3시간 뒤 · 내일 아침)이며, 여기에 **날짜·시각 직접 지정**(2026-08-07)이 더해진다 — 어느 경로든 **화면이 untilIso(UTC ISO)를 계산해 넘기고 서버 계약은 그대로다**(snoozeNotification(id, untilIso) 한 갈래). 직접 지정은 입력한 날짜·시각을 수신자 시간대로 해석해 환산하며(date-fns-tz fromZonedTime) 과거 시각은 화면에서 확정을 막는다 — snooze_until이 과거면 조회 필터가 곧바로 거짓이 되어 "미뤘는데 그대로 남아 있는" 상태가 되기 때문이다. **내일 아침**은 수신자 시간대로 다음 날부터 시작해 토·일을 건너뛴 첫 영업일의 근무 시작 시각이다. 근무 시작 시각의 소스는 profiles.work_start(없으면 09:00)이며 daily_work_schedules는 참조하지 않는다. 공휴일도 건너뛰지 않는다 — 스누즈는 언제든 다시 미룰 수 있는 조작이라 하루 오차의 비용이 조회 왕복 비용보다 작다는 판단이다.

**스누즈 가능 kind 제한은 없다**(2026-08-07 — SNOOZABLE_KINDS 삭제). 종전 5~6종 제한과 "정보성 알림에는 스누즈 항목이 렌더되지 않는다"는 서술은 폐기됐다. 폐지 근거는 정본 [../02_features/15_notifications.md](../02_features/15_notifications.md) "스누즈 대상" 절.

**재부상은 서버 발화 없이 조회 시점 필터로 판정한다.** 만료된 스누즈는 다음 조회에서 unread 축에 다시 걸린다. 화면을 켜 둔 채 만료 시각을 지나도 자동 재조회 타이머는 없다 — 1분 tick은 상대 시각·배지 표기만 갱신하며, 실제 재조회는 realtime 이벤트·탭 전환·라우트 재진입 때 일어난다.

### 5. deleteNotification — 알림 삭제 (직접 쿼리(변이) · F-NTF-07)

DELETE WHERE id = id. **확인 팝업 없는 즉시 hard delete이고 실행 취소가 없다.** 되돌릴 수 없다는 사실을 메뉴 항목 문면에 적어 경고를 대신한다(팝업 안에 팝업을 띄우지 않는 원칙). 읽음 일괄 삭제 경로는 소비처가 이 함수를 반복 호출한다.

### 6. realtime 채널 — notifications:{userId} (F-NTF-09)

앱 셸이 **1회만** 마운트하는 브리지가 채널을 잡는다. 화면 수명에 구독을 묶으면 알림센터를 떠난 순간 도착 알림을 놓치기 때문이다.

| 이벤트 | 필터 | 처리 |
|---|---|---|
| INSERT | user_id = eq.{uid} | **페이로드 신뢰** — postgres_changes에 RLS가 적용되고 필터 축이 notifications_select와 같다. 매핑 후 도착 토스트 호출 + 알림 키 무효화 |
| UPDATE | user_id = eq.{uid} | 무효화만 |
| DELETE | user_id = eq.{uid} | 무효화만 |

무효화 대상은 notifications 접두 전 키(탭·그룹·쪽 조합 전체)와 미읽음 카운트 키다. uid가 확정되기 전에는 구독하지 않는다. 도착 토스트는 제목 한 줄과 보기 액션을 담고, 액션이 있는 토스트라 6초 유지된다.

구독 코어 규약(채널명당 refCount · 바인딩은 첫 소비자만 · 초기 조회는 구독 성립 콜백 안에서)은 [01_conventions.md](./01_conventions.md)에 있다.

### 7. 발화 경로 — 앱에 쓰기 표면이 없다

notifications에는 **INSERT 정책이 없다.** 기록 경로는 둘뿐이다.

| 경로 | 수 | 내용 |
|---|---|---|
| private.push_notification(definer) | — | 단일 진입점. authenticated · anon · public 모두 EXECUTE가 회수돼 세션이 직접 부를 수 없다 |
| service role | **2** | Route Handler POST /api/admin/reactivate가 ACCOUNT_REACTIVATED를, **GET /api/cron/daily-notify가 크론형 4종**을 notifications에 직접 INSERT한다(둘 다 push_notification 미경유) |

push_notification을 호출하는 축은 둘이고, service role 직접 INSERT 축이 하나 더 있다.

| 축 | 수 | 목록 |
|---|---|---|
| DB 트리거 | **11** | task_activities_notify_insert · task_issues_notify_insert · task_issues_notify_update · task_comments_notify_insert · task_attachments_notify_insert · team_members_notify_insert · team_members_notify_update · team_members_notify_delete · leaves_notify_insert · leaves_notify_update · leaves_notify_delete |
| RPC 본문 | **6** | handover_user(HANDOVER_RECEIVED 1건) · complete_onboarding(MEMBER_ONBOARDED) · **assign_project_member**(PROJECT_ASSIGNED) · **remove_project_member**(PROJECT_REMOVED) · **request_document_review**(DOC_REVIEW_REQUESTED) · **review_document_version**(DOC_APPROVED·DOC_REJECTED) |
| Route Handler | **2** | POST /api/admin/reactivate · **GET /api/cron/daily-notify**(둘 다 service role 직접 INSERT — push_notification 미경유) |

**service role 직접 INSERT 경로는 push_notification의 억제·코얼레싱 계약을 타지 않는다.** 크론형 4종의 중복 억제는 코얼레싱 UPDATE가 아니라 **부분 유니크 인덱스**(user_id, dedupe_key WHERE read_at IS NULL)의 삽입 차단이며, 충돌(23505)을 건별로 무시하고 진행한다 — 미읽음 알림이 다시 쌓이지 않지만 item_count가 오르지도 않는다는 점이 트리거 경로와 다르다([11_cron_jobs.md](./11_cron_jobs.md) #4).

**push_notification의 억제·코얼레싱 계약**

1. 수신자가 NULL이면 발송하지 않는다.
2. 행위자와 수신자가 같으면 발송하지 않는다(자기 행위 무알림).
3. 수신자 계정이 정지·삭제 상태면 발송하지 않는다.
4. title은 120자, body는 300자에서 자른다. **body에 메모 원문·AI 요약 원문을 담지 않는다** — 발화 시점의 한 줄 스냅샷만 싣는다.
5. dedupe_key가 있고 같은 사용자의 미읽음 행이 이미 있으면 새 행을 만들지 않고 item_count를 1 올리고(상한 32767) 제목·본문·행위자·created_at을 갱신하며 **snooze_until을 NULL로 되돌린다** — 스누즈 중 같은 사건이 재발화하면 스누즈가 풀리고 즉시 재부상한다. dedupe_key가 없는 kind는 이 경로가 없어 항상 새 행이 생긴다.
6. 코얼레싱 UPDATE 직전에 트랜잭션 로컬 GUC를 세워 컬럼 가드를 통과하고 직후 되돌린다. 세션이 같은 GUC를 스스로 세워도 RLS와 INSERT 정책 부재 때문에 자기 알림 1건의 표시 문구를 고치는 것 이상은 못 한다.
7. 사람 이름 표기는 열람자 기준으로 결정된다 — 열람자가 관리자거나 같은 팀이면 실명, 아니면 역할 라벨(관리자 · 팀장 · 팀원)이다. 해석 결과가 title · body에 **스냅샷 저장**되므로 이후 팀이 바뀌어도 과거 알림에 소급되지 않는다.

인수인계는 태스크 축 알림을 GUC로 억제한 채 재배정하고 **HANDOVER_RECEIVED 1건으로 집약**한다. 재배정 건수만큼 배정·이관 알림이 쏟아지는 것을 막기 위해서다.

### 8. 알림 종류 26종 · 그룹 4종

| 그룹 | 그룹 라벨 | kind |
|---|---|---|
| task | 업무 | TASK_ASSIGNED · TASK_UNASSIGNED · TASK_DUE_CHANGED · TASK_STATUS_CHANGED · HANDOVER_RECEIVED · **TASK_DUE_SOON** (6) |
| issue_comment | 이슈·댓글 | ISSUE_REPORTED · ISSUE_RESOLVED · COMMENT_ADDED · ATTACHMENT_ADDED · **DOC_REVIEW_REQUESTED · DOC_APPROVED · DOC_REJECTED** (7) |
| team_account | 팀·계정 | TEAM_ASSIGNED · TEAM_MEMBER_JOINED · TEAM_REMOVED · ROLE_CHANGED · MEMBER_ONBOARDED · ACCOUNT_REACTIVATED · **PROJECT_ASSIGNED · PROJECT_REMOVED · TEAM_DIGEST · INVITE_EXPIRING · MAIL_SEND_FAILED** (11) |
| leave | 휴가 | LEAVE_REGISTERED · LEAVE_CANCELED (2) |

6 + 7 + 11 + 2 = **26**. kind는 enum이 아니라 text이고 대문자 CHECK만 있다. 앱이 모르는 kind가 도착하면 그룹 task · 기본 아이콘 · 라벨 알림으로 떨어뜨려 행이 사라지지 않게 한다. **그룹은 4종 그대로다** — 축이 늘어도 칩을 늘리지 않는 이유는 무스크롤 칩 행을 압박하기 때문이다(정본 [../02_features/15_notifications.md](../02_features/15_notifications.md)).

딥링크는 발화 시점에 **수신자가 실제로 열 수 있는 목적지**만 기록한다. 태스크 축은 /board?task={id}(TASK_DUE_SOON 포함), MEMBER_ONBOARDED는 리더축·관리자축 모두 /team?member={uid}, ACCOUNT_REACTIVATED는 /dashboard, 프로젝트 2종은 /projects/{id}, 산출물 3종은 /projects/{id}/documents, 크론 요약 3종은 각각 /team · /admin/users · /settings다.

### 9. 이 도메인이 갖지 않는 표면

- **활동별 알림 설정이 없다** — notification_settings에 그룹별 토글 컬럼이 없고 설정 화면에도 없다. 발화에 사용자 설정 게이트가 걸리지 않는다.
- **메일 병행이 없다** — 인앱 단일 채널이다. 어떤 kind도 메일 발송에 연결되어 있지 않다(크론형 MAIL_SEND_FAILED는 mail_logs를 **읽어** 만드는 인앱 알림이지 메일 발송이 아니다).
- **보존 정리 크론이 없다** — 읽은 알림의 자동 삭제 경로가 없다.

**크론형 알림은 2026-08-02 Phase 3-W2에 구현됐다**(daily-notify — 마감 임박·팀 다이제스트·초대 만료·발송 실패 4종). 종전 "크론형 알림이 없다"는 그때 해소됐다. 다만 **로컬 실발화는 미검증**이며(service role 키 부재) 대상 선정 SQL 동형 검증까지만 수행했다.

## 에러 코드

알림 도메인 전용 네임스페이스는 없다. 표면 8종이 낼 수 있는 코드는 전역 코드뿐이다.

| 코드 | HTTP | 발생 조건 |
|---|---|---|
| auth.unauthenticated | 401 | requireUserId()가 세션을 찾지 못함 |
| auth.forbidden | 403 | RLS 위반(42501 기본 매핑) — 타인 알림 조작 시도 |
| common.unknown | 500 | 그 밖의 실패(toApiError 폴백) |

- 스누즈·삭제·읽음 변이는 조건 불일치 시 0행 영향으로 끝나고 에러를 내지 않는다. 매치 0건과 성공을 구분하지 않는 것이 의도다.
- DB의 notifications_column_guard는 허용 외 컬럼 변경에 notification.field_locked를 던지지만, 앱 변이 6종은 read_at · snooze_until만 싣기 때문에 **앱 표면에서는 도달하지 않는다.** 그래서 이 코드는 에러 코드 51종 집합에 들어 있지 않다. 코드 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 06_api 미러는 [02_errors.md](./02_errors.md)다.

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|---|---|---|
| notifications | 조회 2 · 변이 6 | select · update · delete 3정책 모두 user_id = auth.uid(). **INSERT 정책 없음**(append-only 원장 관례). BEFORE UPDATE 컬럼 가드가 read_at · snooze_until · updated_at으로 갱신 범위를 더 좁힌다 |
| profiles | 조회(간접) | 수신자 시간대·근무 시작 시각을 스누즈 산식과 상대 시각 표기에 쓴다. 본인·같은 팀·관리자 읽기 |
| tasks | FK | task_id ON DELETE CASCADE — 태스크가 지워지면 관련 알림도 사라진다 |
| auth.users | FK | user_id ON DELETE CASCADE · actor_id ON DELETE SET NULL |

인덱스는 둘이다 — (user_id, created_at desc) WHERE read_at IS NULL(목록·배지 축)과 UNIQUE (user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL(코얼레싱 추론 대상).

realtime 구독 대상 테이블은 **3종**이다 — notifications · tasks · task_links. 알림 도메인이 쓰는 것은 notifications 하나이고, 나머지 둘은 업무 허브의 team-tasks 채널이 함께 듣는다(task_links는 2026-07-31 간트 선후행 링크 신설로 추가됐다). 채널 이름은 **2종**이 실제로 쓰인다 — notifications:{userId} · team-tasks:{teamId}(코어에 room:{id} 예약이 있으나 채팅 도메인이 없어 미사용이다). **테이블 수와 채널 수는 축이 다르므로 섞어 쓰지 않는다.**

## 추적성

| 기능ID | 기능명 | 표면 |
|---|---|---|
| F-NTF-01 | 알림센터 화면·탭 3종 | useNotifications(탭 축 + 탭별 건수 조회) |
| F-NTF-02 | 그룹 필터 칩 | useNotifications(group 서버 필터) |
| F-NTF-03 | 무스크롤 쪽 나눔 | useNotifications(.range · perPage 가변 · PGRST103 복구) |
| F-NTF-04 | 알림 행 열기(읽음 처리 + 상세 팝업)·읽음 토글·모두 읽음 | markNotificationsRead · markNotificationUnread · markAllNotificationsRead |
| F-NTF-05 | 알림 상세 다이얼로그·연결 화면 바로가기 | 데이터 표면 없음 — 목록이 가진 행 스냅샷에서 파생하며, 여는 시점의 읽음 처리만 F-NTF-04의 markNotificationsRead를 공유한다 |
| F-NTF-06 | 알림별 스누즈·해제 | snoozeNotification · unsnoozeNotification |
| F-NTF-07 | 알림 삭제 | deleteNotification |
| F-NTF-08 | 알림 행 표시·상대 시각 | useNotifications 반환 필드(item_count · snooze_until · created_at) |
| F-NTF-09 | 실시간 도착·자동 갱신·도착 토스트 | realtime 채널 notifications:{userId} |
| F-NTF-10 | 미읽음 배지 | useUnreadNotificationCount |
| F-NTF-11 | 이벤트 알림 수신 17종 | 발화 경로(트리거 11 · RPC 2 · Route Handler 1) — 앱 표면 아님 |
| F-NTF-12 | 빈 상태·로딩·연타 잠금·메뉴 방향 | 화면 표현(데이터 표면 없음) |

## 관련 문서

- 전역 규약·클라이언트·쿼리 키·realtime 코어 → [01_conventions.md](./01_conventions.md)
- 에러 코드 미러 → [02_errors.md](./02_errors.md)
- 인수인계 발화(handover_user) → [15_admin.md](./15_admin.md)
- 온보딩 완료 발화(complete_onboarding) → [03_auth.md](./03_auth.md)
- 태스크·이슈·댓글·첨부 발화원 → [06_board_tasks.md](./06_board_tasks.md)
- 팀 배정·역할 변경 발화원 → [12_team.md](./12_team.md)
- 휴가 발화원 → [14_leaves.md](./14_leaves.md)
- 알림 설정(제외 시간대·주말 제외) → [09_settings.md](./09_settings.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 고정 기준·전역 불변식 → [../README.md](../README.md)
