import {
  KATEGORILER, EN_BUYUK_TUTAR, tutarOku, tutarYaz, tutarKutuya, yerelTarih, tarihGecerli, gunEkle, gunFarki,
  donemBul, durumHesapla, borcAyrilan, borcFaizi, enAzOdeme, avansFaizi, kategoriOzeti, aylikOdeme, gunlukSeri, sonDonemler, haftaGunleri,
} from './hesap.js';
import {
  KASA, bosVeri, dogrula, yeniId, kasaOku, kasaYaz, kasaSil, kasaDegistir, oncekiVar, oncekiSil, oncekineDon,
  acikVeriOku, acikVeriSil, yedekOku,
} from './depo.js';
import { oturumOlustur, kasaAc, kasaKapat } from './kasa.js';
import { limitDurumu, limitYazisi, yaklasanOdemeler, yaklasanBorclar, yedekHatirlatmasi, yedekErteleme } from './hatirlat.js';
import { YONTEMLER, alsamMi, borcPlani, odemeOnerisi, onerilerUret } from './borc.js';
import { danismanAc, danismanKapat, danismanSorulari, yapayZekaKarti } from './danismanEkrani.js';
import { $, el, goster, boyut, hataYeri, bildir, bildirimSil, gosterim, kisaTarih, donemAdi, gunAdi, ayAdi } from './dom.js';
import { sutunGrafik } from './grafik.js';
import { kayitCiz, girisCiz, sifreDegistirFormu } from './giris.js';

const SURUM = '4.3';
const KILIT_SURESI = 5 * 60_000; // Arka planda bu kadar kalınca yeniden şifre sorulur.
const SEKMELER = ['bugun', 'ozet', 'grafik', 'borc', 'ayarlar'];
const kapi = $('kapi'); // giriş, hesap oluşturma ve ilk kurulum
const sayfalar = $('sayfalar'); // yana kaydırılan sekmeler
const sayfa = Object.fromEntries([...sayfalar.children].map((s) => [s.dataset.sekme, s]));

let oturum = null; // { ad, tuz, tekrar, anahtar } — yalnızca bellekte
let veri = null; // giriş yapılmadıkça null
let ozetTarihi = null; // Özet'te gösterilen dönemin içinden bir gün; null = şimdiki dönem
let kurulumSabitleri = [];
let cizilenGun = null;

// Harcanabilir para olduğundan fazla görünmesin diye tam liraya aşağı yuvarlanır.
const lira = (kurus) => tutarYaz(Math.floor(kurus / 100) * 100);
const toplamTutar = (liste) => liste.reduce((t, x) => t + x.tutar, 0);

/**
 * Bütün değişiklikler buradan geçer: önce şifrelenip saklanır, sonra ekrana yansır.
 * Sıraya alınır ki peş peşe iki değişiklik birbirini ezmesin. Saklanamazsa eski hâl korunur.
 */
let kuyruk = Promise.resolve();
function degistir(islem) {
  const is = kuyruk.then(async () => {
    if (!oturum) return false;
    const benim = oturum;
    try {
      const yeni = islem(veri);
      kasaYaz(await kasaKapat(yeni, benim));
      if (oturum === benim) { veri = yeni; ciz(); }
      return true;
    } catch {
      bildir('Kaydedilemedi. Telefonun depolama alanı dolu olabilir.');
      return false;
    }
  });
  kuyruk = is;
  return is;
}

/* ---------- Giriş ve kilit ---------- */

function kilitle() {
  oturum = null;
  veri = null;
  ozetTarihi = null;
  kurulumSabitleri = [];
  danismanKapat();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  for (const s of Object.values(sayfa)) s.replaceChildren();
  bildirimSil();
  ciz();
}

function girisYap(yeniOturum, yeniVeri) {
  oturum = yeniOturum;
  veri = yeniVeri;
  oncekiSil();
  acikVeriSil();
  ciz();
  sekmeyeGit('bugun', false);
}

function girisEkrani() {
  if (!globalThis.crypto?.subtle) {
    goster(kapi, el('h1', {}, 'Güvenli bağlantı gerekiyor'),
      el('p', {}, 'Kayıtların şifrelenebilmesi için uygulamayı https ile başlayan adresinden aç.'));
    return;
  }
  const { deger: kasa, bozuk } = kasaOku();
  if (kasa) {
    girisCiz(kapi, {
      ad: kasa.ad,
      onceki: oncekiVar(),
      gir: async (sifre) => {
        let acilan;
        try {
          acilan = await kasaAc(kasa, sifre);
        } catch {
          return 'Şifre yanlış. Yeniden dene.';
        }
        try {
          girisYap(acilan.oturum, dogrula(acilan.veri));
          if (acilan.veri.surum !== veri.surum) degistir((v) => ({ ...v })); // Yeni biçim hemen kaydedilsin, eski anahtar kasada kalmasın
        } catch {
          return 'Şifre doğru ama kayıtlar okunamadı. Yedeğin varsa onu geri yükle.';
        }
        return null;
      },
      oncekineDon: () => { oncekineDon(); ciz(); },
      sifirla: () => {
        if (!confirm('Bu telefondaki bütün bütçe kayıtların kalıcı olarak silinecek. Bu geri alınamaz. Devam edilsin mi?')) return;
        kasaSil();
        ciz();
      },
    });
    return;
  }
  const eski = acikVeriOku();
  kayitCiz(kapi, {
    eskiKayit: eski.deger?.ayarlar != null,
    olustur: async (ad, sifre) => { await hesapAc(ad, sifre, eski.deger ?? bosVeri()); return null; },
    yedekGirdisi,
  });
  if (bozuk || eski.bozuk) bildir('Kayıtlar okunamadı. Eski veri silinmedi, kenara alındı.');
}

async function hesapAc(ad, sifre, ilkVeri) {
  const yeni = await oturumOlustur(ad, sifre);
  kasaYaz(await kasaKapat(ilkVeri, yeni));
  navigator.storage?.persist?.().catch(() => {});
  girisYap(yeni, ilkVeri);
}

/* ---------- Ortak parçalar ---------- */

/** Bu dönem maaş yerine "eldeki para" mı kullanılıyor? O tutardan sabit giderler ayrıca düşülmez. */
const baslangicDonemi = (bugun) => veri.baslangic?.tarih >= donemBul(bugun, veri.ayarlar.maasGunu).bas;
const kategoriBul = (id) => KATEGORILER.find((c) => c.id === id);
const kategoriAdi = (id) => kategoriBul(id).ad;
/** Harcama yazıldıktan sonra kategori limiti dolmak üzereyse söylenecek cümle. */
function limitUyarisi(kategori) {
  const d = limitDurumu(veri, yerelTarih()).find((l) => l.kategori.id === kategori);
  return d?.uyar ? limitYazisi(d) : '';
}

function kayitSatiri(k, altYazi) {
  const gelir = k.tur === 'gelir';
  const kategori = kategoriBul(k.kategori);
  const alt = [k.not, altYazi].filter(Boolean).join(' · ');
  return el('li', {}, el('button', { type: 'button', class: 'satir', onclick: () => kayitAc(k) },
    el('span', { 'aria-hidden': 'true' }, gelir ? '💰' : kategori.simge),
    el('span', { class: 'ad' }, gelir ? 'Ek gelir' : kategori.ad, alt ? el('small', {}, alt) : null),
    el('span', { class: 'tutar' }, `${gelir ? '+' : ''}${tutarYaz(k.tutar)}`)));
}

function tutarAlani(etiket, id, deger, aciklama) {
  return el('label', { class: 'alan' }, etiket,
    el('span', { class: 'tutar-kutusu' }, el('span', { 'aria-hidden': 'true' }, '₺'),
      el('input', { id, inputmode: 'decimal', autocomplete: 'off', value: deger })),
    aciklama ? el('small', {}, aciklama) : null);
}

const maasGunuAlani = (deger) => el('label', { class: 'alan' }, 'Maaş ayın kaçında yatıyor?',
  el('input', { id: 'maas-gunu', inputmode: 'numeric', autocomplete: 'off', maxlength: '2', value: deger }));

const ELDEKI_ACIKLAMA = 'Hesabındaki ve cebindeki para. Maaşa kadar ödeyeceğin faturaları düşerek yaz. Borçlar ekranına yazdığın borçların ödemesini düşme, uygulama kendisi düşer.';

function gelirFormuOku() {
  const gelir = tutarOku($('gelir').value);
  if (!gelir) return { hata: 'Aylık gelirini yaz. Örnek: 45.000' };
  const gunMetni = $('maas-gunu').value.trim();
  const maasGunu = /^\d{1,2}$/.test(gunMetni) ? Number(gunMetni) : 0;
  if (maasGunu < 1 || maasGunu > 31) return { hata: 'Maaş günü 1 ile 31 arasında olmalı.' };
  return { ayarlar: { gelir, maasGunu } };
}

/** Sabit gider değişince ekran yeniden kurulur; diğer kutulara yazılanlar kaybolmasın. */
async function yazilanlariKoru(yap) {
  const yazilan = [...document.querySelectorAll('.sayfa input[id]')].map((k) => [k.id, k.value]);
  const sonuc = await yap();
  for (const [id, deger] of yazilan) if ($(id)) $(id).value = deger;
  return sonuc;
}

/** degisti: listeyi alıp yenisini döndüren işlevle çağrılır. */
function sabitGiderler(liste, degisti) {
  const satir = (s) => el('li', {}, el('button', { type: 'button', class: 'satir sabit-satiri', onclick: () => sabitAc(s, degisti) },
    el('span', { class: 'ad' }, s.ad, el('small', {}, s.gun ? `Her ayın ${s.gun}. günü` : 'Ödeme günü yok')),
    el('span', { class: 'tutar' }, tutarYaz(s.tutar))));
  return el('section', { class: 'kart' },
    el('h2', {}, 'Her ay sabit giderler'),
    el('p', { class: 'ikincil' }, 'Kira, fatura, abonelik gibi. Kredi ve kart borçlarını buraya değil, Borçlar ekranına yaz.'),
    liste.length ? el('ul', { class: 'liste' }, ...liste.map(satir)) : null,
    liste.length ? el('div', { class: 'iki-uc' }, el('strong', {}, 'Toplam'), el('strong', {}, tutarYaz(toplamTutar(liste)))) : null,
    el('button', { type: 'button', class: 'normal', onclick: () => sabitAc(null, degisti) }, 'Sabit gider ekle'));
}

