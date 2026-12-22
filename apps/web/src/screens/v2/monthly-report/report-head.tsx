import { DrillAction } from '../../../ui/v2/drill-action.js';
import { downloadIcon, LinkButton, PageActions } from '../../../ui/v2/button.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import type { MonthlyReportModel } from './model.js';

type HeadModel = Pick<MonthlyReportModel, 'period' | 'drill' | 'links' | 'verdict' | 'words'>;

/** The monthly and annual reports' head: the period, the drill and download buttons, then the verdict. */
export function ReportHead({ model }: { model: HeadModel }) {
  return (
    <>
      <PageActions context={<p className="v2-sub">{model.period}</p>}>
        {model.drill ? <DrillAction drill={model.drill} bare /> : null}
        {model.links.map((link) => (
          <LinkButton
            key={link.href}
            href={link.href}
            tier="secondary"
            icon={downloadIcon(link.href)}
          >
            {link.label}
          </LinkButton>
        ))}
      </PageActions>
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
    </>
  );
}
