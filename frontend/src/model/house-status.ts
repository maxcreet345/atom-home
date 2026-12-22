/* «Всё ли в порядке?» — the house status strip on Home (release «classic», 11.11.2026; ported unchanged from design 2026, phase 2).
 * Pure: it reads only what the existing models already say (security, heating, the robot vacuum, the devices) and answers with one tone,
 * one sentence and the items that need a person, each with the place a tap opens. Danger before warning; a group of the same kind is one item
 * («3 устройства без связи»). Tested under Node: tests/house-status.test.ts. */
import type { Key, T } from '../i18n/index.ts';
import type { HomeDevice, EntityRef } from './discover.ts';
import type { Security, Hazard, Valve } from './security.ts';
import { openOnes, lostValves, DEAD_BATTERY } from './security.ts';
import { waterShutText, sk, hm } from './security-words.ts';
import type { Heating } from './heating.ts';
import { heatTrouble } from './heating.ts';
import type { Vacuum } from './vacuum.ts';
import { dockWord, errWord, partCare, vacuumAlerts } from './vacuum.ts';
import type { View } from '../runtime/route.ts';

export type StatusTone = 'danger' | 'warn';
/** Every kind the strip knows, in the order it lists them: danger first, then what only needs a look. Gas, smoke and CO stand before the entry
 *  delay, as the banner says them (HOME-25). */
export const KIND_ORDER = ['alarm', 'carAlarm', 'gas', 'smoke', 'co', 'entry', 'leak', 'offline', 'protectLost', 'deadBattery', 'waterShut', 'gasFault', 'boilerError', 'armedOpen', 'alarmLost', 'tamper', 'window', 'pressure', 'carTires', 'heating', 'appliance', 'nolink', 'battery', 'vacuum', 'consumable'] as const;
export type StatusKind = typeof KIND_ORDER[number];
const DANGER: ReadonlySet<StatusKind> = new Set<StatusKind>(['alarm', 'carAlarm', 'entry', 'gas', 'smoke', 'co', 'leak', 'deadBattery', 'offline', 'protectLost']);
/** One thing that needs a person: a chip on the strip. `place` is what a tap opens (null: nothing to open — the house is offline). */
export interface StatusItem { id: string; kind: StatusKind; tone: StatusTone; text: string; place: Partial<View> | null; glyph: string; /** how many things the chip stands for */ count: number }
export interface HouseStatus { tone: 'ok' | StatusTone; title: string; items: StatusItem[] }
export interface StatusInput {
  /** the panel reaches the house */ online: boolean;
  security: Security | null; heating: Heating | null; vacuum: Vacuum | null;
  /** an eBUS boiler module (a house without the heating model): its pressure in bar */ boiler?: { pressure: number | null } | null;
  /** the boiler's own error code (F.28), when it reports one (H-02, audit 12.12.2026) */ boilerError?: string | null;
  /** the house's enabled devices */ devices: HomeDevice[];
  /** a device as a person calls it on Home («Детская · люстра», «Камера у входа») */ nameOf: (d: HomeDevice) => string;
  roomName: (id: string) => string;
  /** silent on purpose, not «без связи» (owner, 23.11.2026): a camera whose lens is closed, an appliance that is on the network only while it is switched on at its body (the air fryer) */ resting?: (d: HomeDevice) => boolean;
  /** the house's protection sensors, read for it even when there is no security model (no Alarmo, or the office's) */ hazards?: Hazard[];
  /** the house has these pages (a chip never leads to a hidden one): security, climate, cleaning */ pages?: ReadonlySet<string>;
  /** a car whose own guard raised the alarm (Tesla's Sentry «panic»; EC-03 of the audit of 02.12.2026), by its name */ carAlarms?: Array<{ id: string; name: string }>;
  /** a car that warns urgently of its tyres (EC-04 of the audit of 02.12.2026): a warning, not a danger */ carTires?: Array<{ id: string; name: string }>;
  /** an appliance card's own fault, in its family's words (the NAS's «сбой системы», a drive gone; DM-06 of the audit of 02.12.2026): a warning, not a danger, with the card a tap opens */
  applianceAlerts?: Array<{ id: string; text: string; place: Partial<View> | null }>;
}
/** Kinds of devices a person relies on: a lamp, a socket, the heating, a lock, the valve, a camera, a safety sensor. A thermometer or a phone's
 *  reading that went quiet is not on the strip (it is in «Устройства → Внимание»); neither is a TV or a media stick — Home Assistant calls
 *  them «unavailable» whenever they are switched off at the wall, and a strip that always says «нет связи» is a strip nobody reads. */
