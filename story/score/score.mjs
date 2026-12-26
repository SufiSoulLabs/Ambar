// AMBAR original adaptive score generator.
// Usage: node score.mjs [COZY_TRACKER_DIR] [OUT_DIR]
//
// Original 4-note monsoon-stepwell motif (D - F - G - A, Raga Bhimpalasi ascending tetrachord)
// across a 16-bar @ 96 BPM grid (exact 2.50000 s/bar, 40.00000 s loop, zero sample drift at 48 kHz):
//   - calm.mp3        : tanpura-like drone, bansuri flute motif, raindrop santur, bronze sanctuary pulse (-25 LUFS)
//   - flow.mp3        : rhythmic tabla dayan/bayan, darbuka rim, sitar & wind-harp parkour drive (-23.5 LUFS)
//   - duel.mp3        : tight warrior frame-drums, marcato bowed strings, dark horns & timpani (-21 LUFS)
//   - boss.mp3        : fierce syncopated Phrygian/Bhairav storm variation (D - Eb - G - A) (-20.5 LUFS)
//   - dawn.mp3        : radiant D-major / Yaman-Bilawal resolution (D - F# - G - A) for Fifth Bell dawn (-22 LUFS)
//   - bell_climax.mp3 : dedicated one-shot bronze temple bell + dawn bloom stinger after the 1.4s silence (-19.5 LUFS)
//
// Built and rendered with cozy-tracker (MIT) + ffmpeg. All notes and arrangements are original to AMBAR.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COZY = process.argv[2] || '/home/antigravity/SufiSoulLabs/vesper/library/cozy-tracker';
const OUT = process.argv[3] || HERE;
const BUILD = path.join(os.tmpdir(), 'ambar-score-build');

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(BUILD, { recursive: true });

const BPM = 96;
const TICKS = 6;
const BARS = 16;
const PAD = 0.25; // symmetric loop padding (0.25s pre + 40.00s loop + 0.25s post = 40.50s file)
const SAMPLE_RATE = 48000;
const SAMPLES_PER_ROW = TICKS * Math.floor((SAMPLE_RATE * 2.5) / BPM); // 6 * 1250 = 7500 exact
const LOOP_SECONDS = (BARS * 16 * SAMPLES_PER_ROW) / SAMPLE_RATE;      // 40.00000 exact
const BAR_SECONDS = (16 * SAMPLES_PER_ROW) / SAMPLE_RATE;              // 2.50000 exact

const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
const nm = (n) => NOTE_NAMES[n % 12] + Math.floor(n / 12);
const volStr = (v) => `v${String(Math.max(0, Math.min(64, Math.round(v)))).padStart(2, '0')}`;

function runCozy(tool, ...args) {
  return execFileSync('node', [path.join(COZY, 'tools', tool), ...args], {
    encoding: 'utf8',
    maxBuffer: 1e8,
  });
}

function probeAudio(filePath, skipSec = 0, durSec = null) {
  const args = ['-hide_banner'];
  if (skipSec > 0) args.push('-ss', String(skipSec));
  if (durSec !== null) args.push('-t', String(durSec));
  args.push('-i', filePath, '-af', 'ebur128=peak=true,volumedetect', '-f', 'null', '-');
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 2e7 });
  const text = (res.stderr || '') + '\n' + (res.stdout || '');

  // Grab the final Summary block from ebur128
  const summaryIdx = text.lastIndexOf('Summary:');
  const summary = summaryIdx >= 0 ? text.slice(summaryIdx) : text;
  const iMatch = summary.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const lraMatch = summary.match(/LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/);
  const tpMatch = summary.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
  const maxVolMatch = text.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const meanVolMatch = text.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);

  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,bit_rate',
    '-of', 'json',
    filePath,
  ], { encoding: 'utf8' });
  let format = {};
  try {
    format = JSON.parse(probe.stdout).format || {};
  } catch {}

  return {
    lufs: iMatch ? Number(iMatch[1]) : null,
    lra: lraMatch ? Number(lraMatch[1]) : null,
    truePeakDb: tpMatch ? Number(tpMatch[1]) : null,
    maxVolumeDb: maxVolMatch ? Number(maxVolMatch[1]) : null,
    meanVolumeDb: meanVolMatch ? Number(meanVolMatch[1]) : null,
    fileDuration: format.duration ? Number(Number(format.duration).toFixed(5)) : null,
    bytes: format.size ? Number(format.size) : fs.statSync(filePath).size,
  };
}

