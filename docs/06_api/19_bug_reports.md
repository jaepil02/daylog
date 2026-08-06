# 06_api / 19 버그 리포트 (BUG)

> **대상**: 버그 제보 도메인의 데이터 접근 표면 9개 — 목록 2스코프 조회 · sys_admin 판정 · 제보 생성·수정·삭제 · bug-files 첨부 업로드·삭제·다운로드 · update_bug_report_status RPC
> **작성일**: 2026-08-06
> **원천**: daylog/src/lib/data/bug-reports.ts · daylog/src/lib/data/mutations/bug-reports.ts · daylog/src/lib/data/keys.ts · db_migration/0800_bug_reports.sql · 0810_bug_report_rls.sql · 0820_rpc_bug_reports.sql · 1020_bug_files_bucket.sql · 라이브 Supabase 실측(pg_policies · storage.buckets 2026-08-06)

전 구성원이 제품 결함을 제보하고 **시스템 관리자(sys_admin)** 가 처리하는 도메인이다. 표면은 두 계층뿐이다 — 직접 쿼리와 앱 RPC 1종이며 **Route Handler를 쓰지 않는다.** 브라우저에 둘 수 없는 자격 증명이 필요한 일이 없고, 권한 승격이 필요한 유일한 지점(상태 전이)은 definer RPC가 함수 안에서 판정하기 때문이다.

**태스크 이슈(task_issues)와 다른 축이다** — 이슈는 특정 태스크에 종속한 업무 사건이고 제보는 제품 결함 신고다. 그래서 tasks FK를 갖지 않으며, 알림도 task_id를 싣지 못한다(아래).

## 공통 규약

| 항목 | 내용 |
|------|------|
| 권한 축 | **둘이다** — ① sys_admin(전역 · profiles.is_sys_admin) ② 본인 작성 + PENDING(수정·삭제). 조직 역할(팀장·관리자)은 이 도메인에서 **아무 권한도 주지 않는다** |
| 가시성 | bug_reports_select = **reporter_id = auth.uid() OR private.is_sys_admin()**. 첨부 select는 부모 리포트 가시성을 EXISTS로 상속한다 |
| 쓰기 경로 | 생성·내용 수정·삭제·첨부는 **직접 쿼리**(RLS가 강제) · 상태 전이는 **RPC 단독**. 상태 축에 RLS UPDATE 정책이 아예 없어 RPC 밖에 경로가 없다 |
| 컬럼 잠금 | 작성자에게 열린 컬럼은 **content 하나뿐**이다. bug_reports_column_guard가 id · reporter_id · status · resolution · resolver_id · resolved_at · created_at 변경을 bug_report.field_locked(403)로 거부한다(sys_admin 세션과 auth.uid() NULL 신뢰 경로는 면제) |
| 첨부 | 실물은 비공개 버킷 **bug-files**(10MB · MIME 15종 · task-files와 같은 배열), 메타는 bug_report_attachments. **append-only라 UPDATE 정책이 없다** — 교체는 삭제 후 재업로드다 |
| 오브젝트 키 | {report_id}/{uuid}_{safe_name} — **첫 세그먼트가 Storage 정책의 권한 축**이다. 버킷명은 키에 넣지 않는다(넣으면 실제 경로가 bug-files/bug-files/…가 된다) |
| 서명 URL | 다운로드는 **클릭 시점에만** 60초 서명 URL을 발급한다. 발급된 URL은 철회할 수 없어 수명이 유일한 통제이며, download 옵션으로 Content-Disposition: attachment를 붙여 브라우저 인라인 실행을 막는다 |
| 캐시 무효화 | 변이 성공 후 전체 무효화(invalidateAll)를 쓴다. 쿼리 키는 qk.bugReports(scope) · qk.isSysAdmin이며 **isSysAdmin은 isAdmin과 별도 키**다 — 두 축은 포함 관계가 아니라 같은 키를 쓰면 한쪽 화면 분기가 다른 쪽 캐시로 갱신된다 |
| 정제 | refineBugReportError(BUG_REPORT_ERROR_TEXT) + toBugStorageError 2종. message === code인 RAISE 원문만 덮어쓴다 |

