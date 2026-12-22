# MEB Robot Yumurta Toplama Simülatörü — geliştirici rehberi (Codex / yapay zekâ ajanları için)

Bu dosya, projeyi devralan bir yazılımcının ya da yapay zekâ ajanının (Codex vb.) işe hemen başlayabilmesi içindir.
Proje sahibi: Eyüp Ensar. Arayüz, yorumlar ve commit mesajları **Türkçe**.

> **Ortak plan: [`YOL_HARITASI.md`](YOL_HARITASI.md).** İşe başlamadan oraya bak. Bir maddeyi alırken Kim sütununa adını yaz, bitince ✅ yap. Claude ile aynı maddeye girmeyin.

## 1. Proje ne?

MEB Robot Yarışması **Yumurta Toplama (Caretta Caretta)** kategorisi için, Arduino kodunu gerçek robota yüklemeden önce
deneyebileceğin bir **fizik simülatörü**. Telefon (APK), bilgisayar (EXE) ve web sürümü var; üçü de aynı tek HTML dosyasıdır.

Takımın amacı: sahaya çıkmadan robotun ne yapacağını görmek; mekanik sorunları, yanlış kabloları ve
kod ↔ mekanik uyumsuzluklarını önceden yakalamak. Simülasyonun **olabildiğince gerçekçi** olması en önemli öncelik
(hareket, yumurtaların davranışı, çarpışmalar, dönüşler ve görüntü). Rakip yapay zekâsı önemli değil;
iki köşeye de takımın kendi robot sürümleri konup karşılaştırılıyor.

