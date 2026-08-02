# DOC·MS·CHK — 산출물·마일스톤·체크리스트

> **대상**: 산출물 문서·버전(DOC)·마일스톤(MS)·산출물 체크리스트(CHK) 기능 명세
> **작성일**: 2026-08-02
> **개정일**: 2026-08-02(2차) — 산출물 체크리스트(Phase 3-W2 · 0790) 반영: **F-CHK-01~03** 신설(항목 기반 · 문서 연결이 곧 체크 · 완료는 조회 파생)으로 17 → **20기능** · 에러 project.checklist_mismatch 등재 · 서브네비 4 → 5탭
> **원천**: daylog/src/app/(app)/projects/[id]/documents · milestones · **checklist** · daylog/src/components/projects/documents(7파일) · milestones(4파일) · **checklist(4파일)** · ProjectSubNav.tsx · daylog/src/lib/data/mutations/documents.ts · milestones.ts · **checklist.ts** · daylog/src/lib/data/queries.ts(useProjectDocuments · useDocumentVersions · useMilestones · **useChecklist**) · mappers.ts · daylog/src/lib/types.ts · daylog/src/lib/notifications/meta.ts · db_migration/0740_documents.sql · 0750_document_rls.sql · 0760_rpc_documents.sql · 0770_milestones.sql · **0790_project_checklist.sql** · 1010_project_docs_bucket.sql · 라이브 Supabase 실측(2026-08-02 — pg_tables 30 · pg_policies public 88 / storage 6 · 산출물 도메인 5테이블 정책 14 · 체크리스트 가드 발화)

산출물은 프로젝트(D-30)가 만든 실행 축 **위에 얹히는 납품 자산 계층**이다(D-31). 태스크 첨부(task_attachments)를 확장하지 않고 별도 계층을 세운 이유는 보존 축이 다르기 때문이다 — 첨부는 태스크 삭제에 CASCADE로 따라가는 협업 임시 파일이고, 산출물은 프로젝트 생명주기를 따르며 태스크가 지워져도 남아야 하는 납품물이다.

계층은 **2단**이다. documents가 문서번호·분류·담당·정본 포인터를 갖는 논리 엔티티이고, 파일·해시 대신 저장 경로·용량·변경 사유를 갖는 실체는 document_versions다. **버전은 append-only**라 교체·삭제 대신 새 버전을 쌓고 폐기는 상태(OBSOLETE)로 표현한다. 정본이 무엇인지는 documents.current_version_id 하나가 정하며 그 값은 RPC만 갱신한다.

마일스톤은 같은 프로젝트 축의 **일정 마디**다. 태스크 트리(parent_id)로 표현하지 않은 이유는 계층 가드가 3단을 상한으로 잠갔고 마일스톤에는 담당자·상태 흐름이 없기 때문이다 — 날짜와 단계만 갖는 다른 축이다.

체크리스트는 산출물 계층 위의 **대조표**다(Phase 3-W2 · 0790). "이 프로젝트가 내야 할 산출물"을 항목 이름 단위로 등록하고 **문서 연결이 곧 체크**다 — 수동 체크 컬럼이 없고 완료 판정은 저장하지 않고 조회 시 파생한다(승인 필요 문서는 정본 APPROVED · 불필요 문서는 정본 존재). 판정을 저장하면 문서 상태 전이마다 동기화 트리거가 필요해진다.

