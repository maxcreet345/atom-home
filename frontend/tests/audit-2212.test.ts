// Independent audit of 22.12.2026: G03, W01, W02, W03 (the panel's own part; the automations are tested in an isolated HA).
import test from 'node:test';
import assert from 'node:assert/strict';
import { houseStatus, type StatusInput } from '../src/model/house-status.ts';
import { byHaDevice, partName } from '../src/model/device-list.ts';
import { translator } from '../src/i18n/index.ts';
import type { HomeDevice, EntityRef } from '../src/model/discover.ts';
import { limitNote } from '../src/model/heating.ts';
import { eatenShown } from '../src/modules/feeder-log.ts';
import { technicalId, pendingLeak, readSecurity, readHazards, forgetWet, seedAlarms, type Security, type Hazard, type Valve } from '../src/model/security.ts';
import type { Registry } from '../src/model/registry.ts';
import { discover } from '../src/model/discover.ts';
import { defaultConfig } from '../src/model/config.ts';
import { groupSummary, hazardWord, sentence, leakValves } from '../src/model/security-words.ts';

const ru = translator('ru'), en = translator('en'), ro = translator('ro');
const ref = (id: string, state: string): EntityRef => ({ id, domain: id.split('.')[0], deviceClass: null, name: id, kind: null, state, attributes: {}, unit: null, available: state !== 'unavailable', lastChanged: '' });
const dev = (key: string, kind: HomeDevice['kind'], state: string, haDeviceId: string | null): HomeDevice => ({ key, kind, name: key, roomId: 'kitchen', icon: null, photo: null, art: null, favorite: false, order: 0, enabled: true, available: state !== 'unavailable', primary: ref(key.replace(/^e:/, ''), state), controls: [], metrics: [], parameters: [], diagnostics: [], manufacturer: null, model: null, haDeviceId, section: null });
const input = (x: Partial<StatusInput> = {}): StatusInput => ({ online: true, security: null, heating: null, vacuum: null, devices: [], nameOf: d => d.name, roomName: () => 'Кухня', ...x });
const info = { level: null, low: false, signal: null, maker: 'zigbee' as const, model: null };
const hazard = (id: string, what: Hazard['what'], room: string, alarm: boolean | null, extra: Partial<Hazard> = {}): Hazard => ({ id, name: id, room, spot: null, kind: what === 'leak' ? 'leak' : 'gas', what, alarm, silent: false, since: null, ...info, ...extra });
const valve = (id: string, state: Valve['state'], room: string, extra: Partial<Valve> = {}): Valve => ({ id, name: null, room, state, since: null, battery: null, ...extra });
const security = (hazards: Hazard[], valves: Valve[] = []): Security => ({ alarm: { id: 'alarm_control_panel.alarmo', state: 'disarmed', since: null, arming: null, bypassed: [], changedBy: null, delayEnds: null }, guests: null, vacation: null, guarded: [], hazards, valves, valve: valves[0] ?? null, exercise: null, loads: [], leak: null, leakTest: null });

// G03 — the house's protection that does not answer is said by name, first among the warnings, not as «3 devices without connection»
const gasGone = () => input({ security: security([hazard('binary_sensor.kitchen_gas', 'gas', 'Кухня', null, { silent: true, deviceId: 'gas1' })]),
  devices: [dev('e:switch.kitchen_gas_alarm', 'switch', 'unavailable', 'gas1'), dev('e:switch.kitchen_gas_silence', 'switch', 'unavailable', 'gas1'), dev('e:switch.kitchen_kettle_plug', 'socket', 'unavailable', 'plug1')] });

test('G03: a gas sensor that does not answer is named first, as a danger, in three languages', () => {
  for (const [t, text] of [[ru, 'Кухня · датчик газа не отвечает'], [ro, 'Кухня · senzorul de gaz nu răspunde'], [en, 'Кухня · gas sensor not responding']] as const) {
    const s = houseStatus(gasGone(), t);
    assert.equal(s.items[0].kind, 'protectLost'); assert.equal(s.items[0].text, text); assert.equal(s.items[0].tone, 'danger'); assert.equal(s.tone, 'danger');
    assert.deepEqual(s.items[0].place, { section: 'security', filter: 'sensors' });
  }
});

