# 06 기술 선정 사유

> **대상**: DayLog(데이로그) — 카테고리별 기술 결정 근거
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 간트 자체 구현 → DHTMLX(@dhx/trial-gantt) 전환 사유 등재
> **원천**: [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)(제품 의사결정 D-01~D-23) · .omc/handoffs/asbuilt/{app_facts,db_facts,component_facts}.md

각 기술 결정의 근거를 카테고리별로 기록한다. 제품 차원의 의사결정 원문은 [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)에, 기술결정 번호(ADR)는 [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md)에 둔다.

## 프레임워크

| 결정 | 근거 |
|------|------|
| Next.js 16.2 채택 | App Router의 서버 컴포넌트·Route Handlers로 클라이언트와 서버 전용 경로를 한 저장소에서 다룬다. Vercel 배포와 크론·환경변수·프리뷰가 통합된다 |
| React Compiler 활성화(reactCompiler: true) | 수동 메모이제이션 없이 재렌더를 줄인다. next.config.ts의 유일한 커스터마이즈 항목이다 |
| 하이브리드 데이터 접근 — Server Actions 미채택 | 조회·변이·서버 전용은 성격이 다르다. 조회는 캐시 전략이, 변이는 RLS 신뢰가, 서버 전용은 시크릿 격리가 핵심인데 Server Actions는 그 경계를 흐린다 |
| UI 컴포넌트 라이브러리 미채택 | 팝업 중첩 금지·단일 레이어 원칙을 지키려면 오버레이 스택을 직접 통제해야 한다. Tailwind 유틸리티 + 자체 컴포넌트 + material-symbols로 구성한다 |
| 폰트 셀프호스팅(@fontsource-variable) | next/font/google이 빌드 시 구글 폰트 네트워크 요청에 실패하면서 배포가 막힌 이력이 있어, 셀프호스팅 패키지로 전환해 빌드를 네트워크 의존에서 분리했다 |

## 데이터베이스·인증

| 결정 | 근거 |
|------|------|
| Supabase 채택 | PostgreSQL·Auth·RLS·Realtime·Storage를 단일 서비스로 제공한다. "기본 소유자 격리 + 팀 예외" 모델을 RLS 정책과 security definer 헬퍼만으로 표현한다(D-02) |
| RLS를 처음부터 활성화 | 나중에 켜면 이미 작성된 모든 쿼리가 정책 소급 작성 대상이 된다. 전 30테이블이 활성 상태다 |
| 판정을 DB 계층에 둔다 | 애플리케이션 코드에 권한 분기를 두면 새 화면·새 쿼리마다 같은 분기를 다시 써야 한다. RLS + private definer 헬퍼 12종 + BEFORE 트리거 가드 14종으로 진입 경로와 무관하게 같은 판정을 적용한다 |
| 역할 판정을 private definer 헬퍼로 격리 | RLS 정책이 team_members를 직접 서브쿼리하면 무한 재귀에 빠진다. led_team_ids·my_team_ids·is_admin·is_my_member·shares_team 5종은 팀 멤버십만 반환하는 최소 권한 definer이며 authenticated에만 EXECUTE를 준다(D-02) |
| 효율 산식은 함수 3계층 | 코어를 invoker 하나로 두면 타인 조회가 거부가 아니라 성분 0을 반환해 조용히 틀린 값이 그려진다. private.calc_efficiency_core(definer·세션 EXECUTE 없음) 하나가 유일 정의처이고, 공개 표면은 대상 인자가 없는 본인 전용 definer 래퍼(calc_efficiency)와 초입 검증·감사를 진 definer 팀 집계(team_overview·member_summary)뿐이다 |
| 팀 조회만 definer 예외 | 팀장에게 팀원 집계를 보여주려면 소유자 RLS를 넘어야 한다. **반환 타입에 memo를 넣지 않아** 구조적으로 메모가 나올 수 없게 한다(D-04) |
| 슬롯 UNIQUE + upsert | (user_id, logged_at) UNIQUE와 ON CONFLICT upsert로 동시 저장 시 중복 행 생성을 DB 계층에서 원천 차단한다(D-07) |
| UTC timestamptz 단일 저장 | 절대 시각이 불변이면 시간대를 바꿔도 과거 기록이 밀리지 않는다(D-09). 기록별 시간대를 함께 저장하는 대안은 같은 날의 슬롯이 서로 다른 기준을 갖게 한다 |
| tasks.sort_key fractional ordering | 정수 인덱스는 카드 이동 시 뒤 카드를 전부 갱신한다. numeric 중간값을 쓰면 이동 대상 1행만 갱신한다 |
| WBS 계층 코드를 컬럼으로 저장하지 않는다 | 1.2.3 형식 코드를 저장하면 트리 순서가 바뀔 때마다 하위 전체를 갱신해야 한다. 조회 시 재귀 CTE로 계산하면 갱신 대상이 이동한 행 하나로 남는다 |
| tasks.team_id NOT NULL(0040) | 개인 태스크(team_id NULL)를 완전히 폐지해 효율 성분 입력이 항상 팀 컨텍스트(팀장·관리자 컬럼 가드)를 거치게 한다(D-16) |

