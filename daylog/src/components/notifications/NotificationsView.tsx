"use client";

// NOTIF-LIST (/notifications) — 알림센터
// (계약 .omc/handoffs/notifications_contract.md §4 · 설계 alarm.md §3·§4·§6)
//
// 화면 구성: PageHeader("알림" + "모두 읽음") · 탭 3종(전체/미읽음/스누즈됨) ·
// 그룹 필터 칩 4+1종 · 목록 패널(내용 높이 기반) · 쪽 나눔.
//
// ── 무스크롤 절대 원칙 ──────────────────────────────────────────────────────
// 화면 전체에도, 목록 안에도 스크롤 축을 두지 않는다. 목록은 직원 관리 표(§--fit)와 같이
// **내용 높이만큼 차오르는 패널**이고, 한 화면에 들어갈 행 수(perPage)는 브레이크포인트
// 상수가 아니라 **패널이 실제로 쓸 수 있는 CSS 높이에서 연속 산출**한다(measurePerPage —
// 팀 지표 팝업 3차 계약과 같은 기법. 브라우저 배율이 물리 해상도를 무력화하므로 해상도
// 분기는 쓰지 않는다). 나머지는 이전/다음 쪽으로 접근한다.
//
// ── 조회 구조 ───────────────────────────────────────────────────────────────
// 목록은 서버 쪽 나눔(useNotifications가 tab·group·page·perPage로 좁혀 한 쪽만 가져온다).
// 탭 3종의 건수는 각각 perPage=1짜리 조회로 받는다 — 활성 탭의 건수는 목록 조회의 total로
// 알 수 있지만 비활성 탭은 알 수 없고, 탭마다 건수가 있다 없다 하면 "0건이라 안 보이는
// 것"과 구분되지 않는다. 세 조회 모두 **현재 그룹 필터를 반영**해 탭 간 기준이 갈리지 않게 한다.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import {
  useNotifications,
  useProfile,
  useUnreadNotificationCount,
} from "@/lib/data/queries";
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationUnread,
  markNotificationsRead,
  snoozeNotification,
  unsnoozeNotification,
} from "@/lib/data/mutations/notifications";
import {
  NOTIFICATION_GROUPS,
  NOTIFICATION_GROUP_ICON,
  NOTIFICATION_GROUP_LABEL,
} from "@/lib/notifications/meta";
import type {
  AppNotification,
  NotificationGroup,
  NotificationTab,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { NotificationDetailDialog } from "./NotificationDetailDialog";
import { PushPermissionBanner } from "./PushPermissionBanner";
import { SnoozeCustomDialog } from "./SnoozeCustomDialog";
import { NotificationRow } from "./NotificationRow";
import "./NotificationsView.css";

// ── 쪽 크기 산출 상수 (팀 지표 팝업과 같은 규약) ──────────────────────────────
/** 좁은 화면에서도 목록 구실은 해야 하니 이 밑으로는 줄이지 않는다 */
const MIN_PER_PAGE = 5;
/** 이 위로는 한 쪽에서 눈으로 훑기 어렵고 서버 왕복 1회 분량도 커진다 */
const MAX_PER_PAGE = 30;
/** 실측 전 최초 조회에만 쓰는 부트스트랩 값 — 첫 측정 직후 실제 가용 높이 기준으로 교체된다 */
const DEFAULT_PER_PAGE = 8;
/** 표본 행 하나만 재는 데서 오는 오차 대비 여유 — 넘치는 쪽이 아니라 모자라는 쪽으로 민다 */
const SAFETY_MARGIN_PX = 8;

const TAB_ORDER: NotificationTab[] = ["all", "unread", "snoozed"];
const TAB_LABEL: Record<NotificationTab, string> = {
  all: "전체",
  unread: "미읽음",
  snoozed: "스누즈됨",
};
const TAB_ICON: Record<NotificationTab, string> = {
  all: "inbox",
  unread: "mark_email_unread",
  snoozed: "snooze",
};

/**
 * 패널이 실제로 쓸 수 있는 높이에서 쪽당 행 수를 계산한다. 숫자를 코드에 베끼지 않고
 * getBoundingClientRect·getComputedStyle로 읽는다 — CSS가 바뀌어도 그대로 따라간다.
 *
 *  · available = (셸 콘텐츠 영역의 아래 끝 − 하단 패딩) − 패널 상단
 *      셸(.app-shell__content)은 데스크톱에서 뷰포트에 고정된 클리핑 영역이라 그 rect가
 *      곧 가용 하한이다. 모바일에서는 이 영역이 페이지 스크롤 소유자지만 rect는 여전히
 *      화면에 보이는 조각을 가리키므로 "한 화면 분량"이라는 같은 의미로 쓰인다.
 *  · chrome = 패널 높이 − 목록 높이 = 패널 패딩·테두리 + 쪽 넘김 줄
 *      **행 수와 무관한 값**이라 어떤 상태에서 재도 같은 값에 수렴한다(행 수로부터 역산하면
 *      "지금 그려진 행 수"가 곧 정답이 되는 고정점에 갇힌다).
 * 표본 행은 ref를 자식 컴포넌트까지 내리는 대신 목록에서 직접 조회한다.
 */
function measurePerPage(panel: HTMLElement, list: HTMLElement): number | null {
  const row = list.querySelector<HTMLElement>(".notif-row");
  if (!row) return null;
  const rowHeight = row.getBoundingClientRect().height;
  if (rowHeight <= 0) return null;

  const content = panel.closest<HTMLElement>(".app-shell__content");
  if (!content) return null;
  const contentRect = content.getBoundingClientRect();
  const paddingBottom = parseFloat(getComputedStyle(content).paddingBottom);
  if (!Number.isFinite(paddingBottom)) return null;

  const panelRect = panel.getBoundingClientRect();
  const available = contentRect.bottom - paddingBottom - panelRect.top;
  const chrome = panelRect.height - list.getBoundingClientRect().height;
  const budget = available - chrome - SAFETY_MARGIN_PX;

  const rows = Math.floor(budget / rowHeight);
  return Math.min(MAX_PER_PAGE, Math.max(MIN_PER_PAGE, rows));
}

/**
 * 쪽당 행 수를 가용 높이에서 연속 산출한다.
 *
 * 두 경로로 재측정한다(팀 지표 팝업에서 실측으로 확정된 조합):
 *  - window "resize" — 창 크기·브라우저 배율 변경. 패널만 관찰하면 잡히지 않는다(패널의
 *    실제 높이는 내용이 정하므로 창을 키워도 패널은 그대로다).
 *  - ResizeObserver(패널) — 내용이 바뀌어 패널·목록 높이가 달라지는 경우(빈 상태 ↔ 목록).
 *
 * useLayoutEffect가 아니라 useEffect다 — 이 컴포넌트는 서버에서도 렌더되므로(화면 루트)
 * useLayoutEffect는 SSR 경고를 낸다. 페인트 전 측정으로 얻을 이득도 없다: 쪽 크기가 바뀌면
 * 서버 조회를 한 번 더 해야 해서 어차피 데이터 왕복만큼은 늦는다.
 */
function useResponsivePerPage(
  panelRef: RefObject<HTMLElement | null>,
  listRef: RefObject<HTMLElement | null>,
  renderedRows: number,
): number {
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);

  useEffect(() => {
    const panel = panelRef.current;
    const list = listRef.current;
    if (!panel || !list) return;

    const measure = () => {
      const next = measurePerPage(panel, list);
      if (next === null) return;
      setPerPage((prev) => (prev === next ? prev : next));
    };
    measure();

    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(panel);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
    // renderedRows가 바뀌면 표본 행이 새로 그려진 것이라 다시 잰다
  }, [panelRef, listRef, renderedRows]);

  return perPage;
}

