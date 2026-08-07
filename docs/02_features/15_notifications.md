# NTF — 알림

> **대상**: 알림(NTF) 기능 명세
> **작성일**: 2026-07-29
> **원천**: db_migration/0600~0602·0610·0620·0730·0760 · daylog/src/lib/types.ts(NotificationKind 745행~ · NOTIFICATION_GROUP_KINDS · **SNOOZABLE_KINDS는 2026-08-07 삭제**) · daylog/src/lib/notifications/meta.ts · daylog/src/lib/cron/daily-notify.ts · daylog/src/app/api/cron/daily-notify/route.ts · daylog/src/components/notifications · daylog/src/lib/realtime/notifications.ts · daylog/src/lib/data/mutations/notifications.ts
> **개정일**: 2026-08-07(3차) — **전달 경로 2종 분리(Web Push 신설)**: 남·시스템이 만든 알림이 브라우저 탭이 닫혀 있어도 OS 알림으로 뜬다. 보고 있는 중이면 토스트(누르면 알림 내역으로 이동), 가려짐·닫힘이면 OS 알림이며 그 판정은 서비스 워커가 한다. 신규: push_subscriptions 테이블(0890)·pg_net 디스패치 트리거(0891)·서비스 워커(public/sw.js)·발송 라우트(/api/push/send)·권한 배너. 권한이 없으면 OS 알림만 뜨지 않고 **알림 기록은 그대로 쌓인다**
> **개정일**: 2026-08-07(2차) — **스누즈 직접 지정 신설**(F-NTF-06): 행 메뉴에 "날짜·시각 직접 지정…"이 붙고 전용 다이얼로그(SnoozeCustomDialog)에서 재알림 시점을 사용자가 정한다. 입력은 수신자 시간대로 해석해 저장하며 과거·빈 값은 확정 전에 차단하고 유효하면 결과를 미리 보여준다. 서버 계약(snooze_until 단일 축)·탭 판정식은 그대로다
> **개정일**: 2026-08-07 — **스누즈 대상 제한 폐지**(F-NTF-06 개정): 스누즈 가능 6종 → **전 kind**, SNOOZABLE_KINDS 상수 삭제. 읽음 여부 조건도 제거해 **읽은 알림도 스누즈**할 수 있고, 스누즈 중 알림은 같은 프리셋이 **시각 재설정**으로 동작한다. 스누즈됨 탭 판정식이 read_at IS NULL AND snooze_until > now() → **snooze_until > now()** 로 바뀌었다(미읽음 탭·벨 배지 판정식은 불변). 계기는 라이브 실측 — admin 계정의 알림 10건이 전부 대상 밖이라 그 계정에서 스누즈가 한 번도 노출되지 않았다
> **개정일**: 2026-08-06 — 버그리포트 알림 3종 등재: kind 26 → **29종**(BUG_REPORT_SUBMITTED · BUG_REPORT_RESOLVED · BUG_REPORT_STATUS_CHANGED) · **이슈·댓글 그룹 7 → 10**(그룹 수는 4 그대로) · 발화원에 트리거 1(bug_reports_notify_insert)·RPC 1(update_bug_report_status) 추가 · 스누즈 가능 5 → **6종**(+BUG_REPORT_SUBMITTED) · 딥링크 경로 라벨에 /bug-reports 등재. 세 kind의 기능 정본은 [18_bug_reports.md](./18_bug_reports.md) F-BUG-08이다
> **개정일**: 2026-08-02(3차) — 크론형 알림 4종 등재(Phase 3-W2): kind 22 → **26종**(TASK_DUE_SOON · TEAM_DIGEST · INVITE_EXPIRING · MAIL_SEND_FAILED) · 그룹 소계 업무 6·팀·계정 11 · 스누즈 가능 4 → **5종**(+TASK_DUE_SOON) · **F-NTF-13** 신설로 12 → 13기능 · 발화원에 크론 라우트 추가(로컬 실발화 미검증 — 배포 환경 전제)
> **개정일**: 2026-08-02 — 산출물 축(D-31 Phase 2) 알림 3종 등재: kind 19 → **22종**(DOC_REVIEW_REQUESTED · DOC_APPROVED · DOC_REJECTED) · **이슈·댓글 그룹 4 → 7**(그룹 수는 4 그대로) · 발화원에 RPC 2종 추가(request_document_review · review_document_version). 세 kind의 기능 정본은 [17_documents.md](./17_documents.md) F-DOC-11이며 **스누즈 가능 kind는 4종 그대로다**(SNOOZABLE_KINDS에 DOC_* 없음 — 실측 확인)
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 알림 2종 등재: kind 17 → **19종**(PROJECT_ASSIGNED · PROJECT_REMOVED) · 팀·계정 그룹 6 → **8** · 발화원에 RPC 2종 추가(assign_project_member · remove_project_member). 두 kind의 기능 정본은 [16_projects.md](./16_projects.md) F-PMB-05다
> **개정일**: 2026-08-01 — 행 열기 동작을 실측대로 정정(딥링크 이동이 아니라 읽음 처리 + 상세 팝업) · 알림 상세 다이얼로그를 기능으로 신설 등재 · kind 17종 확정(meta.ts 주석의 "18항목"은 오류) · 기능 ID 재채번

