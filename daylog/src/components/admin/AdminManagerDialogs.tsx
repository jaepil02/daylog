"use client";

// ADMIN-MANAGERS 다이얼로그 — 관리자 계정 발급(2026-08-06 D-32).
//
// AdminUserDialogs.tsx의 InviteDialog/InviteForm과 **같은 구조**다: open=false면 폼을 언마운트해
// 열 때마다 빈 상태에서 시작하고, 서버 확정 후 목록을 갱신하며(낙관적 갱신 없음), 제출 중에는
// 버튼을 잠가 중복 제출을 막는다. 문구·아이콘·hint 클래스(admin-dialog__hint)도 그대로 쓴다.
//
// **InviteForm을 mode 분기로 재사용하지 않은 이유**: 두 폼의 입력 집합이 겹치지 않는다 —
// 관리자 발급에는 팀·역할이 아예 없고(is_admin은 조직 축에서 전역이라 팀 소속이 요건이 아니다),
// 그래서 팀 목록 조회(useAdminTeams)·"팀 없음" 빈 상태·팀/역할 셀렉트·검증 세 갈래가 통째로
// 빠진다. 그 절반을 조건부로 감싸면 직원 발급(주 경로)의 폼이 분기투성이가 된다.
// 대신 **UI 프리미티브와 CSS는 100% 공유한다**(Dialog·TextField·Button·Icon·AdminUsersView.css).

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { inviteManager } from "@/lib/data/admin";

// AdminUserDialogs.tsx:33과 같은 검증 규칙(이메일 형식 · 이름 1~30자) — 서버도 같은 규칙이다.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteManagerDialogProps {
  open: boolean;
  onClose: () => void;
}

export function InviteManagerDialog({ open, onClose }: InviteManagerDialogProps) {
  if (!open) return null;
  return <InviteManagerForm onClose={onClose} />;
}

function InviteManagerForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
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
    return ok;
  };

  const submit = async () => {
    if (saving) return;
    if (!validate()) return;
    setSaving(true);
    try {
      await inviteManager({
        email: email.trim().toLowerCase(),
        displayName: displayName.trim(),
      });
      toast.success("초대 메일을 보냈습니다.");
      onClose();
    } catch (err) {
      // 서버가 이미 한국어 문안으로 정제해 내려준다(23514·team.not_admin 포함) —
      // toast.apiError는 그 message를 그대로 띄운다. 원시 코드는 노출되지 않는다.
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
      title="관리자 추가"
      icon="shield_person"
      showClose
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            초대 메일 발송
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="이메일"
          type="email"
          required
          autoFocus
          leadingIcon="mail"
          placeholder="manager@example.com"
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
        <p className="admin-dialog__hint">
          <Icon name="info" size={16} />
          관리자는 직원·팀·프로젝트·타임시트 등 전사 관리 권한을 갖습니다. 권한
          범위가 전역이라 <strong>팀 배정은 하지 않습니다</strong>. 비밀번호는
          수신자가 초대 메일 링크에서 직접 설정합니다.
        </p>
      </div>
    </Dialog>
  );
}
