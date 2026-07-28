# DayLog 알림(Notification) + 스누즈 설계

작성 2026-07-28 · 근거: 3원 실측 분석(라이브 DB Supabase MCP 조회 / `daylog/src` 앱 코드 전수 / `docs`·RLS SQL 대조)
상태: **구현 라운드 1 완료(2026-07-28)** — 트리거·RPC 기반 18종(kind) + 알림센터(`/notifications`)·네비 배지·서버 영속 스누즈·realtime 토스트 구현, 실브라우저+DB 행 대조 검증 완료(마이그레이션 0600~0602). **잔여**: 크론형(NTF-DUE·다이제스트·TSDUE·INV·MAILF)·설정 activity_prefs·메일 병행·보존 정리 크론·docs 채번(§9-2). 구현 계약 정본: `.omc/handoffs/notifications_contract.md`(계약이 이 문서와 어긋나면 계약 우선 — 팝오버 대신 네비 메뉴, `/board/todo`→`/board` 등).

---

## 0. 요약

- 알림 도메인은 **신규 설계다.** `notifications` 계열 테이블·화면·구독은 코드 어디에도 없다(`src/lib/cron/log-reminder.ts:13` 주석이 직접 증언). 존재하는 것은 ① `notification_settings`(30분 슬롯 리마인더 **설정** 전용) ② 메일 크론 2종(일일 리포트·미기록 리마인더) ③ realtime 채널 규약에 예약된 `notifications:{userId}` 이름(`src/lib/realtime/channel.ts:14`)뿐이다.
- 설계 축은 **이벤트 알림**(태스크 배정·이슈·타임시트 확정 등, 인앱 + realtime)이며, 기존 30분 슬롯 기록 루프(수동 전용, 2026-07-22 결정)는 건드리지 않는다.
- **스누즈는 2종으로 분리**한다: 기존 슬롯 기록 스누즈(클라 타이머·비영속, REQ-QUICK-06 유지)와 신설 **알림 스누즈**(`notifications.snooze_until` 서버 영속·디바이스 간 동기화). 후자는 효율 분모와 무관하므로 비영속 결정의 근거("스누즈 영속 시 분모 판정이 흐려진다")와 충돌하지 않는다.
- 발화 경로는 3종: **A.** DB definer 트리거(즉시성 이벤트 — `task_activities`가 이미 kind 9종의 append-only 이벤트 스트림이라 훅 1개로 태스크 도메인 대부분을 커버) **B.** Vercel 크론(스케줄형 — pg_cron 미설치·시 단위 창 제약 준수) **C.** definer RPC/Route Handler(인수인계·온보딩 등 Auth 경유 이벤트).

---

## 1. 실측 현황 (설계 전제)

### 1.1 있는 것 / 없는 것

| 구분 | 항목 | 실측 근거 |
|---|---|---|
| 없음 | `notifications` 테이블·알림 목록 화면·알림 realtime 구독 | 라이브 22테이블 전수 조회 · `keys.ts:8`·`log-reminder.ts:13` 주석 |
| 없음 | pg_cron·pg_net·http 확장, Edge Function, Web Push(SW/VAPID) | `list_extensions`·`list_edge_functions` 실측(전부 0) |
| 있음 | `notification_settings` — enabled·interval(30/60)·exclusions·snooze_minutes(1~30, 기본 5)·exclude_weekends | `0010_profiles_settings.sql:62-75`, 라이브 6행 |
| 있음 | `task_activities` — kind 9종(CREATED/STATUS_CHANGED/ASSIGNED/DUE_DATE_CHANGED/ESTIMATE_CHANGED/DIFFICULTY_CHANGED/ISSUE_REPORTED/ISSUE_RESOLVED/PROMOTED_FROM_ISSUE), definer 트리거가 유일 기록 경로 | 라이브 트리거·enum 실측 |
| 있음 | 메일 파이프라인 — nodemailer+네이버 SMTP, 개인 5/전역 500건·일 상한(`claim_mail_send`), `mail_logs` 멱등 원장 | `mailer.ts`·`0530_rpc_ops.sql` |
| 있음 | Vercel 크론 3종 — daily-report(KST 17시대)·log-reminder(KST 21시대)·sync-holidays(주 1회) | `daylog/vercel.json` 실측 |
| 있음 | realtime 코어 훅(refCount·구독 순서 계약) + `notifications:{userId}` 채널명 예약 | `channel.ts:14,90` |

### 1.2 설계를 구속하는 제약 6가지

