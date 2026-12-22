/* The laundry family (types.ts): washers and dryers. Pure — its catalog profiles, the reading of a machine's entities into one state the card
 * and the tile both say, the tile's line and the commands the card sends (so that tests see them without a browser).
 *  - LG washer F_R7_Y___W.A__QEUK through the core LG ThinQ integration: status, the end of the cycle (a TIMESTAMP, not minutes), its length,
 *    «remote start» on the machine, the error and «done» events, the start / stop / power-off select and the delayed end. ThinQ gives no
 *    program and no pause of its own: the card shows neither (its «Остановить» is LG's STOP, «Продолжить» is START).
 *  - Samsung DV8400D dryer (DA_WM_TP1_21_COMMON) through LocalThings (HACS, local): machine state, stage, progress, remaining minutes,
 *    estimated finish, alarm code, Smart Control, child lock, the program and its options, start / pause / stop buttons, delay, the drum
 *    light. Its SmartThings cloud copy is the same dryer (`sibling`). Program names: LocalThings' own table «dryer_cycle_table_03».
 *  - An optional plug with a meter (Sonoff POW) under either: the power now and the energy of the cycle; its switch says «Розетка выключена»
 *    and offers to switch it on (W-11, audit 12.12.2026: a leak in the bathroom switches both plugs off). Unbound, the switch of the device
 *    whose power meter is bound is taken. While the maker's cloud says «idle» / «off» and the plug draws > 50 W for 2 min, the card says what
 *    the plug shows («Сушит · 660 Вт»), and «Готово» when it falls < 5 W for 3 min after working (B-02).
 * Child lock: LocalThings reports it as a `lock` binary sensor in HA's sense — `on` = UNLOCKED (its dryer table inverts the wire value).
 * Commands to start, pause or stop are only ever sent after the person confirmed them (laundry.tsx); every write needs remote control on the
 * machine itself (LG «Дистанционный старт», Samsung «Smart Control»), and the card says so in words when it is off. */
import type { ApplianceFamily } from './types.ts';
import type { Profile, ProfileInstance, RoleSpec } from '../model/card-catalog.ts';
import type { Registry, StateRow } from '../model/registry.ts';
import type { Key, T } from '../i18n/index.ts';
import { locales, num, type Lang } from '../ui/format.ts';
import { dateFormat, zoneOption } from '../runtime/zone.ts';

