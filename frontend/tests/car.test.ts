// The car family (src/appliances/car.*): a Tesla Model Y through Teslemetry. Every entity here is SYNTHESISED (made-up ids, places and numbers):
// the profile must find its 92 fields by the integration's own suffixes whatever the car is called in a house. The house's real dump
// (private/fixtures, never in git) is read by one test at the end, when it is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Registry, EntityRow, StateRow } from '../src/model/registry.ts';
import { devicesFor, suggestBindings, instanceView, instanceClaims, normaliseInstances, profileById, candidates, type ProfileInstance } from '../src/model/card-catalog.ts';
import { family, readCar, depict, carPhotos, statusLine, captionLine, fullText, chargingText, spanText, agoText, barTone, statusWord, historyItems, journalOf, journalText, pressureText,
  CHARGING_STATES, RELAY_ROLES, JOURNAL_ROLES, type Picture } from '../src/appliances/car.profiles.ts';
import { familyOf } from '../src/appliances/profiles.ts';
import { translator } from '../src/i18n/index.ts';
import { words_car } from '../src/i18n/words-car.ts';

const P = profileById('tesla.model_y')!, t = translator('ru');
const NOW = Date.parse('2026-12-01T16:05:00Z'), iso = (ms: number) => new Date(ms).toISOString();
/** role → [domain, the integration's key]: what every field must bind to. Written out, not derived from the profile. */
const WANT: Record<string, [string, string]> = {
  battery: ['sensor', 'battery_level'], usable: ['sensor', 'usable_battery_level'], range: ['sensor', 'battery_range'], rangeIdeal: ['sensor', 'ideal_battery_range'], rangeEst: ['sensor', 'estimate_battery_range'],
  status: ['binary_sensor', 'status'], location: ['device_tracker', 'location'], route: ['device_tracker', 'route'], lock: ['lock', 'lock'], sentry: ['switch', 'sentry_mode'], valet: ['switch', 'valet_mode'],
  doorFl: ['binary_sensor', 'front_driver_door'], doorFr: ['binary_sensor', 'front_passenger_door'], doorRl: ['binary_sensor', 'rear_driver_door'], doorRr: ['binary_sensor', 'rear_passenger_door'],
  windowFl: ['binary_sensor', 'front_driver_window'], windowFr: ['binary_sensor', 'front_passenger_window'], windowRl: ['binary_sensor', 'rear_driver_window'], windowRr: ['binary_sensor', 'rear_passenger_window'],
  trunk: ['cover', 'trunk'], frunk: ['cover', 'frunk'], vent: ['cover', 'vent_windows'], port: ['cover', 'charge_port_door'],
  userPresent: ['binary_sensor', 'user_present'], shift: ['sensor', 'shift_state'], speed: ['sensor', 'speed'], power: ['sensor', 'power'],
  destination: ['sensor', 'destination'], arrival: ['sensor', 'time_to_arrival'], distance: ['sensor', 'distance_to_arrival'], socArrival: ['sensor', 'state_of_charge_at_arrival'], traffic: ['sensor', 'traffic_delay'],
  climate: ['climate', 'climate'], overheat: ['climate', 'cabin_overheat_protection'], overheatActive: ['binary_sensor', 'cabin_overheat_protection_active'],
  inside: ['sensor', 'inside_temperature'], outside: ['sensor', 'outside_temperature'], driverTemp: ['sensor', 'driver_temperature_setting'], passengerTemp: ['sensor', 'passenger_temperature_setting'],
  defrost: ['switch', 'defrost'], rearDefrost: ['binary_sensor', 'rear_defroster'], precond: ['binary_sensor', 'preconditioning'], precondEnabled: ['binary_sensor', 'preconditioning_enabled'],
  seatFl: ['select', 'seat_heater_front_left'], seatFr: ['select', 'seat_heater_front_right'], seatRl: ['select', 'seat_heater_rear_left'], seatRc: ['select', 'seat_heater_rear_center'], seatRr: ['select', 'seat_heater_rear_right'],
  wheel: ['select', 'steering_wheel_heater'], autoSeatL: ['switch', 'auto_seat_climate_left'], autoSeatR: ['switch', 'auto_seat_climate_right'], autoWheel: ['switch', 'auto_steering_wheel_heater'],
  charging: ['sensor', 'charging'], charge: ['switch', 'charge'], cable: ['binary_sensor', 'charge_cable'], cableType: ['sensor', 'charge_cable'], cableLock: ['lock', 'charge_cable_lock'],
  chargerPower: ['sensor', 'charger_power'], chargerVoltage: ['sensor', 'charger_voltage'], chargerCurrent: ['sensor', 'charger_current'], chargeRate: ['sensor', 'charge_rate'], energyAdded: ['sensor', 'charge_energy_added'],
  timeToFull: ['sensor', 'time_to_full_charge'], limit: ['number', 'charge_limit'], amps: ['number', 'charge_current'],
  phases: ['binary_sensor', 'charger_has_multiple_phases'], fastType: ['sensor', 'fast_charger_type'], scheduled: ['binary_sensor', 'scheduled_charging_pending'], tripCharging: ['binary_sensor', 'trip_charging'], batteryHeater: ['binary_sensor', 'battery_heater'],
  tireFl: ['sensor', 'tire_pressure_front_left'], tireFr: ['sensor', 'tire_pressure_front_right'], tireRl: ['sensor', 'tire_pressure_rear_left'], tireRr: ['sensor', 'tire_pressure_rear_right'],
  tireWarnFl: ['binary_sensor', 'tire_pressure_warning_front_left'], tireWarnFr: ['binary_sensor', 'tire_pressure_warning_front_right'], tireWarnRl: ['binary_sensor', 'tire_pressure_warning_rear_left'], tireWarnRr: ['binary_sensor', 'tire_pressure_warning_rear_right'],
  odometer: ['sensor', 'odometer'], update: ['update', 'update'], dashcam: ['binary_sensor', 'dashcam'], media: ['media_player', 'media_player'],
  wake: ['button', 'wake'], flash: ['button', 'flash_lights'], honk: ['button', 'honk_horn'], keyless: ['button', 'keyless_driving'], accOn: ['button', 'enable_keep_accessory_power'], accOff: ['button', 'disable_keep_accessory_power'], boombox: ['button', 'play_fart'], homelink: ['button', 'homelink'],
  quota: ['sensor', 'command_quota_used'], credits: ['sensor', 'command_credits'],
};
/** What Home Assistant marks `diagnostic` in this integration (most of it): the catalog offers such an entity only to a `parameter` field. */
const DIAG = new Set(['battery_heater', 'cabin_overheat_protection_active', 'charge_cable', 'dashcam', 'preconditioning', 'preconditioning_enabled', 'rear_defroster', 'scheduled_charging_pending', 'trip_charging', 'location', 'route',
  'charge_rate', 'charger_current', 'charger_voltage', 'driver_temperature_setting', 'passenger_temperature_setting', 'fast_charger_type', 'odometer', 'power', 'state_of_charge_at_arrival', 'time_to_full_charge', 'update']);
