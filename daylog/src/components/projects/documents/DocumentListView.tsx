"use client";

// PROJ-DOCS (/projects/[id]/documents) — 산출물 목록 + 버전 타임라인.
//
// 표 구성: 문서번호·제목·분류·정본 버전·담당자·납품 대상. 수치·번호 열은 tabular-nums라
// 자릿수가 흔들리지 않는다(ProjectMembersView와 같은 규약).
//
// **행 클릭 → 제자리 확장**: 버전 이력은 새 다이얼로그가 아니라 그 행 아래로 펼친다.
// 창을 띄우면 그 안에서 다시 업로드 창을 띄워야 해 팝업 내 팝업이 되기 때문이다(§3-1).
// 업로드·속성 수정 다이얼로그는 표 밖(이 컴포넌트)이 소유해 언제나 유일한 1층 레이어다.
//
// **무스크롤(§5-4)**: 표에 스크롤 축을 두지 않는다.
//   · 접힘 상태는 쪽당 8행, 한 행이 펼쳐지면 쪽당 4행으로 줄여 확장 영역이 쓸 세로를 낸다.
//   · 펼칠 때 그 문서가 있는 쪽으로 함께 이동한다(쪽 크기가 바뀌어 위치가 밀리므로).
//   · 버전 이력 자체도 쪽 나눔이라(DocumentVersionTimeline) 이력 길이와 무관하게 높이가 상수다.
// 768px 미만은 표를 카드 목록으로 바꾼다(td[data-label] — ADMIN-USERS·PROJ-MEMBERS 선례).
//
// **폐기 문서를 숨기지 않는다**: 행 삭제가 아니라 archived_at 기록이 이력이므로(0740 설계)
// 회색 처리 + '폐기' 배지로 구분만 한다. 색만으로 가르지 않도록 배지 텍스트를 함께 둔다.

import { useMemo, useState } from "react";
import Link from "next/link";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProject, useProjectDocuments, useProjectMembers } from "@/lib/data/queries";
import type { DocumentType, DocumentVersionStatus, Project, ProjectDocument } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  isProjectLocked,
  projectLockReason,
} from "../project-format";
import { ProjectSubNav } from "../ProjectSubNav";
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_BADGE,
  DOCUMENT_TYPE_ICON,
  DOCUMENT_TYPE_LABEL,
  VERSION_STATUSES,
  VERSION_STATUS_BADGE,
  VERSION_STATUS_ICON,
  DOCUMENT_VERSION_STATUS_LABEL,
  isDocumentArchived,
  sortDocuments,
} from "./document-format";
import { DocumentEditDialog } from "./DocumentEditDialog";
import { DocumentRegisterDialog } from "./DocumentRegisterDialog";
import { DocumentVersionTimeline } from "./DocumentVersionTimeline";
import { DocumentVersionUploadDialog } from "./DocumentVersionUploadDialog";
import { useDocumentAccess } from "./useDocumentAccess";
import "../projects.css";

/** 접힘 상태의 쪽당 행 수 — 헤더·하위 메뉴·툴바·쪽 컨트롤을 뺀 잔여 높이 기준 */
const PER_PAGE = 8;
/** 한 행이 펼쳐졌을 때의 쪽당 행 수 — 줄인 4행분이 곧 확장 영역의 세로 예산이다 */
const PER_PAGE_EXPANDED = 4;

type TypeFilter = "ALL" | DocumentType;
/** NONE = 아직 버전이 올라오지 않은 문서 — "정본 없음"도 하나의 상태다 */
type StatusFilter = "ALL" | DocumentVersionStatus | "NONE";

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  ...DOCUMENT_TYPES.map((t) => ({
    value: t as TypeFilter,
    label: DOCUMENT_TYPE_LABEL[t],
  })),
];

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  ...VERSION_STATUSES.map((s) => ({
    value: s as StatusFilter,
    label: DOCUMENT_VERSION_STATUS_LABEL[s],
  })),
  { value: "NONE", label: "버전 없음" },
];

interface DocumentListViewProps {
  projectId: string;
}

