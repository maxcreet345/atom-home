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
/** The owner's own buttons of Home (settings → buttons): «Свет выкл.» switches every room lamp off in one command. The live house has none
 * since 21.11, the older settings had it; the scene tile's behaviour (asks first, «Отправка…», «Готово») needs one to be seen. */
export function ownerButtons(cfg, fx) {
  cfg.buttons = [...(cfg.buttons ?? []).filter(b => b.id !== 'qa_lights_off'), { id: 'qa_lights_off', label: 'Свет выкл.', icon: 'light', service: 'homeassistant.turn_off', target: { entity_id: roomLights(fx) } }];
  return cfg;
}
/** A device that has dropped off the network (HA reports `unavailable`). */
export function unavailable(fx, id) { const s = fx.states[id]; if (s) s.state = 'unavailable'; return fx; }
/** A device that answers again (the snapshot caught it off the network). */
export function online(fx, id, state = 'idle') { const s = fx.states[id]; if (s) s.state = state; return fx; }
