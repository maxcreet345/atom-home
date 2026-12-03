// The dashcam family (src/appliances/dashcam.*) on the live Criuleni snapshot of 21.11.2026: a 70mai A810 + UP04 with no model code in HA (a
// scheme found by its fields, diagnostic ones included), where the car is, its battery, the last alarm at the camera's own time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Registry } from '../src/model/registry.ts';
import { foundHere, candidates, instanceView, parameterChoices, profileById, type ProfileInstance } from '../src/model/card-catalog.ts';
import { family, readDashcam, batteryOf } from '../src/appliances/dashcam.profiles.ts';
import { translator } from '../src/i18n/index.ts';

const live: Registry = JSON.parse(readFileSync(new URL('../../private/fixtures/criuleni-registry-live-20261121.json', import.meta.url), 'utf8'));
const P = profileById('70mai.a810_up04')!;
const t = translator('ru');
/** what the installer picks in the form: the best candidate of each field that has the field's own suffix */
const pick = (reg: Registry) => Object.fromEntries(P.roles.flatMap(r => { const c = candidates(reg, r, { areaId: 'avto' }).filter(x => x.exact); return c.length ? [[r.id, c[0].id]] : []; }));
const inst = (b: Record<string, string>): ProfileInstance => ({ profileId: P.id, profileVersion: P.version, bindings: b, placement: ['home'] });

test('the dashcam is in the catalog under «Автомобиль»; every field it has finds its entity, the diagnostic ones too', () => {
  assert.ok(P && P.category === 'car' && P.renderer === 'appliance' && P.card === 'dashcam');
  assert.ok(foundHere(live, P));
  const b = pick(live);
  for (const r of ['tracker', 'voltage', 'alarm', 'network', 'upload', 'simPower', 'firmware']) assert.ok(b[r], `${r} has a candidate (${JSON.stringify(b)})`);
  assert.ok(!/cellular/.test(b.firmware), 'the dashcam’s firmware, not the 4G module’s');
  assert.ok(!Object.values(b).some(id => /_sim$/.test(id)), 'the IMEI is never a field');
});
test('where the car is, its battery and the last alarm at the camera’s own time', () => {
  const b = pick(live), now = Date.parse('2026-11-21T12:30:00Z'), d = readDashcam(live, b, now);
  assert.equal(d.available, true);
  assert.equal(d.place?.kind, 'zone'); assert.equal(d.place?.zone, live.states[b.tracker].state, 'the zone HA names'); assert.ok(d.place?.lat && d.place?.lon);
  assert.equal(d.volts, 12.102); assert.equal(d.battery, 'mid');
  assert.equal(d.alarm?.kind, 'suspicious_person'); assert.equal(d.alarm?.at, 1795242519000, 'happen_time, not when HA heard of it'); assert.equal(d.alarm?.fresh, true);
  assert.equal(d.upload, true); assert.equal(d.simPower, false); assert.equal(d.firmware, '1.9.118ww');
  assert.deepEqual([13.8, 12.6, 12.1, 11.7].map(batteryOf), ['charging', 'good', 'mid', 'low']);
});
test('the tile line: a fresh alarm first, else the place and the volts; home / away in words; unavailable', () => {
  const b = pick(live), reg: Registry = structuredClone(live), ev = reg.states[b.alarm].attributes;
  ev.happen_time = Date.now() - 3600_000; ev.event_type = 'collision';
  assert.match(family.tileLine!(reg, inst(b), t, 'ru')!, /^Удар по машине · /);
  ev.happen_time = Date.now() - 3 * 86_400_000;
  assert.equal(family.tileLine!(reg, inst(b), t, 'ru'), `${live.states[b.tracker].state} · 12,1 В`);
  reg.states[b.tracker].state = 'home'; assert.equal(family.tileLine!(reg, inst(b), t, 'ru'), 'Дома · 12,1 В');
  reg.states[b.tracker].state = 'not_home'; assert.equal(family.tileLine!(reg, inst(b), translator('ro'), 'ro'), 'Nu e acasă · 12,1 V');
  reg.states[b.tracker].state = 'unavailable';
  assert.equal(family.tileLine!(reg, inst(b), t, 'ru'), t('state.unavailable'));
  assert.equal(instanceView(reg, 'c1', inst(b))!.device.available, false);
});
test('only the required field bound: no battery, no alarm, no link rows — and nothing breaks', () => {
  const b = { tracker: pick(live).tracker }, d = readDashcam(live, b);
  assert.equal(d.volts, null); assert.equal(d.alarm, null); assert.equal(d.network, null); assert.equal(d.firmware, null);
  assert.equal(family.tileLine!(live, inst(b), t, 'ru'), live.states[b.tracker].state);
});

test('SET-08: a setting of the dashcam offers its own device\'s entities, the rest of the house behind «Показать все»; the chosen one always stays', () => {
  const b = pick(live), dev = live.entities.find(e => e.entity_id === b.tracker)?.device_id ?? undefined;
  assert.ok(dev, 'the tracker has its device');
  for (const id of ['firmware', 'network']) {
    const role = P.roles.find(r => r.id === id)!, every = candidates(live, role, { areaId: 'avto' });
    const { shown, rest } = parameterChoices(live, every, role, dev, '', false);
    assert.ok(every.length > 50, `${id}: the house offers ${every.length}`);
    assert.ok(shown.length > 0 && shown.length < 10, `${id}: ${shown.length} of its own`);
    assert.ok(shown.every(c => live.entities.find(e => e.entity_id === c.id)?.device_id === dev), id);
    assert.equal(rest, every.length - shown.length);
    const other = every.find(c => !shown.includes(c))!;
    assert.ok(parameterChoices(live, every, role, dev, other.id, false).shown.some(c => c.id === other.id), 'a chosen entity of another device stays in the list');
    assert.equal(parameterChoices(live, every, role, dev, '', true).shown.length, every.length, '«Показать все»');
  }
  const metric = P.roles.find(r => r.id === 'voltage')!, v = candidates(live, metric, {});
  assert.equal(parameterChoices(live, v, metric, dev, '', false).shown.length, v.length, 'a reading is not narrowed');
  const net = P.roles.find(r => r.id === 'network')!, n = candidates(live, net, {});
  assert.equal(parameterChoices(live, n, net, 'no-such-device', '', false).shown.length, n.length, 'nothing of its own: the whole list, as before');
});

