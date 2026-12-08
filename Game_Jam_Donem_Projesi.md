## Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

## İleri İnternet Programlama • Dönem projesi

Amaç: Balıkesir Üniversitesi bünyesinde düzenlenen kamp ve Game Jam etkinliklerinin başvurudan arşive kadar bütün süreçlerini yönetmek. Sistem, sonraki yıllarda da kullanılabilecek modüler ve yapılandırılabilir bir web uygulaması olmalıdır.

Yapay zekâ kullanımı tamamen serbesttir. Öğrenciler teslim ettikleri kodun, iş kurallarının, mimarinin, güvenliğin ve çalışırlığın tamamından sorumludur.

## 01 Kullanıcı ve yetki yönetimi

- Sistem yöneticisi, organizatör, eğitmen, yardımcı eğitmen, jüri, katılımcı, başvuru sahibi ve ziyaretçi rolleri; aynı kişide birden fazla rol ve etkinlik bazlı yetkiler.

- Bir etkinliğe birden fazla organizatör atanması; profil düzenleme, hesap etkinleştirme/pasifleştirme, şifre değiştirme ve sıfırlama.

## 02 Etkinlik ve görsel tema

- Etkinlik oluşturma, taslak/yayın/arşiv durumları, aynı yılda birden fazla etkinlik, önceki ayarlardan kopyalama; ad, yıl, açıklama, konum, iletişim, kurallar ve tarihlerin yönetimi.

- Başvuru, eğitim, yarışma ve sonuç aşamaları; programcı/tasarımcı kontenjanları, takvim ve görünürlük ayarları.

- Etkinliğe özel logo, kapak, arka plan, renk, yazı tipi ve ana sayfa düzeni; sponsorlar, eğitmenler, organizatörler, SSS, geri sayım ve yayın ön izlemesi. Geçmiş temalar korunur.

## 03 Başvuru formu ve doğrulama

Zorunlu: ad-soyad, öğrenci numarası, telefon, e-posta, fakülte/yüksekokul, bölüm, sınıf, genel not ortalaması, kategori (programcı/tasarımcı), transkript (en fazla 10 MB).

İsteğe bağlı: GitHub, portfolyo, önceki oyun geliştirme deneyimi, bilinen teknoloji/araçlar ve katılım motivasyonu.

- Yalnızca BAÜN öğrencilerinin başvurabilmesi; üniversite e-postası ve öğrenci durumunun doğrulanması. OBS entegrasyonu varmış gibi varsayılmamalıdır.

- Fakülte/bölüm listeleri, dinamik alan ve zorunluluk ayarları; mükerrer başvurunun engellenmesi; süre içinde güncelleme, sonuç takibi ve başvuru e-postası.

## 04 Aday değerlendirme ve seçim

- Filtreleme, transkript inceleme, GitHub API ve portfolyo değerlendirmesi; organizatörlerin bağımsız puanları ve özel notları.

- Dinamik kriterler ve ağırlıklar, 2. ve 3. sınıflara öncelik, önceki yıllarda reddedilenlerin tespiti ve önceliği, puan sıralaması, asil/yedek listeler, gerekçeli manuel seçim ve dışa aktarma.


A / FONKSİYONEL GEREKSİNİMLER

## Kabul, eğitim ve hakediş

## 05 Kabul ve katılım onayı

- Kabul edilen öğrenciye otomatik hesap açılması ve kabul e-postası; tek kullanımlık geçici şifre (ilk girişte zorunlu değişiklik) veya süreli aktivasyon bağlantısı.

- Katılımı onaylama/reddetme; onay son tarihi, süresi dolan davetler, boş kontenjan için yedek aday daveti.

- E-posta gönderim durumunun takibi ve başarısız gönderimlerin yeniden denenmesi.

## 06 Eğitim kampı yönetimi

- Eğitimlerin gün/saat/konum, başlık, açıklama ve süre bilgileriyle planlanması; birden fazla eğitmen ve yardımcı eğitmen atanabilmesi.

- Takvim görünümü, program değişikliklerinin bildirimi; eğitmenlerin not, sunum, PDF, kaynak kodu, video ve bağlantı paylaşabilmesi.

