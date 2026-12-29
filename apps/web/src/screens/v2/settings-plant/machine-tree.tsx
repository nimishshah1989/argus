import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { NONE, searchTree, type AreaNode, type TreePick } from './tree-model.js';

function Node({
  label,
  count,
  on,
  depth,
  onPick,
}: {
  label: string;
  count: number;
  on: boolean;
  depth: 0 | 1 | 2;
  onPick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`v2-mtree-node v2-mtree-d${depth}`}
        aria-current={on ? 'true' : undefined}
        onClick={onPick}
      >
        <span>{label}</span>
        <span className="v2-mtree-count">{count}</span>
      </button>
    </li>
  );
}

const same = (a: TreePick, b: TreePick) => a.area === b.area && a.type === b.type;

function Areas({
  areas,
  pick,
  onPick,
}: {
  areas: AreaNode[];
  pick: TreePick;
  onPick: (pick: TreePick) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {areas.map((area) => (
        <li key={area.area}>
          <ul>
            <Node
              label={area.area === NONE ? t('machineTree.noArea') : area.name}
              count={area.count}
              on={same(pick, { area: area.area })}
              depth={1}
              onPick={() => onPick({ area: area.area })}
            />
            {area.types.map((node) => (
              <Node
                key={node.type}
                label={node.type === NONE ? t('machineTree.noType') : node.type}
                count={node.count}
                on={same(pick, { area: area.area, type: node.type })}
                depth={2}
                onPick={() => onPick({ area: area.area, type: node.type })}
              />
            ))}
          </ul>
        </li>
      ))}
    </>
  );
}

/**
 * The left of Settings > Machines (S85): every machine, then each area (the live board's segments) with its machine
 * types. A pick narrows the list beside it; the search finds an area or a type by name.
 */
export function MachineTree({
  tree,
  total,
  pick,
  onPick,
}: {
  tree: AreaNode[];
  total: number;
  pick: TreePick;
  onPick: (pick: TreePick) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const shown = searchTree(tree, text);
  return (
    <nav className="v2-mtree" aria-label={t('machineTree.label')}>
      <input
        type="search"
        className="v2-mtree-search"
        aria-label={t('machineTree.search')}
        placeholder={t('machineTree.search')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <ul>
        <Node
          label={t('machineTree.all')}
          count={total}
          on={same(pick, {})}
          depth={0}
          onPick={() => onPick({})}
        />
        <Areas areas={shown} pick={pick} onPick={onPick} />
      </ul>
      <p className="v2-mtree-foot">
        {t('machineTree.groupsHint')}{' '}
        <Link to="/settings/groups" className="v2-link">
          {t('machineTree.groups')}
        </Link>
      </p>
    </nav>
  );
}
