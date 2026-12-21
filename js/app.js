import {
  KATEGORILER, tutarOku, tutarYaz, tutarKutuya, yerelTarih, tarihGecerli, gunEkle,
  donemBul, durumHesapla, kategoriOzeti,
} from './hesap.js';
import { yukle, kaydet, yeniId, yedekYap, yedekOku } from './depo.js';

const $ = (id) => document.getElementById(id);
const ekran = $('ekran');
const pencere = $('kayit-penceresi');
const form = $('kayit-formu');

const acilis = yukle();
let veri = acilis.veri;
let sekme = 'bugun';
let ozetTarihi = null; // Özet'te gösterilen dönemin içinden bir gün; null = şimdiki dönem
let duzenlenen = null; // Penceresi açık olan mevcut kayıt
let kurulumSabitleri = [];

/** Metinler her zaman düz metin olarak eklenir; kullanıcı notu HTML olarak çalışamaz. */
function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [ad, deger] of Object.entries(ozellik)) {
    if (ad.startsWith('on')) e.addEventListener(ad.slice(2), deger);
    else if (deger === true) e.setAttribute(ad, '');
    else if (deger !== false && deger != null) e.setAttribute(ad, deger);
  }
  e.append(...cocuklar.filter((c) => c != null));
  return e;
}

/** Ekranı baştan kurar; null olan parçaları atlar. */
const goster = (...parcalar) => ekran.replaceChildren(...parcalar.filter((p) => p != null));

const gosterim = (tarih, secenek) => {
  const [y, a, g] = tarih.split('-').map(Number);
  return new Intl.DateTimeFormat('tr-TR', secenek).format(new Date(y, a - 1, g));
};
const kisaTarih = (t) => gosterim(t, { day: 'numeric', month: 'short' });
const donemAdi = (d) => `${kisaTarih(d.bas)} – ${kisaTarih(d.bit)} ${d.bit.slice(0, 4)}`;
function gunAdi(tarih, bugun) {
  if (tarih === bugun) return 'Bugün';
  if (tarih === gunEkle(bugun, -1)) return 'Dün';
  return gosterim(tarih, { day: 'numeric', month: 'long', weekday: 'long' });
}

// Harcanabilir para olduğundan fazla görünmesin diye tam liraya aşağı yuvarlanır.
const lira = (kurus) => tutarYaz(Math.floor(kurus / 100) * 100);
const toplamTutar = (liste) => liste.reduce((t, x) => t + x.tutar, 0);
function genislik(e, oran) { e.style.width = `${oran * 100}%`; return e; }

let bildirimSayaci;
function bildir(metin, dugme) {
  clearTimeout(bildirimSayaci);
  const kutu = $('bildirim');
  kutu.replaceChildren(el('span', {}, metin));
  if (dugme) {
    kutu.append(el('button', {
      type: 'button', class: 'yazi-dugme', onclick: () => { kutu.replaceChildren(); dugme.yap(); },
    }, dugme.ad));
  }
  bildirimSayaci = setTimeout(() => kutu.replaceChildren(), dugme ? 7000 : 3500);
}

/** Yeni hâli önce saklar, sonra ekrana yansıtır; saklanamazsa eski hâl korunur. */
function degistir(yeni) {
  try {
    kaydet(yeni);
  } catch {
    bildir('Kaydedilemedi. Telefonun depolama alanı dolu olabilir.');
    return false;
  }
  veri = yeni;
  ciz();
  return true;
}

/* ---------- Ortak parçalar ---------- */

