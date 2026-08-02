# 16_documents — 산출물 문서·버전·마일스톤·체크리스트

> **대상**: DayLog — 산출물 도메인 5테이블(documents · document_versions · document_access_logs · project_milestones · project_checklist_items) + tasks.milestone_id + project-docs 버킷
> **작성일**: 2026-08-02
> **개정일**: 2026-08-02(2차) — 산출물 체크리스트(Phase 3-W2 · 0790) 등재: project_checklist_items(항목 기반 · **문서 연결이 곧 체크**) · checklist_document_guard(definer) · RLS 4정책 · 에러 project.checklist_mismatch
> **원천**: db_migration/0740_documents.sql · 0750_document_rls.sql · 0760_rpc_documents.sql · 0770_milestones.sql · **0790_project_checklist.sql** · 1010_project_docs_bucket.sql · 라이브 Supabase 실측(2026-08-02 Phase 2·3-W2 적용 직후 — information_schema.columns · pg_constraint · pg_indexes · pg_policies · pg_trigger · storage.buckets)

산출물은 프로젝트 축(D-30, [15_projects.md](./15_projects.md)) 위에 쌓인 **문서 버전관리 도메인**이다(D-31). 핵심 구조는 2계층이다 — **documents(논리 문서)** 가 번호·분류·정본 포인터를 갖고, **document_versions(파일 버전)** 가 파일·해시 축을 갖는다. 문서와 파일을 가르지 않으면 "요구사항정의서"라는 정체성이 파일마다 흩어진다.

**버전은 append-only다.** 교체·삭제 대신 새 버전을 쌓고 폐기는 상태(OBSOLETE)로 표현한다. document_versions에는 INSERT·UPDATE·DELETE 정책이 **없으며** 쓰기는 전부 definer RPC(0760) 경유다 — notifications의 "기록 경로는 definer뿐" 선례를 따른다.

**task_attachments를 확장하지 않았다**(D-31). 태스크 첨부는 task 삭제에 CASCADE로 따라가는 협업 임시 파일이고, 산출물은 프로젝트 생명주기를 따르는 납품 자산이라 축이 다르다. documents.project_id가 RESTRICT인 것도 같은 이유다 — 프로젝트 하드 삭제가 납품 산출물을 연쇄 소멸시키지 않는다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 26 | documents | 논리 문서 — 번호·제목·분류·승인 필요 여부·납품 대상·정본 포인터·폐기 | uuid |
| 27 | document_versions | 파일 버전(append-only) — major.minor·파일 메타·변경 사유·상태·검토 결과 | uuid |
| 28 | document_access_logs | 접근 감사(append-only) — 누가 언제 어느 버전을 열람·다운로드했는가 | uuid |
| 29 | project_milestones | 마일스톤 — 단계별 납기 마디. 태스크가 milestone_id로 연결된다 | uuid |
| 30 | project_checklist_items | 산출물 체크리스트(항목 기반) — 내야 할 산출물 목록·문서 연결 | uuid |

신설 테이블이 기존 번호를 밀지 않도록 맨 뒤에 붙였다(projects가 24번을 받은 것과 같은 규약 — project_checklist_items는 Phase 3-W2에서 30번을 받았다).

---

## 테이블 명세

