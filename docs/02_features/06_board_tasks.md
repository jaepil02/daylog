# BOARD·TASK — 보드·태스크

> **대상**: 보드·태스크(BOARD·TASK) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/board · daylog/src/components/board · daylog/src/components/board/gantt · daylog/src/lib/data/mutations/tasks.ts · daylog/src/lib/data/mutations/taskLinks.ts · daylog/src/lib/data/mutations/team.ts · daylog/src/lib/data/mutations/comments.ts · daylog/src/lib/data/mutations/attachments.ts · db_migration/0630·0650·0660·0680
> **개정일**: 2026-08-01 — 간트 dhtmlx 전면 교체 반영(줌·인라인 편집·실행취소·부하 뷰·역할 게이트) · 의존 링크(task_links, 0680) 신설 등재 · 이슈 승격 체인(0660) 신설 등재 · 태스크 메타 잠금 9컬럼(0650) 반영 · 제한 시간(estimated_minutes) 폐지와 due_at 전환 반영 · 기능 ID 재채번

/board를 업무 허브로 두고 칸반(BOARD-KANBAN)·간트(BOARD-GANTT)·WBS(BOARD-WBS) 3탭을 얹는다. 세 뷰 모두 tasks 단일 정본의 표현이라 뷰 사이에 동기화할 대상이 없고, URL 쿼리(?task=)로 여는 제자리 상세 패널(TASK-DETAIL)이 정보·기록·이슈·첨부·댓글 5탭을 모은다. 카드 순서는 numeric fractional ordering(sort_key)으로 관리해 이동 시 1행만 갱신한다. 태스크의 마감은 날짜가 아니라 **시각**(due_at timestamptz)이며 화면 입력은 날짜 + 시(0~23시 정시 단위) 2컨트롤이다. 간트는 2026-07-31에 dhtmlx 기반으로 전면 교체돼 조회 창 대신 줌 4단계를 쓰고, 바 끝점 드래그로 선후행 의존 링크(task_links)를 만든다.

