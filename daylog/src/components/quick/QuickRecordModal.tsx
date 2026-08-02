"use client";

// QUICK-MODAL 프레젠테이션 — 3초 이내 기록 완료가 목표(F-QUICK-08).
// 숫자키 1~9 카테고리 선택(F-QUICK-09), 메모 자동 포커스·Enter 저장(F-QUICK-12),
// 최근 메모 칩(F-QUICK-10), 직전 기록 이어가기(F-QUICK-11).

import { useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Category, Project, WorkLog } from "@/lib/types";
import { formatDateKo, parseSlotIso, slotEndHm } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import "./QuickRecordModal.css";

const MEMO_MAX = 500;

interface QuickRecordModalProps {
  /** 질의 대상 슬롯 loggedAt ISO */
  iso: string;
  /** 누락 큐 진행 (수동 트리거면 null) — F-QUICK-06 */
  queuePosition: { current: number; total: number } | null;
  categories: Category[];
  recentMemoChips: string[];
  /** 내 활성 투입 프로젝트(D6) — 대표 항목의 프로젝트 직접 지정 후보. 0건이면 셀렉트 미노출 */
  projects: Project[];
  /** 직전 기록(이어가기 소스) — 없으면 버튼 숨김 */
  prevLog: WorkLog | null;
  prevCategoryName: string | null;
  /** 수동 트리거로 연 기존 기록 프리필 */
  initialLog: WorkLog | null;
  busy: boolean;
  onSave: (categoryId: string, memo: string, projectId: string | null) => void;
  onContinuePrev: () => void;
  /** 슬롯을 건너뜀 상태로 저장 (F-QUICK-05) */
  onSkip: () => void;
  /** 닫기 (Esc·스크림 동일) */
  onClose: () => void;
}

/**
 * 열려 있는 동안만 마운트되는 폼이다 — **호출부가 `{open && iso && <QuickRecordModal
 * key={`${iso}|${initialLog?.id ?? "new"}`} …/>}`로 조건부 마운트한다**(QuickRecordHost 참조).
 * LeaveDialog·SlotEditDialog와 같은 계약이라 "대상 슬롯이 바뀌면 초기화"를 이펙트가 아니라
 * key 리마운트로 처리한다 — 이펙트로 되맞추면 첫 렌더가 옛 슬롯의 값으로 한 번 그려진다.
 */
