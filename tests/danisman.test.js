import test from 'node:test';
import assert from 'node:assert/strict';
import { SORULAR, ozetMetni } from '../js/danisman.js';
import { odemeOnerisi } from '../js/borc.js';
import { anahtarGecerli } from '../js/yapayzeka.js';
import { gunEkle } from '../js/hesap.js';
import { bosVeri } from '../js/depo.js';

const BUGUN = '2026-12-21';
const borc = (ad, lira, oran, asgari) => ({ id: ad, ad, ilk: lira * 100, kalan: lira * 100, oran, asgari: asgari * 100 });
const gider = (tarih, lira, not = '') => ({ id: tarih, tur: 'gider', tutar: lira * 100, kategori: 'yemek', not, tarih, olusturma: 1 });
const veri = (ek) => ({
  ...bosVeri(), ayarlar: { gelir: 4_000_000, maasGunu: 1 }, sabitler: [{ id: 's', ad: 'GizliKira', tutar: 1_000_000, gun: null, odenen: null }],
  borclar: [borc('Kart', 50_000, 425, 5000), borc('Kredi', 8000, 200, 1000)], ...ek,
});

test('ek ödeme önerisi alışılmış harcamaya yer bırakır', () => {
  // Boşta: 40.000 - 10.000 - 6.000 = 24.000
  const kayitsiz = odemeOnerisi(veri(), BUGUN);
  assert.equal(kayitsiz.yasam, null);
  assert.equal(kayitsiz.ek, 480_000); // beşte biri
  const kasim = Array.from({ length: 30 }, (_, i) => gider(gunEkle('2026-11-01', i), 500)); // 15.000
  const o = odemeOnerisi(veri({ kayitlar: kasim }), BUGUN);
  assert.equal(o.yasam, 1_500_000);
  assert.equal(o.ek, 750_000); // 24.000 - 16.500
  assert.equal(o.gunluk, 55_000);
  assert.ok(o.plan.ay < odemeOnerisi(veri(), BUGUN).plan.ay);
});

test('para yetmiyorsa ek ödeme önerilmez, borçtan fazlası hiç önerilmez', () => {
  assert.equal(odemeOnerisi(veri({ ayarlar: { gelir: 1_200_000, maasGunu: 1 } }), BUGUN).ek, 0);
  assert.equal(odemeOnerisi(veri({ borclar: [borc('Az', 1000, 0, 400)] }), BUGUN).ek, 60_000);
});

test('hazır sorular her durumda düzgün cümlelerle cevaplanır', () => {
  const durumlar = [
    veri(), veri({ kayitlar: [gider('2026-12-20', 300)] }), veri({ kayitlar: [gider(BUGUN, 90_000)] }),
    veri({ kayitlar: [gider(BUGUN, 3000)] }), veri({ borclar: [borc('Tek', 100_000, 500, 100)] }),
    veri({ ayarlar: { gelir: 1_000_000, maasGunu: 31 } }), veri({ borclar: [borc('Kart', 5000, 400, 500), borc('Ev', 9000, 100, 500)] }),
  ];
  for (const v of durumlar) {
    for (const s of SORULAR) {
      const cevap = s.cevapla(v, BUGUN);
      assert.ok(cevap.length > 0, s.id);
      for (const c of cevap) assert.ok(typeof c === 'string' && !/undefined|null|NaN|Infinity/.test(c), `${s.id}: ${c}`);
    }
  }
});

test('yapay zekâ özeti borçları içerir, özel ayrıntıları içermez', () => {
  const v = veri({ kayitlar: [gider('2026-12-20', 300, 'gizli not')], ai: { anahtar: 'sk-ant-api03-gizlianahtar' } });
  const m = ozetMetni(v, BUGUN);
  assert.match(m, /Kart: kalan ₺50\.000, aylık faiz %4,25, aylık en az ödeme ₺5\.000/);
  assert.match(m, /Aylık net gelir: ₺40\.000/);
  assert.match(m, /Yemek ₺300/);
  assert.doesNotMatch(m, /gizli not|GizliKira|sk-ant|undefined|NaN|null/);
});

test('anahtar biçimi denetlenir, yönetici anahtarı kabul edilmez', () => {
  assert.ok(anahtarGecerli('sk-ant-api03-abcdefghijklmnop_QRST-uv'));
  for (const a of ['', 'sk-ant-', 'merhaba', 'sk-ant-admin01-abcdefghijklmnopqrstuv', 'sk-ant-api03-abc def ghi jkl mno pqr']) assert.equal(anahtarGecerli(a), false, a);
});
