// The radiator head's sheet (owner's design, 27.12.2026): the heating card's house with the bedroom's head (SONOFF TRVZB) in each state the
// sheet must say truthfully. Open with #home?device=e%3Aclimate.bedroom_trv; `&photos=1` puts the head's photo into its slot (photo-fixture.mjs).
import { card as heating } from './heating.mjs';
const HEAD = 'climate.bedroom_trv', BATT = 'sensor.bedroom_trv_battery';
const STATES = {
  off: ['off', { current_temperature: 19.6, temperature: 4, hvac_action: 'idle' }], // the approved picture: off, the frost guard's 4°, the room at 19,6°
  idle: ['heat', { current_temperature: 20.8, temperature: 20, hvac_action: 'idle' }],
  heating: ['heat', { current_temperature: 19.7, temperature: 20.5, hvac_action: 'heating' }],
  auto: ['auto', { current_temperature: 20.1, temperature: 21, hvac_action: 'heating' }],
  autoidle: ['auto', { current_temperature: 21.4, temperature: 21, hvac_action: 'idle' }],
  min: ['heat', { current_temperature: 18.2, temperature: 4, hvac_action: 'idle' }],
  max: ['heat', { current_temperature: 23.9, temperature: 35, hvac_action: 'heating' }],
  noreading: ['heat', { current_temperature: null, temperature: 20, hvac_action: 'idle' }],
  offline: ['unavailable', {}],
  lowbatt: ['heat', { current_temperature: 20.2, temperature: 20, hvac_action: 'idle' }],
};
export const card = {
  ...heating, name: 'Термоголовка', scenarios: Object.fromEntries(Object.keys(STATES).map(k => [k, { head: k }])), darkScenarios: Object.keys(STATES), homeScenarios: [],
  build(base, scenario, now) {
    const out = heating.build(base, heating.scenarios.normal, now), S = out.snapshot.states, [state, attrs] = STATES[scenario.head];
    S[HEAD] = { ...S[HEAD], state, attributes: { ...S[HEAD].attributes, ...attrs } };
    if (scenario.head === 'lowbatt' && S[BATT]) S[BATT] = { ...S[BATT], state: '8' };
    return out;
  },
};
