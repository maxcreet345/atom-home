import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useReads } from './use-reads.ts';
import { withoutStates } from '../model/reads.ts';
import { Icon } from './primitives.tsx';
import type { Registry } from '../model/registry.ts';
import type { HouseConfig } from '../model/config.ts';
import { normaliseConfig } from '../model/config.ts';
import { rememberDiscover, roomClimate, NO_ROOM, type Home, type HomeDevice, type Room } from '../model/discover.ts';
import { SECTIONS, type Section, type Kind } from '../model/kinds.ts';
import type { Host, AutomationRow } from '../runtime/host.ts';
import { fountainNotes } from '../model/fountain-alert.ts';
import { actionsFor, serviceCall, customAction, buttonDoes, mayControl, noteRefused, setServiceRole, type Action } from '../runtime/actions.ts';
import { translator, hasDictionary, type Key } from '../i18n/index.ts';
import { RoomTile, AccessoryTile, ThermostatTile, ClockTile as PlainClockTile, SceneTile, ValueTile, Section as Block, artOf } from './cards.tsx';
import { ClockTile, ClockSheet, beep } from '../modules/clock.tsx';
import { FeederSheet } from '../modules/pet-feeder.tsx';
import { KettleSheet } from '../modules/kettle.tsx';
import { FryerSheet } from '../modules/airfryer.tsx';
import { AirSheet } from '../modules/air.tsx';
import type { Alarm } from '../model/config.ts';
import { Guard } from './guard.tsx';
import { DeviceSheet, heatOn, stepTarget, optionLabel, namesOf, type Runner } from './sheet.tsx';
import { stateText, isOn, num, co2Level, withRoom, errorText, nameUnderRoom, wattsText, powerWatts } from './format.ts';
import { litIds } from '../model/lights.ts';
import { createCommands, guardHost } from '../runtime/commands.ts';
import { metricLabel, modelText, held, tileStatus } from './cards.tsx';
import { Setup } from './setup.tsx';
import { AccessGate, type PanelExtras } from './access-gate.tsx';
import { rememberModules, claimedEntities, type ActiveModule, type TileState, type AutoClose } from '../modules/index.ts';
import { Fragment } from 'preact';
import { backLayer } from './back-layer.ts';
import type { JSX } from 'preact';
import { SaveError, rebaseAlarms, type ConfigStore } from '../runtime/store.ts';
import { Cascade, useLeaveGhost } from './motion.tsx';
import { boilerDeviceIds, isElectric } from '../model/energy.ts';
import { EnergyTile } from './energy-tile.tsx';
import { EnergyPanel } from './energy-page.tsx';
import { gridIds, prefTariff, type EnergyPrefs } from '../model/energy-load.ts';
import { HeadTools } from './head-tools.tsx';
import { panelLayout, panelInput, peopleChips } from './panel-size.ts';
import { setHouseZone, houseDate, dateFormat } from '../runtime/zone.ts';
import { meterName } from '../model/energy-load.ts';
import { CamerasTile, CamerasPanel, useShown, useStillProbe, type CamView } from './cameras.tsx';
import { HeatingTile, HeatingPanel } from './heating.tsx';
import { climateSensors } from '../model/climate-sensors.ts';
import { street } from '../model/street.ts';
import { WeatherSheet, SKY_ICON, deg } from './weather-sheet.tsx';
import { MetersStrip } from './meters-strip.tsx';
import { utilityMeters, isUtilityMeter } from '../model/meters.ts';
import { readHeating } from '../model/heating.ts';
import { readSecurity, readHazards, leakTile, askKept, delayClock, valveLabel, type Security, type Hazard, type Valve } from '../model/security.ts';
import { SecurityTile, SecurityPanel, secTabOf, type MotionSensor } from './security.tsx';
import { deviceVerdicts, byHaDevice, partName, LIST_GROUPS, APPLIANCE_MODULES, type ListVerdict, type ListGroup } from '../model/device-list.ts';
import { kindOf } from '../model/room.ts';
import { applianceDevices, tapSwitchOf } from '../model/appliance.ts';
import { readOfficeSecurity } from '../model/office-security.ts';
import { OfficeSecurityTile, OfficeSecurityPanel } from './office-security.tsx';
import { VacuumTile, VacuumPanel, VacuumSettings } from './vacuum.tsx';
import { readVacuum } from '../model/vacuum.ts';
import { PhotoOf } from './photo.tsx';
import { photoIndex } from '../model/photos.ts';
import { RoomView, GLYPH } from './room.tsx';
import { LiveLoad } from './live-load.tsx';
import { readRoom } from '../model/room.ts';
import { fitRooms, type RoomsFit } from './rooms-fit.ts';
/** A motion or presence sensor (not a window's tamper, not one zone of a presence sensor): what «Безопасность» lists under «Движение». */
const isMotion = (d: HomeDevice) => d.kind === 'motion' && ['motion', 'occupancy', 'presence'].includes(d.primary.deviceClass ?? '') && !/_zone_\d/.test(d.primary.id);
/** What «Безопасность» of a house with no alarm of its own lists. */
const isSecurityDevice = (d: HomeDevice) => ['leak', 'opening', 'alarm', 'alarm_panel', 'lock', 'valve'].includes(d.kind) || isMotion(d);
import { channels, feedNow, prefChannels } from '../model/energy-load.ts';
import { feedPower } from '../model/energy.ts';
import type { Thing } from '../model/room.ts';
import { OfficeClimateTile, OfficeClimatePanel } from './office-climate.tsx';
import { readOfficeClimate } from '../model/office-climate.ts';
import { currentEvents, holdEnded, houseNow, houseTime, ringOpensOnce, sensorsOf, type CamEvent } from '../model/cameras.ts';

import { decode, encode, pageOf, pushView, replaceView, leaveTo, landed, stayOn, repair, markOf, findMark, type View, type FocusMark } from '../runtime/route.ts';
import { keepFocus, type FocusKeep } from './focus-keep.ts';
import { arrowNav } from './spatial-nav.ts';
import { headWords } from './head-words.ts';
import { toastLife, confirmWords, swipeDelta, rectsMeet, splitBar } from './shell-logic.ts';
import { Banners, Takeover, NoticeBar, type TakeAct } from './shell-banner.tsx';
import { shellAlarm, announcement, sk, closedByLeak, waterShutText, hm as clockHm, valveWordsOf, leakValves, leakFrom, SHUT_WAIT_MS } from '../model/security-words.ts';
import { houseStatus, type HouseStatus, type StatusInput } from '../model/house-status.ts';
import { HouseStatusStrip } from './house-status.tsx';
import { people } from '../model/people.ts';
import { instanceViews, loudLost, selfDrawn, roomCards, shownOnPage, modulesOnPage, builtinsOnPage, isPagePlace, INSTANCE_PREFIX, type InstanceView, type PagePlace } from '../model/card-catalog.ts';
import { familyOf } from '../appliances/profiles.ts';
import { laundryResting } from '../appliances/laundry.profiles.ts';
import { readCar } from '../appliances/car.profiles.ts';
import { applianceUi } from '../appliances/index.ts';
import { heatLayoutOf } from '../model/heating-layout.ts';
import { CardCatalog, AddCardButton, LostNote } from './catalog.tsx';
import { CameraTile } from './camera-tile.tsx';
import { LayoutGrid, LayoutProvider, ArrangeButton, useLayout, type LayItem } from './layout-grid.tsx';
import { SCOPE_HOME, roomScope, pageScope } from '../model/tile-layout.ts';
import { missingHelpers, missingUses, createHelpers, outcomeText } from '../runtime/helpers-setup.ts';
import { reportRefusal } from '../runtime/report.ts';
/** The menu (1.27.0, owner 11.11.2026: «в левое меню добавь панель Энергия, Безопасность», «Системы … так и назови: Устройства»):
 * Дом · Комнаты · Свет · Устройства · Машина · Энергия · Безопасность (+ Настройка for admins). «Машина» is the page of an appliance family
 * (appliances/types.ts `Page`): there while the house has a complete card of that family. «Климат», «Уборка» and «Камеры» are segments of
 * «Устройства»; the old addresses (#systems, #climate, #cleaning, #camera, #energy, #security, ?filter=) stay what they were. */
const NAV: Array<{ id: Section; icon: string }> = [{ id: 'home', icon: 'home' }, { id: 'rooms', icon: 'rooms' }, { id: 'lights', icon: 'light' }, { id: 'systems', icon: 'systems' }, { id: 'car', icon: 'car' }, { id: 'energy', icon: 'energy' }, { id: 'security', icon: 'shield' }]; // «Свет» is its own entry under Rooms (owner's wish, 04.11.2026)
/** The segments of «Устройства»: the list itself first («Все»), then the panels of its kinds. «Камеры» is the panel of every camera (owner, 09.11.2026). */
const DEVICE_TABS: Section[] = ['systems', 'climate', 'cleaning', 'camera'];
/** A phone's bar holds five: four pages and «Ещё» with the rest (the rail of a tablet, a desktop and a television holds them all). */
const BAR_SLOTS = 5;
function useNavIndicator<T extends HTMLElement>(deps: unknown[]) {
  const ref = useRef<T>(null);
  // F15 of the audit: read the geometry in the next frame, after layout, so the commit never forces a synchronous reflow
  useEffect(() => { const nav = ref.current; if (!nav) return; const raf = requestAnimationFrame(() => { const a = nav.querySelector<HTMLElement>('button.is-active'); nav.style.setProperty('--hm-ind-on', a ? '1' : '0'); if (!a) return; nav.style.setProperty('--hm-ind-x', `${a.offsetLeft}px`); nav.style.setProperty('--hm-ind-y', `${a.offsetTop}px`); nav.style.setProperty('--hm-ind-w', `${a.offsetWidth}px`); nav.style.setProperty('--hm-ind-h', `${a.offsetHeight}px`); }); return () => cancelAnimationFrame(raf); }, deps);
  return ref;
}
export interface AppProps { registry: Registry; config: HouseConfig; host: Host; viewport: { width: number; height: number }; navigationWindow?: Window; store?: ConfigStore; configWarnings?: string[]; onConfigChange?: (next: HouseConfig) => void;
  /** The house's settings could not be read yet and `config` is only the factory set: the panel says so and saves nothing until the real ones arrive. */
  configPending?: boolean;
  /** The panel and the integration's Python differ in version (an update without a restart): the administrator is told once. */
  restartNeeded?: boolean }