function buildSong(name, bpm, voices, bars, { passes = 3, mixvol = 58 } = {}, write) {
  const totalRows = bars * 16;
  const channels = voices.map(() => ({}));
  const id = Object.fromEntries(voices.map((v, i) => [v[0], i]));

  const put = (ch, row, ev) => {
    if (row >= 0 && row < totalRows) channels[ch][row] = { ...channels[ch][row], ...ev };
  };
  const hit = (who, row, note, vol, fx) => {
    const ev = { note: nm(note), instrument: id[who], vol: volStr(vol) };
    if (fx) ev.fx = fx;
    put(id[who], row, ev);
  };
  const cut = (who, row) => {
    if (row >= 0 && row < totalRows && !channels[id[who]][row]?.note) {
      put(id[who], row, { note: '^^' });
    }
  };
  const pluck = (who, row, note, len, vol, fx) => {
    hit(who, row, note, vol, fx);
    cut(who, row + len);
  };
  const sing = (who, row, note, len, vol, vib = false) => {
    // Expressive wind/bowed envelope: breath onset, bloom, gentle release before cut
    hit(who, row, note, vol * 0.72);
    for (let i = 1; i < len; i++) {
      let shaped = vol * 0.94;
      if (i === 1) shaped = vol;
      else if (i === len - 1) shaped = vol * 0.25;
      else if (i === len - 2 && len > 4) shaped = vol * 0.62;
      const ev = { vol: volStr(shaped) };
      if (vib && i >= 4 && i < len - 1) ev.fx = 'H82';
      put(id[who], row + i, ev);
    }
    cut(who, row + len);
  };
  const hold = (who, row, note, len, vol) => {
    // Smooth pad/drone swell in, gentle mid-breath motion (avoids static unattended loops), fade before cut
    const rise = Math.max(2, Math.min(6, len >> 2));
    hit(who, row, note, 2);
    for (let i = 1; i <= rise; i++) {
      put(id[who], row + i, { vol: volStr((vol * i) / rise) });
    }
    const fall = Math.min(4, Math.max(2, len >> 3));
    const bodyEnd = len - fall - 1;
    for (let i = rise + 8; i < bodyEnd; i += 8) {
      const wave = ((i >> 3) % 2 === 0 ? 0.92 : 1.0);
      put(id[who], row + i, { vol: volStr(vol * wave) });
    }
    for (let i = 1; i <= fall; i++) {
      put(id[who], row + bodyEnd + i, { vol: volStr(vol * (1 - i / (fall + 1))) });
    }
    if (row + len < totalRows) cut(who, row + len);
    else put(id[who], totalRows - 1, { note: '^^' });
  };
  const glide = (who, row, note, vol, speed = 'G28') => {
    // Meend / bowed portamento slide to target pitch
    put(id[who], row, { note: nm(note), instrument: id[who], vol: volStr(vol), fx: speed });
  };

  write({ hit, cut, pluck, sing, hold, glide, totalRows });

  const patterns = [];
  for (let p = 0; p < totalRows / 64; p++) {
    patterns.push({
      name: `${name} ${p + 1}`,
      rows: 64,
      channels: channels.map((c) =>
        Object.fromEntries(
          Object.entries(c)
            .filter(([r]) => Number(r) >= p * 64 && Number(r) < p * 64 + 64)
            .map(([r, ev]) => [Number(r) - p * 64, ev])
        )
      ),
    });
  }

  const once = patterns.map((_, i) => i);
  const order = [];
  for (let p = 0; p < passes; p++) order.push(...once);

  const songJson = {
    title: `AMBAR ${name}`,
    bpm,
    ticks: TICKS,
    mixvol,
    samples: voices.map((v) => ({ name: v[0], synth: { preset: v[1], ...(v[3] || {}) } })),
    channelnames: Object.fromEntries(voices.map((v, i) => [i, v[0]])),
    channelpan: voices.map((v) => v[2]),
    patterns,
    order,
  };

  const jsonPath = path.join(BUILD, `${name}.json`);
  const itPath = path.join(BUILD, `${name}.it`);
  fs.writeFileSync(jsonPath, JSON.stringify(songJson, null, 2));

  // Validate + lint every song
  const lintRes = spawnSync('node', [path.join(COZY, 'tools', 'lint.js'), jsonPath], { encoding: 'utf8' });
  if (lintRes.status === 2) {
    throw new Error(`cozy-tracker lint failed for ${name}:\n${lintRes.stderr}\n${lintRes.stdout}`);
  }
  const lintLines = (lintRes.stdout || '').trim().split('\n').filter(Boolean);
  const summaryLine = lintLines[lintLines.length - 1] || 'ok';
  console.log(`[lint ${name.padEnd(11)}] ${summaryLine}`);

  runCozy('json2it.js', jsonPath, itPath);
  const rowSamples = TICKS * Math.floor((SAMPLE_RATE * 2.5) / bpm);
  const passLen = (totalRows * rowSamples) / SAMPLE_RATE;

  const resolveSolo = (voiceNames) =>
    voiceNames.map((v) => id[typeof v === 'string' ? v : v[0]]).join(',');

  return {
    name,
    passLen,
    id,
    renderLoopStem(stemName, voiceNames, targetLufs, bitrate = '112k') {
      const wavPath = path.join(BUILD, `${stemName}.wav`);
      const solo = resolveSolo(voiceNames);
      runCozy('render.js', itPath, wavPath, '--solo', solo, '--no-loudness');

      // Measure integrated LUFS of the exact middle pass (pass 2: [passLen, 2 * passLen])
      const rawStats = probeAudio(wavPath, passLen, passLen);
      const gainDb = rawStats.lufs !== null ? Number((targetLufs - rawStats.lufs).toFixed(2)) : 0;

      // Extract symmetric loop-padded region: [passLen - PAD, passLen + passLen + PAD]
      const mp3Path = path.join(OUT, `${stemName}.mp3`);
      execFileSync('ffmpeg', [
        '-y', '-loglevel', 'error',
        '-ss', String(passLen - PAD),
        '-t', String(passLen + PAD * 2),
        '-i', wavPath,
        '-af', `volume=${gainDb}dB,alimiter=limit=0.84:attack=3:release=50:level=false`,
        '-ar', String(SAMPLE_RATE),
        '-ac', '2',
        '-c:a', 'libmp3lame',
        '-b:a', bitrate,
        mp3Path,
      ]);

      // Measure the final encoded MP3 over the exact active loop window [PAD, PAD + passLen]
      const finalStats = probeAudio(mp3Path, PAD, passLen);
      console.log(
        `[stem ${stemName.padEnd(11)}] raw=${rawStats.lufs?.toFixed(1)} LUFS  gain=${gainDb >= 0 ? '+' : ''}${gainDb.toFixed(2)} dB  final=${finalStats.lufs?.toFixed(2)} LUFS  TP=${finalStats.truePeakDb?.toFixed(2)} dBTP  LRA=${finalStats.lra?.toFixed(1)} LU  size=${(finalStats.bytes / 1024).toFixed(1)} KB`
      );

      return {
        file: `${stemName}.mp3`,
        duration: Number(passLen.toFixed(5)),
        pad: PAD,
        loopStart: PAD,
        loopEnd: Number((PAD + passLen).toFixed(5)),
        bpm,
        bars,
        barDuration: Number((passLen / bars).toFixed(5)),
        lufs: finalStats.lufs,
        truePeakDb: finalStats.truePeakDb,
        maxVolumeDb: finalStats.maxVolumeDb,
        lra: finalStats.lra,
        bytes: finalStats.bytes,
        fileDuration: finalStats.fileDuration,
      };
    },
    renderOneShot(stemName, voiceNames, targetLufs, trimSeconds, bitrate = '112k') {
      const wavPath = path.join(BUILD, `${stemName}.wav`);
      const solo = resolveSolo(voiceNames);
      runCozy('render.js', itPath, wavPath, '--solo', solo, '--end', 'ring-out', '--tail', '1.5', '--no-loudness');

      const rawStats = probeAudio(wavPath, 0, trimSeconds);
      const gainDb = rawStats.lufs !== null ? Number((targetLufs - rawStats.lufs).toFixed(2)) : 0;

      const mp3Path = path.join(OUT, `${stemName}.mp3`);
      execFileSync('ffmpeg', [
        '-y', '-loglevel', 'error',
        '-t', String(trimSeconds),
        '-i', wavPath,
        '-af', `volume=${gainDb}dB,afade=t=out:st=${(trimSeconds - 0.6).toFixed(2)}:d=0.6,alimiter=limit=0.84:attack=3:release=50:level=false`,
        '-ar', String(SAMPLE_RATE),
        '-ac', '2',
        '-c:a', 'libmp3lame',
        '-b:a', bitrate,
        mp3Path,
      ]);

      const finalStats = probeAudio(mp3Path, 0, null);
      console.log(
        `[shot ${stemName.padEnd(11)}] raw=${rawStats.lufs?.toFixed(1)} LUFS  gain=${gainDb >= 0 ? '+' : ''}${gainDb.toFixed(2)} dB  final=${finalStats.lufs?.toFixed(2)} LUFS  TP=${finalStats.truePeakDb?.toFixed(2)} dBTP  size=${(finalStats.bytes / 1024).toFixed(1)} KB`
      );

      return {
        file: `${stemName}.mp3`,
        duration: finalStats.fileDuration,
        oneShot: true,
        bpm,
        lufs: finalStats.lufs,
        truePeakDb: finalStats.truePeakDb,
        maxVolumeDb: finalStats.maxVolumeDb,
        bytes: finalStats.bytes,
      };
    },
  };
}

