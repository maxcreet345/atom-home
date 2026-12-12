// The meters on top of «Энергия» (12.12.2026) for the preview: the kitchen gas meter and the two electricity meters, with the statistics of
// each made from the SPM's own (apartment 8's meter = its channel + the car's) — the preview does not contradict itself.
const ENT = (fx, id, cls, unit, state, name) => { fx.entities.push({ entity_id: id, device_id: null, area_id: null, disabled_by: null, hidden_by: null, entity_category: null, platform: 'template', device_class: cls, original_name: name });
  fx.states[id] = { entity_id: id, state, attributes: { friendly_name: name, device_class: cls, unit_of_measurement: unit, state_class: 'total_increasing' }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() }; };
const sumRows = (...lists) => { const m = new Map(); for (const l of lists) for (const [t, v] of l ?? []) m.set(t, (m.get(t) ?? 0) + v); return [...m].sort((a, b) => a[0] - b[0]); };
export function addCounters(fx, st, opts = {}) {
  if (!fx.states['sensor.kitchen_gas_meter']) ENT(fx, 'sensor.kitchen_gas_meter', 'gas', 'm³', opts.gas ?? '970.684', 'Кухня · Счётчик газа');
  ENT(fx, 'sensor.electricity_meter_apt8', 'energy', 'kWh', opts.apt8 ?? '6862.413', 'Счётчик кв. 8 (с зарядкой)');
  ENT(fx, 'sensor.electricity_meter_apt9', 'energy', 'kWh', opts.apt9 ?? '12063.118', 'Счётчик кв. 9');
  if (st && typeof st === 'object') for (const k of ['hour', 'day', 'fiveE', 'hourEdge']) { const o = st[k]; if (!o) continue;
    o['sensor.electricity_meter_apt8'] = sumRows(o['sensor.entrance_spm_apt8_energy_total'], o['sensor.entrance_spm_ev_energy_total']);
    o['sensor.electricity_meter_apt9'] = sumRows(o['sensor.entrance_spm_apt9_energy_total']);
    o['sensor.kitchen_gas_meter'] ??= (o['sensor.entrance_spm_apt9_energy_total'] ?? []).map(([t, v]) => [t, Math.round(v * 0.11 * 1000) / 1000]); }
  return fx;
}
