import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { leaveThisPhone } from '../../../ui/v2/account-sheet.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getRules, makeScreenCode, pairThisScreen, RULES_KEY, unlinkPhone } from './api.js';
import { Crumb } from './Frame.js';
import { clock, CODES_PATH, dayMonth, type Words } from './model.js';

function ScreenList({ t }: { t: Words }) {
  const client = useQueryClient();
  const reply = useQuery({ queryKey: RULES_KEY, queryFn: getRules });
  const unlink = useMutation({
    mutationFn: unlinkPhone,
    onSuccess: () => void client.invalidateQueries({ queryKey: RULES_KEY }),
  });
  if (reply.isPending) return <Skeleton blocks={1} />;
  if (reply.isError) return <ErrorState onRetry={() => void reply.refetch()} />;
  const seen = (at: string | null) =>
    at
      ? t('fphone.screens.seen', { when: `${dayMonth(at, 'UTC')} ${clock(at, 'UTC')}` })
      : t('fphone.screens.never');
  return (
    <Panel title={t('fphone.screens.list')}>
      {reply.data.screens.length === 0 ? (
        <p className="v2-sub">{t('fphone.screens.none')}</p>
      ) : null}
      {reply.data.screens.map((s) => (
        <div key={s.id} className="v2-fp-rule">
          <span>
            <span className="v2-fp-block">{s.label}</span>
            <span className="v2-fp-block v2-fp-why">{seen(s.lastSeenAt)}</span>
          </span>
          <Button small disabled={unlink.isPending} onClick={() => unlink.mutate(s.id)}>
            {t('fphone.phone.unlink')}
          </Button>
        </div>
      ))}
    </Panel>
  );
}

/** The gate screen's setup: name this screen, make it a code screen, and see the ones already linked. */
export function ScreensView() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const navigate = useNavigate();
  const [label, setLabel] = useState('');
  const make = useMutation({
    // The screen keeps only its own device token: the person who set it up is signed out of it at once.
    mutationFn: async () => {
      await pairThisScreen((await makeScreenCode(label.trim())).code);
      await leaveThisPhone();
    },
    onSuccess: () => navigate(CODES_PATH),
  });
  return (
    <div className="v2-crud v2-fp-rules">
      <Crumb />
      <h2 className="v2-h2">{t('fphone.screens.title')}</h2>
      <p className="v2-sub">{t('fphone.screens.sub')}</p>
      <section className="v2-card v2-pad">
        <label className="v2-crud-field">
          {t('fphone.screens.label')}
          <input maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <div className="v2-fp-actions">
          <Button primary disabled={!label.trim() || make.isPending} onClick={() => make.mutate()}>
            {t('fphone.screens.make')}
          </Button>
        </div>
        <ErrorNotice error={make.error ? t('fphone.error', { message: make.error.message }) : ''} />
      </section>
      <ScreenList t={tr} />
    </div>
  );
}