/* ---------- İlk kurulum ---------- */

function kurulumCiz() {
  const hata = hataYeri();
  const basla = () => {
    const f = gelirFormuOku();
    const tutar = tutarOku($('eldeki').value);
    if (f.hata) { hata.textContent = f.hata; return; }
    if (tutar === null) { hata.textContent = 'Şu an harcayabileceğin parayı yaz. Hiç yoksa 0 yaz.'; return; }
    const sabitler = kurulumSabitleri;
    degistir((v) => ({ ...v, ayarlar: f.ayarlar, sabitler, baslangic: { tarih: yerelTarih(), zaman: Date.now(), tutar, borcDahil: false } }));
  };
  goster(kapi,
    el('div', {}, el('h1', {}, 'Bugün ne kadar harcayabilirsin?'),
      el('p', { class: 'ikincil' }, 'Birkaç bilgi gir, uygulama maaş gününe kadar günlük sınırını hesaplasın.')),
    el('section', { class: 'kart' }, el('h2', {}, 'Gelirin'), tutarAlani('Aylık net gelir', 'gelir'), maasGunuAlani()),
    sabitGiderler(kurulumSabitleri, (f) => { kurulumSabitleri = f(kurulumSabitleri); kurulumCiz(); }),
    el('section', { class: 'kart' }, el('h2', {}, 'Şu anki durumun'),
      tutarAlani('Maaş gününe kadar harcayabileceğin para', 'eldeki', '', ELDEKI_ACIKLAMA)),
    hata,
    el('button', { type: 'button', class: 'birincil', onclick: basla }, 'Başla'));
}

/* ---------- Bugün ---------- */

function bugunMesaji(d, bugun) {
  if (d.kalan < 0) {
    return {
      baslik: 'Bu dönemin bütçesini aştın', tutar: -d.kalan,
      aciklama: `Maaş gününe kadar yalnızca zorunlu harcamaları yapmaya çalış.${veri.borclar.length ? ' Bundan sonrası yeni borç demek.' : ''}`,
    };
  }
  if (d.bugunKalan < 0) {
    return {
      baslik: 'Bugünkü sınırı aştın', tutar: -d.bugunKalan,
      aciklama: `Yarından itibaren günde ${lira(d.yarinSinir)} harcarsan para maaş gününe yeter.`,
    };
  }
  // Kalan para gün içinde düzeltildiyse, daha önce yazılanlar yeni tutardan düşmüş sayılır.
  const oncedenYazilan = veri.kayitlar.some((k) => k.tur === 'gider' && k.tarih === bugun);
  const bos = oncedenYazilan ? 'Kalan parayı güncelledikten sonra harcama yazmadın.' : 'Bugün henüz harcama yazmadın.';
  return {
    baslik: 'Bugün harcayabilirsin', tutar: d.bugunKalan,
    aciklama: d.bugunHarcanan > 0 ? `Bugün ${tutarYaz(d.bugunHarcanan)} harcadın.` : bos,
  };
}

function hizliEkle(h) {
  const kayit = {
    id: yeniId(), tur: 'gider', tutar: h.tutar, kategori: h.kategori,
    not: h.ad === kategoriAdi(h.kategori) ? '' : h.ad, tarih: yerelTarih(), olusturma: Date.now(),
  };
  return degistir((v) => ({ ...v, kayitlar: [...v.kayitlar, kayit] })).then((oldu) => {
    if (oldu) bildir(`${h.ad} ${tutarYaz(h.tutar)} eklendi. ${limitUyarisi(h.kategori)}`, { ad: 'Geri al', yap: () => kayitSil(kayit) });
  });
}

function odendi(sabit, bugun) {
  const isaretle = (odenen) => degistir((v) => ({ ...v, sabitler: v.sabitler.map((s) => (s.id === sabit.id ? { ...s, odenen } : s)) }));
  return isaretle(bugun).then((oldu) => {
    if (oldu) bildir(`${sabit.ad} ödendi olarak işaretlendi.`, { ad: 'Geri al', yap: () => isaretle(sabit.odenen) });
  });
}

const odemeZamani = (kalanGun, tarih) => (kalanGun < 0 ? `Günü ${-kalanGun} gün geçti (${kisaTarih(tarih)})`
  : kalanGun === 0 ? 'Son gün bugün' : kalanGun === 1 ? 'Son gün yarın' : `${kalanGun} gün kaldı (${kisaTarih(tarih)})`);

function odemeSatiri({ sabit, tarih, kalanGun }, bugun) {
  return el('li', { class: 'odeme' },
    el('span', {}, `${sabit.ad} `, el('strong', {}, tutarYaz(sabit.tutar)), el('small', { class: kalanGun < 0 ? 'gecti' : null }, odemeZamani(kalanGun, tarih))),
    el('button', { type: 'button', class: 'normal', 'aria-label': `${sabit.ad} ödendi`, onclick: () => odendi(sabit, bugun) }, 'Ödedim'));
}

/** Son ödeme günü yaklaşan borç: en az ödemenin kalanı. "Ödedim" ödeme penceresini o tutarla açar. */
function borcOdemeSatiri({ borc, tarih, kalanGun, odenen, kalanOdeme }) {
  const gecti = kalanGun < 0;
  const ne = `${odemeZamani(kalanGun, tarih)}${gecti ? ', ödenmedi' : ''}. ${odenen ? `${tutarYaz(odenen)} ödedin, en az ${tutarYaz(kalanOdeme)} daha öde.` : `En az ${tutarYaz(kalanOdeme)} öde.`}`;
  return el('li', { class: 'odeme' },
    el('span', {}, `${borc.ad} `, el('strong', {}, tutarYaz(kalanOdeme)), el('small', { class: gecti ? 'gecti' : null }, ne)),
    el('button', { type: 'button', class: 'normal', 'aria-label': `${borc.ad} için ödeme yaz`, onclick: () => odemeAc(borc, false, kalanOdeme) }, 'Ödedim'));
}

/** Bugün ekranında özet kartının altındaki hızlı kayıt, uyarı ve hatırlatmalar. */
function hatirlatmalar(bugun) {
  const limitler = limitDurumu(veri, bugun).filter((d) => d.uyar);
  const odemeler = [...yaklasanOdemeler(veri, bugun), ...yaklasanBorclar(veri, bugun)].sort((a, b) => a.kalanGun - b.kalanGun);
  const sabitVar = odemeler.some((o) => o.sabit);
  const yedek = yedekHatirlatmasi(veri, bugun);
  return [
    veri.hizli.length ? el('section', {}, el('h2', { class: 'gizli' }, 'Hızlı kayıt'),
      el('div', { class: 'hizli' }, ...veri.hizli.map((h) => el('button', { type: 'button', onclick: birKez(() => hizliEkle(h)) },
        `${kategoriBul(h.kategori).simge} ${h.ad} `, el('strong', {}, tutarYaz(h.tutar)))))) : null,
    limitler.length ? el('section', { class: 'kart' }, el('h2', {}, 'Kategori limitleri'),
      el('ul', { class: 'uyarilar' }, ...limitler.map((l) => el('li', { class: l.kalan <= 0 ? 'asildi' : null },
        `${l.kalan <= 0 ? '⚠️' : l.kategori.simge} ${limitYazisi(l)}`,
        el('div', { class: 'olcek', 'aria-hidden': 'true' }, boyut(el('span'), 'width', Math.min(1, l.harcanan / l.limit))))))) : null,
    odemeler.length ? el('section', { class: 'kart' }, el('h2', {}, 'Yaklaşan ödemeler'),
      el('ul', { class: 'uyarilar' }, ...odemeler.map((o) => (o.sabit ? odemeSatiri(o, bugun) : borcOdemeSatiri(o)))),
      el('p', { class: 'ikincil' }, baslangicDonemi(bugun) && sabitVar ? 'Kalan paranı yazarken bu ödemeleri düşmüş olmalısın. Düşmediysen Ayarlar’dan düzelt.' : 'Bu tutarlar günlük sınırından zaten düşülmüş durumda.')) : null,
    yedek ? el('section', { class: 'kart' }, el('h2', {}, 'Yedek alma zamanı'),
      el('p', { class: 'ikincil' }, `${yedek} Kayıtların yalnızca bu telefonda duruyor.`),
      el('div', { class: 'yan-yana' },
        el('button', { type: 'button', class: 'tehlike', onclick: () => degistir((v) => ({ ...v, yedek: { ...v.yedek, ertele: yedekErteleme(bugun) } })) }, 'Sonra hatırlat'),
        el('button', { type: 'button', class: 'normal', onclick: yedekVer }, 'Yedek al'))) : null,
  ];
}

