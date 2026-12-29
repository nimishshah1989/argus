import { PRODUCT_NAME } from '@uptimo/shared/product';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../../data/index.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { Button, downloadIcon, PageActions } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { shareOrSavePdf } from '../desk/pdf.js';
import type { MonthlyReportModel, ReportLink } from './model.js';

type HeadModel = Pick<MonthlyReportModel, 'period' | 'drill' | 'links' | 'verdict' | 'words'>;

const FILE_NAMES: Readonly<Record<string, string>> = {
  'monthly.pdf': 'Monthly_report.pdf',
  'annual.pdf': 'Annual_report.pdf',
  'workbook.xlsx': `${PRODUCT_NAME}_data.xlsx`,
};

/** The saved file's name: the report's own name for the known files, else the address's last part. */
export function reportFileName(href: string): string {
  const last = href.split('?')[0]?.split('/').pop() ?? 'report';
  return FILE_NAMES[last] ?? last;
}

/**
 * One report download. The server answers only a call that carries the sign-in token, which a plain link never
 * sends (it got a 401 and the reader saw JSON instead of a PDF), so the file is fetched with the token and saved.
 */
export function ReportDownload({ link }: { link: ReportLink }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const icon = downloadIcon(link.href);
  const save = async () => {
    setBusy(true);
    setFailed(false);
    const file = reportFileName(link.href);
    try {
      // Download saves the file; only the installed iPhone app, which cannot save one, opens the share sheet.
      if (icon === 'sheet') await downloadFile(link.href, file);
      else if (!(await shareOrSavePdf(link.href, file))) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button tier="secondary" icon={icon} disabled={busy} onClick={() => void save()}>
        {link.label}
      </Button>
      {failed ? (
        <Notice
          tone="loss"
          title={t(icon === 'sheet' ? 'review.doc.excelFailed' : 'detail.pdfFailed')}
        />
      ) : null}
    </>
  );
}

/** The monthly and annual reports' head: the period, the drill and download buttons, then the verdict. */
export function ReportHead({ model }: { model: HeadModel }) {
  return (
    <>
      <PageActions context={<p className="v2-sub">{model.period}</p>}>
        {model.drill ? <DrillAction drill={model.drill} bare /> : null}
        {model.links.map((link) => (
          <ReportDownload key={link.href} link={link} />
        ))}
      </PageActions>
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
    </>
  );
}
