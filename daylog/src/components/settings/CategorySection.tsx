"use client";

// F-SET-02·03·08 — 카테고리 목록(순서 변경·이름/색/생산성 가중치 편집·보관) + 인라인 추가.
// 순서 변경은 위/아래 화살표, 보관은 확인 다이얼로그를 거친다.
//
// **생산성 가중치(F-SET-08)**: 0~1 값이며 효율의 업무 집중 비중 산출 입력이다(REQ-SET-11).
// 슬롯마다 그 슬롯 항목들의 가중치를 평균해 슬롯 균등 평균한 값이 성분이 되고, 공수 2성분의
// 배분 투입 분도 이 비율을 따른다. 전 카테고리가 같은 값이면 성분이 상수가 되어 변별력이
// 없으므로 섹션 설명에 그 사실을 적는다 — 화면이 안내하지 않으면 "기본값 1.00 그대로"가
// 의도된 설정인지 방치인지 구분되지 않는다.

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import {
  archiveCategory,
  createCategory,
  reorderCategories,
  updateCategory,
} from "@/lib/data/mutations/settings";
import { useCategories } from "@/lib/data/queries";
import type { Category } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";
import "./CategorySection.css";

/**
 * 가중치 표시 형식 — productivity_weight는 numeric(3,2)라 소수 2자리가 저장 단위다.
 * 표시와 저장 자리를 맞춰야 "1을 넣었는데 1.00으로 보인다" 같은 어긋남이 생기지 않는다.
 */
function formatWeight(value: number): string {
  return value.toFixed(2);
}

/** 새 카테고리 기본 색 팔레트 — 추가할 때마다 순환 */
const PALETTE = [
  "#4A5AB9",
  "#1B873F",
  "#A05A00",
  "#75546F",
  "#00696D",
  "#8C4A60",
  "#5A5D72",
  "#B3261E",
];

export function CategorySection() {
  const categories = useCategories();
  const toast = useToast();
  const [reordering, setReordering] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null);
  const [archiving, setArchiving] = useState(false);

  const move = async (index: number, dir: -1 | 1) => {
    if (!categories || reordering) return;
    const target = index + dir;
    if (target < 0 || target >= categories.length) return;
    const ids = categories.map((c) => c.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      await reorderCategories(ids);
    } catch (err) {
      toast.apiError(err);
    } finally {
      setReordering(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await archiveCategory(archiveTarget.id);
      toast.success(`'${archiveTarget.name}' 카테고리를 보관했습니다.`);
      setArchiveTarget(null);
    } catch (err) {
      toast.apiError(err);
    } finally {
      setArchiving(false);
    }
  };

  return (
    <SettingsSection
      title="카테고리"
      description="업무 기록에 사용할 카테고리를 관리합니다. 보관해도 기존 기록은 보존됩니다. 생산성 가중치(0~1)는 효율 지표의 업무 집중 비중과 공수 배분에 쓰이며, 모든 카테고리가 같은 값이면 그 성분에 차이가 생기지 않습니다."
      icon="category"
    >
      {!categories ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : categories.length === 0 ? (
        <EmptyState
          icon="category"
          title="카테고리를 추가해 주세요"
          description="아래 입력란에서 첫 카테고리를 만들어 보세요."
        />
      ) : (
        <ul className="set-cat__list">
          {categories.map((category, index) => (
            <CategoryRow
              key={category.id}
              category={category}
              first={index === 0}
              last={index === categories.length - 1}
              reordering={reordering}
              onMoveUp={() => move(index, -1)}
              onMoveDown={() => move(index, 1)}
              onArchive={() => setArchiveTarget(category)}
            />
          ))}
        </ul>
      )}

      <NewCategoryForm />

      <Dialog
        open={archiveTarget !== null}
        onClose={() => {
          if (!archiving) setArchiveTarget(null);
        }}
        title="카테고리 보관"
        icon="archive"
        size="sm"
        actions={
          <>
            <Button
              variant="text"
              onClick={() => setArchiveTarget(null)}
              disabled={archiving}
            >
              취소
            </Button>
            <Button variant="danger" loading={archiving} onClick={confirmArchive}>
              보관
            </Button>
          </>
        }
      >
        {archiveTarget && (
          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-1 text-body-md">
              <CategoryDot
                color={archiveTarget.color}
                name={archiveTarget.name}
              />
              <span>카테고리를 보관할까요?</span>
            </p>
            <p className="text-body-sm text-on-surface-variant">
              기존 기록은 보존됩니다. 보관된 카테고리로는 새 기록을 남길 수
              없습니다.
            </p>
          </div>
        )}
      </Dialog>
    </SettingsSection>
  );
}

interface CategoryRowProps {
  category: Category;
  first: boolean;
  last: boolean;
  reordering: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onArchive: () => void;
}

