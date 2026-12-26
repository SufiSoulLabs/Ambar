# AMBAR — Visual Rules & Shader Bible

Single source of truth for `render/look.js`, `render/world.js`, `render/water.js`, `render/weather.js`, `render/cloth.js`, and visual critic tours (`tour.js` + `value.py`). Every colour, shader rule, and contrast band below is locked to separate **AMBAR** completely from Vesper's dark neon-comic city.

---

## 1. Five Ironclad Visual Rules

1. **Daylight-to-Monsoon Gouache, Never Dark Neon:** AMBAR lives in wet ochre Rajasthan/Gujarat sandstone (`#A87B56` → `#F0BA7A`) under deep indigo monsoon clouds (`#1A2440` → `#4E82B5`), breaking into sunlit dawn gold (`#F2CFA0`). Zero cyberpunk violet/magenta/cyan neon, zero night-city black void, zero flat muddy brown shadows. Every shadow shifts cool toward cobalt-indigo (`B_lin > R_lin`).
2. **Sun-Keyed Stepped Gouache + World-Locked Pen Hatching (`moebius-core`), Never Blur:** Shading follows `dot(N, uSun) * sunlit`, never screen brightness. Every surface breaks into **3 clean gouache bands** (`Shadow → Midtone → Lit`) with crisp chosen edges — never Gaussian blur filters (*"Soft is not blurred"*). Directional Moebius ink hatching appears **only** on shadowed masonry faces and fades smoothly to flat cool wash past `38 m` (using `fwidth` antialiasing so Chand Baori steps never moiré or shimmer).
3. **Studio Ghibli Atmosphere, Clouds & Mirror Water:** Layered painted monsoon cumulus clouds with warm gold-rimmed bellies as `uWeather` rises (`0.0 → 1.0`). Fog colour is derived **in code** from the sky horizon function (`material.fog = false` on sky dome) so distant stepwell tiers dissolve into monsoon mist rather than grey haze. Every water basin uses planar reflections (oblique near-plane clip, rendered **every** frame at `0.55×` desktop / `0.32×` mobile — never alternating frames) with live concentric ripple rings at footsteps, rain drops, and thrown bodies.
4. **Kurosawa Black-and-Gold Woodblock Snap Strictly on Impact Peaks (`uSnap`):** Normal play is clean, calm wet gouache. Only on **perfect deflects (`0.11 s`)**, **environmental smashes (`0.10–0.16 s`)**, and **killing/climax blows (`0.18 s`)** does the finish pass snap into stark sumi-e ink (`#0E1018`), warm rice paper (`#F7F0DE`), and molten gold (`#F2B738`) radial shockwave, then washes smoothly back into wet colour. Under `prefers-reduced-motion`, replace full-screen snap with a local molten-gold ring (`luminance step <= 0.045`).
5. **Zero HUD Clutter — Progress Lives in Sky, Light & Water:** No minimap, no score/combo numbers, no floating enemy health bars, no glowing objective beacons. Each rung bronze bell shifts `uWeather` one step (`0.0 → 0.25 → 0.50 → 0.75 → 0.88 → 1.0`), visibly parting clouds, drying sheen, warming sandstone, and turning dark storm basins into liquid gold mirrors.

---

## 2. Five-State Weather Palette (`uWeather: 0.0 → 1.0`)

Interpolate uniforms smoothly over `3.0 s` on each Bell Ring (and `5.0 s` on Bell V). Values are exact sRGB hex and IEC 61966-2-1 linear RGB (`vec3` ready for shaders). **Render linear, tone-map once** (AgX/ACES blend or clean linear gouache shoulder — never double tone-map).

