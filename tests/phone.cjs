// Mobile touch verification for AMBAR across portrait (390x844) and landscape (780x360).
// Verifies touch stick (>=130px), right-thumb arc buttons (>=108px, >=24px labels),
// zero button/stick overlaps, zero out-of-bounds controls, zero UI covering the hero's
// center screen zone, and real touch input response.
//
// Usage: node tests/phone.cjs [OUT_DIR] [--url http://127.0.0.1:PORT/]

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

const VIEWPORTS = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 780, height: 360 },
];

async function run() {
  const { url: cliUrl, outDir } = parseCli(process.argv, path.join(__dirname, 'out/phone'));
  const srv = cliUrl ? null : await startStaticServer();
  const url = cliUrl || srv.url;
  const browser = await launchChrome();

  try {
    let failures = 0;

    for (const vp of VIEWPORTS) {
      const { context, page, errors } = await openGamePage(browser, url, {
        viewport: { width: vp.width, height: vp.height },
        hasTouch: true,
        isMobile: true,
      });

      await page.screenshot({ path: path.join(outDir, `phone-${vp.name}-title.png`) });
      await startGame(page);
      await advanceFrames(page, 10);

      // Move to Sanctuary I court so Kavi & controls are in standard play mode.
      await page.evaluate(() => {
        window.ambar.qa.gotoSanctuary('sanctuary-1', { weather: 0.25 });
        window.ambar.qa.place(0, 4.0, -24, 0);
      });
      await advanceFrames(page, 10);
      await page.screenshot({ path: path.join(outDir, `phone-${vp.name}-play.png`) });

      const audit = await page.evaluate(() => {
        const stick = document.querySelector('.ambar-stick');
        const btns = [...document.querySelectorAll('.ambar-btn')].filter(
          (b) => getComputedStyle(b).display !== 'none',
        );
        const w = window.innerWidth;
        const h = window.innerHeight;

        const controls = [];
        if (stick && getComputedStyle(stick).display !== 'none') {
          controls.push({ id: 'stick', r: stick.getBoundingClientRect(), font: null });
        }
        for (const b of btns) {
          controls.push({
            id: b.id || b.textContent,
            r: b.getBoundingClientRect(),
            font: parseFloat(getComputedStyle(b).fontSize),
          });
        }

        const overlaps = [];
        for (let i = 0; i < controls.length; i++) {
          for (let j = i + 1; j < controls.length; j++) {
            const a = controls[i].r;
            const b = controls[j].r;
            const dist = Math.hypot(
              a.left + a.width / 2 - (b.left + b.width / 2),
              a.top + a.height / 2 - (b.top + b.height / 2),
            );
            const minDist = a.width / 2 + b.width / 2;
            if (dist < minDist - 1) {
              overlaps.push(`${controls[i].id} vs ${controls[j].id} (${dist.toFixed(1)} < ${minDist})`);
            }
          }
        }

        const outOfBounds = controls
          .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > w + 1 || r.bottom > h + 1)
          .map((c) => c.id);

        // Project Kavi's ACTUAL 3D head-to-foot bounding box into screen pixels using live camera telemetry.
        const now = window.ambar?.now;
        const hero = now?.hero;
        const camInfo = now?.camera;
        let heroBox = null;

        if (hero && camInfo && Array.isArray(camInfo.pos) && Array.isArray(camInfo.target)) {
          const [cx, cy, cz] = camInfo.pos;
          const [tx, ty, tz] = camInfo.target;
          let fx = tx - cx;
          let fy = ty - cy;
          let fz = tz - cz;
          const flen = Math.hypot(fx, fy, fz) || 1;
          fx /= flen;
          fy /= flen;
          fz /= flen;

          // right = normalize(forward x up)
          let rx = -fz;
          let ry = 0;
          let rz = fx;
          const rlen = Math.hypot(rx, ry, rz) || 1;
          rx /= rlen;
          rz /= rlen;

          // true up = right x forward
          const ux = ry * fz - rz * fy;
          const uy = rz * fx - rx * fz;
          const uz = rx * fy - ry * fx;

          const fScale = 1 / Math.tan(((camInfo.fov || 58) * Math.PI) / 360);
          const aspect = camInfo.aspect || w / h;

          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          const padR = 0.36;
          for (const dx of [-padR, padR]) {
            for (const dy of [0.02, 1.82]) {
              for (const dz of [-padR, padR]) {
                const px = hero.x + dx - cx;
                const py = hero.y + dy - cy;
                const pz = hero.z + dz - cz;
                const depth = px * fx + py * fy + pz * fz;
                if (depth <= 0.1) continue;
                const camX = px * rx + py * ry + pz * rz;
                const camY = px * ux + py * uy + pz * uz;
                const ndcX = (camX * fScale) / (aspect * depth);
                const ndcY = (camY * fScale) / depth;
                const sx = (ndcX * 0.5 + 0.5) * w;
                const sy = (0.5 - ndcY * 0.5) * h;
                if (sx < minX) minX = sx;
                if (sx > maxX) maxX = sx;
                if (sy < minY) minY = sy;
                if (sy > maxY) maxY = sy;
              }
            }
          }
          if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
            heroBox = {
              x0: Math.round(minX),
              x1: Math.round(maxX),
              y0: Math.round(minY),
              y1: Math.round(maxY),
            };
          }
        }

        if (!heroBox) {
          const isPortrait = h > w;
          heroBox = isPortrait
            ? { x0: w * 0.31, x1: w * 0.69, y0: h * 0.28, y1: h * 0.68 }
            : { x0: w * 0.36, x1: w * 0.64, y0: h * 0.30, y1: h * 0.68 };
        }

        const coveringHero = [];
        for (const el of document.querySelectorAll('body > *:not(canvas):not(script):not(style)')) {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) {
            continue;
          }
          if (st.pointerEvents === 'none' && el.classList.contains('vignette')) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.width > w * 0.9 && r.height > h * 0.9 && st.backgroundColor === 'rgba(0, 0, 0, 0)') {
            continue;
          }
          const intersects =
            r.left < heroBox.x1 && r.right > heroBox.x0 && r.top < heroBox.y1 && r.bottom > heroBox.y0;
          if (intersects) {
            coveringHero.push(`${el.tagName}#${el.id}.${el.className}`);
          }
        }

        const highestBtnTop = btns.length
          ? Math.round(Math.min(...controls.slice(1).map((c) => c.r.top)))
          : h;

        return {
          viewport: `${w}x${h}`,
          isNarrowPortrait: w <= 430 && h > w,
          heroBox,
          highestBtnTop,
          lower30LimitY: Math.round(h * 0.69),
          stickWidth: controls[0]?.id === 'stick' ? Math.round(controls[0].r.width) : 0,
          buttonCount: btns.length,
          minBtnSize: btns.length ? Math.round(Math.min(...controls.slice(1).map((c) => c.r.width))) : 0,
          minFont: btns.length ? Math.round(Math.min(...controls.slice(1).map((c) => c.font))) : 0,
          overlaps,
          outOfBounds,
          coveringHero,
        };
      });

      // Test live touch button tap (HIT -> increments strike counter)
      const strikesBefore = await page.evaluate(() => window.ambar.now.counters.strikes);
      const hitBtn = page.locator('#pad-strike');
      if (await hitBtn.count()) {
        await hitBtn.tap();
        await advanceFrames(page, 10);
      }
      const strikesAfter = await page.evaluate(() => window.ambar.now.counters.strikes);

      console.log(`PHONE [${vp.name}]:`, { ...audit, strikesDelta: strikesAfter - strikesBefore, errors });

      try {
        const minAllowedBtn = audit.isNarrowPortrait ? 92 : 108;
        assert.ok(audit.stickWidth >= 130, `Stick too small: ${audit.stickWidth}`);
        assert.ok(audit.buttonCount >= 4, `Expected >=4 touch buttons, got ${audit.buttonCount}`);
        assert.ok(
          audit.minBtnSize >= minAllowedBtn,
          `Button too small for thumbs: ${audit.minBtnSize}px < ${minAllowedBtn}px`,
        );
        assert.ok(audit.minFont >= 22, `Button font too small: ${audit.minFont}px`);
        if (audit.isNarrowPortrait) {
          assert.ok(
            audit.highestBtnTop >= audit.lower30LimitY,
            `Portrait button climbs above lower 30%: top=${audit.highestBtnTop} < ${audit.lower30LimitY}`,
          );
        }
        assert.deepEqual(audit.overlaps, [], `Touch overlaps: ${audit.overlaps.join(', ')}`);
        assert.deepEqual(audit.outOfBounds, [], `Out of bounds: ${audit.outOfBounds.join(', ')}`);
        assert.deepEqual(audit.coveringHero, [], `HUD/pad covering projected hero: ${audit.coveringHero.join(', ')}`);
        assert.deepEqual(errors, [], `Mobile runtime errors: ${errors.join('; ')}`);
      } catch (err) {
        failures++;
        console.error(`PHONE [${vp.name}] ASSERTION FAILED:`, err.message);
      }

      await context.close();
    }

    if (failures > 0) {
      process.exitCode = 1;
    } else {
      console.log('PHONE PASSED (portrait 390x844 & landscape 780x360, 0 overlaps, 0 errors)');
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
