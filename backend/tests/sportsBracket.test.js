import { describe, expect, it } from 'vitest';
import sportsBracket from '../utils/sportsBracket';

const { bracketState, assertCanRecord } = sportsBracket;

const match = (stage, winnerContestantId = null) => ({ stage, winnerContestantId });
const SEMIS = [match('top4', 'a'), match('top4', 'b')];

describe('bracket state', () => {
  it.each([
    ['pregame', []],
    ['pregame', [match('pregame', 'a')]],
    ['semifinals', [match('pregame', 'a'), match('top4'), match('top4')]],
    ['finals', [...SEMIS, match('top1'), match('top3')]],
    ['placing', [...SEMIS, match('top1'), match('top3', 'c')]],
    ['placing', [...SEMIS, match('top1', 'a'), match('top3', 'c')]]
  ])('is %s', (state, matches) => {
    expect(bracketState(matches)).toBe(state);
  });
});

describe('recording a result', () => {
  it.each([
    ['pregame', { stage: 'pregame' }],
    ['semifinals', { stage: 'top4', changesWinner: true }],
    ['finals', { stage: 'top4', changesWinner: true }],
    ['finals', { stage: 'top1', changesWinner: true }],
    ['placing', { stage: 'top4', changesWinner: false }],
    ['placing', { stage: 'top3', changesWinner: true }]
  ])('is allowed in %s: %j', (state, result) => {
    expect(() => assertCanRecord(state, result)).not.toThrow();
  });

  it.each([
    ['semifinals', { stage: 'pregame' }],
    ['finals', { stage: 'pregame' }],
    ['placing', { stage: 'pregame' }],
    ['placing', { stage: 'top4', changesWinner: true }]
  ])('is refused in %s: %j', (state, result) => {
    expect(() => assertCanRecord(state, result)).toThrow();
  });
});