### 26. documents — 논리 문서

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| project_id | uuid | N | FK → projects.id (**RESTRICT**) | 소속 프로젝트. 발급 후 불변(documents_column_guard) |
| doc_no | text | N | **UQ** | 문서번호 {프로젝트코드}-{분류}-{NNN}. CHECK 정규식 ^P[0-9]{2}-[0-9]{3}-[A-Z]+-[0-9]{3}$. 순번 원자성은 register_document RPC가 진다. 발급 후 불변 |
| title | text | N | | 문서명. CHECK 1~100자 |
| doc_type | document_type | N | | REQ · DESIGN · DEV · TEST · MINUTES · REPORT · CONTRACT · ETC — 채번의 분류 축 |
| owner_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 담당자. DEFAULT auth.uid() |
| requires_approval | boolean | N | | 승인 필요 여부. DEFAULT true. **문서 단위 지정**(D-31) — 회의록까지 결재를 태우지 않는다 |
| is_deliverable | boolean | N | | 납품 대상. DEFAULT false. CHECK 납품 대상이면 requires_approval을 뺄 수 없다 |
| current_version_id | uuid | Y | FK → document_versions.id (**SET NULL**) | **정본 포인터.** 승인 필요 문서는 승인본만, 불필요 문서는 최신본을 가리킨다. RPC만 갱신한다(가드) |
| archived_at | timestamptz | Y | | 폐기(soft delete). 채워지면 버전 추가가 막힌다(document.archived) |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + documents_set_updated_at 트리거 |

- **12컬럼이다.** CHECK 3종: documents_doc_no_chk · documents_title_len_chk · documents_deliverable_approval_chk. UNIQUE 1종: documents_doc_no_uniq. FK 3종: project_id(RESTRICT) · owner_id(SET NULL) · current_version_fk(SET NULL).
- 인덱스 3종: documents_pkey · documents_doc_no_uniq(UQ) · documents_project_idx(project_id).
- 트리거 2종: **documents_set_updated_at**(BEFORE UPDATE) · **documents_column_guard**(BEFORE UPDATE).
- **documents ↔ document_versions는 순환 FK다.** current_version_fk는 두 테이블이 다 생긴 뒤에 걸었다(0740). 버전 행이 지워지면 포인터는 SET NULL로 풀린다.
- **번호 형식은 CHECK가, 순번은 RPC가 나눠 진다**(projects.code 선례). CHECK는 P26-001-DESIGN-001 같은 모양만 강제하고 "그 분류의 다음 번호"는 register_document가 advisory xact lock 안에서 정한다.
- 라이브 3행(2026-08-02 검증 데이터): P26-001-REQ-001(v2.0 승인·납품) · P26-001-MINUTES-001(승인 불필요·즉시 정본) · P26-001-DESIGN-001(v1.0 승인 완주).

### 27. document_versions — 파일 버전(append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| document_id | uuid | N | FK → documents.id (**CASCADE**) · UQ 성분 | 소속 문서 |
| major | integer | N | UQ 성분 | 주 버전. CHECK major ≥ 1 |
| minor | integer | N | UQ 성분 | 부 버전. CHECK minor ≥ 0 |
| version_no | text | N | | 표시용 "2.1". **저장 생성 컬럼**(generated always as … stored)이라 major·minor와 어긋날 수 없다 |
| storage_path | text | N | **UQ** | project-docs 버킷 오브젝트 키 {project_id}/{document_id}/{uuid}_{name} |
| file_name | text | N | | 원본 파일명. CHECK 1~255자 |
| file_size | integer | N | | 바이트. CHECK 0 초과 52428800(50MB) 이하 — 버킷 제한과 같은 값 |
| mime_type | text | N | | 확정 MIME |
| change_note | text | N | | **변경 사유(필수).** CHECK 1~300자 — 사유 없는 버전은 이력 가치가 없다 |
| uploader_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 업로더. DEFAULT auth.uid() |
| status | document_version_status | N | | DRAFT · IN_REVIEW · APPROVED · REJECTED · OBSOLETE. DEFAULT 'DRAFT'. 전이는 RPC만 수행한다 |
| reviewer_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 검토자(승인·반려 시 기록) |
| reviewed_at | timestamptz | Y | | 검토 시각 |
| review_comment | text | Y | | 검토 의견. CHECK NULL이거나 ≤300자. **반려 시 필수**는 RPC가 강제한다(document.comment_required) |
| created_at | timestamptz | N | | DEFAULT now() |