인앱 알림 단일 채널이다(메일 병행 없음). 알림센터(NOTIF-LIST · /notifications)는 역할 게이트 없이 전원이 접근하는 사적 수신함이며 격리는 RLS(수신자 = 세션 사용자)가 강제한다. 기록 경로는 private.push_notification(security definer) 단일 진입점과 **service role 직접 insert 두 갈래**(계정 재활성화 · 크론 daily-notify)뿐이며, notifications 테이블에는 INSERT 정책이 없다(append-only 원장 관례). 사용자는 read_at·snooze_until 2컬럼만 갱신할 수 있고 나머지 11컬럼은 BEFORE UPDATE 가드가 잠근다. 스누즈는 알림별 서버 영속 축 하나뿐이며 전역 스누즈 시간 설정은 없다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-NTF-01** | 알림센터 화면·탭 3종(전체/미읽음/스누즈됨·건수) | /notifications에 "알림" 헤더와 안내 문구를 둔다. 탭 3종(전체/미읽음/스누즈됨)마다 현재 그룹 필터를 반영한 건수를 라벨에 붙인다(쪽 크기 1의 별도 조회로 취득). 미읽음은 읽지 않았고 스누즈가 걸리지 않았거나 만료된 것, **스누즈됨은 스누즈 시각이 아직 남은 것 전부**(2026-08-07 개정 — 읽음 여부를 보지 않는다. 읽은 알림도 스누즈할 수 있게 되면서 그 조건을 남기면 방금 미뤄 둔 알림이 어느 탭에도 보이지 않는다)이며 탭 변경 시 쪽을 0으로 리셋한다. 두 탭은 여전히 겹치지 않는다 — 미읽음은 비스누즈만, 스누즈됨은 스누즈만 담기 때문이다 | P0 |
| **F-NTF-02** | 그룹 필터 칩(서버측 kind 필터) | 전체 + 4종(업무/이슈·댓글/팀·계정/휴가) 칩으로 그룹에 속한 kind 목록을 **서버측**에서 좁힌다(클라이언트 필터가 아니다). 변경 시 쪽을 0으로 리셋한다 | P1 |
| **F-NTF-03** | 무스크롤 쪽 나눔(가용 높이 실측 행수·위치 보존) | 목록은 스크롤 축 없이 내용 높이만큼 차오르고, 쪽당 행 수를 패널의 실제 가용 CSS 높이와 표본 행 높이에서 연속 산출한다(하한 5·상한 30·기본 8). 창 크기 변화와 패널 리사이즈, 렌더 행 수 변화가 재측정을 부른다. 하단에 "총 n건 · p/P쪽" + 이전/다음을 두며, 쪽 크기가 바뀌면 보던 첫 항목 인덱스를 새 쪽 크기로 환산해 쪽 번호를 옮긴다(단순 클램프가 아니다) | P0 |
| **F-NTF-04** | 알림 행 열기(읽음 처리 + 상세 팝업)·읽음/안읽음 토글·모두 읽음 | 행 본문을 누르면 **화면을 옮기지 않고** 미읽음이면 읽음 처리를 보내고(응답을 기다리지 않는다) 곧바로 상세 팝업을 연다 — 읽음 처리 실패는 토스트로만 알린다. 읽음/안읽음 토글은 행 우측 아이콘으로 상태를 반전한다. "모두 읽음"은 미읽음 전체(**스누즈 중인 것도 포함**)를 읽음 처리하며 전역 미읽음이 0이면 버튼이 비활성이다(현재 필터와 무관한 전역 판정) | P0 |
| **F-NTF-05** | 알림 상세 다이얼로그·연결 화면 바로가기 | 그룹 톤 아이콘 + "{그룹 라벨} · {종류 라벨}" + 제목 전문을 헤더에 두고, 읽음 상태 배지(미읽음/읽음)·묶음 건수·"다시 알림"·"…까지 스누즈" 배지를 나란히 보인다. 본문은 줄바꿈을 보존해 전문으로 표시하고 도착 시각(절대+상대)과 읽음 시각을 메타로 붙인다. 하단 액션은 "닫기"와 바로가기 버튼이며 **바로가기 버튼은 항상 렌더되지만 이동은 누를 때만** 일어난다(팝업을 먼저 닫고 이동). 버튼 라벨은 연결 경로에서 파생한다 — 쿼리에 태스크가 실려 있으면 "업무 상세 열기", 등록된 화면 경로면 "{화면명} 열기", 미등록 경로면 "바로가기"다 | P0 |
| **F-NTF-06** | 알림별 스누즈 — 4종 프리셋 + 날짜·시각 직접 지정·재설정·해제(전 kind·서버 영속 단일 축·내일 아침 산식) | 행 메뉴에서 "30분 뒤 다시 알림 / 1시간 뒤 다시 알림 / 3시간 뒤 다시 알림 / 내일 아침 · {해석된 시각}" 4종 프리셋과 **"날짜·시각 직접 지정…"**(2026-08-07 신설)을 제공한다. 직접 지정은 별도 다이얼로그에서 날짜·시각을 받아 **수신자 시간대로 해석**해 저장하며, 입력이 바뀔 때마다 검증해 저장 버튼의 활성 여부와 문구를 함께 정한다 — 과거 시각(지금보다 뒤의 시각을 선택하세요)·빈 값(날짜와 시각을 모두 선택하세요)은 확정할 수 없고, 유효하면 "…에 다시 알립니다."로 결과를 미리 보여준다. 시각 입력은 10분 격자(TIME_STEP_MINUTES)다. **kind·읽음 여부·스누즈 여부를 가리지 않고 모든 알림에 노출한다**(2026-08-07 개정 — 종전 "행동 요구형 6종 ∧ 미읽음 ∧ 비스누즈" 제한 폐지, 근거는 아래 "스누즈 대상" 절). 이미 스누즈 중이면 같은 프리셋이 **시각 재설정**으로 동작한다(해제 후 재지정 왕복 불필요). 스누즈는 알림 행의 스누즈 시각 컬럼 **서버 영속 단일 축**이며 전역 스누즈 시간 설정은 없다. "내일 아침"은 수신자 시간대 기준 다음 영업일(주말 스킵, 공휴일은 스킵하지 않음) 근무 시작 시각이다. 해제는 "스누즈 해제 · 지금 다시 알림"으로 되돌린다 | P0 |
| **F-NTF-07** | 알림 삭제(즉시 hard delete·문면 고지) | 메뉴 항목 "삭제 · 되돌릴 수 없습니다"(danger·구분선 뒤)로 확인 팝업 없이 즉시 hard delete한다 — 실행 취소는 없으며 되돌릴 수 없음을 항목 문면에 명시하는 방식으로 안내한다(팝업 내 팝업 금지 원칙) | P1 |
| **F-NTF-08** | 알림 행 표시·상대 시각(수신자 tz·1분 tick·재부상 배지) | 그룹 톤 아이콘 + (미읽음 점) + 제목(1줄 말줄임) + 묶음 건수 배지 + "다시 알림" 배지(스누즈 만료 미읽음) + "…까지 스누즈" 배지 + 본문 1줄 + 상대 시각(title에 절대 시각)을 표시한다. 열기 버튼과 액션 영역은 형제로 두어 인터랙티브 요소가 중첩되지 않게 한다. 상대 시각은 수신자 시간대 기준 "방금/n분 전/n시간 전(당일 한정)/어제/M월 d일"이며 화면에 머무는 동안 1분마다 갱신한다 | P0 |
| **F-NTF-09** | 실시간 도착·자동 갱신·**전달 경로 2종**(토스트 / OS 알림) | 셸에 1회 마운트되는 무표시 브리지가 수신자별 채널을 구독해 INSERT/UPDATE/DELETE마다 목록·미읽음 배지 캐시를 무효화한다. 새 알림 도착 시 제목 한 줄 토스트(info) + "보기" 액션으로 **알림 내역 화면(/notifications)** 으로 이동한다(2026-08-07 개정 — 종전에는 그 알림의 딥링크로 갔다). **토스트는 탭이 보이는 중일 때만 낸다** — document.hidden이면 내지 않는다. 보지 못한 토스트는 시간이 지나 사라져 알림을 놓치기 때문이며, 그 구간은 OS 알림이 담당한다(F-NTF-14) | P0 |
| **F-NTF-10** | 미읽음 배지(네비·앱바 — 미읽음∧비스누즈·99+·0 미표시) | 벨·네비 배지용 미읽음 수를 개수 전용 조회로 가져오며 판정식이 미읽음 탭과 동일해(미읽음 ∧ 비스누즈) 배지·목록 불일치가 없다. 99 초과는 "99+", 0이거나 로딩 중이면 배지 자체를 렌더하지 않는다. 진입점은 데스크톱 사이드바·모바일 드로어의 "알림" 항목(역할 게이트 없음)과 모바일 앱바 벨이다 | P0 |
| **F-NTF-11** | 이벤트 알림 수신 29종(발화: 트리거 12·RPC 7·라우트 2 — 억제 3종·코얼레싱·익명화 라벨) | kind는 **29종**·그룹 4종(업무 6·이슈·댓글 **10**·팀·계정 11·휴가 2)이다. 발화원은 DB 트리거 **12개**(테이블 **8종**에 부착 — 2026-08-06 bug_reports_notify_insert 추가)·RPC **7개**(handover_user·complete_onboarding·assign_project_member·remove_project_member·request_document_review·review_document_version·**update_bug_report_status** — definer 함수 본문에서 직접 push)·Route Handler **2개**(계정 재활성화 · 크론 daily-notify — 둘 다 service role이 push_notification을 거치지 않고 직접 insert)다. 따라서 **DB 함수 본문에 발화 경로가 있는 kind는 24종**이고 나머지 5종(재활성화 1 + 크론형 4 — F-NTF-13)은 앱 서버가 만든다. **버그리포트 3종은 접수만 트리거(INSERT 한 경로뿐이라 누락 없이 덮는다)이고 전이 2종은 RPC**다(전이는 RPC 밖에 경로가 없어 함수 안에서 이전 상태 문맥을 갖고 만든다). **그룹 수는 늘지 않는다** — 프로젝트 투입·철수는 소속이 바뀌는 사건이라 팀·계정 그룹에, 산출물 검토·승인·반려는 협업 표면 사건이라 이슈·댓글 그룹에 넣었다(업무 그룹의 kind는 전부 태스크 딥링크를 전제하는데 산출물은 프로젝트 딥링크라 링크 축이 갈린다). 공통 억제 가드(계정 재활성화 제외)는 ①수신자 없음 ②자기 행위 ③수신자 비활성 3종이다. 새 댓글·파일 첨부는 중복 키로 코얼레싱(묶음 건수 누적)하고 휴가 등록·취소는 1개 statement당 리더별 1건으로 집약한다 — **산출물 3종은 코얼레싱 대상이 아니다**(중복 키를 싣지 않아 재발화 시 새 행이 쌓인다). 행위자 표시명은 발화 시점에 익명화 라벨(실명/관리자/팀장/팀원)로 스냅샷 저장해 이후 팀 변경이 과거 알림에 소급되지 않는다 | P0 |
| **F-NTF-12** | 빈 상태 4종·로딩·연타 잠금·메뉴 방향 전환 | 필터별(분류 선택/미읽음 없음/스누즈 없음/전체 없음) 4종 빈 상태 문구를 우선순위대로 두고, 조회 중 로딩 스켈레톤(쪽 이동 시 이전 쪽 유지)을 보인다. 행 단위 변이가 왕복 중이면 그 행의 모든 액션·메뉴 항목을 잠그며(연타 방지), 목록 아래 절반 행은 메뉴를 위로 펼친다(셸이 넘침을 감춰 아래로 펴면 잘리기 때문) | P1 |
| **F-NTF-13** | 크론형 알림 4종(마감 임박·팀 다이제스트·초대 만료·발송 실패 — 매일 KST 09시) | GET /api/cron/daily-notify(Vercel 크론 0 0 * * * UTC)가 4종을 발화한다(2026-08-02 Phase 3-W2). ① **마감 임박**: 24시간 내 마감·미완료 태스크의 담당자에게 태스크 딥링크로(2026-08-07 이전에는 유일한 스누즈 가능 크론 kind였다 — 지금은 4종 모두 스누즈할 수 있다). ② **팀 다이제스트**: 팀별 LEADER에게 그 팀의, admin 전원에게 전사의 미완료·마감 초과·최근 24시간 완료 집계를 — 전부 0인 수신 단위는 무발송이다(내용 없는 다이제스트는 소음이다). ③ **초대 만료**: 미수락 24시간 경과 계정을 admin에게 요약(auth는 PostgREST로 못 읽어 GoTrue admin API로 훑는다). ④ **발송 실패**: 최근 24시간 mail_logs 실패 건수를 admin에게 요약. notifications에 INSERT 정책이 없으므로 발화는 **service role 직접 INSERT**이고(재활성화 선례), 중복은 부분 유니크(수신자·중복 키 — 미읽음 한정)가 차단한다 — 같은 날 재실행돼도 안 읽은 알림이 다시 쌓이지 않으며 유니크 충돌(23505)은 건별로 무시하고 계속 간다(코얼레싱 UPDATE가 아니라 삽입 억제라는 점이 트리거 경로와 다르다). dry=1이면 대상 선정만 하고 INSERT하지 않는다. **로컬 실발화는 미검증이다** — service role 키가 배포 환경에만 있어 대상 선정 SQL 동형 검증까지만 수행했다(크론 라우트 정본 [13_scheduled_jobs.md](./13_scheduled_jobs.md)) | P1 |
| **F-NTF-14** | OS 알림(Web Push — 탭이 닫혀도 전달·권한 배너·구독 관리) | 남·시스템이 만든 알림을 **브라우저 탭이 닫혀 있어도** OS 알림으로 띄운다(2026-08-07 신설). 경로는 알림 INSERT → pg_net 디스패치 트리거(0891, 알림 id만 전송) → POST /api/push/send(공유 시크릿 인증 · service role로 행·구독 조회) → web-push → 서비스 워커(public/sw.js) showNotification이다. **토스트와의 경계 판정은 서비스 워커가 한다** — 보이는 창이 있으면 OS 배너를 생략하고 페이지의 realtime 토스트가 담당한다(판정을 두 곳에 두면 어긋난다). OS 알림 클릭은 열린 창을 앞으로 가져와 **알림 내역 화면**으로 이동시키고 창이 없으면 새로 연다. 구독은 push_subscriptions(0890)에 endpoint 전역 UNIQUE로 저장해 같은 브라우저의 계정 전환이 upsert 한 문장으로 이관되며, 만료(404·410) 구독은 발송 시점에 삭제한다. 권한은 **자동으로 묻지 않는다**(제스처 없는 요청은 브라우저가 차단한다) — 알림 화면 상단 배너의 "OS 알림 켜기"가 유일한 요청 지점이고, 거부 상태에서는 버튼 대신 해제 방법을 안내한다. **권한이 없거나 거부돼도 알림 기록은 그대로 쌓인다** — 배너는 전달 수단 안내이지 수신 조건이 아니다 | P1 |

