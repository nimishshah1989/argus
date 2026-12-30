/* eslint-disable i18next/no-literal-string -- class names, keys and data attributes only; every visible word comes in as a prop */
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { ChartSpec } from '../chart/chart-spec.js';
import { useChart } from '../chart/use-chart.js';
import { Icon } from './icons.js';
import { AppLink } from './ref-link.js';

/** One card's place on the dashboard grid, in cells. */
export type DashCell = { id: string; x: number; y: number; w: number; h: number; label: string };

export type DashGridWords = {
  /** The names of the two handles, given the card's name. */
  move: (card: string) => string;
  resize: (card: string) => string;
  /** How the keyboard moves and resizes a card; read out with the move handle. */
  keys: string;
};

type Gesture = {
  id: string;
  mode: 'move' | 'size';
  x: number;
  y: number;
  cell: DashCell;
  col: number;
  row: number;
  last: string;
};

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type GridProps = {
  /** In reading order: this is the order a phone and a screen reader meet them in. */
  cells: readonly DashCell[];
  columns: number;
  editing: boolean;
  words: DashGridWords;
  onMove: (id: string, to: { x: number; y: number }) => void;
  onResize: (id: string, size: { w: number; h: number }) => void;
  /** A drag began or ended: the screen measures a whole drag against the layout it began with. */
  onGesture?: (phase: 'start' | 'end') => void;
  children: (cell: DashCell) => ReactNode;
};

/** The size of one cell step on screen, read from the grid as the browser laid it out. */
function stepOf(box: HTMLElement, columns: number): { col: number; row: number } {
  const style = getComputedStyle(box);
  const gap = Number.parseFloat(style.columnGap) || 0;
  return {
    col: (box.getBoundingClientRect().width + gap) / columns,
    row: (Number.parseFloat(style.gridAutoRows) || 0) + gap,
  };
}

/**
 * Dragging a handle: the pointer's travel in whole cells from where the drag began, told to the screen each time it
 * crosses into a new cell. The handle keeps the pointer, so a fast drag never drops the card.
 */
