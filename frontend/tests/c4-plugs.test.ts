// Stage 4 of the audit of 12.12.2026, plugs (owner's «вариант A»): green only while the appliance works and always its watts, «Нет связи» with
// nothing to press when the switch does not answer (B-09); the fridge's defrost (B-13); a silent meter (B-06); plugs named by the appliance
// (answer 14); the timer, the power protection and «после пропажи света» in the plug's sheet (answer 17).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readRoom, type Thing } from '../src/model/room.ts';
import { detail, quickState } from '../src/ui/room-words.ts';
import { translator, type Key } from '../src/i18n/index.ts';
import type { Registry } from '../src/model/registry.ts';
import { plugApplianceName, applianceOf, workWatts, plugSettingIds, outageWord, meterQuietSince, isPlugDevice, PLUG_APPLIANCE } from '../src/model/plug.ts';
import { plugIds, presets, minutesText } from '../src/ui/plug-words.ts';
import type { HomeDevice } from '../src/model/discover.ts';

const ru = translator('ru'), en = translator('en'), ro = translator('ro');
type Dev = { id: string; name: string; ents: Array<[string, string, Record<string, unknown>?]> };
const reg = (devs: Dev[]): Registry => ({
  areas: [{ area_id: 'k', name: 'Кухня', temperature_entity_id: null, humidity_entity_id: null }],
  devices: devs.map(d => ({ id: d.id, name: d.name, model: 'Zigbee smart plug', manufacturer: null, area_id: 'k' })),
  entities: devs.flatMap(d => d.ents.map(([entity_id]) => ({ entity_id, device_id: d.id, area_id: null, name: null, original_name: null, platform: 'x', entity_category: null, disabled_by: null, hidden_by: null }))),
  states: Object.fromEntries(devs.flatMap(d => d.ents.map(([id, state, attributes]) => [id, { state, attributes: attributes ?? (/_power$/.test(id) ? { device_class: 'power' } : {}), last_changed: '', last_updated: '' }]))),
} as unknown as Registry);
const plug = (id: string, name: string, sw: string, w: string | null, extra: Array<[string, string]> = []): Dev => ({ id, name, ents: [[`switch.${id}`, sw], ...(w === null ? [] : [[`sensor.${id}_power`, w] as [string, string]]), ...extra] });
const things = (r: Registry) => readRoom(r, 'k', 'Кухня', null, null).things;
const P = (r: Registry, meterQuiet?: (id: string) => number | null) => ({ reg: r, lang: 'ru' as const, t: ru, host: { call: async () => {} } as never, commands: { run: async () => true }, deviceOf: () => ({ key: 'd' }) as never, toggle: () => {}, act: () => {}, meterQuiet });
const one = (d: Dev, q?: (id: string) => number | null) => { const r = reg([d]), th = things(r)[0]; return { th, x: detail(th, P(r, q)) }; };

test('B-09: a plug is green only above 5 W; below it is «Включена · ждёт», and it always says its watts', () => {
  let { th, x } = one(plug('iron', 'Кухня · Розетка утюга (SONOFF)', 'on', '0'));
  assert.equal(th.kind, 'socket'); assert.equal(x.status, 'Включена · ждёт'); assert.equal(x.tone, 'ok'); assert.equal(x.active, false); assert.deepEqual(x.facts.map(f => f.text), ['0 Вт']);
  ({ x } = one(plug('iron', 'Кухня · Розетка утюга', 'on', '4.6'))); assert.equal(x.status, 'Включена · ждёт'); assert.deepEqual(x.facts.map(f => f.text), ['4,6 Вт']);
  ({ x } = one(plug('iron', 'Кухня · Розетка утюга', 'on', '1250'))); assert.equal(x.status, 'Включено'); assert.equal(x.tone, 'on'); assert.equal(x.active, true); assert.deepEqual(x.facts.map(f => f.text), ['1,3 кВт']);
  ({ x } = one(plug('iron', 'Кухня · Розетка утюга', 'off', '0'))); assert.equal(x.status, 'Выключено'); assert.equal(x.action?.label, 'Включить'); assert.deepEqual(x.facts.map(f => f.text), ['0 Вт']);
  // no power reading: the plug cannot tell working from waiting — «on» stays green, as before
  ({ x } = one(plug('lamp', 'Кухня · Розетка лампы', 'on', null))); assert.equal(x.tone, 'on'); assert.equal(x.status, 'Включено'); assert.deepEqual(x.facts, []);
});

