/* W-13 (audit 12.12.2026): the «Безопасность → Журнал» feed did not see water and gas — a leak, the flaps of its sensor, the valves
 * shut and opened again were nowhere in it. This reads HA's logbook of the leak and gas sensors and the valves into one short list, newest
 * first. Pure: tested under Node (tests/water-gas-1213.test.ts). */
import type { LogRow } from './office-security.ts';

export interface WaterEvent {
  when: number;
  kind: 'leak' | 'dry' | 'gas' | 'gasOk' | 'closed' | 'opened';
  /** the sensor or valve, as the panel names it («Кухня, раковина», «Кран горячей воды · Кухня») */ what: string;
  /** a sensor that flapped: how many times it turned wet within a few seconds, and over how many seconds */ flaps?: { n: number; seconds: number };
  /** who turned a valve: a person's name, «auto» (an automation), «hand» (no command from HA — the valve's own button or a restart) */ by?: string | 'auto' | 'hand';
}
const QUIET = new Set(['unknown', 'unavailable']);
/** wet and dry of one sensor within this many seconds is one flapping event (a sensor can flap five times in three seconds) */
const BURST = 10;

export function readWaterEvents(rows: LogRow[], sensors: Array<{ id: string; what: string; gas: boolean }>, valves: Array<{ id: string; what: string }>, people: Array<{ user: string | null; name: string }>): WaterEvent[] {
  const out: WaterEvent[] = [];
  const byId = new Map<string, LogRow[]>(); for (const r of rows) { if (!byId.has(r.entity_id)) byId.set(r.entity_id, []); byId.get(r.entity_id)!.push(r); }
  for (const s of sensors) {
    const list = (byId.get(s.id) ?? []).filter(r => r.state === 'on' || r.state === 'off' || QUIET.has(r.state ?? '')).sort((a, b) => a.when - b.when);
    // `prev` is the last real reading: «unavailable» between wet and dry (or wet and wet again after a restart) is not a change of the water
    let burst: { start: number; last: number; n: number; lastOff: number | null } | null = null, prev = '', dry: LogRow | null = null;
    const close = () => {
      if (!burst) return;
      out.push({ when: burst.start * 1000, kind: s.gas ? 'gas' : 'leak', what: s.what, ...(burst.n > 1 ? { flaps: { n: burst.n, seconds: Math.max(1, Math.round(burst.last - burst.start)) } } : {}) });
      if (dry) out.push({ when: dry.when * 1000, kind: s.gas ? 'gasOk' : 'dry', what: s.what });
      burst = null; dry = null;
    };
    for (const r of list) {
      const st = r.state ?? '';
      if (QUIET.has(st)) continue;
      if (st === 'on' && prev !== 'on') {
        // wet again within a few seconds of the last dry (or of the last wet): the same flapping leak
        if (burst && r.when - (burst.lastOff ?? burst.last) <= BURST) { burst.n++; burst.last = r.when; burst.lastOff = null; dry = null; }
        else { close(); burst = { start: r.when, last: r.when, n: 1, lastOff: null }; }
      }
      if (st === 'off' && prev === 'on' && burst) { burst.lastOff = r.when; dry = r; }
      prev = st;
    }
    close();
  }
  for (const v of valves) {
    const list = (byId.get(v.id) ?? []).sort((a, b) => a.when - b.when); let prev = '', quietAt = -Infinity;
    for (const r of list) {
      const st = r.state ?? '';
      if (QUIET.has(st)) { prev = st; quietAt = r.when; continue; }
      if (st !== 'open' && st !== 'closed') continue;
      const user = r.context_user_id ? people.find(p => p.user === r.context_user_id)?.name ?? null : null;
      const auto = r.context_domain === 'automation' || !!r.context_entity_id?.startsWith('automation.');
      // a restart: the valve comes back from «unknown» by itself, «closed» for a minute and «open» again — not something that happened to the water
      if ((QUIET.has(prev) || r.when - quietAt < 120) && !user && !auto) { prev = st; continue; }
      if (st !== prev) out.push({ when: r.when * 1000, kind: st === 'open' ? 'opened' : 'closed', what: v.what, by: user ?? (auto ? 'auto' : 'hand') });
      prev = st;
    }
  }
  return out.sort((a, b) => b.when - a.when);
}
