/* What the Security tile and panel say (docs/SECURITY.md): pure, so it is tested under Node. */
import type { Key, T } from '../i18n/index.ts';
import { allShut, lostValves, openOnes, silentOnes, countdown, valveLabel, valveDead, valveTrouble, waterShut, DEAD_BATTERY, type DevInfo, type Guarded, type Hazard, type Security, type Valve } from './security.ts';
import { zoneOption, houseDay, houseIso } from '../runtime/zone.ts';
/** «21:22» by the house's clock (the same in every language of the panel); a day that is not today gets its date: «10.12 21:22» */
export const hm = (ms: number, now: number = Date.now()): string => { const time = new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zoneOption() });
  if (houseDay(ms) === houseDay(now)) return time; const d = String(houseDay(ms)); return `${d.slice(-2)}.${d.slice(-4, -2)} ${time}`; };
/** a valve that closed with the leak (5 s before it to 2 min after it), or one whose time is only HA's restart — not one shut by hand at another time */
export const closedByLeak = (s: Pick<Security, 'leak'>, v: Pick<Valve, 'since'>): boolean => !!s.leak && (v.since === null || (v.since >= s.leak.at - 5000 && v.since <= s.leak.at + 120000));
/** W-01 / answer 3 (owner, 12.12.2026): the water kept shut, in one line — «Вода перекрыта после протечки в 21:22 · Кухня, раковина» when the
 *  house's leak automation shut it, «Кран горячей воды (Кухня) закрыт с 14:05» when one valve was closed by hand, «Вода перекрыта с …» for all.
 *  Null when nothing is shut (or «Отпуск» keeps it shut on purpose). A time that is only HA's restart is not said. */
export function waterShutText(s: Security, t: T): string | null {
  const shut = waterShut(s); if (!shut.length) return null;
  const firstClosed = Math.min(...shut.map(v => v.since ?? Infinity)), leak = s.leak && shut.some(v => closedByLeak(s, v)) ? s.leak : null;
  if (leak) return sk(t, 'say.waterShutLeak', { t: hm(leak.at), place: leak.place ? ` · ${leak.place}` : '' });
  const when = Number.isFinite(firstClosed) ? hm(firstClosed) : null, all = shut.length === s.valves.length;
  if (all && s.valves.length > 1 || all && !shut[0].name) return when ? sk(t, 'say.waterShut', { t: when }) : sk(t, 'say.waterShutNoTime');
  const v = shut[0], name = `${valveLabel(v, sk(t, 'valveName'))}${s.valves.length > 1 && v.room ? ` (${v.room})` : ''}`;
  return when ? sk(t, 'say.valveShut', { name, t: when }) : sk(t, 'say.valveShutNoTime', { name });
}
export const sk = (t: T, k: string, p?: Record<string, string | number>) => t(`sec.${k}` as Key, p);
const isHazard = (x: Guarded | Hazard): x is Hazard => 'what' in x;
/** Sentences one after another for a screen reader: a full stop between them, but none after a part that already ends with its own mark
 * («Тревога!», «Water leak!») — never «Тревога!. Сработала охрана». */
export const joined = (...parts: string[]): string => parts.map(p => p.trim()).filter(Boolean).map((p, i, all) => i === all.length - 1 || /[.!?…:;]$/.test(p) ? p : `${p}.`).join(' ');
/** A refusal under the buttons, one sentence with one colon: «Не получилось: Нет связи с домом»; a reason that carries its own colon
 * («Дом отклонил команду: …») already says that it did not work and stands alone. */
export const failLine = (prefix: string, reason: string): string => reason.includes(':') ? reason : `${prefix}: ${reason}`;
/** W03 (audit 22.12.2026): what the card may say about a leak that still has water running — never that it is being shut: nothing here has
 *  confirmed it. With the house's automation off, the person is told at once. */
const leakKey = (s: Security, now: number = Date.now() + (s.skew ?? 0)): string => allShut(s) ? (s.valves.length > 1 ? 'say.leakShutN' : 'say.leakShut') : !s.valves.length ? 'say.leakNoValve' : s.shutoff === false ? 'say.leakManual'
  : now - leakFrom(s, now) > SHUT_WAIT_MS ? 'say.leakLate' /* the wait is over and water still runs: the header says what to do — on «Охрана» there is no takeover to say it */ : 'say.leak';
