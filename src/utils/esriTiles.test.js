import { describe, it, expect, vi, beforeEach } from 'vitest';

// Native builds load the Esri layers through the medusa relay (no key in the
// URL); web keeps the referrer-locked key. See utils/variables.js.
let native = false;
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native, getPlatform: () => (native ? 'android' : 'web') },
}));

async function load() {
  vi.resetModules();
  return import('./variables.js');
}

describe('Esri tile URLs', () => {
  beforeEach(() => { vi.unstubAllEnvs(); });

  it('native: relay URLs, no token, all four layers offered even without a key', async () => {
    native = true;
    vi.stubEnv('VITE_ARCGIS_APIKEY', '');
    const v = await load();
    expect(v.esriProxy).toBe('https://mcp.navitag.com/tiles/esri');
    expect(v.mapLayers).toEqual(['liq', 'osm', 'esriHybrid', 'esriNight']);
    expect(v.esriStaticUrl('arcgis/navigation-night')).toBe('https://mcp.navitag.com/tiles/esri/static/arcgis/navigation-night/{z}/{y}/{x}');
    expect(v.esriImageryUrl()).toBe('https://mcp.navitag.com/tiles/esri/imagery/{z}/{y}/{x}');
    expect(v.esriStaticUrl('arcgis/imagery/labels')).not.toContain('token=');
  });

  it('web with a key: direct Esri URLs with the token', async () => {
    native = false;
    vi.stubEnv('VITE_ARCGIS_APIKEY', 'KEY123');
    const v = await load();
    expect(v.esriProxy).toBe('');
    expect(v.mapLayers).toEqual(['liq', 'osm', 'esriHybrid', 'esriNight']);
    expect(v.esriStaticUrl('arcgis/navigation-night')).toBe(
      'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/navigation-night/static/tile/{z}/{y}/{x}?token=KEY123');
    expect(v.esriImageryUrl()).toContain('ibasemaps-api.arcgis.com');
  });

  it('web without a key: only Streets and OSM', async () => {
    native = false;
    vi.stubEnv('VITE_ARCGIS_APIKEY', '');
    const v = await load();
    expect(v.mapLayers).toEqual(['liq', 'osm']);
  });
});
