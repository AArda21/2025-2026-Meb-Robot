// =====================================================================================
//            VİDEODAN HAREKET ÖLÇÜMÜ (yol haritası 1.1) — hesap kısmı, arayüzden bağımsız
// =====================================================================================
// Robotun üstündeki renkli etiket kare kare bulunur (renk eşleme + leke merkezi + ana eksen),
// görüntü koordinatları ölçek (2 nokta) ya da perspektif düzeltmesiyle (4 köşe, homografi) cm'ye çevrilir,
// iz düz gidiş mesafesine ve dönüş açısına dönüştürülüp simülasyonla karşılaştırılabilir metne çevrilir.

function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}

// Etiket rengine uyan piksellerin istatistiği (kutu içinde). hedef: [h, s, v], tol: renk tonu toleransı (derece)
function renkLekesi(data, w, hgt, hedef, tol, kutu) {
  const x0 = Math.max(0, kutu ? Math.floor(kutu.x0) : 0), y0 = Math.max(0, kutu ? Math.floor(kutu.y0) : 0);
  const x1 = Math.min(w, kutu ? Math.ceil(kutu.x1) : w), y1 = Math.min(hgt, kutu ? Math.ceil(kutu.y1) : hgt);
  const sMin = Math.max(0.22, hedef[1] * 0.45), vMin = Math.max(0.18, hedef[2] * 0.35);
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, hc = 0, hs = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4; const [hh, ss, vv] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
    if (ss < sMin || vv < vMin) continue; let dh = Math.abs(hh - hedef[0]); if (dh > 180) dh = 360 - dh; if (dh > tol) continue;
    n++; hc += Math.cos(hh * Math.PI / 180); hs += Math.sin(hh * Math.PI / 180); sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  if (!n) return { n: 0 };
  const cx = sx / n, cy = sy / n, mxx = sxx / n - cx * cx, myy = syy / n - cy * cy, mxy = sxy / n - cx * cy;
  const aci = 0.5 * Math.atan2(2 * mxy, mxx - myy);                // ana eksen (görüntüde, radyan; 180° belirsiz)
  const iz = mxx + myy, fark = Math.sqrt(Math.max(0, (mxx - myy) ** 2 / 4 + mxy * mxy));
  const l1 = iz / 2 + fark, l2 = Math.max(1e-9, iz / 2 - fark);
  const hOrt = (Math.atan2(hs, hc) * 180 / Math.PI + 360) % 360; /* lekenin ortalama tonu: dokunulan kenar pikseli yerine bununla referans iyileştirilir */
  return { n, hOrt, x: cx, y: cy, aci, uzama: Math.sqrt(l1 / l2), boy: Math.sqrt(l1) * 4 };
}

// 4 noktadan homografi (DLT): kaynak [[x,y]x4] → hedef [[X,Y]x4]
function homografi(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [X, Y] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X); A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y); }
  const n = 8; for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]]; if (Math.abs(A[c][c]) < 1e-12) throw new Error('Köşe noktaları aynı doğru üzerinde: dört köşeye ayrı ayrı dokun.');
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
  const h = b.map((v, i) => v / A[i][i]); return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}
const homografiUygula = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };

// Ölçek: { tip: 'iki', a:[x,y], b:[x,y], cm } ya da { tip: 'dort', noktalar:[[x,y]x4] (sol üst, sağ üst, sağ alt, sol alt), en_cm, boy_cm }
// Dönen fonksiyon görüntü pikselini dünya cm'sine çevirir (y yukarı = görüntüde yukarı; tepeden çekimde sola dönüş pozitif açı)
function olcekKur(o) {
  if (o.tip === 'dort') { const W = +o.en_cm || 50, Hh = +o.boy_cm || W;
    const H = homografi(o.noktalar, [[0, Hh], [W, Hh], [W, 0], [0, 0]]); return (x, y) => homografiUygula(H, x, y); }
  const d = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]); if (d < 3) throw new Error('Ölçek için iki noktayı birbirinden uzağa koy.');
  const k = (+o.cm || 50) / d; return (x, y) => [x * k, -y * k];
}

