# 06_api / 11 크론 작업 (CRON)

> **대상**: 크론 4종 Route Handler — GET /api/cron/daily-report · GET /api/cron/log-reminder · GET /api/cron/sync-holidays · GET /api/cron/daily-notify. Bearer CRON_SECRET 가드, vercel.json 스케줄, 멱등 축, 리마인더가 분모 로직을 복제하는 이유
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — 앱 전체 Route Handler 16 → **17본**(/api/admin/managers 신설) 반영. 크론 축은 4종 그대로다
> **개정일**: 2026-08-02 — **daily-notify 신설 등재**(Phase 3-W2 — 크론형 알림 4종·인앱 알림을 만드는 첫 크론)로 크론 3 → **4종** · Route Handler 15 → **16본** · 로컬 실발화 미검증 명시
> **개정일**: 2026-08-01 — vercel.json 스케줄 3건과 각 라우트 주석의 KST 해석을 재대조(전건 일치) · 로컬 환경 제약으로 **실행 검증을 하지 못했음**을 명시 · 인앱 알림 미발생의 사유 서술 정정
> **원천**: daylog/vercel.json · daylog/src/app/api/cron/daily-report/route.ts · log-reminder/route.ts · sync-holidays/route.ts · **daily-notify/route.ts** · daylog/src/lib/cron/auth.ts · mailer.ts · daily-report.ts · log-reminder.ts · sync-holidays.ts · **daily-notify.ts** · daylog/src/lib/work-slots.ts (.omc/handoffs/asbuilt/app_facts.md §3.4 · screen_verify_20260801.md §3)

크론에는 세션 사용자가 없어 auth.uid()가 존재하지 않는다. 그래서 네 라우트 모두 **service role 클라이언트**를 쓰며, 이것이 RLS를 우회하는 최소 지점이다. **네 작업을 각각 독립 라우트로 등록한다** — 라우트·스케줄·실패가 1:1이라 한 작업의 장애가 다른 작업을 막지 않는다.

