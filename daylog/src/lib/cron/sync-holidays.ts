// 공휴일 동기화 — 크론 sync-holidays의 작업 로직(라우트에서 분리).
// (06_api/11_cron_jobs.md #3 · 05_database/11_calendar.md 배치 크론 개요)
//
// 당해 + 익년 공휴일을 holidays에 upsert(source = API). 익년까지 당겨 두어야 연말·연초
// 조회가 공백 없이 동작한다. holidays는 user_id 없는 전역 lookup이고 쓰기 정책 자체가 없어
// service role만 기록할 수 있다.
//
// 멱등: ON CONFLICT (holiday_date) DO UPDATE — **충돌 키가 날짜 단독**이다(PK가 holiday_date, 0080).
//   같은 날짜에 휴일이 둘이면(대체공휴일 + 선거일) 이름 하나만 남는다 — 분모 판정이 묻는 것은
//   "그날이 휴일인가"라는 날짜 존재 여부뿐이라 표시 정확도보다 판정 단순성을 택한 스키마 결정이다.
//   배치 안 중복은 **먼저 오는 것을 남긴다**(API 응답 순서 = 대표 휴일이 앞).
//   **삭제는 하지 않는다** — source = COMPANY(창립기념일)·MANUAL 행이 API 결과에 없다고
//   지워지면 안 된다. 다만 날짜가 겹치면 이 크론이 그 행을 source = API로 덮어쓴다(키가 날짜 단독).
//
// 원천 API:
//   1순위 = 공공데이터포털 특일정보(getRestDeInfo). HOLIDAY_API_KEY가 있을 때만 쓴다.
//   2순위 = Nager.Date 공개 엔드포인트(키 불요) — 자격 미발급 상태에서도 크론이 동작하도록
//           둔 폴백이다. 문서 정본(04_architecture/08_deployment_topology.md 132행)이
//           "공휴일 API 자격이 필요한 경우 서버 전용 변수로 추가한다"로 열어 둔 지점이며,
//           어느 경로든 결과는 같은 스키마(holidays 행)로 정규화된다.

import type { ServiceClient } from "./mailer";

export interface HolidayRow {
  holiday_date: string; // YYYY-MM-DD
  name: string;
}

export interface SyncHolidaysResult {
  /** API에서 받아 유일화한 행 수 = upsert에 보낸 전건 */
  synced: number;
  /** 기존에 없던 날짜 — 새로 생긴 공휴일 */
  inserted: number;
  /** 이미 있으나 내용이 달라 실제로 갱신된 행(이름 또는 source 변경) */
  updated: number;
  /** 이미 같은 내용이라 손대지 않은 행 */
  unchanged: number;
  /**
   * 실제 **변경분** 합계(inserted + updated).
   *
   * 예전에는 upsert의 `.select()` 반환 행 수를 그대로 실었는데, upsert는 값이 그대로여도
   * 충돌 행을 전부 돌려주므로 이 값이 늘 `synced`와 같았다 — "이번에 뭐가 바뀌었나"를
   * 전혀 분간할 수 없었다. 지금은 쓰기 전 스냅샷과 대조해 센다.
   */
  inserted_or_updated: number;
  year_range: string[];
  source: "PUBLIC_DATA_PORTAL" | "NAGER";
  date: string;
}

/** 충돌 키 — holidays PK와 같은 축이다(holiday_date 단독). */
const conflictKey = (h: HolidayRow) => h.holiday_date;

const FETCH_TIMEOUT_MS = 15_000;

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`공휴일 API 응답 ${res.status}`);
  return res.json();
}

/** 공공데이터포털 특일정보 — locdate(YYYYMMDD 숫자)·dateName·isHoliday('Y'). */
async function fetchFromPublicDataPortal(year: number, key: string): Promise<HolidayRow[]> {
  const url =
    "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo" +
    `?serviceKey=${encodeURIComponent(key)}&solYear=${year}&numOfRows=100&_type=json`;
  const json = (await fetchJson(url)) as {
    response?: { body?: { items?: { item?: unknown } } };
  };
  const raw = json.response?.body?.items?.item;
  // 단건이면 객체, 다건이면 배열, 0건이면 빈 문자열로 온다(API 특성).
  const items = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  const rows: HolidayRow[] = [];
  for (const it of items as { locdate?: number | string; dateName?: string; isHoliday?: string }[]) {
    if (it.isHoliday && it.isHoliday !== "Y") continue;
    const loc = String(it.locdate ?? "");
    if (!/^\d{8}$/.test(loc)) continue;
    const name = (it.dateName ?? "").trim();
    if (!name) continue;
    rows.push({
      holiday_date: `${loc.slice(0, 4)}-${loc.slice(4, 6)}-${loc.slice(6, 8)}`,
      name: name.slice(0, 50), // holidays_name_len_chk 1..50 — 원본이 길어도 upsert가 실패하면 안 된다
    });
  }
  return rows;
}

