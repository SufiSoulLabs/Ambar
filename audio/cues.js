// AMBAR procedural WebAudio foley, combat, and ritual cue kit.
// Designed in layers (transient snap + material body + weight + tail) with per-play
// pitch/filter variation so no two consecutive hits or footsteps sound identical.
// Every cue carries midrange energy (800 Hz - 3 kHz) for clarity on laptop & phone speakers,
// tuned to AMBAR's modal D Bhimpalasi -> D Major harmonic palette.
//
// Compatible with ambar/engine/sound.js:
//   makeSound({ cues, beds, cooldowns, songs: { manifest: 'story/score/manifest.json' } })

// Five sanctuary bronze bell pitches tracing the AMBAR motif (D - F - G - A - D):
//   0: Sanctuary I   (Flooded Steps)      - D4 (293.66 Hz)
//   1: Sanctuary II  (Hall of Screens)    - F4 (349.23 Hz)
//   2: Sanctuary III (Wind Viaduct)       - G4 (392.00 Hz)
//   3: Sanctuary IV  (Mirror Court)       - A4 (440.00 Hz)
//   4: Sanctuary V   (Great Bell Spire)   - D5 (587.33 Hz) + radiant F#5 dawn partial
export const BELL_FREQS = [293.66, 349.23, 392.0, 440.0, 587.33];

// Recommended per-cue cooldowns (seconds) passed directly to makeSound({ cooldowns }).
export const cooldowns = {
  step_stone: 0.085,
  step_water: 0.09,
  wall_run: 0.075,
  vault_whoosh: 0.14,
  dive_roll: 0.18,
  wind_glide: 0.22,
  land_light: 0.08,
  land_heavy: 0.12,
  swing: 0.07,
  hit_light: 0.05,
  hit_heavy: 0.07,
  hit_kick: 0.07,
  deflect_clang: 0.04,
  strike_clink: 0.08,
  posture_break: 0.12,
  throw_whoosh: 0.14,
  jali_shatter: 0.1,
  pillar_slam: 0.1,
  water_plunge: 0.14,
  enemy_warn: 0.12,
  player_hurt: 0.12,
  boss_phase: 0.35,
  mask_shatter: 0.25,
  bell_ring: 0.25,
  wind_chime: 1.8,
  dawn_swell: 0.5,
  ui_tap: 0.045,
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function resolveBellIndex(opts) {
  const raw = opts?.bell ?? opts?.bellIndex ?? opts?.index ?? opts?.pitchIndex ?? opts?.chime ?? 0;
  return clamp(Math.round(Number(raw) || 0), 0, BELL_FREQS.length - 1);
}

// Soft saturation curve cached per-module to add 2nd/3rd harmonics for phone-speaker audibility.
const SAT_CURVES = new Map();
function getSatCurve(drive = 2.5) {
  const key = Math.round(drive * 10);
  let curve = SAT_CURVES.get(key);
  if (!curve) {
    const n = 256;
    curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    SAT_CURVES.set(key, curve);
  }
  return curve;
}

// Internal synthesis helpers operating on engine/sound.js kit ({ t, ctx, out, noise, vary, track, tone, hiss }).
function driveTone(kit, freq, len, {
  to = 0,
  type = 'sine',
  vol = 0.25,
  at = 0,
  rise = 0.003,
  drive = 2.4,
  bpFreq = 0,
  bpQ = 1.0,
} = {}) {
  const { ctx, out, t } = kit;
  const a = t + at;
  const end = a + Math.max(len, rise + 0.015);
  const osc = ctx.createOscillator();
  const shaper = ctx.createWaveShaper();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(25, freq), a);
  if (to > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(25, to), end);

  shaper.curve = getSatCurve(drive);
  shaper.oversample = '2x';

  gain.gain.setValueAtTime(0.0001, a);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), a + rise);
  gain.gain.exponentialRampToValueAtTime(0.0006, end);

  let tail = osc.connect(shaper);
  if (bpFreq > 0) {
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(bpFreq, a);
    filt.Q.setValueAtTime(bpQ, a);
    tail = tail.connect(filt);
  }
  tail.connect(gain).connect(out);

  osc.start(a);
  osc.stop(end + 0.03);
  kit.track?.(at + len + 0.05);
}

// Filtered noise burst with optional peak-hold / mid-curve sweep.
function sweepNoise(kit, f0, f1, len, {
  type = 'bandpass',
  Q = 1.4,
  vol = 0.25,
  at = 0,
  rise = 0.003,
  peakAt = null,
} = {}) {
  const { ctx, out, noise, t } = kit;
  const a = t + at;
  const end = a + Math.max(len, rise + 0.015);
  const src = ctx.createBufferSource();
  const filt = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  src.buffer = noise;
  src.loop = true;

  filt.type = type;
  filt.Q.setValueAtTime(Q, a);
  filt.frequency.setValueAtTime(Math.max(40, f0), a);
  if (f1 > 0 && f1 !== f0) {
    if (peakAt !== null && peakAt > 0 && peakAt < len) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), a + peakAt);
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, f0 * 0.85), end);
    } else {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), end);
    }
  }

  gain.gain.setValueAtTime(0.0001, a);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), a + rise);
  gain.gain.exponentialRampToValueAtTime(0.0006, end);

  src.connect(filt).connect(gain).connect(out);
  src.start(a, Math.random());
  src.stop(end + 0.03);
  kit.track?.(at + len + 0.05);
}