- **16컬럼이다.** CHECK 5종: major_chk · size_chk · name_len_chk · note_len_chk · comment_chk. UNIQUE 2종: **document_versions_no_uniq(document_id, major, minor)** — 같은 문서에 같은 번호가 두 번 못 생긴다 · document_versions_path_uniq(storage_path). FK 3종: document_id(CASCADE) · uploader_id · reviewer_id(SET NULL).
- 인덱스 4종: pkey · no_uniq(UQ) · path_uniq(UQ) · document_versions_document_idx(document_id).
- **트리거가 0개다** — updated_at 컬럼이 없다. append-only라 행이 갱신되는 경우는 상태 전이(RPC)뿐이고 그 시각은 reviewed_at이 담는다.
- **document_id만 CASCADE다.** 문서 하드 삭제(admin 예외 경로)는 버전을 데려간다 — 버전은 문서 없이 의미가 없다. 반대로 프로젝트 → 문서는 RESTRICT라 연쇄가 프로젝트까지 거슬러 올라가지는 않는다.
- 버전 채번 규칙(add_document_version): 초판 1.0 고정 · 경미 수정 minor+1 · 중대 변경 major+1(minor 0 리셋). 채번은 문서 단위 advisory xact lock으로 직렬화한다.
- 라이브 7행(2026-08-02 검증 데이터): REQ-001 3행 · MINUTES-001 3행 · DESIGN-001 1행.

### 28. document_access_logs — 접근 감사(append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| version_id | uuid | N | FK → document_versions.id (**CASCADE**) | 대상 버전 |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 접근자 |
| action | text | N | | CHECK 'VIEW' 또는 'DOWNLOAD' — enum이 아니라 CHECK다(2값뿐이고 확장 계획이 없다) |
| created_at | timestamptz | N | | DEFAULT now() |

- **5컬럼이다.** CHECK 1종(action_chk). FK 2종(둘 다 CASCADE). 인덱스 2종: pkey · version_idx(version_id). 트리거 0개.
- **기록 경로는 log_document_access(definer, 0760)뿐이다** — INSERT 정책이 없다(team_access_logs 선례). 앱은 다운로드 시 서명 URL 발급 **전에** 이 RPC를 먼저 부른다(발급 = 반출로 본다 — daylog/src/lib/data/mutations/documents.ts downloadVersion).
- 라이브 2행(2026-08-02 검증 데이터): DESIGN-001 v1.0 DOWNLOAD 2건.

### 29. project_milestones — 마일스톤

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| project_id | uuid | N | FK → projects.id (**CASCADE**) | 소속 프로젝트 |
| name | text | N | | 이름. CHECK 1~50자 |
| phase | milestone_phase | N | | REQ · DESIGN · DEV · TEST · DEPLOY · ACCEPT — SI 표준 공정 6단계 |
| due_date | date | Y | | 납기. NULL 허용(기한 미정 마디) |
| done | boolean | N | | 완료 여부. DEFAULT false |
| sort_order | integer | N | | 표시 순서. DEFAULT 0 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **9컬럼이다.** CHECK 1종(name_len_chk). FK 1종(project_id CASCADE — 마일스톤은 일정 마디라 프로젝트를 따라간다. 문서의 RESTRICT와 다른 이유는 자산이 아니기 때문이다). 인덱스 2종: pkey · project_idx. 트리거 1종: set_updated_at.
- **태스크 트리(parent_id)로 표현하지 않았다** — tasks_hierarchy_guard가 3단을 상한으로 잠갔고(0040), 마일스톤은 담당자·상태 흐름이 없는 날짜 마디라 태스크와 축이 다르다.
- 진척은 저장하지 않는다 — 연결 태스크 완료율로 파생한다(집계는 클라이언트 표시 전용).
- 라이브 1행(2026-08-02 검증 데이터): P26-001 요구분석 완료(REQ · done · 태스크 1연결).