인증은 네 라우트가 공유하는 lib/cron/auth.ts의 requireCronSecret 하나로 통일한다. 작업 로직은 라우트에서 분리한 lib/cron/*.ts 모듈에 있어 수동 재실행·테스트가 쉽다.

**⚠ 본 문서의 서술은 코드 정독과 vercel.json 대조 기준이다.** 로컬 환경에 CRON_SECRET·SMTP·service role 자격이 없어 **네 라우트를 실제로 실행해 보지 못했다.** 스케줄 표현식 4건이 각 라우트 주석의 KST 해석과 일치하는 것, daily-notify의 대상 선정 질의가 SQL 동형 검증과 일치하는 것까지는 확인했으나, 실행 결과·응답 JSON의 실제 값은 미검증이다(배포 환경에서 동작 전제).

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 인증 | **Authorization: Bearer {CRON_SECRET}** 헤더 방식만 쓴다 — 쿼리 파라미터는 로그·리퍼러 노출 위험이 있어 쓰지 않는다. node:crypto timingSafeEqual로 상수 시간 비교하며, 길이가 다르면 비교 자체를 하지 않고 즉시 false다 |
| **미설정 처리** | CRON_SECRET이 없으면 **401이 아니라 503**을 반환한다(fail-closed) — "시크릿 불일치"와 "서버 미구성"을 로그에서 분간하기 위함이며, 값이 없을 때 통과시키면 배포 환경에서 시크릿을 빠뜨린 순간 세 엔드포인트가 조용히 공개된다 |
| 런타임 | export const runtime = "nodejs" · export const maxDuration = 300(세 라우트 공통) |
| 실행 창 | Vercel 크론 스케줄은 정시가 아니라 **±59분 창** 안에서 실행된다 — 분 단위 정확도를 전제한 판정을 두지 않는다 |
| 스케줄 시간대 | vercel.json의 schedule 표현식은 **UTC 고정**이다(로컬 시간대 지정 불가) |
| 클라이언트 | 네 라우트 전부 service role(RLS 우회) — 크론에 세션 사용자가 없어 불가피한 최소 지점 |
| 로직 분리 | 라우트는 인증·응답만 맡고 작업 로직은 lib/cron/*.ts 모듈에 둔다 |
| ?dry=1 | 네 라우트 공통 파라미터 — 대상 판정·외부 조회까지만 하고 실제 쓰기(발송·mail_logs 기록·holidays upsert·notifications INSERT)를 하지 않는다(운영 점검·리허설용) |
| ?date=YYYY-MM-DD | log-reminder 전용 — **판정 대상 일자**만 override한다. 멱등 원장의 축(sent_on)은 override와 무관하게 실행 시각(now())에서 파생된 실행일 그대로다 |
| 응답 | 성공 시 처리 건수 요약 JSON, 실패 시 { code, message } |
| 멱등 | 커서·체크포인트를 두지 않는다. mail_logs·holidays를 멱등 원장으로 삼아 "이미 처리된 대상"을 매 실행마다 다시 계산한다 — maxDuration 초과로 중단돼도 다음 실행이 남은 대상부터 이어서 처리한다 |

## 표면 요약

```json
{ "crons": [
  { "path": "/api/cron/daily-report",  "schedule": "0 8 * * *" },
  { "path": "/api/cron/log-reminder",  "schedule": "0 12 * * *" },
  { "path": "/api/cron/sync-holidays", "schedule": "0 8 * * 0" },
  { "path": "/api/cron/daily-notify",  "schedule": "0 0 * * *" }
]}
```

| # | 계층 | 경로 | 권한 | 페이지네이션 | 스케줄(UTC → KST) | 기능ID |
|:-:|------|------|------|:-----------:|--------------------|--------|
| 1 | **Route Handler** | **GET /api/cron/daily-report** | 크론 시크릿 | — | 0 8 * * * → 매일 17시대 | F-MAIL-01·06 |
| 2 | **Route Handler** | **GET /api/cron/log-reminder** | 크론 시크릿 | — | 0 12 * * * → 매일 21시대 | F-MAIL-01 |
| 3 | **Route Handler** | **GET /api/cron/sync-holidays** | 크론 시크릿 | — | 0 8 * * 0 → 일요일 17시대 | — |
| 4 | **Route Handler** | **GET /api/cron/daily-notify** | 크론 시크릿 | — | 0 0 * * * → 매일 09시대 | F-NTF-13 |

- 표면 4개 전부 Route Handler다. 조회·변이·RPC 표면은 없다. 앱 전체 Route Handler **17본** 중 이 4본이 크론 축이다.
- **스케줄 대조 결과(2026-08-02)**: vercel.json의 crons 배열 4건과 각 라우트 첫 줄 주석의 KST 해석이 전건 일치한다. vercel.json에는 crons 외에 함수 설정(functions) 항목이 없고, 실행 시간 상한은 각 라우트의 maxDuration 300이 담당한다.
- daily-report·log-reminder는 mail_settings의 토글(F-MAIL-01)이 대상 선정을 결정하고, daily-report의 본문 구성은 [10_mail.md](./10_mail.md)의 온디맨드 경로와 computeReport를 공유한다(F-MAIL-06). log-reminder 자체의 리마인더 본문 구성에는 별도 기능ID가 없다.
- sync-holidays는 사용자 대면 기능이 아니라 다른 도메인의 데이터 공급원이라 기능ID를 두지 않는다 — 소비처(효율 분모·리마인더 판정·휴가·공휴일 표시)의 기능ID로 추적한다.

## 상세

### 1. GET /api/cron/daily-report — 정기 리포트 발송 (Route Handler · F-MAIL-01·06)

**응답 (200)**

```json
{ "sent": 12, "skipped": 3, "failed": 0, "date": "2026-07-29" }
```

quota_exceeded가 true일 때만 추가로 실린다.

| 항목 | 내용 |
|------|------|
| 대상 선정 | mail_settings.receive_enabled = true AND daily_report_enabled = true인 사용자 전원 |
| 조회 | service role이 user_id를 명시 필터해 읽는다 — RLS가 걸어 주던 소유자 스코프를 코드가 직접 진다 |
| 멱등 | (user_id, kind='DAILY_REPORT', sent_on = 수신자 시간대 오늘) 이력이 있으면 skip |
| 기록 0건 | loggedSlots === 0이면 이력을 남기지 않고 조용히 skip — 그날 늦게 기록이 생기면 다음 실행이 다시 대상으로 잡는다 |
| 상한 | 전역 합산(kind 무관, KST 자정 고정 500/일)을 루프 안에서 **증분 관리**한다(globalSent += 1) — 매번 재조회하면 대상자 수만큼 왕복이 늘고, 같은 실행 안의 발송이 반영되지 않으면 상한을 넘겨 보낼 수 있다. 도달하면 남은 대상은 skip + quota_exceeded: true |
| 본문 | computeReport로 결정론적 산출(총 기록 시간·기록률·카테고리 분포·타임라인·완료 태스크). **저장된 AI 요약을 참조하지 않는다** — 크론이 LLM을 호출하지 않는다 |
| 이력 | mail_logs에 DAILY_REPORT로 기록(성공·실패 모두, sendAndLog 공유 유틸) |

- 발송 모듈(sendAndLog·countGlobalSentToday·resolveFrom)은 온디맨드 발송([10_mail.md](./10_mail.md))과 공유한다 — 두 경로가 다른 본문을 그리면 사용자가 그것을 오류로 읽는다.

### 2. GET /api/cron/log-reminder — 미기록 리마인더 (Route Handler · F-MAIL-01)

**응답 (200)**

```json
{ "reminded": 5, "skipped": 18, "failed": 0, "date": "2026-07-29" }
```

dry=1이면 dry: true와 판정 내역 detail[]이 함께 실린다. quota_exceeded는 상한 도달 시에만 추가된다.

| 항목 | 내용 |
|------|------|
| 대상 선정 | mail_settings.receive_enabled = true AND reminder_enabled = true이고, 그날 근무 window에 **미기록 슬롯이 있는** 사용자 |
| **판정 정본 복제** | 효율 분모(private.calc_efficiency_core)와 같은 규칙을 lib/work-slots.ts가 복제해 쓴다 — calc_efficiency는 **대상 지정 인자가 없어** 대상이 auth.uid() 고정인데 크론에는 세션이 없고, calc_efficiency_core는 authenticated에서 execute가 revoke돼 있다. 그래서 판정 로직을 크론이 자체 구현하며, 분모 규칙이 개정되면 **같은 변경 단위에서 work-slots.ts를 함께 갱신해야 한다** |
| 당일 판정 상한 | 미래 일자는 0(도래한 슬롯 없음), 오늘은 현재 시각까지, 지난 날짜는 상한 없음(그 날은 이미 전부 도래) — 아직 도래하지 않은 슬롯은 "미기록"이 아니다 |
| 출근 여부 | **판정에 쓰지 않는다** — 근태 도메인이 없어 미출근일 개념 자체가 없다 |
| 기록 슬롯 판정 | 분모와 같은 기준이다 — skipped=false AND 항목 1개 이상(항목 존재 확인용으로 work_log_entries를 조인) |
| 멱등 | (user_id, kind='REMINDER', sent_on = **실행일**(수신자 시간대, now() 파생)) 이력이 있으면 skip. ?date override는 판정 대상 일자만 바꾸고 이 멱등 축은 우회하지 못한다 |
| 인앱 알림 | **만들지 않는다.** 리마인더는 메일 단일 채널이다. 코드 주석은 "notifications 도메인이 범위 밖이라 테이블 자체가 없다"고 사유를 적지만 그 서술은 낡았다 — notifications 테이블은 존재한다([16_notifications.md](./16_notifications.md)). 크론형 인앱 알림은 별도 라우트 daily-notify(#4)가 담당한다 |
| 이력 | mail_logs에 REMINDER로 기록(성공·실패 모두) |
| dry 내역 | detail[]에 {user_id, email, date, total_slots, logged_slots, missing_slots, decision}을 채운다. decision 값은 no_eligible_slots · no_gap · already_sent_today · no_recipient · quota_exceeded · would_remind · work_logs_query_failed · mail_logs_query_failed 8종이며, 분모 정본과 SQL로 대조하는 용도다 |

- **daily_report_enabled는 보지 않는다** — 정기 리포트와는 별개 토글·별개 종류다.

### 3. GET /api/cron/sync-holidays — 공휴일 동기화 (Route Handler · 기능ID —)

**응답 (200)**

```json
{
  "synced": 31, "inserted": 2, "updated": 1, "unchanged": 28,
  "inserted_or_updated": 3, "year_range": ["2026", "2027"],
  "source": "NAGER", "date": "2026-07-29"
}
```

| 항목 | 내용 |
|------|------|
| 대상 연도 | **KST 기준** 당해 + 익년(±59분 실행 창·UTC 스케줄 때문에 연말에 서버 UTC 연도와 KST 연도가 갈릴 수 있다) |
| 원천 | 1순위 공공데이터포털 특일정보(HOLIDAY_API_KEY가 있을 때만) · 2순위 Nager.Date(키 불요 폴백) — 어느 경로든 { holiday_date, name } 스키마로 정규화 |
| 권한 근거 | holidays에는 **사용자 세션 쓰기 정책이 없다** — 기록은 service role만 가능하다 |
| 멱등 | ON CONFLICT (holiday_date) — **충돌 키가 날짜 단독**이다. 배치 안 중복은 **먼저 온 것을 남긴다**(Map.set이 나중 값을 덮지 않도록 이미 있는 키는 건너뜀) |
| 삭제 없음 | source = COMPANY(창립기념일)·MANUAL 행은 API 결과에 없어도 지우지 않는다. 다만 날짜가 겹치면 이 크론이 그 행을 source = API로 덮어쓴다(키가 날짜 단독이라) |
| 집계 방식 | 쓰기 전 스냅샷과 대조해 inserted·updated·unchanged를 실제로 센다. dry=1일 때도 스냅샷을 조회한다 — "지금 돌리면 몇 건 바뀌는지"가 dry의 쓸모다 |
| 응답 파싱 방어 | 특일정보는 단건=객체·다건=배열·0건=빈 문자열로 오므로 정규화하고, isHoliday !== 'Y' 제외·locdate 8자리 검증·이름 50자 절단(holidays_name_len_chk) |

- **익년까지 미리 채우는 이유**: 연말·연초에 간트·타임시트·리마인더 판정이 공백 없이 동작하려면 다음 해 공휴일이 미리 있어야 한다.
- 실패해도 다른 두 크론에는 영향이 없다(분리 등록의 이점). holidays가 비면 공휴일이 근무일로 계산돼 기록률이 구조적으로 낮게 나오지만, 다음 주기가 수렴시킨다.

### 4. GET /api/cron/daily-notify — 크론형 알림 4종 (Route Handler · F-NTF-13)

**응답 (200)**

```json
{ "dueSoon": 3, "teamDigest": 5, "inviteExpiring": 0, "mailFailed": 0, "dry": false }
```

네 값은 **실제 INSERT된 건수**이고 dry=1이면 대상 건수(INSERT 없음)다.

| 항목 | 내용 |
|------|------|
| 발화 경로 | **service role 직접 INSERT**다. notifications에는 INSERT 정책이 없고 private.push_notification은 authenticated에서 revoke돼 있어, 세션 없는 크론이 쓸 수 있는 경로가 이것뿐이다(POST /api/admin/reactivate의 ACCOUNT_REACTIVATED 선례 — 같은 컬럼 계약을 쓴다) |
| 멱등 | mail_logs 방식(sent_on 원장)이 아니라 **notifications의 부분 유니크**(user_id, dedupe_key WHERE read_at IS NULL)가 진다 — 같은 날 재실행돼도 **안 읽은** 알림은 다시 쌓이지 않고, 유니크 충돌(23505)은 건별로 무시하며 계속 진행한다. 읽은 뒤에는 다음 실행이 새 알림을 만든다(읽음 = 재알림 동의로 본다) |
| 중복 키 규약 | due-soon:{task_id} · digest:{YYYY-MM-DD} · invite-exp:{YYYY-MM-DD} · mail-fail:{YYYY-MM-DD}. 마감 임박만 태스크 단위이고 나머지 셋은 일자 단위 요약이라 하루 1건이다 |
| ① 마감 임박 | tasks에서 status ≠ DONE AND due_at ∈ (now, now+24h)를 뽑아 **담당자**에게 1건씩. task_id를 실어 태스크 딥링크(/board?task=…)가 되며 **크론 4종 중 유일한 스누즈 가능 kind**다(TASK_DUE_SOON) |
| ② 팀 다이제스트 | 팀별 LEADER에게 그 팀의, admin 전원에게 전사의 (미완료 · 마감 초과 · 최근 24시간 완료) 집계를 보낸다. **세 값이 모두 0인 수신 단위는 스킵**한다 — 내용 없는 다이제스트는 소음이다. 링크는 /team |
| ③ 초대 만료 | **auth 스키마는 PostgREST로 못 읽는다** — GoTrue admin API(auth.admin.listUsers · 1쪽 200건)로 훑어 invited_at < now-24h이면서 미확인인 계정을 골라 admin에게 요약 1건(상위 3명 + "외 N명"). 조직 규모(수십 명)에서 1쪽이면 충분하고 초과분은 다음 실행이 본다. 링크는 /admin/users |
| ④ 발송 실패 | mail_logs에서 success = false AND created_at > now-24h를 head 카운트로 세어 0이 아닐 때만 admin에게 요약 1건. 링크는 /settings |
| 수신자 판정 | admin은 profiles.is_admin, 팀 리더는 team_members.role = 'LEADER'다 — RLS를 우회하는 service role이므로 판정을 코드가 직접 진다 |
| 실행 순서 | 네 종의 대상 선정은 Promise.all로 병렬, INSERT는 종별 순차다. 한 건의 INSERT 실패(23505 외)는 로그만 남기고 다음 건으로 넘어간다 — 한 건이 전체 실행을 죽이지 않는다 |

- **메일을 보내지 않는다** — 인앱 알림 단일 채널이며 mail_logs를 읽기만 한다(④). 그래서 전역 500건/일 메일 상한과 무관하다.
- **검증 상태(2026-08-02)**: 대상 선정 질의를 SQL로 재현해 동형 검증까지 수행했다(due_soon 0건 · digest 대상 존재(미완료 8 · 마감 초과 5 · 최근 완료 7) · invite 0 · mail_fail 0 · admin 2명 · 리더 3명). **실INSERT·스케줄 트리거는 로컬 service role 키 부재로 미검증**이며 배포 환경 동작을 전제한다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| cron.unauthorized | 503(CRON_SECRET 미설정) / 401(Bearer 불일치) | 네 라우트 공통 인증 실패 |
| common.validation_failed | 400 | log-reminder의 date 파라미터가 YYYY-MM-DD 형식이 아님 |
| common.unknown | 500 | 대상·프로필 조회 실패, 외부 공휴일 API 실패, 그 밖의 미분류 실행 실패 |

## 연동 테이블

| 테이블 | 크론 | 용도 |
|--------|------|------|
| **holidays** | sync-holidays | 당해·익년 공휴일 upsert(쓰기 정책 없음 — service role 전용) |
| **mail_settings** | daily-report · log-reminder | 대상 선정(receive_enabled AND 종류별 토글) |
| **mail_logs** | daily-report · log-reminder | 발송 이력·멱등 원장·전역 합산 상한 판정(service role 쓰기) |
| **profiles** | 메일 2종 · **daily-notify** | 메일 2종은 수신자 이메일·표시명·timezone·work_start/end, daily-notify는 is_admin 수신자 판정 |
| **mail_logs**(읽기) | **daily-notify** | 최근 24시간 발송 실패 건수 집계(④ — 쓰기는 하지 않는다) |
| **daily_work_schedules** | log-reminder | 그날 근무 window 1순위 소스 |
| **notification_settings** | log-reminder | exclusions·exclude_weekends — 판정 제외 축 |
| **leaves** | log-reminder | 휴가 제외(FULL 전일 · HALF 반일) |
| **work_logs** · **work_log_entries** | 메일 2종 | 기록 슬롯·항목(기록률·타임라인·카테고리 분포, 리마인더는 존재 확인용) |
| **categories** | daily-report | 카테고리 이름·색 |
| **tasks** | daily-report · **daily-notify** | daily-report는 기간 내 완료 태스크, daily-notify는 마감 임박(①)·다이제스트 집계(②) |
| **notifications** | **daily-notify** | 크론형 알림 4종 INSERT(정책 없음 — service role 전용 · 부분 유니크가 미읽음 중복 차단) |
| **teams** · **team_members** | **daily-notify** | 팀 다이제스트 수신자(LEADER) 판정 |
| **auth.users**(GoTrue admin API) | **daily-notify** | 초대 만료 판정 — PostgREST로 못 읽어 listUsers로 훑는다 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-MAIL-01 | #1 · #2 | SET-MAIN(정기 발송·리마인더 토글) |
| F-MAIL-06 | #1 | SET-MAIN(리포트 내용 구성 — 온디맨드와 공유) |
| F-LOG-17(휴가·공휴일 슬롯 표시의 데이터 공급) | #3 | LOG-DAY |
| F-EFF-03(효율 분모의 공휴일 제외 축 공급) | #3 | EFF-STATS |
| F-NTF-13(크론형 알림 4종) | #4 | NOTIF-LIST |

- 공휴일 동기화 자체에는 기능 ID를 부여하지 않는다 — 사용자 대면 기능이 아니라 다른 기능의 데이터 공급 경로이며, 소비처 기능 ID로 추적한다.

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 온디맨드 발송·설정 토글·상한 → [10_mail.md](./10_mail.md)
- 효율 분모 정본(리마인더가 복제하는 규칙의 원본) → [08_efficiency.md](./08_efficiency.md)
- 휴가·공휴일 조회 → [14_leaves.md](./14_leaves.md)
- 정기작업 기능 정본 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
- 크론형 알림 kind·수신자 정본 → [../02_features/15_notifications.md](../02_features/15_notifications.md) · [16_notifications.md](./16_notifications.md)
- 공휴일 스키마·크론 개요 → [../05_database/11_calendar.md](../05_database/11_calendar.md)
- 시크릿 취급 → [../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)
