// Orchestrateur GitHub Actions : fabrique la vidéo TikTok 9:16 Marto Ludo (voix ElevenLabs v4 OU Enclave ASMR 0 crédit),
// publie le MP4 en GitHub Release publique, puis rappelle boombooks-hub (/webhook/ludo-video) pour aperçu vidéo Telegram.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { synthesizeAudioBed } from './audio-synth.mjs';

const npmGlobalRoot = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], { encoding: 'utf8' }).trim();
const requireGlobal = createRequire(path.join(npmGlobalRoot, 'package.json'));
const { chromium } = requireGlobal('playwright');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.resolve(process.argv[2] || path.join(__dirname, 'work'));
fs.mkdirSync(WORK, { recursive: true });

const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || 'mvhJVdVoTWVUtL4keT7W'; // Simon - Voix Radio
const MODEL_ID = 'eleven_v4';
const FPS = 30;

async function callbackHub(payload) {
  const hub = process.env.LUDO_HUB_URL;
  const secret = process.env.LUDO_SECRET;
  if (!hub || !secret) {
    console.log('[hub] LUDO_HUB_URL ou LUDO_SECRET absent — rappel ignoré.');
    return;
  }
  const res = await fetch(`${hub}/webhook/ludo-video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Ludo-Secret': secret },
    body: JSON.stringify({ secret, ...payload }),
  });
  console.log('[hub] callback status:', res.status, await res.text());
}

async function generateVoiceElevenLabs(text, outMp3) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY manquant dans les secrets GitHub');
  const candidates = [
    { voice: VOICE_ID, model: MODEL_ID },
    { voice: VOICE_ID, model: 'eleven_multilingual_v2' },
    { voice: 'Vza9yt3uSx3RXnRx6YfI', model: MODEL_ID },
  ];
  let lastErr = '';
  for (const { voice, model } of candidates) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      console.log(`[voix] ElevenLabs ${model} / ${voice} (${text.length} car., essai ${attempt})...`);
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          model_id: model,
          language_code: 'fr',
          voice_settings: { stability: 0.48, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true, speed: 1.06 },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        fs.writeFileSync(outMp3, Buffer.from(data.audio_base64, 'base64'));
        return data.normalized_alignment || data.alignment;
      }
      lastErr = `ElevenLabs HTTP ${res.status} (${model}/${voice}): ${(await res.text()).slice(0, 260)}`;
      console.warn('[voix]', lastErr);
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      break;
    }
  }
  throw new Error(lastErr || 'Échec synthèse vocale ElevenLabs');
}

function buildTimedSpec(contenu, alignment) {
  const scenesIn = contenu.scenes || [];
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  const n = starts.length;
  const full = scenesIn.map((s) => s.narration).join(' ');
  const ratio = n / Math.max(1, full.length);
  const idx = (i) => Math.min(n - 1, Math.max(0, Math.round(i * ratio)));
  const finAudio = ends[n - 1] || 22;
  const duree = Math.round((finAudio + 1.6) * 10) / 10;

  let pos = 0;
  const segs = scenesIn.map((s) => {
    const a = pos;
    pos += s.narration.length + 1;
    return { a, b: a + s.narration.length - 1 };
  });
  const scenes = scenesIn.map((s, k) => ({
    ...s,
    debut: k === 0 ? 0 : Math.max(0, Math.round((starts[idx(segs[k].a)] - 0.1) * 100) / 100),
    fin: 0,
  }));
  scenes.forEach((s, k) => { s.fin = k < scenes.length - 1 ? scenes[k + 1].debut : duree; });

  // Sous-titres TikTok dynamiques (32 car. max par ligne)
  const sous_titres = [];
  scenesIn.forEach((s, k) => {
    const words = s.narration.split(/\s+/).filter(Boolean);
    let chunk = [], cur = segs[k].a, cStart = cur, cEnd = cur;
    const flush = () => {
      if (!chunk.length) return;
      sous_titres.push({
        texte: chunk.join(' '),
        debut: Math.round(starts[idx(cStart)] * 100) / 100,
        fin: Math.round(ends[idx(cEnd)] * 100) / 100,
      });
      chunk = [];
    };
    for (const w of words) {
      if (chunk.length && chunk.concat(w).join(' ').length > 32) flush();
      if (!chunk.length) cStart = cur;
      chunk.push(w);
      cEnd = cur + w.length - 1;
      cur += w.length + 1;
      if (/[.!?]$/.test(w) && chunk.join(' ').length > 14) flush();
    }
    flush();
  });
  return { format: 'voix', accent: contenu.accent || '#dc2626', duree, scenes, sous_titres };
}

async function renderMp4(spec, outMp4, { voicePath = null, bedPath }) {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(path.join(__dirname, 'engine-ludo.html')).href, { waitUntil: 'networkidle' });
    await page.evaluate((s) => window.loadVideo(s), spec);
    await page.evaluate(() => document.fonts.ready);

    const totalFrames = Math.ceil(spec.duree * FPS);
    const ffArgs = ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
    if (voicePath) {
      ffArgs.push('-i', voicePath, '-i', bedPath);
      ffArgs.push(
        '-filter_complex', '[1:a]aresample=44100,apad[v];[2:a]aresample=44100[b];[v][b]amix=inputs=2:normalize=0:duration=longest[aout]',
        '-map', '0:v', '-map', '[aout]'
      );
    } else {
      ffArgs.push('-i', bedPath, '-map', '0:v', '-map', '1:a');
    }
    // H.264 baseline/main + yuv420p + faststart -> lecture instantanée inline sur Telegram & Buffer TikTok (< 6 Mo)
    ffArgs.push(
      '-c:v', 'libx264', '-profile:v', 'main', '-level', '4.1', '-preset', 'veryfast', '-crf', '22',
      '-pix_fmt', 'yuv420p', '-r', String(FPS),
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
      '-t', String(spec.duree), '-movflags', '+faststart', outMp4
    );

    const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}`)))));

    for (let i = 0; i < totalFrames; i++) {
      await page.evaluate((t) => window.renderAt(t), i / FPS);
      const buf = await page.screenshot({ type: 'jpeg', quality: 86 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await done;
  } finally {
    await browser.close();
  }
}

function publishRelease(mp4Path, episode, essai) {
  const repo = process.env.GITHUB_REPOSITORY || 'LucTims/Iris';
  const tag = `ludo-ep-${episode}-v${essai}-${Date.now()}`;
  const assetName = `marto-ludo-ep${episode}-v${essai}.mp4`;
  const target = path.join(WORK, assetName);
  fs.copyFileSync(mp4Path, target);
  execFileSync('gh', ['release', 'create', tag, target, '--repo', repo, '--title', `Marto Ludo #${episode} (v${essai})`, '--notes', 'Vidéo TikTok 9:16 Marto Ludo (martoludo.online)'], { stdio: 'inherit' });
  return `https://github.com/${repo}/releases/download/${tag}/${assetName}`;
}

async function main() {
  const raw = process.env.EPISODE_JSON;
  if (!raw) throw new Error('EPISODE_JSON manquant');
  const payload = JSON.parse(raw);
  const ideeId = Number(payload.idee_id);
  const episode = Number(payload.episode || payload.contenu?.episode || 1);
  const essai = Number(payload.essai || 1);
  const format = payload.format || payload.contenu?.format || 'asmr';
  const contenu = payload.contenu || {};

  try {
    let spec;
    let voicePath = null;
    const bedPath = path.join(WORK, 'bed.wav');
    const mp4Path = path.join(WORK, 'video.mp4');

    if (format === 'voix' && Array.isArray(contenu.scenes) && contenu.scenes.length) {
      voicePath = path.join(WORK, 'voice.mp3');
      const fullText = contenu.scenes.map((s) => s.narration).join(' ');
      const alignment = await generateVoiceElevenLabs(fullText, voicePath);
      spec = buildTimedSpec(contenu, alignment);
      synthesizeAudioBed(bedPath, {
        durationSec: spec.duree,
        mode: 'voix',
        sceneStarts: spec.scenes.map((s) => s.debut),
        seed: episode * 17 + essai,
      });
    } else {
      const duree = 21.5;
      spec = { format: 'asmr', duree, contenu };
      synthesizeAudioBed(bedPath, {
        durationSec: duree,
        mode: 'asmr',
        sceneStarts: [0, 3.5, 8.0, 13.2, 18.5],
        seed: episode * 31 + essai,
      });
    }

    console.log(`[render] Marto Ludo #${episode} (${spec.format}, ${spec.duree}s)...`);
    await renderMp4(spec, mp4Path, { voicePath, bedPath });
    const sizeMb = (fs.statSync(mp4Path).size / 1048576).toFixed(2);
    console.log(`[render] Terminé : ${mp4Path} (${sizeMb} Mo)`);

    const videoUrl = publishRelease(mp4Path, episode, essai);
    console.log(`[release] URL publique : ${videoUrl}`);
    await callbackHub({ idee_id: ideeId, statut: 'ok', video_url: videoUrl, duree: spec.duree });
  } catch (err) {
    console.error('[erreur]', err);
    await callbackHub({ idee_id: ideeId, statut: 'erreur', erreur: String(err.message || err) });
    process.exit(1);
  }
}

main();
