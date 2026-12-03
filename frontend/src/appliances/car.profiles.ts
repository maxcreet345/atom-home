/* The car family (types.ts): an electric car through the «Teslemetry» integration — Tesla Model Y first. Reference: the Tesla app (what it shows
 * and in which order) drawn in the panel's look; the owner's mock of 01.12.2026 is the contract for the tile and the «Машина» page.
 * Pure: the profile, the reader the tile and the page draw, the tile's line. Never calls a service.
 *
 * One role per entity the integration gives the car: the reader reads every one, so a field left unbound is a function the card does not have,
 * never a guess. Teslemetry keeps a car in one of two modes and may change it by itself after a restart: POLLING (92 entities: 90 on the car's
 * own device, the two command-quota sensors with the account) and STREAMING (Fleet Telemetry: 94 enabled ones, most of the same and some in
 * another shape). One profile binds either. The same fact under another name is the same field (the range is `…_battery_range` or
 * `…_rated_range`); the same fact in another shape is a second optional field, and the reader takes it from whichever is there (the cabin being
 * warmed: the old yes/no sensor or the «HVAC power state» list). A card bound in one mode keeps reading in the other: `carBindings` finds the
 * other shape on the car's own device — readings only, a command never goes anywhere but where the installer bound it.
 * Most of the entities are `diagnostic` in Home Assistant, and the catalog offers a diagnostic entity only to a field that
 * stands `as: 'parameter'` — so every field but the main one is a parameter (none is a `metric`: the car's power must not count in «Энергия»).
 * The home charger's relay is ANOTHER device (a metering channel in the panel board): five optional fields the installer picks. Its power is
 * «скорость зарядки» only while the car itself says it charges AND stands at home — the relay may feed something else while the car is away. */
import type { ApplianceFamily } from './types.ts';
import type { Profile, ProfileInstance, RoleSpec } from '../model/card-catalog.ts';
import type { Registry, StateRow } from '../model/registry.ts';
import type { Key, T } from '../i18n/index.ts';
import type { Lang } from '../ui/format.ts';
import { numberFormat, dateFormat, houseDate, zoneOption } from '../runtime/zone.ts';
// format.ts's `num`, without its imports: this file is read by the catalog (model/card-catalog.ts → appliances/profiles.ts), and format.ts leads back there
const LOCALE: Record<Lang, string> = { ru: 'ru-RU', ro: 'ro-RO', en: 'en-GB' };
// a minus is the typographic «−», as the panel's other temperatures write it (EC-12 of the audit of 02.12.2026: «на улице -7,5°» beside the weather's «−7°»)
export const carNum = (v: number | null | undefined, lang: Lang, digits = 0, fixed = false) => v === null || v === undefined || !Number.isFinite(v) ? '—' : numberFormat(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: fixed ? digits : 0 }).format(Number(v.toFixed(digits)) || 0).replace('-', '\u2212');

/** A field of the car itself. `fleeting`: the integration may take its entity away by itself (the other mode), which is no fault of the card. */
const own = (id: string, domain: string, key: string, extra: Partial<RoleSpec> = {}): RoleSpec => ({ id, labelKey: `cat.r.car.${id}`, domains: [domain], suffix: new RegExp(`_${key}$`), required: false, source: 'own', as: 'parameter', fleeting: true, ...extra });
export const CORNERS = ['Fl', 'Fr', 'Rl', 'Rr'] as const;
export type Corner = typeof CORNERS[number];
const WHEEL: Record<Corner, string> = { Fl: 'front_left', Fr: 'front_right', Rl: 'rear_left', Rr: 'rear_right' };
/** Teslemetry names the sides by who sits there (a left-hand-drive car: the driver's side is the left one) */
const SIDE: Record<Corner, string> = { Fl: 'front_driver', Fr: 'front_passenger', Rl: 'rear_driver', Rr: 'rear_passenger' };
export const SEATS = ['Fl', 'Fr', 'Rl', 'Rc', 'Rr'] as const;
export type Seat = typeof SEATS[number];
const SEAT: Record<Seat, string> = { Fl: 'front_left', Fr: 'front_right', Rl: 'rear_left', Rc: 'rear_center', Rr: 'rear_right' };
export const BUTTONS = ['wake', 'flash', 'honk', 'keyless', 'accOn', 'accOff', 'boombox', 'homelink'] as const;
export type CarButton = typeof BUTTONS[number];
const BUTTON: Record<CarButton, string> = { wake: 'wake', flash: 'flash_lights', honk: 'honk_horn', keyless: 'keyless_driving', accOn: 'enable_keep_accessory_power', accOff: 'disable_keep_accessory_power', boombox: 'play_fart', homelink: 'homelink' };
/** The Teslemetry entities of one car (2026: `sensor.<car>_battery_level` …). Suffixes are exact (`$`); where one ends another, the longer is
 * excluded — among them the streaming mode's own diagnostics a house may switch on (`…_axle_speed`, `…_dc_charging_power`). `(a|b)`: the same
 * fact as polling names it and as streaming does. */