/** When the standing leak began, as the panel knows it. */
export const leakFrom = (s: Security, now: number = Date.now() + (s.skew ?? 0)): number => Math.min(now, ...s.hazards.filter(h => h.kind === 'leak' && h.alarm).map(h => h.seen ?? h.since ?? now));
/** How long the house is given to close a valve before the panel says it did not. */
export const SHUT_WAIT_MS = 90000;
/** Each valve's own answer while water is detected, until every one is shut: only `closed` is «закрыт»; one that is not after SHUT_WAIT_MS, or
 *  does not answer, is to be shut by hand. */
export function leakValves(s: Security, t: T, now: number = Date.now() + (s.skew ?? 0)): string[] {
  const wet = s.hazards.filter(h => h.kind === 'leak' && h.alarm); if (!wet.length || !s.valves.length || allShut(s)) return [];
  const late = now - leakFrom(s, now) > SHUT_WAIT_MS, many = s.valves.length > 1;
  return s.valves.map(v => { const label = valveLabel(v, sk(t, 'valveName')), name = `${label}${many && v.room ? ` (${v.room})` : ''}`;
    if (v.state === 'offline') return t('take.lostValve' as Key, { name });
    if (v.state === 'closed') return t('take.valveShut' as Key, { name });
    if (late) return t('take.stuckValve' as Key, { name });
    return t(`take.valve${v.state === 'open' ? 'Open' : v.state === 'moving' ? 'Moving' : 'Unknown'}` as Key, { name }); });
}
/** an alarm of gas, smoke or carbon monoxide comes before water */
const hazardNow = (s: Security) => s.hazards.find(h => h.alarm && h.kind === 'gas') ?? s.hazards.find(h => h.alarm) ?? null;
export function stateWord(s: Security, t: T): string {
  const st = s.alarm.state, hz = hazardNow(s);
  if (hz) return sk(t, `st.${hz.what}`);
  if (st === 'triggered') return sk(t, 'st.triggered');
  if (st === 'pending') return sk(t, 'st.pending');
  if (st === 'arming') return sk(t, 'st.arming');
  if (st === 'unknown') return sk(t, 'st.unknown');
  if (st === 'disarmed') return s.vacation?.on ? sk(t, 'st.vacationOff') : sk(t, 'st.disarmed');
  return sk(t, `st.${st}`);
}
/** The tile has room for one word: «Снято», «Не дома», «Охрана», «Отпуск», «Тревога!»; while a delay runs the word carries its seconds («Вход 0:18»). */
export function tileWord(s: Security, t: T, left: number | null = null): string {
  const st = s.alarm.state; if (s.hazards.some(h => h.alarm)) return stateWord(s, t);
  if (st === 'pending' || st === 'arming') return `${sk(t, `tile.${st}`)}${left !== null ? ` ${countdown(left)}` : ''}`; // a no-break space: the seconds never fall onto a line of their own
  // W-01: «Снято» said nothing while the water stood shut after a leak; the tile says the water (not in «Отпуск», where that is the plan)
  if (st === 'disarmed' && waterShut(s).length) return sk(t, allShut(s) ? 'tile.waterShut' : 'tile.valveShut');
  return st === 'disarmed' ? sk(t, 'tile.disarmed') : stateWord(s, t);
}
/** «входная дверь», «левое окно · Гостиная», «датчик газа · Кухня» */
export const where = (g: Guarded | Hazard, t: T): string => isHazard(g) ? `${sk(t, `sensor.${g.what}`)}${g.spot ? ` (${g.spot})` : ''}${g.room ? ` · ${g.room}` : ''}`
  : g.kind === 'door' ? sk(t, 'door') : `${g.name.toLowerCase().includes('окн') || g.name.toLowerCase().includes('window') ? g.name.toLowerCase() : sk(t, 'window')} · ${g.room}`;
