# 06_api / 18 산출물 문서·버전·마일스톤·체크리스트 (DOC·MS·CHK)

> **대상**: 산출물 도메인의 데이터 표면 — RPC 5종(register_document · add_document_version · request_document_review · review_document_version · log_document_access), documents·document_versions·project_milestones·project_checklist_items 조회·직접 DML, Storage 업로드·다운로드 경로
> **작성일**: 2026-08-02
> **개정일**: 2026-08-02(2차) — 체크리스트(Phase 3-W2 · 0790) 표면 4개 등재: useChecklist · create/update/deleteChecklistItem(직접 DML — RPC 없음) · 에러 project.checklist_mismatch
> **원천**: daylog/src/lib/data/mutations/documents.ts · milestones.ts · **checklist.ts** · daylog/src/lib/data/queries.ts(useProjectDocuments · useDocumentVersions · useMilestones · **useChecklist**) · mappers.ts · lib/types.ts · db_migration/0740_documents.sql · 0750_document_rls.sql · 0760_rpc_documents.sql · 0770_milestones.sql · **0790_project_checklist.sql** · 1010_project_docs_bucket.sql · 라이브 Supabase 실측(2026-08-02 — pg_proc prosecdef·proacl · 실브라우저 전 흐름 ↔ DB 행 대조)

산출물 도메인의 쓰기는 **세 갈래**다. 서버에서만 할 수 있는 계산·원자 처리가 있으면 RPC, 없으면 직접 DML, 파일 실체는 Storage다 — register_document는 문서번호({코드}-{분류}-{NNN}) 원자 채번이, add_document_version은 버전 채번(major.minor) + "승인 불필요 문서 즉시 정본"이, request/review는 상태 전이·정본 갱신·알림의 한 트랜잭션이 서버에만 있다. 반면 문서 속성(제목·승인 필요·납품 대상)·폐기와 마일스톤 4필드는 서버 계산이 없어 직접 DML이며 RLS와 가드가 최종 강제한다(projects.ts의 갈래 논증과 대칭).