const TESLA_ROLES: RoleSpec[] = [
  own('battery', 'sensor', 'battery_level', { required: true, as: 'primary', hintKey: 'cat.r.car.battery.hint', exclude: /_usable_battery_level$/ }),
  own('usable', 'sensor', 'usable_battery_level'),
  own('range', 'sensor', '(battery_range|rated_range)', { exclude: /_(ideal|estimate)_battery_range$/ }), own('rangeIdeal', 'sensor', 'ideal_battery_range'), own('rangeEst', 'sensor', 'estimate_battery_range'),
  own('status', 'binary_sensor', 'status'), own('location', 'device_tracker', 'location'), own('route', 'device_tracker', 'route'),
  own('lock', 'lock', 'lock', { exclude: /_charge_cable_lock$/ }), own('sentry', 'switch', 'sentry_mode'), own('sentryState', 'sensor', 'sentry_mode'), own('valet', 'switch', 'valet_mode'), own('guest', 'switch', 'guest_mode'),
  ...CORNERS.map(c => own(`door${c}`, 'binary_sensor', `${SIDE[c]}_door`)), ...CORNERS.map(c => own(`window${c}`, 'binary_sensor', `${SIDE[c]}_window`)),
  own('trunk', 'cover', 'trunk'), own('frunk', 'cover', 'frunk'), own('vent', 'cover', 'vent_windows'), own('port', 'cover', 'charge_port_door'),
  own('userPresent', 'binary_sensor', 'user_present'), own('seatOccupied', 'binary_sensor', 'driver_seat_occupied'), own('atHome', 'binary_sensor', 'located_at_home'), own('atWork', 'binary_sensor', 'located_at_work'),
  own('shift', 'sensor', 'shift_state'), own('speed', 'sensor', 'speed', { exclude: /_(axle|fan|set)_speed$/ }), own('power', 'sensor', 'power', { exclude: /_(charger|charging|instantaneous)_power$/ }),
  own('destination', 'sensor', 'destination'), own('arrival', 'sensor', 'time_to_arrival'), own('distance', 'sensor', 'distance_to_arrival'), own('socArrival', 'sensor', 'state_of_charge_at_arrival'), own('traffic', 'sensor', 'traffic_delay'),
  // climate
  own('climate', 'climate', 'climate'), own('overheat', 'climate', 'cabin_overheat_protection'), own('overheatActive', 'binary_sensor', 'cabin_overheat_protection_active'), own('hvacState', 'sensor', 'hvac_power_state'),
  own('inside', 'sensor', 'inside_temperature'), own('outside', 'sensor', 'outside_temperature'), own('driverTemp', 'sensor', '(driver_temperature_setting|left_temperature_request)'), own('passengerTemp', 'sensor', '(passenger_temperature_setting|right_temperature_request)'),
  own('defrost', 'switch', 'defrost'), own('rearDefrost', 'binary_sensor', 'rear_defroster'), own('precond', 'binary_sensor', 'preconditioning', { exclude: /_for_preconditioning$/ }), own('precondEnabled', 'binary_sensor', 'preconditioning_enabled'),
  ...SEATS.map(s => own(`seat${s}`, 'select', `seat_heater_${SEAT[s]}`)), own('wheel', 'select', 'steering_wheel_heater'),
  own('autoSeatL', 'switch', 'auto_seat_climate_left'), own('autoSeatR', 'switch', 'auto_seat_climate_right'), own('autoWheel', 'switch', 'auto_steering_wheel_heater'),
  // charging
  own('charging', 'sensor', 'charging'), own('charge', 'switch', 'charge'), own('cable', 'binary_sensor', 'charge_cable'), own('cableType', 'sensor', 'charge_cable'), own('cableLock', 'lock', 'charge_cable_lock'),
  own('chargerPower', 'sensor', 'charger_power'), own('chargerVoltage', 'sensor', 'charger_voltage'), own('chargerCurrent', 'sensor', 'charger_current'), own('chargeRate', 'sensor', 'charge_rate'), own('energyAdded', 'sensor', 'charge_energy_added'), own('energyLeft', 'sensor', 'energy_remaining'),
  own('timeToFull', 'sensor', 'time_to_full_charge'), own('limit', 'number', 'charge_limit'), own('amps', 'number', 'charge_current'),
  own('phases', 'binary_sensor', 'charger_has_multiple_phases'), own('fastType', 'sensor', 'fast_charger_type'), own('scheduled', 'binary_sensor', 'scheduled_charging_pending'), own('tripCharging', 'binary_sensor', '(trip_charging|supercharger_session_trip_planner)'), own('batteryHeater', 'binary_sensor', 'battery_heater'),
  // service
  ...CORNERS.map(c => own(`tire${c}`, 'sensor', `tire_pressure_${WHEEL[c]}`)), ...CORNERS.map(c => own(`tireWarn${c}`, 'binary_sensor', `tire_pressure_warning_${WHEEL[c]}`)),
  own('tireSoft', 'sensor', 'tire_pressure_soft_warnings'), own('tireHard', 'sensor', 'tire_pressure_hard_warnings'),
  own('odometer', 'sensor', 'odometer'), own('update', 'update', 'update'), own('dashcam', 'binary_sensor', 'dashcam'), own('media', 'media_player', 'media_player'), own('wifi', 'binary_sensor', 'wi_fi'), own('cellular', 'binary_sensor', 'cellular'),
  ...BUTTONS.map(b => own(b, 'button', BUTTON[b])),
  // Teslemetry keeps the command quota with the account — on the account's device, or on no device at all — named after the car: `kin` finds it
  // there, `claim` keeps its tile off the lists
  own('quota', 'sensor', 'command_quota_used', { source: 'prefer', kin: true, claim: true }), own('credits', 'sensor', 'command_credits', { source: 'prefer', kin: true, claim: true }),
];
/** The home charger's relay: another device, the installer's choice (`plug`: suggested only when it is named after the car). */
const relay = (id: string, domain: string, suffix: RegExp | undefined, extra: Partial<RoleSpec> = {}): RoleSpec => ({ id, labelKey: `cat.r.car.${id}`, hintKey: 'cat.r.car.relay.hint', domains: [domain], ...(suffix ? { suffix } : {}), required: false, as: 'parameter', plug: true, exclude: /_charger_(power|current|voltage)$/, ...extra });
export const RELAY_ROLES: RoleSpec[] = [
  relay('relayPower', 'sensor', /_power$/, { deviceClass: ['power'], units: ['W', 'kW'] }), relay('relayCurrent', 'sensor', /_current$/, { deviceClass: ['current'], units: ['A'] }),
  relay('relayVoltage', 'sensor', /_voltage$/, { deviceClass: ['voltage'], units: ['V'] }), relay('relayToday', 'sensor', /_energy_today$/, { deviceClass: ['energy'], units: ['kWh', 'Wh'] }),
  relay('relaySwitch', 'switch', undefined),
];
/** A Tesla through Teslemetry. Another model (3, S, X) is one more call with its own model codes: the fields are the integration's, the same for all. */
const tesla = (id: string, key: string, models: string[]): Profile => ({
  id, version: '1.0.0', category: 'car', brand: 'Tesla', titleKey: `cat.p.${key}`, descKey: `cat.p.${key}.desc`, models, integration: { platform: 'teslemetry', name: 'Teslemetry' },
  terms: ['tesla', 'тесла', 'model y', 'electric car', 'ev', 'электромобиль', 'машина', 'авто', 'зарядка', 'mașină', 'mașină electrică', 'car', 'teslemetry'],
  renderer: 'appliance', card: 'car', kind: 'measurement', icon: 'car', kindKey: 'cat.kind.car', nameKey: 'cat.kind.carName', anchor: 'battery', places: ['home', 'room'], roles: [...TESLA_ROLES, ...RELAY_ROLES],
});
export const CAR_PROFILES: Profile[] = [tesla('tesla.model_y', 'teslaY', ['Model Y'])];