**본 문서의 범위는 산출물·마일스톤·체크리스트 축이다.** 프로젝트·투입 인력은 [16_projects.md](./16_projects.md)가 채번했으므로 여기서 다시 채번하지 않는다. 잔여 작업의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-DOC-01** | 산출물 목록(6열 표·2축 칩 필터·건수 표기·쪽 나눔) | PROJ-DOCS(/projects/[id]/documents)가 문서번호·제목·분류·정본 버전·담당자·납품 6열을 그린다. 조회는 그 프로젝트의 **폐기되지 않은 문서만**이며(archived_at IS NULL이 쿼리 계약이다) 가시성은 프로젝트 3축(내 투입·관리자·내 리딩 팀원이 참여한 프로젝트)을 그대로 상속한다. 정렬은 쿼리가 문서번호 순으로 받은 뒤 화면이 **폐기 뒤로 → 분류 enum 순 → 문서번호 순**으로 다시 세운다 — 번호 문자열만으로 세우면 분류가 알파벳순(CONTRACT·DESIGN·DEV·ETC)으로 섞여 요구분석→설계→개발의 진행 순서가 깨지기 때문이다. 필터는 두 줄이다: 분류 9칩(전체 + 8종)·정본 상태 7칩(전체 + 5상태 + **버전 없음**). "버전 없음"을 별도 값으로 두는 이유는 아직 파일이 올라오지 않은 문서도 하나의 상태이기 때문이다. 한 쪽 8행이고 768px 미만은 표가 카드 목록으로 바뀐다 | P0 |
| **F-DOC-02** | 산출물 등록(문서번호 원자 채번 · 승인 필요·납품 대상 2축) | 헤더의 "산출물 등록"은 **VIEWER를 뺀 참여자**(PM·PL·MEMBER)와 관리자에게만, 그리고 종료·보관되지 않은 프로젝트에서만 렌더한다(역할 미확정 구간에는 렌더하지 않아 깜빡임이 없다). 입력은 제목(1~100자·필수)·분류(8종)·승인 필요(기본 켬)·납품 대상(기본 끔) 4종이다. **문서번호 입력란을 두지 않는다** — {프로젝트코드}-{분류}-{NNN} 순번은 register_document RPC가 (프로젝트, 분류)별 advisory xact lock 안에서 원자 채번한다. 이 RPC는 **security invoker**라 최종 강제는 documents_insert 정책(작성 권한 AND 담당자 본인 또는 관리자)이며 RPC는 채번만 보탠다(create_project와 같은 논증). 납품 대상을 켜면 승인 필요가 함께 켜지고 그 동안 승인 필요 스위치가 잠긴다 — 반드시 CHECK(납품 대상이면 승인 필요)에 걸릴 조작을 열어 두지 않는다. 등록 직후 그 문서를 펼쳐 첫 버전을 바로 올릴 수 있게 한다 | P0 |
| **F-DOC-03** | 버전 이력 제자리 확장(행 아코디언 · 무스크롤 2단) | 행을 누르면 **그 행 아래로 버전 이력이 펼쳐진다** — 새 다이얼로그를 띄우지 않는다. 창을 띄우면 그 안에서 다시 업로드 창을 띄워야 해 팝업 내 팝업이 되기 때문이며, 확장으로 두면 업로드·속성 수정 다이얼로그가 언제나 유일한 1층 레이어로 남는다(창의 소유자는 표 밖의 목록 화면이라 행이 접혀도 열린 창이 함께 사라지지 않는다). **무스크롤은 2단으로 성립한다**: ① 한 행이 펼쳐지면 쪽당 문서 수를 8 → 4로 줄여 확장 영역이 쓸 세로를 비우고 ② 이력 자체도 쪽당 3건으로 나눈다 — 버전이 100건이어도 이 영역의 높이는 상수다. 펼칠 때는 새 쪽 크기 기준의 쪽으로 함께 이동해 "눌렀는데 아무 일도 안 일어나 보이는" 상태를 막는다. 이력은 최신순(major·minor 내림차순)이며 각 행이 버전 번호·상태·정본 배지·업로더·시각·용량·변경 사유와 검토 결과(검토자·시각·의견)를 담는다 | P0 |
| **F-DOC-04** | 버전 업로드(Storage 선행 → RPC · 경미/중대 채번 · 변경 사유 필수) | 순서는 **Storage 먼저, 메타(RPC) 나중**이다 — 메타를 먼저 쓰면 업로드 실패 시 "깨진 버전"이 이력에 뜬다. RPC가 실패하면 방금 올린 오브젝트를 최선 노력으로 지운다. 오브젝트 키는 {project_id}/{document_id}/{uuid}_{안전 파일명}이며 **버전 번호가 아니라 uuid**를 쓰는 이유는 번호를 RPC가 채번하는데 업로드가 그보다 먼저라 그 시점에 번호를 모르기 때문이다(원본 파일명은 file_name 컬럼이 보존한다). 채번 규칙은 초판 1.0 · 중대 변경이면 major+1의 .0 · 경미 수정이면 같은 major 안에서 minor+1이며 add_document_version RPC가 문서별 advisory xact lock 안에서 매긴다. 다이얼로그의 예상 번호는 **정본이 아니라 최신 버전** 기준이다 — 정본이 1.0인 채 검토 중인 1.1이 있으면 서버는 1.2를 매기는데 정본 기준 계산은 1.1을 내놓기 때문이다. 변경 사유는 1~300자 필수이고, 용량 50MB·허용 형식 18종은 클라이언트 선검증·버킷 정책·CHECK 3중으로 강제한다(HWP는 브라우저가 MIME을 비우는 일이 잦아 확장자로 보정한다) | P0 |
| **F-DOC-05** | 검토 요청(DRAFT → IN_REVIEW · 업로더 본인) | 검토 요청 버튼은 **승인이 필요한 문서**의 **DRAFT 버전**에 대해 **그 버전의 업로더 본인**에게만 뜬다. 본인 판정은 세션 uid와 uploader_id를 대조하는데 둘 다 null일 수 있어(탈퇴 계정·프로필 조회 전) uid가 null이면 먼저 막는다 — null과 null이 같아 "업로더 본인"이 성립하는 것을 방지한다. 서버(request_document_review)는 업로더 본인 또는 관리자만 통과시키고(document.not_author) 상태가 DRAFT가 아니면 거부한다(document.invalid_transition). 성공 시 **그 프로젝트의 활성 PM·PL**(요청자 제외)에게 알림이 같은 트랜잭션으로 나간다 | P0 |
| **F-DOC-06** | 승인·반려(PM·PL·admin · 반려 사유 필수 · 행 인라인 입력) | 승인·반려 버튼은 **IN_REVIEW 버전**에 대해 그 프로젝트의 PM·PL과 관리자에게 뜬다. 서버(review_document_version)는 관리자 또는 그 프로젝트를 리딩하는 사용자만 통과시키며(team.not_admin — 프로젝트 축 전용 코드를 새로 만들지 않고 기존 코드를 재사용한다) IN_REVIEW가 아니면 document.invalid_transition으로 거부한다. **반려는 사유가 필수**다(document.comment_required) — 사유 없는 반려는 작성자에게 재작업 방향을 주지 못한다. 사유 입력은 새 팝업이 아니라 **그 버전 행 안에서 입력 줄로 전환**하며 1~300자를 화면이 먼저 검증한다. 승인·반려 결과는 업로더 본인에게 알림으로 나가고 행위자 자신이 업로더면 보내지 않는다 | P0 |
| **F-DOC-07** | 정본 포인터 자동 갱신(승인=정본 · 구본 OBSOLETE) | "지금 정본이 무엇인가"는 documents.current_version_id 하나가 정하고 **RPC만 이 값을 바꾼다** — documents_column_guard가 트랜잭션 로컬 GUC 신호 없는 변경을 document.field_locked(403)로 거부하며, RPC는 신호를 세워 갱신한 직후 되돌린다(같은 트랜잭션의 후속 문장이 잔존 신호로 가드를 통과하면 안 된다). 승인 시에는 그 버전이 APPROVED가 되고 **기존 APPROVED가 OBSOLETE로 물러난 뒤** 포인터가 옮겨 가는 세 조작이 한 트랜잭션이다. **승인이 필요 없는 문서는 업로드 즉시 정본**이 되며 같은 물림이 일어난다 — 회의록까지 결재를 태우지 않기 위한 축이고, 그런 문서에는 검토·승인 컨트롤 자체를 두지 않는다. 목록의 "정본 버전" 열이 이 값의 표시면이며 버전이 하나도 없으면 "버전 없음"으로 적는다 | P0 |
| **F-DOC-08** | 다운로드·반출 감사(감사 선기록 → 60초 서명 URL) | 서명 URL은 **누른 시점에만** 발급한다(목록을 그릴 때 미리 발급하지 않는다). 순서는 **감사 기록 먼저, 서명 URL 나중**이다 — 발급 자체를 반출로 보기 때문에 기록이 앞선다. 유효 기간 60초는 태스크 첨부와 같은 계약이고 원본 파일명으로 내려받게 지정한다. 기록 경로는 log_document_access(definer) 하나뿐이며(team_access_logs 선례) 그 함수가 definer라 가시성을 직접 확인해 안 보이는 버전이면 common.not_found로 막는다. document_access_logs는 append-only이고 INSERT 정책이 없다. **감사 이력을 여는 앱 화면은 없다** — SELECT 정책은 관리자와 그 프로젝트 PM에게 열려 있으나 조회 표면을 만들지 않았고, 기록되는 행위도 CHECK가 허용하는 VIEW·DOWNLOAD 2종 중 DOWNLOAD 하나뿐이다 | P0 |
| **F-DOC-09** | 문서 속성 수정(PM·admin · 번호·분류·정본 잠금) | 확장 영역의 "속성 수정"은 **PM과 관리자**에게만 뜬다(documents_update 정책이 그 축이다). 편집 축은 제목·승인 필요·납품 대상 3종이고 바뀐 필드만 보낸다 — 아무것도 바뀌지 않았으면 요청 없이 닫는다. **분류와 문서번호는 폼에 없다**: 분류가 문서번호에 박혀 있고 번호·소속 프로젝트 변경은 documents_column_guard가 거부하므로(document.field_locked) 반드시 실패할 입력을 두지 않는다. UPDATE는 영향 행을 반드시 확인한다 — RLS 불통과의 0행을 성공으로 처리하지 않고 document.forbidden(403)으로 되돌린다 | P1 |
| **F-DOC-10** | 문서 폐기(soft delete · 제자리 확인) | 폐기는 행 삭제가 아니라 archived_at 기록이다 — 버전·파일·감사 이력이 그대로 남는다. 확인은 별도 팝업이 아니라 **확장 영역 안의 제자리 확인 줄**로 묻는다. 폐기된 문서에는 새 버전을 올릴 수 없다(document.archived 422). **폐기하면 목록에서 사라진다** — 목록 조회가 archived_at IS NULL로 거르는데 문서에는 목록 말고 다른 진입 경로가 없기 때문이다. 그래서 표·타임라인에 준비된 폐기 회색 처리와 "폐기됨 · 읽기 전용" 배지 분기는 앱 경로로 도달하지 않는다(프로젝트 보관 F-PRJ-06은 상세 라우트로 직접 들어갈 수 있어 도달한다 — 이 점이 다르다). 하드 삭제는 RLS상 관리자에게 열려 있으나 **화면 경로를 두지 않는다** | P2 |
| **F-DOC-11** | 산출물 알림 3종(검토 요청·승인·반려) | DOC_REVIEW_REQUESTED·DOC_APPROVED·DOC_REJECTED가 신설됐다. 수신자는 각각 그 프로젝트의 활성 PM·PL(요청자 제외)과 업로더 본인(행위자 본인이면 생략)이다. 제목은 문서번호 기준({문서번호} 검토 요청 · {문서번호} v{버전} 승인됨/반려됨)이고 본문은 제목·버전 또는 반려 사유이며 링크는 /projects/{id}/documents다. 발화는 RPC 안에서 push_notification을 거치므로 상태 전이와 알림이 한 트랜잭션이다. 그룹은 신설하지 않고 **이슈·댓글 그룹**에 넣는다 — 업무 그룹의 kind가 전부 태스크 딥링크 전제라 프로젝트 딥링크를 섞으면 링크 축이 갈리기 때문이며, 이 결정으로 그룹 칩은 4개 그대로다. 3종 모두 스누즈 대상이 아니다 | P1 |
| **F-MS-01** | 마일스톤 목록·납기 표기(단계·진척 5열 + 관리 열·요약 줄) | PROJ-MILESTONE(/projects/[id]/milestones)이 단계·마일스톤·납기·진척·완료 5열에 PM·PL·관리자에게만 "관리" 열을 더해 최대 6열을 그린다. 가시성은 프로젝트 3축을 상속한다. 정렬은 sort_order가 정본이고 같으면 단계 순 → 납기 → 이름순으로 못박아 렌더마다 순서가 흔들리지 않게 한다(납기 미정은 뒤로 보낸다). 머리에 완료 N / 전체 N과 납기 지남 건수를 요약으로 적는다. 납기 표기는 D-N · 오늘 마감 · N일 지남 · 납기 미정 4형태이며 **완료된 마디에는 D-N을 붙이지 않는다** — 끝난 일에 남은 일수를 세는 것은 의미가 없고 지난 납기가 전부 붉게 뜨면 완료 목록이 경고밭이 된다. 납기를 넘겼는데 완료가 아닌 마디에는 "지연" 배지를 붙인다(색만으로 가르지 않도록 문구를 함께 담는다). 한 쪽 8행이고 768px 미만은 카드 목록으로 바뀐다 | P0 |
| **F-MS-02** | 마일스톤 추가·수정(PM·PL·admin · 단계 6종 · 납기) | 추가와 수정을 한 다이얼로그로 처리한다 — 필드 구성(명칭·단계·납기)이 완전히 같아 가를 축이 없다. 명칭은 1~50자 필수, 단계는 REQ·DESIGN·DEV·TEST·DEPLOY·ACCEPT 6종(SI 표준 공정), 납기는 비워 두면 "납기 미정"이다. 수정은 바뀐 필드만 보내고 납기를 비우면 지움(NULL)으로 보낸다. **완료 여부는 이 폼에 없다** — 목록의 완료 스위치가 담당한다(한 사실을 두 표면에서 고칠 수 있게 두면 어느 쪽이 최신인지 흐려진다). 권한은 그 프로젝트의 PM·PL과 관리자이며 RPC 없이 직접 DML이라 RLS(project_milestones_insert·update)가 최종 강제다 — 서버 계산이 없어 RPC를 두지 않았다 | P0 |
| **F-MS-03** | 완료 전환(스위치 · 확인 단계 없음) | 완료 여부는 표 안의 스위치 하나로 바꾸며 **확인 창을 띄우지 않는다** — 되돌리는 비용이 같은 조작(다시 끄면 원상)이라 확인 단계를 두면 마디를 자주 다루는 PM·PL에게 마찰만 남는다. 전환 중에는 그 화면의 다른 전환·삭제 컨트롤을 함께 잠가 연타로 두 행이 동시에 흔들리지 않게 한다. 관리 권한이 없는 참여자에게는 스위치 대신 완료·진행 중 배지를 읽기 전용으로 보인다. 완료로 표시하면 그 마디의 납기 지연 판정이 해제된다(F-MS-01) | P1 |
| **F-MS-04** | 마일스톤 삭제(행 인라인 확인 · 연결 태스크 SET NULL) | 삭제는 되돌릴 수 없으므로 **그 행 안에서 한 번 되묻는다**(새 팝업을 띄우지 않는다 — 완료 전환에 확인이 없는 것과 대비되는 축이다). 삭제해도 연결돼 있던 태스크는 남는다 — FK가 SET NULL이라 태스크의 마일스톤 연결만 풀린다. DELETE도 영향 행을 확인해 RLS 불통과의 0행을 성공으로 처리하지 않고 project.forbidden(403)으로 되돌린다 | P1 |
| **F-MS-05** | 연결 태스크 진척 집계 | 진척은 그 마일스톤에 연결된 태스크 중 완료(DONE) 비율이다. 마일스톤과 태스크를 각각 한 번씩 읽어 마일스톤별로 접는다 — 마일스톤마다 질의를 반복하지 않는다. 연결된 태스크가 **0건이면 비율을 내지 않고 바 자체를 그리지 않으며** "연결 태스크 없음"으로 적는다(의미 없는 0% 바는 "아직 시작 안 함"으로 오독된다 — 프로젝트 기간 게이지와 같은 판단). 있으면 완료/전체 건수와 백분율을 바와 함께 적는다. 연결은 태스크 생성·상세의 마일스톤 셀렉트(F-MS-06)가 지정한다 | P1 |
| **F-MS-06** | 태스크 연결 축(프로젝트 일치 가드 · 잠금 11번째 컬럼) | tasks.milestone_id는 nullable이며 마일스톤 없는 태스크가 정상이다. 연결 시 tasks_milestone_guard가 **마일스톤과 태스크의 프로젝트 일치**를 강제한다(project.milestone_mismatch) — 다른 프로젝트의 마디에 태스크를 걸면 진척 집계가 교차 오염되기 때문이며, 없는 마일스톤을 가리키면 common.not_found다. milestone_id는 tasks_column_guard 잠금 컬럼의 **11번째**다(10 → 11) — 일정 마디 배정도 시작일·마감과 같은 계획 축이라 리더·PM/PL 전용이다. **앱 표면은 2026-08-02 Phase 3-W1이 붙였다** — 태스크 생성 다이얼로그와 상세 정보 탭의 마일스톤 셀렉트(프로젝트 선택 시에만 노출 · 후보는 그 프로젝트의 마일스톤 · 프로젝트 변경 시 같은 UPDATE에 milestone_id NULL을 함께 실어 원자적으로 비운다 — 두 번 커밋하면 그 사이 가드가 거부한다). 가드 발화는 실측으로 확인됐다(마일스톤이 걸린 태스크의 프로젝트 이동 축) | P2 |

