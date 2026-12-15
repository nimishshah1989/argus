/* eslint-disable i18next/no-literal-string -- routes and tones only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMe } from '../../../api.js';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { setViewingAs, viewingAs } from '../../../data/index.js';

/** Above every page while an admin looks at the app as a role: which role, that nothing can change, and Stop. */
export function ViewAsBar() {
  const { t } = useTranslation();
  const key = viewingAs();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: key !== null });
  if (!key) return null;
  const user = me.data?.user;
  const role = user?.accessRole?.name ?? t(`people.role.${user?.viewingAs ?? key}`, key);
  return (
    <Notice
      tone="risk"
      icon="person"
      title={t('access.viewAs.bar', { role })}
      action={
        <Button onClick={() => setViewingAs(null, '/settings/access')}>
          {t('access.viewAs.stop')}
        </Button>
      }
    >
      {t('access.viewAs.barBody')}
    </Notice>
  );
}
