"use client";

// ADMIN 전용 팀 관리 다이얼로그 4종 (docs/07_screen/12_team.md).
//  - CreateTeamDialog    : 팀 생성(이름) — 기존 F-TEAM-13의 앱 표면
//  - AssignMemberDialog  : 미배정 사용자 → 팀·역할 선택 배정 (F-TEAM-13)
//  - RemoveMemberDialog  : 제명 확인 (F-TEAM-12)
//  - MemberProfileDialog : 팀원 프로필(표시명·근무시간) 수정 (F-TEAM-12)
//
// LEADER에게는 렌더하지 않지만 최종 강제는 RLS(teams·team_members·profiles = is_admin())이며,
// 마지막 ADMIN 보호는 profiles_admin_guard가 한다.
//
// ── 무스크롤 수납 계약(ui/Dialog.css) ───────────────────────────────────────
// Dialog 본문에는 스크롤 축이 없고 상한 min(85dvh, 720px)을 넘으면 **잘린다**.
// 본문 가용 높이 ≈ 상한 − 헤더(≈56) − 액션(≈64) − 본문 패딩(32)이며, 375px 뷰포트(667dvh)
// 기준으로 약 380px다. 네 다이얼로그의 본문은 그 안에 들어간다 — 가장 큰 것이 프로필 수정
// (좁은 폭에서 근무시간 2필드가 세로로 쌓여 ≈340px)이라 설명 문안을 한 줄로 줄여 여유를 뒀다.
// 역할 셀렉트는 네이티브 <select>라 그 드롭다운은 2 depth 팝업이 아니다(원칙 6 저촉 없음).

// ── 팀 생성 ─────────────────────────────────────────────────────────────────

interface CreateTeamDialogProps {
  open: boolean;
  onClose: () => void;
  /** 생성된 팀 — 목록 갱신 후 상위가 그 팀을 선택하도록 알린다 */
  onCreated?: (team: Team) => void;
}

/**
 * admin 전용 팀 생성. 닫힌 동안 언마운트해 열 때마다 빈 폼에서 시작한다(AssignMemberDialog와 동일 계약).
 * team.not_admin은 여기서 last-admin 힌트를 붙이지 않는다(생성엔 무관) — 순수 apiError 문안을 띄운다.
 */
export function CreateTeamDialog({
  open,
  onClose,
  onCreated,
}: CreateTeamDialogProps) {
  if (!open) return null;
  return <CreateTeamForm onClose={onClose} onCreated={onCreated} />;
}

function CreateTeamForm({
  onClose,
  onCreated,
}: Omit<CreateTeamDialogProps, "open">) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 50) {
      setNameError("팀 이름은 1~50자여야 합니다.");
      return;
    }
    setNameError(null);
    setSaving(true);
    try {
      const team = await createTeam({ name: trimmed });
      toast.success(`'${team.name}' 팀을 만들었습니다.`);
      onCreated?.(team);
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="팀 만들기"
      icon="group_add"
      size="sm"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            loading={saving}
            disabled={!name.trim()}
            onClick={() => void submit()}
          >
            만들기
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="팀 이름"
          required
          value={name}
          maxLength={50}
          error={nameError}
          supportingText="1~50자. 만든 뒤 '팀원 배정'으로 구성원을 추가하세요."
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            if (nameError) setNameError(null);
          }}
        />
      </div>
    </Dialog>
  );
}

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import {
  assignTeamMember,
  createTeam,
  removeTeamMember,
  updateMemberProfile,
  type TeamMemberRole,
} from "@/lib/data/mutations/team";
import { useUnassignedUsers } from "@/lib/data/queries";
import {
  USER_ROLE_LABEL,
  type Team,
  type TeamMemberRow,
} from "@/lib/types";
import {
  WorkTimeFields,
  validateWorkTime,
} from "@/components/settings/WorkTimeFields";
import { teamErrorMessage } from "./errors";
import type { LedTeam } from "./useTeamRole";

