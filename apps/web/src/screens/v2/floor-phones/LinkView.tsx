import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import type { FloorPersonLog } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getPerson, makeLinkCode } from './api.js';
import { Crumb } from './Frame.js';
import { countdown, personPath, spacedCode, type Words } from './model.js';
import { Qr } from './qr.js';

/** A second's tick while a code is showing, for the countdown. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** What the phone said when it linked: its model and whether the phone check passed. */
function linkedText(log: FloorPersonLog, t: Words): string {
  const check = [...log.lines].reverse().find((l) => l.type === 'phone_check');
  const failed = (check?.data.failed as string[] | undefined) ?? [];
  const checkText = !check
    ? ''
    : check.data.passed
      ? t('fphone.link.checkOk')
      : t('fphone.link.checkBad', { failed: failed.join(', ') });
  return t('fphone.link.done', {
    model: log.phone?.model ?? '–',
    android: log.phone?.android ?? '–',
    check: checkText,
  });
}

function Code({
  name,
  code,
  expiresAt,
  again,
  t,
}: {
  name: string;
  code: { code: string; qr: string };
  expiresAt: string;
  again: () => void;
  t: Words;
}) {
  const left = Date.parse(expiresAt) - useNow();
  return (
    <section className="v2-card v2-pad v2-fp-link">
      {left > 0 ? (
        <Qr text={code.qr} label={t('fphone.codes.qr', { text: spacedCode(code.code) })} />
      ) : null}
      <p>{t('fphone.link.ask', { name })}</p>
      <p className="v2-fp-why">
        {left > 0
          ? t('fphone.link.left', { left: countdown(left), code: spacedCode(code.code) })
          : t('fphone.link.expired')}
      </p>
      <p className="v2-fp-why">{t('fphone.link.replace', { name })}</p>
      <Button onClick={again}>{t('fphone.link.again')}</Button>
    </section>
  );
}

type Make = ReturnType<
  typeof useMutation<{ code: string; qr: string; expiresAt: string }, Error, void>
>;

/** How long "Linked" stays on screen before the page goes back to the person's log by itself. */
const BACK_AFTER_MS = 4000;

function LinkBody({
  log,
  linked,
  make,
  t,
}: {
  log: FloorPersonLog;
  linked: boolean;
  make: Make;
  t: Words;
}) {
  const navigate = useNavigate();
  const name = log.person.name;
  const to = personPath(log.person.id);
  useEffect(() => {
    if (!linked) return undefined;
    const timer = setTimeout(() => navigate(to), BACK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [linked, navigate, to]);
  return (
    <div className="v2-crud">
      <Crumb extra={name} />
      <h2 className="v2-h2">{t('fphone.link.title', { name })}</h2>
      <p className="v2-sub">{t('fphone.link.sub')}</p>
      {make.data && !linked ? (
        <Code
          name={name}
          code={make.data}
          expiresAt={make.data.expiresAt}
          again={() => make.mutate()}
          t={t}
        />
      ) : null}
      <ErrorNotice error={make.error ? t('fphone.error', { message: make.error.message }) : ''} />
      <section className="v2-card v2-pad v2-fp-link">
        <p>{linked ? linkedText(log, t) : t('fphone.link.waiting')}</p>
        {linked ? <p className="v2-sub">{t('fphone.link.goingBack')}</p> : null}
        {linked ? (
          <Button primary onClick={() => navigate(personPath(log.person.id))}>
            {t('fphone.link.back')}
          </Button>
        ) : null}
      </section>
    </div>
  );
}

/** S78: a 10-minute QR the person scans with Uptimo Floor; the page says when the phone has linked. */
export function LinkView() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const { id = '' } = useParams();
  const before = useRef<string | null | undefined>(undefined);
  const make = useMutation({ mutationFn: () => makeLinkCode(id) });
  const log = useQuery({
    queryKey: ['floor-phones', 'link', id],
    queryFn: () => getPerson(id),
    refetchInterval: 3000,
  });
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    make.mutate();
  }, [make]);
  if (log.data && before.current === undefined) before.current = log.data.phone?.id ?? null;
  if (log.isPending) return <Skeleton blocks={2} />;
  if (log.isError) return <ErrorState onRetry={() => void log.refetch()} />;
  const linked = !!log.data.phone && log.data.phone.id !== before.current;
  return <LinkBody log={log.data} linked={linked} make={make} t={tr} />;
}
