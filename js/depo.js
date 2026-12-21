// Verinin telefonda saklanması ve yedeklenmesi. Hiçbir şey internete gönderilmez.
import { KATEGORILER, EN_BUYUK_TUTAR, tarihGecerli } from './hesap.js';

const ANAHTAR = 'butce-takip';

export const bosVeri = () => ({
  surum: 1,
  ayarlar: null, // { gelir, maasGunu }
  baslangic: null, // { tarih, zaman, tutar }
  sabitler: [], // { id, ad, tutar }
  kayitlar: [], // { id, tur, tutar, kategori, not, tarih, olusturma }
});

// crypto.randomUUID yalnızca https'te var; bu her yerde çalışır.
export const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

const tamSayi = (n, enAz, enCok) => Number.isSafeInteger(n) && n >= enAz && n <= enCok;
const metin = (s, uzunluk) => typeof s === 'string' && s.length <= uzunluk;

/** Verinin biçimini denetler ve yalnızca bilinen alanları alır; bozuksa hata verir. */
export function dogrula(v) {
  const sart = (kosul) => { if (!kosul) throw new Error('Geçersiz bütçe verisi'); };
  sart(v && typeof v === 'object' && v.surum === 1);
  sart(Array.isArray(v.sabitler) && Array.isArray(v.kayitlar));

  let ayarlar = null;
  if (v.ayarlar !== null) {
    sart(tamSayi(v.ayarlar?.gelir, 1, EN_BUYUK_TUTAR) && tamSayi(v.ayarlar.maasGunu, 1, 31));
    ayarlar = { gelir: v.ayarlar.gelir, maasGunu: v.ayarlar.maasGunu };
  }
  let baslangic = null;
  if (v.baslangic !== null) {
    const b = v.baslangic;
    sart(tarihGecerli(b?.tarih) && Number.isSafeInteger(b.zaman) && Number.isSafeInteger(b.tutar));
    baslangic = { tarih: b.tarih, zaman: b.zaman, tutar: b.tutar };
  }
  const sabitler = v.sabitler.map((s) => {
    sart(metin(s?.id, 60) && metin(s.ad, 60) && tamSayi(s.tutar, 1, EN_BUYUK_TUTAR));
    return { id: s.id, ad: s.ad, tutar: s.tutar };
  });
  const kayitlar = v.kayitlar.map((k) => {
    sart(metin(k?.id, 60) && metin(k.not, 200) && tarihGecerli(k.tarih));
    sart(tamSayi(k.tutar, 1, EN_BUYUK_TUTAR) && Number.isSafeInteger(k.olusturma));
    sart(k.tur === 'gelir' || (k.tur === 'gider' && KATEGORILER.some((c) => c.id === k.kategori)));
    return {
      id: k.id, tur: k.tur, tutar: k.tutar, kategori: k.tur === 'gider' ? k.kategori : null,
      not: k.not, tarih: k.tarih, olusturma: k.olusturma,
    };
  });
  return { surum: 1, ayarlar, baslangic, sabitler, kayitlar };
}

/** Kayıtlı veriyi okur. Okunamazsa ham hâlini ayrı bir anahtarda saklar ki kaybolmasın. */
export function yukle(depo = localStorage) {
  const ham = depo.getItem(ANAHTAR);
  if (ham === null) return { veri: bosVeri(), bozuk: false };
  try {
    return { veri: dogrula(JSON.parse(ham)), bozuk: false };
  } catch {
    depo.setItem(`${ANAHTAR}-bozuk-${Date.now()}`, ham);
    return { veri: bosVeri(), bozuk: true };
  }
}

export function kaydet(veri, depo = localStorage) {
  depo.setItem(ANAHTAR, JSON.stringify(veri));
}

export const yedekYap = (veri) => JSON.stringify(veri, null, 2);
export const yedekOku = (metinVeri) => dogrula(JSON.parse(metinVeri));
