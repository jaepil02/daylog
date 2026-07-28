# 06. 불변식 · 에러 코드 · 설정값 전수

> **대상**: DayLog — 도메인을 횡단하는 정합·보안 불변식(CT-\*) · 에러 코드 72종 전수 · 설정값 의존 연쇄
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). CT-SLOT 절을 시간 축 불변식으로 재작성하고(CT-SLOT-03·04·05 개정 · **CT-SLOT-10 신설**) CT-SNAP-04를 스냅샷 네 항목으로 고쳤다(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). **CT-GUARD-01을 리더 전용 6컬럼으로 반전**(+ start_date · due_date)하고 비가드 예시에서 기간을 뺐으며 **CT-GUARD-13·14를 신설**했다. 에러 코드 71 → **72종**(team.assignment_requires_team 422 · team 11 → 12)
> **원천**: [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)(에러 코드 **정본**) · [../10_security/06_threat_model.md](../10_security/06_threat_model.md)(G-1~G-15 · 잔여 위험 R-1~R-17) · [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)(교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항 포함 41항) · [../05_database](../05_database/README.md) · [01_test_strategy.md](./01_test_strategy.md)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. CT-SLOT-06을 상한 미강제 + 건너뜀 가드 확인으로 바꾼다
> **개정일**: 2026-07-28 — 타임시트 CSV 내보내기 폐지(인쇄 단일 경로)에 따라 CT-SNAP-04의 "CSV 표기"를 "인쇄 표기"로 고친다

도메인 파일이 기능 단위로 검증한다면 이 문서는 **여러 도메인이 함께 지켜야 성립하는 불변식**을 모은다. 불변식이 깨지는 순간은 대개 한 도메인만 보면 정상이다 — 기록률 분모는 각 화면에서 그럴듯한 값을 내고, 컬럼 가드는 평소 조작에 걸리지 않으며, 팀 확장은 화면에 아무 변화도 만들지 않는다. 그래서 여기서는 **여러 지점을 대조하는 것 자체가 검증 절차**다.

---

## CT-WIN — 효율 분모 단일 정본

기록률 분모가 **모든 소비처에서 동일하게 계산되는 것**이 효율·리마인더·표시 전체의 정합 기준이다. 값이 갈리면 화면 강조·점수·발송 메일이 서로 다른 사실을 말하게 된다.

- [ ] **CT-WIN-01** 분모 정의 단일 — 분모는 그날의 근무 window(**daily_work_schedules 우선 · profiles.work_start~work_end 폴백**)에서 30분 슬롯을 만든 뒤 **notification_settings.exclusions · 주말(exclude_weekends) · 공휴일(holidays) · 휴가(leaves 종일 0 · 반차 반일)** 을 뺀 슬롯 집합이다. 정의의 유일 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다
- [ ] **CT-WIN-02** **여섯 소비처 일치** — 같은 하루에 대해 ① 효율 ② 대시보드 기록률 ③ 주간 히트맵 ④ 미기록 리마인더 대상 판정 ⑤ 메일 리포트 기록률 ⑥ 빠른 기록 질의 대상 판정의 분모가 **전부 같다**. 하나라도 다르면 실패다 [DATA-EFF-07 · [17](./17_tc_efficiency.md) TC-EFF-03-C1]
- [ ] **CT-WIN-03** **휴게는 분모 성분이 아니다** — app_settings.break_minutes는 퇴근 시각 자동 계산 전용이다. exclusions와 겹쳐 빼면 두 번 차감되어 기록률이 부풀려진다
- [ ] **CT-WIN-04** 격자 스냅 — 근무 window 경계를 **30분 격자로 스냅**(시작 내림 · 끝 올림)한 뒤 전개한다. 원시 시각으로 슬롯을 만들면 09:20 출근이 09:20·09:50 슬롯을 만들어 :00·:30에만 있는 기록과 하나도 맞물리지 않는다. 격자 위 window에서는 내림·올림이 항등이라 무회귀다
- [ ] **CT-WIN-05** 반차 경계 — **스냅 전 원시 window의 중앙**을 쓴다. 스냅 후 값을 쓰면 경계가 30분 밀려 제외 범위가 어긋난다
- [ ] **CT-WIN-06** 휴가 분모·분자 동시 제외 — 휴가로 제외한 구간에 남아 있는 기록은 **분자에서도 뺀다**. 분모만 줄이면 기록률이 1을 초과하는 모순이 생긴다
- [ ] **CT-WIN-07** 건너뜀 셋째 상태 — skipped 슬롯이 **분모·분자 모두에서** 빠진다. 분자에서만 빼면 건너뛸수록 기록률이 내려가 사용자가 건너뛰기를 피하고 허위 기록을 남긴다
- [ ] **CT-WIN-08** 미도래 제외 — 당일 분모 상한이 **근무 종료 시각과 현재 시각 중 이른 값**이다. 미기록 칩도 같은 상한을 쓴다
- [ ] **CT-WIN-09** 폴백 규칙 단일 — daily_work_schedules 우선·profiles 폴백 규칙을 소비처가 재정의하지 않으며 **폴백은 행을 만들지 않는다**
- [ ] **CT-WIN-10** 크론 동반 갱신 — 미기록 리마인더 크론은 함수를 호출하지 않고 판정 로직을 **자체 구현**하므로, 분모 정의가 바뀌면 같은 변경 단위에서 크론도 갱신한다. 정의가 갈리기 가장 쉬운 지점이다