// Ham iz → ölçüm: [{t, x, y, a}] (cm, a = etiket ekseni derece; null olabilir)
function iziAnalizEt(ham, opt = {}) {
  /* kısa boşlukları (≤ 6 kare; etiketin bulunamadığı ya da tarayıcının kareyi veremediği anlar) zamana göre doğrusal doldur: yoksa kare sırasıyla yapılan yumuşatma hızı bozuyor */
  const dolu = ham.map(q => q && Number.isFinite(q.x) && Number.isFinite(q.y) ? Object.assign({}, q) : null);
  const zaman = ham.map((q, i) => q && Number.isFinite(q.t) ? q.t : null); const dtOrt = (() => { const t = zaman.filter(v => v != null); return t.length > 1 ? (t.at(-1) - t[0]) / Math.max(1, zaman.lastIndexOf(t.at(-1)) - zaman.indexOf(t[0])) : 1 / 30; })();
  for (let i = 0; i < dolu.length; i++) if (!dolu[i]) { let a = i - 1, b = i + 1; while (b < dolu.length && !dolu[b]) b++; if (a < 0 || b >= dolu.length || b - a - 1 > 6 || !dolu[a]) { i = b; continue; }
    for (let j = a + 1; j < b; j++) { const f = (j - a) / (b - a), A0 = dolu[a], B0 = dolu[b]; let aci = null; if (A0.a != null && B0.a != null) { let d = B0.a - A0.a; while (d > 90) d -= 180; while (d < -90) d += 180; aci = A0.a + d * f; }
      dolu[j] = { t: A0.t + (zaman[j] != null ? zaman[j] - A0.t : (j - a) * dtOrt), x: A0.x + (B0.x - A0.x) * f, y: A0.y + (B0.y - A0.y) * f, a: aci, doldu: true }; } i = b; }
  const S = dolu.filter(Boolean); if (S.length < 5) throw new Error('Etiket yeterince karede bulunamadı (en az 5 kare gerekir). Renk toleransını artır ya da etikete yeniden dokun.');
  // açı sürekliliği: ana eksen 180° belirsiz → bir önceki açıya en yakın seçilir
  let onceki = null; for (const q of S) { if (q.a == null) continue; if (onceki == null) { onceki = q.a; q.au = q.a; continue; } let a = q.a; while (a - onceki > 90) a -= 180; while (a - onceki < -90) a += 180; q.au = a; onceki = a; }
  // yumuşatma (5 kare kayan ortalama)
  const yum = (arr, k) => arr.map((_, i) => { const a = Math.max(0, i - 2), b = Math.min(arr.length, i + 3); let s = 0, n = 0; for (let j = a; j < b; j++) if (arr[j][k] != null) { s += arr[j][k]; n++; } return n ? s / n : null; });
  const X = yum(S, 'x'), Y = yum(S, 'y'), A = yum(S, 'au');
  // hareketin başladığı an: ilk 0,6 cm'lik yer değiştirme (öncesi duruş)
  let i0 = 0; for (let i = 1; i < S.length; i++) { if (Math.hypot(S[i].x - S[0].x, S[i].y - S[0].y) > 0.6 || (S[i].au != null && S[0].au != null && Math.abs(S[i].au - S[0].au) > 2)) { i0 = Math.max(0, i - 1); break; } }
  /* başlangıç değerleri hareket öncesi duruş karelerinin ham ortalamasından (yumuşatılmış değer hareketin ilk karelerini de içerdiği için kayıyordu) */
  const ort = (k) => { let t = 0, n = 0; for (let i = 0; i <= i0; i++) if (S[i][k] != null) { t += S[i][k]; n++; } return n ? t / n : null; };
  const t0 = S[i0].t, x0 = ort('x'), y0 = ort('y'), a0 = ort('au');
  const son = S.length - 1; const yon = Math.atan2(Y[son] - y0, X[son] - x0); const ux = Math.cos(yon), uy = Math.sin(yon);
  const nokta = []; for (let i = i0; i < S.length; i++) nokta.push({ t: S[i].t - t0, mesafe: (X[i] - x0) * ux + (Y[i] - y0) * uy, yanal: -(X[i] - x0) * uy + (Y[i] - y0) * ux, aci: A[i] != null && a0 != null ? A[i] - a0 : null, x: X[i], y: Y[i] });
  const hiz = nokta.map((q, i) => { const a = nokta[Math.max(0, i - 2)], b = nokta[Math.min(nokta.length - 1, i + 2)]; return b.t > a.t ? (b.mesafe - a.mesafe) / (b.t - a.t) : 0; });
  const aw = nokta.map((q, i) => { const a = nokta[Math.max(0, i - 2)], b = nokta[Math.min(nokta.length - 1, i + 2)]; return b.t > a.t && a.aci != null && b.aci != null ? (b.aci - a.aci) / (b.t - a.t) : 0; });
  nokta.forEach((q, i) => { q.hiz = hiz[i]; q.donusHizi = aw[i]; });
  const enHiz = Math.max(...hiz.map(Math.abs)), t90 = (nokta.find(q => Math.abs(q.hiz) >= 0.9 * enHiz) || {}).t ?? null;
  const toplamAci = nokta.at(-1).aci, enDonus = Math.max(...aw.map(Math.abs));
  const kayip = ham.length - dolu.filter(q => q && !q.doldu).length;
  const tip = opt.tip || (Math.abs(nokta.at(-1).mesafe) < 4 && toplamAci != null && Math.abs(toplamAci) > 20 ? 'don' : 'duz');
  return { nokta, tip, sure: nokta.at(-1).t, mesafe: nokta.at(-1).mesafe, yanalKayma: nokta.at(-1).yanal, toplamAci, enHiz, t90, enDonus, kayip, kareSayisi: ham.length, aciVar: a0 != null };
}

// Karşılaştırma kartının beklediği "süre;değer" metni (0;0 ile başlar, 0,1 sn aralık, en çok 15 sn, 3–300 satır)
function izMetni(analiz, tip) {
  const N = analiz.nokta; const deger = (q) => tip === 'don' ? q.aci : q.mesafe; if (tip === 'don' && !analiz.aciVar) throw new Error('Dönüş ölçmek için etiketin uzun (şerit) olması gerekir: kare etiketin yönü belli olmaz.');
  const ara = (t) => { let i = N.findIndex(q => q.t >= t); if (i < 0) return deger(N.at(-1)); if (i === 0) return deger(N[0]); const a = N[i - 1], b = N[i]; const da = deger(a), db = deger(b); return da + (db - da) * (t - a.t) / (b.t - a.t); };
  const T = Math.min(15, analiz.sure); const adim = Math.max(0.1, Math.ceil(T / 290 * 10) / 10); const satir = ['0;0'];
  for (let t = adim; t <= T + 1e-9; t += adim) satir.push(`${t.toFixed(2).replace('.', ',')};${Math.abs(ara(t)).toFixed(1).replace('.', ',')}`);
  if (satir.length < 3) throw new Error('Ölçülen hareket çok kısa (en az 0,2 saniye gerekir).');
  return satir.join('\n');
}
