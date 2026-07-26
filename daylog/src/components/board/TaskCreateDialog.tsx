"use client";

// 태스크 생성 모달 — 팀·제목(필수)·설명·상태·우선순위·마감일·제한 시간·난이도 (F-BOARD-02)
//
// 신 스키마 이식(2026-07-26):
//  - **유형(type)·프로젝트(project_id) 입력이 사라졌다** — 두 컬럼이 신 tasks에 없다
//    (PROJ 도메인은 범위 밖, 유형 축은 폐지). 그리드는 남은 필드로 재배치했다.
//  - **팀 선택이 생겼다**: tasks.team_id가 NOT NULL이고 이를 채우는 트리거가 없어
//    호출부가 팀 uuid를 넘겨야 한다(useTaskCreateTeams 주석 참조). 고를 팀이 하나면
//    셀렉트를 내지 않고 자동 선택한다.
//  - **생성은 리더·admin 전용**이다(tasks_insert 단일 분기) — 팀원 세션에는 호출부
//    ((views)/layout.tsx)가 버튼 자체를 렌더하지 않는다. 그래서 종전의 "비리더는 난이도·
//    제한 시간을 못 넣는다" 분기가 도달 불가가 되어 함께 걷어냈다.
//
// 담당자 셀렉트는 리더가 팀원을 지정하면 tasks INSERT의 user_id가 그 팀원이 되고,
// created_by는 컬럼 DEFAULT auth.uid()가 채운다(F-TEAM-03 / TM-08).

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { useTeamMemberOptions } from "@/components/team/useTeamMemberOptions";
import { useTaskCreateTeams } from "@/components/board/useTaskCreateTeams";
import { createTask } from "@/lib/data/mutations/tasks";
import { useProfile } from "@/lib/data/queries";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type TaskDifficulty,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/types";
import { DifficultyStars } from "./DifficultyStars";

interface TaskCreateDialogProps {
  onClose: () => void;
  /** 생성 직후 열 상세 — 허브가 제자리 다이얼로그로 이어 연다(선택) */
  onCreated?: (taskId: string) => void;
}

/**
 * 열려 있는 동안만 마운트되는 폼이다 — **호출부가 `{open && <TaskCreateDialog …/>}`로
 * 조건부 마운트한다**((views)/layout.tsx 참조). LeaveDialog와 같은 계약이라 "열릴 때
 * 초기화"를 이펙트로 되맞출 필요가 없고, 아래 useState 초기값이 곧 폼의 초기 상태다.
 */
