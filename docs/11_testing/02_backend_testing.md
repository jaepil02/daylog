# 02. 데이터 · DB 무결성 검증

> **대상**: DayLog — 변이 후 실 DB 대조(스키마·제약·RLS·트리거·함수·권한)의 **공통 참조 정본**
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). DATA-LOG-06·TASK-01·EFF-01~03·TEAM-05·DASH-02를 두 시간 축 기준으로 고치고 **DATA-EFF-11(공수 소화율 분자·분모)을 신설**했다(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). DATA-BOARD-06의 가드 컬럼을 **4 → 6**(+ start_date · due_date)으로 넓히고 비가드 예시에서 기간을 뺐으며 **DATA-BOARD-08(타인 배정 시 팀 필수)을 신설**했다
> **원천**: [../05_database](../05_database/README.md)(스키마·제약·RLS·함수·마이그레이션) · [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)(교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항 포함 41항) · [../10_security/06_threat_model.md](../10_security/06_threat_model.md)(G-1~G-15) · [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) · [01_test_strategy.md](./01_test_strategy.md)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. DATA-LOG-07을 상한 미강제 확인 + 건너뜀 가드 확인으로 바꾼다

도메인 상세 케이스(10~22)의 "기대 DB / 검증" 열은 이 문서의 **DATA-\* 앵커**를 참조한다. 여기에는 케이스마다 반복될 검증 절차를 한 번만 정의하고, 각 TC는 앵커 번호로 인용한다. 시각은 timestamptz(UTC) 저장이고 표시·경계는 profiles.timezone 기준이다. **검증 SQL의 실행 주체는 대상 역할의 실세션**이다 — 서비스 롤·마이그레이션 세션으로 조회하면 RLS가 우회되어 격리 검증이 무의미해진다. 이 문서는 설계 정본이며 실행 가능한 SQL 본문은 구현 시 확정한다.

## 공통 규약

| 항목 | 내용 |
|------|------|
| 실행 주체 | 케이스가 지정한 역할의 **인증 세션**. 형상 검증(스키마·정책·권한 카탈로그)만 관리 세션으로 수행한다 |
| 대조 시점 | 변이 **전·후** 둘 다. 한쪽만 있으면 미검증이다 |
| 판정 단위 | 행 수 · 컬럼 값 · 제약 발화 · 반환 타입 · 권한 부여 상태 |
| 격리 판정 | **반환 행 수**로 한다. "거부됐다"와 "0행이다"를 구분해 적는다 — work_logs 팀 조회는 후자다 |
| 대상 치환 | 계정 매트릭스([01](./01_test_strategy.md) §2-1)의 M1·M2·L1·L2·A1·A2·M1b·U0·N1·B0으로 치환한다 |

---

## 형상 (DATA-SCHEMA-*)

상위 게이트 **G-1**(스키마 계약 실증)의 검증 절차다. 마이그레이션 적용 직후 1회, 이후 회귀마다 재실행한다.

- [ ] **DATA-SCHEMA-01** 테이블 전수 — **20개 + auth.users**. 목록: profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · task_issues · task_activities · ai_summaries · ai_usage_logs · mail_logs · holidays · leaves · teams · team_members · team_access_logs · timesheets · daily_work_schedules · app_settings. 컬럼 총수 **158**
- [ ] **DATA-SCHEMA-02** enum 전수 — **10종**(user_role · task_status · task_priority · issue_status · task_activity_kind · leave_type · mail_kind · holiday_source · access_scope · efficiency_grade). **user_role에 ADMIN 값이 없다**
- [ ] **DATA-SCHEMA-03** RLS 활성 — **22개 전량** rowsecurity = true · 테이블별 정책 ≥1 · **정책 총수 62**
- [ ] **DATA-SCHEMA-04** 마이그레이션 — 클린 DB에 **26개 순차 적용 무오류**(AC-11) · NNNN_{name}.sql 4자리 번호 · 결번 없음
- [ ] **DATA-SCHEMA-05** Storage — 버킷 **avatars · task-files 2종** · 경로 규약 {user_id}/{filename} · {task_id}/{uuid}_{file_name} · **task-files는 비공개**(public = false) · 정책 없는 공개 버킷 0건
- [ ] **DATA-SCHEMA-06** 초기 시드 — app_settings 1행(id = 1) · 전사 공용 카테고리 초기 세트 · **관리자 ≥ 1명**. 재실행 멱등

### 제약 전수 (DATA-CONSTRAINT-*)