**scope="all"은 화면 분기용이지 권한이 아니다.** 일반 사용자가 "all"을 불러도 RLS가 본인 것만 돌려준다 — 권한 상승 경로가 아니다. 반대로 scope="mine"은 sys_admin이 "내 리포트" 탭을 볼 때 서버가 전건을 돌려주므로 **클라이언트가 아니라 쿼리에서** reporter_id로 좁힌다.

## 표면 요약

| # | 계층 | 이름 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|------|------|-------------|--------|
| 1 | 직접 쿼리 | **useBugReports(scope)** — 목록 최신순 | 본인 또는 sys_admin(RLS) | 고정 왕복 | BUG |
| 2 | 직접 쿼리 | **useIsSysAdmin()** — 화면 분기용 판정 | 본인 profiles 행 | — | BUG |
| 3 | 변이 | **createBugReport(content, files)** | 로그인 사용자 전원 | — | BUG |
| 4 | 변이 | **updateBugReportContent(id, content)** | 작성자 + PENDING | — | BUG |
| 5 | 변이 | **addBugReportFiles(id, files)** | 작성자 + PENDING | — | BUG |
| 6 | 변이 | **deleteBugReportAttachment(att)** | 작성자 + PENDING | — | BUG |
| 7 | 변이 | **deleteBugReport(report)** | 작성자 + PENDING | — | BUG |
| 8 | 변이 | **downloadBugAttachment(att)** — 60초 서명 URL | 리포트가 보이는 사용자 | — | BUG |
| 9 | **앱 RPC** | **update_bug_report_status(p_report_id, p_status, p_resolution)** | **sys_admin 전용**(definer) | — | BUG |

- 표면 9개 = 조회 2 · 변이 6 · RPC 1이다. **Route Handler는 0본**이다.
- 목록은 **고정 왕복**이다 — 조직 전체 제보 총량이 작아 전량을 한 번에 받고 화면이 잘라 보인다. 그래서 정렬 전용 인덱스(created_at desc)도 만들지 않았다(0800 §5).
- **첨부는 2쿼리 조합이지 N+1이 아니다** — 목록 1회 + 첨부 1회(in 절) + 표시명 1회로 왕복이 상수다. FK 이름 기반 임베드를 쓰지 않은 이유는 생성 타입의 Relationships 이름이 아직 실측되지 않은 추정값이기 때문이다.
- 작성자 표시명은 profiles를 별도 조회해 클라이언트에서 합친다(useProjectMembers의 displayNames 선례). **실패해도 목록 전체를 실패시키지 않는다** — profiles_select 범위 밖이면 이름만 null이 되고 본문은 그대로 보인다.

## 상세

### 1. useBugReports(scope) — 목록 조회

**반환**: BugReport[] — id · reporterId · reporterName(null 가능) · content · status · resolution · resolverId · resolvedAt · createdAt · updatedAt · attachments[]

| 항목 | 내용 |
|------|------|
| 처리 | ① getUser(미인증이면 빈 목록) ② bug_reports select — scope="mine"이면 reporter_id eq, created_at desc ③ 첨부(in report_ids, created_at asc)와 표시명(profiles in reporter_ids)을 **병렬** 조회 ④ report_id로 묶어 합성 |
| 미인증 처리 | 라우트 가드(proxy)가 이미 막지만 **훅이 스스로도 성립해야** 하므로 빈 목록을 돌려준다 |
| 표시명 실패 | 조회 실패·범위 밖이면 빈 Map을 돌려 reporterName이 null이 된다. **0850이 profiles_select에 sys_admin 축을 더하기 전에는 sys_admin이 타 팀 작성자 이름을 전혀 못 읽어 목록이 "확인 불가"로 채워졌다** — 그 결함을 정책 개정으로 해소했다 |

### 2. useIsSysAdmin() — 화면 분기 판정

