// Stage 4 of the audit of 12.12.2026 («вариант A»), on the house's snapshot of 12.12.2026 17:54 and its panel config of the same day:
//  W-11 the washer's and the dryer's plug — «Розетка выключена» and «Включить розетку» behind a question;
//  B-02 the plug's word when the maker's cloud says «idle» / «off» while the plug draws; «Готово» after it rests; «данные … запаздывают»;
//  B-01 the kettle silent because its plug is off; B-07 the UPS's and the boiler's plugs in «Кто тянет»; B-08 no estimates there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Registry, StateRow } from '../src/model/registry.ts';
import { suggestBindings, type ProfileInstance } from '../src/model/card-catalog.ts';
import { family, LG_WASHER, SAMSUNG_DRYER, laundryResting, readLaundry, lineOf, tileOf, actsFor, plugOf, plugWatch, forgetPlugs, WORK_MS, REST_MS, LAG_MS } from '../src/appliances/laundry.profiles.ts';
import { readRoom } from '../src/model/room.ts';
import { kettleSpec } from '../src/modules/catalog.ts';
import { translator } from '../src/i18n/index.ts';
import { wordsC4Laundry } from '../src/i18n/words-c4-laundry.ts';

const live: Registry = JSON.parse(readFileSync(new URL('../../private/fixtures/criuleni-registry-live-20261212.json', import.meta.url), 'utf8'));
const config = JSON.parse(readFileSync(new URL('../../private/fixtures/criuleni-config-20261212.json', import.meta.url), 'utf8')) as { profileInstances: Record<string, ProfileInstance> };
const t = translator('ru'), ten = translator('en'), tro = translator('ro');
const CAPTURED = Date.parse(live.capturedAt as unknown as string);
const inst = (profileId: string) => Object.values(config.profileInstances).find(i => i.profileId === profileId)!;
const washer = () => inst(LG_WASHER.id), dryer = () => inst(SAMSUNG_DRYER.id);
function withStates(over: Record<string, Partial<StateRow> & { state?: string }>, base: Registry = live): Registry {
  const reg = structuredClone(base);
  for (const [id, s] of Object.entries(over)) reg.states[id] = { ...reg.states[id], ...s, attributes: { ...(reg.states[id]?.attributes ?? {}), ...(s.attributes ?? {}) } } as StateRow;
  return reg;
}
const iso = (ms: number) => new Date(ms).toISOString();
const read = (reg: Registry, i: ProfileInstance, now: number) => readLaundry(reg, i, t, now)!;

test('words: three languages, the same keys', () => {
  assert.deepEqual(Object.keys(wordsC4Laundry.en).sort(), Object.keys(wordsC4Laundry.ru).sort());
  assert.deepEqual(Object.keys(wordsC4Laundry.ro).sort(), Object.keys(wordsC4Laundry.ru).sort());
  for (const tr of [t, ten, tro]) for (const k of Object.keys(wordsC4Laundry.ru)) assert.notEqual(tr(k as never), k, k);
});

