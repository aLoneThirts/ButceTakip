import test from 'node:test';
import assert from 'node:assert/strict';
import { alsamMi, aylikFaiz, borcPlani, onerilerUret } from '../js/borc.js';
import { bosVeri } from '../js/depo.js';

const borc = (ad, lira, oran, asgari) => ({ id: ad, ad, ilk: lira * 100, kalan: lira * 100, oran, asgari: asgari * 100 });

test('faizsiz borç tutar bölü ödeme kadar sürer', () => {
  assert.deepEqual(borcPlani([borc('a', 1000, 0, 100)], 0, 'faiz'), { ay: 10, faiz: 0, sira: [{ id: 'a', ad: 'a', ay: 10 }] });
  assert.equal(borcPlani([borc('a', 1000, 0, 100)], 10_000, 'faiz').ay, 5);
});

test('faiz elle hesaplananla aynıdır', () => {
  // 1000 TL, aylık %10, 600 TL ödeme: 1100-600=500; 550-550=0. Faiz 100+50.
  assert.deepEqual(borcPlani([borc('a', 1000, 1000, 600)], 0, 'faiz'), { ay: 2, faiz: 15_000, sira: [{ id: 'a', ad: 'a', ay: 2 }] });
});

test('ödenen toplam, borç artı faize eşittir ve kapanan borcun ödemesi aktarılır', () => {
  const b = [borc('küçük', 300, 0, 100), borc('büyük', 900, 0, 100)];
  assert.equal(borcPlani(b, 0, 'faiz').ay, 6); // 1200 / 200
  assert.equal(borcPlani(b, 0, 'faiz', false).ay, 9); // aktarılmazsa 900 / 100
});

test('yöntem sırayı belirler, en yüksek faiz yöntemi daha az faiz öder', () => {
  const b = [borc('kart', 20_000, 425, 1000), borc('kredi', 5000, 100, 300)];
  const faiz = borcPlani(b, 200_000, 'faiz');
  const kucuk = borcPlani(b, 200_000, 'kucuk');
  assert.equal(kucuk.sira[0].ad, 'kredi');
  assert.ok(faiz.faiz < kucuk.faiz);
});

test('ödeme faizi karşılamıyorsa plan çıkmaz', () => {
  const b = [borc('kart', 10_000, 500, 400)];
  assert.equal(aylikFaiz(b), 50_000);
  assert.equal(borcPlani(b, 0, 'faiz'), null);
  assert.equal(borcPlani(b, 10_000, 'faiz'), null); // tam faiz kadar ödeme de azaltmaz
  assert.ok(borcPlani(b, 20_000, 'faiz'));
});

test('hesap girilen borçları değiştirmez', () => {
  const b = [borc('a', 1000, 300, 100)];
  const once = structuredClone(b);
  borcPlani(b, 0, 'kucuk');
  assert.deepEqual(b, once);
});

test('öneriler duruma göre değişir', () => {
  const veri = (ek) => ({ ...bosVeri(), ayarlar: { gelir: 3_000_000, maasGunu: 1 }, ...ek });
  assert.deepEqual(onerilerUret(veri(), '2026-12-21'), []);
  const sigmaz = onerilerUret(veri({ borclar: [borc('kart', 100_000, 400, 40_000)] }), '2026-12-21');
  assert.match(sigmaz[0], /yapılandırma/);
  const bitmez = onerilerUret(veri({ borclar: [borc('kart', 100_000, 400, 3000)] }), '2026-12-21');
  assert.match(bitmez[0], /bitmiyor/);
  const kayitlar = [{ id: '1', tur: 'gider', tutar: 500_000, kategori: 'yemek', not: '', tarih: '2026-11-10', olusturma: 1 }];
  const kisinti = onerilerUret(veri({ kayitlar, borclar: [borc('kart', 20_000, 400, 2000)] }), '2026-12-21').join(' ');
  assert.match(kisinti, /Yemek: ₺5\.000.*₺1\.000 eder\. Borcun \d+ ay erken biter/);
});

