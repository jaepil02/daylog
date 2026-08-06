# 추적성 매트릭스 — 기능ID → 화면코드 (02_traceability)

> **대상**: DayLog 16개 문서 도메인 211개 기능ID → 화면코드 매핑(미매핑 0)
> **작성일**: 2026-07-25
> **개정일**: 2026-08-06 — 버그리포트 도메인 등재: **F-BUG 8종**(BUG-MAIN 신설) · **F-TEAM-19**(ADMIN-MANAGERS 신설) · **F-BOARD-29**(허브 팀 필터 — 3뷰). 기능 201 → **211** · 화면 26 → **28본** · 파생 집계 234 → **247**
> **개정일**: 2026-08-02(4차) — Phase 3-W2 등재: **F-CHK 3종**(PROJ-CHECKLIST 신설) · F-PMB-08(투입 정보 변경) · F-NTF-13(크론형 알림) · F-PRJ-05·06 개정(재개·보관 해제). 기능 196 → **201** · 화면 25 → **26본** · 파생 집계 229 → **234**
> **개정일**: 2026-08-02(3차) — Phase 3-W1 등재: F-LOG-20(항목 프로젝트 귀속) · F-PMB-07(공수 실적·가동률) 신설 · **F-MS-06이 (서버)에서 화면 표면으로 이동**(태스크 생성·상세 마일스톤 셀렉트). 기능 194 → **196** · 파생 집계 221 → **229**
> **개정일**: 2026-08-02(2차) — 산출물·마일스톤 도메인(D-31 Phase 2) 등재: 기능 177 → **194**(F-DOC 11 · F-MS 6) · 화면 23 → **25본**(PROJ-DOCS · PROJ-MILESTONE) · 화면별 담은 기능 수 파생 집계 재계수(205 → **221**)
> **개정일**: 2026-08-02 — 프로젝트 도메인(D-30 Phase 1) 등재: 기능 161 → **177**(F-PRJ 10 · F-PMB 6) · 화면 20 → **23본**(PROJ 3) · 화면별 담은 기능 수 파생 집계 재계수(183 → **205**, SET-MAIN 15 → 14 정정 포함)
> **개정일**: 2026-08-01 — 기능 재채번(152 → 161)·화면 인벤토리 20본 전환에 맞춰 **전면 재작성**. 폐지된 화면코드(WEEK-HEATMAP·BOARD-TODO·ADMIN-TEAMS)를 걷어내고 NOTIF-LIST를 등재하며, 화면별 담은 기능 수 파생 집계를 다시 셈
> **원천**: [../02_features/README.md](../02_features/README.md)(211기능 채번 정본) · [README.md](./README.md)(화면 인벤토리 28본) · [01_standards.md](./01_standards.md)(접근권한·요소 규약) · 03~17 도메인 화면 명세 · .omc/handoffs/asbuilt/feature_renumber_20260801.md(구 ID → 신 ID 매핑)

> **이 문서의 지위**: **파생 표**다. 기능 측 정본은 [../02_features](../02_features/README.md)이고 화면 측 근거는 각 도메인 파일의 담은 기능ID다. 세 쪽이 어긋나면 02_features(기능)와 03~17(화면)가 우선하며 이 표를 근거로 기능·화면을 바꾸지 않는다.

**보장 조건**: 211개 기능ID 전부가 ≥ 1개 화면코드 또는 (서버)·(전역)·(크론)에 매핑된다(미매핑 0건).

---

## 표기

| 표기 | 뜻 |
|------|-----|
| 화면코드 | 그 화면에 사용자가 보거나 조작하는 표면이 있다 |
| (서버) | 전용 UI 없는 서버·DB 계층 처리·구현 규약. 화면은 결과만 소비한다 |
| (전역) | 특정 화면에 귀속되지 않고 전 인증 화면의 앱 셸·규약으로 적용된다 |
| (크론) | 정기 작업이 수행하며 화면 표면이 없다. 설정 토글·이력 조회는 별도 기능ID가 담는다 |
| 병기 | 서버·크론이 강제·수행하지만 화면에 발현이 있는 기능. 화면코드와 함께 적는다 |
| (소비) | 그 화면이 결과·규약을 소비하지만 자체 표면은 아니다. 화면별 기능 수 집계에는 넣지 않는다 |

**화면코드는 28본**이다 — 라우트 25 + 비라우트 3(QUICK-MODAL·TASK-DETAIL·TEAM-MEMBER). 정본은 [README.md](./README.md)다. 구 인벤토리의 **WEEK-HEATMAP·BOARD-TODO·ADMIN-TEAMS 3본은 화면으로 존재하지 않는다** — 주간 히트맵은 LOG-DAY의 뷰 토글로 흡수됐고, 할 일 뷰와 전사 팀 관리 화면은 라우트 자체가 없다.

**집계**: 화면 표면이 있는 기능 **199**개, 화면 표면이 없는 기능 **12**개((전역) 10 · (서버) 1 · (서버·크론) 1). 199 + 12 = **211**. 2026-08-06 신설 10기능(F-BUG 8 · F-TEAM-19 · F-BOARD-29)은 전부 화면 표면을 갖는다. F-MS-06은 2026-08-02 Phase 3-W1에서 화면 표면(태스크 생성·상세의 마일스톤 셀렉트)을 얻어 (서버) 단독에서 빠졌고, Phase 3-W2의 5기능(F-CHK 3 · F-PMB-08 · F-NTF-13)은 전부 화면 표면을 갖는다.

**접두사별 건수**: AUTH 10 · ONB 5 · DASH 5 · LOG 20 · QUICK 7 · WEEK 7 · BOARD **29** · TASK 10 · AI 9 · EFF 8 · SET 8 · MAIL 6 · CMN 9 · TEAM **19** · NTF 13 · PRJ 10 · PMB 8 · DOC 11 · MS 6 · CHK 3 · **BUG 8** = **211**.

---

