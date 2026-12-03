import { useMemo } from 'preact/hooks';
import type { Registry } from '../model/registry.ts';
import { rememberReads } from '../model/reads.ts';

/** `useMemo` over the registry that keeps its answer while the states it read are the same rows (model/reads.ts): a reading that does not
 *  look at the entity that changed answers with the very same object, so whatever is memoised on it is not worked out again either. */
export function useReads<R>(registry: Registry, deps: readonly unknown[], work: (reg: Registry) => R): R {
  const once = useMemo(() => rememberReads<R>(), []);
  return once(registry, deps, work);
}
