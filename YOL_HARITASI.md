# MEB Robot Simülatörü — Yol Haritası (gidişat çizelgesi)

Son güncelleme: 28 Kasım 2026 · Sürüm: V4.10.0 → hedef V5.0
Bu dosya projenin ortak planıdır. Claude, Codex ve takım buradan ilerler.
Bir maddeye başlarken **Kim** sütununa adını yaz. Bitirince durumu **✅** yap ve sürüm numarasını ekle.

Durum işaretleri: ⬜ yapılmadı · 🔄 yapılıyor · ✅ bitti · ⏸ veri bekliyor

## Amaç

Takım, robotunu ve kodunu sahaya çıkmadan simülatörde dener. Simülatördeki robot, gerçek robotla **ölçülerek doğrulanmış** biçimde aynı davranır.
Öncelik sırası:
1. Gerçekçilik
2. Kodun doğru çalışması
3. Telefonda rahat kullanım

---

## Faz 0 — Denetimde bulunan eksikler (videodan bağımsız, hemen)

28 Kasım 2026 denetimi şunları kapsadı:
- Uygulama 390 px genişlikteki telefon ekranında ve 1366 px genişlikteki PC ekranında her sekmeyle açıldı.
- Arduino dil özellikleri 22 küçük örnekle denendi.
- Fizik ve testler gözden geçirildi.

### 0.1 Arduino dili (kod simülatörde yanlış çalışırsa her şey boşa gider)

| # | Eksik | Neden önemli | Kim | Durum |
|---|---|---|---|---|
| 0.1.1 | `void f(int &x)` referans parametre **sessizce yanlış**: derleniyor ama değişkeni değiştirmiyor | Kod hata vermeden farklı çalışıyor; en tehlikelisi | Claude | ✅ V4.10 |
| 0.1.2 | `sprintf` yok | Seri ekrana biçimli yazı yazmada çok kullanılır | Claude | ✅ V4.10 |
| 0.1.3 | İşaretçiler (`int *p`, `&a`, `*p`) derlenmiyor | Fonksiyondan çok değer döndürmek için kullanılır | Claude | ✅ V4.10 |
| 0.1.4 | `class` derlenmiyor | Kütüphane tarzı kod (Motor sınıfı vb.) | Claude | ✅ V4.10 |
| 0.1.5 | `SoftwareSerial` ve `Serial1..3` yok | Mega ↔ Nano haberleşmesi çoğu takımda böyle yapılır | Claude | ✅ V4.10 |
| 0.1.6 | `attachInterrupt` yok sayılıyor | Teker enkoderi ve buton kesmesi kullanan kod çalışmaz | Claude | ✅ V4.10 |
| 0.1.7 | `Wire` (I2C) yok | VL53L0X, TCS34725, MPU6050 gibi I2C sensörler | Claude | 🔄 V4.10: kod çökmez, uyarı verir; sensör modelleri yok |

### 0.2 Kod sağlık kontrolü (Kontrol raporu)

Depodaki Antalya Mega kodu test modunda kalmıştı: `loop()` sadece `olcum()` çağırıyordu. Bu kod yüklenirse robot sahada hareket etmez. Kontrol raporu bunu kendisi yakalamalı.

| # | Kontrol | Kim | Durum |
|---|---|---|---|
| 0.2.1 | "15 sn'de robot hiç kıpırdamadı / motorlara hiç güç gitmedi" | Claude | ✅ V4.10 |
| 0.2.2 | `loop()`/`setup()` içinde yorum satırına alınmış büyük kod bloğu ("test modunda mı kaldı?") | Claude | ✅ V4.10 |
| 0.2.3 | Tanımlanıp hiç çağrılmayan fonksiyonlar | Claude | ✅ V4.10 |
| 0.2.4 | `setup()` sonsuza kadar bekliyor (başlangıç sensörü hiç tetiklenmiyor) | Claude | ✅ V4.10 |

### 0.3 Arayüz (telefon öncelikli)

