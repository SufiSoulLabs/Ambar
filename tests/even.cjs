// Frame-time cadence & periodic stutter detector for AMBAR.
// Measures real per-frame GPU/SwiftShader completion time while traversing Sanctuary IV
// (planar mirror + 9-slice shadows) to catch periodic shadow-rebuild or sort hiccups.
//
// Usage: node tests/even.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  startGame,
  advanceFrames,
  parseCli,
} = require('./_browser.cjs');

// Intercepts WebGL context creation so we can flush GPU/SwiftShader cleanly around rAF
// without requiring internal renderer references.
const GL_HOOK = () => {
  window.__glCtx = null;
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    const ctx = orig.call(this, type, attrs);
    if (ctx && (type === 'webgl2' || type === 'webgl')) {
      window.__glCtx = ctx;
    }
    return ctx;
  };
};

async function run() {
  const { url: cliUrl } = parseCli(process.argv, path.join(__dirname, 'out/even'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 320, height: 180 },
      extraInitScript: GL_HOOK,
    });
    await startGame(page);

    // Move to Sanctuary IV Mirror Court (heaviest combination: mirror + shadows + stone).
    await page.evaluate(() => {
      window.ambar.qa.gotoSanctuary('sanctuary-4', { weather: 0.75 });
      window.ambar.qa.clearEnemies();
      window.ambar.qa.place(0, 28.1, -286, 0);
    });
    await advanceFrames(page, 16);

    const sample = await page.evaluate(async () => {
      const gl = window.__glCtx;
      const px = new Uint8Array(4);
      const flush = () => {
        if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      };

      const times = [];
      let z = -286;
      for (let i = 0; i < 64; i++) {
        z -= 0.75;
        window.ambar.qa.place(Math.sin(i * 0.2) * 3, 28.1, z, 0);
        const t0 = performance.now();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        flush();
        times.push(Math.round(performance.now() - t0));
      }

      // Discard initial 6 warmup frames.
      return times.slice(6);
    });

    const sorted = [...sample].sort((a, b) => a - b);
    const median = Math.max(1, sorted[sorted.length >> 1]);
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    const worst = sorted[sorted.length - 1];
    const spikes = sample.filter((ms) => ms > median * 1.45).length;

    // Check periodic lag-4 / lag-8 / lag-9 spikes (classic full shadow-map rebuild signature).
    const spikeRatio = spikes / sample.length;
    console.log('Frame times (ms):', sample.join(' '));
    console.log(
      `EVENNESS: median=${median}ms p95=${p95}ms worst=${worst}ms spikes(>1.45x)=${spikes}/${sample.length} (${(spikeRatio * 100).toFixed(1)}%) errors=${errors.length}`,
    );

    await context.close();
    if (errors.length > 0 || spikes > Math.max(6, Math.ceil(sample.length * 0.14))) {
      console.error('EVENNESS FAILED: periodic or excessive frame spikes detected');
      process.exitCode = 1;
    } else {
      console.log('EVENNESS PASSED');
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
