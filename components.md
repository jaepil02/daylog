# 컴포넌트 인벤토리 (components.md)

DayLog 프런트엔드(daylog/src)의 컴포넌트 목록과 실제 사용처를 정리한 문서다.
전체 .ts/.tsx import 그래프를 전수 스캔해 역인덱스를 만든 결과이며, 추정이 아니라 실측이다.

- 기준 시점: 2026-07-29 (develop 브랜치)
- 스캔 대상: daylog/src 하위의 모든 .ts / .tsx — @/ alias와 상대경로 import를 모두 해석
- 경로 표기: 모두 daylog/src 기준 상대경로

## 0. 전체 통계

| 항목 | 수량 |
|---|---|
| components/ 아래 컴포넌트 파일 (.tsx) | 99 |
| components/ 아래 순수 로직 모듈 (.ts) | 15 |
| 동거 CSS 파일 (components 하위의 모든 .css) | 73 |
| 도메인 디렉터리 수 | 20 |
| 미사용(dead) 컴포넌트 | 1 (ui/LinkButton) |

구조는 **공통 UI 프리미티브(ui/) → 도메인 컴포넌트 → App Router 페이지** 3계층이다.
각 컴포넌트는 같은 디렉터리에 동명의 .css를 두는 규칙을 따른다.

---

## 1. 공통 UI 프리미티브 — components/ui/

디자인 시스템 계층. 도메인 컴포넌트 대부분이 여기에 의존한다.
"사용처"는 이 파일을 import하는 파일 수다.

| 컴포넌트 | 내보내는 심볼 | 사용처 | 주요 사용 맥락 |
|---|---|---|---|
| Icon | Icon | 60 | 사실상 전 화면. Badge·Button·Chip·Dialog 등 ui 프리미티브 내부에서도 재사용 |
| Button | ButtonVariant, Button | 41 | 전 화면. 내부에서 Spinner로 로딩 표시 |
| Toast | ToastAction, ToastProvider, useToast | 30 | app/layout.tsx에서 ToastProvider 마운트, 나머지 29곳은 useToast 소비 |
| Skeleton | Skeleton | 29 | 모든 로딩 상태 |
| TextField | TextField, TextArea | 26 | 폼 전반 |
| IconButton | IconButton | 22 | 툴바·헤더·행 액션 |
| EmptyState | EmptyState | 21 | 모든 빈 목록 |
| Card | Card | 17 | 대시보드·효율·설정·인증·요약 |
| Badge | Badge | 16 | 상태·우선순위·읽음 표시 |
| Dialog | Dialog | 13 | 모든 팝업의 베이스 |
| Select | Select | 12 | 담당자·팀·카테고리·기간 선택 |
| Chip | Chip | 8 | 필터·태그 |
| Spinner | Spinner | 8 | 페이지 전환, Button 내부 |
| CategoryDot | CategoryDot | 6 | 카테고리 색상 표시 |
| ProgressBar | ProgressBar | 4 | 기록률·효율 분해·퀵기록 |
| SegmentedButton | SegmentOption, SegmentedButton | 4 | 효율 기간, 간트 프리셋, 타임테이블 뷰 전환, 알림 설정 |
| Tabs | TabItem, Tabs | 4 | 요약·태스크 상세·알림·멤버 드릴다운 |
| Menu | MenuItem, Menu | 3 | 관리자 목록, 보드 카드, 알림 행 |
| Switch | Switch | 3 | 관리자 다이얼로그, 메일·알림 설정 |
| StarRating | StarRating | 1 | board/TaskDetailView 난이도 표시 전용(읽기 전용, 0.5 단위) |
| DateNavigator | DateNavigator | 1 | timetable/TimetableView |
| LinkButton | LinkButton | **0** | **미사용.** ButtonVariant 타입만 Button.tsx에서 가져다 쓰는 단방향 의존 |

---

## 2. 레이아웃 — components/layout/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| AppShell | AppShell | app/(app)/layout.tsx — 앱 전체 껍데기 |
| Sidebar | NAV_SECTIONS, NAV_ITEMS, NOTIFICATIONS_HREF, isNavActive, isNavVisible, useNavRole, visibleNavItems, NavUnreadBadge, Sidebar | AppShell(데스크톱 렌더), NavDrawer(내비 정의·권한 필터·미읽음 배지 재사용) |
| NavDrawer | NavDrawer | AppShell — 모바일 서랍 |
| PageHeader | PageHeader | **10곳**: 보드 layout, 대시보드, 효율, 설정, 요약 페이지 + AdminUsersView, NotificationsView, TeamView, TimesheetView, TimetableView |

내비게이션 정의(NAV_SECTIONS, useNavRole)를 Sidebar.tsx가 소유하고 NavDrawer가 가져다 쓰는 구조다.