/** One sentence under the state. An alarm first, then what is open, then a sensor that does not answer — never «Дверь и окна закрыты» with one. */
export function sentence(s: Security, t: T, home: number, guests: boolean): string {
  const hz = hazardNow(s), st = s.alarm.state;
  // SC-02 (audit 02.12.2026): water or gas while the alarm itself went off or counts its entry delay — the hazard comes first, the alarm is said too
  // (it said «Протечка!» only, and the alarm that went off was nowhere in the words)
  if (hz && (st === 'triggered' || st === 'pending')) return joined(hazardSentence(s, t, hz), sk(t, st === 'triggered' ? 'say.triggered' : 'say.pendingToo'));
  return hz ? hazardSentence(s, t, hz) : calmSentence(s, t, home, guests);
}
function hazardSentence(s: Security, t: T, hz: Hazard): string {
  const at = (h: Hazard) => `${h.room || h.name}${h.spot ? `, ${h.spot}` : ''}`;
  if (hz.stale) return joined(hz.what !== 'leak' ? sk(t, `say.${hz.what}`, { room: at(hz) }) : sk(t, leakKey(s), { room: at(hz) }), sk(t, 'say.stale'));
  if (hz && hz.what !== 'leak') return sk(t, `say.${hz.what}`, { room: at(hz) });
  // «Кран воды закрыт» with one valve, «Краны воды закрыты» once every one of several is shut
  return sk(t, leakKey(s), { room: at(hz) });
}
function calmSentence(s: Security, t: T, home: number, guests: boolean): string {
  const open = openOnes(s), tamper = s.guarded.find(x => x.tamper), silent = silentOnes(s);
  if (s.alarm.state === 'triggered') return open.length ? sk(t, 'say.opened', { what: where(open[0], t) }) : sk(t, 'say.triggered');
  if (tamper) return sk(t, 'say.tamper', { what: where(tamper, t) });
  if (s.alarm.state === 'pending') return sk(t, 'say.pending');
  if (s.alarm.state === 'arming') return open.length ? sk(t, 'say.armingOpen', { what: where(open[0], t) }) : sk(t, 'say.arming');
  if (open.length) return open.length === 1 ? sk(t, 'say.open1', { what: where(open[0], t) }) : sk(t, 'say.openN', { n: open.length });
  // a water valve that does not answer would not shut a leak: said before the sensors that went quiet (SC-11)
  const lost = lostValves(s);
  if (lost.length) return lost.length === 1 ? sk(t, 'say.silent1', { what: valveWhere(lost[0], t) }) : sk(t, 'say.valvesLost', { n: lost.length });
  // A-01 (audit 06.12.2026): a valve with a dead battery answers but may not close — said like a lost one, before the quiet sensors
  const dead = s.valves.filter(valveDead);
  if (dead.length) return t('fx.say.valveDead' as Key, { what: valveWhere(dead[0], t) });
  // W-01: the water kept shut after a leak (or by hand) is said instead of «Дверь и окна закрыты» — the house looked like any other day
  const shut = waterShutText(s, t); if (shut) return shut;
  if (silent.length) return silent.length === 1 ? sk(t, 'say.silent1', { what: where(silent[0], t) }) : sk(t, 'say.silentN', { n: silent.length });
  if (guests && !home) return sk(t, 'say.guests');
  return sk(t, 'say.closed');
}
/** «кран воды · Ванная», «кран горячей воды · Кухня»: a valve as the sentence names it */
const valveWhere = (v: Valve, t: T): string => { const n = valveLabel(v, sk(t, 'valveName')); return `${n.charAt(0).toLowerCase()}${n.slice(1)}${v.room ? ` · ${v.room}` : ''}`; };
/** What is wrong with a sensor that still answers, in words beside its state («закрыто · слабый сигнал»; SC-17): the case opened, the battery, the radio. */
export const faultWords = (info: Pick<DevInfo, 'low' | 'signal'> & Partial<Pick<DevInfo, 'lqi' | 'dbm'>> & { level?: number | null }, tamper: boolean | null, t: T): string[] =>
  [tamper ? sk(t, 'tamper') : '', typeof info.level === 'number' && info.level <= DEAD_BATTERY ? t('fx.batteryDead' as Key) /* A-01: «батарея села», not «садится» */ : info.low ? sk(t, 'fault.battery') : '', info.signal === 'weak' ? weakWord(info, t) : ''].filter(Boolean);
