# 04 요청·데이터 흐름 (Request & Data Flow)

> **대상**: 하이브리드 데이터 접근 — 조회(select) · 변이(브라우저 클라이언트 write + RPC 14종) · 캐시 무효화 · 팀 집계 열람 · 서버 전용 파이프라인(LLM·메일·크론·계정 관리)
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 태스크 생성·삭제의 권한 판정 서술 갱신 · 댓글·첨부 흐름 신설(ADR-27)
> **개정일**: 2026-07-26 — 통계·슬롯 기록 흐름의 배분 분을 투입 분·점유 분 2축으로 교체(ADR-28 · D-17)
> **원천**: .omc/handoffs/design_contract.md(10절 기술 스택 · 9절 함수·RPC) · .omc/handoffs/rbac_task_creation_change.md(6절 정책 확정안) · [09_decision_records.md](./09_decision_records.md)(ADR-02·04·11·14·15·27) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../../reference/docs/04_architecture/04_request_data_flow.md](../../reference/docs/04_architecture/04_request_data_flow.md)(형식 정본)

DayLog의 데이터 접근은 네 경로로 나뉜다(ADR-02) — **조회**는 TanStack Query + Supabase select, **단순 변이**는 브라우저 클라이언트 write, **원자·복합 연산**은 security invoker RPC 14종, **서버 시크릿·관리 행위**는 Route Handler다. **Server Actions는 채택하지 않는다.** 어느 경로를 타든 최종 격리는 RLS가 강제한다.

여기에 경로가 하나 더 있다 — **팀원 집계 열람**이다. 이것만 security definer 함수를 통하며, 열람과 감사 기록이 같은 트랜잭션에 묶인다.

---

## 조회 흐름 (TanStack Query + Supabase select)

```
화면 → useQuery(키) → Supabase 브라우저 클라이언트 select/rpc → RLS 판정 → 행 반환 → 캐시
```

| 표면 | 조회 수단 | 비고 |
|------|-----------|------|
| 대시보드 | dashboard_today() RPC 1회 | 기록률·근무시간·점유 분·동시 진행 밀도·태스크 카드를 **한 번에** 받는다. 카드별로 조회하면 3~4회 왕복이 생기고 카드끼리 다른 시점의 데이터를 보일 수 있다 |
| 일간 타임테이블 | work_logs + work_log_entries 범위 select | 슬롯 원장과 항목을 함께 읽고 memo를 표시한다 |
| 주간 타임테이블·히트맵 | week_grid(p_from, p_to) RPC 1회 | 슬롯 축과 항목 배열을 jsonb로 접어 반환해 **N+1을 구조적으로 막는다**(주 5일 × 16슬롯이면 개별 조회는 80회다). 주간은 메모를 표시하지 않으므로 **memo를 반환에 담지 않는다** |
| 보드 4탭 | tasks 범위 select · wbs_tree() | 칸반·할일·간트·WBS가 같은 정본을 본다(ADR-17) |
| 효율 | **calc_efficiency(p_from, p_to)** RPC | 본인 전용 — **대상 지정 인자가 없다**(ADR-11) |
| 통계 차트 | stats_category_minutes · stats_task_minutes | **투입 분** 합계를 반환하며 카테고리 이름·색까지 함께 준다. stats_category_minutes는 **점유 분(occupied_minutes)도 함께 반환**한다 — 동시 진행이면 투입 합계가 점유를 넘으므로 화면이 두 값을 라벨로 구분해야 하고, 점유를 따로 조회하게 두면 두 값이 다른 시점의 데이터가 된다 |
| AI 요약 | ai_summaries select(캐시 조회) | 캐시 미스만 생성 경로로 넘어간다 |
| 팀 화면 | **team_overview(p_team_id)** RPC | definer — 구성원별 집계 + 감사 행 |
| 팀원 상세 | **member_summary(p_user_id, p_from, p_to, p_scope)** RPC | definer — memo 없는 집계 jsonb + 감사 행 1행 |
| 태스크 투입 내역 | 본인 태스크는 **work_log_entries 직접 select**(memo 포함) · **타인 태스크는 member_task_entries(p_task_id, p_from, p_to) RPC** | 두 경로의 행 단위는 같고 **컬럼만 memo 하나가 다르다** — 타인 경로는 definer이며 감사 행 1행을 남긴다. 열람 갈래를 화면 조건문이 아니라 반환 타입으로 가르는 지점이다 |
| 열람 이력 | my_access_history() RPC | 본인이 열람당한 이력. 감사 행을 남기지 않는다 |
| 태스크 댓글 | task_comments 범위 select((task_id, created_at) 인덱스) | 시간순 평면 목록. **가시성 상속** — 정책의 EXISTS가 invoker라 tasks_select가 그대로 걸리고, 대상 태스크가 0행이면 댓글도 0행이다 |
| 태스크 첨부 목록 | task_attachments 범위 select | 파일명·크기·업로더·시각. 가시성 상속은 댓글과 같다. **실물은 담지 않는다** |
| 태스크 첨부 다운로드 | 목록의 storage_path로 **수명 60초 서명 URL 발급** | 비공개 버킷이라 공개 URL이 없다. 서명 URL을 캐시·저장하지 않고 매 다운로드마다 만든다 |