Takımın robotu (2026, Antalya): sarı gövdeli, **4 tekerli (hepsi motorlu)**, **Arduino Mega + Nano**,
BTS7960 sürücü, 8×18650 pil (fotoğraflardan; 4S2P 14,8 V varsayıldı, doğrulanmadı), 4 adet MZ80 göz (kodda 2'si kullanılıyor), TCS3200 renk sensörü,
NeoPixel LED, önde içeri giren yumurtayı tutan kelepçeler, iç hazne (tokat servosu yumurtayı bizim/yeşil bölmeye ayırır).
Kodu: `kaynak/ornek_kodlar/antalya_mega.ino` ve `antalya_nano.ino`. Mega kodunda bilinen bir derleme hatası var
(`Servo yesil` ile `float yesil` aynı ad); düzeltilmiş hâli `antalya_mega_duzeltilmis.ino`.
Ölçüler ve sensör yerleri **tahmini**; gerçek ölçüm geldikçe `gen_profiles.py` içindeki "Antalya 2026" profili güncellenmeli.

## 2. Depo ve dallar (ÖNEMLİ)

- Depo: `AArda21/2025-2026-Meb-Robot`
- **`main` dalına DOKUNMA** (takımın robot kodları orada).
- Simülatör: **`simulator`** dalı. Derlenmiş APK/EXE: `apk-dosyalari` dalı (GitHub Actions yazar). Test çıktıları: `test-sonuclari` dalı.
- Sürüm adı: **"MEB Robot V4.x"** (şu an V4.12.0). Sürüm numarası `package.json`, `capacitor.config.json` (appName) ve `kaynak/template3.html` içindeki başlıkta.

```
www/index.html          ← UYGULAMANIN KENDİSİ (üretilen dosya, elle düzenleme; kaynak/'tan üretilir)
www/lib/                ← three.js + Rapier (npm run libs kopyalar, depoda yok)
kaynak/                 ← tüm kaynak kod (aşağıda)
kaynak/build.sh         ← kaynakları birleştirip www/index.html üretir
kaynak/test/            ← hızlı testler ve Arduino dil örnekleri
test/                   ← bulut testleri (3B fizik + Playwright ekran görüntüleri)
electron/main.js        ← PC sürümü (app:// protokolüyle www/ açar)
capacitor.config.json   ← Android sürümü
.github/workflows/      ← build.yml (APK+EXE), test3d.yml (bulut testleri), video.yml (maç videosu hazırlama)
```

## 3. Derleme ve test

Gerekenler: Node.js 20+, Python 3.

```bash
bash kaynak/build.sh                 # profiles.js + core3.js + www/index.html üretir
node kaynak/test/hizli_test.js       # derleme, Arduino dil örnekleri, fizik ölçümü, tekrarlanabilirlik
npm install && npm run pc            # PC sürümünü aç (Electron)
npm run exe                          # dist/ içine taşınabilir .exe
```

- 3B fizik testleri (`test/fizik3d.mjs`) ve ekran görüntüleri (`test/ekran.mjs`) GitHub Actions'ta `test3d.yml` ile çalışır;
  sonuçlar `test-sonuclari` dalına yazılır. Yerelde `npm install` sonrası depo kökünden `mkdir -p sonuc && node test/fizik3d.mjs` çalışır (önce `bash kaynak/build.sh`).
- APK ve EXE: `simulator` dalına push → `build.yml` → dosyalar `apk-dosyalari` dalına `MEB-Robot-V{sürüm}.apk/.exe` olarak gelir.
- **Her değişiklikten sonra**: `build.sh` → `hizli_test.js` → mümkünse tarayıcıda `www/index.html` aç (2B her yerde çalışır;
  3B için `www/lib` gerekir ve dosya bir http sunucusundan açılmalı: `python3 -m http.server` → `http://127.0.0.1:8000/www/`).

## 4. Mimari

Tek sayfalık uygulama; derlenince her şey `www/index.html` içine gömülür (`build3.py`, `template3.html` içindeki
`/*CORE*/ /*PROFILES*/ /*P3D*/ /*V3D*/ /*UI*/` yer tutucularını doldurur). İnternetsiz çalışır.

| Dosya | Görev |
|---|---|
| `core_head.js` | Sabitler: `RULESETS` (2026/2025 kuralları), `RULES` (saha 2,5 m, duvar 8 cm, köşe 50 cm, yumurta Ø4×2 cm), `BOARDS` (Uno/Nano/Mega pinleri), `TIRES`, `MOTORS` (devir, tork, sürtünme, akım, dişli oranı, rotor ataleti), `DRIVERS`, `BATTERIES`, `SENSOR_TYPES` |
| `_transpiler.js` | **Arduino C++ → JavaScript** çevirici. Fonksiyonlar generator'a çevrilir (`delay`, `pulseIn` vb. `yield` ile sanal zamanı ilerletir). int/byte/long taşması (Uno'da int 16 bit), tamsayı bölmesi, struct, enum, aşırı yükleme, `100L/3.14f/B101`, `bitSet`, `EEPROM`. `lint()` eksik `;` ve parantezleri yakalar |
| `core_body.js` | `Runtime` (bir Arduino kartı: pinler, sanal zaman, Serial — 9600 baud gerçek süreyle —, Servo, NeoPixel, kütüphaneler) ve `Robot` (profilden robot modeli: parçalar, tekerler, motor, sürücü, pil, sensörler, iç hazne, kalibrasyon) |
| `core_sim.js` | `Sensors` (ultrasonik, IR/MZ80 yüzey rengine göre menzil, TCS3200, zemin, buton), **2B fizik motoru** `Match` (tekerlek–zemin sürtünme dairesi, 4 teker kızaklı dönüş, döner sarhoş teker, rotor ataleti, pil gerilim düşmesi, yumurta–robot–duvar çarpışmaları), hakem/puanlama, iç hazne, tohumlu gürültü (`RNG`) |
| `core_check.js` | Kontrol raporu: `staticChecks` (pin çakışması, ölçü/ağırlık, akım, kod tuzakları), `runTrial` (15 sn deneme), `measureMotion`/`autoCalibrate`/`calibSketch` (gerçek robotla eşleştirme), model dosyası okuyucular (STL/OBJ/GLB) |
| `physics3d.js` | **3B fizik** (Rapier 0.12): `makeMatch3D(R)` → 2B `Match`'i genişletir; robot gövdesi, eklemli tekerler (hız motoru), servo kapaklar, yumurtalar, ışın izleme |
| `view3d.js` | three.js 0.160 görüntü: salon, masa, saha, robotlar, kameralar (Seyirci, Serbest, Üstten, Takip), düşük grafik |
| `ui3.js` | Arayüz: Saha / Robotlar (Mekanik, Devre, Kod) / Kontrol sekmeleri, editör, seri monitör, toplu maç, geçmiş, yumurta düzenleyici, kalibrasyon kartı |
| `template3.html` | HTML + CSS iskeleti ve uygulama içi rehber |
| `gen_profiles.py` | Hazır profilleri (`Yum Yum`, `Antalya 2026 robotumuz`, `Basit rakip`) üretir → `profiles.js`. Profilleri buradan değiştir, `profiles.js`'i elle değil |
| `defaults.js`, `strateji.ino`, `rakip.ino`, `ornek_kodlar/` | Profillerin içine giren kodlar |

