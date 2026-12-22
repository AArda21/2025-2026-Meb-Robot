// Hızlı test (sadece Node.js, 3B yok): önce `bash kaynak/build.sh`, sonra `node kaynak/test/hizli_test.js`
const path = require('path'), fs = require('fs');
const SIM = require(path.join(__dirname, '..', 'core3.js')); const { DEFAULT_PROFILES: P } = require(path.join(__dirname, '..', 'profiles.js'));
let hata = 0; const ok = (k, m) => { if (!k) { hata++; console.log('HATA:', m); } };
// 1) Hazır profiller derleniyor mu? (Antalya profili düzeltilmiş Mega kodunu kullanır)
for (const p of P) { const m = new SIM.Match({ profiles: { red: p } }); const e = m.compileAll(); console.log(`${p.ad}: ${e.length} derleme hatası`); ok(e.length === 0, p.ad + ' derlenmedi'); }
// 2) Arduino dil örnekleri çalışıyor mu?
for (const f of fs.readdirSync(path.join(__dirname, 'kod_ornekleri')).filter(f => f.endsWith('.ino'))) {
  const A = JSON.parse(JSON.stringify(P[2])); A.kartlar[0].kod = fs.readFileSync(path.join(__dirname, 'kod_ornekleri', f), 'utf8');
  const m = new SIM.Match({ profiles: { red: A } }); const e = m.compileAll(); ok(!e.length, f + ' derlenmedi: ' + JSON.stringify(e)); try { while (m.time < 0.5) m.step(m.dt); } catch (x) { ok(false, f + ' çalışırken: ' + x.message); }
  console.log(f, '→', m.robots[0].serial.length, 'satır seri çıktı'); }
// 3) Fizik: düz gitme ve dönme makul aralıkta mı?
for (const p of P) { const a = SIM.measureMotion(p, SIM.Match, { tip: 'duz', pwm: 200, sure: 1 }), b0 = SIM.measureMotion(p, SIM.Match, { tip: 'don', pwm: 170, sure: 1 });
  /* V4.12: zayıf 4 tekerliler L298N (hızlı sönüm) ile 170'te yerinde dönemeyebilir (gerçekte de öyle); o zaman 235 denenir */
  const b = b0.aci_der > 5 ? b0 : SIM.measureMotion(p, SIM.Match, { tip: 'don', pwm: 235, sure: 1 });
  console.log(`${p.ad}: 1 sn PWM200 → ${a.ileri_cm.toFixed(1)} cm, 1 sn dönüş PWM170 → ${b0.aci_der.toFixed(0)}°${b === b0 ? '' : ` (PWM235 → ${b.aci_der.toFixed(0)}°)`}`); ok(a.ileri_cm > 10 && a.ileri_cm < 150, 'düz gitme garip'); ok(b.aci_der > 5, 'dönmüyor'); }
// 4) Tam maç (2B) ve tekrarlanabilirlik
const run = () => { const m = new SIM.Match({ profiles: { red: P[0], blue: P[2] }, saha: { tohum: 42 } }); m.compileAll(); while (!m.isOver()) m.step(m.dt); return JSON.stringify(m.result().sc); };
const r1 = run(), r2 = run(); console.log('maç sonucu', r1); ok(r1 === r2, 'aynı tohumla iki maç farklı sonuç verdi');
// 5) Kontrol raporu
const k = SIM.staticChecks(P[1]); console.log('Kontrol (Antalya):', k.items.filter(i => i.level === 'err').length, 'hata,', k.items.filter(i => i.level === 'warn').length, 'uyarı');
// 6) Görsel hazne ayarları eski profili korur ve geçersiz hedefi reddeder.
const antalya = SIM.deepCopy(P[1]);
const H = SIM.hazneTaslagi(antalya.mekanik.hazne);
SIM.hazneDogrula(H, antalya);
const robot = p => new SIM.Robot(p, 'red', null);
const eskiHazne = robot(antalya).hazne;
antalya.mekanik.hazne = H;
ok(JSON.stringify(robot(antalya).hazne) === JSON.stringify(eskiHazne), 'görsel hazne eski profili değiştirdi');
const reddet = (fn, mesaj) => { try { fn(); ok(false, mesaj); } catch (e) { ok(e instanceof Error, mesaj); } };
H.kurallar[0].hedef = 'olmayan bölme';
reddet(() => SIM.hazneDogrula(H, antalya), 'geçersiz bölme hedefi kabul edildi');
H.var = false;
SIM.hazneDogrula(H, antalya);
ok(robot(antalya).hazne === null, 'kapalı hazne devre dışı kalmadı');

// 7) Ölçüm kodu doğru karta gider, zaman damgalı çıktıları okur ve hatalı kayıtları atlar.
const renk = SIM.sensorOlcumPlani(P[1], 3);
ok(renk.kart.id === 'nano' && renk.kod.includes('pulseIn(2, LOW, 30000)') &&
  renk.kod.includes('digitalWrite(3, HIGH)') && renk.kod.includes('digitalWrite(4, LOW)'), 'Nano renk ölçüm kodu yanlış');
