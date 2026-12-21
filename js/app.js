import {
  KATEGORILER, tutarOku, tutarYaz, tutarKutuya, yerelTarih, tarihGecerli, gunEkle, gunFarki,
  donemBul, durumHesapla, kategoriOzeti, aylikOdeme, gunlukSeri, sonDonemler, haftaGunleri,
} from './hesap.js';
import {
  KASA, bosVeri, dogrula, yeniId, kasaOku, kasaYaz, kasaSil, kasaDegistir, oncekiVar, oncekiSil, oncekineDon,
  acikVeriOku, acikVeriSil, yedekOku,
} from './depo.js';
import { oturumOlustur, kasaAc, kasaKapat } from './kasa.js';
import { YONTEMLER, borcPlani, onerilerUret } from './borc.js';
import { $, el, goster, boyut, hataYeri, bildir, bildirimSil, gosterim, kisaTarih, donemAdi, gunAdi, ayAdi } from './dom.js';
import { sutunGrafik } from './grafik.js';
import { kayitCiz, girisCiz, sifreDegistirFormu } from './giris.js';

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

function kayitSatiri(k, altYazi) {
  const gelir = k.tur === 'gelir';
  const kategori = KATEGORILER.find((c) => c.id === k.kategori);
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

const ELDEKI_ACIKLAMA = 'Hesabındaki ve cebindeki para. Maaşa kadar ödeyeceğin fatura ve borçları düşerek yaz.';

function gelirFormuOku() {
  const gelir = tutarOku($('gelir').value);
  if (!gelir) return { hata: 'Aylık gelirini yaz. Örnek: 45.000' };
  const gunMetni = $('maas-gunu').value.trim();
  const maasGunu = /^\d{1,2}$/.test(gunMetni) ? Number(gunMetni) : 0;
  if (maasGunu < 1 || maasGunu > 31) return { hata: 'Maaş günü 1 ile 31 arasında olmalı.' };
  return { ayarlar: { gelir, maasGunu } };
}

/** Sabit gider eklenince ekran yeniden kurulur; diğer kutulara yazılanlar kaybolmasın. */
async function yazilanlariKoru(yap) {
  const kutular = ['gelir', 'maas-gunu', 'eldeki'];
  const degerler = kutular.map((id) => $(id).value);
  await yap();
  kutular.forEach((id, i) => { if ($(id)) $(id).value = degerler[i]; });
}

/** degisti: listeyi alıp yenisini döndüren işlevle çağrılır. */
function sabitGiderler(liste, degisti) {
  const hata = hataYeri();
  const ad = el('input', { 'aria-label': 'Giderin adı', placeholder: 'Örn. Kira', maxlength: '40', autocomplete: 'off' });
  const tutar = el('input', { 'aria-label': 'Aylık tutarı', placeholder: 'Aylık tutar', inputmode: 'decimal', autocomplete: 'off' });
  const satir = (s) => el('div', { class: 'sabit' },
    el('span', { class: 'ad' }, s.ad), el('span', { class: 'tutar' }, tutarYaz(s.tutar)),
    el('button', {
      type: 'button', class: 'yazi-dugme', 'aria-label': `${s.ad} giderini sil`,
      onclick: () => yazilanlariKoru(() => degisti((l) => l.filter((x) => x.id !== s.id))),
    }, 'Sil'));
  return el('section', { class: 'kart' },
    el('h2', {}, 'Her ay sabit giderler'),
    el('p', { class: 'ikincil' }, 'Kira, fatura, abonelik gibi. Kredi ve kart borçlarını buraya değil, Borçlar ekranına yaz.'),
    liste.length ? el('div', {}, ...liste.map(satir),
      el('div', { class: 'sabit' }, el('strong', {}, 'Toplam'), el('span', { class: 'tutar' }, tutarYaz(toplamTutar(liste))))) : null,
    el('form', {
      class: 'sabit-ekle', novalidate: true, onsubmit: (o) => {
        o.preventDefault();
        const t = tutarOku(tutar.value);
        if (!ad.value.trim() || !t) { hata.textContent = 'Giderin adını ve tutarını yaz.'; return; }
        const yeni = { id: yeniId(), ad: ad.value.trim(), tutar: t };
        yazilanlariKoru(() => degisti((l) => [...l, yeni]));
      },
    }, ad, tutar, el('button', { class: 'normal', type: 'submit' }, 'Sabit gider ekle')),
    hata);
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
    degistir((v) => ({ ...v, ayarlar: f.ayarlar, sabitler, baslangic: { tarih: yerelTarih(), zaman: Date.now(), tutar } }));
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
      aciklama: 'Maaş gününe kadar yalnızca zorunlu harcamaları yapmaya çalış.',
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
        el('span', {}, el('span', { class: 'ikincil' }, 'Maaşa '), el('strong', {}, `${d.kalanGun} gün`)))),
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

  const cubuk = (s) => el('details', { class: 'cubuk' },
    el('summary', {},
      el('span', { class: 'iki-uc' },
        el('span', {}, `${s.kategori.simge} ${s.kategori.ad}`), el('strong', {}, tutarYaz(s.tutar))),
      el('span', { class: 'iz', 'aria-hidden': 'true' }, boyut(el('span', { class: 'dolgu' }), 'width', s.tutar / satirlar[0].tutar))),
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

function borcCiz(bugun) {
  const { borclar, borcEk, borcYontemi, ayarlar, sabitler } = veri;
  const acik = borclar.filter((b) => b.kalan > 0);
  const ekleDugmesi = el('button', { type: 'button', class: 'normal', onclick: () => borcAc() }, 'Borç ekle');
  const baslik = el('h1', {}, 'Borçlarımı nasıl kapatırım?');
  if (!borclar.length) {
    goster(sayfa.borc, baslik,
      el('section', { class: 'kart' },
        el('p', {}, 'Kredi kartı, kredi veya birine olan borcunu ekle. Uygulama hangi borcu önce kapatacağını ve ne zaman biteceğini hesaplasın.'),
        ekleDugmesi));
    return;
  }

  const planlar = Object.fromEntries(Object.keys(YONTEMLER).map((y) => [y, borcPlani(acik, borcEk, y)]));
  const plan = planlar[borcYontemi];
  const yalnizAsgari = borcPlani(acik, 0, borcYontemi, false);
  const odeme = aylikOdeme(borclar, borcEk);
  const asgari = aylikOdeme(borclar, 0);
  const bosta = ayarlar.gelir - toplamTutar(sabitler) - asgari;
  const toplamBorc = acik.reduce((t, b) => t + b.kalan, 0);

  // Başlangıç döneminde maaş yerine "eldeki para" kullanılır; borç ödemesi ondan düşülmez.
  const baslangicDonemi = veri.baslangic?.tarih >= donemBul(bugun, ayarlar.maasGunu).bas;
  const borcNotu = `Aylık borç ödemen ${baslangicDonemi ? 'sonraki maaş gününden itibaren ' : ''}Bugün ekranındaki paradan düşülür.`;

  const ek = el('input', { inputmode: 'decimal', autocomplete: 'off', value: borcEk ? tutarKutuya(borcEk) : '', placeholder: '0' });
  const ekHata = hataYeri();
  const ekKaydet = (o) => {
    o.preventDefault();
    const tutar = ek.value.trim() === '' ? 0 : tutarOku(ek.value);
    if (tutar === null) { ekHata.textContent = 'Tutarı rakamla yaz. Örnek: 1.500'; return; }
    degistir((v) => ({ ...v, borcEk: tutar })).then((oldu) => { if (oldu) bildir('Plan güncellendi'); });
  };

  const borcSatiri = (b) => el('li', {}, el('button', { type: 'button', class: 'satir borc-satiri', onclick: () => borcAc(b) },
    el('span', { class: 'ad' }, b.ad,
      el('small', {}, b.kalan === 0 ? 'Bitti 🎉' : `Aylık faiz ${oranYaz(b.oran)}, asgari ${tutarYaz(b.asgari)}`)),
    el('span', { class: 'tutar' }, tutarYaz(b.kalan)),
    el('span', { class: 'olcek', 'aria-hidden': 'true' }, boyut(el('span'), 'width', 1 - Math.min(1, b.kalan / b.ilk)))));

  goster(sayfa.borc, baslik,
    el('section', { class: 'kart' },
      el('div', {}, el('p', { class: 'ikincil' }, 'Toplam borç'), el('p', { class: 'toplam' }, tutarYaz(toplamBorc)),
        !acik.length ? el('p', {}, 'Bütün borçların bitti. Tebrikler!')
          : plan ? el('p', {}, `Ayda ${tutarYaz(odeme)} ödersen `, el('strong', {}, `${ayAdi(bugun, plan.ay)} ayında`), ` biter (${plan.ay} ay).`)
            : el('p', { class: 'hata' }, `Ayda ${tutarYaz(odeme)} ödeyerek bu borç bitmiyor.`)),
      plan ? el('div', { class: 'iki-uc' }, el('span', { class: 'ikincil' }, 'Ödeyeceğin toplam faiz'), el('strong', {}, tutarYaz(plan.faiz))) : null,
      plan && yalnizAsgari && yalnizAsgari.ay > plan.ay
        ? el('p', { class: 'ikincil' }, `Yalnızca asgarileri ödesen ${yalnizAsgari.ay} ay sürer, ${tutarYaz(yalnizAsgari.faiz)} faiz ödersin.`) : null,
      plan && !yalnizAsgari ? el('p', { class: 'ikincil' }, 'Yalnızca asgarileri ödesen bu borç bitmez.') : null),

    el('section', { class: 'kart' }, el('h2', {}, 'Borçların'), el('ul', { class: 'liste' }, ...borclar.map(borcSatiri)),
      el('p', { class: 'ikincil' }, 'Ödeme yaptıkça borca dokunup kalan tutarı güncelle.'), ekleDugmesi),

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
      el('p', { class: 'ikincil' }, 'Yaklaşık hesaptır; vergi, ücret ve faiz değişikliği gerçek tutarı değiştirir. Finansal danışmanlık değildir.')) : null);
}

