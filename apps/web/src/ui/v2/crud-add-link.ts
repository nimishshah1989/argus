import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CrudRow, CrudSpec } from '../../patterns/crud-spec.js';

/**
 * A link may open the page's add form at once, filled in: `?add=<spec key>&<field>=<value>` (29 Dec, Bhaven's call:
 * "Add or change" on a machine page lands on the asset register with that machine already picked). Only the form's
 * own field names are read, and the address is cleaned so Back or a reload does not open it again.
 */
export function useAddLink<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  open: (row: Row | null, initial?: Record<string, string>) => void,
): void {
  const [params, setParams] = useSearchParams();
  const asked = params.get('add') === spec.key && spec.addable !== false;
  useEffect(() => {
    if (!asked) return;
    const names = new Set(spec.fields.map((f) => f.name));
    const initial = Object.fromEntries([...params].filter(([name]) => names.has(name)));
    open(null, initial);
    const rest = new URLSearchParams(params);
    for (const name of ['add', ...names]) rest.delete(name);
    setParams(rest, { replace: true });
    // Once per link: the address is cleaned at once, so the form does not open again.
  }, [asked]);
}