## 01. 인증·계정 발급·온보딩 (AUTH 10 · ONB 5)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-AUTH-01 | 이메일·비밀번호 로그인(서버 라우트 경유·세션 쿠키) | AUTH-LOGIN |
| F-AUTH-02 | 로그인 실패 단일 응답 — 계정 열거 방지 | AUTH-LOGIN · (서버) |
| F-AUTH-03 | 로그인 후 목적지 분기·redirectTo 보존 | AUTH-LOGIN |
| F-AUTH-04 | 비밀번호 재설정 요청(60초 쿨다운) | AUTH-FORGOT · AUTH-LOGIN(진입점) |
| F-AUTH-05 | 복구 링크로 새 비밀번호 설정·무효 링크 안내 | AUTH-RESET |
| F-AUTH-06 | 초대 링크 세션 수립·발급 정보 확인 | AUTH-INVITE |
| F-AUTH-07 | 초대 수락 — 비밀번호 설정하고 시작 | AUTH-INVITE |
| F-AUTH-08 | 메일 링크 복구 안전망(해시 토큰·쿼리 파라미터 이중) | AUTH-LOGIN · AUTH-INVITE · AUTH-RESET · (서버) |
| F-AUTH-09 | 라우트 접근 가드 — 인증·온보딩·역할(proxy fail-closed) | **(서버)** |
| F-AUTH-10 | 로그아웃(전역 네비·캐시 무효화) | **(전역)** |
| F-ONB-01 | 온보딩 3단계 마법사 | ONB-SETUP |
| F-ONB-02 | 계정 확인 — 표시명 수정·팀/역할 읽기 전용 | ONB-SETUP |
| F-ONB-03 | 근무 시간·시간대 설정(10분 단위·기본 카테고리 미리보기) | ONB-SETUP |
| F-ONB-04 | 열람 범위 고지 열람·수락 게이트(UI+RPC 이중) | ONB-SETUP · SET-MAIN(같은 문안 모듈) |
| F-ONB-05 | 온보딩 완료 원자 반영(알림 발화·계정 전환 링크) | ONB-SETUP · (서버) |

---

## 02. 대시보드 (DASH 5)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-DASH-01 | 대시보드 홈 — 당일 고정 4위젯·무스크롤 레이아웃 | DASH-HOME |
| F-DASH-02 | 당일 기록률 카드(주말 안내 포함) | DASH-HOME |
| F-DASH-03 | 카테고리 분포 도넛(툴팁·범례·빈 상태 CTA) | DASH-HOME |
| F-DASH-04 | 미기록 시간대 카드(상한 6·타임테이블 딥링크) | DASH-HOME · LOG-DAY(딥링크 대상) |
| F-DASH-05 | 진행 중 태스크 위젯(RLS 가시 범위·제자리 상세) | DASH-HOME · TASK-DETAIL |

---

## 03. 업무기록 (LOG 20)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-LOG-01 | 타임테이블 화면·날짜 내비게이션 | LOG-DAY |
| F-LOG-02 | 일·주 합계 및 안내 표시 | LOG-DAY |
| F-LOG-03 | 빈 슬롯 기록 작성·기존 블록 편집 진입 | LOG-DAY |
| F-LOG-04 | 연속 동일 기록 블록 병합 표시 | LOG-DAY |
| F-LOG-05 | 범위 선택 일괄 입력(드래그·버튼·Shift) | LOG-DAY |
| F-LOG-06 | 슬롯 편집 — 카테고리·메모·태스크 연결 | LOG-DAY |
| F-LOG-07 | 슬롯 편집 중 새 태스크 인라인 생성·연결 | LOG-DAY |
| F-LOG-08 | 동시 진행 다중 항목(상한 없음) | LOG-DAY |
| F-LOG-09 | 직전 기록 복사 | LOG-DAY |
| F-LOG-10 | 저장·삭제(단일/범위 분기·보관 카테고리 낙하) | LOG-DAY |
| F-LOG-11 | 건너뜀 슬롯 표시·해제·재기록(생성 경로 없음) | LOG-DAY · QUICK-MODAL(생성 경로) |
| F-LOG-12 | 24시간 확장 구간 | LOG-DAY |
| F-LOG-13 | 현재 시각 라인·근무 window 톤다운·제외/주말 표시 | LOG-DAY |
| F-LOG-14 | 동시 진행 시각 표현·블록 툴팁 | LOG-DAY |
| F-LOG-15 | ?slot= 딥링크 자동 편집·스크롤 | LOG-DAY · DASH-HOME(진입점) |
| F-LOG-16 | 휴가 등록·변경·취소 | LOG-DAY |
| F-LOG-17 | 휴가·공휴일 슬롯 차단·표시 | LOG-DAY |
| F-LOG-18 | 자율출근 일별 근무시간 설정(10분 단위 셀렉트) | LOG-DAY |
| F-LOG-19 | 기록 저장 데이터 계약(전량 교체·낙관 패치·선검증) | LOG-DAY · QUICK-MODAL · (서버) |
| F-LOG-20 | 항목 프로젝트 귀속(D6 스냅샷 · 직접 지정·자동 상속) | LOG-DAY · QUICK-MODAL · (서버) |

---

## 04. 빠른기록 (QUICK 7)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-QUICK-01 | 전역 FAB 수동 빠른 기록(자동 루프 없음) | QUICK-MODAL |
| F-QUICK-02 | 기존 기록 프리필·대표 항목 편집 | QUICK-MODAL |
| F-QUICK-03 | 카테고리 선택·숫자키 1~9·메모·Enter 저장 | QUICK-MODAL |
| F-QUICK-04 | 최근 메모 칩(상위 5) | QUICK-MODAL |
| F-QUICK-05 | 직전 기록 이어가기 | QUICK-MODAL |
| F-QUICK-06 | 건너뛰기 — 슬롯 건너뜀 영속(앱 유일 생성 경로) | QUICK-MODAL · LOG-DAY(상태 표시·해제) |
| F-QUICK-07 | 닫기·중복 실행 방지·자정 경계 갱신 | QUICK-MODAL |

---

## 05. 주간 (WEEK 7)

