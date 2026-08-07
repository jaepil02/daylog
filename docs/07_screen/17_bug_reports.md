# 17. 버그 리포트 (BUG)

> **대상**: BUG-MAIN (+ 화면 내 요소 2종 — 버그 제보·수정 폼 다이얼로그 · 버그 리포트 상세 다이얼로그)
> **작성일**: 2026-08-06
> **원천**: daylog/src/app/(app)/bug-reports/page.tsx · daylog/src/components/bug-reports/{BugReportView,BugReportFormDialog,BugReportDetailDialog,BugReportStatusBadge,useBugReportAccess,bug-reports.css} · daylog/src/lib/hooks/bug-report-draft.ts · daylog/src/lib/data/bug-reports.ts · daylog/src/lib/data/mutations/bug-reports.ts · daylog/src/lib/notifications/meta.ts · daylog/src/components/layout/Sidebar.tsx · daylog/src/proxy.ts · db_migration/0800_bug_reports.sql · 0810_bug_report_rls.sql · 0820_rpc_bug_reports.sql · 0840_admin_sys_admin_exclusive.sql · 0850_profiles_select_sys_admin.sql · 1020_bug_files_bucket.sql · 라이브 Supabase 실측(2026-08-06 — pg_tables 32 · pg_policies public 95 / storage 9 · bug 2테이블 정책 7 · profiles CHECK profiles_admin_axes_exclusive_chk)

버그 리포트는 **제품 자체에 대한 제보 창구**다. 업무 산출물(태스크·기록·산출물)과 축이 다르므로 업무 화면군에 섞지 않고 설정 곁의 유틸리티로 둔다(네비 배치 근거는 §비고).

접근 축이 이 화면의 특징이다. **라우트 게이트가 없어 인증 사용자 전원이 들어오지만**, 보이는 범위는 RLS(bug_reports_select = 작성자 본인 OR private.is_sys_admin())와 화면 내 스코프 분기가 좁힌다. 처리 권한은 **sys_admin**(profiles.is_sys_admin) 단일 축이다. **이 화면은 sys_admin ⊃ admin 포함관계(0860)의 예외 두 개 중 하나다** — `private.is_admin()`이 넓어져 admin 화면 전체가 sys_admin에게 열렸지만, 여기서 쓰는 판정은 포함관계가 없는 `private.is_sys_admin()`이라 **admin은 이 화면에서 여전히 일반 제보자일 뿐이다**(실측: admin 세션의 `select count(*) from bug_reports` = 0, 전체 1건). sys_admin은 admin과 마찬가지로 팀 소속 없이 전역으로 동작하며 팀장·팀원으로 배정될 수도 있다. 접근권한 표기 규약([01_standards.md](./01_standards.md) §1-2)의 4값 축으로는 이 예외를 표현할 수 없어 이 문서는 4값 뒤에 **sys_admin** 열을 병기한다.

---

## BUG-MAIN — 버그 리포트

| 항목 | 내용 |
|------|------|
| 화면코드 | BUG-MAIN |
| 라우트 | /bug-reports |
| 접근권한 | 비인증 차단→/login / 팀원·팀장·관리자 모두 허용(본인 리포트) / **sys_admin 허용(전사 · 상태 전이 컨트롤 노출)** |
| 우선순위 | P1 |

**목적**: 제품에서 겪은 문제를 첨부와 함께 제보하고 처리 현황을 확인한다. sys_admin은 전사 제보를 받아 상태를 전이한다.

