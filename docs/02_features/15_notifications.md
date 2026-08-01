# NTF — 알림

> **대상**: 알림(NTF) 기능 명세
> **작성일**: 2026-07-29
> **원천**: db_migration/0600~0602·0610·0620 · daylog/src/lib/types.ts · daylog/src/lib/notifications/meta.ts · daylog/src/components/notifications · daylog/src/lib/realtime/notifications.ts · daylog/src/lib/data/mutations/notifications.ts
> **개정일**: 2026-08-01 — 행 열기 동작을 실측대로 정정(딥링크 이동이 아니라 읽음 처리 + 상세 팝업) · 알림 상세 다이얼로그를 기능으로 신설 등재 · kind 17종 확정(meta.ts 주석의 "18항목"은 오류) · 기능 ID 재채번

인앱 알림 단일 채널이다(메일 병행 없음). 알림센터(NOTIF-LIST · /notifications)는 역할 게이트 없이 전원이 접근하는 사적 수신함이며 격리는 RLS(수신자 = 세션 사용자)가 강제한다. 기록 경로는 private.push_notification(security definer) 단일 진입점과 계정 재활성화 1건만 예외로 쓰는 service role 직접 insert뿐이며, notifications 테이블에는 INSERT 정책이 없다(append-only 원장 관례). 사용자는 read_at·snooze_until 2컬럼만 갱신할 수 있고 나머지 11컬럼은 BEFORE UPDATE 가드가 잠근다. 스누즈는 알림별 서버 영속 축 하나뿐이며 전역 스누즈 시간 설정은 없다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-NTF-01** | 알림센터 화면·탭 3종(전체/미읽음/스누즈됨·건수) | /notifications에 "알림" 헤더와 안내 문구를 둔다. 탭 3종(전체/미읽음/스누즈됨)마다 현재 그룹 필터를 반영한 건수를 라벨에 붙인다(쪽 크기 1의 별도 조회로 취득). 미읽음은 읽지 않았고 스누즈가 걸리지 않았거나 만료된 것, 스누즈됨은 읽지 않았고 스누즈 시각이 아직 남은 것이며 탭 변경 시 쪽을 0으로 리셋한다 | P0 |
| **F-NTF-02** | 그룹 필터 칩(서버측 kind 필터) | 전체 + 4종(업무/이슈·댓글/팀·계정/휴가) 칩으로 그룹에 속한 kind 목록을 **서버측**에서 좁힌다(클라이언트 필터가 아니다). 변경 시 쪽을 0으로 리셋한다 | P1 |
| **F-NTF-03** | 무스크롤 쪽 나눔(가용 높이 실측 행수·위치 보존) | 목록은 스크롤 축 없이 내용 높이만큼 차오르고, 쪽당 행 수를 패널의 실제 가용 CSS 높이와 표본 행 높이에서 연속 산출한다(하한 5·상한 30·기본 8). 창 크기 변화와 패널 리사이즈, 렌더 행 수 변화가 재측정을 부른다. 하단에 "총 n건 · p/P쪽" + 이전/다음을 두며, 쪽 크기가 바뀌면 보던 첫 항목 인덱스를 새 쪽 크기로 환산해 쪽 번호를 옮긴다(단순 클램프가 아니다) | P0 |
| **F-NTF-04** | 알림 행 열기(읽음 처리 + 상세 팝업)·읽음/안읽음 토글·모두 읽음 | 행 본문을 누르면 **화면을 옮기지 않고** 미읽음이면 읽음 처리를 보내고(응답을 기다리지 않는다) 곧바로 상세 팝업을 연다 — 읽음 처리 실패는 토스트로만 알린다. 읽음/안읽음 토글은 행 우측 아이콘으로 상태를 반전한다. "모두 읽음"은 미읽음 전체(**스누즈 중인 것도 포함**)를 읽음 처리하며 전역 미읽음이 0이면 버튼이 비활성이다(현재 필터와 무관한 전역 판정) | P0 |
| **F-NTF-05** | 알림 상세 다이얼로그·연결 화면 바로가기 | 그룹 톤 아이콘 + "{그룹 라벨} · {종류 라벨}" + 제목 전문을 헤더에 두고, 읽음 상태 배지(미읽음/읽음)·묶음 건수·"다시 알림"·"…까지 스누즈" 배지를 나란히 보인다. 본문은 줄바꿈을 보존해 전문으로 표시하고 도착 시각(절대+상대)과 읽음 시각을 메타로 붙인다. 하단 액션은 "닫기"와 바로가기 버튼이며 **바로가기 버튼은 항상 렌더되지만 이동은 누를 때만** 일어난다(팝업을 먼저 닫고 이동). 버튼 라벨은 연결 경로에서 파생한다 — 쿼리에 태스크가 실려 있으면 "업무 상세 열기", 등록된 화면 경로면 "{화면명} 열기", 미등록 경로면 "바로가기"다 | P0 |
| **F-NTF-06** | 알림별 스누즈 4종 프리셋·해제(서버 영속 단일 축·내일 아침 산식) | 행 메뉴에서 "30분 뒤 다시 알림 / 1시간 뒤 다시 알림 / 3시간 뒤 다시 알림 / 내일 아침 · {해석된 시각}" 4종 프리셋을 제공한다. **행동 요구형 4종**(업무 배정·마감일 변경·업무 인수·이슈 보고)이면서 미읽음이고 아직 스누즈 중이 아닐 때만 메뉴에 노출한다. 스누즈는 알림 행의 스누즈 시각 컬럼 **서버 영속 단일 축**이며 전역 스누즈 시간 설정은 없다. "내일 아침"은 수신자 시간대 기준 다음 영업일(주말 스킵, 공휴일은 스킵하지 않음) 근무 시작 시각이다. 해제는 "스누즈 해제 · 지금 다시 알림"으로 되돌린다 | P0 |
| **F-NTF-07** | 알림 삭제(즉시 hard delete·문면 고지) | 메뉴 항목 "삭제 · 되돌릴 수 없습니다"(danger·구분선 뒤)로 확인 팝업 없이 즉시 hard delete한다 — 실행 취소는 없으며 되돌릴 수 없음을 항목 문면에 명시하는 방식으로 안내한다(팝업 내 팝업 금지 원칙) | P1 |
| **F-NTF-08** | 알림 행 표시·상대 시각(수신자 tz·1분 tick·재부상 배지) | 그룹 톤 아이콘 + (미읽음 점) + 제목(1줄 말줄임) + 묶음 건수 배지 + "다시 알림" 배지(스누즈 만료 미읽음) + "…까지 스누즈" 배지 + 본문 1줄 + 상대 시각(title에 절대 시각)을 표시한다. 열기 버튼과 액션 영역은 형제로 두어 인터랙티브 요소가 중첩되지 않게 한다. 상대 시각은 수신자 시간대 기준 "방금/n분 전/n시간 전(당일 한정)/어제/M월 d일"이며 화면에 머무는 동안 1분마다 갱신한다 | P0 |
| **F-NTF-09** | 실시간 도착·자동 갱신·도착 토스트("보기") | 셸에 1회 마운트되는 무표시 브리지가 수신자별 채널을 구독해 INSERT/UPDATE/DELETE마다 목록·미읽음 배지 캐시를 무효화한다. 새 알림 도착 시 제목 한 줄 토스트(info) + "보기" 액션으로 그 알림의 연결 경로로 이동한다(액션 있는 토스트라 6초 유지) | P0 |
| **F-NTF-10** | 미읽음 배지(네비·앱바 — 미읽음∧비스누즈·99+·0 미표시) | 벨·네비 배지용 미읽음 수를 개수 전용 조회로 가져오며 판정식이 미읽음 탭과 동일해(미읽음 ∧ 비스누즈) 배지·목록 불일치가 없다. 99 초과는 "99+", 0이거나 로딩 중이면 배지 자체를 렌더하지 않는다. 진입점은 데스크톱 사이드바·모바일 드로어의 "알림" 항목(역할 게이트 없음)과 모바일 앱바 벨이다 | P0 |
| **F-NTF-11** | 이벤트 알림 수신 17종(발화: 트리거 11·RPC 2·라우트 1 — 억제 3종·코얼레싱·익명화 라벨) | kind는 17종·그룹 4종(업무 5·이슈·댓글 4·팀·계정 6·휴가 2)이다. 발화원은 DB 트리거 11개(테이블 7종에 부착)·RPC 2개(handover_user·complete_onboarding — definer 함수 본문에서 직접 push)·Route Handler 1개(계정 재활성화 — service role이 push_notification을 거치지 않고 직접 insert)다. 따라서 **DB 함수 본문에 발화 경로가 있는 kind는 16종**이고 나머지 1종은 앱 서버가 만든다. 공통 억제 가드(계정 재활성화 제외)는 ①수신자 없음 ②자기 행위 ③수신자 비활성 3종이다. 새 댓글·파일 첨부는 중복 키로 코얼레싱(묶음 건수 누적)하고 휴가 등록·취소는 1개 statement당 리더별 1건으로 집약한다. 행위자 표시명은 발화 시점에 익명화 라벨(실명/관리자/팀장/팀원)로 스냅샷 저장해 이후 팀 변경이 과거 알림에 소급되지 않는다 | P0 |
| **F-NTF-12** | 빈 상태 4종·로딩·연타 잠금·메뉴 방향 전환 | 필터별(분류 선택/미읽음 없음/스누즈 없음/전체 없음) 4종 빈 상태 문구를 우선순위대로 두고, 조회 중 로딩 스켈레톤(쪽 이동 시 이전 쪽 유지)을 보인다. 행 단위 변이가 왕복 중이면 그 행의 모든 액션·메뉴 항목을 잠그며(연타 방지), 목록 아래 절반 행은 메뉴를 위로 펼친다(셸이 넘침을 감춰 아래로 펴면 잘리기 때문) | P1 |

