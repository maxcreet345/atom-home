import test from 'node:test';
import assert from 'node:assert/strict';
import { street, toMmHg, pressureTrend } from '../src/model/street.ts';
import { readHeating } from '../src/model/heating.ts';
import type { Registry } from '../src/model/registry.ts';

// the two street sensors of Criuleni as HA names them (21.11.2026): one device each, temperature + humidity + pressure + dew point
const ent = (entity_id: string, device_id: string | null, device_class: string | null = null) => ({ entity_id, device_id, area_id: null, name: null, original_name: entity_id, platform: 'mqtt', entity_category: null, disabled_by: null, hidden_by: null, device_class });
const st = (state: string | number, attributes: Record<string, unknown> = {}) => ({ state: String(state), attributes, last_changed: '', last_updated: '' });
function house(o: { shade?: string | number; sun?: string | number; sunUp?: boolean; weather?: boolean; names?: [string, string]; keys?: [string, string]; pUnit?: string } = {}): Registry {
  const [shadeName, sunName] = o.names ?? ['Улица · Климат · Теневая сторона', 'Улица · Климат · Солнечная сторона'];
  const side = (key: string, dev: string, name: string, temp: string | number, hum: number, pres: number) => ({
    entities: [ent(`sensor.outdoor_${key}_climate_temperature`, dev, 'temperature'), ent(`sensor.outdoor_${key}_climate_humidity`, dev, 'humidity'), ent(`sensor.outdoor_${key}_climate_pressure`, dev, 'atmospheric_pressure'), ent(`sensor.outdoor_${key}_climate_dew_point`, dev, 'temperature')],
    states: { [`sensor.outdoor_${key}_climate_temperature`]: st(temp, { friendly_name: `${name} Температура`, device_class: 'temperature', unit_of_measurement: '°C' }), [`sensor.outdoor_${key}_climate_humidity`]: st(hum, { unit_of_measurement: '%' }), [`sensor.outdoor_${key}_climate_pressure`]: st(pres, { unit_of_measurement: o.pUnit ?? 'hPa' }), [`sensor.outdoor_${key}_climate_dew_point`]: st(1.2, { friendly_name: `${name} Точка росы` }) },
    device: { id: dev, name, area_id: null },
  });
  const [ka, kb] = o.keys ?? ['shaded', 'sunny'], a = side(ka, 'd-shade', shadeName, o.shade ?? 4.6, 81, 1008.6), b = side(kb, 'd-sun', sunName, o.sun ?? 9.8, 64, 1008.9);
  return {
    floors: [], areas: [], devices: [a.device, b.device], entities: [...a.entities, ...b.entities, ent('weather.forecast_home', null), ent('sun.sun', null)],
    states: { ...a.states, ...b.states, 'sun.sun': st(o.sunUp === false ? 'below_horizon' : 'above_horizon'), ...(o.weather === false ? {} : { 'weather.forecast_home': st('cloudy', { temperature: 6.1, humidity: 77 }) }) },
  } as unknown as Registry;
}

test('street: the shade is the air, the sunny side is «на солнце», humidity and pressure from the shade, the sky from the forecast', () => {
  const s = street(house());
  assert.equal(s.temp, 4.6); assert.equal(s.source, 'sensor'); assert.equal(s.sunTemp, 9.8); assert.equal(s.hum, 81);
  assert.equal(Math.round(s.pressure!), 757); assert.equal(s.sky, 'cloudy'); assert.equal(s.forecastTemp, 6.1);
  assert.equal(s.sides.length, 2, 'one thermometer a device: the dew point is not a third street sensor');
  assert.deepEqual(s.sides.map(x => x.side).sort(), ['shade', 'sun']);
});

test('street: a silent shade sensor falls back to the forecast; the sunny side is never taken for the air', () => {
  const s = street(house({ shade: 'unavailable' }));
  assert.equal(s.source, 'forecast'); assert.equal(s.temp, 6.1); assert.equal(s.sunTemp, 9.8);
  assert.equal(Math.round(s.pressure!), 757, 'the pressure comes from the side that answers');
  const none = street(house({ shade: 'unavailable', weather: false }));
  assert.equal(none.temp, null); assert.equal(none.source, null);
});

