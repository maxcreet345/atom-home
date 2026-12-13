/* Answer 17 of the audit of 12.12.2026: a plug's sheet shows its auto-off timer, its power protection and what it does after a power cut as
 * plain controls, in one titled group — not folded among «Настройки (N)» under HA's own names. Each change asks first, naming the value
 * («Утюг: После пропажи света — «Как было»?»). The group is the administrator's, as every device setting is (owner's rule, 09.11.2026). */
import { Icon } from './primitives.tsx';
import type { HomeDevice } from '../model/discover.ts';
import type { Host } from '../runtime/host.ts';
import type { T, Key } from '../i18n/index.ts';
import { mayControl, type Action } from '../runtime/actions.ts';
import { held, num, type Lang } from './format.ts';
import { Switch } from './cards.tsx';
import type { Runner } from './sheet.tsx';
import { outageWord } from '../model/plug.ts';
import { plugIds, presets, minutesText } from './plug-words.ts';

const c4 = (t: T, k: string, p?: Record<string, string | number>) => t(`c4.${k}` as Key, p);
const TIMER = [15, 30, 60, 120, 240, 480, 720], WATTS = [500, 1000, 1500, 2000, 2500, 3000, 3500];

export function PlugSettings({ device, name, runner, t, lang, host, offline }: { device: HomeDevice; name: string; runner: Runner; t: T; lang: Lang; host?: Host; offline?: boolean }) {
  const states = host?.states?.() ?? {}, s = plugIds(device, states), busy = runner.busy.has(device.key), off = !device.primary.available;
  const st = (id?: string) => id ? states[id] ?? null : null, val = (id?: string) => { const v = Number(st(id)?.state); return st(id) && Number.isFinite(v) ? v : null; };
  const attrs = (id?: string) => (st(id) as { attributes?: Record<string, unknown> } | null)?.attributes ?? {};
  const live = (id?: string) => !!id && !!st(id) && st(id)!.state !== 'unavailable' && st(id)!.state !== 'unknown' && mayControl(id, device.kind);
  const glyph = (icon: string, color = '#7b74d8') => <span className="ah-row-icon" style={`--tile:${color}`}><Icon name={icon} size={18} /></span>;
  const ask = (setting: string, value: string) => c4(t, 'ask.value', { device: name, setting, value });
  const toggle = (id: string, setting: string, icon: string) => { const on = st(id)?.state === 'on', a: Action = { id: 'toggle', label: setting, kind: 'toggle', domain: 'switch', service: 'toggle', entityId: id, confirm: true, risk: 'normal', current: on, question: c4(t, on ? 'ask.off' : 'ask.on', { device: name, setting: setting.toLowerCase() }), yes: t(on ? 'action.off' : 'action.on') };
    return <div className="ah-row hm-setting" data-plug-set={id}>{glyph(icon, on ? '#30d158' : '#8e8e93')}<span className="ah-row-text"><strong>{setting}</strong></span><Switch on={on} pending={busy} disabled={off} offline={offline} label={setting} onToggle={() => void runner.run(device, a, !on)} /></div>; };
  const choice = (id: string, setting: string, icon: string, options: Array<[string, string]>, current: string, hint?: string, kind: 'number' | 'select' = 'select') =>
    <div className="ah-row hm-setting" data-plug-set={id}>{glyph(icon)}<span className="ah-row-text"><strong>{setting}</strong>{hint && <small>{hint}</small>}</span>
      <select value={current} {...held(busy, offline)} disabled={off} aria-label={setting} onChange={e => { const el = e.target as HTMLSelectElement, v = el.value; el.value = current; /* what the house holds stays until it answers; the question names the choice */ if (busy || v === current) return;
        const said = options.find(([o]) => o === v)?.[1] ?? v, a: Action = kind === 'number' ? { id: 'value', label: setting, kind: 'number', domain: 'number', service: 'set_value', entityId: id, confirm: true, risk: 'normal', current: Number(current), question: ask(setting, said), yes: t('confirm.set.yes') } : { id: 'option', label: setting, kind: 'select', domain: 'select', service: 'select_option', entityId: id, confirm: true, risk: 'normal', current, question: ask(setting, said), yes: t('confirm.set.yes') };
        void runner.run(device, a, kind === 'number' ? Number(v) : v); }}>
        {!options.some(([o]) => o === current) && <option value={current}>—</option>}{options.map(([o, w]) => <option value={o}>{w}</option>)}</select></div>;
  const rows = [];
  if (live(s.autoOff)) rows.push(toggle(s.autoOff!, c4(t, 'set.timer'), 'clock'));
  if (live(s.autoOffMinutes)) { const cur = val(s.autoOffMinutes), list = presets(TIMER, cur, attrs(s.autoOffMinutes) as { min?: number; max?: number; step?: number });
    rows.push(choice(s.autoOffMinutes!, s.autoOff ? c4(t, 'set.timerAfter') : c4(t, 'set.timer'), 'clock', list.map(m => [String(m), m === 0 ? c4(t, 'off') : minutesText(m, t, lang)]), String(cur ?? ''), c4(t, 'set.timerHint'), 'number')); }
  if (live(s.protectSwitch)) rows.push(toggle(s.protectSwitch!, c4(t, 'set.protect'), 'shield'));
  if (live(s.protect)) { const cur = val(s.protect), list = presets(s.protectSwitch ? WATTS : [0, ...WATTS], cur, attrs(s.protect) as { min?: number; max?: number; step?: number });
    rows.push(choice(s.protect!, s.protectSwitch ? c4(t, 'set.protectOver') : c4(t, 'set.protect'), 'shield', list.map(w => [String(w), w === 0 ? c4(t, 'off') : c4(t, 'w', { v: num(w, lang) })]), String(cur ?? ''), c4(t, 'set.protectHint'), 'number')); }
  if (live(s.outage)) { const opts = (attrs(s.outage).options as unknown[] | undefined ?? []).filter((o): o is string => typeof o === 'string');
    rows.push(choice(s.outage!, c4(t, 'set.outage'), 'power', opts.map(o => [o, outageWord(o) ? c4(t, `outage.${outageWord(o)}`) : o]), st(s.outage)!.state)); }
  if (!rows.length) return null;
  return <div className="at-plug-set"><small className="ah-facts-caption">{s.autoOff || s.autoOffMinutes || s.protect ? c4(t, 'set.title') : c4(t, 'plug') /* only «после пропажи света»: no timer or protection to name */}</small><div className="ah-rows">{rows}</div></div>;
}
