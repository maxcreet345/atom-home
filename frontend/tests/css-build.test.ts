// The minified stylesheets keep the unprefixed backdrop-filter wherever the source blurs: Chromium (wall tablets, Android) knows only the
// unprefixed form, Safari before 18 only the prefixed one. Minified the way the build minifies them (lightningcss, build.cssTarget).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { transform } from 'lightningcss';
import { CSS_TARGET } from '../css-target.ts';

const KEY: Record<string, string> = { chrome: 'chrome', edge: 'edge', safari: 'safari', ios: 'ios_saf', firefox: 'firefox', opera: 'opera' };
const targets: Record<string, number> = {};
for (const t of CSS_TARGET) { const [, b, maj, min = '0'] = /^([a-z]+)(\d+)(?:\.(\d+))?$/.exec(t)!; targets[KEY[b]] = Number(maj) << 16 | Number(min) << 8; }
const root = resolve(import.meta.dirname, '../src/styles');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : []);

test('every minified rule that blurs with -webkit-backdrop-filter also blurs unprefixed', () => {
  let checked = 0;
  for (const f of files(root)) {
    const out = transform({ filename: f, code: readFileSync(f), minify: true, targets }).code.toString();
    for (const block of out.split('}')) {
      const decl = block.slice(block.lastIndexOf('{') + 1);
      if (!/-webkit-backdrop-filter:/.test(decl)) continue;
      checked++;
      assert.match(decl, /(^|;)backdrop-filter:/, `${f.slice(root.length + 1)}: ${block.slice(0, 160)}`);
    }
  }
  assert.ok(checked > 20, `checked ${checked} rules`);
});

test('the build pins the CSS target in all three vite configs', () => {
  for (const c of ['vite.live.config.ts', 'vite.preview.config.ts', 'vite.lang.config.ts'])
    assert.match(readFileSync(resolve(import.meta.dirname, '..', c), 'utf8'), /cssTarget: CSS_TARGET/, c);
});
