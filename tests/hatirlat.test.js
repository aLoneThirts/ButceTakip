import test from 'node:test';
import assert from 'node:assert/strict';
import { limitDurumu, limitYazisi, vadeTarihi, yaklasanBorclar, yaklasanOdemeler, yedekHatirlatmasi, yedekErteleme } from '../js/hatirlat.js';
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

const kart = (ek = {}) => ({ id: 'kart', ad: 'Kredi kartı', tur: 'borc', ilk: 2_000_000, kalan: 1_000_000, oran: 400, asgari: 200_000, gun: 24, ...ek });
const odeme = (tarih, lira, borcId = 'kart') => ({ id: `${tarih}-${lira}`, borcId, tutar: lira * 100, tarih, olusturma: 1 });
// Ödeme yazılınca borcun kalanı da azalır; testler bunu taklit eder.
const borcVeri = (maasGunu, borc, odemeler = []) => veri({
  ayarlar: { gelir: 4_000_000, maasGunu },
  borclar: [{ ...borc, kalan: borc.kalan - odemeler.reduce((t, o) => t + o.tutar, 0) }],
  borcOdemeleri: odemeler,
});
const ozetle = (liste) => liste.map((o) => [o.borc.id, o.tarih, o.kalanGun, o.odenen, o.kalanOdeme]);

test('borcun son ödeme günü yaklaşınca en az ödemesi hatırlatılır', () => {
  assert.deepEqual(ozetle(yaklasanBorclar(borcVeri(1, kart()), '2026-12-21')), [['kart', '2026-12-24', 3, 0, 200_000]]);
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart()), '2026-12-16'), [], '8 gün kala henüz görünmez');
  // Eksik ödeme: kalanı gösterilir. Tamamı ödenince kalkar.
  assert.deepEqual(ozetle(yaklasanBorclar(borcVeri(1, kart(), [odeme('2026-12-10', 500)]), '2026-12-21')), [['kart', '2026-12-24', 3, 50_000, 150_000]]);
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart(), [odeme('2026-12-10', 500), odeme('2026-12-20', 1500)]), '2026-12-21'), []);
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart(), [odeme('2026-12-20', 3000)]), '2026-12-21'), [], 'fazla ödeme');
  // Günü geçmiş ve ödenmemiş.
  assert.deepEqual(ozetle(yaklasanBorclar(borcVeri(1, kart()), '2026-12-27')), [['kart', '2026-12-24', -3, 0, 200_000]]);
});

test('borç hatırlatması gereksiz yere çıkmaz', () => {
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart({ gun: null })), '2026-12-21'), [], 'günü yok');
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart({ kalan: 0 })), '2026-12-21'), [], 'borç bitti');
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart({ tur: 'avans', asgari: 0 })), '2026-12-21'), [], 'avans hesap');
  // Kalan borç en az ödemeden küçükse kalan borç kadar istenir.
  assert.deepEqual(ozetle(yaklasanBorclar(borcVeri(1, kart({ kalan: 80_000 })), '2026-12-21')), [['kart', '2026-12-24', 3, 0, 80_000]]);
  assert.deepEqual(yaklasanBorclar(borcVeri(1, kart({ kalan: 80_000 }), [odeme('2026-12-05', 800)]), '2026-12-21'), [], 'son ödemeyle bitti');
});

test('maaş dönemi ile son ödeme günü farklı aylara düşebilir', () => {
  // Maaş 15'inde, kart ayın 5'inde: 15 Aralık - 14 Ocak dönemi 5 Ocak'ı öder.
  const v = borcVeri(15, kart({ gun: 5 }));
  assert.deepEqual(yaklasanBorclar(v, '2026-12-21'), [], '15 gün var');
  assert.deepEqual(ozetle(yaklasanBorclar(v, '2026-12-29')), [['kart', '2027-01-05', 7, 0, 200_000]]);
  assert.deepEqual(ozetle(yaklasanBorclar(v, '2027-01-08')), [['kart', '2027-01-05', -3, 0, 200_000]]);
  // Bu dönemde (maaştan sonra) yapılan ödeme sayılır, önceki dönemin ödemesi sayılmaz.
  assert.deepEqual(yaklasanBorclar(borcVeri(15, kart({ gun: 5 }), [odeme('2026-12-16', 2000)]), '2027-01-03'), []);
  assert.equal(yaklasanBorclar(borcVeri(15, kart({ gun: 5 }), [odeme('2026-12-10', 2000)]), '2027-01-03')[0].kalanOdeme, 200_000);
  // Yeni dönemde sıradaki ay beklenir.
  assert.deepEqual(yaklasanBorclar(v, '2027-01-16'), []);
  assert.deepEqual(ozetle(yaklasanBorclar(v, '2027-02-01')), [['kart', '2027-02-05', 4, 0, 200_000]]);
  // Yıl dönümü: maaş 20'sinde, kart 2'sinde.
  assert.deepEqual(ozetle(yaklasanBorclar(borcVeri(20, kart({ gun: 2 })), '2026-12-28')), [['kart', '2027-01-02', 5, 0, 200_000]]);
});

test('kısa aylarda son ödeme günü ayın son gününe iner', () => {
  assert.equal(yaklasanBorclar(borcVeri(1, kart({ gun: 31 })), '2027-02-25')[0].tarih, '2027-02-28');
  assert.equal(yaklasanBorclar(borcVeri(1, kart({ gun: 30 })), '2027-02-25')[0].tarih, '2027-02-28');
  assert.equal(yaklasanBorclar(borcVeri(1, kart({ gun: 31 })), '2026-11-28')[0].tarih, '2026-11-30');
  assert.equal(yaklasanBorclar(borcVeri(1, kart({ gun: 29 })), '2028-02-25')[0].tarih, '2028-02-29', 'artık yıl');
});
