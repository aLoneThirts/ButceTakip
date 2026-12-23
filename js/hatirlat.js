// Bugün ekranındaki uyarı ve hatırlatmaların hesapları.
import { KATEGORILER, donemBul, enAzOdeme, gunEkle, gunFarki, kategoriOzeti, tutarYaz, yerelTarih } from './hesap.js';

const LIMIT_UYARI = 0.8; // Limitin bu kadarı dolunca uyarılır
const ODEME_UYARI_GUN = 7;
const ILK_YEDEK_GUN = 3; // İlk kayıttan bu kadar gün sonra
const YEDEK_ARALIK_GUN = 14;
export const YEDEK_ERTELE_GUN = 3;

/** Limiti olan kategorilerin bu dönemki durumu. */
export function limitDurumu(veri, bugun) {
  const { satirlar } = kategoriOzeti(veri.kayitlar, donemBul(bugun, veri.ayarlar.maasGunu));
  return KATEGORILER.filter((k) => veri.limitler[k.id]).map((kategori) => {
    const limit = veri.limitler[kategori.id];
    const harcanan = satirlar.find((s) => s.kategori.id === kategori.id)?.tutar ?? 0;
    return { kategori, limit, harcanan, kalan: limit - harcanan, uyar: harcanan >= limit * LIMIT_UYARI };
  });
}

export const limitYazisi = (d) => (d.kalan < 0
  ? `${d.kategori.ad} limitini ${tutarYaz(-d.kalan)} aştın.`
  : d.kalan === 0 ? `${d.kategori.ad} limitin doldu.`
    : `${d.kategori.ad} limitine ${tutarYaz(d.kalan)} kaldı.`);

/** Ayın verilen gününün bu dönemdeki tarihi. Kısa aylarda ayın son gününe çekilir. */
export function vadeTarihi(gun, donem) {
  const ayda = (yil, ay) => {
    const son = new Date(Date.UTC(yil, ay, 0)).getUTCDate();
    return `${yil}-${String(ay).padStart(2, '0')}-${String(Math.min(gun, son)).padStart(2, '0')}`;
  };
  const [y, a] = donem.bas.split('-').map(Number);
  const adaylar = [ayda(y, a), a === 12 ? ayda(y + 1, 1) : ayda(y, a + 1)];
  return adaylar.find((t) => t >= donem.bas && t <= donem.bit) ?? donem.bit;
}

/** Bu dönem ödenmemiş, günü yaklaşan veya geçmiş sabit giderler; en acil olan önce. */
export function yaklasanOdemeler(veri, bugun) {
  const donem = donemBul(bugun, veri.ayarlar.maasGunu);
  return veri.sabitler
    .filter((s) => s.gun && !(s.odenen && s.odenen >= donem.bas))
    .map((sabit) => {
      const tarih = vadeTarihi(sabit.gun, donem);
      return { sabit, tarih, kalanGun: gunFarki(bugun, tarih) };
    })
    .filter((o) => o.kalanGun <= ODEME_UYARI_GUN)
    .sort((a, b) => a.kalanGun - b.kalanGun);
}

/**
 * Son ödeme günü yazılmış borçlardan bu dönem en az ödemesi tamamlanmamış, günü yaklaşan veya geçmiş olanlar.
 * Dönemin ödemeleri, borcun dönem başındaki hâline göre hesaplanan en az ödemeden düşülür; kalan "kalanOdeme"dir.
 * Avans hesabın zorunlu ödeme günü yoktur, bu yüzden hatırlatılmaz.
 */
export function yaklasanBorclar(veri, bugun) {
  const donem = donemBul(bugun, veri.ayarlar.maasGunu);
  return veri.borclar
    .filter((b) => b.gun && b.tur !== 'avans' && b.kalan > 0)
    .map((borc) => {
      const odenen = veri.borcOdemeleri
        .filter((o) => o.borcId === borc.id && o.tarih >= donem.bas && o.tarih <= donem.bit)
        .reduce((t, o) => t + o.tutar, 0);
      const enAz = enAzOdeme({ ...borc, kalan: borc.kalan + odenen });
      const tarih = vadeTarihi(borc.gun, donem);
      return { borc, tarih, kalanGun: gunFarki(bugun, tarih), enAz, odenen, kalanOdeme: Math.min(enAz - odenen, borc.kalan) };
    })
    .filter((o) => o.kalanOdeme > 0 && o.kalanGun <= ODEME_UYARI_GUN)
    .sort((a, b) => a.kalanGun - b.kalanGun);
}

/** Yedek hatırlatması gösterilmeli mi? Gösterilecekse yazısı, yoksa null. */
export function yedekHatirlatmasi(veri, bugun) {
  const { yedek, kayitlar } = veri;
  if (!kayitlar.length || (yedek.ertele && bugun < yedek.ertele)) return null;
  if (yedek.tarih) {
    const gun = gunFarki(yedek.tarih, bugun);
    return gun >= YEDEK_ARALIK_GUN ? `Son yedeğini ${gun} gün önce aldın.` : null;
  }
  const ilk = yerelTarih(new Date(Math.min(...kayitlar.map((k) => k.olusturma))));
  return gunFarki(ilk, bugun) >= ILK_YEDEK_GUN ? 'Henüz hiç yedek almadın.' : null;
}
export const yedekErteleme = (bugun) => gunEkle(bugun, YEDEK_ERTELE_GUN);
