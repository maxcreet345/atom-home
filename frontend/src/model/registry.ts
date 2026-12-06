/** Read-only mirror of the Home Assistant registries and states that the panel needs. No tokens, no credentials. */
export interface FloorRow { floor_id: string; name: string; level?: number | null }
export interface AreaRow { area_id: string; name: string; floor_id?: string | null; icon?: string | null; picture?: string | null; temperature_entity_id?: string | null; humidity_entity_id?: string | null; labels?: string[] }
export interface DeviceRow { id: string; name: string | null; model?: string | null; /** HA's own model code where `model` is a marketing name or empty (Samsung TV: model null, model_id QE50Q60TAUXUA) */ model_id?: string | null; manufacturer?: string | null; area_id: string | null; entry_type?: string | null; disabled_by?: string | null; via_device_id?: string | null; labels?: string[] }
export interface EntityRow {
  entity_id: string; device_id: string | null; area_id: string | null; name: string | null; original_name: string | null; platform: string;
  entity_category: 'config' | 'diagnostic' | null; disabled_by: string | null; hidden_by: string | null; icon?: string | null; original_icon?: string | null;
  device_class?: string | null; unit?: string | null; has_entity_name?: boolean; labels?: string[];
  /** the integration's own key for the entity (HA translation_key): finds a robot's parts whatever they are named */ translation_key?: string | null;
  /** a vacuum's rooms as HA links them to areas (entity settings → «Комнаты», HA 2026.11 clean_area) */ vacuum?: { areas: Record<string, string[]>; segments: Array<{ id: string; name: string }> } | null;
}
export interface StateRow { state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }
export interface Registry { /** HA's floors (a building of several, Atom + Okapi 09.11.2026); absent where not read */ floors?: FloorRow[]; areas: AreaRow[]; devices: DeviceRow[]; entities: EntityRow[]; states: Record<string, StateRow>; services?: Record<string, string[]> }

/** SYS6-16: the house's actions by domain, whatever shape they come in — the panel's own `{domain: string[]}` or Home Assistant's `hass.services`
 * (`{domain: {service: {…}}}`, what the live panel and a raw snapshot hold). Anything else gives nothing, never a broken page. */
export function serviceNames(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [d, v] of Object.entries(raw as Record<string, unknown>)) { const list = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : v && typeof v === 'object' ? Object.keys(v) : []; if (list.length) out[d] = list; }
  return out;
}
export const domainOf = (entityId: string) => entityId.slice(0, entityId.indexOf('.'));
export const isNumeric = (state: string) => state.trim() !== '' && Number.isFinite(Number(state));
export const unavailable = (state: string | undefined) => state === undefined || state === 'unavailable' || state === 'unknown';
