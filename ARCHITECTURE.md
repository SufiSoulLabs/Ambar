# AMBAR — Architecture & Module Contracts

AMBAR is a standalone, zero-bundler, zero-CDN 3D browser action-adventure game in
`/home/antigravity/SufiSoulLabs/ambar`. Offline build/QA tools live strictly outside the
repository in `/home/antigravity/work-ambar`. `/home/antigravity/SufiSoulLabs/vesper` is
read-only and never modified.

---

## 1. Directory Layout & Import Map

```text
ambar/
  index.html               # Entry page with importmap -> ./vendor/three.module.min.js
  CREDITS.txt              # Complete runtime + offline build asset attribution
  ARCHITECTURE.md          # This contract specification
  vendor/                  # Three.js r180 ESM (zero CDN):
                           #   three.module.min.js, three.core.min.js,
                           #   GLTFLoader.js, BufferGeometryUtils.js, three-LICENSE.txt
  fonts/                   # display.woff2, text.woff2, calm.woff2 + SIL OFL 1.1 licenses
  engine/                  # Core runtime (owned by bootstrap):
                           #   sharp.js, loop.js, input.js, camera.js, sound.js, warn.js, keep.js
  render/                  # World geometry, gouache/woodblock shaders, water, weather, cloth
  actors/                  # Hero, movement, parkour, combat, enemies, Storm-Warden + packed GLB data
  story/                   # Opening viaduct, 5 bell rituals, dawn climax, score/ stems + manifest
  audio/                   # Procedural WebAudio cue definitions (cues.js) & offline verifier
  hero/                    # Offline Blender/Python build scripts & verification contact sheets
  docs/                    # VISUAL_RULES.md, DESIGN_BIBLE.md, RESEARCH_NOTES.md
  tests/                   # Automated Playwright + Node verification suite
```

Every HTML page that loads Three.js or `engine/` modules declares:

```html
<script type="importmap">
  { "imports": { "three": "./vendor/three.module.min.js" } }
</script>
```

---

## 2. Core Engine Contracts (`engine/`)

### `engine/sharp.js`
```js
import { makeSharp } from './engine/sharp.js';
const sharp = makeSharp(fullDpr, { start, low, step, cool });
```
- `sharp.idle(gapsSec)` — learns display beat from 14 quiet rAF ticks (respects 30Hz power-save).
- `sharp.due(ms)` -> `boolean` — continuously re-learns dynamic refresh (60↔120Hz) and gates renders to steady cadence.
- `sharp.tick(gapSec)` -> `number` — returns new pixel ratio when >12% frames are late (or drops to steady `every = 2|3`), else `0`.
- Getters: `sharp.now`, `sharp.every`, `sharp.beat`.

### `engine/loop.js`
```js
import { makeLoop } from './engine/loop.js';
const loop = makeLoop({
  gl,
  step: (dt) => {},                 // fixed 1/60s simulation tick
  draw: (dt, alpha, meta) => {},    // interpolated render; meta = { frozen, speed }
  size: (w, h, dpr) => {},
  seconds: 1 / 60,
});
await loop.start();
```
- `loop.freeze(sec)` — timed hitstop (`0.05–0.11s` on blows/deflects); keeps longest active freeze.
- `loop.pause(bool)` — boolean world-stop switch for held finisher/story panels (never expires on slow machines).
- `loop.slow(scale)` — time scale (`0.25–0.4` slow-mo, `1` normal).
- `loop.fit()` / `loop.stop()`
- `loop.now` -> `{ frames, time, sharp, every, speed, frozen, lastGap }`.

### `engine/input.js`
```js
import { makeInput } from './engine/input.js';
const input = makeInput({ area: gl.domElement, onLook: (dx, dy) => eye.turn(dx, dy) });
```
- Default bindings:
  - Move: `WASD` / `Arrow` keys + mobile `144px` left thumb stick
  - `jump`: `Space` + touch `JUMP` (`112px`, `24px` label)
  - `strike`: `LeftClick` / `KeyJ` + touch `HIT`
  - `deflect`: `RightClick` / `KeyK` + touch `PARRY`
  - `action`: `KeyE` / `ShiftLeft` / `ShiftRight` + touch `ACT` (Throw / Bell / Dash)
  - `reset`: `KeyR`