/** The whole panel: pure function of (registry + states, config). Commands go through the host and are confirmed by state changes. */
/** The whole panel, through the access split (ui/access-gate.tsx, docs/ACCESS.md): with the split off or for an administrator, exactly the panel as it was. */
export function AtomApp(props: AppProps) { return <AccessGate {...props} Panel={AtomPanel} />; }
function AtomPanel({ registry, config: initialConfig, host: bareHost, viewport: outer, navigationWindow = window, store, configWarnings = [], onConfigChange, configPending = false, restartNeeded = false, deviceFilter, accessBar, onViewAs }: AppProps & PanelExtras) {
  setServiceRole(bareHost.admin !== false); // DM-01 (audit 02.12.2026): the house's machinery (permit_join, the gas sensor's sound, the Zigbee routers) is switched by the administrator only
  setHouseZone(bareHost.timeZone); // the clock, the sun, «next alarm» and the energy month are the house's, whatever zone this browser is in (runtime/zone.ts)
  // The one command runner of the panel (runtime/commands.ts): the cards get a host whose `call` goes through it, the tiles and sheets get `runner`.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set()), say = useRef<(text: string, ms?: number, again?: () => void, sticky?: boolean) => void>(() => undefined), words = useRef(translator(initialConfig.home.language)), hostNow = useRef(bareHost); hostNow.current = bareHost;
  const commands = useMemo(() => createCommands({ host: () => hostNow.current, text: e => errorText(e, words.current), notify: text => say.current(text), changed: setBusy }), []);
  const host = useMemo(() => guardHost(bareHost, commands), [bareHost, commands]);
  const [config, setConfig] = useState(initialConfig);
  const confirmed = useRef(initialConfig);
  // What the parent hands in is the house's truth — except the echo of a value this panel is still saving (`onConfigChange` gave it to the parent,
  // the next state change brought it back as a prop): taken for confirmed, a save the house then refused left the panel on the unsaved value.
  const unsaved = useRef(new WeakSet<HouseConfig>());
  useEffect(() => { if (unsaved.current.has(initialConfig)) return; setConfig(initialConfig); confirmed.current = initialConfig; }, [initialConfig]);
  /** Shown at once, kept only once the store confirms. A refused save returns to the last confirmed config (after a conflict: the fresh one) and rejects, so the caller does not report success. */
  /** Saves can overlap (two quick language picks): only the newest one decides what the panel shows, unless it has already failed, so the panel never stays on a value the house does not hold. */
  const saveSeq = useRef(0), failedSeq = useRef(0);
  const applyConfig = async (next: HouseConfig) => {
    // the house's settings have not been read yet (`configPending`): what the panel shows is the factory set, and saving it would wipe the real one
    if (configPending) { const e = new SaveError('not_loaded'); reportRefusal(e, 'save:config (settings not read yet)'); notify(errorText(e, translator(config.home.language))); throw e; }
    const seq = ++saveSeq.current;
    if (store) unsaved.current.add(next);
    setConfig(next); onConfigChange?.(next);
    if (!store) return;
    // the store may have carried over the alarms an alarms write confirmed after this snapshot was built (CODEX-003): the house holds those, so does the panel
    try { const r = await store.save(next), held = r.alarms ? { ...next, alarms: r.alarms } : next; unsaved.current.delete(next); confirmed.current = held; if (seq === saveSeq.current || failedSeq.current === saveSeq.current) { setConfig(held); onConfigChange?.(held); if (toastSticky.current) dropToast(); /* the refusal on screen is about the past once a save has gone through */ } }
    catch (e) {
      const code = e instanceof SaveError ? e.code : 'failed';
      if (code === 'conflict') { try { confirmed.current = (await store.load()).config; } catch { /* keep the last confirmed copy */ } }
      if (seq !== saveSeq.current) throw e; // a newer save is on its way and will settle the panel
      failedSeq.current = seq;
      setConfig(confirmed.current); onConfigChange?.(confirmed.current);
      notify(translator(confirmed.current.home.language)(`save.error.${code}` as Key), 6000, undefined, true); // stays until closed: a change that did not stay must not pass unseen (27.11.2026)
      throw e;
    }
  };
  /** Alarms go through the store's own command (any user); the local config follows the backend's answer. */
  const applyAlarms = async (alarms: Alarm[]) => {
    if (!store?.saveAlarms) { const next = { ...config, alarms }; await applyConfig(next); return; }
    if (configPending) throw new SaveError('not_loaded'); // said inside the «Время» window (ClockSheet), not once more as a toast
    let base = config, r: { alarms: Alarm[] };
    try { r = await store.saveAlarms(alarms); }
    catch (e) {
      // Another screen saved something since this one read the settings. Alarms are one key the house keeps apart from the rest: read the
      // fresh settings, carry this change over to their list and send it once more, instead of «changed elsewhere, repeat» for up to five minutes.
      if (!(e instanceof SaveError && e.code === 'conflict')) throw e;
      try { base = (await store.load()).config; confirmed.current = base; r = await store.saveAlarms(rebaseAlarms(config.alarms, alarms, base.alarms)); }
      catch (again) { setConfig(confirmed.current); onConfigChange?.(confirmed.current); throw again; }
    }
    const next = { ...base, alarms: r.alarms }; setConfig(next); confirmed.current = next; onConfigChange?.(next);
  };
  const lang = config.home.language, langReady = hasDictionary(lang), t = useMemo(() => translator(lang), [lang, langReady]); // H-6: a new t once its words have come, so what was memoised on t is said again words.current = t;
  // PERF-1 of the audit: a state change of Home Assistant does not rebuild the house. The modules found are the same list until one of them
  // changes; the house model (model/discover.ts) answers from memory unless a state changed its shape, renewing only the cards a value touched.
  const findModules = useMemo(() => rememberModules(), []), modules = findModules(registry, config); // the same array until the modules themselves change (modules/index.ts)
  const claimed = useMemo(() => claimedEntities(registry, config, modules), [config, modules, registry.entities]);
  const discoverHome = useMemo(() => rememberDiscover(), []);
  const found = useMemo(() => discoverHome(registry, config, claimed), [registry, config, claimed]);
  // the cards the installer added from the catalog (model/card-catalog.ts): each its own device of the house, drawn by the panel's own tile and
  // sheet; a card whose required fields are not bound is not drawn for the residents. The heating scheme is drawn by the heating screen.
  const cardViews = useReads<InstanceView[]>(registry, [config.profileInstances, found.rooms, t, deviceFilter], reg => config.profileInstances ? instanceViews(reg, config.profileInstances, a => found.rooms.find(r => r.id === a)?.name ?? null, undefined, k => t(k as Key)).filter(v => !selfDrawn(v.profile) /* a module or the panel's own card draws itself */ && (!deviceFilter || deviceFilter(v.device))) : []);
  // a family's tile line may count time («ещё 42 мин»): it is said again at least once a minute (the panel draws every 20 s), and whenever what it read changed
  const home = useReads(registry, [found, cardViews, config.devices, t, lang, deviceFilter, Math.floor(Date.now() / 60000)], reg => { const own = cardViews.filter(v => !v.incomplete.length && v.profile.renderer !== 'heatingRooms').map(v => ({ ...v.device, photo: config.devices[`d:${v.device.haDeviceId}`]?.photo ?? (v.instance.legacyKey ? config.devices[v.instance.legacyKey]?.photo : null) ?? null, ...(v.profile.renderer === 'appliance' ? { tileLine: (() => { try { return quietCard(v) ? t('state.unknown') : familyOf(v.profile.card)?.tileLine?.(reg, v.instance, t, lang) ?? null; } catch { return null; } })(), tileShort: (() => { try { return quietCard(v) ? null : familyOf(v.profile.card)?.tileShort?.(reg, v.instance, t, lang) ?? null; } catch { return null; } })(), ...((() => { try { return familyOf(v.profile.card)?.tileSilent?.(reg, v.instance) ?? false; } catch { return false; } })() ? { primary: { ...v.device.primary, available: false } } : {}) } : {}) }));
    // one HA weather device may carry two entities with its first silent (Met.no: «Home Assistant» unavailable, «Home» alive): the tile AND the sheet
    // read the one that answers; the device's key and its settings stay the same (audit 22.11.2026, H-1)
    const silent = (e: { available: boolean; state: string }) => !e.available || e.state === 'unknown' || e.state === 'unavailable';
    const devices = found.devices.map(d => { if (d.kind !== 'weather' || !silent(d.primary)) return d; const lists = ['controls', 'metrics', 'parameters', 'diagnostics'] as const;
      for (const k of lists) { const alive = d[k].find(e => e.domain === 'weather' && !silent(e)); if (alive) return { ...d, primary: alive, available: true, [k]: d[k].filter(e => e !== alive) /* the silent twin is not listed beside it as «Нет связи» */ }; } return d; });
    const changed = devices.some((d, i) => d !== found.devices[i]);
    const whole = own.length || changed ? { ...found, devices: [...devices, ...own] } : found;
    // the access split (ui/access-gate.tsx): what only the settings know — a card moved to a room, «Кому видно», «Без комнаты» for the administrator only
    return deviceFilter ? { ...whole, devices: whole.devices.filter(deviceFilter), rooms: whole.rooms.filter(r => r.id !== NO_ROOM) } : whole; });
  const [view, setView] = useState<View>(() => decode(navigationWindow.location.hash));
  /** The module that plays a camera: its own `camera`, or one of its `cameras` (a two-lens camera). */
  const camerasOf = (m: ActiveModule) => m.def.cameras?.(m.entities) ?? (m.entities.camera ? [m.entities.camera] : []);
  const modFor = (dev: HomeDevice) => modules.find(m => (m.def.Player || m.def.Sheet || m.def.tileState) && camerasOf(m).includes(dev.primary.id));
  const player = (dev: HomeDevice, mode: 'tile' | 'stage') => { const behind = mode === 'tile' && !!view.device; if (behind && home.devices.find(d => d.key === view.device)?.kind === 'camera') return null; /* one stream at a time: a camera sheet's stage replaces the tile players; behind any other sheet they only pause, so closing it does not reconnect every stream */ const m = modFor(dev); const P = m?.def.Player; const poster = typeof dev.primary.attributes.entity_picture === 'string' ? dev.primary.attributes.entity_picture : null; return m && P ? <P key={`${m.def.id}:${dev.key}:${mode}`} entities={m.entities} options={m.options} host={host} t={t} lang={lang} mode={mode} poster={poster} camera={dev.primary.id} paused={behind} /> : null; };
  /** What the camera's module says about it for the tile (closed lens, second line). */
  const tileState = (dev: HomeDevice): TileState | null => { const m = modFor(dev); return m?.def.tileState ? m.def.tileState(registry, m.entities, t, lang) : null; };
  const [toast, setToast] = useState<{ id: number; text: string; /** it says «Нет связи с домом» */ offline: boolean; /** «Повторить»: the same command once more (critique 19.11.2026) */ again?: () => void; /** stays until closed: a refused save */ sticky?: boolean; /** the action's own word instead of «Повторить» («Вернуть») */ label?: string; /** good news («Сохранено»): a check, not a warning */ tone?: 'ok' } | null>(null), [confirm, setConfirm] = useState<{ device: HomeDevice; action: Action; value?: unknown } | null>(null);
  // Navigation (runtime/route.ts). A new page opens at its top; «Back» brings the place and the control it was left from. Whatever leaves a page also closes the question asked over it.
  const viewNow = useRef(view); viewNow.current = view;
  const arrival = useRef<'new' | 'back' | null>(null), places = useRef(new Map<string, { top: number; mark: FocusMark | null }>());
  const leavePage = () => { const m = mainRef.current; if (m) places.current.set(pageOf(viewNow.current), { top: m.scrollTop, mark: markOf(m.querySelector('.hm-page'), lastInMain.current) }); };
  useEffect(() => { const pop = () => { landed(navigationWindow);
      // «Back» with a question open closes the question only: the entry the browser has just left is opened again (runtime/route.ts: stayOn)
      if (confirmNow.current) { confirmNow.current = null; setConfirm(null); if (stayOn(navigationWindow, viewNow.current)) return; }
      // …and with a window open over a sheet (a new timer, the alarm editor), that window only (ui/back-layer.ts)
      // only when the address really moved: the same «Назад» is told twice (popstate, then hashchange), and the second telling must not close the next window
      else if (encode(decode(navigationWindow.location.hash)) !== encode(viewNow.current) && backLayer()) { stayOn(navigationWindow, viewNow.current); return; }
      leavePage(); arrival.current = 'back'; setConfirm(null); const hash = navigationWindow.location.hash, v = decode(hash); if (hash.length > 1 && encode(v) !== hash) replaceView(navigationWindow, v); /* «#nonsense» is Home and says so */ setView(v); }; navigationWindow.addEventListener('popstate', pop); navigationWindow.addEventListener('hashchange', pop); return () => { navigationWindow.removeEventListener('popstate', pop); navigationWindow.removeEventListener('hashchange', pop); }; }, [navigationWindow]);
  useEffect(() => { const hash = navigationWindow.location.hash; if (hash.length > 1 && encode(decode(hash)) !== hash) replaceView(navigationWindow, decode(hash)); /* a cold «#nonsense» is Home and says so at once, not after the first tap */ }, [navigationWindow]);
  // a sheet opened on a page keeps the page's tab under it (1.48 review: «Журнал» of «Безопасность» fell back to «Охрана» when a sheet opened,
  // and closing the sheet showed the other tab)
  const full = (next: Partial<View>) => { const cur = viewNow.current, keep = !!next.device && !('filter' in next) && (next.section ?? cur.section) === cur.section;
    return ({ section: cur.section, room: null, device: null, filter: keep ? cur.filter : null, ...next }) as View; };
  const show = (v: View) => { leavePage(); arrival.current = 'new'; setConfirm(null); setView(v); };
  /** Opens a page or a sheet: a new history entry. */
  const go = (next: Partial<View>) => { const v = full(next); if (pushView(navigationWindow, v)) show(v); };
  /** A page's own switch (a tab of «Энергия», the «Внимание» filter): the same entry. */
  const swap = (next: Partial<View>) => { const v = full(next); replaceView(navigationWindow, v); setConfirm(null); setView(v); };
  /** Leaves what was opened: back in history when that is where it leads, else this entry becomes `next`. */
  const leave = (next: Partial<View>, fits?: (previous: View) => boolean) => { const v = full(next); if (leaveTo(navigationWindow, v, fits) === 'replace') show(v); };
  const closeSheet = () => { const { section, room, filter } = viewNow.current; leave({ section, room, filter }, p => p.section === section && p.room === room && !p.device); };
  // One message at a time; each has its own timer (a second refusal with the same words is not cut short by the first one's), and waits while the pointer rests on it.
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null), toastSeq = useRef(0), toastMs = useRef(6000);
  const holdToast = (ms: number | null) => { if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = ms === null ? null : setTimeout(() => setToast(null), ms); };
  const offlineSaid = useRef(0); // the last message that said «Нет связи с домом»: the live region reads the connection line again for it instead of reading two lines
  // the control a person pressed last (or holds the focus): a message never lies over it — it is said at the top instead (`rectsMeet`, 1.26.1)
  const lastPress = useRef<{ el: Element; at: number } | null>(null), toastNear = useRef<Element | null>(null), toastEl = useRef<HTMLDivElement>(null), [toastTop, setToastTop] = useState(false);
  // a refused save stays until it is closed (27.11.2026: a look that did not stay left only a message that faded in six seconds); an ordinary message
  // does not push it away: it waits and is shown once the refusal is closed (the newest one); another refusal or «Нет связи с домом» replaces it
  const toastSticky = useRef(false), toastWaiting = useRef<{ text: string; ms: number; again?: () => void } | null>(null);
  const notify = (text: string, ms = 6000, again?: () => void, sticky = false, label?: string, tone?: 'ok') => { const life = toastLife(text, ms), offline = text === words.current('ui.offline'); if (toastSticky.current && !sticky && !offline) { toastWaiting.current = { text, ms, again }; return; } toastSticky.current = sticky && !offline; toastMs.current = life; const id = ++toastSeq.current; if (offline) offlineSaid.current = id;
    const root = shellRef.current?.getRootNode() as Document | ShadowRoot | undefined, active = root?.activeElement ?? null, pressed = lastPress.current && Date.now() - lastPress.current.at < 10000 ? lastPress.current.el : null;
    toastNear.current = pressed ?? (active && shellRef.current?.contains(active) ? active : null); setToast({ id, text, offline, again: offline || text === words.current('error.unauthorized') /* U-05: a repeat cannot help without the right */ ? undefined : again, sticky: toastSticky.current, label, tone }); holdToast(toastSticky.current ? null : life); };
  const dropToast = () => { const was = toastSticky.current, next = toastWaiting.current; toastSticky.current = false; toastWaiting.current = null; holdToast(null); setToast(null); if (was && next) setTimeout(() => say.current(next.text, next.ms, next.again), 0); };
  useLayoutEffect(() => { const el = toastEl.current, near = toastNear.current; if (!toast || !el || !near?.isConnected) { setToastTop(false); return; }
    const c = near.closest('button,a,input,select,textarea,[role=button],[role=switch]') ?? near; setToastTop(rectsMeet(el.getBoundingClientRect(), c.getBoundingClientRect())); }, [toast?.id]);
  // SETUP-05: a sheet opened while a message is up (the catalogue's form again right after «Карточка сохранена»): the message never lies over its
  // buttons — it goes to the top, as over the control pressed last. Checked on each redraw while a message is at the bottom, cheap and short
  useLayoutEffect(() => { const el = toastEl.current; if (!toast || toastTop || !el) return; const top = [...(shellRef.current?.querySelectorAll<HTMLElement>('.hm-scrim') ?? [])].filter(x => !x.closest('[inert]')).at(-1); if (!top) return;
    const r = el.getBoundingClientRect(); if ([...top.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role=button],[role=switch]')].some(b => { const q = b.getBoundingClientRect(); return q.width > 0 && q.height > 0 && rectsMeet(r, q); })) setToastTop(true); });
  say.current = notify;
  /** Good news from «Настройка» and the catalog («Сохранено», «Карточка убрана · Вернуть»): the shell's own toast, where every refusal is said. */
  const tell = (text: string, undo?: { label: string; run: () => void }) => notify(text, undo ? 8000 : 3000, undo?.run, false, undo?.label, 'ok');
  // an update without a restart: said once to the administrator (who can restart), in the calm region and as a toast that stays a while
  const restartTold = useRef(false);
  useEffect(() => { if (!restartNeeded || !bareHost.admin || restartTold.current) return; restartTold.current = true; notify(translator(config.home.language)('ui.restartNeeded'), 15000); }, [restartNeeded, bareHost.admin]);
  useEffect(() => () => holdToast(null), []);
  const uid = useId(), swipe = useSwipeClose(), energyPlace = useRef<string | null>(null); // the period of «Энергия» behind the «Сейчас» tab
  // the house lost and found, each said once: the urgent region reads «нет связи» when it appears, the calm one says the house is back
  const [calm, setCalm] = useState(''), wasOnline = useRef(host.online);
  useEffect(() => { if (host.online === wasOnline.current) return; wasOnline.current = host.online; if (!host.online) { setCalm(''); return; } setToast(x => x?.offline ? null : x); /* «Нет связи с домом» does not outlive the outage */ setCalm(t('ui.onlineAgain')); const i = setTimeout(() => setCalm(''), 6000); return () => clearTimeout(i); }, [host.online]);
  // AUTO-2 of the audit: which HA automations touch a card (read-only); loaded once, refreshed when the host changes
  const [automations, setAutomations] = useState<AutomationRow[]>([]);
  useEffect(() => { if (!view.device) return; /* PERF-8: read when a sheet opens, not at start and not again when it closes */ let alive = true; void host.automations?.().then(rows => { if (alive) setAutomations(rows); }, () => undefined); return () => { alive = false; }; }, [host, view.device]); // refreshed whenever a sheet opens, so «last ran» is current
  const automationsFor = (dev: HomeDevice) => { const ids = new Set([dev.primary, ...dev.controls, ...dev.metrics, ...dev.parameters].map(x => x.id)); return automations.filter(a => a.entities.some(id => ids.has(id)) || (dev.haDeviceId !== null && a.devices.includes(dev.haDeviceId))).map(a => ({ ...a, byRoom: false })).concat(automations.filter(a => !a.entities.some(id => ids.has(id)) && !(dev.haDeviceId !== null && a.devices.includes(dev.haDeviceId)) && a.areas.includes(dev.roomId) && ['light', 'climate', 'switch', 'socket', 'cover', 'fan'].includes(dev.kind)).map(a => ({ ...a, byRoom: true }))); };
  const statesNow = useRef(registry.states); statesNow.current = registry.states;
  const [done, setDone] = useState<string | null>(null), doneTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(doneTimer.current), []);
  const runner: Runner = {
    busy,
    async run(device, action, value) {
      if (!mayControl(action.entityId, device.kind)) { noteRefused(); notify(t('access.viewOnly' as Key)); return false; } // this screen's role does not press it (model/access.ts)
      if (action.confirm && !(confirm && confirm.device === device && confirm.action === action)) { if (!hostNow.current.online) { notify(t('ui.offline')); return false; } /* nothing to ask about: the answer could not be carried out */ confirmOpener.current = activeIn(mainRef.current); /* now: once the question is drawn everything under it is inert and has lost the focus */ setConfirm({ device, action, value }); return false; }
      if (action.kind !== 'number' && commands.pending(device.key)) { // ST-3: a double tap sends one command; sliders keep streaming
        // «Выполнить» in the question is not a double tap: another command of the same device is still on its way (the key is the device's),
        // so the answer waits for it — once — and says so if that one never ends; it never leaves a dead dialog
        if (!confirm || answering.current) return false;
        answering.current = true; setAsking(true); const t0 = Date.now();
        while (commands.pending(device.key) && Date.now() - t0 < 6000) await new Promise(r => setTimeout(r, 100));
        answering.current = false; setAsking(false);
        if (confirmNow.current?.action !== action) return false; // the question was withdrawn meanwhile
        if (commands.pending(device.key)) { setConfirm(null); notify(t('ui.stillBusy')); return false; }
      }
      setConfirm(null);
      const c = serviceCall(action, value), was = statesNow.current[action.entityId]?.state;
      // a switch stays pending until its new state arrives (at most 3 s), so a second tap cannot land between the answer and the state
      const ok = await commands.run(device.key, () => host.call(c.domain, c.service, c.data), { onError: (text, e) => { if (text) notify(text, 8000, action.kind === 'number' || action.confirm || (e as { code?: string } | null)?.code === 'access_viewing_as' /* «Посмотреть глазами»: «Повторить» would be refused the same way */ ? undefined : () => { void runner.run(device, action, value); }); }, stream: action.kind === 'number', until: effectOf(action, value, was, id => statesNow.current[id]?.state), untilMs: 3000, noEffectMs: action.domain === 'valve' || action.domain === 'climate' ? 15000 : undefined });
      // a scene has no state of its own to change: its tile says «Готово» for two seconds, whether it was sent at once or after the question
      if (ok && device.key.startsWith('button:')) { setDone(device.key); clearTimeout(doneTimer.current); doneTimer.current = setTimeout(() => setDone(null), 2000); }
      return ok;
    },
  };
  const toggle = (d: HomeDevice) => { const a = actionsFor(d).find(x => x.id === 'toggle'); if (a) void runner.run(d, a, !a.current); };
  const confirmNow = useRef(confirm); confirmNow.current = confirm;
  const answering = useRef(false), [asking, setAsking] = useState(false);
  useEffect(() => { const key = (ev: KeyboardEvent) => { if (!(ev.key === 'Escape' || ev.key === 'GoBack' || ev.key === 'BrowserBack' || ev.key === 'XF86Back' || ev.keyCode === 461 || ev.keyCode === 10009) /* U-03: a TV remote's «Назад» (webOS 461, Tizen 10009) */ || ev.defaultPrevented) return; /* only the top layer: a card's own question or menu stops the key before it gets here */ if (confirmNow.current) setConfirm(null); else if (viewNow.current.device && !familyPickNow.current) closeSheet(); }; navigationWindow.addEventListener('keydown', key); return () => navigationWindow.removeEventListener('keydown', key); }, [navigationWindow]);
  // every layout decision is taken from the panel's own size (ui/panel-size.ts): a television and a 4K monitor are laid out smaller and drawn enlarged
  const panel = panelLayout(outer, useMemo(() => panelInput(navigationWindow), [navigationWindow])), viewport = { width: panel.width, height: panel.height };
  const { wide, landscape, short } = panel;
  const now = useClock();
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'ro' ? 'ro-RO' : 'en-GB';
  const head = headWords(now, locale), time = head.time, date = head.date; // the house's clock, not the browser's (CODEX-014: ui/head-words.ts)
  const enabled = home.devices.filter(d => d.enabled);
  const seenCamEvents = useRef(new Map<string, CamEvent>()); // detections this screen saw on (see holdEnded)
  // Every camera of the house in the modules' order (the main one first: C700, then the doorbell, then the rest), with what it reports now.
  const camViews: CamView[] = (() => { const rank = (d: HomeDevice) => { const m = modFor(d); return m ? modules.indexOf(m) * 10 + camerasOf(m).indexOf(d.primary.id) : 1e6; };
    const list = enabled.filter(d => d.kind === 'camera' && (d.primary.available || !!modFor(d)?.def.Player)).sort((a, b) => rank(a) - rank(b)).map(d => { const m = modFor(d), sensors = sensorsOf(registry, m?.def.sensors?.(m.entities, d.primary.id) ?? []), room = home.rooms.find(r => r.id === d.roomId)?.name ?? ''; return { device: d, name: camName(d, room), state: tileState(d), sensors, events: currentEvents(registry.states, d.key, sensors), online: (d.primary.available && !(m?.entities.camera && registry.states[m.entities.camera]?.state === 'unavailable')) || tileState(d)?.closed === true /* a closed lens is not a lost camera: its stream goes away on purpose. A go2rtc camera whose own HA camera is gone is «Нет связи» on its tile, and so here too (critique 19.11.2026) */ }; });
    const held = holdEnded(seenCamEvents.current, list.flatMap(v => v.events), Date.now());
    return list.map(v => ({ ...v, events: held.filter(e => e.camera === v.device.key) })); })();
  // A ring opens the doorbell sheet on every device and closes it again after the module's seconds; any touch of the sheet keeps it. With another sheet open, a banner offers to switch instead.
  const alarms = modules.map(m => ({ m, a: m.def.alarm?.(m.entities, m.options) ?? null })).filter(x => x.a && x.a.seconds > 0) as Array<{ m: ActiveModule; a: { entityId: string; seconds: number } }>;
  const alarmStates = alarms.map(x => registry.states[x.a.entityId]?.state ?? '').join('|');
  const seenAlarms = useRef<string | null>(null);
  const [autoClose, setAutoClose] = useState<{ key: string; until: number } | null>(null), [ringBanner, setRingBanner] = useState<{ key: string; seconds: number } | null>(null);
  const openAlarm = (key: string, seconds: number) => { setRingBanner(null); if (view.device !== key) go({ section: view.section, room: view.room, filter: view.filter, device: key }); setAutoClose({ key, until: Date.now() + seconds * 1000 }); };
  useEffect(() => {
    const prev = seenAlarms.current; seenAlarms.current = alarmStates;
    if (prev === null || prev === alarmStates) return;
    const before = prev.split('|'), after = alarmStates.split('|');
    alarms.forEach((x, i) => {
      if (!ringOpensOnce(x.a.entityId, before[i], after[i], houseNow(registry.states))) return; // a real ring only: not the entity coming back from «unavailable», an HA restart or a reconnect with an old ring
      const dev = enabled.find(d => d.primary.id === x.m.entities.camera); if (!dev) return;
      // SC-35 (audit 06.12.2026): an open question («Снять дом с охраны?») is not dropped by a ring: the ring waits beside it as over an open sheet
      if ((view.device && view.device !== dev.key) || confirmNow.current) { setRingBanner({ key: dev.key, seconds: x.a.seconds }); setTimeout(() => { setRingBanner(b => b?.key === dev.key ? null : b); ringGone(); }, x.a.seconds * 1000); return; }
      openAlarm(dev.key, x.a.seconds);
    });
  }, [alarmStates]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!autoClose) return;
    const i = setInterval(() => { if (Date.now() >= autoClose.until) { setAutoClose(null); if (view.device === autoClose.key) closeSheet(); } else setTick(x => x + 1); }, 1000);
    return () => clearInterval(i);
  }, [autoClose, view.device]);
  const autoCloseFor = (key: string): AutoClose | null => autoClose && autoClose.key === key ? { left: Math.ceil((autoClose.until - Date.now()) / 1000), keep: () => setAutoClose(null) } : null;
  // House-wide notices from modules (a timer that ended): shown on every device, with one beep here if this device allows it.
  const banner = modules.map(m => m.def.banner?.(registry, m.entities, t, host) ?? null).find(Boolean) ?? null;
  const bannerSeen = useRef<string | null>(null);
  // Helpers of Home Assistant the panel needs and the house lacks (runtime/helpers-setup.ts): a new house has none, an older one may lack some
  // (26.11.2026). The administrator sees a bar until they exist; «Позже» hides it until the panel is opened again. Not in the first seconds:
  // while Home Assistant starts, its helpers are not loaded yet and the bar would flash.
  const [helpersSettled, setHelpersSettled] = useState(false), [helpersLater, setHelpersLater] = useState(false);
  useEffect(() => { const i = setTimeout(() => setHelpersSettled(true), 8000); return () => clearTimeout(i); }, []);
  const helpersMissing = useMemo(() => host.admin && host.ws && helpersSettled && host.online && registry.entities.length ? missingHelpers(registry) : [], [host.admin, helpersSettled, host.online, registry.states, registry.entities]);
  const createMissing = () => commands.run('helpers:create', async () => { const r = await createHelpers(host.ws!, registry); notify(outcomeText(r, (k, v) => t(k, v), e => errorText(e, t)), r.failed.length ? 10000 : 6000); });
  useEffect(() => { const key = banner ? `${banner.id}:${banner.text}:${banner.sub ?? ''}` : null; if (key && key !== bannerSeen.current && banner?.sound) { try { if (JSON.parse(localStorage.getItem('atom-home:clock') ?? '{}').beep !== false) beep(); } catch { beep(); } } bannerSeen.current = key; }, [banner?.id, banner?.text, banner?.sub]);
  // PERF-2 of the audit: nothing is prepared on the first touch — `beep()` builds its audio context when a sound is really due (modules/clock.tsx)
  const clockMod = modules.find(m => m.def.id === 'clock');
  // An alarm «один раз» switches itself off in the house after it has rung, and the list of alarms lives in the settings: read them again
  // when the ringing flag goes up or down, so the alarm is not shown «включён» (and saved back so) until the next periodic read.
  const ringing = clockMod?.entities.alarmFlag ? registry.states[clockMod.entities.alarmFlag]?.state : undefined, ringSeen = useRef(ringing);
  useEffect(() => { const was = ringSeen.current; ringSeen.current = ringing; if (was === ringing || was === undefined || ringing === undefined || !store || configPending) return; let alive = true; void store.load().then(r => { if (!alive || JSON.stringify(r.config) === JSON.stringify(confirmed.current)) return; /* whole, as after a conflict: the store now holds this read's revision, and old settings saved under it would wipe what another screen changed */ confirmed.current = r.config; setConfig(r.config); onConfigChange?.(r.config); }, () => undefined); return () => { alive = false; }; }, [ringing]);
  const setModuleOption = (id: string) => host.admin ? (key: string, value: string | undefined) => { const cur = config.modules[id] ?? {}; const options = { ...(cur.options ?? {}) }; if (value === undefined) delete options[key]; else options[key] = value; void applyConfig({ ...config, modules: { ...config.modules, [id]: { ...cur, options } } }).catch(() => undefined); } : undefined;
  const vacuum = useReads(registry, [config.sections.cleaning?.hidden], reg => config.sections.cleaning?.hidden ? null : readVacuum(reg)); // the robot vacuum (VACUUM.md): its own tile and the «Уборка» panel
  // the product photo of any appliance, by one of its entities: the `photo` slot of its device in the config (model/photos.ts)
  const photoOf = useMemo(() => photoIndex(registry, config), [registry.entities, config.devices]);
  // the Roborock renders of this house's robot (Atom Home photos, set once per house); the preview hands its own
  const vacPics = useMemo(() => { const o = config.modules.vacuum?.options ?? {}, dev = vacuum ? home.devices.find(d => d.primary.id === vacuum.entity) : undefined, url = (n?: string) => n ? `/atom_home_photos/${n}` : null;
    return { robot: host.previewFrame?.('vacuum:robot') ?? url(o.robot) ?? dev?.photo ?? photoOf(vacuum?.entity) ?? null, dock: host.previewFrame?.('vacuum:dock') ?? url(o.dock) }; }, [config, vacuum?.entity, home, photoOf]);
  // a «Центральный термостат и комнаты» card, when the installer added one, is the house's heating; without it the house's own reading as before
  const heatCard = cardViews.find(v => v.profile.renderer === 'heatingRooms' && !v.incomplete.length);
  const heating = useReads(registry, [Math.floor(now.getTime() / 60000), heatCard?.instance], reg => readHeating(reg, now.getTime(), heatCard ? heatLayoutOf(heatCard.instance) : undefined)); // the house's heating (HEATING.md): its own tile and the «Климат» panel
  // a working building heated by air conditioners (atom-okapi/HEATING.md): its own tile and the «Климат» panel, unless the section is hidden
  const office = useReads(registry, [config, Math.floor(now.getTime() / 60000)], reg => config.sections.climate?.hidden ? null : readOfficeClimate(reg, now.getTime()));
  // HA's grid connections make a device a feed for the Energy tile (a building on Tasmota POW inputs, 09.11.2026); read once, empty until then
  const [grid, setGrid] = useState<ReadonlySet<string>>(() => new Set()), [haPrice, setHaPrice] = useState<number | null | undefined>(undefined);
  useEffect(() => { let alive = true; host.ws?.<EnergyPrefs>({ type: 'energy/get_prefs' }).then(p => { if (alive) { setGrid(gridIds(p)); setHaPrice(prefTariff(p, id => host.states()[id]?.state)); } }, () => undefined); return () => { alive = false; }; }, [host]);
  const boilers = useReads(registry, [modules], reg => boilerDeviceIds(modules, reg)); // the boiler's thermal kW is not electricity
  const hasPower = (d: HomeDevice) => d.metrics.some(m => isElectric(m, d, boilers) || m.deviceClass === 'energy');
  const energyDevices = enabled.filter(d => (d.kind === 'energy' || hasPower(d)) && !isUtilityMeter(d.primary.id) && !d.metrics.every(m => isUtilityMeter(m.id)));
  // an office building (several Alarmo areas under the master, Atom + Okapi 09.11.2026) has its own card; the house keeps the house's
  // A car's doors and windows are not the house's (01.12.2026: an open car door read «Открыто» in the house's guard): what a card of the «car»
  // category took with its HA device is left out of what the guard reads. A house with no such card reads the very registry as before.
  const vehicleIds = useMemo(() => { const devs = new Set(cardViews.filter(v => v.profile.category === 'car' && v.profile.renderer === 'appliance' && v.instance.deviceId).map(v => v.instance.deviceId!)); return new Set(devs.size ? registry.entities.filter(e => e.device_id && devs.has(e.device_id)).map(e => e.entity_id) : []); }, [cardViews, registry.entities]);
  const officeSec = useReads(registry, [vehicleIds, config, host.userId, host.admin], reg => readOfficeSecurity(withoutStates(reg, vehicleIds), config, { id: host.userId ?? null, admin: host.admin }));
  // W02 (audit 22.12.2026): the house keeps alarms whose end was not confirmed; asked on start and after every reconnect. An older integration
  // has no record — the panel then knows only what it saw itself
  const [safetyRev, setSafetyRev] = useState(0);
  useEffect(() => { if (!host.online) return; return askKept(() => host.ws?.<{ alarms?: Record<string, unknown> }>({ type: 'atom_home/safety/state' }), () => setSafetyRev(x => x + 1)); }, [host, host.online]);
  const security = useReads(registry, [vehicleIds, config, officeSec, safetyRev, Math.floor(now.getTime() / 60000) /* the day a vacation ends is counted from today */], reg => officeSec ? null : readSecurity(withoutStates(reg, vehicleIds), config));
  // the protection sensors are read whether or not the house has a security model: the strip and the leak tile are told the same
  const hazards = useReads(registry, [vehicleIds, config, security, safetyRev, Math.floor(now.getTime() / 60000)], reg => security ? security.hazards : readHazards(withoutStates(reg, vehicleIds), config));
  // W03: «не закрылся» after SHUT_WAIT_MS must appear by itself, with no state change coming from the house
  const leakStart = security?.hazards.some(h => h.kind === 'leak' && h.alarm) ? leakFrom(security) : null;
  useEffect(() => { if (leakStart === null) return; const wait = leakStart + SHUT_WAIT_MS - (Date.now() + (security?.skew ?? 0)); if (wait < 0) return; const timer = setTimeout(() => setSafetyRev(x => x + 1) /* reads the house again: the tile, the banner and the announcement */, wait + 250); return () => clearTimeout(timer); }, [leakStart]);
  // An alarm, gas or smoke, water, the entry delay (and a tamper, in words only) are the whole panel's business, not one tile's: the shell
  // announces them once and shows a banner over every page and sheet, in the Security tile's own words (model/security-words.ts).
  const secLeft = useMemo(() => delayClock(), []);
  const secWords = useReads(registry, [security, t, config], reg => { if (!security || !announcement(security, t, 0, false)) return null; const home = people(reg, config).filter(p => p.state === 'home').length, guests = !!security.guests?.on; return { say: announcement(security, t, home, guests), banner: shellAlarm(security, t, home, guests) }; });
  const secSay = secWords?.say ?? '', alarmBanner = secWords?.banner ?? null;
  // «Безопасность» is a page of its own (1.27.0): the house's alarm (Alarmo), an office's areas, or — a house with neither — its own doors and
  // windows, leaks, smoke and gas, motion and alarm panels
  const secDevices = useMemo(() => enabled.filter(isSecurityDevice), [home]);
  // an appliance family with a page of its own (the car: appliances/types.ts `Page`, `section`): its complete cards are what the page shows
  const familyCards = (s: Section) => cardViews.filter(v => v.profile.renderer === 'appliance' && !v.incomplete.length && (ui => !!ui?.Page && ui.section === s)(applianceUi(v.profile.card)));
  const present = (s: Section) => (s === 'car' ? familyCards('car').length > 0 : false) || (s === 'security' && !!(security || officeSec || secDevices.length)) || (s === 'climate' && !!(heating || office)) || s === 'home' || s === 'rooms' || s === 'systems' || (s === 'energy' ? energyDevices.length > 0 : s === 'camera' ? camViews.length > 1 : enabled.some(d => d.section === s));
  const shown = (s: Section) => present(s) && !config.sections[s]?.hidden;
  const systemTabs = DEVICE_TABS.filter(shown);
  const inSystems = (DEVICE_TABS as string[]).includes(view.section);
  const navActive = (id: Section | 'setup') => id === 'systems' ? inSystems : view.section === id;
  const lastSystems = useRef<Section | null>(null); if (inSystems) lastSystems.current = view.section as Section;
  // «Устройства» opens the tab last looked at, the list before that — never a tab that is hidden or has nothing to show
  const navTarget = (id: Section | 'setup') => id !== 'systems' ? id : lastSystems.current && systemTabs.includes(lastSystems.current) ? lastSystems.current : systemTabs[0] ?? 'home';
  // the pages a deep link may lead to now (the status strip, the alarm's «Показать»): the device tabs, «Энергия» and «Безопасность» when shown
  const pages = [...systemTabs, ...(['car', 'energy', 'security'] as Section[]).filter(shown)];
  // «Устройства» shows devices, not their sensors (model/device-list.ts): the verdict of every device, the HA device's own name for an appliance
  // HA knows only by its switches, and the panel's own cameras (a camera's other streams are not more cameras)
  const camKeys = camViews.map(v => v.device.key).join('|');
  const verdicts = useMemo(() => { const names = new Map(registry.devices.map(d => [d.id, (d as { name_by_user?: string | null }).name_by_user ?? d.name ?? null])); return new Map(deviceVerdicts(enabled, { deviceName: id => names.get(id) ?? null, cameras: new Set(camKeys ? camKeys.split('|') : []) }).map(x => [x.device.key, x.verdict])); }, [home, registry.devices, camKeys]);
  const verdictOf = (d: HomeDevice): ListVerdict => verdicts.get(d.key) ?? { shown: false, group: null, why: '' }, listed = enabled.filter(d => verdictOf(d).shown);
  const applianceModules = modules.filter(m => APPLIANCE_MODULES.includes(m.def.id) && m.def.sheetKey);
  // an appliance HA knows only through switches (an air fryer, a humidifier, a cat fountain) is one device of its own (model/appliance.ts): its tile
  // and its room's card open IT — its power, its readings, its switches under «Настройки» — never the sheet of one of its switches
  const appliances = useReads(registry, [verdicts, home], reg => { const m = applianceDevices(enabled, verdicts, reg, id => home.rooms.find(r => r.id === id)?.name ?? '');
    // its glyph by what it is (the room page's: a humidifier's drop, an air fryer's pot), on its tile and in its sheet
    for (const a of m.values()) { const g = GLYPH[kindOf(a.name, [a.primary.id], a.model ?? '')]; if (!a.icon && g !== 'generic') a.icon = g; }
    return m; });
  const applianceByKey = useMemo(() => new Map([...appliances.values()].map(a => [a.key, a])), [appliances]);
  // «Энергия»'s list: a switch-only appliance's meter is the appliance («Поилка кошки»), not the first of its switches («Блокировка кнопок»), and opens it
  // (only an appliance with a power switch of its own: its readings stay its `metrics`; one known by its plug keeps the plug's row)
  const energyApp = (d: HomeDevice) => { const a = (d.kind === 'switch' || d.kind === 'socket') && d.haDeviceId ? appliances.get(d.haDeviceId) : undefined; return a?.kind === 'switch' ? a : undefined; };
  const listLook = (d: HomeDevice): Look | undefined => {
    // the robot opens its own panel, as its card does everywhere
    if (d.kind === 'vacuum' && vacuum && d.primary.id === vacuum.entity && systemTabs.includes('cleaning')) return { open: () => go({ section: 'cleaning' }) };
    const v = verdictOf(d); if (!v.label) return undefined;
    const glyph = GLYPH[kindOf(v.label, [d.primary.id], d.model ?? '')], icon = d.icon ?? (glyph === 'generic' ? null : glyph), app = d.haDeviceId ? appliances.get(d.haDeviceId) : undefined;
    // the appliance itself: its name and glyph, its power (or its own state) on the tile; «…» (and a long press) opens it. With a power switch
    // of its own (a fan's relay, a washer's «Питание», a fountain's pump) a tap switches that, as in 1.26.1; without one (a humidifier) a tap opens it
    if (app) { const p = app.primary, w = [p, ...app.metrics].map(powerWatts).find(x => x !== null) ?? null, sw = tapSwitchOf(app);
      const power = sw ? enabled.find(x => x.primary.id === sw.id && canToggle(x)) : undefined;
      return { name: v.label, device: { ...app, icon }, toggle: !!power, switches: power, sub: w !== null ? wattsText(w, t, lang) : !app.available ? t('state.unavailable') : p.available ? stateText(p, t, lang) : t('ui.online'), open: () => go({ section: 'systems', device: app.key }) }; }
    // a relay that is the appliance's only switch is its power: the tile switches it, «Подробнее» opens it
    const w = d.metrics.map(powerWatts).find(x => x !== null) ?? null;
    return { name: v.label, device: { ...d, name: v.label, icon }, toggle: v.toggle, sub: !d.available ? t('state.unavailable') : w !== null ? wattsText(w, t, lang) : t('ui.online') };
  };
  const sideNav = useNavIndicator<HTMLElement>([view.section, wide, viewport.width, viewport.height]);
  const tabNav = useNavIndicator<HTMLElement>([view.section, wide, viewport.width]);
  // on a family's page `device` in the address is WHICH card of the family is shown (two cars), not a sheet over the page
  const familyPick = view.section === 'car' && !!view.device && familyCards('car').some(v => v.id === view.device), familyPickNow = useRef(familyPick); familyPickNow.current = familyPick;
  /** A family's own tile (appliances/types.ts `Tile`), or null for a family that has none: its tap opens the family's page when it is shown, else its sheet. */
  const ownTile = (v: InstanceView, section: Section, room: string | null = null): { node: JSX.Element; span?: { w: number; h: number } } | null => {
    const ui = v.profile.renderer === 'appliance' ? applianceUi(v.profile.card) : null; if (!ui?.Tile) return null;
    const page = ui.Page && ui.section && shown(ui.section as Section) ? ui.section as Section : null, x = home.devices.find(dv => dv.key === v.device.key) ?? v.device;
    return { span: ui.tileSpan, node: <Guard where={`card:${v.id}`} kind="tile" t={t}><ui.Tile view={{ ...v, device: x }} registry={registry} host={host} t={t} lang={lang} onOpen={() => page ? go({ section: page, device: familyCards(page).length > 1 ? v.id : null }) : go({ section, room, device: x.key })} /></Guard> };
  };
  const device = view.device ? enabled.find(d => d.key === view.device) ?? applianceByKey.get(view.device) : undefined;
  const clockOpen = view.device === 'clock' && !!clockMod;
  // «＋ Добавить карточку» (`add-card`) and «Настроить карточку» (`card:<id>`): an administrator's sheet, kept in the address like every sheet
  const catalogOpen = !!host.admin && !!view.device && (view.device === 'add-card' || view.device.startsWith('card:'));
  const cardOf = (d: HomeDevice | undefined) => d?.key.startsWith(INSTANCE_PREFIX) ? cardViews.find(v => v.device.key === d.key) : undefined;
  const feederMod = modules.find(m => m.def.sheetKey === 'feeder'), feederOpen = view.device === 'feeder' && !!feederMod;
  const airMod = modules.find(m => m.def.sheetKey === 'air'), airOpen = view.device === 'air' && !!airMod;
  const kettleMod = modules.find(m => m.def.sheetKey === 'kettle'), kettleOpen = view.device === 'kettle' && !!kettleMod;
  const fryerMod = modules.find(m => m.def.sheetKey === 'airfryer'), fryerOpen = view.device === 'airfryer' && !!fryerMod;
  // H9 of the audit: a room is shown when it has a photo or something to look at or switch; «no room» only for the admin
  const LIVING: Kind[] = ['light', 'climate', 'media', 'vacuum', 'camera', 'environment', 'switch', 'socket', 'fan', 'cover', 'lock', 'opening', 'leak', 'motion'];
  const rooms = home.rooms.filter(r => !r.hidden && (r.id === NO_ROOM ? host.admin : (!!r.photo || enabled.some(d => d.roomId === r.id && LIVING.includes(d.kind)))));
  const roomName = (id: string) => home.rooms.find(r => r.id === id)?.name || t('room.none');
  const secMotion: MotionSensor[] = secDevices.filter(isMotion).map(d => ({ id: d.primary.id, name: inRoomName(d, roomName(d.roomId)), room: roomName(d.roomId), on: !d.primary.available || !['on', 'off'].includes(d.primary.state) ? null : d.primary.state === 'on', since: Date.parse(d.primary.lastChanged) || null }));
  const camLink = <CamerasLink views={camViews} t={t} host={host} onOpen={() => pages.includes('camera') ? go({ section: 'camera' }) : camViews[0] && go({ section: 'security', device: camViews[0].device.key })} />;
  // «Всё ли в порядке?» — the house status strip above Home's cards (model/house-status.ts; release «classic», from design 2026 phase 2)
  const boilerMod = modules.find(m => m.def.id === 'boiler_ebus'), boilerP = boilerMod?.entities.pressure ? Number(registry.states[boilerMod.entities.pressure]?.state) : NaN;
  // the catalog's cards put on a page (model/card-catalog.ts PAGE_PLACES): the appliance's tile there, opening its own sheet on that page
  // a module card put on a page (the feeder, the kettle, the air fryer, «Воздух») is drawn there by its own tile, as on Home; «Устройства» already shows the appliances' cards itself
  const moduleItem = (m: ActiveModule, section: Section, key = `m:${m.def.id}`): LayItem => ({ key, label: (n => n === `module.${m.def.id}` ? m.label : n)(t(`module.${m.def.id}` as Key)), span: m.def.id === 'air' ? { w: 2, h: 1 } : { w: 2, h: 2 }, node: <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact rooms={home.rooms} onOpen={() => go({ section, device: m.def.sheetKey })} /></Guard> });
  const pageModules = (page: PagePlace): LayItem[] => modulesOnPage(config.profileInstances, page).flatMap(([, id]) => { const m = modules.find(x => x.def.id === id && x.def.sheetKey); return m && !(page === 'systems' && APPLIANCE_MODULES.includes(id)) ? [moduleItem(m, page)] : []; });
  // the panel's own big cards put on a page: the very tiles of Home (the cameras, the robot, the heating, the boiler, the clock)
  const pageBuiltins = (page: PagePlace): LayItem[] => builtinsOnPage(config.profileInstances, page).flatMap((k): LayItem[] => {
    if (k === 'vacuum') return vacuum ? [{ key: 'tile:vacuum', span: { w: 2, h: 2 }, label: t('section.cleaning'), node: <Guard where="tile:vacuum" kind="tile" t={t}><VacuumTile pics={vacPics} v={vacuum} host={host} t={t} lang={lang} onOpen={() => go({ section: 'cleaning' })} /></Guard> }] : [];
    if (k === 'heating') return heating && !config.sections.climate?.hidden ? [{ key: 'tile:heating', span: { w: 2, h: 2 }, label: t('section.climate'), node: <Guard where="tile:heating" kind="tile" t={t}><HeatingTile h={heating} host={host} t={t} lang={lang} now={now.getTime()} onOpen={() => go({ section: 'climate' })} /></Guard> }] : [];
    if (k === 'cameras') { if (!camViews.length) return [];
      if (camViews.length > 1) return [{ key: 'tile:cameras', span: { w: 2, h: 2 }, label: t('cams.title'), node: <Guard where="tile:cameras" kind="tile" t={t}><CamerasTile views={camViews} scope={`page:${page}`} player={player} host={host} now={now.getTime()} t={t} lang={lang} onPanel={() => go({ section: 'camera' })} onCamera={key => go({ section: page, device: key })} /></Guard> }];
      const c = camViews[0].device, st = tileState(c); return [{ key: `cam:${c.key}`, span: { w: 2, h: 2 }, label: camViews[0].name, node: <Guard where="tile:camera" kind="tile" t={t}><CameraTile device={{ ...c, name: camViews[0].name }} state={st} player={st?.closed ? null : player(c, 'tile')} onOpen={() => go({ section: page, device: c.key })} t={t} lang={lang} large /></Guard> }]; }
    if (k === 'clock') { const m = modules.find(x => x.def.id === 'clock'); return m ? [{ key: 'tile:clock', label: t('module.clock' as Key), node: <Guard where="tile:clock" kind="tile" t={t}><ClockTile now={now} lang={lang} t={t} registry={registry} entities={m.entities} onOpen={() => go({ section: page, device: 'clock' })} /></Guard> }] : []; }
    const m = modules.find(x => x.def.id === 'boiler_ebus'); if (!m) return [];
    return [{ key: 'm:boiler_ebus', span: { w: 2, h: 2 }, label: t('module.boiler_ebus' as Key), node: <div className="ah-tile ah-module"><button type="button" className="ah-tile-hit at-module-hit" aria-label={`${t('ui.open')}: ${t('module.boiler_ebus' as Key)}`} onClick={() => go({ section: 'climate' })} /><div className="at-module-body"><Guard where="card:boiler_ebus" kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact /></Guard></div></div> }];
  });
  const pageCards = (page: PagePlace): LayItem[] => [...pageBuiltins(page), ...pageModules(page), ...pageTiles(page)];
  const pageTiles = (page: PagePlace): LayItem[] => shownOnPage(cardViews, page).filter(v => !(page === 'systems' && listed.some(d => d.key === v.device.key)) && !(page === 'lights' && v.device.kind === 'light') /* the page lists that device itself: one tile, not two */).map(v => { const x = home.devices.find(dv => dv.key === v.device.key) ?? v.device, own = ownTile(v, page); return own ? { key: `card:${v.id}`, label: x.name, ...own } : { key: `card:${v.id}`, label: x.name, node: <Guard where={`card:${v.id}`} kind="tile" t={t}><AccessoryTile device={x} name={x.name} room={roomName(x.roomId)} pending={runner.busy.has(x.key)} onToggle={canToggle(x) ? () => toggle(x) : undefined} onOpen={() => go({ section: page, device: x.key })} t={t} lang={lang} /></Guard> }; });
  // only the fryer itself rests (the device that carries its status), not the metering plug it stands on: a silent plug is still «без связи»
  const kettleRest = kettleMod && typeof kettleMod.entities.plug === 'string' && registry.states[kettleMod.entities.plug]?.state === 'off' ? kettleMod.entities.heater : undefined; // the kettle with its plug off is switched off
  const fryerIds = new Set([fryerMod?.entities.status, kettleRest, ...laundryResting(registry, cardViews)].filter((v): v is string => typeof v === 'string')); // …and a washer switched off at its body (LG ThinQ goes silent then), owner 13.12.2026
  // owner, 13.12.2026: a media stick that is unavailable because its room's TV is off is «выключена с телевизором», not «без связи» (S-10)
  const isStick = (d: HomeDevice) => /chromecast|(^|[\s._-])cast([\s._-]|$)|mibox|mitv_stick|приставк/i.test(`${d.primary.id} ${d.name}`);
  const isTv = (d: HomeDevice) => !isStick(d) && !/apple|android|google|airplay|smartthings|yandex|станци/i.test(`${d.primary.id} ${d.name}`) && /(^|[\s._-])tv([\s._-]|$)|телевизор/i.test(`${d.primary.id} ${d.name}`);
  const tvOff = (d: HomeDevice) => d.roomId !== NO_ROOM && d.primary.id.startsWith('media_player.') && !d.primary.available && isStick(d) && home.devices.some(o => o.key !== d.key && o.roomId === d.roomId && o.primary.id.startsWith('media_player.') && isTv(o) && ['off', 'standby'].includes(o.primary.state));
  // owner, 13.12.2026: an appliance silent because its own plug is off («Розетка выключена» on its card) is switched off, not «без связи»
  const plugOff = new Set(cardViews.filter(v => { const p = (v.instance.bindings as Record<string, unknown> | undefined)?.plug; return typeof p === 'string' && registry.states[p]?.state === 'off'; }).map(v => v.device.key));
  const resting = (d: HomeDevice) => (d.kind === 'camera' && tileState(d)?.closed === true) || tvOff(d) || plugOff.has(d.key) || (fryerIds.size > 0 && [d.primary, ...d.controls, ...d.metrics, ...d.parameters, ...d.diagnostics].some(e => fryerIds.has(e.id)));
  // EC-03 (audit 02.12.2026): the car's own guard raising the alarm (Sentry «panic») is on the strip like the house's alarm — the tile said «Стоит»
  const cars = familyCards('car').map(v => ({ id: v.id, name: v.instance.name ?? v.device.name, r: readCar(registry, v.instance.bindings, now.getTime(), host.online) }));
  const carAlarms = cars.filter(({ r }) => r.sentryState === 'panic' && r.link !== 'offline' /* a last word from a car that does not answer is not an alarm now */).map(({ id, name }) => ({ id, name }));
  const carTires = cars.filter(({ r }) => r.tireAlert === 'hard').map(({ id, name }) => ({ id, name })); // EC-04: the tyres' urgent warning (none while the car does not answer)
  // an appliance card's own fault (the NAS's system, a drive gone): on the strip and in «Внимание», in its family's words; a tap opens the card
  const applianceAlerts: NonNullable<StatusInput['applianceAlerts']> = !host.online ? [] : cardViews.filter(v => v.profile.renderer === 'appliance' && !v.incomplete.length).flatMap(v => { const text = familyOf(v.profile.card)?.alert?.(registry, v.instance, t, lang); return text ? [{ id: v.id, text, place: { section: 'systems' as const, device: v.device.key } }] : []; });
  // AP-21 (audit 06.12.2026): the modules' appliances (the feeder, the kettle) and the cat's fountain say their trouble on the strip too, a tap opens their sheet
  const fountains = fountainNotes(registry, t), fountainKey = (devId: string | null) => !devId ? null : (home.devices.find(d => d.key === `app:${devId}`) /* the fountain as an appliance */ ?? home.devices.find(d => d.haDeviceId === devId && /_pump$/.test(d.primary.id)))?.key ?? null;
  if (host.online) { for (const m of modules) { const text = m.def.alert?.(registry, m.entities, t); if (text) applianceAlerts.push({ id: `mod:${m.def.id}`, text, place: m.def.sheetKey ? { section: 'systems' as const, device: m.def.sheetKey } : { section: 'systems', filter: 'attention' } }); }
    for (const f of fountains) { const key = fountainKey(f.deviceId); applianceAlerts.push({ id: f.id, text: t('fx.alert' as Key, { name: t('fx.fountain' as Key), what: f.what.join(', ') }), place: key ? { section: 'systems' as const, device: key } : { section: 'systems', filter: 'attention' } }); } }
  const status: HouseStatus = houseStatus({ carAlarms, carTires, applianceAlerts, resting, online: host.online, security, hazards, heating, vacuum, boiler: boilerMod ? { pressure: Number.isFinite(boilerP) ? boilerP : null } : null, devices: enabled, boilerError: heating?.boiler.error ?? null, roomName, nameOf: d => inRoomName(d, roomName(d.roomId)), pages: new Set(pages) }, t);
  // SC-29 (audit 06.12.2026): the rooms' overview marks gas, water and an open entrance door, as the room's own page does
  const SEC_KINDS = new Set(['alarm', 'entry', 'gas', 'smoke', 'co', 'leak', 'deadBattery', 'offline', 'protectLost', 'armedOpen', 'alarmLost', 'tamper', 'quiet', 'waterShut', 'gasFault']), secItems = status.items.filter(i => SEC_KINDS.has(i.kind));
  const secStatus: HouseStatus = { tone: secItems.some(i => i.tone === 'danger') ? 'danger' : secItems.length ? 'warn' : 'ok', title: secItems.length ? t('status.attention' as Key, { n: secItems.length }) : t('status.secOk' as Key), items: secItems };
  const title = view.section === 'setup' ? t('setup.title') : view.section === 'rooms' && view.room ? roomName(view.room) : view.section === 'home' ? home.name : inSystems ? t('section.systems') /* «Устройства» */ : t(`section.${view.section}` as Key);
  const subtitle = view.section === 'home' ? `${t(head.greeting)} · ${date}` : view.section === 'rooms' && !view.room ? t('rooms.count', { n: rooms.length }) : '';
  const pageKey = pageOf(view);
  // the cascade of tiles plays once, on the panel's first page; switching pages tens of times a day only fades (animation audit 06.12.2026)
  // …and after the first action on that page too (HOME-18): «Расставить → Готово» mounts the tiles again, and a tablet that never leaves «Дом» saw
  // the whole cascade once more; the energy tile's first figure no longer rolls in on every visit of «Дом» either (EC2-07, apple.css)
  const firstPageKey = useRef(pageKey), settled = useRef(false), [acted, setActed] = useState(false);
  if (pageKey !== firstPageKey.current || acted) settled.current = true;
  const act = () => { if (!settled.current) setActed(true); };
  const modal = !!device || clockOpen || feederOpen || airOpen || kettleOpen || fryerOpen || !!confirm || catalogOpen; // the card catalog is a sheet too: the page under it takes no focus (audit 23.11.2026)
  const navItems = [...NAV.filter(n => n.id === 'home' || n.id === 'rooms' || (n.id === 'systems' ? shown('systems') && systemTabs.length > 0 /* «Разделы → Устройства» off takes the point out of the menu; its other tabs open from their tiles */ : shown(n.id))), ...(host.admin ? [{ id: 'setup' as const, icon: 'gear' }] : [])];
  // the phone's bar: up to five, else four and «Ещё» with the rest; «Ещё» is lit while one of its pages is open
  const { bar: barItems, more: moreItems } = splitBar(navItems, BAR_SLOTS), moreActive = moreItems.some(n => navActive(n.id));
  const [moreOpen, setMoreOpen] = useState(false), moreBtn = useRef<HTMLButtonElement>(null), morePanel = useRef<HTMLDivElement>(null);
  useEffect(() => { setMoreOpen(false); }, [view.section, view.room, view.device, wide]);
  const navLabel = (id: Section | 'setup') => id === 'setup' ? t('section.settings') : t(`section.${id}` as Key);
  // F8 of the audit (WCAG 2.4.3): focus moves into an opened sheet or confirmation and comes back to the opener when it closes
  const mainRef = useRef<HTMLElement>(null), sheetRef = useRef<HTMLElement>(null), confirmRef = useRef<HTMLDivElement>(null), sheetOpener = useRef<HTMLElement | null>(null), confirmOpener = useRef<HTMLElement | null>(null);
  const activeIn = (el: HTMLElement | null) => ((el?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement as HTMLElement | null) ?? null;
  const focusFirst = (el: HTMLElement | null) => (el?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])') ?? el?.querySelector<HTMLElement>('[tabindex]:not([tabindex="-1"])'))?.focus({ preventScroll: true });
  const sheetOpen = !!device || clockOpen || feederOpen || airOpen || kettleOpen || fryerOpen || catalogOpen;
  const lastInMain = useRef<HTMLElement | null>(null); // `main` is already inert when the effect runs, so the opener is remembered as focus moves, not read afterwards
  // a sheet opened by touch or mouse takes the focus itself (no ring around its «×»); opened from the keyboard, its first control does
  const byKeys = useRef(false);
  useEffect(() => { const mark = (keys: boolean) => { byKeys.current = keys; const shell = mainRef.current?.parentElement; if (shell) shell.dataset.input = keys ? 'keys' : 'pointer'; /* the heading that takes the focus on a new page shows a ring only to somebody who walks the page with the keyboard */ };
    const down = () => mark(false), key = (e: KeyboardEvent) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) mark(true); }; navigationWindow.addEventListener('pointerdown', down, true); navigationWindow.addEventListener('keydown', key, true); return () => { navigationWindow.removeEventListener('pointerdown', down, true); navigationWindow.removeEventListener('keydown', key, true); }; }, [navigationWindow]);
  // The keyboard's place is kept by one net over the whole shell (ui/focus-keep.ts): any control — a tile, a sheet's row, a card's own button —
  // that is disabled while its command is on its way gets the focus back when it is free again; what opened a sheet or a question is handed to
  // the same net. The arrows of a remote walk the top layer (ui/spatial-nav.ts).
  const shellRef = useRef<HTMLDivElement>(null), keep = useRef<FocusKeep | null>(null), tvNow = useRef(false); tvNow.current = panel.tv;
  useLeaveGhost(shellRef); // a sheet, a question, a toast leave the way they came (animation audit 06.12.2026)
  useEffect(() => { const el = shellRef.current; if (!el) return; const k = keepFocus(el); keep.current = k; const nav = arrowNav(navigationWindow, () => shellRef.current, { tv: () => tvNow.current, last: () => k.last() }); return () => { nav.stop(); k.stop(); keep.current = null; }; }, [navigationWindow]);
  // Escape while a video of THIS panel is full screen leaves the full screen only (studio ST-08): the browser exits it itself, so the key is not
  // prevented, it just never reaches a question's or the sheet's own Escape. The shadow root's own fullscreenElement first (the document's would be
  // the retargeted host); another app's full screen is not ours. The next Escape, with no full screen, goes the usual way.
  useEffect(() => { const guard = (ev: KeyboardEvent) => { if (ev.key !== 'Escape') return; const shell = shellRef.current; if (!shell) return;
    const root = shell.getRootNode() as Document | ShadowRoot, full = root.fullscreenElement ?? shell.ownerDocument.fullscreenElement;
    if (full && shell.contains(full)) ev.stopPropagation(); };
    navigationWindow.addEventListener('keydown', guard, true); return () => navigationWindow.removeEventListener('keydown', guard, true); }, [navigationWindow]);
  const focusLost = () => keep.current ? keep.current.lost() : true;
  const giveBack = (el: HTMLElement | null) => keep.current?.give(el);
  // SC-22 (audit 02.12.2026): the ring's card goes («Позже», or its seconds ran out) — a keyboard or a remote that was on it comes back to the open sheet, not the page's start
  const ringGone = () => requestAnimationFrame(() => { if (focusLost()) giveBack(sheetRef.current ?? mainRef.current); });
  const toastFrom = useRef<HTMLElement | null>(null); // where the keyboard was before it went to the message
  // f43: the house's alarm stands over every page and sheet, except on «Безопасность» itself with nothing over it (the page says it)
  // SC-01 (audit 02.12.2026): only «Охрана» says it — on «Датчики», «Журнал» and «Настройки» the alarm's card stands over the page as everywhere
  const secTab = secTabOf(view.filter), onSecTab = (x: string) => swap({ section: 'security', filter: x === 'guard' ? null : x });
  const alarmShown = alarmBanner && !(view.section === 'security' && secTab === 'guard' && !sheetOpen && !confirm) ? alarmBanner : null;
  // The alarm takes over the screen (release «classic», from design 2026 phase 2): ONE main action by its reason — the alarm or the entry delay:
  // «Снять с охраны» (it asks, as decided); water, gas or smoke: «Показать» — the house shuts the water itself (owner, 13.12.2026), the takeover
  // never offers «Перекрыть воду» (a room's valve tile still can). The other action, when there is one, is «Показать» (the «Безопасность» page). Nothing is sent without the house (the runner's guard).
  const [bannersH, setBannersH] = useState(0);
  // U-01 / answer 10 (owner, 12.12.2026): «тревога и звонок на весь экран» — on a tablet, a computer and the TV; a phone keeps the strip.
  // «Свернуть» makes this alarm (or this ring) the strip again; a new reason covers the screen anew. The entry delay stays a strip with its seconds.
  // the alarm and the ring are collapsed apart, each until its own reason is gone (a later alarm or ring covers the screen again); never while a
  // question is open (the disarm question is asked over the strip, not under the cover); the ring never hides a running entry delay
  const bigScreen = panel.tv || Math.min(viewport.width, viewport.height) >= 600, [alarmSmall, setAlarmSmall] = useState<string | null>(null), [ringSmall, setRingSmall] = useState<string | null>(null);
  useEffect(() => { if (!alarmBanner) setAlarmSmall(null); }, [!!alarmBanner]);
  useEffect(() => { if (!ringBanner) setRingSmall(null); }, [!!ringBanner]);
  const alarmFull = !!alarmShown && bigScreen && !confirm && !alarmShown.counting && alarmSmall !== alarmShown.id, collapseWord = t('take.collapse' as Key);
  const ringFullNow = !!ringBanner && bigScreen && !confirm && !alarmFull && !alarmShown?.counting && ringSmall !== ringBanner.key, anyFull = alarmFull || ringFullNow;
  // owner, 13.12.2026: dry again after the leak — the water stays shut (the house shut it), and the strip offers «Открыть воду» (one question:
  // when and where the leak was, «проверьте, что там сухо»), not «Перекрыть». «Позже» hides it until the next leak.
  const [afterLeakHidden, setAfterLeakHidden] = useState<number | null>(null);
  // «Свернуть» removes the button that had the focus: the strip's own main action takes it
  const focusStrip = () => requestAnimationFrame(() => shellRef.current?.querySelector<HTMLElement>('.ah-banners .is-main')?.focus({ preventScroll: true }));
  // what covers the whole screen is the only thing to touch or reach with Tab: the page, the menus, an open sheet and the other banners under it
  // are inert meanwhile (declared on each of them below, with the `modal` they already had: the two never fight over the attribute)
  const alarmTake = alarmShown && security ? (() => {
    // the valves that still let water through (14.11.2026: the kitchen's hot water and the bathroom's) — for the next-step words, not for a button
    const wet = security.hazards.filter(h => h.alarm), fire = wet.some(h => h.what !== 'leak'), leak = wet.some(h => h.what === 'leak'), st = security.alarm.state, toShut = security.valves.filter(v => v.state !== 'closed' && v.state !== 'offline');
    // W-08 (audit 12.12.2026): a valve that does not answer was skipped in silence — the card now says to shut the water by hand
    const lost = leak ? security.valves.filter(v => v.state === 'offline') : [];
    // U-06: the water is shut everywhere it can be — the next step, not a button that has nothing left to do
    const nextLine = leak && !fire && security.valves.length > 0 && !toShut.length && !lost.length ? t('take.leakNext' as Key) : '';
    const lostLine = leakValves(security, t).join(' · '); // W03: each valve's own answer; only a closed one is «закрыт»
    const placeSec = pages.includes('security') ? { section: 'security' as const } : { section: 'systems' as const, filter: 'attention' };
    const show: TakeAct = { label: t('take.show'), icon: 'shield', onClick: () => { setAlarmSmall(alarmShown.id); go(placeSec); } /* the place is under the cover: it goes to the strip */ };
    const at = wet.length ? wet[0].since : st === 'pending' ? null /* the countdown says it */ : security.alarm.since, since = at ? t('take.since', { t: dateFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(at) }) : '';
    let main = show, second: TakeAct | undefined;
    // owner, 13.12.2026: «всё автоматически должно проходить, перекрываться вода» — the house shuts the water itself within a second; this card
    // never asks a person to do it (no «Перекрыть воду»). A valve that is still open 90 s after the leak began did not close: it is named, by hand.
    const alarmOn = st === 'triggered' || st === 'pending', disarmDev = { key: 'sec:disarm', name: sk(t, 'title'), primary: { id: security.alarm.id, available: true, state: st, attributes: {} } } as unknown as HomeDevice;
    const disarm: TakeAct = { label: t('take.disarm'), icon: 'unlock', busy: runner.busy.has(disarmDev.key), onClick: () => void runner.run(disarmDev, { id: 'disarm', label: 'action.disarm', kind: 'button', domain: 'alarm_control_panel', service: 'alarm_disarm', entityId: security.alarm.id, confirm: true, risk: 'security' }) };
    if (!wet.length && alarmOn) { main = disarm; second = show; }
    // SC-02 (audit 02.12.2026): water or gas while the alarm went off too — the hazard keeps the main action, «Снять с охраны» is the other one
    // (it was not there at all: the siren could not be stopped from this card)
    // water or gas with the alarm: «Показать» stays the main action, «Снять с охраны» is the second (the house shuts the water itself)
    else if (wet.length && alarmOn) second = disarm;
    return <Takeover key="alarm" tone="danger" kind="alarm" glyph="danger" title={alarmShown.text} sub={[alarmShown.sub, lostLine, nextLine, since].filter(Boolean).join(' · ')} left={alarmShown.counting ? () => secLeft(security.alarm, statesNow.current) : null} main={main} second={second} className="is-alarm" full={alarmFull} inert={ringFullNow} collapse={{ label: collapseWord, onClick: () => { setAlarmSmall(alarmShown.id); focusStrip(); } }} />;
  })() : null;
  // l1: a banner that appears is where the keyboard goes next — it takes the focus when nothing has it (keyboard or remote), else the next Tab leads to it; a field being typed in keeps the focus
  const afterLeakTake = (() => { const s = security; if (!s?.leak || s.vacation?.on || afterLeakHidden === s.leak.at || s.hazards.some(h => h.kind === 'leak' && h.alarm)) return null;
    const shut = s.valves.filter(v => v.state === 'closed' && closedByLeak(s, v)); if (!shut.length) return null;
    const ids = shut.map(v => v.id), dev = enabled.find(d => d.primary.id === ids[0]) ?? ({ key: `e:${ids[0]}`, name: shut[0].name ?? ids[0], primary: { id: ids[0], available: true, state: 'closed', attributes: {} } } as unknown as HomeDevice);
    const ask = sk(t, 'ask.waterOpenAfter', { t: clockHm(s.leak.at), place: s.leak.place ? ` (${s.leak.place})` : '' }), openWord = t('take.openWater' as Key);
    return <Takeover key="afterleak" tone="info" kind="alarm" glyph="water" className="at-after-leak" title={t('take.afterLeak' as Key)} sub={[waterShutText(s, t), t('take.afterLeakSub' as Key)].filter(Boolean).join(' · ')}
      main={{ label: openWord, icon: 'water', busy: runner.busy.has(dev.key), onClick: () => void runner.run(dev, { id: 'custom:openWater', label: openWord, kind: 'button', domain: 'valve', service: 'open_valve', entityId: ids.join(','), data: { entity_id: ids }, confirm: true, risk: 'water', question: ask, yes: openWord }) }}
      second={{ label: t('take.later'), onClick: () => setAfterLeakHidden(s.leak!.at) }} inert={anyFull} />; })();
  const bannersKey = [alarmShown ? `a:${alarmShown.id}` : '', afterLeakTake ? 'w:after' : '', banner ? `b:${banner.id}` : '', ringBanner ? `r:${ringBanner.key}` : ''].filter(Boolean).join('|'), bannersSeen = useRef(''), bannerNext = useRef(false);
  useEffect(() => { const was = bannersSeen.current.split('|'); bannersSeen.current = bannersKey; if (!bannersKey) bannerNext.current = false; if (!bannersKey.split('|').some(k => k && !was.includes(k))) return;
    const first = shellRef.current?.querySelector<HTMLElement>('.ah-banners .is-main'); if (!first) return; if (focusLost() && (byKeys.current || tvNow.current)) first.focus({ preventScroll: true }); else bannerNext.current = true; }, [bannersKey]);
  useEffect(() => { const tab = (e: KeyboardEvent) => { if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !bannerNext.current) return; bannerNext.current = false; const first = shellRef.current?.querySelector<HTMLElement>('.ah-banners .is-main'), a = activeIn(shellRef.current); if (!first || a?.closest('.ah-banners')) return; e.preventDefault(); first.focus({ preventScroll: true }); }; navigationWindow.addEventListener('keydown', tab, true); return () => navigationWindow.removeEventListener('keydown', tab, true); }, [navigationWindow]);
  // Tab inside an open sheet goes round it (and the banners over it, which stay live): from the last control to the first, never a stop on the
  // page's body between them (DM-16 of the audit of 02.12.2026). A question over the sheet keeps its own round.
  useEffect(() => { const tab = (e: KeyboardEvent) => { const sheet = sheetRef.current, shell = shellRef.current; if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !sheet || !shell || confirmNow.current) return;
    const a = activeIn(shell); if (a && a !== sheet && !sheet.contains(a) && !a.closest('.ah-banners')) return; if (a?.closest('.at-win, .at-setup-ask')) return;
    const all = [...shell.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')].filter(el => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
    const inSheet = all.filter(el => sheet.contains(el)); if (!inSheet.length) return;
    if (!e.shiftKey && a === all[all.length - 1]) { e.preventDefault(); inSheet[0].focus(); }
    else if (e.shiftKey && (a === sheet || a === all[0] || !a)) { e.preventDefault(); all[all.length - 1].focus(); } };
    navigationWindow.addEventListener('keydown', tab); return () => navigationWindow.removeEventListener('keydown', tab); }, [navigationWindow]);
  useEffect(() => { if (sheetOpen) { sheetOpener.current ??= lastInMain.current; const raf = requestAnimationFrame(() => { const sheet = sheetRef.current, a = activeIn(sheet); if (sheet && a && a !== sheet && (sheet.contains(a) || a.closest('.at-win'))) return; /* the card's own window over the sheet (the alarm editor opened from a room) already has the focus */ if (byKeys.current) focusFirst(sheet); else sheet?.focus({ preventScroll: true }); }); return () => cancelAnimationFrame(raf); } const back = sheetOpener.current; sheetOpener.current = null; giveBack(back); }, [sheetOpen, view.device]);
  useEffect(() => { if (confirm) { confirmOpener.current ??= activeIn(mainRef.current); const raf = requestAnimationFrame(() => focusFirst(confirmRef.current)); return () => cancelAnimationFrame(raf); } const back = confirmOpener.current; confirmOpener.current = null; giveBack(back); }, [!!confirm]);
  // A new page starts at its top and its heading takes the focus when the control that led here is gone; «Back» returns the place and the control.
  const firstPage = useRef(true);
  useLayoutEffect(() => {
    if (firstPage.current) { firstPage.current = false; return; }
    const m = mainRef.current, how = arrival.current; arrival.current = null; if (!m) return;
    const place = how === 'back' ? places.current.get(pageKey) : undefined;
    m.scrollTop = place?.top ?? 0;
    if (sheetOpen || !focusLost()) return;
    (findMark(m.querySelector('.hm-page'), place?.mark ?? null) ?? m.querySelector<HTMLElement>('.hm-head h1'))?.focus({ preventScroll: true });
  }, [pageKey]);
  // An address that names nothing (an old bookmark, a hidden section, a room or a device that is gone) becomes the nearest real one.
  const repaired = configPending ? null /* a cold link to a module's sheet or a section the real settings will bring is kept until they are read */ : repair(view, { sections: ['home', 'rooms', 'setup', ...(shown('lights') ? ['lights'] : []), ...pages], systems: systemTabs, allSystems: DEVICE_TABS, rooms: home.rooms.map(r => r.id), sheet: sheetOpen || familyPick });
  useEffect(() => { if (repaired) { replaceView(navigationWindow, repaired); setConfirm(null); setView(repaired); } });
  // A question about a device that has gone silent meanwhile is withdrawn: its answer could not be carried out.
  const asked = confirm ? enabled.find(d => d.key === confirm.device.key) : undefined;
  // SC-33 (audit 06.12.2026): the question goes when the entity it would command is gone — a camera's shutter answers while its picture does not; the name as its tile says it
  useEffect(() => { const target = confirm ? registry.states[confirm.action.entityId] : undefined; if (confirm && asked && (target ? target.state === 'unavailable' : !asked.primary.available)) { setConfirm(null); notify(`${inRoomName(asked, roomName(asked.roomId))}: ${t('state.unavailable').toLowerCase()}`); } });
  return <PhotoOf.Provider value={photoOf}><div className={`hm-shell daily-shell at-shell ah-shell ${bannersH ? 'has-banners' : ''} ${host.online ? '' : 'is-offline'} ${wide && !short ? 'daily-fit-screen' : ''} ${panel.classes} hm-route-${view.section} ${settled.current ? 'is-settled' : ''}`} ref={shellRef} onPointerDownCapture={e => { lastPress.current = { el: e.target as Element, at: Date.now() }; act(); }} onKeyDownCapture={act} lang={lang} data-theme={config.home.theme} data-look={config.home.look} style={`--hm-height:${viewport.height}px;--hm-width:${viewport.width}px;--ah-banners-h:${bannersH}px${panel.scale !== 1 ? `;zoom:${panel.scale}` : ''}`}><LayoutProvider host={host} t={t}>
    <div className="ah-wallpaper" aria-hidden="true" />
    <button type="button" className="at-skip" inert={modal || anyFull || undefined} onClick={() => mainRef.current?.focus()}>{t('ui.skip')}</button>
    {wide && <aside className="hm-sidebar" inert={modal || anyFull || undefined} style={`--hm-nav-n:${navItems.length}` /* on the rail, not the nav: the nav's own style carries the indicator's place */}>
      <div className="hm-clock"><strong>{time}</strong><small>{date.split(',')[0]}</small></div>
      <nav aria-label={t('nav.main')} ref={sideNav}><i className="hm-nav-ind" aria-hidden="true" />{navItems.map(n => <button type="button" className={`${navActive(n.id) ? 'is-active' : ''} ${n.id === 'setup' ? 'at-setup-nav' : ''}`} aria-current={navActive(n.id) ? 'page' : undefined} aria-label={n.id === 'security' ? navLabel(n.id) : undefined} onClick={() => go({ section: navTarget(n.id) })}><Icon name={n.icon} size={22} /><span className={n.id === 'security' ? 'at-nav-long' : undefined}>{navLabel(n.id)}</span>{n.id === 'security' && <span className="at-nav-short" aria-hidden="true">{t('sec.titleShort')}</span>}</button>)}</nav>
      <div className="ah-side-rooms"><small>{t('section.rooms')}</small>{rooms.map(r => <button type="button" className={view.section === 'rooms' && view.room === r.id ? 'is-active' : ''} onClick={() => go({ section: 'rooms', room: r.id })}>{r.name || t('room.none')}</button>)}</div>
      <span className={`hm-conn ${host.online ? '' : 'is-off'}`}><i />{host.online ? t('ui.online') : t('ui.offline')}</span>
    </aside>}
    <main className="hm-main" ref={mainRef} tabIndex={-1} inert={modal || anyFull || undefined} onFocusIn={e => { lastInMain.current = e.target as HTMLElement; }} onPointerDownCapture={e => { const hit = (e.target as Element).closest?.<HTMLElement>('button, a[href], input, select, [tabindex]'); if (hit) lastInMain.current = hit; /* a browser that does not focus a tapped button still tells where the way back leads */ }}>
      <header className="hm-head">
        {view.section === 'rooms' && view.room ? <button type="button" className="hm-back" onClick={() => leave({ section: 'rooms' })}><Icon name="back" size={20} />{t('section.rooms')}</button> : null}
        <div className="hm-head-title" key={pageKey}><h1 tabIndex={-1}>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        {view.section === 'rooms' && !view.room && <RoomsHeadRow has={rooms.length + pageCards('rooms').length > 0} admin={host.admin} go={go} t={t} />}
        {accessBar && <div className="at-access-bar">{accessBar}</div>}
        {!wide && <span className="hm-head-time">{time}</span>}
        {!host.online && <span className="hm-badge tone-danger">{t('ui.offline')}</span>}
        {configPending && <span className="hm-badge tone-warning at-config-pending">{t('ui.configPending')}</span>}
        {restartNeeded && host.admin && <span className="hm-badge tone-warning at-restart-needed" title={t('ui.restartNeeded')}>{t('ui.restartShort')}</span>}
        {view.section === 'home' && <HeadTools registry={registry} config={config} t={t} lang={lang} now={now.getTime()} admin={!!host.admin} wide={wide} chipsFit={peopleChips(panel, 4)} blocked={modal} onLanguage={l => { void applyConfig({ ...config, home: { ...config.home, language: l } }).catch(() => undefined); }} onSettings={() => go({ section: 'setup' })} />}
      </header>
      {inSystems && systemTabs.length > 1 && <div className="ah-segments hm-range-tabs is-sys" role="navigation" aria-label={t('section.systems')} ref={el => { const a = el?.querySelector<HTMLElement>('.is-active'); if (el && a && (a.offsetLeft < el.scrollLeft || a.offsetLeft + a.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = a.offsetLeft - 8; }}>{systemTabs.map(s => <button type="button" aria-current={view.section === s && !(s === 'systems' && view.filter === 'attention') ? 'page' : undefined} className={view.section === s && !(s === 'systems' && view.filter === 'attention') ? 'is-active' : ''} onClick={() => go({ section: s })}>{t(s === 'systems' ? 'devices.all' : `section.${s}` as Key)}</button>)}</div>}
      <div className="hm-page" key={pageKey}><Guard where={`page:${pageKey}`} kind="page" t={t}>
        {view.section === 'home' && <HouseStatusStrip status={status} go={go} t={t} />}
        {view.section === 'home' && <Overview ownTile={k => (v => v ? ownTile(v, 'home') : null)(cardViews.find(c => c.device.key === k))} listedCount={listed.length + applianceModules.length} sceneDone={done} shownRooms={rooms} vacPics={vacPics} vacuum={vacuum} security={security} officeSec={officeSec} hazards={hazards} heating={heating} office={office} grid={grid} home={home} registry={registry} config={config} modules={modules} player={player} tileState={tileState} host={host} runner={runner} toggle={toggle} go={go} t={t} lang={lang} now={now} camViews={camViews} />}
        {view.section === 'rooms' && !view.room && rooms.length === 0 && <p className="hm-muted at-empty">{t('ui.firstRun')}</p>}
        {view.section === 'rooms' && !view.room && <RoomsPage rooms={rooms.map(r => { const c = roomClimate(home, registry, r.id); return { key: `room:${r.id}`, label: r.name || t('room.none'), node: <RoomTile room={r} temperature={c.temperature} humidity={c.humidity} co2={c.co2} lightsOn={c.lights.filter(l => isOn(l.primary)).length} onClick={() => go({ section: 'rooms', room: r.id })} t={t} lang={lang} label={r.name || t('room.none')} theme={config.home.theme} hazard={roomHazardOf(home.devices, r.id, r.name, security)} unassigned={r.id === NO_ROOM ? enabled.filter(d => d.roomId === NO_ROOM).length : null} /> }; })} cards={pageCards('rooms')} size={`${viewport.width}x${viewport.height}:${bannersH}`} admin={host.admin} go={go} t={t} />}
        {view.section === 'rooms' && view.room && <RoomPage security={security} ownTile={v => ownTile(v, 'rooms', view.room)?.node ?? null} cards={cardViews} appliances={appliances} commands={commands} camViews={camViews} player={player} tileState={tileState} vacPics={vacPics} modules={modules} heating={heating} vacuum={vacuum} host={host} now={now.getTime()} home={home} registry={registry} roomId={view.room} runner={runner} toggle={toggle} go={go} t={t} lang={lang} alarms={clockMod && registry.entities.some(e => e.entity_id.startsWith('media_player.') && e.platform === 'yandex_station' && !e.disabled_by && (e.area_id ?? registry.devices.find(d => d.id === e.device_id)?.area_id) === view.room) ? config.alarms.filter(a => a.room === view.room) : null} />}
        {view.section === 'lights' && <LightsPage cards={pageCards('lights')} devices={enabled.filter(d => d.kind === 'light')} rooms={home.rooms} runner={runner} toggle={toggle} go={go} t={t} lang={lang} roomName={roomName} admin={host.admin} />}
        {/* «Безопасность» as blocks (owner, 23.11.2026): the guard, the cameras' link and the cards put on the page stand in the device's own order */}
        {view.section === 'security' && security && !officeSec && <SecurityPanel s={security} registry={registry} config={config} host={host} commands={commands} t={t} lang={lang} now={now.getTime()} admin={!!host.admin} tab={secTab} onTab={onSecTab} motion={secMotion} aside={camViews.length ? camLink : null}
          layout={parts => <SecurityBlocks parts={parts} cards={pageCards('security')} admin={host.admin} go={go} t={t} />} />}
        {view.section === 'security' && officeSec && <PageBlocks page="security" admin={host.admin} go={go} t={t} cards={pageCards('security')} blocks={[
          officeSec && { key: 'sec:office', block: true, label: t('lay.b.guard' as Key), node: <OfficeSecurityPanel s={officeSec} host={host} t={t} lang={lang} now={now.getTime()} admin={!!host.admin} title={config.home.name} /> },
          officeSec && camViews.length > 0 && { key: 'sec:cams', block: true, label: t('lay.b.cams' as Key), node: camLink },
          security && { key: 'sec:guard', block: true, label: t('lay.b.guard' as Key), node: <SecurityPanel s={security} registry={registry} config={config} host={host} commands={commands} t={t} lang={lang} now={now.getTime()} admin={!!host.admin} tab={secTab} onTab={onSecTab} motion={secMotion} aside={camLink} /> },
        ]} />}
        {/* «Безопасность» answers «всё спокойно?» first (critique 19.11.2026): the house's status, only its safety items */}
        {view.section === 'security' && !security && !officeSec && <HouseStatusStrip status={secStatus} go={go} t={t} className="at-sec-verdict" />}
        {view.section === 'security' && !security && !officeSec && <PageBlocks page="security" admin={host.admin} go={go} t={t} cards={pageCards('security')} blocks={[{ key: 'sec:devices', block: true, label: t('lay.b.devices' as Key), node: <SecurityDevices devices={secDevices} runner={runner} toggle={toggle} go={go} t={t} lang={lang} roomName={roomName} rooms={home.rooms} after={camLink} /> }]} />}
        {(view.section === 'climate' || view.section === 'home') && heatCard && (!heating || heatCard.lost.length > 0) && <LostNote lost={heatCard.lost.length ? heatCard.lost : [heatCard.profile.anchor ?? 'central']} profile={heatCard.profile} t={t} onFix={host.admin ? () => go({ ...viewNow.current, device: `card:${heatCard.id}` }) : undefined} />}
        {view.section === 'climate' && heating && <HeatingPanel h={heating} host={host} t={t} lang={lang} now={now.getTime()} sensors={climateSensors(registry, home.rooms.map(r => r.id))} />}
        {view.section === 'climate' && !heating && office && <OfficeClimatePanel c={office} host={host} t={t} lang={lang} now={now.getTime()} />}
        {view.section === 'climate' && !heating && !office && <>{modules.filter(m => m.def.placement.includes('climate')).map(m => <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} /></Guard>)}<ClimatePage devices={enabled.filter(d => d.section === 'climate')} runner={runner} go={go} t={t} lang={lang} roomName={roomName} admin={host.admin} /></>}
        {view.section === 'cleaning' && vacuum && view.filter === 'settings' && <VacuumSettings v={vacuum} host={host} t={t} lang={lang} onBack={() => leave({ section: 'cleaning' })} />}
        {view.section === 'cleaning' && vacuum && view.filter !== 'settings' && <><VacuumPanel pics={vacPics} v={vacuum} host={host} t={t} lang={lang} onSettings={() => go({ section: 'cleaning', filter: 'settings' })} />{enabled.some(d => d.section === 'cleaning' && d.primary.id !== vacuum.entity) && <KindList devices={enabled.filter(d => d.section === 'cleaning' && d.primary.id !== vacuum.entity)} runner={runner} toggle={toggle} go={go} t={t} lang={lang} roomName={roomName} admin={host.admin} />}</>}
        {view.section === 'cleaning' && !vacuum && <KindList devices={enabled.filter(d => d.section === 'cleaning')} runner={runner} toggle={toggle} go={go} t={t} lang={lang} roomName={roomName} admin={host.admin} />}
        {/* «Энергия» in two tabs (owner, 09.11.2026): «Обзор» is the panel as it was, «Сейчас» who draws the power now */}
        {view.section === 'energy' && <div className="ah-segments hm-range-tabs rm-energy-tabs" role="group" aria-label={t('section.energy' as Key)}>{(['overview', 'now'] as const).map(k => { const on = (view.filter === 'now') === (k === 'now'); return <button type="button" aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => { if (k === 'now') { if (view.filter !== 'now') energyPlace.current = view.filter; swap({ section: 'energy', filter: 'now' }); } else swap({ section: 'energy', filter: view.filter === 'now' ? energyPlace.current : view.filter }); }}>{t(`room.energyTab.${k}` as Key)}</button>; })}</div>}
        {view.section === 'energy' && view.filter === 'now' && <HouseLoad all={enabled} home={home} registry={registry} heating={heating} vacuum={vacuum} energyDevices={energyDevices} boilers={boilers} grid={grid} t={t} lang={lang} />}
        {view.section === 'energy' && view.filter !== 'now' && <EnergyPanel chargerOf={config.modules.energy?.options?.chargerOf ?? null} tariffs={config.energy.tariffs} host={host} devices={energyDevices} boilers={boilers} floors={registry.floors ?? []} floorOfArea={id => registry.areas.find(a => a.area_id === id)?.floor_id ?? null} feedOfRoom={id => config.rooms[id]?.feed ?? null} roomFeeds={Object.values(config.rooms).map(r => r.feed).filter((f): f is string => !!f)} roomName={roomName} nameOf={d => meterName(energyApp(d)?.name ?? d.name)} onDevice={key => { const d = energyDevices.find(x => x.key === key); go({ section: 'energy', device: (d && energyApp(d)?.key) ?? key, filter: view.filter }); }} place={view.filter} onPlace={place => swap({ section: 'energy', filter: place })} onTariff={host.admin ? () => go({ section: 'setup', filter: 'energy' }) : undefined} t={t} lang={lang} fallback={<><section className="at-ep-card at-ep-nostats" data-ep-fallback><p>{t('ep.noReport')}</p></section><HouseLoad all={enabled} home={home} registry={registry} heating={heating} vacuum={vacuum} energyDevices={energyDevices} boilers={boilers} grid={grid} t={t} lang={lang} /></> /* EC-10: no statistics yet — what the house draws now, not a list of every reading */}
          layout={parts => <EnergyBlocks parts={parts} gas={utilityMeters(registry).length ? <MetersStrip registry={registry} host={host} t={t} lang={lang} now={now.getTime()} tariffs={config.energy.tariffs} /> : null} cards={pageCards('energy')} admin={host.admin} go={go} t={t} />} />}
        {view.section === 'car' && (() => { const list = familyCards('car'), cur = list.find(v => v.id === view.device) ?? list[0], ui = cur ? applianceUi(cur.profile.card) : null;
          return cur && ui?.Page ? <>{loudLost(cur).length > 0 && <LostNote lost={loudLost(cur)} profile={cur.profile} t={t} onFix={host.admin ? () => go({ section: 'car', device: `card:${cur.id}`, filter: view.filter }) : undefined} />}
            <ui.Page views={list} view={cur} onPick={id => swap({ section: 'car', device: id, filter: view.filter })} registry={registry} host={host} t={t} lang={lang} wide={wide} tab={view.filter} onTab={tab => swap({ section: 'car', device: familyPick ? view.device : null, filter: tab })} onEdit={host.admin ? () => go({ section: 'car', device: `card:${cur.id}`, filter: view.filter }) : undefined} /></> : null; })()}
        {view.section === 'camera' && <CamerasPanel views={camViews} player={player} host={host} now={now.getTime()} t={t} lang={lang} wide={wide} onCamera={key => go({ section: 'camera', device: key })} filter={view.filter} onFilter={f => swap({ section: 'camera', filter: f })} />}
        {view.section === 'setup' && <Setup tell={tell} host={host} onViewAs={onViewAs} registry={registry} config={config} onChange={applyConfig} admin={host.admin} t={t} lang={lang} storeLabel={store?.label ?? 'memory'} warnings={configWarnings} photos={store?.photos} tab={view.filter} onTab={tab => swap({ section: 'setup', filter: tab })} pending={configPending} sections={SECTIONS.filter(present)} haPrice={haPrice} />}
        {view.section === 'systems' && <SystemsPage deviceName={id => { const d = registry.devices.find(x => x.id === id) as { name?: string | null; name_by_user?: string | null } | undefined; return String(d?.name_by_user ?? d?.name ?? '').split(' · ').at(-1)!.replace(/\s*\([^)]*\)/g, '').trim(); }} resting={resting} cards={pageCards('systems')} status={status} before={<>{modules.filter(m => m.def.placement.includes('systems') && !APPLIANCE_MODULES.includes(m.def.id)).map(m => m.def.sheetKey ? <div className="ah-grid at-module-row"><Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact onOpen={() => go({ section: 'systems', device: m.def.sheetKey })} /></Guard></div> : <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} /></Guard>)}</>}
          appliances={applianceModules.map(m => moduleItem(m, 'systems'))}
          all={enabled} devices={listed} verdict={verdictOf} look={listLook} runner={runner} toggle={toggle} go={go} t={t} lang={lang} roomName={roomName} rooms={home.rooms} admin={host.admin} filter={view.filter} onFilter={f => swap({ section: 'systems', filter: f })} />}
      </Guard></div>
    </main>
    {!wide && <nav className={`hm-tabbar ${moreItems.length ? 'has-more' : ''}`} aria-label={t('nav.main')} inert={modal || anyFull || undefined} ref={tabNav} onKeyDown={e => { if (e.key === 'Escape' && moreOpen) { e.preventDefault(); setMoreOpen(false); moreBtn.current?.focus(); } }}><i className="hm-nav-ind" aria-hidden="true" />{barItems.map(n => <button type="button" className={navActive(n.id) ? 'is-active' : ''} aria-current={navActive(n.id) ? 'page' : undefined} onClick={() => go({ section: navTarget(n.id) })}><Icon name={n.icon} size={24} /><span>{navLabel(n.id)}</span></button>)}
      {/* «Ещё» (1.27.0): a disclosure, not a menu — its pages are plain buttons in the Tab order right after it; Escape, a tap outside or a choice closes it */}
      {moreItems.length > 0 && <button type="button" ref={moreBtn} className={`at-more-btn ${moreActive ? 'is-active' : ''} ${moreOpen ? 'is-open' : ''}`} aria-expanded={moreOpen} aria-controls={`${uid}-more`} onClick={() => setMoreOpen(o => !o)}><Icon name="more" size={24} /><span>{t('section.more')}</span>{moreActive && <i className="at-vh">{` · ${navLabel(moreItems.find(n => navActive(n.id))!.id)}`}</i> /* for a reader only: which of its pages is open */}</button>}
      {moreItems.length > 0 && <div className="at-more" id={`${uid}-more`} ref={morePanel} role="group" aria-label={t('section.more')} hidden={!moreOpen}>{moreItems.map(n => <button type="button" className={navActive(n.id) ? 'is-current' : ''} aria-current={navActive(n.id) ? 'page' : undefined} onClick={() => { setMoreOpen(false); go({ section: navTarget(n.id) }); }}><Icon name={n.icon} size={22} /><span>{navLabel(n.id)}</span></button>)}</div>}</nav>}
    {/* a tap outside closes «Ещё» on the CLICK, not on the finger's touch: closed at once, the touch's click landed on the tile under it */}
    {!wide && moreOpen && <div className="at-more-scrim" aria-hidden="true" onClick={e => { e.preventDefault(); e.stopPropagation(); setMoreOpen(false); }} />}
    {clockOpen && clockMod && (() => { const close = closeSheet; const sheetWide = wide && landscape && viewport.width >= 800;
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className={`hm-sheet ${sheetWide ? 'is-split' : ''}`} role="dialog" aria-modal="true" aria-label={t('clock.title')} ref={sheetRef} tabIndex={-1} {...swipe(close)}>
        <Guard where="sheet:ClockSheet" kind="sheet" t={t} onClose={close}><ClockSheet registry={registry} entities={clockMod.entities} host={host} t={t} lang={lang} runner={runner} onClose={close} wide={sheetWide} rooms={home.rooms.filter(r => !r.hidden).map(r => ({ id: r.id, name: r.name || t('room.none') }))} room={view.room} alarms={config.alarms} onAlarms={applyAlarms} config={config} /></Guard></section></div>; })()}
    {catalogOpen && (() => { const close = closeSheet, editId = view.device!.startsWith('card:') ? view.device!.slice(5) : null;
      // the edit is made on the settings as they are at the moment of saving, and answers whether the house has it (a refused save keeps the form)
      const saveCard = async (fn: (c: HouseConfig) => void) => { const next = structuredClone(config); fn(next); try { await applyConfig(normaliseConfig(next).config); return true; } catch { return false; } };
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className="hm-sheet at-cards-sheet" role="dialog" aria-modal="true" aria-label={t('cat.title' as Key)} ref={sheetRef} tabIndex={-1}>
        <Guard where="sheet:catalog" kind="sheet" t={t} onClose={close}><CardCatalog key={view.device} registry={registry} config={config} rooms={home.rooms} t={t} lang={lang} host={host} roomId={view.section === 'rooms' ? view.room ?? null : null} page={isPagePlace(view.section) && !(view.section === 'rooms' && view.room) ? view.section : null} fromHome={view.section === 'home'} editId={editId} save={saveCard} onClose={close} tell={tell} /></Guard></section></div>; })()}
    {airOpen && (() => { const close = closeSheet, airWide = landscape && viewport.width >= 700;
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className="hm-sheet" role="dialog" aria-modal="true" aria-label={t('module.air.title' as Key)} ref={sheetRef} tabIndex={-1} {...swipe(close)}>
        <Guard where="sheet:AirSheet" kind="sheet" t={t} onClose={close}><AirSheet registry={registry} rooms={home.rooms} host={host} t={t} lang={lang} onClose={close} wide={airWide} /></Guard></section></div>; })()}
    {kettleOpen && kettleMod && (() => { const close = closeSheet, devRoom = registry.devices.find(d => d.id === kettleMod.entities.device)?.area_id, kettleWide = landscape && viewport.width >= 700;
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className={`hm-sheet ${kettleWide ? 'is-split' : ''}`} role="dialog" aria-modal="true" aria-label={t('module.kettle.title' as Key)} ref={sheetRef} tabIndex={-1} {...swipe(close)}>
        <Guard where="sheet:KettleSheet" kind="sheet" t={t} onClose={close}><KettleSheet registry={registry} entities={kettleMod.entities} options={kettleMod.options} host={host} t={t} lang={lang} room={home.rooms.find(r => r.id === devRoom)?.name} wide={kettleWide} onClose={close} /></Guard></section></div>; })()}
    {fryerOpen && fryerMod && (() => { const close = closeSheet, devRoom = registry.devices.find(d => d.id === fryerMod.entities.device)?.area_id, fryerWide = landscape && viewport.width >= 700;
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className={`hm-sheet ${fryerWide ? 'is-split' : ''}`} role="dialog" aria-modal="true" aria-label={t('module.airfryer.title' as Key)} ref={sheetRef} tabIndex={-1} {...swipe(close)}>
        <Guard where="sheet:FryerSheet" kind="sheet" t={t} onClose={close}><FryerSheet registry={registry} entities={fryerMod.entities} options={fryerMod.options} host={host} t={t} lang={lang} room={home.rooms.find(r => r.id === devRoom)?.name} wide={fryerWide} onClose={close} /></Guard></section></div>; })()}
    {feederOpen && feederMod && (() => { const close = closeSheet, dev = feederMod.entities.device ?? '', devRoom = registry.devices.find(d => d.id === dev)?.area_id, roomLabel = home.rooms.find(r => r.id === devRoom)?.name, feederWide = landscape && viewport.width >= 700;
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className={`hm-sheet ${feederWide ? 'is-split' : ''}`} role="dialog" aria-modal="true" aria-label={t('module.pet_feeder')} ref={sheetRef} tabIndex={-1} {...swipe(close)}>
        <Guard where="sheet:FeederSheet" kind="sheet" t={t} onClose={close}><FeederSheet registry={registry} entities={feederMod.entities} options={feederMod.options} host={host} t={t} lang={lang} room={roomLabel} wide={feederWide} onClose={close} automations={automations.filter(a => a.devices.includes(dev) || a.entities.some(id => Object.values(feederMod.entities).includes(id))).map(a => ({ ...a, byRoom: false }))} /></Guard></section></div>; })()}
    {device && (() => {
      const close = closeSheet, roomName_ = home.rooms.find(r => r.id === device.roomId)?.name;
      const mod = device.kind === 'camera' ? (m => m?.def.Sheet ? m : undefined)(modFor(device)) : undefined, st = device.kind === 'camera' ? tileState(device) : null;
      const named = device.kind === 'camera' ? camNamed(device, roomName_ ?? '') : device; // its head, its dialog's name and its questions say the camera as its tile does
      const stage = device.kind === 'camera' ? (st?.closed ? <div className="at-cam-stage-closed"><Icon name="camera" size={32} /><span>{t('module.camera.closed')}</span></div> : player(device, 'stage')) : undefined;
      const roomy = device.kind === 'light' && wide && landscape && viewport.width >= 800; // a dimmable lamp's sheet: slider left, temperature and ambient light right
      const sheetWide = !!mod && wide && landscape && viewport.width >= 800; // a phone on its side (874×402) splits too: video left, controls right, instead of a video that fills the whole height
      const weatherSheet = device.kind === 'weather' && street(registry).sides.length > 0; // named as its head says («Погода»), not by the forecast service («Home»)
      return <div className="hm-scrim" key="sheet" inert={!!confirm || anyFull || undefined} onClick={e => { if (e.target === e.currentTarget) close(); }}><section className={`hm-sheet ${sheetWide ? 'is-split' : ''} ${roomy ? 'is-roomy' : ''} ${autoClose?.key === device.key ? 'is-alarm' : ''}`} role="dialog" aria-modal="true" aria-label={weatherSheet ? t('section.weather') : named.name} ref={sheetRef} tabIndex={-1} {...swipe(close)} onPointerDownCapture={() => { if (autoClose?.key === device.key) setAutoClose(null); }} onKeyDownCapture={() => { if (autoClose?.key === device.key) setAutoClose(null); }}>
        {(c => c && <LostNote lost={loudLost(c)} profile={c.profile} t={t} onFix={host.admin ? () => go({ ...viewNow.current, device: `card:${c.id}` }) : undefined} />)(cardOf(device))}
        <Guard key={device.key} where={`sheet:${device.key}`} kind="sheet" t={t} onClose={close}>{(c => { const ui = c?.profile.renderer === 'appliance' ? applianceUi(c.profile.card) : null; return ui && c ? <ui.Sheet view={c} registry={registry} host={host} t={t} lang={lang} runner={runner} onClose={close} room={roomName_} wide={wide && landscape && viewport.width >= 700} /* AP-29: from 700 px, as the kettle's and the air fryer's sheets (a phone on its side gave the washer 560 px) */ /> : null; })(cardOf(device)) ?? (weatherSheet ? <WeatherSheet registry={registry} host={host} t={t} lang={lang} onClose={close} /> : mod?.def.Sheet ? <mod.def.Sheet device={named} registry={registry} entities={mod.entities} options={mod.options} host={host} t={t} lang={lang} runner={runner} onClose={close} room={roomName_} stage={stage} wide={sheetWide} setOption={setModuleOption(mod.def.id)} autoClose={autoCloseFor(device.key)} /> : <DeviceSheet valve={device.kind === 'valve' ? valveWordsOf(security, device.primary.id, device.primary.available ? device.primary.state : 'unavailable', t).words : undefined} device={device} runner={runner} onClose={close} t={t} lang={lang} stage={stage} host={host} room={roomName_} notes={fountains.find(f => fountainKey(f.deviceId) === device.key)?.what} automations={automationsFor(device)} title={(device.kind === 'valve' ? security?.valves.find(v => v.id === device.primary.id)?.name : null) /* W-18: named as «Безопасность» and its room card name it («Кран горячей воды», not «… Кран») */ ?? inRoomName(device, roomName_ ?? '')} kindLabel={(c => c?.profile.kindKey ? t(c.profile.kindKey as Key) : undefined)(cardOf(device))} />)}</Guard>
        {host.admin && cardOf(device) && <div className="at-cards-editbar"><button type="button" className="hm-pill" data-action="edit-card" onClick={() => go({ ...viewNow.current, device: `card:${cardOf(device)!.id}` })}>{t('cat.edit' as Key)}</button></div>}
      </section></div>;
    })()}
    {confirm && (() => { // AUTO-1 of the audit: the question names the consequence («Вода пойдёт сразу»), the button carries the verb and the risk colour
      const a = confirm.action, ask = confirmWords(a, confirm.device.kind === 'climate' ? confirm.device.name.replace(/\s*\([^)]*\)/g, '').split(' · ').at(-1)!.trim() /* CL-07: as the sheet's heading names it, not HA's «Гостиная · Термостат котла (Avatto ME81)» */ : confirm.device.name, t, security, confirm.value, v => optionLabel(v, t, namesOf(host), a.entityId)), text = ask.text; // ui/shell-logic.ts: with a leak sensor wet, opening the water names the leak and offers «Оставить закрытым» first
      return <div className="hm-scrim is-top" key="confirm" onClick={e => { if (e.target === e.currentTarget) setConfirm(null); }}><div className={`hm-confirm risk-${a.risk}`} role="alertdialog" aria-modal="true" aria-labelledby={`${uid}-ask`} aria-describedby={`${uid}-what`} ref={confirmRef}><h2 id={`${uid}-ask`}>{t('confirm.title')}</h2><p id={`${uid}-what`}>{text}</p><div><button type="button" className={`hm-pill at-confirm-no ${ask.leak ? 'is-primary' : ''}`} onClick={() => setConfirm(null)}>{ask.no}</button><button type="button" className={ask.leak ? 'hm-pill at-confirm-yes' : `hm-pill at-confirm-yes is-primary risk-${a.risk}`} aria-busy={asking || undefined} onClick={() => void runner.run(confirm.device, a, confirm.value)}>{ask.yes}</button></div></div></div>; })()}
    <Banners key="banners" onHeight={setBannersH}>
      {alarmTake}
      {!alarmTake && afterLeakTake}
      {ringBanner && (() => { const dev = enabled.find(d => d.key === ringBanner.key), poster = dev && typeof dev.primary.attributes.entity_picture === 'string' ? dev.primary.attributes.entity_picture : null;
        // the door's own picture: its LIVE frame (the tile players behind a sheet are paused, this one is not); while a camera's sheet holds the
        // one stream, Home Assistant's still of the doorbell (its entity_picture) instead
        const camOpen = home.devices.find(d => d.key === view.device)?.kind === 'camera', m = dev ? modFor(dev) : undefined, P = m?.def.Player;
        // SC-13 (audit 02.12.2026): on a low screen (a phone on its side) or under the alarm's card the ring is one row with its bell — the frame took the sheet's room
        const ringFull = ringFullNow, roomy = ringFull || (viewport.height >= 500 && !alarmTake);
        const frame = !roomy ? null : dev && m && P && !camOpen ? <P key={`${m.def.id}:${dev.key}:take`} entities={m.entities} options={m.options} host={host} t={t} lang={lang} mode="tile" poster={poster} camera={dev.primary.id} paused={false} /> : poster ? <img src={poster} alt="" /> : null;
        return <Takeover key="ring" tone="info" kind="ring" glyph="bell" className="at-door-ring" eyebrow={t('module.doorbell.ringing')} title={t('take.ring')} frame={frame ?? undefined} main={{ label: t('take.video'), icon: 'video', onClick: () => openAlarm(ringBanner.key, ringBanner.seconds) }} second={{ label: t('take.later'), onClick: () => { setRingBanner(null); ringGone(); } }} full={ringFull} inert={alarmFull} collapse={{ label: collapseWord, onClick: () => { setRingSmall(ringBanner.key); focusStrip(); } }} />; })()}
      {banner && <NoticeBar key="notice" inert={anyFull} icon={banner.icon ?? 'clock'} text={banner.text} sub={banner.sub} acts={<>{banner.extra && <button type="button" className="hm-pill" aria-busy={commands.pending('banner:snooze') || undefined} aria-disabled={commands.pending('banner:snooze') || undefined} onClick={() => void commands.run('banner:snooze', () => banner.extra!.run())}>{banner.extra.label}</button>}<button type="button" className="hm-pill is-primary is-main" aria-busy={commands.pending('banner:stop') || undefined} aria-disabled={commands.pending('banner:stop') || undefined} onClick={() => void commands.run('banner:stop', () => banner.stop())}>{t('clock.stop')}</button></>} />}
      {!helpersLater && helpersMissing.length > 0 && <NoticeBar key="helpers" inert={anyFull} icon="gear" text={t('helpers.title')} sub={t('helpers.sub', { n: helpersMissing.length, what: missingUses(helpersMissing).map(u => t(`helpers.what.${u}` as Key)).join(', ') })} acts={<><button type="button" className="hm-pill at-helpers-later" onClick={() => setHelpersLater(true)}>{t('helpers.later')}</button><button type="button" className="hm-pill is-primary is-main at-helpers-create" aria-busy={commands.pending('helpers:create') || undefined} aria-disabled={commands.pending('helpers:create') || undefined} onClick={() => { if (!commands.pending('helpers:create')) void createMissing(); }}>{t('helpers.create')}</button></>} />}
    </Banners>
    {/* The shell's two live regions, always in the page so that what appears in them is read out once: the calm one (the house is back),
        and the urgent one — the house is lost, a module's alarm, a ring, a refused command (the toast is its visible part). */}
    <div className="at-vh" key="polite" role="status" aria-live="polite" aria-atomic="true">{calm || null}</div>
    <div className="hm-announce" key="live" aria-live="assertive" aria-atomic="false" aria-relevant="additions text">
      {secSay ? <span className="at-vh" key={`sec:${secSay}`}>{secSay}</span> : null /* never «» itself: an empty text would be written again on every redraw */}
      {!host.online && <span className="at-vh" key={`offline:${offlineSaid.current}`}>{t('ui.offline')}</span>}
      {banner && <span className="at-vh" key={`banner:${banner.id}:${banner.text}`}>{banner.text}</span>}
      {ringBanner && <span className="at-vh" key="ring">{t('module.doorbell.ringing')}</span>}
      {toast && <div className={`hm-toast ${toastTop ? 'is-top' : ''} ${toast.sticky ? 'is-sticky' : ''}`} ref={toastEl} key={toast.id} tabIndex={toast.offline && !host.online ? -1 : 0} aria-hidden={toast.offline && !host.online ? 'true' : undefined /* the connection line above says it, read again for this message; what is hidden from a reader is not a Tab stop either */} onClick={dropToast} onPointerEnter={() => holdToast(null)} onPointerLeave={() => { if (!toastSticky.current) holdToast(Math.min(3000, toastMs.current)); }} onFocusIn={e => { const from = e.relatedTarget as HTMLElement | null; if (!from || !(e.currentTarget as HTMLElement).contains(from)) toastFrom.current = from; holdToast(null); }} onFocusOut={e => { const to = e.relatedTarget as Node | null; if (to && (e.currentTarget as HTMLElement).contains(to)) return; /* focus moved to «Повторить» inside it: still held */ if (!toastSticky.current) holdToast(Math.min(3000, toastMs.current)); }} /* focusin / focusout bubble from its buttons (plain focus / blur stopped doing so when preact/compat went: review 03.12.2026) */ onKeyDown={e => { if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); dropToast(); giveBack(toastFrom.current); }}><Icon name={toast.tone === 'ok' ? 'check' : 'warning'} size={18} /><span>{toast.text}</span>{toast.again && <button type="button" className="hm-toast-again" onClick={e => { e.stopPropagation(); const again = toast.again; dropToast(); again?.(); }} onKeyDown={e => e.stopPropagation()}>{toast.label ?? t('ui.again')}</button>}{toast.sticky && <span className="hm-toast-close" aria-hidden="true"><Icon name="close" size={16} /></span>}</div>}
    </div>
  </LayoutProvider></div></PhotoOf.Provider>;
}
function useClock() { const [now, setNow] = useState(() => new Date()); useEffect(() => { const i = setInterval(() => setNow(new Date()), 20000); return () => clearInterval(i); }, []); return now; }
type Nav = (next: Partial<View>) => void;
/** A sheet closes with a downward swipe that starts on its head (`.hm-sheet-head`, which the browser leaves to us: `touch-action: none`, so the
 * gesture is not taken away for scrolling). The sheet follows the finger, then springs back or leaves. The gesture lives in a ref for the
 * shell's whole life: the panel re-renders several times a second and must not drop a finger that is already down. */
