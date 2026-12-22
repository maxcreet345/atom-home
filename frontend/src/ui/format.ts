import type { EntityRef } from '../model/discover.ts';
import type { T, Key } from '../i18n/index.ts';
import { CommandError } from '../runtime/commands.ts';
import type { SaveError } from '../runtime/store.ts';
import { dateFormat, numberFormat } from '../runtime/zone.ts';
export const locales = { ru: 'ru-RU', ro: 'ro-RO', en: 'en-GB' } as const;
export type Lang = keyof typeof locales;
/** What went wrong with a command or a save, as one sentence in the user's language (audit 2026-11-09). Takes whatever was thrown: the panel's
 * own CommandError / SaveError, Home Assistant's plain `{ code, message }` (callService and callWS reject with it, not with an Error), the
 * connection library's numeric codes, an Error, a string. Home Assistant's own words are quoted only where it wrote them for people
 * (a refused service); a parser's or a script's text is never shown, and neither is «[object Object]». */
export function errorText(e: unknown, t: T): string {
  if (e instanceof Error && e.name === 'SaveError') { // by name: importing the store here closed a loop store → config → catalog → appliances → format
    const se = e as SaveError; const k = `save.error.${se.code}` as Key; return t(k) === k ? t('save.error.failed') : t(k); }
  const inner = typeof e === 'object' && e !== null && typeof (e as { error?: unknown }).error === 'object' && (e as { error?: unknown }).error !== null ? (e as { error: unknown }).error : e;
  const o = (typeof inner === 'object' && inner !== null ? inner : {}) as { code?: unknown; message?: unknown };
  const code = typeof e === 'number' ? e : o.code;
  if (e instanceof CommandError && e.code === 'noEffect') return t('ui.noEffect');
  if (e instanceof CommandError || code === 'offline' || code === 1 || code === 3) return t('ui.offline'); // 1 / 3: cannot connect / connection lost (home-assistant-js-websocket)
  if (code === 'access_view_only') return t('access.viewOnly' as Key);
  if (code === 'access_viewing_as') return t('access.viewingAs.blocked' as Key); // «Посмотреть глазами»: the panel is shown as another person's, nothing it presses is sent // this screen's role does not press it (model/access.ts): nothing was sent
  if (code === 'unauthorized' || code === 'not_allowed' || code === 2) return t('error.unauthorized');
  if (code === 'timeout') return t('error.timeout');
  if (code === 'not_found' || code === 'unknown_command' || code === 'not_supported') return t('error.notFound');
  const said = typeof o.message === 'string' ? o.message.trim() : '';
  // U-05 (audit 12.12.2026): HA's own reason is English («Valve battery low…»); on a Russian or Romanian panel the person gets plain words instead
  if ((code === 'service_validation_error' || code === 'home_assistant_error') && said) return t('error.plainOnly' as Key) === '1' && /^[\x00-\x7F]*$/.test(said) ? t((code === 'service_validation_error' ? 'error.notAccepted' /* T12 (audit 22.12.2026): HA rejected what was asked — no device failed to answer */ : 'error.deviceNoAnswer') as Key) : t('error.refused', { reason: said });
  return t('error.command');
}
/** Always this many decimals, «4,0 kW»: a figure that changes keeps its width and does not jump. Not a number is «—», never «0».
 * The formatters are the cached ones of runtime/zone.ts: a redraw prints hundreds of numbers and must not build an `Intl` object for each. */