/** "Alsam mı?": fiyatı yazınca bütçeye etkisini gösterir. Hiçbir şey kaydetmez; kapalı durur ki ekran kalabalıklaşmasın. */
function alsamKarti(bugun) {
  const fiyat = el('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0' });
  const sonuc = el('div', { class: 'avans-sonuc', 'aria-live': 'polite' });
  const satir = (ad, once, sonra) => el('div', { class: 'iki-uc' }, el('span', { class: 'ikincil' }, ad),
    el('strong', {}, `${lira(once)} → ${lira(sonra)}`));
  const hesapla = () => {
    const tutar = tutarOku(fiyat.value);
    if (!tutar) {
      goster(sonuc, el('p', { class: 'ikincil' }, 'Almak istediğin şeyin fiyatını yaz. Hiçbir şey kaydedilmez.'));
      return;
    }
    const a = alsamMi(veri, bugun, tutar);
    const durum = a.asim === 'donem'
      ? el('p', { class: 'hata' }, `Bu dönemki paran buna yetmiyor, ${tutarYaz(-a.kalanSonra)} eksik kalıyor. Alırsan aradaki fark birikimden ya da yeni borçtan çıkar.`)
      : a.asim === 'gun'
        ? el('p', {}, `Bugünkü sınırını aşıyor. Alırsan maaşa kadar ${a.kalanGun > 1 ? `${a.kalanGun} gün ` : ''}günde ${lira(a.sinirSonra)} ile idare etmen gerekir.`)
        : el('p', {}, 'Bugünkü sınırının içinde kalıyor.');
    const b = a.borc;
    let borcYazi = null;
    if (b) {
      const kazanc = b.toplam !== null && b.toplam > 0
        ? ` borçlar bitene kadar yaklaşık ${tutarYaz(b.toplam)} daha az faiz ödersin${b.erken > 0 ? `, borcun ${b.erken} ay erken biter` : ''}.`
        : b.biterMi !== null ? ` şu an bitmeyen borcun ${b.biterMi} ayda biter.` : ` ayda yaklaşık ${tutarYaz(b.aylik)} daha az faiz işler.`;
      borcYazi = el('div', {},
        el('p', {}, `Aynı ${tutarYaz(b.yatan)} ${b.yatan > b.hedef.kalan ? 'borçlarına, faizi en yüksekten başlayarak' : `faizi en yüksek borcuna (${b.hedef.ad}, aylık ${oranYaz(b.hedef.oran)})`} gitse`, kazanc),
        b.toplam !== null && b.toplam > 0 ? el('p', { class: 'ikincil' }, `İlk ay ${tutarYaz(b.aylik)} daha az faiz işler.`) : null);
    }
    goster(sonuc,
      satir('Bu dönem kalan paran', a.kalanOnce, a.kalanSonra),
      satir('Günlük sınırın', a.sinirOnce, a.sinirSonra),
      durum, borcYazi,
      el('p', { class: 'ikincil' }, `Yaklaşık hesaptır.${b ? ' Finansal danışmanlık değildir.' : ''} Karar senin.`));
  };
  fiyat.addEventListener('input', hesapla);
  hesapla();
  return el('details', { class: 'kart unuttum alsam' },
    el('summary', {}, 'Alsam mı? Bütçeme etkisi ne olur?'),
    el('div', { class: 'ic-form' },
      el('label', { class: 'alan' }, 'Fiyatı', el('span', { class: 'tutar-kutusu' }, el('span', { 'aria-hidden': 'true' }, '₺'), fiyat)),
      sonuc));
}

/** Sınır hesaplanırken borçlara ne ayrıldığı. İlk dönemde kullanıcı bunu kendisi düşmüş olabilir. */
function borcBilgisi({ borc }, bugun) {
  if (!borc.planlanan && !borc.odenen) return null;
  const dahil = (borcDahil) => degistir((v) => ({ ...v, baslangic: { ...v.baslangic, borcDahil } }));
  const ilkDonem = baslangicDonemi(bugun);
  const odendi = borc.odenen > 0 ? ` ${tutarYaz(borc.odenen)} ödedin.` : '';
  if (ilkDonem && veri.baslangic.borcDahil) {
    return el('div', {}, el('p', { class: 'ikincil' }, `Bu dönemki borç ödemelerini elindeki paradan kendin düşmüştün.${odendi}`),
      el('button', { type: 'button', class: 'yazi-dugme', onclick: () => dahil(false) }, 'Düşmemiştim, uygulama düşsün'));
  }
  return el('div', {},
    el('p', { class: 'ikincil' }, `Borçların için ${tutarYaz(borc.ayrilan)} ayrıldı, sınırından düşüldü.${odendi}`),
    ilkDonem ? el('button', {
      type: 'button', class: 'yazi-dugme',
      onclick: () => dahil(true).then((oldu) => { if (oldu) bildir('Borç ödemeleri ikinci kez düşülmeyecek.', { ad: 'Geri al', yap: () => dahil(false) }); }),
    }, 'Kalan paramı yazarken bunu düşmüştüm') : null);
}

function bugunCiz(bugun) {
  const d = durumHesapla(veri, bugun);
  const { baslik, tutar, aciklama } = bugunMesaji(d, bugun);
  const oran = d.havuz > 0 ? Math.min(1, d.harcanan / d.havuz) : 1;
  const kayitlar = veri.kayitlar.filter((k) => k.tarih >= d.donem.bas && k.tarih <= d.donem.bit)
    .sort((a, b) => b.tarih.localeCompare(a.tarih) || b.olusturma - a.olusturma);
  const gunler = [...new Set(kayitlar.map((k) => k.tarih))];

  goster(sayfa.bugun,
    el('section', { class: `kart${d.bugunKalan < 0 ? ' asildi' : ''}` },
      el('h1', { class: 'gizli' }, 'Bugün'),
      el('div', {}, el('p', { class: 'ikincil' }, baslik),
        el('p', { class: 'bugun-tutar' }, lira(tutar)), el('p', { class: 'ikincil' }, aciklama)),
      el('div', { class: 'olcek', role: 'img', 'aria-label': `Bu dönemki paranın yüzde ${Math.round(oran * 100)} kadarı harcandı` },
        boyut(el('span'), 'width', oran)),
      el('div', { class: 'iki-uc' },
        el('span', {}, el('span', { class: 'ikincil' }, 'Kalan para '), el('strong', {}, tutarYaz(d.kalan))),
        el('span', {}, el('span', { class: 'ikincil' }, 'Maaşa '), el('strong', {}, `${d.kalanGun} gün`))),
      borcBilgisi(d, bugun)),
    ...hatirlatmalar(bugun),
    alsamKarti(bugun),
    kayitlar.length
      ? el('section', { class: 'kart' }, el('h2', {}, 'Bu dönemin kayıtları'),
        ...gunler.map((gun) => el('div', {},
          el('h3', { class: 'gun-basligi' }, gunAdi(gun, bugun)),
          el('ul', { class: 'liste' }, ...kayitlar.filter((k) => k.tarih === gun).map((k) => kayitSatiri(k))))))
      : el('p', { class: 'ikincil' }, 'Para harcadığın anda “Harcama ekle”ye dokun. Sınırın hemen güncellenir.'));
}

/* ---------- Özet ---------- */

function ozetCiz(bugun) {
  const { maasGunu } = veri.ayarlar;
  const donem = donemBul(ozetTarihi ?? bugun, maasGunu);
  const { toplam, satirlar } = kategoriOzeti(veri.kayitlar, donem);
  const git = (tarih) => { ozetTarihi = tarih; ozetCiz(yerelTarih()); };

  const limitler = donem.bit >= bugun ? limitDurumu(veri, bugun) : [];
  const limitSatiri = (id) => {
    const l = limitler.find((x) => x.kategori.id === id);
    return l ? el('span', { class: l.kalan < 0 ? 'hata' : 'ikincil' }, `Limit ${tutarYaz(l.limit)}, ${l.kalan < 0 ? `${tutarYaz(-l.kalan)} aştın` : `${tutarYaz(l.kalan)} kaldı`}`) : null;
  };
  const cubuk = (s) => el('details', { class: 'cubuk' },
    el('summary', {},
      el('span', { class: 'iki-uc' },
        el('span', {}, `${s.kategori.simge} ${s.kategori.ad}`), el('strong', {}, tutarYaz(s.tutar))),
      el('span', { class: 'iz', 'aria-hidden': 'true' }, boyut(el('span', { class: 'dolgu' }), 'width', s.tutar / satirlar[0].tutar)),
      limitSatiri(s.kategori.id)),
    el('div', { class: 'detay' },
      el('p', { class: 'ikincil' }, `${s.liste.length} kayıt, harcamanın yüzde ${Math.round((s.tutar / toplam) * 100)} kadarı`),
      el('ul', { class: 'liste' }, ...s.liste.sort((a, b) => b.tarih.localeCompare(a.tarih)).map((k) => kayitSatiri(k, kisaTarih(k.tarih))))));

  goster(sayfa.ozet,
    el('h1', {}, 'Para nereye gitti?'),
    el('div', { class: 'donem-sec' },
      el('button', { type: 'button', 'aria-label': 'Önceki dönem', onclick: () => git(gunEkle(donem.bas, -1)) }, '‹'),
      el('strong', {}, donemAdi(donem)),
      el('button', {
        type: 'button', 'aria-label': 'Sonraki dönem', disabled: donem.bit >= bugun, onclick: () => git(gunEkle(donem.bit, 1)),
      }, '›')),
    satirlar.length
      ? el('section', { class: 'kart' },
        el('div', {}, el('p', { class: 'ikincil' }, 'Toplam harcama'), el('p', { class: 'toplam' }, tutarYaz(toplam)),
          el('p', { class: 'ikincil' }, 'Sabit giderler ve borçlar dahil değil. Ayrıntı için kategoriye dokun.')),
        el('div', {}, ...satirlar.map(cubuk)))
      : el('p', { class: 'ikincil' }, 'Bu dönemde harcama kaydı yok.'));
}

/* ---------- Grafikler ---------- */

const HAFTA = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const HAFTA_KISA = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

