"""Kavi Option C (Monsoon Ascetic) — original tailored costume, shaggy layered dark hair +
distinct left side-braid, monsoon rain-shawl collar, saffron X-straps over raw ivory linen,
rope-bound bronze deflect-guards, flared split earth-ochre waist skirt, loose pale trousers,
and wrapped shins/sandals.

Strictly follows owner-approved Kavi Option C reference (`kavi_design_options_1798283307152.jpg`).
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

# Option C (Monsoon Ascetic) earthy sandstone + saffron + raw ivory palette
IVORY = "#efe5d3"
IVORY_TROUSER = "#e0d4be"
IVORY_SHADE = "#bcae96"
SAFFRON = "#e88824"
SAFFRON_DEEP = "#b85c18"
SHAWL_OCHRE = "#8e6a4c"
SHAWL_DARK = "#624732"
SHAWL_LIT = "#ac8664"
SKIRT_OCHRE = "#8c6240"
SKIRT_DARK = "#593b25"
WRAP_EARTH = "#77553b"
CORD_DARK = "#473020"
BRONZE_PIPE = "#583a24"
BRONZE_GUARD = ("#a87a44", 0.50)
BRONZE_METAL = ("#d4a24e", 0.55)
SKIN = "#b16f48"
HAIR = "#19161e"
HAIR_SHEEN = "#322e3c"


def surface_snap(piece: Piece, target_pt: np.ndarray, lift: float = 0.002) -> tuple[np.ndarray, np.ndarray]:
    d = np.linalg.norm(piece.v - target_pt[None], axis=1)
    idx = np.argsort(d)[:6]
    w = 1.0 / (d[idx] + 1e-4)
    w /= w.sum()
    pos = (piece.v[idx] * w[:, None]).sum(0)
    nrm = unit((piece.n[idx] * w[:, None]).sum(0))
    return pos + nrm * lift, nrm


def blend_spherical_normals(piece: Piece, center: np.ndarray, weight: float = 0.78) -> Piece:
    """Blend normals outward from skull center so shaggy hair NEVER catches internal white Fresnel static."""
    sph = unit(piece.v - center[None])
    own = normals(piece.v, piece.f)
    piece.a[:, 3:6] = unit(sph * weight + own * (1.0 - weight))
    return piece


def build_kavi_option_c_hair(joints: dict[str, np.ndarray], head: Piece) -> Piece:
    """Shaggy swept-back layered dark hair (NO helmet dome!) + distinct sculpted left side-braid."""
    x0 = float(joints["head"][0])
    z_eye = float(joints["l-eye"][2])
    z_neck = float(joints["neck"][2])
    skull_c = np.array([x0 - 0.010, 0.0, z_eye + 0.018])
    W = "Head"
    out: list[Piece] = []

    def sheen(piece: Piece) -> Piece:
        return piece.paint(
            lambda p: np.where(p.n[:, 2] > 0.56, 0.74 - p.n[:, 2] - 0.08 * np.sin(p.v[:, 0] * 90.0), 1.0),
            HAIR_SHEEN,
        )

    # 1. Fitted inner scalp volume (prevents any skin peeking between shaggy layered locks)
    def hairline_z(p: Piece) -> np.ndarray:
        x, ay = p.v[:, 0], np.abs(p.v[:, 1])
        front_h = z_eye + 0.030 - 0.012 * ease((ay - 0.018) / 0.026)
        sideburn = -0.036 * ease((ay - 0.040) / 0.014) * ease((x - (x0 - 0.006)) / 0.018) * ease((x0 + 0.052 - x) / 0.018)
        back_side = -0.034 * ease((x0 + 0.020 - x) / 0.044)
        nape_drop = -0.070 * ease((x0 - 0.018 - x) / 0.034)
        return front_h + sideburn + back_side + nape_drop

    ears = lambda p: (np.abs(p.v[:, 1]) > 0.056) & (p.v[:, 2] < z_eye + 0.008) & (p.v[:, 0] < x0 + 0.018)  # noqa: E731
    cap = head.cut(lambda p: np.where(ears(p), 0.02, hairline_z(p) - p.v[:, 2]))[0]
    cap_depth = ease((cap.v[:, 2] - hairline_z(cap)) / 0.024)
    crown_lift = ease((cap.v[:, 2] - (z_eye + 0.020)) / 0.044)
    cap.push(0.0035 + 0.0068 * cap_depth + 0.0038 * crown_lift)
    cap.a[:, :3] = relax(cap.v, cap.f, 5, 0.42)
    cap.a[:, 6:10] = rgb(HAIR)
    out.append(sheen(blend_spherical_normals(cap.hem(0.004, HAIR), skull_c, 0.84)))

    def scalp(x: float, y: float) -> float:
        d = np.hypot(cap.v[:, 0] - x, cap.v[:, 1] - y) + (cap.v[:, 2] < z_eye + 0.008) * 9.0
        idx = np.argsort(d)[:4]
        k = 1.0 / (d[idx] + 1e-4)
        return float((cap.v[idx, 2] * k).sum() / k.sum())

    # 2. Smoothly swept-back crown & silhouette-breaking windswept locks (sleek sweep from forehead, zero bunched clump!)
    crown_sweeps = [
        # (y_root, y_mid, y_tip, lift_mid, dx_tip, dz_tip, width)
        (-0.006, -0.002, 0.006, 0.007, -0.092, 0.014, 0.017),   # sleek windswept central crown sweep
        (0.018, 0.026, 0.032, 0.006, -0.090, 0.008, 0.016),     # upper-left swept lock
        (-0.020, -0.028, -0.036, 0.006, -0.088, 0.006, 0.016),  # upper-right swept lock
        (0.036, 0.052, 0.064, 0.005, -0.074, -0.018, 0.015),    # flared left crown wing
        (-0.036, -0.052, -0.064, 0.005, -0.074, -0.020, 0.015), # flared right crown wing
        (0.028, 0.048, 0.062, 0.004, -0.088, -0.048, 0.014),    # shaggy mid-left ear/nape flare
        (-0.028, -0.048, -0.062, 0.004, -0.088, -0.050, 0.014), # shaggy mid-right ear/nape flare
    ]
    for y0, ym, yt, lift, dx, dz, wd in crown_sweeps:
        fx = x0 + 0.044 - 0.014 * (y0 / 0.046) ** 2
        mx = x0 - 0.012 - 0.008 * (y0 / 0.046) ** 2
        pts = [
            np.array([fx, y0, scalp(fx, y0) - 0.003]),
            np.array([mx, ym, scalp(mx, ym) + lift]),
            np.array([x0 + dx * 0.72, ym * 1.04, z_eye + 0.032 + dz * 0.45]),
            np.array([x0 + dx, yt, z_eye + 0.024 + dz]),
        ]
        radii = [(wd * 0.68, wd * 0.34), (wd * 0.94, wd * 0.40), (wd * 0.74, wd * 0.38), (wd * 0.16, wd * 0.14)]
        out.append(sheen(blend_spherical_normals(tube(pts, radii, W, HAIR, n=10, sub=4), skull_c, 0.86)))

    # 3. Shaggy tousled forehead fringe & cheek-framing bangs (breaks brow outline cleanly like Option C!)
    fringe = [
        (0.004, 0.022, 0.038, 0.024, 0.0115),
        (-0.016, -0.034, -0.050, 0.028, 0.0120),
        (0.030, 0.048, 0.062, 0.034, 0.0110),
        (-0.034, -0.052, -0.065, 0.036, 0.0110),
        (0.044, 0.062, 0.070, 0.054, 0.0100),   # long shaggy left temple sweep
        (-0.044, -0.062, -0.070, 0.054, 0.0100), # long shaggy right temple sweep
    ]
    for y0, y1, y2, drop, wd in fringe:
        xr = x0 + 0.042 - 0.012 * (y0 / 0.048) ** 2
        zr = scalp(xr, y0) - 0.002
        pts = [
            np.array([xr - 0.018, y0 * 0.85, zr + 0.004]),
            np.array([x0 + 0.066 - abs(y0) * 0.28, y0 * 1.04, zr + 0.001]),
            np.array([x0 + 0.068 - abs(y1) * 0.36, y1, z_eye + 0.040 - drop * 0.52]),
            np.array([x0 + 0.052 - abs(y2) * 0.48, y2, z_eye + 0.038 - drop]),
        ]
        radii = [(wd * 0.86, wd * 0.46), (wd * 1.00, wd * 0.52), (wd * 0.68, wd * 0.40), (wd * 0.14, wd * 0.12)]
        out.append(sheen(blend_spherical_normals(tube(pts, radii, W, HAIR, n=8, sub=3), skull_c, 0.86)))

    # 4. Layered shaggy nape tail locks sweeping cleanly down the back of the neck (Option C silhouette!)
    nape_locks = [
        (0.000, -0.098, -0.088, 0.018),
        (0.022, -0.094, -0.084, 0.016),
        (-0.022, -0.094, -0.084, 0.016),
        (0.044, -0.082, -0.074, 0.014),
        (-0.044, -0.082, -0.074, 0.014),
    ]
    for yn, dx, dz, wd in nape_locks:
        p_top = np.array([x0 - 0.055, yn * 0.82, z_eye + 0.016])
        pts = [
            p_top,
            np.array([x0 + dx * 0.82, yn * 1.02, z_eye - 0.016]),
            np.array([x0 + dx * 1.02, yn * 1.16, z_eye + dz * 0.68]),
            np.array([x0 + dx * 0.92, yn * 1.24, z_eye + dz]),
        ]
        radii = [(wd * 0.85, wd * 0.54), (wd * 1.00, wd * 0.58), (wd * 0.68, wd * 0.44), (wd * 0.14, wd * 0.12)]
        out.append(sheen(blend_spherical_normals(tube(pts, radii, W, HAIR, n=8, sub=3), skull_c, 0.82)))

    # 5. SIGNATURE OPTION C DETAIL: Distinct sculpted LEFT side-braid hanging past left jaw onto collarbone!
    # Built as a smooth braided plait (alternating sinusoidal cross-lobe width along the curve) + ochre cord tie!
    braid_pts = [
        np.array([x0 + 0.002, 0.058, z_eye - 0.018]),
        np.array([x0 + 0.020, 0.064, z_eye - 0.052]),
        np.array([x0 + 0.036, 0.062, z_neck - 0.008]),
        np.array([x0 + 0.046, 0.056, z_neck - 0.048]),
        np.array([x0 + 0.052, 0.050, z_neck - 0.078]),
    ]
    # Subdivide path and modulate plait lobes cleanly so the braid reads distinctly even in close-up!
    dense_b = []
    dense_r = []
    for seg in range(len(braid_pts) - 1):
        for k in range(5):
            u = k / 5.0
            pt = braid_pts[seg] * (1.0 - u) + braid_pts[seg + 1] * u
            t_all = (seg + u) / (len(braid_pts) - 1)
            plait = 1.0 + 0.24 * math.sin(t_all * 24.0 * math.pi)
            taper = 1.0 - 0.58 * (t_all**1.6)
            w_b = 0.0088 * taper * plait
            h_b = 0.0078 * taper * (2.0 - plait)
            dense_b.append(pt)
            dense_r.append((w_b, h_b))
    dense_b.append(braid_pts[-1])
    dense_r.append((0.0024, 0.0022))
    # Weight lower braid tips gently to Spine2/Neck so it rests naturally on the rain-shawl!
    braid = tube(dense_b, dense_r, W, HAIR, n=8, sub=1)
    t_z = np.clip((z_eye - 0.03 - braid.v[:, 2]) / 0.11, 0.0, 1.0)
    braid.a[:, 10 : 10 + len(BONES)] = 0.0
    braid.a[:, 10 + BONES.index("Head")] = 1.0 - 0.65 * t_z
    braid.a[:, 10 + BONES.index("Neck")] = 0.35 * t_z
    braid.a[:, 10 + BONES.index("Spine2")] = 0.30 * t_z
    out.append(sheen(braid))

    # Crisp warm-saffron cord wrap tying the lower end of the left side-braid
    tie_c = braid_pts[-2] * 0.45 + braid_pts[-1] * 0.55
    q = np.linspace(0.0, 2.0 * math.pi, 13)
    tie_pts = [tie_c + np.array([math.cos(a) * 0.0060, math.sin(a) * 0.0060, 0.0]) for a in q]
    tie_ring = tube(tie_pts, [(0.0024, 0.0024)] * len(tie_pts), "Neck", SAFFRON, n=6, sub=1)
    out.append(tie_ring)

    return join(*out)


def pieces(npz_path: str) -> tuple[dict[str, Piece], dict[str, np.ndarray]]:
    """Build Kavi Option C's complete skinned body, face, and lash meshes from kavi_body.npz."""
    P, J = load_human(npz_path, skin_hex=SKIN)
    body = P["body"]
    z_eye = float(J["l-eye"][2])
    z_neck = float(J["neck"][2])
    z_waist = float(J["spine-4"][2]) + 0.024

    def not_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand", "R_Upperarm", "R_Forearm", "R_Hand") < 0.30

    def is_left_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand") > 0.26

    def is_right_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "R_Upperarm", "R_Forearm", "R_Hand") > 0.26

    def is_trunk(p: Piece) -> np.ndarray:
        return ~is_left_arm(p) & ~is_right_arm(p)

    # ---- 1. Head split (front = UV face mesh, back = skin + dark hairline)
    head_cut_z = z_neck - 0.002
    head, rest = body.cut(lambda p: head_cut_z - p.v[:, 2])
    front, back = head.cut(
        lambda p: -(p.v[:, 0] - J["head"][0] - 0.004 + np.clip(z_neck + 0.042 - p.v[:, 2], 0.0, 1.0) * 0.30)
    )
    ears = lambda p: np.abs(p.v[:, 1]) > 0.056  # noqa: E731
    hairline = (
        lambda p: z_eye
        + 0.028
        - np.clip(p.v[:, 0] - 0.040, -1.0, 0.0) * 0.14
        - 0.036 * ease((J["head"][0] + 0.015 - p.v[:, 0]) / 0.045)
        - 0.068 * ease((J["head"][0] - 0.028 - p.v[:, 0]) / 0.030)
    )
    back = back.paint(lambda p: np.where(ears(p), 0.01, hairline(p) - p.v[:, 2]), HAIR)
    out: list[Piece] = [back]

    # ---- 2. Bare skin base + Loose Pale Raw-Ivory Martial Trousers (Option C!)
    base = rest.copy()
    base.a[:, 6:10] = rgb(SKIN)

    z_trouser_top = z_waist + 0.018
    z_wrap_top = 0.215  # wrapped earth-bronze shin puttees start cleanly below knee!
    loose_all = rest.copy()
    keep_head = 1.0 - ease((rest.v[:, 2] - z_neck) / 0.02)
    U = relax(rest.v, rest.f, 28, 0.50 * keep_head)
    U = iron(U, rest.f, low=z_waist + 0.02, high=z_neck - 0.01, wide=0.16)
    loose_all.a[:, :3] = U
    loose_all.a[:, 3:6] = normals(U, rest.f)

    trouser_mask = lambda p: np.where(  # noqa: E731
        not_arm(p), np.maximum(z_wrap_top - 0.025 - p.v[:, 2], p.v[:, 2] - z_trouser_top), 1.0
    )
    trousers = loose_all.cut(trouser_mask)[0]
    ang_leg = leg_angle(trousers, J)
    z_t = trousers.v[:, 2]
    # Loose billowing martial trousers peaking over thigh/knee, gathered neatly into shin wraps at z~0.24
    billow = ease((z_t - 0.22) / 0.12) * (1.0 - 0.42 * ease((z_t - 0.62) / 0.10))
    outer_bias = 0.30 + 0.70 * ease((np.sin(ang_leg) + 0.45) / 0.90)
    gather_puff = 0.0095 * np.exp(-((z_t - 0.29) / 0.060) ** 2) * outer_bias
    folds = (0.0055 * np.sin(ang_leg * 5.0 + z_t * 11.0) + 0.0035 * np.cos(ang_leg * 3.0 - z_t * 15.0)) * billow * outer_bias
    trousers.push(0.010 + (0.022 * billow + gather_puff) * outer_bias + folds)
    trousers.a[:, :3] = relax(trousers.v, trousers.f, 4, 0.28 * billow)
    trousers.a[:, 3:6] = normals(trousers.v, trousers.f)
    trousers.a[:, 6:10] = rgb(IVORY_TROUSER)
    trousers = trousers.paint(
        lambda p: np.where(p.v[:, 2] < 0.66, 0.44 + np.sin(leg_angle(p, J)), 1.0),
        IVORY_SHADE,
    )
    trousers = trousers.paint(near(lambda p: p.v[:, 2] - 0.232, 0.005), CORD_DARK)
    out.append(trousers.hem(0.008, IVORY_SHADE))

    # ---- 3. Raw Ivory Linen Sleeveless Tunic + Iconic Saffron Crossed Chest-Straps (Option C!)
    sh_y = float(J["l-shoulder"][1])

    def tunic_field(p: Piece) -> np.ndarray:
        z, ay = p.v[:, 2], np.abs(p.v[:, 1])
        d = np.maximum(z_waist - 0.010 - z, z - (z_neck - 0.008))
        neck_open = np.where(
            p.v[:, 0] > 0.010,
            0.042 * ease((z - (z_neck - 0.082)) / 0.068) - ay,
            -1.0,
        )
        d = np.maximum(d, neck_open)
        armhole_y = sh_y - 0.006 + 0.018 * ease((z - (z_neck - 0.078)) / 0.048) - 0.014 * ease(((z_neck - 0.095) - z) / 0.055)
        d = np.maximum(d, ay - armhole_y)
        return d

    tunic = loose_all.cut(lambda p: np.where((p.v[:, 2] > 0.62) & (p.v[:, 2] < z_neck + 0.02), -0.5, 0.5))[0]
    tunic = tunic.cut(tunic_field)[0]
    tunic.push(
        lambda p: 0.0125
        + 0.0040 * ease((z_waist + 0.04 - p.v[:, 2]) / 0.05) * is_trunk(p)
        - 0.0018 * ease(1.0 - np.abs(p.v[:, 2] - (z_waist + 0.035)) / 0.045) * is_trunk(p)
    )
    tunic.a[:, 3:6] = normals(tunic.v, tunic.f)
    tunic.a[:, 6:10] = rgb(IVORY)

    # Smooth deltoid-blended shoulder weights so extending arm in bell_palm NEVER rips seam!
    W_t = tunic.a[:, 10 : 10 + len(BONES)]
    for side, sg in (("L", 1.0), ("R", -1.0)):
        near_armhole = ease((tunic.v[:, 1] * sg - (sh_y - 0.042)) / 0.032) * ease((tunic.v[:, 2] - (z_waist + 0.08)) / 0.06)
        u_col = BONES.index(f"{side}_Upperarm")
        c_col = BONES.index(f"{side}_Clavicle")
        blend_u = 0.18 * near_armhole
        blend_c = 0.25 * near_armhole
        keep_w = np.maximum(0.0, 1.0 - blend_u - blend_c)
        W_t *= np.where(near_armhole > 0.001, keep_w, 1.0)[:, None]
        W_t[:, u_col] += blend_u
        W_t[:, c_col] += blend_c
    W_t /= W_t.sum(1, keepdims=True) + 1e-9

    # Iconic Option C X-crossed Saffron Chest-Straps (front & back!) with crisp dark-bronze edges
    z_mid_chest = z_waist + 0.135
    x_strap_1 = lambda p: (p.v[:, 1] - 0.62 * (p.v[:, 2] - z_mid_chest))  # noqa: E731
    x_strap_2 = lambda p: (p.v[:, 1] + 0.62 * (p.v[:, 2] - z_mid_chest))  # noqa: E731
    on_chest_z = lambda p: (p.v[:, 2] > z_waist + 0.012) & (p.v[:, 2] < z_neck - 0.045)  # noqa: E731
    for fn in (x_strap_1, x_strap_2):
        tunic = tunic.paint(lambda p, f=fn: np.where(on_chest_z(p), np.abs(f(p)) - 0.0175, 1.0), BRONZE_PIPE)
        tunic = tunic.paint(lambda p, f=fn: np.where(on_chest_z(p), np.abs(f(p)) - 0.0140, 1.0), SAFFRON)
    # Clean bronze armhole & collar border trim
    tunic = tunic.paint(lambda p: -tunic_field(p) - 0.0055, SHAWL_DARK)
    out.append(tunic.hem(0.011, SHAWL_DARK))

    # Raised 3D saffron cross-strap chest buckle where the X meets on the front sternum
    clasp_f, clasp_fn = surface_snap(tunic, np.array([0.11, 0.0, z_mid_chest]), lift=0.002)
    out += [
        disc(clasp_f, clasp_fn, 0.014, BRONZE_PIPE, "Spine2", lift=0.001, k=16),
        disc(clasp_f, clasp_fn, 0.010, BRONZE_METAL, "Spine2", lift=0.003, dome=0.003, k=16),
    ]

    # ---- 4. Short Open Draped Monsoon Rain-Shawl Collar around shoulders (SIGNATURE OPTION C OUTLINE!)
    # Wraps warmly over both shoulders, open slightly in front showing the saffron X-straps, draping longer in back!
    def shawl_field(p: Piece) -> np.ndarray:
        z, x, ay = p.v[:, 2], p.v[:, 0], np.abs(p.v[:, 1])
        # Higher draped fold in front (~z_neck - 0.095), sweeping lower across shoulder blades in back (~z_neck - 0.165)
        low_z = np.where(
            x >= -0.01,
            z_neck - 0.098 + 0.025 * ease((0.03 - ay) / 0.03),  # draped asymmetric cowl fold in front
            z_neck - 0.162 + 0.24 * ay,
        )
        d = np.maximum(low_z - z, z - (z_neck + 0.004))
        # Extends smoothly across the outer deltoid cap (gives bold rain-shawl shoulder profile!)
        d = np.where(is_left_arm(p), np.maximum(d, (arm_coords(p, J, "l")[0] - 0.42) * 0.12), d)
        d = np.where(is_right_arm(p), np.maximum(d, (arm_coords(p, J, "r")[0] - 0.42) * 0.12), d)
        return d

    shawl = loose_all.cut(lambda p: np.where((p.v[:, 2] > z_neck - 0.20) & (p.v[:, 2] < z_neck + 0.02), -0.5, 0.5))[0]
    shawl = shawl.cut(shawl_field)[0]
    # Clean smooth draped monsoon linen cowl (broad natural drape, ZERO jagged diagonal sawtooth lines!)
    shawl.push(
        lambda p: 0.0235
        + 0.0085 * ease((p.v[:, 2] - (z_neck - 0.075)) / 0.065)
        + 0.0095 * ease((np.abs(p.v[:, 1]) - 0.095) / 0.065)
    )
    # Gentle low-frequency soft horizontal linen drape wave + Laplacian smoothing
    cowl_fold = 0.0024 * np.sin((shawl.v[:, 2] - z_neck) * 52.0)
    shawl.a[:, :3] += shawl.n * cowl_fold[:, None]
    shawl.a[:, :3] = relax(shawl.v, shawl.f, 3, 0.28)
    shawl.a[:, 3:6] = normals(shawl.v, shawl.f)

    # Smooth vertex-interpolated woven cloth shading (sunlit upper shoulder -> warm ochre -> gentle lower fold shade)
    c_ochre = rgb(SHAWL_OCHRE)
    c_lit = rgb(SHAWL_LIT)
    c_dark = rgb(SHAWL_DARK)
    t_up = np.clip((shawl.n[:, 2] - 0.25) / 0.65, 0.0, 1.0)
    t_low = np.clip(((z_neck - 0.070) - shawl.v[:, 2]) / 0.090, 0.0, 1.0) * 0.45
    cols = c_ochre[None] * (1.0 - t_up[:, None] * 0.65) + c_lit[None] * (t_up[:, None] * 0.65)
    cols = cols * (1.0 - t_low[:, None]) + c_dark[None] * t_low[:, None]
    shawl.a[:, 6:10] = cols

    # Crisp loop-aligned lower hem dark border + clean saffron orange woven trim along the shawl edge!
    shawl = shawl.paint(lambda p: -shawl_field(p) - 0.0075, SHAWL_DARK)
    shawl = shawl.paint(near(lambda p: -shawl_field(p) - 0.0115, 0.0025), SAFFRON)
    out.append(shawl.hem(0.010, SHAWL_DARK))

    # Visible bare skin: generous +32mm under-tuck margin around shoulder armholes (ZERO gap in bell_palm!)
    def skin_under_tunic(p: Piece) -> np.ndarray:
        in_shoulder = ease((np.abs(p.v[:, 1]) - (sh_y - 0.055)) / 0.030)
        return tunic_field(p) + (0.010 + 0.026 * in_shoulder)

    visible_skin = base.cut(skin_under_tunic)[1]
    visible_skin = visible_skin.cut(lambda p: trouser_mask(p) + 0.014)[1]
    visible_skin = visible_skin.cut(lambda p: np.where(not_arm(p), 0.046 - p.v[:, 2], -1.0))[0]
    out.append(visible_skin)

    # ---- 5. Multi-Wrapped Earth-Ochre Waist-Cloth & Bold Flared Split Skirt Panels (SILHOUETTE C!)
    sash_band = tunic.cut(
        lambda p: np.where(is_trunk(p), np.abs(p.v[:, 2] - (z_waist + 0.010)) - 0.032, 1.0)
    )[0].push(0.0075)
    sash_band.a[:, 3:6] = normals(sash_band.v, sash_band.f)
    sash_band.a[:, 6:10] = rgb(SHAWL_OCHRE)
    # Multi-layered wrapped sash folds + woven saffron belt line + dark rope cord
    sash_band = sash_band.paint(near(lambda p: np.abs(p.v[:, 2] - (z_waist + 0.010)) - 0.027, 0.0040), SAFFRON)
    sash_band = sash_band.paint(near(lambda p: p.v[:, 2] - (z_waist + 0.012) + 0.045 * p.v[:, 1], 0.0038), CORD_DARK)
    sash_band = sash_band.paint(near(lambda p: p.v[:, 2] - (z_waist + 0.000) - 0.040 * p.v[:, 1], 0.0032), SHAWL_DARK)
    out.append(sash_band.hem(0.006, SHAWL_DARK))

    # Short draped raw-ivory front loincloth tab (Option C front center drape between split ochre panels!)
    waist_ring = tunic.v[(np.abs(tunic.v[:, 2] - (z_waist - 0.002)) < 0.014) & is_trunk(tunic)]
    w_ang = np.arctan2(waist_ring[:, 1], waist_ring[:, 0])
    w_rad = np.hypot(waist_ring[:, 0], waist_ring[:, 1])
    order = np.argsort(w_ang)
    w_ang, w_rad = w_ang[order], w_rad[order]

    # Front ivory apron flap (`-32 deg .. +32 deg`, hanging cleanly to mid-thigh `drop = 0.21m`)
    nf_cols, nf_rows = 13, 9
    qf = np.radians(np.linspace(-30.0, 30.0, nf_cols))
    tf = np.linspace(0.0, 1.0, nf_rows)[:, None]
    rf = np.interp(qf, w_ang, w_rad, period=2.0 * math.pi) + 0.012 + 0.028 * (tf**0.85)
    Rf_pts, Wf_rows = [], []
    for side in (0, 1):
        for j in range(nf_rows):
            u_t = float(tf[j, 0])
            for i, ang in enumerate(qf):
                r_cur = rf[j, i] - 0.0038 * side
                Rf_pts.append([math.cos(ang) * r_cur, math.sin(ang) * r_cur, z_waist - 0.004 - 0.215 * u_t * (1.0 - 0.14 * abs(ang) / 0.55)])
                w_row = np.zeros(len(BONES))
                w_row[BONES.index("Hip")] = 1.0 - 0.45 * u_t
                w_row[BONES.index("L_Thigh" if ang >= 0 else "R_Thigh")] = 0.45 * u_t
                Wf_rows.append(w_row)
    kf = nf_rows * nf_cols
    Ff = [
        tri if s == 0 else tri[::-1]
        for s in (0, 1)
        for j in range(nf_rows - 1)
        for i in range(nf_cols - 1)
        for b in [s * kf + j * nf_cols + i]
        for tri in ((b, b + nf_cols, b + 1), (b + 1, b + nf_cols, b + nf_cols + 1))
    ]
    front_tab = Piece.make(np.array(Rf_pts), np.array(Ff), np.array(Wf_rows), IVORY)
    front_tab.a[kf:, 6:10] = rgb(IVORY_SHADE)
    front_tab = front_tab.paint(lambda p: (z_waist - 0.195) - p.v[:, 2], SHAWL_DARK)
    out.append(front_tab)

    # TWO BOLD FLARED SPLIT EARTH-OCHRE SKIRT PANELS (flaring wide to mid-calf on sides & back -> SILHOUETTE C!)
    for sg in (1.0, -1.0):
        n_cols, n_rows = 25, 15
        a0, a1 = math.radians(34.0), math.radians(178.0)
        q = np.linspace(a0, a1, n_cols)
        hip_pts = trousers.v[trousers.v[:, 1] * sg > 0.0]
        ha = np.arctan2(np.abs(hip_pts[:, 1]), hip_pts[:, 0])
        hr = np.hypot(hip_pts[:, 0], hip_pts[:, 1])

        side_t = ease((q - a0) / (a1 - a0) * 1.15)
        t_row = np.linspace(0.0, 1.0, n_rows)[:, None]
        # Iconic Option C silhouette: dramatic flared outer-hip wing sweeping down to knee/mid-calf (0.31..0.35m!)
        drop = (0.285 + 0.060 * side_t) * t_row
        # Generous A-line flare outward at the sides so Silhouette C has that unmistakable martial flare!
        rr = (
            np.interp(q * sg, w_ang, w_rad, period=2.0 * math.pi)
            + 0.012
            + 0.072 * (t_row**0.86) * (0.72 + 0.28 * np.sin(q))
        )

        for j in range(n_rows):
            for i in range(n_cols):
                near_h = (np.abs(hip_pts[:, 2] - (z_waist - drop[j, i])) < 0.018) & (np.abs(ha - q[i]) < 0.16)
                if 0 < j < n_rows - 1 and near_h.any():
                    rr[j, i] = max(rr[j, i], float(hr[near_h].max()) + 0.012)
        for _ in range(7):
            pad = np.pad(rr, 1, mode="edge")
            rr[1:] = ((pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) * 0.15 + rr * 0.40)[1:]
        rr = rr + 0.0045 * np.sin(q * 7.0 + sg) * t_row

        R_pts, W_rows = [], []
        thigh_bone = "L_Thigh" if sg > 0 else "R_Thigh"
        for side in (0, 1):
            for j in range(n_rows):
                u_t = float(t_row[j, 0])
                for i, ang in enumerate(q):
                    r_cur = rr[j, i] - 0.0042 * side
                    R_pts.append([math.cos(ang) * r_cur, math.sin(ang) * r_cur * sg + sg * 0.005 * u_t, z_waist + 0.002 - drop[j, i]])
                    mix_th = 0.47 * float(ease(u_t * 1.45 * (0.45 + 0.55 * side_t[i])))
                    w_row = np.zeros(len(BONES))
                    w_row[BONES.index(thigh_bone)] = mix_th
                    w_row[BONES.index("Hip")] = 1.0 - mix_th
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
        sk = Piece.make(np.array(R_pts), np.array(F_sk), np.array(W_rows), SKIRT_OCHRE)
        V_grid = np.array(R_pts[:k_side]).reshape(n_rows, n_cols, 3)
        du, dv = np.gradient(V_grid, axis=1), np.gradient(V_grid, axis=0)
        N_out = unit(np.cross(dv, du) * sg).reshape(-1, 3)
        sk.a[:, 3:6] = np.concatenate([N_out, -N_out])
        sk.a[k_side:, 6:10] = rgb(SKIRT_DARK)
        # Woven saffron accent band near bottom hem of flared skirt panels
        sk = sk.paint(
            lambda p, z_ref=z_waist: np.where(
                (p.v[:, 2] < z_ref - 0.255) & (p.v[:, 2] > z_ref - 0.280), -1.0, 1.0
            ),
            SAFFRON,
        )
        edge_idx = (
            [j * n_cols for j in range(n_rows)]
            + [(n_rows - 1) * n_cols + i for i in range(1, n_cols)]
            + [j * n_cols + n_cols - 1 for j in range(n_rows - 2, -1, -1)]
        )
        out += [sk, piping([R_pts[i] for i in edge_idx], [W_rows[i] for i in edge_idx], CORD_DARK, radius=0.0024)]

    # ---- 6. Raw-Linen Bicep Bands & THICK Rope-Bound Hammered-Bronze Forearm Deflect-Guards (Option C!)
    for s in ("l", "r"):
        arm_mask = is_left_arm if s == "l" else is_right_arm
        # Crisp ivory linen bicep band above elbow
        bicep = base.cut(
            lambda p, am=arm_mask, sd=s: np.where(am(p), np.abs(arm_coords(p, J, sd)[0] - 0.72) - 0.095, 1.0)
        )[0]
        bicep.push(0.0042)
        bicep.a[:, 3:6] = normals(bicep.v, bicep.f)
        bicep.a[:, 6:10] = rgb(IVORY)
        bicep = bicep.paint(near(lambda p, sd=s: np.abs(arm_coords(p, J, sd)[0] - 0.72) - 0.080, 0.018), CORD_DARK)
        out.append(bicep.hem(0.0035, CORD_DARK))

        # Thick hammered-bronze forearm deflect-guard covering forearm (t = 1.38 .. 1.94) + rope-binding coils!
        guard = base.cut(
            lambda p, am=arm_mask, sd=s: np.where(am(p), np.abs(arm_coords(p, J, sd)[0] - 1.66) - 0.27, 1.0)
        )[0]
        # Sculpted thick deflect-plate relief + raised coiled rope ridges wrapping around the forearm!
        t_arm = arm_coords(guard, J, s)[0]
        rope_ridge = 0.0026 * np.cos((t_arm - 1.40) * 52.0) ** 2
        guard.push(0.0085 + 0.0032 * ease((1.65 - t_arm) / 0.22) + rope_ridge)
        guard.a[:, 3:6] = normals(guard.v, guard.f)
        guard.a[:, 6:10] = rgb(*BRONZE_GUARD)
        # Raised hammered bronze outer deflect strip + dark rope binding stripes!
        for t_cord in (1.44, 1.54, 1.64, 1.74, 1.84):
            guard = guard.paint(
                near(lambda p, sd=s, tc=t_cord: arm_coords(p, J, sd)[0] - tc, 0.022),
                CORD_DARK,
            )
        guard = guard.paint(
            near(lambda p, sd=s: np.abs(arm_coords(p, J, sd)[0] - 1.66) - 0.245, 0.022),
            BRONZE_METAL,
        )
        out.append(guard.hem(0.006, CORD_DARK))

    # ---- 7. Flush Surface-Snapped Wind-Sash Anchors (Left Hip & Left-Back Shoulder for cloth.js)
    sh_pos, sh_nrm = surface_snap(shawl, np.array([-0.032, 0.112, z_neck - 0.044]), lift=0.002)
    out += [
        disc(sh_pos, sh_nrm, 0.014, BRONZE_PIPE, "Spine2", lift=0.001, k=18),
        disc(sh_pos, sh_nrm, 0.010, BRONZE_METAL, "Spine2", lift=0.003, dome=0.0025, k=18),
    ]
    ws_pos, ws_nrm = surface_snap(sash_band, np.array([-0.068, 0.068, z_waist + 0.010]), lift=0.002)
    out += [
        disc(ws_pos, ws_nrm, 0.016, SAFFRON, "Hip", lift=0.001, dome=0.006, k=18),
        disc(ws_pos, ws_nrm, 0.009, CORD_DARK, "Hip", lift=0.006, dome=0.003, k=14),
    ]

    # ---- 8. Tightly Wrapped Earth-Bronze Shin Puttees & Grounded Leather Martial Sandals (Option C!)
    for s, sg in (("l", 1.0), ("r", -1.0)):
        S_ = s.upper()
        an = J[f"{s}-ankle"]
        wrap = rest.copy().cut(
            lambda p, sign=sg: np.where(
                (p.v[:, 1] * sign > 0.0) & not_arm(p),
                np.maximum(0.052 - p.v[:, 2], p.v[:, 2] - (z_wrap_top + 0.018)),
                1.0,
            )
        )[0]
        # Sculpted horizontal cloth-puttee wrap ridges
        ridge_w = 0.0022 * np.sin(wrap.v[:, 2] * 185.0)
        wrap.push(0.0062 + ridge_w)
        wrap.a[:, 3:6] = normals(wrap.v, wrap.f)
        wrap.a[:, 6:10] = rgb(WRAP_EARTH)
        for z_str in (0.082, 0.118, 0.154, 0.190, 0.220):
            wrap = wrap.paint(
                near(lambda p, zr=z_str, a_x=an[0]: p.v[:, 2] - zr - (p.v[:, 0] - a_x) * 0.22, 0.0042),
                CORD_DARK,
            )
        out.append(wrap.hem(0.005, CORD_DARK))

        foot = rest.copy().cut(
            lambda p, sign=sg: np.where((p.v[:, 1] * sign > 0.0) & not_arm(p), p.v[:, 2] - 0.068, 1.0)
        )[0]
        Q = relax(foot.v, foot.f, 12, 0.42 * ease((0.055 - foot.v[:, 2]) / 0.03) + 0.10)
        Q[:, 2] = np.maximum(Q[:, 2], 0.010)
        foot.a[:, :3] = Q
        foot.a[:, 3:6] = normals(Q, foot.f)
        foot.push(0.0062)
        foot.a[:, 2] = np.maximum(foot.a[:, 2], 0.012)
        foot.a[:, 3:6] = normals(foot.v, foot.f)
        foot.a[:, 6:10] = rgb(CORD_DARK)
        foot = foot.paint(
            near(lambda p, a_x=an[0]: p.v[:, 2] - 0.054 + (p.v[:, 0] - a_x) * 0.30, 0.0040),
            SHAWL_OCHRE,
        )
        foot = foot.cut(lambda p: 0.015 - p.v[:, 2])[0]
        out.append(foot.hem(0.005, CORD_DARK))

        low_pts = foot.v[foot.v[:, 2] < 0.036][:, :2]
        c_xy = low_pts.mean(0)
        angs = np.linspace(0.0, 2.0 * math.pi, 40, endpoint=False)
        dirs = np.stack([np.cos(angs), np.sin(angs)], axis=1)
        sup = (low_pts @ dirs.T).max(0)
        hull = np.array(
            [np.linalg.solve(np.stack([dirs[i], dirs[(i + 1) % 40]]), [sup[i], sup[(i + 1) % 40]]) for i in range(40)]
        )
        hull = (hull + np.roll(hull, 1, 0) + np.roll(hull, -1, 0)) / 3.0
        levels = [
            (0.000, 0.96, CORD_DARK),
            (0.009, 1.00, CORD_DARK),
            (0.0092, 1.01, SHAWL_OCHRE),
            (0.0135, 1.01, SHAWL_OCHRE),
            (0.0137, 0.99, CORD_DARK),
            (0.022, 0.95, CORD_DARK),
        ]
        n_h = 40
        R_so = np.array(
            [
                [*(c_xy + (h - c_xy) * k), z + 0.007 * ease((h[0] - c_xy[0] - 0.055) / 0.04) * (z < 0.010)]
                for z, k, _ in levels
                for h in hull
            ]
            + [[*c_xy, 0.002], [*c_xy, 0.023]]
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
        sole = Piece.make(R_so, np.array(F_so), f"{S_}_Foot", CORD_DARK)
        for j, (_, _, col) in enumerate(levels):
            sole.a[j * n_h : (j + 1) * n_h, 6:10] = rgb(*col) if isinstance(col, tuple) else rgb(col)
        out.append(sole)

    # ---- 9. Shaggy Swept Hair + Left Side-Braid, Intense Dark Eyes, Lashes & Smooth Egg-Normal Face
    out.append(build_kavi_option_c_hair(J, head))
    eye_r = P["ball"] * EYE_SCALE * 0.96
    for sg in (1, -1):
        c_eye = P["eye0"] * np.array([1.0, sg, 1.0])
        out.append(
            make_eye(
                c_eye - np.array([eye_r - P["ball"] * 1.10, 0.0, 0.0]),
                eye_r,
                sg,
                iris_mid="#4a2816",
                iris_light="#7e4a26",
                iris_dark="#190d09",
            )
        )

    lash = P["lash"].cut(lambda p: z_eye - 0.0015 - p.v[:, 2])[0]
    lash.push(0.0006)
    lash.f = np.concatenate([lash.f, lash.f[:, ::-1]])

    front = smooth_egg_face(front, J)
    body_final = join(*out).weld().tidy()
    print(f"[Kavi Option C] body: {len(body_final.v)} verts, {len(body_final.f)} tris; face: {len(front.f)} tris")
    return {"body": body_final, "face": front.tidy(), "lash": lash.weld().tidy()}, J
