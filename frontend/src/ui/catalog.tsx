/* «＋ Добавить карточку» (book/06-dashboards/platform-2026/PROMPT-CARD-CATALOG.md): the installer finds a card by its name or by «category → make»,
 * picks the house's own device and the entities of the card's fields, sees the tile and the sheet on the house's data, names it, puts it in a room,
 * on Home or both, and adds it. Opening, the preview and saving send no command: the preview is drawn inert, on a host that refuses every call. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from './primitives.tsx';
import type { Registry } from '../model/registry.ts';
import type { HouseConfig } from '../model/config.ts';
import type { Room } from '../model/discover.ts';
import { NO_ROOM } from '../model/discover.ts';
import type { T, Key } from '../i18n/index.ts';
import { num, type Lang } from './format.ts';
import { unavailable } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import { AccessoryTile, ThermostatTile, ClockTile as PlainClockTile } from './cards.tsx';
import { DeviceSheet, type Runner } from './sheet.tsx';
import { HeatingTile, HeatingPanel } from './heating.tsx';
import { Ask, type Question } from './setup.tsx';
import { readHeating } from '../model/heating.ts';
import { heatLayoutOf } from '../model/heating-layout.ts';
import { MODULES } from '../modules/index.ts';
import { readVacuum } from '../model/vacuum.ts';
import { VacuumTile } from './vacuum.tsx';
import { CameraTile } from './camera-tile.tsx';
import { familyOf } from '../appliances/profiles.ts';
import { applianceUi } from '../appliances/index.ts';
import { pageable as canPage,
  CATEGORIES, PROFILES, parameterChoices, tellModule, untellModule, type ModuleUndo, brandsOf, candidates, anchorRoom, defaultPlacement, devicesFor, likelyBindings, foundHere, instanceView, moduleDevice, moduleMatch, newInstanceId, ofDevice, profileById, searchProfiles, selfDrawn, suggestBindings, suggestRoom,
  type Category, type Place, type Profile, type ProfileInstance, type RoleSpec, type InstanceRoom, PAGE_PLACES, type PagePlace } from '../model/card-catalog.ts';

export interface CatalogProps { registry: Registry; config: HouseConfig; rooms: Room[]; t: T; lang: Lang; host: Host;
  /** opened from a room: its devices come first, the card goes to that room */ roomId?: string | null;
  /** opened from a page of the panel («Свет», «Энергия»…): the card goes onto that page */ page?: PagePlace | null;
  /** opened from «Главная»: the card goes there when it can stand there */ fromHome?: boolean;
  /** an instance to edit (replace a binding, move, remove) */ editId?: string | null;
  /** saves the edit on the settings as they are at that moment; answers whether the house has it */ save: (fn: (c: HouseConfig) => void) => Promise<boolean>;
  onClose: () => void; profiles?: Profile[];
  /** the shell's toast for good news: the sheet closes after a save, so «Карточка добавлена» / «Карточка убрана · Вернуть» is said there */ tell?: (text: string, undo?: { label: string; run: () => void }) => void }
type Tab = 'found' | 'all';
/** A host the preview draws on: it reads the house, and refuses every command (the form is never a remote control). */
const previewHostOf = (host: Host): Host => ({ ...host, call: () => Promise.reject(new Error('preview')), airStart: undefined, airStop: undefined, admin: false } as Host);
const noRunner: Runner = { run: async () => false, busy: new Set() };
const ck = (t: T, k: string, p?: Record<string, string | number>) => t(`cat.${k}` as Key, p);

/** A new card's form as it was left, by profile, until the page is reloaded: «×», Escape, «Назад» of the browser, the arrow back and a tap
 * beside the sheet all close the form, and what was chosen and typed waits for the next time the same card is opened. */
