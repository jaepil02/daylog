# 15. 보드 · 태스크(BOARD · TASK) 상세 테스트 케이스

> **대상**: DayLog 보드·태스크 도메인 — 기능 26개(F-BOARD-01~17 · F-TASK-01~09) · 요구사항 40개(REQ-BOARD-01~26 · REQ-TASK-01~14)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). 태스크 실투입의 기대값을 **항목이 놓인 슬롯당 30분**으로 뒤집고 member_task_entries 반환 컬럼을 engaged_minutes로 갱신했다(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). 컬럼 가드 잠금이 **6컬럼**(+ start_date · due_date)이 되어 **TC-BOARD-11-S1(팀원의 set_task_dates 호출 거부)을 신설**하고 TC-BOARD-04-X3·TC-BOARD-14-S3의 컬럼 수 서술을 갱신했다. 도메인 TC 213 → **214**
> **개정일**: 2026-07-26 — TC-TASK-01-N1·TC-BOARD-15-X1을 제자리 패널·팝업 무스크롤 절대 판정으로 개정
> **원천**: [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) · [../03_requirements/07_board_tasks.md](../03_requirements/07_board_tasks.md) · [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../06_api/06_board_tasks.md](../06_api/06_board_tasks.md) · [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md) · [../../0724_meet.md](../../0724_meet.md) 요구 4·8·12·13 · [01_test_strategy.md](./01_test_strategy.md)

업무 허브 4탭(칸반·할일·간트·WBS)과 태스크 상세를 덮는다. 이 도메인의 검증에서 화면이 거짓말하는 지점은 넷이다 — ① **갱신 행 수**(카드가 제자리에 앉으면 1행 갱신인지 전량 갱신인지 구별되지 않는다) ② **계층 가드**(가시성 밖 태스크를 부모로 지정하면 조상 사슬이 짧게 보여 3단계 상한이 우회된다) ③ **완료 시각 조작**(DONE 유지 상태에서 completed_at을 옮기면 계획 이행률·납기 준수율이 만들어진다) ④ **타인 태스크 투입 시간**(잘못된 함수를 부르면 0이 아니라 열람자 자신의 분이 나온다). 넷 다 에러 없이 통과하므로 DB 대조가 유일한 판정 수단이다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-1 계정 매트릭스와 §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | M1(T1 팀원 · 담당자) · L1(T1 팀장) · A1(관리자) · L2(T2 팀장 — 교차 팀) · M2(T2 팀원) |
| 태스크 | T1 팀 태스크 6건(4상태 분포 · sort_key 동률 1쌍 포함) · **M1의 개인 태스크(team_id NULL) 1건** · M2 담당 태스크 1건 |
| 계층 | 3단계 트리 1개(루트 1 · 2단 2 · 3단 2) · **가시성 밖 태스크 1건**(부모 지정 우회 시도용) |
| 기간 | start_date·due_date 보유 4건 · 한쪽만 있는 1건 · 둘 다 없는 1건 · 오늘 마감 1건 · 기한 초과 1건 |
| 공수 | estimated_minutes·difficulty 보유 3건(difficulty 1·3·5) |
| 연결 기록 | M1의 태스크 A에 연결된 work_log_entries 다수(여러 일자 · 항목 2개 슬롯 포함) · **L1 자신도 태스크 A에 적은 항목 1건**(오호출 검출용) |
| 이슈 | M1 태스크에 OPEN 2건 · RESOLVED 1건(**resolution 기록 완료** — 재기록 거부 검증용) · **승격 완료 1건**(재승격 시도용) |
| 댓글 | M1 태스크에 진행 코멘트 2건(issue_id NULL) · 이슈 스레드 댓글 1건(issue_id NOT NULL) · **M2 담당 태스크(비가시)에 댓글 1건**(가시성 상속 검증용) |
| 첨부파일 | L1이 업로드한 정상 첨부 2건 · **10MB 초과 파일 1개**(업로드 거부 검증용) · **비허용 MIME 파일 1개** · M2 담당 태스크(비가시)의 첨부 1건 |
| 대량 데이터 | 카드 200장 이상(페이지네이션·스크롤 격리 검수용) |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. **L1이 태스크 A에 자기 기록을 적어 둔 픽스처가 TC-TASK-02-S2의 성립 조건**이다 — 이것이 없으면 오호출이 0을 반환해 정상처럼 보인다.

---

## F-BOARD-01 4단계 칸반 보드  P0

**근거 REQ**: REQ-BOARD-01(BACKLOG·TODO·IN_PROGRESS·DONE 4컬럼 · 컬럼 안 sort_key, id 순 · **단일 범위 쿼리 1회** · 컬럼별 개별 조회 미도입) · REQ-BOARD-02(데스크톱 2×2 또는 4열 · 768px 미만 세로 스택 · 375px 잘림 없음 · 카드 메뉴가 주 경로)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-01-N1 | 정상 | P0 | 4상태 태스크 존재 | /board 진입 | 4컬럼에 카드 배치 | task_status enum 4값과 컬럼이 1:1 대응 | F-BOARD-01·REQ-BOARD-01 |
| TC-BOARD-01-N2 | 정상 | P0 | sort_key 동률 1쌍 | 새로고침 반복 | 순서가 매번 동일 | ORDER BY sort_key, id — **sort_key에 UNIQUE가 없어 동률이 가능**하므로 id가 정렬을 결정적으로 만든다 | REQ-BOARD-01 |
| TC-BOARD-01-C1 | 동시성·정합 | P0 | 카드 200장 | 로드 시 요청 수 측정 | — | **단일 범위 쿼리 1회** — 컬럼별 개별 조회가 0건이다. 4회 조회해도 화면은 정상으로 보인다 | REQ-BOARD-01·REQ-GLB-16 |
| TC-BOARD-01-B1 | 경계 | P1 | 뷰포트 768 경계 | 767·768에서 확인 | 768에서 4열·767에서 세로 스택 | 오프바이원 0건 | REQ-BOARD-02·REQ-CMN-10 |
| TC-BOARD-01-X1 | 엣지 | P1 | 뷰포트 375px | /board 진입 | 카드 내용이 잘리지 않는다 | body 가로 오버플로 0 | REQ-BOARD-02·REQ-NFR-03 |
| TC-BOARD-01-X2 | 엣지 | P1 | 빈 컬럼 존재 | /board 진입 | 빈 상태 안내 | 컬럼 자체는 렌더링된다 | REQ-BOARD-01·REQ-CMN-07 |
| TC-BOARD-01-S1 | 보안 | P0 | M2 세션 | M1 태스크가 보이는지 확인 | 보이지 않는다 | tasks_select — M2는 T2 소속이라 is_my_member(M1) 거짓 | REQ-BOARD-01·REQ-GLB-02 |

---

## F-BOARD-02 태스크 생성 · 수정 · 삭제  P0

**근거 REQ**: REQ-BOARD-03(제목 1~100자 필수·설명·상태·우선순위·마감일·시작일·제한 시간 > 0·난이도 1~5·담당자·팀 Zod 검증 · 마감 < 시작 board.invalid_date_range(422) · 미정의 상태 board.invalid_status(422) · **생성은 팀장·관리자 전용**) · REQ-BOARD-04(**DELETE는 관할 팀장·관리자 전용** — 담당자 본인에게도 미확장 · 삭제 시 연결 항목 task_id는 NULL)

이 절의 생성·삭제 권한은 결정1·결정2(2026-07-26)로 뒤집혔다 — 팀원(담당자 본인)의 생성·삭제 경로는 더 이상 없고, 생성·삭제 모두 tasks_insert·tasks_delete의 **is_my_member 단일 축**으로 판정된다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-02-N1 | 정상 | P0 | **L1(팀장) 세션** | 태스크 생성 | 카드 추가 | tasks 1행 · **created_by = L1(트리거 강제)** · status BACKLOG 기본 · sort_key 부여 · completed_at NULL | F-BOARD-02·REQ-BOARD-03 |
| TC-BOARD-02-N2 | 정상 | P0 | 기존 태스크 | 필드 수정 | 반영 | 해당 행만 갱신 · updated_at 자동 갱신(set_updated_at) | REQ-BOARD-03 |
| TC-BOARD-02-B1 | 경계 | P0 | — | 제목 1자·100자 / 0자·101자 | 성공 / 오류 | CHECK 1~100자 · common.validation_failed(400) | REQ-BOARD-03 |
| TC-BOARD-02-B2 | 경계 | P1 | — | estimated_minutes 1 / 0·음수 | 성공 / 오류 | CHECK > 0 | REQ-BOARD-03 |
| TC-BOARD-02-B3 | 경계 | P1 | — | difficulty 1·5 / 0·6 | 성공 / 오류 | CHECK 1~5 | REQ-BOARD-03 |
| TC-BOARD-02-E1 | 오류 | P0 | — | 마감일 < 시작일로 저장 | 오류 통지 | board.invalid_date_range(422) | REQ-BOARD-03 |
| TC-BOARD-02-E2 | 오류 | P0 | — | 정의되지 않은 상태 값으로 전이 시도 | 오류 통지 | board.invalid_status(422) | REQ-BOARD-03 |
| TC-BOARD-02-N3 | 정상 | P0 | **L1(팀장) 세션 · M1 담당 태스크** | **L1이 삭제** | 카드 제거 | tasks 행 제거 — **팀장이 팀원 담당 태스크를 삭제하면 허용**된다(tasks_delete USING is_my_member(tasks.user_id)) | REQ-BOARD-04 |
| TC-BOARD-02-S1 | 보안 | P0 | **M1(팀원) 세션** | **자기 담당 태스크 삭제 시도** | 삭제 버튼 미노출 + 직접 호출 거부 | **거부 — board.delete_forbidden(403)**. tasks_delete USING is_my_member(tasks.user_id) — 담당자 본인은 리딩 팀이 없어 항상 거짓이다. **결정2로 삭제가 생성과 같은 축(is_my_member)에 오르며 팀원은 자기 담당 태스크조차 삭제하지 못한다** | REQ-BOARD-04 |
| TC-BOARD-02-S2 | 보안 | P0 | **M1(팀원) 세션** | **tasks INSERT를 직접 호출**(team_id = T1) | 생성 진입점 미노출 + 직접 호출 거부 | **거부 — board.create_forbidden(403)**. tasks_insert가 리더·admin 단일 분기라 팀원은 is_my_member(자기 자신)이 항상 거짓이다 | REQ-BOARD-03 |
| TC-BOARD-02-S3 | 보안 | P0 | **M1(팀원) 세션** | **개인 태스크(team_id NULL)로 tasks INSERT 시도** | 생성 진입점 미노출 + 직접 호출 거부 | **거부 — board.create_forbidden(403)**. is_my_member(자기 자신)이 거짓이라 team_id가 NULL이어도 통과하지 않는다 — **결정1의 "개인 태스크도 금지"가 여기서 실증된다** | REQ-BOARD-03 |
| TC-BOARD-02-X1 | 엣지 | P0 | **L1(팀장) 세션 · 연결 기록이 있는 M1 담당 태스크** | **L1이 삭제** | 기록은 남는다 | **work_log_entries.task_id만 NULL**이 되고 항목·슬롯 행은 보존된다 | REQ-BOARD-04·REQ-BOARD-24 |
| TC-BOARD-02-S4 | 보안 | P0 | M2 세션 | M1 태스크 UPDATE 시도 | 해당 경로 없음 | 0행 → common.not_found(404) | REQ-BOARD-03·REQ-GLB-02 |

