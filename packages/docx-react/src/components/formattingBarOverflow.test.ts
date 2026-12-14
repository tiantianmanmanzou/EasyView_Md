import { describe, expect, it } from 'vitest';
import { pickOverflowGroupIds } from './formattingBarOverflow';

describe('pickOverflowGroupIds', () => {
  // Left → right visual order
  const groups = [
    { id: 'history', width: 80 },
    { id: 'font', width: 160 },
    { id: 'text', width: 200 },
    { id: 'align', width: 100 },
    { id: 'chrome', width: 120 },
  ];

  it('keeps everything inline when width is enough', () => {
    expect(pickOverflowGroupIds(800, groups)).toEqual([]);
  });

  it('hides from right to left', () => {
    const ids = pickOverflowGroupIds(400, groups);
    expect(ids[0]).toBe('chrome');
    expect(ids).toContain('align');
    expect(ids.indexOf('chrome')).toBeLessThan(ids.indexOf('align'));
    // Leftmost stays until everything else is gone
    expect(ids.includes('history') ? ids.indexOf('history') > ids.indexOf('font') : true).toBe(true);
  });

  it('can hide every group when extremely narrow', () => {
    const ids = pickOverflowGroupIds(20, groups);
    expect(ids).toEqual(['chrome', 'align', 'text', 'font', 'history']);
  });

  it('returns empty when available width is zero', () => {
    expect(pickOverflowGroupIds(0, groups)).toEqual([]);
  });
});
