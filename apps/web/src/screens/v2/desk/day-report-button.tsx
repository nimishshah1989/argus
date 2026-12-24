/* eslint-disable i18next/no-literal-string -- icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../ui/v2/icons.js';
import { Notice } from '../../../ui/v2/notice.js';
import { dayReportHref, todayDate } from '../../desk/views.js';
import { shareOrSavePdf } from './pdf.js';

/** Today's day report, mine or the team's (the server's `team=1`), as `day-report-…` or `team-day-report-….pdf`. */
export function dayReportFile(team: boolean, date: string = todayDate()) {
  const href = dayReportHref(date);
  return team
    ? { href: `${href}&team=1`, file: `team-day-report-${date}.pdf` }
    : { href, file: `day-report-${date}.pdf` };
}

/**
 * The phone app's "Download my day report" / "Download team day report" button (Bhaven's review rows 78, 79): big and
 * first on a phone's page, a normal button at the top right on a desk; the PDF saved (the installed iPhone app opens the share sheet, its only way to keep a file).
 */
export function DayReportButton({ team }: { team: boolean }): ReactNode {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = t(team ? 'deskApp.teamReport' : 'deskApp.myReport');
  const press = () => {
    const { href, file } = dayReportFile(team);
    setBusy(true);
    setFailed(false);
    void shareOrSavePdf(href, file).then((ok) => {
      setBusy(false);
      setFailed(!ok);
    });
  };
  return (
    <>
      <div className="v2-desk-tools">
        <button
          type="button"
          className="v2-btn v2-btn-secondary v2-desk-report"
          title={t('deskApp.reportSub')}
          onClick={press}
          disabled={busy}
          data-busy={busy || undefined}
        >
          <Icon name="download" size={24} />
          <span>
            <b>{label}</b>
            <small>{busy ? t('deskApp.reportBusy') : t('deskApp.reportSub')}</small>
          </span>
        </button>
      </div>
      {failed ? <Notice tone="loss" title={t('deskApp.reportFailed')} /> : null}
    </>
  );
}