| Role | `uWeather = 0.00`<br>Heavy Indigo Monsoon | `uWeather = 0.25`<br>Breaking Clouds | `uWeather = 0.50`<br>Golden Rain Shafts | `uWeather = 0.75`<br>Warm Amber Dusk-Break | `uWeather = 1.00`<br>Clear Dawn Gold |
|---|---|---|---|---|---|
| **Sky Zenith** | `#1A2440`<br>`(0.0103, 0.0176, 0.0513)` | `#25385C`<br>`(0.0185, 0.0395, 0.1070)` | `#2D4B73`<br>`(0.0262, 0.0704, 0.1714)` | `#3A608F`<br>`(0.0423, 0.1170, 0.2747)` | `#4E82B5`<br>`(0.0762, 0.2232, 0.4621)` |
| **Sky Horizon / Fog** | `#465874`<br>`(0.0612, 0.0976, 0.1746)` | `#6B7E96`<br>`(0.1470, 0.2086, 0.3050)` | `#9DA39E`<br>`(0.3372, 0.3663, 0.3419)` | `#D4B38E`<br>`(0.6584, 0.4508, 0.2705)` | `#F2CFA0`<br>`(0.8879, 0.6240, 0.3515)` |
| **Cloud Rim Highlight** | `#7B8CA3`<br>`(0.1981, 0.2623, 0.3663)` | `#B5BFC7`<br>`(0.4621, 0.5210, 0.5711)` | `#E5D3AD`<br>`(0.7835, 0.6514, 0.4179)` | `#F7DFB2`<br>`(0.9301, 0.7379, 0.4452)` | `#FFF4DA`<br>`(1.0000, 0.9047, 0.7011)` |
| **Sun / Key Light** | `#9DB0C8`<br>`(0.3372, 0.4342, 0.5776)` | `#D8C8AE`<br>`(0.6867, 0.5776, 0.4233)` | `#F5D08A`<br>`(0.9131, 0.6308, 0.2542)` | `#FFD484`<br>`(1.0000, 0.6584, 0.2307)` | `#FFE7A8`<br>`(1.0000, 0.7991, 0.3916)` |
| **Sandstone Lit (`L`)** | `#A87B56`<br>`(0.3916, 0.1981, 0.0931)` | `#C48E5E`<br>`(0.5520, 0.2705, 0.1119)` | `#D99C62`<br>`(0.6939, 0.3325, 0.1221)` | `#E5A869`<br>`(0.7835, 0.3916, 0.1413)` | `#F0BA7A`<br>`(0.8714, 0.4910, 0.1946)` |
| **Sandstone Mid (`M`)** | `#67575A`<br>`(0.1356, 0.0953, 0.1022)` | `#7D6862`<br>`(0.2051, 0.1384, 0.1221)` | `#927664`<br>`(0.2874, 0.1812, 0.1274)` | `#A38068`<br>`(0.3663, 0.2159, 0.1384)` | `#B38E6E`<br>`(0.4508, 0.2705, 0.1559)` |
| **Sandstone Shadow (`S`)** | `#2E3B56`<br>`(0.0273, 0.0437, 0.0931)` | `#3B4A68`<br>`(0.0437, 0.0685, 0.1384)` | `#455373`<br>`(0.0595, 0.0865, 0.1714)` | `#4C587A`<br>`(0.0723, 0.0976, 0.1946)` | `#56688A`<br>`(0.0931, 0.1384, 0.2542)` |
| **Wet Floor Slab** | `#4A4854`<br>`(0.0685, 0.0648, 0.0887)` | `#5C555B`<br>`(0.1070, 0.0908, 0.1046)` | `#70625C`<br>`(0.1620, 0.1221, 0.1070)` | `#826E60`<br>`(0.2232, 0.1559, 0.1170)` | `#947B66`<br>`(0.2961, 0.1981, 0.1329)` |
| **Water Base Tint** | `#1E2D42`<br>`(0.0130, 0.0262, 0.0545)` | `#294057`<br>`(0.0222, 0.0513, 0.0953)` | `#345063`<br>`(0.0343, 0.0802, 0.1248)` | `#3E5D6D`<br>`(0.0482, 0.1095, 0.1529)` | `#52788C`<br>`(0.0844, 0.1878, 0.2623)` |
| **Rain / Mist Shafts** | `#6D8099`<br>`(0.1529, 0.2159, 0.3185)` | `#8E9FB0`<br>`(0.2705, 0.3467, 0.4342)` | `#C8BE9F`<br>`(0.5776, 0.5149, 0.3467)` | `#E3C79E`<br>`(0.7682, 0.5711, 0.3419)` | `#F7DFB5`<br>`(0.9301, 0.7379, 0.4621)` |