test('G03: the sensor\'s own siren and silence switches are not counted again as devices without connection', () => {
  const s = houseStatus(gasGone(), ru), nolink = s.items.find(i => i.kind === 'nolink')!;
  assert.equal(nolink.count, 1); assert.equal(nolink.id, 'nolink:e:switch.kitchen_kettle_plug');
});

test('G03: two silent protections are one item with their number; a valve that does not answer is one of them', () => {
  const s = houseStatus(input({ security: security([hazard('binary_sensor.kitchen_gas', 'gas', 'Кухня', null, { silent: true, deviceId: 'gas1' })], [valve('valve.bath', 'offline', 'Ванная', { deviceId: 'v1' })]), devices: [dev('e:valve.bath', 'valve', 'unavailable', 'v1')] }), ru);
  assert.deepEqual(s.items.map(i => i.kind), ['protectLost']); assert.equal(s.items[0].text, 'Защита не отвечает: 2'); assert.equal(s.items[0].count, 2);
  const one = houseStatus(input({ security: security([], [valve('valve.bath', 'offline', 'Ванная')]) }), ru);
  assert.equal(one.items[0].text, 'Ванная · кран воды не отвечает');
});

test('G03: a sensor that reads again takes the warning away; a gas alarm kept from before is told as gas, not twice', () => {
  const back = houseStatus(input({ security: security([hazard('binary_sensor.kitchen_gas', 'gas', 'Кухня', false, { deviceId: 'gas1' })]) }), ru);
  assert.deepEqual(back.items, []);
  const stale = houseStatus(input({ security: security([hazard('binary_sensor.kitchen_gas', 'gas', 'Кухня', true, { silent: true, stale: true, deviceId: 'gas1' })]) }), ru);
  assert.deepEqual(stale.items.map(i => i.kind), ['gas']);
});

// W01 — a leak sensor that has given no reading yet is neither dry nor out of reach: it is counted apart, and nothing calls the group fine
test('W01: the water group counts dry, without a reading and open valves apart, in three languages', () => {
  const x = { n: 7, bad: 0, faults: 0, water: { dry: 4, pending: 1, open: 2 } };
  assert.equal(groupSummary(ru, false, x), '4 сухо · 1 без показания · 2 крана открыты');
  assert.equal(groupSummary(ro, false, x), '4 uscați · 1 fără citire · 2 robinete deschise');
  assert.equal(groupSummary(en, false, x), '4 dry · 1 with no reading · 2 valves open');
  assert.equal(groupSummary(ru, false, { ...x, bad: 1 }), 'Внимание: 1 из 7 · 1 без показания');
  assert.equal(groupSummary(ru, false, { n: 7, bad: 0, faults: 0, water: { dry: 5, pending: 0, open: 2 } }), 'Всё в порядке · 7'); // every sensor answered «сухо»: as before
});

test('W01: «no reading yet» is a leak sensor in `unknown` — not one out of reach, not a gas sensor, not a dry one', () => {
  assert.equal(pendingLeak(hazard('l', 'leak', 'Склад', null)), true);
  assert.equal(pendingLeak(hazard('l', 'leak', 'Склад', null, { silent: true })), false);
  assert.equal(pendingLeak(hazard('l', 'leak', 'Склад', false)), false);
  assert.equal(pendingLeak(hazard('g', 'gas', 'Кухня', null)), false);
});