// ---- W-11 ----
test('W-11: both laundry profiles have an optional `plug` switch; a new card fills it from the socket called after the machine', () => {
  for (const p of [LG_WASHER, SAMSUNG_DRYER]) { const r = p.roles.find(x => x.id === 'plug')!; assert.ok(r && !r.required && r.plug && r.domains.join() === 'switch', p.id); }
  assert.equal(suggestBindings(live, LG_WASHER, washer().deviceId).plug, 'switch.bath_washer_socket');
  assert.equal(suggestBindings(live, SAMSUNG_DRYER, dryer().deviceId).plug, 'switch.bath_dryer_socket');
  assert.equal(suggestBindings(live, SAMSUNG_DRYER, dryer().deviceId).lastSeen, 'sensor.bath_dryer_last_response');
});
test('W-11: the house\'s cards (made before the field) find their plug beside the bound meter — no change of the config is needed', () => {
  assert.equal(washer().bindings.plug, undefined); assert.equal(dryer().bindings.plug, undefined);
  assert.equal(plugOf(live, washer().bindings), 'switch.bath_washer_socket');
  assert.equal(plugOf(live, dryer().bindings), 'switch.bath_dryer_socket');
  assert.equal(plugOf(live, { ...washer().bindings, plug: 'switch.other' }), 'switch.other', 'a bound plug wins');
  assert.equal(plugOf(live, { status: washer().bindings.status }), null, 'no meter, no plug');
});
test('W-11: a plug that is off says «Розетка выключена» on the tile and the sheet, whatever the cloud last said; nothing of the machine is offered', () => {
  forgetPlugs();
  const reg = withStates({ 'switch.bath_washer_socket': { state: 'off' }, 'switch.bath_dryer_socket': { state: 'off' }, 'sensor.bath_dryer_socket_power': { state: '0' }, 'sensor.bath_washer_socket_power': { state: '0' } });
  for (const i of [washer(), dryer()]) {
    const l = read(reg, i, CAPTURED);
    assert.equal(l.phase, 'plugOff'); assert.equal(l.plug, false);
    assert.equal(lineOf(l, t, 'ru'), 'Розетка выключена'); assert.equal(tileOf(l, t, 'ru'), 'Розетка выключена');
    assert.equal(family.tileLine!(reg, i, t, 'ru'), 'Розетка выключена');
    assert.equal(family.tileShort!(reg, i, t, 'ru'), 'Нет питания', 'the narrow tile\'s short form');
    assert.deepEqual(actsFor(l, reg, i), []);
    assert.equal(family.tileSilent!(reg, i), false, 'the tile says why, it is not «Нет связи»');
  }
  // the dryer's LocalThings entities go silent without power: still the plug's word, not «Нет связи»
  const dark = withStates({ 'switch.bath_dryer_socket': { state: 'off' }, 'binary_sensor.bath_dryer_running': { state: 'unavailable' }, 'sensor.bath_dryer_machine_state': { state: 'unavailable' } });
  assert.equal(lineOf(read(dark, dryer(), CAPTURED), t, 'ru'), 'Розетка выключена');
  assert.equal(lineOf(read(dark, dryer(), CAPTURED), ten, 'en'), 'Socket is off');
});
test('W-11: the sheet asks «Включить розетку … машины?» before it switches the plug on, and sends nothing if it came on meanwhile', () => {
  const src = readFileSync(new URL('../src/appliances/laundry.tsx', import.meta.url), 'utf8');
  assert.match(src, /plugAsk\.\$\{l\.machine\}/);
  assert.match(src, /x\.phase !== 'plugOff' \|\| !x\.plugId\) return; void ui\.run\('plug', \[\['switch', 'turn_on', \{ entity_id: x\.plugId \}\]\]/);
  assert.match(src, /data-laundry-act="plugOn"[^>]*disabled=\{busy\}/, 'not disabled by the machine\'s remote control: the plug is not the machine');
  assert.equal(t('laundry.plugAsk.washer' as never), 'Включить розетку стиральной машины?');
  assert.equal(t('laundry.plugAsk.dryer' as never), 'Включить розетку сушильной машины?');
});

