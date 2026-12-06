import type { HomeDevice, EntityRef } from '../model/discover.ts';
import type { CustomButton } from '../model/config.ts';
import type { Key } from '../i18n/index.ts';
import { AMBIENT_COLORS, nearestColor } from '../model/lights.ts';
import { stepCore } from '../model/heating-step.ts';

export type Risk = 'normal' | 'water' | 'security' | 'system' | 'custom';
export interface Action {
  id: string; label: Key | string; kind: 'button' | 'toggle' | 'number' | 'select';
  domain: string; service: string; entityId: string; data?: Record<string, unknown>; confirm: boolean; risk: Risk;
  /** number: range; select: options; toggle: service for the other state is derived. */
  min?: number; max?: number; step?: number; unit?: string; options?: string[]; current?: unknown;
  /** the confirmation's question in plain words («Включить отопление на 20°?»), instead of «Выполнить «…» для «…»?» (UX-07 of the audit of 17.11.2026) */
  /** the question of a load the house depends on, by its words' key («Выключить «{device}»? …»): asked only on the way OFF */ ask?: Key;
  /** the confirm button's word for an `ask` that is not a «Выключить» (a service switch: «Открыть сеть», «Без звука») */ askYes?: Key;
  question?: string; /** the confirm button's word when the question already names the action («Включить» under «Включить отопление на 22°?») */ yes?: string;
}
const num = (v: unknown, d: number) => typeof v === 'number' && Number.isFinite(v) ? v : d;
const list = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
/** A load the house itself depends on (audit 22.11.2026, C-1: the UPS socket, a mains input, the boiler's and the fridge's sockets went off with
 * one touch, and with the UPS gone the panel cannot switch it back). Told by the entity's id and the device's own name and model — the words an
 * installer gives such a thing. Returns the key of its question, or null. The Zigbee «router» switches and a socket's own settings are not it. */
export function vitalAsk(entityId: string, deviceWords: string): Key | null {
  const id = entityId.toLowerCase(), w = `${id} ${deviceWords}`.toLowerCase();
  if (/_(led|lock|child_lock|indicator|overcharge|cutoff|delay|protection|limit|in_use|detach|memory|buzzer)(_|$)/.test(id)) return null;
  if (/sonoff\s*spm|(^|[^a-z])spm([^a-z]|$)/.test(w)) return 'confirm.vital.mains';
  if (/(^|[^a-z])ups([^a-z]|$)|ибп/.test(w)) return 'confirm.vital.ups';
  // CL-08 (audit 02.12.2026): the boiler's own switches stop one thing each — the hot water, or the heating; only its socket stops both
  if (/boiler|котл|котёл|котел/.test(w)) return /_dhw(_|$)/.test(id) ? 'confirm.vital.boilerDhw' : /_(heating_enable|heat_relay)(_|$)/.test(id) ? 'confirm.vital.boilerHeat' : 'confirm.vital.boiler';
  if (/fridge|freezer|холодильн|морозил/.test(w)) return 'confirm.vital.fridge';
  if (/(plug|socket|розетк)/.test(w) && /(^|[^a-z])(nas|router|modem)([^a-z]|$)|роутер|модем|сервер/.test(w)) return 'confirm.vital.network';
  // DM2-02 (audit 06.12.2026): a smart speaker's socket asks from any road, as the speaker's own sheet does
  if (/(plug|socket|розетк)/.test(w) && /yandex|яндекс|станци|alice|алис/.test(w)) return 'speaker.plugAsk' as Key;
  if (/(plug|socket|розетк)/.test(w) && /(^|[^a-z])(pc|computer)(?![ _-]?room)([^a-z]|$)|(^|[^а-яё])пк([^а-яё]|$)|компьютер(а|у|ом)?([^а-яё]|$)/.test(w)) return 'confirm.vital.pc'; // a running computer loses its work (DM-01, 02.12.2026)
  return null;
}
/** AP-20 (owner, 03.12.2026): the washer's or the dryer's socket cut mid-cycle leaves the machine stopped with water or wet laundry inside — it
 * asks first while the machine draws power (above a standby's few watts), or when its draw is not known; standing idle it goes off at once. */