function useSwipeClose() {
  const g = useRef({ y0: 0, dy: 0, id: -1, zoom: 1, el: null as HTMLElement | null, close: () => { /* set when a sheet is drawn */ } });
  return useMemo(() => {
    const end = (leave: boolean) => { const s = g.current, el = s.el; s.id = -1; s.el = null; if (!el) return; el.style.transition = 'transform .3s cubic-bezier(.34,1.4,.64,1)'; if (leave && s.dy > 90) { el.style.transform = 'translateY(110%)'; setTimeout(() => s.close(), 180); } else el.style.transform = ''; };
    const handlers = {
      onPointerDown: (e: PointerEvent) => { const el = e.currentTarget as HTMLElement, head = (e.target as Element).closest?.('.hm-sheet-head'); if (e.pointerType === 'mouse' || !head || !el.contains(head) || g.current.id !== -1) return; Object.assign(g.current, { y0: e.clientY, dy: 0, id: e.pointerId, el, zoom: el.offsetHeight > 0 ? el.getBoundingClientRect().height / el.offsetHeight : 1 /* measured in screen pixels, written in the shell's own (a zoomed shell) */ }); },
      onPointerMove: (e: PointerEvent) => { const s = g.current; if (s.id !== e.pointerId || !s.el) return; s.dy = swipeDelta(e.clientY, s.y0, s.zoom); if (s.dy > 8) { s.el.style.transition = 'none'; s.el.style.animation = 'none'; s.el.style.transform = `translateY(${s.dy}px)`; } },
      onPointerUp: (e: PointerEvent) => { if (g.current.id === e.pointerId) end(true); },
      onPointerCancel: (e: PointerEvent) => { if (g.current.id === e.pointerId) end(false); },
    };
    return (close: () => void) => { g.current.close = close; return handlers; };
  }, []);
}
type Common = { runner: Runner; go: Nav; t: ReturnType<typeof translator>; lang: 'ru' | 'ro' | 'en'; admin?: boolean };
// an appliance's card (a TV, a humidifier, a station) opens with a tap — its power is the card's first button; a lamp or a relay still switches
/** A player, a speaker or a NAS whose own entity is `unknown` has said nothing about itself: «Нет данных», dimmed like one without a link — not
 * «Нет связи» at full brightness (audit 02.12.2026, DM-05). */