- Mouse pointerlock: ignores first `200ms` after `pointerlockchange` and spikes `> 320px`; suppresses `contextmenu` on `area`.
- Zero sticky keys: clears all `held` and buffered `hit` entries on `blur`, `visibilitychange` (hidden), and `input.on = false`.
- `input.move()` -> reused `{ x, y }` (`x` right, `y` forward, length `<= 1`).
- `input.take(action, freshMs = 250)` -> `boolean` (consumes buffered press once).
- `input.peek(action, freshMs = 250)` -> `boolean` (non-consuming check).
- `input.held` -> live boolean map per action id.
- `input.isTouch` -> live boolean getter updating dynamically between touch and keyboard/mouse input.
- `input.label(action)` -> device-aware control label (`move`, `jump`, `strike`, `deflect`, `action`, `skip`, `pause`).
- `input.setTouchVisible(visible, onlyButtonIds?)` — hide touch pad during cutscenes or keep a single ritual button on mobile.
- `input.clear()` / `input.dispose()`.

### `engine/camera.js`
```js
import { makeCamera } from './engine/camera.js';
const eye = makeCamera(cam, { ray: (from, dir, far) => hitDist, far: 4.8, up: 1.65 });
```
- `eye.turn(dx, dy)` — rotates `yaw`, clamps `pitch`.
- `eye.walk(moveVec)` -> reused `THREE.Vector3` ground XZ direction from camera yaw.
- `eye.setDuel(heroPos, enemyPos, weight)` — smoothly orbits toward a ~42° side angle and biases look-target between fighters so the hero's back never obscures strikes/deflects (passes `null` or `0` to release). Always wall-collided via `ray`.
- `eye.setShot(pos, target, fov, { snap, rate })` / `eye.clearShot({ snap })` — cinematic override for opening, bells, and dawn climax.
- `eye.shake(amount)` — quadratic trauma shake (disabled when `prefers-reduced-motion: reduce`).
- `eye.pulseFov(deltaDeg, holdSec = 0.08, recoverSec = 0.16)` — damped FOV recoil punch (e.g. `-2.5°` deflect, `+3.5°` throw; auto-disabled under reduced motion).
- `eye.setCalm(flag)` — dynamically toggles reduced-motion camera behavior (shake + FOV pulse).
- `eye.setFov(fov)` / `eye.cut()` (instant snap after teleports).
- `eye.follow(heroPos, heroVel, dt)` — zero per-frame allocations; auto-biases portrait screens (`aspect < 0.75`) back `+1.25m` and lower-aimed so Kavi sits cleanly in the upper-middle third above lower-30% touch buttons.
- `eye.now` -> `{ yaw, pitch, dist, fov, aspect, pos: [x,y,z], target: [x,y,z], duelWeight, pulseFov, mode }`.

### `engine/sound.js`
```js
import { makeSound } from './engine/sound.js';
const sound = makeSound({
  cues,                 // from audio/cues.js
  beds,                 // optional continuous bed factories (e.g. rain_bed)
  songs: { manifest: './story/score/manifest.json' },
  maxPolyphony: 12,
  defaultCooldown: 0.045,
  cooldowns: { step_stone: 0.16, step_water: 0.16, enemy_warn: 0.25 },
});
```
- `sound.start()` — call inside the first user click/tap/key gesture.
- Music stems (`calm`, `flow`, `duel`, `boss`, `dawn`):
  - `manifest.json` schema: `{ bars, pad, bpm, layers: { calm, flow, duel, boss, dawn }, loud?: { ... } }`.
  - `sound.layer(name, enabled, { immediate })` — bar-synced crossfade.
  - `sound.setMood({ duelHeat, flowSpeed, boss, dawn })` — hysteresis controller (`duel` on `>0.62`, off `<0.34`, `4s` cooldown; `flow` on `>0.55`, off `<0.25`, `2.5s` cooldown).
  - `sound.duck(depth, holdSec, recoverSec)` — brief impact ducking.
  - `sound.silence(durationSec = 1.4, fadeOutSec = 0.04)` / `sound.restoreMusic(fadeInSec)` — hard silence before the Fifth Bell dawn burst.
