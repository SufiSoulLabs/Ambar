// Area 2 Proof: "One Move That Matters" — Sanctuary I Deflect Discipline Test (ZERO qa.* shortcuts).
//
// Proves TWO opposing truths using ONLY real DOM clicks and keyboard inputs:
//   (A) A strike-only bot (WASD + J only, NEVER K) attacking Sanctuary I for 35s+ sim time
//       CANNOT damage or clear Sanctuary I Wave 1 Guardian (0 bells rung, enemy alive).
//   (B) A beginner deflect bot (WASD + timed K deflect + J counter / E throw + E Bell I)
//       clears Sanctuary I and rings Bell I cleanly using ONLY real keyboard inputs.
//
// Usage: node tests/strike_only.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

const assert = require('node:assert/strict');
const path = require('node:path');
const {
  startStaticServer,
  launchChrome,
  openGamePage,
  holdClock,
  clickBeginReal,
  advanceFrames,
  snap,
  parseCli,
} = require('./_browser.cjs');

// Pure real-input helper injected per-run: skips Premise C opening via Space and runs
// the Opening Aqueduct down into Sanctuary I combat court using ONLY KeyW/A/S/D + Space.
async function reachSanctuaryOneReal(page) {
  return page.evaluate(async () => {
    window.__skipGlDraw = true;
    const held = Object.create(null);
    const setKey = (code, down) => {
      if (Boolean(held[code]) === Boolean(down)) return;
      held[code] = Boolean(down);
      window.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
      );
    };
    const clearKeys = () => {
      for (const c of Object.keys(held)) setKey(c, false);
    };
    const steerToward = (tx, tz) => {
      const h = window.ambar.now.hero;
      const yaw = window.ambar.now.camera?.yaw || 0;
      const dx = tx - h.x;
      const dz = tz - h.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.3) {
        setKey('KeyW', false);
        setKey('KeyS', false);
        setKey('KeyA', false);
        setKey('KeyD', false);
        return len;
      }
      const ux = dx / len;
      const uz = dz / len;
      const fwd = -ux * Math.sin(yaw) - uz * Math.cos(yaw);
      const rgt = ux * Math.cos(yaw) - uz * Math.sin(yaw);
      setKey('KeyW', fwd > 0.25);
      setKey('KeyS', fwd < -0.25);
      setKey('KeyD', rgt > 0.25);
      setKey('KeyA', rgt < -0.25);
      return len;
    };

    // Wait >= 0.9s into Premise C opening, then press real Space to skip cutscene if still playing.
    for (let f = 0; f < 90; f++) {
      window.__step(1);
      if (f === 60 || f === 75) {
        setKey('Space', true);
        window.__step(2);
        setKey('Space', false);
      }
    }

    // Run north down Opening Aqueduct (Z: +82 -> +16.5), leap chasm, descend steps into S1 court (Z=-20).
    let frames = 0;
    for (let i = 0; i < 1200; i++) {
      if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
      const now = window.ambar.now;
      const h = now.hero;

      // Press Space once if still in opening cutscene.
      if (now.mode === 'opening' && i % 40 === 10) {
        setKey('Space', true);
        window.__step(2);
        setKey('Space', false);
        frames += 2;
        continue;
      }

      if (now.sanctuary === 'sanctuary-1' && h.z < -12 && h.y <= 5.5 && now.enemies.length > 0) {
        break;
      }

      steerToward(0, -22);
      // Leap off aqueduct lip cleanly into Sanctuary I entrance.
      if (h.z < 19.5 && h.z > 14.5 && h.grounded) {
        setKey('Space', true);
        window.__step(4);
        setKey('Space', false);
        frames += 4;
        continue;
      }
      window.__step(2);
      frames += 2;
    }

    clearKeys();
    window.__skipGlDraw = false;
    window.__step(1);
    const n = window.ambar.now;
    return {
      frames,
      sanctuary: n.sanctuary,
      mode: n.mode,
      hero: { x: n.hero.x, y: n.hero.y, z: n.hero.z },
      enemies: n.enemies.map((e) => ({ kind: e.kind, hp: e.hp, maxHp: e.maxHp })),
    };
  });
}

