"""The Storm-Warden / Iron-Ringer Option A (Bell-Foundry Marshal) — heavier 48-year-old veteran
marshal build (1.05x height, ~1.22x shoulder/chest breadth, ZERO twin look with Kavi!).

Strictly follows owner-approved Storm-Warden Option A reference (`warden_design_options_v2_1798283371949.jpg`):
  - Sculpted folded dark-indigo Rajasthani turban (`pagri`) crowning the head
  - Separate 3D hammered-bronze Indian temple-guardian mask (`warden-mask` SkinnedMesh with
    COLOR_0 + TEXCOORD_0 aligned to warden-break.webp, ZERO Viking horns!) that hides/shatters
    cleanly on Phase 3 (`uBreak >= 0.90`) revealing the weathered 48yo bearded veteran face!
  - Sculpted 3D salt-and-pepper veteran beard tucked cleanly inside the mask cavity
  - MASSIVE asymmetric hammered-bronze left shoulder-plate curved like a cast temple bell
  - Heavy diagonal leather baldric + wide leather belt with hammered-bronze foundry buckle
  - Heavy belted ankle-length slate-indigo monsoon *choga* coat flared wide at the hem
  - Thick ringed hammered-bronze forearm deflect-bracers + loose pale inner trousers + Rajasthani jutti boots
"""
from __future__ import annotations

import math
import numpy as np

from mesh_ops import (
    BONES,
    EYE_SCALE,
    Piece,
    arm_coords,
    bone_weight,
    disc,
    ease,
    iron,
    join,
    leg_angle,
    load_human,
    make_eye,
    near,
    normals,
    piping,
    relax,
    rgb,
    smooth_egg_face,
    tube,
    unit,
)

# Option A (Bell-Foundry Marshal) palette
CHOGA_SLATE = "#36445b"
CHOGA_MID = "#485975"
CHOGA_DARK = "#222b3b"
CHOGA_LINING = "#273a42"
TURBAN_BASE = "#2d3b54"
TURBAN_LIT = "#4b5e7c"
TURBAN_DEEP = "#1c2536"
TROUSER_KHAKI = "#c9bda5"
TROUSER_SHADE = "#9d917a"
LEATHER = "#573b27"
LEATHER_DARK = "#3a2518"
BRONZE_BASE = ("#b68542", 0.52)
BRONZE_LIT = ("#dab066", 0.58)
BRONZE_DARK = "#624321"
PATINA = "#4c6d63"
BEARD_SILVER = "#cdd3db"
BEARD_DARK = "#363b45"
GUARD_HAIR = "#1d2028"
GUARD_HAIR_SHEEN = "#343b48"
SKIN = "#9e6545"


def surface_snap(piece: Piece, target_pt: np.ndarray, lift: float = 0.002) -> tuple[np.ndarray, np.ndarray]:
    d = np.linalg.norm(piece.v - target_pt[None], axis=1)
    idx = np.argsort(d)[:6]
    w = 1.0 / (d[idx] + 1e-4)
    w /= w.sum()
    pos = (piece.v[idx] * w[:, None]).sum(0)
    nrm = unit((piece.n[idx] * w[:, None]).sum(0))
    return pos + nrm * lift, nrm


def blend_spherical_normals(piece: Piece, center: np.ndarray, weight: float = 0.72) -> Piece:
    sph = unit(piece.v - center[None])
    own = normals(piece.v, piece.f)
    piece.a[:, 3:6] = unit(sph * weight + own * (1.0 - weight))
    return piece


def build_guard_cropped_hair(joints: dict[str, np.ndarray], head: Piece) -> Piece:
    """Clean short-cropped dark warrior hair hugging the skull beneath warden-regalia.

    When `warden-regalia` (turban + bell pauldron) is hidden on regular stepwell guards, this gives
    every guard a sleek, crisp military-cropped head with ZERO holes/seams. Stays <= 3.8 mm off
    the skull so it sits >= 10 mm cleanly INSIDE the boss's Rajasthani turban with zero pokethrough!
    """
    x0 = float(joints["head"][0])
    z_eye = float(joints["l-eye"][2])
    skull_c = np.array([x0 + 0.004, 0.0, z_eye + 0.022])

    def hairline_z(p: Piece) -> np.ndarray:
        x, ay = p.v[:, 0], np.abs(p.v[:, 1])
        # Clean warrior hairline above stern brows (z_eye+0.032), neat temple taper, crisp nape fade
        front_h = z_eye + 0.032 - 0.010 * ease((ay - 0.022) / 0.024)
        temple = -0.024 * ease((ay - 0.044) / 0.012) * ease((x - (x0 - 0.006)) / 0.020) * ease((x0 + 0.054 - x) / 0.018)
        back_side = -0.024 * ease((x0 + 0.022 - x) / 0.042)
        nape_drop = -0.034 * ease((x0 - 0.012 - x) / 0.034)
        return front_h + temple + back_side + nape_drop

    ears = lambda p: (np.abs(p.v[:, 1]) > 0.054) & (p.v[:, 2] < z_eye + 0.009) & (p.v[:, 0] < x0 + 0.022)  # noqa: E731
    cap = head.cut(lambda p: np.where(ears(p), 0.02, hairline_z(p) - p.v[:, 2]))[0]
    depth = ease((cap.v[:, 2] - hairline_z(cap)) / 0.022)
    crown = ease((cap.v[:, 2] - (z_eye + 0.028)) / 0.038)
    # Compact <= 3.8 mm cropped warrior hair volume (sits completely inside boss turban!)
    cap.push(0.0014 + 0.0016 * depth + 0.0010 * crown)
    cap.a[:, :3] = relax(cap.v, cap.f, 3, 0.30)
    cap.a[:, 3:6] = normals(cap.v, cap.f)
    # Smooth subtle slate sheen on crown normals (zero sawtooth cuts!)
    c_base = rgb(GUARD_HAIR)
    c_sheen = rgb(GUARD_HAIR_SHEEN)
    t_sh = np.clip((cap.n[:, 2] - 0.38) / 0.55, 0.0, 1.0) * 0.65
    cap.a[:, 6:10] = c_base[None] * (1.0 - t_sh[:, None]) + c_sheen[None] * t_sh[:, None]
    cap = blend_spherical_normals(cap.hem(0.0022, GUARD_HAIR), skull_c, weight=0.78)
    # Rigid Head-bone skinning
    cap.a[:, 10 : 10 + len(BONES)] = 0.0
    cap.a[:, 10 + BONES.index("Head")] = 1.0
    return cap