- **집계는 DB에서 한다.** 클라이언트가 슬롯을 받아 합산하는 경로를 두지 않는다 — 화면마다 다른 값이 나오는 원인이 된다.
- **기간 조회는 단일 범위 쿼리**다. 날짜 경계는 컬럼에 함수를 씌우지 않고 UTC 절대 시각으로 환산한 뒤 범위 술어로 비교한다.
- **대량 목록은 페이지네이션**한다(태스크 목록·이력·열람 이력).

---

## 변이 흐름 (브라우저 클라이언트 write + RPC)

| 대상 | 수단 | 비고 |
|------|------|------|
| 개인 설정 토글(알림·메일) | 클라이언트 write | RLS 소유자 UPDATE 통과 |
| 프로필 수정 | 클라이언트 write | is_admin 컬럼은 가드가 잠근다 |
| 휴가 단건·근무시간 | RPC(set_leave · delete_leave · set_daily_schedule) | 기간 전개·기본값 산출이 서버 판정이다 |
| 슬롯 기록 | **RPC upsert_work_log** | 슬롯 upsert + 항목 **전량 교체**를 한 트랜잭션에. 개별 INSERT·DELETE로 처리하면 중간 상태의 항목 집합이 조회돼 투입 분·동시 진행 밀도가 어긋나고 상한 가드가 교체 도중의 일시적 초과에 걸린다 |
| 직전 슬롯 복제 | RPC copy_previous_slot | 항목 구성만 복제하고 **memo는 복제하지 않는다** |
| 카드 이동 | RPC move_task | 이웃 sort_key 중간값을 서버가 산출해 1행만 갱신 |
| 간트 기간 조정 | RPC set_task_dates | start_date·due_date를 한 UPDATE로 함께 반영해 쌍 불변식을 유지 |
| WBS 하위 추가 | RPC add_subtask | 부모 팀·담당자 상속 + 깊이 사전 검증(최종 판정은 트리거) |
| 담당자 재지정 | **RPC reassign_task(definer)** | 항목 연결 해제 후 담당자 변경. **기록은 이관하지 않는다** |
| 이슈 승격 | RPC promote_issue_to_task | 태스크 생성 + promoted_task_id 기록 + 이력 행 |
| AI 상한 소모 | RPC claim_ai_usage | 조회·판정·INSERT를 한 문장에 묶어 경합 제거 |
| 메일 상한 판정 | RPC claim_mail_send | 판정만 하고 기록은 service role이 한다 |
| 타임시트 확정 | RPC create_timesheet | member_summary에 집계를 위임 |
| **태스크 생성** | 클라이언트 write | **팀장·관리자만 통과한다** — tasks_insert가 리더·admin 단일 분기이며 판정 축은 담당자에 대한 private.is_my_member다. 팀원은 led_team_ids()가 빈 집합이라 **자기 자신·개인 태스크(team_id NULL)에 대해서도 거짓**이라 정책 단계에서 거부된다(board.create_forbidden 403) |
| **태스크 삭제** | 클라이언트 write | 생성과 **같은 축(is_my_member)** 이다. 관할 팀장·관리자만 통과하며 담당자 본인이라는 이유로는 통과하지 않는다(board.delete_forbidden 403) |
| 태스크 상태 변경·이슈 보고 | 클라이언트 write | 정책 + 컬럼 가드 + 트리거가 판정. 팀원이 할당받은 태스크에 대해 수행하는 경로다 |
| 이슈 해결 처리·처리 내용 기록 | 클라이언트 write | task_issues_guard가 허용 컬럼(status · resolved_at · promoted_task_id · **resolution**)만 통과시킨다. resolution은 **NULL → 값 1회**만 허용이며 재기록·NULL화는 task.issue_resolution_immutable(403) |
| **태스크 댓글 작성** | 클라이언트 write | author_id = auth.uid() + 대상 태스크 가시성. **태스크가 보이는 사람은 댓글을 달 수 있다** — 담당자(팀원)·관할 팀장·관리자가 같은 스레드에서 논의한다. UPDATE·DELETE 경로를 두지 않는다 |
| **태스크 첨부 등록** | Storage 업로드 → task_attachments 클라이언트 write | **읽기와 쓰기의 축이 다르다** — 등록은 is_my_member(팀장·관리자)이고 열람은 가시성 상속이다. 순서는 **객체 업로드 → 메타 행 INSERT**이며 행 INSERT가 실패하면 올린 객체를 지운다 |
| **태스크 첨부 삭제** | Storage 삭제 → task_attachments 클라이언트 write | 업로더 본인 또는 관할 팀장·관리자. 순서는 **객체 삭제 → 행 삭제**다. 교체는 UPDATE가 아니라 삭제 후 재업로드다 |

