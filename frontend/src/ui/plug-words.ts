/* The plug sheet's pure helpers (stage 4, answer 17): which settings a plug has, the presets of a number, minutes said as hours. */
import type { HomeDevice } from '../model/discover.ts';
import type { T, Key } from '../i18n/index.ts';
import { num, type Lang } from './format.ts';
import { plugSettingIds, type PlugSettingIds } from '../model/plug.ts';

const c4 = (t: T, k: string, p?: Record<string, string | number>) => t(`c4.${k}` as Key, p);
/** The settings of this plug, with the Xiaomi limit's own on/off switch, which HA lists as a device of its own. */
export function plugIds(device: HomeDevice, states: Record<string, { state: string }>): PlugSettingIds {
  const ids = [...device.parameters, ...device.controls].map(p => p.id), first = plugSettingIds(ids);
  const sib = first.protect && /_max_power_limit_power$/.test(first.protect) ? first.protect.replace(/^number\./, 'switch.').replace(/_power$/, '') : null;
  return sib && states[sib] ? plugSettingIds([...ids, sib]) : first;
}
export const plugIdList = (s: PlugSettingIds) => [s.autoOff, s.autoOffMinutes, s.protect, s.protectSwitch, s.outage].filter((x): x is string => !!x);
/** «90 мин» → «1 ч 30 мин» */
export const minutesText = (m: number, t: T, lang: Lang) => m < 60 ? c4(t, 'min', { n: num(m, lang) }) : m % 60 ? c4(t, 'hmin', { h: Math.floor(m / 60), m: m % 60 }) : c4(t, 'h', { n: num(m / 60, lang) });
/** The presets a number takes (inside its min / max, on its step), with the value it holds now, sorted. */
export const presets = (list: number[], cur: number | null, a: { min?: number; max?: number; step?: number }) => [...new Set([...list.filter(v => v >= (a.min ?? -Infinity) && v <= (a.max ?? Infinity) && (!a.step || (v - (a.min ?? 0)) % a.step === 0)), ...(cur !== null ? [cur] : [])])].sort((x, y) => x - y);