**진입경로**: 네비 "설정" 섹션의 "버그 리포트"(전원 노출 — 역할 게이트 없음). 알림 딥링크 /bug-reports?report={id}(접수·해결·상태 변경 3종)로도 상세가 바로 열린다.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 목록 조회·5상태 분기 | 최신순(created_at desc) 목록. 행은 상태 배지·접수 시각·내용 미리보기·(전체 스코프일 때)작성자·첨부 수. 상태는 로딩(스켈레톤 8행)·에러·전체 0건·필터 0건·정상 **5분기**로 갈린다 | F-BUG-01 |
| 스코프 세그먼트(sys_admin 전용) | "내 리포트 \| 전체" SegmentedButton. **판정 중(useIsSysAdmin=null)에는 렌더하지 않는다**(깜빡임 방지 — §4). 비sys_admin은 요청 자체를 "mine"으로 고정한다 — RLS가 어차피 본인 것만 돌려주므로 스코프를 올릴 이유가 없다 | F-BUG-01 |
| 상태 필터 칩 4종 | 전체·대기중·진행중·해결. 클라이언트 필터이며 변경 시 쪽을 0으로 되돌린다(role="group" aria-label="상태 필터") | F-BUG-01 |
| 건수 표기 | 필터가 걸리면 "표시 N건 · 전체 M건", 아니면 "전체 M건"을 role="status"로 알린다 | F-BUG-01 |
| 쪽 나눔 | 한 쪽 8건 고정(usePaged + SectionPager) — ProjectListView·DocumentListView와 같은 행 수다. 무한 스크롤을 쓰지 않는다 | F-BUG-01 |
| 버그 제보(폼 열기) | PageHeader 액션 "버그 제보"를 **전원에게** 낸다(제보는 권한 축이 없다). 폼은 화면 내 요소 절 참조 | F-BUG-02 |
| 상세 열기·닫기(URL 바인딩) | 행 클릭 시 라우트 이동 없이 ?report={id}를 push한다(닫기는 replace). 열림 상태의 정본은 URL 하나이며 로컬 state를 함께 두지 않는다(BoardHubFilter의 ?task= 선례) | F-BUG-04 |
| 스코프 초기값 = 전체 | 스코프 초기값은 **언제나 "전체"** 다(2026-08-07 개정 — 종전에는 ?report= 딥링크일 때만 "전체"였다). sys_admin에게 이 화면은 자기 제보함이 아니라 **처리 큐**인데 기본값이 "내 리포트"면 들어올 때마다 처리 대상이 한 번 더 눌러야 나타난다. 딥링크도 같은 값으로 덮인다 — 접수 알림(BUG_REPORT_SUBMITTED)은 남이 쓴 리포트를 sys_admin에게 보내므로 "내 리포트"로 시작하면 목록에 없어 상세를 못 찾고 아래 정리 이펙트가 URL을 걷어내 "눌러도 아무 일이 없는" 상태가 된다(2026-08-06 실측). "전체"는 sys_admin에게 "내 리포트"의 상위집합이라 본인 리포트도 그대로 보인다. 사용자가 바꾼 값은 새로고침하면 초기값으로 돌아간다(세션 보존 축을 두지 않는다) | F-BUG-01·04 |
| 죽은 딥링크 정리 | 목록을 받은 뒤에도 그 id가 없으면(삭제됐거나 RLS 가시 범위 밖) router.replace로 쿼리를 걷어낸다. **작성·수정 오버레이가 떠 있는 동안은 건드리지 않는다** — 그 흐름의 정본은 URL이 아니라 로컬 overlay다 | F-BUG-04 |
| 단일 오버레이 보장 | 상세(URL)·작성·수정(로컬 state) 세 표면이 **서로 배타적으로** 렌더된다 — overlay가 켜져 있으면 상세를 렌더하지 않는다. "수정"은 상세를 닫고 폼을 여는 **전환**이라 두 레이어가 동시에 뜨지 않는다(§3-1) | F-BUG-04 · F-BUG-05 |
| 상태 배지 3종 | 대기중 neutral(schedule) · 진행중 warning(autorenew) · 해결 success(check_circle). **색 단독 의존 금지**(§5-2)라 라벨 텍스트가 항상 함께 들어가고 아이콘은 보조 축이다 | F-BUG-01 |

