import { Fragment } from 'preact';
import { readOnlyClass } from '../runtime/actions.ts';
import type { LayItem } from './layout-grid.tsx';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Art, Ask, Bars, Battery, Case, Chevron, Ring, Row, SecurityFeed } from './office-security.tsx';
import type { Host } from '../runtime/host.ts';
import { CommandError, type Commands } from '../runtime/commands.ts';
import type { Key, T } from '../i18n/index.ts';
import type { Registry } from '../model/registry.ts';
import type { HouseConfig } from '../model/config.ts';
import { errorText, locales, type Lang } from './format.ts';
import { calendarDay, countdown, delayClock, questionStands, returnDate, secTone, hazardTone, pendingLeak, valveLabel, valveTrouble, VACATION_LABEL, type AskKind, type Guarded, type Hazard, type Security, type SecTone, type Valve } from '../model/security.ts';
import { houseToday, houseDay, zoneOption } from '../runtime/zone.ts';
import { hm as clock, announcement, armWarning, devicesWord, failLine, faultWords, groupSummary, joined, guardedNow, guardedSince, signalRow, weakAdvice, hazardName, hazardWord, sentence, sk, stateWord, tileLabel, tileWord, valveOpenAsk, valveWords, where } from '../model/security-words.ts';
import { people } from '../model/people.ts';
import { readWaterEvents, type WaterEvent } from '../model/water-log.ts';
import { openFor, OPENINGS_DAYS, recentOpenings, type Opening } from '../model/door-log.ts';
import type { LogRow } from '../model/office-security.ts';
import { useSlotSize } from './slot-size.ts';
import { NO_RETURN_DAY } from '../model/heating.ts';
/** The alarm panel went silent while «Отпуск» was on its way (ST-06): the sequence stops, the panel says «Нет связи с охраной». */
class AlarmGone extends Error { constructor() { super('alarm gone'); this.name = 'AlarmGone'; } }
/** The Security card and panel (owner, 09.11.2026, book/06-dashboards/SECURITY.md). Mock from real code: Alarmo's state, the modes «Не дома»
 * (by presence), «Охрана» (by hand), «Отпуск», «Гости», the door and windows, tamper, gas and water, every water valve of the house (14.11.2026). */
