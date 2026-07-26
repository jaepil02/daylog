"use client";

// 외부 값(서버 정본)을 따라가는 편집 드래프트 훅.
//
// 인라인 편집 화면은 필드마다 "사용자가 고친 값(드래프트)"과 "서버가 가진 값"을 함께
// 들고 있다가, 외부 갱신(리페치·Realtime·낙관적 갱신 롤백)이 들어오면 드래프트를
// 그 값으로 되맞춘다. 이를 useEffect로 하면 옛 값으로 한 번 그린 뒤 setState가 걸려
// 캐스케이드 렌더가 생긴다(react-hooks/set-state-in-effect).
//
// 대신 React 공식 "props가 바뀔 때 state 조정" 패턴을 쓴다 — 렌더 중에 이전 외부 값과
// 비교해 달라졌을 때만 setState를 호출하면, React가 DOM을 커밋하기 전에 같은 렌더
// 패스에서 다시 그린다(중간 상태가 화면에 나가지 않는다).
// https://react.dev/reference/react/useState#storing-information-from-previous-renders

import { useState } from "react";

/**
 * `external`이 바뀔 때마다 드래프트를 그 값으로 되맞춘다.
 * 사용자가 setDraft로 고친 값은 다음 외부 변경 전까지 유지된다.
 *
 * 비교는 Object.is다 — 객체·배열을 넘기면 매 렌더 새 참조라 계속 되맞춰지므로
 * 원시값(문자열·숫자·불리언·null)만 넘긴다.
 */
export function useExternalDraft<T>(
  external: T,
): [T, (next: T) => void] {
  const [draft, setDraft] = useState(external);
  const [seen, setSeen] = useState(external);

  if (!Object.is(seen, external)) {
    setSeen(external);
    setDraft(external);
  }

  return [draft, setDraft];
}