### Atmosphere & Lighting Uniforms per Weather State

| Parameter | `0.00` Monsoon | `0.25` Breaking | `0.50` Gold Shafts | `0.75` Amber Break | `1.00` Dawn Gold |
|---|---|---|---|---|---|
| **Sun Elevation / Azimuth** | `24°` / `-38°` (veiled) | `26°` / `-35°` | `28°` / `-32°` | `22°` / `-28°` | `17°` / `-24°` (low gold) |
| **Key : Fill Ratio** | `1.0 : 0.42` | `1.0 : 0.34` | `1.0 : 0.28` | `1.0 : 0.24` | `1.0 : 0.22` |
| **Fog Density (`exp`)** | `0.0068 /m` | `0.0052 /m` | `0.0040 /m` | `0.0030 /m` | `0.0018 /m` |
| **Rain Sheet Opacity / Slant** | `0.85` / `14°` | `0.55` / `11°` | `0.28` / `8°` (gold lit) | `0.08` / `4°` | `0.00` (clear) |
| **Stone Wet Sheen (`uWet`)** | `0.95` | `0.78` | `0.62` | `0.42` | `0.25` (dew glint) |
| **Wind Gust Strength (`uAir`)** | `1.35` | `1.10` | `0.95` | `0.80` | `0.55` |

---

## 3. Reserved Actor, Hazard & Signal Colours

**One meaning per colour.** Environment geometry and decals may NEVER use a reserved actor or telegraph colour.