| **F-CHK-01** | 체크리스트 표·완료 판정·요약(파생 판정 · 배지 3종) | PROJ-CHECKLIST(/projects/[id]/checklist)가 항목·분류·필수·연결 문서·완료 5열을 그린다. 가시성은 프로젝트 3축을 상속하고 서브네비 5탭(개요·투입 인력·산출물·**체크리스트**·마일스톤)의 넷째다. **완료는 저장값이 아니라 파생값**이다 — 연결 문서를 임베드로 함께 읽어 승인 불필요면 정본 존재 · 승인 필요면 정본 상태 APPROVED일 때 완료로 판정하며, 배지는 완료·승인 대기(연결됐으나 정본 미승인)·미비(미연결) 3종이고 색만으로 가르지 않는다. 문서가 반려·폐기되면 별도 갱신 없이 다음 조회부터 판정이 내려간다. 머리에 "필수 완료 N/M · 선택 n/m" 요약을 적는다(required 축이 분모를 가른다). 정렬은 sort_order → 필수 먼저 → 이름순이며 한 쪽 8행, 768px 미만은 카드 목록이다 | P0 |
| **F-CHK-02** | 항목 관리(추가·수정·삭제 — PM·PL·admin) | "항목 추가" 다이얼로그는 이름(1~100자·필수)·참고 분류(선택 — 문서번호 채번과 같은 enum 8종 재사용·판정에 안 쓴다)·필수 스위치 3필드다. **문서 연결은 이 폼에 없다** — 연결은 표의 인라인 셀렉트(F-CHK-03)가 담당하며 한 사실을 두 표면에서 고치게 두지 않는다(마일스톤 완료 스위치와 같은 논증). 수정은 같은 다이얼로그 재사용이고 삭제는 행 인라인 확인이다(팝업 내 팝업 금지). 권한은 마일스톤과 같은 계획 축 등급(그 프로젝트 PM·PL·admin — led_project_ids)이며 RPC 없이 직접 DML이라 RLS가 최종 강제다. UPDATE·DELETE는 영향 행을 확인해 0행이면 project.forbidden(403)이다 | P0 |
| **F-CHK-03** | 문서 연결 = 체크(행 인라인 셀렉트 · 교차 프로젝트 가드) | 각 행의 연결 문서 셀렉트가 그 프로젝트의 문서(doc_no 순)를 후보로 내고 "연결 안 함"으로 해제한다 — 연결·해제가 곧 체크·언체크이며 별도 완료 조작이 없다. 후보는 그 프로젝트 문서뿐이지만 우회 경로(직접 UPDATE)를 **checklist_document_guard(definer)** 가 막는다 — 항목과 문서의 project_id가 다르면 project.checklist_mismatch(422 "다른 프로젝트의 문서는 연결할 수 없습니다.")로 거부한다(tasks_milestone_guard와 같은 논증 · 가드 발화 실측 확인). 문서가 하드 삭제되면 FK SET NULL로 항목이 미완으로 복귀한다 — "내야 할 항목"은 문서보다 오래 산다 | P0 |

