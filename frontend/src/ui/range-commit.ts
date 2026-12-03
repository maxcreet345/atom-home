import { useRef } from 'preact/hooks';

/** One command per gesture for an `<input type=range>`. The browser's `change` comes once when a finger or the mouse lets go — that value goes
 * out at once. Arrow keys (and a TV remote) fire `change` on EVERY press: those wait until the keys rest, so five presses or a held key send one
 * command with the last value, not five commands of which a slow device answers only the first (audit 02.12.2026, EC-01: the car's charge limit). */
export function useRangeCommit(send: (v: number) => void, rest = 600) {
  const s = useRef({ timer: null as ReturnType<typeof setTimeout> | null, keyed: false, send });
  s.current.send = send;
  return {
    onKeyDown: (e: KeyboardEvent) => { if (/^(Arrow|Page|Home$|End$)/.test(e.key)) s.current.keyed = true; },
    onPointerDown: () => { s.current.keyed = false; },
    onChange: (e: Event) => {
      const v = Number((e.target as HTMLInputElement).value), st = s.current;
      if (st.timer) { clearTimeout(st.timer); st.timer = null; }
      if (!st.keyed) { st.send(v); return; }
      st.timer = setTimeout(() => { st.timer = null; st.send(v); }, rest);
    },
  };
}
