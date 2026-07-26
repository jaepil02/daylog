"use client";

// 비보호 라우트 보조 가드 — 최종 라우팅 가드는 proxy(서버, fail-closed)가 담당한다.
// 여기서는 Supabase 세션 기준으로 인증 사용자를 적정 위치로 보조 리다이렉트하고,
// 화면 표시 가능 여부(ready)만 돌려준다.
// guest: /login — 인증 사용자는 온보딩 여부에 따라 이동 (F-AUTH-04). (/·/signup은 제거됐고
//   /invite는 세션 수립을 스스로 관리하므로 이 가드를 쓰지 않는다.)
// pending-onboarding: /onboarding — 미인증은 /login, 온보딩 완료자는 /dashboard (F-ONB-02)

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** 오픈 리다이렉트 방지 — 내부 절대 경로만 허용 */
export function safeInternalPath(path?: string | null): string | null {
  if (!path) return null;
  return path.startsWith("/") && !path.startsWith("//") ? path : null;
}

export function useAuthGuard(
  kind: "guest" | "pending-onboarding",
  redirectTo?: string,
) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active) return;

      let onboarded = false;
      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("onboarded_at")
          .eq("id", user.id)
          .maybeSingle();
        if (!active) return;
        onboarded = Boolean(profile?.onboarded_at);
      }

      let target: string | null = null;
      if (kind === "guest") {
        if (user) {
          target = onboarded
            ? (safeInternalPath(redirectTo) ?? "/dashboard")
            : "/onboarding";
        }
      } else if (!user) {
        target = "/login";
      } else if (onboarded) {
        target = "/dashboard";
      }

      if (target) router.replace(target);
      else setReady(true);
    })();

    return () => {
      active = false;
    };
  }, [kind, redirectTo, router]);

  return {
    /** 리다이렉트 대상이 아니어서 화면을 표시해도 되는 상태 */
    ready,
    mounted: ready,
  };
}
