import { describe, it, expect } from 'vitest';
import { unproxiedUrl, unproxiedLoader } from './hlsProxy.js';

const REAL = 'https://mcp.navitag.com/live/991318145911/1/stream.m3u8';
// What Capacitor 8's createProxyUrl produces on Android for that GET.
const PROXY = 'https://localhost/_capacitor_http_interceptor_?u=' + encodeURIComponent(REAL);

describe('unproxiedUrl', () => {
  it('recovers the real URL from the Capacitor proxy URL', () => {
    expect(unproxiedUrl(PROXY, 'x')).toBe(REAL);
  });
  it('leaves an unproxied URL alone', () => {
    expect(unproxiedUrl(REAL, 'x')).toBe(REAL);
  });
  it('falls back when the proxy URL has no u param', () => {
    expect(unproxiedUrl('https://localhost/_capacitor_http_interceptor_', REAL)).toBe(REAL);
  });
  it('passes through non-strings', () => {
    expect(unproxiedUrl(undefined, REAL)).toBe(undefined);
  });
  it('makes relative segments resolve to medusa, not localhost (the Android bug)', () => {
    expect(new URL('seg00012.ts', PROXY).href).toBe('https://localhost/seg00012.ts');
    expect(new URL('seg00012.ts', unproxiedUrl(PROXY, REAL)).href)
      .toBe('https://mcp.navitag.com/live/991318145911/1/seg00012.ts');
  });
});

describe('unproxiedLoader', () => {
  class FakeLoader {
    load(context, config, callbacks) {
      callbacks.onSuccess({ url: PROXY, data: '#EXTM3U' }, { loaded: 1 }, context, null);
    }
  }
  it('rewrites response.url before hls.js sees it, keeping other callbacks', () => {
    const L = unproxiedLoader(FakeLoader);
    let got;
    const onError = () => {};
    new L().load({ url: REAL }, {}, {
      onSuccess: (response) => { got = response; },
      onError,
    });
    expect(got.url).toBe(REAL);
    expect(got.data).toBe('#EXTM3U');
  });
});
