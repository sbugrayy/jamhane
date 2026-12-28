# JAMHANE

Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam yönetim platformu. Başvurudan arşive kadar bütün süreç tek uygulamada: başvuru, seçim, kabul, eğitim kampı, yoklama, eğitmen hakedişi, yaratıcı girdiler, takım oluşturma, jam, teslim, jüri, halk oylaması, sertifika, bütçe ve arşiv.

**Canlı demo:** https://jam.bugrayildirim.tr (veriler sentetik)

![JAMHANE ana sayfası: piksel parallax, 3B oyun kartuşu ve platform istatistikleri](docs/img/ana-sayfa.png)

Tasarım konsepti **"level tasarım defteri"**: zemin milimetrik kâğıt, etkinliğin yaşam döngüsü bir oyun *bölüm haritası* olarak çiziliyor. Geri sayım ve skorlar piksel HUD fontunda gösteriliyor. Her etkinliğin kendi renkleri, yazı tipi, deseni ve ana sayfa düzeni var. Tema sürümleri korunuyor.

### Ekranlar

| Etkinlik sayfası | Oyun galerisi |
|---|---|
| ![Bölüm haritası, teslime kalan süre ve açıklanan yarışma teması](docs/img/etkinlik.png) | ![Bütün etkinliklerin oyunları, yıla ve türe göre süzgeç](docs/img/galeri.png) |
| **Arcade kabini** | **Arşiv** |
| ![Teslim edilen HTML5 oyunun kabin içinde oynatılması](docs/img/oyun-kabini.png) | ![Tamamlanmış etkinliğin sonuçları, takımları ve istatistikleri](docs/img/arsiv.png) |
| **Organizatör paneli** | **Başvurular ve seçim** |
| ![Etkinlik özeti: aşama, kontenjanlar, fakülte ve sınıf dağılımı](docs/img/organizator-paneli.png) | ![Ağırlıklı puana göre sıralı adaylar ve önceki ret etiketi](docs/img/basvurular.png) |
| **Salon ekranı (projeksiyon)** | **Takım alanı** |
| ![Dev geri sayım, tema, takımların teslim durumu ve son devloglar](docs/img/salon-ekrani.png) | ![Görev panosu, üyeler, takım bilgileri ve teslime kalan süre](docs/img/takim-alani.png) |

**Jam yolculuğu:** ana sayfada kaydırdıkça satır satır beliren başlık, dolan ilerleme çizgisi, imleçle itilen nokta ızgarası ve son adımda oynayan Lottie yıldızı.

![Başvurudan ödül törenine beş adım](docs/img/yolculuk.png)

**Mobil:** bütün sayfalar telefonda yana taşmadan çalışıyor; organizatör panelinin sekmeleri kaydırılabilir şerit oluyor.

![Telefonda ana sayfa, oyun kabini ve organizatör paneli](docs/img/mobil.png)

**Voksel bahçe, gece:** koyu temada ay, yıldızlar ve ateş böcekleri çıkıyor.

![Gece temasında voksel hayvan bahçesi](docs/img/bahce-gece.png)

### Öne çıkanlar
- **Bölüm haritası:** başvurudan arşive altı aşama, etkinliğin o anki konumu ve sonraki teslim tarihine geri sayım.
- **Arcade kabini:** teslim edilen HTML5 oyunlar ayrı origin'deki sandbox iframe'de, jeton ekranı, duraklatma, CRT efekti, sinema modu, tam ekran ve skor köprüsüyle (`postMessage`) oynanıyor.
- **Oyun galerisi ve skor tablosu:** bütün etkinliklerin oyunları tek sayfada, yıla ve türe göre süzülebiliyor. Kapağı olmayan her oyuna adından türetilen, hep aynı çıkan piksel bir kapak çiziliyor; arşivde ilk üç oyun podyumda gösteriliyor. Giriş yapan oyuncunun kabindeki skoru oyun bitince tabloya yazılıyor (yalnızca eğlence amaçlı; jüri puanına karışmıyor).
- **Takım görev panosu:** kartlar sütunlar arasında sürüklenebiliyor; JS olmadan da okla taşıma butonları çalışıyor.
- **Salon ekranı:** organizatör için projeksiyonda açılacak canlı sayfa: dev geri sayım, tema, takımların teslim durumu ve son devloglar.
- **Hareketli ana sayfa:**
  - **Three.js:** imleç ve kaydırmayla dönen voksel oyun kartuşu.
  - **GSAP (ScrollTrigger + SplitText):** kaydırdıkça beliren başlıklar ve farklı hızlarda kayan piksel görseller.
  - **Lottie:** "seviye tamam" yıldızı.
  - **Nokta ızgarası:** React Bits'teki "Dot Grid"den uyarlanan, imleçle itilen arka plan.
