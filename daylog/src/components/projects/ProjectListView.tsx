"use client";

// PROJ-LIST (/projects) — 프로젝트 목록.
//
// 구조: 페이지 헤더(+admin 등록 액션) → 상태 필터 칩 → 카드 격자 + 쪽 나눔.
//
// **무스크롤**(§5-4·UI 원칙): 격자는 스크롤 컨테이너가 아니라 usePaged로 쪽을 나눈다.
// 행 높이는 grid-auto-rows:minmax(0,1fr)이 가용 높이를 나눠 가지므로 데스크톱에서
// 잘림도 스크롤도 생기지 않는다. 모바일(<1024px)은 셸이 높이 잠금을 풀어 페이지 스크롤로
// 흐른다(AppShell.css 계약).
//
// 상태 필터는 SegmentedButton이 아니라 **Chip**을 쓴다 — 5개 항목이라 390px에서
// SegmentedButton은 가로가 넘치고 줄바꿈 규격이 없다. ADMIN-USERS 상태 필터가 같은
// 이유로 Chip + flex-wrap을 쓰고 있어 그 선례를 따랐다(이질감 0).
//
// **보관(archived) 프로젝트를 보는 토글을 두지 않는다.** useProjects가 쿼리 단계에서
// `.is("archived_at", null)`로 이미 걸러 내려(queries.ts 실측) 화면이 켤 수 있는 축이
// 아니기 때문이다 — 켜도 아무것도 늘지 않는 컨트롤은 두지 않는다. 카드의 '보관' 배지는
// 그 계약이 바뀌어 보관 건이 섞여 들어와도 정체가 드러나도록 남겨 둔 방어 표기다.

import { useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTeamRole } from "@/components/team/useTeamRole";
import { useDisplayNames } from "@/lib/data/displayNames";
import { useProjects } from "@/lib/data/queries";
import type { Project, ProjectStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_ICON,
  PROJECT_STATUS_LABEL,
  initialOf,
  periodProgress,
} from "./project-format";
import { ProjectCreateDialog } from "./ProjectCreateDialog";
import "./projects.css";

type StatusFilter = "ALL" | ProjectStatus;

/**
 * 한 쪽에 보일 카드 수 — 광폭 4열 × 2행 / 1024px 3열 × 3행 기준으로 잡았다.
 * 격자가 가용 높이를 나눠 갖기 때문에 이 값이 곧 "스크롤 없이 들어가는 최대치"다.
 */
const PER_PAGE = 8;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  ...PROJECT_STATUSES.map((s) => ({
    value: s as StatusFilter,
    label: PROJECT_STATUS_LABEL[s],
  })),
];

export function ProjectListView() {
  const query = useProjects();
  const projects = query.data ?? null;
  const { isAdmin, loading: roleLoading } = useTeamRole();

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!projects) return [];
    return projects
      .filter((p) => filter === "ALL" || p.status === filter)
      .sort(
        (a, b) =>
          // 최근 등록이 위 — 코드가 연도별 순번이라 코드 역순이 곧 등록 역순이다
          b.code.localeCompare(a.code) || a.name.localeCompare(b.name, "ko"),
      );
  }, [projects, filter]);

  const paged = usePaged<Project>(filtered, PER_PAGE);

  /**
   * PM 표시명 — id 배열을 안정화해 카드가 바뀔 때마다 재조회되지 않게 한다
   * (useDisplayNames 주석의 호출부 규약). 현재 쪽에 보이는 PM만 해석한다.
   *
   * **부분 실패 격리**: 이 조회가 실패하거나 profiles RLS 밖이라 이름이 빠져도 카드
   * 목록은 그대로 뜨고 PM 칸만 "확인 불가"가 된다.
   */
  const managerIds = useMemo(
    () =>
      [...new Set(paged.items.map((p) => p.managerId).filter((id): id is string => !!id))].sort(),
    [paged.items],
  );
  const names = useDisplayNames(managerIds);

  const total = projects?.length ?? 0;
  const isFiltered = filter !== "ALL";

  return (
    <div className="projects-page">
      <div className="projects-page__top">
        <PageHeader
          title="프로젝트"
          description="수주 건별 진행 상태와 투입 인력을 관리합니다."
          actions={
            // 역할 미확정 구간에는 렌더하지 않는다(깜빡임 방지 — 01_standards §4)
            !roleLoading && isAdmin ? (
              <Button icon="create_new_folder" onClick={() => setCreateOpen(true)}>
                프로젝트 등록
              </Button>
            ) : undefined
          }
        />

        <div className="projects-toolbar">
          <div className="projects-toolbar__filters" role="group" aria-label="상태 필터">
            {STATUS_FILTERS.map((f) => (
              <Chip
                key={f.value}
                selected={filter === f.value}
                onClick={() => {
                  setFilter(f.value);
                  paged.setPageIndex(0);
                }}
              >
                {f.label}
              </Chip>
            ))}
          </div>
          {projects !== null && !query.isError && (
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
          <ProjectGridSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="error"
            title="프로젝트 목록을 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button variant="tonal" icon="refresh" onClick={() => void query.refetch()}>
                다시 시도
              </Button>
            }
            className="projects-page__state"
          />
        ) : total === 0 ? (
          isAdmin ? (
            <EmptyState
              icon="create_new_folder"
              title="아직 등록된 프로젝트가 없습니다"
              description="'프로젝트 등록'으로 첫 수주 건을 만들고 PM을 지정하세요."
              action={
                <Button icon="create_new_folder" onClick={() => setCreateOpen(true)}>
                  프로젝트 등록
                </Button>
              }
              className="projects-page__state"
            />
          ) : (
            /* 권한 없음 — 조회는 성공했으나 RLS 가시 범위가 비었다(에러가 아니다) */
            <EmptyState
              icon="lock"
              title="열람할 수 있는 프로젝트가 없습니다"
              description="프로젝트는 투입된 인원과 관리자에게만 보입니다. 참여할 프로젝트가 있다면 관리자나 PM에게 투입을 요청하세요."
              className="projects-page__state"
            />
          )
        ) : filtered.length === 0 ? (
          /* 데이터 부재가 아니라 필터 결과 0 — 문안으로 구분한다(§5-2) */
          <EmptyState
            icon="filter_alt_off"
            title="조건에 맞는 프로젝트가 없습니다"
            description="상태 필터를 바꾸거나 '전체'로 되돌려 보세요."
            action={
              <Button variant="text" icon="filter_alt_off" onClick={() => setFilter("ALL")}>
                필터 초기화
              </Button>
            }
            className="projects-page__state"
          />
        ) : (
          <>
            <ul className="project-grid">
              {paged.items.map((project) => (
                <li key={project.id} className="project-grid__cell">
                  <ProjectCard
                    project={project}
                    managerName={
                      project.managerId
                        ? // names === null은 로딩, Map에 없으면 가시 범위 밖이다
                          names === null
                          ? null
                          : (names.get(project.managerId) ?? "확인 불가")
                        : "미지정"
                    }
                  />
                </li>
              ))}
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

      {createOpen && (
        <ProjectCreateDialog onClose={() => setCreateOpen(false)} />
      )}
    </div>
  );
}