- [ ] **DATA-CONSTRAINT-01** UNIQUE — work_logs (user_id, logged_at) · work_logs (user_id, id) · tasks (user_id, id) · leaves (user_id, leave_date) · ai_summaries (user_id, period_start, period_end) · teams.name · categories 활성 행 부분 UNIQUE(name) WHERE archived_at IS NULL · work_log_entries 부분 UNIQUE (work_log_id, task_id) WHERE task_id IS NOT NULL · timesheets 부분 UNIQUE (target_user_id, period_start, period_end) WHERE superseded_at IS NULL
- [ ] **DATA-CONSTRAINT-02** CHECK — logged_at 30분 격자(date_bin) · 표시명 1~30 · 메모 ≤500 · 제목 1~100 · 카테고리명 1~20 · 색상 #RRGGBB · 이슈 본문 1~1000 · difficulty 1~5 · estimated_minutes > 0 · snooze 1~30 · interval in (30, 60) · exclusions jsonb_typeof = 'array' · productivity_weight 0~1 · work_end > work_start · daily_work_schedules end_time > start_time · app_settings id = 1 · checkin_window_end > start
- [ ] **DATA-CONSTRAINT-03** 복합 FK — work_log_entries (user_id, work_log_id) → work_logs (user_id, id) ON DELETE CASCADE · work_log_entries (user_id, task_id) → tasks (user_id, id) ON DELETE SET NULL(task_id만) · task_issues (user_id, task_id) → tasks (user_id, id) ON DELETE CASCADE
- [ ] **DATA-CONSTRAINT-04** 감사 FK SET NULL **7종 전수** — tasks.created_by · categories.created_by · task_activities.actor_id · task_issues.resolved_by · task_issues.promoted_task_id · team_access_logs.team_id · **timesheets.created_by**가 ON DELETE SET NULL이고 전부 nullable이다. **timesheets.created_by만 컬럼 가드가 함께 잠근다**(DATA-TEAM-06 참조). 감사 축 밖의 SET NULL 3종(work_log_entries.task_id · tasks.team_id · tasks.parent_id)은 DATA-CONSTRAINT-05 소관이다
- [ ] **DATA-CONSTRAINT-05** CASCADE — profiles.id · work_logs.user_id · tasks.user_id · leaves.user_id 등 소유 축이 auth.users 삭제에 CASCADE된다
- [ ] **DATA-CONSTRAINT-06** NO ACTION — work_log_entries.category_id → categories.id. 참조 중 카테고리의 물리 삭제가 거부된다(settings.category_in_use 409)

### 함수·권한 전수 (DATA-FN-*)

- [ ] **DATA-FN-01** 집계 invoker **6종** — calc_efficiency · stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree. 전부 STABLE
- [ ] **DATA-FN-02** **public.calc_efficiency의 인자가 정확히 2개**(p_from, p_to)다 — 대상 지정 인자가 없어 3인자 호출이 스키마상 불가능하다(T-28 · G-1)
- [ ] **DATA-FN-03** 산출 코어 — **private.calc_efficiency_core(p_user_id, p_from, p_to)** 가 definer · STABLE · SET search_path = '' 이고 **authenticated execute 권한이 0**이다(T-29 · G-1). private 스키마는 authenticated에 usage만 준다
- [ ] **DATA-FN-04** 팀 집계 definer **4종** — team_overview · member_summary · **member_task_entries** · my_access_history. 앞 셋은 VOLATILE(감사 INSERT)이며 grant는 authenticated 전용
- [ ] **DATA-FN-05** private 헬퍼 **5종** — led_team_ids · my_team_ids · is_admin · is_my_member · shares_team. 전부 LANGUAGE sql · STABLE · SECURITY DEFINER · SET search_path = ''. **anon은 스키마 usage·함수 execute 어느 쪽도 받지 않는다**
- [ ] **DATA-FN-06** **security definer 전수 17종** — 헬퍼 5 · 코어 1 · **본인 조회 래퍼 1(calc_efficiency)** · 팀 집계 4 · 트리거 5(tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard · team_members_cleanup · task_activity_log) · 앱 RPC 1(reassign_task). **이 목록 밖의 definer 함수가 0건**이다(G-1)
- [ ] **DATA-FN-07** **calc_efficiency 실호출 성립** — authenticated 롤 세션에서 public.calc_efficiency(p_from, p_to)를 실제로 호출해 42501이 나지 않는다(ADR-30). 정적 권한 조회만으로는 이 결함이 잡히지 않으므로 **실행까지 확인한다**
- [ ] **DATA-FN-07** 트리거 함수 **12종** — set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · timesheets_supersede_guard · team_members_cleanup · task_activity_log
- [ ] **DATA-FN-08** 앱 RPC **14종** — complete_onboarding · upsert_work_log · copy_previous_slot · move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task · set_leave · delete_leave · set_daily_schedule · claim_ai_usage · claim_mail_send · create_timesheet. **reassign_task만 definer**
- [ ] **DATA-FN-09** set_updated_at 부착 대상 **12개** — profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · ai_summaries · leaves · teams · daily_work_schedules · app_settings. **배제 8개** — ai_usage_logs · mail_logs · task_activities · team_access_logs · holidays · team_members · task_issues · timesheets. 12 + 8 = 20으로 전 테이블이 남김없이 분류된다
- [ ] **DATA-FN-10** **calc_efficiency_bulk가 존재하지 않는다** — 팀 효율 다건 조회의 실체는 team_overview 1회 호출이다
- [ ] **DATA-FN-11** definer 함수 전수의 **SET search_path = ''** 선언과 객체 한정(public. · private. · auth.)