---

## CT-SLOT — 슬롯·항목·동시 진행 시간 축

- [ ] **CT-SLOT-01** 슬롯당 1행 — 동시 upsert에도 work_logs가 슬롯당 정확히 1행이다(UNIQUE (user_id, logged_at) + ON CONFLICT · AC-03)
- [ ] **CT-SLOT-02** 30분 격자 — logged_at이 UTC 30분 그리드(분 ∈ {0, 30} · 초 0)이며 date_bin CHECK가 최종 방어다. RPC의 log.invalid_slot(422)은 UX용 선검증이다
- [ ] **CT-SLOT-03** **항목당 투입 분 30 고정** — 항목 1·2·3·6개 어느 슬롯에서도 항목당 투입 분이 **전부 30**이고 슬롯 점유 분은 항상 30이며 동시 진행 밀도가 1.0·2.0·3.0·6.0이다. 30 ÷ 항목 수로 나누면 병행한 업무의 소요가 실제보다 짧게 잡힌다
- [ ] **CT-SLOT-04** 세 파생값 미저장 — work_log_entries·work_logs에 투입 분·점유 분·동시 진행 밀도 컬럼이 없다. 저장하면 항목 추가·삭제마다 형제 행을 전부 갱신해야 하고 갱신 누락이 곧 합계 오류가 된다
- [ ] **CT-SLOT-05** **투입 분 소비처 넷 동일 값** — 카테고리별 시간 · 태스크 실투입 시간 · 타임시트 스냅샷 · AI 요약 입력이 **같은 투입 분**(항목당 30)을 쓴다. 하나가 항목 수로 나누면 같은 태스크의 소요가 화면마다 달라진다. **업무 집중 비중은 이 넷에 들지 않는다** — 시간 가중이 아니라 슬롯 균등 평균이라 축이 다르다
- [ ] **CT-SLOT-06** 항목 가드 — 슬롯 항목 수에 상한이 없다(v5). 정책값을 넘겨도 저장되며, **BEFORE INSERT 트리거**가 막는 것은 건너뜀 슬롯 항목뿐이다(직접 INSERT도 거부된다)
- [ ] **CT-SLOT-07** 건너뜀 슬롯 항목 거부 — skipped = true인 슬롯에 항목이 붙으면 **분모 없는 투입 시간**이 생긴다
- [ ] **CT-SLOT-08** 원자 교체 — upsert_work_log가 슬롯 upsert + 항목 전량 교체를 한 트랜잭션으로 처리한다. **삭제를 먼저** 해 교체 도중의 일시적 초과에 가드가 걸리지 않게 한다
- [ ] **CT-SLOT-09** 상한 비소급 — 상한을 낮춰도 기존 슬롯을 소급 정리하지 않는다. 다만 그 슬롯을 편집하면 전량 교체라 새 상한이 적용된다
- [ ] **CT-SLOT-10** **투입 분을 근로 시간으로 읽지 않는다** — 정산 근거 · 총 기록 시간 · 기록률 · 공수 소화율 분모는 전부 **점유 분**을 쓴다. 동시 진행이면 Σ투입 분이 점유 분을 넘는 것이 정상이며, 두 값을 함께 보이는 화면은 무엇이 투입이고 무엇이 점유인지 라벨로 구분한다

---

## CT-TEAM — 팀 열람 경계 (D-04 · G-2)

소유자 격리 위에 팀 예외를 얹는 변경이라 **기존 격리가 조용히 약화되는 것**이 최대 위험이다. 팀 정책 추가 이후 매 회귀에서 전량 재실행한다.

