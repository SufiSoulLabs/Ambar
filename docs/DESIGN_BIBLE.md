# AMBAR — Game Design Bible

Concrete spatial, movement, combat, AI, and story numbers in **metres** and **seconds**. Every subsystem (`world.js`, `movement.js`, `parkour.js`, `combat.js`, `enemies.js`, `warden.js`, `opening.js`, `bells.js`, `finale.js`) reads directly from these contracts.

---

## 1. Core Identity & Singular Verb

- **One-Sentence Pitch:** *Flow over rain-slick Indian stepwells, turn the storm's fury back through bare-handed forearm deflects and environmental throws, and palm-strike five colossal bronze bells to clear the monsoon into sunlit dawn.*
- **Core Tension (`STILLNESS vs. STORM`):** Aggressive speed and parkour flow break enemy guards and position you beside hazards; disciplined stillness (`0.22 s` forearm deflect) turns enemy momentum into instant posture breaks and lethal environmental throws.
- **Zero-HUD Rule:** No numeric HP/XP/combo counters, no minimap, no quest tracker. Player vitality reads diegetically via subtle warm-ember outer-edge vignette (`outer 14%` only when `< 35 HP`) and Kavi's breath/stance; enemy posture break reads via slumped stagger pose + faint golden ground ring; world progress reads via sky, rain, light, and water (`uWeather: 0.0 → 1.0`).

---

## 2. Seamless 5-Sanctuary Stepwell World (Exact Coordinates)

**Coordinate System:** Right-handed Y-up (`+Y` up, **`-Z` forward north progression**, `+X` right/east). Ground clearances and jump gaps are mathematically verified against Section 3 physics (`flat jump = 9.9 m`, `glide ratio = 4.84:1`, thermal lift `+11.5 m/s`).

**Sightline Mandate:** From every sanctuary arrival point, two landmarks are immediately visible: (1) that Sanctuary's **Verdigris Bronze Bell Arch** ahead, and (2) the distant silhouette of **Sanctuary V's Great Bell Spire** rising at `(0, 56..74, -441)` on the northern horizon. Zero dead-ends: every combat arena is a continuous circular or figure-8 loop with perimeter hazards and elevated flank routes.

### Master World Map & Coordinates