- Katılımcıların materyallere erişebilmesi, eğitim hakkında soru sorabilmesi; eğitmen cevapları ve eğitim değerlendirmeleri.

## 07 Eğitmen ve yardımcı eğitmen ücretleri

- Kişi ve eğitim bazlı farklı ücret tarifeleri; eğitmen ve yardımcı eğitmen ücretlerinin bağımsız belirlenmesi.

- Planlanan ve gerçekleşen eğitim süresinin kaydedilmesi; organizatörün gerçekleşen süreyi onaylaması; ücretin onaylanan süre üzerinden otomatik hesaplanması.

- Kişi bazında toplam eğitim süresi ve hakediş, etkinlik bazında toplam eğitim maliyeti; ödeme bekliyor / onaylandı / ödendi durumları.

- Ödeme tarihi ve açıklaması; ücret tarifesi değiştiğinde önceki onaylı hakedişlerin korunması; düzeltme işlemlerinin kayıt altına alınması.

- Eğitmenlerin yalnızca kendi hakedişlerini görüntülemesi; organizatörlerin ödeme ve maliyet raporlarını dışa aktarabilmesi.

## 08 Yoklama ve devam zorunluluğu

- Oturum bazlı manuel ve süreli QR kodlu yoklama; mükerrer kayıt engeli.

- Geç katılım, mazeretli/mazeretsiz devamsızlık; yapılandırılabilir devam koşulu, otomatik devam oranı ve öğrencinin kendi durumunu görebilmesi.

- Devamsızlık uyarıları, koşulu karşılamayanların tespiti ve yoklama değişiklik geçmişi.

## 09 Yaratıcı girdiler

- Katılımcıdan iki kavram, iki renk (renk seçici) ve bir cümle alınması; girdi sayısı ve türlerinin yapılandırılabilmesi.

- Son tarihe kadar düzenleme, eksik girdi takibi; takım oluşturulana kadar diğer katılımcılardan gizleme ve sonrasında yalnızca ilgili takım içinde gösterim.


A / FONKSİYONEL GEREKSİNİMLER

## Takımlar, yarışma ve değerlendirme

## 10 Takım oluşturma

- Takım sayısı, büyüklüğü ve programcı/tasarımcı dağılımı yapılandırılabilir olmalıdır. Örnek: 16 programcı + 8 tasarımcı, 8 takım; her takımda 2 programcı ve 1 tasarımcı.

- Kurallara uygun dengeli ve rastgele atama, sonuç ön izlemesi, yeniden oluşturma, gerekçeli manuel değişiklik ve oluşturma geçmişi.

- Katılımcı ayrıldığında takımın yeniden düzenlenebilmesi; takım adı, logo, profil, üye listesi ve özel çalışma alanı.

## 11 Game Jam süreci

- Yarışma temasının belirlenen tarihte otomatik açıklanması; öncesinde yetkisiz erişimin engellenmesi. Yarışma kuralları, geri sayım ve süre uzatma. Takım görevleri, görev paylaşımı, Devlog, GitHub depo bağlantısı; eğitmen/yardımcı eğitmen destek talepleri ve taleplerin takip edilmesi.

- Organizatörlerin geliştirme ve teslim durumlarını izleyebilmesi.

## 12 Oyun teslim ve yayınlama

Oyun kaydı: ad, açıklama, tür, motor, teknolojiler, kapak, ekran görüntüleri, tanıtım videosu, kaynak kodu/GitHub, oyun dosyası veya indirme bağlantısı, oynanış talimatları, üyeler ve görevleri.

- Sürümlü teslimler, teslim zamanı ve sürüm geçmişi, son tarih kontrolü, jüriye sunulacak sürümün kesinleştirilmesi; son tarih sonrası yetkisiz değişikliklerin engellenmesi.

- Organizatör onayı ile yayınlama; kalıcı oyun sayfası ve uygun HTML5 oyunlarının güvenli, izole ortamda tarayıcıdan oynanabilmesi.

## 13 Jüri değerlendirmesi