const c4 = (t: T, k: string, p?: Record<string, string | number>) => t(`c4a.${k}` as Key, p);
/** a dBm figure with a real minus: «−87» */
const dbmText = (v: number) => String(Math.round(v)).replace('-', '\u2212');
/** U-12 (audit 12.12.2026): a weak radio with its number — «слабый сигнал (LQI 40)», «слабый сигнал (−87 дБм)»; without a number as before. */
export function weakWord(info: Partial<Pick<DevInfo, 'lqi' | 'dbm'>>, t: T): string {
  if (typeof info.lqi === 'number' && Number.isFinite(info.lqi)) return c4(t, 'weak.lqi', { v: Math.round(info.lqi) });
  if (typeof info.dbm === 'number' && Number.isFinite(info.dbm)) return c4(t, 'weak.dbm', { v: dbmText(info.dbm) });
  return sk(t, 'fault.weak');
}
/** The radio's row of a sensor's details: «Слабый · LQI 40», «Нормальный · −77 дБм», the word alone without a number. */
export function signalRow(info: Pick<DevInfo, 'signal'> & Partial<Pick<DevInfo, 'lqi' | 'dbm'>>, t: T): string {
  const w = info.signal ? sk(t, `sig.${info.signal}`) : '';
  if (typeof info.lqi === 'number' && Number.isFinite(info.lqi)) return c4(t, 'sig.lqi', { w, v: Math.round(info.lqi) });
  if (typeof info.dbm === 'number' && Number.isFinite(info.dbm)) return c4(t, 'sig.dbm', { w, v: dbmText(info.dbm) });
  return w;
}
/** The battery a sensor takes, by its model — only where the house's own records say it (book/03-devices: SNZB-04P CR2032, SNZB-04PR2 CR2477);
 *  any other model: null, and the advice says only «замените батарейку». */
export function batteryOf(model: string | null | undefined, modelId?: string | null): string | null {
  const m = `${modelId ?? ''} ${model ?? ''}`;
  if (/\bSNZB-04PR2\b/i.test(m)) return 'CR2477';
  if (/\bSNZB-04P\b/i.test(m)) return 'CR2032';
  return null;
}
/** «Слабый сигнал (LQI 40) — переставьте ближе или замените батарейку CR2032» (the battery's type only when the model tells it). */
export function weakAdvice(info: Pick<DevInfo, 'model'> & Partial<Pick<DevInfo, 'lqi' | 'dbm' | 'modelId'>>, t: T): string {
  const b = batteryOf(info.model, info.modelId);
  return `${weakWord(info, t)} — ${b ? c4(t, 'weak.adviceBattery', { b }) : c4(t, 'weak.advice')}`;
}
/** A group's summary: «Всё закрыто · 10»; with something open, alarmed or silent «Внимание: 2 из 10»; when everything is closed (or calm) and only
 *  a battery, a radio or a case needs a look, it says so beside «всё закрыто» instead of an «Внимание» that contradicts it (SC-17). */