// W02 — an alarm whose end was never confirmed is not forgotten with the page or after 12 hours
const reg = (leak: string, since = NOW - 6e4): Registry => ({ areas: [{ area_id: 'bath', name: 'Ванная' }], devices: [], floors: [],
  entities: [['alarm_control_panel.alarmo', 'alarmo'], ['binary_sensor.bath_leak_water_leak', 'mqtt']].map(([entity_id, platform]) => ({ entity_id, device_id: null, area_id: 'bath', name: null, original_name: null, platform, entity_category: null, disabled_by: null, hidden_by: null })),
  states: { 'alarm_control_panel.alarmo': { state: 'disarmed', attributes: {}, last_changed: new Date(NOW - 36e5).toISOString(), last_updated: '' },
    'binary_sensor.bath_leak_water_leak': { state: leak, attributes: { device_class: 'moisture', friendly_name: 'Ванная · Датчик протечки' }, last_changed: new Date(since).toISOString(), last_updated: '' } } }) as unknown as Registry;
const NOW = Date.parse('2026-12-22T12:00:00+02:00');
const leakOf = (state: string, now = NOW, since?: number) => readSecurity(reg(state, since), undefined, now)!.hazards[0];

test('W02: after the page restarts, what the house kept brings the leak back as the last reading', () => {
  forgetWet(); assert.equal(leakOf('unavailable').alarm, null, 'a page that saw nothing knows nothing');
  seedAlarms({ 'binary_sensor.bath_leak_water_leak': '2026-12-22T11:00:00+02:00' });
  const h = leakOf('unavailable'); assert.equal(h.alarm, true); assert.equal(h.stale, true); assert.equal(h.since, NOW - 36e5);
  forgetWet();
});

test('W02: more than 12 hours later the alarm is no longer full-screen, and it is said that its end was not confirmed', () => {
  forgetWet(); seedAlarms({ 'binary_sensor.bath_leak_water_leak': '2026-12-21T21:00:00+02:00' });
  for (let i = 0; i < 2; i++) { const h = leakOf('unavailable', NOW, NOW - 13 * 36e5); assert.equal(h.alarm, null); assert.equal(h.unconfirmed, NOW - 15 * 36e5); }
  const s = readSecurity(reg('unavailable', NOW - 13 * 36e5), undefined, NOW)!;
  const item = houseStatus(input({ security: s }), ru).items[0];
  assert.equal(item.kind, 'protectLost'); assert.match(item.text, /^Ванная · датчик протечки: после тревоги .*21:00 нет связи$/);
  assert.match(hazardWord(s.hazards[0], ru), /^отбой после тревоги .*21:00 не подтверждён$/);
  forgetWet();
});

test('W02: a real «сухо» ends it, whatever the house still keeps', () => {
  forgetWet(); seedAlarms({ 'binary_sensor.bath_leak_water_leak': '2026-12-21T21:00:00+02:00' });
  const dry = leakOf('off'); assert.equal(dry.alarm, false); assert.equal(dry.unconfirmed, undefined);
  assert.equal(leakOf('unavailable').unconfirmed, undefined);
  forgetWet();
});

// W03 — «Перекрываю воду» was said with nothing confirming it: each valve answers for itself, only `closed` is «закрыт»
const two = (kitchen: Valve['state'], bath: Valve['state'], shutoff: boolean | null = true, seen = NOW - 89e3): Security => ({ ...security([hazard('binary_sensor.bath_leak_water_leak', 'leak', 'Ванная', true, { seen })],
  [valve('valve.kitchen', kitchen, 'Кухня', { name: 'Кран горячей воды' }), valve('valve.bath', bath, 'Ванная')]), shutoff });

test('W03: before any valve answers it is «проверяем краны», never «перекрываю»; only closed is said as closed', () => {
  assert.equal(sentence(two('open', 'open', true, Date.now() - 1000), ru, 1, false), 'Ванная. Проверяем краны');
  assert.equal(sentence(two('open', 'open', true, Date.now() - 1000), en, 1, false), 'Ванная. Checking the valves');
  assert.equal(sentence(two('open', 'open', true, Date.now() - 1000), ro, 1, false), 'Ванная. Verificăm robinetele');
  assert.deepEqual(leakValves(two('closed', 'open'), ru, NOW), ['Кран горячей воды (Кухня): закрыт', 'Кран воды (Ванная): ещё открыт']);
  assert.deepEqual(leakValves(two('moving', 'unknown'), ru, NOW), ['Кран горячей воды (Кухня): поворачивается', 'Кран воды (Ванная): положение неизвестно']);
  assert.deepEqual(leakValves(two('closed', 'closed'), ru, NOW), [], 'all shut: the sentence already says it');
});

