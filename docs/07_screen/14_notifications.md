# 14. 알림 (NTF) — 신설

> **대상**: NOTIF-LIST(+ 화면 내 요소 1종 — 알림 상세 다이얼로그)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 행 선택 동작을 **즉시 딥링크 이동에서 상세 팝업 + 선택적 바로가기**로 정정(2026-07-30 확정)
> **원천**: daylog/src/app/(app)/notifications/page.tsx · components/notifications/* · lib/notifications/meta.ts · lib/realtime/notifications.ts · lib/data/mutations/notifications.ts (.omc/handoffs/asbuilt/component_facts.md §5 · screen_verify_20260801.md §2.6 · notifications_facts.md 전체)

알림센터는 구 22본 인벤토리에 없던 **신설 화면**이다(커밋 b5377a8, 2026-07-28). 인앱 알림 단일 채널(메일 병행 없음)이며, 기록 경로는 private.push_notification(security definer)과 service role뿐이다. 알림 kind **29종**·발화 트리거 등 DB 계약 상세는 [../02_features/15_notifications.md](../02_features/15_notifications.md)·[../05_database/13_notifications.md](../05_database/13_notifications.md)가 정본이고, 본 문서는 화면 표면만 기술한다.

---

## NOTIF-LIST — 알림센터

| 항목 | 내용 |
|------|------|
| 화면코드 | NOTIF-LIST |
| 라우트 | /notifications |
| 접근권한 | 비인증 차단→/login / 팀원·팀장·관리자 전원 허용(본인). **역할 게이트 없음**(사적 수신함이라 proxy.ts roleGateOf에 등재되지 않음) |
| 우선순위 | P0 |

**목적**: 배정·이슈·팀 활동 알림을 한곳에서 확인하고, 처리하기 어려운 알림은 미뤄 둔다.

**진입경로**: 네비 "알림"(대시보드 다음, 전원 노출) · 모바일 앱바 벨 · 알림 도착 토스트 "보기" · 각 알림의 딥링크.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 탭 전환(전체/미읽음/스누즈됨) + 건수 | 탭마다 현재 그룹 필터를 반영한 건수를 라벨에 병기(perPage=1 별도 조회로 비활성 탭 건수도 항상 표시). 미읽음=read_at IS NULL AND(snooze_until IS NULL OR snooze_until≤now()), **스누즈됨=snooze_until>now()**(2026-08-07 — read_at 조건 제거). 탭 변경 시 쪽 0으로 리셋 | F-NTF-01 |
| 그룹 필터 칩(전체 + 4종) | 전체/업무/이슈·댓글/팀·계정/휴가 칩으로 kind IN NOTIFICATION_GROUP_KINDS[group] **서버 필터**(클라이언트 필터 아님). 변경 시 쪽 0으로 리셋 | F-NTF-02 |
| 무스크롤 쪽 나눔 | 목록은 스크롤 축 없이 내용 높이만큼 차오르고, 쪽당 행 수를 **패널 가용 CSS 높이에서 실측 산출**(measurePerPage, 하한5·상한30·부트스트랩8). window resize+ResizeObserver 2경로 재측정 | F-NTF-03 |
| 쪽 크기 변경 시 위치 보존 | perPage가 달라지면 단순 클램프가 아니라 보던 첫 항목 인덱스를 새 쪽 크기로 환산. 서버 416(PGRST103)은 총건수만 재조회해 자동으로 접힘 | F-NTF-03 |
| 알림 열기(읽음 + 상세 팝업) | 행 본문 클릭 시 **알림 상세 다이얼로그**가 열린다. 미읽음이면 여는 시점에 읽음 처리를 함께 보내되 왕복을 기다리지 않고 팝업을 먼저 띄우며, 팝업 안의 읽음 배지는 낙관적으로 반영한다. **화면 전환은 이때 일어나지 않는다** — 이동은 팝업 하단 바로가기 버튼만 수행한다(2026-07-30 확정. 종전에는 클릭이 곧 딥링크 이동이라 알림을 다 읽기 전에 화면이 바뀌고, 목록에서 1줄로 잘린 본문을 보려면 되돌아와야 했다) | F-NTF-04 |
| 읽음/안읽음 토글 | 행 우측 아이콘으로 상태 반전, 왕복 중 disabled | F-NTF-04 |
| 모두 읽음 | 미읽음 전체(read_at IS NULL)를 읽음 처리 — **스누즈 중인 것도 포함**(snooze_until 조건 없음). 전역 미읽음이 0이면 비활성 | F-NTF-04 |
| 스누즈(프리셋 4종 + 직접 지정) | 행 메뉴 "30분 뒤/1시간 뒤/3시간 뒤/내일 아침 · {해석된 시각}"에 **"날짜·시각 직접 지정…"**(2026-08-07)이 프리셋 뒤·삭제 앞에 붙는다 — 선택하면 전용 다이얼로그(제목 "다시 알릴 시각 지정")가 열려 날짜·시각(10분 격자)을 받고, 과거·빈 값이면 확정 버튼이 비활성이며 유효하면 "…에 다시 알립니다."로 결과를 미리 보인다. 다이얼로그는 **목록이 소유**한다(행마다 두면 쪽 이동 시 열린 팝업이 사라진다). **모든 알림에 노출**한다(2026-08-07 — kind·읽음·스누즈 여부를 가리지 않는다). 스누즈 중이면 같은 프리셋이 시각 재설정으로 동작하고 "스누즈 해제" 항목이 함께 붙는다. "내일 아침"은 수신자 tz 기준 다음 영업일(주말 스킵, 공휴일은 스킵 안 함) 근무 시작 시각 | F-NTF-06 |
| 스누즈 해제 | "스누즈 해제·지금 다시 알림"으로 snooze_until=null(만료 전 수동 복귀) | F-NTF-06 |
| 알림 삭제 | 메뉴 "삭제·되돌릴 수 없습니다"(danger). **확인 팝업 없이 즉시 hard delete**, 실행 취소 없음 — 되돌릴 수 없음을 항목 문면에 명시하는 방식(팝업 내 팝업 금지 원칙) | F-NTF-07 |
| 알림 행 표시 | 그룹 톤 아이콘+(미읽음 점)+제목(1줄 말줄임)+코얼레싱 건수 배지(itemCount>1)+"다시 알림" 배지(스누즈 만료 미읽음)+"…까지 스누즈" 배지+본문 1줄+상대 시각(title에 절대 시각) | F-NTF-08 |
| 상대 시각 표기 · 1분 tick | "방금/n분 전/n시간 전(같은 달력일 안에서만)/어제/M월 d일(지난 해면 연도 포함)". 화면에 머무는 동안 1분마다 기준 시각 갱신. 시각 기준은 **수신자 timezone**(없으면 브라우저→UTC 폴백) | F-NTF-08 |
| 실시간 도착 · 자동 갱신 | 셸에 1회 마운트되는 브리지가 notifications:{uid} 채널을 구독해 INSERT/UPDATE/DELETE마다 목록·미읽음 배지 캐시를 무효화. 재연결 시에도 같은 경로로 복구 | F-NTF-09 |
| 도착 알림 토스트 + "보기" | **탭이 보이는 중일 때만** 제목 한 줄 토스트(info)를 낸다(document.hidden이면 생략 — 그 구간은 OS 알림이 담당). "보기"를 누르면 **알림 내역 화면(/notifications)** 으로 이동한다(2026-08-07 개정 — 종전에는 그 알림 딥링크로 갔다) | F-NTF-09 |
| OS 알림(Web Push) | 탭이 가려졌거나 브라우저가 닫혀 있으면 서비스 워커가 OS 알림을 띄운다(2026-08-07 신설). 토스트와의 경계 판정은 **서비스 워커**가 한다(보이는 창이 있으면 생략). 알림 클릭은 열린 창을 앞으로 가져와 알림 내역으로 이동시키고, 창이 없으면 새로 연다 | F-NTF-14 |
| OS 알림 권한 배너 | 권한이 미결정이면 화면 상단에 "OS 알림 켜기" 배너를 낸다(권한을 자동으로 묻지 않는다 — 제스처 없는 요청은 브라우저가 차단한다). 거부 상태에서는 버튼 대신 해제 방법을 안내한다. 허용됐거나 이 브라우저가 지원하지 않으면 배너 자체를 렌더하지 않는다. **권한과 무관하게 알림 내역은 그대로 쌓인다** | F-NTF-14 |
| 미읽음 배지 카운트 | 벨·네비 배지용 미읽음 수를 head:true count exact로 조회. 판정식이 미읽음 탭과 동일해 배지/목록 불일치가 없다 | F-NTF-10 |
| 빈 상태 4종 | 필터 걸림="이 분류에는 알림이 없습니다", 미읽음 탭="읽지 않은 알림이 없습니다", 스누즈 탭="미뤄 둔 알림이 없습니다", 그 외="아직 도착한 알림이 없습니다" | F-NTF-12 |
| 로딩 스켈레톤·행 액션 연타 잠금 | 조회 중 6줄 스켈레톤(쪽 이동 시 이전 쪽 유지). 행 단위 변이 왕복 중이면 그 행의 모든 액션·메뉴 항목 disabled+busy 표시 | F-NTF-12 |
| 행 메뉴 위/아래 펼침 전환 | 목록 아래 절반의 행은 드롭다운을 위로 편다(셸이 overflow:hidden이라 아래로 펴면 잘림) | F-NTF-12 |

**주요 UI 요소**: PageHeader+모두읽음 버튼, Tabs 3종(전체/미읽음/스누즈됨), 그룹 필터 Chip 5종(전체+업무/이슈·댓글/팀·계정/휴가), 알림 행(그룹톤 아이콘·미읽음 도트·제목·건수 배지·스누즈 배지·본문 1줄·상대시각·읽음토글·⋮메뉴), 쪽 넘김(총건수+현재/전체쪽), 알림 상세 다이얼로그(아래 요소 참조).

**레이아웃·스크롤·모바일**: 루트 flex:1;min-height:0. 목록 패널은 로딩·빈 상태 시 flex:1로 중앙정렬, 행이 그려지면 flex:0 1 auto로 내용 높이만큼만 차오른다. **패널·목록 어디에도 overflow:auto/hidden을 두지 않는다**(행 액션 드롭다운이 패널 밖으로 펼쳐지므로 클리핑하면 마지막 행 메뉴가 잘리기 때문 — [01_standards.md](./01_standards.md) §5-4의 예외 사례). 768px 미만 탭 패딩 축소, 행 그리드 2행 재배치(상대시각을 본문 아래로), 행 액션 상시 노출(호버 없는 환경). 1024px 미만은 PC 전용 hover-reveal 미적용.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | Skeleton 6행 |
| 빈 상태 | 탭·필터별 4종 문구(위 표 참조) |
| 에러 | 행 뮤테이션 실패만 toast.apiError. **목록 조회 자체의 에러 UI는 없다**(확인됨) |
| 권한거부 | UI 없음(게이트 자체 없음) |

**데이터 연동**

- useNotifications(tab,group,page,perPage) — 서버측 .eq/.is/.or/.in 필터 + .range() 페이지네이션 + count:"exact" → **notifications**. **PGRST103 복구**: range가 총건수 초과 시 isRangeNotSatisfiable로 감지해 count만 재조회하고 rows:[] 반환. useUnreadNotificationCount()(head:true 단독 쿼리, 사이드바·모바일벨·모두읽음 판정 3곳 소비). **realtime**: useRealtimeNotifications, 채널명 notifications:${uid}, postgres_changes INSERT/UPDATE/DELETE 3종(전부 user_id=eq.{uid} 필터). INSERT는 무효화+토스트 콜백, UPDATE/DELETE는 무효화만. 6개 뮤테이션(읽음/안읽음/모두읽음/삭제/스누즈/해제) → **notifications**(read_at·snooze_until 2컬럼만 갱신 가능, BEFORE UPDATE 컬럼 가드) → 성공 시 invalidateAll().

**담은 기능ID**: F-NTF-01 · F-NTF-02 · F-NTF-03 · F-NTF-04 · F-NTF-05 · F-NTF-06 · F-NTF-07 · F-NTF-08 · F-NTF-09 · F-NTF-10 · F-NTF-11 · F-NTF-12 · **F-NTF-14**

**비고**: 2026-08-01 실브라우저 실측에서 행 클릭 즉시 read_at이 갱신되고 상세 팝업이 열리는 것을 DB 대조로 확인했다. NotificationsRealtimeBridge는 AppShell.tsx에서 children과 형제로 렌더 — AppShell이 (app) 라우트 그룹 공통 셸이므로 셸 인스턴스당 1회만 마운트한다(라우트 전환 시 AppShell 자체 리마운트 여부는 확인 못 함). **스누즈 만료를 감시하는 클라이언트 타이머는 두지 않는다** — 재부상은 조회 시점 필터 + 사용자 상호작용(탭 전환·재진입)·realtime 이벤트로만 반영되며, 화면을 켜 둔 채 스누즈 만료 시각이 지나도 다음 상호작용 전까지 배지·목록이 자동 갱신되지 않는다.

---

### NOTIF-LIST 내 요소 — 알림 상세 다이얼로그

**노출 위치**: 알림 행 본문 클릭. 대상이 바뀌면 새로 마운트해 상태가 남지 않는다. 목록이 갱신돼 대상 행이 사라져도 팝업은 스냅샷을 들고 있어 저절로 닫히지 않는다.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 알림 전문 표시 | 그룹·종류 라벨("업무 · 마감일 변경" 꼴)·**제목 전문**(목록에서는 1줄로 잘린다)·본문·읽음 상태 배지·묶음 건수 배지·"다시 알림" 배지·스누즈 만료 배지 | F-NTF-05 |
| 도착·읽음 시각 | 도착은 절대 시각과 상대 시각을 함께, 읽었으면 읽음 시각을 추가로 적는다. 목록 행과 같은 수신자 시간대·같은 "지금" 기준을 공유해 두 표면의 표기가 갈리지 않는다 | F-NTF-05 |
| 선택적 바로가기 | 하단에 "닫기"와 바로가기 버튼 2개. 바로가기 라벨은 딥링크에서 파생한다 — 쿼리에 task가 있으면 "업무 상세 열기", 아니면 "{화면명} 열기", 미등록 경로면 "바로가기". **누르지 않으면 이 화면에 머문다**. 이동 전에 팝업을 닫아 뒤로 돌아왔을 때 떠 있던 팝업이 남지 않게 한다 | F-NTF-05 |

**주요 UI 요소**: 그룹 톤 아이콘, 종류 라벨, 제목 전문, 배지 줄, 본문, 도착·읽음 메타, 닫기·바로가기 버튼.

**상태·에러**: 스누즈·삭제 같은 행 액션은 여기 두지 않는다(팝업 안에 또 팝업을 띄우지 않는 원칙에 따라 목록 행 메뉴가 계속 담당한다). 본문이 길어지면 팝업이 늘어나되 줄바꿈으로 흘러가며 내부 스크롤 축을 만들지 않는다.

**데이터 연동**: 목록이 이미 가진 알림 행 스냅샷에서 파생(별도 조회 없음). 여는 시점의 읽음 처리는 markNotificationsRead → **notifications**(read_at).

---

## 알림 kind 전수 (17종)

**이 표는 낡았다** — kind는 현재 **29종**이고(이 문서 도입부·정본과 어긋난다) 스누즈 열은 2026-08-07 개정으로 **전 kind가 O**다. kind 전수·그룹·발화원의 정본은 [../02_features/15_notifications.md](../02_features/15_notifications.md)이며, 아래 표는 화면 표기 참고용 발췌로만 본다.

| # | kind | 화면 라벨 | 그룹 | 스누즈 | 발화원 | 딥링크 |
|---|---|---|---|:---:|---|---|
| 1 | TASK_ASSIGNED | 업무 배정 | 업무 | O | 트리거 notify_task_activity(task_activities INSERT: CREATED·PROMOTED_FROM_ISSUE·ASSIGNED) | /board?task={id} |
| 2 | TASK_UNASSIGNED | 담당 이관 | 업무 | O | 〃 ASSIGNED(from_value) | /board?task={id} |
| 3 | TASK_DUE_CHANGED | 마감일 변경 | 업무 | O | 〃 DUE_DATE_CHANGED | /board?task={id} |
| 4 | TASK_STATUS_CHANGED | 상태 변경 | 업무 | O | 〃 STATUS_CHANGED | /board?task={id} |
| 5 | HANDOVER_RECEIVED | 업무 인수 | 업무 | O | RPC handover_user(definer, 내부 직접 push) | /board |
| 6 | ISSUE_REPORTED | 이슈 보고 | 이슈·댓글 | O | 트리거 notify_task_issue(INSERT) — 담당자+관할 리더 각각 push | /board?task={id} |
| 7 | ISSUE_RESOLVED | 이슈 해결 | 이슈·댓글 | O | 〃 UPDATE OF status(→RESOLVED) | /board?task={id} |
| 8 | COMMENT_ADDED | 새 댓글 | 이슈·댓글 | O | 트리거 notify_task_comment(INSERT) — 코얼레싱(dedupe_key=COMMENT_ADDED:{task_id}) | /board?task={id} |
| 9 | ATTACHMENT_ADDED | 파일 첨부 | 이슈·댓글 | O | 트리거 notify_task_attachment(INSERT) — 코얼레싱 | /board?task={id} |
| 10 | TEAM_ASSIGNED | 팀 배정 | 팀·계정 | O | 트리거 notify_team_member(INSERT) | /dashboard |
| 11 | TEAM_MEMBER_JOINED | 팀원 배정 | 팀·계정 | O | 〃 INSERT 후 리더 루프 | /team?member={uid} |
| 12 | TEAM_REMOVED | 팀 배정 해제 | 팀·계정 | O | 〃 DELETE | /dashboard |
| 13 | ROLE_CHANGED | 역할 변경 | 팀·계정 | O | 〃 UPDATE OF role | /dashboard |
| 14 | MEMBER_ONBOARDED | 온보딩 완료 | 팀·계정 | O | RPC complete_onboarding(definer, 리더 루프+admin 루프) | /team?member={uid} |
| 15 | ACCOUNT_REACTIVATED | 계정 재활성화 | 팀·계정 | O | **Route Handler** POST /api/admin/reactivate(service role, notifications 직접 insert — push_notification 미경유) | /dashboard |
| 16 | LEAVE_REGISTERED | 휴가 등록 | 휴가 | O | statement 트리거 notify_leave_inserted/updated — dedupe_key로 리더별 1건 집약 | /team?member={uid} |
| 17 | LEAVE_CANCELED | 휴가 취소 | 휴가 | O | statement 트리거 notify_leave_deleted | /team?member={uid} |

**공통 억제 가드**(private.push_notification 내부, ACCOUNT_REACTIVATED 제외 전 kind 적용): ① p_user_id is null → 무발송 ② actor_id=user_id(자기 행위) → 무발송 ③ 수신자 비활성(banned_until 유효 또는 deleted_at not null) → 무발송. 행위자 표시명({actor} 자리)은 발화 시점에 private.notify_person_label로 해석해 title/body에 **스냅샷으로 박아 저장**한다(이후 팀이 바뀌어도 과거 알림은 그대로).

**스누즈 가능은 kind 전체다**(2026-08-07 — SNOOZABLE_KINDS 상수 삭제). 종전에는 행동 요구형만 대상이라 계정에 따라 스누즈가 한 번도 노출되지 않았다(정본 [../02_features/15_notifications.md](../02_features/15_notifications.md) "스누즈 대상"). 그룹 필터 칩 순서: 업무 → 이슈·댓글 → 팀·계정 → 휴가.

**⚠ 실측 정정**: MEMBER_ONBOARDED admin축 딥링크는 구 설계 원안(/admin/users)과 다르게 **/team?member={uid}**로 통일돼 있다.

---

## 미읽음 배지(전역 소비처)

| 소비처 | 노출 위치 | 정본 |
|---|---|---|
| Sidebar.NavUnreadBadge | 데스크톱 좌측 네비 "알림" 항목 우측 | F-NTF-10 |
| AppShell.TopbarBell | 모바일 앱바 우측 벨(데스크톱은 앱바 자체가 숨겨짐) | F-NTF-10 |

두 곳 모두 count===null(로딩)이거나 count≤0이면 배지 자체를 렌더하지 않는다(빈 배지가 "0건 있음"으로 오독되는 것 방지). 99 초과는 "99+". 정본은 [01_standards.md](./01_standards.md) §4(3섹션 13항목)와 [../02_features/11_common.md](../02_features/11_common.md)(F-CMN-03·04)가 공유한다.

## 미구현 잔여 (참고 — 정본은 [01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md))

크론형 kind(마감 임박·다이제스트·초대 만료·발송 실패 알림) · activity_prefs 그룹별 메일/인앱 토글 · 알림 메일 병행 · 읽음 후 90일 보존 정리 크론은 이번 라운드에 없다. 알림 발화는 전부 무조건(설정 게이트 없음)이다.