const LAUNDRY_IDLE_W = 15;
export function laundryAsk(entityId: string, deviceWords: string, metrics: readonly { deviceClass?: string | null; state: string; unit?: string | null; available?: boolean }[] = []): Key | null {
  const id = entityId.toLowerCase(), w = `${id} ${deviceWords}`.toLowerCase();
  if (/_(led|lock|child_lock|indicator|overcharge|cutoff|delay|protection|limit|in_use|detach|memory|buzzer)(_|$)/.test(id)) return null;
  if (!/washer|dryer|laundry|стирал|сушил|spălat|uscat/.test(w) || !/plug|socket|розетк|priză/.test(w)) return null; // the socket only: the machine's own switches (damp alert, wrinkle care) are its settings
  const pw = metrics.filter(m => m.deviceClass === 'power' && m.available !== false && Number.isFinite(Number(m.state))).map(m => Number(m.state) * (m.unit === 'kW' ? 1000 : 1));
  return pw.length && Math.max(...pw) < LAUNDRY_IDLE_W ? null : 'confirm.vital.laundry';
}
/** DM-01 of the audit of 02.12.2026: a switch that is the house's own machinery, not a device a person runs — opening the Zigbee network to any
 * device that asks (`permit_join`), the gas sensor's «без звука» and its siren, the Zigbee router boxes (SLZB, kept in USB mode, mr3-radio-roles).
 * The device search found them by their factory names and switched them with one touch, for a guest too. Such a switch is pressed by the
 * administrator only, and always after a question; for anyone else it has no switch at all (its sheet still shows its state).
 * Returns the question's key for the given direction (`on`: the switch is on now), or null when the switch is not one of them. */
export function serviceAsk(entityId: string, deviceWords: string, on: boolean): { ask: Key | null; yes: Key } | null {
  const id = entityId.toLowerCase(), w = `${id} ${deviceWords}`.toLowerCase(), gas = /(^|[^a-z])ga[sz]([^a-z]|$)|(^|[^а-яё])газ(?!он|ин)/.test(w);
  if (/permit_join/.test(id)) return { ask: on ? null : 'confirm.svc.permitJoin', yes: 'confirm.svc.permitJoinYes' };
  if (gas && /_(silence|mute)(_|$)/.test(id)) return { ask: on ? null : 'confirm.svc.gasSilence', yes: 'confirm.svc.gasSilenceYes' };
  if (gas && /_(alarm|siren)(_|$)/.test(id)) return { ask: on ? 'confirm.svc.gasSirenOff' : 'confirm.svc.gasSirenOn', yes: on ? 'ui.turnOff' : 'confirm.svc.sirenYes' };
  if (/slzb|smlight/.test(w)) return { ask: 'confirm.svc.zigbeeRouter', yes: 'confirm.svc.zigbeeRouterYes' };
  // DM2-01 (audit 06.12.2026): a device's own setting that HA lists as a plain switch (xiaomi_miot gives them no category): the socket's child lock,
  // «in use», delay, charging protection, power limit, a LED, the robot dock's mop washing and dust emptying — the installer's, not a guest's tap
  if (SETTING_SWITCH.test(id)) return { ask: 'confirm.svc.setting' as Key, yes: on ? 'ui.turnOff' : 'ui.turnOn' };
  return null;
}
const SETTING_SWITCH = /_(led|lock|child_lock|indicator|overcharge|cutoff|delay|protection|limit|in_use|detach|memory|buzzer)(_|$)|_dock_(mop|dust)|_(mop_washing|mop_drying|dust_emptying|auto_empty)(_|$)/;
/** Whether this screen belongs to the administrator (set by ui/app.tsx from HA's own user; true until told, as in the tests and the preview). */
let serviceRole = true;
export function setServiceRole(admin: boolean): void { serviceRole = admin; }
const supports = (e: EntityRef, bit: number) => (num(e.attributes.supported_features, 0) & bit) === bit;
/** F2 of the audit: a card's kind is the owner's choice (a switch may be shown as a light), the service domain is the entity's. */
const TOGGLE_DOMAINS = ['light', 'switch', 'fan', 'input_boolean', 'media_player', 'humidifier', 'siren', 'remote', 'cover'];
const domOf = (e: EntityRef) => e.domain || e.id.split('.')[0];
const tdom = (e: EntityRef) => TOGGLE_DOMAINS.includes(domOf(e)) ? domOf(e) : 'homeassistant';

