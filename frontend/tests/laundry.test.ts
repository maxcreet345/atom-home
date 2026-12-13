// The laundry family (src/appliances/laundry.*) on the Criuleni snapshot of 21.11.2026: the LG washer (LG ThinQ) and the Samsung DV8400D
// dryer (LocalThings, plus its SmartThings cloud copy). Found by model, fields filled by suffix, the cloud copy never a second dryer, the
// tile's line in every state, the commands each action is, and nothing offered that the machine would refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Registry, StateRow } from '../src/model/registry.ts';
import { devicesFor, suggestBindings, candidates, instanceClaims, instanceView, foundHere, type ProfileInstance } from '../src/model/card-catalog.ts';
import { family, LG_WASHER, SAMSUNG_DRYER, readLaundry, lineOf, tileOf, phaseWord, alertText, callFor, actsFor, minutesText, cycleName, DRYER_CYCLES, DONE_KEEP_MS } from '../src/appliances/laundry.profiles.ts';
import { translator } from '../src/i18n/index.ts';
import { words_laundry } from '../src/i18n/words-laundry.ts';
import { wordsC4Laundry } from '../src/i18n/words-c4-laundry.ts';

const live: Registry = JSON.parse(readFileSync(new URL('../../private/fixtures/criuleni-registry-live-20261121.json', import.meta.url), 'utf8'));
const t = translator('ru'), tro = translator('ro'), ten = translator('en');
const NOW = Date.parse('2026-11-21T12:30:00Z');
const washerDev = () => devicesFor(live, LG_WASHER)[0], dryerDev = () => devicesFor(live, SAMSUNG_DRYER)[0];
const washerInst = (): ProfileInstance => ({ profileId: LG_WASHER.id, profileVersion: '1.0.0', deviceId: washerDev().id, bindings: suggestBindings(live, LG_WASHER, washerDev().id), placement: ['home', 'room'] });
const dryerInst = (): ProfileInstance => ({ profileId: SAMSUNG_DRYER.id, profileVersion: '1.0.0', deviceId: dryerDev().id, bindings: suggestBindings(live, SAMSUNG_DRYER, dryerDev().id), placement: ['home', 'room'] });
/** the snapshot with some states (and attributes) changed */
function withStates(over: Record<string, Partial<StateRow> & { state?: string }>, base: Registry = live): Registry {
  const reg = structuredClone(base);
  for (const [id, s] of Object.entries(over)) reg.states[id] = { ...reg.states[id], ...s, attributes: { ...(reg.states[id]?.attributes ?? {}), ...(s.attributes ?? {}) } } as StateRow;
  return reg;
}
const iso = (ms: number) => new Date(ms).toISOString();
const line = (reg: Registry, inst: ProfileInstance, now = NOW) => lineOf(readLaundry(reg, inst, t, now)!, t, 'ru');

