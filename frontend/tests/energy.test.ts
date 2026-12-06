import test from 'node:test';
import assert from 'node:assert/strict';
import { channelName, channels, edges, firstStatistics, keptSessions, loadReport, meters, range, sameMoment, sessionsOf, shortName, type Channel } from '../src/model/energy-load.ts';
import { UNASSIGNED, barAverage, byRoom, counted, daysElapsed, failedLoad, forecast, totals, type EnergyReport } from '../src/model/energy-report.ts';
import type { EntityRef, HomeDevice } from '../src/model/discover.ts';
import { liveHost, withinPeriod, type Hass, type Host, type StatPeriod, type StatRow, type StatType } from '../src/runtime/host.ts';
import { previewStatistics, type PreviewStats } from '../src/runtime/preview-stats.ts';
import { ru } from '../src/i18n/ru.ts';
import { en } from '../src/i18n/en.ts';
import { ro } from '../src/i18n/ro.ts';
process.env.TZ = 'Europe/Chisinau';
const ref = (id: string, deviceClass: string, state = '1', unit: string | null = null, name = id): EntityRef => ({ id, domain: 'sensor', deviceClass, name, kind: null, state, attributes: {}, unit, available: state !== 'unavailable', lastChanged: '' });
const dev = (key: string, metrics: EntityRef[], extra: Partial<HomeDevice> = {}): HomeDevice => ({ key, kind: 'energy', name: key, roomId: 'r', icon: null, photo: null, art: null, favorite: false, order: 0, enabled: true, available: true, primary: metrics[0], controls: [], metrics, parameters: [], diagnostics: [], manufacturer: null, model: null, haDeviceId: key, section: null, ...extra });
const spmMetrics = (k: string, name: string, w: string) => [ref(`sensor.entrance_spm_${k}_power`, 'power', w, 'W', `Подъезд · ${name} · мощность`), ref(`sensor.entrance_spm_${k}_energy_total`, 'energy', '100', 'kWh'), ref(`sensor.entrance_spm_${k}_energy_today`, 'energy', '1', 'kWh'), ref(`sensor.entrance_spm_${k}_voltage`, 'voltage', '229', 'V'), ref(`sensor.entrance_spm_${k}_current`, 'current', '1.2', 'A'), ref(`sensor.entrance_spm_${k}_power_factor`, 'power_factor', '0.9')];
const SPM = dev('spm', [...spmMetrics('apt8', 'Квартира 8 (ввод)', '150'), ...spmMetrics('ev', 'Зарядка авто', '0'), ...spmMetrics('apt9', 'Квартира 9 (ввод)', '1100'), ref('sensor.entrance_spm_ch4_voltage', 'voltage', '229', 'V')], { model: 'Sonoff SPM' });

test('channel names drop the place, the reading and the remark', () => {
  assert.equal(channelName('Подъезд · Квартира 8 (ввод) · мощность'), 'Квартира 8');
  assert.equal(channelName('Зарядка авто · power'), 'Зарядка авто');
  assert.equal(shortName('Квартира 9'), 'кв. 9'); assert.equal(shortName('Зарядка авто'), 'зарядка'); assert.equal(shortName('Apartment 8'), 'apt 8');
});
test('the SPM channels: one per power with a running total, the charger last, the spare channel without readings left out', () => {
  const c = channels([SPM], new Set());
  assert.deepEqual(c.map(x => x.name), ['Квартира 9', 'Квартира 8', 'Зарядка авто']);
  assert.deepEqual(c.map(x => x.charger), [false, false, true]);
  assert.equal(c[0].energy, 'sensor.entrance_spm_apt9_energy_today'); assert.equal(c[0].voltage?.id, 'sensor.entrance_spm_apt9_voltage'); assert.equal(c[0].pf?.id, 'sensor.entrance_spm_apt9_power_factor');
  assert.deepEqual(channels([dev('plug', [ref('sensor.p_power', 'power', '5', 'W')])], new Set()), [], 'no SPM, no channels');
});
test('meters: one counter per device, the daily counter before the running total, never an estimate, a parent plug or the SPM', () => {
  const tv = dev('tv', [ref('sensor.tv_energy_today', 'energy'), ref('sensor.tv_total_energy', 'energy')], { roomId: 'gostinaia' });
  const feeder = dev('feeder', [ref('sensor.cat_feeder_energy_est', 'energy')]), parent = dev('pow', [ref('sensor.kitchen_appliances_energy_total', 'energy')]), today = dev('appletv', [ref('sensor.appletv_energy_today', 'energy'), ref('sensor.appletv_energy_yesterday', 'energy')]);
  const m = meters([SPM, tv, feeder, parent, today], new Set(), { name: d => d.key, room: d => d.roomId, feed: d => d.roomId === 'gostinaia' ? 'apt9' : null, parents: new Set(['sensor.kitchen_appliances_energy_total']) });
  assert.deepEqual(m.map(x => x.id), ['sensor.tv_energy_today', 'sensor.appletv_energy_today'], 'the daily counter first');
  assert.equal(m[0].feed, 'apt9'); assert.equal(m[1].feed, null);
});
test('periods by the local calendar: the week from Monday, halves of the year, bars for each', () => {
  const now = new Date(2026, 10, 8, 12, 17).getTime();
  const w = range('week', 0, now); assert.equal(new Date(w.start).getDay(), 1); assert.equal(new Date(w.start).getDate(), 2); assert.equal((w.end - w.start) / 86400000, 7);
  assert.equal(new Date(range('half', 0, now).start).getMonth(), 6); assert.equal(new Date(range('half', -1, now).start).getMonth(), 0);
  assert.equal(new Date(range('month', -1, now).start).getMonth(), 9);
  assert.equal(edges('day', range('day', 0, now).start, range('day', 0, now).end).length, 24);
  assert.equal(edges('month', range('month', 0, now).start, range('month', 0, now).end).length, 30);
  assert.equal(edges('year', range('year', 0, now).start, range('year', 0, now).end).length, 12);
  const h = edges('half', range('half', 0, now).start, range('half', 0, now).end); assert.equal(new Date(h[0]).getDate(), 1); assert.equal(new Date(h[1]).getDay(), 1); assert.equal(new Date(h[1]).getDate(), 6);
  // the autumn clock change: the day of 25.10.2026 has 25 hours
  const dst = range('day', 0, new Date(2026, 9, 25, 12).getTime()); assert.equal(edges('day', dst.start, dst.end).length, 25);
});
test('charging sessions: above 300 W, pauses up to 20 minutes joined, too small ones dropped, newest first', () => {
  const t0 = new Date(2026, 10, 8, 1, 0).getTime(), row = (min: number, w: number): StatRow => ({ start: t0 + min * 60000, end: t0 + (min + 5) * 60000, mean: w, max: w + 50 });
  const rows = [row(0, 3500), row(5, 3500), row(10, 0), row(15, 3500), row(60, 3500), row(65, 3500), row(200, 400)];
  const s = sessionsOf(rows, 300000);
  assert.equal(s.length, 2); assert.equal(new Date(s[1].start).getMinutes(), 0); assert.equal(Math.round((s[1].end - s[1].start) / 60000), 20); assert.ok(Math.abs(s[1].kwh - 3500 * 15 / 60 / 1000) < 1e-9); assert.equal(s[1].peakW, 3550);
});
/** An HA-like host: statistics_during_period gives only the rows it holds (finished hours), statistic_during_period sums the rows fully inside
 * the stretch, or what `opts.statistic` says (the running hour, the previous stretch). */
function fakeHost(rows: Record<string, StatRow[]>, opts: { statistic?: (id: string, start: number, end: number) => number | null; fail?: boolean; month?: number; calls?: Array<{ kind: string; ids: string[]; start: number; end: number; period?: string; types: string[] }> } = {}): Host {
  const inside = (id: string, start: number, end: number) => Object.entries(rows).filter(([k]) => k.startsWith(id + '@hour')).flatMap(([, r]) => r).filter(r => r.start >= start && r.end <= end).reduce((a, r) => a + (r.change ?? 0), 0);
  return { registry: async () => ({ areas: [], devices: [], entities: [] }), states: () => ({}), call: async () => {},
    async statistics(ids, start, end, period, types) { opts.calls?.push({ kind: 'statistics', ids, start, end, period, types }); if (opts.fail) throw new Error('refused'); const out: Record<string, StatRow[]> = {}; for (const id of ids) { const key = `${id}@${period}`; const r = (rows[key] ?? []).filter(r => r.start < end && r.end > start); if (r.length) out[id] = r; } return out; },
    async statistic(id, start, end, types) { opts.calls?.push({ kind: 'statistic', ids: [id], start, end, types }); return { change: opts.statistic ? opts.statistic(id, start, end) : inside(id, start, end) }; }, async energyMonth() { return opts.month ?? null; } } as Host;
}
const HR = 3600000;
const hourRows = (from: number, n: number, change: number): StatRow[] => Array.from({ length: n }, (_, i) => ({ start: from + i * HR, end: from + (i + 1) * HR, change }));
test('the report: bars from the statistics, the same stretch before, devices and what their meters do not cover', async () => {
  const now = new Date(2026, 10, 8, 12, 17).getTime(), chs = channels([SPM], new Set()) as Channel[], day = range('day', 0, now), prev = range('day', -1, now);
  const h = (hr: number, change: number): StatRow => ({ start: day.start + hr * 3600000, end: day.start + (hr + 1) * 3600000, change });
  const cover = (): StatRow => ({ start: prev.start - HR, end: prev.start, change: 0.1 }); // the statistics ran before yesterday began
  const rows = { 'sensor.entrance_spm_apt9_energy_today@hour': [cover(), h(0, 0.3), h(7, 1.8), h(11, 0.4)], 'sensor.entrance_spm_apt8_energy_today@hour': [cover(), h(0, 0.1), h(9, 0.4)], 'sensor.entrance_spm_ev_energy_today@hour': [cover(), h(1, 3.5), h(2, 3.5)], 'sensor.tv_total_energy@hour': [h(7, 0.5)] };
  const statistic = (id: string, start: number, end: number) => start < day.start ? 4 : Object.entries(rows).filter(([k]) => k.startsWith(id)).flatMap(([, r]) => r).filter(r => r.start >= start && r.end <= end).reduce((a, r) => a + (r.change ?? 0), 0);
  const r = await loadReport(fakeHost(rows, { statistic, month: 120 }), { channels: chs, meters: [{ key: 'tv', id: 'sensor.tv_total_energy', name: 'Телевизор', room: 'Гостиная', feed: 'entrance_spm_apt9' }], period: 'day', offset: 0, now, tariff: null, grouped: true });
  const t = totals(r);
  assert.equal(r.buckets.length, 24); assert.ok(Math.abs(t.entrance_spm_apt9 - 2.5) < 1e-9); assert.ok(Math.abs(t.entrance_spm_ev - 7) < 1e-9);
  assert.equal(r.buckets[13].future, true); assert.equal(r.buckets[12].future, false);
  assert.deepEqual(r.previous, { entrance_spm_apt9: 4, entrance_spm_apt8: 4, entrance_spm_ev: 4 });
  const rooms = byRoom(r, 'entrance_spm_apt9'); assert.equal(rooms.rooms[0].kwh, 0.5); assert.ok(Math.abs(rooms.rest - 2) < 1e-9);
  assert.equal(r.tariff.assumed, true); assert.equal(r.tariff.lei, 3.56, 'no tariff of the owner\'s: ANRE\'s 3,56 lei per kWh (02.04.2026) until he writes one'); assert.equal(r.tariff.source, 'anre');
  assert.equal(r.month?.kwh, 120); assert.ok(forecast(r)!.kwh > 120);
  assert.deepEqual(r.network.map(n => n.feed), ['entrance_spm_apt9', 'entrance_spm_apt8'], 'the charger shares apartment 8\'s line: no network row of its own');
});
test('a year whose statistics begin in November: the average and the day count start there, not in January', async () => {
  const now = new Date(2026, 10, 8, 12).getTime(), chs = channels([SPM], new Set()), nov = new Date(2026, 10, 1).getTime();
  const rows = { 'sensor.entrance_spm_apt9_energy_today@month': [{ start: nov, end: new Date(2026, 11, 1).getTime(), change: 80 }] };
  const r = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: [], period: 'year', offset: 0, now, tariff: null, grouped: false });
  assert.equal(r.dataFrom, nov); assert.equal(counted(r).length, 1); assert.ok(daysElapsed(r) < 8); assert.equal(r.previous, null);
});
test('HA refusing the statistics is an error the panel shows, not a year of zeros', async () => {
  await assert.rejects(loadReport(fakeHost({}, { fail: true }), { channels: channels([SPM], new Set()), meters: [], period: 'month', offset: 0, now: Date.now(), tariff: null, grouped: false }));
});

