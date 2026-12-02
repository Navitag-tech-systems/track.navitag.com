import { describe, it, expect } from 'vitest';
import { canOpenDeviceSettings, OWNER_SENTINEL } from './scopes.js';

// Entry gate shared by DeviceCard, deviceById and the map panel: the device
// settings page opens for owners and for grantees with energy:read OR
// notification:read (a grantee with notifications but no energy data used to
// get no Settings button and so could not reach their own per-device rules).
describe('canOpenDeviceSettings', () => {
  const shared = (scopes) => ({ shared: true, scopes });

  it('opens for owners', () => {
    expect(canOpenDeviceSettings({ shared: false, scopes: [OWNER_SENTINEL] })).toBe(true);
  });

  it('opens for notification:read without energy:read', () => {
    expect(canOpenDeviceSettings(shared(['position:live', 'notification:read']))).toBe(true);
  });

  it('opens for energy:read without notification:read', () => {
    expect(canOpenDeviceSettings(shared(['position:live', 'energy:read']))).toBe(true);
  });

  it('stays closed for other scopes', () => {
    expect(canOpenDeviceSettings(shared(['position:live', 'history:read', 'energy:write', 'share:public']))).toBe(false);
    expect(canOpenDeviceSettings(shared([]))).toBe(false);
    expect(canOpenDeviceSettings({ shared: true })).toBe(false);
    expect(canOpenDeviceSettings(null)).toBe(false);
  });
});