// Modal resonator: spawns partials [ratio, amp, decaySec, detuneCents] for bronze bells, stone, wood, metal.
function modalRing(kit, baseFreq, partials, { at = 0, gain = 1, rise = 0.002 } = {}) {
  let maxEnd = at;
  for (const [ratio, amp, decay, detune = 0] of partials) {
    const f = baseFreq * ratio;
    if (f > 14000) continue;
    kit.tone(f, decay, {
      type: 'sine',
      vol: amp * gain,
      at,
      rise,
      detune,
    });
    if (at + decay > maxEnd) maxEnd = at + decay;
  }
  kit.track?.(maxEnd + 0.06);
}

// ============================================================================
// PROCEDURAL CUES (25 total: 8 movement, 13 combat, 4 world/ritual)
// ============================================================================

export const cues = {
  // --------------------------------------------------------------------------
  // MOVEMENT (8 cues) — subtle, crisp, randomized every play, zero fatigue
  // --------------------------------------------------------------------------

  step_stone(kit) {
    const p = kit.vary(0.16);
    const v = kit.vary(0.2);
    // Wet sandstone heel scuff + damped sole tap (phone-clear 1-2.4 kHz grit, soft top end)
    kit.hiss(1250 * p, 0.055, { to: 680 * p, type: 'bandpass', Q: 1.3, vol: 1.75 * v, rise: 0.002 });
    kit.hiss(2200 * p, 0.032, { to: 1350 * p, type: 'bandpass', Q: 1.7, vol: 1.05 * v, rise: 0.001 });
    kit.tone(240 * p, 0.048, { to: 115 * p, type: 'triangle', vol: 0.24 * v, rise: 0.002 });
  },

  step_water(kit) {
    const p = kit.vary(0.18);
    const v = kit.vary(0.18);
    // Shallow mirror-basin splash: soft sole pat + liquid mid-splash + light droplet burst
    kit.tone(210 * p, 0.048, { to: 115 * p, type: 'sine', vol: 0.12 * v, rise: 0.002 });
    sweepNoise(kit, 1450 * p, 2950 * p, 0.105, { Q: 1.0, vol: 0.62 * v, rise: 0.004, peakAt: 0.034 });
    kit.hiss(3200 * p, 0.072, { to: 1750 * p, type: 'highpass', Q: 0.7, vol: 0.22 * v, at: 0.012, rise: 0.006 });
  },

  vault_whoosh(kit) {
    const p = kit.vary(0.12);
    // Sandstone palm plant + brisk upward saffron-cloth vault arc
    kit.tone(290 * p, 0.055, { to: 135 * p, type: 'triangle', vol: 0.36, rise: 0.002 });
    kit.hiss(1650 * p, 0.045, { to: 920 * p, type: 'bandpass', Q: 1.5, vol: 0.92, rise: 0.002 });
    sweepNoise(kit, 640 * p, 2150 * p, 0.22, { Q: 1.2, vol: 0.98, at: 0.018, rise: 0.024, peakAt: 0.095 });
    kit.tone(320 * p, 0.14, { to: 590 * p, type: 'triangle', vol: 0.22, at: 0.025, rise: 0.02 });
  },

  wall_run(kit) {
    const p = kit.vary(0.18);
    const v = kit.vary(0.18);
    // High-grip sandstone wall push + quick upward grit flick
    kit.hiss(1550 * p, 0.068, { to: 940 * p, type: 'bandpass', Q: 1.4, vol: 1.65 * v, rise: 0.002 });
    kit.tone(280 * p, 0.055, { to: 145 * p, type: 'triangle', vol: 0.32 * v, rise: 0.002 });
    kit.hiss(2750 * p, 0.046, { to: 1600 * p, type: 'bandpass', Q: 1.5, vol: 0.85 * v, at: 0.008 });
  },

  dive_roll(kit) {
    const p = kit.vary(0.12);
    // Athletic shoulder touch + momentum-preserving cloth/stone roll sweep
    driveTone(kit, 195 * p, 0.14, { to: 78 * p, type: 'sine', vol: 0.42, rise: 0.004, drive: 2.2 });
    sweepNoise(kit, 740 * p, 1950 * p, 0.31, { Q: 1.0, vol: 0.92, rise: 0.014, peakAt: 0.11 });
    kit.hiss(1280 * p, 0.15, { to: 580 * p, type: 'bandpass', Q: 1.3, vol: 0.68, at: 0.11, rise: 0.014 });
  },

  wind_glide(kit) {
    const p = kit.vary(0.1);
    // Saffron wind-sash snap open + monsoon thermal rush (airy, lifted, harmonic whisper)
    kit.hiss(2150 * p, 0.065, { to: 1200 * p, type: 'bandpass', Q: 1.4, vol: 0.72, rise: 0.003 });
    sweepNoise(kit, 540 * p, 2450 * p, 0.44, { Q: 1.15, vol: 0.74, at: 0.015, rise: 0.045, peakAt: 0.18 });
    kit.tone(293.66 * p, 0.34, { to: 440 * p, type: 'sine', vol: 0.16, at: 0.03, rise: 0.06 });
    kit.tone(587.33 * p, 0.3, { to: 659.25 * p, type: 'sine', vol: 0.11, at: 0.04, rise: 0.07 });
  },

  land_light(kit) {
    const p = kit.vary(0.14);
    // Controlled two-foot landing on damp stepwell stone (midrange sole grit carries on phones)
    kit.tone(175 * p, 0.095, { to: 74 * p, type: 'sine', vol: 0.48, rise: 0.002 });
    kit.tone(420 * p, 0.068, { to: 190 * p, type: 'triangle', vol: 0.42, rise: 0.002 });
    kit.hiss(1350 * p, 0.095, { to: 680 * p, type: 'bandpass', Q: 1.0, vol: 2.1, rise: 0.002 });
    kit.hiss(2450 * p, 0.056, { to: 1250 * p, type: 'bandpass', Q: 1.5, vol: 1.15, rise: 0.002 });
  },

  land_heavy(kit) {
    const p = kit.vary(0.12);
    // High-terrace impact: saturated stone thump + strong sandstone grit crunch + cloth settle
    driveTone(kit, 145 * p, 0.19, { to: 50 * p, type: 'sine', vol: 0.54, rise: 0.002, drive: 2.8 });
    driveTone(kit, 460 * p, 0.1, { to: 165 * p, type: 'triangle', vol: 0.48, rise: 0.002, drive: 2.6 });
    kit.hiss(1420 * p, 0.15, { to: 580 * p, type: 'bandpass', Q: 0.95, vol: 1.65, rise: 0.002 });
    kit.hiss(2600 * p, 0.08, { to: 1150 * p, type: 'bandpass', Q: 1.4, vol: 0.95, at: 0.005, rise: 0.002 });
  },

  // --------------------------------------------------------------------------
  // COMBAT (13 cues) — Contact > Swing by 5-8 dB; tells unmasked & phone-clear
  // --------------------------------------------------------------------------

  swing(kit) {
    const p = kit.vary(0.14);
    // Fast bare-handed strike arc: clean cloth/air swoosh, 6-8 dB under hits, zero baked impact
    sweepNoise(kit, 680 * p, 2250 * p, 0.165, { Q: 1.25, vol: 1.6, rise: 0.02, peakAt: 0.07 });
    kit.tone(310 * p, 0.12, { to: 175 * p, type: 'sine', vol: 0.22, at: 0.02, rise: 0.02 });
  },

  hit_light(kit) {
    const p = kit.vary(0.12);
    // Fast martial jab/cross contact: crisp 1.8-2.4 kHz knuckle snap + tight body + punch weight
    kit.hiss(2200 * p, 0.068, { to: 1050 * p, type: 'bandpass', Q: 1.05, vol: 4.0, rise: 0.001 });
    kit.hiss(1120 * p, 0.12, { to: 480 * p, type: 'bandpass', Q: 0.85, vol: 3.3, rise: 0.002 });
    driveTone(kit, 560 * p, 0.09, { to: 195 * p, type: 'triangle', vol: 0.95, rise: 0.0015, drive: 2.8 });
    driveTone(kit, 195 * p, 0.125, { to: 72 * p, type: 'sine', vol: 0.72, rise: 0.002, drive: 2.4 });
  },

  hit_heavy(kit) {
    const p = kit.vary(0.1);
    // Finisher palm/hook blow: cracking midrange transient + dense saturated body + weighty sub
    kit.hiss(2350 * p, 0.095, { to: 960 * p, type: 'bandpass', Q: 0.95, vol: 4.4, rise: 0.001 });
    kit.hiss(1180 * p, 0.18, { to: 420 * p, type: 'bandpass', Q: 0.8, vol: 3.8, rise: 0.002 });
    driveTone(kit, 680 * p, 0.12, { to: 210 * p, type: 'sawtooth', vol: 0.96, rise: 0.0015, drive: 3.4, bpFreq: 1100, bpQ: 0.85 });
    driveTone(kit, 225 * p, 0.2, { to: 62 * p, type: 'sawtooth', vol: 0.78, rise: 0.002, drive: 3.2, bpFreq: 520, bpQ: 0.85 });
    driveTone(kit, 145 * p, 0.23, { to: 48 * p, type: 'sine', vol: 0.85, rise: 0.002, drive: 2.6 });
  },

  hit_kick(kit) {
    const p = kit.vary(0.12);
    // Flying/roundhouse kick: whip-crack snap + strong midrange slap + resonant chest thud
    kit.hiss(2650 * p, 0.08, { to: 1250 * p, type: 'bandpass', Q: 1.05, vol: 4.2, rise: 0.001 });
    kit.hiss(1280 * p, 0.15, { to: 520 * p, type: 'bandpass', Q: 0.85, vol: 3.4, rise: 0.002 });
    driveTone(kit, 760 * p, 0.1, { to: 240 * p, type: 'triangle', vol: 1.0, rise: 0.0015, drive: 3.2 });
    driveTone(kit, 250 * p, 0.16, { to: 74 * p, type: 'triangle', vol: 0.85, rise: 0.002, drive: 2.8 });
    kit.tone(130 * p, 0.16, { to: 54 * p, type: 'sine', vol: 0.65, rise: 0.002 });
  },

  // Timed forearm deflect — THE crown-jewel combat sound in AMBAR:
  // bright hammered-bronze forearm transient + warm chesty 115 Hz punch + resonant
  // sanctuary temple-bell harmonic matched to pentatonic pitch index 0..4 (zero clipping).
  deflect_clang(kit, opts = {}) {
    const idx = resolveBellIndex(opts);
    const p = kit.vary(0.025); // tight tuning so pentatonic sanctuary pitch rings true
    const base = BELL_FREQS[idx] * 2 * p; // D5, F5, G5, A5, D6 (golden phone-speaker lane)

    // 1. Razor-bright hammered-bronze forearm contact crack (< 1.5 ms onset)
    kit.hiss(3650 * p, 0.055, { to: 1850 * p, type: 'bandpass', Q: 1.4, vol: 2.1, rise: 0.001 });
    kit.hiss(2100 * p, 0.07, { to: 1150 * p, type: 'bandpass', Q: 1.2, vol: 1.45, rise: 0.001 });

    // 2. Warm chesty 115 Hz forearm-impact punch + midrange weight knock (carries heft on phones & headphones)
    driveTone(kit, 115 * p, 0.19, { to: 54 * p, type: 'sine', vol: 0.68, rise: 0.002, drive: 2.5 });
    driveTone(kit, 275 * p, 0.11, { to: 115 * p, type: 'triangle', vol: 0.52, rise: 0.0015, drive: 2.6 });

    // 3. Resonant temple-bell harmonic stack (staggered 3 ms behind transient to prevent phase-clipping)
    modalRing(kit, base, [
      [0.5, 0.24, 1.0, 0],      // warm temple-bell hum fundamental (BELL_FREQS[idx])
      [1.0, 0.52, 1.12, 0],     // singing prime bronze strike tone
      [1.0, 0.34, 1.02, 6.5],   // molten-gold beating shimmer (~2 Hz pulse)
      [1.504, 0.36, 0.84, -4.5],// radiant temple-bell fifth quint
      [2.0, 0.34, 0.72, 3.5],   // luminous nominal octave crown
      [2.0, 0.18, 0.64, -6],    // high beating shimmer halo
      [2.756, 0.2, 0.46, 5],    // hammered-bronze upper modal ring
      [3.92, 0.14, 0.28, -5],   // bright forged-bronze edge spark
    ], { at: 0.003, rise: 0.004 });

    // 4. Subtle golden spark sizzle tail matching the woodblock flash burst
    kit.hiss(4400 * p, 0.11, { to: 2500 * p, type: 'bandpass', Q: 2.0, vol: 0.48, at: 0.01, rise: 0.004 });

    // 5. Extra radiant D-major F#5 halo on the Fifth Bell sanctuary (index 4)
    if (idx === 4) {
      kit.tone(739.99 * p, 0.92, { type: 'sine', vol: 0.2, at: 0.01, rise: 0.008 });
    }
  },

  // Dull metallic iron-guard bounce: short deadened clang signalling a raw strike bounced
  // harmlessly off a braced iron forearm guard (contrasts sharply with singing deflect_clang).
  strike_clink(kit) {
    const p = kit.vary(0.1);
    const { ctx, out, t } = kit;

    // 1. Choked knuckle-on-iron contact tick (phone-audible 1.0-2.0 kHz click, stops dead)
    kit.hiss(1850 * p, 0.042, { to: 900 * p, type: 'bandpass', Q: 1.4, vol: 3.4, rise: 0.001 });
    // 2. Dry wrist-recoil knock (mid-only, no deep 115 Hz reward punch)
    driveTone(kit, 255 * p, 0.085, { to: 132 * p, type: 'triangle', vol: 0.92, rise: 0.0015, drive: 2.6 });

    // 3. Heavily damped inharmonic iron-plate modes routed through a dull 2.3 kHz low-pass
    //    (intentionally non-musical & fast-dying so it reads instantly as a rejected bounce)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2250 * p, t);
    lp.Q.setValueAtTime(0.8, t);
    lp.connect(out);

    const ironModes = [
      [475 * p, 0.72, 0.135, 0],
      [674 * p, 0.62, 0.115, -8],  // dull tritone-adjacent iron deadness
      [918 * p, 0.54, 0.095, 11],
      [1270 * p, 0.38, 0.072, -6],
    ];
    for (const [freq, amp, len, detune] of ironModes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.95, t + len);
      if (detune) osc.detune.setValueAtTime(detune, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.0015);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + len);
      osc.connect(gain).connect(lp);
      osc.start(t);
      osc.stop(t + len + 0.03);
    }
    kit.track?.(0.18);
  },

  posture_break(kit) {
    const p = kit.vary(0.08);
    // Unmistakable guard-shatter: violent crack + heavy low-mid shockwave + bronze scatter
    kit.hiss(2850 * p, 0.085, { to: 1150 * p, type: 'bandpass', Q: 1.1, vol: 1.65, rise: 0.001 });
    driveTone(kit, 240 * p, 0.3, { to: 56 * p, type: 'sawtooth', vol: 0.58, rise: 0.002, drive: 3.4, bpFreq: 680, bpQ: 0.8 });
    driveTone(kit, 132 * p, 0.34, { to: 44 * p, type: 'sine', vol: 0.64, rise: 0.002, drive: 2.6 });
    // Shattering bronze/stone tension chord dropping out
    modalRing(kit, 440 * p, [
      [1.0, 0.36, 0.54, 0],
      [1.334, 0.3, 0.46, -9],
      [1.89, 0.24, 0.38, 11],
      [2.64, 0.18, 0.28, -7],
    ], { at: 0.005, rise: 0.002 });
    // Secondary debris crackle
    for (let i = 0; i < 3; i++) {
      kit.hiss((2400 - i * 420) * p, 0.055, {
        to: 950 * p,
        type: 'bandpass',
        Q: 2.0,
        vol: 0.62 - i * 0.12,
        at: 0.045 + i * 0.048,
        rise: 0.002,
      });
    }
  },

  throw_whoosh(kit) {
    const p = kit.vary(0.1);
    // Synchronized two-person martial throw: wrist-lock grab + heavy spinning arc + release snap
    kit.hiss(1750 * p, 0.04, { to: 920 * p, type: 'bandpass', Q: 1.6, vol: 0.85, rise: 0.002 });
    sweepNoise(kit, 420 * p, 1850 * p, 0.31, { Q: 1.15, vol: 1.25, at: 0.02, rise: 0.032, peakAt: 0.14 });
    kit.tone(215 * p, 0.22, { to: 390 * p, type: 'triangle', vol: 0.3, at: 0.03, rise: 0.03 });
    kit.hiss(2250 * p, 0.068, { to: 1150 * p, type: 'bandpass', Q: 1.4, vol: 0.85, at: 0.16, rise: 0.004 });
  },

  jali_shatter(kit) {
    const p = kit.vary(0.1);
    // Carved wooden jali screen smash: big frame break + multi-rate splinter scatter
    driveTone(kit, 340 * p, 0.15, { to: 95 * p, type: 'triangle', vol: 0.68, rise: 0.002, drive: 3.0 });
    kit.hiss(1950 * p, 0.11, { to: 720 * p, type: 'bandpass', Q: 0.95, vol: 2.2, rise: 0.001 });
    // Staggered wood-bar fractures with distinct modal pitches & decay rates (breaking, not bouncing)
    const splinters = [
      [0.0, 640, 0.085, 0.56],
      [0.022, 920, 0.07, 0.5],
      [0.052, 1290, 0.06, 0.44],
      [0.09, 780, 0.08, 0.38],
      [0.135, 1480, 0.052, 0.32],
      [0.185, 1100, 0.055, 0.24],
    ];
    for (const [at, f, len, vol] of splinters) {
      const jitter = kit.vary(0.14);
      kit.tone(f * p * jitter, len, { to: f * 0.78 * p, type: 'triangle', vol: vol * 0.85, at, rise: 0.0015 });
      kit.hiss(f * 1.9 * p, len * 0.9, {
        to: f * 1.05 * p,
        type: 'bandpass',
        Q: 1.9,
        vol: vol * 2.1,
        at,
        rise: 0.0015,
      });
    }
  },

  pillar_slam(kit) {
    const p = kit.vary(0.09);
    // Sandstone column impact: brutal stone thud + heavy gritty mid-crush + stone chips raining down
    driveTone(kit, 165 * p, 0.28, { to: 46 * p, type: 'sine', vol: 0.66, rise: 0.002, drive: 3.2 });
    driveTone(kit, 580 * p, 0.14, { to: 160 * p, type: 'sawtooth', vol: 0.56, rise: 0.0015, drive: 3.2, bpFreq: 980, bpQ: 0.95 });
    kit.hiss(1680 * p, 0.18, { to: 460 * p, type: 'bandpass', Q: 0.85, vol: 2.4, rise: 0.001 });
    kit.hiss(3050 * p, 0.09, { to: 1350 * p, type: 'bandpass', Q: 1.3, vol: 1.25, rise: 0.001 });
    // Falling sandstone pebbles
    for (let i = 0; i < 4; i++) {
      const at = 0.075 + i * 0.055 + Math.random() * 0.02;
      kit.hiss((1850 + i * 320) * p, 0.048, { to: 1050 * p, type: 'bandpass', Q: 2.2, vol: 0.65 - i * 0.11, at, rise: 0.001 });
    }
  },

  water_plunge(kit) {
    const p = kit.vary(0.1);
    // Ring-out splash into flooded stepwell basin: heavy plunge + surging foam + spray scatter
    driveTone(kit, 175 * p, 0.22, { to: 58 * p, type: 'sine', vol: 0.62, rise: 0.003, drive: 2.4 });
    kit.hiss(960 * p, 0.28, { to: 380 * p, type: 'bandpass', Q: 0.85, vol: 1.25, rise: 0.006 });
    // Blended foam/spray swell after break
    sweepNoise(kit, 1650 * p, 3700 * p, 0.54, { Q: 0.8, vol: 0.92, at: 0.025, rise: 0.05, peakAt: 0.14 });
    // Secondary splash plume
    for (let i = 0; i < 4; i++) {
      kit.hiss((2200 + i * 480) * p, 0.095, {
        to: 1200 * p,
        type: 'bandpass',
        Q: 1.7,
        vol: 0.45 - i * 0.07,
        at: 0.12 + i * 0.075,
        rise: 0.008,
      });
    }
  },

  // Enemy attack telegraph: MUST cut cleanly above music bed and work on phone speakers!
  // Uses a consistent rising pitch + 55 Hz roughness AM flutter (Arnal et al. 2015 danger cue)
  // over 0.46s ending on a sharp 2.2 kHz deflect-lock transient.
  enemy_warn(kit) {
    const { ctx, out, t } = kit;
    const len = 0.46;
    const end = t + len;

    // 1. Rising tension edge tone modulated at 55 Hz (biologically salient alarm roughness)
    const carrier = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    const envGain = ctx.createGain();
    const bp = ctx.createBiquadFilter();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(520, t);
    carrier.frequency.exponentialRampToValueAtTime(1320, end);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(52, t);
    lfo.frequency.linearRampToValueAtTime(72, end);
    lfoDepth.gain.setValueAtTime(0.22, t);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.exponentialRampToValueAtTime(2800, end);
    bp.Q.setValueAtTime(2.0, t);

    envGain.gain.setValueAtTime(0.0001, t);
    envGain.gain.linearRampToValueAtTime(0.44, t + 0.04);
    envGain.gain.linearRampToValueAtTime(0.6, end - 0.04);
    envGain.gain.exponentialRampToValueAtTime(0.0008, end + 0.04);

    lfo.connect(lfoDepth).connect(envGain.gain);
    carrier.connect(bp).connect(envGain).connect(out);
    carrier.start(t);
    lfo.start(t);
    carrier.stop(end + 0.06);
    lfo.stop(end + 0.06);
    kit.track?.(len + 0.08);

    // 2. Crisp steel draw shimmer sweeping into the lock frame
    sweepNoise(kit, 1600, 3900, len, { Q: 2.2, vol: 0.62, rise: 0.03 });

    // 3. Sharp "deflect-lock" ping right at the end of the telegraph (distinct double-harmonic)
    kit.tone(1760, 0.11, { to: 2093, type: 'triangle', vol: 0.48, at: len - 0.055, rise: 0.002 });
    kit.hiss(3200, 0.05, { to: 2100, type: 'bandpass', Q: 1.9, vol: 0.78, at: len - 0.055, rise: 0.001 });
  },

  player_hurt(kit) {
    const p = kit.vary(0.08);
    // Unmistakable damage-taken timbre (distinct from player hits): harsh mid-crunch + descending grit
    driveTone(kit, 380 * p, 0.28, { to: 105 * p, type: 'sawtooth', vol: 0.85, rise: 0.002, drive: 4.2, bpFreq: 1150, bpQ: 1.0 });
    driveTone(kit, 185 * p, 0.24, { to: 68 * p, type: 'triangle', vol: 0.72, rise: 0.002, drive: 3.0 });
    kit.hiss(1800 * p, 0.23, { to: 620 * p, type: 'bandpass', Q: 0.95, vol: 1.85, rise: 0.002 });
    kit.hiss(3100 * p, 0.09, { to: 1450 * p, type: 'bandpass', Q: 1.4, vol: 1.15, rise: 0.001 });
  },

  boss_phase(kit) {
    const p = kit.vary(0.04);
    // Storm-Warden phase shift: bronze storm-gong shockwave + Phrygian threat surge (D - Eb - A) + lightning crack
    driveTone(kit, 146.83 * p, 0.95, { to: 73.42 * p, type: 'sawtooth', vol: 0.38, rise: 0.008, drive: 3.2, bpFreq: 420, bpQ: 0.9 });
    driveTone(kit, 155.56 * p, 0.85, { to: 146.83 * p, type: 'sawtooth', vol: 0.3, at: 0.03, rise: 0.015, drive: 2.8, bpFreq: 820, bpQ: 1.1 });
    kit.hiss(2600 * p, 0.14, { to: 760 * p, type: 'bandpass', Q: 0.95, vol: 1.15, rise: 0.002 });
    sweepNoise(kit, 420 * p, 2400 * p, 0.72, { Q: 1.25, vol: 0.65, at: 0.04, rise: 0.08, peakAt: 0.35 });
    // Deep bronze crackle partials
    modalRing(kit, 293.66 * p, [
      [0.5, 0.28, 1.35, 0],
      [1.0, 0.24, 1.2, 0],
      [1.06, 0.22, 1.05, 8], // ominous Eb friction
      [1.5, 0.2, 0.95, -5],
      [2.38, 0.15, 0.65, 6],
    ], { at: 0.005, rise: 0.004 });
  },

  // Storm-Warden Phase 2 & Phase 3 mask-fracture micro-beat:
  // crisp multi-transient ceramic-bronze cracks + resonant metallic ring (~0.35s tail).
  mask_shatter(kit) {
    const p = kit.vary(0.06);
    // 1. Primary ceramic-bronze split punch (midrange body so phones & laptops read the fracture sharply)
    driveTone(kit, 420 * p, 0.13, { to: 145 * p, type: 'triangle', vol: 0.78, rise: 0.001, drive: 3.1 });
    kit.hiss(3150 * p, 0.075, { to: 1450 * p, type: 'bandpass', Q: 1.35, vol: 3.1, rise: 0.001 });
    kit.hiss(1750 * p, 0.125, { to: 720 * p, type: 'bandpass', Q: 0.95, vol: 2.35, rise: 0.0015 });

    // 2. Multi-transient staggered fracture cracks & flying bronze-ceramic shards
    const cracks = [
      [0.0, 1520, 0.06, 0.56],
      [0.017, 2340, 0.052, 0.5],
      [0.041, 3120, 0.048, 0.44],
      [0.068, 2680, 0.058, 0.34],
    ];
    for (const [at, f, len, vol] of cracks) {
      const j = kit.vary(0.09);
      kit.tone(f * p * j, len, { to: f * 0.88 * p, type: 'triangle', vol: vol * 0.72, at, rise: 0.001 });
      kit.hiss(f * 1.35 * p, len * 0.88, {
        to: f * 0.85 * p,
        type: 'bandpass',
        Q: 2.2,
        vol: vol * 2.4,
        at,
        rise: 0.001,
      });
    }

    // 3. Resonant cracked-bronze metallic ring (~0.35s tail, pitched to D5 with stressed inharmonic overtones)
    modalRing(kit, 587.33 * p, [
      [1.0, 0.42, 0.37, 0],
      [1.072, 0.32, 0.34, 9],   // stressed fracture beat
      [1.508, 0.36, 0.36, -5],  // bronze fifth
      [2.24, 0.26, 0.32, 6],    // bright ceramic-metal upper partial
      [3.18, 0.18, 0.26, -7],   // crisp shimmer edge
    ], { at: 0.004, rise: 0.0015 });
  },

  // --------------------------------------------------------------------------
  // WORLD / RITUAL (5 cues)
  // --------------------------------------------------------------------------

  // Deep multi-partial Indian bronze temple bell (ghanta) with warm harmonic shimmer.
  // Accepts opts.bell (0..4) for the five sanctuaries along D - F - G - A - D.
  bell_ring(kit, opts = {}) {
    const idx = resolveBellIndex(opts);
    const p = kit.vary(0.015);
    const base = BELL_FREQS[idx] * p;

    // 1. Palm / bronze clapper contact thud + bright bronze kiss (ensures clear onset & phone cut)
    driveTone(kit, base * 0.5, 0.18, { to: base * 0.42, type: 'sine', vol: 0.32, rise: 0.003, drive: 1.8 });
    kit.hiss(2100 * p, 0.055, { to: 1050 * p, type: 'bandpass', Q: 1.6, vol: 0.55, rise: 0.002 });

    // 2. Authentic stretched bronze temple bell partial stack + beating shimmer companions
    modalRing(kit, base, [
      [0.5, 0.19, 3.4, 0],     // deep hum tone
      [1.0, 0.25, 3.2, 0],     // prime strike tone
      [1.0, 0.16, 3.0, 5.5],   // beating bronze shimmer (~1.2 Hz warm pulse)
      [1.188, 0.12, 2.2, -3],  // minor-third tierce partial
      [1.502, 0.17, 2.5, 3],   // fifth quint partial
      [2.0, 0.19, 2.1, -2],    // nominal octave (carries on phones!)
      [2.0, 0.11, 1.9, 6],     // upper beating shimmer
      [2.514, 0.095, 1.35, -4],// bright bronze upper overtone
      [3.01, 0.07, 1.05, 4],   // shimmering crown
      [4.16, 0.04, 0.65, -5],  // airy metallic glint
    ], { rise: 0.003 });

    // 3. On the Fifth Bell (idx === 4), add a radiant D-major F#5/A5 sunrise halo
    if (idx === 4) {
      kit.tone(739.99 * p, 2.9, { type: 'sine', vol: 0.1, at: 0.04, rise: 0.08 });
      kit.tone(880.0 * p, 2.6, { type: 'sine', vol: 0.08, at: 0.08, rise: 0.1, detune: 4 });
    }
  },

  // Delicate high-passed (> 900 Hz) hanging temple brass wind-chime.
  // Tuned to BELL_FREQS[opts.bell ?? 0] * 2 + shimmering fifth (* 3); soft gain (~0.14), cooldown 1.8s.
  wind_chime(kit, opts = {}) {
    const idx = resolveBellIndex(opts);
    const p = kit.vary(0.025);
    const { ctx, out, noise, t } = kit;
    const fBase = BELL_FREQS[idx] * 2 * p;  // prime tube (587 - 1175 Hz)
    const fFifth = BELL_FREQS[idx] * 3 * p; // shimmering fifth (881 - 1762 Hz)

    // Dedicated > 900 Hz high-pass stage + soft 0.14 master trim so arch chimes whisper delicately
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(920, t);
    hp.Q.setValueAtTime(0.7, t);

    const trim = ctx.createGain();
    trim.gain.setValueAtTime(0.14, t);
    hp.connect(trim).connect(out);

    const strikeTube = (freq, amp, len, at, detune = 0) => {
      if (freq > 14000) return;
      const a = t + at;
      const end = a + len;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, a);
      if (detune) osc.detune.setValueAtTime(detune, a);
      gain.gain.setValueAtTime(0.0001, a);
      gain.gain.linearRampToValueAtTime(amp, a + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0006, end);
      osc.connect(gain).connect(hp);
      osc.start(a);
      osc.stop(end + 0.04);
    };

    // Soft staggered brush of hanging bronze tubes (prime, fifth, and harmonic shimmer)
    strikeTube(fBase, 0.45, 0.95, 0.0, 0);
    strikeTube(fBase * 2.0, 0.42, 0.88, 0.0, -4);
    strikeTube(fFifth, 0.48, 1.05, 0.048, 5);
    strikeTube(fFifth, 0.28, 0.92, 0.052, -5); // gentle 1.5 Hz shimmer beat
    strikeTube(fBase * 2.756, 0.2, 0.58, 0.095, 3);
    strikeTube(fFifth * 2.0, 0.24, 0.72, 0.115, -3);

    // Subtle metallic brush transient when the tubes kiss in the breeze
    const nSrc = ctx.createBufferSource();
    const nBp = ctx.createBiquadFilter();
    const nGain = ctx.createGain();
    nSrc.buffer = noise;
    nSrc.loop = true;
    nBp.type = 'bandpass';
    nBp.frequency.setValueAtTime(3200 * p, t);
    nBp.Q.setValueAtTime(2.4, t);
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.36, t + 0.004);
    nGain.gain.exponentialRampToValueAtTime(0.0006, t + 0.055);
    nSrc.connect(nBp).connect(nGain).connect(hp);
    nSrc.start(t, Math.random());
    nSrc.stop(t + 0.08);

    kit.track?.(1.2);
  },

  // Golden sky-clearing sunrise wash (Fifth Bell dawn transition & bell ritual clear)
  dawn_swell(kit) {
    const p = kit.vary(0.02);
    // Warm rising breeze opening from monsoon indigo into dawn sunlight
    sweepNoise(kit, 420 * p, 3200 * p, 1.9, { Q: 0.9, vol: 0.48, rise: 0.45, peakAt: 1.15 });
    // Radiant open D-major chord bloom (D4 - A4 - F#5 - A5 - D6)
    const chord = [
      [293.66, 0.18, 2.2, 0.0, 0],
      [440.0, 0.16, 2.1, 0.08, 4],
      [739.99, 0.15, 2.0, 0.16, -3],
      [880.0, 0.13, 1.85, 0.26, 5],
      [1174.66, 0.1, 1.7, 0.38, -4],
    ];
    for (const [f, vol, len, at, detune] of chord) {
      kit.tone(f * p, len, { type: 'triangle', vol, at, rise: 0.35, detune });
    }
    kit.track?.(2.35);
  },

  // Continuous filtered monsoon rain bed, gain- and filter-modulated by level (= 1 - uWeather)
  // or opts.uWeather. Designed with smooth wide bands and zero whistling tones above 1 kHz.
  rain_bed({ ctx, noise, out, t }) {
    const srcA = ctx.createBufferSource();
    const srcB = ctx.createBufferSource();
    srcA.buffer = noise;
    srcB.buffer = noise;
    srcA.loop = true;
    srcB.loop = true;

    // Layer A: warm monsoon rain-sheet body across stone terraces (650 - 1350 Hz)
    const filtA = ctx.createBiquadFilter();
    filtA.type = 'bandpass';
    filtA.frequency.setValueAtTime(920, t);
    filtA.Q.setValueAtTime(0.55, t);

    // Layer B: soft rain-mist drizzle sheen (2200 - 3600 Hz, gentle Q=0.65, zero whistle)
    const filtB = ctx.createBiquadFilter();
    filtB.type = 'bandpass';
    filtB.frequency.setValueAtTime(2800, t);
    filtB.Q.setValueAtTime(0.65, t);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(180, t);

    const gainA = ctx.createGain();
    const gainB = ctx.createGain();
    const masterGain = ctx.createGain();
    gainA.gain.setValueAtTime(0.18, t);
    gainB.gain.setValueAtTime(0.095, t);
    masterGain.gain.setValueAtTime(0.0001, t);

    srcA.connect(filtA).connect(gainA).connect(hp);
    srcB.connect(filtB).connect(gainB).connect(hp);
    hp.connect(masterGain).connect(out);

    srcA.start(t, 0);
    srcB.start(t, 0.47); // offset loop phase so layers never correlate

    let stopped = false;
    return {
      update(level, opts = {}) {
        if (stopped) return;
        const now = ctx.currentTime;
        // Accept direct rain intensity (level = 1 - uWeather) OR explicit opts.uWeather / opts.weather
        const raw =
          opts && (opts.uWeather !== undefined || opts.weather !== undefined)
            ? 1 - Number(opts.uWeather ?? opts.weather)
            : Number(level);
        const rain = clamp(Number.isFinite(raw) ? raw : 0, 0, 1);

        // Smooth exponential gain & spectral tilt: storm = denser & fuller (~ -35 LUFS); clear = silent
        const target = rain < 0.005 ? 0.0001 : 0.05 + rain * rain * 0.36;
        masterGain.gain.setTargetAtTime(target, now, 0.18);
        filtA.frequency.setTargetAtTime(680 + rain * 580, now, 0.25);
        filtB.frequency.setTargetAtTime(2100 + rain * 1350, now, 0.25);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        const now = ctx.currentTime;
        try {
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setTargetAtTime(0.0001, now, 0.04);
          srcA.stop(now + 0.2);
          srcB.stop(now + 0.2);
        } catch {
          // Ignore already stopped sources.
        }
      },
    };
  },

  // Clean sandstone-and-brass UI tap in AMBAR's key of D (no test-signal pure sine beep!).
  ui_tap(kit, opts = {}) {
    const p = kit.vary(0.04);
    const back = opts?.back || opts?.cancel;
    // Soft stone/wood click + warm plucked D5/A5 body (falling for back, rising for confirm)
    kit.hiss(2150 * p, 0.026, { to: 1150 * p, type: 'bandpass', Q: 1.7, vol: 1.15, rise: 0.002 });
    const f0 = (back ? 587.33 : 440.0) * p;
    const f1 = (back ? 440.0 : 587.33) * p;
    kit.tone(f0, 0.09, { to: f1, type: 'triangle', vol: 0.92, rise: 0.003 });
    kit.tone(f1 * 1.5, 0.068, { type: 'sine', vol: 0.3, at: 0.012, rise: 0.004 });
  },
};

export const beds = {
  rain_bed: cues.rain_bed,
};

export default cues;