const GLYPH: Record<string, string> = { door: 'M7 3h10v18H7zM14 12h.01M4 21h16', window: 'M5 4h14v16H5zM12 4v16M5 12h14', gas: 'M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 3 4 0-3 0-5 0-7z', leak: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z', valve: 'M3 12h4M17 12h4M7 8h10v8H7zM12 8V4M9 4h6' };
const Glyph = ({ k }: { k: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={GLYPH[k]} /></svg>;
const hm = (ms: number | null, lang: Lang) => ms === null ? '' : new Date(ms).toLocaleTimeString(locales[lang], { hour: '2-digit', minute: '2-digit' });
/** The mark follows the tone; `mark` overrides it (an office disarmed with a tamper is amber, but not ticked as guarded). */
export function Shield({ tone, size = 64, mark }: { tone: SecTone; size?: number; mark?: 'alert' | 'open' | 'check' }) {
  const m = mark ?? (tone === 'alarm' ? 'alert' : tone === 'calm' || tone === 'off' ? 'open' : 'check');
  return <svg className={`at-sec-shield is-${tone}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <path className="is-body" d="M32 5 9 14v15c0 15 10 26 23 30 13-4 23-15 23-30V14z" />
    {m === 'alert' ? <path className="is-mark" d="M32 19v16M32 42v.5" /> : m === 'open' ? <path className="is-mark" d="M24 33a8 8 0 0 1 16 0" /> : <path className="is-mark" d="m22 32 7 7 13-14" />}
  </svg>;
}
type RingKind = 'open' | 'closed' | 'alert' | 'count';
const ARMED_ST = ['away', 'guard', 'vacation'];
/** Ajax's ring for the house (owner 09.11.2026: «в схожем стиле» with the office's): open = disarmed, closed = guarded, filling = a delay running,
 * a red disc with «!» = an alarm, gas or water. */
const ringKind = (s: Security): RingKind => s.alarm.state === 'triggered' || s.hazards.some(h => h.alarm) ? 'alert' : s.alarm.state === 'arming' || s.alarm.state === 'pending' ? 'count' : ARMED_ST.includes(s.alarm.state) ? 'closed' : 'open';
/** the ring carries the card's own tone: amber, not calm green, for a tamper or a sensor that does not answer while the house is off guard */
const ringTone = (s: Security): SecTone => ringKind(s) === 'alert' ? 'alarm' : ringKind(s) === 'count' ? 'warn' : ringKind(s) === 'closed' ? 'armed' : secTone(s) === 'warn' ? 'warn' : 'calm';
/** The seconds left of the exit or entry delay, counted every second on its own (the shell's clock ticks every 20 s) and by the house's
 * clock, not this device's (`delayClock`): a tablet whose clock is minutes off still shows the seconds that are really left. */
function useLeft(alarm: Security['alarm'], states: Registry['states']): number | null {
  const [, tick] = useState(0), clock = useRef<ReturnType<typeof delayClock> | null>(null); clock.current ??= delayClock();
  useEffect(() => { if (alarm.delayEnds === null) return; const i = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(i); }, [alarm.delayEnds]);
  return clock.current(alarm, states);
}
/* the question before a dangerous action (`Ask`) is the house's and the office's: it lives in office-security.tsx */
export function SecurityTile({ s, registry, config, t, lang, onOpen, offline = false }: { s: Security; registry: Registry; config: HouseConfig; t: T; lang: Lang; onOpen: () => void; /** no link to the house (HOME-05 of the audit of 02.12.2026) */ offline?: boolean }) {
  const tone = secTone(s), list = people(registry, config), home = list.filter(p => p.state === 'home').length, guests = !!s.guests?.on, left = useLeft(s.alarm, registry.states);
  // 2×2 and larger on an arranged screen: the doors, windows, gas and water sensors under the sentence, in the panel's own words — what is open,
  // in alarm or silent first; the stylesheet shows as many rows as the card has room for
  const slot = useSlotSize(), listed = !!slot && (slot.size === 'l' || slot.size === 'xl');
  const rows = !listed ? [] : [
    ...s.guarded.map(g => ({ id: g.id, name: where(g, t), now: guardedNow(g, t, hm(g.since, lang)), first: g.open !== false })),
    ...s.hazards.map(h => ({ id: h.id, name: `${hazardName(h, t)}${h.room ? ` · ${h.room}` : ''}`, now: hazardWord(h, t), first: h.alarm === true || h.silent || !!h.unconfirmed })),
  ].sort((a, b) => Number(b.first) - Number(a.first));
  // HOME-05 (audit 02.12.2026): without the house the tile said «Снято · Дверь и окна закрыты» as if it knew — a false «all calm» about the alarm.
  // Now it says it does not know and what it last heard; an alarm, gas or water last heard stays as it was (it is never quietened by a lost link).
  const loud = s.hazards.some(h => h.alarm) || s.alarm.state === 'triggered' || s.alarm.state === 'pending', stale = offline && !loud;
  const word = stale ? sk(t, 'tile.offline') : tileWord(s, t, left), said = stale ? sk(t, 'say.offline', { last: stateWord(s, t) }) : sentence(s, t, home, guests);
  // the word already says «Вода перекрыта»: the line under it says only the rest («После протечки в 21:22 · Кухня, раковина»), not the same words twice
  const say = !stale && word === sk(t, 'tile.waterShut') && said.startsWith(word) ? (r => r.charAt(0).toUpperCase() + r.slice(1))(said.slice(word.length).trim()) || said : said;
  return <div className={`ah-tile hm-card at-sec-tile at-osec-tile at-house-tile is-${stale ? 'off' : tone} ${!stale && ARMED_ST.includes(s.alarm.state) ? 'is-st-armed' : ''} ${stale ? 'is-offline' : ''}`}>
    <button type="button" className="ah-tile-hit" aria-label={stale ? `${sk(t, 'title')}: ${joined(word, say)}` : tileLabel(s, t, home, guests)} onClick={onOpen}>
      {/* the ring and the name, the state big, one sentence: a narrow tile (a 3-column phone) keeps only the ring and the state, so a delay's seconds ride in the word */}
      <span className="at-sec-tile-head"><Ring kind={ringKind(s)} size={34} progress={.5} tone={ringTone(s)} /><strong><span className="at-sec-title-full">{sk(t, 'title')}</span><span className="at-sec-title-short" aria-hidden="true">{sk(t, 'titleShort')}</span></strong></span>
      <span className="at-sec-tile-word">{word}</span>
      <small className="at-sec-tile-say">{say}</small>
      {(guests || s.vacation?.on) && <span className="at-sec-badges">{guests && <i>{sk(t, 'guests')}</i>}{s.vacation?.on && <i>{sk(t, 'vacation')}</i>}</span>}
      {rows.length > 0 && <span className="at-sec-tile-list" aria-hidden="true">{rows.map(r => <span key={r.id} className={r.first ? 'is-first' : ''}><span>{r.name}</span><small>{r.now}</small></span>)}</span>}
    </button>
    {/* an alarm, gas, water, the entry delay and a tamper are announced (WCAG 4.1.3); the visible words are not repeated to the eye */}
    <span className="at-vh">{announcement(s, t, home, guests)}</span>
  </div>;
}
/** Gas, water and the valve drawn like Ajax's product pictures (the doors and windows are the office's drawings). */
function HouseArt({ kind }: { kind: 'gas' | 'leak' | 'valve' | 'motion' }) {
  return <svg className="at-osec-art" viewBox="0 0 64 64" aria-hidden="true">
    {kind === 'motion' ? <><rect x="17" y="12" width="30" height="40" rx="11" className="is-body" /><path d="M21 34a11 11 0 0 1 22 0z" className="is-inner" /><circle cx="32" cy="44" r="1.8" className="is-lens" /></>
      : kind === 'gas' ? <><rect x="14" y="12" width="36" height="40" rx="9" className="is-body" /><circle cx="32" cy="28" r="9" className="is-inner" /><rect x="24" y="43" width="16" height="2" rx="1" className="is-lens" /></>
      : kind === 'leak' ? <><rect x="15" y="16" width="34" height="28" rx="10" className="is-body" /><circle cx="25" cy="48" r="2.4" className="is-lens" /><circle cx="39" cy="48" r="2.4" className="is-lens" /><path d="M32 23c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" className="is-inner" /></>
        : <><rect x="8" y="27" width="48" height="10" rx="4" className="is-body" /><rect x="22" y="18" width="20" height="24" rx="6" className="is-body" /><rect x="28" y="9" width="8" height="10" rx="2" className="is-body" /><rect x="22" y="7" width="20" height="4" rx="2" className="is-lens" /></>}
  </svg>;
}
type Dev = { id: string; room: string; name: string; art: 'door' | 'window' | 'gas' | 'leak' | 'valve' | 'motion'; now: string; tone: '' | 'is-warn' | 'is-alarm' | 'is-live'; info: Guarded | Hazard | null; tamper: boolean | null; /** U-12: a door's or a window's time, so its openings are read again when it moves */ since?: number | null };
/** A motion or presence sensor of the house as «Безопасность» lists it (1.27.0): its state only, nothing to press. `on` null — it says nothing. */
export interface MotionSensor { id: string; name: string; room: string; on: boolean | null; since: number | null }
type SecGroup = 'doors' | 'water' | 'fire' | 'motion';
const GROUP_ORDER: SecGroup[] = ['doors', 'water', 'fire', 'motion'];
/** G-03 (audit 12.12.2026): «Газ и дым» only where there is a smoke or CO sensor; a house with gas alone says «Газ» */
const groupLabel = (s: Security) => (g: SecGroup): string => g === 'fire' && !s.hazards.some(h => h.what === 'smoke' || h.what === 'co') ? 'group.gas' : `group.${g}`;
const groupOf = (d: Dev): SecGroup => d.art === 'door' || d.art === 'window' ? 'doors' : d.art === 'leak' || d.art === 'valve' ? 'water' : d.art === 'gas' ? 'fire' : 'motion';
/** «Безопасность» as a page of its own (1.27.0): the same panel, its devices grouped — doors and windows, water, gas and smoke, motion — and
 * `aside` (the way to the cameras) under the alarm's own card. No new command and no new question: what it sends and asks is what it did. */
export type SecTab = 'guard' | 'sensors' | 'log' | 'settings' | 'all';
/** `all`: every tab's content on one page — only for the security QA (`window.__secAllTabs`), which checks behaviour across the parts */
let lastTab: SecTab = typeof window !== 'undefined' && (window as unknown as { __secAllTabs?: boolean }).__secAllTabs ? 'all' : 'guard';
/** The tab a page address names (`#security?filter=log`; SC-01 of the audit of 02.12.2026): the tab lives in the address, so the shell knows
 * which one is open — the alarm's card steps aside only on «Охрана», which says it — and «Показать» opens «Охрана». Anything else is «Охрана». */
export const secTabOf = (filter: string | null | undefined): SecTab => filter === 'sensors' || filter === 'log' || filter === 'settings' ? filter : 'guard';
export function SecurityPanel({ s, registry, config, host, commands, t, lang, now: _now, admin, motion = [], aside = null, layout, tab: tabProp, onTab }: { /** the open tab, when the page address holds it (SC-01); without it the panel keeps its own */ tab?: SecTab; onTab?: (tab: SecTab) => void; /** the page's own arrangement of the panel's parts; `head` is the tabs, which stay on top */ layout?: (parts: { head: preact.JSX.Element; blocks: LayItem[]; cls: string; tab: string }) => preact.JSX.Element; s: Security; registry: Registry; config: HouseConfig; host: Host; commands: Commands; t: T; lang: Lang; now: number; admin: boolean; motion?: MotionSensor[]; aside?: preact.JSX.Element | null }) {
  const tone = secTone(s), list = people(registry, config), homeList = list.filter(p => p.state === 'home'), guests = !!s.guests?.on, st = s.alarm.state;
  const armed = [...ARMED_ST, 'triggered', 'pending', 'arming'].includes(st), offline = !host.online;
  // every command of the panel goes through the shell's runner: nothing while the house is offline, one command per intent (the button waits until
  // the house shows the new state), a refusal in words under the buttons
  // a valve's command waits for that valve only: each valve is a part of its own (`valve:<id>`)
  type Part = 'alarm' | 'guests' | `valve:${string}`;
  // SC-04 (audit 02.12.2026): a refusal is said where it was pressed — a valve's under that valve («Датчики»), the rest under the guard's buttons;
  // the valve's refusal stood only on «Охрана», and on «Датчики» the valve looked closed by a tap that did nothing
  const [err, setErrText] = useState(''), [errAt, setErrAt] = useState<Part | null>(null), setErr = (text: string, at: Part | null = null) => { setErrText(text); setErrAt(text ? at : null); }, seen = useRef<Record<string, string>>({}); seen.current = { alarm: `${st}|${s.vacation?.on}`, guests: String(guests), ...Object.fromEntries(s.valves.map(v => [`valve:${v.id}`, v.state])) };
  // a refusal under the guard's buttons is about the state it was pressed in: once the house's guard state changes (from this screen or another),
  // the old «Не получилось…» is gone (audit 02.12.2026, SC-08); a valve's refusal stays under its valve until that valve changes or is pressed again
  const guardNow = `${st}|${s.vacation?.on}`; useEffect(() => { if (errAt === null || errAt === 'alarm' || errAt === 'guests') setErr(''); }, [guardNow]);
  // the newest reading of the house, for a command already on its way (ST-06: between the return date and the arming the alarm panel may go)
  const live = useRef(s); live.current = s;
  // a command waits for its own answer only: the alarm's three (arm, disarm, «Отпуск») for one another, «Гости» and the valve for themselves —
  // while the house is being armed the water can still be shut at once. A control that waits is not `disabled` (that would drop the keyboard's
  // and the remote's focus to nowhere): it is `aria-disabled` + `aria-busy` and ignores the press; `disabled` is for what cannot be done at all.
  const waits = (key: string) => commands.pending(`sec:${key}`), alarmBusy = waits('arm') || waits('disarm') || waits('vacation');
  const send = (key: string, part: Part, work: () => Promise<unknown>) => { const was = seen.current[part]; setErr(''); void commands.run(`sec:${key}`, work, { onError: (text, e) => setErr(e instanceof AlarmGone ? sk(t, 'st.unknown') : e instanceof CommandError && e.code === 'noEffect' ? sk(t, part.startsWith('valve:') ? 'noEffect.valve' : 'noEffect.alarm') : text, part), until: () => seen.current[part] !== was }); };
  const call = (domain: string, service: string, data: Record<string, unknown>) => () => host.call(domain, service, data);
  const left = useLeft(s.alarm, registry.states), total = s.alarm.delayEnds && s.alarm.since ? (s.alarm.delayEnds - s.alarm.since) / 1000 : 0;
  const [room, setRoom] = useState('all'), [open, setOpen] = useState<string | null>(null), [all, setAll] = useState<ReadonlySet<string>>(new Set());
  // four tabs instead of one long page (owner 20.11.2026): «Охрана» · «Датчики» · «Журнал» · «Настройки»
  const [own, setTabState] = useState<SecTab>(lastTab), tab: SecTab = lastTab === 'all' ? 'all' : tabProp ?? own, setTab = (x: SecTab) => { if (lastTab !== 'all') lastTab = x; setTabState(x); onTab?.(x); };
  // the questions: disarming, «Отпуск» both ways, opening the water (always); arming is one tap unless a sensor does not answer
  // «today» for the return date is the HOUSE's day, not this browser's
  const [ask, setAsk] = useState<AskKind | null>(null), [askValve, setAskValve] = useState<string | null>(null), [back, setBack] = useState(''), [backBad, setBackBad] = useState(false), opener = useRef<HTMLElement | null>(null), dateField = useRef<HTMLInputElement>(null), backId = useId(), today = houseToday();
  const question = (k: AskKind, el: EventTarget | null, valveId: string | null = null) => { opener.current = el as HTMLElement | null; setAskValve(valveId); if (k === 'vacOn') { setBack(s.vacation?.to ?? ''); setBackBad(false); } setAsk(k); };
  // the focus goes back to the control the question was opened from; when that control can no longer be pressed (ST-06: the alarm panel lost its
  // link and «Отпуск» is `disabled`), to the state line that says why — never to the page
  const stateLine = useRef<HTMLParagraphElement>(null);
  const closeAsk = () => { setAsk(null); const el = opener.current; opener.current = null; requestAnimationFrame(() => { if (el?.isConnected && !(el as HTMLButtonElement).disabled) el.focus(); else if (el) stateLine.current?.focus(); }); };
  // a question whose ground is gone (the house was disarmed, «Отпуск» flipped, the valve turned from another device, the alarm panel lost) is withdrawn
  useEffect(() => { if (ask && !questionStands(ask, s, askValve)) closeAsk(); });
  const arm = () => send('arm', 'alarm', call('alarm_control_panel', 'alarm_arm_home', { entity_id: s.alarm.id }));
  const answer = () => { const k = ask;
    if (k === 'vacOn') {
      // ST-06: «Отпуск» is a mode of the same Alarmo — with the house off the line or the alarm panel unknown nothing is written and nothing armed
      if (offline || live.current.alarm.state === 'unknown') { closeAsk(); setErr(offline ? errorText(new CommandError('offline'), t) : sk(t, 'st.unknown')); return; }
      // a return date that is not one, or has passed, is said and kept in the field: «Отпуск» never starts without the date the person believes they set
      const r = returnDate(back, today); if (r.error || dateField.current?.validity.badInput) { setBackBad(true); dateField.current?.focus(); return; }
      // CODEX-011: the return date goes to the house first — an emptied field as the house's «no date», so an earlier plan's date never stays in
      // force; a refused write leaves «Отпуск» off. The alarm panel is read again before each write: lost meanwhile, the arming does not go out.
      const toId = s.vacation!.toId, alarm = s.vacation!.id, gone = () => live.current.alarm.state === 'unknown';
      closeAsk(); send('vacation', 'alarm', async () => { if (gone()) throw new AlarmGone(); if (toId) await host.call('input_datetime', 'set_datetime', { entity_id: toId, datetime: `${r.date ?? NO_RETURN_DAY} 00:00:00` }); if (gone()) throw new AlarmGone(); await host.call('alarm_control_panel', 'alarm_arm_vacation', { entity_id: alarm }); }); return; }
    closeAsk();
    if (k === 'arm') arm();
    else if (k === 'disarm') send('disarm', 'alarm', call('alarm_control_panel', 'alarm_disarm', { entity_id: s.alarm.id }));
    else if (k === 'vacOff') send('vacation', 'alarm', call('alarm_control_panel', 'alarm_disarm', { entity_id: s.vacation!.id }));
    else if (k === 'valve' && askValve) send(`valve:open:${askValve}`, `valve:${askValve}`, call('valve', 'open_valve', { entity_id: askValve }));
  };
  // the key that had the focus and went out with the new state (armed → «Под охрану» is off) hands it to the other one, never to nowhere
  const armKey = useRef<HTMLButtonElement>(null), disarmKey = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { const a = armKey.current, d = disarmKey.current, at = (a?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement;
    if (at && at === a && a.disabled && d && !d.disabled) d.focus({ preventScroll: true }); else if (at && at === d && d.disabled && a && !a.disabled) a.focus({ preventScroll: true }); }, [armed, st]);
  // every device of the house's security as a card, by room: the door and windows, gas, the leaks, the valve
  const devs: Dev[] = [
    ...s.guarded.map(g => ({ id: g.id, room: g.room, name: g.name, art: g.kind, info: g, tamper: g.tamper, now: guardedSince(g, t) /* U-12: since when, with the date when not today */, since: g.since, tone: (g.open === null || g.open ? 'is-warn' : '') as Dev['tone'] })),
    ...s.hazards.map(h => ({ id: h.id, room: h.room, name: hazardName(h, t), art: h.kind, info: h, tamper: null, now: hazardWord(h, t), tone: hazardTone(h) as Dev['tone'] })),
    // motion only tells; a sensor that says nothing is «нет данных», never «тихо»
    ...motion.map(m => ({ id: m.id, room: m.room, name: m.name, art: 'motion' as const, info: null, tamper: null, now: m.on === null ? sk(t, 'noData') : m.on ? sk(t, 'motionNow') : sk(t, 'motionQuiet'), tone: (m.on === null ? 'is-warn' : m.on ? 'is-live' : '') as Dev['tone'] })),
  ];
  const rooms = [...new Set([...devs.map(d => d.room), ...s.valves.map(v => v.room)].filter(Boolean))];
  // trouble first: an alarm, then what is open or has no data, then a device with a fault (case, battery, radio)
  const rank = (d: Dev) => d.tone === 'is-alarm' ? 0 : d.tone === 'is-warn' ? 1 : d.tamper || d.info?.low || d.info?.signal === 'weak' ? 2 : 3;
  const shown = devs.filter(d => room === 'all' || d.room === room).map((d, i) => ({ d, i })).sort((x, y) => rank(x.d) - rank(y.d) || x.i - y.i).map(x => x.d);
  // one card of the list: the device, its state, its faults; opened, its rows (unchanged since 1.22)
  const card = (d: Dev) => { const isOpen = open === d.id, bad = (d.tamper ? 1 : 0) + (d.info?.low ? 1 : 0) + (d.info?.signal === 'weak' ? 1 : 0); return <div className={`at-osec-dev ${isOpen ? 'is-open' : ''} ${d.tone === 'is-alarm' ? 'is-alarm' : ''}`} key={d.id}>
    <button type="button" className="at-osec-dev-hit" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d.id)}>
      <span className="at-osec-pic">{d.art === 'door' || d.art === 'window' ? <Art kind={d.art} maker={d.info?.maker ?? 'zigbee'} /> : <HouseArt kind={d.art} />}{bad > 0 && <i className="at-osec-badge">{bad}</i>}</span>
      <span className="at-osec-dev-text"><b>{d.name}</b><small>{d.room}</small>
        <span className={`at-osec-now ${d.tone}`}>{d.info && d.tone !== 'is-alarm' ? [d.now, ...faultWords(d.info, d.tamper, t)].join(' · ') : d.now}</span>
        <span className="at-osec-icons">{d.info?.signal && <Bars v={d.info.signal} />}{d.info?.level != null && <Battery v={d.info.level} />}{d.tamper && <span className="is-bad"><Case /></span>}</span></span>
      <Chevron />
    </button>
    {isOpen && <div className="at-osec-rows">
      <Row k={d.art === 'gas' ? sk(t, 'row.gas') : d.art === 'leak' ? sk(t, 'row.leak') : sk(t, 'row.contact')} v={d.now} bad={d.tone === 'is-alarm' ? true : d.tone === 'is-warn' ? 'warn' : false} />
      {d.tamper !== null && <Row k={sk(t, 'row.case')} v={d.tamper ? sk(t, 'row.caseOpen') : sk(t, 'row.caseClosed')} bad={!!d.tamper} />}
      {d.info?.signal && <Row k={sk(t, 'row.signal')} v={d.info.signal === 'weak' && (d.art === 'door' || d.art === 'window') /* the battery advice is for a contact sensor; a gas sensor may run on mains */ ? cap(weakAdvice(d.info, t)) /* U-12: its number and what to do */ : signalRow(d.info, t)} bad={d.info.signal === 'weak'} />}
      {d.info?.level != null && <Row k={sk(t, 'row.battery')} v={`${Math.round(d.info.level)} %${d.info.low ? ` · ${sk(t, 'row.low')}` : ''}`} bad={d.info.level <= 20 || d.info.low} />}
      {d.info?.model && <Row k={sk(t, 'row.model')} v={d.info.model} />}
      {(d.art === 'door' || d.art === 'window') && <Openings id={d.id} kind={d.art} since={d.since ?? null} host={host} t={t} />}
    </div>}
  </div>; };
  // the valves of the room in view; with none in the house yet, one card says «ещё не подключён» (the list of all rooms only)
  const valvesShown = s.valves.filter(v => room === 'all' || v.room === room), missingShown = !s.valves.length && room === 'all';
  const valveCard = (v: Valve | null) => { const vs = v?.state, vw = v ? valveWords(s, v, t) : null, name = v ? valveLabel(v, sk(t, 'valveName')) : sk(t, 'valveName'), valveDo = vw?.canOpen ? sk(t, 'valveDoOpen') : sk(t, 'valveDoClose');
    // the valve waits for its own command only, and for its own turning; a valve that does not answer gets no command at all (HA would quietly drop it)
    const valveWaits = !!v && (waits(`valve:${vs === 'closed' ? 'open' : 'close'}:${v.id}`) || vs === 'moving'), asking = !!v && ask === 'valve' && askValve === v.id, valveAsk = asking ? valveOpenAsk(s, t, v) : null;
    return <div className={`at-osec-dev at-sec-valve ${vs === 'closed' ? 'is-closed' : ''}`} key={v ? `valve:${v.id}` : 'valve'}>
      <div className="at-osec-dev-hit is-static">
        <span className="at-osec-pic"><HouseArt kind="valve" /></span>
        <span className="at-osec-dev-text"><b>{name}</b>{v?.room && <small>{v.room}</small>}
          <span className={`at-osec-now ${v && valveTrouble(s, v) ? 'is-warn' : ''}`}>{!v ? sk(t, 'valveMissing') : vw!.line /* W-18: the same words on the room page and in the valve's sheet */}</span>
          {v && v.battery !== null && <span className="at-osec-icons"><Battery v={v.battery} /></span>}
          {s.exercise?.on && <small>{sk(t, 'exercise', { n: String(s.exercise.days ?? 7), t: s.exercise.time ?? '03:00' })}</small>}</span>
        {/* closing is one tap (the safe way); opening always asks, and with a wet leak sensor the question says so and keeping it closed comes first */}
        {v && (vw!.canOpen || vw!.canClose) /* W-18: the button the room card and the sheet offer — none while «уточняется…» or not answering */ && <button type="button" className="hm-pill at-sec-valve-btn" aria-label={sk(t, 'valveAct', { name: `${name}${s.valves.length > 1 && v.room ? ` · ${v.room}` : ''}`, do: valveDo })} disabled={offline} aria-disabled={valveWaits || undefined} aria-busy={valveWaits || undefined} onClick={e => { if (valveWaits) return; if (vw!.canOpen) question('valve', e.currentTarget, v.id); else send(`valve:close:${v.id}`, `valve:${v.id}`, call('valve', 'close_valve', { entity_id: v.id })); }}>{valveDo}</button>}
      </div>
      {v && err && errAt === `valve:${v.id}` && <small className="at-sec-err" role="alert">{failLine(sk(t, 'fail'), err)}</small>}
      {asking && valveAsk && <Ask text={valveAsk.text} yes={sk(t, 'ask.valveOpenYes')} no={valveAsk.leak ? sk(t, 'ask.valveKeep') : sk(t, 'ask.no')} danger={valveAsk.leak} onYes={answer} onNo={closeAsk} />}
    </div>; };
  const valveCards = () => missingShown ? [valveCard(null)] : valvesShown.map(valveCard);
  // the groups in their order, the one with an alarm first (trouble first, as the flat list had it); a group with nothing in it is not drawn
  const groupKey = groupLabel(s);
  const groups = GROUP_ORDER.map(g => ({ g, list: shown.filter(d => groupOf(d) === g), valve: g === 'water' && (valvesShown.length > 0 || missingShown) })).filter(x => x.list.length || x.valve)
    .map((x, i) => ({ ...x, i, worst: Math.min(...x.list.map(rank), x.valve && valvesShown.some(v => valveTrouble(s, v)) ? 1 : 3) })).sort((a, b) => (a.worst === 0 ? 0 : 1) - (b.worst === 0 ? 0 : 1) || a.i - b.i);
  // a group is its summary and its trouble (owner 20.11.2026): «Двери и окна · Всё закрыто · 12»; what needs attention is shown at once, the rest
  // behind «Показать все»; a tap on a sensor opens its card
  const trouble = (d: Dev) => rank(d) < 3; // an alarm, open or silent, and a fault of the case, the battery or the radio
  // W01: a leak sensor without a reading is shown at once (the warning leads to it) and counted apart — it is neither «сухо» nor a fault, so it
  // does not add to the tab's number
  const noReading = (d: Dev) => !!d.info && 'what' in d.info && pendingLeak(d.info);
  const atOnce = (d: Dev) => trouble(d) || noReading(d);
  // U08: one fault is told by name and room («Левое окно кухни: слабый сигнал»), not as a bare count beside «всё закрыто»
  const oneFault = (g: SecGroup, bad: Dev[]) => { if (bad.length !== 1 || !bad[0].info) return null; const d = bad[0], words = faultWords({ ...d.info!, lqi: undefined, dbm: undefined }, d.tamper, t); if (!words.length) return null; const stem = d.room.slice(0, 4).toLocaleLowerCase(); const name = `${d.name}${d.room && !d.name.toLocaleLowerCase().includes(stem) ? ` (${d.room})` : ''}`; return `${g === 'doors' ? name : t('fx.sensorNamed' as Key, { name })}: ${words.join(', ')}`; };
  const summary = (g: SecGroup, list: Dev[], valveBad: number) => groupSummary(t, g === 'doors', { n: list.length + (g === 'water' ? valvesShown.length : 0), bad: list.filter(d => rank(d) < 2).length + valveBad, faults: list.filter(d => rank(d) === 2).length, one: oneFault(g, list.filter(d => rank(d) === 2)),
    ...(g === 'water' ? { water: { dry: list.filter(d => d.info && 'what' in d.info && d.info.alarm === false).length, pending: list.filter(noReading).length, open: valvesShown.filter(v => v.state === 'open').length } } : {}) });
  const problems = devs.filter(trouble).length + s.valves.filter(v => valveTrouble(s, v)).length;
  const away = st === 'away' ? sk(t, 'chip.awayOn') : homeList.length ? sk(t, 'chip.awayWait', { who: homeList.map(p => p.first).join(', ') }) : guests ? sk(t, 'chip.awayGuests') : sk(t, 'chip.awayAuto');
  const backDay = calendarDay(s.vacation?.to ?? null, locales[lang]); // the helper's date as it is written, not moved by the browser's zone
  const persons = Object.keys(registry.states).filter(id => id.startsWith('person.')).map(id => ({ user: typeof registry.states[id].attributes.user_id === 'string' ? registry.states[id].attributes.user_id as string : null, name: String(registry.states[id].attributes.friendly_name ?? id) }));
  const armedWord = (mode: string | undefined) => mode === 'armed_away' ? sk(t, 'ev.away') : mode === 'armed_vacation' ? sk(t, 'ev.vacation') : sk(t, 'ev.guard');
  const tabs: Array<[SecTab, string]> = [['guard', sk(t, 'tab.guard')], ['sensors', problems ? `${sk(t, 'tab.sensors')} · ${problems}` : sk(t, 'tab.sensors')], ['log', sk(t, 'tab.log')], ['settings', sk(t, 'tab.settings')]];
  const head = <div className="ah-segments hm-range-tabs at-sec-tabs" role="group" aria-label={sk(t, 'title')}>{tabs.map(([k, label]) => <button type="button" data-keep /* a tab, not a command: kept on a read-only panel */ aria-pressed={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>;
  // the panel as blocks (owner, 23.11.2026: «Безопасность» is arranged like Home): the tabs stay on top, each part of a tab is a block of the page
  const guardOn = tab === 'guard' || tab === 'all', cls = `at-osec-wrap at-sec-panel ${offline ? 'is-stale' : ''} ${readOnlyClass(s.alarm.id, 'alarm_panel')}`;
  const blocks = ([
    /* its own key: `sec:guard` of 1.39.0 was the whole panel, and that saved width is not the guard's */ guardOn && { key: 'sec:ctl', block: true, span: { w: 3, h: 2 }, label: sk(t, 'tab.guard'), node: <section className={`at-osec-control is-${tone} ${ARMED_ST.includes(st) ? 'is-st-armed' : `is-st-${st}`} ${ringKind(s) === 'alert' ? 'is-alarm' : ''}`}>
      <Ring kind={ringKind(s)} size={104} progress={total && left !== null ? 1 - left / total : 0} tone={ringTone(s)} />
      <div className="at-osec-name">
        <h2>{config.home.name || sk(t, 'title')}</h2>
        <p className="at-osec-state" ref={stateLine} tabIndex={-1}>{stateWord(s, t)}{left !== null && <span className="at-osec-count" role="timer"> · {countdown(left)}</span>}</p>
        <small className={tone === 'warn' || tone === 'alarm' ? 'at-sec-say-warn' : ''}>{sentence(s, t, homeList.length, guests)}</small>
        {offline && <small className="at-sec-stale">{sk(t, 'stale')}</small>}
        <span className="at-vh">{announcement(s, t, homeList.length, guests)}</span>
        {armed && s.alarm.since && st !== 'pending' && <small>{sk(t, 'since', { t: hm(s.alarm.since, lang) })}{s.alarm.bypassed.length ? ` · ${sk(t, 'bypassedN', { n: s.alarm.bypassed.length })}` : ''}</small>}
      </div>
      {/* «Под охрану» is the manual «Охрана» (cleared only by hand); «Не дома» sets itself, «Отпуск» is below */}
      <div className="at-osec-pad" role="group" aria-label={sk(t, 'title')}>
        {/* arming is one tap (its exit delay can be cancelled); with a sensor that does not answer it says which one the guard will not see and asks */}
        <button type="button" ref={armKey} className={`at-osec-key at-sec-main ${st === 'guard' ? 'is-now' : ''}`} disabled={offline || st === 'unknown' || st === 'disarming' || armed} aria-disabled={alarmBusy || undefined} aria-busy={waits('arm') || undefined} onClick={e => { if (alarmBusy) return; if (armWarning(s, t)) question('arm', e.currentTarget); else arm(); }}>
          <b>{sk(t, 'key.arm')}</b><Ring kind="closed" size={52} tone="calm" /></button>
        {/* disarming asks; cancelling the exit delay that is still running does not (nothing was guarded yet) */}
        <button type="button" ref={disarmKey} className={`at-osec-key at-sec-disarm ${st === 'disarmed' ? 'is-now' : ''}`} disabled={offline || st === 'unknown' || !armed} aria-disabled={alarmBusy || undefined} aria-busy={waits('disarm') || undefined} onClick={e => { if (alarmBusy) return; if (st === 'arming') send('disarm', 'alarm', call('alarm_control_panel', 'alarm_disarm', { entity_id: s.alarm.id })); else question('disarm', e.currentTarget); }}>
          <b>{sk(t, 'key.disarm')}</b><Ring kind="open" size={52} tone="calm" /></button>
      </div>
      {ask === 'arm' && <Ask text={armWarning(s, t) ?? ''} yes={sk(t, 'key.arm')} no={sk(t, 'ask.no')} onYes={answer} onNo={closeAsk} />}
      {ask === 'disarm' && <Ask text={t('confirm.alarm.disarm')} yes={sk(t, 'key.disarm')} no={sk(t, 'ask.no')} onYes={answer} onNo={closeAsk} />}
      {ask === 'vacOn' && <Ask text={sk(t, s.valves.length > 1 ? 'ask.vacOnValves' : s.valve ? 'ask.vacOnValve' : 'ask.vacOn')} yes={sk(t, 'ask.vacOnYes')} no={sk(t, 'ask.no')} onYes={answer} onNo={closeAsk}>
        {s.vacation?.toId && <label className="at-sec-field at-sec-ask-date"><span>{sk(t, 'ask.vacBack')}</span><input type="date" ref={dateField} min={today} value={back} aria-invalid={backBad || undefined} aria-describedby={backBad ? backId : undefined} onInput={e => { setBack((e.currentTarget as HTMLInputElement).value); setBackBad(false); }} /></label>}
        {backBad && <small id={backId} className="at-sec-err" role="alert">{sk(t, 'ask.vacBackBad')}</small>}</Ask>}
      {ask === 'vacOff' && <Ask text={sk(t, 'ask.vacOff')} yes={sk(t, 'ask.vacOffYes')} no={sk(t, 'ask.no')} onYes={answer} onNo={closeAsk} />}
      {err && !(errAt?.startsWith('valve:') && tab === 'all' && valvesShown.some(v => `valve:${v.id}` === errAt)) /* a valve's refusal stands under its card while that card is on screen, here otherwise */ && <small className="at-sec-err" role="alert">{failLine(sk(t, 'fail'), err)}</small>}
      <div className="at-osec-groups">
        {/* «Не дома» sets itself; while «Охрана» or «Отпуск» stands it has nothing to say */}
        {st !== 'guard' && st !== 'vacation' && st !== 'unknown' && st !== 'disarming' /* SC-34 (audit 06.12.2026): without the alarm panel nothing arms by itself — no «ждёт: …» */ && !s.vacation?.on && <span className={`at-osec-group ${st === 'away' ? 'is-armed' : ''}`}><Ring kind={st === 'away' ? 'closed' : 'open'} size={22} tone={st === 'away' ? 'armed' : 'calm'} /><b>{sk(t, 'mode.away')}</b><small>{away}</small></span>}
        {s.guests && <button type="button" className={`at-osec-group is-btn ${guests ? 'is-on' : ''}`} aria-pressed={guests} disabled={offline} aria-disabled={waits('guests') || undefined} aria-busy={waits('guests') || undefined} onClick={() => send('guests', 'guests', call('input_boolean', guests ? 'turn_off' : 'turn_on', { entity_id: s.guests!.id }))}>
          <i className="at-sec-sw" /><b>{sk(t, 'guests')}</b><small>{guests ? sk(t, 'chip.on') : sk(t, 'chip.off')}</small></button>}
        {/* «Отпуск» is the same Alarmo's mode: with its panel unknown it cannot be pressed, like the two keys (ST-06); «Гости» and the valve stay free */}
        {s.vacation && <button type="button" className={`at-osec-group is-btn ${s.vacation.on ? 'is-on' : ''}`} aria-pressed={s.vacation.on} disabled={offline || st === 'unknown' || st === 'disarming'} aria-disabled={alarmBusy || undefined} aria-busy={waits('vacation') || undefined} onClick={e => { if (!alarmBusy && !offline && st !== 'unknown' && st !== 'disarming') question(s.vacation!.on ? 'vacOff' : 'vacOn', e.currentTarget); }}>
          <i className="at-sec-sw" /><b>{sk(t, 'vacation')}</b><small>{s.vacation.on ? (backDay ? sk(t, 'chip.until', { d: backDay }) : sk(t, 'chip.on')) : sk(t, 'chip.off')}</small></button>}
      </div>
    </section> },
    guardOn && !!aside && { key: 'sec:cams', block: true, span: { w: 5, h: 1 }, label: t('cams.title'), node: aside },
    // the sensors at a glance beside the guard: one line a group, a tap opens «Датчики»
    guardOn && { key: 'sec:glance', block: true, span: { w: 5, h: 1 }, label: sk(t, 'tab.sensors'), node: <div className="at-osec-glance">{groups.map(({ g, list }) => { const valveBad = g === 'water' ? valvesShown.filter(v => valveTrouble(s, v)).length : 0, bad = list.some(atOnce) || valveBad > 0;
      return <button type="button" className={`at-osec-glance-row ${bad ? 'is-bad' : ''}`} onClick={() => setTab('sensors')}><b>{sk(t, groupKey(g))}</b><small>{summary(g, list, valveBad)}</small><Chevron /></button>; })}</div> },
    (tab === 'sensors' || tab === 'all') && { key: 'sec:sensors', block: true, label: sk(t, 'devices'), node: <section className="at-osec-devs">
      <div className="hm-section-head"><h2>{sk(t, 'devices')}</h2><small>{devicesWord(s, t)}</small></div>
      <div className="at-osec-chips" role="group" aria-label={t('ui.rooms')}>{/* a filter of the list below, not tabs: buttons with a pressed one (tabs would owe the arrow keys) */}{[{ id: 'all', name: sk(t, 'allRooms') }, ...rooms.map(r => ({ id: r, name: r }))].map(r => <button type="button" aria-pressed={room === r.id} className={room === r.id ? 'is-on' : ''} onClick={() => setRoom(r.id)}>{r.name}</button>)}</div>
      <div className="at-osec-list">
        {groups.map(({ g, list, valve }) => { const valveBad = g === 'water' ? valvesShown.filter(v => valveTrouble(s, v)).length : 0, rest = list.filter(d => !atOnce(d)), wide = all.has(g);
          return <div className={`at-osec-gsum ${list.some(atOnce) || valveBad ? 'is-bad' : ''}`} key={`g:${g}`}>
            <h3 className="at-osec-group-h"><span>{sk(t, groupKey(g))}</span><small>{summary(g, list, valveBad)}</small></h3>
            {list.filter(atOnce).map(card)}
            {valve && valveCards()}
            {wide && rest.map(card)}
            {rest.length > 0 && <button type="button" className="hm-text-btn at-osec-more" aria-expanded={wide} onClick={() => setAll(x => { const n = new Set(x); if (n.has(g)) n.delete(g); else n.add(g); return n; })}>{wide ? sk(t, 'sum.less') : sk(t, 'sum.all', { n: rest.length })}</button>}
          </div>; })}
      </div>
    </section> },
    (tab === 'log' || tab === 'all') && { key: 'sec:log', block: true, label: sk(t, 'tab.log'), node: <><SecurityFeed alarmId={s.alarm.id} alarmState={st} people={persons} host={host} t={t} lang={lang} armed={armedWord} /><WaterFeed s={s} people={persons} host={host} t={t} lang={lang} /></> },
    (tab === 'settings' || tab === 'all') && { key: 'sec:settings', block: true, label: sk(t, 'tab.settings'), node: <div className="at-osec-set">
      {admin && <SecuritySettings s={s} host={host} t={t} lang={lang} />}
      <details className="at-sec-sec at-sec-how"><summary className="hm-section-head"><h2>{sk(t, 'how')}</h2></summary>
        <ul>{['away', 'guard', 'guests', 'vacation', 'alarm', 'water'].map(k => <li><b>{sk(t, `how.${k}.t`)}</b><span>{sk(t, `how.${k}`)}</span></li>)}</ul>
      </details>
    </div> },
  ] as Array<LayItem | false>).filter((b): b is LayItem => !!b);
  return layout ? layout({ head, blocks, cls, tab }) : <div className={cls}><div className="at-osec" data-tab={tab}>{head}{blocks.map(b => <Fragment key={b.key}>{b.node}</Fragment>)}</div></div>;
}
/** The owner's settings (HA admin only, owner 09.11.2026): the return date of «Отпуск», the valve's exercise (on, time, every N days) and the
 * sockets «Отпуск» turns off. All of it lives in HA (helpers, the label «Отпуск: выключать»), the panel only edits it. */
/** A settings field that keeps what is being typed: the panel is redrawn on every state the house sends, and a field bound straight to the
 * house's value was reset under the fingers (a half-typed «14» became «7» again). While the field has focus it shows its own text; the value
 * goes to the house on `change` (a picked date or time, Enter, leaving the field), and the house's value returns when the field is left. */
function Held({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void; type: 'date' | 'time' | 'number'; min?: string | number; max?: number; step?: number; inputMode?: 'numeric'; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const attrs = rest as Record<string, unknown>; // the input's role-by-type union does not take a type known only at run time
  return <input {...attrs} value={draft ?? value} onFocus={e => setDraft((e.currentTarget as HTMLInputElement).value)} onInput={e => setDraft((e.currentTarget as HTMLInputElement).value)} onChange={e => onCommit((e.currentTarget as HTMLInputElement).value)} onBlur={() => setDraft(null)} />;
}
/** One save at a time; a refusal in the user's language with the real reason, never a raw object. */
function useSave(t: T) {
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState(''), [errAt, setErrAt] = useState('');
  const run = async (k: string, f: () => Promise<unknown>) => { setBusy(k); setErr(''); try { await f(); } catch (e) { setErrAt(k); setErr(errorText(e, t)); } finally { setBusy(null); } };
  return { busy, err, /** whose press failed: a switch of the list says its refusal under itself (SC-30, audit 06.12.2026 — the shared line was a screen below) */ errAt, run, /** a value the panel itself does not take (a date that has passed): said in the same line */ fail: (m: string) => { setErrAt(''); setErr(m); } };
}
function SecuritySettings({ s, host, t, lang }: { s: Security; host: Host; t: T; lang: Lang }) {
  const ui = useSave(t);
  // the label is edited in the entity registry; the registry mirror refreshes later, so the panel keeps its own answer meanwhile
  const [mine, setMine] = useState<Record<string, boolean>>({});
  const off = (id: string, was: boolean) => mine[id] ?? was;
  const flip = (id: string, was: boolean) => ui.run(`load:${id}`, async () => {
    if (!host.ws || !host.online) throw new CommandError('offline'); // the registry is written over the raw socket, which the command guard does not cover
    const row = await host.ws!<{ entity_entry?: { labels?: string[] }; labels?: string[] }>({ type: 'config/entity_registry/get', entity_id: id });
    const cur = (row.entity_entry?.labels ?? row.labels ?? []).filter(l => l !== VACATION_LABEL), next = !off(id, was);
    await host.ws!({ type: 'config/entity_registry/update', entity_id: id, labels: next ? [...cur, VACATION_LABEL] : cur });
    setMine(m => ({ ...m, [id]: next }));
  });
  const ex = s.exercise, today = houseToday(); // the HOUSE's day: the return date is a date of its calendar
  return <section className="at-sec-sec at-sec-set"><div className="hm-section-head"><h2>{sk(t, 'set.title')}</h2><small>{sk(t, 'set.admin')}</small></div>
    <div className="at-sec-set-grid">
      {s.vacation?.toId && <div className="at-sec-set-card">
        <b>{sk(t, 'set.back')}</b><small>{sk(t, 'set.backHint')}</small>
        <label className="at-sec-field"><span>{sk(t, 'set.backDate')}</span><Held type="date" min={today} value={s.vacation.to ?? ''} disabled={ui.busy !== null} onCommit={v => { if (!v && !s.vacation!.to) return; if (v && returnDate(v, today).error) { ui.fail(sk(t, 'ask.vacBackBad')); return; } /* an emptied field is the house's «no date» (CODEX-011), not a silent «keep the old one» */ void ui.run('back', () => host.call('input_datetime', 'set_datetime', { entity_id: s.vacation!.toId, datetime: `${v || NO_RETURN_DAY} 00:00:00` })); }} /></label>
      </div>}
      {s.leakTest && <div className="at-sec-set-card">
        <div className="at-sec-set-row"><span><b>{sk(t, 'set.leakTest')}</b><small>{s.leakTest.on && s.leakTest.since && s.leakTest.since + 30 * 60000 > Date.now() ? sk(t, 'set.leakTestOn', { t: clock(s.leakTest.since + 30 * 60000) }) : sk(t, 'set.leakTestHint')}</small></span>
          <button type="button" role="switch" className={`at-sec-sw-btn ${s.leakTest.on ? 'is-on' : ''}`} aria-checked={s.leakTest.on} aria-label={sk(t, 'set.leakTest')} aria-disabled={ui.busy !== null || undefined} aria-busy={ui.busy === 'lt' || undefined} onClick={() => { if (ui.busy === null) void ui.run('lt', () => host.call('input_boolean', s.leakTest!.on ? 'turn_off' : 'turn_on', { entity_id: s.leakTest!.id })); }}><i className="at-sec-sw" /></button></div>
      </div>}
      {ex && <div className="at-sec-set-card">
        <div className="at-sec-set-row"><span><b>{sk(t, 'set.exercise')}</b><small>{sk(t, 'set.exerciseHint')}</small></span>
          <button type="button" role="switch" className={`at-sec-sw-btn ${ex.on ? 'is-on' : ''}`} aria-checked={ex.on} aria-label={sk(t, 'set.exercise')} aria-disabled={ui.busy !== null || undefined} aria-busy={ui.busy === 'ex' || undefined} onClick={() => { if (ui.busy === null) void ui.run('ex', () => host.call('input_boolean', ex.on ? 'turn_off' : 'turn_on', { entity_id: ex.id })); }}><i className="at-sec-sw" /></button></div>
        <div className="at-sec-set-fields">
          {ex.timeId && <label className="at-sec-field"><span>{sk(t, 'set.time')}</span><Held type="time" value={ex.time ?? ''} disabled={ui.busy !== null || !ex.on} onCommit={v => { if (v) void ui.run('ext', () => host.call('input_datetime', 'set_datetime', { entity_id: ex.timeId, time: `${v}:00` })); }} /></label>}
          {ex.daysId && <label className="at-sec-field"><span>{sk(t, 'set.days')}</span><Held type="number" inputMode="numeric" min={1} max={30} step={1} value={String(ex.days ?? 7)} disabled={ui.busy !== null || !ex.on} onCommit={raw => { const v = Math.round(Number(raw)); /* SC-19: a number out of 1–30 (or none) is said, not silently turned back into the old one */ if (!raw.trim() || !(v >= 1 && v <= 30)) { ui.fail(sk(t, 'set.daysBad')); return; } void ui.run('exd', () => host.call('input_number', 'set_value', { entity_id: ex.daysId, value: v })); }} /></label>}
        </div>
        {!s.valve && <small className="at-sec-set-note">{sk(t, 'set.noValve')}</small>}
      </div>}
      {s.loads.length > 0 && <div className="at-sec-set-card at-sec-set-loads">
        <b>{sk(t, 'set.loads')}</b><small>{sk(t, 'set.loadsHint')}</small>
        <ul>{s.loads.map(l => { const o = off(l.id, l.off); return <li><span><b>{l.name}</b><small>{l.room}{l.room ? ' · ' : ''}{o ? sk(t, 'set.loadOff') : sk(t, 'set.loadKeep')}</small></span>
          <button type="button" role="switch" className={`at-sec-sw-btn ${o ? '' : 'is-on'}`} aria-checked={!o} aria-label={`${sk(t, 'set.keep')}: ${l.name}`} aria-disabled={ui.busy !== null || undefined} aria-busy={ui.busy === `load:${l.id}` || undefined} onClick={() => { if (ui.busy === null) void flip(l.id, l.off); }}><i className="at-sec-sw" /></button>{ui.err && ui.errAt === `load:${l.id}` && <p className="at-sec-err at-sec-err-row" role="alert">{failLine(sk(t, 'set.error'), ui.err)}</p>}</li>; })}</ul>
      </div>}
    </div>
    {ui.err && !ui.errAt.startsWith('load:') && <p className="at-sec-err" role="alert">{failLine(sk(t, 'set.error'), ui.err)}</p>}
  </section>;
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
/** U-12 (audit 12.12.2026): a door's or a window's last five openings and how long each stood open, from HA's logbook, read when its details
 *  open (and again when it opens or closes). A house that cannot answer shows nothing here: the rest of the details stand as they were. */
function Openings({ id, kind, since, host, t }: { id: string; kind: 'door' | 'window'; since: number | null; host: Host; t: T }) {
  const [rows, setRows] = useState<Opening[] | 'wait' | 'none'>('wait'), online = host.online;
  useEffect(() => { let alive = true; if (!host.ws || !online) { setRows('none'); return; }
    host.ws<LogRow[]>({ type: 'logbook/get_events', start_time: new Date(Date.now() - OPENINGS_DAYS * 864e5).toISOString(), entity_ids: [id] }).then(r => { if (alive) setRows(recentOpenings(Array.isArray(r) ? r : [], id)); }, () => { if (alive) setRows('none'); });
    return () => { alive = false; }; }, [host, id, online, since]);
  if (rows === 'none') return null;
  return <div className="at-osec-row at-sec-opens"><small>{t('c4a.openings' as Key)}</small>
    {rows === 'wait' ? <b>…</b> : !rows.length ? <b>{t('c4a.openings.none' as Key)}</b> : <ul>{rows.map(o => <li key={o.at}><b>{clock(o.at)}</b><span>{o.closedAt === null ? t(`c4a.${kind}.stillOpen` as Key) : openFor(o.closedAt - o.at, t)}</span></li>)}</ul>}
  </div>;
}
/** W-13 (audit 12.12.2026): water and gas of the last week in the journal — a leak (its flaps as one line), dry again, the valves and who turned them. */
function WaterFeed({ s, people: ppl, host, t, lang }: { s: Security; people: Array<{ user: string | null; name: string }>; host: Host; t: T; lang: Lang }) {
  const [rows, setRows] = useState<WaterEvent[] | null>(null), online = host.online;
  const sensors = s.hazards.filter(h => h.what === 'leak' || h.what === 'gas').map(h => ({ id: h.id, what: `${h.room || h.name}${h.spot ? `, ${h.spot}` : ''}`, gas: h.what === 'gas' })), valves = s.valves.map(v => ({ id: v.id, what: `${valveLabel(v, sk(t, 'valveName'))}${s.valves.length > 1 && v.room ? ` · ${v.room}` : ''}` }));
  const ids = [...sensors.map(x => x.id), ...valves.map(x => x.id)], key = ids.join(','), wetKey = s.hazards.map(h => `${h.id}:${h.alarm}`).join(',') + s.valves.map(v => v.state).join(',');
  useEffect(() => { let alive = true; if (!host.ws || !online || !ids.length) { if (!ids.length) setRows([]); return; }
    host.ws<LogRow[]>({ type: 'logbook/get_events', start_time: new Date(Date.now() - 7 * 864e5).toISOString(), entity_ids: ids }).then(r => { if (alive) setRows(readWaterEvents(Array.isArray(r) ? r : [], sensors, valves, ppl)); }, () => { if (alive) setRows([]); });
    return () => { alive = false; }; }, [host, key, wetKey, online, t, ppl.map(p => `${p.user}:${p.name}`).join(',')]);
  const list = (rows ?? []).slice(0, 12);
  // days by the house's calendar, as the times are (a phone abroad must not move an event near midnight to another day)
  const day = (ms: number) => { const d = houseDay(ms), today = houseDay(), y = houseDay(Date.now() - 864e5); return d === today ? t('osec.today' as Key) : d === y ? t('osec.yesterday' as Key) : new Date(ms).toLocaleDateString(locales[lang], { day: 'numeric', month: 'long', ...zoneOption() }); };
  const by = (e: WaterEvent) => e.by === 'auto' ? sk(t, 'ev.auto') : e.by === 'hand' ? sk(t, 'ev.notApp') : e.by ?? '';
  const head = (e: WaterEvent) => e.kind === 'closed' || e.kind === 'opened' ? `${e.what} ${sk(t, `ev.${e.kind}`)}` : `${sk(t, `ev.${e.kind}`)} · ${e.what}`;
  let last = '';
  return <section className="at-osec-feed at-sec-waterfeed">
    <div className="hm-section-head"><h2>{sk(t, 'feedWater')}</h2></div>
    {rows === null ? <p className="at-osec-empty">{host.ws ? '…' : sk(t, 'noData')}</p> : !list.length ? <p className="at-osec-empty">{sk(t, 'feedWater.none')}</p>
      : <div className="at-osec-events">{list.map(e => { const d = day(e.when), h = d !== last; last = d; const alarm = e.kind === 'leak' || e.kind === 'gas'; return <Fragment key={`${e.kind}:${e.what}:${e.when}`}>
        {h && <h3>{d}</h3>}
        <div className={`at-osec-ev is-${alarm ? 'triggered' : e.kind === 'closed' ? 'armed' : 'disarmed'}`}>
          <span className="at-osec-ev-top"><Ring kind={alarm ? 'alert' : e.kind === 'closed' ? 'closed' : 'open'} size={22} tone={alarm ? 'alarm' : 'off'} /><small>{clock(e.when)}</small></span>
          <b>{head(e)}{e.flaps ? ` · ${sk(t, 'ev.flaps', { n: e.flaps.n, s: e.flaps.seconds })}` : ''}{e.by ? ` · ${by(e)}` : ''}</b>
        </div></Fragment>; })}</div>}
  </section>;
}
