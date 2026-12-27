/** The radiator head's sheet (owner's approved design, 27.12.2026): the head's photo and three round buttons on top, the dial with the room's
 * temperature and the target's − / +, one segmented mode switch, one «Автоматика» row. Settings, diagnostics and the automations open inside
 * the same sheet and step back. Every command goes the way the general sheet sent it (sheet.tsx `Hero`): nothing of the heating's logic is here. */
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from './primitives.tsx';
import type { HomeDevice } from '../model/discover.ts';
import type { Host } from '../runtime/host.ts';
import type { T, Key } from '../i18n/index.ts';
import { actionsFor, stepTarget, type Action } from '../runtime/actions.ts';
import { stateText, num, held, type Lang } from './format.ts';
import { useTargetDraft, focusTwin } from './cards.tsx';
import { ProductPhoto } from './photo.tsx';
import { useBackLayer } from './back-layer.ts';
import { Tick } from './motion.tsx';
import { DIAL_SWEEP, dialFraction, headTone } from '../model/trv.ts';
import { heatOn, optionLabel, namesOf, ModeRow, BatteryLine, Facts, Settings, Automations, sheetParts, type Runner, type SheetAutomation } from './sheet.tsx';

const MODE_ICON: Record<string, string> = { off: 'power', auto: 'refresh', heat: 'flame', heat_cool: 'refresh', cool: 'air', dry: 'water', fan_only: 'fan' };
// the dial's own geometry, in the units of its 400 × 298 drawing
const CX = 200, CY = 196, R = 172, HALF = DIAL_SWEEP / 2, TICK_STEP = 7, TICK_LONG = 5; // a tick every 7°, a long one every 35°, counted from the top so the scale is symmetric
const at = (deg: number, r: number) => { const a = (deg - 90) * Math.PI / 180; return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const; };
const [X0, Y0] = at(-HALF, R), [X1, Y1] = at(HALF, R);
const ARC = `M${X0.toFixed(2)} ${Y0.toFixed(2)}A${R} ${R} 0 1 1 ${X1.toFixed(2)} ${Y1.toFixed(2)}`;
const TICK_PATHS = (() => { let long = '', short = ''; const n = Math.floor((HALF - 4) / TICK_STEP); for (let i = -n; i <= n; i++) { const deg = i * TICK_STEP, big = i % TICK_LONG === 0, [x1, y1] = at(deg, R - (big ? 13 : 15)), [x2, y2] = at(deg, R - (big ? 29 : 22)), d = `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`; if (big) long += d; else short += d; } return { long, short }; })();

