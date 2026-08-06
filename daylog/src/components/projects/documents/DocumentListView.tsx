"use client";

// PROJ-DOCS (/projects/[id]/documents) — 산출물 목록 + 버전 타임라인.
//
// **카드 격자다**(2026-08-06 — 종전 표에서 전환). 문서 한 건이 카드 한 장이고
// 문서번호(펼침 토글)·분류 배지가 머리에, 제목·담당자·납품 여부가 본문에, 정본 버전과
// 그 상태가 발 줄에 온다. 번호는 tabular-nums라 자릿수가 흔들리지 않는다.
//
// **카드 클릭 → 제자리 확장**: 버전 이력은 새 다이얼로그가 아니라 격자 폭을 가로지르는
// 패널로 그 카드 아래에 펼친다(CardSpan). 창을 띄우면 그 안에서 다시 업로드 창을 띄워야
// 해 팝업 내 팝업이 되기 때문이다(§3-1). 업로드·속성 수정 다이얼로그는 격자 밖(이
// 컴포넌트)이 소유해 언제나 유일한 1층 레이어다.
//   · 카드 한 칸(최대 1/3 폭)에 타임라인을 넣으면 아무것도 읽히지 않아 폭을 가로지른다.
//
// **무스크롤(§5-4)**: 격자에 스크롤 축을 두지 않는다.
//   · 접힘 상태는 쪽당 8장, 한 장이 펼쳐지면 쪽당 4장으로 줄여 확장 영역이 쓸 세로를 낸다.
//   · 펼친 문서가 있으면 **그 문서가 있는 쪽**을 보여 준다(F-DOC-02 — 아래 pageIndex 파생).
//   · 버전 이력 자체도 쪽 나눔이라(DocumentVersionTimeline) 이력 길이와 무관하게 높이가 상수다.
// 카드라 768px 경계에서 표→카드 전환 규칙이 따로 필요 없다 — 열 수만 줄어든다(§5-5).
//
// **폐기 문서 표기는 방어 표기다**: archived_at 기록이 이력이라 흐림 처리 + '폐기' 배지를
// 준비해 두지만, useProjectDocuments가 조회 단계에서 `.is("archived_at", null)`로 이미
// 걸러 내려(queries.ts 실측) 이 분기는 앱 경로로 도달하지 않는다. 그 계약이 바뀌어 폐기
// 건이 섞여 들어와도 정체가 드러나도록 남겨 둔다(PROJ-LIST의 '보관' 배지와 같은 판단).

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
import {
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  isProjectLocked,
  projectLockReason,
} from "../project-format";
import { ProjectSubNav } from "../ProjectSubNav";
import {
  CardBadges,
  CardCell,
  CardChip,
  CardChips,
  CardEyebrow,
  CardFoot,
  CardFootLead,
  CardGrid,
  CardSpan,
  CardTitle,
  CardToggle,
  CardTop,
  EntityCard,
} from "../ProjectCards";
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

/**
 * 접힘 상태의 쪽당 카드 수 — 뒤로 링크·헤더·하위 메뉴·필터 2군·쪽 컨트롤을 뺀 잔여 높이 기준.
 * 표(행 ~44px)에서 카드(~165px)로 바뀌어 종전 8을 6으로 줄였다 — 3열 기준 2행이다.
 * 정확한 상한은 브라우저 실측이 필요하다(§5-4 — 넘치면 더 줄인다).
 */
