import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { fill } from '../../../i18n/fill.js';
import { getBrand, getState, type Ticket } from '../../../api.js';
import { Button } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { Icon, type IconName } from '../../../ui/v2/icons.js';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { MACHINE_KINDS, type MachineKind } from '../../../ui/v2/segment.js';
import { statusOf } from '../board/fleet.js';
import { bareCell } from '../cell-name.js';
import { machineChip, type Translate } from '../figures/read.js';
import { allRegisterMachines, type MachineDrillRow } from '../rows-behind/live.js';
import {
  factoryMap,
  keptMachines,
  kindMix,
  kindOfMachine,
  mapKinds,
  mapSegments,
  mapSheet,
  NOT_RECORDED,
  type FactoryMap as Tree,
  type KindCount,
  type MapCell,
  type MapLocation,
  type RegisterKinds,
} from './factory-map.js';
import './factory-map.css';

type Folded = Record<string, boolean>;

const ALERT: IconName = 'alert';
/** A kind's glyph: its own, or the plain gear for `other` (as on the chips). */
const glyphOf = (kind: MachineKind): IconName => (kind === 'other' ? 'machines' : kind);
/** A cell chip reads "Cell 6" whether the register says "6", "Cell 6" or "cell6" (one rule, `bareCell`). */
const cellChip = (name: string, t: Translate) =>
  ({ kind: 'cell', id: name, label: fill(t('v2m.reg.cell'), { n: bareCell(name) }) }) as const;
type Words = { t: Translate; down: ReadonlySet<string> };

const kindName = (kind: MachineKind, t: Translate) => t(`fmap.kind.${kind}`);
const mixWords = (mix: readonly KindCount[], t: Translate) =>
  t('fmap.mix', { mix: mix.map((k) => `${kindName(k.kind, t)} ${k.count}`).join(', ') });

/** A cell's or a location's machines by kind as one thin bar in the kinds' colours; the words say the same. */
function MixBar({ mix, t }: { mix: readonly KindCount[]; t: Translate }) {
  return (
    <span className="v2-fmap-mix" role="img" aria-label={mixWords(mix, t)} title={mixWords(mix, t)}>
      {mix.map((k) => (
        <span key={k.kind} data-mkind={k.kind} style={{ flexGrow: k.count }} />
      ))}
    </span>
  );
}

/** One machine: its code behind its kind's icon and colour, a link to its page; a breakdown open rings it red. */
function MachineTile({ m, words }: { m: MachineDrillRow; words: Words }) {
  const isDown = words.down.has(m.id);
  return (
    <li
      className="v2-fmap-tile"
      data-down={isDown || undefined}
      title={isDown ? words.t('fmap.downTile', { code: m.code }) : undefined}
    >
      <EntityChip {...machineChip(m.code, m.category ?? undefined)} mkind={kindOfMachine(m)} />
      {isDown ? (
        <span className="v2-fmap-down" aria-label={words.t('fmap.downTile', { code: m.code })}>
          <Icon name={ALERT} size={12} />
        </span>
      ) : null}
    </li>
  );
}

/** A cell's machines by kind, in the key's order, then by code (the tree already holds them by code). */
const byKind = (machines: readonly MachineDrillRow[]) =>
  [...machines].sort(
    (a, b) => MACHINE_KINDS.indexOf(kindOfMachine(a)) - MACHINE_KINDS.indexOf(kindOfMachine(b)),
  );

/** One cell: its name (opens the cell's page), its count and mix, then its machines as tiles. */
function CellBlock({ cell, words }: { cell: MapCell; words: Words }) {
  const { t } = words;
  const known = cell.name !== NOT_RECORDED;
  const size = cell.machines.length > 16 ? 'wide' : undefined;
  return (
    <section className="v2-fmap-cell" data-size={size} data-unrecorded={!known || undefined}>
      <header className="v2-fmap-cell-head">
        {known ? (
          <EntityChip {...cellChip(cell.name, t)} />
        ) : (
          <span className="v2-fmap-unrecorded">{t('fmap.noCell')}</span>
        )}
        <span className="v2-fmap-count">{cell.machines.length}</span>
      </header>
      <MixBar mix={kindMix(cell.machines)} t={t} />
      <ul className="v2-fmap-tiles">
        {byKind(cell.machines).map((m) => (
          <MachineTile key={m.id} m={m} words={words} />
        ))}
      </ul>
    </section>
  );
}