- [ ] **CT-TEAM-01** **강제 지점 ①** — work_logs · work_log_entries의 정책이 각각 **소유자 4개씩**이고 **정책 표현식에 헬퍼 호출이 하나도 없다**. 표현식 문자열 검사로 판정한다 [DATA-TEAM-01]
- [ ] **CT-TEAM-02** 팀장·관리자 세션의 두 테이블 직접 SELECT가 **0행**이다 — **에러가 아니라 빈 결과**(T-1~T-4). 화면이 이 0행을 집계하면 팀원이 "기록을 안 한 사람"으로 표시된다
- [ ] **CT-TEAM-03** **강제 지점 ②** — 팀 집계 definer 4종(team_overview · member_summary · member_task_entries · my_access_history) 반환 어디에도 **memo 컬럼·키가 없다** [DATA-TEAM-03]
- [ ] **CT-TEAM-04** **강제 지점 ③** — timesheets.data jsonb에 **memo 키가 없다** [DATA-TEAM-04]
- [ ] **CT-TEAM-05** **강제 지점 ④** — private.calc_efficiency_core의 authenticated execute 권한이 **0**이고 public.calc_efficiency의 인자가 **2개**다 [DATA-FN-02·03]
- [ ] **CT-TEAM-06** **강제 지점 ⑤** — member_task_entries 반환이 **6컬럼**이고 본인 경로와 **memo 하나만 다르다**. 값이 NULL인 것이 아니라 컬럼 자체가 없다 [DATA-TEAM-05]
- [ ] **CT-TEAM-07** **오호출 검출** — 타인 태스크에 stats_task_minutes(invoker)를 호출하면 0행이 아니라 **호출자 자신이 그 태스크에 적은 분**이 나온다. 오류가 없어 화면이 정상값으로 그리므로 **DB 대조로만 검출된다** [[15](./15_tc_board_tasks.md) TC-TASK-02-S2]
- [ ] **CT-TEAM-08** 읽기 확장 범위 한정 — 확장은 **tasks · leaves · notification_settings · daily_work_schedules 4종뿐**이며 그 외 테이블에 팀 확장이 새어들지 않는다. **timesheets에는 팀장 확장이 없다**(관리자 또는 대상 본인)
- [ ] **CT-TEAM-09** 읽기 확장 ≠ 쓰기 확장 — 팀장이 팀원 notification_settings · daily_work_schedules · leaves를 쓰려 하면 거부된다(T-11 · T-12). 팀장이 팀원 근무시간·제외 시간대를 바꾸면 **효율 분모를 조작**할 수 있다
- [ ] **CT-TEAM-10** 태스크 삭제 이관(결정2 · 2026-07-26) — DELETE는 **관할 팀장·관리자 전용**이며 담당자 본인에게는 확장하지 않는다(board.delete_forbidden 403 · T-13). 담당자가 자기 담당 태스크를 직접 삭제하는 경로는 더 이상 없다 — 삭제도 생성과 **같은 축(is_my_member)** 으로 판정해 팀원은 생성도 삭제도 하지 못한다
- [ ] **CT-TEAM-11** 정책 재귀 회피 — 정책이 team_members를 직접 서브쿼리하지 않고 **private definer 헬퍼 5종**으로만 판정한다(무한 재귀·타임아웃 0건)
- [ ] **CT-TEAM-12** 관리자 계층 단일 지점 — is_my_member가 관리자에게 **전역 true**를 반환해 관리자 ⊃ 팀장 계층을 헬퍼 한 곳에서 구현한다. 정책마다 is_admin() 분기를 덧대면 네 정책 중 하나를 빠뜨리는 순간 열람 범위가 테이블별로 갈린다
- [ ] **CT-TEAM-13** **수용된 노출** — 읽기 확장 축이 **소유자**라 팀원의 개인 태스크(team_id NULL)도 팀장·관리자에게 보인다. 결함이 아니라 설계 판단이다(잔여 위험 R-13)
- [ ] **CT-TEAM-14** 값 동일성 — 같은 사람·같은 기간의 효율 점수가 **본인 화면 · 팀 목록 · 팀원 상세**에서 동일하다. 셋 다 코어 반환이다 [DATA-EFF-08]
- [ ] **CT-TEAM-15** 단일→팀 전환 회귀 — 팀 정책 추가 후 **교차 계정 10항과 소유자 격리 케이스를 전량 재실행**해 회귀 0을 확인한다

---

## CT-AUDIT — 열람 감사

- [ ] **CT-AUDIT-01** 기록 주체 — team_access_logs에 **사용자 세션 INSERT 정책이 없다**(T-23). definer 집계 함수만 쓰며 함수를 거치지 않은 열람은 기록될 수 없고 거친 열람은 반드시 기록된다
- [ ] **CT-AUDIT-02** 행 수 규약 — team_overview는 **구성원 수만큼(열람자 자신 제외)** · member_summary·member_task_entries는 **1행**(열람자 = 대상이면 0행) · my_access_history는 **0행**
- [ ] **CT-AUDIT-03** 실패 미기록 — 검증에 거부된 호출은 감사 행을 남기지 않는다
- [ ] **CT-AUDIT-04** 열람자 비가시 — SELECT는 **열람 대상**에게만 열린다(target_user_id = uid 또는 관리자 · T-24). 열람자가 자기 열람 이력을 볼 수 없다
- [ ] **CT-AUDIT-05** append-only — UPDATE·DELETE 정책이 없어 대상자도 지울 수 없다
- [ ] **CT-AUDIT-06** 트랜잭션 결합 — 열람과 기록이 같은 트랜잭션에 묶인다
- [ ] **CT-AUDIT-07** **구조적 한계 등재** — 읽기 확장 4종의 **원시 SELECT는 감사에 잡히지 않는다**. 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없다(잔여 위험 R-3). 그래서 팀원 데이터를 보는 화면은 definer 집계 함수를 경유하도록 설계하고 원시 SELECT는 목록·달력 렌더용으로만 쓴다

