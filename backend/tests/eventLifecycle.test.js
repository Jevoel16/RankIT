import { describe, expect, it } from 'vitest';
import { canTransition, TRANSITIONS } from '../utils/eventLifecycle';

describe('event lifecycle table', () => {
  it.each([
    ['scheduled', 'live'],
    ['scheduled', 'finalized'],
    ['live', 'scheduled'],
    ['live', 'finalized'],
    ['finalized', 'live']
  ])('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ['scheduled', 'scheduled'],
    ['live', 'live'],
    ['finalized', 'scheduled'],
    ['finalized', 'finalized'],
    ['live', 'archived']
  ])('rejects %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it('treats a missing status as scheduled', () => {
    expect(canTransition(undefined, 'live')).toBe(true);
  });

  it('lists exactly the three states', () => {
    expect(Object.keys(TRANSITIONS)).toEqual(['scheduled', 'live', 'finalized']);
  });
});