// HA 2026.2's recorder UNIT_SCHEMA (recorder/websocket_api.py) is closed: a key not in it fails the whole read, «extra keys not allowed»
const HA_UNIT_CLASSES = new Set(['apparent_power', 'area', 'blood_glucose_concentration', 'carbon_monoxide', 'concentration', 'conductivity', 'data_rate', 'distance', 'duration', 'electric_current', 'energy', 'energy_distance', 'information', 'mass', 'nitrogen_dioxide', 'nitrogen_monoxide', 'ozone', 'power', 'pressure', 'reactive_energy', 'reactive_power', 'speed', 'sulphur_dioxide', 'temperature', 'temperature_delta', 'unitless', 'voltage', 'volume', 'volume_flow_rate']);
const HA_UNITS: Record<string, string[]> = { energy: ['Wh', 'kWh', 'MWh'], power: ['W', 'kW'], voltage: ['V', 'mV'], electric_current: ['A', 'mA'] };
test('liveHost asks the recorder only with unit classes HA knows, in units it accepts', async () => {
  const sent: Array<Record<string, unknown>> = [], hass = { states: {}, callWS: async (m: Record<string, unknown>) => { sent.push(m); return m.type === 'recorder/statistics_during_period' ? {} : { change: 1 }; }, callService: async () => {} } as unknown as Hass;
  const host = liveHost(() => hass);
  await host.statistics!(['sensor.a'], 0, 3600000, 'hour', ['change']); await host.statistic!('sensor.a', 0, 3600000, ['change']); await host.energyMonth!(['sensor.a']);
  assert.equal(sent.length, 4, 'the month is two reads for all the meters: its monthly rows and the running hour\'s 5-minute rows (round 2 of the audit)');
  for (const m of sent) { const u = m.units as Record<string, string> | undefined; assert.ok(u, `${m.type} asks for units`); for (const [k, v] of Object.entries(u)) { assert.ok(HA_UNIT_CLASSES.has(k), `${m.type}: unit class «${k}» is not in HA's UNIT_SCHEMA`); assert.ok(HA_UNITS[k]?.includes(v), `${m.type}: ${k} in ${v}`); } }
  assert.equal((sent[0].units as Record<string, string>).electric_current, 'A');
  assert.deepEqual(sent[2].units, { energy: 'kWh' }, 'the calendar month in kWh too'); assert.deepEqual(sent[3].units, { energy: 'kWh' });
  assert.deepEqual([sent[2].period, sent[3].period], ['month', '5minute']);
});
test('a plug HA names as parent stays out whole, whatever other counter it has; its children count', () => {
  const pow = dev('pow', [ref('sensor.kitchen_appliances_energy_total', 'energy'), ref('sensor.kitchen_appliances_energy_today', 'energy'), ref('sensor.kitchen_appliances_energy_period', 'energy')], { roomId: 'kukhnia' });
  const fridge = dev('fridge', [ref('sensor.kitchen_fridge_plug_energy', 'energy')], { roomId: 'kukhnia' });
  const m = meters([pow, fridge], new Set(), { name: d => d.key, room: d => d.roomId, feed: () => null, parents: new Set(['sensor.kitchen_appliances_energy_total']) });
  assert.deepEqual(m.map(x => x.id), ['sensor.kitchen_fridge_plug_energy']);
  const onlyToday = dev('pow2', [ref('sensor.p2_energy_total', 'energy'), ref('sensor.p2_energy_today', 'energy')]);
  assert.deepEqual(meters([onlyToday], new Set(), { name: d => d.key, room: d => d.roomId, feed: () => null, parents: new Set(['sensor.p2_energy_total']) }), []);
});
test('HA gives only finished hours: the running hour comes from statistic_during_period, and yesterday is compared over the same span', async () => {
  const now = new Date(2026, 10, 8, 0, 50, 30).getTime(), chs = channels([SPM], new Set()), day = range('day', 0, now), prev = range('day', -1, now), calls: Parameters<typeof fakeHost>[1]['calls'] = [];
  const rows = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, hourRows(prev.start - HR, 25, 0.1)])); // yesterday and the hour before it; nothing of today yet
  const statistic = (id: string, start: number, end: number) => start >= day.start ? (id.includes('apt9') ? 0.8 : 0.1) * (end - start) / (50 * 60000) : 0.1 * (end - start) / HR;
  const r = await loadReport(fakeHost(rows, { statistic, calls }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false });
  const t = totals(r);
  assert.ok(Math.abs(t.entrance_spm_apt9 - 0.8) < 1e-9, `at 00:50 today is 0,8 kWh, not 0 (${t.entrance_spm_apt9})`); assert.ok(r.buckets[0].v.entrance_spm_apt9 > 0, 'in the bar of now');
  assert.notEqual(r.dataFrom, null, 'not «no data»');
  const before = calls.filter(c => c.kind === 'statistic' && c.start === prev.start); assert.ok(before.length >= 3); for (const c of before) assert.equal(c.end - c.start, 50 * 60000, 'yesterday up to 00:50, as today (the last compiled 5-minute boundary)');
  for (const c of calls.filter(c => c.kind === 'statistic' && c.start === day.start)) assert.equal(c.end, day.start + 50 * 60000, 'today up to the same boundary');
  // HA not giving the running hour: today counts its finished hours only, and yesterday the same span
  const noon = new Date(2026, 10, 8, 12, 55).getTime(), rows2 = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, hourRows(prev.start - HR, 25 + 12, 0.1)])), calls2: typeof calls = [];
  const r2 = await loadReport(fakeHost(rows2, { statistic: (id, s, e) => s >= day.start ? null : 0.1 * (e - s) / HR, calls: calls2 }), { channels: chs, meters: [], period: 'day', offset: 0, now: noon, tariff: null, grouped: false });
  assert.ok(Math.abs(totals(r2).entrance_spm_apt9 - 1.2) < 1e-9); assert.ok(r2.previous && Math.abs(r2.previous.entrance_spm_apt9 - 1.2) < 1e-9, 'an identical day reads 0 %, not −7 %');
});
test('the previous stretch partly before the statistics began has no comparison («▲ 706 %» no more)', async () => {
  const now = new Date(2026, 10, 8, 12).getTime(), chs = channels([SPM], new Set()), nov1 = new Date(2026, 10, 1).getTime();
  const rows = Object.fromEntries(chs.map(c => [`${c.energy}@day`, Array.from({ length: 8 }, (_, i) => ({ start: new Date(2026, 10, 1 + i).getTime(), end: new Date(2026, 10, 2 + i).getTime(), change: 9 }))]));
  const r = await loadReport(fakeHost(rows, { statistic: (_id, s) => s >= nov1 ? 9 : s >= new Date(2026, 9, 26).getTime() ? 9 : null }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false });
  assert.equal(r.previous, null, 'last week had one day of statistics out of seven');
  // a week before which the statistics already ran compares
  const rows2 = Object.fromEntries(chs.map(c => [`${c.energy}@day`, Array.from({ length: 20 }, (_, i) => ({ start: new Date(2026, 9, 20 + i).getTime(), end: new Date(2026, 9, 21 + i).getTime(), change: 9 }))]));
  const ran = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, hourRows(new Date(2026, 9, 26).getTime() - HR, 2, 0.4)]));
  const r2 = await loadReport(fakeHost({ ...rows2, ...ran }, { statistic: () => 9 }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false });
  assert.notEqual(r2.previous, null);
});
test('every read starts at once; half a year reads days and the network by month (no week rows) and reuses the charging sessions on a refresh', async () => {
  const now = new Date(2026, 10, 8, 12).getTime(), chs = channels([SPM], new Set()); let started = 0, open = false; const waiters: Array<() => void> = [];
  const gate = <T,>(v: T) => { started++; return open ? Promise.resolve(v) : new Promise<T>(res => waiters.push(() => res(v))); };
  const host = { registry: async () => ({ areas: [], devices: [], entities: [] }), states: () => ({}), call: async () => {}, statistics: () => gate({}), statistic: () => gate({ change: 1 }), energyMonth: () => gate(1) } as unknown as Host;
  const p = loadReport(host, { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.ok(started >= 12, `main, 3 running hours, the cover, 3 previous, 5-minute curve, network, charger, month all asked before any answer (${started})`);
  open = true; waiters.forEach(w => w()); await p;
  const calls: Parameters<typeof fakeHost>[1]['calls'] = [];
  const r = await loadReport(fakeHost({}, { calls }), { channels: chs, meters: [], period: 'half', offset: 0, now, tariff: null, grouped: false, sessions: [] });
  assert.equal(calls.find(c => c.ids.some(i => i.endsWith('_voltage')))?.period, 'month');
  assert.deepEqual(calls.filter(c => c.period === 'week'), [], 'HA moves a week query back to a Monday: half a year reads no week rows');
  assert.equal(calls.find(c => c.ids.includes('sensor.entrance_spm_apt9_energy_today') && c.end === range('half', 0, now).end)?.period, 'day');
  assert.equal(calls.filter(c => c.ids.includes('sensor.entrance_spm_ev_power')).length, 0, 'the charger\'s hours are not read again'); assert.deepEqual(r.sessions, []);
  const y: typeof calls = []; await loadReport(fakeHost({}, { calls: y }), { channels: chs, meters: [], period: 'year', offset: 0, now, tariff: null, grouped: false });
  assert.equal(y.find(c => c.ids.some(i => i.endsWith('_voltage')))?.period, 'month');
});
test('a day at the edge of the 5-minute statistics fills its morning from the hourly means', async () => {
  const now = new Date(2026, 10, 8, 12).getTime(), chs = channels([SPM], new Set()), day = range('day', -10, now), id = 'sensor.entrance_spm_apt9_power';
  const five = Array.from({ length: 12 * 12 }, (_, i) => ({ start: day.start + 12 * HR + i * 300000, end: day.start + 12 * HR + (i + 1) * 300000, mean: 500 }));
  const hourly = Array.from({ length: 12 }, (_, i) => ({ start: day.start + i * HR, end: day.start + (i + 1) * HR, mean: 200 }));
  const r = await loadReport(fakeHost({ [`${id}@5minute`]: five, [`${id}@hour`]: hourly }), { channels: chs, meters: [], period: 'day', offset: -10, now, tariff: null, grouped: false });
  assert.equal(r.curve![12].v.entrance_spm_apt9, 200, '01:00 from the hourly mean, not 0 W'); assert.equal(r.curve![12 * 12 + 1].v.entrance_spm_apt9, 500);
});
test('a failed refresh keeps the good report (and its live figure); a first failure shows the error, numbered', () => {
  const report = { period: 'day' } as EnergyReport;
  assert.deepEqual(failedLoad({ key: 'day0', report }, 'day0', 2, 5), { key: 'day0', report, stale: true });
  assert.deepEqual(failedLoad(null, 'day0', 3, 7), { key: 'day0', failed: true, attempt: 3, at: 7 });
  assert.deepEqual(failedLoad({ key: 'month0', report }, 'day0', 1, 9), { key: 'day0', failed: true, attempt: 1, at: 9 });
});
test('rooms on no feed stand apart when the others are split; the bars\' average is the comparison\'s daily one', () => {
  const now = new Date(2026, 10, 8, 12).getTime(), w = range('week', 0, now), at = (i: number) => w.start + i * 86400000;
  const r = { period: 'week', offset: 0, start: w.start, end: w.end, now, dataFrom: w.start, feeds: [{ key: 'a9', name: 'Квартира 9', short: 'кв. 9', color: '', charger: false }], tariff: { lei: 3, assumed: true }, power: null, previous: null, grouped: true, network: [], sessions: null,
    buckets: Array.from({ length: 7 }, (_, i) => ({ at: at(i), future: at(i) > now, v: { a9: i === 6 ? 5 : 10 } })), devices: [{ key: 'd', feed: null, room: 'Склад', name: 'Сушилка', kwh: 0.2 }, { key: 't', feed: 'a9', room: 'Гостиная', name: 'TV', kwh: 1 }] } as EnergyReport;
  const u = byRoom(r, UNASSIGNED); assert.deepEqual(u.rooms.map(x => x.room), ['Склад']); assert.equal(u.rest, 0);
  assert.deepEqual(byRoom(r, 'a9').rooms.map(x => x.room), ['Гостиная']);
  assert.ok(Math.abs(barAverage(r, b => b.v.a9) - 65 / daysElapsed(r)) < 1e-9, 'today counts as the part of it that is gone');
});
test('the first moment of the statistics: the first month, then its first day', async () => {
  const chs = channels([SPM], new Set()), nov = new Date(2026, 10, 1).getTime(), nov3 = new Date(2026, 10, 3).getTime();
  const rows = Object.fromEntries(chs.flatMap(c => [[`${c.energy}@month`, [{ start: nov, end: new Date(2026, 11, 1).getTime(), change: 50 }]], [`${c.energy}@day`, [{ start: nov3, end: nov3 + 86400000, change: 5 }]]]));
  assert.equal(await firstStatistics(fakeHost(rows), chs, new Date(2026, 10, 8).getTime()), nov3);
  assert.equal(await firstStatistics(fakeHost({}), chs, new Date(2026, 10, 8).getTime()), null, 'HA answered with no rows: no statistics');
  await assert.rejects(firstStatistics(fakeHost({}, { fail: true }), chs, Date.now()), 'HA not answering is not «no statistics»: the panel asks again');
});
test('a number never parts from its unit at a line break: no-break spaces in the panel\'s templates', () => {
  for (const d of [ru, en, ro] as Array<Record<string, string>>) for (const k of ['ep.lei', 'ep.hours', 'ep.upTo', 'ep.amps', 'ep.ampsMax', 'ep.range', 'ep.share']) assert.match(d[k], /\{[a-z]\}\u00a0/, `${k}: «${d[k]}»`);
});

// ── round 2 of the audit ──
const D = (y: number, m: number, d: number, h = 0) => new Date(y, m, d, h).getTime();
const dayRows = (ids: string[], from: number, to: number, kwh: number): PreviewStats => { const day: Record<string, Array<[number, number]>> = {}; for (const id of ids) for (let t = from; t < to; t = new Date(new Date(t).setDate(new Date(t).getDate() + 1)).getTime()) (day[id] ??= []).push([t, kwh]); return { hour: {}, day, five: {}, hourMean: {}, dayMinMax: {} }; };
test('HA moves a day, week or month query to its boundaries: the preview does as HA, the hosts ask a millisecond before the end and keep [start, end)', async () => {
  const id = 'sensor.entrance_spm_apt9_energy_today', s = dayRows([id], D(2026, 5, 1), D(2026, 10, 9), 19), mon = D(2026, 9, 26), next = D(2026, 10, 2);
  // HA itself (recorder/statistics.py): the end 2.11 00:00 becomes 3.11, so the week of 26.10 gets Monday 2.11 as well
  assert.equal(previewStatistics(s, [id], mon, next, 'day', ['change'])[id].length, 8, 'the preview gives the extra day HA gives');
  assert.equal(new Date(previewStatistics(s, [id], D(2026, 6, 1), D(2027, 0, 1), 'week', ['change'])[id][0].start).getDate(), 29, 'a week query from 1 July starts on Monday 29 June');
  assert.equal(previewStatistics(s, [id], D(2026, 9, 1), D(2026, 10, 1), 'month', ['change'])[id].length, 2, 'October ending on 1.11 brings November too');
  const read = async (ids: string[], a: number, b: number, p: StatPeriod, t: StatType[]) => previewStatistics(s, ids, a, b, p, t);
  const wk = await withinPeriod(read, [id], mon, next, 'day', ['change']); assert.equal(wk[id].length, 7); assert.ok(wk[id].every(r => r.start >= mon && r.start < next), 'no Monday 2.11');
  assert.equal((await withinPeriod(read, [id], D(2026, 9, 1), D(2026, 10, 1), 'month', ['change']))[id].length, 1);
  assert.deepEqual(await withinPeriod(read, [id], D(2026, 6, 1), D(2026, 6, 6), 'week', ['change']), {}, 'the Monday-29-June week row dropped');
  // the live host asks HA up to a millisecond before the end for day, week and month, as is for hours
  const sent: Array<Record<string, unknown>> = [], hass = { states: {}, callWS: async (m: Record<string, unknown>) => { sent.push(m); const r = previewStatistics(s, m.statistic_ids as string[], Date.parse(String(m.start_time)), Date.parse(String(m.end_time)), m.period as StatPeriod, ['change']); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map(x => ({ start: x.start, end: x.end, change: x.change }))])); }, callService: async () => {} } as unknown as Hass;
  const host = liveHost(() => hass), got = await host.statistics!([id], mon, next, 'day', ['change']);
  assert.equal(Date.parse(String(sent[0].end_time)), next - 1); assert.equal(got[id].length, 7, 'the live host returns the week alone');
  assert.equal(Object.values(got[id]).reduce((a, r) => a + (r.change ?? 0), 0), 7 * 19);
  await host.statistics!([id], mon, next, 'hour', ['change']); assert.equal(Date.parse(String(sent[1].end_time)), next, 'hours are not moved by HA');
});
test('half a year from day rows: the statistics began on Sunday 1.11, not on Monday 26.10; the dashed weekly average is a whole week', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), nov1 = D(2026, 10, 1), ids = chs.map(c => c.energy), s = dayRows(ids, nov1, D(2026, 10, 9), 19 / 3);
  const host = { registry: async () => ({ areas: [], devices: [], entities: [] }), states: () => ({}), call: async () => {}, statistics: (i: string[], a: number, b: number, p: StatPeriod, t: StatType[]) => withinPeriod(async (...x) => previewStatistics(s, ...x), i, a, b, p, t), statistic: async () => ({ change: null }) } as unknown as Host;
  const r = await loadReport(host, { channels: chs, meters: [], period: 'half', offset: 0, now, tariff: null, grouped: false, sessions: null, first: nov1 });
  assert.equal(r.dataFrom, nov1, 'since 1 November'); assert.ok(Math.abs(daysElapsed(r) - (r.upTo! - nov1) / 86400000) < 1e-9 && Math.abs(daysElapsed(r) - 7.5) < 0.004, 'seven and a half days, up to the last counted 5 minutes');
  const t = totals(r), all = Object.values(t).reduce((a, v) => a + v, 0); assert.ok(all / daysElapsed(r) > 19, `per day over 7,5 days, not 12,5 from Monday 26.10 (${all / daysElapsed(r)})`);
  const avg = barAverage(r, b => Object.values(b.v).reduce((a, v) => a + v, 0)); assert.ok(Math.abs(avg - 19 * 7) < 1e-6, `the week of 26.10 held one day: counted for its whole length (${avg})`);
  // a month's row starts on the 1st: the first moment of the statistics holds the year's start back to the real day
  const y = await loadReport(fakeHost({ 'sensor.entrance_spm_apt9_energy_today@month': [{ start: nov1, end: D(2026, 11, 1), change: 80 }] }, { statistic: () => null }), { channels: chs, meters: [], period: 'year', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 3) });
  assert.equal(y.dataFrom, D(2026, 10, 3));
});
test('a finished bar without a row of any channel is missing, not 0 kWh; today, the future and the bars before the statistics are not', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), ids = chs.map(c => c.energy);
  const rows = Object.fromEntries(ids.map(id => [`${id}@day`, [3, 4, 5, 6, 8].map(d => ({ start: D(2026, 10, d), end: D(2026, 10, d + 1), change: d === 8 ? 40 : 9 }))]));
  const r = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false });
  assert.deepEqual(r.buckets.map(b => !!b.missing), [false, false, false, false, false, true, false], 'Monday 2.11 is before the statistics, Saturday 7.11 silent, Sunday today');
  assert.equal(totals(r).entrance_spm_apt9, 9 * 4 + 40, 'the sum keeps the energy HA put into the hour the meter came back in');
  assert.deepEqual(r.buckets.map(b => !!b.carried), [false, false, false, false, false, false, true], 'Sunday holds Saturday\'s energy: carried, never «the costliest day»');
});
test('a finished period against the whole one before it; the running one against the same stretch by the calendar', async () => {
  assert.equal(sameMoment('month', D(2027, 2, 1), D(2027, 1, 1), D(2027, 2, 31, 12)), D(2027, 2, 1), 'the 31st of March in February: its end');
  assert.equal(sameMoment('month', D(2026, 10, 1), D(2026, 9, 1), D(2026, 10, 8, 12)), D(2026, 9, 8, 12));
  assert.equal(sameMoment('day', D(2026, 9, 26), D(2026, 9, 25), D(2026, 9, 26, 5)), D(2026, 9, 25, 5), 'the clock, not 24 hours, after the autumn change');
  assert.equal(sameMoment('year', D(2028, 0, 1), D(2027, 0, 1), D(2028, 1, 29, 10)), D(2027, 2, 1), '29 February a year later: the end of February');
  assert.equal(sameMoment('week', D(2026, 10, 2), D(2026, 9, 26), D(2026, 10, 5, 7)), D(2026, 9, 29, 7));
  const chs = channels([SPM], new Set()), each = async (period: 'month' | 'day', now: number) => { const calls: Parameters<typeof fakeHost>[1]['calls'] = []; await loadReport(fakeHost({}, { calls }), { channels: chs, meters: [], period, offset: -1, now, tariff: null, grouped: false }); const prev = range(period, -2, now); return calls.filter(c => c.kind === 'statistic' && c.start === prev.start).map(c => c.end - prev.end); };
  assert.deepEqual(await each('month', D(2027, 2, 15)), [0, 0, 0], 'February opened in March: the whole of January');
  assert.deepEqual(await each('month', D(2026, 9, 15)), [0, 0, 0], 'September: the whole of August, not 30 of its 31 days');
  assert.deepEqual(await each('day', D(2026, 9, 27, 9)), [0, 0, 0], '26.10 against the whole 25-hour 25.10');
});
test('the statistics began right at the previous period\'s start: that period is whole and compares', async () => {
  const now = D(2026, 11, 8, 12), chs = channels([SPM], new Set()), nov1 = D(2026, 10, 1), calls: Parameters<typeof fakeHost>[1]['calls'] = [];
  const rows = Object.fromEntries(chs.flatMap(c => [[`${c.energy}@hour`, hourRows(nov1, 3, 0.5)], [`${c.energy}@day`, [{ start: D(2026, 11, 1), end: D(2026, 11, 2), change: 9 }]]]));
  const r = await loadReport(fakeHost(rows, { statistic: () => 9, calls }), { channels: chs, meters: [], period: 'month', offset: 0, now, tariff: null, grouped: false });
  assert.notEqual(r.previous, null, 'November from its first hour is a whole month');
  assert.ok(calls.some(c => c.kind === 'statistics' && c.period === 'hour' && c.start === nov1 - HR && c.end === nov1 + HR), 'asked by the hour around the start');
  const r0 = await loadReport(fakeHost(Object.fromEntries(chs.map(c => [`${c.energy}@hour`, hourRows(nov1 + 2 * HR, 3, 0.5)])), { statistic: () => 9 }), { channels: chs, meters: [], period: 'month', offset: 0, now, tariff: null, grouped: false });
  assert.equal(r0.previous, null, 'statistics from 02:00 of the 1st: a partial November');
});

