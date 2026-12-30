import { describe, expect, it } from 'vitest';
import { realT } from '../printed-page/test-support.js';
import { jobHandsOn, jobWaited, teamModel } from './team-adapter.js';
import { NOW, teamFixture } from './team-fixture.js';
import { teamBoardOf } from './team-model.js';
import { ago, deskFigures, ticket } from './fixture-base.js';

/** Coordinator, 29 Dec: a job being worked on showed "0 min" on the Team tab, as only finished stretches counted. */
describe('a running or paused job shows its minutes so far on the Team tab', () => {
  const running = ticket('t-run', 'TKT-0999', {
    machineId: 'm1',
    status: 'working',
    leadPersonId: 'p1',
    reportedAt: ago(60),
    startedAt: ago(50),
    segmentStartedAt: ago(42),
    figures: { ...deskFigures(0), activeMin: 5 },
  });

  it('adds the open stretch to the finished ones', () => {
    expect(jobHandsOn(running, NOW)).toBe(47);
    const model = teamModel(
      { ...teamFixture, state: { ...teamFixture.state, open: [running] } },
      realT,
    );
    const card = teamBoardOf(model).working.find((c) => c.id === 't-run');
    expect(card?.time).toBe('47 min');
  });

  it('adds the open pause to the finished pauses', () => {
    const paused = {
      ...running,
      status: 'waiting' as const,
      waitSince: ago(30),
      figures: { ...deskFigures(0), waitMin: 10 },
    };
    expect(jobWaited(paused, NOW)).toBe(40);
  });

  it('leaves a closed job’s stored figure alone', () => {
    expect(jobHandsOn({ ...running, status: 'closed' }, NOW)).toBe(5);
  });
});
