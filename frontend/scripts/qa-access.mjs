// Who sees which building (27.11.2026, docs/ACCESS.md) on the preview: three buildings and a yard (scripts/access-fixture.mjs), an
// administrator and three people — faur («Сотрудник» of «Бухгалтерия»), daniela («Планшет» of the main building, «Гость» of the office),
// vasile (nothing). Each sees only their buildings and rooms, «Свет» counts only theirs, «только просмотр» draws no switch and sends nothing,
// the person with nothing gets the calm screen, «Посмотреть глазами» shows the panel as theirs and «Выйти» comes back, and with the split
// switched off everybody sees everything again. Screenshots light and dark, 1070 and 360 wide.
// usage: npm run preview:build && node scripts/qa-access.mjs <outDir>
import { chromium } from '../node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { accessHouse, USERS, ACCESS, LIGHTS, config } from './access-fixture.mjs';
const root = resolve(import.meta.dirname, '..'), dist = process.env.QA_DIST ? resolve(process.env.QA_DIST) : resolve(root, 'dist-preview');
const out = resolve(process.argv[2] ?? resolve(root, 'evidence/access')); await mkdir(out, { recursive: true });
const served = JSON.stringify(accessHouse());
const types = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => { try { const u = new URL(req.url, 'http://l'); if (u.pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#root{height:100%}</style><div id="root"></div><script type="module">import "/atom-preview.js";window.ready=true</script>'); return; } if (u.pathname === '/fixture.json') { res.setHeader('content-type', 'application/json'); res.end(served); return; } const p = resolve(dist, '.' + decodeURIComponent(u.pathname)); if (!p.startsWith(dist)) { res.statusCode = 403; res.end(); return; } res.setHeader('content-type', types[extname(p)] ?? 'application/octet-stream'); res.end(await readFile(p)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(); const report = { checks: [], errors: [] };
const check = (name, ok, extra = '') => { report.checks.push({ name, ok, extra }); console.log(`${ok ? '✔' : '✖'} ${name}${extra && !ok ? ' — ' + String(extra).slice(0, 400) : ''}`); };
const lightNames = LIGHTS.map(l => l[1]);
/** A screen signed in as `user` (`admin` as Home Assistant says), on a fresh browser profile. */
async function open(user, { admin = false, theme = 'light', w = 1070, h = 764, access = ACCESS, building = null, hash = '#home', lang = 'ru' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }), page = await ctx.newPage();
  page.on('pageerror', e => report.errors.push(`${user}: ${e.message}`));
  await page.goto(origin + '/' + hash); await page.waitForFunction(() => window.ready);
  await page.evaluate(async ([cfg, user, admin, users, building]) => { if (building) localStorage.setItem('atom-home:building', building); window.__userId = user; window.__authUsers = users; window.__beforeDraw = h => h.setAdmin(admin); window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, cfg); }, [config(theme, access, lang), user, admin, USERS, building]);
  await page.waitForSelector('.at-shell'); await page.waitForTimeout(500);
  return { page, close: () => ctx.close() };
}
const go = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const text = page => page.evaluate(() => document.querySelector('.at-shell')?.innerText.replace(/[  ]/g, ' ') ?? '');
const roomsShown = async page => { await go(page, '#rooms'); return text(page); };
const lightsShown = async page => { await go(page, '#lights'); const t = await text(page); return lightNames.filter(n => t.includes(n)); };
/** the controls a page draws: switches, tiles that switch on a tap (aria-pressed), sliders */
const switches = page => page.evaluate(() => [...document.querySelectorAll('.hm-main [role=switch], .hm-main [aria-pressed], .hm-main input[type=range]')].filter(e => !e.closest('.hm-toolbar') && !e.hasAttribute('data-keep') /* a filter of the list («Внимание»), a tab: not a device */).length);
/** Opens every card of the page and presses every enabled button inside each sheet (not its «×»): on a screen that only looks, no press may
 * be refused with «только просмотр» — a refusal means a control was drawn that should not have been. */
const stats = { sheets: 0, pressed: 0 };
async function pressAll(page, label) {
  // the panel counts every press it refuses for the role (runtime/actions.ts noteRefused): a new one means a drawn control was refused
  let seen = await page.evaluate(() => window.__atomAccessRefused ?? 0);
  const said = async () => { const n = await page.evaluate(() => window.__atomAccessRefused ?? 0), was = seen; seen = n; return n > was; };
  for (const b of await page.$$('.hm-main .ah-tile-hit, .hm-main .rm-tile-open, .hm-main .at-light-row-hit, .hm-main .hm-light-hit, .hm-main .at-heat-open, .hm-main .at-vac-open')) {
    await b.click({ force: true }).catch(() => undefined); await page.waitForTimeout(200);
    if (await said()) { check(`${label}: a tile was a control`, false); }
    const inSheet = await page.$$('.hm-sheet button:not(.hm-sheet-close):not([aria-label*="Закрыть"]):not([disabled]), .hm-sheet [role=switch], .hm-sheet input[type=range]');
    if (inSheet.length || await page.$('.hm-sheet')) stats.sheets++;
    for (const x of inSheet) { if (!(await x.isVisible().catch(() => false))) continue; stats.pressed++; await x.click({ force: true, timeout: 1000 }).catch(() => undefined); await page.waitForTimeout(120); if (await said()) { check(`${label}: a sheet drew a control that is refused`, false, await x.evaluate(e => e.outerHTML.slice(0, 160))); break; } }
    await page.keyboard.press('Escape'); await page.waitForTimeout(80); await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  }
  // the page's own buttons too (a panel with its own controls)
  for (const x of await page.$$('.hm-main .hm-page button:not([disabled])')) { if (!(await x.isVisible().catch(() => false))) continue; stats.pressed++; await x.click({ force: true, timeout: 1000 }).catch(() => undefined); await page.waitForTimeout(100); if (await said()) { check(`${label}: the page drew a control that is refused`, false, await x.evaluate(e => e.outerHTML.slice(0, 160))); break; } await page.keyboard.press('Escape'); }
}
try {
  // 1. the administrator sees everything, has «Доступ» in the settings, and cannot be locked out
  for (const [theme, w, h] of [['light', 1070, 764], ['dark', 1070, 764], ['light', 360, 792], ['dark', 360, 792]]) {
    const { page, close } = await open('u_ararat', { admin: true, theme, w, h });
    if (theme === 'light' && w === 1070) {
      const r = await roomsShown(page); check('admin: every room of every building and the yard', ['Сервис', 'Шоурум', 'Кабинет бухгалтеров', 'Кабинет главбуха', 'Офис', 'Двор'].every(n => r.includes(n)), r.slice(0, 300));
      check('admin: «Свет» lists every light', (await lightsShown(page)).length === LIGHTS.length);
    }
    await go(page, '#setup?filter=access'); await page.waitForSelector('.at-setup-access');
    await page.waitForFunction(() => document.querySelectorAll('.at-access-person').length > 0, null, { timeout: 4000 }).catch(() => undefined);
    const tab = await page.evaluate(() => ({ honest: !!document.querySelector('.at-access-honest'), floors: [...document.querySelectorAll('.at-access-building')].map(x => x.dataset.floor), people: [...document.querySelectorAll('.at-access-person')].map(x => x.dataset.user), admins: [...document.querySelectorAll('.at-access-admins [data-user]')].map(x => x.dataset.user), chips: document.querySelectorAll('.at-access-person[data-user="u_daniela"] .at-access-chip').length, faurChips: [...document.querySelectorAll('.at-access-person[data-user="u_faur"] .at-access-chip')].map(x => x.className.match(/tone-(\w+)/)?.[1] + ':' + x.dataset.floor).join(' '), where: [...document.querySelectorAll('.at-access-person[data-user="u_daniela"] .at-access-where')].map(x => x.getBoundingClientRect().width > 2), status: !!document.querySelector('[data-access="enabled"] [data-action="access-turn"]'), raw: (document.querySelector('.at-setup-access')?.innerText.match(/\baccess\.[a-zA-Z.]+/g) ?? []), logins: Object.fromEntries([...document.querySelectorAll('.at-access-person')].map(x => [x.dataset.user, x.querySelector('.at-access-name small')?.innerText ?? ''])), heads: [...document.querySelectorAll('.at-access-colbtn span')].map(x => [x.scrollWidth, x.clientWidth, x.closest('.at-access-th').clientWidth, x.closest('.at-access-cell-in').clientWidth]), roles: document.querySelectorAll('.at-access-role').length, overflow: document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.at-setup-access *')].some(e => e.getBoundingClientRect().right > innerWidth + 1) }));
    if (theme === 'light' && w === 1070) {
      check('«Доступ»: the honest note is there', tab.honest);
      check('«Доступ»: the three buildings and «Без здания» for the yard', JSON.stringify(tab.floors) === JSON.stringify(['servis_i_shourum', 'contabilitate', 'office', '_none']), JSON.stringify(tab.floors));
      check('«Доступ»: the people of Home Assistant without the system user', JSON.stringify(tab.people) === JSON.stringify(['u_long', 'u_daniela', 'u_faur', 'u_faur2', 'u_vasile']), JSON.stringify(tab.people));
      check('«Доступ»: the administrator is one line «Администраторы видят всё», not a row to fill', JSON.stringify(tab.admins) === JSON.stringify(['u_ararat']), JSON.stringify(tab.admins));
      check('«Доступ»: a chip per building in a person\'s row', tab.chips === 3, String(tab.chips));
      check('«Доступ»: faur\'s row — «Сотрудник» (green) in «Бухгалтерия», no access elsewhere', tab.faurChips === 'none:servis_i_shourum full:contabilitate none:office', tab.faurChips);
      check('«Доступ»: the status card has the on/off button', tab.status);
      check('«Доступ»: the buildings\' names in the column heads are not cut', tab.heads.length === 3 && tab.heads.every(([s, c]) => s <= c + 1), JSON.stringify(tab.heads));
      check('«Доступ»: the five ready roles', tab.roles === 5, String(tab.roles));
    }
    check(`«Доступ» ${theme} ${w}: nothing wider than the screen`, !tab.overflow);
    check(`«Доступ» ${theme} ${w}: no raw word key on the tab`, !tab.raw.length, JSON.stringify(tab.raw));
    if (theme === 'light' && w === 1070) check('«Доступ»: the login under a name only where it tells people apart (two «faur», a long name)', tab.logins.u_faur === 'faur' && tab.logins.u_faur2 === 'не настроен · faur.ion' && tab.logins.u_long === 'не настроен · alexg' && tab.logins.u_daniela === '', JSON.stringify(tab.logins));
    check(`«Доступ» ${theme} ${w}: the building's name ${w < 600 ? 'written beside each chip' : 'is the column head'}`, tab.where.every(v => v === (w < 600)), JSON.stringify(tab.where));
    if (theme === 'light' && w === 1070) {
      // a chip opens the roles with a line each; picking one writes it
      await page.click('.at-access-person[data-user="u_faur"] .at-access-chip[data-floor="office"]'); await page.waitForSelector('.at-access-menu');
      const opts = await page.evaluate(() => [...document.querySelectorAll('.at-access-menu [role=menuitemradio]')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
      check('a chip opens «Нет доступа» and the five roles, each with what it allows', opts.length === 6 && /Нет доступа/.test(opts[0]) && opts.slice(1).every(o => /Управляет|Только свет|Только смотрит/.test(o)), JSON.stringify(opts));
      await page.screenshot({ path: `${out}/admin-access-menu-light-1070.png` });
      await page.click('.at-access-menu [data-role="guest"]'); await page.waitForTimeout(400);
      check('after picking, the focus is back on the chip', await page.evaluate(() => document.activeElement?.matches('.at-access-person[data-user="u_faur"] .at-access-chip[data-floor="office"]') ?? false));
      let saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
      check('picking «Гость» for faur in the office writes it and keeps «Бухгалтерия»', saved.members.u_faur.buildings.office === 'guest' && saved.members.u_faur.buildings.contabilitate === 'staff' && !(await page.$('.at-access-menu')), JSON.stringify(saved.members.u_faur));
      // Escape closes a list without writing
      await page.click('.at-access-person[data-user="u_vasile"] .at-access-chip[data-floor="office"]'); await page.waitForSelector('.at-access-menu'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      check('Escape closes the list', !(await page.$('.at-access-menu')));
      // a column's head gives one role to everybody in that building, after a question
      await page.click('[data-action="column"][data-floor="servis_i_shourum"]'); await page.waitForSelector('.at-access-menu'); await page.click('.at-access-menu [data-role="staff"]');
      await page.waitForSelector('.at-setup-ask'); await page.click('.at-setup-ask [data-answer="yes"]'); await page.waitForTimeout(400);
      saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
      check('«Всем в здании»: «Сотрудник» in the main building for all three', ['u_faur', 'u_daniela', 'u_vasile'].every(u => saved.members[u]?.buildings?.servis_i_shourum === 'staff') && saved.members.u_faur.buildings.contabilitate === 'staff', JSON.stringify(saved.members));
      // the name opens «Все здания», the end date and «Скопировать доступ с»
      await page.click('.at-access-person[data-user="u_vasile"] [data-action="person-more"]'); await page.waitForSelector('[data-more="u_vasile"]');
      await page.selectOption('[data-more="u_vasile"] .at-access-copy select', 'u_daniela'); await page.waitForTimeout(400);
      saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
      check('«Скопировать доступ с daniela» gives vasile her buildings', JSON.stringify(saved.members.u_vasile.buildings) === JSON.stringify(saved.members.u_daniela.buildings), JSON.stringify(saved.members.u_vasile));
      await page.screenshot({ path: `${out}/admin-access-more-light-1070.png` });
    }
    await page.screenshot({ path: `${out}/admin-access-${theme}-${w}.png`, fullPage: false });
    await page.evaluate(() => document.querySelector('.at-access-person[data-user="u_faur"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/admin-access-people-${theme}-${w}.png` });
    await close();
  }
  // 1b. Romanian, as the house runs it: nothing cut or wider than the screen, no raw key
  for (const [w, h] of [[1070, 764], [360, 792]]) {
    const { page, close } = await open('u_ararat', { admin: true, w, h, lang: 'ro', hash: '#setup?filter=access' });
    await page.waitForSelector('.at-access-person');
    const r = await page.evaluate(() => ({ raw: (document.querySelector('.at-setup-access')?.innerText.match(/\baccess\.[a-zA-Z.]+/g) ?? []), overflow: document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.at-setup-access *')].some(e => e.getBoundingClientRect().right > innerWidth + 1), heads: [...document.querySelectorAll('.at-access-colbtn span')].filter(x => x.getClientRects().length).map(x => x.scrollWidth <= x.clientWidth + 1), title: document.querySelector('.at-access-status strong')?.innerText }));
    check(`«Acces» ro ${w}: Romanian words, nothing wider than the screen, the heads not cut`, !r.raw.length && !r.overflow && r.heads.every(Boolean) && /Împărțirea/.test(r.title ?? ''), JSON.stringify(r));
    await page.screenshot({ path: `${out}/admin-access-ro-${w}.png` });
    if (w === 360) {
      // the last person's last chip on a phone: the list opens, «Гость» can be reached above the tab bar, nothing gets wider than the screen
      await page.evaluate(() => document.querySelector('.at-access-person[data-user="u_vasile"] .at-access-chip[data-floor="office"]')?.scrollIntoView({ block: 'center' }));
      await page.click('.at-access-person[data-user="u_vasile"] .at-access-chip[data-floor="office"]'); await page.waitForSelector('.at-access-menu');
      await page.evaluate(() => document.querySelector('.at-access-menu [data-role="guest"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
      const m = await page.evaluate(() => { const g = document.querySelector('.at-access-menu [data-role="guest"]').getBoundingClientRect(), bar = document.querySelector('.hm-tabbar')?.getBoundingClientRect(), menu = document.querySelector('.at-access-menu').getBoundingClientRect(); return { top: g.top, bottom: g.bottom, bar: bar?.top ?? innerHeight, left: menu.left, right: menu.right, w: innerWidth }; });
      check('360: the list of the last chip opens inside the screen and «Гость» is reachable above the tab bar', m.left >= 0 && m.right <= m.w + 1 && m.top >= 0 && m.bottom <= m.bar + 1, JSON.stringify(m));
      await page.screenshot({ path: `${out}/admin-access-menu-ro-360.png` });
      await page.click('.at-access-menu [data-role="guest"]'); await page.waitForTimeout(400);
      const saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
      check('360: picking «Gest» there writes it', saved.members.u_vasile?.buildings?.office === 'guest', JSON.stringify(saved.members.u_vasile));
    }
    await close();
  }
  // 2. faur: only «Бухгалтерия» — its rooms, its lights; no switcher (one building); «Сотрудник» presses its switches; no room-less socket
  for (const [theme, w, h] of [['light', 1070, 764], ['dark', 360, 792]]) {
    const { page, close } = await open('u_faur', { theme, w, h });
    const r = await roomsShown(page);
    if (theme === 'light') {
      check('faur: the accountants\' rooms only', r.includes('Кабинет бухгалтеров') && r.includes('Кабинет главбуха') && !/Шоурум|Сервис|Офис|Двор/.test(r), r.slice(0, 300));
      check('faur: «Свет» counts only the accountants\' lights', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет бухгалтерии', 'Свет главбуха']));
      await go(page, '#lights'); check('faur: «Сотрудник» has switches', await switches(page) > 0);
      check('faur: one building, no switcher', !(await page.$('.at-access-switch')));
      await go(page, '#systems'); const s = await text(page); check('faur: «Устройства» without the room-less socket or other buildings', !s.includes('Розетка без комнаты') && !s.includes('Чайник офиса'), s.slice(0, 300));
      check('faur: no «Настройка»', !(await page.$('.at-setup-nav')));
    }
    await go(page, '#home'); await page.screenshot({ path: `${out}/faur-home-${theme}-${w}.png` });
    await close();
  }
  // 3. daniela: two buildings, a switcher; the main building as a tablet (lights only), the office as a guest (looks only, nothing is sent)
  for (const [theme, w, h] of [['light', 1070, 764], ['dark', 360, 792]]) {
    const { page, close } = await open('u_daniela', { theme, w, h });
    const opts = await page.evaluate(() => [...document.querySelectorAll('.at-access-switch option')].map(o => o.value));
    if (theme === 'light') {
      check('daniela: the switcher offers her two buildings and «Все здания»', JSON.stringify(opts) === JSON.stringify(['servis_i_shourum', 'office', '*']), JSON.stringify(opts));
      check('daniela: she lands in her first building', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет сервиса', 'Свет шоурума']));
      await go(page, '#lights'); check('daniela (tablet): lights can be switched', await switches(page) > 0);
      await page.selectOption('.at-access-switch select', 'office'); await page.waitForTimeout(400);
      check('daniela: the office after the switch', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет офиса']));
      await go(page, '#lights'); check('daniela (guest): no switch at all', await switches(page) === 0);
      await go(page, '#rooms?room=dmlink'); check('daniela (guest): the office room page draws no switch or slider', await switches(page) === 0, await page.evaluate(() => [...document.querySelectorAll('.hm-main [role=switch], .hm-main [aria-pressed], .hm-main input[type=range]')].map(e => e.outerHTML.slice(0, 200) + ' IN ' + (e.closest('[class]')?.parentElement?.className ?? '')).join(' | ')));
      await go(page, '#home'); check('daniela (guest): Home draws no switch', await switches(page) === 0, String(await switches(page)));
      // press everything the page shows: nothing may reach the house
      await page.evaluate(() => { window.atomPreview.host.log.length = 0; });
      for (const sel of ['.hm-main .ah-tile-hit', '.hm-main .hm-light-hit']) for (const b of await page.$$(sel)) { await b.click({ force: true }).catch(() => undefined); await page.waitForTimeout(150); await page.keyboard.press('Escape'); }
      await go(page, '#systems'); for (const b of await page.$$('.hm-main .ah-tile-hit')) { await b.click({ force: true }).catch(() => undefined); await page.waitForTimeout(150); const sheetSw = await page.evaluate(() => document.querySelectorAll('.hm-sheet [role=switch], .hm-sheet input[type=range]').length); if (sheetSw) check('daniela (guest): a sheet draws no control', false, String(sheetSw)); await page.keyboard.press('Escape'); }
      const sent = await page.evaluate(() => window.atomPreview.host.log.filter(x => x.domain !== 'ws' || !/^(history|logbook|energy|recorder)|\/state$|\/get$|^config\/auth\/list$/.test(x.service)));
      check('daniela (guest): nothing was sent to the house', sent.length === 0, JSON.stringify(sent));
      await page.reload(); await page.waitForFunction(() => window.ready);
      await page.evaluate(async ([cfg, users]) => { window.__userId = 'u_daniela'; window.__authUsers = users; window.__beforeDraw = h => h.setAdmin(false); window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, cfg); }, [config('light'), USERS]);
      await page.waitForSelector('.at-shell'); await page.waitForTimeout(400);
      check('daniela: the last choice is remembered on this screen', await page.$eval('.at-access-switch select', s => s.value) === 'office');
      await page.selectOption('.at-access-switch select', '*'); await page.waitForTimeout(400);
      check('daniela: «Все здания» — both of hers, never the accountants\'', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет сервиса', 'Свет шоурума', 'Свет офиса']));
      await page.selectOption('.at-access-switch select', 'servis_i_shourum'); await page.waitForTimeout(300);
    }
    await go(page, '#home'); await page.screenshot({ path: `${out}/daniela-home-${theme}-${w}.png` });
    await close();
  }
  // 3b. «только просмотр» where there is more than lamps: the accountants' rooms with the air conditioner, every page and sheet, nothing sent
  { const viewOnly = { ...ACCESS, roles: { ...ACCESS.roles, guest: { ...ACCESS.roles.guest, sections: ['lights', 'systems', 'climate'], modules: ['climate', 'clock'] } }, members: { u_faur: { buildings: { contabilitate: 'guest' } } } };
    const { page, close } = await open('u_faur', { access: viewOnly });
    await page.evaluate(() => { window.atomPreview.host.log.length = 0; });
    for (const hash of ['#home', '#lights', '#systems', '#climate', '#rooms?room=contabilitate', '#rooms?room=ceo']) {
      await go(page, hash); check(`guest in «Бухгалтерия»: ${hash} draws no control`, await switches(page) === 0, await page.evaluate(() => [...document.querySelectorAll('.hm-main [role=switch], .hm-main [aria-pressed], .hm-main input[type=range]')].map(e => e.outerHTML.slice(0, 160) + ' IN ' + e.parentElement?.className).join(' | ')));
      await pressAll(page, `guest in «Бухгалтерия» ${hash}`);
    }
    const sent = await page.evaluate(() => window.atomPreview.host.log.filter(x => x.domain !== 'ws' || !/^(history|logbook|energy|recorder)|\/state$|\/get$|^config\/auth\/list$/.test(x.service)));
    check(`guest in «Бухгалтерия»: the walk really pressed things (${stats.sheets} sheets opened, ${stats.pressed} buttons pressed)`, stats.sheets >= 4 && stats.pressed >= 10, JSON.stringify(stats));
    check('guest in «Бухгалтерия»: nothing was sent to the house', sent.length === 0, JSON.stringify(sent));
    await go(page, '#rooms?room=contabilitate'); await page.screenshot({ path: `${out}/guest-room-light-1070.png` });
    await close(); }
  // 3c. the alarm panel (Alarmo, no room): «Сотрудник» does not see it at all; a role with «Охрана» but «только просмотр» sees it with no button
  { const { page, close } = await open('u_faur');
    await go(page, '#security'); const t = await text(page);
    check('faur («Сотрудник», no «Охрана»): no alarm panel, no «Безопасность»', !(await page.$('.at-sec-panel, .at-osec-wrap')) && !(await page.$('.at-sec-tile')), t.slice(0, 200));
    await close(); }
  { const watch = { ...ACCESS, roles: { ...ACCESS.roles, watch: { name: 'Наблюдатель', sections: ['security'], modules: ['security'], mode: 'view' } }, members: { u_faur: { buildings: { contabilitate: 'watch' } } } };
    const { page, close } = await open('u_faur', { access: watch });
    await page.evaluate(() => { window.atomPreview.host.log.length = 0; });
    await go(page, '#security');
    const panel = await page.evaluate(() => { const p = document.querySelector('.at-sec-panel, .at-osec-wrap'); return p ? { readonly: p.classList.contains('is-readonly'), shown: [...p.querySelectorAll('button, [role=switch], input, select')].filter(e => e.getClientRects().length && !/-open|-hit/.test(e.className) && !e.hasAttribute('data-keep')).length } : null; });
    check('a watcher (view + «Охрана»): the alarm panel is there, read-only, no button drawn', !!panel && panel.readonly && panel.shown === 0, JSON.stringify(panel));
    await pressAll(page, 'watcher #security');
    const sent = await page.evaluate(() => window.atomPreview.host.log.filter(x => x.domain !== 'ws' || !/^(history|logbook|energy|recorder)|\/state$|\/get$|^config\/auth\/list$/.test(x.service)));
    check('a watcher: nothing was sent to the house', sent.length === 0, JSON.stringify(sent));
    await page.click('.at-sec-tabs button').catch(() => undefined); await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/watcher-security-light-1070.png` });
    await close(); }
  // 3d. a bound tablet: on «Планшет бухгалтерия» the tablet's role decides in that building for vasile (a guest there), and a person of
  // another building who picks that screen gets nothing more than their own
  { const bound = { ...ACCESS, members: { ...ACCESS.members, u_vasile: { buildings: { contabilitate: 'guest' } } }, profiles: { 'planshet-buh': { building: 'contabilitate', role: 'tablet' } } };
    const ctx = await browser.newContext({ viewport: { width: 1070, height: 764 } }), page = await ctx.newPage();
    page.on('pageerror', e => report.errors.push(`tablet: ${e.message}`));
    await page.goto(origin + '/#home'); await page.waitForFunction(() => window.ready);
    await page.evaluate(async ([cfg, users]) => { localStorage.setItem('atom-home:layout-device', 'planshet-buh'); localStorage.setItem('atom-home:preview-layouts', JSON.stringify({ profiles: { 'planshet-buh': { name: 'Планшет бухгалтерия', scopes: {}, rev: 1, updated: 0 } } })); window.__userId = 'u_vasile'; window.__authUsers = users; window.__beforeDraw = h => h.setAdmin(false); window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, cfg); }, [config('light', bound), USERS]);
    await page.waitForSelector('.at-shell'); await page.waitForTimeout(500);
    check('bound tablet: vasile («Гость» of «Бухгалтерия») sees it there', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет бухгалтерии', 'Свет главбуха']));
    await go(page, '#lights'); check('bound tablet («Планшет»): its lights can be switched', await switches(page) > 0);
    await go(page, '#climate'); await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/tablet-bound-light-1070.png` });
    await ctx.close(); }
  { const bound = { ...ACCESS, profiles: { 'planshet-buh': { building: 'contabilitate', role: 'manager' } } };
    const ctx = await browser.newContext({ viewport: { width: 1070, height: 764 } }), page = await ctx.newPage();
    await page.goto(origin + '/#home'); await page.waitForFunction(() => window.ready);
    await page.evaluate(async ([cfg, users]) => { localStorage.setItem('atom-home:layout-device', 'planshet-buh'); window.__userId = 'u_daniela'; window.__authUsers = users; window.__beforeDraw = h => h.setAdmin(false); window.fx = await (await fetch('/fixture.json')).json(); await window.mountPreview(document.getElementById('root'), window.fx, cfg); }, [config('light', bound), USERS]);
    await page.waitForSelector('.at-shell'); await page.waitForTimeout(400);
    const l = await lightsShown(page);
    check('a screen of another building picked in «Расставить» opens nothing: daniela still sees only her own', !l.includes('Свет бухгалтерии') && l.length > 0, JSON.stringify(l));
    await ctx.close(); }
  // 4. vasile: nothing assigned — the calm screen, nothing of the house
  for (const [theme, w, h] of [['light', 1070, 764], ['dark', 360, 792], ['light', 360, 792], ['dark', 1070, 764]]) {
    const { page, close } = await open('u_vasile', { theme, w, h });
    const t = await text(page);
    if (theme === 'light' && w === 1070) check('vasile: «Доступ ещё не назначен — обратитесь к администратору», no panel', /Доступ ещё не назначен/.test(t) && /администратор/.test(t) && !(await page.$('.hm-main')) && !lightNames.some(n => t.includes(n)), t.slice(0, 200));
    await page.screenshot({ path: `${out}/vasile-calm-${theme}-${w}.png` });
    await close();
  }
  // 5. «Посмотреть глазами»: the administrator sees faur's panel with the bar, «Выйти» brings the settings back
  for (const [theme, w, h] of [['light', 1070, 764], ['dark', 360, 792]]) {
    const { page, close } = await open('u_ararat', { admin: true, theme, w, h, hash: '#setup?filter=access' });
    await page.waitForSelector('.at-access-person[data-user="u_faur"] [data-action="view-as"]');
    await page.click('.at-access-person[data-user="u_faur"] [data-action="view-as"]'); await page.waitForTimeout(500);
    const bar = await page.evaluate(() => document.querySelector('.at-access-as')?.innerText ?? '');
    if (theme === 'light') check('view as faur: the bar «Вы смотрите как faur · Выйти»', /Вы смотрите как faur/.test(bar) && /Выйти/.test(bar), bar);
    await page.screenshot({ path: `${out}/viewas-faur-${theme}-${w}.png` });
    if (theme === 'light') {
      check('view as faur: only his lights', JSON.stringify(await lightsShown(page)) === JSON.stringify(['Свет бухгалтерии', 'Свет главбуха']));
      check('view as faur: no «Настройка»', !(await page.$('.at-setup-nav')));
      await page.click('[data-action="access-exit"]'); await page.waitForTimeout(600);
      check('«Выйти»: back to «Доступ», every light again', !!(await page.$('.at-setup-access')) && (await lightsShown(page)).length === LIGHTS.length);
      // view as vasile: the calm screen with the bar, and the way back
      await go(page, '#setup?filter=access'); await page.waitForSelector('.at-access-person[data-user="u_vasile"] [data-action="view-as"]');
      await page.click('.at-access-person[data-user="u_vasile"] [data-action="view-as"]'); await page.waitForTimeout(400);
      check('view as vasile: the calm screen with the bar', /Доступ ещё не назначен/.test(await text(page)) && !!(await page.$('[data-action="access-exit"]')));
      await page.click('[data-action="access-exit"]'); await page.waitForTimeout(500);
      check('«Выйти» from the calm screen', !!(await page.$('.at-setup-access')));
    }
    await close();
  }
  // 6. the split switched off: everyone sees everything, as before
  { const { page, close } = await open('u_vasile', { access: { ...ACCESS, enabled: false } });
    check('split off: vasile sees every light, as before', (await lightsShown(page)).length === LIGHTS.length);
    await close(); }
  { const { page, close } = await open('u_faur', { access: null });
    check('no access settings at all: faur sees every light, as before', (await lightsShown(page)).length === LIGHTS.length);
    await close(); }
  // 7. switching it on from «Доступ»: the starting point gives everybody «Сотрудник» everywhere — nobody loses the panel
  { const { page, close } = await open('u_ararat', { admin: true, access: null, hash: '#setup?filter=access' });
    await page.waitForSelector('.at-access-person'); await page.click('[data-action="access-turn"]'); await page.waitForSelector('.at-setup-ask'); await page.click('.at-setup-ask [data-answer="yes"]'); await page.waitForTimeout(500);
    const saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
    check('switch-on: enabled, every non-administrator «Сотрудник» in every building, the administrator not named', saved?.enabled === true && ['u_faur', 'u_daniela', 'u_vasile'].every(u => saved.members[u]?.all === true && saved.members[u]?.role === 'staff') && !saved.members.u_ararat && !saved.members.u_super, JSON.stringify(saved?.members));
    await page.screenshot({ path: `${out}/admin-switched-on-light-1070.png` });
    await close(); }
  // 8. filled before switching on: a person whose cell was set and then cleared has an entry that gives nothing — the starting point does not
  // fill them, so the card and the switch-on question name them before anything changes
  { const { page, close } = await open('u_ararat', { admin: true, access: null, hash: '#setup?filter=access' });
    await page.waitForSelector('.at-access-person');
    const before = await page.evaluate(() => [...document.querySelectorAll('.at-access-person')].map(x => x.dataset.user + ':' + (x.querySelector('.at-access-td.is-all .at-access-chip')?.innerText ?? '') + ':' + x.classList.contains('is-default')));
    check('off, nobody set: each row shows what «Включить» will give — «Все здания · Сотрудник», marked as not set', before.every(r => /:Сотрудник:true$/.test(r)), JSON.stringify(before));
    await page.click('.at-access-person[data-user="u_vasile"] .at-access-chip[data-floor="*"]'); await page.waitForSelector('.at-access-menu'); await page.click('.at-access-menu [data-role=""]'); await page.waitForTimeout(350);
    const warn = await page.evaluate(() => document.querySelector('.at-access-status .at-access-warn')?.innerText ?? '');
    check('off, vasile cleared: the card says he stays without access after switching on', /vasile/.test(warn) && /После включения/.test(warn), warn);
    await page.click('[data-action="access-turn"]'); await page.waitForSelector('.at-setup-ask');
    const q = await page.evaluate(() => document.querySelector('.at-setup-ask')?.innerText ?? '');
    check('the switch-on question names him too', /vasile/.test(q) && /без доступа останутся/.test(q), q);
    await page.click('.at-setup-ask [data-answer="yes"]'); await page.waitForTimeout(500);
    const saved = await page.evaluate(async () => (await window.atomPreview.store.load()).config.access);
    check('after switching on: vasile without access as the card said, the others «Сотрудник» everywhere', saved.enabled && !saved.members.u_vasile.all && !saved.members.u_vasile.buildings && ['u_faur', 'u_daniela', 'u_faur2', 'u_long'].every(u => saved.members[u]?.all && saved.members[u].role === 'staff'), JSON.stringify(saved.members));
    await page.screenshot({ path: `${out}/admin-prefilled-on-light-1070.png` });
    await close(); }
} finally { await browser.close(); server.close(); }
await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
const bad = report.checks.filter(c => !c.ok);
console.log(`\n${report.checks.length - bad.length}/${report.checks.length} passed, ${report.errors.length} page errors`); report.errors.slice(0, 10).forEach(e => console.log('✖ ' + e));
process.exit(bad.length || report.errors.length ? 1 : 0);
