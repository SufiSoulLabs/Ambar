// Offline & headless-WebAudio verification suite for AMBAR's score and procedural cue kit.
// Usage:
//   node audio/verify_audio.mjs              (runs MP3/manifest/seam/mix checks + cue export check + Chromium OfflineAudioContext phone-speaker check if available)
//   node audio/verify_audio.mjs --offline    (skips Chromium OfflineAudioContext pass)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { cues, beds, cooldowns, BELL_FREQS } from './cues.js';
import { makeSound } from '../engine/sound.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SCORE_DIR = path.join(ROOT, 'story', 'score');
const OFFLINE_ONLY = process.argv.includes('--offline');

const REQUIRED_STEMS = ['calm', 'flow', 'duel', 'boss', 'dawn'];
const REQUIRED_CUES = [
  // Movement (8)
  'step_stone', 'step_water', 'vault_whoosh', 'wall_run',
  'dive_roll', 'wind_glide', 'land_light', 'land_heavy',
  // Combat (15)
  'swing', 'hit_light', 'hit_heavy', 'hit_kick', 'deflect_clang',
  'strike_clink', 'posture_break', 'throw_whoosh', 'jali_shatter',
  'pillar_slam', 'water_plunge', 'enemy_warn', 'player_hurt',
  'boss_phase', 'mask_shatter',
  // World / Ritual (5)
  'bell_ring', 'wind_chime', 'dawn_swell', 'rain_bed', 'ui_tap',
];

const STEM_LUFS_RANGES = {
  calm: [-26.5, -23.5],
  flow: [-25.0, -22.0],
  duel: [-22.5, -19.5],
  boss: [-22.5, -19.5],
  dawn: [-23.5, -20.5],
};

let failures = 0;
function fail(msg) {
  failures++;
  console.error(`  FAIL: ${msg}`);
}
function pass(msg) {
  console.log(`  PASS: ${msg}`);
}

function probeAudio(filePath, skipSec = 0, durSec = null) {
  const args = ['-hide_banner'];
  if (skipSec > 0) args.push('-ss', String(skipSec));
  if (durSec !== null) args.push('-t', String(durSec));
  args.push('-i', filePath, '-af', 'ebur128=peak=true,volumedetect', '-f', 'null', '-');
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 2e7 });
  const text = (res.stderr || '') + '\n' + (res.stdout || '');
  const summaryIdx = text.lastIndexOf('Summary:');
  const summary = summaryIdx >= 0 ? text.slice(summaryIdx) : text;

  const lufs = summary.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const lra = summary.match(/LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/);
  const tp = summary.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
  const maxVol = text.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);

  const p = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size',
    '-of', 'json',
    filePath,
  ], { encoding: 'utf8' });
  const fmt = JSON.parse(p.stdout || '{}').format || {};
  return {
    lufs: lufs ? Number(lufs[1]) : null,
    lra: lra ? Number(lra[1]) : null,
    truePeakDb: tp ? Number(tp[1]) : null,
    maxVolumeDb: maxVol ? Number(maxVol[1]) : null,
    duration: fmt.duration ? Number(fmt.duration) : null,
    bytes: fmt.size ? Number(fmt.size) : fs.statSync(filePath).size,
  };
}

function measureSeamAndDc(filePath, pad, loopDuration) {
  const res = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-ss', String(pad),
    '-t', String(loopDuration),
    '-i', filePath,
    '-ac', '1', '-ar', '48000', '-f', 'f32le', '-',
  ], { maxBuffer: 4e7 });
  const buf = res.stdout;
  const samples = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i];
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const dcPct = peak > 0 ? (Math.abs(sum / samples.length) / peak) * 100 : 0;

  // Compare RMS of first 100ms vs last 100ms around loop wrap
  const win = Math.min(4800, Math.floor(samples.length / 4));
  let eStart = 0;
  let eEnd = 0;
  for (let i = 0; i < win; i++) {
    eStart += samples[i] * samples[i];
    eEnd += samples[samples.length - win + i] * samples[samples.length - win + i];
  }
  const rmsStartDb = 10 * Math.log10(eStart / win + 1e-12);
  const rmsEndDb = 10 * Math.log10(eEnd / win + 1e-12);
  return { dcPct, rmsDiffDb: Math.abs(rmsStartDb - rmsEndDb), peak };
}

