// Borç danışmanı penceresi. Hazır sorular telefonda cevaplanır; yazılan sorular, yapay zekâ açıksa Groq'a gider.
// bag: { veri(), bugun(), anahtarKaydet(anahtar | null) }
import { $, el, goster, hataYeri, bildir } from './dom.js';
import { SORULAR, ozetMetni } from './danisman.js';
import { anahtarGecerli, hataMetni, sadeMetin, sor } from './yapayzeka.js';

const pencere = $('danisman-penceresi');
const konusma = $('konusma');
const alt = $('danisman-alt');

// Konuşma yalnızca bellekte durur; uygulama kilitlenince silinir.
let mesajlar = []; // önceki sorular ve cevaplar
let suren = null; // AbortController

function sifirla() {
  suren?.abort();
  suren = null;
  mesajlar = [];
  konusma.replaceChildren();
}
export function danismanKapat() {
  sifirla();
  alt.replaceChildren(); // Yazılmış anahtar ekranda kalmasın
  if (pencere.open) pencere.close();
}
$('danisman-kapat').addEventListener('click', () => pencere.close());
pencere.addEventListener('close', () => { suren?.abort(); });

const sonaKay = () => { konusma.scrollTop = konusma.scrollHeight; };
const soruEkle = (metin) => { konusma.append(el('p', { class: 'soru-balonu' }, metin)); };

export const danismanSorulari = (sec) => el('div', { class: 'sorular' },
  ...SORULAR.map((s) => el('button', { type: 'button', onclick: () => sec(s.id) }, s.soru)));

function hazirCevap(bag, id) {
  const s = SORULAR.find((x) => x.id === id);
  soruEkle(s.soru);
  const balon = el('div', { class: 'cevap-balonu' }, ...s.cevapla(bag.veri(), bag.bugun()).map((c) => el('p', {}, c)),
    el('p', { class: 'kaynak' }, 'Telefonda hesaplandı, hiçbir bilgi gönderilmedi.'));
  if (bag.veri().ai) {
    balon.append(el('button', { type: 'button', class: 'normal', onclick: () => { if (!suren) gonder(bag, s.soru); } }, 'Yapay zekâya da sor'));
  }
  konusma.append(balon);
  sonaKay();
}

async function gonder(bag, soru) {
  // Güncel özet yalnızca yeni soruya eklenir; ücretsiz sınır dolmasın diye son iki soru-cevap gönderilir.
  const icerik = `Uygulamanın hazırladığı güncel özet:\n${ozetMetni(bag.veri(), bag.bugun())}\n\nSorum: ${soru}`;
  const yeni = [...mesajlar.slice(-4), { role: 'user', content: icerik }];
  const benim = new AbortController();
  suren = benim;
  altCiz(bag);
  soruEkle(soru);
  const metin = el('p', { class: 'metin' }, 'Düşünüyor…');
  const kaynak = el('p', { class: 'kaynak' }, 'Yapay zekâ cevaplıyor');
  konusma.append(el('div', { class: 'cevap-balonu' }, metin, kaynak));
  sonaKay();
  let gelen = '';
  try {
    const { anahtar } = bag.veri().ai;
    const c = await sor({
      anahtar, mesajlar: yeni, sinyal: benim.signal,
      yaz: (hepsi) => {
        if (benim.signal.aborted) return;
        const altta = konusma.scrollHeight - konusma.scrollTop - konusma.clientHeight < 80;
        gelen = hepsi;
        metin.textContent = sadeMetin(hepsi);
        if (altta) sonaKay(); // Kullanıcı yukarı kaydırıp okuyorsa yeri değişmesin
      },
    });
    if (benim.signal.aborted) throw new DOMException('', 'AbortError');
    if (!c.metin.trim()) {
      metin.textContent = 'Yapay zekâ bu soruyu cevaplamadı. Soruyu başka türlü yazmayı dene.';
      kaynak.textContent = '';
      return;
    }
    mesajlar.push({ role: 'user', content: soru }, { role: 'assistant', content: c.metin });
    metin.textContent = sadeMetin(c.metin);
    kaynak.textContent = `${c.yarim ? 'Cevap uzun olduğu için yarıda kesildi. ' : ''}Yapay zekâ cevabı, yanılabilir. Tutarları Borçlar ekranından kontrol et.`;
  } catch (h) {
    const m = benim.signal.aborted ? null : hataMetni(h);
    metin.textContent = gelen ? sadeMetin(gelen) : m ?? 'Durduruldu.';
    kaynak.textContent = gelen ? `Cevap yarıda kaldı. ${m ?? 'Durdurdun.'}` : '';
    metin.classList.toggle('hata', !gelen && m !== null);
  } finally {
    if (suren === benim) {
      suren = null;
      if (bag.veri()) altCiz(bag, metin.classList.contains('hata') ? soru : '');
    }
  }
}

