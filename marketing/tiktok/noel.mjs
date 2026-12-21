import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = 1080;
// Flocons pseudo-aléatoires fixes
let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
let neige = '';
for (let i = 0; i < 70; i++) {
  const x = rnd() * S, y = rnd() * S, r = 3 + rnd() * 7, o = .25 + rnd() * .45;
  neige += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#F8F8F7" opacity="${o.toFixed(2)}"/>`;
}
// Bonnet dans le repère du signe (point centré en 29,29, rayon 29)
const bonnet = `
  <path d="M-4 22 C 4 -30, 40 -62, 98 -44 C 104 -42, 104 -34, 98 -32 C 70 -30, 62 -8, 64 18 Z" fill="#C8102E"/>
  <path d="M40 -40 C 62 -52, 84 -50, 98 -44 C 84 -44, 70 -38, 60 -26 Z" fill="#9E0B23" opacity=".55"/>
  <rect x="-10" y="10" width="80" height="20" rx="10" fill="#F8F8F7"/>
  <circle cx="102" cy="-38" r="13" fill="#F8F8F7"/>`;
const h = 271 + 64, k = S * .62 / h, w = 116 * k;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
<defs><radialGradient id="g" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#CF7355"/><stop offset="1" stop-color="#A4513A"/></radialGradient></defs>
<rect width="${S}" height="${S}" fill="url(#g)"/>${neige}
<g transform="translate(${(S - w) / 2 + 10*k} ${(S - h * k) / 2 + 64 * k}) scale(${k})">
  <circle cx="29" cy="29" r="29" fill="#F8F8F7"/><circle cx="29" cy="29" r="15" fill="#161616"/>
  <path d="M54 75 5 118l9 153h29z" fill="#F8F8F7"/>${bonnet}
</g></svg>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: S, height: S } });
await p.setContent(`<body style="margin:0">${svg}</body>`);
await p.screenshot({ path: 'profil-noel.png', clip: { x: 0, y: 0, width: S, height: S } });
// Aperçu recadré en cercle comme sur TikTok
await p.setContent(`<body style="margin:0;background:#fff;display:flex;gap:40px;padding:40px"><div style="width:400px;height:400px;border-radius:50%;overflow:hidden">${svg.replace(`width="${S}" height="${S}"`, 'width="400" height="400"')}</div><div style="width:120px;height:120px;border-radius:50%;overflow:hidden">${svg.replace(`width="${S}" height="${S}"`, 'width="120" height="120"')}</div></body>`);
await p.setViewportSize({ width: 700, height: 480 });
await p.screenshot({ path: '/tmp/claude-0/s/889233553051/scratchpad/apercu-noel.png' });
await b.close();