| Entity / Role | Hex | Linear RGB | sRGB Luma `Y` | Visual Job & Contrast Rule |
|---|---|---|---|---|
| **Kavi — Warm Ivory Wrap** | `#FAF2E1` | `(0.9560, 0.8879, 0.7529)` | `0.951` | Primary upper-torso value anchor; pops bright against dark monsoon & mid floors |
| **Kavi — Saffron Tunic & Sash** | `#F28C28` | `(0.8879, 0.2623, 0.0212)` | `0.624` | Unmistakable warm hero chroma; brighter & yellower than weathered env banners |
| **Kavi — Deep Indigo Dhoti** | `#1C243B` | `(0.0116, 0.0176, 0.0437)` | `0.142` | Dark lower-body anchor; guarantees high contrast against bright sunlit dawn stone |
| **Kavi — Bronze Piping/Rings** | `#5C3D28` | `(0.1070, 0.0467, 0.0212)` | `0.266` | Crisp tailored trim (`hero/costume.py`), separates ivory/saffron seams |
| **Kavi — Warm Hero Rim** | `#FFE9B8` | `(1.0000, 0.8148, 0.4793)` | `0.918` | Fresnel edge band reserved for Kavi (`width ~0.18`, intensity `0.55–0.85`) |
| **Storm-Warden — Charcoal Cloak** | `#1F2433` | `(0.0137, 0.0176, 0.0331)` | `0.142` | Monolithic dark negative of Kavi (1.0× height); never pure `#000000` |
| **Storm-Warden — Verdigris Trim** | `#529B8E` | `(0.0844, 0.3278, 0.2705)` | `0.516` | Flared collar/mantle silhouette lines + rim `#8CE0D0` `(0.2623, 0.7454, 0.6308)` |
| **Storm-Warden — Bronze Mask** | `#B8844A` | `(0.4793, 0.2307, 0.0685)` | `0.553` | Progressive gold crack channel `#F5BE4F` `(0.9131, 0.5149, 0.0782)` via `uBreak` |
| **Ash-Runner — Ochre-Ash / Sash** | `#6B5E58` / `#C84B31` | `(0.1470, 0.1119, 0.0976)` / `(0.5776, 0.0704, 0.0307)` | `0.381` / `0.429` | Distinct vermilion waist sash (`#C84B31`) differentiates fast skirmisher |
| **Bronze-Warden — Patina Armor** | `#4A5A58` | `(0.0685, 0.1022, 0.0976)` | `0.333` | Heavy dull-teal bronze plate + hammered brass shoulder plates |
| **Gale-Leaper — Slate Cloth** | `#3B4A5E` | `(0.0437, 0.0685, 0.1119)` | `0.282` | Dark agile indigo-slate tunic with pale wind-wrist ribbons |
| **Sacred Verdigris Bronze Bell** | `#3D7A6E` / `#D4A44C` | `(0.0467, 0.1946, 0.1559)` / `(0.6584, 0.3712, 0.0723)` | `0.402` / `0.660` | Monumental landmark hue — cool verdigris patina with polished gold strike rim |
| **Breakable Jali Screen (Teak)** | `#6E442C` | `(0.1559, 0.0578, 0.0252)` | `0.305` | Deep oiled teak lattice framed in pale sandstone; reads clearly as smashable |
| **Env Banner (Muted Terracotta)** | `#B8532A` | `(0.4793, 0.0865, 0.0232)` | `0.426` | Intentionally darker/duller than Kavi's saffron (`#F28C28`) so banners never steal focus |
| **Thermal Wind Mist** | `#F5D78E` | `(0.9131, 0.6795, 0.2705)` | `0.846` | Rising translucent golden-mist ribbons guiding chasm glides |
| **Enemy Telegraph Ember** | `#E84A27` | `(0.8070, 0.0685, 0.0203)` | `0.460` | **RESERVED DANGER:** attack glint, ground rim wipe, `warn.js` outer arrow |
| **Deflect Lock / Perfect Flash** | `#FFF5D1` | `(1.0000, 0.9131, 0.6376)` | `0.956` | **RESERVED TIMING:** last `0.28 s` aim-lock pulse & deflect spark core |
| **Woodblock Snap (Ink / Paper / Gold)** | `#0E1018` / `#F7F0DE` / `#F2B738` | `(0.0044, 0.0052, 0.0091)` / `(0.9301, 0.8714, 0.7305)` / `(0.8879, 0.4735, 0.0395)` | `0.064` / `0.941` / `0.730` | **RESERVED IMPACT:** `uSnap` freeze-frame palette only |
| **Moebius Contour Ink** | `#182032` | `(0.0091, 0.0144, 0.0319)` | `0.124` | Deep indigo-charcoal ink line (never dead `#000000` in normal play) |
| **Dawn White Cranes** | `#F8F3E8` | `(0.9387, 0.8963, 0.8070)` | `0.954` | Crisp backlit silhouettes rising at climax (`uWeather -> 1.0`) |

---

## 4. Figure-Ground Separation Rules (Passing Greyscale & 160px `value.py` in All 5 States)

1. **Bimodal Hero Value Anchor (`0.95` + `0.14` against `0.29–0.50` Floor):**
   - Kavi's upper wrap (`Y_srgb = 0.951`) + warm rim (`0.918`) sits at least **+0.35 luminance above** every wet sandstone floor (`0.290–0.502`) and midtone wall (`0.361–0.586`).
   - When backlit against bright `uWeather = 1.00` dawn sky (`0.832`) or lit sandstone (`0.764`), Kavi's deep indigo dhoti (`0.142`), dark hair, bronze piping (`0.266`), and `1.6 px` Moebius ink outline (`0.124`) hold a **> 4.5:1 dark silhouette edge**.
2. **Background-Quietening Aura (`quiet()` in `look.js`, ported & tuned from Vesper):**
   - Compute `quiet(worldPos)` in the world fragment shader along the camera-to-hero ray: **`1.0` inside `1.2 m` radius directly behind Kavi, smoothly decaying to `0.0` at `3.3 m` radius**, gated to surfaces strictly *behind* Kavi (`dist > heroDist + 1.0 m`, fading in over `1.0–7.0 m` behind him).
   - Inside `quiet > 0`: suppress high-frequency Chand Baori masonry courses, stair riser micro-lines, and hatching by `mix(detail, 0.0, quiet * 0.85)`, and gently pull wall luminance `18%` toward calm mid-slate (`#4A556B` in monsoon, `#7D6E62` in dawn) so intricate carved stone directly behind Kavi never breaks up his silhouette in a 160 px thumbnail. Never widen past `3.3 m` (wider auras visibly grey out the whole stepwell).