test('street: at night there is no «на солнце»; a silent sunny side by day is not «night»', () => {
  const n = street(house({ sunUp: false })); assert.equal(n.sunTemp, null); assert.equal(n.day, false);
  const d = street(house({ sun: 'unavailable' })); assert.equal(d.sunTemp, null); assert.equal(d.day, true); assert.equal(d.sides.find(x => x.side === 'sun')!.reading.online, false);
});

test('street: one reading per registry', () => { const r = house(); assert.equal(street(r), street(r)); });

test('street: without the words shade / sun the coolest street thermometer is the air', () => {
  const s = street(house({ names: ['Улица · Датчик 1', 'Улица · Датчик 2'], keys: ['one', 'two'], shade: 7.2, sun: 3.4 }));
  assert.equal(s.temp, 3.4); assert.equal(s.sunTemp, null, 'no side is named sunny');
});

test('street: frost keeps its minus; the heating reads «На улице» from the sensor', () => {
  assert.equal(street(house({ shade: -7.4 })).temp, -7.4);
  const reg = house({ shade: -7.4 }); Object.assign(reg.states, { 'input_select.heating_mode': st('Авто'), 'climate.living_trv': st('heat', { current_temperature: 20, temperature: 20 }) });
  const h = readHeating(reg); assert.ok(h, 'the heating is read'); assert.equal(h!.outdoor.temp, -7.4);
});

test('toMmHg: hPa and mbar are converted, mmHg is kept, kPa and inHg too', () => {
  assert.equal(Math.round(toMmHg(1013.25, 'hPa')), 760); assert.equal(Math.round(toMmHg(1013.25, 'mbar')), 760);
  assert.equal(toMmHg(752, 'mmHg'), 752); assert.equal(Math.round(toMmHg(101.325, 'kPa')), 760); assert.equal(Math.round(toMmHg(29.92, 'inHg')), 760);
});

test('pressureTrend: under 1.5 hPa in three hours is steady, 1.5–3 rising/falling, a fall of 3+ warns; no history no word', () => {
  const now = 10 * 3600_000, at = (h: number, v: number): [number, number] => [now - h * 3600_000, v];
  assert.equal(pressureTrend([at(3, 1038.7), at(0, 1037.7)], now), 'steady', 'the 1 hPa dip of 30.11 under a sunny 778 mm is not a trend');
  assert.equal(pressureTrend([at(4, 1012.2), at(3, 1012.2), at(0, 1010.2)], now), 'down');
  assert.equal(pressureTrend([at(3, 1012.2), at(0, 1009.2)], now), 'downFast', 'exactly 3 hPa warns');
  assert.equal(pressureTrend([at(3, 1012.2), at(0, 1008.6)], now), 'downFast');
  assert.equal(pressureTrend([at(3, 1008), at(0, 1009.5)], now), 'up', 'exactly 1.5 hPa');
  assert.equal(pressureTrend([at(3, 1008), at(0, 1012)], now), 'up', 'a fast rise is just rising');
  assert.equal(pressureTrend([at(3, 1008), at(0, 1009.4)], now), 'steady');
  assert.equal(pressureTrend([at(1, 1008), at(0, 1004)], now), null, 'an hour of history says nothing about three');
  assert.equal(pressureTrend(undefined, now), null);
  const mm = (h: number) => h * 0.750062;
  assert.equal(pressureTrend([at(3, mm(1038.7)), at(0, mm(1037.7))], now, 0.750062), 'steady', 'mm of mercury, the same steps in hPa');
  assert.equal(pressureTrend([at(3, mm(1012)), at(0, mm(1010))], now, 0.750062), 'down');
  assert.equal(pressureTrend([at(3, mm(1012)), at(0, mm(1009))], now, 0.750062), 'downFast');
});
