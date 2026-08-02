"use client";

// QUICK-MODAL 전역 오케스트레이터 — (app) 레이아웃에 마운트된다.
// **수동 전용**(사용자 결정 2026-07-22): 빠른 기록은 우하단 FAB를 직접 눌렀을
// 때만 열린다. 30분 경계 자동 팝업·누락 큐 순차 질의·스누즈·브라우저 알림
// (구 F-QUICK-01·03·04·06·07 자동 트리거 계열)은 제거됐다 — 미기록 보완은
// 타임테이블 화면과 메일/알림 리마인더(E6)가 담당한다.

import { useCallback, useEffect, useMemo, useState } from "react";
import { skipSlot, upsertWorkLog } from "@/lib/data/mutations/worklog";
import {
  useCategories,
  useDayLogs,
  useMyProjects,
  useProfile,
  useRecentMemos,
} from "@/lib/data/queries";
import { currentSlotHm, slotIso, toDateStr } from "@/lib/time";
import { findPrevRecorded } from "@/components/timetable/slotModel";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { QuickRecordModal } from "./QuickRecordModal";
import "./QuickRecordHost.css";

export function QuickRecordHost() {
  const toast = useToast();
  const profile = useProfile();
  const categories = useCategories();
  // D6 — 대표 항목 프로젝트 직접 지정 후보(내 활성 투입). 0건이면 모달이 셀렉트를 내지 않는다.
  const { data: myProjectsData } = useMyProjects();
  const myProjects = myProjectsData ?? [];

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [manualIso, setManualIso] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const today = toDateStr(new Date(nowTick));
  const logs = useDayLogs(today);

  // 날짜 경계(자정) 최신화 — 프리필·직전 기록 조회가 오늘 날짜를 따라가게 한다.
  useEffect(() => {
    const refresh = () => setNowTick(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const activeIso = manualIso;
  const modalOpen = activeIso !== null;

  const activeLog = useMemo(() => {
    if (!activeIso || !logs) return null;
    return (
      logs.find(
        (l) => l.loggedAt === activeIso && !l.skipped && l.entries.length > 0,
      ) ?? null
    );
  }, [activeIso, logs]);

  const prevLog = useMemo(
    () => (activeIso && logs ? findPrevRecorded(logs, activeIso) : null),
    [activeIso, logs],
  );
  const prevPrimary = prevLog?.entries[0] ?? null;
  const prevCategoryName =
    (prevPrimary &&
      categories?.find((c) => c.id === prevPrimary.categoryId)?.name) ||
    null;

  // 최근 메모 상위 5 (F-QUICK-10) — 쿼리 훅이 반응성 담당(변이 후 invalidateAll 갱신)
  const recentMemoList = useRecentMemos(5);
  const memoChips = useMemo(
    () => (modalOpen ? (recentMemoList ?? []) : []),
    [modalOpen, recentMemoList],
  );

  const handleSave = useCallback(
    async (categoryId: string, memo: string, projectId: string | null) => {
      if (!activeIso || busy) return;
      setBusy(true);
      try {
        // 빠른 기록은 **대표 항목만** 편집한다 — 같은 슬롯의 나머지 동시 진행
        // 항목은 그대로 보존해 함께 보낸다(upsert_work_log가 전량 교체이기 때문 —
        // projectId도 함께 실어 보내야 그 항목의 기존 프로젝트 귀속이 유지된다).
        const rest = (activeLog?.entries ?? []).slice(1).map((e) => ({
          categoryId: e.categoryId,
          memo: e.memo,
          taskId: e.taskId,
          projectId: e.projectId,
        }));
        await upsertWorkLog({
          loggedAt: activeIso,
          entries: [
            {
              categoryId,
              memo: memo || null,
              // 수동 편집 시 기존 태스크 연결 유지
              taskId: activeLog?.entries[0]?.taskId ?? null,
              // D6 — 태스크가 있으면 서버가 강제 상속하므로 이 값은 무시된다
              projectId,
            },
            ...rest,
          ],
        });
        toast.success("기록했습니다.");
        setManualIso(null);
      } catch (err) {
        toast.apiError(err, "기록을 저장하지 못했습니다.");
      } finally {
        setBusy(false);
      }
    },
    [activeIso, busy, activeLog, toast],
  );

  const handleSkip = useCallback(async () => {
    if (!activeIso || busy) return;
    setBusy(true);
    try {
      await skipSlot(activeIso);
      setManualIso(null);
    } catch (err) {
      toast.apiError(err, "건너뛰기를 처리하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }, [activeIso, busy, toast]);

  const handleContinuePrev = useCallback(async () => {
    if (!activeIso || !prevLog || prevLog.entries.length === 0 || busy) return;
    setBusy(true);
    try {
      // "이어가기"는 직전 슬롯의 **항목 전체**를 복사한다 — 동시 진행·프로젝트 귀속도
      // 그대로 이어진다(태스크가 있으면 서버가 어차피 그 태스크에서 다시 상속한다)
      await upsertWorkLog({
        loggedAt: activeIso,
        entries: prevLog.entries.map((e) => ({
          categoryId: e.categoryId,
          memo: e.memo,
          taskId: e.taskId,
          projectId: e.projectId,
        })),
      });
      toast.success("직전 기록을 이어서 저장했습니다.");
      setManualIso(null);
    } catch (err) {
      toast.apiError(err, "기록을 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }, [activeIso, prevLog, busy, toast]);

  const handleClose = useCallback(() => {
    if (busy) return;
    setManualIso(null);
  }, [busy]);

  // 수동 트리거 — 현재 슬롯 질의 (기록 있으면 프리필 편집)
  const handleManualOpen = useCallback(() => {
    const d = new Date();
    setManualIso(slotIso(toDateStr(d), currentSlotHm(d)));
  }, []);

  if (!profile) return null;

  return (
    <>
      <button
        type="button"
        className="quick-fab state-layer"
        aria-label="빠른 기록 열기"
        title="빠른 기록 — 현재 슬롯을 기록합니다"
        onClick={handleManualOpen}
      >
        <Icon name="edit_note" size={26} />
      </button>
      {/* 조건부 마운트 + key — 대상 슬롯·프리필 기록이 바뀌면 폼이 새 초기값으로 다시 선다
          (초기화를 이펙트가 아니라 마운트로 처리한다) */}
      {modalOpen && activeIso && (
      <QuickRecordModal
        key={`${activeIso}|${activeLog?.id ?? "new"}`}
        iso={activeIso}
        queuePosition={null}
        categories={categories ?? []}
        recentMemoChips={memoChips}
        projects={myProjects}
        prevLog={prevLog}
        prevCategoryName={prevCategoryName}
        initialLog={activeLog}
        busy={busy}
        onSave={handleSave}
        onContinuePrev={handleContinuePrev}
        onSkip={handleSkip}
        onClose={handleClose}
      />
      )}
    </>
  );
}