function CategoryRow({
  category,
  first,
  last,
  reordering,
  onMoveUp,
  onMoveDown,
  onArchive,
}: CategoryRowProps) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [savingName, setSavingName] = useState(false);
  const [color, setColor] = useState(category.color);
  const colorTimer = useRef<number | null>(null);
  // 가중치는 문자열로 들고 있는다 — number 상태로 두면 "0." 같은 입력 도중 상태가 표현되지
  // 않아 소수점을 찍는 순간 값이 튄다. 커밋 시점에만 수로 바꾼다.
  const [weight, setWeight] = useState(() => formatWeight(category.productivityWeight));
  const [savingWeight, setSavingWeight] = useState(false);

  const startEdit = () => {
    setName(category.name);
    setEditing(true);
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (trimmed === category.name) {
      setEditing(false);
      return;
    }
    setSavingName(true);
    try {
      await updateCategory(category.id, { name: trimmed });
      setEditing(false);
    } catch (err) {
      // 길이·중복 등 검증 실패는 토스트로 안내
      toast.apiError(err);
    } finally {
      setSavingName(false);
    }
  };

  const onNameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void saveName();
    } else if (e.key === "Escape") {
      setEditing(false);
    }
  };

  /**
   * 가중치 커밋 — blur·Enter에서만 저장한다(색상처럼 디바운스하지 않는다).
   * 디바운스는 타이핑 중간 상태("0.", "0.0")를 서버로 보내 의도하지 않은 값이 잠깐
   * 저장되게 만든다. 범위를 벗어나거나 수로 읽히지 않으면 저장하지 않고 되돌린다 —
   * DB CHECK(0 ≤ productivity_weight ≤ 1)와 같은 경계다.
   */
  const commitWeight = async () => {
    const current = formatWeight(category.productivityWeight);
    const parsed = Number(weight);
    if (weight.trim() === "" || !Number.isFinite(parsed)) {
      setWeight(current);
      return;
    }
    if (parsed < 0 || parsed > 1) {
      toast.error("생산성 가중치는 0~1 사이여야 합니다.");
      setWeight(current);
      return;
    }
    const next = formatWeight(parsed);
    // 표시 자리(소수 2자리)까지 같으면 저장하지 않는다 — 0.50과 0.5는 같은 값이다.
    if (next === current) {
      setWeight(next);
      return;
    }
    setSavingWeight(true);
    try {
      await updateCategory(category.id, { productivityWeight: Number(next) });
      setWeight(next);
    } catch (err) {
      toast.apiError(err);
      setWeight(current);
    } finally {
      setSavingWeight(false);
    }
  };

  const onWeightKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur(); // blur가 commitWeight를 부른다(경로를 하나로 둔다)
    } else if (e.key === "Escape") {
      setWeight(formatWeight(category.productivityWeight));
    }
  };

  // color input은 드래그 중 연속 발화하므로 500ms 디바운스 후 커밋한다.
  const onColorChange = (value: string) => {
    setColor(value);
    if (colorTimer.current) window.clearTimeout(colorTimer.current);
    colorTimer.current = window.setTimeout(async () => {
      try {
        await updateCategory(category.id, { color: value });
      } catch (err) {
        toast.apiError(err);
        setColor(category.color);
      }
    }, 500);
  };

  return (
    <li className="set-cat__row">
      <div className="set-cat__order">
        <IconButton
          icon="arrow_upward"
          label="위로 이동"
          size="sm"
          disabled={first || reordering}
          onClick={onMoveUp}
        />
        <IconButton
          icon="arrow_downward"
          label="아래로 이동"
          size="sm"
          disabled={last || reordering}
          onClick={onMoveDown}
        />
      </div>

      <input
        type="color"
        className="set-cat__color"
        value={color}
        onChange={(e) => onColorChange(e.target.value)}
        aria-label={`${category.name} 색상 변경`}
        disabled={editing}
      />

      {editing ? (
        <div className="set-cat__edit">
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={onNameKeyDown}
            maxLength={20}
            autoFocus
            aria-label="카테고리 이름"
            className="set-cat__edit-field"
          />
          <IconButton
            icon="check"
            label="이름 저장"
            variant="tonal"
            size="sm"
            disabled={savingName}
            onClick={() => void saveName()}
          />
          <IconButton
            icon="close"
            label="편집 취소"
            size="sm"
            disabled={savingName}
            onClick={() => setEditing(false)}
          />
        </div>
      ) : (
        <span className="set-cat__name">
          <CategoryDot color={color} name={category.name} />
        </span>
      )}

      {/* 생산성 가중치(F-SET-08) — 이름 편집 중에는 잠근다(이름 저장 전 다른 축을 건드리지
          않게 한다). 시각 라벨은 열 의미를 알리고, 스크린리더에는 어느 카테고리의 값인지
          까지 담은 aria-label이 대신 읽힌다. */}
      <label className="set-cat__weight">
        <span className="set-cat__weight-label">가중치</span>
        <input
          type="number"
          className="set-cat__weight-input"
          value={weight}
          min={0}
          max={1}
          step={0.05}
          inputMode="decimal"
          aria-label={`${category.name} 생산성 가중치 (0~1)`}
          disabled={editing || savingWeight}
          onChange={(e) => setWeight(e.target.value)}
          onKeyDown={onWeightKeyDown}
          onBlur={() => void commitWeight()}
        />
      </label>

      {!editing && (
        <div className="set-cat__actions">
          <IconButton
            icon="edit"
            label="이름 편집"
            size="sm"
            onClick={startEdit}
          />
          <IconButton
            icon="archive"
            label="보관"
            size="sm"
            onClick={onArchive}
          />
        </div>
      )}
    </li>
  );
}

function NewCategoryForm() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState(PALETTE[0]);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [creating, setCreating] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (creating) return;
    setCreating(true);
    try {
      await createCategory({ name: trimmed, color });
      toast.success("카테고리를 추가했습니다.");
      setName("");
      const next = (paletteIndex + 1) % PALETTE.length;
      setPaletteIndex(next);
      setColor(PALETTE[next]);
    } catch (err) {
      // 이름 길이·중복 등 검증 실패 → 토스트
      toast.apiError(err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <form className="set-cat__new" onSubmit={onSubmit}>
      <input
        type="color"
        className="set-cat__color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        aria-label="새 카테고리 색상"
      />
      <TextField
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="새 카테고리 이름 (1~20자)"
        maxLength={20}
        aria-label="새 카테고리 이름"
        className="set-cat__new-field"
      />
      <Button type="submit" variant="tonal" icon="add" loading={creating}>
        추가
      </Button>
    </form>
  );
}