const own = (id: string, labelKey: string, domains: string[], suffix: RegExp, extra: Partial<RoleSpec> = {}): RoleSpec => ({ id, labelKey, domains, suffix, required: false, source: 'own', ...extra });
/** the plug that feeds the machine: another device, picked by the installer (the room's own plug first) */
const PLUG: RoleSpec[] = [
  { id: 'plug', labelKey: 'cat.r.lnPlug', hintKey: 'cat.r.lnPlug.hint', required: false, domains: ['switch'], as: 'parameter', plug: true },
  { id: 'plugPower', labelKey: 'cat.r.lnPlugPower', hintKey: 'cat.r.lnPlug.hint', required: false, domains: ['sensor'], deviceClass: ['power'], units: ['W', 'kW'], suffix: /_power$/, as: 'metric', plug: true },
  { id: 'plugEnergy', labelKey: 'cat.r.lnPlugEnergy', hintKey: 'cat.r.lnPlug.hint', required: false, domains: ['sensor'], deviceClass: ['energy'], units: ['kWh', 'Wh'], suffix: /_energy_total$/, plug: true },
  { id: 'plugToday', labelKey: 'cat.r.lnPlugToday', required: false, domains: ['sensor'], deviceClass: ['energy'], units: ['kWh', 'Wh'], suffix: /_energy_today$/, plug: true },
];
export const LG_WASHER: Profile = {
  id: 'lg.washer_f_r7', version: '1.0.0', category: 'laundry', brand: 'LG', titleKey: 'cat.p.lgWasher', descKey: 'cat.p.lgWasher.desc',
  models: ['F_R7_Y___W.A__QEUK (DEVICE_WASHER)'], integration: { platform: 'lg_thinq', name: 'LG ThinQ' },
  terms: ['washer', 'washing machine', 'стиральная', 'стиралка', 'mașină de spălat', 'spălat', 'thinq', 'f_r7', 'f4r7'],
  renderer: 'appliance', card: 'laundry', kind: 'measurement', icon: 'washer', kindKey: 'laundry.kind.washer', anchor: 'status', places: ['home', 'room'],
  roles: [
    own('status', 'cat.r.lnStatus', ['sensor'], /_current_status$/, { required: true, as: 'primary' }),
    own('endsAt', 'cat.r.lnEndsAt', ['sensor'], /_remaining_time$/),
    own('total', 'cat.r.lnTotal', ['sensor'], /_total_time$/),
    own('remote', 'cat.r.lnRemote', ['binary_sensor'], /_remote_start$/),
    own('operation', 'cat.r.lnOperation', ['select'], /_operation$/),
    own('error', 'cat.r.lnError', ['event'], /_error$/),
    own('notify', 'cat.r.lnNotify', ['event'], /_notification$/),
    own('delayEnd', 'cat.r.lnDelayEnd', ['number'], /_delayed_end$/),
    own('delayEndAt', 'cat.r.lnDelayEndAt', ['sensor'], /_delayed_end$/),
    own('cycles', 'cat.r.lnCycles', ['sensor'], /_cycles$/),
    own('power', 'cat.r.lnPower', ['switch'], /_power$/),
    ...PLUG,
  ],
};
export const SAMSUNG_DRYER: Profile = {
  id: 'samsung.dryer_dv8400', version: '1.0.0', category: 'laundry', brand: 'Samsung', titleKey: 'cat.p.samsungDryer', descKey: 'cat.p.samsungDryer.desc',
  models: ['DA_WM_TP1_21_COMMON'], integration: { platform: 'localthings', name: 'LocalThings (HACS)' },
  terms: ['dryer', 'tumble dryer', 'сушильная', 'сушилка', 'uscător', 'uscare', 'dv8400', 'dv8400d', 'bespoke', 'localthings', 'smartthings'],
  // found by its «running» sensor: the SmartThings copy of the same dryer has the same model code and only a progress sensor alive, so it is
  // never offered as a second dryer
  renderer: 'appliance', card: 'laundry', kind: 'measurement', icon: 'washer', kindKey: 'laundry.kind.dryer', anchor: 'running', places: ['home', 'room'],
  roles: [
    own('running', 'cat.r.lnRunning', ['binary_sensor'], /_running$/, { required: true, as: 'primary' }),
    own('machine', 'cat.r.lnStatus', ['sensor'], /_machine_state$/),
    own('stage', 'cat.r.lnStage', ['sensor'], /_stage$/),
    own('progress', 'cat.r.lnProgress', ['sensor'], /_progress$/),
    own('left', 'cat.r.lnLeft', ['sensor'], /_remaining$/),
    own('finishAt', 'cat.r.lnEndsAt', ['sensor'], /_estimated_finish$/),
    own('alarm', 'cat.r.lnAlarm', ['sensor'], /_alarm_code$/, { as: 'parameter' }), // a diagnostic entity: only a «parameter» role may hold it
    own('remote', 'cat.r.lnSmartControl', ['binary_sensor'], /_smart_control$/),
    own('childLock', 'cat.r.lnChildLock', ['binary_sensor'], /_child_lock$/),
    own('power', 'cat.r.lnPower', ['binary_sensor'], /_power$/),
    own('cycle', 'cat.r.lnCycle', ['select'], /_cycle$/),
    own('dryLevel', 'cat.r.lnDryLevel', ['select'], /_dry_level$/),
    own('dryTime', 'cat.r.lnDryTime', ['select'], /_dry_time$/),
    own('delay', 'cat.r.lnDelay', ['number'], /_delay_start$/),
    own('finishBy', 'cat.r.lnFinishBy', ['time'], /_finish_by$/),
    own('start', 'cat.r.lnStart', ['button'], /_start$/),
    own('pause', 'cat.r.lnPause', ['button'], /_pause$/),
    own('stop', 'cat.r.lnStop', ['button'], /_stop$/),
    own('wrinkle', 'cat.r.lnWrinkle', ['switch'], /_wrinkle_prevent$/),
    own('wrinkleActive', 'cat.r.lnWrinkleActive', ['binary_sensor'], /_wrinkle_prevent_active$/),
    own('damp', 'cat.r.lnDamp', ['switch'], /_damp_alert$/),
    own('drumClean', 'cat.r.lnDrumClean', ['sensor'], /_drum_clean_due_in$/),
    own('light', 'cat.r.lnLight', ['light'], /_drum_light$/),
    own('buzzer', 'cat.r.lnBuzzer', ['select'], /_buzzer_sound$/),
    own('finishSound', 'cat.r.lnFinishSound', ['select'], /_finish_sound$/),
    own('energy', 'cat.r.lnEnergy', ['sensor'], /_energy$/),
    own('lastSeen', 'cat.r.lnLastSeen', ['sensor'], /_last_response$/, { as: 'parameter' }), // a diagnostic entity: the moment LocalThings last heard the dryer
    // the same dryer through SmartThings' cloud: any of its entities; its tiles go away with this card. No suffix: its progress sensor
    // has the dryer's own name and would be taken for the LocalThings one — the installer picks it
    { id: 'cloud', labelKey: 'cat.r.lnCloud', hintKey: 'cat.r.lnCloud.hint', required: false, domains: ['sensor', 'binary_sensor', 'select', 'switch'], sibling: true },
    ...PLUG,
  ],
};

