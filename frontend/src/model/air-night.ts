/* H-03 / answer 13 (owner, 12.12.2026): the bedroom («Детская» is the owners' own) is stuffy every night, up to 4 729 ppm, and in the morning the
 * «Воздух» tile said «В норме». No push: in the morning, until 12:00, the tile and the sheet say «Ночью в Детской было душно: до 3 450 ppm в 05:20»
 * when last night (21:00–08:00 by the house's clock) a room's CO₂ went over 2 000 ppm. The figures are HA's 5-minute statistics (max).
 * Pure: tested under Node (tests/c4-airdoors.test.ts). */
import { houseAt, houseDate, zoneOption } from '../runtime/zone.ts';
import { declinable, inRoomRu, type AirSummary } from './air.ts';
import { num, type Lang } from '../ui/format.ts';
import type { Key, T } from '../i18n/index.ts';

/** over this, the night was stuffy: the line's tone is red (toneOf('co2') is «bad» from 2 000) */
export const NIGHT_LIMIT = 2000;
/** the night, by the house's clock */
export const NIGHT_FROM = 21, NIGHT_TO = 8;
/** the line is said from this hour of the morning (the owners wake before the night's end) until noon */
export const SAY_FROM = 6, SAY_UNTIL = 12;
export interface NightWindow { start: number; end: number }
export interface NightSensor { entity: string; roomId: string; room: string }
export interface NightPeak { roomId: string; room: string; entity: string; max: number; at: number }

/** Last night (yesterday 21:00 – today 08:00 of the house) while the line may be said, 06:00–12:00; null at any other hour. */
export function nightWindow(now: number, tz?: string): NightWindow | null {
  const d = houseDate(now, tz), h = d.getHours();
  if (h < SAY_FROM || h >= SAY_UNTIL) return null;
  const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  return { start: houseAt(y, m, day - 1, NIGHT_FROM, 0, 0, tz), end: houseAt(y, m, day, NIGHT_TO, 0, 0, tz) };
}

/** The CO₂ sensors the night is read from: the rooms that speak in the tile's sentence (not the storeroom left out, not a room only shown). */
export function nightSensors(s: Pick<AirSummary, 'rooms'>): NightSensor[] {
  return s.rooms.filter(r => !r.excluded && !r.aside && r.co2).map(r => ({ entity: r.co2!.entity, roomId: r.id, room: r.name }));
}

/** The question to HA's recorder: the 5-minute maxima of the night. */
export function nightRequest(ids: string[], w: NightWindow): Record<string, unknown> {
  return { type: 'recorder/statistics_during_period', start_time: new Date(w.start).toISOString(), end_time: new Date(w.end).toISOString(), statistic_ids: ids, period: '5minute', types: ['max'] };
}

/** a row's start as HA gives it: epoch ms (newer HA), epoch seconds or an ISO string */
const moment = (v: unknown): number => typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : typeof v === 'string' ? Date.parse(v) : NaN;

/** The stuffiest room of the night: its highest 5-minute maximum over the limit, and when (the start of that 5 minutes; the first such when two
 *  are equal). Null when no room went over it, or the answer is not one. */
export function nightPeak(raw: unknown, sensors: NightSensor[], w: NightWindow, limit = NIGHT_LIMIT): NightPeak | null {
  if (!raw || typeof raw !== 'object') return null;
  let best: NightPeak | null = null;
  for (const s of sensors) {
    const rows = (raw as Record<string, unknown>)[s.entity];
    if (!Array.isArray(rows)) continue;
    for (const r of rows as Array<Record<string, unknown>>) {
      const at = moment(r?.start), v = r?.max;
      if (!Number.isFinite(at) || at < w.start || at >= w.end || typeof v !== 'number' || !Number.isFinite(v)) continue;
      if (Math.round(v) <= limit) continue;
      if (!best || v > best.max || (v === best.max && at < best.at)) best = { roomId: s.roomId, room: s.room, entity: s.entity, max: v, at };
    }
  }
  return best;
}

/** «Ночью в Детской было душно: до 3 450 ppm в 05:20», said in the morning beside the air as it is now (never instead of it). A Russian name of
 *  more words does not decline: «Ночью было душно — Главная спальня: …». */
export function nightText(p: NightPeak, t: T, lang: Lang): string {
  const v = num(Math.round(p.max), lang, 0), time = new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zoneOption() });
  if (lang === 'ru') return declinable(p.room) ? t('module.air.night' as Key, { room: inRoomRu(p.room).replace(' ', '\u00a0'), v, t: time }) : t('module.air.nightNamed' as Key, { room: p.room, v, t: time });
  return t('module.air.night' as Key, { room: t('module.air.inRoom' as Key, { room: p.room }).replace(' ', '\u00a0'), v, t: time });
}
