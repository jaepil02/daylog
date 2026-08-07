# BUG — 버그 리포트

> **대상**: 버그 제보·처리(BUG) 기능 명세 — 제보 작성·임시저장·상세·수정/삭제·상태 전이·첨부·알림
> **작성일**: 2026-08-06
> **의사결정**: **D-33**(버그리포트 축 신설) · **D-34**(운영 관리자 / 시스템 관리자 분리) — 정본은 [../01_overview](../01_overview/README.md)의 의사결정 목록이다
> **원천**: daylog/src/app/(app)/bug-reports/page.tsx · daylog/src/components/bug-reports(6파일) · daylog/src/lib/data/bug-reports.ts · daylog/src/lib/data/mutations/bug-reports.ts · daylog/src/lib/hooks/bug-report-draft.ts · daylog/src/lib/notifications/meta.ts · daylog/src/components/layout/Sidebar.tsx · daylog/src/proxy.ts · db_migration/0800_bug_reports.sql · 0810_bug_report_rls.sql · 0820_rpc_bug_reports.sql · 0840_admin_sys_admin_exclusive.sql · 0850_profiles_select_sys_admin.sql · 1020_bug_files_bucket.sql · 1030_sys_admin_bootstrap.sql · 1040_seed_sys_admin_account.sql · 라이브 Supabase 실측(2026-08-06 — pg_tables **32** · pg_policies public **95** / storage **9** · bug 2테이블 정책 7 · storage.buckets **3** · security definer **51** · profiles CHECK profiles_admin_axes_exclusive_chk)

버그 리포트는 **제품 자체에 대한 제보 창구**다. 업무 산출물(태스크·업무기록·산출물)과 축이 완전히 다르므로 기존 도메인에 얹지 않고 16번째 문서 도메인으로 세운다 — 소유 축이 팀도 프로젝트도 아닌 **작성자 개인**이고, 처리 축이 조직 관리자가 아닌 **시스템 관리자**이며, 보존 축이 업무 생명주기와 무관하기 때문이다.

**기능 접두사는 BUG다.** 도메인명의 자연 축약이고 reference 문서군을 포함해 어디에서도 쓰인 적이 없어 충돌이 없다. 화면 코드도 같은 BUG를 쓴다(BUG-MAIN) — 화면 전용 접두사인 ADMIN·PROJ와 달리 TEAM·BOARD처럼 기능·화면 양쪽에서 같은 접두사를 쓰는 도메인이다.

---

## sys_admin 축 — 이 도메인이 세운 새 권한 축

버그 처리 권한은 기존 역할 계층(관리자 ⊃ 팀장 ⊃ 팀원) **바깥의 축**이다.

| 축 | 정본 | 범위 | 부여 |
|----|------|------|------|
| 운영 관리자 | profiles.**is_admin** | 계정 발급·팀·프로젝트·카테고리·회사 정책·타임시트 | 시드 또는 sys_admin이 /admin/managers에서 발급 |
| 시스템 관리자 | profiles.**is_sys_admin** | **버그리포트 처리 하나뿐** + 관리자 계정 발급·조회 | 데이터 시드(1040) 또는 admin이 profiles를 갱신 |

