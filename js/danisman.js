// Borç danışmanı: hazır soruların telefonda hesaplanan cevapları ve yapay zekâya gidecek özet.
import { KATEGORILER, avansFaizi, borcFaizi, donemBul, enAzOdeme, durumHesapla, gunEkle, kategoriOzeti, tutarYaz } from './hesap.js';
import { YONTEMLER, aylikFaiz, borcPlani, odemeOnerisi } from './borc.js';

const lira = (kurus) => tutarYaz(Math.floor(kurus / 100) * 100);
const oranYaz = (oran) => `%${String(oran / 100).replace('.', ',')}`;
const toplam = (liste, alan) => liste.reduce((t, x) => t + x[alan], 0);
const acikBorclar = (veri) => veri.borclar.filter((b) => b.kalan > 0);
const oncekiDonem = (veri, bugun) => donemBul(gunEkle(donemBul(bugun, veri.ayarlar.maasGunu).bas, -1), veri.ayarlar.maasGunu);

/** En çok harcanan kategoriler: tamamlanan son dönem, o boşsa bu dönem. */
function enCokHarcanan(veri, bugun) {
  const onceki = kategoriOzeti(veri.kayitlar, oncekiDonem(veri, bugun));
  return onceki.satirlar.length ? onceki : kategoriOzeti(veri.kayitlar, donemBul(bugun, veri.ayarlar.maasGunu));
}

function nasilKapatirim(veri, bugun) {
  const acik = acikBorclar(veri);
  const plan = borcPlani(acik, veri.borcEk, veri.borcYontemi);
  const oneri = odemeOnerisi(veri, bugun);
  const cevap = [`Toplam borcun ${tutarYaz(toplam(acik, 'kalan'))}. Her ay yaklaşık ${tutarYaz(aylikFaiz(acik))} faiz işliyor.`];
  cevap.push(plan
    ? `Şu anki planınla ${plan.ay} ayda biter ve ${tutarYaz(plan.faiz)} faiz ödersin.`
    : 'Şu anki ödemelerinle borcun bitmiyor, çünkü ödediğin para faizi karşılamıyor.');
  if (oneri.bosta <= 0) {
    cevap.push('Sabit giderlerin ve en az ödemelerin gelirinin tamamını alıyor. Ödemeyi geciktirmeden bankanı ara, taksitlendirme ve yapılandırma seçeneklerini sor.');
  } else if (oneri.ek > veri.borcEk && oneri.plan) {
    cevap.push(`Ayda ${tutarYaz(oneri.ek)} ek ödeme yaparsan ${oneri.plan.ay} ayda biter. Bunu Borçlar ekranındaki “Bu planı uygula” düğmesiyle seçebilirsin.`);
  }
  if (plan && acik.length > 1) cevap.push(`Kapanma sırası: ${plan.sira.map((s) => s.ad).join(', ')}.`);
  return cevap;
}

function neKadarHarcayayim(veri, bugun) {
  const d = durumHesapla(veri, bugun);
  const cevap = [];
  if (d.kalan < 0) cevap.push(`Bu dönemin parasını ${tutarYaz(-d.kalan)} aştın. Maaş gününe kadar yalnızca zorunlu harcama yap; fazlası yeni borç demek.`);
  else if (d.bugunKalan < 0) cevap.push(`Bugünkü sınırını ${lira(-d.bugunKalan)} aştın. Bugün başka harcama yapma, yarından itibaren günde ${lira(d.yarinSinir ?? 0)} harcayabilirsin.`);
  else cevap.push(`Bugün en çok ${lira(d.bugunKalan)} harca. Bu sınıra uyarsan paran maaş gününe kadar yeter.`);
  if (d.borc.ayrilan > 0) cevap.push(`Borçların için ${tutarYaz(d.borc.ayrilan)} ayırdım, sınırın bu para düşüldükten sonraki tutar.`);
  return cevap;
}

