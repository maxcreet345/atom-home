/* The car family's UI (car.profiles.ts): the big tile on Home (the heating tile's footprint), the «Машина» page with its five tabs — Обзор,
 * Климат, Зарядка, История, Сервис — and the sheet, which is the same body inside the sheet's chrome. Reference: the Tesla app; the layout is
 * the owner's mock of 01.12.2026, drawn with the panel's own tokens and mechanics (the panel's `Ask`, `useRun`, segments, switch).
 * Reads and drives only the entities bound to the card (a reading the integration moved to its other mode's entity is read there:
 * car.profiles.ts `carBindings`; a command goes only where the installer bound it). Commands: one at a time, nothing while there is no link, a refusal said in words.
 * What cannot be taken back from afar asks first: unlocking, both trunks, letting the windows down, valet mode, the horn, keyless driving.
 * A screen that may not command the car (the access split) gets the readings and none of the controls. */
import { useRangeCommit } from '../ui/range-commit.ts';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createContext } from 'preact';
import type { ComponentChildren, JSX } from 'preact';
import type { ApplianceSheetProps, ApplianceTileProps, AppliancePageProps, ApplianceUi } from './types.ts';
import type { InstanceView } from '../model/card-catalog.ts';
import type { Registry } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import type { Key, T } from '../i18n/index.ts';
import type { Lang } from '../ui/format.ts';
import { Icon } from '../ui/primitives.tsx';
import { Switch, AccessoryTile } from '../ui/cards.tsx';
import { useSlotSize } from '../ui/slot-size.ts';
import { usePhoto } from '../ui/photo.tsx';
import { Ask, type Question } from '../ui/setup.tsx';
import { useRun } from '../modules/kettle.tsx';
import { mayControl } from '../runtime/actions.ts';
import { layoutX } from '../model/energy-report.ts';
import { houseDate } from '../runtime/zone.ts';
import { family, readCarBound, carBindings, depict, carPhotos, carNum, withUnit, unitText, unitSuffix, degrees, pressureText, clock, dayText, whenText, spanText, agoText, placeText, tagText, chargingText, fullText, statusWord, statusLine, captionLine, barTone, windowsState, relayBlocks, historyItems, journalOf, journalText,
  PICTURES, CORNERS, HIST_GROUPS, JOURNAL_ROLES, LOW_SOC, type CarRead, type Picture, type Corner, type Heater, type HistItem, type JournalRow, type PartKey, type CarButton } from './car.profiles.ts';

const w = (t: T, k: string, p?: Record<string, string | number>) => t(`car.${k}` as Key, p);
/** a word the dictionary may not have (an option of a newer integration): said as the integration names it */
const opt = (t: T, group: string, o: string) => { const k = `car.${group}.${o}` as Key, v = t(k); return v === k ? o.replace(/_/g, ' ') : v; };
export const CAR_TABS = ['overview', 'climate', 'charge', 'history', 'service'] as const;
export type CarTab = typeof CAR_TABS[number];
export const tabOf = (v: string | null | undefined): CarTab => (CAR_TABS as readonly string[]).includes(v ?? '') ? v as CarTab : 'overview';
function useNow(ms = 20_000) { const [now, setNow] = useState(() => Date.now()); useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]); return now; }
function useWidth<E extends HTMLElement>() {
  const ref = useRef<E>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const read = () => setWidth(el.clientWidth); read(); if (typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, width] as const;
}

// ---------------------------------------------------------------- drawings
const GLYPHS: Record<string, JSX.Element> = {
  trunk: <><path d="M3 16h18v-3l-4-1-3-4H8" /><path d="M8 8L4 5" /><circle cx="7" cy="17" r="1.6" /><circle cx="17" cy="17" r="1.6" /></>,
  frunk: <><path d="M21 16H3v-3l4-1 3-4h6" /><path d="M16 8l4-3" /><circle cx="7" cy="17" r="1.6" /><circle cx="17" cy="17" r="1.6" /></>,
  window: <><rect x="5" y="4" width="14" height="16" rx="2" /><path d="M5 12h14M12 15v3M10 16.5l2 1.5 2-1.5" /></>,
};
function Glyph({ name, size = 26 }: { name: string; size?: number }) { return GLYPHS[name] ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{GLYPHS[name]}</svg> : <Icon name={name} size={size} />; }
const Bolt = () => <svg className="at-car-bolt" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h6l-1 8 9-12h-6z" /></svg>;
/** A drawn car, side on: what stands in a house that has no picture of its own. */
function CarArt() {
  return <svg className="at-car-art" viewBox="0 0 200 84" aria-hidden="true">
    <path className="at-car-art-body" d="M14 58c0-8 6-12 16-14l22-4c10-12 24-20 44-20h28c18 0 32 8 44 20l14 4c6 2 8 6 8 12v6c0 3-2 5-5 5h-12a16 16 0 0 0-32 0H76a16 16 0 0 0-32 0H20c-4 0-6-3-6-6z" />
    <path className="at-car-art-glass" d="M62 40c8-9 20-14 34-14h8v14zM110 26h14c12 0 22 5 30 14h-44z" />
    <circle className="at-car-art-wheel" cx="60" cy="67" r="12" /><circle className="at-car-art-wheel" cx="157" cy="67" r="12" />
  </svg>;
}
/** The car's picture by its state, what is open under it as tags. With no picture of the house: its device's photo, then the drawing — and then
 * every open thing is a tag, the picture showing none. `compact` (the tile): the first tag and «и ещё N». */
function CarPicture({ r, photos, fallback, name, compact, t }: { r: CarRead; photos: Partial<Record<Picture, string>>; fallback: string | null; name: string; compact?: boolean; t: T }) {
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const have = new Set(PICTURES.filter(k => photos[k] && !broken.has(photos[k]!))), { picture, tags } = depict(r, have);
  const src = have.has(picture) ? photos[picture]! : fallback && !broken.has(fallback) ? fallback : null;
  const shown = have.has(picture) ? picture : 'closed', what = w(t, `pic.${shown === 'charging' ? (r.isCharging ? 'charging' : 'cable') : shown}`);
  const alt = `${name}: ${what}${tags.length ? `. ${w(t, 'pic.also')}: ${tags.map(x => tagText(x, t).toLowerCase()).join(', ')}` : ''}`;
  const list = compact && tags.length > 1 ? [tagText(tags[0], t), w(t, 'more', { n: tags.length - 1 })] : tags.map(x => tagText(x, t));
  return <div className={`at-car-photo is-${r.link} ${shown === 'trunk' && src ? 'is-tall' : ''} ${src ? '' : 'is-art'}`} data-car-picture={src ? shown : 'art'} data-role="trunk frunk doorFl cable">
    {src ? <img src={src} alt={alt} decoding="async" onError={() => setBroken(b => new Set([...b, src]))} /> : <span className="at-car-art-box" role="img" aria-label={alt}><CarArt /></span>}
    {src && r.isCharging && shown === 'charging' && <span className="at-car-port" aria-hidden="true" />}
    {list.length > 0 && <span className="at-car-tags" data-car-tags>{list.map(x => <i>{x}</i>)}</span>}
  </div>;
}
function Bar({ r, t, lang }: { r: CarRead; t: T; lang: Lang }) {
  const soc = Math.max(0, Math.min(100, r.soc ?? 0)), lim = r.limit.value;
  return <div className={`at-car-bar is-${barTone(r)} ${r.link === 'offline' ? 'is-stale' : ''}`} role="img" data-role="battery limit" aria-label={w(t, 'bar', { p: carNum(r.soc, lang), l: carNum(lim, lang) })}>
    <span style={{ width: `${soc}%` }} />{lim !== null && <em style={{ left: `calc(${Math.max(0, Math.min(100, lim))}% - 1px)` }} />}
  </div>;
}
const Soc = ({ r, t, lang }: { r: CarRead; t: T; lang: Lang }) => <div className="at-car-soc"><b data-role="battery">{carNum(r.soc, lang)}{r.soc !== null && <i>%</i>}</b><span data-role="range">{withUnit(r.range, r.rangeUnit, t, lang)}</span></div>;
/** The car from above: open doors swung out, open trunks and windows marked, the charge port and the guard as dots. */
function TopCar({ r, t }: { r: CarRead; t: T }) {
  const is = (k: PartKey) => r.parts.find(p => p.key === k)?.open === true, vent = r.vent === 'open';
  const door = (k: PartKey, x: number, y1: number, y2: number, turn: number) => <path d={`M${x} ${y1}v${y2 - y1}`} className={is(k) ? 'is-open' : ''} transform={is(k) ? `rotate(${turn} ${x} ${y1})` : undefined} />;
  const glass = (k: PartKey, x: number, y1: number, y2: number) => is(k) || vent ? <path d={`M${x} ${y1}v${y2 - y1}`} /> : null;
  return <svg className="at-car-top" viewBox="0 0 150 250" role="img" aria-label={`${w(t, 'top')}: ${r.open.length ? r.open.map(x => tagText(x, t).toLowerCase()).join(', ') : w(t, 'allClosed').toLowerCase()}`}>
    <g className="at-car-top-wheels"><rect x="28" y="50" width="9" height="30" rx="4" /><rect x="113" y="50" width="9" height="30" rx="4" /><rect x="28" y="176" width="9" height="30" rx="4" /><rect x="113" y="176" width="9" height="30" rx="4" /></g>
    <rect className="at-car-top-body" x="36" y="14" width="78" height="222" rx="32" />
    <path className={`at-car-top-lid ${is('frunk') ? 'is-open' : ''}`} d="M46 46q29-16 58 0v24H46z" />
    <g className="at-car-top-glass"><path d="M46 80q29-12 58 0l-5 28H51z" /><rect x="50" y="110" width="50" height="68" rx="9" /><path d="M51 182h48l5 20q-29 9-58 0z" /></g>
    <path className={`at-car-top-lid ${is('trunk') ? 'is-open' : ''}`} d="M46 208q29 12 58 0v14q-29 12-58 0z" />
    <g className="at-car-top-doors">{door('doorFl', 36, 92, 134, 24)}{door('doorRl', 36, 140, 180, 24)}{door('doorFr', 114, 92, 134, -24)}{door('doorRr', 114, 140, 180, -24)}</g>
    <g className="at-car-top-vent">{glass('windowFl', 43, 96, 130)}{glass('windowRl', 43, 144, 176)}{glass('windowFr', 107, 96, 130)}{glass('windowRr', 107, 144, 176)}</g>
    {(r.port === 'open' || r.isCharging) && <circle className="at-car-top-port" cx="37" cy="214" r="8" />}
    {r.sentry === true && <circle className="at-car-top-guard" cx="75" cy="141" r="7" />}
  </svg>;
}

