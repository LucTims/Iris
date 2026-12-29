// Fabrique une publication TikTok « astuces » de bout en bout : c'est ce que lance GitHub Actions (workflow iris-astuces.yml).
//   format « astuce »    : voix de Fatou (ElevenLabs, une prise par scène, avec l'instant de chaque mot) → astuces.mjs → video.mp4
//   format « carrousel » : carrousel.mjs → images 1080×1920
// Le résultat est publié en release GitHub (URL publique gratuite pour Telegram et Buffer), puis le hub Cloudflare est rappelé.
// Entrées (variables d'environnement) :
//   EPISODE_JSON  {"idee_id":…, "essai":…, "format":"astuce"|"carrousel", "contenu":{…}}  (contenu = ligne D1 tiktok_idees)
//   ELEVENLABS_API_KEY (vidéos), IRIS_HUB_URL, IRIS_SECRET, GITHUB_REPOSITORY, GH_TOKEN
// Usage : node produire.mjs <dossier de travail> [--sans-envoi]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const W = path.resolve(process.argv[2] || 'travail');
const SANS_ENVOI = process.argv.includes('--sans-envoi');
const env = (k, def) => {
  const v = process.env[k] ?? def;
  if (v === undefined) throw new Error(`variable ${k} manquante`);
  return v;
};
const EP = JSON.parse(env('EPISODE_JSON'));
const FORMAT = EP.format;
const C = EP.contenu;
const VOIX = 'Vza9yt3uSx3RXnRx6YfI';   // Fatou, la voix de toutes les vidéos Iris
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args) => String(execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] }) ?? '');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
fs.mkdirSync(path.join(W, 'voix'), { recursive: true });

// Une phrase lue par Fatou, avec l'instant de chaque caractère ; renvoie les mots [[mot, début, fin], …].
async function phrase(i, texte) {
  const mp3 = path.join(W, 'voix', `v${i}.mp3`);
  let res;
  for (const model_id of ['eleven_v4', 'eleven_multilingual_v2']) {
    for (let essai = 1; ; essai++) {
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOIX}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'content-type': 'application/json' },
        body: JSON.stringify({ text: texte, model_id, language_code: 'fr', voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.3 } }),
      });
      // On ne relance que les refus temporaires : une prise réussie est déjà facturée.
      if ((r.status === 429 || r.status >= 500) && essai < 4) { await sleep(5000 * essai); continue; }
      const txt = await r.text();
      if (r.ok) res = JSON.parse(txt);
      else log('voix', i, model_id, '→', r.status, txt.slice(0, 200));
      break;
    }
    if (res) break;
  }
  if (!res) throw new Error(`voix de la scène ${i + 1} impossible à générer`);
  fs.writeFileSync(mp3, Buffer.from(res.audio_base64, 'base64'));
  const al = res.alignment, chars = al.characters, mots = [];
  let cur = null;
  chars.forEach((ch, k) => {
    if (/\s/.test(ch)) { if (cur) mots.push(cur); cur = null; return; }
    if (!cur) cur = [ch, al.character_start_times_seconds[k], al.character_end_times_seconds[k]];
    else { cur[0] += ch; cur[2] = al.character_end_times_seconds[k]; }
  });
  if (cur) mots.push(cur);
  // « Un : » forme un seul mot à l'écran : la ponctuation isolée rejoint le mot d'avant.
  const out = [];
  for (const m of mots) {
    if (out.length && /^[:;!?»…]+$/.test(m[0])) { out.at(-1)[0] += ' ' + m[0]; out.at(-1)[2] = m[2]; }
    else out.push(m.map((x, j) => (j ? Math.round(x * 1000) / 1000 : x)));
  }
  log('voix', i + 1, '/', C.voix_textes.length, 'ok', out.length, 'mots');
  return out;
}

async function fabriquer() {
  if (FORMAT === 'astuce') {
    const voix = [];
    for (const [i, t] of C.voix_textes.entries()) voix.push(await phrase(i, t));
    fs.writeFileSync(path.join(W, 'contenu.json'), JSON.stringify({ ...C, voix }, null, 1));
    run('node', [path.join(ICI, 'astuces.mjs'), W]);
    const mp4 = path.join(W, 'sortie', 'video.mp4');
    const { total } = JSON.parse(fs.readFileSync(path.join(W, 'sortie', 'minutage.json'), 'utf8'));
    log('vidéo', (fs.statSync(mp4).size / 1e6).toFixed(1), 'Mo,', total.toFixed(1), 's');
    return { fichiers: [[mp4, 'video.mp4']], duree: total };
  }
  if (FORMAT === 'carrousel') {
    fs.writeFileSync(path.join(W, 'contenu.json'), JSON.stringify(C, null, 1));
    run('node', [path.join(ICI, 'carrousel.mjs'), W]);
    const imgs = fs.readdirSync(path.join(W, 'sortie')).filter((f) => /^carrousel-\d+\.png$/.test(f)).sort();
    log('carrousel', imgs.length, 'images');
    return { fichiers: imgs.map((f) => [path.join(W, 'sortie', f), f]) };
  }
  throw new Error(`format inconnu : ${FORMAT}`);
}

// Release GitHub : une URL publique par fichier.
function publierRelease(fichiers) {
  const tag = `iris-${FORMAT}-ep${C.episode ?? EP.idee_id}-${EP.idee_id}-${EP.essai}-${process.env.GITHUB_RUN_ID || Date.now()}`;
  const repo = env('GITHUB_REPOSITORY');
  run('gh', ['release', 'create', tag, ...fichiers.map(([f, nom]) => `${f}#${nom}`), '--repo', repo, '--prerelease',
    '--title', `${FORMAT === 'astuce' ? 'Vidéo astuces' : 'Carrousel'} · ${C.titre}`.slice(0, 120),
    '--notes', 'Publication TikTok générée automatiquement.']);
  return fichiers.map(([, nom]) => `https://github.com/${repo}/releases/download/${tag}/${nom}`);
}

async function rappel(corps) {
  if (SANS_ENVOI) return log('rappel (non envoyé)', JSON.stringify(corps));
  const hub = env('IRIS_HUB_URL').replace(/\/$/, '');
  const r = await fetch(`${hub}/webhook/iris-video`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env('IRIS_SECRET'), idee_id: EP.idee_id, essai: EP.essai, format: FORMAT, ...corps }),
  });
  log('rappel hub', r.status);
  if (!r.ok) throw new Error(`rappel hub → ${r.status} ${(await r.text()).slice(0, 300)}`);
}

let fini = false;
try {
  const { fichiers, duree } = await fabriquer();
  const urls = SANS_ENVOI ? fichiers.map(([f]) => f) : publierRelease(fichiers);
  await rappel(FORMAT === 'astuce' ? { statut: 'ok', video_url: urls[0], duree } : { statut: 'ok', images: urls });
  fini = true;
} catch (e) {
  console.error(e);
  if (!fini) try { await rappel({ statut: 'erreur', erreur: String(e.message || e).slice(0, 500) }); } catch (e2) { console.error(e2); }
  process.exit(1);
}
