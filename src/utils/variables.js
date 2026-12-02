import { Capacitor } from '@capacitor/core';
export const baseUrl = "https://api.navitag.net/v1"
export const liqKey = "pk.f34251da8132d1cbfbb1baa7f9925265"

// ArcGIS Location Platform key for the Esri map layers (Satellite, Night).
// Referrer-restricted to *.navitag.com / *.navitag.net. Web uses it directly
// (VITE_ARCGIS_APIKEY in .env.local and the Vercel project). The native shells
// (https://localhost, capacitor://localhost) are refused by Esri, so they load
// the same tiles through the medusa Caddy relay, which adds the key server-side
// and answers only the app's WebView user-agent tag "NavitagApp"
// (capacitor.config.json appendUserAgent) with a localhost or empty Referer.
export const arcgisKey = import.meta.env.VITE_ARCGIS_APIKEY || '';
export const esriProxy = Capacitor.isNativePlatform() ? 'https://mcp.navitag.com/tiles/esri' : '';
export const mapLayers = esriProxy || arcgisKey
  ? ['liq', 'osm', 'esriHybrid', 'esriNight']
  : ['liq', 'osm'];

// Esri tile URL templates, shared by the dashcam map (TrackMap.vue); the main
// map builds the same URLs inside @burkaloo/leaflet-vue3 (esriproxy prop).
const ESRI_STATIC = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1';
const ESRI_IMAGERY = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const esriStaticUrl = (style, proxy = esriProxy, key = arcgisKey) => (proxy
  ? `${proxy}/static/${style}/{z}/{y}/{x}`
  : `${ESRI_STATIC}/${style}/static/tile/{z}/{y}/{x}?token=${key}`);
export const esriImageryUrl = (proxy = esriProxy, key = arcgisKey) => (proxy
  ? `${proxy}/imagery/{z}/{y}/{x}`
  : `${ESRI_IMAGERY}?token=${key}`);

export const categoryMapping = [
  { map: 'car', server: 'car', icon: 'fa-car' },
  { map: 'motorcycle', server: 'motorcycle', icon: 'fa-motorcycle' },
  { map: 'person', server: 'person', icon: 'fa-person' },
  { map: 'pickup', server: 'pickup', icon: 'fa-truck-pickup' },
  { map: 'truck4w', server: 'truck', icon: 'fa-truck' },
  { map: 'truck6w', server: 'trailer', icon: 'fa-truck-moving' },
  { map: 'van', server: 'van', icon: 'fa-van-shuttle' },
  { map: 'bus', server: 'bus', icon: 'fa-bus-side' },
  { map: 'suv', server: 'tram', icon: 'fa-truck-field' },
  { map: 'dog', server: 'animal', icon: 'fa-dog' },
  // 'plane' is reused for cat (Traccar has one animal category). It was the old
  // 'pin' option; devices still on 'plane' from that era render as cats.
  { map: 'cat', server: 'plane', icon: 'fa-cat' },
  { map: 'circle', server: null, icon: 'fa-circle' }
]

export const getPlatformInfo = () => {
  // Capacitor.getPlatform() returns 'ios', 'android', or 'web'
  const platform = Capacitor.getPlatform();
  
  // Capacitor.isNativePlatform() returns true for ios/android apps, false for web
  const isNative = Capacitor.isNativePlatform(); 

  // Grab the user agent for browser-specific checks
  const ua = navigator.userAgent || navigator.vendor || window.opera;

  // 1. Detect if it's a mobile browser (Safari/Chrome on phone)
  const isMobileWeb = platform === 'web' && /android|iphone|ipad|ipod/i.test(ua);

  // 2. Detect Desktop Web
  const isDesktopWeb = platform === 'web' && !isMobileWeb;

  // 3. Detect In-App Browsers (Facebook, Instagram, Twitter, LinkedIn, etc.)
  // These append specific strings to the User Agent when opening links internally
  const isInAppBrowser = /FBAN|FBAV|Instagram|Twitter|LinkedInApp|Line|MicroMessenger/i.test(ua);

  return {
    platform,         // 'ios', 'android', or 'web'
    isNative,         // true if it's your compiled app downloaded from the App Store / Play Store
    isWeb: platform === 'web', 
    isMobileWeb,      // true if accessed via phone browser
    isDesktopWeb,     // true if accessed via computer browser
    isInAppBrowser,   // true if clicked from a social media app
  };
};