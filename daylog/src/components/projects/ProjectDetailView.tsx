"use client";

// PROJ-DETAIL (/projects/[id]) — 프로젝트 개요.
//
// 구조: 뒤로 링크 → 헤더(코드·이름·상태·고객사 + admin 액션) → 하위 메뉴 → 3카드 격자.
//
// **섹션 단위 부분 실패 격리**: 프로젝트 본문과 투입 인원 요약은 서로 다른 조회다. 인원
// 조회가 실패해도 기간·설명 카드는 그대로 뜨고 인원 카드 안에서만 재시도를 낸다 —
// 한 조회의 실패가 화면 전체를 에러로 덮지 않는다.
//
// **CLOSED·보관 프로젝트는 편집 컨트롤을 감추되 admin의 복구 경로는 남긴다**(2026-08-02
// 확정): CLOSED는 상태 전환 메뉴("재개·상태 전환")로 되돌리고, 보관은 "보관 해제"
// 제자리 확인으로 되돌린다. 수정·보관 버튼은 여전히 잠금 시 감춘다.
//
// 무스크롤(§5-4): 카드 3장은 격자가 가용 높이를 나눠 갖고 넘치는 텍스트는 말줄임으로
// 수납한다(설명 카드 line-clamp + title 툴팁). 페이지에 스크롤 축을 만들지 않는다.

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useDisplayNames } from "@/lib/data/displayNames";
import {
  useProject,
  useProjectMembers,
  useProjectWorkload,
} from "@/lib/data/queries";
import { formatMinutes } from "@/lib/time";
import {
  archiveProject,
  unarchiveProject,
  updateProjectStatus,
} from "@/lib/data/mutations/projects";
import type { Project, ProjectMember, ProjectStatus } from "@/lib/types";
import {
  PROJECT_ROLES,
  PROJECT_ROLE_DESC,
  PROJECT_ROLE_LABEL,
  PROJECT_STATUSES,
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  activeMembers,
  formatProjectDate,
  isProjectLocked,
  periodProgress,
  projectLockReason,
  roleCounts,
} from "./project-format";
import { EntityCard } from "./ProjectCards";
import { ProjectEditDialog } from "./ProjectEditDialog";
import { ProjectSubNav } from "./ProjectSubNav";
import { useProjectAccess } from "./useProjectAccess";
import "./projects.css";

/**
 * 마지막 글자에 받침이 있는지 — 조사 "으로/로" 선택에만 쓴다.
 * 한글 음절 영역에서 (코드포인트 - 0xAC00) % 28 이 0이면 받침이 없다.
 * 'ㄹ' 받침(종성 8)은 "로"를 받지만 프로젝트 상태 라벨(준비·수행 중·중단·종료)에는
 * 해당 사례가 없어 규칙을 단순하게 둔다.
 */
function hasFinalConsonant(word: string): boolean {
  const last = word.trim().slice(-1).charCodeAt(0);
  if (Number.isNaN(last) || last < 0xac00 || last > 0xd7a3) return false;
  return (last - 0xac00) % 28 !== 0;
}

interface ProjectDetailViewProps {
  projectId: string;
}

