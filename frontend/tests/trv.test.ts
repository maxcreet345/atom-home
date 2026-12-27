// The radiator head's sheet (owner's design, 27.12.2026): which devices get it, where the dial's arc ends, and what its colours may say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRadiatorHead, dialFraction, headTone, DIAL_SWEEP } from '../src/model/trv.ts';
import { photoIndex, modelPhotoKey } from '../src/model/photos.ts';
import { normaliseConfig } from '../src/model/config.ts';
import type { Registry } from '../src/model/registry.ts';

const dev = (o: Partial<Parameters<typeof isRadiatorHead>[0]> & { id?: string }) => ({ kind: 'climate', name: 'Климат', model: null, modelId: null, haName: null, primary: { id: o.id ?? 'climate.x', domain: 'climate' }, ...o });

test('a SONOFF TRVZB is a radiator head by its model code alone', () => {
  assert.equal(isRadiatorHead(dev({ name: 'Спальня', model: 'Zigbee thermostatic radiator valve', modelId: 'TRVZB', manufacturer: 'SONOFF', id: 'climate.sleeping_heat' })), true);
  assert.equal(isRadiatorHead(dev({ name: 'Спальня', modelId: 'TRVZB' })), true);
});
test('a head is known by its name or its entity id where the registry says no model', () => {
  assert.equal(isRadiatorHead(dev({ name: 'Термоголовка радиатора' })), true);
  assert.equal(isRadiatorHead(dev({ name: 'Cap termostatic' })), true);
  assert.equal(isRadiatorHead(dev({ name: 'Спальня', id: 'climate.bedroom_trv' })), true);
});
test('the boiler thermostat, an air conditioner and the car keep the general sheet', () => {
  assert.equal(isRadiatorHead(dev({ name: 'Термостат котла (Avatto ME81)', model: 'ME81H', id: 'climate.living_thermostat' })), false);
  assert.equal(isRadiatorHead(dev({ name: 'Кондиционер', model: 'MSZ-LN25', id: 'climate.office_ac' })), false);
  assert.equal(isRadiatorHead(dev({ name: 'Model Y', model: 'Model Y', id: 'climate.car_ev_climate' })), false);
  assert.equal(isRadiatorHead({ ...dev({ name: 'Термоголовка радиатора' }), kind: 'environment' }), false);
  assert.equal(isRadiatorHead(dev({ name: 'Термоголовка', primary: { id: 'sensor.bedroom_trv_battery', domain: 'sensor' } })), false);
});
test('the arc stands where the room is on the head\'s own range', () => {
  assert.equal(dialFraction(4, 4, 35), 0);
  assert.equal(dialFraction(35, 4, 35), 1);
  assert.equal(dialFraction(19.5, 4, 35), 0.5);
  assert.equal(dialFraction(40, 4, 35), 1);
  assert.equal(dialFraction(-3, 4, 35), 0);
  assert.equal(dialFraction(20, 5, 30), 0.6);
});
test('no reading or no range: nothing is drawn, never a made-up position', () => {
  for (const v of [null, undefined, Number.NaN]) assert.equal(dialFraction(v as never, 4, 35), null);
  assert.equal(dialFraction(20, undefined, 35), null);
  assert.equal(dialFraction(20, 35, 35), null);
  assert.equal(dialFraction(20, '4', 35), null);
});
test('the dial is open at the bottom and symmetric', () => { assert.ok(DIAL_SWEEP > 180 && DIAL_SWEEP < 300); });
test('heating is said only when the head heats now, not by the chosen mode', () => {
  const p = (state: string, action?: string, available = true) => ({ available, state, attributes: action ? { hvac_action: action } : {} });
  assert.equal(headTone(p('heat', 'idle')), 'idle');
  assert.equal(headTone(p('heat', 'heating')), 'heating');
  assert.equal(headTone(p('auto', 'heating')), 'heating');
  assert.equal(headTone(p('auto', 'idle')), 'idle');
  assert.equal(headTone(p('heat')), 'idle');
  assert.equal(headTone(p('off', 'idle')), 'off');
  assert.equal(headTone(p('off', 'heating')), 'off'); // a stale action of a head that is off is not heating
  assert.equal(headTone(p('unavailable', 'heating', false)), 'offline');
});

test('one photo for every head of the model: read only when asked by model, kept by the config, a head\'s own photo first', () => {
  assert.equal(modelPhotoKey('SONOFF', 'TRVZB'), 'model:sonoff:trvzb');
  assert.equal(modelPhotoKey('SONOFF', null), null);
  const url = '/atom_home_photos/0123456789abcdef.webp', own = '/atom_home_photos/fedcba9876543210.webp';
  const { config, warnings } = normaliseConfig({ schemaVersion: 1, devices: { 'model:sonoff:trvzb': { photo: url }, 'd:kids': { photo: own } } });
  assert.deepEqual(warnings, []);
  assert.equal(config.devices['model:sonoff:trvzb'].photo, url);
  const dev = (id: string, model_id: string, manufacturer = 'SONOFF') => ({ id, name: id, model: 'Zigbee thermostatic radiator valve', model_id, manufacturer, area_id: null });
  const ent = (entity_id: string, device_id: string | null) => ({ entity_id, device_id, area_id: null, name: null, original_name: null, platform: 'mqtt' });
  const reg = { areas: [], devices: [dev('bed', 'TRVZB'), dev('kids', 'TRVZB'), dev('plug', 'S60ZBTPF'), dev('other', 'TRVZB', 'Aqara')], entities: [ent('climate.bedroom_trv', 'bed'), ent('sensor.bedroom_trv_battery', 'bed'), ent('climate.kids_trv', 'kids'), ent('switch.plug', 'plug'), ent('climate.other', 'other'), ent('climate.free', null)], states: {} } as unknown as Registry;
  const photoOf = photoIndex(reg, config);
  assert.equal(photoOf('climate.bedroom_trv'), null, 'a tile asks by entity alone and keeps its pictogram');
  assert.equal(photoOf('climate.bedroom_trv', true), url);
  assert.equal(photoOf('climate.kids_trv', true), own, 'the head\'s own photo wins');
  assert.equal(photoOf('switch.plug', true), null);
  assert.equal(photoOf('climate.other', true), null, 'another maker\'s TRVZB is another model');
  assert.equal(photoOf('climate.free', true), null);
});