// ── round 3 of the audit ──
test('after a silent yesterday the catch-up in today\'s 00:00 is carried: the row before the period is read, the totals stay whole', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), day = range('day', 0, now), calls: Parameters<typeof fakeHost>[1]['calls'] = [];
  const rows = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, [...hourRows(day.start - 3 * 86400000, 48, 0.2), ...hourRows(day.start, 12, 0.3).map((r, i) => i ? r : { ...r, change: 17 })]]));
  const load = (first: number | null | undefined) => loadReport(fakeHost(rows, { statistic: () => null, calls }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first });
  const r = await load(D(2026, 10, 1));
  assert.ok(calls.some(c => c.kind === 'statistics' && c.period === 'hour' && c.start === day.start - HR && c.end === day.start), 'the hour before the day is asked');
  assert.equal(r.buckets[0].carried, true, '00:00 holds yesterday\'s energy'); assert.ok(r.buckets.slice(1).every(b => !b.carried));
  assert.ok(Math.abs(totals(r).entrance_spm_apt9 - (17 + 11 * 0.3)) < 1e-9, 'the energy is real: the total keeps it');
  assert.equal((await load(D(2026, 10, 8))).buckets[0].carried, undefined, 'the statistics began today: nothing was silent before');
  // inside the day: the hour after a silent one
  const rows2 = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, [...hourRows(day.start - HR, 1, 0.2), ...hourRows(day.start, 12, 0.3).filter((_, i) => i !== 5)]]));
  const r2 = await loadReport(fakeHost(rows2, { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) });
  assert.deepEqual(r2.buckets.slice(0, 8).map(b => [!!b.missing, !!b.carried]), [[false, false], [false, false], [false, false], [false, false], [false, false], [true, false], [false, true], [false, false]]);
});
test('the day\'s curve: a minute without any channel\'s row is missing, one without some channel\'s row partial, never 0 W', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), day = range('day', 0, now), slot = (i: number) => ({ start: day.start + i * 300000, end: day.start + (i + 1) * 300000, mean: 400 });
  // apartment 9 silent 01:00–02:00, the whole SPM 02:00–03:00
  const five = Object.fromEntries(chs.map(c => [`${c.power.id}@5minute`, Array.from({ length: 144 }, (_, i) => i).filter(i => !(i >= 24 && i < 36) && !(i >= 12 && i < 24 && c.key === 'entrance_spm_apt9')).map(slot)]));
  const r = await loadReport(fakeHost(five, { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) });
  const c = r.curve!;
  assert.ok(c.slice(0, 12).every(p => !p.missing && !p.partial), '00:00–01:00 measured');
  assert.ok(c.slice(12, 24).every(p => p.partial && !p.missing), '01:00–02:00: one channel silent, the stack would be a partial sum');
  assert.ok(c.slice(24, 36).every(p => p.missing), '02:00–03:00: the meter silent, not 0 W');
  assert.ok(c.slice(36, 144).every(p => !p.missing && !p.partial) && c.slice(144).every(p => p.future && !p.missing), 'the rest measured, the future not a gap');
});
/** HA's recorder as it is (recorder/statistics.py): 5-minute rows compiled 10 s after their slot, hours 10 s after theirs; statistic_during_period
 * sums the whole hours inside the stretch and then the 5-minute rows that start before its end (`start_ts < end_time_ts`). A day's row is
 * reduced from the hours HA holds of it (so the running day has one, ending at midnight). */