### 30. project_checklist_items — 산출물 체크리스트(항목 기반)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| project_id | uuid | N | FK → projects.id (**CASCADE**) | 소속 프로젝트. 체크리스트는 대조표라 프로젝트를 따라간다(마일스톤과 같은 논증) |
| name | text | N | | 항목명(예: "화면설계서"). CHECK 1~100자 — 분류보다 세밀한 실무 추적 단위다 |
| doc_type | document_type | Y | | **참고 분류(선택).** 문서번호 채번 축과 같은 enum을 재사용한다. 필터·정렬 보조용이며 완료 판정에 쓰지 않는다 |
| required | boolean | N | | 필수 여부. DEFAULT true. 요약 집계("필수 완료 N/M")의 분모 축 |
| document_id | uuid | Y | FK → documents.id (**SET NULL**) | 연결 문서. **연결이 곧 체크다.** 문서가 하드 삭제돼도 "내야 할 항목"은 남는다(미완으로 복귀) |
| sort_order | integer | N | | 표시 순서. DEFAULT 0 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **9컬럼이다.** CHECK 1종(name_len_chk). FK 2종: project_id(CASCADE) · document_id(SET NULL). 인덱스 2종: pkey · project_checklist_items_project_idx(project_id). 트리거 2종: **project_checklist_items_set_updated_at** · **checklist_document_guard**(BEFORE INSERT OR UPDATE OF document_id, project_id).
- **완료를 저장하지 않는다** — 수동 체크 컬럼이 없고 판정은 조회 시 파생한다: document_id가 연결되고, 그 문서가 승인 불필요면 정본(current_version_id) 존재 · 승인 필요면 정본 상태 APPROVED일 때 완료다. 판정을 저장하면 문서 상태 전이(승인·반려·폐기)마다 동기화 트리거가 필요해진다(0790 설계).
- **문서 상태가 판정에 자동 반영된다** — 승인 필요 문서의 정본이 반려·폐기로 바뀌면 별도 갱신 없이 다음 조회부터 "승인 대기/미비"로 내려간다. 저장 파생이 아니라 조회 파생이라 가능한 동작이다.
- 라이브 2행(2026-08-02 검증 데이터): P26-001 요구사항정의서(필수 · REQ · REQ-001 연결 = 완료) · 회의록 모음(선택 · MINUTES-001 연결 = 완료).

### tasks.milestone_id (기존 테이블 확장)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| milestone_id | uuid | Y | FK → project_milestones.id (**SET NULL**) | 마일스톤 연결. NULL이 정상(마일스톤 없는 태스크) |

- 인덱스 tasks_milestone_idx 신설. 마일스톤 삭제 시 태스크는 남고 연결만 풀린다(SET NULL).
- **tasks_column_guard 잠금이 10 → 11컬럼이 됐다**(+milestone_id, 0770) — 일정 마디 배정도 start_date · due_at와 같은 계획 축이라 리더·PM/PL 전용이다. 정본 [04_tasks.md](./04_tasks.md).
- **tasks_milestone_guard(신설, definer)** 가 "마일스톤과 태스크의 프로젝트 일치"를 강제한다 — 아래 가드 절.

---

## RLS 정책 14개 (+storage 3)

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| documents | documents_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() |
| documents | documents_insert | INSERT | WITH CHECK can_author_project(project_id) AND (owner_id = uid OR is_admin()) |
| documents | documents_update | UPDATE | USING·WITH CHECK 모두 can_write_project(project_id) |
| documents | documents_delete | DELETE | is_admin() |
| document_versions | document_versions_select | SELECT | EXISTS(그 문서가 보인다) — documents RLS를 하위 질의로 상속(task_links_select 선례) |
| document_access_logs | document_access_logs_select | SELECT | is_admin() OR 그 버전이 속한 프로젝트의 is_project_manager() |
| project_milestones | project_milestones_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() |
| project_milestones | project_milestones_insert | INSERT | WITH CHECK project_id ∈ led_project_ids() OR is_admin() |
| project_milestones | project_milestones_update | UPDATE | USING·WITH CHECK 모두 project_id ∈ led_project_ids() OR is_admin() |
| project_milestones | project_milestones_delete | DELETE | project_id ∈ led_project_ids() OR is_admin() |
| project_checklist_items | project_checklist_items_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() |
| project_checklist_items | project_checklist_items_insert | INSERT | WITH CHECK project_id ∈ led_project_ids() OR is_admin() |
| project_checklist_items | project_checklist_items_update | UPDATE | USING·WITH CHECK 모두 project_id ∈ led_project_ids() OR is_admin() |
| project_checklist_items | project_checklist_items_delete | DELETE | project_id ∈ led_project_ids() OR is_admin() |

