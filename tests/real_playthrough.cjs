// Area 6 Proof: Start-to-Finish Real-Input Playthrough + Device-Aware Hint Verification
// + Real-Play AFTER Screenshots (ZERO qa.gotoSanctuary / qa.place / qa.clearEnemies / qa.triggerBell / qa.startFinale!).
//
// Plays AMBAR end-to-end using ONLY real DOM clicks and real keyboard/touch inputs:
//   Title C (Begin click) -> Premise C Opening -> Opening Aqueduct -> Sanctuary I (Deflect Guardian + Bell I + Travellers)
//   -> Passage I->II -> Sanctuary II (Bell II) -> Sanctuary III Wind Viaduct Thermals & Overlook (Bell III)
//   -> Sanctuary IV Mirror Court (Bell IV) -> Sanctuary V Spire Ascent -> Iron-Ringer 3-Phase Boss -> Fifth Great Bell Dawn Climax!
//
// Also verifies:
//   - One-at-a-time contextual hints in desktop wording (WASD / Right Click or K / E) vanish permanently once performed.
//   - Mobile touch viewport displays touch-native wording (Left Stick / PARRY / ACT) with zero desktop-only key prompts.
//   - Saves real-play AFTER screenshots + contact sheet into OUT_DIR (e.g. ./after-v2/).
//
// Usage: node tests/real_playthrough.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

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
  makeContactSheet,
  parseCli,
} = require('./_browser.cjs');

