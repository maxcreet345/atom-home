import type { Registry, StateRow, AreaRow, DeviceRow, EntityRow, FloorRow } from '../model/registry.ts';
import { serviceNames } from '../model/registry.ts';
import type { FeederLog } from '../modules/feeder-log.ts';
import type { AirTask } from '../model/air.ts';
import { previewStatistic, previewStatistics, type PreviewStats } from './preview-stats.ts';
import { houseIso, houseMonthStart } from './zone.ts';
/** The slice of the HA frontend `hass` object the panel uses. Authentication stays with HA. */
export interface Hass {
  states: Record<string, { state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }>;
  user?: { id: string; is_admin: boolean; name?: string };
  connected?: boolean; language?: string;
  /** the house's actions (`{domain: {service: {…}}}`): only their names are read, for the hints of «Настройка → Кнопки» */
  services?: Record<string, Record<string, unknown>>;
  /** Home Assistant's own settings; `time_zone` is the house's zone (IANA name) */
  config?: { time_zone?: string };
  callWS<T = unknown>(message: Record<string, unknown>): Promise<T>;
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
  connection?: { subscribeEvents?(cb: (e: unknown) => void, type: string): Promise<() => void>; subscribeMessage?<T = unknown>(cb: (message: T) => void, message: Record<string, unknown>): Promise<() => void> };
}
/** An HA automation that touches a card (AUTO-2 of the audit): read-only — the panel never turns automations on or off. */
export interface AutomationRow { entityId: string; name: string; description: string; enabled: boolean; lastTriggered: string | null; entities: string[]; devices: string[]; areas: string[] }
export type StatPeriod = '5minute' | 'hour' | 'day' | 'week' | 'month';
export type StatType = 'change' | 'mean' | 'min' | 'max';
export interface StatRow { start: number; end: number; change?: number | null; mean?: number | null; min?: number | null; max?: number | null }
/** Units by HA's unit class: the keys are the recorder's closed UNIT_SCHEMA (`electric_current`, not `current`: HA refuses the whole read otherwise). */
export const UNITS = { energy: 'kWh', power: 'W', voltage: 'V', electric_current: 'A' };
const ms = (v: unknown): number => typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : Date.parse(String(v));
type StatRead = (ids: string[], start: number, end: number, period: StatPeriod, types: StatType[]) => Promise<Record<string, StatRow[]>>;
/** HA moves a day, week or month query to its own boundaries (recorder/statistics.py, _statistics_during_period_with_session): the start back
 * to midnight, Monday or the 1st, the end on to the boundary after the end's day, week or month. The panel's end is the next period's start, so
 * HA would add one more day, week or month (the week of 26.10 got Monday 2.11). Asked up to a millisecond before the end, every row outside
 * [start, end) dropped. The live host and the preview both read through this. */
