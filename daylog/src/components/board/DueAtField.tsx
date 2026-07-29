"use client";

// 마감 날짜+시 공용 입력 — 날짜 TextField + 시(0~23) Select 한 줄 조합.
//
// 효율 v6(제한시간 폐지)로 마감이 tasks.due_at timestamptz(정시 단위)가 되면서 날짜만으로는
// 값을 못 채운다 — 날짜+시 두 입력을 한 필드처럼 묶어 폼 그리드의 한 칸에 배치한다
// (TaskCreateDialog·TaskDetailView가 이 계약으로 쓴다. WbsRow는 비제어 입력 관례가 달라
// 이 컴포넌트를 쓰지 않고 자체 raw input/select로 같은 규칙을 재현한다).
//
// 날짜를 지우면 시는 의미가 없어진다(dueAt 통째로 null) — 시 셀렉트를 비활성화해
// "지금 골라도 반영 안 됨"을 보여준다. 값이 없다가 날짜를 처음 고르는 순간의 기본 시는
// 호출부가 DEFAULT_DUE_HOUR(lib/time, 18시)를 넘겨야 한다.

import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

export interface DueAtFieldProps {
  label?: string;
  /** YYYY-MM-DD — 빈 문자열이면 미설정(dueAt=null) */
  date: string;
  /** 0~23. date가 빈 문자열이면 화면엔 표시만 되고 비활성이라 값은 커밋되지 않는다 */
  hour: number;
  onDateChange: (date: string) => void;
  onHourChange: (hour: number) => void;
  /** 날짜 입력이 포커스를 잃는 시점 — blur 커밋 계약(TaskDetailView 등)을 쓰는 호출부만 넘긴다 */
  onDateBlur?: () => void;
  supportingText?: string;
  className?: string;
}

/** 폼 그리드의 한 칸을 차지하는 한 줄 조합 — 안에서 날짜:시가 나란히 놓인다 */
export function DueAtField({
  label = "마감일",
  date,
  hour,
  onDateChange,
  onHourChange,
  onDateBlur,
  supportingText,
  className,
}: DueAtFieldProps) {
  return (
    <div className={cn("flex items-start gap-2", className)}>
      <TextField
        label={label}
        type="date"
        className="min-w-0 flex-1"
        value={date}
        supportingText={supportingText}
        onChange={(e) => onDateChange(e.target.value)}
        onBlur={onDateBlur}
      />
      <Select
        label="시"
        className="w-24 shrink-0"
        value={hour}
        disabled={!date}
        onChange={(e) => onHourChange(Number(e.target.value))}
      >
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}시
          </option>
        ))}
      </Select>
    </div>
  );
}