// ---- reading a machine ----
export type Phase = 'unavailable' | 'plugOff' | 'off' | 'idle' | 'delay' | 'running' | 'paused' | 'done' | 'error';
export type Step = 'sense' | 'wash' | 'steam' | 'rinse' | 'rinseHold' | 'spin' | 'dry' | 'cool' | 'refresh' | 'wrinkle';
export interface Laundry {
  machine: 'washer' | 'dryer'; brand: 'lg' | 'samsung';
  phase: Phase; step: Step | null; steps: Step[];
  /** the program in words (Samsung); null where the machine does not say it (LG ThinQ) */ program: string | null; programCode: string | null;
  /** the moment the cycle ends (ms) and the minutes left, only while it runs or pauses */ endAt: number | null; left: number | null;
  /** the end the machine reported passed more than OVERDUE_MIN ago while it still says it runs: its own report is late, so neither the end nor
   * «почти готово» is said (audit 02.12.2026) */ overdue: boolean;
  /** the machine answers with a status this card does not know (a later firmware): «Нет данных», no action — never «Ожидание» with «Запустить» */ unread?: boolean;
  /** the whole program's minutes (LG's total, Samsung's remaining while idle = what the chosen program takes) */ total: number | null;
  progress: number | null; /** the delayed start / end moment */ delayAt: number | null;
  /** remote control allowed on the machine: true / false / not known */ remote: boolean | null;
  error: { code: string | null; key: Key | null } | null; doneAt: number | null;
  /** the machine's notices that are not errors (LocalThings: «FilterAlarm»…) */ alerts: string[];
  /** AP-24 (audit 06.12.2026): «Готово» read from a machine that already switched itself off after the cycle — nothing to switch off */ selfOff?: boolean;
  childLock: boolean | null; wrinkle: boolean; drumClean: number | null; cycles: number | null;
  /** the cycle began (ms), for the plug's energy of the cycle */ startAt: number | null;
  /** the switch of the plug that feeds the machine (bound, or the one beside its bound meter) and what it says: true / false / not known */ plugId?: string | null; plug?: boolean | null;
  /** B-02: the phase is the plug's word, not the machine's (its cloud still says «idle» / «off»): the watts it draws now */ byPlug?: { watts: number } | null;
  /** B-02: the machine's own last word is older than LAG_MS while the plug says otherwise: «данные Samsung запаздывают» */ lag?: boolean;
  /** owner 13.12.2026: «Выключена» read from a machine whose own entities are silent (LG ThinQ while switched off) on a resting plug: not «без связи» */ resting?: boolean;
}
const n = (v: unknown): number | null => { if (v === null || v === undefined || typeof v === 'boolean' || (typeof v === 'string' && !v.trim())) return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const ms = (v: unknown): number | null => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d/.test(v)) return null; const x = Date.parse(v); return Number.isFinite(x) ? x : null; };
const dead = (s: StateRow | undefined) => !s || s.state === 'unavailable' || s.state === 'unknown'; // audit 22.11.2026, H-3: a machine that says nothing is not «ожидание» with a live «Запустить»
const onOff = (s: StateRow | undefined): boolean | null => s?.state === 'on' ? true : s?.state === 'off' ? false : null;
const familyKind = (profileId: string): 'lg' | 'samsung' | null => profileId === LG_WASHER.id ? 'lg' : profileId === SAMSUNG_DRYER.id ? 'samsung' : null;
/** «Готово» stays this long after an LG washer finished and switched itself off — until it is switched on or started again */
export const DONE_KEEP_MS = 12 * 3_600_000;
/** minutes past the reported end after which «почти готово» turns into «ждёт ответа машины» */
export const OVERDUE_MIN = 10;
const late = (endAt: number | null, now: number) => endAt !== null && now - endAt > OVERDUE_MIN * 60_000;
const LG_ERRORS = ['out_of_balance_error', 'unable_to_lock_error', 'water_supply_error', 'water_level_sensor_error', 'overfill_error', 'door_open_error', 'temperature_sensor_error', 'water_drain_error', 'power_fail_error', 'locked_motor_error'];
/** LocalThings' «dryer_cycle_table_03» (codes confirmed on Samsung dryers by selecting each program and reading the code back) */
export const DRYER_CYCLES: Record<string, string> = { '01': 'normal', '06': 'timeDry', '16': 'cotton', '17': 'superSpeed', '18': 'synthetics', '19': 'delicates', '1a': 'wool', '1b': 'bedding', '1c': 'shirts', '1d': 'towels', '1e': 'outdoor', '1f': 'mixed', '20': 'ironDry', '21': 'hygiene', '22': 'silent', '23': 'quick35', '24': 'coolAir', '25': 'warmAir', '26': 'airWash', '27': 'timeDry', '29': 'aiDry', '2a': 'hygienePlus', '2b': 'selfTubDry', '4c': 'airRefresh', '4e': 'selfDry', '51': 'ecoCotton', '53': 'aiDryPlus' };
export const cycleName = (code: string | null | undefined, t: T): string | null => { if (!code || code === 'unknown' || code === 'unavailable') return null; const k = DRYER_CYCLES[code.toLowerCase()]; return k ? t(`laundry.cycle.${k}` as Key) : t('laundry.cycle.code', { code }); };