1. **크론은 시(hour) 단위 창·UTC 고정** — 분 단위 발화 불가(docs/06_api/11_cron_jobs.md). 스케줄형 알림은 일 1~2회 집약형으로만 설계한다.
2. **RLS 가시성 누수 금지** — 알림은 수신자가 RLS로 SELECT 가능한 자원만 가리켜야 한다. 특히 **업무기록 memo는 어떤 역할에도 행 단위 비공개**(팀장·admin 포함), 팀 집계는 감사 로그가 남는 definer 함수 3종 경유만 허용.
3. **`exclusions`·`exclude_weekends`는 효율 분모의 유일한 제외 경로를 겸한다**(0010 주석) — 신설 알림의 억제 축(방해 금지 등)에 이 컬럼을 재사용하면 알림 설정이 효율 점수를 왜곡한다. **반드시 별도 축**으로 둔다.
4. **enum 봉인 관례** — 미확정 축은 enum으로 굳히지 않는다(`0002_enums.sql` 헤더, `ai_usage_logs.kind`=text 선례). 알림 kind는 text + CHECK.
5. **realtime publication은 `tasks` 1개뿐**이고 해당 마이그레이션(`1000_*`)이 리포지토리에 없다 — 알림 테이블 추가 전에 형상 복원 필요.
6. **profiles 가시성 사각** — MEMBER는 본인+같은팀 profiles만 읽는다. 팀 미소속 admin이 행위자인 알림에 실명을 실으면 정상 경로로 조회 불가한 이름이 노출된다 → 행위자 표기 규칙 필요(§2-P6).

### 1.3 역할 체계 (알림 수신자 판정의 기반)

| 역할 | 판정 정본 | 열람 범위 요지 |
|---|---|---|
| ADMIN | `profiles.is_admin`(전역, 팀 소속 의무 없음) | tasks·timesheets·leaves·profiles 전사. **work_logs 행 단위는 admin도 불가** |
| LEADER | `team_members.role`(팀별) — 한 사람이 팀마다 다른 역할 가능 | 본인 + 리딩 팀 담당자 자원(tasks·issues·leaves·schedules). 타임시트는 본인 것만 |
| MEMBER | `team_members.role` | 본인 자원 + 같은 팀 profiles/teams |

포함관계 ADMIN⊃LEADER는 `private.is_my_member()` 한 곳에서 구현된다(admin이면 전역 true). 알림 수신자 판정식도 이 헬퍼 체계를 재사용한다.

---

## 2. 설계 원칙

- **P1 가시성 상속**: 알림 수신자 = 원본 자원의 SELECT 가능자 부분집합. 트리거 발화 시점에 판정한다(화면 403 여부가 아니라 RLS가 기준).
- **P2 본문 최소화**: 알림 행에는 제목·1줄 스냅샷·딥링크만 담는다. 업무기록 memo·AI 요약 텍스트는 어떤 알림에도 싣지 않는다(제약 2). 댓글·이슈처럼 수신자 전원이 원문을 SELECT 가능한 자원만 앞 50자 미리보기 허용.
- **P3 자기 행위 무알림**: actor == 수신자면 발송하지 않는다. 비활성(ban) 계정에도 발송하지 않는다.
- **P4 집약(코얼레싱)**: 같은 (수신자, kind, 대상)의 **미읽음** 알림은 새 행을 만들지 않고 기존 행을 갱신한다(`dedupe_key` 부분 UNIQUE). 기간 휴가는 등록 액션당 1건(기확정 이월 결정). 크론형은 건별이 아니라 "N건" 집약형.
- **P5 채널 계층**: 인앱(+realtime)이 기본. 메일은 "중요 + 즉시성 낮음"에만 병행(전역 500건/일 상한을 리포트·리마인더와 공유하므로 보수적으로), `mail_settings.receive_enabled` OFF가 최상위 우선(REQ-MAIL-09 준용). 브라우저 Notification API는 보조 수단이며 전제 조건이 아니다(REQ-QUICK-04 준용).
- **P6 행위자 표기 규칙**: 발화 시점에 `shares_team(actor, 수신자)` 또는 수신자가 admin이면 실명 스냅샷, 아니면 역할 라벨("관리자")로 기록한다 — profiles 가시성 사각(제약 6) 봉합.

---

## 3. 알림 카탈로그 — 트리거 · 수신자 · 내용(형식)

표기: **채널** 앱=인앱(벨·목록·realtime) / 메=메일 병행(수신자 opt-in) / 브=브라우저 알림(포그라운드 보조) · **스누즈** O=가능(행동 요구형) / —=불가(정보성) · **P**=구현 우선순위
내용 형식 공통 규약: 제목 ≤ 40자 · 본문 1줄 · 자원명은 『』 · 시각은 수신자 timezone · `{actor}`는 P6 규칙 적용.

### 3.1 공통 — 업무 수행자 축 (전 역할, "담당자·보고자"로서 수신)

리더·admin도 자기 담당 태스크에 대해서는 이 축의 알림을 받는다.