- **열람은 전부 프로젝트 가시성 축 그대로다**(projects_select와 동일 3분기) — 문서·버전·마일스톤·체크리스트에 별도 열람 등급을 두지 않는다.
- **document_versions·document_access_logs에 쓰기 정책이 없는 것은 누락이 아니라 설계다**(0740 설계 ⑤) — 버전 채번·상태 전이·감사 기록은 definer RPC(0760)만 수행한다. 봉인 테이블 목록(README의 접근 모델)에 이 두 테이블이 더해졌다.
- **권한 매트릭스(D-31)**: 등록·버전 업로드 = VIEWER 제외 참여자(can_author_project) / 속성 수정·폐기 = PM·admin(can_write_project) / 승인·반려 = PM·PL·admin(RPC 내부 검사) / 마일스톤·**체크리스트** 관리 = PM·PL·admin(led_project_ids — 태스크 생성 권한과 동일 등급).
- **감사 열람이 admin + 그 프로젝트 PM인 이유**: 반출 추적은 자산 관리 책임 축이라 PL·MEMBER에게 열지 않는다. team_access_logs(admin 전용)보다 한 단계 넓은 것은 산출물 반출의 1차 책임이 PM에게 있어서다.

### storage.objects 정책 3개 — project-docs 버킷

| 정책 | cmd | 조건 |
|------|-----|------|
| project_docs_select | SELECT | 경로 첫 세그먼트(project_id) ∈ my_project_ids() OR is_admin() OR ∈ led_member_project_ids() |
| project_docs_insert | INSERT | can_author_project(경로 첫 세그먼트) |
| project_docs_delete | DELETE | is_admin() |

- **UPDATE 정책이 없다** — 버전은 append-only라 오브젝트 교체 개념 자체가 없다(task-files의 "교체 = 삭제 후 재업로드"보다 더 엄격하다).
- 버킷: **project-docs**(비공개 · 50MB · MIME 18종 — Office 구/신 형식 · PDF · 이미지 · 텍스트 · zip · **HWP 3종 MIME**). task-files(10MB · 15종)를 재사용하지 않은 이유는 보존 기간·경로 규약·허용 MIME·용량이 전부 다르고, task 삭제 CASCADE가 산출물에 닿으면 안 되기 때문이다(D-31).
- 오브젝트 키 {project_id}/{document_id}/{uuid}_{safe_name}: 첫 세그먼트가 권한 축이다. **버전 번호가 아니라 uuid인 이유** — 번호는 add_document_version RPC가 채번하는데 Storage 업로드가 그보다 먼저다(메타 먼저 쓰면 깨진 버전이 목록에 뜬다). 원본 파일명은 document_versions.file_name이 보존한다.

---

## 헬퍼·가드

### private.can_author_project(uuid) — 작성 권한(신설, 0750)

is_admin() OR "그 프로젝트의 활성(left_at IS NULL) PM·PL·MEMBER"를 판정한다. **VIEWER만 빠진다** — 열람 전용 참여라는 역할 정의가 이 함수 하나로 강제된다. STABLE · security definer · SET search_path = '' · authenticated 전용(0200 헬퍼 규약). 프로젝트 축 헬퍼는 6 → **7종**, private 함수는 15 → **16종**이 됐다.

### documents_column_guard (신설, 0740 — invoker)

BEFORE UPDATE에서 두 가지를 지킨다. auth.uid()가 NULL인 경로(마이그레이션·service role)는 신뢰 경로로 통과한다.

