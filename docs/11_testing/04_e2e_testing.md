# 04. E2E 골든패스 시나리오

> **대상**: DayLog — 도메인을 횡단하는 골든패스 8종(E2E-01~08)과 화면별 E2E 앵커
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). E2E-02 3단계를 항목당 30분으로, E2E-04 5·6단계를 6축·가중 30 재정규화로 고쳤다(D-17)
> **원천**: [../03_requirements/14_acceptance_criteria.md](../03_requirements/14_acceptance_criteria.md)(AC-01~11 · E2E 최소 시나리오) · [../07_screen](../07_screen/README.md)(화면 22본) · [01_test_strategy.md](./01_test_strategy.md) · [02_backend_testing.md](./02_backend_testing.md)

도메인 상세 케이스(10~22)가 각 기능을 단위로 검증한다면, 이 문서는 **여러 도메인을 잇는 흐름이 끊기지 않는지**를 본다. 골든패스의 검증 가치는 개별 단계가 아니라 **단계 사이의 이음매**에 있다 — 발급된 계정으로 실제 로그인이 되는가, 기록이 태스크 상태를 바꾸는가, 바뀐 태스크가 효율에 반영되는가, 그 효율이 팀 화면과 같은 값인가. 각 단계마다 **DB 대조 지점**을 함께 적어 화면만 넘어가는 통과 판정을 막는다.

## 실행 방식

| 항목 | 내용 |
|------|------|
| 조작 | 실브라우저 조작(테스트 러너 미도입). 흐름은 1920×1080 기준 |
| 대조 | 각 단계의 DB 대조 지점을 [02_backend_testing.md](./02_backend_testing.md)의 DATA-* 앵커로 확인한다 |
| 계정 | [01_test_strategy.md](./01_test_strategy.md) §2-1 매트릭스(A1·A2·L1·M1·M1b·L2·M2·U0·N1·B0) |
| 순서 | E2E-01(계정 확보) → E2E-02(기록 루프) → E2E-03(보드) → E2E-04(효율) → E2E-05(팀) → E2E-06(AI) → E2E-07(메일) → E2E-08(격리·형상). **데이터 정리는 항상 마지막**이며 그 자체가 E2E-08의 검증 대상이다 |
| 환경 | 로컬 개발 서버 + 배포 환경 각각. 배포 전용 항목은 [08](./08_production_deployment_checklist.md) |

---

## E2E-01 계정 확보 → 초기 확인 → 첫 기록 (AC-01)

**판정 대상**: 신규 사용자가 **지원 없이** 첫 기록에 도달하는가. 원 기준이 재려는 것은 가입 경로의 존재가 아니라 온보딩 마찰의 부재다.

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | A1이 ADMIN-USERS에서 이메일·이름·팀·역할을 입력해 발급 | **auth.users 1 · profiles 1 · team_members 1 · notification_settings 1 · mail_settings 1**(원자 시드) [DATA-ONB-01] | [10](./10_tc_auth_onboarding.md) TC-AUTH-06-N1 · TC-ONB-03-N1 |
| 2 | 발급된 계정(N1)으로 로그인 시도 | **실패** — 비밀번호가 설정되지 않았다 | TC-AUTH-07-S1 |
| 3 | 초대 메일 링크로 /invite 진입 후 비밀번호 설정 | 세션 수립 · onboarded_at NULL이라 /onboarding으로 | TC-AUTH-07-N1 |
| 4 | /onboarding에서 시간대·근무시간 확인 | 표시명·팀·역할은 **표시만** 되고 입력란이 없다 · 카테고리 선택 단계가 없다 | TC-ONB-01-N1·X1·X2 |
| 5 | 열람 범위 고지 확인 없이 완료 시도 | **onb.disclosure_required(403)** · 두 시각 NULL 유지 | TC-ONB-04-E1 |
| 6 | 고지 확인 후 완료 | **onboarded_at · disclosure_ack_at 함께 기록** [DATA-ONB-02] | TC-ONB-04-N1·C1 |
| 7 | /dashboard 진입 후 첫 슬롯 기록 | **work_logs 1 · work_log_entries 1** [DATA-LOG-02] | [12](./12_tc_worklog.md) TC-LOG-02-N1 |
| 8 | 완료 후 7개 테이블 생성 행 확인 | auth.users · profiles · team_members · notification_settings · mail_settings · work_logs · work_log_entries | AC-01 검증 방법 |