| ID | 트리거(감지 지점) | 발송 조건 | 수신자 | 내용 형식 (제목 / 본문) | 딥링크 | 채널 | 스누즈 | P |
|---|---|---|---|---|---|---|---|---|
| NTF-TASK-01 배정 | `task_activities` INSERT, kind=CREATED(담당≠actor)·ASSIGNED(to=수신자)·PROMOTED_FROM_ISSUE — 생성 경로: `createTask`·`reassign_task`·`promote_issue_to_task`·`add_subtask` | actor ≠ 신규 담당자 | 신규 담당자 | "새 업무가 배정되었습니다" / "{actor} · 『{task}』 · 마감 {due\|미정} · {priority}" | `/board?task={id}` | 앱·메·브 | O | P0 |
| NTF-TASK-02 담당 이관(구 담당) | 〃 kind=ASSIGNED, from=수신자 | 재배정 발생 시 | 기존 담당자 | "담당 업무가 이관되었습니다" / "『{task}』 → {to_name}" | `/board?task={id}` | 앱 | — | P2 |
| NTF-TASK-03 기한 변경 | 〃 kind=DUE_DATE_CHANGED | actor ≠ 담당자 | 담당자 | "업무 마감일이 변경되었습니다" / "『{task}』 {from} → {to}" | `/board?task={id}` | 앱 | O | P1 |
| NTF-TASK-04 상태 강제 전이 | 〃 kind=STATUS_CHANGED | actor ≠ 담당자(리더가 팀원 태스크 상태 변경) | 담당자 | "업무 상태가 변경되었습니다" / "『{task}』 {from} → {to} · {actor}" | `/board?task={id}` | 앱 | — | P2 |
| NTF-ISSUE-01 이슈 보고 | 〃 kind=ISSUE_REPORTED (`createTaskIssue`) | actor ≠ 담당자 | ① 태스크 담당자 ② 관할 리더(actor·담당자 제외) | "이슈가 보고되었습니다" / "『{task}』 {actor}: {이슈 내용 앞 50자}" | `/board?task={id}` | 앱·메·브 | O | P0 |
| NTF-ISSUE-02 이슈 해결 | 〃 kind=ISSUE_RESOLVED (`resolveTaskIssue`) | 해결자 ≠ 보고자 | 이슈 보고자 | "보고하신 이슈가 해결되었습니다" / "『{task}』 {resolution 앞 50자}" | `/board?task={id}` | 앱 | — | P1 |
| NTF-CMT-01 새 댓글 | `task_comments` AFTER INSERT **트리거 신설**(현재 트리거 0개) | 작성자 제외 | 태스크 담당자 + 같은 스레드 선행 댓글 작성자(중복 제거) | "새 댓글이 달렸습니다" / "『{task}』 {actor}: {내용 앞 50자}" — 미읽음 코얼레싱 시 "새 댓글 {n}건" | `/board?task={id}` | 앱 | — | P1 |
| NTF-ATT-01 첨부 등록 | `task_attachments` AFTER INSERT **트리거 신설** | uploader ≠ 담당자 | 담당자 | "파일이 첨부되었습니다" / "『{task}』 {file_name}" | `/board?task={id}` | 앱 | — | P2 |
| NTF-DUE-01 마감 임박 | **크론**(아침 1회, 시 단위 창) — due_date가 오늘·내일인 미완료 태스크 집계 | 대상 태스크 ≥ 1건, 일 1회 멱등 | 담당자별 | "마감 임박 업무 {n}건" / "오늘 {n1}건 · 내일 {n2}건" | `/board/todo` | 앱·브 | O | P1 |
| NTF-DUE-02 마감 초과 | 〃 — due_date < 오늘 & 미완료 | 〃 | ① 담당자 ② 관할 리더(팀 집계형) | 담당자: "마감 지난 업무 {n}건" · 리더: "팀 마감 초과 {n}건" / "{이름: k건, …}" | `/board/todo` · 리더 `/team` | 앱 | O | P1 |

### 3.2 MEMBER 축 — 계정·개인 관리의 대상자로서 수신

