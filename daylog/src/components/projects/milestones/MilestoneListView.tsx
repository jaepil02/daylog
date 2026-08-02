"use client";

// PROJ-MILESTONE (/projects/[id]/milestones) — 일정 마디.
//
// 표 구성: 단계·명칭·납기(D-N)·진척(연결 태스크 완료율)·완료·(PM·PL·admin 관리 열).
// 수치 열은 tabular-nums라 자릿수가 흔들리지 않는다(PROJ-MEMBERS와 같은 규약).
//
// **진척은 클라이언트 집계가 아니다** — taskCount·doneTaskCount는 조회가 채워 준다
// (계약: useMilestones). 화면은 비율만 파생한다(§5-3 집계는 DB에서).
//
// **완료는 스위치 하나로 바꾼다**: 확인 창을 띄우지 않는다. 되돌리는 비용이 같은 조작
// (다시 끄면 원상)이라 확인 단계를 두면 마디를 자주 다루는 PM·PL에게 마찰만 남는다.
// 반대로 **삭제는 되돌릴 수 없어** 행 안에서 한 번 되묻는다(§3-1 — 새 팝업은 띄우지 않는다).
//
// 무스크롤(§5-4): 표에 스크롤 축을 두지 않고 usePaged + SectionPager로 쪽을 나눈다.
// 768px 미만은 표를 카드 목록으로 바꾼다(td[data-label]).

import { useMemo, useState } from "react";
import Link from "next/link";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { useMilestones, useProject, useProjectMembers } from "@/lib/data/queries";
import { deleteMilestone, updateMilestone } from "@/lib/data/mutations/milestones";
import type { Milestone, Project } from "@/lib/types";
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
  MILESTONE_PHASE_BADGE,
  MILESTONE_PHASE_ICON,
  MILESTONE_PHASE_LABEL,
  milestoneDue,
  milestoneProgress,
  sortMilestones,
} from "./milestone-format";
import { MilestoneFormDialog } from "./MilestoneFormDialog";
import { useMilestoneAccess } from "./useMilestoneAccess";
import "../projects.css";

/** 한 쪽 행 수 — 헤더·하위 메뉴·요약 줄·쪽 컨트롤을 뺀 기준 뷰포트 잔여 높이에 맞춘 값 */
const PER_PAGE = 8;

interface MilestoneListViewProps {
  projectId: string;
}

export function MilestoneListView({ projectId }: MilestoneListViewProps) {
  const projectQuery = useProject(projectId);
  const membersQuery = useProjectMembers(projectId);
  const access = useMilestoneAccess(membersQuery.data ?? null);
  const project = projectQuery.data ?? null;

  if (projectQuery.isPending) return <MilestonesSkeleton />;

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
    <MilestonesBody
      project={project}
      canManage={!access.loading && access.canManage}
    />
  );
}

interface MilestonesBodyProps {
  project: Project;
  canManage: boolean;
}