def build_rajasthani_turban(joints: dict[str, np.ndarray], head: Piece) -> Piece:
    """Sculpted folded dark-indigo Rajasthani turban (pagri) wrapped snugly around the brow,
    temples, and crown of the Bell-Foundry Marshal (Option A — zero floating rim or bald gap!)."""
    x0 = float(joints["head"][0])
    z_eye = float(joints["l-eye"][2])
    # Center aligned directly to actual skull crown center (x ~ x0+0.007, z lowered ~4cm from old cap!)
    center = np.array([x0 + 0.007, 0.0, z_eye + 0.036])
    W = "Head"
    out: list[Piece] = []

    # 1. Core snug folded pagri dome wrapping down over forehead (inverted-V arch), temples, and nape!
    n_u, n_v = 40, 20
    u = np.linspace(0.0, 2.0 * math.pi, n_u, endpoint=False)
    v = np.linspace(0.0, 1.0, n_v)
    U, V = np.meshgrid(u, v)

    # Lower rim hugs skull snugly: inverted-V brow arch in front (z_eye+0.036, revealing stern eyebrows cleanly!),
    # dipping right above ears on sides (z_eye+0.011), and cleanly covering back of skull/nape (z_eye-0.008) — ZERO bald gap!
    front_peak = np.maximum(0.0, np.cos(U)) ** 2.0
    back_drop = np.maximum(0.0, -np.cos(U)) ** 1.4
    z_rim = z_eye + 0.011 + 0.025 * front_peak - 0.019 * back_drop
    z_apex = z_eye + 0.118  # regal rounded pagri crown (~3.5 cm lower & sleeker than old saucer!)

    # Snug folded turban profile: hugs skull at rim (V=0), swells naturally over temples (V~0.40),
    # and closes smoothly into a rounded dome (V=1.0) with NO flying-saucer flare or top nipple!
    top_close = np.cos(V * math.pi * 0.5) ** 0.72
    belly = np.sin(V * math.pi) ** 0.85
    # Subtle sculpted left-over-right diagonal pagri cloth pleats
    pleat_phase = V * 18.0 + U * 1.5
    pleat_bump = (0.0026 * np.sin(pleat_phase) + 0.0018 * np.sin(V * 14.0 - U * 1.5 + 1.0)) * np.sin(V * math.pi)

    rx = (0.088 + 0.020 * belly) * top_close + pleat_bump
    ry = (0.068 + 0.028 * belly) * top_close + pleat_bump

    # Gentle backward lean toward crown apex
    x_shift = -0.008 * (V**1.2)
    X = center[0] + x_shift + rx * np.cos(U)
    Y = center[1] + ry * np.sin(U)
    Z = z_rim + (z_apex - z_rim) * (np.sin(V * math.pi * 0.5) ** 0.86)

    pts = np.stack([X, Y, Z], axis=-1).reshape(-1, 3)
    # Smooth inner-tucked bottom cap so looking from below never reveals a gap
    rim_in_x = center[0] + 0.056 * np.cos(u)
    rim_in_y = center[1] + 0.044 * np.sin(u)
    rim_in_z = (z_eye + 0.011 + 0.025 * (np.maximum(0.0, np.cos(u)) ** 2.0) - 0.019 * (np.maximum(0.0, -np.cos(u)) ** 1.4)) + 0.005
    inner_rim = np.stack([rim_in_x, rim_in_y, rim_in_z], axis=-1)
    top_cap = np.array([[center[0] - 0.008, 0.0, z_apex + 0.001]])
    bot_cap = np.array([[center[0], 0.0, z_eye + 0.008]])
    V_all = np.concatenate([pts, inner_rim, top_cap, bot_cap], axis=0)
    idx_in0 = len(pts)
    idx_top = len(pts) + n_u
    idx_bot = len(pts) + n_u + 1

    F = []
    for j in range(n_v - 1):
        for i in range(n_u):
            a = j * n_u + i
            b = j * n_u + (i + 1) % n_u
            c = (j + 1) * n_u + i
            d = (j + 1) * n_u + (i + 1) % n_u
            F.extend([(a, b, c), (b, d, c)])
    for i in range(n_u):
        ni = (i + 1) % n_u
        F.append(((n_v - 1) * n_u + i, (n_v - 1) * n_u + ni, idx_top))
        # Close bottom rim cleanly inward onto skull
        F.append((i, idx_in0 + i, ni))
        F.append((ni, idx_in0 + i, idx_in0 + ni))
        F.append((idx_bot, idx_in0 + ni, idx_in0 + i))
    F = np.array(F, dtype=int)
    turban = Piece.make(V_all, F, W, TURBAN_BASE)

    # Smooth vertex-interpolated cloth fold shading (zero jagged sawtooth triangle cuts!)
    c_base = rgb(TURBAN_BASE)
    c_lit = rgb(TURBAN_LIT)
    c_deep = rgb(TURBAN_DEEP)
    ang = np.arctan2(turban.v[:, 1], turban.v[:, 0] - center[0])
    v_norm = np.clip((turban.v[:, 2] - (z_eye + 0.008)) / 0.110, 0.0, 1.0)
    fold_wave = 0.5 + 0.5 * np.sin(v_norm * 18.0 + ang * 1.5)
    t_lit = np.clip((fold_wave - 0.45) / 0.55, 0.0, 1.0) * (0.45 + 0.55 * v_norm)
    t_deep = np.clip((0.40 - fold_wave) / 0.40, 0.0, 1.0) * (0.85 - 0.35 * v_norm)
    cols = c_base[None] * (1.0 - t_lit[:, None]) + c_lit[None] * t_lit[:, None]
    cols = cols * (1.0 - t_deep[:, None] * 0.72) + c_deep[None] * (t_deep[:, None] * 0.72)
    # Darken recessed inner-underside rim
    cols[idx_in0:] = c_deep
    turban.a[:, 6:10] = cols
    turban = blend_spherical_normals(turban, center, weight=0.68)
    out.append(turban)

    # 2. Snug layered crossed Rajasthani pagri wrap folds (two tiers on each side — classic Option A V-wrap!)
    for tier, (z_off, r_off, rad_xy, col) in enumerate((
        (0.000, 0.002, (0.0135, 0.0080), TURBAN_LIT),   # lower brow-framing V-fold cleanly above eyebrows & hugging temples
        (0.024, 0.005, (0.0135, 0.0082), TURBAN_BASE),  # upper temple-sweeping layered pagri fold
    )):
        for sg in (1.0, -1.0):
            q = np.radians(np.linspace(-14.0, 148.0, 25))
            wrap_pts = []
            for k, a in enumerate(q):
                t_a = k / (len(q) - 1)
                # Slightly asymmetric overlap at front center so left fold crosses cleanly over right
                front_over = (0.0032 if sg > 0 else 0.0) * (1.0 - ease(t_a / 0.25))
                arch = math.sin(t_a * math.pi)
                # Hugs forehead V-arch cleanly above brows, drops snug over temples/ears, sweeps up around crown!
                r_x = 0.088 + r_off + 0.007 * arch + front_over - 0.010 * (t_a**1.6)
                r_y = 0.068 + r_off + 0.014 * arch - 0.008 * (t_a**1.6)
                z_w = (
                    z_eye + 0.038 + z_off
                    - 0.020 * math.sin(min(1.0, t_a * 2.2) * math.pi * 0.65)
                    + (0.044 - 0.008 * tier) * (t_a**1.25)
                )
                wrap_pts.append(np.array([center[0] - 0.004 * t_a + r_x * math.cos(a), sg * r_y * math.sin(a), z_w]))
            rads = [
                (rad_xy[0] * (0.85 + 0.22 * math.sin(k / (len(q) - 1) * math.pi)), rad_xy[1])
                for k in range(len(q))
            ]
            band_col = col if (sg > 0 or tier == 1) else TURBAN_BASE
            band = tube(wrap_pts, rads, W, band_col, n=12, sub=2)
            out.append(blend_spherical_normals(band, center, weight=0.72))

    # 3. Clean continuous antique-gold/bronze woven pagri accent stripe tucked along the folded brow tier!
    for sg in (1.0, -1.0):
        q_g = np.radians(np.linspace(-6.0, 140.0, 26))
        gold_pts = []
        for k, a in enumerate(q_g):
            t_a = k / (len(q_g) - 1)
            arch = math.sin(t_a * math.pi)
            r_x = 0.092 + 0.007 * arch - 0.010 * (t_a**1.6)
            r_y = 0.072 + 0.014 * arch - 0.008 * (t_a**1.6)
            z_g = z_eye + 0.046 - 0.018 * math.sin(min(1.0, t_a * 2.2) * math.pi * 0.65) + 0.040 * (t_a**1.25)
            gold_pts.append(np.array([center[0] - 0.004 * t_a + r_x * math.cos(a), sg * r_y * math.sin(a), z_g]))
        gold_trim = tube(gold_pts, [(0.0030, 0.0024)] * len(gold_pts), W, BRONZE_LIT, n=8, sub=2)
        out.append(blend_spherical_normals(gold_trim, center, weight=0.65))

    return join(*out)