| # | Sorun | Kim | Durum |
|---|---|---|---|
| 0.3.1 | Saha'da maç başlamadan iki ayrı "▶ Başlat" düğmesi görünüyor (ikincisi aslında Duraklat) | Claude | ✅ V4.10 |
| 0.3.2 | Robotlar ve Kontrol sekmeleri hep ilk profille (Yum Yum) açılıyor; sahadaki robotla açılmalı | Claude | ✅ V4.10 |
| 0.3.3 | Robot araç çubuğundaki 8 düğme telefonda 3 satır kaplıyor → az kullanılanlar "Diğer" menüsüne | Claude | ✅ V4.10 |
| 0.3.4 | Açıklama alanı tek satır, uzun açıklama kesiliyor | Claude | ✅ V4.10 |
| 0.3.5 | Mekanik sayfası telefonda ~4600 px uzunluğunda: bölümler katlanabilir olmalı, üstte bölüme atlama düğmeleri olmalı | Claude | ✅ V4.10 |
| 0.3.6 | Ayrıntılı modelde parça tablosu 160+ satır; görsel parçalar gizlenmeli (sadece sayısı gösterilmeli) | Claude | ✅ V4.10 |
| 0.3.7 | "Robotunu tanıt" sihirbazında gövde yüksekliği "0.300000" görünüyor (yanlış parça + yuvarlama yok) | Claude | ✅ V4.10 |
| 0.3.8 | İki robot da kırmızı olunca 3B'de hangisinin hangi takım olduğu anlaşılmıyor → robotların üstünde K/M rozeti | Claude | ✅ V4.10 |
| 0.3.9 | Sekme simgesi (favicon) yok, her açılışta 404 | Claude | ✅ V4.10 |
| 0.3.10 | Kod editöründe renklendirme ve hata satırı vurgusu yok | Claude | ✅ V4.12 |
| 0.3.11 | Telefonda 3B akıcılığı (ayrıntılı model 200 parça) ölçülmedi; düşük grafikte sadeleştirme | — | ⬜ |

### 0.4 Fizik (bilinen yaklaşıklıklar)