**20기능이다** — F-DOC 11 · F-MS 6 · F-CHK 3. 우선순위 분포는 P0 13(F-DOC-01·02·03·04·05·06·07·08 · F-MS-01·02 · **F-CHK-01·02·03**) · P1 5(F-DOC-09·11 · F-MS-03·04·05) · P2 2(F-DOC-10 · F-MS-06)이며 13 + 5 + 2 = 20이다.

---

## 산출물 계층의 경계

| 축 | 태스크 첨부(task_attachments) | 산출물(documents·document_versions) |
|------|------------------------------|------------------------------------|
| 수명 | 태스크에 CASCADE — 태스크가 지워지면 함께 사라진다 | 프로젝트에 RESTRICT — 프로젝트 하드 삭제가 산출물을 연쇄 소멸시키지 않는다 |
| 저장소 | task-files 버킷(비공개 · 10MB) | **project-docs 버킷**(비공개 · 50MB · MIME 18종 · HWP 포함) |
| 키 규약 | 태스크 축 | **{project_id}/{document_id}/{uuid}_{파일명}** — 첫 세그먼트가 권한 축이다 |
| 버전 | 없다(교체 = 삭제 후 재업로드) | **append-only** — 새 파일 = 새 행. 버킷에 UPDATE 정책 자체가 없다 |
| 정본 | 개념이 없다 | current_version_id 단일 포인터. **RPC만 갱신**한다 |
| 승인 | 없다 | 문서 단위 requires_approval. 납품 대상은 승인 필수를 CHECK가 강제 |
| 감사 | 없다 | document_access_logs(append-only) — 기록 경로는 definer 함수 하나 |
| 쓰기 권한 | 그 태스크 담당자에 대한 관할 리더·관리자 | **VIEWER를 뺀 프로젝트 참여자**(작성 권한 헬퍼) |

