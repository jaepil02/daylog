"use client";

// AI-SUMMARY (/summary) — AI 업무 요약 (F-AI-01~11 · docs/07_screen/09_ai_summary.md)

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { generateSummary, saveSummaryEdit } from "@/lib/data/mutations/summary";
import { useAiSummaries, useAiUsageToday } from "@/lib/data/queries";
import { summaryToMarkdown } from "@/lib/summary-format";
import { ApiError, SUMMARY_PERIOD_LABEL, type SummaryPeriod } from "@/lib/types";
import { formatDateKo, formatDateTimeKo, periodRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { Tabs } from "@/components/ui/Tabs";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { SummaryResult } from "@/components/summary/SummaryResult";
import "@/components/summary/summary.css";

const PERIODS: SummaryPeriod[] = ["TODAY", "THIS_WEEK", "LAST_WEEK"];
const PERIOD_TABS = PERIODS.map((value) => ({
  value,
  label: SUMMARY_PERIOD_LABEL[value],
}));

export default function SummaryPage() {
  const router = useRouter();
  const toast = useToast();
  const summaries = useAiSummaries();

  const [period, setPeriod] = useState<SummaryPeriod>("TODAY");
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState<"empty" | "error" | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [start, end] = useMemo(() => periodRange(period), [period]);

  // 기존 요약 조회 — periodStart/End 일치 건이 있으면 즉시 표시 (캐시 히트, F-AI-05)
  const summary = useMemo(
    () =>
      summaries?.find((s) => s.periodStart === start && s.periodEnd === end) ??
      null,
    [summaries, start, end],
  );

  // 1일 생성 상한 (F-AI-06) — 조회 훅(ai_usage_logs count)
  const usage = useAiUsageToday();
  const limitReached = usage !== null && usage.used >= usage.limit;

  const changePeriod = (next: SummaryPeriod) => {
    setPeriod(next);
    setFailed(null);
    setEditing(false);
  };

  async function runGenerate(force: boolean) {
    setFailed(null);
    setEditing(false);
    setGenerating(true);
    try {
      await generateSummary(period, force ? { force: true } : undefined);
    } catch (err) {
      if (err instanceof ApiError && err.code === "ai.empty_period") {
        setFailed("empty");
      } else if (err instanceof ApiError && err.code === "ai.daily_limit_exceeded") {
        toast.apiError(err);
      } else {
        setFailed("error");
        toast.apiError(err);
      }
    } finally {
      setGenerating(false);
    }
  }

  function startEdit() {
    if (!summary) return;
    setDraft(summary.editedContent ?? summaryToMarkdown(summary.content));
    setEditing(true);
  }

  async function saveEdit() {
    if (!summary) return;
    setSaving(true);
    try {
      await saveSummaryEdit(summary.id, draft);
      setEditing(false);
      toast.success("수정본을 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  }

  async function copyMarkdown() {
    if (!summary) return;
    const text = summary.editedContent ?? summaryToMarkdown(summary.content);
    try {
      await navigator.clipboard.writeText(text);
      toast.success("마크다운을 클립보드에 복사했습니다.");
    } catch {
      toast.error("클립보드 복사에 실패했습니다.");
    }
  }

  let body: ReactNode;
  if (summaries === null) {
    body = (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-64 rounded-m3-sm" />
        <Skeleton className="h-28 rounded-m3-lg" />
        <Skeleton className="h-44 rounded-m3-lg" />
        <Skeleton className="h-32 rounded-m3-lg" />
      </div>
    );
  } else if (generating) {
    // 생성 중 전용 로딩 카드 (F-CMN-03)
    body = (
      <Card
        variant="filled"
        className="flex flex-col items-center justify-center gap-4 py-14 text-primary"
      >
        <Spinner size={36} />
        <p className="text-body-md text-on-surface-variant">
          AI가 요약을 생성하고 있습니다...
        </p>
      </Card>
    );
  } else if (failed === "empty") {
    body = (
      <EmptyState
        icon="event_busy"
        title="이 기간에 기록된 업무가 없습니다"
        description="타임테이블에서 업무를 기록한 뒤 다시 생성해 보세요."
        action={
          <Button icon="calendar_view_day" onClick={() => router.push("/timetable")}>
            타임테이블로 이동
          </Button>
        }
      />
    );
  } else if (failed === "error") {
    body = (
      <EmptyState
        icon="error"
        title="요약 생성에 실패했습니다"
        description="잠시 후 다시 시도해 주세요."
        action={
          <Button icon="refresh" onClick={() => runGenerate(false)}>
            재시도
          </Button>
        }
      />
    );
  } else if (!summary) {
    body = (
      <EmptyState
        icon="auto_awesome"
        title="생성하기 버튼을 눌러 요약을 생성하세요"
        description={`${SUMMARY_PERIOD_LABEL[period]} 기간의 기록을 AI가 구조화해 요약합니다.`}
        action={
          <Button
            icon="auto_awesome"
            disabled={usage === null || limitReached}
            title={limitReached ? "내일 다시 시도해 주세요" : undefined}
            onClick={() => runGenerate(false)}
          >
            생성하기
          </Button>
        }
      />
    );
  } else if (editing) {
    body = (
      <Card variant="outlined" className="flex flex-col gap-4">
        <TextArea
          label="요약 편집 (markdown)"
          rows={14}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          supportingText="#, ##, -, ** 문법이 표시에 반영됩니다."
        />
        <div className="flex justify-end gap-2">
          <Button variant="text" onClick={() => setEditing(false)} disabled={saving}>
            취소
          </Button>
          <Button icon="check" onClick={saveEdit} loading={saving}>
            저장
          </Button>
        </div>
      </Card>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-body-sm text-on-surface-variant">
            <span>
              생성됨 · {formatDateTimeKo(summary.createdAt)} · {summary.model}
            </span>
            {summary.editedContent && (
              <Badge variant="secondary" icon="edit">
                수정됨
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" size="sm" icon="content_copy" onClick={copyMarkdown}>
              복사
            </Button>
            <Button variant="outlined" size="sm" icon="edit" onClick={startEdit}>
              편집
            </Button>
            <Button
              variant="tonal"
              size="sm"
              icon="refresh"
              disabled={limitReached}
              title={limitReached ? "내일 다시 시도해 주세요" : undefined}
              onClick={() => setConfirmOpen(true)}
            >
              재생성
            </Button>
          </div>
        </div>
        <SummaryResult
          key={`${summary.id}-${summary.createdAt}`}
          summary={summary}
          showSourceDate={period !== "TODAY"}
        />
      </div>
    );
  }

  return (
    /* 뷰포트 수납 레이아웃 (UI/UX 원칙 2·7) — 폭 제한(max-w)은 어디에도 두지 않고,
       헤더·고지·기간 탭은 고정, **결과 영역만** 내부 스크롤을 갖는다(summary.css). */
    <div className="summary-page">
      <PageHeader
        className="summary-page__header"
        title="AI 업무 요약"
        description="선택한 기간의 업무 기록을 AI가 구조화해 요약합니다."
        actions={
          usage && (
            <div className="flex flex-col items-end gap-1">
              <Chip asStatic size="sm" icon="bolt">
                오늘 생성 {usage.used}/{usage.limit}회
              </Chip>
              {limitReached && (
                <span className="text-body-sm text-error">
                  생성 한도에 도달했습니다. 내일 다시 시도해 주세요.
                </span>
              )}
            </div>
          )
        }
      />

      {/* AI 생성 콘텐츠 표기 (F-AI-11) */}
      <div className="summary-page__notice">
        <Badge variant="primary" icon="auto_awesome">
          AI 생성
        </Badge>
        <span className="text-body-sm text-on-surface-variant">
          AI가 생성한 내용으로 실제와 다를 수 있습니다.
        </span>
      </div>

      <div className="summary-page__periods">
        <Tabs tabs={PERIOD_TABS} value={period} onChange={changePeriod} />
        <p className="text-body-sm text-on-surface-variant">
          {start === end
            ? formatDateKo(start)
            : `${formatDateKo(start, false)} ~ ${formatDateKo(end, false)}`}
        </p>
      </div>

      {/* 결과 영역 — 이 화면에서 유일한 스크롤 소유자(길이가 요약 내용에 따라 가변) */}
      <div className="summary-page__body">{body}</div>

      {/* 재생성 확인 — 수정본 소실 고지 (F-AI-05) */}
      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="요약 재생성"
        icon="refresh"
        size="sm"
        actions={
          <>
            <Button variant="text" onClick={() => setConfirmOpen(false)}>
              취소
            </Button>
            <Button
              icon="refresh"
              onClick={() => {
                setConfirmOpen(false);
                void runGenerate(true);
              }}
            >
              재생성
            </Button>
          </>
        }
      >
        <p className="text-body-md text-on-surface">
          이 기간의 요약을 다시 생성할까요? 오늘 생성 횟수 1회가 사용됩니다.
        </p>
        <p
          className={cn(
            "mt-2 text-body-md",
            summary?.editedContent
              ? "font-semibold text-error"
              : "text-on-surface-variant",
          )}
        >
          수정본이 있다면 사라집니다.
          {summary?.editedContent && " 현재 이 요약에는 수정본이 저장되어 있습니다."}
        </p>
      </Dialog>
    </div>
  );
}