function grafikCiz(bugun) {
  const { kayitlar, ayarlar: { maasGunu } } = veri;
  const baslik = el('h1', {}, 'Grafikler');
  if (!kayitlar.some((k) => k.tur === 'gider')) {
    goster(sayfa.grafik, baslik, el('p', { class: 'ikincil' }, 'Harcama yazdıkça grafikler burada oluşur.'));
    return;
  }
  const donem = donemBul(bugun, maasGunu);
  const gunluk = gunlukSeri(kayitlar, donem, bugun);
  const donemToplami = toplamTutar(gunluk);
  // Uygulamaya dönem ortasında başlandıysa ortalama, kayıt tutulan ilk günden sayılır.
  const ilkKayit = gunluk.find((g) => g.tutar > 0)?.tarih ?? bugun;
  const ilkGun = veri.baslangic?.tarih > donem.bas && ilkKayit > donem.bas ? ilkKayit : donem.bas;
  const ortalama = Math.round(donemToplami / (gunFarki(ilkGun, bugun) + 1));
  const donemler = sonDonemler(kayitlar, maasGunu, bugun, 6);
  const hafta = haftaGunleri(kayitlar, bugun);

  goster(sayfa.grafik, baslik,
    donemToplami > 0
      ? sutunGrafik({
        baslik: 'Bu dönem gün gün',
        noktalar: gunluk.map((g, i) => ({
          tutar: g.tutar, ad: gosterim(g.tarih, { day: 'numeric', month: 'long' }),
          eksen: gunluk.length <= 8 || i % 5 === 0 ? String(Number(g.tarih.slice(8))) : '',
        })),
        cizgi: { ad: 'Günlük ortalama', tutar: ortalama },
      })
      : el('section', { class: 'kart' }, el('h2', {}, 'Bu dönem gün gün'), el('p', { class: 'ikincil' }, 'Bu dönemde henüz harcama yok.')),
    sutunGrafik({
      baslik: 'Son 6 dönem',
      noktalar: donemler.map((d) => ({ tutar: d.tutar, ad: donemAdi(d.donem), eksen: gosterim(d.donem.bas, { month: 'short' }) })),
    }),
    sutunGrafik({
      baslik: 'Haftanın hangi günü harcıyorsun?',
      noktalar: hafta.map((tutar, i) => ({ tutar, ad: `${HAFTA[i]} ortalaması`, eksen: HAFTA_KISA[i] })),
    }),
    el('p', { class: 'ikincil' }, 'Bir sütuna dokununca tutarı üstte yazar.'));
}

/* ---------- Borçlar ---------- */

const oranYaz = (oran) => `%${tutarKutuya(oran)}`;

/** Avans hesabından para kullanmanın bedelini yazdıkça hesaplar. Bir şey kaydetmez. */
function avansHesaplayici() {
  const kutu = (deger, ornek) => el('input', { inputmode: 'decimal', autocomplete: 'off', value: deger, placeholder: ornek });
  const kayitli = veri.borclar.find((b) => b.tur === 'avans');
  const tutar = kutu('', '5.000');
  const oran = kutu(kayitli ? tutarKutuya(kayitli.oran) : '', '4,08');
  const gun = kutu('30', '30');
  const sonuc = el('div', { class: 'avans-sonuc', 'aria-live': 'polite' });
  const satir = (ad, deger) => el('div', { class: 'iki-uc' }, el('span', { class: 'ikincil' }, ad), el('strong', {}, tutarYaz(deger)));
  const hesapla = () => {
    const t = tutarOku(tutar.value);
    const o = tutarOku(oran.value.replace('%', ''));
    const g = /^\d{1,4}$/.test(gun.value.trim()) ? Number(gun.value) : 0;
    if (!t || !o || o > 10_000 || !g) {
      goster(sonuc, el('p', { class: 'ikincil' }, 'Tutarı, faizi ve gün sayısını yazınca bedelini görürsün.'));
      return;
    }
    const toplam = avansFaizi(t, o, g);
    const faiz = Math.round((toplam * 10) / 13);
    goster(sonuc, satir('Faiz', faiz), satir('Vergiler (KKDF ve BSMV)', toplam - faiz), satir(`${g} gün sonra ödeyeceğin`, t + toplam),
      el('p', {}, 'Bu parayı kullanmanın bedeli ', el('strong', {}, tutarYaz(toplam)), `, günde yaklaşık ${tutarYaz(avansFaizi(t, o, 1))}.`),
      el('button', { type: 'button', class: 'normal', onclick: () => borcAc(null, { tur: 'avans', kalan: t, oran: o }) }, 'Avans borcum olarak ekle'));
  };
  for (const k of [tutar, oran, gun]) k.addEventListener('input', hesapla);
  hesapla();
  return el('section', { class: 'kart' }, el('h2', {}, 'Avans hesap hesapla'),
    el('p', { class: 'ikincil' }, 'Avans hesap, ek hesap ve kredili mevduat hesabı aynı şeydir: hesabında para bitince bankanın kullandırdığı borç.'),
    el('label', { class: 'alan' }, 'Kullandığın tutar', el('span', { class: 'tutar-kutusu' }, el('span', { 'aria-hidden': 'true' }, '₺'), tutar)),
    el('div', { class: 'yan-yana' }, el('label', { class: 'alan' }, 'Aylık faiz (%)', oran), el('label', { class: 'alan' }, 'Kaç gün', gun)),
    sonuc);
}