| Zone | `Z` Span (m) | `X` Width (m) | Elevation `Y` (m) | Water Plane `Y` | `uWeather` Target | Checkpoints (`keep.js`) & Key Landmarks |
|---|---|---|---|---|---|---|
| **0. Opening Collapsing Aqueduct** | `+86` → `+16.5` | `W = 6.0` (`X: -3..+3`) | `24.0` (arches descend over gorge `Y=0`) | Gorge river `Y = 0.0` | `0.00` | Spawn `(0, 24.0, +82)` facing `-Z`. 2 waist-high broken parapets at `Z=+60` (`H=1.1m`) & `Z=+38` (`H=1.3m`) for instant auto-vaults. Crumbling span triggers at `Z=+72, +50, +28`. Broken chasm lip at `Z=+16.5, Y=24.0` → **`12.5 m` leap + `-8.0 m` drop** onto Sanctuary I Arrival (`Z=+4.0, Y=16.0`). |
| **I. Sanctuary I — The Flooded Steps** | `+4` → `-56` | `44 × 44` sq well (`X: -22..+22`) | Rim `16.0` → Terraces `12.0, 8.0, 4.0` → Court `0.3` | Basin `Y = 0.0` (deep ring-out pools at `X = ±16, Z = -24`) | `0.00 → 0.25` | Inspired by *Chand Baori*: 3 sides (E/W/S) of interlocking V-shaped zig-zag staircases (`1.6 m` landing ledges every `4 m` drop); north side is a 3-storey pillared sandstone pavilion. Checkpoint `(0, 16.0, 0)` → combat court centered `(0, 4.0, -26)` (`24m × 24m` flat combat platform ringed by low `1.0m` balustrades overhanging flooded `Y=0` ring-out water, `4` carved impact pillars at `(±8, 4, -18)` & `(±8, 4, -34)`, `2` breakable jali screens at `(±11.5, 4, -26)`). **Bell I Arch:** `(0, 4.5, -46)` (`H=7.5m`). |
| **Passage I → II (Colonnade Ascent)** | `-56` → `-92` | `W = 14` (`X: -7..+7`) | Climbs `4.5` → `12.0` | Shallow gutter `Y = 4.0` | `0.25` | Quiet `12 s` traversal breath (zero enemies). Twin parallel sandstone wall-run flanks at `X=±6.5, Z=-64..-78` (`Y=4.5..12.0`), 2 vaulting arches (`Z=-62, -84`), terracotta banners whipping in a travelling gust. |
| **II. Sanctuary II — Hall of Jali Screens** | `-92` → `-152` | `40 × 52` (`X: -20..+20`) | Main floor `12.0`; Upper Gallery loop `16.5` | Flanking lotus channels `Y = 10.6` (`X = ±17..±20`) | `0.25 → 0.50` | Inspired by *Rani ki Vav*: semi-roofed Maru-Gurjara pillared hall (roofed bays at `Z=-98..-112` & `Z=-132..-142` cull rain overhead; central `20m × 20m` open skywell at `Z=-112..-132` lets monsoon rain & later golden sun-shafts pour in). Checkpoint `(0, 12.0, -94)`. **Hazards:** `8` breakable carved teak jali screens (`(±6,12,-110)`, `(±6,12,-128)`, `(±13,12,-115)`, `(±13,12,-125)`), `6` thick sandstone impact pillars (`(±9,12,-106/-120/-134)`), `4` vault ramps/wall-run piers up to the `Y=16.5` gallery loop for aerial flying kicks. **Bell II Arch:** `(0, 13.0, -146)`. |
| **III. Sanctuary III — Wind Viaduct & Gorge** | `-152` → `-276` | Viaduct `W = 8`; Arena `32 × 36` (`X: -16..+16`) | Climbs `13.0` → `28.0` (Gorge floor `Y = 0.0`) | Mist gorge river `Y = 0.0` | `0.50 → 0.75` | **Part A — Silent Wind Viaduct (`Z: -152 → -232`, ~22 s pure parkour, 0 enemies):** 3 broken arched spans (`Z=-152..-170, Y=13.5`; `Z=-188..-204, Y=19.0`; `Z=-224..-232, Y=26.0`) bridged by `18–20 m` chasms, `3` visible golden-mist thermals at `(0, 10, -179, r=5.0, topY=23.5)`, `(4, 16, -214, r=5.5, topY=31.0)`, `(-5, 19, -220, r=5.0, topY=31.0)`, and an angled wall-run cliff slab at `X=-6.5, Z=-196..-212`. Circling white cranes overhead.<br>**Part B — Gorge Overlook Arena (`Z: -232 → -276, Y=28.0`):** Octagonal sky-terrace (`radius 16 m` centered `(0, 28.0, -252)`), checkpoint `(0, 28.0, -234)`. Open 4-sided low `0.95 m` balustrades directly over the `28 m` sheer gorge drop (dramatic ring-out throws!), `4` corner sandstone watch-perches at `(±12, 32.5, -242)` & `(±12, 32.5, -262)` for Gale-Leapers & player wall-backflips, `2` jali windbreaks at `(±8, 28, -252)`. **Bell III Arch:** `(0, 29.0, -271)`. |
| **IV. Sanctuary IV — The Mirror Court** | `-276` → `-346` | `48 × 56` (`X: -24..+24`) | Flooded slab `28.0`; Water `28.08`; Upper Cloister `32.5` | Mirror sheet `Y = 28.08` (ankle-deep `8 cm`); Deep side-tanks `Y = 24.0` at `X = ±21` | `0.75 → 0.88` | Planar reflection showpiece: expansive dark-ochre shallow basin mirroring the warming sky, gilded stepwell arches, and every fighter's stride/kick ripple. Checkpoint `(0, 28.1, -280)`. Combat arena centered `(0, 28.08, -312)`. **Hazards:** `8` colonnade impact pillars (`r = 14 m` ring), `4` freestanding breakable jali pavilions (`(±9, 28.1, -304)` & `(±9, 28.1, -320)`), `4` low balustrade openings into the deep `Y=24.0` east/west flanking stepwell pools (ring-out splashes!). **Bell IV Arch:** `(0, 29.2, -340)`. |
| **V. Sanctuary V — Great Bell Spire & Summit** | `-346` → `-446` | Ascent `W = 16`; Summit `radius = 19 m` | Ascent `28.0` → `56.0`; Bell Spire top `Y = 74.0` | Summit rainwater mirror ring `Y = 56.05` (`r = 12..17 m`) | `0.88 → 1.00` | **Part A — Spire Ascent (`Z: -346 → -404`, ~25 s quiet climb, 0 enemies):** Monumental terraced stair-tower rising `+28 m` via alternating vault ledges (`Y=32, 37, 42, 47, 52`), twin curved wall-run walls (`Z=-364..-382`), and `2` golden updraft thermals (`(±6, 38, -374, r=5.0, topY=50)` and `(0, 47, -394, r=5.5, topY=60)`). Pure wind & `calm.mp3`.<br>**Part B — Summit Boss Arena (`Z: -404 → -446`, center `(0, 56.0, -424)`, `r = 19 m`):** Checkpoint `(0, 56.0, -406)`. Flat circular wet-stone arena ringed by **`8` destructible sandstone monolith pillars** (`r = 14.5 m`, `H = 5.5 m`, shattered dynamically by throws & Boss Phase 3 slams), shallow `5 cm` mirror-water annulus (`r = 12..17 m`), low carved rim overlooking the entire valley south (`+Z`), and the **Fifth Great Bell** inside a `12 m` towering verdigris arch at **`(0, 56.5, -441)`**. |

