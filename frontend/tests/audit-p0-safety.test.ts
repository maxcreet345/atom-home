// Audit 02.12.2026 — the P0 and the security P1 it named: one rule for the house's machinery (DM-01, CL-02), the alarm seen on every tab of
// «Безопасность» (SC-01), the alarm said beside water or gas (SC-02), the security tile without the house (HOME-05), a camera's lost picture
// remembered for «Безопасность» (SC-05) and a car's guard alarm on the status strip (EC-03).
import test from 'node:test';
import assert from 'node:assert/strict';
import { actionsFor, serviceAsk, setServiceRole, vitalAsk } from '../src/runtime/actions.ts';
import { confirmWords } from '../src/ui/shell-logic.ts';
import { sentence, shellAlarm } from '../src/model/security-words.ts';
import { houseStatus } from '../src/model/house-status.ts';
import { playerDown, SEEN_DOWN_MS } from '../src/modules/camera-state.ts';
import { translator } from '../src/i18n/index.ts';
import type { HomeDevice } from '../src/model/discover.ts';
import type { Security, Hazard } from '../src/model/security.ts';

const ru = translator('ru');
const dev = (id: string, name: string, state = 'off', kind: HomeDevice['kind'] = 'switch', extra: Partial<HomeDevice> = {}): HomeDevice => ({ key: `e:${id}`, kind, name, roomId: 'none', icon: null, photo: null, art: null, favorite: false, order: 0, enabled: true, available: true,
  primary: { id, domain: id.split('.')[0], name, state, attributes: {}, available: true, deviceClass: null, kind: null, unit: null, lastChanged: '' }, controls: [], metrics: [], parameters: [], diagnostics: [], manufacturer: null, model: null, haDeviceId: null, section: null, ...extra });
const toggle = (d: HomeDevice) => actionsFor(d).find(a => a.id === 'toggle');

test('DM-01: the house\'s machinery is told by its id and words; ordinary switches are not', () => {
  assert.equal(serviceAsk('switch.zigbee2mqtt_bridge_permit_join', 'Zigbee2MQTT мост', false)?.ask, 'confirm.svc.permitJoin');
  assert.equal(serviceAsk('switch.zigbee2mqtt_bridge_permit_join', 'Zigbee2MQTT мост', true)?.ask, null, 'closing the network asks nothing');
  assert.equal(serviceAsk('switch.kitchen_gas_silence', 'Датчик газа Gas sensor', false)?.ask, 'confirm.svc.gasSilence');
  assert.equal(serviceAsk('switch.kitchen_gas_alarm', 'Датчик газа Gas sensor', false)?.ask, 'confirm.svc.gasSirenOn');
  assert.equal(serviceAsk('switch.kitchen_gas_alarm', 'Датчик газа Gas sensor', true)?.ask, 'confirm.svc.gasSirenOff');
  assert.equal(serviceAsk('switch.living_slzb_mr3_router', 'Zigbee-роутер (SLZB-MR3) Router SMLIGHT', false)?.ask, 'confirm.svc.zigbeeRouter');
  for (const [id, words] of [['switch.entrance_camera_mute', 'Камера Динамик: без звука'], ['switch.hall_camera_alarm_siren', 'Камера Сирена при тревоге'], ['switch.office_light_relay', 'Свет'], ['switch.living_appletv_plug', 'Розетка Apple TV']])
    assert.equal(serviceAsk(id, words, false), null, id);
  assert.equal(serviceAsk('switch.gaz_alarm', 'senzor gaz', false)?.ask, 'confirm.svc.gasSirenOn', 'Romanian words');
  assert.equal(serviceAsk('switch.lawn_alarm', 'Полив газона', false), null, '«газон» is not gas');
  assert.equal(vitalAsk('switch.computer_room_lamp_plug', 'Lamp plug'), null);
  assert.equal(vitalAsk('switch.office_pc_plug', 'Розетка компьютера Switch with power monitoring Tuya'), 'confirm.vital.pc');
  assert.equal(vitalAsk('switch.office_lamp_plug', 'Компьютерная · Розетка лампы'), null, 'the room «Компьютерная» is not a computer');
});

