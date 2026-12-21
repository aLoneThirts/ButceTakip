// Ekran kurmaya yarayan ortak küçük parçalar.
import { gunEkle } from './hesap.js';

export const $ = (id) => document.getElementById(id);

/** Metinler her zaman düz metin olarak eklenir; kullanıcı notu HTML olarak çalışamaz. */
export function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [ad, deger] of Object.entries(ozellik)) {
    if (ad.startsWith('on')) e.addEventListener(ad.slice(2), deger);
    else if (deger === true) e.setAttribute(ad, '');
    else if (deger !== false && deger != null) e.setAttribute(ad, deger);
  }
  e.append(...cocuklar.filter((c) => c != null));
  return e;
}

/** Bir alanı baştan kurar; null olan parçaları atlar. */
export const goster = (yer, ...parcalar) => yer.replaceChildren(...parcalar.filter((p) => p != null));

export function boyut(e, ozellik, oran) {
  e.style[ozellik] = `${oran * 100}%`;
  return e;
}

export const hataYeri = () => el('p', { class: 'hata', role: 'alert' });

let sayac;
export function bildir(metin, dugme) {
  clearTimeout(sayac);
  const kutu = $('bildirim');
  kutu.replaceChildren(el('span', {}, metin));
  if (dugme) {
    kutu.append(el('button', {
      type: 'button', class: 'yazi-dugme', onclick: () => { bildirimSil(); dugme.yap(); },
    }, dugme.ad));
  }
  sayac = setTimeout(bildirimSil, dugme ? 7000 : 3500);
}
export const bildirimSil = () => $('bildirim').replaceChildren();

export const gosterim = (tarih, secenek) => {
  const [y, a, g] = tarih.split('-').map(Number);
  return new Intl.DateTimeFormat('tr-TR', secenek).format(new Date(y, a - 1, g));
};
export const kisaTarih = (t) => gosterim(t, { day: 'numeric', month: 'short' });
export const donemAdi = (d) => `${kisaTarih(d.bas)} – ${kisaTarih(d.bit)} ${d.bit.slice(0, 4)}`;
export function gunAdi(tarih, bugun) {
  if (tarih === bugun) return 'Bugün';
  if (tarih === gunEkle(bugun, -1)) return 'Dün';
  return gosterim(tarih, { day: 'numeric', month: 'long', weekday: 'long' });
}
/** Bugünden n ay sonrası: "Mart 2027". */
export function ayAdi(bugun, n) {
  const [y, a] = bugun.split('-').map(Number);
  return new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(y, a - 1 + n, 1));
}