/** One location: a block with its counts and mix, its cells inside it; folded, only its head. */
function LocationBlock({
  location,
  folded,
  fold,
  words,
}: {
  location: MapLocation;
  folded: boolean;
  fold: () => void;
  words: Words;
}) {
  const { t } = words;
  const machines = location.cells.flatMap((c) => c.machines);
  const down = machines.filter((m) => words.down.has(m.id)).length;
  const name = location.name === NOT_RECORDED ? t('fmap.noLocation') : location.name;
  return (
    <section
      className="v2-card v2-fmap-location"
      style={{ '--cells': Math.min(location.cells.length, 4) } as CSSProperties}
    >
      <button
        type="button"
        className="v2-fmap-location-head"
        aria-expanded={!folded}
        onClick={fold}
      >
        <span className="v2-fmap-location-name">{name}</span>
        <span className="v2-fmap-count">
          {t('review.map.counts', { cells: location.cells.length, machines: location.count })}
        </span>
        {down > 0 ? (
          <span className="v2-fmap-down-count">{t('fmap.down', { count: down })}</span>
        ) : null}
        <MixBar mix={kindMix(machines)} t={t} />
      </button>
      {folded ? null : (
        <div className="v2-fmap-cells">
          {location.cells.map((cell) => (
            <CellBlock key={cell.name} cell={cell} words={words} />
          ))}
        </div>
      )}
    </section>
  );
}

