/* eslint-disable i18next/no-literal-string -- class names only; every visible word goes through t() */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FloorLive } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { downloadExport } from './api.js';
import { monthStart } from './model.js';

const plantToday = (live: FloorLive) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: live.timeZone }).format(new Date(live.now));

/** S76's last card: pick the days (this month by default) and download both sheets. */
export function ExcelPanel({ live, open }: { live: FloorLive; open: boolean }) {
  const { t } = useTranslation();
  const today = plantToday(live);
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'center' });
  }, [open]);
  const download = () => {
    setBusy(true);
    setError('');
    downloadExport(from, to)
      .catch((e: Error) => setError(t('fphone.error', { message: e.message })))
      .finally(() => setBusy(false));
  };
  return (
    <div ref={ref}>
      <Panel title={t('fphone.excel')} sub={t('fphone.excel.text')}>
        <div className="v2-fp-filters">
          <DateField label={t('fphone.excel.from')} value={from} onChange={setFrom} />
          <DateField label={t('fphone.excel.to')} value={to} onChange={setTo} />
          <Button primary icon="download" disabled={busy || from > to} onClick={download}>
            {t('fphone.excel')}
          </Button>
        </div>
        <ErrorNotice error={error} />
      </Panel>
    </div>
  );
}
