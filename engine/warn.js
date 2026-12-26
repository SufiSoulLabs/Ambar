// Off-screen attack telegraph arrow around the viewport center.
// Reads warm amber during wind-up, then snaps bright gold/white when heat crosses
// the deflect-flash threshold so the player can read parry timing even from behind.
//
// Usage:
//   const warn = makeWarn({ cam, onNew: side => sound.play('enemy_warn', { pan: side }) });
//   // each frame:
//   warn.show([{ key: enemy.id, p: enemy.pos, heat: 0..1 }], dt);

import * as THREE from 'three';

export function makeWarn({
  cam,
  most = 2,
  wide = 0.34,
  tall = 0.37,
  hot = 0.72,
  colour = '#e8962a',
  ready = '#fff5d1',
  ink = '#182032',
  onNew = () => {},
}) {
  const scratch = new THREE.Vector3();
  const marks = [];
  const known = new Map();
  let clock = 0;

  const style = document.createElement('style');
  style.textContent = [
    '.ambar-warn{position:fixed;left:0;top:0;width:88px;height:60px;margin:-30px 0 0 -44px;',
    'z-index:12;pointer-events:none;opacity:0;will-change:transform}',
    `.ambar-warn path{fill:${colour};stroke:${ink};stroke-width:5;stroke-linejoin:miter;paint-order:stroke}`,
    `.ambar-warn.hot path{fill:${ready};stroke:${ink};stroke-width:5.5}`,
  ].join('');
  document.head.prepend(style);

  const svgMarkup =
    '<svg viewBox="0 0 88 60" width="88" height="60">' +
    '<path d="M12 54L24 34L34 40L44 4L54 40L64 34L76 54L44 46Z"/>' +
    '</svg>';

  for (let i = 0; i < most; i++) {
    const el = document.createElement('div');
    el.className = 'ambar-warn';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = svgMarkup;
    document.body.append(el);
    marks.push(el);
  }

  function inView(worldPos, edge = 1) {
    scratch.copy(worldPos).project(cam);
    return (
      scratch.z < 1 &&
      scratch.z > -1 &&
      Math.abs(scratch.x) < edge &&
      Math.abs(scratch.y) < edge
    );
  }

  function screenAngle(worldPos) {
    scratch.copy(worldPos).applyMatrix4(cam.matrixWorldInverse);
    const len = Math.hypot(scratch.x, scratch.y, scratch.z);
    // Threats in front map to their screen bearing; threats behind point downward.
    const behind = Math.min(1, Math.max(0, scratch.z / (len * 0.35 + 0.001)));
    const vertical = scratch.y * (1 - behind) - Math.abs(scratch.z) * behind;
    return Math.atan2(scratch.x, vertical);
  }

  function clear() {
    known.clear();
    for (let i = 0; i < marks.length; i++) {
      marks[i].style.opacity = '0';
      marks[i].classList.remove('hot');
    }
  }

  return {
    inView,
    clear,
    has(key) {
      return Boolean(known.get(key)?.on);
    },

    show(threats, dt) {
      clock += dt;
      for (const entry of known.values()) {
        entry.live = false;
      }

      for (let i = 0; i < threats.length; i++) {
        const threat = threats[i];
        let entry = known.get(threat.key);
        if (!entry) {
          entry = { on: false, heat: 0, hold: 0, angle: 0, age: 0, live: false };
          known.set(threat.key, entry);
        }

        // Hysteresis edge (0.9 vs 1.0) prevents flicker right on the viewport border.
        const offscreen = !inView(threat.p, entry.on ? 0.9 : 1);
        entry.live = offscreen;
        entry.heat = threat.heat;

        if (offscreen) {
          const targetAngle = screenAngle(threat.p);
          if (!entry.on) {
            entry.on = true;
            entry.angle = targetAngle;
            entry.age = 0;
            onNew(Math.sin(targetAngle), threat);
          } else {
            const delta = Math.atan2(
              Math.sin(targetAngle - entry.angle),
              Math.cos(targetAngle - entry.angle),
            );
            entry.angle += delta * (1 - Math.exp(-14 * dt));
          }
          entry.hold = 0.12;
        }
      }

      for (const [key, entry] of known) {
        entry.age += dt;
        if (!entry.live) {
          entry.hold -= dt;
          if (entry.hold <= 0) known.delete(key);
        }
      }

      const active = [...known.values()]
        .filter((e) => e.on)
        .sort((a, b) => b.heat - a.heat)
        .slice(0, most);

      const pulse = Math.floor(clock * 14) % 2;
      const w = globalThis.innerWidth || 1;
      const h = globalThis.innerHeight || 1;
      const rx = Math.min(w * wide, h * 0.72);

      for (let i = 0; i < marks.length; i++) {
        const el = marks[i];
        const entry = active[i];
        if (!entry) {
          el.style.opacity = '0';
          continue;
        }

        const isHot = entry.heat >= hot;
        const popScale = entry.age < 0.09 ? 1.32 : 1;
        const hotBoost = isHot ? 1.12 + pulse * 0.1 : 1 + pulse * 0.05;
        const scale = (0.78 + entry.heat * 0.5) * popScale * hotBoost;

        const cosA = Math.cos(entry.angle);
        const sinA = Math.sin(entry.angle);
        const x = w * 0.5 + sinA * rx;
        const y = h * 0.5 - cosA * h * (cosA > 0 ? tall * 0.72 : tall);

        el.style.opacity = '1';
        el.classList.toggle('hot', isHot);
        el.style.transform =
          `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) ` +
          `rotate(${entry.angle.toFixed(3)}rad) scale(${scale.toFixed(2)})`;
      }
    },

    dispose() {
      clear();
      for (const el of marks) el.remove();
      style.remove();
    },
  };
}
