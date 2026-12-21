import { describe, expect, it } from 'vitest';
import { caller } from './fuzz-seed.js';

describe('fuzz seeding', () => {
  it('runs only against a local server', () => {
    expect(() => caller('https://cosmos.uptimo.parallaxindia.com', 'cosmos')).toThrow(
      /only on a local server/,
    );
    expect(() => caller('http://10.0.0.5:3000', 'demo.local')).toThrow(/only on a local server/);
    expect(() => caller('http://127.0.0.1:3001', 'demo.local')).not.toThrow();
    expect(() => caller('http://localhost:3001', 'demo.local')).not.toThrow();
  });
});
