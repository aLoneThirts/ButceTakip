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
  const havuz = (ozel ? ozel.tutar : ayarlar.gelir - topla(sabitler))
    + topla(sayilan.filter((k) => k.tur === 'gelir'));

  const harcanan = topla(giderler);
  const bugunHarcanan = topla(giderler.filter((k) => k.tarih === bugun));
  const kalan = havuz - harcanan;
  const gunlukSinir = Math.floor((kalan + bugunHarcanan) / kalanGun);

  return {
    donem, kalanGun, havuz, harcanan, bugunHarcanan, kalan, gunlukSinir,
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