type View = 'main' | 'settings' | 'diagnostics' | 'automations';
export function TrvSheet({ device, runner, onClose, t, lang, host, offline, heading, over, shot, fallback, automations, notes }: { device: HomeDevice; runner: Runner; onClose: () => void; t: T; lang: Lang; host?: Host; offline: boolean; /** the name as its tile says it */ heading: string; /** «Климат · Спальня» */ over: string; /** the head's product photo, when the house has one */ shot: string | null; /** what stood on the plate before: the stock drawing or the glyph */ fallback: ComponentChildren; automations: SheetAutomation[]; notes?: string[] }) {
  const p = device.primary, a = p.attributes, acts = actionsFor(device), uid = useId(), lists = acts.filter(x => x.kind === 'select' && x.id !== 'hvac_mode');
  const [view, setView] = useState<View>('main');
  useBackLayer(() => setView('main'), view !== 'main'); // «Назад» steps out of the opened part, not out of the sheet
  // Escape (and a remote's «Назад») does the same: the key is stopped here, before the shell closes the whole sheet with it; the focus returns to the button that opened the part
  const root = useRef<HTMLDivElement>(null), opened = useRef<View>('main');
  const stepBack = (ev: KeyboardEvent) => { if (!(ev.key === 'Escape' || ev.key === 'GoBack' || ev.key === 'BrowserBack' || ev.key === 'XF86Back' || ev.keyCode === 461 || ev.keyCode === 10009) || ev.defaultPrevented) return; ev.preventDefault(); ev.stopPropagation(); setView('main'); };
  // the key is heard on the whole sheet (a click on a row's text leaves the focus on the sheet itself, outside this body), and only while a part is open
  useEffect(() => { if (view === 'main') return; const sheet = root.current?.closest<HTMLElement>('.hm-sheet') ?? root.current; if (!sheet) return; sheet.addEventListener('keydown', stepBack); return () => sheet.removeEventListener('keydown', stepBack); }, [view]);
  useEffect(() => { const sheet = root.current?.closest<HTMLElement>('.hm-sheet'); if (sheet) sheet.scrollTop = 0; // each view starts at its top: the sheet is one scroller for all of them
    if (view !== 'main') { opened.current = view; root.current?.querySelector<HTMLElement>('.at-trv-btn.is-back')?.focus({ preventScroll: true }); return; }
    if (opened.current !== 'main') { (root.current?.querySelector<HTMLElement>(`[data-open="${opened.current}"]`) ?? root.current?.querySelector<HTMLElement>('.at-trv-btn.is-close'))?.focus({ preventScroll: true }); opened.current = 'main'; } }, [view]);
  const draft = useTargetDraft(typeof a.temperature === 'number' ? a.temperature : null);
  const cur = typeof a.current_temperature === 'number' ? a.current_temperature : null, target = draft.shown, temp = acts.find(x => x.id === 'temperature'), modes = acts.find(x => x.id === 'hvac_mode');
  const tone = headTone(p), admin = host?.admin === true, parts = sheetParts(device, admin);
  // a part that has emptied while it was open (the last automation is gone) is left, not shown blank
  const gone = view === 'automations' ? automations.length === 0 : view === 'settings' ? (admin ? parts.settings : parts.details) === 0 : view === 'diagnostics' ? !(admin && parts.diagnostics > 0) : false;
  useEffect(() => { if (gone) setView('main'); }, [gone]);
  // exactly the general sheet's step (C1 of the audit): a head that is off asks first, quick taps add up into one command, the limits switch the button off
  const step = (dir: 1 | -1, b: HTMLElement) => { if (!temp || target === null) return; const v = stepTarget(temp, target, dir); if (v === target) return; if (p.state === 'off') { void runner.run(device, heatOn(temp, v, t, lang), v); return; } if (stepTarget(temp, v, dir) === v) focusTwin(b, dir < 0 ? '.at-trv-step.is-up' : '.at-trv-step.is-down'); draft.push(v, x => runner.run(device, temp, x)); };
  const stuck = !p.available || target === null, atMin = !!temp && target !== null && stepTarget(temp, target, -1) === target, atMax = !!temp && target !== null && stepTarget(temp, target, 1) === target;
  const action = typeof a.hvac_action === 'string' ? a.hvac_action : null;
  const status = !p.available ? t('state.unavailable') : [cur === null ? t('state.unknown') : '', p.state === 'unknown' ? t('fx.modeUnknown' as Key) : action && action !== 'off' && p.state !== 'off' ? optionLabel(action === 'heating' ? 'heat' : action === 'cooling' ? 'cool' : action, t) : stateText(p, t, lang).split(' · ')[0]].filter(Boolean).join(' · ');
  // the arc is the room's temperature on the head's own range; without a reading (or without the head) nothing is filled and no knob is drawn
  const frac = p.available ? dialFraction(cur, a.min_temp, a.max_temp) : null, knob = frac === null ? 0 : -HALF + DIAL_SWEEP * frac;
  // the colours run along the filled part: mint where the arc starts, the last colour at the knob, however far the arc has gone
  const gx = (frac === null ? X1 : Math.max(X0 + 40, knob >= 90 ? CX + R : at(knob, R)[0])).toFixed(1);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const busy = runner.busy.has(device.key), opts = modes?.options ?? [], chosen = opts.indexOf(String(modes?.current ?? ''));
  const close = <button type="button" className="at-trv-btn is-close" aria-label={t('ui.closeSheet')} onClick={onClose}><Icon name="close" size={22} /></button>;

  if (view !== 'main') {
    const title = view === 'settings' ? (admin ? t('ui.settings') : t('ui.details')) : view === 'diagnostics' ? t('ui.diagnostics') : t('auto.title');
    return <div className="hm-sheet-body ah-sheet at-trv-sheet" data-kind="climate" data-view={view} data-tone={tone} ref={root}>
      <div className="hm-sheet-head at-trv-head is-sub"><button type="button" className="at-trv-btn is-back" aria-label={t('ui.back')} onClick={() => setView('main')}><Icon name="back" size={22} /></button><div><small>{[heading, over.split(' · ').slice(1).join(' · ')].filter(Boolean).join(' · ')}</small><h2>{title}</h2>{offline && <span className="hm-badge tone-danger at-sheet-offline" style="justify-self:start">{t('ui.offline')}</span>}</div>{close}</div>
      <div className="at-trv-sub" key={view}>
        {view === 'settings' && <>{!admin && <Facts device={device} t={t} lang={lang} />}<Settings device={device} runner={runner} t={t} lang={lang} host={host} offline={offline} part="settings" bare /></>}
        {view === 'diagnostics' && <><Facts device={device} t={t} lang={lang} /><Settings device={device} runner={runner} t={t} lang={lang} host={host} offline={offline} part="diagnostics" bare /></>}
        {view === 'automations' && <Automations rows={automations} t={t} lang={lang} bare />}
      </div>
    </div>;
  }
  return <div className="hm-sheet-body ah-sheet at-trv-sheet" data-kind="climate" data-view="main" data-tone={tone} ref={root}>
    <div className="hm-sheet-head at-trv-head">
      <span className={`at-trv-photo ${shot ? 'has-photo' : ''}`}><ProductPhoto src={shot} eager>{fallback}</ProductPhoto></span>
      <div><small>{over}</small><h2>{heading}</h2>{offline && <span className="hm-badge tone-danger at-sheet-offline" style="justify-self:start">{t('ui.offline')}</span>}</div>
      <div className="at-trv-tools">
        {(admin ? parts.settings : parts.details) > 0 && <button type="button" className="at-trv-btn" aria-label={admin ? t('ui.settings') : t('ui.details')} data-open="settings" onClick={() => setView('settings')}><Icon name="sliders" size={22} /></button>}
        {admin && parts.diagnostics > 0 && <button type="button" className="at-trv-btn" aria-label={t('ui.diagnostics')} data-open="diagnostics" onClick={() => setView('diagnostics')}><Icon name="activity" size={22} /></button>}
        {close}
      </div>
    </div>
    <div className="at-trv-dial" data-reading={cur === null || !p.available ? 'none' : 'room'}>
      <svg viewBox="0 0 400 298" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${uid}-calm`} gradientUnits="userSpaceOnUse" x1={X0.toFixed(1)} y1="0" x2={gx} y2="0"><stop offset="0" className="at-trv-s1" /><stop offset=".5" className="at-trv-s2" /><stop offset="1" className="at-trv-s3" /></linearGradient>
          <linearGradient id={`${uid}-warm`} gradientUnits="userSpaceOnUse" x1={X0.toFixed(1)} y1="0" x2={gx} y2="0"><stop offset="0" className="at-trv-w1" /><stop offset=".5" className="at-trv-w2" /><stop offset="1" className="at-trv-w3" /></linearGradient>
          <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        <path d={TICK_PATHS.short} className="at-trv-tick" /><path d={TICK_PATHS.long} className="at-trv-tick is-long" />
        <path d={ARC} className="at-trv-track" />
        {/* two fills of one length, the calm and the warm one: the colour of the card changes by fading one into the other */}
        {(['calm', 'warm'] as const).map(k => <g className={`at-trv-fill is-${k}`}>
          <path d={ARC} pathLength={1000} stroke={`url(#${uid}-${k}) ${k === 'calm' ? '#8fc8ff' : '#ffab3d'}`} filter={`url(#${uid}-glow)`} className="at-trv-arc is-glow" style={`stroke-dasharray:${((frac ?? 0) * 1000).toFixed(1)} 2000`} />
          <path d={ARC} pathLength={1000} stroke={`url(#${uid}-${k}) ${k === 'calm' ? '#8fc8ff' : '#ffab3d'}`} className="at-trv-arc" style={`stroke-dasharray:${((frac ?? 0) * 1000).toFixed(1)} 2000`} />
        </g>)}
        {frac !== null && <g className="at-trv-knob" style={`transform:rotate(${knob.toFixed(2)}deg)`}><circle cx={CX} cy={CY - R} r="8.5" /></g>}
      </svg>
      <div className="at-trv-read">
        <small className="at-trv-cap">{t('trv.room' as Key)}</small>
        {/* the big number is the room's temperature or nothing: a head with no reading never shows its setpoint (a frost guard's 4°) as if it were the room's */}
        <b className="at-trv-now">{cur === null || !p.available ? '—' : <><Tick value={num(cur, lang)} /><i>°</i></>}</b>
        <span className="at-trv-status" aria-live="polite"><i aria-hidden="true" /><Tick value={status} /></span>
      </div>
      {temp && <div className="at-trv-target">
        <button type="button" className="at-trv-step is-down" aria-label={t('ui.tempLower', { name: device.name })} {...held(false, offline)} disabled={stuck || atMin} onClick={ev => step(-1, ev.currentTarget as HTMLElement)}><Icon name="minus" size={24} /></button>
        <span aria-live="polite"><small>{cap(t('ui.target'))}</small><strong>{target === null || !p.available ? '—' /* no head: nothing is offered as its setpoint */ : <Tick value={`${num(target, lang)}°`} />}</strong></span>
        <button type="button" className="at-trv-step is-up" aria-label={t('ui.tempRaise', { name: device.name })} {...held(false, offline)} disabled={stuck || atMax} onClick={ev => step(1, ev.currentTarget as HTMLElement)}><Icon name="plus" size={24} /></button>
      </div>}
    </div>
    {draft.missed !== null && <p className="ah-batt-line is-warn" role="alert">{t('fx.target.missed' as Key, { v: num(draft.missed, lang) })}</p>}
    <BatteryLine device={device} t={t} />
    {notes?.map(n => <p className="ah-batt-line is-warn">{cap(n)}</p>)}
    {/* the head's own modes, as it lists them: a group of buttons with a pressed one (a choice here is a command to the device) */}
    {modes && opts.length > 0 && <div className="at-trv-seg" role="group" aria-label={t(modes.label as Key)} style={`--n:${opts.length};--i:${Math.max(0, chosen)}`} data-chosen={chosen >= 0 && p.available ? 'yes' : 'no'}>
      <span className="at-trv-thumb" aria-hidden="true" />
      {opts.map(o => { const key = o.toLowerCase().replace(/[\s-]+/g, '_'), active = chosen >= 0 && opts[chosen] === o && p.available, icon = MODE_ICON[key]; return <button type="button" aria-pressed={active} data-mode={key} {...held(busy, offline)} disabled={!p.available} onClick={() => { if (!busy) void runner.run(device, modes as Action, o); }}>{icon && <Icon name={icon} size={26} />}<span>{optionLabel(o, t, namesOf(host))}</span></button>; })}
    </div>}
    {/* what else the head lets choose (presets, a fan): the general sheet's own row, nothing is lost */}
    {lists.map(x => <ModeRow device={device} action={x} runner={runner} t={t} lang={lang} nameOf={namesOf(host)} offline={offline} />)}
    {automations.length > 0 && <button type="button" className="at-trv-row" data-open="automations" onClick={() => setView('automations')}><span className="at-trv-row-icon"><Icon name="flow" size={28} /></span><strong>{t('auto.title')}</strong><small>{automations.length}</small><Icon name="next" size={20} /></button>}
  </div>;
}