**document_versions에는 쓰기 정책 자체가 없다**(0740 설계 ⑤) — 버전을 만들 수 있는 유일한 경로가 add_document_version(definer)이다. 직접 DML 갈래가 문서 속성에는 있고 버전에는 없는 것이 이 도메인의 핵심 통제다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| append-only | 버전은 교체·삭제 대신 새 행으로 쌓고 폐기는 상태(OBSOLETE)로 표현한다. Storage에도 UPDATE 정책이 없고 삭제는 admin 전용이다 |
| 업로드 순서 | **Storage 먼저 → RPC(메타)**. 메타를 먼저 쓰면 업로드 실패 시 깨진 버전이 타임라인에 뜬다. RPC 실패 시 방금 올린 오브젝트를 **최선 노력으로 보상 삭제**한다(attachments.ts 선례). 오브젝트 키가 버전 번호가 아니라 uuid인 이유 — 번호는 RPC가 채번하는데 업로드가 먼저라 그 시점에 번호를 모른다 |
| 다운로드 순서 | **감사 먼저 → 서명 URL**. log_document_access(DOWNLOAD) 성공 후에만 60초 서명 URL을 발급한다 — 발급 = 반출로 본다 |
| definer 통제 | RPC 5종 중 4종이 definer다(register_document만 invoker). definer는 RLS를 우회하므로 **함수 첫머리의 검사(can_author_project · 업로더 본인 · led_project_ids · 가시성 EXISTS)가 최종 강제**다 |
| 에러 정제 | mutations/documents.ts의 refineDocError(DOC_ERROR_TEXT)·milestones.ts의 refineMsError(MS_ERROR_TEXT)가 RAISE 원문만 골라 HTTP 상태·한국어 문안으로 교체하고 42501은 document.forbidden·project.forbidden으로 오버라이드한다 |
| 0행 확인 | UPDATE·DELETE 직접 DML 4종 전부 .select("id") + assertAffected로 영향 행을 확인한다 — RLS 불통과(0행)를 성공으로 처리하지 않는다(projects.ts와 동일 계약) |
| 갱신 정책 | 낙관적 갱신을 두지 않는다. 전 변이가 성공 후 invalidateAll()이다 — 버전 상태는 정본 포인터·타임라인·목록 배지를 한꺼번에 바꾼다 |
| 임베드 | useProjectDocuments가 정본 버전을 **FK 이름 지정 임베드**(document_versions!documents_current_version_fk)로 함께 받는다 — 순환 FK라 이름을 지정하지 않으면 모호하다. owner·uploader·reviewer는 auth.users 참조라 임베드가 성립하지 않아 profiles를 별도 조회해 합친다 |
| 전역 규약 | 클라이언트 3종·에러 규격·toApiError 판정 순서·캐시 정책은 [01_conventions.md](./01_conventions.md)가 정본이다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|------|------|
| 1 | RPC | register_document(p_project_id, p_title, p_doc_type, p_requires_approval, p_is_deliverable) — **invoker** | VIEWER 제외 참여자 · 관리자 | — | F-DOC-02 |
| 2 | RPC | add_document_version(p_document_id, p_storage_path, p_file_name, p_file_size, p_mime_type, p_change_note, p_major) — **definer** | VIEWER 제외 참여자 · 관리자 | — | F-DOC-04 · F-DOC-07 |
| 3 | RPC | request_document_review(p_version_id) — **definer** | 그 버전의 업로더 본인 · 관리자 | — | F-DOC-05 |
| 4 | RPC | review_document_version(p_version_id, p_approve, p_comment) — **definer** | 그 프로젝트 PM·PL · 관리자 | — | F-DOC-06 · F-DOC-07 |
| 5 | RPC | log_document_access(p_version_id, p_action) — **definer** | 그 버전이 보이는 사용자 전원 | — | F-DOC-08 |
| 6 | 직접 쿼리(조회) | useProjectDocuments(projectId) — 폐기 제외 + 정본 임베드 + 담당자 표시명 합성 | 프로젝트 가시 범위 | 고정 왕복 | F-DOC-01 |
| 7 | 직접 쿼리(조회) | useDocumentVersions(documentId) — 버전 내림차순 + 업로더·검토자 표시명 합성 | 위와 같음 | 고정 왕복 | F-DOC-03 |
| 8 | 직접 쿼리(조회) | useMilestones(projectId) — 마일스톤 + 연결 태스크 진척 합성 | 위와 같음 | 고정 왕복 | F-MS-01 · F-MS-05 |
| 9 | 직접 쿼리(변이) | updateDocument(id, patch) — 제목·승인 필요·납품 대상 | 그 프로젝트 PM · 관리자 | — | F-DOC-09 |
| 10 | 직접 쿼리(변이) | archiveDocument(id) — archived_at 기록(soft delete) | 위와 같음 | — | F-DOC-10 |
| 11 | 직접 쿼리(변이) | createMilestone(projectId, input) | PM·PL · 관리자 | — | F-MS-02 |
| 12 | 직접 쿼리(변이) | updateMilestone(id, patch) — 이름·단계·납기·완료 | 위와 같음 | — | F-MS-02 · F-MS-03 |
| 13 | 직접 쿼리(변이) | deleteMilestone(id) — 연결 태스크는 FK SET NULL로 풀린다 | 위와 같음 | — | F-MS-04 |
| 14 | 직접 쿼리(조회) | useChecklist(projectId) — 항목 + 연결 문서 임베드(완료 파생 판정) | 프로젝트 가시 범위 | 고정 왕복 | F-CHK-01 |
| 15 | 직접 쿼리(변이) | createChecklistItem(projectId, input) — 이름·참고 분류·필수 | PM·PL · 관리자 | — | F-CHK-02 |
| 16 | 직접 쿼리(변이) | updateChecklistItem(id, patch) — 이름·분류·필수·**document_id(연결 = 체크)** | 위와 같음 | — | F-CHK-02 · F-CHK-03 |
| 17 | 직접 쿼리(변이) | deleteChecklistItem(id) | 위와 같음 | — | F-CHK-02 |

