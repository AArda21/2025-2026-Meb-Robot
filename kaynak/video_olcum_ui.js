/* =====================================================================================
   VİDEODAN OTOMATİK ÖLÇÜM (yol haritası 1.1) — arayüz
   Akış: video seç → başlangıç/bitiş → ölçek (2 nokta ya da 4 köşe) → etikete dokun → izle → grafik + simülasyonla karşılaştır + ayarları oturt
   Hesaplar core'daki SIM.renkLekesi / olcekKur / iziAnalizEt / izMetni ile yapılır (test edilebilir).
   ===================================================================================== */
function videoOlcumAc(p, kartaAktar) {
  const M = p.mekanik = p.mekanik || {};
  const dialog = h('dialog', { class: 'robot-sihirbaz video-olcum', 'aria-labelledby': 'vidBaslik' }); document.body.append(dialog);
  dialog.onclose = () => { if (url) URL.revokeObjectURL(url); dialog.remove(); };
  const video = h('video', { muted: true, playsinline: true, preload: 'auto' }); video.muted = true;
  const cv = h('canvas', { class: 'video-tuval', role: 'img', 'aria-label': 'Video karesi' }); const g = cv.getContext('2d', { willReadFrequently: true });
  const iz = h('div', { class: 'video-grafik', role: 'img', 'aria-label': 'Ölçülen hareket grafiği' });
  let url = null, sonKare = null, bas = 0, bit = 0, olcek = { tip: 'iki', noktalar: [], cm: 50, en_cm: 50, boy_cm: 50 }, hedef = null, tol = 20, adim = 0, sonuc = null, simEgri = null, isaretler = [];
  const fps = () => 30; const MAXW = 800;

  const kareCiz = (ekstra, cizili) => { if (!video.videoWidth) return; if (!cizili) { if (sonKare) g.putImageData(sonKare, 0, 0); else g.drawImage(video, 0, 0, cv.width, cv.height); } if (ekstra) ekstra(g);
    g.lineWidth = 3; for (const [x, y] of olcek.noktalar) { g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); g.strokeStyle = '#ff6f5e'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
    if (olcek.noktalar.length > 1) { g.strokeStyle = '#ff6f5e'; g.setLineDash([6, 4]); g.beginPath(); olcek.noktalar.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (olcek.tip === 'dort' && olcek.noktalar.length === 4) g.closePath(); g.stroke(); g.setLineDash([]); }
    if (isaretler.length > 1) { g.strokeStyle = '#22c55e'; g.lineWidth = 2; g.beginPath(); isaretler.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } };
  /* kareye git: her istek kendi 'seeked' olayını bekler (eski isteğin geç gelen olayı yenisini erken bitirmesin), sonra karenin gerçekten çizilmesini bekler; zaman aşımında false döner ve o kare ölçüme alınmaz */
  let gitNo = 0; const git = (t) => new Promise((res) => { const no = ++gitNo; let bitti = false; let z = null;
    const son = (ok) => { if (bitti) return; bitti = true; clearTimeout(z); video.removeEventListener('seeked', f); res(ok && no === gitNo); };
    const f = () => { if (video.requestVideoFrameCallback) { video.requestVideoFrameCallback(() => son(true)); setTimeout(() => son(true), 250); } else requestAnimationFrame(() => requestAnimationFrame(() => son(true))); };
    video.addEventListener('seeked', f); z = setTimeout(() => son(false), 5000); video.currentTime = Math.max(0, Math.min(video.duration - 0.001, t)); });
  /* kareyi tuvale al: tarayıcı bazen kareyi henüz çözmeden boş (saydam) verir, boşsa iki kez daha dener; olmazsa null */
  const kareAl = async (t) => { if (!(await git(t))) return null; for (let deneme = 0; deneme < 3; deneme++) { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(video, 0, 0, cv.width, cv.height); const im = g.getImageData(0, 0, cv.width, cv.height);
      let dolu = 0; for (let q = 3; q < im.data.length; q += 4 * 997) if (im.data[q]) dolu++; if (dolu > 3) { sonKare = im; return im; } await new Promise(r => setTimeout(r, 80)); if (deneme === 1 && !(await git(t))) break; } if (sonKare) g.putImageData(sonKare, 0, 0); return null; };
  const kareGoster = async (t) => { if (await kareAl(t)) kareCiz(null, true); };
  const dokunma = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  const msg = h('div', { class: 'msg', role: 'status' }); const hata = (m) => { msg.className = 'msg err'; msg.textContent = m; }; const bilgi = (m) => { msg.className = 'msg'; msg.textContent = m; };

  const adimlar = ['Video', 'Başlangıç ve bitiş', 'Ölçek', 'Etiket', 'Sonuç'];
  const ciz = () => {
    dialog.replaceChildren(h('h2', { id: 'vidBaslik' }, 'Videodan otomatik ölçüm'), h('h3', {}, `${adim + 1} / ${adimlar.length} · ${adimlar[adim]}`));
    const geri = h('button', { class: 'btn', on: { click: () => { if (adim === 0) dialog.close(); else { adim--; ciz(); } } } }, adim === 0 ? 'Kapat' : 'Geri');
    const alt = (ileri) => h('div', { class: 'row' }, geri, ileri || null);
    msg.textContent = ''; msg.className = 'msg';
    if (adim === 0) {
      const dosya = h('input', { type: 'file', accept: 'video/*' });
      dosya.onchange = () => { const f = dosya.files[0]; if (!f) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); video.src = url; bilgi('Video açılıyor…');
        video.onloadedmetadata = async () => { const s = Math.min(1, MAXW / video.videoWidth); cv.width = Math.round(video.videoWidth * s); cv.height = Math.round(video.videoHeight * s); bas = 0; bit = video.duration; await kareGoster(0.01); adim = 1; ciz(); };
        video.onerror = () => hata('Bu video açılamadı. Telefonun kamera ayarında "En uyumlu" (H.264) biçimi seç ya da videoyu MP4 olarak kaydet.'); };
      dialog.append(h('p', { class: 'hint' }, 'Robotun hareket ettiği tek bir denemenin videosunu seç (düz gidiş ya da yerinde dönüş). En iyi sonuç için:'),
        h('ul', { class: 'hint' }, h('li', {}, 'Telefon sabit dursun, mümkünse tam üstten çeksin ve sadece deneme alanını (1–1,5 m) görsün: tüm sahayı çekersen şerit çok küçük kalır.'), h('li', {}, 'Robotun üstüne parlak, sahada ve robotta başka yerde olmayan renkte uzun bir şerit yapıştır (en az 4 × 15 cm; pembe ya da açık mavi bant; robot sarıysa sarı/turuncu kullanma). Uzun şerit robotun yönünü de verir.'),
          h('li', {}, 'Zemine bilinen uzaklıkta iki bant işareti koy (örn. 50 cm) ya da 50 × 50 cm bir kare çiz.'), h('li', {}, 'Robot videonun başında birkaç kare dursun; deneme sırasında PWM değerini not et.')),
        h('label', { class: 'f' }, 'Video dosyası', dosya), msg, alt());
    }
    if (adim === 1) {
      const sl = h('input', { type: 'range', min: 0, max: video.duration, step: 0.01, value: bas, 'aria-label': 'Videoda konum' }); const yazi = h('span', { class: 'hint' });
      const goster = () => { yazi.textContent = `Konum ${(+sl.value).toFixed(2)} sn · Başlangıç ${bas.toFixed(2)} · Bitiş ${bit.toFixed(2)} sn (toplam ${(bit - bas).toFixed(1)} sn)`; };
      sl.oninput = async () => { await kareGoster(+sl.value); goster(); }; goster();
      dialog.append(cv, sl, yazi, h('div', { class: 'row' }, h('button', { class: 'btn sm', on: { click: () => { bas = +sl.value; if (bit <= bas) bit = video.duration; goster(); } } }, 'Başlangıç burası'), h('button', { class: 'btn sm', on: { click: () => { bit = +sl.value; if (bit <= bas) { hata('Bitiş başlangıçtan sonra olmalı.'); return; } goster(); } } }, 'Bitiş burası')),
        h('p', { class: 'hint' }, 'Başlangıç: robot henüz durur halde. Bitiş: robot durduktan ya da duvara gelmeden hemen önce. En fazla 15 saniye.'), msg,
        alt(h('button', { class: 'btn pri', on: { click: async () => { if (bit - bas < 0.3) { hata('Seçilen aralık çok kısa.'); return; } if (bit - bas > 15.5) { hata('En fazla 15 saniyelik bir aralık seç.'); return; } await kareGoster(bas + 0.01); adim = 2; ciz(); } } }, 'İleri')));
    }
    if (adim === 2) {
      const tip = h('select', {}, h('option', { value: 'iki' }, 'İki nokta (tepeden çekim)'), h('option', { value: 'dort' }, 'Dört köşe (açılı çekim, perspektif düzeltilir)')); tip.value = olcek.tip;
      const alanlar = h('div', { class: 'fields' }); const not = h('p', { class: 'hint' });
      const yenile = () => { alanlar.replaceChildren(); if (olcek.tip === 'iki') { const c = h('input', { type: 'number', value: olcek.cm, min: 1 }); c.oninput = () => olcek.cm = +c.value; alanlar.append(h('label', { class: 'f' }, 'İki nokta arası (cm)', c)); not.textContent = `Videoda uzaklığını bildiğin iki noktaya dokun (${olcek.noktalar.length}/2).`; }
        else { const en = h('input', { type: 'number', value: olcek.en_cm, min: 1 }), boy = h('input', { type: 'number', value: olcek.boy_cm, min: 1 }); en.oninput = () => olcek.en_cm = +en.value; boy.oninput = () => olcek.boy_cm = +boy.value;
          alanlar.append(h('label', { class: 'f' }, 'Dikdörtgenin eni (cm)', en), h('label', { class: 'f' }, 'Boyu (cm)', boy)); not.textContent = `Zemindeki dikdörtgenin köşelerine sırayla dokun: sol üst, sağ üst, sağ alt, sol alt (${olcek.noktalar.length}/4).`; } kareCiz(); };
      tip.onchange = () => { olcek.tip = tip.value; olcek.noktalar = []; yenile(); };
      cv.onclick = (e) => { const gerek = olcek.tip === 'iki' ? 2 : 4; if (olcek.noktalar.length >= gerek) olcek.noktalar = []; olcek.noktalar.push(dokunma(e)); yenile(); };
      yenile();
      dialog.append(h('label', { class: 'f' }, 'Ölçek', tip), cv, not, alanlar, h('button', { class: 'btn sm', on: { click: () => { olcek.noktalar = []; yenile(); } } }, 'Noktaları sil'), msg,
        alt(h('button', { class: 'btn pri', on: { click: () => { try { const gerek = olcek.tip === 'iki' ? 2 : 4; if (olcek.noktalar.length < gerek) throw new Error(`Önce ${gerek} noktaya dokun.`);
          SIM.olcekKur(olcek.tip === 'iki' ? { tip: 'iki', a: olcek.noktalar[0], b: olcek.noktalar[1], cm: olcek.cm } : { tip: 'dort', noktalar: olcek.noktalar, en_cm: olcek.en_cm, boy_cm: olcek.boy_cm }); cv.onclick = null; adim = 3; ciz(); } catch (e) { hata(e.message); } } } }, 'İleri')));
    }
    if (adim === 3) {
      const tl = h('input', { type: 'range', min: 6, max: 45, value: tol, 'aria-label': 'Renk toleransı' }); const durum = h('p', { class: 'hint' }, 'Robotun üstündeki renkli şeride dokun.');
      const onizle = () => { kareCiz((gg) => { if (!hedef) return; const im = gg.getImageData(0, 0, cv.width, cv.height); const L = SIM.renkLekesi(im.data, cv.width, cv.height, hedef.hsv, tol, null);
          const d = im.data; for (let i = 0; i < d.length; i += 4) { const [hh, ss, vv] = SIM.rgb2hsv(d[i], d[i + 1], d[i + 2]); let dh = Math.abs(hh - hedef.hsv[0]); if (dh > 180) dh = 360 - dh; if (dh <= tol && ss >= Math.max(0.22, hedef.hsv[1] * 0.45) && vv >= Math.max(0.18, hedef.hsv[2] * 0.35)) { d[i] = 0; d[i + 1] = 255; d[i + 2] = 80; } }
          gg.putImageData(im, 0, 0); if (L.n) { gg.strokeStyle = '#fff'; gg.lineWidth = 2; gg.beginPath(); gg.arc(L.x, L.y, 14, 0, 7); gg.stroke(); }
          durum.textContent = L.n ? `Etiket bulundu: ${L.n} piksel, uzunluk/en oranı ${L.uzama.toFixed(1)} ${L.uzama < 1.6 ? '(kare gibi: yön ölçülemez, sadece düz gidiş ölçülür)' : '(yön de ölçülür)'}. Yeşile boyanan yer sadece şerit olmalı; robotun gövdesi de boyanıyorsa şeridin ortasına dokun ya da toleransı azalt.` : 'Bu renkte bir şey bulunamadı: toleransı artır ya da etikete tekrar dokun.'; }); };
      cv.onclick = (e) => { let [x, y] = dokunma(e); kareCiz();
        /* parmak küçük etiketi tam tutturamaz: dokunulan yere yakın, çevresi tek renk olan (kenar karışımı olmayan) renkli pikseli al */
        const R = Math.round(Math.max(10, cv.width * 0.035)), x0 = Math.max(0, Math.round(x) - R), y0 = Math.max(0, Math.round(y) - R), ww = Math.min(cv.width - x0, 2 * R + 1), hh = Math.min(cv.height - y0, 2 * R + 1);
        const D = g.getImageData(x0, y0, ww, hh).data; const HS = []; for (let k = 0; k < ww * hh; k++) HS.push(SIM.rgb2hsv(D[k * 4], D[k * 4 + 1], D[k * 4 + 2]));
        const tx = Math.round(x) - x0, ty = Math.round(y) - y0; let enIyi = -1e9, sec = null;
        /* etiket küçük ve ayırt edici renkte olur: çevrede az bulunan renk tonu tercih edilir (gövde rengi bölgeyi doldurur) */
        const kova = new Array(36).fill(0); let renkli = 0; for (const q of HS) if (q[1] >= 0.35 && q[2] >= 0.25) { kova[Math.floor(q[0] / 10) % 36]++; renkli++; }
        for (let j = 1; j < hh - 1; j++) for (let i = 1; i < ww - 1; i++) { const q = HS[j * ww + i]; if (q[1] < 0.35 || q[2] < 0.25) continue; let fark = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const o = HS[(j + dj) * ww + i + di]; let dh = Math.abs(o[0] - q[0]); if (dh > 180) dh = 360 - dh; fark = Math.max(fark, o[1] < 0.3 ? 90 : dh); }
          const sik = kova[Math.floor(q[0] / 10) % 36] / Math.max(1, renkli); const puan = -Math.hypot(i - tx, j - ty) * 0.6 - fark * 0.5 - sik * 25; if (puan > enIyi) { enIyi = puan; sec = [i, j, q]; } }
        hedef = sec ? { hsv: sec[2].slice(), xy: [x0 + sec[0], y0 + sec[1]] } : { hsv: SIM.rgb2hsv(D[0], D[1], D[2]).map(() => 0), xy: [x, y] };
        if (sec) { x = hedef.xy[0]; y = hedef.xy[1]; }
        if (hedef.hsv[1] >= 0.25) { const im = g.getImageData(0, 0, cv.width, cv.height).data; const RR = cv.width * 0.12; for (let tekrar = 0; tekrar < 2; tekrar++) { const L = SIM.renkLekesi(im, cv.width, cv.height, hedef.hsv, tol, { x0: x - RR, y0: y - RR, x1: x + RR, y1: y + RR }); if (L.n > 4) { hedef.hsv = [L.hOrt, hedef.hsv[1], hedef.hsv[2]]; hedef.xy = [L.x, L.y]; } } } if (hedef.hsv[1] < 0.25) { hata('Dokunduğun yer renkli değil (gri/beyaz). Robotun üstündeki parlak renkli şeride dokun.'); hedef = null; return; } bilgi(''); onizle(); };
      tl.oninput = () => { tol = +tl.value; onizle(); };
      if (hedef) onizle(); else kareCiz();
      dialog.append(cv, durum, h('label', { class: 'f' }, 'Renk toleransı', tl), msg, alt(h('button', { class: 'btn pri', on: { click: () => { if (!hedef) { hata('Önce etikete dokun.'); return; } cv.onclick = null; izle(); } } }, 'Ölçmeye başla')));
    }
    if (adim === 4 && sonuc) {
      const A = sonuc; const tip = h('select', {}, h('option', { value: 'duz' }, 'Düz gidiş (cm)'), h('option', { value: 'don' }, 'Yerinde dönüş (°)')); tip.value = A.tip;
      const pwm = h('input', { type: 'number', min: 1, max: 255, value: (M.kalibrasyon && M.kalibrasyon.olcum && M.kalibrasyon.olcum.duz_pwm) || 200 }); const pil = h('input', { type: 'number', min: 0, max: 100, value: 100 });
      const ozet = h('div', { class: 'video-ozet' }); const yaz = () => { ozet.replaceChildren(
          h('div', {}, h('b', {}, `${A.sure.toFixed(2)} sn`), h('span', {}, 'hareket süresi')), h('div', {}, h('b', {}, `${A.mesafe.toFixed(1)} cm`), h('span', {}, 'düz gidiş')),
          h('div', {}, h('b', {}, `${A.enHiz.toFixed(1)} cm/s`), h('span', {}, 'en yüksek hız')), h('div', {}, h('b', {}, A.t90 == null ? '—' : `${A.t90.toFixed(2)} sn`), h('span', {}, 'hızın %90\'ına çıkış')),
          h('div', {}, h('b', {}, A.toplamAci == null ? '—' : `${A.toplamAci.toFixed(0)}°`), h('span', {}, 'toplam dönüş (sola +)')), h('div', {}, h('b', {}, `${A.yanalKayma.toFixed(1)} cm`), h('span', {}, 'yana kayma'))); };
      yaz(); grafik();
      const karsilastir = h('button', { class: 'btn sm', on: { click: () => { bilgi('Simülasyon hesaplanıyor…'); setTimeout(() => { try {
          const metin = SIM.izMetni(A, tip.value); const izv = SIM.hareketIziniOku(metin); const sonuclar = [];
          for (const [ad, Eng] of [['2B', Match]].concat(Match3D ? [['3B', Match3D]] : [])) { const r = SIM.hareketIziniKarsilastir(p, Eng, tip.value, +pwm.value, izv, +pil.value); sonuclar.push([ad, r]); }
          simEgri = { tip: tip.value, seriler: sonuclar.map(([ad, r]) => ({ ad, noktalar: r.sonuclar.map(s => [s.sure, s.sim]) })), gercek: izv.map(s => [s.sure, s.deger]) }; grafik();
          const birim = tip.value === 'don' ? '°' : 'cm'; bilgi(sonuclar.map(([ad, r]) => `${ad}: son fark (sim − gerçek) ${r.sonFark.toFixed(1)} ${birim}${r.sonYuzdeFark == null ? '' : ` (%${r.sonYuzdeFark.toFixed(0)})`}, ortalama sapma ${r.rmse.toFixed(1)} ${birim}`).join(' · '));
        } catch (e) { hata(e.message); } }, 30); } } }, 'Simülasyonla karşılaştır');
      const oturt = h('button', { class: 'btn sm pri', on: { click: () => { bilgi('Ayarlar aranıyor…'); setTimeout(() => { try {
          const T = Math.min(15, A.sure); const real = tip.value === 'don' ? { don: { pwm: +pwm.value, sure: T, olcum: Math.abs(A.toplamAci || 0) } } : { duz: { pwm: +pwm.value, sure: T, olcum: Math.abs(A.mesafe) } };
          if (tip.value === 'don' && !A.aciVar) throw new Error('Dönüş için uzun şerit etiket gerekir (yön ölçülemedi).');
          const K = M.kalibrasyon = M.kalibrasyon || {}; const notlar = [];
          for (const [ad, Eng] of [['2B', Match]].concat(Match3D ? [['3B', Match3D]] : [])) { const onceki = K[ad] || {}; const r = SIM.autoCalibrate(p, Eng, Object.assign({}, real, tip.value === 'don' && onceki.hiz_carpani ? { hiz_carpani: onceki.hiz_carpani } : {}));
            K[ad] = Object.assign({}, onceki, tip.value === 'don' ? { donus_direnci: r.donus_direnci } : { hiz_carpani: r.hiz_carpani }); notlar.push(`${ad}: ${tip.value === 'don' ? 'dönüş direnci ' + r.donus_direnci.toFixed(2) : 'hız ×' + r.hiz_carpani.toFixed(2)}`, ...r.notlar); }
          K.olcum = Object.assign(K.olcum || {}, tip.value === 'don' ? { don_pwm: +pwm.value, don_sure: +T.toFixed(2), don_der: +Math.abs(A.toplamAci).toFixed(1) } : { duz_pwm: +pwm.value, duz_sure: +T.toFixed(2), duz_cm: +Math.abs(A.mesafe).toFixed(1) });
          K.kaynak = 'video'; saveProfiles(); bilgi('Kaydedildi — ' + notlar.join(' · ') + '. Simülasyonla yeniden karşılaştırabilirsin.');
        } catch (e) { hata(e.message); } }, 30); } } }, 'Ayarları buna göre oturt');
      const aktar = h('button', { class: 'btn sm', on: { click: () => { try { kartaAktar && kartaAktar(tip.value, +pwm.value, SIM.izMetni(A, tip.value)); bilgi('Ölçüm "Video ile hareket karşılaştırması" kartına yazıldı.'); } catch (e) { hata(e.message); } } } }, 'Karşılaştırma kartına aktar');
      const csv = h('button', { class: 'btn sm', on: { click: () => { const s = 'sure_sn;mesafe_cm;yanal_cm;aci_der;hiz_cms\n' + A.nokta.map(q => [q.t, q.mesafe, q.yanal, q.aci ?? '', q.hiz].map(v => typeof v === 'number' ? v.toFixed(3) : v).join(';')).join('\n');
        const a = h('a', { href: URL.createObjectURL(new Blob([s], { type: 'text/csv' })), download: 'video_olcum.csv' }); document.body.append(a); a.click(); a.remove(); } } }, 'CSV indir');
      dialog.append(cv, ozet, ...(A.kayip ? [h('p', { class: 'hint' }, `${A.kareSayisi} karenin ${A.kayip} tanesinde etiket bulunamadı (atlandı).`)] : []), iz,
        h('div', { class: 'fields' }, h('label', { class: 'f' }, 'Deneme türü', tip), h('label', { class: 'f' }, 'Videodaki PWM', pwm), h('label', { class: 'f' }, 'Pil doluluğu (%)', pil)),
        h('div', { class: 'row' }, karsilastir, oturt, aktar, csv), msg, alt());
      tip.onchange = () => { A.tip = tip.value; simEgri = null; grafik(); };
    }
  };

  function grafik() {
    const A = sonuc; if (!A) return; const W = Math.round(Math.max(330, Math.min(660, (dialog.clientWidth || 660) - 40))), H = Math.round(W * 0.52); /* yazı her ekranda ≈12 px kalsın */
    const tipD = A.tip === 'don'; const ger = simEgri && simEgri.tip === A.tip ? simEgri.gercek : A.nokta.filter(q => !tipD || q.aci != null).map(q => [q.t, tipD ? Math.abs(q.aci) : Math.abs(q.mesafe)]);
    const seriler = simEgri && simEgri.tip === A.tip ? simEgri.seriler : []; const tum = ger.concat(...seriler.map(s => s.noktalar)).filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1]));
    const tMax = Math.max(0.5, ...tum.map(q => q[0])), vMax = Math.max(1, ...tum.map(q => q[1])) * 1.1; const sol = 40, alt = 26, ust = 40;
    const X = (t) => (sol + (W - sol - 10) * t / tMax).toFixed(1), Y = (v) => (H - alt - (H - alt - ust) * v / vMax).toFixed(1);
    const parca = [`<rect width="${W}" height="${H}" style="fill:var(--kod-zemin)"/>`];
    for (let i = 0; i <= 4; i++) { const v = vMax * i / 4; parca.push(`<line x1="${sol}" x2="${W - 10}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--cizgi)"/><text x="${sol - 6}" y="${+Y(v) + 4}" text-anchor="end">${v.toFixed(0)}</text>`); }
    for (let i = 0; i <= 5; i++) { const t = tMax * i / 5; parca.push(`<text x="${X(t)}" y="${H - 10}" text-anchor="${i === 5 ? 'end' : 'middle'}">${t.toFixed(1).replace('.', ',')} sn</text>`); }
    parca.push(`<text x="4" y="${ust - 10}">${tipD ? 'derece' : 'cm'}</text>`);
    const yol = (pts, renk, kalin, kesik) => pts.length ? `<polyline fill="none" style="stroke:${renk}" stroke-width="${kalin}"${kesik ? ' stroke-dasharray="6 4"' : ''} stroke-linejoin="round" points="${pts.filter(q => Number.isFinite(q[1])).map(([t, v]) => X(t) + ',' + Y(v)).join(' ')}"/>` : '';
    const renk = { '2B': 'var(--mercan)', '3B': '#5b8cff' }; parca.push(yol(ger, 'var(--metin)', 2.5)); for (const s of seriler) parca.push(yol(s.noktalar, renk[s.ad] || 'var(--tamam)', 2, true));
    let lx = sol + 4; for (const [ad, r] of [['Gerçek (video)', 'var(--metin)']].concat(seriler.map(s => [`Sim. ${s.ad}`, renk[s.ad] || 'var(--tamam)']))) { parca.push(`<rect x="${lx}" y="8" width="16" height="4" style="fill:${r}"/><text x="${lx + 20}" y="14">${ad}</text>`); lx += ad.length * 6.4 + 34; }
    iz.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="system-ui,sans-serif" font-size="12" style="fill:var(--soluk);font-family:var(--yazi)">${parca.join('')}</svg>`;
  }

  async function izle() {
    adim = 4; dialog.replaceChildren(h('h2', { id: 'vidBaslik' }, 'Videodan otomatik ölçüm'), h('h3', {}, 'Ölçülüyor…')); const pr = h('progress', { max: 1, value: 0, style: 'width:100%' }); const yazi = h('p', { class: 'hint' });
    let iptal = false; dialog.append(cv, pr, yazi, h('button', { class: 'btn', on: { click: () => { iptal = true; } } }, 'Durdur'));
    const olc = SIM.olcekKur(olcek.tip === 'iki' ? { tip: 'iki', a: olcek.noktalar[0], b: olcek.noktalar[1], cm: olcek.cm } : { tip: 'dort', noktalar: olcek.noktalar, en_cm: olcek.en_cm, boy_cm: olcek.boy_cm });
    const ham = []; isaretler = []; let son = { x: hedef.xy[0], y: hedef.xy[1] }; const R = Math.max(40, cv.width * 0.14); const dt = 1 / fps(); const N = Math.max(2, Math.round((bit - bas) / dt));
    for (let k = 0; k <= N && !iptal; k++) {
      const t = bas + k * dt; /* karenin ortasına git: tam sınırda tarayıcı bazen önceki kareyi gösteriyor */
      const im = await kareAl(t + dt * 0.5);
      if (!im) { ham.push(null); continue; }
      let L = SIM.renkLekesi(im.data, cv.width, cv.height, hedef.hsv, tol, { x0: son.x - R, y0: son.y - R, x1: son.x + R, y1: son.y + R }); if (L.n < 6) L = SIM.renkLekesi(im.data, cv.width, cv.height, hedef.hsv, tol, null);
      if (L.n < 6) { ham.push(null); } else { son = L; isaretler.push([L.x, L.y]); const [x, y] = olc(L.x, L.y); let a = null;
        if (L.uzama > 1.6) { const q1 = olc(L.x - Math.cos(L.aci) * 8, L.y - Math.sin(L.aci) * 8), q2 = olc(L.x + Math.cos(L.aci) * 8, L.y + Math.sin(L.aci) * 8); a = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]) * 180 / Math.PI; }
        ham.push({ t: t - bas, x, y, a }); }
      if (k % 3 === 0) { kareCiz(null, true); pr.value = k / N; yazi.textContent = `Kare ${k}/${N} · etiket ${ham.filter(Boolean).length} karede bulundu`; await new Promise(r => setTimeout(r, 0)); }
    }
    try { sonuc = SIM.iziAnalizEt(ham); simEgri = null; await kareGoster(bas + 0.5 / fps()); ciz(); } catch (e) { adim = 3; ciz(); hata(e.message); }
  }
  ciz(); dialog.showModal();
}