---

## 인증·온보딩 (DATA-AUTH-* · DATA-ONB-*)

- [ ] **DATA-AUTH-01** 로그인 실패 응답 3종(미등록 이메일 · 틀린 비밀번호 · 비활성 계정)이 **코드·HTTP 상태·문구까지 동일**하다 — auth.invalid_credentials(401). 하나라도 다르면 재직자 이메일을 열거할 수 있다(G-11)
- [ ] **DATA-AUTH-02** 재설정 요청 응답이 계정 존재 여부와 무관하게 동일하다(G-11)
- [ ] **DATA-AUTH-03** 비활성화 — Auth 차단 적용 후 **profiles · work_logs · work_log_entries · tasks 행 수 불변**. 재활성화 시 팀 배정이 그대로 되살아난다
- [ ] **DATA-AUTH-04** 인수인계 — tasks.user_id가 인수자로 변경되고 **work_logs · work_log_entries 행 수와 user_id는 원 소유자 그대로**다. 부분 실패 시 전량 롤백
- [ ] **DATA-AUTH-05** 자기 승격 차단 — 일반 사용자의 profiles.is_admin true UPDATE가 **profiles_admin_guard(definer)** 로 거부된다(team.not_admin 403 · T-14)
- [ ] **DATA-AUTH-06** 마지막 관리자 보호 — 관리자 2명일 때 강등 성공, 1명일 때 **profiles_last_admin_guard(definer)** 가 거부한다(team.last_admin_protected 409 · T-15). 두 가드는 이름 순으로 admin_guard → last_admin_guard 발화
- [ ] **DATA-ONB-01** 원자 시드 — 발급 1회로 **auth.users 1 · profiles 1 · team_members 1 · notification_settings 1 · mail_settings 1**. 부분 실패 시 다섯 자원과 auth.users가 **전부 0행**(onb.seed_failed 500)
- [ ] **DATA-ONB-02** 초기 확인 완료 — profiles.onboarded_at과 **disclosure_ack_at이 함께** 기록된다. 고지 미확인 상태의 완료 시도는 onb.disclosure_required(403)로 거부되고 두 시각이 NULL로 남는다
- [ ] **DATA-ONB-03** 발급 계정에 **개인 카테고리가 생성되지 않는다** — 카테고리는 전사 공용 단일 세트다

---

## 업무 기록 (DATA-LOG-*)