WEEK 7종은 전부 **LOG-DAY 화면의 히트맵 뷰**에 속한다 — 구 WEEK-HEATMAP 화면코드는 폐지됐고 라우트는 리다이렉트 스텁으로만 남는다. 뷰 상세의 서술 정본은 [07_weekly.md](./07_weekly.md)다.

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-WEEK-01 | 타임라인/히트맵 뷰 전환(선호 영속·구 라우트 리다이렉트) | LOG-DAY |
| F-WEEK-02 | 히트맵 격자·주간 기록률·총 기록(지난주 대비) | LOG-DAY |
| F-WEEK-03 | 주간 인사이트(가장 바쁜 날·골든아워) | LOG-DAY |
| F-WEEK-04 | 카테고리 범례·다중 필터(셀 디밍) | LOG-DAY |
| F-WEEK-05 | 셀 클릭 제자리 편집·요일 헤더 타임라인 진입 | LOG-DAY |
| F-WEEK-06 | 크로스헤어·리치 툴팁·연속 연결·밀도 바·합계 푸터 | LOG-DAY |
| F-WEEK-07 | 24시간 확장·오늘 강조·톤다운·빈 상태 | LOG-DAY |

---

## 06. 보드·태스크 (BOARD 29 · TASK 10)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-BOARD-01 | 업무 허브 3탭·경로별 헤더(URL=탭 상태) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-02 | 태스크 생성(리더/admin 게이트·마감 날짜+시) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-03 | 담당자 필터 칩(리더 — 3뷰 동시 적용) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-BOARD-04 | 제자리 태스크 상세 열기(?task= 정본) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL · DASH-HOME · EFF-STATS |
| F-BOARD-05 | 팀 태스크·의존 링크 실시간 동기화 | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · (서버) |
| F-BOARD-06 | 칸반 4열 보드·상태별 개수 배지 | BOARD-KANBAN |
| F-BOARD-07 | 카드 드래그 상태·순서 변경(move_task 낙관·롤백) | BOARD-KANBAN |
| F-BOARD-08 | 카드 상세 열기·컨텍스트 메뉴 | BOARD-KANBAN |
| F-BOARD-09 | 카드 메타 표시(우선순위·마감·투입·첨부·이슈) | BOARD-KANBAN |
| F-BOARD-10 | 컬럼 인라인 빠른 추가 | BOARD-KANBAN |
| F-BOARD-11 | 태스크 삭제(확인·기록 보존·부속 CASCADE) | BOARD-KANBAN · TASK-DETAIL |
| F-BOARD-12 | 칸반 로딩·필터 빈 상태 | BOARD-KANBAN |
| F-BOARD-13 | 간트 편집 권한 게이트(리더·관리자·전역 판정) | BOARD-GANTT · (서버) |
| F-BOARD-14 | 간트 시간축 제어(줌 4단계·Ctrl+휠·오늘·전체 보기) | BOARD-GANTT |
| F-BOARD-15 | 간트 그리드 5열·인라인 편집 | BOARD-GANTT |
| F-BOARD-16 | 간트 바 드래그·리사이즈 기간 조정(마감 시각 보존) | BOARD-GANTT |
| F-BOARD-17 | 간트 의존 링크 생성·타입 변경·삭제(task_links) | BOARD-GANTT |
| F-BOARD-18 | 간트 링크 가드 3+3종·강제 재적용 롤백 | BOARD-GANTT · (서버) |
| F-BOARD-19 | 간트 실행 취소·다시 실행(30단계) | BOARD-GANTT |
| F-BOARD-20 | 간트 담당자별 그룹핑·리소스 부하 뷰 | BOARD-GANTT |
| F-BOARD-21 | 간트 시각 표현(오늘 마커·비근무일 음영·마감 초과·툴팁) | BOARD-GANTT |
| F-BOARD-22 | 간트 묶음 행 롤업(합집합 기간·자식 완료 비율) | BOARD-GANTT |
| F-BOARD-23 | 간트 빈 상태 2종·스켈레톤·역할별 하단 안내 | BOARD-GANTT |
| F-BOARD-24 | WBS 계층 트리 표·자동 코드·접기/펼치기(7열) | BOARD-WBS |
| F-BOARD-25 | WBS 인라인 편집(제목·담당·난이도·상태·기간+시) | BOARD-WBS |
| F-BOARD-26 | WBS 하위 추가·승격·강등(3단계 상한) | BOARD-WBS |
| F-BOARD-27 | WBS 롤업 요약·필터 조상 유지·상세 진입·빈 상태 | BOARD-WBS |
| F-BOARD-28 | 태스크 메타 잠금 11컬럼의 화면 선반영(팀원=상태 전용) | TASK-DETAIL · BOARD-WBS · BOARD-GANTT · (서버) |
| F-BOARD-29 | 보드 허브 팀 필터(전원 · 3뷰 공유) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-TASK-01 | 태스크 상세 다이얼로그(5탭·3상태·상하위 전환 칩) | TASK-DETAIL |
| F-TASK-02 | 상태 인라인 변경(전원 — 팀원의 유일한 편집 축) | TASK-DETAIL |
| F-TASK-03 | 리더·admin 전용 필드 편집·잠금 | TASK-DETAIL |
| F-TASK-04 | 이슈 승격 체인(파생) 시각화 | TASK-DETAIL |
| F-TASK-05 | 투입 시간 배너·연결 기록 목록(본인 기록 한정) | TASK-DETAIL |
| F-TASK-06 | 이슈 보고·목록(미해결 우선·배지·빈 상태 분기) | TASK-DETAIL |
| F-TASK-07 | 이슈 해결 처리(처리 내용 1회 기록·재오픈 불가) | TASK-DETAIL |
| F-TASK-08 | 이슈 → 태스크 승격(자동 해결 없음) | TASK-DETAIL |
| F-TASK-09 | 태스크 댓글(평면·수정/삭제 불가·이슈 논의 표식) | TASK-DETAIL |
| F-TASK-10 | 태스크 첨부(업로드 검증·60초 서명 URL·삭제) | TASK-DETAIL |

---