**주요 UI 요소**: PageHeader(+"버그 제보" Button), 툴바(스코프 SegmentedButton — sys_admin만 · 상태 필터 Chip 행 · 건수), 리포트 행 목록(ul/li + button), SectionPager, BugReportFormDialog, BugReportDetailDialog.

**레이아웃·스크롤·모바일**: .bug-reports-page가 셸의 잔여 전고를 받고 헤더·툴바는 고정, 본문만 남은 높이를 쓴다. **목록에 스크롤 컨테이너를 만들지 않는다** — 쪽 나눔이 그 역할을 한다(§5-4). 카드 격자가 아니라 **목록**인 이유는 내용이 문장형이어서 행이 자연스럽고, "제보 한 건 = 한 줄 기록"이라는 성격에 맞기 때문이다.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 실제 행과 같은 구성의 스켈레톤 8행(레이아웃 시프트 0) + sr-only 진행 안내 |
| 빈 상태 | **3분기다** — ① 전체 0건 + 전체 스코프: "접수된 버그 리포트가 없습니다" ② 전체 0건 + 내 스코프: "제보한 버그 리포트가 없습니다"(둘 다 "버그 제보" CTA) ③ 필터 결과만 0건: "조건에 맞는 리포트가 없습니다" + 필터 초기화 |
| 에러 | "버그 리포트를 불러오지 못했습니다" + 다시 시도(refetch) |
| 권한거부 | **해당 없음** — 라우트 게이트가 없고 보이는 범위를 RLS가 가른다. 권한이 없으면 목록이 비는 것이지 거부 화면이 뜨지 않는다 |

**데이터 연동**

- useBugReports(scope)(목록 1회 + 첨부 1회 + 작성자명 1회 = **고정 3왕복**, N+1 아님) → **bug_reports**·**bug_report_attachments**·**profiles**. scope="mine"은 reporter_id를 쿼리에서 좁힌다(RLS로도 격리되지만 sys_admin이 "내 리포트"를 볼 때 서버가 전건을 돌려주므로 클라이언트가 아니라 쿼리에서 좁혀야 한다).
- useIsSysAdmin() → **profiles**(is_sys_admin). null=판정 중이며 useIsAdmin과 같은 형태·같은 성격이다(화면 분기 근거일 뿐 신뢰 경계가 아니다).
- 작성자명 조회는 **실패해도 목록 전체를 실패시키지 않는다** — profiles_select가 본인 · 같은 팀 · admin · sys_admin 4축이라 그 범위 밖이면 이름만 null이 되고("확인 불가") 본문은 그대로 보인다.

**담은 기능ID**: F-BUG-01 · F-BUG-02 · F-BUG-03 · F-BUG-04 · F-BUG-05 · F-BUG-06 · F-BUG-07 · F-BUG-08(알림 발화는 트리거·RPC 안이라 이 화면은 수신 딥링크만 담당한다) · **bug_reports** · **bug_report_attachments**

**비고**

- **네비 위치는 "설정" 섹션이다.** "업무"(대시보드~효율 지표 — 일상 업무 수행 화면)에도 "관리"(역할 게이트가 걸린 조직 관리 화면)에도 속하지 않는다 — 버그 제보는 업무 산출물이 아니라 "이 제품을 어떻게 쓸지"에 관한 유틸리티 행위라, 마찬가지로 전원 노출 유틸리티인 설정 뒤에 이어 붙였다. 항목에 minRole이 없어 전원에게 보인다.
- **useSearchParams를 쓰므로 페이지가 Suspense로 감싼다**(team/page.tsx 선례 — 프리렌더 시 Suspense 경계 밖이면 빌드가 막힌다). fallback은 null이고 로딩 스켈레톤은 BugReportView 내부가 담당한다.
- **이 화면에서만 4값 축과 sys_admin 축이 갈린다.** 다른 관리 화면은 0860의 포함관계로 sys_admin이 관리자 열을 그대로 상속하지만, 여기서는 판정이 `private.is_sys_admin()`(포함관계 없음)이라 **관리자(is_admin) 열이 팀원과 동일**하다. sys_admin 계정은 팀 배정 여부와 무관하게 처리 컨트롤을 받는다. 이 축을 4값 사다리(MEMBER → LEADER → ADMIN 랭크)에 끼워 넣지 않는 이유는 UserRole 타입에 sys_admin 값이 없어 랭크 비교가 성립하지 않기 때문이다(Sidebar의 sysAdminOnly가 minRole과 별도 필드인 것과 같은 논거).
- **⚠ 검증 못 함** — 첨부 업로드·다운로드(bug-files 버킷)와 상태 전이 알림의 실발화는 실브라우저로 확인하지 못했다. 위 서술은 코드·마이그레이션 정독과 라이브 DB 스키마 실측 기준이며 실동작으로 단정하지 않는다. 딥링크 스코프 승격만 2026-08-06 실화면에서 확인된 항목이다.

