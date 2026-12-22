import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBrand } from '../../../api.js';
import { Button } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { machineChip, type Translate } from '../figures/read.js';
import { allRegisterMachines, type MachineDrillRow } from '../rows-behind/live.js';
import {
  cellCounts,
  factoryMap,
  mapSegments,
  mapSheet,
  type FactoryMap as Tree,
  type MapCell,
  type MapLocation,
} from './factory-map.js';
import './factory-map.css';

type Open = Record<string, boolean>;

const keyOf = (...parts: string[]) => parts.join(' / ');

/** "6 machines", or "6 machines · CNC 4 · Process 2" when the cell holds more than one register. */
function cellWords(cell: MapCell, t: Translate): string {
  const total = t('review.map.cellMachines', { count: cell.machines.length });
  const split = cellCounts(cell);
  if (split.length < 2) return total;
  return [total, ...split.map((s) => `${s.name} ${s.count}`)].join(' · ');
}

/** One cell: its name and count; open, its machines as chips in their kind's colour. */
function CellBox({
  location,
  cell,
  open,
  toggle,
  t,
}: {
  location: string;
  cell: MapCell;
  open: Open;
  toggle: (key: string, was: boolean) => void;
  t: Translate;
}) {
  const key = keyOf(location, cell.name);
  const isOpen = open[key] ?? false;
  return (
    <li className="v2-map-cell">
      <button
        type="button"
        className="v2-map-node"
        aria-expanded={isOpen}
        onClick={() => toggle(key, isOpen)}
      >
        <span className="v2-map-name">{cell.name}</span>
        <span className="v2-map-count">{cellWords(cell, t)}</span>
      </button>
      {isOpen ? (
        <div className="v2-map-machines">
          {cell.machines.map((m) => (
            <EntityChip key={m.id} {...machineChip(m.code, m.category ?? undefined)} />
          ))}
        </div>
      ) : null}
    </li>
  );
}

/** One location: its name, cells and machines counted; open, its cells. */
function LocationBox({
  location,
  open,
  toggle,
  t,
}: {
  location: MapLocation;
  open: Open;
  toggle: (key: string, was: boolean) => void;
  t: Translate;
}) {
  const isOpen = open[location.name] ?? true;
  return (
    <li className="v2-map-location">
      <button
        type="button"
        className="v2-map-node v2-map-node-strong"
        aria-expanded={isOpen}
        onClick={() => toggle(location.name, isOpen)}
      >
        <span className="v2-map-name">{location.name}</span>
        <span className="v2-map-count">
          {t('review.map.counts', { cells: location.cells.length, machines: location.count })}
        </span>
      </button>
      {isOpen ? (
        <ul className="v2-map-level">
          {location.cells.map((cell) => (
            <CellBox
              key={cell.name}
              location={location.name}
              cell={cell}
              open={open}
              toggle={toggle}
              t={t}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Every location and cell open, or every one closed but the locations. */
function allOpen(tree: Tree, open: boolean): Open {
  const out: Open = {};
  for (const location of tree.locations) {
    out[location.name] = true;
    for (const cell of location.cells) out[keyOf(location.name, cell.name)] = open;
  }
  return out;
}

/** The show and hide toggles, one per register, each with its machine count. */
function SegmentToggles({
  machines,
  hidden,
  flip,
}: {
  machines: readonly MachineDrillRow[];
  hidden: readonly string[];
  flip: (name: string) => void;
}) {
  return (
    <div className="v2-chips">
      {mapSegments(machines).map((segment) => (
        <button
          key={segment.name}
          type="button"
          className="v2-chip"
          aria-pressed={!hidden.includes(segment.name)}
          onClick={() => flip(segment.name)}
        >
          {`${segment.name} · ${segment.count}`}
        </button>
      ))}
    </div>
  );
}

/** The tree itself: the company, then its locations, open or closed. */
function MapTree({
  tree,
  company,
  open,
  toggle,
  t,
}: {
  tree: Tree;
  company: string;
  open: Open;
  toggle: (key: string, was: boolean) => void;
  t: Translate;
}) {
  return (
    <div className="v2-card v2-map">
      <div className="v2-map-node v2-map-root">
        <span className="v2-map-name">{company || t('review.map.company')}</span>
        <span className="v2-map-count">
          {t('review.map.rootCounts', { locations: tree.locations.length, machines: tree.count })}
        </span>
      </div>
      {tree.count === 0 ? (
        <p className="v2-sub">{t('review.map.none')}</p>
      ) : (
        <ul className="v2-map-level">
          {tree.locations.map((location) => (
            <LocationBox
              key={location.name}
              location={location}
              open={open}
              toggle={toggle}
              t={t}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The factory map, drawn (Bhaven's review row 38): the company at the top, its locations, their cells and the cells'
 * machines, each level opened and closed by a click; the registers shown are picked with the toggles; the download
 * writes the same tree as it stands.
 */
export function FactoryMapView({
  machines,
  company,
  docNo,
}: {
  machines: readonly MachineDrillRow[];
  company: string;
  docNo: string;
}) {
  const { t: i18n } = useTranslation();
  const t: Translate = (key, values) => (values ? i18n(key, values) : i18n(key));
  const [hidden, setHidden] = useKeptState<string[]>([], 'factory-map-hidden');
  const [open, setOpen] = useKeptState<Open>({}, 'factory-map-open');
  const shown = new Set(
    mapSegments(machines)
      .map((s) => s.name)
      .filter((name) => !hidden.includes(name)),
  );
  const tree = factoryMap(machines, shown);
  const flip = (name: string) =>
    setHidden(hidden.includes(name) ? hidden.filter((h) => h !== name) : [...hidden, name]);
  const toggle = (key: string, isOpen: boolean) => setOpen((was) => ({ ...was, [key]: !isOpen }));
  return (
    <div className="v2-stack">
      <SectionHead title={t('review.map.title')} sub={t('review.map.sub')} />
      <div className="v2-map-bar">
        <SegmentToggles machines={machines} hidden={hidden} flip={flip} />
        <div className="v2-map-actions">
          <Button small onClick={() => setOpen(allOpen(tree, true))}>
            {t('review.map.openAll')}
          </Button>
          <Button small onClick={() => setOpen(allOpen(tree, false))}>
            {t('review.map.closeAll')}
          </Button>
          <DownloadExcel
            file={`factory-map-${new Date().toISOString().slice(0, 10)}`}
            sheets={[mapSheet(tree, t, company)]}
            docRef={docNo}
          />
        </div>
      </div>
      <MapTree tree={tree} company={company} open={open} toggle={toggle} t={t} />
    </div>
  );
}

/** The live factory map: every machine of every register, and the company's name. */
export function LiveFactoryMap({ docNo }: { docNo: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const company = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company ?? '';
  const read = useQuery({
    queryKey: ['factory-map'],
    queryFn: () => allRegisterMachines(client),
  });
  if (!read.data) return <p className="v2-sub">{t('review.drill.loading')}</p>;
  return <FactoryMapView machines={read.data} company={company} docNo={docNo} />;
}
