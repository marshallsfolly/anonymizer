import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

const ortDist = resolve('node_modules/onnxruntime-web/dist');
const ortVersion: string = JSON.parse(readFileSync(resolve('node_modules/onnxruntime-web/package.json'), 'utf8')).version;

/**
 * The two runtime builds the app uses. The WebGPU build's binary is larger
 * than the host's 25 MiB per-file limit, so every binary is served in parts
 * of at most 20 MiB and reassembled in the browser.
 */
const RUNTIMES = {
  webgpu: 'ort-wasm-simd-threaded.asyncify',
  wasm: 'ort-wasm-simd-threaded',
} as const;
const PART_BYTES = 20 * 1024 * 1024;

function runtimeFiles(): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const manifest: Record<string, string[]> = {};
  for (const [key, base] of Object.entries(RUNTIMES)) {
    files.set(`${base}.mjs`, readFileSync(join(ortDist, `${base}.mjs`)));
    const wasm = readFileSync(join(ortDist, `${base}.wasm`));
    const n = Math.ceil(wasm.byteLength / PART_BYTES);
    const size = Math.ceil(wasm.byteLength / n);
    manifest[key] = [];
    for (let i = 0; i < n; i++) {
      const name = `${base}.part${i}.wasm`;
      files.set(name, wasm.subarray(i * size, Math.min(wasm.byteLength, (i + 1) * size)));
      manifest[key].push(name);
    }
  }
  files.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
  return files;
}

const contentType = (name: string) =>
  name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.json') ? 'application/json' : 'text/javascript';

/** Headers the app needs in dev too: cross-origin isolation for threaded WASM. */
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/**
 * Serve onnxruntime-web's WASM runtime same-origin under a versioned path
 * (/ort/<version>/), so it can be cached forever and never comes from a CDN.
 */
function ortRuntime(): Plugin {
  return {
    name: 'ort-runtime',
    configureServer(server) {
      let files: Map<string, Buffer> | null = null;
      server.middlewares.use(`/ort/${ortVersion}/`, (req, res, next) => {
        files ??= runtimeFiles();
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '');
        const body = files.get(name);
        if (!body) return next();
        res.setHeader('Content-Type', contentType(name));
        for (const [k, v] of Object.entries(isolation)) res.setHeader(k, v);
        res.end(body);
      });
    },
    generateBundle() {
      for (const [name, source] of runtimeFiles()) {
        this.emitFile({ type: 'asset', fileName: `ort/${ortVersion}/${name}`, source });
      }
    },
  };
}

/**
 * A small service worker so the page works offline once loaded: the app
 * shell is precached at install, the runtime and models are cached the first
 * time they are fetched. It only ever caches this origin's own files.
 */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const shell = ['/', ...Object.keys(bundle).filter((f) => !f.startsWith('ort/')).map((f) => `/${f}`)];
      // Content-addressed: hashed bundle names change exactly when the shell does.
      const version = createHash('sha256').update(shell.sort().join('\n')).digest('hex').slice(0, 12);
      const src = readFileSync(resolve('src/sw.js'), 'utf8')
        .replace('__SHELL__', JSON.stringify(shell))
        .replace('__VERSION__', JSON.stringify(version));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), ortRuntime(), serviceWorker()],
  define: {
    __ORT_VERSION__: JSON.stringify(ortVersion),
  },
  resolve: {
    // Use onnxruntime-web's builds that load their runtime from wasmPaths,
    // instead of bundles that make Vite copy the oversized binary.
    conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1024,
  },
  server: { headers: isolation },
  preview: { headers: isolation },
});
