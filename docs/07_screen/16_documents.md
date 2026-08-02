# 16. 산출물·마일스톤·체크리스트 (PROJ-DOCS · PROJ-MILESTONE · PROJ-CHECKLIST)

> **대상**: PROJ-DOCS · PROJ-MILESTONE · **PROJ-CHECKLIST** (+ 화면 내 요소 5종 — 산출물 등록 다이얼로그 · 버전 올리기 다이얼로그 · 문서 속성 수정 다이얼로그 · 마일스톤 추가/수정 다이얼로그 · 체크리스트 항목 다이얼로그)
> **개정일**: 2026-08-02(2차) — **PROJ-CHECKLIST 신설**(Phase 3-W2 · F-CHK-01~03) · 서브네비 4 → 5탭 · 화면 내 요소 4 → 5종 · F-MS-06 태스크 연결 표면을 구현 완료로 현행화(Phase 3-W1)
> **작성일**: 2026-08-02
> **원천**: daylog/src/app/(app)/projects/[id]/documents/page.tsx · [id]/milestones/page.tsx · **[id]/checklist/page.tsx** · daylog/src/components/projects/documents/{DocumentListView,DocumentVersionTimeline,DocumentRegisterDialog,DocumentEditDialog,DocumentVersionUploadDialog,useDocumentAccess,document-format} · milestones/{MilestoneListView,MilestoneFormDialog,useMilestoneAccess,milestone-format} · **checklist/{ChecklistView,ChecklistItemDialog,useChecklistAccess,checklist-format}** · ProjectSubNav.tsx · db_migration/0740~0770 · **0790** · 1010 · 실브라우저 검증(2026-08-02 — 등록 → 실파일 업로드 → 검토 → 승인 → 정본 → 실다운로드 → 감사 2건 ↔ DB 행 대조 · **체크리스트 항목 2건 등록 → 문서 연결 → 완료 판정 ↔ DB 대조 · 교차 프로젝트 가드 발화**)

세 화면은 프로젝트 상세 하위 메뉴(개요·투입 인력·**산출물**·**체크리스트**·**마일스톤** 5탭)의 뒤 세 항목이다 — 앞 두 항목의 정본은 [15_projects.md](./15_projects.md)이고 하위 메뉴 구조(nav + aria-current · Tabs를 쓰지 않는 이유)도 그쪽이 담는다. 접근권한·5상태 렌더 규약은 프로젝트 상세와 같다 — 가시 범위는 RLS(투입자·관리자·리딩 팀장 3축)가 가르고, "권한 없음"은 오류가 아니라 사유를 적은 빈 상태로 낸다.

이 도메인의 화면 규약 핵심은 **레이어를 늘리지 않는 것**이다. 버전 이력은 다이얼로그가 아니라 문서 행 아래 **제자리 확장(아코디언)**으로 펼친다 — 창을 띄우면 그 안에서 다시 업로드 창을 띄워야 해 팝업 내 팝업(§3-1 금지)이 되기 때문이다. 업로드·속성 수정 다이얼로그는 표 밖(목록 컴포넌트)이 소유해 언제나 유일한 1층 레이어다. 반려 사유 입력·폐기 확인·마일스톤 삭제 확인·체크리스트 삭제 확인도 전부 행 안 인라인 전환이며 새 레이어를 만들지 않는다. **체크리스트의 문서 연결도 같은 이유로 다이얼로그가 아니라 행 안 인라인 Select**다 — 연결은 한 필드를 고르는 조작이라 창을 띄울 이유가 없다.

---

## PROJ-DOCS — 산출물 목록·버전 이력

| 항목 | 내용 |
|------|------|
| 화면코드 | PROJ-DOCS |
| 라우트 | /projects/[id]/documents |
| 접근권한 | 비인증 차단→/login / 프로젝트 가시 범위. 등록·업로드는 **VIEWER 제외 참여자·관리자**, 승인·반려는 **PM·PL·관리자**, 속성 수정·폐기는 **PM·관리자** |
| 우선순위 | P0 |

**목적**: 프로젝트 산출물의 번호·정본 버전을 한눈에 훑고, 버전을 올리고, 검토·승인 흐름을 돌린다.

