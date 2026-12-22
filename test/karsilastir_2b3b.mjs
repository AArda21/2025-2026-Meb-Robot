// 2B ↔ 3B fizik karşılaştırması (her profil: 1 sn düz PWM200, 1 sn dönüş PWM170/100). Kullanım: bash kaynak/build.sh && node test/karsilastir_2b3b.mjs [depo] [profil1,profil2]
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const dir = path.resolve(process.argv[2] || '.'); const req = createRequire(import.meta.url);
const R = (await import(path.join(dir, 'node_modules/@dimforge/rapier3d-compat/rapier.es.js'))).default; await R.init();
const SIM = req(path.join(dir, 'kaynak/core3.js')); globalThis.SIM = SIM;
const P = req(path.join(dir, 'kaynak/profiles.js')); const PROF = Object.fromEntries(P.DEFAULT_PROFILES.map(p => [p.id, p]));
const src = fs.readFileSync(path.join(dir, 'kaynak/physics3d.js'), 'utf8'); const makeMatch3D = new Function('SIM', src + '\nreturn makeMatch3D;')(SIM);
const M3 = makeMatch3D(R);
const sec = (process.argv[3] || '').split(',').filter(Boolean);
const rows = [];
for (const [id, p] of Object.entries(PROF)) { if (sec.length && !sec.includes(id)) continue;
  const r = { id };
  for (const [ad, E] of [['2B', SIM.Match], ['3B', M3]]) { const t0 = Date.now();
    const d = SIM.measureMotion(p, E, { tip: 'duz', pwm: 200, sure: 1 }); const q = SIM.measureMotion(p, E, { tip: 'don', pwm: 170, sure: 1 }); const q2 = SIM.measureMotion(p, E, { tip: 'don', pwm: 100, sure: 1 });
    r[ad] = { duz: +d.mesafe_cm.toFixed(1), don170: +q.aci_der.toFixed(0), don100: +q2.aci_der.toFixed(0), ms: Date.now() - t0 }; }
  rows.push(r); console.log(id.padEnd(16), 'düz', String(r['2B'].duz).padStart(6), String(r['3B'].duz).padStart(6), ' | dön170', String(r['2B'].don170).padStart(5), String(r['3B'].don170).padStart(5), ' | dön100', String(r['2B'].don100).padStart(5), String(r['3B'].don100).padStart(5), ` (${r['2B'].ms}/${r['3B'].ms} ms)`);
}
