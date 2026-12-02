import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import { reactive } from 'vue';

// Account page "Notification types": each row expands to a per-device list
// (owned + shared with notification:read) with one switch per device, wired to
// PUT /notification/permissions/rule for that IMEI only. Real notifications and
// toast stores; only the HTTP layer is mocked.

const send = vi.fn();
vi.mock('@/utils/http', () => ({
  request: { send: (...a) => send(...a) },
  RECONNECT_TIMEOUT_MS: 30000,
  CONNECT_TIMEOUT_MS: 15000,
}));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ idToken: 'tok' }) }));
const devicesStub = reactive({ sharedToMe: [] });
vi.mock('@/stores/devices', () => ({ useDevicesStore: () => devicesStub }));

import NotificationTypeRules from './NotificationTypeRules.vue';
import { useNotificationsStore } from '@/stores/notifications.js';
import { useToastStore } from '@/stores/toast.js';

const PERMS = {
  notifications_enabled: true,
  emergency_notifications_enabled: true,
  rules: [
    { device_imei: 'OWN1', event_type: 'ignitionOn' },
  ],
  owned_devices: [{ imei: 'OWN1', name: 'Mine' }],
  shared_devices: [{ imei: 'SHR1', name: 'Civic', owner_name: 'Burke' }],
  available_event_types: [],
  default_event_types: [],
};
const EVENTS = { events: ['ignitionOn', 'alarm:powerCut'] };

let ruleHandler;
function routeSend() {
  send.mockImplementation(async (opts) => {
    if (opts.url.endsWith('/notification/permissions')) return PERMS;
    if (opts.url.endsWith('/notification/events')) return EVENTS;
    if (opts.url.endsWith('/notification/permissions/rule')) return ruleHandler(opts);
    throw new Error(`unexpected ${opts.url}`);
  });
}
const calls = (suffix) => send.mock.calls.filter(([o]) => o.url.endsWith(suffix));
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

async function mountLoaded() {
  const store = useNotificationsStore();
  await store.fetch();
  const w = mount(NotificationTypeRules);
  await flushPromises();
  return { w, store };
}

const rowToggle = (w, label) => w.findAll('button[aria-expanded]').find((b) => b.text().includes(label));
const deviceSwitch = (w, label) => w.find(`button[aria-label="${label}"]`);

describe('NotificationTypeRules', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    send.mockReset();
    ruleHandler = async ({ data }) => ({ status: 'success', ...data });
    routeSend();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps the "On for n of N" summary and All on / All off', async () => {
    const { w } = await mountLoaded();
    expect(w.text()).toContain('Ignition On');
    expect(w.text()).toContain('On for 1 of 2');
    expect(w.text()).toContain('On for 0 of 2');
    expect(w.findAll('button').filter((b) => b.text() === 'All on').length).toBe(2);
    expect(w.findAll('button').filter((b) => b.text() === 'All off').length).toBe(2);
    // Collapsed by default: no per-device switches yet.
    expect(w.findAll('button[aria-pressed]').length).toBe(0);
  });

  it('expands a row to list owned and shared devices by name', async () => {
    const { w } = await mountLoaded();
    const toggle = rowToggle(w, 'Ignition On');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');

    expect(w.text()).toContain('Mine');
    expect(w.text()).toContain('Civic');
    expect(w.text()).toContain('Shared by Burke');
    expect(deviceSwitch(w, 'Ignition On for Mine').attributes('aria-pressed')).toBe('true');
    expect(deviceSwitch(w, 'Ignition On for Civic').attributes('aria-pressed')).toBe('false');
    // Only the expanded row lists devices.
    expect(deviceSwitch(w, 'Power Cut for Mine').exists()).toBe(false);

    await toggle.trigger('click');
    expect(w.findAll('button[aria-pressed]').length).toBe(0);
  });

  it('toggling one device PUTs the rule for that IMEI only', async () => {
    const { w, store } = await mountLoaded();
    await rowToggle(w, 'Ignition On').trigger('click');
    send.mockClear();

    await deviceSwitch(w, 'Ignition On for Civic').trigger('click');
    await flushPromises();

    const ruleCalls = calls('/notification/permissions/rule');
    expect(ruleCalls.length).toBe(1);
    expect(ruleCalls[0][0]).toMatchObject({
      method: 'PUT',
      data: { device_imei: 'SHR1', event_type: 'ignitionOn', enabled: true },
    });
    expect(calls('/notification/permissions/rule/bulk').length).toBe(0);
    expect(store.hasRule('SHR1', 'ignitionOn')).toBe(true);
    expect(store.hasRule('OWN1', 'ignitionOn')).toBe(true); // untouched
    expect(deviceSwitch(w, 'Ignition On for Civic').attributes('aria-pressed')).toBe('true');
    expect(w.text()).toContain('On for 2 of 2');
  });

  it('reverts the switch, shows a toast and refetches when access was revoked (403)', async () => {
    const { w, store } = await mountLoaded();
    await rowToggle(w, 'Ignition On').trigger('click');

    let reject;
    ruleHandler = () => new Promise((_, r) => { reject = r; });
    send.mockClear();

    await deviceSwitch(w, 'Ignition On for Civic').trigger('click');
    // Optimistic while in flight.
    expect(deviceSwitch(w, 'Ignition On for Civic').attributes('aria-pressed')).toBe('true');
    expect(deviceSwitch(w, 'Ignition On for Civic').attributes('disabled')).toBeDefined();

    reject(httpError(403));
    await flushPromises();

    expect(store.hasRule('SHR1', 'ignitionOn')).toBe(false);
    expect(useToastStore().variant).toBe('error');
    expect(useToastStore().message).toContain('Civic');
    expect(calls('/notification/permissions').length).toBe(1); // forced refetch
    expect(deviceSwitch(w, 'Ignition On for Civic').attributes('aria-pressed')).toBe('false');
    expect(w.text()).toContain('On for 1 of 2');
  });

  it('reverts and toasts on other failures without refetching', async () => {
    const { w, store } = await mountLoaded();
    await rowToggle(w, 'Ignition On').trigger('click');
    ruleHandler = async () => { throw httpError(500); };
    send.mockClear();

    await deviceSwitch(w, 'Ignition On for Mine').trigger('click');
    await flushPromises();

    expect(store.hasRule('OWN1', 'ignitionOn')).toBe(true);
    expect(deviceSwitch(w, 'Ignition On for Mine').attributes('aria-pressed')).toBe('true');
    expect(useToastStore().message).toBe('Failed to turn off Ignition On for Mine.');
    expect(calls('/notification/permissions').length).toBe(0);
  });

  it('renders nothing when the user has no notifiable devices', async () => {
    const store = useNotificationsStore();
    await store.fetch();
    store.owned_devices = [];
    store.shared_devices = [];
    const w = mount(NotificationTypeRules);
    expect(w.text()).toBe('');
  });
});
