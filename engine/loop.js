// Fixed-timestep simulation loop with interpolated rendering, hitstop freeze,
// slow-motion scaling, world-pause switch, and adaptive sharpness pacing.
//
// Usage:
//   const loop = makeLoop({
//     gl,
//     step: dt => { /* fixed physics/combat step */ },
//     draw: (dt, alpha, meta) => { /* interpolated render */ },
//     size: (w, h, dpr) => { /* resize camera & passes */ },
//     seconds: 1 / 60,
//   });
//   await loop.start();

import { makeSharp } from './sharp.js';

export function makeLoop({
  gl,
  step,
  draw,
  size = () => {},
  seconds = 1 / 60,
  most = Math.min(globalThis.devicePixelRatio || 1, 2),
  maxStep = 0.1,
}) {
  const isTouch = globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const sharp = makeSharp(
    isTouch ? Math.min(1.5, most) : most,
    isTouch
      ? { start: 1, cool: true }
      : { low: Math.min(0.75, most), step: 0.25 },
  );

  let running = false;
  let rafId = 0;
  let past = 0;
  let accumulator = 0;
  let freezeTimer = 0;
  let paused = false;
  let speed = 1;
  let frames = 0;
  let time = 0;
  let lastGap = seconds;

  const drawMeta = { frozen: false, speed: 1 };

  function fit() {
    const w = globalThis.innerWidth || 1;
    const h = globalThis.innerHeight || 1;
    gl.setPixelRatio(sharp.now);
    gl.setSize(w, h);
    size(w, h, sharp.now);
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);

    if (!sharp.due(now)) return;

    // Guard against backwards clock jumps after tab stalls or GC pauses.
    const gap = Math.max(0, (now - past) / 1000);
    const dt = Math.min(gap, maxStep);
    past = now;
    lastGap = gap;
    frames++;

    if (paused) {
      // Explicit world-freeze switch (e.g. cinematic hold) — never expires on slow hardware.
    } else if (freezeTimer > 0) {
      freezeTimer = Math.max(0, freezeTimer - dt);
    } else {
      accumulator += dt * speed;
      while (accumulator >= seconds) {
        accumulator -= seconds;
        time += seconds;
        step(seconds);
        if (freezeTimer > 0 || paused) {
          accumulator = 0;
          break;
        }
      }
    }

    drawMeta.frozen = paused || freezeTimer > 0;
    drawMeta.speed = speed;
    draw(dt, accumulator / seconds, drawMeta);

    if (frames > 120 && sharp.tick(gap)) {
      fit();
    }
  }

  const onResize = () => fit();
  globalThis.addEventListener?.('resize', onResize);

  const nextRaf = () => new Promise((resolve) => requestAnimationFrame(resolve));

  return {
    fit,

    // Timed hitstop freeze (seconds). Keeps longest active freeze.
    freeze(sec) {
      if (sec > 0) freezeTimer = Math.max(freezeTimer, sec);
    },

    // Boolean world-stop switch for held finisher/story panels (does not tick down).
    pause(flag) {
      paused = !!flag;
      if (paused) accumulator = 0;
    },

    // Simulation time scale (e.g. 0.28 for slow-mo, 1.0 to restore).
    slow(scale) {
      speed = Math.max(0, Number.isFinite(scale) ? scale : 1);
    },

    get now() {
      return {
        frames,
        time,
        sharp: sharp.now,
        every: sharp.every,
        speed,
        frozen: paused || freezeTimer > 0,
        lastGap,
      };
    },

    async start() {
      if (running) return;
      fit();

      // Sample 14 quiet rAF ticks so power-saving 30Hz screens are recognized cleanly.
      const gaps = [];
      let prev = await nextRaf();
      for (let i = 0; i < 14; i++) {
        const curr = await nextRaf();
        gaps.push((curr - prev) / 1000);
        prev = curr;
      }
      sharp.idle(gaps);

      past = await nextRaf();
      running = true;
      rafId = requestAnimationFrame(frame);
    },

    stop() {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      globalThis.removeEventListener?.('resize', onResize);
    },
  };
}
