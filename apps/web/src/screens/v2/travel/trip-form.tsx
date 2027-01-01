import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TravelRates, TravelRoute, TravelTrip, TravelVehicle } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { useSaveTrip } from './api.js';
import {
  draftAmount,
  draftBody,
  emptyDraft,
  inr,
  kmText,
  rateOf,
  withRoute,
  type TripDraft,
} from './model.js';
import './travel.css';

const PLACES = 'v2-travel-places';

function VehicleChoice(p: {
  value: TravelVehicle;
  rates: TravelRates;
  onChange: (v: TravelVehicle) => void;
}) {
  const { t } = useTranslation();
  const label = (key: TravelVehicle) => {
    const rate = rateOf(p.rates, key);
    const price =
      rate === null ? t('travel.noRate') : t('travel.rate', { rate: (rate / 100).toFixed(2) });
    return `${t(`travel.vehicle.${key}`)} · ${price}`;
  };
  const options = (['two_wheeler', 'four_wheeler'] as const)
    .filter((key) => rateOf(p.rates, key) !== null || key === p.value)
    .map((key) => ({ key, label: label(key) }));
  return (
    <div className="v2-travel-field">
      <span>{t('travel.vehicle')}</span>
      <Segmented
        label={t('travel.vehicle')}
        options={options}
        value={p.value}
        onChange={p.onChange}
      />
    </div>
  );
}

function TextField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  places?: boolean;
  numeric?: boolean;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className="v2-travel-field" data-wide={p.wide || undefined}>
      <span>{p.label}</span>
      <input
        value={p.value}
        list={p.places ? PLACES : undefined}
        inputMode={p.numeric ? 'decimal' : undefined}
        maxLength={p.numeric ? 6 : 60}
        onChange={(e) => p.onChange(e.target.value)}
      />
      {p.hint ? <small className="v2-sub">{p.hint}</small> : null}
    </label>
  );
}

/** The routes used before: one tap fills the places, the km and the vehicle. */
function RouteChips(p: {
  routes: readonly TravelRoute[];
  draft: TripDraft;
  onPick: (r: TravelRoute) => void;
}) {
  const { t } = useTranslation();
  if (p.routes.length === 0) return null;
  return (
    <div className="v2-travel-field" role="group" aria-label={t('travel.again')}>
      <span>{t('travel.again')}</span>
      <div className="v2-chips">
        {p.routes.map((r) => (
          <button
            key={`${r.from}→${r.to}`}
            type="button"
            className="v2-chip"
            aria-pressed={p.draft.from === r.from && p.draft.to === r.to}
            onClick={() => p.onPick(r)}
          >
            {`${r.from} → ${r.to} · ${kmText(r.kmEach)} km`}
          </button>
        ))}
      </div>
    </div>
  );
}

function Fields({ draft, set }: { draft: TripDraft; set: (part: Partial<TripDraft>) => void }) {
  const { t } = useTranslation();
  return (
    <div className="v2-travel-grid">
      <DateField label={t('travel.date')} value={draft.date} onChange={(date) => set({ date })} />
      <TextField
        label={t('travel.from')}
        value={draft.from}
        places
        onChange={(from) => set({ from })}
      />
      <TextField label={t('travel.to')} value={draft.to} places onChange={(to) => set({ to })} />
      <TextField
        label={t('travel.times')}
        value={draft.times}
        numeric
        hint={t('travel.times.hint')}
        onChange={(times) => set({ times })}
      />
      <TextField
        label={t('travel.kmEach')}
        value={draft.kmEach}
        numeric
        onChange={(kmEach) => set({ kmEach })}
      />
      <TextField
        label={t('travel.note')}
        value={draft.note}
        wide
        onChange={(note) => set({ note })}
      />
    </div>
  );
}

/** The form's first values: the trip being changed, or a new one on the vehicle used last. */
function startOf(
  editing: TravelTrip | null,
  today: string,
  rates: TravelRates,
  routes: readonly TravelRoute[],
) {
  if (!editing) {
    const fallback: TravelVehicle = rates.twoWheeler === null ? 'four_wheeler' : 'two_wheeler';
    return emptyDraft(today, routes[0]?.vehicle ?? fallback);
  }
  return {
    date: editing.date,
    from: editing.from,
    to: editing.to,
    times: String(editing.times),
    kmEach: String(editing.kmEach),
    vehicle: editing.vehicle,
    note: editing.note ?? '',
  };
}

export interface TripFormProps {
  today: string;
  rates: TravelRates;
  routes: readonly TravelRoute[];
  editing: TravelTrip | null;
  onDone: () => void;
  /** After a save, with the trip's month: the page moves there when it shows another month. */
  onSaved?: (month: string) => void;
  /** Logging for someone else ("For:"): their person id. */
  forPerson?: string | null;
}

/**
 * Log a trip (or change one): the routes used before first, then date, from, to, times, km each, vehicle with its
 * rate, and what the trip comes to before Save.
 */
export function TripForm(props: TripFormProps) {
  const { today, rates, routes, editing, onDone, onSaved, forPerson } = props;
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TripDraft>(() => startOf(editing, today, rates, routes));
  const save = useSaveTrip();
  const set = (part: Partial<TripDraft>) => setDraft((d) => ({ ...d, ...part }));
  const drafted = draftBody(draft);
  const body = drafted && forPerson ? { ...drafted, personId: forPerson } : drafted;
  const amount = draftAmount(draft, rates);
  const title = editing ? t('travel.edit') : t('travel.add');
  const submit = () =>
    body &&
    save.mutate(
      { id: editing?.id ?? null, body },
      {
        onSuccess: () => {
          setDraft(emptyDraft(today, draft.vehicle));
          onDone();
          onSaved?.(body.date.slice(0, 7));
        },
      },
    );
  const worth =
    body && amount !== null
      ? t('travel.worth', { km: kmText(body.times * body.kmEach), amount: inr(amount) })
      : t('travel.needs');
  return (
    <section className="v2-card v2-pad v2-travel-form" aria-label={title}>
      <h2 className="v2-h3">{title}</h2>
      {editing ? null : (
        <RouteChips
          routes={routes}
          draft={draft}
          onPick={(r) => setDraft((d) => withRoute(d, r))}
        />
      )}
      <Fields draft={draft} set={set} />
      <datalist id={PLACES}>
        {[...new Set(routes.flatMap((r) => [r.from, r.to]))].map((place) => (
          <option key={place} value={place} />
        ))}
      </datalist>
      <VehicleChoice value={draft.vehicle} rates={rates} onChange={(vehicle) => set({ vehicle })} />
      {save.isError ? <ErrorNotice error={describeFailure(save.error)} /> : null}
      <div className="v2-travel-foot">
        <p className="v2-travel-worth" aria-live="polite">
          {worth}
        </p>
        {editing ? <Button onClick={onDone}>{t('travel.cancel')}</Button> : null}
        <Button primary disabled={!body || amount === null || save.isPending} onClick={submit}>
          {editing ? t('travel.saveChange') : t('travel.save')}
        </Button>
      </div>
    </section>
  );
}
