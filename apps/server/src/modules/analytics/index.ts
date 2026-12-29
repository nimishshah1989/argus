import { defineModule } from '../../kernel/index.js';
import { registerAnalyticsRoutes } from './routes.js';
import { registerWarmOnWrite } from './warm-on-write.js';
import { registerFiguresVersionHead } from './version-head.js';

export { notStored, runForTenant, type FigureStore } from './service.js';
export { loadEngineData } from './load.js';
export { profileOfKey, snapshotStore, type FigureProfile } from './snapshot.js';
export { DATA_FROM_KEY, profileResource, readProfile } from './profile.js';
export { servedRun } from './served.js';
export { loadPlantsOnStart } from './engine-data-cache.js';
export {
  ENGINE_FREEZE_QUEUE,
  freezeTenant,
  runEngineFreeze,
  type EngineFreezeOptions,
  type EngineFreezeResult,
} from './freeze.js';
export {
  ENGINE_FREEZE_CRON,
  ENGINE_RUN_CRON,
  startEngineJobs,
  type EngineJobDeps,
} from './jobs.js';
export {
  ENGINE_RUN_QUEUE,
  inspectTenant,
  runEngineRun,
  scoreTenant,
  type EngineRunOptions,
  type EngineRunResult,
} from './run.js';

export const analyticsModule = defineModule({
  name: 'analytics',
  register: (app, config) => {
    registerAnalyticsRoutes(app, config.pool, config.jobBoss);
    registerWarmOnWrite(app, config.jobBoss);
    registerFiguresVersionHead(app, config.pool);
  },
});