**이음매 판정**: 2단계가 실패해야 발급과 수락이 분리돼 있다. 5단계가 통과되면 고지 게이트가 없는 것이다. 8단계에서 한 테이블이라도 비면 원자 시드가 깨진 것이다.

---

## E2E-02 30분 경계 → 저장·스누즈·건너뛰기 → 기록률 (AC-02 · AC-03)

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | 근무시간 중 30분 경계 도달 | 빠른 기록 오버레이 표시 | [13](./13_tc_quick_record.md) TC-QUICK-01-N1 |
| 2 | 탭을 비활성으로 두고 경계 2개 경과 후 복귀 | 즉시 오버레이 — 폴링 + 가시성 복귀 판정 | TC-QUICK-01-X1 |
| 3 | 한 슬롯에 항목 2개 저장 | work_logs 1 + work_log_entries 2 · **항목당 투입 분 30씩** · 슬롯 점유 분 30 · 밀도 2.0 [DATA-LOG-06] | TC-QUICK-02-N2 |
| 4 | 다음 슬롯에서 **스누즈** | **work_logs 행 수 불변 — 아무 행도 남지 않는다** | TC-QUICK-04-N2·X1 |
| 5 | 새로고침 후 그 슬롯 확인 | 다시 질의된다(비영속) | TC-QUICK-04-X1 |
| 6 | 그 슬롯을 **건너뛰기** | work_logs 1행 · **skipped = true · 항목 0행** | TC-QUICK-04-N3 |
| 7 | 같은 슬롯에 타임테이블과 빠른 기록으로 동시 저장 | **정확히 1행**(AC-03) [DATA-LOG-05] | TC-QUICK-02-C1 |
| 8 | 대시보드 기록률 확인 | 건너뜀이 **분모·분자 모두에서 빠진다** | TC-QUICK-05-C1 |

**이음매 판정**: 4단계에서 행이 남으면 스누즈가 영속하는 것이고 그러면 "나중에 하겠다"가 건너뜀과 같아져 분모 판정이 흐려진다. 8단계에서 분자에서만 빼면 건너뛸수록 기록률이 내려가 사용자가 허위 기록을 남기게 된다.

---

## E2E-03 태스크 할당 → 기록 연결 → 자동 착수 → 완료 (AC-05)

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | L1이 M1에게 팀 태스크 할당 | tasks 1행 · **created_by는 트리거가 auth.uid()로 강제** | [22](./22_tc_team.md) TC-TEAM-09-N1 |
| 2 | L1이 M2(T2 소속)를 담당자로 지정 시도 | **team.member_not_in_team(422)** | TC-TEAM-09-E1 |
| 3 | M1이 기록 항목에 그 태스크를 연결해 저장 | work_log_entries.task_id 설정 | [15](./15_tc_board_tasks.md) TC-BOARD-16-N1 |
| 4 | 태스크 상태 확인 | **BACKLOG → IN_PROGRESS 자동 전이**(auto_start_task) · sort_key = max + 1000 [DATA-BOARD-07] | TC-BOARD-17-T1 |
| 5 | 보드·대시보드 위젯 확인 | 태스크 캐시 교차 무효화로 즉시 반영 | TC-BOARD-17-C1 |
| 6 | 카드를 DONE으로 드래그 | **updated_at이 바뀐 행이 정확히 1행**(AC-05) · completed_at = now() [DATA-BOARD-02·03] | TC-BOARD-04-C1 · TC-BOARD-03-T1 |
| 7 | DONE 유지 상태에서 completed_at 직접 UPDATE 시도 | **OLD 값으로 덮어써진다** — 계획 이행률·납기 준수율 조작 차단 | TC-BOARD-03-S1 |
| 8 | 태스크 이력 확인 | CREATED · ASSIGNED · STATUS_CHANGED가 남고 **제목 변경은 남지 않는다** | TC-TASK-03-T1·X1 |
| 9 | M1이 그 태스크 삭제 | work_log_entries.task_id만 NULL · **항목·슬롯 보존** [DATA-TASK-02] | TC-BOARD-16-X1 |