---

### BUG-MAIN 내 요소 — 버그 제보·수정 폼 다이얼로그(BugReportFormDialog)

**노출 위치**: PageHeader "버그 제보"(mode="create", 전원) · 상세 다이얼로그의 "수정"(mode="edit", 본인 + 대기중). 한 컴포넌트가 두 모드를 겸하므로 요소 수는 하나다(인력 투입 다이얼로그의 변경 모드 겸용과 같은 계수 규약).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 내용 입력 | TextArea 6줄, 1~4000자(bug_reports_content_len_chk와 같은 수치), 남은 글자 수 supportingText, autoFocus. 위반 문안은 "내용은 1~4000자여야 합니다." | F-BUG-02 |
| 첨부 선택·업로드 | 최대 5개 · 파일당 10MB · 허용 형식은 태스크 첨부와 **같은 상수를 재수출**해 쓴다(재정의하지 않는다). 작성 모드는 제출 시 한꺼번에 올리고, 수정 모드는 고르는 즉시 서버에 올린다(성공 토스트) | F-BUG-07 |
| 첨부 삭제 | 작성 모드는 목록에서 제거만 한다. 수정 모드는 행 안에서 **인라인 확인**으로 전환한 뒤 서버 삭제한다(팝업 내 팝업 금지) | F-BUG-07 |
| 3버튼 계약(작성 모드) | **취소 · 임시저장 · 제출**. 취소는 두 저장 계층을 모두 비우고 닫는다(버릴 내용이 있으면 인라인 확인 먼저). 임시저장은 localStorage에만 기록하고 **닫지 않는다**(비종결 동작이라 이 화면의 다른 비종결 동작과 같은 모양). 제출은 리포트를 만들고 성공 시 두 계층을 비운 뒤 닫는다 | F-BUG-02 · F-BUG-03 |
| 2버튼 계약(수정 모드) | **취소 · 저장**. 임시저장 버튼을 렌더하지 않는다 — draft 스토어를 쓰지 않고 저장이 곧 DB 반영이라 "임시"라는 상태가 존재하지 않는다. 내용이 바뀌지 않았으면 요청 없이 조용히 닫는다 | F-BUG-05 |
| 저장 계층 안내(3문안) | 저장분이 없으면 "작성 중인 내용은 브라우저를 닫으면 사라집니다. 남기려면 임시저장을 누르세요." · 저장분과 같으면 "임시저장된 내용입니다. 브라우저를 닫아도 남습니다. (첨부 파일 제외)" · 저장 이후 바뀌었으면 "임시저장 이후 내용이 바뀌었습니다…". 내용도 저장분도 없으면 아무 말도 하지 않는다 | F-BUG-03 |
| 첨부의 임시저장 제외 명시 | 첨부 힌트 줄에 "임시저장에는 포함되지 않습니다"를 붙이고, 파일이 선택된 채 임시저장하면 토스트도 "첨부 파일은 저장되지 않습니다"로 갈린다. File은 직렬화가 불가능해 localStorage에 넣을 수 없다는 **알려진 한계**를 숨기지 않는다 | F-BUG-03 |

