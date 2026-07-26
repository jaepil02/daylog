"use client";

// ADMIN-USERS 다이얼로그 — 발급·비활성화·재활성화·재발송/취소·인수인계.
// (docs/07_screen/13_admin.md · docs/06_api/15_admin.md)
//
// 모두 서버 확정 후 목록을 갱신한다(낙관적 갱신 없음). 파괴적 조작(비활성화·취소·인수인계)은
// 영향 범위를 문구로 명시하고 제출 중 버튼을 잠근다(중복 제출 방지). 닫힌 동안 폼은 언마운트해
// 열 때마다 빈 상태에서 시작한다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import {
  cancelInvite,
  deactivateUser,
  handoverUser,
  inviteUser,
  reactivateUser,
  resendInvite,
  useAdminTeams,
  useHandoverPreview,
  type AdminUser,
} from "@/lib/data/admin";
import { USER_ROLE_LABEL } from "@/lib/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type IssuableRole = "LEADER" | "MEMBER";

// ── 발급(초대) ──────────────────────────────────────────────────────────────

interface InviteDialogProps {
  open: boolean;
  onClose: () => void;
}

export function InviteDialog({ open, onClose }: InviteDialogProps) {
  if (!open) return null;
  return <InviteForm onClose={onClose} />;
}

function InviteForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const teams = useAdminTeams();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [teamId, setTeamId] = useState("");
  const [role, setRole] = useState<IssuableRole>("MEMBER");
  const [isAdmin, setIsAdmin] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const validate = (): boolean => {
    let ok = true;
    if (!EMAIL_RE.test(email.trim())) {
      setEmailError("올바른 이메일 형식이 아닙니다.");
      ok = false;
    }
    const name = displayName.trim();
    if (name.length < 1 || name.length > 30) {
      setNameError("이름은 1~30자여야 합니다.");
      ok = false;
    }
    if (!teamId) {
      setTeamError("팀을 선택해 주세요.");
      ok = false;
    }
    return ok;
  };

  const submit = async () => {
    if (saving) return;
    if (!validate()) return;
    setSaving(true);
    try {
      await inviteUser({
        email: email.trim().toLowerCase(),
        displayName: displayName.trim(),
        teamId,
        role,
        isAdmin,
      });
      toast.success("초대 메일을 보냈습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  const noTeams = teams !== null && teams.length === 0;

  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="직원 추가"
      icon="person_add"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            loading={saving}
            disabled={noTeams}
            onClick={() => void submit()}
          >
            초대 메일 발송
          </Button>
        </>
      }
    >
      {teams === null ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : noTeams ? (
        <EmptyState
          icon="groups"
          title="먼저 팀을 만들어 주세요"
          description="발급하려면 배정할 팀이 하나 이상 필요합니다. 팀 관리에서 팀을 생성하세요."
          className="py-6"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <TextField
            label="이메일"
            type="email"
            required
            autoFocus
            leadingIcon="mail"
            placeholder="member@example.com"
            value={email}
            error={emailError}
            disabled={saving}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(null);
            }}
          />
          <TextField
            label="이름"
            required
            leadingIcon="person"
            placeholder="예: 홍길동"
            maxLength={30}
            value={displayName}
            error={nameError}
            supportingText="1~30자"
            disabled={saving}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (nameError) setNameError(null);
            }}
          />
          <Select
            label="팀"
            required
            value={teamId}
            error={teamError}
            disabled={saving}
            onChange={(e) => {
              setTeamId(e.target.value);
              if (teamError) setTeamError(null);
            }}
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
            disabled={saving}
            supportingText="팀 안에서의 역할입니다."
            onChange={(e) => setRole(e.target.value as IssuableRole)}
          >
            <option value="MEMBER">{USER_ROLE_LABEL.MEMBER}</option>
            <option value="LEADER">{USER_ROLE_LABEL.LEADER}</option>
          </Select>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-body-md">관리자 권한 부여</p>
              <p className="text-body-sm text-on-surface-variant">
                직원·팀·타임시트 관리 등 전사 권한을 갖습니다.
              </p>
            </div>
            <Switch
              checked={isAdmin}
              disabled={saving}
              label="관리자 권한 부여"
              onChange={setIsAdmin}
            />
          </div>
          <p className="admin-dialog__hint">
            <Icon name="info" size={16} />
            비밀번호는 수신자가 초대 메일 링크에서 직접 설정합니다. 이름·팀·역할은
            발급 시점에 확정됩니다.
          </p>
        </div>
      )}
    </Dialog>
  );
}