// ---- B-02 ----
test('B-02: the snapshot itself — the dryer says «off» / «idle», its plug 660 W: after 2 min of it, «Сушит · 660 Вт» and «данные Samsung запаздывают»; no buttons', () => {
  forgetPlugs();
  const d = dryer();
  let l = read(live, d, CAPTURED);
  assert.equal(l.phase, 'off', 'the plug changed 8 s before the snapshot: not yet two minutes — the dryer\'s own word («Выключена»)');
  l = read(live, d, CAPTURED + WORK_MS);
  assert.equal(l.phase, 'running'); assert.deepEqual(l.byPlug, { watts: 660 });
  assert.equal(lineOf(l, t, 'ru'), 'Сушит · 660 Вт'); assert.equal(tileOf(l, t, 'ru'), 'Сушит · 660 Вт');
  assert.equal(l.lag, true, 'LocalThings last heard the dryer at 09:40');
  assert.deepEqual(actsFor(l, live, d), [], 'nothing is sent to a machine whose state is a guess');
  assert.equal(l.left, null); assert.equal(l.progress, null);
});
test('B-02: a steady reading is known at once (its value held since it last changed); a washer on a busy plug «Стирает · N Вт»', () => {
  forgetPlugs();
  const w = washer(), reg = withStates({ 'sensor.bath_washer_socket_power': { state: '2035', last_changed: iso(CAPTURED - 5 * 60_000) }, 'event.bath_washer_notification': { state: 'unknown' } }); // LG says «power_off», not «done»
  const l = read(reg, w, CAPTURED);
  assert.equal(l.phase, 'running');
  assert.match(lineOf(l, t, 'ru'), /^Стирает · 2\s035 Вт$/);
});
test('B-02: under 50 W, or over it for less than 2 min, the machine\'s own word stands; its own cycle, pause, error, «done» are never overridden', () => {
  forgetPlugs();
  const d = dryer();
  assert.equal(read(withStates({ 'sensor.bath_dryer_socket_power': { state: '40', last_changed: iso(CAPTURED - 10 * 60_000) } }), d, CAPTURED).phase, 'off');
  forgetPlugs();
  assert.equal(read(withStates({ 'sensor.bath_dryer_socket_power': { state: '660', last_changed: iso(CAPTURED - 60_000) } }), d, CAPTURED).phase, 'off');
  forgetPlugs();
  const own = withStates({ 'sensor.bath_dryer_socket_power': { state: '660', last_changed: iso(CAPTURED - 10 * 60_000) }, 'sensor.bath_dryer_machine_state': { state: 'pause' }, 'sensor.bath_dryer_stage': { state: 'drying' } });
  const l = read(own, d, CAPTURED); assert.equal(l.phase, 'paused'); assert.equal(l.byPlug, undefined);
  // a machine whose cloud does not answer at all, on a plug that draws: the plug's word, not «Нет связи»
  forgetPlugs();
  const silent = read(withStates({ 'sensor.bath_dryer_socket_power': { state: '660', last_changed: iso(CAPTURED - 10 * 60_000) }, 'binary_sensor.bath_dryer_running': { state: 'unavailable' } }), d, CAPTURED);
  assert.equal(silent.phase, 'running'); assert.equal(lineOf(silent, t, 'ru'), 'Сушит · 660 Вт'); assert.equal(silent.lag, true);
  assert.equal(family.tileSilent!(withStates({ 'sensor.bath_dryer_socket_power': { state: '660', last_changed: iso(Date.now() - 10 * 60_000) }, 'binary_sensor.bath_dryer_running': { state: 'unavailable' } }), d), false);
});
test('B-02: after working, < 5 W for 3 min is «Готово» — until the machine itself says something after it', () => {
  forgetPlugs();
  const d = dryer(), t0 = CAPTURED;
  const at = (watts: string, changed: number, now: number, extra: Record<string, Partial<StateRow>> = {}) => read(withStates({ 'sensor.bath_dryer_socket_power': { state: watts, last_changed: iso(changed) }, ...extra }), d, now);
  assert.equal(at('660', t0, t0 + 10 * 60_000).phase, 'running');
  const off = t0 + 40 * 60_000;
  assert.equal(at('1', off, off + 60_000).phase, 'off', 'one minute of rest is not yet the end');
  const done = at('1', off, off + REST_MS);
  assert.equal(done.phase, 'done'); assert.equal(done.doneAt, off); assert.equal(lineOf(done, t, 'ru'), 'Готово');
  assert.deepEqual(actsFor(done, live, d), []);
  // the dryer answers again after the end: its own word stands
  assert.equal(at('1', off, off + REST_MS + 60_000, { 'sensor.bath_dryer_last_response': { state: iso(off + REST_MS) } }).phase, 'off');
  // a plug that rests on a fresh page (it never was seen working) says nothing
  forgetPlugs(); assert.equal(at('1', off, off + REST_MS).phase, 'off');
});
test('B-02: «данные … запаздывают» only when the machine\'s last word is older than 30 min; LG is named LG', () => {
  forgetPlugs();
  const d = dryer(), now = CAPTURED + 10 * 60_000;
  const busy = { 'sensor.bath_dryer_socket_power': { state: '660', last_changed: iso(CAPTURED - 10 * 60_000) } };
  assert.equal(read(withStates({ ...busy, 'sensor.bath_dryer_last_response': { state: iso(now - LAG_MS + 60_000) } }), d, now).lag, false);
  assert.equal(read(withStates({ ...busy, 'sensor.bath_dryer_last_response': { state: iso(now - LAG_MS - 60_000) } }), d, now).lag, true);
  const src = readFileSync(new URL('../src/appliances/laundry.tsx', import.meta.url), 'utf8');
  assert.match(src, /l\.byPlug && l\.lag && <small[^>]*>\{w\(t, 'lag', \{ brand: l\.brand === 'lg' \? 'LG' : 'Samsung' \}\)\}/);
  assert.equal(t('laundry.lag' as never, { brand: 'Samsung' }), 'данные Samsung запаздывают');
});
test('B-02: the memory of a plug starts over on another snapshot (a value that moved while its time did not, a time that went back)', () => {
  forgetPlugs();
  assert.equal(plugWatch('sensor.x', 660, 0, WORK_MS).working, true);
  assert.equal(plugWatch('sensor.x', 2, 0, WORK_MS + REST_MS).done, false, 'same time, other value: not «worked, then rested»');
  forgetPlugs();
  plugWatch('sensor.y', 660, 0, WORK_MS);
  assert.equal(plugWatch('sensor.y', 2, WORK_MS + 1000, WORK_MS + 1000 + REST_MS).done, true);
  assert.equal(plugWatch('sensor.y', 2, WORK_MS + 1000, WORK_MS + 1000 + REST_MS - 20_000).done, true, 'a reader whose clock is a little behind (the sheet\'s) keeps what was seen');
  assert.equal(plugWatch('sensor.y', 2, 500, WORK_MS + 1000 + REST_MS).done, false, 'a reading older than the last one seen: another snapshot');
});

