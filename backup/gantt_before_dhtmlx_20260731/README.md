# 간트차트 백업 — DHTMLX 전환 직전 상태 (2026-07-31)

칸반보드 허브의 간트 탭을 DHTMLX Gantt v10으로 교체하기 **직전**의 자체 구현 스냅샷이다.
기준 커밋: `6827a0b` (develop), 작업 트리 기준 무변경 상태에서 복사했다.

## 원본 경로 대응

| 백업 파일 | 원본 경로 |
| --- | --- |
| `components/board/gantt/GanttView.tsx` | `daylog/src/components/board/gantt/GanttView.tsx` |
| `components/board/gantt/GanttGrid.tsx` | `daylog/src/components/board/gantt/GanttGrid.tsx` |
| `components/board/gantt/GanttRow.tsx` | `daylog/src/components/board/gantt/GanttRow.tsx` |
| `components/board/gantt/GanttBar.tsx` | `daylog/src/components/board/gantt/GanttBar.tsx` |
| `components/board/gantt/GanttHeader.tsx` | `daylog/src/components/board/gantt/GanttHeader.tsx` |
| `components/board/gantt/GanttTodayLine.tsx` | `daylog/src/components/board/gantt/GanttTodayLine.tsx` |
| `components/board/gantt/GanttToolbar.tsx` | `daylog/src/components/board/gantt/GanttToolbar.tsx` |
| `components/board/gantt/gantt-geometry.ts` | `daylog/src/components/board/gantt/gantt-geometry.ts` |
| `components/board/gantt/GanttView.css` | `daylog/src/components/board/gantt/GanttView.css` |
| `lib/data/gantt.ts` | `daylog/src/lib/data/gantt.ts` |
| `app/gantt-page.tsx` | `daylog/src/app/(app)/board/(views)/gantt/page.tsx` |

## 되돌리는 법

```bash
cd /Users/jaepil/project/daylog
cp backup/gantt_before_dhtmlx_20260731/components/board/gantt/* daylog/src/components/board/gantt/
cp backup/gantt_before_dhtmlx_20260731/lib/data/gantt.ts        daylog/src/lib/data/gantt.ts
cp backup/gantt_before_dhtmlx_20260731/app/gantt-page.tsx       "daylog/src/app/(app)/board/(views)/gantt/page.tsx"
# 전환 과정에서 새로 생긴 파일은 지운다
rm -f daylog/src/components/board/gantt/{DhtmlxGantt.tsx,gantt-adapter.ts,gantt-setup.ts,gantt-locale.ts}
```

되돌릴 때 함께 확인할 것 — 전환 과정에서 이 폴더 밖도 건드린다:

- `daylog/package.json` · `daylog/.npmrc` — `@dhx/trial-gantt` 의존성과 사설 레지스트리 설정
- `daylog/src/lib/data/keys.ts` — `qk.taskLinks` 추가
- `daylog/src/lib/data/taskLinks.ts` · `daylog/src/lib/data/mutations/taskLinks.ts` — 신규
- `daylog/src/lib/realtime/teamTasks.ts` — `task_links` 구독 추가
- `daylog/src/lib/types.ts` · `daylog/src/lib/data/mappers.ts` — `TaskLink` 타입·매퍼
- `db_migration/0680_task_links.sql` — 링크 테이블 신설(DB는 별도 롤백 필요)

## DB 롤백

```sql
drop table if exists public.task_links cascade;
drop function if exists public.task_links_guard();
drop type if exists public.task_link_type;
```
