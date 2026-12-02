import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';

// Which sections of the device settings page each viewer gets. The entry
// points now open this page for a grantee with notification:read alone, so
// nothing owner-only (profile, status/top-up, activity lock, emergency
// contacts) and no all-disabled Usage Metrics card may render for them.

const push = vi.fn();
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '51' } }),
  useRouter: () => ({ push, back: vi.fn() }),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/app-launcher', () => ({ AppLauncher: { openUrl: vi.fn() } }));
vi.mock('@/utils/iap', () => ({ isIapUiEnabled: () => false }));
vi.mock('@/utils/http.js', () => ({ request: { send: vi.fn(async () => ({ contacts: [] })) } }));
vi.mock('@/stores/user.js', () => ({ useUserStore: () => ({ idToken: 'tok' }) }));

const deviceStore = reactive({
  devices: {},
  hasLoadedOnce: true,
  fetchDeviceExpirations: vi.fn(),
  setAutoLock: vi.fn(),
  setActivityLock: vi.fn(),
  updateDevice: vi.fn(),
});
vi.mock('@/stores/devices.js', () => ({ useDevicesStore: () => deviceStore }));

const notifStore = reactive({
  loaded: true,
  loading: false,
  notifications_enabled: true,
  events: ['ignitionOn'],
  rules: new Set(),
  hasRule: () => false,
  fetch: vi.fn(async () => {}),
  toggleRule: vi.fn(async () => true),
});
vi.mock('@/stores/notifications.js', () => ({ useNotificationsStore: () => notifStore }));

import DeviceSettings from './deviceSettings.vue';
import { OWNER_SENTINEL } from '@/utils/scopes';

const OWNER_ONLY = ['Profile', 'Device Name', 'Status', 'Top-Up', 'Activity Lock', 'Emergency contact'];

async function mountWith(device) {
  deviceStore.devices = { 51: device };
  const w = mount(DeviceSettings, {
    global: { stubs: { QrScanner: true, PlanPurchaseSheet: true, SharedBadge: true } },
  });
  await flushPromises();
  return w;
}
const shared = (scopes) => ({ id: 51, uniqueId: 'SHR1', name: 'Civic', shared: true, scopes, attributes: {} });

describe('deviceSettings sections by viewer', () => {
  beforeEach(() => push.mockReset());

  it('notification:read only: just the notifications section', async () => {
    const w = await mountWith(shared(['position:live', 'notification:read']));
    const text = w.text();
    expect(text).toContain('Only your own notifications are available for this shared device.');
    expect(text).toContain('Notifications');
    expect(text).not.toContain('Usage Metrics');
    for (const label of OWNER_ONLY) expect(text).not.toContain(label);
    expect(w.find('input[type="text"]').exists()).toBe(false); // no rename / speed limit

    await w.find('button[aria-expanded]').trigger('click');
    expect(w.text()).toContain('Ignition On');
  });

  it('energy:read only: Usage Metrics, no notifications', async () => {
    const w = await mountWith(shared(['position:live', 'energy:read']));
    const text = w.text();
    expect(text).toContain('Only Usage Metrics are available for shared devices.');
    expect(text).toContain('Usage Metrics');
    expect(w.find('button[aria-expanded]').exists()).toBe(false);
    for (const label of OWNER_ONLY) expect(text).not.toContain(label);
  });

  it('both scopes: Usage Metrics and notifications', async () => {
    const w = await mountWith(shared(['position:live', 'energy:read', 'notification:read']));
    expect(w.text()).toContain('Only Usage Metrics and your own notifications are available for shared devices.');
    expect(w.text()).toContain('Usage Metrics');
    expect(w.find('button[aria-expanded]').exists()).toBe(true);
  });

  it('a failed per-device toggle puts the switch back (403 also refetches)', async () => {
    const w = await mountWith(shared(['position:live', 'notification:read']));
    await w.find('button[aria-expanded]').trigger('click');
    const err = Object.assign(new Error('Forbidden'), { status: 403 });
    notifStore.toggleRule.mockRejectedValueOnce(err);
    notifStore.fetch.mockClear();
    const box = w.find('input[type="checkbox"]');
    box.element.checked = true;           // what the tap did to the native input
    await box.trigger('change');
    await flushPromises();
    expect(notifStore.toggleRule).toHaveBeenCalledWith('SHR1', 'ignitionOn', true);
    expect(box.element.checked).toBe(false);
    expect(w.text()).toContain('You no longer have notification access to this device.');
    expect(notifStore.fetch).toHaveBeenCalledWith({ force: true });
  });

  it('owner: every section', async () => {
    const w = await mountWith({ id: 51, uniqueId: 'OWN1', name: 'Mine', shared: false, scopes: [OWNER_SENTINEL], attributes: {} });
    const text = w.text();
    for (const label of [...OWNER_ONLY, 'Usage Metrics', 'Notifications']) expect(text).toContain(label);
  });
});