function haRecorder(chs: Channel[], now: number, from: number, kwh5: number): Host {
  const ready = (end: number) => end + 10000 <= now, slots: number[] = []; for (let t = from; ready(t + 300000); t += 300000) slots.push(t);
  const hours = slots.filter(t => t % HR === new Date(t).getTimezoneOffset() * -60000 % HR && ready(t + HR));
  const days = (rows: number[]) => { const m = new Map<number, number>(); for (const t of rows) { const d = new Date(t); d.setHours(0, 0, 0, 0); m.set(d.getTime(), (m.get(d.getTime()) ?? 0) + 1); } return [...m].map(([d, n]) => ({ start: d, end: new Date(new Date(d).setDate(new Date(d).getDate() + 1)).getTime(), change: n * kwh5 * 12 })); };
  return { registry: async () => ({ areas: [], devices: [], entities: [] }), states: () => ({}), call: async () => {},
    async statistics(ids, start, end, period) { const out: Record<string, StatRow[]> = {}; if (period !== 'hour' && period !== 'day') return out; for (const id of ids) if (chs.some(c => c.energy === id)) { const r = period === 'hour' ? hours.filter(t => t < end && t + HR > start).map(t => ({ start: t, end: t + HR, change: kwh5 * 12 })) : days(hours).filter(d => d.start < end && d.end > start); if (r.length) out[id] = r; } return out; },
    async statistic(_id, start, end) { const inside = hours.filter(t => t >= start && t + HR <= end), mainEnd = inside.length ? inside.at(-1)! + HR : start; return { change: inside.length * kwh5 * 12 + slots.filter(t => t >= mainEnd && t < end).length * kwh5 }; },
    async energyMonth() { return null; } } as Host;
}
test('an identical day reads «=» early in the morning: today and yesterday end at the same compiled 5-minute boundary', async () => {
  const chs = channels([SPM], new Set());
  for (const [h, m, s] of [[0, 7, 0], [1, 7, 0], [0, 12, 40], [3, 20, 5]]) {
    const now = D(2026, 10, 8) + ((h * 60 + m) * 60 + s) * 1000, r = await loadReport(haRecorder(chs, now, D(2026, 10, 5), 0.02), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 5) });
    const all = Object.values(totals(r)).reduce((a, v) => a + v, 0), before = r.previous ? Object.values(r.previous).reduce((a, v) => a + v, 0) : null, d = before ? (all - before) / before * 100 : null;
    assert.ok(d !== null && Math.round(d) === 0, `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} on a flat day: «=», not ${d?.toFixed(1)} % (${all} against ${before})`);
  }
});

// ── round 4 of the audit ──
test('a read in the first seconds after a full hour (HA has not written that hour yet): its tail in the hour just gone, no «no data», no «carried»', async () => {
  const chs = channels([SPM], new Set()), sumOf = (b: { v: Record<string, number> }) => Object.values(b.v).reduce((a, v) => a + v, 0);
  for (const h of [1, 13, 23]) {
    const now = D(2026, 10, 8, h) + 5000, r = await loadReport(haRecorder(chs, now, D(2026, 10, 5), 0.02), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 5) });
    assert.deepEqual(r.buckets.filter(b => b.missing).map(b => new Date(b.at).getHours()), [], `${h}:00:05: no hour «no data»`);
    assert.deepEqual(r.buckets.filter(b => b.carried).map(b => new Date(b.at).getHours()), [], `${h}:00:05: nothing «carried» on a normal day`);
    assert.ok(sumOf(r.buckets[h - 1]) > 0 && sumOf(r.buckets[h]) === 0, `${h}:00:05: ${h - 1}:00–${h - 1}:55 in the ${h - 1}:00 bar, not in the bar of now (${sumOf(r.buckets[h - 1])} / ${sumOf(r.buckets[h])})`);
  }
  // the week at 00:00:05 on Tuesday: Monday's last hour stays on Monday
  const now = D(2026, 10, 10) + 5000, w = await loadReport(haRecorder(chs, now, D(2026, 10, 5), 0.02), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 5) });
  assert.deepEqual(w.buckets.map(b => [!!b.missing, !!b.carried]), Array.from({ length: 7 }, () => [false, false]), 'the week: no missing, no carried bar');
  assert.ok(Math.abs(sumOf(w.buckets[0]) - 3 * (23 * 12 + 11) * 0.02) < 1e-9 && sumOf(w.buckets[1]) === 0, `Monday holds its 23:00–23:55, Tuesday nothing yet (${sumOf(w.buckets[0])} / ${sumOf(w.buckets[1])})`);
});
test('a day older than the 5-minute statistics: the curve from the hourly means of every channel, 00:00 to 24:00, no gap', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), day = range('day', -15, now);
  const rows = Object.fromEntries(chs.map(c => [`${c.power.id}@hour`, Array.from({ length: 24 }, (_, i) => ({ start: day.start + i * HR, end: day.start + (i + 1) * HR, mean: 300 }))]));
  const r = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: -15, now, tariff: null, grouped: false, first: D(2026, 9, 1) });
  const c = r.curve!; assert.equal(c.length, 288);
  assert.deepEqual(c.filter(p => p.future).map(p => new Date(p.at).toTimeString().slice(0, 5)), [], 'no point after 23:00 left undrawn');
  assert.ok(c.every(p => !p.missing && !p.partial), 'no gap: every channel has its hourly mean');
  assert.equal(c[287].v.entrance_spm_apt9, 300, '23:55 from the 23:00 mean');
});
test('the rooms hint names the panel\'s own tab and its Rooms page in each language («Settings → Rooms» was no tab in English)', () => {
  for (const d of [ru, en, ro] as Array<Record<string, string>>) {
    assert.match(d['ep.roomsHint'], /\{path\}$/, `the path is built from the tab names: «${d['ep.roomsHint']}»`); assert.doesNotMatch(d['ep.roomsHint'], /→/);
  }
  assert.deepEqual([en, ro, ru].map(d => `${d['section.settings']} → ${d['setup.rooms']}`), ['Setup → Rooms', 'Configurare → Încăperi', 'Настройка → Комнаты']); // ro: the tab is «Încăperi» since the audit of 09.11 («Camere» also meant the cameras)
});

