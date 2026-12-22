
// =====================================================================================
//                                  SENSÖRLER
// =====================================================================================
function rayOBB(ox, oy, dx, dy, wp) { // ışın - döndürülmüş dikdörtgen
  const p = wp.p; const rx = ox - wp.wx, ry = oy - wp.wy;
  const lx = wp.c * rx + wp.s * ry, ly = -wp.s * rx + wp.c * ry, ldx = wp.c * dx + wp.s * dy, ldy = -wp.s * dx + wp.c * dy;
  let t0 = -Infinity, t1 = Infinity;
  for (const [o, d, h] of [[lx, ldx, p.hx], [ly, ldy, p.hy]]) {
    if (Math.abs(d) < 1e-12) { if (o < -h || o > h) return null; continue; }
    let a = (-h - o) / d, b = (h - o) / d; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return t1 < 0 ? null : Math.max(0, t0);
}
// ışın - döndürülmüş kutu (3B: yatay doğrultu dx,dy; yükseklik z + t·tz). {t, ax, sg} ya da null; ax: 0/1 yan yüzler, 2 üst/alt, -1 içeride
function rayOBB3(ox, oy, oz, dx, dy, tz, wp, tol) {
  const p = wp.p, rx = ox - wp.wx, ry = oy - wp.wy;
  const lx = wp.c * rx + wp.s * ry, ly = -wp.s * rx + wp.c * ry, ldx = wp.c * dx + wp.s * dy, ldy = -wp.s * dx + wp.c * dy;
  const zc = (p.z0 + p.z1) / 2, hz = (p.z1 - p.z0) / 2 + tol; let t0 = -Infinity, t1 = Infinity, ax = -1, sg = 0;
  for (let k = 0; k < 3; k++) {
    const o = k === 0 ? lx : k === 1 ? ly : oz - zc, d = k === 0 ? ldx : k === 1 ? ldy : tz, h = k === 0 ? p.hx : k === 1 ? p.hy : hz;
    if (Math.abs(d) < 1e-12) { if (o < -h || o > h) return null; continue; }
    let a = (-h - o) / d, b = (h - o) / d; if (a > b) { const q = a; a = b; b = q; } if (a > t0) { t0 = a; ax = k; sg = d > 0 ? -1 : 1; } if (b < t1) t1 = b; if (t0 > t1) return null;
  }
  if (t1 < 0) return null; return t0 < 0 ? { t: 0, ax: -1, sg: 0 } : { t: t0, ax, sg };
}
const DEG = Math.PI / 180;
/* HC-SR04 huzmesi: merkez + 6° halka (6 ışın) + 12° halka (6 ışın) = 13 ışın [yatay sapma, dikey sapma, eksenden açı] */
const US_KONI = (() => { const a = [[0, 0, 0]]; for (let i = 0; i < 6; i++) { const f = i * Math.PI / 3; a.push([6 * DEG * Math.cos(f), 6 * DEG * Math.sin(f), 6 * DEG]); } for (let i = 0; i < 6; i++) { const f = i * Math.PI / 3 + Math.PI / 6; a.push([12 * DEG * Math.cos(f), 12 * DEG * Math.sin(f), 12 * DEG]); } return a; })();
const aciFark = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const ortamIsik = (m) => { const G = m && m.opts && m.opts.gercek; return G && G.ortam_isik ? clamp(+G.ortam_isik || 0, 0, 1) : 0; };
const sesHizi = (m) => { const G = m && m.opts && m.opts.gercek; return G && G.sicaklik_c != null && isFinite(+G.sicaklik_c) ? 331.3 + 0.606 * +G.sicaklik_c : 343; };
const CALKEY = { 'kırmızı': 'kirmizi', 'mavi': 'mavi', 'yeşil': 'yesil', 'beyaz': 'beyaz', 'boş': 'bos', 'robot': 'bos' };
const CAL_COLORS = [['kirmizi', 'Kırmızı yumurta'], ['mavi', 'Mavi yumurta'], ['yesil', 'Yeşil yumurta'], ['beyaz', 'Beyaz zemin / duvar'], ['bos', 'Önü boş']];
const Sensors = {
  calTCS(s, name) {
    const K = s.kalibrasyon; if (!K) return null; const get = (k) => { const a = K[k]; return Array.isArray(a) && a.slice(0, 3).every(v => v !== '' && v != null && isFinite(+v) && +v > 0) ? a.map(Number) : null; };
    let a = name === 'ceza' ? (get('kirmizi') && get('mavi') ? get('kirmizi').map((v, i) => (v + get('mavi')[i]) / 2) : null) : get(CALKEY[name]); if (!a) return null;
    return [a[0], a[1], a[2], a[3] > 0 ? a[3] : Math.min(a[0], a[1], a[2]) * 0.6];
  },
  // modelin bir yüzey için verdiği TCS3200 periyotları [R, G, B, C] (µs)
  tcsModel(s, surf) { const sc = (s.s0 == null && s.s1 == null) ? (s.olcek ?? 20) / 100 : 0.2; const per = (r) => 1e6 / (2 * 60000 * sc * (0.25 + 0.75 * r)); const [R, G, B] = surf.rgb; return [per(R), per(G), per(B), per((R + G + B) / 3 * 1.6)].map(v => Math.round(v)); },
  /* Işın izleme. opts.el: yukarı (+) / aşağı (−) eğim (rad). Dönen d: ışın boyunca gerçek uzaklık; n: çarpılan yüzeyin normali [x,y,z].
     Eğimli ışın zemine çarpabilir (hit 'zemin'). wallTol/eggTol/robotTol: eski tek ışınlı sensörlerin dikey hoşgörüsü (huzmeli sensörler 0 verir). */
  ray(m, rb, x, y, a, z, maxD, opts = {}) {
    const el = opts.el || 0, ce = Math.cos(el), tz = Math.tan(el);
    if (m.rayCast3D) { const r = m.rayCast3D(rb, x, y, z, a, maxD, el); if (r) {
      if (r.hit && r.hit.robot && !r.hit.part) r.hit = { robot: r.hit.robot, part: Sensors.partAt(m, r.hit.robot, x + Math.cos(a) * ce * r.d, y + Math.sin(a) * ce * r.d, z + Math.sin(el) * r.d) };
      if (tz < -1e-9) { const df = -z / tz / ce; if (df < r.d) return { d: df, hit: 'zemin', n: [0, 0, 1] }; } return r; } }
    const F = RULES.FIELD, dx = Math.cos(a), dy = Math.sin(a); let best = maxD * ce, hit = null, n = null;
    if (tz < -1e-9) { const tf = -z / tz; if (tf < best) { best = tf; hit = 'zemin'; n = [0, 0, 1]; } }
    const wTop = RULES.WALL_H + (opts.wallTol ?? 0.01);
    if (z <= wTop || tz < 0) {
      const w = (t, nx, ny) => { if (t >= 0 && t < best) { const h = z + t * tz; if (h <= wTop && h >= -1e-9) { best = t; hit = 'duvar'; n = [nx, ny, 0]; } } };
      if (dx > 1e-9) w((F - x) / dx, -1, 0); if (dx < -1e-9) w(-x / dx, 1, 0); if (dy > 1e-9) w((F - y) / dy, 0, -1); if (dy < -1e-9) w(-y / dy, 0, 1);
    }
    const eTop = RULES.EGG_H + (opts.eggTol ?? 0.012);
    if (z <= eTop || tz < 0) {
      const r = RULES.EGG_R;
      for (const e of m.eggs) { if (e.gone) continue; const ox = e.x - x, oy = e.y - y; const tc = ox * dx + oy * dy; if (tc < -r) continue; const d2 = ox * ox + oy * oy - tc * tc; if (d2 > r * r) continue;
        const hw = Math.sqrt(r * r - d2), t = tc - hw; if (t < 0 || t >= best) continue; const h = z + t * tz;
        if (h <= eTop && h >= 0) { best = t; hit = e; n = [(x + dx * t - e.x) / r, (y + dy * t - e.y) / r, 0]; }
        else if (tz < 0 && h > eTop) { const tt = (eTop - z) / tz; if (tt <= tc + hw && tt < best) { best = tt; hit = e; n = [0, 0, 1]; } } }
    }
    const rTol = opts.robotTol ?? 0.01;
    for (const o of opts.robots || m.robots) { if (o === rb) continue; if (Math.hypot(o.state.x - x, o.state.y - y) > maxD + (o.radius || 0.3)) continue;
      for (const wp of o.cachedParts(m.time)) { if (tz === 0 && (z < wp.p.z0 - rTol || z > wp.p.z1 + rTol)) continue; const q = rayOBB3(x, y, z, dx, dy, tz, wp, rTol); if (q && q.t < best) { best = q.t; hit = { robot: o, part: wp.p }; n = Sensors._kutuNormal(wp, q); } } }
    if (opts.self) for (const wp of rb.worldParts()) { if (wp.p.auto || !wp.p.solid) continue; if (tz === 0 && (z < wp.p.z0 || z > wp.p.z1)) continue; const q = rayOBB3(x, y, z, dx, dy, tz, wp, 0); if (q && q.t > 0.002 && q.t < best) { best = q.t; hit = { self: wp.p }; n = Sensors._kutuNormal(wp, q); } }
    return { d: best / ce, hit, n };
  },
  /* Huzme konisine (yarı açı ha, menzil L) girebilecek robotlar: her ışında bütün parçaları denememek için */
  _koniRobot(m, rb, w, ha, L) { const o = []; for (const r of m.robots) { if (r === rb) continue; const dx = r.state.x - w.x, dy = r.state.y - w.y, d = Math.hypot(dx, dy), R = r.radius || 0.3;
    if (d > L + R) continue; if (d > R && Math.abs(aciFark(Math.atan2(dy, dx) - w.a)) > ha + Math.asin(R / d)) continue; o.push(r); } return o; },
  _kutuNormal(wp, q) { return q.ax === 0 ? [wp.c * q.sg, wp.s * q.sg, 0] : q.ax === 1 ? [-wp.s * q.sg, wp.c * q.sg, 0] : q.ax === 2 ? [0, 0, q.sg] : null; },
  /* 3B ışın izleme sadece "robot" der; çarpma noktasından hangi parça olduğunu bulur (renk → IR yansıtma) */
  partAt(m, o, px, py, pz) { let best = null, bd = 0.012;
    for (const wp of o.cachedParts(m.time)) { const p = wp.p, rx = px - wp.wx, ry = py - wp.wy; const lx = wp.c * rx + wp.s * ry, ly = -wp.s * rx + wp.c * ry;
      const ex = Math.max(0, Math.abs(lx) - p.hx, Math.abs(ly) - p.hy, p.z0 - pz, pz - p.z1); if (ex < bd) { bd = ex; best = p; } } return best; },
  /* HC-SR04 (40 kHz): ~15° koni (13 ışın, yön kazancı −6 dB @ 7,5°); düz duvara geliş açısı ~42°'yi geçen ışından yankı dönmez (aynasal yansıma),
     saha köşeleri köşe yansıtıcıdır (her açıda yankı); yumurta küçük hedeftir (en çok ~0,9 m), robotun girintili yüzeyi ~65°'ye kadar yankı verir.
     En az 2 cm, en çok 4 m. olcum=true (gerçek pulseIn/NewPing) iken gürültü, menzil sınırında kaçan yankı ve başka sensörün sesi (karışma) eklenir;
     ekrana çizim için çağrılınca (olcum yok) RNG harcanmaz, gürültüsüz değer döner. */
  ultrasonic(m, rb, s, olcum) {
    const w = rb.sensorWorld(s), F = RULES.FIELD; let best = null, oran = 0;
    const cosDuvar = Math.cos((s.yansima_aci ?? 42) * DEG), cosRobot = Math.cos(65 * DEG), k0 = 0.6931 / Math.pow((s.huzme_der ?? 7.5) * DEG, 2);
    const op = { wallTol: 0, eggTol: 0, robotTol: 0, el: 0, robots: Sensors._koniRobot(m, rb, w, 16 * DEG, 4.0) };
    for (const [da, de, th] of US_KONI) {
      op.el = de; const r = Sensors.ray(m, rb, w.x, w.y, w.a + da, w.z, 4.0, op);
      if (!r.hit || r.hit === 'zemin') continue; /* zemine sıyırarak çarpan ses geri dönmez */
      const ce = Math.cos(de), ux = Math.cos(w.a + da) * ce, uy = Math.sin(w.a + da) * ce, uz = Math.sin(de);
      const cosI = r.n ? Math.abs(ux * r.n[0] + uy * r.n[1] + uz * r.n[2]) : 1; let Rmax;
      if (r.hit === 'duvar') { Rmax = 4.0; const px = w.x + ux * r.d, py = w.y + uy * r.d, kose = (px < 0.04 || px > F - 0.04) && (py < 0.04 || py > F - 0.04);
        if (!kose && cosI < cosDuvar) Rmax = 0.35 * cosI; } /* aynasal sınırın ötesinde yalnız yüzey pürüzünden dağılan zayıf yankı: çok yakında (60°'de ≲17 cm) */
      else if (r.hit.robot) { Rmax = 3.0; if (cosI < cosRobot) continue; }
      else continue; /* yumurtalar aşağıda tek tek hesaplanır (küçük hedef ışın aralığından kaçmasın) */
      const Reff = Rmax * Math.exp(-k0 * th * th); if (r.d > Reff) continue;
      if (best == null || r.d < best) { best = r.d; oran = r.d / Reff; }
    }
    /* Yumurta: Ø4×2 cm silindir. Yan yüzü her yönden yankı verir (düz üstü ayna gibidir, yankı vermez). Huzmenin içine giren en yakın noktası
       ve o noktanın eksenden açısı (sensör yumurtadan yüksekse aşağı bakma açısı dahil) hesaplanır; arada başka cisim varsa görülmez. */
    const rE = RULES.EGG_R, hE = RULES.EGG_H, zc = clamp(w.z, 0, hE);
    for (const e of m.eggs) { if (e.gone) continue; const ex = e.x - w.x, ey = e.y - w.y, D = Math.hypot(ex, ey); if (D <= rE || D > 0.95) continue;
      const Dh = D - rE, yol = Math.hypot(Dh, w.z - zc); if (best != null && yol >= best) continue;
      const yat = Math.max(0, Math.abs(aciFark(Math.atan2(ey, ex) - w.a)) - Math.asin(rE / D)), dik = Math.atan2(Math.abs(w.z - zc), Dh), th2 = yat * yat + dik * dik;
      if (th2 > (15 * DEG) ** 2) continue; const Reff = 0.9 * Math.exp(-k0 * th2); if (yol > Reff) continue;
      const el = Math.atan2(zc - w.z, Dh), r = Sensors.ray(m, rb, w.x, w.y, Math.atan2(ey, ex), w.z, yol + 0.03, { el, wallTol: 0, eggTol: 0.001, robotTol: 0 });
      if (r.hit && r.hit !== e && r.d < yol - 0.005) continue; best = yol; oran = yol / Reff; }
    if (olcum) {
      if (best != null && oran > 0.85 && RNG() < (oran - 0.85) / 0.15 * 0.5) best = null; /* zayıf yankı: menzil sınırında bazen kaçar */
      best = Sensors._karisma(m, rb, s, w, best);
    }
    if (best == null) return null;
    if (best < 0.02) return olcum ? 0.02 + RNG() * 0.01 : 0.02;
    return olcum ? best + (RNG() + RNG() - 1) * 0.003 + best * 0.004 * (RNG() - 0.5) : best;
  },
  /* Karışma: son 40 ms içinde başka bir HC-SR04 (rakibin ya da kendi robotunun) bu sensöre doğru ses gönderdiyse ve bu sensör ona bakıyorsa,
     doğrudan gelen ses kendi yankısından önce ulaşırsa daha kısa (yanlış) mesafe okunur. */
  _karisma(m, rb, s, w, best) {
    const L0 = m._usPing; if (!L0 || !L0.length) return best; const c = sesHizi(m), k0 = 0.6931 / Math.pow(7.5 * DEG, 2);
    for (const p of L0) { if (p.s === s) continue; const dtp = m.time - p.t; if (dtp < 0 || dtp > 0.04) continue;
      const vx = w.x - p.x, vy = w.y - p.y, L = Math.hypot(vx, vy); if (L < 0.03) continue;
      const a1 = aciFark(Math.atan2(vy, vx) - p.a), a2 = aciFark(Math.atan2(-vy, -vx) - w.a); if (Math.abs(a1) > 15 * DEG || Math.abs(a2) > 15 * DEG) continue;
      if (L > 8 * Math.exp(-k0 * (a1 * a1 + a2 * a2) / 2)) continue;
      const tv = L / c - dtp; if (tv > 0.0002) { const dg = tv * c / 2; if (best == null || dg < best) best = dg; } }
    return best;
  },
  _pingKaydet(m, rb, s) { const w = rb.sensorWorld(s); const L = m._usPing || (m._usPing = []); L.push({ s, x: w.x, y: w.y, a: w.a, t: m.time }); if (L.length > 8) L.shift(); },
  irObstacle(m, rb, s) { if (s._mT === m.time && s._mR === rb) return s._mV; const v = Sensors._ir(m, rb, s); s._mT = m.time; s._mR = rb; s._mV = v; return v; },
  // eski yansıtma tablosu (geri uyumluluk için duruyor; IR modeli irRho kullanır)
  reflect(hit) { if (!hit) return 0; if (hit === 'duvar') return 1; if (hit.kind) return { red: 0.75, blue: 0.5, green: 0.6, penalty: 0.6 }[hit.kind] ?? 0.6;
    if (hit.robot) { const c = hit.part && hit.part.color; if (c && /^#[0-9a-f]{6}$/i.test(c)) { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255); const L = 0.3 * v[0] + 0.55 * v[1] + 0.15 * v[2]; return clamp(0.25 + 0.75 * L, 0.25, 1); } return 0.55; } return 0.7; },
  /* Yakın kızılötesi (850–940 nm) yansıtma oranı: beyaz mat boya/sunta ~0,9 (menzil buna göre ayarlanır), boyalı yumurtalar 0,3–0,6,
     robot parçaları renginin parlaklığına göre (siyah plastik ~0,05). Zemin: beyaz 0,8, renkli köşeler daha az. */
  irRho(m, hit, px, py) { if (!hit) return 0; if (hit === 'duvar') return 0.9;
    if (hit === 'zemin') { const z = m.zoneOf ? m.zoneOf(px, py) : null; return z ? 0.35 : 0.8; }
    if (hit.kind) return { red: 0.6, blue: 0.3, green: 0.4, penalty: 0.45 }[hit.kind] ?? 0.45;
    if (hit.robot) { const c = hit.part && hit.part.color; if (c && /^#[0-9a-f]{6}$/i.test(c)) { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255); const L = 0.3 * v[0] + 0.55 * v[1] + 0.15 * v[2]; return 0.05 + 0.85 * L; } return 0.35; }
    return 0.5; },
  /* Kızılötesi engel sensörü (MZ80/E18-D80NK, FC-51): menzil_cm beyaz yüzeye dik bakarken ayarlanan mesafedir. Alınan ışık ∝ ρ·cos(geliş)/d²
     olduğundan algılama mesafesi = menzil·√(ρ/0,9 · cos(geliş) · huzme kazancı). Huzme ±huzme_der (varsayılan 4°) 5 ışınla örneklenir.
     Karşılaştırıcıda histerezis (varsayılan %12: algıladıktan sonra bırakması için cismin biraz daha uzaklaşması gerekir) ve eşik çevresinde gürültü var.
     Ortam ışığı (gercek.ortam_isik 0–1) menzili kısaltır. Robot kendi parçalarını görmez. */
  _ir(m, rb, s) {
    const w = rb.sensorWorld(s), R = s.range, b = (s.huzme_der ?? 4) * DEG; let oran = Infinity;
    const amb = 1 - 0.25 * ortamIsik(m), op = { wallTol: 0, eggTol: 0, robotTol: 0, el: 0, robots: Sensors._koniRobot(m, rb, w, b * 1.2, R * 1.3) };
    for (let i = 0; i < 5; i++) {
      const da = i === 1 ? b : i === 2 ? -b : 0, de = i === 3 ? b : i === 4 ? -b : 0, g = i ? 0.5 : 1;
      op.el = de; const r = Sensors.ray(m, rb, w.x, w.y, w.a + da, w.z, R * 1.3, op); if (!r.hit) continue;
      const ce = Math.cos(de), ux = Math.cos(w.a + da) * ce, uy = Math.sin(w.a + da) * ce, uz = Math.sin(de);
      const kind = r.hit.kind && !r.hit.robot; /* yumurta yan yüzü silindir: ortalama cos = π/4 */
      const cosI = kind && r.n && r.n[2] < 0.5 ? 0.785 : r.n ? Math.abs(ux * r.n[0] + uy * r.n[1] + uz * r.n[2]) : 1;
      const rho = Sensors.irRho(m, r.hit, w.x + ux * r.d, w.y + uy * r.d);
      const Dmax = R * Math.sqrt(Math.max(0, rho / 0.9 * cosI * g)) * amb; if (Dmax <= 1e-4) continue;
      oran = Math.min(oran, r.d / Dmax);
    }
    let esik = s._irOn ? 1 + (s.histerezis ?? 0.12) : 1;
    if (oran > 0.85 && oran < 1.3) esik *= 1 + (RNG() - 0.5) * 0.06;
    const v = oran <= esik; s._irOn = v; return v;
  },
  surfaceAt(m, x, y) {
    const r = RULES.EGG_R;
    for (const e of m.eggs) { if (e.gone) continue; const dx = x - e.x, dy = y - e.y; if (dx * dx + dy * dy <= r * r) return Sensors.eggSurface(e, x, y); }
    const z = m.zoneOf(x, y); return z ? SURF[z] : SURF.white;
  },
  eggSurface(e, x, y) {
    if (e.kind !== 'penalty') return SURF[e.kind];
    const ang = Math.atan2(y - e.y, x - e.x) - e.phi; if (Math.hypot(x - e.x, y - e.y) < 0.004) return { ir: (SURF.red.ir + SURF.blue.ir) / 2, rgb: SURF.red.rgb.map((v, i) => (v + SURF.blue.rgb[i]) / 2), name: 'ceza' };
    return Math.sin(ang) >= 0 ? SURF.red : SURF.blue;
  },
  /* TCRT5000: ışık lekesi sensör yüksekliğinin ~%30'u yarıçapında; renk sınırında iki yüzeyin karışımını okur (merkez ağırlıklı 5 nokta). */
  tcrt(m, rb, s) { const w = rb.sensorWorld(s); const K = s.kalibrasyon;
    const val = (x, y) => { const sf = Sensors.surfaceAt(m, x, y); const ck = K && K[CALKEY[sf.name]]; return ck != null && ck !== '' && Number.isFinite(+ck) ? +ck : sf.ir; };
    const rs = clamp(0.3 * w.z, 0.0015, 0.01); let v = 2 * val(w.x, w.y) + val(w.x + rs, w.y) + val(w.x - rs, w.y) + val(w.x, w.y + rs) + val(w.x, w.y - rs); v /= 6;
    if (w.z > 0.03) v = v + (1010 - v) * Math.min(1, (w.z - 0.03) / 0.03); return clamp(Math.round(v + (RNG() - 0.5) * 16), 0, 1023); },
  colorTarget(m, rb, s) { return Sensors.colorHit(m, rb, s).surf; },
  /* TCS3200'ün baktığı yüzey ve yüzeye uzaklığı (h, m). Aşağı bakan: sensör yüksekliği (altında yumurta varsa yumurtanın üstüne). */
  colorHit(m, rb, s) {
    const w = rb.sensorWorld(s);
    if ((s.bakis || 'asagi') === 'asagi') { const sf = Sensors.surfaceAt(m, w.x, w.y), r2 = RULES.EGG_R * RULES.EGG_R; const ust = m.eggs.some(e => !e.gone && (e.x - w.x) ** 2 + (e.y - w.y) ** 2 <= r2) ? RULES.EGG_H : 0; return { surf: sf, h: Math.max(0.002, w.z - ust) }; }
    const r = Sensors.ray(m, rb, w.x, w.y, w.a, w.z, s.range, { wallTol: 0 }); if (!r.hit) return { surf: SURF.none, h: Infinity };
    if (r.hit === 'duvar') return { surf: SURF.white, h: r.d }; if (r.hit.robot) return { surf: SURF.robot, h: r.d };
    return { surf: Sensors.eggSurface(r.hit, w.x + Math.cos(w.a) * r.d, w.y + Math.sin(w.a) * r.d), h: r.d };
  },
  /* TCS3200 kendi 4 beyaz LED'iyle aydınlatır: yüzey ~1,2 cm'ye kadar tam sinyal, uzaklaştıkça ~1/(1+((h−1,2)/1,2)²) düşer
     (2,4 cm'de yarı, 3,6 cm'de beşte bir). Eski sürümle aynı kalsın diye 1,2 cm altı değişmez. tcs_ref_cm ile değiştirilebilir. */
  tcsYukseklik(s, h) { const h0 = (s.tcs_ref_cm ?? 1.2) / 100; if (!(h > h0)) return 1; if (!isFinite(h)) return 0; const q = (h - h0) / h0; return 1 / (1 + q * q); },
  tcsPeriod(m, rb, s) {
    const g = (k, def) => k == null ? def : (rb.duty(k) > 0.5 ? 1 : 0);
    /* S0/S1: frekans ölçekleme (L-L kapalı → çıkış yok, L-H %2, H-L %20, H-H %100); S2/S3: filtre (L-L kırmızı, L-H mavi, H-L filtresiz, H-H yeşil) */
    let sc; if (s.s0 == null && s.s1 == null) sc = (s.olcek ?? 20) / 100; else { const S0 = g(s.s0, 1), S1 = g(s.s1, 0); sc = (!S0 && !S1) ? 0 : (!S0 && S1) ? 0.02 : (S0 && !S1) ? 0.2 : 1; }
    if (sc === 0) return null;
    const S2 = g(s.s2, 0), S3 = g(s.s3, 0); const ht = Sensors.colorHit(m, rb, s), tgt = ht.surf;
    const fi = (!S2 && !S3) ? 0 : (!S2 && S3) ? 2 : (S2 && !S3) ? 3 : 1;
    const cal = Sensors.calTCS(s, tgt.name); if (cal) return cal[fi] * (1 + (RNG() - 0.5) * 0.04); /* kalibrasyon gerçek ölçümdür: öncelikli */
    const [R, G, B] = tgt.rgb;
    const rho = (!S2 && !S3) ? R : (!S2 && S3) ? B : (S2 && !S3) ? (R + G + B) / 3 * 1.6 : G;
    /* 0,25: modülün iç sızıntısı + karanlık akım; 0,75·ρ·yükseklik kazancı: LED'den yüzeye yansıyan ışık */
    let sig = 0.25 + 0.75 * rho * Sensors.tcsYukseklik(s, ht.h);
    const amb = ortamIsik(m); /* ortam ışığı: yüzeyden ve yandan sızar, şebeke 100 Hz titreşimiyle dalgalanır; yüzeye çok yakınken modül gölgeler */
    if (amb > 0) sig += amb * (0.12 + 0.6 * rho * Math.min(1, (isFinite(ht.h) ? ht.h : 0.05) / 0.03)) * (1 + 0.25 * Math.sin(2 * Math.PI * 100 * m.time));
    return 1e6 / (2 * 60000 * sc * sig * (1 + (RNG() - 0.5) * 0.04));
  },
  sharp(m, rb, s) { const w = rb.sensorWorld(s); const r = Sensors.ray(m, rb, w.x, w.y, w.a, w.z, 1.5); const d = (r.hit ? r.d : 1.5) * 100; let V = d < 7 ? 2.9 * d / 7 : 27.728 * Math.pow(d, -1.2045); V = clamp(V, 0.3, 3.1); return clamp(Math.round(V / 5 * 1023 + (RNG() - 0.5) * 8), 0, 1023); },
  digital(m, rb, k, rt) {
    for (const s of rb.sensors) {
      if ((s.type === 'IR_ENGEL' || s.type === 'IR' || s.type === 'MZ80') && s.pin === k) { const ob = Sensors.irObstacle(m, rb, s); return (s.ters ? ob : !ob) ? 1 : 0; }
      if (s.type === 'TCRT5000' && (s.dpin === k || (s.pin === k && s.dpin == null))) return Sensors.tcrt(m, rb, s) > (s.esik ?? 500) ? 1 : 0;
      if (s.type === 'BUTON' && s.pin === k) { const d = String(s.deger || 'HIGH').toUpperCase(); return d === 'KIRMIZIDA_HIGH' ? (rb.team === 'red' ? 1 : 0) : d === 'MAVIDE_HIGH' ? (rb.team === 'blue' ? 1 : 0) : (d === 'HIGH' || d === '1') ? 1 : 0; }
      if (s.type === 'TCS3200' && s.out === k) { const per = Sensors.tcsPeriod(m, rb, s); if (per == null) return 0; return Math.floor(rt.t * 1e6 / per) % 2; }
    }
    return null;
  },
  analog(m, rb, k) {
    if (rb.cut && rb.cut.has(k)) return Math.round(300 + (RNG() - 0.5) * 400);
    for (const s of rb.sensors) {
      if (s.type === 'TCRT5000' && s.pin === k) return Sensors.tcrt(m, rb, s);
      if ((s.type === 'SHARP_IR' || s.type === 'GP2Y0A21') && s.pin === k) return Sensors.sharp(m, rb, s);
      if ((s.type === 'IR_ENGEL' || s.type === 'MZ80') && s.pin === k) return Sensors.irObstacle(m, rb, s) ? 40 : 980;
    }
    return null;
  },
  *pulseIn(m, rb, rt, k, state, timeout) {
    const us = rb.sensors.find(s => s.type === 'HC-SR04' && s.echo === k);
    if (us) {
      const u = rt.ultraState[us.trig] || {};
      if (state && u.armed && rt.t - u.at < 0.06) { u.armed = false; const d = Sensors.ultrasonic(m, rb, us, true); Sensors._pingKaydet(m, rb, us); /* yankı yoksa modül ECHO'yu ~38 ms HIGH tutar */ const dur = d == null ? 38000 : d * 2 / sesHizi(m) * 1e6; yield 0.00045; if (dur > timeout) { yield timeout / 1e6; return 0; } yield dur / 1e6; return Math.round(dur); }
      yield timeout / 1e6; return 0;
    }
    const tcs = rb.sensors.find(s => s.type === 'TCS3200' && s.out === k);
    if (tcs) { const per = Sensors.tcsPeriod(m, rb, tcs); const bekleme = per * 2;
      // pulseIn zaman aşımında olmayan bir darbe üretmez: uzun ya da geçersiz periyot 0 döndürür.
      if (!Number.isFinite(per) || per <= 0 || bekleme > timeout) { yield timeout / 1e6; return 0; }
      yield bekleme / 1e6; return Math.round(per); }
    yield timeout / 1e6; return 0;
  },
  readouts(m, rb) {
    return rb.sensors.map(s => {
      let val = '';
      try {
        if (s.type === 'HC-SR04') { const d = Sensors.ultrasonic(m, rb, s); val = d == null ? 'menzil dışı' : (d * 100).toFixed(1) + ' cm'; }
        else if (s.type === 'IR_ENGEL' || s.type === 'MZ80') val = Sensors.irObstacle(m, rb, s) ? 'ENGEL' : 'boş';
        else if (s.type === 'TCRT5000') val = String(Sensors.tcrt(m, rb, s));
        else if (s.type === 'TCS3200') val = Sensors.colorTarget(m, rb, s).name;
        else if (s.type === 'SHARP_IR') val = String(Sensors.sharp(m, rb, s));
        else if (s.type === 'BUTON') val = Sensors.digital(m, rb, s.pin, { t: 0 }) ? 'HIGH' : 'LOW';
      } catch (e) { val = '?'; }
      return { name: s.name, val };
    });
  },
};

// =====================================================================================
//                                  MAÇ (2B fizik motoru)
// =====================================================================================
// Zemin her yerde aynı kaygan değildir (toz, el izi, sunta dokusu): ±%8 yumuşak değişen sürtünme alanı
// Hava durgun kabul edilir. Sürükleme itkisi hızın ters yönündedir.
function airImpulse(rb, vx, vy, dt) {
  const speed = Math.hypot(vx, vy);
  const f = Math.min(rb.mass, 0.5 * 1.2 * rb.dragArea * speed * dt);
  return { x: -vx * f, y: -vy * f };
}
function floorMu(m, x, y) { if (!m || !m.field || m.opts.gercek && m.opts.gercek.kusur === false) return 1; const s = (m.field.seed | 0) * 0.37;
  return 1 + 0.045 * Math.sin(x * 7.1 + s) * Math.cos(y * 5.3 - s * 0.7) + 0.035 * Math.sin((x + y) * 13.7 + s * 1.9); }
// Kalibrasyon: dönüş direnci (>0 yavaşlatır) ya da dönüş kolaylığı (<0, tekerlerin izin verdiği hızı geçmez). Açısal hız değişimini döndürür.
function calibYaw(rb, w, dt) {
  const c = rb.calib.donus, a = c * rb.mass * RULES.G * rb.track / 2 * dt / rb.inertia;
  if (c > 0) return Math.abs(w) < 1e-6 ? 0 : -Math.sign(w) * Math.min(Math.abs(w), a);
  const v = (sd) => ((rb.wheelInfo[sd] || {}).rpm || 0) * 2 * Math.PI / 60 * rb.wheelR; const wk = (v('R') - v('L')) / rb.track;
  if (Math.abs(wk) < 0.05 || Math.sign(wk) * w >= Math.abs(wk)) return 0; return Math.sign(wk) * Math.min(-a, Math.abs(wk - w));
}
/* ===================== ORTAK LASTİK + MOTOR ÇÖZÜCÜSÜ (V4.12) — 2B ve 3B aynı fonksiyonu kullanır =====================
   Her tekerin kendi dönüş hızı (w, rad/s, teker mili) vardır. Temas noktasında kayma hızı vektörü
     s = (teker noktasının ileri hızı − w·r , yanal hız)
   tek bir örtük (impuls) çözümle sıfırlanmaya çalışılır; gereken kuvvet sürtünme dairesini (μs·N) aşarsa teker kayar ve
   kuvvet μk(kayma hızı)·N'ye iner (Stribeck: yavaş kaymada μs'ye yakın, hızlı kaymada μk). Böylece:
   ileri itiş ile yana tutunma aynı daireyi paylaşır, 4 tekerli robotun yerinde dönerken tekerlerin yana sürtmesi kendiliğinden çıkar,
   motor teker hızına göre tork verir (zemine göre değil): patinajda teker hızlanır, frende kilitlenir.
   Motor örtük çözülür (kararlı): w ← (J·w + dt·kd·w_hedef) / (J + dt·kd); kd = tork/devir eğimi (sürüşte), frende kd·doluluk.
   P: düzlemsel gövde vekili {vx, vy, w, m, I}. C: temaslar [{key, side, ai, rx, ry, fx, fy, N, fm}] (rx, ry: ağırlık merkezinden temas noktası, dünya ekseni). */
const LASTIK = { vStribeck: 0.03, tekrar: 8, tauOran: 0.15 /* motor elektrik zaman sabiti L/R ≈ 0,3 ms ÷ PWM periyodu (490 Hz ≈ 2 ms) */ };
function lastikCoz(rb, P, C, dt) {
  const M = rb.motor, k = M.tStall / M.w0, r = rb.wheelR, T = rb._tek || (rb._tek = {});
  const Jw = (M.jRefl || 0) + 0.5 * 0.045 * r * r + 1e-7;
  const sv = {}; const gerilim = (sd) => sv[sd] || (sv[sd] = rb.sideVoltage(sd));
  for (const c of C) {
    const t = T[c.key] || (T[c.key] = { w: ((P.vx - P.w * c.ry) * c.fx + (P.vy + P.w * c.rx) * c.fy) / r, F: 0, Fl: 0, kayma: 0 });
    const { V, mode, duty, sonum } = gerilim(c.side); let kd = 0, wt = 0;
    if (mode === 'drive') { kd = k * (rb.kusur ? rb.kusur.tork[c.side] : 1); wt = (V / M.vNom) * M.w0;
      /* hızlı sönüm (L298N EN-PWM vb.): akım sadece PWM'in açık anında akar ve kapalı anda hemen söner. Motor tam gerilimi kısa süre görür:
         tork ≈ f(d)·k·(tam gerilimdeki devir − w). Yükte yavaş, boşta hızlı; düşük PWM'de akım yükselemediği için kalkış zorlaşır. */
      const d = duty ?? 1; if (sonum === 'hizli' && d > 0 && d < 0.999) { const a = LASTIK.tauOran; const f = Math.max(0, d - a * (1 - Math.exp(-d / a)) * (1 - d)); wt /= d; kd *= f; c.hizli = true; } } else if (mode === 'brake') kd = k * Math.max(duty ?? 1, 0.05);
    c.t = t; c.Jp = Jw + kd * dt; c.mode = mode; c.V = V;
    t.w = (Jw * t.w + dt * kd * wt) / c.Jp;
    if (mode === 'drive') { const tau = kd * (wt - t.w), Im = M.iStall * Math.min(1.2, Math.abs(tau) / M.tStall); rb._Iacc = (rb._Iacc || 0) + Im * (c.hizli ? 1 : (duty ?? 1)); c.tau = tau; c.Im = Im; } else { c.tau = mode === 'brake' ? -kd * t.w : 0; c.Im = 0; }
    /* redüktör sürtünmesi + lastiğin yuvarlanma direnci: teker milini yavaşlatan Coulomb torku (sıfırı geçmez) */
    const dw = (M.tFric + rb.crr * c.N * r) * dt / c.Jp; t.w = Math.abs(t.w) <= dw ? 0 : t.w - Math.sign(t.w) * dw;
    c.jf = 0; c.jl = 0;
  }
  const muS = rb.muS, muK = rb.muK, vS = LASTIK.vStribeck;
  for (let it = 0; it < LASTIK.tekrar; it++) for (const c of C) {
    if (c.N <= 0) continue; const t = c.t;
    const pvx = P.vx - P.w * c.ry, pvy = P.vy + P.w * c.rx; const sf = pvx * c.fx + pvy * c.fy - t.w * r, sl = -pvx * c.fy + pvy * c.fx;
    const crf = c.rx * c.fy - c.ry * c.fx, crl = c.rx * c.fx + c.ry * c.fy; /* r × f ve r × l (l = (−fy, fx)) */
    const Wff = 1 / P.m + crf * crf / P.I + r * r / c.Jp, Wll = 1 / P.m + crl * crl / P.I, Wfl = crf * crl / P.I, det = Wff * Wll - Wfl * Wfl;
    const df = -(Wll * sf - Wfl * sl) / det, dl = -(-Wfl * sf + Wff * sl) / det;
    let nf = c.jf + df, nl = c.jl + dl; const mag = Math.hypot(nf, nl), lim = muS * c.fm * c.N * dt;
    if (mag > lim) { /* kayıyor: kinetik sürtünme kayma hızının tam tersi yönünde (Coulomb); bir bileşende kaymayı ters çevirecek kadar ileri gitme (hafif teker milinde titreşmesin) */
      const ks = Math.hypot(sf, sl); const mu = muK + (muS - muK) * Math.exp(-(ks / vS) * (ks / vS)); const Fm = mu * c.fm * c.N * dt;
      let tf, tl; if (ks > 1e-5) { tf = -sf / ks * Fm; tl = -sl / ks * Fm; } else { tf = nf / mag * Fm; tl = nl / mag * Fm; }
      const kes = (hedef, eski, statik) => statik >= eski ? Math.min(Math.max(hedef, Math.min(eski, statik)), Math.max(eski, statik)) : Math.max(Math.min(hedef, Math.max(eski, statik)), Math.min(eski, statik));
      nf = kes(tf, c.jf, nf); nl = kes(tl, c.jl, nl); }
    const ef = nf - c.jf, el = nl - c.jl; c.jf = nf; c.jl = nl;
    const jx = ef * c.fx - el * c.fy, jy = ef * c.fy + el * c.fx; P.vx += jx / P.m; P.vy += jy / P.m; P.w += (c.rx * jy - c.ry * jx) / P.I; t.w -= ef * r / c.Jp;
  }
  const Iy = rb._Iyan || (rb._Iyan = { L: 0, R: 0 }); Iy.L = 0; Iy.R = 0; for (const c of C) Iy[c.side] += c.Im || 0;
  for (const c of C) { const t = c.t; t.F = c.jf / dt; t.Fl = c.jl / dt; const pvx = P.vx - P.w * c.ry, pvy = P.vy + P.w * c.rx; t.kayma = Math.hypot(pvx * c.fx + pvy * c.fy - t.w * r, -pvx * c.fy + pvy * c.fx); t.N = c.N; }
  return C;
}
/* Teker yükleri: duruşta ağırlık dağılımı + ivmeden doğan yük aktarımı (ağırlık merkezi yüksekliği h).
   İleri ivmede arka tekerlere, dönüşte dış tekerlere yük biner; bir teker yükü sıfıra inerse o teker havalanmış demektir (devrilme uyarısı). */
function tekerYukleri(rb, aF, aL) {
  const g = RULES.G, m = rb.mass, h = Math.max(0.005, rb.comZ || 0.05), NA = rb.axles.length, out = {};
  const Wt = m * g * rb.loadFrac;
  /* ileri-geri: 4 tekerde iki dingil arasında; 2 teker + sarhoşta tekerler ile sarhoş arasında (ivmede arka/öne) */
  let dLong = 0; if (NA > 1) dLong = m * aF * h / Math.max(0.03, rb.axles[0] - rb.axles[1]);
  let dCast = 0; if (rb.caster) dCast = m * aF * h / Math.max(0.03, Math.abs(rb.wheelX - rb.caster.x)) * Math.sign(rb.wheelX - rb.caster.x);
  const dLat = m * aL * h / Math.max(0.03, rb.track); /* sola ivme (aL > 0) → sağ tekerlere yük */
  let havada = false;
  for (let ai = 0; ai < NA; ai++) for (const [sd, sy] of [['L', 1], ['R', -1]]) {
    let N = (Wt - dCast) * rb.axleLoad[ai] / 2 + (NA > 1 ? (ai === 0 ? -dLong / 2 : dLong / 2) : 0) - sy * dLat / NA;
    if (N < 0) { havada = true; N = 0; } out[sd + ai] = N; }
  return { N: out, havada };
}
/* Tek yönlü kapakçık: d = yumurta merkezinin kapakçık düzleminden 'dışarı' yönündeki uzaklığı.
   Yumurta tamamen içeri geçince (d < −(r + kalınlık/2)) 'içeride' işaretlenir ve o andan sonra kapakçıkla çarpışır (dışarı çıkamaz).
   Tam geçmeden çarpışmayı açmak, kapakçığın içine gömülü yumurtayı sertçe itip robotu yalpalatıyordu. */
function tekYonIceride(e, rb, p, d) {
  const k = rb.team; e._ty = e._ty || {};
  if (d < -(RULES.EGG_R + p.hx * 0.5 + 0.002)) e._ty[k] = true;
  else if (d > RULES.EGG_R + p.hx + 0.01) e._ty[k] = false;
  return !!e._ty[k];
}
class Match {
  constructor(opts) {
    this.opts = opts || {}; const S = this.opts.saha || {};
    this.field = {
      eggMass: (S.yumurta_kutle_g || 25) / 1000, muEggFloor: S.mu_yumurta_zemin ?? 0.35, muRobotEgg: S.mu_robot_yumurta ?? 0.3, muWall: S.mu_duvar ?? 0.4,
      eRobotEgg: 0.2, eWall: 0.15, seed: S.tohum ?? 2026, refereeCollect: S.hakem_toplar ?? true,
      colors: Object.assign({ zemin: '#f6f5f1', kirmizi: '#c1121c', mavi: '#25356b', duvar: '#e2e2dc' }, S.renkler || {}),
    };
    this.rules = RULESETS[this.opts.kural] || RULESETS['2026']; this.ruleKey = RULESETS[this.opts.kural] ? this.opts.kural : '2026';
    this.field.colors.yesil = this.field.colors.yesil || '#2f8f46';
    const F = RULES.FIELD, Z = RULES.ZONE;
    this.zones = [{ kind: 'red', x0: 0, y0: 0, x1: Z, y1: Z }, { kind: 'blue', x0: F - Z, y0: F - Z, x1: F, y1: F }];
    if (this.rules.yesil) this.zones.push(this.opts.yesil_kose === 'sol_ust' ? { kind: 'green', x0: 0, y0: F - Z, x1: Z, y1: F } : { kind: 'green', x0: F - Z, y0: 0, x1: F, y1: Z });
    this.startPoses = this.opts.startPoses || {};
    this.reset();
  }
  get dt() { return 0.001; }
  get engineName() { return '2B'; }
  get matchTime() { return this.rules.sure; }
  isOver() { return this.time >= this.matchTime; }
  defaultPose(team) { const F = RULES.FIELD; return team === 'red' ? { x: 0.25, y: 0.25, th: Math.PI / 4 } : { x: F - 0.25, y: F - 0.25, th: Math.PI * 5 / 4 }; }
  reset() {
    this._rng = mulberry32(((this.field.seed | 0) * 7919 + 17) | 0);
    this.time = 0; this.ended = false; this.banked = { red: [], blue: [], green: [] }; this.firstDrop = null; this.events = [];
    this.placeEggs();
    this.robots = [];
    for (const team of ['red', 'blue']) { const p = (this.opts.profiles || {})[team]; if (!p) continue; const rb = new Robot(p, team, this); rb.reset(this.startPoses[team] || this.defaultPose(team));
      const G = this.opts.gercek || {}; const fark = (G.motor_farki ?? 0) / 100; rb.gain = { L: 1, R: 1 - fark };
      // Üretim kusurları (her robota sabit, tohumlu): motorlar ve teker çapları birebir aynı olmaz → aynı PWM'de bile hafif sapar
      if (G.kusur !== false) { const rr = mulberry32(((this.field.seed | 0) * 131 + (team === 'red' ? 7 : 13)) | 0); const j = () => (rr() - 0.5) * 2; rb.gain.L *= 1 + 0.025 * j(); rb.gain.R *= 1 + 0.025 * j(); rb.kusur = { tork: { L: 1 + 0.04 * j(), R: 1 + 0.04 * j() } }; } else rb.kusur = null; const lvl = clamp((G.pil ?? 100) / 100, 0, 1); rb.battery.soc = lvl; rb.battery.V = rb.battery.bos + (rb.battery.dolu - rb.battery.bos) * lvl; rb.batFactor = rb.battery.V / rb.driver.vBat; rb._Iacc = 0; rb.cut = new Set(G.kesik && G.kesik[team] || []);
      this.robots.push(rb); }
    if (this.afterReset) this.afterReset();
  }
  placeEggs() {
    const oz = (this.opts.saha || {}).ozel; if (Array.isArray(oz)) { const F = RULES.FIELD, r = RULES.EGG_R; this.eggs = oz.filter(o => ['red', 'blue', 'green', 'penalty'].includes(o.kind)).map((o, i) => ({ id: i, kind: o.kind, x: clamp(+o.x, r, F - r), y: clamp(+o.y, r, F - r), vx: 0, vy: 0, phi: i * 1.7, still: 0, gone: false, z: RULES.EGG_H / 2 })); return; }
    const rnd = mulberry32(this.field.seed | 0), F = RULES.FIELD, Z = RULES.ZONE; const eggs = [], kinds = [];
    for (let i = 0; i < 10; i++) kinds.push('red'); for (let i = 0; i < 10; i++) kinds.push('blue'); if (this.rules.ceza) kinds.push('penalty'); for (let i = 0; i < this.rules.yesil; i++) kinds.push('green');
    for (const k of kinds) for (let tries = 0; tries < 2000; tries++) {
      const x = 0.06 + rnd() * (F - 0.12), y = 0.06 + rnd() * (F - 0.12);
      if (this.zones.some(zn => x > zn.x0 - 0.1 && x < zn.x1 + 0.1 && y > zn.y0 - 0.1 && y < zn.y1 + 0.1)) continue; if (eggs.some(e => Math.hypot(e.x - x, e.y - y) < 0.09)) continue;
      eggs.push({ id: eggs.length, kind: k, x, y, vx: 0, vy: 0, phi: rnd() * Math.PI * 2, still: 0, gone: false, z: RULES.EGG_H / 2 }); break;
    }
    this.eggs = eggs;
  }
  compileAll() { const errs = []; for (const rb of this.robots) for (const e of rb.compile()) errs.push(Object.assign({ robot: rb.name, team: rb.team }, e)); return errs; }
  robotByTeam(t) { return this.robots.find(r => r.team === t); }
  updateServos(rb, dt, cmdStore) {
    for (const sv of rb.servos) {
      const tgt = rb.servoTarget(sv.pin); const cur = cmdStore[sv.pin] ?? sv.angle;
      if (tgt == null) { if (cmdStore === rb.servoAng) rb.servoVel[sv.pin] = 0; continue; }
      /* V4.12 hobi servosu: ölü bant (~1°; hedef bu kadar az değişirse kıpırdamaz), hedefe son ~8°'de yavaşlayarak yaklaşır (iç P denetleyici) */
      const e = tgt - cur, st = sv._st || (sv._st = { hareket: false }); if (!st.hareket && Math.abs(e) < 1) { if (cmdStore === rb.servoAng) rb.servoVel[sv.pin] = 0; continue; }
      const v = Math.min(sv.speed, Math.abs(e) * sv.speed / 8 + 20), md = v * dt, d = clamp(e, -md, md); st.hareket = Math.abs(e - d) > 0.3;
      cmdStore[sv.pin] = cur + d; if (cmdStore === rb.servoAng) rb.servoVel[sv.pin] = d / dt;
    }
  }
  stepStats(rb, dt) {
    const st = rb.stats, wi = rb.wheelInfo; const driving = Math.abs(wi.L.V) > 1 || Math.abs(wi.R.V) > 1;
    if (driving) { st.driveT += dt; if (wi.L.slip || wi.R.slip) st.slipT += dt; const sp = Math.hypot(rb.state.vx, rb.state.vy), w = Math.abs(rb.state.w); if (sp < 0.01 && w < 0.1) st.stuckT += dt; }
    st.maxTilt = Math.max(st.maxTilt, rb.state.tilt || 0);
    const M = rb.motor; let I = 0.12; for (const k of ['L', 'R']) { const w = wi[k]; if (w.mode === 'drive' || w.mode === 'brake') { const tau = Math.abs(w.F || 0) * rb.wheelR; I += 0.08 + M.iStall * Math.min(1.5, tau / M.tStall); } }
    I += 0.15 * Object.values(rb.servoVel || {}).filter(v => Math.abs(v) > 1).length;
    st.amp += I * dt; st.ampT += dt; st.ampPeak = Math.max(st.ampPeak, I); st.mAh += I * dt / 3.6;
  }
  useRng() { RNG = this._rng || (this._rng = mulberry32(((this.field.seed | 0) * 7919 + 17) | 0)); }
  step(dt) {
    this.useRng();
    for (const rb of this.robots) rb.runPrograms(this.time);
    for (const rb of this.robots) { this.updateServos(rb, dt, rb.servoAng); this.drive2D(rb, dt);
      const j = airImpulse(rb, rb.state.vx, rb.state.vy, dt);
      rb.applyImp(0, 0, j.x, j.y);
    }
    const E = this.field, g = RULES.G;
    for (const rb of this.robots) { const s = rb.state; s.x += s.vx * dt; s.y += s.vy * dt; s.th += s.w * dt; }
    for (const e of this.eggs) { if (e.gone) continue; const sp = Math.hypot(e.vx, e.vy); if (sp > 0) { const dv = Math.min(sp, E.muEggFloor * g * dt); e.vx -= e.vx / sp * dv; e.vy -= e.vy / sp * dv; } e.x += e.vx * dt; e.y += e.vy * dt; }
    for (let it = 0; it < 3; it++) { for (const rb of this.robots) { rb._wp = rb.worldParts(); this.collideRobotWalls(rb); this.collideRobotEggs(rb); } this.collideRobots(); this.collideEggsWalls(); this.collideEggs(); }
    for (const rb of this.robots) rb._wp = null;
    this.time += dt; this.afterStep(dt);
  }
  // İç hazne: ağızdaki yumurtayı servo açısına göre bölmeye alır / dışarı atar; bölme kapağı açılınca bırakır
  servoNow(rb, k) { const st = rb.servoCmd || rb.servoAng; const v = st && st[k]; if (v != null) return v; const sv = rb.servos.find(s => s.pin === k); return sv ? sv.angle : null; }
  hopper(dt) {
    for (const rb of this.robots) { const Hz = rb.hazne; if (!Hz) continue; const s = rb.state, c = Math.cos(s.th), n = Math.sin(s.th);
      const inR = (k, r) => { const a = this.servoNow(rb, k); return a != null && a >= r.min && a <= r.max; };
      const toW = (lx, ly) => [s.x + c * lx - n * ly, s.y + n * lx + c * ly];
      for (const e of this.eggs) { if (e.gone) continue; const dx = e.x - s.x, dy = e.y - s.y; const lx = c * dx + n * dy, ly = -n * dx + c * dy;
        if (lx < Hz.agiz.x0 || lx > Hz.agiz.x1 || ly < Hz.agiz.y0 || ly > Hz.agiz.y1) continue;
        const k = Hz.kurallar.find(k => inR(k.servo, k.r) && (!k.ve || inR(k.ve.servo, k.ve.r))); if (!k) continue;
        if (k.hedef === 'disari') { const [wx, wy] = toW(Hz.disari.x, Hz.disari.y); const L = Math.hypot(Hz.disari.x, Hz.disari.y) || 1; this.placeEgg(e, wx, wy, (c * Hz.disari.x - n * Hz.disari.y) / L * Hz.disari.v, (n * Hz.disari.x + c * Hz.disari.y) / L * Hz.disari.v); e.toucher = rb.team; this.events.push({ t: this.time, txt: `${rb.name}: ağızdaki yumurtayı dışarı attı` }); continue; }
        const bm = Hz.bolmeler.find(b => b.ad === k.hedef); if (!bm) continue;
        if (bm.icerik.length >= bm.kap) { if (!bm._doluT || this.time - bm._doluT > 3) { bm._doluT = this.time; this.events.push({ t: this.time, txt: `${rb.name}: '${bm.ad}' bölmesi dolu (${bm.kap}), yumurta ağızda kaldı` }); } continue; }
        this.storeEgg(e, rb, bm); this.events.push({ t: this.time, txt: `${rb.name}: yumurta '${bm.ad}' bölmesine alındı (${bm.icerik.length}/${bm.kap})` });
      }
      for (const bm of Hz.bolmeler) { if (!bm.icerik.length || bm.kapak == null || !inR(bm.kapak, bm.r) || this.time - bm.sonCikis < bm.aralik / 1000) continue;
        const e = bm.icerik.shift(); bm.sonCikis = this.time; const [wx, wy] = toW(bm.cx, bm.cy); const L = Math.hypot(bm.cx, bm.cy) || 1;
        this.placeEgg(e, wx, wy, (c * bm.cx - n * bm.cy) / L * 0.15, (n * bm.cx + c * bm.cy) / L * 0.15); e.toucher = rb.team; e.stored = null; this.events.push({ t: this.time, txt: `${rb.name}: '${bm.ad}' bölmesinden yumurta bıraktı` }); }
    }
  }
  storeEgg(e, rb, bm) { e.gone = true; e.stored = { team: rb.team, bolme: bm.ad }; e.vx = e.vy = 0; bm.icerik.push(e); }
  placeEgg(e, x, y, vx, vy) { const F = RULES.FIELD, r = RULES.EGG_R; e.x = clamp(x, r, F - r); e.y = clamp(y, r, F - r); e.vx = vx; e.vy = vy; e.gone = false; e.still = 0; e.stored = null; }
  // Pil: açık devre gerilimi şarja göre düşer, çekilen akım iç dirençte gerilim kaybettirir (motorlar zorlanınca gerilim çöker)
  updateBattery(rb, dt) { const B = rb.battery; if (!B) return; const I = (rb._Iacc || 0) + 0.12 * (rb.boards ? rb.boards.length : 1); rb._Iacc = 0;
    B.I = B.I * 0.7 + I * 0.3; B.soc = Math.max(0, B.soc - B.I * dt / 3.6 / B.mAh); B.usedAh += B.I * dt / 3600;
    const voc = B.bos + (B.dolu - B.bos) * B.soc; B.V = Math.max(0, voc - B.I * B.rIc); B.Imax = Math.max(B.Imax, B.I); B.Vmin = Math.min(B.Vmin, B.V);
    rb.batFactor = B.V / rb.driver.vBat;
    if (B.V < B.nom * 0.68 && !rb._brownWarn) { rb._brownWarn = true; this.events.push({ t: this.time, txt: `${rb.name}: pil gerilimi ${B.V.toFixed(1)} V'a düştü (${B.I.toFixed(1)} A çekiliyor) — Arduino resetlenebilir, motorlar güçsüz kalır` }); } }
  afterStep(dt) {
    for (const rb of this.robots) this.updateBattery(rb, dt);
    if (this.rules.ledCeza) for (const rb of this.robots) { if (rb.ledColor() === rb.team) { rb.ledOffT = 0; rb.ledPenActive = false; } else { rb.ledOffT = (rb.ledOffT || 0) + dt; if (rb.ledOffT > 5 && !rb.ledPenActive) { rb.ledPenActive = true; rb.ledPens = (rb.ledPens || 0) + 1; this.events.push({ t: this.time, txt: `${rb.name}: köşe LED'i 5 sn'den uzun yanmadı → −10 ceza` }); } } }
    for (const rb of this.robots) { const s = rb.state; this.stepStats(rb, dt); if (rb.trail.length === 0 || this.time - rb.trail[rb.trail.length - 1][2] > 0.05) { rb.trail.push([s.x, s.y, this.time, s.th]); if (rb.trail.length > 4000) rb.trail.shift(); } }
    this.hopper(dt);
    this.referee(dt);
  }
  drive2D(rb, dt) {
    const s = rb.state, g = RULES.G; const c = Math.cos(s.th), n = Math.sin(s.th), fx = c, fy = n;
    /* ivme (bir önceki adımdan, süzülmüş) → yük aktarımı */
    const v0 = rb._vPrev || [s.vx, s.vy]; const ax = (s.vx - v0[0]) / dt, ay = (s.vy - v0[1]) / dt; rb._vPrev = null;
    const aLim = 1.5 * g; rb._aF = clamp((rb._aF || 0) * 0.8 + (ax * fx + ay * fy) * 0.2, -aLim, aLim); rb._aL = clamp((rb._aL || 0) * 0.8 + (-ax * fy + ay * fx) * 0.2, -aLim, aLim);
    const Y = tekerYukleri(rb, rb._aF, rb._aL); rb.havada = Y.havada;
    const C = []; const NA = rb.axles.length;
    for (let ai = 0; ai < NA; ai++) for (const [side, sy] of [['L', 1], ['R', -1]]) {
      const wxL = rb.axles[ai], wyL = sy * rb.track / 2, rx = c * wxL - n * wyL, ry = n * wxL + c * wyL;
      C.push({ key: side + ai, side, ai, rx, ry, fx, fy, N: Y.N[side + ai], fm: floorMu(this, s.x + rx, s.y + ry) });
    }
    const P = { vx: s.vx, vy: s.vy, w: s.w, m: rb.mass, I: rb.inertia }; lastikCoz(rb, P, C, dt); s.vx = P.vx; s.vy = P.vy; s.w = P.w;
    for (const side of ['L', 'R']) { const cs = C.filter(q => q.side === side); const wi = rb.wheelInfo[side];
      wi.V = cs[0].V; wi.F = cs.reduce((a, q) => a + q.t.F, 0); wi.slip = cs.some(q => q.t.kayma > 0.03); wi.rpm = cs.reduce((a, q) => a + q.t.w, 0) / cs.length * 60 / (2 * Math.PI); wi.mode = cs[0].mode; wi.spin = (wi.spin || 0) + wi.rpm * 2 * Math.PI / 60 * dt;
      (rb._Fw || (rb._Fw = {})); for (const q of cs) rb._Fw[q.key] = q.t.F; }
    const Nc = Math.max(0, rb.mass * g * (1 - rb.loadFrac) + (rb.caster ? rb.mass * rb._aF * Math.max(0.005, rb.comZ || 0.05) / Math.max(0.03, Math.abs(rb.wheelX - rb.caster.x)) * Math.sign(rb.wheelX - rb.caster.x) : 0));
    if (rb.caster && Nc > 0) { const rx = c * rb.caster.x - n * rb.caster.y, ry = n * rb.caster.x + c * rb.caster.y; const [qx, qy] = rb.pointVel(rx, ry); const sp = Math.hypot(qx, qy);
      if (rb.caster.tip === 'sarhos') {
        // döner (sarhoş) teker: tekerin yönü harekete geç döner; ters yöne geçerken robotu yana iter (gerçek robotlardaki "kuyruk sallama")
        const C = rb.caster; if (C.phi == null) C.phi = s.th; const hx = Math.cos(C.phi), hy = Math.sin(C.phi); const vAlong = qx * hx + qy * hy, vLat = -qx * hy + qy * hx;
        if (sp > 0.005) C.phi += clamp(vLat / Math.max(0.004, C.trail), -40, 40) * dt; // tekerin dönme ekseni ile değme noktası arası (trail) kadar geride kalır
        const lx2 = -Math.sin(C.phi), ly2 = Math.cos(C.phi); const jl = clamp(-vLat / rb.invMass(rx, ry, lx2, ly2), -0.6 * Nc * dt, 0.6 * Nc * dt); rb.applyImp(rx, ry, jl * lx2, jl * ly2);
        const ja = -Math.sign(vAlong) * Math.min(C.crr * Nc * dt, Math.abs(vAlong) / rb.invMass(rx, ry, hx, hy)); rb.applyImp(rx, ry, ja * hx, ja * hy);
      } else if (sp > 1e-6) { const ux = qx / sp, uy = qy / sp; const j = Math.min(rb.caster.crr * Nc * dt, sp / rb.invMass(rx, ry, ux, uy)); rb.applyImp(rx, ry, -j * ux, -j * uy); } }
    if (rb.calib && rb.calib.donus) s.w += calibYaw(rb, s.w, dt);
    rb._vPrev = [s.vx, s.vy];
  }
  collideRobotWalls(rb) {
    const F = RULES.FIELD, s = rb.state, E = this.field; const push = [0, 0, 0, 0]; let hit = false;
    const R0 = rb.radius || 0.3; if (s.x > R0 && s.y > R0 && s.x < F - R0 && s.y < F - R0) return;
    for (const wp of rb._wp || rb.worldParts()) {
      if (!wp.p.solid || wp.p.z0 >= RULES.WALL_H) continue;
      for (const [cx, cy] of wp.corners) for (const [h, nx, ny, depth, idx] of [[cx < 0, 1, 0, -cx, 0], [cx > F, -1, 0, cx - F, 1], [cy < 0, 0, 1, -cy, 2], [cy > F, 0, -1, cy - F, 3]]) {
        if (!h) continue; hit = true; const rx = cx - s.x, ry = cy - s.y; let [vx, vy] = rb.pointVel(rx, ry);
        if (wp.piv && wp.wS) { vx += -wp.wS * (cy - wp.piv[1]); vy += wp.wS * (cx - wp.piv[0]); }
        const vn = vx * nx + vy * ny;
        if (vn < 0) { const j = -(1 + E.eWall) * vn / rb.invMass(rx, ry, nx, ny); rb.applyImp(rx, ry, j * nx, j * ny); const tx = -ny, ty = nx; const [a, b] = rb.pointVel(rx, ry); const vt = a * tx + b * ty; const jt = clamp(-vt / rb.invMass(rx, ry, tx, ty), -E.muWall * j, E.muWall * j); rb.applyImp(rx, ry, jt * tx, jt * ty); }
        push[idx] = Math.max(push[idx], depth);
      }
    }
    s.x += push[0] - push[1]; s.y += push[2] - push[3];
    if (hit) { if (!rb._wallHitT || this.time - rb._wallHitT > 0.4) rb.stats.wallHits++; rb._wallHitT = this.time; }
  }
  collideRobotEggs(rb) {
    const s = rb.state, E = this.field, r = RULES.EGG_R, me = E.eggMass, F = RULES.FIELD; const parts = rb._wp || rb.worldParts();
    for (const e of this.eggs) {
      if (e.gone) continue; if (Math.abs(e.x - s.x) > (rb.radius || 0.3) + 0.03 || Math.abs(e.y - s.y) > (rb.radius || 0.3) + 0.03) continue;
      for (const wp of parts) {
        const p = wp.p; if (!p.solid || p.z0 >= RULES.EGG_H) continue; const dx = e.x - wp.wx, dy = e.y - wp.wy; if (dx * dx + dy * dy > (p.hx + p.hy + r) ** 2) continue;
        if (p.tekYon) { const ct = Math.cos(s.th), st = Math.sin(s.th); if (!tekYonIceride(e, rb, p, dx * (ct * p.tekYon[0] - st * p.tekYon[1]) + dy * (st * p.tekYon[0] + ct * p.tekYon[1]))) continue; } /* dış taraftaki yumurta kapakçığı itip geçer */
        const lxx = wp.c * dx + wp.s * dy, lyy = -wp.s * dx + wp.c * dy; const qx = clamp(lxx, -p.hx, p.hx), qy = clamp(lyy, -p.hy, p.hy);
        const ddx = lxx - qx, ddy = lyy - qy; const dist = Math.hypot(ddx, ddy); if (dist >= r) continue;
        let nlx, nly, pen, cqx = qx, cqy = qy;
        if (dist > 1e-9) { nlx = ddx / dist; nly = ddy / dist; pen = r - dist; } else { const px = p.hx - Math.abs(lxx), py = p.hy - Math.abs(lyy); if (px < py) { nlx = Math.sign(lxx) || 1; nly = 0; pen = px + r; cqx = nlx * p.hx; } else { nlx = 0; nly = Math.sign(lyy) || 1; pen = py + r; cqy = nly * p.hy; } }
        const nx = wp.c * nlx - wp.s * nly, ny = wp.s * nlx + wp.c * nly; const cpx = wp.wx + wp.c * cqx - wp.s * cqy, cpy = wp.wy + wp.s * cqx + wp.c * cqy;
        const rx = cpx - s.x, ry = cpy - s.y; let [vrx, vry] = rb.pointVel(rx, ry); if (wp.piv && wp.wS) { vrx += -wp.wS * (cpy - wp.piv[1]); vry += wp.wS * (cpx - wp.piv[0]); }
        const pinned = (e.x - r < 0.001 && nx < -0.3) || (e.x + r > F - 0.001 && nx > 0.3) || (e.y - r < 0.001 && ny < -0.3) || (e.y + r > F - 0.001 && ny > 0.3); const invE = pinned ? 0 : 1 / me;
        const rvx = e.vx - vrx, rvy = e.vy - vry, vn = rvx * nx + rvy * ny;
        if (vn < 0) { if (!pinned && vn < -0.001) e.toucher = rb.team; const j = -(1 + E.eRobotEgg) * vn / (invE + rb.invMass(rx, ry, nx, ny)); e.vx += j * nx * invE; e.vy += j * ny * invE; rb.applyImp(rx, ry, -j * nx, -j * ny);
          const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty; const jt = clamp(-vt / (invE + rb.invMass(rx, ry, tx, ty)), -E.muRobotEgg * j, E.muRobotEgg * j); e.vx += jt * tx * invE; e.vy += jt * ty * invE; rb.applyImp(rx, ry, -jt * tx, -jt * ty); }
        if (pinned) { s.x -= nx * pen; s.y -= ny * pen; } else { const w = me / (me + rb.mass); e.x += nx * pen * (1 - w); e.y += ny * pen * (1 - w); s.x -= nx * pen * w; s.y -= ny * pen * w; }
      }
    }
  }
  collideRobots() {
    if (this.robots.length < 2) return; const [A, B] = this.robots; if (Math.hypot(A.state.x - B.state.x, A.state.y - B.state.y) > (A.radius || 0.3) + (B.radius || 0.3)) return; const pa = A._wp || A.worldParts(), pb = B._wp || B.worldParts();
    const test = (X, Y, px, py, sign) => {
      for (const a of px) { if (!a.p.solid) continue; for (const b of py) { if (!b.p.solid || a.p.z1 <= b.p.z0 || b.p.z1 <= a.p.z0) continue;
        for (const [cx, cy] of a.corners) {
          const dx = cx - b.wx, dy = cy - b.wy, lx = b.c * dx + b.s * dy, ly = -b.s * dx + b.c * dy; if (Math.abs(lx) >= b.p.hx || Math.abs(ly) >= b.p.hy) continue;
          const ox = b.p.hx - Math.abs(lx), oy = b.p.hy - Math.abs(ly); let nlx = 0, nly = 0, pen; if (ox < oy) { nlx = Math.sign(lx) || 1; pen = ox; } else { nly = Math.sign(ly) || 1; pen = oy; }
          const nx = b.c * nlx - b.s * nly, ny = b.s * nlx + b.c * nly; // Y'den X'e doğru
          const rxX = cx - X.state.x, ryX = cy - X.state.y, rxY = cx - Y.state.x, ryY = cy - Y.state.y;
          const [vax, vay] = X.pointVel(rxX, ryX), [vbx, vby] = Y.pointVel(rxY, ryY); const vn = (vax - vbx) * nx + (vay - vby) * ny;
          if (vn < 0) { const j = -1.1 * vn / (X.invMass(rxX, ryX, nx, ny) + Y.invMass(rxY, ryY, nx, ny)); X.applyImp(rxX, ryX, j * nx, j * ny); Y.applyImp(rxY, ryY, -j * nx, -j * ny); }
          X.state.x += nx * pen / 2; X.state.y += ny * pen / 2; Y.state.x -= nx * pen / 2; Y.state.y -= ny * pen / 2;
        } } }
    };
    test(A, B, pa, pb); test(B, A, B.worldParts(), A.worldParts());
  }
  collideEggsWalls() { const F = RULES.FIELD, r = RULES.EGG_R; for (const e of this.eggs) { if (e.gone) continue; if (e.x < r) { e.x = r; if (e.vx < 0) e.vx = -e.vx * 0.3; } if (e.x > F - r) { e.x = F - r; if (e.vx > 0) e.vx = -e.vx * 0.3; } if (e.y < r) { e.y = r; if (e.vy < 0) e.vy = -e.vy * 0.3; } if (e.y > F - r) { e.y = F - r; if (e.vy > 0) e.vy = -e.vy * 0.3; } } }
  collideEggs() {
    const r2 = RULES.EGG_R * 2, L = this.eggs;
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.gone) continue; for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.gone) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy; if (d2 >= r2 * r2 || d2 < 1e-12) continue; const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = r2 - d;
      a.x -= nx * pen / 2; a.y -= ny * pen / 2; b.x += nx * pen / 2; b.y += ny * pen / 2; const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (vn < 0) { const jj = -1.4 * vn / 2; a.vx -= jj * nx; a.vy -= jj * ny; b.vx += jj * nx; b.vy += jj * ny; } } }
  }
  zoneOf(x, y, rad = 0) { for (const z of this.zones) if (x + rad >= z.x0 && x - rad <= z.x1 && y + rad >= z.y0 && y - rad <= z.y1) return z.kind; return null; }
  eggUnderRobot(e) {
    for (const rb of this.robots) {
      for (const wp of rb.worldParts()) { const dx = e.x - wp.wx, dy = e.y - wp.wy, lx = wp.c * dx + wp.s * dy, ly = -wp.s * dx + wp.c * dy; if (Math.abs(lx) < wp.p.hx + 0.004 && Math.abs(ly) < wp.p.hy + 0.004) return true; }
      const s = rb.state, dx = e.x - s.x, dy = e.y - s.y, c = Math.cos(s.th), n = Math.sin(s.th), lx = c * dx + n * dy, ly = -n * dx + c * dy; const env = rb.envelope();
      if (lx > env.minX && lx < env.maxX && ly > env.minY && ly < env.maxY) return true;
    }
    return false;
  }
  referee(dt) {
    if (!this.field.refereeCollect) return;
    for (const e of this.eggs) {
      if (e.gone) continue; const z = this.zoneOf(e.x, e.y, RULES.EGG_R);
      if (z && Math.hypot(e.vx, e.vy, e.vz || 0) < 0.005 && !this.eggUnderRobot(e)) { e.still += dt; if (e.still >= 1) { e.gone = true; e.zone = z; e.by = e.toucher || null; (this.banked[z] = this.banked[z] || []).push(e); if (!this.firstDrop && e.by) this.firstDrop = { t: this.time, by: e.by, zone: z }; this.events.push({ t: this.time, txt: `${{ penalty: 'Ceza', red: 'Kırmızı', blue: 'Mavi', green: 'Yeşil' }[e.kind]} yumurta ${{ red: 'kırmızı', blue: 'mavi', green: 'yeşil' }[z]} köşede — hakem aldı` }); } }
      else e.still = 0;
    }
  }
  result() {
    const sc = this.score(), teams = this.robots.map(r => r.team); const ok = (t) => sc.detail[t].self > 0;
    if (teams.length < 2) { const t = teams[0]; return { sc, winner: t && ok(t) ? t : null, reason: t && ok(t) ? 'tek robot' : 'kendi rengi yok' }; }
    const [a, b] = teams; let w = null, reason = '';
    if (ok(a) && !ok(b)) { w = a; reason = 'rakip kendi rengini bırakamadı'; } else if (ok(b) && !ok(a)) { w = b; reason = 'rakip kendi rengini bırakamadı'; }
    else if (!ok(a) && !ok(b)) { reason = 'iki robot da kendi rengini bırakamadı'; }
    else if (sc[a] !== sc[b]) { w = sc[a] > sc[b] ? a : b; reason = 'daha çok puan'; } else { w = this.firstDrop?.by || null; if (w !== a && w !== b) w = null; reason = 'eşitlik — ilk yumurtayı bırakan'; }
    return { sc, winner: w, reason };
  }
  snapshot() {
    return { t: this.time, sc: this.score(), r: this.robots.map(rb => ({ x: rb.state.x, y: rb.state.y, z: rb.state.z, th: rb.state.th, q: rb.state.q ? Object.assign({}, rb.state.q) : null, sa: Object.assign({}, rb.servoAng), sp: [rb.wheelInfo.L.spin, rb.wheelInfo.R.spin], led: rb.ledColor() })),
      e: this.eggs.map(e => e.gone ? null : [e.x, e.y, e.z, e.phi, e.q ? [e.q.x, e.q.y, e.q.z, e.q.w] : null]), b: Object.fromEntries(Object.entries(this.banked).map(([k, v]) => [k, v.length])) };
  }
  applySnapshot(s) {
    this.robots.forEach((rb, i) => { const r = s.r[i]; if (!r) return; Object.assign(rb.state, { x: r.x, y: r.y, z: r.z, th: r.th, q: r.q }); rb.servoAng = Object.assign({}, r.sa); rb.wheelInfo.L.spin = r.sp[0]; rb.wheelInfo.R.spin = r.sp[1]; rb._ledOverride = r.led; });
    this.eggs.forEach((e, i) => { const v = s.e[i]; e._hidden = !v; if (v) { e.x = v[0]; e.y = v[1]; e.z = v[2]; e.phi = v[3]; e.q = v[4] ? { x: v[4][0], y: v[4][1], z: v[4][2], w: v[4][3] } : e.q; } });
  }
  score() {
    const sc = { red: 0, blue: 0, detail: { red: { own: 0, self: 0, wrong: 0, pen: 0, green: 0, led: 0 }, blue: { own: 0, self: 0, wrong: 0, pen: 0, green: 0, led: 0 } } };
    const add = (zone, e) => {
      if (zone === 'green') { if (e.kind === 'green' && e.by && sc.detail[e.by]) { sc[e.by] += 2; sc.detail[e.by].green++; } return; }
      const d = sc.detail[zone]; if (!d) return; if (e.kind === 'penalty') { sc[zone] -= 3; d.pen++; } else if (e.kind === zone) { sc[zone] += 1; d.own++; if (e.by === zone) d.self++; } else if (!e.by || e.by === zone) { sc[zone] -= 2; d.wrong++; } else { d.planted = (d.planted || 0) + 1; }
    };
    for (const z of Object.keys(this.banked)) for (const e of this.banked[z]) add(z, e);
    for (const e of this.eggs) { if (e.gone) continue; const z = this.zoneOf(e.x, e.y, RULES.EGG_R); if (z && Math.hypot(e.vx, e.vy, e.vz || 0) < 0.005 && !this.eggUnderRobot(e)) add(z, Object.assign({ by: e.toucher }, e)); }
    for (const rb of this.robots) if (rb.ledPens) { sc[rb.team] -= 10 * rb.ledPens; sc.detail[rb.team].led = rb.ledPens; }
    return sc;
  }
}
