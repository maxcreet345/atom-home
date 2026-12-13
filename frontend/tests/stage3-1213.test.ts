// Stage 3 of the audit of 12.12.2026: the alarm and the ring cover the whole screen on a tablet, a computer and the TV (answer 10), plain
// words for HA's English refusals and no «Повторить» without the right (U-05), the leak's next step and the valve while it is wet (U-06),
// one question for opening a valve (U-11), Romanian «inundație» (U-10), readable confirm colours (U-09), the TV remote's arrows (U-02).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { errorText } from '../src/ui/format.ts';
import { translator, type Key } from '../src/i18n/index.ts';

const ru = translator('ru'), en = translator('en'), ro = translator('ro');
const css = ['apple.css', 'atom.css', 'room.css'].map(f => readFileSync(new URL(`../src/styles/${f}`, import.meta.url), 'utf8')).join('\n');

test('U-05: HA\'s English reason becomes plain words in Russian and Romanian, stays in English; «нет прав» says who can', () => {
  const e = { code: 'home_assistant_error', message: 'Valve battery low, command rejected' };
  assert.equal(errorText(e, ru), 'Устройство не ответило. Попробуйте через минуту');
  assert.equal(errorText(e, ro), 'Dispozitivul nu a răspuns. Încercați peste un minut');
  assert.equal(errorText(e, en), 'The home refused the command: Valve battery low, command rejected');
  assert.equal(errorText({ code: 'unauthorized' }, ru), 'Это может сделать только администратор');
});

test('answer 10: a full-screen takeover is drawn over everything with a «Свернуть» in three languages', () => {
  assert.match(css, /\.ah-take\.is-full\{position:fixed;inset:0;z-index:1000/);
  assert.match(css, /\.ah-take-collapse\{position:absolute/);
  for (const [tr, w] of [[ru, 'Свернуть'], [en, 'Minimise'], [ro, 'Restrânge']] as const) assert.equal(tr('take.collapse' as Key), w);
  for (const tr of [ru, en, ro]) for (const k of ['take.leakNext', 'sec.valveClosedWet', 'error.deviceNoAnswer']) assert.notEqual(tr(k as Key), k);
});

test('U-10 / U-09: Romanian says «inundație» for water; the water confirm button is deep enough for white words', () => {
  assert.equal(ro('sec.leak' as Key), 'Inundație'); assert.equal(ro('kind.leak' as Key), 'Inundație');
  assert.match(ro('sec.st.gas' as Key), /gaz/i);
  assert.match(css, /\.is-primary\.risk-water\{background:#0a6fa8;color:#fff\}/);
});

test('U-02: on a TV the light sheet\'s sliders leave the arrows across them to the remote\'s navigation', () => {
  const src = readFileSync(new URL('../src/ui/light-sheet.tsx', import.meta.url), 'utf8');
  assert.ok(src.includes("(e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.currentTarget as Element | null)?.closest?.('.is-tv')) return"));
  assert.ok(src.includes("(e.key === 'ArrowUp' || e.key === 'ArrowDown') && (e.currentTarget as Element).closest('.is-tv')) return"));
});

test('owner 13.12.2026: the leak card never asks to shut the water; dry again, «Открыть воду» asks one question naming when and where', async () => {
  const app = readFileSync(new URL('../src/ui/app.tsx', import.meta.url), 'utf8');
  assert.ok(!app.includes("t('take.closeWater')"), 'no «Перекрыть воду» button on the alarm card');
  assert.ok(app.includes("id: 'custom:openWater'"));
  const { confirmWords } = await import('../src/ui/shell-logic.ts');
  const w = confirmWords({ id: 'custom:openWater', label: 'Открыть воду', kind: 'button', domain: 'valve', service: 'open_valve', entityId: 'valve.a,valve.b', confirm: true, risk: 'water', question: 'Протечка была в 21:22 (Кухня, раковина). Проверьте, что там сухо. Открыть воду? Вода пойдёт сразу.', yes: 'Открыть воду' } as never, 'Кран', ru, null);
  assert.deepEqual([w.text.startsWith('Протечка была в 21:22'), w.no, w.yes, w.leak], [true, 'Оставить закрытым', 'Открыть воду', true]);
  for (const tr of [ru, en, ro]) for (const k of ['take.afterLeak', 'take.openWater', 'take.stuckValve', 'sec.ask.waterOpenAfter']) assert.notEqual(tr(k as Key), k);
});