| ID | 트리거(감지 지점) | 발송 조건 | 수신자 | 내용 형식 (제목 / 본문) | 딥링크 | 채널 | 스누즈 | P |
|---|---|---|---|---|---|---|---|---|
| NTF-TS-01 타임시트 확정 | `timesheets` AFTER INSERT **트리거 신설** (`create_timesheet` RPC 경유 생성) | 항상(확정=생성 1단계) — 동일 대상·기간 supersede 행 존재 시 "재확정" 라벨 | 확정 대상자(target_user) | "타임시트가 확정되었습니다" / "{period_start}~{period_end} · {actor} · {재확정 여부}" | `/settings`(내 타임시트 섹션) | 앱·메 | O | P0 |
| NTF-TEAM-01 팀 배정 | `assignTeamMember`(team_members INSERT 트리거 or 후처리) | actor ≠ 대상 | 배정된 사용자 | "팀에 배정되었습니다" / "『{team}』 · 역할 {LEADER\|MEMBER}" | `/dashboard` | 앱 | — | P0 |
| NTF-TEAM-02 팀 제명 | `removeTeamMember` | 〃 | 제명된 사용자 | "팀 배정이 해제되었습니다" / "『{team}』" | `/dashboard` | 앱 | — | P1 |
| NTF-ROLE-01 역할 변경 | `updateMemberRole`(team_members UPDATE 트리거) | 〃 | 대상자 | "팀 역할이 변경되었습니다" / "『{team}』 {from} → {to}" | `/dashboard` | 앱 | — | P0 |
| NTF-HND-01 업무 인수 | `handover_user` RPC(definer) **내부에서 직접 INSERT** | 이관 건수 ≥ 1 | 인계받는 사용자 | "업무 {n}건을 인계받았습니다" / "{from_name} → 나 · 미완료 {n}건" | `/board/todo` | 앱·메 | O | P1 |
| NTF-PRF-01 근무 기준 변경 | `updateMemberProfile` | actor ≠ 대상, work_start/end 변경 시만 | 대상자 | "근무 시간 기준이 변경되었습니다" / "{start}~{end} · 효율 분모에 반영됨" | `/settings` | 앱 | — | P2 |
| NTF-LOG-01 미기록 리마인더(인앱) | 기존 크론 `log-reminder`(KST 21시대) **확장** — 메일 판정 로직(분모 정본·미도래 슬롯 제외) 재사용 | `notification_settings.enabled` + 미기록 슬롯 ≥ 1, 일 1건 멱등 | 본인 | "오늘 미기록 슬롯 {n}개" / "기록률 {x}% · 지금 채우기" | `/timetable` | 앱·메(기존)·브 | O | P1 |
| NTF-ACC-01 계정 재활성화 | `reactivateUser` Route Handler(service role INSERT) | — | 대상자(재로그인 후 확인) | "계정이 다시 활성화되었습니다" / "문의: 관리자" | `/dashboard` | 앱 | — | P2 |

> 비활성화(ban) 통지는 인앱 무의미(로그인 불가) — 메일로만 검토(P3, 이번 범위 밖).

### 3.3 LEADER 축 — 팀 관리자로서 수신

수신자 판정식(공통): 대상자의 소속 팀에서 `team_members.role='LEADER'`인 전원 − actor − 대상자. 겸직 리더(admin이 리더인 경우)는 리더 자격으로 수신.

| ID | 트리거(감지 지점) | 발송 조건 | 수신자 | 내용 형식 (제목 / 본문) | 딥링크 | 채널 | 스누즈 | P |
|---|---|---|---|---|---|---|---|---|
| NTF-LV-01 팀원 휴가 등록 | `setLeave`(leaves upsert — **등록 액션당 1건 집약**, 기간 n일도 1건) | 등록자 소속 팀 존재 | 관할 팀 리더 전원 | "팀원 휴가가 등록되었습니다" / "{name} · {start}~{end} · {종일\|오전\|오후}" | `/team?member={userId}` | 앱 | — | P0 |
| NTF-LV-02 팀원 휴가 취소 | `deleteLeave` | 〃 | 〃 | "팀원 휴가가 취소되었습니다" / "{name} · {date}" | `/team?member={userId}` | 앱 | — | P1 |
| NTF-ISSUE-01(리더 축) | §3.1 NTF-ISSUE-01의 ② — 관할 리더 수신 | 보고자·담당자가 리더 아닌 경우 | 관할 리더 | "팀 업무에 이슈 발생" / "『{task}』 담당 {name} · {actor} 보고" | `/board?task={id}` | 앱 | O | P0 |
| NTF-ONB-01 팀원 온보딩 완료 | `complete_onboarding` RPC **후처리 INSERT** | 신규 인원이 리더 팀 소속 | 관할 리더 | "새 팀원이 합류했습니다" / "{name} · 『{team}』 온보딩 완료" | `/team?member={userId}` | 앱 | — | P1 |
| NTF-TEAM-03 팀 편입 통지 | `assignTeamMember`(NTF-TEAM-01과 동일 이벤트, 수신 축 분리) | 배정 팀의 리더들 | 해당 팀 리더 | "팀원이 배정되었습니다" / "{name} · 『{team}』 {role}" | `/team?member={userId}` | 앱 | — | P1 |
| NTF-DUE-02(리더 축) | §3.1 NTF-DUE-02의 ② — 팀 마감 초과 집계 | 초과 태스크 ≥ 1 | 관할 리더 | "팀 마감 초과 {n}건" / "{이름: k건, …}" | `/team` | 앱 | O | P1 |
| NTF-DIG-01 팀 기록 다이제스트 | **크론**(아침 1회) — 전일 미기록 슬롯 보유 팀원 **수치 집계**(definer 집계 경유, memo 비노출) | 대상 팀원 ≥ 1 · **기본 OFF(설정 opt-in)** | 관할 리더 | "어제 미기록 팀원 {n}명" / "기록률 {x}% · 팀 화면에서 확인" | `/team` | 앱 | — | P2 |
| NTF-DIG-02 팀 완료 다이제스트 | 〃 — 전일 DONE 전환 건수 집계 | 〃 · 기본 OFF | 관할 리더 | "어제 팀 완료 {n}건" / "{이름: k건, …}" | `/board` | 앱 | — | P2 |