export function ProjectDetailView({ projectId }: ProjectDetailViewProps) {
  const projectQuery = useProject(projectId);
  const membersQuery = useProjectMembers(projectId);
  const members = membersQuery.data ?? null;
  const access = useProjectAccess(members);

  const project = projectQuery.data ?? null;

  if (projectQuery.isPending) return <ProjectDetailSkeleton />;

  if (projectQuery.isError) {
    return (
      <div className="projects-page">
        <BackLink />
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
    /* 없음과 가시 범위 밖을 구분하지 않는다 — 대상의 존재를 노출하지 않는다
       (12_team.md common.not_found와 같은 규약). */
    return (
      <div className="projects-page">
        <BackLink />
        <EmptyState
          icon="lock"
          title="프로젝트를 찾을 수 없습니다"
          description="주소가 잘못되었거나 열람 권한이 없습니다. 투입이 필요하면 관리자나 PM에게 요청하세요."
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
    <ProjectDetailBody
      project={project}
      members={members}
      membersPending={membersQuery.isPending}
      membersError={membersQuery.isError}
      onRetryMembers={() => void membersQuery.refetch()}
      isAdmin={access.isAdmin}
      roleLoading={access.loading}
    />
  );
}

interface BodyProps {
  project: Project;
  /** null = 조회 미완료(로딩·에러) — "0명"과 구분한다 */
  members: ProjectMember[] | null;
  membersPending: boolean;
  membersError: boolean;
  onRetryMembers: () => void;
  isAdmin: boolean;
  roleLoading: boolean;
}

function ProjectDetailBody({
  project,
  members,
  membersPending,
  membersError,
  onRetryMembers,
  isAdmin,
  roleLoading,
}: BodyProps) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmUnarchive, setConfirmUnarchive] = useState(false);
  const [pending, setPending] = useState<"status" | "archive" | null>(null);

  const locked = isProjectLocked(project);
  const lockReason = projectLockReason(project);
  const progress = periodProgress(project.startDate, project.endDate);
  // 헤더 PM 표기 — 목록 카드와 같은 조회 훅을 쓴다(가시 범위 밖이면 조용히 빠진다)
  const names = useDisplayNames(project.managerId ? [project.managerId] : []);
  const managerName = project.managerId
    ? names === null
      ? null
      : (names.get(project.managerId) ?? "확인 불가")
    : "미지정";

  // 편집 컨트롤 노출 조건 — 역할 미확정 구간에는 렌더하지 않는다(깜빡임 방지)
  const canEdit = !roleLoading && isAdmin && !locked;
  // 재개(2026-08-02 확정 — 종전에는 잠금이 상태 전환 메뉴까지 감춰 CLOSED를 되돌릴 표면이
  // 없었다): CLOSED여도 admin에게 상태 전환은 남긴다. 보관 중에는 보관 해제가 우선이라 감춘다.
  const canTransition = !roleLoading && isAdmin && project.archivedAt === null;
  const canUnarchive = !roleLoading && isAdmin && project.archivedAt !== null;

  const changeStatus = async (status: ProjectStatus) => {
    setPending("status");
    try {
      await updateProjectStatus(project.id, status);
      toast.success(`상태를 '${PROJECT_STATUS_LABEL[status]}'(으)로 바꿨습니다.`);
    } catch (err) {
      toast.apiError(err, "상태를 바꾸지 못했습니다.");
    } finally {
      setPending(null);
    }
  };

  const doArchive = async () => {
    setPending("archive");
    try {
      await archiveProject(project.id);
      toast.success("프로젝트를 보관했습니다.");
      setConfirmArchive(false);
    } catch (err) {
      toast.apiError(err, "프로젝트를 보관하지 못했습니다.");
    } finally {
      setPending(null);
    }
  };

  const doUnarchive = async () => {
    setPending("archive");
    try {
      await unarchiveProject(project.id);
      toast.success("보관을 해제했습니다. 목록에 다시 표시됩니다.");
      setConfirmUnarchive(false);
    } catch (err) {
      toast.apiError(err, "보관을 해제하지 못했습니다.");
    } finally {
      setPending(null);
    }
  };

  const statusItems: MenuItem[] = PROJECT_STATUSES.filter(
    (s) => s !== project.status,
  ).map((s) => ({
    icon: PROJECT_STATUS_ICON[s],
    // 받침 유무로 조사를 고른다 — 라벨이 "준비"·"종료"라 늘 "으로"를 붙이면
    // "준비으로 전환"이 된다(§5-2 한국어 카피 톤).
    label: `${PROJECT_STATUS_LABEL[s]}${hasFinalConsonant(PROJECT_STATUS_LABEL[s]) ? "으로" : "로"} 전환`,
    danger: s === "CLOSED",
    onSelect: () => void changeStatus(s),
  }));

  return (
    <div className="projects-page">
      <div className="projects-page__top">
        <BackLink />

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

          {(canEdit || canTransition || canUnarchive) && (
            <div className="project-head__actions">
              {canEdit && (
                <Button
                  variant="tonal"
                  icon="edit"
                  disabled={pending !== null}
                  onClick={() => setEditing(true)}
                >
                  수정
                </Button>
              )}
              {canTransition && (
                <Menu
                  items={statusItems}
                  trigger={({ toggle }) => (
                    <Button
                      variant="outlined"
                      icon="swap_horiz"
                      loading={pending === "status"}
                      onClick={toggle}
                    >
                      {locked ? "재개·상태 전환" : "상태 전환"}
                    </Button>
                  )}
                />
              )}
              {canEdit && (
                <Button
                  variant="danger-text"
                  icon="inventory_2"
                  disabled={pending !== null || confirmArchive}
                  onClick={() => setConfirmArchive(true)}
                >
                  보관
                </Button>
              )}
              {canUnarchive && (
                <Button
                  variant="outlined"
                  icon="unarchive"
                  disabled={pending !== null || confirmUnarchive}
                  onClick={() => setConfirmUnarchive(true)}
                >
                  보관 해제
                </Button>
              )}
            </div>
          )}
        </div>

        <p className="project-head__sub">
          <span className="project-head__sub-item">
            <Icon name="apartment" size={16} />
            {project.clientName ?? "고객사 미지정"}
          </span>
          <span className="project-head__sub-item">
            <Icon name="manage_accounts" size={16} />
            PM {managerName ?? "…"}
          </span>
        </p>

        {/* 보관 해제 확인 — 보관 확인 줄과 대칭(제자리 확인 · §3-1) */}
        {confirmUnarchive && (
          <div className="project-confirm" role="group" aria-label="보관 해제 확인">
            <Icon name="unarchive" size={18} />
            <span className="project-confirm__text">
              보관을 해제하면 목록에 다시 표시됩니다. 계속할까요?
            </span>
            <Button
              variant="text"
              size="sm"
              disabled={pending === "archive"}
              onClick={() => setConfirmUnarchive(false)}
            >
              취소
            </Button>
            <Button
              size="sm"
              loading={pending === "archive"}
              onClick={() => void doUnarchive()}
            >
              보관 해제
            </Button>
          </div>
        )}

        {/* 보관 확인 — 별도 팝업을 띄우지 않고 제자리에서 묻는다(§3-1 모달 단일 레이어) */}
        {confirmArchive && (
          <div className="project-confirm" role="group" aria-label="보관 확인">
            <Icon name="inventory_2" size={18} />
            <span className="project-confirm__text">
              보관하면 목록에서 감춰지고 편집할 수 없게 됩니다. 계속할까요?
            </span>
            <Button
              variant="text"
              size="sm"
              disabled={pending === "archive"}
              onClick={() => setConfirmArchive(false)}
            >
              취소
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={pending === "archive"}
              onClick={() => void doArchive()}
            >
              보관
            </Button>
          </div>
        )}

        <ProjectSubNav projectId={project.id} />
      </div>

      <div className="project-detail__grid">
        {/* ── 기간 ─────────────────────────────────────────────────────── */}
        <EntityCard className="project-detail__card">
          <h2 className="project-detail__card-title">
            <Icon name="calendar_month" size={18} />
            기간
          </h2>
          <p className="project-detail__range">{progress.range}</p>
          <p className="project-detail__note">{progress.note}</p>
          {progress.pct !== null ? (
            <div className="project-detail__gauge">
              <ProgressBar value={progress.pct} />
              <p className="project-detail__gauge-label">
                진행 {Math.round(progress.pct)}%
              </p>
            </div>
          ) : (
            <p className="project-detail__muted">
              시작일과 종료일이 모두 있어야 진행률을 계산합니다.
            </p>
          )}
          <dl className="project-detail__dl">
            <div>
              <dt>시작</dt>
              <dd>{project.startDate ? formatProjectDate(project.startDate) : "미정"}</dd>
            </div>
            <div>
              <dt>종료</dt>
              <dd>{project.endDate ? formatProjectDate(project.endDate) : "미정"}</dd>
            </div>
          </dl>
        </EntityCard>

        {/* ── 투입 인원 요약 (독립 조회 — 여기서만 실패를 흡수한다) ────────── */}
        <EntityCard className="project-detail__card">
          <h2 className="project-detail__card-title">
            <Icon name="groups" size={18} />
            투입 인원
          </h2>
          {membersPending ? (
            <div className="project-detail__stack" aria-hidden>
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : membersError ? (
            <div className="project-detail__section-error">
              <p className="project-detail__muted">
                투입 인원을 불러오지 못했습니다.
              </p>
              <Button variant="text" size="sm" icon="refresh" onClick={onRetryMembers}>
                다시 시도
              </Button>
            </div>
          ) : (
            <MemberSummary members={members ?? []} projectId={project.id} />
          )}
        </EntityCard>

        {/* ── 설명 ─────────────────────────────────────────────────────── */}
        <EntityCard className="project-detail__card">
          <h2 className="project-detail__card-title">
            <Icon name="description" size={18} />
            설명
          </h2>
          {project.description ? (
            <p className="project-detail__desc" title={project.description}>
              {project.description}
            </p>
          ) : (
            <p className="project-detail__muted">
              등록된 설명이 없습니다.
              {canEdit && " '수정'에서 범위·목표를 적어 두면 팀이 함께 봅니다."}
            </p>
          )}
        </EntityCard>
      </div>

      {editing && (
        <ProjectEditDialog project={project} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}

function MemberSummary({
  members,
  projectId,
}: {
  members: ProjectMember[];
  projectId: string;
}) {
  const active = activeMembers(members);
  const counts = roleCounts(members);
  const leftCount = members.length - active.length;
  /**
   * 총 공수(D6 스냅샷 누계) — 독립 조회다.
   *
   * **실패는 "확인 불가"로 격리한다**(F-PMB-07 — 투입 인력 화면의 실적 열과 같은 규약).
   * 종전에는 `workloadQuery.data ? … : null` 하나로 로딩과 실패를 같이 묶어 실패 시
   * 줄이 통째로 사라졌다 — 사라진 줄은 "공수가 0"인지 "못 불러왔는지"를 구분해 주지 못한다.
   */
  const workloadQuery = useProjectWorkload(projectId);
  const totalMinutes = workloadQuery.data
    ? Array.from(workloadQuery.data.values()).reduce((a, b) => a + b, 0)
    : null;
  const workloadLine = workloadQuery.isError ? (
    <p className="project-detail__muted" title="공수 집계를 불러오지 못했습니다.">
      총 공수 확인 불가
    </p>
  ) : totalMinutes !== null ? (
    <p className="project-detail__muted">
      총 공수 {formatMinutes(totalMinutes)}
      <span title="이 프로젝트에 귀속된 업무 기록의 투입 시간 누계입니다(기록 시점 스냅샷).">
        {" "}
        · 기록 기준
      </span>
    </p>
  ) : null;

  if (members.length === 0) {
    /* 인원 0명이어도 총 공수 줄은 낸다 — F-PMB-07은 이 표면에 조건을 두지 않는다.
       (투입 이력이 없어도 "0분"과 "확인 불가"는 서로 다른 사실이다.) */
    return (
      <div className="project-detail__stack">
        <p className="project-detail__muted">아직 투입된 인원이 없습니다.</p>
        {workloadLine}
        <LinkButton
          variant="tonal"
          size="sm"
          icon="person_add"
          href={`/projects/${projectId}/members`}
        >
          투입 인력 관리
        </LinkButton>
      </div>
    );
  }

  return (
    <div className="project-detail__stack">
      <p className="project-detail__big">
        {active.length}
        <span className="project-detail__big-unit">명 투입 중</span>
      </p>
      <ul className="project-detail__roles">
        {PROJECT_ROLES.map((role) => (
          <li key={role} className="project-detail__role">
            <span className="project-detail__role-label">
              {PROJECT_ROLE_LABEL[role]}
              <span className="project-detail__role-desc">
                {PROJECT_ROLE_DESC[role]}
              </span>
            </span>
            <span className="project-detail__role-count">{counts[role]}명</span>
          </li>
        ))}
      </ul>
      {workloadLine}
      {leftCount > 0 && (
        <p className="project-detail__muted">철수 이력 {leftCount}명</p>
      )}
      <LinkButton
        variant="tonal"
        size="sm"
        icon="groups"
        href={`/projects/${projectId}/members`}
      >
        투입 인력 보기
      </LinkButton>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/projects" className="project-back">
      <Icon name="arrow_back" size={18} />
      프로젝트 목록
    </Link>
  );
}

/** 실제 레이아웃과 같은 골격 — 헤더·하위 메뉴·3카드 자리를 그대로 잡아 시프트를 없앤다 */
function ProjectDetailSkeleton() {
  return (
    <div className="projects-page">
      <div className="projects-page__top" aria-hidden>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-10 w-56 rounded-m3-sm" />
      </div>
      <div className="project-detail__grid" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <EntityCard key={i} className="project-detail__card">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-2 w-full" />
          </EntityCard>
        ))}
      </div>
      <p className="sr-only" role="status">
        프로젝트를 불러오는 중입니다.
      </p>
    </div>
  );
}