function MilestonesBody({ project, canManage }: MilestonesBodyProps) {
  const toast = useToast();
  const query = useMilestones(project.id);
  const milestones = query.data ?? null;

  const [formTarget, setFormTarget] = useState<Milestone | "new" | null>(null);
  /** 삭제 확인 중인 마일스톤 id — 행 안에서만 전환된다 */
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const locked = isProjectLocked(project);
  const lockReason = projectLockReason(project);
  // 종료·보관 프로젝트는 편집 컨트롤을 통째로 감춘다(상세 화면과 같은 규약)
  const showManage = canManage && !locked;

  const sorted = useMemo(() => sortMilestones(milestones ?? []), [milestones]);
  const paged = usePaged<Milestone>(sorted, PER_PAGE);

  const doneCount = sorted.filter((m) => m.done).length;
  const overdueCount = sorted.filter((m) => milestoneDue(m).overdue).length;

  const toggleDone = async (milestone: Milestone, done: boolean) => {
    setTogglingId(milestone.id);
    try {
      await updateMilestone(milestone.id, { done });
      toast.success(
        done
          ? `'${milestone.name}'을(를) 완료로 표시했습니다.`
          : `'${milestone.name}'을(를) 진행 중으로 되돌렸습니다.`,
      );
    } catch (err) {
      toast.apiError(err, "완료 여부를 바꾸지 못했습니다.");
    } finally {
      setTogglingId(null);
    }
  };

  const remove = async (milestone: Milestone) => {
    setDeleting(true);
    try {
      await deleteMilestone(milestone.id);
      toast.success(`'${milestone.name}'을(를) 삭제했습니다.`);
      setPendingDelete(null);
    } catch (err) {
      toast.apiError(err, "마일스톤을 삭제하지 못했습니다.");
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
              <Button icon="flag" onClick={() => setFormTarget("new")}>
                마일스톤 추가
              </Button>
            </div>
          )}
        </div>

        <ProjectSubNav projectId={project.id} />

        {milestones !== null && !query.isError && sorted.length > 0 && (
          <p className="projects-toolbar__count" role="status">
            완료 <strong>{doneCount}</strong> / 전체 <strong>{sorted.length}</strong>개
            {overdueCount > 0 && <> · 납기 지남 {overdueCount}개</>}
          </p>
        )}
      </div>

      <div className="projects-page__body">
        {query.isPending ? (
          <TableSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="error"
            title="마일스톤을 불러오지 못했습니다"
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
              icon="flag"
              title="아직 등록된 마일스톤이 없습니다"
              description="'마일스톤 추가'로 요구분석~검수 마디를 세우면 태스크를 붙여 진척을 볼 수 있습니다."
              action={
                <Button icon="flag" onClick={() => setFormTarget("new")}>
                  마일스톤 추가
                </Button>
              }
              className="projects-page__state"
            />
          ) : (
            /* 권한 없음 — 조회는 성공했으나 관리 표면이 없는 참여자다(에러가 아니다) */
            <EmptyState
              icon="flag"
              title="아직 등록된 마일스톤이 없습니다"
              description={
                locked
                  ? "종료·보관된 프로젝트라 마디를 더 세우지 않습니다."
                  : "마일스톤 관리는 이 프로젝트의 PM·PL과 관리자가 합니다."
              }
              className="projects-page__state"
            />
          )
        ) : (
          <>
            <div className="doc-panel">
              <table className="ms-table">
                <caption className="sr-only">
                  마일스톤 — 단계·명칭·납기·진척·완료 여부
                  {showManage && "·수정과 삭제"}. 납기가 지났는데 완료되지 않은 마디에는
                  지연 배지가 붙습니다. 진척은 이 마일스톤에 연결된 태스크 중 완료된
                  비율입니다.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">단계</th>
                    <th scope="col">마일스톤</th>
                    <th scope="col">납기</th>
                    <th scope="col">진척</th>
                    <th scope="col" className="ms-table__cell--done">
                      완료
                    </th>
                    {showManage && (
                      <th scope="col" className="ms-table__cell--actions">
                        관리
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((milestone) => {
                    const due = milestoneDue(milestone);
                    const pct = milestoneProgress(milestone);
                    const confirming = pendingDelete === milestone.id;
                    return (
                      <tr
                        key={milestone.id}
                        className={cn(
                          "ms-row",
                          milestone.done && "ms-row--done",
                        )}
                      >
                        <td data-label="단계">
                          <Badge
                            variant={MILESTONE_PHASE_BADGE[milestone.phase]}
                            icon={MILESTONE_PHASE_ICON[milestone.phase]}
                          >
                            {MILESTONE_PHASE_LABEL[milestone.phase]}
                          </Badge>
                        </td>

                        <td data-label="마일스톤">
                          <span className="ms-name">
                            <span className="ms-name__text" title={milestone.name}>
                              {milestone.name}
                            </span>
                            {/* 색만으로 알리지 않는다 — 배지에 문구를 함께 담는다 */}
                            {due.overdue && (
                              <Badge variant="error" icon="warning">
                                지연
                              </Badge>
                            )}
                          </span>
                        </td>

                        <td data-label="납기" className="ms-due">
                          <span className="ms-due__date">{due.date}</span>
                          {due.note && (
                            <span className="ms-due__note">{due.note}</span>
                          )}
                        </td>

                        <td data-label="진척">
                          {pct === null ? (
                            <span
                              className="ms-table__muted"
                              title="이 마일스톤에 연결된 태스크가 없습니다."
                            >
                              연결 태스크 없음
                            </span>
                          ) : (
                            <span className="ms-progress">
                              <ProgressBar value={pct} size="sm" />
                              <span className="ms-progress__label">
                                {milestone.doneTaskCount}/{milestone.taskCount}건 ·{" "}
                                {Math.round(pct)}%
                              </span>
                            </span>
                          )}
                        </td>

                        <td data-label="완료" className="ms-table__cell--done">
                          {showManage ? (
                            <Switch
                              checked={milestone.done}
                              disabled={togglingId !== null || deleting}
                              label={`${milestone.name} 완료 여부`}
                              onChange={(next) => void toggleDone(milestone, next)}
                            />
                          ) : milestone.done ? (
                            <Badge variant="success" icon="check_circle">
                              완료
                            </Badge>
                          ) : (
                            <Badge variant="neutral" icon="pending">
                              진행 중
                            </Badge>
                          )}
                        </td>

                        {showManage && (
                          <td
                            data-label="관리"
                            className="ms-table__cell--actions"
                          >
                            {confirming ? (
                              /* 삭제 확인 — 그 행에서 바로 묻는다(팝업을 하나 더 띄우지 않는다) */
                              <span className="project-members__confirm">
                                <span className="project-members__confirm-text">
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
                                  onClick={() => void remove(milestone)}
                                >
                                  삭제
                                </Button>
                              </span>
                            ) : (
                              <span className="ms-actions">
                                <Button
                                  variant="text"
                                  size="sm"
                                  icon="edit"
                                  disabled={deleting}
                                  onClick={() => setFormTarget(milestone)}
                                >
                                  수정
                                </Button>
                                <Button
                                  variant="danger-text"
                                  size="sm"
                                  icon="delete"
                                  disabled={deleting}
                                  onClick={() => setPendingDelete(milestone.id)}
                                >
                                  삭제
                                </Button>
                              </span>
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
        <MilestoneFormDialog
          projectId={project.id}
          milestone={formTarget === "new" ? undefined : formTarget}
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
      <div className="doc-panel" aria-hidden>
        <div className="doc-table__skeleton">
          {Array.from({ length: PER_PAGE }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">
        마일스톤을 불러오는 중입니다.
      </p>
    </>
  );
}

function MilestonesSkeleton() {
  return (
    <div className="projects-page">
      <div className="projects-page__top" aria-hidden>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-10 w-80 rounded-m3-sm" />
      </div>
      <div className="projects-page__body">
        <TableSkeleton />
      </div>
    </div>
  );
}
