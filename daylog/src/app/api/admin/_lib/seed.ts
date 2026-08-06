// 발급 시 계정 원자 시드(F-ONB-03 · REQ-ONB-05) — 네 건을 멱등 upsert로 만든다.
//   profiles · team_members · notification_settings · mail_settings
// team_members만 **조건부**다 — 팀 미지정 발급(관리자 계정, 2026-08-06 D-32)에서는 건너뛴다.
//   기존 호출부(팀장·팀원 발급 · 재발송)는 teamId·role을 계속 넘기므로 동작이 그대로다.
// **카테고리는 시드하지 않는다** — categories가 전사 공용 단일 세트(user_id 컬럼 없음)로 바뀌면서
//   사용자별로 만들 대상이 사라졌다(0030_categories.sql). 전역 기본 세트는 0900_seed_global이 넣고
//   complete_onboarding(0500)도 카테고리를 만들지 않는다(F-ONB-01 — 온보딩에 카테고리 선택 단계 없음).
// onboarded_at은 여기서 설정하지 않는다 — 최초 로그인 초기 확인(complete_onboarding)이 남았다.
// 부분 실패는 throw로 알리고, 호출 라우트가 방금 만든 auth 사용자를 보상 삭제한다
// (Auth 사용자 생성은 Postgres 트랜잭션 밖이라 롤백 대신 보상 삭제를 쓴다 — 15_admin.md).
//
// service role로 실행하므로 RLS를 우회한다. 트리거는 그대로 발화한다:
//   · team_members_role_guard — role='ADMIN' 봉인(여기선 LEADER·MEMBER만 받으므로 무관)
//   · profiles_admin_guard — BEFORE UPDATE OF is_admin에만 발화(여기선 INSERT라 무관)

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

/** 발급 기본값 — 최초 로그인 초기 확인에서 사용자가 확인·조정한다 */
const DEFAULT_TIMEZONE = "Asia/Seoul";
const DEFAULT_WORK_START = "09:00";
const DEFAULT_WORK_END = "18:00";

export interface SeedInput {
  userId: string;
  email: string;
  displayName: string;
  /**
   * 배정 팀. **생략 가능**하다(2026-08-06 D-32 — 관리자 계정 발급) —
   * is_admin의 권한 범위는 전역이라 팀에 속하지 않아도 성립하며, 실제로 기존 admin 계정도
   * team_members 행이 없다(0840 주석: "조직 축에서 전역이며 팀에 소속되지 않아도 된다").
   * teamId·role 중 하나라도 없으면 team_members 시드를 **건너뛴다**.
   */
  teamId?: string | null;
  /** 팀 역할 — team_members.role은 LEADER·MEMBER만 받는다(ADMIN은 0880에서 봉인) */
  role?: "LEADER" | "MEMBER" | null;
  /** 전역 admin 부여(profiles.is_admin) — 발급 폼에서 지정 가능(15_admin.md, 2026-07-26 확정) */
  isAdmin?: boolean;
}

export async function seedInvitedAccount(
  admin: SupabaseClient<Database>,
  input: SeedInput,
): Promise<void> {
  // 1) profiles — is_admin은 발급 입력을 따른다(INSERT라 profiles_admin_guard 미발화).
  //    멱등(ON CONFLICT DO NOTHING)이라 재발급이 안전하다.
  const { error: pErr } = await admin.from("profiles").upsert(
    {
      id: input.userId,
      display_name: input.displayName,
      email: input.email,
      timezone: DEFAULT_TIMEZONE,
      work_start: DEFAULT_WORK_START,
      work_end: DEFAULT_WORK_END,
      is_admin: input.isAdmin ?? false,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (pErr) throw pErr;

  // 2) team_members — 지정 팀·역할(LEADER·MEMBER). (team_id, user_id) 기준 멱등.
  //    팀 미지정 발급(관리자 계정)은 이 단계를 건너뛴다. 빈 문자열도 "없음"으로 다룬다 —
  //    호출부가 String(body.teamId ?? "")로 정규화하는 관례가 있어 ""가 흘러들 수 있고,
  //    그대로 넣으면 FK 위반(uuid 파싱 실패)으로 발급 전체가 실패한다.
  if (input.teamId && input.role) {
    const { error: tErr } = await admin.from("team_members").upsert(
      { team_id: input.teamId, user_id: input.userId, role: input.role },
      { onConflict: "team_id,user_id", ignoreDuplicates: true },
    );
    if (tErr) throw tErr;
  }

  // 3) notification_settings — 기본 행
  const { error: nErr } = await admin
    .from("notification_settings")
    .upsert({ user_id: input.userId }, {
      onConflict: "user_id",
      ignoreDuplicates: true,
    });
  if (nErr) throw nErr;

  // 4) mail_settings — 수신 마스터만 opt-in, 정기 발송 2종은 사용자가 켠다(0010:102~104).
  const { error: mErr } = await admin.from("mail_settings").upsert(
    {
      user_id: input.userId,
      receive_enabled: true,
      daily_report_enabled: false,
      reminder_enabled: false,
    },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
  if (mErr) throw mErr;
}
