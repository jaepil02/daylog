"use client";

// 체크리스트 항목 등록·수정 다이얼로그 — PM·PL·admin 전용(MilestoneFormDialog 선례).
//
// **문서 연결은 이 폼에 없다** — 연결이 곧 체크라서 목록 행의 인라인 셀렉트가 담당한다.
// 한 사실(연결)을 두 표면에서 고칠 수 있게 두면 어느 쪽이 최신인지 흐려진다
// (마일스톤의 완료 스위치가 폼 밖에 있는 것과 같은 판단).
//
// 호출부가 조건부 마운트한다 — 초기값이 곧 폼 상태다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import {
  createChecklistItem,
  updateChecklistItem,
} from "@/lib/data/mutations/checklist";
import {
  DOCUMENT_TYPE_LABEL,
  type ChecklistItem,
  type DocumentType,
} from "@/lib/types";
import { DOCUMENT_TYPES } from "../documents/document-format";
import { CHECKLIST_NAME_MAX } from "./checklist-format";
import "../projects.css";

interface ChecklistItemDialogProps {
  projectId: string;
  /** 없으면 등록, 있으면 그 항목 수정 */
  item?: ChecklistItem;
  onClose: () => void;
}

export function ChecklistItemDialog({
  projectId,
  item,
  onClose,
}: ChecklistItemDialogProps) {
  const toast = useToast();
  const editing = item !== undefined;
  const [name, setName] = useState(item?.name ?? "");
  const [docType, setDocType] = useState<DocumentType | "">(item?.docType ?? "");
  const [required, setRequired] = useState(item?.required ?? true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > CHECKLIST_NAME_MAX) {
      setError(`항목 이름은 1~${CHECKLIST_NAME_MAX}자여야 합니다.`);
      return;
    }
    setError(null);

    setSaving(true);
    try {
      if (item) {
        const patch: Partial<
          Pick<ChecklistItem, "name" | "docType" | "required">
        > = {};
        if (trimmed !== item.name) patch.name = trimmed;
        const nextType = docType || null;
        if (nextType !== item.docType) patch.docType = nextType;
        if (required !== item.required) patch.required = required;
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        await updateChecklistItem(item.id, patch);
        toast.success("항목을 저장했습니다.");
      } else {
        await createChecklistItem(projectId, {
          name: trimmed,
          docType: docType || null,
          required,
        });
        toast.success(`'${trimmed}' 항목을 추가했습니다.`);
      }
      onClose();
    } catch (err) {
      toast.apiError(
        err,
        editing ? "항목을 저장하지 못했습니다." : "항목을 추가하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "항목 수정" : "산출물 항목 추가"}
      icon={editing ? "edit_note" : "playlist_add"}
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
          label="항목 이름"
          required
          placeholder="예: 화면설계서"
          value={name}
          maxLength={CHECKLIST_NAME_MAX}
          error={error}
          supportingText={`${name.trim().length}/${CHECKLIST_NAME_MAX}자 — 실제 납품 문서명 단위로 적습니다.`}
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
            label="참고 분류"
            value={docType}
            disabled={saving}
            supportingText="문서 등록 시의 분류와 대응시키는 참고 축입니다(완료 판정과 무관)."
            onChange={(e) => setDocType(e.target.value as DocumentType | "")}
          >
            <option value="">분류 없음</option>
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {DOCUMENT_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>

          <div className="project-form__switch">
            <span className="project-form__switch-label">
              필수 산출물
              <Switch
                checked={required}
                disabled={saving}
                label="필수 산출물 여부"
                onChange={(checked) => setRequired(checked)}
              />
            </span>
            <p className="project-form__switch-note">
              필수 항목만 준비도(필수 완료 N/M)에 셉니다.
            </p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