---

## CT-GUARD — 컬럼 가드 (G-7)

- [ ] **CT-GUARD-01** 리더 전용 **6컬럼** — 팀 태스크의 difficulty · estimated_minutes · user_id · team_id · **start_date · due_date** 변경이 그 팀 팀장·관리자로 제한된다(team.field_locked 403 · T-19). **개인 태스크는 가드 미발화**이고 title · status · description · priority 등 비가드 컬럼은 정상 통과한다(**과잉 차단 0건**)
- [ ] **CT-GUARD-02** 판정 기준 OLD — 변경 전 팀(OLD.team_id)으로 판정한다. NEW 기준이면 팀을 옮기며 권한을 만들어내는 우회가 생긴다
- [ ] **CT-GUARD-03** 담당자 팀 소속 — 두 팀을 리딩하는 팀장이 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 가드에 거부된다(team.not_member 403 · T-21). 정책의 is_my_member만으로는 통과한다
- [ ] **CT-GUARD-04** 이슈 본문 불변 — content 변경이 거부되고(task.issue_content_immutable 403) resolved_by가 auth.uid()로 강제되며 **RESOLVED → OPEN 재오픈이 거부**된다
- [ ] **CT-GUARD-05** 완료 시각 조작 차단 — **DONE 유지 상태의 completed_at 직접 UPDATE가 OLD 값으로 덮어써진다**. 이 분기가 없으면 완료 시각을 기간 안팎으로 옮겨 계획 이행률·납기 준수율을 만들어낼 수 있다
- [ ] **CT-GUARD-06** 자기 승격 차단 — profiles.is_admin 자기 변경이 **profiles_admin_guard(definer)** 에 거부된다(team.not_admin 403 · T-14). **최상위 방어**이며 이 하나가 뚫리면 나머지 전 통제가 무의미해진다
- [ ] **CT-GUARD-07** 마지막 관리자 보호 — 관리자 1명일 때 강등·비활성화가 **profiles_last_admin_guard(definer)** 에 거부된다(team.last_admin_protected 409 · T-15). 관리자 2명일 때는 통과해야 한다 — **양쪽 경계를 모두 확인**한다
- [ ] **CT-GUARD-08** 두 가드 분리 — 승격 차단과 강등 차단이 **한 함수로 묶여 있지 않다**. 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고 그때 남는 것은 전 사용자가 관리자가 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다. 발화 순서는 이름 순으로 admin_guard → last_admin_guard다
- [ ] **CT-GUARD-09** definer 이유 — 두 profiles 가드가 definer인 것은 마지막 관리자 판정이 **전역 카운트**이기 때문이다. invoker면 profiles select 범위에 가려 남은 관리자가 안 보여 마지막으로 오판한다
- [ ] **CT-GUARD-10** 신뢰 경로 — 세 가드(tasks_column_guard · profiles_admin_guard · profiles_last_admin_guard)가 **auth.uid() IS NULL 경로를 통과**시킨다. 마이그레이션·서비스 롤은 이미 RLS를 우회하는 신뢰 경로이자 **유일한 복구 수단**이며, 여기서 막으면 제명이 유발하는 team_id 회수와 마지막 관리자 계정 삭제가 불가능해진다
- [ ] **CT-GUARD-11** 계층 가드 definer — tasks_hierarchy_guard가 definer여야 **가시성 밖 태스크를 부모로 지정한 4단계 사슬**과 보이지 않는 노드를 지나는 순환이 탐지된다. parent_id는 단일 컬럼 FK라 FK 검사가 RLS를 우회한다
- [ ] **CT-GUARD-12** 슬롯 항목 가드 — work_log_entries_limit_guard가 상한 초과와 skipped 슬롯 항목을 거부한다. **invoker인 이유**는 읽는 것이 app_settings(전원 읽기)와 본인 소유 슬롯뿐이라 RLS에 가려질 행이 없기 때문이다
- [ ] **CT-GUARD-13** **기간이 잠금 대상인 이유** — due_date는 **계획 이행률(가중 22)의 마감 도래 판정**과 **납기 준수율(가중 18)의 기준일**이라 담당자가 마감을 미래로 밀면 그 태스크가 계획 이행률 분모에서 빠지고 납기 준수율이 항상 참이 되어 **가중 40/100이 자기 채점**된다. difficulty를 잠근 근거("난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡힌다")와 같은 논리이며, 잠그지 않을 이유가 없다(D-18). start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다. **판정처를 둘로 만들지 않는다** — 간트 기간 조정 RPC(set_task_dates)는 invoker라 UPDATE가 이 가드를 그대로 통과해야 하며 RPC에 별도 권한 분기를 두지 않는다
- [ ] **CT-GUARD-14** **개인 태스크 면제의 전제** — 가드 1항이 개인 태스크(team_id NULL)를 통과시키는 것이 안전한 이유는 **개인 태스크의 소유자가 곧 생성자**이기 때문이다. 이 전제는 팀원 생성이 막히면서(결정1) 한 번 깨졌고, tasks_insert의 네 번째 조건(타인 배정 시 team_id 필수 · team.assignment_requires_team 422)이 다시 참으로 만든다. **타인 배정 개인 태스크가 존재할 수 있으면** 그 담당자가 difficulty·estimated_minutes·기간을 전부 자유 편집해 가드 전체가 우회된다 — 조건과 면제는 **함께 검증해야 성립**한다(D-18)