**진입경로**: 프로젝트 하위 메뉴 "산출물" · 산출물 알림 3종의 바로가기(/projects/{id}/documents).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 산출물 표 | 문서번호·제목·분류·정본 버전·담당자·납품 대상 열. 번호·버전 열은 tabular-nums(PROJ-MEMBERS 규약). 정렬은 doc_no 오름차순(분류·순번이 번호에 박혀 있어 번호순이 곧 분류순이다) | F-DOC-01 |
| 분류·상태 필터 칩 | 분류 9칩(전체 + 8분류) · 정본 상태 칩(전체 + 5상태 + **"버전 없음"** — 아직 버전이 올라오지 않은 문서도 하나의 상태다) | F-DOC-01 |
| 문서 등록 | 헤더 액션 → 등록 다이얼로그(제목 1~100자·분류 8종·승인 필요·납품 대상). **문서번호 입력란이 없다** — 번호는 RPC가 채번한다(고를 수 없는 값을 입력처럼 두지 않는다). 납품 대상을 켜면 승인 필요가 함께 켜지고 잠긴다(CHECK 동기화) | F-DOC-02 |
| 행 클릭 → 버전 타임라인 | 그 행 아래로 **제자리 확장**. 접힘 쪽당 8행 → 확장 중 4행으로 줄여 확장 영역의 세로를 낸다. 펼칠 때 그 문서가 있는 쪽으로 함께 이동한다(쪽 크기가 바뀌어 위치가 밀리므로) | F-DOC-03 |
| 버전 올리기 | 확장 영역 액션 → 업로드 다이얼로그. 파일(50MB·MIME 18종·HWP 확장자 보정)·변경 사유(1~300자 필수)·**중대 변경 토글**(꺼짐 = minor+1 · 켜짐 = major+1, 다음 번호를 미리 보여준다). Storage 먼저 → RPC, 실패 시 보상 삭제 | F-DOC-04 |
| 검토 요청 | DRAFT 버전 행의 액션 — **업로더 본인·admin에게만** 렌더(useDocumentAccess). 성공 시 PM·PL에게 알림이 간다 | F-DOC-05 |
| 승인·반려 | IN_REVIEW 버전 행의 액션 — PM·PL·admin에게만. **반려는 행 안 사유 입력 줄로 전환**(1~300자 필수 — 새 팝업을 띄우지 않는다) | F-DOC-06 |
| 다운로드 | 버전 행의 다운로드 — **감사 기록 성공 후** 60초 서명 URL을 새 창으로 연다. 감사가 실패하면 파일도 열리지 않는다(발급 = 반출) | F-DOC-08 |
| 속성 수정 | 확장 영역의 "속성 수정" — PM·admin에게만. 제목·승인 필요·납품 대상 3필드이며 **번호·분류는 폼에 없다**(불변 — 반드시 실패할 입력을 두지 않는다) | F-DOC-09 |
| 폐기 | 확장 영역 안 **제자리 확인 줄**. 폐기하면 목록에서 사라진다(조회가 archived_at IS NULL로 거른다) | F-DOC-10 |
| 정본 배지 | 정본 열은 버전 번호 + 상태 배지(색 + 텍스트 병기 — 색맹 대응). 승인 대기 중이면 구 정본이 그대로 정본이다 | F-DOC-07 |

**주요 UI 요소**: PageHeader(+등록 Button), ProjectSubNav, 필터 Chip 2행, 산출물 표(행 확장 아코디언), DocumentVersionTimeline(쪽당 3건 · SectionPager), 제자리 반려 사유 입력 줄, 제자리 폐기 확인 줄, DocumentRegisterDialog, DocumentVersionUploadDialog, DocumentEditDialog.

