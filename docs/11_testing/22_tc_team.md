# 22. 팀 · 권한 · 타임시트(TEAM) 상세 테스트 케이스

> **대상**: DayLog 팀 도메인 — 기능 18개(F-TEAM-01~18) · 요구사항 24개(REQ-TEAM-01~24)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). 타임시트 스냅샷을 **투입 분 + 일자별 점유 분·동시 진행 밀도** 네 항목으로, 달력 셀을 점유 분 기준으로 고쳤다(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단(D-18). 컬럼 가드 잠금을 **4 → 6컬럼**(+ start_date · due_date)으로 넓혀 **TC-TEAM-11-N2를 반전**(기간 편집을 정상 통과에서 거부로)하고 TC-TEAM-11-S4·S5·N4 · TC-TEAM-09-E3을 신설했다. 도메인 에러 코드 11 → **12종**
> **개정일**: 2026-07-26 — TC ID 채번 정정. 결정0726 웨이브가 남긴 **TC-TEAM-02-N1 중복**을 해소해 DELETE 허용 케이스를 **TC-TEAM-02-N4**로 분리하고, 규약 밖 채번 **TC-TEAM-02-S10b를 TC-TEAM-02-S13**으로 재채번했다. 도메인 TC 표기 161 → **167**(D-18 신설 4 + 채번 정정 2)이며 **행 수 = 유일 ID 수**가 됐다
> **개정일**: 2026-07-26 — TC-TEAM-05-N1 진입 경로를 /team?member={userId} 제자리 패널로 개정
> **개정일**: 2026-07-28 — 타임시트 내보내기를 인쇄 단일 경로로 축소한다(CSV 폐지). TC-TEAM-16-N3·TC-TEAM-17-X2의 CSV 서술을 인쇄로 고쳤다(TC 수 불변)
> **원천**: [../02_features/14_team.md](../02_features/14_team.md) · [../03_requirements/17_team.md](../03_requirements/17_team.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../05_database/12_teams.md](../05_database/12_teams.md) · [../05_database/13_timesheets.md](../05_database/13_timesheets.md) · [../06_api/12_team.md](../06_api/12_team.md) · [../07_screen/12_team.md](../07_screen/12_team.md) · [../10_security/02_rls_owner_isolation.md](../10_security/02_rls_owner_isolation.md)(T-1~T-33 · 파생 8항 포함 41항) · [../10_security/06_threat_model.md](../10_security/06_threat_model.md)(G-1~G-15) · [../../0724_meet.md](../../0724_meet.md) 요구 11 · [01_test_strategy.md](./01_test_strategy.md)

이 도메인이 **이 문서군에서 DB 대조가 가장 많이 필요한 곳**이다. 팀 기능의 실패는 화면에 나타나지 않는다 — 팀장이 팀원 기록을 조회했을 때 에러가 나면 즉시 알지만, 확장 정책이 없어 **0행**이 오면 화면은 그것을 "기록을 안 한 팀원"으로 그린다. 메모가 반환에 섞여도 화면은 평소처럼 렌더링된다. 확정자 계정 삭제가 롤백돼도 평소 조작에는 아무 이상이 없다. 그래서 전 케이스가 **정책 존재 여부·함수 반환 타입·감사 행 수·트리거 발화 조건**을 판정 기준으로 둔다.

**D-04의 강제 지점은 5개이며 이 파일이 전부 실증한다** — ① work_logs·work_log_entries에 확장 정책 부재 ② 팀 집계 반환 타입에 memo 부재 ③ timesheets.data 스냅샷에 memo 키 부재 ④ 코어 execute 권한 0 + 래퍼 인자 2개 ⑤ member_task_entries 반환 타입에 memo 컬럼 부재. 상위 게이트 G-2가 이 다섯을 묶는다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-1 계정 매트릭스와 §2-2 기준 픽스처를 전제로 아래를 추가한다. **계정 2개로는 이 도메인을 검증할 수 없다** — 2팀 4역할 + 팀 미소속 관리자가 요건이다(G-6).

| 픽스처 | 값 |
|--------|-----|
| 팀 T1 | L1(팀장) · M1(팀원) · M1b(팀원 2) · A1(관리자 — **팀 소속·미소속 두 상태를 모두 만든다**) |
| 팀 T2 | L2(팀장 — **교차 팀 격리 전용**) · M2(팀원) |
| 미배정 | U0(팀원 · 팀 미소속) · A2(관리자 2 — **마지막 관리자 보호 경계 전용**) |
| 멀티팀 | M1을 T2에도 MEMBER로 추가한 상태 1회(팀별 역할 분리 검증용) |
| 기록 | M1의 work_logs·work_log_entries(메모 포함) 다수 — 팀 열람 경계 대상 |
| 태스크 | T1 팀 태스크 3건(difficulty·estimated_minutes·**start_date·due_date** 보유) · **M1의 개인 태스크(team_id NULL) 1건 — 앱 경로로는 만들 수 없어 마이그레이션·서비스 롤로 시드한다**(팀원에게 생성 경로가 없고 리더도 타인 배정 개인 태스크를 만들 수 없다 · D-18) · M2 담당 태스크 1건 |
| 이슈 | M1 태스크에 OPEN 이슈 2건 · RESOLVED 1건 |
| 휴가·근무시간 | M1의 leaves 3일 · daily_work_schedules 2일 |
| 타임시트 | A1이 확정한 M1 대상 확정본 1건(현행) · 대체된 확정본 1건 · **확정자 계정 삭제 검증용 별도 관리자 A3**(확정 후 삭제할 계정) |
| 감사 | team_access_logs의 시작 행 수를 케이스마다 기록해 증분으로 판정한다 |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. 감사 케이스는 **호출 전·후 행 수 차이**로 판정하므로 시작값 기록이 선행 조건이다.

---

## F-TEAM-01 팀 · 멤버십 모델  P0

**근거 REQ**: REQ-TEAM-01(teams 이름 1~30자 UNIQUE · team_members (team_id, user_id) 복합 PK · role 팀별 부여 · 미소속 접근 team.not_member(403) · 제명 시 tasks.team_id NULL 정리 트리거)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-01-N1 | 정상 | P0 | A1 세션 | 팀 생성 후 구성원 배정 | 팀·구성원 목록 표시 | teams 1행 · team_members 행이 배정 수만큼 · PK (team_id, user_id) | F-TEAM-01·REQ-TEAM-01 |
| TC-TEAM-01-N2 | 정상 | P0 | M1이 T1 MEMBER · T2 MEMBER | M1 세션으로 소속 확인 | 두 팀 모두 소속 | 한 사용자가 **여러 팀에 서로 다른 역할**로 속할 수 있다 | REQ-TEAM-01 |
| TC-TEAM-01-B1 | 경계 | P1 | — | 팀 이름 1자·30자 생성 | 성공 | CHECK 1~30자 통과 | REQ-TEAM-01 |
| TC-TEAM-01-B2 | 경계 | P1 | — | 팀 이름 31자·0자 생성 시도 | 오류 통지 | common.validation_failed(400) | REQ-TEAM-01 |
| TC-TEAM-01-E1 | 오류 | P1 | 팀 이름 중복 | 같은 이름으로 생성 | 오류 통지 | teams.name UNIQUE 위반 | REQ-TEAM-01 |
| TC-TEAM-01-E2 | 오류 | P0 | U0(미소속) 세션 | /team 접근 | 403 화면 | team.not_member(403) — 화면 가드가 아니라 정책·함수 검증이 거부한다 | REQ-TEAM-01 |
| TC-TEAM-01-T1 | 상태전이 | P0 | M1이 T1 태스크 담당 | A1이 M1을 T1에서 제명 | 태스크가 개인 업무로 남는다 | **team_members_cleanup**(AFTER DELETE · definer)가 그 사용자의 tasks.team_id를 NULL로 회수한다. **태스크 행은 삭제되지 않는다** — 삭제하면 그 사람의 투입 시간과 효율 근거가 사라진다 | REQ-TEAM-01·REQ-TEAM-18 |
| TC-TEAM-01-S1 | 보안 | P0 | L2 세션 | T1의 team_members SELECT | 0행 | team_members_select는 team_id ∈ my_team_ids() OR is_admin() | REQ-TEAM-01 |
| TC-TEAM-01-X1 | 엣지 | P1 | 팀 생성자 계정 삭제 | 계정 삭제 후 팀 조회 | 팀이 남는다 | teams 행 보존 — 자원의 존폐는 소유권 FK가 정한다 | REQ-TEAM-01 |

---

## F-TEAM-02 하이브리드 RBAC · 읽기 확장  P0

**근거 REQ**: REQ-TEAM-02(**읽기 확장 4종** tasks · leaves · notification_settings · daily_work_schedules · 고지 없이 확장 배포 금지 · 쓰기는 확장하지 않음) · REQ-TEAM-03(**work_logs·work_log_entries 확장 정책 미생성** · private 헬퍼 5종으로만 판정 · is_my_member의 관리자 전역 true)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-02-N1 | 정상 | P0 | L1 세션 · M1은 관할 팀원 | M1의 tasks·leaves·notification_settings·daily_work_schedules SELECT | 팀 화면에 표시 | **4종 전부 허용**(T-7). 정책 USING이 user_id = uid OR is_my_member(...) 형태다 | F-TEAM-02·REQ-TEAM-02 |
| TC-TEAM-02-N2 | 정상 | P0 | A1 세션 | 임의 사용자의 위 4종 SELECT | 표시 | 허용 — is_my_member의 **전역 true**(T-10) | REQ-TEAM-03·REQ-GLB-08 |
| TC-TEAM-02-N3 | 정상 | P0 | M1의 **개인 태스크**(team_id NULL) 존재 | L1 세션으로 조회 | 보인다 | 읽기 확장 축이 **소유자**(is_my_member(tasks.user_id))라 team_id가 NULL인 개인 태스크도 열린다. **수용된 노출**(잔여 위험 R-13)이며 결함이 아니다 | REQ-TEAM-02 |
| TC-TEAM-02-S1 | 보안 | P0 | **L1 세션** | M1의 **work_logs 직접 SELECT** | 팀 화면에 원시 슬롯이 없다 | **0행** — 확장 정책이 아예 없다. **에러가 아니라 빈 결과**다(T-1) | REQ-TEAM-03·REQ-GLB-07 |
| TC-TEAM-02-S2 | 보안 | P0 | L1 세션 | M1의 **work_log_entries 직접 SELECT** | — | **0행** — memo가 이 테이블에 있다(T-2) | REQ-TEAM-03 |
| TC-TEAM-02-S3 | 보안 | P0 | **A1 세션** | 임의 사용자의 work_logs SELECT | — | **0행** — 관리자의 전사 권한도 여기에는 미치지 않는다(T-3) | REQ-TEAM-03 |
| TC-TEAM-02-S4 | 보안 | P0 | A1 세션 | 임의 사용자의 work_log_entries SELECT | — | **0행** — is_my_member의 전역 true 분기가 **이 정책에 존재하지 않는다**(T-4) | REQ-TEAM-03 |
| TC-TEAM-02-S5 | 보안 | P0 | — | work_logs·work_log_entries 정책 목록·표현식 조회 | — | 각각 **소유자 정책 4개씩**이고 **정책 표현식에 헬퍼 호출이 하나도 없다**(G-2 ①). 표현식 문자열 검사로 판정한다 | REQ-TEAM-03·REQ-GLB-19 |
| TC-TEAM-02-S6 | 보안 | P0 | **L2 세션**(비소속) | M1의 4종 SELECT | 0행 | is_my_member 거짓(T-8) | REQ-TEAM-02 |
| TC-TEAM-02-S7 | 보안 | P0 | **M1b 세션**(같은 팀 팀원) | M1의 tasks SELECT | 0행 | 읽기 확장은 **팀장·관리자만**이다(T-9). 팀원끼리는 열리지 않는다 | REQ-TEAM-02 |
| TC-TEAM-02-S8 | 보안 | P0 | L1 세션 | M1의 notification_settings·daily_work_schedules UPDATE 시도 | 해당 경로가 화면에 없다 | 거부 — 쓰기는 본인만이다(T-11). 팀장이 팀원 근무시간·제외 시간대를 바꾸면 **분모를 조작**할 수 있다 | REQ-TEAM-02 |
| TC-TEAM-02-S9 | 보안 | P0 | L1 세션 | M1의 leaves INSERT·DELETE 시도 | 해당 경로가 화면에 없다 | 거부(T-12) — 대리 등록을 열면 승인 절차 없는 강제 등록이 된다 | REQ-TEAM-02·REQ-TEAM-10 |
| TC-TEAM-02-N4 | 정상 | P0 | L1 세션 | M1의 tasks DELETE | 카드 메뉴 삭제 | **허용**(T-13) — DELETE 축이 is_my_member(tasks.user_id)로 옮겨졌다(결정0726). 연결 기록 항목의 task_id만 NULL로 풀리고 기록은 남는다 | REQ-TEAM-02·REQ-BOARD-04 |
| TC-TEAM-02-S10 | 보안 | P0 | **M1 세션** | **자기 담당** tasks DELETE 시도 | 삭제 액션 미노출 | **거부**(T-13b) — board.delete_forbidden(403). 담당자 본인이어도 지우지 못한다. 생성 경로가 없는 팀원에게 삭제 경로만 남기지 않는다 | REQ-TEAM-02·REQ-BOARD-04 |
| TC-TEAM-02-S13 | 보안 | P0 | **L2 세션**(비소속 팀장) | M1의 tasks DELETE 시도 | 해당 태스크가 보이지 않는다 | 거부 — is_my_member 거짓이라 USING이 0행으로 만든다. common.not_found(404)로 존재를 감춘다 | REQ-TEAM-02 |
| TC-TEAM-02-S11 | 보안 | P0 | L1 세션 | M1의 ai_summaries SELECT | 0행 | 요약을 통한 memo 우회 유출 경로 차단(T-6) | REQ-TEAM-03 |
| TC-TEAM-02-S12 | 보안 | P0 | — | 전 정책 표현식에서 team_members 직접 서브쿼리 검색 | — | **0건** — 역할·멤버십 판정은 private 헬퍼 5종으로만 수행한다. 직접 서브쿼리는 정책 평가를 재귀시킨다(G-2 ①) | REQ-TEAM-03 |
| TC-TEAM-02-X1 | 엣지 | P1 | 읽기 확장 4종 목록 | 고지 문안과 대조 | 4종이 모두 고지에 등장 | **고지 없이 확장을 배포하지 않는다** — 목록이 늘면 온보딩 고지·설정 상시 고지를 같은 변경 단위에서 갱신한다 | REQ-TEAM-02·REQ-ONB-06 |

---

## F-TEAM-03 팀 관리 화면  P0

**근거 REQ**: REQ-TEAM-04(TEAM-MAIN(/team) 팀장 이상 노출 · 팀장은 리딩 팀·관리자는 전사 목록 · **네비 미노출 + 라우트 가드 403 + 함수 검증 403의 3중** · 화면 가드만으로 막지 않음)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-03-N1 | 정상 | P0 | L1 세션 | /team 진입 | 리딩 팀 목록에서 팀 선택 | led_team_ids() 범위의 팀만 선택지에 있다 | F-TEAM-03·REQ-TEAM-04 |
| TC-TEAM-03-N2 | 정상 | P0 | A1 세션 | /team 진입 | 전사 팀 목록 | is_admin() 분기 | REQ-TEAM-04 |
| TC-TEAM-03-S1 | 보안 | P0 | M1(팀원) 세션 | 네비 확인 | 관리 섹션 미노출 | UI 노출은 **편의**다 — 이것만으로 통과 판정하지 않는다 | REQ-TEAM-04·REQ-CMN-04 |
| TC-TEAM-03-S2 | 보안 | P0 | M1 세션 | **URL을 직접 입력해 /team 접근** | 403 화면 | 라우트 가드가 차단한다. 노출 제어를 우회해도 막혀야 한다 | REQ-TEAM-04 |
| TC-TEAM-03-S3 | 보안 | P0 | M1 세션 | 팀 집계 함수를 직접 호출 | 접근 거부 | team.not_leader(403) — **데이터 계층에서도** 거부한다. 세 층 중 하나만 검증하면 나머지 둘의 부재를 알 수 없다 | REQ-TEAM-04·REQ-GLB-19 |
| TC-TEAM-03-S4 | 보안 | P0 | L1 세션 | 관할 밖 팀 id로 team_overview 호출 | 접근 거부 | team.not_leader(403) — p_team_id ∈ led_team_ids() 또는 is_admin() 검증 | REQ-TEAM-04 |
| TC-TEAM-03-X1 | 엣지 | P1 | M1을 T2 LEADER로도 배정 | M1 세션으로 /team 진입 | T2만 관리 대상으로 보인다 | 역할이 **팀별**이라 T1에서는 팀원, T2에서는 팀장이다 | REQ-TEAM-01·REQ-TEAM-04 |

---

## F-TEAM-04 팀원 현황 표  P0

**근거 REQ**: REQ-TEAM-05(표시명·이메일·역할·근무시간·최근 기록일·기간 기록률·미해결 이슈 수·미완료 태스크 수·효율 등급·휴가일 수 · **team_overview 1회 호출** · 반환에 메모 미포함) · REQ-TEAM-06(효율 일괄 산출 · 표본 부족 안내 · 페이지네이션)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-04-N1 | 정상 | P0 | L1 세션 · T1 구성원 3명 | /team에서 T1 선택 | 구성원 현황 표 | team_overview(p_team_id) 반환 12컬럼이 표 열과 일치 | F-TEAM-04·REQ-TEAM-05 |
| TC-TEAM-04-C1 | 동시성·정합 | P0 | 위와 동일 | 조회 시 요청 수 측정 | — | **함수 1회 호출** — 팀원 수만큼 반복 조회가 0건이다. 반복하면 N+1이고 화면은 정상으로 보인다 | REQ-TEAM-05·REQ-GLB-16 |
| TC-TEAM-04-S1 | 보안 | P0 | L1 세션 | team_overview 반환 컬럼 확인 | — | **12컬럼 어디에도 텍스트 기록이 없다** — 표시명·사진 경로와 정수·비율뿐이다(G-2 ②) | REQ-TEAM-05·REQ-TEAM-08 |
| TC-TEAM-04-N2 | 정상 | P0 | 위와 동일 | 효율 등급 열 확인 | 구성원별 등급 표시 | 등급이 코어 산출값이다 — 본인 화면 값과 동일해야 한다 | REQ-TEAM-06 |
| TC-TEAM-04-X1 | 엣지 | P1 | 표본 부족 팀원 포함 | 표 확인 | 그 행만 등급 대신 안내 | 빈 표본이 최하 등급으로 읽히지 않게 한다 | REQ-TEAM-06·REQ-EFF-08 |
| TC-TEAM-04-B1 | 경계 | P1 | 구성원 다수 | 목록 확인 | 페이지 단위로 끊긴다 | 공통 페이지네이션 규약. 범위 위반은 common.invalid_pagination(400) | REQ-TEAM-06·REQ-CMN-05 |
| TC-TEAM-04-C2 | 동시성·정합 | P0 | L1 세션 · T1 구성원 3명(L1 포함) | 호출 전후 team_access_logs 대조 | — | **2행 증가** — 1인 1행이되 **열람자 자신은 제외**한다(T-27) | REQ-TEAM-05·REQ-TEAM-09 |
| TC-TEAM-04-X2 | 엣지 | P1 | 기간 내 휴가 있는 팀원 | 휴가일 수 열 확인 | 정확한 일수 | leaves 기간 조회 결과와 일치 | REQ-TEAM-05 |

---

## F-TEAM-05 팀원 집계 드릴다운  P0

**근거 REQ**: REQ-TEAM-07(TEAM-MEMBER에서 카테고리별 투입 시간·일자별 기록률·효율 성분과 등급·미완료 태스크·휴가 내역 · member_summary definer · 내부 is_my_member 검증 · 위반 team.not_leader(403)) · REQ-TEAM-08(**반환 타입에 memo 미포함** · 팀 맥락에서 work_logs 직접 select 경로 미생성 · 정책이 아니라 반환 타입으로 차단)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-05-N1 | 정상 | P0 | L1 세션 · M1 관할 | /team?member={userId} 진입(제자리 패널) | 카테고리별 시간·일자별 기록률·성분·등급·미완료 태스크·휴가 표시 | member_summary 반환 jsonb의 period · totals · by_day[] · by_category[] · by_task[] 5키가 화면 값과 일치(T-31) | F-TEAM-05·REQ-TEAM-07 |
| TC-TEAM-05-S1 | 보안 | P0 | L1 세션 | M1의 work_logs를 직접 select해 화면을 채우려 시도 | 해당 경로가 없다 | **0행** — 화면이 이 0행을 집계하면 팀원이 "기록을 안 한 사람"으로 표시된다. 조용히 틀린 값의 대표 형태다(T-1) | REQ-TEAM-08·REQ-GLB-07 |
| TC-TEAM-05-S2 | 보안 | P0 | L1 세션 | member_summary 반환 **키 전수 확인** | — | **memo 키가 없다.** totals(skipped_slots 포함)·by_day[]·by_category[]·by_task[] 어디에도 항목 원문을 담는 키가 없다(G-2 ②) | REQ-TEAM-08 |
| TC-TEAM-05-S3 | 보안 | P0 | L1 세션 | by_task[] 항목 확인 | task_id·title·status·estimated_minutes·actual_minutes | 태스크 제목은 담당자가 지은 **업무명**이라 팀장이 이미 tasks_select로 볼 수 있는 값이고 기록 메모는 그렇지 않다 — 이 경계가 반환 스키마에 굳어 있다 | REQ-TEAM-08 |
| TC-TEAM-05-S4 | 보안 | P0 | L1 세션 | 원시 행 배열을 담는 키가 있는지 확인 | — | 없다 — member_summary가 jsonb를 반환하는 것은 **5키 구조에 한정**되며 원시 행 배열은 금지다. 확장하면 반환 타입 논증이 깨진다 | REQ-TEAM-08 |
| TC-TEAM-05-S5 | 보안 | P0 | **L1 세션 · M1의 태스크** | 그 태스크에 **stats_task_minutes를 호출** | 화면에 그럴듯한 숫자가 뜬다 | **오호출이다.** invoker라 0행이 아니라 **호출자(L1) 자신이 그 태스크에 적은 분**이 총 투입으로 나온다 — 오류가 없어 육안으로 절대 안 잡힌다. 타인 태스크에는 member_task_entries를 쓴다 | REQ-TASK-03 |
| TC-TEAM-05-S6 | 보안 | P0 | L2 세션(관할 밖) | M1으로 member_summary 호출 | 접근 거부 | team.not_leader(403)(T-30) | REQ-TEAM-07 |
| TC-TEAM-05-N2 | 정상 | P0 | A1 세션(팀 미소속 상태) | 임의 사용자로 member_summary 호출 | 집계 표시 | is_my_member의 전역 true. **팀에 속하지 않아도 성립**해야 한다 | REQ-TEAM-07·REQ-GLB-08 |
| TC-TEAM-05-C1 | 동시성·정합 | P0 | L1 세션 | 호출 전후 감사 행 대조 | — | **1행 증가** · scope는 p_scope 인자값(기본 MEMBER_DETAIL) | REQ-TEAM-07·REQ-TEAM-09 |
| TC-TEAM-05-X1 | 엣지 | P1 | M1 세션(본인) | 자기 자신으로 member_summary 호출 | 집계 표시 | 허용(p_user_id = auth.uid() 분기) · **감사 행을 남기지 않는다** | REQ-TEAM-07·REQ-TEAM-09 |
| TC-TEAM-05-C2 | 동시성·정합 | P0 | 같은 사람·기간 | 팀원 상세 등급과 본인 화면 등급 대조 | 동일 | 둘 다 코어 반환이다 | REQ-TEAM-07·REQ-EFF-04 |
| TC-TEAM-05-X2 | 엣지 | P1 | L1 세션 | by_day[] × by_task[] 교차 확인 | 교차 내역이 없다 | by_task[]는 태스크 단위 합계, by_day[]는 일자 단위 합계라 조합해도 "그 태스크에 어느 날 얼마"가 나오지 않는다 — **키를 늘려 해결하지 않고 별도 함수(member_task_entries)로 축을 분리**한다 | REQ-TEAM-08·REQ-TASK-03 |

---

## F-TEAM-06 열람 감사 기록  P0

**근거 REQ**: REQ-TEAM-09(열람자·대상자·범위·팀·시각을 team_access_logs에 기록 · 범위 5종 · **definer 함수만 기록하고 사용자 세션 정책 미생성** · 예외 없이 전 호출 기록 · 실패한 호출은 미기록 · 대상자는 설정에서 조회)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-06-N1 | 정상 | P0 | L1 세션 | team_overview 호출 | — | scope = TEAM_OVERVIEW · 1인 1행(열람자 제외) | F-TEAM-06·REQ-TEAM-09 |
| TC-TEAM-06-N2 | 정상 | P0 | L1 세션 | member_summary를 EFFICIENCY·LEAVE·SCHEDULE 범위로 각각 호출 | — | scope 값이 인자대로 기록된다. enum 5종(TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE) | REQ-TEAM-09 |
| TC-TEAM-06-S1 | 보안 | P0 | L1 세션 | team_access_logs에 직접 INSERT 시도 | 해당 경로가 없다 | 거부 — **사용자 세션 INSERT 정책이 없다**(T-23). 열람자가 자기 열람 사실을 지울 수 있으면 감사가 성립하지 않는다 | REQ-TEAM-09 |
| TC-TEAM-06-S2 | 보안 | P0 | L1 세션 | 자기가 열람자인 team_access_logs 행 SELECT | 0행 | SELECT는 **열람 대상**에게만 열린다(target_user_id = uid OR is_admin) — T-24 | REQ-TEAM-09 |
| TC-TEAM-06-S3 | 보안 | P0 | L1 세션 | team_access_logs UPDATE·DELETE 시도 | 해당 경로가 없다 | 거부 — append-only(정책 없음) | REQ-TEAM-09 |
| TC-TEAM-06-N3 | 정상 | P0 | M1 세션 | 설정에서 피열람 이력 조회 | 본인이 열람당한 이력 표시 | my_access_history()가 target_user_id = auth.uid() 고정으로 조회한다(T-25) · **이 호출은 감사 행을 남기지 않는다** | REQ-TEAM-09·REQ-SET-15 |
| TC-TEAM-06-X1 | 엣지 | P1 | L1 세션 | M1의 tasks·leaves를 **원시 SELECT**한 뒤 감사 행 확인 | — | **증가 없음** — 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없다. **잔여 위험 R-3의 실증이며 구조적 한계로 등재**한다. 그래서 팀원 데이터를 보는 화면은 definer 집계 함수를 경유하도록 설계하고 원시 SELECT는 목록·달력 렌더용으로만 쓴다 | REQ-TEAM-09 |
| TC-TEAM-06-X2 | 엣지 | P1 | L2 세션 | 관할 밖 호출(거부됨) 후 감사 행 확인 | — | **증가 없음** — 실패한 호출은 기록하지 않는다 | REQ-TEAM-09 |
| TC-TEAM-06-C1 | 동시성·정합 | P0 | L1 세션 | 호출과 같은 트랜잭션에서 감사 행 확인 | — | 열람과 기록이 **같은 트랜잭션**에 묶인다 — 함수를 거치지 않은 열람은 기록될 수 없고 거친 열람은 반드시 기록된다 | REQ-TEAM-09 |

---

## F-TEAM-07 팀원 휴가 조회 · 팀 휴가 캘린더  P1

**근거 REQ**: REQ-TEAM-10(목록·월 캘린더 · 종일·오전 반차·오후 반차 구분 · 공휴일 겹쳐 표시 · 기간 단일 범위 쿼리 · **등록·취소는 본인만** · LEAVE 범위 감사)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-07-N1 | 정상 | P1 | L1 세션 · 팀원 휴가 존재 | 팀 휴가 캘린더 열기 | 월 캘린더에 휴가 표시 | leaves 읽기 확장(T-7) 범위 조회 결과와 일치 | F-TEAM-07·REQ-TEAM-10 |
| TC-TEAM-07-N2 | 정상 | P1 | FULL·HALF_AM·HALF_PM 각 1건 | 캘린더 확인 | 세 종류가 구분 표기 | leave_type 값대로 표시 | REQ-TEAM-10 |
| TC-TEAM-07-N3 | 정상 | P1 | 공휴일 존재 | 캘린더 확인 | 공휴일이 겹쳐 표시 | holidays 조인 — 인력 공백을 함께 본다 | REQ-TEAM-10 |
| TC-TEAM-07-C1 | 동시성·정합 | P1 | 팀원 5명·한 달 | 조회 시 요청 수 측정 | — | **기간 단일 범위 쿼리** — 팀원별 반복 조회 0건 | REQ-TEAM-10·REQ-GLB-16 |
| TC-TEAM-07-S1 | 보안 | P0 | L1 세션 | 팀원 휴가 등록·취소 시도 | 해당 경로가 화면에 없다 | 거부(T-12) — **대리 등록 경로를 열면 승인 절차 없는 강제 등록**이 된다 | REQ-TEAM-10 |
| TC-TEAM-07-C2 | 동시성·정합 | P1 | L1 세션 | LEAVE 범위 조회 전후 감사 대조 | — | 1행 증가 · scope = LEAVE | REQ-TEAM-10·REQ-TEAM-09 |
| TC-TEAM-07-S2 | 보안 | P0 | L2 세션 | T1 팀원 휴가 조회 | 0행 | is_my_member 거짓(T-8) | REQ-TEAM-10 |

---

## F-TEAM-08 팀원 일별 근무 스케줄 열람  P1

**근거 REQ**: REQ-TEAM-11(그날 근무 시작·종료 예정 시각 조회 · 미설정일은 개인 기본값 + **폴백 여부 구분** · 쓰기는 본인 전용 · **출퇴근 실적으로 해석하는 표기 금지** · SCHEDULE 범위 감사 · 고지 대상 포함)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-08-N1 | 정상 | P1 | L1 세션 · M1의 설정일 | 팀원 근무 스케줄 조회 | 그날 값 표시 | daily_work_schedules 읽기 확장 결과와 일치 | F-TEAM-08·REQ-TEAM-11 |
| TC-TEAM-08-N2 | 정상 | P1 | M1의 미설정일 | 조회 | 개인 기본값 + **폴백 표기** | 두 상태의 표기가 같으면 실패다 | REQ-TEAM-11·REQ-LOG-25 |
| TC-TEAM-08-X1 | 엣지 | P1 | — | 화면 문안 확인 | "출근·퇴근 실적"으로 읽히는 표기가 없다 | 이 값은 **근무 예정 시간대**이지 출근 사실이 아니다 — 근태 도메인을 두지 않은 설계와 일관돼야 한다 | REQ-TEAM-11 |
| TC-TEAM-08-S1 | 보안 | P0 | L1 세션 | 팀원 daily_work_schedules UPDATE 시도 | 해당 경로가 화면에 없다 | 거부(T-11) — 팀장이 팀원 근무 window를 바꾸면 **효율 분모가 조작**된다 | REQ-TEAM-11 |
| TC-TEAM-08-C1 | 동시성·정합 | P1 | L1 세션 | SCHEDULE 범위 조회 전후 감사 대조 | — | 1행 증가 · scope = SCHEDULE | REQ-TEAM-11·REQ-TEAM-09 |
| TC-TEAM-08-X2 | 엣지 | P1 | 읽기 확장 4종 | 열람 고지 문안과 대조 | daily_work_schedules가 고지에 포함 | 고지 대상 4종에 들어 있어야 한다 | REQ-TEAM-11·REQ-ONB-06 |

---

## F-TEAM-09 업무 할당 · 담당자 필터  P0

**근거 REQ**: REQ-TEAM-12(팀장이 담당자를 팀원으로 지정 · created_by·team_id 서버 강제 · **담당자는 그 팀 구성원이어야** · 위반 team.member_not_in_team(422) · 비팀장 타인 할당 team.not_leader(403)) · REQ-TEAM-13(담당자 필터 공통 · 탭 전환 유지 · 선택지가 가시 범위를 넘지 않음)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-09-N1 | 정상 | P0 | L1 세션 | M1을 담당자로 팀 태스크 생성 | 태스크 생성 | tasks 1행 · user_id = M1 · team_id = T1 · **created_by는 트리거가 auth.uid()로 강제**(클라이언트 입력 불신) | F-TEAM-09·REQ-TEAM-12 |
| TC-TEAM-09-E1 | 오류 | P0 | L1 세션 | **M2(T2 소속)를 T1 태스크 담당자로 지정** | 오류 통지 | team.member_not_in_team(422) — tasks_column_guard의 담당자 팀 소속 검증 | REQ-TEAM-12 |
| TC-TEAM-09-E2 | 오류 | P0 | **두 팀(T1·T2)을 리딩하는 팀장** | T1 태스크를 T2 소속 팀원에게 할당 | 오류 통지 | 거부(T-21) — 정책의 is_my_member는 "내 리딩 팀 **중 어느 한 팀**의 소속"까지만 보므로 이 교차 조합은 **정책만으로는 통과**한다. 가드가 최종 방어다 | REQ-TEAM-12 |
| TC-TEAM-09-S1 | 보안 | P0 | M1(팀원) 세션 | M1b에게 태스크 할당 시도 | 담당자 선택지에 타인이 없다 | team.not_leader(403) | REQ-TEAM-12 |
| TC-TEAM-09-N2 | 정상 | P0 | L1 세션 | 담당자 필터 선택 후 탭 전환 | 선택 상태 유지 | 업무 허브 4탭이 필터 상태를 공유한다 | REQ-TEAM-13·REQ-BOARD-12 |
| TC-TEAM-09-S2 | 보안 | P0 | M1(팀원) 세션 | 담당자 필터 선택지 확인 | 본인만 | 선택지 자체가 가시 범위를 넘지 않는다 | REQ-TEAM-13 |
| TC-TEAM-09-S3 | 보안 | P0 | M1 세션 | 필터에 **임의 사용자 식별자를 직접 넣어** 조회 | 결과 없음 | **0행** — 선택지 제한은 편의이고 RLS가 최종 강제다 | REQ-TEAM-13·REQ-GLB-19 |
| TC-TEAM-09-E3 | 오류 | P0 | **L1 세션** | **team_id를 비운 채 M1을 담당자로 지정해 태스크 INSERT** | 오류 통지(모달 안 인라인 표시) | **거부 — team.assignment_requires_team(422)**. tasks_insert의 네 번째 조건(user_id = auth.uid() **또는** team_id IS NOT NULL)이 막는다. 열어 두면 리더가 팀원에게 team_id NULL 태스크를 배정할 수 있고, 컬럼 가드는 개인 태스크에 발화하지 않으므로 담당자가 difficulty·estimated_minutes·기간을 자유 편집하게 된다(D-18 결함 B). 권한이 아니라 **입력이 불완전한 것**이라 403이 아니라 422다 | REQ-TEAM-12·REQ-BOARD-03 |
| TC-TEAM-09-X1 | 엣지 | P1 | L1 세션 | **본인을 담당자로 한** 개인 태스크(team_id NULL) 생성 | 성공 | 통과 — 네 번째 조건의 user_id = auth.uid() 분기다. **개인 태스크는 본인 담당인 것만 존재한다**는 것이 D-18이 세운 불변식이며, 이 케이스가 E3의 조건이 자기 태스크 생성까지 막지 않음을 고정한다. 소유자 = 생성자가 되므로 컬럼 가드 1항("개인 태스크는 소유자 자유 편집")의 전제가 참으로 복원된다 | REQ-TEAM-12 |
| TC-TEAM-09-S4 | 보안 | P0 | M1(팀원) 세션 | 임의 team_id로 태스크 INSERT 시도 | 생성 진입점 미노출 + 직접 호출 거부 | **거부 — board.create_forbidden(403)**. tasks_insert가 리더·admin **단일 분기**(created_by = 본인 AND is_my_member(user_id) AND (team_id NULL 또는 팀장·관리자))로 좁혀지며, 팀원은 is_my_member(자기 자신)이 항상 거짓이라 **team_id 값과 무관하게** 거부된다 — 결정1(2026-07-26)이 헬퍼 한 곳에서 강제된다. 종전의 "본인 분기(team_id ∈ my_team_ids())"는 삭제됐다(T-20) | REQ-TEAM-12·REQ-BOARD-03 |

---

## F-TEAM-10 담당자 재지정  P1

**근거 REQ**: REQ-TEAM-14(reassign_task RPC로만 수행 · **연결 항목 task_id 해제 후 담당자 변경** 순서 · 기록 미이관 · RPC 미경유 직접 변경은 복합 FK가 차단하고 team.reassign_blocked(409) · 이력에 ASSIGNED)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-10-N1 | 정상 | P1 | L1 세션 · M1 태스크에 연결 기록 존재 | M1b로 재지정 | 담당자 변경 표시 | ① work_log_entries.task_id가 NULL로 해제 ② tasks.user_id가 M1b로 변경 — **이 순서**라야 복합 FK 위반 창이 열리지 않는다 | F-TEAM-10·REQ-TEAM-14 |
| TC-TEAM-10-N2 | 정상 | P1 | 위와 동일 | 재지정 후 M1의 기록 확인 | 기록이 M1에게 그대로 남는다 | **work_log_entries.user_id 불변** — 소유권을 옮기면 두 사람의 효율이 소급 왜곡되고 실제 투입자의 이력이 사라진다 | REQ-TEAM-14 |
| TC-TEAM-10-C1 | 동시성·정합 | P0 | 위와 동일 | 재지정 전후 M1의 효율 산출값 대조 | 변하지 않는다 | 기록이 이관되지 않으므로 원 담당자의 효율 근거가 보존된다 | REQ-TEAM-14 |
| TC-TEAM-10-E1 | 오류 | P0 | 연결 기록이 있는 태스크 | **RPC를 거치지 않고 tasks.user_id 직접 UPDATE** | 오류 통지 | team.reassign_blocked(409) — 복합 FK (user_id, task_id)가 차단한다 | REQ-TEAM-14 |
| TC-TEAM-10-S1 | 보안 | P0 | M1(팀원) 세션 | reassign_task 호출 | 접근 거부 | team.not_leader(403) — 초입 검증 | REQ-TEAM-14 |
| TC-TEAM-10-E2 | 오류 | P1 | L1 세션 | 새 담당자를 T2 소속으로 지정 | 오류 통지 | team.not_member(403) — 같은 팀 소속 검증 | REQ-TEAM-14 |
| TC-TEAM-10-T1 | 상태전이 | P1 | 재지정 완료 | 태스크 이력 확인 | ASSIGNED 항목 표시 | task_activities에 ASSIGNED 1행(definer 트리거) | REQ-TEAM-14·REQ-TASK-04 |
| TC-TEAM-10-X1 | 엣지 | P1 | — | reassign_task의 security 속성 확인 | — | **definer** — work_log_entries는 본인만 쓰기 정책이라 팀장 세션의 invoker 호출로는 팀원 항목의 task_id를 해제할 수 없다. definer 전수 17종 중 앱 RPC 1종이 이것이다 | REQ-TEAM-14 |

---

## F-TEAM-11 난이도 · 제한 시간 지정  P1

**근거 REQ**: REQ-TEAM-15(팀 태스크의 difficulty(1~5)·estimated_minutes·user_id·team_id·**start_date·due_date 6컬럼** 변경을 **BEFORE UPDATE 컬럼 가드**가 그 팀 팀장·관리자로 제한 · 위반 team.field_locked(403) · 개인 태스크는 가드 미적용 · **담당자가 자기 점수 산출 기준을 스스로 조정하지 못하게 하는 것이 목적**)

> **잠금 컬럼이 4 → 6으로 넓어졌다(D-18).** due_date는 계획 이행률(가중 22)의 "마감 도래" 판정과 납기 준수율(가중 18)의 기준일 두 곳의 입력이라, 담당자가 마감을 미래로 밀면 그 태스크가 계획 이행률 분모에서 빠지고 납기 준수율이 항상 참이 되어 **가중 40/100이 자기 채점**된다. difficulty를 잠근 근거와 같은 논리다. start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다 — 한쪽만 잠그면 리사이즈 핸들이 한 방향으로만 동작하는 UI가 된다. 팀원이 마감 조정을 요청하는 경로는 이슈 보고(F-TASK-04)다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-11-N1 | 정상 | P1 | L1 세션 | T1 팀 태스크의 difficulty·estimated_minutes 변경 | 반영 | tasks_column_guard 통과(그 팀 팀장) | F-TEAM-11·REQ-TEAM-15 |
| TC-TEAM-11-S1 | 보안 | P0 | **M1(담당자·팀원) 세션** | 자기 팀 태스크의 difficulty 변경 시도 | 오류 통지 | **team.field_locked(403)**(T-19) — 난이도·제한 시간이 공수 정확도의 입력이므로 담당자가 자기 채점 기준을 조정하면 지표가 무의미해진다 | REQ-TEAM-15·REQ-EFF-02 |
| TC-TEAM-11-S2 | 보안 | P0 | M1 세션 | 같은 태스크의 user_id·team_id 변경 시도 | 오류 통지 | team.field_locked(403) — 가드 대상은 **6컬럼**(difficulty · estimated_minutes · user_id · team_id · start_date · due_date)이다 | REQ-TEAM-15 |
| TC-TEAM-11-S4 | 보안 | P0 | **M1(담당자·팀원) 세션** | 자기 담당 **팀 태스크의 due_date를 미래로 UPDATE** 시도 | 마감일 편집 컨트롤 미노출 + 직접 호출 거부 | **거부 — team.field_locked(403)**. 마감을 밀면 그 태스크가 계획 이행률 분모의 "마감 도래 미완료"에서 빠지고 납기 준수율의 완료일 ≤ due_date가 항상 참이 되어 **가중 40/100을 담당자가 자기 채점**한다(D-18). 화면 제어가 아니라 가드가 판정한다 | REQ-TEAM-15·REQ-EFF-01 |
| TC-TEAM-11-S5 | 보안 | P0 | M1 세션 | 자기 담당 **팀 태스크의 start_date UPDATE** 시도 | 시작일 편집 컨트롤 미노출 + 직접 호출 거부 | **거부 — team.field_locked(403)**. due_date와 한 쌍으로 잠근다 — 한쪽만 열면 간트 리사이즈 핸들이 한 방향으로만 동작하고 BOARD-GANTT의 "팀원 읽기 전용" 명세와 어긋난다 | REQ-TEAM-15·REQ-BOARD-16 |
| TC-TEAM-11-N4 | 정상 | P0 | **L1(팀장) 세션 · M1 담당 T1 팀 태스크** | 그 태스크의 start_date·due_date UPDATE | 반영 | 통과 — 잠금은 **담당자에 대한 것이지 기간 편집 자체를 막는 것이 아니다**. 관할 팀장·관리자에게는 종전대로 열린다. 이 케이스가 없으면 S4·S5의 거부가 가드 때문인지 다른 이유인지 구별되지 않는다 | REQ-TEAM-15·REQ-BOARD-16 |
| TC-TEAM-11-N2 | 정상 | P0 | M1 세션 | 같은 태스크의 **title·status·description·priority** 변경 | 반영 | **과잉 차단 0건** — 비가드 컬럼 편집은 정상 통과해야 한다. **start_date·due_date는 가드 대상이라 이 목록에 들지 않는다**(S4·S5) | REQ-TEAM-15 |
| TC-TEAM-11-N3 | 정상 | P0 | M1 세션 | **개인 태스크**(team_id NULL)의 **6컬럼 변경**(difficulty 포함) | 반영 | 가드 미발화 — 소유자 자유 편집이다. **다만 팀원에게 이런 태스크가 생길 앱 경로가 없다** — 팀원은 생성 경로가 없고(결정1) 리더도 타인 배정 개인 태스크를 만들 수 없다(D-18 · TC-TEAM-09-E3). 픽스처는 마이그레이션·서비스 롤로 시드하며, 이 케이스는 가드가 개인 태스크로 번지지 않음을 고정하는 회귀 방어다 | REQ-TEAM-15 |
| TC-TEAM-11-S3 | 보안 | P0 | L1 세션 | 팀 태스크의 **team_id 변경** 시도 | 오류 통지 | team_id 변경은 **관리자 전용**이다 | REQ-TEAM-15 |
| TC-TEAM-11-X1 | 엣지 | P0 | L1이 T1만 리딩 · 태스크를 T1→T2로 옮기며 편집 시도 | 변경 시도 | 거부 | 판정 기준이 **변경 전 팀(OLD.team_id)** 이다 — NEW 기준이면 팀을 옮기며 권한을 만들어내는 우회가 생긴다 | REQ-TEAM-15 |
| TC-TEAM-11-B1 | 경계 | P1 | L1 세션 | difficulty 1·5 저장 / 0·6 저장 시도 | 성공 / 오류 | CHECK 1~5 | REQ-TEAM-15 |
| TC-TEAM-11-X2 | 엣지 | P1 | **M1(팀원) 세션**(비팀장) | 팀 태스크 INSERT 시도 | 생성 진입점 미노출 + 직접 호출 거부 | **거부 — board.create_forbidden(403)**. tasks_insert가 리더·admin 단일 분기라 팀원의 INSERT는 정책 단계에서 거부되며 **INSERT 경로에 비리더가 아예 도달하지 않는다**. 종전 tasks_column_guard의 "비리더 INSERT 시 difficulty 3·estimated_minutes NULL 강제 초기화" 분기는 **팀원 생성을 허용하던 시절의 완화 장치였으므로 결정1(2026-07-26)로 제거됐다** | REQ-TEAM-15·REQ-BOARD-03 |

---

## F-TEAM-12 미해결 이슈 · 미완료 태스크 집계  P1

**근거 REQ**: REQ-TEAM-16(팀원별 미해결 이슈 수(OPEN)·미완료 태스크 수(status ≠ DONE) 집계 표시 · 선택 시 태스크 상세 이동 · **team_overview 반환값에 포함**해 별도 조회 미생성)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-12-N1 | 정상 | P1 | M1에 OPEN 이슈 2건 | 팀 현황 표 확인 | 미해결 이슈 수 2 | team_overview의 open_issue_count 컬럼 값과 일치 | F-TEAM-12·REQ-TEAM-16 |
| TC-TEAM-12-N2 | 정상 | P1 | M1에 미완료 태스크 존재 | 표 확인 | 미완료 수 표시 | open_task_count · overdue_task_count 컬럼 | REQ-TEAM-16 |
| TC-TEAM-12-C1 | 동시성·정합 | P1 | 위와 동일 | 조회 시 요청 수 측정 | — | **별도 조회가 0건** — 집계가 team_overview 반환에 포함된다 | REQ-TEAM-16·REQ-GLB-16 |
| TC-TEAM-12-T1 | 상태전이 | P1 | OPEN 이슈 1건 해결 | 표 재조회 | 미해결 수가 1 감소 | issue_status 전이가 집계에 반영된다 | REQ-TEAM-16·REQ-TASK-07 |
| TC-TEAM-12-N3 | 정상 | P1 | 집계 항목 존재 | 항목 선택 | 태스크 상세로 이동 | 변이 없음(네비게이션) | REQ-TEAM-16 |
| TC-TEAM-12-X1 | 엣지 | P1 | 이슈·미완료 0건 | 표 확인 | 0으로 표시 | 빈 값이 아니라 0이다 | REQ-TEAM-16·REQ-CMN-07 |

---

## F-TEAM-13 팀 생성 · 팀원 배정  P0

**근거 REQ**: REQ-TEAM-17(관리자가 ADMIN-TEAMS에서 팀 생성(이름 1~30자 UNIQUE)·구성원 배정 · 비관리자는 team.not_admin(403) · 최초 지정은 계정 발급 시점 · 팀 삭제 시 tasks.team_id NULL이 되고 태스크는 남는다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-13-N1 | 정상 | P0 | A1 세션 | /admin/teams에서 팀 생성 | 팀 목록에 추가 | teams 1행 | F-TEAM-13·REQ-TEAM-17 |
| TC-TEAM-13-N2 | 정상 | P0 | A1 세션 | 구성원 배정·역할 지정 | 구성원 표시 | team_members 행 추가 · role 값 반영 | REQ-TEAM-17 |
| TC-TEAM-13-S1 | 보안 | P0 | **L1(팀장) 세션** | 팀 생성 시도 | 진입점 미노출 + 직접 호출 거부 | team.not_admin(403) — teams_insert WITH CHECK is_admin()(T-16·T-17) | REQ-TEAM-17 |
| TC-TEAM-13-S2 | 보안 | P0 | M1 세션 | team_members INSERT·UPDATE·DELETE 시도 | 해당 경로가 없다 | 거부(T-16) — 역할 위변조 차단 | REQ-TEAM-17 |
| TC-TEAM-13-S3 | 보안 | P0 | M1 세션 | 자기를 임의 팀에 배정 시도 | 해당 경로가 없다 | 거부 — 자가 배정 차단 | REQ-TEAM-17 |
| TC-TEAM-13-T1 | 상태전이 | P0 | T1에 팀 태스크 존재 | A1이 T1 삭제 | 태스크가 개인 업무로 남는다 | teams 행 제거 · **tasks.team_id가 NULL**이 되고 tasks 행 수는 불변 | REQ-TEAM-17 |
| TC-TEAM-13-X1 | 엣지 | P1 | 팀 삭제 후 | 그 팀의 team_members 확인 | 0행 | CASCADE 정리 | REQ-TEAM-17 |
| TC-TEAM-13-X2 | 엣지 | P1 | 미배정 사용자 존재 | /admin/teams 확인 | 같은 화면에서 정리 가능 | 미배정은 팀 삭제·제명 같은 예외 경로에서만 생긴다(최초 지정은 발급 시점) | REQ-TEAM-17·REQ-ONB-04 |

---

## F-TEAM-14 역할 변경 · 제명 · 팀원 프로필 관리  P0

**근거 REQ**: REQ-TEAM-18(관리자가 팀별 역할 변경·제명·표시명·기본 근무시간 수정 · profiles 관리자 UPDATE 허용하되 is_admin은 별도 가드 · **제명 시 태스크는 삭제하지 않고 team_id NULL**) · REQ-TEAM-19(**마지막 관리자 보호** — is_admin 해제·비활성화·제명 시도를 team.last_admin_protected(409)로 거부 · DB 트리거와 서버 양쪽에서 판정)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-14-N1 | 정상 | P0 | A1 세션 | M1의 T1 역할을 LEADER로 변경 | 역할 표시 변경 | team_members.role 갱신 | F-TEAM-14·REQ-TEAM-18 |
| TC-TEAM-14-N2 | 정상 | P0 | A1 세션 | 팀원 표시명·기본 근무시간 수정 | 반영 | profiles_update USING id = uid OR is_admin() | REQ-TEAM-18 |
| TC-TEAM-14-T1 | 상태전이 | P0 | M1이 T1 태스크 담당 | A1이 M1 제명 | 태스크가 개인 업무로 남는다 | team_members 행 제거 · **tasks.team_id NULL** · tasks 행 수 불변 | REQ-TEAM-18 |
| TC-TEAM-14-S1 | 보안 | P0 | **M1(팀원) 세션** | 자기 profiles.is_admin을 true로 UPDATE | 해당 경로가 화면에 없다 | **거부 — profiles_admin_guard(definer) → team.not_admin(403)**(T-14). **최상위 방어**이며 이 하나가 뚫리면 나머지 전 통제가 무의미해진다 | REQ-TEAM-18·REQ-AUTH-19 |
| TC-TEAM-14-S2 | 보안 | P0 | L1(팀장) 세션 | M1의 is_admin을 true로 UPDATE | 해당 경로가 없다 | 거부 — is_admin 변경은 **관리자 세션만** | REQ-AUTH-19 |
| TC-TEAM-14-N3 | 정상 | P0 | **A1·A2 두 관리자 존재** | A1이 A2의 is_admin을 해제 | 성공 | 관리자가 2명 이상이면 강등이 통과한다 — 이 케이스가 없으면 다음 케이스의 거부가 가드 때문인지 다른 이유인지 구별되지 않는다 | REQ-TEAM-19 |
| TC-TEAM-14-E1 | 오류 | P0 | **관리자가 A1 하나만 남은 상태** | A1의 is_admin 해제 시도 | 오류 통지 | **team.last_admin_protected(409)** — profiles_last_admin_guard(definer)(T-15). 관리자가 0명이 되면 계정 발급·팀 관리·카테고리·회사 정책·타임시트 확정 경로가 **영구 잠겨 복구 수단이 없다** | REQ-TEAM-19 |
| TC-TEAM-14-E2 | 오류 | P0 | 위와 동일 | 마지막 관리자 계정 비활성화 시도 | 오류 통지 | team.last_admin_protected(409) — **서버 가드**도 같은 판정을 한다 | REQ-TEAM-19 |
| TC-TEAM-14-X1 | 엣지 | P0 | 위와 동일 | 두 가드의 발화 순서 확인 | — | 이름 순으로 **profiles_admin_guard → profiles_last_admin_guard**가 발화한다 — 승격 권한이 없으면 마지막 관리자 판정까지 갈 필요가 없다 | REQ-AUTH-19 |
| TC-TEAM-14-X2 | 엣지 | P0 | — | 두 가드가 분리돼 있는지 확인 | — | **한 함수로 묶여 있지 않다** — 하나는 승격 차단(권한 획득), 다른 하나는 강등 차단(권한 소멸)이다. 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고 그때 남는 것은 전 사용자가 관리자가 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다 | REQ-AUTH-19 |
| TC-TEAM-14-X3 | 엣지 | P1 | 마이그레이션·서비스 롤 경로 | 가드의 auth.uid() NULL 분기 확인 | 통과 | 신뢰 경로이자 **유일한 복구 수단**이다 — 여기서 막으면 마지막 관리자 계정의 삭제조차 불가능해진다 | REQ-AUTH-19 |
| TC-TEAM-14-S3 | 보안 | P0 | — | profiles_admin_guard·profiles_last_admin_guard의 security 속성 확인 | — | 둘 다 **definer** — 마지막 관리자 판정은 **전역 카운트**다. invoker면 profiles select 범위에 가려 남은 관리자가 안 보여 마지막으로 오판한다 | REQ-TEAM-19 |

---

## F-TEAM-15 실시간 팀 동기화  P2

**근거 REQ**: REQ-TEAM-20(tasks 변경 채널 구독 · **구독에도 RLS 적용** · 격리 계약은 INSERT·UPDATE 이벤트 한정이고 DELETE는 정책 평가 대상이 아님 · 구독 확립 콜백 확인 후 초기 조회)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-15-N1 | 정상 | P2 | L1·M1 두 세션 | L1이 M1에게 태스크 할당 | M1 화면에 새로고침 없이 반영 | tasks 변경 이벤트 수신 | F-TEAM-15·REQ-TEAM-20 |
| TC-TEAM-15-N2 | 정상 | P2 | 위와 동일 | M1이 태스크 착수 | L1 화면에 반영 | 양방향 반영 | REQ-TEAM-20 |
| TC-TEAM-15-S1 | 보안 | P0 | **L2 세션**(비소속) 구독 | T1 태스크 INSERT·UPDATE 발생 | 화면 변화 없음 | **이벤트 0건 수신** — 구독 경로에도 RLS가 적용된다. 판정은 화면 갱신이 아니라 **이벤트 수신 여부**다. 앱 계층 필터에 의존하지 않는다 | REQ-TEAM-20·REQ-NFR-07 |
| TC-TEAM-15-X1 | 엣지 | P1 | L2 세션 구독 | T1 태스크 DELETE 발생 | — | **DELETE 이벤트에는 RLS가 적용되지 않는다** — 식별자가 새어도 정책 위반이 아님을 명시적으로 확인한다. 삭제는 구독으로 신뢰하지 않고 재조회로 확정한다 | REQ-TEAM-20 |
| TC-TEAM-15-C1 | 동시성·정합 | P1 | — | 구독 등록 순서 확인 | — | **구독 확립 콜백 수신 → 초기 조회** 순서다. 조회를 먼저 하면 그 사이 이벤트가 유실된다 | REQ-TEAM-20 |
| TC-TEAM-15-X2 | 엣지 | P2 | 네트워크 단절 후 복구 | 재연결 | 최신 상태로 수렴 | 중복·누락 0건 | REQ-TEAM-20 |

---

## F-TEAM-16 타임시트 달력 화면  P1

**근거 REQ**: REQ-TEAM-21(TEAM-TIMESHEET(/timesheet)을 **관리자 단독 라우트**로 달력 형태 제공 · 대상자·기간 선택 시 일자별 **점유 분**·**동시 진행 밀도**·휴가·공휴일 셀 표시(일자 단위 합산은 중복 없는 점유 분을 쓰고 업무별 투입 분은 기간 집계에서 본다) · 확정 전 미리보기·이력 조회·인쇄 · 팀장·팀원 403 + 네비 미노출 · 미리보기는 확정과 동일 산출 경로이며 메모 미포함 · 375px 가로 스크롤 컨테이너)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-16-N1 | 정상 | P1 | A1 세션 | /timesheet 진입 후 대상자·기간 선택 | 달력 셀에 **일자별 점유 분과 동시 진행 밀도** 표시 | 일자 단위 합산은 **중복 없는 점유 분**을 쓴다 — 투입 분을 일자 셀에 넣으면 병행한 날의 합계가 근무 시간을 넘어 정산 근거로 오독된다. 미리보기 집계가 member_summary 산출과 동일 경로다 | F-TEAM-16·REQ-TEAM-21·REQ-GLB-06 |
| TC-TEAM-16-N2 | 정상 | P1 | 휴가·공휴일 포함 기간 | 달력 확인 | 휴가·공휴일 셀이 구분 표시 | 투입 0인 날이 미기록인지 정당한 휴무인지 구별된다 | REQ-TEAM-21 |
| TC-TEAM-16-S1 | 보안 | P0 | **L1(팀장) 세션** | /timesheet 접근 | 403 · 네비 미노출 | 관리자 단독 라우트다 — 팀장에게도 열리지 않는다 | REQ-TEAM-21·REQ-CMN-04 |
| TC-TEAM-16-S2 | 보안 | P0 | M1 세션 | /timesheet 접근 | 403 | 위와 동일 | REQ-TEAM-21 |
| TC-TEAM-16-S3 | 보안 | P0 | A1 세션 | 미리보기 응답 본문 확인 | 메모가 없다 | 미리보기도 **확정 스냅샷과 동일 산출 경로**를 쓰므로 memo가 없다(G-2 ③) | REQ-TEAM-21·REQ-TEAM-22 |
| TC-TEAM-16-N3 | 정상 | P1 | 확정 이력 존재 | 이력 조회·인쇄 | 같은 화면에서 처리 | export가 **스냅샷 기준**이다(조회 시점 재계산 0건) | REQ-TEAM-21 |
| TC-TEAM-16-X1 | 엣지 | P1 | 뷰포트 375px | /timesheet 진입 | 달력이 가로 스크롤 컨테이너 안에서만 스크롤 | 페이지 가로 오버플로 0 | REQ-TEAM-21·REQ-CMN-10 |
| TC-TEAM-16-X2 | 엣지 | P1 | 대량 기간 | 달력 확인 | 영역 내부 스크롤 격리 | 헤더·필터 고정 · 페이지 스크롤 0 | REQ-TEAM-21·REQ-CMN-02 |

---

## F-TEAM-17 타임시트 확정 · 재확정 이력  P1

**근거 REQ**: REQ-TEAM-22(create_timesheet가 스냅샷에 담는 것은 **넷** — 카테고리별·태스크별 **투입 분** 합계 · 일자별 **점유 분**과 기록/근무 슬롯 수 · **동시 진행 밀도** · **휴가·공휴일 일자** · **정산 근거로 읽는 값은 점유 분** · **메모 미포함** · 비관리자 team.not_admin(403)) · REQ-TEAM-23(**재확정은 덮어쓰기가 아니라 이력 보존** · 부분 UNIQUE로 유효본 1건 · 컬럼 가드가 superseded_at 외 변경을 team.timesheet_immutable(403)로 거부 · 대체본 재확정은 team.timesheet_superseded(409))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-17-N1 | 정상 | P1 | A1 세션 | M1 대상 기간 확정 | 확정본 표시 | timesheets 1행 · data jsonb에 **네 가지**가 담긴다 — 카테고리별·태스크별 투입 분 합계 · 일자별 점유 분과 기록/근무 슬롯 수 · 동시 진행 밀도 · 휴가·공휴일 일자. created_by = A1 | F-TEAM-17·REQ-TEAM-22 |
| TC-TEAM-17-S1 | 보안 | P0 | 위와 동일 | **timesheets.data의 키 전수 확인** | — | **memo 키가 없다**(G-2 ③). create_timesheet가 member_summary에 위임하므로 반환에 memo가 없고 유출 경로가 닫힌다 | REQ-TEAM-22·REQ-TEAM-08 |
| TC-TEAM-17-N2 | 정상 | P1 | 병행 기록이 있는 기간 | data의 두 시간 축을 각각 검산 | 투입 분 합 = Σ(항목이 놓인 슬롯 수 × 30) · 점유 분 = 기록 슬롯 수 × 30 | 두 값이 **라벨로 구분돼** 담기고 동시 진행이면 투입 합이 점유를 넘는다 — 그것이 정상이다. **정산 근거로 읽는 값은 점유 분**이며 투입 분 합계를 근로 시간으로 읽는 표면을 만들지 않는다 | REQ-TEAM-22·REQ-GLB-06 |
| TC-TEAM-17-X2 | 엣지 | P1 | 휴가 포함 기간 확정 | data 확인 | 휴가·공휴일 일자가 담긴다 | 담지 않으면 투입 0인 날이 미기록인지 휴무인지 구분되지 않아 인쇄 표기가 불가능해진다 | REQ-TEAM-22 |
| TC-TEAM-17-S2 | 보안 | P0 | L1(팀장) 세션 | create_timesheet 호출 | 접근 거부 | team.not_admin(403) — 초입 is_admin() 검증 | REQ-TEAM-22 |
| TC-TEAM-17-T1 | 상태전이 | P1 | 현행 확정본 존재 | 같은 대상·기간 재확정 | 새 확정본이 현행이 되고 이전 것은 이력으로 | 기존 행에 **superseded_at 기록 + 새 행 INSERT**(덮어쓰기 아님) · 두 동작이 한 트랜잭션이라 부분 UNIQUE가 순간적으로 두 현행본을 허용하는 창이 열리지 않는다 | REQ-TEAM-23 |
| TC-TEAM-17-C1 | 동시성·정합 | P0 | 위와 동일 | 유효 확정본 수 확인 | 항상 1건 | 부분 UNIQUE (target_user_id, period_start, period_end) WHERE superseded_at IS NULL | REQ-TEAM-23 |
| TC-TEAM-17-E1 | 오류 | P0 | 확정본 존재 | A1이 data·period를 UPDATE 시도 | 오류 통지 | **team.timesheet_immutable(403)** — timesheets_supersede_guard가 superseded_at 외 전 컬럼 변경을 거부한다(T-22). **관리자라도 확정 내용을 수정할 수 없다** | REQ-TEAM-23 |
| TC-TEAM-17-E2 | 오류 | P1 | 대체된 확정본 | 그 행에 재확정·수정 요청 | 오류 통지 | team.timesheet_superseded(409) | REQ-TEAM-23 |
| TC-TEAM-17-S3 | 보안 | P0 | A1 세션 | timesheets DELETE 시도 | 해당 경로가 없다 | 거부 — **DELETE 정책이 없다**(이력 보존) | REQ-TEAM-23 |
| TC-TEAM-17-X1 | 엣지 | P0 | **A3(관리자)가 확정한 타임시트 존재** | **A3 계정을 삭제** | 계정이 삭제된다 | **DELETE가 성공한다.** timesheets 행이 **남고** created_by만 NULL이 된다. 실패하면 timesheets_supersede_guard에 **pg_trigger_depth() > 1 예외가 빠진 것**이다 — ON DELETE SET NULL은 RI 액션이 만드는 UPDATE이고 **RI 액션에도 사용자 트리거가 발화**하므로 예외가 없으면 문장 전체가 롤백돼 계정이 지워지지 않는다 | REQ-TEAM-23 |
| TC-TEAM-17-S4 | 보안 | P0 | A1 세션 | created_by를 **수동으로 NULL화** 시도 | 오류 통지 | **거부** — 사용자의 직접 UPDATE는 pg_trigger_depth() = 1이라 예외에 해당하지 않는다. 예외가 여는 것은 RI 컨텍스트 하나뿐이다 | REQ-TEAM-23 |
| TC-TEAM-17-S5 | 보안 | P0 | created_by가 NULL인 행 | created_by를 타인 uuid로 UPDATE 시도 | 오류 통지 | 거부 — **NULL → 비NULL(귀속 날조)과 타인 교체는 depth와 무관하게 막는다.** 통과시키는 것은 비NULL → NULL 전이뿐이다 | REQ-TEAM-23 |
| TC-TEAM-17-X3 | 엣지 | P1 | — | timesheets_supersede_guard의 security 속성 확인 | — | **invoker** — OLD·NEW와 실행 컨텍스트만 보고 테이블을 읽지 않으므로 definer로 둘 근거가 없다. definer 전수 17종에 들지 않는다 | REQ-TEAM-23 |
| TC-TEAM-17-X4 | 엣지 | P1 | — | 같은 조합(SET NULL 대상이면서 가드가 잠그는 컬럼)이 또 있는지 확인 | — | **스키마 전체에서 timesheets.created_by 하나뿐**이다. tasks.created_by·categories.created_by·task_activities.actor_id는 잠그는 가드가 없어 RI 액션이 그대로 통과한다 | REQ-TEAM-23 |

---

## F-TEAM-18 내 타임시트 확정본 확인  P2

**근거 REQ**: REQ-TEAM-24(본인이 대상자인 확정본을 설정 화면에서 **열람 전용** 확인 · SELECT 정책은 target_user_id = auth.uid() 또는 관리자 · 팀원·팀장에게 생성·수정 경로 미개방 · 대체본도 이력으로 표시하고 현재 유효본 구분)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-TEAM-18-N1 | 정상 | P2 | M1 대상 확정본 존재 | M1 세션으로 설정의 내 타임시트 확인 | 확정본 표시 | timesheets_select USING is_admin() OR target_user_id = uid | F-TEAM-18·REQ-TEAM-24 |
| TC-TEAM-18-N2 | 정상 | P2 | 대체본도 존재 | 같은 화면 확인 | 이력이 함께 표시되고 유효본이 구분 표기 | superseded_at 유무로 구분한다 | REQ-TEAM-24 |
| TC-TEAM-18-S1 | 보안 | P0 | **L1(팀장) 세션** | M1 대상 확정본 SELECT | 0행 | **timesheets에는 팀장 확장이 없다** — 관리자 또는 대상 본인만이다 | REQ-TEAM-24 |
| TC-TEAM-18-S2 | 보안 | P0 | M2 세션 | M1 대상 확정본 SELECT | 0행 | 대상자가 아니다 | REQ-TEAM-24 |
| TC-TEAM-18-S3 | 보안 | P0 | M1 세션 | 자기 대상 확정본 UPDATE·DELETE 시도 | 해당 경로가 없다 | 거부 — 열람 전용이다(UPDATE는 관리자만이고 그마저 superseded_at으로 한정) | REQ-TEAM-24 |
| TC-TEAM-18-X1 | 엣지 | P2 | M1 세션 | /timesheet 라우트 접근 | 403 | 관리자 단독 라우트라 이 섹션으로만 접근한다 | REQ-TEAM-24·REQ-TEAM-21 |

---

## 커버리지 확인 (TEAM 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-TEAM-01 | 팀 · 멤버십 모델 | P0 | REQ-TEAM-01 | TC-TEAM-01-N1~X1(9) | N·B·E·T·S·X |
| F-TEAM-02 | 하이브리드 RBAC · 읽기 확장 | P0 | REQ-TEAM-02·03 | TC-TEAM-02-N1~X1(18) | N·S·X |
| F-TEAM-03 | 팀 관리 화면 | P0 | REQ-TEAM-04 | TC-TEAM-03-N1~X1(7) | N·S·X |
| F-TEAM-04 | 팀원 현황 표 | P0 | REQ-TEAM-05·06 | TC-TEAM-04-N1~X2(8) | N·C·S·X·B |
| F-TEAM-05 | 팀원 집계 드릴다운 | P0 | REQ-TEAM-07·08 | TC-TEAM-05-N1~X2(12) | N·S·C·X |
| F-TEAM-06 | 열람 감사 기록 | P0 | REQ-TEAM-09 | TC-TEAM-06-N1~C1(9) | N·S·X·C |
| F-TEAM-07 | 팀원 휴가 조회 · 팀 휴가 캘린더 | P1 | REQ-TEAM-10 | TC-TEAM-07-N1~S2(7) | N·C·S |
| F-TEAM-08 | 팀원 일별 근무 스케줄 열람 | P1 | REQ-TEAM-11 | TC-TEAM-08-N1~X2(6) | N·X·S·C |
| F-TEAM-09 | 업무 할당 · 담당자 필터 | P0 | REQ-TEAM-12·13 | TC-TEAM-09-N1~S4(10) | N·E·S·X |
| F-TEAM-10 | 담당자 재지정 | P1 | REQ-TEAM-14 | TC-TEAM-10-N1~X1(8) | N·C·E·S·T·X |
| F-TEAM-11 | 난이도 · 제한 시간 지정 | P1 | REQ-TEAM-15 | TC-TEAM-11-N1~X2(12) | N·S·X·B |
| F-TEAM-12 | 미해결 이슈 · 미완료 태스크 집계 | P1 | REQ-TEAM-16 | TC-TEAM-12-N1~X1(6) | N·C·T·X |
| F-TEAM-13 | 팀 생성 · 팀원 배정 | P0 | REQ-TEAM-17 | TC-TEAM-13-N1~X2(8) | N·S·T·X |
| F-TEAM-14 | 역할 변경 · 제명 · 팀원 프로필 관리 | P0 | REQ-TEAM-18·19 | TC-TEAM-14-N1~S3(12) | N·T·S·E·X |
| F-TEAM-15 | 실시간 팀 동기화 | P2 | REQ-TEAM-20 | TC-TEAM-15-N1~X2(6) | N·S·X·C |
| F-TEAM-16 | 타임시트 달력 화면 | P1 | REQ-TEAM-21 | TC-TEAM-16-N1~X2(8) | N·S·X |
| F-TEAM-17 | 타임시트 확정 · 재확정 이력 | P1 | REQ-TEAM-22·23 | TC-TEAM-17-N1~X4(15) | N·S·T·C·E·X |
| F-TEAM-18 | 내 타임시트 확정본 확인 | P2 | REQ-TEAM-24 | TC-TEAM-18-N1~X1(6) | N·S·X |

- **기능 18/18 매핑 · 누락 0** — F-TEAM-01~18 전수가 ≥1 TC를 갖는다.
- **REQ 24/24 매핑 · 누락 0** — REQ-TEAM-01~24 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **167** — 종전 표기 161 + D-18 신설 4(TC-TEAM-09-E3 · TC-TEAM-11-S4·S5·N4) + **채번 정정 2**(중복이던 DELETE 허용 케이스를 TC-TEAM-02-**N4**로 분리 · 규약 밖 채번 S10b를 TC-TEAM-02-**S13**으로 재채번해 집계에 편입). **행 수 = 유일 ID 수 = 167**이며 중복 0 · 규약 밖 채번 0이다.
- **도메인 에러 코드 12종 전수 커버**: team.not_member(403 — TC-TEAM-01-E2·TC-TEAM-10-E2) · team.not_leader(403 — TC-TEAM-03-S3·TC-TEAM-05-S6) · team.not_admin(403 — TC-TEAM-13-S1·TC-TEAM-14-S1·TC-TEAM-17-S2) · team.last_admin_protected(409 — TC-TEAM-14-E1·E2) · team.reassign_blocked(409 — TC-TEAM-10-E1) · team.field_locked(403 — TC-TEAM-11-S1·S2·**S4·S5**) · team.member_not_in_team(422 — TC-TEAM-09-E1) · **team.assignment_requires_team(422 — TC-TEAM-09-E3)** · team.timesheet_immutable(403 — TC-TEAM-17-E1·S4·S5) · team.timesheet_superseded(409 — TC-TEAM-17-E2) · common.validation_failed(400 — TC-TEAM-01-B2) · common.invalid_pagination(400 — TC-TEAM-04-B1). team.issue_already_promoted(409)와 team.handover_invalid_target(422)은 각각 [15](./15_tc_board_tasks.md) · [10](./10_tc_auth_onboarding.md) 소관이다.
- **D-04 강제 지점 5개 전수 실증(G-2)**: ① TC-TEAM-02-S1~S5(정책 부재 + 표현식에 헬퍼 호출 0건) ② TC-TEAM-04-S1 · TC-TEAM-05-S2·S3·S4(팀 집계 반환에 memo 부재) ③ TC-TEAM-17-S1(스냅샷 jsonb에 memo 키 부재) ④ [17](./17_tc_efficiency.md) TC-EFF-02-S1·S2(코어 execute 0 + 래퍼 인자 2개) ⑤ [15](./15_tc_board_tasks.md) TC-TASK-02-S1(member_task_entries 반환에 memo 컬럼 부재 — 본인 경로와 memo 하나만 다름).
- **교차 팀 게이트 연결**: T-1~T-4(TC-TEAM-02-S1~S4) · T-6(S11) · T-7(N1) · T-8(S6) · T-9(S7) · T-10(N2) · T-11(S8) · T-12(S9) · **T-13(N4)** · **T-13b(S10)** · 비소속 팀장 DELETE(**S13**) · T-14·T-15(TC-TEAM-14-S1·E1) · T-16·T-17(TC-TEAM-13-S1·S2) · T-19(TC-TEAM-11-S1) · T-20·T-21(TC-TEAM-09-S4·E2) · T-22(TC-TEAM-17-E1) · T-23~T-25·T-27(TC-TEAM-06-S1·S2·N3 · TC-TEAM-04-C2) · T-30·T-31([17](./17_tc_efficiency.md) TC-EFF-11-S1·N1).
- **상위 게이트 연결**: G-3 권한 상승 차단(TC-TEAM-14-S1·E1 · TC-TEAM-13-S2) · G-6 교차 팀(픽스처 2팀 4역할 + 팀 미소속 관리자) · G-7 컬럼 가드(TC-TEAM-11-S1~S5 · TC-TEAM-17-E1) · G-8 감사 실증(TC-TEAM-06 전량).
- **D-18(지표 입력 자기 조작 차단) 반영**: 잠금 컬럼 4 → **6**(TC-TEAM-11-S2·S4·S5) · 비가드 예시에서 기간 제거(TC-TEAM-11-N2) · 팀장 경로 무회귀(TC-TEAM-11-N4) · 타인 배정 개인 태스크 부재(TC-TEAM-09-E3·X1) · 개인 태스크 가드 미발화 전제 복원(TC-TEAM-11-N3). 기간 조정 RPC의 거부는 [15](./15_tc_board_tasks.md) TC-BOARD-11-S1 소관이다.
- **AC 연결**: AC-09(타 계정·타 팀 조회 불가 + **팀장 계정으로도 팀원 메모에 도달하는 경로가 없음** — TC-TEAM-02-S1~S5 · TC-TEAM-05-S2).
- **잔여 위험 연결**: R-3(TC-TEAM-06-X1 — 한계 등재) · R-13(TC-TEAM-02-N3 — 수용된 노출) · R-14(TC-TEAM-02-N2·TC-TEAM-05-N2 — is_my_member 단일 지점) · R-15(TC-TEAM-17-X1).
- **미팅 요구 11(타임시트 달력)**: TC-TEAM-16-N1~N3이 달력 UI·미리보기·내보내기를 덮는다.

## 관련 문서

- 효율 함수 3계층·타인 조회 검증 → [17_tc_efficiency.md](./17_tc_efficiency.md)
- 타인 태스크 투입 내역(member_task_entries) → [15_tc_board_tasks.md](./15_tc_board_tasks.md) F-TASK-02
- 기록 소유자 격리 원천 → [12_tc_worklog.md](./12_tc_worklog.md)
- 관리자 계정 발급·비활성화·인수인계 → [10_tc_auth_onboarding.md](./10_tc_auth_onboarding.md)
- 피열람 이력 조회 화면 → [18_tc_settings.md](./18_tc_settings.md) F-SET-11
- 검증 SQL(DATA-TEAM-*) → [02_backend_testing.md](./02_backend_testing.md)
- 불변식(CT-TEAM-* · CT-SNAP-* · CT-FK-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