## 07. AI요약 (AI 9)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-AI-01 | 기간 탭(오늘/이번 주/지난 주)·범위 표기 | AI-SUMMARY |
| F-AI-02 | 요약 생성(캐시 히트 즉시 표시·LLM 미소비) | AI-SUMMARY · (서버) |
| F-AI-03 | 재생성(force)·수정본 파기 경고 | AI-SUMMARY |
| F-AI-04 | 1일 한도 표시·서버 원자 강제 | AI-SUMMARY · (서버) |
| F-AI-05 | 무기록·생성 실패·모델 폴백 처리 | AI-SUMMARY · (서버) |
| F-AI-06 | 요약 결과 표시(헤드라인·총 시간 서버 보정·근거 펼침) | AI-SUMMARY |
| F-AI-07 | 마크다운 복사 | AI-SUMMARY |
| F-AI-08 | 요약 편집·수정본 저장·자체 마크다운 렌더 | AI-SUMMARY |
| F-AI-09 | AI 생성 고지·프롬프트 인젝션 방어·레이아웃 | AI-SUMMARY · (서버) |

---

## 08. 효율지표 (EFF 8)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-EFF-01 | 기간 프리셋 4종·커스텀 기간 검증 | EFF-STATS |
| F-EFF-02 | 대상자(팀원)·팀 선택(서버 권한 강제) | EFF-STATS · (서버) |
| F-EFF-03 | 효율 등급 카드(서버 판정·표본 부족 게이트·메타) | EFF-STATS · TEAM-MEMBER(효율 탭) |
| F-EFF-04 | 3축 성분 분해 카드(기여도·실효 가중치·재정규화) | EFF-STATS · TEAM-MEMBER(효율 탭) |
| F-EFF-05 | 일자별 점수 추이 차트(본인·팀원 공통) | EFF-STATS |
| F-EFF-06 | 카테고리·태스크 통계(본인·팀원 공통·제자리 상세) | EFF-STATS · TASK-DETAIL |
| F-EFF-07 | 팀 효율 개요(team_overview 1회·대상자 전환) | EFF-STATS |
| F-EFF-08 | 감사·프라이버시 고지·빈 상태·레이아웃 | EFF-STATS · (서버) |

---

## 09. 설정 (SET 8)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-SET-01 | 설정 화면 — 2단 배치·목차 추종·모바일 섹션 탭 | SET-MAIN |
| F-SET-02 | 프로필 저장(표시명·시간대 13종·근무시간) | SET-MAIN |
| F-SET-03 | 시각 입력 10분 단위 공통 컨트롤·검증 단일 정본 | SET-MAIN · LOG-DAY · ONB-SETUP · TEAM-MAIN(팀원 프로필 수정) |
| F-SET-04 | 슬롯 리마인더 알림 설정(전역 스누즈 없음) | SET-MAIN |
| F-SET-05 | 카테고리 관리(admin — 목록·추가·이름·색·순서·보관) | SET-MAIN |
| F-SET-06 | 열람 범위 고지 상시 노출(닫기 없음) | SET-MAIN · ONB-SETUP(같은 문안 모듈) |
| F-SET-07 | 회사 근무 정책 편집(admin) | SET-MAIN |
| F-SET-08 | 관리자 전용 섹션 게이트·로딩 스켈레톤 | SET-MAIN |

---

## 10. 메일 (MAIL 6)

메일은 별도 화면코드를 두지 않는다 — 설정 화면(SET-MAIN)의 메일 리포트 섹션이 유일한 표면이다.

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-MAIL-01 | 수신 마스터·하위 토글 종속(강제 동반 off) | SET-MAIN |
| F-MAIL-02 | 지금 보내기(온디맨드 발송) | SET-MAIN |
| F-MAIL-03 | 발송 상한 표시·차단 4종 | SET-MAIN · (서버) |
| F-MAIL-04 | 최근 발송 이력 5건 | SET-MAIN |
| F-MAIL-05 | 발송 실패 기록·표시 | SET-MAIN · (서버) |
| F-MAIL-06 | 일일 리포트 내용 구성(수신자 본인 고정) | **(서버)** · **(크론)** |

---

## 11. 공통 (CMN 9)

CMN 9종은 전 인증 화면 횡단 규약이라 화면코드를 갖지 않는다. 규격 정본은 [01_standards.md](./01_standards.md)이고 각 화면 명세의 레이아웃·스크롤·모바일 절과 상태 처리 표가 그 적용을 담는다 — 규격 없는 미매핑이 아니다.

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-CMN-01 | 앱 전역 문서·폰트 셀프호스팅·프로바이더·로딩 게이트 | **(전역)** |
| F-CMN-02 | 앱 셸(사이드바/앱바·무스크롤 원칙·폭 제한 금지) | **(전역)** · 01_standards §3 |
| F-CMN-03 | 사이드바 3섹션 네비·역할 노출·접기 영속 | **(전역)** · 01_standards §4 |
| F-CMN-04 | 모바일 내비 드로어·앱바 벨 | **(전역)** · 01_standards §4 |
| F-CMN-05 | 페이지 헤더·404 화면 | **(전역)** |
| F-CMN-06 | 전역 토스트(3종·액션·apiError 규약) | **(전역)** |
| F-CMN-07 | 공통 UI 프리미티브(다이얼로그·메뉴·시각 셀렉트·빈 상태·로딩) | **(전역)** · 01_standards §1-5 |
| F-CMN-08 | 반응형 분기 정본·드래프트 동기화 | **(전역)** · 01_standards §5 |
| F-CMN-09 | 조회 캐시 정책·실시간 구독 코어(refCount) | **(전역)** · (서버) |

---