// ---------------------------------------------------------------- reading
const GONE = new Set(['unavailable', 'unknown', '', '<invalid>']);
const text = (s: StateRow | undefined): string | null => s && typeof s.state === 'string' && !GONE.has(s.state.trim().toLowerCase()) ? s.state : null;
const numOf = (v: unknown): number | null => { if (v === null || v === undefined || typeof v === 'boolean' || (typeof v === 'string' && GONE.has(v.trim().toLowerCase()))) return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const flag = (s: StateRow | undefined): boolean | null => s?.state === 'on' ? true : s?.state === 'off' ? false : null;
const msOf = (s: StateRow | undefined): number | null => { const v = text(s); if (v === null) return null; const x = Date.parse(v); return Number.isFinite(x) ? x : null; };
/** when the entity last told anything (a state read from an older dump may carry `last_changed` only) */
const told = (s: StateRow): number | null => { const x = Date.parse(s.last_updated ?? s.last_changed); return Number.isFinite(x) ? x : null; };
const unitOf = (s: StateRow | undefined) => typeof s?.attributes.unit_of_measurement === 'string' ? s.attributes.unit_of_measurement : null;
const list = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
export const CHARGING_STATES = ['starting', 'charging', 'stopped', 'complete', 'disconnected', 'no_power'] as const;
export type ChargingState = typeof CHARGING_STATES[number];
export type Link = 'online' | 'asleep' | 'offline';
export const SENTRY_STATES = ['off', 'idle', 'armed', 'aware', 'panic', 'quiet'] as const;
export type SentryState = typeof SENTRY_STATES[number];
export type Opened = 'open' | 'closed' | null;
/** a thing of the car that can stand open: the four doors, the four windows, both trunks, the charge port */
export type PartKey = `door${Corner}` | `window${Corner}` | 'trunk' | 'frunk' | 'port';
export const PARTS: PartKey[] = [...CORNERS.map(c => `door${c}` as const), ...CORNERS.map(c => `window${c}` as const), 'trunk', 'frunk', 'port'];
export type Picture = 'trunk' | 'door' | 'frunk' | 'charging' | 'closed';
export const PICTURES: Picture[] = ['closed', 'door', 'trunk', 'charging', 'frunk'];
/** what stands open and the picture does not show: a part, all four windows let down a little (`vent`), the cable (`cable`, `charging`) */
export type Tag = PartKey | 'vent' | 'cable' | 'charging';
export interface NumberSet { value: number | null; min: number; max: number; step: number; unit: string | null }
export interface Heater { role: string; value: string | null; options: string[]; /** 0 = off … the number of steps */ level: number; steps: number }
export interface CarRead {
  /** which fields the card has (bound and present in Home Assistant) */ has: (role: string) => boolean;
  link: Link; /** the last moment the car told anything (its main reading) */ seen: number | null;
  soc: number | null; usable: number | null; range: number | null; rangeIdeal: number | null; rangeEst: number | null; rangeUnit: string;
  limit: NumberSet; amps: NumberSet;
  charging: ChargingState | null; /** the car says energy flows or is about to */ isCharging: boolean; cable: boolean | null; cableType: string | null; cableLocked: boolean | null; port: Opened; /** the «charge» switch */ chargeOn: boolean | null;
  /** «скорость зарядки»: the home relay's while the car charges at home, else the car's own */ kw: number | null; kwSource: 'relay' | 'car' | null; carKw: number | null;
  volts: number | null; current: number | null; rate: number | null; rateUnit: string; added: number | null; /** kWh in the battery now */ energyLeft: number | null; /** the moment the limit is reached */ fullAt: number | null;
  phases: boolean | null; fastType: string | null; scheduled: boolean | null; tripCharging: boolean | null; batteryHeater: boolean | null;
  relay: { bound: boolean; watts: number | null; amps: number | null; volts: number | null; today: number | null; on: boolean | null };
  locked: boolean | null; sentry: boolean | null; /** what the guard does, where the car tells more than on and off */ sentryState: SentryState | null; valet: boolean | null; guest: boolean | null; parts: Array<{ key: PartKey; open: boolean | null }>; vent: Opened; trunk: Opened; frunk: Opened;
  /** the trunk and the frunk as their covers allow: Tesla's front trunk opens from afar and closes by hand only */ canClose: { trunk: boolean; frunk: boolean; vent: boolean; port: boolean };
  /** what is open, the charge port apart (a port open at a charger is no warning) */ open: Tag[]; picture: Picture; tags: Tag[];
  place: { kind: 'home' | 'away' | 'zone' | 'work'; zone: string | null } | null; placeAt: number | null;
  /** somebody is in the car — as the car says it (`car`), or only that the driver's seat is taken (`seat`: streaming tells no more) */ userPresent: boolean | null; userBy: 'car' | 'seat' | null;
  shift: 'p' | 'd' | 'r' | 'n' | null; driving: boolean; speed: number | null; speedUnit: string; power: number | null;
  destination: string | null; /** the zone the route ends in, when Home Assistant knows it as one */ routePlace: { kind: 'home' | 'zone'; zone: string | null } | null; arriveAt: number | null; distance: number | null; distanceUnit: string; socArrival: number | null; traffic: number | null; hasRoute: boolean;
  climate: { on: boolean | null; target: number | null; min: number; max: number; step: number; preset: string | null; presets: string[]; onMode: string } ;
  inside: number | null; outside: number | null; driverTemp: number | null; passengerTemp: number | null;
  defrost: boolean | null; rearDefrost: boolean | null; precond: boolean | null; precondEnabled: boolean | null;
  seats: Array<Heater & { seat: Seat }>; wheel: Heater | null; autoSeatL: boolean | null; autoSeatR: boolean | null; autoWheel: boolean | null;
  overheat: { mode: string | null; modes: string[]; target: number | null; min: number; max: number; step: number; active: boolean | null };
  tires: Array<{ corner: Corner; pressure: number | null; warn: boolean | null }>; tireUnit: string; /** the car warns of a tyre: a wheel's own sensor, or one of the two counters */ tireWarn: boolean;
  /** the counters' warning, which names no wheel: `hard` is the stronger one */ tireAlert: 'soft' | 'hard' | null; /** the car tells of warnings at all (else «in order» is not said) */ tireKnown: boolean;
  odometer: number | null; odometerUnit: string; software: { installed: string | null; latest: string | null; available: boolean; installing: boolean; percent: number | null }; dashcam: boolean | null; wifi: boolean | null; cellular: boolean | null;
  media: { state: string | null; title: string | null; artist: string | null; volume: number | null; features: number };
  /** the buttons the car has and that answer now */ buttons: Record<CarButton, boolean>; quota: number | null; credits: number | null;
  /** one semantic colour at a time: the guard's alarm (EC-03), a warning (not locked, something open, the tyres' urgent warning — EC-04), else «on» (charging, the climate), else none; nothing while there is no link */ tone: 'danger' | 'warn' | 'on' | 'none';
}
const numberSet = (s: StateRow | undefined, d: { min: number; max: number; step: number }): NumberSet => { const a = s?.attributes ?? {}; return { value: numOf(s?.state), min: numOf(a.min) ?? d.min, max: numOf(a.max) ?? d.max, step: numOf(a.step) ?? d.step, unit: unitOf(s) }; };
const heater = (role: string, s: StateRow | undefined): Heater => { const options = list(s?.attributes.options), value = text(s), steps = Math.max(0, options.filter(o => o !== 'off').length); return { role, value, options, level: value && value !== 'off' ? Math.max(0, options.filter(o => o !== 'off').indexOf(value) + 1) : 0, steps }; };
const coverOf = (s: StateRow | undefined): Opened => { const v = text(s); return v === 'open' || v === 'opening' ? 'open' : v === 'closed' || v === 'closing' ? 'closed' : null; };
/** HA's cover features: 1 open, 2 close */
const closes = (s: StateRow | undefined) => (Number(s?.attributes.supported_features) & 2) === 2;
/** the relay's power above which it is the car that draws it (its own idle and a standby charger read a few watts) */
export const RELAY_FLOWS_W = 50;
/** Which picture of the car to show, of the ones the house has, and what is open that this picture does not show: the trunk open → the trunk's;
 * else the driver's door → the door's; else the front trunk's when the house has one; else a cable or charging → the charging one; else closed.
 * A picture the house has not got gives way to the next one that fits, at last to the closed car, and what it would have shown becomes a tag. */
export function depict(r: Pick<CarRead, 'link' | 'open' | 'isCharging' | 'cable' | 'port'>, have: ReadonlySet<Picture>): { picture: Picture; tags: Tag[] } {
  const plug = r.isCharging || r.cable === true, is = (x: Tag) => r.open.includes(x);
  const wanted: Picture[] = [...(is('trunk') ? ['trunk' as const] : []), ...(is('doorFl') ? ['door' as const] : []), ...(is('frunk') ? ['frunk' as const] : []), ...(plug ? ['charging' as const] : [])];
  const picture: Picture = wanted.find(x => have.has(x)) ?? 'closed';
  const shown: Tag | null = picture === 'trunk' ? 'trunk' : picture === 'door' ? 'doorFl' : picture === 'frunk' ? 'frunk' : null;
  const tags: Tag[] = r.link === 'offline' ? [] : [...r.open.filter(x => x !== shown), ...(picture !== 'charging' && plug ? [r.isCharging ? 'charging' as const : 'cable' as const] : !plug && r.port === 'open' ? ['port' as const] : [])];
  return { picture, tags };
}
/** The car's own pictures by state, kept with the card (`instance.photos`: closed, door, trunk, charging, frunk): each a whole path of this
 * house (`/atom_home_photos/<file>`). Whole, because the integration keeps a photo that the settings name from being deleted by looking for its
 * URL in them (config_state.references_url): a bare file name would not be found. Another site's address is not a picture of the house. */
export function carPhotos(inst: ProfileInstance): Partial<Record<Picture, string>> {
  const raw = (inst as unknown as { photos?: unknown }).photos, out: Partial<Record<Picture, string>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of PICTURES) { const v = (raw as Record<string, unknown>)[k]; if (typeof v !== 'string' || !v.trim() || v.length > 300) continue;
    const x = v.trim(); if (/^\/(?!\/)[^"'<>\\]*$/.test(x)) out[k] = x; }
  return out;
}
/** The same fact in the other mode's shape: what polling tells with a yes/no sensor of its own, streaming tells with a list or a counter. */
const TWINS: Record<string, string[]> = { precond: ['hvacState'], overheatActive: ['hvacState'], hvacState: ['precond', 'overheatActive'], userPresent: ['seatOccupied'], seatOccupied: ['userPresent'],
  tireSoft: CORNERS.map(c => `tireWarn${c}`), tireHard: CORNERS.map(c => `tireWarn${c}`), ...Object.fromEntries(CORNERS.map(c => [`tireWarn${c}`, ['tireSoft', 'tireHard']])) };
/** only a reading is ever found by the card itself */
const READ_ONLY = new Set(['sensor', 'binary_sensor']);
/** The bindings the card reads by. They are the stored ones — until the integration changes its mode and takes some entities away: a field whose
 * entity is gone from Home Assistant then reads the same fact where the car's own HA device has it now, under the other mode's name
 * (`…_battery_range` → `…_rated_range`) or in its other shape (the four tyre warnings → the two counters), when exactly one entity fits.
 * Readings only (sensors and yes/no sensors): a control is never found this way. A field that was left empty and lost nothing stays empty; a
 * field whose entity is gone and has no other shape is dropped. Nothing gone: the stored bindings themselves. */
export function carBindings(reg: Registry, stored: Record<string, string>): Record<string, string> {
  const rows = new Map<string, Registry['entities'][number]>(); for (const e of reg.entities) if (!e.disabled_by) rows.set(e.entity_id, e);
  const gone = TESLA_ROLES.filter(r => stored[r.id] && !rows.has(stored[r.id]));
  if (!gone.length) return stored;
  const out = { ...stored }; for (const r of gone) delete out[r.id];
  // the car's own HA device: the main field's, or (that one gone too) the one most of the fields still stand on
  const count = new Map<string, number>(); for (const r of TESLA_ROLES) { const d = r.source === 'own' && out[r.id] ? rows.get(out[r.id])?.device_id : null; if (d) count.set(d, (count.get(d) ?? 0) + 1); }
  const device = rows.get(stored.battery ?? '')?.device_id ?? [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!device) return out;
  const want = new Set<string>(); for (const r of gone) { want.add(r.id); for (const x of TWINS[r.id] ?? []) if (!stored[x]) want.add(x); }
  const taken = new Set(Object.values(out)), mine = [...rows.values()].filter(e => e.device_id === device && !!reg.states[e.entity_id]);
  for (const r of TESLA_ROLES) {
    if (!want.has(r.id) || r.source !== 'own' || !r.suffix || !r.domains.every(d => READ_ONLY.has(d))) continue;
    const fit = mine.filter(e => r.domains.includes(e.entity_id.slice(0, e.entity_id.indexOf('.'))) && r.suffix!.test(e.entity_id) && !r.exclude?.test(e.entity_id) && !taken.has(e.entity_id));
    if (fit.length === 1) { out[r.id] = fit[0].entity_id; taken.add(fit[0].entity_id); }
  }
  return out;
}
/** A counter of warnings (`…_tire_pressure_soft_warnings`): «unknown», nothing or 0 is no warning; a count above 0 or any other word is one;
 * silent («unavailable») it tells nothing. */
const warned = (s: StateRow | undefined): boolean | null => {
  if (!s || typeof s.state !== 'string') return null; const v = s.state.trim().toLowerCase();
  if (v === 'unavailable') return null; if (v === '' || v === 'unknown' || v === 'none' || v === '<invalid>') return false;
  const x = Number(v); return Number.isFinite(x) ? x > 0 : true;
};
/** Everything the tile and the page say about one car. `houseOnline`: the panel reaches Home Assistant (`host.online`). */
export const readCar = (reg: Registry, bindings: Record<string, string>, now = Date.now(), houseOnline = true): CarRead => readCarBound(reg, carBindings(reg, bindings), now, houseOnline);
/** The same by bindings that are already `carBindings`' (the page keeps them: its history and its journal read the same entities). */
export function readCarBound(reg: Registry, bindings: Record<string, string>, now = Date.now(), houseOnline = true): CarRead {
  const known = new Set(reg.entities.filter(e => !e.disabled_by).map(e => e.entity_id));
  const idOf = (role: string): string | undefined => bindings[role];
  const st = (role: string): StateRow | undefined => { const id = idOf(role); return id ? reg.states[id] : undefined; };
  const has = (role: string) => { const id = idOf(role); return !!id && known.has(id) && !!reg.states[id]; };
  const n = (role: string) => numOf(st(role)?.state), f = (role: string) => flag(st(role)), unit = (role: string, d: string) => unitOf(st(role)) ?? d;
  const anchor = st('battery'), status = st('status');
  // the car's link: its «status» says it is awake (on) or asleep (off); when that is silent too — or the house is — there is no link
  const link: Link = !houseOnline || (text(anchor) === null && text(status) === null) || status?.state === 'unavailable' ? 'offline' : status?.state === 'off' ? 'asleep' : 'online';
  const seenAt = [anchor, status, st('location')].map(s => s ? told(s) ?? NaN : NaN).filter(Number.isFinite), seen = seenAt.length ? Math.max(...seenAt) : null;
  // charging
  const chargingRaw = text(st('charging')), charging = (CHARGING_STATES as readonly string[]).includes(chargingRaw ?? '') ? chargingRaw as ChargingState : null;
  const isCharging = link !== 'offline' && (charging === 'charging' || charging === 'starting');
  const cableFlag = f('cable'), cable = cableFlag ?? (charging === null ? null : charging !== 'disconnected');
  const kwOf = (role: string) => { const v = n(role); return v === null ? null : /^w$/i.test(unit(role, 'kW')) ? v / 1000 : v; };
  const carKw = kwOf('chargerPower');
  // where it stands is the tracker's word (Home Assistant's own zones). The car's «at home» and «at work» are the places saved in the car itself,
  // which may be none: they only fill what the tracker leaves open — «work» while it says «not home», both while it says nothing
  const loc = text(st('location')), atHome = f('atHome'), atWork = f('atWork');
  const place: CarRead['place'] = loc !== null && loc !== 'not_home' ? { kind: loc === 'home' ? 'home' : 'zone', zone: loc === 'home' ? null : loc }
    : atWork === true ? { kind: 'work', zone: null } : loc === null && atHome === true ? { kind: 'home', zone: null } : loc === null ? null : { kind: 'away', zone: null };
  const relayKw = kwOf('relayPower'), relayW = relayKw === null ? null : relayKw * 1000, todayRaw = n('relayToday');
  const relay = { bound: ['relayPower', 'relayCurrent', 'relayVoltage', 'relayToday', 'relaySwitch'].some(has), watts: relayW, amps: n('relayCurrent'), volts: n('relayVoltage'), today: todayRaw === null ? null : /^wh$/i.test(unit('relayToday', 'kWh')) ? todayRaw / 1000 : todayRaw, on: f('relaySwitch') };
  const viaRelay = isCharging && place?.kind === 'home' && relayW !== null && relayW > RELAY_FLOWS_W;
  const fullRaw = msOf(st('timeToFull')), fullAt = isCharging && fullRaw !== null && fullRaw > now ? fullRaw : null;
  // what is open
  const locked = (v => v === 'locked' ? true : v === 'unlocked' ? false : null)(text(st('lock')));
  const trunk = coverOf(st('trunk')), frunk = coverOf(st('frunk')), vent = coverOf(st('vent')), port = coverOf(st('port'));
  const parts: CarRead['parts'] = PARTS.filter(has).map(key => ({ key, open: key === 'trunk' ? trunk === null ? null : trunk === 'open' : key === 'frunk' ? frunk === null ? null : frunk === 'open' : key === 'port' ? port === null ? null : port === 'open' : f(key) }));
  const isOpen = (key: PartKey) => parts.find(p => p.key === key)?.open === true;
  const windows = CORNERS.map(c => `window${c}` as const).filter(isOpen), doors = CORNERS.map(c => `door${c}` as const).filter(isOpen);
  // all four windows let down by «Приоткрыть окна» are one thing to say; a single open window is named
  const glass: Tag[] = vent === 'open' && (windows.length === 0 || windows.length === 4) ? ['vent'] : windows;
  const open: Tag[] = link === 'offline' ? [] : [...doors, ...(trunk === 'open' ? ['trunk' as const] : []), ...(frunk === 'open' ? ['frunk' as const] : []), ...glass];
  const { picture, tags } = depict({ link, open, isCharging, cable, port }, new Set<Picture>(['closed', 'door', 'trunk', 'charging']));
  // driving
  const shiftRaw = text(st('shift'))?.toLowerCase() ?? null, shift = shiftRaw === 'p' || shiftRaw === 'd' || shiftRaw === 'r' || shiftRaw === 'n' ? shiftRaw : null;
  const driving = link === 'online' && shift !== null && shift !== 'p';
  const lastDestination = (v => v && v.trim() ? v.trim() : null)(text(st('destination'))), arriveRaw = msOf(st('arrival')), arriveAt = arriveRaw !== null && arriveRaw > now - 60_000 ? arriveRaw : null;
  const distance = n('distance'), socArrival = n('socArrival'), trafficRaw = n('traffic'), routeRaw = text(st('route'));
  // the destination sensor keeps the last place typed into the navigator: it is a route only while the car counts the way to it
  const hasRoute = arriveAt !== null || distance !== null || socArrival !== null, destination = hasRoute ? lastDestination : null;
  // climate
  const cl = st('climate'), ca = cl?.attributes ?? {}, clState = text(cl), modes = list(ca.hvac_modes);
  const oh = st('overheat'), oa = oh?.attributes ?? {};
  const climateOn = clState === null ? null : clState !== 'off';
  const media = st('media'), ma = media?.attributes ?? {};
  const up = st('update'), ua = up?.attributes ?? {};
  const tires = CORNERS.filter(c => has(`tire${c}`) || has(`tireWarn${c}`)).map(c => ({ corner: c, pressure: n(`tire${c}`), warn: f(`tireWarn${c}`) }));
  const soft = warned(st('tireSoft')), hard = warned(st('tireHard')), tireAlert = link === 'offline' ? null : hard ? 'hard' as const : soft ? 'soft' as const : null;
  // the cabin's machine by the old yes/no sensors, else by the «HVAC power state» list (off, on, precondition, overheat_protection)
  const hvac = text(st('hvacState')), byCar = f('userPresent'), bySeat = f('seatOccupied');
  const sentryRaw = text(st('sentryState')), sentryState = (SENTRY_STATES as readonly string[]).includes(sentryRaw ?? '') ? sentryRaw as SentryState : null;
  const leftRaw = n('energyLeft');
  const buttons = Object.fromEntries(BUTTONS.map(b => [b, has(b) && st(b)?.state !== 'unavailable'])) as Record<CarButton, boolean>;
  const str = (v: unknown) => typeof v === 'string' && v.trim() && !GONE.has(v.trim().toLowerCase()) ? v.trim() : null;
  return {
    has, link, seen,
    soc: n('battery'), usable: n('usable'), range: n('range'), rangeIdeal: n('rangeIdeal'), rangeEst: n('rangeEst'), rangeUnit: unit('range', 'km'),
    limit: numberSet(st('limit'), { min: 50, max: 100, step: 1 }), amps: numberSet(st('amps'), { min: 0, max: 32, step: 1 }),
    charging, isCharging, cable, cableType: text(st('cableType')), cableLocked: (v => v === 'locked' ? true : v === 'unlocked' ? false : null)(text(st('cableLock'))), port, chargeOn: f('charge'),
    kw: viaRelay ? relayW! / 1000 : isCharging ? carKw : null, kwSource: viaRelay ? 'relay' : isCharging && carKw !== null ? 'car' : null, carKw,
    volts: n('chargerVoltage'), current: n('chargerCurrent'), rate: n('chargeRate'), rateUnit: unit('chargeRate', 'km/h'), added: n('energyAdded'), energyLeft: leftRaw === null ? null : /^wh$/i.test(unit('energyLeft', 'kWh')) ? leftRaw / 1000 : leftRaw, fullAt,
    phases: f('phases'), fastType: text(st('fastType')), scheduled: f('scheduled'), tripCharging: f('tripCharging'), batteryHeater: f('batteryHeater'), relay,
    locked, sentry: f('sentry') ?? (sentryState === null ? null : sentryState !== 'off'), sentryState, valet: f('valet'), guest: f('guest'), parts, vent, trunk, frunk, canClose: { trunk: closes(st('trunk')), frunk: closes(st('frunk')), vent: closes(st('vent')), port: closes(st('port')) },
    open, picture, tags, place, placeAt: (s => s && text(s) !== null ? told(s) : null)(st('location')), userPresent: byCar ?? bySeat, userBy: byCar !== null ? 'car' : bySeat !== null ? 'seat' : null,
    shift, driving, speed: n('speed'), speedUnit: unit('speed', 'km/h'), power: kwOf('power'),
    destination, routePlace: (v => v === null ? null : v === 'home' ? { kind: 'home' as const, zone: null } : v === 'not_home' ? null : { kind: 'zone' as const, zone: v })(hasRoute ? routeRaw : null), arriveAt, distance, distanceUnit: unit('distance', 'km'), socArrival, traffic: hasRoute ? trafficRaw : null, hasRoute,
    climate: { on: climateOn, target: numOf(ca.temperature), min: numOf(ca.min_temp) ?? 15, max: numOf(ca.max_temp) ?? 28, step: numOf(ca.target_temp_step) ?? 0.5, preset: str(ca.preset_mode), presets: list(ca.preset_modes), onMode: modes.find(m => m !== 'off') ?? 'heat_cool' },
    inside: n('inside') ?? numOf(ca.current_temperature), outside: n('outside'), driverTemp: n('driverTemp'), passengerTemp: n('passengerTemp'),
    defrost: f('defrost'), rearDefrost: f('rearDefrost'), precond: f('precond') ?? (hvac === null ? null : hvac === 'precondition'), precondEnabled: f('precondEnabled'),
    seats: SEATS.filter(s => has(`seat${s}`)).map(s => ({ seat: s, ...heater(`seat${s}`, st(`seat${s}`)) })), wheel: has('wheel') ? heater('wheel', st('wheel')) : null,
    autoSeatL: f('autoSeatL'), autoSeatR: f('autoSeatR'), autoWheel: f('autoWheel'),
    overheat: { mode: text(oh), modes: list(oa.hvac_modes), target: numOf(oa.temperature), min: numOf(oa.min_temp) ?? 30, max: numOf(oa.max_temp) ?? 40, step: numOf(oa.target_temp_step) ?? 5, active: f('overheatActive') ?? (hvac === null ? null : hvac === 'overheat_protection') },
    tires, tireUnit: CORNERS.map(c => unitOf(st(`tire${c}`))).find(Boolean) ?? 'bar', tireWarn: tires.some(x => x.warn === true) || tireAlert !== null, tireAlert,
    tireKnown: (tires.length > 0 && tires.every(x => x.warn !== null)) || (link !== 'offline' && (soft !== null || hard !== null)),
    odometer: n('odometer'), odometerUnit: unit('odometer', 'km'),
    software: { installed: str(ua.installed_version), latest: str(ua.latest_version), available: up?.state === 'on', installing: ua.in_progress === true || typeof ua.in_progress === 'number', percent: numOf(ua.update_percentage) }, dashcam: f('dashcam'), wifi: f('wifi'), cellular: f('cellular'),
    media: { state: text(media), title: str(ma.media_title), artist: str(ma.media_artist), volume: numOf(ma.volume_level), features: Number(ma.supported_features) || 0 },
    buttons, quota: n('quota'), credits: n('credits'),
    tone: link === 'offline' ? 'none' : sentryState === 'panic' && link !== 'asleep' ? 'danger' : locked === false || open.length || tireAlert === 'hard' ? 'warn' : isCharging || (climateOn === true && link === 'online') ? 'on' : 'none',
  };
}

// ---------------------------------------------------------------- words
const ck = (t: T, k: string, p?: Record<string, string | number>) => t(`car.${k}` as Key, p);
/** a unit as the panel says it («км», «км/ч», «бар»); one it has no word for stays as Home Assistant gives it */
export const unitText = (u: string, t: T) => { const k = `car.u.${u.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` as Key, v = t(k); return v === k ? u : v; };
/** what follows a number: «°» for degrees, a space and the unit's word, nothing for a bare count */
export const unitSuffix = (u: string, t: T) => { if (u === '°C' || u === '°F') return '°'; const x = u ? unitText(u, t) : ''; return x ? `\u00a0${x}` : ''; };
export const withUnit = (v: number | null, u: string, t: T, lang: Lang, digits = 0, fixed = false) => v === null ? '—' : `${carNum(v, lang, digits, fixed)}${unitSuffix(u, t)}`;
export const pressureDigits = (u: string) => /^(bar|atm)$/i.test(u) ? 1 : 0;
export const pressureText = (v: number | null, u: string, lang: Lang) => carNum(v, lang, pressureDigits(u), true);
export const degrees = (v: number | null, lang: Lang, digits = 1) => v === null ? '—' : `${carNum(v, lang, digits)}°`;
/** the house's clock at a moment (the panel may be opened in another zone) */
export const clock = (ms: number, lang: Lang) => dateFormat(LOCALE[lang], { hour: '2-digit', minute: '2-digit', ...zoneOption() }).format(ms);
/** how many days of the house's calendar lie between now and a moment: 0 — today, 1 — tomorrow */
export const dayGap = (at: number, now: number) => { const day = (ms: number) => { const d = houseDate(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000; }; return Math.round(day(at) - day(now)); };
/** the day of a moment when it is not today: «завтра», further «3 дек.»; today — nothing */
export function dayText(at: number, now: number, t: T, lang: Lang): string | null {
  const gap = dayGap(at, now); return gap === 0 ? null : gap === 1 ? ck(t, 'day.tomorrow') : dateFormat(LOCALE[lang], { day: 'numeric', month: 'short', ...zoneOption() }).format(at);
}
/** a moment with its day: «в 22:15», «завтра в 22:15», «3 дек. в 22:15» — a clock time alone would be read as today's */
export function whenText(at: number, now: number, t: T, lang: Lang): string { const day = dayText(at, now, t, lang), c = clock(at, lang); return day === null ? ck(t, 'when.today', { at: c }) : ck(t, 'when.day', { day, at: c }); }
/** «4 ч 10 мин», «25 мин», «меньше минуты» */
export function spanText(ms: number, t: T): string {
  const m = Math.max(0, Math.round(ms / 60_000)); if (m < 1) return ck(t, 'dur.now');
  const h = Math.floor(m / 60), r = m % 60;
  return h && r ? ck(t, 'dur.hm', { h, m: r }) : h ? ck(t, 'dur.h', { h }) : ck(t, 'dur.m', { m: r });
}
/** «только что», «12 мин назад», «2 ч назад», «3 дн. назад» */
export function agoText(at: number | null, now: number, t: T): string {
  if (at === null) return '—'; const m = Math.max(0, Math.floor((now - at) / 60_000));
  return m < 2 ? ck(t, 'ago.now') : m < 60 ? ck(t, 'ago.m', { n: m }) : m < 48 * 60 ? ck(t, 'ago.h', { n: Math.floor(m / 60) }) : ck(t, 'ago.d', { n: Math.floor(m / 1440) });
}
export const placeText = (r: CarRead, t: T) => !r.place ? null : r.place.kind === 'home' ? ck(t, 'atHome') : r.place.kind === 'away' ? ck(t, 'away') : r.place.kind === 'work' ? ck(t, 'atWork') : r.place.zone;
export const tagText = (x: Tag, t: T) => ck(t, `part.${x}`);
export const chargingText = (r: CarRead, t: T) => r.charging ? ck(t, `chg.${r.charging}`) : r.cable === true ? ck(t, 'chg.cable') : r.cable === false ? ck(t, 'chg.disconnected') : ck(t, 'chg.unknown');
/** «до 90 % в 22:15 · через 4 ч 10 мин», «до 90 % завтра в 06:40 · через 9 ч 5 мин» — the moment the limit is reached, counted from now */
export const fullText = (r: CarRead, now: number, t: T, lang: Lang) => r.fullAt === null ? null : ck(t, 'fullAt', { p: carNum(r.limit.value, lang), when: whenText(r.fullAt, now, t, lang), in: spanText(r.fullAt - now, t) });
export type StatusWord = 'offline' | 'asleep' | 'driving' | 'charging' | 'parked';
export const statusWord = (r: CarRead): StatusWord => r.link === 'offline' ? 'offline' : r.link === 'asleep' ? 'asleep' : r.driving ? 'driving' : r.isCharging ? 'charging' : 'parked';
/** The one line under «Машина»: no link · the guard's alarm · the tyres' urgent warning · not locked / what is open · charging · driving · asleep · where it stands. */
export function statusLine(r: CarRead, now: number, t: T, lang: Lang): string {
  const place = placeText(r, t), join = (...x: Array<string | null | false>) => x.filter(Boolean).join(' · ');
  if (r.link === 'offline') return join(ck(t, 'st.offline'), r.seen !== null && ck(t, 'dataAgo', { ago: agoText(r.seen, now, t) }));
  if (r.sentryState === 'panic' && r.link !== 'asleep') return join(ck(t, 'st.sentryPanic'), place); // EC-03 (audit 02.12.2026): the guard's alarm comes first, it was «Стоит»
  if (r.tireAlert === 'hard') return join(ck(t, 'st.tires'), place); // EC-04 (audit 02.12.2026): the car's urgent tyre warning was told on «Сервис» only
  if (r.locked === false && !r.driving) return join(ck(t, 'st.unlocked'), r.open[0] ? tagText(r.open[0], t).toLowerCase() : null);
  if (r.open.length) return ck(t, 'st.open', { what: tagText(r.open[0], t).toLowerCase() }) + (r.open.length > 1 ? ` ${ck(t, 'more', { n: r.open.length - 1 })}` : '');
  if (r.isCharging) return join(ck(t, 'st.charging'), r.kw !== null && withUnit(r.kw, 'kW', t, lang, 1));
  if (r.driving) return join(ck(t, 'st.driving'), r.destination && r.arriveAt !== null ? ck(t, 'toAt', { where: r.destination, when: whenText(r.arriveAt, now, t, lang) }) : r.destination ?? (r.speed !== null ? withUnit(r.speed, r.speedUnit, t, lang) : null));
  return join(ck(t, r.link === 'asleep' ? 'st.asleep' : 'st.parked'), place);
}
/** The caption under the bar: charging — the speed and when it is full; driving — the speed and the charge on arrival; else the two temperatures. */
export function captionLine(r: CarRead, now: number, t: T, lang: Lang): { bolt: boolean; lead: string; rest: string } {
  if (r.link === 'offline') return { bolt: false, lead: '', rest: ck(t, 'lastData') };
  if (r.isCharging) return { bolt: true, lead: r.kw === null ? ck(t, 'st.charging') : withUnit(r.kw, 'kW', t, lang, 1), rest: fullText(r, now, t, lang) ?? (r.limit.value !== null ? ck(t, 'upTo', { p: carNum(r.limit.value, lang) }) : '') };
  if (r.driving) return { bolt: false, lead: '', rest: [r.speed !== null ? withUnit(r.speed, r.speedUnit, t, lang) : null, r.socArrival !== null ? ck(t, 'arriveWith', { p: carNum(r.socArrival, lang) }) : null].filter(Boolean).join(' · ') || ck(t, 'st.driving') };
  return { bolt: false, lead: '', rest: [r.inside !== null ? ck(t, 'inside', { v: degrees(r.inside, lang) }) : null, r.outside !== null ? ck(t, 'outside', { v: degrees(r.outside, lang) }) : null].filter(Boolean).join(' · ') };
}
/** low: under a fifth and not charging (the car's own «мало заряда») */
export const LOW_SOC = 20;
export const barTone = (r: CarRead): 'chg' | 'low' | 'ok' => r.isCharging ? 'chg' : r.soc !== null && r.soc < LOW_SOC ? 'low' : 'ok';
/** The windows as one quick button (EC-08 of the audit of 02.12.2026): a window open by its own sensor is open, whatever the «vent» cover says;
 * `n` — how many stand open by the sensors (0 when only the cover says so). null: neither the cover nor a sensor tells. */
export function windowsState(r: Pick<CarRead, 'parts' | 'vent'>): { open: boolean | null; n: number } {
  const ws = r.parts.filter(p => p.key.startsWith('window')), n = ws.filter(p => p.open === true).length;
  return { open: n > 0 || r.vent === 'open' ? true : r.vent === 'closed' || (ws.length > 0 && ws.every(p => p.open === false)) ? false : null, n };
}
/** The home relay is off while the car stands at home with the cable in (EC-09 of the audit of 02.12.2026): «start charging» would wake the car
 * and spend a command for no current. Only a relay that says «off» — one that says nothing does not stop anything — and only at home. */
export const relayBlocks = (r: Pick<CarRead, 'relay' | 'cable' | 'isCharging' | 'place'>): boolean => r.relay.on === false && r.cable === true && !r.isCharging && r.place?.kind === 'home';

/** The cars of the house that can be shown: every complete card of this family. */
export const isCar = (profileId: string) => CAR_PROFILES.some(p => p.id === profileId);
export const family: ApplianceFamily = {
  id: 'car', profiles: CAR_PROFILES,
  // the generic tile's line (a room's list, the catalog): «Стоит · Дом · 62 %», «Заряжается · 7,2 кВт · 46 %»
  tileLine(reg: Registry, inst: ProfileInstance, t: T, lang: Lang) {
    const now = Date.now(), r = readCar(reg, inst.bindings, now);
    return [statusLine(r, now, t, lang), r.soc !== null ? `${carNum(r.soc, lang)}\u00a0%` : null].filter(Boolean).join(' · ');
  },
};

// ---------------------------------------------------------------- history
export type HistGroup = 'battery' | 'charge' | 'climate' | 'tires' | 'drive' | 'link' | 'relay';
export const HIST_GROUPS: HistGroup[] = ['battery', 'charge', 'climate', 'tires', 'drive', 'link', 'relay'];
/** One line of «Все датчики»: a reading that has a number (`temps` draws two: inside and outside). */
export interface HistItem { key: string; group: HistGroup; /** the roles it draws, each one series */ roles: string[]; ids: string[]; unit: string; digits: number; /** a counter (odometer, kWh): over days it is drawn as what each day added */ total: boolean; /** Home Assistant's statistics come in its own unit of the class (power in W): what one of ours is in them */ scale: number }
const HIST: Array<[HistGroup, string[]]> = [
  ['battery', ['battery', 'usable', 'energyLeft', 'range', 'rangeIdeal', 'rangeEst']], ['charge', ['chargerPower', 'chargerVoltage', 'chargerCurrent', 'chargeRate', 'energyAdded']],
  ['climate', ['temps', 'driverTemp', 'passengerTemp']], ['tires', CORNERS.map(c => `tire${c}`)], ['drive', ['odometer', 'speed', 'power', 'traffic', 'distance', 'socArrival']],
  ['link', ['quota', 'credits']], ['relay', ['relayPower', 'relayCurrent', 'relayVoltage', 'relayToday']],
];
const digitsOf = (unit: string) => /^(bar|atm)$/i.test(unit) ? 2 : /^(kw|kwh|°c|°f)$/i.test(unit) ? 1 : 0;
export function historyItems(reg: Registry, bindings: Record<string, string>): HistItem[] {
  const out: HistItem[] = [];
  for (const [group, keys] of HIST) for (const key of keys) {
    const roles = (key === 'temps' ? ['inside', 'outside'] : [key]).filter(r => bindings[r] && reg.states[bindings[r]]); if (!roles.length) continue;
    const s = reg.states[bindings[roles[0]]], a = s.attributes, unit = typeof a.unit_of_measurement === 'string' ? a.unit_of_measurement : '', dc = a.device_class;
    out.push({ key, group, roles, ids: roles.map(r => bindings[r]), unit, digits: digitsOf(unit), total: a.state_class === 'total_increasing' || a.state_class === 'total',
      scale: dc === 'power' && /^kw$/i.test(unit) ? 1000 : dc === 'energy' && /^wh$/i.test(unit) ? 0.001 : 1 });
  }
  return out;
}
/** The fields whose changes make the journal: what was locked, opened, plugged in, switched on, and when the car drove off and stopped. */
export const JOURNAL_ROLES = ['lock', ...CORNERS.map(c => `door${c}`), ...CORNERS.map(c => `window${c}`), 'trunk', 'frunk', 'vent', 'port', 'cable', 'charging', 'climate', 'sentry', 'valet', 'shift', 'status'] as const;
export interface JournalRow { at: number; role: string; /** the word's key under `car.log.` */ word: string; part?: Tag }
type RawHistory = Record<string, Array<{ s?: unknown; lu?: number; lc?: number }>> | null | undefined;
/** The journal from Home Assistant's history (`history/history_during_period`, minimal rows): every change of a field to a state that says
 * something, newest first. The first row of a field is where it stood when the period began, not an event; «unavailable» is no event either. */
export function journalOf(raw: RawHistory, bindings: Record<string, string>, limit = 60): JournalRow[] {
  const out: JournalRow[] = [];
  for (const role of JOURNAL_ROLES) {
    const rows = bindings[role] && raw ? raw[bindings[role]] : undefined; if (!Array.isArray(rows)) continue;
    let prev: string | null = null, first = true;
    for (const r of rows) {
      const s = typeof r.s === 'string' ? r.s : '', at = (Number(r.lc ?? r.lu) || 0) * 1000; if (!s || GONE.has(s) || !at) continue;
      const was = prev; prev = s; if (first) { first = false; continue; } if (was === s) continue;
      const part = /^(door|window)/.test(role) || ['trunk', 'frunk', 'port'].includes(role) ? role as Tag : undefined;
      let word: string | null = null;
      if (part) word = s === 'on' || s === 'open' ? 'opened' : s === 'off' || s === 'closed' ? 'closed' : null;
      else if (role === 'vent') word = s === 'open' ? 'ventOn' : s === 'closed' ? 'ventOff' : null;
      else if (role === 'lock') word = s === 'locked' ? 'locked' : s === 'unlocked' ? 'unlocked' : null;
      else if (role === 'charging') word = (CHARGING_STATES as readonly string[]).includes(s) ? `chg.${s}` : null;
      else if (role === 'climate') word = s === 'off' ? 'climateOff' : was === 'off' ? 'climateOn' : null;
      else if (role === 'shift') word = s.toLowerCase() === 'p' ? 'stopped' : was?.toLowerCase() === 'p' ? 'drove' : null;
      else if (role === 'status') word = s === 'on' ? 'awake' : s === 'off' ? 'asleep' : null;
      else if (role === 'cable' || role === 'sentry' || role === 'valet') word = s === 'on' ? `${role}On` : s === 'off' ? `${role}Off` : null;
      if (word) out.push({ at, role, word, ...(part ? { part } : {}) });
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}
export const journalText = (row: JournalRow, t: T) => row.part ? ck(t, `log.${row.word}`, { what: tagText(row.part, t) }) : ck(t, `log.${row.word}`);
