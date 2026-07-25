# 확정 의사결정

> **대상**: 전원·평가자 — DayLog 설계에서 확정한 의사결정 기록
> **작성일**: 2026-07-25
> **원천**: 사용자 확정 의사결정 15건(2026-07-25) · [../../0724_meet.md](../../0724_meet.md)(미팅 요구 13항) · [../../feature-list.md](../../feature-list.md)

이 문서는 DayLog 설계 과정에서 확정된 **의사결정 15건(D-01~D-15)의 원문 보관소**다. 각 결정은 "무엇을 정했는가"와 **"왜 그 대안을 버렸는가"** 를 함께 적는다 — 이유가 남지 않으면 나중에 같은 논의를 반복하거나 결정을 조용히 뒤집게 된다. 설계 세부는 각 도메인 문서가, 채번은 각 정본 문서가 담당하며 이 문서는 결정의 근거를 보관한다.

## 확정 의사결정 15건

### 문서·구성

| # | 항목 | 결정 | 버린 대안과 이유 |
|---|------|------|-----------------|
| **D-01** | 문서 구성 | 11폴더(01_overview ~ 11_testing) + README.md + CLAUDE.md 체제로 간다. 실행 체크리스트 폴더는 이 문서군에 두지 않는다 | 실행 체크리스트는 구현 단계에서 별도로 관리한다. 착수 전 문서군에 실측 감사 파일을 두면 채울 실측이 없어 빈 껍데기가 되고, 그 빈 표가 "확인했다"는 인상을 준다 |
| **D-15** | 마이그레이션 | supabase/migrations/ 경로에 NNNN_{name}.sql 4자리 번호로 형상 관리한다 | 별도 경로를 쓰면 feature-list.md 공통요건의 형상 관리 표기와 어긋나고, 도구 기본 경로를 벗어나면 CLI·대시보드 어느 쪽에서도 순서를 자동 판정하지 못한다 |

### 계정·권한

| # | 항목 | 결정 | 버린 대안과 이유 |
|---|------|------|-----------------|
| **D-02** | RBAC 모델 | **하이브리드** — 관리자는 profiles.is_admin으로 전역 판정하고 팀장·팀원은 team_members.role로 팀별 부여한다. 계층은 관리자 ⊃ 팀장 ⊃ 팀원이며 관리자의 열람 범위는 전사다 | 역할 전체를 profiles로 옮기면 "A팀 팀장·B팀 팀원"이 표현되지 않는다. 반대로 관리자를 team_members에 남기면 전사 관리자를 특정 팀에 억지로 넣어야 한다. 계층 판정을 헬퍼 한 곳(is_my_member)에 모으면 정책 문안은 그대로 두고 판정 소스만 나눌 수 있다 |
| **D-03** | 계정 생성 | 관리자가 이메일·이름·팀·역할을 지정해 초대를 발급하고(inviteUserByEmail) 서버가 프로필·팀 배정을 원자 시드한다. 비밀번호는 수신자 본인이 설정한다. 공개 경로는 /login · /invite · /forgot-password · /reset-password 4개다 | 사내 도구에서 공개 가입 경로는 통제가 불가능하다. 관리자가 임시 비밀번호를 만들어 전달하면 평문 비밀번호가 메신저·메일에 남는다. 단 비밀번호 분실 복구는 초대 체계와 직교한 문제라 재설정 경로는 남긴다 |
| **D-04** | 팀장 열람 범위 | 팀원 work_logs의 **메모 원문은 유출하지 않는다.** 팀장·관리자는 security definer 집계 함수가 반환하는 집계(카테고리별 시간·기록률·효율·미완료 수)만 본다 | RLS로 행을 열면 메모 컬럼이 따라 열린다 — 정책 문안 한 줄만 어긋나도 원문이 샌다. 반환 타입에 메모를 넣지 않는 definer 함수만 노출하면 **타입·구조 수준에서 유출 경로가 사라져** 실수로도 새지 않는다 |
| **D-12** | 열람 감사 | team_access_logs를 둔다. 팀장·관리자가 팀원 집계를 열람하면 definer 함수가 감사 행을 기록하고, 팀원은 설정 화면에서 자기 피열람 이력을 조회한다 | 관리자가 전사 열람인 상황(D-02)에서 감사 로그가 유일한 사후 통제다. 열람 고지(온보딩·설정)를 문구로만 두면 실효가 없고, 실효를 만드는 것은 "누가 언제 봤는지 본인이 확인할 수 있다"는 기록이다 |