function readLg(reg: Registry, b: Record<string, string>, now: number): Laundry {
  const st = (r: string) => b[r] ? reg.states[b[r]] : undefined;
  const status = st('status'), s = String(status?.state ?? '').toLowerCase();
  const total = n(st('total')?.state), remote = onOff(st('remote')), cycles = n(st('cycles')?.state);
  const base: Laundry = { machine: 'washer', brand: 'lg', phase: 'idle', step: null, steps: ['wash', 'rinse', 'spin'], program: null, programCode: null, endAt: null, left: null, overdue: false, total, progress: null, delayAt: null, remote, error: null, alerts: [], doneAt: null, childLock: null, wrinkle: false, drumClean: null, cycles, startAt: null };
  if (dead(status) || s === 'unknown' || !s) return { ...base, phase: 'unavailable' };
  const STEP: Record<string, Step> = { detecting: 'sense', running: 'wash', steam_softening: 'steam', refreshing: 'refresh', rinsing: 'rinse', rinse_hold: 'rinseHold', spinning: 'spin', drying: 'dry', cool_down: 'cool' };
  // every status the integration lists is named here; one it may add later is «Нет данных» with nothing to press (audit 02.12.2026, AP-19)
  let phase: Phase | null = s === 'power_off' || s === 'sleep' ? 'off' : s === 'initial' ? 'idle' : s === 'reserved' ? 'delay' : s === 'pause' || s === 'rinse_hold' ? 'paused' : s === 'end' ? 'done' : s === 'error' ? 'error' : STEP[s] ? 'running' : null;
  // …unless its end is still ahead: a cycle the card has no word for runs on, with its pause (a model's own stage: soaking, prewash…)
  if (phase === null) { const end = ms(st('endsAt')?.state); if (end === null || end <= now) return { ...base, phase: 'unavailable', unread: true }; phase = 'running'; }
  const step = STEP[s] ?? null, steps: Step[] = step === 'dry' || step === 'cool' ? ['wash', 'rinse', 'spin', 'dry'] : base.steps;
  let endAt: number | null = null, left: number | null = null, overdue = false, progress: number | null = null, startAt: number | null = null, doneAt: number | null = null, error: Laundry['error'] = null;
  if (phase === 'running' || phase === 'paused') {
    endAt = ms(st('endsAt')?.state); left = endAt === null ? null : Math.max(0, Math.ceil((endAt - now) / 60_000));
    if (late(endAt, now)) { overdue = true; left = null; }
    if (total && left !== null) progress = Math.max(0, Math.min(1, 1 - left / total));
    if (endAt !== null && total) startAt = endAt - total * 60_000;
  }
  const delayAt = phase === 'delay' ? ms(st('delayEndAt')?.state) : null;
  if (phase === 'error') { const type = st('error')?.attributes.event_type; error = { code: typeof type === 'string' ? type : null, key: typeof type === 'string' && LG_ERRORS.includes(type) ? `laundry.err.lg.${type}` as Key : null }; }
  // «done» while the machine says «end», and after it switched itself off — as long as nothing ran since: the laundry is still inside
  const note = st('notify'), noteAt = ms(note?.state), changed = ms(status?.last_changed);
  if (phase === 'done') doneAt = changed;
  else if (phase === 'off' && note?.attributes.event_type === 'washing_is_complete' && noteAt !== null && now - noteAt < DONE_KEEP_MS && (changed === null || changed >= noteAt - 10 * 60_000)) { phase = 'done'; doneAt = noteAt; base.selfOff = true; }
  if (phase === 'done' && doneAt !== null && total) startAt = doneAt - total * 60_000;
  return { ...base, phase, step: phase === 'running' || phase === 'paused' ? step : null, steps, endAt, left, overdue, progress, startAt, doneAt, error, delayAt };
}
function readSamsung(reg: Registry, b: Record<string, string>, now: number): Laundry {
  const st = (r: string) => b[r] ? reg.states[b[r]] : undefined;
  const running = st('running'), machine = String(st('machine')?.state ?? '').toLowerCase(), stage = String(st('stage')?.state ?? '').toLowerCase();
  const isDryer = !!b.dryLevel || !!b.dryTime || /dry/.test(stage);
  const code = st('cycle')?.state ?? null, alarm = String(st('alarm')?.state ?? '').trim();
  const lock = onOff(st('childLock')), wrinkle = st('wrinkleActive')?.state === 'on';
  const base: Laundry = { machine: isDryer ? 'dryer' : 'washer', brand: 'samsung', phase: 'idle', step: null, steps: isDryer ? ['dry', 'cool'] : ['wash', 'rinse', 'spin'], program: null, programCode: code && !['unknown', 'unavailable'].includes(code) ? code : null, endAt: null, left: null, overdue: false, total: null, progress: null, delayAt: null,
    remote: onOff(st('remote')), error: null, alerts: [], doneAt: null, childLock: lock === null ? null : !lock /* HA's lock class: on = unlocked */, wrinkle, drumClean: n(st('drumClean')?.state), cycles: null, startAt: null };
  if (dead(running) || (b.machine && dead(st('machine')))) return { ...base, phase: 'unavailable' };
  const STEP: Record<string, Step> = { weightsensing: 'sense', laundrysensing: 'sense', drying: 'dry', aidrying: 'dry', dryingwithdooropen: 'dry', cooling: 'cool', airwashing: 'refresh', steaming: 'steam', sanitizing: 'steam', prewash: 'wash', wash: 'wash', predrain: 'wash', rinse: 'rinse', spin: 'spin' };
  const active = machine ? machine === 'active' || machine === 'run' : running?.state === 'on';
  // LocalThings joins the board's active alarm codes with «, » («FilterAlarm», «DoorA_Opened»…) and says «none» when there is none: only a code
  // that names an error makes the machine's state an error; the others are notices beside its state
  const codes = ['none', 'unknown', 'unavailable', ''].includes(alarm.toLowerCase()) ? [] : alarm.split(/,\s*/).map(c => c.trim()).filter(Boolean);
  const errors = codes.filter(c => /error/i.test(c)), hasAlarm = errors.length > 0;
  base.alerts = codes.filter(c => !/error/i.test(c));
  // a machine that says it is neither running nor done, while its power sensor does not answer, is not «Ожидание» with «Запустить» (AP-07)
  if (!hasAlarm && stage !== 'delaywash' && machine !== 'pause' && !active && !(stage === 'finish' || wrinkle) && b.power && dead(st('power'))) return { ...base, phase: 'unavailable' };
  let phase: Phase = hasAlarm ? 'error' : stage === 'delaywash' ? 'delay' : machine === 'pause' ? 'paused' : active ? 'running' : stage === 'finish' || wrinkle ? 'done' : st('power')?.state === 'off' ? 'off' : 'idle';
  const step: Step | null = phase === 'running' || phase === 'paused' ? (STEP[stage] ?? null) : phase === 'done' && wrinkle ? 'wrinkle' : null;
  const steps: Step[] = [...base.steps, ...(isDryer && st('wrinkle')?.state === 'on' ? ['wrinkle' as Step] : [])];
  const minutes = n(st('left')?.state), finish = ms(st('finishAt')?.state);
  let endAt: number | null = null, left: number | null = null, overdue = false, progress: number | null = null, total: number | null = null, startAt: number | null = null, delayAt: number | null = null;
  if (phase === 'running' || phase === 'paused') {
    endAt = finish ?? (minutes !== null ? now + minutes * 60_000 : null); left = finish !== null ? Math.max(0, Math.ceil((finish - now) / 60_000)) : minutes;
    // a finish long past: a running dryer's report is late («ждёт ответа машины»); a paused one's finish just did not move — its minutes count
    if (late(finish, now)) { if (phase === 'paused' && minutes !== null && minutes > 0) { left = minutes; endAt = now + minutes * 60_000; } else { overdue = true; left = null; } }
    const p = n(st('progress')?.state); if (p !== null) progress = Math.max(0, Math.min(1, p / 100));
    const since = ms(running?.last_changed); if (running?.state === 'on' && since !== null) startAt = since;
  } else if (phase === 'delay') delayAt = finish;
  else if (phase !== 'error') total = minutes; // idle: what the chosen program takes
  const doneAt = phase === 'done' ? ms(running?.last_changed) : null;
  if (phase === 'error') base.error = { code: errors.map(c => c.replace(/^error_?code_?/i, '')).join(', '), key: null };
  return { ...base, phase, step, steps, program: null, endAt, left, overdue, progress, total, startAt, delayAt, doneAt };
}
/** One machine of an instance, as the card and the tile say it. `now`: the clock, for what is left (tests pin it). */
export function readLaundry(reg: Registry, inst: Pick<ProfileInstance, 'profileId' | 'bindings'>, t: T | null, now = Date.now()): Laundry | null {
  const fam = familyKind(inst.profileId); if (!fam) return null;
  const own = fam === 'lg' ? readLg(reg, inst.bindings, now) : readSamsung(reg, inst.bindings, now);
  if (fam === 'samsung' && t) own.program = cycleName(own.programCode, t);
  // W-11: a plug that is off is the whole story — the machine has no power, whatever its cloud last said
  const plugId = plugOf(reg, inst.bindings), plug = plugId ? onOff(reg.states[plugId]) : null, l: Laundry = { ...own, plugId, plug };
  if (plug === false) return { ...l, phase: 'plugOff', step: null, endAt: null, left: null, overdue: false, progress: null, error: null, alerts: [], unread: false, selfOff: false, delayAt: null, doneAt: null, startAt: null };
  const r = byPlug(reg, inst.bindings, l, now);
  // owner 13.12.2026: LG ThinQ makes every entity of the washer `unavailable` while the machine is switched off at its body. A machine whose
  // own entities are silent while its plug is on and rests (< REST_W), or that has no plug, is «Выключена» — resting, not «Нет связи», as the
  // air fryer is. Only a plug that does not answer either leaves «Нет связи».
  // Q04 (audit 22.12.2026): a bound meter that reads nothing is not a resting plug — unknown is never «Выключена».
  if (r.phase === 'unavailable' && !r.unread) {
    const w = wattsOf(inst.bindings.plugPower ? reg.states[inst.bindings.plugPower] : undefined);
    if ((!plugId && fam === 'lg') /* LG ThinQ goes silent when switched off; a Samsung that goes silent lost its link */ || (plug === true && (inst.bindings.plugPower ? w !== null && w < REST_W : fam === 'lg'))) return { ...r, phase: 'off', resting: true };
  }
  return r;
}