function borcCiz(bugun) {
  const { borclar, borcEk, borcYontemi, ayarlar, sabitler } = veri;
  const acik = borclar.filter((b) => b.kalan > 0);
  const ekleDugmesi = el('button', { type: 'button', class: 'normal', onclick: () => borcAc() }, 'Borç ekle');
  const baslik = el('h1', {}, 'Borçlarımı nasıl kapatırım?');
  if (!borclar.length) {
    goster(sayfa.borc, baslik,
      el('section', { class: 'kart' },
        el('p', {}, 'Kredi kartı, kredi, avans hesap veya birine olan borcunu ekle. Uygulama hangi borcu önce kapatacağını ve ne zaman biteceğini hesaplasın.'),
        ekleDugmesi),
      avansHesaplayici());
    return;
  }

  const planlar = Object.fromEntries(Object.keys(YONTEMLER).map((y) => [y, borcPlani(acik, borcEk, y)]));
  const plan = planlar[borcYontemi];
  const yalnizAsgari = borcPlani(acik, 0, borcYontemi, false);
  const odeme = aylikOdeme(borclar, borcEk);
  const asgari = aylikOdeme(borclar, 0);
  const bosta = ayarlar.gelir - toplamTutar(sabitler) - asgari;
  const toplamBorc = acik.reduce((t, b) => t + b.kalan, 0);

  const borcNotu = 'Bu ödeme Bugün ekranındaki harcama sınırından kendiliğinden düşülür.';
  const donem = donemBul(bugun, ayarlar.maasGunu);
  const { planlanan, odenen, bekleyen } = borcAyrilan(veri, donem, null);
  const oneri = acik.length ? odemeOnerisi(veri, bugun) : null;
  const odenenYaz = (b) => {
    const tutar = toplamTutar(veri.borcOdemeleri.filter((o) => o.borcId === b.id && o.tarih >= donem.bas && o.tarih <= donem.bit));
    return tutar ? `, bu dönem ${tutarYaz(tutar)} ödendi` : '';
  };
  const planiUygula = () => {
    const eski = borcEk;
    const yaz = (tutar) => degistir((v) => ({ ...v, borcEk: tutar }));
    return yaz(oneri.ek).then((oldu) => { if (oldu) bildir('Plan uygulandı, günlük sınırın yenilendi.', { ad: 'Geri al', yap: () => yaz(eski) }); });
  };
  const oneriKarti = () => el('section', { class: 'kart' }, el('h2', {}, 'Sana önerilen plan'),
    oneri.ek > 0
      ? el('p', {}, 'Borçlara her ay ', el('strong', {}, `${tutarYaz(aylikOdeme(acik, oneri.ek))} öde`), `, günlük harcaman en çok `, el('strong', {}, `${lira(oneri.gunluk)} olsun`), '.')
      : el('p', {}, oneri.bosta <= 0 ? 'Sabit giderlerin ve en az ödemelerin gelirinin tamamını alıyor. Ek ödeme önermek doğru olmaz; önce bankanla taksitlendirme görüş ve sabit giderlerini azalt.'
        : `Şu anki harcamanla ek ödemeye para kalmıyor. En az ödemeleri aksatma ve günde en çok ${lira(oneri.gunluk)} harca.`),
    oneri.ek > 0 && oneri.plan ? el('p', {}, `Borcun ${oneri.plan.ay} ayda biter${plan && plan.ay > oneri.plan.ay ? `, şu anki planından ${plan.ay - oneri.plan.ay} ay erken` : ''}.`) : null,
    oneri.bosta > 0 ? el('p', { class: 'ikincil' }, oneri.yasam === null ? 'Henüz az kaydın var, bu bir ilk tahmin. Harcamalarını yazdıkça öneri sana göre değişir.'
      : `Kayıtlarına göre ayda yaklaşık ${lira(oneri.yasam)} harcıyorsun, öneri buna göre.`) : null,
    oneri.ek > 0 && oneri.ek !== borcEk ? el('button', { type: 'button', class: 'normal', onclick: planiUygula }, 'Bu planı uygula')
      : oneri.ek > 0 ? el('p', { class: 'ikincil' }, 'Bu planı kullanıyorsun.') : null);

  const ek = el('input', { inputmode: 'decimal', autocomplete: 'off', value: borcEk ? tutarKutuya(borcEk) : '', placeholder: '0' });
  const ekHata = hataYeri();
  const ekKaydet = (o) => {
    o.preventDefault();
    const tutar = ek.value.trim() === '' ? 0 : tutarOku(ek.value);
    if (tutar === null) { ekHata.textContent = 'Tutarı rakamla yaz. Örnek: 1.500'; return; }
    degistir((v) => ({ ...v, borcEk: tutar })).then((oldu) => { if (oldu) bildir('Plan güncellendi'); });
  };

  const borcSatiri = (b) => el('li', { class: 'borc-ogesi' }, el('button', { type: 'button', class: 'satir borc-satiri', onclick: () => borcAc(b) },
    el('span', { class: 'ad' }, b.ad,
      el('small', {}, b.kalan === 0 ? 'Bitti 🎉'
        : b.tur === 'avans' ? `Aylık faiz ${oranYaz(b.oran)}, vergilerle günde ${tutarYaz(avansFaizi(b.kalan, b.oran, 1))} işliyor${odenenYaz(b)}`
          : `Aylık faiz ${oranYaz(b.oran)}, asgari ${tutarYaz(b.asgari)}${b.gun ? `, son ödeme her ayın ${b.gun}. günü` : ''}${odenenYaz(b)}`)),
    el('span', { class: 'tutar' }, tutarYaz(b.kalan)),
    el('span', { class: 'olcek', 'aria-hidden': 'true' }, boyut(el('span'), 'width', 1 - Math.min(1, b.kalan / b.ilk)))),
  el('div', { class: b.tur === 'avans' && b.kalan > 0 ? 'yan-yana' : '' },
    b.kalan > 0 ? el('button', { type: 'button', class: 'normal', 'aria-label': `${b.ad} için ödeme yaz`, onclick: () => odemeAc(b) }, 'Ödeme yaptım') : null,
    b.tur === 'avans' ? el('button', { type: 'button', class: 'normal', 'aria-label': `${b.ad} hesabından kullandığın parayı yaz`, onclick: () => odemeAc(b, true) }, 'Para kullandım') : null));

  goster(sayfa.borc, baslik,
    el('section', { class: 'kart' },
      el('div', {}, el('p', { class: 'ikincil' }, 'Toplam borç'), el('p', { class: 'toplam' }, tutarYaz(toplamBorc)),
        !acik.length ? el('p', {}, 'Bütün borçların bitti. Tebrikler!')
          : plan ? el('p', {}, `Ayda ${tutarYaz(odeme)} ödersen `, el('strong', {}, `${ayAdi(bugun, plan.ay)} ayında`), ` biter (${plan.ay} ay).`)
            : el('p', { class: 'hata' }, `Ayda ${tutarYaz(odeme)} ödeyerek bu borç bitmiyor.`)),
      plan ? el('div', { class: 'iki-uc' }, el('span', { class: 'ikincil' }, 'Ödeyeceğin toplam faiz'), el('strong', {}, tutarYaz(plan.faiz))) : null,
      plan && yalnizAsgari && yalnizAsgari.ay > plan.ay
        ? el('p', { class: 'ikincil' }, `Yalnızca asgarileri ödesen ${yalnizAsgari.ay} ay sürer, ${tutarYaz(yalnizAsgari.faiz)} faiz ödersin.`) : null,
      plan && !yalnizAsgari ? el('p', { class: 'ikincil' }, 'Yalnızca asgarileri ödesen bu borç bitmez.') : null,
      planlanan ? el('p', { class: 'ikincil' }, bekleyen === 0 ? `Bu dönemki borç ödemelerini tamamladın: ${tutarYaz(odenen)}.`
        : `Bu dönem ödenecek: ${tutarYaz(bekleyen)}.`) : null),

    acik.length ? oneriKarti() : null,
    acik.length ? el('section', { class: 'kart' }, el('h2', {}, 'Borç danışmanına sor'),
      danismanSorulari((id) => danismanAc(danismanBagi, id)),
      el('button', { type: 'button', class: 'birincil', onclick: () => danismanAc(danismanBagi) }, 'Kendi sorunu yaz')) : null,

    el('section', { class: 'kart' }, el('h2', {}, 'Borçların'), el('ul', { class: 'liste' }, ...borclar.map(borcSatiri)),
      el('p', { class: 'ikincil' }, 'Ödeme yapınca “Ödeme yaptım”a dokun. Ekstre gelince borca dokunup kalan tutarı ekstredekiyle düzelt.'),
      acik.some((b) => b.tur === 'avans') ? el('p', { class: 'uyari' }, 'Maaşın avans hesabının bağlı olduğu hesaba yatıyorsa banka borcunu maaşından kendiliğinden keser. Kestiği tutarı “Ödeme yaptım” ile yaz.') : null,
      ekleDugmesi),
    avansHesaplayici(),

    acik.length ? el('form', { class: 'kart', novalidate: true, onsubmit: ekKaydet },
      el('h2', {}, 'Her ay fazladan ne ayırabilirsin?'),
      el('label', { class: 'alan' }, 'Asgariler dışında aylık ek ödeme',
        el('span', { class: 'tutar-kutusu' }, el('span', { 'aria-hidden': 'true' }, '₺'), ek),
        el('small', {}, bosta > 0
          ? `Sabit giderler ve asgarilerden sonra elinde ayda ${tutarYaz(bosta)} kalıyor. Yaşam masrafların da bunun içinde.`
          : 'Sabit giderler ve asgari ödemeler gelirinin tamamını alıyor.')),
      ekHata, el('button', { class: 'normal', type: 'submit' }, 'Planı hesapla'),
      el('p', { class: 'ikincil' }, borcNotu)) : null,

    acik.length > 1 ? el('section', { class: 'kart' }, el('h2', {}, 'Hangi sırayla?'),
      el('fieldset', { class: 'secim' }, el('legend', { class: 'gizli' }, 'Kapatma yöntemi'),
        ...Object.entries(YONTEMLER).map(([id, y]) => el('label', {},
          el('input', { type: 'radio', name: 'yontem', value: id, checked: id === borcYontemi, onchange: () => degistir((v) => ({ ...v, borcYontemi: id })) }),
          el('span', { class: 'yontem' }, el('strong', {}, y.ad), el('small', {}, y.aciklama),
            planlar[id] ? el('small', {}, `${planlar[id].ay} ay, ${tutarYaz(planlar[id].faiz)} faiz`) : null)))),
      plan ? el('ol', { class: 'sira' }, ...plan.sira.map((s) => el('li', {}, el('strong', {}, s.ad), ` ${ayAdi(bugun, s.ay)} ayında biter`))) : null) : null,

    acik.length ? el('section', { class: 'kart' }, el('h2', {}, 'Öneriler'),
      el('ul', { class: 'oneriler' }, ...onerilerUret(veri, bugun).map((m) => el('li', {}, m))),
      el('p', { class: 'ikincil' }, 'Yaklaşık hesaptır. Vergiler yalnızca avans hesapta eklenir; ücretler ve faiz değişikliği gerçek tutarı değiştirir. Finansal danışmanlık değildir.')) : null);
}

/* ---------- Ayarlar ---------- */

/** Danışman penceresinin uygulamadan istedikleri. */
const danismanBagi = {
  veri: () => veri,
  bugun: () => yerelTarih(),
  anahtarKaydet: (anahtar) => degistir((v) => ({ ...v, ai: anahtar ? { anahtar } : null })),
};

function ayarlarCiz(bugun) {
  const { ayarlar, sabitler } = veri;
  const gelirHata = hataYeri();
  const eldekiHata = hataYeri();
  const { kalan, borc } = durumHesapla(veri, bugun);

  const gelirKaydet = async (o) => {
    o.preventDefault();
    const f = gelirFormuOku();
    if (f.hata) { gelirHata.textContent = f.hata; return; }
    // Maaş günü değişince dönem de değişir; kalan para aynı kalsın diye hesap bugünden yeniden başlar.
    const oldu = await degistir((v) => ({
      ...v, ayarlar: f.ayarlar,
      baslangic: f.ayarlar.maasGunu === v.ayarlar.maasGunu ? v.baslangic
        : { tarih: bugun, zaman: Date.now(), tutar: durumHesapla(v, bugun).kalan, borcDahil: true },
    }));
    if (oldu) bildir('Gelir bilgisi kaydedildi');
  };
  const eldekiKaydet = async (o) => {
    o.preventDefault();
    const tutar = tutarOku($('eldeki').value);
    if (tutar === null) { eldekiHata.textContent = 'Tutarı rakamla yaz. Örnek: 5.000'; return; }
    if (await degistir((v) => ({ ...v, baslangic: { tarih: bugun, zaman: Date.now(), tutar, borcDahil: false } }))) bildir('Kalan para güncellendi');
  };
  const limitHata = hataYeri();
  const limitKaydet = async (o) => {
    o.preventDefault();
    const limitler = {};
    for (const k of KATEGORILER) {
      const yazi = $(`limit-${k.id}`).value.trim();
      const tutar = yazi === '' ? 0 : tutarOku(yazi);
      if (tutar === null) { limitHata.textContent = `${k.ad} limitini rakamla yaz. Örnek: 3.000`; return; }
      if (tutar) limitler[k.id] = tutar;
    }
    if (await degistir((v) => ({ ...v, limitler }))) bildir('Limitler kaydedildi');
  };
  const hizliSatiri = (h) => el('div', { class: 'sabit' },
    el('span', { class: 'ad' }, `${kategoriBul(h.kategori).simge} ${h.ad}`), el('span', { class: 'tutar' }, tutarYaz(h.tutar)),
    el('button', {
      type: 'button', class: 'yazi-dugme', 'aria-label': `${h.ad} hızlı kaydını sil`,
      onclick: () => yazilanlariKoru(() => degistir((v) => ({ ...v, hizli: v.hizli.filter((x) => x.id !== h.id) }))),
    }, 'Sil'));
  const sifreDegistir = async (eski, yeni) => {
    await kuyruk;
    try {
      await kasaAc(kasaOku().deger, eski);
    } catch {
      return 'Şimdiki şifren yanlış.';
    }
    const yeniOturum = await oturumOlustur(oturum.ad, yeni);
    kasaYaz(await kasaKapat(veri, yeniOturum));
    oturum = yeniOturum;
    ayarlarCiz(yerelTarih());
    bildir('Şifren değişti. Eski yedekler eski şifrenle açılır.');
    return null;
  };

  goster(sayfa.ayarlar,
    el('h1', {}, 'Ayarlar'),
    el('form', { class: 'kart', novalidate: true, onsubmit: gelirKaydet },
      el('h2', {}, 'Gelir'), tutarAlani('Aylık net gelir', 'gelir', tutarKutuya(ayarlar.gelir)),
      maasGunuAlani(ayarlar.maasGunu), gelirHata,
      el('button', { class: 'normal', type: 'submit' }, 'Geliri kaydet')),
    sabitGiderler(sabitler, (f) => degistir((v) => ({ ...v, sabitler: f(v.sabitler) }))),
    toplamTutar(sabitler) >= ayarlar.gelir
      ? el('p', { class: 'hata' }, 'Sabit giderlerin gelirinin tamamını alıyor. Harcamaya para kalmıyor.') : null,
    el('form', { class: 'kart', novalidate: true, onsubmit: limitKaydet },
      el('h2', {}, 'Kategori limitleri'),
      el('p', { class: 'ikincil' }, 'Bir dönemde en çok ne kadar harcamak istiyorsun? Yüzde 80 dolunca uyarılırsın. Limit istemediğini boş bırak.'),
      ...KATEGORILER.map((k) => el('label', { class: 'limit-satiri' }, el('span', {}, `${k.simge} ${k.ad}`),
        el('span', { class: 'tutar-kutusu' }, el('span', { 'aria-hidden': 'true' }, '₺'),
          el('input', { id: `limit-${k.id}`, inputmode: 'decimal', autocomplete: 'off', value: veri.limitler[k.id] ? tutarKutuya(veri.limitler[k.id]) : '' })))),
      limitHata, el('button', { class: 'normal', type: 'submit' }, 'Limitleri kaydet')),
    el('section', { class: 'kart' }, el('h2', {}, 'Hızlı kayıtlar'),
      el('p', { class: 'ikincil' }, veri.hizli.length ? 'Bugün ekranında tek dokunuşla eklenirler.'
        : 'Harcama yazarken “Hızlı kayıtlara ekle”yi işaretlersen o harcama Bugün ekranında tek dokunuşluk düğme olur.'),
      veri.hizli.length ? el('div', {}, ...veri.hizli.map(hizliSatiri)) : null),
    yapayZekaKarti(danismanBagi),
    el('form', { class: 'kart', novalidate: true, onsubmit: eldekiKaydet },
      el('h2', {}, 'Kalan parayı düzelt'),
      el('p', { class: 'ikincil' }, `Uygulamaya göre borç ödemelerin için ayrılan ${tutarYaz(borc.bekleyen)} ile birlikte elinde ${tutarYaz(kalan + borc.bekleyen)} olmalı. Gerçekte farklıysa doğrusunu yaz; kayıtların silinmez.`),
      tutarAlani('Maaş gününe kadar harcayabileceğin para', 'eldeki', '', ELDEKI_ACIKLAMA), eldekiHata,
      el('button', { class: 'normal', type: 'submit' }, 'Kalan parayı güncelle')),
    el('section', { class: 'kart' }, el('h2', {}, 'Yedek'),
      el('p', { class: 'ikincil' }, 'Kayıtlar yalnızca bu telefonda durur. Uygulamayı ana ekrandan silersen onlar da silinebilir; ara sıra yedek al. Yedek dosyası da şifrenle kilitlidir; yapay zekâ anahtarın varsa o da içindedir.'),
      el('button', { type: 'button', class: 'normal', onclick: yedekVer }, 'Yedek al'),
      el('label', { class: 'normal yedek-sec' }, 'Yedekten geri yükle', yedekGirdisi())),
    el('section', { class: 'kart' }, el('h2', {}, `Hesap: ${oturum.ad}`),
      el('p', { class: 'ikincil' }, 'Uygulama 5 dakika arka planda kalınca kendiliğinden kilitlenir.'),
      sifreDegistirFormu(sifreDegistir),
      el('button', { type: 'button', class: 'normal', onclick: async () => { await kuyruk; kilitle(); } }, 'Çıkış yap')),
    el('p', { class: 'ikincil surum' }, `Sürüm ${SURUM}`));
}

