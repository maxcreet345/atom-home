// Water and gas after the audit of 12.12.2026 (stage 2): the water kept shut after a leak or by hand, the question before opening it names the
// valve and the leak, a valve right after HA's restart, a sensor gone quiet with its last reading, the gas sensor's fault, the journal of
// 09.12.2026 and the boiler's error code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSecurity, secTone, waterShut, forgetWet, restartAt } from '../src/model/security.ts';
import { sentence, valveOpenAsk, waterShutText, hazardWord, shellAlarm } from '../src/model/security-words.ts';
import { houseStatus } from '../src/model/house-status.ts';
import { confirmWords } from '../src/ui/shell-logic.ts';
import { readWaterEvents } from '../src/model/water-log.ts';
import { readHeating } from '../src/model/heating.ts';
import { translator } from '../src/i18n/index.ts';
import { setHouseZone } from '../src/runtime/zone.ts';
import type { Registry } from '../src/model/registry.ts';
import type { Action } from '../src/runtime/actions.ts';

setHouseZone('Europe/Chisinau');
const t = translator('ru'), en = translator('en'), ro = translator('ro');
const NOW = Date.parse('2026-12-09T20:00:00Z'); // 22:00 in Chișinău
Date.now = () => NOW; // the panel's «today» is the evening of 09.12 in these tests
const at = (hhmm: string) => Date.parse(`2026-12-09T${hhmm}:00+02:00`);
type Row = { id: string; area: string; state: string; attrs?: Record<string, unknown>; dev?: string; platform?: string; changed?: number };
function house(rows: Row[], extra: Record<string, number> = {}): Registry {
  const base: Row[] = [
    { id: 'alarm_control_panel.alarmo', area: 'hall', state: 'disarmed', attrs: { bypassed_sensors: [] }, platform: 'alarmo' },
    { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: 'off', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' } },
    { id: 'binary_sensor.kitchen_gas', area: 'kitchen', state: 'off', attrs: { device_class: 'gas', friendly_name: 'Кухня · Датчик газа (Tuya TS0601) Утечка газа' }, dev: 'gasdev' },
    { id: 'binary_sensor.kitchen_gas_fault', area: 'kitchen', state: 'off', dev: 'gasdev' },
    { id: 'valve.bath_water_valve', area: 'bath', state: 'open', attrs: { friendly_name: 'Кран' }, dev: 'bathv', platform: 'switch_as_x' },
    { id: 'switch.bath_water_valve', area: 'bath', state: 'on', dev: 'bathv' },
    { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'open', attrs: { friendly_name: 'Кран' }, dev: 'kitv', platform: 'switch_as_x' },
    { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'on', dev: 'kitv' },
  ];
  const byId = new Map(base.map(r => [r.id, r])); for (const r of rows) byId.set(r.id, { ...byId.get(r.id), ...r } as Row);
  // filler: an ordinary house's states, changed long ago (a restart is the crowd of one moment)
  const all = [...byId.values()];
  for (let i = 0; i < 40; i++) all.push({ id: `sensor.filler_${i}`, area: 'hall', state: '1', changed: extra.filler ?? NOW - (i + 1) * 3600_000 });
  return {
    areas: [['hall', 'Прихожая'], ['kitchen', 'Кухня'], ['bath', 'Ванная']].map(([area_id, name]) => ({ area_id, name })),
    devices: [{ id: 'bathv', name: 'Ванная · Кран воды', area_id: 'bath' }, { id: 'kitv', name: 'Кухня · Кран горячей воды', area_id: 'kitchen' }, { id: 'gasdev', name: 'Кухня · Датчик газа', area_id: 'kitchen' }],
    entities: all.map(r => ({ entity_id: r.id, device_id: r.dev ?? null, area_id: r.area, name: null, original_name: null, platform: r.platform ?? 'mqtt', entity_category: null, disabled_by: null, hidden_by: null })),
    states: Object.fromEntries(all.map(r => [r.id, { state: r.state, attributes: { ...(r.attrs ?? {}) }, last_changed: new Date(r.changed ?? NOW - 3 * 3600_000).toISOString(), last_updated: '' }])),
  } as unknown as Registry;
}
const leakAuto = (when: number): Row => ({ id: 'automation.bezopasnost_protechka', area: 'hall', state: 'on', attrs: { id: 'security_leak', last_triggered: new Date(when).toISOString() } });
const afterLeak = () => house([leakAuto(at('21:22')),
  { id: 'valve.bath_water_valve', area: 'bath', state: 'closed', changed: at('21:22') + 1000 }, { id: 'switch.bath_water_valve', area: 'bath', state: 'off', dev: 'bathv', changed: at('21:22') + 1000 },
  { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed', changed: at('21:22') + 1000 }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv', changed: at('21:22') + 1000 },
  { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: 'off', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' }, changed: at('21:28') + 58000 }]);

test('W-01: dry after the leak of 09.12 — Home says the water is shut, when and where; the tile is amber, not «Снято»', () => {
  forgetWet();
  const s = readSecurity(afterLeak(), undefined, NOW)!;
  assert.deepEqual(s.leak, { at: at('21:22'), place: 'Кухня, раковина' });
  assert.equal(waterShutText(s, t), 'Вода перекрыта после протечки в 21:22 · Кухня, раковина');
  assert.equal(sentence(s, t, 1, false), 'Вода перекрыта после протечки в 21:22 · Кухня, раковина');
  assert.equal(secTone(s), 'warn');
  const st = houseStatus({ online: true, security: s, heating: null, vacuum: null, devices: [], nameOf: () => '', roomName: () => '' }, t);
  const item = st.items.find(i => i.kind === 'waterShut')!;
  assert.equal(item.text, 'Вода перекрыта после протечки в 21:22 · Кухня, раковина');
  assert.deepEqual(item.place, { section: 'security', filter: 'sensors' });
  assert.equal(item.tone, 'warn');
  for (const tr of [en, ro]) assert.ok(!/sec\./.test(waterShutText(s, tr)!));
});

test('answer 3: a valve closed by hand is a line too, without a word about a leak; «Отпуск» keeps it off Home', () => {
  forgetWet();
  const r = house([{ id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed', changed: at('14:05') }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv' }]);
  const s = readSecurity(r, undefined, NOW)!;
  assert.equal(s.leak, null);
  assert.equal(waterShutText(s, t), 'Кран горячей воды (Кухня) закрыт с 14:05');
  const vac = readSecurity(house([{ id: 'alarm_control_panel.alarmo', area: 'hall', state: 'armed_vacation', platform: 'alarmo' }, { id: 'valve.bath_water_valve', area: 'bath', state: 'closed' }, { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed' }]), undefined, NOW)!;
  assert.equal(waterShut(vac).length, 0); assert.equal(waterShutText(vac, t), null);
});

test('W-03 / W-02: opening the kitchen valve names the kitchen valve; dry after a leak the question says when and where and asks to look', () => {
  forgetWet();
  const wet = readSecurity(house([{ id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: 'on', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' } },
    { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed' }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv' }]), undefined, NOW)!;
  const open: Action = { id: 'open', label: 'action.open', kind: 'button', domain: 'valve', service: 'open_valve', entityId: 'valve.kitchen_hot_water_valve', confirm: true, risk: 'water' };
  const w = confirmWords(open, 'Кран горячей воды', t, wet);
  assert.match(w.text, /кран горячей воды \(Кухня\)/); assert.doesNotMatch(w.text, /Ванн/); assert.equal(w.leak, true);
  const dry = readSecurity(afterLeak(), undefined, NOW)!;
  const ask = valveOpenAsk(dry, t, dry.valves.find(v => v.id === 'valve.kitchen_hot_water_valve')!);
  assert.equal(ask.text, 'Протечка была в 21:22 (Кухня, раковина). Проверьте, что там сухо. Открыть кран горячей воды (Кухня)? Вода пойдёт сразу.');
  assert.equal(ask.leak, true);
});

test('W-07 / W-14: right after a restart a valve that says «closed» while its switch is «unknown» is «уточняется», never shut; restart times are not said', () => {
  forgetWet();
  const boot = NOW - 30_000;
  const r = house([{ id: 'valve.bath_water_valve', area: 'bath', state: 'closed', changed: boot }, { id: 'switch.bath_water_valve', area: 'bath', state: 'unknown', dev: 'bathv', changed: boot },
    { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'open', changed: boot }], { filler: boot });
  assert.ok(Math.abs((restartAt(r.states) ?? 0) - boot) < 1000);
  const s = readSecurity(r, undefined, NOW)!;
  assert.equal(s.valves.find(v => v.id === 'valve.bath_water_valve')!.state, 'checking');
  assert.equal(waterShutText(s, t), null);
  assert.equal(s.valves.find(v => v.id === 'valve.kitchen_hot_water_valve')!.since, null);
  for (const tr of [t, en, ro]) assert.ok(!/sec\./.test(tr('sec.valveChecking' as never)));
});

test('W-09: a leak sensor that falls silent while wet keeps the alarm as its last reading; a real «сухо» clears it; gas by the house\'s helper', () => {
  forgetWet();
  const wetRow = { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' } };
  readSecurity(house([{ ...wetRow, state: 'on', changed: at('21:22') }]), undefined, NOW);
  const quiet = readSecurity(house([{ ...wetRow, state: 'unavailable' }]), undefined, NOW)!;
  const h = quiet.hazards.find(x => x.kind === 'leak')!;
  assert.equal(h.alarm, true); assert.equal(h.stale, true); assert.equal(h.since, at('21:22'));
  assert.equal(hazardWord(h, t), 'не отвечает · последнее — мокро!');
  assert.ok(shellAlarm(quiet, t, 1, false)); assert.match(sentence(quiet, t, 1, false), /последнее показание — авария/);
  readSecurity(house([{ ...wetRow, state: 'off' }]), undefined, NOW);
  assert.equal(readSecurity(house([{ ...wetRow, state: 'unavailable' }]), undefined, NOW)!.hazards.find(x => x.kind === 'leak')!.alarm, null);
  forgetWet();
  const gas = readSecurity(house([{ id: 'binary_sensor.kitchen_gas', area: 'kitchen', state: 'unknown', attrs: { device_class: 'gas', friendly_name: 'Кухня · Датчик газа' }, dev: 'gasdev' },
    { id: 'input_boolean.security_gas_alarm_active', area: 'hall', state: 'on' }]), undefined, NOW)!;
  assert.equal(gas.hazards.find(x => x.kind === 'gas')!.alarm, true);
});

test('G-02: a gas sensor reporting a fault is amber on the card and an item on Home', () => {
  forgetWet();
  const s = readSecurity(house([{ id: 'binary_sensor.kitchen_gas_fault', area: 'kitchen', state: 'on', dev: 'gasdev' }]), undefined, NOW)!;
  const g = s.hazards.find(x => x.kind === 'gas')!;
  assert.equal(g.fault, true); assert.equal(hazardWord(g, t), 'неисправен — кухня без защиты'); assert.equal(secTone(s), 'warn');
  const st = houseStatus({ online: true, security: s, heating: null, vacuum: null, devices: [], nameOf: () => '', roomName: () => '' }, t);
  assert.equal(st.items.find(i => i.kind === 'gasFault')?.text, 'Датчик газа неисправен · Кухня');
});

test('W-13: the journal of 09.12 — five flaps are one leak line, dry again, the valves shut by the automation, opened by Ararat and by hand; a restart is not an event', () => {
  const s = (hhmmss: string) => Date.parse(`2026-12-09T${hhmmss}+02:00`) / 1000;
  const rows = [
    ...['21:22:06', '21:22:07', '21:22:07.6', '21:22:08.3', '21:22:09'].flatMap((x, i) => [{ when: s(x.length === 8 ? x : x), entity_id: 'binary_sensor.k', state: 'on' }, ...(i < 4 ? [{ when: s(x.length === 8 ? x : x) + 0.3, entity_id: 'binary_sensor.k', state: 'off' }] : [])]),
    { when: s('21:28:58'), entity_id: 'binary_sensor.k', state: 'off' },
    { when: s('21:22:07'), entity_id: 'valve.b', state: 'closed', context_domain: 'automation' },
    { when: s('21:59:54'), entity_id: 'valve.b', state: 'open', context_user_id: 'u1' },
    { when: s('21:22:07'), entity_id: 'valve.k', state: 'closed', context_domain: 'automation' },
    { when: s('22:00:01'), entity_id: 'valve.k', state: 'open' },
    { when: s('22:12:21'), entity_id: 'valve.b', state: 'unavailable' }, { when: s('22:12:22'), entity_id: 'valve.b', state: 'closed' }, { when: s('22:13:14'), entity_id: 'valve.b', state: 'open' },
  ];
  const ev = readWaterEvents(rows, [{ id: 'binary_sensor.k', what: 'Кухня, раковина', gas: false }], [{ id: 'valve.b', what: 'Кран воды · Ванная' }, { id: 'valve.k', what: 'Кран горячей воды · Кухня' }], [{ user: 'u1', name: 'Арарат' }]);
  const leak = ev.filter(e => e.kind === 'leak');
  assert.equal(leak.length, 1); assert.equal(leak[0].flaps?.n, 5);
  assert.equal(ev.filter(e => e.kind === 'dry').length, 1);
  assert.deepEqual(ev.filter(e => e.kind === 'opened').map(e => e.by), ['hand', 'Арарат']);
  assert.equal(ev.filter(e => e.kind === 'closed').length, 2);
});

test('H-02: the boiler\'s error code is read over a live bus; the raw pressure under 0.6 bar is low even when the helper says otherwise', () => {
  const r = house([{ id: 'binary_sensor.kitchen_boiler_ebus_signal', area: 'kitchen', state: 'on' }, { id: 'sensor.kitchen_boiler_error_1', area: 'kitchen', state: '28' },
    { id: 'sensor.kitchen_boiler_pressure', area: 'kitchen', state: '0.06' }, { id: 'binary_sensor.kitchen_boiler_pressure_low', area: 'kitchen', state: 'off' },
    { id: 'input_select.heating_mode', area: 'hall', state: 'Авто' }, { id: 'climate.kitchen_trv', area: 'kitchen', state: 'heat', attrs: { current_temperature: 19, temperature: 20 } }]);
  const h = readHeating(r)!;
  assert.ok(h, 'the heating model reads this house');
  assert.equal(h.boiler.error, '28'); assert.equal(h.boiler.pressureLow, true);
  const st = houseStatus({ online: true, security: null, heating: null, vacuum: null, devices: [], nameOf: () => '', roomName: () => '', boilerError: h.boiler.error }, t);
  assert.equal(st.items.find(i => i.kind === 'boilerError')?.text, 'Котёл остановился: ошибка F.28');
  for (const tr of [t, en, ro]) assert.ok(!/fx\./.test(tr('fx.boiler.e28' as never)));
});

test('review: a valve closed by hand hours after a leak is not blamed on it; one closed days ago gets its date', () => {
  forgetWet();
  const s = readSecurity(house([leakAuto(at('09:00')), { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed', changed: at('18:00') }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv' }]), undefined, NOW)!;
  assert.equal(waterShutText(s, t), 'Кран горячей воды (Кухня) закрыт с 18:00');
  const old = readSecurity(house([{ id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'closed', changed: NOW - 3 * 864e5 }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv' }]), undefined, NOW)!;
  assert.match(waterShutText(old, t)!, /закрыт с 06\.12 \d\d:\d\d$/);
});

test('review: a child-lock switch in «unknown» does not make a shut valve «уточняется»; the place is not guessed between two sensors', () => {
  forgetWet();
  const r = house([{ id: 'valve.bath_water_valve', area: 'bath', state: 'closed', changed: at('21:00') }, { id: 'switch.bath_water_valve', area: 'bath', state: 'off', dev: 'bathv' },
    { id: 'switch.bath_water_valve_child_lock', area: 'bath', state: 'unknown', dev: 'bathv' }]);
  assert.equal(readSecurity(r, undefined, NOW)!.valves.find(v => v.id === 'valve.bath_water_valve')!.state, 'closed');
  const two = readSecurity(house([leakAuto(at('21:22')),
    { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: 'off', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' }, changed: at('21:30') },
    { id: 'binary_sensor.bath_leak_water_leak', area: 'bath', state: 'off', attrs: { device_class: 'moisture', friendly_name: 'Ванная · Датчик протечки (пол) Влага' }, changed: at('21:50') }]), undefined, NOW)!;
  assert.equal(two.leak?.place, null);
});

test('review: a wet sensor silent for more than 12 hours lets the alarm go; smoke is not called «утечка»', () => {
  forgetWet();
  const row = { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' } };
  readSecurity(house([{ ...row, state: 'on', changed: NOW - 14 * 36e5 }]), undefined, NOW);
  // wet 14 h ago, silent for one minute only: the 12 hours are counted from the silence, the alarm stands (review of 22.12.2026)
  assert.equal(readSecurity(house([{ ...row, state: 'unavailable', changed: NOW - 6e4 }]), undefined, NOW)!.hazards.find(h => h.kind === 'leak')!.alarm, true);
  assert.equal(readSecurity(house([{ ...row, state: 'unavailable', changed: NOW - 13 * 36e5 }]), undefined, NOW)!.hazards.find(h => h.kind === 'leak')!.alarm, null);
  assert.equal(hazardWord({ stale: true, what: 'smoke', kind: 'gas' } as never, t), 'не отвечает · последнее — тревога!');
});

test('review: a restart that straddles a ten-second mark is still found', () => {
  const S: Record<string, { state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }> = {};
  const boot = Date.parse('2026-12-09T20:00:05Z');
  for (let i = 0; i < 30; i++) S[`sensor.r${i}`] = { state: '1', attributes: {}, last_changed: new Date(boot + i * 300).toISOString(), last_updated: '' };
  for (let i = 0; i < 48; i++) S[`sensor.o${i}`] = { state: '1', attributes: {}, last_changed: new Date(boot - (i + 1) * 3600_000).toISOString(), last_updated: '' };
  assert.equal(restartAt(S as never), boot);
});

test('review: the journal keeps «стало сухо» across «unavailable», and one leak through a restart is one line', () => {
  const k = (when: number, state: string) => ({ when, entity_id: 'binary_sensor.k', state });
  const one = readWaterEvents([k(100, 'on'), k(200, 'unavailable'), k(300, 'off')], [{ id: 'binary_sensor.k', what: 'Кухня', gas: false }], [], []);
  assert.deepEqual(one.map(e => e.kind).sort(), ['dry', 'leak']);
  const two = readWaterEvents([k(100, 'on'), k(200, 'unavailable'), k(260, 'on'), k(400, 'off')], [{ id: 'binary_sensor.k', what: 'Кухня', gas: false }], [], []);
  assert.equal(two.filter(e => e.kind === 'leak').length, 1);
});