const QUIET_FAMILIES = new Set(['media', 'speaker', 'nas']);
const quietCard = (v: InstanceView) => QUIET_FAMILIES.has(v.profile.card ?? '') && v.device.primary.state === 'unknown';
const canToggle = (d: HomeDevice) => d.tileLine === undefined && actionsFor(d).some(a => a.id === 'toggle');
/** − / + of a plain thermostat tile (Home and «Климат» alike): `send` is the target itself, and a thermostat that is off gets `ask` — the tap
 * becomes the confirmed «Включить нагрев до N°», never a silent new target for a heating that stays off. */
const thermoSteps = (d: HomeDevice, temp: Action, runner: Runner, t: ReturnType<typeof translator>, lang: 'ru' | 'ro' | 'en') => ({ range: temp, send: (v: number) => runner.run(d, temp, v), ask: d.primary.state === 'off' ? (v: number) => void runner.run(d, heatOn(temp, v, t, lang), v) : undefined });
/** Inside a room the owner's «Свет · Кухня» reads as «Свет». */
/** The rule of silence (DESIGN.md «Тихий дом», critique 19.11.2026): a reading at rest has a grey icon; colour is an event — lights on, heating on, a warning. */
const IDLE = '#8e8e93';
/** A lamp whose name, without its room, is only «Свет» is called by its room (critique 19.11.2026: eight tiles «Свет» told apart only by a header):
 * «Ванная» on a bulb tile under «Свет». A lamp with a name of its own («Люстра детской», «Свет коридора») keeps it. */
