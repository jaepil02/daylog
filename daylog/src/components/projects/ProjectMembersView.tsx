"use client";

// PROJ-MEMBERS (/projects/[id]/members) — 투입 인력.
//
// 표 구성: 이름·역할·투입률·투입 기간(+PM·admin 관리 열). 수치 열은 우측 정렬 +
// tabular-nums(TeamMemberTable와 같은 규약)라 자릿수가 흔들리지 않는다.
//
// **철수자를 숨기지 않는다**: 행 삭제가 아니라 left_at 기록이 이력이므로(0700 설계 ②)
// 회색 처리 + 기간 표기 + '철수' 배지로 구분만 한다. 색만으로 가르지 않도록 배지 텍스트를
// 함께 둔다(§5-2 색상 단독 의존 금지).
//
// **철수 조작은 행 인라인 확인**이다 — AttachmentSection의 pendingDelete와 같은 형태로,
// 확인용 다이얼로그를 새로 띄우지 않는다(§3-1 모달 단일 레이어).
//
// 무스크롤(§5-4): 표에 스크롤 축을 두지 않고 usePaged + SectionPager로 쪽을 나눈다.
// 768px 미만은 표를 카드 목록으로 바꾼다(td[data-label] — ADMIN-USERS 선례).

import { useMemo, useState } from "react";
import Link from "next/link";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  useProject,
  useProjectMembers,
  useProjectWorkload,
} from "@/lib/data/queries";
import { removeProjectMember } from "@/lib/data/mutations/projects";
import { formatMinutes } from "@/lib/time";
import type { Project, ProjectMember } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PROJECT_ROLE_BADGE,
  PROJECT_ROLE_ICON,
  PROJECT_ROLE_LABEL,
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  activeMembers,
  formatAssignPeriod,
  hasLeft,
  initialOf,
  isOverAllocated,
  isProjectLocked,
  projectLockReason,
  sortMembers,
} from "./project-format";
import { ProjectMemberAssignDialog } from "./ProjectMemberAssignDialog";
import { ProjectSubNav } from "./ProjectSubNav";
import { useProjectAccess } from "./useProjectAccess";
import "./projects.css";

/** 한 쪽 행 수 — 헤더·하위 메뉴·툴바·쪽 컨트롤을 뺀 기준 뷰포트 잔여 높이에 맞춘 값 */
const PER_PAGE = 8;

interface ProjectMembersViewProps {
  projectId: string;
}

export function ProjectMembersView({ projectId }: ProjectMembersViewProps) {
  const projectQuery = useProject(projectId);
  const membersQuery = useProjectMembers(projectId);
  const members = membersQuery.data ?? null;
  const access = useProjectAccess(members);
  const project = projectQuery.data ?? null;

  if (projectQuery.isPending) return <MembersSkeleton />;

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
    <MembersBody
      project={project}
      members={members}
      pending={membersQuery.isPending}
      errored={membersQuery.isError}
      onRetry={() => void membersQuery.refetch()}
      canManage={!access.loading && access.canManageMembers}
      myUserId={access.myUserId}
    />
  );
}

interface MembersBodyProps {
  project: Project;
  members: ProjectMember[] | null;
  pending: boolean;
  errored: boolean;
  onRetry: () => void;
  canManage: boolean;
  myUserId: string | null;
}

