"use client";

// PROJ-MILESTONE (/projects/[id]/milestones) — 일정 마디.
//
// **카드 격자다**(2026-08-06 — 종전 표에서 전환). 마디 하나가 카드 한 장이고 단계 배지가
// 머리에, 명칭이 제목에, 납기(D-N)와 진척(연결 태스크 완료율) 게이지가 본문에, 완료
// 스위치와 관리 액션이 발 줄에 온다. 수치는 tabular-nums라 자릿수가 흔들리지 않는다.
//
// **진척 수치의 출처는 useMilestones다** — 화면은 milestoneProgress로 비율만 파생한다.
// (조회 계층이 태스크를 접어 taskCount·doneTaskCount를 채운다 — queries.ts 실측.)
//
// **완료는 스위치 하나로 바꾼다**: 확인 창을 띄우지 않는다. 되돌리는 비용이 같은 조작
// (다시 끄면 원상)이라 확인 단계를 두면 마디를 자주 다루는 PM·PL에게 마찰만 남는다.
// 반대로 **삭제는 되돌릴 수 없어** 카드 안에서 한 번 되묻고, 연결 태스크가 어떻게 되는지
// (FK SET NULL — 태스크 자체는 남는다)를 그 확인 문구에 적는다(§3-1 — 새 팝업은 띄우지 않는다).
//
// 무스크롤(§5-4): 격자에 스크롤 축을 두지 않고 usePaged + SectionPager로 쪽을 나눈다.
// 카드라 768px 경계에서 표→카드 전환 규칙이 따로 필요 없다 — 열 수만 줄어든다(§5-5).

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
import {
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  isProjectLocked,
  projectLockReason,
} from "../project-format";
import {
  CardActions,
  CardBadges,
  CardCell,
  CardConfirm,
  CardControl,
  CardFoot,
  CardGauge,
  CardGrid,
  CardTitle,
  CardTop,
  EntityCard,
} from "../ProjectCards";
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

/**
 * 한 쪽 카드 수 — 뒤로 링크·헤더·하위 메뉴·요약 줄·쪽 컨트롤을 뺀 잔여 높이 기준.
 * 표(행 ~44px)에서 카드(~170px)로 바뀌어 종전 8을 6으로 줄였다 — 3열 기준 2행이다.
 * 정확한 상한은 브라우저 실측이 필요하다(§5-4 — 넘치면 더 줄인다).
 */
const PER_PAGE = 6;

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
            <p className="sr-only">
              마일스톤 카드 목록 — 카드마다 단계·명칭·납기·진척·완료 여부가 들어갑니다
              {showManage && "(관리 권한이 있으면 완료 스위치와 수정·삭제 버튼이 함께 붙습니다)"}.
              납기가 지났는데 완료되지 않은 마디에는 지연 배지가 붙습니다. 진척은 이
              마일스톤에 연결된 태스크 중 완료된 비율입니다.
            </p>
            <CardGrid cols={3} label="마일스톤">
              {paged.items.map((milestone) => {
                const due = milestoneDue(milestone);
                const pct = milestoneProgress(milestone);
                const confirming = pendingDelete === milestone.id;
                /* 완료 전환이 도는 동안에는 그 화면의 다른 전환·수정·삭제를 함께 잠근다
                   (F-MS-03 — 연타로 두 카드가 동시에 흔들리지 않게 한다). 종전에는
                   스위치만 잠기고 수정·삭제는 열려 있었다. */
                const busy = togglingId !== null || deleting;
                return (
                  <CardCell key={milestone.id}>
                    <EntityCard
                      muted={milestone.done}
                      tone={
                        due.overdue
                          ? "error"
                          : milestone.done
                            ? "success"
                            : undefined
                      }
                    >
                      <CardTop>
                        <Badge
                          variant={MILESTONE_PHASE_BADGE[milestone.phase]}
                          icon={MILESTONE_PHASE_ICON[milestone.phase]}
                        >
                          {MILESTONE_PHASE_LABEL[milestone.phase]}
                        </Badge>
                        <CardBadges>
                          {/* 색만으로 알리지 않는다 — 배지에 문구를 함께 담는다.
                              완료 스위치는 aria-label만 갖고 눈에 보이는 글자가 없어서
                              (Switch.tsx 실측) 이 배지가 완료 여부의 **유일한 시각 텍스트**다. */}
                          {due.overdue && (
                            <Badge variant="error" icon="warning">
                              지연
                            </Badge>
                          )}
                          {milestone.done ? (
                            <Badge variant="success" icon="check_circle">
                              완료
                            </Badge>
                          ) : (
                            <Badge variant="neutral" icon="pending">
                              진행 중
                            </Badge>
                          )}
                        </CardBadges>
                      </CardTop>

                      <CardTitle title={milestone.name}>{milestone.name}</CardTitle>

                      {/* 진척 게이지 — 연결 태스크가 없으면 빈 트랙을 둔다(0% 바는
                          "아직 시작 안 함"으로 오독된다 · milestoneProgress 규약) */}
                      <CardGauge
                        head={due.date}
                        note={due.note}
                        noteTone={due.overdue ? "error" : undefined}
                        bar={pct === null ? null : <ProgressBar value={pct} size="sm" />}
                      />
                      <p className="pcard__chip">
                        {pct === null
                          ? "연결 태스크 없음"
                          : `연결 태스크 ${milestone.doneTaskCount}/${milestone.taskCount}건 · ${Math.round(pct)}%`}
                      </p>

                      {showManage && (
                        <CardFoot split>
                          <CardControl className="pcard__foot-lead">
                            <Switch
                              checked={milestone.done}
                              disabled={busy}
                              label={`${milestone.name} 완료 여부`}
                              onChange={(next) => void toggleDone(milestone, next)}
                            />
                            완료 처리
                          </CardControl>
                          {confirming ? (
                            /* 삭제 확인 — 그 카드 안에서 바로 묻는다(팝업을 하나 더 띄우지
                               않는다). 연결 태스크는 FK SET NULL로 풀려 태스크 자체는
                               남는다는 사실을 문구에 적는다(F-MS-04). */
                            <CardConfirm text="삭제하면 되돌릴 수 없습니다. 연결된 태스크는 지워지지 않고 마일스톤 연결만 풀립니다.">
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
                            </CardConfirm>
                          ) : (
                            <CardActions>
                              <Button
                                variant="text"
                                size="sm"
                                icon="edit"
                                disabled={busy}
                                onClick={() => setFormTarget(milestone)}
                              >
                                수정
                              </Button>
                              <Button
                                variant="danger-text"
                                size="sm"
                                icon="delete"
                                disabled={busy}
                                onClick={() => setPendingDelete(milestone.id)}
                              >
                                삭제
                              </Button>
                            </CardActions>
                          )}
                        </CardFoot>
                      )}
                    </EntityCard>
                  </CardCell>
                );
              })}
            </CardGrid>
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

/** 실제 카드와 같은 골격 — 데이터 도착 시 레이아웃 시프트가 없다(§5-2) */
function TableSkeleton() {
  return (
    <>
      <CardGrid cols={3} ariaHidden>
        {Array.from({ length: PER_PAGE }, (_, i) => (
          <CardCell key={i}>
            <EntityCard>
              <CardTop>
                <Skeleton className="h-5 w-16 rounded-m3-full" />
                <Skeleton className="h-5 w-16 rounded-m3-full" />
              </CardTop>
              <Skeleton className="h-5 w-4/5" />
              <div className="pcard__gauge">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-1 w-full" />
              </div>
            </EntityCard>
          </CardCell>
        ))}
      </CardGrid>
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