function hangisiOnce(veri) {
  const acik = acikBorclar(veri);
  if (acik.length === 1) return [`Tek borcun var: ${acik[0].ad}. Elinde kalan ek parayı ona yatır.`];
  const [faizli] = [...acik].sort(YONTEMLER.faiz.sirala);
  const [kucuk] = [...acik].sort(YONTEMLER.kucuk.sirala);
  const cevap = ['Önce bütün borçların en az ödemesini yap. Geciken ödeme ek faiz getirir.'];
  if (faizli.id === kucuk.id) return [...cevap, `Kalan parayı “${faizli.ad}” borcuna yatır. Hem faizi en yüksek hem de en çabuk bitecek olan o.`];
  return [...cevap,
    `Daha az faiz ödemek için kalan parayı “${faizli.ad}” borcuna yatır. Aylık faizi ${oranYaz(faizli.oran)}.`,
    `Çabuk sonuç görmek istersen “${kucuk.ad}” ile başla. En az kalan borç o: ${tutarYaz(kucuk.kalan)}.`];
}

function yeniBorcYapmamak(veri, bugun) {
  const d = durumHesapla(veri, bugun);
  return [
    d.kalan < 0 ? `Bu dönem ${tutarYaz(-d.kalan)} açığın var. Önce harcamayı durdur ki açık büyümesin.`
      : `Maaş gününe kadar ${tutarYaz(d.kalan)} paran var. Bunun üstündeki her harcama yeni borç olur.`,
    ...acikBorclar(veri).filter((b) => b.tur === 'avans' && b.oran > 0).slice(0, 1)
      .map((b) => `Avans hesabı yedek paran gibi görme. Oradan 1.000 TL kullanıp bir ay beklersen ${tutarYaz(avansFaizi(100_000, b.oran, 30))} faiz ödersin.`),
    'Kredi kartıyla yeni taksit yapma. Kartı günlük harcamada kullanıyorsan banka kartına veya nakde geç.',
    'Bir şey almadan önce Bugün ekranındaki sınıra bak. Sınırı aşıyorsa bir gün bekle.',
    'Bir borç kapanınca onun ödemesini harcamaya katma, sıradaki borca aktar.',
    'Borçlar azalınca küçük bir acil durum parası biriktir. Beklenmedik masraf çıkınca karta yüklenmezsin.',
  ];
}

function neredenKisayim(veri, bugun) {
  const { satirlar } = enCokHarcanan(veri, bugun);
  if (!satirlar.length) return ['Henüz yeterince harcama kaydın yok. Birkaç gün harcamalarını yaz, nereden kısabileceğini söyleyeyim.'];
  const acik = acikBorclar(veri);
  const [ilk] = satirlar;
  const kisinti = Math.floor(ilk.tutar / 5 / 10_000) * 10_000;
  const cevap = [`En çok harcadıkların: ${satirlar.slice(0, 3).map((s) => `${s.kategori.ad} ${tutarYaz(s.tutar)}`).join(', ')}.`];
  if (kisinti > 0) {
    const eski = borcPlani(acik, veri.borcEk, veri.borcYontemi);
    const yeni = borcPlani(acik, veri.borcEk + kisinti, veri.borcYontemi);
    const sonuc = yeni && !eski ? ` Borcun ${yeni.ay} ayda biter.` : yeni && yeni.ay < eski.ay ? ` Borcun ${eski.ay - yeni.ay} ay erken biter.` : '';
    cevap.push(`${ilk.kategori.ad} harcamanı beşte bir azaltırsan ayda ${tutarYaz(kisinti)} borca gidebilir.${sonuc}`);
  }
  if (!veri.limitler[ilk.kategori.id]) cevap.push(`Ayarlar’dan ${ilk.kategori.ad} için limit koyarsan sınıra yaklaşınca uyarırım.`);
  return cevap;
}

export const SORULAR = [
  { id: 'nasil', soru: 'Borçlarımı nasıl kapatabilirim?', cevapla: nasilKapatirim },
  { id: 'bugun', soru: 'Bugün ne kadar harcamalıyım?', cevapla: neKadarHarcayayim },
  { id: 'once', soru: 'Hangi borcu önce ödemeliyim?', cevapla: hangisiOnce },
  { id: 'yeni', soru: 'Yeni borç yapmamak için ne yapmalıyım?', cevapla: yeniBorcYapmamak },
  { id: 'kis', soru: 'Nereden kısabilirim?', cevapla: neredenKisayim },
];