/** Who may press what on this screen (model/access.ts, set by ui/access-gate.tsx; null — anything, as before). Like the house's zone
 * (runtime/zone.ts) it is one value for the whole panel: every list of controls below asks it, so a card of a building shown «только просмотр»
 * draws no switch, no slider and no button. */
let controlPolicy: ((entityId: string, kind?: string | null) => boolean) | null = null;
export function setControlPolicy(p: ((entityId: string, kind?: string | null) => boolean) | null): void { controlPolicy = p; }
/** Whether this entity may be commanded on this screen (`kind`: the card's kind when known — a socket is the `switch` domain). */
export const mayControl = (entityId: string, kind?: string | null): boolean => !controlPolicy || controlPolicy(entityId, kind);
/** A panel that draws its own controls (the alarm, the heating, the office climate, the robot, the timers) and stands for an entity this screen
 * may not command gets `is-readonly`: its buttons, switches and fields are not drawn (styles/atom.css), its readings stay. */
/** Counts the presses this screen refused for its role (the preview's QA reads it: a refusal means a control was drawn that should not be). */
export function noteRefused(): void { const g = globalThis as { __atomAccessRefused?: number }; g.__atomAccessRefused = (g.__atomAccessRefused ?? 0) + 1; }
export const readOnlyClass = (entityId: string | null | undefined, kind?: string | null): string => entityId && !mayControl(entityId, kind) ? 'is-readonly' : '';
/** White-listed actions for the device's primary entity: only standard HA services that match the entity's declared features. */
export function actionsFor(device: HomeDevice): Action[] {
  if (!mayControl(device.primary.id, device.kind)) return [];
  const e = device.primary, id = e.id, a = e.attributes, out: Action[] = [];
  const push = (x: Omit<Action, 'entityId' | 'confirm' | 'risk'> & { confirm?: boolean; risk?: Risk }) => out.push({ entityId: id, confirm: false, risk: 'normal', ...x });
  // DM-01: the house's machinery is told by its entity, not by the card's kind — a `permit_join` the owner shows as a light is still the machinery
  if (domOf(e) === 'switch' && device.kind !== 'switch' && device.kind !== 'socket') { const svc = serviceAsk(id, `${device.name} ${device.model ?? ''} ${device.manufacturer ?? ''}`, e.state === 'on');
    if (svc) { if (serviceRole) push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: 'switch', service: 'toggle', current: e.state === 'on', ...(svc.ask ? { confirm: true, risk: 'custom' as Risk, ask: svc.ask, askYes: svc.yes } : {}) }); return out; } }
  switch (device.kind) {
    case 'light': {
      push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: tdom(e), service: 'toggle', current: e.state === 'on' });
      const modes = domOf(e) === 'light' ? list(a.supported_color_modes) : [];
      if (modes.some(m => m !== 'onoff')) push({ id: 'brightness', label: 'action.brightness', kind: 'number', domain: 'light', service: 'turn_on', min: 1, max: 100, step: 1, unit: '%', current: typeof a.brightness === 'number' ? Math.round(a.brightness / 2.55) : null });
      const effects = domOf(e) === 'light' ? list(a.effect_list) : []; if (effects.length && supports(e, 4)) push({ id: 'effect', label: 'action.effect', kind: 'select', domain: 'light', service: 'turn_on', options: effects, current: a.effect ?? null });
      if (modes.some(m => ['rgb', 'rgbw', 'rgbww', 'hs', 'xy'].includes(m))) push({ id: 'color', label: 'light.color', kind: 'select', domain: 'light', service: 'turn_on', options: AMBIENT_COLORS.map(c => c.key), current: nearestColor(a.rgb_color) });
      if (modes.includes('color_temp')) push({ id: 'color_temp', label: 'action.color_temp', kind: 'number', domain: 'light', service: 'turn_on', min: num(a.min_color_temp_kelvin, 2000), max: num(a.max_color_temp_kelvin, 6500), step: 50, unit: 'K', current: a.color_temp_kelvin ?? null });
      break; }
    case 'switch': case 'socket': { const words = `${device.name} ${device.model ?? ''} ${device.manufacturer ?? ''}`, svc = serviceAsk(id, words, e.state === 'on');
      if (svc && !serviceRole) break; // DM-01: the house's machinery has no switch for a resident or a guest
      if (svc) { push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: tdom(e), service: 'toggle', current: e.state === 'on', ...(svc.ask ? { confirm: true, risk: 'custom' as Risk, ask: svc.ask, askYes: svc.yes } : {}) }); break; }
      const ask = e.state === 'on' ? vitalAsk(id, words) ?? laundryAsk(id, words, device.metrics) : null; // on the way off only: switching a load back on is never the danger
      push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: tdom(e), service: 'toggle', current: e.state === 'on', ...(ask ? { confirm: true, risk: 'custom' as Risk, ask } : {}) }); break; }
    case 'fan': push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: tdom(e), service: 'toggle', current: e.state === 'on' });
      // the device's own modes, as HA reports them (a purifier's Auto / Sleep / Favorite / Manual; PROMPT-CARD-CATALOG, 20.11.2026)
      if (device.key.startsWith('p:') && domOf(e) === 'fan' && list(a.preset_modes).length && supports(e, 8)) push({ id: 'preset', label: 'action.hvac_mode', kind: 'select', domain: 'fan', service: 'set_preset_mode', options: list(a.preset_modes), current: a.preset_mode ?? null });
      if (supports(e, 1)) push({ id: 'percentage', label: 'action.percentage', kind: 'number', domain: 'fan', service: 'set_percentage', min: 0, max: 100, step: num(a.percentage_step, 1), unit: '%', current: a.percentage ?? null }); break;
    case 'cover': if (supports(e, 1)) push({ id: 'open', label: 'action.open', kind: 'button', domain: 'cover', service: 'open_cover' }); if (supports(e, 2)) push({ id: 'close', label: 'action.close', kind: 'button', domain: 'cover', service: 'close_cover' }); if (supports(e, 8)) push({ id: 'stop', label: 'action.stop', kind: 'button', domain: 'cover', service: 'stop_cover' }); if (supports(e, 4)) push({ id: 'position', label: 'action.position', kind: 'number', domain: 'cover', service: 'set_cover_position', min: 0, max: 100, step: 1, unit: '%', current: a.current_position ?? null }); break;
    case 'lock': push({ id: 'lock', label: 'action.lock', kind: 'button', domain: 'lock', service: 'lock', confirm: true, risk: 'security' }); push({ id: 'unlock', label: 'action.unlock', kind: 'button', domain: 'lock', service: 'unlock', confirm: true, risk: 'security' }); break;
    // a valve that is already open is not offered «Открыть» (and its question «Вода пойдёт сразу»), a closed one no «Закрыть»; a valve on its way, or one that says nothing, keeps both
    case 'valve': if (e.state !== 'open') push({ id: 'open', label: 'action.open', kind: 'button', domain: 'valve', service: 'open_valve', confirm: true, risk: 'water' }); if (e.state !== 'closed') push({ id: 'close', label: 'action.close', kind: 'button', domain: 'valve', service: 'close_valve', risk: 'water' }); break;
    case 'vacuum': {
      if (supports(e, 8192) && e.state !== 'cleaning') push({ id: 'start', label: 'action.start', kind: 'button', domain: 'vacuum', service: 'start' });
      if (supports(e, 4) && e.state === 'cleaning') push({ id: 'pause', label: 'action.pause', kind: 'button', domain: 'vacuum', service: 'pause' });
      if (supports(e, 8) && (e.state === 'cleaning' || e.state === 'returning')) push({ id: 'stop', label: 'action.stop', kind: 'button', domain: 'vacuum', service: 'stop' });
      if (supports(e, 16)) push({ id: 'return', label: 'action.return', kind: 'button', domain: 'vacuum', service: 'return_to_base' });
      if (supports(e, 512)) push({ id: 'locate', label: 'action.locate', kind: 'button', domain: 'vacuum', service: 'locate' });
      const speeds = list(a.fan_speed_list); if (speeds.length && supports(e, 32)) push({ id: 'fan_speed', label: 'action.fan_speed', kind: 'select', domain: 'vacuum', service: 'set_fan_speed', options: speeds, current: a.fan_speed ?? null });
      break; }
    case 'media': {
      if (supports(e, 128) || supports(e, 256)) push({ id: 'toggle', label: 'action.toggle', kind: 'toggle', domain: 'media_player', service: 'toggle', current: !['off', 'standby', 'unavailable', 'unknown'].includes(e.state) });
      if (supports(e, 16384)) push({ id: 'play', label: e.state === 'playing' ? 'action.pause' : 'action.play', kind: 'button', domain: 'media_player', service: 'media_play_pause' });
      if (supports(e, 16)) push({ id: 'previous', label: 'action.previous', kind: 'button', domain: 'media_player', service: 'media_previous_track' });
      if (supports(e, 32)) push({ id: 'next', label: 'action.next', kind: 'button', domain: 'media_player', service: 'media_next_track' });
      if (supports(e, 4)) push({ id: 'volume', label: 'action.volume', kind: 'number', domain: 'media_player', service: 'volume_set', min: 0, max: 100, step: 1, unit: '%', current: typeof a.volume_level === 'number' ? Math.round(a.volume_level * 100) : null });
      if (supports(e, 8)) push({ id: 'mute', label: 'action.mute', kind: 'toggle', domain: 'media_player', service: 'volume_mute', current: a.is_volume_muted === true });
      const sources = list(a.source_list); if (sources.length && supports(e, 2048)) push({ id: 'source', label: 'action.source', kind: 'select', domain: 'media_player', service: 'select_source', options: sources, current: a.source ?? null });
      break; }
    case 'climate': {
      // CL-02 (audit 02.12.2026): the boiler's thermostat turned the whole house's heating off with one touch here, while the heating panel asks;
      // a radiator head, an air conditioner or the car's climate keep their one touch
      const boiler = vitalAsk(id, `${device.name} ${device.model ?? ''} ${device.manufacturer ?? ''}`)?.startsWith('confirm.vital.boiler') === true;
      const modes = list(a.hvac_modes); if (modes.length) push({ id: 'hvac_mode', label: 'action.hvac_mode', kind: 'select', domain: 'climate', service: 'set_hvac_mode', options: modes, current: e.state, ...(boiler ? { confirm: true, risk: 'custom' as Risk, ask: 'confirm.climate.mode' as Key, askYes: 'confirm.climate.modeYes' as Key } : {}) });
      if (supports(e, 1)) push({ id: 'temperature', label: 'action.temperature', kind: 'number', domain: 'climate', service: 'set_temperature', min: num(a.min_temp, 5), max: num(a.max_temp, 35), step: num(a.target_temp_step, 0.5), unit: '°C', current: a.temperature ?? null });
      // CL-06 (audit 06.12.2026): the boiler thermostat's presets («Программа», «Вручную») change whether it heats the house, as its modes do: the same question
      const presets = list(a.preset_modes); if (presets.length && supports(e, 16)) push({ id: 'preset', label: 'action.preset', kind: 'select', domain: 'climate', service: 'set_preset_mode', options: presets, current: a.preset_mode ?? null, ...(boiler ? { confirm: true, risk: 'custom' as Risk, ask: 'confirm.climate.mode' as Key, askYes: 'confirm.climate.modeYes' as Key } : {}) });
      const fans = list(a.fan_modes); if (fans.length && supports(e, 8)) push({ id: 'fan_mode', label: 'action.fan_mode', kind: 'select', domain: 'climate', service: 'set_fan_mode', options: fans, current: a.fan_mode ?? null });
      const swings = list(a.swing_modes); if (swings.length && supports(e, 32)) push({ id: 'swing_mode', label: 'action.swing_mode', kind: 'select', domain: 'climate', service: 'set_swing_mode', options: swings, current: a.swing_mode ?? null });
      break; }
    case 'alarm_panel': if (supports(e, 2)) push({ id: 'arm_away', label: 'action.arm_away', kind: 'button', domain: 'alarm_control_panel', service: 'alarm_arm_away', confirm: true, risk: 'security' }); if (supports(e, 1)) push({ id: 'arm_home', label: 'action.arm_home', kind: 'button', domain: 'alarm_control_panel', service: 'alarm_arm_home', confirm: true, risk: 'security' }); push({ id: 'disarm', label: 'action.disarm', kind: 'button', domain: 'alarm_control_panel', service: 'alarm_disarm', confirm: true, risk: 'security' }); break;
    default: break;
  }
  return out;
}
/** Service data for an action with a user-provided value; the entity is always the device's primary entity. */
export function serviceCall(action: Action, value?: unknown): { domain: string; service: string; data: Record<string, unknown> } {
  // a button of the owner's without a target sends its own data only: `entity_id: ""` makes HA refuse services that take none (notify.*)
  const data: Record<string, unknown> = { ...(action.entityId ? { entity_id: action.entityId } : {}), ...(action.data ?? {}) };
  switch (action.id) {
    case 'brightness': data.brightness_pct = value; break;
    case 'color_temp': data.color_temp_kelvin = value; break;
    case 'color': data.rgb_color = Array.isArray(value) ? value : AMBIENT_COLORS.find(c => c.key === value)?.rgb ?? value; break;
    case 'percentage': data.percentage = value; break;
    case 'position': data.position = value; break;
    case 'volume': data.volume_level = typeof value === 'number' ? value / 100 : value; break;
    case 'mute': data.is_volume_muted = value; break;
    case 'fan_speed': data.fan_speed = value; break;
    case 'source': data.source = value; break;
    case 'hvac_mode': data.hvac_mode = value; break;
    case 'temperature': data.temperature = value; break;
    case 'preset': data.preset_mode = value; break;
    case 'effect': data.effect = value; break;
    case 'fan_mode': data.fan_mode = value; break;
    case 'swing_mode': data.swing_mode = value; break;
    case 'value': data.value = value; break;
    case 'option': data.option = value; break;
    default: break;
  }
  // A switch says where it wants to end up (on / off), never «the other way»: a second tap that lands before the new state has arrived
  // then repeats the same command instead of turning the lamp back. Covers have no on/off: open / close.
  if (action.service === 'toggle' && typeof value === 'boolean') return action.domain === 'cover' ? { domain: 'cover', service: value ? 'open_cover' : 'close_cover', data } : { domain: action.domain, service: value ? 'turn_on' : 'turn_off', data };
  return { domain: action.domain, service: action.service, data };
}
/** The services that always ask, whatever an owner's button says (CODEX-001; docs/UX-GUIDE.md «ошибка дороже»): water that would start to flow,
 * a lock, the alarm system. The same things a device's own sheet asks about (`actionsFor`: lock, valve open, every alarm-panel action), aimed by
 * domain or through `homeassistant.*` at such an entity. Closing the water is the safe way and is not on the list. `null` — the owner's flag decides. */
