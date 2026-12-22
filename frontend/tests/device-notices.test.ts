// The owner, 22.12.2026: «проверь все уведомления устройств, они не всегда правильные». Every line here is a message that said the wrong thing,
// or a trouble that nothing said. Values are the ones the house's devices really report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readRoom } from '../src/model/room.ts';
import { detail } from '../src/ui/room-words.ts';
import { translator } from '../src/i18n/index.ts';
import { feederAlert, purifierNotes } from '../src/model/device-notices.ts';
import { family as humidifiers } from '../src/appliances/humidifier.profiles.ts';
import { houseStatus, type StatusInput } from '../src/model/house-status.ts';
import { partDue, type Consumable, type Vacuum } from '../src/model/vacuum.ts';
import type { Registry } from '../src/model/registry.ts';

const ru = translator('ru'), ro = translator('ro'), en = translator('en');
function reg(device: string, model: string, states: Record<string, string | [string, Record<string, unknown>]>): Registry {
  const r = { areas: [{ area_id: 'k', name: 'Кухня' }], devices: [{ id: 'd', name: device, model, manufacturer: null, area_id: 'k' }], entities: [], states: {} } as unknown as Registry;
  for (const [id, v] of Object.entries(states)) { const [state, attributes] = Array.isArray(v) ? v : [v, {}];
    r.entities.push({ entity_id: id, device_id: 'd', area_id: null, name: null, original_name: null, platform: 'x', entity_category: null, disabled_by: null, hidden_by: null } as never);
    r.states[id] = { entity_id: id, state, attributes, last_changed: '', last_updated: '' } as never; }
  return r;
}
const inRoom = (r: Registry, kind: string) => detail(((m => [...m.things, ...m.air])(readRoom(r, 'k', 'Кухня', null, null))).find(x => x.kind === kind)!, { reg: r, t: ru, lang: 'ru', deviceOf: () => undefined, security: null } as never);
const texts = (d: { status: string; facts: Array<{ text: string }> }) => [d.status, ...d.facts.map(f => f.text)].join(' | ');