export function QuickRecordModal({
  iso,
  queuePosition,
  categories,
  recentMemoChips,
  projects,
  prevLog,
  prevCategoryName,
  initialLog,
  busy,
  onSave,
  onContinuePrev,
  onSkip,
  onClose,
}: QuickRecordModalProps) {
  // 마운트 시점의 프리필이 곧 초기 상태다 (수동 진입 시 기존 기록의 **대표 항목** 프리필 —
  // 나머지 동시 진행 항목은 호스트가 저장 시 그대로 보존한다).
  // 보관된 카테고리를 가리키던 기록은 선택 없음으로 떨어뜨린다.
  const initialPrimary = initialLog?.entries[0] ?? null;
  const preservedCount = Math.max(0, (initialLog?.entries.length ?? 0) - 1);
  const [categoryId, setCategoryId] = useState(() =>
    initialPrimary?.categoryId &&
    categories.some((c) => c.id === initialPrimary.categoryId)
      ? initialPrimary.categoryId
      : "",
  );
  const [memo, setMemo] = useState(() => initialPrimary?.memo ?? "");
  const [warn, setWarn] = useState<string | null>(null);
  // D6 — 대표 항목이 이미 태스크에 연결돼 있으면(빠른 기록에서는 태스크 재선택 UI가 없어
  // 편집 중 바뀌지 않는다) 서버가 프로젝트를 태스크에서 강제 상속하므로 셀렉트를 아예 내지 않는다.
  const hasTask = Boolean(initialPrimary?.taskId);
  const [projectId, setProjectId] = useState(
    () => initialPrimary?.projectId ?? "",
  );

  const { date, hm } = parseSlotIso(iso);

  function handleSave() {
    if (!categoryId) {
      setWarn("카테고리를 선택해 주세요.");
      return;
    }
    onSave(categoryId, memo.trim(), projectId || null);
  }

  // 숫자키 즉시 선택 — 메모 입력 중(내용 있음/카테고리 선택 완료)에는 타이핑 우선
  function handleKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (busy) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSave();
      return;
    }
    if (e.key >= "1" && e.key <= "9") {
      const idx = Number(e.key) - 1;
      if (idx >= categories.length) return;
      const target = e.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA";
      if (typing && (memo !== "" || categoryId !== "")) return;
      e.preventDefault();
      setCategoryId(categories[idx].id);
      setWarn(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="빠른 기록"
      icon="bolt"
      showClose
      actions={
        <div className="qr-actions">
          {/* 건너뛰기(F-QUICK-04·05) — 종전에는 자동 모드 전용 분기 안에 있었는데, 빠른 기록이
              수동 전용이 되면서(2026-07-22) 그 분기가 도달 불가가 돼 슬롯을 건너뜀으로 만드는
              경로가 앱에서 사라져 있었다. 조건을 걷어 문서 규정대로 되살린다. */}
          <Button variant="outlined" icon="block" disabled={busy} onClick={onSkip}>
            건너뛰기
          </Button>
          <Button variant="text" disabled={busy} onClick={onClose}>
            취소
          </Button>
          <Button icon="check" loading={busy} onClick={handleSave}>
            저장
          </Button>
        </div>
      }
    >
      <div className="qr" onKeyDown={handleKeyDown}>
        {queuePosition && queuePosition.total > 1 && (
          <div className="qr-progress">
            <span className="qr-progress__label">
              누락 슬롯 {queuePosition.total}개 중 {queuePosition.current}번째
            </span>
            <ProgressBar
              value={((queuePosition.current - 1) / queuePosition.total) * 100}
              size="sm"
            />
          </div>
        )}

        <div className="qr-slot">
          <span className="qr-slot__time">
            {hm} ~ {slotEndHm(hm)}
          </span>
          <span className="qr-slot__date">{formatDateKo(date)}</span>
          <span className="qr-slot__q">무엇을 하셨나요?</span>
        </div>

        <div className="qr-cats" role="radiogroup" aria-label="카테고리 선택">
          {categories.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={categoryId === c.id}
              className={cn(
                "qr-cat state-layer",
                categoryId === c.id && "qr-cat--selected",
              )}
              onClick={() => {
                setCategoryId(c.id);
                setWarn(null);
              }}
            >
              {i < 9 && <span className="qr-cat__num">{i + 1}</span>}
              <span className="qr-cat__dot" style={{ background: c.color }} />
              <span className="qr-cat__name">{c.name}</span>
            </button>
          ))}
        </div>
        {warn && <p className="qr-warn">{warn}</p>}

        {/* D6 — 태스크 연결 항목은 프로젝트를 서버가 자동 상속하므로 셀렉트 미노출.
            후보(내 활성 투입)가 0건이어도 무의미한 컨트롤이라 미노출. */}
        {!hasTask && projects.length > 0 && (
          <Select
            label="프로젝트"
            value={projectId}
            supportingText="선택하지 않으면 간접 업무로 기록됩니다."
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">선택 안 함(간접 업무)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
        )}

        <TextField
          autoFocus
          value={memo}
          maxLength={MEMO_MAX}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="메모 (선택)"
          aria-label="메모"
          supportingText="숫자키 카테고리 · Enter 저장 · Esc 닫기"
        />

        {recentMemoChips.length > 0 && (
          <div className="qr-memos">
            {recentMemoChips.map((m) => (
              <Chip key={m} size="sm" onClick={() => setMemo(m)}>
                {m.length > 24 ? `${m.slice(0, 24)}…` : m}
              </Chip>
            ))}
          </div>
        )}

        {prevLog && (
          <Button
            variant="tonal"
            size="sm"
            icon="history"
            disabled={busy}
            onClick={onContinuePrev}
            className="qr-continue"
          >
            직전 기록 이어가기
            {prevCategoryName ? ` · ${prevCategoryName}` : ""}
            {prevLog.entries[0]?.memo
              ? ` — ${prevLog.entries[0].memo.length > 16 ? `${prevLog.entries[0].memo.slice(0, 16)}…` : prevLog.entries[0].memo}`
              : ""}
            {prevLog.entries.length > 1
              ? ` 외 ${prevLog.entries.length - 1}건`
              : ""}
          </Button>
        )}
        {preservedCount > 0 && (
          <p className="qr-preserved">
            이 슬롯의 동시 진행 항목 {preservedCount}건은 그대로 유지됩니다.
            항목 편집은 타임테이블에서 하세요.
          </p>
        )}
      </div>
    </Dialog>
  );
}
