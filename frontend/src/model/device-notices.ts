/* What the feeder and the air purifier say on the house's status strip (the owner, 22.12.2026: every device's notice must be true). A device that
 * does not answer is «нет связи», never «no trouble». Pure: tested under Node. */
import type { Registry } from './registry.ts';
import type { Key, T } from '../i18n/index.ts';

/** AP-21 (audit 06.12.2026): stuck food, the dispenser, the food running out; and the feeder itself out of reach — the cat may go unfed. */
export function feederAlert(reg: Registry, entities: Readonly<Record<string, string | undefined>>, t: T): string | null {
  const s = (role: string) => entities[role] ? reg.states[entities[role]!]?.state : undefined, name = t('fx.feeder' as Key);
  if (s('feed') === 'unavailable') return t('status.nolink1' as Key, { name });
  const what = s('stuck') === 'abnormal' ? 'module.feeder.stuckNow' : s('outStatus') === 'abnormal' ? 'module.feeder.outAbnormal' : s('stock') === 'low' ? 'module.feeder.stockLow' : null;
  if (!what) return null;
  const text = t(what as Key); return t('fx.alert' as Key, { name, what: text.charAt(0).toLowerCase() + text.slice(1) });
}

/** The purifier's filter at or under this many percent is due (as the vacuum's parts). */
export const PURIFIER_FILTER_LOW = 10;
export interface PurifierNote { id: string; /** the purifier's own `fan`, for its sheet */ entityId: string; text: string }
export function purifierNotes(reg: Registry, t: T): PurifierNote[] {
  const out: PurifierNote[] = [];
  for (const e of reg.entities) {
    if (e.disabled_by || !e.device_id || !/^sensor\..+_filter_life$/.test(e.entity_id)) continue;
    const raw = reg.states[e.entity_id]?.state ?? '', level = raw.trim() === '' ? NaN : Number(raw); if (!Number.isFinite(level) || level > PURIFIER_FILTER_LOW) continue;
    const fan = reg.entities.find(x => x.device_id === e.device_id && !x.disabled_by && x.entity_id.startsWith('fan.')); if (!fan) continue;
    out.push({ id: `purifier:${fan.entity_id}`, entityId: fan.entity_id, text: t('fx.alert' as Key, { name: t('fx.purifier' as Key), what: t('fx.fountain.filter' as Key, { v: Math.round(level) }) }) });
  }
  return out;
}