### Geometry & Collision Integrity Rules
- Every walkable ledge/floor thickness `>= 0.6 m` (prevents tunneling). Minimum combat lane clearance between pillars/screens `>= 4.5 m` (room for `PAIR` `swing` 360° throws without clipping walls).
- Stair flights (`Chand Baori` steps) use smooth invisible `32°–38°` ramp colliders matching visual step noses (`±0.12 m`) so neither camera Y nor Kavi's feet micro-bounce on stairs.
- Every sanctuary boundary prevents accidental player suicide falls during normal fighting (low `0.95 m` balustrades block normal walk-off; players cross only via intentional jump/vault/glide, whereas thrown enemies arc cleanly over them at `vy = +3.8 m/s`). Falling into a deep basin/gorge respawns Kavi cleanly in `0.7 s` on the nearest dry terrace edge with `-10 HP` (never instant-death frustration).

---

## 3. Movement & Parkour Physics (`T` Config Table)

All smoothing uses frame-rate independent exponential damping: `damp(a, b, rate, dt) = b + (a - b) * Math.exp(-rate * dt)`. Simulation runs on fixed `1/60 s` step with render interpolation.

| Parameter | Value | Unit / Rule |
|---|---|---|
| **Capsule Collider** | `radius = 0.34`, `height = 1.80` | Matches Kavi's `7.4`-head athletic rig (`1.80 m` tall) |
| **Walk / Run / Sprint Speed** | `4.5` / `11.5` / `14.5` | `m/s` — sprint beats fastest enemy (`9.2 m/s`) by `+58%` |
| **Ground Accel / Decel / Air Accel** | `42` / `56` / `14` | `m/s²` — snappy stop beats start for razor precision |
| **Jump Launch (`v_jump`)** | `14.0` | `m/s` (`h_apex = 2.58 m`, `t_apex = 0.368 s`, flat sprint jump `= 9.91 m`) |
| **Gravity Rise / Fall / Apex Hang** | `38.0` / `52.0` / `0.55×` | `m/s²` (`0.55×` gravity while `|vy| < 1.8 m/s` at apex); early jump release cuts `vy` to `0.45×` |
| **Coyote Time / Jump Buffer** | `0.12` / `0.25` | seconds — zero landing jump lockout |
| **Invisible Help (Corner Slip / Mantle)** | `0.55 m` lateral slip / `2.40 m` max auto-mantle | Applied only along active movement vector (stops if steering away/braking); removes extra upward velocity after mantle lip |
| **Auto-Vault Trigger** | Speed `>= 6.5 m/s`, obstacle `H: 0.70–2.20 m`, depth `<= 2.6 m` | No extra button needed; rotates `parkour.json` clips (`hand` → `kong` → `legs`, never repeats twice). Palm-to-edge vertical `grab` offset eased in over `0.20 s`, out over `0.33 s`. Grants `+2.0 m/s` exit speed burst |
| **Wall-Run** | Entry speed `>= 7.0 m/s`, wall angle `15°–65°`, speed `13.5 m/s`, `maxDur = 1.40 s`, `g = 6.0 m/s²` | Prevents re-grabbing the *same* wall for `0.45 s` (never blocks the *opposite* wall!). Pressing `Space` triggers **Wall-Backflip (`off`)**: `10.5 m/s` away + `12.5 m/s` up, rotates camera-ward in second half |
| **High-Drop Dive-Roll** | Fall drop `>= 4.5 m` with horizontal speed `>= 5.0 m/s` | Plays `dive` clip pitched forward into a `0.55 s` momentum-preserving roll (`12.0 m/s`), zero fall damage, jump-cancelable into `1.25×` spring leap during last `0.20 s` |
| **Monsoon Wind-Glide** | Hold `Space` airborne `> 0.22 s` (or enter thermal) | Horizontal cruise `15.5 m/s`, max sink `3.2 m/s` (`4.84:1` ratio), pitch-down dive up to `24 m/s`. **Ground-Skim Bonus** (`wind-glider` law): gliding `0.9–2.4 m` above stone/water adds `+4.5 m/s` speed & mist wake. Inside thermal (`r = 5.0 m`): smooth lift toward `vy = +11.5 m/s` up to `topY` |
| **Evade / Side-Flip Dash** | `Shift` / `E` (when no throw/bell target): `22.0 m/s` for `0.18 s` (`~4.0 m`) | Uses `parkour.json` `turn` (side-flip) sideways or `bound` forward, `0.18 s` i-frames, `0.35 s` cooldown, zero speed loss on exit |