async function yedekVer() {
  // Saklanan şifreli kopya verilir; dosyayı ele geçiren biri şifre olmadan okuyamaz.
  const { deger } = kasaOku();
  const dosya = new File([JSON.stringify(deger)], `butce-yedek-${yerelTarih()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [dosya] })) {
    try {
      await navigator.share({ files: [dosya] });
      yedekAlindi();
      return;
    } catch (h) {
      if (h.name === 'AbortError') return; // Paylaşım penceresi kapatıldı
    }
  }
  const adres = URL.createObjectURL(dosya);
  const bag = el('a', { href: adres, download: dosya.name });
  document.body.append(bag);
  bag.click();
  bag.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 60_000);
  yedekAlindi();
}
const yedekAlindi = () => yazilanlariKoru(() => degistir((v) => ({ ...v, yedek: { tarih: yerelTarih(), ertele: null } })))
  .then((oldu) => { if (oldu) bildir('Yedek alındı'); });

function yedekGirdisi() {
  const yukleyici = async (o) => {
    const [dosya] = o.target.files;
    if (!dosya) return;
    let yedek;
    try {
      yedek = yedekOku(await dosya.text());
    } catch {
      bildir('Bu dosya geçerli bir bütçe yedeği değil.');
      return;
    } finally {
      o.target.value = ''; // Aynı dosya yeniden seçilebilsin
    }
    if (oturum && !confirm('Şu anki kayıtların yerine yedektekiler gelecek. Devam edilsin mi?')) return;
    if (yedek.kasa) {
      await kuyruk;
      try {
        kasaDegistir(yedek.kasa);
      } catch {
        bildir('Yedek yüklenemedi. Telefonun depolama alanı dolu olabilir.');
        return;
      }
      kilitle(); // Yedeğin kendi şifresiyle giriş istenir
    } else if (oturum) {
      if (await degistir(() => yedek.veri)) bildir('Yedek yüklendi');
    } else {
      // Şifresiz eski yedek: önce hesap oluşturulur, sonra şifrelenir.
      kayitCiz(kapi, { eskiKayit: true, yedekGirdisi, olustur: async (ad, sifre) => { await hesapAc(ad, sifre, yedek.veri); return null; } });
    }
  };
  return el('input', { type: 'file', accept: '.json,application/json', class: 'gizli', onchange: yukleyici });
}

/* ---------- Harcama penceresi ---------- */

const pencere = $('kayit-penceresi');
const form = $('kayit-formu');
let duzenlenen = null; // Penceresi açık olan mevcut kayıt

$('kategori-alani').append(...KATEGORILER.map((k) => el('label', {},
  el('input', { type: 'radio', name: 'kategori', value: k.id }),
  el('span', {}, el('span', { class: 'simge', 'aria-hidden': 'true' }, k.simge), k.ad))));

const EN_COK_HIZLI = 12;
function turuUygula() {
  const gelir = form.elements.tur.value === 'gelir';
  $('kategori-alani').hidden = gelir;
  $('hizli-alani').hidden = gelir;
  const limit = !gelir && veri && limitDurumu(veri, yerelTarih()).find((l) => l.kategori.id === form.elements.kategori.value);
  $('kayit-limit').hidden = !limit;
  $('kayit-limit').textContent = limit ? limitYazisi(limit) : '';
}
form.addEventListener('change', turuUygula);

function kayitAc(kayit = null) {
  duzenlenen = kayit;
  form.reset();
  $('kayit-baslik').textContent = kayit ? 'Kaydı düzenle' : 'Harcama ekle';
  $('kayit-hata').textContent = '';
  $('kayit-sil').hidden = !kayit;
  const bugun = yerelTarih();
  $('kayit-tarih').max = bugun;
  $('kayit-tarih').value = kayit?.tarih ?? bugun;
  if (kayit) {
    form.elements.tur.value = kayit.tur;
    if (kayit.kategori) form.elements.kategori.value = kayit.kategori;
    $('kayit-tutar').value = tutarKutuya(kayit.tutar);
    $('kayit-not').value = kayit.not;
  }
  turuUygula();
  pencere.showModal();
  $('kayit-tutar').focus();
}

/** Kaydet düğmesine iki kez basılırsa kayıt iki kez eklenmesin. */
function birKez(is) {
  let suruyor = false;
  return async (o) => {
    o.preventDefault();
    if (suruyor) return;
    suruyor = true;
    try { await is(); } finally { suruyor = false; }
  };
}
const YER_YOK = 'Kaydedilemedi. Telefonun depolama alanı dolu olabilir.';

form.addEventListener('submit', birKez(async () => {
  const hata = (m) => { $('kayit-hata').textContent = m; };
  const tur = form.elements.tur.value;
  const tutar = tutarOku($('kayit-tutar').value);
  const kategori = tur === 'gider' ? form.elements.kategori.value : null;
  const tarih = $('kayit-tarih').value;
  if (!tutar) { hata('Tutarı yaz. Örnek: 125,50'); $('kayit-tutar').focus(); return; }
  if (tur === 'gider' && !kategori) { hata('Bir kategori seç.'); return; }
  if (!tarihGecerli(tarih) || tarih > yerelTarih()) { hata('Bugün veya daha önceki bir tarih seç.'); return; }

  const eski = duzenlenen;
  const not = $('kayit-not').value.trim();
  const hizliAd = not || (kategori && kategoriAdi(kategori));
  const hizliIstendi = tur === 'gider' && $('kayit-hizli').checked;
  const hizliVar = (v) => v.hizli.some((h) => h.ad === hizliAd && h.tutar === tutar && h.kategori === kategori);
  if (hizliIstendi && !hizliVar(veri) && veri.hizli.length >= EN_COK_HIZLI) {
    hata(`En çok ${EN_COK_HIZLI} hızlı kayıt olabilir. Ayarlar'dan birini sil.`);
    return;
  }
  const kayit = {
    id: eski?.id ?? yeniId(), tur, tutar, kategori, not, tarih,
    olusturma: eski?.olusturma ?? Date.now(),
  };
  const oldu = await degistir((v) => ({
    ...v, kayitlar: eski ? v.kayitlar.map((k) => (k.id === kayit.id ? kayit : k)) : [...v.kayitlar, kayit],
    hizli: hizliIstendi && !hizliVar(v) ? [...v.hizli, { id: yeniId(), ad: hizliAd, tutar, kategori }] : v.hizli,
  }));
  // Saklanamazsa pencere açık kalır, yazılanlar kaybolmaz.
  if (!oldu) { hata(YER_YOK); return; }
  pencere.close();
  // "Eldeki para" girilmeden önceki harcamalar o tutardan zaten düşmüş sayılır.
  const oncesi = veri?.baslangic && tarih < veri.baslangic.tarih;
  bildir(`${tutarYaz(tutar)} kaydedildi.${oncesi ? ' Başlangıçtan önceki bir gün olduğu için kalan paranı değiştirmez.' : ''} ${veri && tur === 'gider' ? limitUyarisi(kategori) : ''}`);
}));

