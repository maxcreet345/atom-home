// Changes the qa scripts lay over a house snapshot before they mount it, for a precondition the snapshot lacks (the house's data is not
// edited on disk: private/fixtures stays as it was captured or rebuilt). Each one is generic and says what it stands for; a script that uses
// one keeps its own check that the precondition holds, so a snapshot that already has it, or a panel that ignores it, is still seen.
// `fx` is a registry snapshot ({ areas, devices, entities, states: { [entity_id]: { state, attributes, … } } }), `cfg` the panel's settings.

/** A house without the heating automation's helpers (HEATING.md): Home shows its first thermostat as a tile and «Климат» a tile per
 * thermostat, as on any house the heating card does not read. The heating card itself is checked by qa-heating on the whole snapshot. */
export function withoutHeatingAutomation(fx) {
  for (const id of ['input_select.heating_mode']) { delete fx.states[id]; fx.entities = fx.entities.filter(e => e.entity_id !== id); }
  return fx;
}
/** A thermostat that has never reported its room's temperature (a head just paired, a thermostat without a probe). */
export function withoutReading(fx, id) { const s = fx.states[id]; if (s) { s.attributes = { ...s.attributes }; delete s.attributes.current_temperature; } return fx; }
/** A thermostat set to its lowest target, and one switched off above its lowest target. */
export function atItsMinimum(fx, id) { const s = fx.states[id]; if (s) s.attributes = { ...s.attributes, temperature: s.attributes.min_temp ?? 5 }; return fx; }
export function switchedOff(fx, id) { const s = fx.states[id]; if (s) { s.state = 'off'; s.attributes = { ...s.attributes, hvac_action: 'off' }; } return fx; }
/** The light ids of the snapshot that belong to a room's lamp (not an indicator LED of a plug or a station). */
export const roomLights = fx => Object.keys(fx.states).filter(id => id.startsWith('light.') && !/indicator|_ring$|router|drum_light/.test(id));
/** The owner's own buttons of Home (settings → buttons; a button asks first unless its `confirm` is false): «Свет выкл.» switches every room lamp off in one command. The live house has none
 * since 21.11, the older settings had it; the scene tile's behaviour (asks first, «Отправка…», «Готово») needs one to be seen. */
export function ownerButtons(cfg, fx) {
  cfg.buttons = [...(cfg.buttons ?? []).filter(b => b.id !== 'qa_lights_off'), { id: 'qa_lights_off', label: 'Свет выкл.', icon: 'light', service: 'homeassistant.turn_off', target: { entity_id: roomLights(fx) }, confirm: false /* «switch everything off» asks whatever this flag says */ }];
  return cfg;
}
/** A device that has dropped off the network (HA reports `unavailable`). */
export function unavailable(fx, id) { const s = fx.states[id]; if (s) s.state = 'unavailable'; return fx; }
/** A device that answers again (the snapshot caught it off the network). */
export function online(fx, id, state = 'idle') { const s = fx.states[id]; if (s) s.state = state; return fx; }
/** A house with one camera (the C700 through go2rtc, online, its lens open): Home shows that camera's own tile, not the «Камеры» card. */
export function oneCamera(fx, cfg, keep = 'camera.entrance_camera') {
  const gone = id => id.startsWith('camera.') && id !== keep;
  for (const id of Object.keys(fx.states)) if (gone(id)) delete fx.states[id];
  fx.entities = fx.entities.filter(e => !gone(e.entity_id)); online(fx, keep); online(fx, 'switch.entrance_camera_power', 'on');
  if (cfg?.modules) { const { doorbell, ...rest } = cfg.modules; cfg.modules = rest; }
  return fx;
}
/** The overlays a standing preview server (preview-server.mjs) lays on the house when it is started with PREVIEW_OVERLAYS=<names, comma-separated>. */
export function applyOverlays(names, fx, cfg) {
  for (const n of names) {
    if (n === 'thermostats') { withoutHeatingAutomation(fx); withoutReading(fx, 'climate.living_trv'); switchedOff(fx, 'climate.office_trv'); atItsMinimum(fx, 'climate.kids_trv'); }
    else if (n === 'buttons') { ownerButtons(cfg, fx); /* and one that sends at once (a lamp on): the scene's wait is seen on it */ cfg.buttons = [...cfg.buttons.filter(b => b.id !== 'qa_hall_on'), { id: 'qa_hall_on', label: 'Свет в прихожей', icon: 'light', service: 'light.turn_on', target: { entity_id: roomLights(fx).find(id => /hall/.test(id)) ?? roomLights(fx)[0] }, confirm: false }]; }
    else if (n === 'one-camera') oneCamera(fx, cfg);
    else throw new Error(`unknown overlay: ${n}`);
  }
  return { fx, cfg };
}