### 데이터 모델

| # | 항목 | 결정 | 버린 대안과 이유 |
|---|------|------|-----------------|
| **D-05** | 스키마 명명 | reference/db_migration의 명명을 승계한다(work_logs.logged_at · leaves · categories · calc_efficiency 등) | feature-list.md의 표기(time_logs · slot_start · vacations)를 쓰면 검증된 SQL 자산을 전부 개명해야 하고, 이후 reference 대조가 매번 이름 변환을 거친다. 개명으로 얻는 것은 표기 취향뿐이다 |
| **D-07** | 슬롯 다중 업무 | work_logs(슬롯당 1행·UNIQUE 유지) **1:N** work_log_entries **N:1** tasks 구조로 분해한다. 1:N 관계 2개를 쓰며 N:M 조인 테이블 의미론을 쓰지 않는다. 투입 시간은 슬롯 30분을 항목 수로 균등 분배한다(배분 분) | 슬롯당 N행을 허용하면 완료 기준 3번(동일 시점 중복 저장 방지)이 깨지고, 기록률·카테고리 분포·효율 분모가 전부 DISTINCT 기준으로 재작성된다. 배분 분을 쓰지 않고 항목마다 30분을 주면 합이 실근무를 넘어 "하루 12시간 근무"가 만들어진다 |
| **D-10** | 카테고리 | **전사 공용 단일 세트** — 소유자 컬럼을 두지 않고 인증 사용자 전원이 읽으며 관리자만 쓴다. productivity_weight(0~1)를 신설해 업무 집중 비중의 입력으로 쓴다 | 사용자별 카테고리를 두면 팀장 드릴다운과 팀 간 분포 비교가 무의미해진다 — 같은 이름의 카테고리가 사람마다 다른 것을 뜻한다. 전사 세트에 개인 추가를 병행하는 절충안도 전사 집계를 다시 퍼뜨려 목적을 잃는다 |
| **D-11** | 시간대 저장 | logged_at을 timestamptz(UTC 30분 그리드)로 **단일 저장**하고 표시·경계 판정만 profiles.timezone으로 변환한다 | 기록별 시간대(recorded_tz)를 함께 저장하면 같은 날의 슬롯이 서로 다른 시간대를 가져 정렬·집계 기준이 모호해진다. 절대 시각을 불변으로 두면 완료 기준 4번(시간대 변경 후 표시 시각 유지)을 저장 구조만으로 충족한다 |

### 근무·지표

| # | 항목 | 결정 | 버린 대안과 이유 |
|---|------|------|-----------------|
| **D-06** | 근무시간 모델 | 자율출근제 — daily_work_schedules(일별) 우선, profiles.work_start/work_end(개인 기본값) 폴백, app_settings(전사 정책)의 3층 구조로 근무 window를 정한다 | 출퇴근 실적을 기록하면 "실제로 출근했는가"가 효율 분모에 섞여 쉬는 날에도 분모가 생기고, 기록 도구가 감시 도구로 읽힌다. 반대로 고정 근무시간만 두면 자율출근제를 표현할 수 없고, 일별 입력을 필수로 만들면 안 적은 날이 결측이 된다 — 기본값 폴백이 두 문제를 동시에 푼다 |
| **D-08** | 효율 지표 | 성과 중심 5축(기록 충실도 15 · 업무 집중 비중 20 · 계획 이행률 25 · 납기 준수율 20 · 공수 정확도 20) + A/B/C/D 절대평가 등급 | 기록률에 30%를 주면 "기록 성실도 = 인사고과"가 되어 등급이 왜곡된다. 기록률은 신뢰의 전제이므로 배점을 낮추고 표본 부족 게이트로 쓴다. 상대평가는 1~2인 팀에서 무의미하고 타인의 데이터를 간접 노출한다 |