---

## CT-SNAP — 타임시트 스냅샷

- [ ] **CT-SNAP-01** 스냅샷 불변 — 생성 후 원본(work_logs)이 바뀌어도 timesheets.data 값이 불변이다. export도 스냅샷 기준이며 조회 시점 재계산이 0건이다
- [ ] **CT-SNAP-02** 재확정 = 이력 보존 — 기존 행을 덮어쓰지 않고 **superseded_at 마킹 + 새 행 INSERT**다. 부분 UNIQUE로 유효 확정본이 **항상 정확히 1건**이며 DELETE 정책이 없다. UPDATE는 superseded_at만 허용된다
- [ ] **CT-SNAP-03** 트랜잭션 결합 — 마킹과 INSERT가 한 트랜잭션에 있어야 부분 UNIQUE가 순간적으로 두 현행본을 허용하는 창이 열리지 않는다
- [ ] **CT-SNAP-04** 스냅샷 내용 **넷** — 카테고리별·태스크별 **투입 분** 합계 · 일자별 **점유 분**과 기록/근무 슬롯 수 · **동시 진행 밀도** · **휴가·공휴일 일자**를 담고 **메모는 담지 않는다**. 두 시간 축을 함께 담는 이유는 점유 분이 정산 근거이고 투입 분이 업무별 진행 내역이라 서로를 대체하지 못해서다. 휴가·공휴일을 빼면 투입 0인 날이 미기록인지 정당한 휴무인지 구분되지 않아 인쇄 표기가 불가능해진다
- [ ] **CT-SNAP-05** 집계 위임 — create_timesheet가 member_summary를 호출해 집계를 얻는다. work_logs가 소유자 전용이라 invoker로는 관리자가 만든 스냅샷이 항상 빈 값이 된다 — 위임으로 ㉠ 집계가 채워지고 ㉡ memo가 없으며 ㉢ 감사 행이 함께 남는다
- [ ] **CT-SNAP-06** 비소급 — 등급 컷오프를 바꿔도 이미 저장된 스냅샷을 다시 계산하지 않는다

---

## CT-FK — 참조 무결성과 계정 삭제

**평소에는 계정을 지우지 않으므로 이 절을 테스트로 잡지 않으면 운영에서야 드러난다.**

- [ ] **CT-FK-01** 복합 FK — user_id는 자기 것이면서 work_log_id·task_id만 타인 자원을 가리키는 INSERT가 거부된다. **RLS만으로는 막히지 않는 유일 경로**다(교차 계정 4항)
- [ ] **CT-FK-02** 태스크 삭제 — work_log_entries.task_id만 SET NULL이 되고 **항목·슬롯은 남는다**. 함께 사라지면 그 시간이 근무 기록에서 통째로 빠져 기록률과 카테고리 분포가 소급 변경된다
- [ ] **CT-FK-03** 카테고리 물리 삭제 — 참조 중 카테고리의 삭제가 NO ACTION으로 거부된다(settings.category_in_use 409). **DELETE 정책 자체가 없어** 보관이 유일한 경로다
- [ ] **CT-FK-04** 계정 삭제 CASCADE — 소유 데이터(profiles · work_logs · work_log_entries · tasks · leaves · 설정 2종 · daily_work_schedules · ai 2종 · mail_logs)가 지연 장치 없이 전량 제거된다
- [ ] **CT-FK-05** **자원 생존 · 귀속만 NULL** — teams · timesheets · categories · task_activities 행 수가 보존되고 created_by · actor_id만 NULL이 된다
- [ ] **CT-FK-06** **확정자 계정 삭제** — timesheets.created_by를 보유한 관리자 계정의 DELETE가 **성공**한다. 실패하면 timesheets_supersede_guard에 **pg_trigger_depth() > 1 예외가 빠진 것**이다 — ON DELETE SET NULL은 RI 액션이 만드는 UPDATE이고 **RI 액션에도 사용자 트리거가 발화**하므로 예외가 없으면 문장 전체가 롤백돼 계정이 지워지지 않는다(잔여 위험 R-15)
- [ ] **CT-FK-07** 가드 잠금 유지 — 사용자의 직접 UPDATE(depth = 1)로 created_by를 NULL화하거나 타인 uuid로 바꾸는 시도는 여전히 거부된다. **비NULL → NULL 전이만** 통과하고 NULL → 비NULL(귀속 날조)은 depth와 무관하게 막는다
- [ ] **CT-FK-08** 유일 조합 — **SET NULL 대상이면서 동시에 BEFORE UPDATE 가드가 그 컬럼을 잠그는 조합은 스키마 전체에서 timesheets.created_by 하나뿐**이다. 감사 컬럼을 잠그는 가드를 새로 추가할 때는 반드시 이 상호작용을 검토한다
- [ ] **CT-FK-09** 제명 정리 — team_members DELETE 후 team_members_cleanup(definer)이 tasks.team_id를 NULL로 회수하고 **tasks 행 수는 불변**이다