---

## 알림 kind 전수 (29종)

| kind | 라벨 | 그룹 | 발화원 | 스누즈 |
|------|------|------|--------|:------:|
| TASK_ASSIGNED | 업무 배정 | task | 트리거 notify_task_activity(task_activities INSERT — CREATED·PROMOTED_FROM_ISSUE·ASSIGNED) | O |
| TASK_UNASSIGNED | 담당 이관 | task | 〃(ASSIGNED, 구 담당자) | O |
| TASK_DUE_CHANGED | 마감일 변경 | task | 〃(DUE_DATE_CHANGED) | O |
| TASK_STATUS_CHANGED | 상태 변경 | task | 〃(STATUS_CHANGED) | O |
| HANDOVER_RECEIVED | 업무 인수 | task | RPC handover_user(definer, 함수 본문 직접 push) | O |
| **TASK_DUE_SOON** | 마감 임박 | task | 크론 GET /api/cron/daily-notify(service role 직접 insert — 24시간 내 마감 미완료 태스크의 담당자) | O |
| ISSUE_REPORTED | 이슈 보고 | issue_comment | 트리거 notify_task_issue(task_issues AFTER INSERT) | O |
| ISSUE_RESOLVED | 이슈 해결 | issue_comment | 〃(UPDATE OF status → RESOLVED) | O |
| COMMENT_ADDED | 새 댓글 | issue_comment | 트리거 notify_task_comment(task_comments AFTER INSERT, 코얼레싱) | O |
| ATTACHMENT_ADDED | 파일 첨부 | issue_comment | 트리거 notify_task_attachment(task_attachments AFTER INSERT, 코얼레싱) | O |
| **DOC_REVIEW_REQUESTED** | 산출물 검토 요청 | issue_comment | RPC request_document_review(definer — 그 프로젝트의 활성 PM·PL 전원, 요청자 제외) | O |
| **DOC_APPROVED** | 산출물 승인 | issue_comment | RPC review_document_version(definer — 업로더 1건, 행위자 본인이면 생략) | O |
| **DOC_REJECTED** | 산출물 반려 | issue_comment | 〃(반려 분기 — 본문에 반려 사유가 실린다) | O |
| **BUG_REPORT_SUBMITTED** | 버그 제보 접수 | issue_comment | 트리거 bug_reports_notify_insert(bug_reports AFTER INSERT — **전 sys_admin**, 자기 발화는 push_notification이 억제) | O |
| **BUG_REPORT_RESOLVED** | 버그 해결 | issue_comment | RPC update_bug_report_status(definer — RESOLVED 전이 분기, 작성자 1건. 본문에 해결 내역이 실린다) | O |
| **BUG_REPORT_STATUS_CHANGED** | 버그 처리 상태 변경 | issue_comment | 〃(그 밖의 전이 분기 — 이전 상태와 새 상태를 함께 담는다) | O |
| TEAM_ASSIGNED | 팀 배정 | team_account | 트리거 notify_team_member(team_members AFTER INSERT) | O |
| TEAM_MEMBER_JOINED | 팀원 배정 | team_account | 〃(INSERT 후 리더 루프) | O |
| TEAM_REMOVED | 팀 배정 해제 | team_account | 〃(AFTER DELETE) | O |
| ROLE_CHANGED | 역할 변경 | team_account | 〃(UPDATE OF role) | O |
| MEMBER_ONBOARDED | 온보딩 완료 | team_account | RPC complete_onboarding(definer, 리더+admin 이중 루프) | O |
| ACCOUNT_REACTIVATED | 계정 재활성화 | team_account | Route Handler POST /api/admin/reactivate(service role 직접 insert — push_notification 미경유) | O |
| **PROJECT_ASSIGNED** | 프로젝트 투입 | team_account | RPC assign_project_member(definer — 대상자 1건 + 관리자 전원 1건씩) | O |
| **PROJECT_REMOVED** | 프로젝트 철수 | team_account | RPC remove_project_member(definer — 대상자 1건 + 관리자 전원 1건씩) | O |
| **TEAM_DIGEST** | 팀 다이제스트 | team_account | 크론 daily-notify(팀별 LEADER + 전사 admin — 미완료·마감 초과·최근 24시간 완료 요약. 전부 0이면 무발송) | O |
| **INVITE_EXPIRING** | 초대 만료 임박 | team_account | 크론 daily-notify(미수락 24시간 경과 초대를 admin에게 요약 — GoTrue admin API로 판정) | O |
| **MAIL_SEND_FAILED** | 메일 발송 실패 | team_account | 크론 daily-notify(최근 24시간 mail_logs 실패 건수를 admin에게 요약) | O |
| LEAVE_REGISTERED | 휴가 등록 | leave | statement 트리거 notify_leave_inserted/updated(leaves, transition table) | O |
| LEAVE_CANCELED | 휴가 취소 | leave | statement 트리거 notify_leave_deleted(leaves, transition table) | O |

