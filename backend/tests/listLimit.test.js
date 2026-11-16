import { describe, expect, it } from 'vitest';
import { listLimit } from '../utils/listLimit';

describe('listLimit', () => {
  it('uses the fallback and caps at the maximum', () => {
    expect(listLimit({})).toEqual({ limit: 200, skip: 0 });
    expect(listLimit({ limit: '50', skip: '100' })).toEqual({ limit: 50, skip: 100 });
    expect(listLimit({ limit: '99999' })).toEqual({ limit: 500, skip: 0 });
  });

  it('ignores anything that is not a plain number', () => {
    expect(listLimit({ limit: '-5', skip: 'abc' })).toEqual({ limit: 200, skip: 0 });
    expect(listLimit({ limit: ['10', '20'] })).toEqual({ limit: 200, skip: 0 });
  });
});