**레이아웃·스크롤·모바일**: 표에 스크롤 축을 두지 않는다 — 접힘 8행/확장 4행 쪽 나눔(usePaged + SectionPager)이 세로를 상수로 만들고, 버전 이력도 쪽당 3건 고정이라 **버전이 100건이어도 이 영역의 높이는 상수다**. 768px 미만은 표를 카드 목록으로 바꾼다(td[data-label] — ADMIN-USERS·PROJ-MEMBERS 선례).

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 헤더·하위 메뉴·표 자리를 그대로 잡는 스켈레톤 + sr-only 안내 |
| 빈 상태 | 문서 0건: 등록 권한자에게 등록 CTA, 열람 전용에게는 안내만. 필터 결과 0건: 필터 초기화 유도. 버전 0건(확장 영역): "아직 올라온 버전이 없습니다" + 업로드 유도 |
| 에러 | 프로젝트·문서 조회 실패는 전면 EmptyState + 다시 시도. 버전 조회 실패는 확장 영역 안에서만 재시도(부분 실패 격리) |
| 권한거부 | 별도 표시 없음 — 가시 범위 밖은 RLS 0행이라 빈 상태 분기가 그 자리를 대신한다. 쓰기 권한 없는 사용자에게는 쓰기 컨트롤 자체를 렌더하지 않는다 |
| 잠금 | CLOSED·보관 프로젝트는 잠금 배지를 달고 등록·업로드 컨트롤을 감춘다(서버는 project.closed가 최종 강제). 폐기 문서는 회색 처리 + "폐기" 배지 — **색만으로 가르지 않는다** |

**데이터 연동**

- useProjectDocuments → **documents**(+current_version 임베드) + **profiles**. useDocumentVersions → **document_versions** + **profiles**(행 확장 시에만). registerDocument → **register_document** RPC. uploadDocumentVersion → Storage(**project-docs**) + **add_document_version** RPC. requestReview·reviewVersion → RPC 2종. downloadVersion → **log_document_access** RPC + 서명 URL. updateDocument·archiveDocument → 직접 UPDATE(.select + assertAffected). 전부 성공 후 invalidateAll() — **낙관적 갱신 없음.**

**담은 기능ID**: F-DOC-01~F-DOC-10 (F-DOC-11 알림 3종의 수신 표면은 NOTIF-LIST)

**비고**: 권한 파생은 useDocumentAccess가 화면이 이미 든 useProjectMembers 결과 + 본인 uid로 계산한다 — 별도 조회가 없어 왕복이 늘지 않고, **여기 값은 렌더 판정일 뿐 최종 강제는 RLS·RPC다**(§1-3).

---

## PROJ-MILESTONE — 마일스톤

| 항목 | 내용 |
|------|------|
| 화면코드 | PROJ-MILESTONE |
| 라우트 | /projects/[id]/milestones |
| 접근권한 | 비인증 차단→/login / 프로젝트 가시 범위. 생성·수정·완료·삭제는 **PM·PL·관리자** |
| 우선순위 | P1 |

**목적**: 프로젝트의 단계별 납기 마디를 관리하고 연결 태스크 완료율로 진척을 읽는다.

**진입경로**: 프로젝트 하위 메뉴 "마일스톤".

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 마일스톤 표 | 단계·명칭·납기(D-N 병기)·진척(연결 태스크 완료율)·완료·관리 열. 정렬은 sort_order → due_date(NULL 뒤로). 수치 열은 tabular-nums | F-MS-01 |
| 추가·수정 | 다이얼로그(이름 1~50자·단계 6종·납기 선택) — 추가와 수정이 같은 폼이다(MilestoneFormDialog) | F-MS-02 |
| 완료 전환 | **Switch 하나로 바꾼다 — 확인 창이 없다.** 되돌리는 비용이 같은 조작(다시 끄면 원상)이라 확인 단계는 마디를 자주 다루는 PM·PL에게 마찰만 남긴다 | F-MS-03 |
| 삭제 | **행 안 인라인 확인**으로 한 번 되묻는다(되돌릴 수 없는 조작 — §3-1, 새 팝업은 띄우지 않는다). 연결 태스크는 FK SET NULL로 풀려 태스크 자체는 남는다는 사실을 확인 문구에 적는다 | F-MS-04 |
| 진척 표시 | 연결 태스크 중 DONE 비율을 ProgressBar + 건수로. **연결 0건이면 바를 그리지 않고 "연결 태스크 없음"**으로 적는다 — 의미 없는 0% 바는 "아직 시작 안 함"으로 오독된다 | F-MS-05 |
| 태스크 연결 | 태스크 생성 다이얼로그·상세 정보 탭의 **마일스톤 셀렉트**가 지정한다(2026-08-02 Phase 3-W1). 프로젝트를 고른 경우에만 노출되고 후보는 그 프로젝트의 마디이며, 프로젝트를 바꾸면 같은 UPDATE에 milestone_id NULL을 함께 실어 **원자적으로 비운다**(두 번 커밋하면 그 사이 가드가 거부한다). 서버 경로는 tasks_milestone_guard(project.milestone_mismatch)·잠금 11컬럼 | F-MS-06 |