const mega = SIM.sensorOlcumPlani(P[1], 2);
ok(mega.kart.id === 'mega' && mega.kod.includes('pulseIn(44, LOW, 30000)'), 'Mega renk ölçüm kodu yanlış');
const renkSatiri = (yuzey, v) => 'MEBOLCUM ' + renk.etiket + ' ' + yuzey + ' ' + v;
const log = [
  '17:04:02.150 -> ' + renkSatiri(1, '10 30 50 20'),
  renkSatiri(1, '12 32 52 22'),
  renkSatiri(1, '100 90 80 70'),
  renkSatiri(1, '0 31 51 21'),
  renkSatiri(2, '51 31 11 21'),
  renkSatiri(3, '51 11 31'),
  renkSatiri(9, '10 20 30 40'),
  'MEBOLCUM ' + mega.etiket + ' 3 10 20 30 40',
].join('\r\n');
const data = SIM.sensorOlcumleriniOku(log, renk);
ok(JSON.stringify(data) === JSON.stringify({ kirmizi: [12, 32, 52, 22], mavi: [51, 31, 11, 21] }),
  'renk ölçümünde yüzey, sıra veya medyan hatası');
ok(SIM.Sensors.calTCS({ kalibrasyon: data }, 'kırmızı')[0] === 12, 'ölçüm mevcut renk modeline aktarılmadı');
reddet(() => SIM.sensorOlcumleriniOku(log, { ...renk, etiket: 'baska' }), 'başka sensörün çıktısı kabul edildi');
const profil = SIM.deepCopy(P[1]);
profil.devre.sensorler[3].out = 'mega:44';
reddet(() => SIM.sensorOlcumPlani(profil, 3), 'farklı kartlardaki TCS3200 pinleri kabul edildi');
const zemin = SIM.sensorOlcumPlani(P[0], 3);
ok(zemin.kod.includes('analogRead(A0)'), 'zemin ölçüm kodu yanlış');
const zeminSatiri = (yuzey, v) => 'MEBOLCUM ' + zemin.etiket + ' ' + yuzey + ' ' + v;
const zdata = SIM.sensorOlcumleriniOku([zeminSatiri(1, 0), zeminSatiri(1, 10), zeminSatiri(1, 1024),
  zeminSatiri(4, 1023), zeminSatiri(5, 12)].join('\n'), zemin);
ok(zdata.kirmizi === 5 && zdata.beyaz === 1023 && !('bos' in zdata), 'zemin ölçümü aralık veya medyan hatası');
// 8) Yarış süresi, doğru bırakıcı ve video örneklerinin zaman karşılaştırması.
const rules26 = new SIM.Match({ kural: '2026', profiles: { red: P[0], blue: P[2] }, saha: { ozel: [] } });
rules26.banked.red = Array.from({ length: 10 }, () => ({ kind: 'red', by: 'red' }));
ok(!rules26.isOver(), '2026 maçı on yumurtada erken bitti');
rules26.time = 120;
ok(rules26.isOver(), '2026 maçı 120 saniyede bitmedi');
rules26.banked.red = [{ kind: 'red', by: 'blue' }];
rules26.banked.blue = [{ kind: 'blue', by: 'blue' }];
ok(rules26.result().winner === 'blue', 'rakibin bıraktığı yumurta yeterlilik koşulunu sağladı');
rules26.banked.red.push({ kind: 'red', by: 'red' });
rules26.banked.blue.push({ kind: 'blue', by: 'red' });
rules26.firstDrop = { by: 'blue', zone: 'red' };
ok(rules26.result().winner === 'blue', 'eşitlikte bırakıcı yerine köşe sahibi kazandı');
rules26.eggs = [{ x: 0.1, y: 0.1, vx: 0.1, vy: 0, kind: 'red', toucher: 'red' }];
ok(rules26.score().red === 2, 'hareketli yumurta puanlandı');

const aero = SIM.airImpulse({ mass: 1, dragArea: 0.03 }, 0.5, 0, 1);
ok(Math.abs(aero.x + 0.0045) < 1e-10 && aero.y === 0, 'karesel hava sürüklemesi yanlış');
const iz = SIM.hareketIziniOku('0;0\r\n1,25;20\r\n2;100');
const fark = SIM.hareketIziniKarsilastir(P[0], SIM.Match, 'duz', 200, iz);
ok(fark.sonuclar[0].sim === 0 && fark.sonuclar[1].sim > 20 && fark.rmse > 0, 'ara zaman örnekleri karşılaştırılmadı');
ok(Math.abs(fark.gercekYari - 1.53125) < 1e-9, 'yarı mesafe zamanı doğrusal süre varsayımıyla hesaplandı');
reddet(() => SIM.hareketIziniOku('0;0\n1;20\n1;30'), 'tekrarlanan video zamanları kabul edildi');

// 9) Gerçek video izinde hatanın yönü, son fark ve en yüksek sapma ayrı raporlanır.
const sapma = SIM.hareketIziniKarsilastir(P[0], SIM.Match, 'duz', 200, iz);
const hatalar = sapma.sonuclar.map(s => s.sim - s.gercek);
ok(Math.abs(sapma.ortalamaFark - hatalar.reduce((a,b)=>a+b,0)/hatalar.length) < 1e-10,
  'ortalama farkın işareti ya da değeri yanlış');
