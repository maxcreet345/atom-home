import type { Registry } from './registry.ts';
import type { HouseConfig } from './config.ts';
import { SENSOR_KINDS } from './kinds.ts';
import { kindOf, type ThingKind } from './room.ts';
/** A product photo of an appliance (docs/CONFIGURATOR.md, «Фото приборов»). One slot per device in the house's config — `devices[<key>].photo`,
 * the slot «Настройка» fills with its photo upload — read by every card that draws the appliance: its tile, its sheet, a module's own card.
 * The picture itself lives in the house (Home Assistant's Atom Home photo store); no manufacturer's image is bundled with the panel. */
/** The key of an entity's appliance in `config.devices`: its HA device, or the entity itself when it has none. */
export function photoKey(reg: Registry, entityId: string): string { const e = reg.entities.find(x => x.entity_id === entityId); return e?.device_id ? `d:${e.device_id}` : `e:${entityId}`; }
/** One photo for every device of a model (owner, 27.12.2026: five SONOFF TRVZB heads, one picture): the slot `devices['model:<maker>:<code>'].photo`,
 * the same kind of slot and the same photo store as a device's own. Only a card that asks for it by model reads it (the radiator head's sheet):
 * tiles, rooms and lists ask by entity alone and keep what they showed. */
const slug = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().replace(/[^a-z0-9.\-]+/g, '-').replace(/^-+|-+$/g, '');
export const modelPhotoKey = (manufacturer: string | null | undefined, modelId: string | null | undefined): string | null => { const m = slug(manufacturer), c = slug(modelId); return m && c ? `model:${m}:${c}` : null; };
/** entity id → the photo of its appliance, or null. A device split into several cards (`d:<id>:<kind>`) shares one photo.
 * `byModel`: when the appliance has no photo of its own, the photo of its model (see `modelPhotoKey`). */
export function photoIndex(reg: Registry, config: HouseConfig): (entityId?: string | null, byModel?: boolean) => string | null {
  const byDevice = new Map<string, string>(), byEntity = new Map<string, string>();
  const byModelKey = new Map<string, string>();
  for (const [key, o] of Object.entries(config.devices)) { if (!o.photo) continue; if (key.startsWith('model:')) { byModelKey.set(key, o.photo); continue; } if (key.startsWith('d:')) { const id = key.slice(2).split(':')[0]; if (!byDevice.has(id) || key === `d:${id}`) byDevice.set(id, o.photo); } else if (key.startsWith('e:')) byEntity.set(key.slice(2), o.photo); }
  if (!byDevice.size && !byEntity.size && !byModelKey.size) return () => null;
  const deviceOf = new Map<string, string>(); for (const e of reg.entities) if (e.device_id && byDevice.has(e.device_id)) deviceOf.set(e.entity_id, e.device_id);
  const modelOf = new Map<string, string>(); // entity → its model's photo, only for the models that have one
  if (byModelKey.size) { const ofDevice = new Map<string, string>(); for (const d of reg.devices) { const k = modelPhotoKey(d.manufacturer, d.model_id ?? d.model), p = k ? byModelKey.get(k) : undefined; if (p) ofDevice.set(d.id, p); } for (const e of reg.entities) { const p = e.device_id ? ofDevice.get(e.device_id) : undefined; if (p) modelOf.set(e.entity_id, p); } }
  return (id, byModel) => !id ? null : byEntity.get(id) ?? byDevice.get(deviceOf.get(id) ?? '') ?? (byModel ? modelOf.get(id) ?? null : null);
}

/* The owner's rule (11.11.2026): a product photo is for an APPLIANCE — a thing with functions of its own that has its own card: the robot vacuum,
 * the kettle, the pet fountain, cameras and the doorbell, a purifier, a humidifier, an air fryer, a TV, a speaker, a lamp, a boiler.
 * Sensors (leak, humidity, motion, window, gas…), relays and plugs are auxiliary: they keep their pictograms, a photo set on them is not drawn
 * and «Настройка» does not offer one. A plain switch is the appliance itself only when the appliance's own integration exposes it (an air fryer's,
 * a pet fountain's pump, a kettle's power — the room model knows them by name and model); a relay or a plug that feeds a fridge, a washer, the
 * boiler or a vent stays a relay. The pet feeder is the exception the owner asked for: it keeps its drawn cat (KEEPS_DRAWING). */
const AUX_KINDS: ReadonlySet<string> = new Set([...SENSOR_KINDS, 'switch', 'socket', 'valve', 'alarm_panel']);
const AUX_THINGS: ReadonlySet<ThingKind> = new Set<ThingKind>(['socket', 'valve', 'other']);
const SELF_SWITCHED: ReadonlySet<ThingKind> = new Set<ThingKind>(['kettle', 'fountain', 'airfryer', 'purifier', 'humidifier']);
/** The owner (11.11.2026): the pet feeder keeps its drawn cat everywhere, whatever photo is configured. */
const KEEPS_DRAWING: ReadonlySet<ThingKind> = new Set<ThingKind>(['feeder']);
/** A room's thing (model/room.ts) that may show its photo; `main` is its main entity (a thing run by a plain switch is a relay unless SELF_SWITCHED). */
export const thingTakesPhoto = (kind: ThingKind, main?: string | null): boolean => !AUX_THINGS.has(kind) && !KEEPS_DRAWING.has(kind) && (!main?.startsWith('switch.') || SELF_SWITCHED.has(kind));
/** A plug or a relay says so itself (its model or its name), even when the name also says what it feeds («Розетка … (очиститель воздуха)»). */
const PLUG_OR_RELAY = /розетк|priz[aă]|\bplug\b|\.plug\.|реле|\breleu\b|\brelay\b|MINI-?D|smart switch|выключател|întrerup/i;
/** A device that may show its photo: an appliance, not a sensor, a relay or a plug. */
export function takesPhoto(d: { kind: string; name: string; model?: string | null; primary: { id: string }; controls?: Array<{ id: string }> }): boolean {
  const thing = kindOf(d.name, [d.primary.id, ...(d.controls ?? []).map(c => c.id)], d.model ?? '');
  if (KEEPS_DRAWING.has(thing)) return false;
  if (!AUX_KINDS.has(d.kind)) return true;
  if (d.kind !== 'switch' && d.kind !== 'socket') return false;
  if (PLUG_OR_RELAY.test(`${d.model ?? ''} ${d.name}`)) return false; // a plug feeding the purifier is not the purifier (audit 22.12.2026)
  return SELF_SWITCHED.has(thing);
}
