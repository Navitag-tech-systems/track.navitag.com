<script setup>
// "Notification types" block of the account page.
//
// One row per event type from GET /notification/events, with an "On for n of N"
// summary and All on / All off (PUT /notification/permissions/rule/bulk). Tapping
// a row lists every device the type applies to — owned plus shared with
// notification:read — each with its own switch (PUT /notification/permissions/
// rule for that IMEI only), so a grantee can see and set their rules per shared
// device without opening each device's settings page.
import { ref, computed } from 'vue';
import { useNotificationsStore } from '@/stores/notifications.js';
import { useToastStore } from '@/stores/toast.js';
import InlineLoader from '@/components/InlineLoader.vue';
import { humanizeEvent } from '@/utils/eventLabels';

const notifStore = useNotificationsStore();
const toast = useToastStore();

// Owned first, then shared, each in backend order, deduped by IMEI: the same
// set as notifStore.notifyImeis(), which is what the bulk endpoint writes to.
const devices = computed(() => {
  const seen = new Set();
  const out = [];
  const add = (d, shared) => {
    const imei = d?.imei ? String(d.imei) : '';
    if (!imei || seen.has(imei)) return;
    seen.add(imei);
    out.push({ imei, name: d.name || imei, shared, ownerName: shared ? (d.owner_name || '') : '' });
  };
  for (const d of notifStore.owned_devices || []) add(d, false);
  for (const d of notifStore.shared_devices || []) add(d, true);
  return out;
});

// In-flight per-device toggles: "imei::event" -> requested state. The switch
// shows the requested state at once; on failure the entry is dropped and the
// switch falls back to the store, which only changes on success.
const pending = ref(new Map());
const ruleKey = (imei, ev) => `${imei}::${ev}`;
const isOn = (imei, ev) => {
  const k = ruleKey(imei, ev);
  return pending.value.has(k) ? pending.value.get(k) : notifStore.hasRule(imei, ev);
};

// Rows come from GET /notification/events, so a new event type (e.g. a future
// alarm:<subtype>) appears here with no frontend change.
const eventRows = computed(() => {
  const list = devices.value;
  return (notifStore.events || []).map((ev) => ({
    ev,
    label: humanizeEvent(ev),
    on: list.filter((d) => isOn(d.imei, ev)).length,
    total: list.length,
    pending: list.some((d) => pending.value.has(ruleKey(d.imei, ev))),
  }));
});

const expanded = ref(new Set());
function toggleExpanded(ev) {
  const next = new Set(expanded.value);
  if (next.has(ev)) next.delete(ev);
  else next.add(ev);
  expanded.value = next;
}

const bulkBusy = ref('');
const bulkError = ref('');

const bulkSet = async (ev, enabled) => {
  if (bulkBusy.value || !notifStore.loaded) return;
  bulkBusy.value = ev;
  bulkError.value = '';
  try {
    await notifStore.bulkSet(ev, enabled);
  } catch (err) {
    bulkError.value = `Failed to turn ${enabled ? 'on' : 'off'} ${humanizeEvent(ev)}.`;
  } finally {
    bulkBusy.value = '';
  }
};

async function toggleDevice(device, ev) {
  const k = ruleKey(device.imei, ev);
  if (pending.value.has(k) || bulkBusy.value === ev || !notifStore.loaded) return;
  const next = !notifStore.hasRule(device.imei, ev);
  pending.value.set(k, next);
  try {
    await notifStore.toggleRule(device.imei, ev, next);
  } catch (err) {
    if (err?.status === 403) {
      // The share lost notification:read, or the device changed hands. Reload
      // so it drops out of this list and the counts.
      toast.show(`You no longer have notification access to ${device.name}.`, { variant: 'error' });
      notifStore.fetch({ force: true }).catch(() => {});
    } else {
      toast.show(`Failed to turn ${next ? 'on' : 'off'} ${humanizeEvent(ev)} for ${device.name}.`, { variant: 'error' });
    }
  } finally {
    pending.value.delete(k);
  }
}
</script>

<template>
  <div v-if="notifStore.loaded && eventRows.length && devices.length" class="mt-5 pt-5 border-t border-gray-100">
    <p class="text-sm font-medium text-gray-800">Notification types</p>
    <p class="text-xs text-gray-500 mt-1 leading-snug">Turn a notification type on or off for all your devices, including devices shared with you. Tap a type to set it per device.</p>

    <div class="mt-3 divide-y divide-gray-100">
      <div v-for="row in eventRows" :key="row.ev" class="py-2.5">
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            @click="toggleExpanded(row.ev)"
            :aria-expanded="expanded.has(row.ev)"
            class="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
          >
            <i :class="expanded.has(row.ev) ? 'fa-chevron-up' : 'fa-chevron-down'" class="fa-solid text-gray-400 text-xs w-3 shrink-0"></i>
            <span class="min-w-0">
              <span class="block text-sm text-gray-800 truncate">{{ row.label }}</span>
              <span class="block text-xs text-gray-500">On for {{ row.on }} of {{ row.total }}</span>
            </span>
          </button>
          <div class="flex items-center gap-2 shrink-0">
            <InlineLoader v-if="bulkBusy === row.ev" class="text-gray-400" />
            <button
              type="button"
              :disabled="!!bulkBusy || row.pending || row.on === row.total"
              @click="bulkSet(row.ev, true)"
              class="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >All on</button>
            <button
              type="button"
              :disabled="!!bulkBusy || row.pending || row.on === 0"
              @click="bulkSet(row.ev, false)"
              class="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >All off</button>
          </div>
        </div>

        <div v-if="expanded.has(row.ev)" class="mt-1 pl-5">
          <div v-for="d in devices" :key="d.imei" class="flex items-center justify-between gap-3 py-1.5">
            <div class="flex-1 min-w-0">
              <p class="text-sm text-gray-800 truncate">{{ d.name }}</p>
              <p v-if="d.shared" class="text-xs text-gray-500 truncate">{{ d.ownerName ? `Shared by ${d.ownerName}` : 'Shared with you' }}</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <InlineLoader v-if="pending.has(ruleKey(d.imei, row.ev))" class="text-gray-400" />
              <button
                type="button"
                :disabled="pending.has(ruleKey(d.imei, row.ev)) || bulkBusy === row.ev"
                @click="toggleDevice(d, row.ev)"
                :aria-pressed="isOn(d.imei, row.ev)"
                :aria-label="`${row.label} for ${d.name}`"
                :class="[
                  'relative inline-flex h-6 w-11 items-center rounded-full transition',
                  isOn(d.imei, row.ev) ? 'bg-brand' : 'bg-gray-300',
                  (pending.has(ruleKey(d.imei, row.ev)) || bulkBusy === row.ev) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                ]"
              >
                <span
                  :class="[
                    'inline-block h-4 w-4 transform rounded-full bg-white transition shadow',
                    isOn(d.imei, row.ev) ? 'translate-x-6' : 'translate-x-1'
                  ]"
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <p v-if="bulkError" class="text-red-500 text-sm mt-3">{{ bulkError }}</p>
  </div>
</template>
