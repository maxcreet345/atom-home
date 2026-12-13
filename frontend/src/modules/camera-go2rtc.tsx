import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ModuleDef, ModuleSheetProps } from './types.ts';
import { cameraGo2rtcSpec, CAMERA_CONTROL_ROLES } from './catalog.ts';
import { cameraClaims, cameraTileState, sdStatusLabel, stageFullscreen, type StageFullscreen } from './camera-state.ts';
import { Icon } from '../ui/primitives.tsx';
import { ProductPhoto, usePhoto } from '../ui/photo.tsx';
import { Switch } from '../ui/cards.tsx';
import { SettingRow, SliderRow, type Runner } from '../ui/sheet.tsx';
import { entityActions, type Action } from '../runtime/actions.ts';
import type { EntityRef, HomeDevice } from '../model/discover.ts';
import { domainOf, type Registry } from '../model/registry.ts';
import type { T, Key } from '../i18n/index.ts';
import { num, roomBeside, type Lang } from '../ui/format.ts';
import { Go2rtcView } from './go2rtc-view.tsx';
import { useEventFeed, ClipStage, FeedList, ArchiveGrid, ArchiveHead } from './event-feed.tsx';

/** A module entity as the sheet rows expect it (name from HA, no kind). */
function refOf(registry: Registry, id: string | undefined): EntityRef | null {
  if (!id) return null; const s = registry.states[id]; if (!s) return null;
  const a = s.attributes;
  return { id, domain: domainOf(id), deviceClass: typeof a.device_class === 'string' ? a.device_class : null, name: typeof a.friendly_name === 'string' ? a.friendly_name : id, kind: null, state: s.state, attributes: a, unit: typeof a.unit_of_measurement === 'string' ? a.unit_of_measurement : null, available: s.state !== 'unavailable', lastChanged: s.last_changed };
}
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Settings-style select row with the module's own option labels. */
function SelectRow({ action, labels, device, runner, disabled, icon, color }: { action: Action; labels: (o: string) => string; device: HomeDevice; runner: Runner; disabled: boolean; icon: string; color: string }) {
  const name = String(action.label);
  return <div className="ah-row hm-setting"><span className="ah-row-icon" style={`--tile:${color}`}><Icon name={icon} size={18} /></span><span className="ah-row-text"><strong>{name}</strong></span>
    <select value={String(action.current ?? '')} disabled={disabled} aria-label={name} onChange={e => void runner.run(device, action, (e.target as HTMLSelectElement).value)}>{!(action.options ?? []).includes(String(action.current ?? '')) && <option value="">—</option>}{(action.options ?? []).map(o => <option value={o}>{labels(o)}</option>)}</select></div>;
}
const Title = ({ children }: { children: ComponentChildren }) => <div className="ah-row at-cam-title"><small>{children}</small></div>;
const KV = ({ k, v }: { k: string; v: ComponentChildren }) => <div className="at-cam-kv"><span>{k}</span><small>{v}</small></div>;

