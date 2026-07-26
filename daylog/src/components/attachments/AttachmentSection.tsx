"use client";

// TASK-DETAIL 첨부 섹션 (F-TASK-03·04·05 / AT-16).
//
// 업로드·목록·다운로드·삭제 전 경로를 한 카드에서 처리한다(07_screen/08_board_tasks.md
// TASK-DETAIL "첨부 섹션").
//
// 권한 분기를 두지 않는 이유: 첨부 권한은 **task 가시성 상속**이라 이 화면을 볼 수 있으면
// (담당자 본인 OR 리딩 팀 리더) 업로드·삭제도 할 수 있다 — 이슈 스레드처럼 "보고자만"
// 같은 좁은 규칙이 없다. 우회 시도는 RLS·Storage 정책이 거부하고 토스트로 표면화한다.
//
// 카드 레이아웃 클래스(task-detail__logs-card 등)는 TaskIssueSection과 같은 것을 쓴다 —
// 상세 화면 안의 섹션 카드가 한 리듬으로 보이도록.
//
// 신 스키마 이식(2026-07-26): 컬럼명이 바뀌었다 — byte_size → **file_size**,
// uploaded_by → **uploader_id**(도메인 TaskAttachment도 fileSize·uploaderId다).
// 삭제 확인은 다이얼로그가 아니라 **인라인 행 전환**이다 — 상세가 제자리 다이얼로그가
// 되면서 팝업 내 팝업이 금지됐다(UI 원칙 6). 목록은 쪽 나눔(UI 원칙 1).

import { useRef, useState, type ChangeEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { useAttachments } from "@/lib/data/attachments";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  deleteAttachment,
  getAttachmentUrl,
  uploadAttachment,
} from "@/lib/data/mutations/attachments";
import type { TaskAttachment } from "@/lib/types";
import { formatTimestampKo } from "@/components/board/task-format";
import { attachmentIcon, formatBytes } from "./attachment-format";
import "./AttachmentSection.css";

const MAX_MB = ATTACHMENT_MAX_BYTES / 1024 / 1024;
/** 한 쪽에 보일 첨부 수 — 업로드 영역(≈76px)과 함께 다이얼로그 상한 안에 들어가는 값 */
const PER_PAGE = 3;

interface AttachmentSectionProps {
  taskId: string;
  /** 세션 사용자 id — 미확정(로딩)이면 null. 업로더 표기에만 쓴다 */
  currentUserId: string | null;
}

export function AttachmentSection({
  taskId,
  currentUserId,
}: AttachmentSectionProps) {
  const toast = useToast();
  const { items, isLoading, error, refetch } = useAttachments(taskId);
  const paged = usePaged<TaskAttachment>(items, PER_PAGE);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TaskAttachment | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  /**
   * 파일 선택 → 업로드. 같은 파일을 다시 고를 수 있도록 value를 즉시 비운다
   * (input[type=file]은 값이 같으면 change가 안 뜬다).
   */
  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      await uploadAttachment({ taskId, file });
      toast.success(`${file.name} 을(를) 첨부했습니다.`);
    } catch (err) {
      // 선검증 413/415와 Storage·DB 거부가 같은 코드 체계로 올라온다
      toast.apiError(err, "파일을 업로드하지 못했습니다.");
    } finally {
      setUploading(false);
    }
  };

  /**
   * 다운로드 — 클릭 시점에만 60초 서명 URL을 발급한다(목록 렌더에서는 발급하지 않는다).
   * 응답에 Content-Disposition: attachment가 붙어 브라우저 인라인 실행을 막는다.
   */
  const download = async (attachment: TaskAttachment) => {
    setDownloadingId(attachment.id);
    try {
      const url = await getAttachmentUrl(
        attachment.storagePath,
        attachment.fileName,
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = attachment.fileName;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      toast.apiError(err, "다운로드 링크를 발급하지 못했습니다.");
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteAttachment({
        id: pendingDelete.id,
        storagePath: pendingDelete.storagePath,
      });
      toast.success("첨부를 삭제했습니다.");
      setPendingDelete(null);
    } catch (err) {
      toast.apiError(err, "첨부를 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card padded={false} className="task-detail__logs-card">
      <div className="task-detail__logs-head">
        <h2 className="task-detail__card-title">
          <Icon name="attach_file" size={18} />
          첨부
        </h2>
        {items !== null && <Badge variant="neutral">{items.length}</Badge>}
      </div>

      <div className="attachments__upload">
        <input
          ref={inputRef}
          type="file"
          className="attachments__input"
          accept={ATTACHMENT_ACCEPT}
          disabled={uploading}
          onChange={(e) => void onPick(e)}
        />
        <Button
          icon="upload_file"
          loading={uploading}
          onClick={() => inputRef.current?.click()}
        >
          파일 첨부
        </Button>
        <p className="attachments__hint">
          파일당 최대 {MAX_MB}MB · 이미지(PNG·JPG·GIF·WebP)·PDF·오피스 문서·텍스트(TXT·CSV)
        </p>
      </div>

      {error ? (
        <EmptyState
          icon="error"
          title="첨부를 불러오지 못했습니다"
          description={`${error.message} (${error.code})`}
          action={
            <Button variant="outlined" icon="refresh" onClick={refetch}>
              다시 시도
            </Button>
          }
          className="py-8"
        />
      ) : isLoading || items === null ? (
        <div className="flex flex-col gap-2 p-5">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon="attach_file_off"
          title="첨부된 파일이 없습니다"
          description="참고 문서를 올려 두면 태스크를 보는 팀원이 함께 볼 수 있습니다."
          className="py-8"
        />
      ) : (
        <>
          <ul className="attachments">
            {paged.items.map((attachment) => (
              <li key={attachment.id} className="attachments__item">
                <span className="attachments__icon">
                  <Icon name={attachmentIcon(attachment.mimeType)} size={20} />
                </span>
                <div className="attachments__body">
                  <p className="attachments__name" title={attachment.fileName}>
                    {attachment.fileName}
                  </p>
                  <p className="attachments__meta">
                    {formatBytes(attachment.fileSize)} ·{" "}
                    {formatTimestampKo(attachment.createdAt)}
                    {currentUserId !== null &&
                      attachment.uploaderId === currentUserId &&
                      " · 내가 올림"}
                  </p>
                </div>
                {/* 삭제 확인은 그 행에서 바로 묻는다 — 다이얼로그를 하나 더 띄우지 않는다 */}
                {pendingDelete?.id === attachment.id ? (
                  <div className="attachments__confirm">
                    <span className="attachments__confirm-text">
                      삭제하면 되돌릴 수 없습니다.
                    </span>
                    <Button
                      variant="text"
                      size="sm"
                      disabled={deleting}
                      onClick={() => setPendingDelete(null)}
                    >
                      취소
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      loading={deleting}
                      onClick={() => void confirmDelete()}
                    >
                      삭제
                    </Button>
                  </div>
                ) : (
                  <div className="attachments__actions">
                    <IconButton
                      icon="download"
                      label={`${attachment.fileName} 다운로드`}
                      size="sm"
                      disabled={downloadingId === attachment.id}
                      onClick={() => void download(attachment)}
                    />
                    <IconButton
                      icon="delete"
                      label={`${attachment.fileName} 삭제`}
                      size="sm"
                      onClick={() => setPendingDelete(attachment)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <SectionPager
            pageIndex={paged.pageIndex}
            pageCount={paged.pageCount}
            total={paged.total}
            unit="개"
            onChange={paged.setPageIndex}
          />
        </>
      )}

    </Card>
  );
}
