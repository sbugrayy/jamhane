# JAMHANE

Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam yönetim platformu. Başvurudan arşive kadar bütün süreç tek uygulamada: başvuru, seçim, kabul, eğitim kampı, yoklama, eğitmen hakedişi, yaratıcı girdiler, takım oluşturma, jam, teslim, jüri, halk oylaması, sertifika, bütçe ve arşiv.

**Canlı demo:** https://157-173-119-163.sslip.io (demo hesapları aşağıda, veriler sentetik)

![JAMHANE ana sayfası: etkinlik kartları ve alttaki voksel hayvan bahçesi](docs/img/ana-sayfa.png)

Tasarım konsepti **"level tasarım defteri"**: zemin milimetrik kâğıt, etkinliğin yaşam döngüsü bir oyun *bölüm haritası* olarak çiziliyor. Geri sayım ve skorlar piksel HUD fontunda gösteriliyor. Her etkinliğin kendi renkleri, yazı tipi, deseni ve ana sayfa düzeni var. Tema sürümleri korunuyor.

| Etkinlik sayfası | Arcade kabini oynatıcısı | Arşiv |
|---|---|---|
| ![Bölüm haritası, geri sayım ve yarışma teması](docs/img/etkinlik.png) | ![Teslim edilen HTML5 oyunun kabin içinde oynatılması](docs/img/oyun-kabini.png) | ![Tamamlanmış etkinliğin sonuçları ve takımları](docs/img/arsiv.png) |

**Öne çıkanlar**
- **Bölüm haritası:** başvurudan arşive altı aşama, etkinliğin o anki konumu ve sonraki teslim tarihine geri sayım.
- **Arcade kabini:** teslim edilen HTML5 oyunlar ayrı origin'deki sandbox iframe'de, jeton ekranı, duraklatma, tam ekran ve skor köprüsüyle (`postMessage`) oynanıyor.
- **Oyun galerisi ve skor tablosu:** bütün etkinliklerin oyunları tek sayfada, yıla ve türe göre süzülebiliyor. Giriş yapan oyuncunun kabindeki skoru oyun bitince tabloya yazılıyor (yalnızca eğlence amaçlı; jüri puanına karışmıyor).
- **Salon ekranı:** organizatör için projeksiyonda açılacak canlı yayın sayfası: dev geri sayım, tema, takımların teslim durumu ve son devloglar.
- **Voksel bahçe:** sayfanın altında yün yumağıyla oynayan kediler, pong oynayan köpek ve uyuyan hayvanlar. Koyu temada gece olur (ay, yıldız, ateş böcekleri), teslime bir saatten az kalınca hayvanlar telaşlanır, sonuç sayfalarında konfeti yağar.
- **Sayfa geçişleri ve animasyonlar:** View Transitions API ile "sahne değişimi": eski sayfa derinliğe çekilirken yenisi kenardan açılır, etkinlik adı ve bölüm haritası karttan sayfaya uçar, geri gidişte yön tersine döner. Sayılar sayarak yükselir, kartuşlar imleci izleyerek eğilir, butonlar piksel parçacık saçar. Hepsi hareket azaltma tercihinde kapanır.

## Hızlı başlangıç

Gereksinim: **Node.js ≥ 22.13** (yerleşik `node:sqlite` kullanılıyor, native derleme gerekmiyor).

```powershell
npm install
npm run seed     # sentetik demo verisi
npm start        # http://localhost:4000 (oyun sandbox: http://127.0.0.1:4001)
npm test         # kritik kabul testleri
npm run e2e      # Playwright ile tarayıcıda uçtan uca testler (yerelde kurulu Chrome kullanır)
npm run typecheck
```

Demo hesaplarının hepsinin parolası `Jamhane2026!` (yalnızca sentetik seed verisi için).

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