그룹별 소계는 업무 6 · 이슈·댓글 **10** · 팀·계정 11 · 휴가 2이며 6 + 10 + 11 + 2 = **29**이다.

**버그리포트 3종을 이슈·댓글 그룹에 둔 근거**: 제보 → 처리 → 해결 흐름이 ISSUE_REPORTED·ISSUE_RESOLVED와 같은 축이고, 딥링크가 태스크가 아니라 /bug-reports?report={id}라 업무 그룹의 전제(task_id 적재)를 만족하지 못한다 — DOC_* 3종을 같은 그룹에 둔 것과 같은 논증이며 **그룹 칩은 4개 그대로**다.

스누즈 가능은 **kind 전체**다(2026-08-07 개정 — SNOOZABLE_KINDS 상수는 삭제됐다).

종전에는 "행동 요구형 6종"만 대상이었다. 그 제한이 실제로 만든 결과는 이랬다 — **admin 계정의 알림 10건(버그리포트 결과 통지·팀원 배정·계정 활성화)이 전부 대상 밖이라 그 계정에서는 ⋮ 메뉴에 스누즈가 한 번도 뜨지 않았다**(2026-08-07 라이브 실측). 화면 안내는 "지금 처리하기 어려운 알림은 미뤄 둡니다"라고 약속하는데 기능이 닿지 않는 상태였다. "무엇이 행동 요구형인가"를 시스템이 대신 판정하던 것을 그만두고 수신자에게 맡긴다 — 어떤 알림을 나중에 볼지는 받는 사람이 안다. 스누즈는 파괴적이지 않고 언제든 해제할 수 있어 잘못 눌러도 잃는 것이 없으므로, 대상을 좁혀 얻는 이득보다 "메뉴에 있어야 할 것이 없다"는 혼란이 크다는 판단이다.

