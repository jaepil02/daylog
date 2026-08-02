"use client";

// 슬롯 기록 작성·편집 다이얼로그 (F-LOG-02·03·04) — 단일 슬롯과 연속 범위(F-LOG-03)를
// 함께 처리하고, 한 슬롯에 **항목 여러 개(동시 진행 업무)** 를 담는다(2026-07-27 전환).
// 저장은 즉시 닫고 백그라운드 반영(낙관적 UI) — 실패 시 apiError 토스트 (F-LOG-06).
//
// 다중 항목 UX(무스크롤 수납 — UI 원칙 1·6):
//  - 항목이 1개면 **기존 단일 폼과 똑같이** 보인다 — 점진 노출이라 흔한 경우의 비용이 0이다.
//  - 항목이 2개 이상이면 상단에 압축 행 목록(카테고리 점·태스크·메모 미리보기)이 서고,
//    아래 편집기는 **활성 항목 하나만** 편집한다 — 폼을 N벌 쌓지 않아 팝업 높이가 유계다.
//  - 항목 추가·삭제·전환·새 태스크 생성 모두 같은 레이어의 제자리 전환이다(팝업 내 팝업 금지).
//  - **항목 수 상한을 두지 않는다**(효율 산식 v5 · 2026-07-27). 상한의 존재 이유는 한 슬롯의
//    30분이 항목 수만큼 팽창하는 것을 막는 데 있었는데, v5가 슬롯 30분을 생산성 가중치에
//    비례 배분하면서 항목을 늘려도 공수 성분이 커지지 않는다 — 막을 근거가 사라졌다.
//    DB의 work_log_entries_limit_guard도 상한 검사를 버리고 건너뜀 슬롯 가드만 남긴다.

import { useMemo, useState } from "react";
import type { Category, Task, WorkLog, WorkLogEntry } from "@/lib/types";
import { TASK_STATUS_LABEL } from "@/lib/types";
import {
  deleteWorkLog,
  upsertWorkLog,
  upsertWorkLogRange,
  type WorkLogEntryInput,
} from "@/lib/data/mutations/worklog";
import { createTask } from "@/lib/data/mutations/tasks";
import { useMyProjects, useProfile } from "@/lib/data/queries";
import { useTaskCreateTeams } from "@/components/board/useTaskCreateTeams";
import { formatMinutes, slotEndHm, slotIso } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import "./SlotEditDialog.css";

const MEMO_MAX = 500;

/** 편집 중 항목 초안 — 빈 문자열이 "미선택"이다(저장 시 검증·null 변환) */
interface EntryDraft {
  categoryId: string;
  memo: string;
  taskId: string;
  /** 프로젝트 직접 지정(D6) — taskId가 있으면 서버가 태스크에서 강제 상속해 무시된다 */
  projectId: string;
}

const EMPTY_DRAFT: EntryDraft = {
  categoryId: "",
  memo: "",
  taskId: "",
  projectId: "",
};

interface SlotEditDialogProps {
  date: string;
  /** 편집 대상 슬롯 시각들(정렬 상태) — 1개=단일, 2개 이상=연속 범위 */
  hms: string[];
  /** 기존 기록 편집 시 초기값 */
  initialLog?: WorkLog | null;
  /** 직전 기록 복사(F-LOG-08) 소스 */
  prevLog?: WorkLog | null;
  /** 활성 카테고리만 */
  categories: Category[];
  tasks: Task[];
  /** 새 범위 입력 시 덮어써질 기존 기록 슬롯 수 */
  overwriteCount?: number;
  onClose: () => void;
}

/**
 * 열려 있는 동안만 마운트되는 폼이다 — **호출부가 `{edit && <SlotEditDialog key={…} …/>}`로
 * 조건부 마운트한다**(WeekCanvas 참조). 대상 슬롯이 바뀌면 key가 바뀌어 폼이 새 초기값으로
 * 다시 서므로 "열릴 때 초기화"를 이펙트로 되맞출 필요가 없다.
 */