const manifest = {
  title: 'AMBAR — Original Adaptive Score',
  motif: 'D - F - G - A (Raga Bhimpalasi ascending tetrachord -> Bhairav-Phrygian boss -> D Major dawn)',
  bpm: BPM,
  ticks: TICKS,
  bars: BARS,
  barDuration: Number(BAR_SECONDS.toFixed(5)),
  loopDuration: Number(LOOP_SECONDS.toFixed(5)),
  pad: PAD,
  sampleRate: SAMPLE_RATE,
  layers: {
    calm: 'calm.mp3',
    flow: 'flow.mp3',
    duel: 'duel.mp3',
    boss: 'boss.mp3',
    dawn: 'dawn.mp3',
  },
  loud: {
    calm: 1.0,
    flow: 1.0,
    duel: 1.0,
    boss: 1.0,
    dawn: 1.0,
  },
  stems: {},
  stingers: {},
};

// ============================================================================
// 1. MONSOON STEPWELL SUITE (16 bars @ 96 BPM = 40.00000s exact)
//    Shared modal D Bhimpalasi harmonic canvas so calm, flow, and duel
//    crossfade OR stack vertically on any bar boundary with zero harmonic clash.
// ============================================================================
{
  // Modal chords in authentic Raga Bhimpalasi / D Dorian (Sa-Re-ga-Ma-Pa-Dha-ni: D E F G A B C)
  // Using Shuddha Dha (B natural) guarantees zero minor-2nd clashes against the D-A tanpura drone.
  const Dm7  = [62, 65, 69, 72]; // D F A C
  const Dsus = [62, 67, 69, 72]; // D G A C
  const G6   = [62, 67, 69, 71]; // D G A B (Dorian IV)
  const Am7  = [64, 67, 69, 72]; // E G A C
  const Fmj  = [65, 69, 72, 76]; // F A C E
  const C69  = [60, 64, 67, 69]; // C E G A
  const Em7  = [64, 67, 71, 74]; // E G B D
  const Cs4  = [60, 65, 67, 74]; // C F G D

  const chords = [
    Dm7, Dsus, G6,  Am7,   // A  (bars 0-3): Stepwell Mist
    Dm7, Fmj,  G6,  Am7,   // A' (bars 4-7): Gathering Clouds
    C69, G6,   Em7, Am7,   // B  (bars 8-11): Sanctuary Breath / Valley
    Dm7, G6,   Cs4, Dm7,   // C  (bars 12-15): Monsoon Surge & Home
  ];
  const roots = [
    38, 38, 31, 33,  // D3 D3 G2 A2
    38, 29, 31, 33,  // D3 F2 G2 A2
    36, 31, 28, 33,  // C3 G2 E2 A2
    38, 31, 36, 38,  // D3 G2 C3 D3
  ];

  // Signature 4-note AMBAR motif: D - F - G - A (1 - b3 - 4 - 5, Bhimpalasi ascent)
  // phrased with dotted-8th/16th breath and Bhimpalasi avarohana descent (C - B - A - G - F - E - D)
  const fluteMotif = [
    // Bars 0-1: Primary statement
    [0, 74, 3], [3, 77, 3], [6, 79, 2], [8, 81, 10],
    [20, 79, 3], [23, 77, 3], [26, 76, 2], [28, 74, 4],
    // Bars 2-3: Reaching up to Shuddha Dha (B6) then settling to E
    [32, 74, 3], [35, 77, 3], [38, 79, 2], [40, 83, 6],
    [48, 81, 6], [54, 79, 4], [58, 76, 4],
    // Bars 4-5: Climbing to luminous C7
    [64, 74, 3], [67, 77, 3], [70, 79, 2], [72, 81, 6],
    [80, 84, 8], [88, 81, 4], [92, 79, 3],
    // Bars 6-7: Descending mist cadence
    [96, 77, 4], [100, 79, 4], [104, 81, 6],
    [112, 79, 4], [116, 76, 4], [120, 74, 6],
    // Bars 8-9: Flute rests (deliberate valley for space & santur shimmer)
    // Bars 10-11: Low intimate bansuri answer (octave 5)
    [160, 62, 4], [164, 65, 4], [168, 67, 6], [176, 69, 9], [186, 67, 4],
    // Bars 12-15: Full soaring statement up to D7 and home to D6
    [192, 74, 3], [195, 77, 3], [198, 79, 2], [200, 81, 6], [206, 86, 8],
    [216, 84, 4], [220, 81, 4], [224, 79, 4], [228, 77, 4], [232, 76, 6],
    [240, 74, 10],
  ];

  const calmVoices = ['droneD', 'droneA', 'air', 'gong', 'santur1', 'santur2', 'flute', 'fluteEco', 'bell', 'cbass'];
  const flowVoices = ['tabla', 'bayan', 'tek', 'shaker', 'sitar', 'harp1', 'harp2', 'koto'];
  const duelVoices = ['taiko', 'dkick', 'dsnare', 'dtek', 'timp', 'dbass', 'bow1', 'bow2', 'soloStr', 'horn', 'crash'];

  const voices = [
    // Calm stem
    ['droneD', 'reed.drone', 24],
    ['droneA', 'reed.drone', 40],
    ['air', 'pad.air', 32],
    ['gong', 'perc.gong', 32],
    ['santur1', 'keys.dulcimer', 18],
    ['santur2', 'keys.dulcimer', 46],
    ['flute', 'lead.flute', 34],
    ['fluteEco', 'lead.flute', 52],
    ['bell', 'bell.clear', 48],
    ['cbass', 'bass.upright', 32],
    // Flow stem (parkour & wind-glide propulsion)
    ['tabla', 'drum.tabla', 24],
    ['bayan', 'drum.frame', 34, { freqStart: 125, sweep: 4 }],
    ['tek', 'drum.darbuka.tek', 44],
    ['shaker', 'shaker', 50],
    ['sitar', 'pluck.sitar', 22],
    ['harp1', 'pluck.harp', 16],
    ['harp2', 'pluck.harp', 48],
    ['koto', 'pluck.koto', 40],
    // Duel stem (martial-arts combat tension)
    ['taiko', 'drum.frame', 32, { click: 0.5, drive: 1.6, overtone: 0.3 }],
    ['dkick', 'kick.punch', 32],
    ['dsnare', 'snare.tight', 34],
    ['dtek', 'drum.darbuka.tek', 46],
    ['timp', 'perc.timpani', 26],
    ['dbass', 'bass.pluck', 32, { drive: 1.6 }],
    ['bow1', 'strings.ensemble', 16, { attack: 0.025, fall: 0.12, accent: 0.6 }],
    ['bow2', 'strings.ensemble', 48, { attack: 0.025, fall: 0.12, accent: 0.6 }],
    ['soloStr', 'strings.solo', 38],
    ['horn', 'brass.horns', 24],
    ['crash', 'cymbal.crash', 38],
  ];

  const s = buildSong('monsoon', BPM, voices, BARS, { passes: 3, mixvol: 56 }, (o) => {
    // --- CALM: Tanpura drone breathing in 4-bar phrases + subtle monsoon air
    for (let phrase = 0; phrase < 4; phrase++) {
      const r = phrase * 64;
      const quiet = phrase === 2;
      o.hold('droneD', r, 38, 63, quiet ? 16 : 21); // D3
      o.hold('droneA', r, 45, 63, quiet ? 12 : 16); // A3
      o.hold('air', r, 62, 63, quiet ? 10 : 8);
    }
    // Deep bronze sanctuary temple pulse (F-5 sounds D3, C-5 sounds A2 on perc.gong)
    o.hit('gong', 0, 65, 36);
    o.cut('gong', 62);
    o.hit('gong', 128, 60, 28);
    o.cut('gong', 190);
    o.hit('gong', 192, 65, 34);
    o.cut('gong', 252);

    // Bansuri bamboo-flute stating the 4-note AMBAR motif + soft delayed echo
    for (const [r, n, l] of fluteMotif) {
      o.sing('flute', r, n, l, 38, l >= 6);
      if (l >= 6 && r + 4 < 252) {
        o.sing('fluteEco', r + 4, n, Math.min(l - 2, 5), 13, false);
      }
    }

    // Per-bar arrangement across all three synchronized layers
    chords.forEach((c, b) => {
      const r = b * 16;
      const root = roots[b];
      const valley = b === 8 || b === 9;
      const surge = b >= 12;

      // ---- CALM per bar: sparse santur raindrops, bronze chime answers, warm upright roots
      const santurSteps = valley ? [0, 4, 8, 12] : [0, 3, 6, 10, 14];
      santurSteps.forEach((q, idx) => {
        const chName = idx % 2 === 0 ? 'santur1' : 'santur2';
        const note = c[idx % c.length] + (q >= 10 ? 12 : 0);
        const clamped = Math.min(84, note);
        o.hit(chName, r + q, clamped, valley ? 20 : q === 0 ? 28 : 21);
      });
      if (b % 2 === 1) {
        o.hit('bell', r + 12, Math.min(86, c[2] + 12), 18);
      }
      if (!valley) {
        o.hit('cbass', r, root, 42);
        if (b % 2 === 1) o.hit('cbass', r + 10, root + (root < 36 ? 7 : -5), 30);
      } else {
        o.hit('cbass', r, root, 30);
      }

      // ---- FLOW per bar: kinetic Teentaal-inspired tabla + bayan + sitar + wind-harp
      // Tabla dayan: A#4 (58) = exact D4 tonic, D#5 (63) = exact G4 fourth!
      const tablaPattern = valley
        ? [[0, 58, 34, false], [6, 58, 24, true], [10, 63, 28, false], [14, 58, 22, true]]
        : [
            [0, 58, 52, false], [2, 58, 22, true], [4, 63, 34, false], [6, 58, 44, false],
            [8, 58, 26, true], [10, 58, 46, false], [12, 63, 38, false], [14, 58, 30, true],
          ];
      for (const [q, n, vol, damp] of tablaPattern) {
        o.hit('tabla', r + q, n, vol);
        if (damp) o.cut('tabla', r + q + 1);
      }
      // Tabla bayan (gliding frame bass)
      for (const q of valley ? [0, 10] : [0, 6, 10, 14]) {
        o.hit('bayan', r + q, q === 14 ? 62 : 59, q === 0 ? 52 : 36);
      }
      // Crisp darbuka rim ghosts
      for (const [q, vol] of valley ? [[4, 20], [12, 24]] : [[3, 22], [4, 38], [7, 18], [11, 22], [12, 42], [15, 24]]) {
        o.hit('tek', r + q, q === 12 ? 62 : 60, vol);
      }
      // Monsoon wind shaker
      for (let i = 0; i < 16; i += 2) {
        o.hit('shaker', r + i, 60, i % 4 === 2 ? 22 : 12);
      }
      // Rhythmic sitar counter-pattern (within C-4..C-6: 48..72)
      const sitarNotes = [
        [0, c[0] - 12], [3, c[1] - 12], [6, c[2] - 12],
        [8, c[0]], [11, c[2] - 12], [14, c[1] - 12],
      ];
      if (!valley) {
        sitarNotes.forEach(([q, n], idx) => {
          const pitch = Math.max(50, Math.min(72, n));
          if (idx === 3) o.glide('sitar', r + q, pitch, 34, 'G24');
          else o.hit('sitar', r + q, pitch, q === 0 ? 38 : 28);
        });
      } else {
        // Light airy octave calls in valley
        o.hit('sitar', r + 2, 62, 28);
        o.hit('sitar', r + 10, 69, 26);
      }
      // Wind-glide sweeping harps (especially soaring in B & C)
      const harpStride = valley || surge ? 2 : 4;
      for (let i = 0; i < 16; i += harpStride) {
        const chName = (i / harpStride) % 2 === 0 ? 'harp1' : 'harp2';
        const tone = c[(i / harpStride) % c.length] + (i >= 8 ? 12 : 0);
        o.hit(chName, r + i, Math.min(81, tone), surge ? 30 : 24);
      }
      // Koto rhythmic pulse
      for (const [q, idx] of [[0, 0], [4, 2], [6, 1], [10, 2], [12, 3]]) {
        o.hit('koto', r + q, Math.min(79, c[idx]), valley ? 16 : 24);
      }

      // ---- DUEL per bar: tight martial-arts drums + marcato bowed strings + dark horns
      const taikoHits = valley ? [0, 8] : [0, 3, 6, 10, 12, 14];
      for (const q of taikoHits) {
        o.hit('taiko', r + q, q === 0 || q === 10 ? 58 : 60, q === 0 ? 58 : 42);
      }
      for (const q of valley ? [0, 8] : [0, 6, 8, 14]) {
        o.hit('dkick', r + q, 60, q === 0 ? 56 : 44);
      }
      if (!valley) {
        o.hit('dsnare', r + 4, 60, 48);
        o.hit('dsnare', r + 12, 60, 52);
        if (b % 4 === 3) {
          // Crisp martial fill into the next phrase
          o.hit('dsnare', r + 13, 60, 26);
          o.hit('dsnare', r + 14, 61, 36);
          o.hit('dsnare', r + 15, 60, 46);
        }
      }
      for (let i = 0; i < 16; i += 2) {
        if (!valley || i % 4 === 2) {
          o.hit('dtek', r + i, i % 4 === 2 ? 62 : 60, i % 4 === 2 ? 32 : 18);
        }
      }
      // Timpani cadence punctuation (within C-3..C-5: 36..60)
      const timpNote = root < 36 ? root + 12 : root;
      o.hit('timp', r, timpNote, valley ? 32 : 46);
      if (b % 4 === 3) {
        for (let i = 10; i < 16; i++) {
          o.hit('timp', r + i, 38, 18 + (i - 10) * 6);
        }
      }
      // Taut rhythmic bass pluck
      const bassSteps = valley
        ? [[0, 0, 4, 42], [8, 0, 4, 36]]
        : [[0, 0, 2, 50], [3, 0, 2, 36], [6, 12, 2, 38], [8, 0, 2, 46], [10, 7, 2, 36], [14, 12, 2, 38]];
      for (const [q, off, len, vol] of bassSteps) {
        o.pluck('dbass', r + q, Math.min(55, root + off), len, vol);
      }
      // Marcato bowed string ostinato (within C-3..C-6: 36..72)
      const bowStep = valley ? 4 : 2;
      for (let i = 0; i < 16; i += bowStep) {
        const n1 = Math.max(48, Math.min(69, c[(i >> 1) % c.length] - 12));
        const n2 = Math.max(52, Math.min(72, c[((i >> 1) + 2) % c.length]));
        const accent = i % 4 === 0 ? 34 : 22;
        o.pluck('bow1', r + i, n1, 1, valley ? 20 : accent);
        o.pluck('bow2', r + i, n2, 1, valley ? 16 : accent - 4);
      }
      // Section crash accents
      if (b === 0 || b === 12) {
        o.hit('crash', r, 60, 34);
      }
    });

    // DUEL lead lines: fierce bowed solo string + low horn answering the 4-note AMBAR motif
    const duelSolo = [
      // Bars 0-3: Sharp bowed motif
      [0, 62, 3], [3, 65, 3], [6, 67, 2], [8, 69, 7],
      [16, 72, 3], [20, 69, 3], [24, 67, 4], [28, 65, 3],
      [32, 62, 3], [35, 65, 3], [38, 67, 2], [40, 71, 6],
      [48, 69, 5], [54, 67, 4], [58, 64, 4],
      // Bars 4-7: Ascending sparring counter-line
      [64, 74, 3], [67, 77, 3], [70, 79, 2], [72, 81, 6],
      [80, 84, 6], [88, 81, 4], [92, 79, 3],
      [96, 77, 3], [100, 79, 3], [104, 81, 5], [112, 79, 4], [116, 76, 4], [120, 74, 5],
      // Bars 10-11: Tense low bowed build out of the valley
      [160, 62, 4], [164, 65, 4], [168, 67, 4], [172, 69, 4], [176, 72, 8], [186, 69, 4],
      // Bars 12-15: Full fierce climax
      [192, 74, 3], [195, 77, 3], [198, 79, 2], [200, 81, 6], [206, 86, 7],
      [216, 84, 3], [220, 81, 3], [224, 79, 3], [228, 77, 3], [232, 76, 5], [240, 74, 9],
    ];
    for (const [r, n, l] of duelSolo) {
      o.sing('soloStr', r, n, l, 36, l >= 6);
    }
    // Dark low brass horns reinforcing the motif (strictly F-3..F-5 = 41..65)
    const duelHorns = [
      [0, 50, 3], [3, 53, 3], [6, 55, 2], [8, 57, 10],
      [32, 55, 6], [40, 59, 6], [48, 57, 10],
      [64, 50, 3], [67, 53, 3], [70, 55, 2], [72, 57, 8],
      [80, 60, 8], [96, 55, 6], [112, 57, 10],
      [160, 59, 12], [176, 57, 12],
      [192, 50, 3], [195, 53, 3], [198, 55, 2], [200, 57, 6], [206, 62, 10],
      [224, 60, 8], [240, 50, 12],
    ];
    for (const [r, n, l] of duelHorns) {
      o.sing('horn', r, n, l, 42, false);
    }
  });

  manifest.stems.calm = s.renderLoopStem('calm', calmVoices, -25.0);
  manifest.stems.flow = s.renderLoopStem('flow', flowVoices, -23.5);
  manifest.stems.duel = s.renderLoopStem('duel', duelVoices, -21.0);
}