type CardDraft = { deviceId?: string; bindings: Record<string, string>; rooms: InstanceRoom[]; name: string; room: string; placed: Place[] | null; roomTouched: boolean; opts: Record<string, string> };
const drafts = new Map<string, CardDraft>();
export function CardCatalog(props: CatalogProps) {
  const { config, editId } = props, list = props.profiles ?? PROFILES;
  const editing = editId ? config.profileInstances?.[editId] : undefined;
  const [picked, setPicked] = useState<Profile | null>(() => editing ? profileById(editing.profileId, list) : null), [round, setRound] = useState(0);
  if (picked) return <CardForm key={`${picked.id}:${round}`} {...props} profile={picked} instanceId={editing ? editId! : null} onBack={editing ? props.onClose : () => setPicked(null)} onRestart={() => { drafts.delete(picked.id); setRound(r => r + 1); }} />;
  return <CatalogList {...props} list={list} onPick={setPicked} />;
}
function CatalogList({ registry, rooms, t, roomId, page, onClose, list, onPick }: CatalogProps & { list: Profile[]; onPick: (p: Profile) => void }) {
  const [tab, setTab] = useState<Tab>('found'), [q, setQ] = useState(''), [cat, setCat] = useState<Category | null>(null), [brand, setBrand] = useState<string | null>(null);
  const title = (p: Profile) => t(p.titleKey as Key);
  const found = useMemo(() => new Map(list.map(p => [p.id, foundHere(registry, p)])), [registry, list]);
  const hits = searchProfiles(q, title, { category: cat, brand }, list).filter(p => tab === 'all' || q.trim() || found.get(p.id));
  // from a room: what stands in it first
  const inRoom = (p: Profile) => !!roomId && devicesFor(registry, p).some(d => d.areaId === roomId);
  const sorted = [...hits].sort((a, b) => Number(inRoom(b)) - Number(inRoom(a)) || Number(found.get(b.id)) - Number(found.get(a.id)));
  const roomName = roomId ? rooms.find(r => r.id === roomId)?.name : null;
  return <div className="hm-sheet-body at-cards" data-step="list">
    <div className="hm-sheet-head"><span className="hm-sheet-photo"><Icon name="more" size={26} /></span><div><small>{roomName ? ck(t, 'forRoom', { room: roomName }) : page ? t(`section.${page}` as Key) /* SETUP-09: opened from «Свет», the card goes onto «Свет» */ : ck(t, 'forHome')}</small><h2>{ck(t, 'title')}</h2></div><button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}>×</button></div>
    <label className="at-search-wrap at-cards-search"><span className="at-vh">{ck(t, 'search')}</span><input type="search" className="at-search" aria-label={ck(t, 'search')} placeholder={ck(t, 'searchHint')} enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck={false} value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} /></label>
    <div className="hm-range-tabs at-cards-tabs" role="group" aria-label={ck(t, 'title')}>{(['found', 'all'] as Tab[]).map(id => <button type="button" aria-pressed={tab === id} className={tab === id ? 'is-active' : ''} data-tab={id} onClick={() => setTab(id)}>{ck(t, `tab.${id}`)}</button>)}</div>
    <div className="hm-chips at-cards-cats" role="group" aria-label={ck(t, 'category')}>{CATEGORIES.map(c => <button type="button" data-category={c} aria-pressed={cat === c} className={cat === c ? 'is-active' : ''} onClick={() => { setCat(cat === c ? null : c); setBrand(null); }}>{ck(t, `cat.${c}`)}</button>)}</div>
    {cat && brandsOf(cat, list).length > 0 && <div className="hm-chips at-cards-brands" role="group" aria-label={ck(t, 'brand')}><button type="button" aria-pressed={!brand} className={!brand ? 'is-active' : ''} onClick={() => setBrand(null)}>{ck(t, 'brand.all')}</button>{brandsOf(cat, list).map(b => <button type="button" data-brand={b} aria-pressed={brand === b} className={brand === b ? 'is-active' : ''} onClick={() => setBrand(b)}>{b}</button>)}</div>}
    <div className="hm-rows at-cards-list">{sorted.map(p => { const n = devicesFor(registry, p).length, here = found.get(p.id);
      return <button type="button" className="hm-row at-cards-item" data-profile={p.id} data-found={here ? 'yes' : 'no'} onClick={() => onPick(p)}>
        <span className="hm-thumb"><Icon name={p.icon ?? (p.category === 'heating' ? 'heating' : 'air')} size={22} /></span>
        <span className="hm-row-text"><strong>{title(p)}</strong><small>{[ck(t, `cat.${p.category}`), p.brand].filter(Boolean).join(' · ')}{p.models.length ? ` · ${p.models.join(', ')}` : ''}</small>
          <small className={here ? 'at-cards-ok' : 'at-cards-miss'}>{inRoom(p) ? ck(t, 'inThisRoom') : here ? (n ? ck(t, 'foundN', { n }) : ck(t, 'foundScheme')) : p.integration ? ck(t, 'needIntegration', { name: p.integration.name }) : ck(t, 'notFound')}</small></span>
        <Icon name="next" size={18} /></button>; })}
      {sorted.length === 0 && <p className="hm-muted at-cards-empty" role="status">{q.trim() ? ck(t, 'nothing', { q: q.trim() }) : ck(t, 'nothingHere')}</p>}</div>
  </div>;
}
// ---- the form of one card ----
function CardForm({ registry, config, rooms, t, lang, host, roomId, page, fromHome, save, onClose, onBack, profile, instanceId, profiles, tell, onRestart }: CatalogProps & { profile: Profile; instanceId: string | null; onBack: () => void; /** forget the kept draft and start the form again */ onRestart?: () => void }) {
  const list = profiles ?? PROFILES, editing = instanceId ? config.profileInstances?.[instanceId] : undefined;
  // a new card left half-done before: the form starts from it (an edit always starts from the saved card)
  const [kept] = useState<CardDraft | undefined>(() => editing ? undefined : drafts.get(profile.id));
  const devices = useMemo(() => devicesFor(registry, profile), [registry, profile]);
  // a device that already has a card is not offered first: one appliance, one card
  const takenBy = (id: string) => Object.entries(config.profileInstances ?? {}).some(([k, i]) => k !== instanceId && i.deviceId === id);
  const free = devices.filter(d => !takenBy(d.id));
  const modDev = useMemo(() => moduleDevice(registry, profile), [registry, profile]);
  const firstDevice = editing?.deviceId ?? (modDev && !takenBy(modDev) ? modDev : undefined) ?? (free.length === 1 && devices.length === 1 ? free[0].id : free.find(d => roomId && d.areaId === roomId)?.id ?? (free.length === 1 ? free[0].id : undefined));
  const [deviceId, setDeviceId] = useState<string | undefined>(kept ? kept.deviceId : firstDevice);
  // what the house already told the module (its settings): the card starts from it, and an edit sees a change made there since (never undoes it)
  const told = (dev?: string): Record<string, string> => { const ents = profile.module ? config.modules[profile.module]?.entities ?? {} : {}; return Object.fromEntries(profile.roles.map(r => [r.id, ents[r.id]]).filter((x): x is [string, string] => !!x[1] && !!registry.states[x[1]] && ofDevice(registry, profile, x[1], dev))); };
  const [bindings, setBindings] = useState<Record<string, string>>(() => kept ? { ...kept.bindings } : editing ? { ...editing.bindings, ...told(editing.deviceId) } : { ...suggestBindings(registry, profile, firstDevice), ...told(firstDevice) });
  const [roomsDraft, setRooms] = useState<InstanceRoom[]>(() => kept ? kept.rooms.map(r => ({ ...r, bindings: { ...r.bindings } })) : editing?.rooms ? editing.rooms.map(r => ({ ...r, bindings: { ...r.bindings } })) : []);
  const dev = deviceId ? registry.devices.find(d => d.id === deviceId) : undefined;
  const [name, setName] = useState(kept?.name ?? editing?.name ?? ''), [roomPicked, setRoom] = useState<string>(kept ? kept.room : editing?.roomId === NO_ROOM ? '' : editing?.roomId ?? roomId ?? dev?.area_id ?? '');
  // where it goes follows the card's room — the chosen device's, the room page it was opened from — until the installer presses a place himself;
  // the room follows the chosen device until he picks one himself. An edit starts from what was saved
  const [placed, setPlaced] = useState<Place[] | null>(kept ? kept.placed : editing ? editing.placement : null), [roomTouched, setRoomTouched] = useState(kept ? kept.roomTouched : editing?.roomId === NO_ROOM);
  // a card with no device to choose (the gas meter, the dashcam) stands where its main field's entity does, until the room is picked by hand
  const room = roomPicked || (!editing && !roomId && !roomTouched && !deviceId ? anchorRoom(registry, profile, bindings) ?? '' : '');
  // every card may also stand on a page of the panel; opened from a page, that page is where it goes
  const pageable = canPage(profile); // a camera, the robot, the heating scheme have their own places only; a module card with a tile (the feeder, the kettle) may stand on a page too
  const places: Place[] = pageable ? [...profile.places, ...PAGE_PLACES] : profile.places;
  const placement = placed ?? (page && pageable ? [page] : fromHome && profile.places.includes('home') ? ['home'] : defaultPlacement(profile, room || dev?.area_id));
  // a socket the form is not sure of: offered under its empty field, taken with one press
  const likely = useMemo(() => editing ? {} : likelyBindings(registry, profile, deviceId, bindings), [registry, profile, deviceId, bindings, editing]);
  const [busy, setBusy] = useState(false), [question, ask] = useState<Question | null>(null), [note, setNote] = useState('');
  const chooseDevice = (id: string) => { setDeviceId(id); setBindings({ ...suggestBindings(registry, profile, id), ...told(id) }); const d = registry.devices.find(x => x.id === id); if (!editing && !roomId && !roomTouched) setRoom(d?.area_id ?? ''); };
  const needDevice = profile.models.length > 0;
  const self = selfDrawn(profile);
  // a module draws one card per house: a second card of the same module would take the first one's place, so it is refused in words
  const sameModule = profile.module ? Object.entries(config.profileInstances ?? {}).find(([k, i]) => k !== instanceId && profileById(i.profileId, list)?.module === profile.module) : undefined;
  // a module's own settings (a camera's go2rtc add-on and streams, the feeder's grams per portion): asked here, kept in the module's settings
  const optionFields = profile.module ? MODULES.find(m => m.id === profile.module)?.options ?? [] : [];
  const found = useMemo(() => moduleMatch(registry, profile), [registry, profile]);
  const [opts, setOpts] = useState<Record<string, string>>(() => { if (kept) return { ...kept.opts }; const o: Record<string, unknown> = { ...(found?.options ?? {}), ...(profile.module ? config.modules[profile.module]?.options ?? {} : {}) }; return Object.fromEntries(Object.entries(o).filter((x): x is [string, string] => typeof x[1] === 'string' && !!x[1])); });
  const optsMissing = optionFields.filter(f => f.required && !opts[f.key]?.trim());
  // what the form holds now, kept when it closes by any way if it differs from how it opened; an added card or «Начать заново» leaves nothing
  const now: CardDraft = { deviceId, bindings, rooms: roomsDraft, name, room: roomPicked, placed, roomTouched, opts };
  const opened = useRef(JSON.stringify(now)), latest = useRef(now), finished = useRef(false); latest.current = now;
  useEffect(() => () => { if (editing || finished.current) return; const d = latest.current; if (JSON.stringify(d) !== opened.current) drafts.set(profile.id, d); }, []);
  // what the house's settings can keep (letters, digits, _ . -): anything else would vanish on saving
  const optOk = (v: string | undefined) => !v?.trim() || /^[\w.\-]{1,64}$/.test(v.trim()), optsBad = optionFields.filter(f => !optOk(opts[f.key]));
  // the module drives the appliance it found: a card for another one of the same model is refused in words
  const otherDevice = !!(modDev && deviceId && deviceId !== modDev);
  const areaName = (a: string) => rooms.find(r => r.id === a)?.name ?? null;
  const draft: ProfileInstance = { profileId: profile.id, profileVersion: profile.version, bindings, placement, ...(deviceId ? { deviceId } : {}), ...(name.trim() ? { name: name.trim() } : {}), ...(room ? { roomId: room } : roomTouched ? { roomId: NO_ROOM } /* «Без комнаты», said by hand: not the device's room */ : {}), ...(profile.roomRoles ? { rooms: roomsDraft } : {}) };
  const view = (!needDevice || deviceId) ? instanceView(registry, instanceId ?? 'draft', draft, areaName, list, k => t(k as Key)) : null;
  const missing = view ? view.incomplete : profile.roles.filter(r => r.required).map(r => r.id);
  const fields = (b: Record<string, string>) => JSON.stringify(Object.entries(b).filter(([, v]) => !!v).sort());
  const twin = !needDevice && !self && Object.keys(bindings).some(k => !!bindings[k]) && Object.entries(config.profileInstances ?? {}).some(([k, i]) => k !== instanceId && i.profileId === profile.id && fields(i.bindings) === fields(bindings));
  const ready = !twin && !sameModule && !otherDevice && optsMissing.length === 0 && optsBad.length === 0 && (!needDevice || (!!deviceId && !takenBy(deviceId))) && missing.length === 0 && (self || placement.length > 0) && (!profile.roomRoles || roomsDraft.length > 0);
  const add = async () => {
    if (!ready || busy) return; setBusy(true);
    const id = instanceId ?? newInstanceId(config.profileInstances ?? {});
    const legacy = profile.renderer === 'device' && bindings[profile.anchor ?? ''] ? `e:${bindings[profile.anchor!]}` : undefined;
    try {
      const ok = await save(c => {
        const all = { ...(c.profileInstances ?? {}) };
        // the auto-made card of the same appliance gives its name once (the installer's own name wins), so the house keeps calling it what it did
        const carried = legacy && !editing ? c.devices[legacy]?.name ?? (deviceId ? c.devices[`d:${deviceId}`]?.name : undefined) : undefined;
        const undo = profile.module ? tellModule(c, profile.module, profile.roles.map(r => r.id), bindings, optionFields.map(f => f.key), opts, found, (editing as { moduleUndo?: ModuleUndo } | undefined)?.moduleUndo) : undefined;
        // what the form does not edit stays with the card: a family's own fields (the car's pictures by state), which the settings carry as they are
        const kept = editing ? Object.fromEntries(Object.entries(editing).filter(([k]) => !FORM_FIELDS.has(k))) : {};
        all[id] = { ...kept, ...draft, ...(legacy ? { legacyKey: legacy } : {}), ...(carried && !draft.name ? { name: carried } : {}), ...(undo ? { moduleUndo: undo } : {}) } as ProfileInstance;
        c.profileInstances = all;
      });
      if (ok) { finished.current = true; drafts.delete(profile.id); if (tell) tell(ck(t, editing ? 'savedEdit' : 'saved')); else setNote(ck(t, editing ? 'savedEdit' : 'saved')); onClose(); }
    } finally { setBusy(false); }
  };
  // «Убрать» says it was done and offers «Вернуть» for a while: the card comes back under its own id on the settings as they are then, and the
  // module's settings its removal gave back return to what the card had told it — only while nobody has changed them since
  const remove = () => ask({ text: ck(t, 'removeAsk', { name: view?.device.name ?? t(profile.titleKey as Key) }), yes: ck(t, 'remove'), run: () => {
    const id = instanceId!; let gone: ProfileInstance | undefined, modBefore: string | undefined, modAfter: string | undefined;
    const mod = profile.module, snap = (c: HouseConfig) => mod ? JSON.stringify(c.modules[mod] ?? null) : undefined;
    void save(c => { const all = { ...(c.profileInstances ?? {}) }; gone = all[id]; modBefore = snap(c); delete all[id]; c.profileInstances = all; if (!Object.keys(all).length) delete c.profileInstances; if (mod && editing) untellModule(c, mod, editing as ProfileInstance & { moduleUndo?: ModuleUndo }); modAfter = snap(c); }).then(ok => {
      if (!ok) return; onClose();
      const back = gone; if (!back || !tell) return;
      tell(ck(t, 'removed'), { label: ck(t, 'undo'), run: () => void save(c => { if (c.profileInstances?.[id]) return; c.profileInstances = { ...(c.profileInstances ?? {}), [id]: back }; if (mod && modBefore !== undefined && snap(c) === modAfter) { const was = JSON.parse(modBefore); if (was === null) delete c.modules[mod]; else c.modules[mod] = was; } }).then(ok2 => { if (ok2) tell(ck(t, 'restored')); }) });
    });
  } });
  const setRole = (role: string, v: string) => setBindings(b => { const n = { ...b }; if (v) n[role] = v; else delete n[role]; return n; });
  const roomList = [...rooms.filter(r => r.id !== NO_ROOM)];
  // a card with no device to choose (the dashcam) is still one appliance: the device of its main field, for the lists of its settings
  const anchorDevice = !deviceId && profile.anchor && bindings[profile.anchor] ? registry.entities.find(e => e.entity_id === bindings[profile.anchor!])?.device_id ?? undefined : undefined;
  return <div className="hm-sheet-body at-cards" data-step="form" data-profile={profile.id}>
    <div className="hm-sheet-head"><button type="button" className="hm-icon-btn at-cards-back" aria-label={ck(t, 'back')} onClick={onBack}><Icon name="back" size={20} /></button><div><small>{[ck(t, `cat.${profile.category}`), profile.brand].filter(Boolean).join(' · ')}</small><h2>{t(profile.titleKey as Key)}</h2></div><button type="button" className="hm-icon-btn" aria-label={t('ui.closeSheet')} onClick={onClose}>×</button></div>
    <p className="hm-muted at-cards-desc">{t(profile.descKey as Key)}</p>
    {kept && onRestart && <div className="hm-card at-setup-cardhint at-cards-draft" role="status"><p>{ck(t, 'draft')}</p><button type="button" className="hm-pill" data-action="restart-card" onClick={() => { finished.current = true; onRestart(); }}>{ck(t, 'draftReset')}</button></div>}
    {needDevice && <section className="at-cards-sec" data-part="device"><h3>{ck(t, 'step.device')}</h3>
      {devices.length === 0 ? <p className="at-cards-miss" role="status">{profile.integration ? ck(t, 'needIntegration', { name: profile.integration.name }) : ck(t, 'notFound')}</p>
        : <div className="hm-rows" role="radiogroup" aria-label={ck(t, 'step.device')}>{devices.map(d => { const taken = Object.entries(config.profileInstances ?? {}).find(([k, i]) => k !== instanceId && i.deviceId === d.id);
          return <button type="button" role="radio" aria-checked={deviceId === d.id} className={`hm-row at-cards-device ${deviceId === d.id ? 'is-active' : ''}`} data-device={d.id} onClick={() => chooseDevice(d.id)}><span className="hm-row-text"><strong>{d.name}</strong><small>{[d.areaId ? areaName(d.areaId) : t('room.none'), d.model].filter(Boolean).join(' · ')}</small>{taken && <small className="at-cards-miss">{ck(t, 'deviceTaken')}</small>}</span><span className="at-cards-radio" aria-hidden="true" /></button>; })}</div>}
    </section>}
    {(!needDevice || deviceId) && <section className="at-cards-sec" data-part="fields"><h3>{ck(t, 'step.fields')}</h3>
      {profile.roles.map(r => <Field role={r} value={bindings[r.id] ?? ''} registry={registry} deviceId={deviceId} home={deviceId ?? (r.id !== profile.anchor ? anchorDevice : undefined)} areaId={room || dev?.area_id || null} areaName={areaName} t={t} lang={lang} lost={view?.lost.includes(r.id) ?? false} likely={likely[r.id]} onChange={v => setRole(r.id, v)}
        /* SETUP-11: a setting of the appliance waits for the card's main field — until then it would offer every entity of the house (1 093) */
        waitFor={r.as === 'parameter' && !deviceId && profile.anchor && r.id !== profile.anchor && !bindings[profile.anchor] && !bindings[r.id] ? t((profile.roles.find(x => x.id === profile.anchor)?.labelKey ?? profile.titleKey) as Key) : undefined} />)}
    </section>}
    {(!needDevice || deviceId) && optionFields.length > 0 && <section className="at-cards-sec" data-part="options"><h3>{ck(t, 'step.options')}</h3>
      {optionFields.map(f => <label className="at-field" data-option={f.key}><span>{t(f.labelKey as Key)}{f.required ? '' : ` · ${ck(t, 'optional')}`}</span><input type="text" autocomplete="off" spellcheck={false} required={f.required} aria-required={f.required || undefined} aria-invalid={!optOk(opts[f.key]) || undefined} value={opts[f.key] ?? ''} placeholder={f.placeholder ?? ''} onInput={e => { const v = (e.target as HTMLInputElement).value; setOpts(o => ({ ...o, [f.key]: v })); }} /></label>)}
    </section>}
    {profile.roomRoles && <section className="at-cards-sec" data-part="rooms"><h3>{ck(t, 'step.rooms')}</h3>
      {roomsDraft.map((rm, i) => <div className="hm-card at-cards-room" data-room-row={rm.id}>
        <label className="at-field"><span>{ck(t, 'room')}</span><select value={rm.areaId} onChange={e => { const a = (e.target as HTMLSelectElement).value; setRooms(l => l.map((x, k) => k === i ? { ...x, areaId: a, bindings: suggestRoom(registry, profile, a) } : x)); }}>{roomList.map(r => <option value={r.id}>{r.name}</option>)}</select></label>
        {profile.roomRoles!.map(r => <Field role={r} value={rm.bindings[r.id] ?? ''} registry={registry} areaId={rm.areaId} areaName={areaName} t={t} lang={lang} lost={view?.lost.includes(`${rm.id}.${r.id}`) ?? false} onChange={v => setRooms(l => l.map((x, k) => { if (k !== i) return x; const b = { ...x.bindings }; if (v) b[r.id] = v; else delete b[r.id]; return { ...x, bindings: b }; }))} />)}
        <button type="button" className="hm-pill" data-action="remove-room" onClick={() => setRooms(l => l.filter((_, k) => k !== i))}>{ck(t, 'removeRoom')}</button>
      </div>)}
      <button type="button" className="hm-pill" data-action="add-room" disabled={!roomList.length} onClick={() => { const used = new Set(roomsDraft.map(x => x.areaId)), next = roomList.find(r => !used.has(r.id)) ?? roomList[0]; setRooms(l => [...l, { id: `r${l.length + 1}${Date.now().toString(36).slice(-3)}`, areaId: next.id, bindings: suggestRoom(registry, profile, next.id) }]); }}>＋ {ck(t, 'addRoom')}</button>
    </section>}
    {view && missing.length === 0 && <section className="at-cards-sec" data-part="preview"><h3>{ck(t, 'step.preview')}</h3><p className="hm-muted">{ck(t, 'previewHint')}</p>
      <Preview view={view} registry={registry} host={host} t={t} lang={lang} roomName={room ? areaName(room) ?? undefined : undefined} /></section>}
    <section className="at-cards-sec" data-part="place"><h3>{ck(t, 'step.place')}</h3>
      {self && <p className="hm-muted at-cards-self">{ck(t, 'selfPlaced')}{pageable ? ` ${ck(t, 'selfPages')}` : ''}</p>}
      {!self && <label className="at-field"><span>{ck(t, 'name')}</span><input type="text" maxLength={80} autocomplete="off" value={name} placeholder={view?.device.name ?? ''} onInput={e => setName((e.target as HTMLInputElement).value)} /></label>}
      {profile.renderer !== 'heatingRooms' && !self && <label className="at-field"><span>{ck(t, 'room')}</span><select value={room} onChange={e => { setRoomTouched(true); setRoom((e.target as HTMLSelectElement).value); }}><option value="">{t('room.none')}</option>{roomList.map(r => <option value={r.id}>{r.name}</option>)}</select></label>}
      {places.length > 0 && <div className="hm-chips at-cards-place" role="group" aria-label={ck(t, 'place')}>{places.map(p => <button type="button" role="checkbox" aria-checked={placement.includes(p)} className={placement.includes(p) ? 'is-active' : ''} data-place={p} onClick={() => setPlaced(placement.includes(p) ? placement.filter(x => x !== p) : [...placement, p])}>{ck(t, `place.${p}`)}</button>)}</div>}
    </section>
    {!ready && <p className="hm-muted at-cards-need" role="status">{twin ? ck(t, 'deviceTaken') : sameModule ? ck(t, 'moduleTaken') : otherDevice ? ck(t, 'moduleOtherDevice') : optsBad.length ? ck(t, 'optBad', { list: optsBad.map(f => t(f.labelKey as Key)).join(', ') }) : deviceId && needDevice && takenBy(deviceId) ? ck(t, 'deviceTaken') : !self && !placement.length ? ck(t, 'needPlace') : needDevice && !deviceId ? ck(t, 'needDevice') : optsMissing.length ? ck(t, 'needFields', { list: optsMissing.map(f => t(f.labelKey as Key)).join(', ') }) : profile.roomRoles && !roomsDraft.length ? ck(t, 'needRoom') : ck(t, 'needFields', { list: missing.map(m => { const [a, b] = m.includes('.') ? m.split('.') : [null, m]; const r = (a ? profile.roomRoles : profile.roles)?.find(x => x.id === b); return r ? t(r.labelKey as Key) : m; }).join(', ') })}</p>}
    <div className="at-cards-actions">{editing && <button type="button" className="hm-pill" data-action="remove-card" onClick={remove}>{ck(t, 'remove')}</button>}<button type="button" className="hm-pill is-primary" data-action="add-card" aria-disabled={!ready || busy || undefined} aria-busy={busy || undefined} onClick={() => void add()}>{editing ? ck(t, 'saveEdit') : ck(t, 'addToScreen')}</button></div>
    {note && <div className="hm-badge tone-calm at-note" role="status">{note}</div>}
    {question && <Ask q={question} t={t} onClose={() => ask(null)} />}
  </div>;
}
/** One field: what it is for, whether it is needed, the source found and its value now. The list is the field's candidates, its own device first;
 * another device's entity may be chosen on purpose (an external sensor) and says so. */
