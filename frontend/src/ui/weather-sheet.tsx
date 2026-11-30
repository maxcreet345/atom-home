import { useEffect, useState } from 'preact/hooks';
import type { Registry } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import type { T, Key } from '../i18n/index.ts';
import { num, type Lang } from './format.ts';
import { Icon } from './primitives.tsx';
import { Spark } from '../modules/boiler-ebus.tsx';
import { street, pressureTrend, toMmHg, type Street } from '../model/street.ts';

/** HA's weather states → the panel's glyphs (the home tile and the sheet's head). */
export const SKY_ICON: Record<string, string> = { sunny: 'sun', 'clear-night': 'moon', partlycloudy: 'cloud', cloudy: 'cloud', fog: 'cloud', rainy: 'water', pouring: 'water', snowy: 'cloud', 'snowy-rainy': 'cloud', windy: 'air', 'windy-variant': 'air', lightning: 'bolt', 'lightning-rainy': 'bolt', hail: 'cloud', exceptional: 'danger' };
/** −0,4° is «0», never «−0»; the minus is a real one. */
export const deg = (v: number | null, lang: Lang, d = 1) => v === null ? '—' : (Math.abs(v) < (d ? 0.05 : 0.5) ? '0' : num(v, lang, d)).replace('-', '−');

/** The street's sheet, opened by the «Погода» tile on Home (owner, 30.11.2026): the shade's temperature large with the sky's word, the sunny side,
 *  humidity, pressure in mm of mercury with its three-hour trend, the day's range, the street sensors one by one. Read-only. */
export function WeatherSheet({ registry, host, t, lang, onClose }: { registry: Registry; host: Host; t: T; lang: Lang; onClose: () => void }) {
  const s: Street = street(registry), w = (k: string, v?: Record<string, string | number>) => t(`street.${k}` as Key, v);
  const [hist, setHist] = useState<Record<string, Array<[number, number]>>>({});
  useEffect(() => { let alive = true; const ids = [s.tempId, s.pressureId].filter((x): x is string => !!x); if (!ids.length || !host.history) return; const load = () => host.history!(ids, 24).then(d => { if (alive) setHist(d); }).catch(() => undefined); void load(); const i = setInterval(load, 10 * 60_000); /* a sheet left open on the wall keeps its trend and its day fresh */ return () => { alive = false; clearInterval(i); }; }, [s.tempId, s.pressureId]);
  const tPts = s.tempId ? hist[s.tempId] : undefined, pPts = s.pressureId ? hist[s.pressureId] : undefined;
  const unit = s.pressureId ? registry.states[s.pressureId]?.attributes.unit_of_measurement : undefined, pMm = pPts?.map(p => [p[0], toMmHg(p[1], unit)] as [number, number]), trend = pressureTrend(pMm, Date.now(), 0.750062);
  const tVals = tPts?.map(p => p[1]) ?? [], tMin = tVals.length ? Math.min(...tVals) : null, tMax = tVals.length ? Math.max(...tVals) : null;
  const skyKey = s.sky ? `clock.weather.${s.sky}` as Key : null, sky = skyKey && t(skyKey) !== skyKey ? t(skyKey) : null;
  const sideName = (side: string, name: string) => side === 'shade' ? w('shadeSide') : side === 'sun' ? w('sunSide') : name;
  const mm = (v: number, u: unknown) => num(Math.round(toMmHg(v, u)), lang, 0);
  const humWord = s.hum === null ? '' : s.hum >= 80 ? w('damp') : s.hum <= 35 ? w('dry') : w('normal');
  const sunSide = s.sides.find(x => x.side === 'sun'), sunSub = s.sunTemp === null ? (!sunSide ? '' : !s.day ? w('night') : !sunSide.reading.online ? t('cs.offline') : '') : s.source === 'sensor' && s.temp !== null ? w('overShade', { v: num(Math.max(0, s.sunTemp - s.temp), lang, 1) }) : '';
  return <div className="hm-sheet-body ah-sheet at-street" data-kind="weather">
    <div className="hm-sheet-head"><span className="hm-sheet-photo"><Icon name={SKY_ICON[s.sky ?? ''] ?? 'air'} size={30} /></span><div><small>{w('where')}</small><h2>{t('section.weather')}</h2></div><button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}><Icon name="close" size={20} /></button></div>
    <div className="at-street-hero">
      <div className="at-street-now"><b>{deg(s.temp, lang)}<i>°</i></b><span>{sky ? sky[0].toLocaleUpperCase() + sky.slice(1) : ''}</span><small>{s.source === 'sensor' ? `${w('shade')} · ${w('bySensor')}` : s.source === 'forecast' ? w('byForecast') : ''}</small></div>
      {s.source === 'forecast' && s.sides.length > 0 && <p className="at-street-warn">{w('noSensor')}</p>}
    </div>
    <div className="at-boiler-grid at-street-grid">
      <div className="at-boiler-tile"><small>{w('sun')}</small><strong>{s.sunTemp === null ? '—' : `${deg(s.sunTemp, lang)}°`}</strong><span>{sunSub}</span></div>
      <div className="at-boiler-tile"><small>{w('hum')}</small><strong>{s.hum === null ? '—' : `${num(s.hum, lang, 0)} %`}</strong><span>{humWord}</span></div>
      <div className={`at-boiler-tile ${trend === 'downFast' ? 'is-down' : ''}`}><small>{w('pres')}</small><strong>{s.pressure === null ? '—' : num(Math.round(s.pressure), lang, 0)} {s.pressure !== null && <em className="at-street-unit">{w('mm')}</em>}</strong><span>{trend ? <><b className="at-street-arrow" aria-hidden="true">{trend === 'up' ? '↑' : trend === 'steady' ? '→' : '↓'}</b> {w(trend)}</> : ''}</span>{pMm && pMm.length > 1 && <Spark points={pMm} />}</div>
      {tMin !== null && tMax !== null && <div className="at-boiler-tile"><small>{w('day')}</small><strong>{`${deg(tMin, lang, 0)}° … ${deg(tMax, lang, 0)}°`}</strong><span>{w('minMax')}</span><Spark points={tPts} /></div>}
    </div>
    {s.sides.length > 0 && <section className="ah-group at-street-sensors" aria-label={w('sensors')}>
      <h3 className="at-h4">{w('sensors')}</h3>
      {s.sides.map(x => <div className={`ah-row at-street-row ${x.reading.online ? '' : 'is-off'}`}><span className="ah-row-icon"><Icon name={x.side === 'sun' ? 'sun' : 'thermo'} size={18} /></span><span className="ah-row-text"><strong>{sideName(x.side, x.reading.name)}</strong><small>{x.reading.online ? [x.reading.hum !== null ? `${num(x.reading.hum, lang, 0)} %` : '', x.pressure !== null ? `${mm(x.pressure, registry.states[x.pressureId!]?.attributes.unit_of_measurement)} ${w('mm')}` : ''].filter(Boolean).join(' · ') : t('cs.offline')}</small></span><b className="at-street-val">{x.reading.online ? `${deg(x.reading.temp, lang)}°` : '—'}</b></div>)}
    </section>}
    <p className="at-street-note">{s.forecastTemp !== null ? `${w('forecast', { v: deg(s.forecastTemp, lang, 0), sky: sky ? `, ${sky}` : '' })} ` : ''}{w('note')}</p>
  </div>;
}
