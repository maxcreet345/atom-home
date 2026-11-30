import { useEffect, useState } from 'preact/hooks';
import type { Registry } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import type { T, Key } from '../i18n/index.ts';
import { num, type Lang } from './format.ts';
import { Icon } from './primitives.tsx';
import { Spark } from '../modules/boiler-ebus.tsx';
import { street, pressureTrend, toMmHg, type Street } from '../model/street.ts';

/** MOCK 30.11.2026 — words stay here until the owner says «да»; then they move to i18n (ru = ro = en keys). */
const W: Record<Lang, Record<string, string>> = {
  ru: { title: 'Погода', where: 'Улица', shade: 'в тени', bySensor: 'датчик на улице', byForecast: 'по прогнозу', sun: 'На солнце', hum: 'Влажность', pres: 'Давление', mm: 'мм рт. ст.', up: 'растёт', down: 'падает — к непогоде', steady: 'не меняется', day: 'За сутки', min: 'мин', max: 'макс', sensors: 'Датчики на улице', shadeSide: 'Теневая сторона', sunSide: 'Солнечная сторона', off: 'Нет связи', forecast: 'Прогноз', forecastNote: 'Небо и прогноз — из интернета (Met.no), цифры — с датчиков дома', night: 'ночью не показывается', noSensor: 'Датчик в тени не отвечает — температура по прогнозу' },
  ro: { title: 'Vreme', where: 'Afară', shade: 'la umbră', bySensor: 'senzor afară', byForecast: 'după prognoză', sun: 'La soare', hum: 'Umiditate', pres: 'Presiune', mm: 'mm Hg', up: 'crește', down: 'scade — vreme rea', steady: 'stabilă', day: 'Ultimele 24 h', min: 'min', max: 'max', sensors: 'Senzori afară', shadeSide: 'Partea umbrită', sunSide: 'Partea însorită', off: 'Fără legătură', forecast: 'Prognoză', forecastNote: 'Cerul și prognoza — de pe internet (Met.no), cifrele — de la senzorii casei', night: 'noaptea nu se arată', noSensor: 'Senzorul de la umbră nu răspunde — temperatura după prognoză' },
  en: { title: 'Weather', where: 'Outside', shade: 'in the shade', bySensor: 'street sensor', byForecast: 'forecast', sun: 'In the sun', hum: 'Humidity', pres: 'Pressure', mm: 'mmHg', up: 'rising', down: 'falling — bad weather likely', steady: 'steady', day: 'Last 24 h', min: 'min', max: 'max', sensors: 'Street sensors', shadeSide: 'Shaded side', sunSide: 'Sunny side', off: 'No connection', forecast: 'Forecast', forecastNote: 'Sky and forecast from the internet (Met.no), numbers from the house sensors', night: 'not shown at night', noSensor: 'The shade sensor is silent — temperature from the forecast' },
};
export const streetWord = (lang: Lang, k: string) => W[lang]?.[k] ?? W.ru[k] ?? k;
export const SKY_ICON: Record<string, string> = { sunny: 'sun', 'clear-night': 'moon', partlycloudy: 'cloud', cloudy: 'cloud', fog: 'cloud', rainy: 'water', pouring: 'water', snowy: 'cloud', 'snowy-rainy': 'cloud', windy: 'air', 'windy-variant': 'air', lightning: 'bolt', 'lightning-rainy': 'bolt', hail: 'cloud', exceptional: 'danger' };
export const deg = (v: number | null, lang: Lang, d = 1) => v === null ? '—' : (Math.abs(v) < 0.05 ? '0' : num(v, lang, d)).replace('-', '−');

