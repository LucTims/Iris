// Carrousel « astuces » Iris (images TikTok 1080×1920) à partir du même contenu.json que la vidéo.
// Usage : node carrousel.mjs <dossier-episode>  → sortie/carrousel-01.jpg … carrousel-NN.jpg (JPEG : TikTok refuse le PNG en publication automatique)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'))); }

const DIR = path.resolve(process.argv[2] || '.');
const C = JSON.parse(fs.readFileSync(path.join(DIR, 'contenu.json'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const N = C.astuces.length, TOT = N + 2;
const mark = (h = 300) => `<svg viewBox="-2 -2 63 275" height="${h}" width="${h * 63 / 275}"><circle cx="29" cy="29" r="29" fill="#BF6345"/><circle cx="29" cy="29" r="15" fill="#161616"/><path d="M54 75 5 118l9 153h29z" fill="#BF6345"/></svg>`;
const css = `*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1920px;overflow:hidden;background:#F8F8F7;font-family:'Inter Display','Inter','Noto Color Emoji',sans-serif;color:#161616;position:relative}
.bulle{position:absolute;border-radius:50%;background:#BF6345;opacity:.08}
.pied{position:absolute;bottom:330px;left:0;right:0;display:flex;justify-content:center;gap:16px}
.pt{width:54px;height:10px;border-radius:5px;background:#E7DDD8}.pt.on{background:#BF6345}
.site{position:absolute;bottom:380px;left:0;right:0;text-align:center;font-weight:800;font-size:36px;color:#BF6345}
.haut{position:absolute;top:200px;left:0;right:0;text-align:center;font-weight:800;font-size:36px;color:#BF6345;text-transform:uppercase;letter-spacing:.5px}
.num{width:210px;height:210px;border-radius:50%;background:#BF6345;color:#F8F8F7;font-weight:900;font-size:140px;display:flex;align-items:center;justify-content:center;box-shadow:0 16px 0 #161616;margin:0 auto}
.nom{margin-top:50px;font-weight:900;font-size:116px;letter-spacing:-3px;line-height:1;text-align:center;padding:0 60px}
.det{margin:50px auto 0;font-weight:600;font-size:54px;line-height:1.3;text-align:center;max-width:860px;color:#3b3532}
.puces{margin-top:50px;display:flex;flex-wrap:wrap;justify-content:center;gap:20px;padding:0 70px}
.pu{font-weight:700;font-size:40px;background:#fff;border:4px solid #161616;border-radius:60px;padding:16px 34px;box-shadow:7px 7px 0 #161616}`;
const fond = `<div class="bulle" style="width:900px;height:900px;left:-420px;top:-300px"></div><div class="bulle" style="width:700px;height:700px;right:-380px;bottom:-200px"></div>`;
const points = k => `<div class="pied">${Array.from({ length: TOT }, (_, i) => `<div class="pt ${i === k ? 'on' : ''}"></div>`).join('')}</div>`;

// Partie du titre soulignée au surligneur : C.couverture.surligne, sinon « N plateformes ».
const surligner = (t, mot) => {
  const re = mot ? new RegExp(mot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : /(\d+ plateformes)/;
  return t.replace(re, (x) => `<span style="background:linear-gradient(transparent 62%,#F0C3B2 62%)">${x}</span>`);
};
const pages = [];
// 1. Couverture
pages.push(`${fond}<div style="position:absolute;top:330px;left:0;right:0;text-align:center">
 <div style="font-weight:700;font-size:58px;color:#5b524e">${esc(C.couverture.sur)}</div>
 <div style="margin:40px 70px 0;font-weight:900;font-size:128px;line-height:1.02;letter-spacing:-4px">${surligner(esc(C.couverture.titre), C.couverture.surligne ? esc(C.couverture.surligne) : null)}</div>
 <div style="margin-top:70px;display:inline-block;font-weight:800;font-size:48px;background:#161616;color:#F8F8F7;border-radius:60px;padding:22px 46px">${esc(C.couverture.glisse)}</div>
</div><div class="site">${esc(C.fin.site)}</div>${points(0)}`);
// 2…N+1. Une astuce par image
C.astuces.forEach((a, i) => pages.push(`${fond}<div class="haut">${esc(C.bandeau)}</div>
 <div style="position:absolute;top:330px;left:0;right:0"><div class="num">${i + 1}</div><div class="nom">${esc(a.nom)}</div>
 <div class="det">${esc(a.detail)}</div><div class="puces">${a.puces.map(p => `<div class="pu">${esc(p[0])}</div>`).join('')}</div></div>
 <div class="site">${esc(C.fin.site)}</div>${points(i + 1)}`));
// Dernière : Iris
pages.push(`${fond}<div style="position:absolute;top:300px;left:0;right:0;text-align:center">${mark(300)}
 <div style="margin:50px 80px 0;font-weight:900;font-size:96px;line-height:1.05;letter-spacing:-2px">${esc(C.fin.question || "Et pour l'écrire ?")}</div>
 <div style="margin:36px 110px 0;font-weight:600;font-size:56px;line-height:1.3;color:#3b3532">${esc(C.fin.phrase || `${C.fin.titre}, de l'idée jusqu'au livre fini.`)}</div>
 <div style="margin-top:40px;font-weight:800;font-size:62px;color:#BF6345">${esc(C.fin.site)}</div>
 <div style="margin-top:56px;display:inline-block;font-weight:800;font-size:52px;background:#161616;color:#F8F8F7;border-radius:70px;padding:26px 50px">${esc(C.fin.cta)}</div>
 <div style="margin-top:34px;font-weight:700;font-size:42px;color:#5b524e">📌 Enregistre ce post pour plus tard</div>
</div>${points(TOT - 1)}`);

fs.mkdirSync(path.join(DIR, 'sortie'), { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
for (const [i, body] of pages.entries()) {
  await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(DIR, 'sortie', `carrousel-${String(i + 1).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
await b.close();
console.log('OK', pages.length, 'images');