- 표면 17개 = RPC 5(1~5) · 직접 쿼리(조회) 4(6~8·14) · 직접 쿼리(변이) 8(9~13·15~17). Route Handler는 없다 — service role·서버 시크릿이 필요한 경로가 없다.
- **체크리스트에 RPC가 없는 이유** — 서버 계산(채번·상태 전이)이 없다. 완료 판정은 저장하지 않고 useChecklist가 연결 문서를 이름 지정 임베드(document:documents(doc_no, requires_approval, current_version:…))로 함께 받아 매퍼가 파생한다: 승인 불필요면 정본 존재 · 승인 필요면 정본 상태 APPROVED. 교차 프로젝트 연결은 checklist_document_guard(definer)가 project.checklist_mismatch(422)로 막고 CHECKLIST_ERROR_TEXT가 "다른 프로젝트의 문서는 연결할 수 없습니다."로 정제한다. UPDATE·DELETE는 assertAffected 계약을 따른다(0행 → project.forbidden).
- **uploadDocumentVersion·downloadVersion은 별도 표면이 아니라 2번·5번 RPC의 호출부다** — 각각 Storage 업로드(+보상 삭제)와 서명 URL 발급을 앞뒤로 감싼다.
- **버전 삭제 표면이 없다.** 잘못 올린 버전은 새 버전으로 덮는다(append-only). 문서 하드 삭제도 RLS상 admin에게 열려 있으나 앱에 호출부를 두지 않았다(projects DELETE 선례).

## 상세

### 1. register_document — 문서 등록 + 번호 원자 채번 (RPC · F-DOC-02)

```
register_document(p_project_id uuid, p_title text, p_doc_type document_type,
                  p_requires_approval boolean default true,
                  p_is_deliverable boolean default false)
  returns public.documents
  plpgsql · volatile · security invoker · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 권한 | **invoker다.** 최종 강제는 documents_insert 정책(can_author_project AND owner_id = uid OR admin)이며 함수는 별도 권한 검사를 하지 않는다(create_project 선례) |
| 사전 검증 | 프로젝트 부재 → common.not_found · CLOSED 또는 보관 → **project.closed**(종료된 건에 산출물을 등록하지 않는다) |
| 원자 채번 | pg_advisory_xact_lock(hashtext('doc_no_' ‖ project_id ‖ doc_type))으로 **같은 프로젝트·같은 분류**의 채번을 직렬화한다. 락 안에서 그 분류 최대 순번 + 1을 뽑아 {프로젝트코드}-{분류}-{NNN}(3자리 zero-pad)으로 INSERT한다 |
| 납품 강제 | p_is_deliverable이면 requires_approval을 함께 세운다 — CHECK(documents_deliverable_approval_chk)가 최종 강제하고 RPC는 조기 정합을 보탠다 |
| 반환 | documents 행 전체. 앱은 dbToProjectDocument로 매핑해 성공 토스트에 문서번호를 싣는다 |
| 호출부 | registerDocument(input) — 다이얼로그가 제목(1~100자)·분류 8종·승인 필요·납품 대상을 받는다. **doc_no 입력란이 없다**(고를 수 없는 값을 입력처럼 두지 않는다 — create_project의 code와 같은 판단) |

### 2. add_document_version — 버전 추가(유일한 쓰기 경로 · RPC · F-DOC-04·07)

```
add_document_version(p_document_id uuid, p_storage_path text, p_file_name text,
                     p_file_size integer, p_mime_type text, p_change_note text,
                     p_major boolean default false)
  returns public.document_versions
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 순서 | ① 미인증 → auth.unauthenticated(28000) ② 문서 부재 → common.not_found ③ 폐기 문서 → **document.archived** ④ can_author_project 불통과 → **document.not_author** |
| definer 사유 | document_versions에 INSERT 정책이 없어 이 함수가 **유일한 쓰기 경로**다. ④의 검사가 최종 강제다 |
| 버전 채번 | pg_advisory_xact_lock(hashtext('doc_ver_' ‖ document_id))으로 문서 단위 직렬화. **초판은 1.0 고정**, p_major = false면 현재 major의 minor + 1(경미 수정), true면 major + 1·minor 0(중대 변경) |
| 즉시 정본 | requires_approval = false 문서는 같은 트랜잭션에서 status를 APPROVED로 바꾸고 구 APPROVED를 OBSOLETE로 물린 뒤 정본 포인터를 갱신한다. **GUC 신호(app.doc_version_sync)를 '1'로 세워 가드를 통과하고 갱신 직후 '0'으로 되돌린다** — 되돌리지 않으면 같은 트랜잭션의 후속 직접 UPDATE가 잔존 신호로 가드를 통과한다(검증 D9에서 실측으로 잡아 수정한 결함) |
| 변경 사유 | change_note 필수(CHECK 1~300자) — 사유 없는 버전은 이력 가치가 없다 |
| 호출부 | uploadDocumentVersion(documentId, file, {major, changeNote}) — ① 선검증(50MB·MIME 18종·HWP 확장자 보정) ② 문서에서 project_id를 읽어 오브젝트 키 {project_id}/{document_id}/{uuid}_{safe_name} 생성 ③ Storage 업로드 ④ RPC ⑤ RPC 실패 시 오브젝트 보상 삭제 |

