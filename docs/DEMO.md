# Demo senaryosu

Sunumda platformu baştan sona göstermek için adım adım akış. Yaklaşık 12 dakika sürer. Bütün adımlar canlı demoda (https://jam.bugrayildirim.tr) veya yerelde `npm run seed && npm start` sonrasında çalışır.

Yerelde bütün demo hesaplarının parolası `Jamhane2026!`. Canlı demonun parolası farklıdır; sunucudaki `.env` dosyasında (`DEMO_PAROLA`) durur ve burada paylaşılmaz.

| Hesap | Bu senaryodaki rolü |
|---|---|
| `organizator@jamhane.test` | Organizatör: başvuru seçimi, takımlar, yoklama, hakediş, yayın |
| `p5@ogr.balikesir.edu.tr` | Katılımcı: "Kayıp Sprite" takımında, "Kayıp Kare" oyununu geliştiriyor |
| `p11@ogr.balikesir.edu.tr` | Başka bir takımdaki katılımcı: halk oylamasında oy verir |
| `juri@jamhane.test` | Jüri: teslim edilen oyunu oynar ve puanlar |
| `egitmen@jamhane.test` | Eğitmen: kendi hakedişini ve eğitimlerini görür |

## Sunumdan önce

Demo verisindeki tarihler, verinin yüklendiği ana göre hesaplanıyor (Game Jam 2026'nın teslimine yaklaşık 28 saat kalmış oluyor). Sunumdan birkaç saat önce veriyi sıfırlamak geri sayımları ve aşamaları tazeler, önceki denemelerde verilen oyları ve puanları da siler:

```bash
cd ~/jamhane && docker compose exec app node --import tsx src/db/seed.ts && docker compose restart app
```

Komut, hesapların parolasını `.env`'deki `DEMO_PAROLA` değerine ayarlar. Değer boşsa canlıda rastgele bir parola üretir ve komutun çıktısına bir kez yazar.

İki tarayıcı penceresi (biri gizli pencere) açık tutmak, rol değiştirirken çıkış yapma ihtiyacını azaltır. QR yoklama adımı için telefonda `p5` ile giriş yapılmış olmalı.

## 1. Ziyaretçi gözüyle (giriş yapmadan, 2 dk)

1. **Ana sayfa:** Etkinlik kartlarında her etkinliğin kendi rengi ve aşama çubuğu var. Sayfanın altındaki voksel bahçede hayvanlar oynuyor.
2. **BAÜN Game Jam 2026** kartına tıkla. İris geçişiyle etkinlik sayfası açılır: bölüm haritasında jam aşaması parlıyor, sağ üstte teslime geri sayım, altında açıklanmış tema ("Bir şey eksik").
3. Üst menüden **Arşiv → BAÜN Oyun Kampı 2025**: sonuçlar, takımlar ve ekip. **Fener**'e tıkla, arcade kabininde Enter ile oyunu başlat. P ile duraklat, F ile tam ekran.
   - Söylenecek: oyun ayrı bir alan adında (`oyun.…`) ve `allow-same-origin` olmayan sandbox iframe'de çalışıyor; ana sitenin çerezlerine ve sayfasına erişemiyor.
4. **Belge doğrula:** `JH-DEMO2025OK` yaz, geçerli eğitmen belgesi çıkar. Sonra `JH-IPTAL00001` yaz, iptal edilmiş belge iptal nedeniyle gösterilir.

## 2. Organizatör (4 dk)

`organizator@jamhane.test` ile giriş yap. Panelde dört etkinlik var; organizatör yalnızca kendi etkinliklerini yönetebiliyor.

1. **Kış Jam 2027 → Başvurular:** Adaylar ağırlıklı puana göre sıralı. Bazı adayların yanında **"Önceki ret: 1"** etiketi var: sistem daha önceki etkinliklerde reddedilmiş başvuruları öğrenci numarasından buluyor ve etkinlik ayarına göre bonus puan ekliyor. **Asil/yedek listeyi oluştur** kontenjana göre listeyi hazırlar.
2. **Game Jam 2026 → Takımlar:** Ön izlemede, katılımcılar programcı ve tasarımcı dengesine göre takımlara dağıtılıyor. **Yeniden karıştır** başka bir dağılım üretir; kullanılan seed kaydedildiği için aynı dağılım tekrar üretilebilir. Mevcut takımlar zaten uygulanmış durumda, yeniden uygulamaya gerek yok.
3. **Kamp → "Jam stratejisi ve kapsam yönetimi" → Yoklama:** Ekranda QR kod açılır, kod her dakika yenilenir. Telefonda `p5` ile QR'ı okut: "yoklaman alındı" mesajı gelir. Aynı QR'ı ikinci kez okutursan "yoklaman zaten alınmış" hatası verir.
4. **Hakediş:** Eğitmenlerin süreleri ve tutarları. Ödenmiş ya da onaylanmış bir hakediş sessizce değiştirilemez; **Süreyi düzelt** düzeltme nedeni ister ve değişiklik denetim kaydına geçer.
5. **Jam → Salon ekranını aç:** Projeksiyon için tam ekran sayfa açılır: büyük geri sayım, tema, takımların teslim durumu ve son devloglar; dakikada bir kendini yeniler. Sonra Jam sekmesine dön: takımların teslim durumu ve açık destek talebi. **Kayıp Kare** için **Onayla ve yayınla**'ya bas. Oyun artık herkese açık ve halk oylamasına katılabiliyor.
6. **Özet → Raporlar:** CSV raporları indirilebiliyor. `=`, `+`, `-` veya `@` ile başlayan hücreler formül olarak çalışmasın diye etkisizleştiriliyor.

## 3. Katılımcı (2 dk)

`p5@ogr.balikesir.edu.tr` ile giriş yap.

1. **Panel:** Başvurular, iki etkinlikteki takımlar ve 2025 katılım belgesi (PDF indir).
2. **Takımın: Kayıp Sprite:** Görev panosunda bir görevi **Sürüyor**'dan **Bitti**'ye taşı. Devlog paylaş. Oyun teslimi bölümünde sürümler ve final sürüm görünüyor. Jam süresi bittiğinde teslim kapanır.
3. **Kayıp Kare**'nin oyun sayfasında **oy ver**: "Kendi takımının oyununa oy veremezsin." hatası gelir. Oy kutusu, organizatör oyunu yayınladıktan sonra görünür (Organizatör, 5. adım); o adımı atladıysan önce onu yap.

`p11@ogr.balikesir.edu.tr` ile giriş yapıp aynı oyuna oy ver: "Oy verildi, teşekkürler!" gelir, oy düğmesi kaybolur ve yerine "Bu oyuna oy verdin." yazar. Biri isteği elle tekrar gönderse bile sunucu "oy hakkını zaten kullandın" diye reddeder; kişi başı tek oy veritabanında `UNIQUE` kısıtıyla da korunuyor.

## 4. Jüri (2 dk)

`juri@jamhane.test` ile giriş yap. **Jüri değerlendirmesi (Game Jam 2026)**'ya gir.

1. **Kayıp Kare:** Oyun sayfadaki kabinde oynanabiliyor. Altında beş kriter ve ağırlıkları var (oynanış %30, temaya uygunluk %25, görsel ve ses %20, teknik %15, özgünlük %10).
2. Puanları ver, geri bildirim yaz, **Taslak kaydet**. Sonra **Değerlendirmeyi onayla**.
   - Söylenecek: onaylanan puan bir daha değiştirilemiyor; bu kural uygulamada ve veritabanında bir tetikleyiciyle iki kez uygulanıyor. Jüri yalnızca kendi puanını görüyor, diğer jürilerin puanlarını göremiyor.

## 5. Eğitmen (1 dk)

`egitmen@jamhane.test` ile giriş yap.

1. **Hakedişlerin:** Yalnızca kendi eğitimleri, süreleri ve ödeme durumu. Başka bir eğitmenin ücretine erişim yok.
2. **Eğitimlerin (Game Jam 2026):** Materyal paylaşma ve katılımcı sorularını yanıtlama.

## Sorulursa: güvenlik

- **Yetki:** Roller etkinlik bazında. Aynı kişi bir etkinlikte jüri, diğerinde katılımcı olabilir. Her istek sunucuda rol ve kaynak sahipliğiyle kontrol ediliyor (başka birinin transkriptini veya hakedişini adresi değiştirerek açmak mümkün değil).
- **Formlar:** Bütün formlarda CSRF belirteci var; sayfalarda satır içi script yok, CSP yalnızca kendi dosyalarına izin veriyor.
- **Giriş:** Parolalar scrypt ile saklanıyor; IP ve hesap başına deneme sınırı var.
- **Testler:** `npm test` şartnamedeki 23 kritik senaryoyu (eş zamanlı kabul, mükerrer yoklama, jüri kilidi, zip-slip gibi) otomatik çalıştırıyor.