def build_veteran_3d_beard(joints: dict[str, np.ndarray], front: Piece) -> Piece:
    """Sculpted 3D salt-and-pepper veteran beard hugging lower jaw/chin (cleanly hidden inside warden-mask!)."""
    z_mouth = float(joints["mouth"][2]) - 0.056  # right below mouth slit

    # Extract lower jaw/chin patch from front face mesh, push out cleanly +4.5mm (stays inside +7.5mm mask!)
    def beard_field(p: Piece) -> np.ndarray:
        z, ay, x = p.v[:, 2], np.abs(p.v[:, 1]), p.v[:, 0]
        # Covers chin & jawline below mouth, tapering up cheek sides toward ears (cleanly excludes mouth & eyes!)
        upper_cut = z - (z_mouth + 0.001 + 0.036 * ease((ay - 0.020) / 0.032))
        back_cut = (joints["head"][0] + 0.006) - x
        return np.maximum(upper_cut, back_cut)

    beard = front.cut(beard_field)[0]
    if len(beard.f) == 0:
        return Piece.empty()
    chin_t = ease((z_mouth - beard.v[:, 2]) / 0.032) * ease((0.042 - np.abs(beard.v[:, 1])) / 0.032)
    # Sculpted full trim veteran beard volume (compact enough to sit completely INSIDE the 3D bronze mask!)
    beard.push(0.0020 + 0.0035 * chin_t)
    beard.a[:, 2] -= 0.0032 * chin_t  # slight downward beard taper under chin
    beard.a[:, :3] = relax(beard.v, beard.f, 2, 0.35 * chin_t)
    beard.a[:, 3:6] = normals(beard.v, beard.f)

    # Pure smooth organic salt-and-pepper tonal blend (ZERO vertical stripes or banding!):
    # Dark charcoal-slate roots along upper cheeks/jaw, transitioning smoothly into weathered steel-grey
    # across the lower jaw and soft natural silver-grey across the chin (matches Option A Unmasked!).
    c_dark = rgb(BEARD_DARK)
    c_mid = rgb("#5d6470")
    c_silver = rgb("#9ba3af")
    ay = np.abs(beard.v[:, 1])
    z = beard.v[:, 2]
    chin_zone = ease((z_mouth - 0.004 - z) / 0.028) * ease((0.034 - ay) / 0.026)
    jaw_grey = ease((z_mouth + 0.008 - z) / 0.036) * (0.38 + 0.36 * ease((0.044 - ay) / 0.028))
    w_mid = np.clip(jaw_grey * 0.65, 0.0, 0.72)
    w_sil = np.clip(chin_zone * 0.60, 0.0, 0.62)
    cols = c_dark[None] * (1.0 - w_mid[:, None]) + c_mid[None] * w_mid[:, None]
    cols = cols * (1.0 - w_sil[:, None]) + c_silver[None] * w_sil[:, None]
    beard.a[:, 6:10] = cols
    return beard.hem(0.003, BEARD_DARK)


