// Standing preview server for external audit tools (AccessLint, frontend-visual-qa): serves dist-preview with the Criuleni
// registry snapshot and the owner's config, and mounts the panel on load. Commands are logged and rejected by the preview host.
// usage: node scripts/preview-server.mjs [port]   → http://127.0.0.1:<port>/#home   (…/?theme=dark#home for the dark theme)
//   …/?photos=1#home — the owner's product photos in the devices' photo slots and the robot's renders (photo-fixture.mjs); without it, no photos (as today)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { SKELETON_CSS, skeletonHtml } from '../src/ui/skeleton.js';
import { addFeeder, feederLog } from './feeder-fixture.mjs';
import { withPhotos, servePhoto, vacuumFrames, wantsPhotos } from './photo-fixture.mjs';
import { fixturePath } from './fixtures.mjs';
import { applyOverlays } from './stand-overlays.mjs';
const root = resolve(import.meta.dirname, '..'), dist = process.env.QA_DIST ? resolve(process.env.QA_DIST) : resolve(root, 'dist-preview'), port = Number(process.argv[2] ?? 4173); // QA_DIST: another build of the preview
// PREVIEW_OVERLAYS=thermostats,buttons,one-camera: what a qa script needs and the snapshot lacks, laid over it (stand-overlays.mjs)
const overlays = (process.env.PREVIEW_OVERLAYS ?? '').split(',').map(x => x.trim()).filter(Boolean);
const { fx: house, cfg: configObj } = applyOverlays(overlays, addFeeder(JSON.parse(await readFile(fixturePath('criuleni-registry.json'), 'utf8'))), JSON.parse(await readFile(fixturePath('atom-home-config-20261028.json'), 'utf8')));
const fixture = JSON.stringify(house), config = JSON.stringify(configObj);
const photoConfig = JSON.stringify(withPhotos(house, JSON.parse(config))), frames = JSON.stringify(vacuumFrames()); // ?photos=1
const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Atom Home — preview</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#root{height:100%;position:relative}' + SKELETON_CSS + '.hm-page *,.hm-page{animation:none!important}</style></head><body><div id="root">' + skeletonHtml() + '</div><script type="module">import "/atom-preview.js"; const q = new URLSearchParams(location.search), [fx, cfg] = await Promise.all([fetch("/fixture.json").then(r => r.json()), fetch("/config.json" + (q.get("photos") === "1" ? "?photos=1" : "")).then(r => r.json())]); const theme = q.get("theme"); if (theme) cfg.home.theme = theme; if (q.get("photos") === "1") window.__frames = ' + frames + '; window.__feederLog = await fetch("/feeder-log.json").then(r => r.json()); await window.mountPreview(document.getElementById("root"), fx, cfg); window.ready = true;</script></body></html>';
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://l');
    if (u.pathname === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); return; }
    if (u.pathname === '/favicon.ico') { res.statusCode = 204; res.end(); return; } // a full Chrome asks for it; the panel does not
    // a camera's HA still has no Home Assistant behind it here: the same drawn stand-in as card-preview.mjs
    if (u.pathname.startsWith('/api/camera_proxy/')) { res.setHeader('content-type', 'image/svg+xml'); res.setHeader('cache-control', 'max-age=3600'); res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#1b2433"/><g fill="none" stroke="#5d6b80" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><rect x="240" y="135" width="120" height="90" rx="14"/><path d="M360 165l44-24v78l-44-24"/></g></svg>'); return; }
    if (u.pathname === '/fixture.json') { res.setHeader('content-type', 'application/json'); res.end(fixture); return; }
    if (u.pathname === '/feeder-log.json') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(feederLog())); return; }
    if (u.pathname === '/config.json') { res.setHeader('content-type', 'application/json'); res.end(wantsPhotos(u.searchParams) ? photoConfig : config); return; }
    if (await servePhoto(u, res)) return; // /local/device-photos/… and /frames/… (asked for only with ?photos=1)
    const p = resolve(dist, '.' + decodeURIComponent(u.pathname));
    res.setHeader('content-type', ({ '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' })[extname(p)] ?? 'application/octet-stream');
    res.end(await readFile(p));
  } catch { res.statusCode = 404; res.end(); }
});
server.listen(port, '127.0.0.1', () => console.log(`preview at http://127.0.0.1:${port}/#home`));