/** Pencerenin altı: yapay zekâ kapalıysa kurulum, açıksa soru kutusu. */
function altCiz(bag, taslak = '') {
  if (suren) {
    goster(alt, el('button', { type: 'button', class: 'tehlike', onclick: () => suren?.abort() }, 'Durdur'));
    return;
  }
  if (!bag.veri().ai) {
    goster(alt, el('details', { class: 'unuttum' }, el('summary', {}, 'Kendi sorunu yazmak için yapay zekâyı aç'), kurulum(bag, () => altCiz(bag))));
    return;
  }
  const kutu = el('textarea', { maxlength: '1000', 'aria-label': 'Sorun', placeholder: 'Örn. Kartımı 6 ayda kapatmak için ne yapmalıyım?' });
  kutu.value = taslak;
  goster(alt, el('form', {
    novalidate: true,
    onsubmit: (o) => {
      o.preventDefault();
      const soru = kutu.value.trim();
      if (soru && !suren) gonder(bag, soru);
    },
  }, kutu,
  el('details', { class: 'unuttum' }, el('summary', {}, 'Sorunla birlikte gidecek bilgiler'),
    el('pre', { class: 'gidenler' }, ozetMetni(bag.veri(), bag.bugun()))),
  el('button', { type: 'submit', class: 'birincil' }, 'Yapay zekâya gönder'),
  mesajlar.length ? el('button', { type: 'button', class: 'yazi-dugme', onclick: () => { sifirla(); altCiz(bag); } }, 'Yeni konuşma başlat') : null));
}

function kurulum(bag, bitti) {
  const kutu = el('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'gsk_…' });
  const onay = el('input', { type: 'checkbox' });
  const hata = hataYeri();
  return el('form', {
    class: 'ic-form', novalidate: true,
    onsubmit: async (o) => {
      o.preventDefault();
      const anahtar = kutu.value.trim();
      if (!anahtarGecerli(anahtar)) { hata.textContent = 'Anahtar “gsk_” ile başlamalı. Tamamını kopyaladığından emin ol.'; return; }
      if (!onay.checked) { hata.textContent = 'Devam etmek için bilgilerin gönderileceğini onayla.'; return; }
      if (!await bag.anahtarKaydet(anahtar)) { hata.textContent = 'Anahtar kaydedilemedi.'; return; }
      bildir('Yapay zekâ açıldı');
      bitti();
    },
  },
  el('p', { class: 'ikincil' }, 'Groq’un ücretsiz hesabıyla çalışır, kart bilgisi girme. Günde yaklaşık 100 soru sorabilirsin.'),
  el('ol', { class: 'adimlar' },
    el('li', {}, 'Tarayıcıda console.groq.com/keys adresini aç, ücretsiz hesap oluştur.'),
    el('li', {}, 'Create API Key’e dokun, ad olarak Bütçe yaz.'),
    el('li', {}, 'Anahtarı kopyalayıp buraya yapıştır. Kimseyle paylaşma.')),
  el('label', { class: 'alan' }, 'Groq anahtarın', kutu, el('small', {}, 'Kayıtlarınla birlikte şifrelenip telefonda durur.')),
  el('label', { class: 'onay' }, onay, el('span', {}, 'Soru gönderdiğimde gelirimin, borçlarımın (adlarıyla) ve harcama özetimin Groq’a gideceğini kabul ediyorum.')),
  hata, el('button', { type: 'submit', class: 'normal' }, 'Yapay zekâyı aç'));
}

/** Ayarlar'daki kart. */
export function yapayZekaKarti(bag) {
  const acik = bag.veri().ai !== null;
  return el('section', { class: 'kart' }, el('h2', {}, 'Yapay zekâ'),
    el('p', { class: 'ikincil' }, acik
      ? 'Açık. Bilgilerin yalnızca sen soru gönderince Groq’a gider. Hesap adın, notların ve tek tek kayıtların gönderilmez.'
      : 'Kapalı. Hiçbir bilgi telefondan çıkmaz. Açmak için Borçlar ekranında “Kendi sorunu yaz”a dokun.'),
    acik ? el('button', {
      type: 'button', class: 'tehlike',
      onclick: async () => {
        if (!confirm('Yapay zekâ kapatılsın ve anahtar bu telefondan silinsin mi?')) return;
        sifirla();
        if (await bag.anahtarKaydet(null)) bildir('Anahtar bu telefondan silindi. console.groq.com/keys adresinden de silebilirsin.');
      },
    }, 'Kapat ve anahtarı sil') : null);
}

export function danismanAc(bag, soruId = null) {
  if (!suren) altCiz(bag);
  if (!pencere.open) pencere.showModal();
  if (soruId) hazirCevap(bag, soruId);
  else if (!konusma.children.length) {
    konusma.append(el('div', { class: 'cevap-balonu' }, el('p', {}, 'Borçlarınla ilgili ne öğrenmek istersin?'),
      danismanSorulari((id) => { if (!suren) hazirCevap(bag, id); })));
  }
  if (!soruId) alt.querySelector('details')?.toggleAttribute('open', !bag.veri().ai);
}