> 실시간 "팀원 태스크 DONE" 건별 알림은 **채택하지 않는다**(노이즈 — 일일 다이제스트로 대체). 실시간 팀 보드 갱신은 기존 `team-tasks:{teamId}` 구독이 이미 담당.

### 3.4 ADMIN 축 — 조직 관리자로서 수신

수신자 판정식: `profiles.is_admin = true` 전원 − actor.

| ID | 트리거(감지 지점) | 발송 조건 | 수신자 | 내용 형식 (제목 / 본문) | 딥링크 | 채널 | 스누즈 | P |
|---|---|---|---|---|---|---|---|---|
| NTF-ONB-02 온보딩 완료(admin 축) | `complete_onboarding` RPC 후처리(NTF-ONB-01과 동일 이벤트) | — | admin 전원 | "발급 계정이 활성화되었습니다" / "{name}({email}) · 『{team}』 {role}" | `/admin/users` | 앱 | — | P1 |
| NTF-TSDUE-01 타임시트 확정 리마인드 | **크론**(매월 1일 아침, 시 단위 창) — 전월 확정본 없는 재직자 집계 | 미확정 대상 ≥ 1 | admin 전원 | "{전월} 타임시트 미확정 {n}명" / "{이름, …} · 확정하러 가기" | `/timesheet` | 앱·메 | O | P1 |
| NTF-INV-01 초대 만료 | **크론**(일 1회) — Supabase Auth admin API로 미수락 초대의 만료 판정 | 만료 발생 시, 초대별 1건 멱등 | 초대 발급 admin(불명 시 admin 전원) | "초대가 수락 없이 만료되었습니다" / "{email} · 재발송 하러 가기" | `/admin/users` | 앱 | — | P2 |
| NTF-MAILF-01 크론 발송 실패 | daily-report·log-reminder 실행 결과 후처리 | 실패 ≥ 1건 | admin 전원 | "메일 발송 실패 {n}건" / "{kind} · 상세는 로그 확인" | `/admin/users` | 앱 | — | P2 |
| NTF-DIG-03 전사 다이제스트 | **크론**(아침 1회) — 전일 온보딩·이슈 OPEN 잔존·마감 초과 전사 수치 | 기본 OFF(opt-in) | admin 전원 | "DayLog 일일 요약" / "이슈 미해결 {a} · 마감 초과 {b} · 신규 합류 {c}" | `/dashboard` | 앱 | — | P2 |

### 3.5 발송 억제 규칙 (노이즈 제어)

1. **자기 행위 무알림**(P3) — 모든 트리거의 첫 가드.
2. **코얼레싱** — `dedupe_key` = `{kind}:{자원id}`(크론형은 `{kind}:{일자}`). 미읽음 동일 키 존재 시 UPDATE(본문·created_at 갱신, 건수 증가)로 대체. 부분 UNIQUE `(user_id, dedupe_key) WHERE read_at IS NULL`이 원자성 보장.
3. **설정 게이트** — 종류 그룹별 토글(§7)이 OFF면 발화 지점에서 INSERT 생략. 메일 병행은 그룹별 opt-in ∧ `mail_settings.receive_enabled` ∧ 전역 상한 잔여.
4. **크론형 멱등** — mail_logs 패턴 준용: `dedupe_key`에 발송 기준일 포함, 재실행 시 중복 발화 없음.
5. **보존** — 읽음 후 90일 경과 행은 주간 크론에서 hard delete(개별 삭제·읽음 일괄 삭제는 사용자 조작으로 즉시 가능 — 기확정 방향).

---

## 4. 스누즈 설계

### 4.1 두 개의 스누즈 — 반드시 구분

