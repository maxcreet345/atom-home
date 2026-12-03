// The car family (src/appliances/car.*): a Tesla Model Y through Teslemetry. Every entity here is SYNTHESISED (made-up ids, places and numbers):
// the profile must find its fields by the integration's own suffixes whatever the car is called in a house, in both modes of the integration —
// polling (92 entities) and streaming (94 enabled ones, 106 more a house may switch on) — and keep reading when the mode changes under a card.
// The house's real dumps (private/fixtures, never in git) are read by two tests near the end, when they are there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Registry, EntityRow, StateRow } from '../src/model/registry.ts';
import { devicesFor, suggestBindings, instanceView, instanceClaims, normaliseInstances, profileById, candidates, loudLost, PROFILES, type ProfileInstance } from '../src/model/card-catalog.ts';
import { family, readCar, readCarBound, carBindings, depict, carPhotos, statusLine, captionLine, fullText, whenText, dayText, dayGap, clock, placeText, chargingText, spanText, agoText, barTone, statusWord, historyItems, journalOf, journalText, pressureText, carNum,
  CHARGING_STATES, SENTRY_STATES, RELAY_ROLES, JOURNAL_ROLES, type Picture } from '../src/appliances/car.profiles.ts';
import { setHouseZone } from '../src/runtime/zone.ts';
import { familyOf } from '../src/appliances/profiles.ts';
import { translator } from '../src/i18n/index.ts';
import { words_car } from '../src/i18n/words-car.ts';

