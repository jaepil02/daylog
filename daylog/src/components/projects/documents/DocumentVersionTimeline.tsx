"use client";

// 버전 타임라인 — 문서 행 아래로 펼쳐지는 **제자리 확장(아코디언)**이다.
//
// 왜 다이얼로그가 아닌가: 문서 목록은 화면 표면이고, 여기서 버전 창을 띄우면 그 안에서
// 다시 업로드 창을 띄워야 해 팝업 내 팝업이 된다(§3-1 금지). 행 아래 확장으로 두면
// 업로드·속성 수정 다이얼로그가 언제나 유일한 1층 레이어로 남는다.
// (AttachmentSection의 인라인 삭제 확인을 목록 단위로 넓힌 형태다.)
//
// **무스크롤 처리 2단**(§5-4 — 이 영역에 스크롤 축을 두지 않는다):
//   ① 부모 표가 확장 중일 때 쪽당 문서 수를 줄여(8→4) 확장 영역이 쓸 세로를 비운다.
//   ② 버전 이력은 길이가 정해지지 않으므로 usePaged로 쪽을 나눈다(쪽당 3건 고정).
// 두 장치 덕에 버전이 100건이어도 이 영역의 높이는 상수다.
//
// 반려 사유 입력도 새 레이어를 만들지 않는다 — 그 버전 행 안에서 입력 줄로 전환한다.
// 반려는 사유가 필수다(계약: reviewVersion(id, false, comment) — UI에서 필수 검증).

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { formatBytes } from "@/components/attachments/attachment-format";
import { formatTimestampKo } from "@/components/board/task-format";
import { useDocumentVersions } from "@/lib/data/queries";
import {
  archiveDocument,
  downloadVersion,
  requestReview,
  reviewVersion,
} from "@/lib/data/mutations/documents";
import type { DocumentVersion, ProjectDocument } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { DocumentAccess } from "./useDocumentAccess";
import {
  REVIEW_COMMENT_MAX,
  VERSION_STATUS_BADGE,
  VERSION_STATUS_ICON,
  DOCUMENT_VERSION_STATUS_LABEL,
  isDocumentArchived,
} from "./document-format";
import "../projects.css";

/** 쪽당 버전 수 — 확장 행에 할당된 세로(문서 4행분)에 머리·쪽 컨트롤까지 들어가는 값 */
const VERSIONS_PER_PAGE = 3;

interface DocumentVersionTimelineProps {
  doc: ProjectDocument;
  /** CLOSED·보관 프로젝트 — 편집 컨트롤을 통째로 감춘다 */
  locked: boolean;
  access: DocumentAccess;
  /**
   * 업로드 다이얼로그 열기 — 창은 표 밖(부모)이 소유한다.
   * 최신 버전 번호를 함께 넘겨 업로드 창이 예상 번호를 정확히 계산하게 한다
   * (정본이 아니라 최신본 기준 — DocumentVersionUploadDialog의 latestVersionNo 주석).
   */
  onUpload: (latestVersionNo: string | null) => void;
  /** 속성 수정 다이얼로그 열기 */
  onEdit: () => void;
  /** 접근성 — 확장 행을 여는 버튼과 aria-controls로 연결된다 */
  id: string;
}

