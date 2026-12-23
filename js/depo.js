// Verinin telefonda saklanması ve yedeklenmesi. Bu dosya internete hiçbir şey göndermez.
import { KATEGORILER, EN_BUYUK_TUTAR, tarihGecerli } from './hesap.js';
import { kasaDogrula } from './kasa.js';

export const KASA = 'butce-takip-kasa'; // şifreli kayıt
const ONCEKI = 'butce-takip-kasa-onceki'; // yedek yüklenirken bir önceki kasa
const ACIK = 'butce-takip'; // ilk sürümün şifresiz kaydı

export const bosVeri = () => ({
  surum: 7,
  ayarlar: null, // { gelir, maasGunu }
  baslangic: null, // { tarih, zaman, tutar, borcDahil: borç ödemeleri bu tutardan önceden düşüldü mü }
  sabitler: [], // { id, ad, tutar, gun: ayın kaçında ödenir | null, odenen: son ödendi işareti | null }
  kayitlar: [], // { id, tur, tutar, kategori, not, tarih, olusturma }
  borclar: [], // { id, ad, tur: 'borc' | 'avans', ilk, kalan, oran, asgari, gun: son ödeme günü | null } — oran: aylık yüzde × 100
  borcOdemeleri: [], // { id, borcId, tutar, tarih, olusturma }
  borcEk: 0,
  borcYontemi: 'faiz',
  limitler: {}, // { kategori: dönemlik en çok tutar }
  hizli: [], // { id, ad, tutar, kategori }
  yedek: { tarih: null, ertele: null },
  ai: null, // { anahtar } — kullanıcının kendi Groq anahtarı; null ise yapay zekâ kapalı
});

// crypto.randomUUID yalnızca https'te var; bu her yerde çalışır.
export const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

const tamSayi = (n, enAz, enCok) => Number.isSafeInteger(n) && n >= enAz && n <= enCok;
const metin = (s, uzunluk) => typeof s === 'string' && s.length <= uzunluk;

/** Verinin biçimini denetler ve yalnızca bilinen alanları alır; bozuksa hata verir. Eski sürümleri yeniye çevirir. */
export function dogrula(v) {
  const sart = (kosul) => { if (!kosul) throw new Error('Geçersiz bütçe verisi'); };
  sart(v && typeof v === 'object' && [1, 2, 3, 4, 5, 6, 7].includes(v.surum));
  if (v.surum === 1) v = { ...v, borclar: [], borcEk: 0, borcYontemi: 'faiz' };
  if (v.surum <= 2) {
    v = { ...v, limitler: {}, hizli: [], yedek: { tarih: null, ertele: null } };
    if (Array.isArray(v.sabitler)) v.sabitler = v.sabitler.map((s) => ({ ...s, gun: null, odenen: null }));
  }
  if (v.surum <= 3) v = { ...v, borcOdemeleri: [], ai: null, baslangic: v.baslangic && { ...v.baslangic, borcDahil: false } };
  if (v.surum === 4) v = { ...v, ai: null }; // O sürümdeki anahtar başka bir hizmetindi, Groq'a gönderilmemeli
  if (v.surum <= 5 && Array.isArray(v.borclar)) v = { ...v, borclar: v.borclar.map((b) => ({ ...b, tur: 'borc' })) };
  if (v.surum <= 6 && Array.isArray(v.borclar)) v = { ...v, borclar: v.borclar.map((b) => ({ ...b, gun: null })) };
  const kategoriVar = (id) => KATEGORILER.some((c) => c.id === id);
  const tarihVeyaBos = (t) => t === null || tarihGecerli(t);
  sart(Array.isArray(v.hizli) && v.limitler && typeof v.limitler === 'object');
  sart(tarihVeyaBos(v.yedek?.tarih) && tarihVeyaBos(v.yedek.ertele));
  sart(Array.isArray(v.sabitler) && Array.isArray(v.kayitlar) && Array.isArray(v.borclar) && Array.isArray(v.borcOdemeleri));
  sart(v.ai === null || (metin(v.ai?.anahtar, 300) && v.ai.anahtar));
  sart(tamSayi(v.borcEk, 0, EN_BUYUK_TUTAR) && ['faiz', 'kucuk'].includes(v.borcYontemi));

  let ayarlar = null;
  if (v.ayarlar !== null) {
    sart(tamSayi(v.ayarlar?.gelir, 1, EN_BUYUK_TUTAR) && tamSayi(v.ayarlar.maasGunu, 1, 31));
    ayarlar = { gelir: v.ayarlar.gelir, maasGunu: v.ayarlar.maasGunu };
  }
  let baslangic = null;
  if (v.baslangic !== null) {
    const b = v.baslangic;
    sart(tarihGecerli(b?.tarih) && Number.isSafeInteger(b.zaman) && Number.isSafeInteger(b.tutar) && typeof b.borcDahil === 'boolean');
    baslangic = { tarih: b.tarih, zaman: b.zaman, tutar: b.tutar, borcDahil: b.borcDahil };
  }
  const sabitler = v.sabitler.map((s) => {
    sart(metin(s?.id, 60) && metin(s.ad, 60) && tamSayi(s.tutar, 1, EN_BUYUK_TUTAR));
    sart((s.gun === null || tamSayi(s.gun, 1, 31)) && tarihVeyaBos(s.odenen));
    return { id: s.id, ad: s.ad, tutar: s.tutar, gun: s.gun, odenen: s.odenen };
  });
  const kayitlar = v.kayitlar.map((k) => {
    sart(metin(k?.id, 60) && metin(k.not, 200) && tarihGecerli(k.tarih));
    sart(tamSayi(k.tutar, 1, EN_BUYUK_TUTAR) && Number.isSafeInteger(k.olusturma));
    sart(k.tur === 'gelir' || (k.tur === 'gider' && kategoriVar(k.kategori)));
    return {
      id: k.id, tur: k.tur, tutar: k.tutar, kategori: k.tur === 'gider' ? k.kategori : null,
      not: k.not, tarih: k.tarih, olusturma: k.olusturma,
    };
  });
  const borclar = v.borclar.map((b) => {
    sart(metin(b?.id, 60) && metin(b.ad, 60) && tamSayi(b.oran, 0, 10_000) && ['borc', 'avans'].includes(b.tur));
    sart(tamSayi(b.kalan, 0, EN_BUYUK_TUTAR) && tamSayi(b.ilk, 1, EN_BUYUK_TUTAR) && tamSayi(b.asgari, 0, EN_BUYUK_TUTAR));
    sart(b.gun === null || tamSayi(b.gun, 1, 31));
    return { id: b.id, ad: b.ad, tur: b.tur, ilk: b.ilk, kalan: b.kalan, oran: b.oran, asgari: b.asgari, gun: b.gun };
  });
  const borcOdemeleri = v.borcOdemeleri.map((o) => {
    sart(metin(o?.id, 60) && metin(o.borcId, 60) && tarihGecerli(o.tarih));
    sart(tamSayi(o.tutar, 1, EN_BUYUK_TUTAR) && Number.isSafeInteger(o.olusturma));
    return { id: o.id, borcId: o.borcId, tutar: o.tutar, tarih: o.tarih, olusturma: o.olusturma };
  });
  const limitler = {};
  for (const [id, limit] of Object.entries(v.limitler)) {
    sart(kategoriVar(id) && tamSayi(limit, 1, EN_BUYUK_TUTAR));
    limitler[id] = limit;
  }
  const hizli = v.hizli.map((h) => {
    sart(metin(h?.id, 60) && metin(h.ad, 80) && tamSayi(h.tutar, 1, EN_BUYUK_TUTAR) && kategoriVar(h.kategori));
    return { id: h.id, ad: h.ad, tutar: h.tutar, kategori: h.kategori };
  });
  return {
    surum: 7, ayarlar, baslangic, sabitler, kayitlar, borclar, borcOdemeleri, borcEk: v.borcEk, borcYontemi: v.borcYontemi,
    limitler, hizli, yedek: { tarih: v.yedek.tarih, ertele: v.yedek.ertele },
    ai: v.ai && { anahtar: v.ai.anahtar },
  };
}

