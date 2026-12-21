import { describe, expect, it } from 'vitest';
import { widthGate } from './use-chart.js';

describe('widthGate', () => {
  it('redraws a chart only when its box width changed, not on every window resize', () => {
    const box = { clientWidth: 600 };
    let drawn = 0;
    const resize = widthGate(box, () => (drawn += 1));
    resize();
    resize();
    expect(drawn).toBe(0);
    box.clientWidth = 420;
    resize();
    resize();
    expect(drawn).toBe(1);
    box.clientWidth = 600;
    resize();
    expect(drawn).toBe(2);
  });
});