test('avans hesap planı: yalnız faiz ödenirse bitmez, ek ödemeyle biter', () => {
  const avans = { ...borc('avans', 10_000, 408, 0), tur: 'avans' };
  assert.equal(aylikFaiz([avans]), 53_040);
  assert.equal(borcPlani([avans], 0, 'faiz'), null);
  // 1. ay: 10.530,40 ödeme borcu ve faizi kapatır
  assert.deepEqual(borcPlani([avans], 1_000_000, 'faiz'), { ay: 1, faiz: 53_040, sira: [{ id: 'avans', ad: 'avans', ay: 1 }] });
  const iki = borcPlani([avans, borc('kart', 20_000, 425, 1000)], 200_000, 'faiz');
  assert.equal(iki.sira.length, 2);
  const oneriler = onerilerUret({ ...bosVeri(), ayarlar: { gelir: 4_000_000, maasGunu: 1 }, borclar: [avans] }, '2026-12-21').join(' ');
  assert.match(oneriler, /“avans” hesabına her gün yaklaşık ₺17,68 faiz/);
});

const butce = (borclar = []) => ({ ...bosVeri(), ayarlar: { gelir: 4_000_000, maasGunu: 1 }, borclar: borclar.map((b) => ({ tur: 'borc', gun: null, ...b })) });

test('alsam mı: kalan para ve günlük sınır nasıl değişir', () => {
  // 22 Aralık, 31 Aralık'a kadar 10 gün, 40.000 TL: günde 4.000 TL.
  const v = butce();
  const kucuk = alsamMi(v, '2026-12-22', 50_000);
  assert.deepEqual([kucuk.kalanOnce, kucuk.kalanSonra, kucuk.sinirOnce, kucuk.sinirSonra, kucuk.asim, kucuk.borc], [4_000_000, 3_950_000, 400_000, 395_000, null, null]);
  const buyuk = alsamMi(v, '2026-12-22', 500_000);
  assert.deepEqual([buyuk.sinirSonra, buyuk.asim], [350_000, 'gun']);
  const cokBuyuk = alsamMi(v, '2026-12-22', 5_000_000);
  assert.deepEqual([cokBuyuk.kalanSonra, cokBuyuk.asim], [-1_000_000, 'donem']);
  // Bugün harcanan, bugünkü hakkı azaltır.
  const harcadi = { ...v, kayitlar: [{ id: 'k', tur: 'gider', tutar: 380_000, kategori: 'market', not: '', tarih: '2026-12-22', olusturma: 1 }] };
  assert.equal(alsamMi(harcadi, '2026-12-22', 50_000).asim, 'gun');
  assert.equal(alsamMi(harcadi, '2026-12-22', 50_000).sinirOnce, 400_000);
});

test('alsam mı: aynı para faizi en yüksek borca gitse ne kazanılır', () => {
  const borclar = [
    { id: 'kredi', ad: 'Kredi', ilk: 500_000, kalan: 500_000, oran: 200, asgari: 100_000 },
    { id: 'kart', ad: 'Kart', ilk: 1_000_000, kalan: 1_000_000, oran: 400, asgari: 200_000 },
  ];
  const v = butce(borclar);
  const once = JSON.stringify(v);
  const a = alsamMi(v, '2026-12-22', 50_000);
  assert.equal(JSON.stringify(v), once, 'hiçbir şey değişmez');
  assert.equal(a.borc.hedef.id, 'kart');
  assert.equal(a.borc.yatan, 50_000);
  assert.equal(a.borc.aylik, 2_000); // 500 TL × %4
  const elle = borcPlani(v.borclar, 0, 'faiz').faiz - borcPlani([v.borclar[0], { ...v.borclar[1], kalan: 950_000 }], 0, 'faiz').faiz;
  assert.equal(a.borc.toplam, elle);
  assert.ok(a.borc.toplam > a.borc.aylik);
  // Borçların hepsinden fazlası: sıradakine de gider, borç hemen biter.
  const hepsi = alsamMi(v, '2026-12-22', 2_000_000);
  assert.equal(hepsi.borc.yatan, 1_500_000);
  assert.equal(hepsi.borc.erken, borcPlani(v.borclar, 0, 'faiz').ay);
  // Faizsiz borç ya da bitmiş borç varsa faiz kısmı çıkmaz.
  assert.equal(alsamMi(butce([{ ...borclar[0], oran: 0 }]), '2026-12-22', 50_000).borc, null);
  assert.equal(alsamMi(butce([{ ...borclar[1], kalan: 0 }]), '2026-12-22', 50_000).borc, null);
});
