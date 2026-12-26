// Visual critic tour for AMBAR:
// Captures 6 canonical gameplay views (Opening Aqueduct + Sanctuaries I-V)
// plus all 5 uWeather lighting states (0.00, 0.25, 0.50, 0.75, 1.00), then runs
// value.py (colour + greyscale + 160px thumbnail) and sheet.py contact grids.
//
// Usage: node tests/tour.js [OUT_DIR] [--url http://127.0.0.1:PORT/]

const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  startGame,
  advanceFrames,
  makeContactSheet,
  makeValueSheet,
  measureImageStats,
  parseCli,
} = require('./_browser.cjs');

// Exact coordinates aligned with docs/DESIGN_BIBLE.md Section 2.
const CANONICAL_VIEWS = [
  {
    id: '01-opening-aqueduct',
    sanctuary: 'opening',
    weather: 0.0,
    hero: [0, 24.0, 74, 0],
    shot: [4.2, 26.8, 82.0],
    target: [0, 24.8, 52.0],
    fov: 58,
  },
  {
    id: '02-sanctuary1-steps',
    sanctuary: 'sanctuary-1',
    weather: 0.0,
    hero: [0, 4.0, -24, 0],
    shot: [9.5, 11.5, -10.0],
    target: [0, 5.2, -34.0],
    fov: 56,
  },
  {
    id: '03-sanctuary2-jali-hall',
    sanctuary: 'sanctuary-2',
    weather: 0.25,
    hero: [0, 12.0, -118, 0],
    shot: [2.8, 15.4, -106.5],
    target: [0, 13.4, -130.0],
    fov: 56,
  },
  {
    id: '04-sanctuary3-wind-viaduct',
    sanctuary: 'sanctuary-3',
    weather: 0.5,
    hero: [0, 19.0, -196, 0],
    shot: [7.2, 23.2, -186.5],
    target: [-0.5, 20.5, -218.0],
    fov: 58,
  },
  {
    id: '05-sanctuary4-mirror-court',
    sanctuary: 'sanctuary-4',
    weather: 0.75,
    hero: [0, 28.1, -310, 0],
    shot: [3.6, 30.8, -300.5],
    target: [0, 29.2, -330.0],
    fov: 56,
  },
  {
    id: '06-sanctuary5-great-bell',
    sanctuary: 'sanctuary-5',
    weather: 1.0,
    hero: [0, 56.0, -422, 0],
    shot: [10.5, 60.2, -408.0],
    target: [0, 59.0, -438.0],
    fov: 56,
  },
];

// Dedicated occlusion test explicitly parking the lens behind Sanctuary IV's foreground
// colonnade/jali frame to verify look.js aside() Bayer dissolve around Kavi.
const OCCLUSION_CHECK = {
  id: '07-occlusion-check',
  sanctuary: 'sanctuary-4',
  weather: 0.5,
  hero: [0, 28.1, -310, 0],
  shot: [11.6, 30.2, -301.8],
  target: [0, 29.1, -310.0],
  fov: 54,
};

const WEATHER_STATES = [0.0, 0.25, 0.5, 0.75, 1.0];

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/tour'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 960, height: 540 },
    });
    await startGame(page);
    await advanceFrames(page, 6);

    const viewPngs = [];
    let blankCount = 0;

    for (const view of CANONICAL_VIEWS) {
      await page.evaluate((v) => {
        const qa = window.ambar.qa;
        qa.gotoSanctuary(v.sanctuary, { weather: v.weather });
        qa.clearEnemies();
        qa.place(v.hero[0], v.hero[1], v.hero[2], v.hero[3]);
        qa.setWeather(v.weather);
        qa.setShot(
          { x: v.shot[0], y: v.shot[1], z: v.shot[2] },
          { x: v.target[0], y: v.target[1], z: v.target[2] },
          v.fov,
        );
      }, view);
      await advanceFrames(page, 8);

      const file = path.join(outDir, `${view.id}.png`);
      await page.screenshot({ path: file, timeout: 90000 });
      const stats = measureImageStats(file);
      if (stats.std < 4) blankCount++;
      viewPngs.push(file);
      console.log(
        `  [view] ${view.id.padEnd(28)} mean=${stats.mean.toFixed(1)} std=${stats.std.toFixed(1)}`,
      );
    }

    // Dedicated occlusion check shot (07-occlusion-check.png) testing aside() pillar dissolve.
    await page.evaluate((v) => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary(v.sanctuary, { weather: v.weather });
      qa.clearEnemies();
      qa.place(v.hero[0], v.hero[1], v.hero[2], v.hero[3]);
      qa.setWeather(v.weather);
      qa.setShot(
        { x: v.shot[0], y: v.shot[1], z: v.shot[2] },
        { x: v.target[0], y: v.target[1], z: v.target[2] },
        v.fov,
      );
    }, OCCLUSION_CHECK);
    await advanceFrames(page, 8);
    const occlusionPng = path.join(outDir, `${OCCLUSION_CHECK.id}.png`);
    await page.screenshot({ path: occlusionPng, timeout: 90000 });
    const occStats = measureImageStats(occlusionPng);
    if (occStats.std < 4) blankCount++;
    console.log(
      `  [view] ${OCCLUSION_CHECK.id.padEnd(28)} mean=${occStats.mean.toFixed(1)} std=${occStats.std.toFixed(1)}`,
    );

    // All 5 uWeather states from the unobstructed central Sanctuary IV Mirror Court vantage.
    const weatherPngs = [];
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-4', { weather: 0 });
      qa.clearEnemies();
      qa.place(0, 28.1, -310, 0);
      qa.setShot({ x: 3.6, y: 30.8, z: -300.5 }, { x: 0, y: 29.2, z: -330.0 }, 56);
    });

    for (const u of WEATHER_STATES) {
      await page.evaluate((val) => window.ambar.qa.setWeather(val), u);
      await advanceFrames(page, 8);
      const tag = `weather-${Math.round(u * 100).toString().padStart(3, '0')}`;
      const file = path.join(outDir, `${tag}.png`);
      await page.screenshot({ path: file, timeout: 90000 });
      const stats = measureImageStats(file);
      if (stats.std < 4) blankCount++;
      weatherPngs.push(file);
      console.log(`  [weather] u=${u.toFixed(2)}  mean=${stats.mean.toFixed(1)} std=${stats.std.toFixed(1)}`);
    }

    await page.evaluate(() => window.ambar.qa.clearShot());

    // Build critic comparison sheets (full colour, greyscale, 160px thumbnail).
    const tourSheet = makeContactSheet(path.join(outDir, 'tour-sheet.png'), viewPngs, 3);
    const tourValue = makeValueSheet(path.join(outDir, 'tour-value.png'), viewPngs);
    const weatherSheet = makeContactSheet(path.join(outDir, 'weather-sheet.png'), weatherPngs, 5);
    const weatherValue = makeValueSheet(path.join(outDir, 'weather-value.png'), weatherPngs);

    console.log('Generated sheets:', { tourSheet, tourValue, weatherSheet, weatherValue, occlusionPng });
    await context.close();

    if (blankCount > 0 || errors.length > 0) {
      console.error('TOUR FAILED:', { blankCount, errors });
      process.exitCode = 1;
    } else {
      console.log('TOUR PASSED (6 unobstructed views + 07-occlusion-check + 5 weather states, 0 errors)');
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
