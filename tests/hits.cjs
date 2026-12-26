// Frame-by-frame combat contact strips for AMBAR:
// 1) 3-hit martial chain
// 2) Timed forearm deflect + Kurosawa woodblock uSnap
// 3) Vault-to-flying-kick frontal guard break (Bronze-Warden)
// 4) Synchronized 2-person throw into carved teak Jali Screen shatter
// 5) 2-person throw into sandstone impact pillar slam
// 6) 2-person throw over balustrade into flooded water basin (ring-out plume)
//
// Usage: node tests/hits.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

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

async function captureStrip(page, outDir, name, frames, stepPerShot = 4) {
  const pngs = [];
  for (let i = 0; i < frames; i++) {
    const file = path.join(outDir, `${name}_${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: file, timeout: 90000 });
    pngs.push(file);
    await advanceFrames(page, stepPerShot);
  }
  const sheet = makeContactSheet(path.join(outDir, `strip-${name}.png`), pngs, 6);
  return { pngs, sheet };
}

async function tapKey(page, code, holdFrames = 2, renderLast = false) {
  await page.evaluate((c) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c, bubbles: true }));
  }, code);
  await advanceFrames(page, holdFrames, { renderLast });
  await page.evaluate((c) => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c, bubbles: true }));
  }, code);
}

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/hits'));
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

    const summary = {};

    // 1. 3-hit martial chain on Ash-Runner (Sanctuary I court)
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-1', { weather: 0.0 });
      qa.clearEnemies();
      qa.place(0, 4.0, -24.0, 0);
      qa.spawnEnemy('ash_runner', 0, 4.0, -26.0);
      qa.setShot({ x: 4.5, y: 5.6, z: -25.0 }, { x: 0, y: 5.0, z: -25.2 }, 50);
    });
    await advanceFrames(page, 4);
    const chainPngs = [];
    for (let hit = 0; hit < 3; hit++) {
      await tapKey(page, 'KeyJ', 2, true);
      for (let k = 0; k < 4; k++) {
        const f = path.join(outDir, `chain_${hit}_${k}.png`);
        await page.screenshot({ path: f, timeout: 90000 });
        chainPngs.push(f);
        await advanceFrames(page, 3);
      }
    }
    summary.chain = {
      sheet: makeContactSheet(path.join(outDir, 'strip-chain.png'), chainPngs, 6),
      strikes: await page.evaluate(() => window.ambar.now.counters.strikes),
    };

    // 2. Timed forearm deflect + live Kurosawa woodblock uSnap (ZERO qa.triggerSnap fallback!)
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-1', { weather: 0.25 });
      qa.clearEnemies();
      qa.place(0, 4.0, -24.0, 0);
      qa.spawnEnemy('ash_runner', 0, 4.0, -25.9);
      qa.setShot({ x: 3.8, y: 5.4, z: -24.9 }, { x: 0, y: 5.0, z: -24.9 }, 48);
    });
    // Run wait + KeyK tap in-page so CDP IPC latency can never expire the 250ms input buffer!
    const deflectProbe = await page.evaluate(async () => {
      window.__skipGlDraw = true;
      const sendKey = (code, down) =>
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
        );
      let sawAttack = false;
      let tapped = false;
      let frames = 0;

      for (let i = 0; i < 600; i++) {
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = window.ambar.now;
        if (now.counters.deflects >= 1) break;

        // Track whichever active Ash-Runner is closing in to strike.
        const attacker = now.enemies.find((e) => e.state === 'strike' || e.telegraphHeat >= 0.9);
        if (attacker && !tapped) {
          sawAttack = true;
          // Frame side-angle camera cleanly on the actual clashing pair!
          const mx = (now.hero.x + attacker.x) * 0.5;
          const mz = (now.hero.z + attacker.z) * 0.5;
          window.ambar.qa.setShot({ x: mx + 3.6, y: now.hero.y + 1.45, z: mz + 0.6 }, { x: mx, y: now.hero.y + 1.0, z: mz }, 48);
          sendKey('KeyK', true);
          window.__step(2);
          sendKey('KeyK', false);
          tapped = true;
          frames += 2;
          continue;
        }
        // If deflect window expired before enemy hit (e.g. off-screen wideMiss), reset for next attack.
        if (tapped && now.hero.deflectWindow <= 0 && !attacker) {
          tapped = false;
        }
        window.__step(1);
        frames++;
      }

      window.__skipGlDraw = false;
      window.__step(1);
      return {
        sawAttack,
        tapped,
        frames,
        deflects: window.ambar.now.counters.deflects,
        snap: Number(window.ambar.now.snap.toFixed(2)),
      };
    });
    const deflectRes = await captureStrip(page, outDir, 'deflect', 6, 2);
    summary.deflect = {
      sheet: deflectRes.sheet,
      ...deflectProbe,
    };

    // 3. Vault-to-flying-kick frontal guard break (Bronze-Warden in Sanctuary II)
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-2', { weather: 0.25 });
      qa.clearEnemies();
      qa.place(0, 12.0, -104.0, 0);
      qa.spawnEnemy('bronze_warden', 0, 12.0, -110.5);
      qa.setShot({ x: 5.8, y: 14.0, z: -108.0 }, { x: 0, y: 13.0, z: -108.5 }, 52);
    });
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
    });
    await advanceFrames(page, 18, { renderLast: false });
    await tapKey(page, 'Space', 3, false);
    await advanceFrames(page, 8, { renderLast: false });
    await tapKey(page, 'KeyJ', 2, true);
    const vkRes = await captureStrip(page, outDir, 'vault-kick', 6, 3);
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
    });
    summary.vaultKick = { sheet: vkRes.sheet };

    // 4. 2-person throw into carved teak Jali Screen shatter (Sanctuary II, screen at (+6, 12, -110))
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-2', { weather: 0.5 });
      qa.clearEnemies();
      qa.place(3.0, 12.0, -110.0, -Math.PI / 2);
      qa.spawnEnemy('ash_runner', 4.4, 12.0, -110.0);
      qa.setShot({ x: 4.5, y: 14.2, z: -103.0 }, { x: 5.2, y: 13.2, z: -110.0 }, 54);
    });
    await tapKey(page, 'KeyJ', 2, false);
    await advanceFrames(page, 8, { renderLast: false });
    await tapKey(page, 'KeyE', 2, true);
    const jaliRes = await captureStrip(page, outDir, 'jali-throw', 12, 4);
    summary.jaliThrow = { sheet: jaliRes.sheet };

    // 5. 2-person throw into sandstone impact pillar (Sanctuary I pillar at (+8, 4, -18))
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-1', { weather: 0.25 });
      qa.clearEnemies();
      qa.place(4.2, 4.0, -18.0, -Math.PI / 2);
      qa.spawnEnemy('ash_runner', 5.6, 4.0, -18.0);
      qa.setShot({ x: 6.0, y: 6.2, z: -11.5 }, { x: 6.8, y: 5.2, z: -18.0 }, 54);
    });
    await tapKey(page, 'KeyJ', 2, false);
    await advanceFrames(page, 8, { renderLast: false });
    await tapKey(page, 'KeyE', 2, true);
    const pillarRes = await captureStrip(page, outDir, 'pillar-throw', 12, 4);
    summary.pillarThrow = { sheet: pillarRes.sheet };

    // 6. 2-person throw over low balustrade into flooded water basin (Sanctuary I pool at X=+16, Z=-24)
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-1', { weather: 0.25 });
      qa.clearEnemies();
      qa.place(9.6, 4.0, -24.0, -Math.PI / 2);
      qa.spawnEnemy('ash_runner', 10.9, 4.0, -24.0);
      qa.setShot({ x: 12.5, y: 7.2, z: -15.5 }, { x: 13.5, y: 3.5, z: -24.0 }, 56);
    });
    await tapKey(page, 'KeyJ', 2, false);
    await advanceFrames(page, 8, { renderLast: false });
    await tapKey(page, 'KeyE', 2, true);
    // Step 5 frames per frame (60 frames = 1.0s) so the water-basin plume splashdown lands in-strip!
    const ringRes = await captureStrip(page, outDir, 'ringout-throw', 12, 5);
    // Allow up to 15 extra physics frames if plume splashdown is a hair past frame 60.
    for (let i = 0; i < 15; i++) {
      const envKOs = await page.evaluate(() => window.ambar.now.counters.envKOs);
      if (envKOs >= 1) break;
      await advanceFrames(page, 1, { renderLast: false });
    }
    summary.ringoutThrow = {
      sheet: ringRes.sheet,
      counters: await page.evaluate(() => window.ambar.now.counters),
    };

    await page.evaluate(() => window.ambar.qa.clearShot());
    console.log('HITS SUMMARY:', JSON.stringify(summary, null, 2));

    await context.close();
    if (errors.length > 0 || summary.deflect.deflects < 1 || summary.ringoutThrow.counters.envKOs < 1) {
      console.error('HITS FAILED:', {
        errors,
        deflects: summary.deflect.deflects,
        envKOs: summary.ringoutThrow.counters.envKOs,
      });
      process.exitCode = 1;
    } else {
      console.log(
        `HITS PASSED (6 combat strips captured, live deflects=${summary.deflect.deflects}, ringout envKOs=${summary.ringoutThrow.counters.envKOs}, 0 errors)`,
      );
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
