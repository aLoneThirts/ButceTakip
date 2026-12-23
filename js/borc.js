// Borç kapatma hesapları. Genel bir hesaplayıcıdır, finansal danışmanlık değildir.
// Oranlar aylık yüzdenin yüz katıdır: %4,25 -> 425.
import { aylikOdeme, borcFaizi, donemBul, durumHesapla, gunEkle, gunFarki, kategoriOzeti, sonDonemler, tutarYaz } from './hesap.js';

export const YONTEMLER = {
  faiz: { ad: 'En az faiz', aciklama: 'Ek para önce faizi en yüksek borca gider.', sirala: (a, b) => b.oran - a.oran || a.kalan - b.kalan },
  kucuk: { ad: 'Hızlı moral', aciklama: 'Ek para önce en küçük borca gider, borç sayısı çabuk azalır.', sirala: (a, b) => a.kalan - b.kalan || b.oran - a.oran },
};

const EN_COK_AY = 600;
const topla = (liste, alan) => liste.reduce((t, x) => t + x[alan], 0);

export const aylikFaiz = (borclar) => borclar.reduce((t, b) => t + borcFaizi(b), 0);

/**
 * Her ay: faiz eklenir, herkese asgarisi ödenir, artan para yöntemin sırasıyla dağıtılır.
 * Kapanan borcun ödemesi sıradakine aktarılır (aktar=false ise herkes yalnızca kendi asgarisini öder).
 * Borç bu ödemeyle bitmiyorsa null döner.
 */
export function borcPlani(borclar, ek, yontem, aktar = true) {
  const acik = borclar.filter((b) => b.kalan > 0).map((b) => ({ ...b }));
  // Avans hesabın en az ödemesi faizidir; başka borçlarda girilen asgaridir.
  const taksit = (b) => (b.tur === 'avans' ? Math.max(b.asgari, borcFaizi(b)) : b.asgari);
  const butce = acik.reduce((t, b) => t + taksit(b), 0) + ek;
  const sira = [];
  let faizToplami = 0;
  for (let ay = 1; ay <= EN_COK_AY; ay++) {
    let para = butce;
    for (const b of acik) {
      const faiz = borcFaizi(b);
      const buAy = taksit(b);
      faizToplami += faiz;
      b.kalan += faiz;
      const odeme = Math.min(buAy, b.kalan);
      b.kalan -= odeme;
      para -= odeme;
    }
    if (aktar) {
      for (const b of [...acik].sort(YONTEMLER[yontem].sirala)) {
        const odeme = Math.min(para, b.kalan);
        b.kalan -= odeme;
        para -= odeme;
      }
    }
    for (const b of acik.filter((x) => x.kalan === 0)) {
      sira.push({ id: b.id, ad: b.ad, ay });
      acik.splice(acik.indexOf(b), 1);
    }
    if (!acik.length) return { ay, faiz: faizToplami, sira };
    if (topla(acik, 'kalan') > 1e14) return null;
  }
  return null;
}

/** Bir aylık yaşam harcaması tahmini: tamamlanan dönemlerin ortalaması, yoksa bugüne kadarki günlük ortalama. */
function aylikYasam({ kayitlar, ayarlar }, bugun) {
  const giderler = kayitlar.filter((k) => k.tur === 'gider' && k.tarih <= bugun);
  if (!giderler.length) return null;
  const ilk = giderler.reduce((t, k) => (k.tarih < t ? k.tarih : t), bugun);
  const tam = sonDonemler(kayitlar, ayarlar.maasGunu, bugun, 4).slice(0, -1)
    .filter((d) => d.tutar > 0 && ilk <= gunEkle(d.donem.bas, 3));
  if (tam.length) return Math.round(topla(tam, 'tutar') / tam.length);
  const gun = gunFarki(ilk, bugun) + 1;
  return gun >= 7 ? Math.round((topla(giderler, 'tutar') / gun) * 30) : null;
}

/**
 * Borca ne kadar ek ödeme ayrılabilir?
 * Harcama kaydı varsa alışılmış yaşam harcaması ve onda bir pay bırakılır; yoksa boştaki paranın beşte biri önerilir.
 */
export function odemeOnerisi(veri, bugun) {
  const acik = veri.borclar.filter((b) => b.kalan > 0);
  const bosta = veri.ayarlar.gelir - topla(veri.sabitler, 'tutar') - aylikOdeme(acik, 0);
  const yasam = aylikYasam(veri, bugun);
  const pay = yasam === null ? bosta / 5 : bosta - Math.round((yasam * 11) / 10);
  const enCok = topla(acik, 'kalan') - aylikOdeme(acik, 0);
  const ek = Math.max(0, Math.min(Math.floor(pay / 10_000) * 10_000, enCok));
  return { bosta, yasam, ek, gunluk: Math.floor((bosta - ek) / 30), plan: borcPlani(acik, ek, veri.borcYontemi) };
}