- Etkinlik bazlı jüri atama; dinamik kriterler, puan aralıkları ve ağırlıklar; bağımsız değerlendirme, taslak, yazılı geri bildirim ve eksik değerlendirme takibi.

- Onaylanan değerlendirmelerin korunması; nihai puan hesaplama, eşitlik kuralları, çoklu ödül kategorileri, sonuçların planlanan zamanda açıklanması.

- Halkın favorisi oylaması; mükerrer ve kötüye kullanım amaçlı oyların engellenmesi.

## 14 Duyuru ve bildirim

- Etkinlik ve rol bazlı duyurular, planlanmış yayın; uygulama içi/e-posta bildirimleri, okunma durumu, yönetilebilir e-posta şablonları.

- Başvuru, kabul onayı, eğitim, oyun teslimi ve jüri değerlendirmesine ilişkin hatırlatmalar.


A / FONKSİYONEL GEREKSİNİMLER

## Sosyal alan, arşiv ve organizasyon

## 15 Medya ve sosyal paylaşım

Katılımcı ve organizatörlerin fotoğraf/video paylaşması; açıklama, beğeni, yorum, kişi/takım etiketleme, uygunsuz içerik bildirimi ve moderasyon. Albümler, etkinlik/tarih filtreleri, herkese açık veya etkinliğe özel görünürlük, büyük ekran için canlı

paylaşım duvarı ve görsel optimizasyonu.

## 16 Sertifika ve belgeler

- Katılımcı, eğitmen, yardımcı eğitmen, jüri ve ödül belgeleri; etkinlik bazlı şablonlar, PDF üretimi, devam/katılım koşullarına göre otomatik belge tanımlama.

- Benzersiz belge numarası veya QR ile doğrulama; belge iptali ve geçmiş belgelerin görüntülenmesi.

## 17 Sponsor, kaynak ve bütçe

- Sponsor adı, logo, bağlantı, kategori, nakdi ve ayni destek; etkinlik bütçesi, gelir/gider ve harcama

- kategorileri. Eğitmen maliyetlerinin bütçeye yansıtılması; bilgisayar/ekipman envanteri, takım ve çalışma alanı tahsisi, yemek/ikram planlaması.

- Organizatörler arasında görev dağılımı, görev durumu ve etkinlik maliyet raporu.

## 18 Etkinlik arşivi

- Tamamlanan her etkinliğin kendi görsel temasını koruyan kalıcı sayfası: açıklama, tarihler, katılımcı/takımlar, organizatörler, eğitmen/yardımcılar, jüri, sponsorlar, eğitim programı ve yarışma teması.

- Oyunlar, kazananlar, ödüller, sonuçlar, fotoğraflar, videolar ve istatistikler; yıllara göre arama ve filtreleme.

- Yeni etkinliklerin geçmiş kayıtları değiştirmemesi; gizli ve kişisel verilerin genel arşivde yayımlanmaması.

## 19 Yönetim paneli ve istatistikler

- Başvuru, kabul/ret, fakülte/bölüm/sınıf, programcı/tasarımcı, tekrar başvuru, devam ve eğitim saati

- raporları. Eğitmen hakedişleri, takım teslimleri, jüri ilerlemesi, sonuçlar, bütçe ve yıllar arası karşılaştırmalar.

- Grafik, tablo ve filtreler; Excel/CSV ve uygun raporlar için PDF çıktısı.

## 20 Yapılandırma ilkesi

Kontenjanlar, öncelikler, başvuru alanları, takım kuralları, devam eşiği, yaratıcı girdi türleri, ücretler, jüri kriterleri, sertifika koşulları, tarihler ve görsel temalar kaynak kodunda sabitlenmemeli; yönetim panelinden ayarlanabilmelidir.


B–C / TEKNİK VE GÜVENLİK GEREKSİNİMLERİ

## Mimari, veri ve güvenlik

## 21 Yazılım mimarisi ve veritabanı

- Modüler mimari; arayüz, iş mantığı ve veri erişimi ayrımı; tekrar kullanılabilir bileşenler, tutarlı klasör/API düzeni, TypeScript ile tip güvenliği ve merkezi hata yönetimi. Geliştirme, test ve üretim ortamlarının ayrılması; uzun işlemlerin istekleri engellememesi; harici servis