export async function withinPeriod(read: StatRead, ids: string[], start: number, end: number, period: StatPeriod, types: StatType[]): Promise<Record<string, StatRow[]>> {
  if (period !== 'day' && period !== 'week' && period !== 'month') return read(ids, start, end, period, types);
  const raw = await read(ids, start, end - 1, period, types), out: Record<string, StatRow[]> = {};
  for (const [id, rows] of Object.entries(raw)) { const r = rows.filter(x => x.start >= start && x.start < end); if (r.length) out[id] = r; }
  return out;
}
export interface Host {
  registry(): Promise<Pick<Registry, 'areas' | 'devices' | 'entities' | 'floors'>>;
  /** The house's actions by domain (SYS6-16): the hints of «Настройка → Кнопки»; absent where not known. */
  services?(): Record<string, string[]>;
  states(): Record<string, StateRow>;
  call(domain: string, service: string, data: Record<string, unknown>): Promise<void>;
  history?(entityIds: string[], hours: number): Promise<Record<string, Array<[number, number]>>>;
  /** Preview only: a recorded frame that stands in for a camera's live stream (the stream or entity name), so the preview shows what a device would. */
  previewFrame?(id: string): string | null;
  /** Raw WebSocket command on the authenticated connection (modules such as the go2rtc player need Supervisor ingress info). */
  ws?<T = unknown>(message: Record<string, unknown>): Promise<T>;
  /** Subscription on the authenticated connection (WebRTC offer/answer/candidates for the camera stream). Resolves to the unsubscribe function. */
  subscribe?<T = unknown>(message: Record<string, unknown>, callback: (message: T) => void): Promise<() => void>;
  /** Automations referencing entities, devices or areas (read-only, `atom_home/automations`); an older backend yields []. */
  automations?(): Promise<AutomationRow[]>;
  /** The feeder's journal, eaten grams and desiccant from Xiaomi's cloud (read-only, `atom_home/feeder/log`); null when the backend or the cloud has none. */
  feederLog?(entityId: string, fresh?: boolean): Promise<FeederLog | null>;
  /** «Fix it» jobs of the Air card, run by the integration so they finish with the panel closed: on until the reading is back to normal. */
  /** HA's long-term statistics (`recorder/statistics_during_period`), read-only: rows per id, energy in kWh and power in W. Throws when the read fails. */
  statistics?(ids: string[], start: number, end: number, period: StatPeriod, types: StatType[]): Promise<Record<string, StatRow[]>>;
  /** One figure over a fixed stretch (`recorder/statistic_during_period`). Throws when the read fails. */
  statistic?(id: string, start: number, end: number, types: StatType[]): Promise<{ change?: number | null; min?: number | null; max?: number | null }>;
  energyMonth?(statisticIds: string[]): Promise<number | null>; /* kWh since the 1st of this month from HA's statistics; null: not known */
  airTasks?(): Promise<AirTask[] | null>; /* null: the read failed, which says nothing about the jobs */
  airStart?(task: Omit<AirTask, 'startedAt'>): Promise<void>;
  airStop?(device: string): Promise<void>;
  /** Each named device's arrangement of the cards (`atom_home/layouts/*`, model/tile-layout.ts): any resident reads and writes their own; an older integration throws on `get`. */
  layouts?: { get(): Promise<unknown>; set(profile: string, name: string, scopes: Record<string, Array<[string, number, number]>>, expectedRev?: number): Promise<{ rev: number }>; remove(profile: string): Promise<boolean> };
  readonly admin: boolean; readonly online: boolean;
  /** The house's time zone (IANA name, Home Assistant's `config.time_zone`); undefined when not known — the browser's zone is used then (runtime/zone.ts). */
  readonly timeZone?: string;
  /** the signed-in HA user (its person carries the staff label of an office's security); null in a preview without one */
  readonly userId?: string | null;
}
const toRow = (e: Record<string, unknown>): EntityRow => ({
  entity_id: String(e.entity_id), device_id: (e.device_id as string | null) ?? null, area_id: (e.area_id as string | null) ?? null, name: (e.name as string | null) ?? null, original_name: (e.original_name as string | null) ?? null,
  platform: String(e.platform ?? ''), entity_category: (e.entity_category as EntityRow['entity_category']) ?? null, disabled_by: (e.disabled_by as string | null) ?? null, hidden_by: (e.hidden_by as string | null) ?? null,
  icon: (e.icon as string | null) ?? null, original_icon: (e.original_icon as string | null) ?? null, device_class: ((e.original_device_class ?? e.device_class) as string | null) ?? null, unit: (e.unit_of_measurement as string | null) ?? null, has_entity_name: e.has_entity_name === true, labels: Array.isArray(e.labels) ? (e.labels as unknown[]).map(String) : [],
  translation_key: (e.translation_key as string | null) ?? null, vacuum: vacuumOptions(e),
});
/** Only what the panel reads of a vacuum's registry options: the rooms linked to areas and the robot's own names for them. */
function vacuumOptions(e: Record<string, unknown>): EntityRow['vacuum'] {
  const o = (e.options as Record<string, unknown> | undefined)?.vacuum as Record<string, unknown> | undefined;
  if (!o || typeof o.area_mapping !== 'object' || !o.area_mapping) return null;
  const seg = Array.isArray(o.last_seen_segments) ? o.last_seen_segments as Array<Record<string, unknown>> : [];
  const areas = Object.fromEntries(Object.entries(o.area_mapping as Record<string, unknown>).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).map(String)]));
  return { areas, segments: seg.map(x => ({ id: String(x.id), name: String(x.name ?? x.id) })) };
}
/** The month so far over several meters: each meter's latest monthly row; null as soon as one meter has no figure (a sum without it would lie).
 * `since` (the house's 1st, round 2 of the audit): a row that began before it is LAST month's — in the first hour of a month, and for a meter
 * silent since last month, the latest row was the whole of the month before, shown under the new month's name. `tail`: what each meter counted
 * after its monthly row ends (monthTail) — the row holds finished hours only, so the tile and the forecast lagged the «Месяц» tab by the
 * running hour. A meter with neither a row of this month nor a tail has no figure. */