- Procedural cues (`audio/cues.js`):
  - Signature: `cues[name](kit, opts)` where `kit = { t, ctx, out, noise, hz, vary, tone, hiss, track }`.
  - `sound.play(name, opts)` — `opts` may be a gain number or `{ gain, pan, priority, force, cooldown, bell, ... }`. Enforces per-cue cooldown and `maxPolyphony` cap (stealing lowest-priority voice or dropping to prevent clipping).
  - `sound.setBed(name, level, opts)` — initializes and updates continuous ambient beds (`rain_bed` modulated by `1 - uWeather`). Factory signature: `({ ctx, noise, out, t }, opts) => ({ update(level, opts) })` (works whether registered in `beds` or `cues`).
- `sound.toggle()` -> `boolean`; `sound.now` -> `{ state, started, on, songsReady, silenced, bar, activeVoices, droppedCues, layers }`.

### `engine/warn.js`
```js
import { makeWarn } from './engine/warn.js';
const warn = makeWarn({ cam, onNew: (side) => sound.play('enemy_warn', { pan: side }) });
```
- `warn.show(threats, dt)` — `threats` is an array of `{ key, p: THREE.Vector3, heat: 0..1 }`. Off-screen threats render an amber arrow (`#e8962a`) outlined in Moebius ink (`#182032`) that snaps bright gold/white (`#fff5d1`) once `heat >= 0.72` (deflect-flash cue).
- `warn.has(key)` / `warn.inView(pos, edge)` / `warn.clear()` / `warn.dispose()`.

### `engine/keep.js`
```js
import { makeAmbarKeep } from './engine/keep.js';
const keep = makeAmbarKeep();
```
- Versioned (`v: 1`) `localStorage` payload:
  ```json
  {
    "sanctuary": "sanctuary-1",
    "bells": ["bell-1"],
    "weather": 0.25,
    "spawn": [0, 2.0, -12.0],
    "yaw": 0,
    "wardenDefeated": false,
    "updatedAt": 1735170000000
  }
  ```
- `keep.get()` -> validated record or `null` (safe under private browsing & corrupt JSON).
- `keep.saveSafe(state, { force, throttleMs })` — refuses to overwrite `spawn` while `grounded === false`, `inCombatBlow === true`, or `inCutscene === true` (retains last safe grounded checkpoint).
- `keep.bindLifecycle(getState)` — flushes on `pagehide` and `visibilitychange` (hidden).
- `keep.describe(saved)` — plain-English resume string for the title screen.
- `keep.clear()` — resets on Replay.

---

## 3. Cross-Subsystem Contracts (`render/`, `actors/`, `story/`)

### Shared Shader Uniforms (`render/look.js`)
Every stylized world, actor, water, and cloth material shares one uniform object updated once per rendered frame **after** `eye.follow(...)` (so `uEye` never lags the camera):
- `uTime`: elapsed render seconds
- `uWeather`: `0.00` (heavy monsoon) → `0.25` (Bell I) → `0.50` (Bell II) → `0.75` (Bell III) → `0.88` (Bell IV) → `1.00` (Bell V dawn gold)
- `uSnap`: `0.0` (normal painterly gouache) → `1.0` (stark black-and-gold woodblock freeze flash)
- `uHeroPos`: `THREE.Vector3` (drives background-quietening aura `1.2–3.3m` behind hero)
- `uSunDir`: normalized `THREE.Vector3` (light-driven stepped sandstone values & hatching)
- `uEye`: `THREE.Vector3` copied from `cam.position` every draw