ok(Math.abs(sapma.enBuyukFark - Math.max(...hatalar.map(Math.abs))) < 1e-10, 'en büyük sapma yanlış');
ok(sapma.sonFark === hatalar.at(-1) && Math.abs(sapma.sonYuzdeFark - sapma.sonFark) < 1e-9,
  'son ölçüm farkı veya yüzdesi yanlış');
const sifirIz = [{ sure: 0, deger: 0 }, { sure: 0.25, deger: 0 }, { sure: 0.5, deger: 0 }];
ok(SIM.hareketIziniKarsilastir(P[0], SIM.Match, 'duz', 200, sifirIz).sonYuzdeFark === null,
  'gerçek son ölçüm sıfırken sıfıra bölündü');
// TCS3200 pulseIn: zaman aşımından uzun sinyali 0 say ve sanal zamanı yalnız timeout kadar ilerlet.
const tcsOrjinal = SIM.Sensors.tcsPeriod;
try {
  const sen = { type: 'TCS3200', out: 42 };
  const rt = { t: 0 };
  SIM.Sensors.tcsPeriod = () => 40000;
  const gec = SIM.Sensors.pulseIn({}, { sensors: [sen] }, rt, 42, 0, 30000);
  ok(Math.abs(gec.next().value - 0.03) < 1e-12 && gec.next().value === 0, 'TCS zaman aşımı yanlış');
  SIM.Sensors.tcsPeriod = () => 120;
  const normal = SIM.Sensors.pulseIn({}, { sensors: [sen] }, rt, 42, 0, 30000);
  ok(Math.abs(normal.next().value - 0.00024) < 1e-12 && normal.next().value === 120, 'TCS geçerli darbe yanlış');
} finally { SIM.Sensors.tcsPeriod = tcsOrjinal; }
// 10) Kalibre edilmiş TCRT5000'de sensör yükselince optik sinyal düşmeli.
const zeminModel = { eggs: [], zoneOf: () => null };
const yakinRobot = { sensorWorld: () => ({ x: 0, y: 0, z: 0.02 }) };
const uzakRobot = { sensorWorld: () => ({ x: 0, y: 0, z: 0.08 }) };
const kalibreTcrt = { kalibrasyon: { beyaz: 200 } };
const yakinDeger = SIM.Sensors.tcrt(zeminModel, yakinRobot, kalibreTcrt);
const uzakDeger = SIM.Sensors.tcrt(zeminModel, uzakRobot, kalibreTcrt);
ok(yakinDeger >= 190 && yakinDeger <= 210 && uzakDeger >= 990,
  'kalibre edilmiş TCRT5000 sensör yüksekliğinden etkilenmedi');
// 11) Gerçekçilik kontrolü eksik ölçümler için ölçüm adımları verir, sahte doğruluk yüzdesi üretmez.
const eksikProfil = SIM.deepCopy(P[1]);
eksikProfil.mekanik = eksikProfil.mekanik || {};
eksikProfil.mekanik.kalibrasyon = {};
const hazirlik = SIM.gerceklikKontrolu(eksikProfil);
ok(hazirlik.eksik > 0 && hazirlik.maddeler.some(m => m.ad === 'Gerçek düz sürüş testi' && !m.varMi),
  'eksik gerçek sürüş ölçümleri kullanıcıya gösterilmedi');
eksikProfil.mekanik.kalibrasyon.olcum = { duz_cm: 35, duz_pwm: 200, duz_sure: 1, don_der: 90, don_pwm: 170, don_sure: 1 };
eksikProfil.mekanik.kalibrasyon['2B'] = { hiz_carpani: 1, donus_direnci: 0 };
const olculuHazirlik = SIM.gerceklikKontrolu(eksikProfil);
ok(olculuHazirlik.eksik < hazirlik.eksik && !olculuHazirlik.maddeler.some(m => m.ad === 'Gerçek dönüş testi' && !m.varMi),
  'gerçek ölçümlerin tamamlanması kontrolü güncellemedi');

// Video sahası: varsayılan Yum Yum'da gereksiz uzun kepçe/kollar bulunmaz.
const yumParcalar = P[0].mekanik.parcalar;
ok(P[0].mekanik.video_on_rev === 1 && !yumParcalar.some(p => ['Kepçe arka', 'Sol kol', 'Sağ kol', 'Kapak'].includes(p.ad)),
  'Yum Yum varsayılan profilinde eski kepçe düzeni kalmış');
ok(yumParcalar.some(p => p.ad === 'Ön şasi kenarı') &&
   P[0].devre.sensorler.some(s => s.ad === 'Ön renk sensörü (temsili)'),
  'Video uyumlu sade robot ön şasisi veya sensörü eksik');
// Skor 2B ve 3B arayüzünde aynı Match.score üzerinden alınmalı.
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'www', 'index.html'), 'utf8');
ok(html.includes('id="arenaScore"') && html.includes('id="arenaRed"') &&
   html.includes('id="arenaBlue"') && html.includes('id="arenaTime"') &&
   html.includes("const sc = snap?.sc || match.score()"),
  'Saha sağ üstündeki canlı skor veya maç tekrarı skor bağlantısı eksik');

// Videodan çıkarılmış ayrı 4-teker temsili profil: özgün Yum Yum ve Antalya'nın ayarları korunmalı.
const videoRobot = P.find(p => p.id === 'video2026');
ok(!!videoRobot && videoRobot.mekanik.tekerlek.adet === 4 && videoRobot.mekanik.sarhos_teker == null,
  'videodaki açık şasili dört teker robot profili yok');
