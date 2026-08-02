# PRJ·PMB — 프로젝트·투입 인력

> **대상**: 프로젝트(PRJ)·투입 인력(PMB) 기능 명세
> **작성일**: 2026-08-02
> **개정일**: 2026-08-02(2차) — Phase 3-W2 반영: **F-PMB-08**(활성 멤버 투입 정보 변경) 신설 · F-PRJ-05(CLOSED 재개)·F-PRJ-06(보관 해제) 개정으로 17 → **18기능** · W1 반영 잔여 정정(공수 실적 현행화 · 보드 경로 에러 정제 완비 서술)
> **원천**: daylog/src/app/(app)/projects · daylog/src/components/projects · daylog/src/lib/data/mutations/projects.ts · daylog/src/lib/data/queries.ts(useProjects·useProject·useProjectMembers) · daylog/src/lib/data/mappers.ts · daylog/src/lib/types.ts · daylog/src/components/board/BoardHubFilter.tsx · TaskCreateDialog.tsx · TaskDetailView.tsx · gantt/gantt-adapter.ts · wbs/WbsView.tsx · daylog/src/lib/data/admin.ts · daylog/src/app/api/admin/handover · db_migration/0700_projects.sql · 0710_project_rls.sql · 0720_tasks_project_axis.sql · 0730_rpc_projects.sql · 0731_user_allocation_totals.sql · 라이브 Supabase 실측(2026-08-02 — pg_policies · pg_proc · information_schema.columns)

프로젝트는 팀(조직 축)과 **병존하는 실행 축**이다(D-30). 팀을 대체하지 않는다 — 효율 지표·팀 집계·열람 감사가 전부 팀 축 전제이므로 그 계층은 한 줄도 바뀌지 않았고, 태스크만 team_id(필수)·project_id(선택) **2축 귀속**이 됐다. project_id가 NULL인 태스크는 사내·간접 업무다.

프로젝트 역할(PM·PL·MEMBER·VIEWER)은 조직 역할(LEADER·MEMBER)과 **독립 축**이며 서로를 참조하지 않는다 — 여러 팀이 한 수주 건에 투입되는 매트릭스를 표현하기 위한 분리다. 프로젝트 생성·상태 전환·PM 지정·보관은 관리자, 정보 수정은 PM도, 인력 투입·철수는 그 프로젝트의 PM과 관리자다.

