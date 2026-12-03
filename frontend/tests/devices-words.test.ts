// The audit of 02.12.2026, «Устройства»: a plug's or a relay's own settings say their options in words, by the setting they are — never the raw
// «state / momentary / restore / memory / locator» of Zigbee2MQTT (DM-09); a tile's name for a screen reader has no model in brackets (DM-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import { settingOption } from '../src/ui/format.ts';
import type { T } from '../src/i18n/index.ts';
/** what the sheet's optionLabel says: the setting's own word, else the shared `mode.*` word (ui/sheet.tsx) */
const optionLabel = (o: string, t: T, _n?: unknown, id?: string) => settingOption(o, t, id) ?? (k => t(k as never) !== k ? t(k as never) : o)(`mode.${o}`);
import { translator } from '../src/i18n/index.ts';

test('option words: switch type, indicator, power-on behaviour; the same raw word in two settings, two meanings', () => {
  for (const lang of ['ru', 'ro', 'en'] as const) {
    const t = translator(lang), say = (o: string, id?: string) => optionLabel(o, t, undefined, id);
    for (const [id, opts] of [['select.x_plug_switch_type', ['toggle', 'state', 'momentary']], ['select.x_plug_light_mode', ['state', 'locator', 'off', 'on']], ['select.x_plug_power_on_behavior', ['off', 'on', 'memory']], ['select.x_relay_power_on_behavior', ['off', 'on', 'toggle', 'previous']], ['select.x_plug_power_outage_memory', ['on', 'off', 'restore']]] as const) {
      const words = opts.map(o => say(o, id));
      for (const [i, w] of words.entries()) assert.notEqual(w, opts[i], `${lang} ${id} ${opts[i]} has a word`);
      assert.equal(new Set(words).size, words.length, `${lang} ${id}: no two options said alike`);
    }
    assert.notEqual(say('state', 'select.x_switch_type'), say('state', 'select.x_light_mode'), `${lang}: «state» means two things`);
    assert.equal(say('memory', 'select.x_power_on_behavior'), say('restore', 'select.x_power_outage_memory'));
  }
  const ru = translator('ru');
  assert.equal(optionLabel('locator', ru, undefined, 'select.hall_ups_plug_light_mode'), 'Горит, когда выключено');
  assert.equal(optionLabel('momentary', ru, undefined, 'select.office_pc_plug_switch_type'), 'Кнопка без фиксации');
  // without a setting: the shared words, as before
  assert.equal(optionLabel('on', ru), 'Вкл'); assert.equal(optionLabel('memory', ru), 'Как было');
});

test('DM-12 of the audit of 02.12.2026: a tile is named for a screen reader without the model in brackets and without HA\'s doubled name', async () => {
  const { plainName } = await import('../src/ui/format.ts');
  assert.equal(plainName('Прихожая · Свет (реле в выключателе) Прихожая · Свет'), 'Прихожая · Свет');
  assert.equal(plainName('Склад · Люстра (Yeelight, LAN) Склад · Люстра'), 'Склад · Люстра');
  assert.equal(plainName('Детская · Люстра (Yeelight Ambience Ceiling Light) Свет'), 'Детская · Люстра Свет');
  assert.equal(plainName('Прихожая · Камера (Imou IPC-K2EC) (352p)'), 'Прихожая · Камера');
  assert.equal(plainName('Свет'), 'Свет'); assert.equal(plainName('Мини Мини'), 'Мини');
});