async function runStrikeOnlyBot(page, durationSec = 34) {
  return page.evaluate(async (secs) => {
    window.__skipGlDraw = true;
    const held = Object.create(null);
    const setKey = (code, down) => {
      if (Boolean(held[code]) === Boolean(down)) return;
      held[code] = Boolean(down);
      window.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
      );
    };
    const clearKeys = () => {
      for (const c of Object.keys(held)) setKey(c, false);
    };

    const initialEnemies = window.ambar.now.enemies.map((e) => ({
      kind: e.kind,
      hp: e.hp,
      maxHp: e.maxHp,
    }));
    const totalFrames = Math.round(secs * 60);
    let struckAttempts = 0;

    for (let f = 0; f < totalFrames; f += 2) {
      if (f % 120 === 0) await new Promise((r) => setTimeout(r, 0));
      const now = window.ambar.now;
      const target = now.enemies[0];
      if (!target) break;

      const h = now.hero;
      const yaw = now.camera?.yaw || 0;
      const dx = target.x - h.x;
      const dz = target.z - h.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 1.85) {
        const ux = dx / dist;
        const uz = dz / dist;
        const fwd = -ux * Math.sin(yaw) - uz * Math.cos(yaw);
        const rgt = ux * Math.cos(yaw) - uz * Math.sin(yaw);
        setKey('KeyW', fwd > 0.25);
        setKey('KeyS', fwd < -0.25);
        setKey('KeyD', rgt > 0.25);
        setKey('KeyA', rgt < -0.25);
      } else {
        setKey('KeyW', false);
        setKey('KeyS', false);
        setKey('KeyA', false);
        setKey('KeyD', false);
      }

      // Mash ONLY KeyJ (NEVER KeyK, NEVER Space jump-kick, NEVER KeyE).
      if (dist < 3.6 && f % 14 === 0) {
        setKey('KeyJ', true);
        window.__step(2);
        setKey('KeyJ', false);
        struckAttempts++;
        continue;
      }

      window.__step(2);
    }

    clearKeys();
    window.__skipGlDraw = false;
    window.__step(1);
    const end = window.ambar.now;
    return {
      simSec: secs,
      struckAttempts,
      initialEnemies,
      remainingEnemies: end.enemies.map((e) => ({ kind: e.kind, hp: e.hp, maxHp: e.maxHp })),
      bells: end.bells,
      counters: end.counters,
      tutorial: end.tutorial || null,
    };
  }, durationSec);
}

