// Independent review of the audit fixes (22.12.2026): one fact — what a protection sensor said and when — read the same way everywhere.
// Every registry goes through the real readers: nothing here hand-sets «available», «silent» or «alarm».
import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../src/model/discover.ts';
import { defaultConfig } from '../src/model/config.ts';
import { houseStatus } from '../src/model/house-status.ts';
import { readRoom, roomHazardOf } from '../src/model/room.ts';
import { readSecurity, readHazards, leakTile, seedAlarms, keptAlarmIds, askKept, SAFETY_RETRY_MS, hazardTone, leakStands, forgetWet, secTone, silentOnes, pendingLeak } from '../src/model/security.ts';
import { leakValves, valveOpenAsk } from '../src/model/security-words.ts';
import { translator } from '../src/i18n/index.ts';
import type { Registry } from '../src/model/registry.ts';

const ru = translator('ru');
const NOW = Date.parse('2026-12-22T12:00:00+02:00'), H = 36e5, MIN = 6e4;
const iso = (ms: number) => new Date(ms).toISOString();
const ID = 'binary_sensor.kitchen_probe';
type Row = { state: string; cls: string; changed: number };
function reg(sensors: Record<string, Row>, o: { alarmo?: boolean; valve?: string } = {}): Registry {
  const ent = (entity_id: string, platform = 'mqtt') => ({ entity_id, device_id: null, area_id: 'kitchen', name: null, original_name: null, platform, entity_category: null, disabled_by: null, hidden_by: null, labels: [] });
  const states: Record<string, unknown> = {}; const entities: unknown[] = [];
  const add = (id: string, state: string, attributes: Record<string, unknown>, changed: number, platform?: string) => { entities.push(ent(id, platform)); states[id] = { state, attributes, last_changed: iso(changed), last_updated: iso(changed) }; };
  if (o.alarmo ?? true) add('alarm_control_panel.alarmo', 'disarmed', {}, NOW - H, 'alarmo');
  for (const [id, r] of Object.entries(sensors)) add(id, r.state, { device_class: r.cls, friendly_name: 'Кухня · Датчик' }, r.changed);
  if (o.valve) add('valve.kitchen_water', o.valve, { device_class: 'water', friendly_name: 'Кухня · Кран воды' }, NOW - H);
  return { areas: [{ area_id: 'kitchen', name: 'Кухня' }], devices: [], floors: [], entities, states } as unknown as Registry;
}
const strip = (r: Registry) => {
  const s = readSecurity(r, undefined, NOW);
  return houseStatus({ online: true, security: s, hazards: s ? s.hazards : readHazards(r, undefined, NOW), heating: null, vacuum: null, devices: discover(r, defaultConfig('Дом')).devices, nameOf: d => d.name, roomName: () => 'Кухня' }, ru);
};

// what the panel knew before this reading: nothing; an alarm now silent for a moment; one silent for 13 h; an old alarm that has only just gone silent
const HISTORY = {
  none: { at: null, quietFor: MIN },
  wetRecent: { at: NOW - H, quietFor: MIN },
  wetLong: { at: NOW - 20 * H, quietFor: 13 * H },
  oldAlarmJustSilent: { at: NOW - 20 * H, quietFor: MIN },
} as const;
type Want = 'alarm' | 'dry' | 'pending' | 'silent' | 'unconfirmed';
const want = (cls: string, state: string, history: keyof typeof HISTORY): Want => state === 'on' ? 'alarm' : state === 'off' ? 'dry'
  : history === 'none' ? (cls === 'moisture' && state === 'unknown' ? 'pending' : 'silent') : history === 'wetLong' ? 'unconfirmed' : 'alarm';

