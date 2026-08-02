"use client";

// 버전 업로드 다이얼로그 — 확장된 문서 행의 '버전 올리기'에서 연다.
//
// **팝업 내 팝업이 아니다**: 버전 타임라인은 표의 확장된 행(제자리 아코디언)이지
// 오버레이 레이어가 아니다. 그래서 이 다이얼로그가 화면의 유일한 레이어 1층이다
// (§3-1 모달 단일 레이어). 호출부(DocumentListView)가 표 밖에서 조건부 마운트해
// 확장 행이 접혀도 열려 있는 창이 함께 사라지지 않는다.
//
// 변경 구분(경미·중대)을 두는 이유: 버전 번호는 사람이 고르는 값이 아니라 **변경의 성격**
// 에서 나온다. 중대=2.0(호환이 깨지는 개정), 경미=1.1(오탈자·보완)이며 실제 채번은
// uploadDocumentVersion RPC가 원자적으로 한다 — 아래 미리보기는 '예상' 표기다.
//
// 변경 사유는 필수다 — document_versions_note_len_chk(1~300자, 0740 실측)라 빈 값은
// 서버가 거부한다. 폼에서 먼저 막아 왕복을 낭비하지 않는다.

import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { formatBytes } from "@/components/attachments/attachment-format";
import {
  assertDocumentUploadable,
  uploadDocumentVersion,
} from "@/lib/data/mutations/documents";
import { ApiError, type ProjectDocument } from "@/lib/types";
import {
  CHANGE_NOTE_MAX,
  DOCUMENT_ACCEPT,
  DOCUMENT_ACCEPT_HINT,
  DOCUMENT_MAX_MB,
  nextVersionLabel,
} from "./document-format";
import "../projects.css";

type Severity = "minor" | "major";

const SEVERITY_OPTIONS = [
  { value: "minor" as Severity, label: "경미", icon: "edit" },
  { value: "major" as Severity, label: "중대", icon: "published_with_changes" },
];

interface DocumentVersionUploadDialogProps {
  document: ProjectDocument;
  /**
   * 예상 번호 계산의 기준 — **정본이 아니라 최신 버전**이다.
   *
   * 정본(currentVersionNo)으로 계산하면 어긋난다: 승인 필요 문서에서 정본이 1.0인 채
   * 검토 중인 1.1이 이미 있으면 add_document_version은 max(minor)+1 = 1.2를 매기는데
   * (0760 실측) 정본 기준 계산은 1.1을 내놓기 때문이다. 호출부가 타임라인의 최신 버전을
   * 넘기고, 아직 조회 전이면 null로 넘어와 정본 값으로 물러난다.
   */
  latestVersionNo: string | null;
  onClose: () => void;
}