// ============================================================================
// 2. THE STORM-WARDEN BOSS THEME (16 bars @ 96 BPM = 40.00000s exact)
//    Fierce syncopated Bhairav-Phrygian minor variation of the 4-note motif:
//    D - Eb - G - A (and D - F - G - Ab tension) over relentless 3+3+2 drums,
//    bronze deflect clanks, war-shehnai, bowed fury, and an eye-of-the-storm drop.
// ============================================================================
{
  const bossVoices = [
    ['kick', 'kick.punch', 32],
    ['taiko', 'drum.frame', 28, { click: 0.55, drive: 1.8, overtone: 0.35 }],
    ['snare', 'snare.tight', 34],
    ['tek', 'drum.darbuka.tek', 46],
    ['clank', 'perc.clank', 50],
    ['timp', 'perc.timpani', 24],
    ['sub', 'bass.pluck', 32, { drive: 2.2 }],
    ['ost1', 'strings.ensemble', 14, { attack: 0.02, fall: 0.1, accent: 0.7 }],
    ['ost2', 'strings.ensemble', 50, { attack: 0.02, fall: 0.1, accent: 0.7 }],
    ['choir1', 'pad.vowel', 20],
    ['choir2', 'pad.vowel', 44],
    ['horn', 'brass.horns', 24],
    ['hornLow', 'brass.horns', 40],
    ['shehnai', 'reed.oboe', 36],
    ['soloStr', 'strings.solo', 42],
    ['crash', 'cymbal.crash', 36],
  ];

  // Phrygian-Bhairav root arc anchored on D (38) and menacing Eb (39) / Ab (44) / G (43) / A (45)
  const roots = [
    38, 38, 39, 38,  // Bars 0-3: D - D - Eb - D
    38, 39, 43, 45,  // Bars 4-7: D - Eb - G - A
    38, 39, 43, 44,  // Bars 8-11: Eye of the storm (bars 8-9 hush) -> tritone surge Ab
    38, 39, 43, 45,  // Bars 12-15: Full Storm-Warden wrath
  ];
  // Choir voicings strictly within F-4..C-6 (53..72), consonant with each bar's root
  const choirHi = [62, 62, 63, 62, 65, 67, 70, 69, 62, 63, 67, 68, 65, 67, 70, 69];
  const choirLo = [57, 57, 58, 57, 57, 58, 62, 64, 57, 58, 62, 63, 57, 58, 62, 64];

  const s = buildSong('boss', BPM, bossVoices, BARS, { passes: 3, mixvol: 56 }, (o) => {
    roots.forEach((root, b) => {
      const r = b * 16;
      const hush = b === 8 || b === 9;

      // Syncopated 3+3+2 + 3+3+2 martial boss groove
      for (const q of hush ? [0, 6, 10] : [0, 3, 6, 8, 11, 14]) {
        o.hit('kick', r + q, 60, q === 0 ? 60 : 48);
        o.hit('taiko', r + q, q % 8 === 0 ? 57 : 60, q === 0 ? 56 : 44);
      }
      if (!hush) {
        o.hit('snare', r + 4, 60, 50);
        o.hit('snare', r + 12, 60, 54);
        if (b % 4 === 3) {
          for (let i = 12; i < 16; i++) o.hit('snare', r + i, 60, 30 + (i - 12) * 8);
        }
      }
      for (let i = 0; i < 16; i++) {
        if (!hush && (i % 2 === 0 || i === 3 || i === 11)) {
          o.hit('tek', r + i, i % 4 === 2 ? 62 : 60, i % 4 === 2 ? 32 : 18);
        }
      }
      // Bronze blade/bracer clank accents on offbeat syncopations
      if (!hush && (b % 2 === 1 || b >= 12)) {
        o.hit('clank', r + 6, b >= 12 ? 62 : 55, 28);
        if (b >= 12) o.hit('clank', r + 14, 60, 24);
      }
      // Thunder timpani
      if (b % 4 === 3) {
        for (let i = 8; i < 16; i++) o.hit('timp', r + i, 38, 18 + (i - 8) * 5);
      } else {
        o.hit('timp', r, root, hush ? 36 : 52);
        if (!hush) o.hit('timp', r + 6, root === 38 ? 45 : root, 36);
      }

      // Driving syncopated bass
      for (const q of hush ? [0, 6, 10] : [0, 2, 3, 6, 8, 10, 11, 14]) {
        const oct = q === 6 || q === 14 ? 12 : 0;
        o.pluck('sub', r + q, Math.min(55, root + oct), q % 8 === 0 ? 2 : 1, q % 8 === 0 ? 50 : 38);
      }

      // Relentless bowed Phrygian string ostinato (root + 5th + octave power engine, C-3..C-6 = 36..72)
      const ostStep = hush ? 2 : 1;
      const semiPat = [0, 0, 7, 0, 5, 0, 7, 12, 0, 0, 7, 0, 5, 7, 12, 7];
      for (let i = 0; i < 16; i += ostStep) {
        const p1 = Math.max(48, Math.min(72, root + 12 + semiPat[i]));
        const p2 = Math.max(50, Math.min(72, root + 24 + (i % 4 === 2 ? 7 : 0)));
        o.pluck('ost1', r + i, p1, 1, hush ? 16 : i % 3 === 0 ? 30 : 18);
        if (!hush && i % 2 === 0) o.pluck('ost2', r + i, p2, 1, i % 4 === 0 ? 24 : 15);
      }

      // Dark storm choir swells
      o.hold('choir1', r, choirHi[b], 16, hush ? 30 : 20);
      o.hold('choir2', r, choirLo[b], 16, hush ? 24 : 16);

      if (b === 0 || b === 10 || b === 12) {
        o.hit('crash', r, 60, 40);
      }
    });

    // Warped AMBAR 4-note motif: D - Eb - G - A (Storm-Warden's jagged defiance!)
    // Horns strictly within F-3..F-5 (41..65)
    const bossHornPhrases = [
      // Bars 0-3
      [0, 50, 3], [3, 51, 3], [6, 55, 2], [8, 57, 10],
      [20, 56, 4], [24, 55, 4], [28, 51, 4],
      [32, 51, 3], [35, 55, 3], [38, 57, 4], [42, 58, 4], [48, 57, 6], [54, 51, 6],
      // Bars 4-7
      [64, 50, 3], [67, 51, 3], [70, 55, 2], [72, 57, 6],
      [80, 58, 6], [88, 55, 4], [96, 55, 6], [104, 58, 6], [112, 57, 10],
      // Bars 10-15 (returning with fury after the bars 8-9 storm eye)
      [160, 55, 3], [163, 56, 3], [166, 58, 4], [176, 56, 6], [184, 55, 6],
      [192, 50, 3], [195, 51, 3], [198, 55, 2], [200, 57, 6], [208, 62, 8],
      [218, 63, 4], [224, 62, 4], [228, 58, 4], [232, 57, 6], [240, 57, 10],
    ];
    for (const [r, n, l] of bossHornPhrases) {
      o.sing('horn', r, n, l, 46, false);
      o.sing('hornLow', r, Math.max(41, n - 12), l, 34, false);
    }

    // Piercing war-shehnai (reed.oboe, C-4..F-6 = 48..77) + solo string in high tension phrases
    const shehnaiLines = [
      // Bars 4-7: Answering the horns with high Bhairav cries
      [64, 62, 3], [67, 63, 3], [70, 67, 2], [72, 69, 6], [80, 70, 6], [88, 67, 4],
      [96, 70, 4], [100, 69, 4], [104, 68, 4], [112, 69, 10],
      // Bars 8-9: Haunting solo call in the eye of the storm
      [130, 74, 4], [134, 75, 4], [138, 74, 4], [144, 70, 6], [150, 69, 6],
      // Bars 12-15: Full fierce unison ascent
      [192, 74, 3], [195, 75, 3], [198, 74, 2], [200, 72, 4], [204, 70, 4],
      [208, 75, 6], [216, 74, 4], [220, 70, 4], [224, 69, 4], [228, 68, 4], [232, 67, 6], [240, 69, 10],
    ];
    for (const [r, n, l] of shehnaiLines) {
      o.sing('shehnai', r, n, l, 34, l >= 6);
      if (r >= 192 || (r >= 64 && r < 128)) {
        o.sing('soloStr', r, n + 12 <= 88 ? n + 12 : n, l, 26, l >= 6);
      }
    }
  });

  manifest.stems.boss = s.renderLoopStem('boss', bossVoices, -20.5);
}

