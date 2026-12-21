import test from 'node:test';
import assert from 'node:assert/strict';
import { limitDurumu, limitYazisi, vadeTarihi, yaklasanOdemeler, yedekHatirlatmasi, yedekErteleme } from '../js/hatirlat.js';
import { donemBul, gunEkle } from '../js/hesap.js';
import { bosVeri } from '../js/depo.js';

const veri = (ek) => ({ ...bosVeri(), ayarlar: { gelir: 4_000_000, maasGunu: 1 }, ...ek });
const gider = (tarih, lira, kategori = 'yemek') => ({
  id: tarih, tur: 'gider', tutar: lira * 100, kategori, not: '', tarih, olusturma: new Date(`${tarih}T12:00:00`).getTime(),
});

test('limit yalnızca bu dönemi sayar, yüzde 80 dolunca uyarır', () => {
  const durum = (lira) => limitDurumu(veri({ limitler: { yemek: 100_000 }, kayitlar: [gider('2026-12-05', lira), gider('2026-11-05', 900), gider('2026-12-05', 900, 'market')] }), '2026-12-21');
  assert.equal(durum(790).length, 1);
  assert.equal(durum(790)[0].uyar, false);
  assert.equal(durum(800)[0].uyar, true);
  assert.equal(limitYazisi(durum(800)[0]), 'Yemek limitine ₺200 kaldı.');
  assert.equal(limitYazisi(durum(1000)[0]), 'Yemek limitin doldu.');
  assert.equal(limitYazisi(durum(1050)[0]), 'Yemek limitini ₺50 aştın.');
});

test('ödeme günü dönemin içindeki doğru aya düşer', () => {
  const donem = donemBul('2026-12-21', 15); // 15 Aralık - 14 Ocak
  assert.equal(vadeTarihi(20, donem), '2026-12-20');
  assert.equal(vadeTarihi(5, donem), '2027-01-05');
  assert.equal(vadeTarihi(31, donemBul('2027-02-10', 1)), '2027-02-28');
});

test('her maaş günü ve ödeme gününde tarih dönemin içinde kalır', () => {
  for (let maas = 1; maas <= 31; maas++) {
    let donem = donemBul('2026-12-15', maas);
    for (let i = 0; i < 14; i++) {
      for (let gun = 1; gun <= 31; gun++) {
        const t = vadeTarihi(gun, donem);
        assert.ok(t >= donem.bas && t <= donem.bit, `maaş ${maas}, gün ${gun}: ${t}`);
      }
      donem = donemBul(gunEkle(donem.bit, 1), maas);
    }
  }
});

test('ödemeler 7 gün kala görünür, ödenince kaybolur, yeni dönemde geri gelir', () => {
  const s = (id, gun, odenen = null) => ({ id, ad: id, tutar: 100, gun, odenen });
  const v = veri({ sabitler: [s('uzak', 29), s('yakın', 28), s('geçti', 10), s('ödendi', 22, '2026-12-20'), s('günsüz', null)] });
  assert.deepEqual(yaklasanOdemeler(v, '2026-12-21').map((o) => [o.sabit.id, o.kalanGun]), [['geçti', -11], ['yakın', 7]]);
  assert.ok(yaklasanOdemeler(v, '2027-01-20').some((o) => o.sabit.id === 'ödendi'));
});

test('yedek hatırlatması zamanında çıkar ve ertelenebilir', () => {
  const kayitlar = [gider('2026-12-10', 5)];
  assert.equal(yedekHatirlatmasi(veri(), '2026-12-21'), null);
  assert.equal(yedekHatirlatmasi(veri({ kayitlar }), '2026-12-12'), null);
  assert.match(yedekHatirlatmasi(veri({ kayitlar }), '2026-12-13'), /hiç yedek/);
  const alindi = { tarih: '2026-12-13', ertele: null };
  assert.equal(yedekHatirlatmasi(veri({ kayitlar, yedek: alindi }), '2026-12-26'), null);
  assert.match(yedekHatirlatmasi(veri({ kayitlar, yedek: alindi }), '2026-12-27'), /14 gün/);
  const ertelendi = { tarih: null, ertele: yedekErteleme('2026-12-21') };
  assert.equal(yedekHatirlatmasi(veri({ kayitlar, yedek: ertelendi }), '2026-12-23'), null);
  assert.ok(yedekHatirlatmasi(veri({ kayitlar, yedek: ertelendi }), '2026-12-24'));
});
