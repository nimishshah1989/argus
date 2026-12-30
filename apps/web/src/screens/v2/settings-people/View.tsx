/* eslint-disable i18next/no-literal-string -- query keys only; every visible word goes through t() */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useContext, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { getMe } from '../../../api.js';
import { defineResource } from '../../../data/index.js';
import type { CrudRow, CrudSpec } from '../../../patterns/crud-spec.js';
import { CrudPage } from '../../../ui/v2/crud-page.js';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { loginsTakeaway, peopleTakeaway } from './model.js';
import { loginsSpec, peopleSpec } from './people-specs.js';
import { holds } from '../../../data/index.js';
import { AccessData } from './access-cell.js';
import { withLevels } from './level-bulk.js';
import { PeopleAccess } from './people-access.js';
import { PeopleRows } from './whatsapp-new-login.js';
import { UploadBody } from '../setup/upload-body.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';

const PEOPLE_STEP = 'people' as const;
const LOGINS_STEP = 'logins' as const;

/** The rows of a list the page itself reads: the same cached query, whole (`nextCursor` is null). */
function useRows<Row extends CrudRow>(spec: CrudSpec<Row>): Row[] {
  const list = defineResource<unknown, Row>(spec).useList();
  return list.data?.pages.flatMap((p) => p.items) ?? [];
}

function NoAccess() {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t('plant.noAccess')}</h2>
      <p>{t('plant.noAccess.body')}</p>
    </>
  );
}

/** Admin only, as v1: anyone else gets the refusal and the list is never asked for. */
function AdminOnly({ children }: { children: React.ReactNode }) {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const role = me.data?.user.role;
  return role && !holds(role, 'people.manage') ? <NoAccess /> : children;
}

type UploadStep = typeof PEOPLE_STEP | typeof LOGINS_STEP;

/**
 * Add person, Upload People from Excel and Upload Logins from Excel on one line (29 Dec, Nimish: "no point having the
 * third button on the second line"). Each upload opens under the line, one at a time; the names stay as Bhaven knows them.
 */
function PeopleTools({ add }: { add: { label: string; open: () => void } }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<UploadStep | null>(null);
  const body = useId();
  const toggle = (step: UploadStep) => (
    <button
      type="button"
      className={tierClass('ghost')}
      aria-expanded={open === step}
      aria-controls={body}
      onClick={() => setOpen(open === step ? null : step)}
    >
      {open === step
        ? t('setup.panel.close')
        : t('setup.panel.openNamed', { step: t(`setup.step.${step}`) })}
    </button>
  );
  return (
    <section className="v2-setup-step v2-setup-panel" aria-label={t('setup.panel.open')}>
      <div className="v2-setup-actions">
        <Button tier="primary" onClick={add.open}>
          {add.label}
        </Button>
        {toggle(PEOPLE_STEP)}
        {toggle(LOGINS_STEP)}
      </div>
      {/* Both stay mounted while closed, so a chosen file is not lost (as the kit's upload panel). */}
      <div id={body} className="v2-setup-fold" hidden={!open}>
        {([PEOPLE_STEP, LOGINS_STEP] as const).map((step) => (
          <div key={step} hidden={open !== step}>
            <Panel title={t('setup.panel.openNamed', { step: t(`setup.step.${step}`) })}>
              <UploadBody step={step} />
            </Panel>
          </div>
        ))}
      </div>
    </section>
  );
}

function Page<Row extends CrudRow>({
  spec,
  lead,
  upload,
}: {
  spec: CrudSpec<Row>;
  lead: TakeawayData | null;
  /** The list's upload panel (S83): Add one beside Download template and Upload. */
  upload?: boolean;
}) {
  return (
    <CrudPage
      spec={spec}
      lead={lead ? <Takeaway data={lead} /> : null}
      tools={upload ? (add) => <PeopleTools add={add} /> : undefined}
    />
  );
}

/** The People list with the level chips and "Set level", drawn from the access map the page provides. */
function PeopleList({ lead }: { lead: TakeawayData | null }) {
  const { t } = useTranslation();
  const access = useContext(AccessData);
  const client = useQueryClient();
  const spec = useMemo(() => withLevels(peopleSpec, access, client, t), [access, client, t]);
  return <Page spec={spec} lead={lead} upload />;
}

function People() {
  const { t } = useTranslation();
  const rows = useRows<PersonAdmin>(peopleSpec);
  const lead = peopleTakeaway(rows);
  return (
    <PeopleAccess people={rows}>
      <PeopleRows.Provider value={rows}>
        <PeopleList
          lead={
            lead && {
              text: t('people.takeaway.noPhone', lead),
              tone: lead.noPhone > 0 ? 'risk' : 'neutral',
              tag: t('people.title'),
            }
          }
        />
      </PeopleRows.Provider>
    </PeopleAccess>
  );
}

function Logins() {
  const { t } = useTranslation();
  const lead = loginsTakeaway(useRows<LoginAdmin>(loginsSpec));
  return (
    <Page
      spec={loginsSpec}
      lead={
        lead && {
          text: t('people.takeaway.shared', lead),
          tone: 'neutral',
          tag: t('people.logins.title'),
        }
      }
    />
  );
}

export function PeopleView() {
  return (
    <AdminOnly>
      <People />
    </AdminOnly>
  );
}

export function LoginsView() {
  return (
    <AdminOnly>
      <Logins />
    </AdminOnly>
  );
}