Canlı demo bir VPS'te Docker Compose ile çalışıyor: `app` konteyneri iki origin'i (4000 ve 4001) sunuyor, önündeki **Caddy** HTTPS'i sonlandırıyor ve Let's Encrypt sertifikasını kendisi alıp yeniliyor. Alan adı gerekmiyor; [sslip.io](https://sslip.io) IP adresini alan adına çeviriyor (`157-173-119-163.sslip.io` ve oyunlar için `oyun.157-173-119-163.sslip.io`).

Sunucuda Docker ve depoya okuma erişimi (ör. deploy key) yeterli:

```bash
git clone git@github.com:sbugrayy/Game_Jam_Donem_Projesi.git ~/jamhane
cd ~/jamhane && ./deploy/deploy.sh
```

`deploy/deploy.sh` her çalıştığında son kodu çeker, imajı derler ve konteynerleri yeniden başlatır. İlk çalıştırmada `.env.example`'dan `.env` oluşturur ve rastgele bir `APP_SECRET` üretir. Güncellemek için aynı komutu yeniden çalıştırmak yeterli.

- **Veri:** veritabanı ve yüklenen dosyalar `jamhane-data` ve `jamhane-storage` Docker volume'lerinde; konteyner yenilense de kalıcı. Demo verisi yalnızca veritabanı yokken (`DEMO_SEED=1`) yükleniyor.
- **80 portu doluysa** (ör. sunucuda nginx varsa): sertifika 443 üzerinden (TLS-ALPN-01) alındığı için sorun olmuyor. `deploy.sh` bunu algılayıp Caddy'nin HTTP girişini `127.0.0.1:8088`'e bağlıyor. `http://` isteklerini HTTPS'e yönlendirmek için `deploy/nginx-jamhane.conf` nginx'e eklenebilir.
- **Durum ve loglar:** `docker compose ps`, `docker compose logs -f app caddy`. Sağlık kontrolü `/saglik` uç noktasından yapılıyor.

## Mimari

```
src/
  config.ts           ortam ayrımı (dev/test/prod), gizli anahtarlar env'den
  app.ts              Express kurulumu, güvenlik başlıkları, merkezi hata yönetimi, oyun sandbox uygulaması
  server.ts           giriş noktası + arka plan işleri (e-posta kuyruğu, süresi dolan davetler)
  db/                 schema.sql (migrasyon), index.ts (veri erişim katmanı + transaction), seed.ts
  lib/                html (otomatik kaçışlı şablon), http (oturum, CSRF, yetki), security, files, mail, validate, csv
  services/           İŞ MANTIĞI: selection, camp (ücret/yoklama/yaratıcı girdi), teams, jam (teslim/jüri/oylama/sertifika)
  routes/             ARAYÜZ: public, auth, member (katılımcı/eğitmen/jüri), org (organizatör), admin
public/               tek CSS dosyası + aşamalı geliştirme JS (JS olmadan da çalışır)
tests/                kritik kabul testleri (node:test)
```

Katmanlar: **routes** (HTTP, doğrulama, görünüm) → **services** (iş kuralları, transaction) → **db** (parametreli sorgular).

**Teknoloji gerekçeleri**
- **TypeScript + Express, sunucu tarafı render.** Az bağımlılık, hızlı ilk yükleme, mobil başvuru ve yoklamada JS'e bağımlılık yok. Şablon motoru varsayılan olarak her değeri escape ediyor, bu da XSS'i yapısal olarak engelliyor.
- **SQLite (WAL) + `node:sqlite`.** İlişkisel, ACID. `BEGIN IMMEDIATE` ile yazma kilidi alınarak kontenjan ve oylama yarışları engelleniyor. Tek dosya olduğu için yedekleme kolay. Ölçek büyürse şema PostgreSQL'e doğrudan taşınabilir (standart SQL, `ON CONFLICT`).
- **Outbox deseni.** E-posta iş kaydıyla aynı transaction'a yazılıyor. Gönderim hatası kaydı geri almıyor, worker üstel beklemeyle yeniden deniyor.
- **Ayrı origin'de oyun sunucusu.** HTML5 oyunlar `allow-same-origin` olmadan `sandbox` iframe'de çalışıyor. Ana uygulamanın çerezlerine, DOM'una ve API'sine erişemiyorlar.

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

## Kritik kabul testleri

`npm test` ile 28 test çalışıyor ve şartname §26'daki senaryoları birebir kapsıyor: mükerrer başvuru, son kontenjanda eş zamanlı kabul, önceki ret tespiti, e-posta hatasında kaydın korunması ve yeniden deneme, tek kullanımlık aktivasyon, transkript IDOR, yetkisiz etkinlik, CSRF, süresi dolmuş veya sahte QR ve mükerrer yoklama, yetersiz tasarımcıda takım, erken tema, ayrılan üyenin yetkisi, süre sonrası teslim, jüri izolasyonu ve kilit, hatalı ağırlık, onaylı hakedişin korunması ve düzeltme denetimi, başkasının ücreti, zararlı dosya ve zip-slip, tema sürümlerinin bağımsızlığı, GitHub kesintisi, iptal edilmiş belge, HTML5 izolasyonu, eş zamanlı oylar, giriş hız sınırı. Ek testler skor tablosunu (geçersiz skor, CSRF, yayında olmayan oyun), galeri süzgecini, salon ekranı yetkisini ve tuş kılavuzunu kapsıyor.

`npm run e2e` gerçek tarayıcıda (masaüstü ve mobil) uçtan uca akışları dener: ana sayfa ve animasyonlar, galeri araması, oyun kabininin ayrı origin ve sandbox ile açılması, tema seçiminin korunması, belge doğrulama, mobil menü, giriş ve yetki, organizatörün oyunu yayınlayıp halk oylamasının açılması (kendi oyununa oy verilemez, kişi başı tek oy) ve mobilde yatay taşma olmaması. Testler demo verisiyle ayrı bir veritabanında (`data/e2e.db`) çalışır.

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