3. **Calm Arena Centre, Dense Architectural Edges (70 / 20 / 10 Rule):**
   - Walkable arena floor slabs stay low-frequency and **18–24% darker** than surrounding lit stepwell walls. Puddles, masonry joints, braziers, carved pillars, and jali screens cluster along the perimeter and terraces.
4. **Line-to-Eye Figure Lighting + Contact Grounding (Zero Black Silhouettes):**
   - Light Kavi and enemies using a hybrid world-sun + line-to-eye fill (`cross(up, normalize(camPos - actorPos))` at `0.30` weight) plus a clean Fresnel rim (`pow(1.0 - max(0.0, dot(N, V)), 2.6)`). Even inside deep shaded stepwell galleries at `uWeather = 0.00`, every fighter's torso, arms, and face maintain readable lit/shade planes (minimum actor contrast `>= 2.2:1` against floor).
   - Every grounded actor casts a soft elliptical **contact shadow disc** (`opacity 0.48`, indigo `#141B2E`) pinned `0.03 m` above the floor beneath feet, scaling down cleanly with height off ground — eliminates floating-feet tells instantly.
5. **Camera-to-Hero Occluder Cutout (`aside()` in `look.js`):**
   - Pillars, arch lintels, and hanging banners intersecting the cone between camera and Kavi (`t in (0, 1 - 0.35/L)`, lateral radius `< 0.30 + 0.90*t`) dither/discard cleanly so architecture NEVER blocks Kavi during wall-runs or pillar throws.
6. **Ink Contour Line Weight Hierarchy:**
   - **Hero & Boss:** Inverted-hull outline on `hero-lite.js` / `warden-lite.js` (`#182032`, depth-scaled screen thickness `1.5–2.0 px`, capped so close-ups never bloat).
   - **Architecture:** Depth+normal Sobel edge in finish pass (`0.8–1.1 px`, tint `mix(col * vec3(0.32, 0.36, 0.50), #182032, 0.55)`), fading smoothly to `0.0` between `45 m` and `160 m` so distant stepwells stay airy and painterly.

---

## 5. Shader & Rendering Architecture Contracts (`render/`)

| Subsystem | Technical Requirement & Performance Guardrail (WebGL2 + SwiftShader / Mobile) |
|---|---|
| **Stepped Sandstone (`look.js`)** | `paint3(L, M, S, lit)` with `smoothstep(0.26, 0.34, lit)` & `smoothstep(0.60, 0.68, lit)`. World-space triplanar limestone grain + `14 m` macro-mottle (`±12%` value) faded by `fwidth` screen derivatives so steps never crawl. Height-based base wetness/AO darkening (`0.0–1.4 m` above waterlines). |
| **Shadows (`Shadow` class)** | Single directional sun map (`2048` desktop / `1024` mobile), texel-snapped to player, **9-slice amortized update across frames** (never full-scene re-render every N metres — prevents periodic stutter!). Sample with 9-tap B-spline blur re-cut with `smoothstep(0.40, 0.60, lit)` for crisp ink-clean shadow edges without stair-stepping. |
| **Planar Mirror Water (`water.js`)** | Oblique near-plane clipped reflected camera rendered **every single frame** at `0.55×` desktop / `0.32×` mobile (never alternate frames!). Hide small trim, rain, UI, and swap to `hero-lite.js` inside mirror pass (`~5%` frame cost). Bend steep puddle reflections toward horizon (`abs(v.y) * 0.35 + 0.12`) so puddles never look like black holes. Procedural raindrop rings (`uWeather < 0.7`) + dynamic impact/footstep ring buffer (`8` active ring uniforms: `vec4(x, z, startTime, amp)`). |
| **Weather & Wind (`weather.js`)** | Travelling Papertrails wind front computed purely from `(world.xz, uTime)` (zero per-frame CPU allocations); apply vertex sway (`loose` attribute) **only** to banners, lotus reeds, cloth, and hanging cords — never static masonry. Instanced slanted rain sheets (`<= 2` transparent layers max for mobile fill-rate) culled inside roofed Hall of Screens bounds (`cover` check so rain never falls through solid stone ceilings!). |
| **Cloth Wind-Sash (`cloth.js`)** | Coarse Verlet net (`14 × 4` nodes, `1/120 s` fixed substeps, max 4 substeps, 6 bone capsules) driving a smooth pleated high-res ribbon mesh with satin 3-band shading (`dark valley → saffron cloth → ivory-gold sunlit ridge`). Re-hang cleanly on teleport/respawn (`pin jump > 2 m`). |
| **Woodblock Snap (`uSnap`)** | Single branch in `Finish` pass (`uSnap` in `0..1`): quantizes luma into 3 hard ink/paper/gold thresholds (`<0.24 -> #0E1018`, `<0.62 -> #F2B738` near radial impact or `#182032` dark mid, `>=0.62 -> #F7F0DE`), overlays radial ink speed rays centered on screen-space contact point `uSnapAt`, decays rapidly via `exp(-14 * dt)`. Strictly gated by `0.35 s` minimum cooldown so rapid hits never strobe. |
| **Zero First-Frame Hitch** | At boot (`ready()` behind title screen), draw every material, enemy variant, warden crack state, and `uSnap = 1` once unseen into both `main` and `mir` targets (`compileAsync` + warm render). Use fixed light pool created at boot (`intensity = 0`, never toggle `.visible` or add/remove lights mid-fight). |

