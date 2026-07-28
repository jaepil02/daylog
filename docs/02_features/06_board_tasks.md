# BOARD·TASK — 보드·태스크

> **대상**: 보드·태스크(BOARD·TASK) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/board · daylog/src/components/board · daylog/src/lib/data/mutations/tasks.ts · daylog/src/lib/data/mutations/team.ts · daylog/src/lib/data/mutations/comments.ts · daylog/src/lib/data/mutations/attachments.ts

/board를 업무 허브로 두고 칸반(BOARD-KANBAN)·간트(BOARD-GANTT)·WBS(BOARD-WBS) 3탭을 얹는다. 세 뷰 모두 tasks 단일 정본의 표현이라 뷰 사이에 동기화할 대상이 없고, URL 쿼리(?task=)로 여는 제자리 상세 패널(TASK-DETAIL)이 정보·기록·이슈·첨부·댓글 5탭을 모은다. 카드 순서는 numeric fractional ordering(sort_key)으로 관리해 이동 시 1행만 갱신한다. **태스크의 생성·삭제·기간(시작일·마감일)·난이도·제한 시간·담당자 재지정은 그 팀 리더·관리자 전용**이고 팀원은 할당받은 태스크의 상태·제목·설명·우선순위를 편집하며 이슈를 보고·해결하고 댓글·첨부를 다룬다. 업무 기록과의 연결은 슬롯이 아니라 기록 항목(work_log_entries) 단위이며, 항목의 투입 분을 합산해 태스크 실투입 시간을 만든다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-BOARD-01** | 업무 허브 3탭·경로별 헤더(URL=탭 상태) | /board·/board/gantt·/board/wbs 3탭이다. URL이 곧 탭 상태라 딥링크·뒤로가기가 보존되며 경로별로 페이지 헤더 제목·설명이 바뀐다 | P0 |
| **F-BOARD-02** | 태스크 생성(다이얼로그·리더/admin 게이트·난이도 별점) | 팀(2개 이상일 때만 셀렉트)·제목(1~100자)·설명·상태·우선순위·마감일·제한 시간(1 이상 정수 분)·난이도(1~5 별점)·담당자를 입력한다. **LEADER·ADMIN 전용**(UI+RLS) — 담당자의 팀 소속은 tasks_column_guard가 team.not_member로 최종 강제한다. sort_key는 대상 상태 컬럼 최대+1000이며 생성 시 담당자에게 TASK_ASSIGNED 알림이 발화한다 | P0 |
| **F-BOARD-03** | 담당자 필터 칩(리더 — 3뷰 동시 적용) | 리딩 첫 팀의 팀원 칩(리더·admin 전용, UI만). 하나를 고르면 칸반·간트·WBS 3뷰가 동시에 그 담당자 태스크만 표시하며 탭 전환에도 선택이 유지된다 | P1 |
| **F-BOARD-04** | 제자리 태스크 상세 열기(?task= 정본·구 라우트 호환) | 카드·바·행 클릭 시 라우트 이동 없이 URL 쿼리 ?task=<id>로 상세 다이얼로그를 연다(열기=push, 닫기=replace). 구 /board/[id] 딥링크는 /board?task={id}로 서버 리다이렉트한다 | P0 |
| **F-BOARD-05** | 팀 태스크 실시간 동기화(realtime 무효화) | 소속된 모든 팀(MEMBER 포함)마다 team-tasks:{teamId} realtime 채널을 구독해 tasks 전 이벤트에서 캐시를 무효화한다(페이로드는 쓰지 않고 재조회로 RLS를 다시 통과시킨다). 3뷰가 구독 1세트를 공유한다 | P1 |
| **F-BOARD-06** | 칸반 4열 보드·상태별 개수 배지 | 대기(BACKLOG)·예정(PLANNED)·진행(IN_PROGRESS)·완료(DONE) 4열, status→sort_key→id 순 배치다. 헤더에 카운트 배지를 달고 비면 "태스크를 추가해 보세요"를 보인다 | P0 |
| **F-BOARD-07** | 카드 드래그 상태·순서 변경(move_task 낙관·환산·롤백) | 즉시 낙관 배치 후 move_task RPC가 목표 인덱스 앞뒤 이웃 sort_key의 중간값(numeric)을 산출해 그 1행의 status·sort_key만 갱신한다. 필터가 걸려 있으면 화면 배열 인덱스를 전체 컬럼 기준 인덱스로 환산하고, 제자리 드롭이면 요청을 생략한다. 실패 시 낙관 오버라이드를 폐기해 서버 스냅샷으로 롤백하고 토스트를 띄운다 | P0 |
| **F-BOARD-08** | 카드 상세 열기·컨텍스트 메뉴(수정·상태 이동·삭제) | 카드 클릭으로 상세를 열고 ⋮ 메뉴에서 "수정"(상세 진입)·4개 상태 이동(현재 상태 비활성)·"삭제"를 제공한다 | P1 |
| **F-BOARD-09** | 카드 메타 표시(우선순위·마감·투입/예상·첨부·이슈) | 우선순위 배지(HIGH/MEDIUM/LOW → error/warning/neutral)·마감일 칩(오늘 강조·지난 날짜 "지남", DONE은 강조 안 함)·"투입 Xh / 예상 Yh"·첨부 수·미해결 이슈 수를 표시한다. 첨부·이슈 수는 집계 조회 1회로 전 카드를 채운다(N+1 금지) | P1 |
| **F-BOARD-10** | 컬럼 인라인 빠른 추가(연속 추가) | 컬럼 하단 "+ 태스크 추가"로 제목만(100자) 입력해 연속 추가한다(성공 시 입력만 비우고 열린 채 유지, Esc로 닫힘). **LEADER·ADMIN 전용**(UI+RLS) | P1 |
| **F-BOARD-11** | 태스크 삭제(확인·기록 보존·부속 CASCADE) | "'제목' 태스크를 삭제할까요? / 연결된 업무 기록은 보존됩니다" 확인 후 삭제한다. work_log_entries.task_id는 FK SET NULL이라 시간·카테고리·메모는 남고 연결만 끊기며, 이력·댓글·첨부 메타는 CASCADE로 함께 지워진다. **관할 리더·ADMIN 전용**(tasks_delete=is_my_member) | P0 |
| **F-BOARD-12** | 칸반 로딩·필터 빈 상태 | 4컬럼 × 카드 자리 스켈레톤과, 필터 결과 0건이면 "선택한 담당자의 태스크가 없습니다" + "필터 해제"를 데이터 부재와 구분해 보인다 | P1 |
| **F-BOARD-13** | 간트 기간 프리셋(주/월)·이동·헤더(주말·오늘) | 주(월요일 시작 7일)·월(1일~말일) 프리셋을 전환하고 이전/다음 기간 이동(주 ±7일·월 ±1개월)·오늘로 이동을 제공한다. 일자 헤더는 주말 음영·오늘 열 강조를 두고 오늘 열 중앙에 세로선을 그린다 | P1 |
| **F-BOARD-14** | 간트 바 드래그·리사이즈 — 기간 조정(set_task_dates·클램프·낙관) | 바 본체 드래그로 시작·마감을 함께 이동(설정돼 있던 날짜만), 좌/우 핸들로 시작일·마감일만 개별 조정한다. pointerup 시 set_task_dates RPC로 한 UPDATE에 반영하며 창 이탈은 "최소 하루는 겹치는" 범위로 클램프한다. **그 팀 리더·ADMIN 전용**(RLS만 — 바 UI 자체는 권한 분기가 없고 tasks_column_guard가 team.field_locked/403으로 최종 거부). 역전은 클라 선검증(422) + DB board.invalid_date_range이며 성공 시 TASK_DUE_CHANGED 알림이 발화한다 | P1 |
| **F-BOARD-15** | 간트 부모 롤업·진행률 오버레이·잘림·부분 날짜 | 자식이 있는 태스크의 바는 자신+자식 유효 기간의 min~max 합집합으로 그리고 드래그를 막는다(표시만). 자식이 전부 DONE이면 "완료 가능" 배지를 달되 자동 완료 전이는 하지 않는다. 바 내부에 투입 분/제한 시간 진행률 오버레이(cap 100%)를 그리고, 창 밖으로 잘리는 부분은 라운딩을 없애며 한쪽 날짜만 있는 태스크는 그 날짜 하루짜리 바로 그린다 | P1 |
| **F-BOARD-16** | 간트 빈 상태 3분기·스켈레톤 | ①기간 설정 태스크 없음 ②필터 담당자의 기간 태스크 없음(+필터 해제) ③이 창에 표시할 태스크 없음(+오늘로 이동) 3분기 빈 상태와 로딩 스켈레톤을 제공한다 | P2 |
| **F-BOARD-17** | WBS 계층 트리 표·자동 코드·접기/펼치기·카운트 | 전 태스크를 parent_id로 트리화해 코드·제목·담당자·난이도·제한시간·상태·기간 8열 표로 렌더한다. 코드(1 / 1.2 / 1.2.1)는 저장하지 않고 표시 시 계산하며 형제 정렬은 sort_key ↑ + id tie-break다. 개별/전체 접기·펼치기와 "전체 N개 · 표시 M개"(필터·접힘 반영) 카운트를 제공한다 | P1 |
| **F-BOARD-18** | WBS 인라인 편집(제목·담당·난이도·제한·상태·기간) | 제목(blur/Enter 저장)·담당자(reassign_task RPC — 앱 RPC 중 유일한 security definer)·난이도(별점 즉시 저장)·제한시간(숫자 blur/Enter)·상태(셀렉트 즉시)·기간(두 date 입력을 blur 시점에 set_task_dates 1회로 함께 전송)을 인라인 편집한다. **담당자·난이도·제한시간·기간은 그 팀 리더·ADMIN 전용**이며 권한 없으면 읽기 표시로 대체된다 | P1 |
| **F-BOARD-19** | WBS 하위 추가·승격·강등(3단계 상한·사유 툴팁) | 하위 추가는 add_subtask RPC(부모의 team_id·담당자 상속, sort_key는 담당자 BACKLOG 맨 뒤)로, 승격은 조부모의 자식으로(parent_id UPDATE), 강등은 직전 형제의 자식으로 이동한다. 3단계 계층 상한·권한 없음은 비활성 + 사유 툴팁으로 안내하며 최종 판정은 tasks_hierarchy_guard(board.invalid_hierarchy/422)다. **하위 추가는 LEADER·ADMIN 전용** | P1 |
| **F-BOARD-20** | WBS 롤업 요약·필터 조상 유지·상세 진입·빈 상태 | 자식이 있는 행에 "완료수/총수"와 후손 기간(min start~max due) 롤업 배지를 표시하고, 담당자 필터 적용 시 매칭 노드의 조상 행을 함께 남겨 고아 목록을 방지한다. 행에서 ↗ 버튼으로 제자리 상세를 열며, 0건이면 "태스크를 추가해 주세요", 필터 결과만 0건이면 "조건에 맞는 태스크가 없습니다"를 보인다 | P2 |
| **F-TASK-01** | 태스크 상세 다이얼로그(5탭·3상태·상하위 전환 칩·닫기) | TASK-DETAIL(/board?task={id} 제자리 패널)이 정보·기록·이슈·첨부·댓글 5탭으로 구성된다. 조회 중 스켈레톤, null(삭제됐거나 가시 범위 밖)이면 "태스크를 찾을 수 없습니다"다. 상하위 전환 칩(↑·↳)으로 다이얼로그를 닫지 않고 대상만 전환하며 "닫기"·헤더 X·바깥 클릭(삭제 중 제외)으로 닫는다 | P0 |
| **F-TASK-02** | 필드 인라인 편집 — 제목·상태·우선순위·설명 | 제목(클릭→입력, blur 저장, 1~100자)·상태(셀렉트 즉시, DONE이면 완료 시각 캡션)·우선순위(셀렉트 즉시)·설명(2줄 TextArea, 바깥 클릭 시 저장)을 **담당자 본인 또는 관할 리더·ADMIN**이 편집한다. 실패 시 드래프트를 복원한다 | P0 |
| **F-TASK-03** | 리더 전용 필드 편집·잠금 — 마감·제한 시간·담당자(재지정 RPC)·난이도 | 마감일(date blur)·제한 시간(분 단위 blur)·담당자(reassign_task RPC — "변경하면 기존 기록의 태스크 연결이 해제됩니다")·난이도(별점 즉시)를 **그 팀 리더·ADMIN**이 편집하며 권한 없으면 각각 읽기 텍스트로 잠긴다("제한 시간·난이도·담당자는 팀 리더가 관리합니다" 안내). 마감일 변경은 UI 게이트 없이 tasks_column_guard가 최종 거부한다 | P0 |
| **F-TASK-04** | 투입 시간 배너·연결 기록 목록(본인 기록 한정·쪽 나눔) | "기록" 탭 상단에 투입 시간(제한 시간 있으면 진행 바, 없으면 "연결 기록 수 × 30분")을 보이고, 연결된 **본인** 기록만 최신순 3건씩(시각·카테고리 점·메모) 쪽 나눔으로 표시한다. 타인 태스크를 열어도 본인 기록만 보인다 | P1 |
| **F-TASK-05** | 이슈 보고·목록(미해결 우선·배지·빈 상태 분기) | OPEN을 앞세운 단일 목록을 2건씩 쪽 나눔한다. 1~1000자로 OPEN 이슈를 등록하며(reporter_id=세션 사용자, user_id=태스크 담당자) 담당자·보고자·관할 리더·ADMIN이 조회한다. 미해결 개수는 헤더에 "⚠ 미해결 n"(없으면 총 건수)으로, 빈 상태는 보고 권한 유무에 따라 문구가 갈린다 | P0 |
| **F-TASK-06** | 이슈 해결 처리(처리 내용 1회 기록·재오픈 불가·이력 표시) | "해결 처리" → 그 자리에서 처리 내용 입력(선택·최대 1000자, "기록 후 수정 불가") → "해결 확정". resolved_by·resolved_at은 트리거가 강제하고 처리 내용은 NULL→값 1회만 허용하며 재오픈은 불가능하다. **보고자 본인 또는 관할 리더·ADMIN**이 처리하고 "M월 d일 HH:mm 해결됨 · 처리자 — 처리 내용"으로 이력을 표시한다 | P0 |
| **F-TASK-07** | 이슈 → 태스크 승격(자동 해결 없음·승격 태스크 열기) | "이슈 내용을 제목·설명으로 하는 새 태스크를 같은 팀의 〈담당자〉 담당으로 생성합니다. 이슈가 해결 처리되지는 않습니다" 확인 후 promote_issue_to_task RPC를 호출한다. 제목은 content 100자 절단, 설명은 전문이며 재승격은 team.issue_already_promoted(409)로 거부한다. **관할 리더·ADMIN 전용**이며 "승격 태스크 열기" 링크로 같은 다이얼로그에서 그 태스크를 연다 | P1 |
| **F-TASK-08** | 태스크 댓글(평면·수정/삭제 불가·이슈 논의 표식) | 전량을 오래된 순 3건씩 쪽 나눔한다(이니셜 아바타·이름·시각·본문). issue_id가 붙은 댓글에 "🚩 이슈 논의" 표식을 달고, 1~1000자로 작성하며(태스크가 보이면 작성 가능) task_comments에 UPDATE·DELETE 정책이 없어 등록 후 수정·삭제가 원천적으로 불가능하다. 대댓글·멘션은 없다 | P1 |
| **F-TASK-09** | 태스크 첨부(업로드 검증·60초 서명 URL 다운로드·삭제) | 업로드 순 3건씩 목록(MIME 아이콘·용량·업로드 시각)을 보인다. Storage task-files(비공개) 버킷에 저장하며 선검증 4종(10MB 초과→422·빈 파일/파일명 길이→400·허용 MIME 13종 밖→422·확장자-MIME 불일치→400)을 거친다. **업로드는 관할 리더·ADMIN 전용**(UI 게이트 없음, task_attachments_insert RLS로 최종 강제)이며 다운로드는 누른 시점에만 수명 60초 서명 URL을 발급한다. 삭제는 업로더 본인 또는 관할 리더·ADMIN이다 | P1 |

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