- **두 컬럼은 상호배타지만 권한은 포함관계다**(0860 · D-35). CHECK profiles_admin_axes_exclusive_chk(NOT (is_admin AND is_sys_admin))가 컬럼 겸임을 막는 것은 그대로이나, **`private.is_admin()`이 `is_admin OR is_sys_admin`을 보므로 sys_admin은 admin 권한을 전부 갖는다.** user_role enum에도 is_admin에도 값을 더하지 않고 컬럼 하나 + private.is_sys_admin() definer 헬퍼를 세운 구조는 유지된다 — 다만 is_sys_admin()은 포함관계가 **없는** 단독 판정이라 admin이 통과하지 못하며, 그 성질이 버그리포트 처리를 admin과 가르는 근거다.
- **sys_admin은 조직 축에서도 admin과 같다**(0860 개정). team_members.role과 독립이라 팀장·팀원으로 배정될 **수는** 있지만 배정이 필수는 아니다 — 화면 역할 승격(useTeamRole → useIsAdmin)이 `is_admin OR is_sys_admin`을 보므로 sys_admin은 admin처럼 **팀 소속 없이 실효 ADMIN으로 동작한다**. 종전의 "일반 구성원이라 자기 팀 역할 그대로 동작한다"는 서술은 폐기됐다(브라우저 실측 2026-08-06: sys_admin 세션에 팀·직원 관리·타임시트 메뉴가 모두 노출되고 `/projects` 전건이 보인다).
- **계정 계층은 sys_admin → admin 발급 → admin이 팀장·팀원 발급**이다. 이 계층의 화면·API 표면은 팀 도메인이 채번한다(F-TEAM-19, [14_team.md](./14_team.md)) — 본 문서는 버그 처리 축만 담는다.
- **부여 권한의 소재는 0800 → 0840 → 0860으로 두 번 옮겼고 지금은 sys_admin이다.** 0800("sys_admin만 is_sys_admin을 바꾼다") → 0840(교착 우려로 **admin**에게 이관) → **0860(다시 sys_admin으로 복원)**. 0840의 교착 논거는 부트스트랩 문제였고 실제 부트스트랩은 auth.uid() NULL 우회구(1030·1040)가 담당한다. 0860에서 축을 되돌린 이유는 넓어진 `private.is_admin()` 아래 admin이 admin·sys_admin을 발급할 수 있게 되기 때문이다. **is_admin 부여 가드(profiles_admin_guard)도 같은 개정에서 sys_admin 축이 됐고**, 잠금 방지로 **profiles_last_sys_admin_guard**가 신설됐다. 첫 sys_admin은 1040이 데이터로 심는다.
- **sys_admin이 0명이어도 제보 자체는 성립한다** — 접수 알림이 아무에게도 가지 않고 상태 전이 RPC가 전원 거부될 뿐, 작성·본인 조회는 그대로 동작한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-BUG-01** | 리포트 목록(스코프 세그먼트·상태 필터 4칩·건수·쪽 나눔·5상태 분기) | BUG-MAIN(/bug-reports)이 최신순 목록을 그린다. 행은 상태 배지·접수 시각·내용 미리보기·(전체 스코프일 때)작성자·첨부 수다. **라우트 역할 게이트가 없고**(proxy.ts roleGateOf가 이 경로를 판정하지 않는다) 보이는 범위는 RLS(bug_reports_select = 작성자 본인 OR private.is_sys_admin())가 가른다. sys_admin에게만 "내 리포트 \| 전체" 스코프 세그먼트가 뜨며 판정 중(null)에는 렌더하지 않는다. **초기 선택은 "전체"** 다(2026-08-07 — 이 화면은 sys_admin의 처리 큐이므로 기본이 전사 전건이다. 종전에는 딥링크 진입일 때만 "전체"였다). 비sys_admin은 요청 자체를 mine으로 고정한다 — RLS가 어차피 본인 것만 돌려주므로 스코프를 올릴 이유가 없다(권한 상승 경로가 아니다). 상태 필터는 전체·대기중·진행중·해결 4칩이고 변경 시 쪽을 0으로 되돌린다. 한 쪽 8건(usePaged + SectionPager)이며 무한 스크롤을 쓰지 않는다. 화면은 로딩·에러·전체 0건·필터 0건·정상 **5상태**를 구분하고 전체 0건 문안도 스코프에 따라 갈린다. 상태 배지는 대기중 neutral·진행중 warning·해결 success이며 라벨 텍스트가 항상 함께 들어간다(색 단독 의존 금지) | P1 |
| **F-BUG-02** | 버그 제보 작성(내용 1~4000자 · 첨부 최대 5 · 전원) | 헤더 "버그 제보"는 **전원에게** 뜬다 — 제보에는 권한 축이 없다(bug_reports_insert = 인증 사용자 전원, 명의 위조만 막는다). 입력은 내용(1~4000자 필수)과 첨부(최대 5개)뿐이다. 제목·심각도·분류 같은 축을 두지 않은 이유는 제보 문턱을 낮추기 위함이며, 분류는 처리자가 상태로 표현한다. 순서는 **리포트 행 먼저 → 파일 업로드**다 — 오브젝트 키의 첫 세그먼트가 report id이고 그것이 Storage 정책의 권한 축이라 행이 먼저 있어야 업로드가 정책을 통과한다. 파일은 올리기 전에 **전부 선검증**한다(5번째가 형식 위반이라 실패할 것을 4건 올린 뒤 알게 되면 보상 삭제할 대상만 늘어난다). **부분 실패 시 리포트 행은 남긴다** — 접수 알림 트리거가 이미 전 sys_admin에게 발송돼 있어 행을 지우면 그 딥링크가 죽는다. 대신 "리포트는 등록됐지만 첨부 파일을 올리지 못했습니다(…)"로 사실을 알려 같은 내용을 다시 제보하지 않게 한다 | P1 |
| **F-BUG-03** | 작성 임시저장 2계층(메모리 스토어 + 명시 localStorage) | 저장 계층이 **둘**이다. ① 메모리 계층 — 모듈 스코프 스토어(useSyncExternalStore)라 입력 즉시 반영되고 X·Esc·스크림·화면 이동으로 다이얼로그가 언마운트돼도 세션(탭) 동안 이어진다. 컴포넌트 state에 두면 그 순간 사라져 "작성 중이던 내용이 유지된다"가 성립하지 않는다. ② localStorage 계층 — **"임시저장" 버튼에서만** 기록한다(키 daylog.bugreport.draft). 그래서 버튼이 **취소·임시저장·제출 3개**다: 취소는 두 계층을 모두 비우고(버릴 내용이 있으면 인라인 확인 먼저 — 판정 기준이 hasDraft가 아니라 "저장분 포함 버릴 것이 있는가"라야 "취소했는데 되살아나는" 모순이 없다), 임시저장은 닫지 않으며(비종결 동작), 제출은 성공 시 두 계층을 비운다. 안내 문구는 세 상태(세션 한정분·저장분과 일치·저장 이후 변경분)를 그대로 서술한다 — 메모리에만 있는 내용을 "임시 저장됐다"고 적으면 거짓말이 된다. **첨부는 임시저장 대상이 아니다**(File은 직렬화 불가) — 화면이 힌트 줄과 토스트로 그 한계를 그대로 알린다. localStorage 읽기는 하이드레이션 불일치를 피해 마운트 뒤 1회만 하고, 쓰기 실패(사파리 프라이빗·용량 초과)는 false를 돌려주어 성공 토스트를 거짓으로 띄우지 않는다. **수정 모드는 draft를 쓰지 않고 임시저장 버튼도 렌더하지 않는다** — 저장이 곧 DB 반영이라 "임시"라는 상태가 없고, 있지도 않은 기능을 버튼으로 보이지 않는다 | P2 |
| **F-BUG-04** | 리포트 상세(URL 딥링크 · 줄 단위 쪽 나눔 · 단일 오버레이) | 상세는 **URL 쿼리 ?report={id} 단일 정본**에 바인딩된다(BoardHubFilter의 ?task= 선례 — 열기는 push, 닫기는 replace). 알림 3종의 딥링크가 그대로 이 쿼리로 들어온다. **딥링크 진입 시 스코프 초기값이 "전체"** 다 — 접수 알림은 남이 쓴 리포트를 sys_admin에게 보내므로 기본 스코프로 열면 목록에 없어 정리 이펙트가 URL을 걷어내고 "눌러도 아무 일이 없는" 상태가 된다(2026-08-06 실측으로 확인된 결함이자 그 수정이다). 목록을 받은 뒤에도 없는 id는 URL에서 걷어내되 작성·수정 오버레이가 떠 있는 동안은 건드리지 않는다. **오버레이는 언제나 하나**다 — 상세·작성·수정 세 표면이 배타적으로 렌더되고 "수정"은 상세를 닫고 폼을 여는 전환이다. 본문은 최대 4000자인데 팝업은 내부 스크롤을 만들지 않으므로(무스크롤 원칙 · 예외 없음) **줄 단위 쪽 나눔**으로 수납한다 — SectionPager의 단위를 "건"에서 "줄"로 바꾼 것이며 쪽 크기는 상수가 아니라 다이얼로그의 실제 CSS 잔여 높이를 실측해 4~20줄 사이에서 산출한다(MetricDialog와 같은 방식). 잘리는 위치가 언제나 줄 경계라 글자가 반쪽으로 잘리지 않고, 원문은 통째로 DOM에 남아 보조기술이 전문을 읽는다 | P1 |
| **F-BUG-05** | 본인 수정·삭제(대기중 한정 · 내용만) | 수정·삭제는 **작성자 본인 + PENDING**일 때만 열린다(bug_reports_update·delete 정책의 행 축). 처리에 들어간 뒤 제보 원문이 바뀌면 처리자가 본 근거와 남은 기록이 갈리기 때문이다. 편집 축은 **content 하나**이며 다른 컬럼을 함께 보내면 bug_reports_column_guard가 bug_report.field_locked로 거부한다. RLS 불통과는 에러가 아니라 **0행**이므로 화면이 "저장됨"으로 보이지 않도록 영향 행을 확인해 403으로 승격한다("대기중 상태의 본인 리포트만 수정·삭제할 수 있습니다."). 삭제 확인은 별도 팝업이 아니라 상세 액션 줄의 **인라인 전환**이다. **삭제 순서는 오브젝트 먼저, 행 나중**이다 — bug_files_delete 정책이 "그 리포트가 본인 소유 + PENDING"을 요구하므로 행을 먼저 지우면 오브젝트를 누구도 지울 수 없는 영구 고아가 된다. 첨부 메타는 행 삭제 시 FK cascade로 함께 사라진다. 순서를 뒤집은 대가로 "오브젝트는 지웠는데 행 삭제가 0행"인 창이 생기므로 삭제 가능 여부를 먼저 읽어 창을 좁히되, 단일 왕복 트랜잭션이 없어 경합까지 없애지는 못한다(잔여 위험으로 남긴다) | P1 |
| **F-BUG-06** | sys_admin 상태 전이(전이 액션 버튼 · 해결 내역 선택 입력 · 해결 해제 경고) | 상태 전이의 **유일한 경로는 definer RPC update_bug_report_status**다 — bug_reports에는 sys_admin UPDATE 정책이 없고 컬럼 가드가 status·resolution·resolver_id·resolved_at 변경을 막는다. 그래야 상태 전이·해결내역 초기화·알림 발화가 한 트랜잭션에서 보장된다. 화면은 **목표 상태 선택이 아니라 전이 자체를 버튼으로** 세운다 — 대기중이면 [진행중으로 변경][해결 처리], 진행중이면 [해결 처리][대기중으로 되돌리기], 해결이면 [다시 열기][대기중으로 되돌리기]다. 지금 상태에서 갈 수 있는 곳만 나오므로 서버가 bug_report.invalid_transition으로 거부하는 동일 상태 전이가 애초에 선택지에 없고, 대부분의 처리가 1클릭으로 끝난다(개편 전에는 3값 세그먼트 + "상태 저장" 2단계였고 현재 상태가 이미 선택돼 있어 저장 버튼이 항상 비활성으로 시작했다). 확인 단계를 요구하는 전이는 둘뿐이다 — **해결 처리**는 해결 내역(≤2000자 · **선택 입력** · 공백은 서버가 NULL로 접는다)을 그 자리에서 받고, **해결 해제**는 RPC가 resolution·resolver_id·resolved_at을 NULL로 되돌리므로 기록된 내역이 있을 때만 "함께 지워집니다"로 먼저 묻는다. 확인은 전부 같은 레이어 안의 인라인 전환이다. 성공 문안은 전이별로 갈린다 — 연속 처리 중 방금 누른 것이 무엇이었는지가 중요하기 때문이다 | P1 |
| **F-BUG-07** | 첨부 업로드·삭제·다운로드(bug-files 버킷 · 60초 서명 URL) | 실물은 비공개 버킷 **bug-files**(10MB), 메타는 bug_report_attachments다. 오브젝트 키는 {report_id}/{uuid}\_{안전 파일명}이며 **첫 세그먼트가 Storage 정책의 권한 축**이다(버킷명은 키에 넣지 않는다). 업로드 순서는 **Storage 먼저 → 메타 나중**이고(메타를 먼저 쓰면 업로드 실패 시 다운로드가 404 나는 "깨진 첨부"가 목록에 뜬다) 메타 실패 시 오브젝트를 보상 삭제한다. 삭제는 반대로 **메타 먼저 → 실물 나중**(최선 노력)이라 남는 것은 사용자에게 보이지 않는 고아뿐이다. 용량·형식 상수는 태스크 첨부(mutations/attachments.ts)를 **재정의하지 않고 재수출**해 한 곳만 고치면 두 도메인이 함께 따라간다. 개수 상한 5는 DB 제약이 아니라 화면·데이터 계층의 합의값이며 추가 시 **서버에서 세어**(head count) 판정한다(다른 탭에서 이미 올렸을 수 있어 클라이언트 캐시를 믿지 않는다). 첨부 쓰기 축은 읽기 축과 다르다 — 읽기는 부모 리포트 가시성을 상속해 sys_admin에게도 열리지만, 쓰기·삭제는 **작성자 본인 + PENDING**뿐이고 처리자는 열람만 한다. 다운로드는 **누른 시점에만** 60초 서명 URL을 발급하고 Content-Disposition: attachment를 붙여 브라우저 인라인 실행을 막는다 — 목록 렌더에서 미리 발급하지 않는 이유는 발급된 URL을 철회할 수 없어 수명이 유일한 통제이기 때문이다. **UPDATE 정책이 없다**(append-only) — 교체는 삭제 후 재업로드다 | P1 |
| **F-BUG-08** | 버그리포트 알림 3종(접수·해결·상태 변경) | BUG_REPORT_SUBMITTED · BUG_REPORT_RESOLVED · BUG_REPORT_STATUS_CHANGED가 신설됐다. **접수는 트리거가, 전이 2종은 RPC가 발화한다** — 접수는 INSERT 한 경로뿐이라 트리거가 누락 없이 덮고, 전이는 RPC 밖에 경로가 없어 함수 안에서 문맥(이전 상태)을 갖고 만든다. 수신자는 접수가 **전 sys_admin**(작성자 자신이 sys_admin이면 push_notification이 자기 발화를 억제한다), 전이 2종은 **작성자 본인**이다. 링크는 전부 /bug-reports?report={id}이며 알림 상세의 바로가기 문구는 "버그 리포트 열기"다(LINK_ROUTE_LABEL에 경로를 등재하지 않으면 "바로가기"로 뭉개진다). 아이콘은 접수 bug_report(사이드바 항목과 같은 아이콘으로 출처를 잇는다)·해결 check_circle·상태 변경 sync_alt로 기존 시각 언어를 재사용한다. 그룹은 신설하지 않고 기존 그룹 체계를 그대로 쓴다 — 그룹 칩은 4개 그대로다. **알림 kind는 enum이 아니라 text라 DDL이 필요 없다** | P1 |