1. **doc_no·project_id는 발급 후 불변** — 바꾸면 대외 인용·감사 추적이 끊긴다. 위반은 document.field_locked.
2. **current_version_id는 GUC 신호 경로만** — app.doc_version_sync가 '1'이 아닌 세션의 변경을 거부한다. 신호는 RPC(0760)가 정본 갱신 직전 set_config(…, true — 트랜잭션 로컬)로 세우고 **갱신 직후 '0'으로 즉시 되돌린다**. 되돌리지 않으면 같은 트랜잭션의 후속 직접 UPDATE가 잔존 신호로 가드를 통과한다 — 실측으로 확인된 결함을 수정한 것이다(2026-08-02 검증 D9 항목: 첫 시험에서 신호 잔존으로 가드 통과를 확인 → RPC에 리셋 추가 → 재시험 통과).

### tasks_milestone_guard (신설, 0770 — definer)

tasks BEFORE INSERT OR UPDATE OF milestone_id, project_id에서 "태스크와 마일스톤의 project_id 일치"를 강제한다. 위반은 project.milestone_mismatch, 마일스톤이 없으면 common.not_found. **definer인 이유**: RLS로 가려진 마일스톤을 못 보면 경계 위반을 통과시킨다(tasks_project_link_guard와 같은 논증). **UPDATE OF에 project_id도 걸려 있다** — 마일스톤이 걸린 태스크를 다른 프로젝트로 옮기는 경로도 같은 가드가 막는다.

### checklist_document_guard (신설, 0790 — definer)

project_checklist_items BEFORE INSERT OR UPDATE OF document_id, project_id에서 "항목과 연결 문서의 project_id 일치"를 강제한다. 위반은 **project.checklist_mismatch**, 문서가 없으면 common.not_found. document_id가 NULL이면 통과한다(연결 해제는 항상 허용). **definer인 이유는 tasks_milestone_guard와 같다** — RLS로 가려진 문서를 못 보면 존재·소속 오판이 난다. milestone_mismatch를 재사용하지 않고 코드를 신설한 이유는 문안이 갈려야 사용자가 원인을 특정해서다(0790 설계).

---

## ERD