test('every sensor class × state × history: the reading, the strip, the card, the room and the leak tile agree, and nothing is lost', () => {
  const bad: string[] = [];
  for (const cls of ['gas', 'smoke', 'carbon_monoxide', 'moisture']) for (const state of ['on', 'off', 'unavailable', 'unknown']) for (const history of Object.keys(HISTORY) as (keyof typeof HISTORY)[]) for (const alarmo of [true, false]) {
    const name = `${cls}/${state}/${history}/${alarmo ? 'alarmo' : 'no panel'}`, h = HISTORY[history], w = want(cls, state, history), calm = w === 'dry' || w === 'pending';
    const check = (ok: boolean, what: string) => { if (!ok) bad.push(`${name}: ${what}`); };
    forgetWet(); if (h.at !== null) seedAlarms({ [ID]: iso(h.at) });
    const r = reg({ [ID]: { state, cls, changed: NOW - h.quietFor } }, { alarmo });
    const [z] = readHazards(r, undefined, NOW);
    check((z.alarm === true) === (w === 'alarm'), `alarm=${z.alarm}`);
    check(!!z.unconfirmed === (w === 'unconfirmed'), `unconfirmed=${z.unconfirmed}`);
    check(pendingLeak(z) === (w === 'pending'), `pending=${pendingLeak(z)}`);
    const s = strip(r);
    check((s.items.filter(i => ['gas', 'smoke', 'co', 'leak', 'protectLost'].includes(i.kind)).length === 0) === calm, `strip=${s.items.map(i => i.kind)}`);
    check(w !== 'alarm' || s.items.some(i => i.kind === (cls === 'moisture' ? 'leak' : cls === 'carbon_monoxide' ? 'co' : cls)), `strip has no ${cls}: ${s.items.map(i => i.kind)}`);
    const sec = readSecurity(r, undefined, NOW);
    if (sec) { check((secTone(sec) === 'calm') === calm, `tone=${secTone(sec)}`); check(w !== 'silent' && w !== 'unconfirmed' || silentOnes(sec).length === 1, 'not counted as a fault'); }
    {
      const cell = readRoom(r, 'kitchen', 'Кухня', null, null, NOW).readings[cls === 'moisture' ? 'leak' : cls === 'carbon_monoxide' ? 'co' : cls as 'gas' | 'smoke']!;
      check((cell.on.length === 1) === (w === 'alarm'), `room on=${cell.on.length}`);
      check(w !== 'silent' && w !== 'unconfirmed' || cell.silent.length === 1 && cell.waiting.length === 0, `room silent=${cell.silent.length} waiting=${cell.waiting.length}`);
      check(!!cell.unconfirmed === (w === 'unconfirmed'), `room unconfirmed=${cell.unconfirmed}`);
    }
    // the «Охрана» card's row: red for an alarm, amber for a sensor that is lost or whose alarm was never ended, plain otherwise
    check(hazardTone(z) === (w === 'alarm' ? 'is-alarm' : calm ? '' : 'is-warn'), `row tone=${hazardTone(z)}`);
    check(leakStands(readHazards(r, undefined, NOW)) === (cls === 'moisture' && (w === 'alarm' || w === 'unconfirmed')), 'leak stands');
    check(roomHazardOf([], 'kitchen', 'Кухня', readHazards(r, undefined, NOW)) === (w === 'alarm' ? (cls === 'moisture' ? 'leak' : 'gas') : null), 'room tile');
    if (cls === 'moisture') { const tile = leakTile(readHazards(r, undefined, NOW)); check(tile.state === (w === 'alarm' ? 'wet' : w === 'dry' ? 'dry' : 'unsure'), `tile=${tile.state}`); }
  }
  assert.deepEqual(bad, []);
});

test('the leak tile is not «сухо» while one of several sensors does not answer', () => {
  forgetWet();
  const r = reg({ 'binary_sensor.a': { state: 'off', cls: 'moisture', changed: NOW - H }, 'binary_sensor.b': { state: 'unavailable', cls: 'moisture', changed: NOW - H } }, { alarmo: false });
  const tile = leakTile(readHazards(r, undefined, NOW));
  assert.deepEqual([tile.state, tile.lost.length, tile.pending], ['unsure', 1, 0]);
});