---

## 알림 kind 전수 (17종)

| kind | 라벨 | 그룹 | 발화원 | 스누즈 |
|------|------|------|--------|:------:|
| TASK_ASSIGNED | 업무 배정 | task | 트리거 notify_task_activity(task_activities INSERT — CREATED·PROMOTED_FROM_ISSUE·ASSIGNED) | O |
| TASK_UNASSIGNED | 담당 이관 | task | 〃(ASSIGNED, 구 담당자) | X |
| TASK_DUE_CHANGED | 마감일 변경 | task | 〃(DUE_DATE_CHANGED) | O |
| TASK_STATUS_CHANGED | 상태 변경 | task | 〃(STATUS_CHANGED) | X |
| HANDOVER_RECEIVED | 업무 인수 | task | RPC handover_user(definer, 함수 본문 직접 push) | O |
| ISSUE_REPORTED | 이슈 보고 | issue_comment | 트리거 notify_task_issue(task_issues AFTER INSERT) | O |
| ISSUE_RESOLVED | 이슈 해결 | issue_comment | 〃(UPDATE OF status → RESOLVED) | X |
| COMMENT_ADDED | 새 댓글 | issue_comment | 트리거 notify_task_comment(task_comments AFTER INSERT, 코얼레싱) | X |
| ATTACHMENT_ADDED | 파일 첨부 | issue_comment | 트리거 notify_task_attachment(task_attachments AFTER INSERT, 코얼레싱) | X |
| TEAM_ASSIGNED | 팀 배정 | team_account | 트리거 notify_team_member(team_members AFTER INSERT) | X |
| TEAM_MEMBER_JOINED | 팀원 배정 | team_account | 〃(INSERT 후 리더 루프) | X |
| TEAM_REMOVED | 팀 배정 해제 | team_account | 〃(AFTER DELETE) | X |
| ROLE_CHANGED | 역할 변경 | team_account | 〃(UPDATE OF role) | X |
| MEMBER_ONBOARDED | 온보딩 완료 | team_account | RPC complete_onboarding(definer, 리더+admin 이중 루프) | X |
| ACCOUNT_REACTIVATED | 계정 재활성화 | team_account | Route Handler POST /api/admin/reactivate(service role 직접 insert — push_notification 미경유) | X |
| LEAVE_REGISTERED | 휴가 등록 | leave | statement 트리거 notify_leave_inserted/updated(leaves, transition table) | X |
| LEAVE_CANCELED | 휴가 취소 | leave | statement 트리거 notify_leave_deleted(leaves, transition table) | X |

