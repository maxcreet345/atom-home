/* U-12 (audit 12.12.2026): a door's or a window's last openings in its details in «Безопасность → Датчики» — from HA's logbook
 * (`logbook/get_events`), as the «Вода и газ» feed reads it (model/water-log.ts). Pure: tested under Node (tests/c4-airdoors.test.ts). */
import type { LogRow } from './office-security.ts';
import type { Key, T } from '../i18n/index.ts';

export interface Opening { /** when it opened, ms */ at: number; /** when it closed again, ms; null while it is still open (or the log ends open) */ closedAt: number | null }
/** how far back the details look: HA's recorder keeps 10 days by default */
export const OPENINGS_DAYS = 10;

/** The newest `n` openings of one sensor, newest first. «unavailable»/«unknown» between two readings is not a change (a restart, a lost radio):
 *  open → silent → closed is one opening; closed → silent → closed none. Rows of other entities are ignored (the preview answers one list). */
export function recentOpenings(rows: LogRow[], id: string, n = 5): Opening[] {
  const list = rows.filter(r => r.entity_id === id && (r.state === 'on' || r.state === 'off') && Number.isFinite(r.when)).sort((a, b) => a.when - b.when);
  const out: Opening[] = []; let prev = '';
  for (const r of list) {
    if (r.state === 'on' && prev !== 'on') out.push({ at: r.when * 1000, closedAt: null });
    else if (r.state === 'off' && prev === 'on' && out.length) out[out.length - 1].closedAt = r.when * 1000;
    prev = r.state!;
  }
  return out.reverse().slice(0, n);
}

/** How long it stood open: «меньше минуты», «12 мин», «2 ч», «2 ч 5 мин». */
export function openFor(ms: number, t: T): string {
  const min = Math.floor(Math.max(0, ms) / 60000);
  if (min < 1) return t('c4a.dur.lt1' as Key);
  if (min < 60) return t('c4a.dur.min' as Key, { n: min });
  const h = Math.floor(min / 60), m = min % 60;
  return m ? t('c4a.dur.hm' as Key, { h, m }) : t('c4a.dur.h' as Key, { h });
}