---

## 흐름

```
제보: 버그 제보 버튼(전원) → 내용·첨부 입력(임시저장 선택) → 제출
      → bug_reports INSERT → 트리거가 전 sys_admin에게 BUG_REPORT_SUBMITTED
      → 파일별 Storage 업로드 → bug_report_attachments INSERT

처리: sys_admin 알림 클릭 → /bug-reports?report={id}(스코프 "전체"로 진입)
      → 전이 버튼 1클릭 [진행중으로 변경]  → RPC → 작성자에게 BUG_REPORT_STATUS_CHANGED
      → [해결 처리] → 해결 내역 입력(선택) → [해결로 확정]
                    → RPC(status·resolution·resolver_id·resolved_at 한 트랜잭션)
                    → 작성자에게 BUG_REPORT_RESOLVED

정정: 작성자 + 대기중 → 상세 [수정](폼으로 전환) 또는 [삭제](인라인 확인)
      처리 시작(IN_PROGRESS) 이후에는 두 경로 모두 닫힌다
```

---

## 관련 테이블

| 테이블 | 역할 | 특기 |
|--------|------|------|
| **bug_reports** | 제보 원장 | reporter_id는 cascade(계정이 사라지면 리포트도), resolver_id는 set null(처리자가 사라져도 "해결됨"은 남는다). content 1~4000자·resolution ≤2000자 CHECK. 정책 4(select·insert·update·delete) |
| **bug_report_attachments** | 첨부 메타(append-only) | updated_at도 UPDATE 정책도 없다. storage_path 유니크·file_size ≤10MB CHECK(버킷 제한이 못 보는 "메타만 위조 삽입" 경로를 막는다). 정책 3(select·insert·delete) |
| profiles | **is_sys_admin** 축 | private.is_sys_admin()이 이 컬럼만 본다. profiles_admin_axes_exclusive_chk가 is_admin과의 겸임을 막고, profiles_is_sys_admin_guard(BEFORE UPDATE OF)가 변경 주체를 통제한다. 0850이 profiles_select에 sys_admin 축을 OR로 더해 처리자가 작성자명을 읽을 수 있게 했다 |
| notifications | 알림 3종 | 기록 경로는 private.push_notification(definer)뿐이며 INSERT 정책이 없다 |
| Storage **bug-files** | 첨부 실물 | 비공개·10MB·정책 3(select·insert·delete). UPDATE 정책 없음 |