// the house's clock is pinned: «today» and «tomorrow» are the house's days, and the tests must say the same on a machine in any zone
setHouseZone('UTC');
const P = profileById('tesla.model_y')!, t = translator('ru');
const NOW = Date.parse('2026-12-01T16:05:00Z'), iso = (ms: number) => new Date(ms).toISOString();
/** role → [domain, the integration's key]: what every field must bind to while the car is POLLED. Written out, not derived from the profile. */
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
/** The fields polling has and streaming has not: their entities are gone from Home Assistant when the integration changes the car's mode. */
const POLL_ONLY = ['userPresent', 'power', 'overheatActive', 'precond', 'tireWarnFl', 'tireWarnFr', 'tireWarnRl', 'tireWarnRr', 'dashcam'];
/** The same table while the car is STREAMED (Fleet Telemetry): four facts under another name, eleven fields of its own. */
const STREAM_WANT: Record<string, [string, string]> = { ...Object.fromEntries(Object.entries(WANT).filter(([role]) => !POLL_ONLY.includes(role))),
  range: ['sensor', 'rated_range'], driverTemp: ['sensor', 'left_temperature_request'], passengerTemp: ['sensor', 'right_temperature_request'], tripCharging: ['binary_sensor', 'supercharger_session_trip_planner'],
  hvacState: ['sensor', 'hvac_power_state'], tireSoft: ['sensor', 'tire_pressure_soft_warnings'], tireHard: ['sensor', 'tire_pressure_hard_warnings'], seatOccupied: ['binary_sensor', 'driver_seat_occupied'], energyLeft: ['sensor', 'energy_remaining'],
  sentryState: ['sensor', 'sentry_mode'], atHome: ['binary_sensor', 'located_at_home'], atWork: ['binary_sensor', 'located_at_work'], wifi: ['binary_sensor', 'wi_fi'], cellular: ['binary_sensor', 'cellular'], guest: ['switch', 'guest_mode'],
};
/** What Home Assistant marks `diagnostic` in this integration (most of it): the catalog offers such an entity only to a `parameter` field. */
const DIAG = new Set(['cellular', 'wi_fi', 'energy_remaining', 'hvac_power_state', 'left_temperature_request', 'right_temperature_request', 'rated_range', 'tire_pressure_hard_warnings', 'tire_pressure_soft_warnings', 'battery_heater', 'cabin_overheat_protection_active', 'charge_cable', 'dashcam', 'preconditioning', 'preconditioning_enabled', 'rear_defroster', 'scheduled_charging_pending', 'trip_charging', 'location', 'route',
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
/** The streamed car: what polling alone has is gone, the rest is the same, and these are its own (state and attributes as Teslemetry gives them). */
const STREAM_ONLY: Record<string, [string, Record<string, unknown>?]> = {
  'sensor.rated_range': ['280.6', num('km', 'distance')], 'sensor.left_temperature_request': ['20.5', num('°C', 'temperature')], 'sensor.right_temperature_request': ['22.0', num('°C', 'temperature')],
  'sensor.hvac_power_state': ['off', { options: ['off', 'on', 'precondition', 'overheat_protection'], device_class: 'enum' }],
  'sensor.tire_pressure_soft_warnings': ['unknown', { unit_of_measurement: 'warnings' }], 'sensor.tire_pressure_hard_warnings': ['unknown', { unit_of_measurement: 'warnings' }],
  'binary_sensor.supercharger_session_trip_planner': ['off'], 'binary_sensor.driver_seat_occupied': ['off'], 'sensor.energy_remaining': ['44.7', num('kWh', 'energy_storage')],
  'sensor.sentry_mode': ['off', { options: [...SENTRY_STATES], device_class: 'enum' }], 'binary_sensor.located_at_home': ['off'], 'binary_sensor.located_at_work': ['off'],
  'binary_sensor.wi_fi': ['off', { device_class: 'connectivity' }], 'binary_sensor.cellular': ['on', { device_class: 'connectivity' }], 'switch.guest_mode': ['off'],
};
const STREAM_BASE: Record<string, [string, Record<string, unknown>?]> = { ...Object.fromEntries(Object.entries(BASE).filter(([k]) => !Object.entries(WANT).some(([role, [d, key]]) => `${d}.${key}` === k && (POLL_ONLY.includes(role) || STREAM_WANT[role][1] !== key)))), ...STREAM_ONLY };
/** What else streaming registers and leaves switched off (the integration's own names, 2026): 106 diagnostics of the drive and the driver aids. A
 * house may switch any of them on, and several end like a field of the card (`…_axle_speed`, `…_dc_charging_power`, `…_defrost_for_preconditioning`). */
const STREAM_OFF: Record<string, string> = {
  binary_sensor: 'automatic_blind_spot_camera automatic_emergency_braking_off blind_spot_collision_warning_chime bms_full_charge brake_pedal charge_enable_request charge_port_cold_weather_mode dc_to_dc_converter defrost_for_preconditioning drive_rail driver_seat_belt_warning emergency_lane_departure_avoidance european_vehicle fast_charger_present guest_mode_enabled hazard_lights high_beams homelink_nearby hvac_auto_mode located_at_favorite offroad_lightbar pin_to_drive_enabled rear_display_hvac remote_start right_hand_drive seat_vent_enabled service_mode speed_limited wiper_heat gps_state high_voltage_interlock_loop_fault',
  device_tracker: 'origin',
  sensor: 'bms_state brake_pedal_position brick_voltage_max brick_voltage_min cruise_follow_distance cruise_set_speed current_speed_limit dc_charging_energy_in dc_charging_power drive_unit_torque estimated_hours_to_charge_termination forward_collision_warning gps_heading guest_mode_mobile_access homelink_devices hvac_fan_speed hvac_fan_speed_setting isolation_resistance lane_departure_avoidance lateral_acceleration lifetime_energy_gained_regen lifetime_energy_used longitudinal_acceleration miles_since_reset module_temperature_maximum module_temperature_minimum pack_current pack_voltage paired_phone_key_and_key_fob_quantity pedal_position powershare_hours_left powershare_instantaneous_power powershare_status powershare_stop_reason powershare_type scheduled_charging_mode secondary_drive_unit_torque self_driving_miles_since_reset software_update_expected_duration speed_limit_warning tonneau_tent_mode turn_signal '
    + ['front', 'rear', 'rear_left', 'rear_right'].flatMap(x => [`${x}_drive_inverter`, ...['axle_speed', 'battery_voltage', 'heatsink_temperature', 'motor_current', 'temperature'].map(k => `${x}_drive_inverter_${k}`), `${x}_drive_unit_actual_torque`, `${x}_drive_unit_stator_temperature`]).join(' '),
};
const OFF_KEYS = Object.entries(STREAM_OFF).flatMap(([d, list]) => list.split(' ').map(k => `${d}.${k}`));
const RELAY: Record<string, [string, Record<string, unknown>?]> = {
  'sensor.board_ch4_power': ['3.2', num('W', 'power')], 'sensor.board_ch4_current': ['0.02', num('A', 'current')], 'sensor.board_ch4_voltage': ['229.8', num('V', 'voltage')],
  'sensor.board_ch4_energy_today': ['6.5', num('kWh', 'energy', 'total_increasing')], 'switch.board_ch4': ['on'],
};
const row = (id: string, device: string | null, platform: string, category: EntityRow['entity_category'] = null, disabled: string | null = null): EntityRow => ({ entity_id: id, device_id: device, area_id: null, name: null, original_name: id, platform, entity_category: category, disabled_by: disabled, hidden_by: null });
const state = (s: string, a: Record<string, unknown> = {}, at = NOW - 60_000): StateRow => ({ state: s, attributes: a, last_changed: iso(at), last_updated: iso(at) });
/** A house with one car called `prefix` and a metering channel that feeds its charger. `mode`: how Teslemetry keeps the car. `extras` (streaming):
 * its 106 other entities as Home Assistant has them — switched off (`off`, a real house) or every one switched on (`on`). `account`: where the
 * two command-quota sensors stand — on the account's own device, or on no device at all (both are seen in real houses). */
function house(prefix = 'garage_ev', mode: 'poll' | 'stream' = 'poll', { extras = 'none' as 'none' | 'off' | 'on', account = 'device' as 'device' | 'none' } = {}): Registry {
  const reg: Registry = { areas: [{ area_id: 'yard', name: 'Двор' }], devices: [{ id: 'cardev', name: 'Test Car', model: 'Model Y', model_id: 'Y', manufacturer: 'Tesla', area_id: 'yard' }, { id: 'boarddev', name: 'Board', model: 'SPM', manufacturer: 'X', area_id: 'yard' }, ...(account === 'device' ? [{ id: 'acctdev', name: 'Teslemetry', model: null, manufacturer: 'Teslemetry', area_id: null }] : [])], entities: [], states: {} };
  for (const [k, [s, a]] of Object.entries(mode === 'stream' ? STREAM_BASE : BASE)) { const [d, key] = k.split('.'), id = `${d}.${prefix}_${key}`; reg.entities.push(row(id, /^command_/.test(key) ? (account === 'device' ? 'acctdev' : null) /* the quota is the account's, not the car's */ : 'cardev', 'teslemetry', diagnostic(key) ? 'diagnostic' : null)); reg.states[id] = state(s, a); }
  if (extras !== 'none') for (const k of OFF_KEYS) { const [d, key] = k.split('.'), id = `${d}.${prefix}_${key}`; reg.entities.push(row(id, 'cardev', 'teslemetry', 'diagnostic', extras === 'off' ? 'integration' : null)); if (extras === 'on') reg.states[id] = state('1'); }
  for (const [id, [s, a]] of Object.entries(RELAY)) { reg.entities.push(row(id, 'boarddev', 'tasmota')); reg.states[id] = state(s, a); }
  return reg;
}
const full = (prefix = 'garage_ev', want = WANT) => Object.fromEntries(Object.entries(want).map(([role, [d, k]]) => [role, `${d}.${prefix}_${k}`]));
const RELAY_BIND = { relayPower: 'sensor.board_ch4_power', relayCurrent: 'sensor.board_ch4_current', relayVoltage: 'sensor.board_ch4_voltage', relayToday: 'sensor.board_ch4_energy_today', relaySwitch: 'switch.board_ch4' };
const B = { ...full(), ...RELAY_BIND }, SB = { ...full('garage_ev', STREAM_WANT), ...RELAY_BIND };
/** the house with some states changed: `key` is `domain.key` of the car, or a whole entity id of another device */
function withStates(over: Record<string, string | [string, Record<string, unknown>]>, reg = house()): Registry {
  const out = structuredClone(reg);
  for (const [k, v] of Object.entries(over)) { const id = out.states[k] ? k : k.replace('.', '.garage_ev_'), [s, a] = Array.isArray(v) ? v : [v, undefined]; out.states[id] = { ...out.states[id], state: s, attributes: { ...out.states[id].attributes, ...(a ?? {}) } }; }
  return out;
}
const read = (over: Record<string, string | [string, Record<string, unknown>]> = {}, b: Record<string, string> = B, online = true) => readCar(withStates(over), b, NOW, online);
/** the streamed car, read by a card bound in streaming */
const readS = (over: Record<string, string | [string, Record<string, unknown>]> = {}, b: Record<string, string> = SB) => readCar(withStates(over, house('garage_ev', 'stream')), b, NOW);
const HOME_CHARGE = { 'device_tracker.location': 'home', 'sensor.charging': 'charging', 'binary_sensor.charge_cable': 'on', 'switch.charge': 'on', 'cover.charge_port_door': 'open', 'sensor.charger_power': '7', 'sensor.charger_voltage': '231', 'sensor.charger_current': '32',
  'sensor.charge_rate': '38', 'sensor.time_to_full_charge': iso(NOW + (4 * 60 + 10) * 60_000), 'sensor.board_ch4_power': '7360', 'sensor.board_ch4_current': '32.1' };

test('the profile: a Tesla Model Y under «Автомобиль», the car’s fields of both modes (92 polled, 94 streamed, 103 in all) and five of the home relay', () => {
  assert.ok(P && P.category === 'car' && P.renderer === 'appliance' && P.card === 'car' && P.anchor === 'battery' && P.integration?.platform === 'teslemetry');
  assert.deepEqual(P.models, ['Model Y']); assert.deepEqual(P.places, ['home', 'room']);
  assert.equal(Object.keys(WANT).length, 92); assert.equal(Object.keys(BASE).length, 92); assert.equal(Object.keys(STREAM_WANT).length, 94); assert.equal(Object.keys(STREAM_BASE).length, 94); assert.equal(OFF_KEYS.length, 106);
  const own = P.roles.filter(r => !r.plug), relay = P.roles.filter(r => r.plug);
  assert.deepEqual(own.map(r => r.id).sort(), [...new Set([...Object.keys(WANT), ...Object.keys(STREAM_WANT)])].sort(), 'one field per fact the integration tells, in either mode'); assert.equal(own.length, 103);
  // the integration may take any of the car's entities away by itself; the relay is the installer's own choice, and the main field is required
  assert.ok(own.every(r => r.fleeting)); assert.ok(relay.every(r => !r.fleeting));
  assert.deepEqual(own.filter(r => r.source !== 'own').map(r => r.id), ['quota', 'credits'], 'the command quota is on the account’s device: found by the car’s name, not by its device');
  assert.deepEqual(relay.map(r => r.id), RELAY_ROLES.map(r => r.id)); assert.equal(relay.length, 5);
  assert.deepEqual(P.roles.filter(r => r.required).map(r => r.id), ['battery'], 'only the main field is required');
  // nothing of the car is a «metric»: its kW must not be counted in the house's energy (app.tsx energyDevices reads the metrics)
  assert.ok(P.roles.every(r => r.as !== 'metric'));
  assert.equal(familyOf('car')?.id, 'car');
  assert.match(readFileSync(new URL('../src/appliances/car.tsx', import.meta.url), 'utf8'), /export const ui: ApplianceUi = \{ id: 'car', Sheet: CarSheet, Tile: CarTile, tileSpan: \{ w: 2, h: 2 \}, Page: CarPage, section: 'car' \}/, 'its own tile, two by two, and its own page');
  for (const lang of ['ru', 'ro', 'en'] as const) { const tr = translator(lang); for (const r of P.roles) { const s = tr(r.labelKey as never); assert.ok(s && s !== r.labelKey, `${lang}: ${r.labelKey}`); } assert.notEqual(tr(P.titleKey as never), P.titleKey); assert.notEqual(tr(P.descKey as never), P.descKey); }
});
for (const prefix of ['garage_ev', 'model_y', 'my_tesla_power']) test(`the binding table, polling: every field finds exactly its own entity (the car is called «${prefix}»)`, () => {
  const reg = house(prefix), found = devicesFor(reg, P);
  assert.equal(found.length, 1); assert.equal(found[0].id, 'cardev');
  const b = suggestBindings(reg, P, 'cardev');
  for (const [role, [d, k]] of Object.entries(WANT)) assert.equal(b[role], `${d}.${prefix}_${k}`, role);
  assert.equal(Object.keys(b).length, 92, 'nothing else is bound'); for (const role of Object.keys(STREAM_WANT)) if (!(role in WANT)) assert.equal(b[role], undefined, `${role} is streaming’s own`);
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
for (const prefix of ['garage_ev', 'my_tesla_speed']) for (const extras of ['off', 'on'] as const) test(`the binding table, streaming: every field finds exactly its own entity (the car is called «${prefix}», the other 106 entities ${extras === 'off' ? 'switched off as they come' : 'all switched on'})`, () => {
  const reg = house(prefix, 'stream', { extras }), found = devicesFor(reg, P);
  assert.equal(found.length, 1); assert.equal(reg.entities.filter(e => e.platform === 'teslemetry').length, 200);
  const b = suggestBindings(reg, P, 'cardev');
  for (const [role, [d, k]] of Object.entries(STREAM_WANT)) assert.equal(b[role], `${d}.${prefix}_${k}`, role);
  assert.equal(Object.keys(b).length, 94, 'nothing else is bound'); assert.equal(new Set(Object.values(b)).size, 94, 'one entity is one field’s');
  for (const role of POLL_ONLY) assert.equal(b[role], undefined, `${role}: streaming has no such entity, and no other one is taken for it`);
  for (const r of RELAY_ROLES) assert.equal(b[r.id], undefined, r.id);
  // every field is offered its own entity alone as «the one»: none of the 200 ends like another field's
  for (const r of P.roles.filter(x => !x.plug && STREAM_WANT[x.id])) assert.deepEqual(candidates(reg, r, { deviceId: 'cardev' }).filter(c => c.exact).map(c => c.id), [`${STREAM_WANT[r.id][0]}.${prefix}_${STREAM_WANT[r.id][1]}`], r.id);
});
test('bindings never cross: the same ending in two domains, a longer name that ends like a shorter one, the two kinds of tyre sensors, «at home» and the tracker', () => {
  const reg = house('garage_ev', 'stream', { extras: 'on' }), b = suggestBindings(reg, P, 'cardev'), poll = suggestBindings(house(), P, 'cardev');
  assert.equal(b.chargeRate, 'sensor.garage_ev_charge_rate'); assert.equal(poll.chargeRate, 'sensor.garage_ev_charge_rate', 'the same field in both modes');
  assert.deepEqual([b.sentry, b.sentryState], ['switch.garage_ev_sentry_mode', 'sensor.garage_ev_sentry_mode'], 'the switch is the control, the sensor its word');
  assert.deepEqual([b.cable, b.cableType, b.cableLock, b.lock], ['binary_sensor.garage_ev_charge_cable', 'sensor.garage_ev_charge_cable', 'lock.garage_ev_charge_cable_lock', 'lock.garage_ev_lock']);
  assert.deepEqual([b.tireFl, b.tireRr, b.tireSoft, b.tireHard], ['sensor.garage_ev_tire_pressure_front_left', 'sensor.garage_ev_tire_pressure_rear_right', 'sensor.garage_ev_tire_pressure_soft_warnings', 'sensor.garage_ev_tire_pressure_hard_warnings']);
  assert.deepEqual([poll.tireRl, poll.tireWarnRl], ['sensor.garage_ev_tire_pressure_rear_left', 'binary_sensor.garage_ev_tire_pressure_warning_rear_left']);
  assert.deepEqual([b.location, b.route, b.atHome, b.atWork], ['device_tracker.garage_ev_location', 'device_tracker.garage_ev_route', 'binary_sensor.garage_ev_located_at_home', 'binary_sensor.garage_ev_located_at_work']);
  assert.deepEqual([b.guest, b.valet], ['switch.garage_ev_guest_mode', 'switch.garage_ev_valet_mode']); assert.ok(!Object.values(b).includes('binary_sensor.garage_ev_guest_mode_enabled'));
  assert.deepEqual([b.speed, b.chargerPower, b.precondEnabled, b.power, b.precond], ['sensor.garage_ev_speed', 'sensor.garage_ev_charger_power', 'binary_sensor.garage_ev_preconditioning_enabled', undefined, undefined], 'an inverter’s speed, a DC charger’s power and «defrost for preconditioning» are nobody’s');
  assert.deepEqual([b.range, b.rangeIdeal, b.rangeEst, b.energyLeft, b.energyAdded], ['sensor.garage_ev_rated_range', 'sensor.garage_ev_ideal_battery_range', 'sensor.garage_ev_estimate_battery_range', 'sensor.garage_ev_energy_remaining', 'sensor.garage_ev_charge_energy_added']);
});
test('the command quota stands with the account, on no HA device at all: found by the car’s name all the same, kept off the lists, never «lost»', () => {
  for (const mode of ['poll', 'stream'] as const) { const reg = house('garage_ev', mode, { account: 'none' }), b = suggestBindings(reg, P, 'cardev');
    assert.equal(reg.entities.find(e => e.entity_id === 'sensor.garage_ev_command_credits')?.device_id, null);
    assert.deepEqual([b.quota, b.credits], ['sensor.garage_ev_command_quota_used', 'sensor.garage_ev_command_credits'], mode); assert.equal(Object.keys(b).length, mode === 'poll' ? 92 : 94);
    const inst: ProfileInstance = { profileId: P.id, profileVersion: P.version, deviceId: 'cardev', bindings: b, placement: ['home'] }, v = instanceView(reg, 'c1', inst)!;
    assert.deepEqual(v.lost, []); assert.ok(instanceClaims(reg, { c1: inst }).has(b.quota)); assert.ok(instanceClaims(reg, { c1: inst }).has(b.credits));
    const r = readCar(reg, b, NOW); assert.equal(r.quota, 12); assert.equal(r.credits, 40); assert.ok(r.has('quota') && r.has('credits'));
    // a second car of the account, its quota with no device either: each car keeps its own
    const two = structuredClone(reg); for (const k of ['command_quota_used', 'command_credits']) { const id = `sensor.other_car_${k}`; two.entities.push(row(id, null, 'teslemetry')); two.states[id] = state('1', num('%', '')); }
    assert.equal(suggestBindings(two, P, 'cardev').credits, 'sensor.garage_ev_command_credits'); }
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
  // the reading itself is watched (`readCarBound`), after the bindings were settled: `carBindings` looks at every field, which proves nothing
  for (const [reg, b] of [[house(), B], [house('garage_ev', 'stream'), SB]] as const) { const seen = new Set<string>(), spy = new Proxy(carBindings(reg, b), { get: (o, k) => { if (typeof k === 'string') seen.add(k); return Reflect.get(o, k); } });
    readCarBound(reg, spy, NOW);
    assert.deepEqual(P.roles.map(r => r.id).filter(id => !seen.has(id)), []); }
  assert.equal(carBindings(house(), B), B, 'nothing gone: the stored bindings themselves');
});
test('parked: locked, awake, where it stands, the temperatures; nothing open, no colour', () => {
  const r = read();
  assert.equal(r.link, 'online'); assert.equal(statusWord(r), 'parked'); assert.equal(r.soc, 62); assert.equal(r.usable, 61); assert.equal(r.range, 281.4); assert.equal(r.rangeUnit, 'km');
  assert.equal(r.locked, true); assert.deepEqual(r.open, []); assert.equal(r.tone, 'none'); assert.equal(r.picture, 'closed'); assert.deepEqual(r.tags, []);
  assert.deepEqual(r.place, { kind: 'zone', zone: 'Test Yard' }); assert.equal(r.isCharging, false); assert.equal(r.kw, null); assert.equal(r.kwSource, null);
  assert.equal(statusLine(r, NOW, t, 'ru'), 'Стоит · Test Yard');
  assert.deepEqual(captionLine(r, NOW, t, 'ru'), { bolt: false, lead: '', rest: 'В салоне 8,4° · на улице −2,5°' }); // EC-12: the typographic minus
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
  const at = '20:15'; // the house's clock (pinned above), whatever zone the tests run in
  assert.equal(clock(NOW + 250 * 60_000, 'ru'), at);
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
  const at = '16:39';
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
test('the streamed car: the same facts from its own entities — range, the two set temperatures, «trip charging», the kWh in the battery, a charge that is no whole number', () => {
  const r = readS();
  assert.equal(r.link, 'online'); assert.equal(r.range, 280.6); assert.equal(r.rangeUnit, 'km'); assert.equal(r.driverTemp, 20.5); assert.equal(r.passengerTemp, 22); assert.equal(r.tripCharging, false); assert.equal(r.energyLeft, 44.7);
  assert.equal(readS({ 'binary_sensor.supercharger_session_trip_planner': 'on' }).tripCharging, true); assert.equal(readS({ 'sensor.energy_remaining': ['44700', { unit_of_measurement: 'Wh' }] }).energyLeft, 44.7);
  // what streaming does not tell is not there, and is not made up
  for (const role of POLL_ONLY) assert.equal(r.has(role), false, role); assert.equal(r.power, null); assert.equal(r.dashcam, null);
  // the charge comes with three decimals: a whole percent everywhere it is said, the fraction kept for the bar
  const f = readS({ 'sensor.battery_level': '37.618', 'sensor.usable_battery_level': '36.402' }); assert.equal(f.soc, 37.618);
  assert.equal(carNum(f.soc, 'ru'), '38'); assert.equal(carNum(f.usable, 'ru'), '36'); assert.equal(family.tileLine!(withStates({ 'sensor.battery_level': '37.618' }, house('garage_ev', 'stream')), { profileId: P.id, profileVersion: '1.0.0', bindings: SB, placement: [] }, t, 'ru'), 'Стоит · Test Yard · 38\u00a0%');
  assert.equal(barTone(readS({ 'sensor.battery_level': '19.6' })), 'low', 'under a fifth is «low» by the reading itself, not by the rounded figure');
  // connectivity and the guest mode
  assert.deepEqual([r.wifi, r.cellular, r.guest], [false, true, false]); assert.equal(readS({ 'switch.guest_mode': 'on', 'binary_sensor.wi_fi': 'unavailable' }).guest, true); assert.equal(readS({ 'binary_sensor.wi_fi': 'unavailable' }).wifi, null);
});
test('the cabin’s machine: «прогрев идёт» and «защита от перегрева работает» from polling’s yes/no sensors or from streaming’s one list', () => {
  assert.deepEqual([read().precond, read().overheat.active], [false, false]);
  assert.equal(read({ 'binary_sensor.preconditioning': 'on' }).precond, true); assert.equal(read({ 'binary_sensor.cabin_overheat_protection_active': 'on' }).overheat.active, true);
  const by = (v: string) => { const r = readS({ 'sensor.hvac_power_state': v }); return [r.precond, r.overheat.active]; };
  assert.deepEqual(by('off'), [false, false]); assert.deepEqual(by('on'), [false, false], 'the climate simply working is neither'); assert.deepEqual(by('precondition'), [true, false]); assert.deepEqual(by('overheat_protection'), [false, true]);
  assert.deepEqual(by('unavailable'), [null, null]); assert.deepEqual(by('unknown'), [null, null]);
  // a card that has neither: «—», the page draws no such line
  const bare = readS({}, Object.fromEntries(Object.entries(SB).filter(([k]) => k !== 'hvacState'))); assert.deepEqual([bare.precond, bare.overheat.active, bare.has('hvacState')], [null, null, false]);
});
test('tyre warnings from the two counters: «unknown», nothing and 0 are no warning; a count or a word is one, and names no wheel; the urgent one is said stronger', () => {
  const calm = readS(); assert.deepEqual([calm.tireWarn, calm.tireAlert, calm.tireKnown], [false, null, true]); assert.ok(calm.tires.length === 4 && calm.tires.every(x => x.warn === null && x.pressure !== null));
  for (const v of ['unknown', '', '0', '0.0', 'none']) assert.equal(readS({ 'sensor.tire_pressure_soft_warnings': v, 'sensor.tire_pressure_hard_warnings': v }).tireWarn, false, `«${v}»`);
  for (const v of ['1', '3', '2.0', 'rear_left']) { const r = readS({ 'sensor.tire_pressure_soft_warnings': v }); assert.deepEqual([r.tireWarn, r.tireAlert], [true, 'soft'], `«${v}»`); assert.ok(r.tires.every(x => x.warn === null), 'no wheel is blamed'); }
  assert.equal(readS({ 'sensor.tire_pressure_hard_warnings': '1' }).tireAlert, 'hard'); assert.equal(readS({ 'sensor.tire_pressure_soft_warnings': '2', 'sensor.tire_pressure_hard_warnings': '1' }).tireAlert, 'hard', 'the stronger one wins');
  // silent counters tell nothing: neither a warning nor «in order»
  const silent = readS({ 'sensor.tire_pressure_soft_warnings': 'unavailable', 'sensor.tire_pressure_hard_warnings': 'unavailable' }); assert.deepEqual([silent.tireWarn, silent.tireAlert, silent.tireKnown], [false, null, false]);
  // a low figure alone is still no warning, and the polled car's per-wheel sensors keep naming the wheel
  assert.equal(readS({ 'sensor.tire_pressure_rear_left': '2.1' }).tireWarn, false); const wheel = read({ 'binary_sensor.tire_pressure_warning_rear_left': 'on' }); assert.deepEqual([wheel.tireWarn, wheel.tireAlert, wheel.tireKnown], [true, null, true]);
  for (const lang of ['ru', 'ro', 'en'] as const) { const tr = translator(lang), soft = tr('car.tires.soft' as never), hard = tr('car.tires.hard' as never); assert.ok(soft && hard && soft !== hard && !/^car\./.test(soft)); }
  assert.match(t('car.tires.soft' as never), /^Есть предупреждение по шинам/); assert.match(t('car.tires.hard' as never), /^Срочное предупреждение/);
});
test('«в машине»: the car’s own word when polled; streamed, only whether the driver’s seat is taken — and it is said so', () => {
  assert.deepEqual([read().userPresent, read().userBy], [false, 'car']); assert.deepEqual([read({ 'binary_sensor.user_present': 'on' }).userPresent, read({ 'binary_sensor.user_present': 'unavailable' }).userBy], [true, null]);
  assert.deepEqual([readS().userPresent, readS().userBy], [false, 'seat']); assert.equal(readS({ 'binary_sensor.driver_seat_occupied': 'on' }).userPresent, true);
});
test('the guard’s word where the car tells more than on and off; where the car is by the tracker, the car’s own «at home» and «at work» only where the tracker is silent', () => {
  assert.deepEqual([read().sentry, read().sentryState], [false, null]);
  for (const s of SENTRY_STATES) { const r = readS({ 'switch.sentry_mode': s === 'off' ? 'off' : 'on', 'sensor.sentry_mode': s }); assert.equal(r.sentryState, s); assert.equal(r.sentry, s !== 'off'); for (const lang of ['ru', 'ro', 'en'] as const) assert.notEqual(translator(lang)(`car.sentry.s.${s}` as never), `car.sentry.s.${s}`); }
  assert.equal(readS({ 'sensor.sentry_mode': 'something_new' }).sentryState, null, 'a word the card does not know is not shown as one it does');
  // the switch is the control and its state the truth; with the sensor alone the guard is still read
  assert.equal(readS({ 'switch.sentry_mode': 'on', 'sensor.sentry_mode': 'off' }).sentry, true); assert.equal(readS({ 'sensor.sentry_mode': 'armed' }, Object.fromEntries(Object.entries(SB).filter(([k]) => k !== 'sentry'))).sentry, true);
  // the place: the car says «not at home» in its own navigator's terms while Home Assistant's tracker has it in the home zone — the tracker is right
  const home = readS({ 'device_tracker.location': 'home', 'binary_sensor.located_at_home': 'off' }); assert.deepEqual(home.place, { kind: 'home', zone: null });
  assert.deepEqual(readS({ 'binary_sensor.located_at_home': 'on' }).place, { kind: 'zone', zone: 'Test Yard' }, 'a zone of the house is not overruled');
  assert.deepEqual(readS({ 'device_tracker.location': 'not_home', 'binary_sensor.located_at_home': 'on' }).place, { kind: 'away', zone: null }, '«home» is the tracker’s to say: the relay’s power is the car’s only there');
  const work = readS({ 'device_tracker.location': 'not_home', 'binary_sensor.located_at_work': 'on' }); assert.deepEqual(work.place, { kind: 'work', zone: null }); assert.equal(placeText(work, t), 'Работа'); assert.equal(statusLine(work, NOW, t, 'ru'), 'Стоит · Работа');
  assert.deepEqual(readS({ 'device_tracker.location': 'unknown', 'binary_sensor.located_at_home': 'on' }).place, { kind: 'home', zone: null }); assert.equal(readS({ 'device_tracker.location': 'unknown' }).place, null);
  // charging at home, streamed: the relay's power is the speed, as when polled
  const chg = readS({ ...HOME_CHARGE, 'binary_sensor.located_at_home': 'off' }); assert.deepEqual([chg.isCharging, chg.kwSource, chg.kw], [true, 'relay', 7.36]);
});
test('the mode changes under a card (polling → streaming): it reads on by the other shape of the same facts, on the car’s own device, and nothing is commanded there', () => {
  const reg = house('garage_ev', 'stream', { extras: 'off' }), eff = carBindings(reg, B), healed = Object.keys(eff).filter(k => eff[k] !== B[k]).sort(), dropped = Object.keys(B).filter(k => !(k in eff)).sort();
  // the same field under streaming's name, and the twin of a fact that changed its shape — found on the device, they were never bound
  assert.deepEqual({ range: eff.range, driverTemp: eff.driverTemp, passengerTemp: eff.passengerTemp, tripCharging: eff.tripCharging }, { range: 'sensor.garage_ev_rated_range', driverTemp: 'sensor.garage_ev_left_temperature_request', passengerTemp: 'sensor.garage_ev_right_temperature_request', tripCharging: 'binary_sensor.garage_ev_supercharger_session_trip_planner' });
  assert.deepEqual({ hvacState: eff.hvacState, seatOccupied: eff.seatOccupied, tireSoft: eff.tireSoft, tireHard: eff.tireHard }, { hvacState: 'sensor.garage_ev_hvac_power_state', seatOccupied: 'binary_sensor.garage_ev_driver_seat_occupied', tireSoft: 'sensor.garage_ev_tire_pressure_soft_warnings', tireHard: 'sensor.garage_ev_tire_pressure_hard_warnings' });
  assert.deepEqual(healed, ['driverTemp', 'hvacState', 'passengerTemp', 'range', 'seatOccupied', 'tireHard', 'tireSoft', 'tripCharging']); assert.deepEqual(dropped, [...POLL_ONLY].sort(), 'what has no other shape is a function the card has not got now');
  // only readings are ever found: every one of them a sensor or a yes/no sensor, and each binding that can be commanded is the stored one or none
  for (const k of healed) assert.match(eff[k], /^(sensor|binary_sensor)\./, k);
  for (const r of P.roles) if (!r.domains.every(d => d === 'sensor' || d === 'binary_sensor') && eff[r.id]) assert.equal(eff[r.id], B[r.id], r.id);
  // streaming's own facts were never the card's: they come when the installer binds them (the form offers each)
  for (const k of ['energyLeft', 'sentryState', 'wifi', 'cellular', 'guest', 'atHome', 'atWork']) assert.equal(eff[k], undefined, k);
  assert.equal(carBindings(reg, eff), eff, 'settled once: the same again');
  const r = readCar(withStates({ 'sensor.hvac_power_state': 'precondition', 'sensor.tire_pressure_soft_warnings': '1', 'binary_sensor.driver_seat_occupied': 'on' }, reg), B, NOW);
  assert.deepEqual([r.range, r.driverTemp, r.passengerTemp, r.precond, r.overheat.active, r.tireAlert, r.userPresent, r.userBy, r.tripCharging], [280.6, 20.5, 22, true, false, 'soft', true, 'seat', false]);
  assert.equal(r.soc, 62); assert.equal(r.locked, true); assert.equal(r.link, 'online'); assert.equal(statusLine(r, NOW, t, 'ru'), 'Стоит · Test Yard');
  assert.deepEqual(historyItems(reg, eff).find(i => i.key === 'range')?.ids, ['sensor.garage_ev_rated_range'], 'the page’s history reads the same entity');
  // …and back (streaming → polling): the four warnings and the two yes/no sensors again
  const back = house(), eff2 = carBindings(back, SB);
  assert.deepEqual([eff2.range, eff2.driverTemp, eff2.tripCharging, eff2.precond, eff2.overheatActive, eff2.userPresent, eff2.tireWarnRl], ['sensor.garage_ev_battery_range', 'sensor.garage_ev_driver_temperature_setting', 'binary_sensor.garage_ev_trip_charging', 'binary_sensor.garage_ev_preconditioning', 'binary_sensor.garage_ev_cabin_overheat_protection_active', 'binary_sensor.garage_ev_user_present', 'binary_sensor.garage_ev_tire_pressure_warning_rear_left']);
  for (const k of ['hvacState', 'tireSoft', 'tireHard', 'seatOccupied', 'energyLeft', 'sentryState', 'wifi', 'cellular', 'guest', 'atHome', 'atWork']) assert.equal(eff2[k], undefined, k);
  assert.equal(eff2.power, undefined, 'drive power was never bound: not taken now'); assert.equal(readCar(back, SB, NOW).range, 281.4);
  // a control whose entity is gone is never looked for: the switch of another name on the same device stays untouched
  const odd = structuredClone(reg); odd.entities.push(row('switch.garage_ev_sentry_mode_2', 'cardev', 'teslemetry')); odd.states['switch.garage_ev_sentry_mode_2'] = state('on');
  const lostSwitch = carBindings(odd, { ...B, sentry: 'switch.garage_ev_gone_sentry_mode', lock: 'lock.garage_ev_gone_lock' }); assert.equal(lostSwitch.sentry, undefined); assert.equal(lostSwitch.lock, undefined);
  // an entity switched off in Home Assistant is gone to the card just the same, and two that fit are nobody's
  const offed = structuredClone(house()); offed.entities.find(e => e.entity_id === B.range)!.disabled_by = 'user'; assert.equal(carBindings(offed, B).range, undefined);
  const twoFit = structuredClone(reg); twoFit.entities.push(row('sensor.garage_ev_battery_range', 'cardev', 'teslemetry', 'diagnostic')); twoFit.states['sensor.garage_ev_battery_range'] = state('1', num('km', 'distance')); assert.equal(carBindings(twoFit, B).range, 'sensor.garage_ev_battery_range', 'the stored one is there again: it is read');
  // the car of another HA device is never read
  const other = structuredClone(reg); other.entities.push(row('sensor.second_rated_range', 'otherdev', 'teslemetry', 'diagnostic')); other.states['sensor.second_rated_range'] = state('5', num('km', 'distance')); other.entities = other.entities.filter(e => e.entity_id !== 'sensor.garage_ev_rated_range'); assert.equal(carBindings(other, B).range, undefined);
});
test('a mode change is no alarm: the notice over the card names no optional field of the car; a lost main field and a lost relay are still said; other families as before', () => {
  const reg = house('garage_ev', 'stream'), inst: ProfileInstance = { profileId: P.id, profileVersion: P.version, deviceId: 'cardev', bindings: B, placement: ['home'] }, v = instanceView(reg, 'c1', inst)!;
  assert.deepEqual([...v.lost].sort(), ['range', 'driverTemp', 'passengerTemp', 'tripCharging', ...POLL_ONLY].sort(), 'the form still marks each of the thirteen');
  assert.deepEqual(loudLost(v), [], 'and nothing is shouted over the card'); assert.deepEqual(v.incomplete, []);
  const noRelay = structuredClone(reg); noRelay.entities = noRelay.entities.filter(e => e.entity_id !== RELAY_BIND.relayPower); delete noRelay.states[RELAY_BIND.relayPower];
  assert.deepEqual(loudLost(instanceView(noRelay, 'c1', inst)!), ['relayPower'], 'the relay is the installer’s own choice: gone, it is said');
  const noMain = structuredClone(reg); noMain.entities = noMain.entities.filter(e => e.entity_id !== B.battery);
  assert.deepEqual(loudLost(instanceView(noMain, 'c1', inst)!), ['battery'], 'the main field is always said');
  // every other profile of the catalog: no field is marked, so each lost one is said as before
  for (const p of PROFILES.filter(x => x.card !== 'car')) assert.ok([...p.roles, ...(p.roomRoles ?? [])].every(r => !r.fleeting), p.id);
  const pur = profileById('xiaomi.airp4') ?? PROFILES.find(x => x.card !== 'car' && x.roles.some(r => !r.required))!, opt = pur.roles.find(r => !r.required)!;
  assert.deepEqual(loudLost({ profile: pur, lost: [opt.id, pur.anchor ?? pur.roles[0].id, 'room1.trv'] }), [opt.id, pur.anchor ?? pur.roles[0].id, 'room1.trv']);
});
test('a moment is said with its day: «в 22:15» today, «завтра в 06:40», further a short date — in the tile’s caption, the heroes, the cell and the route; ru, ro, en', () => {
  const tomorrow = Date.parse('2026-12-02T06:40:00Z'), later = Date.parse('2026-12-04T09:05:00Z'), ro = translator('ro'), en = translator('en');
  const at = (ms: number) => read({ ...HOME_CHARGE, 'number.charge_limit': '90', 'sensor.time_to_full_charge': iso(ms) });
  assert.equal(fullText(at(NOW + 250 * 60_000), NOW, t, 'ru'), 'до 90 % в 20:15 · через 4 ч 10 мин');
  assert.equal(fullText(at(tomorrow), NOW, t, 'ru'), 'до 90 % завтра в 06:40 · через 14 ч 35 мин'); assert.equal(fullText(at(later), NOW, t, 'ru'), 'до 90 % 4 дек. в 09:05 · через 65 ч');
  assert.equal(fullText(at(tomorrow), NOW, ro, 'ro'), 'până la 90 % mâine la 06:40 · peste 14 h 35 min'); assert.equal(fullText(at(later), NOW, ro, 'ro'), 'până la 90 % 4 dec. la 09:05 · peste 65 h');
  assert.equal(fullText(at(tomorrow), NOW, en, 'en'), 'to 90 % tomorrow at 06:40 · in 14 h 35 min'); assert.equal(fullText(at(later), NOW, en, 'en'), 'to 90 % 4 Dec at 09:05 · in 65 h');
  // the tile's caption carries the same words
  assert.deepEqual(captionLine(at(tomorrow), NOW, t, 'ru'), { bolt: true, lead: '7,4\u00a0кВт', rest: 'до 90 % завтра в 06:40 · через 14 ч 35 мин' });
  assert.equal(whenText(NOW + 60_000, NOW, t, 'ru'), 'в 16:06'); assert.equal(whenText(tomorrow, NOW, t, 'ru'), 'завтра в 06:40'); assert.equal(whenText(later, NOW, en, 'en'), '4 Dec at 09:05');
  assert.deepEqual([dayText(NOW + 60_000, NOW, t, 'ru'), dayText(tomorrow, NOW, t, 'ru'), dayText(later, NOW, t, 'ru'), dayText(tomorrow, NOW, ro, 'ro'), dayText(later, NOW, ro, 'ro')], [null, 'завтра', '4 дек.', 'mâine', '4 dec.']);
  // arriving tomorrow: the route's line says the day too
  const trip = read({ 'sensor.shift_state': 'd', 'sensor.speed': '90', 'sensor.destination': 'Far Town', 'sensor.time_to_arrival': iso(tomorrow), 'sensor.distance_to_arrival': '640' });
  assert.equal(statusLine(trip, NOW, t, 'ru'), 'Едет · Far Town завтра в 06:40'); assert.equal(statusLine(trip, NOW, en, 'en'), 'Driving · Far Town tomorrow at 06:40');
  // the day is the house's calendar day, not twenty-four hours: ten to midnight → ten past is tomorrow; ten past midnight → ten to midnight is today
  try { setHouseZone('Etc/GMT-5');
    const lateEve = Date.parse('2026-12-01T18:50:00Z') /* 23:50 by the house */, pastMidnight = Date.parse('2026-12-01T19:10:00Z') /* 00:10 */, nextEve = Date.parse('2026-12-02T18:50:00Z') /* 23:50 the same day */;
    assert.equal(dayGap(pastMidnight, lateEve), 1); assert.equal(whenText(pastMidnight, lateEve, t, 'ru'), 'завтра в 00:10');
    assert.equal(dayGap(nextEve, pastMidnight), 0); assert.equal(whenText(nextEve, pastMidnight, t, 'ru'), 'в 23:50');
    assert.equal(dayGap(nextEve, lateEve), 1); assert.equal(dayGap(Date.parse('2026-12-03T19:10:00Z'), lateEve), 3); assert.equal(dayText(Date.parse('2026-12-31T19:10:00Z'), lateEve, t, 'ru'), '1 янв.');
  } finally { setHouseZone('UTC'); }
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
  // «Настроить карточку» writes the card anew from its form: what the form does not edit (these pictures) must stay with the card
  const form = readFileSync(new URL('../src/ui/catalog.tsx', import.meta.url), 'utf8');
  assert.match(form, /const kept = editing \? Object\.fromEntries\(Object\.entries\(editing\)\.filter\(\(\[k\]\) => !FORM_FIELDS\.has\(k\)\)\) : \{\};\s+all\[id\] = \{ \.\.\.kept, \.\.\.draft,/); assert.ok(!/FORM_FIELDS = new Set\(\[[^\]]*'photos'/.test(form));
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
  assert.ok(JOURNAL_ROLES.every(r => r in WANT && r in STREAM_WANT), 'the journal reads fields both modes have');
  // the streamed car: the kWh in the battery is a reading too, the two counters of warnings are not numbers to draw
  const s = historyItems(house('garage_ev', 'stream'), SB), sby = Object.fromEntries(s.map(i => [i.key, i]));
  assert.deepEqual([sby.energyLeft.group, sby.energyLeft.unit, sby.energyLeft.digits, sby.energyLeft.total], ['battery', 'kWh', 1, false]); assert.deepEqual(sby.range.ids, ['sensor.garage_ev_rated_range']); assert.deepEqual(sby.driverTemp.ids, ['sensor.garage_ev_left_temperature_request']);
  assert.ok(!('power' in sby) && !s.some(i => /tireSoft|tireHard/.test(i.key)));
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
    ...['overview', 'climate', 'charge', 'history', 'service'].map(s => `tab.${s}`), ...['closed', 'door', 'trunk', 'frunk', 'charging', 'cable'].map(s => `pic.${s}`), ...historyItems(house(), B).map(i => `hist.s.${i.key}`), ...['off', 'low', 'medium', 'high'].map(s => `heat.${s}`), ...['off', 'keep', 'dog', 'camp'].map(s => `preset.${s}`), ...['off', 'fan_only', 'cool'].map(s => `cop.${s}`),
    ...SENTRY_STATES.map(s => `sentry.s.${s}`), 'tires.soft', 'tires.hard', ...historyItems(house('garage_ev', 'stream'), SB).map(i => `hist.s.${i.key}`)]) assert.ok(`car.${k}` in words_car.ru, k);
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
test('the house’s own car as it is streamed (private dump, when it is there): every entity switched on binds, the card bound while it was polled reads on, charging at home is said with its day', { skip: !existsSync(new URL('../../private/fixtures/criuleni-car-stream-20261201.json', import.meta.url)) || !existsSync(new URL('../../private/fixtures/criuleni-car-20261201.json', import.meta.url)) }, () => {
  type Dump = { devices: Registry['devices']; entities: EntityRow[]; states: Record<string, StateRow> | Array<StateRow & { entity_id: string }> };
  const load = (name: string) => { const dump = JSON.parse(readFileSync(new URL(`../../private/fixtures/${name}`, import.meta.url), 'utf8')) as Dump, states = Array.isArray(dump.states) ? Object.fromEntries(dump.states.map(s => [s.entity_id, s])) : dump.states; return { dump, reg: { areas: [], devices: dump.devices, entities: dump.entities, states } as Registry }; };
  const { dump, reg } = load('criuleni-car-stream-20261201.json'), polled = load('criuleni-car-20261201.json');
  const dev = devicesFor(reg, P); assert.equal(dev.length, 1);
  const b = suggestBindings(reg, P, dev[0].id), tesla = dump.entities.filter(e => e.platform === 'teslemetry'), on = tesla.filter(e => !e.disabled_by);
  assert.equal(tesla.length, 200); assert.equal(on.length, 94); assert.deepEqual(on.map(e => e.entity_id).filter(id => !Object.values(b).includes(id)), [], 'every entity that is switched on is some field’s'); assert.equal(Object.keys(b).length, 94);
  assert.deepEqual(P.roles.filter(r => !r.plug && !b[r.id]).map(r => r.id).sort(), [...POLL_ONLY].sort(), 'only what streaming does not give stays empty');
  for (const k of ['quota', 'credits']) assert.equal(dump.entities.find(e => e.entity_id === b[k])?.device_id ?? null, null, `${k} stands on no device in this house`);
  // the moment of the dump: the latest thing any entity of the car told
  const now = Math.max(...on.map(e => Date.parse(reg.states[e.entity_id]?.last_changed ?? '')).filter(Number.isFinite)) + 60_000;
  const relay = (suffix: string) => dump.entities.find(e => e.platform !== 'teslemetry' && e.entity_id.endsWith(suffix))?.entity_id ?? '';
  const bound = { ...b, relayPower: relay('_power') }, r = readCar(reg, bound, now);
  assert.equal(r.isCharging, true); assert.equal(statusWord(r), 'charging'); assert.deepEqual(r.place, { kind: 'home', zone: null }); assert.ok(r.soc !== null && !Number.isInteger(r.soc), 'the charge is no whole number here'); assert.match(carNum(r.soc, 'ru'), /^\d+$/);
  assert.ok(r.range !== null && r.energyLeft !== null && r.driverTemp !== null && r.fullAt !== null); assert.equal(r.tireWarn, false); assert.equal(r.tireKnown, true); assert.equal(r.precond, false); assert.equal(r.overheat.active, false); assert.equal(r.userBy, 'seat');
  assert.equal(dayGap(r.fullAt!, now) >= 1, true, 'the limit is reached on another day in this dump'); assert.match(fullText(r, now, t, 'ru') ?? '', /^до \d+ % (завтра|\d+ \S+) в \d\d:\d\d · через \d+ ч( \d+ мин)?$/);
  // the card the house has: bound while the car was polled, read on the streamed registry
  const old = suggestBindings(polled.reg, P, devicesFor(polled.reg, P)[0].id); assert.equal(Object.keys(old).length, 92);
  const inst: ProfileInstance = { profileId: P.id, profileVersion: P.version, deviceId: dev[0].id, bindings: old, placement: ['home'] }, v = instanceView(reg, 'c1', inst)!;
  assert.equal(v.lost.length, 13); assert.deepEqual(loudLost(v), []);
  const o = readCar(reg, old, now); assert.equal(o.range, r.range); assert.equal(o.driverTemp, r.driverTemp); assert.equal(o.precond, false); assert.equal(o.tireKnown, true); assert.equal(o.userBy, 'seat'); assert.equal(o.isCharging, true); assert.equal(o.fullAt, r.fullAt); assert.equal(o.energyLeft, null, 'streaming’s own fields wait for the installer');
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
  assert.match(app, /readSecurity\(withoutStates\(reg, vehicleIds\), config\)/, 'the car’s doors and windows are not read by the house’s guard');
  assert.match(app, /sheet: sheetOpen \|\| familyPick/, 'the car in the address is not a sheet that failed to open');
  assert.match(app, /viewNow\.current\.device && !familyPickNow\.current\) closeSheet\(\)/, 'Escape on the page does not drop the car that is shown');
  assert.match(app, /onTab=\{tab => swap\(\{ section: 'car', device: familyPick \? view\.device : null, filter: tab \}\)\}/, 'a tab is the same history entry and keeps the car');
});
test('EC-03 (audit 02.12.2026): the guard\'s alarm (Sentry «panic») is the tile\'s first word, its one red, and the page\'s note', () => {
  const r = readS({ 'switch.sentry_mode': 'on', 'sensor.sentry_mode': 'panic' });
  assert.equal(r.sentryState, 'panic'); assert.equal(r.tone, 'danger');
  assert.match(statusLine(r, NOW, t, 'ru'), /^Тревога охраны/);
  // watching is not an alarm
  assert.notEqual(readS({ 'switch.sentry_mode': 'on', 'sensor.sentry_mode': 'armed' }).tone, 'danger');
  for (const lang of ['ru', 'ro', 'en'] as const) for (const k of ['st.sentryPanic', 'note.sentryPanic']) { const s = translator(lang)(`car.${k}` as never); assert.ok(!s.startsWith('car.'), `${lang} ${k}`); }
});

test('EC-04 (audit 02.12.2026): the tyres\' urgent warning is the tile\'s line and a warning colour, a soft one is not', async () => {
  const hard = readS({ 'sensor.tire_pressure_soft_warnings': '2', 'sensor.tire_pressure_hard_warnings': '1' });
  assert.equal(hard.tone, 'warn'); assert.match(statusLine(hard, NOW, t, 'ru'), /^Шины: низкое давление/);
  const soft = readS({ 'sensor.tire_pressure_soft_warnings': '1' });
  assert.doesNotMatch(statusLine(soft, NOW, t, 'ru'), /Шины/);
  // the guard's alarm still comes first
  assert.match(statusLine(readS({ 'sensor.tire_pressure_hard_warnings': '1', 'switch.sentry_mode': 'on', 'sensor.sentry_mode': 'panic' }), NOW, t, 'ru'), /^Тревога охраны/);
  for (const lang of ['ru', 'ro', 'en'] as const) for (const k of ['car.st.tires', 'status.carTires', 'car.vent.openN', 'car.vent.close', 'car.chg.relayOff']) { const s = translator(lang)(k as never); assert.ok(s !== k && s.length > 2, `${lang} ${k}`); }
});
test('EC-08: an open window by its own sensor is «open» on the windows\' button, whatever the vent cover says', async () => {
  const { windowsState } = await import('../src/appliances/car.profiles.ts');
  assert.deepEqual(windowsState(read({ 'binary_sensor.front_driver_window': 'on', 'binary_sensor.rear_passenger_window': 'on', 'cover.vent_windows': 'closed' })), { open: true, n: 2 });
  assert.deepEqual(windowsState(read({ 'cover.vent_windows': 'closed' })), { open: false, n: 0 });
  assert.equal(windowsState(read({ 'cover.vent_windows': 'open' })).open, true);
});
test('EC-09: the home relay switched off blocks «start charging» at home with the cable in — not away, not while charging, not for a silent relay', async () => {
  const { relayBlocks } = await import('../src/appliances/car.profiles.ts');
  const plugged = { 'device_tracker.location': 'home', 'sensor.charging': 'no_power', 'binary_sensor.charge_cable': 'on' };
  assert.equal(relayBlocks(read({ ...plugged, 'switch.board_ch4': 'off' })), true);
  assert.equal(relayBlocks(read({ ...plugged, 'switch.board_ch4': 'on' })), false);
  assert.equal(relayBlocks(read({ ...plugged, 'switch.board_ch4': 'unavailable' })), false, 'a relay that says nothing stops nothing');
  assert.equal(relayBlocks(read({ ...plugged, 'device_tracker.location': 'not_home', 'switch.board_ch4': 'off' })), false, 'away the home relay is not its power');
});
test('EC-12: a minus is «−», as the panel\'s other temperatures', async () => {
  const { degrees, carNum } = await import('../src/appliances/car.profiles.ts');
  assert.equal(degrees(-7.5, 'ru'), '−7,5°'); assert.equal(carNum(-0.04, 'ru', 1), '0'); assert.equal(degrees(-7.5, 'en'), '−7.5°');
});