/* ---------- Ayarlar ---------- */

function ayarlarCiz(bugun) {
  const { ayarlar, sabitler } = veri;
  const gelirHata = hataYeri();
  const eldekiHata = hataYeri();
  const { kalan } = durumHesapla(veri, bugun);

  const gelirKaydet = async (o) => {
    o.preventDefault();
    const f = gelirFormuOku();
    if (f.hata) { gelirHata.textContent = f.hata; return; }
    // Maaş günü değişince dönem de değişir; kalan para aynı kalsın diye hesap bugünden yeniden başlar.
    const oldu = await degistir((v) => ({
      ...v, ayarlar: f.ayarlar,
      baslangic: f.ayarlar.maasGunu === v.ayarlar.maasGunu ? v.baslangic
        : { tarih: bugun, zaman: Date.now(), tutar: durumHesapla(v, bugun).kalan },
    }));
    if (oldu) bildir('Gelir bilgisi kaydedildi');
  };
  const eldekiKaydet = async (o) => {
    o.preventDefault();
    const tutar = tutarOku($('eldeki').value);
    if (tutar === null) { eldekiHata.textContent = 'Tutarı rakamla yaz. Örnek: 5.000'; return; }
    if (await degistir((v) => ({ ...v, baslangic: { tarih: bugun, zaman: Date.now(), tutar } }))) bildir('Kalan para güncellendi');
  };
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
    el('form', { class: 'kart', novalidate: true, onsubmit: eldekiKaydet },
      el('h2', {}, 'Kalan parayı düzelt'),
      el('p', { class: 'ikincil' }, `Uygulamaya göre ${tutarYaz(kalan)} kaldı. Gerçekte farklıysa doğrusunu yaz; kayıtların silinmez.`),
      tutarAlani('Maaş gününe kadar harcayabileceğin para', 'eldeki', '', ELDEKI_ACIKLAMA), eldekiHata,
      el('button', { class: 'normal', type: 'submit' }, 'Kalan parayı güncelle')),
    el('section', { class: 'kart' }, el('h2', {}, 'Yedek'),
      el('p', { class: 'ikincil' }, 'Kayıtlar yalnızca bu telefonda durur. Uygulamayı ana ekrandan silersen onlar da silinebilir; ara sıra yedek al. Yedek dosyası da şifrenle kilitlidir.'),
      el('button', { type: 'button', class: 'normal', onclick: yedekVer }, 'Yedek al'),
      el('label', { class: 'normal yedek-sec' }, 'Yedekten geri yükle', yedekGirdisi())),
    el('section', { class: 'kart' }, el('h2', {}, `Hesap: ${oturum.ad}`),
      el('p', { class: 'ikincil' }, 'Uygulama 5 dakika arka planda kalınca kendiliğinden kilitlenir.'),
      sifreDegistirFormu(sifreDegistir),
      el('button', { type: 'button', class: 'normal', onclick: async () => { await kuyruk; kilitle(); } }, 'Çıkış yap')));
}