- **RPC는 security invoker 고정이며 definer 예외는 reassign_task 하나**다 — work_log_entries가 본인만 쓰기 정책이라 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없기 때문이며, 권한 경계는 초입 검증(리더·같은 팀)이 세운다.
- **원자성이 필요한 것만 RPC로 올린다.** 단순 CRUD를 RPC로 감싸면 RLS가 이미 하는 판정을 함수가 다시 하게 되고 계층만 늘어난다. 댓글·첨부도 같은 이유로 RPC를 신설하지 않는다 — 판정이 정책 한 줄로 표현되고 원자로 묶을 다중 테이블 연산이 없다.
- **첨부는 버킷 객체와 메타 행을 함께 바꾸는 변이다.** 둘은 한 트랜잭션에 묶이지 않으므로 순서를 규약으로 고정한다 — **등록·삭제 모두 객체를 먼저** 처리한다. 기준은 "중간 실패로 남는 상태가 **화면에 드러나고 재시도로 해소되는가**"다. 등록에서 행 INSERT가 실패하면 고아 객체가 남으므로 그 자리에서 객체를 지워 되돌리고, 삭제에서 행 DELETE가 실패하면 **실물 없는 메타 행**이 목록에 남아 사용자가 삭제를 다시 시도할 수 있다. 반대 순서면 참조자가 사라진 객체만 남아 **발견할 수단이 없다**.
- **태스크 CASCADE로 행만 사라진 고아 객체는 남는다** — 태스크 삭제는 메타 행을 지우지만 버킷 객체에는 닿지 않는다. 정리 크론을 신설하지 않고 **한계로 등재**한다([../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)).