const FEEDER = { 'button.kitchen_cat_feeder_dispense': 'unknown', 'switch.kitchen_cat_feeder_schedule': 'on', 'sensor.kitchen_cat_feeder_food_stuck': 'normal', 'sensor.kitchen_cat_feeder_food_level': 'normal', 'sensor.kitchen_cat_feeder_desiccant_level': '0', 'sensor.kitchen_cat_feeder_desiccant_days': '0' };
test('the feeder on the room page: the local desiccant counter (always 0 %) is not told; «normal» food is «Корм есть», not a full hopper; no word is no trouble', () => {
  const d = texts(inRoom(reg('Кухня · Кормушка кошки (Xiaomi)', 'xiaomi.feeder.iv2001', FEEDER), 'feeder'));
  assert.doesNotMatch(d, /осушитель/i); assert.doesNotMatch(d, /полный/); assert.match(d, /Корм есть/);
  const low = texts(inRoom(reg('Кухня · Кормушка кошки (Xiaomi)', 'xiaomi.feeder.iv2001', { ...FEEDER, 'sensor.kitchen_cat_feeder_food_level': 'low' }), 'feeder')); assert.match(low, /Мало корма/);
  for (const nothing of ['unknown', 'unavailable']) {
    const q = texts(inRoom(reg('Кухня · Кормушка кошки (Xiaomi)', 'xiaomi.feeder.iv2001', { ...FEEDER, 'sensor.kitchen_cat_feeder_food_level': nothing, 'sensor.kitchen_cat_feeder_food_stuck': nothing }), 'feeder'));
    assert.doesNotMatch(q, /Мало корма|Корм есть|застрял/, nothing); }
});
test('the feeder on the strip: stuck, dispenser, food running out — and a feeder that does not answer', () => {
  const E = { feed: 'button.f', stuck: 'sensor.s', outStatus: 'sensor.o', stock: 'sensor.l' }, S = (feed: string, s = 'normal', o = 'normal', l = 'normal') => reg('x', 'x', { 'button.f': feed, 'sensor.s': s, 'sensor.o': o, 'sensor.l': l });
  assert.equal(feederAlert(S('unknown'), E, ru), null, 'a button never pressed is a feeder that answers');
  assert.equal(feederAlert(S('unknown', 'abnormal'), E, ru), 'Кормушка: корм застрял'); assert.equal(feederAlert(S('unknown', 'normal', 'normal', 'low'), E, ru), 'Кормушка: заканчивается корм');
  assert.equal(feederAlert(S('unavailable', 'unavailable', 'unavailable', 'unavailable'), E, ru), 'Кормушка: нет связи');
  assert.equal(feederAlert(S('unavailable', 'unavailable', 'unavailable', 'unavailable'), E, ro), 'Hrănitor: fără legătură'); assert.equal(feederAlert(S('unavailable'), E, en), 'Feeder: no connection');
});
test('the air purifier: a filter at 10 % or less is on the strip; more, or no word, is not', () => {
  const P = (v: string) => purifierNotes(reg('Гостиная · Очиститель', 'x', { 'fan.living_air_purifier': 'on', 'sensor.living_air_purifier_filter_life': v }), ru);
  assert.deepEqual(P('5').map(n => n.text), ['Очиститель воздуха: фильтр 5 % — замените']); assert.equal(P('5')[0].entityId, 'fan.living_air_purifier');
  for (const v of ['11', '60', 'unknown', 'unavailable', '']) assert.deepEqual(P(v), [], v);
  assert.deepEqual(purifierNotes(reg('x', 'x', { 'sensor.other_filter_life': '3' }), ru), [], 'a counter with no purifier of its own is not told');
});
test('the humidifier: switched on without water it is not «Увлажняет»; off, nobody waits for it', () => {
  const H = (s: string, over: Record<string, string> = {}) => reg('Кухня · Увлажнитель (Xiaomi)', 'x', { 'humidifier.living_humidifier': [s, { current_humidity: 50, humidity: 60 }], 'binary_sensor.living_humidifier_water_shortage': 'on', 'binary_sensor.living_humidifier_tank_installed': 'off', 'sensor.living_humidifier_fault': 'insufficient water', ...over });
  assert.match(texts(inRoom(H('on'), 'humidifier')), /^Нет воды/); assert.match(texts(inRoom(H('on', { 'binary_sensor.living_humidifier_water_shortage': 'off', 'sensor.living_humidifier_fault': 'No Faults' }), 'humidifier')), /^Увлажняет/);
  const inst = { id: 'i', bindings: { humidifier: 'humidifier.living_humidifier', waterShortage: 'binary_sensor.living_humidifier_water_shortage', tankLifted: 'binary_sensor.living_humidifier_tank_installed', fault: 'sensor.living_humidifier_fault' } } as never;
  assert.equal(humidifiers.alert!(H('on'), inst, ru, 'ru'), 'Увлажнитель: нет воды'); assert.equal(humidifiers.alert!(H('off'), inst, ru, 'ru'), null); assert.equal(humidifiers.alert!(H('unavailable'), inst, ru, 'ru'), null);
  assert.equal(humidifiers.alert!(H('on', { 'binary_sensor.living_humidifier_tank_installed': 'on' }), inst, ru, 'ru'), 'Увлажнитель: бак снят');
});
test('the dryer: the room and its own card agree when the drum is due (0 cycles left)', () => {
  const D = (v: string) => texts(inRoom(reg('Ванная · Сушилка (Samsung)', 'x', { 'sensor.bath_dryer_machine_state': 'idle', 'sensor.bath_dryer_remaining': '0', 'sensor.bath_dryer_drum_clean_due_in': v, 'switch.bath_dryer_run': 'off' }), 'dryer'));
  assert.match(D('0'), /Пора почистить барабан/); assert.match(D('1'), /через 1/); assert.doesNotMatch(D('1'), /Пора/);
});
const vac = (extra: Partial<Vacuum>): Vacuum => ({ entity: 'vacuum.r', name: 'Робот', model: null, available: true, phase: 'docked', status: null, battery: 90, charging: false, progress: null, cleanMinutes: null, cleanArea: null, currentRoom: null, error: null, dockError: null, robot: { waterShortage: false }, dock: { present: true, dirtyFull: false, cleanEmpty: false, fluidEmpty: false }, consumables: [], ...extra } as unknown as Vacuum);
const strip = (v: Vacuum, t = ru) => houseStatus({ online: true, security: null, heating: null, vacuum: v, boiler: null, devices: [], roomName: () => '', nameOf: () => '' } as unknown as StatusInput, t).items.map(i => i.text);
test('the vacuum on the strip names what happened, as its card does', () => {
  assert.deepEqual(strip(vac({ phase: 'error', error: 'side_brush_jammed' })), ['Пылесос: застряла боковая щётка']);
  assert.deepEqual(strip(vac({ phase: 'error' })), ['Пылесос: ошибка']);
  assert.deepEqual(strip(vac({ error: 'main_brush_jammed' })), ['Пылесос: застряла основная щётка'], 'was «Пылесос: пылесос сообщил об ошибке»');
  assert.deepEqual(strip(vac({ dockError: 'no_dustbin' })), ['Пылесос: база: нет мешка']); assert.deepEqual(strip(vac({ dockError: 'no_dustbin' }), ro), ['Aspirator: baza: lipsește sacul']);
  assert.deepEqual(strip(vac({ error: 'some_new_code' })), ['Пылесос: код some_new_code']);
});
test('a vacuum part turns amber on its card exactly when the warning asks for it', () => {
  const c = (key: Consumable['key'], left: number | null, total: number | null) => partDue({ key, left, total, reset: null });
  assert.equal(c('sensor', 4.24, 30), true); assert.equal(c('sensor', 5.5, 30), false); assert.equal(c('filter', 15, 150), true); assert.equal(c('filter', 16, 150), false); assert.equal(c('strainer', 4, null), true); assert.equal(c('strainer', 54, null), false); assert.equal(c('main', null, 300), false);
});
// ---- second reading of the same notices (22.12.2026, independent review) ----
test('the feeder on the room page: a dispenser fault is told; a schedule nobody knows is neither «on» nor «off»', () => {
  const F = (over: Record<string, string>) => inRoom(reg('Кухня · Кормушка кошки (Xiaomi)', 'xiaomi.feeder.iv2001', { ...FEEDER, ...over }), 'feeder');
  const bad = F({ 'sensor.kitchen_cat_feeder_dispense_status': 'abnormal' }); assert.equal(bad.tone, 'warn'); assert.doesNotMatch(texts(bad), /Кормит по расписанию/);
  for (const v of ['unknown', 'unavailable']) { const d = texts(F({ 'switch.kitchen_cat_feeder_schedule': v })); assert.doesNotMatch(d, /Расписание выключено|Кормит по расписанию/, v); assert.match(d, /Нет данных/); }
  assert.match(texts(F({ 'switch.kitchen_cat_feeder_schedule': 'off' })), /Расписание выключено/);
});
test('the humidifier on the room page: a fault is not «Увлажняет», an unknown state is not «Выключен»', () => {
  const H = (s: string, fault: string) => inRoom(reg('Кухня · Увлажнитель (Xiaomi)', 'x', { 'humidifier.living_humidifier': [s, {}], 'binary_sensor.living_humidifier_water_shortage': 'off', 'binary_sensor.living_humidifier_tank_installed': 'off', 'sensor.living_humidifier_fault': fault }), 'humidifier');
  const f = H('on', 'fan error'); assert.equal(f.tone, 'warn'); assert.match(texts(f), /^Неисправность/); assert.match(texts(H('unknown', 'No Faults')), /^Нет данных/); assert.match(texts(H('off', 'No Faults')), /^Выключен/);
});
test('a vacuum error is said as something that happened, never as a bare part («Пылесос: компас»)', () => {
  const e = (error: string, t = ru) => strip(vac({ phase: 'error', error }), t)[0];
  assert.equal(e('compass_error'), 'Пылесос: сбой компаса'); assert.equal(e('dock'), 'Пылесос: ошибка базы'); assert.equal(e('fan_error', ro), 'Aspirator: defecțiune la ventilator'); assert.equal(e('audio_error', en), 'Vacuum: speaker fault');
});
test('the fountain asks for water as its sensor does: «мало», not «нет»', () => {
  assert.match(ru('fx.fountain.dry' as never), /^мало воды/); assert.match(ru('room.d.noWater' as never), /^Мало воды/); assert.match(ro('fx.fountain.dry' as never), /^puțină apă/); assert.match(en('fx.fountain.dry' as never), /^low water/);
});