---

## F-BOARD-03 드래그 상태 · 순서 변경  P0

**근거 REQ**: REQ-BOARD-05(컬럼 간 드래그는 status · 컬럼 내는 sort_key · **둘 다 move_task RPC 1회** · DONE 출입은 completed_at 동기화 트리거 · 전 전이는 이력에) · REQ-BOARD-06(카드 메뉴 대체 경로 상시 제공 · 드래그를 유일 수단으로 두지 않음 · 대체 경로도 같은 RPC)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-03-N1 | 정상 | P0 | BACKLOG 카드 | TODO 컬럼으로 드래그 | 카드 이동 | status·sort_key가 **한 RPC 호출**로 함께 갱신 — 상태와 순서가 따로 저장되는 중간 상태가 없다 | F-BOARD-03·REQ-BOARD-05 |
| TC-BOARD-03-N2 | 정상 | P0 | 같은 컬럼 카드 | 컬럼 안에서 순서 변경 | 재배치 | sort_key만 갱신 | REQ-BOARD-05 |
| TC-BOARD-03-T1 | 상태전이 | P0 | IN_PROGRESS 카드 | DONE으로 이동 | 완료 표시 | **completed_at = now()**(sync_completed_at 트리거) | REQ-BOARD-05 |
| TC-BOARD-03-T2 | 상태전이 | P0 | DONE 카드 | IN_PROGRESS로 되돌림 | 진행으로 표시 | **completed_at NULL 복원** | REQ-BOARD-05 |
| TC-BOARD-03-S1 | 보안 | P0 | **DONE 상태 유지** | completed_at을 임의 시각으로 직접 UPDATE | 해당 경로가 화면에 없다 | **거부 — NEW.completed_at이 OLD 값으로 덮어써진다.** 이 분기가 없으면 완료 시각을 기간 안팎으로 옮겨 **계획 이행률·납기 준수율을 조작**할 수 있다. 완료 시각 정정 수단을 두지 않는다(DONE 이탈 후 재진입이 정상 경로) | REQ-BOARD-05·REQ-EFF-01 |
| TC-BOARD-03-T3 | 상태전이 | P0 | 전이 발생 | 태스크 이력 확인 | STATUS_CHANGED 항목 | task_activities에 이전 값·이후 값과 함께 1행 | REQ-BOARD-05·REQ-TASK-04 |
| TC-BOARD-03-N3 | 정상 | P0 | 카드 존재 | **카드 메뉴**에서 목표 상태 선택 | 이동 | 대체 경로도 **같은 move_task RPC**를 호출한다 — 드래그를 유일 수단으로 두면 키보드·스크린 리더 사용자가 상태를 바꿀 수 없다 | REQ-BOARD-06·REQ-NFR-05 |
| TC-BOARD-03-N4 | 정상 | P1 | 카드 존재 | 키보드만으로 상태 변경 | 성공 | 대체 경로가 키보드로 도달 가능하다 | REQ-BOARD-06 |
| TC-BOARD-03-X1 | 엣지 | P1 | 빈 컬럼 | 카드를 빈 컬럼으로 이동 | 배치 | sort_key = 1000(빈 컬럼 경계) | REQ-BOARD-05 |

---

## F-BOARD-04 순서 갱신 행 수 최소화  P0

**근거 REQ**: REQ-BOARD-07(sort_key numeric fractional index · 이동 시 앞뒤 중간값으로 **이동 카드 1행만 UPDATE** · 정밀도 한계 도달 시 해당 컬럼만 재배열 · 재배열 후에도 산출 불가면 board.invalid_sort_key(422))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-04-C1 | 동시성·정합 | P0 | 컬럼에 카드 10장 | 중간 위치로 카드 1장 이동 | 카드가 드롭 지점에 앉는다 | **updated_at이 바뀐 tasks 행이 정확히 1행**이다(AC-05). 화면은 전량 갱신이든 1행 갱신이든 똑같이 보인다 [DATA-BOARD-02] | F-BOARD-04·REQ-BOARD-07 |
| TC-BOARD-04-B1 | 경계 | P0 | 빈 컬럼 | 카드 이동 | 배치 | sort_key = 1000 | REQ-BOARD-07 |
| TC-BOARD-04-B2 | 경계 | P0 | 맨 앞으로 이동 | 드롭 | 최상단 배치 | 뒤 이웃만 있으므로 **뒤 이웃 − 1000** | REQ-BOARD-07 |
| TC-BOARD-04-B3 | 경계 | P0 | 맨 뒤로 이동 | 드롭 | 최하단 배치 | 앞 이웃만 있으므로 **앞 이웃 + 1000** | REQ-BOARD-07 |
| TC-BOARD-04-B4 | 경계 | P0 | 두 카드 사이로 이동 | 드롭 | 사이에 배치 | **앞뒤 평균** | REQ-BOARD-07 |
| TC-BOARD-04-X1 | 엣지 | P1 | 같은 위치로 반복 삽입해 간격 소진 | 계속 이동 | 정상 배치 유지 | 정밀도 한계 도달 시 **해당 컬럼만 재배열**하고 이후 다시 1행 갱신으로 복귀한다 | REQ-BOARD-07 |
| TC-BOARD-04-E1 | 오류 | P2 | 재배열 후에도 키 산출 불가 상태 | 이동 | 오류 통지 | board.invalid_sort_key(422) — **정상 이동 경로에서는 발생하지 않는다** | REQ-BOARD-07 |
| TC-BOARD-04-X2 | 엣지 | P0 | L1(팀장) 세션 | M1 담당 카드 이동 | 이동 성공 | **이웃 축이 RLS 가시 범위**다 — 이웃 계산과 대상 조회 모두 정책에 맡겨야 호출자가 보던 컬럼과 서버가 세는 컬럼이 같아지고, 정책이 허용하는 이동이 404로 거부되지 않는다 | REQ-BOARD-07 |
| TC-BOARD-04-X3 | 엣지 | P1 | 이동 전후 | completed_at 확인 | 변하지 않는다 | move_task는 **status·sort_key만** 바꾼다 — DONE 출입 동기화는 트리거 담당이고 컬럼 가드의 **잠금 6컬럼**과도 무관하다 | REQ-BOARD-07 |

---

## F-BOARD-05 드래그 실패 복원  P1

**근거 REQ**: REQ-BOARD-08(서버 갱신 실패 시 원위치 복원 + 오류 통지 · 드래그 중 원본 반투명·오버레이·드롭 자리 표시 · 복원은 낙관 직전 스냅샷 · 성공·실패 후 태스크 캐시 무효화)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-05-N1 | 정상 | P1 | 카드 존재 | 드래그 시작 | 원본 반투명 · 오버레이 · 드롭 자리 표시 | 변이 없음(드래그 중) | F-BOARD-05·REQ-BOARD-08 |
| TC-BOARD-05-X1 | 엣지 | P0 | 서버 갱신이 실패하도록 유도 | 카드 이동 | **원위치 복원** + 오류 토스트 | tasks의 status·sort_key가 **변경되지 않는다**. 화면만 되돌아가고 행이 바뀌어 있으면 실패다 | REQ-BOARD-08·REQ-CMN-09 |
| TC-BOARD-05-C1 | 동시성·정합 | P1 | 이동 성공 | 재조회 | 화면과 서버가 일치 | 성공 후에도 태스크 캐시를 무효화한다 | REQ-BOARD-08 |
| TC-BOARD-05-C2 | 동시성·정합 | P1 | 이동 실패 | 재조회 | 화면과 서버가 일치 | 실패에도 캐시를 무효화한다 | REQ-BOARD-08 |
| TC-BOARD-05-X2 | 엣지 | P1 | 연속 드래그 2회 | 빠르게 두 번 이동 | 최종 상태가 서버와 일치 | 낙관 스냅샷이 겹쳐도 수렴한다 | REQ-BOARD-08 |
| TC-BOARD-05-X3 | 엣지 | P2 | 드래그 중 | 드롭 없이 취소(Esc) | 원위치 | 변이 없음 | REQ-BOARD-08 |

---

## F-BOARD-06 카드 시간 정보 표시  P1

**근거 REQ**: REQ-BOARD-09(제한 시간 + 실제 투입 시간 표시 · 실투입은 **투입 분 합**(그 태스크가 놓인 슬롯 수 × 30) · 집계는 DB 함수 · **카드마다 개별 조회 미도입** · 제한 시간 없으면 실투입만)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-06-N1 | 정상 | P1 | 제한 시간·연결 기록 보유 카드 | /board 진입 | 제한 시간과 실투입 함께 표시 | stats_task_minutes 반환과 일치 | F-BOARD-06·REQ-BOARD-09 |
| TC-BOARD-06-N2 | 정상 | P1 | 항목 2개 슬롯에 연결된 태스크 | 실투입 확인 | 그 슬롯 기여가 **30분** | **투입 분 합**이다 — 병행한 태스크에도 슬롯의 30분을 온전히 준다. 항목 수로 나누면 같은 태스크가 순차 진행일 때보다 짧게 잡혀 공수 정확도가 조기 완료로 위장된다 | REQ-BOARD-09·REQ-GLB-06 |
| TC-BOARD-06-C1 | 동시성·정합 | P0 | 카드 200장 | 로드 시 요청 수 측정 | — | **카드마다 개별 조회가 0건**이다. N+1이면 화면은 정상이지만 성능이 무너진다 | REQ-BOARD-09·REQ-GLB-16 |
| TC-BOARD-06-X1 | 엣지 | P1 | 제한 시간 없는 카드 | 확인 | 실투입만 표시 | 제한 시간 자리가 비어 있지 않고 아예 표시되지 않는다 | REQ-BOARD-09 |
| TC-BOARD-06-X2 | 엣지 | P1 | 연결 기록 없는 카드 | 확인 | 실투입 0으로 표시 | stats_task_minutes가 0분 태스크도 반환한다 | REQ-BOARD-09 |
| TC-BOARD-06-S1 | 보안 | P0 | L1 세션 | M1 담당 카드의 실투입 확인 | — | **이 값은 stats_task_minutes(invoker)로 채우지 않는다** — 타인 태스크에 호출하면 열람자 자신의 분이 나온다. 팀 맥락의 투입 시간은 팀 집계 함수 경유다(F-TASK-02 참조) | REQ-BOARD-09·REQ-TASK-03 |

---

## F-BOARD-07 마감 임박 강조 · 컬럼 카드 수  P2

