import { useEffect, useRef, useState } from 'preact/hooks';
import type { Registry } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import type { Tariff } from '../model/config.ts';
import type { T, Key } from '../i18n/index.ts';
import { utilityMeters, priceNow, drums, type UtilityMeter } from '../model/meters.ts';
import { ANRE_TARIFFS } from '../model/energy-load.ts';
import { useGasUse } from './gas-card.tsx';
import { num, type Lang } from './format.ts';

/** «Счётчики» on top of «Энергия» (owner, 12.12.2026): the gas meter and the two electricity meters side by side, each as its own meter shows
 *  it — the drums, black for the whole part and red after the comma — with today and this month under it (HA's statistics of the same sensor;
 *  electricity in lei at today's tariff). Read-only: the reading is written by the owner in HA (book/03-devices/electricity-meters.md). */
const w = (t: T, k: string, p?: Record<string, string | number>) => t(`mt.${k}` as Key, p);

const FLAME = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2.5c.6 3-1.6 4.6-3 6.6-1.3 1.8-2 3.4-2 5.2a5 5 0 0 0 10 0c0-2.6-1.4-4.3-2.6-5.6.1 1.6-.4 2.8-1.5 3.4.3-3.3-.5-6.6-.9-9.6Z" fill="currentColor" /></svg>;
const BOLT = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M13.2 2 5 13.4h5.6L9.4 22l8.6-12h-5.7L13.2 2Z" fill="currentColor" /></svg>;

function Meter({ m, host, t, lang, now, price }: { m: UtilityMeter; host: Host; t: T; lang: Lang; now: number; price: number | null }) {
  const use = useGasUse(host, m.id, m.value, now), gas = m.kind === 'gas';
  const unit = gas ? t('gas.m3' as Key) : w(t, 'kwh'), digits = gas ? 2 : 1;
  const amount = (v: number | null | undefined) => use === null ? '…' : v === null || v === undefined ? '—' : num(v, lang, digits);
  const lei = (v: number | null | undefined) => !gas && price !== null && typeof v === 'number' ? `≈\u00a0${num(v * price, lang, 0)}\u00a0${w(t, 'lei')}` : null;
  const title = gas ? t('gas.title' as Key) : m.title ?? w(t, 'power'), sub = gas ? m.sub : [w(t, 'power'), m.sub].filter(Boolean).join(' · ');
  const d = m.value === null ? null : drums(m.value, m.fraction);
  const label = `${title}${sub ? `, ${sub}` : ''}: ${m.value === null ? w(t, 'noReading') : `${num(m.value, lang, m.fraction)} ${unit}`}`;
  return <section className={`at-ep-card at-mt is-${m.kind}${m.online ? '' : ' is-off'}`} aria-label={label}>
    <div className="at-mt-head"><span className="at-mt-glyph">{gas ? FLAME : BOLT}</span><div><h3>{title}</h3>{sub && <small>{sub}</small>}</div>
      {m.online && m.value !== null && <i className="at-mt-live" title={w(t, 'live')} />}</div>
    <div className="at-mt-drums" aria-hidden="true">
      {d ? <>{[...d.whole].map(c => <span className="at-mt-d">{c}</span>)}{d.frac && <span className="at-mt-comma">,</span>}{[...d.frac].map(c => <span className="at-mt-d is-red">{c}</span>)}</>
        : [...'00000'].map(() => <span className="at-mt-d is-empty">–</span>)}
      <span className="at-mt-unit">{unit}</span>
    </div>
    {m.value === null ? <p className="at-mt-note">{m.online ? w(t, 'noReading') : gas ? t('gas.offline' as Key) : w(t, 'offline')}</p> :
      <div className="at-mt-figs">
        <div><small>{t('gas.today' as Key)}</small><b>{amount(use?.day)}<i>{unit}</i></b>{lei(use?.day) && <em>{lei(use?.day)}</em>}</div>
        <div><small>{t('gas.month' as Key)}</small><b>{amount(use?.month)}<i>{unit}</i></b>{lei(use?.month) && <em>{lei(use?.month)}</em>}</div>
      </div>}
    {!m.online && m.value !== null && <p className="at-mt-note">{gas ? t('gas.offline' as Key) : w(t, 'offline')}</p>}
  </section>;
}

export function MetersStrip({ registry, host, t, lang, now, tariffs }: { registry: Registry; host: Host; t: T; lang: Lang; now: number; tariffs: Tariff[] }) {
  const list = utilityMeters(registry);
  if (!list.length) return null;
  const price = priceNow(tariffs.length ? tariffs : ANRE_TARIFFS, now);
  return <Strip count={list.length} t={t}>{list.map(m => <Meter key={m.id} m={m} host={host} t={t} lang={lang} now={now} price={price} />)}</Strip>;
}

/** U05 (audit 22.12.2026): where the cards swipe sideways, the next one only peeked at the edge — now it is said how many there are, with
 *  arrows for a mouse and a keyboard. Nothing is drawn while all the cards are in view. */
function Strip({ count, t, children }: { count: number; t: T; children: preact.ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ scroll: false, first: 1, atStart: true, atEnd: false });
  const step = () => { const el = box.current, card = el?.firstElementChild as HTMLElement | null; return el && card ? card.offsetWidth + (parseFloat(getComputedStyle(el).columnGap) || 0) : 0; };
  const measure = () => { const el = box.current; if (!el) return; const max = el.scrollWidth - el.clientWidth, atEnd = el.scrollLeft >= max - 2, one = step();
    const next = { scroll: max > 2, first: atEnd && max > 2 ? count : Math.min(count, one ? Math.round(el.scrollLeft / one) + 1 : 1), atStart: el.scrollLeft <= 2, atEnd };
    setPos(p => p.scroll === next.scroll && p.first === next.first && p.atStart === next.atStart && p.atEnd === next.atEnd ? p : next); };
  useEffect(() => { measure(); const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect(); }, [count]);
  const move = (dir: 1 | -1) => box.current?.scrollBy({ left: dir * step(), behavior: 'smooth' });
  const arrow = (dir: 1 | -1) => <button type="button" className="at-mt-arrow" data-keep aria-label={w(t, dir < 0 ? 'prev' : 'next')} disabled={dir < 0 ? pos.atStart : pos.atEnd} onClick={() => move(dir)}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg></button>;
  return <>
    <div ref={box} className={`at-mt-strip is-${Math.min(count, 4)}`} role="group" tabIndex={0} aria-label={w(t, 'title')} onScroll={measure} onKeyDown={e => { /* the snap pulls a browser's own 40 px arrow step back: a key moves one card */ if (e.target === e.currentTarget && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && pos.scroll) { e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowLeft' ? -1 : 1); } }}>{children}</div>
    {pos.scroll && <div className="at-mt-pager">{arrow(-1)}<span aria-live="polite">{w(t, 'of', { i: pos.first, n: count })}</span>{arrow(1)}</div>}
  </>;
}
