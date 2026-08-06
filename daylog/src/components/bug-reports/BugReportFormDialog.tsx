"use client";

// 버그 리포트 작성·수정 다이얼로그 — BugReportView 헤더("버그 제보")·BugReportDetailDialog
// ("수정")가 함께 쓴다(계약 §3 "폼 다이얼로그 재사용" — 상세를 닫고 이 다이얼로그로 전환하는
// 방식이라 동시에 두 레이어가 뜨지 않는다, §3-1 모달 단일 레이어).
//
// **작성 모드의 상태는 이 컴포넌트가 아니라 draft 스토어(useBugReportDraft, 모듈 스코프)에
// 있다.** 호출부가 `{overlay && <BugReportFormDialog mode="create" .../>}`로 조건부
// 마운트해도(ProjectCreateDialog 선례) X·Esc·스크림·화면 이동으로 다이얼로그가 사라지는
// 것과 draft 내용 보존은 별개다 — Dialog의 onClose는 이 컴포넌트를 그저 언마운트할 뿐이고
// draft 스토어는 스토어 자체에 남는다. **"취소" 버튼만 명시 취소**이고, 남길 내용이 있으면
// 인라인 확인 후에만 draft.clear()를 부른다 — 이 지점이 계약 §3의 draft 규칙이며
// ProjectCreateDialog(조건부 마운트 = 상태 초기화)와 갈라지는 부분이다.
//
// [2026-08-06 개정] 작성 모드 버튼을 **취소·임시저장·제출 3개**로 나눴다(사용자 지시:
// "명시적으로 사용하도록 하자. 임시저장 누르면 localStorage에 저장되도록"). 저장 계층이
// 둘이므로(bug-report-draft.ts 헤더 참조) 버튼 계약도 그에 맞춘다.
//   - 취소   : 메모리 + localStorage를 모두 비우고 닫는다(내용이 있으면 인라인 확인 먼저).
//   - 임시저장: 지금 content를 localStorage에 올린다. **닫지 않는다** — 이어서 쓰다가
//              제출하는 게 이 버튼의 목적이고, 이 화면의 다른 비종결 동작
//              (아래 onPickEdit·confirmDeleteAttachment, BugReportDetailDialog.tsx:128 saveStatus)도
//              toast만 띄우고 다이얼로그를 열어 둔다. 닫는 것은 종결 동작(제출·삭제)뿐이다.
//   - 제출   : 리포트를 만들고 성공 시 두 계층을 모두 비운 뒤 닫는다.
// 수정 모드에는 임시저장이 없다 — draft 스토어를 쓰지 않고 저장이 곧 DB 반영이라
// "임시"라는 상태가 존재하지 않는다. 있지도 않은 기능을 버튼으로 보여 주지 않는다.
//
// 수정 모드는 draft를 쓰지 않는다 — 조건부 마운트 시 리포트 내용으로 1회 초기화하는
// 평범한 로컬 state다(ProjectCreateDialog·DocumentEditDialog와 같은 규약). 첨부는 표시만
// report.attachments를 그대로 따른다(로컬 사본을 두지 않는다) — 호출부(BugReportView)가
// 매 렌더 최신 쿼리 결과에서 report를 파생해 내려주므로, addBugReportFiles·
// deleteBugReportAttachment 성공 후 invalidateAll → 재조회가 그대로 이 목록에 반영된다.

import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { formatBytes } from "@/components/attachments/attachment-format";
import { useBugReportDraft } from "@/lib/hooks/bug-report-draft";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
} from "@/lib/data/mutations/attachments";
import {
  BUG_ATTACHMENT_MAX_FILES,
  addBugReportFiles,
  createBugReport,
  deleteBugReportAttachment,
  updateBugReportContent,
} from "@/lib/data/mutations/bug-reports";
import type { BugReport, BugReportAttachment } from "@/lib/types";
import "./bug-reports.css";

/** bug_reports_content_len_chk(계약 §1) — 1~4000자 */
const CONTENT_MAX = 4000;
/** attachments.ts 상수 재사용(계약 §2) — 화면 문구에만 쓴다, 실 검증은 lib 변이가 한다 */
const FILE_MAX_MB = ATTACHMENT_MAX_BYTES / 1024 / 1024;

interface BugReportFormDialogProps {
  mode: "create" | "edit";
  /** mode==="edit"일 때만 쓴다 — 조건부 마운트 시 이 값으로 로컬 상태를 1회 초기화한다 */
  report?: BugReport;
  onClose: () => void;
}

