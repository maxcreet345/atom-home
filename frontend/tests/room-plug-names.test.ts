// A plug on a room's page: the dictionary turns «Розетка холодильника» into «Холодильник»; a plug whose word it does not know keeps its own name
// («Розетка лампы», not «Лампы»), in any language; a meter names what it feeds in its own words («Счётчик энергии (телевизор)» → «Телевизор»).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readRoom } from '../src/model/room.ts';
import type { Registry } from '../src/model/registry.ts';

const plug = (devs: Array<[id: string, name: string]>): Registry => ({
  areas: [{ area_id: 'k', name: 'Кухня', temperature_entity_id: null, humidity_entity_id: null }],
  devices: devs.map(([id, name]) => ({ id, name, model: 'Zigbee smart plug', manufacturer: null, area_id: 'k' })),
  entities: devs.flatMap(([id]) => [`switch.${id}`, `sensor.${id}_power`].map(entity_id => ({ entity_id, device_id: id, area_id: null, name: null, original_name: null, platform: 'x', entity_category: null, disabled_by: null, hidden_by: null }))),
  states: Object.fromEntries(devs.flatMap(([id]) => [[`switch.${id}`, { state: 'on', attributes: {}, last_changed: '', last_updated: '' }], [`sensor.${id}_power`, { state: '5', attributes: { device_class: 'power' }, last_changed: '', last_updated: '' }]])),
} as unknown as Registry);
const names = (reg: Registry, room = 'Кухня') => readRoom(reg, 'k', room, null, null).things.map(t => t.name).sort();

// stage 4 (owner's answer 14, 12.12.2026): «Розетка утюга» and «Розетка микроволновки» are named by the appliance now; a word the dictionary
// does not know still keeps the plug's own name
test('a plug the dictionary does not know keeps its own name, not a word in the genitive', () => {
  assert.deepEqual(names(plug([['iron', 'Кухня · Розетка утюга (SONOFF S60ZBTPF)'], ['mw', 'Кухня · Розетка микроволновки'], ['lamp', 'Кухня · Розетка лампы']])), ['Микроволновка', 'Розетка лампы', 'Утюг']);
});
test('the words the dictionary knows still name the appliance; a meter names what it feeds', () => {
  assert.deepEqual(names(plug([['fridge', 'Кухня · Розетка холодильника (SONOFF S60ZBTPF)'], ['m', 'Кухня · Счётчик энергии (телевизор)']])), ['Телевизор', 'Холодильник']);
});
test('a Romanian or English house\'s plug is named as its owner named it', () => {
  assert.deepEqual(names(plug([['iron', 'Bucătărie · Priză fier de călcat']]), 'Bucătărie'), ['Priză fier de călcat']);
  assert.deepEqual(names(plug([['iron', 'Kitchen · Iron plug (Sonoff)']]), 'Kitchen'), ['Iron plug']);
});