export function DocumentVersionTimeline({
  doc,
  locked,
  access,
  onUpload,
  onEdit,
  id,
}: DocumentVersionTimelineProps) {
  const toast = useToast();
  const query = useDocumentVersions(doc.id);
  const versions = query.data ?? null;
  const paged = usePaged<DocumentVersion>(versions, VERSIONS_PER_PAGE);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectComment, setRejectComment] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const archived = isDocumentArchived(doc);
  const readOnly = locked || archived;
  const canUpload = access.canContribute && !readOnly;
  const canManage = access.canManageDocument && !readOnly;

  /**
   * 다운로드 — 클릭 시점에만 60초 서명 URL을 발급한다(목록 렌더에서 발급하지 않는다).
   * 감사 로그(document_access_logs)도 이 호출 안에서 남는다.
   */
  const download = async (version: DocumentVersion) => {
    setDownloadingId(version.id);
    try {
      const url = await downloadVersion(version.id);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = version.fileName;
      anchor.rel = "noopener";
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      toast.apiError(err, "다운로드 링크를 발급하지 못했습니다.");
    } finally {
      setDownloadingId(null);
    }
  };

  const askReview = async (version: DocumentVersion) => {
    setActingId(version.id);
    try {
      await requestReview(version.id);
      toast.success(`v${version.versionNo} 검토를 요청했습니다.`);
    } catch (err) {
      toast.apiError(err, "검토를 요청하지 못했습니다.");
    } finally {
      setActingId(null);
    }
  };

  const approve = async (version: DocumentVersion) => {
    setActingId(version.id);
    try {
      await reviewVersion(version.id, true);
      toast.success(`v${version.versionNo}을(를) 승인했습니다.`);
    } catch (err) {
      toast.apiError(err, "승인 처리를 하지 못했습니다.");
    } finally {
      setActingId(null);
    }
  };

  const reject = async (version: DocumentVersion) => {
    const trimmed = rejectComment.trim();
    // 반려는 사유가 필수다 — 사유 없는 반려는 작성자가 무엇을 고쳐야 할지 알 수 없다
    if (trimmed.length < 1 || trimmed.length > REVIEW_COMMENT_MAX) {
      setRejectError(`반려 사유는 1~${REVIEW_COMMENT_MAX}자여야 합니다.`);
      return;
    }
    setRejectError(null);
    setActingId(version.id);
    try {
      await reviewVersion(version.id, false, trimmed);
      toast.success(`v${version.versionNo}을(를) 반려했습니다.`);
      setRejectingId(null);
      setRejectComment("");
    } catch (err) {
      toast.apiError(err, "반려 처리를 하지 못했습니다.");
    } finally {
      setActingId(null);
    }
  };

  const doArchive = async () => {
    setArchiving(true);
    try {
      await archiveDocument(doc.id);
      toast.success(`${doc.docNo}을(를) 폐기 처리했습니다.`);
      setConfirmArchive(false);
    } catch (err) {
      toast.apiError(err, "문서를 폐기하지 못했습니다.");
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className="doc-timeline" id={id}>
      <div className="doc-timeline__head">
        <h3 className="doc-timeline__head-title">
          <Icon name="history" size={16} />
          버전 이력
          {versions !== null && !query.isError && (
            <span className="doc-timeline__count"> {versions.length}건</span>
          )}
        </h3>

        {canUpload && (
          <Button
            size="sm"
            icon="upload_file"
            /* 계약상 목록은 최신순이라 첫 항목이 최신 버전이다 */
            onClick={() => onUpload(versions?.[0]?.versionNo ?? null)}
          >
            버전 올리기
          </Button>
        )}
        {canManage && (
          <>
            <Button
              variant="tonal"
              size="sm"
              icon="edit_document"
              disabled={confirmArchive}
              onClick={onEdit}
            >
              속성 수정
            </Button>
            <Button
              variant="danger-text"
              size="sm"
              icon="inventory_2"
              disabled={confirmArchive}
              onClick={() => setConfirmArchive(true)}
            >
              폐기
            </Button>
          </>
        )}
        {readOnly && (
          <Badge variant="neutral" icon="lock">
            {archived ? "폐기됨 · 읽기 전용" : "읽기 전용"}
          </Badge>
        )}
      </div>

      {/* 폐기 확인 — 새 팝업을 띄우지 않고 제자리에서 묻는다(§3-1) */}
      {confirmArchive && (
        <div className="project-confirm" role="group" aria-label="문서 폐기 확인">
          <Icon name="inventory_2" size={18} />
          <span className="project-confirm__text">
            폐기하면 이 문서와 버전이 읽기 전용이 되고 새 버전을 올릴 수 없습니다.
            계속할까요?
          </span>
          <Button
            variant="text"
            size="sm"
            disabled={archiving}
            onClick={() => setConfirmArchive(false)}
          >
            취소
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={archiving}
            onClick={() => void doArchive()}
          >
            폐기
          </Button>
        </div>
      )}

      {query.isPending ? (
        <div className="doc-timeline__skeleton" aria-hidden>
          {Array.from({ length: VERSIONS_PER_PAGE }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
          <p className="sr-only" role="status">
            버전 이력을 불러오는 중입니다.
          </p>
        </div>
      ) : query.isError ? (
        <div className="doc-timeline__section-error">
          <p className="project-detail__muted">버전 이력을 불러오지 못했습니다.</p>
          <Button
            variant="text"
            size="sm"
            icon="refresh"
            onClick={() => void query.refetch()}
          >
            다시 시도
          </Button>
        </div>
      ) : (versions?.length ?? 0) === 0 ? (
        <EmptyState
          icon="upload_file"
          title="아직 올라온 버전이 없습니다"
          description={
            canUpload
              ? "'버전 올리기'로 첫 파일을 올리면 이 자리에 이력이 쌓입니다."
              : readOnly
                ? "읽기 전용 상태라 새 버전을 올릴 수 없습니다."
                : "버전 업로드는 이 프로젝트의 PM·PL·멤버가 합니다."
          }
          className="doc-timeline__state"
        />
      ) : (
        <>
          <ul className="doc-timeline__list">
            {paged.items.map((version) => {
              const isCurrent = version.id === doc.currentVersionId;
              const busy = actingId === version.id;
              const rejecting = rejectingId === version.id;
              // 승인 절차가 없는 문서(requiresApproval=false)는 최신본이 곧 정본이라
              // 검토·승인 컨트롤 자체를 두지 않는다(0740 설계 ③).
              const canAskReview =
                doc.requiresApproval &&
                !readOnly &&
                version.status === "DRAFT" &&
                // uploaderId·myUserId 둘 다 null일 수 있다(탈퇴 계정 · 프로필 조회 전).
                // null === null로 "업로더 본인"이 성립하지 않도록 먼저 막는다.
                access.myUserId !== null &&
                version.uploaderId === access.myUserId;
              const canJudge =
                doc.requiresApproval &&
                !readOnly &&
                version.status === "IN_REVIEW" &&
                access.canReview;

              return (
                <li
                  key={version.id}
                  className={cn("doc-ver", isCurrent && "doc-ver--current")}
                >
                  <span className="doc-ver__no">v{version.versionNo}</span>

                  <div className="doc-ver__body">
                    <div className="doc-ver__head">
                      <Badge
                        variant={VERSION_STATUS_BADGE[version.status]}
                        icon={VERSION_STATUS_ICON[version.status]}
                      >
                        {DOCUMENT_VERSION_STATUS_LABEL[version.status]}
                      </Badge>
                      {isCurrent && (
                        <Badge variant="primary" icon="star">
                          정본
                        </Badge>
                      )}
                      <span
                        className="doc-ver__meta"
                        title={`${version.fileName} · ${formatBytes(version.fileSize)}`}
                      >
                        {version.uploaderName} · {formatTimestampKo(version.createdAt)}{" "}
                        · {formatBytes(version.fileSize)}
                      </span>
                    </div>

                    <p className="doc-ver__note" title={version.changeNote}>
                      {version.changeNote}
                    </p>

                    {version.reviewedAt && (
                      <p
                        className="doc-ver__review"
                        title={version.reviewComment ?? undefined}
                      >
                        {version.status === "REJECTED" ? "반려" : "승인"}{" "}
                        {version.reviewerName ?? "확인 불가"} ·{" "}
                        {formatTimestampKo(version.reviewedAt)}
                        {version.reviewComment && <> · {version.reviewComment}</>}
                      </p>
                    )}
                  </div>

                  {rejecting ? (
                    /* 반려 사유 — 그 행에서 바로 받는다(팝업을 하나 더 띄우지 않는다) */
                    <div className="doc-ver__reject">
                      <TextField
                        className="doc-ver__reject-field"
                        label={`v${version.versionNo} 반려 사유`}
                        required
                        value={rejectComment}
                        maxLength={REVIEW_COMMENT_MAX}
                        error={rejectError}
                        autoFocus
                        disabled={busy}
                        onChange={(e) => setRejectComment(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void reject(version);
                          }
                        }}
                      />
                      <Button
                        variant="text"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(null);
                          setRejectError(null);
                        }}
                      >
                        취소
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={busy}
                        onClick={() => void reject(version)}
                      >
                        반려
                      </Button>
                    </div>
                  ) : (
                    <div className="doc-ver__actions">
                      {canAskReview && (
                        <Button
                          variant="tonal"
                          size="sm"
                          icon="send"
                          loading={busy}
                          onClick={() => void askReview(version)}
                        >
                          검토 요청
                        </Button>
                      )}
                      {canJudge && (
                        <>
                          <Button
                            variant="tonal"
                            size="sm"
                            icon="check"
                            loading={busy}
                            onClick={() => void approve(version)}
                          >
                            승인
                          </Button>
                          <Button
                            variant="danger-text"
                            size="sm"
                            icon="close"
                            disabled={busy}
                            onClick={() => {
                              setRejectingId(version.id);
                              setRejectComment("");
                              setRejectError(null);
                            }}
                          >
                            반려
                          </Button>
                        </>
                      )}
                      <IconButton
                        icon="download"
                        label={`v${version.versionNo} (${version.fileName}) 다운로드`}
                        size="sm"
                        disabled={downloadingId === version.id}
                        onClick={() => void download(version)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <SectionPager
            pageIndex={paged.pageIndex}
            pageCount={paged.pageCount}
            total={paged.total}
            unit="건"
            onChange={paged.setPageIndex}
          />
        </>
      )}
    </div>
  );
}