export const numFixed = (v: number, lang: Lang, digits: number) => Number.isFinite(v) ? numberFormat(locales[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(Number(v.toFixed(digits)) || 0) : '—';
export const num = (v: number | null | undefined, lang: Lang, digits = 1) => v === null || v === undefined || !Number.isFinite(v) ? '—' : numberFormat(locales[lang], { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number(v.toFixed(digits)) || 0); // rounded first: −0.3 at no decimals is 0, not «-0»
/** Human state of an entity: translated for known states, raw otherwise; never invents a value. */
/** UX-05 of the audit of 17.11.2026: a unit in the panel's language («кВт·ч», «бар», «кг»), not Home Assistant's «kWh», «bar», «kg»; an unknown one as it is. */
export function unitWord(code: string, t: T): string { const k = `ep.unit.${code.toLowerCase()}` as Key, s = t(k); return s === k ? code : s; }
export function stateText(e: EntityRef, t: T, lang: Lang): string {
  if (!e.available) return t('state.unavailable');
  // a leak sensor that has not reported yet is calm (decided earlier, tests/house-status.test.ts): «ждёт первого срабатывания», as «Безопасность» with Alarmo says, not a grey «Нет данных» (critique 19.11.2026)
  if (e.state === 'unknown' && e.domain === 'binary_sensor' && e.deviceClass === 'moisture') return t('sec.waitFirst' as Key);
  if (e.state === 'unknown') return t('state.unknown');
  if (e.domain === 'climate') { const key = `state.${e.state}` as Key; const mode = t(key) === key ? e.state : t(key); const cur = typeof e.attributes.current_temperature === 'number' ? ` · ${num(e.attributes.current_temperature, lang)}°` : ''; return `${mode}${cur}`; }
  // a moment in time is told as one («9 окт., 21:11»), not as the UTC string Home Assistant stores
  if (e.domain === 'sensor' && e.deviceClass === 'timestamp') { const at = Date.parse(e.state); if (Number.isFinite(at)) return dateFormat(locales[lang], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(new Date(at).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}) }).format(at); }
  if (e.domain === 'sensor' || (e.domain === 'binary_sensor' && e.deviceClass === null)) { if (Number.isFinite(Number(e.state))) return `${num(Number(e.state), lang, e.unit === '%' || e.unit === 'ppm' || e.unit === 'W' ? 0 : 1)}${e.unit === '°C' ? '°' /* «21,5°» as on the tiles (critique 19.11.2026) */ : e.unit ? ' ' + unitWord(e.unit, t) : ''}`; }
  if (e.domain === 'binary_sensor') { const on = e.state === 'on'; if (e.deviceClass === 'moisture') return on ? t('state.wet') : t('state.dry'); if (['opening', 'door', 'window', 'garage_door'].includes(e.deviceClass ?? '')) return on ? t('state.open') : t('state.closed'); if (['motion', 'occupancy', 'presence'].includes(e.deviceClass ?? '')) return on ? t('state.detected') : t('state.clear'); if (e.deviceClass === 'tamper') return on ? t('state.tampered') : t('state.tamperOk'); /* a case contact is not a switch: «Выключено» said nothing */ if (e.deviceClass === 'vibration') return on ? t('state.vibration') : t('state.still'); return on ? t('state.on') : t('state.off'); }
  if (e.domain === 'weather') { const k = `clock.weather.${e.state}` as Key; if (t(k) !== k) return t(k); } // H-1: «облачно», not HA's «cloudy»
  if (e.domain === 'cover') return t((`state.${e.state}`) as Key);
  if (e.domain === 'camera' && (e.state === 'idle' || e.state === 'streaming')) return t('ui.online'); // «На связи», as «Безопасность» counts it; not HA's «Ожидание» (critique 19.11.2026)
  if (e.domain === 'vacuum') { const b = typeof e.attributes.battery_level === 'number' ? ` · ${num(e.attributes.battery_level, lang, 0)}%` : ''; const own = `module.vac.s.${e.state}` as Key, k = `state.${e.state}` as Key; /* the vacuum card's own words everywhere («Ждёт команды», not «Ожидание»; critique 19.11.2026) */ const mine = t(own); return `${mine !== own && !mine.includes('{') ? mine : t(k) === k ? e.state : t(k)}${b}`; }
  if (e.domain === 'media_player') { const k = `state.${e.state}` as Key; const title = typeof e.attributes.media_title === 'string' && e.attributes.media_title.trim() ? ` · ${e.attributes.media_title.trim()}` : ''; return `${t(k) === k ? e.state : t(k)}${title}`; }
  if (e.domain === 'light' && e.state === 'on' && typeof e.attributes.brightness === 'number') return `${t('state.on')} · ${Math.round(e.attributes.brightness / 2.55)}%`;
  const k = `state.${e.state}` as Key; return t(k) === k ? e.state : t(k);
}
export const isOn = (e: EntityRef) => ['on', 'playing', 'heat', 'cool', 'heat_cool', 'auto', 'cleaning', 'open', 'opening', 'unlocked', 'armed_away', 'armed_home'].includes(e.state);
export function co2Level(ppm: number | null, t: T): { label: string; tone: 'calm' | 'warning' | 'danger' | 'muted' } {
  if (ppm === null) return { label: t('overview.nothing'), tone: 'muted' };
  if (ppm < 800) return { label: t('co2.fresh'), tone: 'calm' };
  if (ppm < 1200) return { label: t('co2.ok'), tone: 'calm' };
  if (ppm < 2000) return { label: t('co2.stale'), tone: 'warning' };
  return { label: t('co2.bad'), tone: 'danger' };
}
export const iconOfKind: Record<string, string> = { light: 'light', switch: 'power', socket: 'socket', climate: 'heating', fan: 'fan', cover: 'blinds', lock: 'lock', vacuum: 'vacuum', media: 'media', camera: 'camera', weather: 'air', environment: 'thermo', energy: 'energy', leak: 'water', opening: 'door', motion: 'motion', alarm: 'warning', valve: 'water', alarm_panel: 'shield', person: 'person', measurement: 'systems' };

/** `Name · Room`, unless the owner already named the card after its room (e.g. «Термометр · Кухня»). */
export function withRoom(name: string, room: string): string { const n = name.trim(), r = room.trim(); return !r || n.toLowerCase().endsWith(r.toLowerCase()) ? n : `${n} · ${r}`; }
/** A control whose command is on its way stays in the page's focus order: never `disabled` (the browser would drop the keyboard focus to the
 * page and a remote would have nowhere to press), but marked — `aria-disabled` + `aria-busy` — and its handler ignores the press (the runner
 * drops a second command anyway). `offline` (the house is unreachable) marks it the same way without «busy»; there the press still goes
 * through, so that the runner says «Нет связи с домом». A real `disabled` is kept for a device that is not there. */
export const held = (pending?: boolean, offline?: boolean): { 'aria-disabled'?: 'true'; 'aria-busy'?: 'true' } => pending ? { 'aria-disabled': 'true', 'aria-busy': 'true' } : offline ? { 'aria-disabled': 'true' } : {};
/** A device nobody named arrives called by its entity id («fan.office_fan»): it is shown by its kind, as «Настройка» does — never by the id. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;
/** A device's name for a screen reader: without the model in brackets and said once — HA's «Прихожая · Свет (реле в выключателе) Прихожая · Свет»
 *  is «Прихожая · Свет». */
export const plainName = (name: string): string => { const n = name.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  for (let i = n.indexOf(' '); i > 0; i = n.indexOf(' ', i + 1)) { const left = n.slice(0, i).trim(), right = n.slice(i + 1).trim(); if (left && right === left) return left; }
  return n; };
/** A relay's or a plug's own setting names its options alike in different senses («state» is how the wall switch drives it, or when its light
 *  glows): such a select's option is said by the setting its entity is (`…_switch_type`, `…_light_mode`); null for any other option. */
export const settingOption = (o: string, t: T, entityId?: string): string | null => { const g = entityId?.match(/_(switch_type|light_mode|indicator_mode)(?:_l\d+)?$/)?.[1]; if (!g) return null; const k = `mode.${g === 'indicator_mode' ? 'light_mode' : g}.${o.toLowerCase().replace(/[\s-]+/g, '_')}` as Key; return t(k) !== k ? t(k) : null; };
export const shownName = (name: string, kind: string, t: T) => ENTITY_ID.test(name.trim()) ? t(`kind.${kind}` as Key) : name;
/** Watts as the panel writes them (1.27.0: the tile and the sheet's big number alike): «290 Вт», «1,25 кВт» — the units of «Энергия»
 *  (`ep.unit.w`, `ep.unit.kw`), never HA's raw «W». */
export const wattsText = (watts: number, t: T, lang: Lang): string => Math.abs(watts) >= 1000 ? `${num(watts / 1000, lang, 2)} ${t('ep.unit.kw' as Key)}` : `${num(watts, lang, 0)} ${t('ep.unit.w' as Key)}`;
/** A power reading in watts (its own unit W or kW), or null when the entity is no power reading or says nothing. */
export const powerWatts = (e: Pick<EntityRef, 'deviceClass' | 'unit' | 'state' | 'available'>): number | null => {
  if (!e.available || !(e.deviceClass === 'power' || e.unit === 'W' || e.unit === 'kW')) return null;
  const v = Number(e.state); return e.state !== '' && Number.isFinite(v) ? v * (e.unit === 'kW' ? 1000 : 1) : null;
};
/** The big number of a sheet: a power reading in the panel's own units, anything else as its state says it. */
export const bigReading = (e: EntityRef, t: T, lang: Lang): string => { const w = powerWatts(e); return w === null ? stateText(e, t, lang) : wattsText(w, t, lang); };
/** A device's name under its room's own header (1.27.0, the rule of `roomBeside`): a leading «<room> · » goes, as does a trailing « · <room>» —
 *  «Ванная · Вентилятор» under «Ванная» is «Вентилятор», and HA's doubled «Склад · Вытяжка Склад · Вытяжка» is «Вытяжка». Only the room as a
 *  whole word before or after a separator; a name that would be left empty keeps it. */
export const nameUnderRoom = (name: string, room: string | null | undefined): string => {
  const n = name.trim(), r = (room ?? '').trim(); if (!r) return n;
  const rl = r.toLowerCase();
  let out = n;
  for (const sep of [' · ', ' — ', ' – ', ' - ', ': ']) {
    const o = out.toLowerCase();
    if (o.startsWith(rl + sep) && out.length > r.length + sep.length) { out = out.slice(r.length + sep.length).trim(); break; }
    if (o.endsWith(sep + rl) && out.length > r.length + sep.length) { out = out.slice(0, out.length - r.length - sep.length).trim(); break; }
  }
  // HA's own doubling — the device's name, then its entity's that says the room again: «Вытяжка Склад · Вытяжка» is «Вытяжка»
  const inner = ` ${rl} · `, at = out.toLowerCase().indexOf(inner);
  if (at > 0) { const a = out.slice(0, at).trim(), b = out.slice(at + inner.length).trim(); if (a && a.toLowerCase() === b.toLowerCase()) return a; }
  return out;
};
/** The room to say beside a device's kind or state, or '' when the device's own name already says it — at its end («Камера · Компьютерная») or at
 *  its start («Компьютерная · Камера (C700)», 1.26.1): a head or a tile never repeats the room. At the start only as a whole word («Зал», not «Зальная»). */
export const roomBeside = (name: string, room: string | null | undefined): string => {
  const r = (room ?? '').trim(), n = name.trim().toLowerCase(), l = r.toLowerCase();
  if (!r) return '';
  return n.endsWith(l) || (n.startsWith(l) && !/^[\p{L}\p{N}]/u.test(n.slice(l.length))) ? '' : r;
};
