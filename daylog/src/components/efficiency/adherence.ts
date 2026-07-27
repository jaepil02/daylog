// 공수 정확도(estimate_rate) 드릴다운 행 모델 (F-EFF-09)
//
// **왜 클라이언트가 행을 조립하는가**: calc_efficiency는 성분값(estimate_rate)만 반환하고
// 태스크별 내역은 반환하지 않는다. 전용 RPC를 신설하는 것은 이 웨이브 범위(화면 계층) 밖이라
// 이미 있는 두 조회를 합쳐 **근거 표**를 만든다 — tasks(제한 시간·난이도·완료 시각)와
// stats_task_minutes(실투입).
//
// **재합산 금지 계약과의 관계**: 여기서 만드는 것은 "왜 이 점수인지"를 설명하는 행별 표시값이다.
// 행의 taskScore를 난이도 가중 평균해 estimate_rate를 만들지 않는다 — 화면이 내는 공수 정확도
// 수치와 총점은 언제나 서버 반환값(합계 행)이다. 표는 그 값의 내역이지 출처가 아니다.
//
// **모집단 정의는 DB(private.calc_efficiency_core)를 그대로 따른다**
// (docs/02_features/08_efficiency.md "공수 정확도" 블록):
//   기간 내 완료(completed_at ∈ [from, to] 사용자 시간대) · estimated_minutes NOT NULL · 실투입 > 0.
//   실투입은 **태스크 전 기간** 연결 기록이다 — 기간으로 자르면 조회 구간을 걸쳐 진행된
//   태스크의 투입이 잘려 r = 제한/실투입이 부풀고 공수 정확도가 과대평가된다.
//   그래서 호출부는 stats_task_minutes를 **기간 인자 없이** 부른 결과를 넘긴다.
//   (기간 내 투입을 쓰는 축은 공수 소화율(throughput_rate)이며 그쪽은 서버 성분값만 표시한다.)
//
// **산식 v5 — 실투입은 배분 투입 분이다**: 코어가 r의 분모로 쓰는 값이 "연결 슬롯 수 × 30"에서
//   "Σ(30 × 그 항목의 생산성 가중치 ÷ 슬롯 내 가중치 합)"으로 바뀌었다. 표가 원시 투입으로 r을
//   만들면 서버 성분과 재구성되지 않아 근거 구실을 못 하므로 여기서도 배분 축(allocatedMinutes)을
//   쓴다. 원시 투입(rawMinutes)은 오독 방지를 위해 행에 함께 실어 표에서 나란히 보인다.

import { utcToLocalSlot } from "@/lib/data/mappers";
import type { Task, TaskDifficulty, TaskMinutes } from "@/lib/types";

export interface AdherenceRow {
  taskId: string;
  title: string;
  /** 제한 시간(분) — estimated_minutes. 모집단 조건상 항상 non-null */
  estimatedMinutes: number;
  /** 실투입(분) — **배분 투입 분**(전 기간). 코어가 r의 분모로 쓰는 값과 같은 축이다 */
  actualMinutes: number;
  /** 원시 투입(분) — 연결 슬롯 수 × 30. 표시·대조용이며 점수 산출에 쓰지 않는다 */
  rawMinutes: number;
  difficulty: TaskDifficulty;
  /** 준수율 r = 제한 시간 ÷ 배분 실투입 */
  ratio: number;
  /** 난이도 상한 cap = 1 + 0.1 × 난이도 */
  cap: number;
  /** task_score = clamp(r, 0, cap) — 상한에 걸렸는지는 capped로 구분한다 */
  taskScore: number;
  capped: boolean;
}

export function buildAdherenceRows(
  tasks: Task[],
  taskMinutes: TaskMinutes[],
  ownerId: string,
  from: string,
  to: string,
  timezone: string,
): AdherenceRow[] {
  const minutesById = new Map(
    taskMinutes.map((m) => [
      m.taskId,
      { allocated: m.allocatedMinutes, raw: m.minutes },
    ]),
  );

  const rows: AdherenceRow[] = [];
  for (const task of tasks) {
    // useTasks는 리더에게 **리딩 팀 태스크까지** 반환한다(tasks_select의 팀 축).
    // 담당자로 좁히지 않으면 리더 본인 드릴다운에 팀원 태스크가 섞인다 —
    // stats_task_minutes가 auth.uid() 고정이라 실투입 0으로 걸러지긴 하지만,
    // 그 우연에 기대지 않고 모집단 정의(tasks.user_id = target)를 그대로 건다.
    if (task.userId !== ownerId) continue;
    if (task.status !== "DONE") continue;
    if (task.completedAt === null) continue;
    if (task.estimatedMinutes === null) continue;

    // 완료 시각은 UTC 타임스탬프다 — 사용자 시간대 일자로 환산해야 DB의 경계 판정과 일치한다
    const completedOn = utcToLocalSlot(task.completedAt, timezone).slice(0, 10);
    if (completedOn < from || completedOn > to) continue;

    const found = minutesById.get(task.id);
    const actualMinutes = found?.allocated ?? 0;
    const rawMinutes = found?.raw ?? 0;
    // 실투입 0은 r의 분모가 0이라 모집단에서 빠진다(DB 모집단 조건 actual_min > 0과 동일)
    if (actualMinutes <= 0) continue;

    const ratio = task.estimatedMinutes / actualMinutes;
    const cap = 1 + 0.1 * task.difficulty;
    rows.push({
      taskId: task.id,
      title: task.title,
      estimatedMinutes: task.estimatedMinutes,
      actualMinutes,
      rawMinutes,
      difficulty: task.difficulty,
      ratio,
      cap,
      taskScore: Math.min(ratio, cap),
      capped: ratio > cap,
    });
  }

  // 점수가 낮은(=초과한) 태스크가 위로 오게 둔다 — "왜 깎였는지"를 먼저 보여 준다
  return rows.sort(
    (a, b) => a.taskScore - b.taskScore || a.title.localeCompare(b.title, "ko"),
  );
}
