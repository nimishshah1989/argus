import { useTranslation } from 'react-i18next';
import { Route, Routes } from 'react-router-dom';
import { Frame } from './Frame.js';
import { LinkView } from './LinkView.js';
import { LiveView } from './LiveView.js';
import { PersonView } from './PersonView.js';
import { RulesView } from './RulesView.js';
import { ScreensView } from './ScreensView.js';

/** `/analytics/floor-phones/*` (ADR 0340): the live page and the pages that open from it, under Team. */
export function FloorPhonesRoute() {
  const { t } = useTranslation();
  return (
    <Frame title={t('fphone.title')}>
      <Routes>
        <Route index element={<LiveView />} />
        <Route path="people/:id" element={<PersonView />} />
        <Route path="people/:id/link" element={<LinkView />} />
        <Route path="rules" element={<RulesView />} />
        <Route path="screens" element={<ScreensView />} />
      </Routes>
    </Frame>
  );
}