function measureCombinedMix(fileA, fileB, pad, loopDuration) {
  const res = spawnSync('ffmpeg', [
    '-hide_banner',
    '-ss', String(pad), '-t', String(loopDuration), '-i', fileA,
    '-ss', String(pad), '-t', String(loopDuration), '-i', fileB,
    '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=shortest:normalize=0,ebur128=peak=true',
    '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: 2e7 });
  const text = (res.stderr || '') + '\n' + (res.stdout || '');
  const summary = text.slice(Math.max(0, text.lastIndexOf('Summary:')));
  const lufs = summary.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const tp = summary.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
  return {
    lufs: lufs ? Number(lufs[1]) : null,
    truePeakDb: tp ? Number(tp[1]) : null,
  };
}

// ============================================================================
// 1. SCORE MANIFEST, MP3 STEMS, LOUDNESS, SEAMS & STACKED MIX CHECKS
// ============================================================================
console.log('=== 1. AMBAR Score Stems & Manifest Verification ===');
const manifestPath = path.join(SCORE_DIR, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  fail(`missing ${manifestPath}`);
} else {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const { bpm, bars, pad, loopDuration, barDuration, layers } = manifest;
  if (!bpm || !bars || pad === undefined || !loopDuration || !layers) {
    fail('manifest.json missing required fields (bpm, bars, pad, loopDuration, layers)');
  } else {
    pass(`manifest.json loaded: ${bpm} BPM, ${bars} bars, bar=${barDuration}s, loop=${loopDuration}s, pad=${pad}s`);
  }

  const durations = [];
  for (const name of REQUIRED_STEMS) {
    const rel = layers?.[name];
    if (!rel) {
      fail(`manifest.layers missing '${name}'`);
      continue;
    }
    const mp3Path = path.join(SCORE_DIR, rel);
    if (!fs.existsSync(mp3Path)) {
      fail(`missing stem MP3: ${mp3Path}`);
      continue;
    }
    const stats = probeAudio(mp3Path, pad, loopDuration);
    const seam = measureSeamAndDc(mp3Path, pad, loopDuration);
    durations.push(stats.duration);

    const [lo, hi] = STEM_LUFS_RANGES[name];
    const okLufs = stats.lufs !== null && stats.lufs >= lo && stats.lufs <= hi;
    const okPeak = stats.truePeakDb !== null && stats.truePeakDb <= -1.0;
    const okDur = stats.duration !== null && stats.duration >= pad + loopDuration + 0.15;
    const okDc = seam.dcPct < 0.5;

    const line = `${name.padEnd(11)} ${(stats.bytes / 1024).toFixed(1).padStart(6)} KB | dur=${stats.duration?.toFixed(3)}s | I=${stats.lufs?.toFixed(2)} LUFS | TP=${stats.truePeakDb?.toFixed(2)} dBTP | LRA=${stats.lra?.toFixed(1)} LU | DC=${seam.dcPct.toFixed(3)}%`;
    if (okLufs && okPeak && okDur && okDc) {
      pass(line);
    } else {
      fail(`${line} [lufs:${okLufs} peak:${okPeak} dur:${okDur} dc:${okDc}]`);
    }
  }

  // All 5 loop stems must share identical padded duration (within 0.05s MP3 frame tolerance)
  if (durations.length === REQUIRED_STEMS.length) {
    const spread = Math.max(...durations) - Math.min(...durations);
    if (spread <= 0.05) pass(`all 5 stems synchronized (file duration spread ${spread.toFixed(4)}s)`);
    else fail(`stem file duration spread too large: ${spread.toFixed(4)}s`);
  }

  // Check bell_climax sting if present
  const climaxFile = manifest.stingers?.bell_climax?.file;
  if (climaxFile) {
    const p = path.join(SCORE_DIR, climaxFile);
    if (fs.existsSync(p)) {
      const s = probeAudio(p, 0, null);
      const ok = s.lufs >= -23 && s.lufs <= -16 && s.truePeakDb <= -1.0;
      const line = `bell_climax ${(s.bytes / 1024).toFixed(1).padStart(6)} KB | dur=${s.duration?.toFixed(3)}s | I=${s.lufs?.toFixed(2)} LUFS | TP=${s.truePeakDb?.toFixed(2)} dBTP`;
      if (ok) pass(line);
      else fail(line);
    } else {
      fail(`manifest lists stinger ${climaxFile} but file is missing`);
    }
  }

  // Check vertical stacked mixes used by engine/sound.js (calm + flow, calm + duel)
  const calmMp3 = path.join(SCORE_DIR, 'calm.mp3');
  const flowMp3 = path.join(SCORE_DIR, 'flow.mp3');
  const duelMp3 = path.join(SCORE_DIR, 'duel.mp3');
  if (fs.existsSync(calmMp3) && fs.existsSync(flowMp3) && fs.existsSync(duelMp3)) {
    const cf = measureCombinedMix(calmMp3, flowMp3, pad, loopDuration);
    const cd = measureCombinedMix(calmMp3, duelMp3, pad, loopDuration);
    if (cf.truePeakDb <= -1.0) pass(`stacked calm+flow: I=${cf.lufs?.toFixed(2)} LUFS | TP=${cf.truePeakDb?.toFixed(2)} dBTP`);
    else fail(`stacked calm+flow clips: TP=${cf.truePeakDb?.toFixed(2)} dBTP`);
    if (cd.truePeakDb <= -1.0) pass(`stacked calm+duel: I=${cd.lufs?.toFixed(2)} LUFS | TP=${cd.truePeakDb?.toFixed(2)} dBTP`);
    else fail(`stacked calm+duel clips: TP=${cd.truePeakDb?.toFixed(2)} dBTP`);
  }
}

// ============================================================================
// 2. PROCEDURAL CUE EXPORTS & DRY-RUN ENGINE INTEGRATION (NODE)
// ============================================================================
console.log('\n=== 2. Procedural Cue Inventory & Engine API Check ===');
for (const name of REQUIRED_CUES) {
  if (typeof cues[name] !== 'function') {
    fail(`missing cue export: ${name}`);
  }
}
if (REQUIRED_CUES.every((n) => typeof cues[n] === 'function')) {
  pass(`all ${REQUIRED_CUES.length} required cues exported as functions`);
}
if (Array.isArray(BELL_FREQS) && BELL_FREQS.length === 5) {
  pass(`BELL_FREQS defines 5 sanctuary bell pitches: ${BELL_FREQS.join(', ')} Hz`);
} else {
  fail('BELL_FREQS must define 5 sanctuary pitches');
}
if (typeof beds?.rain_bed === 'function') {
  pass('beds.rain_bed exported for engine/sound.js setBed()');
} else {
  fail('beds.rain_bed missing');
}

// Mock WebAudio context to dry-run every cue through real engine/sound.js
function createMockAudioContext() {
  let now = 1.0;
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  });
  const node = () => ({
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    pan: param(),
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
    type: 'sine',
    buffer: null,
    loop: false,
    curve: null,
    oversample: 'none',
    connect(target) { return target; },
    start() {},
    stop() {},
  });
  return {
    get currentTime() { return now; },
    advance(dt) { now += dt; },
    state: 'running',
    sampleRate: 48000,
    destination: node(),
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    createGain: node,
    createOscillator: node,
    createBiquadFilter: node,
    createBufferSource: node,
    createWaveShaper: node,
    createStereoPanner: node,
    createDynamicsCompressor: node,
    createBuffer: (ch, len) => ({
      duration: len / 48000,
      getChannelData: () => new Float32Array(len),
    }),
  };
}

