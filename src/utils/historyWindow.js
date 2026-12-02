// How far back Route History may go, per device (decided 2026-12-02). Mirrors
// api v1 src/Support/HistoryWindow.php, which enforces it (403); change both
// together.
//   shared device (viewer is a grantee) -> 31 days, whatever the owner's plan
//   plan_level business                 -> 12 months
//   plan_level pro                      -> 90 days
//   basic / unknown                     -> 31 days
// Shared devices never carry plan_level here (/share/tome sends none), and the
// rule ignores it for them anyway.

export const toLocalDateString = (d = new Date()) =>
  d.getFullYear() + '-' +
  String(d.getMonth() + 1).padStart(2, '0') + '-' +
  String(d.getDate()).padStart(2, '0');

// Oldest selectable local date (YYYY-MM-DD) for this device.
export function oldestHistoryDate(device, now = new Date()) {
  const d = new Date(now.getTime());
  const plan = String(device?.plan_level || '').trim().toLowerCase();
  if (device?.shared === true || (plan !== 'business' && plan !== 'pro')) {
    d.setDate(d.getDate() - 31);
  } else if (plan === 'pro') {
    d.setDate(d.getDate() - 90);
  } else {
    d.setMonth(d.getMonth() - 12);
  }
  return toLocalDateString(d);
}