- [ ] **DATA-LOG-01** 일간 조회 — 해당 일자의 work_logs와 work_log_entries를 **단일 범위 쿼리 1회**로 로드한다. 슬롯별 반복 조회 0건
- [ ] **DATA-LOG-02** 슬롯 저장 — work_logs 1행(logged_at UTC 격자 · skipped false) + work_log_entries N행(category_id · memo · task_id · sort_order). 항목 수만큼 정확히 생성된다
- [ ] **DATA-LOG-03** 재저장(upsert) — 동일 슬롯 재저장 시 **work_logs 행 수 불변**이고 항목이 **전량 교체**된다(기존 DELETE 후 신규 INSERT)
- [ ] **DATA-LOG-04** 삭제 — work_logs 행 제거 시 복합 FK CASCADE로 work_log_entries가 동반 제거되어 **잔여 0행**
- [ ] **DATA-LOG-05** 동시 저장 — 같은 (user_id, logged_at)에 병렬 저장 후 **정확히 1행**(AC-03). 마지막 쓰기의 항목 집합만 남는다
- [ ] **DATA-LOG-06** 시간 축 — 항목 1·2·3·6개 슬롯에서 **항목당 투입 분이 전부 30**이고 슬롯 점유 분은 항상 **30**, 동시 진행 밀도는 1.0·2.0·3.0·6.0이다. 두 시간 축 모두 **integer**이며 **투입 분·점유 분·밀도 컬럼이 스키마에 없다**
- [ ] **DATA-LOG-07** 항목 가드 — 직접 INSERT로 정책값(max_entries_per_slot)을 넘겨도 **거부되지 않는다**(v5 상한 폐지). skipped 슬롯 항목은 **work_log_entries_limit_guard**가 log.entry_on_skipped_slot(409)으로 거부한다
- [ ] **DATA-LOG-08** 중복 태스크 — 같은 슬롯 같은 태스크 재연결이 부분 UNIQUE에 거부된다(log.duplicate_task_entry 409). task_id NULL 항목 다수는 허용된다
- [ ] **DATA-LOG-09** 휴가 전개 — set_leave가 기간을 일자별 leaves 행으로 전개하고 재실행 시 **행 수가 중복 증가하지 않는다**(ON CONFLICT). 366일 초과는 **전개 전에** 거부(log.leave_range_too_long 422)
- [ ] **DATA-LOG-10** 일별 근무시간 — set_daily_schedule이 (user_id, work_date) 멱등 upsert. **분 단위 값이 허용**되며 출근 창 밖 입력도 저장된다(소프트 제약)
- [ ] **DATA-LOG-11** 근무 window 폴백 — 미설정일에 **daily_work_schedules 행이 생기지 않는다**(읽기 시점 대체)
- [ ] **DATA-LOG-12** window 밖 기록 보존 — window 축소 후에도 기존 기록의 행 수가 불변이다
- [ ] **DATA-TZ-01** 시간대 불변 — timezone 변경 **전·후** 각각 work_logs.logged_at 집합의 체크섬을 산출해 **동일**함을 확인한다(AC-04). 기록별 시간대 컬럼이 스키마에 없다

---

## 보드·태스크 (DATA-BOARD-* · DATA-TASK-*)

- [ ] **DATA-BOARD-01** 생성 — status BACKLOG 기본 · sort_key numeric 부여 · completed_at NULL
- [ ] **DATA-BOARD-02** 이동 — move_task 전후 **updated_at이 바뀐 tasks 행이 정확히 1행**이다(AC-05). 경계값: 빈 컬럼 1000 · 앞 이웃만 +1000 · 뒤 이웃만 −1000 · 양쪽이면 평균
- [ ] **DATA-BOARD-03** 완료 동기화 — DONE 진입 시 completed_at = now() · DONE 이탈 시 NULL · **DONE 유지 상태의 completed_at 직접 UPDATE가 OLD 값으로 덮어써진다**(계획 이행률·납기 준수율 조작 차단)
- [ ] **DATA-BOARD-04** 계층 가드 — 자기참조·순환·3단계 초과가 **tasks_hierarchy_guard(definer)** 에 거부된다(board.invalid_hierarchy 422). **가시성 밖 태스크를 부모로 지정한 4단계 사슬과 보이지 않는 노드를 지나는 순환**도 탐지된다
- [ ] **DATA-BOARD-05** 계층 코드 미저장 — tasks에 계층 코드 컬럼이 없고 wbs_tree가 재귀 CTE로 계산한다. 트리 순서 변경 시 갱신 행 수가 이동 행 수를 넘지 않는다
- [ ] **DATA-BOARD-06** 컬럼 가드 — 팀 태스크의 **6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**) 변경이 **tasks_column_guard**에 걸린다(team.field_locked 403). 기간 두 컬럼을 잠그는 근거는 due_date가 **계획 이행률(가중 22)의 마감 도래 판정**과 **납기 준수율(가중 18)의 기준일**이라 담당자가 마감을 밀면 **가중 40/100이 자기 채점**되기 때문이다(D-18). start_date는 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다. **개인 태스크(team_id NULL)는 가드 미발화**이며 title · status · description · priority 등 비가드 컬럼은 정상 통과한다(과잉 차단 0건). 판정 기준은 **OLD.team_id**다. parent_id는 tasks_hierarchy_guard 소관이라 이 6컬럼에 들지 않는다
- [ ] **DATA-BOARD-07** 자동 착수 — 항목의 task_id 연결 시 BACKLOG·TODO 태스크만 IN_PROGRESS로 전이하고 sort_key = max + 1000을 받는다. DONE·IN_PROGRESS는 전이하지 않는다
- [ ] **DATA-BOARD-08** 타인 배정 시 팀 필수 — tasks_insert의 네 번째 조건(user_id = auth.uid() **또는** team_id IS NOT NULL)이 **타인을 담당자로 지정한 team_id NULL 태스크의 INSERT를 거부**한다(team.assignment_requires_team 422). 본인 담당 개인 태스크 INSERT는 통과한다. 결과로 **개인 태스크는 본인 담당인 것만 존재**하며 이것이 DATA-BOARD-06의 "개인 태스크는 가드 미발화" 전제를 참으로 만든다 — 소유자가 곧 생성자이기 때문이다(D-18). **정책 총수는 62 그대로**이고 조건 하나가 늘 뿐이다(DATA-SCHEMA-03)
- [ ] **DATA-TASK-01** 실투입 — 연결 항목의 **투입 분 합** = 그 태스크가 놓인 **슬롯 수 × 30**이다. 항목 수로 나누지 않으므로 병행 진행한 태스크도 순차 진행과 같은 실투입을 받는다
- [ ] **DATA-TASK-02** 태스크 삭제 — work_log_entries.task_id만 NULL이 되고 **항목·슬롯 행 수는 불변**이며 카테고리·메모가 유지된다
- [ ] **DATA-TASK-03** 이력 append-only — task_activities에 **사용자 세션 INSERT·UPDATE·DELETE 정책이 없다**(T-26). 행은 task_activity_log(definer) 트리거만 만들고 actor_id는 auth.uid()로 강제된다. **제목·설명·정렬 키 변경은 기록하지 않는다**
- [ ] **DATA-TASK-04** 이슈 가드 — content 변경이 거부되고(task.issue_content_immutable 403) resolved_by가 auth.uid()로 강제되며 **RESOLVED → OPEN 재오픈이 거부**된다. task_issues에 DELETE 정책이 없다
- [ ] **DATA-TASK-05** 승격 — promote_issue_to_task 1회로 tasks 1행 생성 + promoted_task_id 기록 + PROMOTED_FROM_ISSUE 이력이 **한 트랜잭션**에 반영된다. 재승격은 team.issue_already_promoted(409). 원 이슈는 OPEN 유지. 승격 태스크 삭제 시 promoted_task_id가 SET NULL로 비워진다

