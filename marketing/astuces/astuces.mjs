// Vidéo « astuces » Iris (TikTok 1080×1920) : accroche, N astuces, fin Iris.
// Usage : node astuces.mjs <dossier-episode>   (contient contenu.json et voix/v0.mp3 … vN.mp3)
// La voix est découpée par phrase : chaque scène dure exactement sa phrase,
// et les sous-titres suivent le minutage mot à mot fourni par ElevenLabs.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'))); }

const DIR = path.resolve(process.argv[2] || '.');
const C = JSON.parse(fs.readFileSync(path.join(DIR, 'contenu.json'), 'utf8'));
const ICI = path.dirname(new URL(import.meta.url).pathname);
const MUSIQUE = path.join(ICI, '..', 'automation-iris', 'ressources', 'musique-quiz.mp3');
const FPS = 30, TEMPO = 1.08, DEBUT = 0.35, ECART = 0.3, QUEUE = 1.8;

// ---- Minutage des scènes (en temps de sortie, après accélération) ----
const duree = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
const scenes = []; let t = DEBUT;
C.voix.forEach((mots, i) => {
  const d = duree(path.join(DIR, 'voix', `v${i}.mp3`)) / TEMPO;
  scenes.push({ i, debut: t, fin: t + d, mots: mots.map(([m, a, b]) => [m, t + a / TEMPO, t + b / TEMPO]) });
  t += d + ECART;
});
const TOTAL = scenes.at(-1).fin + QUEUE;
const NB = Math.ceil(TOTAL * FPS);

// ---- Audio : voix accélérée + musique basse en boucle ----
fs.mkdirSync(path.join(DIR, 'sortie'), { recursive: true });
const audio = path.join(DIR, 'sortie', 'audio.m4a');
{
  const args = ['-y'];
  scenes.forEach(s => args.push('-i', path.join(DIR, 'voix', `v${s.i}.mp3`)));
  args.push('-stream_loop', '-1', '-i', MUSIQUE);
  const f = scenes.map((s, k) => `[${k}:a]atempo=${TEMPO},adelay=${Math.round(s.debut * 1000)}|${Math.round(s.debut * 1000)}[v${k}]`);
  const m = scenes.length;
  f.push(`[${m}:a]volume=0.10,atrim=0:${TOTAL.toFixed(2)},afade=t=out:st=${(TOTAL - 1.2).toFixed(2)}:d=1.2[mu]`);
  f.push(`${scenes.map((_, k) => `[v${k}]`).join('')}[mu]amix=inputs=${m + 1}:normalize=0:duration=longest,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:${TOTAL.toFixed(2)}[a]`);
  args.push('-filter_complex', f.join(';'), '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', audio);
  execFileSync('ffmpeg', args, { stdio: 'ignore' });
}