export function groupSummary(t: T, doors: boolean, x: { n: number; bad: number; faults: number; /** U08: with one fault, which device and what: «Левое окно кухни: слабый сигнал» */ one?: string | null; /** W01: the water group's sensors and valves by what they said */ water?: { dry: number; pending: number; open: number } }): string {
  // W01 (audit 22.12.2026): with a sensor that has given no reading «Всё в порядке» would vouch for it — the group says what each part answered
  const pending = x.water?.pending ? sk(t, 'sum.pending', { n: x.water.pending }) : '';
  if (x.bad) return [sk(t, 'sum.bad', { k: x.bad, n: x.n }), pending].filter(Boolean).join(' · ');
  if (pending) return [x.water!.dry ? sk(t, 'sum.dry', { n: x.water!.dry }) : '', pending, x.water!.open ? sk(t, 'sum.valvesOpen', { n: x.water!.open }) : '', x.faults ? x.one || sk(t, 'sum.faults', { k: x.faults }) : ''].filter(Boolean).join(' · ');
  if (x.faults === 1 && x.one) return sk(t, doors ? 'sum.closedOne' : 'sum.okOne', { n: x.n, one: x.one });
  if (x.faults) return sk(t, doors ? 'sum.closedFaults' : 'sum.okFaults', { n: x.n, k: x.faults });
  return doors ? sk(t, 'sum.closed', { n: x.n }) : sk(t, 'sum.ok', { n: x.n });
}
/** The devices' heading: an alarm, what is open and what does not answer; «всё закрыто» only when every sensor answers and is closed. */
export function devicesWord(s: Security, t: T): string {
  if (s.hazards.some(h => h.alarm)) return sk(t, 'hazardNow');
  const open = openOnes(s).length, silent = silentOnes(s).length;
  return [open ? sk(t, 'openN', { n: open }) : '', silent ? sk(t, 'silentN', { n: silent }) : ''].filter(Boolean).join(' · ') || sk(t, 'allClosed');
}
/** What a door or a window says now. */
export const guardedNow = (g: Guarded, t: T, time: string): string => g.open === null ? sk(t, 'silent') : g.open ? (time ? sk(t, 'openSince', { t: time }) : t(`c4a.${g.kind === 'door' ? 'door' : 'window'}.open` as Key) /* U-12: a time that was only HA's restart is not said */) + (g.bypassed ? ` · ${sk(t, 'bypassed')}` : '') : sk(t, 'closed');
/** U-12: what a door or a window says in «Безопасность → Датчики», with since when — «закрыта · с 19:32», «открыто с 08:10», a day that is not
 *  today with its date («с 12.12 06:40»); no time when it is not known (only HA's restart). A door is «она», a window «оно». */
export function guardedSince(g: Guarded, t: T, now: number = Date.now()): string {
  if (g.open === null) return sk(t, 'silent');
  const k = g.kind === 'door' ? 'door' : 'window', time = g.since !== null ? hm(g.since, now) : null;
  const word = g.open ? (time ? c4(t, `${k}.openSince`, { t: time }) : c4(t, `${k}.open`)) : time ? c4(t, `${k}.closedSince`, { t: time }) : c4(t, `${k}.closed`);
  return word + (g.open && g.bypassed ? ` · ${sk(t, 'bypassed')}` : '');
}
/** What a gas, smoke or water sensor says now: a silent one «не отвечает», never «сухо»; only a leak sensor that has not reported yet «ждёт первого срабатывания». */
/** «проверен 13.12» after a wet check in the test mode (answers 4–5) */
const checkedTail = (h: Hazard, t: T) => h.checked ? ` · ${sk(t, 'checkedOn', { d: houseIso(h.checked).slice(5, 10).split('-').reverse().join('.') })}` : '';
export const hazardWord = (h: Hazard, t: T): string => h.kind === 'leak' && h.alarm === false && h.checked ? sk(t, 'dry') + checkedTail(h, t) : h.stale ? sk(t, h.what === 'leak' ? 'staleLeak' : h.what === 'gas' ? 'staleGas' : 'staleSmoke') : h.alarm ? sk(t, `${h.what}Now`) : h.fault ? sk(t, 'gasFault') : h.preheat ? sk(t, 'gasPreheat') : h.unconfirmed ? sk(t, 'unconfirmed', { t: hm(h.unconfirmed) }) : h.alarm === false ? sk(t, h.kind === 'leak' ? 'dry' : 'calmGas') : h.silent ? sk(t, 'silent') : sk(t, 'waitFirst');
export const hazardName = (h: Hazard, t: T): string => `${sk(t, h.what)}${h.spot ? ` · ${h.spot}` : ''}`;
/** Arming is one tap, unless a sensor does not answer: then the panel says which one the guard will not see and asks. */
export function armWarning(s: Security, t: T): string | null {
  const silent = silentOnes(s); if (!silent.length) return null;
  return silent.length === 1 ? sk(t, 'ask.armSilent1', { what: where(silent[0], t) }) : sk(t, 'ask.armSilentN', { n: silent.length });
}
/** W-18 (audit 12.12.2026, answer 18 = A): ONE valve card everywhere — «Безопасность → Датчики → Вода», the room page and the valve's sheet say
 *  the very same words and offer the same buttons. `line` is what «Безопасность» says after the valve's name (lowercase): while a leak sensor of
 *  its room is wet «закрыт из-за протечки», shut by the house's leak automation «закрыт после протечки в 21:22 — откройте кнопкой», in «Отпуск»
 *  «закрыт · отпуск», right after HA's restart «уточняется…», and «Кран не отвечает»; a dead battery adds « · батарея села — может не закрыться».
 *  `canOpen` / `canClose`: which one button the valve offers — closing is one tap, opening asks (`valveOpenAsk`); `moving`: it is turning, the
 *  button waits; neither while it is «уточняется…» or does not answer (a command would be dropped). `exercise`: the weekly exercise, house-wide. */