---

## 효율 (DATA-EFF-*)

- [ ] **DATA-EFF-01** 산출 대조 — calc_efficiency(p_from, p_to) 반환의 score · grade · log_rate · focus_rate · plan_rate · due_rate · estimate_rate · **throughput_rate** · logged_slots · **skipped_slots** · total_slots · **occupied_minutes** · **concurrency**가 화면 표시값과 일치한다. 코어 반환은 **14컬럼**이다
- [ ] **DATA-EFF-02** 손검산 — **6축** 각각을 픽스처 기준으로 손계산해 반환값과 대조한다. 기록 충실도 = logged_slots ÷ total_slots(건너뜀이 분자·분모 양쪽에서 빠진다) · 업무 집중 비중 = Σ_슬롯(그 슬롯 항목들의 productivity_weight 평균) ÷ logged_slots(**슬롯 균등 평균** — 시간 가중이 아니다) · 계획 이행률 = DONE ÷ (DONE + 마감 도래 미완료) · 납기 준수율 = due 보유 DONE 중 완료일 ≤ due 비율 · 공수 정확도 = min(1.0, Σ(task_score × difficulty) ÷ Σ(difficulty))이며 실투입은 **투입 분 합**(기간으로 자르지 않는다) · 공수 소화율 = min(1.0, Σ_task min(**기간 내** 투입 분, estimated_minutes) ÷ 점유 분)이며 점유 분 = logged_slots × 30
- [ ] **DATA-EFF-03** 재정규화 — 모집단 0인 성분이 NULL이고 **가중치 합에서도 빠진다**. 태스크 계열 **네 성분**(plan · due · estimate · throughput)이 전부 NULL이면 score = 100 × (15·log + 15·focus) ÷ **30**
- [ ] **DATA-EFF-04** 표본 게이트 — 기록 슬롯 4개는 통과하고 3개는 **score · grade가 NULL**이다. 판정이 화면이 아니라 함수 안에 있다
- [ ] **DATA-EFF-05** 등급 컷오프 — app_settings에서 읽는다. 컷오프 변경 후 같은 점수의 등급이 바뀐다(하드코딩이면 바뀌지 않는다). score NULL이면 grade도 NULL
- [ ] **DATA-EFF-06** 분모 window — 근무 window(daily_work_schedules 우선 · profiles 폴백) 30분 슬롯에서 exclusions · 주말 · 공휴일 · 휴가를 뺀 값이다. **break_minutes는 성분이 아니다**. 30분 격자 스냅(시작 내림 · 끝 올림)이 적용된다
- [ ] **DATA-EFF-07** **여섯 소비처 일치** — 같은 하루에 대해 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정의 분모가 **전부 같다**. 하나라도 다르면 실패다(CT-WIN-02)
- [ ] **DATA-EFF-08** 값 동일성 — 같은 사람·같은 기간의 점수가 **본인 화면(calc_efficiency) · 팀 목록(team_overview) · 팀원 상세(member_summary)** 에서 동일하다. 셋 다 코어 반환이다
- [ ] **DATA-EFF-09** 기간 합계 — day IS NULL인 합계 행 1행이 항상 붙고 score가 합산 성분으로 재계산되며 Σlogged < 4면 NULL이다
- [ ] **DATA-EFF-10** 일자 축 — generate_series로 만들며 상한이 **least(p_to, 사용자 시간대 오늘)** 이다. 기록 0인 날의 행이 사라지지 않는다
- [ ] **DATA-EFF-11** 공수 소화율 분자·분모 — 분자가 태스크마다 **min(기간 내 투입 분, estimated_minutes)** 에서 잘리고, 분모가 **전체 점유 분**(태스크 미연결 기록 포함)이다. 기간을 걸친 태스크의 기간 밖 투입이 분자에 들어가면 실패다 — 공수 정확도(전 기간 투입)와 정반대 규칙이라 두 성분을 같은 쿼리로 만들면 한쪽이 틀린다

