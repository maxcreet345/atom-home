// W-18 (audit 12.12.2026, answer 18 = A): one valve card everywhere — the room page, the valve's sheet and «Безопасность → Датчики → Вода» say
// the same words (`valveWords`) and offer the same one button; opening asks «Безопасность»'s question (`valveOpenAsk` through `confirmWords`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSecurity, forgetWet, type Security } from '../src/model/security.ts';
import { valveWords, valveWordsOf, valveLineCap } from '../src/model/security-words.ts';
import { readRoom } from '../src/model/room.ts';
import { detail, type DetailInput } from '../src/ui/room-words.ts';
import { confirmWords } from '../src/ui/shell-logic.ts';
import { translator } from '../src/i18n/index.ts';
import { setHouseZone } from '../src/runtime/zone.ts';
import type { Registry } from '../src/model/registry.ts';
import type { Action } from '../src/runtime/actions.ts';

setHouseZone('Europe/Chisinau');
const t = translator('ru'), en = translator('en'), ro = translator('ro');
const NOW = Date.parse('2026-12-09T20:00:00Z');
Date.now = () => NOW;
const at = (hhmm: string) => Date.parse(`2026-12-09T${hhmm}:00+02:00`);
type Row = { id: string; area: string; state: string; attrs?: Record<string, unknown>; dev?: string; platform?: string; changed?: number };
function house(rows: Row[], extra: Record<string, number> = {}): Registry {
  const base: Row[] = [
    { id: 'alarm_control_panel.alarmo', area: 'hall', state: 'disarmed', attrs: { bypassed_sensors: [] }, platform: 'alarmo' },
    { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: 'off', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' } },
    { id: 'binary_sensor.kitchen_gas', area: 'kitchen', state: 'off', attrs: { device_class: 'gas', friendly_name: 'Кухня · Датчик газа (Tuya TS0601) Утечка газа' }, dev: 'gasdev' },
    { id: 'binary_sensor.kitchen_gas_fault', area: 'kitchen', state: 'off', dev: 'gasdev' },
    { id: 'valve.bath_water_valve', area: 'bath', state: 'open', attrs: { friendly_name: 'Кран' }, dev: 'bathv', platform: 'switch_as_x' },
    { id: 'switch.bath_water_valve', area: 'bath', state: 'on', dev: 'bathv' },
    { id: 'valve.kitchen_hot_water_valve', area: 'kitchen', state: 'open', attrs: { friendly_name: 'Кран' }, dev: 'kitv', platform: 'switch_as_x' },
    { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'on', dev: 'kitv' },
  ];
  const byId = new Map(base.map(r => [r.id, r])); for (const r of rows) byId.set(r.id, { ...byId.get(r.id), ...r } as Row);
  // filler: an ordinary house's states, changed long ago (a restart is the crowd of one moment)
  const all = [...byId.values()];
  for (let i = 0; i < 40; i++) all.push({ id: `sensor.filler_${i}`, area: 'hall', state: '1', changed: extra.filler ?? NOW - (i + 1) * 3600_000 });
  return {
    areas: [['hall', 'Прихожая'], ['kitchen', 'Кухня'], ['bath', 'Ванная']].map(([area_id, name]) => ({ area_id, name })),
    devices: [{ id: 'bathv', name: 'Ванная · Кран воды', area_id: 'bath' }, { id: 'kitv', name: 'Кухня · Кран горячей воды', area_id: 'kitchen' }, { id: 'gasdev', name: 'Кухня · Датчик газа', area_id: 'kitchen' }],
    entities: all.map(r => ({ entity_id: r.id, device_id: r.dev ?? null, area_id: r.area, name: null, original_name: null, platform: r.platform ?? 'mqtt', entity_category: null, disabled_by: null, hidden_by: null })),
    states: Object.fromEntries(all.map(r => [r.id, { state: r.state, attributes: { ...(r.attrs ?? {}) }, last_changed: new Date(r.changed ?? NOW - 3 * 3600_000).toISOString(), last_updated: '' }])),
  } as unknown as Registry;
}
const leakAuto = (when: number): Row => ({ id: 'automation.bezopasnost_protechka', area: 'hall', state: 'on', attrs: { id: 'security_leak', last_triggered: new Date(when).toISOString() } });

const KIT = 'valve.kitchen_hot_water_valve', BATH = 'valve.bath_water_valve';
const closedAt = (when: number, wet = false): Row[] => [
  { id: BATH, area: 'bath', state: 'closed', changed: when }, { id: 'switch.bath_water_valve', area: 'bath', state: 'off', dev: 'bathv', changed: when },
  { id: KIT, area: 'kitchen', state: 'closed', changed: when }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv', changed: when },
  { id: 'binary_sensor.kitchen_leak_sink_water_leak', area: 'kitchen', state: wet ? 'on' : 'off', attrs: { device_class: 'moisture', friendly_name: 'Кухня · Датчик протечки (раковина) Влага' }, changed: at('21:22') }];
const afterLeak = () => house([leakAuto(at('21:22')), ...closedAt(at('21:22') + 1000)]);
const wet = () => house([leakAuto(at('21:22')), ...closedAt(at('21:22') + 1000, true)]);
const manual = () => house([{ id: KIT, area: 'kitchen', state: 'closed', changed: at('14:05') }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'off', dev: 'kitv', changed: at('14:05') }]);
const sec = (r: Registry) => { forgetWet(); return readSecurity(r, undefined, NOW)!; };
const ran: string[] = [], acted: string[] = [];
const P = (reg: Registry, security: Security | null): DetailInput => ({ reg, lang: 'ru', t, security, host: { call: async () => {}, states: () => reg.states, online: true } as never,
  commands: { run: async (key: string) => { ran.push(key); return true; } } as never, deviceOf: () => ({ key: 'dev:kit' }) as never, toggle: () => {}, act: (_d, id) => { acted.push(id); } });