ok(videoRobot.mekanik.parcalar.some(p => p.ad === 'Ön üst travers') &&
   !videoRobot.mekanik.parcalar.some(p => /Kepçe|Sol kol|Sağ kol/.test(p.ad)),
  'video robotunda gereksiz kepçe/kol var');
ok(videoRobot.kartlar[0].kod === P.find(p => p.id === 'rakip').kartlar[0].kod &&
   videoRobot.devre.servolar.length === 0, 'video robotunda kapak servosu ya da eski servo kodu var');
const onParca = videoRobot.mekanik.parcalar.find(p => p.ad === 'Ön üst travers');
ok(!!onParca && onParca.z0 > SIM.RULES.EGG_H * 100 &&
   !videoRobot.mekanik.parcalar.some(p => p.x >= 9 && p.y === 0 && p.z0 < 2.2 && p.kati !== false),
   'yumurta geçişi ön tarafta katı parçayla kapalı');
// 8) Ayrıntılı 3B model (Antalya): görsel parçalar fiziğe girmez, ölçüler kurala uyar, oyun kodu robotu yürütür
{ const A = P.find(p => p.id === 'eski2025'); const rb = new SIM.Robot(A, 'red', null);
  ok(rb.visualParts.length > 100 && rb.cables.length > 30, 'ayrıntılı model yüklenmedi');
  ok(rb.parts.every(p => !p.gorsel), 'görsel parça fizik listesine karıştı');
  const env = rb.envelope(); const en = (env.maxY - env.minY) * 100, boy = (env.maxX - env.minX) * 100; const yuk = Math.max(...rb.parts.concat(rb.visualParts).map(p => p.z1)) * 100;
  console.log(`Antalya ölçüleri: ${boy.toFixed(1)} × ${en.toFixed(1)} × ${yuk.toFixed(1)} cm, ${rb.visualParts.length} görsel parça, ${rb.cables.length} kablo`);
  ok(boy <= 30 && en <= 30 && yuk <= 30, 'Antalya robotu 30×30×30 sınırını aşıyor');
  const m = new SIM.Match({ profiles: { red: A, blue: P.find(p => p.id === 'rakip') }, saha: { tohum: 1 } }); m.compileAll(); const s0 = { ...m.robots[0].state }; let yol = 0, px = s0.x, py = s0.y;
  while (m.time < 20) { m.step(m.dt); const s = m.robots[0].state; yol += Math.hypot(s.x - px, s.y - py); px = s.x; py = s.y; }
  console.log(`Antalya 20 sn'de ${(yol * 100).toFixed(0)} cm yol aldı`); ok(yol > 2, 'Antalya oyun kodu robotu yürütmüyor'); }
// 9) Videodan çıkarılan rakipler: kontrol raporunda hata yok, maçta hareket ediyor
for (const id of ['kirmizi4', 'yesil_buldozer', 'mavi_huni', 'siyah_kutu', 'ahsap_kutu', 'sari_tt_kit', 'turkuaz_alcak', 'kirmizi_kizak']) {
  const p = P.find(x => x.id === id); ok(!!p, id + ' profili yok'); if (!p) continue;
  const e = SIM.staticChecks(p).items.filter(i => i.level === 'err'); ok(!e.length, p.ad + ' kontrol hatası: ' + e.map(i => i.txt || i.msg).join('; '));
  const m = new SIM.Match({ profiles: { red: p }, saha: { tohum: 5 } }); m.compileAll(); let yol = 0, px = m.robots[0].state.x, py = m.robots[0].state.y;
  while (m.time < 15) { m.step(m.dt); const st = m.robots[0].state; yol += Math.hypot(st.x - px, st.y - py); px = st.x; py = st.y; }
  ok(yol > 1, p.ad + ' 15 sn içinde 1 m bile yol almadı'); }
// 10) Arduino dili: referans/işaretçi, class, sprintf, kartlar arası UART (yol haritası 0.1)
{ const calis = (kod, sure = 0.5, nano = null, bag = []) => { const A = JSON.parse(JSON.stringify(nano ? P.find(p => p.id === 'eski2025') : P[0])); A.kartlar[0].kod = kod; if (nano) { A.kartlar[1].kod = nano; A.kart_baglantilari = bag; }
    const m = new SIM.Match({ profiles: { red: A } }); const e = m.compileAll(); if (e.length) return 'DERLENMEDİ ' + JSON.stringify(e).slice(0, 200); while (m.time < sure) m.step(m.dt); return m.robots[0].serial.filter(x => !nano || x.b === 'nano').map(x => x.txt).join(' | '); };
  const bek = (ad, got, want) => { ok(got === want, `dil: ${ad} → "${got}" (beklenen "${want}")`); };
  bek('referans/işaretçi', calis('void takas(int &a,int &b){int t=a;a=b;b=t;} void art(int *p){(*p)++;} int a=5,b=9; void setup(){Serial.begin(9600); takas(a,b); art(&b); Serial.println(a*100+b);} void loop(){}'), '906');
  bek('class', calis('class S{ int n; public: S(int x):n(x){} void art(){n++;} int d(){return n;} }; S s(4); void setup(){Serial.begin(9600); s.art(); Serial.println(s.d());} void loop(){}'), '5');
  bek('sprintf', calis('char b[24]; void setup(){Serial.begin(9600); sprintf(b,"%03d-%s",7,"ok"); Serial.println(b);} void loop(){}'), '007-ok');
  bek('UART Mega→Nano', calis('void setup(){Serial1.begin(9600);} void loop(){Serial1.println(42); delay(300);}', 0.5, 'void setup(){Serial.begin(9600);} void loop(){ if(Serial.available()){ int x=Serial.parseInt(); Serial.println(x+1);} }', [['mega:18', 'nano:0']]).split(' | ')[0], '43'); }
