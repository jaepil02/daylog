"use client";

// 슬롯 기록 작성·편집 다이얼로그 (F-LOG-02) — 단일 슬롯과 연속 범위(F-LOG-03)를 함께 처리한다.
// 저장은 즉시 닫고 백그라운드 반영(낙관적 UI) — 실패 시 apiError 토스트 (F-LOG-06).

import { useMemo, useState } from "react";
import type { Category, Task, WorkLog } from "@/lib/types";
import { TASK_STATUS_LABEL } from "@/lib/types";
import {
  deleteWorkLog,
  upsertWorkLog,
  upsertWorkLogRange,
} from "@/lib/data/mutations/worklog";
import { createTask } from "@/lib/data/mutations/tasks";
import { useTaskCreateTeams } from "@/components/board/useTaskCreateTeams";
import { formatMinutes, slotEndHm, slotIso } from "@/lib/time";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import "./SlotEditDialog.css";

const MEMO_MAX = 500;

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
  // 마운트 시점의 프리필이 곧 초기 상태다.
  // 보관된 카테고리를 가리키던 기록은 선택 없음으로 떨어뜨린다.
  const [categoryId, setCategoryId] = useState(() =>
    initialLog?.categoryId &&
    categories.some((c) => c.id === initialLog.categoryId)
      ? initialLog.categoryId
      : "",
  );
  const [memo, setMemo] = useState(() => initialLog?.memo ?? "");
  const [taskId, setTaskId] = useState(() => initialLog?.taskId ?? "");
  const [error, setError] = useState<string | null>(null);
  // 타임테이블 업무 생성(F-BOARD-24) — 보드를 거치지 않고 제목만으로 태스크를 만들어 이 슬롯에 연결.
  // 생성한 태스크는 tasks prop(마운트 스냅샷)에 없으므로 로컬로 들고 옵션에 얹는다.
  // 신 스키마의 tasks_insert는 **리더·admin 단일 분기**라 팀원 세션에는 이 표면을 내지 않는다
  // (버튼을 남기면 누를 때마다 board.create_forbidden 토스트만 뜬다).
  const { defaultTeamId: createTeamId, canCreate: canCreateTask } =
    useTaskCreateTeams();
  const [creating, setCreating] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [createdTask, setCreatedTask] = useState<Task | null>(null);

  /**
   * 대기·예정·진행 태스크 + 현재 연결 태스크(상태 무관).
   *
   * BACKLOG를 포함하는 이유: 기록을 연결하면 auto_start_task 트리거가 BACKLOG/PLANNED를
   * IN_PROGRESS로 자동 전이시킨다(F-BOARD-22, 07_screen/05_worklog:74). 즉 **BACKLOG는
   * "연결하면 곧 착수되는" 정상 대상**인데 목록에서 빼면 그 경로를 UI가 막아 버려,
   * 사용자가 착수를 위해 칸반에서 상태를 먼저 손대야 한다 — 트리거를 둔 의미가 없어진다.
   * DONE만 제외한다(완료 태스크는 전이 대상이 아니다).
   */
  const linkedTaskId = initialLog?.taskId ?? null;
  const taskOptions = useMemo(() => {
    const selectable = tasks.filter(
      (t) =>
        t.status === "IN_PROGRESS" ||
        t.status === "PLANNED" ||
        t.status === "BACKLOG",
    );
    const extras: Task[] = [];
    // 방금 만든 태스크는 스냅샷에 없어 옵션에 얹어야 값이 사라지지 않는다
    if (createdTask && !selectable.some((t) => t.id === createdTask.id)) {
      extras.push(createdTask);
    }
    const linked = linkedTaskId
      ? tasks.find((t) => t.id === linkedTaskId)
      : null;
    if (
      linked &&
      linked.id !== createdTask?.id &&
      !selectable.some((t) => t.id === linked.id)
    ) {
      extras.push(linked);
    }
    return [...extras, ...selectable];
  }, [tasks, linkedTaskId, createdTask]);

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
      // team_id는 **호출부가 넘긴다**: 신 스키마에서 tasks.team_id가 NOT NULL이 됐고
      // 이를 채우던 트리거가 사라졌다(db_migration/0040_tasks_team_required_fix.sql).
      // 이 슬롯 저장 시 work_log에 task_id가 실려 auto_start_task가 IN_PROGRESS로 전이시킨다.
      const task = await createTask({ title, teamId: createTeamId });
      setCreatedTask(task);
      setTaskId(task.id);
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

  const canCopyPrev = Boolean(
    prevLog?.categoryId && categories.some((c) => c.id === prevLog.categoryId),
  );

  function handleCopyPrev() {
    if (!prevLog?.categoryId) return;
    setCategoryId(prevLog.categoryId);
    setMemo(prevLog.memo ?? "");
    setTaskId(prevLog.taskId ?? "");
    setError(null);
  }

  function handleSave() {
    if (!categoryId) {
      setError("카테고리를 선택해 주세요.");
      return;
    }
    const payload = {
      categoryId,
      memo: memo.trim() || null,
      taskId: taskId || null,
    };
    // 낙관적 UI — 즉시 닫고 백그라운드 반영, 실패 시 토스트
    onClose();
    const request =
      hms.length > 1
        ? upsertWorkLogRange({
            loggedAts: hms.map((hm) => slotIso(date, hm)),
            ...payload,
          })
        : upsertWorkLog({ loggedAt: slotIso(date, startHm), ...payload });
    request.catch((err) => toast.apiError(err, "기록을 저장하지 못했습니다."));
  }

  function handleDelete() {
    onClose();
    Promise.all(hms.map((hm) => deleteWorkLog(slotIso(date, hm)))).catch(
      (err) => toast.apiError(err, "기록을 삭제하지 못했습니다."),
    );
  }

  return (
    <Dialog open onClose={onClose} title={title} icon="edit_note" showClose>
      <div className="slot-edit">
        {overwriteCount > 0 && (
          <p className="slot-edit__warn">
            범위에 기존 기록 {overwriteCount}개가 포함되어 있어 저장 시
            덮어써집니다.
          </p>
        )}

        <div className="slot-edit__section">
          <span className="slot-edit__label">카테고리</span>
          <div className="slot-edit__chips" role="radiogroup" aria-label="카테고리 선택">
            {categories.map((c) => (
              <Chip
                key={c.id}
                selected={categoryId === c.id}
                role="radio"
                aria-checked={categoryId === c.id}
                onClick={() => {
                  setCategoryId(c.id);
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
          rows={3}
          maxLength={MEMO_MAX}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="무엇을 했나요? (선택)"
          supportingText={`${memo.length}/${MEMO_MAX}`}
        />

        <div className="slot-edit__task">
          <Select
            label="태스크 연결"
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
          >
            <option value="">연결 안 함</option>
            {taskOptions.map((t) => (
              <option key={t.id} value={t.id}>
                [{TASK_STATUS_LABEL[t.status]}] {t.title}
              </option>
            ))}
          </Select>

          {/* 타임테이블 업무 생성(F-BOARD-24) — 보드를 거치지 않는 진입점(리더·admin 전용) */}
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

        <div className="slot-edit__actions">
          <div className="slot-edit__actions-left">
            <Button
              variant="text"
              size="sm"
              icon="content_copy"
              disabled={!canCopyPrev}
              onClick={handleCopyPrev}
              title="시간상 직전에 기록한 내용을 불러옵니다"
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
