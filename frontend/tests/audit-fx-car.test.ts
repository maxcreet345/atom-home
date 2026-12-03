// The car and «Энергия» lane of the audit of 02.12.2026 (fx-car): pure helpers the screens use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ungluedName } from '../src/ui/shell-logic.ts';

test('EC-16: a name Home Assistant glued from the device and the entity is said by the entity\'s own part', () => {
  assert.equal(ungluedName('Подъезд · SPM-Main (вводы кв. 8/9, зарядка авто) Подъезд · Квартира 8 (ввод)'), 'Подъезд · Квартира 8 (ввод)');
  assert.equal(ungluedName('Подъезд · Квартира 8 (ввод)'), 'Подъезд · Квартира 8 (ввод)');
  assert.equal(ungluedName('Розетка ИБП'), 'Розетка ИБП');
  assert.equal(ungluedName('Кухня · Котёл · Кухня'), 'Кухня · Котёл · Кухня', 'a place at the end is not a second name');
});
