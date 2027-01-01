import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TravelRates } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { useRates, useSaveRates } from './api.js';
import { loadedOf } from './loaded.js';
import './travel.css';

const typed = (paise: number | null): string => (paise === null ? '' : (paise / 100).toFixed(2));

/** `3.75` → 375; empty → null (the vehicle is off); anything else → undefined (not valid). */
function paiseOf(text: string): number | null | undefined {
  const clean = text.trim().replace(',', '.');
  if (clean === '') return null;
  const value = Number(clean);
  const paise = Math.round(value * 100);
  // at least one paisa after rounding, as the server asks
  if (!Number.isFinite(value) || paise < 1 || value > 1000) return undefined;
  return paise;
}

function RatesForm({ rates }: { rates: TravelRates }) {
  const { t } = useTranslation();
  const save = useSaveRates();
  const [two, setTwo] = useState(typed(rates.twoWheeler));
  const [four, setFour] = useState(typed(rates.fourWheeler));
  const next = { twoWheeler: paiseOf(two), fourWheeler: paiseOf(four) };
  const valid = next.twoWheeler !== undefined && next.fourWheeler !== undefined;
  return (
    <Panel title={t('travel.rates.title')} sub={t('travel.rates.sub')}>
      <div className="v2-travel-form">
        <div className="v2-travel-grid">
          <label className="v2-travel-field">
            <span>{t('travel.rates.two')}</span>
            <input
              inputMode="decimal"
              value={two}
              maxLength={7}
              onChange={(e) => setTwo(e.target.value)}
            />
          </label>
          <label className="v2-travel-field">
            <span>{t('travel.rates.four')}</span>
            <input
              inputMode="decimal"
              value={four}
              maxLength={7}
              onChange={(e) => setFour(e.target.value)}
            />
          </label>
        </div>
        <p className="v2-sub">{t('travel.rates.off')}</p>
        {save.isError ? <ErrorNotice error={describeFailure(save.error)} /> : null}
        <div className="v2-travel-foot">
          <p className="v2-travel-worth" role="status">
            {save.isSuccess ? t('travel.rates.saved') : ''}
          </p>
          <Button
            primary
            disabled={!valid || save.isPending}
            onClick={() =>
              valid &&
              save.mutate({
                twoWheeler: next.twoWheeler ?? null,
                fourWheeler: next.fourWheeler ?? null,
              })
            }
          >
            {t('travel.rates.save')}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

/** Settings > Travel rates (ADR 0420 point 2): what a trip is paid per km, per vehicle. */
export function TravelRatesView() {
  const read = useRates();
  return (
    <ScreenStates loaded={loadedOf(read)}>{(rates) => <RatesForm rates={rates} />}</ScreenStates>
  );
}