function kayitSatiri(k, altYazi) {
  const gelir = k.tur === 'gelir';
  const kategori = KATEGORILER.find((c) => c.id === k.kategori);
  const alt = [k.not, altYazi].filter(Boolean).join(' · ');
  return el('li', {}, el('button', { type: 'button', class: 'satir', onclick: () => pencereAc(k) },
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

const ELDEKI_ACIKLAMA = 'Hesabındaki ve cebindeki para. Maaşa kadar ödeyeceğin faturaları düşerek yaz.';

function gelirFormuOku() {
  const gelir = tutarOku($('gelir').value);
  if (!gelir) return { hata: 'Aylık gelirini yaz. Örnek: 45.000' };
  const gunMetni = $('maas-gunu').value.trim();
  const maasGunu = /^\d{1,2}$/.test(gunMetni) ? Number(gunMetni) : 0;
  if (maasGunu < 1 || maasGunu > 31) return { hata: 'Maaş günü 1 ile 31 arasında olmalı.' };
  return { ayarlar: { gelir, maasGunu } };
}

/** Sabit gider eklenince ekran yeniden kurulur; diğer kutulara yazılanlar kaybolmasın. */
function yazilanlariKoru(yap) {
  const kutular = ['gelir', 'maas-gunu', 'eldeki'];
  const degerler = kutular.map((id) => $(id).value);
  yap();
  kutular.forEach((id, i) => { $(id).value = degerler[i]; });
}

function sabitGiderler(liste, degisti) {
  const hata = el('p', { class: 'hata', role: 'alert' });
  const ad = el('input', { 'aria-label': 'Giderin adı', placeholder: 'Örn. Kira', maxlength: '40', autocomplete: 'off' });
  const tutar = el('input', { 'aria-label': 'Aylık tutarı', placeholder: 'Aylık tutar', inputmode: 'decimal', autocomplete: 'off' });
  const satir = (s) => el('div', { class: 'sabit' },
    el('span', { class: 'ad' }, s.ad), el('span', { class: 'tutar' }, tutarYaz(s.tutar)),
    el('button', {
      type: 'button', class: 'yazi-dugme', 'aria-label': `${s.ad} giderini sil`,
      onclick: () => yazilanlariKoru(() => degisti(liste.filter((x) => x.id !== s.id))),
    }, 'Sil'));
  return el('section', { class: 'kart' },
    el('h2', {}, 'Her ay sabit giderler'),
    el('p', { class: 'ikincil' }, 'Kira, fatura, abonelik, kredi taksidi. Kenara para ayırmak istiyorsan onu da “Birikim” adıyla ekle.'),
    liste.length ? el('div', {}, ...liste.map(satir),
      el('div', { class: 'sabit' }, el('strong', {}, 'Toplam'), el('span', { class: 'tutar' }, tutarYaz(toplamTutar(liste))))) : null,
    el('form', {
      class: 'sabit-ekle', novalidate: true, onsubmit: (o) => {
        o.preventDefault();
        const t = tutarOku(tutar.value);
        if (!ad.value.trim() || !t) { hata.textContent = 'Giderin adını ve tutarını yaz.'; return; }
        const yeni = { id: yeniId(), ad: ad.value.trim(), tutar: t };
        yazilanlariKoru(() => degisti([...liste, yeni]));
      },
    }, ad, tutar, el('button', { class: 'normal', type: 'submit' }, 'Sabit gider ekle')),
    hata);
}

/* ---------- İlk kurulum ---------- */

function kurulumCiz() {
  const hata = el('p', { class: 'hata', role: 'alert' });
  const basla = () => {
    const f = gelirFormuOku();
    const tutar = tutarOku($('eldeki').value);
    if (f.hata) { hata.textContent = f.hata; return; }
    if (tutar === null) { hata.textContent = 'Şu an harcayabileceğin parayı yaz. Hiç yoksa 0 yaz.'; return; }
    navigator.storage?.persist?.().catch(() => {});
    degistir({
      ...veri, ayarlar: f.ayarlar, sabitler: kurulumSabitleri,
      baslangic: { tarih: yerelTarih(), zaman: Date.now(), tutar },
    });
    scrollTo(0, 0);
  };
  goster(
    el('div', {}, el('h1', {}, 'Bugün ne kadar harcayabilirsin?'),
      el('p', { class: 'ikincil' }, 'Birkaç bilgi gir, uygulama maaş gününe kadar günlük sınırını hesaplasın. Bilgiler yalnızca bu telefonda kalır.')),
    el('section', { class: 'kart' }, el('h2', {}, 'Gelirin'), tutarAlani('Aylık net gelir', 'gelir'), maasGunuAlani()),
    sabitGiderler(kurulumSabitleri, (yeni) => { kurulumSabitleri = yeni; kurulumCiz(); }),
    el('section', { class: 'kart' }, el('h2', {}, 'Şu anki durumun'),
      tutarAlani('Maaş gününe kadar harcayabileceğin para', 'eldeki', '', ELDEKI_ACIKLAMA)),
    hata,
    el('button', { type: 'button', class: 'birincil', onclick: basla }, 'Başla'),
    el('label', { class: 'normal yedek-sec' }, 'Yedekten geri yükle', yedekGirdisi()));
}

/* ---------- Bugün ---------- */

function bugunMesaji(d, bugun) {
  // Kalan para gün içinde düzeltildiyse, daha önce yazılanlar yeni tutardan düşmüş sayılır.
  const oncedenYazilan = veri.kayitlar.some((k) => k.tur === 'gider' && k.tarih === bugun);
  const bos = oncedenYazilan ? 'Kalan parayı güncelledikten sonra harcama yazmadın.' : 'Bugün henüz harcama yazmadın.';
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

  goster(
    el('section', { class: `kart${d.bugunKalan < 0 ? ' asildi' : ''}` },
      el('h1', { class: 'gizli' }, 'Bugün'),
      el('div', {}, el('p', { class: 'ikincil' }, baslik),
        el('p', { class: 'bugun-tutar' }, lira(tutar)), el('p', { class: 'ikincil' }, aciklama)),
      el('div', { class: 'olcek', role: 'img', 'aria-label': `Bu dönemki paranın yüzde ${Math.round(oran * 100)} kadarı harcandı` },
        genislik(el('span'), oran)),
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
  const git = (tarih) => { ozetTarihi = tarih; ciz(); };

  const cubuk = (s) => el('details', { class: 'cubuk' },
    el('summary', {},
      el('span', { class: 'iki-uc' },
        el('span', {}, `${s.kategori.simge} ${s.kategori.ad}`), el('strong', {}, tutarYaz(s.tutar))),
      el('span', { class: 'iz', 'aria-hidden': 'true' }, genislik(el('span', { class: 'dolgu' }), s.tutar / satirlar[0].tutar))),
    el('div', { class: 'detay' },
      el('p', { class: 'ikincil' }, `${s.liste.length} kayıt, harcamanın yüzde ${Math.round((s.tutar / toplam) * 100)} kadarı`),
      el('ul', { class: 'liste' }, ...s.liste.sort((a, b) => b.tarih.localeCompare(a.tarih)).map((k) => kayitSatiri(k, kisaTarih(k.tarih))))));

  goster(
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
          el('p', { class: 'ikincil' }, 'Sabit giderler dahil değil. Ayrıntı için kategoriye dokun.')),
        el('div', {}, ...satirlar.map(cubuk)))
      : el('p', { class: 'ikincil' }, 'Bu dönemde harcama kaydı yok.'));
}

/* ---------- Ayarlar ---------- */

function ayarlarCiz(bugun) {
  const { ayarlar, sabitler } = veri;
  const gelirHata = el('p', { class: 'hata', role: 'alert' });
  const eldekiHata = el('p', { class: 'hata', role: 'alert' });
  const { kalan } = durumHesapla(veri, bugun);

  const gelirKaydet = (o) => {
    o.preventDefault();
    const f = gelirFormuOku();
    if (f.hata) { gelirHata.textContent = f.hata; return; }
    // Maaş günü değişince dönem de değişir; kalan para aynı kalsın diye hesap bugünden yeniden başlar.
    const baslangic = f.ayarlar.maasGunu === ayarlar.maasGunu ? veri.baslangic
      : { tarih: bugun, zaman: Date.now(), tutar: kalan };
    if (degistir({ ...veri, ayarlar: f.ayarlar, baslangic })) bildir('Gelir bilgisi kaydedildi');
  };
  const eldekiKaydet = (o) => {
    o.preventDefault();
    const tutar = tutarOku($('eldeki').value);
    if (tutar === null) { eldekiHata.textContent = 'Tutarı rakamla yaz. Örnek: 5.000'; return; }
    if (degistir({ ...veri, baslangic: { tarih: bugun, zaman: Date.now(), tutar } })) bildir('Kalan para güncellendi');
  };

  goster(
    el('h1', {}, 'Ayarlar'),
    el('form', { class: 'kart', novalidate: true, onsubmit: gelirKaydet },
      el('h2', {}, 'Gelir'), tutarAlani('Aylık net gelir', 'gelir', tutarKutuya(ayarlar.gelir)),
      maasGunuAlani(ayarlar.maasGunu), gelirHata,
      el('button', { class: 'normal', type: 'submit' }, 'Geliri kaydet')),
    sabitGiderler(sabitler, (yeni) => degistir({ ...veri, sabitler: yeni })),
    toplamTutar(sabitler) >= ayarlar.gelir
      ? el('p', { class: 'hata' }, 'Sabit giderlerin gelirinin tamamını alıyor. Harcamaya para kalmıyor.') : null,
    el('form', { class: 'kart', novalidate: true, onsubmit: eldekiKaydet },
      el('h2', {}, 'Kalan parayı düzelt'),
      el('p', { class: 'ikincil' }, `Uygulamaya göre ${tutarYaz(kalan)} kaldı. Gerçekte farklıysa doğrusunu yaz; kayıtların silinmez.`),
      tutarAlani('Maaş gününe kadar harcayabileceğin para', 'eldeki', '', ELDEKI_ACIKLAMA), eldekiHata,
      el('button', { class: 'normal', type: 'submit' }, 'Kalan parayı güncelle')),
    el('section', { class: 'kart' }, el('h2', {}, 'Yedek'),
      el('p', { class: 'ikincil' }, 'Kayıtlar yalnızca bu telefonda durur. Uygulamayı ana ekrandan silersen onlar da silinebilir; ara sıra yedek al.'),
      el('button', { type: 'button', class: 'normal', onclick: yedekVer }, 'Yedek al'),
      el('label', { class: 'normal yedek-sec' }, 'Yedekten geri yükle', yedekGirdisi())));
}

async function yedekVer() {
  const dosya = new File([yedekYap(veri)], `butce-yedek-${yerelTarih()}.json`, { type: 'application/json' });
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
    let yeni;
    try {
      yeni = yedekOku(await dosya.text());
      if (!yeni.ayarlar) throw new Error('Boş yedek');
    } catch {
      bildir('Bu dosya geçerli bir bütçe yedeği değil.');
      return;
    } finally {
      o.target.value = ''; // Aynı dosya yeniden seçilebilsin
    }
    if (veri.ayarlar && !confirm(`Şu anki ${veri.kayitlar.length} kayıt silinip yedekteki ${yeni.kayitlar.length} kayıt yüklenecek. Devam edilsin mi?`)) return;
    sekme = 'bugun';
    if (degistir(yeni)) bildir('Yedek yüklendi');
  };
  return el('input', { type: 'file', accept: '.json,application/json', class: 'gizli', onchange: yukleyici });
}

/* ---------- Kayıt penceresi ---------- */

$('kategori-alani').append(...KATEGORILER.map((k) => el('label', {},
  el('input', { type: 'radio', name: 'kategori', value: k.id }),
  el('span', {}, el('span', { class: 'simge', 'aria-hidden': 'true' }, k.simge), k.ad))));

const turuUygula = () => { $('kategori-alani').hidden = form.elements.tur.value === 'gelir'; };
form.addEventListener('change', turuUygula);

function pencereAc(kayit = null) {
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

form.addEventListener('submit', (o) => {
  o.preventDefault();
  const hata = (m) => { $('kayit-hata').textContent = m; };
  const tur = form.elements.tur.value;
  const tutar = tutarOku($('kayit-tutar').value);
  const kategori = tur === 'gider' ? form.elements.kategori.value : null;
  const tarih = $('kayit-tarih').value;
  if (!tutar) { hata('Tutarı yaz. Örnek: 125,50'); $('kayit-tutar').focus(); return; }
  if (tur === 'gider' && !kategori) { hata('Bir kategori seç.'); return; }
  if (!tarihGecerli(tarih) || tarih > yerelTarih()) { hata('Bugün veya daha önceki bir tarih seç.'); return; }

  const kayit = {
    id: duzenlenen?.id ?? yeniId(), tur, tutar, kategori, not: $('kayit-not').value.trim(), tarih,
    olusturma: duzenlenen?.olusturma ?? Date.now(),
  };
  const kayitlar = duzenlenen
    ? veri.kayitlar.map((k) => (k.id === kayit.id ? kayit : k))
    : [...veri.kayitlar, kayit];
  // Saklanamazsa pencere açık kalır, yazılanlar kaybolmaz.
  if (!degistir({ ...veri, kayitlar })) { hata('Kaydedilemedi. Telefonun depolama alanı dolu olabilir.'); return; }
  pencere.close();
  // "Eldeki para" girilmeden önceki harcamalar o tutardan zaten düşmüş sayılır.
  const oncesi = veri.baslangic && tarih < veri.baslangic.tarih;
  bildir(`${tutarYaz(tutar)} kaydedildi.${oncesi ? ' Başlangıçtan önceki bir gün olduğu için kalan paranı değiştirmez.' : ''}`);
});

$('kayit-sil').addEventListener('click', () => {
  const silinen = duzenlenen;
  pencere.close();
  if (degistir({ ...veri, kayitlar: veri.kayitlar.filter((k) => k.id !== silinen.id) })) {
    bildir('Kayıt silindi', { ad: 'Geri al', yap: () => degistir({ ...veri, kayitlar: [...veri.kayitlar, silinen] }) });
  }
});
$('kayit-kapat').addEventListener('click', () => pencere.close());

/* ---------- Gezinme ---------- */

let cizilenGun;
function ciz() {
  const kurulu = veri.ayarlar !== null;
  cizilenGun = yerelTarih();
  $('sekmeler').hidden = !kurulu;
  $('ekle').hidden = !kurulu || sekme === 'ayarlar';
  ekran.classList.toggle('kurulum', !kurulu);
  if (!kurulu) { kurulumCiz(); return; }
  for (const d of document.querySelectorAll('[data-sekme]')) {
    if (d.dataset.sekme === sekme) d.setAttribute('aria-current', 'page');
    else d.removeAttribute('aria-current');
  }
  ({ bugun: bugunCiz, ozet: ozetCiz, ayarlar: ayarlarCiz })[sekme](cizilenGun);
}

$('sekmeler').addEventListener('click', (o) => {
  const secilen = o.target.closest('[data-sekme]')?.dataset.sekme;
  if (!secilen) return;
  sekme = secilen;
  ozetTarihi = null;
  ciz();
  scrollTo(0, 0);
});
$('ekle').addEventListener('click', () => pencereAc());

// Uygulama arka planda açık kalıp gün değişirse yeni günün sınırını göster.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && veri.ayarlar && cizilenGun !== yerelTarih()) ciz();
});

ciz();
if (acilis.bozuk) bildir('Kayıtlar okunamadı. Eski veri silinmedi, kenara alındı.');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
