// SYS-10: a reading of the house is worked out again only when what it read changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberReads } from '../src/model/reads.ts';
import type { Registry } from '../src/model/registry.ts';

const row = (state: string) => ({ state, attributes: {}, last_changed: '', last_updated: '' });
const base = { areas: [], devices: [], entities: [], floors: [] } as unknown as Omit<Registry, 'states'>;
const reg = (states: Record<string, ReturnType<typeof row>>) => ({ ...base, states }) as unknown as Registry;

test('a change of a state the reading did not read keeps the answer; a change of one it read works it out again', () => {
  const once = rememberReads<string>(); let runs = 0;
  const work = (r: Registry) => { runs++; return r.states['light.a'].state; };
  const a = row('on'), b = row('-50');
  let r = reg({ 'light.a': a, 'sensor.rssi': b });
  assert.equal(once(r, [], work), 'on'); assert.equal(runs, 1);
  r = reg({ ...r.states, 'sensor.rssi': row('-51') });
  assert.equal(once(r, [], work), 'on'); assert.equal(runs, 1, 'the signal strength is not read: the same answer');
  r = reg({ ...r.states, 'light.a': row('off') });
  assert.equal(once(r, [], work), 'off'); assert.equal(runs, 2);
});

test('the deps and the registry\'s other parts are part of the answer', () => {
  const once = rememberReads<number>(); let runs = 0;
  const r = reg({ 'light.a': row('on') }), work = () => { runs++; return runs; };
  once(r, [1], work); once({ ...r }, [1], work); assert.equal(runs, 1);
  once(r, [2], work); assert.equal(runs, 2, 'another dep');
  once({ ...r, entities: [] } as Registry, [2], work); assert.equal(runs, 3, 'another entity list');
});

test('a reading that lists the states sees an entity come or go; a missing state it asked for that appears counts too', () => {
  const once = rememberReads<string[]>(); let runs = 0;
  const lights = (r: Registry) => { runs++; return Object.keys(r.states).filter(id => id.startsWith('light.') && r.states[id].state === 'on'); };
  let r = reg({ 'light.a': row('on'), 'sensor.x': row('1') });
  assert.deepEqual(once(r, [], lights), ['light.a']);
  r = reg({ ...r.states, 'sensor.x': row('2') }); once(r, [], lights); assert.equal(runs, 1, 'a sensor it never looked into');
  r = reg({ ...r.states, 'light.b': row('on') }); assert.deepEqual(once(r, [], lights), ['light.a', 'light.b']); assert.equal(runs, 2);
  const one = rememberReads<string>(); let n = 0; const ask = (x: Registry) => { n++; return x.states['switch.z']?.state ?? 'none'; };
  assert.equal(one(r, [], ask), 'none'); assert.equal(one(reg({ ...r.states, 'switch.z': row('on') }), [], ask), 'on'); assert.equal(n, 2);
  assert.equal(one(reg({ ...r.states, 'switch.z': row('on'), 'sensor.y': row('0') }), [], ask), 'on');
});

test('Object.entries and the in operator are watched as reads', () => {
  const once = rememberReads<number>(); let runs = 0;
  const count = (r: Registry) => { runs++; return Object.entries(r.states).filter(([, s]) => s.state === 'on').length + ('lock.door' in r.states ? 10 : 0); };
  let r = reg({ 'light.a': row('on'), 'sensor.x': row('1') });
  assert.equal(once(r, [], count), 1);
  r = reg({ ...r.states, 'sensor.x': row('on') }); assert.equal(once(r, [], count), 2, 'entries read every state');
  r = reg({ ...r.states, 'lock.door': row('locked') }); assert.equal(once(r, [], count), 12);
  assert.equal(runs, 3);
});

test('the registry without a car\'s states: its ids are neither read nor listed, and a change of them keeps the house\'s reading', async () => {
  const { withoutStates } = await import('../src/model/reads.ts');
  const once = rememberReads<string[]>(); let runs = 0, r = reg({ 'binary_sensor.door': row('off'), 'binary_sensor.car_door': row('on') });
  const car = new Set(['binary_sensor.car_door']);
  const open = (x: Registry) => { runs++; const h = withoutStates(x, car); return Object.keys(h.states).filter(id => h.states[id]?.state === 'on' || ('binary_sensor.car_door' in h.states)); };
  assert.deepEqual(once(r, [car], open), []);
  r = reg({ ...r.states, 'binary_sensor.car_door': row('off') }); once(r, [car], open); assert.equal(runs, 1, 'the car\'s door is not the house\'s');
  r = reg({ ...r.states, 'binary_sensor.door': row('on') }); assert.deepEqual(once(r, [car], open), ['binary_sensor.door']); assert.equal(runs, 2);
});

test('a frozen states object (as a host may hand it) is filtered by a copy, never by a proxy that would throw', async () => {
  const { withoutStates } = await import('../src/model/reads.ts');
  const states = Object.freeze({ 'binary_sensor.door': row('off'), 'binary_sensor.car_door': row('on') });
  const r = reg(states), car = new Set(['binary_sensor.car_door']);
  assert.deepEqual(Object.keys(withoutStates(r, car).states), ['binary_sensor.door']);
  assert.equal('binary_sensor.car_door' in withoutStates(r, car).states, false);
  const once = rememberReads<string[]>();
  assert.deepEqual(once(r, [car], x => Object.keys(withoutStates(x, car).states)), ['binary_sensor.door']);
});