export interface ValveWords { line: string; why: 'wet' | 'leak' | 'vacation' | null; tone: 'ok' | 'warn' | 'muted'; canOpen: boolean; canClose: boolean; moving: boolean; exercise: string | null }
export function valveWords(s: Security, v: Valve, t: T): ValveWords {
  const vs = v.state, vac = !!s.vacation?.on;
  const wet = vs === 'closed' && !vac && s.hazards.some(h => h.kind === 'leak' && h.alarm && (!v.room || !h.room || h.room === v.room || s.valves.length === 1));
  const why: ValveWords['why'] = vs !== 'closed' ? null : vac ? 'vacation' : wet ? 'wet' /* U-06: while it is wet the valve is shut on purpose, not «откройте кнопкой» */ : s.leak && closedByLeak(s, v) ? 'leak' /* W-18: why it is closed */ : null;
  const base = vs === 'closed' ? (why === 'vacation' ? sk(t, 'valveClosedVac') : why === 'wet' ? sk(t, 'valveClosedWet') : why === 'leak' ? sk(t, 'valveClosedLeak', { t: hm(s.leak!.at) }) : sk(t, 'valveClosed'))
    : vs === 'checking' ? sk(t, 'valveChecking') /* W-07: right after a restart */ : vs === 'open' ? sk(t, 'valveOpen') : vs === 'moving' ? sk(t, 'valveMoving') : vs === 'offline' ? sk(t, 'valveOffline') : sk(t, 'noData');
  const line = valveDead(v) ? `${base} · ${t('fx.valveDead' as Key)}` /* A-01 (audit 06.12.2026) */ : base;
  const tone = valveTrouble(s, v) ? 'warn' : vs === 'open' || vs === 'closed' ? 'ok' : 'muted';
  return { line, why, tone, canOpen: vs === 'closed', canClose: vs === 'open' || vs === 'moving' || vs === 'unknown', moving: vs === 'moving', exercise: s.exercise?.on ? sk(t, 'exercise', { n: String(s.exercise.days ?? 7), t: s.exercise.time ?? '03:00' }) : null };
}
/** A valve by its entity: as «Безопасность» reads it, or — one the security panel does not read (an office's building) — its plain state from HA,
 *  with no reason the panel does not know (no leak, no «Отпуск»). The room page and the valve's sheet both take it here. */