test('B-09: a TV, a monitor and a Yandex Station plug work above 15 W', () => {
  assert.equal(workWatts('Монитор'), 15); assert.equal(workWatts('Телевизор'), 15); assert.equal(workWatts('Яндекс Станция'), 15); assert.equal(workWatts('Утюг'), 5);
  let { th, x } = one(plug('mon', 'Компьютерная · Розетка монитора (TS0001)', 'on', '12'));
  assert.equal(th.name, 'Монитор'); assert.equal(x.status, 'Включена · ждёт'); assert.equal(x.tone, 'ok');
  ({ th, x } = one(plug('mon', 'Розетка монитора', 'on', '38'))); assert.equal(x.tone, 'on');
  ({ th, x } = one(plug('st', 'Розетка Яндекс Станции (реле TS0001)', 'on', '9'))); assert.equal(th.name, 'Яндекс Станция'); assert.equal(th.kind, 'socket'); assert.equal(x.status, 'Включена · ждёт');
  ({ th, x } = one(plug('tv', 'Розетка телевизора', 'on', '0.9'))); assert.equal(th.name, 'Телевизор'); assert.equal(th.kind, 'socket'); assert.equal(x.status, 'Включена · ждёт'); assert.deepEqual(x.facts.map(f => f.text), ['0,9 Вт']);
});

test('B-09: a plug whose switch does not answer is «Нет связи» with nothing to press, though its meter still answers', () => {
  const d = plug('iron', 'Кухня · Розетка утюга', 'unavailable', '0', [['sensor.iron_voltage', '227']]), { th, x } = one(d);
  assert.equal(th.available, true); // the voltage still answers: the old card said «Выключено · Включить»
  assert.equal(x.status, 'Нет связи'); assert.equal(x.action, null); assert.equal(x.tone, 'muted'); assert.deepEqual(x.facts, []);
  const q = quickState(th, x, ru); assert.equal(q.silent, true); assert.equal(q.word, 'Нет связи');
  const all = one(plug('iron', 'Кухня · Розетка утюга', 'unavailable', 'unavailable')); assert.equal(all.x.status, 'Нет связи'); assert.equal(all.x.action, null);
});

test('answer 14: a plug is named by its appliance, from the owner\'s list; an unknown name stays', () => {
  const list: Array<[string, string]> = [['утюга', 'Утюг'], ['чайника', 'Чайник'], ['холодильника', 'Холодильник'], ['микроволновки', 'Микроволновка'], ['монитора', 'Монитор'], ['компьютера', 'Компьютер'], ['котла', 'Котёл'], ['увлажнителя', 'Увлажнитель'], ['стиральной машины', 'Стиральная машина'], ['сушильной машины', 'Сушильная машина'], ['Яндекс Станции', 'Яндекс Станция'], ['телевизора', 'Телевизор'], ['аэрогриля', 'Аэрогриль'], ['ИБП', 'ИБП']];
  for (const [gen, name] of list) { assert.equal(applianceOf(gen), name, gen); assert.equal(plugApplianceName(`Кухня · Розетка ${gen} (Tapo P110)`), name); }
  assert.equal(Object.keys(PLUG_APPLIANCE).length, 15);
  assert.equal(plugApplianceName('Кухня · Розетка микроволновки (Tapo P110) Розетка микроволновки'), 'Микроволновка'); // HA glued the device's and the entity's name
  assert.equal(plugApplianceName('Розетка микроволновки Розетка микроволновки'), 'Микроволновка');
  assert.equal(plugApplianceName('Розетка лампы'), null); assert.equal(plugApplianceName('Iron plug'), null); assert.equal(plugApplianceName('Утюг'), null);
  // on the room's page, each as a plug of its own (no appliance of the room to merge into): its card is a plug's, the fridge keeps its own
  for (const [gen, name] of list.filter(([g]) => g !== 'котла' /* the boiler's plug belongs to the heating, never to a room's cards */)) { const th = things(reg([plug('p', `Кухня · Розетка ${gen} (SONOFF)`, 'on', '2')]))[0]; assert.equal(th.name, name); assert.equal(th.kind, name === 'Холодильник' ? 'fridge' : 'socket', name); assert.equal(th.plug, true); assert.equal(th.main, 'switch.p'); }
});