export function mandatoryRisk(service: string, target: Record<string, unknown> = {}): Exclude<Risk, 'normal' | 'custom'> | null {
  const [domain, verb] = service.split('.'), raw = target.entity_id;
  const ids = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).filter((x): x is string => typeof x === 'string').map(x => x.trim());
  const aims = (d: string) => ids.some(x => x.startsWith(d + '.'));
  const opens = ['open_valve', 'set_valve_position', 'toggle', 'turn_on'];
  if ((domain === 'valve' && verb !== 'close_valve' && verb !== 'stop_valve') || (domain === 'homeassistant' && aims('valve') && opens.includes(verb))) return 'water';
  if (domain === 'lock' || domain === 'alarm_control_panel' || domain === 'alarmo') return 'security';
  if (domain === 'homeassistant' && (aims('lock') || aims('alarm_control_panel')) && verb !== 'update_entity') return 'security';
  // SET-06 (audit 02.12.2026): restarting or stopping Home Assistant, or rebooting / switching off its server, stops the whole house at once
  if (systemStop(service)) return 'system';
  return null;
}
/** The services that stop the house's brain: HA itself, or the machine it runs on (SET-06). */
export const systemStop = (service: string) => /^homeassistant\.(restart|stop)$|^hassio\.host_(reboot|shutdown)$/.test(service);
/** What an owner's button does, in a few words for its tile («9 ламп», «Весь дом», «Пылесос»); null when the panel cannot tell (the tile then says «Сценарий»). */
export function buttonDoes(b: CustomButton, t: (k: string, p?: Record<string, string | number>) => string): string | null {
  const [domain, verb] = b.service.split('.'), raw = { ...(b.target ?? {}), ...(b.data ?? {}) }.entity_id as unknown;
  const ids = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).filter((x): x is string => typeof x === 'string').map(x => x.trim()).filter(Boolean);
  if (domain === 'vacuum') return starts(domain, verb) ? t('scene.does.wholeHome') : t('art.vacuum');
  if (systemStop(b.service)) return t(verb === 'restart' || verb === 'host_reboot' ? 'scene.does.restart' : 'scene.does.stop'); // SET-06: not «Сценарий»
  // lamps: light.*, and the light's own relay (switch.*) on a button the owner drew as a light
  const lamps = ids.filter(x => x.startsWith('light.') || (b.icon === 'light' && x.startsWith('switch.'))).length;
  if (lamps && lamps === ids.length) return lamps === 1 ? t('kind.light') : t('scene.does.lamps', { n: lamps });
  if (ids.length > 1) return t('scene.does.devices', { n: ids.length });
  return null;
}
/** Starting a robot vacuum always asks first, whatever the button's own flag says (critique 19.11.2026; docs/UX-GUIDE.md: «запущенная уборка
 * в 3 ночи» is a costly mistake): the robot leaves at once. Sending it home or pausing stays one tap. */