권한 축은 둘이다. **태스크 메타 9컬럼**(담당자·팀·난이도·시작일·마감 시각·우선순위·제목·설명·상위)과 **의존 링크**는 그 팀 리더·관리자만 다루고, 팀원(MEMBER)에게 남는 편집 권한은 **상태(status) 하나**다(0650). 업무 기록과의 연결은 슬롯이 아니라 기록 항목(work_log_entries) 단위이며, 항목이 놓인 슬롯 수로 태스크 투입 시간을 만든다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-BOARD-01** | 업무 허브 3탭·경로별 헤더(URL=탭 상태) | /board·/board/gantt·/board/wbs 3탭이다. URL이 곧 탭 상태라 딥링크·뒤로가기가 보존되며 경로별로 페이지 헤더 제목·설명이 바뀐다(칸반보드 · 간트차트 · WBS) | P0 |
| **F-BOARD-02** | 태스크 생성(다이얼로그·리더/admin 게이트·마감 날짜+시·난이도 별점) | 팀(2개 이상일 때만 셀렉트)·제목(1~100자)·설명·상태·우선순위·**마감일 + 시(0~23시, 기본 18시)**·난이도(1~5 별점)·담당자를 입력한다. **LEADER·ADMIN 전용**(UI+RLS) — 후보 팀은 admin이면 소속 전체, 리더면 리딩 팀이며 **어느 팀에도 속하지 않은 admin은 생성 표면 자체가 없다**. 담당자의 팀 소속은 tasks_column_guard가 team.not_member로 최종 강제한다. sort_key는 대상 상태 컬럼 최대+1000이며 생성 시 담당자에게 TASK_ASSIGNED 알림이 발화한다 | P0 |
| **F-BOARD-03** | 담당자 필터 칩(리더 — 3뷰 동시 적용) | 리딩 첫 팀의 팀원 칩(UI만). 하나를 고르면 칸반·간트·WBS 3뷰가 동시에 그 담당자 태스크만 표시하며 탭 전환에도 선택이 유지된다. 비리더와 **팀 미소속 admin에게는 렌더 자체를 생략**한다(리딩 팀에서 팀원 목록을 파생하므로) | P1 |
| **F-BOARD-04** | 제자리 태스크 상세 열기(?task= 정본·구 라우트 호환) | 칸반 카드 클릭·WBS 행의 상세 버튼·간트 바 더블클릭·대시보드 태스크 행·효율 태스크 표 제목 클릭이 모두 라우트 이동 없이 URL 쿼리 ?task=<id>로 상세 다이얼로그를 연다(열기=push, 닫기=replace). 구 /board/[id] 딥링크는 /board?task={id}로 서버 리다이렉트한다 | P0 |
| **F-BOARD-05** | 팀 태스크·의존 링크 실시간 동기화(realtime 무효화) | 소속된 **모든 팀**(MEMBER 포함)마다 team-tasks:{teamId} realtime 채널을 구독해 캐시를 무효화한다(페이로드는 쓰지 않고 재조회로 RLS를 다시 통과시킨다). realtime publication에는 tasks·task_links·notifications 3테이블이 올라 있다. 3뷰가 구독 1세트를 공유한다 | P1 |
| **F-BOARD-06** | 칸반 4열 보드·상태별 개수 배지 | 대기(BACKLOG)·예정(PLANNED)·진행(IN_PROGRESS)·완료(DONE) 4열, status→sort_key→id 순 배치다. 헤더에 카운트 배지를 달고 비면 "태스크를 추가해 보세요"를 보인다 | P0 |
| **F-BOARD-07** | 카드 드래그 상태·순서 변경(move_task 낙관·환산·롤백) | 즉시 낙관 배치 후 move_task RPC가 목표 인덱스 앞뒤 이웃 sort_key의 중간값(numeric)을 산출해 그 1행의 status·sort_key만 갱신한다. 필터가 걸려 있으면 화면 배열 인덱스를 전체 컬럼 기준 인덱스로 환산하고, 제자리 드롭이면 요청을 생략한다. 실패 시 낙관 오버라이드를 폐기해 서버 스냅샷으로 롤백하고 토스트를 띄운다 | P0 |
| **F-BOARD-08** | 카드 상세 열기·컨텍스트 메뉴(수정·상태 이동·삭제) | 카드 클릭으로 상세를 열고 ⋮ 메뉴에서 "수정"(상세 진입)·4개 상태 이동(현재 상태 비활성)·"삭제"를 제공한다 | P1 |
| **F-BOARD-09** | 카드 메타 표시(우선순위·마감·투입·첨부·이슈) | 우선순위 배지(HIGH/MEDIUM/LOW → error/warning/neutral)·마감 칩(오늘 강조·지난 마감은 "지남", DONE은 강조 안 함)·"투입 Xh"·첨부 수·미해결 이슈 수를 표시한다. **예상 대비 표기는 없다** — 제한 시간(estimated_minutes)이 0630에서 삭제됐다. 첨부·이슈 수는 집계 조회 1회로 전 카드를 채운다(N+1 금지) | P1 |
| **F-BOARD-10** | 컬럼 인라인 빠른 추가(연속 추가) | 컬럼 하단 "+ 태스크 추가"로 제목만(100자) 입력해 연속 추가한다(성공 시 입력만 비우고 열린 채 유지, Esc로 닫힘). **LEADER·ADMIN 전용**(UI+RLS) | P1 |
| **F-BOARD-11** | 태스크 삭제(확인·기록 보존·부속 CASCADE) | "'제목' 태스크를 삭제할까요? / 연결된 업무 기록은 보존됩니다" 확인 후 삭제한다. work_log_entries.task_id는 컬럼 지정 SET NULL이라 시간·카테고리·메모는 남고 연결만 끊기며, 이력·댓글·첨부 메타·**의존 링크**는 CASCADE로 함께 지워진다. **관할 리더·ADMIN 전용**(tasks_delete=is_my_member) | P0 |
| **F-BOARD-12** | 칸반 로딩·필터 빈 상태 | 4컬럼 × 카드 자리 스켈레톤과, 필터 결과 0건이면 "선택한 담당자의 태스크가 없습니다" + "필터 해제"를 데이터 부재와 구분해 보인다 | P1 |
| **F-BOARD-13** | 간트 편집 권한 게이트(리더·관리자·전역 판정) | 간트 인스턴스 전체를 canEdit 한 축으로 가른다 — 읽기전용 여부·바 이동·바 리사이즈·링크 드래그·실행 취소/다시 실행이 모두 이 값에 묶인다. canEdit은 useTeamRole의 isLeader이며 **관리자는 profiles.is_admin 전역 판정이라 리딩 팀이 0개여도 참**이다(관리자 ⊃ 팀장). 근거는 tasks_column_guard가 start_date·due_at을 리더 전용으로 잠그고 task_links 쓰기 정책이 같은 축이라는 점이다 — 팀원에게 드래그를 열면 손을 뗄 때마다 team.field_locked 토스트만 남는다. 진행률 드래그와 그리드 세로 순서 변경은 canEdit과 무관하게 **항상 잠근다**(진행률은 상태 파생 표시값, 순서 정본은 sort_key) | P0 |
| **F-BOARD-14** | 간트 시간축 제어(줌 4단계·Ctrl+휠·오늘·전체 보기) | 줌 4단계(일·주·월·분기, 기본 주)를 세그먼티드로 전환하고 **Ctrl+휠**로도 확대·축소한다(그냥 휠은 세로 스크롤). "오늘" 버튼이 오늘 날짜로 스크롤하고 "전체 보기"가 전 태스크가 들어가는 레벨로 맞춘 뒤 그 레벨명을 줌 상태에 되돌린다. **조회 창(주/월 프리셋·이전/다음 기간 이동)은 dhtmlx 전환으로 폐지**됐고 원천이 전건 조회(칸반·WBS와 캐시 공유)로 바뀌었다 | P1 |
| **F-BOARD-15** | 간트 그리드 5열·인라인 편집(상태 상시·묶음 행 기간 차단) | 좌측 그리드는 태스크·담당자·상태·시작·마감 **5열**이며 전 열 폭 조절이 된다. 인라인 편집은 제목(텍스트)·담당자(셀렉트)·시작·마감(날짜)이 canEdit일 때만 열리고 **상태 셀렉트는 canEdit과 무관하게 항상 열린다**(담당자도 바꿀 수 있는 유일한 컬럼). 자식을 가진 묶음 행은 시작·마감 인라인 편집을 별도 가드로 차단한다. 마감 셀은 dhtmlx의 배타적 종료를 하루 보정해 표시하고 마감 초과 행은 제목·마감 셀을 에러색으로 강조한다 | P1 |
| **F-BOARD-16** | 간트 바 드래그·리사이즈 기간 조정(마감 시각 보존·set_task_dates) | 바 본체 드래그로 시작·마감을 함께 이동하고 좌/우 핸들로 한쪽만 조정한다. 커밋은 set_task_dates RPC 1회이며 **간트는 날짜 축만 다루고 시(hour)를 만들지 않는다** — 기존 due_at의 로컬 시를 뽑아 되꽂고 분·초를 0으로 절사하므로 18시 마감 태스크를 끌면 날짜만 바뀌고 18시가 그대로 남는다. 마감이 없던 태스크에 새로 생기면 기본 18시를 쓴다. 폭이 하루인 이동은 원본의 null을 보존해 시작일만 있던 태스크가 드래그만으로 마감을 갖지 않게 한다. 묶음 행은 드래그 자체가 막힌다. 역전은 board.invalid_date_range(422), 권한 위반은 tasks_column_guard의 team.field_locked(403)이며 성공 시 TASK_DUE_CHANGED 알림이 발화한다 | P1 |
| **F-BOARD-17** | 간트 의존 링크 생성·타입 변경·삭제(task_links) | 바 끝의 점을 다른 태스크로 끌어 선후행 의존을 만든다(canEdit 전용). 링크 종류는 FS·SS·FF·SF 4종이고 dhtmlx 유선값 0~3과 앱이 매핑한다. 삭제는 링크 더블클릭 → "의존관계 {A} – {B} 삭제하시겠습니까?" 확인이다(문안은 한국어 로케일 키 조합). 커밋은 이벤트마다가 아니라 단일 재조정으로 모아 신규는 INSERT·종류 변경은 UPDATE·사라진 것은 DELETE로 보낸다. **RPC를 두지 않고 task_links를 직접 DML**한다 — 서버 계산이 없고 무결성은 트리거·제약이, 권한은 RLS가 끊기 때문이다. created_by는 클라이언트가 보내지 않고 컬럼 기본값 auth.uid()가 채우며 RLS가 동일성을 재강제한다. 실행 취소로 되살아난 링크는 원래 서버 id를 그대로 실어 화면·DB가 어긋나지 않게 한다 | P0 |
| **F-BOARD-18** | 간트 링크 가드 3+3종·서버 거부 시 강제 재적용 롤백 | 클라이언트 선검증은 **3종**이다 — 자기 참조("태스크를 자기 자신과 연결할 수 없습니다.")·중복("이미 연결된 두 태스크입니다.")·순환("선후 관계가 순환됩니다. 이미 반대 방향으로 이어져 있습니다."). **팀 경계는 선검증에 없고 서버가 끊는다** — task_links_guard(definer)가 양쪽 태스크 존재·팀 동일·순환을 검사해 각각 common.not_found·board.link_cross_team·board.link_cycle을 던지고, 제약이 board.link_duplicate(쌍 유니크)·board.link_self(자기참조 CHECK)를, RLS가 board.link_forbidden을 낸다. 거부 시 토스트 → 캐시 무효화 → **강제 재적용 신호** 순으로 롤백한다 — 무효화만으로는 재조회 결과가 기존과 같아 참조가 바뀌지 않아 화면에 유령 링크가 남는다(2026-07-31 실측). 서버 가드가 definer인 근거는 RLS로 가려진 링크를 못 보면 보이지 않는 링크를 지나는 순환을 통과시키기 때문이다 | P0 |
| **F-BOARD-19** | 간트 실행 취소·다시 실행(30단계·편집 권한 전용) | 태스크·링크의 추가·수정·삭제·이동을 최대 30단계까지 되돌리고 다시 실행한다. 툴바 버튼은 canEdit일 때만 렌더하고 되돌릴 이력이 없으면 비활성이다(편집 권한이 없으면 되돌릴 조작 자체가 없다). 다시 그리기·담당자별 그룹핑 전환 주변에서 스택을 손수 보존해 조작 이력이 지워지지 않게 한다. 되돌림은 화면 모델만이 아니라 재조정을 통해 DB까지 반영된다 | P1 |
| **F-BOARD-20** | 간트 담당자별 그룹핑·리소스 부하 뷰 | 툴바 칩 2개로 켠다. 그룹핑은 담당자별 머리글 행으로 트리를 묶고, 부하 뷰는 하단에 담당자 × 날짜 히스토그램을 붙여 그 날짜에 걸친 담당 태스크 **수**를 센다(태스크에 배정 시간 필드가 없으므로 시간이 아니라 건수를 센다 — 제한 시간은 폐지됐다). 임계치 3건 초과 셀은 에러색으로 강조하고 비근무일은 용량 0으로 둔다 | P2 |
| **F-BOARD-21** | 간트 시각 표현(오늘 마커·비근무일 음영·마감 초과 강조·상태별 바 색·툴팁) | 다시 그릴 때마다 오늘 마커를 세우고, 주말과 공휴일의 합집합을 비근무일로 음영 처리한다(**일 줌에서만** 칠하며 dhtmlx의 근무시간 계산은 켜지 않는다 — 켜면 기간 계산이 데이터를 바꾼다). 마감 초과는 날짜가 아니라 **시각 경과**로 판정해 바에 에러색 테두리를 덧입힌다(상태색을 뺏지 않는다). 바 색은 상태 4종으로 갈리고 묶음 행·그룹 머리글은 별도 스타일이다. 툴팁은 제목·담당/상태/우선순위/난이도·기간·(묶음 행·한쪽 날짜만·마감 초과) 사유·진행률·"더블클릭하면 상세가 열립니다" 순으로 조립하며 다이얼로그가 떠 있으면 강제로 숨긴다 | P1 |
| **F-BOARD-22** | 간트 묶음 행 롤업(합집합 기간·자식 완료 비율 진행률·드래그 차단) | 자식이 있는 태스크의 바는 자기 기간과 자손 기간의 합집합으로 그리고 이동·리사이즈를 막는다(표시 전용). 진행률은 잎 노드가 상태 파생값(대기·예정 0 · 진행 0.5 · 완료 1)이고 묶음 행은 자식 완료 비율이다 — **투입/제한 시간 진행률 오버레이는 폐지**됐다. 기간이 없는 잎은 행에서 빠지고, 기간이 있는 자손을 가진 조상은 남는다. 담당자 필터를 걸면 매칭 노드의 조상을 함께 남겨 트리가 무너지지 않게 한다 | P1 |
| **F-BOARD-23** | 간트 빈 상태 2종·스켈레톤·역할별 하단 안내 | ①기간이 설정된 태스크 없음 ②필터 담당자의 태스크 없음(+"필터 해제") 2분기 빈 상태와, 툴바·그리드 자리 스켈레톤을 제공한다. 하단 안내는 공통 문장(바 끌기·끝점 잇기·더블클릭 상세·Ctrl+휠 확대) 뒤에 역할별 문장이 붙는다 — 편집 권한이 있으면 "진행률은 상태에서 파생한 표시값입니다.", 없으면 "기간·의존관계 편집은 팀 리더·관리자만 할 수 있습니다." | P2 |
| **F-BOARD-24** | WBS 계층 트리 표·자동 코드·접기/펼치기·카운트(7열) | 전 태스크를 parent_id로 트리화해 **코드·제목·담당자·난이도·상태·기간·액션 7열**로 렌더한다(제한 시간 열은 폐지). 코드(1 / 1.2 / 1.2.1)는 저장하지 않고 표시 시 계산하며 형제 정렬은 sort_key ↑ + id tie-break다. 개별/전체 접기·펼치기와 "전체 N개 · 표시 M개"(필터·접힘 반영) 카운트를 제공한다 | P1 |
| **F-BOARD-25** | WBS 인라인 편집(제목·담당·난이도·상태·기간+시) | 제목(blur/Enter 저장)·담당자(reassign_task RPC)·난이도(별점 즉시 저장)·상태(셀렉트 즉시)·기간(시작·마감 date 두 입력은 blur, 마감 시 셀렉트는 change 시점에 set_task_dates 1회로 함께 전송)을 인라인 편집한다. **제목·담당자·난이도·기간은 그 팀 리더·ADMIN 전용**이고 담당자 본인에게 열리는 것은 **상태 하나**다(0650). 권한이 없으면 읽기 표시로 대체되고 버튼 툴팁이 사유를 알린다. 마감 시 셀렉트는 마감일이 비면 비활성이다 | P1 |
| **F-BOARD-26** | WBS 하위 추가·승격·강등(3단계 상한·사유 툴팁) | 하위 추가는 add_subtask RPC(부모의 team_id·담당자 상속, sort_key는 담당자 BACKLOG 맨 뒤)로, 승격은 조부모의 자식으로, 강등은 직전 형제의 자식으로 이동한다. 3단계 계층 상한·권한 없음은 비활성 + 사유 툴팁으로 안내하며 최종 판정은 tasks_hierarchy_guard(자기참조·순환·3단계 초과 → board.invalid_hierarchy/422)다. **하위 추가·계층 이동은 LEADER·ADMIN 전용**이며 parent_id 자체도 잠금 컬럼이다 | P1 |
| **F-BOARD-27** | WBS 롤업 요약·필터 조상 유지·상세 진입·빈 상태 | 자식이 있는 행에 "완료수/총수"와 후손 기간(min start~max due) 롤업 칩을 표시하고, 담당자 필터 적용 시 매칭 노드의 조상 행을 함께 남겨 고아 목록을 방지한다. 행의 상세 열기 버튼으로 제자리 상세를 열며, 0건이면 "태스크를 추가해 주세요", 필터 결과만 0건이면 "조건에 맞는 태스크가 없습니다"를 보인다 | P2 |
| **F-BOARD-28** | 태스크 메타 잠금 9컬럼의 화면 선반영(팀원=상태 전용 편집) | tasks_column_guard가 잠그는 9컬럼(담당자·팀·난이도·시작일·마감 시각·우선순위·제목·설명·상위)을 화면 3표면이 같은 모양으로 선반영한다 — 태스크 상세 정보 탭·WBS 행·간트 그리드 모두 **팀원에게는 상태 컨트롤 1개만** 열고 나머지는 읽기 표시로 잠근다. sort_key는 의도적으로 잠그지 않는다(상태 변경과 같은 UPDATE에 실려 잠그면 팀원의 상태 변경 자체가 막힌다). 팀 이동은 리더로도 부족하고 관리자만 가능하다. 화면 게이트는 사용성 선반영이고 최종 강제는 트리거이며 우회 시 team.field_locked(403)로 되돌아온다 | P0 |
| **F-TASK-01** | 태스크 상세 다이얼로그(5탭·3상태·상하위 전환 칩·닫기) | TASK-DETAIL(/board?task={id} 제자리 패널)이 정보·기록·이슈·첨부·댓글 5탭으로 구성된다. 조회 중 스켈레톤, null(삭제됐거나 가시 범위 밖)이면 "태스크를 찾을 수 없습니다"다. 상하위 전환 칩(↑·↳)으로 다이얼로그를 닫지 않고 대상만 전환하며 "닫기"·헤더 X·바깥 클릭(삭제 중 제외)으로 닫는다. 삭제 확인은 팝업을 겹치지 않고 액션 줄 인라인 전환으로 처리한다 | P0 |
| **F-TASK-02** | 상태 인라인 변경(전원 — 팀원의 유일한 편집 축) | 상태 셀렉트는 권한 분기 **밖**에 있어 담당자 본인·리더·관리자 모두 즉시 변경할 수 있다. DONE이면 완료 시각 캡션을 보조 문안으로 붙인다(completed_at은 sync_completed_at 트리거가 상태와 lockstep으로 관리하며 DONE 이탈 시 해제된다). 비리더에게는 정보 탭 하단에 "진행 상태만 변경할 수 있습니다 — 제목·설명·우선순위·난이도·마감일·담당자는 팀 리더가 관리합니다" 캡션이 붙는다 | P0 |
| **F-TASK-03** | 리더·admin 전용 필드 편집·잠금(제목·설명·우선순위·마감 날짜+시·담당자·난이도) | 제목(클릭→입력, blur 저장, 1~100자)·설명(2줄 TextArea, 바깥 클릭 시 저장)·우선순위(셀렉트 즉시)·마감(날짜 blur + 시 셀렉트 change, 날짜가 비면 시 셀렉트 비활성)·담당자(reassign_task RPC — "변경하면 기존 기록의 태스크 연결이 해제됩니다")·난이도(별점 즉시)를 **그 팀 리더·ADMIN**이 편집하며, 권한이 없으면 각각 읽기 블록·읽기 전용 별점으로 잠긴다. **제한 시간 필드는 없다**(estimated_minutes 삭제). 최종 거부는 tasks_column_guard의 team.field_locked(403)다 | P0 |
| **F-TASK-04** | 이슈 승격 체인(파생) 시각화 | 이 태스크가 어떤 이슈에서 파생됐는지를 상세 상단의 "파생" 줄이 사슬로 보인다 — task_promotion_chain 함수가 근원까지 거슬러 올라간 계보를 depth 순으로 반환하고 화면은 칩과 화살표로 잇는다(사슬 길이가 2 미만이면 렌더하지 않는다). 근원 칩에는 깃발 아이콘과 "이 사슬이 시작된 업무입니다" 툴팁이, 마지막 칩에는 "현재" 표기가 붙고, 화살표 툴팁은 "이 업무의 이슈로 다음 업무가 만들어졌습니다"와 그 이슈 내용을 함께 보인다. 중간 칩을 누르면 같은 다이얼로그에서 그 태스크로 전환한다. 이 함수는 security invoker라 RLS 가시 범위 밖의 조상은 사슬에 나타나지 않는다 | P1 |
| **F-TASK-05** | 투입 시간 배너·연결 기록 목록(본인 기록 한정·쪽 나눔) | "기록" 탭 상단에 투입 시간과 산식 문안("연결 기록 수 × 30분")을 보인다 — **제한 시간 대비 진행 바는 폐지**됐다. 연결된 **본인** 기록만 최신순 3건씩(시각·카테고리 점·메모) 쪽 나눔으로 표시하며 카테고리가 없으면 "미분류"로 폴백한다. 타인 태스크를 열어도 본인 기록만 보인다 | P1 |
| **F-TASK-06** | 이슈 보고·목록(미해결 우선·배지·빈 상태 분기) | OPEN을 앞세운 단일 목록을 2건씩 쪽 나눔한다. 1~1000자로 OPEN 이슈를 등록하며(reporter_id=세션 사용자, user_id=태스크 담당자) 담당자·보고자·관할 리더·ADMIN이 조회한다. 보고 권한은 **담당자 본인 또는 관할 리더·ADMIN**이다. 미해결 개수는 헤더에 "미해결 n"(없으면 총 건수)으로, 빈 상태는 보고 권한 유무에 따라 문구가 갈린다 | P0 |
| **F-TASK-07** | 이슈 해결 처리(처리 내용 1회 기록·재오픈 불가·이력 표시) | "해결 처리" → 그 자리에서 처리 내용 입력(선택·최대 1000자, "기록 후 수정 불가") → "해결 확정". resolved_by·resolved_at은 트리거가 세션 사용자·현재 시각으로 **강제 세팅**하고(클라이언트 위조 차단) 처리 내용은 NULL→값 1회만 허용하며 RESOLVED에서 다른 상태로의 재오픈도 트리거가 막는다. **보고자 본인 또는 관할 리더·ADMIN**이 처리하고 "M월 d일 HH:mm 해결됨 · 처리자 — 처리 내용"으로 이력을 표시한다 | P0 |
| **F-TASK-08** | 이슈 → 태스크 승격(자동 해결 없음·승격 태스크 열기) | "이슈 내용을 제목·설명으로 하는 새 태스크를 같은 팀의 〈담당자〉 담당으로 생성합니다. 이슈가 해결 처리되지는 않습니다" 인라인 확인 후 promote_issue_to_task RPC를 호출한다. 제목은 내용 100자 절단, 설명은 전문이며 재승격은 team.issue_already_promoted(409)로 거부한다. **관할 리더·ADMIN 전용**이며 "승격 태스크 열기" 링크로 같은 다이얼로그에서 그 태스크를 연다. 승격 사실은 원 이슈의 승격 대상 연결로 남아 F-TASK-04의 체인 원천이 된다 | P1 |
| **F-TASK-09** | 태스크 댓글(평면·수정/삭제 불가·이슈 논의 표식) | 전량을 오래된 순 3건씩 쪽 나눔한다(이니셜 아바타·이름·시각·본문). 이슈에 연결된 댓글에 "이슈 논의" 표식을 달고, 1~1000자로 작성하며(태스크가 보이면 작성 가능) task_comments에 UPDATE·DELETE 정책이 없어 등록 후 수정·삭제가 원천적으로 불가능하다("정정은 새 댓글"). 대댓글·멘션은 없다 | P1 |
| **F-TASK-10** | 태스크 첨부(업로드 검증·60초 서명 URL 다운로드·삭제) | 업로드 순 3건씩 목록(MIME 아이콘·용량·업로드 시각·본인 업로드 표기)을 보인다. Storage task-files(비공개) 버킷에 저장하며 선검증 4종(10MB 초과→422·빈 파일/파일명 길이→400·허용 MIME 13종 밖→422·확장자-MIME 불일치→400)을 거친다. **업로드는 관할 리더·ADMIN 전용**(UI 게이트 없음, task_attachments_insert RLS로 최종 강제)이며 다운로드는 누른 시점에만 수명 60초 서명 URL을 발급한다. 삭제는 업로더 본인 또는 관할 리더·ADMIN이며 확인은 팝업이 아니라 행 인라인 전환이다 | P1 |