/**
 * 쪽 크기가 바뀌었을 때의 다음 쪽 번호 — 단순 클램프가 아니라 **보던 첫 항목의 인덱스를
 * 보존**해 새 쪽 크기로 환산한다(창을 키웠는데 보던 자리를 잃지 않게).
 */
function resolveNextPage(
  page: number,
  prevPerPage: number,
  perPage: number,
  pageCount: number | null,
): number {
  let next = page;
  if (prevPerPage !== perPage) next = Math.floor((page * prevPerPage) / perPage);
  if (pageCount !== null && next > pageCount - 1) next = pageCount - 1;
  return next < 0 ? 0 : next;
}

/**
 * 1분마다 갱신되는 "지금" — 상대 시각·스누즈 만료 표기가 화면에 머무는 동안 굳지 않게 한다.
 * 목록은 클라이언트 조회(null=로딩) 뒤에만 그려지므로 서버 렌더 시각과 어긋날 일이 없다.
 */
function useNowTick(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function NotificationsView() {
  const router = useRouter();
  const toast = useToast();
  const profile = useProfile();
  const now = useNowTick();

  const [tab, setTab] = useState<NotificationTab>("all");
  const [group, setGroup] = useState<NotificationGroup | null>(null);
  const [page, setPage] = useState(0);
  const [prevPerPage, setPrevPerPage] = useState(DEFAULT_PER_PAGE);
  const [renderedRows, setRenderedRows] = useState(0);
  /** 행 단위 뮤테이션 왕복 중인 알림 id — 연타 중복 요청을 막는다 */
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  /**
   * 상세 팝업 대상. 행 스냅샷을 그대로 들고 있는다 — id만 두고 rows에서 되찾으면
   * 팝업이 열린 동안 탭·필터·쪽을 바꾸거나 읽음 처리로 목록이 갱신될 때 대상이 사라져
   * 팝업이 저절로 닫힌다.
   */
  const [detail, setDetail] = useState<AppNotification | null>(null);
  /**
   * 스누즈 직접 지정 대상(2026-08-07). detail과 같은 이유로 **행 스냅샷을 들고 있는다** —
   * id만 두면 다이얼로그가 열린 동안 실시간 도착·읽음 처리로 rows가 갱신될 때 대상이
   * 사라져 팝업이 저절로 닫힌다.
   */
  const [snoozeTarget, setSnoozeTarget] = useState<AppNotification | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const perPage = useResponsivePerPage(panelRef, listRef, renderedRows);
  const result = useNotifications(tab, group, page, perPage);

  // 탭 건수 — 그룹 필터를 반영한 3종. perPage=1이라 한 쪽 payload가 1행이다(파일 상단 주석).
  const allCount = useNotifications("all", group, 0, 1)?.total ?? null;
  const unreadCount = useNotifications("unread", group, 0, 1)?.total ?? null;
  const snoozedCount = useNotifications("snoozed", group, 0, 1)?.total ?? null;
  /** 네비 배지와 같은 전역 미읽음 수 — "모두 읽음" 활성 판정은 필터와 무관해야 한다 */
  const globalUnread = useUnreadNotificationCount();

  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / perPage));

  // 렌더 중 비교로 파생 상태를 맞춘다 — 이펙트로 되맞추면 한 프레임 어긋난 화면이 보이고
  // react-hooks/set-state-in-effect 지침에도 어긋난다(MetricDialog와 같은 표준 패턴).
  if (rows.length !== renderedRows) setRenderedRows(rows.length);
  const nextPage = resolveNextPage(
    page,
    prevPerPage,
    perPage,
    result ? pageCount : null,
  );
  if (prevPerPage !== perPage) setPrevPerPage(perPage);
  if (nextPage !== page) setPage(nextPage);

  const timeZone = useMemo(
    () =>
      profile?.timezone ??
      Intl.DateTimeFormat().resolvedOptions().timeZone ??
      "UTC",
    [profile?.timezone],
  );
  const workStart = profile?.workStart ?? "09:00";

  const tabs: TabItem<NotificationTab>[] = TAB_ORDER.map((value) => {
    const count =
      value === "all"
        ? allCount
        : value === "unread"
          ? unreadCount
          : snoozedCount;
    return {
      value,
      icon: TAB_ICON[value],
      label: count === null ? TAB_LABEL[value] : `${TAB_LABEL[value]} ${count}`,
    };
  });

  /** 탭·필터를 바꾸면 쪽은 항상 처음으로 — 3쪽을 보던 중 필터를 좁히면 빈 쪽에 남는다 */
  const changeTab = (next: NotificationTab) => {
    setTab(next);
    setPage(0);
  };
  const changeGroup = (next: NotificationGroup | null) => {
    setGroup(next);
    setPage(0);
  };

  /** 행 뮤테이션 공통 — 잠금·에러 토스트를 한 곳에 둔다 */
  const runRowAction = useCallback(
    async (id: string, action: () => Promise<void>) => {
      setPendingId(id);
      try {
        await action();
      } catch (err) {
        toast.apiError(err);
      } finally {
        setPendingId(null);
      }
    },
    [toast],
  );

  /**
   * 행 열기 = 읽음 처리 + **상세 팝업**(2026-07-30 사용자 확정).
   *
   * 종전에는 여기서 곧바로 router.push(linkPath)를 불러 화면이 전환됐다 — 알림을 다 읽기
   * 전에 화면이 바뀌고, 목록에서 1줄로 잘린 본문을 보려면 되돌아와야 했다. 이제 이동은
   * 팝업의 바로가기 버튼만 수행한다(navigateFromDetail).
   *
   * 읽음 처리는 그대로 팝업을 여는 시점에 한다 — 알림을 확인한 시점이 곧 이때이고,
   * 이동 여부와는 무관하다. 왕복을 기다리지 않으므로 팝업이 즉시 열린다. 실패는 토스트로만
   * 알린다(목록은 invalidate로 어차피 원래 상태를 되찾는다).
   */
  const openNotification = (n: AppNotification) => {
    if (n.readAt === null) {
      void markNotificationsRead([n.id]).catch((err) => toast.apiError(err));
      // 팝업 스냅샷에는 읽음을 **낙관적으로** 반영한다 — 여는 행위가 곧 읽음 처리인데
      // 스냅샷의 readAt이 null로 남으면 방금 확인한 알림이 팝업에서 "미읽음"으로 보인다.
      // 시각은 표시용이라 클라이언트 시계로 충분하다(정본은 서버가 쓴 read_at이고,
      // 목록은 invalidate로 그 값을 받는다). 실패해도 토스트가 알리고 목록이 되돌아온다.
      setDetail({ ...n, readAt: new Date().toISOString() });
      return;
    }
    setDetail(n);
  };

  /** 팝업의 바로가기 — 화면 전환의 유일한 경로다. 이동 전에 팝업을 닫아 뒤로 돌아왔을 때
      떠 있던 팝업이 남지 않게 한다(딥링크 도착 화면이 자체 팝업을 여는 경우도 있다). */
  const navigateFromDetail = () => {
    if (!detail) return;
    const { linkPath } = detail;
    setDetail(null);
    router.push(linkPath);
  };

  const markAll = async () => {
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      toast.success("읽지 않은 알림을 모두 읽음으로 표시했습니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setMarkingAll(false);
    }
  };

  const isLoading = result === null;
  const showList = !isLoading && rows.length > 0;
  const isFiltered = group !== null;

  return (
    <div className="notif">
      <PageHeader
        title="알림"
        description="배정·이슈·팀 활동을 한곳에서 확인하고, 지금 처리하기 어려운 알림은 미뤄 둡니다."
        actions={
          <Button
            variant="tonal"
            icon="mark_email_read"
            loading={markingAll}
            disabled={!globalUnread}
            onClick={() => void markAll()}
          >
            모두 읽음
          </Button>
        }
      />

      <PushPermissionBanner />

      <div className="notif__toolbar">
        <Tabs
          tabs={tabs}
          value={tab}
          onChange={changeTab}
          className="notif__tabs"
        />
        <div className="notif__filters" role="group" aria-label="분류 필터">
          <Chip
            size="sm"
            selected={group === null}
            onClick={() => changeGroup(null)}
          >
            전체
          </Chip>
          {NOTIFICATION_GROUPS.map((g) => (
            <Chip
              key={g}
              size="sm"
              icon={NOTIFICATION_GROUP_ICON[g]}
              selected={group === g}
              onClick={() => changeGroup(g)}
            >
              {NOTIFICATION_GROUP_LABEL[g]}
            </Chip>
          ))}
        </div>
      </div>

      {/* 목록이 실제로 그려질 때만 --fit — 로딩·빈 상태는 가용 영역을 채워 중앙 정렬을
          유지한다(직원 관리 표와 같은 규약) */}
      <div
        ref={panelRef}
        className={cn("notif__panel", showList && "notif__panel--fit")}
      >
        {isLoading ? (
          <div className="notif__skeleton" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-m3-md" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <NotificationsEmpty tab={tab} isFiltered={isFiltered} />
        ) : (
          <>
            <ul ref={listRef} className="notif__list">
              {rows.map((n, index) => (
                <NotificationRow
                  key={n.id}
                  notification={n}
                  timeZone={timeZone}
                  workStart={workStart}
                  now={now}
                  busy={pendingId === n.id}
                  // 아래 절반의 행은 메뉴를 위로 편다 — 마지막 행에서 아래로 펴면
                  // 셸(overflow:hidden)에 잘려 항목이 보이지 않는다
                  flipMenu={index >= Math.ceil(rows.length / 2)}
                  onOpen={() => openNotification(n)}
                  onToggleRead={() =>
                    void runRowAction(n.id, () =>
                      n.readAt === null
                        ? markNotificationsRead([n.id])
                        : markNotificationUnread(n.id),
                    )
                  }
                  onSnooze={(untilIso) =>
                    void runRowAction(n.id, () =>
                      snoozeNotification(n.id, untilIso),
                    )
                  }
                  // 다이얼로그는 목록이 소유한다 — 행마다 두면 rows 수만큼 포털이 생기고,
                  // 쪽을 넘겨 행이 언마운트되면 열려 있던 팝업이 통째로 사라진다.
                  onSnoozeCustom={() => setSnoozeTarget(n)}
                  onUnsnooze={() =>
                    void runRowAction(n.id, () => unsnoozeNotification(n.id))
                  }
                  onDelete={() =>
                    void runRowAction(n.id, () => deleteNotification(n.id))
                  }
                />
              ))}
            </ul>
            <div className="notif__pager">
              <span className="notif__pager-count" role="status">
                총 <strong>{total}</strong>건
                {pageCount > 1 && (
                  <span className="notif__pager-page">
                    {" "}
                    · {page + 1}/{pageCount}쪽
                  </span>
                )}
              </span>
              <IconButton
                icon="chevron_left"
                label="이전 쪽"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              />
              <IconButton
                icon="chevron_right"
                label="다음 쪽"
                size="sm"
                disabled={page >= pageCount - 1}
                onClick={() => setPage(page + 1)}
              />
            </div>
          </>
        )}
      </div>

      {/* 조건부 마운트 — 대상이 바뀌면 새로 마운트돼 상태가 남지 않는다(앱 공통 계약) */}
      {detail && (
        <NotificationDetailDialog
          key={detail.id}
          notification={detail}
          timeZone={timeZone}
          now={now}
          onClose={() => setDetail(null)}
          onNavigate={navigateFromDetail}
        />
      )}

      {snoozeTarget && (
        <SnoozeCustomDialog
          key={snoozeTarget.id}
          open
          notificationTitle={snoozeTarget.title}
          timeZone={timeZone}
          now={now}
          busy={pendingId === snoozeTarget.id}
          onClose={() => setSnoozeTarget(null)}
          onConfirm={(untilIso) => {
            const id = snoozeTarget.id;
            // 먼저 닫는다 — 성공 후 닫으면 invalidateAll 재조회가 끝날 때까지 팝업이
            // 남아 "눌렀는데 반응이 없다"로 보인다. 실패는 runRowAction이 토스트로 알린다.
            setSnoozeTarget(null);
            void runRowAction(id, () => snoozeNotification(id, untilIso));
          }}
        />
      )}
    </div>
  );
}

