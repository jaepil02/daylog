"use client";

// 산출물 등록 다이얼로그 — PROJ-DOCS 헤더 액션(VIEWER 제외 멤버·admin).
//
// 호출부가 `{open && <DocumentRegisterDialog …/>}`로 **조건부 마운트**한다
// (ProjectCreateDialog와 같은 계약) — 아래 useState 초기값이 곧 폼의 초기 상태라
// "열릴 때 초기화" 이펙트가 없다.
//
// 문서번호(docNo)는 폼에 두지 않는다: {프로젝트코드}-{분류}-{NNN} 순번은
// register_document RPC가 원자적으로 채번한다(0740 설계). 고를 수 없는 값을 고를 수
// 있는 것처럼 보이는 입력을 두지 않는다(ProjectCreateDialog의 code와 같은 판단).
//
// **납품 대상 ⊂ 승인 필요**는 DB CHECK다 — documents_deliverable_approval_chk
// (`not is_deliverable or requires_approval`, 0740 실측). 그래서 납품 대상을 켠 동안은
// 승인 필요 스위치를 끌 수 없게 잠그고 사유를 그 자리에 적는다. 반드시 실패할 조작을
// 열어 두고 서버 오류로 알리지 않는다.
//
// 무스크롤(§3-1): 필드 4개(제목·분류·토글 2)라 md 폭에서 세로가 남는다 — 수납 장치가 필요 없다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { registerDocument } from "@/lib/data/mutations/documents";
import type { DocumentType } from "@/lib/types";
import {
  DOCUMENT_TITLE_MAX,
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_DESC,
  DOCUMENT_TYPE_LABEL,
} from "./document-format";
import "../projects.css";

interface DocumentRegisterDialogProps {
  projectId: string;
  onClose: () => void;
  /** 등록 직후 그 문서의 타임라인을 펼치는 등 후처리 */
  onRegistered?: (documentId: string) => void;
}

export function DocumentRegisterDialog({
  projectId,
  onClose,
  onRegistered,
}: DocumentRegisterDialogProps) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [docType, setDocType] = useState<DocumentType>("REQ");
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [isDeliverable, setIsDeliverable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = title.trim();
    if (trimmed.length < 1 || trimmed.length > DOCUMENT_TITLE_MAX) {
      setError(`문서 제목은 1~${DOCUMENT_TITLE_MAX}자여야 합니다.`);
      return;
    }
    setError(null);

    setSaving(true);
    try {
      const created = await registerDocument({
        projectId,
        title: trimmed,
        docType,
        requiresApproval,
        isDeliverable,
      });
      toast.success(`'${created.title}'을(를) 등록했습니다. (${created.docNo})`);
      onRegistered?.(created.id);
      onClose();
    } catch (err) {
      toast.apiError(err, "산출물을 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="산출물 등록"
      icon="note_add"
      size="md"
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
          label="문서 제목"
          required
          placeholder="예: 요구사항정의서"
          value={title}
          maxLength={DOCUMENT_TITLE_MAX}
          error={error}
          supportingText={`${title.trim().length}/${DOCUMENT_TITLE_MAX}자 · 문서번호는 등록 시 자동으로 매겨집니다.`}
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

        <Select
          label="분류"
          required
          value={docType}
          disabled={saving}
          supportingText={`${DOCUMENT_TYPE_DESC[docType]} · 분류는 문서번호에 들어가 등록 후 바꿀 수 없습니다.`}
          onChange={(e) => setDocType(e.target.value as DocumentType)}
        >
          {DOCUMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {DOCUMENT_TYPE_LABEL[type]} — {DOCUMENT_TYPE_DESC[type]}
            </option>
          ))}
        </Select>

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
            /* 납품 대상이 켜져 있으면 끌 수 없다(documents_deliverable_approval_chk) */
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