// ── 비활성화 ────────────────────────────────────────────────────────────────

interface UserDialogProps {
  user: AdminUser | null;
  onClose: () => void;
}

export function DeactivateDialog({ user, onClose }: UserDialogProps) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    if (!user || saving) return;
    setSaving(true);
    try {
      await deactivateUser(user.id);
      toast.success(`${user.displayName}님의 계정을 비활성화했습니다.`);
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={user !== null}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="계정 비활성화"
      icon="block"
      size="sm"
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button variant="danger" loading={saving} onClick={() => void confirm()}>
            비활성화
          </Button>
        </>
      }
    >
      <p className="text-body-md text-on-surface">
        &lsquo;{user?.displayName}&rsquo;님의 계정을 비활성화할까요?
      </p>
      <p className="mt-2 text-body-sm text-on-surface-variant">
        로그인만 차단되고 기록·태스크·보고는 그대로 보존됩니다. 진행 중인 업무가
        있다면 먼저 인수인계하는 것을 권장합니다. 재활성화로 언제든 되돌릴 수
        있습니다.
      </p>
    </Dialog>
  );
}

// ── 재활성화 ────────────────────────────────────────────────────────────────

export function ReactivateDialog({ user, onClose }: UserDialogProps) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    if (!user || saving) return;
    setSaving(true);
    try {
      await reactivateUser(user.id);
      toast.success(`${user.displayName}님의 계정을 재활성화했습니다.`);
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={user !== null}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="계정 재활성화"
      icon="undo"
      size="sm"
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void confirm()}>
            재활성화
          </Button>
        </>
      }
    >
      <p className="text-body-md text-on-surface">
        &lsquo;{user?.displayName}&rsquo;님의 계정을 다시 활성화할까요?
      </p>
      <p className="mt-2 text-body-sm text-on-surface-variant">
        프로필·팀 소속은 비활성화 시점 그대로 복구됩니다. 인수인계로 넘어간 업무는
        자동으로 돌아오지 않습니다.
      </p>
    </Dialog>
  );
}

// ── 재발송 / 취소 ───────────────────────────────────────────────────────────

interface ResendCancelDialogProps {
  target: { user: AdminUser; mode: "resend" | "cancel" } | null;
  onClose: () => void;
}

export function ResendCancelDialog({ target, onClose }: ResendCancelDialogProps) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const isCancel = target?.mode === "cancel";

  const confirm = async () => {
    if (!target || saving) return;
    setSaving(true);
    try {
      if (isCancel) {
        await cancelInvite(target.user.id);
        toast.success(`${target.user.displayName}님의 초대를 취소했습니다.`);
      } else {
        await resendInvite(target.user.id);
        toast.success(`${target.user.displayName}님에게 초대 메일을 다시 보냈습니다.`);
      }
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={target !== null}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={isCancel ? "초대 취소" : "초대 재발송"}
      icon={isCancel ? "person_off" : "outgoing_mail"}
      size="sm"
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            닫기
          </Button>
          <Button
            variant={isCancel ? "danger" : "filled"}
            loading={saving}
            onClick={() => void confirm()}
          >
            {isCancel ? "초대 취소" : "재발송"}
          </Button>
        </>
      }
    >
      {isCancel ? (
        <>
          <p className="text-body-md text-on-surface">
            &lsquo;{target?.user.displayName}&rsquo;님({target?.user.email})의 미수락
            초대를 취소할까요?
          </p>
          <p className="mt-2 text-body-sm text-on-surface-variant">
            발급된 계정과 초기 설정이 함께 제거됩니다. 필요하면 나중에 다시 발급할 수
            있습니다.
          </p>
        </>
      ) : (
        <p className="text-body-md text-on-surface">
          &lsquo;{target?.user.displayName}&rsquo;님({target?.user.email})에게 초대
          메일을 다시 보냅니다.
        </p>
      )}
    </Dialog>
  );
}