- **버전 테이블에는 INSERT·UPDATE·DELETE 정책이 없다.** 누락이 아니라 설계다 — 버전 채번의 원자성과 상태 전이 규칙이 definer RPC 안에 있고, 그 밖의 경로로 행이 생기면 두 규칙을 우회하게 된다(notifications의 "기록 경로는 definer뿐" 선례).
- **문서 등록만 invoker다.** register_document는 채번을 보태고 최종 강제를 INSERT 정책에 맡기지만, 버전·검토·승인·감사 4종은 정책 자체가 없는 표면이라 definer이며 함수 첫머리의 권한 검사가 최종 강제다.
- **열람 축은 프로젝트와 완전히 같다.** documents·project_milestones의 SELECT는 projects_select와 같은 3분기(내 투입·관리자·내 리딩 팀원이 참여한 프로젝트)이고 버전은 "문서가 보이면 보인다"로 상속한다.

---

## 흐름

```
프로젝트 참여(F-PMB-02) → VIEWER 제외 참여자에게 산출물 작성 권한
  → 산출물 등록(F-DOC-02) → register_document(문서번호 원자 채번)
    → 버전 업로드(F-DOC-04) → Storage 선행 → add_document_version(버전 채번)

승인 필요 문서:  DRAFT → 검토 요청(F-DOC-05) → IN_REVIEW → 승인(F-DOC-06)
                   → 정본 갱신 + 구본 OBSOLETE(F-DOC-07) → 알림(F-DOC-11)
                 반려(F-DOC-06 · 사유 필수) → REJECTED → 새 버전으로 재도전(F-DOC-04)
승인 불필요 문서: 업로드 즉시 APPROVED = 정본(F-DOC-07) — 검토 컨트롤 없음

정본 확보 → 다운로드(F-DOC-08) → 감사 기록 선행 → 60초 서명 URL
  → 속성 수정(F-DOC-09) → 폐기(F-DOC-10 · 목록에서 제외)

마일스톤 추가(F-MS-02) → 납기·지연 표기(F-MS-01) → 완료 전환(F-MS-03)
  → 진척은 연결 태스크에서 파생(F-MS-05) ← 연결은 태스크 생성·상세가 지정(F-MS-06)

체크리스트 항목 등록(F-CHK-02) → 문서 연결 = 체크(F-CHK-03 · 교차 프로젝트 가드)
  → 완료 판정·요약은 문서 상태에서 파생(F-CHK-01 — 승인·반려·폐기가 자동 반영)
```

