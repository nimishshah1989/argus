import { ModelPage, screenOf } from '../live-pages.js';
import { useAddMachine } from './AddMachine.js';
import { LiveRegisters } from './Live.js';

/**
 * The Machines register page. In a company with no machines yet the page says what it lists and keeps Add machine
 * (for the logins that keep the machine list) inside the empty box, so the first machine is added here, not hunted for.
 */
const ENTRY = screenOf('machines', 'machines', 'registers');
const SCREEN = 'machines-register';
const TITLE = 'v2m.title.register';

export function RegisterPage() {
  const add = useAddMachine();
  return (
    <ModelPage
      entry={ENTRY}
      screen={SCREEN}
      title={TITLE}
      action={add.button}
      drawer={add.drawer}
      draw={(model, shell) => <LiveRegisters model={model} shell={shell} />}
    />
  );
}