| | ① 슬롯 기록 스누즈 (기존) | ② 알림 스누즈 (신설) |
|---|---|---|
| 대상 | 30분 슬롯 빠른 기록 프롬프트 | 알림 인스턴스(`notifications` 행) |
| 저장 | **비영속** — 클라 타이머 재질의(REQ-QUICK-06, `notification_settings.snooze_minutes`는 지속시간 설정값일 뿐) | **서버 영속** — `notifications.snooze_until timestamptz` |
| 근거 | 영속하면 '나중에'가 사실상 건너뜀과 같아져 효율 분모 판정이 흐려짐 | 이벤트 알림은 분모와 무관 — 영속해야 디바이스 간 동기화·재로그인 후 재부상이 성립 |
| 현행 상태 | 2026-07-22 "수동 전용" 결정으로 자동 루프 자체가 제거됨(§9-①) | 이 문서로 신규 도입 |

②는 ①의 결정을 뒤집는 것이 아니다. 다만 docs에 "스누즈 상태는 저장하지 않는다"(05_database/01_profiles_settings.md:78)가 **알림 도메인 전체를 봉인하는 문장처럼 읽히므로**, 구현 시 "슬롯 기록 루프에 한정"으로 조문을 개정해야 한다.

### 4.2 알림 스누즈 동작 규칙

- **대상**: 카탈로그에서 스누즈=O인 **행동 요구형**만(배정·이슈 보고·기한·마감·타임시트 확정·인수·미기록·확정 리마인드). 정보성 알림은 스누즈 버튼 자체를 렌더하지 않는다.
- **프리셋**: 30분 · 1시간 · 3시간 · **내일 아침**(수신자 `daily_work_schedules.start_time` 폴백 `profiles.work_start`, 수신자 timezone 기준). 자유 입력 없음(단순화).
- **상태 규칙**: 스누즈는 **미읽음을 유지**한 채 벨 배지·기본 목록에서 숨긴다. 읽음 처리된 알림은 스누즈 불가. 반복 스누즈 허용(횟수 제한 없음). 스누즈 중 동일 dedupe_key 이벤트가 재발화하면 스누즈를 해제하고 즉시 재부상(내용 갱신).
- **표시**: 알림 목록에 "스누즈됨 {n}" 접힘 섹션 — 만료 전에도 수동으로 꺼내 볼 수 있다(스누즈 해제 버튼).

### 4.3 재부상 메커니즘 — pg_cron 없이

서버 발화 없이 **조회 시점 필터**로 구현한다(제약 1과 정합):

- 배지 카운트·기본 목록 쿼리: `read_at IS NULL AND (snooze_until IS NULL OR snooze_until <= now())`.
- 클라이언트는 알림 패널 열림·라우트 전환·realtime 수신 시 refetch — 만료된 스누즈는 자연히 미읽음으로 재부상하며, 재부상 항목은 "다시 알림" 라벨을 붙여 상단 정렬.
- 탭을 켜 둔 상태의 재부상 즉시성이 필요하면: 클라이언트가 자기 스누즈 중 가장 이른 `snooze_until`에 맞춘 1개 타이머로 refetch(30초 폴링 금지 — 기존 F-QUICK-01의 폴링 규약과 무관한 가벼운 단일 타이머). 브라우저 알림(권한 허용 시)을 이 시점에 보조 발사.

---

## 5. 데이터 모델 (제안)

### 5.1 `notifications` 테이블 — DDL 스케치

기존 관례 준수: uuid PK(`gen_random_uuid()`) · FK는 auth.users 직접 참조 · 소유 축 cascade/귀속 축 set null · 갱신형이므로 `updated_at` + `set_updated_at` 트리거 부착 · kind는 text(+CHECK).

```sql
create table public.notifications (
  id           uuid        not null default gen_random_uuid(),
  user_id      uuid        not null,              -- 수신자 (소유 축)
  kind         text        not null,              -- 'TASK_ASSIGNED' 등 — enum 금지 관례(0002 헤더)
  actor_id     uuid,                              -- 행위자 (귀속 축, 크론형은 NULL)
  task_id      uuid,                              -- 태스크 축 알림의 원본 참조(정리·재검증용, nullable)
  title        text        not null,
  body         text,                              -- 1줄 스냅샷. memo·요약 텍스트 금지(§2-P2)
  link_path    text        not null,              -- '/board?task={id}' 형식 — 기존 딥링크 규약 재사용
  dedupe_key   text,                              -- 코얼레싱 키(§3.5)
  item_count   smallint    not null default 1,    -- 코얼레싱 누적 건수("새 댓글 N건")
  read_at      timestamptz,
  snooze_until timestamptz,                       -- 알림 스누즈(§4)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint notifications_pkey    primary key (id),
  constraint notifications_user_fk foreign key (user_id)  references auth.users (id) on delete cascade,
  constraint notifications_actor_fk foreign key (actor_id) references auth.users (id) on delete set null,
  constraint notifications_task_fk  foreign key (task_id)  references public.tasks (id) on delete cascade,
  constraint notifications_kind_chk check (kind = upper(kind))
);
create index notifications_user_unread_idx on public.notifications (user_id, created_at desc)
  where read_at is null;
create unique index notifications_dedupe_uidx on public.notifications (user_id, dedupe_key)
  where read_at is null and dedupe_key is not null;
```

