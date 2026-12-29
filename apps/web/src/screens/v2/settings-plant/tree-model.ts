import type { MachineReply, SegmentReply } from '@uptimo/shared/plant-settings';

/** What the tree has chosen: every machine, one area (segment), or one type inside an area. `null` = none set. */
export interface TreePick {
  area?: string;
  type?: string;
}

/** The key a machine with no segment or no category is filed under. */
export const NONE = '-';

export interface TypeNode {
  type: string;
  count: number;
}
export interface AreaNode {
  area: string;
  name: string;
  count: number;
  types: TypeNode[];
}

const areaOf = (m: MachineReply) => m.segmentId ?? NONE;
const typeOf = (m: MachineReply) => (m.category ?? '').trim() || NONE;

/**
 * Areas in the segments' own order (the live board's), each with its types by name; a machine with no segment sits
 * under "No area" at the end. Switched-off machines are left out, as on the list.
 */
export function treeOf(
  machines: readonly MachineReply[],
  segments: readonly SegmentReply[],
): AreaNode[] {
  const live = machines.filter((m) => m.active);
  const order = [...segments].sort(
    (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name),
  );
  const areas = [...order.map((s) => ({ area: s.id, name: s.name })), { area: NONE, name: '' }];
  return areas
    .map(({ area, name }) => {
      const mine = live.filter((m) => areaOf(m) === area);
      const counts = new Map<string, number>();
      for (const m of mine) counts.set(typeOf(m), (counts.get(typeOf(m)) ?? 0) + 1);
      const types = [...counts]
        .map(([type, count]) => ({ type, count }))
        .sort(
          (a, b) =>
            Number(a.type === NONE) - Number(b.type === NONE) || a.type.localeCompare(b.type),
        );
      return { area, name, count: mine.length, types };
    })
    .filter((node) => node.count > 0);
}

/** Whether a machine is under the chosen node. */
export function inPick(pick: TreePick, m: MachineReply): boolean {
  if (pick.area !== undefined && areaOf(m) !== pick.area) return false;
  return pick.type === undefined || typeOf(m) === pick.type;
}

/** The tree narrowed by its search box: an area whose name matches keeps all its types, else only matching types. */
export function searchTree(tree: AreaNode[], text: string): AreaNode[] {
  const q = text.trim().toLowerCase();
  if (!q) return tree;
  return tree
    .map((node) =>
      node.name.toLowerCase().includes(q)
        ? node
        : { ...node, types: node.types.filter((t) => t.type.toLowerCase().includes(q)) },
    )
    .filter((node) => node.name.toLowerCase().includes(q) || node.types.length > 0);
}

/** The most common criticality of a type, and the machines set otherwise (a blank reads as B, the plant rule). */
export function criticalityMix(machines: readonly MachineReply[]): {
  mostly: string;
  differ: number;
  others: string[];
} {
  const counts = new Map<string, number>();
  for (const m of machines)
    counts.set(m.criticality ?? 'B', (counts.get(m.criticality ?? 'B') ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const mostly = ranked[0]?.[0] ?? 'B';
  return {
    mostly,
    differ: machines.length - (counts.get(mostly) ?? 0),
    others: ranked.slice(1).map(([value]) => value),
  };
}
