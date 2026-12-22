// Security after the audit of 02.12.2026 (the security-cameras section): HA's `disarming`, a valve without a link, «Отпуск» with the valves shut,
// gas and water at once, a sensor's faults in words, the status strip's tamper and alarm panel, and words that describe any house.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSecurity, secTone, questionStands, valveTrouble, lostValves, type Security } from '../src/model/security.ts';
import { sentence, stateWord, tileWord, shellAlarm, faultWords, groupSummary } from '../src/model/security-words.ts';
import { houseStatus, type StatusInput } from '../src/model/house-status.ts';
import { translator, type Key } from '../src/i18n/index.ts';
import type { Registry } from '../src/model/registry.ts';
import type { HomeDevice } from '../src/model/discover.ts';

type Row = [id: string, area: string | null, state: string, attrs?: Record<string, unknown>, platform?: string];
const BASE: Row[] = [
  ['alarm_control_panel.alarmo', null, 'disarmed', { bypassed_sensors: [] }, 'alarmo'],
  ['binary_sensor.hall_door_contact', 'hall', 'off', { device_class: 'door', friendly_name: 'Входная дверь' }],
  ['binary_sensor.kitchen_gas', 'kitchen', 'off', { device_class: 'gas', friendly_name: 'Кухня · Датчик газа' }],
  ['binary_sensor.kitchen_leak_water_leak', 'kitchen', 'off', { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина)' }],
  ['valve.bath_water', 'bath', 'open', { device_class: 'water', friendly_name: 'Кран воды' }],
];
const AREAS = [['hall', 'Прихожая'], ['kitchen', 'Кухня'], ['bath', 'Ванная']];
function house(over: Record<string, string> = {}): Registry {
  return {
    areas: AREAS.map(([area_id, name]) => ({ area_id, name })), devices: [],
    entities: BASE.map(([entity_id, area_id, , , platform]) => ({ entity_id, device_id: null, area_id, name: null, original_name: null, platform: platform ?? 'mqtt', entity_category: null, disabled_by: null, hidden_by: null })),
    states: Object.fromEntries(BASE.map(([id, , state, attrs]) => [id, { state: over[id] ?? state, attributes: { ...(attrs ?? {}) }, last_changed: new Date(Date.now() - 10000).toISOString(), last_updated: '' }])),
  } as unknown as Registry;
}
const t = translator('ru'), en = translator('en'), ro = translator('ro');

test('SC-21: HA\'s `disarming` is «Снимается…», not «Нет связи с охраной»; nothing can be armed meanwhile', () => {
  const s = readSecurity(house({ 'alarm_control_panel.alarmo': 'disarming' }))!;
  assert.equal(s.alarm.state, 'disarming');
  assert.equal(stateWord(s, t), 'Снимается…'); assert.equal(tileWord(s, t), 'Снимается…');
  assert.equal(stateWord(s, en), 'Disarming…'); assert.equal(stateWord(s, ro), 'Se dezarmează…');
  assert.equal(questionStands('arm', s), false); assert.equal(questionStands('vacOn', s), false);
  assert.notEqual(secTone(s), 'warn');
});

test('SC-11: a water valve without a link makes the card amber and says which one', () => {
  const s = readSecurity(house({ 'valve.bath_water': 'unavailable' }))!;
  assert.deepEqual(lostValves(s).map(v => v.id), ['valve.bath_water']);
  assert.equal(secTone(s), 'warn');
  assert.equal(sentence(s, t, 1, false), 'Не отвечает: кран воды · Ванная');
  // an open door still comes first
  const open = readSecurity(house({ 'valve.bath_water': 'unavailable', 'binary_sensor.hall_door_contact': 'on' }))!;
  assert.match(sentence(open, t, 1, false), /^Открыто/);
});

test('SC-10: in «Отпуск» a shut valve is the plan, not trouble; out of it, it needs a look; one without a link always does', () => {
  const vac = readSecurity(house({ 'alarm_control_panel.alarmo': 'armed_vacation', 'valve.bath_water': 'closed' }))!;
  assert.equal(vac.vacation?.on, true); assert.equal(valveTrouble(vac, vac.valves[0]), false);
  const home = readSecurity(house({ 'valve.bath_water': 'closed' }))!;
  assert.equal(valveTrouble(home, home.valves[0]), true);
  const lost = readSecurity(house({ 'alarm_control_panel.alarmo': 'armed_vacation', 'valve.bath_water': 'unavailable' }))!;
  assert.equal(valveTrouble(lost, lost.valves[0]), true);
  for (const tr of [t, en, ro]) assert.ok(tr('sec.valveClosedVac' as Key) && tr('sec.valveClosedVac' as Key) !== 'sec.valveClosedVac');
});

test('SC-03: gas and a leak at once — the card leads with gas and says the water too', () => {
  const s = readSecurity(house({ 'binary_sensor.kitchen_gas': 'on', 'binary_sensor.kitchen_leak_water_leak': 'on' }))!;
  const a = shellAlarm(s, t, 1, false)!;
  assert.equal(a.text, 'Утечка газа!');
  assert.match(a.sub, /^Кухня\. Не включайте свет и огонь, откройте окна\. Протечка! Кухня, раковина\. Обнаружена вода · проверяем краны$/);
  // the tile keeps its one sentence about gas
  assert.equal(sentence(s, t, 1, false), 'Кухня. Не включайте свет и огонь, откройте окна');
  // with the alarm gone off too, all three are said
  const all = shellAlarm(readSecurity(house({ 'binary_sensor.kitchen_gas': 'on', 'binary_sensor.kitchen_leak_water_leak': 'on', 'alarm_control_panel.alarmo': 'triggered' }))!, t, 1, false)!;
  assert.match(all.sub, /Сработала охрана/); assert.match(all.sub, /Обнаружена вода · проверяем краны/);
  // a leak alone is unchanged
  assert.equal(shellAlarm(readSecurity(house({ 'binary_sensor.kitchen_leak_water_leak': 'on' }))!, t, 1, false)!.sub, 'Кухня, раковина. Обнаружена вода · проверяем краны');
});

test('SC-17: a closed sensor with a weak radio says it in words, and its group stays «всё закрыто» with the count of faults', () => {
  assert.deepEqual(faultWords({ low: false, signal: 'weak' }, false, t), ['слабый сигнал']);
  assert.deepEqual(faultWords({ low: true, signal: 'weak' }, true, t), ['вскрыт корпус', 'батарея садится', 'слабый сигнал']);
  assert.deepEqual(faultWords({ low: false, signal: 'strong' }, null, t), []);
  assert.equal(groupSummary(t, true, { n: 10, bad: 0, faults: 2 }), 'Всё закрыто · 10 · неполадки: 2');
  assert.equal(groupSummary(t, false, { n: 7, bad: 0, faults: 1 }), 'Всё в порядке · 7 · неполадки: 1');
  assert.equal(groupSummary(t, true, { n: 10, bad: 1, faults: 2 }), 'Внимание: 1 из 10');
  assert.equal(groupSummary(t, true, { n: 10, bad: 0, faults: 0 }), 'Всё закрыто · 10');
  assert.equal(groupSummary(en, true, { n: 10, bad: 0, faults: 2 }), 'All closed · 10 · faults: 2');
});

test('SC-09 and SC-14: the words say no number the house did not give and nothing of one particular house', () => {
  for (const tr of [t, en, ro]) {
    assert.doesNotMatch(tr('sec.say.pending' as Key), /\d/);
    for (const k of ['away', 'guard', 'guests', 'vacation', 'alarm', 'water']) {
      const w = tr(`sec.how.${k}` as Key);
      assert.doesNotMatch(w, /трое|three|trei|C700|20:00|прихож|гостин|ванн|hall|living room|bathroom|hol|sufragerie|baie/i, `${k}: ${w}`);
    }
  }
});

test('SC-19: the exercise days field has its own words for a number out of range', () => {
  for (const tr of [t, en, ro]) assert.match(tr('sec.set.daysBad' as Key), /1.*30/);
});

// ---- SC-24: the status strip
const info = { level: null, low: false, signal: null, maker: 'zigbee' as const, model: null };
const sec = (state: Security['alarm']['state'], tamper = false): Security => ({ alarm: { id: 'alarm_control_panel.alarmo', state, since: null, arming: null, bypassed: [], changedBy: null, delayEnds: null }, guests: null, vacation: null,
  guarded: [{ id: 'w1', name: 'Окно', room: 'Кухня', kind: 'window', open: false, since: null, tamper, bypassed: false, ...info }], hazards: [], valves: [], valve: null, exercise: null, loads: [] });
const panelDev = { key: 'e:alarm_control_panel.alarmo', kind: 'alarm_panel', name: 'Охрана', roomId: 'hall', primary: { id: 'alarm_control_panel.alarmo', domain: 'alarm_control_panel', deviceClass: null, name: 'Охрана', kind: null, state: 'unavailable', attributes: {}, unit: null, available: false, lastChanged: '' }, metrics: [], diagnostics: [], parameters: [], controls: [] } as unknown as HomeDevice;
const input = (x: Partial<StatusInput>): StatusInput => ({ online: true, security: null, heating: null, vacuum: null, devices: [], nameOf: d => d.name, roomName: id => id, ...x });

test('SC-24: the strip says the alarm panel without a link once, and a sensor\'s opened case', () => {
  const lost = houseStatus(input({ security: sec('unknown'), devices: [panelDev] }), t);
  assert.deepEqual(lost.items.map(i => i.kind), ['alarmLost']); assert.equal(lost.items[0].tone, 'warn'); assert.equal(lost.items[0].text, 'Нет связи с охраной');
  assert.deepEqual(lost.items[0].place, { section: 'security' });
  const opened = houseStatus(input({ security: sec('disarmed', true) }), t);
  assert.deepEqual(opened.items.map(i => i.kind), ['tamper']); assert.equal(opened.items[0].tone, 'warn'); assert.equal(opened.items[0].text, 'Вскрыт корпус датчика · Кухня');
  for (const tr of [en, ro]) assert.equal(houseStatus(input({ security: sec('disarmed', true) }), tr).items.length, 1);
  // a calm house: nothing new
  assert.deepEqual(houseStatus(input({ security: sec('disarmed') }), t).items, []);
});
