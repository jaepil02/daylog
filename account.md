# DayLog 계정 (2026-08-05)

> 2026-08-05 DB를 계정 포함 완전 초기화하고 아래 admin 한 개만 남겼다.
> 실제 로그인(REST password grant)으로 검증 완료 — HTTP 200 · access_token 발급 확인.
> 실행: `cd daylog && npm run dev` → http://localhost:3000

| 권한 | 표시명 | 이메일 | 비밀번호 | 소속·역할 |
|------|--------|--------|----------|-----------|
| **admin** | 관리자 | `admin@daylog.it.kr` | `ariatech123` | 소속 팀 없음 · 전역 admin |

- uid: `547fac4e-7e17-4d26-8de4-b995208b6e05`
- `is_admin = true`, 온보딩 완료(`onboarded_at`·`disclosure_ack_at` 기록) — 로그인 즉시 대시보드로 진입한다.
- 근무 기본값: `Asia/Seoul` · 09:00~18:00

## admin이 볼 수 있는 것

전 메뉴(팀·직원 관리·타임시트 포함). 계정 발급·비활성화·인수인계, 팀 생성·배정, 타임시트 확정, 카테고리·회사 정책 관리.

## 현재 데이터 상태

계정 1개와 `app_settings` 1행(컬럼 DEFAULT — 기록 창 08:30~10:30 · 기준 근무 450분 · 휴게 60분 · 등급 85/70/55)을 빼면 **모든 테이블이 비어 있다.** 팀·카테고리·업무·기록·프로젝트·산출물·알림·공휴일 전부 0행이고, 스토리지 객체도 없다(버킷 `project-docs`·`task-files`는 유지).

> ⚠️ `work_log_entries.category_id`가 NOT NULL인데 `categories`가 0행이라, **업무 기록을 남기려면 admin이 카테고리를 먼저 만들어야 한다**(카테고리 쓰기는 admin 전용).

## 확인 못 하는 것 (환경 변수 필요)

`daylog/.env.local`에 비밀 키가 비어 있어 **AI 요약 생성·메일 발송·계정 발급(초대 메일)** 은 동작하지 않는다. LLM·SMTP 키와 Supabase 대시보드의 `SUPABASE_SERVICE_ROLE_KEY`를 넣으면 활성화된다. 비밀번호 재설정 메일은 Supabase Auth Redirect URLs에 `http://localhost:3000/reset-password` 등록이 필요하다.
