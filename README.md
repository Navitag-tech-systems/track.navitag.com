### PROJECT OVERVIEW AND STATUS

# Navitag Track - GPS Tracking Frontend

Vue 3 + Capacitor 8 mobile app for GPS device tracking. Connects to `api.navitag.net` (PHP/Slim backend) and Traccar servers (GPS tracking backend behind Caddy reverse proxy).

**Stack:** Vue 3, Capacitor 8, Tailwind CSS, Pinia, Vue Router, Leaflet (leaflet-vue3)

---

## TODO

**Lifecycle / session — manual regression tests before shipping:**
- [ ] Logout → sockets close, stores clear, redirected to `/login`
- [ ] Cold boot while logged in (persisted session) → silent reconnect
- [ ] Native: background the app → socket disconnects; foreground → `checkConnectionAndReconnect` fires
- [ ] Toggle airplane mode while logged in → `networkStatusChange` triggers reconnect on recovery (no `<Error />` flash on recovery)
- [ ] Simulate socket drop (kill server / drop WS) → 5s auto-reconnect via `handleSocketDisconnect`
- [ ] Simulate posbroker drop (close the broker WS from devtools) → 5s broker reconnect with token refresh; shared-to-me positions resume
- [ ] Leave the app open > 1 hour, then force a broker drop → token-refresh-then-reconnect lands a valid CONNACK
- [ ] `linkDevice/success` flow → `reloadAndReconnect` refetches devices and reconnects socket
- [ ] Concurrent trigger (foreground + network recover same moment) → only one reconnect runs (lock works)
- [ ] 401 during `startSession` → token refresh retry succeeds on second attempt

**PWA maintenance — see "PWA maintenance" subsection under Project Status.**

## Project Status

### 6.2.4: dashcam Playback fixes from the 6.2.3 QA (2026-12-03, on `main`)
- From the 6.2.3 Android QA against the Tenet DCAM009 0843 (bench, parked, on Wi-Fi). All shared code: web, iOS and Android had every bug. Causes verified against medusa `/_rec`, Traccar positions/events and the Tenet's own 0x9205 list; regression tests in `src/utils/qa623.test.js` use that data.
- **"Next video" did nothing.** The timeline joins pieces < 1 s apart, `candidatesAt` does not: two cache pieces 920 ms apart made the end of the first resolve into the gap ("No video"), and the button's label looked 1 s ahead while the tap re-resolved the playhead. Navigation now uses `playableRanges` (no gap joining); the button shows and plays `nextVideoAfter(playable, t)`.
- **"The video did not start" near a file end.** The clip list was made of the camera's own one-entry 0x1205 echoes of past 0x9201 requests (Traccar stores them like lists; `loadDay` took them as clips), so requests shrank to 2-3 s. `clipsFromPositions` now skips one-entry lists; a complete hour answer replaces that camera's clips (`replaceClips`); list cache key `v3`. A camera stream that ends before it matures (medusa deletes the live dir) is detected (`waitForHls` `endOnGone`) and played from the medusa cache; less than 3 s left in a file (`MIN_REMOTE_MS`) skips to the next video; a 0x9201 the camera ignores (no reply, no stream, seen 2026-12-03) is re-sent once after 20 s (`startWithinMs`).
- **All (3) showed "No video" while all cameras recorded.** `checkHour` skipped the 0x9205 hour list when the hour had no driving and the timeline had anything (Live cache, echoes), so a parked camera's recordings were never listed. Skip removed; a check made during the hour no longer marks it checked (`isChecked`).
- **Layout:** Playback camera chips, clock and speed moved to a row under the video (as Live); in the grid the main cell's messages are compact and every camera name is bottom-left (also Live), clear of the camera's own date stamp.
- **Seek during a camera stream** could put the playhead back where the old stream was ("No video at 19:13" after seeking to 19:12:38): the old video's clock is ignored while a newer `playAt` resolves (`sourceToken`).
- **Event Log:** an alarm flag held over consecutive reports is one entry (rising edge, as Traccar raises it): 220 → 12 "Gps Antenna Cut" for the Tenet on 12-03.
- **Wi-Fi devices:** `networkType: 'wifi'` (Tenet) shows "Wi-Fi" and no "Weak Network" (its rssi 0 read as CSQ 0).
- **Device list search** kept in `sessionStorage` (the page is rebuilt on app resume).
- Not done: Route History map labels overlapping when parked (in `@burkaloo/leaflet-vue3`).