---

## 3. 인증 — components/auth/

라우트와 1:1로 대응한다.

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| AuthForm | AuthForm | app/login/page.tsx |
| ForgotPassword | ForgotPassword | app/forgot-password/page.tsx |
| ResetPassword | ResetPassword | app/reset-password/page.tsx |
| InviteAccept | InviteAccept | app/invite/page.tsx |
| OnboardingWizard | OnboardingWizard | app/onboarding/page.tsx |
| useAuthGuard.ts | useAuthGuard, safeInternalPath | app/onboarding/page.tsx, auth/AuthForm |

---

## 4. 보드 — components/board/

app/(app)/board/(views)/layout.tsx가 허브 역할을 해서 탭·필터·다이얼로그를 한곳에 마운트하고,
그 아래 세 뷰 페이지가 각각 칸반 / 간트 / WBS를 렌더한다.

### 4.1 공통·칸반

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| BoardView | BoardView | app/(app)/board/(views)/page.tsx — 칸반 뷰 |
| BoardTabs | BoardTabs | 보드 layout.tsx |
| BoardHubFilter | BoardHubState, BoardHubProvider, useBoardHub, BoardAssigneeFilter | 보드 layout.tsx(Provider + 담당자 필터), BoardView·GanttView·WbsView(useBoardHub 구독) |
| TaskCreateDialog | TaskCreateDialog | 보드 layout.tsx |
| TaskDetailView | TaskDetailDialog | 보드 layout.tsx |
| BoardColumn | BoardColumn | BoardView |
| BoardCard | BoardCardProps, BoardCardContent, SortableBoardCard | BoardColumn(SortableBoardCard), BoardView(드래그 오버레이용 BoardCardContent) |
| TaskIssueSection | TaskIssueSection | TaskDetailView |
| DifficultyStars | DifficultyStars | TaskCreateDialog, TaskDetailView, wbs/WbsRow — 편집용 정수 별점 (읽기 전용 ui/StarRating과 의도적으로 분리) |
| DueAtField | DueAtFieldProps, DueAtField | TaskCreateDialog, TaskDetailView |
| SectionPager | PagedResult, usePaged, SectionPager | **6곳**: TaskDetailView, TaskIssueSection, attachments/AttachmentSection, comments/CommentSection, team/MemberDrilldown, team/MetricDialog |
| task-format.ts | PRIORITY_BADGE_VARIANT, DueState, dueState, formatHoursShort, formatTimestampKo | BoardCard, TaskDetailView, TaskIssueSection, attachments/AttachmentSection, team/MetricDialog |
| useTaskCreateTeams.ts | TaskCreateTeams, useTaskCreateTeams | 보드 layout.tsx, BoardView, TaskCreateDialog, timetable/SlotEditDialog |

### 4.2 간트 — components/board/gantt/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| GanttView | GanttView | app/(app)/board/(views)/gantt/page.tsx |
| GanttToolbar | GanttToolbar | GanttView |
| GanttGrid | GanttGrid | GanttView |
| GanttHeader | GanttHeader | GanttGrid |
| GanttRow | GanttRow | GanttGrid |
| GanttBar | GanttBar | GanttRow |
| GanttTodayLine | GanttTodayLine | GanttGrid |
| gantt-geometry.ts | GanttPreset, GANTT_PRESET_COL_PX, GANTT_PRESET_LABEL, GanttRange, diffDays, buildRange, shiftAnchor, rangeDates, colOf, GanttSpan, effectiveSpan, ClampedSpan, clampSpan, GanttDragMode, DatePatch, clampDragDelta, applyDragDelta, GanttRowModel, buildGanttRows | **gantt/ 7개 파일 전부** — 좌표·드래그 계산을 한곳에 격리 |

### 4.3 WBS — components/board/wbs/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| WbsView | WbsView | app/(app)/board/(views)/wbs/page.tsx |
| WbsRow | WbsRowProps, WbsRow | WbsView |
| wbs-tree.ts | WBS_MAX_DEPTH, WbsNode, buildWbsTree, subtreeDepth, canAddChild, canDemote, canPromote, FlattenOptions, flattenTree, countNodes, WbsRollup, subtreeRollup, branchIds | WbsView(트리 연산 전체), WbsRow(타입만) |

---

## 5. 타임테이블 — components/timetable/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| TimetableView | TimetableView | app/(app)/timetable/page.tsx |
| WeekCanvas | WeekCanvas | TimetableView |
| WeekHeatmap | WeekHeatmap | TimetableView |
| WorkScheduleDialog | WorkScheduleDialog | TimetableView |
| SlotEditDialog | SlotEditDialog | WeekCanvas, WeekHeatmap |
| slotModel.ts | DayCell, mapLogsByHm, isRecorded, buildDayCells, findPrevRecorded | WeekCanvas, WeekHeatmap, quick/QuickRecordHost |