---

## 팀·권한·타임시트 (DATA-TEAM-*)

상위 게이트 **G-2**(기록 비확장 강제 지점 5개)와 **G-6**(교차 팀 T-1~T-33 · 파생 8항 포함 41항)의 검증 절차다.

- [ ] **DATA-TEAM-01** **기록 비확장 ①** — work_logs · work_log_entries의 정책이 **각각 소유자 4개씩**이고 **정책 표현식에 헬퍼 호출이 하나도 없다**. 표현식 문자열 검사로 판정한다(G-2 ①)
- [ ] **DATA-TEAM-02** 팀장·관리자 세션의 두 테이블 직접 SELECT가 **0행**이다 — **에러가 아니라 빈 결과**다(T-1~T-4)
- [ ] **DATA-TEAM-03** **기록 비확장 ②** — team_overview 반환 12컬럼과 member_summary 반환 jsonb 5키(period · totals · by_day[] · by_category[] · by_task[] — totals·by_day[]에 skipped_slots 포함)와 my_access_history 반환 어디에도 **memo 컬럼·키가 없다**(G-2 ②). 원시 행 배열을 담는 키도 없다
- [ ] **DATA-TEAM-04** **기록 비확장 ③** — timesheets.data jsonb에 **memo 키가 없다**(G-2 ③). data는 카테고리별·태스크별 투입 시간 + **휴가·공휴일 일자**를 담는다
- [ ] **DATA-TEAM-05** **기록 비확장 ⑤** — **member_task_entries 반환이 6컬럼**(day · logged_at · category_id · category_name · color · **engaged_minutes** integer)이고 본인 경로(work_log_entries 직접 select)와 **memo 하나만 다르다**(G-2 ⑤). 값이 NULL인 것이 아니라 컬럼 자체가 없다
- [ ] **DATA-TEAM-06** **RI 예외** — 확정 타임시트를 만든 관리자 계정을 **DELETE하면 성공**하고 timesheets 행이 **남으며 created_by만 NULL**이 된다. 실패하면 timesheets_supersede_guard에 **pg_trigger_depth() > 1 예외가 빠진 것**이다. 사용자의 직접 NULL화(depth = 1)와 NULL → 비NULL 전이, 타인 uuid 교체는 계속 거부된다
- [ ] **DATA-TEAM-07** 읽기 확장 4종 — 팀장이 관할 팀원의 tasks · leaves · notification_settings · daily_work_schedules를 읽고(T-7), 비소속 팀장은 0행(T-8), 같은 팀 팀원끼리는 0행(T-9), 관리자는 전역 허용(T-10)이다. **쓰기는 전부 거부**(T-11 · T-12 · T-13)
- [ ] **DATA-TEAM-08** 감사 기록 — team_overview는 **구성원 수만큼(열람자 제외)**, member_summary·member_task_entries는 **1행**(열람자 = 대상이면 0행), my_access_history는 **0행**을 team_access_logs에 남긴다. 실패한 호출은 기록하지 않는다
- [ ] **DATA-TEAM-09** 감사 위조 차단 — team_access_logs에 사용자 세션 INSERT·UPDATE·DELETE 정책이 없다(T-23). SELECT는 **열람 대상**에게만 열린다(T-24)
- [ ] **DATA-TEAM-10** 재지정 — reassign_task가 ① 연결 항목 task_id 해제 ② tasks.user_id 변경 순으로 실행하고 **work_log_entries.user_id는 원 기록자 그대로**다. RPC 미경유 직접 변경은 복합 FK가 차단한다(team.reassign_blocked 409)
- [ ] **DATA-TEAM-11** 제명 정리 — team_members DELETE 후 **team_members_cleanup(definer)** 가 그 사용자의 tasks.team_id를 NULL로 회수하고 **tasks 행 수는 불변**이다
- [ ] **DATA-TEAM-12** 타임시트 확정 — create_timesheet가 member_summary를 호출해 집계를 채우고 기존 현행본에 superseded_at 마킹 + 새 행 INSERT를 **한 트랜잭션**으로 수행한다. 유효 확정본이 항상 **정확히 1건**
- [ ] **DATA-TEAM-13** 스냅샷 불변 — superseded_at 외 전 컬럼의 UPDATE가 거부된다(team.timesheet_immutable 403 · T-22). DELETE 정책이 없다
- [ ] **DATA-TEAM-14** 타임시트 가시성 — timesheets_select는 **is_admin() OR target_user_id = uid**다. **팀장 확장이 없다**
- [ ] **DATA-TEAM-15** 담당자 팀 소속 — 두 팀을 리딩하는 팀장이 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 **tasks_column_guard**에 거부된다(team.not_member 403 · T-21) — 정책의 is_my_member만으로는 통과한다

