/** Small decisions of the shell that need no DOM (tested under Node: tests/round2-nav.test.ts). */
import type { Key, T } from '../i18n/index.ts';
import { starts, type Action } from '../runtime/actions.ts';
import type { Security } from '../model/security.ts';
import { sk, valveOpenAsk } from '../model/security-words.ts';

/** How long a message stays: never under six seconds, longer for a long sentence («Дом отклонил команду: …» with the house's own reason is
 *  read slower than «Нет связи с домом»), at most twenty. The timer is paused while the pointer rests on it or it has the keyboard focus. */
export function toastLife(text: string, ms = 6000): number {
  const read = 2500 + 75 * [...text.trim()].length;
  return Math.max(6000, ms, Math.min(20000, read));
}

/** The shell's question before a command: what is asked and what the two buttons say (the first one is the one that changes nothing).
 *  Opening the water while a leak sensor is wet takes the Security panel's own words — from a room page and from the valve's sheet alike —
 *  the leak is named and the safe choice («Оставить закрытым») is the prominent one (docs/SECURITY.md, «Кран: открыть»). */
/** A name Home Assistant glued from its device's name and the entity's own one, both led by the same place: «Подъезд · SPM-Main (вводы…)
 *  Подъезд · Квартира 8 (ввод)» is said as the entity's own part, «Подъезд · Квартира 8 (ввод)» (EC-16 of the audit of 02.12.2026). */
export function ungluedName(name: string): string {
  const cut = name.indexOf(' · '); if (cut <= 0) return name;
  const lead = name.slice(0, cut + 3), again = name.lastIndexOf(' ' + lead);
  return again > cut ? name.slice(again + 1) : name;
}
export function confirmWords(a: Action, deviceName: string, t: T, security: Security | null, value?: unknown, valueText?: (v: string) => string): { text: string; no: string; yes: string; leak: boolean } {
  const device = ungluedName(deviceName);
  // an owner's button that opens the water (`valve.*`, or `homeassistant.turn_on` at a valve: `mandatoryRisk`) names the leak the same way (CODEX-001)
  // «Открыть воду» after a leak (owner, 13.12.2026) carries its own question: when and where, and «проверьте, что там сухо»; the safe choice first
  if (a.id === 'custom:openWater' && a.question) return { text: a.question, no: sk(t, 'ask.valveKeep'), yes: a.yes ?? sk(t, 'ask.valveOpenYes'), leak: true };
  if (((a.domain === 'valve' && a.service === 'open_valve') || (a.risk === 'water' && a.id.startsWith('custom:'))) && security) {
    // W-03 (audit 12.12.2026): the question names THIS valve — it named the first one (the bathroom's) whichever was being opened
    const ask = valveOpenAsk(security, t, security.valves.find(v => v.id === a.entityId) ?? security.valve);
    if (ask.leak) return { text: ask.text, no: sk(t, 'ask.valveKeep'), yes: sk(t, 'ask.valveOpenYes'), leak: true };
    // U-11 (audit 12.12.2026): one command, one question — the security panel's own words for a valve, not «Открыть «Ванная · Кран воды Кран»?»;
    // an owner's own button keeps its own question
    if (a.domain === 'valve') return { text: ask.text, no: t('confirm.no'), yes: sk(t, 'ask.valveOpenYes'), leak: false };
  }
  // a clean started from an owner's button asks the vacuum's own question («Начать уборку всего дома? Робот поедет сразу»)
  if (a.domain === 'vacuum' && a.id.startsWith('custom:') && starts(a.domain, a.service)) return { text: t('module.vac.startAskAll' as Key), no: t('confirm.no'), yes: t('module.vac.startYes' as Key), leak: false };
  // SET-06: an owner's button that restarts or stops HA (or its server) says what the house loses meanwhile
  if (a.risk === 'system') { const v = a.service === 'restart' ? 'restart' : a.service === 'stop' ? 'stop' : a.service === 'host_reboot' ? 'reboot' : 'shutdown'; return { text: t(`confirm.system.${v}` as Key), no: t('confirm.no'), yes: t(`confirm.system.${v}Yes` as Key), leak: false }; }
  if (a.ask) return { text: t(a.ask, { device }), no: t('confirm.no'), yes: t(a.askYes ?? 'ui.turnOff'), leak: false };
  if (a.question) { const yes = a.yes ?? (t(a.label as Key) === a.label ? a.label : t(a.label as Key)); return { text: a.question, no: t('confirm.no'), yes, leak: false }; }
  const special = `confirm.${a.domain === 'alarm_control_panel' ? 'alarm' : a.domain}.${a.id}` as Key, hasSpecial = t(special) !== special;
  const label = t(a.label as Key) === a.label ? a.label : t(a.label as Key);
  // a device's own setting (CL-07, DM-09 of the audit of 02.12.2026): the verb and the chosen value, not «Выполнить «Защита от детей» для …»
  if (!hasSpecial && a.id !== 'all_off' && ((a.kind === 'toggle' && typeof value === 'boolean') || ((a.kind === 'select' || a.kind === 'number') && value !== undefined && value !== null))) {
    const what = (t(a.label as Key) === a.label ? a.label : t(a.label as Key)).trim(), one = what === device;
    if (a.kind === 'toggle') return { text: t(value ? (one ? 'confirm.set.on1' : 'confirm.set.on') : (one ? 'confirm.set.off1' : 'confirm.set.off'), { action: what, device }), no: t('confirm.no'), yes: t(value ? 'action.on' : 'action.off'), leak: false };
    const v = a.kind === 'select' && valueText ? valueText(String(value)) : `${String(value)}${a.unit ? ` ${a.unit}` : ''}`;
    return { text: t(one ? 'confirm.set.value1' : 'confirm.set.value', { action: what, device, value: v }), no: t('confirm.no'), yes: t('confirm.set.yes'), leak: false };
  }
  const text = a.id === 'all_off' ? a.question ?? t('confirm.lightsOff', { n: a.entityId.split(',').length }) /* the page counts lamps, not their lights */ : hasSpecial ? t(special, { device }) : label === device ? t('confirm.text.one', { action: label }) : t('confirm.text', { action: label, device });
  return { text, no: t('confirm.no'), yes: hasSpecial ? label : t('confirm.yes'), leak: false };
}

/** How far a sheet follows the finger, in the shell's OWN pixels: the pointer moves in screen pixels, and inside a zoomed shell (a 4K monitor
 *  with a touch layer, ui/panel-size.ts) a length written into a style is multiplied by the zoom again — the sheet ran ahead of the finger. */
export function swipeDelta(clientY: number, startY: number, zoom: number): number {
  const k = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  return Math.max(0, (clientY - startY) / k);
}
/** Whether the toast would lie over the control a person just pressed (1.26.1): a refused «Добавить кнопку» at the foot of a phone's page said its
 *  refusal right over the button for six seconds, so the retry first had to tap the message away. Then the toast says it at the top instead. */
export function rectsMeet(a: { top: number; bottom: number; left: number; right: number }, b: { top: number; bottom: number; left: number; right: number }): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
/** The phone's bottom bar (1.27.0): up to `slots` places; with more, the first `slots - 1` and «Ещё», which holds the rest in their order. */
export function splitBar<T>(items: readonly T[], slots = 5): { bar: T[]; more: T[] } {
  if (items.length <= slots) return { bar: [...items], more: [] };
  const keep = Math.max(1, slots - 1);
  return { bar: items.slice(0, keep), more: items.slice(keep) };
}