**주요 UI 요소**: Dialog(size="md", 제목 "버그 제보"/"버그 리포트 수정"), 저장 계층 안내 줄, 내용 TextArea, 첨부 영역(카운터·파일 선택 Button·힌트·파일 목록), 액션 줄(3버튼 또는 2버튼 · 취소 확인 전환 상태).

**상태·에러**: 저장 중에는 입력·버튼을 잠가 중복 제출을 막는다. 첨부 용량·개수 위반은 왕복 전에 화면이 끊고 문안으로 알린다. localStorage 쓰기 실패(사파리 프라이빗·용량 초과)는 스토어가 false를 돌려주므로 **성공 토스트를 거짓으로 띄우지 않는다**. 제출 중 첨부만 실패하면 "리포트는 등록됐지만 첨부 파일을 올리지 못했습니다(…). 상세에서 파일을 다시 첨부해 주세요."로 사실을 그대로 알린다 — 리포트 행은 남긴다(접수 알림이 이미 나갔으므로 지우면 그 딥링크가 죽는다). 권한거부는 별도 표시가 없고 서버가 거부하면 토스트로만 알린다.

**데이터 연동**: useBugReportDraft(모듈 스코프 스토어 + localStorage 키 **daylog.bugreport.draft**) · createBugReport / updateBugReportContent / addBugReportFiles / deleteBugReportAttachment → **bug_reports** · **bug_report_attachments** · Storage **bug-files**. 전 변이는 성공 후 invalidateAll()이며 **낙관적 갱신 없음**.

---

### BUG-MAIN 내 요소 — 버그 리포트 상세 다이얼로그(BugReportDetailDialog)

**노출 위치**: URL 쿼리 ?report={id}에 바인딩된다(작성·수정 오버레이가 떠 있으면 렌더하지 않는다). 알림 딥링크가 그대로 이 쿼리로 들어온다.

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 접수 메타 줄 | 상태 배지 · 작성자명(없으면 "확인 불가") · "{시각} 접수" 한 줄. 본문에서 떼어내 위계를 준다 | F-BUG-04 |
| "접수 내용" 읽기 블록 | 라벨(h3) + 종이 배경(surface-container-lowest) 위의 본문. 팝업 안에서 유일하게 body-lg로 올려 **무엇이 신고 내용인지**가 시각적으로 잡히게 한다 | F-BUG-04 |
| 줄 단위 쪽 나눔 | content는 최대 4000자인데 팝업은 내부 스크롤을 만들지 않는다(§3-1 무스크롤 — 예외 없음). 그래서 스크롤도 잘림도 아닌 **쪽 나눔**으로 수납한다 — SectionPager의 단위를 "건"에서 **"줄"** 로 바꾼 것이다. 쪽 크기는 상수가 아니라 **다이얼로그의 실제 CSS 잔여 높이 실측**으로 산출한다(4~20줄, MetricDialog의 useResponsiveRowsPerPage와 같은 방식). 원문은 통째로 DOM에 남아 보조기술은 쪽과 무관하게 전문을 읽는다 | F-BUG-04 |
| 첨부 목록·다운로드 | 형식 아이콘·파일명·용량·다운로드 버튼. 클릭 시점에만 **60초 서명 URL**을 발급하고 Content-Disposition: attachment로 내려받는다(목록 렌더에서 미리 발급하지 않는다 — 발급된 URL은 철회할 수 없어 수명이 유일한 통제다) | F-BUG-07 |
| 해결 내역 블록 | resolvedAt이 있으면 "해결 내역"을 success 톤 종이로 낸다(쪽당 6줄 고정 — 남는 예산은 접수 내용이 가져간다). 처리자·처리일은 종이 아래 캡션이다. **내역 없이 해결된 건**은 빈 종이를 만들지 않고 라벨 + 캡션만 둔다 | F-BUG-06 |
| 수정·삭제(본인 + 대기중) | 액션 줄에 "삭제"·"수정"이 뜬다. 수정은 이 다이얼로그를 닫고 폼 다이얼로그로 **전환**하고, 삭제는 액션 줄을 "삭제하면 되돌릴 수 없습니다"로 **인라인 확인** 전환한다 | F-BUG-05 |
| sys_admin 처리 영역 | 구분선 아래 "처리" 구획. **목표 상태 선택이 아니라 전이 액션 버튼**이다 — 대기중이면 [진행중으로 변경][해결 처리], 진행중이면 [해결 처리][대기중으로 되돌리기], 해결이면 [다시 열기][대기중으로 되돌리기]. 동일 상태 전이는 서버가 bug_report.invalid_transition으로 거부하는 값이라 애초에 선택지에 없다 | F-BUG-06 |
| 해결 처리 확인 단계 | [해결 처리]는 해결 내역 TextArea(≤2000자 · **선택 입력** · autoFocus · "비워 두고 확정해도 됩니다")로 전환한 뒤 [해결로 확정]을 받는다. 초안은 useExternalDraft로 report.resolution을 따라가 재조회 후에도 되맞춰진다 | F-BUG-06 |
| 해결 해제 확인 단계 | RESOLVED에서 벗어나는 전이 중 **기록된 내역이 있을 때만** "기록된 해결 내역과 처리자 정보가 함께 지워집니다"로 먼저 묻는다 — RPC가 resolution·resolver_id·resolved_at을 NULL로 되돌리기 때문이다. 그 밖의 전이는 확인 없이 1클릭이다 | F-BUG-06 |

