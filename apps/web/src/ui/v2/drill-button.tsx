/* eslint-disable i18next/no-literal-string -- an icon name only; the visible word is the drill label */
import { useContext } from 'react';
import { Button } from './button.js';
import { DrillOpenContext, type Drill } from './drill.js';

/**
 * The control that opens the rows behind a figure drawn as a table or a chart; its name is the drill's label. A key
 * action (ADR 0150): the secondary tier with the list icon, small beside a card's title.
 */
export function DrillButton({ drill }: { drill: Drill }) {
  const open = useContext(DrillOpenContext);
  return (
    <Button tier="secondary" icon="list" small onClick={() => open(drill)}>
      {drill.label}
    </Button>
  );
}