export function DocumentVersionUploadDialog({
  document: doc,
  latestVersionNo,
  onClose,
}: DocumentVersionUploadDialogProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [severity, setSeverity] = useState<Severity>("minor");
  const [changeNote, setChangeNote] = useState("");
  const [errors, setErrors] = useState<{ file?: string; note?: string }>({});
  const [saving, setSaving] = useState(false);

  const nextNo = nextVersionLabel(
    latestVersionNo ?? doc.currentVersionNo,
    severity === "major",
  );

  /**
   * 같은 파일을 다시 고를 수 있도록 value를 즉시 비운다(input[type=file] 관례).
   *
   * 검증은 **lib의 선검증기(assertDocumentUploadable)를 그대로 호출한다** — 용량·형식
   * 규칙을 화면이 다시 적으면 버킷 정책(1010)과 갈라지고, 문구도 실제 업로드 실패 때와
   * 달라진다. 고르는 즉시 같은 판정을 받아 업로드까지 가서야 실패하는 대기를 없앤다.
   */
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!picked) return;
    try {
      assertDocumentUploadable(picked);
    } catch (err) {
      setFile(null);
      setErrors((prev) => ({
        ...prev,
        file:
          err instanceof ApiError
            ? `${err.message} (${formatBytes(picked.size)})`
            : "이 파일은 올릴 수 없습니다.",
      }));
      return;
    }
    setFile(picked);
    setErrors((prev) => ({ ...prev, file: undefined }));
  };

  const submit = async () => {
    const trimmed = changeNote.trim();
    const next: typeof errors = {};
    if (!file) next.file = "올릴 파일을 선택해 주세요.";
    if (trimmed.length < 1 || trimmed.length > CHANGE_NOTE_MAX) {
      next.note = `변경 사유는 1~${CHANGE_NOTE_MAX}자여야 합니다.`;
    }
    setErrors(next);
    if (!file || Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await uploadDocumentVersion(doc.id, file, {
        major: severity === "major",
        changeNote: trimmed,
      });
      toast.success(`${doc.docNo}에 새 버전을 올렸습니다.`);
      onClose();
    } catch (err) {
      toast.apiError(err, "버전을 올리지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="버전 올리기"
      icon="upload_file"
      size="md"
      showClose
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            올리기
          </Button>
        </>
      }
    >
      <div className="project-form">
        <p className="project-form__meta">
          <strong>{doc.docNo}</strong> {doc.title}
          {doc.currentVersionNo && <> · 현재 정본 v{doc.currentVersionNo}</>}
        </p>

        <div className="doc-form__field">
          <span className="doc-form__field-label">파일</span>
          <div className="doc-form__file">
            {/* 시각적 숨김이라 키보드 포커스가 살아 있다(AttachmentSection과 같은 방식).
                클래스는 projects.css의 것을 쓴다 — AttachmentSection.css는 그 컴포넌트가
                마운트되는 화면에만 주입돼 이 화면에서는 규칙이 없다. */}
            <input
              ref={inputRef}
              type="file"
              className="doc-form__file-input"
              accept={DOCUMENT_ACCEPT}
              disabled={saving}
              aria-label="올릴 파일 선택"
              onChange={onPick}
            />
            <Button
              variant="tonal"
              icon="attach_file"
              disabled={saving}
              onClick={() => inputRef.current?.click()}
            >
              {file ? "파일 바꾸기" : "파일 선택"}
            </Button>
            {file ? (
              <span className="doc-form__file-name" title={file.name}>
                <Icon name="draft" size={16} />
                {file.name}
                <span className="doc-form__file-size">
                  {formatBytes(file.size)}
                </span>
              </span>
            ) : (
              <span className="doc-form__file-name doc-form__file-name--empty">
                선택된 파일이 없습니다
              </span>
            )}
          </div>
          <p
            className={
              errors.file ? "doc-form__error" : "doc-form__hint"
            }
            role={errors.file ? "alert" : undefined}
          >
            {errors.file ??
              `파일당 최대 ${DOCUMENT_MAX_MB}MB · ${DOCUMENT_ACCEPT_HINT}`}
          </p>
        </div>

        <div className="doc-form__field">
          <span className="doc-form__field-label">변경 구분</span>
          <SegmentedButton
            options={SEVERITY_OPTIONS}
            value={severity}
            onChange={setSeverity}
          />
          <p className="doc-form__hint">
            {severity === "major"
              ? "내용이 크게 바뀐 개정입니다 — 앞자리가 올라갑니다."
              : "오탈자·부분 보완입니다 — 뒷자리만 올라갑니다."}{" "}
            예상 버전 <strong>v{nextNo}</strong> (실제 번호는 서버가 매깁니다)
          </p>
        </div>

        <TextArea
          label="변경 사유"
          required
          placeholder="무엇을 왜 바꿨는지 적어 주세요. 이후 검토자가 이 문구로 판단합니다."
          rows={3}
          value={changeNote}
          maxLength={CHANGE_NOTE_MAX}
          disabled={saving}
          error={errors.note ?? null}
          supportingText={`${changeNote.trim().length}/${CHANGE_NOTE_MAX}자`}
          onChange={(e) => setChangeNote(e.target.value)}
        />
      </div>
    </Dialog>
  );
}