profiles.is_sys_admin 단일 정본을 읽는다. **null은 로딩 상태**다. useIsAdmin과 같은 형태·같은 성격이며 **화면 분기(전체 탭·상태 전환 컨트롤)의 근거일 뿐 신뢰 경계가 아니다** — 최종 강제는 RLS와 RPC의 private.is_sys_admin() 검사다. 조회는 profiles_select의 id = auth.uid() 분기라 축과 무관하게 본인 행이 항상 읽힌다.

### 3. createBugReport — 제보 등록

| 항목 | 내용 |
|------|------|
| 처리 | ① 내용 선검증(1~4000자) ② 첨부 개수 선검증(≤5) ③ 파일별 MIME·용량 선검증 ④ bug_reports insert(reporter_id = 본인) ⑤ 파일별 **Storage 먼저 → 메타 나중** 업로드 |
| 업로드 순서 | **Storage 먼저다** — 메타를 먼저 쓰면 업로드 실패 시 다운로드가 404 나는 "깨진 첨부"가 목록에 뜬다. 메타 insert 실패 시 방금 올린 오브젝트를 보상 삭제한다 |
| 부분 실패 | 리포트는 등록됐는데 첨부만 실패하면 **행을 지우지 않는다** — 접수 알림 트리거(AFTER INSERT)가 이미 전 sys_admin에게 발송돼 있어 행을 지우면 그 알림의 딥링크가 죽은 링크가 된다. 대신 "리포트는 등록됐지만 첨부 파일을 올리지 못했습니다(…). 상세에서 파일을 다시 첨부해 주세요."로 안내한다 |
| 접수 알림 | AFTER INSERT 트리거 notify_bug_report가 **전 sys_admin**에게 BUG_REPORT_SUBMITTED를 발화한다. 본문은 "{작성자} · {내용 앞 80자}", 딥링크는 /bug-reports?report={id} |

### 4~5. updateBugReportContent · addBugReportFiles — 수정(작성자 · PENDING)

- **content 외 컬럼을 함께 보내지 않는다** — 보내면 컬럼 가드가 bug_report.field_locked(403)로 막는다.
- UPDATE는 정책 불통과 시 에러가 아니라 **0행**이라 assertAffected가 bug_report.forbidden(403)으로 승격한다.
- 첨부 상한(5개)은 **기존 개수 + 추가분**으로 판정하며 개수를 **서버에서 센다**(head count) — 다른 탭에서 이미 올렸을 수 있어 클라이언트 캐시를 믿지 않는다. 이 판정은 UX 보조이며 DB 제약이 아니다.

### 6. deleteBugReportAttachment — 첨부 삭제

**메타 먼저 → Storage 본체 나중**(최선 노력)이다. 남는 것은 사용자에게 보이지 않는 고아뿐이다. DELETE 0행은 bug_report.forbidden으로 승격한다.

### 7. deleteBugReport — 리포트 삭제 ⚠ 순서가 뒤집힌다

**오브젝트 먼저 → 리포트 행 나중**이다. #6과 반대이며, 이 도메인에서 가장 주의할 계약이다.

| 단계 | 내용 |
|:----:|------|
| ① | 삭제 가능 여부 **선행 확인** — 리포트를 다시 읽어 본인·PENDING을 판정한다 |
| ② | 오브젝트 키를 **서버 조회로 확보**한다(전달된 report.attachments는 캐시 시점 값이라 다른 탭에서 추가된 첨부를 놓친다. 조회 실패 시 넘겨받은 목록으로 폴백) |
| ③ | **Storage 본체 삭제**(최선 노력) — 부모 행이 아직 살아 있어야 정책을 통과한다 |
| ④ | 리포트 행 삭제. 첨부 메타는 FK cascade로 함께 사라진다(별도 delete 없음) |

**왜 이 순서인가**: Storage 정책 bug_files_delete가 아래를 요구한다.

```sql
exists (select 1 from bug_reports b
         where b.id = {오브젝트 키의 첫 세그먼트}::uuid
           and b.reporter_id = auth.uid()
           and b.status = 'PENDING')
```