/** team_members에 실제로 쓸 수 있는 역할 — DB enum user_role(LEADER|MEMBER)과 1:1 */
const ASSIGNABLE_ROLES: TeamMemberRole[] = ["LEADER", "MEMBER"];

function useTeamToast() {
  const toast = useToast();
  return {
    ...toast,
    /** team.not_admin 등 사유 보정이 필요한 코드는 문구를 바꿔 띄운다 */
    fail: (err: unknown) => {
      const message = teamErrorMessage(err);
      if (message) toast.error(message);
      else toast.apiError(err);
    },
  };
}

// ── 팀원 배정 ───────────────────────────────────────────────────────────────

interface AssignMemberDialogProps {
  open: boolean;
  onClose: () => void;
  teams: LedTeam[];
  defaultTeamId: string | null;
}

/**
 * 닫힌 동안은 언마운트한다 — 폼 초기화를 리셋 useEffect가 아니라 마운트 수명으로 처리해
 * 열 때마다 확실히 빈 상태에서 시작하고, 미배정 목록도 그때 새로 읽는다(배정 직후 stale 방지).
 */
export function AssignMemberDialog({
  open,
  onClose,
  teams,
  defaultTeamId,
}: AssignMemberDialogProps) {
  if (!open) return null;
  return (
    <AssignMemberForm
      onClose={onClose}
      teams={teams}
      defaultTeamId={defaultTeamId}
    />
  );
}

function AssignMemberForm({
  onClose,
  teams,
  defaultTeamId,
}: Omit<AssignMemberDialogProps, "open">) {
  const toast = useTeamToast();
  // 어떤 팀에도 속하지 않은 사용자만 배정 대상이다. 비ADMIN이 호출하면 RLS가
  // 본인·같은 팀 행만 돌려주므로 권한 오류가 아니라 0행이 된다(06_api/12_team.md #2b).
  const unassigned = useUnassignedUsers();
  const [userId, setUserId] = useState("");
  const [teamId, setTeamId] = useState(defaultTeamId ?? "");
  // team_members.role은 DB enum user_role(LEADER|MEMBER)이다 — ADMIN은 profiles.is_admin
  // 전역 플래그라 이 테이블에 저장되지 않으며 선택지에 두면 22P02로 떨어진다.
  const [role, setRole] = useState<TeamMemberRole>("MEMBER");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!userId || !teamId) return;
    setSaving(true);
    try {
      await assignTeamMember({ teamId, userId, role });
      toast.success("팀원을 배정했습니다.");
      onClose();
    } catch (err) {
      toast.fail(err);
    } finally {
      setSaving(false);
    }
  };

  const noCandidates = unassigned !== null && unassigned.length === 0;

  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="팀원 배정"
      icon="person_add"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            loading={saving}
            disabled={!userId || !teamId || noCandidates}
            onClick={() => void submit()}
          >
            배정
          </Button>
        </>
      }
    >
      {unassigned === null ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : noCandidates ? (
        <EmptyState
          icon="person_search"
          title="배정할 사용자가 없습니다"
          description="모든 가입자가 이미 팀에 배정되어 있습니다."
          className="py-6"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Select
            label="사용자"
            required
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          >
            <option value="">선택하세요</option>
            {unassigned.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({u.email})
              </option>
            ))}
          </Select>
          <Select
            label="팀"
            required
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
          >
            <option value="">선택하세요</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select
            label="역할"
            value={role}
            supportingText="기본은 팀원입니다. 관리자 권한은 팀 역할과 별개입니다."
            onChange={(e) => setRole(e.target.value as TeamMemberRole)}
          >
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {USER_ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </div>
      )}
    </Dialog>
  );
}

// ── 팀원 제명 ───────────────────────────────────────────────────────────────

interface RemoveMemberDialogProps {
  teamId: string;
  member: TeamMemberRow | null;
  onClose: () => void;
}