## 12. 팀·권한 (TEAM 19)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-TEAM-01 | 팀 관리 접근·관리 대상 팀 선택 | TEAM-MAIN |
| F-TEAM-02 | 팀 만들기(admin) | TEAM-MAIN |
| F-TEAM-03 | 팀원 배정(admin — 미배정자 목록·중복 정제) | TEAM-MAIN |
| F-TEAM-04 | 팀원 현황 표(관리자 11열·팀장 10열·중앙 정렬) | TEAM-MAIN |
| F-TEAM-05 | 인라인 역할 변경·팀원 프로필 수정(admin) | TEAM-MAIN |
| F-TEAM-06 | 팀원 제명(미완료 태스크 가드) | TEAM-MAIN |
| F-TEAM-07 | 팀 지표 팝업 4종(이슈·미완료·마감 초과·휴가) | TEAM-MAIN · TASK-DETAIL(이슈 행 이동) |
| F-TEAM-08 | 팀원 드릴다운(4탭·기간 피커·URL 딥링크·감사 고지) | TEAM-MEMBER |
| F-TEAM-09 | 직원 관리 접근 게이트(proxy+Route Handler 이중) | ADMIN-USERS · (서버) |
| F-TEAM-10 | 직원 목록 조회(상태 합성·필터·검색·카운트) | ADMIN-USERS |
| F-TEAM-11 | 직원 초대 발급(원자 시드·보상 삭제 · 팀장·팀원 전용) | ADMIN-USERS |
| F-TEAM-12 | 초대 재발송·취소 | ADMIN-USERS |
| F-TEAM-13 | 계정 비활성화·재활성화(자기/마지막 admin 보호) | ADMIN-USERS |
| F-TEAM-14 | 업무 일괄 인수인계(단일 트랜잭션·미리보기) | ADMIN-USERS |
| F-TEAM-15 | 타임시트 접근·팀·대상자 선택(admin 전용) | TEAM-TIMESHEET |
| F-TEAM-16 | 타임시트 달력(월 이동·드래그 기간 선택·키보드 탐색) | TEAM-TIMESHEET |
| F-TEAM-17 | 일자 상세 팝업·기간 지정·선택 요약·집계 표 | TEAM-TIMESHEET |
| F-TEAM-18 | 타임시트 조회 전용 원칙·빈 상태 | TEAM-TIMESHEET |
| **F-TEAM-19** | 관리자 계정 발급·목록(sys_admin 전용) | **ADMIN-MANAGERS** · (서버) |

---

## 13. 알림 (NTF 13)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-NTF-01 | 알림센터 화면·탭 3종(전체/미읽음/스누즈됨·건수) | NOTIF-LIST |
| F-NTF-02 | 그룹 필터 칩(서버측 kind 필터) | NOTIF-LIST |
| F-NTF-03 | 무스크롤 쪽 나눔(가용 높이 실측 행수·위치 보존) | NOTIF-LIST |
| F-NTF-04 | 알림 행 열기(읽음 처리 + 상세 팝업)·토글·모두 읽음 | NOTIF-LIST |
| F-NTF-05 | 알림 상세 다이얼로그·연결 화면 바로가기 | NOTIF-LIST |
| F-NTF-06 | 알림별 스누즈 4종 프리셋·해제 | NOTIF-LIST |
| F-NTF-07 | 알림 삭제(즉시 hard delete·문면 고지) | NOTIF-LIST |
| F-NTF-08 | 알림 행 표시·상대 시각(수신자 tz·1분 tick) | NOTIF-LIST |
| F-NTF-09 | 실시간 도착·자동 갱신·도착 토스트("보기") | NOTIF-LIST · (전역) |
| F-NTF-10 | 미읽음 배지(네비·앱바 — 99+·0 미표시) | NOTIF-LIST · (전역) |
| F-NTF-11 | 이벤트 알림 수신 29종(억제·코얼레싱·익명화 라벨) | NOTIF-LIST · (서버) |
| F-NTF-12 | 빈 상태 4종·로딩·연타 잠금·메뉴 방향 전환 | NOTIF-LIST |
| F-NTF-13 | 크론형 알림 4종(마감 임박·팀 다이제스트·초대 만료·발송 실패) | NOTIF-LIST · (서버·크론) |

---

## 14. 프로젝트 (PRJ 10 · PMB 8)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-PRJ-01 | 프로젝트 목록(상태 필터 5칩·쪽 나눔·건수 표기) | PROJ-LIST |
| F-PRJ-02 | 프로젝트 등록(admin · 코드 원자 채번) | PROJ-LIST |
| F-PRJ-03 | 프로젝트 개요(기간 게이지·역할별 인원·부분 실패 격리) | PROJ-DETAIL |
| F-PRJ-04 | 프로젝트 정보 수정(PM·admin — 잠금 컬럼 분리) | PROJ-DETAIL |
| F-PRJ-05 | 상태 전환 4상태·CLOSED 재개(admin) | PROJ-DETAIL |
| F-PRJ-06 | 보관·보관 해제(admin · soft delete · 제자리 확인) | PROJ-DETAIL |
| F-PRJ-07 | 열람 범위 3축(투입자·관리자·팀장 읽기) | PROJ-LIST · PROJ-DETAIL · (서버) |
| F-PRJ-08 | 태스크 프로젝트 귀속(생성·상세 편집·잠금 10번째 컬럼) | TASK-DETAIL · BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · (서버) |
| F-PRJ-09 | 보드 허브 프로젝트 필터(전체·미배정·프로젝트별) | BOARD-KANBAN · BOARD-GANTT · BOARD-WBS |
| F-PRJ-10 | 프로젝트 경계 링크 가드(교체된 경계·변경 차단) | BOARD-GANTT · (서버) |
| F-PMB-01 | 투입 인력 표(5열·정렬·쪽 나눔·철수 이력) | PROJ-MEMBERS |
| F-PMB-02 | 인력 투입·재투입(PM·admin) | PROJ-MEMBERS |
| F-PMB-03 | 철수(left_at·행 인라인 확인·PM 고정) | PROJ-MEMBERS |
| F-PMB-04 | 과투입 경고(교차 프로젝트 합계) | PROJ-MEMBERS |
| F-PMB-05 | 투입·철수 알림 2종(대상자 + 관리자 감시) | NOTIF-LIST · (서버) |
| F-PMB-06 | 퇴사자 프로젝트 투입 이관·PM 승계 | ADMIN-USERS · (서버) |
| F-PMB-07 | 공수 실적·가동률 표시(project_workload) | PROJ-MEMBERS · PROJ-DETAIL · (서버) |
| F-PMB-08 | 활성 멤버 투입 정보 변경(역할·투입률 · PM 역할 잠금) | PROJ-MEMBERS |

**PROJ-MEMBERS는 F-PMB 6종을 담는다**(01~04 + 07 실적 열 + 08 투입 정보 변경) — 투입·철수 알림(F-PMB-05)의 표면은 알림센터이고 인수인계(F-PMB-06)의 표면은 직원 관리다. 프로젝트 화면에서 알림을 확인하거나 인수인계를 실행하는 경로는 없다.