### 3. request_document_review — 검토 요청 (RPC · F-DOC-05)

```
request_document_review(p_version_id uuid) returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 순서 | ① 미인증 ② 버전 부재 → common.not_found ③ 업로더 본인 아님(admin 예외) → **document.not_author** ④ DRAFT 아님 → **document.invalid_transition** |
| 전이 | DRAFT → IN_REVIEW 한 갈래뿐이다 — REJECTED에서 재요청할 수 없고 수정본은 새 버전으로 올린다 |
| 알림 | 그 프로젝트의 **활성 PM·PL 전원**(요청자 제외)에게 DOC_REVIEW_REQUESTED. 제목은 문서번호 기준, 링크는 /projects/{id}/documents |

### 4. review_document_version — 승인/반려 (RPC · F-DOC-06)

```
review_document_version(p_version_id uuid, p_approve boolean, p_comment text default null)
  returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 순서 | ① 미인증 ② 버전 부재 → common.not_found ③ PM·PL·admin 아님 → **team.not_admin**(전용 코드를 만들지 않는다 — assign 선례) ④ IN_REVIEW 아님 → document.invalid_transition ⑤ 반려인데 사유 공백 → **document.comment_required** |
| 승인 경로 | APPROVED + reviewer_id·reviewed_at·review_comment 기록 → 구 APPROVED 전부 OBSOLETE → GUC 신호 세우고 정본 포인터 갱신 후 즉시 리셋. **승인·구본 폐기·정본 갱신이 한 트랜잭션**이라 "승인본이 둘"인 창이 없다 |
| 반려 경로 | REJECTED + 검토 메타 기록. 정본은 건드리지 않는다 |
| 알림 | 업로더에게 DOC_APPROVED 또는 DOC_REJECTED 1건(행위자 본인이면 생략). 반려 알림의 본문은 반려 사유다 |

### 5. log_document_access — 접근 감사 (RPC · F-DOC-08)

```
log_document_access(p_version_id uuid, p_action text) returns void
  plpgsql · volatile · security definer · search_path = ''
```

| 항목 | 내용 |
|------|------|
| 검증 | action은 'VIEW'·'DOWNLOAD'만(common.validation_failed) · 버전 가시성(프로젝트 3축)을 definer가 직접 확인해 밖이면 common.not_found |
| 유일 경로 | document_access_logs에 INSERT 정책이 없다 — 이 함수가 감사 원장의 유일한 기록 경로다(team_access_logs 선례) |
| 호출부 | downloadVersion(versionId) — **감사 기록 성공 후에만** storage_path를 읽어 60초 서명 URL(download: 원본 파일명)을 발급한다. VIEW 액션은 스키마가 받지만 앱 호출부는 아직 DOWNLOAD뿐이다 |