---

## 4. Martial Arts Combat Frame Data & Environmental Counters (`F` Table)

**Controls (Desktop / Mobile):** `LeftClick`/`J` = Strike · `RightClick`/`K` = Forearm Deflect / Guard · `E`/`Shift` = Contextual Throw / Ring Bell / Evade Dash · `Space` = Jump / Auto-Vault / Wind-Glide. Action input buffer: `0.22 s`.

### 4.1 Player Offence & Chains (`fights.json` Grounded `G` Clips)

6 rotating 3-hit chains (`STANDS`: `['crossG','hookG','roundG']`, `['hookG','crossG','sideG']`, `['roundG','crossG','upperG']`, `['crossG','upperG','heel']`, `['hookG','sideG','scythe']`, `['crossG','roundG','sideG']`). Never plays the exact same chain twice in a row.

| Move | Contact (`HIT_AT`) | Lunge Close-In | HP Dmg | Posture Dmg | Hitstop | Recovery / Cancel | Special Property |
|---|---|---|---|---|---|---|---|
| **Chain Hit 1 (Light)** | `0.125 s` | Up to `3.6 m` | `18` | `22` | `0.050 s` | Cancel at `0.14 s` (drop rec `0.28 s`) | Fast interrupt; magnetic step brings fist cleanly to target (`gap = 1.25 m`) |
| **Chain Hit 2 (Medium)** | `0.125 s` | Up to `3.2 m` | `22` | `28` | `0.065 s` | Cancel at `0.18 s` (drop rec `0.32 s`) | Victim snaps on frame 0 (`hit` / `whip` / `lifted`) before hitstop begins |
| **Chain Hit 3 (Heavy Finisher)** | `0.125 s` | Up to `3.8 m` | `34` | `45` | `0.095 s` | Recovery `0.38 s` | Knockback `7.5 m/s`; kick finishers can chain into kick-off `back` flip |
| **Parkour Vault / Wall / Glide → Flying Kick** | `0.125 s` (within `0.45 s` of vault/wall-flip/glide) | Up to `5.5 m` | `36` | `60` | `0.090 s` | Recovery `0.30 s` | **Instant Frontal Guard-Break** (shatters Bronze-Warden guard); `+1.5×` posture bonus |
| **Deflect Counter Strike** | `0.110 s` (within `0.60 s` of Perfect Deflect) | Up to `4.2 m` | `42` | `65` | `0.100 s` | Recovery `0.26 s` | Guaranteed stagger + heals Kavi **`+10 HP`**; triggers `0.09 s` `uSnap` |

### 4.2 Timed Forearm Deflect & Posture System (*Sekiro* × *Ghost of Tsushima*)

