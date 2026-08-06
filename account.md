# DayLog 계정 (2026-08-06)

> 2026-08-06 **시스템 관리자(sys_admin) 축이 신설**되면서 계정이 하나 늘었다(1040 마이그레이션).
> 실제 로그인으로 검증 완료 — 두 계정 모두 온보딩을 건너뛰고 대시보드로 진입한다.
> 실행: `cd daylog && npm run dev` → http://localhost:3000

| 권한 | 표시명 | 이메일 | 비밀번호 | 소속·역할 |
|------|--------|--------|----------|-----------|
| **sys_admin** | 시스템 관리자 | `sys_admin@daylog.it.kr` | `ariatech123` | 소속 팀 없음 · 전역 sys_admin |
| **admin** | 관리자 | `admin@daylog.it.kr` | `ariatech123` | 소속 팀 없음 · 전역 admin |

- admin uid: `547fac4e-7e17-4d26-8de4-b995208b6e05` (`is_admin = true` · `is_sys_admin = false`)
- sys_admin uid: `b7c1f0e2-3a4d-4c5b-9e8f-1a2b3c4d5e6f` (`is_admin = false` · `is_sys_admin = true`)
- 둘 다 온보딩 완료(`onboarded_at`·`disclosure_ack_at` 기록), 근무 기본값 `Asia/Seoul` · 09:00~18:00

> ⚠️ **두 축은 상호배타다**(DB CHECK `profiles_admin_axes_exclusive_chk`). 한 계정이 admin이면서 sys_admin일 수 없다 — 2026-08-05까지 admin 계정이 겸하던 sys_admin 권한은 0840에서 회수됐다.

## 권한 계층

**sys_admin → admin 계정 발급 → admin이 팀장·팀원 발급.** 각 단계는 자기보다 아래만 만든다.

| | sys_admin | admin |
|---|---|---|
| 계정 발급 | **admin 계정**(관리자 관리 화면) | 팀장·팀원(직원 관리 화면) |
| 버그리포트 | **전체 열람 · 상태 전이 · 해결내역 작성** | 본인 것만(일반 사용자와 동일) |
| 팀·프로젝트·카테고리·정책·타임시트 | 없음 | 전부 |
| 전용 화면 | `/admin/managers`(관리자 관리) | `/admin/users`(직원 관리) · `/timesheet` |

서로의 전용 화면에는 URL로 직접 들어가도 대시보드로 되돌려진다(2026-08-06 실측). sys_admin은 조직 축에서 일반 구성원이라 **팀장·팀원으로 배정될 수 있고**, 배정되면 그 팀 역할대로 동작한다(admin처럼 전역 역할로 승격되지 않는다).

## admin이 볼 수 있는 것

팀·직원 관리·타임시트 포함(**관리자 관리 메뉴는 보이지 않는다**). 계정 발급·비활성화·인수인계, 팀 생성·배정, 타임시트 확정, 카테고리·회사 정책 관리.

## 현재 데이터 상태

2026-08-06 라이브 실측 — 2026-08-05 초기화 이후 운영 데이터가 들어왔다.

| 테이블 | 행 수 | 비고 |
|---|---:|---|
| profiles | **4** | sys_admin · admin · 김현진 · 이재필 |
| teams / team_members | 1 / 3 | Test-PLM(관리자 LEADER · 김현진·이재필 MEMBER) |
| projects / project_members | 1 / 3 | P26-001 Test-PLM |
| tasks | 2 | 김현진·이재필에게 1건씩 |
| work_logs | 15 | |
| categories | 1 | |
| bug_reports | **0** | 검증 데이터는 전부 정리했다 |
| notifications | 8 | 버그리포트 알림은 정리 완료 |
| storage.objects | 0 | 버킷 `project-docs`·`task-files`·**`bug-files`** 유지 |

> ⚠️ `work_log_entries.category_id`가 NOT NULL이므로 업무 기록에는 카테고리가 필요하다(카테고리 쓰기는 admin 전용).

## 확인 못 하는 것 (환경 변수 필요)

`daylog/.env.local`에 비밀 키가 비어 있어 **AI 요약 생성·메일 발송·계정 발급(초대 메일)** 은 동작하지 않는다. LLM·SMTP 키와 Supabase 대시보드의 `SUPABASE_SERVICE_ROLE_KEY`를 넣으면 활성화된다. 비밀번호 재설정 메일은 Supabase Auth Redirect URLs에 `http://localhost:3000/reset-password` 등록이 필요하다.
