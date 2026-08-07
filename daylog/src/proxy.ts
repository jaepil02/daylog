// Next 16 Proxy(구 middleware) — Supabase 세션 갱신 + fail-closed 라우트 가드.
// (docs/04_architecture/02_authn_session.md · 03_rls_owner_isolation.md · 07_screen/01_standards.md §1)
//  - 공개 경로 4종: '/login', '/invite', '/forgot-password', '/reset-password'
//    (2026-07-23 B2B 전환 — 랜딩/·회원가입/signup 제거)
//  - 제거 경로('/', '/signup'): 미인증 → /login · 인증 → /dashboard (경로 자체는 리다이렉트로 흡수)
//  - 미인증 보호 경로 → /login?redirectTo=  · 미온보딩 → /onboarding · 완료자 공개/온보딩 → /dashboard
//  - 역할 라우트: /team(리더·admin) · /timesheet·/admin·/admin/*(admin·sys_admin) ·
//    **/admin/managers(sys_admin 전용 — admin은 불통과)** → 비권한자 /dashboard
//
// **하이브리드 admin(ADR-25 · F-AUTH-12)**: admin 판정은 profiles.is_admin 단일 정본이다
// (team_members.role='ADMIN'은 0880에서 봉인됐다). LEADER 게이트는 team_members.role='LEADER'
// 또는 is_admin=true(admin ⊃ leader)로 통과한다.
//
// **최종 강제는 RLS다** — 이 가드는 UX 보조(잘못 들어간 사용자를 빈 화면 대신 대시보드로
// 되돌리는 용도)이며 신뢰 경계가 아니다. 가드를 우회해 도달해도 데이터는 RLS가 막는다
// (docs/07_screen/01_standards.md §1-3).

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/supabase/types";

/** 공개 경로 — 미인증도 진입 가능(F-AUTH-13 · REQ-AUTH-18) */
const PUBLIC_PATHS = new Set([
  "/login",
  "/invite",
  // 비밀번호 재설정 2종(F-AUTH-05 · AUTH-FORGOT · AUTH-RESET)
  "/forgot-password",
  "/reset-password",
]);

/**
 * 공개 경로 중 **인증 상태에서도 머물러야 하는** 경로.
 * 복구 링크는 클릭 시점에 세션을 만든 뒤 새 비밀번호를 받는다 — 인증됐다는 이유로
 * /dashboard로 되돌리면 재설정 화면에 도달할 수 없어 F-AUTH-05가 성립하지 않는다.
 * /forgot-password도 인증·미인증 모두 허용한다(AUTH-FORGOT 접근권한 명세).
 * /invite도 같다 — 초대 링크 토큰이 세션을 먼저 만든 뒤 비밀번호를 설정하는 화면이라,
 * 미온보딩 세션을 /onboarding으로 튕기면 비밀번호 설정을 건너뛴다(2026-07-27).
 * 온보딩 완료자의 /invite 진입은 화면 스스로 /dashboard로 되돌린다(InviteAccept).
 */
const AUTHED_PUBLIC_PATHS = new Set([
  "/reset-password",
  "/forgot-password",
  "/invite",
]);
/** 제거된 경로 — 랜딩·회원가입. 진입 시 인증 상태에 따라 리다이렉트로 흡수(404 방지) */
const REMOVED_PATHS = new Set(["/", "/signup"]);

/**
 * 역할 조회가 필요한 경로만 판별한다 — 나머지 요청에는 추가 왕복을 만들지 않는다.
 *
 * **SYS_ADMIN 게이트(2026-08-06 D-32 · 0860 개정)**: `/admin/managers`(관리자 계정 발급·목록)는
 * **sys_admin 전용**이다. 0860으로 sys_admin이 admin의 상위 집합이 됐지만 이 경로는 그 포함관계의
 * **예외**다 — admin 계정 관리는 sys_admin만 할 수 있어야 하므로, ADMIN 게이트에 남겨 두면
 * 통과해선 안 될 admin이 들어온다. 그래서 **일반 `/admin/` 규칙보다 먼저** 판정한다
 * (순서가 규칙이다 — 아래 분기는 첫 일치에서 끝난다).
 *
 * 기존 경로의 판정은 그대로다: `/admin/users`·`/timesheet`·그 밖의 `/admin/*`은 종전대로 ADMIN,
 * `/team*`은 LEADER다.
 */