test('B-13: the fridge above 400 W is defrosting — «Оттайка · 1,4 кВт», not the compressor', () => {
  const fr = (w: string) => { const r = reg([plug('fr', 'Кухня · Розетка холодильника', 'on', w)]), th = things(r)[0]; return detail(th, P(r)); };
  assert.equal(fr('1400').status, 'Оттайка · 1,4\u00a0кВт'); assert.equal(fr('401').status, 'Оттайка · 401\u00a0Вт');
  assert.equal(fr('120').status, 'Компрессор работает'); assert.equal(fr('0').status, 'Компрессор отдыхает'); assert.equal(fr('1400').action, null);
  assert.equal(en('c4.defrost' as Key, { w: '1.4 kW' }), 'Defrosting · 1.4 kW'); assert.equal(ro('c4.defrost' as Key, { w: '1,4 kW' }), 'Dezghețare · 1,4 kW');
});

test('B-06: a plug that is on at exactly 0 W while it used to draw says «Счётчик молчит с 09.12», grey, and keeps its switch', () => {
  const H = 3600000, now = Date.UTC(2026, 11, 13, 12), quietFrom = Date.UTC(2026, 11, 9, 8);
  const rows = Array.from({ length: 14 * 24 }, (_, i) => { const start = now - (14 * 24 - i) * H, w = start < quietFrom ? 5 : 0; return { start, end: start + H, mean: w, max: w }; });
  assert.equal(meterQuietSince(rows, now), quietFrom);
  assert.equal(meterQuietSince(rows.map(r => ({ ...r, mean: 0, max: 0 })), now), null); // never drew: an unused plug, not a silent meter
  assert.equal(meterQuietSince(rows.map(r => ({ ...r, mean: 0.4, max: r.start < quietFrom ? 0.9 : 0 })), now), null); // the week before averaged under 1 W
  assert.equal(meterQuietSince(rows.map(r => r.start < now - 2 * H ? { ...r, mean: 5, max: 5 } : r), now), null); // a fridge resting two hours
  assert.equal(meterQuietSince([], now), null);
  const d = plug('pc', 'Компьютерная · Розетка компьютера', 'on', '0'), { th, x } = one(d, id => id === 'sensor.pc_power' ? quietFrom : null);
  assert.equal(th.name, 'Компьютер'); assert.deepEqual(x.facts.map(f => f.text), ['Счётчик молчит с 09.12']); assert.equal(x.tone, 'ok'); assert.equal(x.active, false); assert.equal(x.status, 'Включено');
  assert.equal(quickState(th, x, ru).silent, false);
  const mon = one(plug('mon', 'Розетка монитора', 'on', '0'), () => quietFrom); assert.equal(mon.x.action?.label, 'Выключить'); // a monitor keeps its switch
  assert.deepEqual(one(plug('pc', 'Розетка компьютера', 'on', '0'), () => null).x.facts.map(f => f.text), ['0 Вт']); // the statistics did not say so: plain watts
  assert.deepEqual(one(plug('pc', 'Розетка компьютера', 'on', '3'), () => quietFrom).x.facts.map(f => f.text), ['3 Вт']); // not exactly 0
});

test('B-06: the room page reads the statistics once per set of silent plugs, and a failed read says nothing', () => {
  const src = readFileSync(new URL('../src/ui/room.tsx', import.meta.url), 'utf8');
  assert.match(src, /host\.statistics\(ids\.split\(','\), now - 14 \* 86400000, now, 'hour', \['mean', 'max'\]\)/);
  assert.match(src, /\}, \[ids, host\]\);/); assert.match(src, /\.catch\(\(\) => \{ if \(alive\) setQuiet\(\{\}\); \}\)/);
});

