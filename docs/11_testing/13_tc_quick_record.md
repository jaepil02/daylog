# 13. 빠른 기록(QUICK) 상세 테스트 케이스

> **대상**: DayLog 빠른 기록 도메인 — 기능 9개(F-QUICK-01~09) · 요구사항 12개(REQ-QUICK-01~12)의 전수 케이스
> **작성일**: 2026-07-25
> **원천**: [../02_features/04_quick_record.md](../02_features/04_quick_record.md) · [../03_requirements/05_quick_record.md](../03_requirements/05_quick_record.md) · [../05_database/03_work_logs.md](../05_database/03_work_logs.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../06_api/04_worklog.md](../06_api/04_worklog.md) · [../07_screen/06_quick_record.md](../07_screen/06_quick_record.md) · [01_test_strategy.md](./01_test_strategy.md)

30분 경계마다 전역 오버레이로 직전 슬롯을 묻는 입력 루프다. 검증의 핵심은 **"무엇이 DB에 남고 무엇이 남지 않는가"** 다 — 저장은 슬롯 + 항목 행을, 건너뛰기는 skipped 행 하나를 남기고, **스누즈는 아무것도 남기지 않는다**. 셋의 화면 결과는 "모달이 닫힌다"로 동일하므로 화면만 보면 구별되지 않는다. 또 하나의 축은 **경계 판정 방식**이다 — 장시간 setTimeout에 의존하면 비활성 탭에서 타이머가 지연·병합돼 경계를 통째로 건너뛰는데, 이것도 화면에서는 "알림이 안 왔다"로만 보인다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | 계정 M1(팀원 · 근무 09:00~18:00 · 제외 점심 12:30~13:30 · exclude_weekends true) |
| 알림 설정 | interval_minutes 30 · snooze_minutes 5 · exclusions 점심 1구간 |
| 카테고리 | 전사 공용 활성 4종 + 보관 1종 |
| 태스크 | M1 담당 BACKLOG 태스크 1건(자동 착수 전이 검증용) |
| 누락 큐 | 근무시간 내 비어 있는 과거 슬롯 4개 이상(기록 없음 · 건너뜀 아님) |
| 제외 판정 | 공휴일 1일 · 종일 휴가 1일 · 반차 1일 · 주말 1일 |
| 알림 권한 | 브라우저 알림 권한 허용 상태 1회 · 거부 상태 1회 |
| 메모 제안 | 최근·빈출 메모가 산출되도록 과거 기록 다수 |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 26개 적용 + 애플리케이션 구동이다. 경계 케이스는 시각을 경계 직후로 이동시켜 재현한다.

---

## F-QUICK-01 30분 경계 감지  P0

**근거 REQ**: REQ-QUICK-01(30초 주기 폴링으로 실제 시각을 읽어 직전 경계 통과 판정 · 탭 가시성 복귀에서 즉시 재확인 · **장시간 setTimeout 미의존** · 경계·시각 계산은 공통 시간 유틸)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-01-N1 | 정상 | P0 | 근무시간 중 | 30분 경계 도달 | 빠른 기록 오버레이가 뜬다 | 변이 없음(질의 단계). 대상은 **직전 30분 슬롯**이다 | F-QUICK-01·REQ-QUICK-01 |
| TC-QUICK-01-X1 | 엣지 | P0 | 탭을 비활성으로 두고 경계 2개 이상 경과 | 탭으로 복귀 | 즉시 오버레이가 뜬다 | **가시성 복귀 이벤트에서 현재 시각을 재확인**한다 — 장시간 setTimeout이면 비활성 탭에서 타이머가 지연·병합돼 경계를 통째로 건너뛴다 | REQ-QUICK-01 |
| TC-QUICK-01-X2 | 엣지 | P0 | — | 경계 판정 구현 방식 확인 | — | **30초 주기 폴링**이며 장시간 setTimeout 의존이 0건이다 — 화면에서는 "알림이 안 왔다"로만 보여 구현 검토로 확인한다 | REQ-QUICK-01 |
| TC-QUICK-01-Z1 | 시간대 | P0 | timezone Asia/Seoul | 경계 판정 시각 확인 | 벽시계 기준 :00·:30 | 경계·시각 계산이 **공통 시간 유틸**을 거친다 | REQ-QUICK-01·REQ-CMN-01 |
| TC-QUICK-01-Z2 | 시간대 | P1 | timezone 변경 직후 | 경계 도달 | 새 시간대 기준으로 판정 | 타임테이블 현재 시각 인디케이터와 **동일한 시각 소스**를 쓴다 — 두 값이 갈리면 알림과 화면이 어긋난다 | REQ-QUICK-01·REQ-LOG-17 |
| TC-QUICK-01-E1 | 오류 | P1 | — | 아직 도래하지 않은 슬롯에 대한 질의 요청 | 오버레이가 뜨지 않는다 | quick.slot_not_due(409) | REQ-QUICK-01 |
| TC-QUICK-01-X3 | 엣지 | P1 | 근무시간 밖 | 경계 도달 | 오버레이가 뜨지 않는다 | 질의 대상 제외 판정을 따른다(F-QUICK-07) | REQ-QUICK-01·REQ-QUICK-10 |