async function kayitSil(silinen) {
  if (await degistir((v) => ({ ...v, kayitlar: v.kayitlar.filter((k) => k.id !== silinen.id) }))) {
    bildir('Kayıt silindi', { ad: 'Geri al', yap: () => degistir((v) => ({ ...v, kayitlar: [...v.kayitlar, silinen] })) });
  }
}
$('kayit-sil').addEventListener('click', () => {
  pencere.close();
  kayitSil(duzenlenen);
});
$('kayit-kapat').addEventListener('click', () => pencere.close());

/* ---------- Sabit gider penceresi ---------- */

const sabitPencere = $('sabit-penceresi');
let sabitIsi = null; // { sabit, degisti }

function sabitAc(sabit, degisti) {
  sabitIsi = { sabit, degisti };
  $('sabit-formu').reset();
  $('sabit-baslik').textContent = sabit ? 'Sabit gideri düzenle' : 'Sabit gider ekle';
  $('sabit-hata').textContent = '';
  $('sabit-sil').hidden = !sabit;
  if (sabit) {
    $('sabit-ad').value = sabit.ad;
    $('sabit-tutar').value = tutarKutuya(sabit.tutar);
    $('sabit-gun').value = sabit.gun ?? '';
  }
  sabitPencere.showModal();
  $(sabit ? 'sabit-tutar' : 'sabit-ad').focus();
}

$('sabit-formu').addEventListener('submit', birKez(async () => {
  const hata = (m) => { $('sabit-hata').textContent = m; };
  const { sabit: eski, degisti } = sabitIsi;
  const ad = $('sabit-ad').value.trim();
  const tutar = tutarOku($('sabit-tutar').value);
  const gunMetni = $('sabit-gun').value.trim();
  const gun = gunMetni === '' ? null : /^\d{1,2}$/.test(gunMetni) ? Number(gunMetni) : 0;
  if (!ad) { hata('Giderin adını yaz. Örnek: Kira'); return; }
  if (!tutar) { hata('Aylık tutarı yaz. Örnek: 15.000'); return; }
  if (gun !== null && (gun < 1 || gun > 31)) { hata('Ödeme günü 1 ile 31 arasında olmalı. Bilmiyorsan boş bırak.'); return; }
  const sabit = { id: eski?.id ?? yeniId(), ad, tutar, gun, odenen: eski?.odenen ?? null };
  const oldu = await yazilanlariKoru(() => degisti((l) => (eski ? l.map((s) => (s.id === sabit.id ? sabit : s)) : [...l, sabit])));
  if (oldu === false) { hata(YER_YOK); return; }
  sabitPencere.close();
}));
$('sabit-sil').addEventListener('click', () => {
  const { sabit, degisti } = sabitIsi;
  sabitPencere.close();
  yazilanlariKoru(() => degisti((l) => l.filter((s) => s.id !== sabit.id)));
});
$('sabit-kapat').addEventListener('click', () => sabitPencere.close());

/* ---------- Borç ödemesi penceresi ---------- */

const odemePencere = $('odeme-penceresi');
let odemeIsi = null; // { borc, kullanim: avans hesaptan yeni para kullanıldı mı }

function odemeNotu() {
  const { borc, kullanim } = odemeIsi;
  if (!kullanim) {
    return `Kalan borç ${tutarYaz(borc.kalan)}. Yazdığın ödeme bundan düşülür. Planladığın ödeme harcama sınırından zaten ayrıldı; ondan fazlasını ödersen sınırın fazlası kadar azalır.`;
  }
  const tutar = tutarOku($('odeme-tutar').value);
  return `${tutar ? `Bu parayı 30 günde geri yatırırsan ${tutarYaz(avansFaizi(tutar, borc.oran, 30))} faiz ödersin. ` : ''}Bu para yeni borçtur, harcama sınırını artırmaz.`;
}
function odemeAc(borc, kullanim = false, tutar = null) {
  odemeIsi = { borc, kullanim };
  $('odeme-baslik').textContent = kullanim ? borc.ad : `${borc.ad} ödemesi`;
  $('odeme-yazi').textContent = kullanim ? 'Ne kadar kullandın?' : 'Ne kadar ödedin?';
  $('odeme-kaydet').textContent = kullanim ? 'Borcuma ekle' : 'Ödemeyi kaydet';
  $('odeme-tutar').value = kullanim ? '' : tutarKutuya(tutar ?? (enAzOdeme(borc) || borc.kalan));
  $('odeme-not').textContent = odemeNotu();
  $('odeme-hata').textContent = '';
  odemePencere.showModal();
  $('odeme-tutar').select();
}
$('odeme-tutar').addEventListener('input', () => { $('odeme-not').textContent = odemeNotu(); });
$('odeme-formu').addEventListener('submit', birKez(async () => {
  const hata = (m) => { $('odeme-hata').textContent = m; };
  const { borc: { id, ad, kalan, ilk }, kullanim } = odemeIsi;
  const tutar = tutarOku($('odeme-tutar').value);
  if (!tutar) { hata(`${kullanim ? 'Kullandığın' : 'Ödediğin'} tutarı yaz. Örnek: 2.500`); return; }
  if (!kullanim && tutar > kalan) { hata(`Kalan borçtan fazla yazdın. En çok ${tutarYaz(kalan)} yazabilirsin.`); return; }
  if (kullanim && kalan + tutar > EN_BUYUK_TUTAR) { hata('Bu tutar çok büyük.'); return; }
  const kalaniOynat = (v, fark, yeniIlk = null) => v.borclar.map((b) => (b.id === id
    ? { ...b, kalan: b.kalan + fark, ilk: yeniIlk ?? Math.max(b.ilk, b.kalan + fark) } : b));
  if (kullanim) {
    if (!await degistir((v) => ({ ...v, borclar: kalaniOynat(v, tutar) }))) { hata(YER_YOK); return; }
    odemePencere.close();
    bildir(`${ad} borcun ${tutarYaz(kalan + tutar)} oldu.`, { ad: 'Geri al', yap: () => degistir((v) => ({ ...v, borclar: kalaniOynat(v, -tutar, ilk) })) });
    return;
  }
  const odeme = { id: yeniId(), borcId: id, tutar, tarih: yerelTarih(), olusturma: Date.now() };
  const oldu = await degistir((v) => ({ ...v, borclar: kalaniOynat(v, -tutar), borcOdemeleri: [...v.borcOdemeleri, odeme] }));
  if (!oldu) { hata(YER_YOK); return; }
  odemePencere.close();
  bildir(tutar === kalan ? `${ad} bitti, tebrikler! 🎉` : `${tutarYaz(tutar)} ödeme yazıldı.`, {
    ad: 'Geri al',
    yap: () => degistir((v) => ({ ...v, borclar: kalaniOynat(v, tutar), borcOdemeleri: v.borcOdemeleri.filter((o) => o.id !== odeme.id) })),
  });
}));
$('odeme-kapat').addEventListener('click', () => odemePencere.close());

/* ---------- Borç penceresi ---------- */

const borcPencere = $('borc-penceresi');
let duzenlenenBorc = null;

const borcTuru = () => $('borc-formu').elements['borc-tur'].value;

/** Türe göre soruları ve avans hesabın bedelini yazar. */
function borcFormuYaz() {
  const avans = borcTuru() === 'avans';
  $('borc-kalan-yazi').textContent = avans ? 'Şu an kullandığın tutar' : 'Kalan borç';
  $('borc-asgari-yazi').textContent = avans ? 'Her ay ödeyeceğin' : 'Aylık en az ödeme';
  $('borc-ad').placeholder = avans ? 'Avans hesap' : 'Örn. Kredi kartı';
  $('borc-asgari').placeholder = avans ? 'İsteğe bağlı' : '';
  $('borc-oran').placeholder = avans ? '4,08' : '0';
  $('borc-gun-alani').hidden = avans; // Avans hesabın zorunlu ödeme günü yoktur
  $('borc-not').textContent = avans
    ? 'Tutarı, bankanın uygulamasında eksi görünen bakiyeden yaz. Faizi avans hesap ayrıntısında bulursun; vergileri uygulama ekler. Aylık ödemeyi boş bırakırsan en az faizi kadar ayrılır. Taksitli avans kullandıysan soldaki türü seç.'
    : 'Faizi kart ekstrende veya kredi sözleşmende bulursun. Birine olan faizsiz borçta boş bırak.';
  const kalan = tutarOku($('borc-kalan').value);
  const oran = tutarOku($('borc-oran').value.replace('%', ''));
  $('borc-maliyet').textContent = avans && kalan && oran && oran <= 10_000
    ? `Bu borca günde ${tutarYaz(avansFaizi(kalan, oran, 1))}, ayda ${tutarYaz(avansFaizi(kalan, oran, 30))} faiz işler (vergiler dahil).` : '';
}
$('borc-formu').addEventListener('input', borcFormuYaz);

function borcAc(borc = null, taslak = null) {
  duzenlenenBorc = borc;
  $('borc-formu').reset();
  $('borc-baslik').textContent = borc ? 'Borcu güncelle' : 'Borç ekle';
  $('borc-hata').textContent = '';
  $('borc-sil').hidden = !borc;
  const dolu = borc ?? taslak;
  if (dolu) {
    $('borc-formu').elements['borc-tur'].value = dolu.tur;
    $('borc-ad').value = dolu.ad ?? '';
    $('borc-kalan').value = tutarKutuya(dolu.kalan);
    $('borc-oran').value = tutarKutuya(dolu.oran);
    $('borc-asgari').value = dolu.asgari ? tutarKutuya(dolu.asgari) : '';
    $('borc-gun').value = dolu.gun ?? '';
  }
  borcFormuYaz();
  borcPencere.showModal();
  $(borc ? 'borc-kalan' : 'borc-ad').focus();
}

