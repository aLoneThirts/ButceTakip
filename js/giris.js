// Hesap oluşturma ve giriş ekranları. Hesap yalnızca bu cihazdadır.
import { el, goster, hataYeri } from './dom.js';
import { EN_KISA_SIFRE } from './kasa.js';

const sifreAlani = (etiket, tur, aciklama) => {
  const kutu = el('input', { type: 'password', autocomplete: tur, maxlength: '128', autocapitalize: 'off', spellcheck: 'false' });
  return { kutu, alan: el('label', { class: 'alan' }, etiket, kutu, aciklama ? el('small', {}, aciklama) : null) };
};
const gosterKutusu = (...kutular) => el('label', { class: 'onay' },
  el('input', { type: 'checkbox', onchange: (o) => { for (const k of kutular) k.type = o.target.checked ? 'text' : 'password'; } }),
  'Şifreyi göster');

/** Şifreleme bir an sürer; o sırada düğme kapanır ki iki kez basılmasın. */
function gonderici(dugme, hata, bekleme, is) {
  return async (o) => {
    o.preventDefault();
    if (dugme.disabled) return;
    const yazi = dugme.textContent;
    hata.textContent = '';
    dugme.disabled = true;
    dugme.textContent = bekleme;
    try {
      const sorun = await is();
      if (sorun) hata.textContent = sorun;
    } catch {
      hata.textContent = 'Bir sorun oluştu. Telefonun depolama alanı dolu olabilir.';
    } finally {
      dugme.disabled = false;
      dugme.textContent = yazi;
    }
  };
}

/** Yeni şifreyi denetler; sorun yoksa null. */
export function sifreSorunu(sifre, tekrar) {
  if (sifre.length < EN_KISA_SIFRE) return `Şifre en az ${EN_KISA_SIFRE} karakter olmalı.`;
  if (sifre !== tekrar) return 'İki şifre aynı değil.';
  return null;
}

export function kayitCiz(yer, { eskiKayit, olustur, yedekGirdisi }) {
  const ad = el('input', { autocomplete: 'username', maxlength: '40', autocapitalize: 'words' });
  const s1 = sifreAlani('Şifre', 'new-password', `En az ${EN_KISA_SIFRE} karakter. Uzun olması daha güvenlidir.`);
  const s2 = sifreAlani('Şifre (tekrar)', 'new-password');
  const hata = hataYeri();
  const dugme = el('button', { class: 'birincil', type: 'submit' }, 'Hesap oluştur');
  goster(yer,
    el('div', {}, el('h1', {}, 'Hesabını oluştur'),
      el('p', { class: 'ikincil' }, eskiKayit
        ? 'Bu telefondaki kayıtların bulundu. Hesabını oluşturunca şifrelenip korunacaklar.'
        : 'Hesabın yalnızca bu telefonda oluşur. Bilgilerin şifrenle kilitlenir; yapay zekâyı sen açıp soru göndermedikçe telefondan çıkmaz.')),
    el('form', {
      class: 'kart', novalidate: true, onsubmit: gonderici(dugme, hata, 'Oluşturuluyor…', () => {
        if (!ad.value.trim()) return 'Adını yaz.';
        return sifreSorunu(s1.kutu.value, s2.kutu.value) ?? olustur(ad.value.trim(), s1.kutu.value);
      }),
    }, el('label', { class: 'alan' }, 'Adın', ad), s1.alan, s2.alan, gosterKutusu(s1.kutu, s2.kutu),
    el('p', { class: 'uyari' }, 'Şifreni unutursan kayıtların açılamaz, kimse sıfırlayamaz. Telefonunun şifre yöneticisine kaydet.'),
    hata, dugme),
    eskiKayit ? null : el('label', { class: 'normal yedek-sec' }, 'Yedekten geri yükle', yedekGirdisi()));
}

export function girisCiz(yer, { ad, gir, onceki, oncekineDon, sifirla }) {
  const s = sifreAlani('Şifre', 'current-password');
  const hata = hataYeri();
  const dugme = el('button', { class: 'birincil', type: 'submit' }, 'Giriş yap');
  goster(yer,
    el('div', {}, el('h1', {}, `Merhaba, ${ad}`),
      el('p', { class: 'ikincil' }, onceki ? 'Yedeği açmak için, yedeği aldığın zamanki şifreni yaz.' : 'Kayıtlarını açmak için şifreni yaz.')),
    el('form', {
      class: 'kart', novalidate: true, onsubmit: gonderici(dugme, hata, 'Açılıyor…', async () => {
        const sorun = s.kutu.value ? await gir(s.kutu.value) : 'Şifreni yaz.';
        if (sorun) s.kutu.select();
        return sorun;
      }),
    },
    // Şifre yöneticisi hangi hesap olduğunu buradan anlar.
    el('input', { class: 'gizli', autocomplete: 'username', value: ad, readonly: true, tabindex: '-1', 'aria-hidden': 'true' }),
    s.alan, gosterKutusu(s.kutu), hata, dugme),
    onceki ? el('button', { type: 'button', class: 'normal', onclick: oncekineDon }, 'Vazgeç, önceki kayıtlarıma dön') : null,
    el('details', { class: 'kart unuttum' }, el('summary', {}, 'Şifremi unuttum'),
      el('p', { class: 'ikincil' }, 'Kayıtların şifrenle kilitli olduğu için şifre sıfırlanamaz. Önce telefonunun şifre yöneticisine bak. Bulamazsan kayıtları silip yeniden başlayabilirsin.'),
      el('button', { type: 'button', class: 'tehlike', onclick: sifirla }, 'Kayıtları sil ve yeniden başla')));
}

export function sifreDegistirFormu(degistir) {
  const eski = sifreAlani('Şimdiki şifre', 'current-password');
  const s1 = sifreAlani('Yeni şifre', 'new-password');
  const s2 = sifreAlani('Yeni şifre (tekrar)', 'new-password');
  const hata = hataYeri();
  const dugme = el('button', { class: 'normal', type: 'submit' }, 'Şifreyi değiştir');
  return el('details', { class: 'unuttum' }, el('summary', {}, 'Şifre değiştir'),
    el('form', {
      class: 'ic-form', novalidate: true,
      onsubmit: gonderici(dugme, hata, 'Değiştiriliyor…', () => sifreSorunu(s1.kutu.value, s2.kutu.value) ?? degistir(eski.kutu.value, s1.kutu.value)),
    }, eski.alan, s1.alan, s2.alan, gosterKutusu(eski.kutu, s1.kutu, s2.kutu), hata, dugme));
}