export function RemoveMemberDialog({
  teamId,
  member,
  onClose,
}: RemoveMemberDialogProps) {
  const toast = useTeamToast();
  const [removing, setRemoving] = useState(false);

  const confirm = async () => {
    if (!member) return;
    setRemoving(true);
    try {
      await removeTeamMember({ teamId, userId: member.userId });
      toast.success(`${member.displayName}님을 팀에서 제외했습니다.`);
      onClose();
    } catch (err) {
      toast.fail(err);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Dialog
      open={member !== null}
      onClose={() => {
        if (!removing) onClose();
      }}
      title="팀원 제명"
      icon="person_remove"
      size="sm"
      actions={
        <>
          <Button variant="text" disabled={removing} onClick={onClose}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={removing}
            onClick={() => void confirm()}
          >
            제명
          </Button>
        </>
      }
    >
      <p className="text-body-md text-on-surface">
        &lsquo;{member?.displayName}&rsquo;님을 팀에서 제외할까요?
      </p>
      <p className="mt-2 text-body-sm text-on-surface-variant">
        해당 팀원의 태스크는 삭제되지 않고 개인 태스크로 회수되며, 팀장 열람 범위에서
        빠집니다. 업무 기록·휴가 기록은 그대로 보존됩니다.
      </p>
    </Dialog>
  );
}

// ── 팀원 프로필 수정 ────────────────────────────────────────────────────────

interface MemberProfileDialogProps {
  member: TeamMemberRow | null;
  onClose: () => void;
}

export function MemberProfileDialog({
  member,
  onClose,
}: MemberProfileDialogProps) {
  return member ? (
    <MemberProfileForm key={member.userId} member={member} onClose={onClose} />
  ) : null;
}

function MemberProfileForm({
  member,
  onClose,
}: {
  member: TeamMemberRow;
  onClose: () => void;
}) {
  const toast = useTeamToast();
  const [displayName, setDisplayName] = useState(member.displayName);
  const [workStart, setWorkStart] = useState(member.workStart);
  const [workEnd, setWorkEnd] = useState(member.workEnd);
  const [nameError, setNameError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const validate = (): boolean => {
    let ok = true;
    const name = displayName.trim();
    if (name.length < 1 || name.length > 30) {
      setNameError("표시명은 1~30자여야 합니다.");
      ok = false;
    } else {
      setNameError(null);
    }
    const wErr = validateWorkTime(workStart, workEnd);
    setTimeError(wErr);
    if (wErr) ok = false;
    return ok;
  };

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await updateMemberProfile({
        userId: member.userId,
        displayName: displayName.trim(),
        workStart,
        workEnd,
      });
      toast.success("프로필을 저장했습니다.");
      onClose();
    } catch (err) {
      toast.fail(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="팀원 프로필 수정"
      icon="manage_accounts"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            저장
          </Button>
        </>
      }
    >
      {/* 무스크롤 수납(Dialog.css 계약): 375px 기준 본문 가용 높이 ≈ 380px 안에 들어가야 한다.
          근무시간 2필드가 좁은 폭에서 세로로 쌓이는 것이 가장 큰 몫이라, 나머지 문안은
          한 줄로 줄여 여유를 남긴다 — 넘치면 스크롤이 아니라 잘림이다. */}
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-on-surface-variant">{member.email}</p>
        <TextField
          label="표시명"
          required
          value={displayName}
          maxLength={30}
          error={nameError}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <WorkTimeFields
          workStart={workStart}
          workEnd={workEnd}
          error={timeError}
          onChange={(p) => {
            if (p.workStart !== undefined) setWorkStart(p.workStart);
            if (p.workEnd !== undefined) setWorkEnd(p.workEnd);
          }}
        />
        <p className="text-body-sm text-on-surface-variant">
          근무시간은 효율 분모에 반영됩니다. 시간대는 본인만 변경할 수 있습니다.
        </p>
      </div>
    </Dialog>
  );
}
