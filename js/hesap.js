// Bütçe hesapları. Ekrana dokunmaz, bu yüzden tek başına test edilebilir.
// Bütün tutarlar kuruş cinsinden tam sayıdır; böylece ondalık yuvarlama hatası olmaz.
// Tarihler yerel saate göre 'YYYY-AA-GG' metnidir.

export const KATEGORILER = [
  { id: 'market', ad: 'Market', simge: '🛒' },
  { id: 'yemek', ad: 'Yemek', simge: '🍽️' },
  { id: 'ulasim', ad: 'Ulaşım', simge: '🚌' },
  { id: 'saglik', ad: 'Sağlık', simge: '💊' },
  { id: 'giyim', ad: 'Giyim', simge: '👕' },
  { id: 'eglence', ad: 'Eğlence', simge: '🎬' },
  { id: 'ev', ad: 'Ev', simge: '🏠' },
  { id: 'diger', ad: 'Diğer', simge: '📦' },
];

export const EN_BUYUK_TUTAR = 99_999_999_999; // 999.999.999,99 TL

/** "1.234,50", "1234,5", "1234.50" gibi yazımları kuruşa çevirir; anlaşılmazsa null. */
export function tutarOku(metin) {
  const s = String(metin ?? '').replace(/[\s₺]/g, '');
  let sade;
  if (/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(s)) sade = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) sade = s.replace(/\./g, '');
  else if (/^\d+(\.\d{1,2})?$/.test(s)) sade = s;
  else return null;
  const [lira, kurus = ''] = sade.split('.');
  const toplam = Number(lira) * 100 + Number(kurus.padEnd(2, '0'));
  return toplam <= EN_BUYUK_TUTAR ? toplam : null;
}

const tl = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tlTam = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });

/** Kuruşu "₺1.234,50" biçiminde yazar; kuruş yoksa "₺1.234". */
export function tutarYaz(kurus) {
  const mutlak = Math.abs(kurus);
  const sayi = mutlak % 100 === 0 ? tlTam.format(mutlak / 100) : tl.format(mutlak / 100);
  return `${kurus < 0 ? '−' : ''}₺${sayi}`;
}

/** Kuruşu giriş kutusuna uygun yazar: "1234,50". */
export function tutarKutuya(kurus) {
  return kurus % 100 === 0 ? String(kurus / 100) : (kurus / 100).toFixed(2).replace('.', ',');
}

const iki = (n) => String(n).padStart(2, '0');
const tarihYap = (yil, ay, gun) => `${yil}-${iki(ay)}-${iki(gun)}`;
const parcala = (tarih) => tarih.split('-').map(Number);
const aydakiGun = (yil, ay) => new Date(Date.UTC(yil, ay, 0)).getUTCDate();

export const yerelTarih = (d = new Date()) => tarihYap(d.getFullYear(), d.getMonth() + 1, d.getDate());

export function tarihGecerli(tarih) {
  if (typeof tarih !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) return false;
  const [y, a, g] = parcala(tarih);
  return a >= 1 && a <= 12 && g >= 1 && g <= aydakiGun(y, a);
}

