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
/** True for `ms` after `on` goes from a KNOWN false to true — the «it turned on» moment; never on mount (animation audit 06.12.2026).
 *  `null` is a state not known (unavailable, unknown, no connection with the house): it does not start the moment, and the state after it
 *  is not a change either — a lamp that comes back on the line, or every lit lamp after a restart of Home Assistant, does not bounce (RL-27, AP-23). */
export function useTurningOn(on: boolean | null, ms = 900): boolean {
  const prev = useRef(on), [just, setJust] = useState(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => {
    if (on === null) { prev.current = null; return; } // not known: what comes after it is not «turned on» (whatever it was before); a moment that runs ends on its own timer
    const was = prev.current; prev.current = on;
    if (!on) { stop(); setJust(false); return; }
    if (was !== false) return;
    stop(); setJust(true); timer.current = setTimeout(() => { timer.current = null; setJust(false); }, ms);
  }, [on]);
  useEffect(() => stop, []);
  return just;
}
/** Taps that land in `box` (a question that has just been answered and taken away) during `ms` are swallowed: the second tap of a double tap
 *  does not press what moved into the question's place (SC-25). Capture on the root (the document or the panel's shadow root), before any element. */
export function swallowTaps(root: Node | null | undefined, box: { left: number; top: number; right: number; bottom: number }, ms = 450): () => void {
  if (!root || typeof root.addEventListener !== 'function') return () => undefined;
  const KINDS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend'] as const;
  const inside = (e: Event) => { const p = 'clientX' in e ? e as MouseEvent : (e as TouchEvent).changedTouches?.[0]; if (!p) return false;
    return p.clientX >= box.left - 8 && p.clientX <= box.right + 8 && p.clientY >= box.top - 8 && p.clientY <= box.bottom + 8; };
  const eat = (e: Event) => { if (!inside(e)) return; if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation(); };
  KINDS.forEach(k => root.addEventListener(k, eat, { capture: true, passive: false }));
  let on = true; const stop = () => { if (!on) return; on = false; KINDS.forEach(k => root.removeEventListener(k, eat, { capture: true })); };
  setTimeout(stop, ms); return stop;
}
const TAPS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend', 'wheel'];
const LEAVES = '.hm-scrim, .hm-toast', OUT = new Set(['ah-scrim-out', 'ah-sheet-out', 'ah-dialog-out', 'ah-toast-out']);
/** A window that leaves: when a sheet's scrim, a question or a toast is taken out of the shell — by whoever — a copy of it plays the way out
 *  for 200 ms in its place: inert, hidden from screen readers, its inner entrances already finished. Nothing waits for it (animation audit 06.12.2026).
 *  The copy is inert, and a tap on an inert element goes through it to the page: while it is seen, a transparent catcher of the same place
 *  takes the taps (A-02, SC-26: the second tap of a double tap opened «Климат» or the valve's sheet under a question that was still there).
 *  It is removed when its own way out has ended (not by a timer that cut the last frames: HOME-16), at the latest after 400 ms. */
export function useLeaveGhost(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const host = root.current; if (!host || typeof MutationObserver !== 'function') return;
    const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const scrolled = new WeakMap<Element, number>(); // a detached sheet reads scrollTop 0: its last scroll is kept while it lives
    const onScroll = (e: Event) => { const el = e.target as Element; if (el instanceof HTMLElement && el.classList.contains('hm-sheet')) scrolled.set(el, el.scrollTop); };
    host.addEventListener('scroll', onScroll, { capture: true, passive: true });
    const eat = (e: Event) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };
    const ghostOf = (gone: HTMLElement, parent: Node, next: Node | null) => {
      if (!parent.isConnected || gone.classList.contains('is-leaving')) return;
      if (reduce?.matches) { // no way out with reduced motion: the window is gone at once, but the second tap of a double tap still ends here
        if (!gone.classList.contains('hm-scrim')) return;
        const c = document.createElement('div'); c.className = `${gone.className} is-leaving hm-leave-catch`; c.setAttribute('aria-hidden', 'true');
        TAPS.forEach(k => c.addEventListener(k, eat, { passive: false }));
        parent.insertBefore(c, next && next.parentNode === parent ? next : null); setTimeout(() => c.remove(), 250); return;
      }
      const sheet = gone.querySelector<HTMLElement>('.hm-sheet');
      if (sheet && sheet.style.transform.includes('110%')) return; // the swipe already took it away (useSwipeClose)
      if (gone.querySelector('video, .at-camera-stage, .at-cam-stage-closed')) return; // a camera: no second player
      const ghost = gone.cloneNode(true) as HTMLElement;
      ghost.classList.add('is-leaving'); ghost.setAttribute('aria-hidden', 'true'); ghost.setAttribute('inert', '');
      ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      ghost.querySelectorAll('audio').forEach(m => m.remove());
      const at = next && next.parentNode === parent ? next : null;
      parent.insertBefore(ghost, at);
      // the catcher: the copy's own classes (so the same place and layer: a scrim's whole screen under the banners, a toast's box), empty,
      // transparent, not focusable, hidden from screen readers; a pointer or a tap on it ends there
      const catcher = document.createElement('div'), toast = ghost.classList.contains('hm-toast');
      catcher.className = `${ghost.className} hm-leave-catch`; catcher.setAttribute('aria-hidden', 'true');
      if (toast) { catcher.style.width = `${ghost.offsetWidth}px`; catcher.style.height = `${ghost.offsetHeight}px`; }
      TAPS.forEach(k => catcher.addEventListener(k, eat, { passive: false }));
      parent.insertBefore(catcher, ghost.nextSibling);
      const top = sheet ? scrolled.get(sheet) ?? 0 : 0, g = ghost.querySelector<HTMLElement>('.hm-sheet'); if (g && top) g.scrollTop = top;
      let done = false; const end = () => { if (done) return; done = true; ghost.remove(); catcher.remove(); };
      ghost.addEventListener('animationend', e => { if (OUT.has(e.animationName)) end(); });
      setTimeout(end, 400);
    };
    const mo = new MutationObserver(list => { for (const m of list) m.removedNodes.forEach(n => {
      if (!(n instanceof HTMLElement)) return;
      if (n.matches(LEAVES)) ghostOf(n, m.target, m.nextSibling);
    }); });
    mo.observe(host, { childList: true, subtree: true });
    return () => { mo.disconnect(); host.removeEventListener('scroll', onScroll, { capture: true }); };
  }, []);
}