---

## 관련 테이블

**documents**(문서번호·분류·담당·승인 필요·납품 대상·정본 포인터·폐기) · **document_versions**(append-only 버전 — 저장 경로·용량·MIME·변경 사유·상태·검토자·검토 의견) · **document_access_logs**(열람·다운로드 감사) · **project_milestones**(단계·납기·완료·정렬) · **project_checklist_items**(항목·참고 분류·필수·연결 문서·정렬) · **tasks**(milestone_id — 연결 축) · **projects**(소속·상태 게이트) · **project_members**(권한 판정 축) · **profiles**(담당자·업로더·검토자 표시명) · **notifications**(산출물 알림 3종) + Storage **project-docs**

private 헬퍼 신설 **1종**: can_author_project(VIEWER 제외 참여 판정 — 프로젝트 6종에 더해 총 12종). 가드 신설 **3종**: documents_column_guard(번호·소속·정본 포인터) · tasks_milestone_guard(프로젝트 일치) · **checklist_document_guard**(항목·문서의 프로젝트 일치 — 0790). 가드 개정 **1종**: tasks_column_guard(잠금 11컬럼). RPC 신설 **5종**: register_document(invoker) · add_document_version · request_document_review · review_document_version · log_document_access(뒤 4종 definer) — **체크리스트는 RPC가 없다**(서버 계산이 없어 직접 DML·RLS 최종 강제). 정본은 [../05_database/16_documents.md](../05_database/16_documents.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| document.field_locked | 403 | 문서번호·소속 프로젝트 변경 시도 · GUC 신호 없는 정본 포인터 변경(F-DOC-07·09) |
| document.not_author | 403 | 작성 권한(VIEWER 제외 참여) 없이 버전 업로드 · 업로더 본인이 아닌 사용자의 검토 요청(F-DOC-04·05) |
| document.archived | 422 | 폐기된 문서에 버전 추가 시도(F-DOC-04·10) |
| document.invalid_transition | 422 | DRAFT가 아닌 버전의 검토 요청 · IN_REVIEW가 아닌 버전의 승인·반려(F-DOC-05·06) |
| document.comment_required | 422 | 사유 없는 반려(F-DOC-06) |
| document.forbidden | 403 | 문서 변이의 RLS 거부(42501) 또는 UPDATE 0행 — **앱 전용 코드이며 DB RAISE 지점이 없다**(F-DOC-09·10) |
| document.too_large | 422 | 50MB 초과 파일 선택 — **앱 선검증 전용 코드**(F-DOC-04) |
| document.type_blocked | 422 | 허용 목록 밖 형식 선택 — **앱 선검증 전용 코드**(F-DOC-04) |
| project.closed | 422 | 종료·보관된 프로젝트에 산출물 등록 시도(F-DOC-02) |
| project.milestone_mismatch | 422 | 태스크와 다른 프로젝트의 마일스톤 연결 시도(F-MS-06) |
| **project.checklist_mismatch** | 422 | 체크리스트 항목과 다른 프로젝트의 문서 연결 시도(F-CHK-03) — 가드 발화 실측 확인 |
| project.forbidden | 403 | 마일스톤·체크리스트 변이의 RLS 거부(42501) 또는 UPDATE·DELETE 0행 — 앱 전용 코드(F-MS-02·03·04 · F-CHK-02·03) |
| team.not_admin | 403 | 승인·반려 권한(PM·PL·admin) 불통과(F-DOC-06) |
| common.not_found | 404 | 문서·버전·마일스톤 부재, 가시 범위 밖 버전의 감사 기록 시도(F-DOC-04·05·06·08 · F-MS-06) |
| common.validation_failed | 422 | 변경 사유 1~300자 위반 · 마일스톤 명칭 1~50자 위반 · 감사 행위 값이 VIEW·DOWNLOAD가 아닌 경우(F-DOC-04·08 · F-MS-02) |

- **정제 계층은 셋이다** — mutations/documents.ts의 refineDocError · mutations/milestones.ts의 refineMsError · mutations/checklist.ts의 정제(CHECKLIST_ERROR_TEXT)이며, 전부 RAISE 원문(메시지 = 코드)만 골라 HTTP 상태와 한국어 문안으로 교체하고 42501을 각각 document.forbidden·project.forbidden으로 오버라이드한다(projects.ts의 refineProjectError와 같은 계약).
- **document 네임스페이스 8종이 신설됐다** — archived · comment_required · field_locked · forbidden · invalid_transition · not_author · too_large · type_blocked. 이 중 forbidden·too_large·type_blocked 3종은 DB RAISE 지점이 없는 앱 전용 코드다.
- **project.milestone_mismatch는 F-MS-06의 앱 표면(태스크 생성·상세의 마일스톤 셀렉트)이 붙으며 앱 발화 경로가 생겼다**(2026-08-02 Phase 3-W1 — 종전 "앱 표면 없음" 서술은 그 시점에 해소됐다). project.checklist_mismatch도 같은 방식으로 발화 가능하다. 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [16_projects.md](./16_projects.md) | 프로젝트 축의 상위 계층 — 가시성 3축·역할 4종·종료/보관 게이트를 그대로 상속한다. 산출물·체크리스트·마일스톤은 프로젝트 하위 라우트이며 ProjectSubNav가 개요·투입 인력과 함께 **5탭**을 이룬다 |
| [06_board_tasks.md](./06_board_tasks.md) | tasks.milestone_id와 잠금 11컬럼(F-MS-06). 태스크 첨부와 산출물의 경계는 위 표를 본다 |
| [15_notifications.md](./15_notifications.md) | 산출물 알림 3종의 발화처 — 이슈·댓글 그룹에 들어가며 스누즈 대상이 아니다(F-DOC-11) |
| [11_common.md](./11_common.md) | 제자리 확인·행 인라인 전환·쪽 나눔·모달 단일 레이어 규약(F-CMN-07) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 문서·버전·감사·마일스톤 4테이블의 명령별 권한 요약 뷰 |
| [08_efficiency.md](./08_efficiency.md) | **연계가 없다** — 효율 지표는 조직 축 전제이며 산출물 진척은 지표 입력이 아니다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/20_documents.md](../03_requirements/20_documents.md)
- 화면 정본: [../07_screen/16_documents.md](../07_screen/16_documents.md)
- 데이터 정본: [../05_database/16_documents.md](../05_database/16_documents.md)
- API 정본: [../06_api/18_documents.md](../06_api/18_documents.md)
- 프로젝트 축(Phase 1): [16_projects.md](./16_projects.md)
- 확정 의사결정: [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) D-31