def build_temple_bronze_mask(joints: dict[str, np.ndarray], front: Piece) -> Piece:
    """Real 3D hammered-bronze Indian temple-guardian mask (`warden-mask` SkinnedMesh, ZERO Viking horns!).

    Exported as a dedicated SkinnedMesh named `warden-mask` with BOTH COLOR_0 (hammered bronze
    relief & patina shading) AND TEXCOORD_0 (aligned to warden-break.webp) so:
      - Phase 1 (uBreak=0.0): solid forged 3D bronze guardian faceplate with sharp beveled planes
      - Phase 2 (uBreak=0.5): molten-gold cracks blaze across the 3D bronze surface
      - Phase 3 (uBreak>=0.9): actors/warden.js hides `warden-mask` cleanly, revealing the bearded veteran!
    """
    z_eye = float(joints["l-eye"][2])
    y_eye = float(joints["l-eye"][1])  # ~0.0222
    x_head = float(joints["head"][0])

    # Cut clean forged temple-guardian faceplate from front face mesh (tucks neatly under snug turban brow!)
    def mask_field(p: Piece) -> np.ndarray:
        z, ay, x = p.v[:, 2], np.abs(p.v[:, 1]), p.v[:, 0]
        # Slightly trimmer forehead height (0.064) so top edge tucks right beneath the pagri V-fold!
        outer = np.hypot(ay / 0.055, (z - (z_eye - 0.027)) / 0.064) - 1.0
        back_clip = (x_head + 0.018) - x
        # Crisp almond eye aperture cutouts so the veteran's open eyes glint sternly through the bronze!
        eye_hole = 1.0 - np.hypot((ay - y_eye) / 0.0138, (z - (z_eye - 0.0005)) / 0.0076)
        return np.maximum(np.maximum(outer, back_clip), eye_hole)

    mask = front.cut(mask_field)[0]
    # Flatten fleshy organic lip/nostril/jowl curvature slightly before stamping crisp metal temple bevels!
    ay = np.abs(mask.v[:, 1])
    z = mask.v[:, 2]
    fleshy_zone = ease(((z_eye - 0.012) - z) / 0.028) * ease((0.044 - ay) / 0.016)
    mask.a[:, :3] = relax(mask.v, mask.f, 5, 0.42 * fleshy_zone)
    mask.a[:, 3:6] = normals(mask.v, mask.f)

    # Sculpt sharp forged hammered-bronze architectural relief (less fleshy/round, crisp temple bevels!):
    # Base +7.8mm clears the 3D beard completely; sharp V-angled brow ridge, faceted angular nose keel,
    # chiseled cheekbone bevels with hollow lower-cheek recess, beveled chin shield, austere mouth groove!
    ay = np.abs(mask.v[:, 1])
    z = mask.v[:, 2]
    brow_z = z_eye + 0.0145 + 0.0050 * ease((ay - 0.008) / 0.032)
    brow_ridge = 0.0048 * np.exp(-((z - brow_z) / 0.0052) ** 2) * ease((0.048 - ay) / 0.012)
    nose_keel = (
        0.0052
        * np.maximum(0.0, 1.0 - ay / 0.0095)
        * ease((z - (z_eye - 0.041)) / 0.008)
        * ease(((z_eye + 0.022) - z) / 0.010)
    )
    # Trim fleshy nostril lobe width so nose reads as a cast bronze ridge
    nostril_trim = -0.0022 * np.exp(-((ay - 0.014) / 0.0065) ** 2) * np.exp(-((z - (z_eye - 0.035)) / 0.0075) ** 2)
    # Sharp angled cheekbone bevel + recessed hollow lower-cheek plane (eliminates puffy round cheeks!)
    cheek_z = z_eye - 0.016 + 0.0055 * ease((ay - 0.022) / 0.022)
    cheek_bevel = 0.0036 * np.exp(-((z - cheek_z) / 0.0068) ** 2) * ease((ay - 0.014) / 0.012) * ease((0.050 - ay) / 0.010)
    cheek_hollow = -0.0026 * np.exp(-((z - (z_eye - 0.036)) / 0.014) ** 2) * ease((ay - 0.018) / 0.014) * ease((0.048 - ay) / 0.012)
    # Angular forged chin shield + crisp carved horizontal bronze mouth groove
    chin_plate = 0.0034 * ease(((z_eye - 0.056) - z) / 0.016) * ease((0.028 - ay) / 0.010)
    mouth_groove = -0.0024 * np.exp(-((z - (z_eye - 0.051)) / 0.0026) ** 2) * ease((0.022 - ay) / 0.006)

    mask.push(0.0078 + brow_ridge + nose_keel + nostril_trim + cheek_bevel + cheek_hollow + chin_plate + mouth_groove)
    mask.a[:, 3:6] = normals(mask.v, mask.f)
    mask.a[:, 6:10] = rgb(*BRONZE_BASE)

    # Hammered bronze architectural shading: bright hammered bevels on brow/nose/cheekbones, dark eye/mouth recesses!
    mask = mask.paint(
        lambda p: 0.0022 - (
            0.0044 * np.exp(-((p.v[:, 2] - (z_eye + 0.0145 + 0.0050 * ease((np.abs(p.v[:, 1]) - 0.008) / 0.032))) / 0.0052) ** 2)
            + 0.0048 * np.maximum(0.0, 1.0 - np.abs(p.v[:, 1]) / 0.0080) * ease((p.v[:, 2] - (z_eye - 0.040)) / 0.008)
            + 0.0030 * np.exp(-((p.v[:, 2] - (z_eye - 0.016 + 0.0055 * ease((np.abs(p.v[:, 1]) - 0.022) / 0.022))) / 0.0055) ** 2) * ease((np.abs(p.v[:, 1]) - 0.016) / 0.010)
        ),
        BRONZE_LIT,
    )
    # Dark hammered recess around eye sockets & austere closed bronze temple mouth line
    mask = mask.paint(
        lambda p: np.hypot((np.abs(p.v[:, 1]) - y_eye) / 0.0175, (p.v[:, 2] - (z_eye - 0.0005)) / 0.0108) - 1.0,
        BRONZE_DARK,
    )
    mask = mask.paint(
        lambda p: np.where(
            (np.abs(p.v[:, 1]) < 0.019) & (np.abs(p.v[:, 2] - (z_eye - 0.051)) < 0.0028),
            -1.0,
            1.0,
        ),
        BRONZE_DARK,
    )
    # Subtle oxidized temple-foundry verdigris patina in cheek filigree grooves
    mask = mask.paint(
        near(lambda p: np.abs(p.v[:, 1]) - 0.035 + (p.v[:, 2] - (z_eye - 0.028)) * 0.25, 0.0022),
        PATINA,
    )
    # Thick solid 5.5mm forged-bronze edge bevel so mask has real metal thickness in 3/4 and profile!
    mask = mask.hem(0.0055, BRONZE_DARK).weld().tidy()
    # Ensure 100% rigid Head-bone skinning so the forged bronze faceplate never stretches like skin!
    mask.a[:, 10 : 10 + len(BONES)] = 0.0
    mask.a[:, 10 + BONES.index("Head")] = 1.0
    return mask


def build_bell_shoulder_pauldron(joints: dict[str, np.ndarray]) -> Piece:
    """MASSIVE asymmetric hammered-bronze LEFT shoulder-plate curved like a cast temple bell (Option A!)."""
    sh = joints["l-shoulder"]
    el = joints["l-elbow"]
    # Bell pauldron dome sits boldly over the LEFT shoulder cap (+Y > 0), flaring outward like a cast temple bell!
    bell_c = np.array([float(sh[0]) + 0.002, float(sh[1]) + 0.022, float(sh[2]) + 0.014])

    n_u, n_v = 28, 14
    # Covers outer/top/front/back of left deltoid cleanly without poking into neck or chest!
    u = np.linspace(-math.pi * 0.62, math.pi * 0.68, n_u)  # 0 = straight +Y (outer left shoulder)
    v = np.linspace(0.0, 1.0, n_v)  # 0 = upper shoulder-ridge near collar, 1 = flared lower bell rim!
    R_pts = []
    W_rows = []
    for side in (0, 1):
        thick = 0.0085 * side
        for j in range(n_v):
            t = float(v[j])
            # Temple bell profile: rounded dome at shoulder top (t=0..0.5) flaring cleanly into a thick bell lip (t=0.75..1.0)!
            phi = 0.28 + t * 1.48  # polar angle down from top of shoulder
            flare = 0.024 * (t**2.6)
            ring_band = 0.0042 * math.exp(-((t - 0.72) / 0.06) ** 2) + 0.0050 * math.exp(-((t - 0.94) / 0.05) ** 2)
            rad_h = 0.118 * math.sin(phi) + flare + ring_band - thick
            rad_z = 0.098 * math.cos(phi) - 0.020 * (t**2.0) - thick * 0.4
            # Slight downward & outward follow along upper arm axis
            arm_dir = unit(el - sh)
            for i, a in enumerate(u):
                # Local frame: +Y = outward, +X = front, +Z = up
                px = bell_c[0] + rad_h * math.sin(a) * 0.92 + arm_dir[0] * 0.032 * t
                py = bell_c[1] + rad_h * math.cos(a) * 1.06 + arm_dir[1] * 0.040 * t
                pz = bell_c[2] + rad_z + arm_dir[2] * 0.035 * t
                R_pts.append([px, py, pz])
                # Clavicle-dominant shoulder weighting (anatomically true for a cast pauldron, keeps L_Upperarm capsule clean!)
                w_row = np.zeros(len(BONES))
                u_mix = 0.34 * t + 0.08
                w_row[BONES.index("L_Upperarm")] = u_mix
                w_row[BONES.index("L_Clavicle")] = 0.56
                w_row[BONES.index("Spine2")] = max(0.0, 0.44 - u_mix)
                W_rows.append(w_row)

    k_side = n_v * n_u
    F = [
        tri if s == 0 else tri[::-1]
        for s in (0, 1)
        for j in range(n_v - 1)
        for i in range(n_u - 1)
        for b in [s * k_side + j * n_u + i]
        for tri in ((b, b + 1, b + n_u), (b + 1, b + n_u + 1, b + n_u))
    ]
    # Close perimeter rim cleanly with solid metal edge!
    rim = (
        [(i, i + 1) for i in range(n_u - 1)]
        + [((n_v - 1) * n_u + i + 1, (n_v - 1) * n_u + i) for i in range(n_u - 1)]
        + [((j + 1) * n_u, j * n_u) for j in range(n_v - 1)]
        + [(j * n_u + n_u - 1, (j + 1) * n_u + n_u - 1) for j in range(n_v - 1)]
    )
    F += [tri for a, b in rim for tri in ((a, b, a + k_side), (b, b + k_side, a + k_side))]

    pauldron = Piece.make(np.array(R_pts), np.array(F), np.array(W_rows), BRONZE_BASE)
    pauldron.a[k_side:, 6:10] = rgb(BRONZE_DARK)
    # Polished gold-bronze bell lip & raised cast foundry ring + weathered oxidized verdigris patina patch!
    z_lip = bell_c[2] - 0.055
    pauldron = pauldron.paint(lambda p: p.v[:, 2] - z_lip, BRONZE_LIT)
    pauldron = pauldron.paint(near(lambda p: p.v[:, 2] - (z_lip + 0.022), 0.0055), BRONZE_DARK)
    pauldron = pauldron.paint(
        lambda p: np.hypot(p.v[:, 0] - (bell_c[0] + 0.035), p.v[:, 2] - (bell_c[2] + 0.015)) - 0.038,
        PATINA,
    )
    # Sculpted bronze foundry rivets crowning the temple-bell pauldron!
    out = [pauldron]
    for dx, dy, dz in ((0.055, 0.092, -0.010), (-0.052, 0.092, -0.010), (0.002, 0.118, 0.024)):
        rv_p = bell_c + np.array([dx, dy, dz])
        rv_n = unit(np.array([dx, dy, dz]))
        out.append(disc(rv_p, rv_n, 0.0085, BRONZE_LIT, "L_Clavicle", lift=0.001, dome=0.004, k=12))
    return join(*out)