export function gunEkle(tarih, gun) {
  const [y, a, g] = parcala(tarih);
  const d = new Date(Date.UTC(y, a - 1, g + gun));
  return tarihYap(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function gunFarki(once, sonra) {
  const [y1, a1, g1] = parcala(once);
  const [y2, a2, g2] = parcala(sonra);
  return Math.round((Date.UTC(y2, a2 - 1, g2) - Date.UTC(y1, a1 - 1, g1)) / 86_400_000);
}

// Ay kısaysa maaş günü ayın son gününe çekilir (31 -> 28 Şubat).
function maasTarihi(yil, ay, maasGunu) {
  if (ay < 1) return maasTarihi(yil - 1, ay + 12, maasGunu);
  if (ay > 12) return maasTarihi(yil + 1, ay - 12, maasGunu);
  return tarihYap(yil, ay, Math.min(maasGunu, aydakiGun(yil, ay)));
}

/** Verilen tarihin içinde olduğu dönem: maaş gününden bir sonraki maaş gününün öncesine kadar. */
export function donemBul(tarih, maasGunu) {
  const [y, a] = parcala(tarih);
  const buAy = maasTarihi(y, a, maasGunu);
  const bas = tarih >= buAy ? buAy : maasTarihi(y, a - 1, maasGunu);
  const sonraki = tarih >= buAy ? maasTarihi(y, a + 1, maasGunu) : buAy;
  return { bas, bit: gunEkle(sonraki, -1) };
}

const topla = (liste) => liste.reduce((t, k) => t + k.tutar, 0);
const icinde = (tarih, donem) => tarih >= donem.bas && tarih <= donem.bit;

/**
 * Avans hesap (kredili mevduat hesabı) faizi: her gün işler, üstüne %15 KKDF ve %15 BSMV eklenir.
 * oran: aylık yüzde × 100, bankalar ayı 30 gün sayar. 1.000 TL, %4,08, 7 gün -> 12,38 TL.
 */
export const avansFaizi = (tutar, oran, gun) => Math.round((tutar * oran * gun * 13) / 3_000_000);

/** Borcun bir ayda işleyen faizi. Avans hesapta vergiler de içindedir. */
export const borcFaizi = (b) => (b.tur === 'avans' ? avansFaizi(b.kalan, b.oran, 30) : Math.round((b.kalan * b.oran) / 10_000));

/** Borcun aylık en az ödemesi. Avans hesapta zorunlu taksit yoktur ama borç büyümesin diye en az faizi ödenmeli. */
export const enAzOdeme = (b) => Math.min(b.tur === 'avans' ? Math.max(b.asgari, borcFaizi(b)) : b.asgari, b.kalan);

/** Bu ay borçlara gidecek para: en az ödemeler + ek. Kalan borçtan fazla olamaz. */
export function aylikOdeme(borclar, ek) {
  const enAz = borclar.reduce((t, b) => t + enAzOdeme(b), 0);
  return Math.min(enAz + ek, borclar.reduce((t, b) => t + b.kalan, 0));
}

/**
 * Bu dönem borçlar için kenara ayrılan (yani harcanabilir paradan düşülen) tutar.
 * Ödeme yazılınca borcun kalanı azalır; plan ödemeden önceki borca göre hesaplanır ki sınır oynamasın.
 * Bir borca fazla ödemek diğerlerinin bekleyen ödemesini karşılamaz; fazlası yalnızca ek ödemeden sayılır.
 * ozel: "eldeki para"nın girildiği dönemde o kayıt. Ondan önceki ödemeler o paradan zaten çıkmıştır;
 * borcDahil ise kullanıcı planlanan ödemeleri de kendisi düşmüştür.
 */
export function borcAyrilan({ borclar, borcEk, borcOdemeleri }, donem, ozel) {
  const odemeler = borcOdemeleri.filter((o) => icinde(o.tarih, donem));
  const oncedenMi = (o) => ozel !== null && !(o.tarih >= ozel.tarih && o.olusturma >= ozel.zaman);
  const once = borclar.map((b) => ({ ...b, kalan: b.kalan + topla(odemeler.filter((o) => o.borcId === b.id)) }));
  const planlanan = aylikOdeme(once, borcEk);

  let ek = planlanan - aylikOdeme(once, 0); // planın en az ödemeler dışındaki kısmı
  let gereken = 0; // eldeki paradan karşılanacak en az ödemeler
  let fazla = 0; // en az ödemelerin üstünde ödenenler
  let bekleyen = 0;
  for (const b of once) {
    const enAz = enAzOdeme(b);
    const onceki = topla(odemeler.filter((o) => o.borcId === b.id && oncedenMi(o)));
    const sonraki = topla(odemeler.filter((o) => o.borcId === b.id && !oncedenMi(o)));
    const pay = Math.max(0, enAz - onceki);
    ek -= Math.max(0, onceki - enAz);
    gereken += pay;
    fazla += Math.max(0, sonraki - pay);
    bekleyen += Math.max(0, pay - sonraki);
  }
  ek = Math.max(0, ek);
  bekleyen += Math.max(0, ek - fazla);
  // Silinmiş borçların ödemeleri: para yine de elden çıkmıştır.
  const silinen = topla(odemeler.filter((o) => !oncedenMi(o) && !borclar.some((b) => b.id === o.borcId)));
  const planDisi = Math.max(0, fazla - ek) + silinen;
  return { planlanan, odenen: topla(odemeler), bekleyen, ayrilan: ozel?.borcDahil ? planDisi : gereken + ek + planDisi };
}

/**
 * Bugünün durumu.
 * Uygulamaya dönem ortasında başlandıysa maaşın ne kadarının önceden harcandığı bilinmez;
 * o dönemde maaş yerine kullanıcının girdiği "elimdeki para" ve ondan sonraki kayıtlar esas alınır.
 */
export function durumHesapla(veri, bugun) {
  const { ayarlar, sabitler, kayitlar, baslangic } = veri;
  const donem = donemBul(bugun, ayarlar.maasGunu);
  const kalanGun = gunFarki(bugun, donem.bit) + 1;
  const ozel = baslangic && icinde(baslangic.tarih, donem) ? baslangic : null;

  const sayilan = kayitlar.filter((k) => icinde(k.tarih, donem)
    && (!ozel || (k.tarih >= ozel.tarih && k.olusturma >= ozel.zaman)));
  const giderler = sayilan.filter((k) => k.tur === 'gider');
  const borc = borcAyrilan(veri, donem, ozel);
  const havuz = (ozel ? ozel.tutar : ayarlar.gelir - topla(sabitler)) - borc.ayrilan
    + topla(sayilan.filter((k) => k.tur === 'gelir'));

  const harcanan = topla(giderler);
  const bugunHarcanan = topla(giderler.filter((k) => k.tarih === bugun));
  const kalan = havuz - harcanan;
  const gunlukSinir = Math.floor((kalan + bugunHarcanan) / kalanGun);

  return {
    donem, kalanGun, borc, havuz, harcanan, bugunHarcanan, kalan, gunlukSinir,
    bugunKalan: gunlukSinir - bugunHarcanan,
    yarinSinir: kalanGun > 1 ? Math.floor(kalan / (kalanGun - 1)) : null,
  };
}

/** Bir dönemin giderlerini kategoriye göre, çoktan aza sıralar. */
export function kategoriOzeti(kayitlar, donem) {
  const giderler = kayitlar.filter((k) => k.tur === 'gider' && icinde(k.tarih, donem));
  const toplam = topla(giderler);
  const satirlar = KATEGORILER
    .map((kategori) => {
      const liste = giderler.filter((k) => k.kategori === kategori.id);
      return { kategori, liste, tutar: topla(liste) };
    })
    .filter((s) => s.tutar > 0)
    .sort((a, b) => b.tutar - a.tutar);
  return { toplam, satirlar };
}

/* ---------- Grafik verileri ---------- */

/** Eksenin üst sınırı: en büyük değeri aşan, yarısı da düzgün yazılan yuvarlak tutar. */
export function temizTavan(kurus) {
  let basamak = 100;
  while (basamak * 10 < kurus) basamak *= 10;
  return [1, 2, 4, 6, 8, 10].map((c) => c * basamak).find((t) => t >= kurus);
}

/** Dönemin başından bugüne (geçmiş dönemde sonuna) kadar her günün harcaması. */
export function gunlukSeri(kayitlar, donem, bugun) {
  const son = bugun < donem.bit ? bugun : donem.bit;
  const giderler = kayitlar.filter((k) => k.tur === 'gider');
  return Array.from({ length: gunFarki(donem.bas, son) + 1 }, (_, i) => {
    const tarih = gunEkle(donem.bas, i);
    return { tarih, tutar: topla(giderler.filter((k) => k.tarih === tarih)) };
  });
}

/** Bugünün dönemi dahil son n dönemin toplam harcaması, eskiden yeniye. */
export function sonDonemler(kayitlar, maasGunu, bugun, n) {
  const seri = [];
  for (let donem = donemBul(bugun, maasGunu); seri.length < n; donem = donemBul(gunEkle(donem.bas, -1), maasGunu)) {
    seri.unshift({ donem, tutar: kategoriOzeti(kayitlar, donem).toplam });
  }
  return seri;
}

/** Son 8 haftada, pazartesiden pazara, haftanın her gününde ortalama harcama. */
export function haftaGunleri(kayitlar, bugun) {
  const giderler = kayitlar.filter((k) => k.tur === 'gider' && k.tarih <= bugun);
  const ilk = giderler.reduce((t, k) => (k.tarih < t ? k.tarih : t), bugun);
  const pencere = gunEkle(bugun, -55);
  const bas = ilk > pencere ? ilk : pencere;
  const gunler = Array.from({ length: 7 }, () => ({ toplam: 0, sayi: 0 }));
  const sira = (tarih) => (new Date(`${tarih}T00:00:00Z`).getUTCDay() + 6) % 7;
  for (let t = bas; t <= bugun; t = gunEkle(t, 1)) gunler[sira(t)].sayi++;
  for (const k of giderler) if (k.tarih >= bas) gunler[sira(k.tarih)].toplam += k.tutar;
  return gunler.map((g) => (g.sayi ? Math.round(g.toplam / g.sayi) : 0));
}
