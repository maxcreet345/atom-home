/** The access split on the screen (docs/ACCESS.md; the rules are model/access.ts). Everything the panel draws goes through here: with the split
 * off, or for an administrator, the panel gets exactly what it got before. Otherwise it gets the registry of the buildings it may see, the
 * settings with the pages and cards of its roles, a host whose commands the roles allow, and a store that saves only alarms (merged back with
 * the alarms of the other buildings, never saving the narrowed settings over the house's). «Посмотреть глазами» is the same, for another user,
 * with a bar on top to leave it. A person with no building gets a calm screen instead of the panel. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, ComponentType, JSX } from 'preact';
import type { HouseConfig, Alarm } from '../model/config.ts';
import { dayKey } from '../model/config.ts';
import type { Host } from '../runtime/host.ts';
import { SaveError, type ConfigStore } from '../runtime/store.ts';
import { setHouseZone, houseDate } from '../runtime/zone.ts';
import { setControlPolicy, noteRefused } from '../runtime/actions.ts';
import { translator, type Key } from '../i18n/index.ts';
import { activeModules, rememberModules, MODULES } from '../modules/index.ts';
import type { HomeDevice } from '../model/discover.ts';
import { broadOk, resolveAccess, switchChoices, pickBuilding, scopeOf, rememberScope, controlPolicy, scopeConfig, hiddenModules, deviceShown, areaIndex, mergeAlarms, callTargets, scopeMode, modeAllows, buildingsOf, roomRole, ALL_BUILDINGS, NO_BUILDING, type AccessUser, type Scope } from '../model/access.ts';
import { readLayoutPointer, LAYOUT_POINTER_EVENT } from './layout-grid.tsx';
import { Icon } from './primitives.tsx';
import type { AppProps } from './app.tsx';

/** What the panel itself takes besides the app's props: the cards it may draw, the bar over its header, the «view as» of «Acces». */
export interface PanelExtras { deviceFilter?: (d: Pick<HomeDevice, 'key' | 'roomId' | 'kind' | 'haDeviceId'>) => boolean; accessBar?: ComponentChildren; onViewAs?: (u: AccessUser) => void }
const BUILDING_KEY = 'atom-home:building';
/** A screen that was narrowed once remembers it: while the house's settings are still being read (or could not be), it waits instead of
 * showing every building for a moment (the factory settings know no split). */
const NARROWED_KEY = 'atom-home:access-narrowed';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };
/** This screen's named device, kept current. */
function useProfile(): string | null {
  const [p, setP] = useState(readLayoutPointer);
  useEffect(() => { const on = () => setP(readLayoutPointer()); addEventListener(LAYOUT_POINTER_EVENT, on); addEventListener('storage', on); return () => { removeEventListener(LAYOUT_POINTER_EVENT, on); removeEventListener('storage', on); }; }, []);
  return p;
}
/** Raw socket commands that change something (the rest only read). */
const WRITES = /^(call_service|execute_script|config\/[a-z_]+\/(update|create|delete|remove)|atom_home\/(light\/sleep|air\/(start|stop)|feeder\/(?!log)[a-z_/]+))$/;
const denied = () => { noteRefused(); return Object.assign(new Error('access_view_only'), { code: 'access_view_only' }); };
/** «Посмотреть глазами»: the administrator sees another person's panel; what is pressed there is not sent (it would be the administrator's real command). */
const viewing = () => { noteRefused(); return Object.assign(new Error('access_viewing_as'), { code: 'access_viewing_as' }); };