// 11) Kod sağlığı: test modunda kalmış kod yakalanıyor (yol haritası 0.2)
{ const T2 = JSON.parse(JSON.stringify(P.find(p => p.id === 'eski2025'))); T2.kartlar[0].kod = fs.readFileSync(path.join(__dirname, '..', 'ornek_kodlar', 'antalya_mega_duzeltilmis.ino'), 'utf8');
  const it = SIM.staticChecks(T2).items; ok(it.some(i => /yorum satırına alınmış/.test(i.txt)), 'test modundaki kod uyarısı çıkmadı');
  ok(!SIM.staticChecks(P.find(p => p.id === 'eski2025')).items.some(i => /yorum satırına alınmış/.test(i.txt)), 'oyun modu kodunda yanlış alarm'); }
// 12) Tek yönlü kapakçık: içeri alınan yumurta robot geri gidince dışarıda kalmamalı (yol haritası 0.4.1)
{ const A = JSON.parse(JSON.stringify(P.find(p => p.id === 'eski2025'))); A.mekanik.hazne.var = false; A.kartlar[1].kod = 'void setup(){} void loop(){}';
  A.kartlar[0].kod = 'void setup(){ pinMode(7,OUTPUT); pinMode(2,OUTPUT); digitalWrite(7,HIGH); digitalWrite(2,HIGH); analogWrite(6,110); analogWrite(3,110); delay(1500); analogWrite(6,0); analogWrite(3,0); delay(300); analogWrite(5,110); analogWrite(4,110); delay(1500); analogWrite(5,0); analogWrite(4,0); } void loop(){}';
  const s0 = new SIM.Match({ profiles: { red: A } }).robots[0].state; const m = new SIM.Match({ profiles: { red: A }, saha: { ozel: [{ kind: 'red', x: s0.x + Math.cos(s0.th) * 0.26, y: s0.y + Math.sin(s0.th) * 0.26 }] } }); m.compileAll();
  while (m.time < 3.6) m.step(m.dt); const e = m.eggs[0], s = m.robots[0].state; const lx = (e.x - s.x) * Math.cos(s.th) + (e.y - s.y) * Math.sin(s.th);
  console.log(`Tek yönlü kapakçık: geri gidişten sonra yumurta robota göre x = ${(lx * 100).toFixed(1)} cm`); ok(lx < 0.12, 'tek yönlü kapakçık yumurtayı tutmadı'); }
// 13) Videodan ölçüm (yol haritası 1.1): yapay karelerde bilinen hareket geri bulunmalı; perspektif düzeltmesi; boşluk doldurma
{ const W = 320, H = 180, K = 2; const kare = (x, y, a) => { const d = new Uint8ClampedArray(W * H * 4); const c = Math.cos(a), sn = Math.sin(a);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) { const i = (py * W + px) * 4; const wx = (px + 0.37) / K - x, wy = -(py + 0.41) / K - y, lx = wx * c + wy * sn, ly = -wx * sn + wy * c;
      const serit = Math.abs(lx) < 6 && Math.abs(ly) < 1.5, govde = Math.abs(lx) < 14 && Math.abs(ly) < 14; d[i] = serit ? 235 : govde ? 235 : 200; d[i + 1] = serit ? 40 : govde ? 200 : 200; d[i + 2] = serit ? 150 : govde ? 40 : 195; d[i + 3] = 255; } return d; };
  const olc = SIM.olcekKur({ tip: 'iki', a: [0, 0], b: [100, 0], cm: 50 }); const hedef = SIM.rgb2hsv(235, 40, 150);
  const iz = (yol, n) => { const ham = []; for (let k = 0; k <= n; k++) { const t = k / 30, [x, y, a] = yol(t); const L = SIM.renkLekesi(kare(x, y, a), W, H, hedef, 20, null); if (L.n < 6) { ham.push(null); continue; }
    const [cx, cy] = olc(L.x, L.y), q1 = olc(L.x - Math.cos(L.aci) * 8, L.y - Math.sin(L.aci) * 8), q2 = olc(L.x + Math.cos(L.aci) * 8, L.y + Math.sin(L.aci) * 8); ham.push({ t, x: cx, y: cy, a: L.uzama > 1.6 ? Math.atan2(q2[1] - q1[1], q2[0] - q1[0]) * 180 / Math.PI : null }); } return ham; };
  const duz = iz((t) => { const tt = Math.max(0, t - 0.3); return [25 + Math.min(tt < 0.3 ? 66.7 * tt * tt : 6 + 40 * (tt - 0.3), 80), -45, 0]; }, 75);
  const A = SIM.iziAnalizEt(duz); console.log(`Video ölçümü: düz ${A.mesafe.toFixed(1)} cm (gerçek 80), en hız ${A.enHiz.toFixed(1)} cm/s (gerçek 40)`);
  ok(Math.abs(A.mesafe - 80) < 1.5 && Math.abs(A.enHiz - 40) < 2.5 && Math.abs(A.yanalKayma) < 1, 'video ölçümü düz gidişi yanlış ölçtü');
  const bos = duz.map((q, i) => i >= 40 && i < 44 ? null : q); const B = SIM.iziAnalizEt(bos); ok(Math.abs(B.enHiz - 40) < 2.5 && B.kayip === 4, 'kayıp kareler hızı bozdu');
  const don = iz((t) => [80, -45, Math.max(0, Math.min(Math.PI / 2, (t - 0.3) * 2.5))], 45); const D = SIM.iziAnalizEt(don); console.log(`Video ölçümü: dönüş ${D.toplamAci.toFixed(1)}° (gerçek 90, sola +), tür ${D.tip}`);
  ok(Math.abs(D.toplamAci - 90) < 3 && D.tip === 'don', 'video ölçümü dönüşü yanlış ölçtü');
  const metin = SIM.izMetni(A, 'duz'); const okunan = SIM.hareketIziniOku(metin); ok(okunan.length >= 3 && okunan[0].sure === 0 && Math.abs(okunan.at(-1).deger - 80) < 2, 'video ölçümü karşılaştırma metni okunamadı');
  /* perspektif: yamuk görünen 50x50 cm kare → köşeler doğru cm'ye gitmeli; uzak kenar küçük göründüğü için resmin ortası yakın tarafa düşer (y = 18,75) */
  const f = SIM.olcekKur({ tip: 'dort', noktalar: [[100, 50], [220, 50], [260, 170], [60, 170]], en_cm: 50, boy_cm: 50 }); const m = f(160, 110), k1 = f(260, 170);
  ok(Math.abs(k1[0] - 50) < 1e-6 && Math.abs(k1[1]) < 1e-6 && Math.abs(m[0] - 25) < 0.01 && Math.abs(m[1] - 18.75) < 0.01, 'perspektif düzeltmesi yanlış'); }