---

## CT-ISO — 소유자 격리 (교차 계정 10항)

정본은 [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)이며 여기서는 실행 체크로 옮긴다.

- [ ] **CT-ISO-01** A 세션이 B의 work_logs SELECT → **0행**
- [ ] **CT-ISO-02** A 세션이 B의 work_log_entries SELECT → **0행**
- [ ] **CT-ISO-03** user_id를 B로 위조한 work_logs INSERT → 거부(WITH CHECK 불일치)
- [ ] **CT-ISO-04** user_id는 A이면서 work_log_id·task_id만 B 자원을 가리키는 INSERT → 거부(**복합 FK**)
- [ ] **CT-ISO-05** A가 B의 태스크 id로 UPDATE·DELETE → 0행 갱신 → **common.not_found(404)**
- [ ] **CT-ISO-06** A가 B의 ai_summaries·mail_logs SELECT → 0행
- [ ] **CT-ISO-07** A가 자기 ai_usage_logs를 UPDATE·DELETE(상한 리셋) → 거부(정책 없음)
- [ ] **CT-ISO-08** A가 mail_logs에 INSERT(상한 원장 부풀리기) → 거부(정책 없음)
- [ ] **CT-ISO-09** A가 holidays INSERT·UPDATE(전역 달력 오염) → 거부(정책 없음)
- [ ] **CT-ISO-10** 미인증 세션의 전 테이블 SELECT → **0행 fail-closed**

---

## CT-LIMIT — 상한 원자 선점 (G-9)

- [ ] **CT-LIMIT-01** AI 상한 — claim_ai_usage가 조회·판정·INSERT를 한 문장으로 처리한다. 잔여 1건의 동시 요청 2건에서 **하나만 성공**하고 하나가 429를 받는다. 나누면 둘이 같은 잔여를 읽고 둘 다 통과하는데 화면에서는 "두 번 다 성공"으로만 보인다
- [ ] **CT-LIMIT-02** used_on 산출 — **함수가 profiles.timezone으로 산출**하며 클라이언트가 보낸 날짜를 신뢰하지 않는다
- [ ] **CT-LIMIT-03** 캐시 히트 미소모 — AI 캐시 히트는 상한을 소모하지 않는다
- [ ] **CT-LIMIT-04** 메일 이원 상한 — 개인 상한과 전 사용자 합산 상한을 **한 원장에서 합산 판정**한다. 경로별 분리 집계는 합산 초과를 놓쳐 계정 잠김을 부른다
- [ ] **CT-LIMIT-05** 판정과 기록 분리 — claim_mail_send는 **판정만 하고** 실제 mail_logs INSERT는 service role Route Handler가 한다. 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다
- [ ] **CT-LIMIT-06** 빈 리포트 미소모 — 기록 0건으로 건너뛴 대상은 상한을 소모하지 않는다
- [ ] **CT-LIMIT-07** 클라이언트 비의존 — 버튼 비활성화를 우회한 API 직접 호출도 429를 받는다
- [ ] **CT-LIMIT-08** 중복 실행 차단 — 진행 표시 중 연타에도 요청이 1회만 나가 상한을 두 배로 소모하지 않는다

---

## CT-CRON — 정기 작업