// ---------------------------------------------------------------- one car's state and commands
type Run = ReturnType<typeof useRun>;
interface Ctx {
  r: CarRead; /** what the card reads by (`carBindings`) */ B: Record<string, string>; t: T; lang: Lang; now: number; ui: Run; name: string; photos: Partial<Record<Picture, string>>; fallback: string | null;
  /** this screen may not command the car: readings only */ ro: boolean; /** no link: nothing is sent */ off: boolean; admin: boolean;
  ask: (q: Question) => void; /** one service call to the entity of a field */ send: (key: string, role: string, domain: string, service: string, data?: Record<string, unknown>) => Promise<boolean>;
  /** the control `key` waits: its command is on its way, queued behind another one, or sent and the car has not answered with the new state yet */ busy: (key: string) => boolean;
  /** a field the card has and may show a control for */ can: (role: string) => boolean; /** `data-role` of what is drawn from several fields: those of them the card has */ roles: (...roles: string[]) => string | undefined;
  lock: () => void; climate: () => void; charge: () => void; port: () => void;
}
/** A command that sets what the control's own state tells (on/off, locked, open): its direction is read from that state, so the same control
 * is not sent again until the car answers with the new state — a Tesla answers the house at once and changes its state a moment later, and a
 * second tap in that gap sent «turn on» twice (EC-14 of the audit of 02.12.2026). Values (a temperature, an option) are not: the last one wins. */
const TOGGLES = new Set(['turn_on', 'turn_off', 'lock', 'unlock', 'open_cover', 'close_cover', 'media_play', 'media_pause']);
const WATCHED = new Set(['lock', 'climate', 'switch', 'cover']);
export const CAR_HOLD_MS = 6000;
/** EC2-02 (audit 06.12.2026): how long a value the car accepted may take to show before the panel says the car kept its own (a sleeping car wakes first) */
export const CAR_NO_EFFECT_MS = 20000;
/** «Last intent wins» (EC-13 of the audit of 02.12.2026): a tap while another command of the car is on its way was dropped without a word — the
 * value blinked and went back. Now each control keeps its latest wish and it goes out as soon as the one before it is answered; a toggle tapped
 * again while its own command waits is the same wish, not a second one. Nothing is sent after the page is closed or while the car is out of reach. */
function useCarQueue(ui: Run, registry: Registry, off: boolean) {
  type Wish = { key: string; steps: Array<[string, string, Record<string, unknown>]>; done: Array<(ok: boolean) => void> };
  type Held = { id: string; was: string | undefined; timer: ReturnType<typeof setTimeout> };
  const wishes = useRef(new Map<string, Wish>()), timer = useRef<ReturnType<typeof setTimeout> | null>(null), alive = useRef(true), offRef = useRef(off); offRef.current = off;
  // the latest registry and runner: a queued wish goes out from a timer, after the render that queued it
  const regRef = useRef(registry), uiRef = useRef(ui); regRef.current = registry; uiRef.current = ui;
  const held = useRef(new Map<string, Held>()), [, redraw] = useState(0);
  const stateOf = (id: string) => regRef.current.states[id]?.state;
  const free = (key: string) => { const h = held.current.get(key); if (!h) return; clearTimeout(h.timer); held.current.delete(key); redraw(n => n + 1); };
  // each held control is free again once the car answers with another state, or when its wait is over
  useEffect(() => { for (const [k, h] of [...held.current]) if (stateOf(h.id) !== h.was) free(k); });
  useEffect(() => () => { alive.current = false; if (timer.current) clearTimeout(timer.current); for (const h of held.current.values()) clearTimeout(h.timer); held.current.clear(); for (const x of wishes.current.values()) x.done.forEach(f => f(false)); wishes.current.clear(); }, []);
  const control = (key: string) => key.split(':')[0];
  const go = async (x: Wish) => {
    const [domain, service, data] = x.steps[0], id = typeof data.entity_id === 'string' ? data.entity_id : '', was = stateOf(id);
    const ok = await uiRef.current.run(x.key, x.steps);
    if (ok && alive.current && TOGGLES.has(service) && WATCHED.has(domain) && id) { free(x.key); held.current.set(x.key, { id, was, timer: setTimeout(() => free(x.key), CAR_HOLD_MS) }); redraw(n => n + 1); }
    // EC2-01 (audit 06.12.2026): a button of the car («Разбудить») pressed again while the car has not answered was a second paid command: held for
    // the same time, by the clock only (a button's own state is the moment it was pressed, it changes at once)
    else if (ok && alive.current && service === 'press') { free(x.key); held.current.set(x.key, { id: '', was: undefined, timer: setTimeout(() => free(x.key), CAR_HOLD_MS) }); redraw(n => n + 1); }
    x.done.forEach(f => f(ok)); return ok;
  };
  const pump = () => {
    timer.current = null; if (!alive.current) return;
    if (uiRef.current.running()) { timer.current = setTimeout(pump, 300); return; }
    const first = wishes.current.entries().next().value; if (!first) return;
    const [k, x] = first; wishes.current.delete(k); redraw(n => n + 1);
    if (offRef.current) { x.done.forEach(f => f(false)); if (wishes.current.size) timer.current = setTimeout(pump, 0); return; }
    void go(x).then(() => { if (alive.current && wishes.current.size && !timer.current) timer.current = setTimeout(pump, 0); });
  };
  const send = (key: string, domain: string, service: string, data: Record<string, unknown>): Promise<boolean> => {
    if (offRef.current || !alive.current) return Promise.resolve(false);
    const steps: Wish['steps'] = [[domain, service, data]], toggle = TOGGLES.has(service) || service === 'press';
    // the same toggle once more while the car has not answered the first: nothing new to send
    if (toggle && (held.current.has(key) || ui.busy === key || wishes.current.get(control(key))?.key === key)) return Promise.resolve(false);
    if (!ui.running() && !wishes.current.size) return go({ key, steps, done: [] });
    return new Promise<boolean>(done => {
      const c = control(key), had = wishes.current.get(c);
      wishes.current.delete(c); wishes.current.set(c, { key, steps, done: [...(had?.done ?? []), done] }); redraw(n => n + 1);
      if (!timer.current) timer.current = setTimeout(pump, 300);
    });
  };
  const busy = (key: string) => ui.busy === key || held.current.has(key) || [...wishes.current.values()].some(x => x.key === key);
  return { send, busy };
}
function useCar(view: InstanceView, registry: Registry, host: Host, t: T, lang: Lang, inert = false): Ctx & { question: Question | null; closeAsk: () => void } {
  const now = useNow(), stored = view.instance.bindings, B = useMemo(() => carBindings(registry, stored), [registry, stored]), r = useMemo(() => readCarBound(registry, B, now, host.online), [registry, B, Math.floor(now / 20_000), host.online]);
  const ui = useRun(host, t), [question, setQuestion] = useState<Question | null>(null), fallback = usePhoto(stored.battery) ?? view.device.photo ?? null;
  const ro = inert || !mayControl(stored.lock ?? stored.battery, 'lock'), off = r.link === 'offline';
  const q = useCarQueue(ui, registry, off);
  // a command goes to the entity the installer bound, never to one the card found by itself
  const send: Ctx['send'] = (key, role, domain, service, data = {}) => stored[role] && stored[role] === B[role] && !ro ? q.send(key, domain, service, { entity_id: stored[role], ...data }) : Promise.resolve(false);
  const ask = (q: Question) => { if (!ro && !off) setQuestion(q); };
  return {
    r, B, t, lang, now, ui, ro, off, admin: !!host.admin, ask, send, busy: q.busy, name: view.device.name, photos: carPhotos(view.instance), fallback, question, closeAsk: () => setQuestion(null),
    can: role => r.has(role), roles: (...list) => list.filter(x => r.has(x)).join(' ') || undefined,
    // an unknown lock state is locked again, never opened
    lock: () => r.locked === true ? ask({ text: w(t, 'ask.unlock'), yes: w(t, 'ask.unlock.yes'), run: () => void send('lock', 'lock', 'lock', 'unlock') }) : void send('lock', 'lock', 'lock', 'lock'),
    climate: () => void send('climate', 'climate', 'climate', r.climate.on ? 'turn_off' : 'turn_on'),
    charge: () => void send('charge', 'charge', 'switch', r.isCharging ? 'turn_off' : 'turn_on'),
    port: () => void send('port', 'port', 'cover', r.port === 'open' ? 'close_cover' : 'open_cover'),
  };
}
/** A command's button. On a screen that may not command the car it is not drawn — or, when it carries a reading (`keep`), drawn as plain text. */
function Do({ c, k, role, cls = 'hm-pill at-car-btn', primary, disabled, label, pressed, onClick, keep, children }: { c: Ctx; k: string; role: string | undefined; cls?: string; primary?: boolean; disabled?: boolean; label?: string; pressed?: boolean; onClick: () => void; keep?: boolean; children: ComponentChildren }) {
  if (c.ro) return keep ? <span className={`${cls} is-static`} data-role={role}>{children}</span> : null;
  return <button type="button" className={`${cls} ${primary ? 'is-primary' : ''}`} data-role={role} data-car-act={k} aria-label={label} aria-pressed={pressed} aria-busy={c.busy(k) || undefined} disabled={c.off || disabled} onClick={onClick}>{children}</button>;
}
const onOff = (v: boolean | null, t: T, yes = 'on', no = 'off') => v === null ? '—' : w(t, v ? yes : no);
/** The level of a block's heading: h2 under the page's h1, h3 under the sheet's h2 (no level skipped). */
const HeadLevel = createContext<'h2' | 'h3'>('h2');
function Blk({ title, side, children, cls = '', role }: { title?: string; side?: ComponentChildren; children: ComponentChildren; cls?: string; role?: string }) {
  const H = useContext(HeadLevel);
  return <section className={`at-car-blk ${cls}`} data-role={role}>{title && <H>{title}{side !== undefined && side !== null && side !== '' && <small>{side}</small>}</H>}{children}</section>;
}
function Row({ title, sub, role, children }: { title: string; sub?: string | null; role?: string; children?: ComponentChildren }) {
  return <div className="at-car-row" data-role={role}><span className="at-car-row-tx"><strong>{title}</strong>{sub ? <small>{sub}</small> : null}</span>{children}</div>;
}
const Val = ({ children, tone }: { children: ComponentChildren; tone?: string }) => <b className={`at-car-val ${tone ? `is-${tone}` : ''}`}>{children}</b>;
/** A switch of the car; on a view-only screen its state in a word. */
function Flip({ c, k, role, title, sub, value, onAsk }: { c: Ctx; k: string; role: string; title: string; sub?: string; value: boolean | null; /** turning it on asks first */ onAsk?: Question }) {
  if (!c.can(role)) return null;
  const turn = (on: boolean) => void c.send(k, role, 'switch', on ? 'turn_on' : 'turn_off');
  return <Row title={title} sub={sub} role={role}>{c.ro ? <Val>{onOff(value, c.t)}</Val> : <Switch on={value === true} pending={c.busy(k)} disabled={c.off || value === null} label={title} onToggle={() => value !== true && onAsk ? c.ask({ ...onAsk, run: () => turn(true) }) : turn(value !== true)} />}</Row>;
}
/** One of several: the options of a mode as segments (a mode list of two to four). */
function Opts({ c, k, role, label, items, current, onPick }: { c: Ctx; k: string; role: string; label: string; items: Array<[string, string]>; current: string | null; onPick: (v: string) => void }) {
  if (c.ro) return <p className="at-car-sub" data-role={role}>{label}: <b>{items.find(i => i[0] === current)?.[1] ?? '—'}</b></p>;
  return <div className="at-car-opts" role="group" aria-label={label} data-role={role}>{items.map(([v, text]) => <button type="button" aria-pressed={current === v} className={current === v ? 'is-on' : ''} aria-busy={c.busy(`${k}:${v}`) || undefined} disabled={c.off} onClick={() => { if (current !== v) onPick(v); }}>{text}</button>)}</div>;
}
const Flag = ({ on, bad, role, children }: { on?: boolean; bad?: boolean; role: string | undefined; children: ComponentChildren }) => <span className={`at-car-flag ${on ? 'is-on' : ''} ${bad ? 'is-bad' : ''}`} data-role={role}>{children}</span>;
/** A line of several things told with «·» between them: it breaks only after a «·», never inside one («через 24 ч» / «15 мин»). */
function Parts({ items, lead, icon }: { items: Array<string | null | false | undefined>; /** the first one stands out */ lead?: boolean; /** a mark before the first one, on its line */ icon?: ComponentChildren }) {
  const list = items.filter((x): x is string => !!x);
  return <span className="at-car-pcs">{list.map((x, i) => <>{i > 0 && '\u00a0· '}{i === 0 && lead ? <b>{icon}{x}</b> : <span>{i === 0 && icon}{x}</span>}</>)}</span>;
}
const Cell = ({ value, label, role }: { value: string; label: string; role: string }) => <div data-role={role}><b>{value}</b><small>{label}</small></div>;