def pieces(npz_path: str) -> tuple[dict[str, Piece], dict[str, np.ndarray]]:
    """Build Storm-Warden Option A's complete skinned body, face, lash, and 3D warden-mask meshes."""
    P, J = load_human(npz_path, skin_hex=SKIN)
    body = P["body"]
    z_eye = float(J["l-eye"][2])
    z_neck = float(J["neck"][2])
    z_waist = float(J["spine-4"][2]) + 0.025

    def not_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand", "R_Upperarm", "R_Forearm", "R_Hand") < 0.30

    def is_left_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand") > 0.26

    def is_right_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "R_Upperarm", "R_Forearm", "R_Hand") > 0.26

    def is_trunk(p: Piece) -> np.ndarray:
        return ~is_left_arm(p) & ~is_right_arm(p)

    # ---- 1. Head split (front = UV weathered 48yo veteran face; warden-mask = separate 3D bronze SkinnedMesh!)
    # Restrict head cut strictly to neck column (|y| < 0.078) so broad trapezius shoulder-tops stay on rest -> choga!
    head_cut_z = z_neck - 0.002
    head, rest = body.cut(lambda p: np.where(np.abs(p.v[:, 1]) < 0.078, head_cut_z - p.v[:, 2], 1.0))
    front, back = head.cut(
        lambda p: -(p.v[:, 0] - J["head"][0] - 0.004 + np.clip(z_neck + 0.044 - p.v[:, 2], 0.0, 1.0) * 0.30)
    )
    # Paint clean cropped warrior hairline on back scalp so regular guards (warden-regalia hidden) have zero bare scalp seam!
    ears_w = lambda p: (np.abs(p.v[:, 1]) > 0.054) & (p.v[:, 2] < z_eye + 0.009)  # noqa: E731
    hairline_w = (
        lambda p: z_eye
        + 0.030
        - 0.024 * ease((J["head"][0] + 0.022 - p.v[:, 0]) / 0.042)
        - 0.034 * ease((J["head"][0] - 0.012 - p.v[:, 0]) / 0.034)
    )
    back = back.paint(lambda p: np.where(ears_w(p), 0.01, hairline_w(p) - p.v[:, 2]), GUARD_HAIR)
    out: list[Piece] = [back]

    # Build the separate 3D forged bronze mask (`warden-mask`) + sculpted 3D salt-and-pepper veteran beard!
    warden_mask = build_temple_bronze_mask(J, front)
    beard_3d = build_veteran_3d_beard(J, front)
    if len(beard_3d.f):
        out.append(beard_3d)

    # ---- 2. Loose Pale Khaki Inner Martial Trousers + Bare Weathered Veteran Hands + Neck
    suit = rest.copy()
    suit.a[:, 6:10] = rgb(TROUSER_KHAKI)
    leg_drape = np.where(not_arm(suit), ease((suit.v[:, 2] - 0.20) / 0.14) * ease((0.72 - suit.v[:, 2]) / 0.10), 0.0)
    ang_l = leg_angle(suit, J)
    outer_l = 0.28 + 0.72 * ease((np.sin(ang_l) + 0.45) / 0.90)
    suit.push(0.0145 * leg_drape * outer_l)
    suit.a[:, 3:6] = normals(suit.v, suit.f)
    suit = suit.paint(lambda p: np.where(not_arm(p) & (p.v[:, 2] < 0.72), 0.46 + np.sin(leg_angle(p, J)), 1.0), TROUSER_SHADE)
    # Bare weathered hands & inner neck skin (zero white under-mesh on neck!)
    suit = suit.paint(lambda p: np.where(bone_weight(p, "L_Hand", "R_Hand") > 0.22, -1.0, 1.0), SKIN)
    suit = suit.paint(lambda p: np.where(not_arm(p) & (p.v[:, 2] > z_neck - 0.036), -1.0, 1.0), SKIN)

    loose = rest.copy()
    keep_head = 1.0 - ease((rest.v[:, 2] - z_neck) / 0.02)
    U = relax(rest.v, rest.f, 24, 0.48 * keep_head)
    U = iron(U, rest.f, low=z_waist + 0.01, high=z_neck - 0.01, wide=0.19)
    loose.a[:, :3] = U
    loose.a[:, 3:6] = normals(U, rest.f)

    # ---- 3. Heavy Long-Sleeved Slate-Indigo Monsoon *Choga* Coat Upper Body (Option A!)
    def choga_field(p: Piece) -> np.ndarray:
        z, ay = p.v[:, 2], np.abs(p.v[:, 1])
        # Allow broad shoulder/trapezius tops (|y| > 0.060) to extend cleanly above z_neck while framing neck opening
        top_z = z_neck - 0.002 + 0.030 * ease((ay - 0.056) / 0.022)
        d = np.maximum(z_waist - 0.025 - z, z - top_z)
        d = np.where(is_left_arm(p), (arm_coords(p, J, "l")[0] - 1.38) * 0.10, d)
        d = np.where(is_right_arm(p), (arm_coords(p, J, "r")[0] - 1.38) * 0.10, d)
        return d

    choga = loose.cut(lambda p: np.where((p.v[:, 2] > 0.62) & (p.v[:, 2] < z_neck + 0.035), -0.5, 0.5))[0]
    choga = choga.cut(choga_field)[0]
    # Generous tailored clearance including +8.5mm extra upper-back outward push so ZERO under-mesh ever pokes through!
    choga.push(
        lambda p: 0.0175
        + 0.0070 * ease((z_waist + 0.04 - p.v[:, 2]) / 0.06) * is_trunk(p)
        + 0.0085 * is_trunk(p) * ease((-0.005 - p.v[:, 0]) / 0.045) * ease((p.v[:, 2] - (z_waist + 0.08)) / 0.10)
        + 0.0045 * is_trunk(p) * ease((p.v[:, 2] - (z_neck - 0.055)) / 0.035)
        + 0.0020 * (is_left_arm(p) | is_right_arm(p))
    )
    choga.a[:, 3:6] = normals(choga.v, choga.f)
    choga.a[:, 6:10] = rgb(CHOGA_SLATE)

    # Subtle traditional *choga* lapel overlap + diagonal heavy leather baldric strap (left shoulder -> right hip!)
    front_chest = lambda p: is_trunk(p) & (p.v[:, 0] > 0.014) & (p.v[:, 2] > z_waist - 0.02)  # noqa: E731
    slant = lambda z: -0.022 + 0.055 * np.clip((z_neck - z) / (z_neck - z_waist), 0.0, 1.0)  # noqa: E731
    choga = choga.paint(lambda p: np.where(front_chest(p), slant(p.v[:, 2]) - p.v[:, 1], 1.0), CHOGA_MID)
    choga = choga.paint(near(lambda p: np.where(front_chest(p), p.v[:, 1] - slant(p.v[:, 2]), 1.0), 0.0038), BRONZE_DARK)
    # Heavy diagonal leather baldric strap running from left bell-pauldron down to right waist!
    baldric_line = lambda p: p.v[:, 1] - 0.72 * (p.v[:, 2] - (z_waist + 0.145))  # noqa: E731
    choga = choga.paint(
        lambda p: np.where(is_trunk(p) & (p.v[:, 2] > z_waist + 0.01), np.abs(baldric_line(p)) - 0.024, 1.0),
        LEATHER_DARK,
    )
    choga = choga.paint(
        lambda p: np.where(is_trunk(p) & (p.v[:, 2] > z_waist + 0.01), np.abs(baldric_line(p)) - 0.019, 1.0),
        LEATHER,
    )
    # Crisp bronze trim cuffs & vertical spine seam on back
    for s, am in (("l", is_left_arm), ("r", is_right_arm)):
        choga = choga.paint(
            near(lambda p, sd=s, mask=am: np.where(mask(p), arm_coords(p, J, sd)[0] - 1.34, 1.0), 0.030),
            BRONZE_DARK,
        )
    back_trunk = lambda p: is_trunk(p) & (p.v[:, 0] < -0.018)  # noqa: E731
    choga = choga.paint(
        near(lambda p: np.where(back_trunk(p) & (p.v[:, 2] > z_waist), p.v[:, 1], 1.0), 0.0025),
        CHOGA_DARK,
    )
    out.append(choga.hem(0.010, CHOGA_LINING))

    # Bronze baldric studs across the front chest strap (Option A signature craft!)
    for z_s, y_s in ((z_waist + 0.22, 0.055), (z_waist + 0.16, 0.010), (z_waist + 0.10, -0.032)):
        st_p, st_n = surface_snap(choga, np.array([0.15, y_s, z_s]), lift=0.002)
        out.append(disc(st_p, st_n, 0.0075, BRONZE_LIT, "Spine2", lift=0.001, dome=0.003, k=12))

    # Keep ONLY loose inner trousers (z > 0.19..z_waist), hands/wrists, and inner neck column (|y| < 0.064)
    # — completely eliminates duplicate hidden white chest/upper-back under-mesh inside the choga coat!
    # Smoothly subdivide the visible trouser legs (finer(1)) for crisp drapery & true physical thigh capsule density.
    visible_trousers = suit.cut(
        lambda p: np.where(not_arm(p) & (p.v[:, 2] > 0.19) & (p.v[:, 2] < z_waist + 0.015), -1.0, 1.0)
    )[0].finer(1)
    visible_extremities = suit.cut(
        lambda p: np.where(
            bone_weight(p, "L_Hand", "R_Hand") > 0.18,
            -1.0,
            np.where(
                (is_left_arm(p) & (arm_coords(p, J, "l")[0] > 1.28))
                | (is_right_arm(p) & (arm_coords(p, J, "r")[0] > 1.28))
                | (not_arm(p) & (np.abs(p.v[:, 1]) < 0.064) & (p.v[:, 2] > z_neck - 0.026)),
                -1.0,
                1.0,
            ),
        )
    )[0]
    out.append(visible_trousers)
    out.append(visible_extremities)

    # ---- 4. Boss-Only Regalia (`warden-regalia` submesh: Massive Temple-Bell Shoulder-Plate + Rajasthani Turban)
    # Regular stepwell guards hide `warden-regalia` and show the clean slate-indigo *choga* shoulder + cropped hair!
    regalia_parts: list[Piece] = [build_bell_shoulder_pauldron(J)]

    # Subtle folded slate-indigo martial mandarin collar framing his neck/beard cleanly (ZERO shoulder clip!)
    q = np.radians(np.linspace(38.0, 322.0, 41))
    m_col = len(q)
    rows_c = 6
    R_col, W_col_rows = [], []
    for side in (0, 1):
        for j in range(rows_c):
            t = j / (rows_c - 1)
            r = 1.0 + 0.16 * (t**1.3) - 0.08 * side
            w_row = np.zeros(len(BONES))
            w_row[BONES.index("Spine2")] = 1.0 - 0.20 * t
            w_row[BONES.index("Neck")] = 0.20 * t
            for a in q:
                R_col.append(
                    [
                        J["neck"][0] - 0.004 + math.cos(a) * 0.062 * r,
                        math.sin(a) * 0.060 * r,
                        z_neck - 0.018 + t * 0.042,
                    ]
                )
                W_col_rows.append(w_row)
    F_col = [
        tri if s == 0 else tri[::-1]
        for s in (0, 1)
        for j in range(rows_c - 1)
        for i in range(m_col - 1)
        for b in [s * rows_c * m_col + j * m_col + i]
        for tri in ((b, b + 1, b + m_col), (b + 1, b + m_col + 1, b + m_col))
    ]
    e_top = (rows_c - 1) * m_col
    F_col += [
        tri
        for i in range(m_col - 1)
        for tri in (
            (e_top + i, e_top + i + 1, e_top + rows_c * m_col + i),
            (e_top + i + 1, e_top + rows_c * m_col + i + 1, e_top + rows_c * m_col + i),
        )
    ]
    collar = Piece.make(np.array(R_col), np.array(F_col), np.array(W_col_rows), CHOGA_DARK)
    collar.a[rows_c * m_col :, 6:10] = rgb(CHOGA_LINING)
    out.append(collar)

    # ---- 5. Wide Heavy Leather Belt + Large Hammered-Bronze Foundry Buckle
    belt = choga.cut(
        lambda p: np.where(is_trunk(p), np.abs(p.v[:, 2] - (z_waist + 0.008)) - 0.026, 1.0)
    )[0].push(0.0085)
    belt.a[:, 3:6] = normals(belt.v, belt.f)
    belt.a[:, 6:10] = rgb(LEATHER)
    belt = belt.paint(near(lambda p: np.abs(p.v[:, 2] - (z_waist + 0.008)) - 0.023, 0.0038), BRONZE_DARK)
    out.append(belt.hem(0.006, LEATHER_DARK))
    buckle_o, buckle_n = surface_snap(belt, np.array([0.16, 0.0, z_waist + 0.008]), lift=0.003)
    out += [
        disc(buckle_o, buckle_n, 0.026, BRONZE_DARK, "Hip", lift=0.001, dome=0.004, k=8),
        disc(buckle_o, buckle_n, 0.021, BRONZE_BASE, "Hip", lift=0.004, dome=0.004, k=8),
        disc(buckle_o, buckle_n, 0.011, BRONZE_LIT, "Hip", lift=0.007, dome=0.002, k=8),
    ]

    # ---- 6. HEAVY BELTED ANKLE-LENGTH SLATE-INDIGO MONSOON *CHOGA* COAT FLARED WIDE AT HEM (OPTION A!)
    waist_ring = choga.v[(np.abs(choga.v[:, 2] - (z_waist - 0.006)) < 0.016) & is_trunk(choga)]
    w_ang = np.arctan2(waist_ring[:, 1], waist_ring[:, 0])
    w_rad = np.hypot(waist_ring[:, 0], waist_ring[:, 1])
    order = np.argsort(w_ang)
    w_ang, w_rad = w_ang[order], w_rad[order]

    for sg in (1.0, -1.0):
        n_cols, n_rows = 14, 10
        # Generous front split (a0=34 deg -> back a1=179 deg) + wide ankle-length A-line flare so thighs never clip!
        a0, a1 = math.radians(34.0), math.radians(179.0)
        q = np.linspace(a0, a1, n_cols)
        hip_pts = suit.v[(suit.v[:, 1] * sg > 0.0) & not_arm(suit)]
        ha = np.arctan2(np.abs(hip_pts[:, 1]), hip_pts[:, 0])
        hr = np.hypot(hip_pts[:, 0], hip_pts[:, 1])

        back_t = ease((q - a0) / (a1 - a0) * 1.15)
        t_row = np.linspace(0.0, 1.0, n_rows)[:, None]
        # Ankle-length monsoon *choga* coat sweeping boldly down to z ~ 0.17m (0.58m drop!)
        drop = (0.525 + 0.055 * back_t) * t_row
        # Generous +14mm outward thigh clearance & wide A-line flare at hem -> zero trouser pokethrough in stances!
        rr = (
            np.interp(q * sg, w_ang, w_rad, period=2.0 * math.pi)
            + 0.024
            + 0.132 * (t_row**0.88) * (0.78 + 0.22 * np.sin(q * 0.85))
        )

        for j in range(n_rows):
            for i in range(n_cols):
                near_h = (np.abs(hip_pts[:, 2] - (z_waist - drop[j, i])) < 0.024) & (np.abs(ha - q[i]) < 0.20)
                if 0 < j < n_rows - 1 and near_h.any():
                    rr[j, i] = max(rr[j, i], float(hr[near_h].max()) + 0.030)
        for _ in range(7):
            pad = np.pad(rr, 1, mode="edge")
            rr[1:] = ((pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) * 0.15 + rr * 0.40)[1:]
        rr = rr + 0.0050 * np.sin(q * 6.0 + sg) * t_row

        R_pts, W_rows = [], []
        thigh_bone = "L_Thigh" if sg > 0 else "R_Thigh"
        calf_bone = "L_Calf" if sg > 0 else "R_Calf"
        for side in (0, 1):
            for j in range(n_rows):
                u_t = float(t_row[j, 0])
                for i, ang in enumerate(q):
                    r_cur = rr[j, i] - 0.0050 * side
                    R_pts.append([math.cos(ang) * r_cur, math.sin(ang) * r_cur * sg + sg * 0.010 * u_t, z_waist - 0.004 - drop[j, i]])
                    # Matching thigh-dominant choga skirt weights so panels sweep cleanly WITH lunges & staggers!
                    w_row = np.zeros(len(BONES))
                    hip_w = float(1.0 - 0.84 * ease(u_t * 1.65))
                    calf_w = float(0.18 * ease((u_t - 0.52) / 0.48))
                    thigh_w = max(0.0, 1.0 - hip_w - calf_w)
                    w_row[BONES.index("Hip")] = hip_w
                    w_row[BONES.index(thigh_bone)] = thigh_w
                    w_row[BONES.index(calf_bone)] = calf_w
                    W_rows.append(w_row)

        k_side = n_rows * n_cols
        F_sk = [
            tri if (s == 0) == (sg > 0) else tri[::-1]
            for s in (0, 1)
            for j in range(n_rows - 1)
            for i in range(n_cols - 1)
            for b in [s * k_side + j * n_cols + i]
            for tri in ((b, b + n_cols, b + 1), (b + 1, b + n_cols, b + n_cols + 1))
        ]
        rim = (
            [(j * n_cols, (j + 1) * n_cols) for j in range(n_rows - 1)]
            + [((n_rows - 1) * n_cols + i, (n_rows - 1) * n_cols + i + 1) for i in range(n_cols - 1)]
            + [((j + 1) * n_cols + n_cols - 1, j * n_cols + n_cols - 1) for j in range(n_rows - 1)]
        )
        F_sk += [tri if sg > 0 else tri[::-1] for a, b in rim for tri in ((a, b, a + k_side), (b, b + k_side, a + k_side))]
        sk = Piece.make(np.array(R_pts), np.array(F_sk), np.array(W_rows), CHOGA_SLATE)
        V_grid = np.array(R_pts[:k_side]).reshape(n_rows, n_cols, 3)
        du, dv = np.gradient(V_grid, axis=1), np.gradient(V_grid, axis=0)
        N_out = unit(np.cross(dv, du) * sg).reshape(-1, 3)
        sk.a[:, 3:6] = np.concatenate([N_out, -N_out])
        sk.a[k_side:, 6:10] = rgb(CHOGA_LINING)
        # Subtle weathered darker hem border & thin bronze-cord trim along the sweeping choga edge
        sk = sk.paint(lambda p, z_ref=z_waist: np.where(p.v[:, 2] < z_ref - 0.495, -1.0, 1.0), CHOGA_DARK)
        edge_idx = (
            [j * n_cols for j in range(n_rows)]
            + [(n_rows - 1) * n_cols + i for i in range(1, n_cols)]
            + [j * n_cols + n_cols - 1 for j in range(n_rows - 2, -1, -1)]
        )
        out += [sk, piping([R_pts[i] for i in edge_idx], [W_rows[i] for i in edge_idx], BRONZE_DARK, radius=0.0028, n=4)]

    # ---- 7. THICK RINGED HAMMERED-BRONZE FOREARM DEFLECT-BRACERS (Option A!)
    for s in ("l", "r"):
        am = is_left_arm if s == "l" else is_right_arm
        vamb = rest.copy().cut(
            lambda p, mask=am, sd=s: np.where(mask(p), np.abs(arm_coords(p, J, sd)[0] - 1.63) - 0.30, 1.0)
        )[0]
        t_arm = arm_coords(vamb, J, s)[0]
        cast_rings = 0.0038 * np.cos((t_arm - 1.35) * 34.0) ** 2
        vamb.push(0.0115 + 0.0055 * ease((1.60 - t_arm) / 0.22) + cast_rings)
        vamb.a[:, 3:6] = normals(vamb.v, vamb.f)
        vamb.a[:, 6:10] = rgb(*BRONZE_BASE)
        # Crisp cast-bronze rings & polished bronze wrist/elbow lips
        for tc in (1.42, 1.56, 1.70, 1.84):
            vamb = vamb.paint(near(lambda p, sd=s, tr=tc: arm_coords(p, J, sd)[0] - tr, 0.022), BRONZE_DARK)
        vamb = vamb.paint(near(lambda p, sd=s: np.abs(arm_coords(p, J, sd)[0] - 1.63) - 0.275, 0.025), BRONZE_LIT)
        out.append(vamb.hem(0.008, BRONZE_DARK))

    # ---- 8. Wrapped Shins & Traditional Curved-Toe Rajasthani Leather Martial *Jutti* Boots (z = 0.000!)
    for s, sg in (("l", 1.0), ("r", -1.0)):
        S_ = s.upper()
        boot = rest.copy().cut(
            lambda p, sign=sg: np.where((p.v[:, 1] * sign > 0.0) & not_arm(p), p.v[:, 2] - 0.23, 1.0)
        )[0]
        Q = relax(boot.v, boot.f, 14, 0.45 * ease((0.085 - boot.v[:, 2]) / 0.04) + 0.12)
        Q[:, 2] = np.maximum(Q[:, 2], 0.011)
        boot.a[:, :3] = Q
        boot.a[:, 3:6] = normals(Q, boot.f)
        toe = ease((Q[:, 0] - 0.06) / 0.06)
        boot.push(0.0090 + 0.0030 * toe)
        boot.a[:, 2] = np.maximum(boot.a[:, 2], 0.013)
        boot.a[:, 3:6] = normals(boot.v, boot.f)
        boot.a[:, 6:10] = rgb(LEATHER)
        # Subtle ankle wrap bands & bronze heel rim
        boot = boot.paint(near(lambda p: p.v[:, 2] - 0.15, 0.006), LEATHER_DARK)
        boot = boot.paint(near(lambda p: p.v[:, 2] - 0.21, 0.006), BRONZE_DARK)
        boot = boot.cut(lambda p: 0.019 - p.v[:, 2])[0]
        out.append(boot.hem(0.007, LEATHER_DARK))

        low_pts = boot.v[boot.v[:, 2] < 0.040][:, :2]
        c_xy = low_pts.mean(0)
        angs = np.linspace(0.0, 2.0 * math.pi, 40, endpoint=False)
        dirs = np.stack([np.cos(angs), np.sin(angs)], axis=1)
        sup = (low_pts @ dirs.T).max(0)
        hull = np.array(
            [np.linalg.solve(np.stack([dirs[i], dirs[(i + 1) % 40]]), [sup[i], sup[(i + 1) % 40]]) for i in range(40)]
        )
        hull = (hull + np.roll(hull, 1, 0) + np.roll(hull, -1, 0)) / 3.0
        levels = [
            (0.000, 0.97, LEATHER_DARK),
            (0.011, 1.01, LEATHER_DARK),
            (0.0112, 1.02, BRONZE_DARK),
            (0.0155, 1.02, BRONZE_DARK),
            (0.0157, 1.00, LEATHER_DARK),
            (0.026, 0.96, LEATHER_DARK),
        ]
        n_h = 40
        R_so = np.array(
            [
                # Classic Rajasthani *jutti* subtle upward curled toe tip!
                [*(c_xy + (h - c_xy) * k), z + 0.018 * ease((h[0] - c_xy[0] - 0.050) / 0.045) * (z < 0.015)]
                for z, k, _ in levels
                for h in hull
            ]
            + [[*c_xy, 0.003], [*c_xy, 0.028]]
        )
        F_so = (
            [
                tri
                for j in range(len(levels) - 1)
                for i in range(n_h)
                for tri in (
                    (j * n_h + i, j * n_h + (i + 1) % n_h, (j + 1) * n_h + i),
                    (j * n_h + (i + 1) % n_h, (j + 1) * n_h + (i + 1) % n_h, (j + 1) * n_h + i),
                )
            ]
            + [(len(R_so) - 2, (i + 1) % n_h, i) for i in range(n_h)]
            + [(len(R_so) - 1, (len(levels) - 1) * n_h + i, (len(levels) - 1) * n_h + (i + 1) % n_h) for i in range(n_h)]
        )
        sole = Piece.make(R_so, np.array(F_so), f"{S_}_Foot", LEATHER_DARK)
        for j, (_, _, col) in enumerate(levels):
            sole.a[j * n_h : (j + 1) * n_h, 6:10] = rgb(*col) if isinstance(col, tuple) else rgb(col)
        out.append(sole)

    # ---- 9. Clean Cropped Guard Hair (on `body`), Boss-Only Turban (on `warden-regalia`), & Open Veteran Eyes
    out.append(build_guard_cropped_hair(J, head))
    regalia_parts.append(build_rajasthani_turban(J, head))
    warden_regalia = join(*regalia_parts).weld().tidy()
    eye_r = P["ball"] * EYE_SCALE * 1.02
    for sg in (1, -1):
        c_eye = P["eye0"] * np.array([1.0, sg, 1.0])
        out.append(
            make_eye(
                c_eye - np.array([eye_r - P["ball"] * 1.10, 0.0, 0.0]),
                eye_r,
                sg,
                iris_mid="#4d3423",
                iris_light="#886244",
                iris_dark="#140e0b",
            )
        )

    lash = P["lash"].cut(lambda p: z_eye - 0.0015 - p.v[:, 2])[0]
    lash.push(0.0006)
    lash.f = np.concatenate([lash.f, lash.f[:, ::-1]])

    # Keep full open veteran eyelids (0.0 baked blink) so unmasked eyes read calm, clear, and determined!
    front = smooth_egg_face(front, J)
    body_final = join(*out).weld().tidy()
    print(
        f"[Storm-Warden Option A] body: {len(body_final.v)} verts, {len(body_final.f)} tris; "
        f"face: {len(front.f)} tris; warden-mask: {len(warden_mask.f)} tris; "
        f"warden-regalia: {len(warden_regalia.f)} tris"
    )
    return {
        "body": body_final,
        "face": front.tidy(),
        "lash": lash.weld().tidy(),
        "warden-mask": warden_mask,
        "warden-regalia": warden_regalia,
    }, J
