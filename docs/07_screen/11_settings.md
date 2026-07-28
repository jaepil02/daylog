# 11. 설정 (SET·MAIL)

> **대상**: SET-MAIN(+ 메일 리포트 섹션)
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/settings/page.tsx · components/settings/* (.omc/handoffs/asbuilt/app_facts.md §1.9·§1.10 · screen_facts.md §2.17)

---

## SET-MAIN — 설정

| 항목 | 내용 |
|------|------|
| 화면코드 | SET-MAIN |
| 라우트 | /settings |
| 접근권한 | 비인증 차단→/login / 팀원·팀장·관리자 전원 허용. 카테고리·회사 정책 섹션은 관리자만 노출 |
| 우선순위 | P0 |

**목적**: 프로필·알림·메일 리포트·열람 범위 고지를 전원이, 카테고리·회사 정책을 관리자가 편집한다.

**진입경로**: 네비 하단 "설정"(전원 상시 노출).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 설정 화면 진입·2단 배치·목차 추종 | 좌측 섹션 목차(6종) + 우측 폼 2단, 폼만 스크롤 소유. 목차 클릭 시 데스크톱은 앵커 smooth 스크롤, 상단을 막 지난 섹션을 활성 강조(aria-current) | F-SET-01 |
| 모바일 섹션 탭 전환 | 768px 미만은 목차가 상단 탭이 되고 **한 번에 한 섹션만** 렌더, 활성 섹션이 사라지면 첫 섹션으로 복귀 | F-SET-01 |
| 프로필 저장 | 표시명(1~30자)·시간대(13종)·근무 시작/종료를 저장 버튼으로 커밋. 이메일 필드는 읽기전용 | F-SET-02 |
| 근무시간 30분 격자·순서 검증 | validateWorkTime이 빈값→30분 격자 이탈→종료≤시작 순서로 차단(온보딩·팀 다이얼로그와 함수·문안 공유) | F-SET-02 |
| 슬롯 리마인더 알림 설정 | 사용 On/Off(즉시 저장)·주기 30/60분 세그먼티드·제외 시간대 추가/삭제(30분 step)·주말 제외 토글(알림 Off면 전 하위 비활성)·브라우저 테스트 발송(Notification API, 서버 발송 아님). **전역 스누즈 시간 입력은 없다** | F-SET-03 |
| 카테고리 관리(admin) | sort_order 오름차순 목록, 순서 위/아래 스왑(전체 id 재인덱싱), 이름 인라인 편집(1~20자, Enter/체크 저장·Esc/X 취소), 색상 변경(500ms 디바운스 커밋), 추가(팔레트 8색 순환), 보관(soft delete — DELETE 정책 자체가 없어 삭제 경로 부재) | F-SET-04 |
| 카테고리 생산성 가중치 편집(admin) | 행마다 number 입력(min0/max1/step0.05), **blur 또는 Enter에서만 커밋**, Esc는 원값 복원. 0~1 밖이면 토스트 후 복원, 소수 2자리 정규화 후 같은 값이면 미저장(서버도 Math.round(w×100)/100로 이중 정규화) | F-SET-05 |
| 열람 범위 고지 상시 노출 | 팀 리더·관리자가 볼 수 있는 범위 6종과 열람 불가 3항목을 카드로 상시 표시. **닫기·접기 컨트롤이 없다**(온보딩과 문안 모듈 공유) | F-SET-06 |
| 회사 근무 정책 편집(admin) | 출근 창 시작/종료(time)·기준 근무 시간(1~1440분)·휴게(0~480분)를 저장 버튼으로 커밋. "= N시간 M분" 환산 보조 텍스트, 변경은 소급되지 않음 | F-SET-07 |
| 회사 정책 검증·권한 오류 안내 | 클라이언트 순차 검사 + role="alert". 서버: 42501→settings.admin_only(403), 23514→settings.invalid_work_schedule(422) | F-SET-07 |
| 관리자 전용 섹션 게이트·로딩 스켈레톤 | useIsAdmin()===true일 때만 카테고리·회사정책 섹션 노출(로딩 중 null엔 숨김 유지, 깜빡임 방지). 섹션별 전용 스켈레톤 | F-SET-08 |

**주요 UI 요소**(섹션 순서대로): ① 프로필 ② 알림 ③ 메일 리포트(아래 절 참조) ④ 열람 범위 고지 ⑤ 카테고리(admin) ⑥ 회사 정책(admin).

**레이아웃·스크롤·모바일**: 좌측 목차(고정폭 208px)+우측 폼(flex:1;overflow-y:auto) 2단, 스크롤 소유자는 폼 영역 하나뿐. **폭 상한(max-width) 없음**(코드 주석 "구 mx-auto max-w-3xl 좁힘은 제거했다", CSS 전체에 max-width 선언 없음 — 잔여 폭 전면 사용 원칙 준수 확인). 768px 미만은 목차가 상단 탭으로 접히고 한 번에 한 섹션. 카테고리 행 480px 미만에서 가중치 열 라벨만 숨김(입력창·aria-label 유지). 프로필/회사정책 폼 2열→1열.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 섹션별 Skeleton |
| 빈 상태 | 카테고리 0개 EmptyState, 알림 제외시간대 0개/메일이력 0건 안내문구 |
| 에러 | toast.apiError 패턴 |
| 권한거부 | admin 섹션은 에러가 아니라 **비노출**(목차·본문 둘 다 렌더 안 함 — "오류 표시가 아니다" 코드 주석) |

**데이터 연동**

- useProfile→updateProfile → **profiles**. useCategories→createCategory/updateCategory/archiveCategory/reorderCategories → **categories**. useNotificationSettings→updateNotificationSettings → **notification_settings**. useAppSettings→updateAppSettings → **app_settings**(id=1 단일 행).

**담은 기능ID**: F-SET-01 · F-SET-02 · F-SET-03 · F-SET-04 · F-SET-05 · F-SET-06 · F-SET-07 · F-SET-08

**비고**: **⚠ 실측 정정** — 코드 주석(page.tsx·DisclosureContent.tsx)이 여전히 "설정 화면의 '내 타임시트' 섹션"을 언급하지만, SettingsLayout.tsx의 SECTIONS 배열에는 해당 섹션이 **없다**(2026-07-28 커밋 b5377a8로 완전 제거된 stale 주석). **미구현 확인** — 계정 섹션(비밀번호 변경)과 열람 이력 표는 컴포넌트가 없어 SECTIONS 배열에 없다(U-13, [01_overview/05_priorities_roadmap.md](../01_overview/05_priorities_roadmap.md) 잔여 작업 참조). CategorySection.tsx 컴포넌트 내부에는 admin 게이트가 없다(U-6) — CompanyPolicySection.tsx와 달리 SettingsLayout.tsx §87 필터에만 의존한다(최종 강제는 RLS라 실질 위험은 없음).

---

### SET-MAIN 내 섹션 — 메일 리포트

**노출 위치**: SET-MAIN 3번째 섹션(전원, admin 게이트 없음).

**기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 메일 수신 마스터 토글 | **끄면 하위 2개(일일 리포트·미기록 리마인더)도 서버에서 강제로 함께 꺼진다.** 하위 토글은 숨기지 않고 비활성으로 남겨 이유를 보이게 함 | F-MAIL-01 |
| 일일 리포트 · 미기록 리마인더 토글 | 매일 정해진 시각 자동 발송 여부(크론 daily-report·log-reminder 소비). 마스터 꺼짐 시 disabled | F-MAIL-01 |
| 지금 보내기(즉시 발송) | POST /api/mail/send → 성공 시 토스트+이력·상한 갱신. 마스터 꺼짐 또는 상한 도달 시 버튼 disabled | F-MAIL-02 |
| 오늘 발송 상한 표시 | "오늘 n/5회"(MAIL_DAILY_QUOTA=5, kind='ON_DEMAND'+사용자 tz 기준 sent_on 일자 카운트), 도달 시 에러색, 수신 꺼짐 시 "메일 수신을 켜면 발송할 수 있습니다." | F-MAIL-03 |
| 발송 차단 4종 | claim_mail_send RPC 원자 판정 — 수신 꺼짐(mail.disabled/409)·개인 상한(mail.daily_quota_exceeded/429)·전역 500건/일 상한(429, service role 집계·KST 자정 고정 창)·오늘 기록 0건(mail.empty_period/409, 빈 리포트 미발송·상한 미소모) | F-MAIL-03 |
| 최근 발송 이력 5건 | 발송 **일자**(시각 축 없음)·수신자·종류 배지(정기/수동/리마인더)·성공/실패 배지, 정렬 sent_on desc, created_at desc | F-MAIL-04 |
| 발송 실패 처리 | SMTP 실패 시 mail_logs에 success:false+오류(500자 절단) 기록 후 mail.send_failed(502)→이력 화면에 "실패" 배지 | F-MAIL-05 |
| 리포트 내용 구성 | 오늘 기록·카테고리·태스크·휴가·공휴일·일별 근무 스케줄(없으면 프로필 폴백)로 계산, 기록률 분모는 제외 시간대·주말 제외·공휴일·휴가 반영. 수신 주소는 user.email 고정(화면에서 편집 불가) | F-MAIL-06(서버) |

**주요 UI 요소**: 마스터 스위치, 하위 토글 2종, "지금 보내기" 버튼, 상한 표기, 최근 발송 이력 표(5건).

**상태·에러**: 위 4종 차단 코드는 토스트에 "메시지 (코드)"로 표시. 이력 INSERT는 service role 전용.

**데이터 연동**: useMailSettings/useMailLogs/useMailQuota→updateMailSettings/sendMailNow(Route Handler **POST /api/mail/send**) → **mail_settings**·**mail_logs**.

**비고**: **⚠ 실측 불일치(U-12)** — 화면은 최근 5건만 표시하지만 useMailLogs()는 서버 limit 없이 전체 이력을 가져와 화면에서 5건만 slice한다(전량 조회 후 클라이언트 절단).