export const starts = (domain: string, service: string) => domain === 'vacuum' && (service === 'start' || service === 'clean_spot');
/** Owner-defined buttons: any HA service, shown with their own confirm flag; the panel never invents data. The flag can ADD a question, never take
 * away one the house always asks (`mandatoryRisk`, CODEX-001): opening the water during a leak names the leak, as everywhere (ui/shell-logic.ts). */
export function customAction(b: CustomButton): Action {
  const [domain, service] = b.service.split('.');
  // «Switch everything off» asks first, whatever the button's own flag says (the owner's rule for dangerous actions, docs/UX-GUIDE.md):
  // a turn_off aimed at several things, or at all of a kind, an area or a floor.
  const target = { ...(b.target ?? {}), ...(b.data ?? {}) } as Record<string, unknown>, ids = target.entity_id;
  const many = (Array.isArray(ids) && ids.length > 1) || ids === 'all' || (typeof ids === 'string' && ids.includes(',')) || 'area_id' in target || 'floor_id' in target || 'label_id' in target || 'device_id' in target && Array.isArray(target.device_id) && target.device_id.length > 1;
  const must = mandatoryRisk(b.service, target);
  return { id: `custom:${b.id}`, label: b.label, kind: 'button', domain, service, entityId: typeof b.target?.entity_id === 'string' ? b.target.entity_id : '', data: { ...(b.target ?? {}), ...(b.data ?? {}) }, confirm: b.confirm || !!must || (service === 'turn_off' && many) || starts(domain, service), risk: must ?? 'custom' };
}

