// Side-angle parkour motion-strip test suite for AMBAR:
// 1) Auto-vault styles 1-3 + palm-to-edge alignment (Opening Aqueduct parapets)
// 2) Wall-run + Space wall-backflip (Passage I -> II twin sandstone walls)
// 3) High-drop leap into dive-roll (Opening Aqueduct broken chasm lip)
// 4) Monsoon wind-glide through golden thermal (Sanctuary III Wind Viaduct)
//
// Usage: node tests/moves.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  holdClock,
  startGame,
  advanceFrames,
  makeContactSheet,
  parseCli,
} = require('./_browser.cjs');

async function setKey(page, code, down) {
  await page.evaluate(
    ([c, d]) => {
      window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c, key: c, bubbles: true }));
    },
    [code, down],
  );
}

async function captureFollowStrip(page, outDir, name, frames, stepPerShot, offset) {
  const pngs = [];
  for (let i = 0; i < frames; i++) {
    await page.evaluate((off) => {
      const h = window.ambar.now.hero;
      window.ambar.qa.setShot(
        { x: h.x + off[0], y: h.y + off[1], z: h.z + off[2] },
        { x: h.x, y: h.y + 1.0, z: h.z },
        52,
      );
    }, offset);
    await advanceFrames(page, 1, { renderLast: true });
    const file = path.join(outDir, `${name}_${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: file, timeout: 90000 });
    pngs.push(file);
    await advanceFrames(page, Math.max(1, stepPerShot - 1), { renderLast: false });
  }
  return makeContactSheet(path.join(outDir, `strip-${name}.png`), pngs, 6);
}

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/moves'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 640, height: 360 },
      virtualClock: true,
    });
    await startGame(page);
    await advanceFrames(page, 6);
    await holdClock(page);

    const results = {};

    // 1. Auto-vaults (3 successive approaches to Opening Aqueduct parapets at Z=+60 and Z=+38)
    const vaultStarts = [
      ['vault-1', 0, 24.0, 66.5],
      ['vault-2', 0, 24.0, 44.5],
      ['vault-3', 0, 24.0, 66.5],
    ];
    for (const [label, x, y, z] of vaultStarts) {
      await page.evaluate(([px, py, pz]) => {
        window.ambar.qa.gotoSanctuary('opening', { weather: 0.0 });
        window.ambar.qa.place(px, py, pz, 0);
      }, [x, y, z]);
      await setKey(page, 'KeyW', true);
      await advanceFrames(page, 18, { renderLast: false }); // accelerate above 6.5 m/s auto-vault threshold
      const sheet = await captureFollowStrip(page, outDir, label, 6, 4, [5.2, 1.8, 0.5]);
      await setKey(page, 'KeyW', false);
      results[label] = {
        sheet,
        vaults: await page.evaluate(() => window.ambar.now.counters.vaults),
      };
    }

    // 2. Wall-run + Wall-backflip in Passage I -> II (sandstone wall at X=-6.5, Z=-64..-78)
    await page.evaluate(() => {
      window.ambar.qa.gotoSanctuary('sanctuary-1', { weather: 0.25 });
      window.ambar.qa.clearEnemies();
      window.ambar.qa.place(-5.4, 5.2, -62.0, 0.2);
    });
    await setKey(page, 'KeyW', true);
    await setKey(page, 'KeyA', true);
    await advanceFrames(page, 22, { renderLast: false });
    const wallPngs = [];
    for (let i = 0; i < 12; i++) {
      if (i === 5) {
        await setKey(page, 'Space', true);
      } else if (i === 7) {
        await setKey(page, 'Space', false);
      }
      await page.evaluate(() => {
        const h = window.ambar.now.hero;
        window.ambar.qa.setShot(
          { x: h.x + 6.5, y: h.y + 1.8, z: h.z + 2.5 },
          { x: h.x, y: h.y + 1.0, z: h.z },
          54,
        );
      });
      await advanceFrames(page, 1, { renderLast: true });
      const f = path.join(outDir, `wallrun_${String(i).padStart(2, '0')}.png`);
      await page.screenshot({ path: f, timeout: 90000 });
      wallPngs.push(f);
      await advanceFrames(page, 4, { renderLast: false });
    }
    await setKey(page, 'KeyW', false);
    await setKey(page, 'KeyA', false);
    results.wallRun = {
      sheet: makeContactSheet(path.join(outDir, 'strip-wallrun.png'), wallPngs, 6),
      wallRuns: await page.evaluate(() => window.ambar.now.counters.wallRuns),
    };

    // 3. High-drop leap into dive-roll from Opening Aqueduct lip (Z=+16.5, Y=24 -> Z=+4, Y=16)
    await page.evaluate(() => {
      window.ambar.qa.gotoSanctuary('opening', { weather: 0.0 });
      window.ambar.qa.place(0, 24.0, 22.0, 0);
    });
    await setKey(page, 'KeyW', true);
    await advanceFrames(page, 18, { renderLast: false });
    await setKey(page, 'Space', true);
    await advanceFrames(page, 4, { renderLast: false });
    await setKey(page, 'Space', false);
    const diveSheet = await captureFollowStrip(page, outDir, 'dive-roll', 12, 6, [7.5, 2.2, 2.0]);
    await setKey(page, 'KeyW', false);
    results.diveRoll = {
      sheet: diveSheet,
      heroY: await page.evaluate(() => Number(window.ambar.now.hero.y.toFixed(2))),
    };

    // 4. Monsoon wind-glide through golden thermal in Sanctuary III Wind Viaduct (Z=-170 -> thermal Z=-179)
    await page.evaluate(() => {
      window.ambar.qa.gotoSanctuary('sanctuary-3', { weather: 0.5 });
      window.ambar.qa.clearEnemies();
      window.ambar.qa.place(0, 13.5, -164.0, 0);
    });
    await setKey(page, 'KeyW', true);
    await advanceFrames(page, 18, { renderLast: false });
    await setKey(page, 'Space', true); // jump + hold for wind-glide
    const glideSheet = await captureFollowStrip(page, outDir, 'wind-glide', 12, 6, [9.0, 2.6, 3.0]);
    await setKey(page, 'Space', false);
    await setKey(page, 'KeyW', false);
    results.windGlide = {
      sheet: glideSheet,
      glides: await page.evaluate(() => window.ambar.now.counters.glides),
      heroEnd: await page.evaluate(() => {
        const h = window.ambar.now.hero;
        return [Number(h.x.toFixed(1)), Number(h.y.toFixed(1)), Number(h.z.toFixed(1))];
      }),
    };

    await page.evaluate(() => window.ambar.qa.clearShot());
    console.log('MOVES SUMMARY:', JSON.stringify(results, null, 2));

    await context.close();
    if (errors.length > 0) {
      console.error('MOVES FAILED:', errors);
      process.exitCode = 1;
    } else {
      console.log('MOVES PASSED (vaults, wall-run/backflip, dive-roll, wind-glide, 0 errors)');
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