// ── round 5 of the audit ──
test('a silence that began before the period is a gap: no carried mark lost, the catch-up never the peak, the average over every day', async () => {
  const now = D(2026, 10, 8, 12), chs = channels([SPM], new Set()), day = range('day', 0, now);
  // the SPM silent from 22:00 yesterday to 07:00 today; 07:00 holds the nine hours
  const rows = Object.fromEntries(chs.map(c => [`${c.energy}@hour`, [...hourRows(day.start - 2 * 86400000, 46, 0.2), ...hourRows(day.start + 7 * HR, 5, 0.3).map((r, i) => i ? r : { ...r, change: 6 })]]));
  const r = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) });
  assert.equal(r.dataFrom, day.start, 'the statistics ran before today: they do not begin at 07:00');
  assert.deepEqual(r.buckets.slice(0, 9).map(b => [!!b.missing, !!b.carried]), [...Array.from({ length: 7 }, () => [true, false]), [false, true], [false, false]], '00:00–07:00 silent, 07:00 carried');
  const peak = r.buckets.map((b, i) => ({ v: Object.values(b.v).reduce((a, v) => a + v, 0), i, b })).filter(x => !x.b.future && !x.b.carried && x.v > 0).reduce((a, x) => x.v > a.v ? x : a);
  assert.equal(peak.i, 8, 'the costliest hour is not the catch-up at 07:00');
  // a week with Monday and Tuesday silent, back on Wednesday
  const week = (silent: number[]) => Object.fromEntries(chs.map(c => [`${c.energy}@day`, [1, 2, 3, 4, 5, 6, 7, 8].filter(d => !silent.includes(d)).map(d => ({ start: D(2026, 10, d), end: D(2026, 10, d + 1), change: d === 4 && silent.includes(3) ? 27 : 9 }))]));
  const w = await loadReport(fakeHost(week([2, 3]), { statistic: () => null }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) });
  assert.equal(w.dataFrom, D(2026, 10, 2), 'no «Статистика есть с среды»: they began on 01.11');
  assert.deepEqual(w.buckets.map(b => [!!b.missing, !!b.carried]), [[true, false], [true, false], [false, true], [false, false], [false, false], [false, false], [false, false]]);
  assert.ok(Math.abs(daysElapsed(w) - (w.upTo! - w.start) / 86400000) < 1e-9 && Math.abs(daysElapsed(w) - 6.5) < 0.004, `the average over six and a half days (up to the last counted 5 minutes), not from Wednesday (${daysElapsed(w)})`); assert.equal(counted(w).length, 7);
  const tot = Object.values(totals(w)).reduce((a, v) => a + v, 0); assert.ok(Math.abs(barAverage(w, b => Object.values(b.v).reduce((a, v) => a + v, 0)) - tot / daysElapsed(w)) < 1e-9);
  // the control: only Tuesday silent
  const c = await loadReport(fakeHost(week([3]), { statistic: () => null }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) });
  assert.deepEqual(c.buckets.map(b => [!!b.missing, !!b.carried]), [[false, false], [true, false], [false, true], [false, false], [false, false], [false, false], [false, false]]);
  // the day the statistics began: the hours before the SPM came are not silent, its first hour is not carried
  const first = range('day', -7, now), r1 = await loadReport(fakeHost(Object.fromEntries(chs.map(ch => [`${ch.energy}@hour`, hourRows(first.start + 14 * HR, 10, 0.4)])), { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: -7, now, tariff: null, grouped: false, first: first.start });
  assert.equal(r1.dataFrom, first.start + 14 * HR); assert.ok(r1.buckets.every(b => !b.missing && !b.carried), 'the first day from 14:00: nothing silent, nothing carried');
});
const SPM_OFF = dev('spm', [...spmMetrics('apt8', 'Квартира 8 (ввод)', 'unavailable'), ...spmMetrics('ev', 'Зарядка авто', 'unavailable'), ...spmMetrics('apt9', 'Квартира 9 (ввод)', 'unavailable')], { model: 'Sonoff SPM' });
test('a meter silent until now: a gap up to now, not «future»; the comparison stops where it was last heard and the badge goes', async () => {
  const now = D(2026, 10, 8, 19) + 30000, day = range('day', 0, now), prev = range('day', -1, now);
  const load = async (devs: HomeDevice[]) => { const chs = channels(devs, new Set()), calls: Parameters<typeof fakeHost>[1]['calls'] = [];
    const rows = Object.fromEntries(chs.flatMap(c => [[`${c.energy}@hour`, hourRows(prev.start - HR, 25 + 15, 0.1)], [`${c.power.id}@5minute`, Array.from({ length: 15 * 12 }, (_, i) => ({ start: day.start + i * 300000, end: day.start + (i + 1) * 300000, mean: 400 }))]]));
    return { r: await loadReport(fakeHost(rows, { calls }), { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: D(2026, 10, 1) }), calls }; };
  const { r, calls } = await load([SPM_OFF]), c = r.curve!, at = (h: number) => h * 12;
  assert.ok(c.slice(at(15), at(19)).every(p => p.missing && !p.future), '15:00–18:55: the meter silent, a gap, not still to come');
  assert.ok(c.slice(at(19)).every(p => p.future && !p.missing), 'from 19:00 still to come');
  assert.equal(c.reduce((m, p, i) => p.future ? m : i, -1), at(19) - 1, 'the now mark at 18:55, not at 14:55');
  assert.equal(r.silentSince, day.start + 15 * HR, 'silent since 15:00: no badge');
  assert.ok(calls.some(x => x.kind === 'statistic' && x.start === prev.start && x.end === prev.start + 15 * HR), 'yesterday up to 15:00, as today is');
  assert.ok(r.previous && Math.abs(r.previous.entrance_spm_apt9 - 1.5) < 1e-9, `yesterday over the same 15 hours (${r.previous?.entrance_spm_apt9})`);
  const ok = (await load([SPM])).r; assert.equal(ok.silentSince, null, 'the channels answering now: the badge stays'); assert.ok(ok.previous && Math.abs(ok.previous.entrance_spm_apt9 - 1.9) < 1e-9);
  // a past day silent from 18:00 to its end: a gap to 24:00, nothing «still to come»
  const chs = channels([SPM], new Set()), y = range('day', -1, now);
  const five = Object.fromEntries(chs.map(ch => [`${ch.power.id}@5minute`, Array.from({ length: 18 * 12 }, (_, i) => ({ start: y.start + i * 300000, end: y.start + (i + 1) * 300000, mean: 400 }))]));
  const p = (await loadReport(fakeHost(five, { statistic: () => null }), { channels: chs, meters: [], period: 'day', offset: -1, now, tariff: null, grouped: false, first: D(2026, 10, 1) })).curve!;
  assert.ok(p.every(x => !x.future), 'a finished day has nothing still to come'); assert.ok(p.slice(at(18)).every(x => x.missing) && p.slice(0, at(18)).every(x => !x.missing));
});
test('a week and a month while a channel is silent now: the stretch ends where it was last heard, not at the running day\'s clamped row', async () => {
  // Sunday 8.11 19:00:30; the silent channels last heard at 15:00 (their 5-minute means stop there, or only the hourly ones where the 5-minute are gone)
  const now = D(2026, 10, 8, 19) + 30000, day = range('day', 0, now), quiet = day.start + 15 * HR;
  const ONE = dev('spm', [...spmMetrics('apt8', 'Квартира 8 (ввод)', '150'), ...spmMetrics('ev', 'Зарядка авто', '0'), ...spmMetrics('apt9', 'Квартира 9 (ввод)', 'unavailable')], { model: 'Sonoff SPM' });
  const load = async (devs: HomeDevice[], period: 'week' | 'month', means: '5minute' | 'hour' = '5minute') => {
    const chs = channels(devs, new Set()), { start } = range(period, 0, now), prev = range(period, -1, now), calls: Parameters<typeof fakeHost>[1]['calls'] = [];
    const silent = (c: Channel) => c.power.state === 'unavailable', upTo = (c: Channel) => silent(c) ? quiet : now - 30000;
    const rows = Object.fromEntries(chs.flatMap(c => {
      // the days of the period, today's the running one (it ends at midnight); the hours from before the period before, a silent channel's up to 15:00
      const days = edges(period, start, range(period, 0, now).end).filter(t => t <= now).map(t => ({ start: t, end: t + 24 * HR, change: 2.4 }));
      const mean = means === '5minute' ? Array.from({ length: 15 * 12 }, (_, i) => ({ start: day.start + i * 300000, end: day.start + (i + 1) * 300000, mean: 400 })) : hourRows(day.start, 15, 0).map(r => ({ ...r, mean: 400 }));
      return [[`${c.energy}@day`, days], [`${c.energy}@hour`, hourRows(prev.start - HR, Math.round((upTo(c) - prev.start) / HR) + 1, 0.1)], [`${c.power.id}@${means}`, silent(c) ? mean.filter(r => r.end <= quiet) : mean]];
    }));
    return { r: await loadReport(fakeHost(rows, { calls }), { channels: chs, meters: [], period, offset: 0, now, tariff: null, grouped: false, first: D(2026, 8, 1) }), calls, prev, chs };
  };
  // the same moment of the period before: last Sunday 1.11 15:00 (6 days and 15 hours), 8 October 15:00 (7 days and 15 hours)
  for (const [period, hours] of [['week', 6 * 24 + 15], ['month', 7 * 24 + 15]] as const) {
    for (const [devs, what] of [[SPM_OFF, 'the whole SPM'], [ONE, 'apartment 9 next to working channels']] as const) {
      const { r, calls, prev } = await load([devs], period);
      assert.equal(r.silentSince, quiet, `${period}, ${what} silent since 15:00: no badge (it was ${r.silentSince === null ? 'null' : new Date(r.silentSince).toString()})`);
      assert.ok(calls.some(x => x.kind === 'statistic' && x.start === prev.start && x.end === prev.start + hours * HR), `${period}, ${what}: the period before up to the same 15:00`);
      assert.ok(r.previous && Math.abs(r.previous.entrance_spm_apt9 - hours * 0.1) < 1e-9 && Math.abs(r.previous.entrance_spm_apt8 - hours * 0.1) < 1e-9, `${period}, ${what}: the period before over the same stretch (${r.previous?.entrance_spm_apt9})`);
      assert.ok(calls.some(x => x.kind === 'statistics' && x.period === '5minute' && x.types.join() === 'mean' && x.ids.includes('sensor.entrance_spm_apt9_power') && !x.ids.includes(devs === ONE ? 'sensor.entrance_spm_apt8_power' : '-')), `${period}, ${what}: the silent channels' 5-minute means read`);
    }
    // more than 9 days ago the 5-minute means are gone: the last hourly mean says where it was last heard
    assert.equal((await load([SPM_OFF], period, 'hour')).r.silentSince, quiet, `${period}: from the hourly means when there are no 5-minute ones`);
    // the control: every channel answering, no extra read and the badge stays
    const ok = await load([SPM], period);
    assert.equal(ok.r.silentSince, null, `${period}: the channels answering now, the badge stays`); assert.ok(ok.r.previous, `${period}: compared`);
    assert.ok(!ok.calls.some(x => x.kind === 'statistics' && x.types.join() === 'mean'), `${period}: a normal refresh reads no power means for the silence`);
  }
});
test('half a year or a year left open across 1 January or 1 July reads its charging sessions again', async () => {
  const chs = channels([SPM], new Set()), s = [{ start: D(2026, 11, 30, 20), end: D(2026, 11, 30, 23), kwh: 9, peakW: 3500 }];
  for (const [period, late, next] of [['year', D(2026, 11, 31, 23, 58), D(2027, 0, 1, 0, 3)], ['half', D(2026, 5, 30, 23, 58), D(2026, 6, 1, 0, 3)]] as const) {
    const r = await loadReport(fakeHost({}), { channels: chs, meters: [], period, offset: 0, now: late, tariff: null, grouped: false, sessions: s });
    assert.equal(keptSessions(r, period, 0, late + 5 * 60000 - 1000), s, `${period}: the same period keeps its sessions`);
    assert.equal(keptSessions(r, period, 0, next), undefined, `${period} refreshed after its end: another period, the sessions read again`);
    const calls: Parameters<typeof fakeHost>[1]['calls'] = []; await loadReport(fakeHost({}, { calls }), { channels: chs, meters: [], period, offset: 0, now: next, tariff: null, grouped: false, sessions: keptSessions(r, period, 0, next) });
    assert.ok(calls.some(c => c.ids.includes('sensor.entrance_spm_ev_power')), `${period}: the charger's hours read for the new period`);
  }
  assert.equal(keptSessions(null, 'year', 0, Date.now()), undefined); assert.equal(keptSessions({ period: 'day', offset: 0, start: range('day', 0, D(2026, 10, 8)).start, sessions: s }, 'day', 0, D(2026, 10, 8)), undefined, 'a day reads them every time');
});
test('live check 08.11: meter names say what the plug feeds, not that it is a meter', async () => {
  const { meterName } = await import('../src/model/energy-load.ts');
  assert.equal(meterName('Детская · Счётчик энергии (телевизор)'), 'Телевизор');
  assert.equal(meterName('Гостиная · Розетка Xiaomi (Apple TV)'), 'Apple TV');
  assert.equal(meterName('Кухня · Розетка котла (ttec Prizi)'), 'Розетка котла');
  assert.equal(meterName('Розетка сушильной машины Ванная · Розетка сушильной машины'), 'Розетка сушильной машины');
  assert.equal(meterName('Компьютерная · Розетка компьютера (реле TS0001 с измерением)'), 'Розетка компьютера');
});
test('live check 08.11: with HA\'s Energy list the panel takes exactly its counters (the dryer and its socket are not both counted)', () => {
  const dryer = dev('dryer', [ref('sensor.bath_dryer_energy', 'energy')]), socket = dev('socket', [ref('sensor.bath_dryer_socket_energy_total', 'energy'), ref('sensor.bath_dryer_socket_energy_today', 'energy')]), feeder = dev('feeder', [ref('sensor.kitchen_cat_feeder_energy_est', 'energy')]);
  const office = dev('pc', [ref('sensor.office_pc_plug_energy', 'energy')], { roomId: 'office' });
  const m = meters([SPM, dryer, socket, feeder, office], new Set(), { name: d => d.key, room: d => d.roomId, feed: () => null, listed: new Set(['sensor.bath_dryer_socket_energy_total', 'sensor.kitchen_cat_feeder_energy_est', 'sensor.entrance_spm_ev_energy_today']) });
  assert.deepEqual(m.map(x => x.id), ['sensor.bath_dryer_socket_energy_today', 'sensor.office_pc_plug_energy'], 'a room the list does not name still counts its plugs');
});
test('live check 08.11: the spare channel with power, energy and voltage but nothing on it is hidden, network row included', async () => {
  const spm = dev('spm4', [...SPM.metrics, ...spmMetrics('ch4', 'Канал 4 (пусто)', '0')], { model: 'Sonoff SPM' }), now = new Date(2026, 10, 8, 12).getTime(), day = range('day', 0, now);
  const h = (hr: number, change: number): StatRow => ({ start: day.start + hr * 3600000, end: day.start + (hr + 1) * 3600000, change });
  const rows = { 'sensor.entrance_spm_apt9_energy_today@hour': [h(1, 1)], 'sensor.entrance_spm_apt8_energy_today@hour': [h(1, 1)], 'sensor.entrance_spm_ch4_energy_today@hour': [h(1, 0)] };
  const r = await loadReport(fakeHost(rows), { channels: channels([spm], new Set()), meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false });
  assert.ok(!r.feeds.some(f => /Канал 4/.test(f.name)), 'spare channel hidden'); assert.ok(r.feeds.some(f => f.charger), 'the charger stays even at zero');
  assert.ok(r.network.every(n => r.feeds.some(f => f.key === n.feed)), 'no network row for a hidden channel');
});
test('HA\'s Energy settings pick the channels and the tariff; the car is billed with apartment 8 when the config says so', async () => {
  const { prefChannels, prefTariff } = await import('../src/model/energy-load.ts');
  const spm = dev('spm4', [...SPM.metrics, ...spmMetrics('ch4', 'Канал 4 (пусто)', '0')], { model: 'Sonoff SPM' }), all = channels([spm], new Set());
  const prefs = { energy_sources: [{ type: 'grid', stat_energy_from: 'sensor.entrance_spm_apt8_energy_total' }, { type: 'grid', stat_energy_from: 'sensor.entrance_spm_apt9_energy_total', number_energy_price: 2.95 }, { type: 'grid', stat_energy_from: 'sensor.entrance_spm_ev_energy_total' }] };
  assert.deepEqual(prefChannels(all, prefs).map(c => c.name), ['Квартира 9', 'Квартира 8', 'Зарядка авто'], 'the spare channel is not a connection');
  assert.equal(prefChannels(all, null).length, all.length, 'no settings: every channel');
  assert.equal(prefTariff(prefs, () => undefined), 2.95); assert.equal(prefTariff({ energy_sources: [{ type: 'grid', entity_energy_price: 'input_number.tariff' }] }, id => id === 'input_number.tariff' ? '3.1' : undefined), 3.1); assert.equal(prefTariff(null, () => undefined), null);
  const now = new Date(2026, 10, 8, 12).getTime(), day = range('day', 0, now), h = (hr: number, change: number): StatRow => ({ start: day.start + hr * 3600000, end: day.start + (hr + 1) * 3600000, change });
  const r = await loadReport(fakeHost({ 'sensor.entrance_spm_apt8_energy_today@hour': [h(1, 1)], 'sensor.entrance_spm_ev_energy_today@hour': [h(2, 3)] }), { channels: prefChannels(all, prefs), meters: [], period: 'day', offset: 0, now, tariff: 2.95, chargerOf: 'entrance_spm_apt8', grouped: false });
  assert.equal(r.feeds.find(f => f.charger)?.partOf, 'entrance_spm_apt8'); assert.equal(r.tariff.lei, 2.95); assert.equal(r.tariff.assumed, false);
});
test('the tariff (owner, 09.11.2026): each bar at the price of its own time — a month at 3 lei and 100 kWh is 300, the next at 4 lei is 400', async () => {
  const { ANRE_TARIFFS, ratesOf } = await import('../src/model/energy-load.ts');
  const { cost, costOf, priceAt, lei } = await import('../src/model/energy-report.ts');
  const rates = ratesOf([{ from: '2026-11-01', lei: 4 }, { from: '2025-01-01', lei: 3 }]);
  assert.deepEqual(rates.map(r => r.lei), [3, 4], 'sorted by day whatever the order written');
  assert.equal(priceAt(rates, new Date(2026, 9, 31, 23, 59).getTime()), 3); assert.equal(priceAt(rates, new Date(2026, 10, 1).getTime()), 4); assert.equal(priceAt(rates, new Date(2024, 0, 1).getTime()), 3, 'before the first entry: the first price');
  // a year of months: October 100 kWh at 3 lei, November 100 kWh at 4 lei
  const oct = new Date(2026, 9, 1).getTime(), nov = new Date(2026, 10, 1).getTime(), now = new Date(2026, 10, 9, 12).getTime();
  const r = { buckets: [{ at: oct, v: { a: 60, b: 40 } }, { at: nov, v: { a: 70, b: 30 } }], tariff: { rates, lei: 3.5, assumed: false, source: 'panel' as const } };
  assert.equal(cost(r), 700, '300 + 400'); assert.equal(cost(r, ['a']), 60 * 3 + 70 * 4); assert.equal(costOf(r, 10, oct), 30); assert.equal(costOf(r, 10, now), 40);
  assert.equal(lei(100, r), 350, 'a share without bars of its own goes at the period\'s average price');
  // the report: the panel's own rates, then HA's one price, then ANRE's figures (assumed) with the day's price in November 2026
  const day = range('day', 0, now), h = (hr: number, change: number): StatRow => ({ start: day.start + hr * 3600000, end: day.start + (hr + 1) * 3600000, change });
  const host = fakeHost({ 'sensor.entrance_spm_apt8_energy_today@hour': [h(1, 2)], 'sensor.entrance_spm_apt9_energy_today@hour': [h(2, 3)], 'sensor.entrance_spm_ev_energy_today@hour': [h(3, 0)] }), chs = channels([SPM], new Set());
  const own = await loadReport(host, { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: rates, grouped: false });
  assert.deepEqual([own.tariff.source, own.tariff.assumed, own.tariff.lei, cost(own)], ['panel', false, 4, 20]);
  const ha = await loadReport(host, { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: 2.95, grouped: false });
  assert.deepEqual([ha.tariff.source, ha.tariff.assumed, ha.tariff.lei, Math.round(cost(ha) * 100) / 100], ['ha', false, 2.95, 14.75]);
  const anre = await loadReport(host, { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false });
  assert.deepEqual([anre.tariff.source, anre.tariff.assumed, anre.tariff.lei, anre.tariff.rates.length], ['anre', true, 3.56, 2], 'ANRE: 3,56 lei from 2 April 2026');
  assert.deepEqual(ANRE_TARIFFS, [{ from: '2025-08-01', lei: 3.59 }, { from: '2026-04-02', lei: 3.56 }]);
  // a month across a change: the average price is weighted by the energy, the forecast goes at today's price
  const mid = new Date(2026, 10, 5).getTime(), r2 = { buckets: [{ at: oct, v: { a: 100 } }, { at: nov, v: { a: 100 } }], tariff: { rates: ratesOf([{ from: '2026-10-01', lei: 3 }, { from: '2026-11-01', lei: 4 }]), lei: 0, assumed: false, source: 'panel' as const } };
  assert.equal(cost(r2) / 200, 3.5); void mid;
});
test('the tariff in the config: sorted, one per day, malformed dropped; an old config without it reads as no tariff', async () => {
  const { normaliseConfig, normaliseTariffs } = await import('../src/model/config.ts');
  assert.deepEqual(normaliseTariffs([{ from: '2026-04-02', lei: 3.56 }, { from: '2025-08-01', lei: 3.59 }, { from: '2026-04-02', lei: 3.6 }, { from: '2026-02-30', lei: 3 }, { from: '2026-01-01', lei: -1 }, { from: 20260101, lei: 3 }, { from: '2026-01-01' }, 'x']),
    [{ from: '2025-08-01', lei: 3.59 }, { from: '2026-04-02', lei: 3.6 }], 'the later entry of a day wins, 30 February is no day');
  assert.deepEqual(normaliseConfig({ schemaVersion: 1 }).config.energy, { tariffs: [] });
  assert.deepEqual(normaliseConfig({ schemaVersion: 1, energy: { tariffs: [{ from: '2026-11-09', lei: 4.123456 }] } }).config.energy.tariffs, [{ from: '2026-11-09', lei: 4.1235 }]);
  const { ru } = await import('../src/i18n/ru.ts'), { en } = await import('../src/i18n/en.ts'), { ro } = await import('../src/i18n/ro.ts');
  for (const d of [ru, en, ro]) for (const k of ['ep.tariff', 'ep.tariff.set', 'ep.tariff.ha', 'ep.tariff.until', 'ep.tariff.from', 'setup.tariff.now', 'setup.tariff.item'] as const) assert.ok(!/\d? (лей|lei)/.test((d as Record<string, string>)[k]) && / (лей|lei)/.test((d as Record<string, string>)[k]), `${k}: the lei never part from their number`);
});