// ---------------------------------------------------------------- the tile
export function CarTile({ view, registry, host, t, lang, onOpen, inert }: ApplianceTileProps) {
  const c = useCar(view, registry, host, t, lang, inert), { r, now } = c, slot = useSlotSize();
  const line = statusLine(r, now, t, lang), cap = captionLine(r, now, t, lang);
  // on an arranged screen a slot of one cell, one row or one column has no room for the car: the plain tile with the same line
  if (slot && (slot.size === 's' || slot.size === 'w' || slot.size === 't')) return <AccessoryTile device={{ ...view.device, tileLine: family.tileLine?.(registry, view.instance, t, lang) ?? line }} name={c.name} pending={false} onOpen={onOpen} t={t} lang={lang} />;
  const third: [string, string, string, boolean, () => void, boolean] = r.isCharging ? ['charge', 'charge', w(t, 'tile.stop'), true, c.charge, false] : r.cable === true && c.can('charge') ? ['charge', 'charge', w(t, 'tile.start'), false, c.charge, relayBlocks(r)] : ['port', 'port', w(t, r.port === null ? 'tile.port' : r.port === 'open' ? 'tile.portClose' : 'tile.portOpen') /* U04 (audit 22.12.2026): the action and its object, not the noun alone */, r.port === 'open', r.port === 'open' ? c.port : () => c.ask({ text: w(t, 'ask.portOpen'), yes: w(t, 'ask.portOpen.yes'), run: c.port }) /* a flap opened from Home by a stray tap: asked first, as unlocking is */, r.port === null];
  const act = (k: string, role: string, icon: string, text: string, on: boolean, label: string, run: () => void, dis = false) => c.can(role) ? <Do c={c} k={k} role={role} cls={`at-car-act ${on ? 'is-on' : ''}`} keep label={label} disabled={dis} onClick={run}><Icon name={icon} size={18} /><span>{text}</span></Do> : <span className="at-car-act is-none" aria-hidden="true" />;
  return <div className={`ah-tile hm-card at-car-tile tone-${r.tone} is-${r.link}`} data-device-key={view.device.key} data-car-tile={statusWord(r)}>
    <button type="button" className="at-car-open" aria-label={`${c.name}: ${line}. ${w(t, 'openPage')}`} onClick={onOpen} />
    <div className="at-car-tile-head"><strong>{c.name}</strong><small data-role="status location"><i className={`at-car-dot ${r.link === 'online' ? '' : 'is-off'}`} aria-hidden="true" /><span>{line}</span></small></div>
    <div className="at-car-tile-body">
      <div className="at-car-tile-pic"><CarPicture r={r} photos={c.photos} fallback={c.fallback} name={c.name} compact t={t} /></div>
      <Soc r={r} t={t} lang={lang} /><Bar r={r} t={t} lang={lang} />
      {c.ui.err ? <p className="at-car-cap is-err" role="alert">{c.ui.err}</p> : <p className="at-car-cap" data-role="inside outside chargerPower"><Parts icon={cap.bolt ? <Bolt /> : null} items={[cap.lead, ...cap.rest.split(' · ')]} lead={!!cap.lead} /></p>}
    </div>
    <div className="at-car-acts">
      {act('lock', 'lock', r.locked === false ? 'unlock' : 'lock', w(t, r.locked === false ? 'lock.open' : r.locked === true ? 'lock.closed' : 'lock.name'), r.locked === false, `${w(t, 'lock.name')}: ${w(t, r.locked === false ? 'lock.open' : 'lock.closed').toLowerCase()}. ${w(t, r.locked === false ? 'lock.do' : 'lock.undo')}`, c.lock)}
      {act('climate', 'climate', 'fan', r.climate.on && r.climate.target !== null ? degrees(r.climate.target, lang) : w(t, 'climate.name'), r.climate.on === true, `${w(t, 'climate.name')}: ${onOff(r.climate.on, t).toLowerCase()}. ${w(t, r.climate.on ? 'climate.off' : 'climate.on')}`, c.climate)}
      {act(third[0], third[1], 'bolt', third[2], third[3], third[0] === 'charge' && relayBlocks(r) ? `${third[2]}. ${w(t, 'chg.relayOff')}` : third[2], third[4], third[5])}
    </div>
    {c.question && <Ask q={c.question} t={t} onClose={c.closeAsk} />}
  </div>;
}