**근거 REQ**: REQ-BOARD-10(오늘 마감·기한 초과를 색과 아이콘으로 구분 · 컬럼 헤더 카드 수 · 판정 기준일은 profiles.timezone 오늘 · **색만으로 구분하지 않고 텍스트·아이콘 병행** · DONE 컬럼은 초과 강조 제외)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-07-N1 | 정상 | P2 | 오늘 마감 카드 | /board 진입 | 강조 표시 | 기준일이 profiles.timezone 오늘이다 | F-BOARD-07·REQ-BOARD-10 |
| TC-BOARD-07-N2 | 정상 | P2 | 기한 초과 카드 | /board 진입 | 초과 표시 | 위와 동일 기준 | REQ-BOARD-10 |
| TC-BOARD-07-N3 | 정상 | P2 | 카드 다수 | 컬럼 헤더 확인 | 카드 수 표시 | 실제 행 수와 일치 | REQ-BOARD-10 |
| TC-BOARD-07-X1 | 엣지 | P2 | 기한 초과 + DONE 카드 | 확인 | **초과 강조가 없다** | 완료된 일을 지연으로 표시하지 않는다 | REQ-BOARD-10 |
| TC-BOARD-07-X2 | 엣지 | P2 | 강조 카드 | 표시 수단 확인 | 색 + **텍스트·아이콘 병행** | 색만으로 구분하면 색각 사용자가 판별할 수 없다 | REQ-BOARD-10·REQ-NFR-05 |
| TC-BOARD-07-Z1 | 시간대 | P2 | timezone 변경 후 | 경계 일자 카드 확인 | 새 시간대 기준으로 판정 | 기준일이 profiles.timezone을 따른다 | REQ-BOARD-10·REQ-GLB-03 |

---

## F-BOARD-08 업무 허브 4탭  P0

