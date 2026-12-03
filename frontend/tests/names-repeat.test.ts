// An entity's name that repeats its device's name («Кран горячей воды» + entity «Кран») is the device's name; the English setting names the
// relays give («Network indicator», «Turbo mode», «External trigger mode», per line «… l2») are said in the panel's language.
import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, withoutRepeat } from '../src/model/discover.ts';
import { defaultConfig } from '../src/model/config.ts';
import { ru } from '../src/i18n/ru.ts';
import { en } from '../src/i18n/en.ts';
import { ro } from '../src/i18n/ro.ts';
import type { Registry } from '../src/model/registry.ts';

test('a word the device name already has is not repeated after it', () => {
  assert.equal(withoutRepeat('Кухня · Кран горячей воды Кран', 'Кухня · Кран горячей воды'), 'Кухня · Кран горячей воды');
  assert.equal(withoutRepeat('Robinet apă caldă robinet', 'Robinet apă caldă'), 'Robinet apă caldă');
  assert.equal(withoutRepeat('Hot water valve Valve', 'Hot water valve'), 'Hot water valve');
  // anything that adds a word of its own is a name of its own
  assert.equal(withoutRepeat('Кухня · Кран горячей воды Положение', 'Кухня · Кран горячей воды'), 'Кухня · Кран горячей воды Положение');
  assert.equal(withoutRepeat('Люстра Свет 2', 'Люстра'), 'Люстра Свет 2');
  assert.equal(withoutRepeat('Кран', 'Кран'), 'Кран');
  assert.equal(withoutRepeat('Кран горячей воды', null), 'Кран горячей воды');
});

test('the valve\'s card is named as its device, and the owner\'s own name still wins', () => {
  const reg: Registry = { areas: [{ area_id: 'kitchen', name: 'Кухня', picture: null } as Registry['areas'][number]],
    devices: [{ id: 'dv', name: 'Кухня · Кран горячей воды', area_id: 'kitchen' }],
    entities: [{ entity_id: 'valve.hot', device_id: 'dv', area_id: null, name: 'Кран', original_name: null, platform: 'mqtt', entity_category: null, disabled_by: null, hidden_by: null }],
    states: { 'valve.hot': { state: 'open', attributes: { friendly_name: 'Кухня · Кран горячей воды Кран', device_class: 'water' }, last_changed: '', last_updated: '' } } } as unknown as Registry;
  const card = discover(reg, defaultConfig()).devices.find(d => d.key === 'e:valve.hot');
  assert.equal(card?.name, 'Кухня · Кран горячей воды');
  const named = defaultConfig(); named.entities['valve.hot'] = { name: 'Горячая вода' } as never;
  assert.equal(discover(reg, named).devices.find(d => d.key === 'e:valve.hot')?.name, 'Горячая вода');
});

test('the relays\' English setting names are in all three dictionaries', () => {
  for (const k of ['hn.network_indicator', 'hn.turbo_mode', 'hn.external_trigger_mode'] as const)
    for (const [lang, d] of Object.entries({ ru, en, ro }) as Array<[string, Record<string, string>]>) assert.ok(d[k]?.trim(), `${lang} ${k}`);
  assert.notEqual((ru as Record<string, string>)['hn.turbo_mode'], 'Turbo mode');
});

test('a relay\'s setting is named in the panel\'s language, a line of a two-line relay keeps its line', async () => {
  const { human } = await import('../src/ui/setting-name.ts');
  const { translator } = await import('../src/i18n/index.ts');
  const t = translator('ru');
  assert.equal(human('Turbo mode', t), 'Усиленный радиосигнал');
  assert.equal(human('Network indicator', t), 'Индикатор сети');
  assert.equal(human('External trigger mode', t), 'Тип выключателя') // the rooms lane's word (RL-19), with its values «Клавиша / Кнопка»;
  assert.equal(human('External trigger mode l2', t), 'Тип выключателя · канал 2') // its own word wins over the generic «· L2»;
  assert.equal(human('Delayed power on state channel 1 l1', t), 'Включение с задержкой · L1');
  assert.equal(human('Something new l1', t), 'Something new l1', 'a name the dictionary does not know stays');
  assert.equal(human('Кран', t), 'Кран');
});
