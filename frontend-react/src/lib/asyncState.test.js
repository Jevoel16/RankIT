import { ASYNC_STATUS, asyncReducer, asyncView, IDLE_STATE } from './asyncState';

const run = (events, state = IDLE_STATE) => events.reduce(asyncReducer, state);

describe('async request lifecycle', () => {
  it('idle -> loading -> success', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'resolve', key: 'a', data: [1] }
    ]);
    expect(state).toEqual({ status: ASYNC_STATUS.SUCCESS, key: 'a', data: [1] });
  });

  it('loading -> failed keeps the last good data for the same key', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'resolve', key: 'a', data: [1] },
      { type: 'start', key: 'a' },
      { type: 'reject', key: 'a', error: 'Offline' }
    ]);
    expect(asyncView(state, [])).toEqual({ status: 'failed', data: [1], loading: false, error: 'Offline' });
  });

  it('success -> success when a poll refreshes in place', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'resolve', key: 'a', data: 1 },
      { type: 'resolve', key: 'a', data: 2 }
    ]);
    expect(state).toMatchObject({ status: 'success', data: 2 });
  });

  it('failed -> success when the next poll works', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'reject', key: 'a', error: 'x' },
      { type: 'resolve', key: 'a', data: 3 }
    ]);
    expect(asyncView(state)).toMatchObject({ status: 'success', data: 3, error: '' });
  });

  it('a new key clears the old data while it loads', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'resolve', key: 'a', data: 'A' },
      { type: 'start', key: 'b' }
    ]);
    expect(asyncView(state, 'empty')).toMatchObject({ status: 'loading', data: 'empty', loading: true });
  });

  it('drops a late response for the previous key', () => {
    const state = run([
      { type: 'start', key: 'a' },
      { type: 'start', key: 'b' },
      { type: 'resolve', key: 'a', data: 'A' }
    ]);
    expect(state).toMatchObject({ status: 'loading', key: 'b' });
  });

  it('ignores results while idle and resets from any state', () => {
    expect(run([{ type: 'resolve', key: 'a', data: 1 }])).toBe(IDLE_STATE);
    expect(run([{ type: 'start', key: 'a' }, { type: 'reset' }])).toBe(IDLE_STATE);
  });

  it('throws on an unknown event', () => {
    expect(() => asyncReducer(IDLE_STATE, { type: 'nope' })).toThrow(/Unknown async event/);
  });
});
