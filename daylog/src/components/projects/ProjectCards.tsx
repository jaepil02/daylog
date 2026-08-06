"use client";

// PROJ-CARDS — 프로젝트 6화면(목록·개요·투입 인력·산출물·마일스톤·체크리스트)이
// 공유하는 카드 프리미티브.
//
// **왜 컴포넌트로 뽑았나 — 라우트별 CSS 주입 함정 때문이다.**
// 종전 PROJ-LIST는 카드 룩을 `className="m3-card m3-card--outlined … project-card"`
// 문자열로만 얹었다. 그런데 .m3-card 규칙은 components/ui/Card.css 한 곳에만 있고,
// 그 파일은 Card.tsx가 import할 때만 라우트 CSS 번들에 들어온다. /projects 라우트
// 트리(app/(app)/layout.tsx → AppShell·QuickRecordHost → ProjectListView)에는 Card를
// import하는 컴포넌트가 하나도 없어 **배경·테두리·모서리가 통째로 빠진 채** 렌더됐다.
//   실측 근거(2026-08-06): .next/server/app/projects.html은 projects.css 청크
//   (3ndle55-oqpt3.css)는 링크하지만 Card.css 청크(1w11dbak-4c64.css)는 링크하지 않는다.
// 클래스 문자열은 어느 라우트에서 스타일이 빠졌는지 타입·빌드 어디에서도 드러나지
// 않는다. 카드를 **자기 CSS를 import하는 컴포넌트**로 두면 카드를 쓰는 화면에는
// 반드시 CSS가 따라온다 — 같은 함정을 구조적으로 없앤다.
//
// 카드 언어의 기준은 **칸반 카드**(components/board/BoardCard.tsx)다. 표면·hover·
// 메타 칩 규격을 그대로 옮겨 화면 간 이질감을 0으로 둔다(01_standards §5-1).
//
// 상태는 색만으로 표현하지 않는다(§5-2) — tone은 장식 축이고 판별은 항상 배지 텍스트가
// 한다. 표를 카드로 옮길 때 열 이름이 사라지지 않도록 CardField(라벨+값)를 함께 둔다.

