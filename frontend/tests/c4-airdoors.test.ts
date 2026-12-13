// Stage 4 of the audit of 12.12.2026, «Воздух» and the doors: last night's stuffy room said in the morning, no push (H-03, answer 13); a door's
// or a window's time, its last openings and a weak radio with its number and advice (U-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import { nightPeak, nightRequest, nightSensors, nightText, nightWindow, NIGHT_LIMIT, type NightSensor } from '../src/model/air-night.ts';

import { readSecurity, type Guarded } from '../src/model/security.ts';
import { batteryOf, faultWords, guardedNow, guardedSince, signalRow, weakAdvice, weakWord } from '../src/model/security-words.ts';
import { openFor, recentOpenings } from '../src/model/door-log.ts';
import { houseAt, setHouseZone } from '../src/runtime/zone.ts';
import { translator } from '../src/i18n/index.ts';
import type { Registry } from '../src/model/registry.ts';
import type { LogRow } from '../src/model/office-security.ts';
/** the words keep a number with its unit on one line (no-break spaces); the tests read them as plain spaces */
const plain = (s: string) => s.replace(/\u00a0/g, ' ');

const ru = translator('ru'), en = translator('en'), ro = translator('ro');
const TZ = 'Europe/Chisinau';
setHouseZone(TZ);
const at = (d: number, h: number, m = 0) => houseAt(2026, 11, d, h, m, 0, TZ); // December 2026, the house's clock
const BED: NightSensor = { entity: 'sensor.kids_co2', roomId: 'detskaia', room: 'Детская' }, LIVING: NightSensor = { entity: 'sensor.living_co2', roomId: 'gostinaia', room: 'Гостиная' };

test('H-03: the night is yesterday 21:00 – today 08:00 by the house\'s clock, said from 06:00 until noon', () => {
  const w = nightWindow(at(13, 9, 30), TZ)!;
  assert.equal(w.start, at(12, 21)); assert.equal(w.end, at(13, 8));
  assert.ok(nightWindow(at(13, 6), TZ)); assert.ok(nightWindow(at(13, 11, 59), TZ));
  assert.equal(nightWindow(at(13, 12), TZ), null); assert.equal(nightWindow(at(13, 5, 59), TZ), null); assert.equal(nightWindow(at(13, 22), TZ), null);
  const q = nightRequest(['sensor.kids_co2'], w);
  assert.equal(q.type, 'recorder/statistics_during_period'); assert.equal(q.period, '5minute'); assert.deepEqual(q.types, ['max']);
  assert.equal(q.start_time, new Date(w.start).toISOString());
});

test('H-03: the stuffiest room of the night over 2 000 ppm, with the 5 minutes it peaked; nothing at or under the limit, outside the night or from a broken answer', () => {
  const w = nightWindow(at(13, 9), TZ)!, row = (d: number, h: number, m: number, max: number) => ({ start: at(d, h, m), end: at(d, h, m) + 300000, max });
  const raw = { 'sensor.kids_co2': [row(12, 23, 0, 1800), row(13, 5, 20, 3450.4), row(13, 6, 0, 3450.4), row(13, 7, 55, 2900)], 'sensor.living_co2': [row(13, 3, 0, 2100)] };
  const p = nightPeak(raw, [BED, LIVING], w)!;
  assert.equal(p.roomId, 'detskaia'); assert.equal(p.max, 3450.4); assert.equal(p.at, at(13, 5, 20)); // the first of two equal maxima
  assert.equal(nightPeak({ 'sensor.kids_co2': [row(13, 4, 0, NIGHT_LIMIT)] }, [BED], w), null);
  assert.equal(nightPeak({ 'sensor.kids_co2': [row(12, 20, 0, 5000), row(13, 8, 0, 5000)] }, [BED], w), null); // 20:00 and 08:00 are not the night
  assert.equal(nightPeak(null, [BED], w), null); assert.equal(nightPeak({ 'sensor.kids_co2': 'x' }, [BED], w), null);
  // HA's start in seconds or as an ISO string reads the same
  assert.equal(nightPeak({ 'sensor.kids_co2': [{ start: at(13, 2) / 1000, max: 2600 }] }, [BED], w)!.at, at(13, 2));
  assert.equal(nightPeak({ 'sensor.kids_co2': [{ start: new Date(at(13, 2)).toISOString(), max: 2600 }] }, [BED], w)!.max, 2600);
});

test('H-03: the night is read from the rooms of the sentence: not the storeroom left out, not a room only shown', () => {
  const room = (id: string, extra: Record<string, unknown>) => ({ id, name: id, co2: { entity: `sensor.${id}_co2`, value: 900, unit: 'ppm' }, excluded: false, ...extra });
  const s = { rooms: [room('detskaia', {}), room('sklad', { excluded: true }), room('hall', { aside: true }), { ...room('kukhnia', {}), co2: null }] } as never;
  assert.deepEqual(nightSensors(s).map(x => x.roomId), ['detskaia']);
});