// ---------------------------------------------------------------- Обзор
function Overview({ c }: { c: Ctx }) {
  const { r, t, lang, now } = c, [all, setAll] = useState(false), list = useRef<HTMLDivElement>(null);
  // EC-17: «Показать все» opens the list where the eye is — scrolled into view, not grown below the screen's edge with nothing seen to change
  useEffect(() => { const el = list.current, tall = !!el && el.getBoundingClientRect().height > innerHeight * 0.8, to = tall ? el.closest('section') ?? el : el; if (!all || !to?.scrollIntoView) return; to.scrollIntoView({ block: tall ? 'start' : 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [all]);
  // EC2-08: the charge port open with the cable in it is the charging's, not «open» — it is not counted, and its row says «с кабелем»
  const plugged = (p: CarRead['parts'][number]) => p.key === 'port' && p.open === true && r.cable === true;
  const opened = r.parts.filter(p => p.open === true && !plugged(p)), rows = all ? r.parts : r.parts.filter(p => p.open === true), moving = r.driving || r.hasRoute;
  const say = r.isCharging ? null : r.link === 'offline' ? w(t, 'dataAgo', { ago: agoText(r.seen, now, t) }) : r.cable === true ? chargingText(r, t) : [w(t, r.soc !== null && r.soc < LOW_SOC ? 'lowSoc' : 'notCharging'), r.limit.value !== null ? w(t, 'chargeTo', { p: carNum(r.limit.value, lang) }) : null].filter(Boolean).join(' · ');
  const q = (k: string, role: string, icon: string, name: string, state: string, tone: '' | 'on' | 'open', run: () => void, dis = false, also: string[] = []) => c.can(role) ? <Do c={c} k={k} role={c.roles(role, ...also)} cls={`at-car-q ${tone ? `is-${tone}` : ''}`} keep label={`${name}: ${state}`} disabled={dis} onClick={run}><span className="at-car-q-ring"><Glyph name={icon} /></span><b>{name}</b><small>{state}</small></Do> : null;
  // EC-08: the windows by their own sensors too — an open window is «Открыто: N» and the button closes them, never «Закрыты» that asks to let them down
  const win = windowsState(r);
  const cover = (role: 'trunk' | 'frunk' | 'vent', state: 'open' | 'closed' | null, canClose: boolean) => () => state === 'open' ? (canClose ? void c.send(role, role, 'cover', 'close_cover') : undefined) : c.ask({ text: w(t, `ask.${role}`), yes: w(t, `ask.${role}.yes`), run: () => void c.send(role, role, 'cover', 'open_cover') });
  return <>
    <Blk cls="at-car-stage">
      <div className="at-car-stage-pic"><CarPicture r={r} photos={c.photos} fallback={c.fallback} name={c.name} compact t={t} /></div>
      <div className="at-car-stage-info"><Soc r={r} t={t} lang={lang} /><Bar r={r} t={t} lang={lang} />
        {r.isCharging ? <p className="at-car-kwline" data-role="chargerPower timeToFull charging"><Parts icon={<Bolt />} items={[r.kw !== null ? withUnit(r.kw, 'kW', t, lang, 1) : w(t, 'st.charging'), ...(fullText(r, now, t, lang) ?? '').split(' · ')]} /></p> : <p className="at-car-sub" data-role="charging timeToFull">{say}</p>}
        <div className="at-car-flags">
          {c.can('usable') && <Flag role="usable">{w(t, 'usable', { p: carNum(r.usable, lang) })}</Flag>}
          {c.can('energyLeft') && <Flag role="energyLeft">{w(t, 'energyLeft', { v: withUnit(r.energyLeft, 'kWh', t, lang, 1) })}</Flag>}
          {c.can('rangeIdeal') && <Flag role="rangeIdeal">{w(t, 'rangeIdeal', { v: withUnit(r.rangeIdeal, r.rangeUnit, t, lang) })}</Flag>}
          {c.can('rangeEst') && <Flag role="rangeEst">{w(t, 'rangeEst', { v: withUnit(r.rangeEst, r.rangeUnit, t, lang) })}</Flag>}
        </div></div>
    </Blk>
    <section className="at-car-qa" aria-label={w(t, 'quick')}>
      {q('lock', 'lock', r.locked === false ? 'unlock' : 'lock', w(t, 'lock.name'), r.locked === null ? '—' : w(t, r.locked ? 'lock.closed' : 'lock.open'), r.locked === false ? 'open' : '', c.lock)}
      {q('climate', 'climate', 'fan', w(t, 'climate.name'), r.climate.on === null ? '—' : r.climate.on ? degrees(r.climate.target, lang) : w(t, 'off'), r.climate.on ? 'on' : '', c.climate)}
      {q('sentry', 'sentry', 'eye', w(t, 'sentry.name'), r.sentry === null ? '—' : r.sentry && r.sentryState ? w(t, `sentry.s.${r.sentryState}`) : w(t, r.sentry ? 'sentry.on' : 'off'), r.sentryState === 'panic' ? 'open' : r.sentry ? 'on' : '', () => void c.send('sentry', 'sentry', 'switch', r.sentry ? 'turn_off' : 'turn_on'), r.sentry === null, ['sentryState'])}
      {q('trunk', 'trunk', 'trunk', w(t, 'trunk.name'), r.trunk === null ? '—' : w(t, r.trunk === 'open' ? (r.canClose.trunk ? 'isOpen.m' : 'byHand') : 'isClosed.m'), r.trunk === 'open' ? 'open' : '', cover('trunk', r.trunk, r.canClose.trunk), r.trunk === null || (r.trunk === 'open' && !r.canClose.trunk))}
      {q('frunk', 'frunk', 'frunk', w(t, 'frunk.name'), r.frunk === null ? '—' : w(t, r.frunk === 'open' ? (r.canClose.frunk ? 'isOpen.m' : 'byHand') : 'isClosed.m'), r.frunk === 'open' ? 'open' : '', cover('frunk', r.frunk, r.canClose.frunk), r.frunk === null || (r.frunk === 'open' && !r.canClose.frunk))}
      {q('vent', 'vent', 'window', w(t, 'vent.name'), win.open === null ? '—' : win.n ? w(t, 'vent.openN', { n: win.n }) : w(t, win.open ? 'vent.open' : 'vent.closed'), win.open ? 'open' : '', cover('vent', win.open === null ? null : win.open ? 'open' : 'closed', r.canClose.vent), win.open === null || (win.open && !r.canClose.vent), CORNERS.map(c => `window${c}`))}
    </section>
    <div className="at-car-cols"><div className="at-car-col">
      <Blk title={w(t, 'parts.title')} side={opened.length ? w(t, 'parts.open', { n: opened.length }) : w(t, 'allClosed')}>
        <div className="at-car-body2">
          <div className="at-car-topbox"><TopCar r={r} t={t} />{r.tires.map(x => <span className={`at-car-tp is-${x.corner.toLowerCase()} ${x.warn ? 'is-bad' : ''}`} data-role={c.roles(`tire${x.corner}`, `tireWarn${x.corner}`)}>{pressureText(x.pressure, r.tireUnit, lang)}</span>)}</div>
          <div className="at-car-parts" ref={list} data-role={all ? r.parts.map(p => p.key).join(' ') : undefined}>
            {rows.length ? rows.map(p => <Row title={tagText(p.key, t)} role={p.key}><Val tone={p.open && !plugged(p) ? 'open' : ''}>{p.open === null ? '—' : plugged(p) ? w(t, 'port.withCable') : w(t, p.open ? 'isOpen.n' : 'isClosed.n')}</Val></Row>)
              : <p className="at-car-sub">{w(t, r.tireWarn ? 'parts.calmTires' : 'parts.calm', { u: unitText(r.tireUnit, t) })}</p>}
            {r.parts.length > 0 && <button type="button" className="at-car-link" data-keep aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? w(t, 'parts.onlyOpen') : w(t, 'parts.all', { n: r.parts.length })}</button>}
          </div>
        </div>
      </Blk>
    </div><div className="at-car-col">
      <Blk title={w(t, 'where.title')} side={<span data-role="status">{w(t, `link.${r.link}`)}</span>}>
        {(c.can('location') || c.can('atHome') || c.can('atWork')) && <Row title={placeText(r, t) ?? w(t, 'where.unknown')} sub={r.placeAt === null ? null : w(t, r.link === 'offline' ? 'where.last' : 'where.updated', { ago: agoText(r.placeAt, now, t) })} role={c.roles('location', 'atHome', 'atWork')} />}
        {(c.can('userPresent') || c.can('seatOccupied')) && <Row title={w(t, 'user.title')} sub={r.userPresent === null ? null : r.userBy === 'seat' ? w(t, r.userPresent ? 'user.seat.yes' : 'user.seat.no') : w(t, r.userPresent ? 'user.yes' : 'user.no')} role={c.roles('userPresent', 'seatOccupied')}><Val>{onOff(r.userPresent, t, 'yes', 'no')}</Val></Row>}
        {c.can('shift') && <Row title={w(t, 'gear.title')} role="shift"><Val>{r.shift ? w(t, `gear.${r.shift}`) : '—'}</Val></Row>}
      </Blk>
      <Blk title={w(t, 'trip.title')} side={r.driving ? w(t, 'trip.on') : r.hasRoute ? w(t, 'trip.route') : w(t, 'trip.none')}>
        {moving ? <><div className="at-car-dl">
          {c.can('speed') && <Cell role="speed" value={withUnit(r.speed, r.speedUnit, t, lang)} label={w(t, 'trip.speed')} />}
          {c.can('power') && <Cell role="power" value={withUnit(r.power, 'kW', t, lang)} label={w(t, 'trip.power')} />}
          {c.can('arrival') && <Cell role="arrival" value={r.arriveAt === null ? '—' : clock(r.arriveAt, lang)} label={(day => day ? w(t, 'trip.arrivalOn', { day }) : w(t, 'trip.arrival'))(r.arriveAt === null ? null : dayText(r.arriveAt, now, t, lang))} />}
          {c.can('distance') && <Cell role="distance" value={withUnit(r.distance, r.distanceUnit, t, lang, r.distance !== null && r.distance < 10 ? 1 : 0)} label={w(t, 'trip.left')} />}
          {c.can('socArrival') && <Cell role="socArrival" value={r.socArrival === null ? '—' : `${carNum(r.socArrival, lang)}\u00a0%`} label={w(t, 'trip.soc')} />}
          {c.can('traffic') && <Cell role="traffic" value={r.traffic === null ? '—' : withUnit(r.traffic, 'min', t, lang)} label={w(t, 'trip.traffic')} />}
        </div>{(c.can('destination') || c.can('route')) && <Row title={w(t, 'trip.dest')} role={c.roles('destination', 'route')}><Val>{r.destination ?? (r.routePlace ? (r.routePlace.kind === 'home' ? w(t, 'atHome') : r.routePlace.zone) : null) ?? '—'}</Val></Row>}</>
          : <p className="at-car-sub" data-role={c.roles('speed', 'power', 'arrival', 'distance', 'socArrival', 'traffic', 'destination', 'route')}>{w(t, 'trip.empty')}</p>}
      </Blk>
    </div></div>
  </>;
}

// ---------------------------------------------------------------- Климат
/** A value the person steps: quick taps add up into one command, sent when the taps stop; the house's value comes back once it answers. */
function useStep<V extends number | string>(value: V | null, send: (v: V) => Promise<boolean>) {
  const [draft, setDraft] = useState<V | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), fn = useRef(send); fn.current = send;
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (draft !== null && value === draft) setDraft(null); }, [value]);
  const set = (v: V) => { setDraft(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { timer.current = null; void fn.current(v).then(ok => { if (!ok) setDraft(null); else setTimeout(() => setDraft(d => d === v ? null : d), 8000); }); }, 700); };
  return { shown: draft ?? value, set, pending: draft !== null };
}
/** A heater's button: each tap is one step further (off → low → … → off). Quick taps add up on the button and one command goes out with where
 * they stopped (EC-13 of the audit of 02.12.2026: three taps sent «Слабо» and the other two were lost). */