export function valveWordsOf(s: Security | null | undefined, id: string, haState: string | undefined, t: T): { valve: Valve; words: ValveWords } {
  const known = s?.valves.find(x => x.id === id), st = haState ?? 'unavailable';
  const valve: Valve = known ?? { id, name: null, room: '', since: null, battery: null, state: st === 'open' ? 'open' : st === 'closed' ? 'closed' : st === 'opening' || st === 'closing' ? 'moving' : st === 'unavailable' ? 'offline' : 'unknown' };
  return { valve, words: valveWords(known ? s! : NO_SECURITY, valve, t) };
}
const NO_SECURITY = { valves: [], hazards: [], leak: null, vacation: null, exercise: null } as unknown as Security;
/** The same words as a sentence of their own (a room's card, the valve's sheet): «Закрыт после протечки в 21:22 — откройте кнопкой». */
export const valveLineCap = (w: Pick<ValveWords, 'line'>): string => w.line.charAt(0).toUpperCase() + w.line.slice(1);
/** Opening the water always asks; while a leak sensor is wet the question names the leak and the safe choice comes first. */
/** With several valves the question names the one being opened («Открыть кран горячей воды?»): a «yes» must not be a guess which water starts. */
export function valveOpenAsk(s: Security, t: T, v: Valve | null = s.valve): { text: string; leak: boolean } {
  const wet = s.hazards.filter(h => h.kind === 'leak' && h.alarm), many = s.valves.length > 1 && !!v;
  const name = many && v ? valveLabel(v, sk(t, 'valveName')) : '', what = name && v ? `${name.charAt(0).toLowerCase()}${name.slice(1)}${v.room ? ` (${v.room})` : ''}` : '';
  // W-02 / answer 1А (owner, 12.12.2026): dry again after a leak in the last day — the question names when and where, and asks to look first
  // a leak sensor that fell silent after «утечка»: nobody has said the floor is dry, and nobody says it is wet now
  const unsure = wet.length ? [] : s.hazards.filter(h => h.kind === 'leak' && h.unconfirmed);
  if (unsure.length) return { text: sk(t, many ? 'ask.valveOpenUnsureN' : 'ask.valveOpenUnsure', { t: hm(unsure[0].unconfirmed!), room: unsure.map(h => `${h.room || h.name}${h.spot ? `, ${h.spot}` : ''}`).join('; '), name: what }), leak: true };
  if (!wet.length && s.leak) return { text: sk(t, many ? 'ask.valveOpenAfterN' : 'ask.valveOpenAfter', { t: hm(s.leak.at), place: s.leak.place ? ` (${s.leak.place})` : '', name: what }), leak: true };
  return wet.length ? { text: sk(t, many ? 'ask.valveOpenLeakN' : 'ask.valveOpenLeak', { room: wet.map(h => `${h.room || h.name}${h.spot ? `, ${h.spot}` : ''}`).join('; '), name: what }), leak: true } : { text: sk(t, many ? 'ask.valveOpenN' : 'ask.valveOpen', { name: what }), leak: false };
}
/** What the live region announces: only the states a person must hear about (an alarm, gas, water, the entry delay, a tamper), else nothing. */
export function announcement(s: Security, t: T, home: number, guests: boolean): string {
  const loud = s.alarm.state === 'triggered' || s.alarm.state === 'pending' || s.hazards.some(h => h.alarm) || s.guarded.some(x => x.tamper);
  return loud ? joined(stateWord(s, t), sentence(s, t, home, guests)) : '';
}
/** The tile's accessible name: «Безопасность: Тревога! Сработала охрана» — the state and the sentence joined like the announcement. */
export const tileLabel = (s: Security, t: T, home: number, guests: boolean): string => `${sk(t, 'title')}: ${joined(stateWord(s, t), sentence(s, t, home, guests))}`;
/** The shell's banner over every page and sheet (ui/shell-banner.tsx): an alarm, gas or smoke, water and the entry delay, in the tile's own
 *  words; null otherwise (a tamper alone stays on the card, it is announced but does not cover the screen). `id` changes when the reason does. */
export function shellAlarm(s: Security, t: T, home: number, guests: boolean): { id: string; text: string; sub: string; /** the entry delay is running: the banner shows its seconds */ counting: boolean } | null {
  const wet = s.hazards.filter(h => h.alarm), st = s.alarm.state;
  if (!wet.length && st !== 'triggered' && st !== 'pending') return null;
  // SC-03: gas, smoke or CO leads; a leak at the same time is said too — the card offers to shut the water as well
  const hz = hazardNow(s), leakToo = hz && hz.what !== 'leak' ? s.hazards.find(h => h.alarm && h.kind === 'leak') : undefined;
  const sub = leakToo ? joined(sentence(s, t, home, guests), sk(t, 'st.leak'), hazardSentence(s, t, leakToo)) : sentence(s, t, home, guests);
  return { id: wet.length ? `hazard:${wet.map(h => h.id).join(',')}${st === 'triggered' || st === 'pending' ? `+${st}` : ''}` : st, text: stateWord(s, t), sub, counting: !wet.length && st === 'pending' && s.alarm.delayEnds !== null };
}
