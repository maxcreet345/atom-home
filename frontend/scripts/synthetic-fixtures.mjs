// Synthetic houses for checks whose real captures are gone (audit 22.12.2026, Q09): nothing here was taken from any house — every id, name and
// value is invented. Writes, only where no file is there: private/fixtures/traian-registry.json («another house»: two rooms, two lamps, a Xiaomi
// feeder under its factory entity ids) and okapi-climate-20261109.json («another building»: two air conditioners, sensors, helpers). A check that passes on it proves the panel's behaviour on such a house, not on any real one.
// usage: node scripts/synthetic-fixtures.mjs
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve(import.meta.dirname, '../../private/fixtures');
/** Writes only where nothing is: a real capture under the same name is never touched. */
function save(name, body) { const file = resolve(out, name); if (existsSync(file)) { console.log(`synthetic-fixtures: ${name} is already there, left alone`); return; }
  mkdirSync(out, { recursive: true }); writeFileSync(file, JSON.stringify({ _synthetic: { by: 'scripts/synthetic-fixtures.mjs', note: 'invented data, not a capture of any house' }, ...body }, null, 1)); console.log(`synthetic-fixtures: wrote private/fixtures/${name}`); }
const reset = () => { entities.length = 0; devices.length = 0; for (const k of Object.keys(states)) delete states[k]; };
const AT = '2026-11-05T05:00:00Z', states = {}, entities = [], devices = [];
const area = (area_id, name) => ({ area_id, name, aliases: [], floor_id: null, icon: null, labels: [], picture: null, humidity_entity_id: null, temperature_entity_id: null });
const device = (id, name, model, manufacturer, area_id) => devices.push({ id, name, name_by_user: null, model, model_id: null, manufacturer, area_id, entry_type: null, disabled_by: null, via_device_id: null });
function add(device_id, entity_id, state, attributes = {}, platform = 'xiaomi_miot') {
  entities.push({ entity_id, device_id, area_id: null, name: null, original_name: entity_id, platform, entity_category: null, disabled_by: null, hidden_by: null, icon: null, original_icon: null, device_class: null, unit: null, has_entity_name: false });
  states[entity_id] = { state, attributes: { friendly_name: entity_id, ...attributes }, last_changed: AT, last_updated: AT };
}
device('synth-feeder', 'Кормушка (синтетический дом)', 'xiaomi.feeder.iv2001', 'Xiaomi', 'synth_kitchen');
const F = 'xiaomi_iv2001_318f_';
add('synth-feeder', `button.${F}pet_food_out`, 'unknown');
add('synth-feeder', `button.${F}info`, 'unknown', { 'feeder_schedule-5-1': '[1,07000101,12000201,19000101]' });
add('synth-feeder', `switch.${F}schedule_state`, 'on');
add('synth-feeder', `sensor.${F}pet_food_left_level`, 'normal');
add('synth-feeder', `sensor.${F}eaten_food_measure`, '2');
add('synth-feeder', `sensor.${F}eaten_food_measure_3`, '14', { unit_of_measurement: 'g', 'eaten_food_measure-2-22': 14 });
add('synth-feeder', `sensor.${F}food_out_status`, 'normal');
add('synth-feeder', `sensor.${F}desiccant_left_level`, '80', { unit_of_measurement: '%' });
for (const [id, name, room, on] of [['synth_a', 'Лампа гостиной', 'synth_living', 'on'], ['synth_b', 'Лампа кухни', 'synth_kitchen', 'off']]) { device(id, name, 'synthetic lamp', 'Synthetic', room); add(id, `light.${id}`, on, { friendly_name: name, supported_color_modes: ['onoff'] }, 'demo'); }
save('traian-registry.json', { areas: [area('synth_living', 'Гостиная'), area('synth_kitchen', 'Кухня')], devices, entities, states, floors: [] });

// «another building» (the office climate card): two air conditioners, two room sensors and the helpers the project's scenarios set
reset();
for (const [key, ac, sensor, room] of [['servis', 'konditsioner', 'datchik_temperatury_servis', 'atom_service'], ['shourum', 'konditsioner_shourum', 'datchik_temperatury_stol_shourum', 'showroom_evrinet']]) {
  device(`synth-ac-${key}`, `Кондиционер (синтетический, ${key})`, 'synthetic ac', 'Synthetic', room); device(`synth-t-${key}`, `Датчик (синтетический, ${key})`, 'synthetic sensor', 'Synthetic', room);
  add(`synth-ac-${key}`, `climate.${ac}_thermostat`, 'off', { hvac_modes: ['off', 'heat', 'cool'], temperature: 28, current_temperature: 20 }, 'demo');
  add(`synth-ac-${key}`, `sensor.${ac}_indoor_temperature`, '20', { device_class: 'temperature', unit_of_measurement: '°C' }, 'demo');
  add(`synth-ac-${key}`, `sensor.${ac}_real_time_power`, '0', { device_class: 'power', unit_of_measurement: 'W' }, 'demo');
  add(`synth-t-${key}`, `sensor.${sensor}_temperature_2`, '20', { device_class: 'temperature', unit_of_measurement: '°C' }, 'demo');
}
for (const id of ['input_number.klimat_rabochaia_temperatura', 'input_number.klimat_dezhurnaia_temperatura', 'input_number.klimat_dezhurnaia_nerabochego_dnia']) add(null, id, '20', { min: 5, max: 25, step: 0.5 }, 'input_number');
add(null, 'input_select.klimat_rezhim', 'Рабочий', { options: ['Рабочий', 'Дежурный', 'Нерабочий день'] }, 'input_select');
add(null, 'alarm_control_panel.master', 'disarmed', {}, 'demo'); add(null, 'calendar.kalendar_rabochego_vremeni', 'on', {}, 'demo');
save('okapi-climate-20261109.json', { areas: [area('atom_service', 'Сервис'), area('showroom_evrinet', 'Шоурум')], devices, entities, states, floors: [] });