---

## 상태 전이

```
BACKLOG ↔ PLANNED ↔ IN_PROGRESS ↔ DONE   (드래그 또는 카드 메뉴로 자유 이동)
DONE 진입 → completed_at 기록 / DONE 이탈 → completed_at 해제 (sync_completed_at 트리거)
BACKLOG·PLANNED 상태 + 태스크 연결 기록 저장 → IN_PROGRESS 자동 전이 (auto_start_task 트리거)
전 전이는 task_activities에 append-only로 남는다
```

| 상태(앱 표시) | DB enum(task_status) | 의미 |
|------|------|------|
| BACKLOG | BACKLOG | 대기 |
| PLANNED | **TODO** | 예정·미착수 — move_task RPC 호출 전에 도메인 값 PLANNED를 DB enum 값 TODO로 변환한다 |
| IN_PROGRESS | IN_PROGRESS | 진행 |
| DONE | DONE | 완료 — completed_at 자동 기록 |

---

## 의존 링크 모델 (task_links · 0680)

| 항목 | 규칙 |
|------|------|
| 축 | tasks.parent_id(포함 관계)와 **다른 축**이다. parent_id는 WBS 계층, task_links는 간트 선후행 의존이다 |
| 컬럼 | id · source_id(선행) · target_id(후행) · link_type · created_by · created_at **6컬럼**. 화살표 방향은 source → target이다 |
| 종류 | task_link_type enum **4종** — FS(종료-시작) · SS(시작-시작) · FF(종료-종료) · SF(시작-종료). 기본값 FS |
| 지연(lag) | **컬럼을 두지 않는다** — 자동 스케줄링을 켜지 않으므로 죽은 컬럼을 만들지 않는다 |
| 무결성 | 쌍 유니크(source, target) · 자기참조 CHECK · 양쪽 태스크 존재 · 팀 동일 · 순환 없음. 앞 둘은 제약, 뒤 셋은 task_links_guard(definer)가 본다 |
| 권한 | 쓰기 축이 start_date·due_at과 **동일**하다(그 팀 리더·관리자). 링크는 일정 제약이므로 기간과 같은 축이어야 한다 |
| 읽기 | 양쪽 태스크가 모두 보이는 사용자에게만 보인다 |
| 삭제 전파 | 어느 쪽 태스크가 지워져도 CASCADE로 함께 사라진다 |