// 15) V4.12 ortak lastik modeli: sürtünme dairesi, patinaj, yük aktarımı, sürücü sönüm modu
{ const PA = P.find(q => q.id === "eski2025"), P0 = PA; const m = new SIM.Match({ profiles: { red: JSON.parse(JSON.stringify(PA)) }, saha: { tohum: 1, ozel: [] }, startPoses: { red: { x: 1.25, y: 1.25, th: 0 } }, kural: '2025', gercek: { motor_farki: 0, pil: 100, kusur: false } });
  const rb = m.robots[0]; rb.runPrograms = () => { }; let u = { L: 255, R: 255 }; rb.sideVoltage = (sd) => ({ V: Math.sign(u[sd]) * Math.abs(u[sd]) / 255 * rb.driver.vBat, mode: 'drive', duty: Math.abs(u[sd]) / 255, sonum: 'yavas' });
  let fmax = 0, kaydi = false; for (let i = 0; i < 400; i++) { m.step(m.dt); for (const k in rb._tek) { const t = rb._tek[k]; fmax = Math.max(fmax, Math.hypot(t.F, t.Fl) / Math.max(1e-6, t.N)); if (t.kayma > 0.03) kaydi = true; } }
  console.log(`Lastik: tam gazda en büyük F/N = ${fmax.toFixed(2)} (μs = ${rb.muS}), patinaj: ${kaydi ? 'var' : 'yok'}, arka/ön yük: ${(rb._tek.L1.N / rb._tek.L0.N).toFixed(2)}`);
  ok(fmax <= rb.muS * 1.001, 'lastik kuvveti sürtünme dairesini aştı'); ok(rb._tek.L1.N > rb._tek.L0.N || rb._aF < 0.05, 'ileri ivmede arka tekere yük binmedi');
  const Y = SIM.tekerYukleri(rb, 0, 30); ok(Y.havada, 'çok büyük yanal ivmede teker havalanması algılanmadı');
  /* aynı PWM'de L298N (hızlı sönüm) BTS7960'a (yavaş sönüm) göre kalkışta daha az tork verir ama boşta tam gerilim hızına doğru çıkar */
  const kalkis = (sonum, adim) => { const mm = new SIM.Match({ profiles: { red: JSON.parse(JSON.stringify(PA)) }, saha: { tohum: 1, ozel: [] }, startPoses: { red: { x: 1.25, y: 1.25, th: 0 } }, kural: '2025', gercek: { motor_farki: 0, pil: 100, kusur: false } });
    const r = mm.robots[0]; r.runPrograms = () => { }; r.sideVoltage = () => ({ V: 0.35 * r.driver.vBat, mode: 'drive', duty: 0.35, sonum }); for (let i = 0; i < adim; i++) mm.step(mm.dt); return Math.hypot(r.state.x - 1.25, r.state.y - 1.25) * 100; };
  const hz = kalkis('hizli', 40), yv = kalkis('yavas', 40), hz2 = kalkis('hizli', 1000), yv2 = kalkis('yavas', 1000); console.log(`PWM %35: 40 ms'de yavaş/hızlı sönüm ${yv.toFixed(2)}/${hz.toFixed(2)} cm, 1 sn'de ${yv2.toFixed(1)}/${hz2.toFixed(1)} cm`); ok(hz < yv && hz2 > yv2, 'sürücü sönüm modu beklenen kalkış/son hız farkını vermedi'); }