---

## 6. 타임시트 — components/timesheet/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| TimesheetView | TimesheetView | app/(app)/timesheet/page.tsx |
| TimesheetCalendar | TimesheetCalendarProps, TimesheetCalendar | TimesheetView |
| TimesheetDayDialog | TimesheetDayDialogProps, TimesheetDayDialog | TimesheetCalendar |
| TimesheetGrid | TimesheetGrid | TimesheetView |
| timesheet-export.ts | SLOT_MINUTES, categoryLabel, totalOccupiedMinutes, totalWorkedMinutes, totalLeaveDays, formatLeaveDays, formatShare, TimesheetDayRow, buildDayRows, dayKindLabel | TimesheetView, TimesheetCalendar, TimesheetDayDialog, TimesheetGrid — 집계·내보내기 로직 전체 |

---

## 7. 팀 — components/team/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| TeamView | TeamView | app/(app)/team/page.tsx |
| TeamMemberTable | TeamMemberTable | TeamView |
| MemberDrilldown | MemberDrilldown | TeamView |
| MetricDialog | MetricKind, MetricTarget, MetricDialog | TeamMemberTable — 지표 셀 클릭 시 팝업 |
| TeamDialogs | CreateTeamDialog, AssignMemberDialog, RemoveMemberDialog, MemberProfileDialog | TeamView(생성·배정), TeamMemberTable(프로필·제거) |
| errors.ts | teamErrorMessage | TeamDialogs, TeamMemberTable |
| period.ts | DateRange, monthStart, monthEnd, currentMonthRange, shiftMonthRange, formatRangeLabel, rangeError | TeamView, MemberDrilldown, timesheet/TimesheetView, timesheet/TimesheetCalendar, timesheet/TimesheetDayDialog |
| useTeamMemberOptions.ts | TeamMemberOption, TeamMemberOptions, useTeamMemberOptions | board/BoardHubFilter, board/TaskCreateDialog, board/TaskDetailView, board/wbs/WbsRow(타입) |
| useTeamRole.ts | LedTeam, TeamRoleState, roleAtLeast, useTeamRole | **10곳**: 보드 layout.tsx, 효율 페이지, board/TaskDetailView, board/useTaskCreateTeams, board/wbs/WbsView, layout/Sidebar, team/TeamDialogs(타입), team/TeamView, team/useTeamMemberOptions, timesheet/TimesheetView |

---

## 8. 설정 — components/settings/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| SettingsLayout | SettingsLayout | app/(app)/settings/page.tsx |
| ProfileSection | ProfileSection | SettingsLayout |
| CategorySection | CategorySection | SettingsLayout — 카테고리 + 생산성 가중치 편집 |
| CompanyPolicySection | CompanyPolicySection | SettingsLayout |
| NotificationSection | NotificationSection | SettingsLayout |
| MailSection | MailSection | SettingsLayout |
| DisclosureSection | DisclosureSection | SettingsLayout |
| SettingsSection | SettingsSection, SettingRow | 6개 섹션 전부 (SettingRow는 MailSection·NotificationSection만) |
| WorkTimeFields | WorkTimeFields, validateWorkTime | settings/ProfileSection, auth/OnboardingWizard, team/TeamDialogs |

---

## 9. 대시보드 — components/dashboard/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| CategoryDonutCard | CategoryDonutCard | app/(app)/dashboard/page.tsx |
| MissedSlotsCard | MissedSlotsCard | app/(app)/dashboard/page.tsx |
| RecordRateCard | RecordRateCard | app/(app)/dashboard/page.tsx |
| TasksWidget | TasksWidget | app/(app)/dashboard/page.tsx |
| WidgetCard | WidgetCard | 위 4개 카드 전부 — 공통 껍데기 |

---

## 10. 효율 — components/efficiency/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| ScoreCard | ScoreCard | app/(app)/efficiency/page.tsx |
| BreakdownCard | BreakdownCard | app/(app)/efficiency/page.tsx |
| TaskMinutesTable | TaskMinutesTable | app/(app)/efficiency/page.tsx |
| TeamEfficiencyOverview | TeamEfficiencyOverview | app/(app)/efficiency/page.tsx |
| breakdown.ts | BreakdownKey, EFF_WEIGHTS, BreakdownRow, EfficiencyBreakdown, buildEfficiencyBreakdown | BreakdownCard, team/MemberDrilldown — 3축 점수 분해 로직 |
| grade.ts | GRADE_TONE | ScoreCard, TeamEfficiencyOverview |

---

## 11. 알림 — components/notifications/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| NotificationsView | NotificationsView | app/(app)/notifications/page.tsx |
| NotificationRow | NotificationRow | NotificationsView |
| NotificationsRealtimeBridge | NotificationsRealtimeBridge | layout/AppShell — 전역 상주, Realtime 구독 |