**주요 UI 요소**: PageHeader(+추가 Button), ProjectSubNav, 마일스톤 표, ProgressBar, Switch, 행 인라인 삭제 확인, SectionPager, MilestoneFormDialog.

**레이아웃·스크롤·모바일**: 표에 스크롤 축 없음 — usePaged + SectionPager 쪽 나눔. 768px 미만 카드 전환(td[data-label]).

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 표 자리 스켈레톤 + sr-only 안내 |
| 빈 상태 | 0건: 관리 권한자에게 추가 CTA("요구분석·설계 같은 공정 마디를 등록해 두면 진척이 한눈에 잡힙니다"), 열람 전용에게는 안내만 |
| 에러 | 전면 EmptyState + 다시 시도 |
| 잠금 | CLOSED·보관 프로젝트는 관리 컨트롤을 감추고 잠금 배지 표시 |

**데이터 연동**

- useMilestones → **project_milestones** + **tasks**(milestone_id·status — 진척 합성, 2왕복 고정). createMilestone·updateMilestone·deleteMilestone → 직접 DML(UPDATE·DELETE는 .select + assertAffected). 성공 후 invalidateAll().

**담은 기능ID**: F-MS-01~F-MS-06

---

## PROJ-CHECKLIST — 산출물 체크리스트

| 항목 | 내용 |
|------|------|
| 화면코드 | PROJ-CHECKLIST |
| 라우트 | /projects/[id]/checklist |
| 접근권한 | 비인증 차단→/login / 프로젝트 가시 범위. 항목 추가·수정·삭제·문서 연결은 **PM·PL·관리자** |
| 우선순위 | P0 |

**목적**: "이 프로젝트가 내야 할 산출물"을 항목 단위로 세워 두고 실제 문서와 대조해 누락을 잡는다.

**진입경로**: 프로젝트 하위 메뉴 "체크리스트"(서브네비 5탭의 넷째 — 개요·투입 인력·산출물·**체크리스트**·마일스톤).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 체크리스트 표 | 항목·분류·필수·연결 문서·완료 5열. 정렬은 sort_order → 필수 먼저 → 이름순. **완료 배지 3종**(완료 · 승인 대기 · 미비)은 색만으로 가르지 않고 문구를 함께 담는다 | F-CHK-01 |
| 요약 줄 | 머리에 "필수 완료 N / M개 · 선택 n/m개" — required가 분모를 가른다. 필수 미완이 곧 납품 위험 신호다 | F-CHK-01 |
| 항목 추가·수정 | 다이얼로그(이름 1~100자 · 참고 분류 8종 선택 · 필수 Switch) — 추가와 수정이 같은 폼이다(ChecklistItemDialog). **문서 연결 필드가 폼에 없다** — 연결은 표의 인라인 셀렉트가 담당한다(한 사실을 두 표면에서 고치지 않는다) | F-CHK-02 |
| 삭제 | **행 안 인라인 확인**으로 한 번 되묻는다(§3-1 — 새 팝업을 띄우지 않는다) | F-CHK-02 |
| 문서 연결 = 체크 | 행의 **인라인 Select**(aria-label · 후보는 그 프로젝트 문서 doc_no 순 · 첫 옵션 "연결 안 함")로 연결·해제한다. 별도 완료 조작이 없다 — 연결이 곧 체크다. 교차 프로젝트 연결은 가드가 project.checklist_mismatch(422 "다른 프로젝트의 문서는 연결할 수 없습니다.")로 막는다 | F-CHK-03 |
| 완료 판정 | **저장하지 않고 조회에서 파생한다** — 연결 문서가 승인 불필요면 정본 존재, 승인 필요면 정본 상태 APPROVED일 때 완료다. 문서가 반려·폐기되면 다음 조회부터 자동으로 내려간다 | F-CHK-01 |

**주요 UI 요소**: PageHeader(+항목 추가 Button), ProjectSubNav, 체크리스트 표, 인라인 문서 Select, 완료 배지, 요약 줄, 행 인라인 삭제 확인, SectionPager, ChecklistItemDialog.