test('W03: at 89 s a valve is still being waited for, at 91 s it did not close; a lost one is said at once', () => {
  assert.deepEqual(leakValves(two('closed', 'open'), ru, NOW), ['Кран горячей воды (Кухня): закрыт', 'Кран воды (Ванная): ещё открыт']);
  assert.deepEqual(leakValves(two('closed', 'open'), ru, NOW + 2000), ['Кран горячей воды (Кухня): закрыт', 'Кран воды (Ванная) не закрылся — перекройте воду вручную']);
  assert.deepEqual(leakValves(two('offline', 'open'), ru, NOW).slice(0, 1), ['Кран горячей воды (Кухня) не отвечает — перекройте воду вручную']);
});

test('W03: after the wait nothing is still «being checked»', () => {
  // the header says what to do: on «Охрана» there is no takeover, and the valve cards only say «Открыт»
  const s = two('open', 'open', true, Date.now() - 91e3); assert.equal(sentence(s, ru, 1, false), 'Ванная. Перекройте воду вручную');
});

test('W03: with the house\'s leak automation off or lost the panel says to shut the water by hand at once', () => {
  assert.equal(sentence(two('open', 'open', false, Date.now() - 1000), ru, 1, false), 'Ванная. Автоматика перекрытия не работает — перекройте воду вручную');
  assert.equal(sentence(two('open', 'open', null, Date.now() - 1000), ru, 1, false), 'Ванная. Проверяем краны', 'no automation seen at all: nothing is claimed either way');
  assert.equal(sentence(security([hazard('l', 'leak', 'Ванная', true)]), ru, 1, false), 'Ванная', 'a house with no valve has nothing to check');
});

test('W03: a leak whose time is not known counts from when the panel first saw it', () => {
  forgetWet(); const h = leakOf('on'); assert.equal(h.seen, NOW - 6e4); forgetWet();
});

// G04 — two tiles of one detector («Сирена», «Без звука») read as two devices and were counted as two
test('G04: what needs attention is one entry per HA device; devices without one stay apart, the order is kept', () => {
  const list = [dev('e:switch.gas_silence', 'switch', 'unavailable', 'gas1'), dev('e:switch.kettle', 'socket', 'unavailable', 'plug1'), dev('e:switch.gas_alarm', 'switch', 'unavailable', 'gas1'), dev('e:sensor.a', 'environment', 'unavailable', null), dev('e:sensor.b', 'environment', 'unavailable', null)];
  assert.deepEqual(byHaDevice(list).map(g => g.map(d => d.key)), [['e:switch.gas_silence', 'e:switch.gas_alarm'], ['e:switch.kettle'], ['e:sensor.a'], ['e:sensor.b']]);
  assert.equal(partName('Датчик газа Сирена', 'Датчик газа (TS0601)'), 'Сирена');
  assert.equal(partName('Без звука', 'Датчик газа'), 'Без звука');
  assert.equal(partName('Датчик газа', 'Датчик газа'), 'Датчик газа');
  assert.equal(partName('Кухня · Датчик газа (Tuya TS0601) Кухня · Датчик газа, без звука', 'Датчик газа', 'Кухня'), 'Без звука');
  assert.equal(partName('Кухня · Датчик газа (Tuya TS0601) Кухня · Датчик газа, сирена', 'Датчик газа', 'Кухня'), 'Сирена');
  assert.equal(partName('Кухонный свет', 'Кухня', 'Кухня'), 'Кухонный свет', 'a word that only begins like the room is not cut');
});

