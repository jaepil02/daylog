"use client";

// 인력 투입 다이얼로그 — PM·admin 전용(PROJ-MEMBERS 헤더 액션).
//
// 철수(제거)는 이 창을 쓰지 않는다. 표 행에서 제자리 확인으로 처리한다 —
// 팝업 안에 팝업을 띄우지 않는 규약(§3-1)과 AttachmentSection의 pendingDelete 선례.
//
// 후보 목록에서 **활성 투입자는 빼고 철수자는 남긴다**: PK가 (project_id, user_id)라
// 재투입은 새 행이 아니라 left_at을 되돌리는 UPDATE이고(0700 설계 ②), 그 경로를 막으면
// 한 번 철수한 사람을 다시 넣을 수 없다. 철수자에게는 "(재투입)" 꼬리표를 붙여
// 새로 넣는 것과 구분한다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { assignProjectMember } from "@/lib/data/mutations/projects";
import type { ProjectMember, ProjectRole } from "@/lib/types";
import { EmployeeSelect } from "./EmployeeSelect";
import {
  PROJECT_ROLES,
  PROJECT_ROLE_DESC,
  PROJECT_ROLE_LABEL,
  hasLeft,
} from "./project-format";
import "./projects.css";

interface ProjectMemberAssignDialogProps {
  projectId: string;
  /** 현재 투입 목록 — 후보 제외·재투입 표기에만 쓴다 */
  members: ProjectMember[];
  /**
   * 변경 모드(2026-08-02 확정 — 활성 멤버의 역할·투입률 수정 표면). 지정하면 대상이
   * 고정되고 역할·투입률이 프리필된다. 저장은 같은 assign_project_member upsert다
   * (서버가 활성 멤버의 joined_at을 보존한다 — 0730).
   */
  editMember?: ProjectMember;
  /** PM 판정용(projects.manager_id) — PM 행은 역할을 잠근다(manager_id와 role 분리 방지) */
  managerId?: string | null;
  onClose: () => void;
}

export function ProjectMemberAssignDialog({
  projectId,
  members,
  editMember,
  managerId,
  onClose,
}: ProjectMemberAssignDialogProps) {
  const toast = useToast();
  const isEdit = editMember !== undefined;
  /** PM 본인 행 — 역할을 바꾸면 manager_id(책임자 정본)와 갈라져 권한 없는 PM이 된다 */
  const roleLocked = isEdit && editMember.userId === (managerId ?? null);
  const [userId, setUserId] = useState(editMember?.userId ?? "");
  const [role, setRole] = useState<ProjectRole>(editMember?.role ?? "MEMBER");
  const [allocation, setAllocation] = useState(
    String(editMember?.allocationPct ?? 100),
  );
  const [errors, setErrors] = useState<{ user?: string; allocation?: string }>({});
  const [saving, setSaving] = useState(false);

  const activeIds = members.filter((m) => !hasLeft(m)).map((m) => m.userId);
  const leftIds = new Set(members.filter(hasLeft).map((m) => m.userId));

  const submit = async () => {
    const next: typeof errors = {};
    if (!userId) next.user = "투입할 직원을 선택해 주세요.";
    const pct = Number(allocation);
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) {
      next.allocation = "투입률은 0~100 사이 정수여야 합니다.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await assignProjectMember(projectId, userId, role, pct);
      toast.success(
        isEdit
          ? "투입 정보를 변경했습니다."
          : leftIds.has(userId)
            ? "인력을 재투입했습니다."
            : "인력을 투입했습니다.",
      );
      onClose();
    } catch (err) {
      toast.apiError(err, "인력을 투입하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={isEdit ? "투입 정보 변경" : "인력 투입"}
      icon={isEdit ? "manage_accounts" : "person_add"}
      size="md"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {isEdit ? "저장" : "투입"}
          </Button>
        </>
      }
    >
      <div className="project-form">
        {isEdit ? (
          /* 변경 모드 — 대상은 고정이다. 셀렉트 대신 정적 표시로 오조작을 없앤다 */
          <div className="project-form__fixed">
            <span className="project-form__fixed-label">직원</span>
            <span className="project-form__fixed-value">
              {editMember.displayName}
              <span className="project-form__fixed-sub">{editMember.email}</span>
            </span>
          </div>
        ) : (
          <EmployeeSelect
            label="직원"
            required
            value={userId}
            error={errors.user ?? null}
            excludeIds={activeIds}
            disabled={saving}
            decorate={(id) => (leftIds.has(id) ? "재투입" : null)}
            onChange={setUserId}
          />
        )}

        <Select
          label="역할"
          required
          value={role}
          disabled={saving || roleLocked}
          supportingText={
            roleLocked
              ? "PM의 역할은 바꿀 수 없습니다. 관리자가 프로젝트의 PM을 먼저 변경해야 합니다."
              : PROJECT_ROLE_DESC[role]
          }
          onChange={(e) => setRole(e.target.value as ProjectRole)}
        >
          {PROJECT_ROLES.map((r) => (
            <option key={r} value={r}>
              {PROJECT_ROLE_LABEL[r]} — {PROJECT_ROLE_DESC[r]}
            </option>
          ))}
        </Select>

        <TextField
          label="투입률"
          required
          type="number"
          min={0}
          max={100}
          step={10}
          inputMode="numeric"
          value={allocation}
          disabled={saving}
          error={errors.allocation ?? null}
          supportingText="이 프로젝트에 쓰는 업무 시간 비중입니다(0~100%)."
          trailing={<span className="project-form__unit">%</span>}
          onChange={(e) => setAllocation(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </div>
    </Dialog>
  );
}
