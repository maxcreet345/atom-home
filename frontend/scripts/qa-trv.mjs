// The radiator head's sheet (ui/trv-sheet.tsx) on the card preview: the commands it sends (recorded, never sent to a house), its views and its
// layout on twelve screen sizes. usage: node scripts/card-preview.mjs 4391 &  then  node scripts/qa-trv.mjs [port]   (QA_CHANNEL=chrome: the system's Chrome)
import { chromium } from '@playwright/test';
const port = Number(process.argv[2] ?? 4391), b = await chromium.launch(process.env.QA_CHANNEL ? { channel: process.env.QA_CHANNEL } : {}); const out = [];
const open = async (scenario, w = 1440, h = 900) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => out.push('PAGEERROR ' + e.message)); p.on('console', m => { if (m.type() === 'error') out.push('CONSOLE ' + m.text().slice(0, 160)); });
  await p.addInitScript(() => { window.__beforeDraw = h => h.setAutomations?.([{ entityId: 'automation.a', name: 'A', description: '', enabled: true, lastTriggered: null, entities: ['climate.bedroom_trv'], devices: [], areas: [] }]); });
  await p.goto(`http://127.0.0.1:${port}/?card=trv&scenario=${scenario}&theme=dark&lang=ru&photos=1#home?device=e%3Aclimate.bedroom_trv`); await p.waitForFunction(() => window.ready === true); await p.waitForTimeout(600); return p; };
