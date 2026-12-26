# AMBAR

A standalone, 100% offline, zero-CDN 3D martial-arts, flow-parkour, and monsoon stepwell adventure in the browser. Playing as Kavi, sprint across a collapsing aqueduct into five monumental Rajasthani stepwell sanctuaries, master timed forearm deflects, auto-vault flying kicks, and synchronized environmental throws, face the adaptive same-size Storm-Warden atop the summit, and sound five bronze bells to clear the monsoon into dawn — with zero numeric HUD clutter and an original bar-synced adaptive score.

## Play Locally

No build step, no `npm install`, no external network requests. Serve the directory over HTTP and open it in a WebGL2 browser:

```bash
cd ambar
python3 -m http.server 8000
# Open http://localhost:8000
```

## Controls

| Action | Desktop (Keyboard / Mouse) | Mobile (Touch) |
|---|---|---|
| Move & Sprint | `W` `A` `S` `D` / Arrow Keys | Left Thumb Stick |
| Look / Orbit | Mouse (click canvas to lock) | Drag Upper Screen |
| Jump · Auto-Vault · Wall-Backflip · Hold Wind-Glide | `Space` | `JUMP` |
| Martial Strike · Vault Flying Kick | `Left Click` / `J` | `HIT` |
| Timed Forearm Deflect · Hold Guard | `Right Click` / `K` | `PARRY` |
| 2-Person Throw · Ring Bell · Evade Dash | `E` / `Shift` | `ACT` |
| Checkpoint Recovery | `R` | — |
| Pause · Sound · Reduced Motion | `Esc` | — |

Completing all five bells unlocks **Stillness Path** (tighter `0.16s` deflect timing, faster Phase 1 boss adaptation, and golden sash trim) on the Title and Dawn End-Card screens.

## Architecture & Credits

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Directory layout, shader uniform contracts, zero-alloc world queries, engine APIs, and `window.ambar` telemetry/QA hooks.
- **[CREDITS.txt](CREDITS.txt)** — Full attribution and licenses for all bundled libraries, fonts, CC0 character/motion assets, and original audio.
- **[docs/DESIGN_BIBLE.md](docs/DESIGN_BIBLE.md)** & **[docs/VISUAL_RULES.md](docs/VISUAL_RULES.md)** — World spatial coordinates, physics/combat frame data, and wet-sandstone / Moebius / Ghibli / Kurosawa visual rules.

## Verification Scope

- **Verified automatically (Headless Chrome + ANGLE SwiftShader WebGL2 & Node):** All 11 automated suites in `tests/` (`tour.js`, `hits.cjs`, `moves.cjs`, `duel.cjs`, `play.cjs`, `phone.cjs`, `roam.cjs`, `even.cjs`, `cost.cjs`, `fair.mjs`, `soundlevels.mjs`), strict `0.0 mm` limb-overlap check across all 84 rigged clips (`hero/touch.py`), and independent multi-round visual critic inspection (`0` console/page errors, `< 120` draw calls, `< 300k` triangles, `0` clipping in 48 kHz OfflineAudioContext + 450 Hz phone HPF audit).
- **Not verified in this remote VM:** Physical mobile phone GPU/thermal frame rate, real thumb touch ergonomics, and live human audition of the rendered score and foley cues on physical speakers/headphones.