**이음매 판정**: 4단계가 화면 로직이면 빠른 기록 경로에서 빠진다. 6단계의 갱신 행 수는 화면으로 구별되지 않는다. 7단계가 통과되면 점수를 만들어낼 수 있다.

---

## E2E-04 기록 → 분모 단일 정본 → 효율 → 등급 (AC-07)

**이 골든패스가 "조용히 틀린 값"을 가장 넓게 잡는다.**

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | 기준 픽스처 평일 1일의 분모 확인 | **16슬롯**(18 − 점심 2) [DATA-EFF-06] | [17](./17_tc_efficiency.md) TC-EFF-03-N1 |
| 2 | 그날의 daily_work_schedules를 09:20~18:20으로 설정 | **30분 격자 스냅**(09:00~18:30)이 적용된다 | TC-EFF-03-B2 |
| 3 | 휴가(반차)·공휴일·주말 일자의 분모 확인 | 반차는 반일만 · 공휴일·주말·종일 휴가는 0 | TC-EFF-03-X1~B1 |
| 4 | **같은 하루의 기록률을 여섯 소비처에서 조회해 대조** | 효율 · 대시보드 · 주간 히트맵 · 리마인더 판정 · 메일 리포트 · 빠른 기록 질의 대상이 **전부 같다** [DATA-EFF-07] | **TC-EFF-03-C1** |
| 5 | **6축 성분**을 손검산과 대조 | log · focus(**슬롯 균등 평균**) · plan · due · estimate(**투입 분 합** 기준) · **throughput**(기간 내 투입 한정 · 분모는 점유 분) [DATA-EFF-02 · DATA-EFF-11] | TC-EFF-01-N2~N6 · N9·N10 |
| 6 | 모집단 0인 기간 조회 | 태스크 계열 **네 성분 NULL** · **가중 30으로 재정규화** [DATA-EFF-03] | TC-EFF-01-X1 |
| 7 | 기록 슬롯 3개·4개 기간 각각 조회 | 3개는 **score·grade NULL** · 4개는 산출 [DATA-EFF-04] | TC-EFF-05-B1·B2 |
| 8 | 등급 경계값(85·70·55 정확값과 −0.1) 확인 | A·B·C·D 판정 [DATA-EFF-05] | TC-EFF-04-B1~B4 |
| 9 | 관리자가 등급 컷오프를 변경 후 재조회 | 같은 점수의 등급이 바뀐다(app_settings에서 읽는다) | TC-EFF-04-X2 |

**이음매 판정**: 4단계에서 하나라도 다르면 소비처가 분모를 재정의한 것이고, 그때 화면마다 다른 기록률이 나온다. 7단계에서 3슬롯이 점수를 내면 두세 슬롯짜리 표본으로 100점·0점이 나와 지표가 튄다.

---

## E2E-05 팀 열람 경계 → 감사 → 타임시트 → 계정 삭제 (AC-09)

