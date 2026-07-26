// POST /api/auth/login — 로그인(서버 경유). 비밀번호 검증을 서버에서 수행한다.
// (docs/06_api/03_auth.md · F-AUTH-02 · REQ-AUTH-03·10·15)
//
// **왜 서버 경유인가**: 클라이언트가 GoTrue(/auth/v1/token)를 직접 호출하면 실패 응답 바디가
// 사유별로 갈린다 — 오답 계정은 {code:"invalid_credentials"}, 비활성(ban) 계정은
// {code:"user_banned"}. UI 문구·HTTP 상태가 같아도 **네트워크 응답 바디가 갈려** 관찰자가
// "정지된 유효 계정"을 식별할 수 있다(계정 열거). 검증을 서버로 옮기면 GoTrue 원 응답은
// 서버-Supabase 사이에만 존재하고, 브라우저 네트워크에는 정규화된 단일 응답만 노출된다.
//
// 성공: 서버 클라이언트가 세션 쿠키를 Set-Cookie로 심고 { ok:true, onboarded } 만 반환한다.
// 실패: 사유(오답·미존재·비활성 ban) 무관하게 401 { code:"auth.invalid_credentials" } 단일 응답으로
//       흡수한다(분기 없음 — 네트워크 레벨 계정 열거 방지).

export const runtime = "nodejs";

import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * 로그인 실패 단일 응답 — 사유를 구분하지 않는다(이메일/계정 상태 열거 방지, 네트워크 레벨 포함).
 * GoTrue의 user_banned·invalid_credentials·기타 오류를 전부 이 응답으로 흡수한다.
 */
function invalidCredentials(): NextResponse {
  return NextResponse.json(
    {
      code: "auth.invalid_credentials",
      message: "이메일 또는 비밀번호가 올바르지 않습니다.",
    },
    { status: 401 },
  );
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return invalidCredentials();
  }

  // 정규화는 서버가 최종 책임진다(클라이언트 우회로 원문이 들어와도 동일 처리).
  const email = String(body.email ?? "")
    .trim()
    .toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) return invalidCredentials();

  // 세션(쿠키) 클라이언트 — 성공 시 signInWithPassword가 세션 쿠키를 응답에 심는다(@supabase/ssr).
  // service role은 쓰지 않는다(로그인은 anon 세션 검증으로 충분).
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  // 오답·미존재·비활성 ban(user_banned) 전부 단일 실패로 흡수한다(분기 없음).
  if (error || !data.user) {
    return invalidCredentials();
  }

  // 성공 — 최초 확인(/onboarding) 완료 여부만 판정해 돌려준다(방금 수립된 세션 JWT로 본인 행 조회).
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", data.user.id)
    .maybeSingle();

  return NextResponse.json({
    ok: true,
    onboarded: Boolean(profile?.onboarded_at),
  });
}
