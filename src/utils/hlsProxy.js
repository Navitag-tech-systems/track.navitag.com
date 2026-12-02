// Capacitor 8 with CapacitorHttp enabled rewrites every absolute GET XHR to
// https://localhost/_capacitor_http_interceptor_?u=<real url> (native-bridge.js
// createProxyUrl), so xhr.responseURL is the proxy URL. hls.js resolves the
// playlist's RELATIVE segment URIs (medusa writes seg00012.ts / r00001.ts)
// against responseURL, giving https://localhost/seg00012.ts -> 404 ->
// fragLoadError on every segment while the playlist itself keeps refreshing.
// That broke dashcam Live and Playback on Android 6.2.0/6.2.1 (iOS plays HLS
// natively, web is not proxied). Restore the real URL before hls.js sees it.
const CAP_PROXY_PATH = '/_capacitor_http_interceptor_';

export function unproxiedUrl(url, fallback) {
  if (typeof url !== 'string' || !url.includes(CAP_PROXY_PATH)) return url;
  try {
    return new URL(url).searchParams.get('u') || fallback;
  } catch {
    return fallback;
  }
}

// Wrap an hls.js loader class (Hls.DefaultConfig.loader) so every successful
// response carries the real URL. A no-op on web, where nothing is proxied.
export function unproxiedLoader(Base) {
  return class UnproxiedLoader extends Base {
    load(context, config, callbacks) {
      super.load(context, config, {
        ...callbacks,
        onSuccess: (response, stats, ctx, details) => {
          if (response) response.url = unproxiedUrl(response.url, context.url);
          callbacks.onSuccess(response, stats, ctx, details);
        },
      });
    }
  };
}
