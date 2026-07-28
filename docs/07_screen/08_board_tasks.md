# 08. 보드·태스크 (BOARD·TASK)

> **대상**: BOARD-KANBAN · BOARD-GANTT · BOARD-WBS · TASK-DETAIL (+ 화면 내 요소 4종 — TaskCreateDialog · 이슈 스레드 섹션 · 댓글 섹션 · 첨부 섹션)
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/board/(views)/{page,gantt/page,wbs/page,layout}.tsx · components/board/* (.omc/handoffs/asbuilt/app_facts.md §1.6 · screen_facts.md §2.9~2.13)

세 화면(BOARD-KANBAN·BOARD-GANTT·BOARD-WBS)은 /board/(views)/layout.tsx가 공유하는 **업무 허브**의 탭이다. route group (views)라 URL에는 노출되지 않으며, URL 경로 자체가 곧 탭 상태다(/board·/board/gantt·/board/wbs). 허브 공통 기능(F-BOARD-01·03·04·05)은 BOARD-KANBAN 절에서 대표 기술하고, GANTT·WBS 절은 상속만 표기한다. TASK-DETAIL은 세 화면 모두에서 열리는 제자리 패널이다.

---

## BOARD-KANBAN — 칸반보드

| 항목 | 내용 |
|------|------|
| 화면코드 | BOARD-KANBAN |
| 라우트 | /board (route group (views), URL 미노출) |
| 접근권한 | 비인증 차단→/login / 팀원 허용(읽기·상태 전이) / 팀장·관리자 허용(전체) |
| 우선순위 | P0 |

**목적**: 4열 상태 보드로 태스크를 조회·이동·생성한다.

**진입경로**: 네비 "칸반보드"(허브 기본 탭), 업무 보드 내 탭 전환.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 업무 허브 3탭 전환 | /board·/board/gantt·/board/wbs. URL이 곧 탭 상태라 딥링크·뒤로가기 보전, 탭별 페이지 헤더 | F-BOARD-01 |
| 담당자 필터 칩(리더 전용) | 리딩 첫 팀의 팀원 칩 — 하나를 고르면 칸반·간트·WBS **3뷰 동시 적용**(탭 전환에도 유지). 비리더·팀원 0명이면 행 미렌더 | F-BOARD-03 |
| 제자리 태스크 상세 열기/닫기 | 카드 클릭 시 라우트 이동 없이 TASK-DETAIL. 정본은 URL 쿼리 ?task=<id>(push=열기, replace=닫기) | F-BOARD-04 |
| 구 /board/[id] 딥링크 호환 | /board/{id} → /board?task={id} 서버 리다이렉트(리다이렉트 스텁) | F-BOARD-04 |
| 팀 태스크 실시간 동기화 | 소속 모든 팀(MEMBER 포함)마다 team-tasks:{teamId} 채널 구독, tasks 전 이벤트에 tasks·gantt-tasks·wbs-tree 캐시 무효화(3뷰가 구독 1세트 공유) | F-BOARD-05 |
| 4열 칸반 + 상태별 개수 배지 | 대기(BACKLOG)·예정(PLANNED)·진행(IN_PROGRESS)·완료(DONE), status→sort_key→id 순 배치, 헤더 카운트 배지 | F-BOARD-06 |
| 카드 드래그로 상태·순서 변경 | 즉시 낙관 배치 후 move_task RPC가 이웃 sort_key 중간값을 산출해 1행만 갱신(마우스 6px/터치 200ms+8px 판정) | F-BOARD-07 |
| 카드 컨텍스트 메뉴(수정·상태 이동·삭제) | ⋮ 메뉴에서 수정(상세)·4개 상태 이동·삭제. 상태 변경 시 대상 컬럼 맨 뒤 재배치, completed_at은 트리거 자동 | F-BOARD-08 |
| 카드 메타 표시 | 우선순위 배지·마감일 칩(오늘 강조·지남 표시)·"투입 Xh / 예상 Yh"·첨부 수·미해결 이슈 수(N+1 없이 집계 1회) | F-BOARD-09 |
| 컬럼 하단 인라인 빠른 추가 | "+ 태스크 추가"→제목(100자)→Enter/추가, 성공 시 열린 채 유지(연속 추가) | F-BOARD-10 |
| 태스크 삭제(확인 다이얼로그) | "연결된 업무 기록은 보존됩니다" — work_log_entries.task_id는 FK SET NULL이라 연결만 끊긴다(이력·댓글·첨부 메타는 CASCADE). TASK-DETAIL 하단 액션의 인라인 삭제도 같은 기능 | F-BOARD-11 |
| 로딩 스켈레톤·필터 빈 상태 | 4컬럼×카드 스켈레톤, 필터 결과 0건 "선택한 담당자의 태스크가 없습니다"+필터 해제 | F-BOARD-12 |

**주요 UI 요소**: 4컬럼 헤더+카운트 배지, 카드(제목·우선순위·마감일·시간·첨부·이슈), 컬럼 하단 빠른 추가, 드래그 오버레이, 삭제 확인 다이얼로그, 담당자 필터 칩(리더).

**레이아웃·스크롤·모바일**: .board-page{flex:1;min-height:0} 풀폭·전고. 데스크톱(≥768px) .board-columns{grid-template-columns:repeat(4,1fr)}, 컬럼 리스트 overflow-y:auto(컬럼별 내부 스크롤). 모바일(<768px) 세로 스택+스택 스크롤, 카드 메뉴에 "상태 직접 선택"(드래그 대체 경로). 가로 스크롤 없음.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 4컬럼×카드 자리 스켈레톤 |
| 빈 상태 | 담당자 필터 결과 0건 EmptyState. 빈 컬럼은 "태스크를 추가해 보세요" 고정 문구 |
| 에러 | DnD 실패 시 toast.apiError+원복 |
| 권한거부 | 해당 없음(라우트 레벨 가드 없음, 생성 버튼은 canCreate=리더/admin일 때만 렌더) |

**데이터 연동**

- useTasks()(전량 SELECT, RLS로만 범위 제한) · useTaskIssues(null)(팀 집계) · useTaskMinutes()(RPC stats_task_minutes) → **tasks**·**task_issues**. moveTask(RPC **move_task**, 낙관적+실패 롤백) → **tasks**(status·sort_key만). createTask → **tasks** INSERT(부수효과 TASK_ASSIGNED 알림).

**담은 기능ID**: F-BOARD-01 · F-BOARD-03 · F-BOARD-04 · F-BOARD-05 · F-BOARD-06 · F-BOARD-07 · F-BOARD-08 · F-BOARD-09 · F-BOARD-10 · F-BOARD-11 · F-BOARD-12

**비고**: **⚠ 실측 결함** — 완료(DONE) 컬럼 "더 보기" 페이지네이션이 미구현이다(useTasks() 전량 SELECT + 컬럼 CSS 내부 스크롤만, [01_standards.md](./01_standards.md) §3-2 표 참조). 카드에 설계 문서가 규정한 "담당자 아바타·난이도·하위 태스크 수"는 실제 BoardCard.tsx에 없다(제목/우선순위/마감일/시간/첨부/이슈만). **구 BOARD-TODO 화면은 완전 부재**다 — 라우트·네비 항목·죽은 참조 코드가 전부 0건이며, README의 리다이렉트 스텁에도 없다(그냥 없어졌다).

---

## BOARD-GANTT — 간트 차트

| 항목 | 내용 |
|------|------|
| 화면코드 | BOARD-GANTT |
| 라우트 | /board/gantt |
| 접근권한 | 비인증 차단→/login / 팀원 허용(읽기) / 팀장·관리자 허용(편집 — **단, UI 게이트 없이 서버만 차단**, 비고 참조) |
| 우선순위 | P1 |

**목적**: 태스크의 시작~마감 기간을 시간축 막대로 조회·조정한다.

**진입경로**: 업무 허브 "간트" 탭.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 기간 프리셋 전환(주/월)·이동·오늘 | 주(월요일 시작 7일)·월(1일~말일), 열 최소 폭 주96px·월40px, ±기간 이동, 오늘로 이동 | F-BOARD-13 |
| 일자 헤더·주말 음영·오늘 세로선 | 헤더 sticky top, 라벨 열 sticky left, 토·일 음영, 오늘 열 강조+전 행 관통 세로선 | F-BOARD-13 |
| 바 본체 드래그(기간 평행이동) | 4px 임계 후 드래그, round(dx/열폭)으로 일 단위 스냅해 시작·마감 동시 이동. 창 이탈 방지 클램프(최소 하루 겹침 유지) | F-BOARD-14 |
| 좌/우 핸들 리사이즈 | 좌=시작일, 우=마감일만 조정. 반대쪽으로 클램프해 역전을 애초에 만들지 않음 | F-BOARD-14 |
| 기간 저장(낙관 프리뷰 → 커밋) | pointerup 시 set_task_dates RPC로 한 UPDATE에 반영, 성공·실패 모두 오버라이드를 null로 복귀. 역전은 클라 선검증(422)+DB board.invalid_date_range | F-BOARD-14 |
| 바·라벨 클릭 → 상세 열기 | 임계(4px) 미달 pointerup은 클릭으로 해석(라벨은 button, Link 아님) | F-BOARD-04(상속) |
| 부모 롤업 바(읽기 전용) + 완료 가능 배지 | 자식이 있는 태스크는 자신+자식 유효 기간의 min~max 합집합으로 그리고 드래그를 막는다. 자식 전부 DONE이면 "완료 가능" 배지(자동 전이는 안 함) | F-BOARD-15 |
| 진행률 오버레이 | 바 내부에 투입 분/제한 시간(cap 100%) 폭 오버레이, useTaskMinutes 목록 모드 1회를 칸반과 공유(N+1 금지) | F-BOARD-15 |
| 창 밖 잘림 표시·한쪽 날짜만 있는 태스크 | 넘친 쪽 라운딩 제거, 창과 전혀 안 겹치면 행·라벨만 남김. 시작 또는 마감 하나만 있으면 하루짜리 바(역전 데이터는 정순으로 뒤집어 그림) | F-BOARD-15 |
| 빈 상태 3분기·로딩 스켈레톤 | ①기간 설정 태스크 없음 ②필터 담당자의 기간 태스크 없음(+필터 해제) ③이 창에 표시할 태스크 없음(+오늘로 이동) | F-BOARD-16 |

**주요 UI 요소**: 툴바(주/월 세그먼트·이전/다음/오늘), 좌측 라벨 열, 시간축 헤더, 막대(상태색·진행률 오버레이·리사이즈 핸들), 오늘 세로선.

**레이아웃·스크롤·모바일**: .gantt-view{flex:1;min-height:0}. 그리드 .gantt-scroll{overflow:auto}(세로+가로, §5-4의 "그리드 내부 스크롤 허용" 예외 계열), 헤더 sticky top·라벨 열 sticky left. 모바일은 CSS 변수만 좁아짐(라벨열 220px→140px) — **설계가 요구한 "768px 미만 표시기간 2주 축소·막대 탭→기간편집 팝오버"는 미구현**이다(preset 초기값이 뷰포트 무관 항상 "week").

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 툴바+행 자리 스켈레톤 |
| 빈 상태 | 3분기(위 표 참조) |
| 에러 | 저장 실패 toast.apiError, 오버라이드 롤백 |
| 권한거부 | 없음(확인됨) — UI 레벨 권한 분기 자체가 없다(아래 비고) |

**데이터 연동**

- useGanttTasks(from,to)(창 겹침 3분기 OR 조회) · buildGanttRows(부모-자식 롤업, 클라이언트 계산·저장 안 함) → **tasks**. setTaskDates(RPC **set_task_dates**) → **tasks**(start_date·due_date, 부수효과 TASK_DUE_CHANGED 알림). Realtime은 허브 셸의 team-tasks 구독이 gantt-tasks 쿼리키를 무효화.

**담은 기능ID**: F-BOARD-13 · F-BOARD-14 · F-BOARD-15 · F-BOARD-16 (허브 상속: F-BOARD-01·03·04·05는 BOARD-KANBAN 절 참조)

**비고**: **⚠ 실측 결함(중요)** — 설계는 "팀원 세션에는 리사이즈·드래그를 비활성화해 읽기전용 렌더"라 규정하지만, 실제 코드는 **역할 기반 read-only 분기가 전혀 없다**. GanttBar의 readOnly prop은 오직 row.isParent(부모 롤업 여부)로만 결정되고 GanttView.tsx에 useTeamRole·isAdmin·ledTeams 등 권한 조회가 없다 — 팀원도 UI상 모든(비-부모) 막대를 자유롭게 드래그할 수 있고, 실제 차단은 서버(set_task_dates RPC의 team.field_locked 컬럼 가드/403)에서만 일어나 실패 토스트로 되돌아온다. start_date·due_date가 리더 전용 컬럼이라는 서버 규칙은 유효하지만 클라이언트가 이를 UX로 안내하지 않는다 — [08_board_tasks.md](#board-wbs--wbs)의 WBS와 대비되는 결손이다.

---

## BOARD-WBS — WBS 트리

| 항목 | 내용 |
|------|------|
| 화면코드 | BOARD-WBS |
| 라우트 | /board/wbs |
| 접근권한 | 비인증 차단→/login / 팀원 허용(읽기) / 팀장·관리자 허용(인라인 편집) |
| 우선순위 | P1 |

**목적**: 태스크를 계층 트리 표로 편성·편집한다.

**진입경로**: 업무 허브 "WBS" 탭.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 계층 트리 테이블 + 자동 코드 | 전 태스크를 parent_id로 트리화해 코드(1/1.2/1.2.1)·제목·담당자·난이도·제한시간·상태·기간 8열 표. 코드는 저장하지 않고 표시 시 계산, 형제 정렬은 sort_key↑+id tie-break | F-BOARD-17 |
| 개별/전체 접기·펼치기, 개수 표시 | 트위스티로 자손 숨김(세션 동안 유지), 전체 펼침/접기 토글, "전체 N개·표시 M개" | F-BOARD-17 |
| 제목·담당자·난이도·제한시간·상태 인라인 편집 | 클릭→입력, blur/Enter 저장(Esc 취소). 권한 없으면 비활성+"편집 권한이 없습니다" 툴팁. 담당자 변경은 reassign_task RPC | F-BOARD-18 |
| 기간(시작·마감) 인라인 편집 | 두 date 입력을 blur 시점에 **한 번의 set_task_dates로 함께** 전송(하나만 UPDATE하면 역전을 거쳐 갈 수 있어서), 실패 시 서버 정본으로 복원 | F-BOARD-18 |
| 하위 태스크 추가 | ↳ 버튼→"〈부모 제목〉 아래에" 패널→제목(100자) Enter/추가. add_subtask RPC가 부모의 team_id·담당자를 상속, 생성 후 접힌 부모 자동 펼침 | F-BOARD-19 |
| 승격(한 단계 위로)·강등(직전 형제 아래로) | parent_id 직접 UPDATE(승격은 0행이면 404로 승격), 강등은 대상 제목 명시. 계층 상한(3단계)·권한 없음은 비활성+사유 툴팁 | F-BOARD-19 |
| 부모 롤업 요약 배지 | 자식이 있는 행에 "완료수/총수"+후손 기간(min start~max due) 배지·툴팁(접힌 상태에서도 보임) | F-BOARD-20 |
| 담당자 필터 시 조상 유지 | 매칭 노드의 조상 행을 함께 남겨 고아 목록 방지 | F-BOARD-20 |
| 행에서 상세 열기 | 제목 옆 ↗ 버튼으로 제자리 상세 다이얼로그 | F-BOARD-04(상속) |
| 빈 상태 2분기 + 스켈레톤 | 0건 "태스크를 추가해 주세요", 필터 결과만 0건 "조건에 맞는 태스크가 없습니다" | F-BOARD-20 |

**주요 UI 요소**: 계층 코드·제목·담당자·난이도·제한시간·상태·기간 8열 표, 트위스티, 행 액션(하위추가·승격·강등), 롤업 요약 배지.

**레이아웃·스크롤·모바일**: .wbs{flex:1;min-height:0}, .wbs-scroll{overflow:auto}(세로+가로), 코드·제목 열 sticky left, thead sticky top. min-width 1120px(데스크톱)→520px(모바일<768px)에서 난이도·제한시간·기간 열 숨김 — **설계가 요구한 "카드 목록 전환"은 미구현**, 표가 좁아질 뿐이다.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 표 스켈레톤 |
| 빈 상태 | 2분기(전체 0건/필터 0건) |
| 에러 | 저장 실패 toast, DOM 값 서버 정본 복원 |
| 권한거부 | 셀 단위 읽기전용 렌더(비활성 컨트롤+사유 툴팁) — 아래 비고의 간트와 대비되는 정상 구현 |

**데이터 연동**

- useWbsTree()(lib/data/plan.ts) → **tasks**. addSubtask/reparentTask/setTaskDates(**mutations/plan.ts** — mutations/tasks.ts와 별도 파일). 제목/상태/난이도/제한시간은 updateTask, 담당자는 reassignTask(mutations/team.ts, RPC **reassign_task** — 앱 RPC 중 유일한 security definer). Realtime은 허브 셸이 wbs-tree 쿼리키도 함께 무효화.

**담은 기능ID**: F-BOARD-17 · F-BOARD-18 · F-BOARD-19 · F-BOARD-20 (허브 상속: F-BOARD-01·03·04·05는 BOARD-KANBAN 절 참조)

**비고**: 간트와 달리 WBS는 셀 단위로 canEdit(제목·상태)/canEditScoring(난이도·제한시간, canManage만)/canAssign(담당자, canManage만) 세 축을 계산해 편집 컨트롤 대신 읽기전용 <span>을 분기 렌더한다 — 간트의 "역할 미분기" 문제가 WBS에는 없다. canManage = isAdmin || ledTeams.some(t=>t.id===task.teamId), isOwner = task.userId===profile?.id, canEdit = canManage||isOwner.

---

## TASK-DETAIL — 태스크 상세

| 항목 | 내용 |
|------|------|
| 화면코드 | TASK-DETAIL |
| 라우트 | /board?task={id} · /board/gantt?task={id} · /board/wbs?task={id}(소속 화면 제자리 패널) |
| 접근권한 | 비인증 차단→/login / 팀원 허용(본인·가시 범위) / 팀장 허용(리딩 팀) / 관리자 허용(전사) |
| 우선순위 | P0 |

**목적**: 태스크 1건의 정보·연결 기록·이슈·첨부·댓글을 5탭으로 편집·조회한다.

**진입경로**: 칸반 카드·간트 막대/라벨·WBS 행 열기 버튼(허브 3뷰 공유 openTask()), 대시보드·효율 지표 드릴다운 링크(소속 화면 라우트+쿼리로 진입).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 상세 로딩/미존재/본문 3상태 | 조회 중 스켈레톤, null(삭제됐거나 가시 범위 밖)이면 "태스크를 찾을 수 없습니다". 대상이 바뀌면 key로 재마운트해 탭·드래프트 초기화 | F-TASK-01 |
| 5탭 전환(정보·기록·이슈·첨부·댓글) | 세로로 쌓여 있던 섹션을 탭으로 나눠 팝업 내부 스크롤 없이 수납 | F-TASK-01 |
| 상하위 태스크 전환 칩 | 상위(↑)·하위(↳) 칩으로 다이얼로그를 닫지 않고 대상만 갈아탐(라우트 이동 없음) | F-TASK-01 |
| 닫기 | "닫기"·헤더 X·바깥 클릭(삭제 중에는 안 닫힘). URL은 replace로 정리 | F-TASK-01 |
| 제목 인라인 편집 | 클릭→입력, blur 저장(1~100자, 변화 없거나 빈 값이면 원복), Esc 취소·Enter는 blur 유발 | F-TASK-02 |
| 상태·우선순위·설명 편집 | 상태 셀렉트 즉시 변경(DONE이면 완료 시각 병기), 우선순위 셀렉트 즉시 커밋, 설명은 2줄 TextArea+바깥 클릭 저장 | F-TASK-02 |
| 마감일·제한 시간 편집 / 잠금 표시 | 권한 있으면 date/분 입력 blur 커밋(제한 시간은 1 이상 정수), 없으면 읽기 표시. 마감일 변경은 **UI 게이트 없음**(tasks_column_guard가 최종 거부) | F-TASK-03 |
| 담당자 재지정 / 잠금 표시 | 권한 있으면 팀원 셀렉트("변경하면 기존 기록의 태스크 연결이 해제됩니다."), reassign_task RPC 경유 | F-TASK-03 |
| 난이도 편집 / 읽기 | 권한 있으면 DifficultyStars(고르는 순간 커밋), 없으면 read-only StarRating | F-TASK-03 |
| 투입 시간 배너 + 진행률 | "기록" 탭 상단에 투입 시간, 제한 시간이 있으면 진행 바+"제한 Nm 대비 X%"(stats_task_minutes RPC 단건 모드) | F-TASK-04 |
| 연결 업무 기록 목록 + 쪽 나눔 | 연결된 **본인** 기록을 최신순 3건씩(시각·카테고리 점·메모). 카테고리는 담당자 카테고리로 매핑 | F-TASK-04 |
| 태스크 삭제(인라인 확인) | 하단 액션 줄이 "삭제할까요?"로 교체(팝업 내 팝업 금지), 버튼 자체가 canManage일 때만 렌더 | F-BOARD-11(공유) |

**주요 UI 요소**: 5탭 헤더, 제목·상태·우선순위·설명 편집 영역, 마감일·제한시간·담당자·난이도 필드(권한별 편집/읽기 분기), 투입 시간 배너, 연결 기록 목록, 상하위 전환 칩.

**레이아웃·스크롤·모바일**: 공용 Dialog 상속(§3-1 무스크롤 계약). 목록형 섹션(연결기록·이슈·댓글·첨부)은 SectionPager로 페이지네이션해 팝업 내부 스크롤을 만들지 않는다.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 스켈레톤(undefined=로딩) |
| 빈 상태 | null(404 취급)이면 "태스크를 찾을 수 없습니다", 연결 기록 0건이면 안내 |
| 에러 | 필드 편집 실패 시 드래프트 원복+토스트 |
| 권한거부 | 필드별 읽기전용 렌더(잠금 표시)로 사전 차단, 최종은 tasks_column_guard |

**데이터 연동**

- useTask(id)·useTaskLogs(id)(본인 소유 RLS) → **tasks**·**work_logs**. 담당자 재지정은 RPC **reassign_task**, 기간은 RPC **set_task_dates**. 필드별 blur 즉시 커밋(낙관적, 실패 시 드래프트 롤백).

**담은 기능ID**: F-TASK-01 · F-TASK-02 · F-TASK-03 · F-TASK-04 · F-BOARD-11(공유)

**비고**: **⚠ 실측 결함(중요)** — TaskDetailView는 타인 조회용 definer RPC(useMemberTaskEntries, 메모를 반환 타입에 담지 않음)를 **import하지 않고** useTaskLogs(본인 전용 RLS)만 쓴다. useTaskLogs는 work_logs를 user_id=auth.uid() RLS로 직접 읽으므로 담당자 본인이 아니면 항상 0건이다. 정보 유출은 아니지만(0행이라 안전), **팀장·admin이 팀원 태스크 상세를 열면 "연결 업무 기록" 탭이 구조적으로 항상 빈 상태로 보이는 기능 결손**이다([01_standards.md](./01_standards.md) §1-4와 동일 건). useMemberTaskEntries의 다른 소비처 존재 여부는 확인 못 함.

---

### TASK-DETAIL 내 요소 — TaskCreateDialog(태스크 생성 모달)

**노출 위치**: 허브 셸 "태스크 추가" 버튼(canCreate=리더·admin만) → (views)/layout.tsx. **실측상 유일한 진입점**이다 — 칸반 컬럼 빠른 추가·WBS 하위 추가는 각자 별도 경량 인라인 입력이지 이 모달을 재사용하지 않는다(구 설계의 "4개 진입점 공유 모달"과 다르다).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 태스크 생성 다이얼로그 | 팀(2개 이상일 때만 셀렉트)·제목(1~100자, Enter 제출)·설명·상태·우선순위·마감일·제한 시간(1 이상 정수 분)·난이도·담당자(canAssign만). sort_key는 대상 상태 컬럼 최대+1000 | F-BOARD-02 |
| 난이도 별점 편집기 | 1~5 정수 라디오 그룹(role=radiogroup), 클릭·키보드(←→·Home/End) 조작 | F-BOARD-02 |

**주요 UI 요소**: 팀 셀렉트, 제목·설명, 상태/우선순위/마감일/제한시간/담당자/난이도 필드.

**상태·에러**: 제목(1~100자)·제한시간(양의 정수) 인라인 검증, 실패 시 토스트. 담당자의 팀 소속은 tasks_column_guard가 team.not_member로 최종 강제. **시작일 필드는 없다**(설계 문서가 요구했으나 실제 없음). 부수효과: TASK_ASSIGNED 알림.

**데이터 연동**: createTask → **tasks** INSERT. useTaskCreateTeams(리더/admin만 팀 후보 계산).

---

### TASK-DETAIL 내 요소 — 이슈 스레드 섹션(TaskIssueSection)

**노출 위치**: TASK-DETAIL "이슈" 탭.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 이슈 목록(미해결 우선·쪽 나눔) | OPEN을 앞세운 단일 목록을 2건씩, 상태 배지+보고자+담당자(다르면 병기)+본문 | F-TASK-05 |
| 이슈 보고 | 1~1000자 본문으로 OPEN 이슈 생성, 담당자 본인 또는 관할 리더·admin | F-TASK-05 |
| 미해결 개수 배지 | 헤더에 미해결이 있으면 "⚠ 미해결 n"(칸반 카드 배지와 같은 축) | F-TASK-05 |
| 이슈 해결 처리(인라인 사유 입력) | "해결 처리"→그 자리에서 처리 내용 입력(선택·최대 1000자)→"해결 확정". resolved_by·resolved_at은 트리거 강제, 처리 내용은 NULL→값 **1회만** 허용(재오픈 불가) | F-TASK-06 |
| 이슈 → 태스크 승격(인라인 확인) | "이슈 내용을 제목·설명으로 하는 새 태스크를 같은 팀 담당자로 생성" 확인 후 promote_issue_to_task RPC, 이슈를 자동 RESOLVED로 바꾸지 않음, 재승격 409 | F-TASK-07 |
| 승격 태스크 열기 | "승격 태스크 열기" 링크로 같은 다이얼로그에서 대상 전환(라우트 이동 없음) | F-TASK-07 |
| 빈 상태 문안 분기 | 보고 권한 있으면 "위에서 보고할 수 있습니다", 없으면 "담당자 또는 팀 리더가 보고합니다" | F-TASK-05 |

**주요 UI 요소**: 보고 폼, 미해결 우선 목록(SectionPager 2건/쪽), 해결 처리 인라인 입력, 승격 확인·결과 링크.

**상태·에러**: 이슈 0건 EmptyState, 인라인 길이 검증(1~1000자). 권한 밖 해결 시도는 0행→common.not_found(404). 부수효과: ISSUE_REPORTED(담당자+관할 LEADER 전원)·ISSUE_RESOLVED(reporter)·TASK_ASSIGNED(승격 시 새 담당자) 알림.

**데이터 연동**: useTaskIssues(task.id) → **task_issues**. createTaskIssue/resolveTaskIssue/promoteIssueToTask(mutations/team.ts, RPC **promote_issue_to_task**).

**비고**: 설계는 이슈 스레드 안에 "이슈별 댓글"을 요구하나, 실제로는 이슈 항목 안에서 직접 댓글을 달거나 볼 UI가 없다. task_comments.issue_id 컬럼과 createComment({issueId}) 파라미터는 DB·API 레벨에 존재하지만 board 컴포넌트군에서 이 값을 넘기는 소비처가 없다(댓글 탭은 issueId 없이 taskId만 받아 전량 조회) — "🚩 이슈 논의" 태그로 읽기 표시만 된다.

---

### TASK-DETAIL 내 요소 — 댓글 섹션(CommentSection)

**노출 위치**: TASK-DETAIL "댓글" 탭.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 댓글 목록(평면·오래된 순·쪽 나눔) | 전량을 오래된 순 3건씩(이니셜 아바타·이름·시각·본문). 작성자 표시명은 profiles 1회 조회로 붙인다(FK 임베드 불가) | F-TASK-08 |
| 이슈 논의 표식 | issue_id가 붙은 댓글에 "🚩 이슈 논의" 태그(걸러 내지 않고 전량 표시) | F-TASK-08 |
| 댓글 작성 | 1~1000자. 플레이스홀더가 "등록 후에는 수정·삭제할 수 없습니다"를 명시하고, 실제로 task_comments에 UPDATE·DELETE 정책이 없어 RLS 기본 거부가 이력 보존을 강제 | F-TASK-08 |
| 잔여 글자 수 힌트 | 800자(=1000−200) 초과 시 "n/1000" 카운터 | F-TASK-08 |
| 조회 실패 시 재시도 | "댓글을 불러오지 못했습니다 / 메시지 (코드)" + "다시 시도" | F-TASK-08 |

**주요 UI 요소**: 목록(이니셜 아바타·작성자·시각·본문), 이슈 논의 태그, 컴포저, SectionPager(3건/쪽).

**상태·에러**: 로딩 스켈레톤, 에러 EmptyState(재시도), 0건 안내. 대댓글·멘션은 없다.

**데이터 연동**: useComments(taskId) → **task_comments**. createComment(**task_comments** INSERT만, 수정·삭제 표면 없음. 부수효과: 담당자+선행 댓글 작성자 전원 COMMENT_ADDED 알림, dedupe_key로 코얼레싱).

---

### TASK-DETAIL 내 요소 — 첨부 섹션(AttachmentSection)

**노출 위치**: TASK-DETAIL "첨부" 탭.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 첨부 목록 | 업로드 순 3건씩, MIME별 아이콘+크기+업로드시각(+"내가 올림") | F-TASK-09 |
| 파일 첨부(업로드) | Storage **task-files** 버킷(비공개)에 {task_id}/{uuid}_{안전파일명} 키로 올린 뒤 메타 행 insert. 선검증: 10MB 초과(422)·빈 파일/파일명 1~255자(400)·허용 MIME 13종(422)·확장자-MIME 대조(400). 메타 insert 실패 시 오브젝트 보상 삭제 | F-TASK-09 |
| 업로드 제한 안내 문구 | "파일당 최대 10MB · 이미지(PNG·JPG·GIF·WebP)·PDF·오피스 문서·텍스트(TXT·CSV)" 상시 표시 | F-TASK-09 |
| 다운로드 | 누른 **그 시점에만** 수명 60초 서명 URL 발급(목록 렌더에서는 미발급) 후 임시 anchor로 내려받기 | F-TASK-09 |
| 첨부 삭제(인라인 확인) | 행이 "삭제하면 되돌릴 수 없습니다"로 교체, 메타 먼저 삭제→Storage 본체 삭제 순서. Storage remove 실패는 함수를 실패시키지 않음 | F-TASK-09 |
| 빈/로딩/에러 상태 | 0건 안내+스켈레톤+"첨부를 불러오지 못했습니다 (코드)"+다시 시도 | F-TASK-09 |

**주요 UI 요소**: 업로드 버튼+힌트, MIME별 파일 아이콘, 파일명·크기·업로드시각·업로더, 다운로드/삭제 아이콘, SectionPager(3건/쪽).

**상태·에러**: 위 표 참조. 부수효과: ATTACHMENT_ADDED 알림(담당자, uploader≠담당자는 자기행위 가드로 자동 제외).

**데이터 연동**: useAttachments(taskId) → **task_attachments**. uploadAttachment/getAttachmentUrl/deleteAttachment → Storage **task-files** + **task_attachments**.

**비고**: **⚠ 실측 결함** — 설계는 "업로드는 팀장·관리자 세션에만 노출"이라 규정하지만, AttachmentSection.tsx는 canManage 조건 없이 **역할 분기 없이 항상 업로드 버튼을 렌더**한다. 최종 강제는 RLS insert 정책(is_my_member)뿐이고 UI는 숨기지 않는다 — 팀원이 버튼을 눌러도 서버가 거부한다.