test('answer 17: the plug\'s timer, protection and «после пропажи света» are found by their entity ids, Xiaomi\'s limit switch beside its number', () => {
  assert.deepEqual(plugSettingIds(['switch.mw', 'number.mw_auto_off_minutes', 'switch.mw_auto_off', 'number.mw_power_protection', 'switch.mw_led']), { autoOff: 'switch.mw_auto_off', autoOffMinutes: 'number.mw_auto_off_minutes', protect: 'number.mw_power_protection', protectSwitch: undefined, outage: undefined });
  assert.equal(plugSettingIds(['select.iron_power_on_behavior']).outage, 'select.iron_power_on_behavior');
  assert.equal(plugSettingIds(['select.pc_power_outage_memory']).outage, 'select.pc_power_outage_memory');
  assert.equal(plugSettingIds(['sensor.fr_overload_protection', 'time.ups_timer']).protect, undefined); // a SONOFF limit as one text sensor and a ttec timer: not controls
  const dev = { key: 'x', kind: 'switch', name: 'Розетка Apple Tv', primary: { id: 'switch.tv_plug' }, parameters: [{ id: 'number.tv_plug_max_power_limit_power' }], controls: [] } as unknown as HomeDevice;
  assert.deepEqual(plugIds(dev, { 'switch.tv_plug_max_power_limit': { state: 'off' } }), { autoOff: undefined, autoOffMinutes: undefined, protect: 'number.tv_plug_max_power_limit_power', protectSwitch: 'switch.tv_plug_max_power_limit', outage: undefined });
  assert.equal(isPlugDevice(dev), true); assert.equal(isPlugDevice({ kind: 'light', name: 'Свет', primary: { id: 'light.x' } }), false); assert.equal(isPlugDevice({ kind: 'switch', name: 'Вытяжка', primary: { id: 'switch.storage_vent' } }), false);
});

test('answer 17: the options in plain Russian; presets inside what the device takes; minutes as hours', () => {
  const w = (o: string) => ru(`c4.outage.${outageWord(o)}` as Key);
  assert.equal(w('on'), 'Включиться'); assert.equal(w('off'), 'Остаться выключенной');
  for (const o of ['previous', 'restore', 'memory', 'stay']) assert.equal(w(o), 'Как было');
  assert.equal(w('toggle'), 'Переключиться'); assert.equal(outageWord('weird'), null);
  assert.deepEqual(presets([0, 500, 1000, 3500, 4000], 2930, { min: 0, max: 3919, step: 1 }), [0, 500, 1000, 2930, 3500]); // Tapo: 0 is «Выключена», the held 2 930 W stays
  assert.deepEqual(presets([500, 1000, 1500], null, { min: 300, max: 3600, step: 100 }), [500, 1000, 1500]); // Xiaomi: on its step of 100 from 300
  assert.deepEqual(presets([250, 1000], null, { min: 300, max: 3600, step: 100 }), [1000]);
  assert.equal(minutesText(15, ru, 'ru'), '15 мин'); assert.equal(minutesText(120, ru, 'ru'), '2 ч'); assert.equal(minutesText(90, ru, 'ru'), '1 ч 30 мин');
});

test('answer 17: the group stands in the plug\'s sheet for the administrator, each change asks first; the generic fold does not repeat it', () => {
  const sheet = readFileSync(new URL('../src/ui/sheet.tsx', import.meta.url), 'utf8'), ps = readFileSync(new URL('../src/ui/plug-settings.tsx', import.meta.url), 'utf8');
  assert.match(sheet, /const plugSet = plug && host\?\.admin === true \?/);
  assert.match(sheet, /<Settings device=\{device\}[^>]*skip=\{plugSkip\}/);
  assert.equal((ps.match(/confirm: true/g) ?? []).length, 3); // the toggle, the number, the option
  assert.match(sheet, /if \(appliance && !kindLabel\) kindLabel = t\('c4\.plug' as Key\)/); // «Утюг» in the heading, «Розетка · Кухня» above it
  assert.equal(ru('c4.ask.value' as Key, { device: 'Утюг', setting: 'После пропажи света', value: 'Как было' }), 'Утюг: После пропажи света — «Как было»?');
});

test('stage 4 words exist in three languages; no px font sizes or viewport units in the new CSS', () => {
  const src = readFileSync(new URL('../src/i18n/words-c4-plugs.ts', import.meta.url), 'utf8'), keys = [...src.matchAll(/'(c4\.[^']+)':/g)].map(m => m[1]);
  assert.ok(keys.length >= 30);
  for (const k of new Set(keys)) for (const tr of [ru, en, ro]) assert.notEqual(tr(k as Key), k, k);
  const css = readFileSync(new URL('../src/styles/atom.css', import.meta.url), 'utf8'), mine = css.slice(css.indexOf('.hm-shell .at-plug-set'));
  assert.doesNotMatch(mine, /font-size:\s*[\d.]+px|\d(vw|vh)\b/);
});

// the Thing type carries the plug flag only for a plug of its own
const _typed: Pick<Thing, 'plug'> = { plug: true }; void _typed;