---

## 이슈 흐름

```
담당자(또는 관할 리더) 이슈 보고 (F-TASK-06) — 담당자·팀 리더 전원에 ISSUE_REPORTED 알림
  → 이슈 스레드에서 댓글로 논의 (F-TASK-09 — 이슈 연결 댓글)
  → 보고자 또는 관할 리더·ADMIN이 해결 처리 (F-TASK-07)
       status RESOLVED + resolved_by · resolved_at 트리거 강제 + resolution 1회 기록 → 보고자에 ISSUE_RESOLVED
       이미 기록된 처리 내용의 변경 → task.issue_resolution_immutable(403)
  → 또는 관할 리더·ADMIN이 태스크로 승격 (F-TASK-08)
       promote_issue_to_task → 새 태스크 생성 + 원 이슈에 승격 대상 연결 + 새 담당자에 TASK_ASSIGNED
       이미 승격된 이슈의 재승격 → team.issue_already_promoted(409)
       승격 계보는 새 태스크 상세의 "파생" 사슬로 추적된다 (F-TASK-04)
```

이슈는 담당자 본인의 단일 태스크에 종속한다. 이력 보존을 위해 이슈 삭제 경로를 두지 않으며 본문(content)·처리 내용(resolution) 모두 기록 후 불변이다.