// ---- the audit of 09.11.2026 (round 1): each of these fails on the code as it was ----
test('audit: 999,5 W is «1,0 kW», never «1 000 W»; the unit is a code the dictionary spells', async () => {
  const { powerText, energyText } = await import('../src/model/energy.ts'), fmt = (v: number, d: number) => v.toFixed(d);
  assert.deepEqual(powerText(999.4, fmt), { value: '999', unit: 'W' }); assert.deepEqual(powerText(999.5, fmt), { value: '1.0', unit: 'kW' }); assert.deepEqual(powerText(999.96, fmt), { value: '1.0', unit: 'kW' }); assert.deepEqual(powerText(1000, fmt), { value: '1.0', unit: 'kW' });
  assert.equal(energyText(5, fmt).unit, 'kWh');
  const dict = { ru, en, ro } as unknown as Record<string, Record<string, string>>;
  assert.deepEqual(['w', 'kw', 'kwh', 'v'].map(u => dict.ru[`ep.unit.${u}`]), ['Вт', 'кВт', 'кВт·ч', 'В']);
  for (const l of ['en', 'ro']) assert.deepEqual(['w', 'kw', 'kwh', 'v'].map(u => dict[l][`ep.unit.${u}`]), ['W', 'kW', 'kWh', 'V']);
  // one spelling per language: what the rooms say (room.w, room.kw, room.today) is what the Energy panel and the tile say
  for (const l of ['ru', 'en', 'ro']) { assert.equal(dict[l]['room.w'], `{v} ${dict[l]['ep.unit.w']}`); assert.equal(dict[l]['room.kw'], `{v} ${dict[l]['ep.unit.kw']}`); assert.ok(dict[l]['room.today'].includes(` ${dict[l]['ep.unit.kwh']} `)); }
  const latin = Object.entries(dict.ru).filter(([k, v]) => /^(ep\.|overview\.energy|setup\.tariff)/.test(k) && /(^|[^A-Za-z])(kWh|kW|W|V|A)(?![A-Za-z])/.test(v.replace(/\{[a-z]+\}/gi, '')));
  assert.deepEqual(latin.map(([k]) => k), [], 'no Latin unit left in the Russian energy texts');
});
test('audit: the first record of the tariff history is not a change; a later one inside the period is', async () => {
  const { tariffSpan } = await import('../src/model/energy-report.ts'), { ratesOf } = await import('../src/model/energy-load.ts');
  const nov = range('month', 0, new Date(2026, 10, 20, 12).getTime()), now = new Date(2026, 10, 20, 12).getTime(), base = { start: nov.start, end: nov.end, now, dataFrom: nov.start };
  const one = tariffSpan({ ...base, tariff: { rates: ratesOf([{ from: '2026-11-09', lei: 4 }]), lei: 4, assumed: false, source: 'panel' } })!;
  assert.equal(one.inside.length, 0, 'one record dated the 9th: «Тариф 4,00 с 9 ноября», not «менялся: 4,00 до 9 ноября, с 9 ноября — 4,00»'); assert.equal(one.at.lei, 4);
  const two = tariffSpan({ ...base, tariff: { rates: ratesOf([{ from: '2026-04-02', lei: 3.56 }, { from: '2026-11-09', lei: 4 }]), lei: 4, assumed: false, source: 'panel' } })!;
  assert.deepEqual([two.at.lei, two.inside.map(x => x.lei), two.cur.lei], [3.56, [4], 4]);
  const three = tariffSpan({ ...base, tariff: { rates: ratesOf([{ from: '2026-11-05', lei: 3 }, { from: '2026-11-09', lei: 4 }]), lei: 4, assumed: false, source: 'panel' } })!;
  assert.deepEqual([three.at.lei, three.inside.map(x => x.lei)], [3, [4]], 'the first record after the period began is the price of its start; the second is the change');
});
test('audit: a plug older than the feed\'s statistics counts from the day they began, as its apartment does', async () => {
  const now = new Date(2026, 10, 9, 12).getTime(), chs = channels([SPM], new Set()), nov1 = new Date(2026, 10, 1).getTime(), wk = range('week', -1, now), D = 86400000;
  const day = (from: number, n: number, change: number): StatRow[] => Array.from({ length: n }, (_, i) => ({ start: new Date(new Date(from).getFullYear(), new Date(from).getMonth(), new Date(from).getDate() + i).getTime(), end: new Date(new Date(from).getFullYear(), new Date(from).getMonth(), new Date(from).getDate() + i + 1).getTime(), change }));
  const rows = { 'sensor.entrance_spm_apt9_energy_today@day': day(nov1, 8, 5.8), 'sensor.plug_energy@day': day(new Date(2026, 8, 1).getTime(), 69, 2.88),
    'sensor.entrance_spm_apt9_energy_today@month': [{ start: nov1, end: new Date(2026, 11, 1).getTime(), change: 48.9 }], 'sensor.plug_energy@month': [{ start: new Date(2026, 8, 1).getTime(), end: new Date(2026, 9, 1).getTime(), change: 86.4 }, { start: new Date(2026, 9, 1).getTime(), end: nov1, change: 89.3 }, { start: nov1, end: new Date(2026, 11, 1).getTime(), change: 24.4 }] };
  const meter = [{ key: 'plug', id: 'sensor.plug_energy', name: 'Розетка', room: 'Кухня', feed: 'entrance_spm_apt9' }];
  assert.equal(range('week', -2, now).end, wk.start - 7 * D + 7 * D);
  const week = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: meter, period: 'week', offset: -2, now, tariff: null, grouped: true, first: nov1 });
  assert.equal(week.dataFrom, nov1); const w = byRoom(week, 'entrance_spm_apt9');
  assert.ok(Math.abs(w.rooms[0].kwh - 2.88) < 1e-9, `the week of 26.10: the plug's Sunday only, not its seven days (${w.rooms[0].kwh})`); assert.ok(w.rooms[0].kwh <= w.total && Math.abs(w.rest - (5.8 - 2.88)) < 1e-9);
  const year = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: meter, period: 'year', offset: 0, now, tariff: null, grouped: true, first: nov1 });
  assert.ok(Math.abs(byRoom(year, 'entrance_spm_apt9').rooms[0].kwh - 24.4) < 1e-9, 'the year: November only, not September and October too');
  // the statistics already ran when the period began: every row of the plug counts, as before
  const whole = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: meter, period: 'week', offset: -1, now, tariff: null, grouped: true, first: nov1 });
  assert.ok(Math.abs(byRoom(whole, 'entrance_spm_apt9').rooms[0].kwh - 7 * 2.88) < 1e-9);
});
test('audit: a browser west of the house counts the house\'s days, weeks, months and years (HA cuts its rows by the house\'s calendar)', async () => {
  const { houseZone, zone } = await import('../src/model/energy-report.ts'), { ratesOf, placeOf, readPlace } = await import('../src/model/energy-load.ts');
  const was = process.env.TZ; process.env.TZ = 'Europe/Berlin';
  try {
    const tz = 'Europe/Chisinau', now = Date.UTC(2026, 10, 9, 10), H = 3600000;
    assert.equal(houseZone(tz), tz, 'another zone than the browser\'s: counted in'); assert.equal(houseZone('Europe/Berlin'), undefined, 'the browser\'s own zone: nothing to do'); assert.equal(houseZone(null), undefined);
    assert.deepEqual(range('day', 0, now, tz), { start: Date.UTC(2026, 10, 8, 22), end: Date.UTC(2026, 10, 9, 22) });
    assert.notDeepEqual(range('day', 0, now), range('day', 0, now, tz), 'the browser\'s own midnight is an hour later');
    assert.deepEqual(range('week', -1, now, tz), { start: Date.UTC(2026, 10, 1, 22), end: Date.UTC(2026, 10, 8, 22) }, 'Monday 2.11 to Monday 9.11 in Chisinau');
    assert.deepEqual(range('month', -1, now, tz), { start: Date.UTC(2026, 8, 30, 21), end: Date.UTC(2026, 9, 31, 22) }, 'October: from summer time into winter time');
    assert.deepEqual(range('half', 0, now, tz), { start: Date.UTC(2026, 5, 30, 21), end: Date.UTC(2026, 11, 31, 22) }); assert.deepEqual(range('year', 0, now, tz), { start: Date.UTC(2025, 11, 31, 22), end: Date.UTC(2026, 11, 31, 22) });
    const oct = range('month', -1, now, tz), days = edges('month', oct.start, oct.end, tz);
    assert.equal(days.length, 31); assert.equal(days[1], Date.UTC(2026, 9, 1, 21), 'the 2nd'); assert.equal(days[25], Date.UTC(2026, 9, 25, 22), 'the 26th, after the clocks went back'); assert.equal(days[25] - days[24], 25 * H);
    const yr = range('year', 0, now, tz), months = edges('year', yr.start, yr.end, tz); assert.equal(months.length, 12); assert.equal(months[10], Date.UTC(2026, 9, 31, 22), 'November begins at the house\'s midnight'); assert.equal(months[3], Date.UTC(2026, 2, 31, 21));
    const half = edges('half', range('half', 0, now, tz).start, range('half', 0, now, tz).end, tz); assert.equal(zone(tz).parts(half[1]).wd, 1, 'weeks from the house\'s Monday'); assert.equal(zone(tz).parts(half[1]).h, 0);
    assert.equal(sameMoment('day', range('day', 0, now, tz).start, range('day', -1, now, tz).start, now, tz), now - 24 * H);
    assert.equal(sameMoment('month', range('month', 0, now, tz).start, oct.start, now, tz), Date.UTC(2026, 9, 9, 9), 'the 9th of October at the same clock time (summer time then)');
    assert.equal(ratesOf([{ from: '2026-11-09', lei: 4 }], tz)[0].from, Date.UTC(2026, 10, 8, 22), 'a tariff day begins at the house\'s midnight');
    assert.equal(placeOf('day', -1, now, tz), 'day.2026-11-08'); assert.deepEqual(readPlace('day.2026-11-08', now, tz), { period: 'day', offset: -1 });
    // the report reads those very stretches, and the rows HA cut by the house's days land in their own bars
    const chs = channels([SPM], new Set()), wk = range('week', -1, now, tz), calls: Array<{ kind: string; ids: string[]; start: number; end: number; period?: string; types: string[] }> = [];
    const rows = { 'sensor.entrance_spm_apt9_energy_today@day': Array.from({ length: 7 }, (_, i) => ({ start: wk.start + i * 24 * H, end: wk.start + (i + 1) * 24 * H, change: i + 1 })) };
    const r = await loadReport(fakeHost(rows, { statistic: () => null, calls }), { channels: chs, meters: [], period: 'week', offset: -1, now, tariff: null, grouped: false, tz });
    assert.deepEqual(r.buckets.map(b => b.v.entrance_spm_apt9), [1, 2, 3, 4, 5, 6, 7], 'Monday\'s row in Monday\'s bar'); assert.equal(r.start, wk.start); assert.equal(r.tz, tz);
    assert.ok(calls.some(c => c.kind === 'statistics' && c.period === 'day' && c.start === wk.start && c.end === wk.end));
  } finally { process.env.TZ = was; }
});
test('audit: HA\'s Energy settings pick the feeds, the car\'s charger stays; the tile and the panel read «now» with one function', async () => {
  const { prefChannels, feedNow } = await import('../src/model/energy-load.ts'), all = channels([SPM], new Set());
  const prefs = { energy_sources: [{ type: 'grid', stat_energy_from: 'sensor.entrance_spm_apt9_energy_total' }, { type: 'grid', stat_energy_from: 'sensor.entrance_spm_apt8_energy_total' }], device_consumption: [{ stat_consumption: 'sensor.entrance_spm_ev_energy_total' }] };
  assert.deepEqual(prefChannels(all, prefs).map(c => c.name), ['Квартира 9', 'Квартира 8', 'Зарядка авто'], 'the charger listed under «devices» in HA is still a channel of the feed');
  const spare = dev('spm2', [...spmMetrics('apt8', 'Квартира 8 (ввод)', '150'), ...spmMetrics('ch4', 'Канал 4', '0')], { model: 'Sonoff SPM' });
  assert.deepEqual(prefChannels(channels([spare], new Set()), { energy_sources: [{ type: 'grid', stat_energy_from: 'sensor.entrance_spm_apt8_energy_total' }] }).map(c => c.name), ['Квартира 8'], 'a channel that is neither a grid connection nor the charger is still left out');
  assert.deepEqual(prefChannels(all, { energy_sources: [{ type: 'grid', stat_energy_from: 'sensor.other_meter_energy' }] }).length, 3, 'a grid list that names none of them picks nothing');
  assert.deepEqual(feedNow(all), { watts: 1250, split: { entrance_spm_apt9: 1100, entrance_spm_apt8: 150, entrance_spm_ev: 0 } });
  const silent = dev('spm', [...spmMetrics('apt8', 'Квартира 8 (ввод)', '150'), ...spmMetrics('apt9', 'Квартира 9 (ввод)', 'unavailable')], { model: 'Sonoff SPM' });
  assert.equal(feedNow(channels([silent], new Set())).watts, null, 'one silent channel: not known, never the sum of the rest'); assert.equal(feedNow([]).watts, null);
  const kw = [{ key: 'a', power: ref('sensor.a_power', 'power', '2.5', 'kW') }]; assert.equal(feedNow(kw).watts, 2500);
});
test('audit: yesterday opened five seconds after midnight keeps its last hour, and is read once more', async () => {
  const { settleDelay } = await import('../src/model/energy-report.ts');
  const now = new Date(2026, 10, 9, 0, 0, 5).getTime(), chs = channels([SPM], new Set()), day = range('day', -1, now), calls: Array<{ kind: string; ids: string[]; start: number; end: number; period?: string; types: string[] }> = [];
  // HA has not written the 23:00 row yet; statistic_during_period already holds 23:00–23:55 of it in its 5-minute tail
  const rows = { 'sensor.entrance_spm_apt9_energy_today@hour': hourRows(day.start, 23, 0.5) };
  const r = await loadReport(fakeHost(rows, { calls, statistic: (id, a, b) => id.includes('apt9') && a === day.start && b === day.end ? 23 * 0.5 + 0.46 : 0 }), { channels: chs, meters: [], period: 'day', offset: -1, now, tariff: null, grouped: false, first: day.start - 30 * 86400000 });
  assert.ok(!r.buckets[23].missing, '23:00 is not «Счётчик не передавал данные»'); assert.ok(Math.abs(r.buckets[23].v.entrance_spm_apt9 - 0.46) < 1e-9); assert.ok(Math.abs(totals(r).entrance_spm_apt9 - 11.96) < 1e-9);
  assert.equal(settleDelay(r), 85000, 'read again a minute and a half after the period ended'); assert.equal(settleDelay({ offset: -1, end: day.end, now: day.end + 90000 }), null); assert.equal(settleDelay({ offset: 0, end: day.end, now: day.end + 5 }), null, 'the running period refreshes itself');
  // an older past period asks nothing more than before
  const calls2: typeof calls = []; await loadReport(fakeHost(rows, { calls: calls2, statistic: () => 0 }), { channels: chs, meters: [], period: 'day', offset: -1, now: now + 3600000, tariff: null, grouped: false });
  assert.equal(calls2.filter(c => c.kind === 'statistic' && c.start === day.start).length, 0);
});
test('audit: the panel\'s place in the address is the period and the day it starts on: a reload and midnight keep it', async () => {
  const { placeOf, readPlace } = await import('../src/model/energy-load.ts');
  const late = new Date(2026, 10, 9, 23, 50).getTime(), after = new Date(2026, 10, 10, 0, 10).getTime();
  assert.equal(placeOf('day', 0, late), null, 'today is no filter'); assert.equal(placeOf('month', 0, late), 'month'); assert.equal(placeOf('day', -1, late), 'day.2026-11-08'); assert.equal(placeOf('week', -1, late), 'week.2026-11-02'); assert.equal(placeOf('half', -1, late), 'half.2026-01-01'); assert.equal(placeOf('year', -2, late), 'year.2024-01-01');
  assert.deepEqual(readPlace('day.2026-11-08', late), { period: 'day', offset: -1 });
  assert.deepEqual(readPlace('day.2026-11-08', after), { period: 'day', offset: -2 }, 'after midnight it is the same day, now two back: «Раньше» goes to the 7th, «Позже» to the 9th');
  assert.equal(placeOf('day', readPlace('day.2026-11-08', after).offset - 1, after), 'day.2026-11-07'); assert.equal(placeOf('day', readPlace('day.2026-11-08', after).offset + 1, after), 'day.2026-11-09');
  for (const [p, o] of [['day', -40], ['week', -7], ['month', -13], ['half', -3], ['year', -1]] as const) assert.deepEqual(readPlace(placeOf(p, o, late), late), { period: p, offset: o });
  for (const bad of [null, undefined, '', 'now', 'day.2026-13-99x', 'decade', 'day.2027-01-01']) assert.deepEqual(readPlace(bad, late), { period: 'day', offset: 0 }, String(bad));
  assert.deepEqual(readPlace('year', late), { period: 'year', offset: 0 });
});
test('audit: «в среднем за день» only once an hour of the period is counted, and over the counted stretch', async () => {
  const { averageKnown } = await import('../src/model/energy-report.ts');
  const chs = channels([SPM], new Set()), mon = new Date(2026, 10, 9).getTime(), first = mon - 30 * 86400000, perMin = 17.28 / 1440;
  const at = async (now: number) => loadReport(fakeHost({}, { statistic: (id, a, b) => id.includes('apt9') && a === mon ? (b - a) / 60000 * perMin : id.includes('apt9') ? 17.28 * 7 : 0 }), { channels: chs, meters: [], period: 'week', offset: 0, now, tariff: null, grouped: false, first });
  const early = await at(mon + 7 * 60000); assert.equal(averageKnown(early), false, '00:07 on a Monday: five counted minutes are no daily average'); assert.equal(barAverage(early, b => b.v.entrance_spm_apt9), 0, 'no dashed line either');
  const later = await at(mon + 67 * 60000); assert.equal(averageKnown(later), true);
  const perDay = totals(later).entrance_spm_apt9 / daysElapsed(later); assert.ok(Math.abs(perDay - 17.28) < 1e-6, `a level house reads its 17,28 kWh a day at 01:07 (${perDay})`); assert.ok(Math.abs(barAverage(later, b => b.v.entrance_spm_apt9) - 17.28) < 1e-6);
});
test('audit: the month\'s forecast paces from the day the statistics began; the running month asks no second month read', async () => {
  const now = new Date(2026, 10, 30, 12).getTime(), nov = range('month', 0, now), first = new Date(2026, 10, 20).getTime(), D = 86400000;
  const base = { period: 'day', offset: 0, start: 0, end: 0, now, feeds: [], network: [], power: null, buckets: [], previous: null, devices: [], grouped: false, sessions: null, dataFrom: null, tariff: { rates: [{ from: 0, lei: 3 }, { from: new Date(2026, 10, 25).getTime(), lei: 4 }], lei: 3.5, assumed: false, source: 'panel' } } as EnergyReport;
  const f = forecast({ ...base, month: { ...nov, kwh: 181.4, from: first } })!; assert.ok(Math.abs(f.kwh - 181.4 / 10.5 * 30) < 1e-6, `ten and a half days of statistics, thirty of the month (${f.kwh})`); assert.ok(Math.abs(f.lei - f.kwh * 4) < 1e-6, 'the whole month at today\'s price');
  assert.ok(Math.abs(forecast({ ...base, month: { ...nov, kwh: 181.4 } })!.kwh - 181.4 / 29.5 * 30) < 1e-6, 'statistics older than the month: from the 1st, as before');
  assert.equal(forecast({ ...base, now: first + D / 4, month: { ...nov, kwh: 5, from: first } }), null, 'not before half a day of statistics');
  // the report: the month's own figure is its running total (no energyMonth read), `from` set when the statistics began inside it
  const chs = channels([SPM], new Set()); let months = 0;
  const host = fakeHost({}, { statistic: (id, a) => a === nov.start ? (id.includes('apt9') ? 100 : id.includes('apt8') ? 50 : 31.4) : 0 }); host.energyMonth = async () => { months++; return 999; };
  const m = await loadReport(host, { channels: chs, meters: [], period: 'month', offset: 0, now, tariff: null, grouped: false, first });
  assert.equal(months, 0); assert.ok(Math.abs(m.month!.kwh - 181.4) < 1e-9); assert.equal(m.month!.from, first); assert.ok(forecast(m)!.kwh > 500);
  const d = await loadReport(host, { channels: chs, meters: [], period: 'day', offset: 0, now, tariff: null, grouped: false, first: nov.start - D }); assert.equal(months, 1, 'another period still asks for the month'); assert.equal(d.month!.kwh, 999); assert.equal(d.month!.from, undefined);
});
test('audit: a month across a tariff change: the period\'s price is lei ÷ kWh, each day at its own', async () => {
  const { ratesOf } = await import('../src/model/energy-load.ts'), { cost } = await import('../src/model/energy-report.ts');
  const now = new Date(2026, 10, 20, 12).getTime(), nov = range('month', 0, now), chs = channels([SPM], new Set());
  const days = Array.from({ length: 19 }, (_, i) => ({ start: new Date(2026, 10, 1 + i).getTime(), end: new Date(2026, 10, 2 + i).getTime(), change: 10 }));
  const r = await loadReport(fakeHost({ 'sensor.entrance_spm_apt9_energy_today@day': days }, { statistic: () => null }), { channels: chs, meters: [], period: 'month', offset: 0, now, tariff: ratesOf([{ from: '2025-01-01', lei: 3 }, { from: '2026-11-11', lei: 4 }]), grouped: false, first: nov.start - 86400000 });
  assert.equal(cost(r), 10 * 10 * 3 + 9 * 10 * 4); assert.ok(Math.abs(r.tariff.lei - 660 / 190) < 1e-6, `the average price is weighted by the energy (${r.tariff.lei})`);
});
test('audit: the day the clocks change: the axis says the hours where the clock shows them, a bar is named by its clock hour', async () => {
  const { dayTicks, hourEnd, zone } = await import('../src/model/energy-report.ts'), H = 3600000;
  const oct = range('day', 0, new Date(2026, 9, 25, 12).getTime()), mar = range('day', 0, new Date(2026, 2, 29, 12).getTime()), nov = range('day', 0, new Date(2026, 10, 9, 12).getTime());
  assert.equal((oct.end - oct.start) / H, 25); assert.equal((mar.end - mar.start) / H, 23);
  for (const d of [oct, mar, nov]) { const ticks = dayTicks(d.start, d.end); assert.deepEqual(ticks.map(x => x.h), [0, 6, 12, 18, 24]); assert.equal(ticks[0].at, d.start); assert.equal(ticks[4].at, d.end); for (const x of ticks.slice(0, 4)) assert.equal(new Date(x.at).getHours(), x.h); }
  assert.equal(dayTicks(oct.start, oct.end)[2].at, oct.start + 13 * H, 'noon of the 25-hour day is 13 hours in, not in the middle'); assert.equal(dayTicks(mar.start, mar.end)[2].at, mar.start + 11 * H);
  const names = (d: { start: number; end: number }) => edges('day', d.start, d.end).map(at => ({ from: new Date(at).getHours(), ...hourEnd(at) }));
  const o = names(oct), twice = o.filter(x => x.twice); assert.equal(twice.length, 2); assert.equal(twice[0].from, twice[1].from, 'the repeated hour is marked both times');
  for (const x of [...o, ...names(mar), ...names(nov)]) assert.equal(x.h, (x.from + 1) % 24, 'never «03:00–03:00» or «02:00–04:00»');
  assert.equal(names(mar).filter(x => x.twice).length, 0); assert.equal(names(nov).filter(x => x.twice).length, 0);
  assert.deepEqual(hourEnd(Date.UTC(2026, 9, 25, 0), 'Europe/Chisinau'), { h: 4, mi: 0, twice: true }); assert.equal(zone('Europe/Chisinau').parts(Date.UTC(2026, 9, 25, 0)).h, 3);
});

