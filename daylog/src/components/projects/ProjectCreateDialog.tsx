"use client";

// 프로젝트 등록 다이얼로그 — admin 전용(PROJ-LIST 헤더 액션).
//
// 호출부가 `{open && <ProjectCreateDialog …/>}`로 **조건부 마운트**한다(TaskCreateDialog와
// 같은 계약) — 아래 useState 초기값이 곧 폼의 초기 상태라 "열릴 때 초기화" 이펙트가 없다.
//
// 코드(code)는 폼에 두지 않는다: P{YY}-{NNN} 순번은 create_project RPC가 원자적으로
// 채번한다(0700 설계 ③). 고를 수 없는 값을 고를 수 있는 것처럼 보이는 입력을 두지 않는다.
//
// 무스크롤(§3-1): size="lg" 폭에 2열 격자로 접어 행 수를 줄인다 — Dialog는
// max-height:min(85dvh,720px) + overflow:hidden이라 넘치면 스크롤이 아니라 잘린다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { createProject } from "@/lib/data/mutations/projects";
import { EmployeeSelect } from "./EmployeeSelect";
import "./projects.css";

/** projects_name_len_chk / projects_client_len_chk / projects_desc_len_chk (0700) */
const NAME_MAX = 50;
const CLIENT_MAX = 50;
const DESC_MAX = 500;

interface ProjectCreateDialogProps {
  onClose: () => void;
  /** 등록 직후 이동 등 후처리 — 생성된 프로젝트 id를 넘긴다 */
  onCreated?: (projectId: string) => void;
}

export function ProjectCreateDialog({
  onClose,
  onCreated,
}: ProjectCreateDialogProps) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [managerId, setManagerId] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<{
    name?: string;
    period?: string;
    manager?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    const next: typeof errors = {};
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      next.name = `프로젝트명은 1~${NAME_MAX}자여야 합니다.`;
    }
    // 기간은 둘 다 선택했을 때만 순서를 본다(projects_period_chk와 같은 조건)
    if (startDate && endDate && endDate < startDate) {
      next.period = "종료일은 시작일과 같거나 뒤여야 합니다.";
    }
    if (!managerId) {
      next.manager = "PM을 지정해 주세요.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const created = await createProject({
        name: trimmed,
        clientName: clientName.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        managerId,
        description: description.trim() || undefined,
      });
      toast.success(`프로젝트 '${created.name}'을(를) 등록했습니다. (${created.code})`);
      onCreated?.(created.id);
      onClose();
    } catch (err) {
      toast.apiError(err, "프로젝트를 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="프로젝트 등록"
      icon="create_new_folder"
      size="lg"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          {/* 연타 방지 — loading이 disabled를 함께 건다(Button.tsx) */}
          <Button loading={saving} onClick={() => void submit()}>
            등록
          </Button>
        </>
      }
    >
      <div className="project-form">
        <TextField
          label="프로젝트명"
          required
          placeholder="예: 사내 포털 고도화"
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
          <EmployeeSelect
            label="PM"
            required
            value={managerId}
            error={errors.manager ?? null}
            supportingText="프로젝트 관리·투입 승인을 맡습니다."
            disabled={saving}
            onChange={(id) => setManagerId(id)}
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
            // 같은 사유를 두 필드에 두 번 읽히지 않도록 메시지는 시작일 쪽에만 둔다
            supportingText="기간은 나중에 바꿀 수 있습니다."
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        <TextArea
          label="설명"
          placeholder="범위·목표를 간단히 적어 두세요 (선택)"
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