async function yedekVer() {
  // Saklanan şifreli kopya verilir; dosyayı ele geçiren biri şifre olmadan okuyamaz.
  const { deger } = kasaOku();
  const dosya = new File([JSON.stringify(deger)], `butce-yedek-${yerelTarih()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [dosya] })) {
    try {
      await navigator.share({ files: [dosya] });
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
}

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

const turuUygula = () => { $('kategori-alani').hidden = form.elements.tur.value === 'gelir'; };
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
  const kayit = {
    id: eski?.id ?? yeniId(), tur, tutar, kategori, not: $('kayit-not').value.trim(), tarih,
    olusturma: eski?.olusturma ?? Date.now(),
  };
  const oldu = await degistir((v) => ({
    ...v, kayitlar: eski ? v.kayitlar.map((k) => (k.id === kayit.id ? kayit : k)) : [...v.kayitlar, kayit],
  }));
  // Saklanamazsa pencere açık kalır, yazılanlar kaybolmaz.
  if (!oldu) { hata(YER_YOK); return; }
  pencere.close();
  // "Eldeki para" girilmeden önceki harcamalar o tutardan zaten düşmüş sayılır.
  const oncesi = veri?.baslangic && tarih < veri.baslangic.tarih;
  bildir(`${tutarYaz(tutar)} kaydedildi.${oncesi ? ' Başlangıçtan önceki bir gün olduğu için kalan paranı değiştirmez.' : ''}`);
}));

$('kayit-sil').addEventListener('click', async () => {
  const silinen = duzenlenen;
  pencere.close();
  if (await degistir((v) => ({ ...v, kayitlar: v.kayitlar.filter((k) => k.id !== silinen.id) }))) {
    bildir('Kayıt silindi', { ad: 'Geri al', yap: () => degistir((v) => ({ ...v, kayitlar: [...v.kayitlar, silinen] })) });
  }
});
$('kayit-kapat').addEventListener('click', () => pencere.close());

/* ---------- Borç penceresi ---------- */

const borcPencere = $('borc-penceresi');
let duzenlenenBorc = null;

function borcAc(borc = null) {
  duzenlenenBorc = borc;
  $('borc-formu').reset();
  $('borc-baslik').textContent = borc ? 'Borcu güncelle' : 'Borç ekle';
  $('borc-hata').textContent = '';
  $('borc-sil').hidden = !borc;
  if (borc) {
    $('borc-ad').value = borc.ad;
    $('borc-kalan').value = tutarKutuya(borc.kalan);
    $('borc-oran').value = tutarKutuya(borc.oran);
    $('borc-asgari').value = tutarKutuya(borc.asgari);
  }
  borcPencere.showModal();
  $(borc ? 'borc-kalan' : 'borc-ad').focus();
}

$('borc-formu').addEventListener('submit', birKez(async () => {
  const hata = (m) => { $('borc-hata').textContent = m; };
  const ad = $('borc-ad').value.trim();
  const kalan = tutarOku($('borc-kalan').value);
  const oranMetni = $('borc-oran').value.replace('%', '').trim();
  const oran = oranMetni === '' ? 0 : tutarOku(oranMetni); // "4,25" -> 425
  const asgari = tutarOku($('borc-asgari').value);
  const eski = duzenlenenBorc;
  if (!ad) { hata('Borcun adını yaz. Örnek: Kredi kartı'); return; }
  if (kalan === null || (!eski && kalan === 0)) { hata('Kalan borcu yaz. Örnek: 20.000'); return; }
  if (oran === null || oran > 10_000) { hata('Aylık faizi yüzde olarak yaz. Örnek: 4,25'); return; }
  if (!asgari) { hata('Her ay ödediğin en az tutarı yaz.'); return; }
  const borc = { id: eski?.id ?? yeniId(), ad, ilk: Math.max(eski?.ilk ?? 0, kalan), kalan, oran, asgari };
  const oldu = await degistir((v) => ({
    ...v, borclar: eski ? v.borclar.map((b) => (b.id === borc.id ? borc : b)) : [...v.borclar, borc],
  }));
  if (!oldu) { hata(YER_YOK); return; }
  borcPencere.close();
  bildir(kalan === 0 ? `${ad} bitti, tebrikler!` : `${ad} kaydedildi.`);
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

$('sekmeler').addEventListener('click', (o) => {
  const ad = o.target.closest('[data-sekme]')?.dataset.sekme;
  if (!ad) return;
  if (ad === sekme) sayfa[ad].scrollTo({ top: 0, behavior: 'smooth' });
  else sekmeyeGit(ad);
});
$('ekle').addEventListener('click', () => kayitAc());

let gizlendi = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { gizlendi = Date.now(); return; }
  if (oturum && gizlendi && Date.now() - gizlendi > KILIT_SURESI) kilitle();
  // Uygulama arka planda açık kalıp gün değişirse yeni günün sınırını göster.
  else if (veri?.ayarlar && cizilenGun !== yerelTarih()) ciz();
});
// Kayıtlar başka bir sekmede değiştiyse eskisini üstüne yazmamak için kilitle.
addEventListener('storage', (o) => { if (oturum && (o.key === KASA || o.key === null)) kilitle(); });

ciz();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
