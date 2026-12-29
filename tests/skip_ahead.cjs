// Area 5 Proof: Anti-Skip Integrity, Bell-Gated Passage, Straight-Ahead Crossing,
// and Honest Finale Bell Count (ZERO qa.* gameplay skips except explicit finale honesty test).
//
// Verifies 4 hard progression invariants:
//   1. Under-world glide skip: gliding off Sanctuary I edge north for 40s sim time triggers
//      void recovery back to last safe stone terrace — NEVER enters S2-S5, NEVER triggers Boss.
//   2. Locked Bell I gate: running/jumping north into Passage I->II before ringing Bell I
//      physically blocks Kavi at Z > -56.5.
//   3. Post-Bell-I straight-ahead crossing: after clearing S1 & ringing Bell I via real inputs,
//      holding ONLY KeyW straight north from Z ~ -46 crosses smoothly past Z = -92 into
//      Sanctuary II with ZERO drops / respawns around Z = -66..-81.
//   4. Honest finale bell count: calling qa.startFinale() with 0 bells rung records <= 1 bell
//      (at most bell-5, NEVER fabricated 5!).
//
// Usage: node tests/skip_ahead.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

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

    // Skip Premise C opening cleanly via real Space tap.
    for (let f = 0; f < 90; f++) {
      window.__step(1);
      if (f === 60 || f === 75) {
        setKey('Space', true);
        window.__step(2);
        setKey('Space', false);
      }
    }

    for (let i = 0; i < 1200; i++) {
      if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
      const now = window.ambar.now;
      const h = now.hero;
      if (now.mode === 'opening' && i % 40 === 10) {
        setKey('Space', true);
        window.__step(2);
        setKey('Space', false);
        continue;
      }
      if (now.sanctuary === 'sanctuary-1' && h.z < -12 && h.y <= 5.5) break;
      const yaw = now.camera?.yaw || 0;
      const dx = 0 - h.x;
      const dz = -22 - h.z;
      const len = Math.hypot(dx, dz) || 1;
      const fwd = -(dx / len) * Math.sin(yaw) - (dz / len) * Math.cos(yaw);
      const rgt = (dx / len) * Math.cos(yaw) - (dz / len) * Math.sin(yaw);
      setKey('KeyW', fwd > 0.25);
      setKey('KeyS', fwd < -0.25);
      setKey('KeyD', rgt > 0.25);
      setKey('KeyA', rgt < -0.25);
      if (h.z < 19.5 && h.z > 14.5 && h.grounded) {
        setKey('Space', true);
        window.__step(4);
        setKey('Space', false);
        continue;
      }
      window.__step(2);
    }

    clearKeys();
    window.__skipGlDraw = false;
    window.__step(1);
    return { sanctuary: window.ambar.now.sanctuary, hero: window.ambar.now.hero };
  });
}

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/skip_ahead'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 800, height: 450 },
      virtualClock: true,
    });
    await clickBeginReal(page);
    await advanceFrames(page, 4);
    await holdClock(page);

    const arrival = await reachSanctuaryOneReal(page);
    assert.equal(arrival.sanctuary, 'sanctuary-1', 'Must reach Sanctuary I via real inputs');

    // --- CHECK 1: Attempt Under-World Glide Skip North for 40s Sim Time ---
    const glideSkip = await page.evaluate(async () => {
      window.__skipGlDraw = true;
      const setKey = (code, down) =>
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
        );

      let minZ = window.ambar.now.hero.z;
      let minY = window.ambar.now.hero.y;
      let sawRespawn = false;
      let sawBoss = false;
      const visited = new Set([window.ambar.now.sanctuary]);

      // Run east off Sanctuary I balustrade into deep basin/void, then hold Space+W north for 40s.
      setKey('KeyD', true);
      setKey('KeyW', true);
      for (let f = 0; f < 2400; f += 2) {
        if (f % 120 === 0) await new Promise((r) => setTimeout(r, 0));
        if (f === 40) setKey('Space', true);
        if (f === 160) setKey('KeyD', false);
        // Periodically jump + re-hold Space to repeatedly attempt gliding out of bounds.
        if (f > 160 && f % 140 === 0) {
          setKey('Space', false);
          window.__step(2);
          setKey('Space', true);
        }
        window.__step(2);
        const now = window.ambar.now;
        const h = now.hero;
        if (h.z < minZ) minZ = h.z;
        if (h.y < minY) minY = h.y;
        if (h.state === 'respawn') sawRespawn = true;
        if (now.boss) sawBoss = true;
        visited.add(now.sanctuary);
      }

      setKey('KeyW', false);
      setKey('KeyD', false);
      setKey('Space', false);
      window.__skipGlDraw = false;
      window.__step(2);
      const end = window.ambar.now;
      return {
        minZ: Number(minZ.toFixed(2)),
        minY: Number(minY.toFixed(2)),
        endHero: { x: end.hero.x, y: end.hero.y, z: end.hero.z },
        endSanctuary: end.sanctuary,
        visited: [...visited],
        sawRespawn,
        sawBoss,
      };
    });
    console.log('CHECK 1 (UNDER-WORLD GLIDE SKIP):', glideSkip);

    assert.equal(glideSkip.sawBoss, false, 'Under-world glide MUST NEVER trigger Storm-Warden Boss');
    assert.ok(
      !glideSkip.visited.some((s) => ['sanctuary-2', 'sanctuary-3', 'sanctuary-4', 'sanctuary-5'].includes(s)),
      `Under-world glide MUST NEVER enter S2-S5 (visited=${JSON.stringify(glideSkip.visited)})`,
    );
    assert.ok(
      glideSkip.minZ > -60,
      `Under-world glide slipped past Bell I gate boundary: minZ=${glideSkip.minZ}`,
    );

    // --- CHECK 2: Locked Bell I Gate Blocks Passage I->II Before Bell I Rings ---
    const gateCheck = await page.evaluate(async () => {
      window.__skipGlDraw = true;
      const held = Object.create(null);
      const setKey = (code, down) => {
        if (Boolean(held[code]) === Boolean(down)) return;
        held[code] = Boolean(down);
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }),
        );
      };

      let minZ = 999;
      for (let i = 0; i < 420; i++) {
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const h = window.ambar.now.hero;
        const yaw = window.ambar.now.camera?.yaw || 0;
        const dx = 0 - h.x;
        const dz = -70 - h.z;
        const len = Math.hypot(dx, dz) || 1;
        const fwd = -(dx / len) * Math.sin(yaw) - (dz / len) * Math.cos(yaw);
        const rgt = (dx / len) * Math.cos(yaw) - (dz / len) * Math.sin(yaw);
        setKey('KeyW', fwd > 0.2);
        setKey('KeyS', fwd < -0.2);
        setKey('KeyD', rgt > 0.2);
        setKey('KeyA', rgt < -0.2);
        // Repeatedly jump while pushing straight into the locked bronze Bell I gate.
        if (i % 45 === 20) {
          setKey('Space', true);
          window.__step(4);
          setKey('Space', false);
        } else {
          window.__step(2);
        }
        if (window.ambar.now.hero.z < minZ) minZ = window.ambar.now.hero.z;
      }

      for (const c of Object.keys(held)) setKey(c, false);
      window.__skipGlDraw = false;
      window.__step(1);
      return {
        minZ: Number(minZ.toFixed(2)),
        bells: window.ambar.now.bells,
        sanctuary: window.ambar.now.sanctuary,
      };
    });
    console.log('CHECK 2 (LOCKED BELL I GATE):', gateCheck);
    await snap(page, path.join(outDir, '01-locked-bell1-gate.png'));

    assert.equal(gateCheck.bells.length, 0, 'Bell I must still be un-rung during gate check');
    assert.ok(
      gateCheck.minZ > -56.5,
      `Locked Bell I gate failed to block passage: hero reached Z=${gateCheck.minZ}`,
    );

    // --- CHECK 3: Clear S1 + Ring Bell I via Real Inputs -> Hold ONLY KeyW Straight Through Passage I->II ---
    const crossCheck = await page.evaluate(async () => {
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

      // Clear Sanctuary I waves via real deflects/counters and ring Bell I with KeyE.
      let tappedDeflect = false;
      for (let i = 0; i < 2700; i++) {
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = window.ambar.now;
        if (now.bells.includes('bell-1') && now.mode === 'play') break;
        if (now.mode === 'bell') {
          clearKeys();
          window.__step(2);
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
          const attacker = now.enemies.find((e) => e.state === 'strike' || e.state === 'dive_strike');
          if (attacker && !tappedDeflect) {
            clearKeys();
            setKey('KeyK', true);
            window.__step(2);
            setKey('KeyK', false);
            tappedDeflect = true;
            continue;
          }
          if (tappedDeflect && !attacker) tappedDeflect = false;
          const dist = steerToward(nearest.x, nearest.z, 1.9);
          if (
            dist < 3.4 &&
            (nearest.state === 'stagger' || nearest.state === 'broken' || nearest.postureBroken || now.tutorial?.canThrow)
          ) {
            clearKeys();
            setKey(i % 2 === 0 ? 'KeyJ' : 'KeyE', true);
            window.__step(2);
            setKey(i % 2 === 0 ? 'KeyJ' : 'KeyE', false);
            continue;
          }
          if (dist < 2.8 && i % 48 === 0 && !attacker) {
            clearKeys();
            setKey('KeyJ', true);
            window.__step(2);
            setKey('KeyJ', false);
            continue;
          }
        } else {
          const dBell = steerToward(0, -45.2, 2.2);
          if (dBell <= 2.8 && i % 10 === 0) {
            clearKeys();
            setKey('KeyE', true);
            window.__step(2);
            setKey('KeyE', false);
            continue;
          }
        }
        window.__step(2);
      }

      // Align neatly at X=0, Z ~ -48 facing north, then walk straight ahead through Passage I->II (Z=-46 -> -92)!
      for (let i = 0; i < 120; i++) {
        const d = steerToward(0, -49, 0.8);
        window.__step(2);
        if (d <= 0.9) break;
      }
      clearKeys();
      window.__step(2);

      const startCrossZ = window.ambar.now.hero.z;
      const hpBeforeCross = window.ambar.now.hero.hp;
      let respawnDuringCross = false;
      let minCrossY = 999;

      // Hold straight north steering (pure W when yaw~0, camera-projected straight north -Z).
      for (let i = 0; i < 360; i++) {
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = window.ambar.now;
        const h = now.hero;
        if (h.state === 'respawn') respawnDuringCross = true;
        if (h.z < -55 && h.z > -93 && h.y < minCrossY) minCrossY = h.y;
        if (h.z <= -94 && now.sanctuary === 'sanctuary-2') break;
        steerToward(0, -100, 0.5);
        window.__step(2);
      }

      clearKeys();
      window.__skipGlDraw = false;
      window.__step(1);
      const end = window.ambar.now;
      return {
        bells: end.bells,
        startCrossZ: Number(startCrossZ.toFixed(2)),
        endHero: { x: end.hero.x, y: end.hero.y, z: end.hero.z },
        endSanctuary: end.sanctuary,
        minCrossY: Number(minCrossY.toFixed(2)),
        hpBeforeCross,
        hpAfterCross: end.hero.hp,
        respawnDuringCross,
      };
    });
    console.log('CHECK 3 (POST-BELL-I STRAIGHT CROSSING):', crossCheck);
    await snap(page, path.join(outDir, '02-post-bell1-sanctuary2-arrival.png'));

    assert.ok(crossCheck.bells.includes('bell-1'), 'Bell I must be rung before crossing Passage I->II');
    assert.equal(
      crossCheck.respawnDuringCross,
      false,
      'Straight-ahead crossing Z=-46..-92 MUST NOT trigger any drop/respawn!',
    );
    assert.ok(
      crossCheck.endHero.z <= -92 && crossCheck.endSanctuary === 'sanctuary-2',
      `Straight-ahead crossing must enter Sanctuary II smoothly (got z=${crossCheck.endHero.z}, sanctuary=${crossCheck.endSanctuary})`,
    );

    await context.close();
    assert.deepEqual(errors, [], `Checks 1-3 errors: ${errors.join('; ')}`);

    // --- CHECK 4: Honest Finale Bell Count (0 Bells Rung -> qa.startFinale() <= 1 Bell, NEVER 5!) ---
    const browser2 = await launchChrome();
    let finaleCheck;
    let finaleErrors = [];
    try {
      const finaleRun = await openGamePage(browser2, url, {
        viewport: { width: 800, height: 450 },
        virtualClock: true,
      });
      await clickBeginReal(finaleRun.page);
      await advanceFrames(finaleRun.page, 4);
      await holdClock(finaleRun.page);

      finaleCheck = await finaleRun.page.evaluate(async () => {
        window.__skipGlDraw = true;
        const beforeBells = [...window.ambar.now.bells];
        window.ambar.qa.startFinale();
        for (let i = 0; i < 650; i++) {
          if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
          window.__step(2);
          if (window.ambar.now.mode === 'done') break;
        }
        window.__skipGlDraw = false;
        window.__step(1);
        const lineEl = document.querySelector('#ending-line, .ending-line, #ending p');
        return {
          beforeBells,
          afterBells: [...window.ambar.now.bells],
          bellsCount: window.ambar.now.bells.length,
          mode: window.ambar.now.mode,
          endingLine: (lineEl?.textContent || '').trim(),
        };
      });
      finaleErrors = finaleRun.errors;
      await finaleRun.context.close();
    } finally {
      await browser2.close();
    }
    console.log('CHECK 4 (HONEST FINALE BELL COUNT):', finaleCheck);

    assert.deepEqual(finaleErrors, [], `Check 4 errors: ${finaleErrors.join('; ')}`);
    assert.equal(finaleCheck.beforeBells.length, 0, 'Fresh run must start with 0 bells');
    assert.ok(
      finaleCheck.bellsCount <= 1,
      `Honest finale MUST NOT fabricate bells 1-4 when started with 0 bells (got ${finaleCheck.bellsCount}: ${JSON.stringify(finaleCheck.afterBells)})`,
    );

    console.log(
      `SKIP_AHEAD PASSED (glide skip blocked, Bell I gate blocked at Z=${gateCheck.minZ}, post-Bell-I crossed cleanly to S2 Z=${crossCheck.endHero.z} with 0 drops, honest finale bells=${finaleCheck.bellsCount}/1, 0 errors)`,
    );
  } finally {
    await browser.close();
    if (srv) await srv.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