const LIGHT_WORDS = ['свет', 'light', 'lumină', 'lumina']; // the registry's own word may be in another language than the panel's
const plainLamp = (name: string, room: string, t: (k: Key) => string) => room && [t('kind.light').toLowerCase(), ...LIGHT_WORDS].includes(name.trim().toLowerCase()) ? room : name;
const inRoomName = (d: HomeDevice, room: string) => nameUnderRoom(shortLabel(d.name), room);
/** A camera as the panel names it everywhere — its tile, «Камеры», its sheet and its questions: the device's words without the model and the stream
 *  («Прихожая · Камера (Imou IPC-K2EC) (352p)» → «Прихожая»); «Компьютерная · Камера» is the office's camera (SC-15 of the audit of 02.12.2026). */
const camName = (d: HomeDevice, room: string) => { const own = inRoomName(d, room); return /^(камера|camera|cameră)$/i.test(own) && room ? room : own; };
const camNamed = (d: HomeDevice, room: string): HomeDevice => ({ ...d, name: camName(d, room) });
/** H5 of the audit: the model in brackets («Датчик окна (SNZB-04PR2)») belongs to the sheet, not to a 150 px tile. */
const shortLabel = (name: string) => { const s = name.replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim().replace(/^((?:.*[^\p{L}])?(?:люстр\S*|ламп\S*|светильник\S*|бра|торшер\S*|chandelier|lamp))\s+(?:свет|light|lumină)$/iu, '$1') /* «Люстра Свет»: HA's entity word after a lamp's own name */; return s.length >= 3 ? s : name.trim(); };
/** Tile grid for a list of devices; the toggle goes straight to the host, «…» opens the sheet in the given section. */
/** How one tile of a list looks and acts beyond its device's own: «Устройства» names an appliance HA knows only by its switches after the
 * appliance, says its power instead of a switch's state, and opens it without flipping a setting (model/device-list.ts). */