test('H-03 / answer 13: «Ночью в Детской было душно: до 3 450 ppm в 05:20» in three languages', () => {
  const p = { roomId: 'detskaia', room: 'Детская', entity: 'sensor.kids_co2', max: 3450.4, at: at(13, 5, 20) };
  assert.equal(nightText(p, ru, 'ru').replace(/ /g, ' '), 'Ночью в Детской было душно: до 3 450 ppm в 05:20');
  assert.equal(nightText({ ...p, room: 'Главная спальня' }, ru, 'ru').replace(/ /g, ' '), 'Ночью было душно — Главная спальня: до 3 450 ppm в 05:20');
  assert.match(nightText({ ...p, room: 'Bedroom' }, en, 'en'), /^Stuffy last night in.Bedroom: up to 3.450.ppm at.05:20$/);
  assert.match(nightText({ ...p, room: 'Dormitor' }, ro, 'ro'), /^Noaptea a fost aer închis în.Dormitor: până la 3.450.ppm la.05:20$/);
});

const door = (over: Partial<Guarded> = {}): Guarded => ({ id: 'binary_sensor.hall_door_contact', name: 'Входная дверь', room: 'Прихожая', kind: 'door', open: false, since: at(13, 7, 32), tamper: null, bypassed: false, level: 100, low: false, signal: 'normal', maker: 'zigbee', model: null, ...over });

test('U-12: «Закрыта · с 19:32» / «Открыто с 08:10» — a door is «она», a window «оно»; another day with its date; no time when not known', () => {
  const now = at(13, 9, 30);
  assert.equal(guardedSince(door(), ru, now), 'закрыта · с 07:32');
  assert.equal(guardedSince(door({ kind: 'window', open: true, since: at(13, 8, 10) }), ru, now), 'открыто с 08:10');
  assert.equal(guardedSince(door({ since: at(12, 19, 32) }), ru, now), 'закрыта · с 12.12 19:32');
  assert.equal(guardedSince(door({ since: null }), ru, now), 'закрыта');
  assert.equal(guardedSince(door({ kind: 'window', open: true, since: null, bypassed: true }), ru, now), 'открыто · обойдено');
  assert.equal(guardedSince(door({ open: null }), ru, now), 'не отвечает');
  // the Home tile's shorter words: an open window whose time was only HA's restart is «открыто», never «открыто с »
  assert.equal(guardedNow(door({ kind: 'window', open: true, since: null }), ru, ''), 'открыто'); assert.equal(guardedNow(door({ kind: 'window', open: true }), ru, '08:10'), 'открыто с 08:10');
  assert.equal(guardedSince(door(), en, now), 'closed · since 07:32'); assert.equal(guardedSince(door({ open: true }), ro, now), 'deschisă din 07:32');
});

test('U-12: a weak radio says its number and what to do; the battery only where the house\'s records name it', () => {
  assert.equal(plain(weakWord({ lqi: 40.2 }, ru)), 'слабый сигнал (LQI 40)');
  assert.equal(plain(weakWord({ dbm: -87 }, ru)), 'слабый сигнал (−87 дБм)');
  assert.equal(plain(weakWord({}, ru)), 'слабый сигнал'); // as before, without a number
  assert.deepEqual(faultWords({ low: false, signal: 'weak', lqi: 40 }, false, ru).map(plain), ['слабый сигнал (LQI 40)']);
  assert.equal(plain(weakAdvice({ model: 'Contact sensor', modelId: 'SNZB-04P', lqi: 40 }, ru)), 'слабый сигнал (LQI 40) — переставьте ближе или замените батарейку CR2032');
  assert.equal(plain(weakAdvice({ model: 'Contact sensor', modelId: 'SNZB-04PR2', lqi: 40 }, ru)), 'слабый сигнал (LQI 40) — переставьте ближе или замените батарейку CR2477');
  assert.equal(plain(weakAdvice({ model: 'MCCGQ02HL', dbm: -87 }, ru)), 'слабый сигнал (−87 дБм) — переставьте ближе или замените батарейку');
  assert.equal(batteryOf('Contact sensor', null), null); assert.equal(batteryOf(null, 'SNZB-04'), null);
  assert.equal(signalRow({ signal: 'strong', lqi: 224 }, ru), 'Сильный · LQI 224'); assert.equal(signalRow({ signal: 'normal', dbm: -77 }, ru), 'Нормальный · −77 дБм'); assert.equal(signalRow({ signal: 'normal' }, ru), 'Нормальный');
  assert.equal(plain(weakAdvice({ model: null, lqi: 40 }, en)), 'weak signal (LQI 40) — move it closer or replace the battery');
  assert.equal(plain(weakAdvice({ model: null, modelId: 'SNZB-04P', lqi: 40 }, ro)), 'semnal slab (LQI 40) — mutați-l mai aproape sau schimbați bateria CR2032');
});

