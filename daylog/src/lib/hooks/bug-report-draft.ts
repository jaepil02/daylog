"use client";

// 버그 제보 작성 임시저장(draft) 스토어 — 계약 .omc/handoffs/bug_reports_contract.md §2.
//
// [2026-08-06 개정] 사용자 지시로 저장 계층을 **둘로 분리**했다
// ("취소·임시저장·제출 3버튼으로 명시적으로 쓰게 하고, 임시저장을 눌러야 localStorage에 저장").
//
//   1) 메모리 계층 — 모듈 스코프 스토어. 입력 즉시 반영되고 **세션(탭) 동안만** 산다.
//      화면을 옮겼다 돌아오거나 X·Esc·스크림으로 닫았다 다시 열면 그대로 이어진다.
//   2) localStorage 계층 — `saveToStorage()`("임시저장" 버튼)에서**만** 기록한다.
//      여기에 올려 둔 내용만 새로고침·브라우저 종료를 넘어 살아남는다.
//
// 왜 useState가 아니라 모듈 스코프 스토어인가: 작성 다이얼로그는 X·Esc·스크림·화면 이동으로
// **언마운트된다**. 컴포넌트 state에 두면 그 순간 사라지므로 "작성 중이던 내용이 유지된다"는
// 요구가 성립하지 않는다. 스토어를 모듈 스코프에 두고 useSyncExternalStore로 구독하면
// 다이얼로그가 몇 번 열리고 닫혀도 같은 값이 이어진다.
//
// **clear()는 저장 성공·명시 취소("취소" 버튼)에서만 부른다**(계약). 언마운트 정리(cleanup)에서
// 부르면 X로 닫는 것과 취소 버튼의 구분이 사라진다. clear()는 두 계층을 모두 비운다.
//
// ⚠ 알려진 한계 — files는 **메모리에만** 남는다. File은 구조화 복제로 localStorage에 넣을 수
//   없고(직렬화 불가), Blob을 IndexedDB에 보관하는 것은 이 기능 범위를 넘는다. 따라서
//   "임시저장"을 눌러도 파일 목록은 세션을 넘기지 못하고 content만 복원된다. 화면은 안내
//   문구·토스트로 이 사실을 사용자에게 그대로 알린다(사실과 다른 "모두 저장했습니다" 금지).

import { useCallback, useEffect, useSyncExternalStore } from "react";

const STORAGE_KEY = "daylog.bugreport.draft";

export interface BugReportDraft {
  content: string;
  files: File[];
}

/** 초기 스냅샷 상수 — useSyncExternalStore는 getSnapshot이 같은 참조를 돌려주길 요구한다 */
const EMPTY: BugReportDraft = { content: "", files: [] };

/** 메모리 계층(세션 한정) */
let state: BugReportDraft = EMPTY;
/**
 * localStorage 계층의 **메모리 미러** — 실제로 저장돼 있는 content(없으면 null).
 *
 * 화면이 "지금 내용이 임시저장분과 같은가"를 렌더 중에 판단해야 하는데, 렌더에서
 * localStorage를 읽으면 하이드레이션이 깨진다. 그래서 쓰기·읽기에 성공한 값만 여기에
 * 반영해 두고 화면은 이 값만 본다. 저장에 실패하면 갱신하지 않는다(미러가 거짓이 되면
 * "저장됨" 안내가 거짓말이 된다).
 */
let saved: string | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 값이 바뀔 때만 새 객체가 되므로 무한 리렌더가 나지 않는다 */
function getSnapshot(): BugReportDraft {
  return state;
}

/**
 * 서버 렌더 스냅샷 — 항상 빈 draft다. 서버에는 localStorage도 사용자 입력도 없으므로,
 * 여기서 저장값을 흉내 내면 하이드레이션이 깨진다.
 */
function getServerSnapshot(): BugReportDraft {
  return EMPTY;
}

/** 원시값이라 참조 안정성 문제가 없다 */
function getSavedSnapshot(): string | null {
  return saved;
}

function getSavedServerSnapshot(): string | null {
  return null;
}

/**
 * localStorage 기록 — **content만** 저장한다. "임시저장" 버튼과 clear()에서만 부른다
 * (입력마다 부르지 않는다 — 그게 이번 개정의 핵심이다).
 *
 * 저장은 조용히 실패할 수 있다(사파리 프라이빗·용량 초과). 성공 여부를 돌려주어 호출부가
 * "저장했습니다" 토스트를 거짓으로 띄우지 않게 한다. 실패해도 메모리 계층은 그대로 산다.
 */