**D-04의 강제 지점 5개와 RI 예외를 한 흐름으로 잇는다.**

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | L1이 M1의 **work_logs·work_log_entries 직접 select** | **0행** — 에러가 아니라 빈 결과(T-1·T-2) [DATA-TEAM-02] | [22](./22_tc_team.md) TC-TEAM-02-S1·S2 |
| 2 | A1이 임의 사용자에 대해 같은 조회 | **0행**(T-3·T-4) — 관리자 전사 권한도 미치지 않는다 | TC-TEAM-02-S3·S4 |
| 3 | 두 테이블의 **정책 표현식 검사** | 소유자 4개씩이고 **헬퍼 호출 0건**(G-2 ①) [DATA-TEAM-01] | TC-TEAM-02-S5 |
| 4 | L1이 팀 현황 표 조회 | team_overview 1회 · **반환 12컬럼에 텍스트 기록 없음**(G-2 ②) · 감사 **구성원 수 −1행** [DATA-TEAM-08] | TC-TEAM-04-N1·S1·C2 |
| 5 | L1이 팀원 상세 드릴다운 | member_summary 5키에 **memo 키 없음** · 감사 1행 | TC-TEAM-05-N1·S2·C1 |
| 6 | L1이 M1의 태스크 상세를 열어 투입 내역 확인 | **member_task_entries 6컬럼** — 본인 경로와 **memo 하나만 다름**(G-2 ⑤) · 감사 1행 | [15](./15_tc_board_tasks.md) TC-TASK-02-N4·S1·C1 |
| 7 | 같은 태스크에 **stats_task_minutes 호출** | **오호출** — 0이 아니라 **호출자 자신의 분**이 나온다. 육안으로 안 잡힌다 | TC-TASK-02-S2 |
| 8 | A1이 M1 대상 타임시트 확정 | timesheets 1행 · **data jsonb에 memo 키 없음**(G-2 ③) [DATA-TEAM-04] | TC-TEAM-17-N1·S1 |
| 9 | A1이 확정본의 data·period UPDATE 시도 | **team.timesheet_immutable(403)**(T-22) | TC-TEAM-17-E1 |
| 10 | 같은 대상·기간 재확정 | 기존 행 superseded_at 마킹 + 새 행 INSERT · 유효본 **항상 1건** | TC-TEAM-17-T1·C1 |
| 11 | **확정자 계정(A3)을 삭제** | **DELETE 성공 · timesheets 행 잔존 · created_by만 NULL** [DATA-TEAM-06 · DATA-DELETE-03] | TC-TEAM-17-X1 |
| 12 | 사용자가 created_by를 직접 NULL화·타인 uuid로 교체 시도 | **거부** — RI 컨텍스트만 예외다 | TC-TEAM-17-S4·S5 |
| 13 | M1이 설정에서 피열람 이력 조회 | 4~6단계의 열람이 보인다 · **이 호출은 감사 행을 남기지 않는다**(T-25) | [18](./18_tc_settings.md) TC-SET-11-N1·X1 |

**이음매 판정**: 11단계가 실패하면 가드에 pg_trigger_depth 예외가 빠진 것이다. **평소에는 계정을 지우지 않으므로 이 흐름이 없으면 운영에서야 드러난다.** 7단계는 이 문서군에서 유일하게 "빈 값이 아니라 남의 값"이 나오는 케이스다.

---

## E2E-06 AI 요약 생성 → 캐시 → 상한 (AC-06)

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | 기간 내 기록이 있는 상태에서 요약 생성 | ai_summaries 1행 + **ai_usage_logs 1행** [DATA-AI-01] | [16](./16_tc_ai_summary.md) TC-AI-01-N1 |
| 2 | 같은 기간 재조회 | **ai_usage_logs 행 수 불변**(AC-06) — 화면으로는 구별되지 않는다 | TC-AI-06-N1 |
| 3 | 저장본 없는 과거 기간으로 이동 | **ai.cache_miss(404)** · LLM 미호출 · 원장 불변 | TC-AI-01-X1 |
| 4 | 상한 1인 상태에서 동시 요청 2건 | **하나만 성공** · 하나는 ai.daily_limit_exceeded(429) [DATA-AI-02] | TC-AI-07-C1 |
| 5 | 버튼 비활성화를 우회해 API 직접 호출 | 429 — 판정은 서버다 | TC-AI-07-S1 |
| 6 | ai_usage_logs UPDATE·DELETE로 상한 리셋 시도 | 거부 — 정책 없음 | TC-AI-07-S2 |
| 7 | 메모에 시스템 지시를 심고 생성 | 지시가 실행되지 않고 근거 대조가 원문에 없는 산출을 폐기한다 | TC-AI-08-S1·S3 |
| 8 | 클라이언트 번들 검사 | **LLM 키 문자열 0건**(AC-10) | TC-AI-02-S1 |

