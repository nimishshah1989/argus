/* eslint-disable i18next/no-literal-string -- routes, class names and icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { TravelClaim, TravelMine, TravelTrip } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Icon } from '../../../ui/v2/icons.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { loadedOf } from './loaded.js';
import { DeskFrame } from '../desk/Frame.js';
import { downloadClaimPdf, useMine, useRemoveTrip, useSend } from './api.js';
import { fileSlug, inr, kmText } from './model.js';
import { TRAVEL_TEAM_PATH } from './paths.js';
import { MonthBar, RefusedNotice, StateLine, StepsCard, TripsTable } from './parts.js';
import { TripForm } from './trip-form.js';

import { plantToday, thisMonthOf, useMonth, usePerson } from './month.js';
/** "For:" — a supervisor picks whose trips these are (workers without a login of their own). */
function ForPicker({
  mine,
  onPerson,
}: {
  mine: TravelMine;
  onPerson: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  if (mine.people.length === 0) return null;
  return (
    <div className="v2-travel-for">
      <SelectField
        label={t('travel.for')}
        all={t('travel.forMe')}
        value={mine.claim.mine ? '' : mine.claim.person.id}
        options={mine.people.map((p) => ({ key: p.id, label: p.name }))}
        onChange={(key) => onPerson(key || null)}
      />
    </div>
  );
}

export function PdfButton({ claim }: { claim: TravelClaim }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (!claim.id || claim.trips.length === 0) return null;
  const id = claim.id;
  return (
    <>
      <Button
        tier="secondary"
        icon="download"
        small
        onClick={() => {
          setFailed(false);
          downloadClaimPdf(
            id,
            `conveyance-${fileSlug(claim.person.name)}-${claim.month}.pdf`,
          ).catch(() => setFailed(true));
        }}
      >
        {t('travel.pdf')}
      </Button>
      {failed ? <ErrorNotice error={t('travel.pdfFailed')} /> : null}
    </>
  );
}

function SendBar({ claim }: { claim: TravelClaim }) {
  const { t } = useTranslation();
  const send = useSend();
  const [remark, setRemark] = useState(claim.remark ?? '');
  if (!claim.canSend) return null;
  return (
    <section className="v2-card v2-pad v2-travel-sign" aria-label={t('travel.send')}>
      {send.isError ? <ErrorNotice error={describeFailure(send.error)} /> : null}
      <div className="v2-travel-foot">
        <label className="v2-travel-field v2-travel-inline">
          <span>{t('travel.remark')}</span>
          <input value={remark} maxLength={300} onChange={(e) => setRemark(e.target.value)} />
        </label>
        <p className="v2-travel-worth">
          {t('travel.summary', {
            count: claim.totals.trips,
            km: kmText(claim.totals.km),
            amount: inr(claim.totals.amountPaise),
          })}
        </p>
        <Button
          primary
          disabled={send.isPending}
          onClick={() =>
            send.mutate({
              month: claim.month,
              ...(remark.trim() ? { remark: remark.trim() } : {}),
              ...(claim.mine ? {} : { personId: claim.person.id }),
            })
          }
        >
          {claim.status === 'refused' ? t('travel.sendAgain') : t('travel.send')}
        </Button>
      </div>
    </section>
  );
}

/**
 * The month's own buttons on each trip row the reader may change: Edit opens it in the form, Remove takes it out.
 * A supervisor sees them only on the trips they logged themselves (the server's rule).
 */
function useTripActions(changeable: readonly string[], onEdit: (trip: TravelTrip) => void) {
  const { t } = useTranslation();
  const remove = useRemoveTrip();
  const actions = (trip: TravelTrip) =>
    !changeable.includes(trip.id) ? null : (
      <span className="v2-row-buttons">
        <Button small tier="ghost" onClick={() => onEdit(trip)}>
          {t('travel.edit')}
        </Button>
        <Button
          small
          tier="ghost"
          disabled={remove.isPending}
          onClick={() => remove.mutate(trip.id)}
        >
          {t('travel.remove')}
        </Button>
      </span>
    );
  return { actions, error: remove.isError ? describeFailure(remove.error) : null };
}

function MineBody(props: {
  mine: TravelMine;
  onMonth: (month: string) => void;
  onPerson: (person: string | null) => void;
}) {
  const { mine, onMonth, onPerson } = props;
  const { claim, rates, routes } = mine;
  const [editing, setEditing] = useState<TravelTrip | null>(null);
  const trip = useTripActions(claim.changeable, setEditing);
  const today = plantToday();
  return (
    <div className="v2-stack v2-travel">
      <MonthBar
        month={claim.month}
        thisMonth={thisMonthOf(claim.month)}
        onMonth={onMonth}
        state={<StateLine claim={claim} />}
        aside={<ForPicker mine={mine} onPerson={onPerson} />}
      />
      <RefusedNotice claim={claim} />
      {claim.canEdit ? (
        <TripForm
          key={`${claim.person.id}-${editing?.id ?? 'new'}`}
          forPerson={claim.mine ? null : claim.person.id}
          onSaved={(saved) => (saved === claim.month ? undefined : onMonth(saved))}
          today={claim.month === today.slice(0, 7) ? today : `${claim.month}-01`}
          rates={rates}
          routes={routes}
          editing={editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {trip.error ? <ErrorNotice error={trip.error} /> : null}
      <TripsTable claim={claim} {...(claim.canEdit ? { actions: trip.actions } : {})} />
      <SendBar claim={claim} />
      <StepsCard claim={claim} />
    </div>
  );
}

/** The page's own buttons, in the Desk head's action slot: the team's claims (for signers) and the printed form. */
function MineActions({ mine }: { mine: TravelMine }) {
  const { t } = useTranslation();
  return (
    <>
      {mine.people.length > 0 ? (
        <Link className={tierClass('secondary')} to={TRAVEL_TEAM_PATH}>
          <Icon name="list" size={16} />
          {t('travel.openTeam')}
        </Link>
      ) : null}
      <PdfButton claim={mine.claim} />
    </>
  );
}

/** `/desk/travel`: log a trip, see the month's trips and their total, send the month, download the form. */
export function TravelMinePage(): ReactNode {
  const { t } = useTranslation();
  const [month, setMonth] = useMonth();
  const [person, setPerson] = usePerson();
  const read = useMine(month, person);
  const other = read.data && !read.data.claim.mine ? read.data.claim.person.name : null;
  return (
    <DeskFrame
      title={other ? `${t('travel.title')} · ${other}` : t('travel.title')}
      current="mine"
      actions={read.data ? <MineActions mine={read.data} /> : null}
    >
      <ScreenStates loaded={loadedOf(read)}>
        {(mine) => (
          // a new person or month starts with a fresh form: nothing typed for one month is saved into another
          <MineBody
            key={`${mine.claim.person.id}-${mine.claim.month}`}
            mine={mine}
            onMonth={setMonth}
            onPerson={setPerson}
          />
        )}
      </ScreenStates>
    </DeskFrame>
  );
}