function roleGateOf(pathname: string): "LEADER" | "ADMIN" | "SYS_ADMIN" | null {
  if (
    pathname === "/admin/managers" ||
    pathname.startsWith("/admin/managers/")
  ) {
    return "SYS_ADMIN";
  }
  if (
    pathname === "/timesheet" ||
    pathname.startsWith("/timesheet/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  ) {
    return "ADMIN";
  }
  if (pathname === "/team" || pathname.startsWith("/team/")) return "LEADER";
  return null;
}

function redirectWithCookies(
  request: NextRequest,
  carry: NextResponse,
  pathname: string,
  search = "",
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search;
  const redirect = NextResponse.redirect(url);
  // 세션 갱신 쿠키를 리다이렉트 응답으로 이월(유실 방지)
  carry.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  if (!user) {
    // Supabase 메일 링크의 Site URL 폴백 복구 — redirect_to가 Auth 허용 목록에 없으면
    // GoTrue는 인증 파라미터(code·token_hash·error)를 **Site URL(루트)** 로 보낸다.
    // 그대로 두면 루트 흡수 규칙이 /login으로 보내며 파라미터가 유실돼 초대·복구가
    // 막다른 길이 된다(2026-07-27 프로덕션 실측). 파라미터를 보존해 전용 화면으로 넘긴다.
    // 정본은 대시보드 Redirect URLs 등록이며 이 분기는 오설정 안전망이다.
    if (REMOVED_PATHS.has(pathname) || pathname === "/login") {
      const q = request.nextUrl.searchParams;
      const authLanding = q.has("token_hash")
        ? q.get("type") === "recovery"
          ? "/reset-password"
          : "/invite"
        : q.has("code") || q.has("error_code") || q.has("error")
          ? "/invite"
          : null;
      if (authLanding) {
        return redirectWithCookies(
          request,
          response,
          authLanding,
          request.nextUrl.search,
        );
      }
    }
    if (PUBLIC_PATHS.has(pathname)) return response;
    // 제거 경로는 redirectTo 없이 로그인으로 흡수(가입/랜딩 북마크가 로그인 후 막다른 길로
    // 되돌아오지 않게 한다). 그 외 보호 경로는 원 경로를 보존한다(F-AUTH-04).
    const search = REMOVED_PATHS.has(pathname)
      ? ""
      : `?redirectTo=${encodeURIComponent(pathname)}`;
    return redirectWithCookies(request, response, "/login", search);
  }

  // 인증됨 — 온보딩 여부 + 권한 두 축을 한 번에 조회(RLS로 본인 프로필만, 행 없음=미완료).
  // is_sys_admin을 같은 select에 얹는다 — 별도 조회를 만들면 SYS_ADMIN 게이트 경로에서만
  // 왕복이 하나 더 생기는데, 이미 이 행을 읽고 있으므로 컬럼 하나를 더 받는 편이 싸다.
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at, is_admin, is_sys_admin")
    .eq("id", user.id)
    .maybeSingle();
  const onboarded = Boolean(profile?.onboarded_at);
  const isSysAdmin = Boolean(profile?.is_sys_admin);
  // **sys_admin ⊃ admin**(2026-08-06 · db_migration/0860) — sys_admin은 admin 권한을 전부
  // 포함하므로 ADMIN 게이트를 통과한다. DB의 private.is_admin()이 같은 식이라 여기만 좁게 두면
  // 데이터는 열려 있는데 라우트가 막히는 어긋남이 생긴다.
  const isAdmin = Boolean(profile?.is_admin) || isSysAdmin;

  if (!onboarded) {
    // 재설정 화면은 미온보딩 상태에서도 통과시킨다 — 초대 수락 전 사용자가 복구 링크로 들어오면
    // 온보딩으로 돌려보내지는 순간 비밀번호를 바꿀 방법이 사라진다.
    if (pathname !== "/onboarding" && !AUTHED_PUBLIC_PATHS.has(pathname)) {
      return redirectWithCookies(request, response, "/onboarding");
    }
    return response;
  }

  // 온보딩 완료자가 공개/제거/온보딩 경로 → 대시보드(재설정 화면은 예외로 통과시킨다)
  if (
    (PUBLIC_PATHS.has(pathname) && !AUTHED_PUBLIC_PATHS.has(pathname)) ||
    REMOVED_PATHS.has(pathname) ||
    pathname === "/onboarding"
  ) {
    return redirectWithCookies(request, response, "/dashboard");
  }

  // 역할 가드 — 해당 경로에서만 판정한다.
  // admin 판정(isAdmin)은 위에서 is_admin OR is_sys_admin으로 확정됐고, admin은
  // **LEADER·ADMIN 게이트를** 모두 통과한다. SYS_ADMIN 게이트만 그 포함 관계 밖이다 —
  // 계층상 admin을 발급하는 것은 admin의 일이 아니기 때문이다(D-32 · 0860).
  const gate = roleGateOf(pathname);
  if (gate === "SYS_ADMIN") {
    if (!isSysAdmin) {
      return redirectWithCookies(request, response, "/dashboard");
    }
    return response;
  }
  if (gate && !isAdmin) {
    if (gate === "ADMIN") {
      // admin이 아니면 admin 전용 라우트는 불통과
      return redirectWithCookies(request, response, "/dashboard");
    }
    // LEADER 게이트 — team_members.role='LEADER' 보유 시에만 통과(1회 조회)
    const { data: memberships } = await supabase
      .from("team_members")
      .select("role")
      .eq("user_id", user.id);
    const isLeader = (memberships ?? []).some((m) => m.role === "LEADER");
    // 조회 실패·팀 미배정 모두 불통과로 떨어진다(fail-closed)
    if (!isLeader) {
      return redirectWithCookies(request, response, "/dashboard");
    }
  }

  return response;
}

export const config = {
  matcher: [
    // api·정적·이미지·서비스워커 제외 전 경로
    //
    // **sw.js를 반드시 뺀다**(2026-08-07): 서비스 워커는 브라우저가 세션 쿠키 없이도 받아야
    // 하는 파일이라 인증 게이트에 걸리면 307로 /login에 튕기고, 그러면 등록 자체가 실패해
    // Web Push가 통째로 동작하지 않는다(실측 — 추가 전 /sw.js가 307이었다).
    "/((?!api|_next/static|_next/image|favicon.ico|sw\\.js|.*\\.(?:png|svg|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
