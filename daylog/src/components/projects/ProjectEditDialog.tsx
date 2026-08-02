"use client";

// 프로젝트 정보 수정 다이얼로그 — 이름·고객사·기간·설명.
//
// 코드(code)·상태(status)·PM(manager_id)은 **이 폼에 없다**: 코드는 채번 결과라 불변이고,
// 상태 전환과 PM 지정은 별도 admin 경로(0710 projects_column_guard)라 여기 섞으면
// "고칠 수 있는 것"의 경계가 흐려진다. 상태 전환은 상세 헤더의 상태 메뉴가 담당한다.
//
// 호출부가 조건부 마운트한다(`{editing && <ProjectEditDialog …/>}`) — 초기값이 곧 폼 상태다.
// 바뀐 필드만 patch에 담아 보낸다(계약: updateProject(id, patch)).

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import {
  updateProject,
  type UpdateProjectPatch,
} from "@/lib/data/mutations/projects";
import type { Project } from "@/lib/types";
import "./projects.css";

const NAME_MAX = 50;
const CLIENT_MAX = 50;
const DESC_MAX = 500;

interface ProjectEditDialogProps {
  project: Project;
  onClose: () => void;
}

export function ProjectEditDialog({ project, onClose }: ProjectEditDialogProps) {
  const toast = useToast();
  const [name, setName] = useState(project.name);
  const [clientName, setClientName] = useState(project.clientName ?? "");
  const [startDate, setStartDate] = useState(project.startDate ?? "");
  const [endDate, setEndDate] = useState(project.endDate ?? "");
  const [description, setDescription] = useState(project.description ?? "");
  const [errors, setErrors] = useState<{ name?: string; period?: string }>({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmedName = name.trim();
    const next: typeof errors = {};
    if (trimmedName.length < 1 || trimmedName.length > NAME_MAX) {
      next.name = `프로젝트명은 1~${NAME_MAX}자여야 합니다.`;
    }
    if (startDate && endDate && endDate < startDate) {
      next.period = "종료일은 시작일과 같거나 뒤여야 합니다.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    // 빈 문자열은 "지움"이므로 null로 보낸다 — ""를 그대로 보내면 CHECK(1자 이상)에 걸린다
    const nextClient = clientName.trim() || null;
    const nextStart = startDate || null;
    const nextEnd = endDate || null;
    const nextDesc = description.trim() || null;

    const patch: UpdateProjectPatch = {};
    if (trimmedName !== project.name) patch.name = trimmedName;
    if (nextClient !== project.clientName) patch.clientName = nextClient;
    if (nextStart !== project.startDate) patch.startDate = nextStart;
    if (nextEnd !== project.endDate) patch.endDate = nextEnd;
    if (nextDesc !== project.description) patch.description = nextDesc;

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      await updateProject(project.id, patch);
      toast.success("프로젝트 정보를 수정했습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "프로젝트 정보를 수정하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="프로젝트 정보 수정"
      icon="edit"
      size="lg"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            저장
          </Button>
        </>
      }
    >
      <div className="project-form">
        <p className="project-form__meta">
          코드 <strong>{project.code}</strong> · 코드와 PM·상태는 이 창에서 바꾸지 않습니다.
        </p>

        <TextField
          label="프로젝트명"
          required
          value={name}
          maxLength={NAME_MAX}
          error={errors.name ?? null}
          supportingText={`${name.trim().length}/${NAME_MAX}자`}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />

        <div className="project-form__grid">
          <TextField
            label="고객사"
            placeholder="비워 두면 사내 과제로 표시됩니다"
            value={clientName}
            maxLength={CLIENT_MAX}
            onChange={(e) => setClientName(e.target.value)}
          />
          <TextField
            label="시작일"
            type="date"
            value={startDate}
            error={errors.period ?? null}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <TextField
            label="종료일"
            type="date"
            value={endDate}
            supportingText="비우면 기간 미정으로 표시됩니다."
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        <TextArea
          label="설명"
          rows={3}
          value={description}
          maxLength={DESC_MAX}
          supportingText={`${description.length}/${DESC_MAX}자`}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
    </Dialog>
  );
}