/**
 * Yapay zekâya gidecek bilgilerin tamamı. Ekranda da aynen bu metin gösterilir.
 * Hesap adı, notlar, tek tek kayıtlar ve sabit giderlerin adları bilerek yazılmaz.
 */
export function ozetMetni(veri, bugun) {
  const { ayarlar, sabitler, borclar, borcEk, borcYontemi } = veri;
  const d = durumHesapla(veri, bugun);
  const acik = acikBorclar(veri);
  const oneri = odemeOnerisi(veri, bugun);
  const harcama = (o) => (o.satirlar.length
    ? o.satirlar.map((s) => `${s.kategori.ad} ${tutarYaz(s.tutar)}`).join(', ') : 'kayıt yok');
  const planYaz = (p) => (p ? `${p.ay} ay, toplam ${tutarYaz(p.faiz)} faiz, sıra: ${p.sira.map((s) => s.ad).join(', ')}` : 'bu ödemeyle bitmiyor');
  const limitler = KATEGORILER.filter((k) => veri.limitler[k.id]).map((k) => `${k.ad} ${tutarYaz(veri.limitler[k.id])}`);
  return [
    `Tarih: ${bugun}`,
    `Aylık net gelir: ${tutarYaz(ayarlar.gelir)} (maaş günü: ayın ${ayarlar.maasGunu}. günü)`,
    `Aylık sabit giderler toplamı: ${tutarYaz(toplam(sabitler, 'tutar'))}`,
    `Maaşa kalan gün: ${d.kalanGun}`,
    `Maaşa kadar harcanabilir para: ${tutarYaz(d.kalan)}`,
    `Bugün için kalan harcama sınırı: ${tutarYaz(d.bugunKalan)}`,
    `Bu dönem borçlara ayrılan: ${tutarYaz(d.borc.ayrilan)}, ödenen: ${tutarYaz(d.borc.odenen)}`,
    '',
    'Borçlar:',
    ...borclar.map((b) => (b.kalan > 0
      ? b.tur === 'avans' ? `- ${b.ad} (avans hesap, faiz her gün işler): kullanılan ${tutarYaz(b.kalan)}, aylık faiz ${oranYaz(b.oran)}, vergilerle aylık maliyeti ${tutarYaz(borcFaizi(b))}, aylık en az ödeme ${tutarYaz(enAzOdeme(b))}`
        : `- ${b.ad}: kalan ${tutarYaz(b.kalan)}, aylık faiz ${oranYaz(b.oran)}, aylık en az ödeme ${tutarYaz(b.asgari)}` : `- ${b.ad}: bitti`)),
    `Toplam borç: ${tutarYaz(toplam(acik, 'kalan'))}, bu ay işleyecek faiz yaklaşık ${tutarYaz(aylikFaiz(acik))}`,
    `En az ödemeler dışında aylık ek ödeme: ${tutarYaz(borcEk)}`,
    `Seçili yöntem: ${YONTEMLER[borcYontemi].ad}`,
    ...Object.entries(YONTEMLER).map(([id, y]) => `“${y.ad}” planı: ${planYaz(borcPlani(acik, borcEk, id))}`),
    oneri.ek > 0 ? `Uygulamanın önerdiği aylık ek ödeme: ${tutarYaz(oneri.ek)} (${planYaz(oneri.plan)})` : 'Uygulama ek ödeme için boşta para bulamadı.',
    '',
    `Önceki dönem harcamaları: ${harcama(kategoriOzeti(veri.kayitlar, oncekiDonem(veri, bugun)))}`,
    `Bu dönem harcamaları: ${harcama(kategoriOzeti(veri.kayitlar, d.donem))}`,
    limitler.length ? `Kategori limitleri: ${limitler.join(', ')}` : 'Kategori limiti yok.',
  ].join('\n');
}
