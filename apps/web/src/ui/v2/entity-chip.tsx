import { createContext, useContext, type MouseEvent } from 'react';
import { Icon, type IconName } from './icons.js';
import { machineKind, type MachineKind, type SegmentKey } from './segment.js';

/** The four things a screen names: a machine, a cell, a person, a decision. */
export type EntityKind = 'machine' | 'cell' | 'person' | 'decision';
export type EntityRef = { kind: EntityKind; id: string };
export type EntityChipProps = EntityRef & {
  /** What the chip prints: a machine's code, or a name. */
  label: string;
  /** A machine's type colour, 1 to 5. */
  cat?: number;
  /**
   * A machine's segment (ADR 0036 R23), printed as `data-seg`; the chip colour then follows the segment. With `seg`
   * set the chip carries no `data-cat` (seg wins over cat).
   */
  seg?: SegmentKey;
  /** A machine's register category (Turning Center, VMC, Air Compressor...): names its kind, icon and colour. */
  category?: string;
  /** The kind when the screen already knows it; else it is read from `category`, `seg` and the code. */
  mkind?: MachineKind;
};

const ICON: Record<EntityKind, IconName> = {
  machine: 'machines',
  cell: 'cell',
  person: 'person',
  decision: 'decision',
};

/** The letters a person's avatar wears: the first letter of up to two words of the name, upper case. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toUpperCase();
}

/**
 * What a chip does when pressed. The screen's shell provides it (a machine goes to its page, anything else opens in
 * the drawer); with no shell around, as in a test, a chip does nothing.
 */
export const EntityOpenContext = createContext<(ref: EntityRef) => void>(() => {});

/**
 * Where a thing's own page is, for the things that have one (a machine). The shell provides it; a chip with a page is
 * a real link, so it opens in a new tab and shows its address like any other. Null: the thing opens in the drawer.
 */
export const EntityHrefContext = createContext<(ref: EntityRef) => string | null>(() => null);

/**
 * Whether this login may open the thing at all. A cell, person or decision opens from the plant's figures, which a
 * login without Analytics is refused; for it the chip is plain words, never a button to "cannot open this page" (link
 * check, 30 Dec: a technician's machine page offered Cell A and the people who worked on it).
 */
export const EntityOpensContext = createContext<(ref: EntityRef) => boolean>(() => true);

const isPlain = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * Every machine, cell, person or decision a screen names, in text, rows and tables alike: its icon and its name. A
 * machine is its code (in the page font, ADR 0313) behind its kind's icon tile (ADR 0150: own glyph, own colour), and a link to its page. The rest are buttons that open
 * the drawer. Either works inside a clickable row: the click opens the chip's thing and goes no further.
 */
export function EntityChip({ kind, id, label, cat, seg, category, mkind }: EntityChipProps) {
  const open = useContext(EntityOpenContext);
  const href = useContext(EntityHrefContext)({ kind, id });
  const opens = useContext(EntityOpensContext)({ kind, id });
  const machine =
    kind === 'machine' ? (mkind ?? machineKind({ category, seg, code: label })) : null;
  const glyph: IconName =
    machine === null ? ICON[kind] : machine === 'other' ? ICON.machine : machine;
  const common = {
    className: kind === 'machine' ? 'v2-entity v2-code' : 'v2-entity',
    'data-kind': kind,
    'data-cat': seg ? undefined : cat,
    'data-seg': seg,
    'data-mkind': machine ?? undefined,
  };
  const body = (
    <>
      {kind === 'person' ? (
        <span className="v2-avatar" data-initials={initialsOf(label)} aria-hidden="true" />
      ) : machine !== null ? (
        <span className="v2-mkind" aria-hidden="true">
          <Icon name={glyph} size={14} />
        </span>
      ) : (
        <Icon name={glyph} size={12} />
      )}
      <span className="v2-entity-label">{label}</span>
    </>
  );
  if (href !== null)
    return (
      <a
        {...common}
        href={href}
        onClick={(e) => {
          e.stopPropagation();
          // A plain click goes through the app's router (no reload); any other is the browser's own (a new tab).
          if (!isPlain(e)) return;
          e.preventDefault();
          open({ kind, id });
        }}
      >
        {body}
      </a>
    );
  if (!opens) return <span {...common}>{body}</span>;
  return (
    <button
      type="button"
      {...common}
      onClick={(e) => {
        e.stopPropagation();
        open({ kind, id });
      }}
    >
      {body}
    </button>
  );
}