/** Duruma göre sade öneriler üretir. */
export function onerilerUret(veri, bugun) {
  const { borclar, borcEk, borcYontemi, ayarlar, sabitler, kayitlar } = veri;
  const acik = borclar.filter((b) => b.kalan > 0);
  if (!acik.length) return [];
  const oneriler = [];
  const plan = borcPlani(acik, borcEk, borcYontemi);
  const faiz = aylikFaiz(acik);
  const odeme = aylikOdeme(acik, borcEk);
  const elde = ayarlar.gelir - topla(sabitler, 'tutar');

  if (odeme > elde) {
    oneriler.push('Borç ödemelerin, sabit giderlerden sonra kalan parandan fazla. Ödemeyi geciktirmeden bankanı ara; yapılandırma ve daha düşük taksit seçeneklerini sor.');
  }
  if (!plan) {
    oneriler.push(`Bu ödemeyle borcun bitmiyor. Ayda yaklaşık ${tutarYaz(faiz)} faiz işliyor, sen ${tutarYaz(odeme)} ödüyorsun. Aylık ek ödemeyi artırmayı dene.`);
  }
  if (acik.length > 1) {
    const [hedef] = [...acik].sort(YONTEMLER[borcYontemi].sirala);
    oneriler.push(borcYontemi === 'faiz'
      ? `Asgariler dışındaki parayı önce “${hedef.ad}” borcuna yatır. Faizi en yüksek olan o.`
      : `Asgariler dışındaki parayı önce “${hedef.ad}” borcuna yatır. En çabuk kapanacak olan o.`);
  }

  // Son tamamlanan dönemde en çok harcanan kategorinin beşte biri borca gitse ne olur?
  const donem = donemBul(gunEkle(donemBul(bugun, ayarlar.maasGunu).bas, -1), ayarlar.maasGunu);
  const enCok = kategoriOzeti(kayitlar, donem).satirlar[0] ?? kategoriOzeti(kayitlar, donemBul(bugun, ayarlar.maasGunu)).satirlar[0];
  const kisinti = enCok ? Math.floor(enCok.tutar / 5 / 100) * 100 : 0;
  if (kisinti > 0) {
    const yeni = borcPlani(acik, borcEk + kisinti, borcYontemi);
    let sonuc = '';
    if (yeni && !plan) sonuc = ` Borcun ${yeni.ay} ayda biter.`;
    else if (yeni && yeni.ay < plan.ay) sonuc = ` Borcun ${plan.ay - yeni.ay} ay erken biter.`;
    else if (yeni && yeni.faiz < plan.faiz) sonuc = ` ${tutarYaz(plan.faiz - yeni.faiz)} daha az faiz ödersin.`;
    oneriler.push(`En çok harcadığın kategori ${enCok.kategori.ad}: ${tutarYaz(enCok.tutar)}. Bunun beşte birini her ay borca ayırırsan ${tutarYaz(kisinti)} eder.${sonuc}`);
  }
  const avans = acik.filter((b) => b.tur === 'avans');
  if (avans.length) {
    oneriler.push(`${avans.length > 1 ? 'Avans hesaplarına' : `“${avans[0].ad}” hesabına`} her gün yaklaşık ${tutarYaz(Math.round(aylikFaiz(avans) / 30))} faiz işliyor. Eline para geçtiği gün yatır, ay sonunu bekleme.`);
  }
  if (faiz > 0) oneriler.push('Bu borçlar bitene kadar karta yeni taksit eklememeye çalış; yeni borç planı uzatır.');
  if (acik.length > 1) oneriler.push('Bir borç kapanınca onun ödemesini harcamaya katma, sıradaki borca aktar. Plan bunu varsayıyor.');
  return oneriler;
}

/**
 * "Alsam mı?": bir şey bugün alınırsa bu dönemin parası ve günlük sınır ne olur? Hiçbir şey kaydetmez.
 * Borç varsa aynı paranın faizi en yüksek borca (o kapanırsa sıradakine) yatırılması da hesaplanır.
 * asim: 'donem' (bu dönemin parası yetmiyor), 'gun' (bugünkü sınırı aşıyor) veya null.
 */
export function alsamMi(veri, bugun, fiyat) {
  const d = durumHesapla(veri, bugun);
  const sinirSonra = Math.floor((d.kalan + d.bugunHarcanan - fiyat) / d.kalanGun);
  const sonuc = {
    kalanOnce: d.kalan, kalanSonra: d.kalan - fiyat, sinirOnce: d.gunlukSinir, sinirSonra, kalanGun: d.kalanGun,
    asim: d.kalan - fiyat < 0 ? 'donem' : fiyat > d.bugunKalan ? 'gun' : null, borc: null,
  };
  const acik = veri.borclar.filter((b) => b.kalan > 0);
  const faizli = acik.filter((b) => b.oran > 0).sort(YONTEMLER.faiz.sirala);
  if (!faizli.length) return sonuc;

  let para = fiyat;
  const azalan = new Map();
  for (const b of faizli) {
    const pay = Math.min(para, b.kalan);
    if (pay) azalan.set(b.id, pay);
    para -= pay;
  }
  const sonra = acik.map((b) => ({ ...b, kalan: b.kalan - (azalan.get(b.id) ?? 0) }));
  const once = borcPlani(acik, veri.borcEk, veri.borcYontemi);
  const yeni = sonra.some((b) => b.kalan > 0) ? borcPlani(sonra, veri.borcEk, veri.borcYontemi) : { ay: 0, faiz: 0, sira: [] };
  sonuc.borc = {
    hedef: faizli[0],
    yatan: fiyat - para,
    aylik: aylikFaiz(acik) - aylikFaiz(sonra),
    toplam: once && yeni ? once.faiz - yeni.faiz : null,
    erken: once && yeni ? once.ay - yeni.ay : null,
    biterMi: !once && yeni ? yeni.ay : null, // Şu anki ödemeyle bitmeyen borç bu parayla bitiyorsa kaç ayda
  };
  return sonuc;
}
