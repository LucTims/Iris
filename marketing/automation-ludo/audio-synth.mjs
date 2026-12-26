// Synthétiseur audio procédural 0 dépendance pour Marto Ludo 9:16 TikTok.
// Mode 'voix' : groove funky-pop 114 BPM ducké sous la voix ElevenLabs v4 + bruitages UI synchronisés.
// Mode 'asmr' : accords FM cristallins + clics grille suisse + bloops + sub-thumps style Enclave (0 crédit).
import fs from 'node:fs';

const SR = 44100;

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function makeRng(seedInit) {
  let s = (seedInit >>> 0) || 42197;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function writeWavStereo(outPath, left, right) {
  const n = left.length;
  const dataSize = n * 4;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.tanh(left[i]);
    const r = Math.tanh(right[i]);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), off);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), off + 2);
    off += 4;
  }
  fs.writeFileSync(outPath, wav);
}

export function synthesizeAudioBed(outWavPath, { durationSec, mode = 'voix', sceneStarts = [], seed = 1 }) {
  const total = Math.floor(SR * durationSec);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const rand = makeRng(seed * 7919 + 1337);

  const add = (t0, dur, fn, gL = 1, gR = 1) => {
    const s0 = Math.max(0, Math.floor(t0 * SR));
    const s1 = Math.min(total, s0 + Math.floor(dur * SR));
    for (let i = s0; i < s1; i++) {
      const t = (i - s0) / SR;
      const v = fn(t, dur);
      left[i] += v * gL;
      right[i] += v * gR;
    }
  };

  const pop = (t0, pitch = 540, gain = 0.22) => {
    add(t0, 0.085, (t) => Math.sin(2 * Math.PI * (pitch * (0.65 + 0.72 * Math.min(1, t / 0.035))) * t) * Math.exp(-t * 42) * Math.min(1, t / 0.004), gain, gain);
  };
  const tick = (t0, freq = 1600, gain = 0.24, pan = 0) => {
    add(t0, 0.04, (t) => (Math.sin(2 * Math.PI * freq * (1 - 0.3 * Math.min(1, t / 0.014)) * t) * 0.75 + rand() * 0.25 * Math.exp(-t * 250)) * Math.exp(-t * 140), gain * (1 - pan * 0.35), gain * (1 + pan * 0.35));
  };
  const thump = (t0, gain = 0.34, pitch = 64) => {
    add(t0, 0.18, (t) => Math.sin(2 * Math.PI * (pitch + 90 * Math.exp(-t * 46)) * t) * Math.exp(-t * 18) * Math.min(1, t / 0.004), gain, gain);
  };
  const whoosh = (t0, dur = 0.26, gain = 0.18) => {
    let lp1 = 0, lp2 = 0;
    add(t0, dur, (t, d) => {
      const env = Math.sin(Math.PI * (t / d));
      const cut = 0.05 + 0.3 * env;
      const n = rand();
      lp1 += cut * (n - lp1);
      lp2 += cut * (lp1 - lp2);
      return lp2 * env * 2.2;
    }, gain * 0.92, gain * 1.08);
  };
  const glassChord = (t0, midis, dur = 1.6, gain = 0.14) => {
    midis.forEach((m, idx) => {
      const hz = midiToHz(m);
      const pan = 0.72 + (idx % 3) * 0.28;
      add(t0 + idx * 0.016, dur, (t, d) => {
        const att = Math.min(1, t / 0.07);
        const rel = t > d - 0.4 ? Math.max(0, (d - t) / 0.4) : 1;
        const env = att * rel * (0.35 + 0.65 * Math.exp(-t * 1.45));
        const fm = Math.sin(2 * Math.PI * hz * 2 * t) * Math.exp(-t * 4.6) * 0.36;
        return Math.sin(2 * Math.PI * hz * t + fm) * env;
      }, gain * (2 - pan), gain * pan);
    });
  };

  if (mode === 'asmr') {
    // Enclave-style ASMR + dreamy glassy FM chords (22-24s vertical reel)
    const h1 = midiToHz(50), h2 = midiToHz(57);
    for (let i = 0; i < total; i++) {
      const t = i / SR;
      const e = Math.min(1, t / 0.5) * (t > durationSec - 1.5 ? Math.max(0, (durationSec - t) / 1.5) : 1);
      const v = (Math.sin(2 * Math.PI * h1 * t) * 0.016 + Math.sin(2 * Math.PI * h2 * t) * 0.01) * e;
      left[i] += v; right[i] += v;
    }
    const chords = [
      [62, 66, 69, 73, 76],
      [59, 62, 66, 69, 73],
      [64, 67, 71, 74, 78],
      [62, 66, 69, 73, 76, 81],
    ];
    glassChord(0.05, chords[0], 2.0, 0.15);
    [0.8, 1.3, 1.8, 2.2, 2.6].forEach((t, i) => tick(t, 1500 + i * 120, 0.24, i % 2 === 0 ? -0.35 : 0.35));
    sceneStarts.forEach((st, idx) => {
      if (idx === 0) return;
      whoosh(Math.max(0, st - 0.12), 0.28, 0.2);
      thump(st, 0.34, 60 + (idx % 3) * 6);
      glassChord(st + 0.04, chords[idx % chords.length], 2.1, 0.145);
      pop(st + 0.45, 520 + idx * 60, 0.2);
      tick(st + 0.9, 1750, 0.2, 0.25);
      pop(st + 1.35, 640 + idx * 50, 0.18);
    });
    glassChord(Math.max(0, durationSec - 3.0), chords[3], 2.9, 0.16);
  } else {
    // Upbeat 114 BPM funky-pop groove ducked underneath ElevenLabs v4 voiceover
    const bpm = 114;
    const beat = 60 / bpm;
    const s16 = beat / 4;
    const prog = [
      { bass: 41, chord: [65, 69, 72, 76] },
      { bass: 38, chord: [62, 65, 69, 72] },
      { bass: 43, chord: [67, 70, 74, 77] },
      { bass: 36, chord: [64, 67, 70, 74] },
    ];
    const bars = Math.ceil(durationSec / (beat * 4));
    for (let b = 0; b < bars; b++) {
      const bs = b * beat * 4;
      const ch = prog[b % prog.length];
      for (let bt = 0; bt < 4; bt++) {
        const t = bs + bt * beat;
        if (t >= durationSec - 0.4) break;
        add(t, 0.2, (x) => Math.sin(2 * Math.PI * (52 + 100 * Math.exp(-x * 36)) * x) * Math.exp(-x * 15), 0.16, 0.16);
        if (bt === 1 || bt === 3) {
          let lp = 0;
          add(t, 0.12, (x) => { const n = rand(); lp = lp * 0.72 + n * 0.28; return (n - lp * 0.6) * Math.exp(-x * 30) * 0.55; }, 0.08, 0.085);
        }
        for (let k = 0; k < 4; k++) {
          const ht = t + k * s16;
          if (ht >= durationSec - 0.4) break;
          let prev = 0;
          add(ht, 0.04, (x) => { const n = rand(); const hp = n - prev * 0.85; prev = n; return hp * Math.exp(-x * 75); }, 0.028, 0.024);
        }
      }
      [[0, 0, 0.35], [3, 0, 0.22], [6, 12, 0.22], [8, 0, 0.32], [11, 7, 0.22]].forEach(([step, semi, d]) => {
        const nt = bs + step * s16;
        if (nt >= durationSec - 0.4) return;
        const hz = midiToHz(ch.bass + semi);
        add(nt, d * beat, (x, dd) => Math.sin(2 * Math.PI * hz * x) * Math.min(1, x / 0.008) * (x > dd - 0.03 ? Math.max(0, (dd - x) / 0.03) : 1) * 0.7, 0.12, 0.12);
      });
      glassChord(bs, ch.chord, 0.5, 0.035);
      glassChord(bs + 6 * s16, ch.chord, 0.35, 0.03);
    }
    // Duck music softly under voiceover, gentle fade out
    for (let i = 0; i < total; i++) {
      const t = i / SR;
      let env = 0.42;
      if (t < 0.3) env *= t / 0.3;
      else if (t > durationSec - 1.2) env *= Math.max(0, (durationSec - t) / 1.2);
      left[i] *= env; right[i] *= env;
    }
    // Synced UI transitions on every scene cut
    sceneStarts.forEach((st, idx) => {
      if (idx === 0) pop(0.08, 520, 0.22);
      else {
        whoosh(Math.max(0, st - 0.1), 0.22, 0.15);
        pop(st + 0.04, 540 + idx * 55, 0.22);
      }
    });
  }

  writeWavStereo(outWavPath, left, right);
}