**본 문서의 범위는 프로젝트·투입 인력 축이다.** 산출물 문서·버전관리·마일스톤·체크리스트(D-31·Phase 3-W2)는 **별도 문서 단위**([17_documents.md](./17_documents.md))가 소유하므로 여기서 채번하지도 기술하지도 않는다. 프로젝트별 공수 실적·가동률은 Phase 3-W1(0780)이 구현했고 F-PMB-07이 담는다. 잔여 작업의 정본은 [../01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md)다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-PRJ-01** | 프로젝트 목록(상태 필터 5칩·쪽 나눔·건수 표기) | PROJ-LIST(/projects)가 카드 격자로 코드·이름·고객사·기간 게이지·PM을 보인다. 정렬은 코드 역순(코드가 연도별 순번이라 등록 역순과 같다)이고 동률은 이름 오름차순이다. 상태 필터는 SegmentedButton이 아니라 Chip 5개(전체·준비·수행 중·중단·종료)이며 390px에서 줄바꿈한다. **보관 토글을 두지 않는다** — useProjects가 쿼리 단계에서 archived_at IS NULL로 이미 거르므로 화면이 켤 수 있는 축이 아니다. 한 쪽 8건 고정(usePaged + SectionPager)이라 격자에 스크롤 축이 생기지 않는다 | P0 |
| **F-PRJ-02** | 프로젝트 등록(admin · 코드 원자 채번) | PROJ-LIST 헤더의 "프로젝트 등록"은 admin에게만 렌더한다(역할 미확정 구간에는 렌더하지 않아 깜빡임이 없다). 입력은 이름(1~50자·필수)·고객사(≤50자)·PM(필수)·시작일·종료일·설명(≤500자)이며 종료일 < 시작일이면 제출 전에 막는다(projects_period_chk와 같은 조건). **코드 입력란을 두지 않는다** — P{YY}-{NNN} 연도별 순번은 create_project RPC가 advisory xact lock 안에서 원자 채번하고, 같은 트랜잭션이 PM을 project_members에 PM 역할로 자동 등재한다(등재가 없으면 PM 판정이 거짓이라 PM이 아무것도 못 한다) | P0 |
| **F-PRJ-03** | 프로젝트 개요(기간 게이지·역할별 인원·설명·부분 실패 격리) | PROJ-DETAIL(/projects/[id])이 3카드(기간·투입 인원·설명)를 격자로 편다. 기간 게이지는 시작·종료가 **모두 있을 때만** 비율을 내고 한쪽만 있으면 바를 그리지 않는다(의미 없는 0% 바는 "아직 시작 안 함"으로 오독된다). 오늘 기준 한 줄은 D-N · 시작 N일차 · 오늘 종료 · 종료 N일 경과 4형태다. 투입 인원 카드는 활성 인원 수와 역할 4종별 인원, 철수 이력 수를 보인다. **프로젝트 본문과 투입 인원은 서로 다른 조회라 인원 조회가 실패해도 기간·설명 카드는 그대로 뜨고 인원 카드 안에서만 재시도를 낸다** | P0 |
| **F-PRJ-04** | 프로젝트 정보 수정(PM·admin — 잠금 컬럼 분리) | 이름·고객사·시작일·종료일·설명을 수정한다. RLS(projects_update)가 admin 또는 manager_id 본인까지 열고, 그 안에서 code·manager_id·status·archived_at 4컬럼은 projects_column_guard가 admin 전용으로 잠근다 — 행 단위 정책이 컬럼을 가르지 못하므로 트리거가 가른다. 위반은 project.field_locked(403)이며 앱이 "코드·PM·상태·보관 변경은 관리자만 할 수 있습니다."로 정제한다. **화면의 수정 버튼은 admin에게만 노출된다**(PM 전용 편집 표면은 화면에 없고 권한만 서버에 열려 있다) | P1 |
| **F-PRJ-05** | 상태 전환 4상태·CLOSED 재개(admin) | PLANNED(준비) → ACTIVE(수행 중) → ON_HOLD(중단) → CLOSED(종료)를 메뉴로 전환한다. 전이 제약을 두지 않아 현재 상태를 뺀 3개가 언제나 후보이며 CLOSED만 danger 표기다. 전환은 admin 전용(projects_column_guard)이고 CLOSED가 되면 인력 투입이 project.closed(422)로 막힌다. **CLOSED에서도 전환 메뉴는 남는다**(2026-08-02 Phase 3-W2) — 라벨이 "재개·상태 전환"으로 바뀌고 준비·수행 중·중단 3개가 후보라 종료 건의 재가동(하자보수·추가 계약)이 같은 메뉴로 성립한다. 메뉴가 사라지는 조건은 CLOSED가 아니라 **보관**이다 | P1 |
| **F-PRJ-06** | 보관·보관 해제(admin · soft delete · 제자리 확인) | archived_at을 채우는 soft delete다. 확인은 별도 팝업이 아니라 **헤더 아래 제자리 확인 줄**로 묻는다(팝업 내 팝업 금지). 보관되면 목록 조회에서 빠지고 상세는 "보관됨 · 읽기 전용" 배지와 함께 편집 컨트롤 전부가 사라진다 — 상태 전환 메뉴도 이때 사라진다(F-PRJ-05와의 경계). **보관 해제가 있다**(2026-08-02 Phase 3-W2) — 보관 상태의 admin에게 "보관 해제" 버튼이 남고 같은 제자리 확인 줄로 archived_at을 비워 목록·편집 컨트롤이 복귀한다. **하드 삭제 표면을 UI에 두지 않는다** — RLS상 admin에게 DELETE가 열려 있으나 감사 보존을 위해 화면 경로를 만들지 않았다 | P2 |
| **F-PRJ-07** | 열람 범위 3축(투입자·관리자·팀장 읽기 확장) | projects·project_members의 SELECT는 ① 내가 현재 투입 중인 프로젝트(private.my_project_ids) ② 관리자(전사) ③ **내 리딩 팀 소속원이 참여한 프로젝트**(private.led_member_project_ids — 읽기만) 3축의 OR다. 팀장 축을 둔 이유는 팀원이 투입된 프로젝트가 안 보이면 그 팀원의 태스크 절반이 맥락 없이 뜨기 때문이며 **쓰기는 열리지 않는다**. 조회는 성공했으나 가시 범위가 빈 경우를 오류가 아니라 "열람할 수 있는 프로젝트가 없습니다" 안내로 구분해 보인다. 상세 진입 시 **부재와 권한 밖을 구분하지 않는다** — 둘 다 "프로젝트를 찾을 수 없습니다"로 응답해 대상의 존재를 노출하지 않는다 | P0 |
| **F-PRJ-08** | 태스크 프로젝트 귀속(생성 셀렉트·상세 편집·잠금 10번째 컬럼) | 태스크 생성 다이얼로그의 프로젝트 셀렉트는 **ACTIVE·PLANNED만** 후보로 낸다(중단·종료 프로젝트에 새 태스크를 붙이지 않는다). 후보가 0건이면 셀렉트 자체를 렌더하지 않고 기본값은 "선택 안 함(미배정)"이다. 태스크 상세 정보 탭은 **상태 무관 전체**를 후보로 낸다 — 이미 배정된 태스크를 다시 살펴보는 화면이라 CLOSED로 넘어간 프로젝트도 찾아볼 수 있어야 하고, 현재 값이 후보에 없으면 값 유실을 막는 항목을 따로 얹는다. 편집 권한은 우선순위·마감·담당자와 같은 축(그 팀 리더·admin)이고 비권한자에게는 코드+이름 읽기 전용으로 보인다. **project_id는 tasks_column_guard 잠금 컬럼의 10번째**이며(9 → 10) 팀원의 임의 변경은 가시성 우회이므로 막힌다 | P0 |
| **F-PRJ-09** | 보드 허브 프로젝트 필터(전체·미배정·프로젝트별 · 3뷰 공유) | 칸반·간트·WBS 3뷰가 공유하는 허브 상태에 프로젝트 필터를 더한다. 값은 3종이다 — null(전체) · "none"(미배정 = project_id NULL) · 프로젝트 id. **담당자 필터와 달리 리더 게이트가 없다** — 프로젝트는 팀 소속과 무관한 실행 축이라 전원이 자신에게 보이는 태스크를 좁혀 볼 수 있어야 한다. 담당자 필터와 **AND**로 결합하며 추가 쿼리 없이 이미 로드된 태스크를 거른다. 간트·WBS는 매칭 태스크의 **조상을 함께 남겨** 트리가 끊기지 않게 하고, 결과가 0건이면 "선택한 조건의 태스크가 없습니다"와 두 축을 함께 해제하는 버튼을 낸다. 필터 후보는 **상태 무관 전체**다(CLOSED 프로젝트의 과거 태스크도 찾아볼 수 있어야 한다) | P1 |
| **F-PRJ-10** | 프로젝트 경계 링크 가드(교체된 경계·변경 차단) | 선후행 링크의 경계가 **팀 동일성에서 프로젝트 동일성으로 교체됐다**(0720). 판정은 NULL-safe라 **양쪽 다 미배정이면 같다고 보아 허용**되고(사내 업무끼리의 의존 유지) 한쪽만 배정이면 board.link_cross_project로 거부된다. 여기에 신설 가드 tasks_project_link_guard가 붙어 **링크가 걸린 태스크 한쪽만 프로젝트를 옮기는 변경 자체를 차단**한다 — 링크를 자동 삭제하지 않는 이유는 의존관계 정리가 계획 행위라 사용자가 간트에서 명시적으로 풀어야 하기 때문이다. 링크 쓰기 권한도 팀 리더 OR **프로젝트 PM/PL** OR admin으로 넓어졌다 | P0 |
| **F-PMB-01** | 투입 인력 표(5열·정렬·쪽 나눔·철수 이력 표시) | PROJ-MEMBERS(/projects/[id]/members)가 이름(+이메일)·역할·투입률·투입 기간 4열에 PM·admin에게만 "관리" 열을 더해 최대 5열을 그린다. 정렬은 활성 먼저 → 역할 높은 순(PM·PL·MEMBER·VIEWER) → 이름순으로 못박아 렌더마다 순서가 흔들리지 않는다. **철수자를 숨기지 않는다** — 행 삭제가 아니라 left_at 기록이 이력이므로 회색 처리 + 철수일 병기 + "철수" 배지로 구분만 한다(색만으로 가르지 않는다). 한 쪽 8행이고 768px 미만은 표가 카드 목록으로 바뀐다 | P0 |
| **F-PMB-02** | 인력 투입·재투입(PM·admin · 역할 4종·투입률) | "인력 투입" 다이얼로그에서 직원·역할·투입률(0~100 정수)을 지정한다. 후보 목록에서 **활성 투입자는 빼고 철수자는 남기며** 철수자에게는 "재투입" 꼬리표를 붙인다 — PK가 (project_id, user_id)라 재투입은 새 행이 아니라 left_at을 되돌리는 UPDATE이고 그 경로를 막으면 한 번 철수한 사람을 다시 넣을 수 없다. 커밋은 assign_project_member RPC 1회이며 upsert + 알림이 한 트랜잭션이다. 종료·보관 프로젝트는 project.closed(422)로 거부하고 화면은 그 전에 투입 버튼 자체를 감춘다 | P0 |
| **F-PMB-03** | 철수(left_at 기록 · 행 인라인 확인 · PM 고정) | 철수는 행 삭제가 아니라 left_at 기록이다(이력 보존). 확인은 새 다이얼로그가 아니라 **그 행 안에서 "철수 처리할까요?" 인라인 전환**으로 묻는다. **PM(manager_id) 본인은 철수 대상이 아니다** — 승계 없는 관리 공백을 막기 위해 RPC가 project.manager_locked(422)로 거부하며, 화면은 반드시 실패할 버튼을 두지 않고 그 자리에 "PM 고정"과 사유를 적는다. 이미 철수한 행의 관리 칸은 "—"다 | P1 |
| **F-PMB-04** | 과투입 경고(교차 프로젝트 합계) | 투입률 옆에 그 사람의 **전 프로젝트 활성 투입률 합계**가 100%를 넘으면 "과투입 N%" 경고 배지를 띄운다. 한 프로젝트 안의 값만으로는 판정할 수 없다 — PK상 한 프로젝트에 한 사람은 1행이고 CHECK가 0~100을 강제하므로 정의상 100을 넘지 못한다. 합계는 user_allocation_totals(definer) RPC가 채우며 CLOSED·보관 프로젝트 투입은 실부하가 아니라 합계에서 뺀다. **DB는 과투입을 차단하지 않는다** — 일시적 과배정 후 조정이 실무 흐름이라 표시 계층만 경고한다. 철수자는 판정 대상이 아니다 | P2 |
| **F-PMB-05** | 투입·철수 알림 2종(대상자 + 관리자 감시) | PROJECT_ASSIGNED·PROJECT_REMOVED가 신설됐다. 수신자는 **대상자**(행위자 본인이면 생략)와 **관리자 전원**(행위자·대상자 제외)이다 — 관리자 사본은 "PM이 몰래 넣을 수 없게" 하는 감시 축이다. 제목은 코드 기준(P26-001 프로젝트에 투입되었습니다 · P26-001 투입: {표시명})이고 본문에 이름·역할·투입률을 담으며 링크는 /projects/{id}다. 발화는 assign/remove RPC 안에서 private.push_notification을 거치므로 투입과 알림이 한 트랜잭션이다. 알림 그룹은 신설하지 않고 **팀·계정 그룹**에 넣는다(투입·철수는 소속이 바뀌는 사건이며 그룹 칩을 5개로 늘리면 무스크롤 칩 행을 압박한다) | P1 |
| **F-PMB-06** | 퇴사자 프로젝트 투입 이관·PM 승계 | 업무 일괄 인수인계(F-TEAM-14)가 프로젝트 축까지 옮긴다. 미리보기는 미완료 태스크와 **현재 투입 중(left_at IS NULL) 프로젝트** 두 축을 보이고, 실행은 퇴사자의 투입을 철수 처리하면서 인수자를 같은 역할·투입률로 등재한다(인수자가 이미 멤버면 새 행을 만들지 않고 인수자 값을 유지한다). 퇴사자가 PM이던 프로젝트는 manager_id를 인수자로 승계하고 그 멤버 역할을 PM으로 승격한다. **태스크가 0건이어도 프로젝트 이관은 수행한다** — 종전의 조기 반환을 제거했다(PM인데 담당 태스크가 없는 퇴사자가 실제로 존재한다). 응답에 project_count가 더해졌고 기존 키는 그대로다 | P1 |
| **F-PMB-07** | 공수 실적·가동률 표시(project_workload) | 투입 인력 표의 **실적 열**과 개요 카드의 **총 공수 한 줄**이다(0780). 집계는 project_workload(definer — 투입 분 = 항목이 놓인 슬롯당 30 · 같은 슬롯 같은 프로젝트 중복 미계상 · 반환은 user_id·분 수치뿐이라 memo가 새지 않는다)가 내고 열람은 프로젝트 가시 3축 그대로다. 철수자 행에도 실적을 표시한다(과거 공수는 사실 기록). 집계 실패는 그 표면만 "확인 불가"로 격리한다(과투입 합계와 같은 규약). 계획(투입률) 대 실적(공수)의 대비가 이 표에서 성립한다 | P1 |
| **F-PMB-08** | 활성 멤버 투입 정보 변경(역할·투입률 · PM 역할 잠금) | 활성 행의 "수정" 버튼이 투입 다이얼로그를 **변경 모드**로 연다(2026-08-02 Phase 3-W2) — 대상은 고정 정적 표시(셀렉트가 아니다), 역할·투입률은 현재 값으로 프리필되고 제목이 "투입 정보 변경"이다. 커밋은 별도 RPC가 아니라 assign_project_member의 upsert 경로 재사용이다(같은 PK 행의 role·allocation_pct를 덮는다). **PM(manager_id) 행은 역할 셀렉트가 잠긴다** — PM 역할을 다이얼로그에서 강등하면 manager_id와 role이 갈라져 "PM인데 권한 없음"이 되기 때문이며, 투입률만 바꿀 수 있고 "PM 고정" 사유를 함께 적는다. 권한은 투입과 같은 축(그 프로젝트 PM · admin)이다 | P1 |