### World Collision & Spatial Queries (`render/world.js`)
`makeWorld(scene, look)` returns a single query interface consumed by `engine/camera.js` and `actors/`:
- `raycast(from, dir, far)` -> `number` (nearest solid wall/floor hit distance, or `far`; zero allocations)
- `sampleGround(x, y, z)` -> `{ y, normal, surface: 'stone' | 'water' | 'wood' | 'void', sanctuary }`
- `collideHorizontal(pos, radius, height)` -> pushes `pos` cleanly out of walls/pillars + returns `{ hit, normal, wallId }`
- `findVault(pos, forward)` -> `null | { edgeY, overZ, normal, width, styleHint, kind }` (for palm-to-edge auto-vault alignment)
- `findWallRun(pos, forward, vel)` -> `null | { normal, wallId, height }`
- `findHazard(pos, dir, maxDist)` -> `null | { id, kind: 'jali' | 'pillar' | 'ringout', pos, normal, radius, broken }`
- `breakHazard(id, impulseDir)` — shatters jali screen / triggers pillar dust / water plume
- `getThermal(pos)` -> `number` (upward wind-glide lift in `m/s²`, `0` outside thermals)
- `getBells()` -> array of `{ id: 'bell-1'..'bell-5', index: 0..4, sanctuary, pos, rung }`
- `sanctuaryAt(pos)` -> `'opening' | 'sanctuary-1'..'sanctuary-5'`
- `spawns` -> map of sanctuary ID → `{ pos: [x, y, z], yaw }`

### Actor & Combat Loop (`actors/`)
- **Interpolation rule:** Every moving actor stores `prevPos` and `pos`. `step(dt)` updates `prevPos.copy(pos)` then integrates `pos`. `draw(dt, alpha)` renders at `lerp(prevPos, pos, alpha)` (snapped immediately on hit contact so freeze frames never lag behind impact).
- **Hero (`actors/hero.js`):** loads `hero-data.js` (close-ups) and `hero-lite.js` (gameplay + outlines + water reflection), attaches cloth sash (`render/cloth.js`), exposes `state`, `grounded`, `inCombatBlow`, `setClip(name, opts)`, `snapToContact(pos)`.
- **Parkour (`actors/parkour.js` & `actors/movement.js`):** reads `input`, `eye.walk(...)`, `world`, runs coyote (`0.12s`), jump buffer (`0.25s`), auto-vault, wall-run/backflip, dive-roll, wind-glide, and vault-into-flying-kick transitions.
- **Combat (`actors/combat.js`, `actors/enemies.js`, `actors/warden.js`):**
  - Enforces fair crowd turn-taking (`max 2 active attackers`, `0.55s` stagger).
  - Feeds active off-screen telegraphs into `warn.show(...)` and active melee target into `eye.setDuel(hero.pos, enemy.pos, weight)`.
  - Calls `loop.freeze(...)`, `eye.shake(...)`, `look.triggerSnap(...)`, `sound.play(...)`, `sound.duck()`.
  - Synchronizes 2-person throws by locking thrown enemy wrist to hero hand bone every rendered frame.

### Story & Rituals (`story/`)
- `story/opening.js`: playable 10-second collapsing aqueduct sprint & chasm leap straight into Sanctuary I.
- `story/bells.js`: handles palm-strike bell ritual on `bell-1`..`bell-5`, increments `uWeather` (`0.25` per bell), updates `keep.saveSafe(...)`, calls `eye.setShot(...)` briefly then hands control right back.
- `story/finale.js`: coordinates Fifth Bell `1.4s` hard silence (`sound.silence(1.4)`), dawn burst (`sound.setMood({ dawn: true })`), white cranes rising across all terraces, and clean Replay reset (`keep.clear()`).

---

## 4. `window.ambar` Live Telemetry & Playwright QA Interface

Mounted by the main bootstrap (`main.js`). **Never wrap `window.ambar` with `Object.assign`**, which flattens live getters into stale snapshots.