---

## 6. AMBAR Anti-Slop & Cheap-Tell Checklist (Pass/Fail Gate per Critic Round)

Every visual critic round (`tour.js` across 6 fixed camera views + `value.py` greyscale & 160 px thumbnails) must verify **ZERO** violations:

- [ ] **No Vesper Neon Leakage:** Zero hot pink (`#ff3f7f`), electric cyan, or dark violet cyberpunk glows anywhere in sandstone, water, or UI.
- [ ] **No Muddy Brown Shadows:** Sample shadowed sandstone pixels; linear Blue must exceed linear Red (`B_lin > R_lin`) in every weather state.
- [ ] **No Blur-as-Painterly:** Zero fullscreen blur, bloom wash on sunlit walls, or fog washing out the sky dome (`material.fog = false` on sky; bloom threshold `> 1.0` linear, restricted to deflect sparks, braziers, bell glints, and golden dawn rim).
- [ ] **No Flat Unarticulated Boxes:** Zero raw `BoxGeometry` monoliths — every stepwell terrace has stepped treads, moulded parapet lips, chamfered pillar capitals/bases, recessed arches, and height-grounded wetness/AO.
- [ ] **No Stepwell Moiré / Shimmer:** Slow camera pan across Sanctuary I's Chand Baori zig-zag steps shows zero crawling stripes or sparkling pixels (procedural riser lines & hatching band-limited by `fwidth`).
- [ ] **No Floating / Unaligned Assets:** Every pillar, brazier, jali frame, banner pole, and actor foot touches stone with contact shadow; rain never clips inside roofed colonnades.
- [ ] **No Identical Wall Twins:** Architectural relief panels, carved arches, and weathered stains use non-repeating prime-lattice seeding (`(col * 9 + row * 5) % N`) + world-space macro-mottle.
- [ ] **Hero Pop at 160 px Greyscale:** In all 6 tour views and all 5 `uWeather` states, Kavi is found in `< 0.5 s` in both full-colour and `value.py` greyscale 160 px thumbnails.
- [ ] **No Cluttered HUD / Generic Landing Page:** Zero floating arcade counters, zero text overlapping text, zero "click to start on black box" title screen, zero eyebrow tags or generic AI copy. Title screen is a full-bleed dramatic live/native frame of AMBAR's monsoon aqueduct & distant Great Bell Spire.
- [ ] **No Frame Pacing Stutter:** `even.cjs` confirms no periodic shadow/reflection frame spikes; `cost.cjs` stays within mobile pixel/draw-call budgets (`< 120` draw calls, zero per-frame JS allocations in hot loops).