**리포트 행을 먼저 지우면 이 EXISTS가 영원히 거짓이 되어 오브젝트를 누구도 지울 수 없다** — remove는 최선 노력이라 에러조차 남지 않으므로 영구 고아가 된다. 반대 순서에서는 삭제 시점에 행이 살아 있고 PENDING·본인이라 정책이 성립한다.

**선행 확인(①)이 있는 이유**: 그 확인이 없으면 "오브젝트는 지웠는데 행 삭제가 0행"인 창이 생긴다(다이얼로그를 연 사이 sys_admin이 IN_PROGRESS로 전환한 경우). 그 경우 살아 있는 리포트의 첨부가 404가 된다. 확인이 창을 좁히지만 **확인과 삭제 사이의 경합까지 없애지는 못한다** — 단일 왕복 트랜잭션이 없어 잔여 위험으로 남긴다.

### 8. downloadBugAttachment — 서명 URL 발급 + 즉시 내려받기

반환이 void인 계약이라 앵커 클릭까지 데이터 계층에서 한다 — 화면은 로딩 표시와 토스트만 맡는다. 실패는 toBugStorageError가 상태코드·메시지 정규식으로 판정한다(Storage 오류는 SQLSTATE가 없어 toApiError의 분기에 걸리지 않는다).

### 9. update_bug_report_status — 상태 전이 (앱 RPC · sys_admin 전용)

**시그니처**: update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text default null) returns void — **security definer**(라이브 pg_proc 실측 2026-08-06)

| 항목 | 내용 |
|------|------|
| definer 사유 | bug_reports에 sys_admin용 UPDATE 정책이 **없다**(0810). 이 함수가 상태 전이의 유일한 쓰기 경로이고, definer가 정책을 우회하므로 **함수 첫머리의 권한 검사가 최종 강제**다 |
| 검사 순서 | 미인증 **auth.unauthenticated(28000)** → 권한 **bug_report.not_sys_admin(P0001)** → 미존재 **common.not_found(P0002)** → 전이 유효성 **bug_report.invalid_transition(P0001)** |
| 권한이 존재 확인보다 먼저인 이유 | 순서를 바꾸면 권한 없는 사용자가 not_found와 P0001의 차이로 **특정 id의 리포트 존재 여부를 알아낼 수 있다** |
| 전이 제약 | 세 값 사이를 자유롭게 오간다. **막는 것은 같은 상태로의 전이 하나뿐**이다 — 통과시키면 resolver_id·resolved_at가 조용히 갱신되고 작성자에게 같은 알림이 매번 다시 간다 |
| RESOLVED 진입 | 해결내역(**선택 입력** · 공백만이면 nullif(trim(...),'')로 NULL로 접는다) · resolver_id = 호출자 · resolved_at = now()를 함께 기록한다 |
| RESOLVED 이탈 | 처리 흔적 **3종을 NULL로 초기화**한다 — 남겨 두면 "대기중인데 해결내역이 있는" 행이 생기고 화면은 그것을 해결로 읽는다. 이전 상태가 RESOLVED가 아니면 이미 NULL이라 무해한 no-op이다 |
| 알림 | RESOLVED 전이는 **BUG_REPORT_RESOLVED**(본문 = 해결내역 또는 "이전 → 다음"), 그 외 전이는 **BUG_REPORT_STATUS_CHANGED**(본문 = "이전 → 다음")를 **작성자**에게 발화한다 |
| 앱 선검증 | 해결내역 2000자 초과는 common.validation_failed(400)로 먼저 끊는다. 빈 문자열은 서버가 흡수하므로 인자 생략과 같은 결과다 |

**알림 계약의 두 제약**:

- **p_task_id는 항상 null이다** — notifications.task_id는 public.tasks FK라 리포트 id를 넣으면 FK 위반으로 전이 자체가 실패한다.
- **dedupe_key도 null이다** — 상태 전이는 건마다 독립 사건이라 코얼레싱하면 중간 전이가 가려진다. NULL이면 부분 UNIQUE 대상 밖이라 항상 새 행이 생긴다.

