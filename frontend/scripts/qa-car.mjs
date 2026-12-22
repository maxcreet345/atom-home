// The car family (src/appliances/car.*) in the preview build, inside a shadow root as in HA, on a phone (412×915) and a tablet (1280×800), light
// and dark. The house is the Criuleni snapshot of 21.11.2026 with the car's own dump of 01.12.2026 laid over it at run time (both private, never
// in git); the card's bindings are what the catalog suggests, the relay's and the pictures are added as the installer would.
//   - Home: the big tile beside the heating tile in every state — parked, charging at home, driving, asleep, a door open, door and trunk,
//     everything open, no link, no pictures, and the dump as it is (the relay loaded while the car is away: NOT «charging»);
//   - the «Машина» page: five tabs, the states that change them, history with readings and without;
//   - nothing cut off or off screen (card-checks.mjs), no sideways scroll, touch targets of 44 px, axe (serious and critical), no page errors;
//   - every field of the card is drawn somewhere (`data-role` over the tile and the five tabs = the card's bindings);
//   - commands: none while looking; what cannot be undone asks first and «Отмена» sends nothing; a press on purpose sends exactly one call to
//     the preview host (which refuses it) and the refusal is said; no link — the buttons are off; a view-only screen draws no control;
//   - the house's energy figure is the same with the card and without; the car's own tiles are gone with the card, the relay's stay;
//   - the same car after Teslemetry changed its mode to streaming (its second dump of that evening, as it is: the car charging at home), the
//     browser's clock set to the dump's moment — a card bound in streaming (94 fields, each drawn) and the card the house has, bound while the
//     car was polled (it reads on, and nothing is shouted over it); the tyre counters, the guard's word; `stream-…` screenshots.
// usage: node scripts/qa-car.mjs [out-dir]      (QA_CAR_ONLY=stream: the streamed car alone — a quick look while working; the gate is the whole run)
import { chromium } from '../node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname, basename } from 'node:path';
import { layout } from './card-checks.mjs';
import { devicesFor, suggestBindings } from '../src/model/card-catalog.ts';
import { family, readCar, carBindings, statusLine, captionLine, fullText, chargingText, carNum } from '../src/appliances/car.profiles.ts';
import { translator } from '../src/i18n/index.ts';
import '../src/i18n/all.ts';
import { fixturePath, SKIPPED } from './fixtures.mjs';
import { existsSync } from 'node:fs';
const root = resolve(import.meta.dirname, '..'), dist = resolve(root, 'dist-preview'), out = resolve(root, process.argv[2] ?? 'evidence/car'), pics = resolve(root, '../private/car'); await mkdir(out, { recursive: true });
// the car's pictures are the house's own (never in git): without them the script is skipped, not failed
for (const f of ['w-closed.webp', 'w-door.webp', 'w-trunk.webp', 'w-charging.webp']) if (!existsSync(resolve(pics, f))) { console.error(`SKIP qa-car.mjs: picture missing: private/car/${f}`); process.exit(SKIPPED); }
const live = JSON.parse(await readFile(fixturePath('criuleni-registry-live-20261121.json'), 'utf8')), dump = JSON.parse(await readFile(fixturePath('criuleni-car-20261201.json'), 'utf8')), sdump = JSON.parse(await readFile(fixturePath('criuleni-car-stream-20261201.json'), 'utf8'));
const houseConfig = JSON.parse(await readFile(fixturePath('criuleni-config-20261121.json'), 'utf8')), axe = await readFile(resolve(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
// the car's dump over the house: its devices, entities and states replace what the older snapshot has of them
function over(dump) {
  const dumpStates = Array.isArray(dump.states) ? Object.fromEntries(dump.states.map(s => [s.entity_id, s])) : dump.states, base = structuredClone(live);
  base.devices = [...base.devices.filter(d => !dump.devices.some(x => x.id === d.id)), ...dump.devices.map(d => ({ id: d.id, name: d.name_by_user ?? d.name ?? null, model: d.model ?? null, model_id: d.model_id ?? null, manufacturer: d.manufacturer ?? null, area_id: d.area_id ?? null, entry_type: d.entry_type ?? null, disabled_by: d.disabled_by ?? null, via_device_id: d.via_device_id ?? null, labels: d.labels ?? [] }))];
  base.entities = [...base.entities.filter(e => !dump.entities.some(x => x.entity_id === e.entity_id)), ...dump.entities];
  for (const [id, st] of Object.entries(dumpStates)) base.states[id] = { ...st, last_updated: st.last_updated ?? st.last_changed };
  return base;
}
const base = over(dump);
const P = family.profiles[0], dev = devicesFor(base, P)[0], own = suggestBindings(base, P, dev.id), ID = 'ccarqa1', t = translator('ru');
const relayDev = dump.devices.find(d => d.id !== dev.id), relayOf = (domain, re) => dump.entities.find(e => e.device_id === relayDev?.id && e.entity_id.startsWith(domain + '.') && re.test(e.entity_id))?.entity_id;
const relay = { relayPower: relayOf('sensor', /(?<!apparent|reactive)_power$/), relayCurrent: relayOf('sensor', /_current$/), relayVoltage: relayOf('sensor', /_voltage$/), relayToday: relayOf('sensor', /_energy_today$/), relaySwitch: relayOf('switch', /./) };
const B = { ...own, ...Object.fromEntries(Object.entries(relay).filter(([, v]) => v)) };
const PHOTOS = { closed: '/atom_home_photos/w-closed.webp', door: '/atom_home_photos/w-door.webp', trunk: '/atom_home_photos/w-trunk.webp', charging: '/atom_home_photos/w-charging.webp' };
const inst = (photos = true, { relay = true, placement = ['home'], roomId } = {}) => ({ profileId: P.id, profileVersion: P.version, deviceId: dev.id, bindings: relay ? B : own, placement, ...(roomId ? { roomId } : {}), ...(photos ? { photos: PHOTOS } : {}) });
// ---- the streamed car: the house with the second dump over it. `SB`: a card bound now; `B` on this house: the card bound while the car was polled
const sbase = over(sdump), sdev = devicesFor(sbase, P)[0], sown = suggestBindings(sbase, P, sdev.id);
const SB = { ...sown, ...Object.fromEntries(Object.entries(relay).filter(([, v]) => v && sbase.states[v])) };
// the dump's moment: the latest thing an entity of the car told, a minute on
const S_AT = Math.max(...sdump.entities.filter(e => e.device_id === sdev.id && !e.disabled_by).map(e => Date.parse(sbase.states[e.entity_id]?.last_changed ?? '')).filter(Number.isFinite)) + 60_000;
function streamVariant(name) {
  const reg = structuredClone(sbase), set = (role, state) => { const id = SB[role]; if (!id || !reg.states[id]) return; reg.states[id] = { ...reg.states[id], state: String(state), last_updated: iso(S_AT - 40_000), last_changed: iso(S_AT - 40_000) }; };
  if (name === 'ssoft') set('tireSoft', 1);
  if (name === 'shard') { set('tireSoft', 2); set('tireHard', 1); }
  if (name === 'sguard') { set('sentry', 'on'); set('sentryState', 'aware'); }
  return reg;
}
// a room of the house that has the most devices (no room is named in this file)
const ROOM = (() => { const n = new Map(); for (const d of base.devices) if (d.area_id) n.set(d.area_id, (n.get(d.area_id) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; })();
const iso = ms => new Date(ms).toISOString();
/** The house with the car in one state: only the car's own states are changed, by the card's fields. */
function variant(name, NOW = Date.now()) {
  const reg = structuredClone(base), set = (role, state, attrs) => { const id = B[role]; if (!id || !reg.states[id]) return; reg.states[id] = { ...reg.states[id], state: String(state), attributes: { ...reg.states[id].attributes, ...(attrs ?? {}) }, last_updated: iso(NOW - 40_000), last_changed: iso(NOW - 40_000) }; };
  const many = o => { for (const [k, v] of Object.entries(o)) Array.isArray(v) ? set(k, v[0], v[1]) : set(k, v); };
  if (name === 'real') return reg;
  many({ lock: 'locked', userPresent: 'off', status: 'on', climate: 'off' }); // «parked»: the dump with the car locked, nobody in it and the climate off
  if (name === 'charging') many({ location: 'home', charging: 'charging', cable: 'on', cableType: 'iec', charge: 'on', port: 'open', chargerPower: 7, chargerVoltage: 231, chargerCurrent: 32, chargeRate: 38, energyAdded: 11.6, timeToFull: iso(NOW + 250 * 60_000), battery: 46, usable: 45, range: 205, rangeIdeal: 205, limit: 90, amps: 32, phases: 'off', relayPower: 7360, relayCurrent: 32.1, relayToday: 11.9, inside: 14 });
  if (name === 'driving') many({ rangeIdeal: 280, shift: 'd', speed: 62, power: 18, destination: 'Дом', route: 'home', arrival: iso(NOW + 34 * 60_000), distance: 14.2, socArrival: 57, traffic: 3, location: 'not_home', userPresent: 'on', climate: ['heat_cool', { temperature: 20 }], inside: 20, seatFl: 'low', battery: 61, usable: 60, range: 272, rangeEst: 245, media: 'playing', relayPower: 3.1 });
  if (name === 'asleep') many({ status: 'off' });
  if (['door', 'open', 'allopen'].includes(name)) many({ lock: 'unlocked', doorFl: 'on' });
  if (['open', 'allopen'].includes(name)) many({ trunk: 'open' });
  if (name === 'allopen') many({ doorRl: 'on', frunk: 'open', port: 'open', vent: 'open', windowFl: 'on', windowFr: 'on', windowRl: 'on', windowRr: 'on' });
  if (name === 'tires') many({ tireWarnRl: 'on', tireRl: 2.1 });
  if (name === 'offline') for (const [role, id] of Object.entries(own)) if (reg.states[id]) set(role, 'unavailable');
  return reg;
}
const STATES = ['parked', 'charging', 'driving', 'asleep', 'door', 'open', 'allopen', 'offline', 'tires', 'real'];
// a state is made when the page asks for it: «через 4 ч 10 мин» and «только что» are counted from that moment, not from the script's start
const served = {}, fixture = s => { const stream = /^s(real|soft|hard|guard)$/.test(s), at = stream ? S_AT : Date.now(), reg = stream ? streamVariant(s) : variant(s, at); served[s] = { reg, at }; return JSON.stringify(reg); };
/** what the model says of the state the page was given: the tile and the page must say the same (no place of the house is typed into this file) */
const say = (s, b = B) => statusLine(readCar(served[s].reg, b, served[s].at), served[s].at, t, 'ru');
const cfgOf = (theme, { card = true, photos = true, extra = {}, lang = 'ru', relay = true, placement, roomId } = {}) => JSON.stringify({ ...houseConfig, ...extra, home: { ...houseConfig.home, theme, language: lang }, profileInstances: { ...(houseConfig.profileInstances ?? {}), ...(card ? { [ID]: inst(photos, { relay, placement, roomId }) } : {}) } });
// history for the preview host, made here in the QA layer only: today's readings, the statistics of a month, the journal's rows
function history(NOW = Date.now(), B_ = B, base_ = base) {
  const B = B_, base = base_; // the card's fields and the house they are read in (the streamed one has its own)
  const num = Object.entries(B).filter(([, id]) => id.startsWith('sensor.') && Number.isFinite(Number(base.states[id]?.state))), today = {}, hourMean = {}, day = {};
  const midnight = new Date(NOW); midnight.setHours(0, 0, 0, 0);
  for (const [role, id] of num) { const cur = Number(base.states[id].state), amp = Math.max(1, Math.abs(cur) * 0.12), wave = (i, n) => cur + Math.sin(i * 0.9 + role.length) * amp * 0.5 * (1 - i / n) + Math.cos(i * 0.37) * amp * 0.2 * (1 - i / n);
    const span = Math.max(NOW - midnight.getTime(), 2 * 3600_000), pts = []; for (let i = 0; i <= 24; i++) pts.push([NOW - span + span * i / 24, wave(i, 24)]); today[id] = pts;
    const hours = []; for (let i = 30 * 24; i >= 1; i--) { const at = Math.floor(NOW / 3600_000) * 3600_000 - i * 3600_000, v = wave(30 * 24 - i, 30 * 24); hours.push([at, v, v + amp * 0.1]); } hourMean[id] = hours;
    const days = []; for (let i = 30; i >= 1; i--) { const d = new Date(NOW); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push([d.getTime(), 20 + (i % 5) * 9]); } day[id] = days; }
  const at = min => (NOW - min * 60_000) / 1000, text = {};
  text[B.lock] = [{ s: 'locked', lu: at(600) }, { s: 'unlocked', lu: at(95) }, { s: 'locked', lu: at(70) }]; text[B.doorFl] = [{ s: 'off', lu: at(600) }, { s: 'on', lu: at(94) }, { s: 'off', lu: at(71) }];
  text[B.charging] = [{ s: 'disconnected', lu: at(600) }, { s: 'charging', lu: at(55) }, { s: 'complete', lu: at(12) }]; text[B.shift] = [{ s: 'p', lu: at(600) }, { s: 'd', lu: at(240) }, { s: 'p', lu: at(200) }]; text[B.climate] = [{ s: 'off', lu: at(600) }, { s: 'heat_cool', lu: at(245) }, { s: 'off', lu: at(198) }];
  return { today, stats: { hour: {}, day, five: {}, hourMean, dayMinMax: {} }, text };
}
const server = createServer(async (req, res) => { try { const u = new URL(req.url, 'http://l');
  if (u.pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#root{height:100%}</style><div id="root"></div><script type="module">import "/atom-preview.js";window.ready=true</script>'); return; }
  const fx = /^\/fixture-(\w+)\.json$/.exec(u.pathname); if (fx) { res.setHeader('content-type', 'application/json'); res.end(fixture(fx[1])); return; }
  if (u.pathname === '/history.json') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(u.searchParams.has('stream') ? history(S_AT, SB, sbase) : history())); return; }
  if (u.pathname.startsWith('/atom_home_photos/')) { res.setHeader('content-type', 'image/webp'); res.end(await readFile(resolve(pics, basename(decodeURIComponent(u.pathname))))); return; }
  const p = resolve(dist, '.' + decodeURIComponent(u.pathname)); res.setHeader('content-type', ({ '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' })[extname(p)] ?? 'application/octet-stream'); res.end(await readFile(p)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(), checks = [], errors = [];
const check = (n, p, d = {}) => { checks.push({ n, p: !!p, ...d }); if (!p) console.log('FAIL', n, JSON.stringify(d).slice(0, 600)); };
const R = 'document.getElementById("root").shadowRoot';
const VIEWS = [['phone', { width: 412, height: 915 }], ['tablet', { width: 1280, height: 800 }]];
const TABS = ['overview', 'climate', 'charge', 'history', 'service'];
const WORD = { parked: /^Стоит · /, charging: /^Заряжается · \d+,\d\sкВт$/, driving: /^Едет · Дом (завтра )?в \d\d:\d\d$/, asleep: /^Спит · /, door: /^Не заперта · дверь водителя$/, open: /^Не заперта · дверь водителя$/, allopen: /^Не заперта · дверь водителя$/, offline: /^Нет связи · данные /, tires: /^Стоит · /, real: /./ /* whatever the dump says: the model's own line, checked against the tile above */ };
try {
  for (const [vp, size] of VIEWS) for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: vp === 'phone' }), tag = `${vp}/${theme}`;
    // `page` and `pre` change once, below: the streamed car is looked at in a context of its own, whose clock is the dump's
    const listen = pg => { pg.on('pageerror', e => errors.push(`${tag}: ${e.message}`)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${tag}: ${m.text()}`); }); return pg; };
    let page = listen(await ctx.newPage()), pre = '';
    const open = async (hash, fx = 'parked', o = {}) => { await page.goto('about:blank'); await page.goto(origin + '/?shadow=1' + hash); await page.waitForFunction(() => window.ready);
      await page.evaluate(async ([cfg, fx, admin, hist, user, users, scopes]) => { localStorage.clear(); localStorage.setItem('atom-home:config', cfg); if (scopes) { localStorage.setItem('atom-home:layout-device', 'qa'); localStorage.setItem('atom-home:preview-layouts', JSON.stringify({ profiles: { qa: { name: 'QA', scopes, rev: 1, updated: 0 } } })); } if (user) { window.__userId = user; window.__authUsers = users; }
        if (hist) { const h = await (await fetch(hist === 'stream' ? '/history.json?stream=1' : '/history.json')).json(); window.__weatherHistory = h.today; window.__energyStats = h.stats; window.__camHistory = h.text; }
        window.__beforeDraw = h => h.setAdmin(admin); await window.mountPreview(document.getElementById('root'), await (await fetch(`/fixture-${fx}.json`)).json()); }, [o.cfg ?? cfgOf(theme, o), fx, o.admin ?? true, o.hist ?? false, o.user ?? null, o.users ?? null, o.scopes ?? null]);
      await page.waitForTimeout(o.wait ?? 700); };
    const shot = n => page.screenshot({ path: resolve(out, `${pre}${vp}-${theme}-${n}.png`) });
    const sent = () => page.evaluate(() => window.atomPreview.host.log.filter(c => c.domain !== 'ws').map(c => `${c.domain}.${c.service} ${c.data.entity_id ?? ''}${c.data.option ? ' ' + c.data.option : ''}`));
    const q = (sel, f = 'textContent') => page.evaluate(`[...${R}.querySelectorAll(${JSON.stringify(sel)})].map(e => e.${f})`);
    const one = async (sel, f = 'innerText') => ((await q(sel, f))[0] ?? '').replace(/\u00a0/g, ' ');
    const sideways = () => page.evaluate(`(() => { const m = ${R}.querySelector('.hm-main'); return document.documentElement.scrollWidth > innerWidth || (m && m.scrollWidth > m.clientWidth + 1); })()`);
    const small = sel => page.evaluate(`[...${R}.querySelectorAll(${JSON.stringify(sel)})].filter(b => b.getAttribute('role') !== 'switch' && b.offsetWidth && (b.offsetWidth < 44 || b.offsetHeight < 44)).map(b => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24) + ' ' + b.offsetWidth + 'x' + b.offsetHeight)`);
    const runAxe = async sel => { await page.addScriptTag({ content: axe }); return page.evaluate(async sel => { const el = document.getElementById('root').shadowRoot.querySelector(sel); if (!el) return ['nothing to check']; const r = await window.axe.run(el, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], rules: { region: { enabled: false } } }); return r.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => `${n.target.flat().join(' ')} ${(n.any[0]?.message ?? '').slice(0, 90)}`).join(' | ').slice(0, 400)}`); }, sel); };
    const roles = () => page.evaluate(`[...${R}.querySelectorAll('.at-car-tile [data-role], .at-car-page [data-role], .at-car-page[data-role]')].flatMap(e => e.dataset.role.split(' ')).filter(Boolean)`);
    polled: { if (process.env.QA_CAR_ONLY === 'stream') break polled;
    // ---- Home: the tile in every state, beside the heating tile
    for (const state of STATES) {
      await open('#home', state);
      const tile = await page.evaluate(`(() => { const c = ${R}.querySelector('.at-car-tile'), h = ${R}.querySelector('.at-heat-tile'); if (!c) return null; const a = c.getBoundingClientRect(), b = h?.getBoundingClientRect(); return { line: c.querySelector('.at-car-tile-head small').innerText, w: Math.round(a.width), h: Math.round(a.height), hw: b ? Math.round(b.width) : null, hh: b ? Math.round(b.height) : null, sameRow: b ? Math.abs(a.top - b.top) < 2 : null, pic: c.querySelector('[data-car-picture]')?.dataset.carPicture, tags: [...c.querySelectorAll('.at-car-tags i')].map(i => i.textContent), soc: c.querySelector('.at-car-soc b').textContent, acts: [...c.querySelectorAll('.at-car-acts button')].map(b => b.innerText.trim() + (b.disabled ? ' (off)' : '')), cls: c.className, loaded: [...c.querySelectorAll('img')].every(i => i.complete && i.naturalWidth > 0) }; })()`);
      check(`${tag}/${state}: the tile is on Home`, !!tile);
      if (!tile) continue;
      const line = tile.line.replace(/\u00a0/g, ' ');
      check(`${tag}/${state}: its line is the model's`, line === say(state).replace(/\u00a0/g, ' ') && WORD[state].test(line), { line, want: say(state) });
      check(`${tag}/${state}: the heating tile's footprint`, vp === 'phone' ? tile.w > size.width - 40 && tile.hw === tile.w : tile.w === tile.hw && tile.h === tile.hh && tile.sameRow, tile);
      const want = { parked: ['closed', []], charging: ['charging', []], driving: ['closed', []], asleep: ['closed', []], door: ['door', []], open: ['trunk', ['Дверь водителя']], allopen: ['trunk', ['Дверь водителя', 'и ещё 4']], offline: ['closed', []], tires: ['closed', []], real: ['closed', []] }[state];
      check(`${tag}/${state}: the picture and what it does not show`, tile.pic === want[0] && JSON.stringify(tile.tags) === JSON.stringify(want[1]) && tile.loaded, { pic: tile.pic, tags: tile.tags, loaded: tile.loaded });
      check(`${tag}/${state}: one colour at a time`, tile.cls.includes(` tone-${{ charging: 'on', driving: 'on', door: 'warn', open: 'warn', allopen: 'warn', real: 'warn' }[state] ?? 'none'} `), { cls: tile.cls });
      check(`${tag}/${state}: three buttons, off only without a link`, tile.acts.length === 3 && tile.acts.every(a => / \(off\)$/.test(a) === (state === 'offline')), { acts: tile.acts });
      if (state === 'charging') check(`${tag}: charging — «Стоп», the speed by the relay and when it is full`, tile.acts[2] === 'Стоп' && /^7,4 кВт\s+· до 90 % (завтра )?в \d\d:\d\d · через 4 ч (10|9) мин$/.test(await one('.at-car-tile .at-car-cap')), { cap: await one('.at-car-tile .at-car-cap'), acts: tile.acts });
      if (state === 'real') check(`${tag}: the relay loaded, the car away — nothing says «charging»`, !/кВт|Заряжается/.test(await one('.at-car-tile')) && tile.acts[2] === 'Открыть лючок' /* U04 (audit 22.12.2026): the button names the action, not the flap alone */, { text: (await one('.at-car-tile')).slice(0, 200) });
      const l = await layout(page, '.at-car-tile'); check(`${tag}/${state}: tile layout`, !l.length, { l });
      check(`${tag}/${state}: no sideways scroll`, !(await sideways()));
      const s = await small('.at-car-tile button:not(.at-car-open)'); check(`${tag}/${state}: 44 px targets on the tile`, !s.length, { s });
      if (['parked', 'charging', 'door', 'offline'].includes(state)) { const a = await runAxe('.at-car-tile'); check(`${tag}/${state}: axe on the tile`, !a.length, { a }); }
      check(`${tag}/${state}: Home — no commands`, (await sent()).length === 0);
      await page.evaluate(`${R}.querySelector('.at-car-tile').scrollIntoView({ block: vp === 'phone' ? 'center' : 'nearest' })`.replace("vp === 'phone'", String(vp === 'phone'))); await page.waitForTimeout(150); await shot(`home-${state}`);
    }
    // no pictures of the house: the drawing, and every open thing a tag
    await open('#home', 'open', { photos: false });
    const art = await page.evaluate(`(() => { const c = ${R}.querySelector('.at-car-tile'); return { pic: c.querySelector('[data-car-picture]').dataset.carPicture, svg: !!c.querySelector('.at-car-art'), tags: [...c.querySelectorAll('.at-car-tags i')].map(i => i.textContent) }; })()`);
    check(`${tag}: no pictures — the drawn car, both open things as tags`, art.pic === 'art' && art.svg && JSON.stringify(art.tags) === JSON.stringify(['Дверь водителя', 'и ещё 1']), art);
    { const l = await layout(page, '.at-car-tile'); check(`${tag}: no pictures — tile layout`, !l.length, { l }); } await shot('home-nophotos');
    // ---- the page: five tabs
    const seen = new Set();
    for (const tab of TABS) {
      await open(`#car?filter=${tab}`, 'parked', { hist: tab === 'history', wait: tab === 'history' ? 1200 : 700 });
      check(`${tag}/${tab}: the page is open on its tab`, (await q('.at-car-page', 'dataset.carTab'))[0] === tab && (await q('.hm-head h1'))[0] === 'Машина' && (await q('.at-car-tabs button.is-active'))[0] === { overview: 'Обзор', climate: 'Климат', charge: 'Зарядка', history: 'История', service: 'Сервис' }[tab]);
      if (tab === 'overview') { await page.evaluate(`${R}.querySelector('.at-car-link').click()`); await page.waitForTimeout(150); check(`${tag}: «Показать все» lists the eleven parts`, (await q('.at-car-parts .at-car-row')).length === 11); }
      for (const r of await roles()) seen.add(r);
      if (tab === 'history') { check(`${tag}: history — a chart of today's charge and the journal`, (await q('.at-car-chart svg .at-car-line')).length === 1 && (await q('.at-car-log li')).length >= 6, { log: await q('.at-car-log li') });
        await page.evaluate(`${R}.querySelector('.at-car-table').open = true`); await page.waitForTimeout(100); // as many rows as the line has points (over eight, every n-th and the last): «at least four» failed in the first minutes after midnight, when «today» has fewer readings
        const points = ((await q('.at-car-chart .at-car-line', 'getAttribute("d")'))[0] ?? '').match(/[ML]/g)?.length ?? 0, rows = (await q('.at-car-table tbody tr')).length, step = Math.ceil(points / 8), want = points <= 8 ? points : Math.ceil(points / step) + ((points - 1) % step ? 1 : 0);
        check(`${tag}: history — the table says the same readings`, points >= 1 && rows === want, { points, rows, want }); }
      const l = await layout(page, '.at-car-page'); check(`${tag}/${tab}: layout`, !l.length, { l });
      check(`${tag}/${tab}: no sideways scroll`, !(await sideways()));
      const s = await small('.at-car-page button, .at-car-page summary'); check(`${tag}/${tab}: 44 px targets`, !s.length, { s });
      const a = await runAxe('.at-car-page'); check(`${tag}/${tab}: axe`, !a.length, { a });
      check(`${tag}/${tab}: no commands`, (await sent()).length === 0);
      await page.evaluate(`${R}.querySelector('.hm-main').scrollTop = 0`); await shot(`page-${tab}-1`);
      const more = await page.evaluate(`(() => { const m = ${R}.querySelector('.hm-main'); m.scrollTop = m.scrollHeight; return m.scrollTop > 40; })()`); if (more) { await page.waitForTimeout(150); await shot(`page-${tab}-2`); }
    }
    // the tile's own fields
    await open('#home', 'parked'); for (const r of await roles()) seen.add(r);
    const lacking = Object.keys(B).filter(r => !seen.has(r)), stray = [...seen].filter(r => !(r in B));
    check(`${tag}: every field of the card is drawn somewhere (${Object.keys(B).length})`, !lacking.length && !stray.length && Object.keys(own).length === 92, { lacking, stray });
    // ---- the states on the page
    // SYS-11 (03.12.2026): the page's block headings are h2 under its h1 (h3 only inside a sheet) — every block heading below is read as h2
    for (const [state, tab, wantNote] of [['charging', 'overview', null], ['charging', 'charge', null], ['driving', 'overview', null], ['driving', 'climate', null], ['door', 'overview', /^Машина не заперта\. Открыто: дверь водителя\.$/], ['open', 'overview', /Открыто: дверь водителя, багажник\.$/], ['allopen', 'overview', /окна приоткрыты\.$/], ['asleep', 'service', /^Машина спит\. Первая команда разбудит её/], ['offline', 'overview', /^Нет связи с машиной/], ['offline', 'charge', /^Нет связи с машиной/], ['tires', 'service', null], ['real', 'charge', 'model']]) {
      await open(`#car?filter=${tab}`, state); const note = await one('.at-car-note');
      check(`${tag}/${state}/${tab}: the note`, wantNote === 'model' ? (r => (r.locked === false || r.open.length > 0) === (note !== ''))(readCar(served[state].reg, B, served[state].at)) : wantNote ? wantNote.test(note) : note === '', { note: note.length });
      const head = await one('.at-car-headline'); check(`${tag}/${state}/${tab}: the headline`, ({ charging: /^Заряжается · [\d,]+ кВт · Дом · 46 %$/, driving: /^Едет · .+ · 61 %$/, asleep: /^Спит · /, offline: /^Нет связи( · данные .+)?$/, door: /^(Не заперта|Открыто: )/ }[state] ?? /^(Стоит|Не заперта|Открыто: ) /).test(head) /* EC2-09 (06.12.2026): the page's first line is the tile's status line */, { head });
      if (state === 'charging' && tab === 'charge') { const kw = await one('.at-car-kw'), src = await one('.at-car-stage-info .at-car-sub'), cells = (await q('.at-car-dl b')).map(x => x.replace(/\u00a0/g, ' '));
        check(`${tag}: charging at home — 7,4 kW by the relay, said in words`, /^7,4\s*кВт$/.test(kw.replace(/\n/g, ' ')) && /по реле зарядки дома/.test(src) && cells[0] === '+38 км/ч' && /^4 ч (10|9) мин$/.test(cells[1]) && cells[3] === '231 В' && cells[4] === '32 А' && cells[5] === '11,9 кВт·ч', { kw, src, cells });
        check(`${tag}: charging — stop is offered, the port is not`, (await page.evaluate(`[...${R}.querySelectorAll('[data-car-act]')].map(b => b.dataset.carAct + (b.disabled ? ':off' : ''))`)).join().includes('charge,port:off,cableLock'), {}); }
      if (state === 'real') { const kw = (await one('.at-car-kw')).replace(/\n/g, ' '), row = await one('[data-role~="relayPower"].at-car-row'), rr = readCar(served.real.reg, B, served.real.at); // what the dump holds is read from it here, never typed in
        check(`${tag}: the dump — the car is not charging; the relay's own figure is said as the relay's, «not the car's»`, /^0,0\s*кВт$/.test(kw) && /Реле зарядки дома/.test(row) && row.includes(`${carNum(rr.relay.watts / 1000, 'ru', 1)} кВт`) && rr.relay.watts > 1000 && /машина не дома: это не её зарядка/.test(row) && (await one('.at-car-stage-info h2')).startsWith(chargingText(rr, t)) && !rr.isCharging, { kw, row: row.length }); }
      if (state === 'driving' && tab === 'overview') { const cells = (await q('.at-car-dl b')).map(x => x.replace(/\u00a0/g, ' ')); check(`${tag}: driving — speed, power, arrival, distance, charge on arrival, traffic, where to`, cells[0] === '62 км/ч' && cells[1] === '18 кВт' && /^\d\d:\d\d$/.test(cells[2]) && cells[3] === '14 км' && cells[4] === '57 %' && cells[5] === '3 мин' && /Куда едет\s*Дом/.test((await one('[data-role="destination route"]')).replace(/\n/g, ' ')), { cells }); }
      if (state === 'offline') check(`${tag}/${tab}: no link — every command is off, the readings are «—»`, (await page.evaluate(`[...${R}.querySelectorAll('.at-car-page [data-car-act], .at-car-page [role=switch], .at-car-page input')].every(b => b.disabled)`)) && /—/.test(await one('.at-car-page')));
      if (state === 'tires') check(`${tag}: a tyre warning is the car's own`, /Проверьте давление/.test(await one('.at-car-blk h2')) && (await q('.at-car-stat.is-bad')).length === 1);
      if (state === 'asleep') check(`${tag}: asleep — «Разбудить» is offered`, (await page.evaluate(`${R}.querySelector('[data-car-act="wake"]')?.disabled`)) === false);
      const l = await layout(page, '.at-car-page'); check(`${tag}/${state}/${tab}: layout`, !l.length, { l });
      const a = await runAxe('.at-car-page'); check(`${tag}/${state}/${tab}: axe`, !a.length, { a });
      check(`${tag}/${state}/${tab}: no commands`, (await sent()).length === 0); await shot(`state-${state}-${tab}`);
    }
    // history with nothing recorded: said, never invented
    await open('#car?filter=history', 'parked', { wait: 1200 });
    check(`${tag}: no history yet — said in words, no chart`, (await q('.at-car-chart')).length === 0 && /За этот срок данных ещё нет|История здесь недоступна/.test(await one('.at-car-blk')) && (await q('.at-car-log li')).length === 0, { text: (await one('.at-car-blk')).slice(0, 160) });
    await shot('page-history-empty');
    if (vp === 'tablet') { // a week and a month, another sensor, the keyboard on the chart
      await open('#car?filter=history', 'parked', { hist: true, wait: 1200 });
      for (const [p, label] of [['week', '7 дней'], ['month', '30 дней']]) { await page.locator('.at-car-chip', { hasText: label }).click(); await page.waitForTimeout(700); check(`${tag}: history — ${p}`, (await q('.at-car-chart svg .at-car-line')).length === 1, { text: (await one('.at-car-blk')).slice(0, 200) }); await shot(`page-history-${p}`); }
      await page.locator('[data-car-sensor="temps"]').click(); await page.waitForTimeout(700); check(`${tag}: history — «Салон и улица» draws two lines with a legend`, (await q('.at-car-chart svg .at-car-line')).length === 2 && (await q('.at-car-legend span')).length === 2);
      await page.locator('[data-car-chart]').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
      // EC-12 (03.12.2026): a below-zero reading has the typographic minus «−», never the hyphen
      check(`${tag}: history — the arrow keys read a point`, /Салон −?\d+(,\d)?° · Улица −?\d+(,\d)?°$/.test(await one('.at-car-tip')), { tip: await one('.at-car-tip') }); await shot('page-history-temps-keys');
      await page.locator('[data-car-sensor="odometer"]').click(); await page.waitForTimeout(700); check(`${tag}: history — a counter over a month is what each day added`, /Счётчик показан по дням/.test(await one('.at-car-panel')));
      check(`${tag}: history — no commands`, (await sent()).length === 0);
    }
    if (theme === 'light') {
      // ---- commands, on purpose, against the preview host (it refuses every call)
      const press = async sel => { await page.evaluate(`${R}.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`); await page.locator(sel).first().click(); await page.waitForTimeout(300); };
      await open('#home', 'parked'); await press('.at-car-tile [data-car-act="lock"]');
      const ask = await one('.at-setup-ask p'); check(`${tag}: unlocking from the tile asks first`, /^Открыть машину\?/.test(ask) && (await sent()).length === 0, { ask }); await shot('ask-unlock');
      await page.locator('.at-setup-ask [data-answer="no"]').click(); await page.waitForTimeout(200); check(`${tag}: «Отмена» sends nothing`, (await sent()).length === 0 && (await q('.at-setup-ask:not(.is-leaving)')).length === 0);
      await press('.at-car-tile [data-car-act="lock"]'); await page.locator('.at-setup-ask [data-answer="yes"]').click(); await page.waitForTimeout(400);
      let log = await sent(); check(`${tag}: «Открыть» sends one unlock to the car's lock`, log.length === 1 && log[0] === `lock.unlock ${B.lock}`, { n: log.length }); check(`${tag}: the refusal is said on the tile`, (await q('.at-car-tile .at-car-cap.is-err')).length === 1);
      // U04 (audit 22.12.2026): a tap on «Открыть лючок» on Home asks before it moves anything on the car; «Отмена» sends nothing, «Открыть» one command
      await open('#home', 'parked'); const before = (await sent()).length; await press('.at-car-tile [data-car-act="port"]');
      const portAsk = await one('.at-setup-ask p'); check(`${tag}: opening the charge port from the tile asks first`, /^Открыть лючок зарядки\?/.test(portAsk) && (await sent()).length === before, { ask: portAsk });
      await page.locator('.at-setup-ask [data-answer="no"]').click(); await page.waitForTimeout(200); check(`${tag}: the port's «Отмена» sends nothing`, (await sent()).length === before);
      await press('.at-car-tile [data-car-act="port"]'); await page.locator('.at-setup-ask [data-answer="yes"]').click(); await page.waitForTimeout(400); const portSent = await sent(); check(`${tag}: «Открыть» sends one open_cover to the bound port`, portSent.length === 1 && portSent[0] === `cover.open_cover ${B.port}`, { portSent });
      await open('#home', 'parked'); await press('.at-car-tile [data-car-act="climate"]'); log = await sent(); check(`${tag}: the climate turns on at once`, log.length === 1 && log[0] === `climate.turn_on ${B.climate}`, { n: log.length });
      await open('#home', 'parked'); await page.evaluate(`${R}.querySelector('.at-car-open').click()`); await page.waitForTimeout(500); check(`${tag}: a tap beside the buttons opens the page`, (await q('.at-car-page')).length === 1 && (await page.evaluate(() => location.hash)) === '#car' && (await sent()).length === 0);
      await open('#car', 'door'); await press('[data-car-act="lock"]'); log = await sent(); check(`${tag}: locking does not ask`, log.length === 1 && log[0] === `lock.lock ${B.lock}` && (await q('.at-setup-ask')).length === 0, { n: log.length });
      await open('#car', 'parked');
      for (const [k, re] of [['trunk', /^Открыть багажник\?/], ['frunk', /закрывается только рукой/i], ['vent', /^Приоткрыть окна\?/]]) { await press(`[data-car-act="${k}"]`); const a = await one('.at-setup-ask p'); check(`${tag}: ${k} asks first`, re.test(a) && (await sent()).length === 0, { a }); if (k === 'frunk') await shot('ask-frunk'); await page.locator('.at-setup-ask [data-answer="no"]').click(); await page.waitForTimeout(150); }
      await press('[data-car-act="sentry"]'); log = await sent(); check(`${tag}: the guard switches at once`, log.length === 1 && log[0] === `switch.turn_on ${B.sentry}`, { n: log.length }); check(`${tag}: the refusal is said on the page`, /^Не получилось: /.test(await one('.at-car-note.is-bad')));
      await open('#car', 'allopen'); check(`${tag}: an open front trunk cannot be closed from here («Закрыть рукой»)`, (await page.evaluate(`(b => b.disabled && /Закрыть рукой/.test(b.innerText))(${R}.querySelector('[data-car-act="frunk"]'))`)));
      await press('[data-car-act="trunk"]'); log = await sent(); check(`${tag}: an open trunk closes at once`, log.length === 1 && log[0] === `cover.close_cover ${B.trunk}`, { n: log.length });
      await open('#car?filter=climate', 'parked'); await press('[data-car-act="temp+"]'); await press('[data-car-act="temp+"]'); await page.waitForTimeout(900); log = await page.evaluate(() => window.atomPreview.host.log.filter(c => c.domain !== 'ws').map(c => `${c.service} ${c.data.temperature}`));
      check(`${tag}: two taps on «+» are one command, a degree warmer`, log.length === 1 && log[0] === 'set_temperature 21', { log });
      // EC-13 (03.12.2026): seat taps add up on the button and one command goes out when they stop (700 ms) — waited for as «+» is above
      await open('#car?filter=climate', 'parked'); await press('[data-car-act="seatFl"]'); log = await sent(); check(`${tag}: a seat tap sends nothing while the taps may go on`, log.length === 0, { n: log.length });
      await page.waitForTimeout(900); log = await sent(); check(`${tag}: a seat tap sends the next step of its own list`, log.length === 1 && log[0] === `select.select_option ${B.seatFl} medium`, { n: log.length, last: log[0]?.split(' ').pop() });
      { const opts = served.parked.reg.states[B.seatFl].attributes.options, from = served.parked.reg.states[B.seatFl].state, want = opts[(opts.indexOf(from) + 3) % opts.length];
        await open('#car?filter=climate', 'parked'); for (let i = 0; i < 3; i++) await press('[data-car-act="seatFl"]'); await page.waitForTimeout(900); log = await sent();
        check(`${tag}: three quick seat taps are one command, three steps on`, opts.length > 3 && log.length === 1 && log[0] === `select.select_option ${B.seatFl} ${want}`, { n: log.length, last: log[0]?.split(' ').pop(), want }); }
      await open('#car?filter=charge', 'parked'); check(`${tag}: no cable — «Начать зарядку» is off and says why`, (await page.evaluate(`${R}.querySelector('[data-car-act="charge"]').disabled`)) && /заработает, когда подключите кабель/.test(await one('.at-car-panel')));
      check(`${tag}: the daily preset is the house's 90 %`, (await page.locator('.at-car-chip', { hasText: 'Каждый день' }).innerText()).includes('90')); await page.locator('.at-car-chip', { hasText: /^\s*80 %\s*$/ }).click(); await page.waitForTimeout(300); log = await page.evaluate(() => window.atomPreview.host.log.filter(c => c.domain !== 'ws').map(c => `${c.domain}.${c.service} ${c.data.value}`)); check(`${tag}: «80 %» sets the limit with one command`, log.length === 1 && log[0] === 'number.set_value 80', { log });
      await open('#car?filter=service', 'parked');
      for (const [k, re] of [['honk', /^Посигналить\?/], ['homelink', /^Открыть или закрыть ворота гаража\?/] /* EC-06 (owner, 03.12.2026) */, ['keyless', /^Разрешить поездку без ключа\?/]]) { await press(`[data-car-act="${k}"]`); const a = await one('.at-setup-ask p'); check(`${tag}: ${k} asks first`, re.test(a) && (await sent()).length === 0, { a }); await page.locator('.at-setup-ask [data-answer="no"]').click(); await page.waitForTimeout(150); }
      await page.evaluate(`${R}.querySelector('[data-role="valet"] [role=switch]').click()`); await page.waitForTimeout(250); check(`${tag}: valet mode asks first`, /^Включить режим камердинера\?/.test(await one('.at-setup-ask p')) && (await sent()).length === 0); await page.locator('.at-setup-ask [data-answer="no"]').click();
      await press('[data-car-act="flash"]'); log = await sent(); check(`${tag}: flashing the lights is one press of its button`, log.length === 1 && log[0] === `button.press ${B.flash}`, { n: log.length });
      check(`${tag}: «Разбудить» is off while the car is awake`, await page.evaluate(`${R}.querySelector('[data-car-act="wake"]').disabled`));
      // a household member who is not an administrator: no keyless driving
      await open('#car?filter=service', 'parked', { admin: false }); check(`${tag}: not an administrator — no «Поездка без ключа»`, (await q('[data-role="keyless"]')).length === 0 && (await q('[data-car-act="honk"]')).length === 1);
      // a view-only screen (the access split): readings, tabs, no control
      const access = { enabled: true, newUsers: 'none', roles: { watch: { name: 'Наблюдатель', sections: ['lights', 'systems', 'climate', 'cleaning', 'camera', 'energy', 'security', 'car'], modules: ['cameras', 'security', 'energy', 'clock', 'climate'], mode: 'view' } }, members: { u_view: { all: true, role: 'watch' } }, profiles: {} };
      const viewer = { admin: false, user: 'u_view', users: [{ id: 'u_view', name: 'Гость', is_admin: false, is_owner: false, is_active: true, system_generated: false }], extra: { access } };
      for (const tab of TABS) { await open(`#car?filter=${tab}`, 'door', { ...viewer, hist: tab === 'history' });
        const ro = await page.evaluate(`(() => { const p = ${R}.querySelector('.at-car-page'); return p ? { ro: p.dataset.carRo, shown: [...p.querySelectorAll('button, [role=switch], input, select')].filter(e => e.getClientRects().length && !e.hasAttribute('data-keep')).map(e => e.className) } : null; })()`);
        check(`${tag}/${tab}: view-only — the page is there, no control is drawn`, !!ro && ro.ro === 'true' && ro.shown.length === 0, ro ?? {});
        if (tab === 'overview') { check(`${tag}: view-only — the readings stay (the lock's state, the note)`, /Замок\s*Открыта/.test((await one('.at-car-qa')).replace(/\n/g, ' ')) && /Машина не заперта/.test(await one('.at-car-note'))); await shot('viewonly-overview'); }
        const l = await layout(page, '.at-car-page'); check(`${tag}/${tab}: view-only layout`, !l.length, { l }); }
      await open('#home', 'door', viewer); const roTile = await page.evaluate(`(() => { const c = ${R}.querySelector('.at-car-tile'); return c ? { buttons: [...c.querySelectorAll('button:not(.at-car-open)')].length, said: [...c.querySelectorAll('.at-car-act')].map(x => x.innerText.trim()) } : null; })()`);
      check(`${tag}: view-only — the tile says the lock and draws no button`, !!roTile && roTile.buttons === 0 && roTile.said[0] === 'Открыта', roTile ?? {}); await shot('viewonly-home');
      check(`${tag}: view-only — nothing sent, nothing refused`, (await sent()).length === 0 && (await page.evaluate(() => window.__atomAccessRefused ?? 0)) === 0);
      // the page hidden in «Разделы»: the tile opens the sheet with the same body
      await open('#home', 'parked', { extra: { sections: { ...(houseConfig.sections ?? {}), car: { hidden: true } } } }); await page.evaluate(`${R}.querySelector('.at-car-open').click()`); await page.waitForTimeout(600);
      check(`${tag}: «Машина» hidden — the tile opens the sheet`, (await q('.hm-sheet .at-car-sheet .at-car-page')).length === 1 && (await q('.hm-sidebar nav button, .hm-tabbar button, .at-more button')).every(x => x !== 'Машина'));
      { const l = await layout(page, '.at-car-sheet'); check(`${tag}: the sheet's layout`, !l.length, { l }); } await shot('sheet');
      // the menu: after «Устройства» on a tablet, under «Ещё» on a phone
      await open('#home', 'parked'); const menu = vp === 'tablet' ? await q('.hm-sidebar nav button span:not(.at-nav-short)') : [...await q('.hm-tabbar>button span'), '|', ...await q('.at-more button span')];
      check(`${tag}: «Машина» in the menu`, vp === 'tablet' ? menu.join().startsWith('Дом,Комнаты,Свет,Устройства,Машина,Энергия') : menu.join().includes('Ещё,|,Машина') || menu.join().includes('|,Машина'), { menu });
      // the house's energy and tiles: the same figure with the card and without; the car's own tiles gone, the relay's as before
      const figures = {}; for (const card of [false, true]) { await open('#home', 'real', { card }); figures[card] = { tile: (await one('.at-energy-tile')).replace(/\s+/g, ' '), car: await page.evaluate(`${R}.querySelectorAll(${JSON.stringify(`[data-device-key="d:${dev.id}"],` + Object.values(own).map(id => `[data-device-key="e:${id}"]`).join(','))}).length`) };
        await open('#systems', 'real', { card }); figures[card].listed = await page.evaluate(`${R}.querySelectorAll(${JSON.stringify(`[data-device-key="d:${dev.id}"],` + Object.values(own).map(id => `[data-device-key="e:${id}"]`).join(','))}).length`);
        await open('#energy?filter=now', 'real', { card }); figures[card].now = (await one('.rm-house-load')).replace(/\s+/g, ' ').slice(0, 400); }
      check(`${tag}: «Энергия» says the same with the car's card and without`, figures.true.tile === figures.false.tile && figures.true.now === figures.false.now && figures.true.tile.length > 3, { a: figures.false.tile, b: figures.true.tile });
      check(`${tag}: with the card no tile of the car's own entities is left on Home or in «Устройства»`, figures.true.car === 0 && figures.true.listed === 0, { home: [figures.false.car, figures.true.car], systems: [figures.false.listed, figures.true.listed] });
      // the house itself off the line: said, every control off, nothing sent
      await open('#car', 'parked'); await page.evaluate(() => window.atomPreview.setOnline(false)); await page.waitForTimeout(400);
      check(`${tag}: the house off the line — «Нет связи с домом», every control off`, /^Нет связи с домом/.test(await one('.at-car-note')) && (await page.evaluate(`[...${R}.querySelectorAll('.at-car-page [data-car-act]')].every(b => b.disabled)`)) && (await sent()).length === 0, { note: await one('.at-car-note') });
      { const l = await layout(page, '.at-car-page'); check(`${tag}: the house off the line — layout`, !l.length, { l }); } await shot('house-offline');
      // no relay bound: the card is whole without it, and draws exactly the car's own 92 fields
      { const got = new Set(); for (const tab of TABS) { await open(`#car?filter=${tab}`, 'charging', { relay: false, hist: tab === 'history' }); if (tab === 'overview') { await page.evaluate(`${R}.querySelector('.at-car-link').click()`); await page.waitForTimeout(120); } for (const r of await roles()) got.add(r);
          if (tab === 'charge') { const l = await layout(page, '.at-car-page'); check(`${tag}: no relay — the charge tab's layout`, !l.length, { l }); check(`${tag}: no relay — the speed is the car's own, no relay row`, /по данным машины/.test(await one('.at-car-stage-info')) && /^7,0\s*кВт$/.test((await one('.at-car-kw')).replace(/\n/g, ' ')) && (await q('[data-role~="relayPower"].at-car-row')).length === 0, { kw: await one('.at-car-kw') }); await shot('norelay-charge'); } }
        await open('#home', 'charging', { relay: false }); for (const r of await roles()) got.add(r);
        check(`${tag}: no relay — the 92 fields of the car are drawn, none of the relay's`, got.size === 92 && Object.keys(own).every(r => got.has(r)), { n: got.size, lacking: Object.keys(own).filter(r => !got.has(r)) }); }
      // the card put on a page and in a room: its own tile there too
      for (const [hash, name] of [['#energy', 'energy'], [`#rooms?room=${ROOM}`, 'room']]) { await open(hash, 'door', { placement: ['home', 'energy', 'room'], roomId: ROOM, wait: 1000 });
        const n = (await q('.hm-page .at-car-tile')).length, l = n ? await layout(page, '.at-car-tile') : ['no tile']; check(`${tag}: the card placed on ${name} — its own tile, whole`, n === 1 && !l.length && !(await sideways()), { n, l });
        await page.evaluate(`${R}.querySelector('.at-car-tile')?.scrollIntoView({ block: 'center' })`); await page.waitForTimeout(150); await shot(`placed-${name}`); }
      // an arranged Home: two by two and larger is the car's tile, one cell (or one row) the plain tile with the same line
      for (const [w, h, big] of [[2, 2, true], [3, 2, true], [1, 1, false], [2, 1, false]]) { await open('#home', 'charging', { scopes: { home: [[`d:p:${ID}`, w, h]] }, wait: 1000 });
        const got = await page.evaluate(`(() => { const slot = ${R}.querySelector('[data-lay="d:p:${ID}"]'); return slot ? { size: slot.dataset.size, car: !!slot.querySelector('.at-car-tile'), plain: slot.querySelector('.ah-tile:not(.at-car-tile) .ah-tile-text')?.innerText ?? null } : null; })()`);
        const l = got?.car ? await layout(page, '.at-car-tile') : [];
        check(`${tag}: arranged ${w}×${h} — ${big ? 'the car’s own tile' : 'the plain tile with the same line'}`, !!got && got.car === big && (big ? !l.length : /Заряжается/.test(got.plain ?? '')), { got, l }); if (w === 2) { await page.evaluate(`${R}.querySelector('[data-lay="d:p:${ID}"]')?.scrollIntoView({ block: 'center' })`); await page.waitForTimeout(150); await shot(`arranged-${w}x${h}`); } }
      // Romanian and English: the tile and the five tabs keep their words whole
      for (const lang of ['ro', 'en']) { for (const state of ['parked', 'charging', 'door', 'offline']) { await open('#home', state, { lang }); const l = await layout(page, '.at-car-tile'); check(`${tag}/${lang}/${state}: tile layout`, !l.length, { l }); if (state === 'door') { await page.evaluate(`${R}.querySelector('.at-car-tile').scrollIntoView({ block: 'center' })`); await page.waitForTimeout(120); await shot(`home-door-${lang}`); } }
        for (const tab of TABS) { await open(`#car?filter=${tab}`, tab === 'charge' ? 'charging' : 'door', { lang, hist: tab === 'history' }); const l = await layout(page, '.at-car-page'), s2 = await small('.at-car-page button, .at-car-page summary'); check(`${tag}/${lang}/${tab}: layout and targets`, !l.length && !s2.length && !(await sideways()), { l, s2 }); if (tab === 'overview' || tab === 'climate') await shot(`page-${tab}-${lang}`); }
        check(`${tag}/${lang}: no commands`, (await sent()).length === 0); }
      // two cars: which one is in the address, and stays there through Escape and a tab
      { const two = JSON.stringify({ ...JSON.parse(cfgOf(theme)), profileInstances: { ...(houseConfig.profileInstances ?? {}), [ID]: inst(), ccarqa2: { ...inst(), name: 'Вторая' } } }), hash = () => page.evaluate(() => location.hash);
        await open('#car?device=ccarqa2&filter=charge', 'parked', { cfg: two }); const pick = await q('.at-car-pick button.is-active');
        check(`${tag}: two cars — the one in the address is shown, on its tab`, (await q('.at-car-pick button')).length === 2 && pick[0] === 'Вторая' && (await hash()) === '#car?device=ccarqa2&filter=charge' && (await q('.at-car-page', 'dataset.carTab'))[0] === 'charge', { pick, hash: await hash() });
        await page.keyboard.press('Escape'); await page.waitForTimeout(300); check(`${tag}: two cars — Escape does not drop the car`, (await hash()) === '#car?device=ccarqa2&filter=charge', { hash: await hash() });
        await page.locator('[data-car-tabbtn="climate"]').click(); await page.waitForTimeout(300); check(`${tag}: two cars — a tab keeps the car`, (await hash()) === '#car?device=ccarqa2&filter=climate', { hash: await hash() });
        await page.locator('.at-car-pick button').first().click(); await page.waitForTimeout(300); check(`${tag}: two cars — the other one is picked in place`, (await hash()) === `#car?device=${ID}&filter=climate` && (await q('.at-car-pick button.is-active'))[0] === 'Машина', { hash: await hash() });
        await open('#home', 'parked', { cfg: two }); const tiles = await q('.at-car-tile .at-car-tile-head strong'); await page.evaluate(`[...${R}.querySelectorAll('.at-car-open')][1].click()`); await page.waitForTimeout(500);
        check(`${tag}: two cars — two tiles on Home, each opens its own car`, tiles.join() === 'Машина,Вторая' && (await hash()) === '#car?device=ccarqa2' && (await sent()).length === 0, { tiles, hash: await hash() }); }
      // the car's doors are not the house's: with the card, an open car door changes nothing in the house's guard
      { const guard = {}; for (const s of ['parked', 'allopen']) { await open('#home', s); guard[s] = (await one('.at-sec-tile, .at-osec-tile')).replace(/\s+/g, ' '); await open('#security', s); guard[s] += ' | ' + (await page.evaluate(`${R}.querySelectorAll('.hm-page [data-open="true"], .hm-page .is-open').length`)); }
        check(`${tag}: an open car is not an open house («Безопасность» says the same)`, guard.parked.length > 6 && guard.parked === guard.allopen, guard); }
      // a car that sleeps or is out of reach is not a fault of the house: the status strip says nothing of it
      { const strip = {}; for (const s of ['parked', 'asleep', 'offline']) { await open('#home', s); strip[s] = (await one('.hm-main .ah-status')).replace(/\s+/g, ' '); }
        check(`${tag}: the house's status strip is the same whether the car is awake, asleep or silent`, strip.parked.length > 3 && strip.parked === strip.asleep && strip.parked === strip.offline && !/Машина/.test(strip.offline), strip); }
      if (vp === 'tablet') { // «Настроить карточку»: the catalog's preview draws the family's own tile
        await open(`#car?device=card:${ID}`, 'parked', { wait: 1000 }); await page.evaluate(`${R}.querySelector('[data-part="preview"]')?.scrollIntoView({ block: 'start' })`); await page.waitForTimeout(300);
        check(`${tag}: the catalog's preview draws the car's own tile`, (await q('.at-cards-preview .at-car-tile')).length === 1 && (await sent()).length === 0); await shot('catalog-preview'); }
    }
    }
    // ---- the streamed car (the second dump, as it is): a context whose clock stands at the dump's moment, so «завтра в …» is what the house saw
    const sctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: vp === 'phone' }); await sctx.clock.setFixedTime(new Date(S_AT)); page = listen(await sctx.newPage()); pre = 'stream-';
    {
      const stag = `${tag}/stream`, norm = x => x.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), tr = { ru: t, ro: translator('ro'), en: translator('en') };
      const scfg = (bindings, lang = 'ru') => JSON.stringify({ ...houseConfig, home: { ...houseConfig.home, theme, language: lang }, profileInstances: { ...(houseConfig.profileInstances ?? {}), [ID]: { profileId: P.id, profileVersion: P.version, deviceId: sdev.id, bindings, placement: ['home'], photos: PHOTOS } } });
      const lostNotes = () => q('.at-cards-lostnote').then(x => x.length);
      // what the model says at the dump's moment (the page may be a minute on by its own redraw: either is right)
      const cap = (r, lang, d = 0) => { const c = captionLine(r, S_AT + d, tr[lang], lang); return norm(`${c.lead}${c.lead && c.rest ? ' · ' : ''}${c.rest}`); };
      const tileOf = () => page.evaluate(`(() => { const c = ${R}.querySelector('.at-car-tile'); if (!c) return null; return { line: c.querySelector('.at-car-tile-head small').innerText, soc: c.querySelector('.at-car-soc b').textContent, range: c.querySelector('.at-car-soc span').textContent, cap: c.querySelector('.at-car-cap').innerText, pic: c.querySelector('[data-car-picture]')?.dataset.carPicture, acts: [...c.querySelectorAll('.at-car-acts button')].map(b => b.innerText.trim()), loaded: [...c.querySelectorAll('img')].every(i => i.complete && i.naturalWidth > 0) }; })()`);
      for (const [name, bindings] of [['bound in streaming', SB], ['bound while polled', B]]) {
        const flip = bindings === B, n = flip ? 'flip-' : '', eff = carBindings(sbase, bindings);
        // Home: the tile
        await open('#home', 'sreal', { cfg: scfg(bindings) }); const rr = readCar(served.sreal.reg, bindings, S_AT), tile = await tileOf();
        check(`${stag}: the browser's clock is the dump's moment`, (await page.evaluate(() => Date.now())) === S_AT);
        check(`${stag}/${name}: the tile is on Home`, !!tile); if (!tile) continue;
        check(`${stag}/${name}: the dump — the car charges at home and its limit is reached on another day`, rr.isCharging && rr.place?.kind === 'home' && rr.fullAt !== null && new Date(rr.fullAt).toDateString() !== new Date(S_AT).toDateString());
        check(`${stag}/${name}: the tile's line is the model's`, norm(tile.line) === norm(say('sreal', bindings)), { line: tile.line.length });
        check(`${stag}/${name}: the caption — the speed, and when the limit is reached WITH its day`, [0, 60_000].some(d => norm(tile.cap) === cap(rr, 'ru', d)) && /кВт · до \d+ % (завтра|\d+ \S+) в \d\d:\d\d · через \d+ ч( \d+ мин)?$/.test(norm(tile.cap)), { ok: /завтра/.test(tile.cap) });
        check(`${stag}/${name}: a whole percent and a range, not «—»`, /^\d+%$/.test(tile.soc) && tile.soc === `${carNum(rr.soc, 'ru')}%` && !Number.isInteger(rr.soc) && /^\d+\sкм$/.test(tile.range), { soc: /^\d+%$/.test(tile.soc), range: /^\d/.test(tile.range) });
        check(`${stag}/${name}: the charging picture, «Стоп» offered`, tile.pic === 'charging' && tile.loaded && tile.acts[2] === 'Стоп', { pic: tile.pic, acts: tile.acts });
        check(`${stag}/${name}: nothing is shouted over the card on Home`, (await lostNotes()) === 0);
        { const l = await layout(page, '.at-car-tile'); check(`${stag}/${name}: tile layout`, !l.length, { l }); const sm = await small('.at-car-tile button:not(.at-car-open)'); check(`${stag}/${name}: 44 px targets on the tile`, !sm.length, { sm }); const a = await runAxe('.at-car-tile'); check(`${stag}/${name}: axe on the tile`, !a.length, { a }); }
        check(`${stag}/${name}: Home — no sideways scroll, no commands`, !(await sideways()) && (await sent()).length === 0);
        await page.evaluate(`${R}.querySelector('.at-car-tile').scrollIntoView({ block: ${vp === 'phone' ? "'center'" : "'nearest'"} })`); await page.waitForTimeout(150); await shot(`${n}home`);
        // the page: five tabs
        const seen = new Set(); for (const r of await roles()) seen.add(r);
        for (const tab of TABS) {
          await open(`#car?filter=${tab}`, 'sreal', { cfg: scfg(bindings), hist: tab === 'history' ? 'stream' : false, wait: tab === 'history' ? 1200 : 700 });
          check(`${stag}/${name}/${tab}: the page is open, nothing shouted over it`, (await q('.at-car-page', 'dataset.carTab'))[0] === tab && (await lostNotes()) === 0);
          if (tab === 'overview') { await page.evaluate(`${R}.querySelector('.at-car-link').click()`); await page.waitForTimeout(150);
            const hero = norm(await one('.at-car-kwline')), full = d => norm(fullText(rr, S_AT + d, t, 'ru') ?? '');
            check(`${stag}/${name}: Обзор — the hero says when the limit is reached with its day`, [0, 60_000].some(d => hero.endsWith(full(d))) && /(завтра|\d+ \S+) в \d\d:\d\d/.test(hero), { ok: /завтра/.test(hero) });
            check(`${stag}/${name}: Обзор — «В машине» by the driver's seat, said as that`, norm(await one('[data-role~="seatOccupied"]')).includes(t(rr.userPresent ? 'car.user.seat.yes' : 'car.user.seat.no')) && rr.userBy === 'seat');
            check(`${stag}/${name}: Обзор — the kWh in the battery ${flip ? 'wait for the installer' : 'are a chip'}`, (await q('[data-role="energyLeft"]')).length === (flip ? 0 : 1) && (flip || norm(await one('[data-role="energyLeft"]')) === norm(t('car.energyLeft', { v: `${carNum(rr.energyLeft, 'ru', 1)} кВт·ч` }))), {}); }
          if (tab === 'climate') check(`${stag}/${name}: Климат — both set temperatures, the cabin's warming and the overheat guard from the one list`, /^\d+(,\d)?° · \d+(,\d)?°$/.test(norm(await one('.at-car-row .at-car-val'))) && (await q('.at-car-flag[data-role~="hvacState"]')).length === 1 && (await q('.at-car-blk h2 [data-role~="hvacState"]')).length === 1 && rr.precond === false && rr.overheat.active === false, { set: norm(await one('.at-car-row .at-car-val')).length });
          if (tab === 'charge') { const info = norm(await one('.at-car-stage-info')), cells = (await q('.at-car-dl small')).map(norm);
            check(`${stag}/${name}: Зарядка — the hero and the cell under it both say the day`, [0, 60_000].some(d => info.includes(norm((fullText(rr, S_AT + d, t, 'ru') ?? '?').replace(/^до [\d\s\u00a0]+% /, 'зарядится ')))) /* EC2-15 (06.12.2026): the limit is said once, «из 90 %» */ && cells.some(c => /^до лимита, (завтра|\d+ \S+) в \d\d:\d\d$/.test(c)) && info.startsWith(chargingText(rr, t)), { cells: cells.length });
            check(`${stag}/${name}: Зарядка — the speed is said, and whose it is`, rr.kw !== null && (await one('.at-car-kw')).replace(/\s+/g, '') === `${carNum(rr.kw, 'ru', 1, true)}кВт` && /Скорость зарядки по/.test(info), { src: rr.kwSource }); }
          if (tab === 'service') { const about = norm(await one('.at-car-page'));
            check(`${stag}/${name}: Сервис — the tyres by the counters: in order, no wheel blamed`, norm(await one('.at-car-blk h2')) === 'Шины Давление в норме' && (await q('.at-car-stat')).length === 4 && (await q('.at-car-stat.is-bad')).length === 0 && (await q('[data-car-tires]')).length === 0, { h: norm(await one('.at-car-blk h2')) });
            check(`${stag}/${name}: Сервис — no row for what streaming does not tell (the built-in dashcam)`, (await q('[data-role="dashcam"]')).length === 0 && !/Видеорегистратор/.test(about));
            check(`${stag}/${name}: Сервис — the car's network and the guest mode ${flip ? 'wait for the installer' : 'are there'}`, flip ? !/Сеть машины|Гостевой режим/.test(about) : /Сеть машины/.test(about) && norm(await one('[data-role="wifi cellular"]')).endsWith([rr.wifi ? 'Wi-Fi' : null, rr.cellular ? 'Сотовая' : null].filter(Boolean).join(' · ') || 'Нет сети') && (await q('[data-role="guest"] [role=switch]')).length === 1, {}); }
          if (tab === 'history') check(`${stag}/${name}: История — today's charge is drawn, the readings listed are the card's`, (await q('.at-car-chart svg .at-car-line')).length === 1 && (await q('[data-car-sensor="range"]')).length === 1 && (await q('[data-car-sensor="energyLeft"]')).length === (flip ? 0 : 1) && (await q('[data-car-sensor="power"]')).length === 0, { n: (await q('[data-car-sensor]')).length });
          for (const r of await roles()) seen.add(r);
          const l = await layout(page, '.at-car-page'); check(`${stag}/${name}/${tab}: layout`, !l.length, { l });
          const sm = await small('.at-car-page button, .at-car-page summary'); check(`${stag}/${name}/${tab}: 44 px targets`, !sm.length, { sm });
          const a = await runAxe('.at-car-page'); check(`${stag}/${name}/${tab}: axe`, !a.length, { a });
          check(`${stag}/${name}/${tab}: no sideways scroll, no commands`, !(await sideways()) && (await sent()).length === 0);
          await page.evaluate(`${R}.querySelector('.hm-main').scrollTop = 0`); await shot(`${n}page-${tab}-1`);
          const more = await page.evaluate(`(() => { const m = ${R}.querySelector('.hm-main'); m.scrollTop = m.scrollHeight; return m.scrollTop > 40; })()`); if (more) { await page.waitForTimeout(150); await shot(`${n}page-${tab}-2`); }
        }
        // every field the card reads by is drawn somewhere, and nothing else is
        const lacking = Object.keys(eff).filter(r => !seen.has(r)), stray = [...seen].filter(r => !(r in eff));
        check(`${stag}/${name}: every field of the card is drawn somewhere (${Object.keys(eff).length})`, !lacking.length && !stray.length && Object.keys(sown).length === 94 && (flip ? Object.keys(eff).filter(k => eff[k] !== B[k]).length === 8 && Object.keys(B).filter(k => !(k in eff)).length === 9 : eff === SB), { lacking, stray });
      }
      // the tyre counters and the guard's word (the dump with one state changed)
      for (const [fx, kind, side, text] of [['ssoft', 'soft', 'Проверьте давление', /^Есть предупреждение по шинам/], ['shard', 'hard', 'Срочно проверьте шины', /^Срочное предупреждение по шинам/]]) {
        await open('#car?filter=service', fx, { cfg: scfg(SB) });
        check(`${stag}: a ${kind} tyre warning — said in words, no wheel blamed`, norm(await one('.at-car-blk h2')) === `Шины ${side}` && text.test(norm(await one(`[data-car-tires="${kind}"]`))) && (await q('.at-car-stat.is-bad')).length === 0, { h: norm(await one('.at-car-blk h2')) });
        const l = await layout(page, '.at-car-page'), a = await runAxe('.at-car-page'); check(`${stag}: a ${kind} tyre warning — layout, axe, no commands`, !l.length && !a.length && (await sent()).length === 0, { l, a }); await shot(`tires-${kind}`);
      }
      await open('#car', 'sguard', { cfg: scfg(SB) }); check(`${stag}: the guard's own word («Насторожилась»: more than on and off) from its sensor`, norm(await one('[data-car-act="sentry"]')) === 'Охрана Насторожилась' && (await q('[data-role="sentry sentryState"]')).length === 1 && (await sent()).length === 0, { said: norm(await one('[data-car-act="sentry"]')) });
      if (theme === 'light') {
        // Romanian and English: the day is said there too, and nothing is cut off
        for (const lang of ['ro', 'en']) { await open('#home', 'sreal', { cfg: scfg(SB, lang) }); const rr = readCar(served.sreal.reg, SB, S_AT), tile = await tileOf(), l = await layout(page, '.at-car-tile');
          check(`${stag}/${lang}: the tile's caption says the day`, !!tile && [0, 60_000].some(d => norm(tile.cap) === cap(rr, lang, d)) && (lang === 'ro' ? /(mâine|\d+ \S+) la \d\d:\d\d/ : /(tomorrow|\d+ \S+) at \d\d:\d\d/).test(norm(tile?.cap ?? '')) && !l.length, { l });
          await page.evaluate(`${R}.querySelector('.at-car-tile').scrollIntoView({ block: 'center' })`); await page.waitForTimeout(120); await shot(`home-${lang}`);
          for (const tab of TABS) { await open(`#car?filter=${tab}`, 'sreal', { cfg: scfg(SB, lang), hist: tab === 'history' ? 'stream' : false }); const l2 = await layout(page, '.at-car-page'), s2 = await small('.at-car-page button, .at-car-page summary'); check(`${stag}/${lang}/${tab}: layout and targets`, !l2.length && !s2.length && !(await sideways()) && (await sent()).length === 0, { l2, s2 }); if (tab === 'charge' || tab === 'service') await shot(`page-${tab}-${lang}`); } }
        // «Настроить карточку» of the card bound while polled: the form still marks each field whose entity is gone, and offers the streamed ones
        if (vp === 'tablet') { await open(`#car?device=card:${ID}`, 'sreal', { cfg: scfg(B), wait: 1000 });
          const form = await page.evaluate(`(() => { const f = ${R}.querySelector('.at-cards[data-step="form"]'); return f ? { lost: [...f.querySelectorAll('.at-cards-field.is-lost')].map(x => x.dataset.role), offered: [...f.querySelectorAll('.at-cards-field')].filter(x => !x.querySelector('select').value && x.querySelectorAll('option').length > 1).map(x => x.dataset.role) } : null; })()`);
          check(`${stag}: the form marks the thirteen fields whose entities are gone and offers streaming's own`, !!form && form.lost.length === 13 && ['energyLeft', 'sentryState', 'wifi', 'cellular', 'guest', 'hvacState', 'tireSoft', 'tireHard', 'seatOccupied', 'atHome', 'atWork'].every(r => form.offered.includes(r)) && (await sent()).length === 0, form ?? {});
          await page.evaluate(`${R}.querySelector('.at-cards-field.is-lost')?.scrollIntoView({ block: 'center' })`); await page.waitForTimeout(200); await shot('flip-form');
          // the device's row pressed again binds the card anew — the catalog's own way; then «Сохранить». What the form does not edit stays with the card
          await page.evaluate(`${R}.querySelector('.at-cards-device[data-device=${JSON.stringify(sdev.id)}]').click()`); await page.waitForTimeout(400);
          const again = await page.evaluate(`(() => { const f = ${R}.querySelector('.at-cards[data-step="form"]'); return { lost: f.querySelectorAll('.at-cards-field.is-lost').length, bound: [...f.querySelectorAll('.at-cards-field')].filter(x => x.querySelector('select').value).map(x => x.dataset.role) }; })()`);
          check(`${stag}: the device's row pressed again — the 94 fields of the streamed car are filled, none lost; the relay's five are the installer's to pick again`, again.lost === 0 && again.bound.length === 94 && Object.keys(sown).every(r => again.bound.includes(r)), { lost: again.lost, n: again.bound.length });
          await page.evaluate(`${R}.querySelector('.at-cards [data-action="add-card"]').click()`); await page.waitForTimeout(700);
          const saved = await page.evaluate(id => JSON.parse(localStorage.getItem('atom-home:config') ?? '{}').profileInstances?.[id] ?? null, ID);
          check(`${stag}: saved — the card has the streamed bindings, and still its own pictures`, !!saved && Object.keys(saved.bindings).length === 94 && Object.keys(sown).every(r => saved.bindings[r] === sown[r]) && JSON.stringify(saved.photos) === JSON.stringify(PHOTOS) && (await sent()).length === 0, { n: saved ? Object.keys(saved.bindings).length : null, photos: !!saved?.photos }); }
      }
    }
    await sctx.close();
    await ctx.close();
  }
} finally {
  check('no page errors', errors.length === 0, { errors: errors.slice(0, 8) });
  await writeFile(resolve(out, 'qa-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.filter(c => c.p).length, total: checks.length, checks, errors }, null, 1));
  console.log(`${checks.filter(c => c.p).length}/${checks.length}`);
  await browser.close(); server.close();
  process.exitCode = checks.every(c => c.p) ? 0 : 1;
}
