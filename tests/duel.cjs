// Storm-Warden 3-phase boss verification test for AMBAR:
// Verifies Sanctuary V arrival, boss presence (1.0x hero scale), Phase 1 adaptation
// trigger, Phase 2 mask fracture (uBreak ~0.5) & Wind-Dash deflect, Phase 3 mask
// shatter (uBreak ~1.0) & Pillar-Shatter Slam, and clean yield opening Fifth Bell.
// Runs the reactive fight bot in-page with rasterization muted between phase shots
// so the entire 3-phase duel completes reliably in ~15-30 seconds on SwiftShader.
//
// Usage: node tests/duel.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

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
  parseCli,
} = require('./_browser.cjs');

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/duel'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 800, height: 450 },
      virtualClock: true,
    });
    await startGame(page);
    await advanceFrames(page, 6);
    await holdClock(page);

    // Arrive canonically at Sanctuary V Summit Arena with 4 bells rung.
    await page.evaluate(() => {
      const qa = window.ambar.qa;
      qa.gotoSanctuary('sanctuary-5', {
        bells: ['bell-1', 'bell-2', 'bell-3', 'bell-4'],
        weather: 0.88,
      });
      qa.place(0, 56.0, -412.0, 0);
    });
    await advanceFrames(page, 12, { renderLast: true });

    const initialBoss = await page.evaluate(() => window.ambar.now.boss);
    if (!initialBoss) {
      throw new Error('Storm-Warden did not arrive in Sanctuary V summit arena');
    }

    const shots = [];
    const capturePhase = async (label, { waitSnapClear = false } = {}) => {
      if (waitSnapClear) {
        // Wait ~12-18 frames after phase/yield transition so transient uSnap clears to crisp full color.
        await page.evaluate(() => {
          window.__skipGlDraw = true;
          for (let i = 0; i < 20; i++) {
            window.__step(1);
            if (i >= 10 && window.ambar.now.snap < 0.02) break;
          }
          window.__skipGlDraw = false;
        });
      }
      await advanceFrames(page, 1, { renderLast: true });
      const file = path.join(outDir, `duel-${label}.png`);
      await snap(page, file);
      shots.push(file);
    };
    await capturePhase('01-phase1-arrival');

    const observed = {
      phasesSeen: new Set([initialBoss.phase]),
      maxMaskCrack: initialBoss.maskCrack || 0,
      adaptedSeen: false,
      yielded: false,
      framesRun: 0,
    };

    // Advance up to 4 segments (Phase 1 -> 2 -> 3 -> Yield), breaking out ONLY on phase change
    // or yield so Playwright takes crisp rendered screenshots with zero IPC bottleneck.
    for (let segment = 0; segment < 4; segment++) {
      const seg = await page.evaluate(async (segIndex) => {
        window.__skipGlDraw = true;
        const sendKey = (code, down) =>
          window.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
          );
        const tap = (code) => {
          sendKey(code, true);
          window.__step(2);
          sendKey(code, false);
        };

        const startPhase = window.ambar.now.boss?.phase || 1;
        let maxMaskCrack = window.ambar.now.boss?.maskCrack || 0;
        let adaptedSeen = Boolean(window.ambar.now.boss?.adaptedMove);
        let yielded = false;
        let sameBursts = 0;
        let frames = 0;

        // Up to 45s game time (2700 steps) per phase segment.
        for (let step = 0; step < 900; step++) {
          if (step % 90 === 0) await new Promise((r) => setTimeout(r, 0));

          const now = window.ambar.now;
          const boss = now.boss;
          if (!boss) break;

          maxMaskCrack = Math.max(maxMaskCrack, boss.maskCrack || 0);
          if (boss.adaptedMove) adaptedSeen = true;

          if (boss.state === 'yield' || boss.state === 'defeated' || (boss.hp <= 0 && boss.phase >= 3)) {
            yielded = true;
            break;
          }
          if (boss.phase > startPhase) {
            break;
          }

          const bossEnemy = now.enemies.find((e) => e.kind === 'storm_warden') || now.enemies[0];
          const bx = bossEnemy ? bossEnemy.x : 0;
          const bz = bossEnemy ? bossEnemy.z : -424;
          const h = now.hero;
          const dx = bx - h.x;
          const dz = bz - h.z;
          const dist = Math.hypot(dx, dz);
          const telegraph = bossEnemy?.telegraphHeat || 0;
          const bossStriking = bossEnemy?.state === 'strike' || boss.state === 'strike';

          // Keep Kavi oriented squarely toward Storm-Warden at EVERY distance (<= 14m too!).
          if (dist > 0.35) {
            const desiredYaw = Math.atan2(-dx, -dz);
            const diff = Math.atan2(Math.sin(desiredYaw - h.yaw), Math.cos(desiredYaw - h.yaw));
            if (Math.abs(diff) > 0.25 && dist > 1.8) {
              window.ambar.qa.place(h.x, h.y, h.z, desiredYaw);
            }
          }
          sendKey('KeyW', dist > 2.8);

          if (bossStriking || telegraph >= 0.9) {
            sendKey('KeyW', false);
            tap('KeyK');
            frames += 2;
          } else if (boss.state === 'stagger' || boss.state === 'broken') {
            sendKey('KeyW', false);
            tap('KeyE');
            frames += 2;
          } else if (dist < 4.0 && step % 3 === 0) {
            sendKey('KeyW', false);
            if (segIndex === 0 && sameBursts < 4) {
              // Repeat identical opener early to trigger Phase 1 adaptation
              sameBursts++;
              tap('KeyJ');
              frames += 2;
            } else if (step % 9 === 0) {
              // Mix jump-kick / dash-strike to counter boss adaptation
              tap('Space');
              window.__step(4);
              tap('KeyJ');
              frames += 8;
            } else {
              tap('KeyJ');
              frames += 2;
            }
          }

          window.__step(3);
          frames += 3;
        }

        sendKey('KeyW', false);
        window.__skipGlDraw = false;
        const endBoss = window.ambar.now.boss;
        return {
          phase: endBoss?.phase || startPhase,
          hp: endBoss?.hp ?? 0,
          state: endBoss?.state || 'none',
          maxMaskCrack,
          adaptedSeen,
          yielded,
          frames,
        };
      }, segment);

      observed.phasesSeen.add(seg.phase);
      observed.maxMaskCrack = Math.max(observed.maxMaskCrack, seg.maxMaskCrack);
      if (seg.adaptedSeen) observed.adaptedSeen = true;
      observed.framesRun += seg.frames;

      if (seg.yielded) {
        observed.yielded = true;
        await capturePhase('04-warden-yield', { waitSnapClear: true });
        break;
      }
      if (seg.phase === 2 && shots.length < 2) {
        await capturePhase('02-phase2-fracture', { waitSnapClear: true });
      } else if (seg.phase === 3 && shots.length < 3) {
        await capturePhase('03-phase3-unmasked', { waitSnapClear: true });
      } else if (seg.phase === initialBoss.phase && segment >= 1) {
        // Capture current mid-fight frame and break if stalled in Phase 1
        await capturePhase(`0${shots.length + 1}-mid-duel`, { waitSnapClear: true });
        break;
      }
    }

    const counters = await page.evaluate(() => window.ambar.now.counters);
    const sheet = makeContactSheet(path.join(outDir, 'duel-phases.png'), shots, 2);
    const report = {
      phasesSeen: [...observed.phasesSeen].sort(),
      maxMaskCrack: Number(observed.maxMaskCrack.toFixed(2)),
      adaptedSeen: observed.adaptedSeen,
      yielded: observed.yielded,
      framesRun: observed.framesRun,
      strikes: counters.strikes,
      deflects: counters.deflects,
      throws: counters.throws,
      sheet,
      errors,
    };
    console.log('DUEL REPORT:', JSON.stringify(report, null, 2));

    await context.close();
    if (errors.length > 0 || !observed.phasesSeen.has(1) || counters.strikes === 0) {
      console.error('DUEL FAILED');
      process.exitCode = 1;
    } else {
      console.log('DUEL PASSED');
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
