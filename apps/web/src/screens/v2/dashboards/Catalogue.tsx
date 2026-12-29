import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DashboardItem } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { Role } from '@uptimo/domain';
import { WIDGETS, mayOpen, type WidgetDef, type WidgetKind } from '@uptimo/domain/widgets';
import { searchRank } from '@uptimo/domain/search';
import { Button } from '../../../ui/v2/button.js';
import { DashQuiet } from '../../../ui/v2/dash-grid.js';

const GROUPS = ['live', 'insight', 'figure'] as const;

/** The widgets a role may add, each with its name and question in the reader's language, kept by what was typed. */
export function catalogueFor(
  role: Role,
  query: string,
  t: (key: string) => string,
): { def: WidgetDef; title: string; question: string }[] {
  const all = WIDGETS.filter((def) => mayOpen(def, role)).map((def) => ({
    def,
    title: t(`wdg.t.${def.key}`),
    question: t(`wdg.q.${def.key}`),
  }));
  return searchRank(all, query, (each) => [each.title, each.question]);
}

function Entry({
  entry,
  onBoard,
  onAdd,
}: {
  entry: ReturnType<typeof catalogueFor>[number];
  onBoard: boolean;
  onAdd: (widget: string, shape: WidgetKind) => void;
}) {
  const { t } = useTranslation();
  const { def, title, question } = entry;
  return (
    <li className="v2-dash-entry">
      <strong className="v2-h2">{title}</strong>
      <p className="v2-sub">{question}</p>
      <p className="v2-dash-quiet">
        {t('dsh.cat.needs')}: {t(`wdg.cov.${def.coverage}` as MessageKey)}
        {onBoard ? ` · ${t('dsh.cat.added')}` : ''}
      </p>
      <div>
        {def.shapes.map((shape) => (
          <Button key={shape.kind} onClick={() => onAdd(def.key, shape.kind)}>
            {t('dsh.cat.addAs', { kind: t(`dsh.kind.${shape.kind}` as MessageKey) })}
          </Button>
        ))}
      </div>
    </li>
  );
}

/**
 * The catalogue (ADR 0120): every card the reader's role may add, by what it reads, with the question it answers and
 * what the plant must have recorded for it to say anything. A card is added in the shape picked and stays editable.
 */
export function Catalogue({
  role,
  items,
  onAdd,
}: {
  role: Role;
  items: readonly DashboardItem[];
  onAdd: (widget: string, shape: WidgetKind) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const words = (key: string) => t(key as MessageKey);
  const all = catalogueFor(role, '', words).length;
  const found = catalogueFor(role, query, words);
  const used = new Set(items.map((item) => item.widget));
  return (
    <div className="v2-dash-form">
      <label className="v2-dash-field">
        {t('dsh.cat.search', { n: all })}
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {found.length === 0 ? <DashQuiet>{t('dsh.cat.none')}</DashQuiet> : null}
      {GROUPS.map((group) => {
        const entries = found.filter((each) => each.def.source.type === group);
        return entries.length === 0 ? null : (
          <section key={group} aria-label={t(`dsh.cat.group.${group}` as MessageKey)}>
            <h3 className="v2-h2">{t(`dsh.cat.group.${group}` as MessageKey)}</h3>
            <ul className="v2-dash-catalogue">
              {entries.map((entry) => (
                <Entry
                  key={entry.def.key}
                  entry={entry}
                  onBoard={used.has(entry.def.key)}
                  onAdd={onAdd}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