export function DocumentListView({ projectId }: DocumentListViewProps) {
  const projectQuery = useProject(projectId);
  const membersQuery = useProjectMembers(projectId);
  const members = membersQuery.data ?? null;
  const access = useDocumentAccess(members);
  const project = projectQuery.data ?? null;

  if (projectQuery.isPending) return <DocumentsSkeleton />;

  if (projectQuery.isError) {
    return (
      <div className="projects-page">
        <BackLink projectId={projectId} />
        <EmptyState
          icon="error"
          title="프로젝트를 불러오지 못했습니다"
          description="네트워크 상태를 확인하고 다시 시도해 주세요."
          action={
            <Button
              variant="tonal"
              icon="refresh"
              onClick={() => void projectQuery.refetch()}
            >
              다시 시도
            </Button>
          }
          className="projects-page__state"
        />
      </div>
    );
  }

  if (project === null) {
    /* 없음과 가시 범위 밖을 구분하지 않는다 — 대상의 존재를 노출하지 않는다 */
    return (
      <div className="projects-page">
        <BackLink projectId={projectId} />
        <EmptyState
          icon="lock"
          title="프로젝트를 찾을 수 없습니다"
          description="주소가 잘못되었거나 열람 권한이 없습니다."
          action={
            <LinkButton variant="tonal" icon="arrow_back" href="/projects">
              프로젝트 목록으로
            </LinkButton>
          }
          className="projects-page__state"
        />
      </div>
    );
  }

  return <DocumentsBody project={project} access={access} />;
}

interface DocumentsBodyProps {
  project: Project;
  access: ReturnType<typeof useDocumentAccess>;
}