/** Kaydı okur; okunamazsa ham hâlini ayrı bir anahtara alır ki kaybolmasın. */
function oku(anahtar, denetle, depo) {
  const ham = depo.getItem(anahtar);
  if (ham === null) return { deger: null, bozuk: false };
  try {
    return { deger: denetle(JSON.parse(ham)), bozuk: false };
  } catch {
    depo.setItem(`${anahtar}-bozuk-${Date.now()}`, ham);
    depo.removeItem(anahtar);
    return { deger: null, bozuk: true };
  }
}
export const kasaOku = (depo = localStorage) => oku(KASA, kasaDogrula, depo);
export const acikVeriOku = (depo = localStorage) => oku(ACIK, dogrula, depo);
export const kasaYaz = (kasa, depo = localStorage) => depo.setItem(KASA, JSON.stringify(kasa));
export const acikVeriSil = (depo = localStorage) => depo.removeItem(ACIK);
export const kasaSil = (depo = localStorage) => { depo.removeItem(KASA); depo.removeItem(ONCEKI); };

/** Yedekteki kasayı yerleştirir; şifresi doğrulanana kadar öncekini de tutar. */
export function kasaDegistir(kasa, depo = localStorage) {
  const eski = depo.getItem(KASA);
  if (eski !== null && depo.getItem(ONCEKI) === null) depo.setItem(ONCEKI, eski);
  kasaYaz(kasa, depo);
}
export const oncekiVar = (depo = localStorage) => depo.getItem(ONCEKI) !== null;
export const oncekiSil = (depo = localStorage) => depo.removeItem(ONCEKI);
export function oncekineDon(depo = localStorage) {
  depo.setItem(KASA, depo.getItem(ONCEKI));
  oncekiSil(depo);
}

/** Yedek dosyası: şifreli kasa ya da ilk sürümün şifresiz yedeği. */
export function yedekOku(metinVeri) {
  const v = JSON.parse(metinVeri);
  if (v?.kasa) return { kasa: kasaDogrula(v) };
  const veri = dogrula(v);
  if (!veri.ayarlar) throw new Error('Boş yedek');
  return { veri };
}
