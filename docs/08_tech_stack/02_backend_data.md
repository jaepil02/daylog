# 02 백엔드·데이터 스택

> **대상**: DayLog(데이로그) — Supabase(PostgreSQL 17 · Auth · RLS · Realtime · Storage) 기반 백엔드
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 테이블·RLS·함수·RPC·Storage 수치를 2026-08-01 라이브 실측(db_facts·app_facts)으로 정합
> **원천**: .omc/handoffs/asbuilt/{db_facts,app_facts,db_verify_20260801}.md · daylog/src/lib/supabase/{client,server,service}.ts · daylog/src/app/api/**

백엔드·데이터 계층의 구성과 접근 패턴을 정한다. 테이블·제약·RLS 정책·함수의 명세 정본은 [../05_database](../05_database/README.md)이며 본 문서는 스택 관점의 구성만 담는다.

## Supabase

| 구성 | 역할 |
|------|------|
| **PostgreSQL 17.6** | 23개 테이블(+auth.users) · 컬럼 178 · enum 11종(라벨 42) · 함수 49(public 40 + private 9). 설치 확장 5종 — plpgsql · uuid-ossp · pgcrypto · pg_stat_statements · supabase_vault(전부 Supabase 기본 확장). 집계는 전부 DB에서 수행한다 |
| **Auth** | 이메일·비밀번호 인증, 초대 발급(inviteUserByEmail), 비밀번호 재설정. auth.users는 Supabase 관리 테이블이며 profiles가 1:1로 확장한다 |
| **RLS** | public **88**정책(SELECT 30 · INSERT 22 · UPDATE 21 · DELETE 15) + storage.objects **6**정책(task-files 3 · project-docs 3). 전 30테이블 활성(FORCE는 0). 기본은 소유자 본인이며 확장은 명시 정책으로만 연다 |
| **Realtime** | tasks · notifications · task_links **3종**. 구독에도 RLS가 적용되므로 권한 밖 행은 애초에 전달되지 않는다 |
| **Storage** | 정본 **1버킷** — task-files(비공개 · 10MB · 15 MIME · 60초 서명 URL). avatars 버킷은 0640에서 카탈로그 행이 삭제됐다(프로필 사진 업로드는 범위 밖). task-attachments는 코드 미사용 잔재 버킷(정책 0 · 객체 2, 스토리지 백엔드에 고아로 남음)이다 |

## 접근 모델

| 축 | 규칙 |
|----|------|
| 기본(소유) | 전 업무 데이터는 소유자 본인(user_id = auth.uid())만 읽고 쓴다. 1:1 확장 테이블은 id = auth.uid() |
| 팀장·관리자 읽기 확장 | 리딩 팀 구성원(관리자는 전사)의 **tasks · leaves · notification_settings · daily_work_schedules 4종**만 읽기 확장한다 |
| 기록 열람 | **work_logs · work_log_entries는 확장하지 않는다.** 팀원 기록의 열람은 반환 타입에 memo를 포함하지 않는 security definer 집계 함수(team_overview · member_summary · member_task_entries)만 통하며 호출 시 team_access_logs에 감사 행을 남긴다 |
| 쓰기 예외 | tasks(생성은 리더·admin, **9컬럼** 컬럼 가드) · task_links(쓰기는 리더·admin, 4정책 + task_links_guard 가드) · task_issues · task_comments(수정·삭제 정책 없음) · task_attachments · teams/team_members/categories/app_settings(admin) · profiles(본인 또는 admin) |
| 공유·전역 자원 | categories(전원 읽기·admin 쓰기) · holidays(전원 읽기·쓰기 정책 없음 — service role 전용) · app_settings(전원 읽기·admin 쓰기) · profiles(본인·같은 팀·admin 읽기) |
| 알림 | notifications는 select/update/delete 3정책뿐이다. **INSERT 정책이 없다** — 기록 경로는 private.push_notification(definer)과 service role(계정 재활성화 통지 1건)만이다 |
| 강제 위치 | 애플리케이션 코드가 아니라 **DB 계층** — RLS + private security definer 헬퍼 5종 + BEFORE 트리거 가드 **9종** |

private security definer 헬퍼 5종: led_team_ids · my_team_ids · is_admin · is_my_member · shares_team. is_my_member는 관리자면 전역 true를 반환해 관리자 ⊃ 팀장 계층을 한 곳에서 구현한다. authenticated 롤에만 실행 권한을 부여한다.

RLS 정책이 team_members를 직접 서브쿼리하면 정책 평가가 무한 재귀한다 — 역할 판정을 private 스키마 definer 헬퍼로만 수행해 재귀를 끊는다.

## 컬럼 수준 가드

RLS는 행 단위라 컬럼 권한을 표현하지 못한다. 컬럼 권한은 BEFORE UPDATE 트리거가 담당한다.

| 테이블 | 가드 대상 | 규칙 |
|--------|-----------|------|
| profiles | is_admin | 본인 UPDATE에서 변경 거부. 관리자만 변경하며 마지막 관리자 강등은 별도 가드가 거부한다 |
| tasks | difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id(**9컬럼**, 0650에서 5→9로 확대) | 팀 태스크에서 변경 주체가 그 팀 팀장·관리자가 아니면 거부한다(판정 기준은 OLD.team_id). team_id 변경은 팀장으로도 부족 — admin만 가능하다. 개인 태스크는 team_id가 NOT NULL 제약이라 애초에 존재하지 않는다 |
| tasks | parent_id | 위 9컬럼 가드와 별도로 tasks_hierarchy_guard(definer)가 자기참조·순환·3단계 초과를 차단한다 |
| **tasks** | **sort_key는 의도적으로 잠그지 않는다** | status 변경(칸반 드래그·간트 상태 변경)에 함께 실리므로 잠그면 MEMBER의 진행 상태 변경 자체가 막힌다. **MEMBER에게 남는 태스크 편집 권한은 status(+동반 sort_key) 하나뿐이다** — 0650의 설계 의도 |
| task_links | source_id · target_id | task_links_guard(definer)가 **프로젝트 경계 이탈(board.link_cross_project)** 과 순환(board.link_cycle)을 차단한다(2026-08-02 · 종전 팀 경계는 폐지). 종류(link_type) 교체는 RLS(task_links_update, 팀 리더·프로젝트 PM/PL·admin)만 걸린다 |
| task_issues | content · resolution | 해결 처리 UPDATE에서 본문 변경을 거부하고, 처리 내용은 NULL → 값 1회 기록만 허용한다 |
| work_log_entries | 건너뜀 슬롯 | 건너뜀 슬롯 항목 추가를 INSERT 시점에 거부한다. 항목 수 상한은 두지 않는다(work_log_entries_limit_guard라는 이름과 달리 상한 강제가 없다 — 0432에서 폐지된 잔재) |
| notifications | read_at·snooze_until 외 전 컬럼(**11컬럼**) | notifications_column_guard가 거부한다. 코얼레싱 upsert 시점만 트랜잭션 로컬 GUC(app.notify_writer)로 예외를 연다 |

## 데이터 접근 패턴

**Server Actions는 채택하지 않는다.** 세 경로를 성격에 맞게 나눈다.

| 경로 | 대상 | 구현 |
|------|------|------|
| 조회 | 전 화면 읽기·집계 | TanStack Query + Supabase 브라우저 클라이언트 select / 집계 함수 호출 |
| 변이(단순) | 단일 테이블 쓰기 | 브라우저 클라이언트 write. 무결성은 DB CHECK·RLS가 판정하고 클라이언트 검증은 UX 보조다 |
| 변이(원자·복합) | 여러 테이블·여러 행을 한 트랜잭션으로 바꿔야 하는 연산 | RPC — **앱 호출 19종**(아래 표) |
| 서버 전용 | LLM · 메일 · 크론 · 관리자 관리 행위 | Route Handler(Node.js 런타임) — **16본** |

## 앱 호출 RPC 29종

| RPC | security | 용도 |
|---|---|---|
| handover_user | definer | 퇴사자 업무 일괄 인수인계(단일 트랜잭션). 세션 admin 클라이언트로 호출해야 한다 |
| claim_mail_send | invoker | 메일 발송 가능 여부 원자 판정(수신 마스터·개인 상한) |
| claim_ai_usage | invoker | AI 1일 상한 원자 소모. LLM 호출 직전에 부른다 |
| complete_onboarding | **definer**(승격) | 최초 로그인 초기 확인 원자 반영 + MEMBER_ONBOARDED 알림 2축 발화. authenticated에만 EXECUTE, anon·public은 revoke |
| set_leave | invoker | 휴가 기간을 일자별 행으로 전개(멱등 upsert) |
| delete_leave | invoker | 휴가 기간 삭제 |
| add_subtask | invoker | 하위 태스크 생성(부모 team_id·담당자 상속) |
| set_task_dates | invoker | 시작·마감일을 한 UPDATE로 함께 반영 |
| move_task | invoker | fractional sort_key 재배치(이동 대상 1행만 갱신) |
| reassign_task | **definer** | 담당자 재지정 — 연결 기록 해제 후 담당자 갱신(기록 소유권은 이관하지 않음) |
| promote_issue_to_task | invoker | 이슈 → 태스크 승격(같은 팀·같은 담당자 기본값) |
| upsert_work_log | invoker | 슬롯 1개의 항목 배열을 전량 교체 — 업무기록 쓰기의 유일한 경로 |
| member_summary | **definer** | 팀원 상세 집계(효율 3축·일자별·카테고리/태스크 분포). 열람 시 team_access_logs 기록 |
| calc_efficiency | invoker | 본인 전용 효율 산출(대상 지정 인자 없음) |
| stats_category_minutes | invoker | 카테고리별 누적 분(본인 전용) |
| stats_task_minutes | invoker | 태스크별 투입 분(본인 전용) |
| team_overview | **definer** | 팀 구성원 지표 1회 조회. 구성원 수만큼 team_access_logs 기록 |
| member_task_entries | **definer** | 태스크 상세의 팀원 기록 조회(가시 팀만) |
| **task_promotion_chain** | **invoker**(0660 신설) | 이슈→태스크 승격 계보 재귀 역추적. invoker라 권한 밖 구간은 조용히 빠진다 |

**DB 호출형 함수는 19종이며 앱이 전부 호출한다** — 앱 미사용 잔재 RPC는 0640에서 6종(dashboard_today · week_grid · wbs_tree · copy_previous_slot · set_daily_schedule · my_access_history)이 삭제돼 0건이다.

## Route Handler 16본

| 경로 | 클라이언트 축 |
|------|--------------|
| /api/auth/login | 세션(anon) |
| /api/admin/invite · /invite/resend · /invite/cancel · /deactivate · /reactivate · /handover/preview | 가드=세션 · 처리=**service role** |
| /api/admin/handover | 가드=세션 · 처리=**세션**(RPC handover_user 호출) — service role로 부르면 auth.uid()가 NULL이라 함수 자체가 team.not_admin으로 거부한다 |
| /api/admin/teams | 가드=세션 · 조회=**세션**뿐(service role 미사용) — teams_select RLS가 admin 세션엔 이미 전체를 보여준다 |
| /api/admin/users | 가드=세션 · 조회=**service role**(Admin API listUsers 병행) |
| /api/summary | 세션만 |
| /api/mail/send | 판정·조회=세션 · mail_logs INSERT·전역 합산=**service role** |
| /api/cron/daily-report · /log-reminder · /sync-holidays | **service role**(Authorization: Bearer CRON_SECRET) |

전 라우트가 runtime=nodejs이며 크론 4본만 maxDuration=300이다(summary만 별도로 maxDuration=60). 공용 모듈 3개(_lib/guard.ts · respond.ts · seed.ts)는 라우트가 아니다.

## 함수 구성

| 구분 | 성격 | 합계 |
|------|------|:---:|
| public 함수 | 트리거 함수 21 + 호출형 19 | 40 |
| private 함수 | 헬퍼 5 + calc_efficiency_core 1 + notify 계열 3 | 9 |
| **합계** | | **49** |

| security definer 전수 | 47종 |
|---|---|
| public | 21종(호출형 **7** + 트리거 **14**) |
| private | 8종(private 9종 중 notify_status_label만 invoker) |

- **공개 집계 함수는 invoker가 원칙이고 예외는 명시 등재한다** — definer면 소유자 권한으로 실행돼 RLS를 우회하기 때문이다. 효율 산식만은 코어(private.calc_efficiency_core)를 definer로 두되 세션 EXECUTE를 회수하고, 타인 조회는 초입 검증·감사를 진 definer 팀 집계 함수가 전담한다.
- 0300·0310 시대에 만들어진 **트리거 전용 definer 함수 5종**(profiles_admin_guard · profiles_last_admin_guard · task_activity_log · tasks_hierarchy_guard · team_members_delete_guard)의 EXECUTE가 PUBLIC·anon에 열려 있는 상태가 발견됐다 — 최신 마이그레이션(0601·0680)의 관행은 REVOKE ALL … FROM public, anon, authenticated이나 초기 생성분에는 적용되지 않았다. 트리거 함수는 CREATE TRIGGER 시점에만 실행 권한을 검사하므로 실질 위험은 제한적이나, 노출 자체를 없애는 정리가 잔여 작업으로 남는다.
- **public.task_links_guard() 하나만** search_path가 public, pg_temp다(나머지 48개 함수는 전부 빈 문자열). 본문이 public. 스키마 한정을 쓰고 있어 실질 위험은 낮지만 프로젝트 관행에서 벗어난 유일한 함수다.

## Realtime

| 항목 | 내용 |
|------|------|
| 대상 | tasks(team_id 필터) · notifications(user_id 필터) · **task_links**(간트 선후행 의존관계) — **3채널** |
| 정책 | 구독에도 RLS가 적용된다. 단 DELETE 이벤트에는 RLS가 적용되지 않아(구 행 식별자만 전달) tasks·task_links 채널은 페이로드를 신뢰하지 않고 무효화만 수행한다 |
| 패턴 | 초기 로드는 select, 이후 증분만 구독한다. notifications 채널은 INSERT 페이로드를 신뢰해 즉시 매핑하고, UPDATE·DELETE는 무효화만 한다 |
| 구독 코어 | 채널명당 refCount(모듈 스코프 registry)로 정리하며, 채널을 처음 획득한 소비자만 postgres_changes를 바인딩한다. task_links 이벤트는 team-tasks 채널이 tasks와 함께 듣는다 |
| 범위 | work_logs·work_log_entries는 구독 대상이 아니다 — 본인만 쓰는 데이터라 실시간으로 받을 상대가 없다 |

## Storage

| 항목 | **task-files** |
|------|----------------|
| 공개 여부 | **비공개**(public = false) |
| 용량 상한 | 10MB |
| MIME 허용 | 15종(image 4 · pdf · txt · csv · md · office 6 · zip) |
| 경로 규약 | {task_id}/{uuid}_{file_name} |
| 읽기 | 경로 첫 세그먼트 태스크가 보이는 사용자. 다운로드는 수명 60초 서명 URL |
| 정책 수 | 3(SELECT·INSERT·DELETE — UPDATE 없음, 교체는 삭제 후 재업로드) |

**정본 버킷은 task-files 1종뿐이다.** avatars 버킷은 0640에서 storage.buckets 카탈로그 행이 삭제됐다(프로필 사진 업로드 기능은 구현 범위 밖). task-attachments 버킷(비공개·10MB·13 MIME·정책 0·객체 2)은 이전(reference) 프로젝트의 잔재이며 어느 마이그레이션도 만들지 않았고 코드가 참조하지 않는다 — 정책이 없어 세션 접근 경로도 없다.

## 마이그레이션

- 경로는 db_migration/이며 파일명은 NNNN_{name}.sql 4자리 번호다.
- **파일 51개가 적용 버전 58건을 구성한다**(파일명 앞 번호가 벗겨진 채 등록된 4건 포함 · 파일 없는 적용 7건(0400·0300 핫픽스, 0530 값 조정 2건, 0910·0920 시드 핫픽스, task_promotion_chain 반환컬럼명 변경) · 죽은 파일 2건(0100·0550, 0610이 제거) · 1000번은 라이브 실측 복원본).
- **적용 순서 정본은 파일명 사전순이 아니라 supabase_migrations.schema_migrations의 적용 이력이다** — 0640이 DROP한 컬럼을 0900 시드가 참조하는 등, 사전순 재생은 순서가 어긋난다.
- 스키마 변경은 마이그레이션 파일로만 하며, 적용은 **수동 절차**다(자동 CI 파이프라인 미채택). 상세는 [05_tooling_devops.md](./05_tooling_devops.md)를 따른다.
- 개별 번호·파일명·내용의 정본은 [../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)다.

## 관련 문서

- [06_decisions_rationale.md](./06_decisions_rationale.md) — 기술 선정 사유
- [01_frontend.md](./01_frontend.md) — 클라이언트 계층
- [../05_database/README.md](../05_database/README.md) — 23개 테이블·제약·RLS·함수 정본
- [../06_api/README.md](../06_api/README.md) — 조회·변이·Route Handler 명세
- [../10_security/README.md](../10_security/README.md) — RLS·팀 RBAC 보안 상세
