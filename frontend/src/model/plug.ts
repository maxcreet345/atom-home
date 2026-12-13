/* A plug with an appliance (stage 4 of the audit of 12.12.2026, owner's «вариант A» and answers 14 and 17). Pure: words for display only —
 * nothing here renames anything in Home Assistant, and the raw names stay what `GUARDED` and `vitalAsk` read. */
import type { StatRow } from '../runtime/host.ts';

/** Answer 14: «Розетка утюга» is said as the appliance, «Утюг». A small explicit dictionary of the genitive the house uses; a name it does not know
 *  stays as its owner wrote it (any language). «очистителя» was the dictionary's before stage 4 and stays. */
export const PLUG_APPLIANCE: Readonly<Record<string, string>> = {
  'утюга': 'Утюг', 'чайника': 'Чайник', 'холодильника': 'Холодильник', 'микроволновки': 'Микроволновка', 'монитора': 'Монитор', 'компьютера': 'Компьютер',
  'котла': 'Котёл', 'увлажнителя': 'Увлажнитель', 'стиральной машины': 'Стиральная машина', 'сушильной машины': 'Сушильная машина',
  'яндекс станции': 'Яндекс Станция', 'телевизора': 'Телевизор', 'аэрогриля': 'Аэрогриль', 'ибп': 'ИБП', 'очистителя': 'Очиститель',
};
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
const LOOK = new Map(Object.entries(PLUG_APPLIANCE).map(([k, v]) => [norm(k), v]));
/** The appliance a plug's own words name: the whole tail first («стиральной машины»), then its first word («очистителя воздуха»). */
export const applianceOf = (tail: string): string | null => { const n = norm(tail); return LOOK.get(n) ?? LOOK.get(n.split(' ')[0]) ?? null; };
/** «Кухня · Розетка утюга (SONOFF S60ZBTPF)», «Розетка микроволновки Розетка микроволновки» (HA glued the device's and the entity's name),
 *  «Розетка утюга» → «Утюг»; anything that is not «Розетка <a word of the dictionary>» → null. */
export function plugApplianceName(name: string): string | null {
  let n = name.split(' · ').at(-1)!.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const half = n.split(' '); if (half.length % 2 === 0 && half.slice(0, half.length / 2).join(' ') === half.slice(half.length / 2).join(' ')) n = half.slice(0, half.length / 2).join(' ');
  const m = /^розетка\s+(.+)$/i.exec(n); return m ? applianceOf(m[1]) : null;
}

/** B-09: the watts above which the appliance works — a TV, a monitor or a Yandex Station sleeps at several watts. */
export const workWatts = (name: string): number => /телевизор|\btv\b|монитор|monitor|станци|yandex|яндекс/i.test(name) ? 15 : 5;

/** Answer 17: the plug's own settings Home Assistant exposes, found by their entity ids (Tapo P110, Xiaomi cuco, SONOFF and Tuya through
 *  Zigbee2MQTT, ttec). A SONOFF overload limit read as one text sensor and a ttec `time.*_timer` are not controls the panel can set: not here. */
export interface PlugSettingIds { autoOff?: string; autoOffMinutes?: string; protect?: string; protectSwitch?: string; outage?: string }
export function plugSettingIds(ids: readonly string[]): PlugSettingIds {
  const f = (re: RegExp) => ids.find(i => re.test(i));
  const protect = f(/^number\..*_(power_protection|max_power_limit_power)$/);
  return {
    autoOff: f(/^switch\..*_auto_off$/), autoOffMinutes: f(/^number\..*_auto_off_minutes$/), protect,
    protectSwitch: protect && /_max_power_limit_power$/.test(protect) ? ids.find(i => i === protect.replace(/^number\./, 'switch.').replace(/_power$/, '')) : undefined,
    outage: f(/^select\..*_(power_on_behaviou?r|power_outage_memory)$/),
  };
}
/** A plug's sheet: its HA kind is a switch (or an outlet) whose entity or name says «plug» / «розетка». A lamp's relay is not one. */
export const isPlugDevice = (d: { kind: string; name: string; primary: { id: string } }) => (d.kind === 'switch' || d.kind === 'socket') && d.primary.id.startsWith('switch.') && (/plug|socket/i.test(d.primary.id) || /розетк/i.test(d.name));
/** «После пропажи света»: what the plug's own option means, in three words (owner): on → «Включиться», off → «Остаться выключенной», the last state
 *  (`previous`, `restore`, `memory`, `stay`) → «Как было»; SONOFF's `toggle` has no word of the owner's — «Переключиться». */
export const outageWord = (o: string): 'on' | 'off' | 'keep' | 'toggle' | null => { const v = o.toLowerCase(); return v === 'on' ? 'on' : v === 'off' ? 'off' : ['previous', 'restore', 'memory', 'stay', 'last'].includes(v) ? 'keep' : v === 'toggle' ? 'toggle' : null; };

/** B-06: a meter that is on and reads exactly 0 W while it used to draw. From hourly statistics (mean / max, W) of the last two weeks: the end of
 *  the last hour it drew anything (> 0.5 W), when that is at least `quietH` hours ago and the week before it averaged more than 1 W. Else null —
 *  a plug that never drew is just unused, and a fridge's rest between cycles is not a silent meter. */
export function meterQuietSince(rows: readonly StatRow[], now: number, quietH = 6): number | null {
  const list = [...rows].sort((a, b) => a.start - b.start), drew = (r: StatRow) => (r.max ?? r.mean ?? 0) > 0.5;
  let last: StatRow | null = null; for (const r of list) if (drew(r)) last = r;
  if (!last) return null;
  const since = last.end; if (now - since < quietH * 3600000) return null;
  const week = list.filter(r => r.start >= since - 7 * 86400000 && r.end <= since && typeof r.mean === 'number' && Number.isFinite(r.mean));
  if (!week.length) return null;
  // a meter that drew steadily (a monitor, a PC, a speaker: most hours of the week), not an iron or a kettle used now and then
  const steady = week.filter(r => (r.mean as number) > 0.5).length >= week.length * 0.8;
  return steady && week.reduce((s, r) => s + (r.mean as number), 0) / week.length > 1 ? since : null;
}