export function monthTotal(ids: string[], raw: Record<string, Array<{ start?: unknown; change?: unknown }>> | null | undefined, since?: number, tail?: Record<string, number> | null): number | null {
  let sum = 0;
  for (const id of ids) {
    const rows = (Array.isArray(raw?.[id]) ? [...raw![id]] : []).filter(r => since === undefined || ms(r.start) >= since).sort((a, b) => ms(a.start) - ms(b.start)), v = rows[rows.length - 1]?.change, t = tail?.[id];
    const row = typeof v === 'number' && Number.isFinite(v) ? v : null; if (row === null && typeof t !== 'number') return null;
    sum += (row ?? 0) + (t ?? 0);
  }
  return sum;
}
const HOUR = 3600000, FIVE = 300000;
/** What each meter counted after the finished hours a monthly row is built from: its 5-minute rows of the running hour. Home Assistant writes an
 * hour's row together with that hour's last 5 minutes (recorder/statistics.py: the hourly pass runs when the slot of :55 is compiled), so in the
 * first moments of an hour, while no meter has its :55 slot yet, the hour before is not in the monthly row either and is taken from here too.
 * Never before `monthStart`. A meter without such rows is absent from the answer. */
export function monthTail(ids: string[], five: Record<string, Array<{ start?: unknown; change?: unknown }>> | null | undefined, now: number, monthStart: number): Record<string, number> {
  const hour = Math.floor(now / HOUR) * HOUR, rows = (id: string) => Array.isArray(five?.[id]) ? five![id] : [];
  const compiled = now - hour >= 120000 || ids.some(id => rows(id).some(r => ms(r.start) === hour - FIVE)), cut = Math.max(monthStart, compiled ? hour : hour - HOUR), out: Record<string, number> = {};
  for (const id of ids) { const mine = rows(id).filter(r => ms(r.start) >= cut && typeof r.change === 'number' && Number.isFinite(r.change)); if (mine.length) out[id] = mine.reduce((a, r) => a + (r.change as number), 0); }
  return out;
}
/** Live host over the authenticated `hass` object: registry via WebSocket (read-only), states from hass, commands via callService.
 * HA hands the panel a new `hass` on every state change, several times a second. One host lives as long as the panel and reads the current
 * `hass` when asked: effects keyed on the host must not restart with every update (the chart blinked and every panel re-queried HA, 05.11.2026). */