export function AccessGate({ Panel, ...p }: AppProps & { Panel: ComponentType<AppProps & PanelExtras> }) {
  const { registry, config: real, host: bare, store, onConfigChange, configPending = false } = p;
  setHouseZone(bare.timeZone);
  const [viewAs, setViewAs] = useState<AccessUser | null>(null);
  const profile = useProfile();
  const [chosen, setChosen] = useState<string | null>(() => read(BUILDING_KEY));
  const t = useMemo(() => translator(real.home.language), [real.home.language]);
  const floorIds = useMemo(() => buildingsOf(registry.floors).map(f => f.floor_id), [registry.floors]);
  // «view as» shows the person's own panel: this screen's binding (a tablet's building) is this screen's, not theirs
  const viewer = viewAs ? { id: viewAs.id, admin: viewAs.admin, profile: null } : { id: bare.userId ?? null, admin: bare.admin, profile };
  const access = resolveAccess(real.access, viewer, dayKey(houseDate()), floorIds);
  // only the signed-in person's own view is remembered, never a «view as»
  useEffect(() => { if (viewAs || configPending) return; write(NARROWED_KEY, access.kind === 'open' ? null : '1'); }, [access.kind, viewAs, configPending]);
  const choices = access.kind === 'some' ? switchChoices(access, registry.floors, registry.areas) : [];
  const shown = pickBuilding(choices, chosen);
  const scope: Scope | null = access.kind === 'some' && real.access ? scopeOf(real.access, access, shown) : null;
  const scopeKey = scope ? JSON.stringify(scope) : '';
  const idx = useMemo(() => areaIndex(registry.areas), [registry.areas]);
  const remember = useMemo(() => rememberScope(), []);
  // the entities a module hidden here draws inside its own card: without the module they would come back as tiles of their own
  const findModules = useMemo(() => rememberModules(), []), moduleShape = scope ? findModules(registry, real) : null;
  const drop = useMemo(() => { /* keyed on the modules found, not only the entities: a module that becomes active later has its entities dropped too */ if (!scope) return new Set<string>(); const all = activeModules(registry, real), hidden = new Set(hiddenModules(scope, MODULES.map(m => m.id))); return new Set(all.filter(m => hidden.has(m.def.id)).flatMap(m => m.def.claims?.(m.entities) ?? [])); }, [scopeKey, registry.entities, real.modules, moduleShape]);
  const scoped = scope ? remember(registry, scope, real.devices, drop) : registry;
  const may = useMemo(() => scope ? controlPolicy(registry, scope, real.devices) : null, [scopeKey, registry.entities, registry.devices, registry.areas, real.devices]);
  // set during the draw, before any card asks (runtime/actions.ts actionsFor): one policy for the whole panel, as the house's zone is
  setControlPolicy(may);
  useEffect(() => () => setControlPolicy(null), []);
  const listed = useMemo(() => scope ? (a: Alarm) => !!a.room && roomRole(scope, idx, a.room) !== undefined : () => true, [scopeKey, idx]);
  const config = useMemo(() => scope && may ? { ...scopeConfig(real, scope, idx, MODULES.map(m => m.id), may), setupTabs: real.setupTabs } : real, [real, scopeKey, idx, may]);
  // the newest of what the house holds, for the alarms of the other buildings and for a settings change that comes back from the panel
  const house = useRef(real); house.current = real;
  const idxNow = useRef(idx); idxNow.current = idx;
  const mayNow = useRef(may), scopeNow = useRef(scope), viewNow = useRef(viewAs); mayNow.current = may; scopeNow.current = scope; viewNow.current = viewAs;
  const host = useMemo<Host>(() => {
    const target = bare;
    const call = async (domain: string, service: string, data: Record<string, unknown>) => {
      if (viewNow.current) throw viewing();
      const m = mayNow.current, sc = scopeNow.current; if (m && sc) { const ids = callTargets(data); if (!broadOk(data, sc, idxNow.current) || (ids.length ? ids.some(id => !m(id)) : !modeAllows(scopeMode(sc), null))) throw denied(); }
      return target.call(domain, service, data);
    };
    // the raw socket: what writes is held to the same policy (a lamp's «Выключить через» by its lamp; the registry's labels and anything else
    // only where a role may press anything); reads (history, statistics, logbook, streams) and the alarm's «Стоп» / «Отложить» go through
    const ws = target.ws && (async <T,>(msg: Record<string, unknown>): Promise<T> => {
      const m = mayNow.current, sc = scopeNow.current, type = String(msg.type ?? '');
      // while viewing as someone, the writes are held; a ringing alarm's «Стоп» / «Отложить» still go (the alarm rings in the house for real)
      if (viewNow.current && (WRITES.test(type) || /^atom_home\/(alarms\/set|config\/set|photo\/(set|delete)|layouts\/(set|delete)|helpers\/claim)$/.test(type))) throw viewing();
      if (m && sc && WRITES.test(type)) { const id = typeof msg.entity_id === 'string' ? msg.entity_id : null; if (id ? !m(id) : !modeAllows(scopeMode(sc), null)) throw denied(); }
      return target.ws!<T>(msg);
    });
    const full = <A,>(f: ((a: A) => Promise<void>) | undefined) => f && (async (a: A) => { if (viewNow.current) throw viewing(); const sc = scopeNow.current; if (sc && !modeAllows(scopeMode(sc), null)) throw denied(); return f(a); });
    const airStart = full(target.airStart), airStop = full(target.airStop);
    // one function each for the panel's life: effects keyed on the host's methods must not restart on every draw
    return new Proxy(target, { get(t, prop) {
      const v = viewNow.current;
      if (prop === 'admin') return v ? v.admin : t.admin;
      if (prop === 'userId') return v ? v.id : t.userId;
      if (prop === 'call') return call;
      if (prop === 'ws') return ws;
      if (prop === 'airStart') return airStart;
      if (prop === 'airStop') return airStop;
      if (prop === 'layouts' && v && t.layouts) return { ...t.layouts, set: () => Promise.reject(viewing()), remove: () => Promise.reject(viewing()) }; // a named screen's arrangement is not changed as someone else
      return Reflect.get(t, prop, t);
    } }) as Host;
  }, [bare]);
  const narrowStore = useMemo<ConfigStore | undefined>(() => store && {
    label: store.label, photos: store.photos,
    async load() { const r = await store.load(); house.current = r.config; changeNow.current?.(r.config); /* the shell holds the fresh house too: a later draw must not put the old alarms of other buildings back (code review) */ const sc = scopeNow.current, m = mayNow.current; return sc && m ? { ...r, config: { ...scopeConfig(r.config, sc, idxNow.current, MODULES.map(x => x.id), m), setupTabs: r.config.setupTabs } } : r; },
    // the narrowed settings are never written over the house's: on this screen only alarms are saved
    async save() { throw new SaveError('unauthorized'); },
    async saveAlarms(visible) {
      if (viewNow.current) throw new SaveError('viewing_as');
      const all = mergeAlarms(house.current.alarms, visible, listedNow.current);
      const r = store.saveAlarms ? await store.saveAlarms(all) : { ...(await store.save({ ...house.current, alarms: all })), alarms: all };
      const held = r.alarms ?? all; house.current = { ...house.current, alarms: held };
      return { ...r, alarms: held.filter(listedNow.current) };
    },
  }, [store]);
  const listedNow = useRef(listed); listedNow.current = listed;
  /** the house's own store while viewing as someone: it reads, and refuses to write */
  const heldStore = useMemo<ConfigStore | undefined>(() => store && { ...store, label: store.label, photos: store.photos, load: () => store.load(), async save() { throw new SaveError('viewing_as'); }, ...(store.saveAlarms ? { async saveAlarms() { throw new SaveError('viewing_as'); } } : {}) }, [store]);
  const changeNow = useRef(onConfigChange); changeNow.current = onConfigChange;
  const onNarrowChange = useMemo(() => (next: HouseConfig) => { const h = house.current; onConfigChange?.({ ...h, alarms: mergeAlarms(h.alarms, next.alarms, listedNow.current) }); }, [onConfigChange]);
  const deviceFilter = useMemo(() => scope ? (d: Pick<HomeDevice, 'key' | 'roomId' | 'kind' | 'haDeviceId'>) => deviceShown(d, scope, idx, real.devices) : undefined, [scopeKey, idx, real.devices]);
  const exitTo = useRef<string | null>(null);
  // the person's own panel opens on Home (the settings are not theirs); «Выйти» comes back to where it was asked from
  const startViewAs = (u: AccessUser) => { exitTo.current = location.hash || '#setup?filter=access'; setViewAs(u); location.hash = '#home'; };
  const stopViewAs = () => { setViewAs(null); const back = exitTo.current; exitTo.current = null; if (back) location.hash = back; };
  const pick = (b: string) => { setChosen(b); if (!viewAs) write(BUILDING_KEY, b); };
  const nameOf = (b: string) => b === ALL_BUILDINGS ? t('access.allBuildings' as Key) : b === NO_BUILDING ? t('access.noBuilding' as Key) : registry.floors?.find(f => f.floor_id === b)?.name ?? b;
  const strip = viewAs ? <div className="at-access-as" role="status"><Icon name="person" size={18} /><span>{t('access.viewingAs' as Key, { name: viewAs.name })}</span><button type="button" className="hm-pill" data-action="access-exit" onClick={stopViewAs}>{t('access.exit' as Key)}</button></div> : null;
  const switcher = choices.length > 1 ? <label className="at-access-switch"><span className="at-vh">{t('access.building' as Key)}</span><Icon name="home" size={18} /><select aria-label={t('access.building' as Key)} value={shown} onChange={e => pick((e.target as HTMLSelectElement).value)}>{choices.map(b => <option value={b}>{nameOf(b)}</option>)}</select></label> : null;
  const bar = strip || switcher ? <>{strip}{switcher}</> : undefined;

  // viewing as someone whose panel is the whole house: the same panel, on the host and the store that send nothing
  if (access.kind === 'open' && !(configPending && !bare.admin && !viewAs && read(NARROWED_KEY))) return viewAs ? <Panel {...p} host={host} store={heldStore} onViewAs={startViewAs} accessBar={bar} /> : <Panel {...p} onViewAs={startViewAs} accessBar={bar} />;
  if (access.kind !== 'some') { const pending = access.kind === 'open'; return <Calm theme={real.home.theme} title={pending ? t('access.pending' as Key) : access.why === 'expired' ? t('access.expired.title' as Key) : t('access.none.title' as Key)} text={pending ? '' : t('access.none.text' as Key)} bar={strip} />; }
  return <Panel {...p} registry={scoped} config={config} host={host} store={narrowStore} onConfigChange={onNarrowChange} deviceFilter={deviceFilter} accessBar={bar} />;
}
/** «Доступ ещё не назначен — обратитесь к администратору»: no panel, no list of the house, nothing to press. */
function Calm({ theme, title, text, bar }: { theme: 'light' | 'dark'; title: string; text: string; bar: JSX.Element | null }) {
  return <div className="hm-shell daily-shell at-shell ah-shell at-access-calm" data-theme={theme}><div className="ah-wallpaper" aria-hidden="true" />{bar}<main className="at-access-calm-main"><div className="hm-card at-access-calm-card" role="status"><Icon name="lock" size={40} /><h1>{title}</h1>{text && <p className="hm-muted">{text}</p>}</div></main></div>;
}
