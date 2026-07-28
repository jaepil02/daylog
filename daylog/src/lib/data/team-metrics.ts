"use client";

// 팀 관리 표의 지표 셀(미해결 이슈·미완료 태스크·마감 초과)을 눌렀을 때 뜨는 상세 목록 조회.
// leaves.ts 선례대로 queries.ts append-only를 피해 도메인 파일로 분리한다.
//
// 기준(계약 — .omc/handoffs/team-metric-popup.md · team-metric-pagination.md):
//  - 세 지표 모두 **선택 팀 한정**이다. 표의 카운트(useTeamMembers 축1)와 같은 필터를 써야
//    "수치는 1인데 목록이 빈다"가 생기지 않는다.
//  - 목록은 **서버에서 쪽 단위로 자른다**(2차 계약). 이전에는 전량을 받아 클라이언트에서
//    6개씩 잘랐는데, 미완료가 500건인 팀원이면 500행을 받아 6행만 그리는 낭비였다.
//    표의 카운트는 별도 축(useTeamMembers)에서 세므로 목록을 다 받을 이유가 없다.
//  - 무한스크롤을 쓰지 않는 이유: 이 프로젝트의 확정 UI 원칙이 "팝업류 표면은 절대 무스크롤"이라
//    스크롤 컨테이너를 전제하는 무한스크롤과 양립할 수 없다. **쪽 나눔을 유지하되 서버에서 자른다.**
//  - 마감 초과는 더 이상 미완료 목록의 클라이언트 필터가 아니다 — 서버에서 due_date로 좁힌다.
//    (부분집합 캐시 공유는 포기한다. 공유하면 서버에서 자를 수 없다. 왕복 1회가 늘지만
//     전량 전송보다 훨씬 싸다.)
//
// 휴가 팝업은 이 파일이 담지 않는다 — 기존 useLeaves(from, to, userId) + defaultTeamPeriod()를 쓴다.
// **휴가만 클라이언트 쪽 나눔(usePaged)을 유지하는 이유**: 휴가는 defaultTeamPeriod()(최근 30일)
// 상한이 이미 있어 최대 30행이라 전량 전송이 문제되지 않고, useLeaves는 캘린더·타임시트 등이
// 함께 쓰는 공용 훅이라 페이지네이션용으로 바꾸면 무관한 소비처까지 시그니처가 깨진다.
//
// RLS(실측 2026-07-28): tasks_select·task_issues_select 모두 `private.is_my_member(user_id)`를
// 포함해 리더·admin이 팀원 행을 **직접 select** 할 수 있다. definer 함수 경유가 필요 없다
// (work_logs만 본인 전용이라 드릴다운이 RPC를 쓰는 것 — 혼동하지 말 것).

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToTask, todayInTz } from "@/lib/data/mappers";
import { qk } from "@/lib/data/keys";
import type { Task } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/** 미해결 이슈 1행 — 이슈 본문 + 어느 태스크의 이슈인지 */
export interface MemberIssueRow {
  id: string;
  taskId: string;
  taskTitle: string;
  content: string;
  /** ISO */
  createdAt: string;
}

/** 서버 쪽 나눔 결과. null = 첫 로딩(아직 아무 쪽도 못 받음) */
export interface PagedRows<T> {
  /** 현재 쪽 항목만 */
  items: T[];
  /** **필터 전체 건수**(현재 쪽 길이가 아니다) — 표의 카운트와 일치해야 한다 */
  total: number;
  pageCount: number;
  /** 쪽을 넘기는 중(이전 쪽을 그대로 보여주는 상태) — 컨트롤을 잠그는 데 쓴다 */
  isFetching: boolean;
}

/** 질의 1회가 돌려주는 원자료 — 쪽 항목 + 필터 전체 건수 */
interface PageResult<T> {
  items: T[];
  total: number;
}

/** offset/limit 경계. PostgREST `.range(from, to)`는 양끝 포함이라 -1 한다 */
function rangeBounds(page: number, perPage: number): [number, number] {
  const from = page * perPage;
  return [from, from + perPage - 1];
}