| Parameter | Value | Mechanics & Anti-Spam Rules |
|---|---|---|
| **Perfect Deflect Window** | **`0.220 s`** (13 frames @ 60fps) | Tap `RightClick`/`K` right before impact (`blockG` clip). Generous enough for browser/touch latency while requiring real timing |
| **Spam-Decay Window** | `0.22 s → 0.14 s → 0.08 s` | Tapping Deflect again within `0.45 s` without landing a deflect narrows the window; **landing any deflect OR holding calm for `0.50 s` resets to `0.22 s` immediately** |
| **Early Hold = Standard Guard** | Outside `0.22 s` window | Blocks `80%` HP damage; adds `+28` to Kavi's Posture (`max 100`). At `100`, Kavi staggers `0.65 s` (can evade out at `0.45 s`) |
| **Perfect Deflect Reward** | `0` HP dmg, **never breaks Kavi's posture** | Deals **`55`–`75` Posture dmg** to attacker, **`0.085 s` hitstop**, **`0.11 s` Kurosawa Woodblock Snap (`uSnap`)**, harmonic bronze `deflect_clang(sanctuaryIdx)`, molten-gold spark ring, and opens **`0.60 s` Counter/Throw Window** |
| **Vitality-Coupled Posture Recovery** | Delay `2.2 s` after last posture hit | Base recovery `16 /s` at `>75% HP`, slows to `10 /s` (`50–75% HP`), `5 /s` (`25–50% HP`), `1.6 /s` (`<25% HP`). Rewards mixing strikes + deflects |
| **Posture-Broken Stagger** | `2.60 s` duration | Enemy drops to one knee with golden ring on stone floor. Any `E` press within `3.2 m` triggers **2-Person Throw**; any Strike deals `2.0×` Execution blow |

### 4.3 Synchronized 2-Person Throw & Environmental Finishers (*Sleeping Dogs*)

Triggered with `KeyE` on any **Posture-Broken** enemy (or regular enemy during a `0.60 s` Deflect Counter window). Uses `PAIR` (`swing` / `swung`) mocap with wrist-to-hand lock every frame.

- **Spin Duration & Trajectory:** `0.55–0.75 s` centrifugal whip (`len = 0.50 + turnRad * 0.075`); camera pulls back `+2.2 m` and shifts `25°` side-angled (`setDuel`) so neither fighter obscures the other or clips the lens. Release vector locks onto the nearest environmental hazard inside a `±40°` cone along player aim (`max range = 11.0 m`), launching victim at **`24.0 m/s` horizontal, `+3.8 m/s` vertical**.

| Environmental Hazard | Detection / Trigger | Damage & KO Multiplier | Visual, Audio & Gameplay Payoff |
|---|---|---|---|
| **Carved Teak Jali Screen** | Thrown body hits intact screen collider | **Instant KO** on standard foes (`3.0×` = `110 HP` + instant stagger on Boss) | Screen shatters into `18–24` spinning wood splinters (`jali_shatter`), `0.11 s` hitstop, `0.14 s` woodblock snap, **heals Kavi `+20 HP`** |
| **Sandstone Impact Pillar** | Thrown body strikes pillar surface (`radius <= 1.2 m`) | **`2.2×` dmg** (`80 HP` + `60 Posture`) + `2.2 s` wall-slump stun | Radial masonry crack decal + stone dust plume (`pillar_slam`), `0.10 s` hitstop, `0.10 s` woodblock snap; summit monoliths crack & shatter on 2nd impact |
| **Balustrade / Flooded Pool / Gorge** | Thrown body clears `0.95 m` parapet over deep basin or gorge | **Instant Ring-Out KO** (non-boss enemies) | `4 m`-tall water plume + expanding planar mirror ripple (`water_plunge`), `0.11 s` hitstop, `0.16 s` woodblock snap, **heals Kavi `+20 HP`** |
| **Enemy-Into-Enemy Bowling** | Thrown body hits another enemy (`r = 1.1 m`) | `50 HP` + `65 Posture` to **both**, knocks both prone (`getup` `1.1 s`) | Heavy double thud, spreads crowd cleanly without tedious chip damage |