**18기능이다** — F-PRJ 10 · F-PMB 8. 우선순위 분포는 P0 8(F-PRJ-01·02·03·07·08·10 · F-PMB-01·02) · P1 8(F-PRJ-04·05·09 · F-PMB-03·05·06·07·**08**) · P2 2(F-PRJ-06 · F-PMB-04)이며 8 + 8 + 2 = 18이다.

---

## 두 축의 경계

| 축 | 조직 축(팀) | 실행 축(프로젝트) |
|------|-------------|-------------------|
| 저장소 | teams · team_members | projects · project_members |
| 역할 | LEADER · MEMBER(user_role · 2값) | PM · PL · MEMBER · VIEWER(project_role · 4값) |
| 태스크 귀속 | tasks.team_id **NOT NULL** | tasks.project_id **nullable**(NULL = 사내·간접 업무) |
| 소속 종료 | 행 DELETE(제명) | **left_at 기록**(행 보존 — 투입·철수가 감사 대상이다) |
| 편성 권한 | 관리자 전용 | 생성·상태·PM·보관은 관리자, 투입·철수는 그 프로젝트 PM + 관리자 |
| 태스크 편집권 | 리딩 팀 리더 | **프로젝트 PM/PL** — 기존 팀 축에 OR로 더해졌다 |
| 효율·집계 | 효율 지표는 전부 이 축이다(v6 3축 · team_overview · member_summary) | **공수 실적만 있다** — project_workload(0780 · 투입 분 집계 · F-PMB-07). 효율 점수·등급은 프로젝트 축에 없다 |
| 열람 감사 | team_access_logs | 없다 — project_workload는 수치 2컬럼만 반환해 감사 원장을 두지 않았다(user_allocation_totals 논증) |

