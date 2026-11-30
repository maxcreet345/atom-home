import { unavailable, type Registry, type StateRow } from './registry.ts';
import { climateSensors, type ClimateReading } from './climate-sensors.ts';

/** The street as the house's own sensors measure it (owner, 30.11.2026): the thermometer in the shade is the air's temperature,
 *  the one on the sunny side is «на солнце»; humidity and pressure come from the shade's device. The forecast (`weather.*`) only gives
 *  the sky's word (a sensor cannot see clouds) and stands in for the temperature when no street sensor answers. */
export interface StreetSide { reading: ClimateReading; side: 'shade' | 'sun' | 'other'; pressure: number | null; pressureId: string | null; humId: string | null }
export interface Street {
  /** the air's temperature: the shade sensor, else the forecast */ temp: number | null; source: 'sensor' | 'forecast' | null;
  hum: number | null; /** mm of mercury (HA keeps hPa) */ pressure: number | null; /** the sunny side, null at night or without one */ sunTemp: number | null;
  /** HA's weather state («cloudy») */ sky: string | null; forecastTemp: number | null;
  shade: StreetSide | null; sun: StreetSide | null; sides: StreetSide[]; tempId: string | null; pressureId: string | null;
  /** the sun is up (`sun.sun`; a house without it counts as day) */ day: boolean;
}

const num = (s: StateRow | undefined): number | null => s && !unavailable(s.state) && s.state.trim() !== '' && Number.isFinite(Number(s.state)) ? Number(s.state) : null;
const SUN = /солн|sunny|\bsun\b|însorit|soare/i, SHADE = /тен[ьи]|тенев|shade|shadow|umbr|north|север/i;
const classOf = (reg: Registry, id: string): string | null => reg.entities.find(e => e.entity_id === id)?.device_class ?? (reg.states[id]?.attributes.device_class as string | undefined) ?? null;

/** hPa → mm of mercury, the way Moldova reads a barometer; a sensor that reports mmHg or kPa is taken as it is. */
export function toMmHg(v: number, unit: unknown): number {
  const u = String(unit ?? 'hPa').toLowerCase();
  if (u.includes('mm')) return v; if (u === 'kpa') return v * 7.50062; if (u === 'pa') return v * 0.00750062; if (u.includes('inhg')) return v * 25.4;
  return v * 0.750062; // hPa, mbar
}
/** The last three hours: ±`step` or more is a trend («падает» foretells bad weather), less is steady; no history, no word.
 *  The points and the step are in one unit: the sheet passes mm of mercury and 0,75 mm (= 1 hPa). */
/** Three hours of pressure, read as a barometer is (owner, 30.11.2026: «падает — к непогоде» on a 1 hPa dip under a sunny 778 mm was alarmist):
 *  under 1.5 hPa is noise — steady; 1.5–3 hPa rising or falling; a fall of 3 hPa and more is the one that warns of bad weather.
 *  `perHpa` turns the hPa steps into the points' unit (0.750062 for mm of mercury). */
export const TREND_HPA = 1.5, TREND_FAST_HPA = 3;
export function pressureTrend(points: Array<[number, number]> | undefined, now = Date.now(), perHpa = 1): 'up' | 'down' | 'downFast' | 'steady' | null {
  if (!points || points.length < 2) return null;
  const last = points[points.length - 1], ago = points.filter(p => p[0] <= now - 3 * 3600_000).at(-1);
  if (!ago) return null; const d = (last[1] - ago[1]) / perHpa, eps = 1e-9;
  return d <= -TREND_FAST_HPA + eps ? 'downFast' : d <= -TREND_HPA + eps ? 'down' : d >= TREND_HPA - eps ? 'up' : 'steady';
}

/** Read once per registry: Home, the heating, «Воздух» and the sheet all ask on the same snapshot. */
const memo = new WeakMap<Registry, Street>();
export function street(reg: Registry): Street { let s = memo.get(reg); if (!s) { s = readStreet(reg); memo.set(reg, s); } return s; }
function readStreet(reg: Registry): Street {
  const S = reg.states, outdoor = climateSensors(reg).outdoor;
  const sides: StreetSide[] = outdoor.map(r => {
    const dev = reg.entities.find(e => e.entity_id === r.tempId)?.device_id ?? null;
    const sib = (cls: string) => dev ? reg.entities.find(x => x.device_id === dev && x.entity_id.startsWith('sensor.') && classOf(reg, x.entity_id) === cls && !x.disabled_by)?.entity_id ?? null : null;
    const pressureId = sib('atmospheric_pressure') ?? sib('pressure'), humId = sib('humidity');
    const label = `${r.name} ${r.tempId} ${String(S[r.tempId]?.attributes.friendly_name ?? '')}`;
    return { reading: r, side: SHADE.test(label) ? 'shade' : SUN.test(label) ? 'sun' : 'other', pressure: pressureId ? num(S[pressureId]) : null, pressureId, humId };
  });
  const alive = sides.filter(s => s.reading.online && s.reading.temp !== null);
  // the shade: named so, else the coolest street thermometer that answers (the sun warms the others)
  const shade = alive.find(s => s.side === 'shade') ?? [...alive].filter(s => s.side !== 'sun').sort((a, b) => a.reading.temp! - b.reading.temp!)[0] ?? null;
  const sunSide = alive.find(s => s.side === 'sun' && s !== shade) ?? null;
  const day = S['sun.sun'] ? S['sun.sun'].state === 'above_horizon' : true;
  const weather = ['weather.forecast_home', ...Object.keys(S).filter(id => id.startsWith('weather.'))].find(id => S[id] && !unavailable(S[id].state));
  const w = weather ? S[weather] : undefined, fT = typeof w?.attributes.temperature === 'number' ? w.attributes.temperature as number : null;
  const pSide = shade?.pressure !== null && shade?.pressure !== undefined ? shade : alive.find(s => s.pressure !== null) ?? null;
  const pUnit = pSide?.pressureId ? S[pSide.pressureId]?.attributes.unit_of_measurement : undefined;
  return {
    temp: shade ? shade.reading.temp : fT, source: shade ? 'sensor' : fT !== null ? 'forecast' : null,
    hum: shade?.reading.hum ?? (typeof w?.attributes.humidity === 'number' ? w.attributes.humidity as number : null),
    pressure: pSide?.pressure !== null && pSide?.pressure !== undefined ? toMmHg(pSide.pressure, pUnit) : null,
    sunTemp: day && sunSide ? sunSide.reading.temp : null, sky: w ? w.state : null, forecastTemp: fT,
    shade, sun: sunSide, sides, tempId: shade?.reading.tempId ?? null, pressureId: pSide?.pressureId ?? null, day,
  };
}