```mermaid
erDiagram
    projects ||--o{ documents : "owns (RESTRICT)"
    documents ||--o{ document_versions : "versioned (CASCADE)"
    documents |o..o| document_versions : "current (SET NULL)"
    document_versions ||--o{ document_access_logs : "audited (CASCADE)"
    projects ||--o{ project_milestones : "scheduled (CASCADE)"
    projects ||--o{ project_checklist_items : "tracked (CASCADE)"
    documents |o..o{ project_checklist_items : "checks (SET NULL)"
    project_milestones |o..o{ tasks : "groups (SET NULL)"
    auth_users |o..o{ documents : "owner (SET NULL)"
    auth_users |o..o{ document_versions : "uploader/reviewer (SET NULL)"
    auth_users ||--o{ document_access_logs : "accessed (CASCADE)"
    documents {
        uuid id PK
        uuid project_id FK "RESTRICT"
        text doc_no UK "P26-001-DESIGN-001"
        text title "1-100자"
        document_type doc_type "8값"
        boolean requires_approval "문서 단위"
        boolean is_deliverable "납품은 승인 필수"
        uuid current_version_id FK "정본, RPC만 갱신"
        timestamptz archived_at "폐기"
    }
    document_versions {
        uuid id PK
        uuid document_id FK "CASCADE, UQ성분"
        integer major "UQ성분"
        integer minor "UQ성분"
        text version_no "생성 컬럼 2.1"
        text storage_path UK
        text change_note "필수 1-300자"
        document_version_status status "5값"
        uuid reviewer_id FK
        text review_comment "반려 시 필수"
    }
    document_access_logs {
        uuid id PK
        uuid version_id FK "CASCADE"
        uuid user_id FK "CASCADE"
        text action "VIEW/DOWNLOAD"
    }
    project_milestones {
        uuid id PK
        uuid project_id FK "CASCADE"
        text name "1-50자"
        milestone_phase phase "6값"
        date due_date
        boolean done
    }
    project_checklist_items {
        uuid id PK
        uuid project_id FK "CASCADE"
        text name "1-100자"
        document_type doc_type "참고 분류(선택)"
        boolean required
        uuid document_id FK "연결이 곧 체크, SET NULL"
        integer sort_order
    }
    tasks {
        uuid id PK
        uuid project_id FK "nullable"
        uuid milestone_id FK "nullable, SET NULL"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| projects → documents | 1 : N | **RESTRICT** | 문서가 있는 프로젝트는 지워지지 않는다. 산출물은 납품 자산이다 |
| documents → document_versions | 1 : N | **CASCADE** | 문서 하드 삭제(admin 예외)는 버전을 데려간다 |
| document_versions → documents (current_version_id) | 0..1 : 1 | **SET NULL** | 정본 버전이 지워지면 포인터만 풀린다(순환 FK) |
| document_versions → document_access_logs | 1 : N | **CASCADE** | 버전 정리 시 감사 행 정리 |
| projects → project_milestones | 1 : N | **CASCADE** | 마일스톤은 일정 마디 — 프로젝트를 따라간다 |
| project_milestones → tasks (milestone_id) | 0..1 : N | **SET NULL** | 마일스톤 삭제 시 태스크는 남고 연결만 풀린다 |
| projects → project_checklist_items | 1 : N | **CASCADE** | 체크리스트는 대조표 — 프로젝트를 따라간다 |
| documents → project_checklist_items (document_id) | 0..1 : N | **SET NULL** | 문서 하드 삭제 시 항목은 남고 미완으로 복귀한다 |

---

## 특이사항

- **정본이 두 겹으로 지켜진다.** "지금 정본이 무엇인가"(current_version_id)는 ① documents_column_guard의 GUC 신호 검사로 직접 UPDATE가 막히고 ② 그 신호를 세울 수 있는 유일한 코드가 definer RPC 2종(add_document_version · review_document_version)이다. 승인과 정본 갱신과 구본 OBSOLETE가 한 트랜잭션이라 "승인본이 둘"이 되는 창이 없다.
- **즉시 정본 경로가 있다.** requires_approval = false 문서는 업로드 즉시 APPROVED + 정본 갱신 + 구본 OBSOLETE까지 한 번에 간다(add_document_version 내부). 회의록·주간보고 같은 통보성 문서가 결재 없이 흐르게 하는 D-31의 핵심 편의다.
- **감사 기록이 다운로드보다 먼저다.** 앱은 log_document_access(DOWNLOAD) 성공 후에만 서명 URL(60초)을 발급한다 — 발급 = 반출로 본다. VIEW 액션도 스키마·RPC가 받지만 앱 호출부는 아직 DOWNLOAD뿐이다.
- **enum이 아닌 CHECK가 하나 있다.** document_access_logs.action은 2값 CHECK다 — 확장 계획이 없는 2값에 enum을 만들지 않는다(enum 카운트에 들지 않는 이유).
- **realtime 등재가 없다.** tasks · notifications · task_links 3종 그대로다 — 문서 목록은 조회 시점 데이터로 충분하다.
- **버전 삭제 표면이 없다.** 잘못 올린 버전도 지우지 않고 새 버전으로 덮는 것이 규약이다(append-only). 정리가 필요하면 admin의 documents_delete(하드 삭제) 예외 경로뿐이다.

## 관련 문서

- 프로젝트 축(상위 도메인) → [15_projects.md](./15_projects.md)
- 태스크 잠금 11컬럼 → [04_tasks.md](./04_tasks.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- RPC 입출력·권한 → [../06_api/18_documents.md](../06_api/18_documents.md)
- 버킷·Storage 구조 → [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)