- **두 축은 서로를 참조하지 않는다.** project_members가 team_members를 읽지 않고 그 역도 없다 — 한 사람이 A팀 MEMBER이면서 P26-001의 PM일 수 있다.
- **태스크는 어느 경로로 만들어져도 팀 소속이 필수다.** 프로젝트 경로로 발행해도 tasks_column_guard가 "담당자 ∈ new.team_id"를 별도로 강제한다.
- **가시성은 넓어지고 판정 기준은 그대로다.** tasks 정책에 project_id 축이 OR로 붙었을 뿐 팀 축 표현식은 바뀌지 않았고, 잠금 판정은 여전히 변경 **전** 축(OLD.team_id · OLD.project_id)을 본다 — 팀·프로젝트를 옮기며 권한을 만들어 내는 우회가 불가능하다.

---

## 흐름

```
관리자 프로젝트 등록(F-PRJ-02) → create_project RPC(코드 원자 채번 + PM 자동 등재)
  → PM·관리자 인력 투입(F-PMB-02) → 대상자·관리자 알림(F-PMB-05)
    → 과투입이면 표시 계층 경고(F-PMB-04 — 차단하지 않는다)

태스크 발행(F-BOARD-02) → 프로젝트 셀렉트(F-PRJ-08 · ACTIVE·PLANNED 후보)
  → 보드 3뷰에서 프로젝트로 좁혀 보기(F-PRJ-09)
    → 간트 선후행 링크는 같은 프로젝트 안에서만(F-PRJ-10)

상태 전환(F-PRJ-05) → CLOSED → 신규 투입 차단(project.closed) · "재개·상태 전환"으로 재가동 가능
  → 보관(F-PRJ-06) → 목록에서 제외 · 읽기 전용 · 전환 메뉴 소거 → 보관 해제로 복귀

투입 정보 변경(F-PMB-08) → assign upsert 재사용 · PM 행은 역할 잠금(투입률만)

퇴사: 인수인계(F-TEAM-14) → 태스크 재배정 + 프로젝트 투입 이관·PM 승계(F-PMB-06)
```