// CL-06 (audit 02.12.2026): the boiler's part-load kW counted as electricity when the boiler module did not detect the house's names
test('a hydronic boiler is recognised by its own device without the module: its kW is not electricity', async () => {
  const { boilerDeviceIds, hydronicDevices } = await import('../src/model/energy.ts');
  const st = (unit: string, dc?: string) => ({ state: '1', attributes: { unit_of_measurement: unit, ...(dc ? { device_class: dc } : {}) }, last_changed: '', last_updated: '' });
  const reg = { areas: [], devices: [], entities: [
    { entity_id: 'sensor.k_boiler_flow_temp', device_id: 'B' }, { entity_id: 'sensor.k_boiler_pressure', device_id: 'B' }, { entity_id: 'sensor.k_boiler_partload_kw', device_id: 'B' }, { entity_id: 'switch.k_boiler_dhw_enable', device_id: 'B' },
    { entity_id: 'sensor.k_plug_power', device_id: 'P' }, { entity_id: 'sensor.k_plug_pressure', device_id: 'P' },
    { entity_id: 'sensor.heatpump_flow_temp', device_id: 'H' },
    { entity_id: 'sensor.hp_flow_temperature', device_id: 'E' }, { entity_id: 'sensor.hp_pressure', device_id: 'E' }, { entity_id: 'sensor.hp_power', device_id: 'E' },
  ], states: { 'sensor.hp_flow_temperature': st('°C', 'temperature'), 'sensor.hp_pressure': st('bar', 'pressure'), 'sensor.hp_power': st('kW', 'power'), 'sensor.k_boiler_flow_temp': st('°C', 'temperature'), 'sensor.k_boiler_pressure': st('bar', 'pressure'), 'sensor.k_boiler_partload_kw': st('kW', 'power'), 'sensor.k_plug_power': st('W', 'power'), 'sensor.k_plug_pressure': st('hPa', 'pressure'), 'sensor.heatpump_flow_temp': st('°C', 'temperature') } } as never;
  assert.deepEqual([...hydronicDevices(reg)], ['B']);
  assert.deepEqual([...boilerDeviceIds([], reg)], ['B']);
});