test('U-12: the house reads the radio\'s number and model code; a door\'s time that is only HA\'s restart is no time', () => {
  const ids = Array.from({ length: 30 }, (_, i) => `sensor.x${i}`), boot = new Date(at(13, 3)).toISOString(), later = new Date(at(13, 7, 32)).toISOString();
  const st = (state: string, last_changed: string, attributes: Record<string, unknown> = {}) => ({ state, attributes, last_changed, last_updated: last_changed });
  const reg = {
    areas: [{ area_id: 'hall', name: 'Прихожая' }, { area_id: 'kids', name: 'Детская' }], devices: [{ id: 'd1', name: 'door', model: 'Contact sensor', model_id: 'SNZB-04P', manufacturer: 'SONOFF', area_id: 'hall' }, { id: 'd2', name: 'win', model: 'MCCGQ02HL', manufacturer: 'Xiaomi', area_id: 'kids' }],
    entities: [
      { entity_id: 'alarm_control_panel.alarmo', device_id: null, area_id: null, platform: 'alarmo' },
      { entity_id: 'binary_sensor.hall_door_contact', device_id: 'd1', area_id: null, platform: 'mqtt' }, { entity_id: 'sensor.hall_door_linkquality', device_id: 'd1', area_id: null, platform: 'mqtt' },
      { entity_id: 'binary_sensor.kids_window_contact', device_id: 'd2', area_id: null, platform: 'xiaomi_ble' }, { entity_id: 'sensor.kids_window_signal_strength', device_id: 'd2', area_id: null, platform: 'xiaomi_ble' },
    ],
    states: {
      ...Object.fromEntries(ids.map(id => [id, st('1', boot)])),
      'alarm_control_panel.alarmo': st('disarmed', boot), 'binary_sensor.hall_door_contact': st('off', boot, { device_class: 'door' }), 'sensor.hall_door_linkquality': st('40', boot),
      'binary_sensor.kids_window_contact': st('off', later, { device_class: 'window' }), 'sensor.kids_window_signal_strength': st('-87', later),
    },
  } as unknown as Registry;
  const s = readSecurity(reg, undefined, at(13, 9))!, d = s.guarded.find(g => g.kind === 'door')!, w = s.guarded.find(g => g.kind === 'window')!;
  assert.equal(d.lqi, 40); assert.equal(d.signal, 'weak'); assert.equal(d.modelId, 'SNZB-04P'); assert.equal(d.since, null);
  assert.equal(w.dbm, -87); assert.equal(w.signal, 'weak'); assert.equal(w.since, at(13, 7, 32));
  assert.equal(plain(weakAdvice(d, ru)), 'слабый сигнал (LQI 40) — переставьте ближе или замените батарейку CR2032');
});

test('U-12: the last five openings from HA\'s logbook, newest first, with how long each stood open; a silent radio between is no change', () => {
  const s = (h: number, m: number) => at(13, h, m) / 1000, id = 'binary_sensor.hall_door_contact';
  const rows: LogRow[] = [
    { when: s(1, 0), entity_id: id, state: 'off' },
    { when: s(2, 0), entity_id: id, state: 'on' }, { when: s(2, 12), entity_id: id, state: 'off' },
    { when: s(3, 0), entity_id: id, state: 'on' }, { when: s(3, 1), entity_id: id, state: 'unavailable' }, { when: s(5, 5), entity_id: id, state: 'off' },
    { when: s(5, 30), entity_id: id, state: 'unavailable' }, { when: s(5, 31), entity_id: id, state: 'off' },
    { when: s(6, 0), entity_id: 'binary_sensor.other', state: 'on' },
    { when: s(7, 0), entity_id: id, state: 'on' }, { when: s(7, 0) + 20, entity_id: id, state: 'off' },
    { when: s(8, 0), entity_id: id, state: 'on' }, { when: s(8, 30), entity_id: id, state: 'off' },
    { when: s(9, 0), entity_id: id, state: 'on' }, { when: s(9, 1), entity_id: id, state: 'off' },
    { when: s(9, 10), entity_id: id, state: 'on' },
  ];
  const list = recentOpenings(rows, id);
  assert.equal(list.length, 5);
  assert.deepEqual(list[0], { at: at(13, 9, 10), closedAt: null });
  assert.deepEqual(list.map(o => o.at), [at(13, 9, 10), at(13, 9), at(13, 8), at(13, 7), at(13, 3)]);
  assert.equal(list[4].closedAt, at(13, 5, 5));
  assert.equal(recentOpenings(rows, id, 10).length, 6);
  assert.deepEqual(recentOpenings([], id), []);
  assert.equal(openFor(20000, ru), 'меньше минуты'); assert.equal(openFor(12 * 60000, ru), '12 мин'); assert.equal(openFor(2 * 36e5, ru), '2 ч'); assert.equal(openFor(2 * 36e5 + 5 * 60000, ru), '2 ч 5 мин');
  assert.equal(openFor(65 * 60000, en), '1 h 5 min');
});
