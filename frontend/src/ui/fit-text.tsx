import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
/** One line that says itself in full while it fits, and in its short form when it does not (HOME-21: «Взвешивание · 1 нояб.» → «1 нояб.»,
 *  «Вс, 6 декабря» → «вс, 6 дек.»), instead of an ellipsis that cuts the part that matters. A hidden copy of the full text is measured
 *  against the line's width on every resize, so the full form comes back when there is room again. */
export function FitText({ long, short, render }: { long: string; short: string; render?: (text: string) => ComponentChildren }) {
  const box = useRef<HTMLSpanElement>(null), probe = useRef<HTMLSpanElement>(null), [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const b = box.current, p = probe.current; if (!b || !p || long === short) return;
    const check = () => setFits(p.offsetWidth <= b.clientWidth + 0.5); check();
    if (typeof ResizeObserver !== 'function') return; const ro = new ResizeObserver(check); ro.observe(b); return () => ro.disconnect();
  }, [long, short]);
  const text = fits || long === short ? long : short;
  return <span className="ah-fit" ref={box}>{render ? render(text) : text}<span className="ah-fit-probe" ref={probe} aria-hidden="true">{long}</span></span>;
}
