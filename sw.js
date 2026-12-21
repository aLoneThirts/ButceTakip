// İnternetsiz açılış: bütün dosyalar telefondaki kopyadan gelir.
// Yeni sürüm, dosyaların hepsi eksiksiz inince bir bütün olarak devreye girer; eski ve yeni karışmaz.
// Aşağıdaki satırı elle değiştirme, "npm run surum" yazar.
const KOPYA = 'butce-takip-acd9442c756b';
const DOSYALAR = [
  './', 'css/style.css', 'js/app.js', 'js/hesap.js', 'js/depo.js',
  'js/kasa.js', 'js/borc.js', 'js/dom.js', 'js/grafik.js', 'js/giris.js', 'js/hatirlat.js',
  'js/danisman.js', 'js/danismanEkrani.js', 'js/yapayzeka.js', 'js/claude-sdk.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (o) => {
  o.waitUntil((async () => {
    // Adrese sürüm eklenir ki aradaki sunucular eski dosyayı vermesin. Biri bile inmezse eski sürüm kalır.
    const inenler = await Promise.all(DOSYALAR.map(async (d) => {
      const yanit = await fetch(`${d}?${KOPYA}`, { cache: 'no-store' });
      if (!yanit.ok) throw new Error(`${d} inmedi`);
      return [d, yanit];
    }));
    const kopya = await caches.open(KOPYA);
    await Promise.all(inenler.map(([d, yanit]) => kopya.put(d, yanit)));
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
  const anahtar = request.mode === 'navigate' ? self.registration.scope : request.url;
  o.respondWith((async () => (await (await caches.open(KOPYA)).match(anahtar)) ?? fetch(request))());
});