/** the kitchen's valve on its room page, in the room's own read of the house */
const roomCard = (reg: Registry, s: Security | null) => { const th = readRoom(reg, 'kitchen', 'Кухня', null, null).things.find(x => x.kind === 'valve' && x.main === KIT)!; assert.ok(th, 'the kitchen has its valve'); return detail(th, P(reg, s)); };
/** what the valve's sheet says (app.tsx hands `valveWordsOf` to DeviceSheet, which draws `valveLineCap(words)`) */
const sheetLine = (reg: Registry, s: Security | null) => valveLineCap(valveWordsOf(s, KIT, reg.states[KIT].state, t).words);
/** what «Безопасность → Датчики → Вода» says after the valve's name */
const secLine = (s: Security) => valveWords(s, s.valves.find(v => v.id === KIT)!, t).line;

test('W-18: after a leak, dry — the same «закрыт после протечки в 21:22 — откройте кнопкой» in all three places, one «Открыть» that asks', () => {
  const r = afterLeak(), s = sec(r), card = roomCard(r, s);
  assert.equal(secLine(s), 'закрыт после протечки в 21:22 — откройте кнопкой');
  assert.equal(card.status, 'Закрыт после протечки в 21:22 — откройте кнопкой');
  assert.equal(sheetLine(r, s), card.status);
  assert.equal(card.action?.label, 'Открыть'); assert.equal(card.tone, 'warn');
  acted.length = 0; card.action!.run(); assert.deepEqual(acted, ['open'], 'opening goes to the asking runner');
  // the question before opening is «Безопасность»'s, from the room and from the sheet alike (the shell's confirm)
  const open = { id: 'open', label: 'action.open', kind: 'button', domain: 'valve', service: 'open_valve', entityId: KIT, confirm: true, risk: 'water' } as unknown as Action;
  const ask = confirmWords(open, 'Кран горячей воды', t, s);
  assert.match(ask.text, /^Протечка была в 21:22.*Проверьте, что там сухо\. Открыть кран горячей воды \(Кухня\)\? Вода пойдёт сразу\.$/);
  assert.equal(ask.no, 'Оставить закрытым'); assert.equal(ask.yes, 'Открыть кран');
});

test('W-18: wet — «закрыт из-за протечки»; by hand — «закрыт — откройте кнопкой»; the room, the sheet and «Безопасность» agree', () => {
  for (const [r, line] of [[wet(), 'закрыт из-за протечки'], [manual(), 'закрыт — откройте кнопкой']] as const) {
    const s = sec(r), card = roomCard(r, s);
    assert.equal(secLine(s), line); assert.equal(card.status, valveLineCap({ line })); assert.equal(sheetLine(r, s), card.status);
    assert.equal(card.action?.label, 'Открыть');
  }
});

