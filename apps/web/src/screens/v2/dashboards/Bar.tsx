/* eslint-disable i18next/no-literal-string -- catalogue keys, panel names and the address's own key; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import type { Dashboard, DashboardsReply } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import { Button } from '../../../ui/v2/button.js';
import { keyOf } from './model.js';
import type { Board, DashboardActions } from './use-board.js';

/** A dashboard's name in the picker: its own, the role it is the standard for, or whose it is when shared. */
export function nameOf(
  dashboard: Dashboard,
  t: (key: MessageKey, values?: Record<string, string>) => string,
): string {
  if (dashboard.owner === 'role')
    return t('dsh.roleDefault', { role: t(`dsh.role.${dashboard.ownerRole}` as MessageKey) });
  if (dashboard.owner === 'shared')
    return t('dsh.sharedBy', { name: dashboard.name, owner: dashboard.ownerName ?? '' });
  return dashboard.isDefault ? `${dashboard.name} · ${t('dsh.isFirst')}` : dashboard.name;
}

function Picker({
  reply,
  shown,
  onPick,
}: {
  reply: DashboardsReply;
  shown: Dashboard;
  onPick: (key: string) => void;
}) {
  const { t } = useTranslation();
  const words = (key: MessageKey, values?: Record<string, string>) => t(key, { ...values });
  const group = (label: MessageKey, list: readonly Dashboard[]) =>
    list.length === 0 ? null : (
      <optgroup label={t(label)}>
        {list.map((each) => (
          <option key={keyOf(each)} value={keyOf(each)}>
            {nameOf(each, words)}
          </option>
        ))}
      </optgroup>
    );
  return (
    <label className="v2-dash-field">
      {t('dsh.pick')}
      <select value={keyOf(shown)} onChange={(event) => onPick(event.target.value)}>
        {group('dsh.group.mine', reply.mine)}
        {group('dsh.group.role', reply.roleDefault ? [reply.roleDefault] : [])}
        {group('dsh.group.shared', reply.shared)}
      </select>
    </label>
  );
}

/** While a dashboard is being changed: its name, the catalogue, and Save or Cancel. Nothing is sent before Save. */
function EditBar({ board, onSave }: { board: Board; onSave: () => void }) {
  const { t } = useTranslation();
  const draft = board.draft!;
  const busy = board.status === 'busy';
  return (
    <div className="v2-dash-bar">
      <div>
        <label className="v2-dash-field">
          {t('dsh.rename')}
          <input
            type="text"
            maxLength={80}
            value={draft.name}
            onChange={(event) => board.rename(event.target.value)}
          />
        </label>
        <Button onClick={() => board.setPanel({ type: 'catalogue' })}>{t('dsh.add')}</Button>
      </div>
      <div>
        <Button disabled={busy} onClick={board.cancel}>
          {t('dsh.cancel')}
        </Button>
        <Button primary disabled={busy || draft.name.trim() === ''} onClick={onSave}>
          {t(busy ? 'dsh.saving' : 'dsh.done')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The bar above the cards: which dashboard is on screen and what can be done to it. A dashboard that is not the
 * person's own (the role's, or one shared with them) is changed by making a copy; the original stays as it is.
 */
export function Bar({
  reply,
  shown,
  board,
  actions,
}: {
  reply: DashboardsReply;
  shown: Dashboard;
  board: Board;
  actions: DashboardActions;
}) {
  const { t } = useTranslation();
  const save = () => {
    const draft = board.draft;
    if (!draft) return;
    const body = { name: draft.name.trim(), items: draft.items };
    void board.send(
      () =>
        draft.copy || shown.id === null
          ? actions.create({ ...body, isDefault: true })
          : actions.save(shown.id, body),
      t('dsh.saved'),
    );
  };
  if (board.draft) return <EditBar board={board} onSave={save} />;
  return (
    <div className="v2-dash-bar">
      <div>
        <Picker reply={reply} shown={shown} onPick={actions.select} />
      </div>
      <div>
        <Button onClick={() => board.beginNew(t('dsh.newName'))}>{t('dsh.new')}</Button>
        {shown.owner === 'me' || reply.canSetRoles ? (
          <Button onClick={() => board.setPanel({ type: 'manage' })}>{t('dsh.share')}</Button>
        ) : null}
        <Button primary onClick={() => board.begin(t('dsh.copyName', { name: shown.name }))}>
          {t(shown.editable ? 'dsh.edit' : 'dsh.copy')}
        </Button>
      </div>
    </div>
  );
}