수신자 == 처리자(sys_admin이 자기 제보를 처리한 경우)의 발화는 **push_notification의 억제 가드가 걸러 낸다** — 함수가 따로 분기하지 않는다.

## 에러 코드

정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 미러는 [02_errors.md](./02_errors.md)다.

| 코드 | HTTP | 표면 | 상황 |
|------|:----:|------|------|
| bug_report.not_sys_admin | 403 | #9 | 시스템 관리자가 아닌 세션의 상태 전이 시도 |
| bug_report.field_locked | 403 | #4 | content 외 컬럼 변경 시도(컬럼 가드) |
| bug_report.invalid_transition | 422 | #9 | 같은 상태로의 전이 시도 |
| bug_report.forbidden | 403 | #4·#6·#7 | 42501 오버라이드 + **0행 승격** — 대기중 상태의 본인 리포트만 수정·삭제할 수 있다 |
| bug_report.attachment_too_large | 422 | #3·#5 | 10MB 초과(Storage 413) |
| bug_report.attachment_type_not_allowed | 422 | #3·#5 | 허용 MIME 밖(Storage 415) |
| bug_report.attachment_forbidden | 403 | #3·#5·#8 | 첨부 접근 권한 없음(Storage 403) |
| bug_report.attachment_limit | 422 | #3·#5 | 리포트당 5개 상한 초과(앱 선검증) |
| common.validation_failed | 400 | #3·#4·#9 | 내용 1~4000자 · 해결내역 2000자 초과 |
| common.not_found | 404 | #7·#8·#9 | 리포트·첨부 부재 또는 가시 범위 밖 |
| common.conflict | 409 | #3·#5 | 같은 경로의 오브젝트가 이미 있음 |
| auth.unauthenticated | 401 | 전 표면 | 세션 없음 |

- **첨부 4종이 task.attachment_* 를 재사용하지 않는다** — 버킷·정책이 달라 같은 코드를 쓰면 로그에서 두 도메인이 섞인다. 다만 용량·형식 **상수 자체는** mutations/attachments.ts에서 재수출한다.
- ⚠ **앱 선검증 MIME 목록은 버킷보다 좁다** — 버킷은 15종을 받고 앱은 13종만 통과시킨다(1000_storage_buckets_and_realtime.sql의 배열에서 text/markdown·application/zip이 앱 상수에 빠져 있다). **좁은 쪽이 안전하므로**(통과한 파일은 버킷도 받는다) 상수를 그대로 재사용한다.

## 연동 테이블

| 대상 | 용도 | 표면 |
|------|------|------|
| **bug_reports** | 제보 원장 · 상태·해결내역 | #1·#3·#4·#7·#9 |
| **bug_report_attachments** | 첨부 메타(append-only) | #1·#3·#5·#6 |
| **profiles** | 작성자 표시명 해석 · is_sys_admin 판정 | #1·#2 |
| **notifications** | 접수·전이 알림(트리거 1 + RPC 1) | #3·#9 |
| Storage **bug-files** | 첨부 실물(비공개 · 10MB · MIME 15종 · 정책 3종 — **UPDATE 없음**) | #3·#5·#6·#7·#8 |

## 추적성

| 기능ID | 표면 | 화면 |
|--------|------|------|
| BUG(제보 등록·조회) | #1·#2·#3 | BUG-MAIN |
| BUG(수정·삭제·첨부) | #4·#5·#6·#7·#8 | BUG-MAIN |
| BUG(처리) | #9 | BUG-MAIN(sys_admin 전용 컨트롤) |

기능ID·화면 코드의 정본은 [../02_features/README.md](../02_features/README.md) · [../07_screen/README.md](../07_screen/README.md)다 — 본 문서는 개수를 채번하지 않는다.

## 관련 문서

- 계층 규약·쿼리 키·서명 URL → [01_conventions.md](./01_conventions.md)
- 에러 응답 규약·미러 → [02_errors.md](./02_errors.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 상태머신·enum 정본 → [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)
- 스키마·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 관리자 API·계정 계층 → [15_admin.md](./15_admin.md)
- 알림 표면 → [16_notifications.md](./16_notifications.md)