/** Actions for a secondary entity of the device (settings: switch / number / select / button and their input_* twins). Read-only domains yield nothing. */
export function entityActions(e: EntityRef): Action[] {
  if (!mayControl(e.id, e.kind)) return [];
  const a = e.attributes, id = e.id;
  switch (e.domain) {
    case 'switch': case 'input_boolean': { const svc = e.domain === 'switch' ? serviceAsk(id, e.name, e.state === 'on') : null; // DM-01: a device's own machinery switch asks in its own words, and is the administrator's only
      if (svc && !serviceRole) return [];
      return [{ id: 'toggle', label: e.name, kind: 'toggle', domain: e.domain, service: 'toggle', entityId: id, confirm: !!svc?.ask, risk: svc?.ask ? 'custom' : 'normal', current: e.state === 'on', ...(svc?.ask ? { ask: svc.ask, askYes: svc.yes } : {}) }]; }
    case 'number': case 'input_number': return [{ id: 'value', label: e.name, kind: 'number', domain: e.domain, service: 'set_value', entityId: id, confirm: false, risk: 'normal', min: num(a.min, 0), max: num(a.max, 100), step: num(a.step, 1), unit: typeof a.unit_of_measurement === 'string' ? a.unit_of_measurement : undefined, current: Number.isFinite(Number(e.state)) ? Number(e.state) : null }];
    case 'select': case 'input_select': { const options = list(a.options); return options.length ? [{ id: 'option', label: e.name, kind: 'select', domain: e.domain, service: 'select_option', entityId: id, confirm: false, risk: 'normal', options, current: options.includes(e.state) ? e.state : null }] : []; }
    // a light that is a device's setting (a dryer's drum light, an indicator): switched like a setting switch (review 03.12.2026)
    case 'light': return [{ id: 'toggle', label: e.name, kind: 'toggle', domain: 'light', service: 'toggle', entityId: id, confirm: false, risk: 'normal', current: e.state === 'on' }];
    case 'button': case 'input_button': return [{ id: 'press', label: e.name, kind: 'button', domain: e.domain, service: 'press', entityId: id, confirm: false, risk: 'normal' }];
    default: return [];
  }
}
/** One step of a number (a target temperature), kept inside what the device accepts: a radiator at its 4° does not get 3,5°. At the limit
 * the answer is the value it already has — nothing to send. */