---

## AI · 메일 (DATA-AI-* · DATA-MAIL-*)

- [ ] **DATA-AI-01** 캐시 — ai_summaries UNIQUE (user_id, period_start, period_end). 동일 기간 재조회 시 **ai_usage_logs 행 수 불변**(AC-06). 화면으로는 캐시 히트와 재호출이 구별되지 않는다
- [ ] **DATA-AI-02** 상한 원자 선점 — 잔여 1건 상태의 동시 요청 2건에서 **하나만 성공**하고 하나가 ai.daily_limit_exceeded(429)를 받는다. used_on은 **함수가 profiles.timezone으로 산출**한다
- [ ] **DATA-AI-03** 원장 불변 — ai_usage_logs의 UPDATE·DELETE 정책이 없다(교차 계정 7항). 생성 실패에도 선점 기록은 남는다
- [ ] **DATA-AI-04** 편집본 분리 — 재생성이 edited_content를 덮어쓰지 않는다
- [ ] **DATA-MAIL-01** 발송 이력 — mail_logs 1행(kind · recipient · success · error_message · sent_on). **recipient가 항상 본인 이메일**이며 요청 스키마에 수신자 지정 파라미터가 없다(AC-08)
- [ ] **DATA-MAIL-02** 원장 불변 — mail_logs에 사용자 세션 INSERT·UPDATE·DELETE 정책이 없고 SELECT만 본인 행이다(교차 계정 8항). 쓰기는 service role 전용
- [ ] **DATA-MAIL-03** 상한 합산 — 정기·요청형·리마인더가 **한 원장에서 합산 판정**된다. 잔여 1건의 동시 요청 2건에서 하나만 성공한다
- [ ] **DATA-MAIL-04** 리마인더 대상 — 판정 슬롯 집합이 **기록률 분모 집합과 동일**하다. **출근 여부가 판정에 쓰이지 않는다**. 크론은 함수를 호출하지 않고 로직을 자체 구현하므로 정의 변경 시 동반 갱신 대상이다
- [ ] **DATA-MAIL-05** 크론 멱등 — 같은 날 2회 실행에도 kind · user_id · 일자 중복 판정으로 재발송 0건이다. 기록 0건 대상은 행을 남기지 않고 **상한도 소모하지 않는다**

---

## 설정·카테고리 (DATA-SET-*)

