/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Blocks any request to another origin. Added at build only, as the dev server needs inline scripts.
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' blob:; img-src 'self' data: blob:; font-src 'self' blob:; frame-src blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

// Writes dist/sw.js with the list of every file of this build, public/ included.
const serviceWorker: Plugin = {
  name: 'service-worker',
  apply: 'build',
  closeBundle() {
    if (this.environment.name !== 'client') return;
    const out = path.resolve(import.meta.dirname, 'dist');
    const files = readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => path.relative(out, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
      // Text recognition is large and rarely used: kept on first use instead (src/pwa/sw.js).
      .filter((f) => f !== 'sw.js' && f !== '_headers' && !f.startsWith('ocr/'))
      .sort();
    const hash = createHash('sha256');
    for (const file of files) hash.update(file).update(readFileSync(path.join(out, file)));
    const worker = readFileSync(path.resolve(import.meta.dirname, 'src/pwa/sw.js'), 'utf8');
    hash.update(worker);
    // The page is kept as "/": hosts redirect /index.html there.
    const urls = files.map((f) => (f === 'index.html' ? '/' : `/${f}`));
    writeFileSync(
      path.join(out, 'sw.js'),
      `const BUILD = '${hash.digest('hex').slice(0, 16)}'\nconst FILES = ${JSON.stringify(urls)}\n${worker}`,
    );
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy, serviceWorker],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'] },
});