const diagnostic = (key: string) => DIAG.has(key) || /door$|window$|tire_pressure/.test(key);
const num = (unit: string, dc: string, sc = 'measurement') => ({ unit_of_measurement: unit, device_class: dc, state_class: sc });
/** A parked, locked, awake car at a made-up zone, 62 %: state and attributes per key, in the shapes Teslemetry gives. */
const BASE: Record<string, [string, Record<string, unknown>?]> = {
  'sensor.battery_level': ['62', num('%', 'battery')], 'sensor.usable_battery_level': ['61', num('%', 'battery')], 'sensor.battery_range': ['281.4', num('km', 'distance')], 'sensor.ideal_battery_range': ['290.2', num('km', 'distance')], 'sensor.estimate_battery_range': ['245.9', num('km', 'distance')],
  'binary_sensor.status': ['on', { device_class: 'connectivity' }], 'device_tracker.location': ['Test Yard', { source_type: 'gps' }], 'device_tracker.route': ['not_home', {}],
  'lock.lock': ['locked'], 'switch.sentry_mode': ['off'], 'switch.valet_mode': ['off'],
  'binary_sensor.front_driver_door': ['off'], 'binary_sensor.front_passenger_door': ['off'], 'binary_sensor.rear_driver_door': ['off'], 'binary_sensor.rear_passenger_door': ['off'],
  'binary_sensor.front_driver_window': ['off'], 'binary_sensor.front_passenger_window': ['off'], 'binary_sensor.rear_driver_window': ['off'], 'binary_sensor.rear_passenger_window': ['off'],
  'cover.trunk': ['closed', { supported_features: 3 }], 'cover.frunk': ['closed', { supported_features: 1 }], 'cover.vent_windows': ['closed', { supported_features: 3 }], 'cover.charge_port_door': ['closed', { supported_features: 3 }],
  'binary_sensor.user_present': ['off'], 'sensor.shift_state': ['p', { options: ['p', 'd', 'r', 'n'] }], 'sensor.speed': ['0', num('km/h', 'speed')], 'sensor.power': ['0', num('kW', 'power')],
  'sensor.destination': ['Old Place'], 'sensor.time_to_arrival': ['unavailable', { device_class: 'timestamp' }], 'sensor.distance_to_arrival': ['unavailable', num('km', 'distance')], 'sensor.state_of_charge_at_arrival': ['unavailable', num('%', 'battery')], 'sensor.traffic_delay': ['0.0', num('min', 'duration')],
  'climate.climate': ['off', { hvac_modes: ['heat_cool', 'off'], min_temp: 15, max_temp: 28, preset_modes: ['off', 'keep', 'dog', 'camp'], preset_mode: 'off', temperature: 21, current_temperature: 8.5 }],
  'climate.cabin_overheat_protection': ['off', { hvac_modes: ['off', 'cool', 'fan_only'], min_temp: 30, max_temp: 40, target_temp_step: 5, temperature: 35 }], 'binary_sensor.cabin_overheat_protection_active': ['off'],
  'sensor.inside_temperature': ['8.4', num('°C', 'temperature')], 'sensor.outside_temperature': ['-2.5', num('°C', 'temperature')], 'sensor.driver_temperature_setting': ['21.0', num('°C', 'temperature')], 'sensor.passenger_temperature_setting': ['21.5', num('°C', 'temperature')],
  'switch.defrost': ['off'], 'binary_sensor.rear_defroster': ['off'], 'binary_sensor.preconditioning': ['off'], 'binary_sensor.preconditioning_enabled': ['off'],
  'select.seat_heater_front_left': ['off', { options: ['off', 'low', 'medium', 'high'] }], 'select.seat_heater_front_right': ['medium', { options: ['off', 'low', 'medium', 'high'] }], 'select.seat_heater_rear_left': ['off', { options: ['off', 'low', 'medium', 'high'] }],
  'select.seat_heater_rear_center': ['off', { options: ['off', 'low', 'medium', 'high'] }], 'select.seat_heater_rear_right': ['off', { options: ['off', 'low', 'medium', 'high'] }], 'select.steering_wheel_heater': ['high', { options: ['off', 'low', 'high'] }],
  'switch.auto_seat_climate_left': ['off'], 'switch.auto_seat_climate_right': ['on'], 'switch.auto_steering_wheel_heater': ['on'],
  'sensor.charging': ['disconnected', { options: [...CHARGING_STATES], device_class: 'enum' }], 'switch.charge': ['off'], 'binary_sensor.charge_cable': ['off'], 'sensor.charge_cable': ['unknown', { options: ['iec', 'sae', 'gb_ac', 'gb_dc'] }], 'lock.charge_cable_lock': ['locked'],
  'sensor.charger_power': ['0', num('kW', 'power')], 'sensor.charger_voltage': ['2', num('V', 'voltage')], 'sensor.charger_current': ['0', num('A', 'current')], 'sensor.charge_rate': ['0.0', num('km/h', 'speed')], 'sensor.charge_energy_added': ['14.2', num('kWh', 'energy', 'total_increasing')],
  'sensor.time_to_full_charge': ['unavailable', { device_class: 'timestamp' }], 'number.charge_limit': ['80', { min: 50, max: 100, step: 1, unit_of_measurement: '%' }], 'number.charge_current': ['16', { min: 0, max: 16, step: 1, unit_of_measurement: 'A' }],
  'binary_sensor.charger_has_multiple_phases': ['unavailable'], 'sensor.fast_charger_type': ['<invalid>'], 'binary_sensor.scheduled_charging_pending': ['off'], 'binary_sensor.trip_charging': ['off'], 'binary_sensor.battery_heater': ['off'],
  'sensor.tire_pressure_front_left': ['2.9', num('bar', 'pressure')], 'sensor.tire_pressure_front_right': ['2.875', num('bar', 'pressure')], 'sensor.tire_pressure_rear_left': ['2.9', num('bar', 'pressure')], 'sensor.tire_pressure_rear_right': ['2.85', num('bar', 'pressure')],
  'binary_sensor.tire_pressure_warning_front_left': ['off'], 'binary_sensor.tire_pressure_warning_front_right': ['off'], 'binary_sensor.tire_pressure_warning_rear_left': ['off'], 'binary_sensor.tire_pressure_warning_rear_right': ['off'],
  'sensor.odometer': ['12345.6', num('km', 'distance', 'total_increasing')], 'update.update': ['off', { installed_version: '2026.1.1', latest_version: '2026.1.1', in_progress: false }], 'binary_sensor.dashcam': ['on'],
  'media_player.media_player': ['paused', { volume_level: 0.3, media_title: 'Test Song', media_artist: 'Nobody', supported_features: 16437 }],
  'button.wake': ['unknown'], 'button.flash_lights': ['unknown'], 'button.honk_horn': ['unknown'], 'button.keyless_driving': ['unknown'], 'button.enable_keep_accessory_power': ['unknown'], 'button.disable_keep_accessory_power': ['unknown'], 'button.play_fart': ['unknown'], 'button.homelink': ['unknown'],
  'sensor.command_quota_used': ['12', num('%', '')], 'sensor.command_credits': ['40', num('credits', '')],
};
const RELAY: Record<string, [string, Record<string, unknown>?]> = {
  'sensor.board_ch4_power': ['3.2', num('W', 'power')], 'sensor.board_ch4_current': ['0.02', num('A', 'current')], 'sensor.board_ch4_voltage': ['229.8', num('V', 'voltage')],
  'sensor.board_ch4_energy_today': ['6.5', num('kWh', 'energy', 'total_increasing')], 'switch.board_ch4': ['on'],
};
const row = (id: string, device: string, platform: string, category: EntityRow['entity_category'] = null): EntityRow => ({ entity_id: id, device_id: device, area_id: null, name: null, original_name: id, platform, entity_category: category, disabled_by: null, hidden_by: null });
const state = (s: string, a: Record<string, unknown> = {}, at = NOW - 60_000): StateRow => ({ state: s, attributes: a, last_changed: iso(at), last_updated: iso(at) });
/** A house with one car called `prefix` and a metering channel that feeds its charger. */
function house(prefix = 'car_ev'): Registry {
  const reg: Registry = { areas: [{ area_id: 'yard', name: 'Двор' }], devices: [{ id: 'cardev', name: 'Test Car', model: 'Model Y', model_id: 'Y', manufacturer: 'Tesla', area_id: 'yard' }, { id: 'boarddev', name: 'Board', model: 'SPM', manufacturer: 'X', area_id: 'yard' }, { id: 'acctdev', name: 'Teslemetry', model: null, manufacturer: 'Teslemetry', area_id: null }], entities: [], states: {} };
  for (const [k, [s, a]] of Object.entries(BASE)) { const [d, key] = k.split('.'), id = `${d}.${prefix}_${key}`; reg.entities.push(row(id, /^command_/.test(key) ? 'acctdev' /* the quota stands on the account's device, as in a real house */ : 'cardev', 'teslemetry', diagnostic(key) ? 'diagnostic' : null)); reg.states[id] = state(s, a); }
  for (const [id, [s, a]] of Object.entries(RELAY)) { reg.entities.push(row(id, 'boarddev', 'tasmota')); reg.states[id] = state(s, a); }
  return reg;
}
const full = (prefix = 'car_ev') => Object.fromEntries(Object.entries(WANT).map(([role, [d, k]]) => [role, `${d}.${prefix}_${k}`]));
const RELAY_BIND = { relayPower: 'sensor.board_ch4_power', relayCurrent: 'sensor.board_ch4_current', relayVoltage: 'sensor.board_ch4_voltage', relayToday: 'sensor.board_ch4_energy_today', relaySwitch: 'switch.board_ch4' };
const B = { ...full(), ...RELAY_BIND };
/** the house with some states changed: `key` is `domain.key` of the car, or a whole entity id of another device */
function withStates(over: Record<string, string | [string, Record<string, unknown>]>, reg = house()): Registry {
  const out = structuredClone(reg);
  for (const [k, v] of Object.entries(over)) { const id = out.states[k] ? k : k.replace('.', '.car_ev_'), [s, a] = Array.isArray(v) ? v : [v, undefined]; out.states[id] = { ...out.states[id], state: s, attributes: { ...out.states[id].attributes, ...(a ?? {}) } }; }
  return out;
}
const read = (over: Record<string, string | [string, Record<string, unknown>]> = {}, b: Record<string, string> = B, online = true) => readCar(withStates(over), b, NOW, online);
const HOME_CHARGE = { 'device_tracker.location': 'home', 'sensor.charging': 'charging', 'binary_sensor.charge_cable': 'on', 'switch.charge': 'on', 'cover.charge_port_door': 'open', 'sensor.charger_power': '7', 'sensor.charger_voltage': '231', 'sensor.charger_current': '32',
  'sensor.charge_rate': '38', 'sensor.time_to_full_charge': iso(NOW + (4 * 60 + 10) * 60_000), 'sensor.board_ch4_power': '7360', 'sensor.board_ch4_current': '32.1' };