// ---- B-02: the plug's word when the maker's cloud lags ----
/** watts above which the plug says the machine works, and how long it must hold */
export const WORK_W = 50, WORK_MS = 2 * 60_000;
/** watts under which a machine that worked is done, and how long it must hold */
export const REST_W = 5, REST_MS = 3 * 60_000;
/** the machine's last word older than this, while the plug says it works: «данные … запаздывают» */
export const LAG_MS = 30 * 60_000;
/** The switch of the plug that feeds the machine: the bound one, else the one switch of the HA device whose power meter is bound (the house's
 * cards were made before the field existed: `sensor.bath_dryer_socket_power` → `switch.bath_dryer_socket`, its own config switches aside). */
export function plugOf(reg: Registry, b: Record<string, string>): string | null {
  if (b.plug) return b.plug;
  const meter = b.plugPower ?? b.plugEnergy ?? b.plugToday; if (!meter) return null;
  const dev = reg.entities.find(e => e.entity_id === meter)?.device_id; if (!dev) return null;
  const sw = reg.entities.filter(e => e.device_id === dev && e.entity_id.startsWith('switch.') && !e.entity_category && !e.disabled_by && reg.states[e.entity_id]);
  return sw.length === 1 ? sw[0].entity_id : null;
}
interface PlugMemo { above: number | null; below: number | null; worked: boolean; doneAt: number | null; seen: { v: number; at: number } | null }
/** What the panel has seen of each plug while it is open: since when it draws > WORK_W, since when < REST_W, and whether it worked before. A
 * reading that has not changed since `last_changed` held its value all that time, so a steady one is known at once; a changing one is
 * followed from the first time it is seen. Kept per meter, shared by the tile and the sheet. */