// ============================================================================
// 3. FIFTH BELL DAWN CLIMAX (16 bars @ 96 BPM = 40.00000s exact)
//    Radiant D-Major / Raga Yaman-Bilawal transformation of the 4-note motif:
//    D - F# - G - A ascending into B - C# - D, with golden bronze temple bells,
//    cascading harp & santur, soaring bansuri flute, warm strings & dawn choir.
// ============================================================================
{
  const Dmaj = [62, 66, 69, 74];  // D F# A D (pure resonant major triad + octave)
  const Gmaj = [62, 67, 71, 74];  // D G B D
  const Bm7  = [62, 66, 69, 71];  // D F# A B
  const A6   = [61, 64, 66, 69];  // C# E F# A
  const Glyd = [62, 67, 71, 74];  // D G B D (open luminous IV)
  const Em9  = [62, 64, 67, 71];  // D E G B
  const Asus = [62, 64, 69, 71];  // D E A B
  const Fsm7 = [61, 64, 66, 69];  // C# E F# A (over F#)

  const chords = [
    Dmaj, Gmaj, Bm7,  A6,
    Dmaj, Glyd, Em9,  Asus,
    Gmaj, A6,   Fsm7, Bm7,
    Gmaj, A6,   Dmaj, Dmaj,
  ];
  const roots = [
    38, 31, 35, 33,  // D3 G2 B2 A2
    38, 31, 28, 33,  // D3 G2 E2 A2
    31, 33, 30, 35,  // G2 A2 F#2 B2
    31, 33, 38, 38,  // G2 A2 D3 D3
  ];

  const dawnVoices = [
    ['gong', 'perc.gong', 32],
    ['tbell', 'bell.tubular', 42],
    ['cbell', 'bell.clear', 50],
    ['bass', 'bass.upright', 32],
    ['s1', 'strings.ensemble', 14],
    ['s2', 'strings.ensemble', 50],
    ['s3', 'strings.ensemble', 32],
    ['choir1', 'pad.vowel', 22],
    ['choir2', 'pad.vowel', 42],
    ['harp1', 'pluck.harp', 18],
    ['harp2', 'pluck.harp', 46],
    ['santur1', 'keys.dulcimer', 26],
    ['santur2', 'keys.dulcimer', 38],
    ['flute', 'lead.flute', 36],
    ['horn', 'brass.horns', 28],
    ['soloStr', 'strings.solo', 44],
    ['tabla', 'drum.tabla', 24],
    ['bayan', 'drum.frame', 34, { freqStart: 125, sweep: 4 }],
  ];

  const s = buildSong('dawn', BPM, dawnVoices, BARS, { passes: 3, mixvol: 56 }, (o) => {
    // Monumental opening & mid-phrase temple bell calls
    o.hit('gong', 0, 65, 42); // D3 gong
    o.cut('gong', 62);
    o.hit('tbell', 0, 62, 42); // D5 tubular bell
    o.hit('tbell', 64, 66, 36); // F#5
    o.hit('tbell', 128, 67, 38); // G5
    o.hit('tbell', 192, 69, 40); // A5
    o.hit('tbell', 224, 62, 44); // D5 home

    chords.forEach((c, b) => {
      const r = b * 16;
      const root = roots[b];
      const bloom = b >= 8;

      // Warm grounded upright bass
      o.hit('bass', r, root, bloom ? 48 : 42);
      o.hit('bass', r + 8, root + (root < 36 ? 7 : -5), bloom ? 36 : 28);

      // Lush 3-voice swelling strings (C-3..C-6 = 36..72)
      o.hold('s1', r, c[0] - 12, 16, bloom ? 30 : 22);
      o.hold('s2', r, c[1], 16, bloom ? 28 : 20);
      o.hold('s3', r, c[2], 16, bloom ? 26 : 18);

      // Radiant dawn choir (F-4..C-6 = 53..72)
      o.hold('choir1', r, Math.max(53, Math.min(72, c[2])), 16, bloom ? 26 : 16);
      o.hold('choir2', r, Math.max(53, Math.min(72, c[1])), 16, bloom ? 22 : 14);

      // Sunlit cascading harp arpeggios
      const arpOrder = [0, 1, 2, 3, 2, 1, 2, 3];
      arpOrder.forEach((idx, i) => {
        const chName = i % 2 === 0 ? 'harp1' : 'harp2';
        const oct = i >= 4 ? 12 : 0;
        o.hit(chName, r + i * 2, Math.min(84, c[idx] + oct), bloom ? 30 : 24);
      });

      // Shimmering santur drops
      for (const [q, idx] of [[0, 0], [6, 2], [10, 3], [14, 1]]) {
        o.hit(q % 4 === 0 ? 'santur1' : 'santur2', r + q, Math.min(84, c[idx] + 12), 22);
      }

      // High bronze chime answering at phrase ends
      if (b % 2 === 1) {
        o.hit('cbell', r + 12, Math.min(86, c[2] + 12), 20);
      }

      // Gentle celebratory tabla + bayan entering in the second half (bars 8-15)
      if (bloom) {
        const pat = [
          [0, 58, 42, false], [4, 63, 28, false], [6, 58, 34, false],
          [10, 58, 36, false], [12, 63, 30, false], [14, 58, 22, true],
        ];
        for (const [q, n, vol, damp] of pat) {
          o.hit('tabla', r + q, n, vol);
          if (damp) o.cut('tabla', r + q + 1);
        }
        o.hit('bayan', r, 59, 44);
        o.hit('bayan', r + 10, 60, 34);
      }
    });

    // Resolved AMBAR motif in warm D Major: D - F# - G - A (blooming upward to B - C# - D!)
    const dawnMelody = [
      // Bars 0-3: Noble major reveal
      [0, 74, 3], [3, 78, 3], [6, 79, 2], [8, 81, 10],
      [20, 83, 4], [24, 81, 4], [28, 78, 4],
      [32, 74, 3], [35, 78, 3], [38, 79, 2], [40, 83, 8],
      [48, 81, 8], [56, 76, 6],
      // Bars 4-7: Sunlit ascent to high D7
      [64, 74, 3], [67, 78, 3], [70, 79, 2], [72, 81, 6],
      [80, 86, 8], [88, 83, 4], [92, 81, 4],
      [96, 79, 4], [100, 78, 4], [104, 76, 6], [112, 78, 6], [118, 81, 8],
      // Bars 8-11: Soaring cranes over golden water
      [128, 79, 4], [132, 81, 4], [136, 83, 8],
      [144, 85, 6], [150, 83, 4], [154, 81, 4],
      [160, 81, 4], [164, 79, 4], [168, 78, 6], [176, 74, 12],
      // Bars 12-15: Full final apotheosis of D - F# - G - A -> D7
      [192, 74, 3], [195, 78, 3], [198, 79, 2], [200, 81, 6], [206, 86, 10],
      [216, 85, 4], [220, 81, 4], [224, 78, 8], [232, 76, 6], [240, 74, 12],
    ];
    for (const [r, n, l] of dawnMelody) {
      o.sing('flute', r, n, l, 40, l >= 6);
      if (r >= 128) {
        o.sing('soloStr', r, n, l, 30, l >= 6);
      }
      // Noble warm horn doubling an octave below (within F-3..F-5 = 41..65)
      if (l >= 3 && n - 24 >= 41 && n - 24 <= 65) {
        o.sing('horn', r, n - 24, l, r >= 128 ? 44 : 36, false);
      }
    }
  });

  manifest.stems.dawn = s.renderLoopStem('dawn', dawnVoices, -22.0);
}