import type { ElementType, ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import "./ProjectCards.css";

/** 좌측 강조 띠 — 장식 축이다. 이것만으로 상태를 판별하게 두지 않는다 */
export type CardTone = "primary" | "success" | "warning" | "error" | "neutral";

// ── 격자 ────────────────────────────────────────────────────────────────────

interface CardGridProps {
  /** 광폭에서의 최대 열 수 — 밀도 상한 4열(§5-5) */
  cols?: 2 | 3 | 4;
  /** 접근성 — 목록의 성격을 읽어 주는 이름 */
  label?: string;
  /** 스켈레톤 격자 — 보조기술에서 숨긴다(안내는 sr-only role=status가 한다) */
  ariaHidden?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * 카드 격자. 스크롤 컨테이너가 아니다(§5-4) — 길이는 호출부의 usePaged가 자르고
 * 남는 높이는 아래로 흘린다(align-content: start).
 */
export function CardGrid({
  cols = 4,
  label,
  ariaHidden,
  className,
  children,
}: CardGridProps) {
  return (
    <ul
      className={cn("pcard-grid", `pcard-grid--${cols}`, className)}
      aria-label={label}
      aria-hidden={ariaHidden}
    >
      {children}
    </ul>
  );
}

/** 격자 한 칸 */
export function CardCell({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <li className={cn("pcard-grid__cell", className)}>{children}</li>;
}

/**
 * 격자 폭을 가로지르는 칸 — 제자리 확장 패널용.
 * 카드 한 칸(최대 1/4 폭) 안에 확장 내용을 넣으면 아무것도 읽히지 않는다.
 */
export function CardSpan({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <li className={cn("pcard-grid__span", className)}>{children}</li>;
}

// ── 카드 본체 ───────────────────────────────────────────────────────────────

interface EntityCardProps {
  /** 지정하면 카드 전체가 라우트 이동 링크가 된다(Card는 div라 이 시맨틱을 못 갖는다) */
  href?: string;
  /** 카드 전체 클릭 — href와 함께 쓰지 않는다 */
  onClick?: () => void;
  /** 펼쳐진 카드 강조 */
  open?: boolean;
  /** 보관·폐기·철수 — 흐리게 둔다. 판별 축은 배지 텍스트다 */
  muted?: boolean;
  tone?: CardTone;
  /** 제목이 카드 밖(격자 aria-label)에 없을 때 카드 자체에 이름을 준다 */
  ariaLabel?: string;
  className?: string;
  children: ReactNode;
}

/**
 * 카드 껍데기. href면 Link, onClick이면 클릭 가능한 div, 둘 다 없으면 정적 div다.
 *
 * **카드 안에 버튼이 있으면 href를 쓰지 않는다** — 링크 안의 버튼은 시맨틱이 깨진다.
 * 그런 화면(투입 인력·마일스톤·체크리스트)은 정적 카드에 액션을 따로 둔다.
 */
export function EntityCard({
  href,
  onClick,
  open = false,
  muted = false,
  tone,
  ariaLabel,
  className,
  children,
}: EntityCardProps) {
  const classes = cn(
    "pcard",
    (href || onClick) && "pcard--interactive",
    open && "pcard--open",
    muted && "pcard--muted",
    tone && `pcard--tone-${tone}`,
    className,
  );

  if (href) {
    return (
      <Link href={href} className={classes} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }

  const Tag: ElementType = "div";
  return (
    <Tag className={classes} aria-label={ariaLabel} onClick={onClick}>
      {children}
    </Tag>
  );
}

// ── 머리 줄 ─────────────────────────────────────────────────────────────────

export function CardTop({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn("pcard__top", className)}>{children}</div>;
}

/** 프로젝트 코드·문서번호처럼 자릿수가 의미를 갖는 식별자 */
export function CardEyebrow({
  icon,
  title,
  className,
  children,
}: {
  icon?: string;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("pcard__eyebrow", className)} title={title}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  );
}

export function CardBadges({ children }: { children: ReactNode }) {
  return <span className="pcard__badges">{children}</span>;
}

export function CardTitle({
  size = "sm",
  title,
  as: Tag = "p",
  children,
}: {
  size?: "sm" | "lg";
  title?: string;
  as?: "p" | "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <Tag className={cn("pcard__title", size === "lg" && "pcard__title--lg")} title={title}>
      {children}
    </Tag>
  );
}

// ── 메타 칩 줄 ──────────────────────────────────────────────────────────────

export function CardChips({
  stack = false,
  children,
}: {
  /**
   * 칩마다 한 줄을 준다 — 카드 높이가 **값 길이에 좌우되지 않게** 하는 축이다.
   * flex-wrap에 맡기면 긴 고객사명 하나가 그 카드만 2줄로 만들어 같은 행 전체를
   * 밀어올린다(2026-08-06 실측). 줄 수는 데이터가 아니라 구조가 정한다.
   */
  stack?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("pcard__chips", stack && "pcard__chips--stack")}>
      {children}
    </div>
  );
}

/**
 * 메타 칩 — 칸반 카드의 .board-card__chip과 같은 규격.
 * tone은 강조 축일 뿐이고 의미는 항상 텍스트가 담는다(§5-2).
 */
export function CardChip({
  icon,
  avatar,
  tone,
  title,
  ellipsis = false,
  children,
}: {
  icon?: string;
  /** 아이콘 대신 이름 첫 글자 아바타를 앞에 둔다(PM 표기) */
  avatar?: string;
  tone?: "strong" | "warning" | "error" | "muted";
  title?: string;
  /** 좁은 폭에서 말줄임 — title 툴팁을 함께 넘긴다(§5-5) */
  ellipsis?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={cn("pcard__chip", tone && `pcard__chip--${tone}`)} title={title}>
      {avatar ? (
        <span className="pcard__avatar pcard__avatar--sm" aria-hidden>
          {avatar}
        </span>
      ) : (
        icon && <Icon name={icon} size={14} />
      )}
      <span className={cn(ellipsis && "pcard__ellipsis")}>{children}</span>
    </span>
  );
}

// ── 라벨·값 ─────────────────────────────────────────────────────────────────

/**
 * 표를 카드로 옮길 때 **열 이름을 잃지 않기 위한 축**이다.
 * 표에서는 thead가 하던 일을 카드에서는 이 라벨이 한다 — 라벨 없이 값만 늘어놓으면
 * "8시간 30분"이 실적인지 계획인지 알 수 없다.
 */
export function CardFields({ children }: { children: ReactNode }) {
  return <dl className="pcard__fields">{children}</dl>;
}

export function CardField({
  label,
  wide = false,
  children,
}: {
  label: string;
  /** 격자 두 칸을 통째로 쓴다(긴 값·인라인 컨트롤) */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("pcard__field", wide && "pcard__field--wide")}>
      <dt className="pcard__field-label">{label}</dt>
      <dd className="pcard__field-value">{children}</dd>
    </div>
  );
}

// ── 게이지 ──────────────────────────────────────────────────────────────────

/**
 * 기간·진척 게이지. 카드 하단(margin-top:auto)에 붙어 이름 길이가 달라도 카드끼리
 * 기준선이 맞는다. bar가 null이면 빈 트랙을 그린다 — 0% 바는 "아직 시작 안 함"으로
 * 오독되므로 비율이 정의되지 않은 구간에 그리지 않는다.
 */
export function CardGauge({
  head,
  headTitle,
  note,
  noteTone,
  bar,
}: {
  head: string;
  headTitle?: string;
  note?: string | null;
  noteTone?: "warning" | "error";
  /** ProgressBar 엘리먼트. null이면 빈 트랙 */
  bar: ReactNode | null;
}) {
  return (
    <div className="pcard__gauge">
      <div className="pcard__gauge-head">
        <span className="pcard__ellipsis" title={headTitle ?? head}>
          {head}
        </span>
        {note && (
          <span
            className={cn(
              "pcard__gauge-note",
              noteTone && `pcard__gauge-note--${noteTone}`,
            )}
          >
            {note}
          </span>
        )}
      </div>
      {bar ?? <div className="pcard__gauge-empty" aria-hidden />}
    </div>
  );
}

// ── 발 줄 ───────────────────────────────────────────────────────────────────

export function CardFoot({
  split = false,
  className,
  children,
}: {
  /** 좌측 상태 · 우측 액션 배치 */
  split?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("pcard__foot", split && "pcard__foot--split", className)}>
      {children}
    </div>
  );
}

export function CardFootLead({
  icon,
  children,
}: {
  icon?: string;
  children: ReactNode;
}) {
  return (
    <span className="pcard__foot-lead">
      {icon && <Icon name={icon} size={16} />}
      {children}
    </span>
  );
}

export function CardActions({ children }: { children: ReactNode }) {
  return <span className="pcard__actions">{children}</span>;
}

/**
 * 인라인 확인 줄 — 확인용 팝업을 하나 더 띄우지 않고 카드 안에서 묻는다(§3-1).
 * 표 시절의 .project-members__confirm이 하던 역할을 카드로 옮긴 것이다.
 */
export function CardConfirm({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="pcard__confirm" role="group" aria-label={text}>
      <span className="pcard__confirm-text">{text}</span>
      {children}
    </div>
  );
}

// ── 사람 ────────────────────────────────────────────────────────────────────

export function CardPerson({
  initial,
  name,
  sub,
  subTitle,
  me = false,
  size = "md",
  trailing,
}: {
  initial: string;
  name: string;
  /** 이메일 등 보조 줄 */
  sub?: string;
  subTitle?: string;
  /** 로그인한 본인 — "(나)"를 덧붙인다 */
  me?: boolean;
  size?: "sm" | "md";
  trailing?: ReactNode;
}) {
  return (
    <div className="pcard__person">
      <span
        className={cn("pcard__avatar", size === "sm" && "pcard__avatar--sm")}
        aria-hidden
      >
        {initial}
      </span>
      <span className="pcard__person-text">
        <span className="pcard__person-name" title={name}>
          {name}
          {me && <span className="pcard__person-me"> (나)</span>}
        </span>
        {sub && (
          <span className="pcard__person-sub" title={subTitle ?? sub}>
            {sub}
          </span>
        )}
      </span>
      {trailing}
    </div>
  );
}

// ── 카드 안 펼침 토글 ───────────────────────────────────────────────────────

/**
 * 카드 전체 클릭과 같은 동작을 갖는 **키보드 경로**다(§5-2 — 포인터 전제 요소에는
 * 키보드 대체 경로를 함께 둔다). 부모 카드의 onClick으로 이벤트가 두 번 흐르지
 * 않도록 호출부가 stopPropagation을 건다.
 */
export function CardToggle({
  open,
  controls,
  onToggle,
  children,
}: {
  open: boolean;
  controls: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="pcard__toggle"
      aria-expanded={open}
      aria-controls={controls}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <Icon name={open ? "expand_more" : "chevron_right"} size={18} />
      {children}
    </button>
  );
}

/**
 * 카드 안의 인라인 컨트롤(셀렉트 등)을 감싼다 — 카드 클릭·드래그로 이벤트가
 * 새지 않게 막는다(칸반 카드의 .board-card__menu와 같은 처리).
 */
export function CardControl({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("pcard__control", className)}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}