function useDrag({ columns, onMove, onResize, onGesture }: GridProps) {
  const grid = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const begin = (cell: DashCell, mode: Gesture['mode']) => (event: PointerEvent<HTMLElement>) => {
    if (!grid.current) return;
    gesture.current = {
      id: cell.id,
      mode,
      x: event.clientX,
      y: event.clientY,
      cell,
      ...stepOf(grid.current, columns),
      last: '0,0',
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    setHeld(cell.id);
    onGesture?.('start');
  };
  const track = (event: PointerEvent<HTMLElement>) => {
    const now = gesture.current;
    if (!now || now.col <= 0 || now.row <= 0) return;
    const dx = Math.round((event.clientX - now.x) / now.col);
    const dy = Math.round((event.clientY - now.y) / now.row);
    if (now.last === `${dx},${dy}`) return;
    now.last = `${dx},${dy}`;
    if (now.mode === 'move') onMove(now.id, { x: now.cell.x + dx, y: now.cell.y + dy });
    else onResize(now.id, { w: now.cell.w + dx, h: now.cell.h + dy });
  };
  const end = () => {
    if (!gesture.current) return;
    gesture.current = null;
    setHeld(null);
    onGesture?.('end');
  };
  const handle = (cell: DashCell, mode: Gesture['mode']) => ({
    onPointerDown: begin(cell, mode),
    onPointerMove: track,
    onPointerUp: end,
    onPointerCancel: end,
  });
  return { grid, held, handle };
}

/** The two handles of a card being changed: move (pointer or arrow keys; Shift resizes) and resize (pointer). */
function Handles({
  cell,
  words,
  drag,
  props,
}: {
  cell: DashCell;
  words: DashGridWords;
  drag: ReturnType<typeof useDrag>;
  props: Pick<GridProps, 'onMove' | 'onResize'>;
}) {
  const byKey = (event: KeyboardEvent<HTMLElement>) => {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    if (event.shiftKey) props.onResize(cell.id, { w: cell.w + step[0], h: cell.h + step[1] });
    else props.onMove(cell.id, { x: cell.x + step[0], y: cell.y + step[1] });
  };
  return (
    <>
      <button
        type="button"
        className="v2-dash-handle v2-dash-move"
        aria-label={words.move(cell.label)}
        title={words.keys}
        onKeyDown={byKey}
        {...drag.handle(cell, 'move')}
      >
        <Icon name="menu" size={14} />
      </button>
      <span
        className="v2-dash-handle v2-dash-size"
        role="presentation"
        title={words.resize(cell.label)}
        {...drag.handle(cell, 'size')}
      />
    </>
  );
}

/**
 * The dashboard grid (ADR 0120): twelve columns of equal rows, each card placed by its cell. While `editing`, a card
 * has a move handle and a resize handle: drag either, or focus the move handle and use the arrow keys (Shift resizes).
 * The grid only says where the reader wants a card (`onMove`, `onResize`); the screen decides where it ends up, so no
 * two cards ever overlap. On a tablet and a phone the cards stack in the order given and the handles are not drawn.
 */
export function DashGrid(props: GridProps) {
  const { cells, columns, editing, words, children } = props;
  const drag = useDrag(props);
  return (
    <div
      ref={drag.grid}
      className="v2-dash"
      role="list"
      data-editing={editing ? '' : undefined}
      style={{ '--dash-columns': columns } as CSSProperties}
    >
      {cells.map((cell) => (
        <div
          key={cell.id}
          role="listitem"
          className="v2-dash-cell"
          data-held={drag.held === cell.id ? '' : undefined}
          style={
            {
              gridColumn: `${cell.x + 1} / span ${cell.w}`,
              gridRow: `${cell.y + 1} / span ${cell.h}`,
              '--dash-span': cell.h,
            } as CSSProperties
          }
        >
          {children(cell)}
          {editing ? <Handles cell={cell} words={words} drag={drag} props={props} /> : null}
        </div>
      ))}
    </div>
  );
}

/**
 * One dashboard card's frame: its name, the question it answers, its body filling the rest, and the door to the page
 * that explains it. `tools` sit beside the name while the dashboard is being changed.
 */
export function DashCard({
  title,
  sub,
  door,
  tools,
  kind,
  children,
}: {
  title: string;
  sub: string;
  door: { href: string; label: string; text: string } | null;
  tools?: ReactNode;
  /** How the card is drawn, for the sheet to size its body by. */
  kind: string;
  children: ReactNode;
}) {
  return (
    <section className="v2-card v2-dash-card" aria-label={title} data-kind={kind}>
      <header className="v2-dash-head">
        <div className="v2-dash-names">
          <h2 className="v2-h2">{title}</h2>
          <p className="v2-sub">{sub}</p>
        </div>
        {tools ? <div className="v2-dash-tools">{tools}</div> : null}
      </header>
      <div className="v2-dash-body">{children}</div>
      {door ? (
        <AppLink className="v2-dash-door" href={door.href} aria-label={door.label}>
          {door.text}
          <Icon name="chevronRight" size={12} />
        </AppLink>
      ) : null}
    </section>
  );
}

/** A card's one number, in the number face, with what it counts under it. */
export function DashNumber({
  value,
  label,
  sub,
}: {
  value: string;
  label: string;
  sub: string | null;
}) {
  return (
    <div className="v2-dash-number">
      <span className="v2-num v2-dash-value">{value}</span>
      <span className="v2-sub">{sub ? `${label} · ${sub}` : label}</span>
    </div>
  );
}

/** A card with nothing to draw: one grey line that says why. */
export function DashQuiet({ children }: { children: ReactNode }) {
  return <p className="v2-dash-quiet">{children}</p>;
}

/** A card's chart through the chart door, filling the card; `aria` says what it holds for a reader who cannot see it. */
export function DashChart({ spec, aria }: { spec: ChartSpec; aria: string }) {
  const { ref, state } = useChart(spec);
  return (
    <div
      ref={ref}
      className="v2-dash-chart"
      role="img"
      aria-label={aria}
      data-chart-state={state}
    />
  );
}