$('borc-formu').addEventListener('submit', birKez(async () => {
  const hata = (m) => { $('borc-hata').textContent = m; };
  const tur = borcTuru();
  const avans = tur === 'avans';
  const ad = $('borc-ad').value.trim() || (avans ? 'Avans hesap' : '');
  const kalan = tutarOku($('borc-kalan').value);
  const oranMetni = $('borc-oran').value.replace('%', '').trim();
  const oran = oranMetni === '' ? 0 : tutarOku(oranMetni); // "4,25" -> 425
  const asgari = avans && $('borc-asgari').value.trim() === '' ? 0 : tutarOku($('borc-asgari').value);
  const gunMetni = $('borc-gun').value.trim();
  const gun = avans || gunMetni === '' ? null : /^\d{1,2}$/.test(gunMetni) ? Number(gunMetni) : 0;
  const eski = duzenlenenBorc;
  if (!ad) { hata('Borcun adını yaz. Örnek: Kredi kartı'); return; }
  if (kalan === null || (!eski && kalan === 0)) { hata(`${avans ? 'Kullandığın tutarı' : 'Kalan borcu'} yaz. Örnek: 20.000`); return; }
  if (oran === null || oran > 10_000 || (avans && oran === 0)) { hata('Aylık faizi yüzde olarak yaz. Örnek: 4,25'); return; }
  if (asgari === null || (!avans && asgari === 0)) { hata(avans ? 'Aylık ödemeyi rakamla yaz veya boş bırak.' : 'Her ay ödediğin en az tutarı yaz.'); return; }
  if (gun !== null && (gun < 1 || gun > 31)) { hata('Son ödeme günü 1 ile 31 arasında olmalı. Bilmiyorsan boş bırak.'); return; }
  const borc = { id: eski?.id ?? yeniId(), ad, tur, ilk: Math.max(eski?.ilk ?? 0, kalan), kalan, oran, asgari, gun };
  const oldu = await degistir((v) => ({
    ...v, borclar: eski ? v.borclar.map((b) => (b.id === borc.id ? borc : b)) : [...v.borclar, borc],
  }));
  if (!oldu) { hata(YER_YOK); return; }
  borcPencere.close();
  bildir(kalan === 0 ? `${ad} bitti, tebrikler!` : `${ad} kaydedildi. Aylık ödemesi harcama sınırından düşüldü.`);
}));

$('borc-sil').addEventListener('click', async () => {
  const silinen = duzenlenenBorc;
  borcPencere.close();
  if (await degistir((v) => ({ ...v, borclar: v.borclar.filter((b) => b.id !== silinen.id) }))) {
    bildir('Borç silindi', { ad: 'Geri al', yap: () => degistir((v) => ({ ...v, borclar: [...v.borclar, silinen] })) });
  }
});
$('borc-kapat').addEventListener('click', () => borcPencere.close());

/* ---------- Çizim ve gezinme ---------- */

function ciz() {
  const acik = veri?.ayarlar != null;
  cizilenGun = yerelTarih();
  kapi.hidden = acik;
  sayfalar.hidden = !acik;
  $('sekmeler').hidden = !acik;
  if (!acik) {
    $('ekle').hidden = true;
    if (oturum) kurulumCiz();
    else girisEkrani();
    kapi.scrollTop = 0;
    return;
  }
  kapi.replaceChildren(); // Şifre kutuları ekranda kalmasın; aynı kimlikli alanlar çakışmasın
  bugunCiz(cizilenGun);
  ozetCiz(cizilenGun);
  grafikCiz(cizilenGun);
  borcCiz(cizilenGun);
  ayarlarCiz(cizilenGun);
  sekmeSec(sekme);
}

let sekme = 'bugun';
const sekmeDugmeleri = [...document.querySelectorAll('#sekmeler [data-sekme]')];

function sekmeSec(yeni) {
  sekme = yeni;
  for (const d of sekmeDugmeleri) {
    if (d.dataset.sekme === yeni) d.setAttribute('aria-current', 'page');
    else d.removeAttribute('aria-current');
  }
  $('ekle').hidden = yeni !== 'bugun' && yeni !== 'ozet';
}

function sekmeyeGit(ad, kayarak = true) {
  const yavas = kayarak && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  sayfalar.scrollTo({ left: SEKMELER.indexOf(ad) * sayfalar.clientWidth, behavior: yavas ? 'smooth' : 'instant' });
}

// Kaydırmayı tarayıcı yapar (CSS scroll-snap), burada yalnızca alttaki çizgi ve seçili sekme izlenir.
let durulma;
function kaydirildi() {
  if (sayfalar.hidden || !sayfalar.clientWidth) return;
  const konum = sayfalar.scrollLeft / sayfalar.clientWidth;
  $('sekmeler').style.setProperty('--konum', konum);
  const yeni = SEKMELER[Math.max(0, Math.min(SEKMELER.length - 1, Math.round(konum)))];
  if (yeni !== sekme) sekmeSec(yeni);
  // Görünmeyen sayfalar klavye ve ekran okuyucuya kapatılır. Açılan sayfa hemen, kapananlar kaydırma bitince.
  sayfa[sekme].inert = false;
  clearTimeout(durulma);
  durulma = setTimeout(() => { for (const [ad, s] of Object.entries(sayfa)) s.inert = ad !== sekme; }, 150);
}
sayfalar.addEventListener('scroll', kaydirildi, { passive: true });
new ResizeObserver(kaydirildi).observe(sayfalar);

// Alt menüde parmağı gezdirince sayfalar parmağı izler; bırakınca en yakın sekmede durur.
const menu = $('sekmeler');
let gezi = null; // { id, basX, hedef, suruyor }
let geziBitti = false;
const menuKonumu = (x) => {
  const ilk = sekmeDugmeleri[0].getBoundingClientRect();
  return Math.max(0, Math.min(SEKMELER.length - 1, (x - ilk.left) / ilk.width - 0.5));
};
function geziAdimi() {
  if (!gezi?.suruyor) return;
  const simdi = sayfalar.scrollLeft / sayfalar.clientWidth;
  const fark = gezi.hedef - simdi;
  sayfalar.scrollLeft = (Math.abs(fark) < 0.004 ? gezi.hedef : simdi + fark * 0.35) * sayfalar.clientWidth;
  requestAnimationFrame(geziAdimi);
}
menu.addEventListener('pointerdown', (o) => {
  geziBitti = false;
  if (o.isPrimary && o.button === 0) gezi = { id: o.pointerId, basX: o.clientX, hedef: 0, suruyor: false };
});
menu.addEventListener('pointermove', (o) => {
  if (gezi?.id !== o.pointerId) return;
  if (!gezi.suruyor) {
    if (Math.abs(o.clientX - gezi.basX) < 8) return; // Küçük oynamalar dokunma sayılır
    gezi.suruyor = true;
    menu.setPointerCapture(o.pointerId);
    menu.classList.add('geziliyor');
    sayfalar.style.scrollSnapType = 'none'; // Yoksa tarayıcı her adımda en yakın sayfaya çeker
    requestAnimationFrame(geziAdimi);
  }
  gezi.hedef = menuKonumu(o.clientX);
});
function geziyiBitir(o) {
  if (gezi?.id !== o.pointerId) return;
  const { suruyor, hedef } = gezi;
  gezi = null;
  if (!suruyor) return;
  geziBitti = true; // Ardından gelen tıklama sekme seçmesin
  menu.classList.remove('geziliyor');
  const ad = SEKMELER[Math.round(hedef)];
  sekmeyeGit(ad);
  const son = Date.now() + 700;
  const otur = () => {
    if (gezi?.suruyor) return;
    const kalan = Math.abs(sayfalar.scrollLeft - SEKMELER.indexOf(ad) * sayfalar.clientWidth);
    if (kalan > 1 && Date.now() < son) { setTimeout(otur, 50); return; }
    if (kalan > 1) sekmeyeGit(ad, false);
    sayfalar.style.scrollSnapType = '';
  };
  setTimeout(otur, 50);
}
menu.addEventListener('pointerup', geziyiBitir);
menu.addEventListener('pointercancel', geziyiBitir);

menu.addEventListener('click', (o) => {
  if (geziBitti) { geziBitti = false; return; }
  const ad = o.target.closest('[data-sekme]')?.dataset.sekme;
  if (!ad) return;
  if (ad === sekme) sayfa[ad].scrollTo({ top: 0, behavior: 'smooth' });
  else sekmeyeGit(ad);
});
$('ekle').addEventListener('click', () => kayitAc());

let gizlendi = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { gizlendi = Date.now(); return; }
  navigator.serviceWorker?.getRegistration().then((k) => k?.update()).catch(() => {}); // İnternet yoksa sessizce geçer
  if (oturum && gizlendi && Date.now() - gizlendi > KILIT_SURESI) kilitle();
  // Uygulama arka planda açık kalıp gün değişirse yeni günün sınırını göster.
  else if (veri?.ayarlar && cizilenGun !== yerelTarih()) ciz();
});
// Kayıtlar başka bir sekmede değiştiyse eskisini üstüne yazmamak için kilitle.
addEventListener('storage', (o) => { if (oturum && (o.key === KASA || o.key === null)) kilitle(); });

ciz();

if ('serviceWorker' in navigator) {
  const ilkKurulum = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (ilkKurulum) return;
    // Giriş ekranında henüz bir şey yazılmadıysa yeni sürüm hemen açılır; yoksa kullanıcı seçer.
    const bos = !oturum && !document.activeElement?.matches('input') && ![...kapi.querySelectorAll('input[type=password]')].some((k) => k.value);
    if (bos) location.reload();
    else bildir('Yeni sürüm hazır.', { ad: 'Şimdi aç', yap: async () => { await kuyruk; location.reload(); } });
  });
}
