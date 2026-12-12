import { unavailable, type Registry } from './registry.ts';
import { gasMeters } from './gas.ts';
import type { Tariff } from './config.ts';

/** The house's utility meters for the strip on top of «Энергия» (owner, 12.12.2026: «наверху карточку счётчик газа, счётчик квартира 8
 *  электричества и счётчик квартира 9 электричества»). Gas: any gas counter (model/gas.ts). Electricity: the meters HA keeps as the reading of
 *  the supplier's meter carried on by the SPM (`sensor.electricity_meter_*`: the reading the owner wrote down + what the SPM counted since,
 *  book/03-devices/electricity-meters.md) — not the SPM's own channels, which are the report below. Read-only. */
export type MeterKind = 'gas' | 'power';
export interface UtilityMeter {
  id: string; kind: MeterKind;
  /** «Газ» / «Кв. 8» — the owner's name of the meter without «Счётчик»; null: the panel's word for the kind */ title: string | null;
  /** «Кухня» / «с зарядкой» */ sub: string | null;
  value: number | null; unit: string; online: boolean;
  /** red digits after the comma, as the meter's own drums: gas 3, electricity 1 */ fraction: number;
}

const POWER_ID = /^sensor\.(electricity|power)_meter_/;
/** A supplier's meter carried on by the SPM is the whole input, not a device on it: «Энергия» never counts it among the rooms' devices (it
 *  would stand in «Не распределено» with the apartment's whole reading — the preview 12.12.2026). */
export const isUtilityMeter = (id: string): boolean => POWER_ID.test(id);
/** «Счётчик кв. 8 (с зарядкой)» → «Кв. 8» and «с зарядкой» */
export function meterName(name: string): { title: string | null; sub: string | null } {
  const paren = /\(([^)]+)\)\s*$/.exec(name), base = name.replace(/\([^)]*\)\s*$/, '').replace(/^\s*(сч[её]тчик|contor(ul)?|meter)\s*/i, '').trim();
  return { title: base ? base.charAt(0).toUpperCase() + base.slice(1) : null, sub: paren ? paren[1].trim() : null };
}

export function utilityMeters(reg: Registry): UtilityMeter[] {
  const gas: UtilityMeter[] = gasMeters(reg).map(g => ({ id: g.id, kind: 'gas', title: null, sub: g.name.replace(/\s*·.*$/, '') || null, value: g.value, unit: g.unit, online: g.online, fraction: 3 }));
  const power: UtilityMeter[] = reg.entities.filter(e => POWER_ID.test(e.entity_id) && !e.disabled_by && !e.hidden_by && reg.states[e.entity_id]).map(e => {
    const s = reg.states[e.entity_id], v = Number(s.state), n = meterName(String(s.attributes.friendly_name ?? e.entity_id));
    return { id: e.entity_id, kind: 'power' as const, ...n, value: unavailable(s.state) || !Number.isFinite(v) ? null : v, unit: String(s.attributes.unit_of_measurement ?? 'kWh'), online: s.state !== 'unavailable', fraction: 1 };
  }).sort((a, b) => (a.title ?? '').localeCompare(b.title ?? '', 'ru', { numeric: true }));
  return [...gas, ...power];
}

/** The price of a kWh today: the panel's own tariffs (the last one begun), else none */
export function priceNow(tariffs: Tariff[], now: number): number | null {
  const day = new Date(now).toISOString().slice(0, 10), begun = tariffs.filter(x => x.from <= day && Number.isFinite(x.lei)).sort((a, b) => a.from.localeCompare(b.from));
  return begun.length ? begun[begun.length - 1].lei : null;
}

/** The drums of a meter: the whole part padded to five, the fraction as the meter shows it. «06859» «7» */
export function drums(v: number, fraction: number): { whole: string; frac: string } {
  const [w, f = ''] = Math.max(0, v).toFixed(fraction).split('.');
  return { whole: w.padStart(5, '0'), frac: f };
}
