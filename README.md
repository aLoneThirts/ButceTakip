# Bütçe Takip

Maaş gününe kadar **bugün ne kadar harcayabileceğini** gösteren, iPhone'da ana ekrana eklenen bütçe defteri.

- Kayıtlar yalnızca telefonda (tarayıcının deposunda) durur, hiçbir yere gönderilmez.
- Hesap cihazda oluşur. Kayıtlar ve yedekler şifreden türetilen anahtarla şifrelenir (PBKDF2, AES-GCM); yalnızca hesap adı açık durur. Unutulan şifre kurtarılamaz.
- Sekmeler: Bugün, Özet, Grafikler, Borçlar, Ayarlar. Sayfayı kaydırarak veya parmağı alt menüde gezdirerek geçilir.
- Kategori limiti, hızlı kayıt, fatura takvimi ve yedek hatırlatması. Hatırlatmalar uygulama açıkken görünür.
- İlk açılıştan sonra internetsiz çalışır.
- Kurulacak paket veya derleme adımı yoktur: düz HTML, CSS ve JavaScript.

## Hesap nasıl yapılıyor?

- Dönem, maaş gününden bir sonraki maaş gününün öncesine kadar sürer. Ay kısaysa maaş günü ayın son günü sayılır.
- Harcanabilir para = gelir − sabit giderler − aylık borç ödemesi + ek gelir − harcamalar.
- Günlük sınır = gün başındaki harcanabilir para ÷ bugün dahil kalan gün.
- Dönem ortasında başlanırsa gelir yerine kullanıcının girdiği "elimdeki para" kullanılır.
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
| `js/kasa.js` | Şifreleme |
| `js/depo.js` | Saklama, denetleme ve yedek |
| `js/giris.js` | Hesap oluşturma ve giriş ekranları |
| `js/grafik.js` | Sütun grafiği |
| `js/dom.js` | Ekran kurmaya yarayan ortak parçalar |
| `js/app.js` | Sekmeler ve pencereler |
| `sw.js` | İnternetsiz çalışma; yeni bir dosya eklenince listesine de yazılmalı |
| `scripts/simge.py` | Simgeleri yeniden üretir |
