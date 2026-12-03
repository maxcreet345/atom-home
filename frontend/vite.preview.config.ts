import { defineConfig } from 'vite';
import { CSS_TARGET } from './css-target.ts';
export default defineConfig({ base: './', build: { outDir: 'dist-preview', target: 'es2022', cssTarget: CSS_TARGET, sourcemap: false, assetsInlineLimit: 0, rollupOptions: { input: 'src/preview/main.tsx', output: { entryFileNames: 'atom-preview.js', assetFileNames: 'assets/[name]-[hash][extname]' } } } });