const calls = p => p.evaluate(() => JSON.stringify((window.atomPreview.host.calls ?? window.atomPreview.host.log ?? []).filter(c => c.domain !== 'ws').map(c => [c.domain, c.service, c.data ?? c.serviceData])));
const ok = (name, cond, extra = '') => out.push(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);
// 1. off: «−» is at the limit, «+» asks before it turns heating on
let p = await open('off');
ok('off: minus disabled at min', await p.locator('.at-trv-step.is-down').isDisabled());
await p.click('.at-trv-step.is-up'); await p.waitForTimeout(400);
ok('off: plus asks first', await p.locator('.hm-confirm').count() === 1, await p.locator('.hm-confirm p').textContent().catch(() => ''));
ok('off: nothing sent before the answer', (await calls(p)) === '[]', await calls(p));
await p.click('.at-confirm-no'); await p.waitForTimeout(300);
ok('off: «нет» sends nothing', (await calls(p)) === '[]');
// 2. heat: three quick taps make one command
await p.close(); p = await open('idle');
for (let i = 0; i < 3; i++) await p.click('.at-trv-step.is-up');
await p.waitForTimeout(450); ok('heat: draft shows 21,5°', (await p.locator('.at-trv-target strong').textContent()).includes('21,5'), await p.locator('.at-trv-target strong').textContent());
await p.waitForTimeout(2200); const c = await calls(p);
ok('heat: one set_temperature 21.5', JSON.parse(c).length === 1 && c.includes('set_temperature') && c.includes('21.5'), c);
// 3. modes: the head's own list, a press sends set_hvac_mode
const modes = await p.locator('.at-trv-seg button').evaluateAll(els => els.map(e => e.getAttribute('data-mode') + ':' + e.getAttribute('aria-pressed')));
ok('modes from hvac_modes', modes.join() === 'off:false,auto:false,heat:true', modes.join());
await p.click('.at-trv-seg [data-mode="auto"]'); await p.waitForTimeout(500); const c2 = await calls(p);
ok('auto sends set_hvac_mode auto', c2.includes('set_hvac_mode') && c2.includes('"auto"'), c2);
// 4. views: open, Escape steps back, Escape again closes
for (const v of ['settings', 'diagnostics', 'automations']) { if (!await p.locator(`.at-trv-sheet [data-open="${v}"]`).count()) { ok(`view ${v} button present`, false, await p.evaluate(() => document.querySelector('.hm-sheet')?.innerText.slice(0, 300) ?? 'NO SHEET')); continue; } await p.click(`.at-trv-sheet [data-open="${v}"]`); await p.waitForTimeout(350); ok(`view ${v} opens`, await p.locator(`.at-trv-sheet[data-view="${v}"]`).count() === 1); await p.keyboard.press('Escape'); await p.waitForTimeout(350); ok(`Escape from ${v} steps back`, await p.locator('.at-trv-sheet[data-view="main"]').count() === 1); }
// a click on a row's text leaves the focus on the sheet itself: Escape still steps back; a long list keeps its head in sight and the next view starts at its top
await p.click('.at-trv-sheet [data-open="settings"]'); await p.waitForTimeout(350); await p.click('.at-trv-sub .ah-row strong >> nth=0'); await p.keyboard.press('Escape'); await p.waitForTimeout(350);
ok('Escape after a click on a row steps back, the sheet stays', await p.locator('.at-trv-sheet[data-view="main"]').count() === 1);
await p.click('.at-trv-sheet [data-open="settings"]'); await p.waitForTimeout(350); await p.evaluate(() => { const s = document.querySelector('.hm-sheet'); s.scrollTop = s.scrollHeight; }); await p.waitForTimeout(200);
ok('a scrolled list keeps «Назад» in sight', await p.evaluate(() => { const s = document.querySelector('.hm-sheet'), b = s.querySelector('.at-trv-btn.is-back').getBoundingClientRect(), r = s.getBoundingClientRect(); return s.scrollTop > 0 && b.top >= r.top - 1 && b.bottom <= r.bottom; }));
await p.click('.at-trv-btn.is-back'); await p.waitForTimeout(350); ok('back to main starts at the top', await p.evaluate(() => document.querySelector('.hm-sheet').scrollTop === 0));
await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok('Escape on main closes', await p.locator('.at-trv-sheet').count() === 0);
// 5. max: plus disabled; offline: every control off, no numbers
await p.close(); p = await open('max'); ok('max: plus disabled', await p.locator('.at-trv-step.is-up').isDisabled());
await p.close(); p = await open('offline');
ok('offline: steps and modes disabled', await p.locator('.at-trv-step:disabled').count() === 2 && await p.locator('.at-trv-seg button:disabled').count() === 3);
ok('offline: says «Нет связи», no reading', (await p.locator('.at-trv-status').textContent()).includes('Нет связи') && (await p.locator('.at-trv-now').textContent()) === '—' && (await p.locator('.at-trv-target strong').textContent()) === '—');
// 6. no overflow and 44 px targets on every size
await p.close();
for (const [w, h] of [[375, 812], [393, 852], [430, 932], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [852, 393], [812, 375], [932, 430], [360, 640], [320, 568]]) { p = await open('off', w, h);
  const r = await p.evaluate(() => { const s = document.querySelector('.hm-sheet'), body = s.querySelector('.at-trv-sheet'), small = [...s.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map(b => b.className), cut = [...s.querySelectorAll('h2,.at-trv-seg span,.at-trv-row strong,.at-trv-head small')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.textContent), box = s.getBoundingClientRect();
    const rects = ['.at-trv-head', '.at-trv-dial', '.at-trv-seg', '.at-trv-row'].map(q => body.querySelector(q).getBoundingClientRect()); const knob = s.querySelector('.at-trv-knob circle').getBoundingClientRect(), h2 = s.querySelector('h2').getBoundingClientRect(), tools = s.querySelector('.at-trv-tools').getBoundingClientRect();
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { hscroll: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth, vscroll: s.scrollHeight > s.clientHeight + 1, inside: box.left >= 0 && box.right <= innerWidth + .5 && box.top >= 0 && box.bottom <= innerHeight + .5, small, cut, knobHitsTitle: hit(knob, h2) || hit(knob, tools), h: Math.round(box.height) }; });
  ok(`${w}x${h}`, !r.hscroll && !r.vscroll && r.inside && !r.small.length && !r.cut.length && !r.knobHitsTitle, JSON.stringify(r)); await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l => /^(FAIL|PAGEERROR)/.test(l)) ? 1 : 0);