export function liveHost(current: () => Hass): Host {
  return {
    get timeZone() { return current().config?.time_zone; },
    get admin() { return current().user?.is_admin === true; },
    get userId() { return current().user?.id ?? null; },
    get online() { return current().connected !== false; },
    states: () => current().states,
    // read once per new `hass.services` (it changes when an integration adds an action, not with every state)
    services: (() => { let raw: unknown, out: Record<string, string[]> = {}; return () => { const now = current().services; if (now !== raw) { raw = now; out = serviceNames(now); } return out; }; })(),
    async registry() {
      const [areas, devices, entities, floors] = await Promise.all([
        current().callWS<AreaRow[]>({ type: 'config/area_registry/list' }), current().callWS<Array<Record<string, unknown>>>({ type: 'config/device_registry/list' }), current().callWS<Array<Record<string, unknown>>>({ type: 'config/entity_registry/list' }),
        // the floors only name the buildings of the Energy panel: an HA that will not say (older, no floors) is one building, never a failed load
        current().callWS<FloorRow[]>({ type: 'config/floor_registry/list' }).catch(() => [] as FloorRow[]),
      ]);
      return { areas, devices: devices.map(d => ({ id: String(d.id), name: ((d.name_by_user ?? d.name) as string | null) ?? null, model: (d.model as string | null) ?? null, model_id: (d.model_id as string | null) ?? null, manufacturer: (d.manufacturer as string | null) ?? null, area_id: (d.area_id as string | null) ?? null, entry_type: (d.entry_type as string | null) ?? null, disabled_by: (d.disabled_by as string | null) ?? null, via_device_id: (d.via_device_id as string | null) ?? null, labels: Array.isArray(d.labels) ? (d.labels as unknown[]).map(String) : [] } satisfies DeviceRow)), entities: entities.map(toRow), floors };
    },
    async call(domain, service, data) { await current().callService(domain, service, data); },
    ws: <T,>(message: Record<string, unknown>) => current().callWS<T>(message),
    async automations() { try { const rows = await current().callWS<AutomationRow[]>({ type: 'atom_home/automations' }); return Array.isArray(rows) ? rows : []; } catch { return []; } },
    async feederLog(entityId, fresh = false) { try { return await current().callWS<FeederLog | null>({ type: 'atom_home/feeder/log', entity_id: entityId, fresh }); } catch { return null; } },
    async airTasks() { try { const r = await current().callWS<AirTask[]>({ type: 'atom_home/air/tasks' }); return Array.isArray(r) ? r : null; } catch { return null; } },
    async statistics(ids, start, end, period, types) {
      if (!ids.length) return {};
      return withinPeriod(async (ids, start, end, period, types) => {
        const raw = await current().callWS<Record<string, Array<Record<string, unknown>>>>({ type: 'recorder/statistics_during_period', start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), statistic_ids: ids, period, types, units: UNITS });
        const out: Record<string, StatRow[]> = {}; const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null;
        for (const [id, rows] of Object.entries(raw ?? {})) if (Array.isArray(rows)) out[id] = rows.map(r => ({ start: ms(r.start), end: ms(r.end), change: n(r.change), mean: n(r.mean), min: n(r.min), max: n(r.max) })).filter(r => Number.isFinite(r.start));
        return out;
      }, ids, start, end, period, types);
    },
    async statistic(id, start, end, types) { const r = await current().callWS<Record<string, unknown>>({ type: 'recorder/statistic_during_period', statistic_id: id, fixed_period: { start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString() }, types, units: UNITS }); const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null; return { change: n(r?.change), min: n(r?.min), max: n(r?.max) }; },
    // PERF-8 of the audit: the reads are for all the meters at once (it was one request per meter on every load). The monthly rows come on Home
    // Assistant's own month boundaries, so the question starts a little before this screen's 1st — and only a row that began on this month's 1st
    // counts (monthTotal). They hold finished hours: the running hour is the second read, the same meters' 5-minute rows (monthTail).
    async energyMonth(ids) {
      if (!ids.length) return null;
      try {
        const now = new Date(), at = now.getTime(), first = houseMonthStart(now.getTime(), current().config?.time_zone), from = first - 26 * 3600000; // the 1st by the house's calendar, not this browser's
        const read = (start: number, period: StatPeriod) => current().callWS<Record<string, Array<{ start?: unknown; change?: unknown }>>>({ type: 'recorder/statistics_during_period', start_time: new Date(start).toISOString(), end_time: now.toISOString(), statistic_ids: ids, period, types: ['change'], units: { energy: 'kWh' } });
        const [raw, five] = await Promise.all([read(from, 'month'), read(Math.max(first, Math.floor(at / HOUR) * HOUR - HOUR), '5minute').catch(() => null)]);
        return monthTotal(ids, raw, from, monthTail(ids, five, at, first));
      } catch { return null; }
    },
    async airStart(task) { await current().callWS({ type: 'atom_home/air/start', ...task }); },
    async airStop(device) { await current().callWS({ type: 'atom_home/air/stop', device }); },
    layouts: {
      get: () => current().callWS<unknown>({ type: 'atom_home/layouts/get' }),
      async set(profile, name, scopes, expectedRev) { const r = await current().callWS<{ rev: number }>({ type: 'atom_home/layouts/set', profile, name, scopes, ...(expectedRev !== undefined ? { expected_rev: expectedRev } : {}) }); return { rev: r.rev }; },
      async remove(profile) { const r = await current().callWS<{ removed: boolean }>({ type: 'atom_home/layouts/delete', profile }); return r.removed; },
    },
    subscribe: <T,>(message: Record<string, unknown>, callback: (m: T) => void) => { const conn = current().connection; if (!conn?.subscribeMessage) return Promise.reject(new Error('no subscription API')); return conn.subscribeMessage<T>(callback, message); },
    async history(entityIds, hours) {
      const end = new Date(), start = new Date(end.getTime() - hours * 3600000);
      const raw = await current().callWS<Record<string, Array<{ s?: unknown; lu?: number; lc?: number }>>>({ type: 'history/history_during_period', start_time: start.toISOString(), end_time: end.toISOString(), entity_ids: entityIds, minimal_response: true, no_attributes: true, significant_changes_only: false });
      const out: Record<string, Array<[number, number]>> = {};
      for (const id of entityIds) { const rows = Array.isArray(raw?.[id]) ? raw[id] : []; const pts: Array<[number, number]> = []; for (const r of rows) { const v = Number(r.s); const t = (r.lu ?? r.lc ?? 0) * 1000; if (Number.isFinite(v) && t > 0) pts.push([t, v]); } const step = Math.max(1, Math.ceil(pts.length / 144)); out[id] = pts.filter((_, i) => i % step === 0 || i === pts.length - 1); }
      return out;
    },
  };
}
/** What a preview fixture may carry besides the house (QA scenarios of the stand): a logbook to answer `logbook/get_events`, and CO₂ points of
 *  last night (`"HH:MM"` by the house's clock → ppm) to answer `recorder/statistics_during_period` for the «Воздух» line (H-03). */