// ============================================================================
// 4. BELL CLIMAX STING (one-shot ~7.5s for the Fifth Bell palm-strike)
//    Plays immediately after the 1.4s total silence: colossal temple bell
//    bloom + shimmering D-major harp/flute dawn reveal.
// ============================================================================
{
  const climaxVoices = [
    ['gong', 'perc.gong', 32],
    ['tbell1', 'bell.tubular', 24],
    ['tbell2', 'bell.tubular', 40],
    ['cbell', 'bell.clear', 48],
    ['timp', 'perc.timpani', 32],
    ['harp1', 'pluck.harp', 18],
    ['harp2', 'pluck.harp', 46],
    ['s1', 'strings.ensemble', 16],
    ['s2', 'strings.ensemble', 48],
    ['flute', 'lead.flute', 34],
  ];

  const s = buildSong('bell_climax', BPM, climaxVoices, 4, { passes: 1, mixvol: 60 }, (o) => {
    // Beat 0: Monumental Fifth Bell strike (D3 gong + D5 & A4 tubular bells + D6 clear shimmer + D3 timpani)
    o.hit('gong', 0, 65, 56);
    o.hit('tbell1', 0, 62, 54);
    o.hit('tbell2', 1, 57, 42);
    o.hit('cbell', 2, 74, 34);
    o.hit('cbell', 8, 81, 26);
    o.hit('timp', 0, 38, 52);

    // Rising golden D-major pentatonic harp shimmer (zero semitone clashes)
    const rise = [50, 54, 57, 62, 66, 69, 74, 76, 78, 81, 86];
    rise.forEach((n, i) => {
      o.hit(i % 2 === 0 ? 'harp1' : 'harp2', 4 + i * 2, n, 24 + Math.min(18, i * 2));
    });

    // Warm open-fifth string sunrise bloom (D4 + A4, consonant beneath the D-F#-G-A flute call)
    o.hold('s1', 4, 50, 36, 30);
    o.hold('s2', 4, 57, 36, 26);

    // Final bansuri 4-note dawn call: D - F# - G - A
    o.sing('flute', 12, 74, 3, 38, false);
    o.sing('flute', 15, 78, 3, 40, false);
    o.sing('flute', 18, 79, 2, 40, false);
    o.sing('flute', 20, 81, 14, 44, true);
  });

  manifest.stingers.bell_climax = s.renderOneShot('bell_climax', Object.keys(s.id), -19.5, 7.5);
}

const manifestPath = path.join(OUT, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nWrote ${manifestPath}`);