## 팀·권한

| 결정 | 근거 |
|------|------|
| 하이브리드 역할 부여 | 팀 축(team_members.role)만 쓰면 전사 관리자를 특정 팀에 억지로 넣어야 하고, 전역 축(profiles)만 쓰면 "A팀 팀장·B팀 팀원"을 표현할 수 없다(D-02) |
| 컬럼 가드 트리거 | RLS는 행 단위라 "이 컬럼만 팀장이 바꿀 수 있다"를 표현하지 못한다. tasks의 담당자·난이도·팀·시작일·마감일·우선순위·제목·설명·상위태스크 **9컬럼**(0650에서 5→9로 확대)을 BEFORE UPDATE 트리거가 막는다(D-15). sort_key는 의도적으로 잠그지 않아 MEMBER에게 상태(+정렬) 변경만은 남긴다 |
| 담당자 = tasks.user_id 유지 | 별도 담당자 컬럼을 신설하면 기록–태스크 복합 FK·투입 시간 집계·효율 산식·칸반 조회가 전부 재작업된다 |
| 담당자 재지정을 RPC로 강제 | reassign_task가 기록 연결 해제와 담당자 변경을 한 트랜잭션으로 처리하되 **기록 소유권은 이전하지 않는다** |
| 태스크 생성·삭제를 팀장·관리자로 제한 | 팀원의 자유 생성·삭제를 유지하면 팀장의 계획 통제가 사후 승인으로 밀린다. 대신 댓글·첨부로 협업 표면을 신설해 팀원이 참여할 통로를 남긴다(D-14) |
| 타임시트를 확정 스냅샷에서 온디맨드 조회로 전환 | 확정·재확정·불변 컬럼 가드는 운영 복잡도에 비해 실사용 가치가 낮았다. member_summary를 그대로 재사용하는 순수 조회로 단순화했다(D-23) |

## 계획 뷰

| 결정 | 근거 |
|------|------|
| 간트·WBS = tasks 단일 정본의 뷰 | 칸반·간트·WBS가 같은 행을 다르게 그리므로 탭 간 동기화 로직이 필요 없다 |
| **간트를 자체 CSS grid 구현에서 DHTMLX Gantt(@dhx/trial-gantt)로 교체**(2026-07-31) | 자체 구현은 바 배치·오늘선·진행률까지만 감당했고 **선후행 링크(의존관계)·언두/리두·묶은 행 인라인 편집·리소스 부하 히스토그램**을 새로 만들려면 사실상 간트 엔진을 처음부터 다시 짜야 했다. 검증된 상용 엔진으로 교체해 이 네 기능을 한 번에 확보했다 |
| DHTMLX를 **평가판(trial) 패키지**로 우선 도입 | 상용 라이선스 계약 전에 기능·통합 가능성을 검증해야 했다. daylog/.npmrc가 @dhx 스코프만 DHTMLX 사설 레지스트리로 돌리게 해 인증 없이 평가판을 받고, 나머지 패키지는 기본 npmjs를 그대로 쓴다. **trial 패키지를 그대로 배포에 쓰고 있다는 사실은 그대로 남긴다** — 상용 전환 시 @dhx/gantt로 교체하고 스코프 인증을 거쳐야 한다 |
| WBS는 자체 트리 테이블을 유지 | 간트와 달리 WBS는 들여쓰기·인라인 편집·롤업 표시만 필요해 자체 구현으로도 충분했다. 외부 라이브러리 교체 대상이 아니다 |
| 간트 편집 권한을 canEdit = isLeader(전역 최고 역할 축)로 단일화 | tasks_column_guard가 start_date·due_at을 리더 전용으로 잠그고 task_links 쓰기 정책도 같은 축이라, 팀원에게 드래그를 열어 두면 손을 뗄 때마다 team.field_locked 토스트만 뜬다. 클라이언트 단계에서 아예 잡히지 않게 했다 |
| /board 3탭 허브(칸반·간트·WBS) | 할 일(BOARD-TODO) 탭은 칸반과 기능이 중복돼 폐지했다(D-20). 별도 생성 페이지도 두지 않고 모달로 흡수한다 |

## LLM

| 결정 | 근거 |
|------|------|
| ai SDK + @ai-sdk/anthropic 채택 | 구조화 출력을 네이티브 지원해 JSON 파싱 금지 요건을 자연스럽게 충족하고, 요약 품질이 판단 기준이라 Opus 등급을 쓴다. 어댑터만 교체하면 되도록 호출부를 ai SDK 한 겹 뒤에 둔다 |
| 모델명을 env 정본으로 | 프로바이더의 모델 수명주기가 프로젝트 문서 갱신 주기보다 짧다. GA_FALLBACK_MODEL은 폴백 안전망이지 정본이 아니다 |
| 캐시를 기간 키로 고정 | (user_id, period_start, period_end) UNIQUE 하나로 재조회 시 LLM 미호출을 보장한다 |
| 1일 상한을 서버에서 원자 강제 | claim_ai_usage가 LLM 호출 직전에 상한을 소모한다. 클라이언트 버튼 비활성화는 우회 가능하다 |