test('the house\'s answer is the record: what it no longer keeps is dropped, what arrived after the question is not', () => {
  forgetWet();
  const read = (state: string) => readHazards(reg({ [ID]: { state, cls: 'moisture', changed: NOW - MIN } }), undefined, NOW)[0];
  read('on');
  const asked = keptAlarmIds(); // the panel lost the link; the sensor dried and fell silent meanwhile
  seedAlarms({}, asked);
  assert.equal(read('unavailable').alarm, null);
  const before = keptAlarmIds(); read('on'); seedAlarms({}, before); // wet after the question was sent: the older answer does not know it
  assert.equal(read('unavailable').alarm, true);
  forgetWet(); read('on'); seedAlarms(undefined as unknown as Record<string, unknown>, keptAlarmIds()); // an answer with no record changes nothing
  assert.equal(read('unavailable').alarm, true);
});

test('the start of an alarm stays the first one while the sensor stays wet (a restart or a link flap rewrites last_changed)', () => {
  forgetWet();
  const read = (changed: number) => readHazards(reg({ [ID]: { state: 'on', cls: 'moisture', changed } }), undefined, NOW)[0];
  read(NOW - 10 * MIN);
  assert.equal(read(NOW - 5e3).seen, NOW - 10 * MIN);
});

test('an opening valve is never said to be closing', () => {
  forgetWet();
  const s = readSecurity(reg({ [ID]: { state: 'on', cls: 'moisture', changed: NOW - 1e4 } }, { valve: 'opening' }), undefined, NOW)!;
  assert.doesNotMatch(leakValves(s, ru, NOW).join(' '), /закрыва/);
});

test('a tablet ten minutes slow still says in time that the water did not stop: the wait is counted by the house clock', () => {
  forgetWet();
  const wet = { state: 'on', cls: 'moisture', changed: NOW - 2 * MIN }, other = (changed: number) => ({ state: 'off', cls: 'moisture', changed });
  // the difference is measured when a newer state arrives while the panel watches (model/cameras.ts houseClock)
  readSecurity(reg({ [ID]: wet, 'binary_sensor.other': other(NOW - MIN) }, { valve: 'open' }), undefined, NOW - 11 * MIN);
  const s = readSecurity(reg({ [ID]: wet, 'binary_sensor.other': other(NOW) }, { valve: 'open' }), undefined, NOW - 10 * MIN)!;
  assert.equal(s.skew, 10 * MIN);
  assert.match(leakValves(s, ru, NOW - 10 * MIN + s.skew!)[0], /не закрылся|перекройте/i);
});

test('a failed question for the kept alarms is asked again, a limited number of times', async () => {
  forgetWet();
  const run = async (answers: Array<() => Promise<{ alarms?: Record<string, unknown> }>>) => {
    const waits: number[] = []; let asked = 0, got = 0;
    askKept(() => answers[Math.min(asked++, answers.length - 1)](), () => { got++; }, (fn, ms) => { waits.push(ms); queueMicrotask(fn); return 0; }, () => undefined);
    for (let i = 0; i < 40; i++) await Promise.resolve();
    return { asked, got, waits };
  };
  const fail = () => Promise.reject({ code: 'unknown_error' }), ok = () => Promise.resolve({ alarms: {} });
  assert.deepEqual(await run([fail, fail, ok]), { asked: 3, got: 1, waits: SAFETY_RETRY_MS.slice(0, 2) });
  // while Atom Home is still starting the command is not there yet: that too is asked again
  assert.deepEqual(await run([() => Promise.reject({ code: 'unknown_command' }), ok]), { asked: 2, got: 1, waits: SAFETY_RETRY_MS.slice(0, 1) });
  assert.deepEqual(await run([fail]), { asked: 1 + SAFETY_RETRY_MS.length, got: 0, waits: SAFETY_RETRY_MS });
});

test('opening the valve after a leak sensor fell silent: the question does not say the leak is over, nor that it is wet now', () => {
  forgetWet(); seedAlarms({ [ID]: iso(NOW - 20 * H) });
  const sec = readSecurity(reg({ [ID]: { state: 'unavailable', cls: 'moisture', changed: NOW - 13 * H } }, { valve: 'closed' }), undefined, NOW)!;
  const ask = valveOpenAsk(sec, ru);
  assert.equal(ask.leak, true); assert.match(ask.text, /не отвечает/); assert.match(ask.text, /Проверьте, что там сухо/); assert.doesNotMatch(ask.text, /Сейчас протечка/);
});
