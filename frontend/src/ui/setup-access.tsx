/** «Настройка → Доступ» («Acces», 27.11.2026, docs/ACCESS.md): who sees which building. The buildings and their rooms are Home Assistant's
 * floors and areas, read only; the roles, the people (Home Assistant's users) and the named screens are the owner's. Everything is written
 * into `config.access` through the same save as the rest of the settings (config/set, administrators only).
 *
 * The tab is built for the person setting it up (1.45.0): one line saying whether the split is on, then a table — a person per row, a
 * building per column, a coloured chip of the role in each cell; a chip opens a short list of roles, each with one line of what it allows.
 * Roles, buildings, screens and the policy for new people are folded below: the everyday work never reaches them. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Registry } from '../model/registry.ts';
import type { HouseConfig } from '../model/config.ts';
import { dayKey } from '../model/config.ts';
import type { Host } from '../runtime/host.ts';
import type { T, Key } from '../i18n/index.ts';
import { houseDate } from '../runtime/zone.ts';
import { normaliseProfiles } from '../model/tile-layout.ts';
import { ACCESS_SECTIONS, ACCESS_MODULES, ACCESS_MODES, NO_BUILDING, ALL_BUILDINGS, buildingsOf, accessUsers, starterAccess, copyRole, roleNameTaken, freeRoleName, withoutRole, defaultAccess, effectiveMember, putRole, resolveAccess, DEFAULT_ROLES, type AccessConfig, type AccessUser, type AccessRole, type AccessMode, type AccessMember } from '../model/access.ts';
import { Icon } from './primitives.tsx';

type Save = (fn: (c: HouseConfig) => void) => Promise<boolean>;
type Ask = (q: { text: string; yes: string; run: () => void }) => void;
/** A role's name: the owner's, else the ready role's own word, else its id. */
export function roleName(id: string, role: Pick<AccessRole, 'name'> | undefined, t: T): string {
  if (role?.name) return role.name;
  const k = `access.role.${id}` as Key, w = t(k); return w !== k ? w : id;
}
/** One line of what a role allows, made from the role itself (so an edited role says what it now does): «Управляет · Свет, Климат». */
export function roleLine(role: AccessRole, t: T): string {
  const what = role.sections.map(s => t(`section.${s}` as Key)).join(', ');
  return `${t(`access.can.${role.mode}` as Key)}${what ? ` · ${what}` : ''}`;
}
const Switch = ({ on, label, onToggle, held }: { on: boolean; label: string; onToggle: () => void; held?: boolean }) => <button type="button" role="switch" aria-checked={on} aria-label={label} aria-disabled={held || undefined} className={`hm-switch ${on ? 'is-on' : ''}`} onClick={() => { if (!held) onToggle(); }}><span className="hm-switch-knob" /></button>;
/** A text field that writes on leaving it (the panel redraws on every state of the house: a bound field would lose what is typed). */
function Field({ value, onCommit, label, type = 'text', maxLength }: { value: string; /** an error text: nothing is saved, the stored value comes back and the words stay under the field; or the save's answer — refused, the typed text comes back into the field to send again (SETUP-06) */ onCommit: (v: string) => string | void | Promise<boolean>; label: string; type?: 'text' | 'date'; maxLength?: number }) {
  const [draft, setDraft] = useState<string | null>(null), [err, setErr] = useState(''), errId = useId(), typing = useRef<string | null>(null); typing.current = draft;
  const commit = () => { if (draft === null || draft === value) { setErr(''); setDraft(null); return; } const sent = draft, r = onCommit(sent); setDraft(null);
    if (r instanceof Promise) { setErr(''); void r.then(ok => { if (!ok && typing.current === null) setDraft(sent); }); return; }
    setErr(r || ''); };
  return <><input type={type as 'text'} aria-label={label} maxLength={maxLength} autocomplete="off" value={draft ?? value} aria-invalid={err ? true : undefined} aria-describedby={err ? errId : undefined} onInput={e => { setDraft((e.target as HTMLInputElement).value); if (err) setErr(''); }} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setDraft(null); }} />{err && <small className="at-field-err" role="alert" id={errId}>{err}</small>}</>;
}
const shortDate = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? `${m[3]}.${m[2]}.${m[1]}` : d; };
/** The role a person has in one building (`*` — «Все здания»). */
const cellRole = (m: AccessMember | undefined, floor: string) => !m ? undefined : m.all ? m.role : floor === ALL_BUILDINGS ? undefined : m.buildings?.[floor];

