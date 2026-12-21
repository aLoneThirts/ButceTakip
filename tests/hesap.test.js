import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tutarOku, tutarYaz, tutarKutuya, donemBul, durumHesapla, kategoriOzeti, gunFarki, gunEkle, tarihGecerli,
  temizTavan, gunlukSeri, sonDonemler, haftaGunleri, avansFaizi, enAzOdeme,
} from '../js/hesap.js';

const gider = (tarih, lira, ek = {}) => ({
  id: tarih + lira, tur: 'gider', tutar: lira * 100, kategori: 'market', not: '', tarih, olusturma: 1000, ...ek,
});
const veri = (ek = {}) => ({
  surum: 1, ayarlar: { gelir: 4_000_000, maasGunu: 1 }, baslangic: null,
  sabitler: [{ id: 'k', ad: 'Kira', tutar: 900_000 }], kayitlar: [], borclar: [], borcOdemeleri: [], borcEk: 0, borcYontemi: 'faiz', ...ek,
});

test('tutar yazımları doğru okunur', () => {
  const beklenen = {
    '150': 15000, '12,5': 1250, '12,50': 1250, '12.5': 1250, '12.50': 1250, '1.234': 123400,
    '1.234,56': 123456, '1234,56': 123456, '₺ 1.000.000': 100000000, '0,29': 29, '19,99': 1999,
  };
  for (const [metin, kurus] of Object.entries(beklenen)) assert.equal(tutarOku(metin), kurus, metin);
});

test('anlaşılmayan tutarlar reddedilir', () => {
  for (const m of ['', 'abc', '-5', '1,2,3', '12,345', '1.23.4', '1.2345', ',5', '9999999999', null, undefined]) {
    assert.equal(tutarOku(m), null, String(m));
  }
});

test('tutar yazılır ve kutuya geri okunur', () => {
  assert.equal(tutarYaz(123450), '₺1.234,50');
  assert.equal(tutarYaz(100000), '₺1.000');
  assert.equal(tutarYaz(-5000), '−₺50');
  for (const k of [1, 29, 1999, 100, 123456789]) assert.equal(tutarOku(tutarKutuya(k)), k);
});

test('dönem maaş gününe göre bulunur', () => {
  assert.deepEqual(donemBul('2026-12-21', 1), { bas: '2026-12-01', bit: '2026-12-31' });
  assert.deepEqual(donemBul('2026-12-21', 15), { bas: '2026-12-15', bit: '2027-01-14' });
  assert.deepEqual(donemBul('2027-01-10', 15), { bas: '2026-12-15', bit: '2027-01-14' });
  assert.deepEqual(donemBul('2026-12-15', 15), { bas: '2026-12-15', bit: '2027-01-14' });
});

test('kısa aylarda maaş günü ayın sonuna çekilir', () => {
  assert.deepEqual(donemBul('2027-02-27', 31), { bas: '2027-01-31', bit: '2027-02-27' });
  assert.deepEqual(donemBul('2027-02-28', 31), { bas: '2027-02-28', bit: '2027-03-30' });
  assert.deepEqual(donemBul('2028-02-29', 30), { bas: '2028-02-29', bit: '2028-03-29' });
});

test('dönemler her maaş gününde boşluksuz ve çakışmasız ilerler', () => {
  for (let gun = 1; gun <= 31; gun++) {
    let d = donemBul('2026-01-15', gun);
    for (let i = 0; i < 30; i++) {
      const sonraki = donemBul(gunEkle(d.bit, 1), gun);
      assert.equal(sonraki.bas, gunEkle(d.bit, 1), `maaş günü ${gun}`);
      assert.deepEqual(donemBul(d.bas, gun), d);
      assert.deepEqual(donemBul(d.bit, gun), d);
      d = sonraki;
    }
  }
});

test('gün farkı yaz saati geçişlerinden etkilenmez', () => {
  assert.equal(gunFarki('2026-03-28', '2026-03-30'), 2);
  assert.equal(gunFarki('2026-10-24', '2026-10-26'), 2);
});