### 5.2 RLS — 개인 소유 + 쓰기 제한 혼합형

- `notifications_select`: `user_id = (select auth.uid())` — **본인만.** 리더 확장 없음(알림은 사적 수신함).
- `notifications_update`: 본인. 단 **BEFORE UPDATE 가드 트리거**로 `read_at`·`snooze_until` 외 컬럼 변경 거부(기존 `tasks_column_guard`·`timesheets_supersede_guard` 패턴).
- `notifications_delete`: 본인(개별·읽음 일괄 hard delete).
- **INSERT 정책 없음** — append-only 원장 관례(mail_logs·task_activities와 동일): 기록은 definer 트리거·definer RPC·service role만.

### 5.3 발화 경로 3종

| 경로 | 담당 알림 | 구현 |
|---|---|---|
| **A. DB definer 트리거** | NTF-TASK-01~04 · NTF-ISSUE-01~02 (**`task_activities` AFTER INSERT 1개**로 커버 — kind 9종·actor·from/to가 이미 있음) · NTF-CMT-01 · NTF-ATT-01 · NTF-TS-01 · NTF-TEAM-01~03 · NTF-ROLE-01 · NTF-LV-01~02 (각 테이블 AFTER 트리거 신설) | `public.notify_*()` definer 함수군, `set search_path=''`·스키마 한정 규약 준수. 수신자 판정은 §1.3 헬퍼 로직 인라인(레코드 반환 헬퍼 확장 금지 조항 준수) |
| **B. Vercel 크론** | NTF-DUE-01~02 · NTF-DIG-01~03 · NTF-TSDUE-01 · NTF-INV-01 · NTF-MAILF-01 · NTF-LOG-01(기존 log-reminder 확장) | 신설 `/api/cron/notify-digest`(아침 1회, UTC `0 23 * * *` = KST 08시대) + 기존 크론 2종에 인앱 INSERT 추가. 시 단위 창 전제·일 단위 멱등(dedupe_key) |
| **C. definer RPC / Route Handler** | NTF-HND-01(`handover_user` RPC 내부) · NTF-ONB-01~02(`complete_onboarding` 후처리) · NTF-ACC-01(reactivate Route Handler, service role) | RPC는 함수 본문에 INSERT 추가, Route Handler는 service role 클라이언트로 INSERT |

### 5.4 Realtime

- 선행: 라이브 전용 마이그레이션 `1000_storage_buckets_and_realtime`을 리포지토리에 복원한 뒤 `alter publication supabase_realtime add table public.notifications;` 추가.
- 채널 `notifications:{userId}` — 이미 예약된 이름(`channel.ts:14`). INSERT·UPDATE 이벤트만 신뢰(RLS 적용됨), DELETE는 기존 규약대로 무시하고 refetch.
- 소비: 벨 배지 즉시 갱신 + (권한 허용 시) 브라우저 알림 보조 발사. 신설 훅 `useRealtimeNotifications`는 기존 `useRealtimeChannel` 코어 재사용.

---

## 6. UI 설계 (요지) — 구현 라운드 1에서 확정 변경(사용자 지시 2026-07-28)

- **벨 팝오버 폐기 → 네비게이션 메뉴 항목 "알림"**: NAV_ITEMS "업무" 섹션(대시보드 다음)에 항목 추가, 미읽음 배지(미읽음 ∧ 비스누즈, 99+ 상한, 0이면 미표시). 모바일은 app-topbar 우측 벨 아이콘 → `/notifications`.
- **토스트 분리 원칙**: 기존 토스트는 본인 액션 피드백·에러 전용 유지. 알림센터 알림은 realtime 도착 순간 보조 토스트 1건(제목 + "보기" 액션, 6초)만 띄우고 정본은 알림센터에 영속.
- **알림 목록 전용 화면 `/notifications`**(화면 1본 신설): 미읽음/전체 탭 · 읽음 일괄 처리 · 개별 삭제 · "스누즈됨" 접힘 섹션 · 페이지네이션(기존 목록 규약 준용). 딥링크 규약은 기존 쿼리 동기화 방식(`/board?task={id}` 등) 그대로 재사용.
- **역할 미달 딥링크 방어**: 발화 시점에 수신자 역할을 판정해 접근 가능한 목적지만 기록한다(403 페이지로 보내는 알림 금지 — 예: 타임시트 확정 알림의 MEMBER 딥링크는 `/timesheet`가 아니라 `/settings` 내 타임시트 섹션).

## 7. 설정 확장