interface ProjectCardProps {
  project: Project;
  /** null이면 이름 조회 중 */
  managerName: string | null;
}

function ProjectCard({ project, managerName }: ProjectCardProps) {
  const progress = periodProgress(project.startDate, project.endDate);
  const archived = project.archivedAt !== null;

  return (
    // LinkButton이 m3-btn 클래스를 직접 얹는 것과 같은 방식으로 카드 룩을 링크에 입힌다
    // (Card는 div라 라우트 이동 시맨틱을 갖지 못한다).
    <Link
      href={`/projects/${project.id}`}
      className={cn(
        "m3-card m3-card--outlined m3-card--interactive state-layer project-card",
        archived && "project-card--archived",
      )}
    >
      <div className="project-card__top">
        <span className="project-card__code">{project.code}</span>
        <span className="project-card__badges">
          {archived && (
            <Badge variant="neutral" icon="inventory_2">
              보관
            </Badge>
          )}
          <Badge
            variant={PROJECT_STATUS_BADGE[project.status]}
            icon={PROJECT_STATUS_ICON[project.status]}
          >
            {PROJECT_STATUS_LABEL[project.status]}
          </Badge>
        </span>
      </div>

      <p className="project-card__name" title={project.name}>
        {project.name}
      </p>

      <p className="project-card__client">
        <Icon name="apartment" size={14} />
        <span
          className="project-card__ellipsis"
          title={project.clientName ?? undefined}
        >
          {project.clientName ?? "고객사 미지정"}
        </span>
      </p>

      <div className="project-card__period">
        <div className="project-card__period-head">
          <span className="project-card__ellipsis" title={progress.range}>
            {progress.range}
          </span>
          <span className="project-card__period-note">{progress.note}</span>
        </div>
        {/* 게이지 채움 끝이 오늘 위치다. 비율이 정의되지 않으면(한쪽만 지정·미정)
            0% 바를 그리지 않는다 — "아직 시작 안 함"으로 오독되기 때문이다. */}
        {progress.pct !== null ? (
          <ProgressBar value={progress.pct} size="sm" />
        ) : (
          <div className="project-card__period-none" aria-hidden />
        )}
      </div>

      <p className="project-card__pm">
        <span className="project-card__avatar" aria-hidden>
          {managerName ? initialOf(managerName) : "·"}
        </span>
        <span className="project-card__ellipsis">
          PM {managerName ?? "…"}
        </span>
      </p>
    </Link>
  );
}

/**
 * 로딩 골격 — 실제 카드와 같은 격자·같은 요소 구성이라 데이터 도착 시 레이아웃 시프트가 없다
 * (§5-2 "스켈레톤은 실제 콘텐츠의 레이아웃을 따라간다").
 */
function ProjectGridSkeleton() {
  return (
    <>
      <ul className="project-grid" aria-hidden>
        {Array.from({ length: PER_PAGE }, (_, i) => (
          <li key={i} className="project-grid__cell">
            <div className="m3-card m3-card--outlined project-card">
              <div className="project-card__top">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-14 rounded-m3-full" />
              </div>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <div className="project-card__period">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-1 w-full" />
              </div>
              <Skeleton className="h-6 w-2/5" />
            </div>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">
        프로젝트 목록을 불러오는 중입니다.
      </p>
    </>
  );
}
