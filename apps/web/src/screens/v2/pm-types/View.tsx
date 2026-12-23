import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmTypeReply } from '@uptimo/shared/pm-types';
import { useOnline } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { EmptyState, ErrorState, OfflineState, Skeleton } from '../../../ui/v2/screen-states.js';
import { listPmTypes, savePmType, TYPES_KEY } from './api.js';
import { PmTypeForm } from './Form.js';
import { RowButtons, TypesTable } from './Rows.js';

/**
 * Settings > PM types (ADR 0278, Bhaven's PM31): the PMs the company runs beside the full PM, each with the machine
 * categories it is for, how often, how long, who does it and its points. The admin keeps the list; a type made for one
 * machine is kept on that machine's page and is not listed here.
 */
type Open = { type: PmTypeReply | null } | null;

const message = (error: unknown) => (error instanceof Error ? error.message : '');

type ListProps = { items: PmTypeReply[]; onOpen: (type: PmTypeReply | null) => void };

/** The list, or what the page is for while there is none yet. */
function TypesList({ items, onOpen }: ListProps) {
  const { t } = useTranslation();
  const online = useOnline();
  const client = useQueryClient();
  const flip = useMutation({
    mutationFn: (type: PmTypeReply) => savePmType(type.id, { active: !type.active }),
    onSuccess: () => client.invalidateQueries({ queryKey: TYPES_KEY }),
  });
  const rows = items.filter((type) => type.machineId === null);
  const add = (
    <Button primary onClick={() => onOpen(null)}>
      {t('pmtypes.add')}
    </Button>
  );
  if (rows.length === 0)
    return (
      <>
        <h2 className="v2-h2">{t('pmtypes.title')}</h2>
        <p className="v2-sub">{t('pmtypes.sub')}</p>
        {add}
        <EmptyState text={t('pmtypes.empty')} />
      </>
    );
  return (
    <>
      <ErrorNotice error={message(flip.error)} />
      <TypesTable
        rows={rows}
        rowKey={(type) => type.id}
        title={t('pmtypes.title')}
        sub={t('pmtypes.sub')}
        aside={add}
        second={{
          label: t('pmtypes.field.categories'),
          cell: (type) => type.categories.join(', '),
        }}
        actions={(type) => (
          <RowButtons
            name={type.name}
            active={type.active}
            busy={flip.isPending || !online}
            onEdit={() => onOpen(type)}
            onSwitch={() => flip.mutate(type)}
          />
        )}
      />
    </>
  );
}

export function PmTypesView() {
  const { t } = useTranslation();
  const online = useOnline();
  const client = useQueryClient();
  const [open, setOpen] = useState<Open>(null);
  const list = useQuery({ queryKey: TYPES_KEY, queryFn: listPmTypes });
  if (!list.data) {
    const retry = () => void list.refetch();
    if (!list.error) return <Skeleton />;
    return online ? <ErrorState onRetry={retry} /> : <OfflineState onRetry={retry} />;
  }
  if (open)
    return (
      <PmTypeForm
        type={open.type}
        title={open.type ? t('kit.crud.editTitle', { name: open.type.name }) : t('pmtypes.add')}
        forCategories
        save={async (body) => {
          await savePmType(open.type?.id ?? null, body);
          await client.invalidateQueries({ queryKey: TYPES_KEY });
        }}
        onClose={() => setOpen(null)}
      />
    );
  return (
    <div className="v2-crud">
      <TypesList items={list.data.items} onOpen={(type) => setOpen({ type })} />
    </div>
  );
}
