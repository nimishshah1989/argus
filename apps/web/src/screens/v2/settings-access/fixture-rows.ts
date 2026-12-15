import {
  ACCESS_MODULES,
  ADMIN_FLOOR,
  CAPABILITIES,
  DEFAULT_GRANTS,
  capabilitiesOf,
} from '@uptimo/domain';
import type { AccessChange, AccessMap, AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';

const builtIn = (key: keyof typeof DEFAULT_GRANTS, logins: number): AccessRole => ({
  key,
  id: null,
  name: null,
  base: key,
  system: true,
  changed: false,
  capabilities: [...DEFAULT_GRANTS[key]],
  logins,
});

/** A plant-made role that sees tickets and the breakdown PDF and changes nothing: the wireframe's example. */
export const STORE_KEEPER: AccessRole = {
  key: 'store_keeper',
  id: '10000000-0000-4000-8000-000000000028',
  name: 'Store keeper',
  base: 'technician',
  system: false,
  changed: false,
  capabilities: [
    'tickets.need_report_all',
    'tickets.diagnosis',
    'reports.breakdown_pdf_all',
    'board.view',
  ],
  logins: 1,
};

/** The wireframe's access map: the seven built-in roles (the supervisor changed: no rupee figures) and one made here. */
export const ACCESS_MAP: AccessMap = {
  modules: ACCESS_MODULES.map((id) => ({
    id,
    capabilities: capabilitiesOf(id).map((key) => ({ key, level: CAPABILITIES[key].level })),
  })),
  roles: [
    builtIn('operator', 12),
    builtIn('technician', 9),
    {
      ...builtIn('supervisor', 3),
      changed: true,
      capabilities: DEFAULT_GRANTS.supervisor.filter((key) => key !== 'money.view'),
    },
    builtIn('head', 1),
    builtIn('plant_head', 1),
    builtIn('admin', 2),
    builtIn('board', 1),
    STORE_KEEPER,
  ],
  adminFloor: [...ADMIN_FLOOR],
};

const login = (id: string, username: string, over: Partial<LoginAdmin> = {}): LoginAdmin => ({
  id,
  username,
  role: 'technician',
  accessRoleId: null,
  shared: false,
  personId: null,
  cell: null,
  mustChangePassword: false,
  active: true,
  lastSignInAt: null,
  ...over,
});

export const LOGINS: LoginAdmin[] = [
  login('l1', 'stores', { accessRoleId: STORE_KEEPER.id }),
  login('l2', 'tech.one'),
  login('l3', 'floor.phone', { role: 'operator', shared: true }),
  login('l4', 'old.login', { active: false }),
];

export const CHANGES: AccessChange[] = [
  {
    id: 'c2',
    at: '2026-12-14T09:10:00.000Z',
    action: 'access_role.update',
    roleKey: 'supervisor',
    roleName: null,
    by: 'Person A',
    granted: [],
    removed: ['money.view'],
    renamedFrom: null,
  },
  {
    id: 'c1',
    at: '2026-12-14T09:00:00.000Z',
    action: 'access_role.create',
    roleKey: 'store_keeper',
    roleName: 'Store keeper',
    by: 'Person A',
    granted: [
      'tickets.need_report_all',
      'tickets.diagnosis',
      'reports.breakdown_pdf_all',
      'board.view',
    ],
    removed: [],
    renamedFrom: null,
  },
];
