import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
/** A value that «ticks»: when the text changes, the old one slides up and the new one slides in from below (260 ms, transform/opacity only). */
export function Tick({ value, className = '' }: { value: string; className?: string }) {
  const [shown, setShown] = useState(value), [prev, setPrev] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (value === shown) return; setPrev(shown); setShown(value); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setPrev(null), 280); return () => { if (timer.current) clearTimeout(timer.current); }; }, [value]);
  return <span className={`ah-tick ${className}`}>{prev !== null && <span className="ah-tick-out" aria-hidden="true">{prev}</span>}<span className={prev !== null ? 'ah-tick-in' : ''}>{shown}</span></span>;
}
/** Staggered entry: children get --i for the cascade delay (capped so a long list never waits). */
export function Cascade({ children, className = '', cap = 12, ...rest }: { children: ComponentChildren; className?: string; cap?: number; [k: string]: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; [...el.children].filter(c => !(c as HTMLElement).hidden).forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(Math.min(i, cap)))); /* the hidden marks of «Расставить» (ui/layout-grid.tsx) take no turn */ });
  return <div ref={ref} className={`ah-cascade ${className}`} {...rest}>{children}</div>;
}
/** True for `ms` after `on` goes from false to true — the «it turned on» moment; never on mount (animation audit 06.12.2026). */
export function useTurningOn(on: boolean, ms = 900): boolean {
  const prev = useRef(on), [just, setJust] = useState(false);
  useEffect(() => {
    const was = prev.current; prev.current = on;
    if (!on) { setJust(false); return; }
    if (was) return;
    setJust(true); const id = setTimeout(() => setJust(false), ms); return () => clearTimeout(id);
  }, [on]);
  return just;
}
const LEAVES = '.hm-scrim, .hm-toast';
/** A window that leaves: when a sheet's scrim, a question or a toast is taken out of the shell — by whoever — a copy of it plays the way out
 *  for 200 ms in its place: inert, hidden from screen readers, its inner entrances already finished. Nothing waits for it (animation audit 06.12.2026). */
export function useLeaveGhost(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const host = root.current; if (!host || typeof MutationObserver !== 'function') return;
    const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const scrolled = new WeakMap<Element, number>(); // a detached sheet reads scrollTop 0: its last scroll is kept while it lives
    const onScroll = (e: Event) => { const el = e.target as Element; if (el instanceof HTMLElement && el.classList.contains('hm-sheet')) scrolled.set(el, el.scrollTop); };
    host.addEventListener('scroll', onScroll, { capture: true, passive: true });
    const ghostOf = (gone: HTMLElement, parent: Node, next: Node | null) => {
      if (reduce?.matches || !parent.isConnected || gone.classList.contains('is-leaving')) return;
      const sheet = gone.querySelector<HTMLElement>('.hm-sheet');
      if (sheet && sheet.style.transform.includes('110%')) return; // the swipe already took it away (useSwipeClose)
      if (gone.querySelector('video, .at-camera-stage, .at-cam-stage-closed')) return; // a camera: no second player
      const ghost = gone.cloneNode(true) as HTMLElement;
      ghost.classList.add('is-leaving'); ghost.setAttribute('aria-hidden', 'true'); ghost.setAttribute('inert', '');
      ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      ghost.querySelectorAll('audio').forEach(m => m.remove());
      parent.insertBefore(ghost, next && next.parentNode === parent ? next : null);
      const top = sheet ? scrolled.get(sheet) ?? 0 : 0, g = ghost.querySelector<HTMLElement>('.hm-sheet'); if (g && top) g.scrollTop = top;
      setTimeout(() => ghost.remove(), 220);
    };
    const mo = new MutationObserver(list => { for (const m of list) m.removedNodes.forEach(n => {
      if (!(n instanceof HTMLElement)) return;
      if (n.matches(LEAVES)) ghostOf(n, m.target, m.nextSibling);
    }); });
    mo.observe(host, { childList: true, subtree: true });
    return () => { mo.disconnect(); host.removeEventListener('scroll', onScroll, { capture: true }); };
  }, []);
}
