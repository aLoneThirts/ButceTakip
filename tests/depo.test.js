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
  baslangic: { tarih: '2026-12-21', zaman: 1, tutar: 50_000 },
  sabitler: [{ id: 's1', ad: 'Kira', tutar: 900_000 }],
  kayitlar: [{ id: 'k1', tur: 'gider', tutar: 1999, kategori: 'market', not: 'süt', tarih: '2026-12-21', olusturma: 2 }],
  borclar: [{ id: 'b1', ad: 'Kart', ilk: 100, kalan: 50, oran: 425, asgari: 10 }],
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

test('ilk sürümün şifresiz kaydı yeni biçime çevrilir', () => {
  const { borclar, borcEk, borcYontemi, ...eski } = ornek();
  const depo = sahteDepo();
  depo.setItem('butce-takip', JSON.stringify({ ...eski, surum: 1 }));
  assert.deepEqual(acikVeriOku(depo).deger, { ...ornek(), borclar: [] });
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
    null, {}, [], { surum: 3 }, bosVeri(),
    boz((x) => { x.ayarlar.maasGunu = 32; }),
    boz((x) => { x.ayarlar.gelir = '4000'; }),
    boz((x) => { x.kayitlar[0].tutar = 1.5; }),
    boz((x) => { x.kayitlar[0].kategori = 'yok'; }),
    boz((x) => { x.kayitlar[0].tarih = '2026-02-30'; }),
    boz((x) => { x.borclar[0].oran = 10_001; }),
    boz((x) => { x.borclar[0].kalan = -1; }),
    boz((x) => { x.borcYontemi = 'x'; }),
  ]) assert.throws(() => yedekOku(JSON.stringify(v)), JSON.stringify(v));
  assert.throws(() => yedekOku('merhaba'));
});