function SeatBtn({ c, h, name }: { c: Ctx; h: Heater; name: string }) {
  const step = useStep<string>(h.value, v => c.send(h.role, h.role, 'select', 'select_option', { option: v })), cur = step.shown;
  const next = h.options.length ? h.options[(Math.max(0, h.options.indexOf(cur ?? '')) + 1) % h.options.length] : null;
  const level = cur && cur !== 'off' ? Math.max(0, h.options.filter(o => o !== 'off').indexOf(cur) + 1) : 0, state = cur === null ? '—' : opt(c.t, 'heat', cur);
  return <Do c={c} k={h.role} role={h.role} cls={`at-car-seat ${level ? 'is-on' : ''}`} keep label={`${name}, ${state}: ${w(c.t, 'heat.level', { n: level, of: h.steps })}. ${next ? w(c.t, 'heat.next', { v: opt(c.t, 'heat', next) }) : ''}`} disabled={!next || h.value === null} onClick={() => { if (next) step.set(next); }}>
    <b>{name}</b><span className="at-car-lv" aria-hidden="true">{Array.from({ length: h.steps }, (_, i) => <i className={i < level ? 'is-f' : ''} />)}</span><small>{state}</small></Do>;
}
function Climate({ c }: { c: Ctx }) {
  const { r, t, lang } = c, cl = r.climate;
  const step = useStep(cl.target, v => c.send('temp', 'climate', 'climate', 'set_temperature', { temperature: v }));
  const move = (d: number) => { const cur = step.shown ?? cl.min; step.set(Math.max(cl.min, Math.min(cl.max, Math.round((cur + d * cl.step) / cl.step) * cl.step))); };
  const oh = r.overheat, temps: number[] = []; for (let v = oh.min; v <= oh.max + 1e-9 && temps.length < 6; v += oh.step || 5) temps.push(v);
  const front = r.seats.filter(s => s.seat === 'Fl' || s.seat === 'Fr'), rear = r.seats.filter(s => s.seat !== 'Fl' && s.seat !== 'Fr');
  return <div className="at-car-cols"><div className="at-car-col">
    {c.can('climate') && <Blk>
      <div className="at-car-temp" data-role="climate">
        <Do c={c} k="temp-" role="climate" cls="at-car-step" label={w(t, 'temp.colder')} disabled={step.shown === null || step.shown <= cl.min} onClick={() => move(-1)}>−</Do>
        <p><span className={`at-car-temp-v ${step.pending ? 'is-draft' : ''}`} aria-live="polite">{degrees(step.shown, lang)}</span><span className="at-car-sub"><span data-role="inside">{w(t, 'inside', { v: degrees(r.inside, lang) })}</span> · <span data-role="outside">{w(t, 'outside', { v: degrees(r.outside, lang) })}</span></span></p>
        <Do c={c} k="temp+" role="climate" cls="at-car-step" label={w(t, 'temp.warmer')} disabled={step.shown === null || step.shown >= cl.max} onClick={() => move(1)}>+</Do>
      </div>
      <Do c={c} k="climate" role="climate" primary={cl.on !== true} disabled={cl.on === null} onClick={c.climate}>{w(t, cl.on ? 'climate.off' : 'climate.on')}</Do>
      {c.ro && <p className="at-car-sub">{w(t, 'climate.name')}: <b>{onOff(cl.on, t)}</b></p>}
      {cl.presets.length > 0 && <><p className="at-car-sub">{w(t, 'preset.title')}</p>
        <Opts c={c} k="preset" role="climate" label={w(t, 'preset.title')} items={cl.presets.map(p => [p, opt(t, 'preset', p)])} current={cl.preset} onPick={v => void c.send(`preset:${v}`, 'climate', 'climate', 'set_preset_mode', { preset_mode: v })} /></>}
      {(c.can('driverTemp') || c.can('passengerTemp')) && <Row title={w(t, 'set.title')} sub={w(t, 'set.sub')}><Val><span data-role="driverTemp">{degrees(r.driverTemp, lang)}</span> · <span data-role="passengerTemp">{degrees(r.passengerTemp, lang)}</span></Val></Row>}
      <Flip c={c} k="defrost" role="defrost" title={w(t, 'defrost.title')} sub={w(t, 'defrost.sub')} value={r.defrost} />
      {c.can('rearDefrost') && <Row title={w(t, 'rear.title')} role="rearDefrost"><Val>{onOff(r.rearDefrost, t, 'works', 'off')}</Val></Row>}
      <div className="at-car-flags">
        {(c.can('precond') || c.can('hvacState')) && <Flag role={c.roles('precond', 'hvacState')} on={r.precond === true}>{w(t, 'precond', { v: onOff(r.precond, t, 'goes', 'no').toLowerCase() })}</Flag>}
        {c.can('precondEnabled') && <Flag role="precondEnabled" on={r.precondEnabled === true}>{w(t, 'precondEnabled', { v: onOff(r.precondEnabled, t).toLowerCase() })}</Flag>}
        {c.can('batteryHeater') && <Flag role="batteryHeater" on={r.batteryHeater === true}>{w(t, 'batteryHeater', { v: onOff(r.batteryHeater, t).toLowerCase() })}</Flag>}
      </div>
    </Blk>}
  </div><div className="at-car-col">
    {(r.seats.length > 0 || r.wheel) && <Blk title={w(t, 'heat.title')} side={c.ro ? undefined : w(t, 'heat.hint')}>
      {front.length > 0 && <div className="at-car-seats is-two">{front.map(s => <SeatBtn c={c} h={s} name={w(t, `seat.${s.seat}`)} />)}</div>}
      {rear.length > 0 && <div className="at-car-seats">{rear.map(s => <SeatBtn c={c} h={s} name={w(t, `seat.${s.seat}`)} />)}</div>}
      {r.wheel && <div className="at-car-seats is-one"><SeatBtn c={c} h={r.wheel} name={w(t, 'seat.wheel')} /></div>}
      <Flip c={c} k="autoSeatL" role="autoSeatL" title={w(t, 'auto.seatL')} sub={w(t, 'auto.sub')} value={r.autoSeatL} />
      <Flip c={c} k="autoSeatR" role="autoSeatR" title={w(t, 'auto.seatR')} value={r.autoSeatR} />
      <Flip c={c} k="autoWheel" role="autoWheel" title={w(t, 'auto.wheel')} value={r.autoWheel} />
    </Blk>}
    {c.can('overheat') && <Blk title={w(t, 'cop.title')} side={c.can('overheatActive') || c.can('hvacState') ? <span data-role={c.roles('overheatActive', 'hvacState')}>{w(t, r.overheat.active ? 'cop.active' : 'cop.idle')}</span> : undefined}>
      <Opts c={c} k="cop" role="overheat" label={w(t, 'cop.title')} items={oh.modes.map(m => [m, opt(t, 'cop', m)])} current={oh.mode} onPick={v => void c.send(`cop:${v}`, 'overheat', 'climate', 'set_hvac_mode', { hvac_mode: v })} />
      <p className="at-car-sub">{w(t, 'cop.when')}</p>
      <Opts c={c} k="copT" role="overheat" label={w(t, 'cop.when')} items={temps.map(v => [String(v), degrees(v, lang, 0)])} current={oh.target === null ? null : String(oh.target)} onPick={v => void c.send(`copT:${v}`, 'overheat', 'climate', 'set_temperature', { temperature: Number(v) })} />
    </Blk>}
  </div></div>;
}

// ---------------------------------------------------------------- Зарядка
/** A slider of the car: the value follows the finger, one command goes out when it is let go. */
function Slide({ c, k, role, label, set: raw, unit, presets, floor }: { c: Ctx; k: string; role: string; label: string; set: CarRead['limit']; unit: string; presets?: Array<[number, string]>; floor?: number }) {
  // EC-05 (audit 02.12.2026): a stray touch at the left of «Ток зарядки» set 0 A while charging. The slider starts at `floor` (5 A — what a car
  // charges at, at the least); stopping the charge is the «Остановить» button's job, with its words.
  const set = floor !== undefined && raw.max > floor ? { ...raw, min: Math.max(raw.min, floor) } : raw;
  const [draft, setDraft] = useState<number | null>(null), id = `at-car-${k}`, [missed, setMissed] = useState<number | null>(null), sent = useRef<{ v: number; was: number | null; timer: ReturnType<typeof setTimeout> } | null>(null), was = useRef(set.value); was.current = set.value;
  useEffect(() => { setDraft(null); setMissed(null); if (sent.current) { clearTimeout(sent.current.timer); sent.current = null; } }, [set.value]);
  useEffect(() => () => { if (sent.current) clearTimeout(sent.current.timer); }, []);
  // EC2-01 (audit 06.12.2026): the same value again while it is on its way, or waits for the car's answer, is not a second command (500 a month).
  // EC2-02: the car took the command and kept its own value — after the wait the draft goes and a line says so, instead of a limit the car does not have
  const put = (v: number) => { if (draft === v && (c.busy(k) || sent.current?.v === v)) return; setDraft(v); setMissed(null); if (sent.current) { clearTimeout(sent.current.timer); sent.current = null; }
    void c.send(k, role, 'number', 'set_value', { value: v }).then(ok => { if (!ok) { setDraft(null); return; } const at = was.current; sent.current = { v, was: at, timer: setTimeout(() => { sent.current = null; if (was.current === at && at !== v) { setDraft(null); setMissed(v); } }, CAR_NO_EFFECT_MS) }; }); };
  // EC2-06: «Ток зарядки» lowered to under half by one touch of the track (a stray touch while scrolling a phone) asks first; the arrow keys step by one
  const ask = (v: number) => { if (floor !== undefined && set.value !== null && v < set.value / 2) { setDraft(null); c.ask({ text: w(c.t, 'ask.amps', { v: carNum(v, c.lang), was: carNum(set.value, c.lang) }), yes: w(c.t, 'ask.amps.yes'), run: () => put(v) }); return; } put(v); };
  const shown = draft ?? set.value;
  const commit = useRangeCommit(v => ask(v));
  if (!c.can(role)) return null;
  return <div className="at-car-sl" data-role={role}><label for={id}>{label}<span>{shown === null ? '—' : `${carNum(shown, c.lang)}\u00a0${unit}`}</span></label>
    {!c.ro && <input type="range" id={id} min={set.min} max={set.max} step={set.step} value={shown ?? set.min} disabled={c.off || set.value === null} aria-busy={c.ui.busy === k || undefined} aria-valuetext={shown === null ? undefined : `${carNum(shown, c.lang)} ${unit}`} onInput={e => setDraft(Number((e.target as HTMLInputElement).value))} {...commit} />}
    {!c.ro && presets && presets.length > 0 && <div className="at-car-btns">{presets.map(([v, text]) => <button type="button" className={`at-car-chip ${shown === v ? 'is-on' : ''}`} aria-pressed={shown === v} disabled={c.off || set.value === null} onClick={() => { if (set.value !== v) put(v); }}>{text}</button>)}</div>}
    {missed !== null && <p className="at-car-note is-bad" role="alert">{w(c.t, 'unchanged', { v: set.value === null ? '—' : `${carNum(set.value, c.lang)}\u00a0${unit}` })}</p>}
  </div>;
}
function Charge({ c }: { c: Ctx }) {
  const H = useContext(HeadLevel);
  const { r, t, lang, now } = c, viaRelay = r.kwSource === 'relay', rl = r.relay, noRelay = relayBlocks(r); // EC-09: the home relay is off — nothing would flow
  const source = r.isCharging ? w(t, viaRelay ? 'chg.byRelay' : r.kwSource === 'car' ? (r.place?.kind === 'home' ? 'chg.byCarHome' : 'chg.byCar') : 'chg.noSpeed') : w(t, 'chg.idle');
  const presets = ([[80, 'limit.p'], [90, 'limit.daily'], [100, 'limit.trip']] /* «Каждый день» is the house's daily limit, 90 % (owner, 07.12.2026; input_number.car_ev_daily_limit) */ as Array<[number, string]>).filter(([v]) => v >= r.limit.min && v <= r.limit.max).map(([v, k]): [number, string] => [v, w(t, k, { p: v })]);
  const relayNow = [rl.watts !== null ? withUnit(rl.watts / 1000, 'kW', t, lang, 1) : null, rl.amps !== null ? withUnit(rl.amps, 'A', t, lang, 0) : null, rl.volts !== null ? withUnit(rl.volts, 'V', t, lang, 0) : null].filter(Boolean).join(' · ');
  // the relay draws power and it is not this car's charging: said, so the figure is not read as the car's
  const relayOther = rl.watts !== null && rl.watts > 50 && !viaRelay;
  const yesNo = (v: boolean | null) => onOff(v, t, 'yes', 'no').toLowerCase();
  return <>
    <Blk cls="at-car-stage">
      <div className="at-car-stage-pic"><CarPicture r={r} photos={c.photos} fallback={c.fallback} name={c.name} t={t} /></div>
      <div className="at-car-stage-info">
        <H><span data-role="charging">{chargingText(r, t)}</span>{c.can('cable') && <small data-role="cable">{r.cable === null ? '' : w(t, r.cable ? 'cable.in' : 'cable.out')}</small>}</H>
        <p className="at-car-kw" data-role={c.can('relayPower') ? 'chargerPower relayPower' : 'chargerPower'}>{carNum(r.kw ?? (r.isCharging ? null : 0), lang, 1, true)}<i>{unitText('kW', t)}</i></p>
        <p className="at-car-sub">{source}</p>
        <Bar r={r} t={t} lang={lang} />
        <p className="at-car-sub" data-role="battery limit timeToFull"><Parts items={[w(t, 'chg.of', { p: carNum(r.soc, lang), l: carNum(r.limit.value, lang) }), ...(r.fullAt === null ? [] : w(t, 'chg.done', { when: whenText(r.fullAt, now, t, lang), in: spanText(r.fullAt - now, t) }).split(' · '))] /* EC2-15: the limit is said once in the line («из 90 %»), not again as «до 90 %» */} /></p>
      </div>
    </Blk>
    <div className="at-car-cols"><div className="at-car-col">
      <Blk title={w(t, 'now.title')} side={r.isCharging ? w(t, viaRelay ? 'now.relay' : 'now.car') : undefined}>
        <div className="at-car-dl">
          {c.can('chargeRate') && <Cell role="chargeRate" value={r.rate === null ? '—' : `+${withUnit(r.rate, r.rateUnit, t, lang)}`} label={w(t, 'now.rate')} />}
          {c.can('timeToFull') && <Cell role="timeToFull" value={r.fullAt === null ? '—' : spanText(r.fullAt - now, t)} label={r.fullAt === null ? w(t, 'now.toLimit') : w(t, 'now.toLimitAt', { when: whenText(r.fullAt, now, t, lang) })} />}
          {c.can('energyAdded') && <Cell role="energyAdded" value={withUnit(r.added, 'kWh', t, lang, 1)} label={w(t, 'now.added')} />}
          {c.can('chargerVoltage') && <Cell role="chargerVoltage" value={r.isCharging ? withUnit(r.volts, 'V', t, lang) : '—'} label={w(t, 'now.volts')} />}
          {c.can('chargerCurrent') && <Cell role="chargerCurrent" value={withUnit(r.current, 'A', t, lang)} label={w(t, 'now.amps')} />}
          {c.can('relayToday') && <Cell role="relayToday" value={withUnit(rl.today, 'kWh', t, lang, 1)} label={w(t, 'now.relayToday')} />}
        </div>
        <div className="at-car-btns">
          {c.can('charge') && <Do c={c} k="charge" role={c.roles('charge', 'relaySwitch')} primary={!r.isCharging && !noRelay} disabled={(r.cable !== true && !r.isCharging) || noRelay} onClick={c.charge}>{w(t, r.isCharging ? 'chg.stop' : 'chg.start')}</Do>}
          {c.can('port') && <Do c={c} k="port" role="port" disabled={r.isCharging || r.port === null || (r.port === 'open' && !r.canClose.port)} onClick={c.port}>{w(t, r.port === 'open' ? 'port.close' : 'port.open')}</Do>}
          {c.can('cableLock') && <Do c={c} k="cableLock" role="cableLock" disabled={r.cable !== true || r.cableLocked === false} onClick={() => void c.send('cableLock', 'cableLock', 'lock', 'unlock')}>{w(t, 'cable.release')}</Do>}
        </div>
        {!c.ro && c.can('port') && r.isCharging && <p className="at-car-sub" data-role="port" data-why="port">{w(t, 'port.whileCharging') /* EC2-10: «Закрыть лючок» waits — and says why */}</p>}
        {c.ro && c.can('port') && <p className="at-car-sub" data-role="port cableLock charge">{w(t, 'part.port')}: <b>{r.port === null ? '—' : w(t, r.port === 'open' ? 'isOpen.m' : 'isClosed.m').toLowerCase()}</b></p>}
        {!c.ro && r.cable !== true && !r.isCharging && c.can('charge') && <p className="at-car-sub">{w(t, 'chg.needCable')}</p>}
        {noRelay && <p className="at-car-sub at-car-alert" role="status" data-role="relaySwitch">{w(t, 'chg.relayOff')}</p>}
        {rl.bound && <Row title={w(t, 'relay.title')} sub={[relayNow, relayOther ? w(t, r.place?.kind === 'home' ? 'relay.other' : 'relay.away') : null].filter(Boolean).join(' · ') || null} role="relayPower relayCurrent relayVoltage relaySwitch">{c.can('relaySwitch') && <Val>{onOff(rl.on, t, 'relay.on', 'relay.off')}</Val>}</Row>}
        <div className="at-car-flags">
          {c.can('energyLeft') && <Flag role="energyLeft">{w(t, 'energyLeft', { v: withUnit(r.energyLeft, 'kWh', t, lang, 1) })}</Flag>}
          {c.can('cableType') && <Flag role="cableType">{w(t, 'flag.cable', { v: r.cableType ? opt(t, 'cableType', r.cableType) : '—' })}</Flag>}
          {c.can('phases') && <Flag role="phases">{w(t, 'flag.phases', { v: r.phases === null ? '—' : w(t, r.phases ? 'flag.many' : 'flag.one') })}</Flag>}
          {c.can('fastType') && <Flag role="fastType">{w(t, 'flag.fast', { v: r.fastType ?? '—' })}</Flag>}
          {c.can('scheduled') && <Flag role="scheduled" on={r.scheduled === true}>{w(t, 'flag.scheduled', { v: yesNo(r.scheduled) })}</Flag>}
          {c.can('tripCharging') && <Flag role="tripCharging" on={r.tripCharging === true}>{w(t, 'flag.trip', { v: yesNo(r.tripCharging) })}</Flag>}
          {c.can('batteryHeater') && <Flag role="batteryHeater" on={r.batteryHeater === true}>{w(t, 'batteryHeater', { v: onOff(r.batteryHeater, t).toLowerCase() })}</Flag>}
        </div>
      </Blk>
    </div><div className="at-car-col">
      {(c.can('limit') || c.can('amps')) && <Blk>
        <Slide c={c} k="limit" role="limit" label={w(t, 'limit.title')} set={r.limit} unit="%" presets={presets} />
        <Slide c={c} k="amps" role="amps" label={w(t, 'amps.title')} set={r.amps} unit={unitText(r.amps.unit ?? 'A', t)} floor={5} />
        {c.can('amps') && <p className="at-car-sub">{w(t, 'amps.sub')}</p>}
      </Blk>}
    </div></div>
  </>;
}