**읽음 여부도 보지 않는다.** 읽은 알림을 스누즈하면 스누즈됨 탭에서 정한 시각까지 대기하다가 만료 시 "다시 알림" 배지를 단다. **미읽음 배지·미읽음 탭 판정식은 그대로**(미읽음 ∧ 비스누즈)라 읽은 알림을 미뤄도 배지 수가 늘지 않는다 — 실측으로 확인했다(읽은 알림 스누즈 후 미읽음 4 유지 · 스누즈됨 1 → 2). 그룹 필터 칩 순서는 업무 → 이슈·댓글 → 팀·계정 → 휴가 4종 그대로다 — 축이 늘어도 칩을 늘리지 않는 이유는 무스크롤 칩 행을 압박하기 때문이며, 그 판단의 정본은 [16_projects.md](./16_projects.md) F-PMB-05와 [17_documents.md](./17_documents.md) F-DOC-11이다. 알림 종류는 enum이 아니라 text 컬럼이며 미상 값은 화면이 업무 그룹·"알림" 라벨로 흡수한다.

**버그리포트 3종의 딥링크는 화면명이 해석된다.** 경로가 /bug-reports?report={id}이고 쿼리에 task가 없어 화면명 표로 떨어지는데, 그 표에 /bug-reports → "버그 리포트"를 등재해 두어 바로가기 버튼이 **"버그 리포트 열기"**로 나온다(등재하지 않으면 아래 산출물 3종처럼 "바로가기"로 뭉개진다). 사이드바 라벨과 같은 문구를 쓰는 규약을 그대로 따랐다.

