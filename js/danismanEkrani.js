// Borç danışmanı penceresi. Hazır sorular telefonda cevaplanır; yazılan sorular, yapay zekâ açıksa Claude'a gider.
// bag: { veri(), bugun(), anahtarKaydet(anahtar | null) }
import { $, el, goster, hataYeri, bildir } from './dom.js';
import { SORULAR, ozetMetni } from './danisman.js';
import { anahtarGecerli, hataMetni, sor } from './yapayzeka.js';

const pencere = $('danisman-penceresi');
const konusma = $('konusma');
const alt = $('danisman-alt');

// Konuşma yalnızca bellekte durur; uygulama kilitlenince silinir.
let mesajlar = [];
let sonOzet = null;
let suren = null; // AbortController

function sifirla() {
  suren?.abort();
  suren = null;
  mesajlar = [];
  sonOzet = null;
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

const dolarYaz = (d) => (d < 0.01 ? '1 sentten az' : `yaklaşık ${Math.round(d * 100)} sent`);

async function gonder(bag, soru) {
  const ozet = ozetMetni(bag.veri(), bag.bugun());
  // Özet yalnızca ilk soruda ve değiştiğinde eklenir; önceki mesajlar hiç değiştirilmez.
  const icerik = ozet === sonOzet ? soru : `Uygulamanın hazırladığı güncel özet:\n${ozet}\n\nSorum: ${soru}`;
  const yeni = [...mesajlar, { role: 'user', content: icerik }];
  const benim = new AbortController();
  suren = benim;
  altCiz(bag);
  soruEkle(soru);
  const metin = el('p', { class: 'metin' }, 'Düşünüyor…');
  const kaynak = el('p', { class: 'kaynak' }, 'Yapay zekâ cevaplıyor');
  konusma.append(el('div', { class: 'cevap-balonu' }, metin, kaynak));
  sonaKay();
  const sade = (m) => m.replaceAll('**', '');
  let gelen = '';
  try {
    const { anahtar } = bag.veri().ai;
    const c = await sor({
      anahtar, mesajlar: yeni, sinyal: benim.signal,
      yaz: (hepsi) => {
        if (benim.signal.aborted) return;
        const altta = konusma.scrollHeight - konusma.scrollTop - konusma.clientHeight < 80;
        gelen = hepsi;
        metin.textContent = sade(hepsi);
        if (altta) sonaKay(); // Kullanıcı yukarı kaydırıp okuyorsa yeri değişmesin
      },
    });
    if (benim.signal.aborted) throw new DOMException('', 'AbortError');
    if (c.durma === 'refusal' || !c.metin.trim()) {
      metin.textContent = 'Yapay zekâ bu soruyu cevaplamadı. Soruyu başka türlü yazmayı dene.';
      kaynak.textContent = '';
      return;
    }
    mesajlar = [...yeni, { role: 'assistant', content: c.icerik }];
    sonOzet = ozet;
    metin.textContent = sade(c.metin);
    kaynak.textContent = `${c.durma === 'max_tokens' ? 'Cevap uzun olduğu için yarıda kesildi. ' : ''}Yapay zekâ cevabı, yanılabilir. Ücreti ${dolarYaz(c.dolar)}.`;
  } catch (h) {
    const m = benim.signal.aborted ? null : await hataMetni(h);
    metin.textContent = gelen ? sade(gelen) : m ?? 'Durduruldu.';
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
  const kutu = el('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'sk-ant-…' });
  const onay = el('input', { type: 'checkbox' });
  const hata = hataYeri();
  return el('form', {
    class: 'ic-form', novalidate: true,
    onsubmit: async (o) => {
      o.preventDefault();
      const anahtar = kutu.value.trim();
      if (!anahtarGecerli(anahtar)) { hata.textContent = 'Anahtar “sk-ant-” ile başlamalı. Tamamını kopyaladığından emin ol.'; return; }
      if (!onay.checked) { hata.textContent = 'Devam etmek için bilgilerin gönderileceğini onayla.'; return; }
      if (!await bag.anahtarKaydet(anahtar)) { hata.textContent = 'Anahtar kaydedilemedi.'; return; }
      bildir('Yapay zekâ açıldı');
      bitti();
    },
  },
  el('p', { class: 'ikincil' }, 'Claude’a bağlanmak için kendi anahtarın gerekir. Ücretlidir, soru başına genelde birkaç sent tutar.'),
  el('ol', { class: 'adimlar' },
    el('li', {}, 'Tarayıcıda platform.claude.com adresini aç, hesap oluştur.'),
    el('li', {}, 'Billing bölümünden küçük bir kredi yükle, otomatik yüklemeyi kapalı tut.'),
    el('li', {}, 'API keys bölümünde Create key’e dokun. Scope olarak bir çalışma alanı (workspace) seç, bir bitiş tarihi ver.'),
    el('li', {}, 'Anahtarı kopyalayıp buraya yapıştır. Kimseyle paylaşma.')),
  el('label', { class: 'alan' }, 'Claude anahtarın', kutu, el('small', {}, 'Kayıtlarınla birlikte şifrelenip telefonda durur.')),
  el('label', { class: 'onay' }, onay, el('span', {}, 'Soru gönderdiğimde gelirimin, borçlarımın (adlarıyla) ve harcama özetimin Anthropic’e gideceğini kabul ediyorum.')),
  hata, el('button', { type: 'submit', class: 'normal' }, 'Yapay zekâyı aç'));
}

/** Ayarlar'daki kart. */
export function yapayZekaKarti(bag) {
  const acik = bag.veri().ai !== null;
  return el('section', { class: 'kart' }, el('h2', {}, 'Yapay zekâ'),
    el('p', { class: 'ikincil' }, acik
      ? 'Açık. Bilgilerin yalnızca sen soru gönderince Anthropic’e gider. Hesap adın, notların ve tek tek kayıtların gönderilmez.'
      : 'Kapalı. Hiçbir bilgi telefondan çıkmaz. Açmak için Borçlar ekranında “Kendi sorunu yaz”a dokun.'),
    acik ? el('button', {
      type: 'button', class: 'tehlike',
      onclick: async () => {
        if (!confirm('Yapay zekâ kapatılsın ve anahtar bu telefondan silinsin mi?')) return;
        sifirla();
        if (await bag.anahtarKaydet(null)) bildir('Anahtar bu telefondan silindi. Claude Console’dan da silebilirsin.');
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