---

## 관련 테이블

**tasks**(team_id·created_by·difficulty·start_date·**due_at**·parent_id·sort_key — due_date·estimated_minutes는 0630에서 삭제) · **task_links**(선후행 의존 · 0680 신설) · **work_log_entries**(task_id 연결·투입 시간 집계) · **task_issues**(승격 대상 연결·처리 내용 resolution 포함) · **task_comments**(태스크 진행 코멘트·이슈 논의) · **task_attachments**(첨부 메타 원장 — 실물은 task-files 비공개 Storage 버킷) · **task_activities**(append-only 이력) · **teams** · **profiles**(담당자 표시)

RPC **7종**: **move_task** · **set_task_dates** · **add_subtask** · **reassign_task**(security definer) · **promote_issue_to_task** · **stats_task_minutes** · **task_promotion_chain**(security invoker). task_links는 RPC 없이 직접 DML한다.
트리거: **sync_completed_at** · **auto_start_task** · **tasks_hierarchy_guard** · **tasks_column_guard** · **task_issues_guard** · **task_links_guard** · **task_activity_log** · **notify_task_activity** · **notify_task_issue** · **notify_task_comment** · **notify_task_attachment**. 정본은 [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| board.invalid_hierarchy | 422 | 자기참조·순환 참조·3단계 초과 계층 조작(F-BOARD-26) |
| board.invalid_date_range | 422 | 마감 < 시작(F-BOARD-16·25) |
| board.link_cross_team | 422 | 서로 다른 팀의 태스크 연결 시도(F-BOARD-18) — 유선은 PostgREST가 400, 앱이 422로 다시 매긴다 |
| board.link_cycle | 422 | 선후 관계 순환(F-BOARD-18) — 클라이언트 선검증과 서버 가드가 같은 문안을 쓴다 |
| board.link_duplicate | 409 | 같은 (선행, 후행) 쌍 중복 연결(F-BOARD-18) |
| board.link_self | 422 | 자기 자신과의 연결(F-BOARD-18) |
| board.link_forbidden | 403 | 의존 링크 편집 권한 없음 — RLS 거부(F-BOARD-17·18) |
| team.field_locked | 403 | 태스크 메타 잠금 **9컬럼**(담당자·팀·난이도·시작일·마감 시각·우선순위·제목·설명·상위)을 관할 리더·ADMIN이 아닌 사용자가 변경(F-BOARD-16·25·28) |
| team.reassign_blocked | 409 | reassign_task RPC를 거치지 않은 담당자 직접 UPDATE(F-BOARD-25) |
| team.not_member | 403 | 담당자로 지정한 사용자가 그 팀 소속이 아님(F-BOARD-02) |
| team.assignment_requires_team | 422 | 타인을 담당자로 지정하면서 팀을 지정하지 않은 태스크 생성 시도(F-BOARD-02) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도(F-TASK-08) |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도(F-TASK-06) |
| task.issue_resolution_immutable | 403 | 이미 기록된 이슈 처리 내용의 변경 시도(F-TASK-07) |
| task.issue_forbidden | 403 | 이슈 보고·승격 권한 없음(F-TASK-06·08) |
| task.comment_forbidden | 403 | 가시 범위 밖 태스크에 대한 댓글 작성 시도(F-TASK-09) |
| task.attachment_forbidden | 403 | 업로드·삭제 권한 없음(F-TASK-10) |
| task.attachment_too_large | 422 | 첨부 용량 상한(10MB) 초과(F-TASK-10) |
| task.attachment_type_not_allowed | 422 | 허용 MIME 13종 밖 첨부 시도(F-TASK-10) |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행) · 링크 대상 태스크 부재(F-BOARD-18) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [03_worklog.md](./03_worklog.md) | 기록 항목의 태스크 연결·투입 시간 집계·자동 착수(F-LOG-06·07·08) |
| [02_dashboard.md](./02_dashboard.md) | 진행 중 태스크 위젯과 제자리 상세 다이얼로그 공유(F-DASH-05) |
| [08_efficiency.md](./08_efficiency.md) | 납기 준수율(45)·이행 난이도 비중(25)의 산출 근거(난이도·마감 시각·완료 시각). 폐지된 계획 이행률·공수 정확도는 더 이상 이 도메인을 입력으로 쓰지 않는다 |
| [14_team.md](./14_team.md) | 업무 할당·재지정·미해결 이슈 집계·팀원 현황 표 배지(F-TEAM-04·07) |
| [15_notifications.md](./15_notifications.md) | 배정·마감 변경·상태 변경·이슈·댓글·첨부의 알림 발화 트리거(kind 9종) |
| [09_settings.md](./09_settings.md) | 카테고리 전사 공용 세트가 기록 항목을 통해 태스크 집계에 반영된다 |
| [11_common.md](./11_common.md) | 모달 단일 레이어·쪽 나눔·실시간 구독 코어 규약(F-CMN-07·09) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 태스크 메타 잠금 9컬럼·의존 링크 쓰기 축의 정본 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/07_board_tasks.md](../03_requirements/07_board_tasks.md)
- 화면 정본: [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md)
- 데이터 정본: [../05_database/04_tasks.md](../05_database/04_tasks.md)
- API 정본: [../06_api/06_board_tasks.md](../06_api/06_board_tasks.md) · [../06_api/12_team.md](../06_api/12_team.md)
- 권한 매트릭스: [12_permission_matrix.md](./12_permission_matrix.md)
