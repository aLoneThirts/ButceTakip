// İnternetsiz açılış: önce telefondaki kopya gösterilir, varsa yeni sürüm arka planda
// indirilir ve bir sonraki açılışta kullanılır.
const KOPYA = 'butce-takip-v2';
const DOSYALAR = [
  './', 'css/style.css', 'js/app.js', 'js/hesap.js', 'js/depo.js',
  'js/kasa.js', 'js/borc.js', 'js/dom.js', 'js/grafik.js', 'js/giris.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (o) => {
  o.waitUntil((async () => {
    const kopya = await caches.open(KOPYA);
    await kopya.addAll(DOSYALAR.map((d) => new Request(d, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (o) => {
  o.waitUntil((async () => {
    // Aynı adreste başka uygulamalar olabilir; yalnızca bu uygulamanın eski kopyaları silinir.
    const adlar = (await caches.keys()).filter((a) => a.startsWith('butce-takip-') && a !== KOPYA);
    await Promise.all(adlar.map((a) => caches.delete(a)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (o) => {
  const { request } = o;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const anahtar = request.mode === 'navigate' ? new URL('./', self.registration.scope).href : request.url;
  const yenile = (async () => {
    const yanit = await fetch(anahtar, { cache: 'no-cache' });
    if (yanit.ok) await (await caches.open(KOPYA)).put(anahtar, yanit.clone());
    return yanit;
  })();
  o.waitUntil(yenile.catch(() => {}));
  o.respondWith((async () => (await (await caches.open(KOPYA)).match(anahtar)) ?? yenile)());
});