export const CARE_KINDS: ReadonlySet<string> = new Set(['light', 'switch', 'socket', 'climate', 'fan', 'cover', 'lock', 'valve', 'vacuum', 'camera', 'leak', 'opening', 'alarm', 'alarm_panel']);
/** Devices whose battery the house depends on (a phone's battery is its owner's business). */
export const BATTERY_KINDS: ReadonlySet<string> = new Set(['leak', 'opening', 'motion', 'environment', 'climate', 'lock', 'alarm', 'valve', 'cover']);
/** A battery at or under this many percent is «садится». */
export const BATTERY_LOW = 15;
/** A-01 (audit 06.12.2026): at or under this a battery is «села», not «садится» — a valve on it may not close on a leak, a leak or gas sensor may
 *  not raise the alarm. A protection device with such a battery is a danger on the strip, not a battery to buy some day. */
export const BATTERY_DEAD = DEAD_BATTERY;
/** The devices that protect the house: the water valve, a leak sensor, a gas / smoke / CO sensor (`alarm`). */
export const PROTECT_KINDS: ReadonlySet<string> = new Set(['valve', 'leak', 'alarm']);
/** A battery level that is dead: a number (0 is the case that matters, never read as «no level»), at or under BATTERY_DEAD. */
export const batteryDead = (level: number | null | undefined): boolean => typeof level === 'number' && Number.isFinite(level) && level <= BATTERY_DEAD;
const w = (t: T, k: string, p?: Record<string, string | number>) => t(`status.${k}` as Key, p);
const lower = (s: string) => s ? s[0].toLocaleLowerCase() + s.slice(1) : s;
const GLYPH: Record<StatusKind, string> = { alarm: 'danger', carAlarm: 'danger', entry: 'lock', gas: 'flame', smoke: 'flame', co: 'flame', leak: 'water', deadBattery: 'battery', offline: 'offline', protectLost: 'shield', waterShut: 'water', gasFault: 'flame', boilerError: 'flame', armedOpen: 'door', alarmLost: 'shield', tamper: 'warning', window: 'door', pressure: 'flame', carTires: 'car', heating: 'heating', appliance: 'warning', nolink: 'offline', battery: 'battery', vacuum: 'vacuum', consumable: 'vacuum' };

/** The battery of a device, in percent or as «low» (a binary battery sensor), from its own entities; null when it has none or says nothing. */
export function batteryOf(d: Pick<HomeDevice, 'primary' | 'metrics' | 'diagnostics' | 'parameters'>): { low: boolean; level: number | null } | null {
  const all: EntityRef[] = [d.primary, ...(d.metrics ?? []), ...(d.diagnostics ?? []), ...(d.parameters ?? [])].filter(e => e && e.deviceClass === 'battery' && e.available);
  const pct = all.find(e => e.domain === 'sensor' && Number.isFinite(Number(e.state)) && e.state !== '');
  if (pct) { const level = Number(pct.state); return { low: level <= BATTERY_LOW, level }; }
  const flag = all.find(e => e.domain === 'binary_sensor' && (e.state === 'on' || e.state === 'off'));
  return flag ? { low: flag.state === 'on', level: null } : null;
}

