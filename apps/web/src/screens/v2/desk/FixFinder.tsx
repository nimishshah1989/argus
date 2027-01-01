/* eslint-disable i18next/no-literal-string -- prop values, ids and classes only; every visible string goes through t() */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChoiceControl } from '../../../ui/v2/choice-control.js';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fixSearchReplySchema, type FixSearchCase } from '@uptimo/shared/fix-search';
import { getConfig, getMe, type Machine } from '../../../api.js';
import { http } from '../../../data/index.js';
import { tierClass } from '../../../ui/v2/button.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { Icon } from '../../../ui/v2/icons.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { Notice } from '../../../ui/v2/notice.js';
import { SpeakToFill } from '../../../ui/v2/speak-field.js';
import { EntityShell } from '../entity/EntityShell.js';
import { DeskWho, useDeskNav } from './Frame.js';
import { ManualAnswer } from '../manual/ManualAnswer.js';
import { fixDay, fixGroups, fixPageHref, fixSearchUrl, type FixGroup } from './fix-model.js';
import './fix-finder.css';

/**
 * `/desk/fix` (Bhaven's review row 86, ADR 0202): the Fix Finder, moved into the Desk and built for a phone. One big
 * box for the problem, the machine (filled in when a ticket opens it), and the past fixes as cards: this machine
 * first, then machines of its type, then the rest. A card opens its breakdown. `?machine=<id>&q=<words>` fill the form.
 */
export function DeskFixPage(): ReactNode {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const nav = useDeskNav(role);
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const [words, setWords] = useState(params.get('q') ?? '');
  const machine = params.get('machine') ?? '';
  const asked = params.get('q') ?? '';
  const url = fixSearchUrl(asked, machine);
  const found = useQuery({
    queryKey: ['fix-search', asked.trim(), machine],
    queryFn: async () => fixSearchReplySchema.parse(await http<unknown>(url!)),
    enabled: url !== null,
    staleTime: 60_000,
  });
  const go = (next: { q?: string; machineId?: string }) =>
    navigate(fixPageHref({ q: next.q ?? words, machineId: next.machineId ?? machine }), {
      replace: true,
    });
  const machines = [...(config.data?.machines ?? [])].sort((a, b) => a.code.localeCompare(b.code));
  return (
    <DeskWho>
      <EntityShell nav={nav} title={t('fixFind.title')}>
        <div className="v2-desk v2-fix">
          <p className="v2-sub">{t('fixFind.sub')}</p>
          <FixForm
            words={words}
            setWords={setWords}
            machine={machine}
            machines={machines}
            go={go}
          />
          <ManualAnswer machineId={machine} question={asked} role={role} />
          <Results
            url={url}
            loading={found.isPending && url !== null}
            failed={found.isError}
            groups={found.data ? fixGroups(found.data) : []}
            total={found.data?.cases.length ?? 0}
          />
        </div>
      </EntityShell>
    </DeskWho>
  );
}

/** The search box, the machine and the Search button: words search on Search, a machine searches as soon as it is picked. */
function FixForm(p: {
  words: string;
  setWords: (words: string) => void;
  machine: string;
  machines: Machine[];
  go: (next: { q?: string; machineId?: string }) => void;
}) {
  const { t } = useTranslation();
  const { words, setWords, machine, machines, go } = p;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    go({ q: words });
  };
  return (
    <form className="v2-fix-form" role="search" onSubmit={submit}>
      <label className="v2-fix-field">
        <span>{t('fixFind.problem')}</span>
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={words}
          placeholder={t('fixFind.placeholder')}
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      <SpeakToFill
        fieldName={t('fixFind.problem')}
        hint={false}
        onUse={(spoken) => {
          const said = spoken.original ?? spoken.text;
          setWords(said);
          go({ q: said });
        }}
      />
      <div className="v2-fix-field">
        <label htmlFor="fix-machine">{t('fixFind.machine')}</label>
        <ChoiceControl
          id="fix-machine"
          value={machine}
          options={machines.map((item) => ({
            value: item.id,
            label: item.category ? `${item.code} · ${item.category}` : item.code,
          }))}
          empty={t('fixFind.anyMachine')}
          onChange={(machineId) => go({ machineId })}
        />
      </div>
      <button type="submit" className={tierClass('primary')}>
        {t('fixFind.search')}
      </button>
    </form>
  );
}

function Results(p: {
  url: string | null;
  loading: boolean;
  failed: boolean;
  groups: FixGroup[];
  total: number;
}) {
  const { t } = useTranslation();
  if (p.url === null) return <p className="v2-fix-note">{t('fixFind.start')}</p>;
  if (p.loading)
    return (
      <p className="v2-fix-note" aria-busy="true">
        {t('fixFind.loading')}
      </p>
    );
  if (p.failed) return <Notice tone="loss" title={t('fixFind.failed')} />;
  if (p.total === 0) return <p className="v2-fix-note">{t('fixFind.none')}</p>;
  return (
    <div className="v2-fix-results" aria-live="polite">
      <p className="v2-sub">{t('fixFind.count', { count: p.total })}</p>
      {p.groups.map((group) => (
        <section
          key={group.where}
          className="v2-fix-group"
          aria-label={t(`fixFind.where.${group.where}`)}
        >
          <h2 className="v2-h2">{t(`fixFind.where.${group.where}`)}</h2>
          <ol className="v2-fix-cards">
            {group.cases.map((item) => (
              <li key={item.ticketId}>
                <FixCard item={item} />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function FixCard({ item }: { item: FixSearchCase }) {
  const { t } = useTranslation();
  const said = (text: string) => (text.trim() ? text : t('fixFind.notWritten'));
  return (
    <article className="v2-fix-card">
      <span className="v2-fix-card-top">
        <EntityChip kind="machine" id={item.machineId} label={item.machineCode} />
        <span>{fixDay(item.date)}</span>
        {item.where === 'this-machine' && item.match === 100 ? null : (
          <span className="v2-fix-match">{t('fixFind.match', { match: item.match })}</span>
        )}
      </span>
      <strong className="v2-fix-problem">
        <span className="v2-fix-problem-icon" aria-hidden="true">
          <Icon name="wrench" size={16} />
        </span>
        {item.problem}
      </strong>
      <dl className="v2-fix-facts">
        <div>
          <dt>{t('fixFind.action')}</dt>
          <dd>{said(item.action)}</dd>
        </div>
        <div>
          <dt>{t('fixFind.spares')}</dt>
          <dd>{said(item.spares)}</dd>
        </div>
        <div>
          <dt>{t('fixFind.who')}</dt>
          <dd>{said(item.doneBy)}</dd>
        </div>
        <div>
          <dt>{t('fixFind.hours')}</dt>
          <dd>{formatMinutes(Math.round(item.hours * 60))}</dd>
        </div>
      </dl>
      <Link className="v2-fix-open" to={`/desk/${item.ticketId}`}>
        {t('fixFind.openCase')}
      </Link>
    </article>
  );
}
