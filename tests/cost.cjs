// Draw-call & triangle-budget profiler across all 6 canonical AMBAR viewpoints.
// Instruments WebGL2 draw calls directly at the context boundary so counts reflect
// true total draw calls and triangles rendered per frame (main + shadow + mirror + post).
//
// Usage: node tests/cost.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  startGame,
  advanceFrames,
  parseCli,
} = require('./_browser.cjs');

const DRAW_BUDGET = 145; // <120 target masonry + hero/enemies/mirror/shadow/post overhead
const TRI_BUDGET = 320000;

const SPOTS = [
  { id: 'opening', sanctuary: 'opening', pos: [0, 24.0, 72], weather: 0.0 },
  { id: 'sanctuary-1', sanctuary: 'sanctuary-1', pos: [0, 4.0, -24], weather: 0.0 },
  { id: 'sanctuary-2', sanctuary: 'sanctuary-2', pos: [0, 12.0, -118], weather: 0.25 },
  { id: 'sanctuary-3', sanctuary: 'sanctuary-3', pos: [0, 19.0, -196], weather: 0.5 },
  { id: 'sanctuary-4', sanctuary: 'sanctuary-4', pos: [0, 28.1, -310], weather: 0.75 },
  { id: 'sanctuary-5', sanctuary: 'sanctuary-5', pos: [0, 56.0, -422], weather: 1.0 },
];

const GL_COUNTER_HOOK = () => {
  const stats = { calls: 0, tris: 0, fboCalls: 0, mainCalls: 0, boundFbo: null };
  window.__glStats = stats;
  window.__resetGlStats = () => {
    stats.calls = 0;
    stats.tris = 0;
    stats.fboCalls = 0;
    stats.mainCalls = 0;
  };

  function triCount(mode, count, instances = 1) {
    // TRIANGLES = 4, TRIANGLE_STRIP = 5, TRIANGLE_FAN = 6
    if (mode === 4) return Math.floor(count / 3) * instances;
    if (mode === 5 || mode === 6) return Math.max(0, count - 2) * instances;
    return 0;
  }

  function wrapProto(proto) {
    if (!proto || proto.__ambarWrapped) return;
    proto.__ambarWrapped = true;

    const origBind = proto.bindFramebuffer;
    proto.bindFramebuffer = function (target, fb) {
      stats.boundFbo = fb;
      return origBind.call(this, target, fb);
    };

    const origDrawEl = proto.drawElements;
    proto.drawElements = function (mode, count, type, offset) {
      stats.calls++;
      if (stats.boundFbo) stats.fboCalls++;
      else stats.mainCalls++;
      stats.tris += triCount(mode, count, 1);
      return origDrawEl.call(this, mode, count, type, offset);
    };

    const origDrawArr = proto.drawArrays;
    proto.drawArrays = function (mode, first, count) {
      stats.calls++;
      if (stats.boundFbo) stats.fboCalls++;
      else stats.mainCalls++;
      stats.tris += triCount(mode, count, 1);
      return origDrawArr.call(this, mode, first, count);
    };

    if (proto.drawElementsInstanced) {
      const origInstEl = proto.drawElementsInstanced;
      proto.drawElementsInstanced = function (mode, count, type, offset, instances) {
        stats.calls++;
        if (stats.boundFbo) stats.fboCalls++;
        else stats.mainCalls++;
        stats.tris += triCount(mode, count, instances);
        return origInstEl.call(this, mode, count, type, offset, instances);
      };
    }

    if (proto.drawArraysInstanced) {
      const origInstArr = proto.drawArraysInstanced;
      proto.drawArraysInstanced = function (mode, first, count, instances) {
        stats.calls++;
        if (stats.boundFbo) stats.fboCalls++;
        else stats.mainCalls++;
        stats.tris += triCount(mode, count, instances);
        return origInstArr.call(this, mode, first, count, instances);
      };
    }
  }

  if (typeof WebGL2RenderingContext !== 'undefined') wrapProto(WebGL2RenderingContext.prototype);
  if (typeof WebGLRenderingContext !== 'undefined') wrapProto(WebGLRenderingContext.prototype);
};

async function run() {
  const { url: cliUrl } = parseCli(process.argv, path.join(__dirname, 'out/cost'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 960, height: 540 },
      extraInitScript: GL_COUNTER_HOOK,
    });
    await startGame(page);
    await advanceFrames(page, 10);

    let maxCalls = 0;
    let maxTris = 0;
    const rows = [];

    for (const spot of SPOTS) {
      await page.evaluate((s) => {
        window.ambar.qa.gotoSanctuary(s.sanctuary, { weather: s.weather });
        window.ambar.qa.place(s.pos[0], s.pos[1], s.pos[2], 0);
        window.ambar.qa.setWeather(s.weather);
      }, spot);
      await advanceFrames(page, 6);

      // Measure across 3 consecutive rendered frames and average.
      const res = await page.evaluate(async () => {
        let sumCalls = 0;
        let sumTris = 0;
        let sumFbo = 0;
        let sumMain = 0;
        for (let i = 0; i < 3; i++) {
          window.__resetGlStats();
          await new Promise((r) => requestAnimationFrame(r));
          sumCalls += window.__glStats.calls;
          sumTris += window.__glStats.tris;
          sumFbo += window.__glStats.fboCalls;
          sumMain += window.__glStats.mainCalls;
        }
        return {
          calls: Math.round(sumCalls / 3),
          mainCalls: Math.round(sumMain / 3),
          fboCalls: Math.round(sumFbo / 3),
          tris: Math.round(sumTris / 3),
        };
      });

      maxCalls = Math.max(maxCalls, res.calls);
      maxTris = Math.max(maxTris, res.tris);
      rows.push({ spot: spot.id, ...res });
      console.log(
        `  ${spot.id.padEnd(13)} calls=${String(res.calls).padStart(4)} (main=${res.mainCalls}, fbo=${res.fboCalls}) | tris=${res.tris.toLocaleString()}`,
      );
    }

    await context.close();

    const overBudget = maxCalls > DRAW_BUDGET || maxTris > TRI_BUDGET;
    console.log(
      `COST SUMMARY: maxCalls=${maxCalls}/${DRAW_BUDGET}, maxTris=${maxTris.toLocaleString()}/${TRI_BUDGET.toLocaleString()}, errors=${errors.length}`,
    );

    if (errors.length > 0 || overBudget || maxCalls === 0) {
      console.error('COST FAILED');
      process.exitCode = 1;
    } else {
      console.log('COST PASSED');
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