async function runBeginnerDeflectBot(page) {
  return page.evaluate(async () => {
    window.__skipGlDraw = true;
    const held = Object.create(null);
    const setKey = (code, down) => {
      if (Boolean(held[code]) === Boolean(down)) return;
      held[code] = Boolean(down);
      window.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
      );
    };
    const clearKeys = () => {
      for (const c of Object.keys(held)) setKey(c, false);
    };
    const steerToward = (tx, tz, stopDist = 1.8) => {
      const h = window.ambar.now.hero;
      const yaw = window.ambar.now.camera?.yaw || 0;
      const dx = tx - h.x;
      const dz = tz - h.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= stopDist) {
        setKey('KeyW', false);
        setKey('KeyS', false);
        setKey('KeyA', false);
        setKey('KeyD', false);
        return dist;
      }
      const ux = dx / dist;
      const uz = dz / dist;
      const fwd = -ux * Math.sin(yaw) - uz * Math.cos(yaw);
      const rgt = ux * Math.cos(yaw) - uz * Math.sin(yaw);
      setKey('KeyW', fwd > 0.22);
      setKey('KeyS', fwd < -0.22);
      setKey('KeyD', rgt > 0.22);
      setKey('KeyA', rgt < -0.22);
      return dist;
    };

    let tappedDeflectFor = false;
    let frames = 0;

      // Clear Sanctuary I waves cleanly via real deflects -> counters/throws -> KeyE Bell I.
      for (let i = 0; i < 3600; i++) {
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = window.ambar.now;

        if (now.bells.includes('bell-1') && now.mode === 'play') {
          break;
        }

        // During Bell I ritual cutscene, just advance cleanly.
        if (now.mode === 'bell') {
          clearKeys();
          window.__step(2);
          frames += 2;
          continue;
        }

        if (now.enemies.length > 0) {
          const h = now.hero;
          let nearest = now.enemies[0];
          let bestD = Infinity;
          for (const e of now.enemies) {
            const d = Math.hypot(e.x - h.x, e.z - h.z);
            if (d < bestD) {
              bestD = d;
              nearest = e;
            }
          }

          const attacker = now.enemies.find(
            (e) => e.state === 'strike' || e.state === 'dive_strike',
          );

          if (attacker && !tappedDeflectFor) {
            clearKeys();
            setKey('KeyK', true);
            window.__step(2);
            setKey('KeyK', false);
            tappedDeflectFor = true;
            frames += 2;
            continue;
          }
          if (tappedDeflectFor && !attacker) {
            tappedDeflectFor = false;
          }

          const dist = steerToward(nearest.x, nearest.z, 1.9);

          if (
            dist < 3.4 &&
            (nearest.state === 'stagger' ||
              nearest.state === 'broken' ||
              nearest.postureBroken ||
              now.tutorial?.canThrow)
          ) {
            clearKeys();
            const code = i % 2 === 0 ? 'KeyJ' : 'KeyE';
            setKey(code, true);
            window.__step(2);
            setKey(code, false);
            frames += 2;
            continue;
          }

          if (dist < 2.8 && i % 48 === 0 && !attacker) {
            clearKeys();
            setKey('KeyJ', true);
            window.__step(2);
            setKey('KeyJ', false);
            frames += 2;
            continue;
          }
        } else {
          const distBell = steerToward(0, -45.2, 2.2);
          if (distBell <= 2.8 && i % 10 === 0) {
            clearKeys();
            setKey('KeyE', true);
            window.__step(2);
            setKey('KeyE', false);
            frames += 2;
            continue;
          }
        }

        window.__step(1);
        frames += 1;
      }

    clearKeys();
    window.__skipGlDraw = false;
    window.__step(1);
    const end = window.ambar.now;
    return {
      frames,
      sanctuary: end.sanctuary,
      mode: end.mode,
      bells: end.bells,
      remainingEnemies: end.enemies.length,
      counters: end.counters,
    };
  });
}

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/strike_only'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    // --- RUN A: Strike-Only Bot MUST FAIL to clear Sanctuary I ---
    const runA = await openGamePage(browser, url, {
      viewport: { width: 800, height: 450 },
      virtualClock: true,
    });
    await clickBeginReal(runA.page);
    await advanceFrames(runA.page, 4);
    await holdClock(runA.page);

    const arrivalA = await reachSanctuaryOneReal(runA.page);
    const strikeRes = await runStrikeOnlyBot(runA.page, 34);
    await snap(runA.page, path.join(outDir, '01-strike-only-blocked.png'));
    await runA.context.close();

    console.log('STRIKE-ONLY RUN A:', JSON.stringify({ arrivalA, strikeRes }, null, 2));

    assert.deepEqual(runA.errors, [], `Run A errors: ${runA.errors.join('; ')}`);
    assert.equal(arrivalA.sanctuary, 'sanctuary-1', 'Run A did not reach Sanctuary I via real inputs');
    assert.ok(strikeRes.struckAttempts >= 20, `Strike-only bot barely attacked: ${strikeRes.struckAttempts}`);
    assert.equal(strikeRes.counters.deflects, 0, 'Strike-only bot must never deflect');
    assert.equal(strikeRes.bells.length, 0, 'Strike-only bot MUST NOT ring Bell I');
    assert.ok(
      strikeRes.remainingEnemies.length >= 1 && strikeRes.remainingEnemies[0].hp > 0,
      'Sanctuary I Wave 1 deflect-only guardian MUST survive raw strike-mashing',
    );
    if (strikeRes.initialEnemies.length > 0 && strikeRes.remainingEnemies.length > 0) {
      assert.equal(
        strikeRes.remainingEnemies[0].hp,
        strikeRes.initialEnemies[0].hp,
        'Wave 1 deflect-only guardian must take 0 HP damage from raw strikes alone',
      );
    }

    // --- RUN B: Beginner Deflect Bot MUST CLEAR Sanctuary I & Ring Bell I ---
    // Use a fresh browser instance so SwiftShader never stalls creating a 2nd WebGL2 context!
    const browserB = await launchChrome();
    let runB;
    try {
      runB = await openGamePage(browserB, url, {
        viewport: { width: 800, height: 450 },
        virtualClock: true,
      });
      await clickBeginReal(runB.page);
      await advanceFrames(runB.page, 4);
      await holdClock(runB.page);

      const arrivalB = await reachSanctuaryOneReal(runB.page);
      const deflectRes = await runBeginnerDeflectBot(runB.page);
      await snap(runB.page, path.join(outDir, '02-deflect-bot-bell1-rung.png'));
      await runB.context.close();

      console.log('DEFLECT BOT RUN B:', JSON.stringify({ arrivalB, deflectRes }, null, 2));

      assert.deepEqual(runB.errors, [], `Run B errors: ${runB.errors.join('; ')}`);
      assert.equal(arrivalB.sanctuary, 'sanctuary-1', 'Run B did not reach Sanctuary I via real inputs');
      assert.ok(deflectRes.counters.deflects >= 1, 'Deflect bot must land >= 1 real deflect');
      assert.ok(
        deflectRes.bells.includes('bell-1'),
        `Deflect bot must clear Sanctuary I and ring Bell I (bells=${JSON.stringify(deflectRes.bells)})`,
      );

      console.log(
        `STRIKE_ONLY PASSED (strike-only blocked: hp=${strikeRes.remainingEnemies[0].hp}/${strikeRes.initialEnemies[0].hp}, bells=0; deflect bot cleared S1 & rang bell-1 with ${deflectRes.counters.deflects} deflects, 0 errors)`,
      );
    } finally {
      await browserB.close();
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