/** Which chip's list is open: a person's building, a person's «Все здания», or a whole column (`user` = `*`). */
type Menu = { user: string; floor: string };

export function AccessTab({ registry, config, save, ask, t, host, onViewAs, lock }: { registry: Registry; config: HouseConfig; save: Save; ask: Ask; t: T; host?: Host; onViewAs?: (u: AccessUser) => void; lock?: boolean }) {
  const access: AccessConfig = config.access ?? defaultAccess();
  const floors = buildingsOf(registry.floors), free = registry.areas.filter(a => !a.floor_id);
  const [users, setUsers] = useState<AccessUser[] | null>(null), [usersFailed, setUsersFailed] = useState(false);
  const [screens, setScreens] = useState<Array<{ id: string; name: string }> | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null), [more, setMore] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { let alive = true; const ws = host?.ws;
    if (!ws) { setUsersFailed(true); return; }
    ws<unknown>({ type: 'config/auth/list' }).then(r => { if (alive) setUsers(accessUsers(r)); }, () => { if (alive) setUsersFailed(true); });
    host?.layouts?.get().then(r => { if (alive) setScreens(Object.entries(normaliseProfiles((r as { profiles?: unknown } | null)?.profiles)).map(([id, p]) => ({ id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name))); }, () => { if (alive) setScreens([]); });
    return () => { alive = false; }; }, [host]);
  // the list opens downward, or upward when below its chip there is not room for it and above there is more (the last rows of the table:
  // only «Нет доступа» was in sight); then it is brought whole into sight, before its checked line takes the focus
  useLayoutEffect(() => {
    const box = menu ? root.current?.querySelector<HTMLElement>('.at-access-menu') : null; if (!box) return;
    const at = box.parentElement!.getBoundingClientRect(), h = box.offsetHeight, bar = (box.getRootNode() as Document | ShadowRoot).querySelector?.('.hm-tabbar')?.getBoundingClientRect();
    const floor = Math.min(box.ownerDocument.defaultView?.innerHeight ?? 0, bar && bar.height > 0 ? bar.top : Infinity), below = floor - at.bottom, above = at.top;
    // SETUP-02 (audit 06.12.2026): upward only when it fits whole under the page's header (it went past the screen's top, under the header that
    // takes the presses); when it fits neither way it opens downward and scrolls inside itself
    const head = box.closest('.hm-main')?.querySelector<HTMLElement>('.hm-head'), ceil = Math.max(0, head?.getBoundingClientRect().bottom ?? 0), up = below < h + 8 && above - ceil >= h + 8;
    box.classList.toggle('is-up', up);
    let room = below; if (!up && room < h + 8) { const main = box.closest<HTMLElement>('.hm-main'); if (main) { const was = main.scrollTop; main.scrollTop += h + 8 - room; room += main.scrollTop - was; } } // first the page makes room below
    const tight = !up && room < h + 8; box.style.maxHeight = tight ? `${Math.max(132, room - 8)}px` : ''; box.style.overflowY = tight ? 'auto' : '';
    box.scrollIntoView({ block: 'nearest' });
  }, [menu]);
  // an open list closes on a press anywhere else and on Escape; its checked line takes the focus
  useEffect(() => {
    if (!menu) return;
    const el = root.current, box = el?.querySelector<HTMLElement>('.at-access-menu');
    (box?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box?.querySelector<HTMLElement>('[role=menuitemradio]'))?.focus({ preventScroll: true });
    const down = (e: Event) => { if (!e.composedPath().some(n => n instanceof HTMLElement && (n.classList.contains('at-access-menu') || n.dataset.opens === 'menu'))) setMenu(null); };
    document.addEventListener('pointerdown', down, true);
    return () => { document.removeEventListener('pointerdown', down, true); };
  }, [menu]);
  const edit = (fn: (a: AccessConfig) => AccessConfig | void) => save(c => { const a = c.access ? c.access : defaultAccess(); const r = fn(a); c.access = r ?? a; });
  const starterRole = !!access.roles.staff || !Object.keys(access.roles).length;
  const roles = Object.entries(access.roles), rn = (id: string) => roleName(id, access.roles[id], t);
  const floorName = (id: string) => id === ALL_BUILDINGS ? t('access.allBuildings' as Key) : id === NO_BUILDING ? t('access.noBuilding' as Key) : floors.find(f => f.floor_id === id)?.name ?? id;
  const roomsOf = (ids: string[]) => ids.map(id => config.rooms[id]?.name ?? registry.areas.find(a => a.area_id === id)?.name ?? id).join(' · ');
  const today = dayKey(houseDate());
  /** A copy's free name within the 40 characters a role's name keeps: a long name is shortened before « (копия)», or the store cut the mark off
   * and the copy carried the very same name (audit 06.12.2026, «Копировать»). */
  const copyName = (all: Record<string, AccessRole>, full: string): string => { const nameOf = (r: string) => roleName(r, all[r], t);
    for (let cut = full.length; cut > 0; cut--) { const base = cut < full.length ? `${full.slice(0, cut).trimEnd()}…` : full, n = freeRoleName(all, t('access.role.copyName' as Key, { name: base }), nameOf); if (n.length <= 40) return n; }
    return freeRoleName(all, t('access.role.copyName' as Key, { name: '' }).trim(), nameOf).slice(0, 40); };
  const people = (users ?? []).filter(u => !u.admin), admins = (users ?? []).filter(u => u.admin);
  const sameName = (u: AccessUser) => people.some(o => o !== u && o.name === u.name);
  const who = (u: AccessUser) => sameName(u) && u.login ? `${u.name} (${u.login})` : u.name;
  const floorIds = floors.map(f => f.floor_id);
  /** An edit of a person's entry starts from what they get now (effectiveMember): no edit takes away what was not touched. */
  const setMember = (uid: string, fn: (m: AccessMember) => void) => edit(a => { const cur: AccessMember = structuredClone(effectiveMember(a, uid)); fn(cur); a.members = { ...a.members, [uid]: cur }; });
  /** The focus goes back to the chip that opened a list once the list is gone (keyboard users keep their place). */
  const refocus = (at: Menu) => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(at.user === '*' ? `[data-action="column"][data-floor="${at.floor}"]` : `.at-access-person[data-user="${at.user}"] [data-opens="menu"][data-floor="${at.floor}"]`)?.focus());
  const pick = (at: Menu, role: string | undefined) => {
    setMenu(null); refocus(at);
    if (at.user !== '*') { setMember(at.user, m => { putRole(m, at.floor, role, floorIds); }); return; }
    if (!people.length) return;
    const spread = people.some(u => effectiveMember(access, u.id).all);
    const note = spread ? ' ' + t(free.length ? 'access.column.allNoteYard' as Key : 'access.column.allNote' as Key) : '';
    ask({ text: t(role ? 'access.column.ask' as Key : 'access.column.askNone' as Key, { n: people.length, role: role ? rn(role) : '', building: floorName(at.floor) }) + note, yes: t('access.column.yes' as Key),
      run: () => { void edit(a => { const next = { ...a.members }; for (const u of people) next[u.id] = putRole(structuredClone(effectiveMember(a, u.id)), at.floor, role, floorIds); a.members = next; }); } });
  };
  const turn = () => {
    if (access.enabled) { ask({ text: t('access.disable.ask' as Key), yes: t('access.disable.yes' as Key), run: () => { void edit(a => ({ ...a, enabled: false })); } }); return; }
    if (!users) return;
    // «Сотрудник» is given on switching on only while the house has that role (or no role at all): a deleted one is not promised
    const fresh = starterRole ? people.filter(u => !access.members[u.id]).length : 0;
    ask({ text: `${fresh ? t('access.wizard.text' as Key, { n: fresh }) : t('access.wizard.ready' as Key)}${nobody.length ? ' ' + t('access.nobody.after' as Key, { names: nobody.map(who).join(', ') }) : ''}`, yes: t('access.wizard.yes' as Key), run: () => { void edit(a => starterAccess(config.access ? a : undefined, users)); } });
  };
  // Escape closes an open list (and only it: the settings stay) and gives the focus back to its chip
  const escape = (e: KeyboardEvent) => { if (e.key !== 'Escape' || !menu) return; e.preventDefault(); e.stopPropagation(); const at = menu; setMenu(null); refocus(at); };
  const isOpen = (at: Menu) => menu?.user === at.user && menu.floor === at.floor;
  /** The list of roles under a chip or a column head: «Нет доступа» and every role with one line of what it allows. */
  const roleMenu = (at: Menu, role: string | undefined, label: string) => <div className="at-access-menu" role="menu" aria-label={label}>
        {at.user === '*' && <p className="at-access-menu-title" aria-hidden="true">{label}</p>}
        {[undefined, ...roles.map(([id]) => id)].map(id => { const rr = id ? access.roles[id] : undefined, on = at.user !== '*' && id === role;
          return <button type="button" role="menuitemradio" aria-checked={on} className={`at-access-opt tone-${rr ? rr.mode : 'none'}`} data-role={id ?? ''}
            onClick={() => pick(at, id)} onKeyDown={e => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const all = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? [])], i = all.indexOf(e.currentTarget as HTMLElement); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus(); }}>
            <i aria-hidden="true" /><span><strong>{id ? rn(id) : t('access.noAccess' as Key)}</strong><small>{rr ? roleLine(rr, t) : t('access.noAccess.line' as Key)}</small></span>{on && <Icon name="check" size={18} />}</button>; })}
      </div>;
  /** A chip: the role's colour and name; pressing it opens the list of roles under it. */
  const chip = (at: Menu, role: string | undefined, label: string) => {
    const r = role ? access.roles[role] : undefined, open = isOpen(at);
    return <span className="at-access-cell-in" onKeyDown={escape}>
      <button type="button" className={`at-access-chip tone-${r ? r.mode : 'none'}`} data-opens="menu" data-floor={at.floor} aria-haspopup="menu" aria-expanded={open} aria-label={label}
        onClick={() => setMenu(open ? null : at)}><span>{r ? rn(role!) : t('access.noAccess' as Key)}</span><Icon name="chevronDown" size={14} /></button>
      {open && roleMenu(at, role, label)}
    </span>;
  };
  const cols = floors.length ? `minmax(${floors.length > 3 ? 130 : 150}px,1.4fr) repeat(${floors.length},minmax(${floors.length > 3 ? 96 : 112}px,1fr)) auto` : 'minmax(150px,1fr) auto';
  /** Who sees nothing: with the split on — now; with it off — after «Включить». Asked of the rules themselves (resolveAccess), so the warning
   * cannot disagree with what the person will meet (a building removed in Home Assistant, a deleted role, an ended date, every cell cleared). */
  const nobody = people.filter(u => resolveAccess({ ...access, enabled: true, members: { ...access.members, [u.id]: effectiveMember(access, u.id) } }, { id: u.id, admin: false }, today, floorIds).kind === 'none');

  return <div className="at-setup-access" inert={lock} ref={root}>
    <div className={`hm-card at-access-status at-access-honest ${access.enabled ? 'is-on' : ''}`} data-access="enabled">
      <div className="at-access-status-head"><span className="at-access-status-icon"><Icon name="shield" size={22} /></span>
        <span className="at-access-status-text"><strong>{t(access.enabled ? 'access.status.on' as Key : 'access.status.off' as Key)}</strong><small>{t(access.enabled ? 'access.enabled.on' as Key : 'access.enabled.off' as Key)}</small></span>
        <button type="button" className={`hm-pill ${access.enabled ? '' : 'is-primary'}`} data-action="access-turn" aria-disabled={!access.enabled && !users || undefined} onClick={turn}>{t(access.enabled ? 'access.disable.yes' as Key : 'access.wizard.yes' as Key)}</button></div>
      {users && nobody.length > 0 && <p className="at-access-warn" role="status">{t(access.enabled ? 'access.nobody' as Key : 'access.nobody.after' as Key, { n: nobody.length, names: nobody.map(who).join(', ') })}</p>}
      <p className="hm-muted at-access-small">{t('access.honest' as Key)} {t('access.kiosk' as Key)}</p>
    </div>

    <section className={`hm-section ${floors.length > 4 ? 'is-stacked' : ''}`} data-access="people"><div className="hm-section-head"><h2>{t('access.people.title' as Key)}</h2></div>
      <p className="hm-muted at-access-hint">{floors.length ? <>{t('access.people.hint' as Key)}<span className="at-access-hint-wide"> {t('access.people.hintColumn' as Key)}</span></> : t('access.noFloors' as Key)}</p>
      {!users && !usersFailed && <p className="hm-muted" role="status">{t('access.people.loading' as Key)}</p>}
      {usersFailed && <p className="at-field-err" role="alert">{t('access.people.fail' as Key)}</p>}
      {users && <div className="at-access-table" role="table" aria-label={t('access.people.title' as Key)} style={{ '--at-cols': cols } as Record<string, string>}>
        <div className="at-access-tr at-access-thead" role="row"><span role="columnheader">{t('access.person' as Key)}</span>
          {floors.map(f => <span role="columnheader" className="at-access-th" data-floor={f.floor_id}>{chipHead(f.floor_id, f.name)}</span>)}<span role="columnheader"><span className="at-vh">{t('access.viewAs' as Key)}</span></span></div>
        {people.map(u => { const own = Object.hasOwn(access.members, u.id), m: AccessMember = effectiveMember(access, u.id), expired = !!m.until && today > m.until, open = more === u.id;
          const sub = [!own && t(!access.enabled ? (starterRole ? 'access.byDefault.off' as Key : 'access.byDefault.none' as Key) : access.newUsers === 'default' ? 'access.byDefault.on' as Key : 'access.byDefault.none' as Key), u.login && (sameName(u) || u.login.toLowerCase() !== u.name.toLowerCase()) && u.login, m.until && (expired ? t('access.expiredOn' as Key, { date: shortDate(m.until) }) : t('access.untilOn' as Key, { date: shortDate(m.until) })), u.localOnly && t('access.localOnly' as Key), !u.active && t('access.inactive' as Key)].filter(Boolean).join(' · ');
          return <div className={`at-access-person ${own ? '' : 'is-default'} ${expired ? 'is-expired' : ''} ${open ? 'is-more' : ''}`} data-user={u.id} role="rowgroup">
            <div className="at-access-tr" role="row">
              <span role="rowheader" className="at-access-name"><button type="button" className="at-access-name-hit" data-action="person-more" aria-expanded={open} onClick={() => setMore(open ? null : u.id)}><strong>{u.name}</strong>{sub && <small>{sub}</small>}</button></span>
              {m.all ? <span role="cell" aria-colspan={Math.max(floors.length, 1)} className="at-access-td is-all" style={{ "--at-span": String(Math.max(floors.length, 1)) } as Record<string, string>}><span className="at-access-where">{t('access.allBuildings' as Key)}</span>{chip({ user: u.id, floor: ALL_BUILDINGS }, m.role, t('access.roleIn' as Key, { building: t('access.allBuildings' as Key), name: u.name }))}</span>
                : floors.map(f => <span role="cell" className="at-access-td" data-floor={f.floor_id}><span className="at-access-where">{f.name}</span>{chip({ user: u.id, floor: f.floor_id }, cellRole(m, f.floor_id), t('access.roleIn' as Key, { building: f.name, name: u.name }))}</span>)}
              <span role="cell" className="at-access-acts">{onViewAs && <button type="button" className="hm-icon-btn" data-action="view-as" aria-label={`${t('access.viewAs' as Key)}: ${u.name}`} title={t('access.viewAs' as Key)} onClick={() => onViewAs(u)}><Icon name="eye" size={20} /></button>}</span>
            </div>
            {open && <div className="at-access-more" data-more={u.id} role="row"><div role="cell" className="at-access-more-in">
              <label className="at-check at-access-all"><Switch on={!!m.all} label={`${t('access.allBuildings' as Key)}: ${u.name}`} onToggle={() => setMember(u.id, x => { if (x.all) { const r = x.role; putRole(x, ALL_BUILDINGS, undefined, floorIds); if (r) x.buildings = Object.fromEntries(floorIds.map(f => [f, r])); } else putRole(x, ALL_BUILDINGS, Object.values(x.buildings ?? {})[0] ?? (access.roles.staff ? 'staff' : roles[0]?.[0]), floorIds); })} /><span>{t('access.allBuildings.long' as Key)}</span></label>
              <label className="at-field at-access-until"><span>{t('access.until' as Key)}</span><Field type="date" value={m.until ?? ''} label={`${t('access.until' as Key)}: ${u.name}`} onCommit={v => setMember(u.id, x => { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) x.until = v; else delete x.until; })} /></label>
              {people.length > 1 && <label className="at-field at-access-copy"><span>{t('access.copyFrom' as Key)}</span><select aria-label={`${t('access.copyFrom' as Key)}: ${u.name}`} value="" onChange={e => { const from = (e.target as HTMLSelectElement).value; if (!from) return; void edit(a => { const next: AccessMember = structuredClone(effectiveMember(a, from)); delete next.until; if (a.members[u.id]?.until) next.until = a.members[u.id].until; a.members = { ...a.members, [u.id]: next }; }); }}><option value="">—</option>{people.filter(o => o.id !== u.id).map(o => <option value={o.id}>{o.name}{sameName(o) && o.login ? ` (${o.login})` : ''}</option>)}</select></label>}
            </div></div>}
          </div>; })}
      </div>}
      {users && !people.length && <p className="hm-muted at-access-empty">{t('access.people.none' as Key)}</p>}
      {admins.length > 0 && <p className="hm-muted at-access-admins">{t('access.admins' as Key, { n: admins.length })} {admins.map((u, i) => <span data-user={u.id}>{i ? ', ' : ''}{u.name}</span>)}</p>}
      {users && <div className="at-access-legend" aria-hidden="true">{(['full', 'lights', 'view'] as const).map(mode => <span className={`tone-${mode}`}><i />{t(`access.can.${mode}` as Key)}</span>)}<span className="tone-none"><i />{t('access.noAccess' as Key)}</span></div>}
      {free.length > 0 && <p className="at-access-warn at-access-free">{t('access.unassigned.short' as Key, { rooms: roomsOf(free.map(a => a.area_id)) })}</p>}
      <div className="hm-rows at-access-newusers">
        <div className="hm-setting at-setting-row" data-access="new-users"><span>{t('access.newUsers' as Key)}<small className="hm-muted">{t('access.newUsers.hint' as Key)}</small></span><select aria-label={t('access.newUsers' as Key)} value={access.newUsers} onChange={e => { const v = (e.target as HTMLSelectElement).value as AccessConfig['newUsers']; void edit(a => ({ ...a, newUsers: v })); }}><option value="none">{t('access.newUsers.none' as Key)}</option><option value="default">{t('access.newUsers.default' as Key)}</option></select></div>
        {access.newUsers === 'default' && <div className="hm-setting at-setting-row" data-access="default"><span>{t('access.defaultBuilding' as Key)}</span><span className="at-access-pair"><select aria-label={t('access.defaultBuilding' as Key)} value={access.defaultBuilding ?? ''} onChange={e => { const v = (e.target as HTMLSelectElement).value || undefined; void edit(a => ({ ...a, defaultBuilding: v })); }}><option value="">—</option>{floors.map(f => <option value={f.floor_id}>{f.name}</option>)}</select><select aria-label={t('access.defaultRole' as Key)} value={access.defaultRole ?? ''} onChange={e => { const v = (e.target as HTMLSelectElement).value || undefined; void edit(a => ({ ...a, defaultRole: v })); }}><option value="">{t('access.noAccess' as Key)}</option>{roles.map(([id]) => <option value={id}>{rn(id)}</option>)}</select></span></div>}
      </div>
    </section>

    <div className="at-access-extras">
      <details className="hm-fold at-access-fold" data-access="roles"><summary><span><strong>{t('access.roles.title' as Key)}</strong><small className="hm-muted">{t('access.roles.sub' as Key)}</small></span><Icon name="next" size={18} /></summary><div className="at-access-fold-body at-access-roles">
        {roles.map(([id, r]) => <details className="hm-fold at-access-role" data-role={id}><summary><span className={`at-access-role-head tone-${r.mode}`}><i aria-hidden="true" /><span><strong>{rn(id)}</strong><small className="hm-muted">{roleLine(r, t)}</small></span></span><Icon name="next" size={18} /></summary><div className="at-access-role-body">
          <label className="at-field"><span>{t('access.role.name' as Key)}</span><Field value={r.name || rn(id)} maxLength={40} label={`${t('access.role.name' as Key)}: ${rn(id)}`} onCommit={v => { if (v.trim() && roleNameTaken(access.roles, id, v.slice(0, 40), rn)) return t('access.role.nameTaken' as Key); return edit(a => { a.roles[id] = { ...a.roles[id], name: v.trim() === roleName(id, { name: '' }, t) ? '' : v.trim().slice(0, 40) }; }); }} /></label>
          <label className="at-field"><span>{t('access.role.mode' as Key)}</span><select value={r.mode} onChange={e => { const md = (e.target as HTMLSelectElement).value as AccessMode; void edit(a => { a.roles[id] = { ...a.roles[id], mode: md }; }); }}>{ACCESS_MODES.map(md => <option value={md}>{t(`access.can.${md}` as Key)}</option>)}</select></label>
          <fieldset className="at-access-checks"><legend>{t('access.role.sections' as Key)}</legend>{ACCESS_SECTIONS.map(s => <label className="at-check"><input type="checkbox" checked={r.sections.includes(s)} onChange={() => void edit(a => { const cur = a.roles[id].sections; a.roles[id] = { ...a.roles[id], sections: cur.includes(s) ? cur.filter(x => x !== s) : ACCESS_SECTIONS.filter(x => x === s || cur.includes(x)) }; })} />{t(`section.${s}` as Key)}</label>)}</fieldset>
          <fieldset className="at-access-checks"><legend>{t('access.role.modules' as Key)}</legend>{ACCESS_MODULES.map(md => <label className="at-check"><input type="checkbox" checked={r.modules.includes(md)} onChange={() => void edit(a => { const cur = a.roles[id].modules; a.roles[id] = { ...a.roles[id], modules: cur.includes(md) ? cur.filter(x => x !== md) : ACCESS_MODULES.filter(x => x === md || cur.includes(x)) }; })} />{t(`access.module.${md}` as Key)}</label>)}</fieldset>
          <div className="hm-chips"><button type="button" className="hm-pill" data-action="role-copy" onClick={() => void edit(a => { const c = copyRole(a.roles, id, copyName(a.roles, rn(id))); return { ...a, roles: c.roles }; })}>{t('access.role.copy' as Key)}</button>
            {roles.length > 1 && <button type="button" className="hm-pill" data-action="role-delete" onClick={() => ask({ text: t('access.role.deleteAsk' as Key, { name: rn(id) }), yes: t('access.role.delete' as Key), run: () => { void save(c => { c.access = withoutRole(c.access ?? defaultAccess(), id); for (const [k, d] of Object.entries(c.devices)) if (d.roles?.includes(id)) { const left = d.roles.filter(x => x !== id); c.devices[k] = { ...d, roles: left }; } }); } })}>{t('access.role.delete' as Key)}</button>}</div>
        </div></details>)}
      </div></details>

      <details className="hm-fold at-access-fold" data-access="buildings"><summary><span><strong>{t('access.buildings.title' as Key)}</strong><small className="hm-muted">{t('access.buildings.sub' as Key, { n: floors.length })}</small></span><Icon name="next" size={18} /></summary><div className="at-access-fold-body">
        <p className="hm-muted at-access-hint">{floors.length ? t('access.buildings.hint' as Key) : t('access.noFloors' as Key)}</p>
        <div className="hm-rows">{floors.map(f => { const areas = registry.areas.filter(a => a.floor_id === f.floor_id); return <div className="hm-setting at-access-building" data-floor={f.floor_id}><span><strong>{f.name}</strong><small className="hm-muted">{roomsOf(areas.map(a => a.area_id)) || t('access.areas' as Key, { n: 0 })}</small></span><span className="hm-badge">{t('access.areas' as Key, { n: areas.length })}</span></div>; })}
          {free.length > 0 && <div className="hm-setting at-access-building is-free" data-floor={NO_BUILDING}><span><strong>{t('access.noBuilding' as Key)}</strong><small className="hm-muted">{roomsOf(free.map(a => a.area_id))}</small><small className="at-access-warn">{t('access.unassigned.hint' as Key)}</small></span><span className="hm-badge tone-warning">{t('access.areas' as Key, { n: free.length })}</span></div>}
        </div></div></details>

      <details className="hm-fold at-access-fold" data-access="tablets"><summary><span><strong>{t('access.tablets' as Key)}</strong><small className="hm-muted">{screens?.length ? t('access.tablets.sub' as Key, { n: screens.length }) : t('access.tablets.subNone' as Key)}</small></span><Icon name="next" size={18} /></summary><div className="at-access-fold-body">
        <p className="hm-muted at-access-hint">{t('access.tablets.hint' as Key)}</p>
        {screens && !screens.length && <p className="hm-muted">{t('access.tablets.none' as Key)}</p>}
        {screens && screens.length > 0 && <div className="hm-rows">{screens.map(s => { const b = access.profiles[s.id];
          return <div className="hm-setting at-access-tablet" data-profile={s.id}><span><strong>{s.name}</strong></span><span className="at-access-pair">
            <select aria-label={`${t('access.building' as Key)}: ${s.name}`} value={b?.building ?? ''} onChange={e => { const v = (e.target as HTMLSelectElement).value; void edit(a => { const p = { ...a.profiles }; if (v) p[s.id] = { building: v, role: p[s.id]?.role ?? (a.roles.tablet ? 'tablet' : Object.keys(a.roles)[0]) }; else delete p[s.id]; a.profiles = p; }); }}><option value="">{t('access.tablet.free' as Key)}</option>{floors.map(f => <option value={f.floor_id}>{floorName(f.floor_id)}</option>)}</select>
            {b && <select aria-label={`${t('access.role.mode' as Key)}: ${s.name}`} value={b.role} onChange={e => { const r = (e.target as HTMLSelectElement).value; void edit(a => { if (r) a.profiles = { ...a.profiles, [s.id]: { ...a.profiles[s.id], role: r } }; }); }}>{roles.map(([id]) => <option value={id}>{rn(id)}</option>)}</select>}
          </span></div>; })}</div>}
      </div></details>
    </div>
  </div>;

  /** A column's head: the building's name; pressing it gives one role to everybody in that building at once. */
  function chipHead(floor: string, name: string) {
    const at = { user: '*', floor }, open = isOpen(at);
    return <span className="at-access-cell-in" onKeyDown={escape}>
      <button type="button" className="at-access-colbtn" data-opens="menu" data-action="column" data-floor={floor} aria-haspopup="menu" aria-expanded={open} title={t('access.column.title' as Key, { building: name })} onClick={() => setMenu(open ? null : at)}><span>{name}</span><Icon name="chevronDown" size={14} /></button>
      {open && roleMenu(at, undefined, t('access.column.title' as Key, { building: name }))}
    </span>;
  }
}
/** «Кому видно» of a device in «Устройства»: everyone who has its room, or only the roles ticked. */
export function WhoSees({ value, roles, t, onChange }: { value: string[] | undefined; roles: Record<string, AccessRole> | undefined; t: T; onChange: (v: string[] | undefined) => void }) {
  const all = roles ?? (DEFAULT_ROLES as Record<string, AccessRole>), list = Object.entries(all);
  return <div className="at-field at-access-whosees"><span>{t('access.who' as Key)}</span>
    <select aria-label={t('access.who' as Key)} value={value ? 'roles' : 'all'} onChange={e => onChange((e.target as HTMLSelectElement).value === 'roles' ? [] : undefined)}><option value="all">{t('access.who.all' as Key)}</option><option value="roles">{t('access.who.roles' as Key)}</option></select>
    {value && <fieldset className="at-access-checks"><legend className="at-vh">{t('access.who.roles' as Key)}</legend>{list.map(([id, r]) => <label className="at-check"><input type="checkbox" checked={value.includes(id)} onChange={() => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id])} />{roleName(id, r, t)}</label>)}</fieldset>}
  </div>;
}