test('olmayan tarihler reddedilir', () => {
  assert.equal(tarihGecerli('2026-02-29'), false);
  assert.equal(tarihGecerli('2028-02-29'), true);
  assert.equal(tarihGecerli('2026-13-01'), false);
  assert.equal(tarihGecerli('dün'), false);
});

test('tam dönemde gelirden sabit giderler düşülür ve güne bölünür', () => {
  const d = durumHesapla(veri(), '2026-12-01');
  assert.equal(d.kalan, 3_100_000);
  assert.equal(d.kalanGun, 31);
  assert.equal(d.bugunKalan, 100_000);
});

test('bugünkü harcama bugünün hakkından düşer, günlük sınırı değiştirmez', () => {
  const d = durumHesapla(veri({ kayitlar: [gider('2026-12-01', 300)] }), '2026-12-01');
  assert.equal(d.gunlukSinir, 100_000);
  assert.equal(d.bugunKalan, 70_000);
});

test('sınır aşılınca kalan günler için yeni sınır çıkar', () => {
  const d = durumHesapla(veri({ kayitlar: [gider('2026-12-01', 4000)] }), '2026-12-01');
  assert.equal(d.bugunKalan, -300_000);
  assert.equal(d.kalan, 2_700_000);
  assert.equal(d.yarinSinir, 90_000);
});

test('dönemin son gününde kalan paranın tamamı bugünündür', () => {
  const d = durumHesapla(veri({ kayitlar: [gider('2026-12-10', 30000)] }), '2026-12-31');
  assert.equal(d.kalanGun, 1);
  assert.equal(d.bugunKalan, 100_000);
  assert.equal(d.yarinSinir, null);
});

test('dönem ortasında başlanınca maaş değil eldeki para esas alınır', () => {
  const v = veri({
    baslangic: { tarih: '2026-12-21', zaman: 5000, tutar: 1_100_000 },
    kayitlar: [
      gider('2026-12-10', 500, { olusturma: 6000 }), // başlangıçtan önceki tarih
      gider('2026-12-21', 200, { olusturma: 4000 }), // eldeki para girilmeden önce
      gider('2026-12-21', 100, { olusturma: 6000 }),
    ],
  });
  const d = durumHesapla(v, '2026-12-21');
  assert.equal(d.kalan, 1_090_000);
  assert.equal(d.gunlukSinir, 100_000);
  assert.equal(d.bugunKalan, 90_000);
  // Sonraki dönemde normal hesaba döner.
  assert.equal(durumHesapla(v, '2027-01-01').kalan, 3_100_000);
});

test('ek gelir kalan parayı artırır, başka dönemin kaydı etkilemez', () => {
  const v = veri({ kayitlar: [
    gider('2026-12-05', 310, { tur: 'gelir', kategori: null }),
    gider('2026-11-30', 999),
  ] });
  assert.equal(durumHesapla(v, '2026-12-05').kalan, 3_131_000);
});

test('kategori özeti sıralı ve toplamı tutarlıdır', () => {
  const kayitlar = [
    gider('2026-12-02', 50), gider('2026-12-03', 200, { kategori: 'yemek' }),
    gider('2026-12-04', 70), gider('2026-11-04', 900),
    gider('2026-12-04', 1000, { tur: 'gelir', kategori: null }),
  ];
  const o = kategoriOzeti(kayitlar, donemBul('2026-12-21', 1));
  assert.equal(o.toplam, 32_000);
  assert.deepEqual(o.satirlar.map((s) => [s.kategori.id, s.tutar]), [['yemek', 20_000], ['market', 12_000]]);
});

test('borç ödemesi harcanabilir paradan düşer', () => {
  const borclar = [{ id: 'b', ad: 'Kart', ilk: 2_000_000, kalan: 2_000_000, oran: 400, asgari: 400_000 }];
  assert.equal(durumHesapla(veri({ borclar, borcEk: 100_000 }), '2026-12-01').kalan, 2_600_000);
  // Kalan borç az ise ondan fazlası düşülmez.
  assert.equal(durumHesapla(veri({ borclar: [{ ...borclar[0], kalan: 50_000 }], borcEk: 100_000 }), '2026-12-01').kalan, 3_050_000);
});