const memo = new Map<string, PlugMemo>();
/** tests: forget every plug */
export const forgetPlugs = () => memo.clear();
export function plugWatch(id: string, watts: number, since: number, now: number): { working: boolean; done: boolean; doneAt: number | null } {
  const fresh = (): PlugMemo => ({ above: null, below: null, worked: false, doneAt: null, seen: null });
  let m = memo.get(id) ?? fresh(); const at = Math.min(since, now);
  // a reading whose time went back, or whose value moved while its time did not, is another snapshot of the house (a fixture, a reload): start
  // over. The clock of the reader is not asked: the tile reads with this second, the sheet with its own half-minute clock
  if (m.seen && (since < m.seen.at || (since === m.seen.at && watts !== m.seen.v))) m = fresh();
  m.seen = { v: watts, at: since };
  if (watts > WORK_W) { m.above ??= at; m.below = null; m.doneAt = null; if (now - m.above >= WORK_MS) m.worked = true; }
  else { if (m.above !== null && now - m.above >= WORK_MS) m.worked = true; m.above = null;
    if (watts < REST_W) { m.below ??= at; if (m.worked && now - m.below >= REST_MS) m.doneAt ??= m.below; } else m.below = null; }
  memo.set(id, m);
  return { working: m.above !== null && now - m.above >= WORK_MS, done: m.doneAt !== null && now - m.doneAt < DONE_KEEP_MS, doneAt: m.doneAt };
}
const wattsOf = (s: StateRow | undefined): number | null => { if (!s || dead(s)) return null; const v = n(s.state); if (v === null) return null; return s.attributes.unit_of_measurement === 'kW' ? v * 1000 : v; };
/** The machine's own last word (ms): its «last response» when bound, else the latest update of its own bound entities (never the plug's). */
function lastWord(reg: Registry, b: Record<string, string>): number | null {
  // unbound (the house's card was made before the field): the machine's own `…_last_response` beside its main entity
  const dev = reg.entities.find(e => e.entity_id === (b.running ?? b.status))?.device_id;
  const lastId = b.lastSeen ?? (dev ? reg.entities.find(e => e.device_id === dev && /_last_response$/.test(e.entity_id) && !e.disabled_by)?.entity_id : undefined);
  const seen = ms(lastId ? reg.states[lastId]?.state : undefined); if (seen !== null) return seen;
  let best: number | null = null;
  for (const [role, id] of Object.entries(b)) { if (/^plug|^cloud$|^lastSeen$/.test(role)) continue; const at = ms(reg.states[id]?.last_updated); if (at !== null && (best === null || at > best)) best = at; }
  return best;
}
function byPlug(reg: Registry, b: Record<string, string>, l: Laundry, now: number): Laundry {
  const meter = b.plugPower, s = meter ? reg.states[meter] : undefined, watts = wattsOf(s);
  if (!meter || watts === null) return l;
  const v = plugWatch(meter, watts, ms(s!.last_changed) ?? now, now);
  // only where the machine's own word is «nothing going on»: a cycle it reports itself, its pause, its error or its «done» are its own
  if (!['idle', 'off', 'unavailable'].includes(l.phase) || l.unread) return l;
  const last = lastWord(reg, b), lag = last === null || now - last > LAG_MS;
  if (v.working) return { ...l, phase: 'running', step: null, endAt: null, left: null, overdue: false, progress: null, total: null, delayAt: null, error: null, byPlug: { watts }, lag, startAt: null };
  // «Готово» by the plug until the machine itself says something after it: then its word stands again
  if (v.done && (last === null || last < v.doneAt!)) return { ...l, phase: 'done', step: null, doneAt: v.doneAt, byPlug: { watts }, lag, total: null, startAt: null };
  return l;
}

