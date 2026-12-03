// Regression tests for the 6.2.3 Android QA bugs (2026-12-03, Tenet DCAM009
// 0843), built from the real data that reproduced them.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/utils/http', () => ({ request: { send: vi.fn() } }));

import {
  videoRanges, playableRanges, nextVideoStart, nextVideoAfter, candidatesAt,
  clipsFromPositions, replaceClips, isChecked, loadListCache, saveListCache,
} from './dashcamPlayback.js';
import { waitForHls, parseMediaList } from './dashcam.js';
import { readSignalDbm, isOnWifi } from './telemetry.js';
import { getWarnings, signalLabel } from './deviceMetrics.js';
import VT100MapProcessor from './reportProcessor.js';

const HOUR = Date.parse('2026-12-03T11:00:00Z');           // 19:00 SGT
const TZ = 'GMT+8';

describe('bug 1: "Next video" loop over a 920 ms cache gap', () => {
  // medusa /_rec, CH3, 2026-12-03: two Live pieces 920 ms apart.
  const cache = { 3: [
    { start: 1796297192873, end: 1796297226939, url: 'a' },
    { start: 1796297227859, end: 1796297275192, url: 'b' },
  ] };
  const win = { clips: [], cache, ch: 3, from: HOUR, to: HOUR + 3600e3 };

  it('the timeline still shows one band', () => {
    expect(videoRanges(win)).toHaveLength(1);
  });
  it('the end of the first piece resolves to the start of the second', () => {
    const playable = playableRanges(win);
    expect(playable).toHaveLength(2);
    const nx = nextVideoStart(playable, 1796297226939);
    expect(nx).toBe(1796297227859);
    expect(candidatesAt({ t: nx, ch: 3, cache, uniqueId: '900000400843' })[0]).toMatchObject({ kind: 'cache', url: 'b' });
  });
  it('"Next video" from inside the gap moves forward, never to the playhead', () => {
    const playable = playableRanges(win);
    const t = 1796297227000;                                    // in the gap: "No video"
    expect(candidatesAt({ t, ch: 3, cache, uniqueId: '900000400843' })).toHaveLength(0);
    expect(nextVideoAfter(playable, t)).toBe(1796297227859);
    // From inside a piece (video that failed) it skips to the next piece.
    expect(nextVideoAfter(playable, 1796297200000)).toBe(1796297227859);
    expect(nextVideoAfter(playable, 1796297230000)).toBeNull();
  });
});

describe('bug 2: 0x9201 echoes are not clips', () => {
  const echo = '[{"ch":3,"start":"2026-12-03 19:02:49","end":"2026-12-03 19:02:52","alarm":0,"media":0,"stream":1,"storage":1,"size":297510}]';
  const hourList = JSON.stringify([
    { ch: 3, start: '2026-12-03 19:00:00', end: '2026-12-03 19:10:00', alarm: 0, size: 59556617 },
    { ch: 3, start: '2026-12-03 19:10:00', end: '2026-12-03 19:12:33', alarm: 0, size: 15216307 },
  ]);

  it('one-entry lists in the positions are skipped, real lists kept', () => {
    const got = clipsFromPositions([
      { attributes: { mediaList: echo } },
      { attributes: { mediaList: hourList } },
      { attributes: {} },
    ], TZ);
    expect(got.map((c) => c.startRaw)).toEqual(['2026-12-03 19:00:00', '2026-12-03 19:10:00']);
  });
  it('a camera request near a file end runs to the REAL file end', () => {
    const clips = clipsFromPositions([{ attributes: { mediaList: echo } }, { attributes: { mediaList: hourList } }], TZ);
    const t = Date.parse('2026-12-03T11:02:49.500Z');
    const remote = candidatesAt({ t, ch: 3, clips, uniqueId: '900000400843' }).find((c) => c.kind === 'remote');
    expect((remote.end - remote.base) / 1000).toBeGreaterThan(400);   // to 19:10:00, not 19:02:52
  });
  it('a complete hour answer replaces the camera\'s clips in that hour only', () => {
    const old = [
      ...parseMediaList(echo, TZ),
      ...parseMediaList([{ ch: 1, start: '2026-12-03 19:05:00', end: '2026-12-03 19:06:00' }], TZ),
      ...parseMediaList([{ ch: 3, start: '2026-12-03 18:50:00', end: '2026-12-03 19:00:00' }], TZ),
    ];
    const fresh = parseMediaList(hourList, TZ);
    const out = replaceClips(old, fresh, 3, HOUR, HOUR + 3600e3);
    expect(out.map((c) => `${c.ch} ${c.startRaw}`)).toEqual([
      '3 2026-12-03 18:50:00', '3 2026-12-03 19:00:00', '1 2026-12-03 19:05:00', '3 2026-12-03 19:10:00',
    ]);
  });
});

