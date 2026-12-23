import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KASA, acikVeriOku, bosVeri, dogrula, kasaDegistir, kasaOku, kasaYaz, oncekiVar, oncekineDon, yedekOku,
} from '../js/depo.js';
import { kasaAc, kasaDogrula, kasaKapat, oturumOlustur } from '../js/kasa.js';

const sahteDepo = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const ornek = () => ({
  ...bosVeri(),
  ayarlar: { gelir: 4_000_000, maasGunu: 15 },
  baslangic: { tarih: '2026-12-21', zaman: 1, tutar: 50_000, borcDahil: true },
  sabitler: [{ id: 's1', ad: 'Kira', tutar: 900_000, gun: 5, odenen: '2026-12-05' }],
  kayitlar: [{ id: 'k1', tur: 'gider', tutar: 1999, kategori: 'market', not: 'süt', tarih: '2026-12-21', olusturma: 2 }],
  borclar: [{ id: 'b1', ad: 'Kart', tur: 'borc', ilk: 100, kalan: 50, oran: 425, asgari: 10, gun: 24 }],
  limitler: { yemek: 300_000 },
  hizli: [{ id: 'h1', ad: 'Otobüs', tutar: 3000, kategori: 'ulasim' }],
  yedek: { tarih: '2026-12-20', ertele: null },
  borcOdemeleri: [{ id: 'o1', borcId: 'b1', tutar: 50, tarih: '2026-12-21', olusturma: 3 }],
  ai: { anahtar: 'deneme-anahtari' },
});

test('şifreli kasa doğru şifreyle açılır, yanlış şifreyle açılmaz', async () => {
  const depo = sahteDepo();
  kasaYaz(await kasaKapat(ornek(), await oturumOlustur('Deneme', 'çok gizli ş')), depo);
  const { deger } = kasaOku(depo);
  const acilan = await kasaAc(deger, 'çok gizli ş');
  assert.deepEqual(dogrula(acilan.veri), ornek());
  await assert.rejects(kasaAc(deger, 'çok gizli s'));
  // Açılan oturumla yeniden kaydedilen kasa da aynı şifreyle açılır.
  assert.deepEqual((await kasaAc(await kasaKapat(ornek(), acilan.oturum), 'çok gizli ş')).veri, ornek());
});

test('saklanan metinde bütçe bilgisi okunmaz ve her kayıt farklı şifrelenir', async () => {
  const oturum = await oturumOlustur('Deneme', 'parola1');
  const [a, b] = [await kasaKapat(ornek(), oturum), await kasaKapat(ornek(), oturum)];
  assert.doesNotMatch(JSON.stringify(a), /Kira|gelir|market|parola1/);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.veri, b.veri);
});

test('kurcalanmış kasa reddedilir', async () => {
  const kasa = await kasaKapat(ornek(), await oturumOlustur('D', 'parola1'));
  const ilk = kasa.veri[0] === 'A' ? 'B' : 'A';
  await assert.rejects(kasaAc({ ...kasa, veri: ilk + kasa.veri.slice(1) }, 'parola1'));
  for (const k of [null, {}, { ...kasa, tekrar: 1 }, { ...kasa, tekrar: 1e9 }, { ...kasa, iv: '<x>' }]) assert.throws(() => kasaDogrula(k));
});

// Önceki sürümlerin gerçekten yazdığı biçimler; telefondaki kayıtlar bunlardan çevrilir.
const SURUM_1 = {
  surum: 1, ayarlar: { gelir: 4_000_000, maasGunu: 15 }, baslangic: { tarih: '2026-12-21', zaman: 1, tutar: 50_000 },
  sabitler: [{ id: 's1', ad: 'Kira', tutar: 900_000 }],
  kayitlar: [{ id: 'k1', tur: 'gider', tutar: 1999, kategori: 'market', not: 'süt', tarih: '2026-12-21', olusturma: 2 }],
};
const eskiBorclar = () => ornek().borclar.map(({ tur, gun, ...b }) => b); // 1-5. sürümlerde tür ve gün yoktu
const SURUM_2 = { ...SURUM_1, surum: 2, borclar: eskiBorclar(), borcEk: 5000, borcYontemi: 'kucuk' };
const gunsuz = () => ornek().borclar.map((b) => ({ ...b, gun: null }));