// ---- words ----
/** «42 мин», «1 ч 20 мин», «2 ч» */
export function minutesText(min: number, t: T): string { const m = Math.max(0, Math.round(min)); if (m < 60) return t('laundry.min', { n: m }); const h = Math.floor(m / 60), r = m % 60; return r ? t('laundry.hm', { h, m: r }) : t('laundry.h', { h }); }
/** «14:32» in the house's clock */
export const clockText = (at: number, lang: Lang) => dateFormat(locales[lang], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zoneOption() }).format(at);
export const stepText = (s: Step, l: Pick<Laundry, 'machine'>, t: T) => t(`laundry.step.${s}` as Key);
/** a notice in words: the lint filter, the door; any other as the machine names it */
export const alertText = (code: string, t: T) => /filter/i.test(code) ? t('laundry.alert.filter') : /door.*open/i.test(code) ? t('laundry.alert.door') : t('laundry.alert.code', { code });
export function errorWords(l: Laundry, t: T): string { const e = l.error; if (!e) return ''; if (e.key) return t(e.key); return e.code && l.brand === 'samsung' ? t('laundry.err.code', { code: e.code }) : t('laundry.err.unknown'); }
/** What the machine is doing, in a few words: the tile's line and the sheet's status. */
export function lineOf(l: Laundry, t: T, lang: Lang): string | null {
  switch (l.phase) {
    case 'plugOff': return t('laundry.plugOff' as Key);
    case 'unavailable': return t(l.unread ? 'state.unknown' : 'state.unavailable'); // said by the card itself: the tile's own word goes by the main entity alone, and a machine whose state sensor is silent while its «running» flag still reads «off» was «Выключено» (audit 22.11.2026, H-3)
    case 'off': return t('laundry.off');
    case 'idle': return t('laundry.idle');
    case 'delay': return l.delayAt !== null ? t('laundry.delayEnds', { time: clockText(l.delayAt, lang) }) : t('laundry.delay');
    case 'error': return `${t('laundry.error')}: ${errorWords(l, t)}`;
    case 'done': return l.wrinkle ? t('laundry.doneWrinkle') : t('laundry.done');
    case 'paused': { const w = phaseWord(l, t); return l.overdue ? w /* a paused machine's old end says nothing */ : l.left !== null && l.step !== 'rinseHold' ? `${w} · ${t('laundry.left', { m: minutesText(l.left, t) })}` : w; }
    case 'running': { if (l.byPlug) return t(`laundry.byPlug.${l.machine}` as Key, { w: num(l.byPlug.watts, lang, 0) }); const w = phaseWord(l, t); return l.overdue ? `${w} · ${t('laundry.waitMachine')}` : l.left === null ? w : l.left <= 0 ? `${w} · ${t('laundry.almost')}` : `${w} · ${t('laundry.left', { m: minutesText(l.left, t) })}`; }
  }
}
/** the stage alone («Стирка», «Пауза»): the sheet's line under the big minutes, which already say how long is left (AP-17) */
export function phaseWord(l: Laundry, t: T): string {
  if (l.phase === 'paused') return l.step === 'rinseHold' ? t('laundry.step.rinseHold') : t('laundry.paused');
  return l.step ? stepText(l.step, l, t) : t(l.machine === 'dryer' ? 'laundry.drying' : 'laundry.washing');
}
/** The tile's second line: the time first («42 мин · стирка»), so that a narrow tile that cuts the end still says how long is left (AP-06). */
export function tileOf(l: Laundry, t: T, lang: Lang): string | null {
  if ((l.phase === 'running' || l.phase === 'paused') && l.step !== 'rinseHold' && !l.byPlug) {
    if (l.overdue) return l.phase === 'running' ? t('laundry.waitShort') : lineOf(l, t, lang);
    if (l.left !== null && l.left > 0) return `${minutesText(l.left, t)} · ${phaseWord(l, t).toLocaleLowerCase(locales[lang])}`;
  }
  return lineOf(l, t, lang);
}
/** The tile goes grey when the card itself says the machine does not answer, whatever its anchor entity still reports (AP-07). */
export const laundrySilent = (l: Laundry) => l.phase === 'unavailable' && !l.unread; // a status without a word answers: «Нет данных», not offline

/** The machine's own name for the sheet's head: the installer's name for the card, else its HA device's without the room and the model
 * («Ванная · Сушильная машина (Samsung DV8400D)» → «Сушильная машина»); never an entity's («Сушилка · Работает»). */