interface PreviewExtra { previewLogbook?: unknown[]; previewAir?: Record<string, Array<[string, number]>> }
const previewExtra = (snapshot: Registry) => snapshot as Registry & PreviewExtra;
/** The fixture's night points as HA's 5-minute rows of the asked window: a point's clock time on the window's evening (from 12:00) or its morning. */
function previewNightRows(air: Record<string, Array<[string, number]>>, message: Record<string, unknown>): Record<string, StatRow[]> {
  const start = Date.parse(String(message.start_time)), end = Date.parse(String(message.end_time)), out: Record<string, StatRow[]> = {};
  for (const id of (message.statistic_ids as string[] | undefined) ?? []) {
    const pts = air[id]; if (!pts) continue;
    // minutes after the window's start (21:00): «05:20» is 8 h 20 min later
    out[id] = pts.map(([hm, v]) => { const [h, m] = hm.split(':').map(Number), after = ((h * 60 + m) - 21 * 60 + 1440) % 1440, at = start + after * 60000; return { start: at, end: at + 300000, max: v }; }).filter(r => r.start >= start && r.start < end);
  }
  return out;
}
/** Isolated host for previews and QA: a frozen snapshot, every command recorded and rejected. */
/** The preview's stand-in for `atom_home/layouts/*`: the same map of named devices, kept in this browser (a second tab = a second device sharing one HA). */
function previewLayouts(): NonNullable<Host['layouts']> {
  const KEY = 'atom-home:preview-layouts';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{"profiles":{}}') as { profiles: Record<string, { name: string; scopes: unknown; rev: number; updated: number }> }; } catch { return { profiles: {} }; } };
  return {
    async get() { if ((globalThis as { __noLayouts?: boolean }).__noLayouts) throw { code: 'unknown_command', message: 'Unknown command.' }; return read(); },
    async set(profile, name, scopes, expectedRev) { const d = read(), old = d.profiles[profile]; if (expectedRev !== undefined && (old?.rev ?? 0) !== expectedRev) throw { code: 'conflict', message: 'changed elsewhere' }; const rev = (old?.rev ?? 0) + 1; d.profiles[profile] = { name, scopes, rev, updated: Date.now() / 1000 }; localStorage.setItem(KEY, JSON.stringify(d)); return { rev }; },
    async remove(profile) { const d = read(); if (!d.profiles[profile]) return false; delete d.profiles[profile]; localStorage.setItem(KEY, JSON.stringify(d)); return true; },
  };
}
export function previewHost(snapshot: Registry, log: Array<{ domain: string; service: string; data: Record<string, unknown> }> = []): Host & { log: typeof log; setOnline(v: boolean): void; setDelay(ms: number): void; setAutomations(rows: AutomationRow[]): void; setFeederLog(log: FeederLog | null): void; setAccept(v: boolean): void; setAirTasks(t: AirTask[]): void; setAirRead(ok: boolean): void; setAirRefuse(e: unknown): void; /** QA: a household member who is not an administrator */ setAdmin(v: boolean): void; /** QA: how commands are refused — `{ code, message }` as Home Assistant does it, an Error, anything */ setRefusal(e: unknown): void } {
  let admin = true, refusal: unknown = null, online = true, delay = 0, automations: AutomationRow[] = [], feeder: FeederLog | null = null, accept = false, airTasks: AirTask[] = [], airRead = true, airRefuse: unknown = null; // ST-4 / ST-3 of the audit: QA flips the connection and slows the answer to see the banner, the veil, the pending state and the refused command
  const stats = () => { const s = (globalThis as { __energyStats?: PreviewStats | 'fail' | null }).__energyStats; if (s === 'fail') throw new Error('preview: statistics refused'); return s; };
  const hasStats = !!(globalThis as { __energyStats?: unknown }).__energyStats;
  return { services: () => serviceNames(snapshot.services), get timeZone() { return (globalThis as { __timeZone?: string }).__timeZone; }, get admin() { return admin; }, setAdmin(v: boolean) { admin = v; }, setRefusal(e: unknown) { refusal = e; }, get userId() { return (globalThis as { __userId?: string }).__userId ?? null; }, ...(hasStats ? { async statistics(ids: string[], start: number, end: number, period: StatPeriod, types: StatType[]) { return withinPeriod(async (...a) => previewStatistics(stats()!, ...a), ids, start, end, period, types); }, async statistic(id: string, start: number, end: number, types: StatType[]) { return previewStatistic(stats()!, id, start, end, types); } } : {}), async energyMonth() { const v = (globalThis as { __energyMonth?: unknown }).__energyMonth; return typeof v === 'number' ? v : null; }, get online() { return online; }, setOnline(v: boolean) { online = v; }, setDelay(ms: number) { delay = ms; }, setAutomations(rows: AutomationRow[]) { automations = rows; }, setFeederLog(log: FeederLog | null) { feeder = log; }, setAccept(v: boolean) { accept = v; }, setAirTasks(t: AirTask[]) { airTasks = t; }, setAirRead(ok: boolean) { airRead = ok; }, setAirRefuse(e: unknown) { airRefuse = e; }, async airTasks() { return airRead ? airTasks : null; }, async airStart(task) { log.push({ domain: 'air', service: 'start', data: task }); if (accept && !airRefuse) airTasks = [...airTasks, { ...task, startedAt: Date.now(), wasOn: false, stopping: false }]; /* listed before the device answers, as the server does */ if (delay) await new Promise(r => setTimeout(r, delay)); if (airRefuse) throw airRefuse; if (!accept) throw new Error('preview: commands are rejected'); }, async airStop(device) { log.push({ domain: 'air', service: 'stop', data: { device } }); if (delay) await new Promise(r => setTimeout(r, delay)); if (airRefuse) throw airRefuse; if (!accept) throw new Error('preview: commands are rejected'); airTasks = airTasks.filter(x => x.device !== device); }, async feederLog() { return feeder; }, layouts: previewLayouts(), async automations() { return automations; }, previewFrame(id: string) { const f = (globalThis as { __frames?: Record<string, string> }).__frames; return f?.[id] ?? null; }, log, states: () => snapshot.states, registry: async () => ({ areas: snapshot.areas, devices: snapshot.devices, entities: snapshot.entities, floors: snapshot.floors }), async call(domain, service, data) { log.push({ domain, service, data }); if (delay) await new Promise(r => setTimeout(r, delay)); if (accept) return; throw refusal ?? new Error('preview: commands are rejected'); }, async ws<T>(message: Record<string, unknown>) { log.push({ domain: 'ws', service: String(message.type), data: message }); if (message.type === 'atom_home/safety/state') return { alarms: {} } as T; /* the house always answers this read: no alarm waits for its end */ if (message.type === 'history/history_during_period') { const h = (globalThis as { __camHistory?: Record<string, Array<{ s: string; lc: number }>> }).__camHistory; if (h) { const ids = (message.entity_ids as string[]) ?? []; return Object.fromEntries(ids.filter(id => h[id]).map(id => [id, h[id]])) as T; } } if (message.type === 'config/auth/list') { const u = (globalThis as { __authUsers?: unknown }).__authUsers; if (u === 'fail' || u === undefined) throw { code: 'unauthorized', message: 'preview: no users' }; return u as T; } /* QA: Home Assistant's users for «Доступ» (docs/ACCESS.md) */ if (message.type === 'logbook/get_events') return ((globalThis as { __logbook?: unknown }).__logbook ?? previewExtra(snapshot).previewLogbook ?? []) as T; /* H-03: a fixture's night of CO₂ for the «Воздух» line (5-minute maxima); without one the read is refused, as an HA without statistics */ if (message.type === 'recorder/statistics_during_period' && previewExtra(snapshot).previewAir) return previewNightRows(previewExtra(snapshot).previewAir!, message) as T; if (message.type === 'energy/get_prefs') { const p = (globalThis as { __energyPrefs?: unknown }).__energyPrefs; if (p === 'fail') throw new Error('preview: energy prefs refused'); if (p === 'none') throw { code: 'not_found', message: 'No prefs' }; /* HA without Energy settings (energy/websocket_api.py) */ return (p ?? { device_consumption: [] }) as T; } /* QA: an integration that keeps «Выключить через» timers and answers with its own list (entity → ISO moment); without it the preview is the older integration that has only the mirror helper */ { const g = globalThis as { __lightSleep?: Record<string, string> }; if (g.__lightSleep && message.type === 'atom_home/light/sleep/state') return { pending: { ...g.__lightSleep } } as T; if (g.__lightSleep && message.type === 'atom_home/light/sleep') { const id = String(message.entity_id), min = Number(message.minutes); if (min > 0) g.__lightSleep[id] = houseIso(Math.ceil((Date.now() + min * 60_000) / 1000) * 1000) /* CODEX-018: now + the minutes, in the house's clock with its offset as the integration answers — no longer a fixed 10 November */; else delete g.__lightSleep[id]; return { until: g.__lightSleep[id] ?? null, pending: { ...g.__lightSleep } } as T; } } /* read-only, like the real one */ throw new Error('preview: commands are rejected'); }, async history(ids: string[]) { const h = (globalThis as { __weatherHistory?: Record<string, Array<[number, number]>> }).__weatherHistory; return h ? Object.fromEntries(ids.filter(id => h[id]).map(id => [id, h[id]])) : {}; } };
}
