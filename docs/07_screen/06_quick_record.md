# 06. 빠른기록 (QUICK)

> **대상**: QUICK-MODAL
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 존재하지 않는 skip_work_log RPC 인용을 upsert_work_log 단일 경로로 정정
> **원천**: daylog/src/components/quick/{QuickRecordHost,QuickRecordModal}.tsx · app/(app)/layout.tsx (.omc/handoffs/asbuilt/app_facts.md §1.4 · screen_facts.md §2.19 · notifications_facts.md §3.1)

---

## QUICK-MODAL — 빠른 기록

| 항목 | 내용 |
|------|------|
| 화면코드 | QUICK-MODAL |
| 라우트 | (전역 오버레이) |
| 접근권한 | 비인증 차단(FAB 미노출) / 팀원·팀장·관리자 전원 허용(본인) |
| 우선순위 | P0 |

**목적**: 현재 슬롯을 우하단 FAB으로 즉시 기록한다 — **수동 전용**.

**진입경로**: (app) 레이아웃 전역 마운트(<AppShell>{children}<QuickRecordHost/></AppShell>), 전 보호 라우트 공통.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 우하단 FAB — 빠른 기록 열기 | 클릭 시점의 currentSlotHm()(분≥30이면 :30)으로 현재 슬롯을 대상 결정. **수동 전용** — 30분 경계 자동 팝업·누락 큐 순차 질의·스누즈·브라우저 알림은 2026-07-22 결정으로 제거됨 | F-QUICK-01 |
| 기존 기록 프리필(대표 항목) | 그 슬롯에 skip 아니고 항목이 있으면 entries[0]의 카테고리·메모를 초기값으로. 보관 카테고리면 선택 없음으로 낙하 | F-QUICK-02 |
| 저장 시 동시 진행 항목 보존 | 빠른 기록은 대표 항목만 편집 — 기존 entries.slice(1)을 그대로 뒤에 붙여 전송(upsert_work_log가 전량 교체이므로), 기존 대표 항목 taskId도 유지. 2건 이상이면 "이 슬롯의 동시 진행 항목 N건은 그대로 유지됩니다" 안내 | F-QUICK-02 |
| 카테고리 선택(버튼+숫자키) | 활성 카테고리를 색 점+이름 버튼(role=radiogroup), 앞 9개 번호 뱃지 + 1~9 숫자키 즉시 선택(입력창 포커스·메모 입력 중이면 무시) | F-QUICK-03 |
| 메모 입력(자동 포커스·500자) | autoFocus TextField, maxLength=500 | F-QUICK-03 |
| Enter 저장 | Shift 없이 Enter이고 IME 조합 중이 아니면 즉시 저장, 카테고리 미선택이면 경고 | F-QUICK-03 |
| 최근 메모 칩(상위 5) | 최근 슬롯 80건을 최신순으로 읽어 항목 메모를 sort_order대로 펴고 중복 제거한 상위 5개, 클릭 시 메모에 채움 | F-QUICK-04 |
| 직전 기록 이어가기 | 직전 비-skip 로그의 항목 전체를 복사해 현재 슬롯에 저장, 라벨에 카테고리명+메모+"외 N건" | F-QUICK-05 |
| 건너뛰기 | skipSlot(activeIso) → skipped=true, 항목 0개로 영속. 성공 토스트 없이 모달만 닫힘. **앱 전체에서 skipSlot의 유일한 호출 경로**(2026-07-29 커밋 c9f7860에서 죽은 분기를 걷어 복구) | F-QUICK-06 |
| 취소 / X / Esc / 스크림 닫기 | 모두 onClose. **busy 중에는 닫히지 않는다** | F-QUICK-07 |
| 중복 실행 방지(busy) | 저장·건너뛰기·이어가기 모두 진입 시 busy 검사 후 설정, finally 해제. busy면 키보드·닫기·버튼 전부 잠김 | F-QUICK-07 |
| 자정 경계 갱신 | 1분 간격+탭 복귀 시 nowTick 갱신 → today가 넘어가면 조회가 새 날짜를 따라감 | F-QUICK-07 |

**주요 UI 요소**: 슬롯 시간·날짜, 카테고리 라디오 그리드(숫자키 뱃지), 메모 입력, 최근 메모 칩, "직전 기록 이어가기"(있을 때만), 동시 진행 항목 보존 안내, 하단 액션(건너뛰기/취소/저장).

**레이아웃·스크롤·모바일**: 우하단 고정 FAB(1024px 미만은 위치만 재조정, 하단 탭바 제거로 시스템 홈 인디케이터만 회피), 클릭 시 공용 Dialog(무스크롤 계약 상속). 640px 미만 카테고리 그리드 2열, 슬롯 시간 폰트 축소.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | profile 없으면 FAB 자체 미노출 |
| 빈 상태 | 해당 없음(모달은 항상 폼 형태) |
| 에러 | busy 동안 전 버튼 disabled/loading, 카테고리 미선택 저장 시도 시 인라인 경고, 실패 시 토스트 |
| 권한거부 | 해당 없음(전 사용자 공통, 별도 role 게이트 없음) |

**데이터 연동**

- useCategories/useDayLogs/useProfile/useRecentMemos → RPC **upsert_work_log** → **work_logs**·**work_log_entries**. 낙관적 갱신은 LOG-DAY와 동일한 worklog.ts 경로를 공유한다. **건너뛰기 전용 RPC는 없다** — skipSlot도 같은 upsert_work_log를 p_skipped=true·p_entries=[]로 부른다(mutations/worklog.ts의 rpc 호출은 이 하나뿐이며 skip_work_log는 앱 코드에 존재하지 않는다). 건너뜀은 별도 플래그 테이블이 아니라 **항목 0행 + skipped=true**로 표현되고, 기존 항목이 있던 슬롯이면 전량 교체가 그것을 함께 비운다.

**담은 기능ID**: F-QUICK-01 · F-QUICK-02 · F-QUICK-03 · F-QUICK-04 · F-QUICK-05 · F-QUICK-06 · F-QUICK-07

**비고**: **⚠ 실측 도달 불가 UI(U-8)** — 누락 큐 진행 바(queuePosition.total>1이면 "누락 슬롯 N개 중 M번째" + ProgressBar)는 호출부(QuickRecordHost.tsx)가 queuePosition={null}을 고정 전달해 절대 렌더되지 않는다. 자동 순차 질의 큐 자체가 폐지됐기 때문이며, 컴포넌트 코드만 죽지 않고 남아 있다. 알림 도메인의 스누즈 프리셋(30분/1시간/3시간/내일 아침)과 이 화면의 "건너뛰기"는 서로 다른 개념이다 — 전자는 notifications.snooze_until(서버 영속), 후자는 work_logs.skipped(슬롯 상태)이며 둘 다 notification_settings.snooze_minutes(구 전역 스누즈 축)는 참조하지 않는다(해당 컬럼은 DB에 하위 호환으로만 존치, 앱은 읽지도 쓰지도 않는다).
