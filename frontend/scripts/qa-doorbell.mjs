// Doorbell card QA on the Criuleni camera snapshot (preview host): home tile, sheet, settings, a simulated ring (auto-open + countdown + «keep»), the cross-sheet banner — phone, tablet, Open.
// usage: node scripts/qa-doorbell.mjs <outDir>
import { chromium } from '../node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fixturePath } from './fixtures.mjs';
const root = resolve(import.meta.dirname, '..'), dist = process.env.QA_DIST ? resolve(process.env.QA_DIST) : resolve(root, 'dist-preview'); // QA_DIST: another build of the preview
const out = resolve(process.argv[2] ?? resolve(root, 'evidence/doorbell-g4')); await mkdir(out, { recursive: true });
const fixture = JSON.parse(await readFile(fixturePath('criuleni-camera-20261104.json'), 'utf8'));
const config = { schemaVersion: 1, home: { name: 'Мой дом', language: 'ru', theme: 'light' }, modules: { camera_go2rtc: { entities: { camera: 'camera.entrance_camera' }, options: { addon: 'a889bffc_go2rtc', stream: 'entrance_camera_h264', streamHd: 'entrance_camera_hd' } }, doorbell: { options: { addon: 'a889bffc_go2rtc' } } } };
const served = JSON.stringify(fixture);
const server = createServer(async (req, res) => { try { const u = new URL(req.url, 'http://l'); if (u.pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#root{height:100%}</style><div id="root"></div><script type="module">import "/atom-preview.js";window.ready=true</script>'); return; } if (u.pathname === '/fixture.json') { res.setHeader('content-type', 'application/json'); res.end(served); return; } const p = resolve(dist, '.' + decodeURIComponent(u.pathname)); res.setHeader('content-type', ({ '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp' })[extname(p)] ?? 'application/octet-stream'); res.end(await readFile(p)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(); const report = { checks: [], errors: [] };
const check = (name, ok, extra = '') => { report.checks.push({ name, ok, extra }); console.log(`${ok ? '✔' : '✖'} ${name}${extra ? ' — ' + extra : ''}`); };
try {
  for (const [w, h, label] of [[402, 874, 'phone'], [874, 402, 'phone-land'], [1070, 764, 'tablet'], [764, 1070, 'tablet-port'], [698, 751, 'open'], [751, 698, 'open-land']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } }); page.on('pageerror', e => report.errors.push(`${label}: ${e.message}`)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) report.errors.push(`${label} console: ${m.text()}`); });
    await page.goto(origin); await page.waitForFunction(() => window.ready);
    await page.evaluate(async cfg => { window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, cfg); }, config);
    await page.waitForSelector('.at-shell'); await page.waitForTimeout(700);
    const shot = async name => { await page.waitForTimeout(450); await page.screenshot({ path: resolve(out, `${label}-${name}.png`) }); };
    await shot('home');
    // the G4 runs on mains since 08.11.2026 and is the main camera since 09.11: the big live picture of the Cameras card, streaming in the panel too
    const tile = await page.evaluate(async () => { const th = document.querySelector('.at-cams-tile')?.dataset.focus === 'e:camera.entrance_doorbell' && document.querySelector('.at-cams-main .at-go2rtc'); location.hash = '#camera'; await new Promise(x => setTimeout(x, 400)); const c = document.querySelector('.at-cams-cell[data-device-key="e:camera.entrance_doorbell"]'); const r = { thumb: !!th, line: c?.querySelector('.at-cams-cap small')?.textContent, status: c?.querySelector('.at-go2rtc')?.dataset.playerStatus ?? 'none' }; location.hash = '#home'; await new Promise(x => setTimeout(x, 300)); return r; });
    check(`${label}: doorbell on the Cameras card, quiet, streaming in the panel`, tile.thumb && /^Тихо/.test(tile.line ?? '') && tile.status !== 'idle' && tile.status !== 'none', JSON.stringify(tile));
    const systems = await page.evaluate(() => { location.hash = '#systems'; return new Promise(r => setTimeout(() => r([...document.querySelectorAll('.hm-card')].map(c => c.textContent).filter(x => /Без звука мелодии|Микрофон выключен|Динамик выключен|Опознать/.test(x)).length), 400)); });
    check(`${label}: no doorbell switches in Systems`, systems === 0, `${systems} leftover tiles`);
    await page.evaluate(() => { location.hash = '#home?device=e%3Acamera.entrance_doorbell'; }); await page.waitForSelector('.at-door'); await shot('sheet');
    const sheet = await page.evaluate(() => { const s = document.querySelector('.at-door'); return { wide: s.classList.contains('is-split'), kind: s.querySelector('.hm-sheet-head small')?.textContent, tools: [...s.querySelectorAll('.at-cam-tool')].map(b => b.textContent + (b.disabled ? '(off)' : '')), rows: [...s.querySelectorAll('.ah-row strong')].map(x => x.textContent), status: s.querySelector('.at-go2rtc')?.dataset.playerStatus, seg: [...s.querySelectorAll('.at-door-seg button')].map(b => b.textContent), banner: !!s.querySelector('.at-door-banner') }; });
    check(`${label}: tools`, sheet.tools.join(',') === 'Снимок,Разговорв Aqara Home(off),Во весь экран,МелодияВключено,МикрофонВключено,ДинамикВключено', sheet.tools.join(','));
    check(`${label}: rows battery + identify, stream tried in the sheet`, sheet.rows.includes('Батарея') && sheet.rows.includes('Опознать') && sheet.kind.startsWith('Звонок') && sheet.status !== 'idle' && !sheet.banner, JSON.stringify(sheet));
    const expectSplit = w >= 800 && w > h; check(`${label}: layout ${expectSplit ? 'two columns' : 'one column'}`, sheet.wide === expectSplit, `is-split=${sheet.wide}`);
    // ST-08, the sheets' half (release classic, 11.11.2026): «Во весь экран» puts the stage in the full screen; out of it (left here as the browser leaves it —
    // headless Chromium does not leave it on Escape) the sheet stands as it was and the keyboard is on the button again (Chromium had dropped it to the page)
    { await page.focus('.at-door .at-cam-full'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
      const inFull = await page.evaluate(() => document.fullscreenElement === document.querySelector('.at-door .at-cam-stage'));
      await page.evaluate(() => document.exitFullscreen().catch(() => {})); await page.waitForTimeout(400);
      const back = await page.evaluate(() => ({ full: !!document.fullscreenElement, focus: !!document.activeElement?.classList.contains('at-cam-full'), sheet: !!document.querySelector('.at-door') && location.hash.includes('entrance_doorbell') }));
      check(`${label}: ST-08 out of the full screen — the same sheet, the keyboard on «Во весь экран»`, inFull && !back.full && back.focus && back.sheet, JSON.stringify({ inFull, back })); }
    await page.click('.at-door .at-cam-gear'); await page.waitForTimeout(300); await shot('settings');
    const settings = await page.evaluate(() => { const s = document.querySelector('.at-door'); return { page: s.dataset.page, rows: [...s.querySelectorAll('.ah-row strong')].map(x => x.textContent), pills: [...s.querySelectorAll('.at-door-pills .hm-pill')].map(b => b.textContent + (b.classList.contains('is-primary') ? '*' : '')), kv: [...s.querySelectorAll('.at-cam-kv')].map(x => x.textContent) }; });
    check(`${label}: settings page`, settings.page === 'settings' && settings.rows.includes('Открывать лист при звонке') && settings.pills.join(',') === '30 с,60 с*,120 с' && settings.kv.some(x => x.includes('Aqara · SVD-C02')) && settings.kv.some(x => x.startsWith('Последний звонок')), `${settings.rows.join(' | ')} // ${settings.pills} // ${settings.kv.join(' | ')}`);
    await page.click('.at-door-pills .hm-pill:nth-child(3)'); await page.waitForTimeout(300);
    const saved = await page.evaluate(() => window.atomPreview.config.modules.doorbell?.options);
    check(`${label}: 120 s saved to the config`, saved?.autoOpenSec === '120', JSON.stringify(saved));
    await page.click('.at-door-pills .hm-pill:nth-child(2)'); await page.waitForTimeout(200);
    await page.click('[aria-label="Назад"]'); await page.waitForTimeout(200);
    // close the sheet, simulate a ring: the sheet opens by itself with the countdown
    await page.evaluate(() => { location.hash = '#home'; }); await page.waitForTimeout(400);
    // what is NOT a ring (audit 10.11.2026): the bell's entity coming back from «unavailable» or «unknown» with its old ring (the G4 lost Wi-Fi, HA restarted), and the panel catching up with a ring that is twenty minutes old
    const setRing = (state, extra) => page.evaluate(([st, ex]) => { const S = window.fx.states, id = 'event.entrance_doorbell_ring'; S[id] = { ...S[id], state: st, ...(ex ?? {}) }; const other = Object.keys(S).find(k => k.startsWith('sensor.')); S[other] = { ...S[other], last_updated: new Date().toISOString() }; /* the house's own clock is «now» */ window.atomPreview.redraw(); }, [state, extra]);
    const oldRing = await page.evaluate(() => window.fx.states['event.entrance_doorbell_ring'].state), opened = () => page.evaluate(() => !!document.querySelector('.at-door') || !!document.querySelector('.at-door-ring:not(.at-house-banner)') /* a house notice («не хватает помощников») shares the class, it is not a ring */ || location.hash.includes('entrance_doorbell'));
    for (const gone of ['unavailable', 'unknown']) { await setRing(gone); await page.waitForTimeout(250); await setRing(oldRing); await page.waitForTimeout(600); check(`${label}: the bell back from «${gone}» with its old ring opens nothing`, !(await opened()), oldRing); }
    await setRing(new Date(Date.now() - 20 * 60_000).toISOString()); await page.waitForTimeout(600); check(`${label}: a ring twenty minutes old (the panel was away) opens nothing`, !(await opened()));
    await setRing('unavailable'); await page.waitForTimeout(250);
    await page.evaluate(() => { window.fx.states['event.entrance_doorbell_ring'] = { ...window.fx.states['event.entrance_doorbell_ring'], state: new Date().toISOString(), last_changed: new Date().toISOString(), last_updated: new Date().toISOString() }; window.atomPreview.redraw(); }); // …and a real ring right after the bell came back still opens
    await page.waitForTimeout(900); await shot('ring');
    const ring = await page.evaluate(() => { const s = document.querySelector('.at-door'); const t = [...document.querySelectorAll('.hm-camera-tile')].find(x => x.classList.contains('is-danger')); return { open: !!s, cnt: s?.querySelector('.at-door-cnt')?.textContent, alarm: !!document.querySelector('.hm-sheet.is-alarm'), tileLine: t?.querySelector('.hm-camera-caption small')?.textContent ?? null, hash: location.hash }; });
    check(`${label}: ring opens the sheet with a 60 s countdown`, ring.open && /^0:5\d$/.test(ring.cnt ?? '') && ring.alarm && ring.hash.includes('entrance_doorbell'), JSON.stringify(ring));
    // round 2, f2: the live region is the words only; the countdown ticks next to it as a timer and is not read out every second
    const liveBefore = await page.evaluate(() => { const b = document.querySelector('.at-door-banner'), c = b?.querySelector('.at-door-cnt'), st = b?.querySelector('[role="status"]'); window.__said = st?.textContent; return { banner: b?.getAttribute('role'), words: st?.textContent ?? null, timer: c?.getAttribute('role'), live: c?.getAttribute('aria-live'), inside: !!c?.closest('[role="status"]'), cnt: c?.textContent }; });
    await page.waitForTimeout(2200);
    const liveAfter = await page.evaluate(() => ({ same: document.querySelector('.at-door-banner [role="status"]')?.textContent === window.__said, cnt: document.querySelector('.at-door-cnt')?.textContent }));
    check(`${label}: the countdown is a timer outside the banner's live region, whose words do not change as it ticks`, liveBefore.banner === null && /Звонок/.test(liveBefore.words ?? '') && !/\d:\d\d/.test(liveBefore.words ?? '') && liveBefore.timer === 'timer' && liveBefore.live === 'off' && !liveBefore.inside && liveAfter.same && liveAfter.cnt !== liveBefore.cnt, JSON.stringify({ liveBefore, liveAfter }));
    const alarm = await page.evaluate(() => { const s = document.querySelector('.at-door'); const st = s.querySelector('.at-cam-stage'); return { alarm: s.classList.contains('is-alarm'), rows: s.querySelectorAll('.ah-rows').length, gear: !!s.querySelector('.at-cam-gear'), right: !!s.querySelector('.at-cam-right'), stageW: st.getBoundingClientRect().width, sheetW: s.getBoundingClientRect().width, tools: s.querySelectorAll('.at-cam-tool').length, fits: s.scrollHeight <= s.clientHeight + 1 }; });
    check(`${label}: ring mode — one column, video across the sheet, no groups, no gear`, alarm.alarm && alarm.rows === 0 && !alarm.gear && !alarm.right && alarm.tools === 6 && alarm.stageW >= alarm.sheetW - 40 && (alarm.fits || h < 600), JSON.stringify(alarm));
    await page.click('.at-door-stay'); await page.waitForTimeout(300);
    const kept = await page.evaluate(() => ({ banner: !!document.querySelector('.at-door-banner'), open: !!document.querySelector('.at-door'), events: !!document.querySelector('.at-door-events') }));
    check(`${label}: «keep» cancels the countdown, sheet stays, events back`, !kept.banner && kept.open && kept.events, JSON.stringify(kept));
    // another sheet open: a ring shows the banner instead of switching
    await page.evaluate(() => { location.hash = '#home?device=e%3Acamera.entrance_camera'; }); await page.waitForSelector('.at-cam:not(.at-door)'); await page.waitForTimeout(300);
    await page.evaluate(() => { window.fx.states['event.entrance_doorbell_ring'] = { ...window.fx.states['event.entrance_doorbell_ring'], state: new Date(Date.now() + 1000).toISOString() }; window.atomPreview.redraw(); });
    await page.waitForTimeout(500); await shot('ring-banner');
    const banner = await page.evaluate(() => ({ banner: document.querySelector('.at-door-ring')?.textContent ?? null, stillCamera: !!document.querySelector('.at-cam:not(.at-door)') }));
    check(`${label}: banner over another sheet`, !!banner.banner && banner.banner.includes('Звонок в дверь') && banner.stillCamera, JSON.stringify(banner));
    await page.click('.at-door-ring .is-main'); /* «Открыть видео»: a full-screen ring carries «Свернуть» first (U-01, 12.12.2026) */ await page.waitForTimeout(500);
    const switched = await page.evaluate(() => ({ door: !!document.querySelector('.at-door'), cnt: document.querySelector('.at-door-cnt')?.textContent ?? null }));
    check(`${label}: «open» switches to the doorbell with countdown`, switched.door && !!switched.cnt, JSON.stringify(switched));
    await page.close();
  }
} finally { await browser.close(); server.close(); }
await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(`${report.checks.filter(c => c.ok).length}/${report.checks.length} checks, ${report.errors.length} errors`); for (const e of report.errors) console.log('  ' + e);
process.exit(report.checks.every(c => c.ok) && report.errors.length === 0 ? 0 : 1);