test('W-18: «Отпуск» — «закрыт · отпуск» and no warning: the room\'s headline does not call a valve shut on purpose a problem', () => {
  const r = manual(), s0 = sec(r), s: Security = { ...s0, vacation: { id: 'alarm_control_panel.alarmo', on: true, from: null, to: null, toId: null } };
  const card = roomCard(r, s), w = valveWords(s, s.valves.find(v => v.id === KIT)!, t);
  assert.equal(w.line, 'закрыт · отпуск'); assert.equal(w.why, 'vacation'); assert.equal(card.status, 'Закрыт · отпуск'); assert.equal(card.tone, 'ok');
  assert.equal(roomCard(r, s0).tone, 'warn', 'shut by hand outside «Отпуск» is still said as one');
});

test('W-18: right after HA\'s restart «уточняется…», a valve that does not answer «Кран не отвечает» — no button anywhere; turning, the one «Закрыть» waits', () => {
  const boot = NOW - 30_000;
  const r = house([{ id: KIT, area: 'kitchen', state: 'closed', changed: boot }, { id: 'switch.kitchen_hot_water_valve', area: 'kitchen', state: 'unknown', dev: 'kitv', changed: boot }], { filler: boot });
  const s = sec(r), card = roomCard(r, s), w = valveWords(s, s.valves.find(v => v.id === KIT)!, t);
  assert.equal(w.line, 'уточняется…'); assert.equal(card.status, 'Уточняется…'); assert.equal(card.action, null); assert.equal(sheetLine(r, s), 'Уточняется…');
  assert.equal(w.canOpen || w.canClose, false);
  const off = house([{ id: KIT, area: 'kitchen', state: 'unavailable' }]), so = sec(off), co = roomCard(off, so);
  assert.equal(co.status, 'Кран не отвечает'); assert.equal(co.action, null); assert.equal(co.tone, 'warn'); assert.equal(sheetLine(off, so), 'Кран не отвечает');
  const mv = house([{ id: KIT, area: 'kitchen', state: 'closing' }]), cm = roomCard(mv, sec(mv));
  assert.equal(cm.status, 'Поворачивается'); assert.equal(cm.action?.label, 'Закрыть'); assert.equal(cm.action?.busy, true);
  const op = house([]), c2 = roomCard(op, sec(op)); assert.equal(c2.status, 'Открыт'); assert.equal(c2.action?.label, 'Закрыть'); assert.equal(c2.tone, 'ok');
  ran.length = 0; c2.action!.run(); assert.deepEqual(ran, [`room:${KIT}`], 'closing is one tap, straight through the runner');
});

test('W-18: a valve the security panel does not read says its plain state only — never a leak or a reason it does not know', () => {
  const r = afterLeak(), card = roomCard(r, null);
  assert.equal(card.status, 'Закрыт — откройте кнопкой'); assert.equal(sheetLine(r, null), card.status);
  const w = valveWordsOf(null, KIT, 'open', t).words; assert.equal(w.line, 'открыт'); assert.equal(w.exercise, null);
});

test('W-18: the words exist in every language; the sheet draws them and offers only the one button', () => {
  const r = afterLeak(), s = sec(r);
  for (const tr of [en, ro]) { const w = valveWords(s, s.valves.find(v => v.id === KIT)!, tr); assert.ok(!/sec\.|fx\./.test(w.line)); assert.ok(w.line.includes('21:22')); }
  const sheet = readFileSync(new URL('../src/ui/sheet.tsx', import.meta.url), 'utf8'), app = readFileSync(new URL('../src/ui/app.tsx', import.meta.url), 'utf8');
  assert.ok(sheet.includes('<ValveHero device={device} words={valve} />'));
  assert.ok(/a\.id === 'open' \? !valve\.canOpen : a\.id === 'close' \? !valve\.canClose/.test(sheet));
  assert.ok(app.includes('<DeviceSheet valve={device.kind === \'valve\' ? valveWordsOf(security'));
  assert.ok(app.includes("title={(device.kind === 'valve' ? security?.valves.find(v => v.id === device.primary.id)?.name : null)"), 'the sheet names the valve as «Безопасность» does');
  assert.ok(app.includes('<RoomPage security={security}') && app.includes('<RoomView security={security}'));
  const secUi = readFileSync(new URL('../src/ui/security.tsx', import.meta.url), 'utf8');
  assert.ok(secUi.includes('vw = v ? valveWords(s, v, t) : null') && secUi.includes('vw!.line') && secUi.includes('(vw!.canOpen || vw!.canClose)'), '«Безопасность» takes the same function, for its words and its button');
});
