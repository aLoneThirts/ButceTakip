// Tek seriden oluşan sütun grafiği. Dokununca, üzerine gelince veya ok tuşlarıyla değer okunur.
import { el, boyut } from './dom.js';
import { temizTavan, tutarYaz } from './hesap.js';

/**
 * noktalar: [{ eksen: altta yazan kısa ad ('' ise yazılmaz), ad: tam ad, tutar }]
 * cizgi: { ad, tutar } karşılaştırma çizgisi (isteğe bağlı)
 */
export function sutunGrafik({ baslik, noktalar, cizgi }) {
  const enCok = noktalar.reduce((a, b) => (b.tutar > a.tutar ? b : a));
  const tavan = temizTavan(Math.max(enCok.tutar, cizgi?.tutar ?? 0));
  const okuma = el('p', { class: 'okuma', 'aria-live': 'polite' });
  const oku = (on, n) => okuma.replaceChildren(el('strong', {}, tutarYaz(n.tutar)), ` ${on}${n.ad}`);
  oku('En yüksek: ', enCok);

  const sutunlar = noktalar.map((n) => el('span', { class: 'sutun' }, n.tutar > 0 ? boyut(el('span'), 'height', n.tutar / tavan) : null));
  let secili = -1;
  const sec = (i) => {
    if (i === secili) return;
    sutunlar[secili]?.classList.remove('secili');
    secili = i;
    sutunlar[i].classList.add('secili');
    oku('', noktalar[i]);
  };
  const konumdan = (o) => {
    const k = alan.getBoundingClientRect();
    sec(Math.max(0, Math.min(noktalar.length - 1, Math.floor(((o.clientX - k.left) / k.width) * noktalar.length))));
  };
  const cizgiler = [tavan, tavan / 2, 0].map((t) => boyut(el('span', { class: 'kilavuz' }, el('span', {}, tutarYaz(t))), 'bottom', t / tavan));
  const alan = el('div', {
    class: 'sutunlar', tabindex: '0', role: 'group', 'aria-label': `${baslik}. Değerler için sağ ve sol ok tuşlarını kullan.`,
    onclick: konumdan,
    onpointermove: (o) => { if (o.pointerType === 'mouse') konumdan(o); },
    onkeydown: (o) => {
      const yon = { ArrowLeft: -1, ArrowRight: 1 }[o.key];
      if (!yon) return;
      o.preventDefault();
      sec(Math.max(0, Math.min(noktalar.length - 1, secili < 0 ? 0 : secili + yon)));
    },
  }, ...sutunlar, cizgi ? boyut(el('span', { class: 'karsilastirma' }), 'bottom', cizgi.tutar / tavan) : null);

  return el('section', { class: 'kart' },
    el('div', {}, el('h2', {}, baslik), okuma),
    el('div', { class: 'grafik' }, ...cizgiler, alan),
    el('div', { class: 'eksen', 'aria-hidden': 'true' }, ...noktalar.map((n) => el('span', {}, el('span', {}, n.eksen)))),
    cizgi ? el('p', { class: 'ikincil anahtar' }, `${cizgi.ad}: ${tutarYaz(cizgi.tutar)}`) : null,
    el('details', { class: 'tablo' }, el('summary', {}, 'Rakamları göster'),
      el('table', {}, el('tbody', {}, ...noktalar.filter((n) => n.tutar > 0).map((n) => el('tr', {},
        el('th', { scope: 'row' }, n.ad), el('td', {}, tutarYaz(n.tutar))))))));
}
