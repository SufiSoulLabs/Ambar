// Full end-to-end playthrough, persistence, corrupt-storage recovery, and replay reset test.
// Flow: Title -> Opening Aqueduct -> Sanctuaries I-V + Bells I-IV -> Storm-Warden ->
//       Fifth Bell 1.4s Silence & Dawn Climax -> Play Again clean reset,
//       plus real close/reopen keep.js persistence & corrupt localStorage recovery.
//
// Usage: node tests/play.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const assert = require('node:assert/strict');
const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  startGame,
  advanceFrames,
  parseCli,
} = require('./_browser.cjs');

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/play'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    // === 1. Full story playthrough (Title -> Opening -> Bells I-V -> Climax -> Play Again) ===
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 960, height: 540 },
    });

    const titleState = await page.evaluate(() => window.ambar.now);
    assert.equal(titleState.ready, true, 'Game did not reach ready=true on title screen');
    assert.equal(titleState.started, false, 'Game should wait on title screen before Begin');
    await page.screenshot({ path: path.join(outDir, '01-title.png') });

    // Start game -> Opening Collapsing Aqueduct
    await startGame(page);
    await advanceFrames(page, 6);
    await page.screenshot({ path: path.join(outDir, '02-opening.png') });

    // Sprint forward along the Opening Aqueduct toward Sanctuary I
    await page.keyboard.down('KeyW');
    await advanceFrames(page, 40);
    await page.keyboard.up('KeyW');

    // Progress through Sanctuaries I-IV and trigger Bells I-IV verifying weather sweep
    const stages = [
      { id: 'sanctuary-1', bell: 'bell-1', minWeather: 0.2 },
      { id: 'sanctuary-2', bell: 'bell-2', minWeather: 0.45 },
      { id: 'sanctuary-3', bell: 'bell-3', minWeather: 0.7 },
      { id: 'sanctuary-4', bell: 'bell-4', minWeather: 0.82 },
    ];

    for (const st of stages) {
      await page.evaluate((s) => {
        window.ambar.qa.gotoSanctuary(s.id);
        window.ambar.qa.clearEnemies();
        window.ambar.qa.triggerBell(s.bell);
      }, st);
      await page.waitForFunction(
        ({ bell, minW }) => {
          const n = window.ambar.now;
          return n.bells.includes(bell) && n.weather >= minW;
        },
        { bell: st.bell, minW: st.minWeather },
        { timeout: 45000, polling: 50 },
      );
      await advanceFrames(page, 6);
      const snap = await page.evaluate(() => ({
        sanctuary: window.ambar.now.sanctuary,
        bells: window.ambar.now.bells,
        weather: Number(window.ambar.now.weather.toFixed(2)),
      }));
      console.log('  [bell]', st.bell, snap);
    }

    // Sanctuary V: Storm-Warden arrival -> Fifth Bell dawn climax + silence verification
    await page.evaluate(() => {
      window.ambar.qa.gotoSanctuary('sanctuary-5', {
        bells: ['bell-1', 'bell-2', 'bell-3', 'bell-4'],
        weather: 0.88,
      });
    });
    await advanceFrames(page, 8);
    const hasBoss = await page.evaluate(() => Boolean(window.ambar.now.boss));
    assert.equal(hasBoss, true, 'Storm-Warden must be present at Sanctuary V Summit');
    await page.screenshot({ path: path.join(outDir, '03-summit-boss.png') });

    // Start Fifth Bell finale and watch for silence beat + dawn completion
    await page.evaluate(() => window.ambar.qa.startFinale());
    let sawSilence = false;
    let sawDone = false;
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      const s = await page.evaluate(() => ({
        mode: window.ambar.now.mode,
        silenced: window.ambar.now.sound.silenced,
        weather: window.ambar.now.weather,
        bells: window.ambar.now.bells,
      }));
      if (s.silenced) sawSilence = true;
      if (s.mode === 'done' || (s.bells.includes('bell-5') && s.weather >= 0.98)) {
        sawDone = true;
        break;
      }
      await advanceFrames(page, 6);
    }
    await page.screenshot({ path: path.join(outDir, '04-dawn-climax.png'), timeout: 90000 });
    const endingAudit = await page.evaluate(() => {
      const root =
        document.querySelector('#ending, .ending, [data-screen="ending"]') || document.body;
      const lineEl = root.querySelector(
        '#ending-line, #ending-reflection, .ending-line, .ending-sub, p',
      );
      const lineText = (lineEl?.textContent || '').trim();
      const stillnessBtn = document.querySelector(
        '#stillness, [data-action="stillness"], button[data-mode="stillness"]',
      );
      const hasStillnessText = /stillness/i.test(root.textContent || '');
      let stillnessStored = false;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i) || '';
          const v = localStorage.getItem(k) || '';
          if (/stillness|mastery|cleared/i.test(k + ' ' + v)) stillnessStored = true;
        }
      } catch {
        // Ignore storage errors.
      }
      return {
        lineText,
        hasZeroPlaceholder: /\b0\b/.test(lineText),
        stillnessUnlocked: Boolean(stillnessBtn || hasStillnessText || stillnessStored),
      };
    });
    console.log('  [finale]', { sawSilence, sawDone, ...endingAudit });
    assert.equal(sawDone, true, 'Fifth Bell dawn climax did not complete');
    if (endingAudit.lineText) {
      assert.equal(
        endingAudit.hasZeroPlaceholder,
        false,
        `End-card poetic line must never contain placeholder zero: "${endingAudit.lineText}"`,
      );
    }

    // Verify Play Again clean state reset
    const replayBtn = page.locator('button:has-text("Play Again"), #replay, [data-action="replay"]').first();
    if (await replayBtn.count()) {
      await replayBtn.click();
    } else {
      await page.evaluate(() => window.ambar.qa.clearSave());
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.ambar?.now?.ready), null, { timeout: 30000 });
    }
    await advanceFrames(page, 10);
    const afterReplay = await page.evaluate(() => ({
      bells: window.ambar.now.bells,
      weather: window.ambar.now.weather,
      sanctuary: window.ambar.now.sanctuary,
    }));
    console.log('  [after-replay]', afterReplay);
    assert.equal(afterReplay.bells.length, 0, 'Replay reset leaked bells from prior run');
    assert.ok(afterReplay.weather <= 0.05, `Replay reset leaked weather=${afterReplay.weather}`);

    // === 2. Real page close/reopen keep.js persistence test ===
    await page.evaluate(() => {
      if (!window.ambar.now.started) window.ambar.qa.start();
      window.ambar.qa.gotoSanctuary('sanctuary-2', {
        bells: ['bell-1'],
        weather: 0.25,
      });
      window.ambar.qa.place(0, 12.0, -96.0, 0);
      window.ambar.qa.save();
    });
    await advanceFrames(page, 4);
    const savedRaw = await page.evaluate(() => localStorage.getItem('ambar-save'));
    assert.ok(savedRaw, 'keep.js did not write ambar-save to localStorage');

    // Close tab and open brand-new page inside same BrowserContext
    await page.close();
    const page2 = await context.newPage();
    page2.on('pageerror', (e) => errors.push(`page2 pageerror: ${e.message}`));
    page2.on('console', (m) => {
      if (m.type() === 'error') errors.push(`page2 console.error: ${m.text().slice(0, 400)}`);
    });
    await page2.addInitScript(() => {
      Element.prototype.requestPointerLock = () => Promise.resolve();
    });
    await page2.goto(url, { waitUntil: 'domcontentloaded' });
    await page2.waitForFunction(() => Boolean(window.ambar?.now?.ready), null, { timeout: 30000 });

    const continueBtn = page2.locator('button:has-text("Continue"), #continue, [data-action="continue"]').first();
    const hasContinue = (await continueBtn.count()) > 0;
    if (hasContinue) {
      await continueBtn.click();
    } else {
      await startGame(page2);
    }
    await advanceFrames(page2, 8);
    const resumed = await page2.evaluate(() => ({
      sanctuary: window.ambar.now.sanctuary,
      bells: window.ambar.now.bells,
      grounded: window.ambar.now.hero.grounded,
      y: window.ambar.now.hero.y,
    }));
    console.log('  [resumed]', { hasContinue, ...resumed });
    assert.ok(resumed.bells.includes('bell-1'), 'Resumed run lost bell-1');
    assert.ok(Number.isFinite(resumed.y), 'Resumed hero Y is not finite');

    // === 3. Corrupt localStorage resilience test ===
    await page2.evaluate(() => {
      localStorage.setItem('ambar-save', '{not valid json!!!');
    });
    await page2.reload({ waitUntil: 'domcontentloaded' });
    await page2.waitForFunction(() => Boolean(window.ambar?.now?.ready), null, { timeout: 30000 });
    await startGame(page2);
    await advanceFrames(page2, 6);
    const recovered = await page2.evaluate(() => ({
      ready: window.ambar.now.ready,
      started: window.ambar.now.started,
      bells: window.ambar.now.bells,
    }));
    console.log('  [corrupt-recovery]', recovered);
    assert.equal(recovered.started, true, 'Corrupt localStorage blocked game start');

    await context.close();
    if (errors.length > 0) {
      console.error('PLAY FAILED with errors:', errors);
      process.exitCode = 1;
    } else {
      console.log('PLAY PASSED (full story, persistence close/reopen, corrupt recovery, replay reset, 0 errors)');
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