---

## E2E-07 메일 리포트 발송 → 이력 → 리마인더 (AC-08)

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | 설정에서 "지금 보내기" | mail_logs 1행 · **recipient = 본인 이메일** · 실 수신 [DATA-MAIL-01] | [19](./19_tc_mail.md) TC-MAIL-05-N1 |
| 2 | 요청 스키마 확인 | **수신자 지정 파라미터가 존재하지 않는다**(AC-08) | TC-MAIL-01-S1 |
| 3 | 메일 기록률과 대시보드 기록률 대조 | 동일 — 분모 단일 정본 소비 | TC-MAIL-01-C1 |
| 4 | 상한 잔여 1건에서 동시 요청 2건 | 하나만 성공 · 하나는 429 [DATA-MAIL-03] | TC-MAIL-02-C1 |
| 5 | 정기·요청형·리마인더 각 1건 후 카운트 확인 | **3건으로 합산** — 경로별 분리 집계가 아니다 | TC-MAIL-02-C2 |
| 6 | 수신 꺼짐 + 하위 토글 켜짐 상태에서 세 경로 실행 | 셋 다 발송되지 않는다(상위 스위치 우선) | TC-MAIL-08-X1 |
| 7 | 잘못된 시크릿으로 크론 라우트 호출 | **cron.unauthorized(401)** | TC-MAIL-04-E1 |
| 8 | 리마인더 대상 판정 슬롯 집합과 기록률 분모 집합 대조 | **동일** — 크론이 로직을 자체 구현하므로 갈리기 가장 쉽다 [DATA-MAIL-04] | **TC-MAIL-07-C1** |
| 9 | 같은 날 크론 2회 실행 | 재발송 0건(멱등) [DATA-MAIL-05] | TC-MAIL-04-C1 |
| 10 | 사용자 세션으로 mail_logs INSERT·DELETE 시도 | 거부 — 정책 없음 | TC-MAIL-06-S1·S2 |

---

## E2E-08 격리 · 형상 · 데이터 정리 (AC-09 · AC-10 · AC-11)

**항상 마지막에 실행하며 정리 절차 자체가 검증 대상이다.**

| 단계 | 조작 | DB 대조 지점 | 상세 케이스 |
|:--:|------|-------------|-------------|
| 1 | 클린 DB에 마이그레이션 27개 순차 적용 | **무오류**(AC-11) [DATA-SCHEMA-04] | [21](./21_tc_global_nfr_tec.md) TC-TEC-01-N1 |
| 2 | 형상 확인 | 테이블 22 · enum 10 · 정책 62 · 트리거 12 · **definer 16** [DATA-SCHEMA-01~03 · DATA-FN-06] | TC-GLB-02-S1 · TC-GLB-19-S3 |
| 3 | 함수 시그니처·권한 확인 | **calc_efficiency 인자 2개** · **코어 execute 0** · anon 권한 0(G-1) [DATA-FN-02·03·05] | TC-GLB-19-S4·S5 |
| 4 | M2 세션으로 **교차 계정 10항** 전수 | 전부 차단(G-5) | TC-GLB-02-S2 |
| 5 | L1·L2·A1 세션으로 **교차 팀 T-1~T-33 · 파생 8항(T-5b·T-13b·T-19b·T-19c·T-20b·T-20c·T-20d·T-20e) 포함 41항** 전수 | 정의대로(G-6) — 2팀 4역할 + 팀 미소속 관리자가 요건 | TC-GLB-02-S3 |
| 6 | 일반 사용자의 is_admin 자기 승격 시도 | **거부**(T-14 · G-3) [DATA-AUTH-05] | [10](./10_tc_auth_onboarding.md) TC-AUTH-12-S2 |
| 7 | 관리자 2명 → 1명 순으로 강등 시도 | 2명일 때 성공 · 1명일 때 **team.last_admin_protected(409)**(T-15) [DATA-AUTH-06] | TC-AUTH-12-N2·E1 |
| 8 | 프로덕션 빌드 산출물 검사 | service role · LLM · SMTP 문자열 **0건**(AC-10 · G-10) | [21](./21_tc_global_nfr_tec.md) TC-TEC-05-S1 |
| 9 | README 절차로 클린 환경 구동 | 로그인 화면 도달(AC-11) | TC-TEC-06-N1 |
| 10 | 테스트 계정 삭제 | 소유 데이터 CASCADE 제거 · **teams·timesheets 잔존, 감사 컬럼만 NULL** [DATA-DELETE-01·02] | [22](./22_tc_team.md) TC-TEAM-01-X1 |
| 11 | 잔존 팀·타임시트를 관리자 경로로 정리 | 정리 완료 | — |