/** A candidate's value as the panel says it (SETUP-11, EC2-12): a number rounded to what matters, in the language's way, with its unit; a state in
 * words («выкл», not «off»); nothing for one that is not known. */
const valueText = (c: { value: string; unit: string | null }, t: T, lang: Lang): string => {
  if (unavailable(c.value)) return '';
  const n = Number(c.value); if (c.value.trim() !== '' && Number.isFinite(n)) { const a = Math.abs(n); return `${num(n, lang, a >= 100 ? 0 : a >= 10 ? 1 : 2)}${c.unit ? `\u00a0${c.unit}` : ''}`; }
  const k = `state.${c.value}` as Key, w = t(k); return w === k ? c.value : w;
};
/** A candidate's name without its room, when the room is said beside it: «Авто · Подогрев водителя · Авто» was the room twice (EC2-12). */
const bareName = (name: string, area: string | null): string => area && name.startsWith(`${area} · `) && name.length > area.length + 3 ? name.slice(area.length + 3) : name;
function Field({ role, value, registry, deviceId, home, areaId, areaName, t, lang, lost, likely, onChange, waitFor }: { role: RoleSpec; value: string; registry: Registry; deviceId?: string; /** the appliance a setting belongs to (`parameterChoices`) */ home?: string; areaId: string | null; areaName: (a: string) => string | null; t: T; lang: Lang; lost: boolean; /** an entity the form thinks is this field's but is not sure of */ likely?: string; onChange: (v: string) => void; /** the field waits until this one (the card's main field) is chosen */ waitFor?: string }) {
  const every = useMemo(() => candidates(registry, role, { deviceId, areaId }), [registry, role, deviceId, areaId]);
  const [all, setAll] = useState(false), { shown: list, rest } = parameterChoices(registry, every, role, home, value, all);
  const chosen = list.find(c => c.id === value), label = t(role.labelKey as Key), maybe = !value && likely ? list.find(c => c.id === likely) : undefined;
  const opt = (c: typeof list[number]) => { const area = c.areaId ? areaName(c.areaId) : null; return [bareName(c.name, area), area, valueText(c, t, lang)].filter(Boolean).join(' · '); };
  return <div className={`at-field at-cards-field ${lost ? 'is-lost' : ''}`} data-role={role.id} data-required={role.required || undefined}>
    <span>{label} {role.required ? <em className="at-cards-req">{ck(t, 'required')}</em> : <em className="at-cards-opt">{ck(t, 'optional')}</em>}</span>
    {role.hintKey && <small className="hm-muted">{t(role.hintKey as Key)}</small>}
    <select aria-label={label} value={value} disabled={!!waitFor} onChange={e => onChange((e.target as HTMLSelectElement).value)}>
      <option value="">{waitFor ? ck(t, 'waitFor', { name: waitFor }) : list.length ? (role.required ? ck(t, 'choose') : ck(t, 'none')) : ck(t, 'noCandidates')}</option>
      {lost && value && !chosen && <option value={value}>{ck(t, 'lostOption', { id: value })}</option>}
      {!waitFor && list.map(c => <option value={c.id}>{opt(c)}</option>)}
    </select>
    {lost ? <small className="at-field-err" role="alert">{ck(t, 'lost')}</small> : chosen ? <small className="at-cards-src">{chosen.own ? ck(t, 'srcOwn') : deviceId ? ck(t, 'srcExternal') : ck(t, 'srcFound')} · <code>{chosen.id}</code>{valueText(chosen, t, lang) ? ` · ${valueText(chosen, t, lang)}` : ''}</small> : null}
    {rest > 0 && !waitFor && <button type="button" className="hm-pill at-cards-all" data-action="show-all" onClick={() => setAll(true)}>{ck(t, 'showAll', { n: rest })}</button>}
    {maybe && <p className="at-cards-likely" data-likely={maybe.id}><span>{ck(t, 'likely', { name: maybe.name })} <code>{maybe.id}</code></span><button type="button" className="hm-pill" data-action="take-likely" onClick={() => onChange(maybe.id)}>{ck(t, 'takeLikely')}</button></p>}
  </div>;
}
/** The tile and the sheet on the house's own data, inert: nothing in them can be pressed, and the host they are drawn on refuses every command. */
function Preview({ view, registry, host, t, lang, roomName }: { view: NonNullable<ReturnType<typeof instanceView>>; registry: Registry; host: Host; t: T; lang: Lang; roomName?: string }) {
  const h0 = previewHostOf(host), d = view.device, now = Date.now();
  let tile: ComponentChildren, sheet: ComponentChildren;
  if (view.profile.renderer === 'module') {
    const def = MODULES.find(m => m.id === view.profile.module), found = moduleMatch(registry, view.profile);
    const entities = { ...(found?.entities ?? {}), ...view.instance.bindings };
    // cameras and the doorbell play in the Cameras card, the clock is the shell's: their preview is the frame or the face they will show
    const own = def ? <def.Card registry={registry} entities={entities} options={found?.options ?? {}} host={h0} t={t} lang={lang} compact onOpen={() => undefined} /> : null;
    const framed = def && !def.sheetKey ? <div className="ah-tile ah-module"><div className="at-module-body">{own}</div></div> : own;
    tile = view.profile.kind === 'camera' ? <CameraTile device={view.device} player={null} state={null} onOpen={() => undefined} t={t} lang={lang} large /> : view.profile.module === 'clock' ? <PlainClockTile now={new Date()} lang={lang} /> : framed; sheet = null;
  }
  else if (view.profile.renderer === 'native' && view.profile.kind === 'vacuum') { const v = readVacuum(registry); tile = v ? <VacuumTile v={v} host={h0} t={t} lang={lang} onOpen={() => undefined} pics={{ robot: null, dock: null }} /> : null; sheet = null; }
  else if (view.profile.renderer === 'heatingRooms') { const h = readHeating(registry, now, heatLayoutOf(view.instance)); tile = h ? <HeatingTile h={h} host={h0} t={t} lang={lang} now={now} onOpen={() => undefined} /> : null; sheet = h ? <HeatingPanel h={h} host={h0} t={t} lang={lang} now={now} /> : null; }
  else if (view.profile.renderer === 'thermostat') { const air = d.metrics.find(m => m.deviceClass === 'temperature'), cur = air && Number.isFinite(Number(air.state)) ? Number(air.state) : typeof d.primary.attributes.current_temperature === 'number' ? d.primary.attributes.current_temperature : null; tile = <ThermostatTile device={d} name={d.name} sub={roomName} target={typeof d.primary.attributes.temperature === 'number' ? d.primary.attributes.temperature : null} current={cur} onOpen={() => undefined} t={t} lang={lang} />; sheet = <DeviceSheet device={d} runner={noRunner} onClose={() => undefined} t={t} lang={lang} host={h0} room={roomName} />; }
  else if (view.profile.renderer === 'appliance') { const ui = applianceUi(view.profile.card), line = familyOf(view.profile.card)?.tileLine?.(registry, view.instance, t, lang) ?? null; tile = ui?.Tile ? <ui.Tile view={view} registry={registry} host={h0} t={t} lang={lang} onOpen={() => undefined} inert /> /* a family that draws its own tile (the car) */ : <AccessoryTile device={{ ...d, tileLine: line }} name={d.name} room={roomName} pending={false} onToggle={() => undefined} onOpen={() => undefined} t={t} lang={lang} />; sheet = ui ? <ui.Sheet view={view} registry={registry} host={h0} t={t} lang={lang} runner={noRunner} onClose={() => undefined} room={roomName} wide={false} /> : null; }
  else { tile = <AccessoryTile device={d} name={d.name} room={roomName} pending={false} onToggle={() => undefined} onOpen={() => undefined} t={t} lang={lang} />; sheet = <DeviceSheet device={d} runner={noRunner} onClose={() => undefined} t={t} lang={lang} host={h0} room={roomName} kindLabel={view.profile.kindKey ? t(view.profile.kindKey as Key) : undefined} />; }
  return <div className="at-cards-preview" inert aria-hidden="true"><div className="ah-grid ah-face at-cards-preview-tile">{tile}</div>{sheet && <div className="at-cards-preview-sheet">{sheet}</div>}</div>;
}
/** The note a card shows its residents when a field it was set up with is gone: what is missing, and for the administrator the way to replace it. */
/** The fields of a card the form itself writes (or drops on purpose): everything else of an edited card is kept as it was. */
const FORM_FIELDS = new Set(['profileId', 'profileVersion', 'bindings', 'placement', 'deviceId', 'name', 'roomId', 'rooms', 'legacyKey', 'moduleUndo']);
export function LostNote({ lost, profile, t, onFix }: { lost: string[]; profile: Profile; t: T; onFix?: () => void }) {
  if (!lost.length) return null;
  const names = lost.map(m => { const [a, b] = m.includes('.') ? m.split('.') : [null, m]; const r = (a ? profile.roomRoles : profile.roles)?.find(x => x.id === b); return r ? t(r.labelKey as Key) : m; });
  return <div className="hm-card at-cards-lostnote" role="status" data-lost={lost.join(' ')}><Icon name="warning" size={18} /><span>{ck(t, 'lostNote', { list: names.join(', ') })}</span>{onFix && <button type="button" className="hm-pill" data-action="fix-card" onClick={onFix}>{ck(t, 'fix')}</button>}</div>;
}
export function AddCardButton({ t, onClick }: { t: T; onClick: () => void }) {
  return <button type="button" className="hm-pill at-add-card" data-action="open-catalog" title={ck(t, 'add')} onClick={onClick}><span aria-hidden="true">＋</span><span className="at-pill-word">{ck(t, 'add')}</span></button>;
}
