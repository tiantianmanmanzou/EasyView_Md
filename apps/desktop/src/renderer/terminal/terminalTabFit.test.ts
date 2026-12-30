import { describe, expect, it } from 'vitest';
import { planTerminalTabFits } from './terminalTabFit';

describe('planTerminalTabFits', () => {
  it('fits every measurable live tab instead of only the active one', () => {
    expect(planTerminalTabFits(true, [
      { id: 'a', width: 400, height: 300 },
      { id: 'b', width: 400, height: 300 },
      { id: 'c', width: 400, height: 300 },
    ])).toEqual({
      fitNow: ['a', 'b', 'c'],
      deferred: [],
    });
  });

  it('defers tabs that cannot be measured until they are shown again', () => {
    expect(planTerminalTabFits(true, [
      { id: 'active', width: 420, height: 280 },
      { id: 'hidden', width: 0, height: 0 },
    ])).toEqual({
      fitNow: ['active'],
      deferred: ['hidden'],
    });
  });

  it('defers every tab while the panel itself is hidden', () => {
    expect(planTerminalTabFits(false, [
      { id: 'a', width: 400, height: 300 },
    ])).toEqual({
      fitNow: [],
      deferred: ['a'],
    });
  });
});