### 범위·화면

| # | 항목 | 결정 | 버린 대안과 이유 |
|---|------|------|-----------------|
| **D-09** | 추가 범위 | 미팅 요구 항목만 더한다 — 타임시트(달력 UI) · 이슈의 태스크 승격 · 프로필 사진 · 태스크 이력 | 그 밖의 확장 후보는 두 원천(feature-list.md · 0724_meet.md) 어디에도 요구가 없다. 넣으면 범위가 두 배가 되고, 늘어난 범위는 핵심 루프의 완성도를 먼저 갉아먹는다. 범위 밖 항목의 전수와 근거는 [02_goals_scope.md](./02_goals_scope.md) Out 범위 절에 둔다 |
| **D-13** | 정기 작업 | 크론 3종 — 공휴일 동기화(P1) · 일일 리포트 메일(P2) · 미기록 리마인더(P2) | 공휴일 동기화는 holidays를 채우는 유일 경로라 효율 분모·휴가 표시가 이것에 의존한다. 나머지 2종은 reference/daylog에 구현 자산이 있어 설계 비용이 작다. 세 작업을 한 라우트로 묶는 대안은 실패 지점을 한곳에 몰아 진단·재실행을 어렵게 한다 |
| **D-14** | 화면 재편 | /board를 4탭 허브(칸반·할 일·간트·WBS)로 두고 별도 태스크 생성 페이지를 폐지해 모달로 흡수한다. 온보딩에서 카테고리 선택 단계를 없애고, 대시보드는 근무시간 카드를 둔다 | 별도 생성 페이지는 미팅 요구 8번(팝업 중첩 금지·단일 레이어) 정책과 어긋나고 화면 점프를 만든다. 카테고리가 전사 공용이 되어(D-10) 온보딩에서 고를 것이 없어졌다 |

## 0724_meet.md 13항 반영 위치

미팅 요구 13항이 각각 어느 문서에서 1차로 반영되는지의 지도다. 요구가 어느 문서에도 걸리지 않는 상태를 만들지 않는다.