---

## 15. 산출물·마일스톤·체크리스트 (DOC 11 · MS 6 · CHK 3)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-DOC-01 | 산출물 목록(6열 표·2축 칩 필터·건수 표기·쪽 나눔) | PROJ-DOCS |
| F-DOC-02 | 산출물 등록(문서번호 원자 채번 · 승인 필요·납품 대상 2축) | PROJ-DOCS |
| F-DOC-03 | 버전 이력 제자리 확장(행 아코디언 · 무스크롤 2단) | PROJ-DOCS |
| F-DOC-04 | 버전 업로드(Storage 선행 → RPC · 경미/중대 채번 · 변경 사유 필수) | PROJ-DOCS |
| F-DOC-05 | 검토 요청(DRAFT → IN_REVIEW · 업로더 본인) | PROJ-DOCS · (서버) |
| F-DOC-06 | 승인·반려(PM·PL·admin · 반려 사유 필수 · 행 인라인 입력) | PROJ-DOCS · (서버) |
| F-DOC-07 | 정본 포인터 자동 갱신(승인=정본 · 구본 OBSOLETE) | PROJ-DOCS · (서버) |
| F-DOC-08 | 다운로드·반출 감사(감사 선기록 → 60초 서명 URL) | PROJ-DOCS · (서버) |
| F-DOC-09 | 문서 속성 수정(PM·admin · 번호·분류·정본 잠금) | PROJ-DOCS |
| F-DOC-10 | 문서 폐기(soft delete · 제자리 확인) | PROJ-DOCS |
| F-DOC-11 | 산출물 알림 3종(검토 요청·승인·반려) | NOTIF-LIST · (서버) |
| F-MS-01 | 마일스톤 목록·납기 표기(단계·진척 5열 + 관리 열·요약 줄) | PROJ-MILESTONE |
| F-MS-02 | 마일스톤 추가·수정(PM·PL·admin · 단계 6종 · 납기) | PROJ-MILESTONE |
| F-MS-03 | 완료 전환(스위치 · 확인 단계 없음) | PROJ-MILESTONE |
| F-MS-04 | 마일스톤 삭제(행 인라인 확인 · 연결 태스크 SET NULL) | PROJ-MILESTONE |
| F-MS-05 | 연결 태스크 진척 집계 | PROJ-MILESTONE |
| F-MS-06 | 태스크 연결 축(마일스톤 셀렉트 · 프로젝트 일치 가드 · 잠금 11번째 컬럼) | TASK-DETAIL · BOARD-KANBAN · BOARD-GANTT · BOARD-WBS(생성 다이얼로그) · (서버) |
| F-CHK-01 | 체크리스트 표·완료 판정·요약(파생 판정 · 배지 3종) | PROJ-CHECKLIST |
| F-CHK-02 | 항목 관리(추가·수정·삭제 — PM·PL·admin) | PROJ-CHECKLIST |
| F-CHK-03 | 문서 연결 = 체크(행 인라인 셀렉트 · 교차 프로젝트 가드) | PROJ-CHECKLIST · (서버) |

**F-MS-06의 표면은 2026-08-02 Phase 3-W1이 붙였다** — 태스크 생성 다이얼로그(3뷰 공유)와 상세 정보 탭의 마일스톤 셀렉트다(프로젝트 선택 시에만 노출 · 프로젝트 변경 시 원자적으로 비움). F-DOC-11의 수신 표면은 알림센터다(F-PMB-05 선례). **F-CHK 3종은 전부 PROJ-CHECKLIST 단독**이며 F-CHK-03만 서버 가드(checklist_document_guard)가 병기된다.

---

## 16. 버그리포트 (BUG 8)

| 기능ID | 기능명 | 화면코드 |
|--------|--------|----------|
| F-BUG-01 | 리포트 목록(스코프 세그먼트·상태 필터·5상태 분기·쪽 나눔) | BUG-MAIN |
| F-BUG-02 | 버그 제보 작성(내용 1~4000자·첨부 최대 5·전원) | BUG-MAIN |
| F-BUG-03 | 작성 임시저장 2계층(메모리 스토어 + 명시 localStorage) | BUG-MAIN |
| F-BUG-04 | 리포트 상세(URL 딥링크·줄 단위 쪽 나눔·단일 오버레이) | BUG-MAIN |
| F-BUG-05 | 본인 수정·삭제(대기중 한정·내용만) | BUG-MAIN |
| F-BUG-06 | sys_admin 상태 전이(전이 액션 버튼·해결 내역·해결 해제) | BUG-MAIN · (서버) |
| F-BUG-07 | 첨부 업로드·삭제·다운로드(bug-files·60초 서명 URL) | BUG-MAIN |
| F-BUG-08 | 버그리포트 알림 3종(접수·해결·상태 변경) | BUG-MAIN(딥링크 대상) · NOTIF-LIST(수신) · (서버) |

**F-BUG 8종은 전부 BUG-MAIN 단독 표면**이고 알림 1종만 알림센터에 수신 표면을 함께 갖는다(F-DOC-11·F-PMB-05 선례). 상태 전이·알림 발화의 서버 경로(definer RPC·트리거)는 화면 수에 세지 않는다.

---

## 화면 표면이 없는 기능 13건