const PER_PAGE = 6;
/** 한 장이 펼쳐졌을 때의 쪽당 카드 수 — 줄인 3장(1행)분이 곧 확장 패널의 세로 예산이다 */
const PER_PAGE_EXPANDED = 3;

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
  const openIndex =
    expandedId === null ? -1 : filtered.findIndex((d) => d.id === expandedId);
  const openId = openIndex >= 0 ? expandedId : null;
  const perPage = openId === null ? PER_PAGE : PER_PAGE_EXPANDED;
  const paged = usePaged<ProjectDocument>(filtered, perPage);

  /**
   * **펼친 문서가 있으면 그 문서가 있는 쪽이 정본이다**(F-DOC-02 수정).
   *
   * 펼치면 쪽 크기가 8→4로 줄어 그 문서가 다른 쪽으로 밀린다. 종전에는 카드 클릭
   * 경로에서만 setPageIndex로 따라갔고, **등록 직후 자동 펼침**(onRegistered)에는 그
   * 보정이 없었다 — 목록은 등록이 끝난 뒤 도착하므로 그 시점에 새 문서의 위치를 알
   * 수 없어 명령형 이동이 애초에 불가능했다. 쪽 번호를 명령형으로 옮기는 대신
   * **펼친 문서의 위치에서 파생**하면 두 경로가 같은 규칙 하나로 맞는다.
   */
  const pageIndex =
    openIndex >= 0 ? Math.floor(openIndex / perPage) : paged.pageIndex;
  const items =
    pageIndex === paged.pageIndex
      ? paged.items
      : filtered.slice(pageIndex * perPage, pageIndex * perPage + perPage);

  const total = documents?.length ?? 0;
  const isFiltered = typeFilter !== "ALL" || statusFilter !== "ALL";

  const resetFilters = () => {
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setExpandedId(null);
    paged.setPageIndex(0);
  };

  /**
   * 카드 펼침/접기. 쪽 이동은 여기서 명령형으로 하지 않는다 — 위 pageIndex 파생이
   * 펼친 문서가 있는 쪽을 그대로 보여 주므로 클릭 경로와 등록 직후 자동 펼침 경로가
   * 같은 규칙 하나를 탄다(F-DOC-02).
   */
  const toggle = (doc: ProjectDocument) => {
    setExpandedId(openId === doc.id ? null : doc.id);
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
            <p className="sr-only">
              산출물 카드 목록 — 카드마다 문서번호·제목·분류·담당자·납품 대상과 정본 버전이
              들어갑니다. 카드를 선택하면 그 아래로 버전 이력이 펼쳐집니다. 정본 버전은 승인이
              필요한 문서면 승인된 버전을, 그렇지 않으면 최신 버전을 가리킵니다.
            </p>
            <CardGrid cols={3} label="산출물 목록">
              {items.map((doc) => {
                const open = openId === doc.id;
                const archived = isDocumentArchived(doc);
                const panelId = `doc-versions-${doc.id}`;
                return [
                  <CardCell key={doc.id}>
                    <EntityCard
                      open={open}
                      muted={archived}
                      onClick={() => toggle(doc)}
                    >
                      <CardTop>
                        {/* 키보드 경로 — 카드 클릭과 같은 동작을 버튼이 갖는다(§5-2) */}
                        <CardToggle
                          open={open}
                          controls={panelId}
                          onToggle={() => toggle(doc)}
                        >
                          <CardEyebrow title={doc.docNo}>{doc.docNo}</CardEyebrow>
                        </CardToggle>
                        <CardBadges>
                          {archived && (
                            <Badge variant="neutral" icon="inventory_2">
                              폐기
                            </Badge>
                          )}
                          <Badge
                            variant={DOCUMENT_TYPE_BADGE[doc.docType]}
                            icon={DOCUMENT_TYPE_ICON[doc.docType]}
                          >
                            {DOCUMENT_TYPE_LABEL[doc.docType]}
                          </Badge>
                        </CardBadges>
                      </CardTop>

                      <CardTitle title={doc.title}>{doc.title}</CardTitle>

                      <CardChips>
                        <CardChip icon="person" ellipsis title={doc.ownerName}>
                          {doc.ownerName}
                        </CardChip>
                        {doc.isDeliverable && (
                          <CardChip icon="local_shipping" tone="strong">
                            납품 대상
                          </CardChip>
                        )}
                        {!doc.requiresApproval && (
                          <CardChip icon="bolt">승인 불필요</CardChip>
                        )}
                      </CardChips>

                      <CardFoot split>
                        <CardFootLead icon="bookmark">정본</CardFootLead>
                        {doc.currentVersionNo ? (
                          <span className="pcard__badges">
                            <span className="pcard__chip pcard__chip--strong">
                              v{doc.currentVersionNo}
                            </span>
                            {doc.currentVersionStatus && (
                              <Badge
                                variant={VERSION_STATUS_BADGE[doc.currentVersionStatus]}
                                icon={VERSION_STATUS_ICON[doc.currentVersionStatus]}
                              >
                                {DOCUMENT_VERSION_STATUS_LABEL[doc.currentVersionStatus]}
                              </Badge>
                            )}
                          </span>
                        ) : (
                          <span className="pcard__chip pcard__chip--muted">
                            버전 없음
                          </span>
                        )}
                      </CardFoot>
                    </EntityCard>
                  </CardCell>,
                  open ? (
                    <CardSpan key={`${doc.id}-panel`}>
                      <div className="pcard-panel">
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
                      </div>
                    </CardSpan>
                  ) : null,
                ];
              })}
            </CardGrid>
            <SectionPager
              pageIndex={pageIndex}
              pageCount={paged.pageCount}
              total={paged.total}
              unit="건"
              /* 펼친 카드가 쪽을 고정하므로(F-DOC-02 파생) 쪽을 옮길 때는 먼저 접는다 —
                 접지 않으면 파생이 곧바로 원래 쪽으로 되돌려 버튼이 먹통으로 보인다. */
              onChange={(index) => {
                setExpandedId(null);
                paged.setPageIndex(index);
              }}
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

/** 실제 카드와 같은 골격 — 데이터 도착 시 레이아웃 시프트가 없다(§5-2) */
function TableSkeleton() {
  return (
    <>
      <CardGrid cols={3} ariaHidden>
        {Array.from({ length: PER_PAGE }, (_, i) => (
          <CardCell key={i}>
            <EntityCard>
              <CardTop>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-16 rounded-m3-full" />
              </CardTop>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-5 w-2/5" />
            </EntityCard>
          </CardCell>
        ))}
      </CardGrid>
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