export function TaskCreateDialog({ onClose, onCreated }: TaskCreateDialogProps) {
  const toast = useToast();
  const profile = useProfile();
  const { teams, defaultTeamId } = useTaskCreateTeams();
  const { members: teamMembers, teamId: memberTeamId } = useTeamMemberOptions();

  /** 대상 팀 — null이면 아직 고르지 않음이라 기본값(첫 팀)을 따른다 */
  const [teamPick, setTeamPick] = useState<string | null>(null);
  const teamId = teamPick ?? defaultTeamId ?? "";
  /**
   * 담당자 — null이면 "아직 고르지 않음"이라 기본값(본인)을 따른다. 프로필 조회가
   * 마운트보다 늦게 끝나도 기본값이 비지 않도록 상태가 아니라 파생으로 둔다.
   * 리더가 명시적으로 팀원을 고를 때만 할당 태스크가 된다.
   */
  const [assigneePick, setAssigneePick] = useState<string | null>(null);
  const assignee = assigneePick ?? profile?.id ?? "";
  const [difficulty, setDifficulty] = useState<TaskDifficulty>(3);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>("BACKLOG");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [dueDate, setDueDate] = useState("");
  const [estimated, setEstimated] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [estimatedError, setEstimatedError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * 담당자 후보는 useTeamMemberOptions의 **리딩 첫 팀** 하나다. 고른 팀이 그 팀이
   * 아니면 후보 목록이 다른 팀 사람들이 되어 tasks_column_guard ②(담당자의 그 팀 소속)에
   * 걸린다 — 그럴 때는 셀렉트를 내지 않고 담당자를 본인으로 두고, 재지정은 상세에서 한다.
   */
  const canAssign = teamId !== "" && teamId === memberTeamId && teamMembers.length > 0;

  const submit = async () => {
    if (!teamId) {
      toast.error("태스크를 만들 팀이 없습니다.");
      return;
    }
    const trimmed = title.trim();
    if (trimmed.length < 1 || trimmed.length > 100) {
      setTitleError("제목은 1~100자여야 합니다.");
      return;
    }
    setTitleError(null);

    const est = estimated.trim() === "" ? null : Number(estimated);
    if (est !== null && (!Number.isInteger(est) || est <= 0)) {
      setEstimatedError("1 이상의 정수(분)를 입력하세요.");
      return;
    }
    setEstimatedError(null);

    setSaving(true);
    try {
      const created = await createTask({
        title: trimmed,
        teamId,
        description: description.trim() || null,
        status,
        priority,
        dueDate: dueDate || null,
        estimatedMinutes: est,
        difficulty,
        // 본인이면 생략해 컬럼 기본 경로(담당자 = 세션 사용자)를 그대로 탄다
        userId:
          canAssign && assignee && assignee !== profile?.id
            ? assignee
            : undefined,
      });
      toast.success("태스크를 추가했습니다.");
      onClose();
      onCreated?.(created.id);
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  // size="lg"(720px) — 개정된 Dialog는 상한 min(85dvh,720px)에 overflow:hidden이라 넘치면
  // 스크롤이 아니라 잘린다. 폭을 넓혀 필드를 3열로 접으면 행 수가 줄어 상한 안에 들어온다.
  return (
    <Dialog
      open
      onClose={onClose}
      title="태스크 추가"
      icon="add_task"
      size="lg"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            추가
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="제목"
          required
          placeholder="무엇을 해야 하나요?"
          value={title}
          maxLength={100}
          error={titleError}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />
        {/* 무스크롤 수납(UI 원칙 1) — 설명은 2줄로 두고 세부는 상세에서 이어 쓴다 */}
        <TextArea
          label="설명"
          placeholder="세부 내용을 적어 두세요 (선택)"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* 팀이 하나뿐이면 고를 것이 없다 — 셀렉트를 내지 않고 자동 선택한다 */}
          {teams.length > 1 && (
            <Select
              label="팀"
              className="sm:col-span-2 lg:col-span-3"
              value={teamId}
              supportingText="태스크가 소속될 팀입니다. 생성 후에는 바꿀 수 없습니다."
              onChange={(e) => {
                setTeamPick(e.target.value);
                setAssigneePick(null);
              }}
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            label="상태"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
          >
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Select
            label="우선순위"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
          >
            {(Object.keys(TASK_PRIORITY_LABEL) as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABEL[p]}
              </option>
            ))}
          </Select>
          <TextField
            label="마감일"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <TextField
            label="제한 시간(분)"
            type="number"
            min={1}
            step={30}
            placeholder="예: 90"
            value={estimated}
            error={estimatedError}
            trailing={
              <span className="text-body-sm text-on-surface-variant">분</span>
            }
            onChange={(e) => setEstimated(e.target.value)}
          />
          {canAssign && (
            <Select
              label="담당자"
              value={assignee}
              supportingText="팀원을 지정하면 할당 태스크로 생성됩니다."
              onChange={(e) => setAssigneePick(e.target.value)}
            >
              {/* 본인이 팀원 목록에 없을 수 있다(팀 미소속 ADMIN 등) — 기본값을 잃지 않게 둔다 */}
              {profile && !teamMembers.some((m) => m.userId === profile.id) && (
                <option value={profile.id}>{profile.displayName} (나)</option>
              )}
              {teamMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                  {m.userId === profile?.id ? " (나)" : ""}
                </option>
              ))}
            </Select>
          )}
          <div className="flex flex-col gap-1">
            <span className="text-label-md font-semibold text-on-surface-variant">
              난이도
            </span>
            <DifficultyStars value={difficulty} onChange={setDifficulty} />
            <span className="text-body-sm text-on-surface-variant">
              시간준수 상한에 반영됩니다.
            </span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