| 기능ID | 기능명 | 구분 | 사유 |
|--------|--------|:----:|------|
| F-AUTH-09 | 라우트 접근 가드(proxy fail-closed) | (서버) | proxy가 요청 단계에서 판정한다. 결과는 리다이렉트로 나타날 뿐 자체 UI가 없다 |
| F-AUTH-10 | 로그아웃(전역 네비·캐시 무효화) | (전역) | 앱 셸(사이드바·모바일 드로어) 하단 요소이며 특정 화면에 귀속되지 않는다 |
| F-MAIL-06 | 일일 리포트 내용 구성 | (서버)·(크론) | 산출물이 메일 본문이라 화면 표면이 없다. 수신 토글은 F-MAIL-01, 결과 확인은 F-MAIL-04 |
| F-CMN-01 | 앱 전역 문서·프로바이더·로딩 게이트 | (전역) | 루트 레이아웃 규약 |
| F-CMN-02 | 앱 셸·무스크롤 원칙 | (전역) | 전 인증 화면 공통 골격 |
| F-CMN-03 | 사이드바 3섹션 네비·역할 노출 | (전역) | 전 인증 화면 공통 네비 |
| F-CMN-04 | 모바일 내비 드로어·앱바 벨 | (전역) | 전 인증 화면 공통 네비(모바일) |
| F-CMN-05 | 페이지 헤더·404 화면 | (전역) | 전 화면 공용 헤더 컴포넌트와 프레임워크 폴백 |
| F-CMN-06 | 전역 토스트 | (전역) | 전 화면 통지 채널 |
| F-CMN-07 | 공통 UI 프리미티브 | (전역) | 전 화면이 조립해 쓰는 요소 세트 |
| F-CMN-08 | 반응형 분기 정본·드래프트 동기화 | (전역) | 전 화면 반응형·편집 상태 규약 |
| F-CMN-09 | 조회 캐시 정책·실시간 구독 코어 | (전역) | 전 화면 데이터 계층 규약 |

(전역) 10건은 [01_standards.md](./01_standards.md)가 규격 정본이며 각 화면 명세가 그 적용을 담는다.

---

## 화면별 담은 기능 수 (파생 집계)

| 화면코드 | 담은 기능 수 | 화면코드 | 담은 기능 수 |
|----------|:-----------:|----------|:-----------:|
| AUTH-LOGIN | 5 | AI-SUMMARY | 9 |
| AUTH-INVITE | 3 | EFF-STATS | 9 |
| AUTH-FORGOT | 1 | SET-MAIN | 14 |
| AUTH-RESET | 2 | TEAM-MAIN | 8 |
| ONB-SETUP | 7 | TEAM-MEMBER | 3 |
| DASH-HOME | 7 | TEAM-TIMESHEET | 4 |
| LOG-DAY | 30 | NOTIF-LIST | **16** |
| QUICK-MODAL | 10 | ADMIN-USERS | 7 |
| BOARD-KANBAN | **16** | BOARD-GANTT | **22** |
| BOARD-WBS | **14** | TASK-DETAIL | 18 |
| PROJ-LIST | 3 | PROJ-DETAIL | 6 |
| PROJ-MEMBERS | 6 | PROJ-DOCS | 10 |
| PROJ-MILESTONE | 5 | PROJ-CHECKLIST | 3 |
| **BUG-MAIN** | **8** | **ADMIN-MANAGERS** | **1** |

- 수치는 위 도메인별 표의 화면코드 열을 화면 기준으로 다시 센 값이며 (진입점)·(상태 표시)·(같은 문안 모듈) 등 병기분을 포함한다. **(서버)·(전역)·(크론)과 (소비) 표기는 세지 않는다.**
- 한 기능이 여러 화면에 표면을 가지면 각 화면에서 함께 센다. 그래서 합계 **247**은 211을 넘는다 — 이 표는 화면 기준 중복 집계이고 기능 기준 유일 집계는 위 도메인별 표다.
- **SET-MAIN을 15에서 14로 정정했다** — 아래 불릿(F-SET-01~08 + F-MAIL-01~05 + F-ONB-04 = 14)이 맞고 표 값이 1 많았다. 2026-08-02 재계수에서 바로잡았다.
- **2026-08-02 증분(Phase 1)**: 신규 3화면 12(PROJ-LIST 3 · PROJ-DETAIL 5 · PROJ-MEMBERS 4) + 기존 화면 10(BOARD-KANBAN +2 · BOARD-GANTT +3 · BOARD-WBS +2 · TASK-DETAIL +1 · NOTIF-LIST +1 · ADMIN-USERS +1) = **22**. 183 − 1(SET-MAIN 정정) + 22 = **205**.
- **2026-08-02 증분(Phase 2)**: 신규 2화면 15(PROJ-DOCS 10 — F-DOC-01~10 · PROJ-MILESTONE 5 — F-MS-01~05) + NOTIF-LIST +1(F-DOC-11 수신 표면 · 14가 된다) = **16**. 205 + 16 = **221**.
- **2026-08-02 증분(Phase 3-W1)**: F-LOG-20(+2 — LOG-DAY·QUICK-MODAL) · F-PMB-07(+2 — PROJ-MEMBERS·PROJ-DETAIL) · F-MS-06 표면 편입(+4 — TASK-DETAIL·3뷰 생성) = **8**. 221 + 8 = **229**.
- **2026-08-02 증분(Phase 3-W2)**: 신규 1화면 3(PROJ-CHECKLIST — F-CHK-01·02·03) + PROJ-MEMBERS +1(F-PMB-08 · 6이 된다) + NOTIF-LIST +1(F-NTF-13 · 15가 된다) = **5**. 229 + 5 = **234**. F-PRJ-05·06은 기존 기능의 개정이라 표면 수가 늘지 않는다.
- **2026-08-06 증분(버그리포트 축)**: 신규 2화면 9(BUG-MAIN 8 — F-BUG-01~08 · ADMIN-MANAGERS 1 — F-TEAM-19) + NOTIF-LIST +1(F-BUG-08 수신 표면 · 16이 된다) + 허브 3뷰 +3(F-BOARD-29 — BOARD-KANBAN 16 · BOARD-GANTT 22 · BOARD-WBS 14) = **13**. 234 + 13 = **247**. F-TEAM-11의 admin 부여 폐지와 표시명 결손 해소는 기존 기능의 개정이라 표면 수가 늘지 않는다.
- **BUG-MAIN 8**(F-BUG-01~08) — 도메인 전 기능이 한 화면에 모인다(요소 2종은 그 화면의 다이얼로그다). **ADMIN-MANAGERS 1**(F-TEAM-19)은 전 화면 중 가장 작다 — 목록·발급이 한 기능으로 닫힌다.
- **LOG-DAY 29**가 가장 크다 = 타임테이블 19종(F-LOG-01~19) + 히트맵 뷰 7종(F-WEEK-01~07) + 타 도메인 표면 3종(F-DASH-04 딥링크 대상 · F-QUICK-06 건너뜀 상태 표시·해제 · F-SET-03 일별 근무시간 입력). 뷰 토글 하나로 두 기능군이 한 화면에 들어와 있다.
- **BOARD-GANTT 22**가 화면 중 두 번째로 크다 — 허브 공통(F-BOARD-01~05) + 허브 필터 2종(**F-BOARD-29** 팀 · F-PRJ-09 프로젝트) + 간트 고유 11종(F-BOARD-13~23) + 횡단(F-BOARD-28) + 프로젝트 축(F-PRJ-08·10)이 겹친다. 구 인벤토리의 4에서 크게 는 것은 dhtmlx 전환으로 간트 고유 기능 7종이 신설됐기 때문이다. **세부 구성의 정본은 [08_board_tasks.md](./08_board_tasks.md)의 담은 기능ID 줄**이며 이 숫자는 그것을 화면 기준으로 다시 센 파생값이다. 구 인벤토리의 4에서 크게 는 것은 dhtmlx 전환으로 간트 고유 기능 7종이 신설됐기 때문이다.
- **TASK-DETAIL 17** = F-TASK-01~10 + F-BOARD-04·11·28 + F-DASH-05 + F-EFF-06 + F-TEAM-07 + **F-PRJ-08**(정보 탭의 프로젝트 필드). 제자리 패널이라 여러 화면에서 열리며 그 진입 기능들이 함께 잡힌다.
- **SET-MAIN 14** = F-SET-01~08 + F-MAIL-01~05 + F-ONB-04(같은 고지 문안 모듈). 메일 리포트가 이 화면의 섹션이라 MAIL 표면이 여기 잡힌다.
- **PROJ-LIST 3**(F-PRJ-01·02·07) · **PROJ-DETAIL 6**(F-PRJ-03·04·05·06·07 + F-PMB-07 총 공수 줄) · **PROJ-MEMBERS 6**(F-PMB-01·02·03·04·07·08). F-PRJ-07(열람 범위)이 목록·상세 두 화면에 잡힌다.
- **PROJ-CHECKLIST 3**(F-CHK-01·02·03) — 신설 화면 중 가장 작다. 항목 표·관리·문서 연결 셋으로 도메인이 닫힌다.