function writeStorage(content: string): boolean {
  try {
    if (content) window.localStorage.setItem(STORAGE_KEY, content);
    else window.localStorage.removeItem(STORAGE_KEY);
    saved = content || null;
    notify();
    return true;
  } catch {
    // 저장 불가 환경 — 미러를 건드리지 않는다(실제 저장소 상태와 어긋나면 안 된다)
    return false;
  }
}

/** 저장값 반영은 마운트 뒤 1회만 한다(모듈당 1회) */
let hydrated = false;

/**
 * 저장된 content를 읽어 스토어에 반영한다.
 *
 * **초기 렌더에서 읽지 않는 이유**(Sidebar.tsx:166 useCollapsedSections와 같은 패턴):
 * 첫 렌더에서 localStorage를 읽으면 서버 HTML과 어긋나 하이드레이션이 깨진다. 그래서
 * 기본값(빈 draft)으로 한 번 그리고, 마운트 뒤 이펙트에서 저장값을 얹는다.
 *
 * 이미 사용자가 입력을 시작했으면(state.content가 비어 있지 않으면) 덮지 않는다 —
 * 두 번째 마운트에서 저장값이 최신 입력을 되돌리는 사고를 막는다. 이때도 미러(saved)는
 * 갱신한다 — "임시저장분이 따로 있다"는 사실 자체는 화면이 알아야 한다.
 */
function hydrateOnce(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (!value) return;
    saved = value;
    if (!state.content) state = { ...state, content: value };
    notify();
  } catch {
    // 읽기 불가·깨진 값 — 기본값(빈 draft)으로 둔다
  }
}

export interface BugReportDraftStore {
  draft: BugReportDraft;
  setContent(v: string): void;
  setFiles(f: File[]): void;
  /**
   * "임시저장" 버튼 전용 — 현재 content를 localStorage에 올린다(files는 올릴 수 없다).
   * 저장에 성공했으면 true. 호출부는 이 값으로 토스트를 갈라야 한다.
   */
  saveToStorage(): boolean;
  /** 저장 성공·명시 취소에서만 호출한다(X·Esc·스크림·화면 이동에서는 부르지 않는다). 두 계층 모두 비운다 */
  clear(): void;
  /** 복원 안내·취소 확인 분기의 근거 — 내용이 있거나 파일이 하나라도 선택돼 있으면 true */
  hasDraft: boolean;
  /**
   * localStorage에 실제로 들어 있는 content(없으면 null).
   * 화면은 이 값과 draft.content를 비교해 "세션 한정분 / 임시저장분 / 임시저장 후 변경분"을
   * 구분해 안내한다.
   */
  savedContent: string | null;
}

export function useBugReportDraft(): BugReportDraftStore {
  const draft = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const savedContent = useSyncExternalStore(
    subscribe,
    getSavedSnapshot,
    getSavedServerSnapshot,
  );

  useEffect(() => {
    hydrateOnce();
  }, []);

  // 입력은 **메모리 계층만** 바꾼다 — localStorage는 "임시저장"을 눌렀을 때만 움직인다
  const setContent = useCallback((v: string) => {
    state = { ...state, content: v };
    notify();
  }, []);

  const setFiles = useCallback((f: File[]) => {
    // 새 배열로 복사한다 — 호출부가 나중에 같은 배열을 밀어 넣어 바꿔도 스토어가 흔들리지 않는다
    state = { ...state, files: [...f] };
    notify();
  }, []);

  // 클로저가 아니라 모듈 state를 읽는다 — 콜백이 재생성되지 않아도 항상 최신 입력을 저장한다
  const saveToStorage = useCallback(
    () => writeStorage(state.content.trim() ? state.content : ""),
    [],
  );

  const clear = useCallback(() => {
    state = EMPTY;
    notify();
    // 실패해도(저장 불가 환경) 메모리 계층은 이미 비었다. 미러는 실제 저장소를 따른다.
    writeStorage("");
  }, []);

  return {
    draft,
    setContent,
    setFiles,
    saveToStorage,
    clear,
    hasDraft: draft.content.trim().length > 0 || draft.files.length > 0,
    savedContent,
  };
}