// ── 인수인계 ────────────────────────────────────────────────────────────────

interface HandoverDialogProps {
  user: AdminUser | null;
  candidates: AdminUser[] | null;
  onClose: () => void;
}

export function HandoverDialog({
  user,
  candidates,
  onClose,
}: HandoverDialogProps) {
  if (!user) return null;
  return (
    <HandoverForm
      key={user.id}
      user={user}
      candidates={candidates ?? []}
      onClose={onClose}
    />
  );
}

function HandoverForm({
  user,
  candidates,
  onClose,
}: {
  user: AdminUser;
  candidates: AdminUser[];
  onClose: () => void;
}) {
  const toast = useToast();
  const [toUserId, setToUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const preview = useHandoverPreview(user.id);

  // 인수자 후보 — 활성 계정 중 대상자 본인 제외(비활성·초대중은 제외)
  const options = candidates.filter(
    (c) => c.id !== user.id && c.status === "ACTIVE",
  );

  const submit = async () => {
    if (!toUserId || saving) return;
    setSaving(true);
    try {
      const { taskCount } = await handoverUser(user.id, toUserId);
      toast.success(
        `인수인계 완료 — 미완료 태스크 ${taskCount}건을 이관했습니다. 업무 기록은 이관하지 않고 연결만 해제했습니다.`,
      );
      onClose();
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  // 이관 축은 **미완료 태스크 하나뿐**이다 — 프로젝트·게시판 도메인은 이번 범위 밖이라
  // 대응 테이블 자체가 없고, handover_user RPC도 태스크만 옮긴다(F-AUTH-10).
  const noTargets = preview !== null && preview.tasks.length === 0;

  return (
    <Dialog
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="업무 일괄 인수인계"
      icon="swap_horiz"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            loading={saving}
            disabled={!toUserId || options.length === 0}
            onClick={() => void submit()}
          >
            인수인계 실행
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-on-surface-variant">
          &lsquo;{user.displayName}&rsquo;님의 <strong>미완료 태스크</strong>와 그에 달린
          이슈를 아래 인수자에게 이관합니다. 업무 기록은 이관하지 않고 태스크 연결만
          해제되어 원 작성자에게 남습니다.
        </p>

        {options.length === 0 ? (
          <EmptyState
            icon="person_search"
            title="인수자로 지정할 활성 계정이 없습니다"
            description="활성 상태의 다른 직원이 있어야 인수인계할 수 있습니다."
            className="py-4"
          />
        ) : (
          <Select
            label="인수자"
            required
            value={toUserId}
            disabled={saving}
            onChange={(e) => setToUserId(e.target.value)}
          >
            <option value="">선택하세요</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName} ({c.email})
              </option>
            ))}
          </Select>
        )}

        <div className="admin-handover__preview">
          <p className="admin-handover__preview-title">이관 대상 미리보기</p>
          {preview === null ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
            </div>
          ) : noTargets ? (
            <p className="text-body-sm text-on-surface-variant">
              이관할 미완료 태스크가 없습니다. 실행해도 안전합니다(멱등).
            </p>
          ) : (
            <ul className="admin-handover__list">
              <li>
                <Icon name="task_alt" size={16} />
                미완료 태스크 <strong>{preview.tasks.length}</strong>건
              </li>
              <li>
                <Icon name="history" size={16} />
                업무 기록은 이관하지 않고 <strong>연결만 해제</strong>합니다
              </li>
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