// ---- Page HTML pilotée par setT(t) ----
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mark = `<svg viewBox="-2 -2 63 275" width="70" height="320"><circle cx="29" cy="29" r="29" fill="#BF6345"/><circle cx="29" cy="29" r="15" fill="#161616"/><path d="M54 75 5 118l9 153h29z" fill="#BF6345"/></svg>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1920px;overflow:hidden;background:#F8F8F7;font-family:'Inter Display','Inter','Noto Color Emoji',sans-serif;color:#161616}
#st{position:absolute;inset:0;overflow:hidden}
.bulle{position:absolute;border-radius:50%;background:#BF6345;opacity:.08}
#haut{position:absolute;top:190px;left:0;right:0;text-align:center;font-weight:800;font-size:38px;letter-spacing:.5px;color:#BF6345;text-transform:uppercase}
#points{position:absolute;top:260px;left:0;right:0;display:flex;justify-content:center;gap:18px}
.pt{width:70px;height:12px;border-radius:6px;background:#E7DDD8;transition:none}
.pt.on{background:#BF6345}
.sc{position:absolute;left:0;right:0;top:0;bottom:0;opacity:0}
#hook{display:flex;flex-direction:column;align-items:center;justify-content:center;padding-bottom:520px}
#hook .l{font-weight:900;font-size:150px;line-height:1.02;letter-spacing:-4px;text-align:center}
#hook .l2 span{background:linear-gradient(transparent 62%,#F0C3B2 62%)}
#hook .sub{margin-top:46px;font-weight:600;font-size:52px;color:#5b524e;text-align:center;padding:0 90px;line-height:1.25}
#tip{padding-top:370px;display:flex;flex-direction:column;align-items:center}
#num{width:230px;height:230px;border-radius:50%;background:#BF6345;color:#F8F8F7;font-weight:900;font-size:150px;display:flex;align-items:center;justify-content:center;box-shadow:0 18px 0 #161616}
#nom{margin-top:56px;font-weight:900;font-size:124px;letter-spacing:-3px;text-align:center;line-height:1;padding:0 60px}
#puces{margin-top:56px;display:flex;flex-direction:column;align-items:center;gap:22px}
.pu{font-weight:700;font-size:46px;background:#fff;border:4px solid #161616;border-radius:60px;padding:18px 40px;box-shadow:8px 8px 0 #161616;opacity:0}
#fin{display:flex;flex-direction:column;align-items:center;padding-top:330px}
#fin .t{margin-top:40px;font-weight:900;font-size:92px;line-height:1.05;letter-spacing:-2px;text-align:center;padding:0 80px}
#fin .s{margin-top:30px;font-weight:800;font-size:60px;color:#BF6345}
#fin .c{margin-top:60px;font-weight:800;font-size:54px;background:#161616;color:#F8F8F7;border-radius:70px;padding:26px 50px}
#cap{position:absolute;top:1450px;left:70px;right:170px;text-align:center;font-weight:800;font-size:62px;line-height:1.25}
#cap b{white-space:nowrap;font-weight:800;padding:0 8px;border-radius:12px}
#cap b.on{background:#BF6345;color:#F8F8F7}
</style></head><body><div id="st">
<div class="bulle" id="b1" style="width:900px;height:900px;left:-420px;top:-300px"></div>
<div class="bulle" id="b2" style="width:700px;height:700px;right:-380px;bottom:-200px"></div>
<div id="haut">${esc(C.bandeau)}</div>
<div id="points">${C.astuces.map(() => '<div class="pt"></div>').join('')}</div>
<div class="sc" id="hook"><div class="l">${esc(C.accroche[0])}</div><div class="l l2"><span>${esc(C.accroche[1])}</span></div><div class="sub">${esc(C.sous_accroche)}</div></div>
<div class="sc" id="tip"><div id="num">1</div><div id="nom"></div><div id="puces"></div></div>
<div class="sc" id="fin">${mark}<div class="t">${esc(C.fin.titre)}</div><div class="s">${esc(C.fin.site)}</div><div class="c">${esc(C.fin.cta)}</div></div>
<div id="cap"></div>
</div><script>
const S=${JSON.stringify(scenes)}, A=${JSON.stringify(C.astuces)}, N=A.length;
const $=id=>document.getElementById(id);
const cl=x=>Math.max(0,Math.min(1,x)), eo=x=>1-Math.pow(1-x,3), back=x=>{const c=1.7;x=cl(x)-1;return 1+(c+1)*x*x*x+c*x*x};
// Découpe des sous-titres en morceaux de 4 mots max (coupure sur la ponctuation)
const morceaux=S.map(s=>{const out=[];let cur=[];s.mots.forEach(w=>{cur.push(w);if(cur.length>=4||/[.,?!:…]$/.test(w[0])){out.push(cur);cur=[]}});if(cur.length)out.push(cur);return out});
// Sous-titre de l'accroche : au mot C.sous_mot, sinon au début de la 2e phrase ; bouton de fin : au mot « écris »/« enregistre ».
const H=S[0].mots, iS=${JSON.stringify(C.sous_mot ?? null)}??H.findIndex((w,i)=>i>0&&/[.?!…]$/.test(H[i-1][0]));
const tSous=(H[iS>0?iS:Math.floor(H.length*.55)]||H.at(-1))[1];
const F=S.at(-1).mots, iC=F.findIndex((w,i)=>i>=3&&/^(écris|enregistre)/i.test(w[0]));
const tCta=(F[iC>=0?iC:Math.floor(F.length*.6)]||F.at(-1))[1];
let tipCourant=-1;
window.setT=function(t){
  $('b1').style.transform='translate('+Math.sin(t*.4)*30+'px,'+Math.cos(t*.3)*24+'px)';
  $('b2').style.transform='translate('+Math.cos(t*.35)*28+'px,'+Math.sin(t*.45)*22+'px)';
  let k=S.findIndex((s,i)=>t<(S[i+1]?S[i+1].debut:1e9)); if(k<0)k=S.length-1;
  const s=S[k], lt=t-s.debut, last=S.length-1;
  ['hook','tip','fin'].forEach(id=>$(id).style.opacity=0);
  const enTip=k>=1&&k<last;
  $('haut').style.opacity=enTip?1:0; $('points').style.opacity=enTip?1:0;
  document.querySelectorAll('.pt').forEach((p,i)=>p.classList.toggle('on',enTip&&i<k));
  if(k===0){const e=$('hook');e.style.opacity=1;
    e.children[0].style.transform='translateY('+(1-eo(cl(lt/.4)))*80+'px)';e.children[0].style.opacity=cl(lt/.3);
    e.children[1].style.transform='scale('+(0.6+0.4*back(cl((lt-.25)/.45)))+')';e.children[1].style.opacity=cl((lt-.25)/.2);
    e.children[2].style.opacity=cl((t-tSous)/.3);e.children[2].style.transform='translateY('+(1-eo(cl((t-tSous)/.4)))*40+'px)';}
  else if(enTip){const a=A[k-1],e=$('tip');e.style.opacity=1;
    if(tipCourant!==k){tipCourant=k;$('num').textContent=k;$('nom').textContent=a.nom;
      $('puces').innerHTML=a.puces.map(p=>'<div class="pu">'+p[0]+'</div>').join('');}
    $('num').style.transform='scale('+back(cl(lt/.4))+') rotate('+(1-eo(cl(lt/.5)))*-20+'deg)';
    const tn=s.mots[1][1]-s.debut; $('nom').style.opacity=cl((lt-tn+.15)/.2);
    $('nom').style.transform='translateY('+(1-eo(cl((lt-tn+.15)/.35)))*60+'px)';
    [...$('puces').children].forEach((el,j)=>{const w=s.mots.find(m=>m[0].toLowerCase().startsWith(a.puces[j][1].toLowerCase().replace(/[,.]$/,'')));
      const t0=w?w[1]:s.debut+1.5+j; el.style.opacity=cl((t-t0+.1)/.2); el.style.transform='translateX('+(1-back(cl((t-t0+.1)/.4)))*-120+'px)';});}
  else {const e=$('fin');e.style.opacity=1;const kids=e.children;
    for(let j=0;j<kids.length;j++){const d=j===3?(tCta-s.debut):j*.18;kids[j].style.opacity=cl((lt-d)/.3);kids[j].style.transform='translateY('+(1-eo(cl((lt-d)/.45)))*50+'px)'+(j===3&&lt>d+.5?' scale('+(1+Math.sin((lt-d)*6)*.025)+')':'');}}
  // Sous-titres
  const ms=morceaux[k]; let m=ms.findIndex(c=>t<c[c.length-1][2]+.05); if(m<0)m=ms.length-1;
  const vis=t<s.fin+.2&&t>=s.debut;
  $('cap').innerHTML=vis?ms[m].map(w=>'<b class="'+(t>=w[1]&&t<w[2]+.08?'on':'')+'">'+w[0]+'</b>').join(' '):'';
};
</script></body></html>`;
fs.writeFileSync(path.join(DIR, 'sortie', 'page.html'), html);

// ---- Rendu image par image, envoyé directement à ffmpeg ----
const sortie = path.join(DIR, 'sortie', 'video.mp4');
const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', audio,
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '20', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', sortie],
  { stdio: ['pipe', 'ignore', 'inherit'] });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
await p.goto('file://' + path.join(DIR, 'sortie', 'page.html'));
await p.evaluate(() => document.fonts.ready);
for (let f = 0; f < NB; f++) {
  await p.evaluate(x => window.setT(x), f / FPS);
  const img = await p.screenshot({ type: 'jpeg', quality: 92 });
  if (!ff.stdin.write(img)) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise(r => ff.on('close', r));
await b.close();
fs.writeFileSync(path.join(DIR, 'sortie', 'minutage.json'), JSON.stringify({ total: TOTAL, scenes: scenes.map(s => [s.debut, s.fin]) }, null, 1));
console.log('OK', sortie, TOTAL.toFixed(1) + ' s');
