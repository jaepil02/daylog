// /api/admin/* 공통 응답 포맷 — 실패는 { code, message }로 정규화한다(15_admin.md 응답 포맷).
// 라우트 응답에 Supabase 원문 오류·키·내부 식별자를 그대로 싣지 않는다.

import { NextResponse } from "next/server";

export interface ApiErrorBody {
  code: string;
  message: string;
}

/** 정규화된 실패 응답 — 클라이언트 래퍼가 ApiError로 재구성한다 */
export function errorResponse(
  code: string,
  status: number,
  message: string,
): NextResponse {
  return NextResponse.json({ code, message } satisfies ApiErrorBody, {
    status,
  });
}

/** 성공 응답 — 생성 의미가 뚜렷한 초대는 201 */
export function okResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}