- [ ] **CT-CRON-01** 분리 등록 — 크론 **3종**(공휴일 동기화 · 일일 리포트 · 미기록 리마인더)이 각각 등록되고 **각 항목이 자기 라우트만 호출**한다. 한 라우트가 다른 잡을 부수적으로 수행하는 분기가 0건이다
- [ ] **CT-CRON-02** 서버 시각 분기 금지 — 라우트가 **"지금 몇 시인가"로 대상 잡을 고르지 않는다**. UTC 실행이라 서버 시각 분기는 시간대 경계에서 어긋난다. 대상 판정은 항상 profiles.timezone 기준 일자와 발송 이력이다
- [ ] **CT-CRON-03** 인증 — 시크릿 불일치는 **cron.unauthorized(401)** 이고 인증된 일반 사용자 세션으로도 실행할 수 없다
- [ ] **CT-CRON-04** 멱등 — 같은 잡이 2회 실행돼도 kind · user_id · 일자 중복 판정으로 재발송 0건이다. 부분 실패 후 재개도 이미 성공한 대상에 재발송하지 않는다
- [ ] **CT-CRON-05** 작업 격리 — 한 작업의 실패가 다른 작업을 중단시키지 않는다(cron.job_failed 500은 멱등 재개 대상)
- [ ] **CT-CRON-06** 외부 소스 실패 — 공휴일 조회 실패가 **cron.upstream_failed(502)** 로 표면화된다. holidays가 비면 분모·휴가 표시가 흔들리므로 조용히 넘기지 않는다
- [ ] **CT-CRON-07** 시크릿 공유 — 시크릿 하나를 3개 엔드포인트가 공유한다(잔여 위험 R-8 · 한계 등재)

---

## CT-SECRET — 시크릿·금지 6항 (G-10)

- [ ] **CT-SECRET-01** 클라이언트 번들에 **service role 키 문자열 0건**
- [ ] **CT-SECRET-02** 클라이언트 번들에 **LLM 키 문자열 0건**
- [ ] **CT-SECRET-03** 클라이언트 번들에 **SMTP 자격 문자열 0건**
- [ ] **CT-SECRET-04** 클라이언트 참조 env가 **public 접두만**이다
- [ ] **CT-SECRET-05** **RLS 비활성 테이블 0건** · 정책 0개인 활성 테이블 0건
- [ ] **CT-SECRET-06** LLM 응답을 **JSON.parse로 파싱하는 경로 0건**
- [ ] **CT-SECRET-07** **모델명 하드코딩 0건**
- [ ] **CT-SECRET-08** **상한 없는 LLM 노출 0건**(CT-LIMIT-01)
- [ ] **CT-SECRET-09** 관리 경로에서 **admin 판정이 service role 클라이언트 생성보다 앞선다**(G-4)

---

## CT-ERR — 에러 코드 전수 (72종 · 13 네임스페이스)

정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다. 각 코드가 ≥1 TC로 매핑돼 있음을 확인한다.

| 네임스페이스 | 코드 수 | 대표 판정 케이스 |
|--------------|:--:|-----------------|
| common | 4 | validation_failed [12](./12_tc_worklog.md) TC-LOG-02-B2 · not_found [15](./15_tc_board_tasks.md) TC-TASK-01-S1 · invalid_pagination [20](./20_tc_common.md) TC-CMN-05-E1 · internal_error [20](./20_tc_common.md) TC-CMN-09-N1 |
| auth | 7 | [10](./10_tc_auth_onboarding.md) TC-AUTH-01-S1~S4 · TC-AUTH-03-E1 · TC-AUTH-06-E1·E3 · TC-AUTH-09-E1 · TC-AUTH-05-E1 · TC-ONB-02-E1 |
| onb | 3 | [10](./10_tc_auth_onboarding.md) TC-ONB-04-E1 · TC-ONB-02-E2 · TC-ONB-03-C1 |
| log | 8 | [12](./12_tc_worklog.md) TC-LOG-02-E1·E2 · TC-LOG-04-B2·E1·E2 · TC-LOG-14-E1·B2 · TC-LOG-16-E1 |
| quick | 2 | [13](./13_tc_quick_record.md) TC-QUICK-01-E1 · TC-QUICK-03-E1 |
| board | **6** | [15](./15_tc_board_tasks.md) TC-BOARD-04-E1 · TC-BOARD-14-E1~E3 · TC-BOARD-02-E1·E2 · **board.create_forbidden(TC-BOARD-02-S2·S3) · board.delete_forbidden(TC-BOARD-02-S1)**(결정1·결정2) |
| task | **8** | [15](./15_tc_board_tasks.md) TC-TASK-04-S1·S2 · TC-TASK-05-E1 · **task.issue_resolution_immutable(TC-TASK-07-E1·E2) · task.comment_forbidden(TC-TASK-08-S2) · task.attachment_forbidden(TC-TASK-09-S1·S3) · task.attachment_too_large(TC-TASK-09-E1) · task.attachment_type_not_allowed(TC-TASK-09-E2)**(결정3·결정4) |
| ai | 5 | [16](./16_tc_ai_summary.md) TC-AI-07-E1 · TC-AI-01-E3·X1 · TC-AI-03-E1 · TC-AI-05-E1 |
| efficiency | 2 | [17](./17_tc_efficiency.md) TC-EFF-10-E1·E3 |
| settings | 8 | [18](./18_tc_settings.md) TC-SET-06-S2·E1 · TC-SET-07-E2 · TC-SET-09-E1~E4 · TC-SET-02-E1·E2 · TC-SET-04-B2 |
| mail | 4 | [19](./19_tc_mail.md) TC-MAIL-08-E1 · TC-MAIL-02-E1 · TC-MAIL-03-E1 · TC-MAIL-09-E1 |
| cron | 3 | [19](./19_tc_mail.md) TC-MAIL-04-E1 · [21](./21_tc_global_nfr_tec.md) TC-TEC-04-E2·E3 |
| team | **12** | [22](./22_tc_team.md) TC-TEAM-01-E2 · TC-TEAM-03-S3 · TC-TEAM-13-S1 · TC-TEAM-14-E1 · TC-TEAM-10-E1 · TC-TEAM-11-S1 · TC-TEAM-09-E1 · TC-TEAM-17-E1·E2 · **team.assignment_requires_team(TC-TEAM-09-E3)**(D-18) · [10](./10_tc_auth_onboarding.md) TC-AUTH-10-E1 · [15](./15_tc_board_tasks.md) TC-TASK-06-E1 |
| **합계** | **72** | 전수 매핑 · 누락 0 — 신설 7종(board 2 · task 5)은 결정0726 · **team 1종(team.assignment_requires_team 422)은 D-18** |