/** The strip's answer. Everything a person must act on, in the order of KIND_ORDER; «Всё в порядке» when nothing is. */
export function houseStatus(x: StatusInput, t: T): HouseStatus {
  const items: StatusItem[] = [], has = (p: string) => !x.pages || x.pages.has(p);
  const add = (kind: StatusKind, id: string, text: string, place: Partial<View> | null, count = 1) => items.push({ id: `${kind}:${id}`, kind, tone: DANGER.has(kind) ? 'danger' : 'warn', text, place, glyph: GLYPH[kind], count });
  const security = x.security, sec: Partial<View> | null = has('security') ? { section: 'security' } : { section: 'systems', filter: 'attention' };
  const attention: Partial<View> = { section: 'systems', filter: 'attention' };
  // ---- danger: the alarm, gas / smoke / CO, water, the house out of reach
  for (const c of x.carAlarms ?? []) add('carAlarm', c.id, w(t, 'carAlarm', { name: c.name }), has('car') ? { section: 'car' } : null);
  if (security) {
    const st = security.alarm.state;
    if (st === 'triggered') { const open = openOnes(security)[0]; add('alarm', st, open ? w(t, 'alarmAt', { room: open.room || open.name }) : w(t, 'alarm'), sec); }
    if (st === 'pending') add('entry', st, w(t, 'entry'), sec);
    const wet = security.hazards.filter(h => h.alarm);
    for (const what of ['gas', 'smoke', 'co', 'leak'] as const) { const hs = wet.filter(h => h.what === what); if (hs.length) add(what, hs.map(h => h.id).join(','), hazardText(what, hs, t), sec, hs.length); }
  } else {
    // no security model (no Alarmo): the house's own leak, gas and smoke sensors
    const wet = (x.hazards ?? []).filter(h => h.alarm);
    for (const what of ['gas', 'smoke', 'co', 'leak'] as const) { const hs = wet.filter(h => h.what === what); if (hs.length) add(what, hs.map(h => h.id).join(','), hazardText(what, hs, t), attention, hs.length); }
  }
  if (!x.online) add('offline', 'house', w(t, 'offline'), null);
  // G03 (audit 22.12.2026): a gas, smoke or water sensor, or a valve, that does not answer protects nothing — said by name, not as one of
  // «3 устройства без связи». One whose alarm stands from before (stale) is already told above as that alarm.
  const sensors = security ? security.hazards ?? [] : x.hazards ?? [];
  const unheard: Array<Hazard | Valve> = [...sensors.filter(h => (h.silent && !h.alarm) || h.unconfirmed), ...(security ? lostValves({ ...security, valves: security.valves ?? [] }) : [])];
  // no security panel (no Alarmo, or it has not loaded): the house's own valve that does not answer is the same news
  const lone = security ? [] : x.devices.filter(d => d.kind === 'valve' && !d.primary.available && !x.resting?.(d));
  if (lone.length) add('protectLost', lone.map(d => d.key).join(','), lone.length === 1 ? w(t, 'protectLost1', { place: x.roomName(lone[0].roomId), what: lower(w(t, 'valve')) }) : w(t, 'protectLostN', { n: lone.length }), has('security') ? { section: 'security' } : attention, lone.length);
  // every sensor already told above — as its alarm or as lost — is not counted again as «без связи»
  const told = sensors.filter(h => h.alarm || h.silent || h.unconfirmed);
  const protection = new Set([...unheard.map(p => p.id), ...told.map(h => h.id), ...lone.map(d => d.primary.id)]), protectionDevices = new Set([...unheard, ...told].map(p => p.deviceId).filter(Boolean));
  if (unheard.length) add('protectLost', [...protection].join(','), unheard.length === 1 ? lostText(unheard[0], t) : w(t, 'protectLostN', { n: unheard.length }), has('security') ? { section: 'security', filter: 'sensors' } : attention, unheard.length);
  // W-01 / answer 3 (owner, 12.12.2026): the water kept shut — after a leak or by hand — is a line on Home until it is open again (not in «Отпуск»)
  if (security && !(security.hazards ?? []).some(h => h.alarm && h.kind === 'leak')) { const shut = waterShutText(security, t); if (shut) add('waterShut', (security.valves ?? []).filter(v => v.state === 'closed').map(v => v.id).join(','), shut, has('security') ? { section: 'security', filter: 'sensors' } : attention); }
  // G-02: a gas sensor that says it is faulty guards nothing
  if (security) { const bad = (security.hazards ?? []).filter(h => h.fault && !h.alarm); if (bad.length) add('gasFault', bad.map(h => h.id).join(','), w(t, 'gasFault', { room: bad[0].room || bad[0].name }), sec, bad.length); }
  // ---- warnings: open while guarded, a window open while the heating works, the boiler, the heating's own links
  if (security && ['away', 'guard', 'vacation'].includes(security.alarm.state)) { const open = openOnes(security).filter(g => !g.bypassed); if (open.length) add('armedOpen', open.map(g => g.id).join(','), open.length === 1 ? w(t, 'armedOpen', { room: open[0].room || open[0].name }) : w(t, 'armedOpenN', { n: open.length }), sec, open.length); }
  // SC-24 (audit 02.12.2026): the tile was amber and said it, the strip did not — the alarm panel that does not answer, a sensor's case opened
  if (security?.alarm.state === 'unknown') add('alarmLost', security.alarm.id, w(t, 'alarmLost'), sec);
  if (security) { const opened = security.guarded.filter(g => g.tamper); if (opened.length) add('tamper', opened.map(g => g.id).join(','), opened.length === 1 ? w(t, 'tamperAt', { room: opened[0].room || opened[0].name }) : w(t, 'tamperN', { n: opened.length }), sec, opened.length); }
  const heat = x.heating, climate: Partial<View> = has('climate') ? { section: 'climate' } : attention;
  if (heat && heat.system) { const rooms = heat.rooms.filter(r => r.windows.some(win => win.known && win.open)); if (rooms.length) add('window', rooms.map(r => r.key).join(','), rooms.length === 1 ? w(t, 'windowAt', { room: rooms[0].name }) : w(t, 'windowN', { n: rooms.length }), climate, rooms.length); }
  const pressure = heat ? (heat.boiler.pressureLow ? heat.boiler.pressure ?? 0 : null) : x.boiler?.pressure !== undefined && x.boiler?.pressure !== null && x.boiler.pressure < 1 ? x.boiler.pressure : null;
  if (x.boilerError) add('boilerError', 'boiler', w(t, 'boilerError', { code: x.boilerError }), climate);
  if (pressure !== null) add('pressure', 'boiler', w(t, 'pressure'), climate);
  for (const c of x.carTires ?? []) add('carTires', c.id, w(t, 'carTires', { name: c.name }), has('car') ? { section: 'car', filter: 'service' } : null); // the classic look keeps the eBUS boiler's card on «Климат» (its placement), with or without the heating model
  const heatIds = new Set<string>();
  if (heat) { heatIds.add(heat.thermostat); for (const r of heat.rooms) heatIds.add(r.trv);
    const trouble = heatTrouble(heat); if (trouble.length) { const room = trouble.length === 1 && trouble[0].kind === 'room' ? trouble[0].room.name : null; add('heating', trouble.map(tr => tr.kind === 'room' ? tr.room.key : tr.kind).join(','), room ? w(t, 'heatingAt', { room }) : w(t, 'heating'), climate, trouble.length); } }
  for (const a of x.applianceAlerts ?? []) add('appliance', a.id, a.text, a.place);
  // ---- devices a person relies on that do not answer, as one item; the heating's own are told above
  // the alarm panel itself is told above («Нет связи с охраной»), not twice
  const silent = x.devices.filter(d => !d.primary.available && CARE_KINDS.has(d.kind) && !heatIds.has(d.primary.id) && d.primary.id !== security?.alarm.id && !x.resting?.(d) && !protection.has(d.primary.id) && !(d.haDeviceId && protectionDevices.has(d.haDeviceId)));
  if (silent.length) add('nolink', silent.map(d => d.key).join(','), silent.length === 1 ? w(t, 'nolink1', { name: x.nameOf(silent[0]) }) : w(t, 'nolinkN', { n: silent.length }), silent.length === 1 ? { device: silent[0].key } /* its sheet over the page the strip stands on */ : attention, silent.length);
  // ---- A-01: a protection device whose battery is dead (the valve, a leak / gas / smoke sensor) is a danger, said once, before the plain batteries
  const dead = new Map<string, { name: string; valve: boolean }>();
  for (const d of x.devices) { if (!d.primary.available || !PROTECT_KINDS.has(d.kind)) continue; const b = batteryOf(d); if (b && batteryDead(b.level)) dead.set(d.primary.id, { name: x.nameOf(d), valve: d.kind === 'valve' }); }
  if (security) { for (const v of security.valves ?? []) if (v.state !== 'offline' && batteryDead(v.battery) && !dead.has(v.id)) dead.set(v.id, { name: v.room ? `${v.room} · ${lower(v.name ?? w(t, 'valve'))}` : v.name ?? w(t, 'valve'), valve: true });
    for (const h of security.hazards ?? []) if (!h.silent && batteryDead(h.level) && !dead.has(h.id)) dead.set(h.id, { name: h.room ? `${h.room} · ${lower(h.name)}` : h.name, valve: false }); }
  if (dead.size) { const [id, one] = [...dead][0], dev = x.devices.find(d => d.primary.id === id);
    add('deadBattery', [...dead.keys()].join(','), dead.size === 1 ? w(t, one.valve ? 'deadValve' : 'dead1', { name: one.name }) : w(t, 'deadN', { n: dead.size }), dead.size === 1 && dev ? { device: dev.key } : sec, dead.size); }
  // ---- batteries: the devices', the guarded sensors' «low» flag, the radiator heads' (a dead one is told above, not twice)
  const low = new Map<string, string>();
  for (const d of x.devices) { if (!d.primary.available || !BATTERY_KINDS.has(d.kind) || dead.has(d.primary.id)) continue; const b = batteryOf(d); if (b?.low) low.set(d.primary.id, x.nameOf(d)); }
  if (security) for (const g of [...security.guarded, ...security.hazards] as Array<{ id: string; name: string; room: string; low: boolean }>) if (g.low && !low.has(g.id) && !dead.has(g.id)) low.set(g.id, g.room ? `${g.room} · ${lower(g.name)}` : g.name);
  if (heat) for (const r of heat.rooms) if (r.available && r.battery !== null && r.battery <= BATTERY_LOW && !low.has(r.trv)) low.set(r.trv, w(t, 'trv', { room: r.name }));
  if (low.size) { const [id, name] = [...low][0]; add('battery', [...low.keys()].join(','), low.size === 1 ? w(t, 'battery1', { name }) : w(t, 'batteryN', { n: low.size }), low.size === 1 && x.devices.some(d => d.primary.id === id) ? { device: x.devices.find(d => d.primary.id === id)!.key } : attention, low.size); }
  // ---- the robot vacuum: an error, then a tank or a part due (one item: the worst first, «и ещё N»)
  const v = x.vacuum, clean: Partial<View> = has('cleaning') ? { section: 'cleaning' } : attention;
  if (v && v.available && v.phase !== 'offline') {
    // what happened, in the card's own words («застряла боковая щётка»), not only that something did
    if (v.phase === 'error') add('vacuum', 'error', v.error ? w(t, 'vacCare', { what: lower(errWord(t, v.error)) }) : w(t, 'vacError'), clean);
    const care = vacuumAlerts(v).filter(a => a.key !== 'error' || v.phase !== 'error');
    if (care.length) { const first = care[0], word = first.key === 'due' && first.consumable ? t(`module.vac.${partCare(first.consumable).due}` as Key, { p: lower(t(`module.vac.c.${first.consumable}` as Key)) }) : first.key === 'error' ? errWord(t, v.error!) : first.key === 'dockError' ? t('module.vac.a.dockIs' as Key, { e: lower(dockWord(t, v.dockError!)) }) : t(`module.vac.a.${first.key}` as Key);
      add('consumable', care.map(a => a.consumable ?? a.key).join(','), care.length === 1 ? w(t, 'vacCare', { what: lower(word) }) : w(t, 'vacCareN', { what: lower(word), n: care.length - 1 }), clean, care.length); }
  }
  items.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const tone = items.some(i => i.tone === 'danger') ? 'danger' : items.length ? 'warn' : 'ok';
  return { tone, title: items.length ? w(t, 'attention', { n: items.length }) : w(t, 'ok'), items };
}
const sensorWhat = (d: HomeDevice): Hazard['what'] => d.kind === 'leak' ? 'leak' : d.primary.deviceClass === 'carbon_monoxide' ? 'co' : d.primary.deviceClass === 'smoke' ? 'smoke' : 'gas';
/** «Кухня · датчик газа не отвечает», «Ванная · кран воды не отвечает» */
function lostText(p: Hazard | Valve, t: T): string {
  const hazard = 'what' in p, what = hazard ? sk(t, `sensor.${p.what}`) : lower(p.name ?? w(t, 'valve'));
  const place = [p.room, hazard ? p.spot : null].filter(Boolean).join(', ');
  const text = hazard && p.unconfirmed ? w(t, 'unconfirmed1', { place: place || what, what, t: hm(p.unconfirmed) }) : w(t, 'protectLost1', { place: place || what, what });
  return place ? text : text.slice(text.indexOf('·') + 1).trim().replace(/^./, c => c.toLocaleUpperCase());
}
/** «Протечка · Ванная», «Протечка: 2 места»; a sensor's spot is the owner's own word and stays. */
function hazardText(what: Hazard['what'], hs: Hazard[], t: T): string {
  if (hs.length > 1) return w(t, `${what}N`, { n: hs.length });
  const h = hs[0]; return w(t, `${what}At`, { room: h.room || h.name });
}
