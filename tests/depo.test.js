import test from 'node:test';
import assert from 'node:assert/strict';
import { bosVeri, dogrula, kaydet, yedekOku, yedekYap, yukle } from '../js/depo.js';

const sahteDepo = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const ornek = () => ({
  ...bosVeri(),
  ayarlar: { gelir: 4_000_000, maasGunu: 15 },
  baslangic: { tarih: '2026-12-21', zaman: 1, tutar: 50_000 },
  sabitler: [{ id: 's1', ad: 'Kira', tutar: 900_000 }],
  kayitlar: [{ id: 'k1', tur: 'gider', tutar: 1999, kategori: 'market', not: 'süt', tarih: '2026-12-21', olusturma: 2 }],
});

test('kaydedilen veri aynen geri okunur', () => {
  const depo = sahteDepo();
  kaydet(ornek(), depo);
  assert.deepEqual(yukle(depo), { veri: ornek(), bozuk: false });
});

test('ilk açılışta boş veri döner', () => {
  assert.deepEqual(yukle(sahteDepo()), { veri: bosVeri(), bozuk: false });
});

test('bozuk veri silinmez, kenara alınır', () => {
  const depo = sahteDepo();
  depo.setItem('butce-takip', '{yarım');
  assert.equal(yukle(depo).bozuk, true);
  assert.ok([...depo.m].some(([k, v]) => k.startsWith('butce-takip-bozuk-') && v === '{yarım'));
});

test('yedek geri yüklenebilir', () => {
  assert.deepEqual(yedekOku(yedekYap(ornek())), ornek());
});

test('geçersiz yedekler reddedilir', () => {
  const boz = (f) => { const v = ornek(); f(v); return v; };
  for (const v of [
    null, {}, [], { surum: 2 },
    boz((x) => { x.ayarlar.maasGunu = 32; }),
    boz((x) => { x.ayarlar.gelir = '4000'; }),
    boz((x) => { x.kayitlar[0].tutar = 1.5; }),
    boz((x) => { x.kayitlar[0].tutar = -5; }),
    boz((x) => { x.kayitlar[0].kategori = 'yok'; }),
    boz((x) => { x.kayitlar[0].tarih = '2026-02-30'; }),
    boz((x) => { x.kayitlar = {}; }),
  ]) assert.throws(() => dogrula(v));
  assert.throws(() => yedekOku('merhaba'));
});
