// Bar-synced 5-layer MP3 music mixer + procedural WebAudio foley engine for AMBAR.
// Features:
// - Layers: calm, flow, duel, boss, dawn (crossfaded on bar boundaries with hysteresis)
// - Ducking + hard silence (e.g. 1.4s total silence before the Fifth Bell dawn burst)
// - Per-cue cooldown + max polyphony cap (prevents audio stacking and clipping)
// - Stereo panning & continuous ambient beds (e.g. rain_bed modulated by uWeather)
// - Works cleanly even when MP3 stems are absent or AudioContext is unavailable.

const DEFAULT_LAYERS = ['calm', 'flow', 'duel', 'boss', 'dawn'];

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function makeSound({
  cues = {},
  beds = {},
  songs = null,
  music: musicLevel = 0.62,
  effects: effectsLevel = 0.85,
  master: masterLevel = 0.58,
  maxPolyphony = 12,
  defaultCooldown = 0.045,
  cooldowns = {},
  audioContext = null,
} = {}) {
  let ac = null;
  let master = null;
  let musicBus = null;
  let sfxBus = null;
  let noiseBuf = null;

  let on = true;
  let started = false;
  let silenced = false;
  let silenceTimer = null;

  let t0 = 0;
  let barSec = 0;
  let songsReady = false;

  const layers = Object.create(null);
  const wanted = Object.create(null);
  const targetGain = Object.create(null);
  let layerLoud = Object.assign(Object.create(null), songs?.loud || {});
  let layerIds = songs?.layers ? Object.keys(songs.layers) : [];

  // Hysteresis state for adaptive parkour/combat music mixing.
  let duelOn = false;
  let duelNextChange = 0;
  let flowOn = false;
  let flowNextChange = 0;

  // Cooldown & polyphony tracking for procedural cues.
  const lastCueAt = Object.create(null);
  const activeVoices = [];
  const activeBeds = Object.create(null);
  let droppedCues = 0;

  function fullGain(name) {
    return layerLoud[name] ?? 1;
  }

  function nextBarTime() {
    if (!ac) return 0;
    const now = ac.currentTime;
    if (!barSec) return now + 0.02;
    return t0 + Math.ceil((now - t0 + 0.03) / barSec) * barSec;
  }

  function rampLayer(name, at, tc) {
    const node = layers[name];
    if (!node) return;
    const goal = wanted[name] ? fullGain(name) : 0;
    if (targetGain[name] === goal) return;
    targetGain[name] = goal;
    node.gain.setTargetAtTime(goal, at, tc);
  }

  function applyEnvelope(gainNode, startTime, len, vol, rise) {
    const end = startTime + Math.max(len, rise + 0.01);
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(Math.max(0.0002, vol), startTime + rise);
    gainNode.gain.exponentialRampToValueAtTime(0.0008, end);
    return end;
  }

  function createKit(startTime, outNode, voiceTracker) {
    return {
      t: startTime,
      ctx: ac,
      out: outNode,
      noise: noiseBuf,
      hz: midiToHz,

      vary(spread = 0.12) {
        return 1 - spread * 0.5 + Math.random() * spread;
      },

      track(endOffsetSec) {
        const end = startTime + Math.max(0.02, endOffsetSec);
        if (end > voiceTracker.endAt) voiceTracker.endAt = end;
      },

      tone(
        freq,
        len,
        { to = 0, type = 'sine', vol = 0.2, at = 0, rise = 0.006, detune = 0 } = {},
      ) {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        const a = startTime + at;
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, freq), a);
        if (detune) osc.detune.setValueAtTime(detune, a);
        if (to > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), a + len);

        const end = applyEnvelope(gain, a, len, vol, rise);
        osc.connect(gain).connect(outNode);
        osc.start(a);
        osc.stop(end + 0.05);
        if (end + 0.05 > voiceTracker.endAt) voiceTracker.endAt = end + 0.05;
      },

      hiss(
        freq,
        len,
        { to = 0, type = 'bandpass', Q = 1, vol = 0.3, at = 0, rise = 0.003 } = {},
      ) {
        const src = ac.createBufferSource();
        const filter = ac.createBiquadFilter();
        const gain = ac.createGain();
        const a = startTime + at;
        src.buffer = noiseBuf;
        src.loop = true;

        filter.type = type;
        filter.Q.setValueAtTime(Q, a);
        filter.frequency.setValueAtTime(Math.max(20, freq), a);
        if (to > 0) filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), a + len);

        const end = applyEnvelope(gain, a, len, vol, rise);
        src.connect(filter).connect(gain).connect(outNode);
        src.start(a, Math.random());
        src.stop(end + 0.05);
        if (end + 0.05 > voiceTracker.endAt) voiceTracker.endAt = end + 0.05;
      },
    };
  }

  function pruneVoices(now) {
    for (let i = activeVoices.length - 1; i >= 0; i--) {
      if (activeVoices[i].endAt <= now) {
        activeVoices.splice(i, 1);
      }
    }
  }

  function reserveVoice(name, priority, now) {
    pruneVoices(now);
    if (activeVoices.length < maxPolyphony) return true;

    // Steal oldest lower-priority voice when a higher-priority cue arrives.
    let stealIdx = -1;
    for (let i = 0; i < activeVoices.length; i++) {
      const v = activeVoices[i];
      if (v.priority < priority) {
        if (stealIdx === -1 || v.priority < activeVoices[stealIdx].priority) {
          stealIdx = i;
        }
      }
    }
    if (stealIdx === -1) {
      droppedCues++;
      return false;
    }

    const victim = activeVoices.splice(stealIdx, 1)[0];
    try {
      victim.gain.gain.cancelScheduledValues(now);
      victim.gain.gain.setTargetAtTime(0.0001, now, 0.012);
    } catch {
      // Ignore already-stopped nodes.
    }
    return true;
  }

  async function loadSongs() {
    if (!songs) return;

    let cfg = songs;
    if (songs.manifest) {
      const res = await fetch(songs.manifest);
      if (!res.ok) throw new Error(`manifest ${res.status}`);
      const m = await res.json();
      const base = songs.base || songs.manifest.replace(/[^/]+$/, '');
      const resolved = {};
      const manifestLayers = m.layers || {};
      for (const key of Object.keys(manifestLayers)) {
        const val = manifestLayers[key];
        resolved[key] =
          typeof val === 'string' && !val.startsWith('http') && !val.startsWith('/')
            ? base + val
            : val;
      }
      cfg = {
        bars: m.bars ?? songs.bars ?? 16,
        pad: m.pad ?? songs.pad ?? 0.25,
        layers: resolved,
        loud: { ...(m.loud || {}), ...(songs.loud || {}) },
      };
    }

    layerIds = Object.keys(cfg.layers || {});
    layerLoud = Object.assign(Object.create(null), cfg.loud || {});
    if (!layerIds.length) return;

    const decoded = await Promise.all(
      layerIds.map(async (name) => {
        const url = cfg.layers[name];
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        const buf = await res.arrayBuffer();
        return ac.decodeAudioData(buf);
      }),
    );

    const pad = cfg.pad || 0;
    const loopLen = Math.max(0.1, decoded[0].duration - pad * 2);
    barSec = loopLen / (cfg.bars || 1);
    t0 = ac.currentTime + 0.1;

    decoded.forEach((audioBuf, i) => {
      const name = layerIds[i];
      const src = ac.createBufferSource();
      const gain = ac.createGain();
      src.buffer = audioBuf;
      src.loop = true;
      if (pad > 0) {
        src.loopStart = pad;
        src.loopEnd = pad + loopLen;
      }
      gain.gain.value = 0;
      src.connect(gain).connect(musicBus);
      src.start(t0, pad);

      layers[name] = gain;
      if (wanted[name] === undefined) {
        wanted[name] = name === 'calm' || i === 0;
      }
      rampLayer(name, t0, 0.25);
    });

    songsReady = true;
  }

  const sound = {
    start() {
      if (ac) {
        if (ac.state !== 'running') ac.resume?.().catch?.(() => {});
        return;
      }
      const Ctor =
        audioContext ||
        globalThis.AudioContext ||
        globalThis.webkitAudioContext;
      if (!Ctor) return;

      ac = typeof Ctor === 'function' ? new Ctor() : Ctor;
      started = true;

      master = ac.createGain();
      master.gain.value = on ? masterLevel : 0;

      const comp = ac.createDynamicsCompressor?.();
      if (comp) {
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;
        master.connect(comp).connect(ac.destination);
      } else {
        master.connect(ac.destination);
      }

      musicBus = ac.createGain();
      musicBus.gain.value = silenced ? 0.0001 : musicLevel;
      musicBus.connect(master);

      sfxBus = ac.createGain();
      sfxBus.gain.value = effectsLevel;
      sfxBus.connect(master);

      const rate = ac.sampleRate || 44100;
      noiseBuf = ac.createBuffer(1, rate, rate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      globalThis.document?.addEventListener?.('visibilitychange', () => {
        if (!ac) return;
        if (document.hidden) ac.suspend?.().catch?.(() => {});
        else ac.resume?.().catch?.(() => {});
      });

      for (const ev of ['pointerdown', 'touchend', 'keydown']) {
        globalThis.addEventListener?.(
          ev,
          () => {
            if (ac && ac.state !== 'running' && !globalThis.document?.hidden) {
              ac.resume?.().catch?.(() => {});
            }
          },
          true,
        );
      }

      if (songs) {
        loadSongs().catch((err) => console.warn('ambar sound:', err.message));
      }
    },

    // Trigger a procedural cue with per-cue cooldown, max polyphony cap, and optional panning.
    // opts can be a number (gain multiplier) or { gain, pan, priority, force, bell, ... }.
    play(name, opts = 1) {
      const fn = cues[name];
      if (!ac || ac.state !== 'running' || !fn) return false;

      const params =
        typeof opts === 'number'
          ? { gain: opts }
          : opts && typeof opts === 'object'
            ? opts
            : {};

      const now = ac.currentTime;
      const cd = params.cooldown ?? cooldowns[name] ?? defaultCooldown;
      const prev = lastCueAt[name] ?? -Infinity;
      if (!params.force && now - prev < cd) {
        droppedCues++;
        return false;
      }

      const priority = params.priority ?? 1;
      if (!reserveVoice(name, priority, now)) {
        return false;
      }

      lastCueAt[name] = now;

      const voiceGain = ac.createGain();
      voiceGain.gain.value = params.gain ?? 1;

      if (params.pan && ac.createStereoPanner) {
        const panner = ac.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, params.pan));
        voiceGain.connect(panner).connect(sfxBus);
      } else {
        voiceGain.connect(sfxBus);
      }

      const startAt = now + 0.005;
      const tracker = { name, priority, gain: voiceGain, endAt: startAt + 0.15 };
      activeVoices.push(tracker);

      fn(createKit(startAt, voiceGain, tracker), params);
      return true;
    },

    // Update or start a continuous ambient bed (e.g. rain_bed driven by 1 - uWeather).
    setBed(name, level, opts = {}) {
      if (!ac || ac.state !== 'running') return;
      let bed = activeBeds[name];
      if (!bed) {
        const factory = beds[name] || cues[name];
        if (!factory) return;
        const handle = factory({ ctx: ac, noise: noiseBuf, out: sfxBus, t: ac.currentTime }, opts);
        if (!handle || typeof handle.update !== 'function') return;
        bed = handle;
        activeBeds[name] = bed;
      }
      bed.update(Math.max(0, Math.min(1, level)), opts);
    },

    // Manually toggle a music stem on the next bar boundary (or immediately).
    layer(name, enabled, { immediate = false } = {}) {
      const flag = Boolean(enabled);
      if (wanted[name] === flag) return;
      wanted[name] = flag;
      if (!layers[name] || !ac) return;
      const at = immediate ? ac.currentTime + 0.02 : nextBarTime();
      rampLayer(name, at, flag ? 0.12 : 0.85);
    },

    // High-level adaptive mix with built-in hysteresis (prevents music flapping).
    // duelHeat: 0..1, flowSpeed: 0..1, boss: boolean, dawn: boolean.
    setMood({ duelHeat = 0, flowSpeed = 0, boss = false, dawn = false } = {}) {
      const now = ac ? ac.currentTime : performance.now() / 1000;

      if (dawn) {
        for (const id of DEFAULT_LAYERS) {
          sound.layer(id, id === 'dawn', { immediate: true });
        }
        return;
      }

      if (boss) {
        for (const id of DEFAULT_LAYERS) {
          sound.layer(id, id === 'boss');
        }
        return;
      }

      if (now >= duelNextChange) {
        const nextDuel = duelHeat > 0.62 ? true : duelHeat < 0.34 ? false : duelOn;
        if (nextDuel !== duelOn) {
          duelOn = nextDuel;
          duelNextChange = now + 4.0;
        }
      }

      if (now >= flowNextChange) {
        const nextFlow = flowSpeed > 0.55 ? true : flowSpeed < 0.25 ? false : flowOn;
        if (nextFlow !== flowOn) {
          flowOn = nextFlow;
          flowNextChange = now + 2.5;
        }
      }

      sound.layer('calm', true);
      sound.layer('flow', flowOn && !duelOn);
      sound.layer('duel', duelOn);
      sound.layer('boss', false);
      sound.layer('dawn', false);
    },

    // Brief music duck under big impacts, deflects, or bell strikes.
    duck(depth = 0.42, holdSec = 0.1, recoverSec = 0.24) {
      if (!ac || !musicBus || silenced) return;
      const t = ac.currentTime;
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setValueAtTime(musicLevel * depth, t);
      musicBus.gain.setTargetAtTime(musicLevel, t + holdSec, recoverSec);
    },

    // Hard silence for dramatic beats (e.g. 1.4s total silence before Fifth Bell dawn).
    // Pass durationSec = Infinity to hold until restoreMusic() is called.
    silence(durationSec = 1.4, fadeOutSec = 0.04) {
      silenced = true;
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (ac && musicBus) {
        const t = ac.currentTime;
        musicBus.gain.cancelScheduledValues(t);
        musicBus.gain.setTargetAtTime(0.0001, t, Math.max(0.008, fadeOutSec * 0.35));
      }
      if (Number.isFinite(durationSec) && durationSec > 0) {
        silenceTimer = setTimeout(() => {
          silenceTimer = null;
          sound.restoreMusic();
        }, durationSec * 1000);
      }
    },

    restoreMusic(fadeInSec = 0.35) {
      silenced = false;
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (ac && musicBus) {
        const t = ac.currentTime;
        musicBus.gain.cancelScheduledValues(t);
        musicBus.gain.setTargetAtTime(musicLevel, t, Math.max(0.02, fadeInSec * 0.35));
      }
    },

    toggle() {
      on = !on;
      if (master && ac) {
        master.gain.setTargetAtTime(on ? masterLevel : 0, ac.currentTime, 0.03);
      }
      return on;
    },

    get now() {
      if (ac) pruneVoices(ac.currentTime);
      return {
        state: ac ? ac.state : 'none',
        started,
        on,
        songsReady,
        silenced,
        bar: barSec,
        activeVoices: activeVoices.length,
        droppedCues,
        layers: Object.fromEntries(
          layerIds.map((id) => [
            id,
            layers[id] ? Number(layers[id].gain.value.toFixed(2)) : null,
          ]),
        ),
      };
    },
  };

  return sound;
}
