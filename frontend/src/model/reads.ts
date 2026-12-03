import type { Registry, StateRow } from './registry.ts';

/** A reading of the house that is worked out again only when what it read has changed (SYS-10 of the audit of 02.12.2026: every state
 *  change of Home Assistant made a new registry object, and every reading keyed on it was worked out anew, 25 ms of every change on the wall
 *  tablet, though the change was a signal strength no card shows).
 *
 *  `const readOnce = rememberReads<T>()` once per place; then `readOnce(registry, deps, reg => work(reg))` on every draw. The work sees the
 *  registry with its states watched: the answer is kept while
 *   - the registry's other parts (entities, devices, areas…) are the very same objects,
 *   - `deps` are the same values (===),
 *   - every state the work read is the very same row, and the work, if it listed the states, would list the same ids.
 *  Anything else, and it is worked out again. The work must be a function of the registry and the deps only, and its answer must not keep the
 *  registry to read later (it would read the states of the draw it was made in). */
export function rememberReads<R>(): (reg: Registry, deps: readonly unknown[], work: (reg: Registry) => R) => R {
  let last: { reg: Registry; deps: readonly unknown[]; value: R; read: Map<string, StateRow | undefined>; listed: string[] | null } | null = null;
  return (reg, deps, work) => {
    if (last && sameParts(last.reg, reg) && sameDeps(last.deps, deps) && (last.reg.states === reg.states || sameReads(last.read, last.listed, reg.states))) { last.reg = reg; return last.value; }
    const read = new Map<string, StateRow | undefined>(), seen = { listed: null as string[] | null, on: true };
    const note = (t: Record<string, StateRow>, k: string | symbol) => { if (seen.on && typeof k === 'string' && !read.has(k)) read.set(k, Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined); };
    const states = new Proxy(reg.states, {
      get(t, k) { note(t, k); return Reflect.get(t, k); },
      has(t, k) { note(t, k); return Reflect.has(t, k); },
      // listing the states (Object.keys, entries, for…in) is noted as the list of ids, not as a read of each: the value of a state is read by `get`
      ownKeys(t) { const keys = Reflect.ownKeys(t); if (seen.on) seen.listed = keys.filter((k): k is string => typeof k === 'string'); return keys; },
    });
    let value: R;
    try { value = work({ ...reg, states }); } finally { seen.on = false; }
    last = { reg, deps: [...deps], value, read, listed: seen.listed };
    return value;
  };
}
/** The registry's parts other than the states are the same objects (the panel keeps them while only states change). */
function sameParts(a: Registry, b: Registry): boolean {
  if (a === b) return true;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (k !== 'states' && (a as unknown as Record<string, unknown>)[k] !== (b as unknown as Record<string, unknown>)[k]) return false;
  return true;
}
const sameDeps = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
function sameReads(read: Map<string, StateRow | undefined>, listed: string[] | null, states: Record<string, StateRow>): boolean {
  for (const [id, row] of read) { const now = Object.prototype.hasOwnProperty.call(states, id) ? states[id] : undefined; if (now !== row) return false; }
  if (listed) { let n = 0; for (const k in states) { if (!Object.prototype.hasOwnProperty.call(states, k)) continue; if (listed[n] !== k) return false; n++; } if (n !== listed.length) return false; }
  return true;
}
/** The registry without some entities' states (a car's doors are not the house's): a view over the same rows, so what a reading of it reads
 *  is still watched by `rememberReads`, and nothing is copied on a state change. */
export function withoutStates(reg: Registry, ids: ReadonlySet<string>): Registry {
  if (!ids.size) return reg;
  // a frozen states object (a host may hand one) cannot be hidden from by a proxy: a copy without them, read whole
  if (!Object.isExtensible(reg.states)) return { ...reg, states: Object.fromEntries(Object.keys(reg.states).filter(k => !ids.has(k)).map(k => [k, reg.states[k]])) };
  const hidden = (k: string | symbol) => typeof k === 'string' && ids.has(k);
  const states = new Proxy(reg.states, {
    get: (t, k) => hidden(k) ? undefined : Reflect.get(t, k),
    has: (t, k) => !hidden(k) && Reflect.has(t, k),
    ownKeys: t => Reflect.ownKeys(t).filter(k => !hidden(k)),
    getOwnPropertyDescriptor: (t, k) => hidden(k) ? undefined : Reflect.getOwnPropertyDescriptor(t, k),
  });
  return { ...reg, states };
}