test('grafik ekseni değeri her zaman kapsar ve boş yer bırakmaz', () => {
  for (const k of [0, 1, 99, 100, 101, 18_550, 125_000, 999_999, 1_000_000, 123_456_789]) {
    const t = temizTavan(k);
    assert.ok(t >= k && (k <= 100 || t <= k * 2), `${k} -> ${t}`);
  }
});

test('günlük seri dönem başından bugüne gider ve boş günleri sıfır gösterir', () => {
  const kayitlar = [gider('2026-12-01', 10), gider('2026-12-03', 20), gider('2026-12-03', 5), gider('2026-11-30', 99)];
  const s = gunlukSeri(kayitlar, donemBul('2026-12-04', 1), '2026-12-04');
  assert.deepEqual(s.map((g) => g.tutar), [1000, 0, 2500, 0]);
});

test('son dönemler eskiden yeniye sıralanır', () => {
  const s = sonDonemler([gider('2026-12-02', 10), gider('2026-10-31', 30)], 1, '2026-12-21', 3);
  assert.deepEqual(s.map((d) => [d.donem.bas, d.tutar]), [['2026-10-01', 3000], ['2026-11-01', 0], ['2026-12-01', 1000]]);
});

test('hafta günü ortalaması geçen gün sayısına bölünür', () => {
  // 7 Aralık 2026 pazartesi; 21'ine kadar üç pazartesi, iki salı var.
  const g = haftaGunleri([gider('2026-12-07', 300), gider('2026-12-15', 100)], '2026-12-21');
  assert.equal(g[0], 10_000);
  assert.equal(g[1], 5_000);
  assert.deepEqual(g.slice(2), [0, 0, 0, 0, 0]);
});

test('ilk dönemde eklenen borcun ödemesi eldeki paradan düşer', () => {
  const borclar = [{ id: 'b', ad: 'Kart', ilk: 2_000_000, kalan: 2_000_000, oran: 400, asgari: 400_000 }];
  const baslangic = (borcDahil) => ({ tarih: '2026-12-21', zaman: 5000, tutar: 1_100_000, borcDahil });
  assert.equal(durumHesapla(veri({ baslangic: baslangic(false) }), '2026-12-21').kalan, 1_100_000);
  assert.equal(durumHesapla(veri({ baslangic: baslangic(false), borclar }), '2026-12-21').kalan, 700_000);
  assert.equal(durumHesapla(veri({ baslangic: baslangic(true), borclar }), '2026-12-21').kalan, 1_100_000);
});

test('planlanan borç ödemesi yazılınca sınır değişmez, fazlası düşer', () => {
  const borc = (kalan) => [{ id: 'b', ad: 'Kart', ilk: 2_000_000, kalan, oran: 400, asgari: 400_000 }];
  const odeme = (tutar, olusturma = 9000) => [{ id: 'o', borcId: 'b', tutar, tarih: '2026-12-21', olusturma }];
  const kalan = (ek) => durumHesapla(veri(ek), '2026-12-21').kalan;
  const once = kalan({ borclar: borc(2_000_000) });
  assert.equal(kalan({ borclar: borc(1_600_000), borcOdemeleri: odeme(400_000) }), once);
  assert.equal(kalan({ borclar: borc(1_500_000), borcOdemeleri: odeme(500_000) }), once - 100_000);
  // Borç tamamen kapanınca da para geri gelmiş gibi görünmez.
  assert.equal(kalan({ borclar: borc(0), borcOdemeleri: odeme(300_000) }), kalan({ borclar: borc(300_000) }));
  // Eldeki para ödemeden sonra yazıldıysa o ödeme ikinci kez düşülmez.
  const baslangic = { tarih: '2026-12-21', zaman: 5000, tutar: 1_000_000, borcDahil: false };
  assert.equal(kalan({ baslangic, borclar: borc(1_600_000), borcOdemeleri: odeme(400_000, 4000) }), 1_000_000);
  assert.equal(kalan({ baslangic, borclar: borc(1_600_000), borcOdemeleri: odeme(400_000) }), 600_000);
  assert.equal(kalan({ baslangic: { ...baslangic, borcDahil: true }, borclar: borc(1_600_000), borcOdemeleri: odeme(400_000) }), 1_000_000);
  assert.equal(kalan({ baslangic: { ...baslangic, borcDahil: true }, borclar: borc(1_500_000), borcOdemeleri: odeme(500_000) }), 900_000);
});

