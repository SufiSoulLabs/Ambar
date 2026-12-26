# AMBAR — Polish Wave 2 Playbook (`9/10 → 10/10`)

Five surgical, zero-bloat craftsmanship upgrades distilled from Vesper's proven `library/` guides (`highest-bar/`, `picture-polish`, `gamedev-craft`, `developer-talks`, `aesthetic/copy-tells`, `craft.md`) and wired directly to AMBAR's live architecture (`ARCHITECTURE.md`).
**Hard Guardrails:** Stay `< 300k` max tris, `< 120` draw calls, zero per-frame JS allocations, zero HUD counters, zero `vesper/` edits.

---

## 1. Environmental Storytelling & Living Stepwell Details
*Owners: `render/world.js`, `render/water.js`, `render/weather.js`, `audio/cues.js` · Budget: `<= 4` draws, `< 3.5k` tris.*

- **Interrupted Ritual Vignettes (1 fractal cluster per sanctuary, strictly outside combat lanes):** Place asymmetric `big + 2 med + 3 small` stone-grounded groups (carved brass *kalasha* urns, copper offering tray, wet lamp alcove) at perimeter landings — e.g. overturned brass urn + dark wet spill on Sanctuary I's north terrace, smouldering incense bowls beside Sanctuary II's jali alcoves, folded traveller's shawl at Sanctuary V's stair base (*"one interrupted everyday scene before adding a crowd"*).
- **Player-Reactive Hanging Brass Chimes:** Hang small tiered bronze wind-chimes under 6–8 passage/sanctuary archways using the existing `loose` vertex attribute (`uWake` / `uRush` in `look.js`) so they whip physically as Kavi sprints past. When `dist < 3.5 m && speed > 6 m/s`, trigger a soft harmonic chime (`BELL_FREQS[sanctuaryIdx] * 2`, `gain: 0.14`, `cooldown: 1.8 s`, high-passed `> 900 Hz`).
- **Mirror Court Floating Marigolds & Lotus Pads (Sanctuary IV):** Single `InstancedMesh` (`64` marigold petals `#E68A1E` + `18` muted jade lotus pads `#3A5A48`) at `Y = 28.09`. Displace petals radially outward in the vertex shader around `uHeroPos` and active `water.js` ripple rings so every dash and kick parts blossoms across the reflected sky.
- **Monsoon Runoff Spouts (*Makara Pranala*):** One merged UV-scrolling translucent water-ribbon mesh pouring from stepped sandstone spouts into Sanctuary I's basin and Sanctuary II's lotus channels; opacity & scroll speed scale with `mix(0.22, 1.0, 1.0 - uWeather * 0.78)` so torrents ease into sparkling dawn trickles as bells ring.

---

## 2. Combat Game-Feel Micro-Juice
*Owners: `actors/combat.js`, `actors/enemies.js`, `actors/hero.js`, `engine/camera.js` · Refs: `twelve-frames`, `bodies-and-fights.md`, `highest-bar/game-feel`.*

- **Surface-Matched Impact Puffs & Wake:** Spawn pooled dust/spray puffs from the **exact contact point** (never actor center) with `2.5×` velocity variance, tinted by `world.sampleGround().surface`: wet ochre limestone (`#C49A6E`) on `'stone'`, pale water spray (`#E8EEF2`) + `water.addRipple(x, z, amp)` on `'water'` kicks/rolls/throws, teak splinters (`#7A4D32`) on `'wood'` jali breaks.
- **Directional Camera Recoil (Not Uniform Jolt):** Pair Perfect Deflect with a crisp `0.10 s` critically damped **FOV tighten (`-2.5°`)** locking eyes onto clashing forearms; pair 2-Person Throw release with a **`+3.5°` FOV widen** along the throw vector (`prefers-reduced-motion` disables FOV kick while keeping gold spark).
- **Diegetic Posture-Strain Readability (Zero HUD Bars):** Between `65%` and `99%` enemy posture, layer two body-first tells: (a) deeper hunched breathing/guard sway (`+15%` torso pitch) + micro-stumble on blocked hits, and (b) a thin warm golden fracture ring beneath the enemy's feet (`opacity 0.0 → 0.55` across `0.65..0.99`, snapping to crisp solid gold + kneel at `1.00` Break). Reads instantly in `value.py` greyscale & on phones.
- **Kick-Off Backflip Finisher (`back` clip in `parkour.json`):** After landing a **Chain Hit 3 Kick (`roundG`/`sideG`/`heel`)** or **Vault Flying Kick** on a surviving foe (Bronze-Warden / Storm-Warden), tapping `Space` or `Shift` within `0.18 s` of hitstop exit launches a clean backward vault off their chest (`6.5 m/s` back + `4.0 m/s` up, landing facing target) — zero new mocap needed.

---

## 3. Parkour Flow & First-90-Seconds Clarity (Zero Waypoints)
*Owners: `render/world.js`, `render/weather.js`, `engine/camera.js` · Refs: `picture-polish`, `gamedev-craft-onboarding`, `developer-talks/level-design`.*

