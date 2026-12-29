import { useTranslation } from 'react-i18next';
import type { PersonAdmin } from '@uptimo/shared/people';
import { landingPath } from '../../../roles.js';
import { changedSubs } from './areas.js';
import { usePersonDraft, type PersonProps } from './person-draft.js';
import { useRunPlan } from './access-save.js';
import { PersonLogin } from './person-login.js';
import { PersonAreas } from './person-areas.js';
import { PersonDetails } from './person-details.js';
import './people.css';
import { LEVELS, baseOfLevel, type Level } from './levels.js';

const LANDS: Record<string, string> = {
  '/desk/mine': 'people.lands.desk',
  '/desk': 'people.lands.desk',
  '/analytics/today': 'people.lands.today',
  '/floor/mine': 'people.lands.floor',
  '/floor': 'people.lands.floor',
};

function LevelPick({ level, onPick }: { level: Level | null; onPick: (level: Level) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset className="v2-crud-field">
      <legend>{t('people.level')}</legend>
      <div className="v2-people-levels">
        {LEVELS.map((key) => (
          <label key={key} className="v2-target v2-people-level">
            <input
              type="radio"
              name="person-level"
              checked={key === level}
              onChange={() => onPick(key)}
            />
            {key === 'engineer' ? t('people.level.engineer') : t(`people.role.${key}`)}
          </label>
        ))}
      </div>
      <p className="v2-sub">{t('people.level.hint')}</p>
    </fieldset>
  );
}

/** Who a level change reaches: only this person (default), or everyone on the level, named before saving. */
function Scope(p: {
  everyone: boolean;
  setEveryone: (on: boolean) => void;
  levelName: string;
  person: PersonAdmin;
  others: { id: string; name: string }[];
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="v2-crud-field v2-people-scope">
      <legend>{t('people.scope.title')}</legend>
      <label className="v2-target">
        <input
          type="radio"
          name="scope"
          checked={!p.everyone}
          onChange={() => p.setEveryone(false)}
        />
        {t('people.scope.only', { name: p.person.name })}
      </label>
      <label className="v2-target">
        <input
          type="radio"
          name="scope"
          checked={p.everyone}
          onChange={() => p.setEveryone(true)}
        />
        {t('people.scope.everyone', { level: p.levelName, count: p.others.length })}
      </label>
      {p.everyone ? (
        <p className="v2-sub">
          {t('people.scope.names', { names: p.others.map((o) => o.name).join(', ') || '—' })}
        </p>
      ) : null}
    </fieldset>
  );
}

type Draft = ReturnType<typeof usePersonDraft>;

/** Where the person lands, what Save changes, and (for a level change) who it reaches. */
function Notes({ d, p, levelName }: { d: Draft; p: PersonProps; levelName: (l: Level) => string }) {
  const { t } = useTranslation();
  const changes = changedSubs(d.startGrants, d.grants).map((key) => t(`people.sub.${key}`));
  const lands = LANDS[landingPath(d.level ? baseOfLevel(d.level) : (d.login?.role ?? ''))];
  return (
    <>
      {lands ? <p className="v2-sub">{t('people.lands', { where: t(lands) })}</p> : null}
      {changes.length > 0 ? (
        <p className="v2-sub">{t('people.changes', { list: changes.join(', ') })}</p>
      ) : null}
      {d.differs && d.login && d.level ? (
        <Scope
          everyone={d.everyone}
          setEveryone={d.setEveryone}
          levelName={levelName(d.level)}
          person={p.person}
          others={d.others}
        />
      ) : null}
    </>
  );
}

function Head({ d, p }: { d: Draft; p: PersonProps }) {
  const { t } = useTranslation();
  const facts = [t(`people.team.${p.person.team}`), p.person.title, p.person.phone];
  return (
    <>
      <h2 className="v2-h2">{p.person.name}</h2>
      <p className="v2-sub">{facts.filter(Boolean).join(' · ')}</p>
      <PersonDetails person={p.person} onOff={p.onClose} />
      {d.now && !d.now.level && d.now.role ? (
        <p className="v2-sub">{t('people.ownRights', { name: d.now.role.name ?? '' })}</p>
      ) : null}
    </>
  );
}

/**
 * One person as a full page (S81, ADR 0170): their level, their login, and the four access switches. Nothing is sent
 * until Save, and a change that would reach other people says who before it is saved.
 */
export function PersonPage(p: PersonProps) {
  const { t } = useTranslation();
  const d = usePersonDraft(p);
  const run = useRunPlan(() => d.setSaved(true));
  const levelName = (key: Level) =>
    key === 'engineer' ? t('people.level.engineer') : t(`people.role.${key}`);
  const save = () =>
    d.login &&
    run.mutate({ plan: d.plan, login: d.login, person: p.person, roles: p.roles, name: levelName });
  return (
    <article className="v2-people-person">
      <Head d={d} p={p} />
      {/* a level reads as picked only while the switches match it exactly; clicking it again restores it */}
      <LevelPick level={d.differs ? null : d.level} onPick={d.pick} />
      <PersonLogin
        person={p.person}
        login={d.login}
        level={d.level}
        roles={p.roles}
        grants={d.grants}
      />
      <PersonAreas
        grants={d.grants}
        keep={d.keep}
        disabled={!d.login || !d.level}
        onChange={d.edit}
      />
      <Notes d={d} p={p} levelName={levelName} />
      {run.error ? <p role="alert">{run.error.message}</p> : null}
      {d.saved ? <p role="status">{t('people.saved')}</p> : null}
      <div className="v2-people-actions">
        <button
          type="button"
          className="v2-btn v2-btn-primary"
          disabled={d.plan.kind === 'none' || run.isPending || !d.login}
          onClick={save}
        >
          {t('people.save')}
        </button>
        <button type="button" className="v2-btn v2-btn-ghost" onClick={p.onClose}>
          {t('common.back')}
        </button>
      </div>
    </article>
  );
}
