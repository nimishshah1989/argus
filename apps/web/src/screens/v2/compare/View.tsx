import { useState } from 'react';
import { Button } from '../../../ui/v2/button.js';
import { CompareBox } from '../../../ui/v2/domain/compare-box.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Points } from '../../../ui/v2/points.js';
import { Row } from '../../../ui/v2/row.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { TrendChart } from '../../../ui/v2/trend-chart.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import type { CompareActions, CompareKind, CompareModel } from './model.js';
import { ComparePicker } from './picker.js';

const ignore = () => {};

/** What differs beneath the figures, ending in the one action that closes the gap. */
function Differences({ model, onAddFocus }: { model: CompareModel; onAddFocus: () => void }) {
  const d = model.differences;
  return (
    <Panel title={d.title}>
      {model.takeaways?.differences ? <Takeaway data={model.takeaways.differences} /> : null}
      <Points points={d.points} />
      {d.done ? (
        // eslint-disable-next-line i18next/no-literal-string -- a tone and an icon name, not copy
        <KeyPill text={d.doneText} tone="gain" icon="check" />
      ) : (
        <div>
          <Button primary onClick={onAddFocus}>
            {d.action}
          </Button>
        </div>
      )}
    </Panel>
  );
}

/** Everything below the picker, for the pair on screen. */
function Figures({ model, onAddFocus }: { model: CompareModel; onAddFocus: () => void }) {
  return (
    <>
      {/* The tiles are gaps with no number in them: n is NaN so the all-zero line never replaces them. */}
      <TileSet items={model.kpis.map((kpi) => ({ kpi, n: Number.NaN }))} />
      <Row>
        <CompareBox box={model.boxes[0]} />
        <CompareBox box={model.boxes[1]} />
      </Row>
      <Row wide>
        <Differences model={model} onAddFocus={onAddFocus} />
        <div className="v2-stack v2-gap-12">
          {model.takeaways?.trend ? <Takeaway data={model.takeaways.trend} /> : null}
          <TrendChart data={model.trend} />
        </div>
      </Row>
      {model.tables?.note ? <p className="v2-sub">{model.tables.note}</p> : null}
      {/* Ticket 586: v1's six tables, whole; a gallery model without them draws none */}
      {model.tables?.items.map((table, at) => (
        <PrintedDataTable key={`${table.title}-${at}`} table={table} words={model.tables!.words} />
      ))}
      <SourceLine text={model.source} />
    </>
  );
}

/**
 * The decision-first Compare: the verdict, which two machines, how far apart they are, their figures in two aligned
 * boxes with the biggest difference first, what differs beneath, and the weeks side by side. Every machine and cell
 * is a chip that opens its detail in the drawer, which lives in the URL.
 */
export function CompareView({
  model,
  nav,
  title,
  onPick = ignore,
  onAddFocus = ignore,
  start,
  kinds,
}: {
  model: CompareModel;
  nav: NavItem[];
  title: string;
  /** Every machine type with its machines; without them, the shown pair's machines alone. */
  kinds?: CompareKind[];
  /** One machine asked for alone (`?a=` with no `b`): the picker starts with it. */
  start?: string;
} & CompareActions) {
  const { pick } = model;
  // While the picker has fewer than two machines, the old pair's figures would read as the new type's: hide them.
  const [pending, setPending] = useState(false);
  return (
    <EntityShell nav={nav} title={title}>
      {pending ? null : <Verdict verdict={model.verdict} whyLabel={model.words.why} />}
      <ComparePicker
        // A new pair, a new start or the type list arriving starts the row again.
        key={`${pick.a}|${pick.b}|${start ?? ''}|${(kinds ?? []).map((kind) => kind.name).join()}`}
        kinds={kinds ?? [{ name: '', codes: pick.options.map((option) => option.key) }]}
        pair={{ a: pick.a, b: pick.b }}
        start={start}
        onPick={onPick}
        onPending={setPending}
      />
      {pending ? null : <Figures model={model} onAddFocus={onAddFocus} />}
    </EntityShell>
  );
}