| # | 미팅 요구 | 1차 반영 문서 | 연계 |
|---|-----------|--------------|------|
| 1 | 한 타임에 태스크 2개 이상 | [../05_database/03_work_logs.md](../05_database/03_work_logs.md) | [../02_features/03_worklog.md](../02_features/03_worklog.md) · [../06_api/04_worklog.md](../06_api/04_worklog.md) · [../07_screen/05_worklog.md](../07_screen/05_worklog.md) |
| 2 | 프로필 사진 | [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) | [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md) · [../07_screen/11_settings.md](../07_screen/11_settings.md) |
| 3 | 카테고리 관리자 전용 | [../05_database/02_categories.md](../05_database/02_categories.md) | [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../02_features/09_settings.md](../02_features/09_settings.md) · [../07_screen/11_settings.md](../07_screen/11_settings.md) |
| 4 | 태스크 이력 | [../05_database/04_tasks.md](../05_database/04_tasks.md)(task_activities) | [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) · [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md) |
| 5 | 메뉴 2depth | [../07_screen/01_standards.md](../07_screen/01_standards.md) 네비게이션 절 | [../02_features/11_common.md](../02_features/11_common.md) |
| 6 | 대시보드 스크롤 제거 | [../07_screen/01_standards.md](../07_screen/01_standards.md) UI 품질 기준 절 | [../07_screen/04_dashboard.md](../07_screen/04_dashboard.md) |
| 7 | 타임테이블 시간 선택 UI 개선 | [../07_screen/05_worklog.md](../07_screen/05_worklog.md) | [../02_features/03_worklog.md](../02_features/03_worklog.md) |
| 8 | 팝업 스크롤 없음·중첩 금지 | [../07_screen/01_standards.md](../07_screen/01_standards.md) 공통 패턴 절 | 전 화면 문서 |
| 9 | 효율 A~D 등급 | [../02_features/08_efficiency.md](../02_features/08_efficiency.md) | [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../07_screen/10_efficiency.md](../07_screen/10_efficiency.md) |
| 10 | 페이지네이션 | [../07_screen/01_standards.md](../07_screen/01_standards.md) 공통 패턴 절 | [../06_api/01_conventions.md](../06_api/01_conventions.md) |
| 11 | 타임시트 달력 구현 | [../07_screen/12_team.md](../07_screen/12_team.md)(TEAM-TIMESHEET) | [../05_database/13_timesheets.md](../05_database/13_timesheets.md) · [../06_api/12_team.md](../06_api/12_team.md) |
| 12 | 이슈 등록 시 태스크 생성 | [../05_database/04_tasks.md](../05_database/04_tasks.md)(promote_issue_to_task) | [../02_features/14_team.md](../02_features/14_team.md) · [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md) |
| 13 | WBS 현업 수준 | [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) | [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md) · [../06_api/06_board_tasks.md](../06_api/06_board_tasks.md) |

## 무효화된 설계

reference/ 자산과 원천 문서에는 아래 설계가 남아 있으나 위 결정으로 **이 프로젝트에서는 무효**다. 신규 문서는 이를 현행 설계처럼 인용하지 않는다.

| 무효화 대상 | 무효화 근거 | 대체 |
|-------------|-------------|------|
| 자기 회원가입 경로 | D-03 | 관리자 초대 발급 → 초대 수락(비밀번호 본인 설정) |
| 근태(출퇴근 실적) 도메인과 그 테이블·상태 흐름 | D-06 | 자율출근제 — daily_work_schedules의 **근무 window 선언값**. 출근 여부는 어떤 판정에도 쓰지 않는다 |
| 사용자별 카테고리(소유자 컬럼을 둔 categories) | D-10 | 전사 공용 단일 세트 + productivity_weight |
| 기록별 시간대 이중 저장(recorded_tz) | D-11 | logged_at 단일 UTC 저장 + 표시 계층 변환 |
| 슬롯당 단일 기록(work_logs가 카테고리·메모·태스크를 직접 보유) | D-07 | work_logs(슬롯 원장) 1:N work_log_entries N:1 tasks + 배분 분 |

- **자율출근제는 근태의 부활이 아니다.** daily_work_schedules에는 상태 전이도 승인 절차도 없고 행의 존재 여부와 두 시각값뿐이다. 되살아난 것은 "그날의 근무 window를 사용자가 선언한다"는 축이지 출퇴근 실적이 아니다.
- 무효화된 설계에 대응하던 식별자는 이 프로젝트에서 **애초에 채번하지 않는다** — 결번이 아니라 미사용이다. 상세는 [../09_glossary/04_id_conventions.md](../09_glossary/04_id_conventions.md)를 따른다.

## 관련 문서

- [02_goals_scope.md](./02_goals_scope.md) — In/Out 범위·완료 기준 11항목
- [03_personas_roles.md](./03_personas_roles.md) — D-02·D-03·D-04·D-12의 역할·접근 모델 반영
- [04_domain_map.md](./04_domain_map.md) — 12 도메인 지도
- [05_priorities_roadmap.md](./05_priorities_roadmap.md) — 구현 순서 로드맵
- [../08_tech_stack/06_decisions_rationale.md](../08_tech_stack/06_decisions_rationale.md) — 기술 선정 사유
- [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md) — 기술결정 ADR