- **401과 403의 구분** — 인증되지 않았으면 401, 인증됐으나 권한이 없으면 403
- **404와 403의 구분** — 소유·가시 대상이 아니어서 RLS가 0행을 반환하면 **404**다. 403을 주면 그 자원이 존재한다는 사실이 노출된다
- **422와 400의 구분** — 스키마 수준 형식 오류는 400, 형식은 맞으나 의미상 처리할 수 없으면 422
- **출근 창 밖 입력은 에러가 아니다** — 소프트 제약이라 저장이 성공하고 화면이 구분 표시만 한다. **대응 코드가 없는 것이 정상**이며 누락으로 보지 않는다

---

## CT-DEP — 설정값 의존 연쇄

한 설정을 바꿨을 때 함께 바뀌어야 하는 것들이다. 하나만 갱신되면 화면 간 값이 어긋난다.

- [ ] **CT-DEP-01** **제외 시간대 변경** → 빠른 기록 질의 대상 + 효율 분모 + 대시보드 기록률 + 주간 히트맵 + 리마인더 대상이 **함께** 바뀐다(이중 용도)
- [ ] **CT-DEP-02** **주말 제외 토글** → 주말의 분모가 0이 되거나 생긴다. 여섯 소비처 동일
- [ ] **CT-DEP-03** **개인 기본 근무시간 변경** → 폴백 window가 바뀌어 미설정일의 분모가 이동한다
- [ ] **CT-DEP-04** **일별 근무시간 저장** → 그날의 분모가 즉시 바뀌고 기록률·미기록 칩 캐시가 함께 무효화된다
- [ ] **CT-DEP-05** **휴가 등록·취소** → 효율·주간·대시보드 기록률 캐시가 **교차 무효화**된다
- [ ] **CT-DEP-06** **공휴일 동기화** → 그날의 분모가 0이 된다. holidays가 비어 있으면 분모 검증 자체가 성립하지 않는다
- [ ] **CT-DEP-07** **생산성 가중치 변경** → 업무 집중 비중이 바뀐다. 값이 그대로면 함수가 가중치를 읽지 않는 것이다
- [ ] **CT-DEP-08** **등급 컷오프 변경** → 같은 점수의 등급이 바뀐다. **확정 타임시트 스냅샷은 재계산되지 않는다**(비소급)
- [ ] **CT-DEP-09** **항목 상한 하향** → 기존 슬롯은 그대로 보이고(비소급) 그 슬롯을 편집하면 새 상한이 적용된다
- [ ] **CT-DEP-10** **시간대 변경** → 표시·일자 경계만 이동하고 **저장된 절대 시각은 불변**이며, 전 화면이 새 경계로 일관된다
- [ ] **CT-DEP-11** **메일 수신 토글 OFF** → 정기·리마인더·요청형이 **전부** 차단된다(하위 토글이 켜져 있어도)
- [ ] **CT-DEP-12** **카테고리 보관** → 선택 목록에서 사라지되 과거 기록의 이름·색은 유지되고 신규 기록은 거부된다
- [ ] **CT-DEP-13** **역할 변경** → 네비 노출과 데이터 접근 범위가 함께 바뀌고 캐시된 구 역할로 오노출이 남지 않는다
- [ ] **CT-DEP-14** **팀 제명** → tasks.team_id가 NULL로 회수되고 태스크는 개인 업무로 남는다

---

## 관련 문서

- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 검증 게이트 G-1~G-15 · 잔여 위험 R-1~R-17 → [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
- 교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항 포함 41항 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)
- DB 대조 앵커(DATA-*) → [02_backend_testing.md](./02_backend_testing.md)
- 도메인 상세 케이스 → [10](./10_tc_auth_onboarding.md)~[22](./22_tc_team.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