---

## 화면별 E2E 앵커

골든패스가 지나지 않는 화면 단위 흐름은 아래 앵커로 참조한다. 정의처는 각 도메인 파일이다.

| 앵커 | 흐름 | 상세 케이스 파일 |
|------|------|-----------------|
| E2E-AUTH-01~05 | 로그인·로그아웃 · 보호 라우트 차단 · 공개 경로 4개 · 재설정 · 초대 상태 관리 | [10](./10_tc_auth_onboarding.md) |
| E2E-DASH-01~03 | 기록률 · 카테고리 분포 · 미기록 칩 진입 · 근무시간 카드 | [11](./11_tc_dashboard.md) |
| E2E-LOG-01~06 | 그리드 렌더링 · 슬롯 작성·편집·삭제 · 범위 일괄 · 날짜 이동 · 휴가 등록 · 일별 근무시간 | [12](./12_tc_worklog.md) |
| E2E-QUICK-01~04 | 경계 감지 · 모달 · 누락 큐 · 제외 판정 | [13](./13_tc_quick_record.md) |
| E2E-WEEK-01~03 | 히트맵 렌더링 · 단일 조회 · 셀 이동 | [14](./14_tc_weekly.md) |
| E2E-BOARD-01~06 | 4탭 전환 · 칸반 드래그 · 할 일 · 간트 · WBS · 태스크 상세·이슈·승격 | [15](./15_tc_board_tasks.md) |
| E2E-AI-01~03 | 생성 · 기간 이동 · 편집·복사 | [16](./16_tc_ai_summary.md) |
| E2E-EFF-01~04 | 점수·성분 표시 · 추이 차트 · 기간 이동 · 팀원 조회 | [17](./17_tc_efficiency.md) |
| E2E-SET-01~05 | 프로필 · 아바타 · 알림 · 카테고리 · 회사 정책 · 피열람 이력 | [18](./18_tc_settings.md) |
| E2E-MAIL-01~03 | 요청형 발송 · 이력 조회 · 토글 | [19](./19_tc_mail.md) |
| E2E-CMN-01~04 | 네비 2depth · 페이지네이션 · 모달 단일 레이어 · 실행 취소 | [20](./20_tc_common.md) |
| E2E-TEAM-01~06 | 팀 관리 · 현황 표 · 드릴다운 · 할당·재지정 · 타임시트 · 팀 운영 | [22](./22_tc_team.md) |

---

## 관련 문서

- 검증 원칙·계정 매트릭스·뷰포트 → [01_test_strategy.md](./01_test_strategy.md)
- DB 대조 앵커(DATA-*) → [02_backend_testing.md](./02_backend_testing.md)
- UI 표시 품질 → [03_frontend_testing.md](./03_frontend_testing.md)
- 인수 기준 매핑 → [05_acceptance_criteria_map.md](./05_acceptance_criteria_map.md)
- 불변식(CT-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 배포 환경 전용 → [08_production_deployment_checklist.md](./08_production_deployment_checklist.md)