test('avans hesap faizi bankanın yayımladığı örneklerle aynıdır', () => {
  // Garanti BBVA, aylık %4,08, KKDF ve BSMV dahil
  for (const [lira, gun, faiz] of [[100, 1, 18], [200, 7, 248], [500, 7, 619], [1000, 7, 1238], [2000, 14, 4950], [5000, 7, 6188]]) {
    assert.equal(avansFaizi(lira * 100, 408, gun), faiz, `${lira} TL ${gun} gün`);
  }
});

test('avans hesabın en az ödemesi faizidir, seçilen ödeme daha büyükse odur', () => {
  const avans = (asgari, kalan = 1_000_000) => ({ id: 'a', ad: 'Avans', tur: 'avans', ilk: 1_000_000, kalan, oran: 408, asgari });
  assert.equal(enAzOdeme(avans(0)), 53_040);
  assert.equal(enAzOdeme(avans(200_000)), 200_000);
  assert.equal(enAzOdeme(avans(200_000, 50_000)), 50_000);
  assert.equal(durumHesapla(veri({ borclar: [avans(0)] }), '2026-12-01').kalan, durumHesapla(veri(), '2026-12-01').kalan - 53_040);
});

test('bir borca fazla ödemek diğerinin bekleyen ödemesini serbest bırakmaz', () => {
  const b = (id, kalan, asgari) => ({ id, ad: id, ilk: 1_000_000, kalan, oran: 400, asgari });
  const o = (borcId, tutar, olusturma = 9000) => ({ id: borcId + tutar, borcId, tutar, tarih: '2026-12-21', olusturma });
  const hesapla = (ek) => durumHesapla(veri(ek), '2026-12-21');
  const once = hesapla({ borclar: [b('A', 1_000_000, 40_000), b('B', 1_000_000, 50_000)] });
  const fazla = hesapla({ borclar: [b('A', 910_000, 40_000), b('B', 1_000_000, 50_000)], borcOdemeleri: [o('A', 90_000)] });
  assert.equal(fazla.kalan, once.kalan - 50_000);
  assert.equal(fazla.borc.bekleyen, 50_000);
  const ikisi = hesapla({ borclar: [b('A', 910_000, 40_000), b('B', 950_000, 50_000)], borcOdemeleri: [o('A', 90_000), o('B', 50_000)] });
  assert.equal(ikisi.kalan, fazla.kalan); // B'nin ödemesi yazılınca sınır artık oynamaz
  assert.equal(ikisi.borc.bekleyen, 0);
  // Fazlası önce planlanan ek ödemeden sayılır.
  const ekli = { borcEk: 60_000, borclar: [b('A', 910_000, 40_000), b('B', 1_000_000, 50_000)], borcOdemeleri: [o('A', 90_000)] };
  assert.equal(hesapla(ekli).kalan, once.kalan - 60_000);
  assert.equal(hesapla(ekli).borc.bekleyen, 60_000); // B'nin 500'ü + ekten kalan 100
  // Silinen borcun ödemesi de elden çıkmış paradır.
  assert.equal(hesapla({ borclar: [b('B', 1_000_000, 50_000)], borcOdemeleri: [o('A', 40_000)] }).kalan, once.kalan);
});
