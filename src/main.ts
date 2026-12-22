import '@fontsource-variable/host-grotesk';
import '@fontsource/fragment-mono';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { engine } from './lib/engine.svelte';

mount(App, { target: document.getElementById('app')! });

// Load the detector straight away so the first file starts without waiting.
engine.start();

/**
 * Offline: the service worker caches what it serves, but the first visit's
 * model and runtime downloads can start before it takes control. Once both
 * are in place, copy them into the runtime cache from the HTTP cache, so the
 * page works without a connection from then on.
 */
async function ensureOffline(): Promise<void> {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const ready = () =>
    new Promise<void>((resolve) => {
      const check = () => (engine.model.state === 'ready' ? resolve() : setTimeout(check, 500));
      check();
    });
  await ready();
  const base = `/ort/${__ORT_VERSION__}/`;
  const manifest = (await (await fetch(`${base}manifest.json`)).json()) as Record<string, string[]>;
  const parts = engine.model.backend === 'webgpu' ? manifest.webgpu : manifest.wasm;
  const mjs = engine.model.backend === 'webgpu' ? 'ort-wasm-simd-threaded.asyncify.mjs' : 'ort-wasm-simd-threaded.mjs';
  const urls = ['/models/face-yolo11n.onnx', '/models/pose-yolo26n.onnx', `${base}manifest.json`, base + mjs, ...parts.map((p) => base + p)];
  const cache = await caches.open('runtime-v1');
  for (const u of urls) {
    if (!(await cache.match(u))) await cache.add(u);
  }
  engine.offlineReady = true;
}

ensureOffline().catch(() => {
  /* offline support is a bonus; the app works online regardless */
});