---

## 12. 관리자 — components/admin/

| 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|
| AdminUsersView | AdminUsersView | app/(app)/admin/users/page.tsx |
| AdminUserDialogs | InviteDialog, DeactivateDialog, ReactivateDialog, ResendCancelDialog, HandoverDialog | AdminUsersView — 한 파일이 5개 다이얼로그를 함께 제공 |

---

## 13. 단일 진입점 도메인

| 디렉터리 | 컴포넌트 | 내보내는 심볼 | 사용처 |
|---|---|---|---|
| summary/ | SummaryResult | SummaryResult | app/(app)/summary/page.tsx |
| summary/ | MarkdownView | MarkdownView | SummaryResult |
| charts/ | CategoryBarChart | CategoryBarDatum, CategoryBarChart | app/(app)/efficiency/page.tsx |
| charts/ | TrendChart | TrendPoint, TrendChart | app/(app)/efficiency/page.tsx |
| charts/ | DonutChart | DonutDatum, DonutChart | dashboard/CategoryDonutCard |
| comments/ | CommentSection | CommentSection | board/TaskDetailView |
| attachments/ | AttachmentSection | AttachmentSection | board/TaskDetailView |
| attachments/ | attachment-format.ts | formatBytes, attachmentIcon | AttachmentSection |
| leave/ | LeaveDialog | LeaveDialog | timetable/TimetableView |
| leave/ | leave-slots.ts | LunchBoundary, lunchBoundary, isLeaveSlot, leaveBadgeLabel | timetable/WeekCanvas |
| disclosure/ | DisclosureContent | DisclosureItem, DISCLOSURE_SCOPE, DISCLOSURE_HIDDEN, DisclosureContent | auth/OnboardingWizard, settings/DisclosureSection |
| quick/ | QuickRecordHost | QuickRecordHost | app/(app)/layout.tsx — 전역 상주 |
| quick/ | QuickRecordModal | QuickRecordModal | quick/QuickRecordHost |

---

## 14. components/ 밖의 React 컴포넌트

UI가 아니라 인프라 성격이라 lib/ 아래에 있다.

| 파일 | 내보내는 심볼 | 사용처 |
|---|---|---|
| lib/query/provider.tsx | QueryProvider | app/layout.tsx — TanStack Query Provider |
| lib/realtime/TeamTasksSubscriptions.tsx | TeamTasksSubscriptions | app/(app)/board/(views)/layout.tsx — team-tasks:{teamId} 채널을 팀 수만큼 마운트 (lib/realtime/index.ts 경유 re-export) |

---

## 15. 정리 대상 / 주의 지점

### 15.1 미사용 컴포넌트

| 파일 | 상태 | 비고 |
|---|---|---|
| ui/LinkButton.tsx | **dead code** | 정의만 있고 import하는 파일이 0개. ButtonVariant 타입을 Button.tsx에서 가져오는 단방향 의존만 존재 → 삭제 후보 |

### 15.2 배치와 실제 사용 범위가 어긋난 모듈

도메인 폴더에 있지만 해당 도메인 밖에서 더 많이 쓰인다. 공용 위치로 승격하는 게 구조상 맞다.

| 모듈 | 현재 위치 | 도메인 밖 사용처 | 판단 |
|---|---|---|---|
| useTeamRole | team/ | 보드·효율·타임시트·Sidebar 등 10곳 | 사실상 전역 권한 훅 → lib/ 또는 공용 hooks로 |
| SectionPager / usePaged | board/ | 6곳 중 4곳이 board 밖 (첨부·댓글·팀 드릴다운·지표 다이얼로그) | ui/로 승격 |
| period.ts | team/ | 타임시트 3개 파일 | 공용 날짜 유틸로 분리 |
| useTaskCreateTeams | board/ | timetable/SlotEditDialog | 유지 가능하나 경계 모호 |
| slotModel.ts | timetable/ | quick/QuickRecordHost | 유지 가능하나 경계 모호 |
| WorkTimeFields | settings/ | auth/OnboardingWizard, team/TeamDialogs | 공용 폼 조각으로 승격 |
| breakdown.ts | efficiency/ | team/MemberDrilldown | 효율 계산 로직이므로 현 위치 타당 |

### 15.3 ui/에 있으나 실제로는 단일 사용처

공통 계층에 있지만 재사용이 아직 1곳뿐이다. 당장 문제는 아니나 프리미티브 목록을 읽을 때 오해를 줄 수 있다.

| 컴포넌트 | 유일한 사용처 |
|---|---|
| ui/StarRating | board/TaskDetailView (난이도 읽기 전용 표시) |
| ui/DateNavigator | timetable/TimetableView |