/** The colour key, one group per register: each kind a toggle with its icon, colour and count. */
function KindKey({
  registers,
  hidden,
  flip,
  t,
}: {
  registers: readonly RegisterKinds[];
  hidden: readonly MachineKind[];
  flip: (kinds: readonly MachineKind[]) => void;
  t: Translate;
}) {
  return (
    <div className="v2-fmap-key" role="group" aria-label={t('fmap.key')}>
      {registers.map((register) => (
        <div key={register.name} className="v2-fmap-key-group">
          {/* A register that holds one kind of the same name (Utility) is named once, by its kind (29 Dec polish). */}
          {register.kinds.length === 1 &&
          kindName(register.kinds[0]!.kind, t).toLowerCase() ===
            register.name.toLowerCase() ? null : (
            <span className="v2-fmap-key-register">{register.name}</span>
          )}
          {register.kinds.map((k) => (
            <button
              key={k.kind}
              type="button"
              className="v2-chip v2-fmap-key-kind"
              data-mkind={k.kind}
              aria-pressed={!hidden.includes(k.kind)}
              onClick={() => flip([k.kind])}
            >
              <span className="v2-mkind" aria-hidden="true">
                <Icon name={glyphOf(k.kind)} size={14} />
              </span>
              {`${kindName(k.kind, t)} · ${k.count}`}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The hidden kinds after a key press: shows the kinds when all were hidden, else hides them. */
const flipped = (hidden: readonly MachineKind[], kinds: readonly MachineKind[]) =>
  kinds.every((k) => hidden.includes(k))
    ? hidden.filter((h) => !kinds.includes(h))
    : [...hidden, ...kinds];

const cellsIn = (tree: Tree) => tree.locations.reduce((n, l) => n + l.cells.length, 0);

/** The map's own controls: the down filter, fold all, and the download of what is shown. */
function MapActions({
  tree,
  downCount,
  downOnly,
  setDownOnly,
  setFolded,
  company,
  docNo,
  t,
}: {
  tree: Tree;
  downCount: number;
  downOnly: boolean;
  setDownOnly: (on: boolean) => void;
  setFolded: (folded: Folded) => void;
  company: string;
  docNo: string;
  t: Translate;
}) {
  const all = (fold: boolean) =>
    setFolded(Object.fromEntries(tree.locations.map((l) => [l.name, fold])));
  return (
    <div className="v2-map-actions">
      <button
        type="button"
        className="v2-chip v2-fmap-down-toggle"
        aria-pressed={downOnly}
        disabled={downCount === 0 && !downOnly}
        onClick={() => setDownOnly(!downOnly)}
      >
        <Icon name={ALERT} size={14} />
        {downCount === 0 ? t('fmap.downNone') : t('fmap.down', { count: downCount })}
      </button>
      <Button small onClick={() => all(false)}>
        {t('fmap.openAll')}
      </Button>
      <Button small onClick={() => all(true)}>
        {t('fmap.closeAll')}
      </Button>
      <DownloadExcel
        file={`factory-map-${new Date().toISOString().slice(0, 10)}`}
        sheets={[mapSheet(tree, t, company)]}
        docRef={docNo}
      />
    </div>
  );
}

/**
 * The factory map (Bhaven's review row 38, redrawn 23 Dec): each location a block, its cells smaller blocks inside it,
 * each machine a tile in its kind's colour and icon (ADR 0150). The key is the filter, kind by kind; a machine with a
 * breakdown open is ringed red and marked, its kind colour kept. It groups by the recorded Location and Cell; it is not
 * a floor plan. The download writes the tree as shown.
 */
export function FactoryMapView({
  machines,
  company,
  docNo,
  down = new Set(),
}: {
  machines: readonly MachineDrillRow[];
  company: string;
  docNo: string;
  /** Machine ids with a breakdown open (the machine not running again yet). */
  down?: ReadonlySet<string>;
}) {
  const { t: i18n } = useTranslation();
  const t: Translate = (key, values) => (values ? i18n(key, values) : i18n(key));
  const [hidden, setHidden] = useKeptState<MachineKind[]>([], 'factory-map-hidden-kinds');
  const [folded, setFolded] = useKeptState<Folded>({}, 'factory-map-folded');
  const [downOnly, setDownOnly] = useState(false);
  const kept = keptMachines(machines, hidden, downOnly ? down : null);
  const tree = factoryMap(kept, new Set(mapSegments(kept).map((s) => s.name)));
  const downCount = machines.filter((m) => down.has(m.id)).length;
  const flip = (kinds: readonly MachineKind[]) => setHidden(flipped(hidden, kinds));
  const words: Words = { t, down };
  return (
    <div className="v2-stack">
      <SectionHead title={t('review.map.title')} sub={t('fmap.sub')} />
      <div className="v2-map-bar">
        <KindKey registers={mapKinds(machines)} hidden={hidden} flip={flip} t={t} />
        <MapActions {...{ tree, downCount, downOnly, setDownOnly, setFolded, company, docNo, t }} />
      </div>
      <p className="v2-fmap-summary">
        <strong>{company || t('review.map.company')}</strong>
        {t('fmap.summary', {
          locations: tree.locations.length,
          cells: cellsIn(tree),
          machines: tree.count,
        })}
      </p>
      {tree.count === 0 ? (
        <p className="v2-sub">{t('fmap.none')}</p>
      ) : (
        <div className="v2-fmap">
          {tree.locations.map((location) => (
            <LocationBlock
              key={location.name}
              location={location}
              folded={folded[location.name] ?? false}
              fold={() => setFolded((was) => ({ ...was, [location.name]: !was[location.name] }))}
              words={words}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Machine ids with a breakdown open and the machine not running again, from the open tickets (as the Live board). */
export function downMachines(
  open: readonly Ticket[],
  machines: readonly MachineDrillRow[],
): Set<string> {
  const byCode = new Map(machines.map((m) => [m.code, m.id]));
  const out = new Set<string>();
  for (const ticket of open) {
    const status = statusOf(ticket);
    if (status !== 'stopped' && status !== 'progress' && status !== 'waiting') continue;
    const id = ticket.machineId ?? byCode.get(ticket.machineSnapshot?.code ?? '');
    if (id) out.add(id);
  }
  return out;
}

/** The live factory map: every machine of every register, the company's name, and the breakdowns open now. */
export function LiveFactoryMap({ docNo }: { docNo: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const company = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company ?? '';
  const read = useQuery({
    queryKey: ['factory-map'],
    queryFn: () => allRegisterMachines(client),
  });
  // A refused or failed read of the open tickets only leaves the map without its red rings.
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  if (!read.data) return <p className="v2-sub">{t('review.drill.loading')}</p>;
  const down = downMachines(state.data?.open ?? [], read.data);
  return <FactoryMapView machines={read.data} company={company} docNo={docNo} down={down} />;
}
