// Bütçe verisini kullanıcının şifresiyle şifreler (PBKDF2 + AES-GCM, tarayıcının kendi araçları).
// Şifre hiçbir yerde saklanmaz; unutulursa veri açılamaz.

const TEKRAR = 600_000;
export const EN_KISA_SIFRE = 6;

const metneCevir = (baytlar) => {
  let s = '';
  for (const b of baytlar) s += String.fromCharCode(b);
  return btoa(s);
};
const bayta = (metin) => Uint8Array.from(atob(metin), (c) => c.charCodeAt(0));
const rastgele = (n) => crypto.getRandomValues(new Uint8Array(n));

async function anahtarUret(sifre, tuz, tekrar) {
  const ham = await crypto.subtle.importKey('raw', new TextEncoder().encode(sifre.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bayta(tuz), iterations: tekrar },
    ham, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

/** Yeni şifre için oturum bilgisi. Anahtar yalnızca bellekte durur. */
export async function oturumOlustur(ad, sifre) {
  const tuz = metneCevir(rastgele(16));
  return { ad, tuz, tekrar: TEKRAR, anahtar: await anahtarUret(sifre, tuz, TEKRAR) };
}

/** Veriyi şifreler. Sonuçta yalnızca hesap adı açık okunur. */
export async function kasaKapat(veri, { ad, tuz, tekrar, anahtar }) {
  const iv = rastgele(12);
  const sifreli = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, anahtar, new TextEncoder().encode(JSON.stringify(veri)));
  return { kasa: 1, ad, tuz, tekrar, iv: metneCevir(iv), veri: metneCevir(new Uint8Array(sifreli)) };
}

/** Şifre yanlışsa hata verir. */
export async function kasaAc(kasa, sifre) {
  const { ad, tuz, tekrar } = kasa;
  const anahtar = await anahtarUret(sifre, tuz, tekrar);
  const acik = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bayta(kasa.iv) }, anahtar, bayta(kasa.veri));
  return { oturum: { ad, tuz, tekrar, anahtar }, veri: JSON.parse(new TextDecoder().decode(acik)) };
}

export function kasaDogrula(k) {
  const b64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
  if (!(k?.kasa === 1 && typeof k.ad === 'string' && k.ad.length <= 40
    && b64(k.tuz) && b64(k.iv) && b64(k.veri)
    && Number.isInteger(k.tekrar) && k.tekrar >= 100_000 && k.tekrar <= 5_000_000)) {
    throw new Error('Geçersiz kasa');
  }
  return { kasa: 1, ad: k.ad, tuz: k.tuz, tekrar: k.tekrar, iv: k.iv, veri: k.veri };
}