스누즈 가능은 **4종뿐**이다. 그룹 필터 칩 순서는 업무 → 이슈·댓글 → 팀·계정 → 휴가다. 알림 종류는 enum이 아니라 text 컬럼이며 미상 값은 화면이 업무 그룹·"알림" 라벨로 흡수한다.

---

## 스누즈·재부상 규칙

- 스누즈는 알림 행의 스누즈 시각 단일 축이다. 재발화 시 동일 중복 키 이벤트가 오면 코얼레싱 UPDATE가 스누즈를 풀어 자동으로 재부상한다(중복 키가 없는 kind는 이 경로가 없다 — 같은 kind가 재발화해도 새 행이 생길 뿐 기존 스누즈 행은 그대로 남는다).
- 재부상은 **조회 시점 필터만**으로 판정한다(서버 발화 없음, pg_cron 미사용). 화면을 켜 둔 채 스누즈 만료 시각을 지나도 실시간으로 자동 갱신되지 않으며, 탭 전환·라우트 재진입·실시간 이벤트가 있어야 반영된다.
- "내일 아침" 산식은 profiles.work_start(기본 09:00)만 사용한다 — 그날의 daily_work_schedules(자율출근 일별 근무시간)는 반영하지 않는다.

---

## 관련 테이블

**notifications**(14컬럼 — 수신자·kind·행위자·태스크·제목·본문·연결 경로·중복 키·묶음 건수·읽음 시각·스누즈 시각 등). 사용자가 갱신할 수 있는 것은 읽음 시각·스누즈 시각 **2컬럼**이고 나머지 **11컬럼**은 컬럼 가드가 잠근다. INSERT 정책이 없어 사용자 세션은 알림을 만들 수 없다.

함수: **private.push_notification**(단일 진입점·definer) · **private.notify_person_label**(익명화 라벨) · **private.notify_status_label**. 트리거: **notify_task_activity** · **notify_task_issue** · **notify_task_comment** · **notify_task_attachment** · **notify_team_member** · **notify_leave_inserted** · **notify_leave_updated** · **notify_leave_deleted** · **notifications_column_guard**. 정본은 [../05_database/13_notifications.md](../05_database/13_notifications.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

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
