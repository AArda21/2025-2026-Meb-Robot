// ===================== 3B GÖRÜNÜM (three.js) =====================
/* V4.12 görüntü: PMREM prosedürel salon ortamı, yumuşak gölgeler, paylaşılan malzemeler, birleştirilmiş robot geometrisi
   (statik parçalar ve kablolar malzeme türüne göre tek çizim), InstancedMesh yumurtalar + temas gölgeleri, şerit hareket izi,
   yumuşak kamera geçişleri. Düşük grafik: gölge haritası kapalı (yerine yumuşak leke gölgeler), piksel oranı 1, LED ışığı kapalı. */
function makeView3D(THREE, host) {
  const { RULES, Sensors } = SIM;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
  host.appendChild(renderer.domElement);
  let lowQ = false;
  const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb && 'colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; return t; };

  // ---- Salon: koyu lacivert (Kuzgun teması) tribünler, tavandan gelen ışık ----
  const BG = 0x0d1528;
  const scene = new THREE.Scene();
  scene.background = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#060a16'); gr.addColorStop(0.55, '#0b1326'); gr.addColorStop(1, '#16213d'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog(BG, 7, 24);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.005, 60); camera.up.set(0, 0, 1);
  { /* ortam haritası (PBR yansıma): kapalı salon, tavanda ızgara hâlinde aydınlatma panelleri, yanlarda tribün, mercan şerit */
    const env = new THREE.Scene(), B = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide }), F2 = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const room = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 12), B(0x1a2238)); room.position.z = 5; env.add(room);
    const floorE = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), F2(0x3a4256)); floorE.position.z = -0.9; env.add(floorE);
    const panel = new THREE.PlaneGeometry(2.4, 0.8), pm1 = F2(0xffffff), pm2 = F2(0xfff1dc);
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { const p = new THREE.Mesh(panel, (i + j) & 1 ? pm1 : pm2); p.position.set(i * 3.6, j * 3.4, 10.5); env.add(p); }
    for (const [x, y, rz] of [[0, 14.6, 0], [0, -14.6, 0], [14.6, 0, Math.PI / 2], [-14.6, 0, Math.PI / 2]]) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(22, 4), F2(0x2c3754)); st.position.set(x, y, 1.6); st.rotation.set(Math.PI / 2, rz, 0); env.add(st);
      const co = new THREE.Mesh(new THREE.PlaneGeometry(22, 0.35), F2(0xff6f5e)); co.position.set(x * 0.99, y * 0.99, 4.2); co.rotation.set(Math.PI / 2, rz, 0); env.add(co);
    }
    try { const pg = new THREE.PMREMGenerator(renderer); scene.environment = pg.fromScene(env, 0.035).texture; pg.dispose(); } catch (e) { }
    env.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  const hemi = new THREE.HemisphereLight(0xe4ecf7, 0x262c3c, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e4, 1.9); sun.position.set(-0.35, 0.15, 3.7); sun.target.position.set(1.25, 1.25, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -1.75, right: 1.75, top: 1.75, bottom: -1.75, near: 1.2, far: 6.5 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0025;
  const fill = new THREE.DirectionalLight(0xd6e2ff, 0.5); fill.position.set(3.8, 4.6, 2.6);
  const rim = new THREE.DirectionalLight(0xffd2c8, 0.35); rim.position.set(-2.5, 3.5, 1.2); /* hafif mercan arka ışık: robotların kenarları seçilsin */
  scene.add(sun, sun.target, fill, rim);
  const F = RULES.FIELD;

  // ---- Malzeme önbelleği: aynı renk/ayar tek malzeme (program ve durum değişimi azalır) ----
  const matCache = new Map();
  const std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.75, metalness: 0.05 }, o));
  const M = (c, o = {}) => { const key = (typeof c === 'object' && c && c.isColor ? c.getHexString() : String(c)) + JSON.stringify(o); let m = matCache.get(key); if (!m) { m = std(c, o); matCache.set(key, m); } return m; };
  const matOf = kind => kind === 'metal' ? { metalness: 0.9, roughness: 0.28 } : kind === 'kaucuk' ? { roughness: 0.96, metalness: 0 } : kind === 'pcb' ? { roughness: 0.38, metalness: 0.12 } : kind === 'parlak' ? { roughness: 0.22, metalness: 0.02 } : { roughness: 0.58, metalness: 0.04 };
  // Geometri birleştirme (BufferGeometryUtils yok, elle): konum + normal (+ isteğe bağlı köşe rengi)
  const _v = new THREE.Vector3(), _n3 = new THREE.Matrix3(), _c = new THREE.Color();
  function mergeGeos(items, withColor) {
    let nv = 0, ni = 0; for (const it of items) { const P = it.g.attributes.position; nv += P.count; ni += it.g.index ? it.g.index.count : P.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = withColor ? new Float32Array(nv * 3) : null, idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let vo = 0, io = 0;
    for (const { g, m, c } of items) {
      const P = g.attributes.position, N = g.attributes.normal; if (m) _n3.getNormalMatrix(m); if (withColor) _c.set(c);
      for (let i = 0; i < P.count; i++) { const o = (vo + i) * 3; _v.fromBufferAttribute(P, i); if (m) _v.applyMatrix4(m); pos[o] = _v.x; pos[o + 1] = _v.y; pos[o + 2] = _v.z;
        if (N) { _v.fromBufferAttribute(N, i); if (m) _v.applyMatrix3(_n3).normalize(); nor[o] = _v.x; nor[o + 1] = _v.y; nor[o + 2] = _v.z; }
        if (col) { col[o] = _c.r; col[o + 1] = _c.g; col[o + 2] = _c.b; } }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo; else for (let i = 0; i < P.count; i++) idx[io++] = vo + i;
      vo += P.count; if (it_dispose(g)) g.dispose();
    }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); return out;
  }
  const keepGeos = new Set(); const it_dispose = g => !keepGeos.has(g);
  const mtx = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  // yumuşak leke gölge dokusu (temas gölgesi; düşük grafikte asıl gölge bu)
  /* alphaMap yeşil kanalı okur: saydam değil, siyah zemin üzerine gri tonlu çizilir (saydam kenarda renk 0'a düşüp keskin kenar oluyordu) */
  const blobTex = canvasTex(64, 64, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, '#9a9a9a'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, false);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blobTex, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const glowTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });

  // ---- Saha ----
  // Yarışma masası: saha yerden ~75 cm yüksekte, yanları lacivert pano + mercan şerit; salon zemini (spor salonu parkesi, koyu)
  const TABLE_H = 0.75, WT = 0.018;
  { const floorTex = canvasTex(1024, 1024, (g, S) => { g.fillStyle = '#1a2133'; g.fillRect(0, 0, S, S);
      let sd = 777; const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (let i = 0; i < 64; i++) { g.fillStyle = `rgba(255,255,255,${0.012 + rnd() * 0.02})`; g.fillRect(0, i * S / 64, S, S / 64 - 1); } /* parke şeritleri */
      g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 3; g.strokeRect(S * 0.3, S * 0.3, S * 0.4, S * 0.4);
      g.strokeStyle = 'rgba(255,111,94,.45)'; g.lineWidth = 4; g.beginPath(); g.arc(S / 2, S / 2, S * 0.28, 0, Math.PI * 2); g.stroke(); });
    floorTex.anisotropy = 4;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), std(0xffffff, { map: floorTex, roughness: 0.55, metalness: 0 })); ground.position.set(F / 2, F / 2, -TABLE_H); ground.receiveShadow = true; scene.add(ground);
    /* tribün basamakları: 24 kutu → tek birleştirilmiş çizim, sıralar iki lacivert tonda, ön kenarlarda mercan */
    const items = []; const box = (sx, sy, sz, x, y, z, c) => items.push({ g: new THREE.BoxGeometry(sx, sy, sz), m: mtx(x, y, z), c });
    for (let i = 0; i < 6; i++) for (const [cx, cy, sx, sy] of [[F / 2, F + 5 + i * 0.7, 16, 0.7], [F / 2, -5 - i * 0.7, 16, 0.7], [-5 - i * 0.7, F / 2, 0.7, 16], [F + 5 + i * 0.7, F / 2, 0.7, 16]]) {
      const hz = 0.45 * (i + 1); box(sx, sy, hz, cx, cy, -TABLE_H + hz / 2, i & 1 ? 0x1c2744 : 0x24315a);
      if (i === 0) box(sx > 1 ? sx : 0.04, sy > 1 ? sy : 0.04, 0.05, cx + (sx > 1 ? 0 : (cx < 0 ? 0.33 : -0.33)), cy + (sy > 1 ? 0 : (cy < 0 ? 0.33 : -0.33)), -TABLE_H + hz + 0.002, 0xff6f5e);
    }
    const stands = new THREE.Mesh(mergeGeos(items, true), std(0xffffff, { vertexColors: true, roughness: 0.8 })); stands.receiveShadow = true; scene.add(stands);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(F + 2 * WT + 0.01, F + 2 * WT + 0.01, TABLE_H - 0.004), std(0x16234f, { roughness: 0.5 })); skirt.position.set(F / 2, F / 2, -TABLE_H / 2 - 0.002); skirt.receiveShadow = true; scene.add(skirt);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(F + 2 * WT + 0.014, F + 2 * WT + 0.014, 0.014), std(0xff6f5e, { roughness: 0.45, emissive: 0xff6f5e, emissiveIntensity: 0.25 })); stripe.position.set(F / 2, F / 2, -0.06); scene.add(stripe);
    const tableShadow = new THREE.Mesh(new THREE.PlaneGeometry(F * 1.5, F * 1.5), blobMat.clone()); tableShadow.material.opacity = 0.7; tableShadow.position.set(F / 2, F / 2, -TABLE_H + 0.002); scene.add(tableShadow); }
  const fieldCanvas = document.createElement('canvas'); fieldCanvas.width = fieldCanvas.height = 1024;
  const fieldTex = new THREE.CanvasTexture(fieldCanvas); if ('colorSpace' in fieldTex) fieldTex.colorSpace = THREE.SRGBColorSpace; fieldTex.anisotropy = 8;
  /* pürüz haritası: melamin yüzeyde ince parlaklık değişimi (tavan ışıklarının yansıması hafif dalgalı görünür) */
  const roughTex = canvasTex(256, 256, (g, S) => { const id = g.createImageData(S, S), d = id.data; let sd = 4242; const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < d.length; i += 4) { const v = 150 + rnd() * 40; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } g.putImageData(id, 0, 0);
    for (let i = 0; i < 40; i++) { const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${rnd() < 0.5 ? '230,230,230' : '110,110,110'},.35)`); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }, false);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping; roughTex.repeat.set(5, 5);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(F, F), std(0xffffff, { map: fieldTex, roughnessMap: roughTex, roughness: 0.82, metalness: 0 })); /* beyaz sunta (melamin kaplı, yarı parlak) */ field.position.set(F / 2, F / 2, 0); field.receiveShadow = true; scene.add(field);
  { /* 8 cm beyaz duvarlar: 4 kutu → tek çizim; üst kenarda ince pah hissi için hafif koyu alt şerit (duvar dibi gölgesi) */
    const items = [];
    for (const [cx, cy, sx, sy] of [[-WT / 2, F / 2, WT, F + 2 * WT], [F + WT / 2, F / 2, WT, F + 2 * WT], [F / 2, -WT / 2, F, WT], [F / 2, F + WT / 2, F, WT]]) items.push({ g: new THREE.BoxGeometry(sx, sy, RULES.WALL_H), m: mtx(cx, cy, RULES.WALL_H / 2) });
    const walls = new THREE.Mesh(mergeGeos(items), std(0xf7f7f4, { roughness: 0.38 })); walls.castShadow = walls.receiveShadow = true; scene.add(walls);
    const aoItems = []; const A = 0.05; for (const [cx, cy, sx, sy] of [[A / 2, F / 2, A, F], [F - A / 2, F / 2, A, F], [F / 2, A / 2, F, A], [F / 2, F - A / 2, F, A]]) aoItems.push({ g: new THREE.PlaneGeometry(sx, sy), m: mtx(cx, cy, 0.0004) });
    const aoTex = canvasTex(64, 4, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
    /* duvar dibi temas karartması (ortam kapanması taklidi): kenara doğru koyulaşan şerit */
    const aoGeo = mergeGeos(aoItems); const uv = new Float32Array(aoGeo.attributes.position.count * 2);
    for (let i = 0; i < aoGeo.attributes.position.count; i++) { const x = aoGeo.attributes.position.getX(i), y = aoGeo.attributes.position.getY(i); const dEdge = Math.min(x, y, F - x, F - y); uv[i * 2] = Math.min(1, dEdge / A); uv[i * 2 + 1] = 0.5; }
    aoGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const ao = new THREE.Mesh(aoGeo, new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: aoTex, transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); scene.add(ao); }
  let fieldColorsKey = '';
  function paintField(col, zones) {
    const key = JSON.stringify([col, zones, !!(view && view.grid)]); if (key === fieldColorsKey) return; fieldColorsKey = key;
    const g = fieldCanvas.getContext('2d'), S = 1024;
    g.fillStyle = col.zemin; g.fillRect(0, 0, S, S);
    // sunta dokusu: çok hafif gren, birkaç belirsiz leke/kir izi ve iki levhanın birleşim çizgisi (gerçek sahada ortada ek yeri var)
    let sd = 12345; const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 90, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(90,80,70,${0.018 + rnd() * 0.025})`); gr.addColorStop(1, 'rgba(90,80,70,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 70; i++) { /* tekerlek sürtünme izleri: çok soluk kısa yaylar */ const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 120, a = rnd() * 6.28; g.strokeStyle = `rgba(40,40,40,${0.012 + rnd() * 0.02})`; g.lineWidth = 2 + rnd() * 5; g.beginPath(); g.arc(x, y, r, a, a + 0.3 + rnd() * 0.6); g.stroke(); }
    const id = g.getImageData(0, 0, S, S), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 5; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,.10)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.stroke();
    if (view && view.grid) { g.strokeStyle = 'rgba(0,0,0,.05)'; g.lineWidth = 2; for (let i = 1; i < 10; i++) { const v = i * S / 10; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, S); g.moveTo(0, v); g.lineTo(S, v); g.stroke(); } }
    const k = S / F; for (const z of zones || []) { const x = z.x0 * k, y = S - z.y1 * k, w = (z.x1 - z.x0) * k, h = (z.y1 - z.y0) * k; g.fillStyle = z.kind === 'red' ? col.kirmizi : z.kind === 'blue' ? col.mavi : col.yesil; g.fillRect(x, y, w, h);
      /* boyalı alanda hafif aşınma ve kenarda ince koyu çizgi (vinil/boya kenarı) */ for (let i = 0; i < 10; i++) { const r = 20 + rnd() * 50, cx = x + rnd() * w, cy = y + rnd() * h, gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.035)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(Math.max(x, cx - r), Math.max(y, cy - r), Math.min(x + w, cx + r) - Math.max(x, cx - r), Math.min(y + h, cy + r) - Math.max(y, cy - r)); }
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1.5; g.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5); }
    fieldTex.needsUpdate = true;
  }

  // ---- Yumurtalar: tür başına bir InstancedMesh (40 yumurta → 3-4 çizim), altta temas gölgesi ----
  // yumurta: kenarları hafif yuvarlatılmış boyalı plastik silindir (çap 4 cm, yükseklik 2 cm)
  const eggGeo = (() => { const r = RULES.EGG_R, hh = RULES.EGG_H / 2, b = 0.0025, pts = [new THREE.Vector2(0, -hh)];
    for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, -hh + b + Math.sin(a) * b)); }
    for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, hh - b + Math.sin(a) * b)); }
    pts.push(new THREE.Vector2(0, hh)); const g = new THREE.LatheGeometry(pts, 36); g.computeVertexNormals(); return g; })();
  keepGeos.add(eggGeo);
  let eggSets = [], eggMap = [], eggBlobs = null; const eggDummy = new THREE.Object3D(), zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  function buildEggs(sim) {
    for (const s of eggSets) { scene.remove(s.mesh); s.mesh.dispose(); if (s.geo !== eggGeo) s.geo.dispose(); } eggSets = []; eggMap = [];
    if (eggBlobs) { scene.remove(eggBlobs); eggBlobs.dispose(); eggBlobs = null; }
    const col = sim.field.colors; const byKind = {};
    sim.eggs.forEach((e, i) => { (byKind[e.kind] = byKind[e.kind] || []).push(i); });
    for (const kind in byKind) {
      let geo = eggGeo, mat;
      const plastic = { roughness: 0.42, metalness: 0 };
      if (kind === 'penalty') { /* ceza yumurtası: üst yarısı kırmızı, alt yarısı mavi (köşe rengiyle) */
        geo = eggGeo.clone(); const P = geo.attributes.position, c = new Float32Array(P.count * 3), cr = new THREE.Color(col.kirmizi), cb = new THREE.Color(col.mavi);
        for (let i = 0; i < P.count; i++) { const cc = P.getY(i) >= 0 ? cr : cb; c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
        mat = M(0xffffff, Object.assign({ vertexColors: true }, plastic));
      } else mat = M(kind === 'red' ? col.kirmizi : kind === 'blue' ? col.mavi : (col.yesil || '#2f8f46'), plastic);
      const list = byKind[kind], mesh = new THREE.InstancedMesh(geo, mat, list.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(mesh); eggSets.push({ mesh, geo });
      list.forEach((ei, k) => { eggMap[ei] = { mesh, k }; });
    }
    eggBlobs = new THREE.InstancedMesh(blobGeo, eggBlobMat, Math.max(1, sim.eggs.length)); eggBlobs.frustumCulled = false; eggBlobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); eggBlobs.renderOrder = 1; scene.add(eggBlobs);
  }
  const blobGeo = new THREE.PlaneGeometry(1, 1); keepGeos.add(blobGeo);
  const eggBlobMat = blobMat.clone(); eggBlobMat.opacity = 0.42;
  const qx90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const tmpQ = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);

  // ---- Robotlar ----
  const robotViews = new Map();
  const labelTex = (txt, bg) => canvasTex(256, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 128); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 122);
    g.fillStyle = '#fff'; g.font = '600 34px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = txt.split(' '); if (words.length > 1 && txt.length > 10) { g.fillText(words.slice(0, Math.ceil(words.length / 2)).join(' '), 128, 44); g.fillText(words.slice(Math.ceil(words.length / 2)).join(' '), 128, 86); } else g.fillText(txt, 128, 64); });
  function partGeo(p) {
    const h = Math.max(0.002, p.z1 - p.z0); let geo;
    if (p.shape === 'silindir') {
      /* eksen x/y: yatay silindir (pil, motor, MZ80 göz); yarıçap yüksekliğin yarısı, boyu uzunluk/genişlik */
      if (p.axis === 'x') { geo = new THREE.CylinderGeometry(h / 2, h / 2, p.hx * 2, 20); geo.rotateZ(Math.PI / 2); }
      else if (p.axis === 'y') geo = new THREE.CylinderGeometry(h / 2, h / 2, p.hy * 2, 20);
      else { geo = new THREE.CylinderGeometry(p.hx, p.hx, h, 24); geo.rotateX(Math.PI / 2); }
    } else geo = new THREE.BoxGeometry(p.hx * 2, p.hy * 2, h);
    return geo;
  }
  function buildRobot(rb) {
    const v = { group: new THREE.Group(), parts: [], wheels: {}, wires: [], led: null, ledLight: null, stl: null, tireMats: [] };
    const robot = v.group; scene.add(robot); const wr = rb.wheelR;
    const hideBoxes = rb.model3d && rb.model3d.kutulari_gizle;
    // statik parçalar malzeme türüne göre tek geometride (köşe rengiyle); servo kolları ayrı (her karede döner)
    const groups = new Map(); let ext = [0.02, 0.02, -0.02, -0.02];
    for (const p of rb.parts.concat(rb.visualParts || [])) {
      if (p.auto) continue;
      const visible = !hideBoxes || p.servoPin != null; if (!visible) continue;
      const transparent = /şeffaf|seffaf|pleksi|akrilik/i.test(p.name);
      const cls = transparent ? 'seffaf' : (p.solid || p.gorsel ? 'opak' : 'yari');
      const kind = p.mat || '';
      const opt = cls === 'seffaf' ? { transparent: true, opacity: 0.5, roughness: 0.12, metalness: 0 } : cls === 'yari' ? Object.assign({ transparent: true, opacity: 0.85 }, matOf(kind)) : matOf(kind);
      if (kind === 'led' && cls !== 'seffaf') Object.assign(opt, { emissive: p.color, emissiveIntensity: 1.1, roughness: 0.3 });
      if (!p.gorsel || p.z0 < 0.03) ext = [Math.min(ext[0], p.x - p.hx), Math.min(ext[1], p.y - p.hy), Math.max(ext[2], p.x + p.hx), Math.max(ext[3], p.y + p.hy)];
      if (p.servoPin != null && p.pivot) { const m = new THREE.Mesh(partGeo(p), M(p.color, opt)); m.castShadow = m.receiveShadow = true; m.userData = { p, zc: (p.z0 + p.z1) / 2 - wr }; robot.add(m); v.parts.push(m); continue; }
      const key = cls + '|' + kind + (kind === 'led' ? '|' + p.color : ''); if (!groups.has(key)) groups.set(key, { opt, items: [] });
      groups.get(key).items.push({ g: partGeo(p), m: mtx(p.x, p.y, (p.z0 + p.z1) / 2 - wr, 0, 0, p.ang || 0), c: p.color });
    }
    for (const { opt, items } of groups.values()) {
      const vc = !opt.emissive; const m = new THREE.Mesh(mergeGeos(items, vc), M(vc ? 0xffffff : items[0].c, vc ? Object.assign({ vertexColors: true }, opt) : opt));
      m.castShadow = !opt.transparent || opt.opacity > 0.7; m.receiveShadow = true; robot.add(m);
    }
    v.ext = ext;
    if (rb.model3d && rb.model3d.pos) {
      const md = rb.model3d, roles = md.roller || {}; const list = md.objects && md.objects.length ? md.objects : [{ name: 'model', pos: md.pos, color: null }];
      v.stl = [];
      for (const o of list) { const role = roles[o.name]; if (role === 'yoksay' || role === 'teker' || role === 'sarhos') continue;
        const g = new THREE.BufferGeometry(); const pos = new Float32Array(o.pos); for (let i = 2; i < pos.length; i += 3) pos[i] -= wr;
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
        const col = o.color || (role === 'kart' ? (/arduino|uno|nano|mega/i.test(o.name) ? '#0e7490' : '#b91c1c') : role === 'teker' ? '#1f2937' : role && role.startsWith('sensor') ? '#1d4ed8' : role === 'stop' ? '#dc2626' : md.renk || '#9aa5b1');
        const m = new THREE.Mesh(g, M(col, { roughness: 0.55, metalness: 0.05, transparent: !!md.seffaf, opacity: md.seffaf ? 0.45 : 1, side: THREE.DoubleSide }));
        m.castShadow = m.receiveShadow = true; robot.add(m); v.stl.push(m); }
    }
    if ((rb.cables || []).length) { /* jumper kablolar: noktalardan geçen yumuşak boru; hepsi tek çizim (köşe rengi), hafif parlak PVC */
      const items = rb.cables.map(k => ({ g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(k.pts.map(q => new THREE.Vector3(q[0], q[1], q[2] - wr))), Math.max(10, k.pts.length * 6), Math.max(0.0005, k.r), 5, false), c: k.color }));
      const m = new THREE.Mesh(mergeGeos(items, true), M(0xffffff, { vertexColors: true, roughness: 0.35, metalness: 0 })); m.castShadow = true; robot.add(m); }
    // tekerler: lastik + dişler tek geometri (köşe rengi; kayınca kırmızı parlar), jant + kol boşlukları tek geometri; geometri tekerler arasında paylaşılır
    v.wheelG = [];
    const WL = rb.wheelLook || {}; const tireC = WL.lastik ? new THREE.Color(WL.lastik) : new THREE.Color(0x1b1c1f), treadC = WL.lastik ? new THREE.Color(WL.lastik).multiplyScalar(0.8) : new THREE.Color(0x111214);
    const tItems = [{ g: new THREE.CylinderGeometry(wr, wr, rb.wheelW, 40, 1), c: tireC }];
    for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; tItems.push({ g: new THREE.BoxGeometry(wr * 0.16, rb.wheelW * 0.92, 0.0016), m: mtx(Math.cos(a) * (wr + 0.0006), 0, Math.sin(a) * (wr + 0.0006), 0, -a + Math.PI / 2, 0), c: treadC }); } // diş deseni
    const tireGeo = mergeGeos(tItems, true); keepGeos.add(tireGeo); v.geos = [tireGeo];
    let hubGeo, hubMat, capGeo = null;
    if (WL.jant) { /* 6 kollu 3B baskı jant: kolların arası koyu boşluk, ortada metal göbek */
      const hItems = [{ g: new THREE.CylinderGeometry(wr * 0.8, wr * 0.8, rb.wheelW * 1.03, 32), c: new THREE.Color(WL.jant) }];
      for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * Math.PI * 2; hItems.push({ g: new THREE.BoxGeometry(wr * 0.34, rb.wheelW * 1.06, wr * 0.2), m: mtx(Math.cos(a) * wr * 0.5, 0, Math.sin(a) * wr * 0.5, 0, -a, 0), c: 0x2a2d33 }); }
      hubGeo = mergeGeos(hItems, true); hubMat = M(0xffffff, { vertexColors: true, roughness: 0.55 }); capGeo = new THREE.CylinderGeometry(wr * 0.16, wr * 0.16, rb.wheelW * 1.1, 16);
    } else { hubGeo = new THREE.CylinderGeometry(wr * 0.62, wr * 0.62, rb.wheelW * 1.04, 6); hubMat = M(0xf5c518, { roughness: 0.5 }); }
    keepGeos.add(hubGeo); v.geos.push(hubGeo); if (capGeo) { keepGeos.add(capGeo); v.geos.push(capGeo); }
    for (const ax of (rb.axles || [rb.wheelX])) for (const side of ['L', 'R']) {
      const g = new THREE.Group(); const tm = std(0xffffff, { vertexColors: true, roughness: 0.92, metalness: 0 }); v.tireMats.push(tm);
      const tire = new THREE.Mesh(tireGeo, tm); tire.castShadow = true; const hub = new THREE.Mesh(hubGeo, hubMat); hub.castShadow = true; g.add(tire, hub);
      if (capGeo) g.add(new THREE.Mesh(capGeo, M(0xc8ccd2, { metalness: 0.9, roughness: 0.25 })));
      robot.add(g); if (!v.wheels[side]) v.wheels[side] = g; v.wheelG.push({ g, side, ax, tm });
    }
    if (rb.caster) { const c = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.004, rb.caster.r), 16, 12), M(0xc0c4cc, { metalness: 0.9, roughness: 0.22 })); c.position.set(rb.caster.x, rb.caster.y, Math.max(0.004, rb.caster.r) - wr); c.castShadow = true; robot.add(c); }
    for (const c of (rb.detail ? [] : rb.circuit)) {
      const side = M(c.color, { roughness: 0.45, metalness: 0.1 }); const mats = [side, side, side, side, std(0xffffff, { map: labelTex(c.name, c.color), roughness: 0.45 }), side];
      const m = new THREE.Mesh(new THREE.BoxGeometry(c.hx * 2, c.hy * 2, c.h), mats); m.position.set(c.x, c.y, c.z + c.h / 2 - wr); m.castShadow = true; robot.add(m);
      c._top = [c.x, c.y, c.z + c.h - wr];
    }
    if (rb.detail) for (const c of rb.circuit) c._top = [c.x, c.y, c.z + c.h - wr];
    for (const s of rb.sensors) {
      if (s.type === 'BUTON' || rb.detail) continue;
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z - wr); g.rotation.z = s.ang;
      if (s.type === 'HC-SR04') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.02), M(0x1d4ed8, { roughness: 0.4, metalness: 0.1 })); b.position.x = -0.006; g.add(b);
        for (const yy of [-0.013, 0.013]) { const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 18), M(0xd1d5db, { metalness: 0.8, roughness: 0.3 })); eye.rotation.z = Math.PI / 2; eye.position.set(0.005, yy, 0); g.add(eye); } }
      else if (s.type === 'TCS3200') { g.add(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.028, 0.028), M(0x1e3a8a, { roughness: 0.4 }))); const led = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.01, 0.01), M(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.9 })); led.position.x = 0.003; g.add(led); }
      else { g.add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.006), M(s.type === 'TCRT5000' ? 0x6d28d9 : 0x0f766e, { roughness: 0.4 }))); const ir = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.006, 10), M(0x111111, { roughness: 0.3 })); ir.rotation.z = Math.PI / 2; ir.position.x = 0.006; g.add(ir); }
      g.traverse(o => { if (o.isMesh) o.castShadow = true; }); robot.add(g);
    }
    if (rb.stop && !rb.detail) { const st = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 20), M(0xf5c518, { roughness: 0.5 })); base.rotation.x = Math.PI / 2; base.position.z = 0.01; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.018, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xdc2626, { roughness: 0.3 })); cap.rotation.x = Math.PI / 2; cap.position.z = 0.02; st.add(base, cap); st.position.set(rb.stop.x, rb.stop.y, rb.stop.z - wr); st.traverse(o => { if (o.isMesh) o.castShadow = true; }); robot.add(st); }
    if (rb.led) {
      const L = rb.led; const lm = std(0x333333, { emissive: 0x000000, roughness: 0.3 }); let size = 0.05;
      if (L.n > 0) { /* NeoPixel şerit: koyu taşıyıcı + tek tek LED'ler (hepsi tek geometri, aynı malzeme; renk birlikte değişir) */
        const horiz = L.lx >= L.ly; const strip = new THREE.Mesh(new THREE.BoxGeometry(L.lx, L.ly, 0.0015), M(0x15171a, { roughness: 0.6 })); strip.position.set(L.x, L.y, L.z - wr); robot.add(strip);
        const items = []; for (let i = 0; i < L.n; i++) { const t = (i + 0.5) / L.n - 0.5; items.push({ g: new THREE.BoxGeometry(0.005, 0.005, 0.0016), m: mtx(L.x + (horiz ? t * L.lx : 0), L.y + (horiz ? 0 : t * L.ly), L.z - wr + 0.0015) }); }
        v.led = new THREE.Mesh(mergeGeos(items), lm); robot.add(v.led); size = Math.max(L.lx, L.ly);
      } else { v.led = new THREE.Mesh(new THREE.BoxGeometry(L.lx || 0.05, L.ly || 0.012, 0.008), lm); v.led.position.set(L.x, L.y, L.z - wr); robot.add(v.led); size = Math.max(L.lx || 0.05, L.ly || 0.012); }
      v.ledPos = new THREE.Vector3(L.x, L.y, L.z - wr + 0.006);
      v.ledLight = new THREE.PointLight(0xff0000, 0, 0.18, 2); v.ledLight.position.copy(v.ledPos); v.ledLight.position.z += 0.014; v.ledLight.visible = !lowQ; robot.add(v.ledLight);
      /* LED parıltısı: toplamalı karışımlı yumuşak hale (yanarken) */
      v.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff0000, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 })); v.glow.scale.set(size * 1.8 + 0.03, size * 1.8 + 0.03, 1); v.glow.position.copy(v.ledPos); v.glow.visible = false; robot.add(v.glow);
    }
    const ard = rb.circuit.find(c => /arduino|uno|nano|mega/i.test(c.name)) || rb.circuit[0];
    const drv = rb.circuit.find(c => /l298|l293|tb6612|l9110|drv|bts|sürücü|surucu|driver/i.test(c.name));
    if (ard) {
      const add = (to, pin) => { const from = ard._top; const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, Math.max(from[2], to[2]) + 0.025];
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to));
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(14)), new THREE.LineBasicMaterial({ color: 0x94a3b8 })); line.userData.pin = pin; line.visible = false; robot.add(line); v.wires.push(line); };
      for (const s of rb.sensors) for (const k of ['pin', 'dpin', 'trig', 'echo', 's0', 's1', 's2', 's3', 'out']) if (s[k] != null) add([s.x, s.y, s.z - wr + 0.01], s[k]);
      for (const p of rb.parts) if (p.servoPin != null && p.pivot) add([p.pivot[0], p.pivot[1], p.z1 - wr], p.servoPin);
      if (rb.led) for (const k of ['r', 'b', 'pin']) if (rb.led[k] != null) add([rb.led.x, rb.led.y, rb.led.z - wr], rb.led[k]);
      if (drv) for (const k of ['L', 'R']) for (const val of Object.values(rb.driver[k])) if (val != null) add(drv._top, val);
    }
    { /* takım rozeti: iki robot aynı renkteyken hangisinin hangi köşe olduğu anlaşılsın diye robotun üstünde, kameraya dönük */
      const kir = rb.team === 'red';
      const tx = canvasTex(64, 64, (g) => { g.fillStyle = kir ? '#c1121c' : '#25356b'; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
        g.fillStyle = '#fff'; g.font = 'bold 34px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kir ? 'K' : 'M', 32, 34); });
      v.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true, sizeAttenuation: false })); v.badge.scale.set(0.045, 0.045, 1); v.badge.renderOrder = 10;
      v.badgeZ = Math.max(0.08, ...rb.parts.concat(rb.visualParts || []).map(q => q.z1 || 0)) + 0.05; scene.add(v.badge); }
    { /* robotun altında yumuşak temas gölgesi (düşük grafikte asıl gölge) */
      v.blob = new THREE.Mesh(blobGeo, robotBlobMat); v.blob.renderOrder = 1; v.blobC = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2]; v.blob.scale.set((ext[2] - ext[0]) * 1.5, (Math.max(ext[3] - ext[1], rb.track + rb.wheelW)) * 1.5, 1); scene.add(v.blob); }
    robotViews.set(rb, v);
  }
  const robotBlobMat = blobMat.clone(); robotBlobMat.opacity = 0.45;
  function clearRobots() {
    for (const v of robotViews.values()) {
      scene.remove(v.group); scene.remove(v.blob); if (v.badge) { scene.remove(v.badge); v.badge.material.map.dispose(); v.badge.material.dispose(); }
      if (v.glow) v.glow.material.dispose(); for (const m of v.tireMats) m.dispose();
      for (const g of v.geos || []) keepGeos.delete(g);
      v.group.traverse(o => { if (o.geometry && !o.isSprite) o.geometry.dispose(); if (o.material && !Array.isArray(o.material) && o.material.isLineBasicMaterial) o.material.dispose(); if (Array.isArray(o.material)) o.material.forEach(mm => { if (mm.map) { mm.map.dispose(); mm.dispose(); } }); if (o.material && o.material.emissive && o.material === (v.led && v.led.material)) o.material.dispose(); });
    }
    robotViews.clear();
  }

  // ---- Işınlar ve iz ----
  const rayGeo = new THREE.BufferGeometry(); rayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600), 3)); rayGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(600), 3));
  const rays = new THREE.LineSegments(rayGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 })); rays.frustumCulled = false; scene.add(rays);
  /* hareket izi: zemine yapışık 1 cm genişliğinde şerit, eski kısımlar soluklaşır (köşe rengi + alfa) */
  const TRAIL_N = 1200;
  const trailIdx = (() => { const a = new Uint16Array((TRAIL_N - 1) * 6); for (let i = 0; i < TRAIL_N - 1; i++) { const o = i * 6, v0 = i * 2; a.set([v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2], o); } return new THREE.BufferAttribute(a, 1); })();
  const trails = [0, 1].map(() => { const g = new THREE.BufferGeometry(); const buf = new Float32Array(TRAIL_N * 2 * 3), cb = new Float32Array(TRAIL_N * 2 * 4);
    g.setAttribute('position', new THREE.BufferAttribute(buf, 3)); g.setAttribute('color', new THREE.BufferAttribute(cb, 4)); g.setIndex(trailIdx);
    g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.color.setUsage(THREE.DynamicDrawUsage);
    const l = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); l.frustumCulled = false; l.renderOrder = 2; l.visible = false; scene.add(l); return { g, buf, cb, l, n: -1, len: -1 }; });
  const trailCol = new THREE.Color();
  function updateTrail(T, tr, team) {
    const total = tr.length, lastP = tr[total - 1]; if (T.len === total && T.lastP === lastP && T.team === team) return; T.len = total; T.lastP = lastP; T.team = team;
    const step = Math.max(1, Math.ceil(total / TRAIL_N)), pts = []; for (let i = total % step; i < total; i += step) pts.push(tr[i]); if (total && pts[pts.length - 1] !== tr[total - 1]) pts.push(tr[total - 1]);
    while (pts.length > TRAIL_N) pts.shift();
    const n = pts.length, W = 0.005; trailCol.setHex(team === 'red' ? 0xff6f5e : 0x3b82f6);
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const p = pts[i], o = i * 6; T.buf[o] = p[0] - dy * W; T.buf[o + 1] = p[1] + dx * W; T.buf[o + 2] = 0.0012; T.buf[o + 3] = p[0] + dy * W; T.buf[o + 4] = p[1] - dx * W; T.buf[o + 5] = 0.0012;
      const al = 0.12 + 0.7 * Math.pow(i / Math.max(1, n - 1), 1.5), c = i * 8; T.cb[c] = T.cb[c + 4] = trailCol.r; T.cb[c + 1] = T.cb[c + 5] = trailCol.g; T.cb[c + 2] = T.cb[c + 6] = trailCol.b; T.cb[c + 3] = T.cb[c + 7] = al; }
    T.g.setDrawRange(0, Math.max(0, n - 1) * 6); T.g.attributes.position.needsUpdate = true; T.g.attributes.color.needsUpdate = true; T.n = n;
  }

  // ---- Kamera kontrolü (dokunmatik + fare) ----
  const cam = { target: new THREE.Vector3(F / 2, F / 2, 0), dist: 3.3, az: -Math.PI / 2, pol: 0.75, mode: 'serbest', goal: null };
  const ptrs = new Map(); let last = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { if (view.onPick && view.onPick(e)) return; cam.goal = null; el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); last = null; });
  el.addEventListener('pointerup', e => { ptrs.delete(e.pointerId); last = null; });
  el.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); last = null; });
  el.addEventListener('pointermove', e => {
    if (view.onDrag && view.onDrag(e)) return;
    if (!ptrs.has(e.pointerId)) return; const p = ptrs.get(e.pointerId); const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) {
      if (p.b === 2 || e.shiftKey) pan(dx, dy); else { if (cam.mode === 'takip') cam.followOff = (cam.followOff || 0) - dx * 0.008; else cam.az -= dx * 0.008; cam.pol = Math.min(1.45, Math.max(0.02, cam.pol - dy * 0.006)); }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (last) { cam.dist = Math.min(8, Math.max(0.12, cam.dist * last.d / d)); pan(cx - last.cx, cy - last.cy); } last = { d, cx, cy };
    }
  });
  el.addEventListener('wheel', e => { e.preventDefault(); cam.goal = null; cam.dist = Math.min(8, Math.max(0.12, cam.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  el.addEventListener('contextmenu', e => e.preventDefault());
  function pan(dx, dy) {
    if (cam.mode === 'takip') return; const k = cam.dist * 0.0012;
    const rx = Math.cos(cam.az + Math.PI / 2), ry = Math.sin(cam.az + Math.PI / 2); const fx = Math.cos(cam.az), fy = Math.sin(cam.az);
    cam.target.x += (-dx * rx + dy * -fx) * k * -1; cam.target.y += (-dx * ry + dy * -fy) * k * -1;
  }
  /* sahayı (yarıçap R) ekrana sığdıran uzaklık: dikey ve yatay görüş açısının dar olanına göre (telefon dikeyde de saha kesilmesin) */
  const fitDist = R => { const vf = camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * camera.aspect); return R / Math.sin(Math.min(vf, hf)); };
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  let curSim = null; const colTmp = new THREE.Color(); let lastT = 0, firstMode = true;
  const view = {
    renderer, camera, cam, onPick: null, onDrag: null, _dbg: () => ({ px: Array.from(fieldCanvas.getContext('2d').getImageData(512, 512, 1, 1).data), field: field.visible, fz: field.position.z, mat: field.material.color.getHexString() }),
    stats: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, programs: (renderer.info.programs || []).length, low: lowQ }),
    setSim(sim) { curSim = sim; paintField(sim.field.colors, sim.zones); buildEggs(sim); clearRobots(); for (const rb of sim.robots) buildRobot(rb); for (const T of trails) T.len = -1; },
    focus: null,
    setMode(m) {
      cam.mode = m; let g = null;
      if (m === 'ustten') g = { t: [F / 2, F / 2, 0], dist: fitDist(1.36), pol: 0.02, az: -Math.PI / 2 };
      if (m === 'serbest') g = { t: [F / 2, F / 2, 0], dist: fitDist(1.42), pol: 0.78, az: -Math.PI / 2 };
      if (m === 'seyirci') g = { t: [F / 2, F / 2 + 0.06, -0.04], dist: fitDist(camera.aspect < 1.15 ? 1.52 : 1.4), pol: 1.0, az: -Math.PI / 2 - 0.32 }; // masanın yanında ayakta duran seyircinin gözü (≈1,6 m)
      if (m === 'takip') { cam.dist = 0.75; cam.pol = 1.0; cam.followOff = 0; cam._init = false; }
      cam.goal = g;
      if (g && firstMode) { cam.target.set(...g.t); cam.dist = g.dist; cam.pol = g.pol; cam.az = g.az; cam.goal = null; } firstMode = false;
    },
    setQuality(q) { const lo = q === 'dusuk'; lowQ = lo; renderer.setPixelRatio(lo ? 1 : Math.min(2, window.devicePixelRatio || 1)); renderer.shadowMap.enabled = !lo; sun.castShadow = !lo;
      robotBlobMat.opacity = lo ? 0.6 : 0.45; eggBlobMat.opacity = lo ? 0.55 : 0.42; for (const v of robotViews.values()) if (v.ledLight) v.ledLight.visible = !lo;
      scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(mm => { mm.needsUpdate = true; }); } }); this.resize(); },
    resize() { const r = host.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); },
    // ekran → saha düzlemi (z=0)
    pick(e) {
      const r = el.getBoundingClientRect(); const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera); const t = -rc.ray.origin.z / rc.ray.direction.z; if (!(t > 0)) return null;
      return [rc.ray.origin.x + rc.ray.direction.x * t, rc.ray.origin.y + rc.ray.direction.y * t];
    },
    render(opts) {
      const sim = curSim; if (!sim) return; const pos = rayGeo.attributes.position.array, col = rayGeo.attributes.color.array; let n = 0;
      const now = performance.now(), dt = Math.min(0.1, Math.max(1 / 60, (now - (lastT || now)) / 1000)); lastT = now;
      const seg = (x1, y1, z1, x2, y2, z2, c) => { if (n >= 198) return; colTmp.setHex(c); pos.set([x1, y1, z1, x2, y2, z2], n * 6); col.set([colTmp.r, colTmp.g, colTmp.b, colTmp.r, colTmp.g, colTmp.b], n * 6); n++; };
      sim.robots.forEach((rb, ri) => {
        const v = robotViews.get(rb); if (!v) return; const robot = v.group; const s = rb.state;
        robot.position.set(s.x, s.y, s.z ?? rb.wheelR); if (v.badge) { v.badge.position.set(s.x, s.y, v.badgeZ); v.badge.visible = opts.rozet !== false; }
        if (s.q) robot.quaternion.set(s.q.x, s.q.y, s.q.z, s.q.w); else robot.quaternion.setFromAxisAngle(zAxis, s.th);
        { const c = Math.cos(s.th), sn = Math.sin(s.th), bx = v.blobC[0], by = v.blobC[1]; const lift = Math.max(0, (s.z ?? rb.wheelR) - rb.wheelR);
          v.blob.position.set(s.x + c * bx - sn * by, s.y + sn * bx + c * by, 0.0008); v.blob.rotation.set(0, 0, s.th); v.blob.visible = lift < 0.05; }
        for (const m of v.parts) { const pp = rb.partPose(m.userData.p); m.position.set(pp.cx, pp.cy, m.userData.zc); m.rotation.set(0, 0, pp.a); }
        for (const { g, side, ax, tm } of v.wheelG) { const sy = side === 'L' ? 1 : -1, wi = rb.wheelInfo[side]; g.position.set(ax, sy * rb.track / 2, 0); g.rotation.set(0, wi.spin || 0, 0); tm.emissive.setHex(opts.rays && wi.slip ? 0x7f1010 : 0x000000); }
        if (v.led) { const c = rb.ledColor(); const hex = c === 'red' ? 0xff2a2a : c === 'blue' ? 0x2f6bff : c === 'mor' ? 0xb84bff : 0x000000; v.led.material.emissive.setHex(hex); v.led.material.emissiveIntensity = c ? 2.4 : 0;
          if (v.ledLight) { v.ledLight.color.setHex(hex || 0xffffff); v.ledLight.intensity = c ? 0.012 : 0; } if (v.glow) { v.glow.visible = !!c; if (c) v.glow.material.color.setHex(hex); } }
        for (const l of v.wires) { l.visible = !!opts.circuit; if (!opts.circuit) continue; const k = l.userData.pin; const pw = rb.duty(k), on = pw > 0; const sv = rb.servoTarget(k) != null; l.material.color.setHex(sv || (pw > 0 && pw < 1) ? 0xf59e0b : on ? 0xef4444 : 0x94a3b8); }
        if (opts.rays) for (const s2 of rb.sensors) {
          const w = rb.sensorWorld(s2);
          if (s2.type === 'HC-SR04') { const d = Sensors.ultrasonic(sim, rb, s2); const L = d == null ? 1.2 : d; for (const da of [-0.26, 0, 0.26]) seg(w.x, w.y, w.z, w.x + Math.cos(w.a + da) * L, w.y + Math.sin(w.a + da) * L, w.z, d == null ? 0x4c7dff : 0x16a34a); }
          else if (s2.type === 'IR_ENGEL' || s2.type === 'MZ80' || s2.type === 'SHARP_IR') { const hit = s2.type !== 'SHARP_IR' && Sensors.irObstacle(sim, rb, s2); const L = s2.type !== 'SHARP_IR' ? s2.range : 0.8; seg(w.x, w.y, w.z, w.x + Math.cos(w.a) * L, w.y + Math.sin(w.a) * L, w.z, hit ? 0xff3b3b : 0xf3a3a3); }
        }
        const T = trails[ri]; if (T) { const tr = rb.trail || []; T.l.visible = !!opts.trail && tr.length > 1; if (T.l.visible) updateTrail(T, tr, rb.team); }
      });
      for (let i = sim.robots.length; i < trails.length; i++) trails[i].l.visible = false;
      rayGeo.setDrawRange(0, n * 2); rayGeo.attributes.position.needsUpdate = true; rayGeo.attributes.color.needsUpdate = true;
      { const hh = RULES.EGG_H / 2, bs = RULES.EGG_R * 2.5; let bi = 0;
        sim.eggs.forEach((e, i) => { const em = eggMap[i]; if (!em) return; const hid = e._hidden !== undefined ? e._hidden : e.gone;
          if (hid) { em.mesh.setMatrixAt(em.k, zeroM); return; }
          const z = e.z !== undefined ? e.z : hh; eggDummy.position.set(e.x, e.y, z);
          if (e.q) eggDummy.quaternion.set(e.q.x, e.q.y, e.q.z, e.q.w); else { tmpQ.setFromAxisAngle(zAxis, e.phi); eggDummy.quaternion.copy(tmpQ).multiply(qx90); }
          eggDummy.scale.set(1, 1, 1); eggDummy.updateMatrix(); em.mesh.setMatrixAt(em.k, eggDummy.matrix);
          const lift = z - hh; if (eggBlobs && lift < 0.03) { const k = 1 - lift / 0.03; eggDummy.position.set(e.x, e.y, 0.0007); eggDummy.quaternion.identity(); eggDummy.scale.set(bs * (1 + lift * 10), bs * (1 + lift * 10), k); eggDummy.updateMatrix(); eggBlobs.setMatrixAt(bi++, eggDummy.matrix); } });
        for (const s of eggSets) s.mesh.instanceMatrix.needsUpdate = true;
        if (eggBlobs) { eggBlobs.count = bi; eggBlobs.instanceMatrix.needsUpdate = true; } }
      const fr = (view.focus && sim.robots.includes(view.focus)) ? view.focus : sim.robots[0]; const pose = fr ? { p: [fr.state.x, fr.state.y], yaw: fr.state.th } : { p: [F / 2, F / 2], yaw: 0 };
      // kamera: kipler arası yumuşak geçiş; takipte kare hızından bağımsız yumuşatma ve hafif ileri bakış
      if (cam.mode === 'takip') {
        const tx = pose.p[0] + Math.cos(pose.yaw) * 0.05, ty = pose.p[1] + Math.sin(pose.yaw) * 0.05; const kT = 1 - Math.exp(-dt * 10), kA = 1 - Math.exp(-dt * 4.5);
        if (!cam._init) { cam.target.set(tx, ty, 0.05); cam.az = pose.yaw + Math.PI + (cam.followOff || 0); cam._init = true; } else { cam.target.x += (tx - cam.target.x) * kT; cam.target.y += (ty - cam.target.y) * kT; cam.target.z = 0.05; }
        const want = pose.yaw + Math.PI + (cam.followOff || 0); cam.az += angDiff(want, cam.az) * kA;
      } else {
        cam._init = false;
        if (cam.goal) { const g = cam.goal, k = 1 - Math.exp(-dt * 5);
          cam.target.x += (g.t[0] - cam.target.x) * k; cam.target.y += (g.t[1] - cam.target.y) * k; cam.target.z += (g.t[2] - cam.target.z) * k;
          cam.dist += (g.dist - cam.dist) * k; cam.pol += (g.pol - cam.pol) * k; cam.az += angDiff(g.az, cam.az) * k;
          if (Math.abs(g.dist - cam.dist) < 1e-3 && Math.abs(g.pol - cam.pol) < 1e-3 && Math.abs(angDiff(g.az, cam.az)) < 1e-3) cam.goal = null; }
      }
      const sp = Math.sin(cam.pol), cp = Math.cos(cam.pol);
      camera.position.set(cam.target.x + cam.dist * sp * Math.cos(cam.az), cam.target.y + cam.dist * sp * Math.sin(cam.az), cam.target.z + cam.dist * cp);
      camera.lookAt(cam.target);
      renderer.render(scene, camera);
    },
  };
  return view;
}