/** Nager.Date — date(YYYY-MM-DD)·localName. 키 불요 폴백. */
async function fetchFromNager(year: number): Promise<HolidayRow[]> {
  const json = (await fetchJson(
    `https://date.nager.at/api/v3/PublicHolidays/${year}/KR`,
  )) as { date?: string; localName?: string; name?: string }[];
  if (!Array.isArray(json)) throw new Error("공휴일 API 응답 형식이 예상과 다릅니다.");
  return json
    .filter((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.date ?? ""))
    .map((h) => ({
      holiday_date: h.date as string,
      name: (h.localName || h.name || "공휴일").trim().slice(0, 50),
    }));
}

export async function syncHolidays(
  service: ServiceClient,
  opts: { dry?: boolean } = {},
): Promise<SyncHolidaysResult> {
  // 대상 연도는 서버 시각이 아니라 KST 기준으로 정한다(±59분 창·UTC 스케줄 때문에
  // 연말에 서버 UTC 연도와 KST 연도가 갈린다).
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const thisYear = kstNow.getUTCFullYear();
  const years = [thisYear, thisYear + 1];

  const apiKey = process.env.HOLIDAY_API_KEY?.trim();
  const source: SyncHolidaysResult["source"] = apiKey ? "PUBLIC_DATA_PORTAL" : "NAGER";

  const all: HolidayRow[] = [];
  for (const year of years) {
    const rows = apiKey
      ? await fetchFromPublicDataPortal(year, apiKey)
      : await fetchFromNager(year);
    all.push(...rows);
  }

  // 같은 날짜가 중복으로 오면 upsert가 "ON CONFLICT DO UPDATE command cannot affect
  // row a second time"(21000)로 실패한다 — 배치 안에서 먼저 유일화한다.
  // **먼저 온 것을 남긴다**: Map.set은 나중 값이 이기므로 이미 있는 키는 건너뛴다.
  const dedupedMap = new Map<string, HolidayRow>();
  for (const h of all) {
    if (!dedupedMap.has(conflictKey(h))) dedupedMap.set(conflictKey(h), h);
  }
  const deduped = [...dedupedMap.values()];

  const result: SyncHolidaysResult = {
    synced: deduped.length,
    inserted: 0,
    updated: 0,
    unchanged: 0,
    inserted_or_updated: 0,
    year_range: years.map(String),
    source,
    date: kstNow.toISOString().slice(0, 10),
  };
  if (deduped.length === 0) return result;

  // 쓰기 전 스냅샷 — 이번 실행이 실제로 무엇을 바꾸는지 세기 위한 대조군이다.
  // 대상 연도 2년치라 수십 행 수준이고, 크론은 주 1회라 왕복 1회 추가는 무시할 만하다.
  // dry=1일 때도 조회한다 — "지금 돌리면 몇 건 바뀌는지"를 미리 보는 것이 dry의 쓸모다.
  const { data: existingRows, error: readError } = await service
    .from("holidays")
    .select("holiday_date, name, source")
    .gte("holiday_date", `${years[0]}-01-01`)
    .lte("holiday_date", `${years[years.length - 1]}-12-31`);
  if (readError) {
    throw new Error(`holidays 조회 실패: ${readError.message}`);
  }

  const existing = new Map(
    (existingRows ?? []).map((r) => [
      r.holiday_date,
      { name: r.name, source: r.source },
    ]),
  );

  for (const h of deduped) {
    const prev = existing.get(conflictKey(h));
    if (prev === undefined) result.inserted++;
    // 키가 날짜 단독이라 upsert는 name도 함께 덮어쓴다 — 이름 변경도 실질 변경이다
    else if (prev.source !== "API" || prev.name !== h.name) result.updated++;
    else result.unchanged++;
  }
  result.inserted_or_updated = result.inserted + result.updated;

  if (opts.dry) return result;

  const { error } = await service
    .from("holidays")
    .upsert(
      deduped.map((h) => ({ ...h, source: "API" as const })),
      { onConflict: "holiday_date" },
    );
  if (error) throw new Error(`holidays upsert 실패: ${error.message}`);
  return result;
}