{
  const mockCtx = createMockAudioContext();
  const s = makeSound({ cues, beds, cooldowns, audioContext: mockCtx });
  s.start();
  let triggered = 0;
  for (const name of REQUIRED_CUES) {
    if (name === 'rain_bed') continue;
    mockCtx.advance(0.5);
    const ok = s.play(name, name === 'deflect_clang' || name === 'bell_ring' ? { bell: 2, pan: -0.3 } : { pan: 0.2 });
    if (!ok) fail(`engine/sound.js failed to trigger cue '${name}'`);
    else triggered++;
  }
  // Verify deflect_clang, bell_ring, and wind_chime accept bell index 0..4 (+ wind_chime 1.8s cooldown)
  if (cooldowns.wind_chime !== 1.8) fail(`expected cooldowns.wind_chime === 1.8, got ${cooldowns.wind_chime}`);
  for (let b = 0; b < 5; b++) {
    mockCtx.advance(2.0);
    if (!s.play('deflect_clang', { bell: b })) fail(`deflect_clang failed for bell=${b}`);
    mockCtx.advance(0.5);
    if (!s.play('bell_ring', { bell: b })) fail(`bell_ring failed for bell=${b}`);
    mockCtx.advance(2.0);
    if (!s.play('wind_chime', { bell: b })) fail(`wind_chime failed for bell=${b}`);
  }
  // Confirm wind_chime cooldown suppresses rapid re-trigger within 1.8s
  mockCtx.advance(0.5);
  if (s.play('wind_chime', { bell: 0 })) fail('wind_chime should be suppressed within 1.8s cooldown');
  // Verify rain_bed continuous modulation via setBed
  s.setBed('rain_bed', 1.0);
  s.setBed('rain_bed', 0.5, { uWeather: 0.5 });
  s.setBed('rain_bed', 0.0);
  pass(`engine/sound.js dry-run passed (${triggered} one-shot cues + 5 bell/chime pitches + 1.8s chime cooldown + rain_bed modulation)`);
}