---

## F-QUICK-02 빠른 기록 모달  P0

**근거 REQ**: REQ-QUICK-02(전역 오버레이로 직전 슬롯 입력창 · 어느 화면에서든 같은 오버레이 · 현재 작업 상태 유지 · **화면 코드 없는 전역 레이어이며 모달 위에 모달을 얹지 않는다**) · REQ-QUICK-03(항목 추가로 다중 항목 입력 · 상한·건너뜀 가드·배분 분 규약이 타임테이블과 동일 · **같은 upsert_work_log RPC**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-02-N1 | 정상 | P0 | 경계 도달 | 여러 화면에서 각각 오버레이 확인 | 어느 화면에서든 같은 오버레이 | 현재 화면의 작업 상태를 잃지 않는다 | F-QUICK-02·REQ-QUICK-02 |
| TC-QUICK-02-S1 | 보안 | P0 | 모달·다이얼로그가 열린 상태 | 경계 도달 | **모달 위에 오버레이가 얹히지 않는다** | 동시 오버레이 레이어 수가 항상 1이다(미팅 요구 8) | REQ-QUICK-02·REQ-CMN-06 |
| TC-QUICK-02-N2 | 정상 | P0 | 오버레이 표시 | 항목 2개 입력 후 저장 | 저장 완료 | work_logs 1행 + work_log_entries 2행 — **타임테이블과 같은 결과** | REQ-QUICK-03 |
| TC-QUICK-02-C1 | 동시성·정합 | P0 | 위와 동일 | 같은 슬롯을 타임테이블에서도 저장 | 마지막 결과 표시 | 두 경로가 **같은 upsert_work_log RPC**를 쓰므로 결과가 동일하다 · work_logs 정확히 1행 | REQ-QUICK-03·REQ-LOG-11 |
| TC-QUICK-02-B1 | 경계 | P1 | max_entries_per_slot 4 | 항목 4개 저장 / 5개 시도 | 성공 / 오류 | log.entry_limit_exceeded(422) — **work_log_entries_limit_guard 트리거**가 강제한다(화면 검증은 보조) | REQ-QUICK-03·REQ-LOG-07 |
| TC-QUICK-02-B2 | 경계 | P0 | 항목 4개 저장 | 배분 분 확인 | 각 7.5분 | 합이 정확히 30.0 — **정수로 반올림하지 않는다** | REQ-QUICK-03·REQ-LOG-09 |
| TC-QUICK-02-E1 | 오류 | P1 | 보관 카테고리 | 그 카테고리로 저장 | 오류 통지 | log.category_archived(422) | REQ-QUICK-03·REQ-LOG-03 |
| TC-QUICK-02-E2 | 오류 | P1 | 같은 태스크를 두 항목에 연결 | 저장 | 오류 통지 | log.duplicate_task_entry(409) | REQ-QUICK-03·REQ-LOG-08 |
| TC-QUICK-02-X1 | 엣지 | P1 | — | 화면 코드 확인 | 독립 화면 코드가 없다 | QUICK-MODAL은 전역 오버레이이며 라우트를 갖지 않는다 | REQ-QUICK-02 |

---

## F-QUICK-03 브라우저 알림 · 권한 거부 폴백  P1

**근거 REQ**: REQ-QUICK-04(Notification API 병행 발송 · 최초 사용 시 권한 요청 흐름 · **권한이 거부돼도 앱 내 모달은 정상 동작** · 거부 상태의 발송 요청은 quick.notification_denied(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-03-N1 | 정상 | P1 | 권한 미결정 | 최초 경계 도달 | 권한 요청 흐름 제공 | 변이 없음 | F-QUICK-03·REQ-QUICK-04 |
| TC-QUICK-03-N2 | 정상 | P1 | 권한 허용 | 경계 도달 | 브라우저 알림 + 앱 내 오버레이 | 둘이 병행 발송된다 | REQ-QUICK-04 |
| TC-QUICK-03-X1 | 엣지 | P0 | **권한 거부** | 경계 도달 | **앱 내 오버레이는 정상으로 뜬다** | 알림은 보조 수단이며 입력 루프의 전제 조건이 아니다 — 거부 시 루프가 멈추면 실패다 | REQ-QUICK-04 |
| TC-QUICK-03-E1 | 오류 | P1 | 권한 거부 | 알림 발송 요청 | 앱 내 모달로 폴백 | quick.notification_denied(403) | REQ-QUICK-04 |
| TC-QUICK-03-X2 | 엣지 | P1 | 권한 거부 상태 | 설정에서 권한 재요청 안내 확인 | 안내 제공 | 브라우저 설정으로 유도한다 | REQ-QUICK-04·REQ-SET-07 |
| TC-QUICK-03-X3 | 엣지 | P2 | 알림 미지원 브라우저 | 경계 도달 | 앱 내 오버레이만 | 우아한 저하 | REQ-QUICK-04 |

---

## F-QUICK-04 저장 · 스누즈 · 건너뛰기  P0

**근거 REQ**: REQ-QUICK-05(upsert_work_log로 슬롯 + 항목 원자 저장 · 태스크 연결 시 자동 착수 전이 + 태스크 캐시 교차 무효화 · 미도래 슬롯 저장은 quick.slot_not_due(409)) · REQ-QUICK-06(**스누즈는 클라이언트 타이머이며 DB에 아무 행도 남기지 않는다** · 새로고침·재접속 시 다시 미기록으로 질의) · REQ-QUICK-07(건너뛰기는 skipped = true 슬롯 행 · 항목은 만들지 않음)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-04-N1 | 정상 | P0 | 오버레이 표시 | 카테고리 선택 후 저장 | 모달 닫힘 | work_logs 1행(skipped false) + work_log_entries 1행 | F-QUICK-04·REQ-QUICK-05 |
| TC-QUICK-04-T1 | 상태전이 | P1 | BACKLOG 태스크 연결 | 저장 | 태스크가 진행으로 전이 | **auto_start_task 트리거** — 경로와 무관하게 걸린다 | REQ-QUICK-05·REQ-BOARD-25 |
| TC-QUICK-04-C1 | 동시성·정합 | P1 | 위와 동일 | 저장 직후 보드 확인 | 즉시 반영 | 태스크 캐시 교차 무효화 | REQ-QUICK-05·REQ-BOARD-26 |
| TC-QUICK-04-E1 | 오류 | P1 | — | 미도래 슬롯에 저장 요청 | 오류 통지 | quick.slot_not_due(409) | REQ-QUICK-05 |
| TC-QUICK-04-N2 | 정상 | P0 | 오버레이 표시 | **스누즈** | 모달 닫힘 | **work_logs 행 수 불변 — 아무 행도 남지 않는다.** 화면 결과가 저장·건너뛰기와 같으므로 행 수 대조가 유일한 판정 수단이다 | REQ-QUICK-06 |
| TC-QUICK-04-B1 | 경계 | P1 | snooze_minutes 5 | 스누즈 후 5분 경과 | 같은 슬롯을 재질의 | 클라이언트 타이머로 재질의한다 | REQ-QUICK-06 |
| TC-QUICK-04-X1 | 엣지 | P0 | 스누즈 직후 | **새로고침** | 그 슬롯이 다시 질의된다 | 스누즈가 비영속이라 미기록으로 남아 있다. **영속하면 "나중에 하겠다"가 사실상 건너뜀과 같아져 분모 판정이 흐려진다** | REQ-QUICK-06 |
| TC-QUICK-04-N3 | 정상 | P0 | 오버레이 표시 | **건너뛰기** | 모달 닫힘 | **work_logs 1행 · skipped = true · work_log_entries 0행** | REQ-QUICK-07 |
| TC-QUICK-04-E2 | 오류 | P1 | 건너뜀 슬롯 | 그 슬롯에 항목 추가 시도 | 오류 통지 | log.entry_on_skipped_slot(409) — 먼저 건너뜀을 해제해야 한다 | REQ-QUICK-07·REQ-LOG-08 |
| TC-QUICK-04-C2 | 동시성·정합 | P0 | 세 경로 각각 실행 후 | work_logs 행 수 대조 | — | 저장 1행(항목 있음) · 건너뛰기 1행(항목 0) · **스누즈 0행**. 세 상태가 DB에서 구별된다 | REQ-QUICK-05·06·07 |

---

## F-QUICK-05 건너뜀 셋째 상태  P0

**근거 REQ**: REQ-QUICK-08(건너뜀은 기록도 미기록도 아닌 셋째 상태 · 대시보드 기록률·효율 기록 충실도·주간 히트맵·미기록 리마인더 판정에서 **분모와 분자 모두에서 빠진다** · 분자에서만 빼면 건너뛸수록 기록률이 내려가 허위 기록을 유발한다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-05-N1 | 정상 | P0 | 건너뜀 슬롯 존재 | 타임테이블 확인 | 미기록과 **다른 표시** | 세 상태가 시각적으로 구분된다 | F-QUICK-05·REQ-QUICK-08·REQ-LOG-02 |
| TC-QUICK-05-C1 | 동시성·정합 | P0 | 근무 16슬롯 중 기록 8 · 건너뜀 2 · 미기록 6 | 기록률 확인 | 8 ÷ 14 | **분모와 분자 모두에서 빠진다** — 8 ÷ 16이면 분자에서만 뺀 것이고, 건너뛸수록 기록률이 내려가 사용자가 허위 기록을 남기게 된다 | REQ-QUICK-08 |
| TC-QUICK-05-C2 | 동시성·정합 | P0 | 위와 동일 | 대시보드 기록률·효율 기록 충실도·주간 히트맵·리마인더 판정을 대조 | 네 곳의 처리가 동일 | 판정이 한 곳에서만 갈려도 화면 간 값이 어긋난다 | REQ-QUICK-08·REQ-EFF-06 |
| TC-QUICK-05-X1 | 엣지 | P0 | 건너뜀 슬롯 | 미기록 칩 목록 확인 | 칩에 나타나지 않는다 | 건너뜀은 "기록할 것이 없다고 판단한 것"이라 미기록 안내 대상이 아니다 | REQ-QUICK-08·REQ-DASH-04 |
| TC-QUICK-05-X2 | 엣지 | P0 | 건너뜀 슬롯 | 누락 큐 대상 확인 | 큐에 들어가지 않는다 | 다시 묻지 않는다 | REQ-QUICK-08·REQ-QUICK-09 |
| TC-QUICK-05-T1 | 상태전이 | P1 | 건너뜀 슬롯 | 건너뜀 해제 후 기록 저장 | 기록 상태로 전환 | skipped false + 항목 생성 · 기록률 분모·분자에 다시 산입된다 | REQ-QUICK-08 |
| TC-QUICK-05-B1 | 경계 | P1 | 근무 전 슬롯이 건너뜀 | 기록률 확인 | 기록 대상 없음 안내 | 분모가 0이 된다 | REQ-QUICK-08·REQ-DASH-02 |

---

## F-QUICK-06 누락 구간 순차 질의  P1

**근거 REQ**: REQ-QUICK-09(가시성 복귀 시 현재 시각까지 비어 있는(기록 없음 · 건너뜀 아님) 과거 슬롯을 큐로 만들어 순차 질의 · **일자 범위 단일 쿼리 1회** · 남은 슬롯 수 배너 · 중단·재개 허용 · 중단 상태 비영속)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-06-N1 | 정상 | P1 | 비어 있는 과거 슬롯 4개 | 탭 복귀 | 큐가 순차로 질의된다 + 남은 슬롯 수 배너 | 대상은 기록 없음 · 건너뜀 아님 슬롯이다 | F-QUICK-06·REQ-QUICK-09 |
| TC-QUICK-06-C1 | 동시성·정합 | P0 | 위와 동일 | 큐 생성 시 요청 수 측정 | — | **일자 범위 단일 쿼리 1회** — 슬롯별 반복 조회 0건 | REQ-QUICK-09·REQ-GLB-16 |
| TC-QUICK-06-N2 | 정상 | P1 | 큐 진행 중 | 한 슬롯 저장 | 다음 슬롯으로 진행 · 배너 수 감소 | 순차 처리 | REQ-QUICK-09 |
| TC-QUICK-06-N3 | 정상 | P1 | 큐 진행 중 | 중단 | 큐가 멈춘다 | 변이 없음 | REQ-QUICK-09 |
| TC-QUICK-06-X1 | 엣지 | P1 | 중단 상태 | 새로고침 | 큐가 다시 만들어진다 | **중단 상태는 영속하지 않는다** — 미기록 슬롯은 여전히 미기록이므로 다시 질의 대상이 된다 | REQ-QUICK-09 |
| TC-QUICK-06-X2 | 엣지 | P1 | 큐 대상 0건 | 탭 복귀 | 배너·오버레이가 뜨지 않는다 | 빈 큐 처리 | REQ-QUICK-09·REQ-CMN-07 |
| TC-QUICK-06-X3 | 엣지 | P1 | 큐에 건너뜀 슬롯 포함 시도 | 큐 확인 | 포함되지 않는다 | 건너뜀은 이미 판단이 끝난 상태다 | REQ-QUICK-09·REQ-QUICK-08 |

---

## F-QUICK-07 제외 시간대 · 주말 · 휴가 · 공휴일 제외  P1

**근거 REQ**: REQ-QUICK-10(질의 대상·누락 큐에서 exclusions·주말·휴가(종일 0·반차 반일)·공휴일·근무 window 밖을 뺀다 · **판정은 기록률 분모 단일 정본(REQ-EFF-05)을 그대로 소비하고 재정의하지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-07-N1 | 정상 | P1 | 점심 제외 구간 | 그 시각에 경계 도달 | 오버레이가 뜨지 않는다 | notification_settings.exclusions 반영 | F-QUICK-07·REQ-QUICK-10 |
| TC-QUICK-07-X1 | 엣지 | P1 | exclude_weekends true · 토요일 | 경계 도달 | 뜨지 않는다 | 주말 제외 | REQ-QUICK-10 |
| TC-QUICK-07-X2 | 엣지 | P1 | 공휴일 | 경계 도달 | 뜨지 않는다 | holidays 판정 | REQ-QUICK-10 |
| TC-QUICK-07-X3 | 엣지 | P1 | 종일 휴가일 | 경계 도달 | 뜨지 않는다 | leaves FULL | REQ-QUICK-10 |
| TC-QUICK-07-B1 | 경계 | P1 | 오전 반차일 | 오전·오후 경계에서 각각 확인 | 오전은 안 뜨고 오후는 뜬다 | 반차는 **해당 반일만** 제외한다 | REQ-QUICK-10 |
| TC-QUICK-07-X4 | 엣지 | P1 | 근무 window 밖 시각 | 경계 도달 | 뜨지 않는다 | 근무 window 판정은 daily_work_schedules 우선·profiles 폴백 | REQ-QUICK-10·REQ-LOG-25 |
| TC-QUICK-07-C1 | 동시성·정합 | P0 | 하루치 | **질의 대상 슬롯 집합과 기록률 분모 집합을 대조** | 두 집합이 동일 | **정본을 그대로 소비**하고 재정의하지 않는다 — 질의 대상과 기록률 분모가 갈리면 "묻지 않은 슬롯이 미기록으로 잡힌다" | REQ-QUICK-10·REQ-EFF-06 |
| TC-QUICK-07-X5 | 엣지 | P1 | exclusions를 2구간으로 변경 | 질의 대상·기록률 재확인 | 두 값이 함께 바뀐다 | 제외 시간대는 질의 제외이자 분모 제외라는 이중 용도다 | REQ-QUICK-10·REQ-SET-06 |

---

## F-QUICK-08 3초 이내 기록 UX  P1

**근거 REQ**: REQ-QUICK-11(모달 진입 시 입력란 자동 포커스 · Enter 저장 · Esc 스누즈 · 카테고리는 방향키·Tab 이동 · 포커스 트랩 · **카테고리 선택부터 저장까지 3초 내 완료 목표**로 기본 선택·최근 사용 반영)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-08-N1 | 정상 | P1 | 오버레이 표시 | 진입 직후 확인 | 입력란에 자동 포커스 | 마우스 이동 없이 시작된다 | F-QUICK-08·REQ-QUICK-11 |
| TC-QUICK-08-N2 | 정상 | P1 | 오버레이 표시 | Enter | 저장 | 키보드만으로 완결된다 | REQ-QUICK-11 |
| TC-QUICK-08-N3 | 정상 | P1 | 오버레이 표시 | Esc | 스누즈 | **행이 남지 않는다** | REQ-QUICK-11·REQ-QUICK-06 |
| TC-QUICK-08-N4 | 정상 | P1 | 오버레이 표시 | 방향키·Tab으로 카테고리 이동 | 선택 이동 | 키보드 도달 가능 | REQ-QUICK-11·REQ-NFR-05 |
| TC-QUICK-08-X1 | 엣지 | P1 | 오버레이 표시 | Tab을 계속 누름 | 포커스가 오버레이 밖으로 나가지 않는다 | 포커스 트랩 | REQ-QUICK-11·REQ-CMN-06 |
| TC-QUICK-08-X2 | 엣지 | P1 | 최근 사용 카테고리 존재 | 오버레이 진입 | 기본 선택이 최근 사용을 반영 | 3초 목표를 위한 기본값 | REQ-QUICK-11 |
| TC-QUICK-08-X3 | 엣지 | P2 | 390×844 터치 | 오버레이 조작 | 터치로 완결 가능 | 최소 타깃 크기 확보 | REQ-QUICK-11·REQ-CMN-10 |

---

## F-QUICK-09 최근 메모 제안 · 직전 기록 이어가기  P2

**근거 REQ**: REQ-QUICK-12(최근·빈출 메모를 칩으로 제시 · 직전 슬롯과 같은 항목 구성 저장 액션 · **제안 후보는 본인 기록 범위에서만 산출하고 타인 메모를 노출하지 않는다** · 이어가기는 copy_previous_slot과 동일 복제 규칙)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-QUICK-09-N1 | 정상 | P2 | 과거 기록 다수 | 오버레이 진입 | 최근·빈출 메모 칩 표시 | 본인 기록에서 산출 | F-QUICK-09·REQ-QUICK-12 |
| TC-QUICK-09-N2 | 정상 | P2 | 칩 표시 | 칩 선택 | 메모가 한 번에 입력된다 | 저장 시 work_log_entries.memo에 반영 | REQ-QUICK-12 |
| TC-QUICK-09-S1 | 보안 | P0 | M2의 기록 존재 | M1 세션에서 제안 칩 확인 | 타인 메모가 없다 | **본인 기록 범위에서만 산출**한다 — 소유자 RLS로 타인 항목이 조회되지 않는다 | REQ-QUICK-12·REQ-GLB-02 |
| TC-QUICK-09-N3 | 정상 | P2 | 직전 슬롯에 항목 2개 | 이어가기 실행 | 같은 구성으로 저장 | 카테고리·태스크 연결·표시 순서를 복제한다 | REQ-QUICK-12 |
| TC-QUICK-09-X1 | 엣지 | P2 | 위와 동일 | 이어가기 결과의 메모 확인 | 메모는 비어 있다 | copy_previous_slot과 **동일 복제 규칙** — 메모는 그 시각에 한 일의 서술이라 복제하지 않는다 | REQ-QUICK-12·REQ-LOG-16 |
| TC-QUICK-09-X2 | 엣지 | P2 | 직전 슬롯 없음·건너뜀 | 이어가기 실행 | 대상 없음 안내 | common.not_found(404) | REQ-QUICK-12·REQ-LOG-16 |
| TC-QUICK-09-X3 | 엣지 | P2 | 과거 기록 0건 | 오버레이 진입 | 칩이 표시되지 않는다 | 빈 상태 | REQ-QUICK-12·REQ-CMN-07 |

---

## 커버리지 확인 (QUICK 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-QUICK-01 | 30분 경계 감지 | P0 | REQ-QUICK-01 | TC-QUICK-01-N1~X3(7) | N·X·Z·E |
| F-QUICK-02 | 빠른 기록 모달 | P0 | REQ-QUICK-02·03 | TC-QUICK-02-N1~X1(9) | N·S·C·B·E·X |
| F-QUICK-03 | 브라우저 알림 · 권한 거부 폴백 | P1 | REQ-QUICK-04 | TC-QUICK-03-N1~X3(6) | N·X·E |
| F-QUICK-04 | 저장 · 스누즈 · 건너뛰기 | P0 | REQ-QUICK-05·06·07 | TC-QUICK-04-N1~C2(10) | N·T·C·E·B·X |
| F-QUICK-05 | 건너뜀 셋째 상태 | P0 | REQ-QUICK-08 | TC-QUICK-05-N1~B1(7) | N·C·X·T·B |
| F-QUICK-06 | 누락 구간 순차 질의 | P1 | REQ-QUICK-09 | TC-QUICK-06-N1~X3(7) | N·C·X |
| F-QUICK-07 | 제외 시간대 · 주말 · 휴가 · 공휴일 제외 | P1 | REQ-QUICK-10 | TC-QUICK-07-N1~X5(8) | N·X·B·C |
| F-QUICK-08 | 3초 이내 기록 UX | P1 | REQ-QUICK-11 | TC-QUICK-08-N1~X3(7) | N·X |
| F-QUICK-09 | 최근 메모 제안 · 직전 기록 이어가기 | P2 | REQ-QUICK-12 | TC-QUICK-09-N1~X3(7) | N·S·X |

- **기능 9/9 매핑 · 누락 0** — F-QUICK-01~09 전수가 ≥1 TC를 갖는다.
- **REQ 12/12 매핑 · 누락 0** — REQ-QUICK-01~12 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **68**.
- **에러 코드 커버**: quick.slot_not_due(409 — TC-QUICK-01-E1·TC-QUICK-04-E1) · quick.notification_denied(403 — TC-QUICK-03-E1) · log.entry_limit_exceeded(422 — TC-QUICK-02-B1) · log.entry_on_skipped_slot(409 — TC-QUICK-04-E2) · log.duplicate_task_entry(409 — TC-QUICK-02-E2) · log.category_archived(422 — TC-QUICK-02-E1) · common.not_found(404 — TC-QUICK-09-X2). **도메인 에러 코드 2종 전수 커버**.
- **AC 연결**: **AC-02**(30분 경계 알림·스누즈·누락 처리 — TC-QUICK-01-N1·X1 · TC-QUICK-04-N2·N3·X1 · TC-QUICK-06-N1. **스누즈는 DB에 아무 행도 남기지 않고 건너뛰기만 skipped로 영속한다**는 AC 문구를 TC-QUICK-04-C2가 직접 판정한다) · **AC-03**(TC-QUICK-02-C1).
- **분모 단일 정본 대조**: TC-QUICK-07-C1이 질의 대상 집합과 기록률 분모 집합의 동일성을 판정하며, 여섯 소비처 전체 일치는 [06](./06_critical_test_cases.md) CT-WIN-02와 [17](./17_tc_efficiency.md) TC-EFF-03-C1이 담당한다.

## 관련 문서

- 슬롯·항목 저장 경로 원천 → [12_tc_worklog.md](./12_tc_worklog.md)
- 분모 단일 정본 → [17_tc_efficiency.md](./17_tc_efficiency.md)
- 건너뜀 반영 소비처 → [11_tc_dashboard.md](./11_tc_dashboard.md) · [14_tc_weekly.md](./14_tc_weekly.md) · [19_tc_mail.md](./19_tc_mail.md)
- 알림 설정값 → [18_tc_settings.md](./18_tc_settings.md) F-SET-04
- 검증 SQL(DATA-LOG-*) → [02_backend_testing.md](./02_backend_testing.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