/** How «Устройства» shows a card: `switches` — the card a tap switches when it is not the one shown (an appliance's power switch). */
type Look = { name?: string; sub?: string; device?: HomeDevice; toggle?: boolean; switches?: HomeDevice; open?: () => void };
/** G04 (audit 22.12.2026): one HA device with several parts that need attention — one card with its name and reason; each part is named inside
 *  and opens its own sheet. No part is switched from here. */
function AttnDevice({ parts, title, room, open, t, lang }: { parts: HomeDevice[]; title: string; room: string; open: (d: HomeDevice) => void; t: ReturnType<typeof translator>; lang: 'ru' | 'ro' | 'en' }) {
  const gone = parts.every(d => !d.primary.available), head = title && room && !title.includes(room) ? `${title} · ${room}` : title || room;
  return <div className="ah-tile hm-card is-off at-attn-dev" data-device-key={parts[0].key}>
    <span className="at-attn-dev-head"><span className="ah-glyph" aria-hidden="true"><Icon name="offline" size={34} /></span><span className="ah-tile-text"><strong>{head}</strong><small>{gone ? t('state.unavailable') : tileStatus(parts.find(d => !d.primary.available) ?? parts[0], t, lang)}</small></span></span>
    <span className="at-attn-dev-parts" role="group" aria-label={head}>{parts.map(d => <button type="button" className="hm-pill" key={d.key} onClick={() => open(d)}>{partName(d.name, title, room)}</button>)}</span>
  </div>;
}
type TilesProps = Common & { devices: HomeDevice[]; section: Section; room?: string | null; toggle: (d: HomeDevice) => void; nameOf?: (d: HomeDevice) => string; roomOf?: (d: HomeDevice) => string; look?: (d: HomeDevice) => Look | undefined; /** «Расставить»: the page's mark before each tile (ui/layout-grid.tsx) */ mark?: (it: LayItem) => JSX.Element };
/** A page's tiles as cards of an arrangement: the same tile, under the device's own key. */
function tileItems({ devices, section, room, runner, toggle, go, t, lang, nameOf, roomOf, look }: TilesProps): LayItem[] {
  // two tiles that would read the same («Датчик окна» twice: the contact and its case) say what each one measures
  const said = devices.map(d => nameOf?.(d) ?? d.name), twice = (i: number) => said.some((n, j) => j !== i && n === said[i]);
  // two of the same in different rooms say the room («Протечка · Ванная»), not the measure («Протечка · Влага»: a leak sensor only ever measures that; critique 19.11.2026)
  const named = (d: HomeDevice, i: number) => { if (!twice(i)) return nameOf?.(d); const other = devices.some((x, j) => j !== i && said[j] === said[i] && x.roomId !== d.roomId), where = other ? roomOf?.(d) : undefined;
    if (where && where !== said[i]) return `${said[i]} · ${where}`; if (d.kind === 'leak') return said[i]; const what = metricLabel(d.primary, t); return what && what !== d.primary.name && what !== said[i] ? `${said[i]} · ${what}` : said[i]; };
  // the name the page gives (under a room's header without the room, 1.27.0) wins over the look's own: the look's name is what the page's naming starts from
  return devices.map((d, i) => { const l = look?.(d), sw = l?.switches ?? d, name = nameOf ? named(d, i) : l?.name ?? named(d, i); return { key: `d:${d.key}`, label: name ?? d.name, node: <AccessoryTile device={l?.device ?? d} name={name} sub={l?.sub} room={roomOf?.(d)} pending={runner.busy.has(sw.key)} onToggle={canToggle(sw) && l?.toggle !== false ? () => toggle(sw) : undefined} onOpen={l?.open ?? (() => go({ section, room: room ?? null, device: d.key }))} t={t} lang={lang} /> }; });
}
function Tiles(p: TilesProps) { return <Cascade className="ah-grid hm-light-grid">{tileItems(p).map(it => p.mark ? p.mark(it) : it.node)}</Cascade>; }
/** The cards put on a page and its two buttons — «＋ Добавить карточку» (the administrator) and «Расставить» (anyone, once there is something to arrange). */
function pageRow(page: PagePlace, has: boolean, admin: boolean | undefined, lay: ReturnType<typeof useLayout>, go: Nav, t: ReturnType<typeof translator>) {
  return admin || (lay?.available && has) ? <div className="at-add-card-row at-page-row">{admin && <AddCardButton t={t} onClick={() => go({ section: page, device: 'add-card' })} />}{has && <ArrangeButton scope={pageScope(page)} />}</div> : null;
}
/** A page whose own content is not a grid of tiles (Энергия, Безопасность): the cards put on it stand under it, arranged like Home's. */
function PageCards({ page, cards, admin, go, t }: { page: PagePlace; cards: LayItem[]; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const lay = useLayout(), row = pageRow(page, cards.length > 0, admin, lay, go, t);
  if (!cards.length && !row) return null;
  return <LayoutGrid scope={pageScope(page)} className="ah-grid ah-face at-page-cards" items={cards} tail={row}
    fallback={mark => <>{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} />;
}
/** A page that is blocks of its own (the guard of «Безопасность») and the cards put on it: unarranged it stands as before, the cards under the blocks. */
function PageBlocks({ page, blocks: raw, cards, admin, go, t }: { page: PagePlace; blocks: Array<LayItem | false | null | undefined>; cards: LayItem[]; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const blocks = raw.filter((b): b is LayItem => !!b), lay = useLayout(), row = pageRow(page, blocks.length + cards.length > 0, admin, lay, go, t);
  return <LayoutGrid scope={pageScope(page)} className="ah-grid ah-face at-page-arranged at-page-blocks" items={[...blocks, ...cards]} tail={row}
    fallback={mark => <>{blocks.map(b => <Fragment key={b.key}>{mark(b)}</Fragment>)}{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} />;
}
/** «Безопасность» of a house with its own alarm: the panel's parts (ui/security.tsx gives them with the tabs, which stay on top) and the cards put on the page. */
function SecurityBlocks({ parts, cards, admin, go, t }: { parts: { head: JSX.Element; blocks: LayItem[]; cls: string; tab: string }; cards: LayItem[]; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const lay = useLayout(), row = pageRow('security', parts.blocks.length + cards.length > 0, admin, lay, go, t), editing = lay?.draft?.scope === pageScope('security');
  // while the page is being arranged the tab stays: another tab has other parts
  const box = (inner: preact.ComponentChildren) => <div className={parts.cls}><div className="at-osec" data-tab={parts.tab}>{editing ? <div className="at-osec-head" inert>{parts.head}</div> : parts.head}{inner}</div></div>;
  return <LayoutGrid scope={pageScope('security')} className="ah-grid ah-face at-page-arranged at-page-blocks" items={[...parts.blocks, ...cards]} tail={row} frame={grid => box(grid)}
    fallback={mark => <>{box(parts.blocks.map(b => <Fragment key={b.key}>{mark(b)}</Fragment>))}{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} />;
}
/** «Энергия»: the report's blocks (ui/energy-page.tsx gives them with the period switch, which stays on top), the gas meter and the cards put on the page. */
function EnergyBlocks({ parts, gas, cards, admin, go, t }: { parts: { head: preact.ComponentChildren; blocks: LayItem[]; period?: string; busy?: boolean; bare?: boolean }; gas: JSX.Element | null; cards: LayItem[]; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const lay = useLayout(); // the meters (gas, electricity) stand on top, above the period: they are the meters' own readings, not the period's (owner, 12.12.2026)
  const items = [...parts.blocks, ...cards], row = pageRow('energy', items.length > 0, admin, lay, go, t);
  // while the page is being arranged the period stays as it is: another period has other blocks, and the ones away would have no place to be put
  const editing = lay?.draft?.scope === pageScope('energy');
  const box = (inner: preact.ComponentChildren) => parts.bare ? <>{gas}{inner}</> : <div className="at-ep" data-period={parts.period} aria-busy={parts.busy || undefined}>{gas}<div className="at-ep-head" inert={editing || undefined}>{parts.head}</div>{inner}</div>;
  return <LayoutGrid scope={pageScope('energy')} className="ah-grid ah-face at-page-arranged at-page-blocks" items={items} tail={row} frame={grid => box(grid)}
    fallback={mark => <>{box(parts.blocks.map(b => <Fragment key={b.key}>{mark(b)}</Fragment>))}{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} />;
}
/** The air sensor a catalog thermostat was given to show (`heating.single`): its reading is the room's temperature, the thermostat's own is not. */
const airOf = (x: HomeDevice): number | null => { if (!x.key.startsWith(INSTANCE_PREFIX)) return null; const m = x.metrics.find(e => e.deviceClass === 'temperature' && e.available); const v = m ? Number(m.state) : NaN; return Number.isFinite(v) ? v : null; };
function Overview({ ownTile, home, registry, config, modules, player, tileState, host, runner, toggle, go, t, lang, now, camViews, heating, office, grid, security, officeSec, hazards, vacuum, vacPics, shownRooms, sceneDone, listedCount }: Common & { /** the protection sensors of a house, with or without a security model */ hazards: Hazard[]; /** a card whose family draws its own tile (the car): that tile and its size, by the card's key */ ownTile: (key: string) => { node: JSX.Element; span?: { w: number; h: number } } | null; /** how many devices «Устройства» lists (its tile says the same number) */ listedCount: number; /** the scene whose command the house has just accepted (`button:<id>`) */ sceneDone?: string | null; /** the rooms of the «Комнаты» page: the strip shows the same ones */ shownRooms: Room[]; vacuum: ReturnType<typeof readVacuum>; vacPics: { robot: string | null; dock: string | null }; security: ReturnType<typeof readSecurity>; officeSec: ReturnType<typeof readOfficeSecurity>; heating: ReturnType<typeof readHeating>; office: ReturnType<typeof readOfficeClimate>; grid: ReadonlySet<string>; home: Home; registry: Registry; config: HouseConfig; modules: ActiveModule[]; player: (dev: HomeDevice, mode: 'tile' | 'stage') => JSX.Element | null; tileState: (dev: HomeDevice) => TileState | null; host: Host; toggle: (d: HomeDevice) => void; now: Date; camViews: CamView[] }) {
  const d = home.devices.filter(x => x.enabled);
  const secTile = !!(security || officeSec) && !config.sections.security?.hidden; // the Security tile, when shown, tells leaks and doors-and-windows itself
  const roomOf = (x: HomeDevice) => home.rooms.find(r => r.id === x.roomId)?.name || t('room.none');
  const leaks = leakTile(hazards), leakName = (h: Hazard) => h.room ? `${h.room} · ${h.name}` : h.name; // W01 (audit 22.12.2026): «сухо» only when every sensor said so — a kept alarm stays, a silent or unheard one is said
  const co2 = d.flatMap(x => x.metrics).find(m => m.deviceClass === 'carbon_dioxide' && m.available && Number.isFinite(Number(m.state)));
  const co2v = co2 ? Number(co2.state) : null, air = co2Level(co2v, t), co2Dev = co2 ? d.find(x => x.metrics.includes(co2)) : undefined;
  const boilers = boilerDeviceIds(modules, registry);
  // Two cameras or more are one card (owner, 09.11.2026): the main one live, the others as frames, the panel behind it. One camera keeps its own tile.
  const camFocus = camViews.length > 1; // which camera is big is the card's own choice (owner, 14.11.2026: it changes only when a small one is tapped)
  // the owner's wish (04.11.2026): the home face shows the house thermostat (the boiler's), never a room's radiator head
  const isTrv = (x: HomeDevice) => artOf(x) === 'radiator';
  // a catalog thermostat shows on Home only where the installer put it (model/card-catalog.ts: `favorite` = placed on Home)
  const climate = d.filter(x => x.kind === 'climate' && !(x.key.startsWith(INSTANCE_PREFIX) && !x.favorite)).sort((a, b) => Number(isTrv(a)) - Number(isTrv(b)))[0], cameras = camFocus ? [] : camViews.map(v => v.device), weather = d.find(x => x.kind === 'weather' && x.primary.available && !['unknown', 'unavailable'].includes(x.primary.state)) ?? d.find(x => x.kind === 'weather'); // audit 22.11.2026, H-1: a house may have two weather entities and the first be silent — the one that answers is the weather
  // one HA weather device may carry two entities and its first be silent (Met.no: «Home» and «Home Assistant»): the one that answers is the weather
  const wp = weather ? [weather.primary, ...weather.controls, ...weather.metrics, ...weather.parameters, ...weather.diagnostics].find(e => e.domain === 'weather' && e.available && !['unknown', 'unavailable'].includes(e.state)) ?? weather.primary : null;
  const out = useReads(registry, [], reg => street(reg)), wtemp = out.temp ?? (wp && typeof wp.attributes.temperature === 'number' ? wp.attributes.temperature : null); // owner 30.11.2026: the street sensor in the shade first, the forecast when it is silent (model/street.ts)
  // Home face = favourites + one summary module per group (Xiaomi Home «Освещение · всё выключено»), rooms underneath; everything else lives in Rooms and Systems.
  const pinned = d.filter(x => x.favorite && x !== climate && x.kind !== 'camera' && x.kind !== 'weather');
  // a family's own big tile (the car) stands with the big cards, right after the heating; the plain favourites close the face as before
  const big = pinned.flatMap(x => { const own = x.key.startsWith(INSTANCE_PREFIX) ? ownTile(x.key) : null; return own ? [{ key: `d:${x.key}`, label: x.name, ...own }] : []; }), favourites = pinned.filter(x => !big.some(b => b.key === `d:${x.key}`));
  const rooms = shownRooms;
  const groupDefs: Array<{ id: string; section: Section; icon: string; color: string; kinds: Kind[]; on?: (x: HomeDevice) => boolean }> = [
    { id: 'lights', section: 'lights', icon: 'light', color: '#8e8e93', kinds: ['light'], on: x => isOn(x.primary) || litIds(x).length > 0 /* its ambient light alone */ },
    { id: 'climate', section: 'climate', icon: 'heating', color: '#ff9f0a', kinds: ['climate'], on: x => x.primary.available && x.primary.state !== 'off' },
    { id: 'cleaning', section: 'cleaning', icon: 'vacuum', color: '#5e5ce6', kinds: ['vacuum'] },
    { id: 'systems', section: 'systems', icon: 'systems', color: '#30d158', kinds: ['switch', 'socket', 'fan', 'cover', 'lock', 'valve', 'media', 'alarm_panel', 'environment', 'measurement', 'leak', 'opening', 'motion', 'alarm'] },
  ];
  const groups = groupDefs.filter(g => !((heating || office) && g.id === 'climate') && !(vacuum && g.id === 'cleaning')).map(g => { const list = d.filter(x => g.kinds.includes(x.kind) && !x.favorite && x !== climate); return { ...g, count: g.id === 'systems' ? listedCount : list.length, on: g.on ? list.filter(g.on).length : undefined, /* audit 22.11.2026, H-3: lamps off the line are not «0 вкл» */ dead: g.on ? list.filter(x => !x.primary.available || x.primary.state === 'unknown' /* a lamp that said nothing is not «выкл» either (RL-07) */).length : 0, mute: list.length > 0 && list.every(x => x.primary.available && x.primary.state === 'unknown') /* RL-32: every lamp silent but on the line — «Нет данных», as each tile says */, label: t(`section.${g.section}` as Key) }; }).filter(g => g.count > 0 && !config.sections[g.section]?.hidden);
  const openings = d.filter(x => x.kind === 'opening' && x.primary.available), opened = openings.filter(x => x.primary.state === 'on').length; // H4: windows and doors instead of «104 devices»
  const temp = climate ? (typeof climate.primary.attributes.temperature === 'number' ? climate.primary.attributes.temperature : null) : null, cur = climate ? (airOf(climate) ?? (typeof climate.primary.attributes.current_temperature === 'number' ? climate.primary.attributes.current_temperature : null)) : null;
  const tempAction = climate ? actionsFor(climate).find(a => a.id === 'temperature') : undefined;
  // − / + of the house thermostat: quick taps add up into one command (the tile keeps the draft); a thermostat that is off asks before it heats
  const steps = climate && tempAction ? thermoSteps(climate, tempAction, runner, t, lang) : undefined;
  const tile = (x: HomeDevice, section: Section = 'home') => <AccessoryTile device={x} name={canToggle(x) ? inRoomName(x, roomOf(x)) : x.name} room={canToggle(x) ? roomOf(x) : undefined} pending={runner.busy.has(x.key)} onToggle={canToggle(x) ? () => toggle(x) : undefined} onOpen={() => go({ section, device: x.key })} t={t} lang={lang} />;
  const lay = useLayout();
  const items: Array<LayItem | false | null | undefined | 0> = [
    { key: 'tile:clock', node: modules.some(m => m.def.id === 'clock') ? <Guard where="tile:clock" kind="tile" t={t}><ClockTile now={now} lang={lang} t={t} registry={registry} entities={modules.find(m => m.def.id === 'clock')!.entities} onOpen={() => go({ section: 'home', device: 'clock' })} /></Guard> : <Guard where="tile:clock" kind="tile" t={t}><PlainClockTile now={houseDate(now.getTime())} lang={lang} /></Guard> },
    secTile && officeSec && { key: 'tile:office-security', node: <Guard where="tile:office-security" kind="tile" t={t}><OfficeSecurityTile s={officeSec} t={t} onOpen={() => go({ section: 'security' })} /></Guard> },
    secTile && security && { key: 'tile:security', node: <Guard where="tile:security" kind="tile" t={t}><SecurityTile s={security} registry={registry} config={config} t={t} lang={lang} offline={!host.online} onOpen={() => go({ section: 'security' })} /></Guard> },
    heating && !config.sections.climate?.hidden && { key: 'tile:heating', span: { w: 2, h: 2 }, node: <Guard where="tile:heating" kind="tile" t={t}><HeatingTile h={heating} host={host} t={t} lang={lang} now={now.getTime()} onOpen={() => go({ section: 'climate' })} /></Guard> },
    office && !heating && { key: 'tile:office-climate', span: { w: 2, h: 2 }, node: <Guard where="tile:office-climate" kind="tile" t={t}><OfficeClimateTile c={office} host={host} t={t} lang={lang} now={now.getTime()} onOpen={() => go({ section: 'climate' })} /></Guard> },
    climate && !heating && !office && { key: 'tile:thermostat', span: { w: 2, h: 2 }, node: <Guard where="tile:thermostat" kind="tile" t={t}><ThermostatTile device={climate} name={inRoomName(climate, roomOf(climate))} sub={roomOf(climate)} target={temp} current={cur} steps={steps} onOpen={() => go({ section: 'home', device: climate.key })} t={t} lang={lang} /></Guard> },
    ...big,
    camFocus && { key: 'tile:cameras', span: { w: 2, h: 2 }, node: <Guard where="tile:cameras" kind="tile" t={t}><CamerasTile views={camViews} scope="home" player={player} host={host} now={now.getTime()} t={t} lang={lang} onPanel={() => go({ section: 'camera' })} onCamera={key => go({ section: 'home', device: key })} /></Guard> },
    vacuum && { key: 'tile:vacuum', span: { w: 2, h: 2 }, node: <Guard where="tile:vacuum" kind="tile" t={t}><VacuumTile pics={vacPics} v={vacuum} host={host} t={t} lang={lang} onOpen={() => go({ section: 'cleaning' })} /></Guard> },
    ...cameras.slice(0, 1).map(c => ({ key: `cam:${c.key}`, span: { w: 2, h: 2 }, node: (() => { const st = tileState(c); return <Guard where="tile:camera" kind="tile" t={t}><CameraTile device={camNamed(c, home.rooms.find(r => r.id === c.roomId)?.name ?? '')} state={st} player={st?.closed ? null : player(c, 'tile')} onOpen={() => go({ section: 'home', device: c.key })} t={t} lang={lang} large /></Guard>; })() })),
    ...modules.filter(m => m.def.placement.includes('overview')).map(m => ({ key: `m:${m.def.id}`, span: m.def.id === 'air' ? { w: 2, h: 1 } : m.def.id === 'clock' ? { w: 1, h: 1 } : { w: 2, h: 2 }, node: (() => { if (m.def.sheetKey) return <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact rooms={home.rooms} onOpen={() => go({ section: 'home', device: m.def.sheetKey })} /></Guard>; const target = (m.def.placement.find(p => p !== 'overview') ?? 'systems') as Section, name = t(`module.${m.def.id}` as Key); return <div className="ah-tile ah-module"><button type="button" className="ah-tile-hit at-module-hit" aria-label={`${t('ui.open')}: ${name === `module.${m.def.id}` ? t(`section.${target}` as Key) : name}`} onClick={() => go({ section: target })} /><div className="at-module-body"><Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact /></Guard></div></div>; })() })),
    ...config.buttons.slice(0, 6).map(b => ({ key: `b:${b.id}`, node: (() => { const a = customAction(b); return <SceneTile icon={b.icon ?? 'more'} label={b.label} t={t} sub={buttonDoes(b, (k, p) => t(k as Key, p)) ?? undefined} busy={runner.busy.has(`button:${b.id}`)} done={sceneDone === `button:${b.id}`} onClick={() => void runner.run({ key: `button:${b.id}`, name: b.label, primary: { available: true } } as HomeDevice, a)} />; })() })),
    weather && { key: 'tile:weather', node: <ValueTile icon={SKY_ICON[wp!.state] ?? 'air'} value={deg(wtemp, lang, 0)} unit={wtemp === null ? undefined : '°'} label={t('section.weather')} sub={[(k => t(k) === k ? stateText(wp!, t, lang) : t(k))(`clock.weather.${wp!.state}` as Key), out.sides.length > 0 && out.source !== 'sensor' ? t('street.byForecast' as Key) /* HOME-22: the street sensors are silent — the figure is the forecast's, said so */ : out.hum !== null ? `${num(out.hum, lang, 0)}\u00a0%` /* HOME-20: «74 %» never breaks */ : ''].filter(Boolean).join(' · ')} color={IDLE} onClick={() => go({ section: 'home', device: weather.key })} className="at-weather" /> },
    co2 && !modules.some(m => m.def.sheetKey === 'air') && { key: 'tile:co2', node: <ValueTile icon="air" value={num(co2v!, lang, 0)} unit="ppm" label={t('overview.air')} sub={air.label} color={air.tone === 'danger' ? '#ff3b30' : air.tone === 'warning' ? '#ff9f0a' : IDLE} onClick={() => go({ section: 'systems', device: co2Dev?.key ?? null })} className={`hm-status tone-${air.tone}`} /> },
    { key: 'tile:energy', node: <Guard where="tile:energy" kind="tile" t={t}><EnergyTile devices={d} boilers={boilers} grid={grid} host={host} t={t} lang={lang} onClick={() => go({ section: 'energy' })} /></Guard> },
    /* «Безопасность» already tells leaks, doors and windows: no second tile for them */
    !secTile && leaks.all.length > 0 && { key: 'tile:leaks', node: <ValueTile icon="water" value={leaks.state === 'wet' ? t('state.wet') : leaks.state === 'unsure' ? '—' : t('overview.leaks.dry')} label={t('overview.leaks')} sub={leaks.state === 'wet' ? leaks.wet.map(leakName).join(', ') : leaks.lost.length ? t('room.v.silentN' as Key, { n: leaks.lost.length }) : leaks.pending ? t('sec.sum.pending' as Key, { n: leaks.pending }) : t('rooms.count', { n: leaks.all.length }).replace(/^\d+ /, `${leaks.all.length} `)} color={leaks.state === 'wet' ? '#ff3b30' : leaks.lost.length ? '#ff9f0a' : IDLE} onClick={() => go({ section: 'systems', filter: leaks.state === 'dry' ? null : 'attention' })} className={`hm-status ${leaks.state === 'wet' ? 'tone-danger' : leaks.lost.length ? 'tone-warn' : 'tone-calm'}`} /> },
    ...cameras.slice(1).map(c => ({ key: `cam:${c.key}`, node: (() => { const st = tileState(c); return <Guard where="tile:camera" kind="tile" t={t}><CameraTile device={camNamed(c, home.rooms.find(r => r.id === c.roomId)?.name ?? '')} state={st} player={st?.closed ? null : player(c, 'tile')} onOpen={() => go({ section: 'home', device: c.key })} t={t} lang={lang} /></Guard>; })() })),
    ...groups.map(g => ({ key: `g:${g.id}`, node: (() => g.id === 'systems' && openings.length && !secTile ? <ValueTile icon="door" value={opened ? String(opened) : t('overview.allClosed')} unit={opened ? `/ ${openings.length}` : undefined} label={t('overview.openings')} sub={opened ? t('overview.opened', { n: opened }) : t('overview.doorsWindows', { n: openings.length })} color={opened ? '#ff9f0a' : IDLE} onClick={() => go({ section: 'systems', filter: opened ? 'attention' : null })} className={`ah-group-tile kind-${g.id}`} /> : <ValueTile icon={g.icon} value={g.on !== undefined && g.dead === g.count ? '—' : g.on !== undefined ? String(g.on) : g.id === 'cleaning' && g.count === 1 ? stateText(d.find(x => x.kind === 'vacuum')!.primary, t, lang).split(' · ')[0] : String(g.count)} unit={g.on !== undefined && g.dead !== g.count ? `/ ${g.count}` : undefined} label={g.label} sub={g.on !== undefined && g.dead === g.count ? t(g.mute ? 'state.unknown' : 'state.unavailable') : g.on !== undefined && g.dead ? `${t('overview.on', { n: g.on })} · ${t('overview.noLink', { n: g.dead })}` : g.on !== undefined ? t('overview.on', { n: g.on }) : t('overview.devices', { n: g.count })} color={g.on ? (g.id === 'lights' ? '#ffcc00' : g.color) : IDLE} onClick={() => go({ section: g.section })} className={`ah-group-tile kind-${g.id}`} />)() })),
    ...favourites.map(x => ({ key: `d:${x.key}`, node: tile(x, x.kind === 'climate' ? 'climate' : 'home') })),
  ];
  const list = items.filter((x): x is LayItem => !!x);
  const tail = <>
      {d.length === 0 && rooms.length === 0 && <p className="hm-muted at-empty at-first-run">{t('ui.firstRun')}</p>}
      {(host.admin || lay?.available) && <div className="at-add-card-row">{host.admin && <AddCardButton t={t} onClick={() => go({ section: 'home', device: 'add-card' })} />}<ArrangeButton scope={SCOPE_HOME} /></div>}
      {rooms.length > 0 && <div className="ah-rooms-strip"><div className="hm-section-head"><h2>{t('section.rooms')}</h2><button type="button" className="hm-text-btn" onClick={() => go({ section: 'rooms' })}>{t('ui.all')}<Icon name="next" size={18} /></button></div>
        <div className="hm-room-grid" style={{ '--n': Math.min(rooms.length, 8) }}>{rooms.slice(0, 8).map(r => { const c = roomClimate(home, registry, r.id); return <RoomTile room={r} temperature={c.temperature} humidity={c.humidity} co2={c.co2} lightsOn={c.lights.filter(l => isOn(l.primary)).length} onClick={() => go({ section: 'rooms', room: r.id })} t={t} lang={lang} label={r.name || t('room.none')} theme={config.home.theme} hazard={roomHazardOf(home.devices, r.id, r.name, security)} unassigned={r.id === NO_ROOM ? d.filter(x => x.roomId === NO_ROOM).length : null} />; })}</div></div>}
  </>;
  return <LayoutGrid scope={SCOPE_HOME} className="hm-home ah-home ah-grid ah-face" items={list} tail={tail}
    fallback={mark => <Cascade className="hm-home ah-home ah-grid ah-face" data-face="home-modular">{list.map(mark)}{tail}</Cascade>} />;
}
function RoomPage({ security, ownTile, home, registry, roomId, runner, toggle, go, t, lang, alarms, heating, vacuum, host, now, modules, player, tileState, vacPics, camViews, commands, appliances, cards }: Common & { /** W-18: a valve says «Безопасность»'s words */ security: Security | null; /** a family's own tile for a card, when its family draws one */ ownTile: (v: InstanceView) => JSX.Element | null; /** the catalog's cards (model/card-catalog.ts) */ cards: InstanceView[]; appliances: ReadonlyMap<string, HomeDevice>; commands: import('../runtime/commands.ts').Commands; home: Home; registry: Registry; roomId: string; toggle: (d: HomeDevice) => void; alarms: Alarm[] | null; heating: ReturnType<typeof readHeating>; vacuum: ReturnType<typeof readVacuum>; host: Host; now: number; modules: ActiveModule[]; player: (dev: HomeDevice, mode: 'tile' | 'stage') => JSX.Element | null; tileState: (dev: HomeDevice) => TileState | null; vacPics: { robot: string | null; dock: string | null }; camViews: CamView[] }) {
  // a device a module draws (the kettle, the cat feeder): its room card opens the module's own sheet, wherever else the module shows
  const sheetOf = (deviceId: string) => modules.find(m => m.def.sheetKey && m.entities.device === deviceId)?.def.sheetKey;
  const lay = useLayout();
  // the room page the owner chose on 09.11.2026 (docs/ROOM.md): readings on top, one card per device, the room's radiator and power
  const byMain = (id: string) => home.devices.find(d => d.enabled && d.primary.id === id);
  // a device that already has its own card is drawn by that very card, here as on Home and in its panel (owner, 09.11.2026): the kettle, the feeder, the robot, a camera
  const roomCams = camViews.filter(v => v.device.roomId === roomId);
  let things: Thing[] = [];
  // a catalog card of this appliance: drawn by its own tile here, the same one Home shows; not placed in the room — no card here at all.
  // Which card stands in which device's place, and which stand by themselves, is one plan over the tiles the room draws (model/card-catalog.ts
  // roomCards): every card put in this room is drawn once — the NAS whose device is none of the room's tiles, the gas meter that has no device
  const plans = new WeakMap<Thing[], ReturnType<typeof roomCards>>();
  const planOf = (all: Thing[]) => plans.get(all) ?? plans.set(all, roomCards(registry, cards, roomId, all)).get(all)!;
  const cardTile = (v: InstanceView) => { const own = ownTile(v); if (own) return own; const x = home.devices.find(dv => dv.key === v.device.key) ?? v.device; return <Guard where={`card:${v.id}`} kind="tile" t={t}><AccessoryTile device={x} name={x.name} pending={runner.busy.has(x.key)} onToggle={canToggle(x) ? () => toggle(x) : undefined} onOpen={() => go({ section: 'rooms', room: roomId, device: x.key })} t={t} lang={lang} /></Guard>; };
  const extra = (all: Thing[]) => planOf(all).extra.map(v => ({ key: `card:${v.id}`, node: cardTile(v) }));
  const ownCard = (th: Thing, all: Thing[]) => { things = all;
    const card = planOf(all).own.get(th.key);
    if (card !== undefined) return card ? cardTile(card) : false; // false: its card is shown elsewhere, or it is the same TV through SmartThings or AirPlay — the card stands for it
    const m = modules.find(x => x.entities.device === th.key);
    if (m) return m.def.sheetKey ? <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} compact rooms={home.rooms} onOpen={() => go({ section: 'rooms', room: roomId, device: m.def.sheetKey })} /></Guard> : <Guard where={`card:${m.def.id}`} kind="tile" t={t}><m.def.Card registry={registry} entities={m.entities} options={m.options} host={host} t={t} lang={lang} /></Guard>;
    if (th.kind === 'vacuum' && vacuum && th.ids.includes(vacuum.entity)) return <Guard where="tile:vacuum" kind="tile" t={t}><VacuumTile pics={vacPics} v={vacuum} host={host} t={t} lang={lang} onOpen={() => go({ section: 'cleaning' })} /></Guard>;
    if (th.kind === 'camera') { // the room's cameras as Home draws them: two or more are one «Камеры» card, one camera its own tile; the card stands once, in the first camera's place
      const first = roomCams.length ? things.find(x => x.kind === 'camera') : undefined; if (th !== first) return roomCams.length ? false : null;
      if (roomCams.length > 1) return <Guard where="tile:cameras" kind="tile" t={t}><CamerasTile views={roomCams} scope={`room:${roomId}`} player={player} host={host} now={now} t={t} lang={lang} onPanel={() => go({ section: 'camera' })} onCamera={key => go({ section: 'rooms', room: roomId, device: key })} /></Guard>;
      const c = roomCams[0].device, st = tileState(c); return <Guard where="tile:camera" kind="tile" t={t}><CameraTile device={{ ...c, name: roomCams[0].name }} state={st} player={st?.closed ? null : player(c, 'tile')} onOpen={() => go({ section: 'rooms', room: roomId, device: c.key })} t={t} lang={lang} large /></Guard>;
    }
    return null;
  };
  return <RoomView security={security} houseRooms={home.rooms} extra={extra} addCard={host.admin || lay?.available ? <>{host.admin && roomId === NO_ROOM && <button type="button" className="hm-pill at-assign-rooms" onClick={() => go({ section: 'setup', filter: 'devices' })}>{t('room.assign')}</button>}{host.admin && <AddCardButton t={t} onClick={() => go({ section: 'rooms', room: roomId, device: 'add-card' })} />}<ArrangeButton scope={roomScope(roomId)} /></> : undefined} ownCard={ownCard} reg={registry} roomId={roomId} roomName={home.rooms.find(r => r.id === roomId)?.name ?? ''} heating={heating} vacuum={vacuum} host={host} t={t} lang={lang} now={now} alarms={alarms}
    deviceOf={byMain} toggle={toggle} commands={commands} act={(d, id) => { const a = actionsFor(d).find(x => x.id === id); if (a) void runner.run(d, a); }} hidden={th => { const ds = home.devices.filter(d => th.ids.includes(d.primary.id)); return ds.length > 0 && ds.every(d => !d.enabled); }} open={d => go({ section: 'rooms', room: roomId, device: d.key })} busy={d => runner.busy.has(d.key)} onHeating={() => go({ section: 'climate' })} onAlarms={() => go({ section: 'rooms', room: roomId, device: 'clock' })} sheetOf={sheetOf} openSheet={key => go({ section: 'rooms', room: roomId, device: key })} applianceOf={key => appliances.get(key)} />;
}
/** The whole house's consumers now, room by room, plus the car's charger from the mains (HA's Energy → «Сейчас»): the busiest on top. */
function HouseLoad({ all, home, registry, heating, vacuum, energyDevices, boilers, grid, t, lang }: { all: HomeDevice[]; home: Home; registry: Registry; heating: ReturnType<typeof readHeating>; vacuum: ReturnType<typeof readVacuum>; energyDevices: HomeDevice[]; boilers: Set<string>; grid: ReadonlySet<string>; t: ReturnType<typeof translator>; lang: 'ru' | 'ro' | 'en' }) {
  const rows = home.rooms.filter(r => !r.hidden).flatMap(r => { const m = readRoom(registry, r.id, r.name, heating, vacuum, undefined, home.rooms), all = [...m.things, ...m.air]; return m.consumers.map(c => ({ key: c.key, name: c.name, sub: r.name, watts: c.power, icon: GLYPH[c.kind ?? all.find(x => x.key === c.key)?.kind ?? 'other'] })); });
  for (const ch of channels(energyDevices, boilers, grid).filter(c => c.charger)) { const w = Number(ch.power.state); if (Number.isFinite(w)) rows.push({ key: ch.key, name: ch.name, sub: home.rooms.find(r => r.id === ch.areaId)?.name ?? '', watts: w, icon: 'car' }); }
  // One «сейчас» for the house (audit 2026-11-09: the tile and «Обзор» said 290 W, this list 168 W): what the mains feed draws beyond the
  // consumers that have a meter of their own is one more row, so the total here is the feed's — the figure of the tile.
  const chs = prefChannels(channels(all, boilers, grid), grid.size ? { energy_sources: [...grid].map(id => ({ type: 'grid', stat_energy_from: id })) } : null), feed = chs.length ? feedNow(chs) : feedPower(all, boilers, grid);
  const metered = rows.reduce((s, r) => s + Math.max(0, Number.isFinite(r.watts) ? r.watts : 0), 0), rest = feed && feed.watts !== null ? feed.watts - metered : 0;
  if (rest >= 1) rows.push({ key: 'unmetered', name: t('ui.unmetered'), sub: '', watts: rest, icon: 'more' });
  return rows.length ? <LiveLoad title={t('room.houseTitle' as Key)} rows={rows} t={t} lang={lang} className="rm-house-load" level={2} /> : null;
}
/** «Комнаты» on one screen (1.27.0): the grid measures the box it has under the header — the panel's height less its own top, the scroller's
 * bottom padding (where a phone's tab bar lies) — and takes the columns and rows `fitRooms` gives. The minimums grow with the font: at
 * 200 % text the tiles keep their words and the page may scroll. `size` changes whenever the panel or the banners over it change. */
function RoomsGrid({ count, size, children }: { count: number; size: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), [fit, setFit] = useState<RoomsFit | null>(null);
  useLayoutEffect(() => {
    const el = ref.current, main = el?.closest<HTMLElement>('.hm-main'); if (!el || !main) return;
    const measure = () => {
      let top = 0; for (let n: HTMLElement | null = el; n && n !== main; n = n.offsetParent as HTMLElement | null) { top += n.offsetTop; if (n.offsetParent && !main.contains(n.offsetParent)) { top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop; break; } }
      const cs = getComputedStyle(main), rem = parseFloat(getComputedStyle(el).fontSize) || 16, gap = parseFloat(getComputedStyle(el).rowGap) || 10;
      const height = main.clientHeight - top - (parseFloat(cs.paddingBottom) || 0) - 2, width = el.clientWidth;
      const next = fitRooms({ count, width, height, gap, minH: Math.max(88, 5.5 * rem), minW: Math.max(88, 5.5 * rem) });
      setFit(f => f && f.cols === next.cols && f.rows === next.rows && f.tileW === next.tileW && f.tileH === next.tileH && f.scroll === next.scroll ? f : next);
    };
    measure();
    // what stands above the grid sets where it starts: the page's button row wraps to two lines once its font and icons are in, and the grid's own size does not change with it
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null; ro?.observe(main); ro?.observe(el); for (let n = el.previousElementSibling; n; n = n.previousElementSibling) ro?.observe(n);
    let live = true; void document.fonts?.ready.then(() => { if (live) measure(); });
    return () => { live = false; ro?.disconnect(); };
  }, [count, size]);
  // a low tile (under 124 px) tightens its padding and figures; a slim one (under 150 px) also says its name in 14 px over two lines and leaves CO₂ to
  // the room's page; a tiny one (under 120 px: twelve rooms on the smallest phone) says it in 13 px
  const low = !!fit && fit.tileH < 124, slim = !!fit && fit.tileW < 150, tiny = !!fit && fit.tileW < 120;
  return <div ref={ref} className={`hm-room-grid is-page ${fit ? 'is-fit' : ''} ${low ? 'is-low' : ''} ${slim ? 'is-slim' : ''} ${tiny ? 'is-tiny' : ''} ${fit?.scroll ? 'is-scroll' : ''}`} data-cols={fit?.cols} data-rows={fit?.rows} style={fit ? `--rg-cols:${fit.cols};--rg-w:${fit.tileW}px;--rg-h:${fit.tileH}px` : undefined}>{children}</div>;
}
/** «Комнаты»'s «Добавить карточку» and «Расставить» in the page's header, beside its title (audit 03.12.2026, qa-nav): above the grid they took a row
 * (two on a phone) and the owner's rooms no longer fitted on one screen for an administrator. On a phone they are icons with their words for
 * a screen reader and a tooltip. */
function RoomsHeadRow({ has, admin, go, t }: { has: boolean; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const lay = useLayout(), row = pageRow('rooms', has, admin, lay, go, t);
  return row ? <div className="at-head-row">{row}</div> : null;
}
/** «Комнаты»: the rooms fitted to one screen as before; «Расставить» puts them (and the cards put on this page) in the device's own order and sizes.
 *  The two buttons stand above the rooms, so the fitted grid still ends at the bottom of the screen. */
function RoomsPage({ rooms, cards, size, admin, go, t }: { rooms: LayItem[]; cards: LayItem[]; size: string; admin?: boolean; go: Nav; t: ReturnType<typeof translator> }) {
  const lay = useLayout(), row = null; // the page's own buttons stand in its header (RoomsHeadRow): the fitted grid starts right under the title
  return <LayoutGrid scope={pageScope('rooms')} className="ah-grid ah-face at-page-arranged at-rooms-arranged" items={[...rooms, ...cards]} tail={row}
    fallback={mark => <>{row}<RoomsGrid count={rooms.length} size={`${size}:${row ? 1 : 0}`}>{rooms.map(mark)}</RoomsGrid>{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}</>} />;
}
/** The Lights section: lamps grouped by room (room title, tiles named without the room), «N on» and «all off» on top. */
function LightsPage({ devices, rooms, runner: runnerIn, toggle, go, t, lang, roomName, admin, cards }: Common & { /** the cards put on this page */ cards: LayItem[]; devices: HomeDevice[]; rooms: Room[]; toggle: (d: HomeDevice) => void; roomName: (id: string) => string }) {
  // «Выключить весь свет» switches off only the lamps this screen may switch (docs/ACCESS.md); none — no button
  // «Выключить весь свет» is one command for every lamp: while it is on its way each of those lamps is waiting, and the button too (RL-14)
  const [allKeys, setAllKeys] = useState<string[]>([]), allBusy = allKeys.length > 0 && runnerIn.busy.has(allKeys[0]);
  const runner: Runner = allBusy ? { ...runnerIn, busy: new Set([...runnerIn.busy, ...allKeys]) } : runnerIn;
  const on = devices.filter(d => litIds(d).length > 0) /* a lamp lit by its ambient light alone is on too */, onFree = on.filter(d => mayControl(d.primary.id, d.kind)), lay = useLayout(), row = pageRow('lights', devices.length + cards.length > 0, admin, lay, go, t);
  if (!devices.length) return <><Empty go={go} t={t} admin={admin} /><PageCards page="lights" cards={cards} admin={admin} go={go} t={t} /></>;
  const order = [...rooms.map(r => r.id), NO_ROOM], groups = [...new Set(devices.map(d => d.roomId))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  return <div className="hm-light-page"><div className="hm-toolbar at-lights-bar"><span>{on.length ? t('overview.lights.on', { n: on.length }) : devices.every(d => !d.primary.available || ['unknown', 'unavailable'].includes(d.primary.state)) ? t('state.unavailable') /* not one lamp answers: that is not «Всё выключено» */ : t('overview.lights.off')}</span>{onFree.length > 0 && <button type="button" className="hm-pill" aria-busy={allBusy || undefined} onClick={() => { if (allBusy) return; setAllKeys(onFree.map(d => d.key)); void runner.run(onFree[0], { id: 'all_off', label: t('ui.lightsOff'), kind: 'button', domain: 'homeassistant', service: 'turn_off', entityId: onFree.map(d => d.primary.id).join(','), confirm: true, risk: 'normal' }); }}>{t('ui.lightsOff')}</button>}</div>
    {/* «Расставить»: every lamp is a card of the page — arranged, they stand in one grid, each saying its room; not arranged, room by room as before */}
    <LayoutGrid scope={pageScope('lights')} className="ah-grid ah-face at-page-arranged" tail={row}
      items={[...order.flatMap(roomId => { const room = roomName(roomId); return tileItems({ devices: devices.filter(d => d.roomId === roomId), section: 'lights', runner, toggle, go, t, lang, nameOf: d => { const n = canToggle(d) ? plainLamp(inRoomName(d, room), room, t) : d.name; return n === room || n.includes(room) ? n : `${n} · ${room}`; }, roomOf: () => room }); }), ...tileItems({ devices: devices.filter(d => !order.includes(d.roomId)), section: 'lights', runner, toggle, go, t, lang }), ...cards]}
      fallback={mark => <><div className="at-lights-grid">{groups.map(roomId => { const list = devices.filter(d => d.roomId === roomId), lit = list.filter(d => litIds(d).length > 0).length, room = roomName(roomId), span = Math.min(list.length, 3); return <Block title={room} className={`at-lights-room span-${span}`} action={<small className="hm-muted">{list.length > 1 && lit ? `${lit} / ${list.length}` : ''}</small>}><Tiles mark={mark} devices={list} section="lights" runner={runner} toggle={toggle} go={go} t={t} lang={lang} nameOf={d => canToggle(d) ? plainLamp(inRoomName(d, room), room, t) : d.name} /></Block>; })}</div>{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} /></div>;
}
function ClimatePage({ devices, runner, go, t, lang, roomName, admin }: Common & { devices: HomeDevice[]; roomName: (id: string) => string }) {
  if (!devices.length) return <Empty go={go} t={t} admin={admin} />;
  return <div className="ah-grid ah-climate-grid">{[...devices].sort((a, b) => Number(artOf(a) === 'radiator') - Number(artOf(b) === 'radiator')).map(d => { const e = d.primary, acts = actionsFor(d), temp = acts.find(a => a.id === 'temperature'), target = typeof e.attributes.temperature === 'number' ? e.attributes.temperature : null, cur = typeof e.attributes.current_temperature === 'number' ? e.attributes.current_temperature : null;
    return <Guard where="tile:thermostat" kind="tile" t={t}><ThermostatTile device={d} name={inRoomName(d, roomName(d.roomId))} sub={roomName(d.roomId)} target={target} current={cur} steps={temp ? thermoSteps(d, temp, runner, t, lang) : undefined} onOpen={() => go({ section: 'climate', device: d.key })} t={t} lang={lang} /></Guard>; })}</div>;
}
function KindList({ devices, runner, toggle, go, t, lang, roomName, admin }: Common & { devices: HomeDevice[]; toggle: (d: HomeDevice) => void; roomName: (id: string) => string }) {
  if (!devices.length) return <Empty go={go} t={t} admin={admin} />;
  return <div className="ah-grid at-list">{devices.map(d => <div className="ah-tile-stack at-device" data-device-key={d.key}><AccessoryTile device={d} name={withRoom(d.name, roomName(d.roomId))} pending={runner.busy.has(d.key)} onToggle={canToggle(d) ? () => toggle(d) : undefined} onOpen={() => go({ section: 'cleaning', device: d.key })} t={t} lang={lang} wide />
    <div className="hm-chips">{actionsFor(d).filter(a => a.kind === 'button').map(a => <button type="button" {...held(runner.busy.has(d.key))} disabled={!d.primary.available} onClick={() => { if (!runner.busy.has(d.key)) void runner.run(d, a); }}>{t(a.label as Key)}</button>)}</div></div>)}</div>;
}
/** SC-29 (audit 06.12.2026): a room's worst trouble for its tile in the rooms' overview — gas, water, an open entrance door — as its own page says it */
export function roomHazardOf(devices: HomeDevice[], roomId: string, roomName?: string, security?: Security | null): 'gas' | 'leak' | 'door' | null {
  const on = devices.filter(d => d.enabled && d.roomId === roomId && d.primary.available && d.primary.state === 'on'), wet = (what: 'gas' | 'leak') => !!roomName && !!security?.hazards.some(h => h.alarm && h.room === roomName && h.kind === what); // a sensor a module card holds is in the security model, not among the devices
  return on.some(d => d.kind === 'alarm') || wet('gas') ? 'gas' : on.some(d => d.kind === 'leak') || wet('leak') ? 'leak' : on.some(d => d.kind === 'opening' && (d.primary.deviceClass === 'door' || /door/.test(d.primary.id))) ? 'door' : null;
}
/** «Команда принята — ничего не изменилось» (RL-25, CL-02 of the audit of 06.12.2026): the state a command should change, read again until it does.
 *  A switch's toggle (as before), «Выключить весь свет» (every lamp it named is off), a valve's open / close, a thermostat's mode. A command that
 *  asks for what already is (the same mode again) waits for nothing. undefined: nothing to wait for (a button, a slider). */
export function effectOf(action: Pick<Action, 'id' | 'kind' | 'domain' | 'service' | 'entityId'>, value: unknown, was: string | undefined, state: (id: string) => string | undefined): (() => boolean) | undefined {
  if (action.kind === 'toggle' && action.id === 'toggle') return () => state(action.entityId) !== was;
  if (action.id === 'all_off') { const ids = action.entityId.split(',').filter(Boolean); return ids.length ? () => ids.every(id => state(id) !== 'on') : undefined; }
  if (action.domain === 'valve' && (action.service === 'open_valve' || action.service === 'close_valve')) { const want = action.service === 'open_valve' ? 'open' : 'closed', ids = action.entityId.split(',').filter(Boolean);
    if (ids.length > 1) return () => ids.every(id => state(id) === want); /* «Открыть воду» after a leak: every valve it named */ return was === want ? undefined : () => state(action.entityId) !== was; }
  if (action.domain === 'climate' && action.service === 'set_hvac_mode' && typeof value === 'string') return was === value ? undefined : () => state(action.entityId) === value;
  return undefined;
}
/** «Устройства» (1.27.0; «Системы» until 1.26): the devices of the house — what a person operates — in groups, room by room inside a group
 * (model/device-list.ts decides what is a device). The search and «Внимание» look through everything the house has, sensors too: they are
 * how a sensor is still found here, and what the status strip's «без связи» leads to. */
/** DM-08 (owner, 03.12.2026): a tile may drop its make («Станция Макс», not «Яндекс Станция Макс»), the search still knows it — the HA device's own
 * name, its maker and model; a Yandex station is found by «яндекс» and «алиса» in either script. */
function searchMake(x: HomeDevice): string {
  const w = `${x.haName ?? ''} ${x.manufacturer ?? ''} ${x.model ?? ''}`;
  return /yandex|яндекс/i.test(w) ? `${w} яндекс yandex алиса alice` : w;
}
function SystemsPage({ status, all, devices, verdict, runner, toggle, go, t, lang, roomName, rooms, admin, filter, onFilter, before, appliances, look, cards, resting, deviceName }: Common & { /** the HA device's own name, for «Внимание»'s one card per device */ deviceName: (haDeviceId: string) => string; /** silent on purpose (a closed lens, the air fryer off at its body): not «Внимание» */ resting: (d: HomeDevice) => boolean; /** the cards put on this page */ cards: LayItem[]; /** UX-12 of the audit of 17.11.2026: the status strip of Home — «Внимание» counts and shows the very same items */ status: HouseStatus; /** module cards that stand above the list: given here, they step aside while a search is typed, so that nothing stands above its results */ before?: JSX.Element | null; /** the appliances drawn by their module (the feeder, the kettle): they stand first in «Приборы», and in the page's arrangement with the tiles */ appliances?: LayItem[]; /** every device of the house: what the search and «Внимание» look through */ all: HomeDevice[]; /** the devices the list shows */ devices: HomeDevice[]; verdict: (d: HomeDevice) => ListVerdict; look: (d: HomeDevice) => Look | undefined; toggle: (d: HomeDevice) => void; roomName: (id: string) => string; rooms: Room[]; filter: string | null; onFilter: (f: string | null) => void }) {
  // IA-1 / F12 of the audit: many devices need an entrance «what is wrong now» and a search box
  const [q, setQ] = useState(''), lay = useLayout();
  // UX-12 of the audit of 17.11.2026: the count is Home's («Нужно внимание: N»), and its items stand first; below them, under their own title, every
  // device that does not answer or whose sensor went off — a quiet thermometer or a TV at the wall is still found here, but it is not counted
  // (motion is not trouble by itself; an open door or window is listed — the «открыто» tile of a house without an alarm leads here — but not counted)
  const attention = (x: HomeDevice) => resting(x) ? false : (!x.primary.available && !x.deviceAlive) /* DM2-03: one silent reading of a device that answers */ || (['leak', 'alarm', 'opening'].includes(x.kind) && x.primary.state === 'on') || (x.kind === 'alarm_panel' && x.primary.state === 'triggered');
  const needs = status.items, query = q.trim().toLowerCase(), wide = !!query || filter === 'attention';
  // «Найти устройство…» finds any device of the house — a lamp, the robot, a leak sensor — not only what the list shows; what it finds opens its own sheet
  const shown = (wide ? all : devices).filter(x => (filter !== 'attention' || attention(x)) && (!query || `${look(x)?.name ?? x.name} ${x.name} ${roomName(x.roomId)} ${t(`kind.${x.kind}` as Key)} ${searchMake(x)}`.toLowerCase().includes(query)));
  // the list's groups (LIST_GROUPS), then — found by the search or «Внимание» only — the sensors, plugs and meters by what they are
  const titles: Record<ListGroup, string> = { lights: t('section.lights'), climate: t('section.climate'), appliances: t('devices.group.appliances'), cameras: t('section.camera'), media: t('devices.group.media'), access: t('devices.group.access') };
  const extra: Array<[string, Kind[], string]> = [['security', ['leak', 'alarm', 'opening', 'motion', 'alarm_panel'], t('overview.leaks') + ' · ' + t('kind.alarm_panel')], ['air', ['environment', 'measurement'], t('overview.air')], ['relays', ['socket', 'switch'], t('devices.group.relays')], ['energy', ['energy'], t('section.energy')], ['weather', ['weather', 'person'], t('section.weather')]];
  const groupOf = (d: HomeDevice) => { const v = verdict(d); return v.shown ? v.group! : extra.find(([, kinds]) => kinds.includes(d.kind))?.[0] ?? 'relays'; };
  const order: Array<[string, string]> = [...LIST_GROUPS.map(g => [g.id, titles[g.id]] as [string, string]), ...extra.map(([id, , title]) => [id, title] as [string, string])];
  const modulesHere = !wide && appliances?.length ? appliances : [];
  const rendered = order.filter(([id]) => shown.some(d => groupOf(d) === id) || (id === 'appliances' && modulesHere.length > 0)), above = query ? null : before ?? null;
  if (!devices.length && !modulesHere.length && !all.length) return <>{before}<Empty go={go} t={t} admin={admin} /></>;
  const bar = <div className="hm-toolbar at-sys-bar"><label className="at-search-wrap"><span className="at-vh">{t('systems.search')}</span><input type="search" className="at-search" placeholder={t('systems.search')} value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} /></label><button type="button" className={`hm-pill at-sys-attn ${filter === 'attention' ? 'is-active' : ''} ${needs.length ? (status.tone === 'danger' ? 'is-danger' : 'is-warn') : ''}`} aria-pressed={filter === 'attention'} onClick={() => onFilter(filter === 'attention' ? null : 'attention')}>{t('systems.attention')}{needs.length ? ` · ${needs.length}` : ''}</button></div>;
  const attn = filter === 'attention' && !query, strip = attn && needs.length > 0 ? <HouseStatusStrip status={status} go={go} t={t} className="at-attn-strip" /> : null;
  if (!rendered.length) return <>{above}<div className="hm-systems">{bar}{strip}{strip ? null : <p className="hm-muted at-empty">{attn ? t('systems.allFine') : query ? t('systems.nothing') : t('ui.nodevices')}</p>}</div></>;
  // H3 of the audit: inside a group the tiles go room by room, named without the room and the model
  const roomOrder = [...rooms.map(r => r.id), NO_ROOM], byRoom = (list: HomeDevice[]) => [...new Set(list.map(d => d.roomId))].sort((a, b) => (roomOrder.indexOf(a) + 1 || 999) - (roomOrder.indexOf(b) + 1 || 999)).map(roomId => ({ roomId, room: roomName(roomId), list: list.filter(d => d.roomId === roomId) }));
  const nameIn = (d: HomeDevice, room: string) => plainLamp(inRoomName({ ...d, name: look(d)?.name ?? d.name }, room), room, t);
  // «Расставить» (owner, 23.11.2026): the list as it stands is a page of cards — arranged, its tiles are one grid, each saying its room; a search and
  // «Внимание» always show their own plain results. The appliances' module cards are cards of the same grid.
  const row = wide ? null : pageRow('systems', shown.length + cards.length + modulesHere.length > 0, admin, lay, go, t);
  // G04: «Внимание» counts and draws devices, not their entities
  const flatShown = attn ? rendered.flatMap(([id]) => byRoom(shown.filter(d => groupOf(d) === id)).flatMap(p => p.list)) : [];
  const head = <>{bar}{strip}{attn && shown.length > 0 && <h2 className="at-attn-more">{t('systems.attentionMore', { n: byHaDevice(flatShown).length })}</h2>}</>;
  const groupsOf = (mark?: (it: LayItem) => JSX.Element) => rendered.map(([id, title]) => { const list = shown.filter(d => groupOf(d) === id); const parts = byRoom(list); return <Block title={title}><div className={id === 'appliances' && parts.length <= 1 ? 'ah-grid at-appliances' /* the cards and the plain tiles share one grid: the robot stands beside the feeder, not on a row of its own (critique 19.11.2026) */ : 'at-group-body'}>{id === 'appliances' && modulesHere.length > 0 && <div className="ah-grid at-module-row">{modulesHere.map(it => mark ? mark(it) : it.node)}</div>}{list.length === 0 ? null : parts.length > 1 ? /* the rooms of a group stand side by side like the rooms of «Свет» (the same grid), not one room per row with most of the row empty */ <div className="at-sys-rooms">{parts.map(p => <div className={`at-sys-room span-${Math.min(p.list.length, 3)}`}><h3>{p.room}</h3><Tiles mark={mark} devices={p.list} section="systems" runner={runner} toggle={toggle} go={go} t={t} lang={lang} nameOf={d => nameIn(d, p.room)} look={look} /></div>)}</div> : <Tiles mark={mark} devices={list} section="systems" runner={runner} toggle={toggle} go={go} t={t} lang={lang} nameOf={d => nameIn(d, roomName(d.roomId))} roomOf={d => canToggle(d) ? roomName(d.roomId) : undefined as unknown as string} look={look} />}</div></Block>; });
  // owner, 13.12.2026 («ты считаешь удобно так?»): «Внимание» was a narrow column of groups with one or two tiles each and most of the screen empty —
  // now one grid across the whole width, in the groups' order, each tile saying its room
  if (attn) { const groups = byHaDevice(flatShown);
    const named = (d: HomeDevice) => { const room = roomName(d.roomId), n = nameIn(d, room); return d.roomId === NO_ROOM || n === room || n.includes(room) ? n : `${n} · ${room}`; };
    const singles = tileItems({ devices: groups.filter(g => g.length === 1).map(g => g[0]), section: 'systems', runner, toggle, go, t, lang, nameOf: named, look } as TilesProps);
    let one = 0;
    return <>{above}<div className="hm-systems">{head}<div className="at-group-body at-attn-grid"><Cascade className="ah-grid hm-light-grid">{groups.map(g => g.length === 1 ? singles[one++].node : <AttnDevice key={g[0].haDeviceId!} parts={g} title={deviceName(g[0].haDeviceId!) || g[0].name} room={roomName(g[0].roomId)} open={d => go({ section: 'systems', device: d.key })} t={t} lang={lang} />)}</Cascade></div></div></>; }
  if (wide) return <>{above}<div className="hm-systems">{head}{groupsOf()}</div></>;
  const items = [...rendered.flatMap(([id]) => [...(id === 'appliances' ? modulesHere : []), ...tileItems({ devices: byRoom(shown.filter(d => groupOf(d) === id)).flatMap(p => p.list), section: 'systems', runner, toggle, go, t, lang, nameOf: d => { const room = roomName(d.roomId), n = nameIn(d, room); return d.roomId === NO_ROOM || n === room || n.includes(room) ? n : `${n} · ${room}`; }, roomOf: d => roomName(d.roomId), look })]), ...cards];
  return <>{above}<div className="hm-systems">{head}
    <LayoutGrid scope={pageScope('systems')} className="ah-grid ah-face at-page-arranged" items={items} tail={row}
      fallback={mark => <>{groupsOf(mark)}{cards.length > 0 && <div className="ah-grid ah-face at-page-cards">{cards.map(mark)}</div>}{row}</>} /></div></>;
}
/** «Безопасность» of a house with no alarm of its own (no Alarmo, no office areas): its own alarm panels, doors and windows, water, smoke and
 * gas, motion and locks as the tiles «Устройства» draws them, with their real states; each opens its sheet, the alarm panel's with the sheet's
 * own questions. */
function SecurityDevices({ devices, runner, toggle, go, t, lang, roomName, rooms, after }: Common & { devices: HomeDevice[]; toggle: (d: HomeDevice) => void; roomName: (id: string) => string; rooms: Room[]; after?: JSX.Element | null }) {
  const groups: Array<[string, (d: HomeDevice) => boolean]> = [[t('kind.alarm_panel'), d => d.kind === 'alarm_panel'], [t('overview.openings'), d => d.kind === 'opening'], [t('sec.group.water' as Key), d => d.kind === 'leak' || d.kind === 'valve'], [t('sec.group.fire' as Key), d => d.kind === 'alarm'], [t('sec.group.motion' as Key), d => d.kind === 'motion'], [t('kind.lock'), d => d.kind === 'lock']];
  const roomOrder = [...rooms.map(r => r.id), NO_ROOM], sorted = [...devices].sort((a, b) => (roomOrder.indexOf(a.roomId) + 1 || 999) - (roomOrder.indexOf(b.roomId) + 1 || 999));
  return <div className="hm-systems at-sec-devices">{after}{groups.map(([title, has]) => { const list = sorted.filter(has); return list.length ? <Block title={title}><Tiles devices={list} section="security" runner={runner} toggle={toggle} go={go} t={t} lang={lang} nameOf={d => inRoomName(d, roomName(d.roomId))} roomOf={d => roomName(d.roomId)} /></Block> : null; })}</div>;
}
/** The way from «Безопасность» to the cameras: how many there are and whether they answer; the «Камеры» panel, or the one camera's own sheet. */
function CamerasLink({ views: all, t, onOpen, host }: { views: CamView[]; t: ReturnType<typeof translator>; onOpen: () => void; host: Host }) {
  const views = useStillProbe(useShown(all, true), host); // a camera with no picture is not «на связи» here either: one truth with its tile (critique 19.11.2026)
  if (!views.length) return null;
  // SC-28 (audit 06.12.2026): «Все камеры на связи» only for cameras whose picture was checked; before that the count alone
  const online = views.filter(v => v.online).length, unsure = online === views.length && views.some(v => v.online && !v.checked), sub = [t('cams.count', { n: views.length }), unsure ? '' : online === views.length ? t('cams.allOnline') : t('cams.someOnline', { n: online, all: views.length })].filter(Boolean).join(' · ');
  return <button type="button" className={`hm-card at-sec-cams ${online < views.length ? 'is-warn' : ''}`} onClick={onOpen}><span className="ah-glyph at-sec-cams-glyph"><Icon name="video" size={24} /></span><span className="at-sec-cams-text"><strong>{t('cams.title')}</strong><small>{sub}</small></span><Icon name="next" size={20} /></button>;
}
/** N5 of the audit: an empty section tells the admin where to add devices. */
function Empty({ go, t, admin }: { go: Nav; t: ReturnType<typeof translator>; admin?: boolean }) {
  return <p className="hm-muted at-empty">{t('ui.nodevices')}{admin && <button type="button" className="hm-pill" onClick={() => go({ section: 'setup', filter: 'devices' })}>{t('setup.title')}</button>}</p>;
}