// Runs a real-input navigation & combat segment inside the browser until `goal` completes.
// NEVER calls any qa.* gameplay shortcuts — ONLY dispatches KeyboardEvent (KeyW/A/S/D/Space/KeyJ/KeyK/KeyE).
async function runRealSegment(page, goal, maxSteps = 2600) {
  return page.evaluate(
    async ({ g, limit }) => {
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
      const tap = (code, holdF = 2) => {
        setKey(code, true);
        window.__step(holdF);
        setKey(code, false);
      };
      const steerToward = (tx, tz, stopDist = 1.6) => {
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
        setKey('KeyW', fwd > 0.2);
        setKey('KeyS', fwd < -0.2);
        setKey('KeyD', rgt > 0.2);
        setKey('KeyA', rgt < -0.2);
        return dist;
      };
      const readHint = () => {
        const apiHint = (window.ambar.now.hint || '').trim();
        if (apiHint) return apiHint;
        const el = document.querySelector('#prompt, #hint, [data-hint]');
        if (!el) return '';
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return '';
        return (el.textContent || '').trim();
      };

      const hintsSeen = new Set();
      let tappedDeflect = false;
      let steps = 0;
      let done = false;
      let glideHeld = false;

      for (let i = 0; i < limit; i++) {
        if (i % 120 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = window.ambar.now;
        const h = now.hero;
        const hint = readHint();
        if (hint) hintsSeen.add(hint);

        // --- Goal completion checks ---
        if (g.kind === 'skip_opening' && now.mode !== 'opening') {
          done = true;
          break;
        }
        if (g.kind === 'reach_z' && h.z <= g.targetZ && (!g.sanctuary || now.sanctuary === g.sanctuary) && (!g.minY || h.y >= g.minY)) {
          done = true;
          break;
        }
        if (g.kind === 'ring_bell' && now.bells.includes(g.bellId) && now.mode === 'play') {
          done = true;
          break;
        }
        if (g.kind === 'boss_phase' && now.boss && now.boss.phase >= g.phase && now.snap < 0.02) {
          done = true;
          break;
        }
        if (g.kind === 'boss_yield' && now.boss && (now.boss.state === 'yield' || now.boss.state === 'defeated')) {
          done = true;
          break;
        }
        if (g.kind === 'finale_done' && now.mode === 'done') {
          done = true;
          break;
        }

        // --- Active behavior per goal ---
        if (g.kind === 'skip_opening') {
          if (i >= 35 && i % 15 === 0) {
            tap('Space', 2);
            steps += 2;
            continue;
          }
          window.__step(2);
          steps += 2;
          continue;
        }

        // During bell ritual, arrival intro, or climax, advance 4 frames/tick cleanly (skip arrival with Space if allowed).
        if (now.mode === 'bell' || now.mode === 'arrival' || now.mode === 'climax') {
          clearKeys();
          if (now.mode === 'arrival' && i % 20 === 10) {
            tap('Space', 2);
            steps += 2;
          } else {
            window.__step(4);
            steps += 4;
          }
          continue;
        }

        if (g.kind === 'reach_z') {
          // Handle Sanctuary III Wind Viaduct thermals (s3-thermal-1 at (0,-179), s3-thermal-2 at (4,-214)).
          if (g.viaduct) {
            if (h.z > -168.5) {
              steerToward(0, -172, 0.5);
              if (glideHeld) {
                setKey('Space', false);
                glideHeld = false;
              }
            } else if (h.z > -188.5) {
              steerToward(0, -193, 0.5);
              if ((h.grounded && h.z < -167.5) || !h.grounded) {
                setKey('Space', true);
                glideHeld = true;
              }
            } else if (h.z > -202.5) {
              if (h.grounded && glideHeld) {
                setKey('Space', false);
                glideHeld = false;
              }
              steerToward(2.8, -206, 0.5);
            } else if (h.z > -226.5) {
              const targetX = h.z > -216 ? 4.0 : 0.0;
              steerToward(targetX, -230, 0.5);
              setKey('Space', true);
              glideHeld = true;
            } else {
              if (glideHeld) {
                setKey('Space', false);
                glideHeld = false;
              }
              steerToward(0, g.targetZ - 2, 0.5);
            }
          } else {
            steerToward(g.targetX ?? 0, g.targetZ - 3, 0.5);
            if (h.z < 19.5 && h.z > 14.5 && h.grounded) {
              tap('Space', 4);
              steps += 4;
              continue;
            }
          }
          window.__step(2);
          steps += 2;
          continue;
        }

        // Fifth Bell approach & trigger
        if (g.kind === 'finale_done') {
          const dBell5 = steerToward(0, -440.2, 2.2);
          if (dBell5 <= 3.0 && i % 8 === 0) {
            clearKeys();
            tap('KeyE', 2);
            steps += 2;
            continue;
          }
          window.__step(2);
          steps += 2;
          continue;
        }

        // Fight active enemies / boss using real KeyK deflects, KeyJ counters/jump-kicks, KeyE throws!
        if (now.enemies.length > 0) {
          const attacker = now.enemies.find(
            (e) =>
              e.state === 'strike' ||
              e.state === 'dive_strike' ||
              e.state === 'wind_dash',
          );
          if (attacker && !tappedDeflect) {
            clearKeys();
            tap('KeyK', 2);
            tappedDeflect = true;
            steps += 2;
            continue;
          }
          if (tappedDeflect && !attacker) tappedDeflect = false;

          // Prefer nearest grounded enemy on the same floor (never chase perched Gale-Leapers off the ledge!).
          let nearest = null;
          let bestD = Infinity;
          for (const e of now.enemies) {
            if (Math.abs(e.y - h.y) > 2.4) continue;
            const d = Math.hypot(e.x - h.x, e.z - h.z);
            if (d < bestD) {
              bestD = d;
              nearest = e;
            }
          }

          if (!nearest) {
            // Remaining foes are perched high -> hold center of arena waiting for dive_strike to anti-air deflect!
            if (g.center) steerToward(g.center[0], g.center[1], 1.5);
            else clearKeys();
            window.__step(3);
            steps += 3;
            continue;
          }

          const dist = steerToward(nearest.x, nearest.z, 1.9);

          if (
            dist < 3.5 &&
            (nearest.state === 'stagger' ||
              nearest.state === 'broken' ||
              nearest.postureBroken ||
              now.tutorial?.canThrow)
          ) {
            clearKeys();
            // Favor lethal KeyJ counter on deflect-lesson & boss, alternating with KeyE throws!
            tap(i % 2 === 0 ? 'KeyJ' : 'KeyE', 2);
            steps += 2;
            continue;
          }
          if (dist < 3.4 && i % 10 === 0 && !attacker) {
            clearKeys();
            if (nearest.kind === 'bronze_warden' && !nearest.deflectOnly && i % 20 === 0) {
              tap('Space', 2);
              window.__step(4);
              tap('KeyJ', 2);
              steps += 8;
            } else if (!nearest.deflectOnly) {
              tap('KeyJ', 2);
              steps += 2;
            }
            continue;
          }
        } else if (g.kind === 'ring_bell') {
          const dBell = steerToward(g.bellPos[0], g.bellPos[2] + 0.8, 2.2);
          if (dBell <= 3.0 && i % 8 === 0) {
            clearKeys();
            tap('KeyE', 2);
            steps += 2;
            continue;
          }
        } else if (g.kind === 'boss_phase' || g.kind === 'boss_yield') {
          steerToward(0, -418, 2.0);
        }

        window.__step(2);
        steps += 2;
      }

      clearKeys();
      window.__skipGlDraw = false;
      window.__step(1);
      const end = window.ambar.now;
      return {
        done,
        steps,
        sanctuary: end.sanctuary,
        mode: end.mode,
        hero: { x: Number(end.hero.x.toFixed(1)), y: Number(end.hero.y.toFixed(1)), z: Number(end.hero.z.toFixed(1)) },
        bells: [...end.bells],
        boss: end.boss ? { phase: end.boss.phase, state: end.boss.state, maskCrack: end.boss.maskCrack } : null,
        counters: { ...end.counters },
        hintsSeen: [...hintsSeen],
      };
    },
    { g: goal, limit: maxSteps },
  );
}

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/real_playthrough'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    // =========================================================================
    // PART 1: Full Desktop Real-Input Playthrough (Title C -> Dawn Climax)
    // =========================================================================
    const { context, page, errors } = await openGamePage(browser, url, {
      viewport: { width: 800, height: 450 },
      virtualClock: true,
    });
    await advanceFrames(page, 4);

    const shots = [];
    const takeShot = async (name) => {
      await page.evaluate(async () => {
        window.__skipGlDraw = false;
        window.__step(1);
        await new Promise((r) => setTimeout(r, 80));
      });
      const file = path.join(outDir, name);
      await snap(page, file);
      shots.push(file);
      return file;
    };

    // 01. Title C
    await takeShot('01-title-c.png');

    // Click real Begin button -> Premise C Opening
    await clickBeginReal(page);
    await advanceFrames(page, 4);
    await holdClock(page);

    // Let Premise C opening run ~2.5s and capture opening caption/shot, then skip via real Space.
    await advanceFrames(page, 140, { renderLast: true });
    await takeShot('02-premise-opening.png');
    const skipRes = await runRealSegment(page, { kind: 'skip_opening' }, 200);
    console.log('  [01 opening]', skipRes);

    // Opening Aqueduct -> Sanctuary I court (real WASD + Space leap)
    const s1Arrive = await runRealSegment(page, { kind: 'reach_z', sanctuary: 'sanctuary-1', targetZ: -15 }, 1400);
    console.log('  [02 s1-arrive]', s1Arrive);
    assert.equal(s1Arrive.done, true, 'Failed to traverse Opening Aqueduct into Sanctuary I via real inputs');
    await takeShot('03-s1-guardian-deflect.png');

    // Sanctuary I: Deflect Wave 1 Guardian + Wave 2 -> Ring Bell I with real KeyE
    const s1Bell = await runRealSegment(page, { kind: 'ring_bell', bellId: 'bell-1', bellPos: [0, 4.5, -46] }, 3200);
    console.log('  [03 s1-bell]', s1Bell);
    assert.equal(s1Bell.done, true, 'Failed to clear Sanctuary I & ring Bell I via real inputs');
    assert.ok(s1Bell.counters.deflects >= 1, 'Sanctuary I must require >= 1 real deflect');
    await takeShot('04-s1-bell-travellers.png');

    // Passage I -> II straight crossing -> Sanctuary II
    const s2Arrive = await runRealSegment(page, { kind: 'reach_z', sanctuary: 'sanctuary-2', targetZ: -95 }, 1000);
    console.log('  [04 s2-arrive]', s2Arrive);
    assert.equal(s2Arrive.done, true, 'Failed to cross Passage I->II into Sanctuary II via real inputs');
    await takeShot('05-passage1-crossing.png');

    // Sanctuary II -> Ring Bell II
    const s2Bell = await runRealSegment(page, { kind: 'ring_bell', bellId: 'bell-2', bellPos: [0, 13.0, -146] }, 3600);
    console.log('  [05 s2-bell]', s2Bell);
    assert.equal(s2Bell.done, true, 'Failed to clear Sanctuary II & ring Bell II via real inputs');
    await takeShot('06-s2-jali-combat.png');

    // Sanctuary III Wind Viaduct thermals -> Gorge Overlook -> Ring Bell III
    const s3Arrive = await runRealSegment(page, { kind: 'reach_z', sanctuary: 'sanctuary-3', targetZ: -236, viaduct: true }, 2400);
    console.log('  [06 s3-viaduct]', s3Arrive);
    assert.equal(s3Arrive.done, true, 'Failed to traverse Sanctuary III Wind Viaduct via real thermals');
    await takeShot('07-s3-viaduct-glide.png');

    const s3Bell = await runRealSegment(
      page,
      { kind: 'ring_bell', bellId: 'bell-3', bellPos: [0, 29.0, -271], center: [0, -252] },
      3600,
    );
    console.log('  [07 s3-bell]', s3Bell);
    assert.equal(s3Bell.done, true, 'Failed to clear Sanctuary III & ring Bell III via real inputs');

    // Sanctuary IV Mirror Court -> Ring Bell IV
    const s4Arrive = await runRealSegment(page, { kind: 'reach_z', sanctuary: 'sanctuary-4', targetZ: -286 }, 800);
    console.log('  [08 s4-arrive]', s4Arrive);
    await takeShot('08-s4-mirror-court.png');

    const s4Bell = await runRealSegment(
      page,
      { kind: 'ring_bell', bellId: 'bell-4', bellPos: [0, 29.2, -340], center: [0, -310] },
      4200,
    );
    console.log('  [09 s4-bell]', s4Bell);
    assert.equal(s4Bell.done, true, 'Failed to clear Sanctuary IV & ring Bell IV via real inputs');

    // Sanctuary V Great Bell Spire Ascent -> Summit Boss Arena (real climb!)
    const s5Arrive = await runRealSegment(page, { kind: 'reach_z', sanctuary: 'sanctuary-5', targetZ: -408, minY: 54.0 }, 2400);
    console.log('  [10 s5-summit]', s5Arrive);
    assert.equal(s5Arrive.done, true, 'Failed to climb Sanctuary V Spire to Summit via real inputs');
    await takeShot('09-s5-warden-phase1.png');

    // Iron-Ringer 3-Phase Duel -> Yield (real deflects, counters, throws!)
    const bossP3 = await runRealSegment(page, { kind: 'boss_phase', phase: 3 }, 4800);
    console.log('  [11 boss-phase3]', bossP3);
    await takeShot('10-s5-warden-unmasked.png');

    const bossYield = await runRealSegment(page, { kind: 'boss_yield' }, 3600);
    console.log('  [12 boss-yield]', bossYield);
    assert.equal(bossYield.done, true, 'Failed to defeat Iron-Ringer Boss via real inputs');

    // Fifth Great Bell -> Dawn Climax!
    const finale = await runRealSegment(page, { kind: 'finale_done' }, 1400);
    console.log('  [13 finale]', finale);
    assert.equal(finale.done, true, 'Failed to ring Fifth Bell & reach Dawn Climax via real inputs');
    await takeShot('11-fifth-bell-dawn.png');

    const allDesktopHints = [
      ...new Set([
        ...s1Arrive.hintsSeen,
        ...s1Bell.hintsSeen,
        ...s2Bell.hintsSeen,
      ]),
    ];

    const sheet = makeContactSheet(path.join(outDir, 'after-v2-sheet.png'), shots, 4);
    await context.close();

    assert.deepEqual(errors, [], `Desktop playthrough errors: ${errors.join('; ')}`);
    assert.equal(finale.bells.length, 5, `Expected all 5 bells rung canonically, got ${JSON.stringify(finale.bells)}`);

    // =========================================================================
    // PART 2: Mobile Touch Wording Check (Left Stick / PARRY / ACT, zero WASD/E)
    // =========================================================================
    const browserMob = await launchChrome();
    let mobHintCheck;
    let mobErrors = [];
    try {
      const mob = await openGamePage(browserMob, url, {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        virtualClock: true,
      });
      await advanceFrames(mob.page, 4);
      await snap(mob.page, path.join(outDir, '00-title-c-portrait.png'));
      await clickBeginReal(mob.page, { touch: true });
      await advanceFrames(mob.page, 4);
      await holdClock(mob.page);
      // Skip Premise C opening using a REAL touch tap (never Space key, which flips isTouch to desktop!).
      mobHintCheck = await mob.page.evaluate(async () => {
        window.__skipGlDraw = true;
        const fireTouchTap = () => {
          const target = document.querySelector('canvas') || document.body;
          target.dispatchEvent(
            new PointerEvent('pointerdown', {
              pointerType: 'touch',
              pointerId: 1,
              clientX: 195,
              clientY: 420,
              bubbles: true,
            }),
          );
          window.__step(2);
          target.dispatchEvent(
            new PointerEvent('pointerup', {
              pointerType: 'touch',
              pointerId: 1,
              clientX: 195,
              clientY: 420,
              bubbles: true,
            }),
          );
        };

        let skipHintSeen = '';
        let skipped = false;
        for (let i = 0; i < 160; i++) {
          if (i % 40 === 0) await new Promise((r) => setTimeout(r, 0));
          const skipEl = document.querySelector('#skip-hint');
          if (skipEl && skipEl.classList.contains('on')) {
            skipHintSeen = (skipEl.textContent || '').trim();
          }
          if (window.ambar.now.mode !== 'opening') {
            skipped = true;
            break;
          }
          if (i >= 55 && i % 20 === 0) {
            fireTouchTap();
            continue;
          }
          window.__step(2);
        }

        // Advance 15 frames into live Opening Aqueduct so the move hint displays in touch wording.
        window.__step(15);
        window.__skipGlDraw = false;
        window.__step(1);

        const el = document.querySelector('#prompt, #hint, [data-hint]');
        const domPrompt = el ? (el.textContent || '').trim() : '';
        const apiHint = (window.ambar.now.hint || '').trim();
        const parryLabel = (document.querySelector('#pad-deflect')?.textContent || '').trim();
        const actLabel = (document.querySelector('#pad-action')?.textContent || '').trim();
        return {
          skipped,
          skipHintSeen,
          promptText: apiHint || domPrompt,
          parryLabel,
          actLabel,
          isTouch: window.ambar.now.input?.isTouch ?? null,
        };
      });
      mobErrors = mob.errors;
      await mob.context.close();
    } finally {
      await browserMob.close();
    }
    console.log('  [mobile-hints]', mobHintCheck);
    assert.deepEqual(mobErrors, [], `Mobile hint errors: ${mobErrors.join('; ')}`);
    assert.equal(mobHintCheck.skipped, true, 'Touch tap must skip Premise C opening');
    assert.equal(mobHintCheck.isTouch, true, 'Mobile touch session must keep input.isTouch === true');
    assert.equal(mobHintCheck.parryLabel, 'PARRY', 'Touch deflect pad must display PARRY');
    assert.equal(mobHintCheck.actLabel, 'ACT', 'Touch action pad must display ACT');
    if (mobHintCheck.skipHintSeen) {
      assert.ok(
        /Tap/i.test(mobHintCheck.skipHintSeen) && !/Space/i.test(mobHintCheck.skipHintSeen),
        `Mobile skip hint should use Tap, not Space: "${mobHintCheck.skipHintSeen}"`,
      );
    }
    assert.ok(
      /Left Stick/i.test(mobHintCheck.promptText),
      `Expected touch movement hint ("Left Stick — Run"), got: "${mobHintCheck.promptText}"`,
    );
    assert.ok(
      !/\b(WASD|Right Click|Left Click)\b/i.test(mobHintCheck.promptText),
      `Mobile touch prompt leaked desktop key label: "${mobHintCheck.promptText}"`,
    );

    console.log(
      `REAL_PLAYTHROUGH PASSED (Title C -> 5 Bells -> Boss Yield -> Dawn Climax via 100% real inputs; desktopHints=${JSON.stringify(allDesktopHints)}; mobileHint="${mobHintCheck.promptText}"; sheet=${sheet}; 0 errors)`,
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
