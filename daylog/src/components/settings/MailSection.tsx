"use client";

// F-MAIL-01·05 — 메일 리포트 수신/정기 발송/미기록 리마인더 설정 + 즉시 발송(일일 상한) + 발송 이력.
//
// 신 스키마의 mail_settings는 3필드다(db_migration/0010_profiles_settings.sql):
// receive_enabled(마스터) · daily_report_enabled(일일 보고) · reminder_enabled(미기록 리마인더).
// 구 scheduled_enabled 단일 축이 하위 2개로 갈렸다.
//
// 마스터를 끄면 하위 둘도 함께 꺼진다 — 강제 off는 updateMailSettings가 수행하고
// (lib/data/mutations/settings.ts:277) 화면은 하위 토글을 **비활성 표시로 남겨** 무엇이 왜
// 꺼졌는지 보이게 한다. 숨겨 버리면 마스터를 다시 켰을 때 하위가 꺼진 채 돌아온 이유가 사라진다.

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { sendMailNow } from "@/lib/data/mutations/mail";
import { updateMailSettings } from "@/lib/data/mutations/settings";
import { useMailLogs, useMailQuota, useMailSettings } from "@/lib/data/queries";
import { formatDateKo } from "@/lib/time";
import type { MailKind, MailSettings } from "@/lib/types";
import { SettingRow, SettingsSection } from "./SettingsSection";
import "./MailSection.css";

const RECENT_COUNT = 5;

/** mail_kind 라벨 — 구 SCHEDULED가 DAILY_REPORT로 바뀌었다 */
const MAIL_KIND_LABEL: Record<MailKind, string> = {
  DAILY_REPORT: "정기",
  ON_DEMAND: "수동",
  REMINDER: "리마인더",
};

export function MailSection() {
  const settings = useMailSettings();
  const logs = useMailLogs();
  const toast = useToast();
  const [sending, setSending] = useState(false);

  // 오늘 발송 상한 사용량 — 발송·설정 변이 후 invalidateAll로 자동 갱신.
  const quota = useMailQuota();

  if (!settings || !logs || !quota) {
    return (
      <SettingsSection
        title="메일 리포트"
        description="일일 업무 리포트를 이메일로 받아봅니다."
        icon="mail"
      >
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </SettingsSection>
    );
  }

  const quotaReached = quota.used >= quota.limit;

  const patch = async (p: Partial<MailSettings>, message: string) => {
    try {
      await updateMailSettings(p);
      toast.success(message);
    } catch (err) {
      toast.apiError(err);
    }
  };

  const onSendNow = async () => {
    setSending(true);
    try {
      await sendMailNow();
      toast.success("메일을 발송했습니다.");
    } catch (err) {
      // 당일 기록 0건(mail.empty_period)을 포함한 모든 실패 문구는 apiError가 담당한다 —
      // 코드 접미사는 Toast.apiError가 더는 붙이지 않으므로 여기서 분기할 이유가 없다.
      toast.apiError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <SettingsSection
      title="메일 리포트"
      description="일일 업무 리포트를 가입 이메일로 받아봅니다."
      icon="mail"
    >
      <SettingRow
        label="메일 수신"
        description="리포트·리마인더 메일 수신 여부를 설정합니다. 끄면 아래 항목도 함께 꺼집니다."
        control={
          <Switch
            checked={settings.receiveEnabled}
            onChange={(v) =>
              void patch(
                { receiveEnabled: v },
                v ? "메일 수신을 켰습니다." : "메일 수신을 껐습니다.",
              )
            }
            label="메일 수신"
          />
        }
      />

      {/* 하위 2종은 마스터가 꺼져도 감추지 않고 비활성으로 남긴다(위 주석 참조) */}
      <SettingRow
        label="일일 리포트"
        description="매일 정해진 시각에 일일 업무 리포트를 자동 발송합니다."
        control={
          <Switch
            checked={settings.dailyReportEnabled}
            disabled={!settings.receiveEnabled}
            onChange={(v) =>
              void patch(
                { dailyReportEnabled: v },
                v ? "일일 리포트를 켰습니다." : "일일 리포트를 껐습니다.",
              )
            }
            label="일일 리포트"
          />
        }
      />

      <SettingRow
        label="미기록 리마인더"
        description="기록하지 않은 슬롯이 남아 있으면 리마인더 메일을 보냅니다."
        control={
          <Switch
            checked={settings.reminderEnabled}
            disabled={!settings.receiveEnabled}
            onChange={(v) =>
              void patch(
                { reminderEnabled: v },
                v ? "미기록 리마인더를 켰습니다." : "미기록 리마인더를 껐습니다.",
              )
            }
            label="미기록 리마인더"
          />
        }
      />

      <div className="set-mail__send">
        <Button
          icon="send"
          loading={sending}
          disabled={!settings.receiveEnabled || quotaReached}
          onClick={() => void onSendNow()}
        >
          지금 보내기
        </Button>
        <span className="text-body-sm text-on-surface-variant">
          오늘 {quota.used}/{quota.limit}회
        </span>
        {quotaReached && (
          <span className="text-body-sm font-medium text-error">
            오늘 발송 한도에 도달했습니다. 내일 다시 시도해 주세요.
          </span>
        )}
        {!settings.receiveEnabled && (
          <span className="text-body-sm text-on-surface-variant">
            메일 수신을 켜면 발송할 수 있습니다.
          </span>
        )}
      </div>

      <div>
        <p className="text-body-md font-medium text-on-surface">최근 발송 이력</p>
        {logs.length === 0 ? (
          <p className="mt-2 text-body-sm text-on-surface-variant">
            발송 이력이 없습니다.
          </p>
        ) : (
          <ul className="set-mail__logs">
            {logs.slice(0, RECENT_COUNT).map((log) => (
              <li key={log.id} className="set-mail__log-row">
                {/* sent_on은 date다 — 시각 축이 없으므로 일자만 보여준다(제목 열은 폐기) */}
                <span className="set-mail__log-time">
                  {formatDateKo(log.sentOn)}
                </span>
                <span className="set-mail__log-recipient">{log.recipient}</span>
                <Badge variant="secondary">{MAIL_KIND_LABEL[log.kind]}</Badge>
                <Badge
                  variant={log.success ? "success" : "error"}
                  icon={log.success ? "check" : "close"}
                >
                  {log.success ? "성공" : "실패"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SettingsSection>
  );
}