**근거 REQ**: REQ-BOARD-11(4탭 전환 · **같은 태스크 캐시 공유** · 뷰 전환 시 재조회 없음 · 한 뷰의 변이가 나머지 셋에 즉시 반영 · **/board/new 같은 별도 생성 페이지 미도입**) · REQ-BOARD-12(담당자·팀 필터 공통 · 탭 전환 후 유지 · URL 쿼리 동기화 · 탭마다 다른 필터 금지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-08-N1 | 정상 | P0 | — | 4탭 순회 | 칸반·할일·간트·WBS 전환 | /board · /board/todo · /board/gantt · /board/wbs | F-BOARD-08·REQ-BOARD-11 |
| TC-BOARD-08-C1 | 동시성·정합 | P0 | 위와 동일 | 전환 시 요청 수 측정 | — | **재조회 0건** — 네 뷰가 같은 태스크 캐시를 공유한다 | REQ-BOARD-11 |
| TC-BOARD-08-C2 | 동시성·정합 | P0 | 칸반에서 상태 변경 | 나머지 세 탭 확인 | 즉시 반영 | 같은 캐시라 한 뷰의 변이가 나머지에 전파된다 | REQ-BOARD-11 |
| TC-BOARD-08-X1 | 엣지 | P0 | — | /board/new 접근 | 존재하지 않는다 | **별도 생성 페이지를 두지 않는다** — 모달 단일 레이어 정책과 어긋나기 때문이다(미팅 요구 8) | REQ-BOARD-11·REQ-BOARD-22 |
| TC-BOARD-08-N2 | 정상 | P0 | L1 세션 | 담당자 필터 선택 후 탭 전환 | 선택 상태 유지 | URL 쿼리와 동기화된다 | REQ-BOARD-12 |
| TC-BOARD-08-C3 | 동시성·정합 | P0 | 필터 적용 상태 | 네 탭의 카드 수 대조 | 동일 | **탭마다 다른 필터를 갖지 않는다** — 같은 데이터의 네 표현이라 필터가 갈리면 뷰 간 카드 수가 어긋나 보인다 | REQ-BOARD-12 |
| TC-BOARD-08-X2 | 엣지 | P1 | 필터 적용 URL | 새로고침 | 필터 유지 | URL 쿼리에서 복원된다 | REQ-BOARD-12 |

---

## F-BOARD-09 할 일 뷰  P1

**근거 REQ**: REQ-BOARD-13(목록 형태 · **"할당받음"(본인 담당 + created_by 타인) 그룹을 최상위 고정** · 상태·우선순위·마감일 정렬 · 완료 항목 접기 · 서버 범위 조회 페이지네이션)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-09-N1 | 정상 | P1 | L1이 M1에게 할당한 태스크 존재 | M1 세션으로 /board/todo | **할당받음 그룹이 최상위** | 판정식은 그대로 둔다(user_id = 본인 AND created_by ≠ 본인). **결정1 이후 팀원 담당 태스크는 전부 created_by ≠ 본인**이 되므로, 팀원 화면에서는 담당 태스크 전체가 예외 없이 "할당받음" 그룹에 들어간다 — 이 그룹은 팀원 화면에서는 더 이상 구분 기능을 하지 않지만, 팀장·관리자가 **자기 자신에게** 할당한 태스크(created_by = 본인)를 이 그룹에서 제외하는 동작은 여전히 유효해 판정식을 바꾸지 않는다(TC-BOARD-09-X1 참조) | F-BOARD-09·REQ-BOARD-13 |
| TC-BOARD-09-N2 | 정상 | P1 | — | 상태·우선순위·마감일 정렬 각각 적용 | 정렬 반영 | 서버 정렬 결과와 일치 | REQ-BOARD-13 |
| TC-BOARD-09-N3 | 정상 | P1 | DONE 항목 존재 | 완료 항목 접기 | 접힘 | 표시 계층 처리 | REQ-BOARD-13 |
| TC-BOARD-09-B1 | 경계 | P1 | 태스크 200건 | 목록 확인 | 페이지 단위로 끊긴다 | **서버 범위 조회** — 반환 행 수가 페이지 크기를 넘지 않는다. 전량 로드 후 클라이언트 필터링이 아니다 | REQ-BOARD-13·REQ-CMN-05 |
| TC-BOARD-09-E1 | 오류 | P1 | — | 페이지 파라미터 범위 위반 | 오류 통지 | common.invalid_pagination(400) | REQ-BOARD-13·REQ-CMN-05 |
| TC-BOARD-09-X1 | 엣지 | P1 | **L1이 자기 자신에게 할당한 태스크만**(본인이 만든 본인 담당 — **결정1 이후 팀원은 이 조합을 만들 수 없다**) | **L1 세션**으로 /board/todo | 할당받음 그룹이 비어 있거나 표시되지 않는다 | created_by = 본인이므로 그룹 대상이 아니다 | REQ-BOARD-13 |

---

## F-BOARD-10 간트 차트 뷰  P1

**근거 REQ**: REQ-BOARD-14(start_date~due_date 막대 · 오늘 기준선·상태별 색상·진행률 · 날짜 하나가 없으면 막대 미생성 후 기간 미설정 표기 · 표시 기간 범위 단일 쿼리) · REQ-BOARD-15(**하위가 있는 상위 막대는 롤업**(최소 시작~최대 마감)이며 직접 편집 제외 · 휴가·공휴일 배경 밴드 · 판정 근거는 leaves·holidays 단일 정본)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-10-N1 | 정상 | P1 | 기간 보유 태스크 | /board/gantt | 막대·오늘 기준선·상태 색상·진행률 | start_date·due_date 값과 막대 범위가 일치 | F-BOARD-10·REQ-BOARD-14 |
| TC-BOARD-10-X1 | 엣지 | P1 | 시작일만 있는 태스크 | 확인 | 막대가 없고 **기간 미설정**으로 구분 표기 | 한쪽만으로 막대를 그리면 임의 종료일을 만들게 된다 | REQ-BOARD-14 |
| TC-BOARD-10-C1 | 동시성·정합 | P1 | 태스크 200건 | 로드 시 요청 수 측정 | — | 표시 기간 범위의 **단일 쿼리** | REQ-BOARD-14·REQ-GLB-16 |
| TC-BOARD-10-N2 | 정상 | P1 | 하위 2건을 가진 상위 태스크 | 확인 | 상위 막대가 **롤업 기간**(하위 최소 시작~최대 마감) | 상위의 자체 날짜가 아니라 하위 집계다 | REQ-BOARD-15 |
| TC-BOARD-10-X2 | 엣지 | P1 | 위 상위 태스크 | 막대 드래그 시도 | 편집되지 않는다 | 롤업 값은 **직접 편집 대상에서 제외**한다 | REQ-BOARD-15·REQ-BOARD-16 |
| TC-BOARD-10-N3 | 정상 | P1 | 기간 안에 휴가·공휴일 존재 | 확인 | 배경 밴드로 겹쳐 표시 | 판정 근거가 **leaves·holidays 단일 정본**이다 — 타임테이블·효율과 같은 결과여야 한다 | REQ-BOARD-15 |
| TC-BOARD-10-X3 | 엣지 | P1 | 뷰포트 375px | /board/gantt | 가로 스크롤 컨테이너 안에서만 스크롤 | 페이지 가로 오버플로 0 | REQ-BOARD-14·REQ-NFR-03 |

---

## F-BOARD-11 간트 기간 드래그 조정  P2

**근거 REQ**: REQ-BOARD-16(좌우 핸들로 시작·마감, 본체 드래그로 기간 전체 이동 · **set_task_dates RPC 1회로 1행만 갱신** · 마감 < 시작은 board.invalid_date_range(422) 후 원위치 복원 · 롤업 막대는 드래그 대상 아님 · 팀 태스크 기간 편집 권한)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-11-N1 | 정상 | P2 | 기간 보유 태스크 | 좌측 핸들 드래그 | 시작일 변경 | set_task_dates 1회 · **start_date·due_date를 함께 넘겨 쌍 불변식을 한 번의 UPDATE로 유지**한다 | F-BOARD-11·REQ-BOARD-16 |
| TC-BOARD-11-N2 | 정상 | P2 | 위와 동일 | 본체 드래그 | 기간 전체 이동 | 두 날짜가 함께 갱신 | REQ-BOARD-16 |
| TC-BOARD-11-C1 | 동시성·정합 | P2 | 위와 동일 | 이동 전후 갱신 행 수 확인 | — | **1행만 갱신** | REQ-BOARD-16 |
| TC-BOARD-11-E1 | 오류 | P2 | — | 마감이 시작보다 앞서도록 드래그 | 오류 통지 + 원위치 복원 | board.invalid_date_range(422) | REQ-BOARD-16 |
| TC-BOARD-11-E2 | 오류 | P2 | 가시 범위 밖 태스크 id | set_task_dates 호출 | 오류 통지 | **common.not_found(404)** — 조용히 성공시키면 클라이언트가 반영되지 않은 변경을 반영된 것으로 표시한다 | REQ-BOARD-16 |
| TC-BOARD-11-S1 | 보안 | P0 | **M1(담당자·팀원) 세션 · 자기 담당 T1 팀 태스크** | **set_task_dates를 직접 호출**해 기간 조정 시도 | 리사이즈 핸들·드래그 미활성(읽기 전용 렌더링) + 직접 호출 거부 | **거부 — team.field_locked(403)**. **RPC에 별도 권한 분기를 두지 않는다** — set_task_dates는 invoker라 그 UPDATE가 tasks_column_guard를 그대로 통과해야 하고, 기간 두 컬럼이 잠금 대상이므로 **가드가 잡는다**(D-18). RPC에 자체 판정을 넣으면 판정처가 둘이 되어 이후 개정에서 갈린다. 개인 태스크는 종전대로 소유자가 조정한다 | REQ-BOARD-16·REQ-TEAM-15 |
| TC-BOARD-11-X1 | 엣지 | P2 | 롤업 상위 막대 | 드래그 시도 | 편집 불가 | 드래그 대상이 아니다 | REQ-BOARD-16·REQ-BOARD-15 |

---

## F-BOARD-12 WBS 트리 뷰  P1

**근거 REQ**: REQ-BOARD-17(parent_id 자기참조 최대 3단계 트리 · **계층 코드는 저장하지 않고 조회 시 재귀 CTE로 계산** · 컬럼은 제목·담당자·상태·난이도·제한 시간·기간 · 트리 단일 조회) · REQ-BOARD-18(접기 상태 유지 · 가로 스크롤 시 제목 컬럼 고정 · 375px 가로 스크롤 컨테이너)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-12-N1 | 정상 | P1 | 3단계 트리 | /board/wbs | 계층 트리 표시 | wbs_tree 반환의 id·parent_id·depth·wbs_code·sort_path와 일치 | F-BOARD-12·REQ-BOARD-17 |
| TC-BOARD-12-N2 | 정상 | P1 | 위와 동일 | 계층 코드 확인 | 1 · 1.1 · 1.2.1 형식 | **재귀 CTE로 조회 시 계산**한다 | REQ-BOARD-17 |
| TC-BOARD-12-X1 | 엣지 | P0 | 트리 순서 변경 | 형제 순서를 바꾼 뒤 tasks 갱신 행 수 확인 | 코드가 새로 계산돼 표시 | **계층 코드 컬럼이 없다** — 저장하면 순서가 바뀔 때마다 전 행을 갱신해야 한다. 갱신 행 수가 이동한 행 수를 넘으면 실패다 | REQ-BOARD-17 |
| TC-BOARD-12-C1 | 동시성·정합 | P1 | 트리 30노드 | 로드 시 요청 수 측정 | — | **단일 조회** — 노드별 반복 조회 0건 | REQ-BOARD-17·REQ-GLB-16 |
| TC-BOARD-12-X2 | 엣지 | P1 | 손상된 parent_id 데이터(순환) | wbs_tree 호출 | 무한 순회하지 않는다 | 함수가 **재귀 깊이 상한**을 함께 건다 — 3단계 상한은 트리거가 강제하지만 함수는 그것을 신뢰하지 않는다 | REQ-BOARD-17 |
| TC-BOARD-12-N3 | 정상 | P1 | 노드 접기 | 탭 이동 후 복귀 | 접기 상태 유지 | 화면 상태가 보존된다 | REQ-BOARD-18 |
| TC-BOARD-12-X3 | 엣지 | P1 | 가로 스크롤 발생 | 우측으로 스크롤 | **제목 컬럼 고정** | 어느 행을 보는지 잃지 않는다 | REQ-BOARD-18 |
| TC-BOARD-12-X4 | 엣지 | P1 | 뷰포트 375px | /board/wbs | 가로 스크롤 컨테이너 + 최소 폭 보장 | 페이지 가로 오버플로 0 | REQ-BOARD-18·REQ-NFR-03 |

---

## F-BOARD-13 WBS 롤업 요약 · 진척률  P1

**근거 REQ**: REQ-BOARD-19(상위 행에 하위 수·완료 수·롤업 기간·진척률 · **완료 비중과 투입/제한 비율을 각각 100% 상한으로 자르고 하나로 합치지 않는다** · 집계는 DB에서)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-13-N1 | 정상 | P1 | 하위 4건(완료 2건) 보유 상위 | /board/wbs | 하위 4 · 완료 2 표시 | 하위 집계와 일치 | F-BOARD-13·REQ-BOARD-19 |
| TC-BOARD-13-N2 | 정상 | P1 | 위와 동일 | 롤업 기간 확인 | 최소 시작일~최대 마감일 | 하위 집계 결과 | REQ-BOARD-19 |
| TC-BOARD-13-N3 | 정상 | P1 | 위와 동일 | 진척률 확인 | **완료 비중과 소진율이 각각 표시** | 두 값을 하나로 합치지 않는다 — 완료율과 소진율은 의미가 다르다 | REQ-BOARD-19 |
| TC-BOARD-13-B1 | 경계 | P1 | 실투입이 제한 시간의 2배 | 소진율 확인 | 100%로 잘린다 | 각각 100% 상한 | REQ-BOARD-19 |
| TC-BOARD-13-C1 | 동시성·정합 | P1 | 트리 30노드 | 집계 수행 위치 확인 | — | **DB에서 집계**한다 — 클라이언트 집계를 두지 않는다 | REQ-BOARD-19·REQ-GLB-15 |
| TC-BOARD-13-X1 | 엣지 | P1 | 하위 없는 노드 | 확인 | 롤업 표시가 없다 | 자기 값만 표시 | REQ-BOARD-19 |

---

## F-BOARD-14 WBS 인라인 편집 · 하위 추가 · 승격/강등  P1

**근거 REQ**: REQ-BOARD-20(제목·담당자·상태·기간·난이도 인라인 편집 · add_subtask RPC로 하위 추가 · **상위 팀 승계·담당자 기본값은 상위 담당자** · 팀 태스크의 담당자·난이도·제한 시간은 팀장·관리자 제한) · REQ-BOARD-21(**자기참조·순환·3단계 초과를 BEFORE UPDATE 트리거가 차단** · board.invalid_hierarchy(422) · 화면은 사전 검증하되 최종 판단은 트리거 · 이동 시 하위 깊이까지 함께 판정)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-14-N1 | 정상 | P1 | 트리 노드 | 제목·상태·기간 인라인 편집 | 반영 | 해당 행 갱신 | F-BOARD-14·REQ-BOARD-20 |
| TC-BOARD-14-N2 | 정상 | P1 | 상위 노드(T1 팀·M1 담당) | 하위 추가 | 하위 생성 | add_subtask — **team_id 승계 · 담당자 기본값이 상위 담당자** · sort_key는 담당자 BACKLOG 맨 뒤 | REQ-BOARD-20 |
| TC-BOARD-14-E1 | 오류 | P0 | 노드 A | A의 parent_id를 A 자신으로 설정 | 오류 통지 | **board.invalid_hierarchy(422)** — 자기참조 차단 | REQ-BOARD-21 |
| TC-BOARD-14-E2 | 오류 | P0 | A → B 부모 관계 | B를 A의 부모로 설정 | 오류 통지 | board.invalid_hierarchy(422) — 순환(재귀 CTE 탐지) | REQ-BOARD-21 |
| TC-BOARD-14-E3 | 오류 | P0 | 3단계 트리 | 4단째 하위 생성 시도 | 오류 통지 | board.invalid_hierarchy(422) — 깊이 상한 | REQ-BOARD-21 |
| TC-BOARD-14-S1 | 보안 | P0 | **가시성 밖 태스크 존재** | 그 태스크를 부모로 지정 | 해당 선택지가 화면에 없다 | **거부** — parent_id는 단일 컬럼 FK라 **가시성 밖 태스크도 부모로 지정할 수 있고**(FK 검사는 RLS를 우회한다), 가드가 invoker면 조상 사슬이 짧게 보여 4단계 사슬이 3단계 상한을 통과한다. tasks_hierarchy_guard가 **definer**여야 성립한다 | REQ-BOARD-21 |
| TC-BOARD-14-S2 | 보안 | P0 | 위와 동일 | 보이지 않는 노드를 지나는 순환 구성 시도 | 거부 | definer 권한이 두 재귀 조회에만 쓰이고 반환 없이 거부만 하므로 행 내용은 새지 않는다 | REQ-BOARD-21 |
| TC-BOARD-14-X1 | 엣지 | P0 | 2단 노드에 하위 1개 존재 | 그 노드를 다른 2단 아래로 이동 | 오류 통지 | **이동 시점에 하위 깊이까지 함께 판정**한다 — 자기만 보면 통과하고 하위가 4단이 된다 | REQ-BOARD-21 |
| TC-BOARD-14-X2 | 엣지 | P1 | — | 화면의 승격·강등 대상 목록 확인 | 불가능한 조작이 노출되지 않는다 | 화면 사전 검증은 UX 보조이며 **최종 판단은 트리거**다 | REQ-BOARD-21·REQ-GLB-19 |
| TC-BOARD-14-S3 | 보안 | P0 | M1(담당자·팀원) 세션 | 팀 태스크의 난이도·제한 시간 인라인 편집 | 오류 통지 | team.field_locked(403) — tasks_column_guard. **기간(시작일·마감일) 팝오버도 같은 가드에 걸린다**(잠금 6컬럼 · D-18)이므로 팀원 세션에는 렌더링하지 않는다 — 거부 판정 자체는 [22](./22_tc_team.md) TC-TEAM-11-S4·S5가 실증한다 | REQ-BOARD-20·REQ-TEAM-15 |
| TC-BOARD-14-X3 | 엣지 | P1 | — | tasks_hierarchy_guard의 security 속성 확인 | — | **definer** — 계층 무결성의 최종 방어다 | REQ-BOARD-21 |

---

## F-BOARD-15 태스크 생성 모달 단일 레이어  P0

**근거 REQ**: REQ-BOARD-22(생성은 **별도 페이지가 아니라 모달** · 칸반 빠른 추가와 타임테이블 슬롯 생성이 **같은 모달·같은 생성 경로** · **모달 안에서 다시 팝업을 띄우지 않고** 같은 레이어의 단계 전환·인라인 위젯으로 처리)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-15-N1 | 정상 | P0 | — | 칸반 컬럼 하단 빠른 추가 | 모달이 열린다 | 별도 페이지로 이동하지 않는다 | F-BOARD-15·REQ-BOARD-22 |
| TC-BOARD-15-N2 | 정상 | P0 | — | 타임테이블 슬롯에서 태스크 생성 | **같은 모달** | 두 진입점이 같은 생성 경로를 쓴다 — 경로가 둘이면 검증이 갈린다 | REQ-BOARD-22 |
| TC-BOARD-15-S1 | 보안 | P0 | 생성 모달 열림 | 담당자 선택 · 날짜 선택 실행 | **모달 위에 팝업이 뜨지 않는다** | **동시 오버레이 레이어 수가 항상 1**이다. 인라인 확장 또는 트리거 앵커 팝오버로 처리한다(미팅 요구 8) | REQ-BOARD-22·REQ-CMN-06 |
| TC-BOARD-15-X1 | 엣지 | P0 | 생성 모달 열림 | 모달 내부 스크롤 위치 측정 | 0 — 내부 스크롤이 없다 | **예외 없음.** 필드가 넘치면 단계 전환으로 쪼개고 본문 영역 스크롤로 흡수하지 않는다 | REQ-BOARD-22·REQ-CMN-06 |
| TC-BOARD-15-X2 | 엣지 | P1 | 생성 모달 열림 | Esc · 스크림 클릭 | 닫히고 포커스가 트리거로 복귀 | 포커스 트랩 해제 | REQ-BOARD-22·REQ-NFR-05 |
| TC-BOARD-15-X3 | 엣지 | P0 | — | /board/new 접근 | 존재하지 않는다 | 별도 생성 페이지를 두지 않는다 | REQ-BOARD-22·REQ-BOARD-11 |

---

## F-BOARD-16 태스크 ↔ 기록 항목 연결  P0

**근거 REQ**: REQ-BOARD-23(**연결 단위는 슬롯이 아니라 기록 항목** · (user_id, task_id) 복합 FK로 타인 태스크 연결 구조적 차단 · 같은 슬롯 같은 태스크 중복은 부분 UNIQUE가 차단) · REQ-BOARD-24(**태스크 삭제 시 task_id만 NULL이 되고 항목·슬롯은 남는다** · 끊긴 항목은 카테고리·메모 유지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-16-N1 | 정상 | P0 | M1 담당 태스크 존재 | 기록 항목에 태스크 연결 | 항목에 태스크 표시 | work_log_entries.task_id 설정 — **항목 단위**이며 work_logs에는 task_id 컬럼이 없다 | F-BOARD-16·REQ-BOARD-23 |
| TC-BOARD-16-N2 | 정상 | P0 | 항목 2개 슬롯 | 각 항목에 다른 태스크 연결 | 항목별로 표시 | 항목 2행이 서로 다른 task_id를 갖는다 | REQ-BOARD-23 |
| TC-BOARD-16-S1 | 보안 | P0 | M2 담당 태스크 존재 | M1 세션에서 그 태스크를 항목에 연결 | 선택지에 없다 | **거부 — 복합 FK (user_id, task_id) → tasks (user_id, id)**. 타인 태스크에 자기 기록을 붙이는 경로가 구조적으로 막힌다(교차 계정 4항) | REQ-BOARD-23 |
| TC-BOARD-16-E1 | 오류 | P1 | 태스크 A 연결 항목 존재 | 같은 슬롯에 태스크 A 재연결 | 오류 통지 | log.duplicate_task_entry(409) — 부분 UNIQUE (work_log_id, task_id) WHERE task_id IS NOT NULL | REQ-BOARD-23·REQ-LOG-08 |
| TC-BOARD-16-X1 | 엣지 | P0 | 연결 기록이 있는 태스크 | 태스크 삭제 | 기록이 남는다 | **task_id만 NULL** · work_log_entries·work_logs 행 수 불변 · 카테고리·메모 유지. 기록이 함께 사라지면 그 시간이 근무 기록에서 통째로 빠져 **기록률과 카테고리 분포가 소급 변경**된다 | REQ-BOARD-24 |
| TC-BOARD-16-C1 | 동시성·정합 | P0 | 위와 동일 | 삭제 전후 그날 기록률 대조 | 변하지 않는다 | 항목이 보존되므로 분자가 유지된다 | REQ-BOARD-24 |
| TC-BOARD-16-X2 | 엣지 | P1 | — | 연결 후보 목록 확인 | 본인 담당 태스크만 | 선택지가 가시·연결 가능 범위를 넘지 않는다 | REQ-BOARD-23 |

---

## F-BOARD-17 기록 저장 시 자동 착수 전이  P1

**근거 REQ**: REQ-BOARD-25(연결된 태스크가 BACKLOG·TODO이면 IN_PROGRESS로 자동 전이 · **화면 로직이 아니라 DB 트리거(auto_start_task)** · 타임테이블·빠른 기록 어느 경로로도 동일 · 이력에 STATUS_CHANGED · 이미 IN_PROGRESS·DONE이면 전이하지 않음) · REQ-BOARD-26(기록 변이는 태스크 캐시 교차 무효화 · 태스크 상태 변이는 기록 캐시를 건드리지 않음)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-BOARD-17-T1 | 상태전이 | P1 | BACKLOG 태스크 | 기록 항목에 연결 저장 | IN_PROGRESS로 표시 | **auto_start_task**(AFTER INSERT OR UPDATE OF task_id ON work_log_entries) · IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000) 부여 | F-BOARD-17·REQ-BOARD-25 |
| TC-BOARD-17-T2 | 상태전이 | P1 | TODO 태스크 | 위와 동일 | IN_PROGRESS | 두 상태만 전이 대상이다 | REQ-BOARD-25 |
| TC-BOARD-17-X1 | 엣지 | P1 | **DONE 태스크** | 기록 항목에 연결 저장 | 상태 유지 | 전이하지 않는다 — 완료된 일이 되돌아가면 계획 이행률이 흔들린다 | REQ-BOARD-25 |
| TC-BOARD-17-X2 | 엣지 | P1 | 이미 IN_PROGRESS | 위와 동일 | 상태 유지 · sort_key도 유지 | 중복 전이가 없다 | REQ-BOARD-25 |
| TC-BOARD-17-S1 | 보안 | P0 | BACKLOG 태스크 | **빠른 기록 경로**로 연결 저장 | IN_PROGRESS | 트리거이므로 **경로와 무관하게 동일**하게 걸린다 — 화면 로직이면 한쪽 경로에서 빠진다 | REQ-BOARD-25·REQ-GLB-19 |
| TC-BOARD-17-T3 | 상태전이 | P1 | 전이 발생 | 태스크 이력 확인 | STATUS_CHANGED 표시 | task_activities 1행 | REQ-BOARD-25·REQ-TASK-04 |
| TC-BOARD-17-C1 | 동시성·정합 | P1 | 기록 저장 직후 | 보드·대시보드 위젯 확인 | 즉시 최신화 | **태스크 캐시 교차 무효화** — 기록 캐시만 무효화하면 보드가 옛 값을 유지한다 | REQ-BOARD-26 |
| TC-BOARD-17-C2 | 동시성·정합 | P1 | 태스크 상태 변경 직후 | 타임테이블 확인 | 기록 재조회가 없다 | **태스크 상태 변이는 기록 캐시를 건드리지 않는다** — 태스크 상태가 기록 내용을 바꾸지 않는다 | REQ-BOARD-26 |

---

## F-TASK-01 태스크 상세 화면  P0

**근거 REQ**: REQ-TASK-01(전체 필드 조회·편집 + 연결 기록·이슈 스레드·이력 섹션 · 편집은 목록·보드와 동일 검증·컬럼 가드 · 부재·범위 밖은 common.not_found(404)) · REQ-TASK-02(열람 범위는 담당자 본인·그 태스크 팀의 팀장·관리자 · **판정은 화면 가드가 아니라 RLS 정책과 private 헬퍼** · 범위 밖은 0행 → 404)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-01-N1 | 정상 | P0 | M1 담당 태스크 | M1 세션으로 /board?task={id} | 전체 필드 + 연결 기록·이슈·이력 구획 | 한 패널에 모이고 **내부 스크롤 0**이다(구획 탭 + 페이지네이션 수납) | F-TASK-01·REQ-TASK-01 |
| TC-TASK-01-N2 | 정상 | P0 | 위와 동일 | 필드 편집 | 반영 | 목록·보드와 **동일한 검증·컬럼 가드**가 적용된다 | REQ-TASK-01 |
| TC-TASK-01-E1 | 오류 | P0 | 존재하지 않는 id | 접근 | 404 화면 | common.not_found(404) | REQ-TASK-01 |
| TC-TASK-01-S1 | 보안 | P0 | M2 세션 | M1 태스크 id로 접근 | 404 화면 | **0행 → common.not_found(404)** — 403을 주면 그 태스크가 존재한다는 사실이 노출된다 | REQ-TASK-02·REQ-GLB-17 |
| TC-TASK-01-N3 | 정상 | P0 | L1 세션 | M1의 **팀 태스크** 열기 | 상세 표시 | tasks_select — is_my_member(M1) 참 | REQ-TASK-02 |
| TC-TASK-01-N4 | 정상 | P0 | A1 세션(팀 미소속) | 임의 태스크 열기 | 상세 표시 | is_my_member의 전역 true | REQ-TASK-02·REQ-GLB-08 |
| TC-TASK-01-X1 | 엣지 | P0 | **M1의 개인 태스크(team_id NULL)** | L1 세션으로 열기 | **보인다** | tasks_select의 판정 축이 **소유자**(is_my_member(tasks.user_id))라 team_id가 NULL이어도 열린다 — 수용된 노출이다(잔여 위험 R-13). REQ-TASK-02 본문의 "개인 태스크는 담당자 본인과 관리자만 본다"는 서술은 이 정책과 어긋나며 정정 대상으로 보고한다 | REQ-TASK-02 |
| TC-TASK-01-S2 | 보안 | P0 | L2 세션(비소속) | M1 태스크 접근 | 404 | is_my_member 거짓(T-8) | REQ-TASK-02 |
| TC-TASK-01-X2 | 엣지 | P0 | — | 판정 위치 확인 | — | **화면 가드가 아니라 RLS 정책과 private 헬퍼**가 판정한다 | REQ-TASK-02·REQ-GLB-19 |

---

## F-TASK-02 태스크 투입 시간 조회  P0

**근거 REQ**: REQ-TASK-03(연결 항목의 **투입 분 합산**(그 태스크가 놓인 슬롯 수 × 30) · 실투입·일자별 내역·제한 시간 대비 소진율 · stats_task_minutes 1회 호출 · **팀장·관리자가 타인 태스크를 열 때는 member_task_entries(definer)로 조회하며 반환 타입에 메모 컬럼이 없다** · 본인 경로와 **메모 컬럼 하나만 다른 동일 형태** · 타인 조회는 감사 1행 · **stats_task_minutes를 타인 태스크에 호출하지 않는다**)

> **두 경로가 반환 타입 하나 차이로 존재한다.** 본인 태스크는 work_log_entries 직접 select로 일자·슬롯·카테고리·투입 분 **+ 메모**를 받고, 타인 태스크는 member_task_entries가 **같은 컬럼에서 memo만 뺀** 6컬럼(day · logged_at · category_id · category_name · color · **engaged_minutes** integer)을 반환한다. 갈래를 화면 조건문으로 처리하면 조건 하나가 빠지는 순간 유출되지만 타입은 그렇지 않다 — 이것이 D-04의 다섯 번째 강제 지점이다(G-2 ⑤).

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-02-N1 | 정상 | P0 | M1 담당 태스크 · 연결 기록 다수 | **M1 세션**으로 상세 열기 | 실투입·일자별 내역·소진율 + **메모 표시** | work_log_entries 직접 select — 본인 소유라 RLS가 열어 준다. 실투입 = 투입 분 합 | F-TASK-02·REQ-TASK-03 |
| TC-TASK-02-N2 | 정상 | P0 | 항목 2개 슬롯 포함 | 실투입 확인 | 그 슬롯 기여가 **30분** | 투입 분 합이다 — 슬롯의 30분을 병행한 태스크에도 온전히 준다. 항목 수로 나누면 동시 진행이 실투입을 줄여 견적이 맞은 것처럼 보인다 | REQ-TASK-03·REQ-GLB-06 |
| TC-TASK-02-N3 | 정상 | P0 | 제한 시간 보유 | 소진율 확인 | 실투입 ÷ 제한 시간 | 값이 함수 반환과 일치 | REQ-TASK-03 |
| TC-TASK-02-N4 | 정상 | P0 | 위와 동일 | **L1 세션**으로 같은 태스크 열기 | 일자·슬롯·카테고리·투입 분 내역 표시 · **메모 열이 없다** | member_task_entries(p_task_id, p_from, p_to) definer 경유(T-32) · engaged_minutes는 항목마다 상수 30 | REQ-TASK-03 |
| TC-TASK-02-S1 | 보안 | P0 | 위 두 케이스 | **두 경로의 반환 컬럼을 대조** | — | **memo 하나만 다르다.** 값이 NULL인 것이 아니라 **컬럼 자체가 없다** — member_task_entries는 6컬럼(day · logged_at · category_id · category_name · color · engaged_minutes)이다(G-2 ⑤) | REQ-TASK-03·REQ-GLB-07 |
| TC-TASK-02-S2 | 보안 | P0 | **L1 세션 · L1도 그 태스크에 자기 기록 1건 보유** | 타인 태스크에 **stats_task_minutes를 호출** | 그럴듯한 숫자가 표시된다 | **오호출이다.** invoker라 0행이 아니라 **호출자(L1) 자신이 그 태스크에 적은 분**이 총 투입으로 나온다 — 오류가 없어 화면이 정상값으로 그린다. **육안으로 절대 안 잡히고 DB 대조로만 검출된다** | REQ-TASK-03 |
| TC-TASK-02-S3 | 보안 | P0 | L1 세션 | 타인 태스크에 **본인 경로**(work_log_entries 직접 select) 호출 | 내역이 비어 보인다 | **0행**(T-5b) — 팀 확장 정책이 없다. 표면을 잘못 골라도 유출되지 않지만 화면이 "투입 0"으로 그리면 조용히 틀린 값이다 | REQ-TASK-03·REQ-TEAM-03 |
| TC-TASK-02-C1 | 동시성·정합 | P0 | L1 세션 | member_task_entries 호출 전후 team_access_logs 대조 | — | **1행 증가** · scope = MEMBER_DETAIL(T-32). 열람자 ≠ 담당자일 때만 남는다 | REQ-TASK-03·REQ-TEAM-09 |
| TC-TASK-02-X1 | 엣지 | P0 | **M1 세션(담당자 본인)** | 자기 태스크로 member_task_entries 호출 | 내역 반환 | **감사 행이 늘지 않는다**(열람자 = 대상, T-33) | REQ-TASK-03·REQ-TEAM-09 |
| TC-TASK-02-S4 | 보안 | P0 | L2 세션(비소속) | member_task_entries 호출 | 접근 거부 | team.not_leader(403) — 초입에서 담당자에 대해 본인 또는 is_my_member 검증 | REQ-TASK-03 |
| TC-TASK-02-E1 | 오류 | P1 | 존재하지 않는 태스크 id | member_task_entries 호출 | 오류 통지 | common.not_found(404) | REQ-TASK-03 |
| TC-TASK-02-C2 | 동시성·정합 | P1 | 연결 기록 30일치 | 조회 시 요청 수 측정 | — | **1회 호출** — 일자별 반복 조회 0건 | REQ-TASK-03·REQ-GLB-16 |
| TC-TASK-02-X2 | 엣지 | P1 | — | member_task_entries의 코어 호출 여부 확인 | — | **코어를 호출하지 않는다** — 투입 분 내역만 반환하고 점수 산출과 무관하다. 팀 집계 definer 계열에 드는 이유는 대상이 타인 데이터라 감사가 필요해서다 | REQ-TASK-03 |

---

## F-TASK-03 태스크 이력 기록 · 조회  P0

**근거 REQ**: REQ-TASK-04(생성·상태 전이·담당자·마감일·제한 시간·난이도 변경·이슈 보고·해결·승격을 append-only로 기록 · 종류·행위자·이전 값·이후 값·시각 · 페이지네이션) · REQ-TASK-05(**사용자 세션 INSERT·UPDATE·DELETE 정책 미도입** · security definer 트리거만 행 생성 · 행위자는 auth.uid() 강제)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-03-N1 | 정상 | P0 | — | 태스크 생성 | 이력에 CREATED | task_activities 1행 · kind CREATED | F-TASK-03·REQ-TASK-04 |
| TC-TASK-03-T1 | 상태전이 | P0 | 태스크 존재 | 상태·담당자·마감일·제한 시간·난이도를 각각 변경 | 각 이력 항목 표시 | STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED — **이전 값·이후 값이 함께** 기록된다 | REQ-TASK-04 |
| TC-TASK-03-T2 | 상태전이 | P1 | 이슈 등록·해결 | 각각 수행 | ISSUE_REPORTED · ISSUE_RESOLVED | task_issues 트리거가 기록한다 | REQ-TASK-04 |
| TC-TASK-03-X1 | 엣지 | P0 | 태스크 존재 | **제목·설명·정렬 키만** 변경 | 이력이 늘지 않는다 | **남기지 않는다** — 이력의 목적이 책임 추적이지 전체 감사가 아니며, 정렬 이동까지 남기면 드래그 한 번에 이력이 쌓여 실제 변경이 묻힌다 | REQ-TASK-04 |
| TC-TASK-03-S1 | 보안 | P0 | M1 세션 | task_activities에 직접 INSERT | 해당 경로가 없다 | **거부 — 사용자 세션 INSERT 정책이 없다**(T-26). 이력 위조가 구조적으로 불가능하다 | REQ-TASK-05 |
| TC-TASK-03-S2 | 보안 | P0 | M1 세션 | task_activities UPDATE·DELETE | 해당 경로가 없다 | 거부 — append-only(정책 없음) | REQ-TASK-05 |
| TC-TASK-03-S3 | 보안 | P0 | — | actor_id 조작 시도 | 해당 경로가 없다 | **트리거가 auth.uid()로 강제**한다 — 클라이언트 입력값을 신뢰하지 않는다 | REQ-TASK-05 |
| TC-TASK-03-X2 | 엣지 | P1 | — | task_activity_log의 security 속성 확인 | — | **definer** — task_activities에 사용자 INSERT 정책이 없으므로 이력 행을 만들 유일한 경로다 | REQ-TASK-05 |
| TC-TASK-03-B1 | 경계 | P1 | 이력 100건 이상 | 목록 확인 | 페이지 단위로 끊긴다 | 공통 페이지네이션 규약 | REQ-TASK-04·REQ-CMN-05 |
| TC-TASK-03-N2 | 정상 | P1 | 이력 다수 | 상세 화면 확인 | 시간순 표시 | created_at 순 | REQ-TASK-04 |
| TC-TASK-03-X3 | 엣지 | P1 | 마이그레이션·서비스 롤 경로의 변경 | 이력 확인 | 행이 남는다 | actor_id가 NULL이어도 **이력은 남긴다** | REQ-TASK-05 |

---

## F-TASK-04 이슈 보고  P1

**근거 REQ**: REQ-TASK-06(담당자가 자기 태스크에 이슈 1~1000자 등록 · 스레드·카드 뱃지 노출 · 담당자가 아닌 사용자의 보고는 task.issue_forbidden(403) · **본문은 등록 후 변경 불가** — UPDATE 컬럼 가드가 task.issue_content_immutable(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-04-N1 | 정상 | P1 | M1 담당 태스크 | 이슈 등록 | 스레드에 표시 + 카드 뱃지 | task_issues 1행 · status OPEN · reporter_id = M1 | F-TASK-04·REQ-TASK-06 |
| TC-TASK-04-B1 | 경계 | P1 | — | 본문 1자·1000자 / 0자·1001자 | 성공 / 오류 | CHECK 1~1000자 · common.validation_failed(400) | REQ-TASK-06 |
| TC-TASK-04-S1 | 보안 | P0 | M2 세션 | M1 태스크에 이슈 보고 | 해당 경로가 없다 | task.issue_forbidden(403) — task_issues_insert WITH CHECK reporter_id = uid AND (user_id = uid OR is_my_member(...)) | REQ-TASK-06 |
| TC-TASK-04-S2 | 보안 | P0 | 등록된 이슈 | **content 변경 UPDATE 시도** | 편집 경로가 없다 | **task.issue_content_immutable(403)** — task_issues_guard가 거부한다. 본문이 바뀌면 무엇이 보고됐는지가 사후에 달라진다 | REQ-TASK-06 |
| TC-TASK-04-S3 | 보안 | P0 | 등록된 이슈 | DELETE 시도 | 해당 경로가 없다 | 거부 — **DELETE 정책이 없다**(이력 보존) | REQ-TASK-06 |
| TC-TASK-04-N2 | 정상 | P1 | L1 세션 | M1 태스크에 이슈 보고 | 등록 | 리딩 팀 구성원 태스크라 허용된다 | REQ-TASK-06 |
| TC-TASK-04-X1 | 엣지 | P1 | OPEN 이슈 존재 | 카드 확인 | 뱃지 표시 | 미해결 수와 일치 | REQ-TASK-06·REQ-TEAM-16 |

---

## F-TASK-05 이슈 해결 처리  P1

**근거 REQ**: REQ-TASK-07(보고자 또는 그 태스크 팀의 팀장·관리자가 RESOLVED로 전환 · **resolved_by는 트리거가 auth.uid()로 강제** · resolved_at 함께 기록 · **처리 내용(resolution)을 함께 기록**(F-TASK-07) · 이력에 ISSUE_RESOLVED · 재해결 task.issue_already_resolved(409) · 권한 없는 처리 task.issue_forbidden(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-05-T1 | 상태전이 | P1 | OPEN 이슈 | L1이 해결 처리(**resolution 함께 기록**) | RESOLVED로 표시 | status RESOLVED · **resolved_by = L1(트리거 강제)** · resolved_at 기록 · resolution 저장(F-TASK-07) | F-TASK-05·REQ-TASK-07 |
| TC-TASK-05-N1 | 정상 | P1 | OPEN 이슈 | 보고자 본인이 해결 | RESOLVED | 보고자도 해결 주체다 | REQ-TASK-07 |
| TC-TASK-05-S1 | 보안 | P0 | OPEN 이슈 | resolved_by를 타인 uuid로 지정해 UPDATE | 해당 경로가 없다 | **트리거가 auth.uid()로 덮어쓴다** — 처리자 위조가 불가능하다 | REQ-TASK-07 |
| TC-TASK-05-E1 | 오류 | P1 | RESOLVED 이슈 | 재해결 시도 | 오류 통지 | task.issue_already_resolved(409) | REQ-TASK-07 |
| TC-TASK-05-S2 | 보안 | P0 | RESOLVED 이슈 | **OPEN으로 재오픈 시도** | 해당 경로가 없다 | **거부** — task_issues_guard가 RESOLVED → OPEN 전이를 막는다 | REQ-TASK-07 |
| TC-TASK-05-S3 | 보안 | P0 | M2 세션 | M1 태스크의 이슈 해결 시도 | 해당 경로가 없다 | task.issue_forbidden(403) | REQ-TASK-07 |
| TC-TASK-05-T2 | 상태전이 | P1 | 해결 완료 | 이력 확인 | ISSUE_RESOLVED 표시 | task_activities 1행 | REQ-TASK-07·REQ-TASK-04 |

---

## F-TASK-06 이슈 태스크 승격  P1

**근거 REQ**: REQ-TASK-08(promote_issue_to_task가 본문에서 제목·설명을 가져와 **같은 팀·같은 담당자** 기본값으로 태스크 생성 + promoted_task_id 기록 + PROMOTED_FROM_ISSUE 이력을 **한 트랜잭션**으로 · 재승격은 team.issue_already_promoted(409))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-06-N1 | 정상 | P1 | OPEN 이슈 | 태스크로 승격 | 새 태스크 생성 + 이슈에 승격 표시 | tasks 1행(**같은 팀·같은 담당자**) · 제목은 본문 100자 절단 · 설명은 전문 · task_issues.promoted_task_id 기록 | F-TASK-06·REQ-TASK-08 |
| TC-TASK-06-C1 | 동시성·정합 | P1 | 위와 동일 | 세 변경을 한 번에 확인 | — | 태스크 생성 · promoted_task_id 기록 · 이력 행이 **한 트랜잭션**이다. 부분 반영이 남으면 실패다 | REQ-TASK-08 |
| TC-TASK-06-T1 | 상태전이 | P1 | 승격 완료 | 새 태스크 이력 확인 | CREATED와 PROMOTED_FROM_ISSUE **둘 다** | 생성 사실과 생성 경위는 다른 정보다 — 두 행이 생기는 것이 의도다. **둘 다 task_activity_log 트리거가 남기며 RPC가 직접 쓰는 경로는 없다**(ADR-30) — PROMOTED_FROM_ISSUE는 promoted_task_id의 NULL → 값 전이로 발화한다 | REQ-TASK-08·REQ-TASK-04 |
| TC-TASK-06-X1 | 엣지 | P1 | 승격 완료 | 원 이슈 상태 확인 | **OPEN 유지** | 자동으로 RESOLVED로 바꾸지 않는다 — 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이다 | REQ-TASK-08 |
| TC-TASK-06-E1 | 오류 | P1 | **이미 승격된 이슈** | 재승격 시도 | 오류 통지 | **team.issue_already_promoted(409)** | REQ-TASK-08 |
| TC-TASK-06-X2 | 엣지 | P1 | 승격 태스크 삭제 | 원 이슈 확인 후 재승격 | 재승격이 가능해진다 | promoted_task_id가 SET NULL로 비워진다 — 이력은 남기되 잘못된 승격을 되돌릴 경로를 남긴다 | REQ-TASK-08 |
| TC-TASK-06-E2 | 오류 | P1 | 가시 범위 밖 이슈 id | 승격 호출 | 오류 통지 | common.not_found(404) | REQ-TASK-08 |
| TC-TASK-06-B1 | 경계 | P1 | 본문 1000자 이슈 | 승격 | 제목이 100자로 절단 | tasks.title CHECK 1~100자를 넘지 않는다 | REQ-TASK-08 |

---

## F-TASK-07 이슈 처리 내용 작성  P1

**근거 REQ**: REQ-TASK-09(이슈를 RESOLVED로 전환할 때 처리 내용을 resolution 1~1000자로 함께 기록 · 보고자 또는 그 태스크 팀의 팀장·관리자가 작성 · **기록 후 불변**(NULL → 값 1회만 허용, 값 → 다른 값·값 → NULL 모두 거부) · task.issue_resolution_immutable(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-07-N1 | 정상 | P1 | OPEN 이슈 | L1이 RESOLVED 전환하며 resolution 기록 | 처리 내용 표시 | task_issues.resolution 저장 · status RESOLVED | F-TASK-07·REQ-TASK-09 |
| TC-TASK-07-N2 | 정상 | P1 | OPEN 이슈 | 보고자 본인이 해결하며 resolution 기록 | 처리 내용 표시 | 보고자도 작성 주체다(F-TASK-05와 동일 권한 축) | REQ-TASK-09 |
| TC-TASK-07-B1 | 경계 | P1 | — | resolution 1자·1000자 / 0자·1001자로 해결 처리 | 성공 / 오류 | CHECK 1~1000자 · common.validation_failed(400) | REQ-TASK-09 |
| TC-TASK-07-E1 | 오류 | P0 | **resolution이 이미 기록된 이슈** | resolution을 다른 값으로 재기록 시도 | 편집 경로가 없다 | **task.issue_resolution_immutable(403)** — task_issues_guard가 NULL → 값 1회만 허용하고 값 → 다른 값 전이를 거부한다 | REQ-TASK-09 |
| TC-TASK-07-E2 | 오류 | P0 | resolution이 이미 기록된 이슈 | resolution을 NULL로 되돌리는 시도 | 편집 경로가 없다 | **task.issue_resolution_immutable(403)** — 값 → NULL도 거부한다 | REQ-TASK-09 |
| TC-TASK-07-S1 | 보안 | P0 | RESOLVED 이슈(resolution 기록됨) | **content와 resolution을 같은 UPDATE 문에서 동시 변경** 시도 | 거부 | **거부** — content는 항상 불변(task.issue_content_immutable)이고 resolution은 이미 값이 있으면 불변(task.issue_resolution_immutable)이다. 한 문장 안에서 어느 하나라도 걸리면 문장 전체가 롤백돼 **두 컬럼 모두 원래 값을 유지**한다 | REQ-TASK-09·REQ-TASK-06 |
| TC-TASK-07-X1 | 엣지 | P1 | resolution이 NULL인 RESOLVED 이슈(과거 데이터 가정) | 화면 확인 | 처리 내용이 비어 있음을 안내 | resolution이 nullable이라 과거 이슈는 값이 없을 수 있다 — 0점처럼 보이지 않게 구분 표기한다 | REQ-TASK-09·REQ-CMN-07 |

---

## F-TASK-08 태스크 댓글 — 진행 상황 공유 · 이슈 논의  P1

**근거 REQ**: REQ-TASK-10(담당자·그 태스크 팀의 팀장·관리자가 태스크 진행 코멘트(issue_id NULL)와 이슈 논의(issue_id NOT NULL)를 남긴다 · 열람 범위는 대상 태스크의 가시성을 상속 · 가시 범위 밖 작성 시도는 task.comment_forbidden(403)) · REQ-TASK-11(**이력 보존** — 사용자 세션 UPDATE·DELETE 정책 미도입 · issue_id는 복합 FK (task_id, issue_id) → task_issues(task_id, id)로 그 태스크 소속 이슈만 허용 · 대댓글·멘션 미도입)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-08-N1 | 정상 | P1 | M1 담당 태스크 | M1이 진행 코멘트 작성 | 댓글 목록에 표시 | task_comments 1행 · issue_id NULL · author_id = M1 | F-TASK-08·REQ-TASK-10 |
| TC-TASK-08-N2 | 정상 | P1 | OPEN 이슈 존재 | 그 이슈에 댓글 작성 | **이슈 스레드 안에** 표시(태스크 진행 목록과 분리) | task_comments 1행 · issue_id = 그 이슈 id | REQ-TASK-10 |
| TC-TASK-08-N3 | 정상 | P1 | **L1 세션** | M1 담당 태스크에 댓글 작성 | 스레드에 표시 | 관할 팀장도 작성 가능 — task_comments_insert는 EXISTS(tasks)만 요구하고 tasks_select가 그대로 걸린다 | REQ-TASK-10 |
| TC-TASK-08-S1 | 보안 | P0 | **비가시 태스크**(M2 담당) | L1 세션으로 그 태스크 댓글 목록 조회 | 스레드가 비어 있다 | **0행** — task_comments_select가 tasks EXISTS로 tasks_select를 상속한다. 대상 태스크가 안 보이면 댓글도 안 보인다 | REQ-TASK-10 |
| TC-TASK-08-S2 | 보안 | P0 | 비가시 태스크(M2 담당) | L1 세션으로 그 태스크에 댓글 INSERT 시도 | 입력 경로 자체가 없다 | **거부 — task.comment_forbidden(403)**. WITH CHECK의 EXISTS(tasks)가 거짓이다 | REQ-TASK-10 |
| TC-TASK-08-B1 | 경계 | P1 | — | content 1자·1000자 / 0자·1001자 | 성공 / 오류 | CHECK 1~1000자 · common.validation_failed(400) | REQ-TASK-10 |
| TC-TASK-08-X1 | 엣지 | P0 | 작성된 댓글 | content UPDATE 시도 | 편집 경로가 없다 | **거부 — UPDATE 정책이 없다**(이력 보존, task_issues.content와 동일 원칙) | REQ-TASK-11 |
| TC-TASK-08-X2 | 엣지 | P0 | 작성된 댓글 | DELETE 시도 | 삭제 경로가 없다 | **거부 — DELETE 정책이 없다** | REQ-TASK-11 |
| TC-TASK-08-S3 | 보안 | P0 | **서로 다른 두 태스크 A·B와 B 소속 이슈** | task_id는 A, issue_id는 B 소속 이슈로 댓글 INSERT 시도 | 오류 통지 | **거부 — 복합 FK (task_id, issue_id) → task_issues(task_id, id)**. issue가 그 댓글의 태스크에 속하지 않으면 삽입이 막힌다 | REQ-TASK-11 |
| TC-TASK-08-X3 | 엣지 | P1 | 작성자가 탈퇴한 댓글 | 화면 확인 | "탈퇴한 사용자"로 표시 | author_id **SET NULL** — 댓글 자체는 남는다(task_activities.actor_id와 동일 원칙) | REQ-TASK-10 |
| TC-TASK-08-C1 | 동시성·정합 | P1 | 태스크에 댓글 다수 | 댓글 목록 조회 시 요청 수 측정 | — | (task_id, created_at) 인덱스로 **단일 범위 조회** | REQ-TASK-10·REQ-GLB-16 |

---

## F-TASK-09 태스크 첨부파일  P1

**근거 REQ**: REQ-TASK-12(**팀장·관리자만 업로드** — task.attachment_forbidden(403) · 용량 상한 10MB 초과 task.attachment_too_large(422) · 허용 목록 밖 MIME task.attachment_type_not_allowed(422)) · REQ-TASK-13(**다운로드는 담당자 포함 열람 권한자** — 태스크 가시성 상속 · 60초 수명 서명 URL) · REQ-TASK-14(**삭제는 업로더 본인 또는 그 태스크 관할 팀장·관리자**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TASK-09-N1 | 정상 | P1 | **L1 세션** | M1 담당 태스크에 파일 업로드 | 목록에 표시 | task_attachments 1행 · uploader_id = L1 · storage_path 규약({task_id}/{uuid}_{file_name}) | F-TASK-09·REQ-TASK-12 |
| TC-TASK-09-S1 | 보안 | P0 | **M1(담당자·팀원) 세션** | 자기 태스크에 파일 업로드 시도 | 업로드 컨트롤 미노출 + 직접 호출 거부 | **거부 — task.attachment_forbidden(403)**. task_attachments_insert WITH CHECK is_my_member(t.user_id) — 담당자 본인은 리딩 팀이 없어 거짓이다 | REQ-TASK-12 |
| TC-TASK-09-N2 | 정상 | P0 | 업로드된 첨부 | **M1(담당자) 세션**으로 다운로드 | 서명 URL 발급 성공 | task_attachments_select — 태스크 가시성 상속(EXISTS tasks). **60초 수명 서명 URL** | F-TASK-09·REQ-TASK-13 |
| TC-TASK-09-S2 | 보안 | P0 | **비가시 태스크**(M2 담당)의 첨부 | L1 세션으로 첨부 목록 조회 | 목록에 없다 | **0행** — 대상 태스크가 안 보이면 첨부도 안 보인다 | REQ-TASK-13 |
| TC-TASK-09-E1 | 오류 | P1 | — | 10MB 초과 파일 업로드 시도 | 오류 통지 | **task.attachment_too_large(422)** — CHECK file_size > 0 AND <= 10485760 | REQ-TASK-12 |
| TC-TASK-09-E2 | 오류 | P1 | — | 허용 목록 밖 MIME 타입 업로드 시도 | 오류 통지 | **task.attachment_type_not_allowed(422)** — 버킷 설정이 1차, 애플리케이션이 2차 판정이다 | REQ-TASK-12 |
| TC-TASK-09-N3 | 정상 | P1 | 업로드된 첨부 | **업로더(L1) 본인**이 삭제 | 목록에서 제거 | task_attachments_delete USING uploader_id = uid | F-TASK-09·REQ-TASK-14 |
| TC-TASK-09-N4 | 정상 | P1 | L1이 업로드한 첨부 | **A1(관할 관리자)**이 삭제 | 목록에서 제거 | is_my_member(t.user_id) 분기로 허용 | REQ-TASK-14 |
| TC-TASK-09-S3 | 보안 | P0 | 업로드된 첨부 | **M1(담당자) 세션**으로 삭제 시도 | 삭제 컨트롤 미노출 + 직접 호출 거부 | **거부 — task.attachment_forbidden(403)**. 담당자는 업로더도 관할 팀장·관리자도 아니다 | REQ-TASK-14 |
| TC-TASK-09-X1 | 엣지 | P1 | 첨부가 있는 태스크를 팀장·관리자가 삭제 | 태스크 DELETE 수행 | — | tasks CASCADE로 task_attachments 행도 함께 삭제된다. **행만 삭제되고 버킷 객체는 남는다**(고아 객체 정리는 크론 없이 한계로 등재) | REQ-TASK-09 |
| TC-TASK-09-X2 | 엣지 | P1 | — | task_attachments UPDATE 시도(경로 교체) | 편집 경로가 없다 | **거부 — UPDATE 정책이 없다**. 교체는 삭제 후 재업로드다 | REQ-TASK-14 |
| TC-TASK-09-C1 | 동시성·정합 | P1 | 첨부 다수 | 목록 조회 시 요청 수 측정 | — | (task_id, created_at) 인덱스로 **단일 범위 조회** | REQ-TASK-13·REQ-GLB-16 |

---

## 커버리지 확인 (BOARD · TASK 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-BOARD-01 | 4단계 칸반 보드 | P0 | REQ-BOARD-01·02 | TC-BOARD-01-N1~S1(7) | N·C·B·X·S |
| F-BOARD-02 | 태스크 생성 · 수정 · 삭제 | P0 | REQ-BOARD-03·04 | TC-BOARD-02-N1~S4(13) | N·B·E·S·X |
| F-BOARD-03 | 드래그 상태 · 순서 변경 | P0 | REQ-BOARD-05·06 | TC-BOARD-03-N1~X1(9) | N·T·S·X |
| F-BOARD-04 | 순서 갱신 행 수 최소화 | P0 | REQ-BOARD-07 | TC-BOARD-04-C1~X3(9) | C·B·X·E |
| F-BOARD-05 | 드래그 실패 복원 | P1 | REQ-BOARD-08 | TC-BOARD-05-N1~X3(6) | N·X·C |
| F-BOARD-06 | 카드 시간 정보 표시 | P1 | REQ-BOARD-09 | TC-BOARD-06-N1~S1(6) | N·C·X·S |
| F-BOARD-07 | 마감 임박 강조 · 컬럼 카드 수 | P2 | REQ-BOARD-10 | TC-BOARD-07-N1~Z1(6) | N·X·Z |
| F-BOARD-08 | 업무 허브 4탭 | P0 | REQ-BOARD-11·12 | TC-BOARD-08-N1~X2(7) | N·C·X |
| F-BOARD-09 | 할 일 뷰 | P1 | REQ-BOARD-13 | TC-BOARD-09-N1~X1(6) | N·B·E·X |
| F-BOARD-10 | 간트 차트 뷰 | P1 | REQ-BOARD-14·15 | TC-BOARD-10-N1~X3(7) | N·X·C |
| F-BOARD-11 | 간트 기간 드래그 조정 | P2 | REQ-BOARD-16 | TC-BOARD-11-N1~X1(7) | N·C·E·S·X |
| F-BOARD-12 | WBS 트리 뷰 | P1 | REQ-BOARD-17·18 | TC-BOARD-12-N1~X4(8) | N·X·C |
| F-BOARD-13 | WBS 롤업 요약 · 진척률 | P1 | REQ-BOARD-19 | TC-BOARD-13-N1~X1(6) | N·B·C·X |
| F-BOARD-14 | WBS 인라인 편집 · 하위 추가 · 승격/강등 | P1 | REQ-BOARD-20·21 | TC-BOARD-14-N1~X3(11) | N·E·S·X |
| F-BOARD-15 | 태스크 생성 모달 단일 레이어 | P0 | REQ-BOARD-22 | TC-BOARD-15-N1~X3(6) | N·S·X |
| F-BOARD-16 | 태스크 ↔ 기록 항목 연결 | P0 | REQ-BOARD-23·24 | TC-BOARD-16-N1~X2(7) | N·S·E·X·C |
| F-BOARD-17 | 기록 저장 시 자동 착수 전이 | P1 | REQ-BOARD-25·26 | TC-BOARD-17-T1~C2(8) | T·X·S·C |
| F-TASK-01 | 태스크 상세 화면 | P0 | REQ-TASK-01·02 | TC-TASK-01-N1~X2(9) | N·E·S·X |
| F-TASK-02 | 태스크 투입 시간 조회 | P0 | REQ-TASK-03 | TC-TASK-02-N1~X2(13) | N·S·C·X·E |
| F-TASK-03 | 태스크 이력 기록 · 조회 | P0 | REQ-TASK-04·05 | TC-TASK-03-N1~X3(11) | N·T·X·S·B |
| F-TASK-04 | 이슈 보고 | P1 | REQ-TASK-06 | TC-TASK-04-N1~X1(7) | N·B·S·X |
| F-TASK-05 | 이슈 해결 처리 | P1 | REQ-TASK-07 | TC-TASK-05-T1~T2(7) | T·N·S·E |
| F-TASK-06 | 이슈 태스크 승격 | P1 | REQ-TASK-08 | TC-TASK-06-N1~B1(8) | N·C·T·X·E·B |
| F-TASK-07 | 이슈 처리 내용 작성 | P1 | REQ-TASK-09 | TC-TASK-07-N1~X1(7) | N·B·E·S·X |
| F-TASK-08 | 태스크 댓글 — 진행 상황 공유 · 이슈 논의 | P1 | REQ-TASK-10·11 | TC-TASK-08-N1~C1(11) | N·S·B·X·C |
| F-TASK-09 | 태스크 첨부파일 | P1 | REQ-TASK-12~14 | TC-TASK-09-N1~C1(12) | N·S·E·X·C |

- **기능 26/26 매핑 · 누락 0** — F-BOARD-01~17 · F-TASK-01~09 전수가 ≥1 TC를 갖는다.
- **REQ 40/40 매핑 · 누락 0** — REQ-BOARD-01~26 · REQ-TASK-01~14 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **214**(종전 213 + D-18 신설 1 — TC-BOARD-11-S1). 접두별로는 BOARD **129** · TASK **85**다.
- **도메인 에러 코드 전수 커버**: board.invalid_sort_key(422 — TC-BOARD-04-E1) · board.invalid_hierarchy(422 — TC-BOARD-14-E1~E3) · board.invalid_date_range(422 — TC-BOARD-02-E1 · TC-BOARD-11-E1) · board.invalid_status(422 — TC-BOARD-02-E2) · **board.create_forbidden(403 — TC-BOARD-02-S2·S3)** · **board.delete_forbidden(403 — TC-BOARD-02-S1)** · task.issue_forbidden(403 — TC-TASK-04-S1 · TC-TASK-05-S3) · task.issue_already_resolved(409 — TC-TASK-05-E1) · task.issue_content_immutable(403 — TC-TASK-04-S2) · **task.issue_resolution_immutable(403 — TC-TASK-07-E1·E2)** · **task.comment_forbidden(403 — TC-TASK-08-S2)** · **task.attachment_forbidden(403 — TC-TASK-09-S1·S3)** · **task.attachment_too_large(422 — TC-TASK-09-E1)** · **task.attachment_type_not_allowed(422 — TC-TASK-09-E2)** · team.field_locked(403 — TC-BOARD-14-S3) · team.not_leader(403 — TC-TASK-02-S4) · team.issue_already_promoted(409 — TC-TASK-06-E1) · log.duplicate_task_entry(409 — TC-BOARD-16-E1) · common.not_found(404 — TC-TASK-01-S1) · common.validation_failed(400 — TC-BOARD-02-B1) · common.invalid_pagination(400 — TC-BOARD-09-E1).
- **상위 게이트 연결**: **G-2 ⑤**(TC-TASK-02-S1 — member_task_entries 반환에 memo 부재, 본인 경로와 memo 하나만 다름) · G-7 컬럼 가드(TC-BOARD-14-S3 · TC-TASK-04-S2) · G-8 감사(TC-TASK-02-C1·X1) · T-5b(TC-TASK-02-S3) · T-8(TC-TASK-01-S2) · T-13(**TC-BOARD-02-S1 — 결정2로 판정 축이 담당자 본인에서 팀장·관리자로 이관됐다**) · T-19(TC-BOARD-14-S3) · T-26(TC-TASK-03-S1) · T-32·T-33(TC-TASK-02-N4·X1) · 교차 계정 4항(TC-BOARD-16-S1).
- **AC 연결**: **AC-05**(카드 이동 1행 갱신 — TC-BOARD-04-C1).
- **미팅 요구 연결**: 요구 4 태스크 이력(F-TASK-03 전량) · 요구 8 모달 무중첩(TC-BOARD-15-S1·X1) · 요구 10 페이지네이션(TC-BOARD-09-B1·E1 · TC-TASK-03-B1) · 요구 12 이슈→태스크 승격(F-TASK-06 전량) · 요구 13 WBS 계층·롤업(F-BOARD-12·13·14).
- **잔여 위험 연결**: R-13(TC-TASK-01-X1 — 팀원 개인 태스크의 수용된 노출).
- **판정 근거**: 개인 태스크(team_id IS NULL)도 담당자를 관할하는 팀장·관리자에게 보인다 — tasks_select가 team_id가 아니라 소유자 축(user_id = uid OR is_my_member(tasks.user_id))으로 판정하기 때문이다. 수용된 노출로 잔여 위험 R-13에 등재돼 있다.
- **결정0726 반영**: 결정1(생성 권한 축소 — TC-BOARD-02-S2·S3) · 결정2(삭제 권한 이관 — TC-BOARD-02-S1·N3·X1) · 결정3(협업 표면 신설 — F-TASK-08·09) · 결정4(이슈 처리 내용 — F-TASK-07)가 이 파일에서 전수 실증된다.
- **D-18 반영**: 컬럼 가드 잠금이 **6컬럼**으로 넓어져 기간 편집이 팀장·관리자 전용이 된다 — 간트 RPC 경로(TC-BOARD-11-S1) · WBS 인라인 편집 표면(TC-BOARD-14-S3) · move_task 무관성(TC-BOARD-04-X3)이 이 파일 소관이고, **가드 자체의 거부·허용 판정은 [22](./22_tc_team.md) TC-TEAM-11-S4·S5·N4**가 실증한다. 타인 배정 개인 태스크 부재(team.assignment_requires_team 422)는 [22](./22_tc_team.md) TC-TEAM-09-E3 소관이다.

## 관련 문서

- 기록 항목·투입 분 원천 → [12_tc_worklog.md](./12_tc_worklog.md)
- 팀 열람 경계·컬럼 가드·재지정 → [22_tc_team.md](./22_tc_team.md)
- 공수 정확도 입력(난이도·제한 시간) → [17_tc_efficiency.md](./17_tc_efficiency.md)
- 모달·페이지네이션 공통 규약 → [20_tc_common.md](./20_tc_common.md)
- 검증 SQL(DATA-BOARD-* · DATA-TASK-*) → [02_backend_testing.md](./02_backend_testing.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