### 4.4 Player Survivability & Multi-Enemy Fairness
- **Kavi Vitality:** `100 HP` (unblocked light hit `20 HP`, heavy `32 HP`, boss heavy `38 HP` → 3–4 mistakes down Kavi; zero bullet-sponge boredom). **Post-hit mercy i-frames:** `1.00 s`.
- **Healing Loop (Push-Forward):** Environmental KO `+20 HP`, Deflect Counter `+10 HP`, Sanctuary Bell Ring `Full 100 HP`. Respawn at current Sanctuary checkpoint takes `1.2 s` with full HP and intact bells.
- **Attack Tokens & Off-Screen Fairness:** Sanctuary I allows **`1`** active attacker; Sanctuaries II–IV allow **`max 2`** simultaneous attackers with a minimum **`0.55 s`** stagger between attack starts. Enemies wait in dynamic radial slots (`r = 4.2–6.5 m`) shifted toward the camera's side-angle (`setDuel`). **First attack initiated from off-screen always arcs wide (`BioShock` rule)** while `warn.js` shows an amber (`#E84A27`) directional arrow that snaps bright gold-white (`#FFF5D1`) during the final `0.28 s` aim-lock window.

---

## 5. Enemy Cast & 3-Phase Adaptive Boss

Every enemy shares Kavi's human scale (`0.96×–1.06×`), keeps feet grounded on real stone (zero root-motion hit-react sliding!), and asks **one distinct martial question**.

| Enemy | HP / Posture | Move Speed | Telegraph / Aim-Lock | Attack Kit | Tactical Question & Counterplay |
|---|---|---|---|---|---|
| **Ash-Runner** *(Skirmisher)* | `75` / `70` | `8.2 m/s` | `0.95 s` / last `0.28 s` | Lunging palm strike (`20 HP`), 2-hit cross-hook chain (`18+22 HP`) | *Can you read rhythm & deflect?* One perfect deflect (`+65 Posture`) + one strike breaks posture for an immediate throw |
| **Bronze-Warden** *(Vanguard)* | `130` / `110` | `6.2 m/s` | `1.05 s` / last `0.28 s` | Raises **frontal iron forearm guard** blocking standard frontal strikes; heavy wind-up overhead slam (`32 HP`) & wide sweep (`26 HP`) | *Can you break a guard without mashing?* Vault/wall-flip **Flying Kick** shatters frontal guard instantly; **Deflecting** his slam deals `75` posture + opens a jali/pillar throw |
| **Gale-Leaper** *(Aerial Flanker)* | `85` / `75` | `9.2 m/s` | `0.90 s` / last `0.28 s` | Vaults onto upper tiers/perches, announces with high rising wind-whistle (`enemy_warn`), launches aerial dive-pounce (`26 HP`, tight `1.0 m` landing radius) | *Can you read vertical & off-screen threats?* Sidestep (`1.4 m` clears landing) or **Anti-Air Deflect** during dive for an **instant full posture break (`+100`)** and easy gorge ring-out |

### Sanctuary Encounter Schedule (Escalating Questions, Never Sponges)

| Sanctuary | Wave 1 | Wave 2 (triggers at `<= 1` left, `1.5 s` pause) | New Concept Taught |
|---|---|---|---|
| **I. Flooded Steps** | `2 Ash-Runners` | `2 Ash-Runners` | 3-hit chain, deflect (`0.22 s`), vault-kick, balustrade water ring-out |
| **II. Hall of Screens** | `1 Bronze-Warden`, `2 Ash-Runners` | `2 Bronze-Wardens`, `1 Ash-Runner` | Frontal guard break via Flying Kick + jali screen shatter KOs |
| **III. Gorge Overlook** | `2 Gale-Leapers`, `1 Ash-Runner` | `2 Gale-Leapers`, `1 Bronze-Warden` | `warn.js` vertical reading, anti-air deflects, sheer gorge ring-outs |
| **IV. Mirror Court** | `1 Bronze-Warden`, `1 Gale-Leaper`, `2 Ash-Runners` | `1 Bronze-Warden`, `2 Gale-Leapers`, `1 Ash-Runner` | Full cast mastery under `max 2` attack tokens on mirrored water |
| **V. Great Bell Spire** | **The Storm-Warden** (3-Phase 1v1 Duel) | — | Adaptive mastery combining deflect cadence, variety, & pillar throws |

### The Storm-Warden — Final Boss (`1.0×` Exact Hero Height, 3 Phases)

Same human height (`1.80 m`) and martial skeleton as Kavi so punches, forearm deflects, and 2-person throws align cleanly without giant-boss camera breaks.