**주요 UI 요소**: Dialog(size="md", 제목 "버그 리포트"), 접수 메타 줄, ReadingBlock 2종(접수 내용 · 해결 내역) + 각자의 SectionPager, 첨부 목록, sys_admin 처리 구획(전이 버튼 행 / 해결 내역 입력 / 해제 경고 3상태), 액션 줄(삭제·수정 · 삭제 확인 전환).

**상태·에러**: report가 아직 없으면(로딩) 메타 줄 → 라벨 → 본문 종이 순서를 흉내낸 스켈레톤과 sr-only 진행 안내를 낸다. 전이 성공 문안은 전이별로 갈린다("해결로 처리했습니다." / "{상태}(으)로 변경했습니다.") — 처리자가 연속으로 여러 건을 다루므로 방금 누른 것이 무엇이었는지가 중요하다. 실패는 toast.apiError가 정제된 문안으로 알린다(bug_report.not_sys_admin·field_locked·invalid_transition). 처리 구획은 sys_admin이 아니면 렌더 자체가 없다.

**데이터 연동**: updateBugReportStatus(RPC **update_bug_report_status** — definer, private.is_sys_admin() 검사 + 상태 전이 + 알림 발화가 한 트랜잭션) · deleteBugReport(오브젝트 → 행 순서 · 선행 삭제 가능 여부 확인) · downloadBugAttachment(Storage **bug-files** 서명 URL) · useDisplayNames(resolverId) → **bug_reports** · **bug_report_attachments** · **profiles** · **notifications**.

---

## 관련 문서

- 화면 공통 표준(무스크롤·모달 단일 레이어·쪽 나눔) → [01_standards.md](./01_standards.md)
- 기능 명세 정본(F-BUG) → [../02_features/18_bug_reports.md](../02_features/18_bug_reports.md)
- 요구사항 정본(REQ-BUG-01~14) → [../03_requirements/21_bug_reports.md](../03_requirements/21_bug_reports.md)
- 권한 매트릭스(sys_admin 축) → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 관리자 계정 관리(sys_admin 전용 형제 화면) → [13_admin.md](./13_admin.md)
- 알림 딥링크 규약 → [14_notifications.md](./14_notifications.md)
- 데이터 모델 → [../05_database/README.md](../05_database/README.md)
