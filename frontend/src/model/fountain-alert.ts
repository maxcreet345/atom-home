/* AP-21 (audit 06.12.2026): a pet's water fountain is not a card of the catalog — its words live in the room page (ui/room-words.ts). Its real
 * trouble (no water, a filter used up) reaches the house's status strip and its own sheet from here. Pure: tested under Node. */
import type { Registry } from './registry.ts';
import type { Key, T } from '../i18n/index.ts';
/** The filter at or under this many percent is due (the room page's line turns amber at the same point). */
export const FOUNTAIN_FILTER_LOW = 15;
export interface FountainNote { id: string; /** the HA device of the fountain, for its sheet */ deviceId: string | null; /** «нет воды — долейте», «фильтр 0 % — замените» */ what: string[] }
export function fountainNotes(reg: Registry, t: T): FountainNote[] {
  const out: FountainNote[] = [];
  for (const id of Object.keys(reg.states)) {
    const m = /^binary_sensor\.(.+)_water_low$/.exec(id); if (!m) continue;
    const e = reg.entities.find(x => x.entity_id === id); if (!e || e.disabled_by) continue;
    const dry = reg.states[id].state === 'on', f = reg.states[`sensor.${m[1]}_filter_level`], level = f && f.state !== '' && Number.isFinite(Number(f.state)) ? Number(f.state) : null;
    const what = [dry ? t('fx.fountain.dry' as Key) : '', level !== null && level <= FOUNTAIN_FILTER_LOW ? t('fx.fountain.filter' as Key, { v: Math.round(level) }) : ''].filter(Boolean);
    if (what.length) out.push({ id: `fountain:${m[1]}`, deviceId: e.device_id ?? null, what });
  }
  return out;
}
