// Fixes of the audit of 06.12.2026, lane core (book/06-dashboards/audit-2026-12-06/FIXES-core.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { houseStatus, batteryOf, batteryDead, BATTERY_DEAD, type StatusInput } from '../src/model/house-status.ts';
import { secTone, valveTrouble, valveDead, type Security, type Valve } from '../src/model/security.ts';
import { translator } from '../src/i18n/index.ts';
import type { HomeDevice, EntityRef } from '../src/model/discover.ts';

const ru = translator('ru'), en = translator('en'), ro = translator('ro');
const ref = (id: string, state: string, extra: Partial<EntityRef> = {}): EntityRef => ({ id, domain: id.split('.')[0], deviceClass: null, name: id, kind: null, state, attributes: {}, unit: null, available: state !== 'unavailable', lastChanged: '', ...extra });
const dev = (key: string, kind: HomeDevice['kind'], state: string, extra: Partial<HomeDevice> = {}): HomeDevice => ({ key, kind, name: key, roomId: 'kitchen', icon: null, photo: null, art: null, favorite: false, order: 0, enabled: true, available: state !== 'unavailable', primary: ref(key.replace(/^e:/, ''), state), controls: [], metrics: [], diagnostics: [], parameters: [], ...extra } as HomeDevice);
const input = (x: Partial<StatusInput> = {}): StatusInput => ({ online: true, security: null, heating: null, vacuum: null, devices: [], nameOf: d => d.name, roomName: id => id, ...x });
const valveDev = (pct: string, state = 'open') => dev('e:valve.kitchen_hot_water_valve', 'valve', state, { name: 'Кран горячей воды', diagnostics: [ref('sensor.kitchen_hot_water_valve_battery', pct, { deviceClass: 'battery' })] });

test('A-01: a valve at 0 % is a danger of its own, «батарея села — может не закрыться», not «садится батарея»; it opens the valve', () => {
  const s = houseStatus(input({ devices: [valveDev('0')] }), ru);
  assert.equal(s.tone, 'danger'); assert.deepEqual(s.items.map(i => i.kind), ['deadBattery']);
  assert.equal(s.items[0].text, 'Кран горячей воды: батарея села — может не закрыться'); assert.deepEqual(s.items[0].place, { device: 'e:valve.kitchen_hot_water_valve' });
  assert.match(houseStatus(input({ devices: [valveDev('0')] }), en).items[0].text, /battery dead/); assert.match(houseStatus(input({ devices: [valveDev('0')] }), ro).items[0].text, /descărcată/);
  // the line: 5 is dead, 6 is low (a warning), 16 is nothing; 0 is a level, never «no level»
  assert.equal(batteryDead(0), true); assert.equal(batteryDead(BATTERY_DEAD), true); assert.equal(batteryDead(BATTERY_DEAD + 1), false); assert.equal(batteryDead(null), false);
  assert.deepEqual(houseStatus(input({ devices: [valveDev('6')] }), ru).items.map(i => i.kind), ['battery']);
  assert.deepEqual(houseStatus(input({ devices: [valveDev('16')] }), ru).items, []);
  // a valve that does not answer is said as protection that does not answer (G03, audit 22.12.2026), not as a dead battery from before
  assert.deepEqual(houseStatus(input({ devices: [valveDev('0', 'unavailable')] }), ru).items.map(i => i.kind), ['protectLost']);
  // a thermometer's dead battery is a plain battery: only protection is a danger
  const env = dev('e:sensor.t', 'environment', '20', { diagnostics: [ref('sensor.t_battery', '1', { deviceClass: 'battery' })] });
  assert.deepEqual(houseStatus(input({ devices: [env] }), ru).items.map(i => i.kind), ['battery']);
  assert.deepEqual(batteryOf(valveDev('0')), { low: true, level: 0 });
});

