import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { FloorLive, FloorLivePerson } from '@uptimo/shared';
import { tierClass } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import {
  choices,
  clock,
  filterPeople,
  isOlder,
  newestVersion,
  maybeNoSignal,
  personPath,
  statusTone,
  statusWord,
  type Filters,
  type Words,
} from './model.js';

const HEAD = ['person', 'cell', 'now', 'since', 'heard', 'battery', 'phone', 'app'] as const;

function phoneText(p: FloorLivePerson): string {
  if (!p.phone) return '–';
  return (
    [p.phone.model, p.phone.android ? `Android ${p.phone.android}` : null]
      .filter(Boolean)
      .join(' · ') || '–'
  );
}

function AppCell({ p, newest, t }: { p: FloorLivePerson; newest: string | null; t: Words }) {
  const version = p.phone?.appVersion ?? null;
  return (
    <td>
      {version ?? '–'}
      {isOlder(version, newest) ? <span className="v2-fp-tag">{t('fphone.oldApp')}</span> : null}
    </td>
  );
}

function Row({
  p,
  live,
  newest,
  t,
}: {
  p: FloorLivePerson;
  live: FloorLive;
  newest: string | null;
  t: Words;
}) {
  const tz = live.timeZone;
  return (
    <tr data-status={p.status}>
      <th scope="row">{p.name}</th>
      <td>{p.cell ?? '–'}</td>
      <td>
        <span className={`v2-pill ${statusTone(p.status)}`}>{statusWord(p, live.now, t)}</span>
      </td>
      <td>{clock(p.since, tz)}</td>
      <td>
        {clock(p.lastHeard, tz)}
        {maybeNoSignal(p) ? <span className="v2-fp-tag">{t('fphone.noSignal')}</span> : null}
      </td>
      <td>{p.battery === null ? '–' : `${p.battery}%`}</td>
      <td>{phoneText(p)}</td>
      <AppCell p={p} newest={newest} t={t} />
      <td>
        <Link className={tierClass('ghost', true)} to={personPath(p.personId)}>
          {t('fphone.open')}
        </Link>
      </td>
    </tr>
  );
}

function NoPhoneRow({
  p,
  t,
  canLink,
  linkTo,
}: {
  p: FloorLive['noPhonePeople'][number];
  t: Words;
  canLink: boolean;
  linkTo: (id: string) => string;
}) {
  return (
    <tr data-status="no_phone">
      <th scope="row">{p.name}</th>
      <td>{p.cell ?? '–'}</td>
      <td>
        <span className="v2-pill v2-pill-neutral">{t('fphone.status.no_phone')}</span>
      </td>
      <td>–</td>
      <td>–</td>
      <td>–</td>
      <td>–</td>
      <td>–</td>
      <td>
        {canLink ? (
          <Link className={tierClass('ghost', true)} to={linkTo(p.personId)}>
            {t('fphone.linkPhone')}
          </Link>
        ) : null}
      </td>
    </tr>
  );
}

function FilterRow({
  live,
  f,
  setF,
  t,
}: {
  live: FloorLive;
  f: Filters;
  setF: (f: Filters) => void;
  t: Words;
}) {
  const shifts = choices(live.people.map((p) => p.shift?.code));
  const cells = choices([
    ...live.people.map((p) => p.cell),
    ...live.noPhonePeople.map((p) => p.cell),
  ]);
  const opts = (xs: string[]) => xs.map((key) => ({ key, label: key }));
  return (
    <div className="v2-fp-filters">
      <SelectField
        label={t('fphone.filter.shift')}
        all={t('fphone.filter.all')}
        value={f.shift}
        options={opts(shifts)}
        onChange={(shift) => setF({ ...f, shift })}
      />
      <SelectField
        label={t('fphone.col.cell')}
        all={t('fphone.filter.all')}
        value={f.cell}
        options={opts(cells)}
        onChange={(cell) => setF({ ...f, cell })}
      />
    </div>
  );
}

/** S76's table: everyone on the shift, problems first, then by cell; people with no phone last, with Link phone. */
export function EveryoneTable({
  live,
  t,
  canLink,
  linkTo,
}: {
  live: FloorLive;
  t: Words;
  canLink: boolean;
  linkTo: (id: string) => string;
}) {
  const [f, setF] = useState<Filters>({ shift: '', cell: '' });
  const rows = filterPeople(live.people, f);
  const newest = newestVersion(live.people.map((p) => p.phone?.appVersion ?? null));
  const noPhone = f.shift ? [] : live.noPhonePeople.filter((p) => !f.cell || p.cell === f.cell);
  return (
    <Panel title={t('fphone.everyone')}>
      <FilterRow live={live} f={f} setF={setF} t={t} />
      <table className="v2-table v2-fp-table">
        <thead>
          <tr>
            {HEAD.map((key) => (
              <th key={key} scope="col">
                {t(`fphone.col.${key}`)}
              </th>
            ))}
            <th scope="col" aria-label={t('fphone.open')} />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <Row key={p.personId} p={p} live={live} newest={newest} t={t} />
          ))}
          {noPhone.map((p) => (
            <NoPhoneRow key={p.personId} p={p} t={t} canLink={canLink} linkTo={linkTo} />
          ))}
        </tbody>
      </table>
      <p className="v2-fp-foot">{t('fphone.table.note')}</p>
    </Panel>
  );
}