/**
 * PostgREST가 "요청한 offset이 전체 행수보다 크다"며 거부한 응답인가.
 *
 * 실측(2026-07-28, live REST): total=19인 질의에 offset=54를 주면 **200+빈 배열이 아니라**
 * `HTTP 416` + `{"code":"PGRST103"}`가 온다. 그냥 throw하면 목록이 오류로 죽는데,
 * 이 상태는 **정상 경로에서 실제로 발생한다** — 마지막 쪽을 보는 중에 이슈가 해결되거나
 * 태스크가 완료돼 total이 줄면 현재 page가 범위를 벗어난다.
 *
 * 소비처의 클램프(Math.min(page, pageCount-1))만으로는 이 경합을 못 막는다.
 * 클램프가 쓰는 pageCount는 **직전에 성공한 질의**의 값이라, 질의가 416으로 죽으면
 * 새 pageCount가 영영 오지 않아 클램프가 낡은 값에 갇힌다(빈 표·무한 스켈레톤).
 * 그래서 여기서 흡수하고 **총건수만 다시 받아** 올바른 pageCount를 돌려준다 —
 * 그러면 소비처가 다음 렌더에서 스스로 마지막 쪽으로 접힌다.
 *
 * 이 왕복 2회는 **범위 이탈 때만** 일어난다. 정상 경로는 여전히 왕복 1회다.
 */
function isRangeNotSatisfiable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST103";
}

/**
 * 대상자 시간대 기준 오늘(YYYY-MM-DD) — 마감 초과 판정 기준.
 * 표의 카운트(queries.ts 축1)와 팝업 질의가 **같은 함수**를 거쳐야 두 수가 갈리지 않는다.
 * mappers.todayInTz의 얇은 별칭이다(계약 시그니처를 이 도메인 이름으로 고정).
 */
export function todayInTimezone(tz: string): string {
  return todayInTz(tz);
}

/**
 * 선택 팀 한정 미완료 태스크(status <> DONE) **한 쪽**. null = 첫 로딩 또는 미조회.
 *
 * teamId·userId가 null이면 질의하지 않는다(enabled:false) — 팝업이 닫혀 있을 때 왕복을 만들지
 * 않기 위함이며, 소비처는 조건부 훅 호출 대신 userId에 null을 넘겨 축을 끈다.
 *
 * `overdueOnly`면 **서버에서** `due_date < today`로 좁힌다(클라이언트 필터 아님).
 * SQL 3값 논리로 NULL은 자동 제외되지만 의도를 드러내려 `.not("due_date","is",null)`을 함께 건다.
 * 그래야 total이 표의 마감 초과 열과 정확히 맞는다. today는 반드시
 * todayInTimezone(member.timezone) 값을 넘겨라 — 없으면 질의를 켜지 않는다.
 *
 * 정렬: due_date 오름차순(null 마지막) → sort_key → id.
 * **id 최종 tie-break는 장식이 아니다.** 실 DB 실측(2026-07-28) 결과 미완료 태스크 12건 중
 * (user_id, team_id, sort_key)가 겹치는 조가 4쌍 있었다(예: c78f51a9…/DayLog팀 sort_key=2000이 2건).
 * sort_key까지로는 전순서가 아니라서 동률 행의 순서가 질의마다 흔들리고, 그러면 쪽 경계에서
 * 같은 행이 두 쪽에 나오거나 아예 빠진다. id는 PK라 전순서를 보장한다.
 */
export function useMemberOpenTasks(
  teamId: string | null,
  userId: string | null,
  opts: {
    page: number;
    perPage: number;
    /** true면 마감 초과만 — 서버에서 due_date < today로 좁힌다 */
    overdueOnly?: boolean;
    /** overdueOnly일 때 필수. todayInTimezone(member.timezone) 값 */
    today?: string | null;
  },
): PagedRows<Task> | null {
  const { page, perPage, overdueOnly = false, today = null } = opts;
  const scope = overdueOnly ? "overdue" : "open";

  const query = useQuery({
    queryKey: qk.teamMemberTasks(
      teamId ?? "",
      scope,
      page,
      perPage,
      userId ?? "",
    ),
    // 마감 초과인데 today가 없으면 기준이 없는 질의다 — 아예 켜지 않는다(빈 목록으로 오해 금지)
    enabled:
      Boolean(teamId) && Boolean(userId) && (!overdueOnly || Boolean(today)),
    // 쪽을 넘길 때 목록이 비워지며 깜빡이지 않게 이전 쪽을 유지한다. 그 상태는 isFetching으로 알린다.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PageResult<Task>> => {
      const [from, to] = rangeBounds(page, perPage);
      // 쪽 질의와 총건수 재조회가 **같은 필터**를 쓰도록 한 곳에서 만든다.
      // 둘이 갈리면 범위 이탈 복구 때 엉뚱한 pageCount가 나온다.
      const build = (head: boolean) => {
        // count:"exact"를 select에 실어 **왕복 1회**로 목록+총건수를 받는다.
        // head:true 별도 호출로 나누면 정상 경로가 왕복 2회가 된다.
        const q = sb()
          .from("tasks")
          .select("*", { count: "exact", head })
          .eq("user_id", userId!)
          .eq("team_id", teamId!)
          .neq("status", "DONE");
        return overdueOnly
          ? q.not("due_date", "is", null).lt("due_date", today!)
          : q;
      };
      const { data, error, count } = await build(false)
        // nullsFirst:false — 마감 없는 태스크를 목록 끝으로 민다
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("sort_key", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
      if (error) {
        if (!isRangeNotSatisfiable(error)) throw error;
        const { count: total, error: countError } = await build(true);
        if (countError) throw countError;
        return { items: [], total: total ?? 0 };
      }
      return { items: (data ?? []).map(dbToTask), total: count ?? 0 };
    },
  });

  return usePagedRows(query.data, query.isFetching, perPage);
}

