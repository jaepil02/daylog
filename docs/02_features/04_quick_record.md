# QUICK — 빠른기록

> **대상**: 빠른기록(QUICK) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/components/quick/QuickRecordHost.tsx · daylog/src/components/quick/QuickRecordModal.tsx
> **개정일**: 2026-08-01 — 건너뜀 생성이 앱 전체에서 이 화면 단일 경로임을 실측으로 확정 · 연계 기능 ID를 재채번 결과로 갱신(QUICK은 번호 불변)

전역 오버레이(QUICK-MODAL)로 현재 슬롯을 빠르게 기록하는 **수동 전용** 입력 경로다. 30분 경계 자동 팝업·누락 큐 순차 질의·스누즈·브라우저 알림은 모두 제거됐다 — (app) 레이아웃에 전역 마운트된 우하단 FAB을 사용자가 직접 눌러야만 열린다. 저장 경로는 타임테이블과 같은 upsert_work_log RPC이며, 빠른 기록은 슬롯의 **대표 항목**(entries[0])만 편집하고 동시 진행 중인 나머지 항목은 그대로 보존해 재전송한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-QUICK-01** | 전역 FAB 수동 빠른 기록(자동 루프 없음·현재 슬롯 대상) | (app) 레이아웃 전역 마운트 플로팅 버튼이다. **수동 전용** — 30분 경계 자동 팝업·누락 큐 순차 질의·스누즈·브라우저 알림은 제거됐다. 클릭 시점의 currentSlotHm()(분≥30이면 :30)으로 오늘의 그 슬롯을 대상으로 삼는다. profile이 없으면 FAB을 렌더하지 않는다 | P0 |
| **F-QUICK-02** | 기존 기록 프리필·대표 항목 편집(동시 진행 항목 보존) | 그 슬롯에 skip 아니고 항목이 있으면 entries[0]의 카테고리·메모를 초기값으로 프리필한다(보관 카테고리면 선택 없음으로 낙하). 저장 시 기존 entries.slice(1)(동시 진행 항목)을 그대로 뒤에 붙여 전송하고 기존 대표 항목의 taskId도 유지한다 — 빠른 기록은 대표 항목만 편집한다. 기존 항목이 2개 이상이면 "이 슬롯의 동시 진행 항목 N건은 그대로 유지됩니다. 항목 편집은 타임테이블에서 하세요"를 안내한다 | P0 |
| **F-QUICK-03** | 카테고리 선택·숫자키 1~9·메모·Enter 저장 | 활성 카테고리를 색 점 + 이름 버튼(role=radiogroup)으로 제공하고 앞 9개에 번호 뱃지를 단다. 숫자키 1~9로 인덱스 카테고리를 즉시 선택하며(입력란 포커스·기존 입력이 있으면 타이핑 우선으로 무시), 메모는 autoFocus + 500자다. Shift 없는 Enter(IME 조합 중 제외)로 즉시 저장하고, 카테고리 미선택 시 "카테고리를 선택해 주세요" 인라인 경고를 낸다 | P0 |
| **F-QUICK-04** | 최근 메모 칩(상위 5) | 최근 슬롯 80건을 최신순으로 읽어 항목 메모를 sort_order대로 펴고 중복 제거한 상위 5개를 칩으로 제시한다(24자 초과 말줄임). 클릭하면 메모란에 채워진다 | P1 |
| **F-QUICK-05** | 직전 기록 이어가기 | 직전 비-skip 로그의 항목 전체를 복사해 현재 슬롯에 저장한다. 버튼 라벨에 카테고리명 + 메모(16자) + "외 N건"을 표시한다 | P1 |
| **F-QUICK-06** | 건너뛰기 — 슬롯 건너뜀 영속(앱 유일 생성 경로) | skipSlot(활성 슬롯)으로 skipped=true·항목 0개로 영속한다. 성공 토스트 없이 모달만 닫는다 — **앱 전체에서 skipped=true를 만드는 유일한 표면**이며(전수 검색상 skipSlot 호출부 1곳) 타임테이블은 해제·덮어쓰기만 한다(F-LOG-11) | P1 |
| **F-QUICK-07** | 닫기·중복 실행 방지·자정 경계 갱신 | 취소·X·Esc·스크림 닫기가 모두 onClose로 수렴하되 **busy 중에는 닫히지 않는다.** 저장·건너뛰기·이어가기 모두 busy 검사 후 진입해 중복 실행을 막는다(진행 중이면 키보드·닫기·버튼 전부 잠김). 1분 간격 + 탭 복귀 시 nowTick을 갱신해 자정을 넘기면 today가 새 날짜를 따라간다 | P1 |

---

## 처리 경로

```
FAB 클릭 (F-QUICK-01)
  → 현재 슬롯 대상 결정 → 기존 기록 프리필(대표 항목만) (F-QUICK-02)
    ├─ [저장]      카테고리·메모 입력(F-QUICK-03) → 대표 항목 교체 + 동시 진행 항목 보존 → upsert_work_log
    ├─ [이어가기]  직전 기록 항목 전체 복사(F-QUICK-05) → upsert_work_log
    └─ [건너뛰기]  skipSlot → skipped=true·항목 0 (F-QUICK-06)
```

건너뛰기 외에는 스누즈·자동 재질의 경로가 없다 — 닫으면(F-QUICK-07) 그 슬롯은 다음에 다시 이 화면을 열어야 처리된다.

---

## 관련 테이블

**work_logs**(슬롯 원장·건너뜀) · **work_log_entries**(기록 항목) · **categories**

RPC: **upsert_work_log** · **skipSlot 경로**(work_logs.skipped upsert). 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md), 스키마 정본은 [../05_database/03_work_logs.md](../05_database/03_work_logs.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| log.invalid_slot | 422 | 30분 경계가 아닌 시각(공유 RPC 경로) |
| log.category_archived | 422 | 보관된 카테고리로 신규 기록 시도(공유 RPC 경로) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |
| common.not_found | 404 | 소유 자원 아님(RLS 0행) |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [03_worklog.md](./03_worklog.md) | 동일한 upsert_work_log 저장 경로·슬롯 항목 모델을 공유하고(F-LOG-08·19) 건너뜀의 해제·재기록만 그쪽이 담당한다(F-LOG-11) |
| [09_settings.md](./09_settings.md) | 알림센터·설정에는 빠른 기록 전용 스누즈·주기 설정이 없다 — F-QUICK은 사용자가 직접 여는 수동 입력일 뿐이다 |
| [06_board_tasks.md](./06_board_tasks.md) | 빠른 기록은 새 태스크 연결 UI를 두지 않는다 — 태스크 연결·변경은 타임테이블에서만 한다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/05_quick_record.md](../03_requirements/05_quick_record.md)
- 화면 정본: [../07_screen/06_quick_record.md](../07_screen/06_quick_record.md)
- API 정본: [../06_api/04_worklog.md](../06_api/04_worklog.md)