// ---- B-01 ----
test('B-01: the kettle silent because its plug is off — «Розетка выключена» with «Включить розетку» behind a question; no chip on the strip', () => {
  const entities = kettleSpec.detect(live)!.entities as Record<string, string>;
  assert.equal(entities.plug, 'switch.kitchen_kettle_plug');
  assert.equal(live.states['switch.kitchen_kettle_plug'].state, 'off'); assert.equal(live.states['water_heater.kitchen_kettle'].state, 'unavailable');
  const src = readFileSync(new URL('../src/modules/kettle.tsx', import.meta.url), 'utf8'); // a .tsx module: read, not run, under node --test
  // owner 13.12.2026: the plug off is the kettle switched off — no chip on the strip; «Нет связи с чайником» only while its plug is on or silent
  const alert = (reg: Registry) => { const h = reg.states[entities.heater]; return h && h.state === 'unavailable' && !(entities.plug && reg.states[entities.plug]?.state === 'off') ? t('module.kettle.offline' as never) : null; };
  assert.match(src, /alert: \(registry, entities, t\) => \{ const h = entities\.heater \? registry\.states\[entities\.heater\] : undefined; return h && h\.state === 'unavailable' && !\(entities\.plug && registry\.states\[entities\.plug\]\?\.state === 'off'\) \? t\('module\.kettle\.offline' as Key\) : null; \}/, 'the strip: the very rule checked below');
  assert.equal(alert(live), null, 'the snapshot: plug off → no chip');
  assert.equal(alert(withStates({ 'switch.kitchen_kettle_plug': { state: 'unavailable' } })), 'Нет связи с чайником');
  assert.equal(alert(withStates({ 'switch.kitchen_kettle_plug': { state: 'on' } })), 'Нет связи с чайником');
  assert.match(src, /const plugOff = !available && host\.online && !!entities\.plug && st\('plug'\)\?\.state === 'off'/);
  assert.match(src, /k\.plugOff \? kk\(t, 'plugOff'\) : k\.phase === 'off' \? kk\(t, 'offline'\)/, 'the sheet');
  assert.match(src, /const line = k\.plugOff \? kk\(t, 'plugOff'\)/, 'the tile');
  assert.match(src, /if \(!latest\.current\.plugOff \|\| !E\.plug\) return; void ui\.run\('plug', \[\['switch', 'turn_on', \{ entity_id: E\.plug \}\]\]/);
  assert.equal(t('module.kettle.plugAsk' as never), 'Включить розетку чайника?');
  assert.match(src, /k\.plugOff && !ask && <button[^>]*data-kettle-act="plugOn"[^>]*onClick=\{\(\) => setAsk\(true\)\}/, 'the button only opens the question');
  assert.match(src, /k\.plugOff && ask && <div className="at-hu-ask" role="alertdialog"[^>]*><p>\{kk\(t, 'plugAsk'\)\}<\/p>[^]*data-kettle-act="plugYes"[^>]*onClick=\{plugOn\}/);
  assert.doesNotMatch(src, /from '\.\.\/ui\/setup\.tsx'/, 'ui/setup.tsx imports the modules: importing it back leaves the kettle undefined in the module list');
});

// ---- B-07, B-08 ----
const consumers = (room: string, name: string) => readRoom(live, room, name, null, null).consumers;
test('B-07: the UPS\'s plug (43 W) and the boiler\'s plug (84 W), whose power HA files as diagnostic, are in «Кто тянет»; the boiler has no card there', () => {
  const hall = consumers('prikhozhaia', 'Прихожая'), ups = hall.find(c => c.key === live.entities.find(e => e.entity_id === 'sensor.hall_ups_plug_power')!.device_id);
  assert.ok(ups, JSON.stringify(hall)); assert.equal(ups!.power, 43); assert.equal(ups!.name, 'ИБП');
  const kitchen = readRoom(live, 'kukhnia', 'Кухня', null, null), boilerDev = live.entities.find(e => e.entity_id === 'sensor.kitchen_boiler_plug_power')!.device_id!;
  const boiler = kitchen.consumers.find(c => c.key === boilerDev);
  assert.ok(boiler); assert.equal(boiler!.power, 84.1); assert.equal(boiler!.name, 'Котёл'); assert.equal(boiler!.kind, 'boiler');
  assert.ok(![...kitchen.things, ...kitchen.air].some(x => x.key === boilerDev), 'no card, so no button');
  // nothing else of a plug's diagnostics comes in: its «problem» flag and its current are no reading of the room
  const upsThing = readRoom(live, 'prikhozhaia', 'Прихожая', null, null).things.find(x => x.key === ups!.key)!;
  assert.ok(!upsThing.ids.some(i => /_problem$|_current$|_voltage$/.test(i)), upsThing.ids.join());
  assert.deepEqual(upsThing.powerIds, ['sensor.hall_ups_plug_power']);
});
test('B-08: the feeder\'s and the fountain\'s estimates (`sensor.*_power_est`) are not in «Кто тянет»', () => {
  const kitchen = readRoom(live, 'kukhnia', 'Кухня', null, null);
  assert.ok(!kitchen.consumers.some(c => /кормушк|поилк/i.test(c.name)), JSON.stringify(kitchen.consumers));
  assert.ok(![...kitchen.things, ...kitchen.air].some(x => x.powerIds.some(i => /_est$/.test(i))));
});

// ---- owner 13.12.2026: a washer switched off at its body (LG ThinQ makes every entity unavailable) ----
test('LG ThinQ silent while switched off: «Выключена» on a plug that is on and rests, or with no plug; «Розетка выключена» with it off; «Нет связи» only with the plug silent too', () => {
  forgetPlugs();
  const w = washer(), b = w.bindings, silent = Object.fromEntries(Object.entries(b).filter(([r]) => !/^plug/.test(r)).map(([, id]) => [id, { state: 'unavailable' }]));
  const at = (more: Record<string, Partial<StateRow>>) => read(withStates({ ...silent, ...more }), w, CAPTURED);
  let l = at({ 'switch.bath_washer_socket': { state: 'on' }, 'sensor.bath_washer_socket_power': { state: '0' } });
  assert.equal(l.phase, 'off'); assert.equal(l.resting, true); assert.equal(lineOf(l, t, 'ru'), 'Выключена'); assert.deepEqual(actsFor(l, live, w), []);
  assert.equal(family.tileSilent!(withStates({ ...silent, 'switch.bath_washer_socket': { state: 'on' }, 'sensor.bath_washer_socket_power': { state: '0' } }), w), false);
  assert.equal(lineOf(at({ 'switch.bath_washer_socket': { state: 'off' } }), t, 'ru'), 'Розетка выключена');
  l = at({ 'switch.bath_washer_socket': { state: 'unavailable' }, 'sensor.bath_washer_socket_power': { state: 'unavailable' } });
  assert.equal(l.phase, 'unavailable'); assert.equal(lineOf(l, t, 'ru'), 'Нет связи'); assert.equal(l.resting, undefined);
  // no plug at all (no meter bound): «Выключена»
  const bare: ProfileInstance = { ...w, bindings: Object.fromEntries(Object.entries(b).filter(([r]) => !/^plug/.test(r))) };
  assert.equal(lineOf(read(withStates(silent), bare, CAPTURED), t, 'ru'), 'Выключена');
  // the plug draws 5…50 W, or over 50 W for less than 2 min: not «Выключена» (something runs), not yet the plug's word either
  forgetPlugs(); assert.equal(at({ 'switch.bath_washer_socket': { state: 'on' }, 'sensor.bath_washer_socket_power': { state: '20' } }).phase, 'unavailable');
});
test('the resting washer is left out of «без связи» and «Внимание», like the air fryer (ui/app.tsx `resting`)', () => {
  forgetPlugs();
  const w = washer(), silent = Object.fromEntries(Object.entries(w.bindings).filter(([r]) => !/^plug/.test(r)).map(([, id]) => [id, { state: 'unavailable' }]));
  const reg = withStates({ ...silent, 'sensor.bath_washer_socket_power': { state: '0' } });
  const views = [{ profile: LG_WASHER, instance: w }, { profile: SAMSUNG_DRYER, instance: dryer() }];
  assert.deepEqual(laundryResting(reg, views), ['sensor.bath_washer_current_status']);
  assert.deepEqual(laundryResting(withStates({ ...silent, 'switch.bath_washer_socket': { state: 'unavailable' } }), views), [], 'plug silent too: «Нет связи» stays');
  const app = readFileSync(new URL('../src/ui/app.tsx', import.meta.url), 'utf8');
  assert.match(app, /const fryerIds = new Set\(\[fryerMod\?\.entities\.status, kettleRest, \.\.\.laundryResting\(registry, cardViews\)\]/); // + the kettle with its plug off (review, 13.12.2026)
});
test('the Samsung dryer, which stays on the network when off, reads «Выключена» / «Ожидание» / «Готово» as before', () => {
  forgetPlugs();
  const d = dryer(), quiet = { 'sensor.bath_dryer_socket_power': { state: '0', last_changed: iso(CAPTURED - 3_600_000) } };
  assert.equal(lineOf(read(withStates({ ...quiet }), d, CAPTURED), t, 'ru'), 'Выключена', 'the snapshot: its power sensor off');
  assert.equal(lineOf(read(withStates({ ...quiet, 'binary_sensor.bath_dryer_power': { state: 'on' } }), d, CAPTURED), t, 'ru'), 'Ожидание');
  assert.equal(lineOf(read(withStates({ ...quiet, 'sensor.bath_dryer_stage': { state: 'finish' } }), d, CAPTURED), t, 'ru'), 'Готово');
  assert.equal(read(withStates({ ...quiet }), d, CAPTURED).resting, undefined, 'its own word, not a guess');
});