export function SlotEditDialog({
  date,
  hms,
  initialLog = null,
  prevLog = null,
  categories,
  tasks,
  overwriteCount = 0,
  onClose,
}: SlotEditDialogProps) {
  const toast = useToast();
  const myId = useProfile()?.id ?? null;
  // D6 — 프로젝트 직접 지정 후보(내 활성 투입). 0건이면 셀렉트 자체를 내지 않는다.
  const { data: myProjectsData } = useMyProjects();
  const myProjects = myProjectsData ?? [];

  // 보관된 카테고리를 가리키던 항목은 카테고리 미선택으로 떨어뜨린다(재선택 유도)
  const toDraft = (e: WorkLogEntry): EntryDraft => ({
    categoryId: categories.some((c) => c.id === e.categoryId)
      ? e.categoryId
      : "",
    memo: e.memo ?? "",
    taskId: e.taskId ?? "",
    projectId: e.projectId ?? "",
  });

  const [drafts, setDrafts] = useState<EntryDraft[]>(() =>
    initialLog && initialLog.entries.length > 0
      ? initialLog.entries.map(toDraft)
      : [EMPTY_DRAFT],
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // 타임테이블 업무 생성(F-BOARD-15) — 보드를 거치지 않고 제목만으로 만들어 활성 항목에 연결.
  // 신 스키마의 tasks_insert는 리더·admin 단일 분기라 팀원 세션에는 이 표면을 내지 않는다.
  const { defaultTeamId: createTeamId, canCreate: canCreateTask } =
    useTaskCreateTeams();
  const [creating, setCreating] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  /** 이 다이얼로그에서 만든 태스크들 — tasks prop(마운트 스냅샷)에 없어 옵션에 얹는다 */
  const [createdTasks, setCreatedTasks] = useState<Task[]>([]);

  const active = drafts[activeIdx] ?? drafts[0];

  const updateActive = (patch: Partial<EntryDraft>) => {
    setDrafts((prev) =>
      prev.map((d, i) => (i === activeIdx ? { ...d, ...patch } : d)),
    );
  };

  const addEntry = () => {
    setDrafts((prev) => [...prev, EMPTY_DRAFT]);
    setActiveIdx(drafts.length);
    setError(null);
  };

  const removeEntry = (idx: number) => {
    if (drafts.length <= 1) return;
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
    setActiveIdx((prev) => {
      if (idx < prev) return prev - 1;
      return Math.min(prev, drafts.length - 2);
    });
    setError(null);
  };

  /**
   * 활성 항목의 태스크 선택지 — **본인 담당** 대기·예정·진행 태스크
   * + 이 다이얼로그에서 만든 태스크 + 초안이 이미 가리키는 태스크(상태 무관).
   *
   * 본인 담당만인 이유: work_log_entries의 태스크 연결은 복합 FK
   * (user_id, task_id) → tasks(user_id, id)다(0050) — 타인 담당 태스크는 DB가 거부한다.
   * BACKLOG 포함 이유: 연결 시 auto_start_task 트리거가 진행으로 자동 전이한다(F-BOARD-22).
   * **다른 항목이 이미 고른 태스크는 숨기지 않고 비활성으로 보여 준다** — 같은 슬롯 중복
   * 연결은 DB가 log.duplicate_task_entry로 거부하므로 선택은 막되, 목록에서 아예 빼면
   * 방금 만들어 연결한 태스크가 다음 항목에서 "안 보여" 갱신 실패처럼 읽힌다
   * (2026-07-27 사용자 보고 — 존재는 보이고 사유가 설명돼야 한다).
   */
  const taskOptions = useMemo(() => {
    const selectable = tasks.filter(
      (t) =>
        t.userId === myId &&
        (t.status === "IN_PROGRESS" ||
          t.status === "PLANNED" ||
          t.status === "BACKLOG"),
    );
    const referenced = drafts
      .map((d) => d.taskId)
      .filter(Boolean)
      .map((id) => tasks.find((t) => t.id === id))
      .filter((t): t is Task => Boolean(t));
    const seen = new Set<string>();
    const pool: Task[] = [];
    for (const t of [...createdTasks, ...referenced, ...selectable]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      pool.push(t);
    }
    const chosenByOthers = new Set(
      drafts.filter((_, i) => i !== activeIdx).map((d) => d.taskId),
    );
    return pool.map((t) => ({
      task: t,
      linkedElsewhere: chosenByOthers.has(t.id),
    }));
  }, [tasks, myId, drafts, activeIdx, createdTasks]);

  async function handleCreateTask() {
    const title = newTaskTitle.trim();
    if (!title) return;
    if (!createTeamId) {
      toast.error("태스크를 만들 팀이 없습니다.");
      return;
    }
    setCreating(true);
    try {
      // 제목만으로 생성(나머지는 상세에서 보완) — 담당자 본인·상태 BACKLOG.
      // team_id는 호출부가 넘긴다(신 스키마 tasks.team_id NOT NULL — 0040).
      const task = await createTask({ title, teamId: createTeamId });
      setCreatedTasks((prev) => [...prev, task]);
      updateActive({ taskId: task.id });
      setNewTaskTitle("");
      setAddingTask(false);
      toast.success("태스크를 만들어 연결했습니다.");
    } catch (err) {
      toast.apiError(err, "태스크를 만들지 못했습니다.");
    } finally {
      setCreating(false);
    }
  }

  if (hms.length === 0) return null;

  const startHm = hms[0];
  const endHm = slotEndHm(hms[hms.length - 1]);
  const title =
    hms.length > 1
      ? `${startHm} ~ ${endHm} · ${formatMinutes(hms.length * 30)}`
      : `${startHm} ~ ${endHm} 기록`;

  const copyableEntries = (prevLog?.entries ?? []).filter((e) =>
    categories.some((c) => c.id === e.categoryId),
  );
  const canCopyPrev = copyableEntries.length > 0;

  function handleCopyPrev() {
    if (copyableEntries.length === 0) return;
    // 직전 슬롯의 **항목 전체**를 복사한다 — 동시 진행 구성이 그대로 이어진다
    setDrafts(copyableEntries.map(toDraft));
    setActiveIdx(0);
    setError(null);
  }

  function handleSave() {
    for (let i = 0; i < drafts.length; i += 1) {
      if (!drafts[i].categoryId) {
        setActiveIdx(i);
        setError(
          drafts.length > 1
            ? `항목 ${i + 1}의 카테고리를 선택해 주세요.`
            : "카테고리를 선택해 주세요.",
        );
        return;
      }
    }
    const entries: WorkLogEntryInput[] = drafts.map((d) => ({
      categoryId: d.categoryId,
      memo: d.memo.trim() || null,
      taskId: d.taskId || null,
      // D6 — 태스크가 있으면 서버가 그 태스크에서 강제 상속하므로 값을 실어도 무시된다
      projectId: d.projectId || null,
    }));
    // 낙관적 UI — 즉시 닫고 백그라운드 반영, 실패 시 토스트
    onClose();
    const request =
      hms.length > 1
        ? upsertWorkLogRange({
            loggedAts: hms.map((hm) => slotIso(date, hm)),
            entries,
          })
        : upsertWorkLog({ loggedAt: slotIso(date, startHm), entries });
    request.catch((err) => toast.apiError(err, "기록을 저장하지 못했습니다."));
  }

  function handleDelete() {
    onClose();
    Promise.all(hms.map((hm) => deleteWorkLog(slotIso(date, hm)))).catch(
      (err) => toast.apiError(err, "기록을 삭제하지 못했습니다."),
    );
  }

  const catById = new Map(categories.map((c) => [c.id, c]));
  const taskTitleOf = (taskId: string): string | null =>
    taskId
      ? ([...createdTasks, ...tasks].find((t) => t.id === taskId)?.title ??
        null)
      : null;

  return (
    <Dialog open onClose={onClose} title={title} icon="edit_note" showClose>
      <div className="slot-edit">
        {overwriteCount > 0 && (
          <p className="slot-edit__warn">
            범위에 기존 기록 {overwriteCount}개가 포함되어 있어 저장 시
            덮어써집니다.
          </p>
        )}

        {/* ── 항목 행 목록 — 2개 이상일 때만. 클릭=활성 전환, 편집은 아래 편집기 하나로 ── */}
        {drafts.length > 1 && (
          <div className="slot-edit__entries" role="tablist" aria-label="기록 항목">
            {drafts.map((d, i) => {
              const cat = d.categoryId ? catById.get(d.categoryId) : undefined;
              const taskTitle = taskTitleOf(d.taskId);
              return (
                <div
                  key={i}
                  className={cn(
                    "slot-edit__entry-row",
                    i === activeIdx && "slot-edit__entry-row--active",
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={i === activeIdx}
                    className="slot-edit__entry-main"
                    onClick={() => {
                      setActiveIdx(i);
                      setError(null);
                    }}
                  >
                    <span
                      className="slot-edit__dot"
                      style={{ background: cat?.color ?? "var(--color-outline)" }}
                    />
                    <span className="slot-edit__entry-cat">
                      {cat?.name ?? "카테고리 미선택"}
                    </span>
                    {taskTitle && (
                      <span className="slot-edit__entry-task">
                        <Icon name="assignment" size={12} />
                        {taskTitle}
                      </span>
                    )}
                    {d.memo.trim() && (
                      <span className="slot-edit__entry-memo">
                        {d.memo.trim()}
                      </span>
                    )}
                  </button>
                  <IconButton
                    icon="close"
                    label={`항목 ${i + 1} 삭제`}
                    size="sm"
                    onClick={() => removeEntry(i)}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="slot-edit__section">
          <span className="slot-edit__label">
            카테고리
            {drafts.length > 1 && (
              <span className="slot-edit__label-idx">
                — 항목 {activeIdx + 1} 편집 중
              </span>
            )}
          </span>
          <div className="slot-edit__chips" role="radiogroup" aria-label="카테고리 선택">
            {categories.map((c) => (
              <Chip
                key={c.id}
                selected={active.categoryId === c.id}
                role="radio"
                aria-checked={active.categoryId === c.id}
                onClick={() => {
                  updateActive({ categoryId: c.id });
                  setError(null);
                }}
              >
                <span
                  className="slot-edit__dot"
                  style={{ background: c.color }}
                />
                {c.name}
              </Chip>
            ))}
          </div>
          {error && <p className="slot-edit__error">{error}</p>}
        </div>

        <TextArea
          label="메모"
          rows={drafts.length > 1 ? 2 : 3}
          maxLength={MEMO_MAX}
          value={active.memo}
          onChange={(e) => updateActive({ memo: e.target.value })}
          placeholder="무엇을 했나요? (선택)"
          supportingText={`${active.memo.length}/${MEMO_MAX}`}
        />

        {/* D6 — 태스크를 고른 항목은 프로젝트를 서버가 그 태스크에서 자동 상속하므로
            셀렉트를 아예 내지 않는다. 후보(내 활성 투입) 0건이어도 무의미한 컨트롤이라 미노출. */}
        {!active.taskId && myProjects.length > 0 && (
          <Select
            label="프로젝트"
            value={active.projectId}
            supportingText="선택하지 않으면 간접 업무로 기록됩니다."
            onChange={(e) => updateActive({ projectId: e.target.value })}
          >
            <option value="">선택 안 함(간접 업무)</option>
            {myProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
        )}

        <div className="slot-edit__task">
          <Select
            label="태스크 연결"
            value={active.taskId}
            onChange={(e) => updateActive({ taskId: e.target.value })}
          >
            <option value="">연결 안 함</option>
            {taskOptions.map(({ task: t, linkedElsewhere }) => (
              <option key={t.id} value={t.id} disabled={linkedElsewhere}>
                [{TASK_STATUS_LABEL[t.status]}] {t.title}
                {linkedElsewhere ? " — 이 슬롯의 다른 항목에 연결됨" : ""}
              </option>
            ))}
          </Select>

          {/* 타임테이블 업무 생성(F-BOARD-15) — 보드를 거치지 않는 진입점(리더·admin 전용) */}
          {canCreateTask &&
            (addingTask ? (
              <div className="slot-edit__newtask">
                <TextField
                  label="새 태스크 제목"
                  placeholder="무엇을 하나요?"
                  value={newTaskTitle}
                  maxLength={100}
                  autoFocus
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateTask();
                    } else if (e.key === "Escape") {
                      setAddingTask(false);
                      setNewTaskTitle("");
                    }
                  }}
                />
                <div className="slot-edit__newtask-actions">
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => {
                      setAddingTask(false);
                      setNewTaskTitle("");
                    }}
                    disabled={creating}
                  >
                    취소
                  </Button>
                  <Button
                    size="sm"
                    icon="add"
                    loading={creating}
                    disabled={!newTaskTitle.trim()}
                    onClick={() => void handleCreateTask()}
                  >
                    만들기
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="slot-edit__newtask-toggle"
                onClick={() => setAddingTask(true)}
              >
                <Icon name="add_task" size={16} />
                새 태스크 만들어 연결
              </button>
            ))}
        </div>

        {/* ── 동시 진행 항목 추가 (미팅 요구 1) — 개수 상한 없음(효율 산식 v5) ── */}
        <button
          type="button"
          className="slot-edit__add-entry"
          title="같은 30분에 동시에 진행한 업무를 항목으로 추가합니다"
          onClick={addEntry}
        >
          <Icon name="playlist_add" size={16} />
          동시 진행 항목 추가
          <span className="slot-edit__add-entry-count">{drafts.length}개</span>
        </button>

        <div className="slot-edit__actions">
          <div className="slot-edit__actions-left">
            <Button
              variant="text"
              size="sm"
              icon="content_copy"
              disabled={!canCopyPrev}
              onClick={handleCopyPrev}
              title="시간상 직전에 기록한 내용(항목 전체)을 불러옵니다"
            >
              직전 기록 복사
            </Button>
          </div>
          <div className="slot-edit__actions-right">
            {initialLog && (
              <Button variant="danger-text" icon="delete" onClick={handleDelete}>
                삭제
              </Button>
            )}
            <Button variant="text" onClick={onClose}>
              취소
            </Button>
            <Button icon="check" onClick={handleSave}>
              저장
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