- 설정 화면에 **"활동 알림" 섹션 신설**(`SettingsLayout.tsx` SECTIONS에 entry 추가 — 기존 "알림" 섹션은 슬롯 리마인더 전용이므로 분리 유지, 데이터 소스도 다름).
- 저장처: `notification_settings`에 **신설 컬럼** `activity_prefs jsonb not null default '{}'` — 그룹 키(`task`·`issue_comment`·`team_account`·`reminder`·`digest`)별 `{inapp: bool, mail: bool}`. `exclusions` 축과 완전 분리(제약 3).
- 기본값: 인앱 전 그룹 ON · 메일 전 그룹 OFF(단 NTF-TS-01·NTF-TSDUE-01은 메일 기본 ON 권장) · 다이제스트류 기본 OFF.

## 8. 구현 웨이브 제안

| 웨이브 | 범위 |
|---|---|
| **W1 (P0)** | `notifications` 테이블+RLS+가드 트리거 · 발화 경로 A 중 task_activities·timesheets·team_members·leaves 트리거 · realtime publication(1000 복원 포함) · 벨+팝오버+`/notifications` 화면 · 읽음/삭제/스누즈 · 카탈로그 P0 7종 |
| **W2 (P1)** | 댓글·첨부 트리거 · 크론 신설(`notify-digest`: 마감 임박/초과·타임시트 리마인드) · log-reminder 인앱 병행 · 온보딩·인수인계 발화 · 설정 "활동 알림" 섹션 · 메일 병행(타임시트 축) |
| **W3 (P2)** | 다이제스트 3종 · 초대 만료·발송 실패 · 재활성화 통지 · 보존 정리 크론 · 브라우저 알림 보조 발사 |

각 웨이브 완료 판정은 기존 기준(실브라우저 전 기능 조작 + Supabase DB 행 대조) 준용.

## 9. 결정 필요 사항 (구현 착수 전 확정)

1. **2026-07-22 "수동 전용" 결정 vs docs F-QUICK 자동 루프** — 코드는 30분 자동 팝업·스누즈·브라우저 알림을 제거했는데(`QuickRecordHost.tsx:3-7`) docs(F-QUICK-01·03·04·06·07, REQ-QUICK-01·04·06·09, AC-02)는 In 스코프로 남아 있고 그 결정을 기록한 문서를 찾지 못했다. 본 설계는 **수동 전용이 유효하다고 가정**하고(코드 주석의 "메일/알림 리마인더가 미기록 보완 담당" 방향과 정합) 슬롯 자동 루프를 복구하지 않았다 — 이 가정의 승인 필요. 승인 시 docs의 F-QUICK 자동 트리거 계열 조문·AC-02 개정이 따라와야 한다.
2. **docs 채번** — 알림센터는 현행 docs가 명시적 Out(02_goals_scope.md:70, ADR-18). 본 설계 도입 시 기능(F-NTF-xx)·REQ(REQ-NTF-xx)·화면(NOTIF-LIST, 23본째)·테이블(23번째)·ADR 개정이 필요하다. 마이그레이션 번호 대역(0120~0190 공백 vs 0600대)은 `docs/05_database/10_migrations_seed.md` 확인 후 배정.
3. **스누즈 조문 개정** — "스누즈 상태는 저장하지 않는다"를 슬롯 기록 루프 한정으로 좁히는 개정(§4.1).
4. **피열람 통지(NTF-VIEWED) 도입 여부** — 열람 이력 표(F-SET-10)가 이미 있어 알림 병행은 프라이버시 강화 효과 대비 리더 위축·노이즈 우려가 있다. 본 설계는 **보류(카탈로그 미포함)** — 도입하려면 기본 OFF 옵트인으로.
5. **메일 병행 범위** — 전역 500건/일 상한을 리포트·리마인더와 공유한다. 기본값(§7)대로 타임시트 축만 병행할지, 배정·이슈까지 넓힐지.
6. **초대 만료 알림(NTF-INV-01) 실현성** — 초대는 Supabase Auth 관할(mail_logs 밖)이라 만료 판정은 Auth admin API 조회에 의존한다. W3에서 기술 검증 후 확정.

---

### 부록 — 분석 출처

- DB 실측: 라이브 22테이블·enum 10종·트리거 목록·RLS 62정책·확장/Edge Function 부재·마이그레이션 ledger 45건 대조 (Supabase MCP)
- 앱 코드: `src/lib/data/mutations/` 12파일 전수 · cron/mail/realtime 계층 · AppShell/Sidebar/Settings 구조 실측
- 문서·권한: docs 정본(01·02·03·07·10) · 0200/0210 RLS SQL 대조 — SELECT 축 문서↔SQL 불일치 없음, 단 개인 태스크 폐지(0040/0210 fix, team_id NOT NULL)가 docs 미반영(SQL이 정본 → 태스크 알림의 팀 라우팅은 항상 성립)