라이브 실측(2026-08-06): public 테이블 **32** · public 정책 **95**(그중 버그 2테이블이 **7**) · storage 정책 **9** · 버킷 **3** · security definer 함수 **51**. 전수 정본은 [../05_database/README.md](../05_database/README.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생 |
|------|:----:|------|
| bug_report.not_sys_admin | 403 | 비sys_admin이 상태 전이 RPC 호출(F-BUG-06) · is_sys_admin 자기 상향 시도(profiles_is_sys_admin_guard) |
| bug_report.field_locked | 403 | content 외 컬럼을 직접 UPDATE 시도(bug_reports_column_guard · F-BUG-05) |
| bug_report.invalid_transition | 422 | 현재와 같은 상태로의 전이 시도(F-BUG-06). 화면이 전이 버튼만 내므로 정상 조작에서는 나지 않고 새로고침 전 낡은 화면에서만 표면화된다 |
| bug_report.forbidden | 403 | 본인·PENDING이 아닌 리포트의 수정·삭제(RLS 0행 승격 · 42501 매핑 · F-BUG-05) |
| bug_report.attachment_limit | 422 | 첨부 5개 초과(F-BUG-07) |
| bug_report.attachment_too_large | 422 | 파일 10MB 초과(Storage 413 또는 메시지 매칭) |
| bug_report.attachment_type_not_allowed | 422 | 허용되지 않는 MIME(Storage 415 또는 메시지 매칭) |
| bug_report.attachment_forbidden | 403 | 첨부 Storage 접근 거부(403 또는 RLS 메시지 매칭) |

- **bug_report 네임스페이스는 8종**이며 전부 앱 소스(mutations/bug-reports.ts BUG_REPORT_ERROR_TEXT · toBugStorageError)가 한국어 문안·HTTP 상태로 매핑한다. RAISE 원문(코드 문자열)이 토스트에 그대로 뜨지 않는다.
- 이 도메인이 함께 쓰는 기존 코드: common.not_found(404 — 없는 리포트) · common.validation_failed(400 — 내용·해결내역 길이 · 23514 매핑) · common.conflict(409 — 같은 경로 중복) · auth.unauthenticated(401).
- **team.not_sys_admin(403)** 은 팀 네임스페이스의 신설 코드다 — Route Handler 가드(requireSysAdmin)와 /api/admin/invite의 admin 발급 거부가 던진다. 채번·정본은 [14_team.md](./14_team.md)와 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [14_team.md](./14_team.md) | 계정 계층(sys_admin → admin → 팀장·팀원)·관리자 계정 발급 화면(F-TEAM-19)·team.not_sys_admin |
| [15_notifications.md](./15_notifications.md) | 알림 kind 3종·딥링크 경로 라벨·push_notification 자기 발화 억제 |
| [12_permission_matrix.md](./12_permission_matrix.md) | sys_admin 축의 화면·데이터 접근 요약(파생 뷰) |
| [11_common.md](./11_common.md) | 모달 단일 레이어·무스크롤 수납·쪽 나눔·토스트 관용구(F-CMN-06·07) |
| [17_documents.md](./17_documents.md) | 첨부·Storage 규약의 선례(업로드 순서·서명 URL 수명·append-only) |

---

## 관련 문서

- 화면 명세 정본 → [../07_screen/17_bug_reports.md](../07_screen/17_bug_reports.md)
- 요구사항 정본(REQ-BUG-01~14) → [../03_requirements/21_bug_reports.md](../03_requirements/21_bug_reports.md)
- 권한 매트릭스 → [12_permission_matrix.md](./12_permission_matrix.md)
- 에러 코드 전수 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 데이터 모델 → [../05_database/README.md](../05_database/README.md)
