// Adaptive frame pacer & dynamic pixel-ratio controller.
// Even frame delivery beats raw speed or maximum sharpness:
// drops pixel ratio as soon as >12% of frames are late (~1 in 8),
// and steps down to every 2nd/3rd screen beat (steady 30fps) if 60fps cannot hold.
//
// Usage:
//   const sharp = makeSharp(fullDpr, { start: 1, low: 0.5, step: 0.2, cool: true });
//   sharp.idle(emptyPageRafGapsSec);
//   // each rAF(ms): if (!sharp.due(ms)) return; ... if (sharp.tick(gapSec)) resize();

export function makeSharp(
  full,
  { start = full, low = 0.5, step = 0.2, cool = false } = {},
) {
  let now = Math.min(start, full);
  let top = full;
  let beat = 1 / 60;
  let every = 1;
  let last = -1;
  let rest = 0;

  let n = 0;
  let late = 0;
  let sum = 0;
  let good = 0;
  let age = 0;
  let tried = 0;

  let call = -1;
  let calls = 0;
  const raw = new Float32Array(48);

  // Phones at 120Hz pace at every 2nd beat (~60fps) to prevent thermal throttling.
  function fewest() {
    return cool && beat < 0.0095 ? 2 : 1;
  }

  function want() {
    return Math.max(every * beat, cool ? 0 : 1 / 60);
  }

  function applyRatio(ratio) {
    now = Math.round(Math.max(low, Math.min(top, ratio)) * 100) / 100;
    rest = 0.35;
    n = 0;
    late = 0;
    sum = 0;
    good = 0;
    return now;
  }

  return {
    get now() {
      return now;
    },
    get every() {
      return every;
    },
    get beat() {
      return beat;
    },

    // Learn baseline screen refresh from an empty page before heavy rendering begins.
    // A phone in 30Hz low-power mode reports ~0.033s here and is never penalized as "slow".
    idle(gaps) {
      const valid = gaps.filter((g) => g > 0.002).sort((a, b) => a - b);
      if (valid.length > 4) {
        beat = Math.min(0.034, valid[valid.length >> 1]);
      }
      every = fewest();
    },

    // Decide whether this rAF tick should render a frame, while continuously re-learning
    // dynamic refresh rates (e.g. phones switching 60Hz <-> 120Hz on touch).
    due(ms) {
      if (call >= 0 && ms > call) {
        raw[calls % 48] = (ms - call) / 1000;
        calls++;

        if (calls > 47 && calls % 24 === 0) {
          const sorted = raw.slice().sort();
          // Never infer a screen slower than 60Hz here (slowness may be our own render cost).
          const learned = Math.min(sorted[7], Math.max(beat, 1 / 60));
          if (learned > 0.004 && Math.abs(learned / beat - 1) > 0.2) {
            const wasThrottled = every > fewest();
            const targetGap = every * beat;
            beat = learned;
            every = wasThrottled
              ? Math.max(fewest(), Math.round(targetGap / learned))
              : fewest();
            n = 0;
            late = 0;
            sum = 0;
          }
        }
      }
      call = ms;

      if (last >= 0 && ms > last && (ms - last) / 1000 < (every - 0.5) * beat) {
        return false;
      }
      last = ms;
      return true;
    },

    // Record seconds elapsed since the last rendered picture.
    // Returns a new pixel ratio when sharpness changes, or 0 when unchanged.
    tick(gap) {
      if (gap < 0 || gap > 1) return 0;

      age += gap;
      if (rest > 0) {
        rest -= gap;
        return 0;
      }

      n++;
      sum += gap;
      if (gap > want() * 1.4) late++;

      if (sum < 1 || n < 12) return 0;

      const badRatio = late / n;
      const meanGap = sum / n;
      const slowRatio = meanGap / want();
      n = 0;
      late = 0;
      sum = 0;

      if (badRatio > 0.12) {
        good = 0;
        if (tried) {
          // Stepping up caused late frames; cap top sharpness for the rest of the session.
          top = now - step;
          tried = 0;
        }
        if (now > low + 0.01) {
          const drop = step * (slowRatio > 1.7 ? 2 : 1);
          return applyRatio(now - drop);
        }
        if (every < 3 && every * beat < 0.034) {
          // Dropping to half/third frame cadence frees headroom for sharper pixels.
          every++;
          top = full;
          return applyRatio(now);
        }
        return 0;
      }

      good++;
      if (tried && good > 3) tried = 0;

      const stableWindows = age < 40 ? 4 : 20;
      if (now < top - 0.01 && good >= stableWindows) {
        tried = 1;
        return applyRatio(now + step);
      }
      return 0;
    },
  };
}
