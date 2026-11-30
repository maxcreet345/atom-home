// Mock shots for the street weather (30.11.2026): the live 21.11 house, its two street sensors, the home tile and the weather sheet.
// usage: node scripts/weather-shots.mjs <outDir> [tag]
import { chromium } from '../node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fixturePath } from './fixtures.mjs';
const root = resolve(import.meta.dirname, '..'), dist = resolve(root, 'dist-preview');
const out = resolve(process.argv[2] ?? resolve(root, 'evidence/weather')), tag = process.argv[3] ?? 'after'; await mkdir(out, { recursive: true });
const fixture = JSON.parse(await readFile(fixturePath('criuleni-registry-live-20261121.json'), 'utf8'));
const config = JSON.parse(await readFile(fixturePath('criuleni-config-20261121.json'), 'utf8'));
const now = Date.now(), iso = ms => new Date(ms).toISOString();
const set = (id, state, extra = {}) => { const r = fixture.states[id]; if (r) fixture.states[id] = { ...r, state: String(state), attributes: { ...r.attributes, ...extra }, last_changed: iso(now), last_updated: iso(now) }; };
// a late-November afternoon: 4,6° in the shade, 9,8° on the sunny side, damp, the pressure falling
set('sensor.outdoor_shaded_climate_temperature', 4.6); set('sensor.outdoor_shaded_climate_humidity', 81); set('sensor.outdoor_shaded_climate_pressure', 1008.6);
set('sensor.outdoor_sunny_climate_temperature', 9.8); set('sensor.outdoor_sunny_climate_humidity', 64); set('sensor.outdoor_sunny_climate_pressure', 1008.9);
set('weather.forecast_home', 'cloudy', { temperature: 6.1, humidity: 77, pressure: 1009 });
// 24 hours: the temperature's day and a pressure that drops 3,6 hPa in the last three hours
const hist = {};
const series = (fn, step = 15) => { const pts = []; for (let m = 24 * 60; m >= 0; m -= step) pts.push([now - m * 60000, Number(fn(m / 60))]); return pts; };
hist['sensor.outdoor_shaded_climate_temperature'] = series(h => (4.6 + 2.2 * Math.cos((h - 2) / 24 * 2 * Math.PI) - 1.4 + Math.sin(h * 1.7) * 0.25).toFixed(1));
hist['sensor.outdoor_shaded_climate_pressure'] = series(h => (h < 3 ? 1008.6 + h * 1.2 : 1012.2 + (h - 3) * 0.05).toFixed(1));
const scenario = process.env.W_SCENARIO ?? 'normal';
if (scenario === 'offline') { set('sensor.outdoor_shaded_climate_temperature', 'unavailable'); set('sensor.outdoor_shaded_climate_humidity', 'unavailable'); set('sensor.outdoor_shaded_climate_pressure', 'unavailable'); }
if (scenario === 'frost') { set('sensor.outdoor_shaded_climate_temperature', -7.4); set('sensor.outdoor_sunny_climate_temperature', -3.1); set('weather.forecast_home', 'snowy', { temperature: -6 }); hist['sensor.outdoor_shaded_climate_temperature'] = hist['sensor.outdoor_shaded_climate_temperature'].map(([t, v]) => [t, +(v - 12).toFixed(1)]); }
if (scenario === 'nohist') for (const k of Object.keys(hist)) delete hist[k];
const served = JSON.stringify(fixture);
const server = createServer(async (req, res) => { try { const u = new URL(req.url, 'http://l'); if (u.pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#root{height:100%}</style><div id="root"></div><script type="module">import "/atom-preview.js";window.ready=true</script>'); return; } if (u.pathname === '/fixture.json') { res.setHeader('content-type', 'application/json'); res.end(served); return; } const p = resolve(dist, '.' + decodeURIComponent(u.pathname)); res.setHeader('content-type', ({ '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp' })[extname(p)] ?? 'application/octet-stream'); res.end(await readFile(p)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(); const errors = [];
const sizes = (process.env.W_SIZES ?? 'phone,tablet').split(',');
const ALL = { phone: [402, 874], 'phone-land': [874, 402], tablet: [1280, 800], 'tablet-port': [800, 1280], open: [698, 751] };
try {
  for (const theme of (process.env.W_THEMES ?? 'light').split(',')) for (const label of sizes) {
    const [w, h] = ALL[label];
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
    await page.goto(origin); await page.waitForFunction(() => window.ready);
    await page.evaluate(async ({ cfg, hist, theme }) => { window.__weatherHistory = hist; window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, { ...cfg, home: { ...cfg.home, theme } }); }, { cfg: config, hist, theme });
    await page.waitForSelector('.at-shell'); await page.waitForTimeout(900);
    const name = n => resolve(out, `${tag}-${scenario}-${theme}-${label}-${n}.png`);
    const tile = page.locator('.at-weather').first();
    if (await tile.count()) { await tile.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: name('home') }); await tile.click(); await page.waitForTimeout(900); await page.screenshot({ path: name('sheet') });
      const sc = page.locator('.hm-sheet-body, .hm-sheet .hm-scroll, .hm-sheet').first(); const scrolls = await sc.evaluate(e => e.scrollHeight > e.clientHeight + 4).catch(() => false);
      if (scrolls) { await sc.evaluate(e => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(300); await page.screenshot({ path: name('sheet-end') }); } }
      if (process.env.W_EXTRA) { await page.keyboard.press('Escape'); await page.waitForTimeout(500);
        const tab = page.getByRole('tab', { name: 'Климат' }).or(page.locator('button', { hasText: /^Климат$/ })).first(); if (await tab.count()) { await tab.click(); await page.waitForTimeout(900); await page.screenshot({ path: name('climate') }); }
        await page.locator('nav button, nav a').filter({ hasText: 'Дом' }).first().click().catch(() => undefined); await page.waitForTimeout(700);
        const air = page.locator('.hm-card', { hasText: 'Воздух' }).first(); if (await air.count()) { await air.click(); await page.waitForTimeout(900); await page.screenshot({ path: name('air') }); } }
    if (!await page.locator('.at-weather').count() && !process.env.W_EXTRA) errors.push(`${label}: no weather tile`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
console.log(errors.length ? errors.join('\n') : 'ok');