test('the profile: a Tesla Model Y under «Автомобиль», 92 fields of the car and five of the home relay', () => {
  assert.ok(P && P.category === 'car' && P.renderer === 'appliance' && P.card === 'car' && P.anchor === 'battery' && P.integration?.platform === 'teslemetry');
  assert.deepEqual(P.models, ['Model Y']); assert.deepEqual(P.places, ['home', 'room']);
  assert.equal(Object.keys(WANT).length, 92); assert.equal(Object.keys(BASE).length, 92);
  const own = P.roles.filter(r => !r.plug), relay = P.roles.filter(r => r.plug);
  assert.deepEqual(own.map(r => r.id).sort(), Object.keys(WANT).sort(), 'one field per entity of the integration');
  assert.deepEqual(own.filter(r => r.source !== 'own').map(r => r.id), ['quota', 'credits'], 'the command quota is on the account’s device: found by the car’s name, not by its device');
  assert.deepEqual(relay.map(r => r.id), RELAY_ROLES.map(r => r.id)); assert.equal(relay.length, 5);
  assert.deepEqual(P.roles.filter(r => r.required).map(r => r.id), ['battery'], 'only the main field is required');
  // nothing of the car is a «metric»: its kW must not be counted in the house's energy (app.tsx energyDevices reads the metrics)
  assert.ok(P.roles.every(r => r.as !== 'metric'));
  assert.equal(familyOf('car')?.id, 'car');
  assert.match(readFileSync(new URL('../src/appliances/car.tsx', import.meta.url), 'utf8'), /export const ui: ApplianceUi = \{ id: 'car', Sheet: CarSheet, Tile: CarTile, tileSpan: \{ w: 2, h: 2 \}, Page: CarPage, section: 'car' \}/, 'its own tile, two by two, and its own page');
  for (const lang of ['ru', 'ro', 'en'] as const) { const tr = translator(lang); for (const r of P.roles) { const s = tr(r.labelKey as never); assert.ok(s && s !== r.labelKey, `${lang}: ${r.labelKey}`); } assert.notEqual(tr(P.titleKey as never), P.titleKey); assert.notEqual(tr(P.descKey as never), P.descKey); }
});
for (const prefix of ['car_ev', 'model_y', 'my_tesla_power']) test(`the binding table: every field finds exactly its own entity (the car is called «${prefix}»)`, () => {
  const reg = house(prefix), found = devicesFor(reg, P);
  assert.equal(found.length, 1); assert.equal(found[0].id, 'cardev');
  const b = suggestBindings(reg, P, 'cardev');
  for (const [role, [d, k]] of Object.entries(WANT)) assert.equal(b[role], `${d}.${prefix}_${k}`, role);
  assert.equal(Object.keys(b).length, 92, 'nothing else is bound');
  // the home relay is another device called its own way: never guessed, and never one of the car's own sensors
  for (const r of RELAY_ROLES) assert.equal(b[r.id], undefined, r.id);
  assert.equal(new Set(Object.values(b)).size, 92, 'one entity is one field’s');
  // a second car of the same account: its quota sensors are called after IT and are never this car's
  const two = structuredClone(reg); for (const k of ['command_quota_used', 'command_credits']) { const id = `sensor.other_car_${k}`; two.entities.push(row(id, 'acctdev', 'teslemetry')); two.states[id] = state('1', num('%', '')); }
  assert.equal(suggestBindings(two, P, 'cardev').quota, `sensor.${prefix}_command_quota_used`);
  // the installer can pick the relay: it is offered, the car's own charger readings are not
  const offered = candidates(reg, P.roles.find(r => r.id === 'relayPower')!, { deviceId: 'cardev' }).map(c => c.id);
  assert.ok(offered.includes('sensor.board_ch4_power')); assert.ok(!offered.includes(`sensor.${prefix}_charger_power`));
});
test('the card: complete with the main field alone; it takes the car’s own tiles and leaves the relay where it was', () => {
  const reg = house(), inst: ProfileInstance = { profileId: P.id, profileVersion: P.version, deviceId: 'cardev', bindings: B, placement: ['home'] };
  const v = instanceView(reg, 'c1', inst, () => null, undefined, k => t(k as never))!;
  assert.deepEqual(v.incomplete, []); assert.deepEqual(v.lost, []); assert.equal(v.device.name, 'Машина'); assert.equal(v.device.kind, 'measurement');
  assert.equal(v.device.metrics.length, 0, 'no metric: the house’s «Энергия» never counts the car or the relay through the card');
  const claims = instanceClaims(reg, { c1: inst });
  for (const id of Object.values(full())) assert.ok(claims.has(id), id); // the two quota sensors of the account's device too: their tiles are the card's
  for (const id of Object.values(RELAY_BIND)) assert.ok(!claims.has(id), `${id} stays the board’s`);
  assert.equal(instanceView(reg, 'c2', { ...inst, bindings: {} })!.incomplete.join(), 'battery');
});
test('the reader reads every field of the profile (none is bound for nothing)', () => {
  const seen = new Set<string>(), spy = new Proxy(B, { get: (o, k) => { if (typeof k === 'string') seen.add(k); return Reflect.get(o, k); } });
  readCar(house(), spy, NOW);
  assert.deepEqual(P.roles.map(r => r.id).filter(id => !seen.has(id)), []);
});
test('parked: locked, awake, where it stands, the temperatures; nothing open, no colour', () => {
  const r = read();
  assert.equal(r.link, 'online'); assert.equal(statusWord(r), 'parked'); assert.equal(r.soc, 62); assert.equal(r.usable, 61); assert.equal(r.range, 281.4); assert.equal(r.rangeUnit, 'km');
  assert.equal(r.locked, true); assert.deepEqual(r.open, []); assert.equal(r.tone, 'none'); assert.equal(r.picture, 'closed'); assert.deepEqual(r.tags, []);
  assert.deepEqual(r.place, { kind: 'zone', zone: 'Test Yard' }); assert.equal(r.isCharging, false); assert.equal(r.kw, null); assert.equal(r.kwSource, null);
  assert.equal(statusLine(r, NOW, t, 'ru'), 'Стоит · Test Yard');
  assert.deepEqual(captionLine(r, NOW, t, 'ru'), { bolt: false, lead: '', rest: 'В салоне 8,4° · на улице -2,5°' });
  assert.equal(family.tileLine!(house(), { profileId: P.id, profileVersion: '1.0.0', bindings: B, placement: [] }, t, 'ru'), 'Стоит · Test Yard · 62 %');
  // the navigator keeps its last destination: without a counted way to it that is no route
  assert.equal(r.hasRoute, false); assert.equal(r.destination, null); assert.equal(r.driving, false); assert.equal(r.shift, 'p');
  assert.equal(barTone(r), 'ok'); assert.equal(barTone(read({ 'sensor.battery_level': '18' })), 'low');
  assert.equal(r.parts.length, 11); assert.equal(r.tires.length, 4); assert.equal(r.tireWarn, false);
  // what the attributes say, never a constant of the card
  assert.deepEqual(r.limit, { value: 80, min: 50, max: 100, step: 1, unit: '%' }); assert.deepEqual(r.amps, { value: 16, min: 0, max: 16, step: 1, unit: 'A' });
  assert.deepEqual(r.climate.presets, ['off', 'keep', 'dog', 'camp']); assert.equal(r.climate.min, 15); assert.equal(r.climate.max, 28); assert.equal(r.climate.onMode, 'heat_cool');
  assert.deepEqual(r.overheat.modes, ['off', 'cool', 'fan_only']); assert.deepEqual([r.overheat.min, r.overheat.max, r.overheat.step, r.overheat.target], [30, 40, 5, 35]);
  assert.deepEqual(r.seats.map(s => [s.seat, s.level, s.steps]), [['Fl', 0, 3], ['Fr', 2, 3], ['Rl', 0, 3], ['Rc', 0, 3], ['Rr', 0, 3]]); assert.deepEqual([r.wheel?.level, r.wheel?.steps, r.wheel?.options], [2, 2, ['off', 'low', 'high']]);
  assert.deepEqual(r.canClose, { trunk: true, frunk: false, vent: true, port: true }, 'the front trunk opens from afar and closes by hand');
  assert.equal(r.quota, 12); assert.equal(r.credits, 40); assert.equal(r.media.features, 16437); assert.equal(r.software.installed, '2026.1.1'); assert.equal(r.software.available, false);
});
test('charging at home: the speed is the relay’s, the limit’s moment is counted from now', () => {
  const r = read(HOME_CHARGE);
  assert.equal(r.isCharging, true); assert.equal(statusWord(r), 'charging'); assert.equal(r.kwSource, 'relay'); assert.equal(r.kw, 7.36); assert.equal(r.carKw, 7);
  assert.equal(r.tone, 'on'); assert.equal(r.picture, 'charging'); assert.deepEqual(r.tags, []); assert.equal(barTone(r), 'chg');
  assert.equal(r.fullAt, NOW + 250 * 60_000);
  assert.equal(statusLine(r, NOW, t, 'ru'), 'Заряжается · 7,4 кВт');
  const at = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(NOW + 250 * 60_000);
  assert.equal(fullText(r, NOW, t, 'ru'), `до 80 % в ${at} · через 4 ч 10 мин`);
  assert.deepEqual(captionLine(r, NOW, t, 'ru'), { bolt: true, lead: '7,4 кВт', rest: `до 80 % в ${at} · через 4 ч 10 мин` });
  // half an hour later the same moment is nearer; once it has passed nothing is promised
  assert.match(fullText(read(HOME_CHARGE), NOW + 30 * 60_000, t, 'ru') ?? '', /через 3 ч 40 мин$/);
  assert.equal(readCar(withStates(HOME_CHARGE), B, NOW + 300 * 60_000).fullAt, null);
  // the relay under 50 W is not the car's flow: the car's own figure
  const idle = read({ ...HOME_CHARGE, 'sensor.board_ch4_power': '12' }); assert.equal(idle.kwSource, 'car'); assert.equal(idle.kw, 7);
  // no relay bound: the car's own figure
  const bare = read(HOME_CHARGE, full()); assert.equal(bare.kwSource, 'car'); assert.equal(bare.kw, 7); assert.equal(bare.relay.bound, false);
});
test('charging away from home: the car’s own power, whatever the home relay reads', () => {
  const r = read({ ...HOME_CHARGE, 'device_tracker.location': 'Somewhere Else', 'sensor.charger_power': '11' });
  assert.equal(r.kwSource, 'car'); assert.equal(r.kw, 11); assert.equal(r.relay.watts, 7360);
  assert.equal(read({ ...HOME_CHARGE, 'device_tracker.location': 'not_home' }).kwSource, 'car');
});
test('the relay draws 3,4 kW while the car is away with no cable: that is NOT the car charging', () => {
  const r = read({ 'sensor.board_ch4_power': '3400', 'sensor.board_ch4_current': '15.2' });
  assert.equal(r.isCharging, false); assert.equal(r.kw, null); assert.equal(r.kwSource, null); assert.equal(r.relay.watts, 3400); assert.equal(statusWord(r), 'parked'); assert.equal(r.tone, 'none'); assert.equal(r.picture, 'closed');
  assert.equal(statusLine(r, NOW, t, 'ru'), 'Стоит · Test Yard'); assert.doesNotMatch(captionLine(r, NOW, t, 'ru').rest, /кВт/);
  // even at home with the relay loaded: the car says «disconnected», so it is not charging
  const home = read({ 'device_tracker.location': 'home', 'sensor.board_ch4_power': '3400' }); assert.equal(home.isCharging, false); assert.equal(home.kw, null); assert.equal(statusLine(home, NOW, t, 'ru'), 'Стоит · Дом');
});
test('each of the six charging states has its word in ru, ro and en', () => {
  for (const lang of ['ru', 'ro', 'en'] as const) { const tr = translator(lang), said = CHARGING_STATES.map(s => chargingText(read({ 'sensor.charging': s }), tr));
    assert.equal(new Set(said).size, 6, `${lang}: ${said.join(' | ')}`); for (const s of said) assert.ok(s && !/^car\./.test(s), `${lang}: ${s}`); }
  assert.deepEqual(CHARGING_STATES.map(s => read({ 'sensor.charging': s }).isCharging), [true, true, false, false, false, false]);
  assert.equal(chargingText(read({ 'sensor.charging': 'complete' }), t), 'Зарядка завершена'); assert.equal(chargingText(read({ 'sensor.charging': 'no_power' }), t), 'Кабель подключён, нет питания');
  // a state the card does not know is not guessed into one it does
  const odd = read({ 'sensor.charging': 'calibrating', 'binary_sensor.charge_cable': 'on' }); assert.equal(odd.charging, null); assert.equal(odd.isCharging, false); assert.equal(chargingText(odd, t), 'Кабель подключён, не заряжается');
  // a cable plugged in and not charging: the charging picture, no «charging» tag
  const plug = read({ 'sensor.charging': 'stopped', 'binary_sensor.charge_cable': 'on' }); assert.equal(plug.picture, 'charging'); assert.equal(plug.cable, true);
});
test('driving with a route: where to and when, the speed and the charge on arrival', () => {
  const eta = NOW + 34 * 60_000, r = read({ 'sensor.shift_state': 'd', 'sensor.speed': '62', 'sensor.power': '18', 'binary_sensor.user_present': 'on', 'sensor.destination': 'Test Home', 'device_tracker.route': 'home', 'sensor.time_to_arrival': iso(eta),
    'sensor.distance_to_arrival': '14.2', 'sensor.state_of_charge_at_arrival': '57', 'sensor.traffic_delay': '3', 'device_tracker.location': 'not_home' });
  const at = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(eta);
  assert.equal(r.driving, true); assert.equal(statusWord(r), 'driving'); assert.equal(r.hasRoute, true); assert.equal(r.destination, 'Test Home'); assert.deepEqual(r.routePlace, { kind: 'home', zone: null }); assert.equal(r.arriveAt, eta); assert.equal(r.traffic, 3);
  assert.equal(statusLine(r, NOW, t, 'ru'), `Едет · Test Home в ${at}`);
  assert.deepEqual(captionLine(r, NOW, t, 'ru'), { bolt: false, lead: '', rest: '62 км/ч · приедет с 57 %' });
  assert.deepEqual(read({ 'device_tracker.location': 'not_home' }).place, { kind: 'away', zone: null });
  // driving with no route: the speed
  assert.equal(statusLine(read({ 'sensor.shift_state': 'd', 'sensor.speed': '40' }), NOW, t, 'ru'), 'Едет · 40 км/ч');
});
test('asleep: said, its last data kept; the first command wakes it (the buttons stay)', () => {
  const r = read({ 'binary_sensor.status': 'off' });
  assert.equal(r.link, 'asleep'); assert.equal(statusWord(r), 'asleep'); assert.equal(statusLine(r, NOW, t, 'ru'), 'Спит · Test Yard'); assert.equal(r.soc, 62); assert.equal(r.buttons.wake, true);
  // a climate left «on» in the last data is no colour on a sleeping car
  assert.equal(read({ 'binary_sensor.status': 'off', 'climate.climate': 'heat_cool' }).tone, 'none');
});
test('not locked, the driver’s door and the trunk open: the warning, the picture and what it does not show', () => {
  const r = read({ 'lock.lock': 'unlocked', 'binary_sensor.front_driver_door': 'on', 'cover.trunk': 'open' });
  assert.equal(r.locked, false); assert.deepEqual(r.open, ['doorFl', 'trunk']); assert.equal(r.tone, 'warn'); assert.equal(r.picture, 'trunk'); assert.deepEqual(r.tags, ['doorFl']);
  assert.equal(statusLine(r, NOW, t, 'ru'), 'Не заперта · дверь водителя');
  const door = read({ 'binary_sensor.front_driver_door': 'on' }); assert.equal(door.picture, 'door'); assert.deepEqual(door.tags, []); assert.equal(statusLine(door, NOW, t, 'ru'), 'Открыто: дверь водителя');
  // everything open: one tag for four windows let down, the port is a tag only while no cable is in
  const all = read({ 'lock.lock': 'unlocked', 'binary_sensor.front_driver_door': 'on', 'binary_sensor.rear_driver_door': 'on', 'cover.trunk': 'open', 'cover.frunk': 'open', 'cover.vent_windows': 'open', 'cover.charge_port_door': 'open',
    'binary_sensor.front_driver_window': 'on', 'binary_sensor.front_passenger_window': 'on', 'binary_sensor.rear_driver_window': 'on', 'binary_sensor.rear_passenger_window': 'on' });
  assert.deepEqual(all.open, ['doorFl', 'doorRl', 'trunk', 'frunk', 'vent']); assert.deepEqual(all.tags, ['doorFl', 'doorRl', 'frunk', 'vent', 'port']); assert.equal(all.parts.filter(p => p.open).length, 9);
  assert.equal(statusLine(read({ 'cover.frunk': 'open', 'cover.trunk': 'open' }), NOW, t, 'ru'), 'Открыто: багажник и ещё 1');
  // one window down by itself is named
  assert.deepEqual(read({ 'binary_sensor.rear_passenger_window': 'on' }).open, ['windowRr']);
  // the pictures a house has decide what is shown: without the trunk's the closed car and a «Багажник» tag; a front-trunk picture when there is one
  const have = (...p: Picture[]) => new Set<Picture>(p);
  assert.deepEqual(depict(r, have('closed', 'door')), { picture: 'door', tags: ['trunk'] });
  assert.deepEqual(depict(r, have()), { picture: 'closed', tags: ['doorFl', 'trunk'] });
  assert.deepEqual(depict(read({ 'cover.frunk': 'open' }), have('closed', 'frunk')), { picture: 'frunk', tags: [] });
  assert.deepEqual(depict(read(HOME_CHARGE), have('closed')), { picture: 'closed', tags: ['charging'] });
  assert.deepEqual(depict(read({ 'cover.charge_port_door': 'open' }), have('closed')), { picture: 'closed', tags: ['port'] });
});
test('no link: unavailable and unknown read as «—», never as numbers; nothing is called open or charging', () => {
  const gone = Object.fromEntries(Object.keys(BASE).map(k => [k, 'unavailable'])), r = read(gone);
  assert.equal(r.link, 'offline'); assert.equal(statusWord(r), 'offline'); assert.equal(r.soc, null); assert.equal(r.range, null); assert.equal(r.locked, null); assert.equal(r.kw, null); assert.equal(r.isCharging, false);
  assert.deepEqual(r.open, []); assert.deepEqual(r.tags, []); assert.equal(r.tone, 'none'); assert.equal(r.climate.on, null); assert.ok(r.parts.every(p => p.open === null)); assert.ok(r.tires.every(x => x.pressure === null && x.warn === null));
  assert.match(statusLine(r, NOW, t, 'ru'), /^Нет связи · данные /); assert.equal(captionLine(r, NOW, t, 'ru').rest, 'Показаны последние данные');
  assert.equal(Object.values(r.buttons).some(Boolean), false, 'a button that is unavailable is not offered');
  // the house itself off the line: the last data stays, the car is «no link»
  const house_ = read({}, B, false); assert.equal(house_.link, 'offline'); assert.equal(house_.soc, 62);
  // one silent reading among live ones is «—» and the rest stay
  const one = read({ 'sensor.battery_range': 'unknown', 'sensor.fast_charger_type': '<invalid>', 'sensor.inside_temperature': 'unavailable', 'sensor.speed': '' });
  assert.equal(one.link, 'online'); assert.equal(one.range, null); assert.equal(one.fastType, null); assert.equal(one.speed, null); assert.equal(one.inside, 8.5, 'the climate’s own reading stands in'); assert.equal(one.soc, 62);
  assert.equal(pressureText(null, 'bar', 'ru'), '—');
});
test('a tyre warning comes from the car’s own warning sensors, not from a pressure the card thinks low', () => {
  const low = read({ 'sensor.tire_pressure_rear_left': '2.1' }); assert.equal(low.tireWarn, false, 'a low figure alone is no warning');
  const warn = read({ 'binary_sensor.tire_pressure_warning_rear_left': 'on' }); assert.equal(warn.tireWarn, true); assert.deepEqual(warn.tires.map(x => x.warn), [false, false, true, false]);
  assert.equal(warn.tireUnit, 'bar'); assert.equal(pressureText(2.875, 'bar', 'ru'), '2,9'); assert.equal(pressureText(42.3, 'psi', 'ru'), '42');
  const psi = read({ 'sensor.tire_pressure_front_left': ['42', { unit_of_measurement: 'psi' }] }); assert.equal(psi.tireUnit, 'psi', 'the unit is the attribute’s');
});
test('time in words: the span until a moment and how long ago', () => {
  assert.equal(spanText(250 * 60_000, t), '4 ч 10 мин'); assert.equal(spanText(25 * 60_000, t), '25 мин'); assert.equal(spanText(120 * 60_000, t), '2 ч'); assert.equal(spanText(20_000, t), 'меньше минуты');
  assert.equal(agoText(NOW - 30_000, NOW, t), 'только что'); assert.equal(agoText(NOW - 12 * 60_000, NOW, t), '12 мин назад'); assert.equal(agoText(NOW - 125 * 60_000, NOW, t), '2 ч назад'); assert.equal(agoText(NOW - 3 * 86_400_000, NOW, t), '3 дн. назад'); assert.equal(agoText(null, NOW, t), '—');
  // a timestamp that is not one is no moment
  assert.equal(read({ ...HOME_CHARGE, 'sensor.time_to_full_charge': '250' }).fullAt, null);
});
test('the car’s own pictures by state: kept with the card through the settings, only whole paths of this house', () => {
  const raw = { c1: { profileId: P.id, profileVersion: '1.0.0', bindings: { battery: 'sensor.x_battery_level' }, placement: ['home'], photos: { closed: '/atom_home_photos/car-closed.webp', door: '/atom_home_photos/car door.webp', charging: 'bare-name.webp', trunk: 'https://elsewhere.example/x.webp', frunk: '//elsewhere.example/y.webp', other: '/z.png' } } };
  const inst = normaliseInstances(raw).c1;
  assert.deepEqual((inst as unknown as { photos: unknown }).photos, raw.c1.photos, 'a field the catalog does not know survives the settings as it is');
  assert.deepEqual(carPhotos(inst), { closed: '/atom_home_photos/car-closed.webp', door: '/atom_home_photos/car door.webp' });
  // only a whole path: the integration keeps a photo from being deleted by finding its URL in the settings (config_state.references_url), and a bare file name is not one
  assert.deepEqual(carPhotos({ profileId: P.id, profileVersion: '1.0.0', bindings: {}, placement: [] }), {});
});
test('history: which readings can be drawn, a counter by days, power statistics rescaled; the journal from HA’s history', () => {
  const items = historyItems(house(), B), by = Object.fromEntries(items.map(i => [i.key, i]));
  assert.deepEqual(by.temps.roles, ['inside', 'outside']); assert.equal(by.odometer.total, true); assert.equal(by.battery.total, false); assert.equal(by.chargerPower.scale, 1000, 'HA’s statistics give power in W'); assert.equal(by.relayPower.scale, 1); assert.equal(by.tireFl.digits, 2);
  assert.deepEqual([...new Set(items.map(i => i.group))], ['battery', 'charge', 'climate', 'tires', 'drive', 'link', 'relay']); assert.ok(!historyItems(house(), full()).some(i => i.group === 'relay'));
  const at = (min: number) => (NOW - min * 60_000) / 1000;
  const raw = { [B.lock]: [{ s: 'locked', lu: at(300) }, { s: 'unlocked', lu: at(60) }, { s: 'unavailable', lu: at(50) }, { s: 'unlocked', lu: at(49) }, { s: 'locked', lu: at(40) }], [B.doorFl]: [{ s: 'off', lu: at(300) }, { s: 'on', lu: at(58) }, { s: 'off', lu: at(41) }],
    [B.charging]: [{ s: 'disconnected', lu: at(300) }, { s: 'charging', lu: at(20) }], [B.shift]: [{ s: 'p', lu: at(300) }, { s: 'd', lu: at(200) }, { s: 'r', lu: at(190) }, { s: 'p', lu: at(180) }], [B.vent]: [{ s: 'closed', lu: at(300) }, { s: 'open', lu: at(10) }] };
  const rows = journalOf(raw, B);
  assert.deepEqual(rows.map(r => journalText(r, t)), ['Окна приоткрыты', 'Зарядка пошла', 'Машина заперта', 'Дверь водителя: закрыто', 'Дверь водителя: открыто', 'Машина открыта', 'Остановилась', 'Поехала']);
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].at >= r.at), 'newest first');
  assert.deepEqual(journalOf(null, B), []); assert.deepEqual(journalOf({ [B.lock]: [{ s: 'locked', lu: at(5) }] }, B), [], 'where a field stood when the period began is no event');
  assert.ok(JOURNAL_ROLES.every(r => r in WANT));
});
test('words: ru, ro and en have the same keys, none is empty but a bare count’s unit, and every literal key the code says exists', () => {
  const keys = Object.keys(words_car.ru).sort();
  assert.deepEqual(Object.keys(words_car.ro).sort(), keys); assert.deepEqual(Object.keys(words_car.en).sort(), keys);
  for (const lang of ['ru', 'ro', 'en'] as const) for (const [k, v] of Object.entries(words_car[lang])) { assert.ok(k === 'car.u.credits' || v.trim(), `${lang}: ${k}`); for (const m of words_car.ru[k as keyof typeof words_car.ru].match(/\{\w+\}/g) ?? []) assert.ok(v.includes(m), `${lang}: ${k} keeps ${m}`); }
  assert.deepEqual([translator('ru')('section.car' as never), translator('ro')('section.car' as never), translator('en')('section.car' as never)], ['Машина', 'Mașina', 'Car']);
  const src = ['car.tsx', 'car.profiles.ts'].map(f => readFileSync(new URL(`../src/appliances/${f}`, import.meta.url), 'utf8')).join('\n');
  const said = [...src.matchAll(/\b(?:w|ck)\(c?\.?t, '([\w.]+)'/g)].map(m => `car.${m[1]}`);
  assert.ok(said.length > 150); assert.deepEqual([...new Set(said)].filter(k => !(k in words_car.ru)), []);
  // the families of keys the code builds from a state
  for (const k of [...CHARGING_STATES.map(s => `chg.${s}`), ...CHARGING_STATES.map(s => `log.chg.${s}`), ...['p', 'd', 'r', 'n'].map(s => `gear.${s}`), ...['online', 'asleep', 'offline'].flatMap(s => [`link.${s}`, `link.sub.${s}`]), ...['offline', 'asleep', 'driving', 'charging', 'parked'].map(s => `st.${s}`),
    ...['overview', 'climate', 'charge', 'history', 'service'].map(s => `tab.${s}`), ...['closed', 'door', 'trunk', 'frunk', 'charging', 'cable'].map(s => `pic.${s}`), ...historyItems(house(), B).map(i => `hist.s.${i.key}`), ...['off', 'low', 'medium', 'high'].map(s => `heat.${s}`), ...['off', 'keep', 'dog', 'camp'].map(s => `preset.${s}`), ...['off', 'fan_only', 'cool'].map(s => `cop.${s}`)]) assert.ok(`car.${k}` in words_car.ru, k);
});
test('the house’s own car (private dump, when it is there): all 92 fields bind, and a loaded relay with the car away is not «charging»', { skip: !existsSync(new URL('../../private/fixtures/criuleni-car-20261201.json', import.meta.url)) }, () => {
  const dump = JSON.parse(readFileSync(new URL('../../private/fixtures/criuleni-car-20261201.json', import.meta.url), 'utf8')) as { devices: Registry['devices']; entities: EntityRow[]; states: Record<string, StateRow> | Array<StateRow & { entity_id: string }> };
  const states = Array.isArray(dump.states) ? Object.fromEntries(dump.states.map(s => [s.entity_id, s])) : dump.states, reg: Registry = { areas: [], devices: dump.devices, entities: dump.entities, states };
  const dev = devicesFor(reg, P); assert.equal(dev.length, 1);
  const b = suggestBindings(reg, P, dev[0].id), tesla = dump.entities.filter(e => e.platform === 'teslemetry');
  assert.equal(tesla.length, 92); assert.deepEqual(tesla.map(e => e.entity_id).filter(id => !Object.values(b).includes(id)), [], 'every entity of the car is some field’s'); assert.equal(Object.keys(b).length, 92);
  const relay = (suffix: string) => dump.entities.find(e => e.platform !== 'teslemetry' && e.entity_id.endsWith(suffix))?.entity_id ?? '';
  const r = readCar(reg, { ...b, relayPower: relay('_power'), relaySwitch: dump.entities.find(e => e.entity_id.startsWith('switch.') && e.platform !== 'teslemetry')?.entity_id ?? '' }, Date.parse('2026-12-01T16:10:00Z'));
  assert.ok((r.relay.watts ?? 0) > 1000, 'the relay is loaded in the dump'); assert.equal(r.isCharging, false); assert.equal(r.kw, null); assert.equal(r.kwSource, null); assert.notEqual(statusWord(r), 'charging');
  assert.equal(r.fullAt, null); assert.equal(r.arriveAt, null); assert.equal(r.hasRoute, false); assert.equal(r.fastType, null); assert.equal(r.phases, null); assert.equal(r.tireWarn, false); assert.equal(r.tires.length, 4);
});
test('the «Машина» page: its address keeps which car and which tab; in the menu after «Устройства», on a phone under «Ещё»; a role must be given it', async () => {
  const { decode, encode, repair } = await import('../src/runtime/route.ts'), { splitBar } = await import('../src/ui/shell-logic.ts'), { SECTIONS } = await import('../src/model/kinds.ts'), { ACCESS_SECTIONS, DEFAULT_ROLES } = await import('../src/model/access.ts');
  assert.ok((SECTIONS as readonly string[]).includes('car'));
  const v = decode('#car?device=c1&filter=charge'); assert.deepEqual(v, { section: 'car', room: null, device: 'c1', filter: 'charge' }); assert.equal(encode(v), '#car?device=c1&filter=charge');
  const known = { sections: ['home', 'rooms', 'setup', 'systems', 'car'], systems: ['systems'], allSystems: ['systems', 'climate', 'cleaning', 'camera'], rooms: [] };
  assert.equal(repair(v, { ...known, sheet: true }), null, 'a car that exists stays in the address');
  assert.deepEqual(repair(v, { ...known, sheet: false }), { ...v, device: null }, 'a car that is gone: the page of the first one, the tab kept');
  assert.deepEqual(repair(v, { ...known, sections: ['home', 'rooms', 'setup', 'systems'], sheet: false }), { section: 'home', room: null, device: null, filter: null }, 'no car in the house (or the page hidden): Home');
  assert.deepEqual(splitBar(['home', 'rooms', 'lights', 'systems', 'car', 'energy', 'security', 'setup']), { bar: ['home', 'rooms', 'lights', 'systems'], more: ['car', 'energy', 'security', 'setup'] });
  assert.ok((ACCESS_SECTIONS as readonly string[]).includes('car')); assert.ok(DEFAULT_ROLES.manager.sections.includes('car' as never)); assert.ok(!DEFAULT_ROLES.guest.sections.includes('car' as never));
  const app = readFileSync(new URL('../src/ui/app.tsx', import.meta.url), 'utf8');
  assert.match(app, /s === 'car' \? familyCards\('car'\)\.length > 0 : false/, 'the page is there only while the house has a complete car card');
  assert.match(app, /readSecurity\(houseOnly, config\)/, 'the car’s doors and windows are not read by the house’s guard');
  assert.match(app, /sheet: sheetOpen \|\| familyPick/, 'the car in the address is not a sheet that failed to open');
  assert.match(app, /viewNow\.current\.device && !familyPickNow\.current\) closeSheet\(\)/, 'Escape on the page does not drop the car that is shown');
  assert.match(app, /onTab=\{tab => swap\(\{ section: 'car', device: familyPick \? view\.device : null, filter: tab \}\)\}/, 'a tab is the same history entry and keeps the car');
});