**레이아웃·스크롤·모바일**: 표에 스크롤 축 없음 — usePaged + SectionPager 쪽 나눔(쪽당 8행). 768px 미만 카드 전환(td[data-label]).

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 표 자리 스켈레톤 + sr-only 안내 |
| 빈 상태 | 0건: 관리 권한자에게 추가 CTA("아직 등록된 산출물 항목이 없습니다"), 열람 전용에게는 안내만 |
| 에러 | 전면 EmptyState + 다시 시도 |
| 잠금 | CLOSED·보관 프로젝트는 관리 컨트롤을 감추고 잠금 배지 표시 |

**데이터 연동**

- useChecklist → **project_checklist_items** + **documents**(이름 지정 임베드로 doc_no·requires_approval·정본 상태를 함께 받아 완료를 파생). create·update·deleteChecklistItem → 직접 DML(**RPC 없음** — 서버 계산이 없다. UPDATE·DELETE는 .select + assertAffected). 문서 후보는 화면이 이미 든 useProjectDocuments를 공유한다. 성공 후 invalidateAll().

**담은 기능ID**: F-CHK-01~F-CHK-03

**검증(2026-08-02 실브라우저 ↔ DB 대조)**: PM(leader1) 세션으로 항목 2건 등록(요구사항정의서 필수·REQ / 회의록 모음 선택) → 인라인 셀렉트로 REQ-001·MINUTES-001 연결 → 요약이 "필수 완료 0/1개 · 선택 0/1개"에서 **"필수 완료 1/1개 · 선택 1/1개"** 로 바뀌고 두 행 모두 완료 배지 표시 → DB에서 name·doc_type·required·document_id·정본 상태(둘 다 APPROVED) 일치 확인. 교차 프로젝트 연결 시도는 **project.checklist_mismatch 발화**로 거부됨(트랜잭션 롤백).

---

## 화면 내 요소 5종 (Phase 2 · 3-W2 추가)

| 요소 | 소속 | 형태 | 비고 |
|------|------|------|------|
| 산출물 등록 다이얼로그(DocumentRegisterDialog) | PROJ-DOCS | 공용 Dialog · 조건부 마운트 | 문서번호 입력란 없음(RPC 채번). 납품 대상 → 승인 필요 동기화 |
| 버전 올리기 다이얼로그(DocumentVersionUploadDialog) | PROJ-DOCS | 공용 Dialog | 파일·변경 사유(필수)·중대 변경 토글. 업로드 중 pending 잠금 |
| 문서 속성 수정 다이얼로그(DocumentEditDialog) | PROJ-DOCS | 공용 Dialog | 제목·승인 필요·납품 대상. 바뀐 필드만 전송, 무변경이면 요청 없이 닫는다 |
| 마일스톤 추가/수정 다이얼로그(MilestoneFormDialog) | PROJ-MILESTONE | 공용 Dialog | 추가·수정 겸용 폼 |
| **체크리스트 항목 다이얼로그(ChecklistItemDialog)** | PROJ-CHECKLIST | 공용 Dialog | 추가·수정 겸용. 이름·참고 분류·필수 Switch 3필드 — 문서 연결은 폼 밖(표 인라인 Select) |

다섯 요소 전부 공용 Dialog 기반(포커스 트랩·Esc·스크림)이며 조건부 마운트라 useState 초기값이 곧 폼 초기 상태다. **제자리 전환 4종**(반려 사유 입력 줄 · 폐기 확인 줄 · 마일스톤 삭제 확인 · **체크리스트 삭제 확인**)은 오버레이가 아니라 화면 안 인라인 전환이라 이 목록에 넣지 않는다(15_projects.md의 보관 확인 줄과 같은 분류).

## 관련 문서

- 프로젝트 화면(상위) → [15_projects.md](./15_projects.md)
- 화면 표준·요소 축 정의 → [01_standards.md](./01_standards.md)
- 기능 명세 → [../02_features/17_documents.md](../02_features/17_documents.md)
- API 표면 → [../06_api/18_documents.md](../06_api/18_documents.md)
- 스키마·상태머신 → [../05_database/16_documents.md](../05_database/16_documents.md) · [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)
- 추적성 → [02_traceability.md](./02_traceability.md)