test('each machine is found once by its model; the SmartThings copy of the dryer is never a second dryer', () => {
  assert.equal(devicesFor(live, LG_WASHER).length, 1);
  const dryers = devicesFor(live, SAMSUNG_DRYER);
  assert.equal(dryers.length, 1, JSON.stringify(dryers));
  assert.match(dryers[0].name, /Samsung DV8400D/);
  assert.ok(foundHere(live, LG_WASHER) && foundHere(live, SAMSUNG_DRYER));
  assert.ok(family.profiles.every(p => p.renderer === 'appliance' && p.card === 'laundry' && p.category === 'laundry'));
});
test('the washer\'s fields are filled from its own entities by their suffixes', () => {
  const b = washerInst().bindings;
  for (const [role, suffix] of Object.entries({ status: '_current_status', endsAt: '_remaining_time', total: '_total_time', remote: '_remote_start', operation: '_operation', error: '_error', notify: '_notification', delayEnd: '_delayed_end', delayEndAt: '_delayed_end', cycles: '_cycles' }))
    assert.ok(b[role]?.endsWith(suffix), `${role}: ${b[role]}`);
  assert.equal(b.delayEnd.split('.')[0], 'number'); assert.equal(b.delayEndAt.split('.')[0], 'sensor');
  assert.equal(b.plugPower, 'sensor.bath_washer_socket_power', 'the socket named after the washer is its own (1.36.1); any other is the installer\'s choice');
});
test('the dryer\'s fields are filled, the diagnostic alarm code included; the template switch is not taken, the cloud copy is never one of the dryer\'s own entities', () => {
  const b = dryerInst().bindings;
  for (const role of ['running', 'machine', 'stage', 'progress', 'left', 'finishAt', 'alarm', 'remote', 'childLock', 'power', 'cycle', 'dryLevel', 'dryTime', 'delay', 'finishBy', 'start', 'pause', 'stop', 'wrinkle', 'wrinkleActive', 'damp', 'drumClean', 'light', 'buzzer', 'finishSound', 'energy'])
    assert.ok(b[role], `${role} is bound`);
  assert.ok(b.alarm.endsWith('_alarm_code'));
  assert.ok(b.wrinkle.startsWith('switch.') && b.wrinkleActive.startsWith('binary_sensor.'));
  assert.ok(!Object.values(b).includes('switch.bath_dryer_run'));
  const own = new Set(live.entities.filter(e => e.device_id === dryerDev().id).map(e => e.entity_id));
  assert.ok(!b.cloud || !own.has(b.cloud), 'the sibling field never holds the dryer\'s own entity');
  // the installer may pick the cloud copy: it is offered (same room)
  const cloud = candidates(live, SAMSUNG_DRYER.roles.find(r => r.id === 'cloud')!, { deviceId: dryerDev().id, areaId: 'vannaia' });
  assert.ok(cloud.some(c => /smartthings/.test(c.id)));
});
test('a card claims its machine, and the cloud copy it is bound to; the plug readings stay on the plug', () => {
  const cloudId = live.entities.find(e => /smartthings.*progress$/.test(e.entity_id))!.entity_id;
  const d = dryerInst(); d.bindings.cloud = cloudId; d.bindings.plugPower = 'sensor.bath_dryer_socket_power';
  const claims = instanceClaims(live, { a: washerInst(), b: d });
  for (const id of ['sensor.bath_washer_current_status', 'switch.bath_washer_power', 'sensor.bath_dryer_stage', 'switch.bath_dryer_run', cloudId]) assert.ok(claims.has(id), id);
  assert.ok(!claims.has('sensor.bath_dryer_socket_power'), 'the plug\'s readings stay on its tile and in «Энергия»');
  assert.ok(!claims.has('switch.bath_dryer_socket'), 'the plug stays a plug');
});
test('the snapshot: the washer runs (status «running», though its «Питание» switch says off), the dryer is off, Smart Control off, child lock off', () => {
  const w = readLaundry(live, washerInst(), t, NOW)!;
  assert.equal(w.phase, 'running'); assert.equal(w.step, 'wash');
  assert.equal(w.left, 47); // ends 13:16:20Z, now 12:30
  assert.equal(w.total, 82); assert.ok(w.progress! > 0.4 && w.progress! < 0.45);
  assert.equal(line(live, washerInst()), 'Стирка · осталось 47 мин');
  const d = readLaundry(live, dryerInst(), t, NOW)!;
  assert.equal(d.machine, 'dryer'); assert.equal(d.phase, 'off'); assert.equal(d.remote, false);
  assert.equal(d.childLock, false, 'LocalThings: on = unlocked (HA lock class)');
  assert.equal(d.program, 'Эко хлопок'); assert.equal(d.left, null, 'an idle dryer\'s «remaining» is the program\'s length, not a countdown'); assert.equal(d.total, 270);
});
test('the washer\'s tile line in every state', () => {
  const w = washerInst(), b = w.bindings, end = iso(NOW + 42 * 60_000);
  // c4-laundry (B-02): the snapshot's plug draws 2 035 W (it was washing); a machine that says «Ожидание» / «Выключена» on a busy plug is now said by the plug — here the plug rests
  const at = (status: string, more: Record<string, Partial<StateRow>> = {}) => line(withStates({ [b.status]: { state: status, last_changed: iso(NOW - 60_000) }, [b.endsAt]: { state: end }, [b.plugPower]: { state: '2' }, ...more }), w);
  assert.equal(at('running'), 'Стирка · осталось 42 мин');
  assert.equal(at('rinsing'), 'Полоскание · осталось 42 мин');
  assert.equal(at('spinning'), 'Отжим · осталось 42 мин');
  assert.equal(at('pause'), 'Пауза · осталось 42 мин');
  assert.equal(at('rinse_hold'), 'Пауза после полоскания');
  assert.equal(at('running', { [b.endsAt]: { state: iso(NOW + 82 * 60_000) } }), 'Стирка · осталось 1 ч 22 мин');
  assert.equal(at('running', { [b.endsAt]: { state: iso(NOW - 5 * 60_000) } }), 'Стирка · почти готово', 'never negative: the end passed, it still runs');
  assert.equal(at('end'), 'Готово');
  assert.equal(at('initial'), 'Ожидание');
  assert.equal(at('power_off', { [b.notify]: { state: 'unknown' } }), 'Выключена');
  assert.equal(at('error', { [b.error]: { state: iso(NOW), attributes: { event_type: 'water_drain_error' } } }), 'Ошибка: вода не сливается');
  assert.equal(at('error', { [b.error]: { state: 'unknown', attributes: { event_type: null } } }), 'Ошибка: машина сообщила об ошибке');
  assert.equal(at('reserved', { [b.delayEndAt]: { state: '2026-11-21T18:30:00Z' } }).startsWith('Отложено · закончит в'), true);
  // owner 13.12.2026: LG ThinQ goes silent while the washer is switched off — «Нет связи» only when its plug does not answer either
  assert.equal(at('unavailable', { [b.plug]: { state: 'unavailable' } }), 'Нет связи', 'said by the card itself (audit 22.11.2026, H-3)');
  assert.equal(at('unavailable'), 'Выключена', 'silent on a resting plug: switched off at its body');
  // the generic tile of a primary that is not there: the instance's own device is unavailable
  const v = instanceView(withStates({ [b.status]: { state: 'unavailable' } }), 'x', w)!; assert.equal(v.device.available, false);
});
test('«Готово» stays after the LG washer switched itself off — until it is switched on again or 12 hours pass', () => {
  const w = washerInst(), b = w.bindings, doneAt = NOW - 20 * 60_000;
  const off = (now: number, changed = NOW - 15 * 60_000) => line(withStates({ [b.status]: { state: 'power_off', last_changed: iso(changed) }, [b.notify]: { state: iso(doneAt), attributes: { event_type: 'washing_is_complete' } }, [b.plugPower]: { state: '2' } /* c4-laundry (B-02): the plug rests */ }), w, now);
  assert.equal(off(NOW), 'Готово');
  assert.equal(off(doneAt + DONE_KEEP_MS + 1), 'Выключена');
  // switched on again after it finished: someone is at the machine
  assert.equal(line(withStates({ [b.status]: { state: 'initial', last_changed: iso(NOW - 60_000) }, [b.notify]: { state: iso(doneAt), attributes: { event_type: 'washing_is_complete' } }, [b.plugPower]: { state: '2' } }), w), 'Ожидание');
  // an old «complete» before another run does not make a later power-off «done»
  assert.equal(off(NOW, doneAt + 3 * 3_600_000), 'Готово', 'went off after the note: still that wash');
  assert.equal(line(withStates({ [b.status]: { state: 'power_off', last_changed: iso(NOW) }, [b.notify]: { state: iso(NOW - 5 * 3_600_000), attributes: { event_type: 'error_during_washing' } }, [b.plugPower]: { state: '2' } }), w), 'Выключена');
});
test('the dryer\'s tile line in every state', () => {
  const d = dryerInst(), b = d.bindings, fin = iso(NOW + 42 * 60_000);
  const at = (machine: string, stage: string, more: Record<string, Partial<StateRow>> = {}) => line(withStates({ [b.machine]: { state: machine }, [b.stage]: { state: stage }, [b.finishAt]: { state: fin }, [b.running]: { state: machine === 'active' ? 'on' : 'off' }, [b.power]: { state: 'on' }, ...more }), d);
  assert.equal(at('active', 'drying'), 'Сушка · осталось 42 мин');
  assert.equal(at('active', 'cooling'), 'Охлаждение · осталось 42 мин');
  assert.equal(at('active', 'weightsensing'), 'Взвешивание · осталось 42 мин');
  assert.equal(at('active', 'drying', { [b.finishAt]: { state: 'unknown' }, [b.left]: { state: '95' } }), 'Сушка · осталось 1 ч 35 мин');
  assert.equal(at('pause', 'drying'), 'Пауза · осталось 42 мин');
  assert.equal(at('idle', 'finish'), 'Готово');
  assert.equal(at('idle', 'idle', { [b.wrinkleActive]: { state: 'on' } }), 'Готово · защита от сминания');
  assert.equal(at('idle', 'idle'), 'Ожидание');
  assert.equal(at('idle', 'idle', { [b.power]: { state: 'off' } }), 'Выключена');
  // LocalThings: the board's active codes joined with «, », «none» when clear; only an error code makes the state an error
  assert.equal(at('idle', 'idle', { [b.alarm]: { state: 'ErrorCode_dE' } }), 'Ошибка: код dE');
  assert.equal(at('active', 'drying', { [b.alarm]: { state: 'FilterAlarm' } }), 'Сушка · осталось 42 мин', 'a notice is not an error');
  assert.deepEqual(readLaundry(withStates({ [b.alarm]: { state: 'FilterAlarm, DoorA_Opened' } }), d, t, NOW)!.alerts, ['FilterAlarm', 'DoorA_Opened']);
  assert.equal(alertText('FilterAlarm', t), 'Почистите фильтр ворса');
  assert.equal(at('active', 'delaywash', { [b.running]: { state: 'off' } }).startsWith('Отложено · закончит в'), true);
  // owner 13.12.2026: silent on a plug that answers and rests is «Выключена»; «Нет связи» when the plug does not answer either
  const noPlug = { [b.plug]: { state: 'unavailable' } };
  assert.equal(line(withStates({ [b.running]: { state: 'unavailable' }, ...noPlug }), d), 'Нет связи');
  assert.equal(line(withStates({ [b.running]: { state: 'unavailable' } }), d), 'Выключена');
  // the state sensor silent while the «running» flag still reads «off», and a machine that says «unknown»: «Нет связи», never «Ожидание»
  if (b.machine) assert.equal(line(withStates({ [b.machine]: { state: 'unavailable' }, ...noPlug }), d), 'Нет связи');
  assert.equal(line(withStates({ [b.running]: { state: 'unknown' }, ...noPlug }), d), 'Нет связи');
});
test('start, pause and stop are the machine\'s own controls; only what the machine has is offered; nothing while remote control is off', () => {
  const w = washerInst(), d = dryerInst();
  assert.deepEqual(callFor(live, w, 'start'), ['select', 'select_option', { entity_id: w.bindings.operation, option: 'start' }]);
  assert.deepEqual(callFor(live, w, 'pause'), ['select', 'select_option', { entity_id: w.bindings.operation, option: 'stop' }]);
  assert.deepEqual(callFor(live, w, 'powerOff'), ['select', 'select_option', { entity_id: w.bindings.operation, option: 'power_off' }]);
  assert.equal(callFor(withStates({ [w.bindings.operation]: { attributes: { options: ['wake_up'] } } }), w, 'start'), null, 'an option the machine does not list is never sent');
  assert.deepEqual(callFor(live, d, 'start'), ['button', 'press', { entity_id: d.bindings.start }]);
  assert.deepEqual(callFor(live, d, 'resume'), ['button', 'press', { entity_id: d.bindings.start }]);
  assert.deepEqual(callFor(live, d, 'pause'), ['button', 'press', { entity_id: d.bindings.pause }]);
  assert.deepEqual(callFor(live, d, 'stop'), ['button', 'press', { entity_id: d.bindings.stop }]);
  // what each state offers
  const wl = readLaundry(live, w, t, NOW)!; assert.deepEqual(actsFor(wl, live, w), ['pause']);
  const run = withStates({ [d.bindings.machine]: { state: 'active' }, [d.bindings.running]: { state: 'on' }, [d.bindings.stage]: { state: 'drying' } });
  assert.deepEqual(actsFor(readLaundry(run, d, t, NOW)!, run, d), ['pause', 'stop']);
  const paused = withStates({ [d.bindings.machine]: { state: 'pause' } });
  assert.deepEqual(actsFor(readLaundry(paused, d, t, NOW)!, paused, d), ['resume', 'stop']);
  const idle = withStates({ [d.bindings.power]: { state: 'on' } });
  assert.deepEqual(actsFor(readLaundry(idle, d, t, NOW)!, idle, d), ['start']);
  assert.deepEqual(actsFor(readLaundry(live, d, t, NOW)!, live, d), [], 'a dryer that is off is started at the machine');
});
test('words: every program has a name in three languages; an unknown code is said as a code; durations', () => {
  for (const code of ['51', '53', '23', '17', '18', '19', '1d', '1b', '1c', '21', '1a', '1e', '22', '20', '27', '25', '24', '4e', '4c']) {
    assert.ok(DRYER_CYCLES[code], code);
    for (const tr of [t, tro, ten]) assert.ok(!/laundry\./.test(cycleName(code, tr)!), code);
  }
  assert.equal(cycleName('7f', t), 'Программа 7f');
  assert.equal(minutesText(42, t), '42 мин'); assert.equal(minutesText(60, t), '1 ч'); assert.equal(minutesText(95, t), '1 ч 35 мин');
  assert.deepEqual(Object.keys(words_laundry.ro).sort(), Object.keys(words_laundry.ru).sort());
  assert.deepEqual(Object.keys(words_laundry.en).sort(), Object.keys(words_laundry.ru).sort());
  for (const p of family.profiles) for (const k of [p.titleKey, p.descKey, p.kindKey!, ...p.roles.map(r => r.labelKey)]) assert.ok(k in words_laundry.ru || k in wordsC4Laundry.ru /* c4-laundry: the plug's switch and the dryer's last answer */, k);
  assert.equal(lineOf(readLaundry(live, washerInst(), tro, NOW)!, tro, 'ro'), 'Spălare · au rămas 47 min');
});
test('the card is called by its machine («Сушильная машина»), not by its anchor entity («Сушилка · Работает»); the installer\'s name wins', () => {
  const room = (a: string) => a === 'vannaia' ? 'Ванная' : null;
  assert.equal(instanceView(live, 'd', dryerInst(), room)!.device.name, 'Сушильная машина');
  assert.equal(instanceView(live, 'w', washerInst(), room)!.device.name, 'Стиральная машина');
  assert.equal(instanceView(live, 'w', { ...washerInst(), name: 'Стиралка' }, room)!.device.name, 'Стиралка');
});