test('A-01: in «Безопасность» a valve with a dead battery is trouble — the group «Вода» is not «Всё в порядке», the card is not calm', () => {
  const v = (battery: number | null): Valve => ({ id: 'valve.k', name: 'Кран горячей воды', room: 'Кухня', state: 'open', battery });
  const sec = (valves: Valve[]): Security => ({ alarm: { id: 'alarm_control_panel.alarmo', state: 'disarmed', since: null, arming: null, bypassed: [], changedBy: null, delayEnds: null }, guests: null, vacation: null, guarded: [], hazards: [], valves, valve: valves[0] ?? null, exercise: null, loads: [] });
  assert.equal(valveDead(v(0)), true); assert.equal(valveDead(v(6)), false); assert.equal(valveDead(v(null)), false);
  assert.equal(valveTrouble(sec([v(0)]), v(0)), true); assert.equal(valveTrouble(sec([v(50)]), v(50)), false);
  assert.equal(secTone(sec([v(0)])), 'warn'); assert.equal(secTone(sec([v(50)])), 'calm');
  const s = houseStatus(input({ security: sec([v(0)]) }), ru); assert.deepEqual(s.items.map(i => i.kind), ['deadBattery']); assert.equal(s.items[0].text, 'Кухня · кран горячей воды: батарея села — может не закрыться');
});

import { stepCore } from '../src/model/heating-step.ts';
import { CommandError } from '../src/runtime/commands.ts';
function clock() { let now = 0, id = 0; const jobs = new Map<number, { at: number; f: () => void }>(); return { set: (f: () => void, ms: number) => { jobs.set(++id, { at: now + ms, f }); return id; }, clear: (i: unknown) => { jobs.delete(i as number); }, run(ms: number) { now += ms; for (const [i, j] of [...jobs]) if (j.at <= now) { jobs.delete(i); j.f(); } } }; }
test('CL-02: a − / + the house accepted and never showed is told («noEffect») after the wait; one it showed is not', async () => {
  const c = clock(), failed: unknown[] = [], core = stepCore(() => {}, 700, 20000, c), io = { send: async () => {}, ok: () => {}, fail: (e: unknown) => failed.push(e) };
  core.push(21, io, 20); c.run(700); await Promise.resolve(); c.run(20000);
  assert.equal(failed.length, 1); assert.ok(failed[0] instanceof CommandError && failed[0].code === 'noEffect');
  const c2 = clock(), failed2: unknown[] = [], core2 = stepCore(() => {}, 700, 20000, c2);
  core2.push(21, { ...io, fail: e => failed2.push(e) }, 20); c2.run(700); await Promise.resolve(); core2.settled(); c2.run(20000);
  assert.deepEqual(failed2, [], 'the value arrived: nothing to tell');
});

import { serviceAsk, vitalAsk } from '../src/runtime/actions.ts';
test('DM2-01 / DM2-02: a device\'s own setting switch asks (and is the administrator\'s); a speaker\'s socket asks; the kettle, the fountain pump and a plain socket do not', () => {
  for (const id of ['switch.living_purifier_plug_child_lock', 'switch.living_appletv_plug_in_use', 'switch.living_purifier_plug_delay', 'switch.living_appletv_plug_max_power_limit', 'switch.living_robot_vacuum_dock_mop_washing', 'switch.living_robot_vacuum_dock_dust_emptying', 'switch.living_yandex_max_plug_led'])
    assert.equal(serviceAsk(id, 'Розетка', true)?.ask, 'confirm.svc.setting', id);
  for (const id of ['switch.kitchen_kettle_power', 'switch.kitchen_cat_fountain_pump', 'switch.kitchen_iron_plug', 'switch.kitchen_airfryer_keep_warm', 'switch.living_yandex_max_plug'])
    assert.equal(serviceAsk(id, 'Чайник Розетка', true), null, id);
  assert.equal(vitalAsk('switch.living_yandex_max_plug', 'Розетка Яндекс Станции Tapo P110'), 'speaker.plugAsk');
  assert.equal(vitalAsk('switch.office_yandex_plug', 'Розетка Яндекс Станции Лайт'), 'speaker.plugAsk');
  assert.equal(vitalAsk('switch.kitchen_iron_plug', 'Розетка утюга'), null);
});