### Önemli kavramlar
- **Profil** (JSON): `mekanik` (tekerlek, motor, pil, parçalar, sarhoş teker, hazne, kalibrasyon), `devre` (sürücü pinleri, sensörler, servolar, LED), `kartlar` (her Arduino'nun tipi ve kodu), kartlar arası bağlantılar.
- **Pin anahtarı**: `kartIndex*100 + pin`; profilde pinler `"mega:22"` gibi yazılır.
- **Sanal zaman**: her kart kendi zamanında koşar; fizik adımı 2B'de 1 ms, 3B'de 2 ms.
- **2B ve 3B aynı sonucu vermeli.** Bir fizik değişikliği yaparsan ikisinde de yap ve `measureMotion` ile karşılaştır
  (V4.12'den beri ikisi aynı lastik çözücüsünü kullanır: düz gitme ±%3, dönüş ±%10–15; `node test/karsilastir_2b3b.mjs .` ile ölç).
- **Tekrarlanabilirlik**: tüm gürültü `RNG` (maç tohumundan) gelir; `Math.random` kullanma.

## 5. Bilinen tuzaklar (zor yoldan öğrenildi)

- Rapier 0.12: `configureMotorVelocity(hedef, 0)` tekeri **kilitler** → boşta için `1e-6` kullan.
- Rapier 0.12: küçük adımda çok çözücü yinelemesi kayma sürtünmesini 4 kat zayıflatıyor (yumurtalar buz gibi kayıyordu) → `numSolverIterations = 2`.
- Düz silindir lastik zemine iki kenarından sürtünüp dönüşü zorlaştırıyordu → lastik zemine **küre** collider ile değer, yandaki çarpışmalar ince silindirle. `roundCylinder` denendi: robot duvar dibinde takla atıyordu, kullanma.
- Kaynak satırlarının çoğu uzun ve tek satır; `//` yorumu eklerken satırın geri kalanını yorum yapmamaya dikkat et (`/* */` kullan).
- `profiles.js`, `core3.js`, `www/index.html` üretilen dosyalar; kaynağı değiştirip `build.sh` çalıştır.

## 6. Bekleyen veriler (takımdan gelecek)

Gerçek robot ölçümleri gelince simülasyon kendi robotuna oturacak:
1. Ölçüm kodu (uygulamadan "Ölçüm kodu" ya da `calibSketch`): 1 sn PWM 200 düz gidiş (cm) ve 1 sn PWM 170 dönüş (derece) → uygulamada "Gerçek robotla eşleştir".
2. Ölçüler: en/boy/yükseklik/ağırlık, teker çapı, iz genişliği, ön-arka teker arası, motor modeli, sensör yerleri.
3. Üstten, sabit telefonla test videoları (düz gitme, dönme, yumurta itme, duvara çarpma), yere 50 cm aralıklı bant.
4. TCS3200 `olcum()` değerleri: kırmızı/mavi/yeşil yumurta ve boş.

## 7. Yapılacaklar listesi (sahibin onayladığı, sırasıyla)

1. **"Robotunu tanıt" sihirbazı (YAPILDI)**: Gövde ve teker ölçüleri canlı çizimle giriliyor. Hazne ağzı, bölme çıkışları ve servo kuralları görsel formdan ayarlanıyor. TCS3200 ve TCRT5000 için karta uygun kod üretiliyor ve Seri Monitör örneklerinden yüzey başına medyan ölçümler profile aktarılıyor.
2. **Gerçek / simülasyon karşılaştırması**: gerçek robotun Seri logu ile aynı durum simülasyonda oynatılır, ayrıştığı yer gösterilir. PC sürümünde USB (Web Serial) ile canlı sensör izleme.
3. **Adım adım kod çalıştırma** (çalışan satırı vurgulama, durdurma noktası) ve **otomatik ayar bulucu** (koddaki işaretli sayıları toplu maçla optimize etme).
4. **İki robotu karşılaştırma raporu**: aynı yumurta dizilimlerinde, rakipsiz 20–30 maç; puan, yanlış yumurta, sıkışma, süre.
5. **"Kötü gün" modu**: maç sırasında pil düşmesi, temassız kablo, servo takılması, ışık değişimi.
6. **Profil paylaşma**: profili dosya olarak dışa/içe aktarma; ekibin 3B modelini (OBJ/GLB) ve Fritzing devresini tek dokunuşla yükleme.

Ek gerçekçilik fikirleri: TCS3200'ün ortam ışığından etkilenmesi, servoların yük altında yavaşlaması,
gerçek robot ölçüleriyle 3B modelin görünümü, yarışma salonu ışığına göre renkler.

## 8. Çalışma kuralları

- Arayüz metinleri sade ve Türkçe; kullanıcı lise öğrencisi, çoğunlukla telefondan kullanıyor.
- Uygulama internetsiz çalışmalı (CDN'e bağımlı yeni kütüphane ekleme; gerekirse `scripts/copy-libs.js` ile `www/lib`'e kopyala).
- Yeni özellik → `hizli_test.js`'e test ekle. Fiziği değiştirdiysen 2B/3B karşılaştır ve bir tam maçta robotun devrilmediğini kontrol et (`stats.maxTilt`).
- Commit mesajı: `V4.x: <ne değişti>` (Türkçe).

## 9. Gerçek robotla doğrulama (V4.7.1)

`GERCEKLIK_DOGRULAMA_PLANI.md` gerçek robotun ölçü, video, motor, zemin ve sensör verilerinin nasıl toplanacağını ve simülasyonla nasıl karşılaştırılacağını açıklar. Bu sürümde TCS3200 zaman aşımı, TCRT5000 sensör yüksekliği ile kalibrasyon tutarlılığı ve gerçek hareket sapması raporu iyileştirildi. Deneysel gerçek robot verisi olmadan tam fiziksel eşleşme iddia edilmez.

## 10. Yarışma videosu ile saha görünümü (V4.7.2)

25 Kasım 2026 tarihli 2:10'luk yarışma videosunda beyaz kenarlı yükseltilmiş saha, kırmızı/mavi/yeşil köşe alanları, sahaya dağılmış yumurtalar ve iki robot görünmektedir. Videoda robotların iç haznesi ya da puanlama kararları doğrulanamamaktadır. Bu nedenle resmi 2026 puanlama modeline dokunulmadı. Yum Yum varsayılan profilindeki eski uzun kepçe/kollar yerine sade ön şasi yerleştirildi; kullanıcı tarafından değiştirilmiş profiller korunur. Saha sağ üstüne `match.score()` kullanan skor/süre paneli, maç tekrarında kayıtlı `snapshot.sc` ile uyumlu olarak eklendi. 2B sahadaki hayali ızgara kaldırıldı; 3B görünüm zaten beyaz zemin ve tek ek çizgisi kullanmaktadır. Gerçek robotun iç mekanizması ölçülmeden kesin fiziksel benzerlik iddia edilmez.

V4.7.2 video ek doğrulaması: `video2026` adında ayrı, dört tekerli ve üstü açık temsili yarış robotu eklendi. Yeni kurulumlarda kırmızı köşedeki başlangıç robotu bu profildir; var olan yerel kullanıcı seçimleri korunur. Profil yalnızca videonun görselini yaklaşık yansıtır, gerçek hareket parametreleri ve koduyla birebir eşleşme iddia edilmez.

## V4.7.3 video robotu ön açıklık düzeltmesi

`video2026` profilinde 2 cm yüksekliğindeki yumurtaları karşılayan ön katı tampon, 3,15 cm üzerindeki sabit traversle değiştirildi. Görünür ön servo kaldırıldı; servo kontrolü gerektiren Yum Yum kodunun yerine temsili dolaşma kodu kullanıldı. Eski varsayılan video profili, kullanıcı değişikliği yoksa yükseltilir. Yeni hızlı test ön geçiş açıklığını denetler. Gerçek fiziksel robot ölçümleri hâlâ gereklidir.

## V4.8.0 Antalya robotunun ayrıntılı 3B modeli (fotoğraflardan)

27 Kasım 2026'da ekibin gönderdiği 50 fotoğraftan (üstten 10 ve 49, yandan 24, önden 38) robot parça parça modellendi: `kaynak/robot_antalya_3b.py` → `parcalar()` ve `kablolar()`; `gen_profiles.py` Antalya profiline bağlar. Ölçek, üstten çekimde 18650 pil boyuyla (65 mm ≈ 27 px/cm) kuruldu.

- Ölçüler: 27,6 × 28,6 × 13,9 cm; teker Ø7,5 cm, iz 25,4 cm, dingil 13,9 cm; önde tek yönlü kapakçık sırası, iç huni → kanal → ortada tokatlı ayıklayıcı (hazne ağzı x −3,2…1,6 cm), yan (sol) ve arka çıkış kapıları, 2 BTS7960, Mega + Nano, 8 × 18650, köşelerde 2'şer MZ80 (üstteki çapraz ±25° olanlar kodda bağlı), NeoPixel şerit.
- **Çıkarım (ölçülmedi):** 8 hücre → 4S2P **14,8 V**; motor **JGA25-370 12V 130**. Sebep: ekibin kodu `sol(100)`, `sag(80)`, `ileri(100)` ile çalışıyor; 7,4 V/280 rpm varsayımında robot bu PWM'lerde hiç dönemiyordu. Gerçek pil bağlantısı ve motor etiketi gelince düzelt.
- Depodaki Mega kodu **test modunda** (loop sadece `olcum()`); simülatör `ornek_kodlar/antalya_mega_oyun.ino` kullanır (aynı kod, oyun mantığı ve başlangıç yorumdan çıkarılmış).

Yeni profil alanları (genel, her robot kullanabilir):
- `parcalar[].gorsel: true` → sadece görünüş; fizik/çarpışma/sensör ışınlarına girmez (Robot.visualParts), 3B'de opak çizilir. Çarpışacak gövde parçalarını `gorsel` yapma.
- `parcalar[].eksen: "x"|"y"|"z"` → silindirin yönü (yatay: yarıçap = (z1−z0)/2, boy = uzunluk/genişlik). `malzeme: metal|kaucuk|led|pcb|parlak`.
- `mekanik.kablolar: [{renk, kalinlik, noktalar:[[x,y,z],...]}]` → 3B'de eğri jumper kablo (TubeGeometry).
- `mekanik.detayli_gorunum: true` → hazır kart kutuları, sensör/acil stop simgeleri çizilmez (model kendi parçalarıyla çizer).
- `tekerlek.jant_renk`, `tekerlek.lastik_renk`; `led.uzunluk/genislik/adet` (NeoPixel şeridi tek tek LED).
- Performans: görsel parçalar fizik döngüsünden çıkarıldı (önce 167 parçayla 2B maç 2,5 kat yavaşlıyordu).

## V4.9.0 Yarışma videolarından 8 rakip robot

22 maç videosu (Antalya 2026; ekibin 21 videosu + 25 Kasım videosu) tarandı, robotlar otomatik kırpılıp (beyaz saha içindeki koyu/renkli büyük lekeler) incelendi. Videoda en sık görülen 8 tasarım `kaynak/rakipler.py` içinde profil oldu (id: `kirmizi4`, `yesil_buldozer`, `mavi_huni`, `siyah_kutu`, `ahsap_kutu`, `sari_tt_kit`, `turkuaz_alcak`, `kirmizi_kizak`). Görünüş/ölçü/mekanizma videodan YAKLAŞIK; motor, pil ve kod temsilî.
- Kodlar: kapaklı kepçe → `strateji.ino` (Yum Yum); iç hazne + ayıklayıcı → `ornek_kodlar/hazne.ino` (`SIRALA 0` ile ayırmadan alır); buldozer/kızak → `ornek_kodlar/buldozer.ino`. Hepsi Uno + aynı pin düzeni.
- Zayıf 4 tekerliler (TT/N20) kauçuk lastikle simülasyonda yerinde dönemedi; bu yüzden TT kiti 3S, turkuaz JGA25 + 3S, siyah kutu 2 teker + sarhoş teker yapıldı (açıklamalarında yazıyor).
- Sarhoş teker yumurta kanalının önüne konursa yumurtayı iter, hazneye almaz (siyah/ahşap kutuda yaşandı) — kanallı robotlarda sarhoş teker arkada olmalı.
- Yeni kurulumda varsayılan maç: kırmızı köşe Antalya robotumuz, mavi köşe `kirmizi4`.
- YouTube videoları buradan indirilemedi; yalnızca başlık/açıklama okundu. Kaynak ekibin kendi maç videoları.

## V4.10.0 Faz 0 (yol haritası): dil, kod sağlığı, arayüz, tek yönlü kapakçık

- **Arduino dili** (`_transpiler.js`, `core_body.js`):
  - `int &x` / `int *p` parametreleri gövdede `x.v`'ye çevrilir, çağrıda değişken `{get v, set v}` kutusuna sarılır (adım 11b). Daha önce referans parametre sessizce kopya gibi davranıyordu.
  - `class` → `flattenClasses()`: alanlar struct'a, metotlar `Sinif__metot(__self, ...)` fonksiyonlarına dönüşür; global nesne yapıcıları `setup()` başına eklenir.
  - `sprintf`/`snprintf`/`dtostrf`/`strcpy`/`strcat`: char dizisi = sayı dizisi, 0'da biter. AVR gibi `%d` 16 bit, `%f` desteklenmez ve `?` yazar.
  - UART: TX pini `kart_baglantilari` ile karşı kartın RX pinine bağlıysa baytlar baud hızında iletilir; 64 bayt alıcı tamponu, baud uyuşmazlığı ve bağlanmamış tel için uyarı. Mega `Serial1-3` pinleri 19/18, 17/16, 15/14. `SoftwareSerial(rx, tx)`; `readStringUntil`/`parseInt` zaman aşımlı ve `yield` ile bekler.
  - `attachInterrupt`: her fizik adımında pin okunup kenar yakalanır, kesme araya girer (Uno/Nano D2/D3, Mega 2, 3, 21, 20, 19, 18). `Wire` şimdilik cihazsız (uyarı verir).
- **Kod sağlığı** (`core_check.js`): yorum satırına alınmış oyun kodu, hiç çağrılmayan fonksiyon, `setup()` bitmedi (`rt.setupDone`) ve motorlara hiç güç gitmedi teşhisleri.
- **Tek yönlü parça**: `parcalar[].tek_yon: [x, y]` (robot ekseninde dışarı yönü). 2B'de `tekYonIceride()` (core_sim.js), 3B'de Rapier `filterContactPair` kancası (`world.step(evq, hooks)`). Yumurta tamamen içeri geçince işaretlenir ve dışarı çıkamaz (histerezis). **Kanca içinde Rapier gövdelerine (`translation()`) erişme**: adım sırasında "recursive use" hatası verip sessizce temassız kalıyordu; JS tarafındaki `rb.state` ve `e.x` kullanılır.
- **Arayüz**: robot işlemleri "Diğer ▾" menüsünde; Mekanik ve Devre bölümleri katlanabilir, üstte bölüme atlama düğmeleri (`bolumle()`); görsel parçalar parça tablosunda gizli; 3B'de K/M takım rozeti; maç başlamadan Duraklat pasif; sekme simgesi.

## V4.11.0 Videodan otomatik ölçüm (yol haritası 1.1)

- Hesap: `kaynak/video_olcum.js` (core3.js'e girer, node'da test edilir): `rgb2hsv`, `renkLekesi(data,w,h,hsv,tol,kutu)` (renk eşleme, leke merkezi, ana eksen açısı, uzunluk/en oranı, ortalama ton `hOrt`), `homografi`/`olcekKur` (2 nokta + cm ya da 4 köşe + en/boy, y yukarı = sola dönüş +), `iziAnalizEt(ham)` (≤ 6 karelik boşlukları zamana göre doldurur, hareket başlangıcını bulur, 180° belirsiz açıyı süreklileştirir, 5 kare yumuşatma; düz mesafe başlangıçtan sona doğrultu üzerinde), `izMetni(analiz, tip)` → `hareketIziniOku` biçimi.
- Arayüz: `kaynak/video_olcum_ui.js` (`/*VIDEO_OLCUM*/` yer tutucusu, build3.py ekler) → `videoOlcumAc(p, kartaAktar)`. 5 adım: video → başlangıç/bitiş → ölçek → etikete dokun (en yakın, çevresi tek renk ve bölgede az bulunan tondaki piksele oturur; sonra lekenin ortalama tonuyla iyileştirir) → sonuç (özet, SVG grafik, simülasyonla karşılaştır, "Ayarları buna göre oturt" → `M.kalibrasyon['2B'/'3B']` + `K.olcum`, karşılaştırma kartına aktar, CSV).
- Tuzaklar: `video.currentTime` ile atlamada eski isteğin geç gelen `seeked` olayı yeni isteği erken bitiriyordu → her istek numaralı. Tarayıcı bazen kareyi boş (saydam) veriyor → `kareAl` boşsa yeniden dener, olmazsa kare atlanır. Kareye tam sınırdan değil ortasından gidilir. Grafik tuval değil SVG (başsız Chrome'da tuval sonradan siliniyordu). `dialog.append(null)` ekrana "null" yazar; `h()` null'ı atlar ama yerleşik `append` atlamaz.
- `autoCalibrate` artık `real.hiz_carpani` alır (sadece dönüş videosu oturtulurken önceki hız çarpanı korunur).
- Test: `hizli_test.js` 13. bölüm (yapay karelerde 80 cm / 40 cm/s / 90°, boşluk, perspektif). Tarayıcıda uçtan uca deneme yapay MP4 ile yapıldı (düz 89,8/90 cm, 40,1/40 cm/s; dönüş 90/90°).

## V4.12 sensör modelleri (`core_sim.js` → `Sensors`)

- **Işın** `Sensors.ray(..., {el})`: eğimli ışın (yükseklik z + t·tan(el)), zemine çarpabilir (`'zemin'`), dönen `n` çarpılan yüzeyin normali; robot kutuları 3B kesişimle (`rayOBB3`). 3B'de `rayCast3D(rb, x, y, z, a, maxD, el)` Rapier normalini döndürür, parça `Sensors.partAt` ile çarpma noktasından bulunur (renk → IR yansıtma). Eski tek ışınlı çağrılar (Sharp, ileri bakan TCS) eski dikey hoşgörüyle aynı çalışır.
- **HC-SR04**: 13 ışınlık ~15° koni (yön kazancı −6 dB @ 7,5°, `huzme_der`), düz duvara geliş açısı `yansima_aci` (varsayılan 42°) üstündeyse aynasal yansıma → yankı yok; bunun ötesinde yalnız pürüzden dağılan zayıf yankı (≈35 cm·cos(geliş), 60°'de ≲17 cm). Saha köşeleri köşe yansıtıcı. Yumurta ayrı, analitik: yan yüzü yankı verir, en çok ~0,9 m; sensör yüksekse ışın yakındaki yumurtanın üstünden geçer (z 6,5 cm'de 15 cm'deki yumurta görülmez, 50 cm'deki görülür). 2 cm–4 m. Yankı yoksa ECHO ~38 ms HIGH (pulseIn zaman aşımı → 0). Gerçek ölçümde (`ultrasonic(m, rb, s, true)`: pulseIn/NewPing) gürültü, menzil sınırında kaçan yankı ve **karışma** (son 40 ms'de başka bir HC-SR04 bu sensöre doğru ses gönderdiyse kısa okur; `m._usPing`). Ekran çizimi `olcum` vermez → RNG harcamaz. `gercek.sicaklik_c` verilirse ses hızı 331,3+0,606·T (verilmezse 343 m/s).
- **MZ80 / IR_ENGEL**: algılama mesafesi = menzil·√(ρ/0,9 · cos(geliş) · huzme kazancı) (alınan ışık ∝ ρ·cos/d²; menzil beyaz yüzeye dik ayarlanmış kabul). Yakın-IR yansıtma `irRho`: beyaz duvar 0,9, zemin 0,8 (köşeler 0,35), yumurta kırmızı 0,6 / yeşil 0,4 / mavi 0,3 / ceza 0,45 (silindir: ortalama cos π/4), robot parçası 0,05+0,85·parlaklık. Huzme ±`huzme_der` (4°) 5 ışın. Histerezis `histerezis` (%12) + eşik çevresinde ±%3 gürültü (`s._irOn`). `gercek.ortam_isik` (0–1) menzili %25'e kadar kısaltır. Robot kendini görmez.
- **TCS3200**: sinyal = 0,25 (sızıntı) + 0,75·ρ·yükseklik kazancı; kazanç 1,2 cm'ye kadar 1, sonra 1/(1+((h−1,2)/1,2)²) (`tcs_ref_cm`). Aşağı bakanda h = sensör yüksekliği (yumurta üstünde EGG_H düşülür), ileri bakanda ışın uzaklığı. `gercek.ortam_isik` sinyale ortam ışığı ekler (100 Hz titreşimli, yüzeye çok yakınken modül gölgeler). S0/S1 (%0/2/20/100) ve S2/S3 gerçekten etkili. Profil kalibrasyonu varsa o kullanılır (değişmedi). Varsayılan ortam ışığı 0 → 1,2 cm altında eski değerlerle aynı.
- **TCRT5000**: ışık lekesi (sensör yüksekliğinin %30'u yarıçap) merkez ağırlıklı 5 noktada okunur; renk sınırında karışım verir.
- Varsayımlar (ölçülmedi, robot gelince doğrula): IR yansıtma oranları, HC-SR04 yumurta menzili (0,9 m) ve aynasal eşik, MZ80 huzmesi ±4° ve %12 histerezis, TCS yükseklik eğrisi. Test: `hizli_test.js` 14. bölüm.

## V4.12 ortak lastik + motor çözücüsü (`core_sim.js` → `lastikCoz`, `tekerYukleri`)

- Her tekerin kendi mil hızı `rb._tek[key].w` var (key = 'L0', 'R1' …). Temasta kayma hızı vektörü s = (ileri hız − w·r, yanal hız); tek örtük PGS çözümü (8 tur) kaymayı sıfırlamaya çalışır. Gereken itki sürtünme dairesini (μs·N) aşarsa teker kayar: kuvvet **kayma hızının tam tersi yönünde** μk(|s|)·N (Stribeck, `LASTIK.vStribeck` 3 cm/s). Birikmiş itkinin yönünü kullanmak 4 tekerlide dönüşü yarıya düşürüyordu (hafif teker mili ileri kaymayı "ucuza" sıfırlıyor, bütçeyi yana harcıyordu).
- Motor örtük: w ← (J·w + dt·kd·w_hedef)/(J + dt·kd); J = yansıyan rotor ataleti. Redüktör sürtünmesi + yuvarlanma direnci mil üzerinde Coulomb tork.
- Sürücü: `DRIVERS[].d0 + rd·I` akıma bağlı düşüm (`rb.surucuDusum(side)`, akım `rb._Iyan`), `sonum`: 'hizli' (L298N/L293D EN-PWM, tek girişe PWM + diğeri LOW) → tork f(d)·k·(tam gerilim devri − w), f(d) = d − a(1−e^(−d/a))(1−d), a = `LASTIK.tauOran` (L/R ÷ PWM periyodu ≈ 0,15). 'yavas' (BTS7960, TB6612): klasik d·V. Sonuç: L298N'li robot düşük PWM'de zor kalkar, boşta daha hızlı gider.
- Yük: duruş dağılımı + süzülmüş ivmeden yük aktarımı (h = `comZ`); bir teker yükü 0'a inerse `rb.havada`.
- 3B: Rapier teker küresi **sürtünmesiz** (sadece taşır), yük 2B ile aynı modelden; Rapier'den yalnız teker–zemin teması (havalanma) okunur. Lastik itkileri şasiye temas noktasında `applyImpulseAtPoint`. Şasi z-ataleti `rb.inertia`'ya eşitlenir (düzlemsel vekil aynı ataleti kullanıyor). Rapier 0.12'nin bildirdiği temas itkisi toplamı ağırlığın ~yarısı çıkıyor ve 4 tekerli katı şasiyi çapraz tekerlere keyfi yüklüyor — bu yüzden yük için kullanılmadı.
- Sarı TT kitinde (4 TT + L298N) dönüş PWM'i 235'e çıkarıldı (170'te yerinde dönemiyor).
- Bilinen 2B↔3B farkı: `kirmizi_kizak` dönüşte 3B %17 daha az döner — süpürge plakası zeminden 2,5 mm yukarıda, 3B'de gövde eğilince sürtüyor (2B'de zemin teması yok). Gerçek geometri etkisi, hata sayılmadı. 3B duvar çarpması da artık sayılıyor (`stats.wallHits`). Türkçe yüzde ekleri için `yuzdeEk(n, 'nda')` (core_head.js).
- Test: `hizli_test.js` 15. bölüm; 2B↔3B: `test/karsilastir_2b3b.mjs`. Ajan tanımları: `.claude/agents/fizik-dogrulayici.md`, `arayuz-denetci.md`.
## V4.12 3B görüntü (view3d.js)

- Çizim çağrısı ~550 → ~65 (Antalya ↔ kırmızı4): statik robot parçaları ve kablolar malzeme türüne göre `mergeGeos()` ile tek geometride (köşe rengi), malzemeler `M()` önbelleğinden paylaşılır, yumurtalar tür başına `InstancedMesh`, teker lastik+diş / jant+kol tek geometri. Servo kolları (`servoPin`+`pivot`) ayrı mesh kalır (her kare döner). Yeni bir parça türü eklerken bu ayrıma uy.
- Işık/ortam: PMREM ile prosedürel salon (tavan panelleri, lacivert tribün, mercan şerit; CDN/RoomEnvironment yok), hemisphere + eğik güneş (PCFSoft 2048) + dolgu + arka ışık, ACES. Güneş tam tepede olursa üstten kamerada parlama renkleri soldurur; bu yüzden eğik.
- Düşük grafik: gölge haritası ve LED nokta ışığı kapalı, yerine robot/yumurta altında yumuşak leke gölge (alphaMap yeşil kanalı okur → doku siyah zemine gri tonlu çizilmeli, saydam değil).
- Kamera: kipler arası yumuşak geçiş (`cam.goal`, dokunma/tekerlek iptal eder), `fitDist()` sahayı en/boy oranına göre sığdırır (telefonda kesilmez), takip kare hızından bağımsız. İz: zemine yapışık solan şerit (`updateTrail`). `view3d.stats()` çizim sayısı/bellek verir.