// EC-02 (audit 02.12.2026): half a year's bar is a week; a tariff change inside that week billed the whole week at the old price
test('a week of the half-year cut by a tariff change is billed by its days, and the bars add up to the total', async () => {
  const { cost, barCost, sum } = await import('../src/model/energy-report.ts');
  const now = new Date(2026, 11, 3, 12).getTime(), chs = channels([SPM], new Set()), D = 86400000;
  const mon = new Date(2026, 10, 30).getTime(), day = (d: number, change: number): StatRow => ({ start: mon + d * D, end: mon + (d + 1) * D, change });
  const rows = { 'sensor.entrance_spm_apt9_energy_today@day': [day(0, 10), day(1, 20), day(2, 30)] }; // Monday 30.11 at 3 lei, 1 and 2 December at 4 lei
  const tariff = [{ from: new Date(2026, 0, 1).getTime(), lei: 3 }, { from: new Date(2026, 11, 1).getTime(), lei: 4 }];
  const r = await loadReport(fakeHost(rows, { statistic: () => null }), { channels: chs, meters: [], period: 'half', offset: 0, now, tariff, grouped: false });
  assert.ok(Math.abs(cost(r) - (10 * 3 + 50 * 4)) < 1e-9, `the week is 10 kWh at 3 and 50 at 4: ${cost(r)}`);
  const week = r.buckets.find(b => b.at <= mon + D && sum(b.v) > 0)!;
  assert.ok(Math.abs(barCost(r, week) - 230) < 1e-9, 'the bar\'s readout says the same lei');
  assert.ok(Math.abs(r.buckets.reduce((a, b) => a + barCost(r, b), 0) - cost(r)) < 1e-9);
  assert.ok(Math.abs(r.tariff.lei - 230 / 60) < 1e-6, 'the average price over the period follows the days');
});
test('EC2-05 (audit 06.12.2026): an apartment\'s rooms are billed at the apartment\'s own price of the period — the rooms\' total is the apartment\'s own sum', async () => {
  const { ratesOf } = await import('../src/model/energy-load.ts');
  const { cost, priceOf } = await import('../src/model/energy-report.ts');
  // a week a tariff changed in: 14 kWh of apartment 9 at 3 lei on the 30th, 86 kWh at 4 lei after; apartment 8 the other way round
  const rates = ratesOf([{ from: '2026-12-01', lei: 4 }, { from: '2025-01-01', lei: 3 }]);
  const d30 = new Date(2026, 10, 30).getTime(), d1 = new Date(2026, 11, 1).getTime();
  const r = { buckets: [{ at: d30, v: { a9: 14, a8: 50 } }, { at: d1, v: { a9: 86, a8: 10 } }], tariff: { rates, lei: (14 * 3 + 86 * 4 + 50 * 3 + 10 * 4) / 160, assumed: false, source: 'panel' as const } };
  assert.equal(Math.round(100 * priceOf(r, ['a9']) * 100) / 100, cost(r, ['a9']), '100 kWh at the apartment\'s price = its block\'s 386 lei');
  assert.equal(cost(r, ['a9']), 14 * 3 + 86 * 4);
  assert.ok(Math.abs(100 * r.tariff.lei - cost(r, ['a9'])) > 5, 'the house\'s average would have said another sum');
  assert.equal(priceOf({ buckets: [], tariff: r.tariff }, ['a9']), r.tariff.lei, 'no energy: the period\'s average');
});