- [ ] **DATA-SET-01** 카테고리 전사 공용 — categories에 **user_id 컬럼이 없다**. categories_select USING true · INSERT·UPDATE는 is_admin() · **DELETE 정책 없음**
- [ ] **DATA-SET-02** 비관리자 쓰기 차단 — 팀원·팀장 세션의 categories 직접 INSERT·UPDATE가 0행으로 거부된다(settings.admin_only 403 · T-17)
- [ ] **DATA-SET-03** 보관 — archived_at 설정 시 행이 남고 과거 기록의 참조가 유지된다. 활성 행 부분 UNIQUE(name)이 보관분에는 걸리지 않는다
- [ ] **DATA-SET-04** 정책 단일 행 — app_settings 행이 항상 1개이고 **INSERT·DELETE 정책이 없다**(T-18). UPDATE만 is_admin()
- [ ] **DATA-SET-05** 비소급 — 항목 상한을 낮춰도 기존 슬롯이 정리되지 않고, 등급 컷오프를 바꿔도 확정 타임시트 스냅샷이 재계산되지 않는다
- [ ] **DATA-SET-06** 아바타 정책 — 버킷 쓰기·삭제가 **경로 첫 세그먼트 = auth.uid()** 또는 관리자로 한정된다. 타인 경로 직접 업로드와 앱 우회 용량·MIME 초과 업로드가 정책 레벨에서 거부된다
- [ ] **DATA-SET-07** 피열람 이력 — my_access_history()가 **인자 없이** target_user_id = auth.uid() 고정 조회한다(T-25). 호출이 감사 행을 남기지 않는다

---

## 대시보드·주간 (DATA-DASH-*)

- [ ] **DATA-DASH-01** 대시보드 집계 — dashboard_today() 반환(logged_slots · total_slots · log_rate · entry_count · top_category_id · open_task_count · overdue_task_count · next_due_date)이 화면 값과 일치한다. **인자가 없어 대상 지정 수단이 시그니처에 없다**
- [ ] **DATA-DASH-02** 카테고리 분포 — stats_category_minutes 반환의 total_minutes가 **투입 분 합**(그 카테고리가 놓인 슬롯 수 × 30)이고 **occupied_minutes**(전 카테고리 공통 단일값)가 함께 온다. 병행한 날에는 Σtotal_minutes가 occupied_minutes를 넘으며 그것이 정상이다. 보관 카테고리의 이름·색 조인이 유지된다
- [ ] **DATA-DASH-03** 주간 단일 조회 — week_grid(p_from, p_to) **1회 호출**로 7일치를 로드한다. entries jsonb에 **memo 키가 없다**
- [ ] **DATA-DASH-04** 미도래 제외 — 기록률 분모 상한이 근무 종료 시각과 현재 시각 중 이른 값이다. 미기록 칩도 같은 상한을 쓴다

---

## 계정 삭제 회귀 (DATA-DELETE-*)

**평소에는 계정을 지우지 않으므로 이 절을 테스트로 잡지 않으면 운영에서야 드러난다.** 데이터 정리 절차 자체가 검증 대상이다.

- [ ] **DATA-DELETE-01** 소유 데이터 CASCADE — 계정 삭제 시 profiles · work_logs · work_log_entries · tasks · leaves · notification_settings · mail_settings · daily_work_schedules · ai_summaries · ai_usage_logs · mail_logs가 전량 제거된다(지연 장치 불요)
- [ ] **DATA-DELETE-02** **자원 생존 · 귀속만 NULL** — teams · timesheets · categories · task_activities 행 수가 보존되고 created_by · actor_id만 NULL이 된다
- [ ] **DATA-DELETE-03** **확정자 계정 삭제** — timesheets.created_by를 보유한 관리자 계정의 DELETE가 성공한다. 실패하면 RI 예외 누락이다(DATA-TEAM-06)
- [ ] **DATA-DELETE-04** 가드 잠금 유지 — 사용자의 직접 UPDATE로 created_by를 NULL화하거나 타인 uuid로 바꾸는 시도는 여전히 거부된다. **RI 액션이 만든 NULL화만 통과한다**
- [ ] **DATA-DELETE-05** 마지막 관리자 — 마지막 관리자 계정의 삭제 경로에서 가드의 auth.uid() NULL 분기가 통과시켜 **복구 수단이 남는다**

---

## 관련 문서

- 검증 원칙·계정 매트릭스 → [01_test_strategy.md](./01_test_strategy.md)
- 불변식 체크리스트(CT-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 도메인 상세 케이스 → [10](./10_tc_auth_onboarding.md)~[22](./22_tc_team.md)
- 스키마·제약·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md)
- 검증 게이트 G-1~G-15 → [../10_security/06_threat_model.md](../10_security/06_threat_model.md)
- 교차 계정 10항 · 교차 팀 T-1~T-33 · 파생 8항 포함 41항 → [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)