export function BugReportFormDialog({
  mode,
  report,
  onClose,
}: BugReportFormDialogProps) {
  const toast = useToast();
  const isEdit = mode === "edit" && !!report;
  const draft = useBugReportDraft();
  const inputRef = useRef<HTMLInputElement>(null);

  // 수정 모드 로컬 상태 — 조건부 마운트 시 리포트 내용으로 초기화(ProjectCreateDialog 선례).
  // 작성 모드에서는 쓰지 않는다(항상 draft 스토어가 정본).
  const [editContent, setEditContent] = useState(report?.content ?? "");
  const [contentError, setContentError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const content = isEdit ? editContent : draft.draft.content;
  const setContent = isEdit ? setEditContent : draft.setContent;
  const stagedFiles: File[] = isEdit ? [] : draft.draft.files;
  const attachments: BugReportAttachment[] = isEdit
    ? (report?.attachments ?? [])
    : [];
  const attachmentCount = isEdit ? attachments.length : stagedFiles.length;
  const hasDraft = !isEdit && draft.hasDraft;
  /** "취소"가 버릴 게 있는가 — 메모리 계층뿐 아니라 localStorage 저장분도 대상이다 */
  const discardable = !isEdit && (draft.hasDraft || draft.savedContent !== null);

  /**
   * 안내 문구는 **두 저장 계층을 구분한다**. 메모리에만 있는 내용을 "임시 저장됐다"고 적으면
   * 거짓말이 된다 — 브라우저를 닫으면 사라지기 때문이다(개정 전 문구가 그랬다: 첫 글자를
   * 치자마자 "임시 저장된 내용을 불러왔습니다"가 떴다).
   *
   * 세 상태를 그대로 서술한다.
   *   savedContent === null        → 세션 한정분. 임시저장을 눌러야 살아남는다.
   *   savedContent === content     → 임시저장분과 일치. 브라우저를 닫아도 남는다(첨부 제외).
   *   savedContent !== content     → 임시저장 이후 바뀐 내용이 있다. 다시 눌러야 반영된다.
   * 내용도 없고 저장분도 없으면 아무 말도 하지 않는다.
   */
  const draftHint = ((): { icon: string; text: string } | null => {
    if (isEdit) return null;
    const { savedContent } = draft;
    if (savedContent === null) {
      if (!hasDraft) return null;
      return {
        icon: "info",
        text: "작성 중인 내용은 브라우저를 닫으면 사라집니다. 남기려면 임시저장을 누르세요.",
      };
    }
    if (savedContent === content) {
      return {
        icon: "cloud_done",
        text: "임시저장된 내용입니다. 브라우저를 닫아도 남습니다. (첨부 파일 제외)",
      };
    }
    return {
      icon: "edit_note",
      text: "임시저장 이후 내용이 바뀌었습니다. 지금 상태를 남기려면 임시저장을 다시 누르세요.",
    };
  })();

  const validateContent = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.length < 1 || trimmed.length > CONTENT_MAX) {
      return `내용은 1~${CONTENT_MAX}자여야 합니다.`;
    }
    return null;
  };

  const onPickCreate = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (stagedFiles.length >= BUG_ATTACHMENT_MAX_FILES) {
      setFileError(`첨부는 최대 ${BUG_ATTACHMENT_MAX_FILES}개까지 가능합니다.`);
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setFileError(
        `파일 용량이 상한(${FILE_MAX_MB}MB)을 초과했습니다. (${formatBytes(file.size)})`,
      );
      return;
    }
    setFileError(null);
    draft.setFiles([...stagedFiles, file]);
  };

  const removeStagedFile = (index: number) => {
    draft.setFiles(stagedFiles.filter((_, i) => i !== index));
  };

  const onPickEdit = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !report) return;
    if (attachments.length >= BUG_ATTACHMENT_MAX_FILES) {
      setFileError(`첨부는 최대 ${BUG_ATTACHMENT_MAX_FILES}개까지 가능합니다.`);
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setFileError(
        `파일 용량이 상한(${FILE_MAX_MB}MB)을 초과했습니다. (${formatBytes(file.size)})`,
      );
      return;
    }
    setFileError(null);
    setUploading(true);
    try {
      await addBugReportFiles(report.id, [file]);
      toast.success(`${file.name} 을(를) 첨부했습니다.`);
    } catch (err) {
      toast.apiError(err, "파일을 첨부하지 못했습니다.");
    } finally {
      setUploading(false);
    }
  };

  const confirmDeleteAttachment = async (att: BugReportAttachment) => {
    setDeletingId(att.id);
    try {
      await deleteBugReportAttachment(att);
      toast.success("첨부를 삭제했습니다.");
      setPendingDeleteId(null);
    } catch (err) {
      toast.apiError(err, "첨부를 삭제하지 못했습니다.");
    } finally {
      setDeletingId(null);
    }
  };

  const submit = async () => {
    const validationError = validateContent(content);
    setContentError(validationError);
    if (validationError) return;

    if (isEdit && report) {
      const trimmed = content.trim();
      // 바뀐 게 없으면 조용히 닫는다(DocumentEditDialog 선례 — 변경분 없는 저장 호출을 만들지 않는다)
      if (trimmed === report.content) {
        onClose();
        return;
      }
      setSaving(true);
      try {
        await updateBugReportContent(report.id, trimmed);
        toast.success("버그 리포트를 저장했습니다.");
        onClose();
      } catch (err) {
        toast.apiError(err, "버그 리포트를 저장하지 못했습니다.");
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      await createBugReport({ content: content.trim(), files: stagedFiles });
      draft.clear();
      toast.success("버그 리포트를 제출했습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "버그 리포트를 제출하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  /**
   * "임시저장" = localStorage 계층에만 기록한다(작성 모드 전용).
   *
   * 다이얼로그를 닫지 않는 이유는 헤더 주석 참조 — 비종결 동작이라 이 화면의 다른 비종결
   * 동작들과 같은 모양(toast만)으로 맞춘다.
   *
   * 문구는 첨부 한계를 숨기지 않는다 — 파일이 선택돼 있으면 "파일은 빠진다"고 그대로 적는다.
   * 저장 실패(사파리 프라이빗·용량 초과)는 스토어가 false로 알려 주므로 성공 토스트를
   * 거짓으로 띄우지 않는다.
   */
  const onSaveDraft = () => {
    if (!draft.saveToStorage()) {
      toast.error(
        "임시저장하지 못했습니다. 브라우저 저장소를 쓸 수 없는 환경일 수 있습니다.",
      );
      return;
    }
    toast.success(
      stagedFiles.length > 0
        ? "작성 내용을 임시저장했습니다. 첨부 파일은 저장되지 않습니다."
        : "작성 내용을 임시저장했습니다.",
    );
  };

  /**
   * "취소" = 명시 취소. 작성 모드에서 버릴 게 있으면 지우기 전에 한 번 더 묻는다(계약 §3).
   *
   * 판정 기준이 hasDraft가 아니라 discardable인 이유: 임시저장을 눌러 둔 뒤 입력칸을 다 지우면
   * hasDraft는 false지만 localStorage에는 저장분이 남아 있다. hasDraft로만 보면 취소가 그걸
   * 그냥 두고 닫아서, 다음 세션에 "취소했는데 되살아나는" 모순이 생긴다. 취소는 두 계층을
   * 모두 비운다.
   */
  const onCancel = () => {
    if (!isEdit && discardable && !confirmingCancel) {
      setConfirmingCancel(true);
      return;
    }
    if (!isEdit && confirmingCancel) {
      draft.clear();
    }
    setConfirmingCancel(false);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={isEdit ? "버그 리포트 수정" : "버그 제보"}
      icon={isEdit ? "edit" : "bug_report"}
      size="md"
      showClose
      actions={
        confirmingCancel ? (
          <>
            {/* 임시저장분이 있으면 그것까지 사라진다고 밝힌다 — "작성 중인 내용"만 적으면
                localStorage에 남겨 둔 것은 무사하다고 오해할 수 있다 */}
            <span className="bug-report-form__confirm-text">
              {draft.savedContent === null
                ? "작성 중인 내용이 삭제됩니다."
                : "작성 중인 내용과 임시저장분이 모두 삭제됩니다."}
            </span>
            <Button variant="text" onClick={() => setConfirmingCancel(false)}>
              계속 작성
            </Button>
            <Button variant="danger" onClick={onCancel}>
              삭제
            </Button>
          </>
        ) : (
          <>
            <Button variant="text" onClick={onCancel} disabled={saving}>
              취소
            </Button>
            {/* 작성 모드 전용. 저장할 content가 없으면 누를 수 없다 — 빈 값을 두고
                "저장했습니다"라고 알릴 수는 없다(파일만 골라 둔 상태도 마찬가지다) */}
            {!isEdit && (
              <Button
                variant="tonal"
                icon="save"
                onClick={onSaveDraft}
                disabled={saving || content.trim().length === 0}
              >
                임시저장
              </Button>
            )}
            <Button loading={saving} onClick={() => void submit()}>
              {isEdit ? "저장" : "제출"}
            </Button>
          </>
        )
      }
    >
      <div className="bug-report-form">
        {/* shrink-0: 문구가 개정 전보다 길어져 두 줄로 접힐 수 있는데, 이 줄은 flex라
            아이콘이 눌려 찌그러진다. CSS 파일(다른 소유)을 건드리지 않고 유틸리티로 막는다 */}
        {draftHint && (
          <p className="bug-report-form__restore-hint">
            <Icon name={draftHint.icon} size={16} className="shrink-0" />
            {draftHint.text}
          </p>
        )}

        <TextArea
          label="내용"
          required
          placeholder="어떤 문제가 있었는지, 재현 방법을 함께 적어 주시면 처리에 도움이 됩니다."
          rows={6}
          value={content}
          maxLength={CONTENT_MAX}
          disabled={saving}
          error={contentError}
          supportingText={`${content.trim().length}/${CONTENT_MAX}자`}
          autoFocus
          onChange={(e) => {
            setContent(e.target.value);
            if (contentError) setContentError(null);
          }}
        />

        <div className="bug-report-form__field">
          <span className="bug-report-form__field-label">
            첨부 ({attachmentCount}/{BUG_ATTACHMENT_MAX_FILES})
          </span>

          <input
            ref={inputRef}
            type="file"
            className="bug-report-form__file-input"
            accept={ATTACHMENT_ACCEPT}
            disabled={
              saving || uploading || attachmentCount >= BUG_ATTACHMENT_MAX_FILES
            }
            aria-label="첨부 파일 선택"
            onChange={(e) => void (isEdit ? onPickEdit(e) : onPickCreate(e))}
          />
          <Button
            variant="tonal"
            icon="attach_file"
            size="sm"
            loading={uploading}
            disabled={saving || attachmentCount >= BUG_ATTACHMENT_MAX_FILES}
            onClick={() => inputRef.current?.click()}
          >
            파일 첨부
          </Button>
          <p
            className={fileError ? "bug-report-form__error" : "bug-report-form__hint"}
            role={fileError ? "alert" : undefined}
          >
            {/* 작성 모드에서만 한 줄 덧붙인다 — File은 localStorage에 직렬화할 수 없어
                임시저장에 포함되지 않는다(bug-report-draft.ts 헤더의 알려진 한계).
                목록 바로 위에 적어 두어야 "저장했으니 파일도 남겠지"라는 오해가 없다 */}
            {fileError ??
              `파일당 최대 ${FILE_MAX_MB}MB · 최대 ${BUG_ATTACHMENT_MAX_FILES}개${
                isEdit ? "" : " · 임시저장에는 포함되지 않습니다"
              }`}
          </p>

          {isEdit
            ? attachments.length > 0 && (
                <ul className="bug-report-form__files">
                  {attachments.map((att) => (
                    <li key={att.id} className="bug-report-form__file">
                      <Icon name="draft" size={16} />
                      <span className="bug-report-form__file-name" title={att.fileName}>
                        {att.fileName}
                      </span>
                      <span className="bug-report-form__file-size">
                        {formatBytes(att.fileSize)}
                      </span>
                      {pendingDeleteId === att.id ? (
                        <span className="bug-report-form__file-confirm">
                          <Button
                            variant="text"
                            size="sm"
                            disabled={deletingId === att.id}
                            onClick={() => setPendingDeleteId(null)}
                          >
                            취소
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={deletingId === att.id}
                            onClick={() => void confirmDeleteAttachment(att)}
                          >
                            삭제
                          </Button>
                        </span>
                      ) : (
                        <IconButton
                          icon="delete"
                          label={`${att.fileName} 삭제`}
                          size="sm"
                          onClick={() => setPendingDeleteId(att.id)}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )
            : stagedFiles.length > 0 && (
                <ul className="bug-report-form__files">
                  {stagedFiles.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="bug-report-form__file">
                      <Icon name="draft" size={16} />
                      <span className="bug-report-form__file-name" title={file.name}>
                        {file.name}
                      </span>
                      <span className="bug-report-form__file-size">
                        {formatBytes(file.size)}
                      </span>
                      <IconButton
                        icon="delete"
                        label={`${file.name} 제거`}
                        size="sm"
                        disabled={saving}
                        onClick={() => removeStagedFile(index)}
                      />
                    </li>
                  ))}
                </ul>
              )}
        </div>
      </div>
    </Dialog>
  );
}