export function machineName(reg: Registry, inst: Pick<ProfileInstance, 'name' | 'deviceId'>): string | null {
  if (inst.name) return inst.name;
  const d = inst.deviceId ? reg.devices.find(x => x.id === inst.deviceId) as { name?: string | null; name_by_user?: string | null } | undefined : undefined;
  const raw = (d?.name_by_user ?? d?.name ?? '').replace(/\s*\([^)]*\)/g, '').trim(), parts = raw.split(' · ');
  return (parts.length > 1 ? parts.slice(1).join(' · ') : raw).trim() || null;
}

// ---- commands (sent by the card after the person's «да») ----
export type Act = 'start' | 'resume' | 'pause' | 'stop' | 'powerOff';
export type Call = [domain: string, service: string, data: Record<string, unknown>];
/** The one call an action is for this machine, or null when the machine has no such control here. LG: its operation select's own options
 * (START, STOP, POWER_OFF); Samsung: its buttons. */
export function callFor(reg: Registry, inst: Pick<ProfileInstance, 'profileId' | 'bindings'>, act: Act): Call | null {
  const b = inst.bindings, fam = familyKind(inst.profileId);
  if (fam === 'lg') {
    const id = b.operation; if (!id) return null;
    const opts = reg.states[id]?.attributes.options, has = (o: string) => Array.isArray(opts) && opts.includes(o);
    const option = act === 'start' || act === 'resume' ? 'start' : act === 'pause' || act === 'stop' ? 'stop' : 'power_off';
    return has(option) ? ['select', 'select_option', { entity_id: id, option }] : null;
  }
  if (fam === 'samsung') { const role = act === 'resume' ? 'start' : act === 'powerOff' ? null : act; const id = role ? b[role] : undefined; return id ? ['button', 'press', { entity_id: id }] : null; }
  return null;
}
/** What the card offers at this moment (each behind a question). */
export function actsFor(l: Laundry, reg: Registry, inst: Pick<ProfileInstance, 'profileId' | 'bindings'>): Act[] {
  const can = (a: Act) => callFor(reg, inst, a) !== null;
  const out: Act[] = [];
  if (l.byPlug) return out; // the machine's own state is not known (its cloud lags): nothing is sent to it on a guess
  if (l.phase === 'idle') { if (can('start')) out.push('start'); }
  else if (l.phase === 'running') { if (can('pause')) out.push('pause'); if (l.brand === 'samsung' && can('stop')) out.push('stop'); }
  else if (l.phase === 'paused') { if (can('resume')) out.push('resume'); if (l.brand === 'samsung' && can('stop')) out.push('stop'); }
  else if (l.phase === 'delay') { if (l.brand === 'samsung' && can('stop')) out.push('stop'); else if (can('pause')) out.push('pause'); }
  if (l.brand === 'lg' && (l.phase === 'idle' || (l.phase === 'done' && !l.selfOff) || l.phase === 'paused' || l.phase === 'error') && can('powerOff')) out.push('powerOff');
  return out;
}

export const family: ApplianceFamily = {
  id: 'laundry', profiles: [LG_WASHER, SAMSUNG_DRYER],
  tileLine(registry, instance, t, lang) { const l = readLaundry(registry, instance, t); return l ? tileOf(l, t, lang) : null; },
  // the phone's narrow tile cut «Розетка выкл…»: its short form, the sheet says the whole of it
  tileShort(registry, instance, t) { const l = readLaundry(registry, instance, t); return l?.phase === 'plugOff' ? t('laundry.plugOffShort' as Key) : null; },
  tileSilent(registry, instance) { const l = readLaundry(registry, instance, null); return !!l && laundrySilent(l); },
  // AP-21 (audit 06.12.2026): a machine that reports an error is on the house's strip, in its sheet's words
  alert(registry, instance, t, lang) { const l = readLaundry(registry, instance, t); if (!l || l.phase !== 'error') return null; const line = lineOf(l, t, lang); return `${machineName(registry, instance) ?? t(`laundry.kind.${l.machine}` as Key)}: ${line ? line.charAt(0).toLowerCase() + line.slice(1) : t('laundry.error' as Key).toLowerCase()}`; },
};
/** The main entities of the laundry cards that rest (switched off at the body, their entities silent on a resting plug): the house's «без
 * связи» and «Внимание» leave them out, as they leave out the air fryer off at its body (ui/app.tsx `resting`). */
export function laundryResting(reg: Registry, views: Array<{ profile: Pick<Profile, 'card' | 'anchor'>; instance: Pick<ProfileInstance, 'profileId' | 'bindings'>; incomplete?: string[] }>): string[] {
  return views.filter(v => v.profile.card === 'laundry' && !v.incomplete?.length).flatMap(v => { const l = readLaundry(reg, v.instance, null); const id = v.instance.bindings[v.profile.anchor ?? '']; return (l?.resting || l?.phase === 'plugOff') && id ? [id] : []; }); /* its plug is off: switched off, not «без связи» */
}