## 이슈 흐름

```
담당자(또는 관할 리더) 이슈 보고 (F-TASK-05) — 담당자·팀 리더 전원에 ISSUE_REPORTED 알림
  → 이슈 스레드에서 댓글로 논의 (F-TASK-08 — issue_id 연결 댓글)
  → 보고자 또는 관할 리더·ADMIN이 해결 처리 (F-TASK-06)
       status RESOLVED + resolved_by · resolved_at + resolution 1회 기록 → 보고자에 ISSUE_RESOLVED
       이미 기록된 처리 내용의 변경 → task.issue_resolution_immutable(403)
  → 또는 관할 리더·ADMIN이 태스크로 승격 (F-TASK-07)
       promote_issue_to_task → 새 태스크 생성 + 원 이슈에 승격 대상 연결 + 새 담당자에 TASK_ASSIGNED
       이미 승격된 이슈의 재승격 → team.issue_already_promoted(409)
```

이슈는 담당자 본인의 단일 태스크에 종속한다. 이력 보존을 위해 이슈 삭제 경로를 두지 않으며 본문(content)·처리 내용(resolution) 모두 기록 후 불변이다.

---

## 관련 테이블

**tasks**(team_id·created_by·difficulty·estimated_minutes·start_date·due_date·parent_id·sort_key) · **work_log_entries**(task_id 연결·투입 시간 집계) · **task_issues**(승격 대상 연결·처리 내용 resolution 포함) · **task_comments**(태스크 진행 코멘트·이슈 논의) · **task_attachments**(첨부 메타 원장 — 실물은 task-files 비공개 Storage 버킷) · **task_activities**(append-only 이력) · **teams** · **profiles**(담당자 표시)

