# AMBAR — Distilled Research Notes & Pitfall Prevention

High-leverage engineering, visual, and game-design lessons distilled from Vesper's read-only handbook (`game-floor/references/`), proven `library/` guides, `hunt.md`, and targeted external research — translated into exact rules AMBAR applies on day one.

---

## 1. Pitfalls from `owner.md` & `graveyard.md` AMBAR Must Never Repeat

| Vesper Failure / Owner Verdict | Root Cause Found in Vesper | AMBAR Structural Prevention (Day One) |
|---|---|---|
| **"The hands do little"** *(Vesper's #1 soft spot in `from-zero.md`)* | Holding one drain button 9× carried the whole game; meaning wasn't in manual player skill | Put all meaning into **hands-on martial arts + flow parkour**: timed `0.22 s` forearm deflects, vault-into-flying-kick guard breaks, and directional 2-person environmental throws |
| **"Messy" / "Unclear"** *(multi-style rendering buried in `graveyard.md`)* | Mixing multiple conflicting rendering styles simultaneously on screen | **One coherent painterly gouache world** at all times; Kurosawa woodblock snap (`uSnap`) fires strictly as a `0.07–0.18 s` impact flash, never mixed continuously |
| **"You've just made it vague"** *(brush filter buried)* | Post-processing blur applied over 3D geometry | **Zero blur filters.** Painterly = 3 crisp sun-keyed gouache value bands + world-locked hatching + clean edges |
| **"Just shapes" / "Blocky" / "Plain blocks"** | Raw primitive boxes for buildings & ball-and-tube actors | MakeHuman CC0 (`anny`) human mesh at **7.4 heads** + articulated stepwell kit (zig-zag treads, chamfered capitals, arched galleries, teak jali screens, grounded contact AO) |
| **"Villain" / "Too cute" face** | Low brows, slit eyes, smirk (villain); oversized 6.4-head skull & round cheeks (cute) | **7.4-head adult build**, smooth egg-normal face shading (zero harsh crease shadows), level focused brows, warm dark eyes, strong jaw — judged both close-up AND at 160 px |
| **"Slightly feminine poses"** | Tilted fashion hips, feet on one line, `Walk_Formal_Loop` catwalk, pointed toes | **Level hips**, shoulder-width stance, straight back, **`Walk_Loop` with `5°` outward feet (`APART`)**, half-closed hands (`hands.json` recorded grips, `10.5%` height, palms facing thighs) |
| **"Weird" landing / poses** | Shin intersected chest by `78 mm`; invented blows & fingers | **Recorded human mocap** (`fights.json`, `parkour.json`, `universal-1/2.glb`, `hands.json`) + mandatory `touch.py` capsule overlap gate (**`0 mm` overlap** across all hero/boss clips!) |
| **Boss `2.3×` giant ruined combat cameras** | Every punch hit his belt; 2 rounds of camera hacks couldn't fix scale | **Storm-Warden is `1.0×` exact hero height** (`1.80 m`) on the same martial skeleton; reads as boss via faster cadence, distinct charcoal-verdigris silhouette, cracking mask, and adaptive AI |
| **"Erratic and random" HUD counters** | 9 corner icons → 9 sky stars; needed a legend | **Zero HUD counters.** Bell progress lives strictly in `uWeather` sky, sunlight, water reflection, and acoustic resonance |
| **"Boring" quiet title screen** | Made the title calm because the world was calm | **First page is as loud as the best moment:** full-bleed dramatic wet monsoon aqueduct overlooking the vast stepwell & Great Bell Spire; single bold action straight into playable motion |
| **"Lags / stutters"** on real phones & WebGL | Alternating-frame mirror reflection; full-map shadow redraw every 12 m; first-hit shader compile freeze (`0.9 s`); `78 px` tiny mobile buttons | Draw half/0.32× planar mirror **every frame**; **9-slice amortized** texel-snapped shadows; `ready()` unseen warm-up draw on title; `sharp.js` steady 60/30fps pacing; **`112 px` thumb buttons & `24 px` labels** |
| **Clothes tore at play distance** | Naive mesh decimation crossed material/colour seams | Use **`meshoptimizer` seam-preserving LOD** (`lite.mjs`, ~24k tris) + sewn 3D piping geometry (`costume.py`), and always judge the `lite` mesh at real gameplay distance |
| **Ghost inputs, stuck resets, silent audio** | Listeners on canvas instead of `window`; state surviving Replay; SFX quieter than music (`-50` vs `-28 dB`) | Release listeners on `window` + `blur`/`touchcancel` clear; Replay tested twice end-to-end (`play.cjs`); audio verified via `soundlevels.mjs` + `180 Hz` phone high-pass check |

---

## 2. Proven Techniques Adopted from Vesper `library/` & `hunt.md`

### Rendering, Shaders & Visual Polish (`threejs-ops`, `picture-polish`, `highest-bar/look`, `highest-bar/lighting`, `aesthetic`, `anti-slop`)
- **Background-Quietening Aura (`quiet()` from `painting/look.js`):** Suppresses wall detail `1.2–3.3 m` directly behind Kavi (only behind him, never in front) so he survives `value.py` greyscale 160 px thumbnails even in front of hyper-detailed Chand Baori staircases.
- **Line-to-Eye Figure Lighting (`highest-bar/lighting`):** Under wide lenses (`FOV 62°`), blend world sun with per-figure `cross(up, toEye)` fill so fighters near frame edges keep clean lit/shade modeling and never collapse into black silhouettes.
- **9-Tap Curved-then-Cut Shadows (`painting/look.js`):** B-spline 3×3 filter re-cut via `smoothstep(0.40, 0.60, lit)` eliminates shadow stair-stepping without soft muddy gradients.
- **Travelling Wind Fronts (`Papertrails` via `toolbox.md` / `AIR` in `look.js`):** Compute wind gusts deterministically from `(world.xz, uTime)` with zero allocations; assign `loose` vertex attribute **only** to banners, cloth, and reeds (running wind on masonry cost `8%` frame time in Vesper).
- **Oblique Near-Plane Planar Reflection (`painting/look.js` + Three.js WebGL2):** Modify reflected camera's projection matrix row 3 with the clipped water plane (`y = H - 0.02`) so geometry below the basin never leaks into reflections; hide fine trim/particles and swap to `hero-lite.js` inside the mirror pass (~5% total cost!).
- **Band-Limiting Thin Masonry Relief (`highest-bar/look` + `stylised-rendering.md`):** Fade procedural riser lines, carving grooves, and hatching using `fwidth()` screen derivatives; never widen opaque edges or use screen-space dithering (both worsen crawl).
- **Fixed Light Pool + Zero-Allocation Hot Loops (`threejs-ops/render-pipeline.md`, `phones.md`):** Pre-create all dynamic point lights at boot (`intensity = 0`, never toggle `.visible`); zero `new Vector3()` or array allocations inside per-frame ticks/camera rays (`3×` faster camera occlusion in Vesper).

### Movement, Camera & Combat Feel (`bodies-and-fights.md`, `gamedev-craft`, `code-only-games`, `developer-talks`, `highest-bar/game-feel`, `hunt.md`)
- **Insomniac Invisible Help (`Sheahan GDC 2019` via `lessons.md`):** Edge corner-slip (`0.55 m`) and auto-mantle forgiveness cut dead stops by `87%` (`39 → 5` in Vesper's `courier.mjs`), strictly gated to the player's active travel direction and stripped of excess vertical velocity upon clearing a lip.
- **Palm-to-Edge Vault Alignment (`TRICKS` + `grab` in `painting/game.js`):** Match the clip's recorded hand-touch timestamp (`at` in `parkour.json`) to predicted arrival time, then smoothly lift/drop root height over `0.20 s` in / `0.33 s` out so hands visibly plant on stone edges.
- **Ground-Skim Gliding (`wind-glider` in `hunt.md`):** Gliding `0.9–2.4 m` above ground/water rewards daring low lines with `+4.5 m/s` speed carry and water spray — turning traversal itself into expressive play.
- **Contact-Frame Snap & Hitstop Law (`code-only-games/recipes.md`, `bodies-and-fights.md`, `highest-bar/game-feel`):**
  1. Bring attacker physically to contact (`gap = 1.25 m`, `HIT_AT = 0.125 s`) and update rendered position on the exact hit frame.
  2. Snap victim immediately (`snap()`, zero blend) to directional hurt pose *before* hitstop freezes simulation.
  3. Hitstop pauses **simulation (`4%` timescale, never `dt = 0`)**, never render/camera/UI, capped at `0.05–0.11 s` with a cooldown so rapid hits never feel like lag.
  4. Move duel camera `25°` side-angled (`setDuel`) and pull back `+2.2 m` during `PAIR` throws so Kavi's back never hides punches or blocks.
- **Exact Closed-Form Critically Damped Springs (`highest-bar/game-feel`):** `x' = (x + (v + r*x)*h) * exp(-r*h)` — identical at `30`, `60`, and `144 Hz`, cannot explode on `50–100 ms` hitches, zero ringing.
- **Adaptive Boss Without Sponge HP (`Shadow-Of-The-Wheel` in `hunt.md` + `Ghost of Tsushima` GDC 2021):** Never inflate boss health to add challenge. Keep lethality sharp, teach every counter on standard enemies first, and make the Storm-Warden learn repeated player openers (`3×` Phase 1, `2×` Phase 2/3) with an unmistakable telegraphed slip and counterable recovery.
- **Human-Error Bot Balance (`code-only-games/testing/bots.md`, `highest-bar/depth`):** Never tune difficulty on zero-error bots. Test `fair.mjs` across Beginner (`reaction 0.50 s`, `±70 ms` timing, `5°` aim, `30%` suboptimal choice), Average (`0.35 s`, `±45 ms`, `3°`), and Expert (`0.18 s`, `±15 ms`, `0.8°`) over `>= 30` seeded runs (and verify random mashers lose).

### Audio Architecture (`game-audio/SKILL.md`, `highest-bar/mobile`)
- **Mix Hierarchy & Laptop/Phone Curve:** Player strikes & deflect clangs own top of mix (`-14 to -18 LUFS` momentary); enemy tells sit unmasked in `1–4 kHz` (`>= 6 dB` margin above music); combat music sits `6–8 LU` under combat SFX (`-20 to -22 LUFS` stems vs `-24 to -26 LUFS` calm); footsteps `-15 to -25 dB` under hits. All critical impacts carry `150 Hz–3 kHz` midrange body so they remain crisp through a `180 Hz` phone-speaker high-pass filter.
- **Silence Is a Sound:** Hard mute (`1.40 s`) before the Fifth Bell palm-strike multiplies perceived impact more than any volume boost. Hysteresis (`on >= 0.62`, `off <= 0.34`, `4 s` hold) prevents combat music from fluttering.

---

## 3. External Domain Research Distilled for AMBAR

1. **Chand Baori (Abhaneri) & Rani ki Vav (Patan) Stepwell Architecture:**
   - *Chand Baori* inverts monumentality: a ~`20–30 m` deep square inverted-pyramid tank where **three sides** are packed with symmetrical interlocking double-flight V/diamond staircases (`~3,500` narrow steps reaching shifting monsoon water tables) and the **fourth side** rises as a multi-storey pillared pavilion (*mandapa*) with cusped arches.
   - *Rani ki Vav* organizes a linear subterranean descent through **7 terraced colonnade levels** culminating in a deep rectangular tank (`~9.5 × 9.4 m` at `23 m` depth) and circular well shaft, framed by carved Maru-Gurjara stone pillars and stone/wood latticework (*jali*).
   - **Critical Rendering Lesson:** Real stepwells generate a famous optical **moiré** from stacked step risers. In 3D WebGL, unfiltered high-frequency treads shimmer violently under motion. AMBAR preserves the iconic V-diamond step silhouette with chunky sculptural `0.40 m` architectural treads + `fwidth`-faded riser shading and `quiet()` suppression behind Kavi.
2. **Sekiro Deflect Timing & Vitality-Coupled Posture Mechanics:**
   - Sekiro's active deflect window is `12 frames` at `60 fps` (`0.200 s`) with an explicit **anti-spam decay** shrinking consecutive failed guard taps down to `0` frames, resetting cleanly to full window on any successful deflect or `0.50 s` calm hold. AMBAR sets `0.220 s` (adding `20 ms` grace for browser event/touch latency) while keeping spam-decay intact so mashing Deflect loses to real rhythm.
   - Crucially, **Vitality governs Posture recovery speed** (high HP recovers posture fast; chipped HP slows recovery dramatically), and a **perfect deflect NEVER breaks the player's own posture** even at `99%` meter — creating Sekiro's exhilarating knife-edge duel flow.
3. **Sleeping Dogs Environmental Takedown Staging:**
   - Environmental takedowns feel visceral because of three specific choices: (1) **contextual spatial magnetism** toward the nearest readable hazard (screen, pillar, railing) within a clear grapple radius so players never awkwardly miss by `30 cm`, (2) **brief side-angle camera pull-back** that frames *both* attacker, flying victim, and the breaking prop in one unobstructed shot, and (3) **persistent physical aftermath** (shattered wood splinters, cracked stone, water plumes) paired with an immediate combat reward (`+20 HP` push-forward momentum).
4. **Moebius (*Ligne Claire*) & Kazuo Oga (*Studio Ghibli*) Monsoon-to-Dawn Colour Theory:**
   - *Kazuo Oga* paints Ghibli skies/storms wet-into-wet with opaque poster-gouache: deep cool ultramarine/indigo zeniths transitioning into luminous misted horizons, reserving pure warm cream/gold strictly for sunlit cloud bellies and key light shafts.
   - *Moebius* achieves breathable daylight clarity by keeping **architectural ink thin and dark-indigo** (never heavy black slabs), holding stone walls in **warm ochre/terracotta lit planes** against **cool blue-violet shadows** (never blackened muddy brown), and letting negative space carry monumental scale.
5. **No-GPU / SwiftShader & Mobile WebGL2 Verification Constraints:**
   - Headless Playwright runs software WebGL2 (`SwiftShader`) at `4–18 fps`: every automated test (`play.cjs`, `hits.cjs`, `moves.cjs`, `duel.cjs`) must wait on **authoritative game states (`window.ambar.state`)**, never `setTimeout` wall-clock seconds, and cap concurrent browsers to `<= 3`.
   - Always test real-event timing (`pointerdown`/`keydown` timestamps) and explicitly report what cannot be judged headlessly (real phone Safari memory/60fps thermals, tactile touch feel, and speaker audio by ear).
