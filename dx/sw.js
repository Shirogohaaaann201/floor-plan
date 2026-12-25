'use strict';
/**
 * sw.js — マドリビルダー DX オフラインキャッシュ対応 Service Worker
 * - 同一オリジンの静的アセットを初回アクセス時にキャッシュし、オフライン起動に対応
 * - HTML / JS / CSS はネットワーク優先（更新反映を即座に届けつつ、オフライン時はキャッシュへフォールバック）
 * - フォント / アイコン / 画像はキャッシュ優先で高速表示
 */
const CACHE_NAME = 'madori-dx-v100-cache-2';
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './favicon.ico',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './vendor/fonts/fonts.css',
  './vendor/fonts/dela-logo.woff2',
  './vendor/fonts/lilita-dx.woff2',
  './vendor/fonts/space-grotesk-latin.woff2',
  './vendor/fonts/space-grotesk-latin-ext.woff2',
  './vendor/phosphor/bold/style.css',
  './vendor/phosphor/bold/Phosphor-Bold.woff2',
  './vendor/phosphor/fill/style.css',
  './vendor/phosphor/fill/Phosphor-Fill.woff2',
  './vendor/tone/Tone.min.js',
  './pixel_assets.js',
  './furniture_catalog.js',
  './dx_stage2.js',
  './dx_stage3.js',
  './dx_deck.js',
  './dx_staff.js',
  './dx_rivals.js',
  './dx_events.js',
  './dx_competition.js',
  './pixel_env.js',
  './pixel_renderer.js',
  './pixel_office.js',
  './dx_save.js',
  './dx_difficulty.js',
  './dx_trophy.js',
  './dx_freemode.js',
  './dx_title.js',
  './dx_bgm_data.js',
  './dx_bgm.js',
  './game-1.js',
  './game-2.js',
  './game-3.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isStaticAsset = /\.(woff2|png|ico|svg|jpg|webp)(\?|$)/i.test(url.pathname);
  if (isStaticAsset) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // HTML / JS / CSS はネットワーク優先（オフライン時のみキャッシュ使用）
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((c) => c || caches.match('./index.html')))
  );
});