test('audit 02.12.2026: an end long past is not «почти готово · закончит в 00:25»; an unknown status is «Нет данных»; a silent power sensor is not «Ожидание»', () => {
  const w = washerInst(), b = w.bindings, d = dryerInst(), db = d.bindings;
  const wash = (end: number, status = 'running') => readLaundry(withStates({ [b.status]: { state: status, last_changed: iso(NOW - 60_000) }, [b.endsAt]: { state: iso(end) } }), w, t, NOW)!;
  // AP-09: up to ten minutes past the end it is still «почти готово»; later the machine's report is late — no time, no «почти»
  assert.equal(lineOf(wash(NOW - 9 * 60_000), t, 'ru'), 'Стирка · почти готово');
  const late = wash(NOW - 19 * 3_600_000); assert.equal(late.overdue, true); assert.equal(late.left, null);
  assert.equal(lineOf(late, t, 'ru'), 'Стирка · ждёт ответа машины'); assert.equal(tileOf(late, t, 'ru'), 'Ждёт ответа');
  assert.equal(lineOf(wash(NOW - 3_600_000, 'pause'), t, 'ru'), 'Пауза');
  const dl = readLaundry(withStates({ [db.machine]: { state: 'active' }, [db.stage]: { state: 'drying' }, [db.running]: { state: 'on' }, [db.power]: { state: 'on' }, [db.finishAt]: { state: iso(NOW - 10 * 3_600_000) } }), d, t, NOW)!;
  assert.equal(dl.overdue, true, 'a running dryer whose finish is hours past: its report is late'); assert.equal(dl.left, null);
  const dp2 = readLaundry(withStates({ [db.machine]: { state: 'pause' }, [db.stage]: { state: 'drying' }, [db.running]: { state: 'off' }, [db.power]: { state: 'on' }, [db.finishAt]: { state: iso(NOW - 10 * 3_600_000) } }), d, t, NOW)!;
  assert.equal(dp2.phase, 'paused'); assert.equal(dp2.overdue, false); assert.equal(dp2.left, 270); assert.equal(dp2.endAt, NOW + 270 * 60_000, 'never the old finish');
  const dl0 = readLaundry(withStates({ [db.machine]: { state: 'active' }, [db.stage]: { state: 'drying' }, [db.running]: { state: 'on' }, [db.power]: { state: 'on' }, [db.finishAt]: { state: iso(NOW - 10 * 3_600_000) }, [db.left]: { state: '0' } }), d, t, NOW)!;
  assert.equal(dl0.overdue, true); assert.equal(tileOf(dl0, t, 'ru'), 'Ждёт ответа');
  // AP-06 / AP-17: the tile says the time first; the sheet's line under the big minutes is the stage alone
  const run = wash(NOW + 42 * 60_000); assert.equal(tileOf(run, t, 'ru'), '42 мин · стирка'); assert.equal(phaseWord(run, t), 'Стирка');
  assert.equal(tileOf(run, tro, 'ro'), '42 min · spălare'); assert.equal(tileOf(wash(NOW + 42 * 60_000, 'pause'), t, 'ru'), '42 мин · пауза');
  assert.equal(family.tileLine!(withStates({ [b.status]: { state: 'running' }, [b.endsAt]: { state: iso(Date.now() + 42 * 60_000) } }), w, t, 'ru'), '42 мин · стирка');
  // AP-19: every status LG lists is named; a new one is «Нет данных» with nothing to press
  for (const s of ['initial', 'error', 'steam_softening', 'power_off', 'sleep', 'rinse_hold', 'pause', 'detecting', 'running', 'drying', 'refreshing', 'cool_down', 'spinning', 'reserved', 'end', 'rinsing'])
    assert.notEqual(wash(NOW + 42 * 60_000, s).phase, 'unavailable', s);
  const odd = wash(NOW - 60_000, 'weighing_new'); assert.equal(odd.phase, 'unavailable'); assert.equal(odd.unread, true);
  assert.equal(lineOf(odd, t, 'ru'), 'Нет данных'); assert.deepEqual(actsFor(odd, live, w), []);
  // …a status without a word while the end is still ahead runs on, with its pause; one with no end at all is «Нет данных»
  const soak = wash(NOW + 30 * 60_000, 'soaking'); assert.equal(soak.phase, 'running'); assert.equal(soak.step, null); assert.deepEqual(actsFor(soak, live, w), ['pause']);
  assert.equal(family.tileSilent!(withStates({ [b.status]: { state: 'weighing_new' }, [b.endsAt]: { state: iso(NOW - 60_000) } }), w), false, '«Нет данных» is not «Нет связи»');
  // the sheet's line under a big «0 мин» is still «почти готово»
  assert.equal(lineOf(wash(NOW - 60_000), t, 'ru'), 'Стирка · почти готово');
  // AP-07: the dryer's power sensor silent while it says neither run nor done: «Нет связи», no «Запустить»; the tile goes grey
  const deadPower = withStates({ [db.machine]: { state: 'idle' }, [db.stage]: { state: 'none' }, [db.running]: { state: 'off' }, [db.power]: { state: 'unavailable' }, [db.plug]: { state: 'unavailable' } /* owner 13.12.2026: a plug that answers and rests would make it «Выключена» */ });
  const dp = readLaundry(deadPower, d, t, NOW)!; assert.equal(dp.phase, 'unavailable'); assert.deepEqual(actsFor(dp, deadPower, d), []);
  assert.equal(family.tileSilent!(deadPower, d), true);
  assert.equal(family.tileSilent!(withStates({ [db.machine]: { state: 'unavailable' }, [db.plug]: { state: 'unavailable' } }), d), true);
  // …but a dryer that says it runs keeps its stop, whatever its power sensor says
  const runDead = withStates({ [db.machine]: { state: 'active' }, [db.stage]: { state: 'drying' }, [db.running]: { state: 'on' }, [db.power]: { state: 'unavailable' }, [db.finishAt]: { state: iso(NOW + 42 * 60_000) } });
  assert.equal(readLaundry(runDead, d, t, NOW)!.phase, 'running'); assert.equal(family.tileSilent!(runDead, d), false);
});
