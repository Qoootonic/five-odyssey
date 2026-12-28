import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { makeExe } from './scripts/exe.ts';

/** ビルドした全ファイルを保存対象にしたサービスワーカーを書き出す */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const pub = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replace(/^public\//, ''));
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...pub];
    const hash = createHash('sha256').update(JSON.stringify(files));
    for (const f of [...pub.map((q) => `public/${q}`), 'index.html']) hash.update(readFileSync(f));
    const source = readFileSync('src/sw.js', 'utf8').replace("'five-odyssey-__VERSION__'", `'five-odyssey-${hash.digest('hex').slice(0, 12)}'`).replace('= __FILES__', `= ${JSON.stringify(files)}`);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});
// SINGLE=1 のときは確認用に1つのHTMLへまとめる（サービスワーカーなし）
const single = !!process.env.SINGLE;
/** 試合の計算と通信に関わる中身の版。オンライン対戦では、これが同じ端末同士だけが対戦できる */
const netVersion = () => {
  const h = createHash('sha256');
  for (const d of ['src/sim', 'src/net', 'src/data']) for (const f of readdirSync(d).sort()) h.update(readFileSync(`${d}/${f}`));
  h.update(readFileSync('src/ui/online.ts'));
  return h.digest('hex').slice(0, 12);
};
/** 1ファイル版では、音楽を作るワーカーも中に入れる */
const inlineWorker = (): Plugin => ({
  name: 'inline-worker', enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/audio/audio.ts')) return;
    const from = "new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })";
    if (!code.includes(from)) throw new Error('ワーカーの作り方が変わっています');
    return { code: `import BgmWorker from './worker.ts?worker&inline';\n${code.replace(from, 'new BgmWorker()')}`, map: null };
  },
});
export default defineConfig({
  base: './',
  define: { __SW__: JSON.stringify(!single), __NET__: JSON.stringify(netVersion()) },
  publicDir: single ? false : 'public',
  plugins: single ? [inlineWorker(), viteSingleFile(), { name: 'no-pwa', transformIndexHtml: (h) => h.replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g, '') }] : [serviceWorker(), { name: 'windows-exe', apply: 'build', closeBundle: () => makeExe('dist', 'windows/FiveOdyssey-base.exe') }],
  worker: { format: single ? 'iife' : 'es' },
  test: { testTimeout: 30_000 },
  build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1200 },
});