/**
 * 선택 팀 한정 미해결 이슈(status = OPEN) **한 쪽**. null = 첫 로딩 또는 미조회.
 *
 * task_issues → tasks FK가 둘(task_fk · promoted_task_fk)이라 **관계를 반드시 명시**한다.
 * 생략하면 PostgREST가 어느 FK인지 못 정해 300으로 거부한다 — queries.ts의 이슈 집계와 같은 함정.
 * `!inner` + `.eq("tasks.team_id", …)`로 팀 필터가 부모 행까지 좁히고, count도 이 조인 뒤 행을 센다.
 *
 * FK를 명시했으므로 임베드는 to-one으로 확정돼 tasks가 배열이 아닌 객체로 추론된다 — 캐스팅 불필요.
 *
 * 정렬: created_at 내림차순 → id. created_at 동률(같은 트랜잭션에서 만든 이슈들)이면
 * 순서가 흔들려 쪽 경계에서 중복·누락이 나므로 PK를 최종 tie-break로 건다.
 */
export function useMemberOpenIssues(
  teamId: string | null,
  userId: string | null,
  opts: { page: number; perPage: number },
): PagedRows<MemberIssueRow> | null {
  const { page, perPage } = opts;

  const query = useQuery({
    queryKey: qk.teamMemberIssues(teamId ?? "", page, perPage, userId ?? ""),
    enabled: Boolean(teamId) && Boolean(userId),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PageResult<MemberIssueRow>> => {
      const [from, to] = rangeBounds(page, perPage);
      const build = (head: boolean) =>
        sb()
          .from("task_issues")
          .select(
            "id, task_id, content, created_at, tasks!task_issues_task_fk!inner(team_id, title)",
            { count: "exact", head },
          )
          .eq("user_id", userId!)
          .eq("status", "OPEN")
          .eq("tasks.team_id", teamId!);
      const { data, error, count } = await build(false)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (error) {
        if (!isRangeNotSatisfiable(error)) throw error;
        const { count: total, error: countError } = await build(true);
        if (countError) throw countError;
        return { items: [], total: total ?? 0 };
      }
      return {
        items: (data ?? []).map((r) => ({
          id: r.id,
          taskId: r.task_id,
          // !inner라 tasks가 비는 행은 오지 않지만, 타입 폴백은 남겨 둔다
          taskTitle: r.tasks?.title ?? "(알 수 없는 태스크)",
          content: r.content,
          createdAt: r.created_at,
        })),
        total: count ?? 0,
      };
    },
  });

  return usePagedRows(query.data, query.isFetching, perPage);
}

/**
 * 질의 결과를 계약 반환 타입으로 싼다. 매 렌더 새 객체를 만들면 소비처의 effect·memo 의존성이
 * 매번 깨지므로 memo로 참조를 고정한다.
 *
 * pageCount는 최소 1이다 — 0건이어도 "1쪽 중 1쪽"이라야 소비처의 클램프(Math.min(page, pageCount-1))가
 * 음수로 새지 않는다.
 */
function usePagedRows<T>(
  data: PageResult<T> | undefined,
  isFetching: boolean,
  perPage: number,
): PagedRows<T> | null {
  return useMemo(() => {
    if (!data) return null;
    return {
      items: data.items,
      total: data.total,
      pageCount: Math.max(1, Math.ceil(data.total / perPage)),
      isFetching,
    };
  }, [data, isFetching, perPage]);
}