describe('bug 2: waitForHls reports a stream that ended before it matured', () => {
  const m = (n) => `#EXTM3U\n${'#EXTINF:2.0,\nseg.ts\n'.repeat(n)}`;
  it('absent -> 2 segments -> gone throws "ended"', async () => {
    const probe = vi.fn()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(m(1)).mockResolvedValueOnce(m(2)).mockResolvedValue(null);
    const sleep = vi.fn().mockResolvedValue();
    await expect(waitForHls('u', 45_000, { probe, sleep, endOnGone: true })).rejects.toThrow('ended');
    expect(probe).toHaveBeenCalledTimes(4);
  });
  it('without endOnGone it keeps waiting (old behaviour)', async () => {
    const probe = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(m(2)).mockResolvedValue(null);
    const sleep = vi.fn().mockResolvedValue();
    await expect(waitForHls('u', 5000, { probe, sleep, intervalMs: 1000 })).rejects.toThrow(/did not start/);
  });
  it('a stale manifest cleared at session start is not an end', async () => {
    const probe = vi.fn()
      .mockResolvedValueOnce(m(8)).mockResolvedValueOnce(null).mockResolvedValueOnce(m(6));
    const sleep = vi.fn().mockResolvedValue();
    await expect(waitForHls('u', 45_000, { probe, sleep, endOnGone: true })).resolves.toBe(true);
  });
});

describe('bug 3: the hour in progress is not "checked" for good', () => {
  beforeEach(() => localStorage.clear());
  it('a check made during the hour does not cover it', () => {
    const during = [[HOUR, HOUR + 3600e3, HOUR + 20 * 60e3]];
    const after = [[HOUR, HOUR + 3600e3, HOUR + 3600e3 + 5000]];
    expect(isChecked(during, HOUR, HOUR + 3600e3)).toBe(false);
    expect(isChecked(after, HOUR, HOUR + 3600e3)).toBe(true);
  });
  it('v2 list caches (with echo clips) are not read', () => {
    localStorage.setItem('dashcam:lists:v2:294', JSON.stringify({ checked: [[1, 2, 3]], items: [{ ch: 3, start: '2026-12-03 19:02:49', end: '2026-12-03 19:02:52' }] }));
    expect(loadListCache(294, TZ, HOUR)).toEqual({ checked: [], clips: [] });
    saveListCache(294, { checked: [], clips: parseMediaList(JSON.parse('[{"ch":3,"start":"2026-12-03 19:00:00","end":"2026-12-03 19:10:00"}]'), TZ) }, HOUR);
    expect(loadListCache(294, TZ, HOUR).clips).toHaveLength(1);
  });
});

describe('5a: a held alarm flag is one Event Log entry', () => {
  it('logs gpsAntennaCut once per appearance, like Traccar', () => {
    const p = (i, alarm) => ({
      fixTime: new Date(HOUR + i * 60e3).toISOString(), latitude: 14.6 + i * 1e-6, longitude: 121.0,
      protocol: 'jt808', valid: false, course: 0, attributes: alarm ? { alarm } : {},
    });
    const points = [p(0), p(1, 'gpsAntennaCut'), p(2, 'gpsAntennaCut'), p(3, 'gpsAntennaCut'), p(4), p(5, 'gpsAntennaCut'), p(6, 'gpsAntennaCut')];
    const { events } = new VT100MapProcessor().generateMapData(points);
    expect(events.filter((e) => /antenna/i.test(e.type))).toHaveLength(2);
  });
});

describe('5b: no cellular warning on Wi-Fi', () => {
  // Tenet 0843's position on HUB1122 Wi-Fi, 2026-12-03.
  const wifi = { attributes: { rssi: 0, networkType: 'wifi', container: 'WIFI|HUB1122|192.168.0.102|-44dBm|csq0' } };
  it('reads no cellular signal and says Wi-Fi', () => {
    expect(isOnWifi(wifi)).toBe(true);
    expect(readSignalDbm(wifi)).toBeUndefined();
    const device = { signalLevel: readSignalDbm(wifi), onWifi: isOnWifi(wifi), power: 11.8 };
    expect(signalLabel(device)).toBe('Wi-Fi');
    expect(getWarnings(device)).not.toContain('Weak Network');
  });
  it('cellular rssi 0 still reads Low', () => {
    const cell = { attributes: { rssi: 0 } };
    expect(readSignalDbm(cell)).toBe(-113);
    expect(getWarnings({ signalLevel: -113, onWifi: false })).toContain('Weak Network');
  });
});

describe('bug 2: a 0x9201 the camera ignored is detected early', () => {
  it('no playlist of this session within startWithinMs throws "nostart"', async () => {
    let now = 0;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const probe = vi.fn().mockResolvedValue(null);
    const sleep = vi.fn(async (ms) => { now += ms; });
    await expect(waitForHls('u', 45_000, { probe, sleep, intervalMs: 2000, startWithinMs: 20_000 })).rejects.toThrow('nostart');
    expect(now).toBe(20_000);
    spy.mockRestore();
  });
  it('a stream that started is not "nostart", even if slow to mature', async () => {
    let now = 0;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const m = (n) => `#EXTM3U\n${'#EXTINF:2.0,\nseg.ts\n'.repeat(n)}`;
    let n = 0;
    const probe = vi.fn(async () => (n++ === 0 ? null : m(Math.min(6, Math.floor(n / 3)))));
    const sleep = vi.fn(async (ms) => { now += ms; });
    await expect(waitForHls('u', 45_000, { probe, sleep, intervalMs: 2000, startWithinMs: 20_000 })).resolves.toBe(true);
    spy.mockRestore();
  });
});