function DocumentsBody({ project, access }: DocumentsBodyProps) {
  const query = useProjectDocuments(project.id);
  const documents = query.data ?? null;

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  /** 업로드 대상 — 예상 번호 계산을 위해 타임라인이 본 최신 버전 번호를 함께 들고 온다 */
  const [uploadTarget, setUploadTarget] = useState<{
    doc: ProjectDocument;
    latestVersionNo: string | null;
  } | null>(null);
  const [editTarget, setEditTarget] = useState<ProjectDocument | null>(null);

  const locked = isProjectLocked(project);
  const lockReason = projectLockReason(project);
  // 종료·보관 프로젝트는 편집 컨트롤을 통째로 감춘다(상세·투입 화면과 같은 규약).
  // 역할 미확정 구간에는 렌더하지 않는다(깜빡임 방지 — 01_standards §4).
  const canRegister = !access.loading && access.canContribute && !locked;

  const filtered = useMemo(() => {
    if (!documents) return [];
    return sortDocuments(documents).filter((doc) => {
      if (typeFilter !== "ALL" && doc.docType !== typeFilter) return false;
      if (statusFilter === "ALL") return true;
      if (statusFilter === "NONE") return doc.currentVersionStatus === null;
      return doc.currentVersionStatus === statusFilter;
    });
  }, [documents, typeFilter, statusFilter]);

  // 필터가 바뀌어 펼친 문서가 목록에서 빠지면 쪽 크기를 원래대로 되돌린다
  // (상태를 이펙트로 되맞추지 않고 파생에서 조인다 — usePaged와 같은 방식).
  const openId =
    expandedId !== null && filtered.some((d) => d.id === expandedId)
      ? expandedId
      : null;
  const perPage = openId === null ? PER_PAGE : PER_PAGE_EXPANDED;
  const paged = usePaged<ProjectDocument>(filtered, perPage);

  const total = documents?.length ?? 0;
  const isFiltered = typeFilter !== "ALL" || statusFilter !== "ALL";

  const resetFilters = () => {
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setExpandedId(null);
    paged.setPageIndex(0);
  };

  /**
   * 행 펼침/접기. 펼칠 때는 쪽 크기가 8→4로 줄어 그 문서가 다른 쪽으로 밀리므로
   * 새 쪽 크기 기준의 쪽으로 함께 이동한다 — 눌렀는데 아무 일도 안 일어나 보이는 것을 막는다.
   */
  const toggle = (doc: ProjectDocument) => {
    if (openId === doc.id) {
      setExpandedId(null);
      return;
    }
    const index = filtered.findIndex((d) => d.id === doc.id);
    setExpandedId(doc.id);
    if (index >= 0) paged.setPageIndex(Math.floor(index / PER_PAGE_EXPANDED));
  };

  return (
    <div className="projects-page">
      <div className="projects-page__top">
        <BackLink projectId={project.id} />

        <div className="project-head">
          <div className="project-head__title">
            <span className="project-head__code">{project.code}</span>
            <h1 className="project-head__name" title={project.name}>
              {project.name}
            </h1>
            <Badge
              variant={PROJECT_STATUS_BADGE[project.status]}
              icon={PROJECT_STATUS_ICON[project.status]}
            >
              {PROJECT_STATUS_LABEL[project.status]}
            </Badge>
            {lockReason && (
              <Badge variant="neutral" icon="lock">
                {lockReason}
              </Badge>
            )}
          </div>
          {canRegister && (
            <div className="project-head__actions">
              <Button icon="note_add" onClick={() => setRegisterOpen(true)}>
                산출물 등록
              </Button>
            </div>
          )}
        </div>

        <ProjectSubNav projectId={project.id} />

        <div className="projects-toolbar">
          <div className="doc-filters">
            <div
              className="projects-toolbar__filters"
              role="group"
              aria-label="분류 필터"
            >
              {TYPE_FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  size="sm"
                  selected={typeFilter === f.value}
                  onClick={() => {
                    setTypeFilter(f.value);
                    setExpandedId(null);
                    paged.setPageIndex(0);
                  }}
                >
                  {f.label}
                </Chip>
              ))}
            </div>
            <div
              className="projects-toolbar__filters"
              role="group"
              aria-label="정본 상태 필터"
            >
              {STATUS_FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  size="sm"
                  selected={statusFilter === f.value}
                  onClick={() => {
                    setStatusFilter(f.value);
                    setExpandedId(null);
                    paged.setPageIndex(0);
                  }}
                >
                  {f.label}
                </Chip>
              ))}
            </div>
          </div>
          {documents !== null && !query.isError && (
            <span className="projects-toolbar__count" role="status">
              {isFiltered ? (
                <>
                  표시 <strong>{filtered.length}</strong>건 · 전체{" "}
                  <strong>{total}</strong>건
                </>
              ) : (
                <>
                  전체 <strong>{total}</strong>건
                </>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="projects-page__body">
        {query.isPending ? (
          <TableSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="error"
            title="산출물을 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button
                variant="tonal"
                icon="refresh"
                onClick={() => void query.refetch()}
              >
                다시 시도
              </Button>
            }
            className="projects-page__state"
          />
        ) : total === 0 ? (
          canRegister ? (
            <EmptyState
              icon="note_add"
              title="아직 등록된 산출물이 없습니다"
              description="'산출물 등록'으로 문서를 만들면 문서번호가 자동으로 매겨지고, 그 아래로 버전을 쌓습니다."
              action={
                <Button icon="note_add" onClick={() => setRegisterOpen(true)}>
                  산출물 등록
                </Button>
              }
              className="projects-page__state"
            />
          ) : (
            /* 권한 없음 — 조회는 성공했으나 등록 표면이 없는 참여자다(에러가 아니다) */
            <EmptyState
              icon="folder_open"
              title="아직 등록된 산출물이 없습니다"
              description={
                locked
                  ? "종료·보관된 프로젝트라 새 산출물을 등록하지 않습니다."
                  : "산출물 등록은 이 프로젝트의 PM·PL·멤버가 합니다. 열람 권한만 있으면 등록 버튼이 보이지 않습니다."
              }
              className="projects-page__state"
            />
          )
        ) : filtered.length === 0 ? (
          /* 데이터 부재가 아니라 필터 결과 0 — 문안으로 구분한다(§5-2) */
          <EmptyState
            icon="filter_alt_off"
            title="조건에 맞는 산출물이 없습니다"
            description="분류·상태 필터를 바꾸거나 '전체'로 되돌려 보세요."
            action={
              <Button variant="text" icon="filter_alt_off" onClick={resetFilters}>
                필터 초기화
              </Button>
            }
            className="projects-page__state"
          />
        ) : (
          <>
            <div className="doc-panel">
              <table className="doc-table">
                <caption className="sr-only">
                  산출물 목록 — 문서번호·제목·분류·정본 버전·담당자·납품 대상. 행을
                  선택하면 그 아래로 버전 이력이 펼쳐집니다. 정본 버전은 승인이 필요한
                  문서면 승인된 버전을, 그렇지 않으면 최신 버전을 가리킵니다. 폐기된
                  문서는 회색으로 표시되고 폐기 배지가 함께 붙습니다.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">문서번호</th>
                    <th scope="col">제목</th>
                    <th scope="col">분류</th>
                    <th scope="col">정본 버전</th>
                    <th scope="col">담당자</th>
                    <th scope="col" className="doc-table__cell--deliverable">
                      납품
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((doc) => {
                    const open = openId === doc.id;
                    const archived = isDocumentArchived(doc);
                    const panelId = `doc-versions-${doc.id}`;
                    return [
                      <tr
                        key={doc.id}
                        className={cn(
                          "doc-table__row",
                          open && "doc-table__row--open",
                          archived && "doc-table__row--archived",
                        )}
                        onClick={() => toggle(doc)}
                      >
                        <td data-label="문서번호">
                          {/* 키보드 경로 — 행 클릭과 같은 동작을 버튼이 갖는다(§5-2) */}
                          <button
                            type="button"
                            className="doc-table__toggle"
                            aria-expanded={open}
                            aria-controls={panelId}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(doc);
                            }}
                          >
                            <Icon
                              name={open ? "expand_more" : "chevron_right"}
                              size={18}
                            />
                            <span className="doc-table__no" title={doc.docNo}>
                              {doc.docNo}
                            </span>
                          </button>
                        </td>
                        <td data-label="제목">
                          <span className="doc-table__title-cell">
                            <span className="doc-table__title" title={doc.title}>
                              {doc.title}
                            </span>
                            {archived && (
                              <Badge variant="neutral" icon="inventory_2">
                                폐기
                              </Badge>
                            )}
                            {!doc.requiresApproval && (
                              <Badge variant="neutral" icon="bolt">
                                승인 불필요
                              </Badge>
                            )}
                          </span>
                        </td>
                        <td data-label="분류">
                          <Badge
                            variant={DOCUMENT_TYPE_BADGE[doc.docType]}
                            icon={DOCUMENT_TYPE_ICON[doc.docType]}
                          >
                            {DOCUMENT_TYPE_LABEL[doc.docType]}
                          </Badge>
                        </td>
                        <td data-label="정본 버전">
                          {doc.currentVersionNo ? (
                            <span className="doc-table__version">
                              <span className="doc-table__version-no">
                                v{doc.currentVersionNo}
                              </span>
                              {doc.currentVersionStatus && (
                                <Badge
                                  variant={
                                    VERSION_STATUS_BADGE[doc.currentVersionStatus]
                                  }
                                  icon={
                                    VERSION_STATUS_ICON[doc.currentVersionStatus]
                                  }
                                >
                                  {DOCUMENT_VERSION_STATUS_LABEL[doc.currentVersionStatus]}
                                </Badge>
                              )}
                            </span>
                          ) : (
                            <span className="doc-table__muted">버전 없음</span>
                          )}
                        </td>
                        <td data-label="담당자">
                          <span className="doc-table__owner" title={doc.ownerName}>
                            {doc.ownerName}
                          </span>
                        </td>
                        <td
                          data-label="납품"
                          className="doc-table__cell--deliverable"
                        >
                          {doc.isDeliverable ? (
                            <Badge variant="success" icon="local_shipping">
                              납품
                            </Badge>
                          ) : (
                            <span className="doc-table__muted">—</span>
                          )}
                        </td>
                      </tr>,
                      open ? (
                        <tr key={`${doc.id}-panel`} className="doc-table__panel">
                          <td colSpan={6}>
                            <DocumentVersionTimeline
                              id={panelId}
                              doc={doc}
                              locked={locked}
                              access={access}
                              onUpload={(latestVersionNo) =>
                                setUploadTarget({ doc, latestVersionNo })
                              }
                              onEdit={() => setEditTarget(doc)}
                            />
                          </td>
                        </tr>
                      ) : null,
                    ];
                  })}
                </tbody>
              </table>
            </div>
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

      {registerOpen && (
        <DocumentRegisterDialog
          projectId={project.id}
          onClose={() => setRegisterOpen(false)}
          /* 등록 직후 그 문서를 펼쳐 바로 첫 버전을 올릴 수 있게 한다 */
          onRegistered={(id) => setExpandedId(id)}
        />
      )}
      {uploadTarget && (
        <DocumentVersionUploadDialog
          document={uploadTarget.doc}
          latestVersionNo={uploadTarget.latestVersionNo}
          onClose={() => setUploadTarget(null)}
        />
      )}
      {editTarget && (
        <DocumentEditDialog
          document={editTarget}
          onClose={() => setEditTarget(null)}
        />
      )}
    </div>
  );
}

function BackLink({ projectId }: { projectId: string }) {
  return (
    <Link href={`/projects/${projectId}`} className="project-back">
      <Icon name="arrow_back" size={18} />
      프로젝트 개요
    </Link>
  );
}

/** 실제 표와 같은 골격 — 데이터 도착 시 레이아웃 시프트가 없다(§5-2) */
function TableSkeleton() {
  return (
    <>
      <div className="doc-panel" aria-hidden>
        <div className="doc-table__skeleton">
          {Array.from({ length: PER_PAGE }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">
        산출물 목록을 불러오는 중입니다.
      </p>
    </>
  );
}

function DocumentsSkeleton() {
  return (
    <div className="projects-page">
      <div className="projects-page__top" aria-hidden>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-10 w-80 rounded-m3-sm" />
        <Skeleton className="h-8 w-full" />
      </div>
      <div className="projects-page__body">
        <TableSkeleton />
      </div>
    </div>
  );
}