### 6~8. 조회 3종

| 훅 | 쿼리 | 키 | 비고 |
|----|------|----|------|
| useProjectDocuments(projectId) | documents select *, current_version 임베드 where project_id eq · archived_at is null order by doc_no → profiles in(ownerIds) | ['project-documents', projectId] | **폐기 제외가 쿼리 계약이다**. 정본 버전(version_no·status)을 FK 이름 지정 임베드로 함께 받아 N+1이 없다 |
| useDocumentVersions(documentId) | document_versions select * eq document_id order major desc, minor desc → profiles in(uploader·reviewer ids) | ['document-versions', documentId] | 행 확장(아코디언)을 연 문서만 조회한다 — 목록 진입 시 전 문서의 버전을 미리 당기지 않는다 |
| useMilestones(projectId) | project_milestones order sort_order, due_date **+ tasks(milestone_id, status) 병렬 조회** 후 마일스톤별 진척 접기 | ['milestones', projectId] | 진척(taskCount·doneTaskCount)은 **2왕복 고정**으로 합성한다 — 마일스톤별 질의 반복(N+1)을 두지 않는다 |

- 세 훅 다 UseQueryResult 계약이다(프로젝트 도메인 5상태 렌더 규약 — [17_projects.md](./17_projects.md) 참조).

### 9~13. 변이 5종(직접 DML)

| 함수 | 대상 | 서버 강제 |
|------|------|-----------|
| updateDocument(id, patch) | title · requires_approval · is_deliverable | RLS documents_update(can_write_project) + CHECK. doc_no·project_id·current_version_id는 documents_column_guard가 잠근다 |
| archiveDocument(id) | archived_at = now() | 위 정책과 같은 축. 폐기 후 버전 추가는 RPC가 document.archived로 거부한다 |
| createMilestone(projectId, input) | name(1~50) · phase · due_date | RLS project_milestones_insert(led_project_ids OR admin) |
| updateMilestone(id, patch) | name · phase · due_date · done | RLS project_milestones_update(같은 축) |
| deleteMilestone(id) | 행 삭제 | RLS project_milestones_delete(같은 축). tasks.milestone_id는 FK SET NULL로 풀린다 — 태스크는 남는다 |
| createTask·updateTask의 milestone_id 축 | tasks.milestone_id | tasks_milestone_guard(프로젝트 일치) + tasks_column_guard(잠금 11컬럼). **앱 표면은 아직 없다**(F-MS-06 · P2) — 소유 문서 [06_board_tasks.md](./06_board_tasks.md) |

- UPDATE·DELETE 4종(9·10·12·13) 전부 **.select("id") + assertAffected**로 0행을 403으로 되돌린다. 마일스톤에 RPC를 두지 않는 이유는 4필드를 그대로 넣고 빼는 것이 전부라 서버 계산이 없어서다(taskLinks 선례) — 권한은 RLS가, 태스크 연결의 프로젝트 일치는 tasks_milestone_guard가 최종 강제한다.

## 에러 코드