---

## 변이 후 갱신 — 낙관적 반영 + 재검증

```
사용자 조작 → 낙관적 캐시 갱신 → 변이 실행 → 성공: 관련 키 무효화·재조회 / 실패: 롤백 + 에러 코드 표시
```

| 변이 | 무효화 대상 |
|------|------------|
| 슬롯 기록·건너뜀 | 일간 슬롯 · 주간 그리드 · 대시보드 · 효율 · 태스크 투입 시간 |
| 태스크 생성·삭제 | 보드 4탭 전부 · 태스크 상세 · 담당자의 보드 · 효율(계획 이행률·납기 준수율) |
| 태스크 상태·이동 | 보드 4탭 전부 · 태스크 상세 · 이력 · 효율(계획 이행률·납기 준수율) |
| 댓글 작성 | 해당 태스크 상세의 댓글 목록 · 이슈 스레드(이슈 연결 댓글일 때). **보드 카드·효율은 무효화 대상이 아니다** |
| 첨부 등록·삭제 | 해당 태스크 상세의 첨부 목록만. 서명 URL은 캐시하지 않으므로 무효화 대상이 없다 |
| 이슈 해결·처리 내용 기록 | 태스크 상세 · 이슈 스레드 · 이력 |
| 태스크 기간·난이도·제한 시간 | 간트 · 상세 · 효율(공수 정확도) |
| 휴가·근무시간 | 대시보드 · 효율 분모 · 주간 그리드 · 달력 표시 |
| 담당자 재지정 | 양쪽 담당자의 보드 · 두 사람의 효율 |
| 카테고리·회사 정책(admin) | 전 사용자 표시 — 다음 조회에서 반영된다 |

- **교차 무효화 대상을 변이별로 명시한다.** 보드·타임테이블·효율이 같은 데이터를 다른 축으로 보므로, 한 곳만 갱신하면 화면 간 값이 갈린다.
- 실패는 에러 코드({domain}.{snake_case})로 구분해 표시한다. 조용히 성공시키지 않는다 — RLS가 걸러 0행이면 common.not_found(404)를 반환한다.

---

## 팀원 집계 열람 흐름 (definer 경로)

일반 조회와 성격이 다른 유일한 경로다.

```mermaid
sequenceDiagram
    participant L as 팀장·admin 화면
    participant F as team_overview / member_summary (definer)
    participant H as private 헬퍼
    participant C as private.calc_efficiency_core (definer)
    participant A as team_access_logs

    L->>F: rpc 호출
    F->>H: led_team_ids() / is_my_member() 초입 검증
    alt 검증 실패
        F-->>L: team.not_leader (403)
    else 검증 통과
        F->>C: 효율 성분 산출 위임
        C-->>F: score·grade·성분 (memo 없음)
        F->>A: 감사 행 INSERT (열람자 = 대상이면 생략)
        F-->>L: 집계 반환 (memo 키 없음)
    end
```

- **초입 검증이 유일한 접근 통제다** — definer라 RLS가 걸리지 않는다. team_overview는 p_team_id ∈ led_team_ids() 또는 is_admin(), member_summary는 본인 또는 is_my_member(p_user_id), **member_task_entries는 p_task_id로 대상 태스크를 조회해 그 담당자에 대해 같은 판정**을 확인한다.
- **효율 성분을 함수마다 다시 계산하지 않는다.** 두 함수 모두 private.calc_efficiency_core를 호출하므로 같은 사람의 점수가 팀 목록과 팀원 상세에서 갈리지 않는다(ADR-11).
- **감사 행을 만들 수 있는 경로가 이 셋뿐**이므로(team_overview · member_summary · member_task_entries) 함수를 거치지 않은 열람은 기록될 수 없고, 거친 열람은 반드시 기록된다(ADR-15).
- 반환에 **memo 키가 없다** — team_overview는 12컬럼 전부 표시명·경로·정수·비율이고, member_summary의 jsonb는 period · totals · by_day[] · by_category[] · by_task[] 5키이며, member_task_entries는 6컬럼으로 본인 경로와 **memo 하나만 다르다**.
- 감사 INSERT를 하므로 이 셋은 STABLE이 아니라 **VOLATILE**이며 플랜 캐시 최적화를 받지 않는다 — 감사를 함수 안에 둔 대가다.