/** 빈 상태 — 탭·필터별로 문구를 나눈다("왜 비었는지"가 다르면 안내도 달라야 한다) */
function NotificationsEmpty({
  tab,
  isFiltered,
}: {
  tab: NotificationTab;
  isFiltered: boolean;
}) {
  if (isFiltered) {
    return (
      <EmptyState
        icon="filter_alt_off"
        title="이 분류에는 알림이 없습니다"
        description="다른 분류를 선택하거나 '전체'로 돌아가 보세요."
        className="notif__empty"
      />
    );
  }
  if (tab === "unread") {
    return (
      <EmptyState
        icon="mark_email_read"
        title="읽지 않은 알림이 없습니다"
        description="새 알림이 도착하면 여기에서 먼저 보입니다."
        className="notif__empty"
      />
    );
  }
  if (tab === "snoozed") {
    return (
      <EmptyState
        icon="snooze"
        title="미뤄 둔 알림이 없습니다"
        description="지금 처리하기 어려운 알림은 스누즈해 두면 정한 시각에 다시 올라옵니다."
        className="notif__empty"
      />
    );
  }
  return (
    <EmptyState
      icon="notifications_off"
      title="아직 도착한 알림이 없습니다"
      description="업무 배정·이슈·댓글·팀 변경이 생기면 이곳에 모입니다."
      className="notif__empty"
    />
  );
}