// 14) Sensör fiziği (V4.12): HC-SR04 konisi/geliş açısı/yükseklik, MZ80 yansıtma ve histerezis, TCS3200 renk/uzaklık/S0-S3, karışma
{ const S = SIM.Sensors, F = SIM.RULES.FIELD, D = Math.PI / 180;
  const sahne = (eggs = [], robots = [], opts = {}) => ({ eggs, robots, time: 0, zoneOf: () => null, opts });
  const rob = (x, y, a, z, duty = {}) => ({ sensorWorld: () => ({ x, y, a, z }), duty: (k) => duty[k] || 0 });
  const kutu = (x, y, renk, th = 0, hx = 0.1, hy = 0.1) => ({ state: { x, y }, radius: 0.3, cachedParts: () => [{ p: { hx, hy, z0: 0, z1: 0.1, color: renk }, wx: x, wy: y, c: Math.cos(th), s: Math.sin(th) }] });
  const us = { type: 'HC-SR04' }; const usDuvar = (deg) => S.ultrasonic(sahne(), rob(1.25, F - 0.3, Math.PI / 2 - deg * D, 0.06), us);
  const d0 = usDuvar(0), d30 = usDuvar(30), d60 = usDuvar(60);
  ok(d0 != null && Math.abs(d0 - 0.30) < 0.003, 'HC-SR04 duvara dik 30 cm: ' + d0);
  ok(d30 != null && d30 > 0.29 && d30 < 0.36, 'HC-SR04 duvara 30° (yankı dönmeli): ' + d30);
  ok(d60 == null, 'HC-SR04 duvara 60° yankı vermemeli (aynasal yansıma): ' + d60);
  ok(S.ultrasonic(sahne(), rob(F - 0.3, F - 0.3, Math.PI / 4, 0.06), us) != null, 'HC-SR04 saha köşesi (köşe yansıtıcı) yankı vermeli');
  const yum = (x) => [{ x, y: 1, kind: 'red' }];
  ok(Math.abs(S.ultrasonic(sahne(yum(1.15)), rob(1, 1, 0, 0.01), us) - 0.13) < 0.003, 'HC-SR04 alçakta önündeki yumurtayı görmeli');
  ok(S.ultrasonic(sahne(yum(1.15)), rob(1, 1, 0, 0.065), us) > 1, 'HC-SR04 6,5 cm yüksekte 15 cm önündeki yumurtanın üstünden geçmeli');
  const uzak = S.ultrasonic(sahne(yum(1.5)), rob(1, 1, 0, 0.065), us); ok(uzak != null && Math.abs(uzak - 0.48) < 0.01, 'HC-SR04 50 cm ötedeki yumurtayı huzmenin alt kenarıyla görmeli: ' + uzak);
  ok(S.ultrasonic(sahne([], [kutu(1.4, 1, '#222222')]), rob(1, 1, 0, 0.05), us) - 0.3 < 0.003, 'HC-SR04 robotu görmeli');
  /* karışma: karşıdaki sensör 1 ms önce bize doğru ses gönderdi → kendi yankımızdan önce gelir, kısa okunur */
  const mk = sahne(); mk.time = 0.010; mk._usPing = [{ s: {}, x: 1.6, y: 1, a: Math.PI, t: 0.009 }];
  const kar = S.ultrasonic(mk, rob(1, 1, 0, 0.06), us, true); ok(kar != null && kar < 0.5, 'HC-SR04 karşıdaki sensörün sesi karışmadı: ' + kar);
  const irMax = (mk, z = 0.02, R = 0.2) => { let b = 0; for (let d = 0.005; d < 0.35; d += 0.0025) { const m = mk(d); if (S._ir(m, m._r || rob(1, 1, 0, z), { range: R })) b = d; } return b; };
  const beyaz = irMax(d => sahne([], [kutu(1 + d + 0.1, 1, '#ffffff')])), siyah = irMax(d => sahne([], [kutu(1 + d + 0.1, 1, '#151515')]));
  const duvar = irMax(d => Object.assign(sahne(), { _r: rob(F - d, 1, 0, 0.03) })), egik = irMax(d => sahne([], [kutu(1 + d + 0.005 / Math.cos(60 * D), 1, '#ffffff', 60 * D, 0.005, 0.25)]));
  const kirmizi = irMax(d => sahne(yum(1 + d + 0.02)), 0.01), mavi = irMax(d => sahne([{ x: 1, y: 1, kind: 'blue' }].map(e => (e.x = 1 + d + 0.02, e))), 0.01);
  console.log(`Sensör: HC-SR04 duvar 0°/30°/60° → ${(d0 * 100).toFixed(1)} / ${(d30 * 100).toFixed(1)} / ${d60 == null ? 'yankı yok' : (d60 * 100).toFixed(1)} cm; MZ80 (20 cm) beyaz duvar ${(duvar * 100).toFixed(1)}, beyaz kutu ${(beyaz * 100).toFixed(1)}, 60° eğik ${(egik * 100).toFixed(1)}, siyah ${(siyah * 100).toFixed(1)}, kırmızı yumurta ${(kirmizi * 100).toFixed(1)}, mavi ${(mavi * 100).toFixed(1)} cm`);
  ok(Math.abs(duvar - 0.2) < 0.012 && Math.abs(beyaz - 0.2) < 0.012, 'MZ80 beyaz yüzeyde ayarlanan menzili görmeli');
  ok(siyah < beyaz * 0.5, 'MZ80 siyah yüzeyde menzil beyazdan belirgin kısa olmalı'); ok(egik < beyaz * 0.9 && egik > beyaz * 0.6, 'MZ80 eğik yüzeyde menzil kısalmalı');
  ok(kirmizi > mavi && kirmizi < beyaz, 'MZ80 yumurta renk sırası yanlış');
  { const s = { range: 0.2 }, m = sahne([], [kutu(1.29, 1, '#ffffff')]); const at = (x) => { m.robots[0] = kutu(x, 1, '#ffffff'); return S._ir(m, rob(1, 1, 0, 0.02), s); };
    const a1 = at(1.29), a2 = at(1.315), a3 = at(1.36); ok(a1 && a2 && !a3, `MZ80 histerezis: ${a1} ${a2} ${a3} (algıladıktan sonra eşiğin biraz ötesinde de tutmalı)`); }
  /* TCS3200 */
  const tcs = { s0: 1, s1: 2, s2: 3, s3: 4, out: 5, bakis: 'ileri', range: 0.025 }; const oku = (m, duty, z = 0.01) => S.tcsPeriod(m, rob(1, 1, 0, z, duty), tcs);
  const kanal = (m) => ({ R: oku(m, { 1: 1 }), B: oku(m, { 1: 1, 4: 1 }), G: oku(m, { 1: 1, 3: 1, 4: 1 }), C: oku(m, { 1: 1, 3: 1 }) });
  const kr = kanal(sahne(yum(1.025))), mv = kanal(sahne([{ x: 1.025, y: 1, kind: 'blue' }])), ys = kanal(sahne([{ x: 1.025, y: 1, kind: 'green' }]));
  ok(kr.R < kr.G && kr.R < kr.B, 'TCS3200 kırmızı yumurtada kırmızı periyodu en kısa olmalı'); ok(mv.B < mv.R && mv.B < mv.G, 'TCS3200 mavi yumurtada mavi en kısa olmalı'); ok(ys.G < ys.R && ys.G < ys.B, 'TCS3200 yeşilde yeşil en kısa olmalı');
  const yakin = oku(sahne(yum(1.025)), { 1: 1 }), uzakR = oku(sahne(yum(1.04)), { 1: 1 }); ok(uzakR > yakin * 1.15, `TCS3200 yüzey uzaklaşınca sinyal düşmeli (periyot uzamalı): ${yakin.toFixed(0)} → ${uzakR.toFixed(0)} µs`);
  const p20 = oku(sahne(yum(1.025)), { 1: 1 }), p100 = oku(sahne(yum(1.025)), { 1: 1, 2: 1 }), p2 = oku(sahne(yum(1.025)), { 2: 1 });
  ok(p100 < p20 / 4 && p2 > p20 * 8 && oku(sahne(yum(1.025)), {}) == null, `TCS3200 S0/S1 ölçekleme etkisiz: %2 ${p2 | 0}, %20 ${p20 | 0}, %100 ${p100 | 0} µs`);
  const tA = { s2: 3, s3: 4, out: 5, bakis: 'asagi', olcek: 20 }; const zA = (z, opts) => S.tcsPeriod(Object.assign(sahne(), { opts }), rob(1, 1, 0, z), tA);
  ok(zA(0.035) > zA(0.012) * 1.5, 'TCS3200 aşağı bakan sensör yükselince sinyal düşmeli');
  ok(zA(0.012, { gercek: { ortam_isik: 1 } }) < zA(0.012) * 0.97, 'TCS3200 ortam ışığı sinyali artırmalı');
  const kal = Object.assign({}, tcs, { kalibrasyon: { kirmizi: [30, 90, 80, 20] } }); ok(Math.abs(S.tcsPeriod(sahne(yum(1.04)), rob(1, 1, 0, 0.01, { 1: 1 }), kal) - 30) < 1, 'TCS3200 kalibrasyon değeri öncelikli olmalı');
  console.log(`Sensör: TCS3200 kırmızı yumurta R/G/B = ${kr.R.toFixed(0)}/${kr.G.toFixed(0)}/${kr.B.toFixed(0)} µs, 2 cm uzakta R ${uzakR.toFixed(0)} µs; S0/S1 %2/%20/%100 → ${p2.toFixed(0)}/${p20.toFixed(0)}/${p100.toFixed(0)} µs`);
  /* TCRT5000 renk sınırında karışım okur */
  const zm = { eggs: [], zoneOf: (x) => x < 1 ? 'red' : null }; const t = (x) => S.tcrt(zm, rob(x, 1, 0, 0.01), {});
  const tb = t(1.01), ts = t(1.0), tk = t(0.99); ok(tk > ts && ts > tb, `TCRT5000 sınırda karışım yok: ${tk} ${ts} ${tb}`);
}
console.log(hata ? `\n${hata} TEST BAŞARISIZ` : '\nTÜM TESTLER GEÇTİ'); process.exit(hata ? 1 : 0);