- **Voksel bahçe:** sayfanın altında yün yumağıyla oynayan kediler, pong oynayan köpek ve uyuyan hayvanlar. Koyu temada gece oluyor, teslime bir saatten az kalınca hayvanlar telaşlanıyor, sonuç sayfalarında konfeti yağıyor, kışın atkı, yazın güneş gözlüğü takıyorlar.
- **Sayfa geçişleri:** View Transitions API ile "sahne değişimi": eski sayfa derinliğe çekilirken yenisi kenardan açılıyor, etkinlik adı ve bölüm haritası karttan sayfaya uçuyor, geri gidişte yön tersine dönüyor. Sayılar sayarak yükseliyor, kartuşlar imleci izleyerek eğiliyor, butonlar piksel parçacık saçıyor.
- **Erişilebilirlik:** bütün animasyonlar "hareketi azalt" tercihinde kapanıyor. JS kapalıyken de bütün içerik okunabiliyor, formlar çalışıyor.

## Hızlı başlangıç

Gereksinim: **Node.js ≥ 22.13** (yerleşik `node:sqlite` kullanılıyor, native derleme gerekmiyor). `npm start` ve `npm run dev` açılmadan önce ana sayfanın animasyon paketlerini (`fx/` → `public/fx/*.min.js`) esbuild ile derliyor.

```powershell
npm install
npm run seed     # sentetik demo verisi
npm start        # http://localhost:4000 (oyun sandbox: http://127.0.0.1:4001)
npm test         # kritik kabul testleri
npm run e2e      # Playwright ile tarayıcıda uçtan uca testler (yerelde kurulu Chrome kullanır)
npm run ekran    # README görsellerini (docs/img) demo verisiyle yeniden çeker
npm run typecheck
```

Yerelde `npm run seed` ile oluşan demo hesaplarının hepsinin parolası `Jamhane2026!`. Canlı demonun parolası farklıdır; sunucudaki `.env` dosyasında (`DEMO_PAROLA`) durur ve burada paylaşılmaz.