| 코드 | HTTP | 발생 경로 | 정제 |
|------|:----:|-----------|:----:|
| document.field_locked | 403 | documents_column_guard — doc_no·project_id 변경, GUC 신호 없는 정본 포인터 변경 | ✔ |
| document.not_author | 403 | add_document_version(can_author_project 불통과) · request_document_review(업로더 아님) | ✔ |
| document.archived | 422 | add_document_version — 폐기 문서에 버전 추가 | ✔ |
| document.invalid_transition | 422 | request(DRAFT 아님) · review(IN_REVIEW 아님) | ✔ |
| document.comment_required | 422 | review — 사유 없는 반려 | ✔ |
| document.forbidden | 403 | **앱 전용** — refineDocError의 42501 오버라이드 + assertAffected 0행 | ✔ |
| document.too_large | 422 | **앱 전용** — 업로드 선검증(50MB) | ✔ |
| document.type_blocked | 422 | **앱 전용** — 업로드 선검증(MIME 18종 밖) | ✔ |
| project.closed | 422 | register_document — 종료·보관 프로젝트 | ✔ |
| project.milestone_mismatch | 422 | tasks_milestone_guard — 교차 프로젝트 연결 | ✔(refineMsError) |
| **project.checklist_mismatch** | 422 | checklist_document_guard — 항목에 타 프로젝트 문서 연결(가드 발화 실측 2026-08-02) | ✔(CHECKLIST_ERROR_TEXT) |
| project.forbidden | 403 | 마일스톤·체크리스트 변이 — 42501 오버라이드 + 0행 | ✔ |
| team.not_admin | 403 | review_document_version — PM·PL·admin 아님 | ✔("승인·반려는 PM·PL·관리자만") |
| common.not_found | 404 | 문서·버전·마일스톤 부재 또는 가시 범위 밖 | ✔ |
| common.validation_failed | 400/422 | CHECK 위반 · 변경 사유 길이 · 빈 파일 | 기본 매핑 + 선검증 문안 |

전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

## 연동 테이블

**documents** · **document_versions** · **document_access_logs** · **project_milestones** · **project_checklist_items** · **tasks**(milestone_id) · **projects**(CLOSED 판정·코드) · **profiles**(표시명) · **notifications**(DOC_* 3종) · storage.objects(**project-docs**)

private 헬퍼는 can_author_project(작성 축)와 프로젝트 가시성 3축(my_project_ids · led_member_project_ids · is_admin)을 쓴다. 스키마 정본은 [../05_database/16_documents.md](../05_database/16_documents.md)다.

## 추적성

| 표면 | 기능ID | 화면 |
|------|--------|------|
| register_document | F-DOC-02 | PROJ-DOCS |
| useProjectDocuments | F-DOC-01 | PROJ-DOCS |
| add_document_version(+Storage 업로드) | F-DOC-04 · F-DOC-07(즉시 정본) | PROJ-DOCS |
| request_document_review | F-DOC-05 | PROJ-DOCS |
| review_document_version | F-DOC-06 · F-DOC-07(승인=정본) | PROJ-DOCS |
| useDocumentVersions | F-DOC-03 | PROJ-DOCS |
| log_document_access(+서명 URL) | F-DOC-08 | PROJ-DOCS |
| updateDocument | F-DOC-09 | PROJ-DOCS |
| archiveDocument | F-DOC-10 | PROJ-DOCS |
| DOC_* 알림 3종(RPC 내 발화) | F-DOC-11 | NOTIF-LIST |
| useMilestones | F-MS-01 · F-MS-05 | PROJ-MILESTONE |
| createMilestone · updateMilestone | F-MS-02 · F-MS-03(완료 전환) | PROJ-MILESTONE |
| deleteMilestone | F-MS-04 | PROJ-MILESTONE |
| tasks.milestone_id 쓰기 경로 | F-MS-06(태스크 생성·상세의 마일스톤 셀렉트 — 2026-08-02 Phase 3-W1 구현) | BOARD-KANBAN · TASK-DETAIL |
| useChecklist | F-CHK-01 | PROJ-CHECKLIST |
| createChecklistItem · updateChecklistItem · deleteChecklistItem | F-CHK-02 · F-CHK-03(문서 연결) | PROJ-CHECKLIST |

## 관련 문서

- 스키마·RLS·가드·버킷 정본 → [../05_database/16_documents.md](../05_database/16_documents.md)
- 함수·트리거 전수 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 기능 명세 → [../02_features/17_documents.md](../02_features/17_documents.md)
- 화면 명세 → [../07_screen/16_documents.md](../07_screen/16_documents.md)
- 프로젝트 표면(상위 도메인) → [17_projects.md](./17_projects.md)
- Storage 아키텍처 → [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
