"use client";

// 마일스톤 등록·수정 다이얼로그 — PM·PL·admin 전용(PROJ-MILESTONES 헤더/행 액션).
//
// 등록과 수정을 한 컴포넌트로 두는 이유: 필드 구성(명칭·단계·납기)이 완전히 같다.
// 프로젝트 쪽은 등록 폼에만 있는 필드(PM 지정)와 수정 폼에만 없는 필드(코드·상태) 때문에
// 창을 갈랐지만, 여기는 가를 축이 없어 대상(milestone) 유무로만 갈린다.
//
// 호출부가 조건부 마운트한다 — 초기값이 곧 폼 상태다(ProjectCreateDialog와 같은 계약).
// 수정일 때는 바뀐 필드만 patch에 담는다.
//
// 완료 여부(done)는 이 폼에 없다 — 목록의 완료 스위치가 담당한다. 한 사실을 두 표면에서
// 고칠 수 있게 두면 어느 쪽이 최신인지 흐려진다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { createMilestone, updateMilestone } from "@/lib/data/mutations/milestones";
import type { Milestone } from "@/lib/types";
import {
  MILESTONE_NAME_MAX,
  MILESTONE_PHASES,
  MILESTONE_PHASE_DESC,
  MILESTONE_PHASE_LABEL,
  type MilestonePhase,
} from "./milestone-format";
import "../projects.css";

interface MilestoneFormDialogProps {
  projectId: string;
  /** 없으면 등록, 있으면 그 마일스톤 수정 */
  milestone?: Milestone;
  onClose: () => void;
}

export function MilestoneFormDialog({
  projectId,
  milestone,
  onClose,
}: MilestoneFormDialogProps) {
  const toast = useToast();
  const editing = milestone !== undefined;
  const [name, setName] = useState(milestone?.name ?? "");
  const [phase, setPhase] = useState<MilestonePhase>(milestone?.phase ?? "REQ");
  const [dueDate, setDueDate] = useState(milestone?.dueDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > MILESTONE_NAME_MAX) {
      setError(`마일스톤 명칭은 1~${MILESTONE_NAME_MAX}자여야 합니다.`);
      return;
    }
    setError(null);

    setSaving(true);
    try {
      if (milestone) {
        const patch: Partial<Pick<Milestone, "name" | "phase" | "dueDate">> = {};
        if (trimmed !== milestone.name) patch.name = trimmed;
        if (phase !== milestone.phase) patch.phase = phase;
        // 빈 문자열은 "납기 지움"이므로 null로 보낸다(due_date는 nullable — 0770)
        const nextDue = dueDate || null;
        if (nextDue !== milestone.dueDate) patch.dueDate = nextDue;
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        await updateMilestone(milestone.id, patch);
        toast.success("마일스톤을 저장했습니다.");
      } else {
        await createMilestone(projectId, {
          name: trimmed,
          phase,
          dueDate: dueDate || undefined,
        });
        toast.success(`마일스톤 '${trimmed}'을(를) 추가했습니다.`);
      }
      onClose();
    } catch (err) {
      toast.apiError(
        err,
        editing
          ? "마일스톤을 저장하지 못했습니다."
          : "마일스톤을 추가하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "마일스톤 수정" : "마일스톤 추가"}
      icon={editing ? "edit_calendar" : "flag"}
      size="md"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {editing ? "저장" : "추가"}
          </Button>
        </>
      }
    >
      <div className="project-form">
        <TextField
          label="명칭"
          required
          placeholder="예: 요구사항 확정"
          value={name}
          maxLength={MILESTONE_NAME_MAX}
          error={error}
          supportingText={`${name.trim().length}/${MILESTONE_NAME_MAX}자`}
          autoFocus
          disabled={saving}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />

        <div className="project-form__grid">
          <Select
            label="단계"
            required
            value={phase}
            disabled={saving}
            supportingText={MILESTONE_PHASE_DESC[phase]}
            onChange={(e) => setPhase(e.target.value as MilestonePhase)}
          >
            {MILESTONE_PHASES.map((p) => (
              <option key={p} value={p}>
                {MILESTONE_PHASE_LABEL[p]} — {MILESTONE_PHASE_DESC[p]}
              </option>
            ))}
          </Select>

          <TextField
            label="납기"
            type="date"
            value={dueDate}
            disabled={saving}
            supportingText="비워 두면 '납기 미정'으로 표시됩니다."
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
      </div>
    </Dialog>
  );
}
