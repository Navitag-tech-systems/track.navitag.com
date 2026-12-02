import { describe, it, expect } from 'vitest';
import { oldestHistoryDate } from './historyWindow.js';

// Same cases as scripts/api.navitag.net/history_window_test.php (server side).
const now = new Date(2026, 11, 2, 14, 0, 0); // 2026-12-02 14:00 local

describe('oldestHistoryDate', () => {
  it('basic and unknown plans get 31 days', () => {
    expect(oldestHistoryDate({ plan_level: 'basic' }, now)).toBe('2026-11-01');
    expect(oldestHistoryDate({}, now)).toBe('2026-11-01');
    expect(oldestHistoryDate(undefined, now)).toBe('2026-11-01');
    expect(oldestHistoryDate({ plan_level: 'busines' }, now)).toBe('2026-11-01');
  });
  it('pro gets 90 days', () => {
    expect(oldestHistoryDate({ plan_level: 'pro' }, now)).toBe('2026-09-03');
    expect(oldestHistoryDate({ plan_level: 'Pro' }, now)).toBe('2026-09-03');
  });
  it('business gets 12 months', () => {
    expect(oldestHistoryDate({ plan_level: 'business' }, now)).toBe('2025-12-02');
  });
  it('shared devices get 31 days whatever the plan', () => {
    expect(oldestHistoryDate({ shared: true, plan_level: 'business' }, now)).toBe('2026-11-01');
    expect(oldestHistoryDate({ shared: true, plan_level: 'pro' }, now)).toBe('2026-11-01');
    expect(oldestHistoryDate({ shared: true }, now)).toBe('2026-11-01');
  });
});
