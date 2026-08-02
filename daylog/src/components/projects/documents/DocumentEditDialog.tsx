"use client";

// 산출물 속성 수정 다이얼로그 — PM·admin 전용(확장된 문서 행의 '속성 수정').
//
// **분류(docType)와 문서번호는 이 폼에 없다**: 분류는 문서번호에 박혀 있고
// (`^P[0-9]{2}-[0-9]{3}-[A-Z]+-[0-9]{3}$`), doc_no·project_id 변경은
// documents_column_guard가 document.field_locked로 거부한다(0740 실측). 반드시 실패할
// 입력을 폼에 두지 않는다(ProjectEditDialog가 code·status를 빼는 것과 같은 판단).
//
// 호출부가 조건부 마운트한다 — 초기값이 곧 폼 상태이고, 바뀐 필드만 patch에 담는다
// (계약: updateDocument(id, patch)).

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { updateDocument } from "@/lib/data/mutations/documents";
import type { ProjectDocument } from "@/lib/types";
import { DOCUMENT_TITLE_MAX, DOCUMENT_TYPE_LABEL } from "./document-format";
import "../projects.css";

interface DocumentEditDialogProps {
  document: ProjectDocument;
  onClose: () => void;
}

export function DocumentEditDialog({
  document,
  onClose,
}: DocumentEditDialogProps) {
  const toast = useToast();
  const [title, setTitle] = useState(document.title);
  const [requiresApproval, setRequiresApproval] = useState(
    document.requiresApproval,
  );
  const [isDeliverable, setIsDeliverable] = useState(document.isDeliverable);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = title.trim();
    if (trimmed.length < 1 || trimmed.length > DOCUMENT_TITLE_MAX) {
      setError(`문서 제목은 1~${DOCUMENT_TITLE_MAX}자여야 합니다.`);
      return;
    }
    setError(null);

    const patch: Partial<
      Pick<ProjectDocument, "title" | "requiresApproval" | "isDeliverable">
    > = {};
    if (trimmed !== document.title) patch.title = trimmed;
    if (requiresApproval !== document.requiresApproval) {
      patch.requiresApproval = requiresApproval;
    }
    if (isDeliverable !== document.isDeliverable) {
      patch.isDeliverable = isDeliverable;
    }
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      await updateDocument(document.id, patch);
      toast.success("문서 속성을 저장했습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "문서 속성을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="문서 속성 수정"
      icon="edit_document"
      size="md"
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
          <strong>{document.docNo}</strong> · {DOCUMENT_TYPE_LABEL[document.docType]}{" "}
          · 담당 {document.ownerName}
        </p>

        <TextField
          label="문서 제목"
          required
          value={title}
          maxLength={DOCUMENT_TITLE_MAX}
          error={error}
          supportingText={`${title.trim().length}/${DOCUMENT_TITLE_MAX}자`}
          autoFocus
          disabled={saving}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />

        <div className="doc-form__toggle">
          <span className="doc-form__toggle-text">
            <span className="doc-form__toggle-label">승인 필요</span>
            <span className="doc-form__toggle-desc">
              {isDeliverable
                ? "납품 대상 문서는 승인 절차를 뺄 수 없습니다."
                : "켜면 승인된 버전만 정본이 됩니다. 끄면 최신 버전이 곧 정본입니다."}
            </span>
          </span>
          <Switch
            checked={requiresApproval}
            disabled={saving || isDeliverable}
            label="승인 필요"
            onChange={setRequiresApproval}
          />
        </div>

        <div className="doc-form__toggle">
          <span className="doc-form__toggle-text">
            <span className="doc-form__toggle-label">납품 대상</span>
            <span className="doc-form__toggle-desc">
              고객사에 내보내는 산출물로 표시합니다. 켜면 승인 필요가 함께 켜집니다.
            </span>
          </span>
          <Switch
            checked={isDeliverable}
            disabled={saving}
            label="납품 대상"
            onChange={(next) => {
              setIsDeliverable(next);
              if (next) setRequiresApproval(true);
            }}
          />
        </div>
      </div>
    </Dialog>
  );
}
