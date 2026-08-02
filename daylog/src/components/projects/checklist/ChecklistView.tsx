"use client";

// PROJ-CHECKLIST (/projects/[id]/checklist) — 산출물 체크리스트(항목 기반 · 0790).
//
// 표 구성: 이름·분류·필수·연결 문서·완료(+PM·PL·admin 관리 열). "내야 할 산출물"의 계획 대
// 실적 대조표다 — 산출물 화면(PROJ-DOCS)이 등록된 문서만 보이는 것과 달리, 여기는
// **안 낸 것이 드러난다**(미연결·미승인 행).
//
// **문서 연결이 곧 체크다**: 행 안 인라인 셀렉트로 그 프로젝트의 문서를 연결하면 완료
// 판정이 파생된다(승인 필요 문서는 정본이 APPROVED여야 완료 — 판정은 useChecklist가
// 담당하고 화면은 표시만 한다). 연결 변경에 다이얼로그를 띄우지 않는다(§3-1).
//
// 무스크롤(§5-4): usePaged + SectionPager 쪽 나눔, 768px 미만 카드 전환(td[data-label]).

import { useMemo, useState } from "react";
import Link from "next/link";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  useChecklist,
  useProject,
  useProjectDocuments,
  useProjectMembers,
} from "@/lib/data/queries";
import {
  deleteChecklistItem,
  updateChecklistItem,
} from "@/lib/data/mutations/checklist";
import {
  DOCUMENT_TYPE_LABEL,
  type ChecklistItem,
  type Project,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  isProjectLocked,
  projectLockReason,
} from "../project-format";
import { ProjectSubNav } from "../ProjectSubNav";
import { checklistSummary, sortChecklist } from "./checklist-format";
import { ChecklistItemDialog } from "./ChecklistItemDialog";
import { useChecklistAccess } from "./useChecklistAccess";
import "../projects.css";

/** 한 쪽 행 수 — 헤더·하위 메뉴·요약 줄·쪽 컨트롤을 뺀 기준 뷰포트 잔여 높이에 맞춘 값 */
const PER_PAGE = 8;

interface ChecklistViewProps {
  projectId: string;
}

export function ChecklistView({ projectId }: ChecklistViewProps) {
  const projectQuery = useProject(projectId);
  const membersQuery = useProjectMembers(projectId);
  const access = useChecklistAccess(membersQuery.data ?? null);
  const project = projectQuery.data ?? null;

  if (projectQuery.isPending) return <ChecklistSkeleton />;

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

  return (
    <ChecklistBody
      project={project}
      canManage={!access.loading && access.canManage}
    />
  );
}

interface ChecklistBodyProps {
  project: Project;
  canManage: boolean;
}