| # | Eksik | Kim | Durum |
|---|---|---|---|
| 0.4.1 | Tek yönlü kapakçıklar sadece görüntü: robot geri gidince yumurta çıkıyor (gerçekte çıkmaz) | Claude | ✅ V4.10 |
| 0.4.2 | Ayıklayıcı yumurtayı bölmeye "ışınlıyor"; tokatın çarpması, sekmesi ve takılması yok | — | ⬜ |
| 0.4.3 | 4 tekerli dönüşte 2B ile 3B farkı (Antalya PWM 100'de 63° ↔ 50°) | Claude | ✅ V4.12 |
| 0.4.4 | Zayıf motorlu 4 tekerliler (TT, N20) kauçukla yerinde hiç dönemiyor: yanal sürtünme ve redüktör sürtünmesi ölçülmemiş | — | ⏸ video |

---

## Faz 1 — Video ile ölçme ve kalibrasyon (takım hafta içi videoları çekiyor)

| # | İş | Kim | Durum |
|---|---|---|---|
| 1.1 | **Videodan otomatik ölçüm aracı**: video yükle → robottaki renkli etiketi kare kare izle → konum, hız, dönüş grafiği → simülasyonla aynı grafikte karşılaştır → "Ayarları buna göre oturt" (Robotlar → Mekanik → Video ile hareket karşılaştırması → "Videodan otomatik ölç") | Claude | ✅ V4.11 |
| 1.2 | Antalya robotu: düz gidiş (PWM 100/200), yerinde dönüş, duruş mesafesi → motor modeli ve gerilim | Takım + Claude | ⏸ video |
| 1.3 | Pil bağlantısı (8 × 18650: 2S mi 4S2P mi?) ve motor etiketi | Takım | ⏸ |
| 1.4 | Lastik yanal sürtünmesi (yerinde dönüş videosundan) | Claude | ⏸ video |
| 1.5 | MZ80: yumurtayı, duvarı ve robotu hangi mesafede görüyor | Takım + Claude | ⏸ |
| 1.6 | TCS3200: kırmızı, mavi, yeşil yumurta ve boş için `olcum()` değerleri (yarışma salonu ışığında) | Takım | ⏸ |
| 1.7 | Yumurta toplama videosu: kapakçıklar, huni ve ayıklayıcı gerçekte nasıl davranıyor (0.4.1 ve 0.4.2 doğrulaması) | Takım + Claude | ⏸ video |

**23 Aralık çekim listesi (V4.12 lastik modelini oturtmak için, her biri ayrı klip, robot başta durur):**

| # | Deneme | Kod | Neyi oturtur |
|---|---|---|---|
| 1 | Düz gidiş, 2 sn, PWM 100 / 150 / 200 / 255 | `ileri(pwm)` | motor devri ve torku, rotor ataleti (kalkış eğrisi), PWM–hız ilişkisi |
| 2 | Yerinde dönüş, 2 sn, PWM 120 / 170 / 255 | `sol(pwm)` | yanal kinetik sürtünme (μk), 4 tekerin yana sürtmesi |
| 3 | Duvara burnu dayalı, tam gaz, 2 sn | `ileri(255)` | tekerler patinaj yapıyor mu → statik sürtünme (μs); patinaj yoksa motor torku sınırda |
| 4 | Tam hızdan fren, ve ayrıca motoru serbest bırakma | `dur()` (fren) / pinleri LOW | fren ve boşta kayma mesafesi (yavaş sönüm, sürtünme) |
| 5 | Düz giderken bir yumurtayı itip içeri alma (3 kez) | oyun kodu | kapakçık, huni ve yumurta sürtünmesi |
| 6 | Multimetre: pil gerilimi duruşta ve tam gazda | — | pil iç direnci, 4S2P mi |

Her klipten sonra uygulamada **Robotlar → Mekanik → Video ile hareket karşılaştırması → Videodan otomatik ölç**; 1 ve 2'den sonra "Ayarları buna göre oturt".

**Video çekim rehberi:**
- Telefon deneme alanının tam üstünde ve sabit dursun (sehpa, merdiven ya da sopaya bantlanmış). Sadece deneme alanını (1–1,5 m) görsün: tüm sahayı çekerseniz şerit birkaç piksel kalır.
- Tepeden çekemiyorsanız açılı çekin ama zemine **50 × 50 cm bir kare** bantlayın: araç dört köşeden perspektifi düzeltir. Tepeden çekimde **50 cm arayla iki bant** yeter.
- Robotun üstüne **en az 4 × 15 cm**, parlak ve robotta/sahada başka yerde olmayan renkte **uzun bir şerit** yapıştırın (pembe ya da açık mavi bant; robotumuz sarı olduğu için sarı/turuncu kullanmayın). Uzun şerit yönü de verir; kare etiketle dönüş ölçülemez.
- Telefonun kamera ayarında 30 fps ve "En uyumlu" (H.264/MP4) biçimi seçili olsun; ışık bol, gölge az olsun.
- Her deneme ayrı klip olsun ve başında robot durur halde görünsün.
- Videoda pil voltajını (multimetre) ve kullanılan PWM değerini söyleyin ya da kâğıda yazıp kameraya gösterin.

---

## Faz 2 — Onaylanan geliştirmeler (sırasıyla)

| # | İş | Kim | Durum |
|---|---|---|---|
| 2.1 | "Robotunu tanıt" sihirbazı + otomatik sensör kalibrasyonu | Codex | ✅ V4.7 |
| 2.2 | Gerçek ↔ simülasyon karşılaştırma: gerçek robotun Seri logunu simülasyonla yan yana oynatma; PC'de USB'den canlı izleme (Web Serial) | — | ⬜ |
| 2.3 | Adım adım kod çalıştırma (çalışan satır, durdurma noktası) + otomatik ayar bulucu (koddaki sayıları toplu maçla optimize etme) | — | ⬜ |
| 2.4 | İki robot sürümünü 20–30 maçta karşılaştırma raporu (toplu maç var; rapor ve grafik eksik) | — | ⬜ |
| 2.5 | "Kötü gün" modu: pil düşmesi, gevşek kablo, servo takılması, ışık değişimi (Kontrol'deki "Arıza testi" iyi bir başlangıç) | — | ⬜ |
| 2.6 | Profil paylaşma (dışa/içe aktarma var) + takımın 3B modeli (OBJ/GLB) ve Fritzing devresi tek dokunuşla | — | 🔄 kısmen |

## Faz 3 — Yarışmaya hazırlık

| # | İş | Kim | Durum |
|---|---|---|---|
| 3.1 | Yarışma günü kontrol listesi (doğru kod yüklendi mi, pil, köşe anahtarı, LED, acil stop) | — | ⬜ |
| 3.2 | Takım içi turnuva: robot sürümlerini sahadaki gerçek rakip tiplerine (V4.9.0'daki 8 rakip) karşı oynatma | — | ⬜ |
| 3.3 | Maç tekrarını gerçek maç videosuyla yan yana izleme | — | ⬜ |
| 3.4 | Strateji önerici: toplu maç sonuçlarından "robot en çok nerede vakit kaybediyor" raporu (sıkışma, boş dolaşma, yanlış yumurta) | — | ⬜ |

---

## Haftalık plan

Yarışma tarihi netleşince bu tablo güncellenecek.

| Hafta | Hedef |
|---|---|
| 28 Kas – 6 Ara | Faz 0'ın Claude'a yazılan maddeleri + **1.1 video ölçüm aracı** hazır (takım videoları çekerken) |
| 7 – 13 Ara | Videolarla Faz 1 kalibrasyonu (1.2–1.7); 0.4.2 ve 0.4.3 |
| 14 – 27 Ara | Faz 2.2 ve 2.3 |
| Ocak | Faz 2.4, 2.5, 2.6, Faz 0'da kalan dil maddeleri (0.1.5–0.1.7) |
| Şubat → yarışma | Faz 3; her hafta takım içi turnuva |

## Tamamlananlar (özet)

- **V4.7:** Robotunu tanıt sihirbazı (Codex)
- **V4.8.0:** Antalya robotunun 50 fotoğraftan ayrıntılı 3B modeli, oyun modu Mega kodu
- **V4.9.0:** Yarışma videolarından 8 rakip robot tipi
- **V4.10.0:** Faz 0 — referans/işaretçi parametreler (sessiz hata giderildi), `class`, `sprintf`/`dtostrf`, kartlar arası UART + `SoftwareSerial`, kesmeler; kod sağlık kontrolü (test modunda kalan kod, hiç çağrılmayan fonksiyon, takılan `setup()`); telefon arayüzü düzeltmeleri; fiziksel tek yönlü kapakçıklar (2B + 3B)