// ============================================================================
// 3. REAL CHROMIUM OFFLINEAUDIOCONTEXT LOUDNESS & PHONE-SPEAKER AUDIT
// ============================================================================
function resolvePlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = [
    process.env.PLAYWRIGHT_PATH,
    'playwright',
    path.resolve(ROOT, '../../work-ambar/node_modules/playwright'),
  ].filter(Boolean);
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch {}
  }
  return null;
}

const pw = OFFLINE_ONLY ? null : resolvePlaywright();
const chromePath =
  process.env.CHROME_PATH ||
  (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

if (pw) {
  console.log('\n=== 3. Real WebAudio OfflineAudioContext & Phone-Speaker Audit ===');
  const { chromium } = pw;

  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (cleanUrl === '/harness') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><meta charset="utf-8"><title>AMBAR Audio Audit</title>');
      return;
    }
    const target = path.join(ROOT, cleanUrl);
    if (!target.startsWith(ROOT) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const ext = path.extname(target);
    const mime = ext === '.js' || ext === '.mjs' ? 'application/javascript' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(target).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const browser = await chromium.launch({
    ...(chromePath ? { executablePath: chromePath } : {}),
    args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => fail(`browser pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${port}/harness`);

  const oneShotNames = REQUIRED_CUES.filter((n) => n !== 'rain_bed');
  const results = await page.evaluate(async ({ names }) => {
    const { makeSound } = await import('/engine/sound.js');
    const { cues, beds, cooldowns } = await import('/audio/cues.js');
    const SR = 48000;

    async function kWeight(samples, phoneCut) {
      const c = new OfflineAudioContext(1, samples.length, SR);
      const src = c.createBufferSource();
      const buf = c.createBuffer(1, samples.length, SR);
      buf.copyToChannel(samples, 0);
      src.buffer = buf;
      const chain = phoneCut
        ? [['highpass', 450, 0], ['highpass', 450, 0]]
        : [];
      chain.push(['highshelf', 1682, 4], ['highpass', 38, 0]);
      let node = src;
      for (const [type, freq, gain] of chain) {
        const f = c.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        if (gain) f.gain.value = gain;
        node.connect(f);
        node = f;
      }
      node.connect(c.destination);
      src.start();
      return (await c.startRendering()).getChannelData(0);
    }

    function momentaryMaxLufs(samples) {
      let best = 0;
      const w = Math.floor(SR * 0.4);
      const hop = Math.floor(w / 4);
      for (let o = 0; o + w <= samples.length; o += hop) {
        let e = 0;
        for (let i = o; i < o + w; i++) e += samples[i] * samples[i];
        best = Math.max(best, e / w);
      }
      return -0.691 + 10 * Math.log10(best * 2 + 1e-12);
    }

    async function measureCue(name, opts = {}, renderSec = 3.5) {
      const ctx = new OfflineAudioContext(1, Math.floor(SR * renderSec), SR);
      Object.defineProperty(ctx, 'state', { value: 'running' });
      const s = makeSound({ cues, beds, cooldowns, audioContext: ctx });
      s.start();
      s.play(name, { force: true, ...opts });
      const rendered = (await ctx.startRendering()).getChannelData(0);
      let peak = 0;
      let endIdx = 0;
      for (let i = 0; i < rendered.length; i++) {
        const a = Math.abs(rendered[i]);
        if (a > peak) peak = a;
        if (a > 0.003) endIdx = i;
      }
      const fullLufs = momentaryMaxLufs(await kWeight(rendered, false));
      const phoneLufs = momentaryMaxLufs(await kWeight(rendered, true));
      return {
        name,
        lufs: Number(fullLufs.toFixed(1)),
        phoneDrop: Number((phoneLufs - fullLufs).toFixed(1)),
        peak: Number(peak.toFixed(3)),
        seconds: Number((endIdx / SR).toFixed(2)),
      };
    }

    const out = [];
    for (const name of names) {
      const renderSec = name === 'bell_ring' || name === 'dawn_swell' ? 4.5 : 2.5;
      out.push(await measureCue(name, name === 'deflect_clang' || name === 'bell_ring' ? { bell: 0 } : {}, renderSec));
    }

    // Measure rain_bed at heavy storm (1.0) vs clear dawn (0.0)
    async function measureRain(level) {
      const ctx = new OfflineAudioContext(1, SR * 2, SR);
      Object.defineProperty(ctx, 'state', { value: 'running' });
      const s = makeSound({ cues, beds, cooldowns, audioContext: ctx });
      s.start();
      s.setBed('rain_bed', level);
      const x = (await ctx.startRendering()).getChannelData(0);
      // Skip initial ramp (0.6s .. 2.0s)
      const tail = x.slice(Math.floor(SR * 0.6));
      let peak = 0;
      for (let i = 0; i < tail.length; i++) peak = Math.max(peak, Math.abs(tail[i]));
      const fullLufs = momentaryMaxLufs(await kWeight(tail, false));
      const phoneLufs = momentaryMaxLufs(await kWeight(tail, true));
      return {
        level,
        lufs: Number(fullLufs.toFixed(1)),
        phoneDrop: Number((phoneLufs - fullLufs).toFixed(1)),
        peak: Number(peak.toFixed(3)),
      };
    }

    const rainStorm = await measureRain(1.0);
    const rainClear = await measureRain(0.0);

    // Verify all 5 deflect_clang & wind_chime bell pitches render cleanly
    const bellChecks = [];
    const chimeChecks = [];
    for (let b = 0; b < 5; b++) {
      bellChecks.push(await measureCue('deflect_clang', { bell: b }, 1.5));
      chimeChecks.push(await measureCue('wind_chime', { bell: b }, 1.8));
    }

    return { cues: out, rainStorm, rainClear, bellChecks, chimeChecks };
  }, { names: oneShotNames });

  await browser.close();
  server.close();

  console.log('  cue             LUFS   phone_drop    peak   secs   status');
  const byName = Object.create(null);
  for (const r of results.cues.sort((a, b) => b.lufs - a.lufs)) {
    byName[r.name] = r;
    const minLufs = r.name.startsWith('step_') || r.name === 'wall_run' ? -44 : r.name === 'ui_tap' || r.name === 'wind_chime' ? -38 : -34;
    let warn = '';
    if (r.phoneDrop < -9.0) warn = 'too thin on a phone (< -9 dB)';
    else if (r.peak > 0.98) warn = 'clipping (> 0.98)';
    else if (r.lufs < minLufs) warn = `too quiet (< ${minLufs} LUFS)`;
    const row = `  ${r.name.padEnd(15)} ${String(r.lufs).padStart(5)} ${String(r.phoneDrop).padStart(11)} ${String(r.peak).padStart(8)} ${String(r.seconds).padStart(6)}   ${warn || 'OK'}`;
    if (warn) fail(row.trim());
    else console.log(row);
  }

  // Hierarchy & craft laws
  if (byName.deflect_clang && byName.strike_clink) {
    const gap = byName.deflect_clang.lufs - byName.strike_clink.lufs;
    const combatOthers = [
      'hit_light', 'hit_heavy', 'hit_kick', 'posture_break', 'jali_shatter',
      'pillar_slam', 'water_plunge', 'enemy_warn', 'player_hurt', 'boss_phase', 'mask_shatter',
    ].filter((k) => byName[k]);
    const loudestOther = Math.max(...combatOthers.map((k) => byName[k].lufs));
    if (byName.deflect_clang.lufs > loudestOther) {
      pass(`Area 2 Crown Jewel: deflect_clang (${byName.deflect_clang.lufs} LUFS, peak ${byName.deflect_clang.peak}) leads all combat cues (next: ${loudestOther} LUFS)`);
    } else {
      fail(`deflect_clang (${byName.deflect_clang.lufs}) must beat all other combat cues (loudest other: ${loudestOther})`);
    }
    if (gap >= 6.0 && byName.strike_clink.seconds <= 0.25 && byName.deflect_clang.seconds > byName.strike_clink.seconds * 3) {
      pass(`Deflect vs Iron-Guard Bounce contrast: deflect_clang (${byName.deflect_clang.lufs} LUFS, ${byName.deflect_clang.seconds}s) beats dull strike_clink (${byName.strike_clink.lufs} LUFS, ${byName.strike_clink.seconds}s) by +${gap.toFixed(1)} dB`);
    } else {
      fail(`deflect_clang vs strike_clink contrast too small: deflect=${JSON.stringify(byName.deflect_clang)} clink=${JSON.stringify(byName.strike_clink)}`);
    }
  }
  if (byName.hit_light && byName.swing) {
    const diff = byName.hit_light.lufs - byName.swing.lufs;
    if (diff >= 3.0) pass(`Contact > Swing hierarchy: hit_light (${byName.hit_light.lufs}) is +${diff.toFixed(1)} dB over swing (${byName.swing.lufs})`);
    else fail(`Contact must beat Swing by >= 3 dB (got +${diff.toFixed(1)} dB)`);
  }
  if (byName.enemy_warn) {
    if (byName.enemy_warn.lufs >= -23 && byName.enemy_warn.phoneDrop >= -6) {
      pass(`enemy_warn unmasked & phone-clear: ${byName.enemy_warn.lufs} LUFS, phone drop ${byName.enemy_warn.phoneDrop} dB`);
    } else {
      fail(`enemy_warn too weak or thin: ${JSON.stringify(byName.enemy_warn)}`);
    }
  }
  const { rainStorm, rainClear, bellChecks, chimeChecks } = results;
  if (rainStorm.lufs > -42 && rainStorm.lufs < -22 && rainClear.lufs < -60) {
    pass(`rain_bed weather modulation: storm=${rainStorm.lufs} LUFS (phone ${rainStorm.phoneDrop} dB) -> clear=${rainClear.lufs} LUFS`);
  } else {
    fail(`rain_bed levels out of range: storm=${JSON.stringify(rainStorm)} clear=${JSON.stringify(rainClear)}`);
  }
  const bellsOk = bellChecks.every((b) => b.peak <= 0.95 && b.phoneDrop >= -6 && b.lufs >= -18);
  if (bellsOk) {
    pass(`deflect_clang bell pitches 0..4 all strong & clip-free (${bellChecks.map((b) => b.lufs).join(', ')} LUFS, max peak ${Math.max(...bellChecks.map((b) => b.peak))})`);
  } else {
    fail(`deflect_clang bell pitch balance issue: ${JSON.stringify(bellChecks)}`);
  }
  const chimesOk = chimeChecks.every((c) => c.peak <= 0.4 && c.phoneDrop >= -2 && c.lufs >= -38 && c.lufs <= -18);
  if (chimesOk) {
    pass(`wind_chime bell pitches 0..4 all airy & phone-clear (${chimeChecks.map((c) => c.lufs).join(', ')} LUFS)`);
  } else {
    fail(`wind_chime bell pitch issue: ${JSON.stringify(chimeChecks)}`);
  }
} else if (!OFFLINE_ONLY) {
  console.log('\n=== 3. Skipped Chromium OfflineAudioContext pass (playwright/chrome unavailable) ===');
}

console.log(`\n=== SUMMARY: ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`} ===`);
process.exit(failures ? 1 : 0);
