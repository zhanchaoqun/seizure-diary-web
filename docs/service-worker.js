const CACHE = 'ssd-shell-v4'
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/constants.js',
  './js/storage.js',
  './js/date.js',
  './js/importers.js',
  './js/exporters.js',
  './js/reports.js',
  './js/family.js',
  './js/video.js',
  './js/seed.js',
  './js/ui.js',
  './js/pages/home.js',
  './js/pages/record.js',
  './js/pages/report.js',
  './js/pages/mine.js',
  './js/pages/cluster-form.js',
  './js/pages/meds-daily.js',
  './js/pages/regimen-form.js',
  './js/pages/family-page.js',
  './js/pages/import-export.js',
  './js/pages/other-form.js',
  './js/auth-gate.js',
  './js/config.js',
  './js/cloud-sync.js',
  './js/supabase.js',
  './sample/diary-sample.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetched = fetch(req).then((res) => {
        if (res && res.ok && req.url.startsWith(self.location.origin)) {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(req, copy))
        }
        return res
      }).catch(() => cached)
      return cached || fetched
    })
  )
})