| Hesap | Rol |
|---|---|
| `admin@jamhane.test` | Sistem yöneticisi |
| `organizator@jamhane.test` | Organizatör (3 etkinlik) |
| `egitmen@jamhane.test`, `yardimci@jamhane.test` | Eğitmen / yardımcı eğitmen |
| `juri@jamhane.test` | Jüri |
| `p5@ogr.balikesir.edu.tr` | Katılımcı (2025'te ve 2026 jam takımında) |
| `p12@ogr.balikesir.edu.tr` | 2025'te reddedilmiş, 2026'ya katılmış, 2027'ye başvurmuş |

Örnek etkinlikler: **Kış Jam 2027** (başvuru açık), **Game Jam 2026** (yarışma aşamasında, tema açıklanmış, teslim sürüyor), **Oyun Kampı 2025** (tamamlanmış ve arşivlenmiş), **Bahar Kampı 2027** (taslak, yalnızca organizatör ön izler).

Sunumda hangi hesapla neye tıklanacağını adım adım anlatan rehber: [docs/DEMO.md](docs/DEMO.md).

### Ortam değişkenleri

| Değişken | Açıklama |
|---|---|
| `NODE_ENV=production` | `APP_SECRET` zorunlu olur, ters vekil (`trust proxy`) ve statik dosya önbelleği açılır |
| `APP_SECRET` | Üretimde **zorunlu**: QR imzası ve flash çerezi HMAC anahtarı |
| `BASE_URL`, `GAMES_ORIGIN` | Ana uygulama ve oyun sandbox'ı origin'leri (üretimde farklı alan adları olmalı, ör. `games.jamhane.app`). `BASE_URL` `https://` ile başlıyorsa HTTPS yönlendirmesi, HSTS, `__Host-` çerez öneki ve `Secure` çerez devreye girer |
| `DB_PATH`, `UPLOAD_DIR` | Veritabanı ve dosya depolama yolu |
| `ALLOWED_EMAIL_DOMAINS` | Başvuruya izin verilen e-posta alan adları (varsayılan `ogr.balikesir.edu.tr`) |
| `MAIL_MODE` | `console` (data/mail.log'a yazar) veya `fail` (hata simülasyonu) |
| `GITHUB_TOKEN` | İsteğe bağlı, GitHub API hız sınırını artırır |

## Sunucuya dağıtım (Docker)

Canlı demo Oracle Cloud'daki (ARM) bir sunucuda Docker Compose ile çalışıyor: `app` konteyneri iki origin'i (4000 ve 4001) sunuyor. O sunucuda başka siteler de olduğu için HTTPS'i sunucuya kurulu ortak bir **Caddy** sonlandırıyor (`docker-compose.ortak-caddy.yml` ve `deploy/ortak-Caddyfile`): `jam.bugrayildirim.tr` ve oyunlar için `oyun.bugrayildirim.tr`.

80/443 başka bir site tarafından kullanılmıyorsa projenin kendi Caddy'si yeterli: Let's Encrypt sertifikasını kendisi alıp yeniliyor. Alan adı da gerekmiyor; [sslip.io](https://sslip.io) IP adresini alan adına çeviriyor (ör. `157-173-119-163.sslip.io` ve oyunlar için `oyun.157-173-119-163.sslip.io`).

Sunucuda Docker ve depoya okuma erişimi (ör. deploy key) yeterli:

```bash
git clone git@github.com:sbugrayy/jamhane.git ~/jamhane
cd ~/jamhane && ./deploy/deploy.sh
```

`deploy/deploy.sh` her çalıştığında son kodu çeker, imajı derler ve konteynerleri yeniden başlatır. İlk çalıştırmada `.env.example`'dan `.env` oluşturur ve rastgele bir `APP_SECRET` üretir. Güncellemek için aynı komutu yeniden çalıştırmak yeterli.

- **Veri:** veritabanı ve yüklenen dosyalar `jamhane-data` ve `jamhane-storage` Docker volume'lerinde; konteyner yenilense de kalıcı. Demo verisi yalnızca veritabanı yokken (`DEMO_SEED=1`) yükleniyor.
- **80 portu doluysa** (ör. sunucuda nginx varsa): sertifika 443 üzerinden (TLS-ALPN-01) alındığı için sorun olmuyor. `deploy.sh` bunu algılayıp Caddy'nin HTTP girişini `127.0.0.1:8088`'e bağlıyor. `http://` isteklerini HTTPS'e yönlendirmek için `deploy/nginx-jamhane.conf` nginx'e eklenebilir.
- **Ortak Caddy ile:** `.env`'e `COMPOSE_FILE=docker-compose.yml:docker-compose.ortak-caddy.yml` ekleyin, `deploy/ortak-Caddyfile`'daki blokları sunucunun Caddy'sine kopyalayın. Uygulama yalnızca `127.0.0.1`'i dinler.
- **Taşındıktan sonra:** eski sunucuda `docker compose stop app && docker compose -f docker-compose.tasindi.yml up -d`, eski adresleri yenisine yönlendirir.
- **Durum ve loglar:** `docker compose ps`, `docker compose logs -f app caddy`. Sağlık kontrolü `/saglik` uç noktasından yapılıyor.

## Mimari

**Modüler monolit:** uygulama tek bir program olarak tek seferde dağıtılıyor, ama içi başvuru, kamp, takım ve jam gibi kendi kurallarını yöneten modüllere ayrılmış durumda; yani mikroservislerin düzenini tek sunucunun basitliğiyle birleştiriyor.

```
src/
  config.ts           ortam ayrımı (dev/test/prod), gizli anahtarlar env'den
  app.ts              Express kurulumu, güvenlik başlıkları, merkezi hata yönetimi, oyun sandbox uygulaması
  server.ts           giriş noktası + arka plan işleri (e-posta kuyruğu, süresi dolan davetler)
  db/                 schema.sql (migrasyon), index.ts (veri erişim katmanı + transaction), seed.ts
  lib/                html (otomatik kaçışlı şablon), http (oturum, CSRF, yetki), security, files, mail, validate, csv
  services/           İŞ MANTIĞI: selection, camp (ücret/yoklama/yaratıcı girdi), teams, jam (teslim/jüri/oylama/sertifika)
  routes/             ARAYÜZ: public, auth, member (katılımcı/eğitmen/jüri), org (organizatör), admin
public/               tek CSS dosyası + aşamalı geliştirme JS (JS olmadan da çalışır), voksel bahçe, kabin oynatıcısı
fx/                   ana sayfa hareket paketleri: sahne (Three.js), hareket (GSAP), lottie; esbuild ile public/fx'e derlenir
tests/                kabul ve entegrasyon testleri (node:test)
e2e/                  Playwright uçtan uca testleri, test sunucusu ve README ekran görüntüsü betiği
.github/workflows/    CI (tip denetimi, testler, Docker derlemesi) ve E2E iş akışları
deploy/               Caddy yapılandırması, deploy.sh, nginx örneği
```

Katmanlar: **routes** (HTTP, doğrulama, görünüm) → **services** (iş kuralları, transaction) → **db** (parametreli sorgular).

**Teknoloji gerekçeleri**
- **TypeScript + Express, sunucu tarafı render.** Az bağımlılık, hızlı ilk yükleme, mobil başvuru ve yoklamada JS'e bağımlılık yok. Şablon motoru varsayılan olarak her değeri escape ediyor, bu da XSS'i yapısal olarak engelliyor.
- **SQLite (WAL) + `node:sqlite`.** İlişkisel, ACID. `BEGIN IMMEDIATE` ile yazma kilidi alınarak kontenjan ve oylama yarışları engelleniyor. Tek dosya olduğu için yedekleme kolay. Ölçek büyürse şema PostgreSQL'e doğrudan taşınabilir (standart SQL, `ON CONFLICT`).
- **Outbox deseni.** E-posta iş kaydıyla aynı transaction'a yazılıyor. Gönderim hatası kaydı geri almıyor, worker üstel beklemeyle yeniden deniyor.
- **Ayrı origin'de oyun sunucusu.** HTML5 oyunlar `allow-same-origin` olmadan `sandbox` iframe'de çalışıyor. Ana uygulamanın çerezlerine, DOM'una ve API'sine erişemiyorlar.
- **Animasyon kütüphaneleri kendi sunucumuzdan.** CSP `script-src 'self'` olduğu için CDN kullanılmıyor; GSAP, Three.js ve lottie-web (eval içermeyen "light" sürüm) esbuild ile paketleniyor. Ağır paketler sayfa çizildikten sonra (ilk etkileşimde ya da 2,5 sn sonra), Lottie ise bölümü yaklaşınca yükleniyor.
- **Önbellek ve sürümleme.** Statik dosyalar 7 gün önbellekte tutuluyor; her CSS/JS adresi dosya içeriğinin özetini taşıyor (`app.css?v=…`), böylece her dağıtımdan sonra tarayıcı yeni dosyayı alıyor.

## Veri modeli (ER özeti)

```
users ─┬─< event_roles >── events ──< event_themes (sürümlü, değişmez)
       │                     │
       │                     ├──< applications ──< application_scores >── criteria(scope=application)
       │                     │         └──< application_notes (organizatöre özel)
       │                     ├──< trainings ──< training_staff, materials, questions, training_feedback
       │                     │       ├──< attendance ──< attendance_log
       │                     │       └──< payouts ──< payout_adjustments      rates (kişi/eğitim/rol)
       │                     ├──< creative_inputs
       │                     ├──< team_generations ──< teams ──< team_members, team_tasks, devlogs, support_tickets
       │                     │                          └── games ──< game_versions
       │                     │                                └──< jury_reviews, jury_scores >── criteria(scope=jury)
       │                     ├──< votes, awards, certificates, announcements, media_posts(likes, reports)
       │                     └──< sponsors, budget_items, org_tasks
       └──< sessions, auth_tokens, notifications, audit_log
```

Veritabanı seviyesindeki bütünlük kısıtları:
- `UNIQUE(event_id, student_no)` ve `UNIQUE(event_id, email)`: mükerrer başvuru olmaz.
- `UNIQUE(training_id, user_id)` (yoklama): mükerrer yoklama olmaz.
- `UNIQUE(event_id, user_id)` (oy ve takım üyeliği): kişi başı tek oy, tek takım.
- `UNIQUE(game_id, version)`: sürüm numaraları çakışmaz.
- `CHECK` kısıtları: GNO 0–4, sınıf 1–6, durum enumları, pozitif ağırlık.
- `trg_lock_submitted_scores` tetikleyicisi: onaylanmış jüri puanı SQL ile bile değiştirilemez.
- Para kuruş cinsinden tam sayı tutuluyor. Hakedişte tarife ve süre "snapshot" olarak saklanıyor.

## Yetki matrisi

Yetkiler **etkinlik bazlı** (`event_roles`). Aynı kişi bir etkinlikte jüri, diğerinde katılımcı olabilir. Tüm kontroller sunucu tarafında (`assertEventRole`) ve kaynak sahipliği kontrolüyle birlikte yapılıyor.

| İşlem | Ziyaretçi | Başvuru sahibi | Katılımcı | Eğitmen / Yrd. | Jüri | Organizatör | Sistem yön. |
|---|---|---|---|---|---|---|---|
| Yayındaki etkinlik, arşiv, belge doğrulama | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Taslak etkinlik ön izleme | | | | | | ✓ (kendi) | ✓ |
| Başvuru / süre içinde güncelleme | ✓ | ✓ (kendi) | | | | | |
| Transkript görüntüleme | | ✓ (kendi) | | | | ✓ (etkinliği) | ✓ |
| Başvuru puanlama, seçim, kabul | | | | | | ✓ | ✓ |
| Materyal, soru, değerlendirme | | | ✓ | ✓ (kendi eğitimi) | | ✓ | ✓ |
| QR yoklama | | | ✓ (kendi) | | | manuel düzeltme | ✓ |
| Hakediş görüntüleme | | | | ✓ (yalnız kendi) | | ✓ tümü + rapor | ✓ |
| Takım alanı düzenleme | | | ✓ (kendi takımı) | salt okunur | | salt okunur | ✓ |
| Oyun teslimi / final sürüm | | | ✓ (süre içinde) | | | | |
| Oyun yayınlama | | | | | | ✓ | ✓ |
| Jüri puanlama | | | | | ✓ (yalnız kendi puanı) | ilerleme takibi | |
| Halk oylaması | | ✓ | ✓ (kendi takımı hariç) | ✓ | ✓ | ✓ | ✓ |
| Rol atama, ayarlar, tema, bütçe, sertifika | | | | | | ✓ | ✓ |
| Kullanıcı pasifleştirme, etkinlik oluşturma | | | | | | | ✓ |

## Tehdit analizi (özet)

| Tehdit | Önlem |
|---|---|
| SQL injection | Tüm sorgular parametreli (`q.get/all/run(sql, ...params)`), dinamik sütun adları yalnızca sabit listelerden geliyor |
| XSS | Otomatik kaçışlı şablon, `safeUrl` (yalnızca http/https), sıkı CSP (`script-src 'self'`, inline script yok) |
| CSRF | Oturuma bağlı senkronizasyon belirteci, oturumsuz formlarda double-submit çerezi, `SameSite=Lax`, multipart'ta multer sonrası doğrulama |
| IDOR / BOLA | Her kaynak erişimi `event_id` ve sahiplik ile filtreleniyor (transkript, takım, hakediş, başvuru, sertifika, materyal) |
| Oturum çalma / sabitleme | 256-bit rastgele belirteç, DB'de yalnızca SHA-256 özeti tutuluyor, HttpOnly + Secure + `__Host-`. Parola değişince ve hesap pasifleşince tüm oturumlar iptal ediliyor |
| Parola saldırıları | scrypt (N=16384), sabit zamanlı karşılaştırma, kullanıcı yokken de aynı maliyet. IP başına 20, hesap başına 5 deneme / 15 dk |
| Hesap keşfi | Giriş ve sıfırlama yanıtları hesabın var olup olmadığını söylemiyor |
| Belirteç tekrar kullanımı | Aktivasyon ve sıfırlama belirteçleri tek kullanımlık, süreli, atomik tüketiliyor |
| Zararlı dosya | Magic-byte doğrulaması, PDF'te JavaScript/Launch/EmbeddedFile reddi, rastgele dosya adı, özel ve genel klasör ayrımı, boyut sınırı |
| ZIP saldırıları | Zip-slip (`..`, mutlak yol), sembolik bağlantı, dosya sayısı, açılmış boyut (zip bombası) kontrolleri, uzantı beyaz listesi |
| Kötü niyetli HTML5 oyun | Ayrı origin, `sandbox="allow-scripts"` (same-origin yok), oyun sunucusunda çerez yok, `frame-ancestors` kısıtı |
| Tema sızıntısı | Tema yalnızca sunucuda zaman kontrolüyle döndürülüyor, HTML'e önceden hiç yazılmıyor |
| QR sahteciliği / paylaşımı | HMAC imzalı, 60 sn geçerli belirteç, katılımcı rolü ve DB tekilliği |
| Yarış durumları | `BEGIN IMMEDIATE` transaction (kontenjan, oy, hakediş, sürüm numarası) + UNIQUE kısıtları |
| CSV formül enjeksiyonu | `= + - @` ile başlayan hücreler etkisizleştiriliyor |
| Bilgi sızıntısı | Kullanıcıya genel hata mesajı gidiyor, stack trace yalnızca sunucu loguna yazılıyor, loglarda parola ve belirteç yok |
| Denetim | `audit_log`: giriş, rol, kabul/ret, puan onayı, hakediş, belge iptali, rapor dışa aktarma, transkript görüntüleme |

Referanslar: OWASP ASVS, OWASP Cheat Sheet Series.

## Testler ve CI

`npm test` ile 30 test çalışıyor ve şartname §26'daki senaryoları birebir kapsıyor: mükerrer başvuru, son kontenjanda eş zamanlı kabul, önceki ret tespiti, e-posta hatasında kaydın korunması ve yeniden deneme, tek kullanımlık aktivasyon, transkript IDOR, yetkisiz etkinlik, CSRF, süresi dolmuş veya sahte QR ve mükerrer yoklama, yetersiz tasarımcıda takım, erken tema, ayrılan üyenin yetkisi, süre sonrası teslim, jüri izolasyonu ve kilit, hatalı ağırlık, onaylı hakedişin korunması ve düzeltme denetimi, başkasının ücreti, zararlı dosya ve zip-slip, tema sürümlerinin bağımsızlığı, GitHub kesintisi, iptal edilmiş belge, HTML5 izolasyonu, eş zamanlı oylar, giriş hız sınırı. Ek testler skor tablosunu (geçersiz skor, CSRF, yayında olmayan oyun), galeri süzgecini, salon ekranı yetkisini, tuş kılavuzunu, statik dosya sürümlemesini ve ana sayfa paketlerinin geç yüklenmesini kapsıyor.

`npm run e2e` gerçek tarayıcıda (masaüstü ve mobil) uçtan uca akışları dener: ana sayfa ve animasyonlar, galeri araması, oyun kabininin ayrı origin ve sandbox ile açılması, tema seçiminin korunması, belge doğrulama, mobil menü, giriş ve yetki, organizatörün oyunu yayınlayıp halk oylamasının açılması (kendi oyununa oy verilemez, kişi başı tek oy) ve mobilde yatay taşma olmaması. Testler demo verisiyle ayrı bir veritabanında (`data/e2e.db`) çalışır.

GitHub Actions her PR'da ve `main`'e her gönderimde iki iş akışı çalıştırıyor:
- **CI:** tip denetimi, `npm test`, animasyon paketlerinin derlenmesi ve Docker imajının derlenmesi.
- **E2E:** Playwright testleri masaüstü ve mobil Chromium'da; hata olursa ekran görüntüsü ve iz kaydı saklanıyor.

## Performans

Mobil Lighthouse (yerel ölçüm):

| Sayfa | Performans | Erişilebilirlik | En iyi uygulamalar | SEO |
|---|---|---|---|---|
| Ana sayfa | 93 | 100 | 100 | 100 |
| Oyun sayfası | 98 | 100 | 100 | 100 |
| Etkinlik sayfası | 100 | 100 | 100 | 100 |

- Ağır animasyon paketleri ilk çizimi engellemiyor; voksel bahçe tuvali görünüme yaklaşınca kuruluyor.
- Web yazı tipi gelene kadar onun ölçülerine ayarlı bir yedek yazı tipi kullanılıyor (`size-adjust`, `ascent-override`), metin yer değiştirmiyor.
- Canlı sitede Lighthouse `NO_NAVSTART` hatası verir: `Cross-Origin-Opener-Policy` başlığı sayfayı ayrı bir işleme taşıdığı için ölçüm kaydı kopuyor. Ziyaretçileri etkilemiyor; ölçüm için bu başlık yerelde geçici olarak kapatılmalı.

## Yedekleme ve geri yükleme

```powershell
sqlite3 data/jamhane.db ".backup 'yedek/jamhane-$(Get-Date -f yyyyMMdd).db'"
```

`storage/` klasörü (transkriptler, medya, oyunlar) ayrıca yedeklenmeli. Geri yüklemek için uygulamayı durdurup `.db` dosyasını ve `storage/` klasörünü yerine koymak yeterli.

Docker dağıtımında veriler volume'lerde durduğu için yedek konteyner içinden alınıyor (`node:sqlite`'ın `VACUUM INTO` komutu çalışan veritabanının tutarlı bir kopyasını çıkarır):

```bash
docker compose exec app node -e "require('fs').rmSync('/app/data/yedek.db',{force:true}); new (require('node:sqlite').DatabaseSync)('/app/data/jamhane.db').exec(\"VACUUM INTO '/app/data/yedek.db'\")"
docker compose cp app:/app/data/yedek.db ./jamhane-$(date +%Y%m%d).db
docker compose cp app:/app/storage ./storage-$(date +%Y%m%d)
```

## Bilinen sınırlılıklar

- Gerçek SMTP entegrasyonu yok. `MAIL_MODE=console` e-postaları `data/mail.log`'a yazıyor (transport fonksiyonu tek noktadan değiştirilebilir).
- Antivirüs taraması yok. Dosyalar imza ve içerik kurallarıyla kontrol ediliyor, ClamAV entegrasyonu için `files.ts/sniff` genişletilmeli.
- Eş zamanlılık testleri tek süreç içinde çalışıyor. Çok süreçli dağıtımda SQLite yazma kilidi aynı garantiyi veriyor, ancak yatay ölçek için PostgreSQL önerilir.
- Bellek içi API hız sınırlayıcısı tek sunucu içindir (giriş hız sınırı kalıcı ve DB'de tutuluyor).
- Excel çıktısı CSV (UTF-8 BOM, `;` ayraçlı) olarak veriliyor. PDF olarak yalnızca sertifika üretiliyor.
