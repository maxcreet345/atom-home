// Stage 5 of the audit of 12.12.2026 (owner 13.12): the monthly leak sensor test — its switch in the settings and «проверен» on a sensor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSecurity } from '../src/model/security.ts';
import { hazardWord } from '../src/model/security-words.ts';
import { translator } from '../src/i18n/index.ts';
import { setHouseZone } from '../src/runtime/zone.ts';
import type { Registry } from '../src/model/registry.ts';

setHouseZone('Europe/Chisinau');
const t = translator('ru'), en = translator('en'), ro = translator('ro');
const NOW = Date.parse('2026-12-13T16:00:00Z');
Date.now = () => NOW;
function house(extra: Record<string, { state: string; attributes?: Record<string, unknown>; last_changed?: string }> = {}): Registry {
  const st: Record<string, { state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }> = {};
  const put = (id: string, state: string, attributes: Record<string, unknown> = {}, lc = new Date(NOW - 3600_000).toISOString()) => { st[id] = { state, attributes, last_changed: lc, last_updated: '' }; };
  put('alarm_control_panel.alarmo', 'disarmed', { bypassed_sensors: [] });
  put('binary_sensor.kitchen_leak_sink_water_leak', 'off', { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' });
  put('binary_sensor.storage_leak_water_leak', 'off', { device_class: 'moisture', friendly_name: 'Склад · Датчик протечки Влага' });
  for (const [id, v] of Object.entries(extra)) put(id, v.state, v.attributes ?? {}, v.last_changed);
  return {
    areas: [{ area_id: 'kitchen', name: 'Кухня' }, { area_id: 'storage', name: 'Склад' }, { area_id: 'hall', name: 'Прихожая' }],
    devices: [],
    entities: Object.keys(st).map(id => ({ entity_id: id, device_id: null, area_id: id.includes('storage') ? 'storage' : id.includes('kitchen') ? 'kitchen' : 'hall', name: null, original_name: null, platform: id.startsWith('alarm_control_panel') ? 'alarmo' : 'mqtt', entity_category: null, disabled_by: null, hidden_by: null })),
    states: st,
  } as unknown as Registry;
}
const checked = (slug: string, ms: number) => ({ [`input_datetime.security_leak_checked_${slug}`]: { state: '2026-12-13 17:40:00', attributes: { timestamp: ms / 1000 } } });

test('a sensor wetted in the test mode says «сухо · проверен 13.12»; one never checked stays «сухо»', () => {
  const s = readSecurity(house({ ...checked('kitchen_leak_sink', NOW - 20 * 60000), ...checked('storage_leak', 0) }))!;
  const sink = s.hazards.find(h => h.id.includes('kitchen_leak_sink'))!, storage = s.hazards.find(h => h.id.includes('storage'))!;
  assert.equal(hazardWord(sink, t), 'сухо · проверен 13.12');
  assert.equal(storage.checked, null); assert.equal(hazardWord(storage, t), 'сухо');
  assert.match(hazardWord(sink, en), /checked 13\.12$/); assert.match(hazardWord(sink, ro), /verificat 13\.12$/);
});
test('the test mode is read from its helper; a house without it has no switch', () => {
  assert.equal(readSecurity(house())!.leakTest, null);
  const on = readSecurity(house({ 'input_boolean.security_leak_test': { state: 'on', last_changed: new Date(NOW - 5 * 60000).toISOString() } }))!;
  assert.deepEqual(on.leakTest, { id: 'input_boolean.security_leak_test', on: true, since: NOW - 5 * 60000 });
});