RPC: **move_task** · **set_task_dates** · **add_subtask** · **reassign_task**(security definer) · **promote_issue_to_task** · **stats_task_minutes**. 트리거: **sync_completed_at** · **auto_start_task** · **tasks_hierarchy_guard** · **tasks_column_guard** · **task_issues_guard** · **task_activity_log** · **notify_task_activity** · **notify_task_issue** · **notify_task_comment** · **notify_task_attachment**. 정본은 [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| board.invalid_hierarchy | 422 | 자기참조·순환 참조·3단계 초과 계층 조작(F-BOARD-19) |
| board.invalid_date_range | 422 | 마감일 < 시작일(F-BOARD-14) |
| team.field_locked | 403 | 팀 태스크의 담당자·팀·난이도·제한 시간·시작일·마감일 6컬럼을 관할 리더·ADMIN이 아닌 사용자가 변경(F-BOARD-14·18) |
| team.reassign_blocked | 409 | reassign_task RPC를 거치지 않은 담당자 직접 UPDATE(F-BOARD-18) |
| team.not_member | 403 | 담당자로 지정한 사용자가 그 팀 소속이 아님(F-BOARD-02) |
| team.assignment_requires_team | 422 | 타인을 담당자로 지정하면서 팀을 지정하지 않은 태스크 생성 시도(F-BOARD-02) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 시도(F-TASK-07) |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도(F-TASK-05) |
| task.issue_resolution_immutable | 403 | 이미 기록된 이슈 처리 내용의 변경 시도(F-TASK-06) |
| task.issue_forbidden | 403 | 이슈 보고·승격 권한 없음(F-TASK-05·07) |
| task.comment_forbidden | 403 | 가시 범위 밖 태스크에 대한 댓글 작성 시도(F-TASK-08) |
| task.attachment_forbidden | 403 | 업로드·삭제 권한 없음(F-TASK-09) |
| task.attachment_too_large | 422 | 첨부 용량 상한(10MB) 초과(F-TASK-09) |
| task.attachment_type_not_allowed | 422 | 허용 MIME 13종 밖 첨부 시도(F-TASK-09) |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [03_worklog.md](./03_worklog.md) | 기록 항목의 태스크 연결·투입 시간 집계·자동 착수(F-LOG-07·08) |
| [02_dashboard.md](./02_dashboard.md) | 진행 중 태스크 위젯(F-DASH-05) |
| [08_efficiency.md](./08_efficiency.md) | 계획 이행률·납기 준수율·공수 정확도의 산출 근거(난이도·제한 시간·완료 시각) |
| [14_team.md](./14_team.md) | 업무 할당·재지정·미해결 이슈 집계·팀원 현황 표 배지(F-TEAM-04·07) |
| [15_notifications.md](./15_notifications.md) | 배정·마감 변경·상태 변경·이슈·댓글·첨부의 알림 발화 트리거(kind 9종) |
| [09_settings.md](./09_settings.md) | 카테고리 전사 공용 세트가 기록 항목을 통해 태스크 집계에 반영된다 |
| [11_common.md](./11_common.md) | 모달 단일 레이어·쪽 나눔 규약 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/07_board_tasks.md](../03_requirements/07_board_tasks.md)
- 화면 정본: [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md)
- 데이터 정본: [../05_database/04_tasks.md](../05_database/04_tasks.md)
- API 정본: [../06_api/06_board_tasks.md](../06_api/06_board_tasks.md) · [../06_api/12_team.md](../06_api/12_team.md)
- 권한 매트릭스: [12_permission_matrix.md](./12_permission_matrix.md)