---

## 서버 전용 파이프라인 (Route Handler · Node.js 런타임)

| 경로 | 인증 | 흐름 요약 |
|------|------|----------|
| POST /api/summary | 세션(본인) | 캐시 조회 → 미스면 claim_ai_usage로 **상한 원자 선점** → 프롬프트 구성(memo를 데이터 블록으로 격리) → 구조화 출력 생성 → ai_summaries upsert |
| POST /api/mail/send | 세션(본인) | mail_settings 확인 → claim_mail_send로 상한 판정 → 본문 구성 → **await 발송** → mail_logs 기록(service role) |
| GET /api/cron/sync-holidays | Bearer CRON_SECRET | 공공 특일 정보 조회 → holidays upsert(당해·익년) |
| GET /api/cron/daily-report | Bearer CRON_SECRET | 대상 조회(수신·정기 발송 모두 켬) → 멱등 확인 → 집계·본문 구성 → await 발송 → 기록 |
| GET /api/cron/log-reminder | Bearer CRON_SECRET | 근무 슬롯 미기록자 판정 → await 발송 → 기록 |
| POST /api/admin/* | 세션 + **admin 가드** | 세션 admin 판정 → 통과 후에만 service role 생성 → 대상 한정 작업 |

- **런타임은 셋 다 Node.js 고정**이다 — 메일이 쓰는 네트워크 계층을 Edge가 지원하지 않고, LLM·관리 경로도 같은 라인으로 맞춘다.
- **크론은 LLM을 호출하지 않는다.** 저장된 요약이 있으면 참조하고 없으면 결정론적 집계로 본문을 구성한다.
- **크론은 RPC를 호출하지 않고 판정을 자체 구현**하므로, 분모 정의가 바뀌면 같은 변경 단위에서 함께 갱신한다.

---

## 실시간 반영 흐름

```
팀장이 태스크 할당(write) → DB 변경 → Realtime publication → 구독 중인 팀원 세션 → RLS 통과분만 수신 → 캐시 갱신
```

- 구독 대상은 **tasks 하나**이며 용도는 팀 동기화뿐이다(ADR-18). **댓글·첨부는 구독 대상이 아니다** — task_comments·task_attachments를 publication에 올리지 않으며, 두 목록은 태스크 상세 진입·재조회로 갱신한다.
- 구독 시작 → SUBSCRIBED 확인 → 초기 select 순서를 지킨다 — 반대로 하면 그 사이의 변경을 놓친다.
- **편집 중인 폼은 이벤트로 덮지 않는다.** 배너로 변경 사실을 알리고 사용자가 반영을 선택한다.
- DELETE 이벤트에는 RLS가 적용되지 않으므로 **삭제 반영은 구독이 아니라** 수행 세션의 캐시 무효화·재조회로 처리한다.

---

## 관련 문서

- 전체 구조 → [01_system_architecture.md](./01_system_architecture.md)
- 접근 모델·정책 축 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- LLM·메일 파이프라인 상세 → [06_llm_pipeline.md](./06_llm_pipeline.md) · [07_mail_pipeline.md](./07_mail_pipeline.md)
- 시간·크론 → [05_time_and_scheduling.md](./05_time_and_scheduling.md)
- Realtime 구독 계약 → [10_realtime_storage.md](./10_realtime_storage.md)
- 함수·RPC 시그니처 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- API 청사진 → [../06_api/README.md](../06_api/README.md)