- kesintilerinin yönetimi; mimari seçimlerin gerekçelendirilmesi. İlişkisel veritabanı, normalizasyon, ER diyagramı, anahtarlar, indeksler ve bütünlük kısıtları; mükerrer kayıtların veritabanı seviyesinde engellenmesi.

- Kritik işlemlerde transaction ve eş zamanlılık kontrolü; migrasyon, örnek veri, yedekleme/geri yükleme ve geçmiş etkinliklerin veri bütünlüğü.

## 22 Kimlik doğrulama ve yetkilendirme

- Güvenli kimlik doğrulama, oturum yönetimi ve oturum iptali; güvenli parola özeti veya güvenilir kimlik servisi; süreli tek kullanımlık sıfırlama/aktivasyon.

- Rol, etkinlik ve kaynak sahipliği bazlı sunucu tarafı yetkilendirme; yetkisiz API erişimlerinin engellenmesi; başarısız girişlere hız sınırlaması.

## 23 Web ve API güvenliği

- SQL injection, XSS, uygun CSRF ve IDOR/BOLA korumaları; istemci ve sunucu veri doğrulaması; API hız

- sınırlaması, HTTPS ve güvenlik başlıkları. Gizli anahtarların istemciye veya GitHub’a aktarılmaması, ortam değişkenleri, bağımlılık kontrolleri, güvenli hata mesajları ve kritik işlem denetim kayıtları.

## 24 Dosya ve kişisel veri güvenliği

- İzinli dosya türü, içerik ve boyut kontrolü; güvenli dosya adları, zararlı dosya kontrolü, depolama kotaları;

- özel ve genel dosyaların ayrılması. Transkript ve benzeri özel dosyalara yetki kontrollü erişim; oyun dosyalarının ana sunucuda çalıştırılmaması, HTML5 oyunlarının oturum ve verilerden izolasyonu. Öğrenci numarası, iletişim, transkript ve ücret verilerinin korunması; medya görünürlük izinleri; veri saklama/silme politikaları; loglarda gizli bilgi bulunmaması. Geliştirme ve testlerde gerçek öğrenci verisi yerine sentetik veri kullanılması.

Güvenlik referansları: OWASP ASVS (asvs.owasp.org) ve OWASP Cheat Sheet Series (cheatsheetseries.owasp.org).


D–F / KALİTE, TEST VE TESLİM

## Kalite ve kabul senaryoları

## 25 UI/UX, performans ve test

- Modern, özgün, mobil uyumlu tasarım; rol bazlı paneller, tutarlı bileşenler, açık/koyu tema, anlaşılır navigasyon, form/hata/başarı/yükleniyor/boş durumları; kritik işlem onayları.

- Klavye ile kullanım, yeterli kontrast, erişilebilir formlar; mobil başvuru/yoklama deneyimi.

- Sayfalama, sunucu tarafı filtre/sıralama, sorgu optimizasyonu, önbellek, görsel optimizasyonu, dinamik yükleme, yükleme ilerlemesi; eş zamanlı başvuru/teslim ve ölçümlü performans testi.

- Birim, entegrasyon ve uçtan uca testler; yetki, iş kuralı, doğrulama, eş zamanlılık, dosya güvenliği, hata senaryoları; tekrarlanabilir test raporları.

## 26 Kritik kabul testleri

## No Beklenen davranış

- 01–04 Mükerrer başvuru engellenir. Son kontenjan için iki eş zamanlı kabul kotayı aşmaz. Önceki ret tanınır. E-posta hatasında kabul kaydı korunur ve tekrar gönderilir.

- 05–09 Geçici kimlik bilgisi yeniden kullanılamaz. Başkasının transkriptine veya yetkisiz etkinliğe erişim engellenir. Süresi dolmuş QR ve mükerrer yoklama reddedilir.

- 10–13 Yetersiz tasarımcıda tutarsız takım üretilmez. Yarışma teması erken okunamaz. Ayrılan üyenin yetkileri güncellenir. Süre sonrası teslim engellenir.