test('eski sürümlerin kayıtları eksiksiz yeni biçime çevrilir', () => {
  const depo = sahteDepo();
  depo.setItem('butce-takip', JSON.stringify(SURUM_1));
  const ortak = { ...bosVeri(), ...SURUM_1, surum: 7, baslangic: { ...SURUM_1.baslangic, borcDahil: false }, sabitler: [{ id: 's1', ad: 'Kira', tutar: 900_000, gun: null, odenen: null }] };
  assert.deepEqual(acikVeriOku(depo).deger, ortak);
  assert.deepEqual(dogrula(SURUM_2), { ...ortak, borclar: gunsuz(), borcEk: 5000, borcYontemi: 'kucuk' });
  const { borcOdemeleri, ai, ...surum3 } = { ...ornek(), borclar: eskiBorclar() };
  const { borcDahil, ...eskiBaslangic } = surum3.baslangic;
  assert.deepEqual(dogrula({ ...surum3, surum: 3, baslangic: eskiBaslangic }), { ...ornek(), borclar: gunsuz(), baslangic: { ...eskiBaslangic, borcDahil: false }, borcOdemeleri: [], ai: null });
  assert.deepEqual(dogrula({ ...ornek(), surum: 4, borclar: eskiBorclar() }), { ...ornek(), borclar: gunsuz(), ai: null });
  assert.deepEqual(dogrula({ ...ornek(), surum: 5, borclar: eskiBorclar() }), { ...ornek(), borclar: gunsuz() });
  const { gun, ...surum6Borc } = ornek().borclar[0];
  assert.deepEqual(dogrula({ ...ornek(), surum: 6, borclar: [surum6Borc] }), { ...ornek(), borclar: gunsuz() });
  assert.deepEqual(dogrula({ ...ornek(), surum: 6, borclar: [{ ...surum6Borc, gun: 24 }] }), { ...ornek(), borclar: gunsuz() }, '6. sürümde gün alanı olamaz');
  assert.deepEqual(dogrula(ornek()), ornek());
});

test('bozuk kayıt silinmez, kenara alınır', () => {
  const depo = sahteDepo();
  depo.setItem(KASA, '{yarım');
  assert.deepEqual(kasaOku(depo), { deger: null, bozuk: true });
  assert.ok([...depo.m].some(([k, v]) => k.startsWith(`${KASA}-bozuk-`) && v === '{yarım'));
});

test('yedek yüklenince önceki kasaya dönülebilir', () => {
  const depo = sahteDepo();
  depo.setItem(KASA, '"ilk"');
  kasaDegistir('ikinci', depo);
  kasaDegistir('üçüncü', depo); // şifresi doğrulanmamış yedek, asıl kasanın yerine geçmez
  assert.equal(oncekiVar(depo), true);
  oncekineDon(depo);
  assert.equal(depo.getItem(KASA), '"ilk"');
  assert.equal(oncekiVar(depo), false);
});

test('yedek dosyaları okunur, geçersizler reddedilir', async () => {
  const kasa = await kasaKapat(ornek(), await oturumOlustur('D', 'parola1'));
  assert.deepEqual(yedekOku(JSON.stringify(kasa)), { kasa });
  assert.deepEqual(yedekOku(JSON.stringify(ornek())), { veri: ornek() });
  const boz = (f) => { const v = ornek(); f(v); return v; };
  for (const v of [
    null, {}, [], { surum: 7 }, { surum: 8 }, bosVeri(),
    boz((x) => { x.ayarlar.maasGunu = 32; }),
    boz((x) => { x.ayarlar.gelir = '4000'; }),
    boz((x) => { x.kayitlar[0].tutar = 1.5; }),
    boz((x) => { x.kayitlar[0].kategori = 'yok'; }),
    boz((x) => { x.kayitlar[0].tarih = '2026-02-30'; }),
    boz((x) => { x.borclar[0].oran = 10_001; }),
    boz((x) => { x.borclar[0].kalan = -1; }),
    boz((x) => { x.borcYontemi = 'x'; }),
    boz((x) => { x.limitler.yok = 5; }),
    boz((x) => { x.limitler.yemek = 0; }),
    boz((x) => { x.hizli[0].kategori = 'yok'; }),
    boz((x) => { x.sabitler[0].gun = 32; }),
    boz((x) => { x.sabitler[0].odenen = 'dün'; }),
    boz((x) => { delete x.yedek; }),
    boz((x) => { x.ai = {}; }),
    boz((x) => { x.borclar[0].tur = 'baska'; }),
    boz((x) => { x.borcOdemeleri[0].tutar = 0; }),
    boz((x) => { x.borclar[0].gun = 0; }),
    boz((x) => { x.borclar[0].gun = 32; }),
    boz((x) => { delete x.borclar[0].gun; }),
    boz((x) => { delete x.baslangic.borcDahil; }),
  ]) assert.throws(() => yedekOku(JSON.stringify(v)), JSON.stringify(v));
  assert.throws(() => yedekOku('merhaba'));
});
