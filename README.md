# Bütçe Takip

Maaş gününe kadar **bugün ne kadar harcayabileceğini** gösteren, iPhone'da ana ekrana eklenen bütçe defteri.

- Kayıtlar telefonda (tarayıcının deposunda) durur. Tek istisna yapay zekâdır: kullanıcı kendi anahtarını girip soru gönderirse, soru, son iki soru-cevap ve ekranda gösterilen özet Groq'a (api.groq.com) gider.
- Hesap cihazda oluşur. Kayıtlar ve yedekler şifreden türetilen anahtarla şifrelenir (PBKDF2, AES-GCM); yalnızca hesap adı açık durur. Unutulan şifre kurtarılamaz.
- Sekmeler: Bugün, Özet, Grafikler, Borçlar, Ayarlar. Sayfayı kaydırarak veya parmağı alt menüde gezdirerek geçilir.
- Kategori limiti, hızlı kayıt, fatura takvimi ve yedek hatırlatması. Hatırlatmalar uygulama açıkken görünür.
- Borçlara isteğe bağlı son ödeme günü: günü yaklaşınca (7 gün kala) veya geçince Bugün ekranında en az ödemenin kalanı hatırlatılır.
- "Alsam mı?": Bugün ekranında bir fiyat yazınca bu dönemin kalan parası ve günlük sınırın nasıl değişeceği, borç varsa aynı paranın faizi en yüksek borca gitmesinin faize etkisi görünür. Hiçbir şey kaydedilmez.
- Borç danışmanı: hazır soruları telefonda cevaplar, serbest soruları isteğe bağlı olarak Groq'taki `openai/gpt-oss-120b` modeline sorar. Groq'un ücretsiz hesabı yeterlidir.
- Yapay zekâ dışındaki her şey ilk açılıştan sonra internetsiz çalışır.
- Kurulacak paket veya derleme adımı yoktur: düz HTML, CSS ve JavaScript.

## Hesap nasıl yapılıyor?

- Dönem, maaş gününden bir sonraki maaş gününün öncesine kadar sürer. Ay kısaysa maaş günü ayın son günü sayılır.
- Harcanabilir para = gelir − sabit giderler − aylık borç ödemesi + ek gelir − harcamalar.
- Günlük sınır = gün başındaki harcanabilir para ÷ bugün dahil kalan gün.
- Dönem ortasında başlanırsa gelir yerine kullanıcının girdiği "elimdeki para" kullanılır; borç ödemeleri ondan da düşülür.
- Borç ödemesi yazılınca kalan borç azalır, harcama sınırı değişmez; plandan fazla ödenen kısım sınırdan düşer.
- Önceki dönemden artan para yeni döneme eklenmez.
- Borç planı her ay faizi ekler, asgarileri öder, kalanı seçilen yönteme göre dağıtır. Finansal danışmanlık değildir.
- Borç hatırlatması: maaş dönemine düşen son ödeme günü esas alınır; ay kısaysa ayın son günü sayılır. O dönem yazılan ödemeler, borcun dönem başındaki en az ödemesinden düşülür. Avans hesapta ödeme günü sorulmaz.
- "Alsam mı?" hesabı: yeni günlük sınır = (gün başındaki harcanabilir para − fiyat) ÷ bugün dahil kalan gün. Faiz kazancı, borç planının fiyat kadar düşük borçla yeniden hesaplanmasıyla bulunur.
- Avans hesap (kredili mevduat hesabı) faizi = tutar × aylık faiz × gün ÷ 30, üstüne %15 KKDF ve %15 BSMV. En az ödemesi işleyen faizdir. Diğer borçlarda vergi ve ücretler dahil değildir.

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
| `js/yapayzeka.js` | Groq bağlantısı |
| `js/kasa.js` | Şifreleme |
| `js/depo.js` | Saklama, denetleme ve yedek |
| `js/giris.js` | Hesap oluşturma ve giriş ekranları |
| `js/grafik.js` | Sütun grafiği |
| `js/dom.js` | Ekran kurmaya yarayan ortak parçalar |
| `js/app.js` | Sekmeler ve pencereler |
| `sw.js` | İnternetsiz çalışma; yeni bir dosya eklenince listesine de yazılmalı |
| `scripts/simge.py` | Simgeleri yeniden üretir |