---

## 관련 테이블

**projects**(코드·이름·고객사·상태·기간·PM·설명·보관) · **project_members**(복합 PK·프로젝트 역할·투입률·투입/철수 시각) · **tasks**(project_id — 2축 귀속의 실체) · **task_links**(경계가 프로젝트로 교체됨) · **profiles**(표시명·이메일·관리자 판정) · **notifications**(투입·철수 알림 2종)

private 헬퍼 **6종**: my_project_ids · led_project_ids · is_project_manager · is_project_member · can_write_project · led_member_project_ids. 가드: **projects_column_guard**(신설) · **tasks_project_link_guard**(신설) · **tasks_column_guard**(잠금 10컬럼으로 개정 — 이후 0770이 milestone_id를 더해 현행 11컬럼) · **task_links_guard**(프로젝트 경계로 개정). RPC: **create_project** · **assign_project_member** · **remove_project_member** · **user_allocation_totals** + **handover_user**(개정). 정본은 [../05_database/15_projects.md](../05_database/15_projects.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| project.field_locked | 403 | admin 전용 컬럼(code·manager_id·status·archived_at) 변경 시도(F-PRJ-04·05·06) · 관련 프로젝트의 PM/PL도 admin도 아닌 사용자의 tasks.project_id 변경·지정 시도(F-PRJ-08) |
| project.not_member | 422 | 태스크 담당자가 그 프로젝트의 현재 멤버가 아닌 상태로 프로젝트를 지정(F-PRJ-08) |
| project.closed | 422 | 종료(CLOSED)·보관된 프로젝트에 인력 투입 시도(F-PMB-02) |
| project.manager_locked | 422 | PM(manager_id) 본인의 철수 시도(F-PMB-03) |
| project.forbidden | 403 | 프로젝트 변이의 RLS 거부(42501) — 앱 전용 코드이며 DB RAISE 지점이 없다(F-PRJ-04·06 · F-PMB-02·03) |
| board.link_cross_project | 422 | 프로젝트 경계를 넘는 선후행 링크 · 링크가 걸린 태스크 한쪽만의 project_id 변경(F-PRJ-10) |
| team.not_admin | 403 | assign·remove RPC의 can_write_project 불통과(F-PMB-02·03) — 프로젝트 축 전용 코드를 새로 만들지 않고 기존 코드를 재사용한다 |
| common.not_found | 404 | 프로젝트·대상 직원 부재, 철수 대상 투입 행 부재(F-PMB-02·03) |

- **정제 계층은 mutations/projects.ts의 refineProjectError**다 — RAISE 원문(message === code)만 골라 HTTP 상태와 한국어 문안으로 교체하며 42501은 project.forbidden으로 오버라이드한다(taskLinks.ts의 refineLinkError와 같은 계약).
- **보드·링크 경로에도 정제가 갖춰졌다(2026-08-02).** 태스크 생성·수정의 refineTeamError 매핑 표(TEAM_ERROR_TEXT)에 project.field_locked · project.not_member가, 간트 링크 경로(LINK_ERROR_TEXT)에 board.link_cross_project가 등재돼 세 경로 모두 한국어 문안 403/422로 나간다.
- **board.link_cross_team은 폐지됐다.** 0720이 task_links_guard의 판정을 팀 동일성에서 프로젝트 동일성으로 교체해 DB에 발화 지점이 없다. 앱 소스의 문안 매핑만 남아 있으므로 전수에서 뺀다(정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)).

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [06_board_tasks.md](./06_board_tasks.md) | 태스크 2축 귀속·잠금 11컬럼·프로젝트 필터·링크 경계 교체(F-BOARD-17·18과 같은 표면) |
| [14_team.md](./14_team.md) | 조직 축과의 병존 관계·인수인계의 프로젝트 이관(F-TEAM-14) |
| [15_notifications.md](./15_notifications.md) | 투입·철수 알림 2종의 발화처(팀·계정 그룹) |
| [11_common.md](./11_common.md) | 사이드바 "업무" 섹션의 프로젝트 항목(F-CMN-03)·제자리 확인·쪽 나눔·모달 단일 레이어 규약(F-CMN-07) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 프로젝트 역할 × 조작 권한의 요약 뷰 |
| [08_efficiency.md](./08_efficiency.md) | **연계가 없다** — 효율 지표는 조직 축 전제이며 프로젝트별 공수·가동률은 Phase 3 잔여다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/19_projects.md](../03_requirements/19_projects.md)
- 화면 정본: [../07_screen/15_projects.md](../07_screen/15_projects.md)
- 데이터 정본: [../05_database/15_projects.md](../05_database/15_projects.md)
- API 정본: [../06_api/17_projects.md](../06_api/17_projects.md)
- 확정 의사결정: [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) D-30