| Phase | HP / Posture | Mask (`uBreak`) | Signature Moves & Cadence | Adaptation Rule (`Shadow-Of-The-Wheel`) |
|---|---|---|---|---|
| **Phase 1 — Mirror Stance** | `180` / `140` | `0.0` (Intact bronze) | 2-hit martial chain (`0.90 s` first telegraph, `0.42 s` follow-up), forearm parry-riposte (`0.85 s` counterable strike). Rest between combos: `1.8 s` | Tracks player's last opener (`STRIKE`, `VAULT_KICK`, `DASH_STRIKE`). After **3 identical openers**, performs a telegraphed `0.35 s` sidestep slip + counter-palm (`0.85 s` telegraph). Deflecting his counter deals `+75` Posture! Switching verb resets memory |
| **Phase 2 — Monsoon Gust** | `200` / `160` | `0.5` (Golden fracture) | Unlocks **Wind-Dash Lunge** (`0.90 s` crouch + wind swirl, `28 m/s` cross-arena dash, aim locked last `0.28 s` — deflecting sends him skidding into an arena monolith for `+80` Posture!) + **3-Hit Monsoon Flurry** (`0.38 s` rhythm between strikes: *clang-clang-CLANG!*). Rest: `1.45 s` | Adaptation tightens to **2 identical openers**; after a slip he visibly over-extends (`0.65 s` off-balance stumble if player evades or deflects) so the counterplay is always unmistakable |
| **Phase 3 — Breaking Sky** | `220` / `180` | `1.0` (Mask shatters, revealing calm human face) | Unlocks **Pillar-Shatter Slam** (`1.05 s` vertical leap + ground rim telegraph `r = 4.2 m`; shatters any monolith within `5 m` into flying stone chunks, followed by a `1.40 s` kneel-recovery opening!) + Wind-Dash feint into aerial Gale-Dive. Rest: `1.20 s` | Adapts after **2 identical openers** across all 3 verbs; throws into remaining monolith pillars shatter them for `110 HP` + massive posture break. Reaching `0 HP` in Phase 3 triggers `0.25×` slow-mo (`0.9 s`) yield — Warden kneels calmly and clears the path to the Fifth Bell |

- **Target Boss Fight Length (`duel.cjs` + `fair.mjs` calibration):** Expert `45–65 s`, Average `80–115 s`, Beginner `120–165 s` (30+ seeded human-error bot runs: Beginner win rate `>= 55%` by try 2, Expert `>= 95%`, random masher `< 5%`).

---

## 6. Story Choreography & Pacing Curve

**Tempo Anchor:** Score runs at **`96 BPM`** (`1 beat = 0.625 s`, `1 bar = 2.50 s`) — or **`108 BPM`** (`2.222 s/bar`) if locked by `story/score/manifest.json`; all cinematic timers below specify exact seconds and snap cleanly to bar boundaries on launch.

### Full Session Pacing Arc (Target First Playthrough: `7–10 minutes`)

| Beat | Intensity (1–10) | Duration | Music Stem | What Happens in the Player's Hands |
|---|---|---|---|---|
| **Title Screen** | `7` (Bold) | Instant | `calm` + rain | Full-bleed live monsoon view of Kavi on the high aqueduct overlooking the stepwell valley & distant Great Bell Spire. One crisp display title (`AMBAR`), one primary button (`Begin` / `Continue`). Zero boilerplate. |
| **0. Collapsing Aqueduct** | `9` (Hook) | `10 s` | `flow` | Immediate playable sprint on frame 1! Two auto-vaults over crumbling parapets → wind-carried chasm leap (`12.5 m`) → dive-roll into Sanctuary I. Zero text wall. |
| **I. Flooded Steps + Bell I** | `6` → `2` (Rest) | `~75 s` | `duel` → `calm` | First martial duel + balustrade ring-out → Bell I palm-strike (`uWeather: 0.00 → 0.25`). |
| **Passage I → II** | `3` (Breath) | `~12 s` | `calm` + `flow` | Quiet wall-run & banner ascent; monsoon rain softens. |
| **II. Hall of Screens + Bell II** | `7` → `3` | `~90 s` | `duel` → `calm` | Bronze-Wardens + shattering jali screens → Bell II palm-strike (`0.25 → 0.50`, golden rain shafts pierce the lattice!). |
| **III. Wind Viaduct → Overlook + Bell III** | `4` (Awe) → `8` → `3` | `~105 s` | `calm`/`flow` → `duel` | 22 s pure silent sky-gliding through golden thermals with circling cranes → intense Gale-Leaper gorge arena → Bell III (`0.50 → 0.75`). |
| **IV. Mirror Court + Bell IV** | `8` → `2` | `~95 s` | `duel` → `calm` | Multi-archetype mirror-water clash with ripple reflections → Bell IV (`0.75 → 0.88`, warm golden hush). |
| **V-A. Great Bell Spire Ascent** | `3` (Quiet Awe) | `~25 s` | `calm` (sparse) | Silent vertical climb up the sunlit tower; zero enemies; wind and distant bronze resonance only. |
| **V-B. Storm-Warden Duel** | `10` (Peak) | `~90 s` | `boss` | 3-phase adaptive 1v1 duel; mask cracks & falls away; pillars shatter. |
| **V-C. Fifth Bell Dawn Climax** | `1` (Silence) → `10` (Release) | `11.5 s` | **Silence** → `dawn` | `1.40 s` total silence → Woodblock palm impact → clear golden dawn, all 5 bells answer, `120+` white cranes burst skyward, water turns pure gold. |