function ChecklistBody({ project, canManage }: ChecklistBodyProps) {
  const toast = useToast();
  const query = useChecklist(project.id);
  const items = query.data ?? null;
  // 연결 후보 — 그 프로젝트의 문서(폐기 제외 · useProjectDocuments 계약). 조회 실패 시
  // 연결 셀렉트만 비활성(항목 표는 그대로) — 부분 실패 격리.
  const docsQuery = useProjectDocuments(project.id);
  const docs = docsQuery.data ?? null;

  const [formTarget, setFormTarget] = useState<ChecklistItem | "new" | null>(null);
  /** 삭제 확인 중인 항목 id — 행 안에서만 전환된다 */
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const locked = isProjectLocked(project);
  const lockReason = projectLockReason(project);
  // 종료·보관 프로젝트는 편집 컨트롤을 통째로 감춘다(상세 화면과 같은 규약)
  const showManage = canManage && !locked;

  const sorted = useMemo(() => sortChecklist(items ?? []), [items]);
  const paged = usePaged<ChecklistItem>(sorted, PER_PAGE);
  const summary = checklistSummary(sorted);

  const link = async (item: ChecklistItem, documentId: string | null) => {
    setLinkingId(item.id);
    try {
      await updateChecklistItem(item.id, { documentId });
      toast.success(
        documentId
          ? `'${item.name}'에 문서를 연결했습니다.`
          : `'${item.name}'의 연결을 해제했습니다.`,
      );
    } catch (err) {
      toast.apiError(err, "문서를 연결하지 못했습니다.");
    } finally {
      setLinkingId(null);
    }
  };

  const remove = async (item: ChecklistItem) => {
    setDeleting(true);
    try {
      await deleteChecklistItem(item.id);
      toast.success(`'${item.name}' 항목을 삭제했습니다.`);
      setPendingDelete(null);
    } catch (err) {
      toast.apiError(err, "항목을 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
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
          {showManage && (
            <div className="project-head__actions">
              <Button icon="playlist_add" onClick={() => setFormTarget("new")}>
                항목 추가
              </Button>
            </div>
          )}
        </div>

        <ProjectSubNav projectId={project.id} />

        {items !== null && !query.isError && sorted.length > 0 && (
          <p className="projects-toolbar__count" role="status">
            필수 완료 <strong>{summary.requiredDone}</strong> /{" "}
            <strong>{summary.requiredTotal}</strong>개
            {summary.optionalTotal > 0 && (
              <>
                {" "}
                · 선택 {summary.optionalDone}/{summary.optionalTotal}개
              </>
            )}
          </p>
        )}
      </div>

      <div className="projects-page__body">
        {query.isPending ? (
          <TableSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="error"
            title="체크리스트를 불러오지 못했습니다"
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
        ) : sorted.length === 0 ? (
          showManage ? (
            <EmptyState
              icon="checklist"
              title="아직 등록된 산출물 항목이 없습니다"
              description="계약·방법론상 내야 할 산출물(요구사항정의서·화면설계서 등)을 항목으로 등록해 두면 누락이 한눈에 드러납니다."
              action={
                <Button icon="playlist_add" onClick={() => setFormTarget("new")}>
                  항목 추가
                </Button>
              }
              className="projects-page__state"
            />
          ) : (
            <EmptyState
              icon="checklist"
              title="아직 등록된 산출물 항목이 없습니다"
              description={
                locked
                  ? "종료·보관된 프로젝트라 항목을 더 등록하지 않습니다."
                  : "항목 등록은 이 프로젝트의 PM·PL과 관리자가 처리합니다."
              }
              className="projects-page__state"
            />
          )
        ) : (
          <>
            <div className="project-members__panel">
              <table className="project-members__table">
                <caption className="sr-only">
                  산출물 체크리스트 — 항목 이름·참고 분류·필수 여부·연결 문서·완료
                  {showManage && "·관리"}. 완료는 연결 문서의 정본 상태에서
                  판정됩니다(승인 필요 문서는 승인본이 있어야 완료).
                </caption>
                <thead>
                  <tr>
                    <th scope="col">항목</th>
                    <th scope="col">분류</th>
                    <th scope="col">필수</th>
                    <th scope="col">연결 문서</th>
                    <th scope="col">완료</th>
                    {showManage && (
                      <th scope="col" className="project-members__cell--actions">
                        관리
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((item) => {
                    const confirming = pendingDelete === item.id;
                    return (
                      <tr key={item.id} className="project-members__row">
                        <td data-label="항목">
                          <span
                            className="project-members__display"
                            title={item.name}
                          >
                            {item.name}
                          </span>
                        </td>
                        <td data-label="분류">
                          {item.docType ? (
                            DOCUMENT_TYPE_LABEL[item.docType]
                          ) : (
                            <span className="project-members__muted">—</span>
                          )}
                        </td>
                        <td data-label="필수">
                          {item.required ? (
                            <Badge variant="warning" icon="priority_high">
                              필수
                            </Badge>
                          ) : (
                            <span className="project-members__muted">선택</span>
                          )}
                        </td>
                        <td data-label="연결 문서">
                          {showManage ? (
                            <Select
                              aria-label={`${item.name} 연결 문서`}
                              className="checklist-table__doc-select"
                              value={item.documentId ?? ""}
                              disabled={
                                linkingId !== null ||
                                deleting ||
                                docs === null ||
                                docsQuery.isError
                              }
                              onChange={(e) =>
                                void link(item, e.target.value || null)
                              }
                            >
                              <option value="">연결 안 함</option>
                              {(docs ?? []).map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.docNo} · {d.title}
                                </option>
                              ))}
                            </Select>
                          ) : item.docNo ? (
                            item.docNo
                          ) : (
                            <span className="project-members__muted">미연결</span>
                          )}
                        </td>
                        <td data-label="완료">
                          {item.done ? (
                            <Badge variant="success" icon="check_circle">
                              완료
                            </Badge>
                          ) : item.documentId ? (
                            /* 연결은 됐으나 승인 필요 문서의 정본이 아직 아님 */
                            <Badge variant="neutral" icon="hourglass_empty">
                              승인 대기
                            </Badge>
                          ) : (
                            <Badge variant="neutral" icon="radio_button_unchecked">
                              미비
                            </Badge>
                          )}
                        </td>
                        {showManage && (
                          <td
                            data-label="관리"
                            className="project-members__cell--actions"
                          >
                            {confirming ? (
                              <span className="project-members__confirm">
                                <span className="project-members__confirm-text">
                                  항목을 삭제할까요?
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
                                  onClick={() => void remove(item)}
                                >
                                  삭제
                                </Button>
                              </span>
                            ) : (
                              <>
                                <Button
                                  variant="text"
                                  size="sm"
                                  icon="edit"
                                  disabled={deleting || linkingId !== null}
                                  onClick={() => setFormTarget(item)}
                                >
                                  수정
                                </Button>
                                <Button
                                  variant="text"
                                  size="sm"
                                  icon="delete"
                                  disabled={deleting || linkingId !== null}
                                  onClick={() => setPendingDelete(item.id)}
                                >
                                  삭제
                                </Button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <SectionPager
              pageIndex={paged.pageIndex}
              pageCount={paged.pageCount}
              total={paged.total}
              unit="개"
              onChange={paged.setPageIndex}
            />
          </>
        )}
      </div>

      {formTarget !== null && (
        <ChecklistItemDialog
          projectId={project.id}
          item={formTarget === "new" ? undefined : formTarget}
          onClose={() => setFormTarget(null)}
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

function TableSkeleton() {
  return (
    <>
      <div className="project-members__panel" aria-hidden>
        <div className="project-members__skeleton">
          {Array.from({ length: PER_PAGE }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">
        체크리스트를 불러오는 중입니다.
      </p>
    </>
  );
}

function ChecklistSkeleton() {
  return (
    <div className="projects-page">
      <div className="projects-page__top" aria-hidden>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-10 w-56 rounded-m3-sm" />
      </div>
      <div className="projects-page__body">
        <TableSkeleton />
      </div>
    </div>
  );
}
