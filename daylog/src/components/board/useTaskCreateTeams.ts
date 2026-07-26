"use client";

// 태스크 생성 대상 팀 파생 — RLS tasks_insert의 판정을 화면으로 앞당긴 UI 전용 헬퍼다.
//
// 신 스키마에서 **개인 태스크가 폐지**됐다(tasks.team_id NOT NULL ·
// db_migration/0040_tasks_team_required_fix.sql). team_id를 채우는 트리거도 없으므로
// createTask 호출부가 팀 uuid를 직접 넘겨야 한다.
//
// 그 값의 허용 범위는 정책이 정한다(0210_tasks_insert_team_required_fix.sql):
//   created_by = uid AND is_my_member(user_id) AND (team_id ∈ led_team_ids() OR is_admin())
// → **팀원(MEMBER)은 생성 자체가 막힌다**(is_my_member가 자기 자신에 대해서도 거짓 —
//   0200_rls_helpers.sql §4 주석). 그래서 생성 표면은 리더·admin에게만 낸다.
//
// admin의 후보를 "내가 속한 모든 팀"으로 잡는 이유: 정책상 admin은 어느 팀에도 넣을 수
// 있지만, tasks_column_guard ②가 **담당자의 그 팀 소속**을 따로 검증한다. 소속 밖 팀을
// 고르면 기본 담당자(본인)가 그 팀 사람이 아니라서 team.not_member로 되튕긴다 —
// 애초에 고를 수 없게 두는 편이 낫다.
//
// 여기서 false가 나온다고 데이터가 잠기는 것은 아니다. 최종 강제는 RLS이고,
// 뚫린 시도는 board.create_forbidden 토스트로 표면화한다.

import { useMemo } from "react";
import { useTeamRole, type LedTeam } from "@/components/team/useTeamRole";

export interface TaskCreateTeams {
  /** 생성 대상으로 고를 수 있는 팀 — 비어 있으면 생성 표면을 내지 않는다 */
  teams: LedTeam[];
  /** 팀이 1개면 UI를 숨기고 자동 선택한다 */
  defaultTeamId: string | null;
  canCreate: boolean;
  /** 역할 조회 미완료 — "권한 없음"과 구분해 버튼을 깜빡이지 않게 한다 */
  loading: boolean;
}

export function useTaskCreateTeams(): TaskCreateTeams {
  const { ledTeams, allTeams, isAdmin, loading } = useTeamRole();

  return useMemo<TaskCreateTeams>(() => {
    const teams = isAdmin ? allTeams : ledTeams;
    return {
      teams,
      defaultTeamId: teams[0]?.id ?? null,
      canCreate: !loading && teams.length > 0,
      loading,
    };
  }, [ledTeams, allTeams, isAdmin, loading]);
}
