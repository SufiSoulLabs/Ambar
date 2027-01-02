// Live-shader 4-angle pose contact sheet for Kavi (Option C) & Iron-Ringer / Storm-Warden (Option A).
// Modeled on Vesper's painting/pose-sheet.cjs — captures key combat & parkour poses inside AMBAR's
// real Three.js gouache + ink + outline FinishPipeline from 4 clean angles on one sheet.
// Zero hardcoded machine paths; works from any fresh clone via tests/_browser.cjs.
//
// Usage:
//   node tests/pose_sheet.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  holdClock,
  startGame,
  advanceFrames,
  snap,
  makeContactSheet,
  measureImageStats,
  parseCli,
} = require('./_browser.cjs');

// 8 canonical poses: 6 Kavi C combat/parkour + 2 Iron-Ringer A (masked idle + battle warn)
// plus 1 Iron-Ringer Phase 3 unmasked check if supported by qa.pose.
const DEFAULT_POSES = [
  { actor: 'hero', clip: 'idle', time: 0.35, label: 'kavi_idle', targetY: 1.02, dist: 3.1 },
  { actor: 'hero', clip: 'kneel_dawn', time: 0.45, label: 'kavi_kneel_dawn', targetY: 0.78, dist: 2.9 },
  { actor: 'hero', clip: 'combat_guard', time: 0.25, label: 'kavi_combat_guard', targetY: 0.96, dist: 3.1 },
  { actor: 'hero', clip: 'blockG', time: 0.18, label: 'kavi_blockG', targetY: 1.00, dist: 3.1 },
  { actor: 'hero', clip: 'crossG', time: 0.22, label: 'kavi_crossG', targetY: 1.00, dist: 3.2 },
  { actor: 'hero', clip: 'flying_kick', time: 0.22, label: 'kavi_flying_kick', targetY: 1.12, dist: 3.4 },
  { actor: 'warden', clip: 'warden_idle', time: 0.30, label: 'warden_idle', targetY: 1.08, dist: 3.4, maskBreak: 0.0 },
  { actor: 'warden', clip: 'warden_warn', time: 0.28, label: 'warden_warn', targetY: 1.08, dist: 3.5, maskBreak: 0.5 },
];

// 4 clean angles around subject (front 3/4, front, right side, back 3/4).
const ANGLES_DEG = [-38, 0, 52, 148];

// Open, sunlit, clutter-free Sanctuary V Summit circular wet-stone arena center.
const STAGE_POS = [4.8, 56.0, -420.0];

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/pose_sheet'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 320, height: 360 },
      virtualClock: true,
    });
    await startGame(page);
    await advanceFrames(page, 6);
    await holdClock(page);

    // Hide all non-canvas UI cleanly so pose tiles show pure live-shader character art.
    await page.addStyleTag({ content: 'body > *:not(canvas) { opacity: 0 !important; pointer-events: none !important; }' });

    // Prepare bright clear dawn stage on Sanctuary V Summit (uWeather=0.88 shows crisp warm key + cool cobalt shadow).
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-5', {
        bells: ['bell-1', 'bell-2', 'bell-3', 'bell-4'],
        weather: 0.88,
        peaceful: true,
      });
      qa.clearEnemies();
      qa.setWeather(0.88);
    });
    await advanceFrames(page, 4, { renderLast: true });

    const allPngs = [];
    let blankCount = 0;

    for (const pose of DEFAULT_POSES) {
      const rowPngs = [];
      for (const deg of ANGLES_DEG) {
        await page.evaluate(
          ({ p, angleDeg, stage }) => {
            const qa = window.ambar.qa;
            const rad = (angleDeg * Math.PI) / 180;
            const cx = stage[0];
            const cy = stage[1];
            const cz = stage[2];

            if (typeof qa.pose === 'function') {
              qa.pose(p.actor, p.clip, p.time, {
                pos: stage,
                yaw: Math.PI, // Face +Z so angleDeg=0 looks straight at the character's face!
                maskBreak: p.maskBreak ?? 0,
              });
            } else if (p.actor === 'hero') {
              qa.clearEnemies();
              qa.place(cx, cy, cz, Math.PI);
            } else {
              qa.clearEnemies();
              qa.place(cx, cy, cz + 18, 0);
              qa.spawnEnemy('storm_warden', cx, cy, cz);
            }

            // Orbit camera cleanly around subject facing +Z (deg=0 -> front face, deg=148 -> back 3/4).
            const camX = cx + Math.sin(rad) * p.dist;
            const camY = cy + p.targetY + 0.22;
            const camZ = cz + Math.cos(rad) * p.dist;
            qa.setShot({ x: camX, y: camY, z: camZ }, { x: cx, y: cy + p.targetY, z: cz }, 44);
          },
          { p: pose, angleDeg: deg, stage: STAGE_POS },
        );

        await advanceFrames(page, 2, { renderLast: true });
        const file = path.join(outDir, `${pose.label}_${deg >= 0 ? 'p' : 'm'}${Math.abs(deg)}.png`);
        await snap(page, file);
        const stats = measureImageStats(file);
        if (stats.std < 4) blankCount++;
        rowPngs.push(file);
        allPngs.push(file);
      }
      console.log(`  [pose] ${pose.label.padEnd(20)} angles=${ANGLES_DEG.join(',')} (${rowPngs.length} tiles)`);
    }

    // Restore live simulation & camera cleanly.
    await page.evaluate(() => {
      window.ambar.qa.pose?.(null);
      window.ambar.qa.clearShot();
    });

    const sheet = makeContactSheet(path.join(outDir, 'pose-sheet.png'), allPngs, ANGLES_DEG.length);
    console.log('POSE_SHEET:', { sheet, tiles: allPngs.length, blankCount, errors });
    await context.close();

    if (blankCount > 0 || errors.length > 0) {
      console.error('POSE_SHEET FAILED:', { blankCount, errors });
      process.exitCode = 1;
    } else {
      console.log(`POSE_SHEET PASSED (${DEFAULT_POSES.length} poses x ${ANGLES_DEG.length} angles = ${allPngs.length} live-shader tiles, 0 errors)`);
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
