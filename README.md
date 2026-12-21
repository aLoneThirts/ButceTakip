# Bütçe Takip

Maaş gününe kadar **bugün ne kadar harcayabileceğini** gösteren, iPhone'da ana ekrana eklenen bütçe defteri.

- Kayıtlar telefonda (tarayıcının deposunda) durur. Tek istisna yapay zekâdır: kullanıcı kendi anahtarını girip soru gönderirse, ekranda gösterilen özet Claude'a (api.anthropic.com) gider.
- Hesap cihazda oluşur. Kayıtlar ve yedekler şifreden türetilen anahtarla şifrelenir (PBKDF2, AES-GCM); yalnızca hesap adı açık durur. Unutulan şifre kurtarılamaz.
- Sekmeler: Bugün, Özet, Grafikler, Borçlar, Ayarlar. Sayfayı kaydırarak veya parmağı alt menüde gezdirerek geçilir.
- Kategori limiti, hızlı kayıt, fatura takvimi ve yedek hatırlatması. Hatırlatmalar uygulama açıkken görünür.
- Borç danışmanı: hazır soruları telefonda cevaplar, serbest soruları isteğe bağlı olarak Claude'a sorar.
- Yapay zekâ dışındaki her şey ilk açılıştan sonra internetsiz çalışır.
- Kurulacak paket veya derleme adımı yoktur: düz HTML, CSS ve JavaScript.

## Hesap nasıl yapılıyor?

- Dönem, maaş gününden bir sonraki maaş gününün öncesine kadar sürer. Ay kısaysa maaş günü ayın son günü sayılır.
- Harcanabilir para = gelir − sabit giderler − aylık borç ödemesi + ek gelir − harcamalar.
- Günlük sınır = gün başındaki harcanabilir para ÷ bugün dahil kalan gün.
- Dönem ortasında başlanırsa gelir yerine kullanıcının girdiği "elimdeki para" kullanılır; borç ödemeleri ondan da düşülür.
- Borç ödemesi yazılınca kalan borç azalır, harcama sınırı değişmez; plandan fazla ödenen kısım sınırdan düşer.
- Önceki dönemden artan para yeni döneme eklenmez.
- Borç planı her ay faizi ekler, asgarileri öder, kalanı seçilen yönteme göre dağıtır. Vergi ve ücretler dahil değildir; finansal danışmanlık değildir.

## Bilgisayarda çalıştırma

```
npm start   # http://localhost:5173
npm test
npm run surum   # göndermeden önce: telefonların yeni sürümü almasını sağlar
```

## Dosyalar

| Dosya | Görevi |
|---|---|
| `js/hesap.js` | Tutar, tarih ve bütçe hesapları |
| `js/borc.js` | Borç kapatma planı ve öneriler |
| `js/hatirlat.js` | Limit, ödeme ve yedek hatırlatmaları |
| `js/danisman.js` | Hazır borç soruları ve yapay zekâya giden özet |
| `js/danismanEkrani.js` | Danışman penceresi ve yapay zekâ ayarı |
| `js/yapayzeka.js` | Claude bağlantısı |
| `js/claude-sdk.js` | Anthropic'in resmî paketi, tek dosya hâlinde (elle değiştirilmez) |
| `js/kasa.js` | Şifreleme |
| `js/depo.js` | Saklama, denetleme ve yedek |
| `js/giris.js` | Hesap oluşturma ve giriş ekranları |
| `js/grafik.js` | Sütun grafiği |
| `js/dom.js` | Ekran kurmaya yarayan ortak parçalar |
| `js/app.js` | Sekmeler ve pencereler |
| `sw.js` | İnternetsiz çalışma; yeni bir dosya eklenince listesine de yazılmalı |
| `scripts/simge.py` | Simgeleri yeniden üretir |

## Claude paketini yenileme

Boş bir klasörde (proje dışında):

```
npm install @anthropic-ai/sdk@1.23.0 esbuild@0.28.2
echo "export { default } from '@anthropic-ai/sdk';" > giris.js
npx esbuild giris.js --bundle --format=esm --platform=browser --target=safari16 --minify --legal-comments=eof --outfile=claude-sdk.js
```

Çıkan dosya `js/claude-sdk.js` olur; başındaki lisans satırları korunur.