**산출물 3종은 태스크 축을 싣지 않는다.** 발화 시 태스크 id와 중복 키를 모두 비운 채 push하므로(0760 실측 — push_notification의 7·8번째 인자가 둘 다 NULL이다) ① 코얼레싱이 걸리지 않아 재발화하면 새 행이 쌓이고 ② 연결 경로가 태스크 딥링크가 아니라 그 프로젝트의 산출물 화면(/projects/{id}/documents)이다. 그 결과 알림 상세의 바로가기 버튼 라벨은 "업무 상세 열기"도 "{화면명} 열기"도 아닌 **기본값 "바로가기"** 로 나온다 — 화면명 표는 첫 세그먼트 고정 경로만 담고 있어 프로젝트 하위 동적 경로가 등재돼 있지 않기 때문이며, 프로젝트 투입·철수 2종도 같은 이유로 같은 라벨을 쓴다(F-NTF-05의 3분기 중 셋째에 해당한다).

---

## 스누즈·재부상 규칙

- 스누즈는 알림 행의 스누즈 시각 단일 축이다. 재발화 시 동일 중복 키 이벤트가 오면 코얼레싱 UPDATE가 스누즈를 풀어 자동으로 재부상한다(중복 키가 없는 kind는 이 경로가 없다 — 같은 kind가 재발화해도 새 행이 생길 뿐 기존 스누즈 행은 그대로 남는다).
- 재부상은 **조회 시점 필터만**으로 판정한다(서버 발화 없음, pg_cron 미사용). 화면을 켜 둔 채 스누즈 만료 시각을 지나도 실시간으로 자동 갱신되지 않으며, 탭 전환·라우트 재진입·실시간 이벤트가 있어야 반영된다.
- "내일 아침" 산식은 profiles.work_start(기본 09:00)만 사용한다 — 그날의 daily_work_schedules(자율출근 일별 근무시간)는 반영하지 않는다.