function MembersBody({
  project,
  members,
  pending,
  errored,
  onRetry,
  canManage,
  myUserId,
}: MembersBodyProps) {
  const toast = useToast();
  const [assignOpen, setAssignOpen] = useState(false);
  /** 변경 모드 대상(2026-08-02 확정 — 활성 멤버 역할·투입률 수정) */
  const [editTarget, setEditTarget] = useState<ProjectMember | null>(null);
  /** 철수 확인 중인 user_id — 행 안에서만 전환된다 */
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  // 실적(공수) 집계 — 멤버 목록과 독립 조회다. 실패해도 표는 그대로 뜨고 실적 열만
  // "확인 불가"가 된다(PM 표시명·과투입 합계와 같은 부분 실패 격리 규약).
  const workloadQuery = useProjectWorkload(project.id);
  const workload = workloadQuery.data ?? null;

  const locked = isProjectLocked(project);
  const lockReason = projectLockReason(project);
  // 종료·보관 프로젝트는 편집 컨트롤을 통째로 감춘다(상세 화면과 같은 규약)
  const showManage = canManage && !locked;

  const sorted = useMemo(() => sortMembers(members ?? []), [members]);
  const paged = usePaged<ProjectMember>(sorted, PER_PAGE);

  const active = activeMembers(members ?? []);
  const leftCount = (members?.length ?? 0) - active.length;

  const remove = async (member: ProjectMember) => {
    setRemoving(true);
    try {
      await removeProjectMember(project.id, member.userId);
      toast.success(`${member.displayName}님을 철수 처리했습니다.`);
      setPendingRemove(null);
    } catch (err) {
      toast.apiError(err, "철수 처리를 하지 못했습니다.");
    } finally {
      setRemoving(false);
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
              <Button icon="person_add" onClick={() => setAssignOpen(true)}>
                인력 투입
              </Button>
            </div>
          )}
        </div>

        <ProjectSubNav projectId={project.id} />

        {members !== null && !errored && (
          <p className="projects-toolbar__count" role="status">
            투입 중 <strong>{active.length}</strong>명
            {leftCount > 0 && <> · 철수 {leftCount}명</>}
          </p>
        )}
      </div>

      <div className="projects-page__body">
        {pending ? (
          <TableSkeleton />
        ) : errored ? (
          <EmptyState
            icon="error"
            title="투입 인력을 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button variant="tonal" icon="refresh" onClick={onRetry}>
                다시 시도
              </Button>
            }
            className="projects-page__state"
          />
        ) : sorted.length === 0 ? (
          showManage ? (
            <EmptyState
              icon="person_add"
              title="아직 투입된 인원이 없습니다"
              description="'인력 투입'으로 담당자를 넣고 역할·투입률을 지정하세요."
              action={
                <Button icon="person_add" onClick={() => setAssignOpen(true)}>
                  인력 투입
                </Button>
              }
              className="projects-page__state"
            />
          ) : (
            <EmptyState
              icon="groups"
              title="아직 투입된 인원이 없습니다"
              description={
                locked
                  ? "종료·보관된 프로젝트라 투입 이력을 더 남기지 않습니다."
                  : "투입은 이 프로젝트의 PM과 관리자가 처리합니다."
              }
              className="projects-page__state"
            />
          )
        ) : (
          <>
            <div className="project-members__panel">
              <table className="project-members__table">
                <caption className="sr-only">
                  투입 인력 — 이름·이메일·프로젝트 역할·투입률·실적·투입 기간
                  {showManage && "·철수 관리"}. 철수한 인원은 회색으로 표시되고 투입
                  기간에 철수일이 함께 적힙니다. 투입률 옆 과투입 경고는 그 사람의 전
                  프로젝트 활성 투입률 합계가 100%를 넘는다는 뜻입니다. 실적은 이
                  프로젝트에 귀속된 업무 기록의 투입 시간 누계입니다.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">이름</th>
                    <th scope="col">역할</th>
                    <th scope="col" className="project-members__cell--num">
                      투입률
                    </th>
                    <th scope="col" className="project-members__cell--num">
                      실적
                    </th>
                    <th scope="col">투입 기간</th>
                    {showManage && (
                      <th scope="col" className="project-members__cell--actions">
                        관리
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((member) => {
                    const left = hasLeft(member);
                    const over = isOverAllocated(member);
                    const confirming = pendingRemove === member.userId;
                    return (
                      <tr
                        key={member.userId}
                        className={cn(
                          "project-members__row",
                          left && "project-members__row--left",
                        )}
                      >
                        <td data-label="이름">
                          <span className="project-members__name">
                            <span className="project-members__avatar" aria-hidden>
                              {initialOf(member.displayName)}
                            </span>
                            <span className="project-members__name-text">
                              <span
                                className="project-members__display"
                                title={member.displayName}
                              >
                                {member.displayName}
                                {member.userId === myUserId && (
                                  <span className="project-members__me"> (나)</span>
                                )}
                              </span>
                              <span
                                className="project-members__email"
                                title={member.email}
                              >
                                {member.email}
                              </span>
                            </span>
                            {left && (
                              <Badge variant="neutral" icon="logout">
                                철수
                              </Badge>
                            )}
                          </span>
                        </td>
                        <td data-label="역할">
                          <Badge
                            variant={PROJECT_ROLE_BADGE[member.role]}
                            icon={PROJECT_ROLE_ICON[member.role]}
                          >
                            {PROJECT_ROLE_LABEL[member.role]}
                          </Badge>
                        </td>
                        <td data-label="투입률" className="project-members__cell--num">
                          <span className="project-members__alloc">
                            {member.allocationPct}%
                            {/* 색만으로 알리지 않는다 — 배지에 수치와 문구를 함께 담는다.
                                수치는 전 프로젝트 활성 투입률 합계다(0731 RPC). */}
                            {over && (
                              <span
                                title={`${member.displayName}님의 전 프로젝트 활성 투입률 합계가 ${member.totalAllocationPct}%로 100%를 넘습니다.`}
                              >
                                <Badge variant="warning" icon="warning">
                                  과투입 {member.totalAllocationPct}%
                                </Badge>
                              </span>
                            )}
                          </span>
                        </td>
                        <td data-label="실적" className="project-members__cell--num">
                          {/* 철수자도 표시한다 — 과거 공수는 사실 기록이다(스냅샷 축) */}
                          {workloadQuery.isError ? (
                            <span
                              className="project-members__muted"
                              title="공수 집계를 불러오지 못했습니다."
                            >
                              확인 불가
                            </span>
                          ) : workload === null ? (
                            <span className="project-members__muted">…</span>
                          ) : (
                            formatMinutes(workload.get(member.userId) ?? 0)
                          )}
                        </td>
                        <td data-label="투입 기간" className="project-members__period">
                          {formatAssignPeriod(member)}
                        </td>
                        {showManage && (
                          <td
                            data-label="관리"
                            className="project-members__cell--actions"
                          >
                            {left ? (
                              <span className="project-members__muted">—</span>
                            ) : confirming ? null : (
                              <Button
                                variant="text"
                                size="sm"
                                icon="edit"
                                disabled={removing}
                                onClick={() => setEditTarget(member)}
                              >
                                수정
                              </Button>
                            )}
                            {left ? null : member.userId === project.managerId ? (
                              /* PM 철수는 RPC가 project.manager_locked로 거부한다
                                 (mutations/projects.ts) — 반드시 실패할 버튼을 두지 않고
                                 사유를 그 자리에 적는다. */
                              <span
                                className="project-members__muted"
                                title="PM은 철수할 수 없습니다. 관리자가 PM을 먼저 변경해야 합니다."
                              >
                                PM 고정
                              </span>
                            ) : confirming ? (
                              /* 철수 확인 — 그 행에서 바로 묻는다(팝업을 하나 더 띄우지 않는다) */
                              <span className="project-members__confirm">
                                <span className="project-members__confirm-text">
                                  철수 처리할까요?
                                </span>
                                <Button
                                  variant="text"
                                  size="sm"
                                  disabled={removing}
                                  onClick={() => setPendingRemove(null)}
                                >
                                  취소
                                </Button>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  loading={removing}
                                  onClick={() => void remove(member)}
                                >
                                  철수
                                </Button>
                              </span>
                            ) : (
                              <Button
                                variant="text"
                                size="sm"
                                icon="logout"
                                disabled={removing}
                                onClick={() => setPendingRemove(member.userId)}
                              >
                                철수
                              </Button>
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
              unit="명"
              onChange={paged.setPageIndex}
            />
          </>
        )}
      </div>

      {assignOpen && (
        <ProjectMemberAssignDialog
          projectId={project.id}
          members={members ?? []}
          onClose={() => setAssignOpen(false)}
        />
      )}

      {editTarget && (
        <ProjectMemberAssignDialog
          projectId={project.id}
          members={members ?? []}
          editMember={editTarget}
          managerId={project.managerId}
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
        투입 인력을 불러오는 중입니다.
      </p>
    </>
  );
}

function MembersSkeleton() {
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
