import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { changeServiceLine, errorText, useMayKeepServices, useRefreshServices } from './api.js';

/**
 * The buttons an AMC or legal nudge adds in the Action Center (S82, ADR 0343): Renew (or Record the test) opens the
 * machine page's Services card on that line, renewed; Not renewing marks the contract so it stops asking. The nudge
 * key is `amc|<line>|<day>` or `legal|<line>|<day>`. Only a login that keeps Services sees them.
 */

/** The line a nudge is about, and whether it is a contract or a test; null for any other nudge. */
export function serviceNudge(key: string): { line: string; amc: boolean } | null {
  const [rule, line] = key.split('|');
  if ((rule !== 'amc' && rule !== 'legal') || !line) return null;
  return { line, amc: rule === 'amc' };
}

export function NudgeService({
  nudgeKey,
  machineId,
}: {
  nudgeKey: string;
  machineId: string | null;
}) {
  const { t } = useTranslation();
  const keep = useMayKeepServices();
  const refresh = useRefreshServices();
  const found = serviceNudge(nudgeKey);
  const stop = useMutation({
    mutationFn: (line: string) => changeServiceLine(line, { notRenewing: true, scope: 'all' }),
    onSuccess: refresh,
  });
  if (!found || !machineId || !keep.may) return null;
  const href = `/analytics/machines/${encodeURIComponent(machineId)}?service=${found.line}&renew=1`;
  return (
    <div className="v2-row v2-gap-8">
      <Link className={tierClass('primary')} to={href}>
        {found.amc ? t('services.card.renew') : t('services.card.recordTest')}
      </Link>
      {found.amc ? (
        <Button disabled={stop.isPending} onClick={() => stop.mutate(found.line)}>
          {t('services.card.notRenewing')}
        </Button>
      ) : null}
      <ErrorNotice
        error={stop.error ? t('services.saveError', { message: errorText(stop.error) }) : ''}
      />
    </div>
  );
}