- **Warm Brazier Breadcrumbs:** Anchor every non-obvious climb, wall-run start, gallery vault ramp, and sanctuary exit arch with a brass brazier (`#FF9A3C`, 3-sine flicker; nearest 4 draw from the fixed point-light pool, distant ones emissive core). Warm amber cuts through cool indigo monsoon stone (`0.00–0.50`) and guides cold players seamlessly.
- **Consistent Cloth Grammar on Parkour Surfaces:** Drape narrow muted terracotta cloth strips (`#B8532A`, `loose` wind sway — darker than Kavi's `#F28C28` saffron!) along **every runnable wall-run top** (Passage I→II, Sanctuary III cliff, Sanctuary V piers) and **vaultable parapet lips**. Players learn the visual affordance in the 10 s Opening Aqueduct and read every sanctuary on sight.
- **Aimed Thermal Wind Ribbons:** Tilt Sanctuary III & V helical mist ribbons `12°` toward the target landing ledge and cap them visibly `2.0 m` above `topY` so glide height and destination read clearly from `40 m` away.
- **Silent Stuck-Guard Nudge (Zero Pop-Up Cards):** Outside combat, if a player lingers `> 12 s` after ringing a sanctuary bell without moving toward the next arch, play one soft distant harmonic chime from the exit arch + a gentle `1.2 s` idle camera look-bias (`<= 15%` yaw pull, immediately cancelled by any mouse/stick input).

---

## 4. Boss & Climax Emotional Direction
*Owners: `actors/warden.js`, `story/finale.js`, `engine/camera.js`, `audio/cues.js` · Refs: `lessons.md` ("Show the face close, once, in silence").*

- **Storm-Warden Arrival Beat (`3.2 s`, skippable after `0.8 s`, plays once on reaching Sanctuary V summit `Z < -405`):**
  - `0.00–1.40 s`: `sound.silence(1.8)` leaves only summit wind; low wide shot (`FOV 50°`) of Warden standing utterly still before the Great Bell, cloak drifting (*"a villain arrives in the opposite way from the hero"*).
  - `1.40–2.40 s`: Slow `55 mm` (`FOV 40°`) close-up as he turns calmly — showing the intact bronze storm-mask (`warden-face.webp`, heavy lids) in silence so players remember his face at combat distance.
  - `2.40–3.20 s`: Smooth glide behind Kavi into duel stance; `boss.mp3` strikes squarely on bar 1 as controls unlock.
- **Phase 2 & Phase 3 Mask-Fracture Micro-Beats (`0.65 s`):** When `uBreak` steps `0.0 → 0.5` and `0.5 → 1.0`, burst `10` pooled bronze shards from the Warden's head bone + `0.10 s` hitstop + `boss_phase` crack + brief `0.55 s` side-profile camera lean (`FOV 48°`) so the mask shattering to reveal the calm human face reads unmistakably.
- **Fifth Bell Climax Precision (`story/finale.js`):**
  1. Align `KAVI_STRIKE_MARK` so Kavi's right palm touches within `<= 0.08 m` of the Great Bell rim on the `t = 3.40 s` woodblock freeze (`0.18 s`, zero air-gap on close inspection).
  2. Layer `bell_climax.mp3` stinger cleanly at `t = 3.40 s` into `dawn.mp3` downbeat so the `1.40 s` silence breaks with full acoustic lift.
  3. Add rising golden mist motes around the summit during `3.58–8.50 s`, hard-culled `< 2.5 m` from lens (`highest-bar/game-feel`).

---

## 5. Playable Depth & Poetic End-Card Reflection
*Owners: `story/finale.js`, `main.js`, `index.html`, `style.css` · Refs: `craft.md`, `aesthetic/copy-tells.md`.*

- **World-Voice Mastery Line (No Stat Strip, No Zeros, No Table):** On the `8.50 s+` Dawn Hold beneath the `AMBAR` wordmark, render **one single calm serif line (`calm.woff2`)** chosen from `window.ambar.now.counters` (highest-priority match wins; zero placeholder `"0"` text, zero buzzwords):
  1. `hitsTaken === 0` → *"The storm never touched you once."*
  2. `deflects >= 10 && envKOs >= 4` → *"You turned {deflects} blows back into bronze and gave {envKOs} to stone and water."*
  3. `deflects >= 8` → *"You stood still and turned {deflects} strikes back into the storm."*
  4. `envKOs >= 4` → *"The stepwells fought beside you — {envKOs} foes answered by wood, stone, and water."*
  5. `vaults + glides >= 12` → *"Your feet barely lingered on wet stone across all five sanctuaries."*
  6. Default → *"Five bells answered. The monsoon gave way to morning."*
- **Unlockable `Stillness Path` Replay Mastery (Zero First-Run Clutter):** Only after `localStorage` records a completed run (`ambar_cleared = 1`), reveal one subtle secondary button beside `Play Again`: **`Stillness Path`** — narrows Perfect Deflect to `0.16 s`, starts Storm-Warden adaptation at `2` repeats from Phase 1, and adds a fine gold hem sheen to Kavi's saffron sash. Gives mastery players a real reason to return while keeping the first-time experience 100% pure.

---

## Polish Wave 2 Verification Gate
- **Visual (`tour.js` + `value.py`):** Confirm vignettes ground cleanly, marigolds/braziers don't compete with Kavi in 160 px greyscale, and Warden arrival + Bell V palm contact read sharply at full size.
- **Perf (`cost.cjs` + `even.cjs`):** `maxTris < 300k`, `drawCalls < 120`, zero periodic spikes, `console/page errors = 0`.
- **Replay & Depth (`play.cjs` + `duel.cjs`):** Verify Warden arrival skip, Phase 2/3 shard burst, end-card poetic line (never prints `0`), `Stillness Path` unlock + clean reset.