/** The camera sheet, shared by the Xiaomi C700 (MIoT roles) and the Imou Ranger (cloud roles: shutter, pan and tilt, presets, switches): one layout, the roles a camera has decide its rows. */
/** SC-32 (audit 06.12.2026): closing the lens says what it means, as the siren's and the restart's questions do */
const LENS_ASK = { ask: 'fx.ask.closeLens' as Key, askYes: 'module.camera.closeLens' as Key };
export function CameraSheet({ device: shown, registry, entities, options, host, t, lang, runner: baseRunner, onClose, room, stage, wide }: ModuleSheetProps) {
  const own = usePhoto(shown.primary.id), shot = shown.photo ?? own; // the camera's own product photo in the head, when the house has set one
  const [page, setPage] = useState<'main' | 'settings' | 'archive'>('main');
  const [note, setNote] = useState('');
  const stageRef = useRef<HTMLDivElement>(null);
  const tx = (k: string) => t(k as Key);
  // Events and recordings (snapshots + 12 s clips on the doorbell's ring and motion) under /media/<dir>.
  const mediaDir = options.mediaDir && /^[\w-]{1,40}$/.test(options.mediaDir) ? options.mediaDir : 'camera';
  const feed = useEventFeed(host, { ring: entities.ring, motion: entities.motionEvent }, mediaDir, entities.ring ? registry.states[entities.ring]?.state : undefined, () => setNote(t('module.doorbell.clipFail')));
  const ref = (role: string) => refOf(registry, entities[role]);
  const act = (role: string, label: string): Action | null => {
    const r = ref(role); if (!r) return null;
    const a = entityActions(r)[0] ?? (r.domain === 'light' ? ({ id: 'toggle', label, kind: 'toggle', domain: 'light', service: 'toggle', entityId: r.id, confirm: false, risk: 'normal', current: r.state === 'on' } satisfies Action) : null);
    return a ? { ...a, label } : null;
  };
  // Imou's cloud is not polled (a quota of 30 000 requests a month): its entity is read 3 s and 12 s after a command HAS GONE OUT — not after the tap.
  // A command that waits for «Выполнить», was cancelled or was dropped as a double tap asks the cloud nothing; the confirmed one is read after it is sent
  // (the shell sends it past this wrapper, so the moment is the device's busy mark going out).
  const cloud = new Set(registry.entities.filter(e => e.platform === 'imou').map(e => e.entity_id));
  const awaited = useRef<string | null>(null), wasBusy = useRef(false), hostRef = useRef(host); hostRef.current = host;
  const pollCloud = (id: string) => { for (const ms of [3000, 12000]) setTimeout(() => void hostRef.current.call('homeassistant', 'update_entity', { entity_id: id }).catch(() => undefined), ms); };
  const runner: Runner = { busy: baseRunner.busy, async run(d, a, v) {
    if (!cloud.has(a.entityId)) { awaited.current = null; return baseRunner.run(d, a, v); }
    if (a.confirm) { awaited.current = a.entityId; return baseRunner.run(d, a, v); } // only the question opens now
    awaited.current = null;
    if (!baseRunner.busy.has(d.key) && hostRef.current.online) pollCloud(a.entityId); // not for a second tap that is dropped, nor off the line
    return baseRunner.run(d, a, v);
  } };
  const sheetBusy = baseRunner.busy.has(shown.key);
  useEffect(() => {
    if (!wasBusy.current && sheetBusy && awaited.current) { pollCloud(awaited.current); awaited.current = null; } // the confirmed command is going out now
    wasBusy.current = sheetBusy;
  }, [sheetBusy]);
  const privacy = ref('privacy'), power = ref('power');
  // the shutter (Imou: on = lens closed) or the power switch (C700: off = lens closed)
  const closed = privacy ? privacy.state === 'on' : !!power && (power.state === 'off' || !power.available) /* owner 13.12.2026: the C700's switch goes silent while the lens is closed */, off = privacy ? !privacy.available : !power || !power.available;
  // the Imou's local stream goes away while its shutter is closed: its settings still work through the cloud
  const device: HomeDevice = privacy ? { ...shown, primary: { ...shown.primary, available: privacy.available } } : shown;
  const busy = runner.busy.has(device.key);
  // SC-23 (audit 02.12.2026): what the switch rows already do — a camera whose own entity does not answer (the C700 with its lens closed) takes no
  // setting from a list or a mode button either; the Imou's settings stay free behind a closed shutter (its cloud answers)
  const dead = off || !device.primary.available;
  const roomShown = roomBeside(device.name, room);
  const hasControls = CAMERA_CONTROL_ROLES.some(r => entities[r.role]) || !!entities.privacy;
  const night = act('night', tx('module.camera.night')), hdr = act('hdr', tx('module.camera.hdr'));
  const nightLabel = (o: string) => ({ on: tx('module.camera.night.always'), off: tx('module.camera.night.never'), auto: tx('module.camera.night.auto') } as Record<string, string>)[o.toLowerCase()] ?? o;
  const onOffAuto = (o: string) => ({ 'выкл': t('mode.off'), off: t('mode.off'), 'вкл': t('state.on'), on: t('state.on'), 'авто': t('mode.auto'), auto: t('mode.auto') } as Record<string, string>)[o.toLowerCase()] ?? o;
  const sens = (o: string) => ({ low: tx('module.camera.sens.low'), middle: tx('module.camera.sens.middle'), medium: tx('module.camera.sens.middle'), high: tx('module.camera.sens.high') } as Record<string, string>)[o.toLowerCase()] ?? o;
  const rec = (o: string) => ({ 'no record': tx('module.camera.rec.none'), 'motion record': tx('module.camera.rec.motion'), 'all record': tx('module.camera.rec.all') } as Record<string, string>)[o.toLowerCase()] ?? o;
  const powerAction: Action | null = privacy ? { id: 'toggle', label: closed ? tx('module.camera.openLens') : tx('module.camera.closeLens'), kind: 'toggle', domain: 'switch', service: closed ? 'turn_off' : 'turn_on', entityId: privacy.id, confirm: !closed, risk: 'security', ...(closed ? {} : LENS_ASK) } : power ? { id: 'toggle', label: closed ? tx('module.camera.openLens') : tx('module.camera.closeLens'), kind: 'toggle', domain: 'switch', service: closed ? 'turn_on' : 'turn_off', entityId: power.id, confirm: !closed, risk: 'security', ...(closed ? {} : LENS_ASK) } : null;
  const pic = typeof device.primary.attributes.entity_picture === 'string' ? device.primary.attributes.entity_picture : null;
  const snapshot = async () => {
    if (!pic) return; setNote('');
    try {
      const r = await fetch(pic + (pic.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status));
      const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = `${device.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${stamp()}.jpg`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      setNote(tx('module.camera.snapshotSaved'));
    } catch { setNote(tx('module.camera.snapshotFail')); }
  };
  // ST-08: the stage full screen; the first Escape leaves only it (the shell), and the keyboard comes back to «Во весь экран»
  const full = useRef<StageFullscreen | null>(null);
  useEffect(() => () => full.current?.stop(), []);
  const fullscreen = (e: Event) => { const el = stageRef.current; if (el) (full.current ??= stageFullscreen()).open(el, e.currentTarget as HTMLElement | null); };
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(''), 4000); return () => clearTimeout(id); }, [note]);
  const toggleRow = (role: string, label: string, icon: string, color: string, sub?: string) => { const a = act(role, label); return a ? <SettingRow device={device} action={a} runner={runner} t={t} lang={lang} icon={icon} color={color} /> : null; };
  const selectRow = (role: string, label: string, labels: (o: string) => string, icon = 'more'): ComponentChildren => { const a = act(role, label); return a && a.kind === 'select' ? <SelectRow action={a} labels={labels} device={device} runner={runner} disabled={busy || dead} icon={icon} color="#8e8e93" /> : null; };
  const sliderRow = (role: string, label: string, unit?: string) => { const a = act(role, label); return a && a.kind === 'number' ? <SliderRow device={device} action={unit ? { ...a, unit } : a} runner={runner} t={t} lang={lang} /> : null; };
  const rotation = ref('rotation'), flipped = !!rotation && Number(rotation.state) >= 90;
  const flipAction: Action | null = rotation ? { id: 'value', label: tx('module.camera.flip'), kind: 'number', domain: 'number', service: 'set_value', entityId: rotation.id, confirm: false, risk: 'normal' } : null;
  const info = ref('info')?.attributes ?? {}, funcDev = registry.devices.find(d => d.id === registry.entities.find(e => e.entity_id === (entities.power ?? entities.privacy))?.device_id);
  const press = (role: string, label: string, confirm = false): Action | null => entities[role] && registry.states[entities[role]!] ? { id: role === 'reboot' ? 'reboot' : 'press', label, kind: 'button', domain: 'button', service: 'press', entityId: entities[role]!, confirm, risk: confirm ? 'security' : 'normal' } : null;
  const ir = act('ir', tx('module.camera.night')), wdr = act('wdr', 'WDR'), irOn = ir?.current === true, wdrOn = wdr?.current === true;
  const sirenRef = ref('siren'), sirenAction: Action | null = sirenRef ? { id: 'siren', label: tx('module.imou.sirenOn'), kind: 'button', domain: 'siren', service: 'turn_on', entityId: sirenRef.id, confirm: true, risk: 'security' } : null;
  const preset = act('preset', tx('module.imou.preset')), presets = (preset?.options ?? []).filter(o => o !== 'select_collection_point');
  const pad = entities.ptzUp || entities.ptzLeft ? <div className="at-cam-pad" role="group" aria-label={tx('module.imou.ptz')}>{([['ptzUp', 'up'], ['ptzLeft', 'left'], ['ptzRight', 'right'], ['ptzDown', 'down']] as const).map(([role, dir]) => { const a = press(role, tx(`module.imou.ptz.${dir}`)); return a ? <button type="button" className={`at-cam-pad-btn is-${dir}`} aria-label={String(a.label)} disabled={busy || off || closed} onClick={() => void runner.run(device, a)}><Icon name="next" size={22} /></button> : null; })}<span className="at-cam-pad-hub" aria-hidden="true"><Icon name="camera" size={18} /></span></div> : null;
  const buttonRow = (a: Action | null, icon: string, color: string) => a ? <div className="ah-row hm-setting"><span className="ah-row-icon" style={`--tile:${color}`}><Icon name={icon} size={18} /></span><span className="ah-row-text"><strong>{String(a.label)}</strong></span><button type="button" className="hm-pill" disabled={busy || off} aria-label={`${String(a.label)}: ${t('action.press')}`} /* SC-16: three «Нажать» told apart, the siren among them */ onClick={() => void runner.run(device, a)}>{t('action.press')}</button></div> : null;
  const codec = info['p2p_stream.video_codec'] === 1 ? 'H.265' : info['p2p_stream.video_codec'] === 0 ? 'H.264' : null, audio = ({ 0: 'G711A', 1: 'AAC', 2: 'OPUS', 3: 'PCM' } as Record<number, string>)[Number(info['p2p_stream.audio_codec'])], res = ({ 1: '480p', 3: '1080p', 9: '4K' } as Record<number, string>)[Number(info['p2p_stream.resolution_types'])];
  const sd = ref('sdStatus'), sdFree = ref('sdFree'), sdUsed = ref('sdUsed'), hasCard = !!sd && sd.state.toLowerCase() === 'normal';
  const mb = (r: EntityRef | null) => r && Number.isFinite(Number(r.state)) && Number(r.state) > 0 ? `${num(Number(r.state) / 1024, lang, 1)} GB` : '—';

  const headBtns = <div className="at-cam-head-btns">{page !== 'main' && wide && <button type="button" className="hm-icon-btn" aria-label={t('ui.back')} onClick={() => setPage('main')}><Icon name="back" size={22} /></button>}{hasControls && page === 'main' && <button type="button" className="hm-icon-btn at-cam-gear" aria-label={tx('module.camera.settings')} onClick={() => setPage('settings')}><Icon name="gear" size={20} /></button>}<button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}>×</button></div>;
  const head = page === 'main' || wide
    ? <div className="hm-sheet-head"><span className="hm-sheet-photo"><ProductPhoto src={shot} eager><Icon name="camera" size={30} /></ProductPhoto></span><div><small>{t('kind.camera')}{roomShown ? ` · ${roomShown}` : ''}</small><h2>{device.name}</h2></div>{!wide && headBtns}</div>
    : <div className="hm-sheet-head"><button type="button" className="hm-icon-btn" aria-label={t('ui.back')} onClick={() => setPage('main')}><Icon name="back" size={22} /></button><div><small>{device.name}</small><h2>{tx('module.camera.settings')}</h2></div>{headBtns}</div>;
  const cycle = (a: Action) => { const opts = a.options ?? []; const i = opts.indexOf(String(a.current ?? '')); return opts[(i + 1) % opts.length]; };
  const nightNowLabel = night && night.kind === 'select' && night.current ? nightLabel(String(night.current)) : null, hdrNowLabel = hdr && hdr.kind === 'select' && hdr.current ? onOffAuto(String(hdr.current)) : null;
  const video = <>
    <div className={`hm-camera-frame at-camera-stage at-cam-stage ${feed.playing ? 'is-clip at-door-stage' : ''}`} ref={stageRef}>{feed.playing ? <ClipStage feed={feed} t={t} lang={lang} motionLabel={entities.ring ? undefined : t('cams.kind.motion')} /> : stage ?? <div className="hm-camera-wait"><Icon name="camera" size={32} /><span>{device.primary.available ? t('state.idle') : tx('module.camera.noLink')}</span></div>}</div>
    <div className="at-cam-tools">
      <button type="button" className="at-cam-tool at-cam-snapshot" disabled={!pic || closed} onClick={() => void snapshot()}><b><Icon name="camera" size={22} /></b>{tx('module.camera.tool.snapshot')}</button>
      <button type="button" className="at-cam-tool" disabled title={tx('module.camera.tool.talkLater')}><b><Icon name="sensor" size={22} /></b>{tx('module.camera.tool.talk')}</button>
      <button type="button" className="at-cam-tool at-cam-full" disabled={!stage} onClick={fullscreen}><b><Icon name="panel" size={22} /></b>{tx('module.camera.tool.fullscreen')}</button>
      {powerAction && <button type="button" className={`at-cam-tool at-cam-lens ${closed ? '' : 'is-on'}`} disabled={busy || off} onClick={() => void runner.run(device, powerAction)}><b><Icon name="power" size={22} /></b>{String(powerAction.label)}</button>}
      {night && night.kind === 'select' && <button type="button" className={`at-cam-tool at-cam-night ${String(night.current).toLowerCase() !== 'off' ? 'is-on' : ''}`} disabled={busy || dead} title={tx('module.camera.tool.cycle')} onClick={() => void runner.run(device, night, cycle(night))}><b><Icon name="motion" size={22} /></b>{tx('module.camera.night')}<small>{nightNowLabel}</small></button>}
      {ir && <button type="button" className={`at-cam-tool at-cam-night ${irOn ? 'is-on' : ''}`} disabled={busy || off} aria-pressed={irOn} onClick={() => void runner.run(device, ir, !irOn)}><b><Icon name="motion" size={22} /></b>{tx('module.camera.night')}<small>{irOn ? t('state.on') : t('mode.off')}</small></button>}
      {wdr && <button type="button" className={`at-cam-tool at-cam-hdr ${wdrOn ? 'is-on' : ''}`} disabled={busy || off} aria-pressed={wdrOn} onClick={() => void runner.run(device, wdr, !wdrOn)}><b>WDR</b><small>{wdrOn ? t('state.on') : t('mode.off')}</small></button>}
      {hdr && hdr.kind === 'select' && <button type="button" className={`at-cam-tool at-cam-hdr ${/^(выкл|off)$/i.test(String(hdr.current)) ? '' : 'is-on'}`} disabled={busy || dead} title={tx('module.camera.tool.cycle')} onClick={() => void runner.run(device, hdr, cycle(hdr))}><b>HDR</b><small>{hdrNowLabel}</small></button>}
    </div>
    {note && <p className="at-feeder-note at-cam-note" role="status">{note}</p>}
  </>;
  const main = <>
    {(entities.ring || entities.motionEvent) && <FeedList feed={feed} t={t} lang={lang} onArchive={() => setPage('archive')} rings={!!entities.ring} motionLabel={entities.ring ? undefined : t('cams.kind.motion')} />}
    {(entities.tracking || entities.petTracking || entities.cruise || pad || entities.motionTracking) && <div className="ah-rows"><Title>{tx('module.camera.group.ptz')}</Title>{pad}{preset && (presets.length ? <SelectRow action={{ ...preset, options: presets }} labels={o => o} device={device} runner={runner} disabled={busy || off || closed} icon="rooms" color="#0a84ff" /> : pad ? <p className="at-cam-hint">{tx('module.imou.presetNone')}</p> : null)}{toggleRow('motionTracking', tx('module.imou.motionTracking'), 'motion', '#0a84ff')}{toggleRow('tracking', tx('module.camera.tracking'), 'person', '#0a84ff')}{toggleRow('petTracking', tx('module.camera.petTracking'), 'paw', '#0a84ff')}{toggleRow('cruise', tx('module.camera.cruise'), 'vacuum', '#0a84ff')}</div>}
    {(entities.motion || entities.aiHuman) && <div className="ah-rows"><Title>{tx('module.camera.group.detection')}</Title>{toggleRow('motion', tx('module.camera.motion'), 'motion', '#30d158')}{selectRow('motionSens', tx('module.camera.motionSens'), sens)}{sliderRow('alarmInterval', tx('module.camera.alarmInterval'), tx('module.camera.min'))}
      {entities.aiHuman && <Title>{tx('module.camera.group.ai')}</Title>}{toggleRow('aiHuman', tx('module.camera.ai.human'), 'person', '#30d158')}{toggleRow('aiMotion', tx('module.camera.ai.motion'), 'motion', '#30d158')}{selectRow('moveSens', tx('module.camera.moveSens'), sens)}{toggleRow('aiPet', tx('module.camera.ai.pet'), 'paw', '#30d158')}{toggleRow('aiFace', tx('module.camera.ai.face'), 'person', '#30d158')}{toggleRow('aiBabycry', tx('module.camera.ai.babycry'), 'sensor', '#30d158')}{toggleRow('aiSound', tx('module.camera.ai.sound'), 'media', '#30d158')}{selectRow('soundSens', tx('module.camera.soundSens'), sens)}</div>}
    {(entities.volume || entities.mute) && <div className="ah-rows"><Title>{tx('module.camera.group.sound')}</Title>{sliderRow('volume', tx('module.camera.volume'), '%')}{toggleRow('mute', tx('module.camera.mute'), 'media', '#30d158')}</div>}
  </>;
  const settings = <>
    {(entities.watermark || entities.distortion || entities.rotation || entities.colorNight || entities.indicator || entities.flip) && <div className="ah-rows"><Title>{tx('module.camera.group.image')}</Title>{toggleRow('flip', tx('module.camera.flip'), 'rooms', '#7b74d8')}{toggleRow('watermark', tx('module.camera.watermark'), 'more', '#7b74d8')}{toggleRow('distortion', tx('module.camera.distortion'), 'settings', '#7b74d8')}
      {rotation && flipAction && <div className="ah-row hm-setting"><span className="ah-row-icon" style="--tile:#7b74d8"><Icon name="rooms" size={18} /></span><span className="ah-row-text"><strong>{tx('module.camera.flip')}</strong></span><Switch on={flipped} pending={busy} disabled={off} label={tx('module.camera.flip')} onToggle={() => void runner.run(device, flipAction, flipped ? 0 : 180)} /></div>}
      {toggleRow('colorNight', tx('module.camera.colorNight'), 'light', '#7b74d8')}{toggleRow('indicator', tx('module.camera.indicator'), 'light', '#7b74d8')}</div>}
    {(entities.recording || entities.sdStatus) && <div className="ah-rows"><Title>{tx('module.camera.group.storage')}</Title>{selectRow('recording', tx('module.camera.recording'), rec, 'settings')}{sd && <KV k={tx('module.camera.sdCard')} v={sdStatusLabel(sd.state, tx)} />}{(sdFree || sdUsed) && <KV k={tx('module.camera.sdSpace')} v={hasCard ? `${mb(sdFree)} / ${mb(sdUsed)}` : '— / —'} />}</div>}
    {(entities.promptSound || entities.audioRec || entities.alarmSiren || sirenAction) && <div className="ah-rows"><Title>{tx('module.imou.group.sound')}</Title>{toggleRow('promptSound', tx('module.imou.promptSound'), 'speaker', '#30d158')}{toggleRow('audioRec', tx('module.imou.audioRec'), 'mic', '#30d158')}{toggleRow('alarmSiren', tx('module.imou.alarmSiren'), 'bell', '#ff9f0a')}{buttonRow(sirenAction, 'bell', '#ff3b30')}</div>}
    <div className="ah-rows"><Title>{t('ui.diagnostics')}</Title>
      {(funcDev?.model || device.model) && <KV k={t('ui.model')} v={[funcDev?.manufacturer ?? device.manufacturer, funcDev?.model ?? device.model].filter(Boolean).join(' · ')} />}
      {typeof info.lan_ip === 'string' && <KV k={tx('module.camera.diag.ip')} v={info.lan_ip} />}
      {typeof info.mac === 'string' && <KV k="MAC" v={info.mac} />}
      {(codec || audio || res) && <KV k={tx('module.camera.diag.codec')} v={[codec, res, audio].filter(Boolean).join(' · ')} />}
      <KV k={tx('module.camera.diag.stream')} v={entities.hd ? tx('module.imou.streams') : `${options.stream ?? 'auto'}${options.streamHd ? ` · HD ${options.streamHd}` : ''}`} />
      {ref('cloudStatus') && <KV k={tx('module.imou.cloudStatus')} v={ref('cloudStatus')!.state} />}
      {buttonRow(press('syncTime', tx('module.imou.syncTime')), 'clock', '#8e8e93')}{buttonRow(press('reboot', tx('module.imou.reboot'), true), 'power', '#ff9f0a')}
    </div>
  </>;
  const archive = <ArchiveGrid feed={feed} t={t} lang={lang} onPlayed={() => { if (!wide) setPage('main'); }} />;
  const archiveHead = <ArchiveHead feed={feed} t={t} title={device.name} onBack={() => setPage('main')} onClose={wide ? undefined : onClose} rings={!!entities.ring} />;
  if (wide) return <div className="hm-sheet-body ah-sheet at-cam is-split" data-kind="camera" data-page={page}>
    <div className="at-cam-left">{head}{video}</div>
    <div className="at-cam-right">{page === 'archive' ? <>{archiveHead}{archive}</> : <>{headBtns}{page === 'main' ? main : <><h3 className="at-cam-h3">{tx('module.camera.settings')}</h3>{settings}</>}</>}</div>
  </div>;
  if (page === 'archive') return <div className="hm-sheet-body ah-sheet at-cam" data-kind="camera" data-page="archive">{archiveHead}{archive}</div>;
  return <div className="hm-sheet-body ah-sheet at-cam" data-kind="camera" data-page={page}>{head}{page === 'main' ? <>{video}{main}</> : settings}</div>;
}

/** Live MSE video from the go2rtc add-on in place of the camera's still image; HD/SD switch when a second stream is configured. The sheet draws the camera's functions (Xiaomi MIoT roles). */
export const cameraGo2rtc: ModuleDef = {
  ...cameraGo2rtcSpec,
  Card: () => null,
  claims: cameraClaims,
  tileState: (registry, entities, t) => cameraTileState(registry.states, entities, k => t(k as Key)),
  Sheet: CameraSheet,
  Player: ({ entities, options, host, t, mode, poster, camera, paused }) => <Go2rtcView options={options} host={host} t={t} mode={mode} poster={poster} webrtcEntity={entities.camera} camera={camera} paused={paused} />,
};