### 6.2.2: Android dashcam video, tab bar, native map layers, history windows, shared-device notifications (2026-12-02, on `main`)
- Found by the Surface agent's 6.2.1 test on the OPPO gateway phone (queue tasks #835/#836, screenshots `C:\agent\results\android-621\` on the host).
- **Dashcam Live + Playback never played on Android** (6.2.0 and 6.2.1, `fragLoadError`). Capacitor 8 with CapacitorHttp rewrites every absolute GET XHR to `https://localhost/_capacitor_http_interceptor_?u=<url>`; hls.js resolves medusa's relative segment URIs (`seg00012.ts`, `r00001.ts`) against `xhr.responseURL`, so every segment went to `https://localhost/seg00012.ts` (404) while the playlist kept refreshing. Fix: `src/utils/hlsProxy.js` `unproxiedLoader` wraps `Hls.DefaultConfig.loader` and restores the real URL (`HlsVideo.vue` `loader:`). No-op on web; iOS plays HLS natively and was never affected. The missing 5-minute auto-pause was a consequence (the limit is cleared once every camera failed).
- **Bottom tab bar covered page bottoms on Android.** The nav pads with `pb-safe-bottom` (the SystemBars-injected `--safe-area-inset-bottom`), but `<main>` and the toast padded with raw `env(safe-area-inset-bottom)`, which is 0 in the Android WebView, so the lowest ~44 px of every page sat under the nav (Route History "Video Playback", tracker list). Both now use `var(--spacing-safe-bottom)`; same for the dashcam layout maths (`dashcamLayout.css`, `LiveStream.vue`, `PlaybackView.vue`).
- **Dashcam time picker / download sheets** were inside the page's `z-10` stacking context, under the tab bar and the map's Leaflet controls (confirm button unreachable). Now `<Teleport to="body">` at `z-[60]`.
- **Live camera chips** wrap instead of scrolling, so "All (n)" is no longer half under the Start button.
- **Native map layers (Satellite, Night).** The ArcGIS key is referrer-locked to `*.navitag.com`; the WebViews (`https://localhost`, `capacitor://localhost`, which sends no Referer) are refused. Native now loads Esri tiles from the medusa Caddy relay `https://mcp.navitag.com/tiles/esri/{static/<style>|imagery}/{z}/{y}/{x}`, which adds the key server-side and answers only User-Agent containing `NavitagApp` (`capacitor.config.json` `appendUserAgent`) with a localhost or empty Referer (403 otherwise, 404 for other styles). Rollback: delete the `/tiles/esri/*` handle in `/root/navitag-stack/caddy/Caddyfile` (backup `Caddyfile.bak.20261202-esri-tiles`) and `caddy reload`. Main map: `@burkaloo/leaflet-vue3` 2.5.0 `esriproxy` prop; dashcam map: `utils/variables.js` `esriStaticUrl`/`esriImageryUrl`. Web unchanged (direct, key). Older native builds (no UA tag) keep 2 layers.
- **History windows** (`utils/historyWindow.js`, mirrors api `src/Support/HistoryWindow.php`, deployed 2026-12-02): business 12 months, pro 90 days, basic 31 days, every shared device 31 days. Route History picker + previous-day button.
- **Shared-device notifications.** Grantees with `notification:read` (no `energy:read`) can now open device settings (`utils/scopes.js` `canOpenDeviceSettings`; DeviceCard, deviceById, map panel); Usage Metrics stays hidden without `energy:read`. Account page "Notification types" moved to `components/NotificationTypeRules.vue`: each type expands to a per-device list (shared devices show "Shared by <owner>") with its own switch; failures revert, 403 refetches. Device-settings checkbox now reverts on a failed save.
- **6.2.3 (same day):** the 6.2.2 on-device check (queue #843) passed history window, layers, shared notifications and Playback; Route History still needed a scroll on the 720x1612 phone. The decorative clock icon is hidden at viewport height <= 820 px, and the tracker list scrolls itself into view when opened. Live untested (both V5N offline); retest queued #845 for 2026-12-03 10:00.
- Tests: `hlsProxy`, `historyWindow`, `esriTiles`, `scopes`, `NotificationTypeRules`, `deviceSettings` (new) + `map/index`, `TrackMap` updated. Full suite 261/261; production build OK.

### No-fix coordinates (device-in-Africa) + lighter no-fix marker (2026-11-19 PM, on `main`, web deployed by push; native apps not rebuilt)
- Cause: the Tenet DCAM009 (jt808) sends no-fix reports at 0,0 AND at near-zero junk (e.g. lat 0.008068) with `valid:false`. The 2026-11-18 check rejected only exact 0,0 and adopts a `valid:false` position on first sight, so a cold load during a junk report put the marker in the Gulf of Guinea; every later report was also `valid:false`, so the marker never moved back.
- `src/utils/gps.js` `hasRealCoords`: finite and outside the 1-degree box around 0,0. Used by `processSocketData`, the history route (`utils/reportProcessor.js`: junk points keep telemetry/events but take the last real coordinates; leading junk dropped) and dashcam playback (`utils/dashcamPlayback.js` `toTrack`).
- Cold load on a no-fix report: `restoreLastFix` fetches `/api/positions` for the last 1 h, then 6 h, then 24 h and places the marker at the last usable fix (valid preferred). Once per device per session; owned devices only.
- Yellow = online AND (`valid === false` OR Traccar `outdated` OR no usable coordinates). Colour lightened to `#fef08a` (Tailwind yellow-200).
- Tests: `src/utils/gps.test.js` (new) + `devices.resume.test.js`. Full suite 230/230.

### Light-yellow marker for online devices without a GPS fix (2026-11-19, on `main`, web deployed by push `deeb9db`; native apps not rebuilt)
- `src/stores/devices.js` `markerColor`: new `MARKER_NO_FIX = '#fde047'` (Tailwind yellow-300). Priority is now alarm red > online with `device.valid === false` light yellow > online green > offline grey. Only an explicit `false` counts; a missing position or undefined `valid` stays green. Offline devices stay grey regardless of `valid`.
- `valid` is already applied from every report (2026-11-18 change below), so the colour flips on the next invalid/valid report via the existing `refreshMarkerColor` path, and the marker stays at the last valid fix.
- Tests: `src/stores/devices.resume.test.js` covers yellow, green for true/undefined, alarm over yellow, offline/stale over yellow. Full suite 222/222.

### Invalid GPS fixes no longer move the map marker (2026-11-18, on `main`, web deployed by push; native apps not rebuilt)
- `src/stores/devices.js` `processSocketData`: a position's GPS fields (latlon, speed, bearing, accuracy, fixTime, address, geofences) and its map marker are adopted only when the fix has real coordinates — `adoptPosition = realCoords && (pos.valid !== false || !device.latlon)`, where `realCoords` is finite lat/lon and not `0,0`. Non-GPS telemetry (ignition, power, battery, alarm, event, sat, hdop, signal, valid flag, lastSeen, connectionType) is applied unconditionally on every report.
- Effect: a `valid:false` report (Traccar copies the last valid lat/lon into it) shows at the last valid fix, including first sight on a cold load; a later invalid or `0,0` fix never drags an already-positioned marker; alarm/offline colour still updates in place via `refreshMarkerColor`.
- Positions enter only through the Traccar socket snapshot (no `/positions` fetch, no localStorage), so "last known" means the device's latest Traccar row. Gap: a device whose single newest Traccar row is a literal `0,0` with no valid fix behind it is list-only until a real fix (would need a history lookback to close).
- Tests: `src/stores/devices.resume.test.js` (0,0 never moves marker + keeps telemetry; valid=false shown at last-known on first sight; valid=false never moves a positioned device). Full suite 221/221.

### Dashcam Playback starts by itself after "Looking for video" (2026-11-07, on `main`, web deployed by push; native apps not rebuilt)
- `PlaybackView.vue`: new `autoPlay` flag, set when an hour is opened (page open, Route History link, hour picker, hour arrows, rolling into the next hour) or "Check again" is pressed. While set, video found for the hour plays without a tap, **including streaming it off the camera (0x9201, vehicle SIM data)** when that is its only copy. Before, opening an hour never woke the camera and stopped on "tap to play".
- Cleared when playback starts, when the user takes over (play/pause, seek, skip, camera, download) and when the hour's video check finishes, so a camera that wakes later (vehicle switched on) never streams to an unattended page. A camera that is off is never woken.
- Test: `src/components/dashcam/PlaybackView.autostart.test.js` (fails on the previous version).

### Route History: Video Playback for dashcams (2026-11-07, on `main`, web deployed by push; native apps not rebuilt)
- `src/views/history/setup.vue`: when the selected tracker `isDashcam`, a **Video Hour** selector follows the date (24 hours, later-than-now hours of today disabled, defaults to the current hour) and a **Video Playback** button sits below Generate Report.
- The button opens `/dashcam/<id>?tab=playback&day=YYYY-MM-DD&hour=H`. `views/dashcam/index.vue` parses it with `playbackStartFromQuery` (utils/dashcamPlayback.js; local time; null when missing, malformed or in the future) and passes `startAt` to `PlaybackView`, which opens on that hour instead of the latest driving hour.
- Tests: `src/views/history/setup.test.js`, `src/views/dashcam/index.test.js`, `playbackStartFromQuery` cases in `src/utils/dashcamPlayback.test.js`.

### Map: Video button on the selected-device panel (2026-11-07, on `main`, web deployed by push; native apps not rebuilt)
- `src/views/map/index.vue`: a video icon button left of the gear/Details buttons, shown only when `isDashcam(device)` (jt808 protocol or `attributes.videoChannels`), opening `/dashcam/<id>` — same rule and route as the Video button on DeviceCard. Test: `src/views/map/index.test.js`.

### Business emails on /account (2026-11-07, on `main`, web deployed by push; native apps not rebuilt)
- `src/components/BusinessEmailSettings.vue` on `/account`, below Profile. Renders only when `GET /business/settings` returns accounts: the caller owns linked `business` units of an ACTIVE `business_accounts` row. A failed fetch also hides it.
- Edits billing emails (the real billing recipients, first = main/To), daily report and weekly report recipients + on/off switches; `PUT /business/settings/{id}`. Report emails are stored only — no report job exists yet.
- Validation mirrors the API (`src/utils/businessEmails.js`): ≥1 billing email, enabled report needs a recipient, max 10 per list.
- Tests: `src/utils/businessEmails.test.js`, `src/components/BusinessEmailSettings.test.js`. API live-tested 18/18 on an internal test account (restored).

### Geofence name replaces address when inside (2026-11-07, on `main`, web deployed by push; native apps not rebuilt)
- Label = the caller's geofence name when the position is inside one, else the address. Shown in DeviceCard, map selected-device strip, device detail, daily-route timeline.
- Scope: only the caller's geofences (`deviceStore.geofences`, from `GET /geofence` = the caller's Traccar group). Never the owner's.
- Owned devices: Traccar `geofenceIds` (evaluated against the caller's group; matches geofence notifications).
- Shared devices: point-in-polygon (`src/utils/geofence.js`) on the caller's polygons, because Traccar evaluates a device only against its owner's group.
- Live labels: `deviceStore.locationLabels` computed (re-derives on position / geofence change, not per render). History: computed once per load.
- Tests: `src/utils/geofence.test.js`, `src/stores/devices.geofenceLabel.test.js` (synthetic owner/sharee fixtures). Verified against live tserver1 data for one shared fleet on 2026-11-07: sharee polygon results matched the owner's Traccar `geofenceIds` on all 18 units.

### Dashcam "All" cameras back in Live, new in Playback (2026-11-06, on `main`, web deployed by push; native apps not rebuilt; not tested on a dashcam)

**Live (`LiveStream.vue`):** the "All (n)" chip is back (removed in c284f52) on top of the current view (map, 5-min limit, serialised start/stop, real aspect). State is a list of streams, one per camera, each tagged with its start run: All sends one 0x9101 per camera 300 ms apart, HLS waits run in parallel, tiles fail independently (the limit keeps running unless every camera failed), Stop / limit / leave send videoStop for every started camera, and a change of choice stops all current streams before starting the next set. The late-stop guards are per camera (a 0x9101 still in flight when superseded is closed again unless that camera is in the new set). Grid = 2 columns; the box aspect is frame × 2 / rows so the layout sizing still fits. Tests: `LiveStream.test.js` (+5).

**Playback (`PlaybackView.vue` + new `PlaybackTile.vue`):** "All (n)" chip; the selected camera stays the main player (playhead, sound, timeline, download, clip-list checks) and each other camera is a muted `PlaybackTile` that follows the playhead: same source order (hub → cache → camera), re-resolves only when the playhead crosses into other video, seeks hub/cache video back when it drifts > 1.5 s, and streams its own camera (0x9201, own medusa playlist) only while the main player plays — stopped on pause, Download, leave and unmount. A camera stream cannot seek, so it runs alongside without correction. Tapping a camera chip leaves All. Tests: `PlaybackTile.test.js` (5). **Unverified on hardware:** two simultaneous 0x9201 on one V5N.

### Navtelecom, h02 and jt808 telemetry read like startek (2026-11-06, on `main`, web deployed by push; native apps not rebuilt)

All position telemetry now goes through `src/utils/telemetry.js` (history `reportProcessor.js`, live `stores/devices.js`, CSV `positionsCsv.js`). Profiled from a real day per protocol: **navtelecom** (FUJI) sends no `ignition` — it is `in1` — and its `event` is Navtelecom's 4-digit numbering; **jt808** (V5N) has no `power`/`battery` and `rssi` on the CSQ 0..31 scale; **h02** has alarms only in `alarm`. So: ignition = `attributes.ignition` → navtelecom `in1` → VT100 `input` bit 1 (startek/osmand only); iStartek event codes are read only on startek/osmand; other protocols use Traccar `alarm` keys (`powerCut`/`powerRestored`/`lowBattery` drive the same state machine, `sos`/`overspeed` map to SOS/Speeding, anything else is shown under its humanised name); rssi 0..31 → dBm (2·CSQ−113, 99 = unknown) for the GSM events and the live signal label. Real-day run: navtelecom 13 ignition-on / 12 off (was 0), jt808 10/9 + 2 GSM-low, h02 13/12, startek unchanged. Tests: `src/utils/telemetry.test.js`. **Server-side gap:** Traccar itself still has no `ignition` for navtelecom, so Traccar ignition events/notifications and ignition-based trips stay off until a computed attribute `ignition = in1` is linked to those devices on tserver1.

### Dashcam map: opens on the user's map layer, own layer button (2026-11-05, on `main`, web deployed by push; native apps not rebuilt)

`TrackMap.vue` (Live, Playback, demo viewer) opens on the base map chosen on the main map (`localStorage` `navitag.mapLayer`, filtered by `mapLayers`; fallback Streets) instead of always Streets. A layer button under the recenter button cycles the same layers (Streets → OpenStreetMap → Satellite → Night; native/no key = Streets ↔ OpenStreetMap). The change stays in that viewer and is never written back, so the main map is unaffected. The tile definitions are a **copy** of `@burkaloo/leaflet-vue3` `leafletMap.vue` `mapOptions` (2.4.0) — keep both in step when a layer changes (option 1 of 3; chosen over a shared module or a second package instance, which both need a package release). Tests: `src/components/dashcam/TrackMap.test.js`.

### Dashcam Live + Playback: map beside/below the video, one camera at a time (2026-11-03, on `main` — deployed 22:40 +08 as `1d3bead`, Vercel READY; native apps not rebuilt)

**Layout (`dashcamLayout.css`, shared by `LiveStream.vue` and `PlaybackView.vue`):** stacked below 1024 px (video column on top, map filling the rest down to the bottom nav); side by side from 1024 px (video column left, map right, both exactly the height between the page header and the nav). Playback's hour bar sits above the video when stacked and above the map side by side, so the left column holds only video + timeline + controls. The video box takes the stream's REAL frame shape (`HlsVideo` emits `aspect` = videoWidth/videoHeight; `dashcamAspect.js` remembers it per device + tab for the session): the V5N streams live at 704×576 (11:9, the Live default) but records 1280×720 (16:9, the Playback default), so a fixed 16:9 box put black bars beside live video and made it small. Sizes are explicit because the app's `<main>` grows past the viewport (the whole page scrolls) instead of scrolling inside when a page is too tall — that pushed the map and its zoom buttons under the nav. `--dc-chrome` = header 121 + nav 49 px (+ safe areas). Measured with the app's frame, Live / Playback: 390×844 stacked, video 390×319 / 308×252, no page scroll; 1024×768 side by side 613×502 / 490×401; 1536×770 654×535 / 717×403 (16:9 recording); 1920×1080 1033×845 / 872×713; only Playback at 1023×768 scrolls (2 px, 180 px video floor). Live's LIVE timer and km/h moved from the video into the camera bar: the box is now the exact frame, so overlays covered the camera's own date/GPS stamp. Playback's overlays (camera chips, time, km/h) still cover the stamp on 16:9 recordings, as before this change.

**Live map:** `TrackMap` (`mode="live"`) with the vehicle position from the live device store (`device.latlon` / `bearing` / `speed` / `fixTime`, Traccar socket — no extra requests) and a trail of the fixes received while the tab is open (max 500 points). Follows the marker until dragged; crosshair re-follows. Label on the map = last fix time only ("h:mm:ss AM"), or "No GPS position yet".

**One camera at a time:** the Live "All (n)" grid is removed; Live and Playback each run at most one camera stream. JT1078 has no channel switch on an open stream (each 0x9101/0x9201 is its own connection), so a switch sends the stop (videoStop / 0x9202) for the current camera first, then starts the next. LiveStream serialises start/stop through a promise chain; both views re-send the stop if a switch lands while the previous start command is still in flight; PlaybackView also invalidates a starting camera stream on route leave / unmount. Review fixes (independent review, same day): no 0x9101/0x9201 is sent if the stream was stopped/switched/left while the medusa `_session` label POST was in flight; an abort during the last HLS probe no longer shows the old camera's error; a start queued behind a stop does not run after leaving (`disposed`); during a switch the next camera shows as waking (Cancel), never "Tap Start"; a start/player error clears the 5-min limit so "Live paused" no longer replaces it. Tests: `LiveStream.test.js` 11 (one camera at a time ×3, review races ×5; the two label tests fail without the fix), 143/143 total.

**Real-device test 2026-11-03 13:24–13:56 UTC, Chrome + local build, NLQ 2538 (5295, Traccar 249, driving):** Live CH1/CH2/CH3 play (~10–26 s to first frame); map position/heading match the camera's own overlay; Stop and leaving the tab close the stream within 1 s (medusa `_status`); Playback camera stream CH1→CH2 and leaving Playback while CH3 starts both close cleanly. App command order was correct in every case. **Device fault, 1 of 6 Live switches:** the V5N acked a 9102 for ch2 (result 0) but kept streaming 37 s, and a 9102 sent while ch3 was still dialing was never acked — ch3 connected anyway; 3 streams overlapped 2 s; ch2+ch3 closed only when the next camera connected (Traccar log 13:27:54–13:28:33). Cost: 66 s extra stream (~6 MB at 733 kbps); the medusa idle watchdog caps any orphan at 60–90 s. A medusa-side socket close on stop would cut that to ~1 s (not built).

### Dashcam Playback: time-based player (2026-11-03, on `main`, web DEPLOYED; native apps not rebuilt)

The Clips tab (`ClipBrowser.vue` + `ClipPlayer.vue`, removed) is replaced by a **Playback** tab (`PlaybackView.vue`; old `?tab=clips` links still open it). Layout = design option D: an hour bar (`‹ 18:00 – 19:00 ›`, tap opens `DayHourPicker.vue` — a week of days and a 24-hour grid with GPS driving minutes per hour and a dot where video is known), the video with camera chips, `PlaybackTimeline.vue` (strip scrolls under a fixed centre playhead: GPS speed line, ONE "video exists" band, alarm marks, zoom), controls, and a `TrackMap` that shows where the vehicle was at the playhead.
- **One timeline, no source labels.** `utils/dashcamPlayback.js` `candidatesAt()` picks, best first: the hub-sync copy (HEAD on `/sync/lookup`), the medusa rolling cache (`/live/_rec`), else a 0x9201 stream from the camera — now sent to the **medusa** receiver (not Traccar's) so it is recorded into the cache as it plays. The UI never shows which.
- **Clip list per hour.** Opening an hour with driving sends one 0x9205 for that hour when the unit is online (offline: "Check when on" queues it). Answers and checked windows are kept per device in `localStorage` (`dashcam:lists:<id>`, 7 days) because Traccar files each answer under the day it arrived. Decoder garbage (ch 15–17, year 2001, multi-day spans) is dropped by `saneClips()`.
- **Download** (`DownloadSheet.vue`, `utils/saveVideo.js`): opening it pauses the player and stops any camera stream. 1/3/5/10 min ENDING at the playhead, ONE camera (radio, default = the camera being watched), one progress bar. `planDownload()` uses a hub slice when one hub file holds the whole range, else streams from the camera only the parts missing from the rolling cache (one 0x9201 per recording file, recorded by medusa as it arrives), then medusa cuts one mp4 from the cache (`/live/_clip`, stitched across sessions). Two taps by design: Download, then Save (`navigator.share` on phones, `<a download>` on desktop; iOS cannot save without a fresh tap). Native shell opens the URL in the system browser.
- **Live-tested 2026-11-03 on 5295 (NLQ 2538):** per-camera 0x9205 gives 12 clean 5-minute files per camera-hour and marks the hour checked in ~28 s; camera playback starts in ~18 s; cached replay starts in ~0.3 s without waking the camera; a 1-min download that needed the camera completed in 83 s. Found: playback recorded on arrival time ran ~3.5 % fast (58 s of camera time in 56 s, i.e. 2–3 s map offset), the last ~4 s of a fetched piece were cut by stopping early (fixed in the app), and the re-encode ran ~6 Mbps (43 MB/min).
- **Backend (`navitag/scripts/medusa`, DEPLOYED 2026-11-02 16:10 UTC):** `jt1078-hls/hls.py` records every stream (ffmpeg tee) into `/root/hls/rec/<sim>/<ch>/<session>/` (container filesystem: survives `docker restart`, not a recreate), keeps the newest 3600 s per camera, serves `/_rec`, `/rec/.../vod.m3u8`, `/_clip`, `POST /_session`; `dashcam-sync/app.py` adds `/slice/`. Server backups: `/opt/jt1078/hls.py.bak-20261102-prerec`, `/opt/dashcam-sync/app.py.bak-20261102-preslice`. Verified over `mcp.navitag.com`: all endpoints and their 400/404 cases, CORS, and a real 10 s hub slice (1080p + AAC, 10.1 s). **DEPLOYED 2026-11-03 ~17:39 UTC** (backup `/opt/jt1078/hls.py.bak-20261103-prestitch`): `/_clip` joins the needed segments then cuts (exact length); PLAYBACK is stream-COPIED and timed by frame count at the camera's 15 fps (V5N profile: rec 720p 768 kbps 15 fps CBR) — measured on 5295: 816 kbps, camera stamp = player clock after 56 s, 1-min download 5.9 MB (was ~43 MB); LIVE keeps the re-encode, capped CRF 28 / ≤2 Mbps — measured 733 kbps; `POST /_session?…&live=1` announces a live view (LiveStream calls `labelLive`), and an UNannounced connection within 120 s of a playback (a camera re-dial) is streamed but not recorded.
- Tests: `src/utils/dashcamPlayback.test.js` (21). Not built yet: the all-cameras grid (design D3).
- **Map fix (2026-11-03, after `bd01768`):** the playback map rendered 0 px tall in production — its wrapper had only `flex-1 min-h-[260px]`, so `TrackMap`'s `h-full` had no definite height to resolve against. TrackMap now sits in an `absolute inset-0` box inside that wrapper (same idea as `viewer.vue`'s explicit `h-[42vh]`).

### Map layers: Satellite + Night (2026-10-29, on `main`)

`@burkaloo/leaflet-vue3` **2.4.0**. The map's layer button now cycles four base maps in order — Streets (LocationIQ) → OpenStreetMap → Satellite (Esri World Imagery + roads/labels) → Night (Esri navigation-night) — and the last one shown is reopened on the next start (`localStorage` `navitag.mapLayer`, via the map's `tile-change` event; unknown/unoffered values fall back to Streets). Layer list and key live in `src/utils/variables.js` (`mapLayers`, `arcgisKey` from `VITE_ARCGIS_APIKEY`, set in `.env.local` locally and in the Vercel project for production). The ArcGIS Location Platform key is referrer-restricted to `*.navitag.com` / `*.navitag.net`, so native builds (capacitor://localhost, https://localhost) are offered Streets and OpenStreetMap only. No attribution is drawn (decision 2026-10-29; Esri's terms ask for "Powered by Esri"). Approved from a side-by-side preview of 14 candidates; Terrain was dropped after testing.

### Dashcam live: 5-minute session limit + Chrome player fix (2026-10-29, on `main`)

**Player fix (`HlsVideo.vue`):** Chrome 156 answers `canPlayType` for HLS, so live went to Chrome's built-in player, which (a) requested medusa with credentials — rejected, because medusa answers `Access-Control-Allow-Origin: *` — and (b) dies with `DEMUXER_ERROR_COULD_NOT_PARSE` after ~4 min. Native HLS is now used only on Apple WebKit (iOS, desktop Safari); everything else uses hls.js, and credentials are sent only for Traccar `/api/stream` playback, never for medusa live. Verified in Chrome 156 as burkedev on NLQ 2537: hls.js playback, then the paused screen at the limit.

`LiveStream.vue` stops a live session `LIVE_SESSION_LIMIT_S` (300 s, `src/utils/dashcam.js`) after Start, sending the same `videoStop` per channel as the Stop button, and shows a "Live paused — Paused after 5 min" screen with a Resume button (the per-session data estimate line was removed 2026-10-29) (the bottom Start button also reads Resume); Resume restarts the same camera(s) with a fresh 5-minute window, as does switching camera. Covered by `src/components/dashcam/LiveStream.test.js` (fake timers: stop at the limit, Resume, manual Stop cancels the limit). Reason: customers left the page open and single streams ran up to 4 h 35 min (300 MB) from the unit's SIM. Server side, medusa `hls.py` also closes any stream nobody has fetched for 60 s (deployed 2026-10-29), which covers closed tabs and locked phones; the in-app limit covers a page left open and visible. Background timers are throttled by browsers, so on a hidden page the stop can fire late; the medusa watchdog ends those streams anyway.

### Fuel receipt scan (2026-10-27, on `main` as `75a959b`, Vercel READY; backend deployed 14:49 UTC)

`src/components/energy/ReceiptScanner.vue`, used at the top of the refuel form (`src/views/energy/forms/refuel.vue`): "Scan" opens the camera through a plain `<input type="file" accept="image/*" capture="environment">`, "or choose a photo" opens the library (same input without `capture`). No Capacitor plugin, so it works in the installed PWA on iOS Safari and Android Chrome as well as in the native shells. The photo is scaled to ≤ 1,568 px on the long edge on a canvas (`createImageBitmap` with `imageOrientation: 'from-image'` so EXIF rotation is applied; `<img>` fallback), sent as a JPEG data URL to `POST /energy/receipt-ocr` (api v1, Claude Haiku 5.5, 90 s timeout — `request.send` now honours `timeout` on the web/ky path too), and the response pre-fills liters, amount, odometer, station name/address and the receipt's time (which turns "Use current time" off). The tank level is never on a receipt and stays the user's. Warnings from the server (not a fuel receipt, totals mismatch, receipt older than 30 days, date in future/unreadable, values out of range) are shown under the thumbnail; nothing is saved until the user submits. Backend: `api.navitag.net/v1` `Energy::receiptOcr` + `Services/ReceiptOcr.php` (`CLAUDE_PLATFORM_APIKEY`), live since 2026-10-27 14:49 UTC; smoke-tested end to end as the Civic's owner (synthetic receipt → every field correct in 2.9 s).

### Business join links + install guide (2026-10-26, on `main`, pushed)

`/join/:code` (public, `src/views/join/index.vue`): shows the business name and vehicle count from `GET /join/{code}`. Signed out → the code (and business name) is stored in localStorage (24 h TTL, `src/utils/join.js`) and the visitor is sent straight to `/login`, or `/signup` when the link's `landing` is `signup`; `?start=login|signup` on the URL overrides the link setting (`resolveLanding`, tested in `src/utils/join.test.js`). `/login` and `/signup` show a "Joining <business>" banner (`src/components/JoinBanner.vue`). In-app browsers stay on the join page (Safari/Chrome banner first) with the landing screen as the primary button; `session.startSession` claims it (`POST /join/claim`) right after `/user/sync` and before the device fetch, then `auth.js` lands on `/install?joined=1` once (`routeAfterSession`). Signed in with a running session → a Join button claims and reloads. In-app browsers get an "Open in Safari/Chrome" banner (Google sign-in is blocked there too). `/install` (public, `src/views/install/index.vue`): per-platform path from `src/utils/installEnv.js` (unit-tested against real UAs) — iOS Safari numbered steps + "Show me where to tap" overlay with an arrow at the real button (Safari 26: `•••` bottom right; earlier: Share bottom centre; iPad: top right), iOS in-app/other browsers → `x-safari-https://` + copy link, Android → `beforeinstallprompt` one-tap or ⋮ menu steps, Android in-app → Chrome intent, desktop → QR. iOS note: the home-screen app has its own storage, so the user signs in once more there. The App.vue install toast is suppressed on both routes; the account install card links to `/install`. Backend: api v1 `Join` controller + `Services/JoinLinks.php` (see its API_DOCUMENTATION.md "Join links"). Not yet verified on a real iPhone.

### Map categories: pin removed, dog + cat added (2026-10-01, on `main`)

`categoryMapping`: the `pin` option (Traccar `plane`) is removed; `dog` → Traccar `animal` (`fa-dog`), `cat` → Traccar `plane` (`fa-cat`, reused because Traccar has one animal category). Glyphs ship in `@burkaloo/leaflet-vue3` **2.3.8** (published). Checked before shipping: 0 of 202 Traccar devices had `category='plane'` (`scripts/tserver1/reset_plane_category.py`), so no pin turns into a cat. api.navitag.net accepts `animal` since 2026-10-01 (api v1 `f662dd8`). Installed native builds keep the pin option and still show pins for `plane` until the next release.

### New map categories: van, bus, suv (2026-10-01, on `main`)

`categoryMapping` (`src/utils/variables.js`) gains three entries: `van` → Traccar `van` (`fa-van-shuttle`), `bus` → Traccar `bus` (`fa-bus-side`), `suv` → Traccar `tram` (`fa-truck-field`; Traccar has no SUV category, `tram` is reused). The marker glyphs live in `@burkaloo/leaflet-vue3` **2.3.7** (published 2026-10-01; `package.json` + lockfile bumped here). api.navitag.net accepts `van`/`bus`/`tram` since 2026-10-01 (api v1 `f2bb43f`). Remaining: native release (installed builds draw these devices as plain circles until then). Deploying this file against 2.3.6 draws an empty circle (no glyph) for any device in `van`/`bus`/`tram`, because 2.3.6 has no such glyph key. `demo.navitag.com` keeps its own list and is unchanged.

### Shared-device notifications (2026-09-26, pushed to `main` 2026-10-01)

Frontend half of api.navitag.net plan Part 1 (F1–F4). The backend half is live on api.navitag.net since 2026-09-26 (api v1 `8237a31`) and was live-tested on the Civic with simulated frames. F1: `notification:read` is now in `GRANTABLE_SCOPES` (share screen shows a Notifications scope). F2: `stores/notifications.js` keeps `shared_devices`, adds `bulkSet(event_type, enabled)` (PUT `/notification/permissions/rule/bulk`, then refetch) and `notifyImeis()`, and force-refetches when the set of shares carrying `notification:read` changes mid-session. F3: the account Notifications card gains a "Notification types" block, one row per `GET /notification/events` entry with "On for X of Y" and All on / All off; `alarm:powerCut` renders as "Power Cut". F4: a grantee with `notification:read` sees the device's Notifications section and toggles their own rules; the shared-device banner says so. Label helper moved to `src/utils/eventLabels.js`. Tests: `src/stores/notifications.test.js`; `vite build` green. Not yet verified in a browser. Web shipped by the 2026-10-01 push (Vercel); native still needs a release; the backend already serves `alarm:powerCut` instead of `alarm`, so installed builds already show one "Power Cut" toggle with no release.

### Resume / offline fix (2026-09-24, in working tree, not committed or deployed)

Fixes two resume bugs — stale markers after foregrounding (map unmounted during reconnect, marker positions never written back to the store) and a permanent OFFLINE screen after a network change while backgrounded (missed `networkStatusChange`, no re-read on resume, no way to retry). Behaviour change summary: the map stays mounted across reconnects (`hasRenderedOnce` latch); a warm reconnect opens the socket before the refetch and never raises `deviceStore.loading`, so the thin warm bar is the only feedback; `processSocketData` replaces `deviceMarkers[id]` on every position and `fetchDevices` merges rows, so markers and addresses survive a reconnect; marker colours are alarm red `#fc3a3a` > online green `#57f491` > offline grey `#d1d5db` (offline was red, green required ignition) and re-evaluate on the 60 s tick; resume re-reads `Network.getStatus()`; `<NoNet />` and `<Error />` carry a Reconnect button (`src/utils/lifecycle/reconnect.js`); `startSession` / `checkConnectionAndReconnect` return `'ok' | 'no_devices' | 'failed' | 'offline' | 'busy'`; native requests on the reconnect path get `connectTimeout` 15 s / `readTimeout` 30 s. Requires `@burkaloo/leaflet-vue3` ^2.3.6 (published; `package.json` and the lockfile are both updated). Codemagic's `GITHUB_PACKAGES_TOKEN` must hold the renewed GitHub Packages token or `npm ci` fails. Not done, optional: treating an OPEN socket with no recent frame as dead on resume — Traccar's socket has no heartbeat, so any window shorter than the slowest reporting interval forces a needless reconnect. Tests: `src/stores/devices.resume.test.js`. Verified in the browser on the local HTTPS origin (warm reconnect from a dead socket on foreground, missed-online-event recovery via Reconnect, "Still offline"); native untested.

### Deployment (CI/CD via Codemagic)

App-store releases run through **Codemagic** (`codemagic.yaml`, free tier, macOS M2) — no Mac required. Workflows:
- **`release`** — combined, **all-or-nothing**: builds the Android AAB + iOS IPA, stamps them with one aligned version (from `package.json`) and one aligned build number (`max(latest Play versionCode, latest TestFlight build) + 1`), then uploads to TestFlight and publishes to Google Play (internal track). The iOS upload **gates** the Play publish, so either both ship or neither does.
- **`ios-testflight`** / **`android-google-play`** — single-platform variants. `android-google-play` computes its own `versionCode` (`google-play get-latest-build-number` + 1) and publishes **live** to the internal track (`submit_as_draft: false`) — no manual finalize. (Earlier it lacked the build-number step and Play rejected the upload with "version code already used".)

**First joint release: v5.0.0 (build 2)** is live on both Google Play (internal testing) and TestFlight.

**v5.0.1** — Android-only patch (notification small-icon fix, see "Notification Icon"). Marketing version bumped on **both** platforms to stay aligned, but only the `android-google-play` workflow is deployed (no iOS changes this round).

**v5.0.2 (build 6)** — joint release via the `release` workflow: geofence drawing-step top bar removed (full-height map while drawing). Live on Google Play internal + TestFlight.

**v5.0.3 (build 7)** — joint release: fix geofence drawing-step layout regression — with the top bar gone, the `justify-between` root parked the bottom sheet at the top; `mt-auto` pins it back to the bottom.

### Live channel state (verified 2026-08-17, not inferred)

| channel | version | build / versionCode |
| --- | --- | --- |
| App Store (public) | **5.1.0** | 17 |
| TestFlight | **6.0.2** | 19 |
| Google Play production | **5.0.5** | 10 |
| Google Play internal | **6.0.2** | 19 |

Pulled live from the App Store Connect API and the Play Developer API — see `scripts/app-gate/asc_build_state.py` and `scripts/app-gate/play_track_state.py`. The Play reader opens a throwaway edit because the API cannot read track releases without one; it never commits and deletes the edit in a `finally`.

Two things this corrects and is worth not re-deriving:
- **The two stores are on different versions.** iOS production is 5.1.0, Android production is 5.0.5. Anything reasoning about "the shipped version" has to say which platform.
- **Neither production release contains the update gate.** It first appears in `ad96e73` (2026-07-27), well after both. So an armed `MIN_VERSION` currently reaches *no* production user on either platform while walling the 6.0.2 testers — see the arming notes in `AppConfig.php`.

Requirements baked into the workflows (do not regress): **Node 22** (Capacitor 8 CLI), **JDK 21** (Capacitor 8 compiles to source release 21), an **executable `gradlew`**, and an iOS distribution **certificate private key** passed to `fetch-signing-files --create`. Trigger a release locally with `node secrets/cm-run.mjs release main`. All signing material lives in gitignored `secrets/` + `.env`.

> **Follow-up:** the iOS `CERTIFICATE_PRIVATE_KEY` is injected at API trigger time, so iOS builds started from the **Codemagic UI** will fail signing until that key is also added as a persistent Codemagic environment variable.

### Microsoft SSO

Live on both web surfaces and enabled for native. Firebase project `track-navitag-com` is shared
by all of them, so the provider is enabled once — but **each surface sends its own `redirect_uri`,
and Entra matches it as an exact string**. That is the whole reason this took more than one
attempt, and it is the thing to check first if a Microsoft button ever fails with
`AADSTS invalid_request`:

| surface | sends as `redirect_uri` | derived from |
| --- | --- | --- |
| track.navitag.com (web) | `https://track.navitag.com/__/auth/handler` | `authDomain` in `src/firebase.js` |
| navitag.com (web, www-v3) | `https://navitag.com/__/auth/handler` | that app's own `authDomain` |
| iOS + Android | `https://track-navitag-com.firebaseapp.com/__/auth/handler` | `PROJECT_ID`, **not** `authDomain` |

Native reads `GoogleService-Info.plist` / `google-services.json`, which carry no `authDomain`, so
it falls back to the `firebaseapp.com` default rather than the custom domain the browser uses. All
three must be registered as **Web**-platform redirect URIs on the Entra app registration (the
plugin's setup guide is explicit that even the native flows use the `Web` platform type).

The Firebase console shows only the `firebaseapp.com` default when you enable the provider, which
is why registering just that one is the easy mistake — it satisfies native and breaks both webs.

**Transport differs by surface, deliberately.** track uses `signInWithRedirect` in production
(popup is unreliable on mobile — backgrounded tabs get evicted mid-OAuth) but **popup in dev**,
because redirect can only return the credential when the app origin equals `authDomain`, and
`localhost:5173` is cross-origin to `track.navitag.com`. `import.meta.env.DEV` is compiled out of
production bundles. navitag.com uses popup for all providers, which predates Microsoft.

Native needed no source changes beyond the provider entry: iOS requires a URL scheme equal to
`REVERSED_CLIENT_ID`, which `Info.plist` has carried since Google sign-in, and Android requires
nothing further.

### iOS map-tile loading (RESOLVED)

iOS builds rendered **blank map tiles** while Android worked. **Root cause: LocationIQ's HTTP-referrer allow-list.** iOS WKWebView sends **no `Referer`** for the app's local `https://localhost` origin, so LocationIQ rejected the tile `<img>` requests with **403** (Android's Chromium sends `https://localhost`, which matched the `*localhost*` entry). Confirmed on-device with a temporary diagnostic build (eruda + `window.netcheck()`): OSM tiles loaded in the webview, LIQ tiles 403'd on **both** the native (CapacitorHttp) and webview paths, and forcing `<meta name="referrer" content="unsafe-url">` did **not** help — WKWebView won't attach a referrer at all. This also ruled out `WKAppBoundDomains` (per Apple WWDC20 #10188 it gates *interaction*, not resource *loading*).

**Fix:** opened the LocationIQ token's referrer allow-list (server-side) so no-referrer requests are accepted. ⚠️ Trade-off: the `pk.` token ships in the JS bundle, so allowing no-referrer makes it usable by any client — the referrer allow-list only ever blocked cross-site browser embeds, not script abuse. **Recommended hardening:** proxy tiles through Caddy/`api.navitag.net` with the key injected server-side (key never client-side, no referrer needed).

Diagnostics removed for the 5.1.0 release (`VITE_DEBUG_CONSOLE` dropped from `ios-testflight`; `unsafe-url` meta removed). `src/utils/debug/netcheck.js` + the gated eruda init in `main.js` are kept dormant (tree-shaken unless `VITE_DEBUG_CONSOLE=true`) for future on-device diagnosis. `WKAppBoundDomains` remains as all wildcards (`*.navitag.net`, `*.navitag.com`, `*.tile.openstreetmap.org`, `*.locationiq.com`) — harmless and confirmed to cover every host.

### Native Splash Screen

- **Android 12+ system splash** (`android/app/src/main/res/values/styles.xml` → `AppTheme.NoActionBarLaunch`): the OS `SplashScreen` API paints a solid background + a centered icon and **ignores** the legacy full-screen `@drawable/splash` bitmap. Left unset it falls back to white/grey + the upscaled (pixelated) launcher icon. Now configured explicitly with `windowSplashScreenBackground` = `@color/splash_background` (navitag beige `#F7F4EF`, defined in `values/colors.xml`, matches the `color-surface` token in `src/style.css`) and `windowSplashScreenAnimatedIcon` = `@drawable/splash_icon` — a high-res transparent logo at `drawable-nodpi/splash_icon.png`. The logo is sized to ~58% diameter so it renders crisply (downscale-only) **and** clears Android 12's circular icon mask (no top-right clipping). Pre-12 still uses the full-screen `@drawable/splash` (already beige).
- **iOS** (`ios/App/App/Base.lproj/LaunchScreen.storyboard`): the `Splash` image fills the screen via `scaleAspectFill`; the view background is also set to beige as a safeguard. (Not Mac-verified.)

### Launcher Icon (Android adaptive)

- Adaptive icon XML (`mipmap-anydpi-v26/ic_launcher.xml` + `ic_launcher_round.xml`): the **background** layer fills the full 108dp canvas (no inset) so it reaches every edge of the launcher's mask; the **foreground** logo keeps a `16.7%` inset to stay inside the safe zone. Previously the background was *also* inset 16.7%, so the masked shape's edges had no fill and showed the home-screen through as dark lines on the right/bottom.

### Notification Icon (Android)

- Android renders the notification **small icon** from its **alpha channel only** (color is discarded; the system tints the silhouette). With no dedicated icon, FCM fell back to `@mipmap/ic_launcher` — an opaque square — so the status-bar/notification icon showed as a solid white **blob** (very visible on Xiaomi/MIUI, but standard Android 5.0+ behavior, not a device bug).
- Fix: `ic_stat_navitag.png` — a **white arrow silhouette on transparent** at all 5 densities (`drawable-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}`, 24→96 px, glyph at ~86% fill), generated from `assets/icon-foreground.png` by `scripts/gen-notification-icon.cjs`. Registered in `AndroidManifest.xml` via `com.google.firebase.messaging.default_notification_icon` + `default_notification_color` (`@color/notification_color` = navitag blue `#1E88E5`). Requires a fresh build to take effect.
- **iOS** needs no equivalent: iOS notifications always display the full-color **app icon** (`AppIcon-512@2x.png`, 1024², no alpha) automatically — there is no monochrome small-icon concept, so the blob issue does not occur.

### Manifest / Play data safety

- `android/app/src/main/AndroidManifest.xml` strips the advertising-ID permissions auto-merged by Firebase Analytics (`com.google.android.gms.permission.AD_ID` and `android.permission.ACCESS_ADSERVICES_AD_ID`) via `tools:node="remove"`. We don't use the advertising ID, so the Play Console advertising-ID declaration is answered **"No"** (verified gone from the merged release manifest).

### Self-location marker ("show me on the map")

A toggle to the **left of the map search bar** (`fa-location-crosshairs`, `src/views/map/index.vue`)
draws the phone's own position as one extra marker among the trackers — the package's
default `circle` glyph in brand blue, labelled **"Me"**.

- **Default off, never persisted.** The toggle starts off on every launch and the choice is not
  written to storage — an app that reads location on boot because of a tap the user may not
  remember making is a worse default than one extra tap. Sign-out kills any live watch.
- **State:** `src/stores/userLocation.js`. Native reads `@capacitor/geolocation`; web/PWA reads
  `navigator.geolocation` directly (the plugin's web shim wraps the same API, so going through it
  would ship bundle for no gain). One `getCurrentPosition` on enable so the marker appears
  immediately, then a `watchPosition` while the toggle is on. **Cadence: 3s** (`interval` +
  `minimumUpdateInterval`), which is Google Maps' browsing-grade rate — and Android-only, since iOS
  is distance-driven and web fires on whatever the OS reports. The plugin defaults are much slower
  than they look (`interval` falls back to `timeout` = 15s, floor 5s), so both are set explicitly.
- **Rendering:** the marker is merged into the same `devices` prop the trackers use
  (`mapDevices` in `App.vue`) under the non-numeric key `me` — tracker keys are numeric Traccar
  device ids, so they cannot collide. `@burkaloo/leaflet-vue3` has no user-location concept; this
  needs no package change. Since 2.3.6 the map moves existing markers from `devices`, so a new
  marker object per fix is the primary channel; the shared `deviceUpdate` courier (`mapUpdate` in
  `App.vue`) is kept as the ≤ 2.3.5 fallback and the package ignores the duplicate.
- **Known cosmetic limit:** the package coerces a missing bearing to `0` in both the key-set watcher
  and `updateMarkerOptions`, so the self marker always carries a direction pointer. It is fed the
  real compass heading when the OS supplies one and otherwise points north. Suppressing it needs a
  `bearing: null` that survives inside the package.
- **Clicking it** clears any device selection (no store row, no bottom sheet) — the map has already
  centred on it by then, so the tap doubles as "centre on me".
- **Never transmitted.** Nothing POSTs the coordinate; it exists only to draw a marker. That is what
  keeps the App Store privacy answer ("not collected") and the Play data-safety form correct — any
  change that sends it has to revisit both.

**Permissions — when-in-use only, both halves present.** Location was stripped from this app once
(ITMS-90683: `@capacitor/geolocation` stayed in `package.json` while the usage strings were removed,
so the binary linked CoreLocation with no declared purpose). The rule from that episode: the plugin,
the Android manifest entries and the iOS usage string ship together or none of them do. Now all
present — `NSLocationWhenInUseUsageDescription`, `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`
+ `android.hardware.location.gps` (`required="false"`), and `@capacitor/geolocation` in
`android.includePlugins` (enforced by `scripts/check-android-plugins.mjs`).

**No background location:** no `ACCESS_BACKGROUND_LOCATION`, no location background mode. The
watch is dropped on `appStateChange → background` and re-armed on foreground
(`src/utils/lifecycle/listeners/appState.js`), so "when in use" is literally true rather than
merely enforced by the OS. `NSLocationAlwaysAndWhenInUseUsageDescription` IS present, but only
because Apple returned ITMS-90683 on build 23 demanding it: `@capacitor/geolocation` only ever
calls `requestWhenInUseAuthorization`, yet its `ion-ios-geolocation` dependency links
`requestAlwaysAuthorization`, and a referenced symbol needs a purpose string regardless. The key
does not change the prompt or grant background access; its text says so for the reviewer.

**Verified on web 2026-09-24** (`https://local.navitag.com:4443`, `navigator.geolocation` stubbed):
toggle on → "Me" marker added (15 → 16 DOM markers, button lit, `aria-pressed`), a watch fix moved
the DOM marker and set bearing 135, toggle off → marker removed and the watch cleared. Unit tests:
`src/stores/userLocation.test.js` (enable/watch/suspend/resume/disable, denied permission, watch
error, non-finite fix). `npx cap sync android` registered the plugin in `capacitor.settings.gradle`
/ `capacitor.build.gradle`; `npx cap update ios` added it to `CapApp-SPM/Package.swift` (Windows
backslash paths, same as the existing entries — Codemagic's `cap sync ios` regenerates the file).

**Still needed before release:** a native build on a device (permission prompt, Android 3 s cadence,
background suspend/resume), the App Store Connect App Privacy answer and the Play data-safety form
(location: **not collected** — on-device only), and publishing the privacy-policy change. The
policy lives ONLY on navitag.com (`www-v3/app/pages/privacy-policy.vue`, updated 2026-09-24 with
the on-device-only paragraph, uncommitted) — this repo carries no legal pages; www-v3 must be live
before the store release.

### Lifecycle Service

`src/utils/lifecycle/` — split into focused modules:

```
src/utils/lifecycle/
  index.js              public facade — LifecycleService.init() + method delegates
  session.js            startSession, stopSession, checkConnectionAndReconnect,
                        reloadAndReconnect, handleSocketDisconnect + locks/timer
  listeners/
    auth.js             Firebase authStateChange + idTokenChange
    appState.js         Capacitor App foreground/background
    network.js          Capacitor Network status + change
```

- Singleton state (`isStartingSession`, `isReconnecting`, `reconnectTimer`, `countryCodePromise`) lives on the `session` object in `session.js` — single owner for all lock mutations.
- Each listener file registers one Capacitor/Firebase listener and delegates to `session`.
- **Logout:** `stopSession` calls `POST ${baseUrl}/user/logout` with the user's `idToken` before `traccarLogout()`. Wrapped in try/catch — a failure warns but never blocks Traccar teardown, store cleanup, or `/login` redirect.

### Boot progress (`src/stores/boot.js`)

Startup is six discrete phases, but they used to collapse into two booleans (`userStore.loading || deviceStore.loading`) rendered as an indeterminate spinner. `boot.js` records when each phase starts and finishes so the splash can show real progress.

- **A checklist, not a cursor.** Steps are marked independently and may complete out of order — the region lookup starts in `LifecycleService.init()` but is only awaited in `startSession()`, so it can land before or after auth restore. Progress is the sum of completed weights; ordering never matters.
- **Two flows.** `cold` = `auth, region, account, server, devices, live` (weights sum to 100). `warm` = `server, devices, live`, normalized ×(100/60) so a reconnect still reaches 100%. `startSession` uses `ensureFlow('cold')` (no-op on first boot; resets if a warm run or a failed run preceded it); `checkConnectionAndReconnect` / `reloadAndReconnect` always `reset('warm')`.
- **Never stalls, never rewinds.** Between milestones the value eases asymptotically toward `settled + inFlight × 0.9` and never reaches it. `ceiling` is strictly increasing because completing a step adds its full weight to `settled` while removing only 90% of it from `inFlight`.
- **Instrumentation** is ~12 one-line calls at points that already existed: `lifecycle/index.js` (region), `listeners/auth.js` (auth), `session.js` (account, server), `devices.js` (`fetchAll` → devices; `processSocketData` → live). Marking devices/live inside the store means all three `fetchAll` callers get them for free.
- `degraded` records non-fatal step failures (currently only region); `fail()` is terminal and freezes the bar; `markStalled()` is called by the live watchdog. All three make `inProgress` false, which is what removes the bar from the screen.
- **Only `begin()` opens a run.** `done()` and `fail()` deliberately do not set `started`. The country lookup resolves on its own timeline and can land after the run was stood down (user sat on the login screen); if `done()` could re-open a run, `inProgress` would never go false and the rAF loop would spin forever behind the login form.

### Boot splash (`src/components/loading.vue`)

Two variants off one store. `cold` = full-screen blocking splash (logo + determinate bar + live step label). `warm` = a 3px line under the safe-area inset that never blocks. The `msg` prop is gone — it existed but `App.vue` never passed it, so every wait rendered the same dead string ("Navitag Track").

- **The cold/warm split is `hasRenderedOnce` in `App.vue`**, a latch set the first time `masterLoading` goes false while logged in **and** `deviceStore.hasLoadedOnce`. It is deliberately **not** `hasLoadedOnce` alone: that flips when the device list arrives, while `masterLoading` stays true through the wait for the first position — using it would tear the splash away at ~85% and drop the user onto an empty map, which is the exact gap the splash exists to cover. The `hasLoadedOnce` half of the condition matters on the failure path: a fetch that threw releases `masterLoading` without ever producing data, and must not count as "we've been up", or the retry would return as a hairline over an empty list instead of a proper splash.
- **No CSS transition on the bar width** — the store already eases on rAF, and layering a transition on a per-frame update reads as rubber-banding. The `boot-fade` leave transition is what produces the "hold at 100%" beat: the bar has already snapped to 100 by the time the `v-if` flips.
- **The map is mounted on `deviceStore.hasLoadedOnce`, not `masterLoading`.** The old gate tore the entire Leaflet instance down and rebuilt it — tiles, markers, geoman layers — on **every** foreground self-heal. Mounting early is safe: `leafletMap` watches its device key-set (`leafletMap.vue:752`) and creates markers as `processSocketData` populates them. Side benefit: the map now initialises *behind* the splash, so tiles are already in flight when it lifts.
- **`showNav` lists the blocking overlays explicitly.** It previously inferred them from `masterLoading`, which happened to be true during a failed reconnect (`server_connect` false) — the only reason the nav wasn't already painting on top of `<Error />`, since it renders later in the DOM at the same `z-50`. `<NoNet />` never got that protection at all. Both, plus the `appGate` block wall, are now handled on purpose.

> ⚠️ **Warm reconnects no longer block the UI.** A foreground self-heal keeps the map and nav live under a hairline progress bar instead of raising a full-screen splash. The tradeoff is that briefly-stale data stays interactive during the reconnect.

### Inline loaders (`src/components/InlineLoader.vue`)

Every in-page busy indicator goes through one component — **41 call sites across 21 files**. There were four idioms before: a bordered `animate-spin` div, a hand-rolled inline `<svg class="animate-spin">`, `fa-circle-notch fa-spin`, and `fa-spinner fa-spin`; `signup/index.vue` had no spinner at all while creating an account (it does now).

- **API is two props**: `label` (omit for the icon-only form) and `size` (the Tailwind text-size suffix verbatim — `xs`…`4xl`). Size is a prop, not a pass-through class, because the inner `<i>` carries its own size and would beat anything inherited.
- **Colour is inherited** via `currentColor`, so the call site owns it with an ordinary `text-*` class. No `tone` prop to drift from the palette.
- **Keep it a single root.** Most call sites pass a spacing/colour class through; a `v-if`/`v-else` pair at the root would make it a fragment, which silently disables attribute inheritance and drops all of them.
- **No stacked/`block` variant**, deliberately. Every stacked site (history report, both geofence sheets) colours the spinner and its caption differently — brand icon, grey caption — which one inherited colour on one root cannot express. Those keep their own `<p>`.
- **Accessibility**: with a label it is a `role="status"` live region; without one it is `aria-hidden`, because the icon-only form sits inside buttons whose own text already swaps to "Saving…".
- **Copy normalized**: `…` not `...`, sentence case, bare "Loading…" for passive fetches and verb-specific for user-initiated actions. Gone: `SYNCING...`, `Loading device data...`, `Loading notifications…`, `Saving to server...`, `Creating Account...`, `Scanner Active...`.

### Pre-mount shell (`index.html`)

`#app` was empty, so on web nothing painted until the Vue bundle had downloaded, parsed and mounted — a white flash whose length is set by the user's connection, before any loading UI exists to say otherwise. It now ships a static inline shell (beige `#f7f4ef`, the 192px mark, and an **empty** progress groove) that Vue clears on mount; no teardown code needed.

Geometry mirrors `components/loading.vue` (80px mark, 36px gap, 248px track, 6px groove) so the handover is seamless — the groove stays put and the fill appears inside it. **There is deliberately no fill in the shell**: nothing is measurable before the JS runs, and any non-zero width would have to rewind once the real bar starts from 0. Styles are inline because an external stylesheet is another round trip that would flash identically. Native is unaffected (the storyboard / Android 12 splash already covers this window).

### Loading-state ownership (fixed)

- **`deviceStore.loading` has one owner: `fetchAll`.** It is set on entry and released either by the first socket frame (`processSocketData`, after a 1s hold so the map can paint markers) or by the failure path. It previously fell through the `catch` still `true`, so any throw from `fetchDevices`/`fetchGeofences` stranded the user on the splash — and the `<Error />` overlay covering it cleared on retry while the splash underneath did not.
- **Live watchdog (20s).** Armed after a successful fetch, disarmed by the first socket frame. A socket that connects but never speaks used to mean a permanent full-screen splash; now the gate is released and `boot.markStalled()` fires.
- **The geofence views no longer touch `deviceStore.loading`.** `map/geofence.vue` raised the global boot splash over its own "Saving to server…" sheet spinner; `map/geofenceEdit.vue` set it `true` with **no matching `false` on any path**, so a rejected edit dismissed its alert onto a permanent splash. Both now rely on their scoped `isSaving` spinner.
- **Both geofence views call `deviceStore.fetchGeofences()` after a save**, not `LifecycleService.startSession()` — which re-ran the entire boot pipeline (`/user/sync`, Traccar reconnect, full device fetch, socket cycle) to pick up one polygon, and raced `geofence.vue`'s own `finally` for the loading flag.
- **`deviceStore.hasLoadedOnce`** separates "still loading" from "no such device". `deviceById.vue`, `deviceSettings.vue` and `deviceShare.vue` shared one message ("Device not found or loading…"), so a genuinely missing device showed a loading string forever.
- **Retry actually retries.** `retryConnection()` in `App.vue` called `checkConnectionAndReconnect()`, which bails on its own `if (!userStore.server_url) return` guard — and a failed `/user/sync` (the most common route to `<Error />`) is exactly the case where `server_url` was never set. It now falls back to `startSession()` when there is no Traccar session to resume.

> ⚠️ **The country lookup no longer gates the login screen.** `userStore.loading`'s logged-out branch returned `countryCode === null`, holding a first-time visitor on the splash for up to **60s** (5 attempts × 8s timeout + 20s backoff — see `fetchCountryCode`), and `lifecycle/index.js` set `userStore.error = true` on total failure, giving a non-recoverable "refresh the page" screen instead of a sign-in form. The lookup has one hard consumer — `/user/sync`, which assigns a Traccar server to a **new** account — and that runs after login, gated in `startSession`. Signup's manual country picker is the fallback. **Open:** whether `startSession` should hard-require it at all; an existing user's `server_url` does not depend on it.

### Auth / SSO

- **Providers:** Google SSO, Apple SSO, email/password. (Facebook SSO removed.)
- **Email is required** for backend user creation (Traccar requires email). All current SSO providers return an email, so the in-app email-collection flow has been removed.
- **Apple name capture** (`src/utils/auth.js`): Apple only provides the user's display name on the very first sign-in. The name is captured immediately and persisted to `localStorage` (`apple_pending_name`). `backendSync()` in `src/stores/user.js` reads the cached name as a fallback when Pinia state and `firebaseUser.displayName` are both empty, and cleans up the cache after successful sync. The backend (`api.navitag.net` — `User.php`) also sets Firebase `displayName` via the Admin SDK during sync, making the name permanently available on future logins.
- **Web SSO** uses redirect mode; same-origin Firebase auth handler used for mobile web.
- **App Check (anti-bot signups)** — `src/firebase.js` initializes Firebase App Check on **web only** (reCAPTCHA v3, guarded off native via `!Capacitor.isNativePlatform()`) to close the public `identitytoolkit accounts:signUp` REST endpoint that bots hit directly (bypassing all frontend validation). Site key ← `VITE_APPCHECK_RECAPTCHA_V3_SITE_KEY` (set in Vercel; no-ops if unset). Localhost passes via a debug token. **Monitor mode only — NOT enforced**: it mints/attaches tokens but blocks nothing yet, because enforcement is project-wide (shared with navitag.com + native) and would reject native logins until native App Check ships. Deployed 2026-07-22 (commit `91d2cc6`). navitag.com (www-v3) shares the same Firebase project and has the matching web App Check.
- **Native version gate (force-update wall)** — `src/stores/appGate.js` asks `GET /app/config` (public, unauthenticated) what to do with this binary and stores a verdict; `App.vue` renders `components/updateRequired.vue` as a non-dismissible wall on `block`, or a dismissible toast on `warn`. Native only, and `import.meta.env.DEV` is exempt (a compile-time flag, deliberately not a version test — local builds would otherwise be gated by any armed threshold). **The app sends `platform` + `version` and performs no comparison of its own**: every rule lives in `api.navitag.net/v1/src/Controllers/AppConfig.php`, because a comparator shipped in a binary is frozen there for exactly the users who can never be patched.
  - **Gates on the marketing version only — build numbers are not sent or compared.** The version comes from one place (`package.json`) and the `release` workflow stamps it onto both platforms, whereas `android-google-play` computes its own `versionCode`, so the build sequences drift apart whenever a single-platform workflow runs. Comparison is numeric-segment-wise (`5.10.0` > `5.9.0`) with missing segments treated as zero (`5.2` == `5.2.0`). Thresholds stay per-platform because a release is not always published to both stores (v5.0.1 was Android-only) — requiring a version that never reached a store would wall off that platform with no update able to satisfy it.
  - **The trade:** two builds of the same version are indistinguishable to the gate. Anything that might ever need forcing must get a version bump — ship the hotfix as `5.2.1`, not as a second `5.2.0`.
  - Fails open on every path (unknown platform, unparseable/missing version, request failure). Comparator truth table: `scripts/app-gate/test_gate_logic.php` — run it before any arming deploy; it also prints whether the shipped constants are armed.
  - ⚠️ **Currently INERT** (thresholds empty) and **not present in any released build** — the App Store's build 17 (`ff8c5e8`) predates the gate, so it cannot be walled. The gate's value begins with the first build that contains it; for build 17 the only proactive channels are FCM push, email, and natural auto-update.

### Ecommerce Removed

Shop, cart, and payment flows have been removed from the app. Deleted: `src/views/shop/`, `src/views/payment/`, `src/stores/cart.js`, `xendit-components-web` dependency, and the shop tab in `bottomNav.vue`. Device purchasing is handled entirely on the marketing site (`navitag.com/shop`) via external CTA links in `lists/devices.vue` and `linkDevice/addOrBuy.vue`. Regression checks complete.

### iOS App Review — Guideline 3.1.1 (Payments)

v5.1.0 (build 11) was **rejected** under 3.1.1: the app surfaced an externally-purchased paid plan with no In-App Purchase. Resolution (iOS-only, gated on `Capacitor.getPlatform() === 'ios'`; **Android/web keep all plan surfaces**):

- **`deviceSettings.vue`** — Status card hides the **Plan** row, **Expiration** row, and **Top Up** button on iOS (`isIos` const). The Active/Disabled toggle stays. `openTopUp()` (external `navitag.com/top-up/:imei`) is now unreachable on iOS.
- **`geofenceLimitModal.vue`** — neutral copy on iOS ("You have reached your geofence limit for this device.") instead of "upgrade to the Pro plan". Plan-based gating logic is unchanged — only the purchase-directing wording is suppressed. *(**Reverted 2026-07** now that IAP exists — the "upgrade to Pro" prompt is back on all platforms; see below.)*

The physical-device-service framing (the plan is cellular/data connectivity for owned tracker hardware, cf. 3.1.3(e)) is captured in `appstore-3.1.1-reply.md` for the Resolution Center reply.

**Real StoreKit IAP implemented** via `@revenuecat/purchases-capacitor` (`^13.2.3`, Capacitor 8-compatible). RevenueCat project "Navitag" (`proj81f87efd`) already has the iOS app (bundle `com.navitag.track`), 6 consumable products (`com.navitag.track_dataplan_{basic,pro}_{3,6,12}`, matching the Medusa `DATAPLAN-<TIER>-<MONTHS>` SKU convention), and a "Navitag Data Plans" offering with one package per product (`$rc_custom_<basic|pro>_<months>month`).

- **`src/utils/iap.js`** — RevenueCat wrapper plus a localhost web **review mode**. `configureIap()` (once from `main.js`, iOS-only, anonymous at boot), `iapLogIn(uid)`/`iapLogOut()` (from the Firebase `authStateChange` listener), `getPlanOffering()`, and `purchasePlan({device,tier,months,pkg})`. `purchasePlan()` creates the Medusa cart **first** (see `utils/medusa.js`), stashes its id as the RevenueCat **`pending_cart_id`** subscriber attribute, then charges via StoreKit — matching the deployed webhook, which completes that pre-created cart and does **no** IMEI lookup. (This replaced an earlier WIP approach that set a `device_imei` attribute and never created a cart — which the live webhook would have rejected as `no pending_cart_id`.) `isIapPreview()` (=`import.meta.env.DEV && web`) and `isIapUiEnabled()` (=iOS or preview) drive the review harness: in preview the offering is mocked with the real App Store PH prices and purchases are simulated (no charge/StoreKit/cart), so the whole flow is reviewable via `npm run dev`. Production web/Android are unaffected (DEV=false).
- **`src/utils/medusa.js`** — minimal Medusa Store client (Firebase→Medusa JWT exchange, region + variant resolution, `createTopUpCart({device,tier,months})`), a faithful port of the web top-up recipe (`www-v3 .../top-up/[imei].vue`): create a cart on the Hidden sales channel with `metadata.device_imei` + Digital Delivery, add the tier/months line item. **Native-only; not yet verified against live Medusa / on-device.**
- **`src/components/PlanPurchaseSheet.vue`** — "Top-Up" bottom sheet. Opens showing only the device's **current `plan_level`** durations (3/6/12 months) under a "Your plan" header, with a single **Upgrade to Pro / Change plan** button that reveals the other tier. Shows a "Preview" badge + simulated-purchase note in the review build; after a purchase it optimistically updates the plan row (preview) or polls `fetchDeviceExpirations()` (6× / 2.5s, real) since fulfillment lands asynchronously via webhook.
- **`deviceSettings.vue`** — Plan/Expiration rows shown on **all platforms**; the **Top-Up** button opens `PlanPurchaseSheet` on iOS + localhost review and keeps the external Medusa web-checkout (`Browser.open`) on production web/Android.
- **`geofenceLimitModal.vue`** — the "upgrade to the Pro plan" copy is **reinstated on all platforms** (the 3.1.1 neutral-copy softening is reverted now that IAP exists). iOS + localhost review additionally show a "View Plans" CTA (routes to `/list/devices`; the geofence limit is account-wide, so the user picks which device to Top-Up from its Settings).

**IAP is iOS-only at the BUILD level, not just at runtime (2026-08-17).** `capacitor.config.json` sets `android.includePlugins` to an explicit list of the 10 Android plugins, which omits `@revenuecat/purchases-capacitor` — so `cap sync android` never wires it in and the Play Billing library is not compiled into the AAB at all. Android has no IAP and is meant to stay that way; the runtime gate (`isIapSupported()` → `getPlatform() === 'ios'`) is now a second line of defence rather than the only one. iOS is untouched and still resolves all 11 plugins (`npx cap ls` confirms 10 vs 11).
  - **`includePlugins` is an ALLOW-list that REPLACES the dependency scan — it does not filter it** (see `@capacitor/cli/dist/plugin.js` `getPlugins()`). Any plugin added to `package.json` later is therefore silently missing on Android only: the AAB still compiles and the app throws "not implemented on android" on a device. JSON has no comments, so this is enforced by **`scripts/check-android-plugins.mjs`**, which runs in CI ahead of every `cap sync android` (the `release`, `android-google-play`, and `android-production` workflows) and fails the build on both a missing new plugin and a stale list entry. Run it locally with `node scripts/check-android-plugins.mjs`.

**⚠️ Verify before shipping:** the RevenueCat → `https://shopapi.navitag.com/hooks/revenuecat` webhook is **built and deployed** — it completes the `pending_cart_id` cart, which flows into the existing `data-renew` fulfillment chain (end-to-end validated via a simulated webhook, order `display_id 46`). Still to confirm on a real device / TestFlight sandbox purchase: (1) `medusa.js` region + variant resolution against live Medusa, (2) that the manual-provider capture emits `order.payment_captured`, and (3) the resulting `device_inventory` plan/expiration update. A completed IAP will charge via Apple, so verify fulfillment before production release.

**App Store Connect:** the 6 consumables are **created, en-US localized, and priced** (PH territory) in App Store Connect, and the Paid Apps Agreement is **active**. The only remaining gate is the **review screenshot** Apple requires for a first IAP submission — it needs the purchase UI in a real build. Resubmit via the `ios-testflight` Codemagic workflow with a bumped build number once the screenshot is captured.

**TestFlight — build 13 (v5.1.0):** the first build carrying the IAP flow is uploaded and `VALID` in App Store Connect (Codemagic `6a60bbdf...`). ⚠️ **NOT yet tested on-device** — no sandbox IAP purchase has been run against it, so the real purchase → webhook → `data-renew` → `device_inventory` chain is still unverified (see "Verify before shipping" above). Next: sandbox-test a purchase on build 13, capture the review screenshot from it, then attach + resubmit.

### Account Settings

- Email field is read-only in the account page (`src/views/account/index.vue`)
- Users can update their name (phone number field removed)
- Password change available for email/password users
- **Delete Data and Account** card (before Log Out): two-step confirm button (grey "Delete" → red "Confirm Delete") that `POST`s to `/user/delete-account` (no body; identity from the Firebase token), then `signOut()`s. The backend wipes local records + the Firebase user; the auth-state listener runs the normal `stopSession` teardown and redirects to `/login`.

### Signup

- Country server selector with searchable modal (`src/views/signup/index.vue`)
- Country list shared via `src/utils/countryList.js` (used by both signup and account pages)

### Device Settings (`src/views/lists/deviceSettings.vue`)

- **Profile card**: Device name, map icon category, and speed limit.
  - **Speed limit**: input in km/h with "No speed limit" toggle. Traccar stores `device.attributes.speedLimit` in knots, so the view converts at the boundary (`KNOTS_PER_KPH = 1 / 1.852`). Toggle ON → `speedLimit` key deleted from attributes on save; toggle OFF → requires 1–300 km/h. Input is `type="text"` with `inputmode="numeric"` (no native spinners) and three-layer input guards (`keydown`/`input`/`paste`) that block non-digits, strip leading zeros, and clamp at 300.
- **Notifications card** (between Profile and Status): per-device notification rules sourced from the navitag backend via `notifStore` (`src/stores/notifications.js`). The curated event-type list comes from `GET /notification/events`; each row toggles a `(device_imei, event_type)` rule idempotently via `PUT /notification/permissions/rule`. Per-row `busy` state prevents double-clicks and a failure surfaces an inline error. No Traccar endpoints are involved.
- **Status card**: Active/disabled toggle, plan level display, expiration date, and Top Up button linking to `https://www.navitag.com/top-up/:imei`
- Plan level and expiration data fetched from `GET /user/device-expiration` and mapped onto device objects in the Pinia store

### Geofences (`src/views/lists/geofences.vue`, `src/views/map/geofence.vue`)

- **Plan-based limits** (centralized in `src/stores/devices.js` as `geofenceLimit` / `canCreateGeofence` / `hasProPlan` computeds): non-Pro users get **2** geofences, Pro users get **10**.
- Entry-point gating: all "create geofence" buttons (`geofences.vue` × 3, `linkDevice/select.vue` × 1) check `canCreateGeofence` and pop `components/geofenceLimitModal.vue` instead of routing to `/addgeo` when over limit.
- Background reconciliation: `enforceGeofenceLimit()` runs fire-and-forget at every lifecycle complete (`startSession` / `checkConnectionAndReconnect` / `reloadAndReconnect` in `utils/lifecycle/session.js`). Sorts geofences by Traccar ID descending (highest = newest) and `DELETE`s the excess so server state always matches the user's tier.
- **Geofence creation** (`views/map/geofence.vue`): `POST /api/geofences` sends only `name` and `area` (WKT) — Traccar's `Geofence` model has no `groupId` field (Jackson rejects extras as unknown properties). After the create succeeds, the view fires `POST /api/permissions { groupId: userStore.server_group, geofenceId }` so the geofence applies to every device in the user's 1:1 Traccar group (current and future). The link call is retried up to 3× with 500/1000 ms backoff. Best-effort: a final-attempt failure logs via `console.error` and **does not** roll back the geofence — the view still navigates to `/` so the user isn't trapped, but `geofenceEnter` / `geofenceExit` won't fire on their devices until that permission is created.

> **⚠️ Edit this if a higher tier than Pro is added.** The 2/10 split lives in one place — `geofenceLimit` in `src/stores/devices.js`. Update that computed to a tier→limit map (e.g. `{ Basic: 2, Pro: 10, Enterprise: 50 }`) and the gating + background cleanup will follow automatically. Also revisit `hasProPlan` — it's currently used as a binary "any Pro device?" check; new tiers may need a `highestPlanTier` computed instead.

### Shared Devices / Posbroker (`src/stores/broker.js`)

- **Two device sources.** Owned devices come from Traccar via `GET /api/devices` and the Traccar WebSocket. Shared-to-me devices come from `GET /share/tome` and live position updates arrive over a separate MQTT-3.1.1-over-WSS channel at `wss://posbroker.navitag.com`. Both streams write through `deviceStore.processSocketData()`, which `Object.assign`s onto the existing device row so `shared:true` and the `scopes` array are preserved across every position update.
- **Shared-only accounts (no owned devices).** The teaser redirect (`/linkdevice/teaser`) is decided in `fetchAll()` **after** `mergeSharedToMeIntoDevices()`, by checking the post-merge `devices` map — so an account with zero owned but ≥1 shared device lands in the app, not the teaser. `fetchDevices()` must **not** throw/redirect on an empty owned list: a throw there rejects the `Promise.all` *before* the merge runs, which skips `shared:true`/`scopes` and lets the broker (re)create the row via `processSocketData`'s create-new-device branch as a scope-less ghost — no shared badge, hidden from the history-setup dropdown (`hasScope` fails), and an incorrectly-enabled activity-lock button. All three `fetchAll` callers in `session.js` (`startSession`, `checkConnectionAndReconnect`, `reloadAndReconnect`) treat the `'no_devices'` return identically: return early, no socket/broker connect.
- **Scope model.** Every row carries a `scopes` array. Owned devices get the sentinel `['owner:all']` injected in `fetchDevices`; shared rows get the exact grant scopes from the backend. UI gates go through `hasScope(device, scope)` in `src/utils/scopes.js`, which treats `owner:all` as matching anything. Floor scope for shared devices is `position:live`. Grantable scopes are `history:read`, `share:public`, `energy:read`, `energy:write` (notification:read is intentionally hidden — backend unsupported).
- **MQTT codec.** Hand-rolled in `broker.js` (~80 lines). No `mqtt` or `mqtt-packet` dependency — the Buffer polyfill chain costs more than the codec saves. Surface used: CONNECT, CONNACK, PUBLISH parse, PINGREQ on a 55s timer, DISCONNECT. The broker auto-subscribes us so no client-side SUBSCRIBE is ever sent.
- **Auth.** `username = Firebase uid`, `password = Firebase ID token`, set once at CONNECT time. The token is *not* a per-frame bearer.
- **Resilience.** `ws.onclose` triggers a 5s reconnect when it's not an intentional teardown. Each reconnect first calls `userStore.getFreshToken()` because the ID token (= MQTT password) expires after ~1 hour. CONNACK refusal codes 4/5 (auth) get a single refresh-and-retry; a second auth refusal stops the loop. `userStore.internet` is honored. Intentional `disconnect()` cancels any pending reconnect timer and nulls all WS listeners before `close()` so the auto-reconnect path can't be tripped by deliberate teardowns.
- **Lifecycle wiring** (`src/utils/lifecycle/session.js`): `useBrokerStore().connect()` after `fetchAll()` in `startSession`; `disconnect()` in `stopSession` ahead of HTTP logout; cycled in both `checkConnectionAndReconnect` and `reloadAndReconnect`. The outer cycle paths remain authoritative — broker's internal loop only covers WS-only drops where the rest of the session is still healthy.

### Link Device (`src/views/linkDevice/link.vue`)

Linking **is** activation — there is no separate enable step. `POST ${baseUrl}/user/link-device` already performs the whole thing server-side in one transaction: Traccar rename + `disabled=false` + join the owner's 1:1 group, `linkUserToDevice` permission, SIM enable (idempotent, skipped for unmanaged providers), expiration from `preloaded_months`, accumulator reset, and the default notification-settings/rules seed — with rollback (unlink + re-disable Traccar + re-disable SIM) if any step fails. On `status === 'success'` the view routes straight to `/linkdevice/success`, which calls `LifecycleService.reloadAndReconnect()` on mount to refresh the device list and expirations.

The old `/linkdevice/enable/:imei` screen (`enable.vue`) was **removed** — it re-ran `POST /device/enable` plus a direct Traccar `GET /api/devices?id=` + `PUT /api/devices/{id}` to flip `disabled`, all of which `link-device` had already done. `Device::enable` detects the no-op (`setTraccarDisabled` → `unchanged`, SIM already enabled) and returns "already enabled; state synced" **without** extending expiration, so the screen only ever added two failure modes and a "Skip for now" path that left users with a linked-but-idle-looking device. `POST /device/enable` itself stays — it still backs the activate/deactivate toggle in Device Settings.

### History / Daily Route (`src/views/history/dailyRoute.vue`)

- Floating X close button (top-right) instead of top navigation bar
- Date navigation with prev/next buttons, plan-limited (Basic: 31 days, Pro: 90 days)
- Collapsible event log with timeline items synced to map markers

### History Setup (`src/views/history/setup.vue`)

- Date picker enforces plan-based min date (Basic: 31 days, Pro: 90 days)
- Dynamically updates based on selected device's `plan_level`

### Dashcam video (`src/views/dashcam/index.vue`, branch `feat/dashcam-multi`, 2026-10-22)

- **Not on main.** Supports the Yuwei V5-C (`VISION-360`, 2 ch, device 203) and V5N (3–4 ch, device 248). Channels come from `attributes.videoChannels`, else from the model (`V5N` → 4, `VISION-360`/`V5-C` → 2), capped at 4.
- **Device clock:** BCD times in `9205`/`9201`/`9202` and the `0x1205` list are on the device clock, read from the same per-device `decoder.timezone` attribute Traccar's jt808 decoder uses (default `GMT+8`). Yuwei units keep **UTC** — set `decoder.timezone=UTC` on the Traccar device at provisioning (both 203 and 248 have it). The decoder caches it per connection, so it applies on the next reconnect.
- **Live:** custom `9101` per channel → medusa `jt1078-hls` (`scripts/medusa/jt1078-hls/hls.py`), which keys each stream on the SIM + channel in the JT/T 1078 header → `https://mcp.navitag.com/live/<12-digit uniqueId>/<ch>/stream.m3u8`. `LiveStream.vue` plays one camera or **All** in a grid; each tile starts/fails/stops on its own. Verified 2026-10-22 with 3 concurrent V5N channels.
- **Clip list caveat:** a `0x1205` longer than one packet (~33 clips, e.g. all channels or a busy day) is sub-packaged and the deployed Traccar decoder mis-reads it. Fix is `scripts/yuwei-dashcam/traccar-optb/patch_multipacket.py` — **not yet built/deployed**.

- Route `/dashcam/:deviceId` with Live | Clips | Settings tabs; entry is the **Video** button on `DeviceCard.vue`, shown only for dashcam-capable devices (`protocol === 'jt808'` or `attributes.videoChannels`).
- Everything goes through the user's own Traccar session: `POST /api/commands/send` (`videoStart`/`videoStop` on the sub-stream, plus `custom` JT/T 1078 bodies `9205` clip list, `9201`/`9202` remote playback, `8300` hub-WiFi text) and HLS from `/api/stream/{id}/{ch}/live.m3u8`. Builders are pure in `src/utils/dashcam.js` with a Vitest spec.
- The `9205` answer arrives as a Traccar position carrying `attributes.mediaList`; `stores/devices.js` copies it to `device.mediaList` from the socket, and `ClipBrowser` also polls `/api/positions` as a fallback.
- Clip playback: synced mp4 from `DASHCAM_MEDIA_BASE` (`https://mcp.navitag.com/sync/lookup/<uniqueId>/<ch>/<device start YYYYMMDDhhmmss>.mp4`, served by medusa `dashcam-sync`, HEAD-checked) else remote playback from the device (`9201` → Traccar jt1078 :5263 → `/api/stream/{id}/{ch}/live.m3u8`). Verified on all 3 V5N channels 2026-10-22.
- `hls.js` is lazy-imported (own `hls` chunk) for Android/Chrome; Safari/iOS play `.m3u8` natively.
- Settings persist to `attributes.dashcam` via `PUT /api/devices/{id}`; the WiFi password is never stored — it goes to the device only via `applyHubWifi()` (0x8300 transport **unverified on the device**, single seam for an SMS swap).

### Dashcam demo — RTS + history playback with GPS (branch `feat/dashcam-demo`, 2026-10-05)

- **Not on main, not in a store build.** Served at `https://mcp.navitag.com/demo/` by `scripts/medusa/deploy_demo.sh` (sets `VITE_DASHCAM_DEMO_BASE=/dashcam-demo`). Without that env var the demo code is inert and `/dashcam/:id` shows the tabs above.
- Media + GPS come from pre-built files on medusa (`scripts/medusa/dashcam-demo/`, served at `/dashcam-demo/<uniqueId>/manifest.json`), not from the device. Test unit: device 203 `001318110808` (burkedev). 4 channels; footage is currently generated **placeholders** until real videos are supplied.
- `/dashcam/:deviceId` → `ChannelSelect.vue` (Live | Playback, channel tiles with posters) when the device has a manifest.
- `/dashcam/:deviceId/view?mode=live|playback&ch=N[&clip=id]` → `views/dashcam/viewer.vue`: video + `TrackMap.vue` (standalone Leaflet, not the global map) side by side on desktop, stacked on mobile.
  - Playback: video time t = route sample t (1 Hz route, interpolated per frame); full track + progress line; click the track to seek; channel switch keeps the position; recordings grouped by Manila day.
  - Live (simulated RTS): looping feed joined mid-stream, vehicle drives a closed loop on the wall clock (`liveRouteTime`), 150 s trail, follow/recenter.
- Pure helpers in `src/utils/dashcamDemo.js` with a Vitest spec.

### Navigation & Auth Architecture

- `utils/lifecycle/`: Split into `session.js` (orchestration + locks) and `listeners/{auth,appState,network}.js`. `index.js` exposes the `LifecycleService` facade (`init`, `startSession`, `stopSession`, `checkConnectionAndReconnect`, `reloadAndReconnect`). Lock flags (`isStartingSession`, `isReconnecting`) and the reconnect timer live on the `session` singleton. Single authority for post-auth navigation.
- `user.js` (Pinia store): Manages Firebase auth, backend sync, Traccar session, and WebSocket connection. Socket declared as `shallowRef` to avoid Vue reactivity overhead. Includes `traccarLogout()` for clean session teardown (native cookie clearing + web localStorage cleanup).
- `http.js`: Custom HTTP wrapper using CapacitorHttp for native requests with cookie management.
- Logout clears both Firebase and Traccar sessions. Web uses localStorage to persist `server_url` for cold-boot Traccar session cleanup.

### PWA maintenance

The web app at `https://track.navitag.com` ships as an installable PWA. It was added as a temporary stopgap during the native-store release delay; **do not invest in PWA-only features beyond the existing minimum parity list**. Sunset / migration to native stores will be planned separately. Detailed design + open decisions live in `PROPOSED_PWA.md` while it exists; this section is the durable operational summary.

**Hard gate.** `Capacitor.isNativePlatform()` separates PWA-only code paths from native. Any new service-worker registration, `beforeinstallprompt` handler, `display-mode` check, or web-only push code must respect this gate. Canonical pattern in `src/utils/pwa.js`:

```js
if (Capacitor.isNativePlatform()) { /* defensive unregister, then return */ }
if (!('serviceWorker' in navigator)) return;
```

**Two service workers, separate scopes.** They don't conflict — push events route only to the FCM SW.

| File | Generator | Scope | Purpose |
|---|---|---|---|
| `dist/sw.js` (Workbox) | `vite-plugin-pwa` (build-time from `public/` + bundled assets) | `/` | App-shell / asset precache for installability |
| `public/firebase-messaging-sw.js` | hand-edited, copied as-is | `/firebase-cloud-messaging-push-scope` | Background push delivery |

The Workbox build is configured in `vite.config.js` with `globIgnores: ['**/firebase-messaging-sw.js']` so Workbox does not precache or intercept the FCM SW.

**Install toast suppressed at launch.** `INSTALL_TOAST_ENABLED = false` in `src/stores/install.js`. The `beforeinstallprompt` listener in `pwa.js` captures + stashes the deferred event but does **not** call `e.preventDefault()` while suppression is active. Re-enabling our custom toast later: flip the constant to `true` and rebuild. The full install template + handlers in `App.vue` are already wired (currently dead-code-eliminated by Rollup).

What users see during suppression: **no automatic install UI on Android Chrome or iOS Safari.** Chrome 76+ removed the auto-displayed mini-infobar; modern Chrome Android only offers install via the three-dots menu unless a page calls `.prompt()`. Desktop Chrome/Edge shows a small URL-bar install icon. iOS Safari has no install prompt at all (manual Share → Add to Home Screen only). This is the intended quietly-shipping behavior — install rate at launch is expected to be very low (internal testers + URL-bar-icon noticers).

**First-deploy gate (removed).** During initial rollout `pwa.js` was gated behind `?pwa=1` to limit blast radius until the Workbox SW was verified registering / updating / unregistering cleanly via DevTools. That verification is complete and the gate has been removed — every web visitor now gets the Workbox SW. The kill-switch protocol below is the recovery path for any future SW regression.

**Firebase version-sync rule (load-bearing).** When bumping `firebase` in `package.json`:
1. Run `npm install` then `npm ls firebase` to read the resolved version.
2. Update **both** `importScripts` URLs in `public/firebase-messaging-sw.js` to that exact resolved version.
3. Land both changes in the **same commit**.
4. Reviewer must visually verify the SW moved with the package on every Firebase upgrade PR.

A guard comment exists at the top of `firebase-messaging-sw.js` for this reason. Skew between bundled SDK and SW SDK silently breaks background notifications for some users — symptom is annoying to track down. See `PROPOSED_PWA.md` Phase 8 → "Firebase version-sync protocol" for the full rationale.

**Updates reach installed PWAs on resume, not just on cold open (2026-11-03).** `registerType: 'autoUpdate'` reloads the page when a new Workbox SW activates, but the browser only re-checks `sw.js` on a navigation — an installed PWA resumed from the background never navigates and kept the old build. `src/utils/pwa.js` `watchForUpdates()` calls `registration.update()` on every return to the foreground (`visibilitychange` → visible, bfcache `pageshow`) and hourly while open, at most once a minute. Verified headless with two builds served from one origin: idle 12 s = no update; foreground event → `sw.js` re-fetched → reload into the new build in ~1.2 s. Only clients already on this build get the resume check; older ones update on their next cold open. Vercel serves `sw.js` and `index.html` with `max-age=0, must-revalidate`.

**SW kill-switch protocol.** Never rename or delete `sw.js` or `firebase-messaging-sw.js` outright. Vercel's SPA fallback would serve `index.html` at the missing path, the browser would fail to parse HTML as JS, and the old SW would keep running. Instead, **replace** the file contents with a stub that calls `self.registration.unregister()` and `clients.claim()`, deploy, wait ~24-48h for users to navigate at least once, then redeploy a fixed SW. Stub body for either SW:

```js
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.registration.unregister();
    const clients = await self.clients.matchAll();
    clients.forEach(c => c.navigate(c.url));
  })());
});
```

For the Workbox SW, the cleanest path is to comment out the `VitePWA(...)` plugin call in `vite.config.js` and ship a literal `public/sw.js` containing the stub. Vite copies `public/` → `dist/` root unprocessed.

**Asset regeneration warning.** PWA icons live at `public/icons/icon-{192,512,512-maskable}.png` and `public/apple-touch-icon.png` — hand-authored PNG sourced from `assets/logo.png`, `assets/icon-foreground.png`, and `assets/icon-background.png` via ImageMagick. The 512-maskable uses an 80% center safe zone (foreground at 410×410 centered on background at 512×512) so Android adaptive icon shapes don't clip the logo. **Do not run `npx capacitor-assets generate` against the PWA target** — earlier output produced a broken `manifest.webmanifest` (wrong MIME on `.webp` files, missing icon files, incorrect maskable safe-zone). `@capacitor/assets` is fine for native icons/splashes only.

**No deep-linking (regression-prevention).** `track.navitag.com/*` links always open in the browser — never auto-route into the PWA or the native apps. Three things stay coordinated:

1. `android/app/src/main/AndroidManifest.xml` MUST NOT contain an `<intent-filter>` for `https://track.navitag.com`.
2. `public/.well-known/assetlinks.json` MUST NOT exist (or must not include this app's package + fingerprint).
3. `public/manifest.webmanifest` MUST NOT include a `capture_links` field.
4. No `apple-app-site-association` should be published to the web origin.

If any of these change, links will silently start routing differently and users will be confused. Treat this as load-bearing project policy.

**Vercel deploy / cache headers.** SW files (`sw.js`, `firebase-messaging-sw.js`) must be served with `Cache-Control: public, max-age=0, must-revalidate`. Vercel's default for non-hashed static files already does this — do not override in `vercel.json` without re-confirming SW headers. SW updates flow naturally on each deploy: the SW file's bytes change → browser detects on next navigation → autoUpdate activates → tabs reload silently. No manual intervention needed for routine updates; the kill-switch is only for the catastrophic case where a deployed SW won't let the next SW install.

**Native regression smoke test.** After any PWA-touching change, run on a Capacitor build before merging:

1. Native console at startup shows no SW registration messages.
2. `navigator.serviceWorker.getRegistrations()` returns `[]` on native (after the defensive unregister loop in `pwa.js`).
3. No "Install app" banner anywhere in the native app.
4. FCM push received via native plugin (not web SW).
5. QR scanner opens the native scanner UI, not the `getUserMedia` overlay.

Full functional / install / regression test matrix lives in `PROPOSED_PWA.md` §7.1–§7.4 while it exists.
