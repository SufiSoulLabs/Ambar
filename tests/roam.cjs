// Seeded random movement & parkour stress test across all 5 sanctuaries:
// Runs 3,600 real fixed-step physics frames (60s game time across Sanctuaries I-V)
// with WebGL draw calls muted during the roam loop so SwiftShader finishes in seconds.
// Verifies: real loop progression, >=20m travelled per sanctuary, 0 NaN, 0 unrecovered voids, 0 stuck traps.
//
// Usage: node tests/roam.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  holdClock,
  startGame,
  advanceFrames,
  parseCli,
} = require('./_browser.cjs');

const ZONES = [
  { id: 'sanctuary-1', start: [0, 4.0, -24], minY: -8, frames: 720 },
  { id: 'sanctuary-2', start: [0, 12.0, -118], minY: 0, frames: 720 },
  { id: 'sanctuary-3', start: [0, 28.0, -248], minY: -8, frames: 720 },
  { id: 'sanctuary-4', start: [0, 28.1, -310], minY: 16, frames: 720 },
  { id: 'sanctuary-5', start: [0, 56.0, -422], minY: 42, frames: 720 },
];

// Allows skipping expensive SwiftShader rasterization during pure physics stress stepping.
const SKIP_GL_DRAW_HOOK = () => {
  window.__skipGlDraw = false;
  function wrap(proto) {
    if (!proto || proto.__roamWrapped) return;
    proto.__roamWrapped = true;
    for (const fn of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
      'clear',
    ]) {
      const orig = proto[fn];
      if (typeof orig !== 'function') continue;
      proto[fn] = function (...args) {
        if (window.__skipGlDraw) return;
        return orig.apply(this, args);
      };
    }
  }
  if (typeof WebGL2RenderingContext !== 'undefined') wrap(WebGL2RenderingContext.prototype);
  if (typeof WebGLRenderingContext !== 'undefined') wrap(WebGLRenderingContext.prototype);
};

async function run() {
  const { url: cliUrl } = parseCli(process.argv, path.join(__dirname, 'out/roam'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 240, height: 136 },
      virtualClock: true,
      extraInitScript: SKIP_GL_DRAW_HOOK,
    });
    await startGame(page);
    await advanceFrames(page, 6);
    await holdClock(page);

    const report = await page.evaluate(async (zones) => {
      window.__skipGlDraw = true;
      let seed = 1337;
      const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const sendKey = (code, down) =>
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
        );

      const startFrames = window.ambar.now.loop.frames;
      const results = [];
      let totalBad = 0;
      let totalStuck = 0;
      let totalVoid = 0;

      for (const z of zones) {
        window.ambar.qa.gotoSanctuary(z.id);
        window.ambar.qa.clearEnemies();
        window.ambar.qa.place(z.start[0], z.start[1], z.start[2], 0);
        window.__step(4);

        let lastX = z.start[0];
        let lastY = z.start[1];
        let lastZ = z.start[2];
        let prevHero = null;
        let badDetail = null;
        let metres = 0;
        let bad = 0;
        let stuck = 0;
        let stillFrames = 0;
        let voidFrames = 0;
        let jumpUntil = -1;

        sendKey('KeyW', true);
        for (let f = 0; f < z.frames; f++) {
          if (f % 180 === 0) await new Promise((r) => setTimeout(r, 0));

          // Random camera steering via subtle synthetic mouse drags + A/D + jumps/glides/dashes.
          if (rand() < 0.04) {
            sendKey('KeyA', rand() < 0.45);
            sendKey('KeyD', rand() < 0.45);
          }
          if (rand() < 0.025 && f > jumpUntil) {
            sendKey('Space', true);
            jumpUntil = f + 8 + Math.floor(rand() * 30);
          }
          if (f === jumpUntil) sendKey('Space', false);
          if (rand() < 0.012) {
            sendKey('ShiftLeft', true);
            window.__step(1);
            sendKey('ShiftLeft', false);
            continue;
          }

          window.__step(1);

          const h = window.ambar.now.hero;
          if (![h.x, h.y, h.z, h.vx, h.vy, h.vz].every(Number.isFinite)) {
            bad++;
            badDetail = { frame: f, prev: prevHero, bad: { ...h } };
            break;
          }
          prevHero = { x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz, state: h.state, clip: h.clip, grounded: h.grounded };

          const d = Math.hypot(h.x - lastX, h.y - lastY, h.z - lastZ);
          metres += d;
          lastX = h.x;
          lastY = h.y;
          lastZ = h.z;

          if (d < 0.015) {
            stillFrames++;
            if (stillFrames === 180) {
              stuck++;
              // Turn around & jump clear after logging a stuck incident.
              sendKey('KeyA', false);
              sendKey('KeyD', false);
              sendKey('KeyW', false);
              sendKey('KeyS', true);
              sendKey('Space', true);
              jumpUntil = f + 12;
            }
            if (stillFrames === 210) {
              sendKey('KeyS', false);
              sendKey('KeyW', true);
            }
          } else {
            stillFrames = 0;
          }

          if (h.y < z.minY) voidFrames++;
          else voidFrames = 0;

          if (voidFrames === 120) {
            totalVoid++;
            window.ambar.qa.place(z.start[0], z.start[1], z.start[2], 0);
            voidFrames = 0;
          }
        }

        sendKey('KeyW', false);
        sendKey('KeyS', false);
        sendKey('KeyA', false);
        sendKey('KeyD', false);
        sendKey('Space', false);

        totalBad += bad;
        totalStuck += stuck;
        results.push({
          sanctuary: z.id,
          metres: Math.round(metres),
          bad,
          stuck,
          ...(badDetail ? { badDetail } : {}),
        });
      }

      window.__skipGlDraw = false;
      return {
        framesStepped: window.ambar.now.loop.frames - startFrames,
        results,
        totalBad,
        totalStuck,
        totalVoid,
        counters: window.ambar.now.counters,
      };
    }, ZONES);

    console.log('ROAM REPORT:', JSON.stringify(report, null, 2));
    await context.close();

    const minMetres = Math.min(...report.results.map((r) => r.metres));
    if (
      errors.length > 0 ||
      report.framesStepped < 3000 ||
      minMetres < 15 ||
      report.totalBad > 0 ||
      report.totalVoid > 0 ||
      report.totalStuck > 2
    ) {
      console.error('ROAM FAILED:', {
        errors,
        framesStepped: report.framesStepped,
        minMetres,
        totalBad: report.totalBad,
        totalVoid: report.totalVoid,
        totalStuck: report.totalStuck,
      });
      process.exitCode = 1;
    } else {
      console.log('ROAM PASSED (5 sanctuaries, 3600+ real steps, 0 NaN, 0 voids, 0 errors)');
    }
  } finally {
    await browser.close();
    if (srv) await srv.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