export const stepTarget = (action: Pick<Action, 'min' | 'max' | 'step'>, from: number, dir: 1 | -1) => { const v = Math.round((from + dir * (action.step ?? 0.5)) * 10) / 10; return Math.min(action.max ?? v, Math.max(action.min ?? v, v)); };
/** The − / + of a plain thermostat (its tile on Home and in «Климат», the hero of its sheet) as plain logic: quick taps add up. Each tap moves a
 * draft of the target that is shown at once; ONE command with the last value goes out after the pause (`stepCore`, the heating card's
 * accumulator). The draft is dropped when the house shows that value, when it shows another one after the command was accepted (the device
 * overruled it), or when the command is refused; leaving the screen sends what is waiting. */
export interface TargetDraft {
  /** A tap: `v` is the new target, `send` resolves true when the house accepted it (the runner's answer), `current` is the target the house holds. */
  push(v: number, send: (v: number) => Promise<boolean>, current: number | null): void;
  /** the house reports a target (also the same one again) */ seen(current: number | null): void;
  /** leaving: the waiting tap is sent now */ flush(): void;
}
export function targetDraft(show: (v: number | null) => void, pause = 700, giveUp = 20000, clock?: Parameters<typeof stepCore>[3], /** CL-02 (audit 06.12.2026): the house accepted `v` and never showed it */ missed?: (v: number) => void): TargetDraft {
  let local: number | null = null, accepted: number | null = null;
  const put = (v: number | null) => { local = v; show(v); }, core = stepCore(put, pause, giveUp, clock);
  return {
    push(v, send, current) { core.push(v, { send: x => send(x).then(ok => { if (!ok) throw new Error('refused'); }), ok: () => { accepted = v; }, fail: e => { accepted = null; if (e instanceof Error && e.name === 'CommandError' && (e as { code?: string }).code === 'noEffect') missed?.(v); } }, current); },
    seen(current) { core.settled(); if (local !== null && (current === local || accepted === local)) { accepted = null; put(null); } },
    flush() { core.flush(); },
  };
}
