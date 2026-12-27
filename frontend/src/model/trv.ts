/** The radiator head's card (owner's design, 27.12.2026): which devices get it and the arithmetic of its dial. Pure, tested under Node. */
export interface HeadLike { kind: string; name: string; model?: string | null; modelId?: string | null; manufacturer?: string | null; haName?: string | null; primary: { id: string; domain: string } }
const HEAD_MODEL = /\bTRV[A-Z0-9-]*\b|thermostatic radiator valve|radiator thermostat/i, HEAD_NAME = /термоголов|cap(ul)? termostat|robinet termostat|radiator valve/i;
/** A thermostatic radiator valve: a climate entity whose device says so by its model code («TRVZB»), its model name or its own name.
 * The boiler's wall thermostat, an air conditioner and the car's climate are not heads and keep the general sheet. */
export function isRadiatorHead(d: HeadLike): boolean {
  if (d.kind !== 'climate' || d.primary.domain !== 'climate') return false;
  return HEAD_MODEL.test(`${d.modelId ?? ''} ${d.model ?? ''}`) || HEAD_NAME.test(`${d.name} ${d.haName ?? ''}`) || /_trv(_\d+)?$/.test(d.primary.id);
}
/** The dial's sweep in degrees, symmetric about the top; open at the bottom. */
export const DIAL_SWEEP = 232;
/** Where a temperature stands on the device's own range, 0…1; null when either is not known (nothing is drawn then). */
export function dialFraction(value: number | null | undefined, min: unknown, max: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || typeof min !== 'number' || typeof max !== 'number' || !(max > min)) return null;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}
/** What the card's colours say. `heating` only when the head reports that it heats now (`hvac_action`), never by the chosen mode alone. */
export type HeadTone = 'offline' | 'off' | 'idle' | 'heating';
export function headTone(p: { available: boolean; state: string; attributes: Record<string, unknown> }): HeadTone {
  if (!p.available) return 'offline';
  if (p.attributes.hvac_action === 'heating' && p.state !== 'off') return 'heating';
  return p.state === 'off' ? 'off' : 'idle';
}