---

## 관련 테이블

**notifications**(14컬럼 — 수신자·kind·행위자·태스크·제목·본문·연결 경로·중복 키·묶음 건수·읽음 시각·스누즈 시각 등). 사용자가 갱신할 수 있는 것은 읽음 시각·스누즈 시각 **2컬럼**이고 나머지 **11컬럼**은 컬럼 가드가 잠근다. INSERT 정책이 없어 사용자 세션은 알림을 만들 수 없다.

함수: **private.push_notification**(단일 진입점·definer) · **private.notify_person_label**(익명화 라벨) · **private.notify_status_label**. 트리거: **notify_task_activity** · **notify_task_issue** · **notify_task_comment** · **notify_task_attachment** · **notify_team_member** · **notify_leave_inserted** · **notify_leave_updated** · **notify_leave_deleted** · **notifications_column_guard**. **트리거 목록은 Phase 1·2에서 늘지 않았다** — 프로젝트 2종과 산출물 3종은 트리거가 아니라 definer RPC 본문에서 push하므로 알림 트리거는 11개 그대로다. 정본은 [../05_database/13_notifications.md](../05_database/13_notifications.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

이 도메인은 앱 표면에 별도 에러 네임스페이스를 채번하지 않는다. 세션 확인·RLS 위반은 공통 코드로 처리하며, 컬럼 가드가 던지는 notification.field_locked는 앱이 매핑하지 않는 내부 코드다.

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| auth.unauthenticated | 401 | 세션 없이 변이(읽음·스누즈·삭제) 요청 |
| common.not_found | 404 | 소유 자원 아님(RLS 0행) |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [06_board_tasks.md](./06_board_tasks.md) | 업무·이슈·댓글 그룹 9종의 발화 트리거(배정·마감·상태·이슈·댓글·첨부) |
| [14_team.md](./14_team.md) | 팀·계정·휴가 그룹 8종의 발화 트리거(팀 배정·역할·온보딩·재활성화·휴가) |
| [16_projects.md](./16_projects.md) | 팀·계정 그룹에 든 프로젝트 투입·철수 2종의 발화처(F-PMB-05 — 수신자는 대상자 + 관리자 전원) |
| [17_documents.md](./17_documents.md) | 이슈·댓글 그룹에 든 산출물 3종의 발화처(F-DOC-11 — 검토 요청은 PM·PL, 승인·반려는 업로더) |
| [11_common.md](./11_common.md) | 실시간 구독 코어·전역 토스트·다이얼로그 규약을 공유한다(F-CMN-06·07·09) |
| [01_auth_onboarding.md](./01_auth_onboarding.md) | 온보딩 완료 알림이 이 도메인으로 들어온다(F-ONB-05) |
| [09_settings.md](./09_settings.md) | 전역 스누즈 시간 설정이 없다는 사실이 이 도메인과 설정 도메인 양쪽의 정본이다(F-SET-04) |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/18_notifications.md](../03_requirements/18_notifications.md)
- 화면 정본: [../07_screen/14_notifications.md](../07_screen/14_notifications.md)
- 데이터 정본: [../05_database/13_notifications.md](../05_database/13_notifications.md)
- API 정본: [../06_api/16_notifications.md](../06_api/16_notifications.md)
- 실시간 아키텍처: [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)