---

## 화면 명세와의 차이 (07_screen 도메인 파일 갱신 대상)

이 표는 기능 정본(02_features)에서 파생했다. 2026-08-01 시점에 **일부 화면 명세의 담은 기능ID 줄이 아직 구 채번·구 범위**라 아래를 그 파일 소유자가 맞춰야 두 축이 수렴한다. 어긋나면 02_features와 이 표가 우선한다.

| 파일 | 현재 담은 기능ID | 맞춰야 할 값 |
|------|-----------------|-------------|
| [08_board_tasks.md](./08_board_tasks.md) BOARD-KANBAN | F-BOARD-01·03~12 | **F-BOARD-02를 추가**한다(허브 헤더의 태스크 추가 버튼·생성 다이얼로그) |
| [08_board_tasks.md](./08_board_tasks.md) BOARD-GANTT | F-BOARD-13·14·15·16 | **F-BOARD-13~23**(구 채번 기준 13~16이 신 채번에서 16·21·22·23으로 흩어졌고 신설 7종이 붙었다) |
| [08_board_tasks.md](./08_board_tasks.md) BOARD-WBS | F-BOARD-17·18·19·20 | **F-BOARD-24·25·26·27** |
| [08_board_tasks.md](./08_board_tasks.md) TASK-DETAIL | F-TASK-01~04 · F-BOARD-11 | **F-TASK-01~10 · F-BOARD-11·28**(구 F-TASK-05~09가 신 06~10으로 밀렸고 신설 F-TASK-04가 붙었다) |
| [10_efficiency.md](./10_efficiency.md) EFF-STATS | F-EFF-01~09 | **F-EFF-01~08**(구 F-EFF-06 공수 정확도 드릴다운 폐지) |
| [11_settings.md](./11_settings.md) SET-MAIN | F-SET-01~08 | **F-SET-01~08 · F-MAIL-01~05**(메일 리포트 섹션이 이 화면에 있는데 담은 기능ID에 빠져 있다). 구 F-SET-05는 폐지, 신 F-SET-03이 신설 |
| [14_notifications.md](./14_notifications.md) NOTIF-LIST | F-NTF-01~11 | **F-NTF-01~12 · F-PMB-05**(투입·철수 알림 2종의 수신 표면) |
| [13_admin.md](./13_admin.md) ADMIN-USERS | F-TEAM-09~14 | **F-TEAM-09~14 · F-PMB-06**(인수인계 미리보기·실행의 프로젝트 축) |
| [08_board_tasks.md](./08_board_tasks.md) 3뷰·TASK-DETAIL | (프로젝트 축 미반영) | **F-PRJ-08·09를 3뷰에, F-PRJ-08을 TASK-DETAIL에, F-PRJ-10을 BOARD-GANTT에 추가**한다 |
| [15_projects.md](./15_projects.md) PROJ 3본 | — | **정합 완료**(2026-08-02 신규 작성 — 담은 기능ID가 이 표와 일치한다) |
| [12_team.md](./12_team.md) TEAM-MAIN | F-TEAM-01~07 | **F-TEAM-01~07 · F-SET-03**(팀원 프로필 수정이 같은 근무시간 컨트롤·검증을 쓴다) |
| [03_auth_onboarding.md](./03_auth_onboarding.md) ONB-SETUP | F-ONB-01~05 · F-AUTH-10 | **F-ONB-01~05 · F-SET-03·F-SET-06**(근무시간 컨트롤·열람 고지 모듈 공유). F-AUTH-10은 (전역)이라 화면 표면으로 세지 않는다 |

구 ID → 신 ID 전수 매핑은 .omc/handoffs/asbuilt/feature_renumber_20260801.md에 있다.

---

## 관련 문서

- 화면 인벤토리 28본 → [README.md](./README.md)
- 화면 공통 표준·화면 내 요소 → [01_standards.md](./01_standards.md)
- 기능 채번 정본 → [../02_features/README.md](../02_features/README.md)
- 요구사항 ↔ 기능 ↔ 화면 ↔ 테이블 추적성 → [../03_requirements/15_traceability.md](../03_requirements/15_traceability.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