### Bell Palm-Strike Ritual Choreography

- **Bells I–IV (`5.0 s`, skippable via any key/tap after `1.0 s`, ends smoothly inside live play):**
  - `0.00–0.60 s`: Kavi glides to bell strike mark (`1.1 m` south of rim), raises right hand (`bell_palm` pose); camera shifts to `40°` low side-angle framing Kavi + towering bronze arch.
  - `0.60 s`: Palm strikes bronze rim → `bell_ring(idx)` plays, music ducks `-10 dB`, subtle gold shockwave ripples across surrounding water, `0.08 s` micro-freeze.
  - `0.60–3.60 s`: Camera eases back along a ray-checked clear sightline (`14 m` pull-back) as `uWeather` advances `+0.25` (clouds part, sunlight warms the carved steps, rain eases, passage ahead illuminates naturally).
  - `3.60–5.00 s`: Camera smoothly blends back behind Kavi; controls unlock at `4.20 s` (zero hard cut).
- **Fifth Bell Climax (`11.5 s`, unhurried poetic release):**
  - `0.00–1.20 s`: Camera tracks calmly behind Kavi ascending the three steps to the Great Bell (`(0, 56.5, -441)`) while the unmasked Storm-Warden kneels beside the rim; `boss.mp3` fades out to solitary breeze.
  - `1.20–2.00 s`: Medium close-up (`55 mm` equiv lens, `FOV 42°`) on Kavi's calm determined face and raised palm; saffron wind-sash drifts across warm light.
  - **`2.00–3.40 s` (`1.40 s` TOTAL SILENCE):** Hard mute on music, rain, and wind beds. Camera holds completely still while Kavi draws breath.
  - **`3.40 s` (THE STRIKE):** Palm meets bronze → `0.18 s` pure Kurosawa black-and-gold woodblock freeze frame (`uSnap = 1.0`) → deep multi-partial Fifth Bell toll (`bell_ring(4)`) + `dawn.mp3` warm major brass/flute resolution enters squarely on the downbeat!
  - `3.58–8.50 s`: Kavi settles into `kneel_dawn`; camera sweeps low behind his shoulder and arcs up/around (`+180°` reveal overlooking the entire valley south toward Sanctuaries IV → I). `uWeather` sweeps `0.88 → 1.00`: the indigo storm dome peels away into Clear Dawn Gold, four distant bells echo in cascading harmonic fifths across the gorge, **`120+` instanced white cranes** erupt upward from every flooded terrace (`uPart` parting shader keeps cranes `>= 3.0 m` clear of lens and hero!), and every stepwell basin mirrors pure molten gold.
  - `8.50–11.50 s`: Serene wide hold; subtle diegetic wordmark + single `Play Again` action (verified full clean state reset via `play.cjs`).

### Persistence & Clean Resume (`keep.js`)
- Save schema `{ v: 1, sanctuary: 0..4, bellsRung: 0..5, weather: 0..1, checkpoint: [x,y,z,yaw], stats: { deflects, envKOs, time } }` written on every Sanctuary arrival, Bell ring, and `visibilitychange`/`pagehide`.
- **Never resume mid-air, mid-blow, or mid-cutscene.** Waking reloads Kavi grounded on the current Sanctuary's flat checkpoint terrace facing the Bell Arch with full `100 HP`, exact `uWeather`, and clean AI state. Corrupt or blocked `localStorage` falls back silently to fresh run without errors.