/** The street's sheet, opened by the «Погода» tile on Home. Read-only. */
export function WeatherSheet({ registry, host, t, lang, onClose }: { registry: Registry; host: Host; t: T; lang: Lang; onClose: () => void }) {
  const s: Street = street(registry), w = (k: string) => streetWord(lang, k);
  const [hist, setHist] = useState<Record<string, Array<[number, number]>>>({});
  useEffect(() => { let alive = true; const ids = [s.tempId, s.pressureId].filter((x): x is string => !!x); if (!ids.length || !host.history) return; host.history(ids, 24).then(d => { if (alive) setHist(d); }).catch(() => undefined); return () => { alive = false; }; }, [s.tempId, s.pressureId]);
  const tPts = s.tempId ? hist[s.tempId] : undefined, pPts = s.pressureId ? hist[s.pressureId] : undefined;
  const trend = pressureTrend(pPts), unit = s.pressureId ? registry.states[s.pressureId]?.attributes.unit_of_measurement : undefined;
  const tVals = tPts?.map(p => p[1]) ?? [], tMin = tVals.length ? Math.min(...tVals) : null, tMax = tVals.length ? Math.max(...tVals) : null;
  const skyKey = s.sky ? `clock.weather.${s.sky}` as Key : null, sky = skyKey && t(skyKey) !== skyKey ? t(skyKey) : null;
  const sideName = (side: string, name: string) => side === 'shade' ? w('shadeSide') : side === 'sun' ? w('sunSide') : name;
  return <div className="hm-sheet-body ah-sheet at-street" data-kind="weather">
    <div className="hm-sheet-head"><span className="hm-sheet-photo"><Icon name={SKY_ICON[s.sky ?? ''] ?? 'air'} size={30} /></span><div><small>{w('where')}</small><h2>{w('title')}</h2></div><button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}><Icon name="close" size={20} /></button></div>
    <div className="at-street-hero">
      <div className="at-street-now"><b>{deg(s.temp, lang)}<i>°</i></b><span>{sky ? sky[0].toLocaleUpperCase() + sky.slice(1) : ''}</span><small>{s.source === 'sensor' ? `${w('shade')} · ${w('bySensor')}` : s.source === 'forecast' ? w('byForecast') : ''}</small></div>
      {s.source === 'forecast' && s.sides.length > 0 && <p className="at-street-warn">{w('noSensor')}</p>}
    </div>
    <div className="at-boiler-grid at-street-grid">
      <div className="at-boiler-tile"><small>{w('sun')}</small><strong>{s.sunTemp === null ? '—' : `${deg(s.sunTemp, lang)}°`}</strong><span>{s.sunTemp === null ? (s.sun || s.sides.some(x => x.side === 'sun') ? w('night') : '') : s.source === 'sensor' && s.temp !== null ? `+${num(Math.max(0, s.sunTemp - s.temp), lang, 1)}° ${lang === 'ru' ? 'к тени' : lang === 'ro' ? 'față de umbră' : 'over shade'}` : ''}</span></div>
      <div className="at-boiler-tile"><small>{w('hum')}</small><strong>{s.hum === null ? '—' : `${num(s.hum, lang, 0)} %`}</strong><span>{s.hum === null ? '' : s.hum >= 80 ? (lang === 'ru' ? 'сыро' : lang === 'ro' ? 'umed' : 'damp') : s.hum <= 35 ? (lang === 'ru' ? 'сухо' : lang === 'ro' ? 'uscat' : 'dry') : (lang === 'ru' ? 'норма' : lang === 'ro' ? 'normal' : 'normal')}</span></div>
      <div className={`at-boiler-tile ${trend === 'down' ? 'is-down' : ''}`}><small>{w('pres')}</small><strong>{s.pressure === null ? '—' : `${num(Math.round(s.pressure), lang, 0)}`} <em className="at-street-unit">{s.pressure === null ? '' : w('mm')}</em></strong><span>{trend ? <><b className="at-street-arrow" aria-hidden="true">{trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}</b> {w(trend)}</> : ''}</span><Spark points={pPts?.map(p => [p[0], toMmHg(p[1], unit)] as [number, number])} /></div>
      {tMin !== null && <div className="at-boiler-tile"><small>{w('day')}</small><strong>{tMin === null ? '—' : `${deg(tMin, lang, 0)}° … ${deg(tMax, lang, 0)}°`}</strong><span>{tMin === null ? '' : `${w('min')} · ${w('max')}`}</span><Spark points={tPts} /></div>}
    </div>
    {s.sides.length > 0 && <section className="ah-group at-street-sensors" aria-label={w('sensors')}>
      <h3 className="at-h4">{w('sensors')}</h3>
      {s.sides.map(x => <div className={`ah-row at-street-row ${x.reading.online ? '' : 'is-off'}`}><span className="ah-row-icon"><Icon name={x.side === 'sun' ? 'sun' : 'thermo'} size={18} /></span><span className="ah-row-text"><strong>{sideName(x.side, x.reading.name)}</strong><small>{x.reading.online ? [x.reading.hum !== null ? `${num(x.reading.hum, lang, 0)} %` : '', x.pressure !== null ? `${num(Math.round(toMmHg(x.pressure, registry.states[x.pressureId!]?.attributes.unit_of_measurement)), lang, 0)} ${w('mm')}` : ''].filter(Boolean).join(' · ') : w('off')}</small></span><b className="at-street-val">{x.reading.online ? `${deg(x.reading.temp, lang)}°` : '—'}</b></div>)}
    </section>}
    <p className="at-street-note">{s.forecastTemp !== null ? `${w('forecast')}: ${deg(s.forecastTemp, lang, 0)}°${sky ? `, ${sky}` : ''}. ` : ''}{w('forecastNote')}</p>
  </div>;
}