- 14–18 Başka jürinin puanı değiştirilemez; hatalı ağırlıklar reddedilir. Onaylı hakediş korunur; süre düzeltmesi denetlenir; başka kişinin ücreti okunamaz.

- 19–24 Zararlı/izinsiz dosya reddedilir; yeni görsel tema eskiyi etkilemez; GitHub kesintisinde sistem çalışır; iptal belge geçersizdir; HTML5 oyun izoledir; eş zamanlı oylar tutarlı kalır.

## 27 Git, dokümantasyon ve canlıya alma

- GitHub deposu, anlamlı commit geçmişi, branch/merge, .gitignore, sürüm notları; depo içinde gizli bilgi bulunmamalıdır.

- README, kurulum/deploy, teknoloji gerekçeleri, mimari ve ER diyagramı, yetki matrisi, API, tehdit analizi, test raporu, yedekleme ve bilinen sınırlılıklar.

- İnternetten HTTPS ile erişilebilen uygulama; üretim veritabanı, ortam ayarları, demo rol hesapları, örnek veri/migrasyon/test kodları.

- En az üç örnek etkinlik: başvurusu açık, eğitim veya yarışma aşamasında, tamamlanmış ve arşivlenmiş. Teslim: canlı URL, GitHub URL, teknik belgeler, test ve güvenlik raporları.


## G–H / DEĞERLENDİRME

## 100 puanlık değerlendirme tablosu

| Ölçüt | Alt ölçütler ve puanları | Puan |
| --- | --- | --- |
| Fonksiyonel gereksinimler | Kullanıcı/etkinlik/tema (4); başvuru/seçim/kabul (5); eğitim/ücret (4); | 30 |
|   | yoklama (3); yaratıcı girdi/takım (3); Game Jam/teslim (3); jüri (3); |   |
|   | sosyal/arşiv/bildirim (3); sertifika/bütçe/sponsor/rapor (2). |   |
| Mimari ve veritabanı | Mimari (4); veri modeli (4); dinamik yapılandırma (3); kod kalitesi (2); veri | 15 |
|   | bütünlüğü ve eş zamanlılık (2). |   |
| Sistem güvenliği | Kimlik/oturum (3); rol-kaynak-etkinlik yetkisi (5); web/API güvenliği (4); | 20 |
|   | dosya güvenliği (3); kişisel/gizli veri (3); denetim ve tehdit analizi (2). |   |
| UI/UX | Modern ve özgün tasarım (3); kullanılabilirlik (3); mobil | 10 |
|   | uyum/erişilebilirlik (2); tasarım bütünlüğü ve dinamik temalar (2). |   |
| Test ve performans | Birim/entegrasyon/E2E (3); istisnai senaryo ve iş kuralları (3); güvenlik | 10 |
|   | testleri (2); performans/optimizasyon (2). |   |
| Git, dokümantasyon ve | Git geçmişi (1); dokümantasyon (2); canlı uygulama (2). | 5 |
| canlıya alma |   |   |
| Bireysel savunma ve canlı | Mimari açıklama (2); veri modeli açıklama (2); güvenlik açıklama (2); canlı | 10 |
| kod değişikliği | düzeltme veya yeni gereksinim (4). |   |
| TOPLAM |   | 100 |

## Genel değerlendirme kuralları

- Yapay zekâ kullanımı serbesttir; kullanılan araç veya model puanlama ölçütü değildir.

- Yalnızca arayüzü hazırlanmış, çalışmayan ya da sahte işlevlerle çalışıyormuş gibi gösterilen özellikler tamamlanmış sayılmaz. Gerçekçi sentetik demo verileri kullanılabilir.

- Güvenlik açığı bulunan modüller çalışıyor olsa bile tam puan alamaz; işlevin doğru, güvenli ve sürdürülebilir olması beklenir.

- Öğrenciler tüm teknik kararlarından ve teslim ettikleri koddan sorumludur. Teslim sırasında açıklama, canlı hata düzeltme ve önceden açıklanmamış gereksinim/test senaryoları uygulanabilir.