```js
window.ambar = {
  // Read-only live telemetry (always computed fresh on access)
  get now() {
    return {
      ready,            // boolean: assets & shaders warmed, playable
      started,          // boolean: title dismissed
      mode,             // 'title' | 'opening' | 'play' | 'bell' | 'boss' | 'climax' | 'done'
      sanctuary,        // 'opening' | 'sanctuary-1'..'sanctuary-5'
      bells,            // string[] e.g. ['bell-1', 'bell-2']
      weather,          // number 0..1
      snap,             // number 0..1 woodblock flash
      hero: {
        x, y, z, vx, vy, vz, yaw,
        grounded, state, clip,
        hp, maxHp, posture, combo, deflectWindow, airborneSec,
      },
      enemies,          // [{ id, kind, x, y, z, hp, posture, state, telegraphHeat, alive }]
      boss,             // null | { phase, hp, maxHp, posture, state, adaptedMove, maskCrack }
      camera: eye.now,  // { yaw, pitch, dist, fov, duelWeight, mode }
      loop: loop.now,   // { frames, time, sharp, every, speed, frozen, lastGap }
      sound: sound.now, // { state, started, on, songsReady, silenced, bar, activeVoices, droppedCues, layers }
      counters: {
        strikes, deflects, throws, envKOs, vaults, wallRuns, glides, bellsRung, hitsTaken,
      },
    };
  },

  // Deterministic QA placement & state hooks for Playwright suites (never called by normal play)
  qa: {
    start(),                              // dismiss title & start audio/input
    place(x, y, z, yaw = 0),              // ground-place hero & eye.cut()
    gotoSanctuary(id, opts = {}),         // arrive in full canonical sanctuary state (bells, weather, enemies)
    spawnEnemy(kind, x, y, z),            // 'ash_runner' | 'bronze_warden' | 'gale_leaper' | 'storm_warden'
    clearEnemies(),
    setWeather(u),                        // clamp 0..1
    triggerSnap(sec = 0.14),              // inspect woodblock ink-snap pass
    setShot(pos, target, fov),            // fixed camera for tour.js
    clearShot(),
    triggerBell(bellId),                  // run canonical bell ritual
    startFinale(),                        // start Sanctuary V dawn climax in canonical state
    save(),                               // force-flush keep.js
    clearSave(),                          // clear localStorage save
  },
};
```

---

## 5. External Tooling & Headless QA Launch Contract

All external tooling lives in `/home/antigravity/work-ambar/`:
- **Python 3.13 + Blender (`bpy`):** `/home/antigravity/work-ambar/py/bin/python`
- **MakeHuman CC0 (`anny==0.6.2`):**
  - MPFB2 data: `/home/antigravity/work-ambar/anny/anny/data/mpfb2`
  - FaceUnits: `/home/antigravity/work-ambar/anny/anny/data/faceunits01/targets/faceunits`
- **Node packages:** `/home/antigravity/work-ambar/node_modules/{meshoptimizer,playwright}`
- **System tools:** `ffmpeg` on `PATH`, `/usr/bin/google-chrome` for headless Playwright.

Standard Playwright WebGL2 launch (zero Chromium re-download, fast SwiftShader, stubbed pointer lock):

```js
const { chromium } = require('/home/antigravity/work-ambar/node_modules/playwright');
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
  ],
});
// In every test page before navigation:
await page.addInitScript(() => {
  Element.prototype.requestPointerLock = () => Promise.resolve();
});
```

---

## 6. Standing Engineering Invariants

1. **Zero per-frame allocations** in `camera.js`, `warn.js`, `input.js`, `cloth.js`, and `world.js` hot paths.
2. **Never use frame-count decay** — every smoothing/decay uses `1 - Math.exp(-rate * dt)`.
3. **Never schedule heavy periodic bursts** (shadow map rebuilds, sorting, shader compiles) on a single frame; warm all shaders unseen on the title screen before first play.
4. **Keep `uEye` synced** with `cam.position` after every camera move/cut so toon/gouache rim & skin lighting never drifts.
5. **Honor `prefers-reduced-motion: reduce`** in camera shake, duel framing intensity, and woodblock snap flashes.