## 메일

| 결정 | 근거 |
|------|------|
| nodemailer + 네이버 SMTP | 별도 비용·가입 없이 사내 계정으로 발송한다 |
| Node.js 런타임 고정 | Edge 런타임은 SMTP가 쓰는 소켓·TLS 계층을 지원하지 않는다 |
| 발송 await 필수 | 서버리스 함수는 응답 반환 시 실행을 끝낸다. await 없이 보내면 메일이 오류 없이 사라진다 |
| 수신자 본인 고정 | 임의 수신자 지정은 그 자체가 남용 경로다. 서버가 인증 정보에서 직접 읽는다 |
| 합산 상한 + 개인 상한 이원화 | 합산 상한은 공유 SMTP 계정을, 개인 상한은 개인의 반복 요청을 막는다 |
| 메일에서 LLM 재호출 금지 | 발송량만큼 LLM 상한이 소모되면 사용자가 쓰지도 않은 요약에 한도를 뺏긴다 |
| 알림 도메인과 분리 유지 | 메일 병행(알림 kind → 메일 발송)은 아직 구현하지 않는다 — 알림은 인앱 단일 채널로 남긴다(D-17) |

## 효율 지표

| 결정 | 근거 |
|------|------|
| **성과 중심 3축(v6, 0630)** | 기록 충실도(log_rate)에만 큰 배점을 주면 "기록 성실도 = 인사고과"가 되어 등급이 왜곡된다(D-11). v6는 log_rate(가중 30) · due_rate(가중 45, 납기 준수율·난이도 가중) · difficulty_rate(가중 25, 이행 난이도 비중) 3축으로 재편했다 |
| A/B/C/D 절대평가 | 상대평가는 소규모 팀에서 무의미하고 타인의 데이터를 간접 노출한다. 컷오프를 app_settings에 두어 정책 변경에 배포가 필요 없다 |
| NULL 성분 재정규화 | 자료가 없는 성분을 0으로 채우면 그 자체가 감점이 된다. 가능한 재정규화 분모는 {100, 55, 30} 3종뿐이다 |
| 표본 부족 게이트 | 기간 내 기록 슬롯이 4 미만이면 점수를 내지 않고 안내를 표시한다 |
| **productivity_weight·제한시간 축 폐지(0630·0631)** | 카테고리별 생산성 가중치와 태스크 제한시간(estimated_minutes)을 없애고 마감을 시간 단위(due_at)로 전환했다. calc_efficiency_core의 categories 조인도 이때 삭제됐다 — 가중치가 그 조인의 유일한 목적이었다. **점유 분(occupied_minutes)·동시 진행도(concurrency)는 표시 축으로 v5부터 불변 유지**한다 |
| 분모 단일 정본 | 여러 소비처가 각자 분모를 정의하면 같은 날의 기록률이 화면마다 다르게 나온다. private.calc_efficiency_core가 정의처이며 크론 경로(세션 없음)만 daylog/src/lib/work-slots.ts가 같은 규칙을 복제한다 |

## 알림

| 결정 | 근거 |
|------|------|
| 인앱 단일 채널 + definer 단일 진입점(push_notification) | 기록 경로를 하나로 모으면 코얼레싱·억제 가드(자기 행위·비활성 수신자)를 한곳에서 강제할 수 있다(D-17). notifications는 INSERT RLS 정책 자체를 두지 않는다 |
| 코얼레싱을 부분 UNIQUE + ON CONFLICT로 구현 | (user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL 인덱스 하나로 "미읽음 동안은 누적, 읽으면 다음은 새 알림"을 표현한다 |
| 스누즈를 서버 영속 단일 축으로 통일 | notification_settings.snooze_minutes(전역 지속시간 설정)를 읽는 코드가 0곳이었다 — 빠른 기록 자동 루프가 이미 폐지된 뒤라 유일한 잠재 소비처가 사라졌다. notifications.snooze_until 하나로 통일하고 DB 컬럼은 하위 호환으로만 남긴다(D-18) |
| 재부상을 조회 시점 필터로 구현(폴링·pg_cron 없음) | 스누즈 만료는 클라이언트가 재조회할 때만 반영한다. 서버 발화형 재부상(크론)은 이번 범위에서 제외했다 — 잔여 항목이다 |
| leaves 알림을 statement 트리거로 구현 | 휴가 기간 등록이 generate_series upsert로 여러 행을 만드는데, row 트리거를 쓰면 기간만큼 알림이 쏟아진다. statement 트리거 + transition table로 등록 1건당 리더별 1행으로 집약한다 |

## 관련 문서

- [../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md) — 제품 의사결정 D-01~D-23 원문
- [../04_architecture/09_decision_records.md](../04_architecture/09_decision_records.md) — 기술결정 ADR
- [01_frontend.md](./01_frontend.md) · [02_backend_data.md](./02_backend_data.md) · [03_llm.md](./03_llm.md) · [04_mail.md](./04_mail.md) · [05_tooling_devops.md](./05_tooling_devops.md) — 계층별 스택