test('DM-01: a resident or a guest gets no switch for it; the administrator gets it behind a question with its own words', () => {
  const permit = dev('switch.zigbee2mqtt_bridge_permit_join', 'Прихожая · Zigbee2MQTT мост Permit join', 'off', 'switch', { manufacturer: 'Zigbee2MQTT', model: 'Bridge' });
  const silence = dev('switch.kitchen_gas_silence', 'Кухня · Датчик газа, без звука', 'off', 'switch', { model: 'Gas sensor' });
  try {
    setServiceRole(false);
    assert.equal(toggle(permit), undefined); assert.equal(toggle(silence), undefined);
    assert.ok(toggle(dev('switch.office_light_relay', 'Свет')), 'an ordinary switch keeps its switch');
    setServiceRole(true);
    const asLight = { ...permit, kind: 'light' as const }; setServiceRole(false); assert.equal(toggle(asLight), undefined, 'shown as a light by the owner, still no switch for a guest'); setServiceRole(true);
    assert.equal(toggle(asLight)!.confirm, true);
    const a = toggle(permit)!; assert.equal(a.confirm, true); const w = confirmWords(a, permit.name, ru, null);
    assert.match(w.text, /сеть Zigbee/); assert.equal(w.yes, 'Открыть сеть');
    const g = toggle(silence)!; assert.equal(g.confirm, true); assert.equal(confirmWords(g, silence.name, ru, null).yes, 'Без звука');
    assert.equal(toggle({ ...permit, primary: { ...permit.primary, state: 'on' } })!.confirm, false, 'closing it again is one touch');
  } finally { setServiceRole(true); }
  for (const lang of ['ru', 'ro', 'en'] as const) for (const k of ['vital.pc', 'svc.permitJoin', 'svc.permitJoinYes', 'svc.gasSilence', 'svc.gasSilenceYes', 'svc.gasSirenOn', 'svc.gasSirenOff', 'svc.sirenYes', 'svc.zigbeeRouter', 'svc.zigbeeRouterYes', 'climate.mode', 'climate.modeYes']) {
    const s = translator(lang)(`confirm.${k}` as never, { device: 'X' }); assert.ok(!s.startsWith('confirm.'), `${lang} ${k}`);
  }
});

test('CL-02: the boiler thermostat\'s mode in the device sheet asks first, in plain words; a radiator head does not', () => {
  const trv = dev('climate.kids_trv', 'Детская · Термоголовка радиатора', 'heat', 'climate'); trv.primary.attributes = { hvac_modes: ['off', 'heat'] };
  assert.equal(actionsFor(trv).find(a => a.id === 'hvac_mode')!.confirm, false, 'a radiator head keeps its one touch');
  const th = dev('climate.living_thermostat', 'Термостат котла', 'heat', 'climate'); th.primary.attributes = { hvac_modes: ['off', 'heat'] };
  const m = actionsFor(th).find(a => a.id === 'hvac_mode')!; assert.equal(m.confirm, true);
  const w = confirmWords(m, th.name, ru, null); assert.match(w.text, /Сменить режим «Термостат котла»/); assert.equal(w.yes, 'Сменить');
});

const hz = (what: Hazard['what'], alarm: boolean): Hazard => ({ id: `binary_sensor.${what}`, name: what, room: 'Ванная', spot: null, kind: what === 'leak' ? 'leak' : 'gas', what, alarm, silent: false, level: null, low: false, signal: null, maker: 'zigbee', model: null } as unknown as Hazard);
const sec = (state: Security['alarm']['state'], hazards: Hazard[] = []): Security => ({ alarm: { id: 'alarm_control_panel.alarmo', state, since: null, arming: null, bypassed: [], changedBy: null, delayEnds: null }, guarded: [], hazards, valves: [], valve: null } as unknown as Security);

test('SC-02: water while the alarm went off — the hazard first, the alarm said too; the banner changes when the alarm joins', () => {
  const both = sec('triggered', [hz('leak', true)]), leak = sec('disarmed', [hz('leak', true)]);
  assert.match(sentence(both, ru, 0, false), /Ванная.*Сработала охрана/);
  assert.doesNotMatch(sentence(leak, ru, 0, false), /охрана/);
  assert.notEqual(shellAlarm(both, ru, 0, false)!.id, shellAlarm(leak, ru, 0, false)!.id);
  assert.match(sentence(sec('pending', [hz('gas', true)]), ru, 0, false), /Охрана ждёт снятия/);
});

test('SC-05: a camera that had no picture when its tile went away still counts as without one on a page with no players, for a few minutes', () => {
  playerDown.set('camera.sc05', true); playerDown.leave('camera.sc05', 10_000);
  assert.equal(playerDown.has('camera.sc05'), false); assert.equal(playerDown.lately('camera.sc05', 10_000 + 60_000), true);
  assert.equal(playerDown.lately('camera.sc05', 10_000 + SEEN_DOWN_MS + 1), false);
});

test('EC-03: a car\'s guard alarm is a danger item of the status strip, leading to «Машина»', () => {
  const s = houseStatus({ online: true, security: null, heating: null, vacuum: null, devices: [], nameOf: d => d.name, roomName: id => id, carAlarms: [{ id: 'car1', name: 'Tesla' }] }, ru);
  assert.equal(s.tone, 'danger'); assert.equal(s.items[0].kind, 'carAlarm'); assert.equal(s.items[0].text, 'Тревога · Tesla'); assert.deepEqual(s.items[0].place, { section: 'car' });
});