test('W03: whether the leak automation works is read from its own state — on, off, unavailable, or not there at all', () => {
  const read = (state?: string) => { forgetWet(); const r = reg('on');
    if (state) r.states['automation.bezopasnost_protechka'] = { entity_id: 'automation.bezopasnost_protechka', state, attributes: { id: 'security_leak' }, last_changed: new Date(NOW - 36e5).toISOString() } as never;
    return readSecurity(r, undefined, NOW)!.shutoff; };
  assert.equal(read('on'), true); assert.equal(read('off'), false); assert.equal(read('unavailable'), false); assert.equal(read(), null); forgetWet();
});

// U01 — a zero from a feeder that does not answer is unknown, not measured
test('U01: «0 г» of a silent feeder is a dash; a measured zero and any real amount stay', () => {
  assert.equal(eatenShown(0, false), null, 'not answering: the zero may be only what never reached the journal');
  assert.equal(eatenShown(0, true), 0, 'answering: nothing eaten is a fact');
  assert.equal(eatenShown(14, false), 14, 'what was told before it went silent is kept');
  assert.equal(eatenShown(null, true), null);
});

// U07 — an integration's own id is not a name
test('U07: a technical id is recognised, a name a person gave is not', () => {
  for (const id of ['bath_water_valve', 'kitchen_hot_water_valve', '0x00158d0001a2b3c4']) assert.ok(technicalId(id), id);
  for (const name of ['Кран воды', 'Water valve', 'Ванная · Кран воды', 'eWeLink', 'MINI-ZB2GS', 'TS0601']) assert.ok(!technicalId(name), name);
});
test('U07: a valve named only by its id is called «Кран воды»; the owner’s name is never replaced', () => {
  const reg = (name: string, byUser: string | null): Registry => ({ areas: [{ area_id: 'bath', name: 'Ванная' }], floors: [], devices: [{ id: 'v1', name, name_by_user: byUser, area_id: 'bath' }] as never, entities: [{ entity_id: 'valve.bath_water_valve', device_id: 'v1' }, { entity_id: 'binary_sensor.bath_leak' }, { entity_id: 'alarm_control_panel.alarmo', platform: 'alarmo' }] as never, states: { 'alarm_control_panel.alarmo': { entity_id: 'alarm_control_panel.alarmo', state: 'disarmed', attributes: {}, last_changed: new Date().toISOString() }, 'binary_sensor.bath_leak': { entity_id: 'binary_sensor.bath_leak', state: 'off', attributes: { device_class: 'moisture' }, last_changed: new Date().toISOString() }, 'valve.bath_water_valve': { entity_id: 'valve.bath_water_valve', state: 'open', attributes: {}, last_changed: new Date().toISOString() } } as never });
  assert.equal(readSecurity(reg('bath_water_valve', null))!.valves[0].name, null);
  assert.equal(readSecurity(reg('bath_water_valve', 'bath_water_valve'))!.valves[0].name, 'bath_water_valve');
  assert.equal(readSecurity(reg('bath_water_valve', 'Ванная · Кран воды'))!.valves[0].name, 'Кран воды');
});

// U08 — one fault is told by name, not as a bare count beside «всё закрыто»
test('U08: with one fault the summary names the device and the fault; with two it counts them', () => {
  const one = groupSummary(ru, true, { n: 10, bad: 0, faults: 1, one: 'Левое окно кухни: слабый сигнал' });
  assert.equal(one, 'Всё закрыто · 10 · Левое окно кухни: слабый сигнал');
  assert.equal(groupSummary(ru, true, { n: 10, bad: 0, faults: 2, one: null }), 'Всё закрыто · 10 · неполадки: 2');
});