// ---------------------------------------------------------------- История
type Period = 'day' | 'week' | 'month';
const PERIODS: Period[] = ['day', 'week', 'month'];
const HOUR = 3_600_000, DAY = 24 * HOUR;
type Series = { role: string; pts: Array<[number, number]> };
type Loaded = { key: string; state: 'ready' | 'error' | 'none'; series: Series[]; from: number; to: number };
/** The readings of one line of «Все датчики» over a period: today from Home Assistant's history, a week (by the hour) and a month (by the day)
 * from its long-term statistics — a counter as what each day added. Nothing is made up: an empty answer is an empty chart. */
function useReadings(host: Host, item: HistItem | undefined, period: Period): Loaded | null {
  const [data, setData] = useState<Loaded | null>(null), key = item ? `${item.ids.join(',')}:${period}` : '';
  useEffect(() => {
    if (!item) { setData(null); return; }
    let alive = true; const now = Date.now(), wall = houseDate(now), sinceMidnight = wall.getHours() * HOUR + wall.getMinutes() * 60_000;
    const from = period === 'day' ? now - Math.max(sinceMidnight, 10 * 60_000) : Math.floor((now - (period === 'week' ? 7 : 30) * DAY) / HOUR) * HOUR;
    const done = (state: Loaded['state'], series: Series[] = []) => { if (alive) setData({ key, state, series, from, to: now }); };
    const named = (by: Record<string, Array<[number, number]>>) => item.roles.map((role, i) => ({ role, pts: (by[item.ids[i]] ?? []).filter(p => p[0] >= from && Number.isFinite(p[1])) }));
    setData(d => d && d.key === key ? d : null);
    if (period === 'day') { if (!host.history) done('none'); else host.history(item.ids, Math.max(1, Math.ceil((now - from) / HOUR))).then(by => done('ready', named(by)), () => done('error')); }
    else if (!host.statistics) done('none');
    else { const type = item.total ? 'change' as const : 'mean' as const;
      host.statistics(item.ids, from, now, period === 'week' && !item.total ? 'hour' : 'day', [type]).then(rows => done('ready', named(Object.fromEntries(Object.entries(rows).map(([id, list]) => [id, list.flatMap((x): Array<[number, number]> => { const v = x[type]; return typeof v === 'number' ? [[x.start, v / item.scale]] : []; })])))), () => done('error')); }
    return () => { alive = false; };
  }, [key, host]);
  return data && data.key === key ? data : null;
}
const stamp = (ms: number, period: Period, lang: Lang) => period === 'day' ? clock(ms, lang) : (d => `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}${period === 'week' ? ` ${clock(ms, lang)}` : ''}`)(houseDate(ms));
/** One chart: a line per series over time, three marks on each axis, the value under the pointer (or the arrow keys) said in words. */
function Chart({ series, names, unit, digits, period, title, t, lang, from, to }: { series: Series[]; names: string[]; unit: string; digits: number; period: Period; title: string; t: T; lang: Lang; from: number; to: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(), [pick, setPick] = useState<number | null>(null);
  const main = series[0].pts, last = main.length - 1, W = Math.max(280, width || 600), H = W < 440 ? 176 : 200, L = 46, R = 14, Tp = 12, Bt = 24;
  const values = series.flatMap(s => s.pts.map(p => p[1])); let lo = Math.min(...values), hi = Math.max(...values); if (hi - lo < 1e-6) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const t0 = Math.min(from, ...series.map(s => s.pts[0]?.[0] ?? from)), t1 = Math.max(to, t0 + 1);
  const x = (ms: number) => L + (W - L - R) * (ms - t0) / (t1 - t0), y = (v: number) => Tp + (H - Tp - Bt) * (1 - (v - lo) / (hi - lo));
  const path = (pts: Array<[number, number]>) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const u = unitSuffix(unit, t), say = (v: number) => `${carNum(v, lang, digits, digits > 0)}${u}`;
  const near = (pts: Array<[number, number]>, ms: number) => pts.reduce((best, p) => Math.abs(p[0] - ms) < Math.abs(best[0] - ms) ? p : best, pts[0]);
  const at = pick === null ? null : main[Math.max(0, Math.min(last, pick))];
  const tip = at ? `${stamp(at[0], period, lang)} · ${series.map((s, i) => `${series.length > 1 ? `${names[i]} ` : ''}${say(near(s.pts, at[0])[1])}`).join(' · ')}` : '';
  const index = (e: PointerEvent) => { const px = layoutX(e.clientX, (e.currentTarget as Element).getBoundingClientRect(), W), ms = t0 + (px - L) / (W - L - R) * (t1 - t0); let best = 0; main.forEach((p, i) => { if (Math.abs(p[0] - ms) < Math.abs(main[best][0] - ms)) best = i; }); return best; };
  const key = (e: KeyboardEvent) => { const cur = pick ?? last; if (e.key === 'ArrowLeft') { e.preventDefault(); setPick(Math.max(0, cur - 1)); } else if (e.key === 'ArrowRight') { e.preventDefault(); setPick(Math.min(last, cur + 1)); } else if (e.key === 'Home') { e.preventDefault(); setPick(0); } else if (e.key === 'End') { e.preventDefault(); setPick(last); } else if (e.key === 'Escape' && pick !== null) { e.stopPropagation(); setPick(null); } };
  const ticks = [0, 0.5, 1].map(k => lo + pad + (hi - lo - 2 * pad) * k), marks: Array<[number, 'start' | 'middle' | 'end']> = [[t0, 'start'], [(t0 + t1) / 2, 'middle'], [t1, 'end']];
  const rows = main.filter((_, i) => main.length <= 8 || i % Math.ceil(main.length / 8) === 0 || i === last);
  return <>
    <div className="at-car-chart" ref={ref} tabIndex={0} role="group" data-keep data-car-chart aria-label={w(t, 'hist.chart', { name: title })} onKeyDown={key} onFocus={() => setPick(p => p ?? last)} onBlur={() => setPick(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${title}: ${say(main[0][1])} → ${say(main[last][1])}`} onPointerMove={e => setPick(index(e))} onPointerDown={e => setPick(index(e))} onPointerLeave={e => { if (e.pointerType === 'mouse') setPick(null); }}>
        {ticks.map(v => <><line className="at-car-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4} text-anchor="end">{carNum(v, lang, digits, digits > 0)}</text></>)}
        {marks.map(([ms, anchor]) => <text x={x(ms)} y={H - 6} text-anchor={anchor}>{stamp(ms, period === 'week' ? 'month' : period, lang)}</text>)}
        {series.length === 1 && <path className="at-car-area" d={`${path(main)}L${x(main[last][0]).toFixed(1)},${H - Bt}L${x(main[0][0]).toFixed(1)},${H - Bt}Z`} />}
        {series.map((s, i) => s.pts.length ? <><path className={`at-car-line is-${i}`} d={path(s.pts)} /><circle className={`at-car-end is-${i}`} cx={x(s.pts[s.pts.length - 1][0])} cy={y(s.pts[s.pts.length - 1][1])} r="4" /></> : null)}
        {at && <><line className="at-car-cross" x1={x(at[0])} x2={x(at[0])} y1={Tp} y2={H - Bt} />{series.map((s, i) => { const p = near(s.pts, at[0]); return <circle className={`at-car-end is-${i} is-pick`} cx={x(p[0])} cy={y(p[1])} r="5" />; })}</>}
      </svg>
      {at && <div className="at-car-tip" role="status" style={{ left: `${Math.max(12, Math.min(88, x(at[0]) / W * 100))}%` }}>{tip}</div>}
    </div>
    {series.length > 1 && <div className="at-car-legend">{series.map((_, i) => <span><i className={`is-${i}`} />{names[i]}</span>)}</div>}
    <details className="at-car-table"><summary data-keep>{w(t, 'hist.table')}</summary><table><thead><tr><th>{w(t, 'hist.time')}</th>{series.map((_, i) => <th>{names[i]}{unitSuffix(unit, t).trim() ? `, ${unitSuffix(unit, t).trim()}` : ''}</th>)}</tr></thead>
      <tbody>{rows.map(p => <tr><td>{stamp(p[0], period, lang)}</td>{series.map(s => <td>{s.pts.length ? carNum(near(s.pts, p[0])[1], lang, digits, digits > 0) : '—'}</td>)}</tr>)}</tbody></table></details>
  </>;
}
function History({ c, host, registry }: { c: Ctx; host: Host; registry: Registry }) {
  const { r, t, lang, B } = c, items = useMemo(() => historyItems(registry, B), [registry.entities, B]);
  const [period, setPeriod] = useState<Period>('day'), [sel, setSel] = useState('battery'), item = items.find(i => i.key === sel) ?? items[0];
  const data = useReadings(host, item, period), states = registry.states;
  // EC2-12: an idle charger's few volts are stray readings, not a voltage — «—», as «Зарядка» says it
  const now = (i: HistItem) => { if (i.key === 'chargerVoltage' && !r.isCharging) return '—'; const v = i.roles.map(role => { const s = states[B[role]], x = s ? Number(s.state) : NaN; return Number.isFinite(x) && s.state.trim() !== '' ? x : null; }); const u = unitSuffix(i.unit, t); return v.map(x => x === null ? '—' : `${carNum(x, lang, i.digits, i.digits > 0)}${u}`).join(' · '); };
  const names = (i: HistItem) => i.roles.map(role => i.key === 'temps' ? w(t, `hist.s.${role}`) : w(t, `hist.s.${i.key}`));
  const drawn = data?.series.filter(s => s.pts.length >= 2) ?? [], firstAt = drawn.length ? Math.min(...drawn.map(s => s.pts[0][0])) : null;
  // the journal: every change of what is locked, opened, plugged in and switched, read from Home Assistant's history
  const [log, setLog] = useState<JournalRow[] | 'error' | 'none' | null>(null), ids = useMemo(() => JOURNAL_ROLES.map(role => B[role]).filter((x): x is string => !!x), [B]);
  useEffect(() => {
    if (!host.ws || !ids.length) { setLog('none'); return; }
    let alive = true; setLog(null); const end = Date.now(), wall = houseDate(end), start = period === 'day' ? end - Math.max(wall.getHours() * HOUR + wall.getMinutes() * 60_000, 10 * 60_000) : end - (period === 'week' ? 7 : 30) * DAY;
    host.ws<Record<string, Array<{ s?: unknown; lu?: number; lc?: number }>>>({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false })
      .then(raw => { if (alive) setLog(journalOf(raw, B)); }, () => { if (alive) setLog('error'); });
    return () => { alive = false; };
  }, [host, ids, period]);
  if (!item) return <Blk><p className="at-car-sub">{w(t, 'hist.noSensors')}</p></Blk>;
  return <div className="at-car-cols"><div className="at-car-col">
    <Blk title={w(t, item.key === 'temps' ? 'hist.s.temps' : `hist.s.${item.key}`)} side={now(item)}>
      <div className="at-car-btns" role="group" aria-label={w(t, 'hist.period')}>{PERIODS.map(p => <button type="button" data-keep className={`at-car-chip ${period === p ? 'is-on' : ''}`} aria-pressed={period === p} onClick={() => setPeriod(p)}>{w(t, `hist.p.${p}`)}</button>)}</div>
      {!data ? <p className="at-car-sub at-car-wait" role="status">{w(t, 'hist.loading')}</p>
        : data.state === 'error' ? <p className="at-car-sub" role="status">{w(t, 'hist.error')}</p>
        : data.state === 'none' ? <p className="at-car-sub">{w(t, 'hist.unavailable')}</p>
        : !drawn.length ? <p className="at-car-sub at-car-empty" data-car-empty>{w(t, 'hist.empty')}</p>
        : <><Chart series={drawn} names={names(item).filter((_, i) => (data.series[i]?.pts.length ?? 0) >= 2)} unit={item.unit} digits={item.digits} period={period} title={w(t, item.key === 'temps' ? 'hist.s.temps' : `hist.s.${item.key}`)} t={t} lang={lang} from={data.from} to={data.to} />
          {item.total && period !== 'day' && <p className="at-car-sub">{w(t, 'hist.perDay')}</p>}
          {firstAt !== null && firstAt - data.from > (data.to - data.from) * 0.2 && <p className="at-car-sub" data-car-since>{w(t, 'hist.since', { at: stamp(firstAt, period === 'day' ? 'day' : 'week', lang) })}</p>}</>}
    </Blk>
    <Blk title={w(t, 'log.title')} side={w(t, `hist.p.${period}`).toLowerCase()} role={JOURNAL_ROLES.filter(x => B[x]).join(' ')}>
      {log === null ? <p className="at-car-sub at-car-wait" role="status">{w(t, 'hist.loading')}</p> : log === 'error' ? <p className="at-car-sub" role="status">{w(t, 'log.error')}</p> : log === 'none' ? <p className="at-car-sub">{w(t, 'hist.unavailable')}</p>
        : log.length === 0 ? <p className="at-car-sub" data-car-empty>{w(t, 'log.empty')}</p>
        : <ul className="at-car-log">{log.map(row => <li><time dateTime={new Date(row.at).toISOString()}>{stamp(row.at, period === 'day' ? 'day' : 'week', lang)}</time><span>{journalText(row, t)}</span></li>)}</ul>}
      <p className="at-car-sub">{w(t, 'log.what')}</p>
    </Blk>
  </div><div className="at-car-col">
    <Blk title={w(t, 'hist.all')} side={w(t, 'hist.allHint')}>
      {HIST_GROUPS.filter(g => items.some(i => i.group === g)).map(g => <><p className="at-car-grp">{w(t, `hist.g.${g}`)}</p>
        <div className="at-car-srows">{items.filter(i => i.group === g).map(i => <button type="button" data-keep className={`at-car-srow ${item.key === i.key ? 'is-on' : ''}`} aria-pressed={item.key === i.key} data-role={i.roles.join(' ')} data-car-sensor={i.key} onClick={() => setSel(i.key)}><span>{w(t, i.key === 'temps' ? 'hist.s.temps' : `hist.s.${i.key}`)}</span><b>{now(i)}</b></button>)}</div></>)}
    </Blk>
  </div></div>;
}

// ---------------------------------------------------------------- Сервис
/** HA's media player features: 1 pause, 4 volume set, 16 previous, 32 next, 1024 volume step, 16384 play */
const F = { pause: 1, volume: 4, prev: 16, next: 32, step: 1024, play: 16384 };
function Service({ c }: { c: Ctx }) {
  const { r, t, lang } = c, m = r.media, feat = (bit: number) => (m.features & bit) === bit, playing = m.state === 'playing', sw = r.software;
  const press = (b: CarButton) => () => void c.send(b, b, 'button', 'press');
  const btn = (b: CarButton, askIt = false) => r.buttons[b] || c.can(b) ? <Do c={c} k={b} role={b} disabled={!r.buttons[b]} onClick={askIt ? () => c.ask({ text: w(t, `ask.${b}`), yes: w(t, `ask.${b}.yes`), run: press(b) }) : press(b)}>{w(t, `btn.${b}`)}</Do> : null;
  const volume = (d: number) => () => feat(F.step) ? void c.send(d > 0 ? 'vol+' : 'vol-', 'media', 'media_player', d > 0 ? 'volume_up' : 'volume_down') : void c.send(d > 0 ? 'vol+' : 'vol-', 'media', 'media_player', 'volume_set', { volume_level: Math.max(0, Math.min(1, Math.round(((m.volume ?? 0) + d * 0.05) * 100) / 100)) });
  const mediaOff = m.state === null || m.state === 'off';
  return <div className="at-car-cols"><div className="at-car-col">
    {r.tires.length > 0 && <Blk title={w(t, 'tires.title')} side={r.tireWarn ? w(t, r.tireAlert === 'hard' ? 'tires.warnHard' : 'tires.warn') : r.tireKnown ? w(t, 'tires.ok') : undefined} role={c.roles('tireSoft', 'tireHard')}>
      {r.tireAlert && <p className="at-car-sub at-car-alert" role="status" data-car-tires={r.tireAlert}>{w(t, `tires.${r.tireAlert}`)}</p>}
      <div className="at-car-stats">{r.tires.map(x => <div className={`at-car-stat ${x.warn ? 'is-bad' : ''}`} data-role={c.roles(`tire${x.corner}`, `tireWarn${x.corner}`)}><b>{x.pressure === null ? '—' : `${pressureText(x.pressure, r.tireUnit, lang)}\u00a0${unitText(r.tireUnit, t)}`}</b><small>{w(t, `tire.${x.corner as Corner}`)}{x.warn ? ` · ${w(t, 'tires.low')}` : ''}</small></div>)}</div>
    </Blk>}
    <Blk title={w(t, 'about.title')}>
      {c.can('odometer') && <Row title={w(t, 'about.odometer')} role="odometer"><Val>{withUnit(r.odometer, r.odometerUnit, t, lang)}</Val></Row>}
      {c.can('update') && <Row title={w(t, 'about.software')} sub={sw.installing ? w(t, 'about.installing', { p: carNum(sw.percent, lang) }) : sw.available ? w(t, 'about.newer', { v: sw.latest ?? '' }) : sw.installed ? w(t, 'about.upToDate') : null} role="update"><Val tone={sw.available ? 'open' : ''}>{sw.installed ?? '—'}</Val></Row>}
      {c.can('dashcam') && <Row title={w(t, 'about.dashcam')} sub={w(t, 'about.dashcamSub')} role="dashcam"><Val>{onOff(r.dashcam, t, 'works', 'worksNot')}</Val></Row>}
      {(c.can('wifi') || c.can('cellular')) && <Row title={w(t, 'net.title')} role={c.roles('wifi', 'cellular')}><Val>{[r.wifi === true ? w(t, 'net.wifi') : null, r.cellular === true ? w(t, 'net.cell') : null].filter(Boolean).join(' · ') || (r.wifi === null && r.cellular === null ? '—' : w(t, 'net.none'))}</Val></Row>}
      <Row title={w(t, 'about.link')} sub={w(t, `link.sub.${r.link}`)} role={c.roles('status', 'wake')}>{r.buttons.wake || c.can('wake') ? <Do c={c} k="wake" role="wake" disabled={r.link !== 'asleep' || !r.buttons.wake} onClick={press('wake')}>{w(t, 'btn.wake')}</Do> : <Val>{w(t, `link.${r.link}`)}</Val>}</Row>
    </Blk>
    {c.can('media') && <Blk title={w(t, 'media.title')} side={<span data-role="media">{mediaOff ? w(t, 'media.off') : w(t, playing ? 'media.playing' : m.state === 'paused' ? 'media.paused' : 'media.idle')}</span>}>
      {(m.title || m.volume !== null) && <p className="at-car-sub">{[[m.title, m.artist].filter(Boolean).join(' — '), m.volume !== null ? w(t, 'media.volume', { p: carNum(m.volume * 100, lang) }) : null].filter(Boolean).join(' · ')}</p>}
      <div className="at-car-btns">
        {feat(F.prev) && <Do c={c} k="prev" role="media" disabled={mediaOff} onClick={() => void c.send('prev', 'media', 'media_player', 'media_previous_track')}>{w(t, 'media.prev')}</Do>}
        {(feat(F.play) || feat(F.pause)) && <Do c={c} k="play" role="media" disabled={mediaOff} onClick={() => void c.send('play', 'media', 'media_player', playing ? 'media_pause' : 'media_play')}>{w(t, playing ? 'media.pause' : 'media.play')}</Do>}
        {feat(F.next) && <Do c={c} k="next" role="media" disabled={mediaOff} onClick={() => void c.send('next', 'media', 'media_player', 'media_next_track')}>{w(t, 'media.next')}</Do>}
        {(feat(F.volume) || feat(F.step)) && <><Do c={c} k="vol-" role="media" disabled={mediaOff || (m.volume !== null && m.volume <= 0)} onClick={volume(-1)}>{w(t, 'media.down')}</Do><Do c={c} k="vol+" role="media" disabled={mediaOff || (m.volume !== null && m.volume >= 1)} onClick={volume(1)}>{w(t, 'media.up')}</Do></>}
      </div>
    </Blk>}
  </div><div className="at-car-col">
    <Blk title={w(t, 'acts.title')}>
      <div className="at-car-btns">{btn('honk', true)}{btn('flash')}{btn('homelink', true) /* EC-06 (owner, 03.12.2026): the garage door asks first — a stray tap must not open it */}{btn('boombox')}</div>
      {(c.can('accOn') || c.can('accOff')) && <Row title={w(t, 'acc.title')} sub={w(t, 'acc.sub')} role="accOn accOff"><span className="at-car-btns">{btn('accOn')}{btn('accOff')}</span></Row>}
      <Flip c={c} k="valet" role="valet" title={w(t, 'valet.title')} sub={w(t, 'valet.sub')} value={r.valet} onAsk={{ text: w(t, 'ask.valet'), yes: w(t, 'ask.valet.yes'), run: () => undefined }} />
      <Flip c={c} k="guest" role="guest" title={w(t, 'guest.title')} sub={w(t, 'guest.sub')} value={r.guest} />
      {c.admin && c.can('keyless') && <Row title={w(t, 'keyless.title')} sub={w(t, 'keyless.sub')} role="keyless">{btn('keyless', true)}</Row>}
    </Blk>
    {(c.can('quota') || c.can('credits')) && <Blk title={w(t, 'quota.title')} side={r.quota === null ? undefined : <span data-role="quota">{w(t, 'quota.used', { p: carNum(r.quota, lang) })}</span>}>
      {c.can('quota') && <div className="at-car-meter" role="meter" data-role="quota" aria-label={w(t, 'quota.title')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.quota ?? 0} aria-valuetext={r.quota === null ? '—' : `${carNum(r.quota, lang)} %`}><span style={{ width: `${Math.max(0, Math.min(100, r.quota ?? 0))}%` }} /></div>}
      {c.can('credits') && <Row title={w(t, 'quota.credits')} role="credits"><Val>{carNum(r.credits, lang)}</Val></Row>}
      <p className="at-car-sub">{w(t, 'quota.sub')}</p>
    </Blk>}
  </div></div>;
}

// ---------------------------------------------------------------- the body: tabs, the note, the tab's blocks
export function CarBody({ view, registry, host, t, lang, wide, tab: placed, onTab, inert }: { view: InstanceView; registry: Registry; host: Host; t: T; lang: Lang; wide: boolean; tab: string | null; onTab: (tab: string) => void; inert?: boolean }) {
  const c = useCar(view, registry, host, t, lang, inert), { r, now } = c, tab = tabOf(placed);
  // a refusal belongs to the tab it was pressed on: another tab starts clean (EC-07)
  useEffect(() => { c.ui.clearErr(); }, [tab]);
  const warned = [r.tireAlert === 'hard' ? w(t, 'tires.hard') : null, r.locked === false ? w(t, 'note.unlocked') : null, r.open.length ? w(t, 'note.open', { what: r.open.map(x => tagText(x, t).toLowerCase()).join(', ') }) : null].filter(Boolean).join(' ');
  // the tyres' urgent warning (EC-04) is said over a sleeping car too: it was on «Сервис» only
  const note = r.link === 'offline' ? { tone: 'bad', text: w(t, host.online ? 'note.offline' : 'note.house') } : r.sentryState === 'panic' && r.link !== 'asleep' ? { tone: 'bad', text: w(t, 'note.sentryPanic') } /* EC-03 */ : r.tireAlert === 'hard' ? { tone: 'warn', text: warned } : r.link === 'asleep' ? { tone: '', text: w(t, c.ro ? 'note.asleepRo' : 'note.asleep') }
    : warned ? { tone: 'warn', text: warned } : null;
  // EC2-09: the page's first line says what the tile says (the guard's alarm, the tyres, not locked, what is open…), not only «Стоит»
  const line = statusLine(r, now, t, lang), place = placeText(r, t);
  const head = [line, place && !line.split(' · ').includes(place) ? place : null, r.soc !== null ? `${carNum(r.soc, lang)}\u00a0%` : null].filter(Boolean).join(' · ');
  return <div className={`at-car-page ${wide ? 'is-wide' : ''} is-${r.link}`} data-car-page={statusWord(r)} data-car-tab={tab} data-car-ro={c.ro || undefined}>
    <p className="at-car-headline" data-role="status location battery">{head}</p>
    <div className="ah-segments hm-range-tabs at-car-tabs" role="group" aria-label={w(t, 'tabs')}>{CAR_TABS.map(k => <button type="button" data-keep data-car-tabbtn={k} aria-pressed={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => { if (tab !== k) onTab(k); }}>{w(t, `tab.${k}`)}</button>)}</div>
    {note && <p className={`at-car-note ${note.tone ? `is-${note.tone}` : ''}`} role="status">{note.text}</p>}
    {c.ui.err && <p className="at-car-note is-bad" role="alert">{w(t, 'fail')}: {c.ui.err}</p>}
    <div className="at-car-panel" data-now={now}>
      {tab === 'overview' && <Overview c={c} />}
      {tab === 'climate' && <Climate c={c} />}
      {tab === 'charge' && <Charge c={c} />}
      {tab === 'history' && <History c={c} host={host} registry={registry} />}
      {tab === 'service' && <Service c={c} />}
    </div>
    {c.question && <Ask q={c.question} t={t} onClose={c.closeAsk} />}
  </div>;
}
/** The page «Машина»: with two cars or more, which one; then the body. */
export function CarPage({ views, view, onPick, registry, host, t, lang, wide, tab, onTab, onEdit }: AppliancePageProps) {
  return <div className="at-car-wrap">
    {views.length > 1 && <div className="ah-segments hm-range-tabs at-car-pick" role="group" aria-label={w(t, 'which')}>{views.map(v => <button type="button" data-keep aria-pressed={v.id === view.id} className={v.id === view.id ? 'is-active' : ''} onClick={() => { if (v.id !== view.id) onPick(v.id); }}>{v.device.name}</button>)}</div>}
    <CarBody key={view.id} view={view} registry={registry} host={host} t={t} lang={lang} wide={wide} tab={tab} onTab={onTab} />
    {onEdit && <div className="at-cards-editbar"><button type="button" className="hm-pill" data-action="edit-card" onClick={onEdit}>{t('cat.edit' as Key)}</button></div>}
  </div>;
}
/** The sheet: the same body under the sheet's own head (a house whose «Машина» page is hidden, a tile in a list). */
export function CarSheet({ view, registry, host, t, lang, onClose, room, wide }: ApplianceSheetProps) {
  const [tab, setTab] = useState<string>('overview');
  return <div className={`at-car-sheet ${wide ? 'is-wide' : ''}`}>
    <div className="hm-sheet-head at-car-sheet-head"><div><small>{t('cat.kind.car' as Key)}{room ? ` · ${room}` : ''}</small><h2>{view.device.name}</h2>{!host.online && <span className="hm-badge tone-danger at-sheet-offline" style="justify-self:start">{t('ui.offline')}</span>}</div>
      <button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}>×</button></div>
    <HeadLevel.Provider value="h3"><CarBody view={view} registry={registry} host={host} t={t} lang={lang} wide={wide} tab={tab} onTab={setTab} /></HeadLevel.Provider>
  </div>;
}
export const ui: ApplianceUi = { id: 'car', Sheet: CarSheet, Tile: CarTile, tileSpan: { w: 2, h: 2 }, Page: CarPage, section: 'car' };
