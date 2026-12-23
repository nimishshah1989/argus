import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PmHandover } from '@uptimo/shared';
import { formatDateTime } from '../../../components/format.js';
import { Line } from '../../../ui/v2/floor-kit.js';
import { Button } from '../../../ui/v2/button.js';
import { WordsForm } from '../ticket/parts/PmRequests.js';
import { signPm } from '../ticket/parts/PmSignoff.js';

const PRODUCTION = 'production' as const;

/**
 * After a PM (ADR 0276 rule 5, ADR 0316): who the machine waits for, and for production the signature that takes it
 * back. A shared phone cannot sign, because the name would be the wrong one; it says to use one's own login.
 */
export function TakeBack(props: {
  handover: PmHandover | null;
  timeZone?: string;
  shared?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { handover } = props;
  if (!handover) return null;
  if (handover.taken)
    return (
      <Line quiet>
        {t('pmreq.take.done', {
          name: handover.taken.by,
          when: formatDateTime(handover.taken.at, props.timeZone),
        })}
      </Line>
    );
  if (handover.waitsFor === 'maintenance') return <Line quiet>{t('pmreq.take.waits')}</Line>;
  if (!handover.canTake)
    return <Line quiet>{t(props.shared ? 'pmreq.take.shared' : 'pmreq.take.other')}</Line>;
  if (!open)
    return (
      <div className="v2-pmr-buttons">
        <Button primary onClick={() => setOpen(true)}>
          {t('pmreq.take')}
        </Button>
      </div>
    );
  return (
    <WordsForm
      optional
      words={{
        label: t('pmreq.take.label'),
        placeholder: t('pmreq.take.placeholder'),
        send: t('pmreq.take.send'),
      }}
      send={(text) => signPm(handover.ticketId, PRODUCTION, text)}
      onDone={() => setOpen(false)}
    />
  );
}