// U03 — the threshold and the ends are said
test('U03: under the target the threshold of the automation; at an end, the end instead', () => {
  const h = { mode: 'auto', hyst: { down: 0.6, up: 0.2 }, scenario: 'home', scenarioKnown: true, target: 20, temps: { home: 20 }, rooms: [], ids: { legacy: true } } as never;
  assert.deepEqual(limitNote(h, { shown: 20, atMin: false, atMax: false }), { key: 'band', lo: 19.4, hi: 20.2 });
  assert.deepEqual(limitNote(h, { shown: 8, atMin: true, atMax: false }), { key: 'atMin', v: 8 });
  assert.deepEqual(limitNote(h, { shown: 24, atMin: false, atMax: true }), { key: 'atMax', v: 24 });
  assert.equal(limitNote(h, { shown: null, atMin: false, atMax: false }), null);
});

test('a plug or a relay named after what it feeds takes no photo (the owner\'s rule, 11.11.2026)', async () => {
  const { takesPhoto } = await import('../src/model/photos.ts');
  const plug = (kind: string) => ({ kind, name: 'Гостиная · Розетка Xiaomi (очиститель воздуха)', model: 'cuco.plug.v2eur', primary: { id: 'switch.living_purifier_plug' } });
  assert.equal(takesPhoto(plug('switch')), false);
  assert.equal(takesPhoto(plug('socket')), false);
  assert.equal(takesPhoto({ kind: 'switch', name: 'Кухня · Реле увлажнителя', model: 'MINI-D', primary: { id: 'switch.kitchen_humidifier_relay' } }), false);
  // an appliance's own power switch is still the appliance
  assert.equal(takesPhoto({ kind: 'switch', name: 'Кухня · Аэрогриль', model: 'xiaomi.fryer.maf07d', primary: { id: 'switch.kitchen_airfryer' } }), true);
});

// without a security panel (no Alarmo, or it has not loaded) the protection that does not answer must still be said, not hidden under «всё спокойно»
test('G03: a silent leak or gas sensor is named in a house without a security panel too', () => {
  const home = (rows: Array<[string, string, string]>): Registry => ({ areas: [{ area_id: 'kitchen', name: 'Кухня' }], devices: [], floors: [],
    entities: rows.map(([entity_id]) => ({ entity_id, device_id: null, area_id: 'kitchen', name: null, original_name: null, platform: 'mqtt', entity_category: null, disabled_by: null, hidden_by: null })),
    states: Object.fromEntries(rows.map(([id, state, cls]) => [id, { state, attributes: { device_class: cls }, last_changed: new Date(NOW - 6e4).toISOString(), last_updated: '' }])) }) as unknown as Registry;
  const told = (rows: Array<[string, string, string]>) => houseStatus(input({ hazards: readHazards(home(rows), undefined, NOW), devices: discover(home(rows), defaultConfig('Дом')).devices }), ru).items.filter(i => i.kind !== 'nolink');
  forgetWet();
  const one = told([['binary_sensor.kitchen_leak', 'unavailable', 'moisture']]);
  assert.deepEqual(one.map(i => i.kind), ['protectLost']); assert.equal(one[0].tone, 'danger'); assert.match(one[0].text, /^Кухня · .*не отвечает$/);
  const two = told([['binary_sensor.kitchen_leak', 'unavailable', 'moisture'], ['binary_sensor.kitchen_gas', 'unavailable', 'gas']]);
  assert.equal(two[0].text, 'Защита не отвечает: 2'); assert.equal(two.length, 1);
  const tap = told([['valve.kitchen', 'unavailable', 'water']]);
  assert.deepEqual(tap.map(i => i.kind), ['protectLost']); assert.equal(tap[0].text, 'Кухня · кран воды не отвечает');
  // a leak sensor that answers but has no reading yet (`unknown`) is not lost (W01); a gas sensor in `unknown` is
  assert.deepEqual(told([['binary_sensor.kitchen_leak', 'unknown', 'moisture']]), []);
  assert.deepEqual(told([['binary_sensor.kitchen_gas', 'unknown', 'gas']]).map(i => i.kind), ['protectLost']);
});
