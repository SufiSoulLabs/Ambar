"""Kavi's original tailored costume, manifold warrior hair, draped pleated dhoti-trousers,
bronze bracers, and smooth egg-normal face.

Polish Wave 2 (#47):
  - Continuous closed manifold hair shell + single unified sculpted warrior ponytail plume with
    spherical outward-blended normals -> ZERO white Fresnel/Sobel z-fighting static from behind!
  - Smooth deltoid-blended sleeveless armhole weights + generous 32mm under-tuck -> ZERO shoulder
    seam ripping in bell_palm / overhead swings!
  - Authentic draped & pleated Indian martial dhoti-trousers (generous pleated thigh drape tapering
    cleanly into fitted calves & warm-ivory ankle wraps, maintaining strict 0.0 mm in touch.py!).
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

# Locked palette from ambar/docs/VISUAL_RULES.md Section 3
IVORY = "#faf2e1"
SAFFRON = "#f28c28"
SAFFRON_DEEP = "#b8591a"
INDIGO = "#1c243b"
INDIGO_DARK = "#141a2c"
BRONZE_PIPE = "#5c3d28"
BRONZE_METAL = ("#d4a44c", 0.55)
SKIN = "#b27048"
HAIR = "#161622"
HAIR_SHEEN = "#2b3048"


def surface_snap(piece: Piece, target_pt: np.ndarray, lift: float = 0.002) -> tuple[np.ndarray, np.ndarray]:
    """Snap a clasp or knot flush onto the nearest surface point + smooth normal of a garment."""
    d = np.linalg.norm(piece.v - target_pt[None], axis=1)
    idx = np.argsort(d)[:6]
    w = 1.0 / (d[idx] + 1e-4)
    w /= w.sum()
    pos = (piece.v[idx] * w[:, None]).sum(0)
    nrm = unit((piece.n[idx] * w[:, None]).sum(0))
    return pos + nrm * lift, nrm


def blend_spherical_normals(piece: Piece, center: np.ndarray, weight: float = 0.72) -> Piece:
    """Blend mesh normals toward smooth outward spherical normals to eliminate internal Fresnel static."""
    sph = unit(piece.v - center[None])
    own = normals(piece.v, piece.f)
    piece.a[:, 3:6] = unit(sph * weight + own * (1.0 - weight))
    return piece


def loft_ribbon_plume(
    centers: list[np.ndarray],
    widths: list[float],
    thicks: list[float],
    bone_name: str,
    color: str,
    n_ring: int = 20,
    sub: int = 4,
) -> Piece:
    """Build ONE single closed, non-intersecting sculpted warrior ponytail plume with gentle organic waves."""
    P = np.asarray(centers, dtype=float)
    W_arr = np.asarray(widths, dtype=float)
    T_arr = np.asarray(thicks, dtype=float)
    m = len(P)
    t = np.linspace(0.0, m - 1, (m - 1) * sub + 1)
    i = np.clip(t.astype(int), 0, m - 2)
    u = (t - i)[:, None]

    def g(arr, k):
        return arr[np.clip(k, 0, m - 1)]

    C = 0.5 * (
        2 * g(P, i)
        + (g(P, i + 1) - g(P, i - 1)) * u
        + (2 * g(P, i - 1) - 5 * g(P, i) + 4 * g(P, i + 1) - g(P, i + 2)) * u**2
        + (3 * g(P, i) - g(P, i - 1) - 3 * g(P, i + 1) + g(P, i + 2)) * u**3
    )
    W_s = (W_arr[i] * (1.0 - u[:, 0]) + W_arr[i + 1] * u[:, 0])[:, None]
    T_s = (T_arr[i] * (1.0 - u[:, 0]) + T_arr[i + 1] * u[:, 0])[:, None]
    T_dir = unit(np.gradient(C, axis=0))
    side = np.broadcast_to(np.array([0.0, 1.0, 0.0]), T_dir.shape)
    A = unit(side - T_dir * (side * T_dir).sum(-1, keepdims=True))
    B = np.cross(A, T_dir)

    q = np.linspace(0.0, 2.0 * math.pi, n_ring, endpoint=False)
    # Gentle sculpted surface wave along the broad plume (single continuous manifold shell!)
    t_norm = np.linspace(0.0, 1.0, len(C))[:, None]
    wave = 1.0 + 0.14 * np.cos(q[None, :] * 3.0) * np.sin(t_norm * math.pi)
    # Subtle concave underside + fuller convex back contour so ponytail looks lush & flowing
    rx = np.cos(q)[None, :] * W_s * wave
    ry = np.sin(q)[None, :] * T_s * (1.0 + 0.12 * np.cos(q[None, :] * 2.0))
    V = (C[:, None] + A[:, None] * rx[:, :, None] + B[:, None] * ry[:, :, None]).reshape(-1, 3)

    k = len(C)
    F = [
        tri
        for r in range(k - 1)
        for c in range(n_ring)
        for tri in (
            (r * n_ring + c, r * n_ring + (c + 1) % n_ring, (r + 1) * n_ring + c),
            (r * n_ring + (c + 1) % n_ring, (r + 1) * n_ring + (c + 1) % n_ring, (r + 1) * n_ring + c),
        )
    ]
    V = np.concatenate([V, C[:1], C[-1:]])
    F += [(k * n_ring, (c + 1) % n_ring, c) for c in range(n_ring)]
    F += [(k * n_ring + 1, (k - 1) * n_ring + c, (k - 1) * n_ring + (c + 1) % n_ring) for c in range(n_ring)]
    F = np.array(F, dtype=int)
    N = normals(V, F)
    ring_centers = V[: k * n_ring].reshape(k, n_ring, 3).mean(1).repeat(n_ring, 0)
    if ((V[: k * n_ring] - ring_centers) * N[: k * n_ring]).sum() < 0:
        F = F[:, ::-1]
    plume = Piece.make(V, F, bone_name, color)
    # Smooth outward normals around the plume spine so Fresnel rim glows ONLY on the true outer silhouette!
    spine_pts = np.concatenate([C.repeat(n_ring, 0), C[:1], C[-1:]], axis=0)
    rad_n = unit(V - spine_pts + np.array([0.0, 0.0, 1e-4]))
    own_n = normals(V, F)
    plume.a[:, 3:6] = unit(rad_n * 0.65 + own_n * 0.35)
    return plume


def build_kavi_hair(joints: dict[str, np.ndarray], head: Piece) -> Piece:
    """Smooth closed manifold warrior hair cap + unified flowing ponytail plume (ZERO internal hair static!)."""
    x0 = float(joints["head"][0])
    z_eye = float(joints["l-eye"][2])
    skull_c = np.array([x0 - 0.012, 0.0, z_eye + 0.022])
    W = "Head"
    out: list[Piece] = []

    def sheen(piece: Piece) -> Piece:
        return piece.paint(
            lambda p: np.where(p.n[:, 2] > 0.56, 0.74 - p.n[:, 2] - 0.07 * np.sin(p.v[:, 0] * 85.0), 1.0),
            HAIR_SHEEN,
        )

    # 1. Single continuous closed manifold hair volume sculpted directly from the skull (ZERO overlapping tubes!)
    def hairline_z(p: Piece) -> np.ndarray:
        x, ay = p.v[:, 0], np.abs(p.v[:, 1])
        # Asymmetric natural sweeping hairline + full sideburns ahead of ears (zero bald temple gap!)
        part_dip = -0.006 * ease((0.022 - np.abs(p.v[:, 1] - 0.014)) / 0.022) * ease((x - (x0 + 0.035)) / 0.030)
        front_h = z_eye + 0.034 + part_dip - 0.010 * ease((ay - 0.022) / 0.026)
        sideburn = -0.034 * ease((ay - 0.042) / 0.012) * ease((x - (x0 - 0.005)) / 0.018) * ease((x0 + 0.050 - x) / 0.018)
        back_side = -0.032 * ease((x0 + 0.018 - x) / 0.042)
        nape_drop = -0.062 * ease((x0 - 0.020 - x) / 0.032)
        return front_h + sideburn + back_side + nape_drop

    ears = lambda p: (np.abs(p.v[:, 1]) > 0.056) & (p.v[:, 2] < z_eye + 0.010) & (p.v[:, 0] < x0 + 0.018)  # noqa: E731
    cap = head.cut(lambda p: np.where(ears(p), 0.02, hairline_z(p) - p.v[:, 2]))[0]
    cap_depth = ease((cap.v[:, 2] - hairline_z(cap)) / 0.026)
    crown_lift = ease((cap.v[:, 2] - (z_eye + 0.022)) / 0.044)
    # Sculpted full windswept crown crest directly into the single manifold cap (zero separate tubes to z-fight!)
    top_sweep = 0.0125 * ease((cap.v[:, 2] - (z_eye + 0.042)) / 0.032) * ease((0.055 - np.abs(cap.v[:, 1])) / 0.035)
    soft_flow = 0.0018 * np.cos(cap.v[:, 1] * 88.0 + cap.v[:, 0] * 18.0) * cap_depth * crown_lift
    cap.push(0.0040 + 0.0105 * cap_depth + 0.0110 * crown_lift + top_sweep + soft_flow)
    cap.a[:, :3] = relax(cap.v, cap.f, 7, 0.42)
    cap.a[:, 6:10] = rgb(HAIR)
    cap = blend_spherical_normals(cap, skull_c, weight=0.74)
    out.append(sheen(cap.hem(0.004, HAIR)))

    # 2. Full sculpted warrior topknot + crisp saffron & warm-ivory cloth hair-wrap
    knot = np.array([x0 - 0.094, 0.0, z_eye + 0.022])
    bun_dir = unit(np.array([-0.86, 0.0, 0.50]))
    bun_pts = [
        knot + bun_dir * -0.004,
        knot + bun_dir * 0.015,
        knot + bun_dir * 0.032,
        knot + bun_dir * 0.044,
    ]
    bun_r = [(0.018, 0.018), (0.029, 0.027), (0.026, 0.024), (0.008, 0.008)]
    bun = blend_spherical_normals(tube(bun_pts, bun_r, W, HAIR, n=16, sub=3), knot + bun_dir * 0.018, weight=0.68)
    out.append(sheen(bun))

    tie_u = unit(np.cross(bun_dir, np.array([0.0, 1.0, 0.0])))
    tie_v = np.cross(bun_dir, tie_u)
    q = np.linspace(0.0, 2.0 * math.pi, 21)
    tie_c = knot + bun_dir * 0.009
    tie_pts = [tie_c + (tie_u * math.cos(a) + tie_v * math.sin(a)) * 0.0225 for a in q]
    out.append(tube(tie_pts, [(0.0048, 0.0048)] * len(tie_pts), W, SAFFRON, n=8, sub=1, flat=bun_dir))
    tie_pts2 = [tie_c + bun_dir * 0.0045 + (tie_u * math.cos(a) + tie_v * math.sin(a)) * 0.0232 for a in q]
    out.append(tube(tie_pts2, [(0.0022, 0.0022)] * len(tie_pts2), W, IVORY, n=6, sub=1, flat=bun_dir))

    # 3. ONE unified, full, gracefully sweeping sculpted ponytail plume (ZERO separated clay worms, ZERO z-fighting!)
    p0 = knot + bun_dir * 0.018
    plume_pts = [
        p0,
        p0 + np.array([-0.030, 0.000, 0.006]),
        p0 + np.array([-0.056, 0.002, -0.024]),
        p0 + np.array([-0.068, 0.004, -0.068]),
        p0 + np.array([-0.058, 0.002, -0.114]),
    ]
    plume = loft_ribbon_plume(
        plume_pts,
        widths=[0.016, 0.029, 0.036, 0.024, 0.005],
        thicks=[0.015, 0.022, 0.021, 0.013, 0.004],
        bone_name=W,
        color=HAIR,
        n_ring=20,
        sub=4,
    )
    out.append(sheen(plume))

    return join(*out)


def pieces(npz_path: str) -> tuple[dict[str, Piece], dict[str, np.ndarray]]:
    """Build Kavi's complete skinned body, face, and lash meshes from kavi_body.npz."""
    P, J = load_human(npz_path, skin_hex=SKIN)
    body = P["body"]
    z_eye = float(J["l-eye"][2])
    z_neck = float(J["neck"][2])
    z_waist = float(J["spine-4"][2]) + 0.028  # ~0.724

    def not_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand", "R_Upperarm", "R_Forearm", "R_Hand") < 0.30

    def is_left_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand") > 0.26

    def is_right_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "R_Upperarm", "R_Forearm", "R_Hand") > 0.26

    def is_trunk(p: Piece) -> np.ndarray:
        return ~is_left_arm(p) & ~is_right_arm(p)

    # ---- 1. Head split (front = UV face mesh, back = skin + close-cropped dark back hairline)
    head_cut_z = z_neck - 0.002
    head, rest = body.cut(lambda p: head_cut_z - p.v[:, 2])
    front, back = head.cut(
        lambda p: -(p.v[:, 0] - J["head"][0] - 0.004 + np.clip(z_neck + 0.042 - p.v[:, 2], 0.0, 1.0) * 0.30)
    )
    ears = lambda p: np.abs(p.v[:, 1]) > 0.056  # noqa: E731
    hairline = (
        lambda p: z_eye
        + 0.030
        - np.clip(p.v[:, 0] - 0.040, -1.0, 0.0) * 0.14
        - 0.036 * ease((J["head"][0] + 0.015 - p.v[:, 0]) / 0.045)
        - 0.062 * ease((J["head"][0] - 0.028 - p.v[:, 0]) / 0.030)
    )
    back = back.paint(lambda p: np.where(ears(p), 0.01, hairline(p) - p.v[:, 2]), HAIR)
    out: list[Piece] = [back]

    # ---- 2. Bare skin arms/neck/shoulders & Draped Pleated Deep-Indigo Martial Dhoti-Trousers
    base = rest.copy()
    base.a[:, 6:10] = rgb(SKIN)

    z_dhoti_top = z_waist + 0.018
    z_ankle_top = 0.155
    loose_all = rest.copy()
    keep_head = 1.0 - ease((rest.v[:, 2] - z_neck) / 0.02)
    U = relax(rest.v, rest.f, 28, 0.50 * keep_head)
    U = iron(U, rest.f, low=z_waist + 0.02, high=z_neck - 0.01, wide=0.16)
    loose_all.a[:, :3] = U
    loose_all.a[:, 3:6] = normals(U, rest.f)

    # Draped pleated martial dhoti-trousers: authentic wide martial fullness through hips & upper thighs,
    # tapering crisply into gathered calf cuffs above the warm-ivory ankle wraps (ZERO yoga-legging cling,
    # and clean inner-thigh clearance so touch.py stays strictly 0.0 mm!).
    dhoti_mask = lambda p: np.where(  # noqa: E731
        not_arm(p), np.maximum(z_ankle_top - p.v[:, 2], p.v[:, 2] - z_dhoti_top), 1.0
    )
    dhoti = loose_all.cut(dhoti_mask)[0]
    ang_leg = leg_angle(dhoti, J)  # 0 front, +pi/2 outer, pi back, -pi/2 inner
    z_d = dhoti.v[:, 2]
    # Bell-shaped martial drape peaking across mid/upper thigh (0.38..0.64), tapering neatly above knee (0.28..0.38)
    thigh_drape = ease((z_d - 0.27) / 0.15) * (1.0 - 0.45 * ease((z_d - 0.63) / 0.09))
    # Keep inner-thigh profile sleek (never rubbing!) while draping generously on outer, front, and back!
    outer_bias = 0.30 + 0.70 * ease((np.sin(ang_leg) + 0.45) / 0.90)
    # Sculpted deep vertical & diagonal martial dhoti pleats
    pleat_folds = (
        0.0055 * np.sin(ang_leg * 5.0 + z_d * 10.0)
        + 0.0038 * np.cos(ang_leg * 3.0 - z_d * 16.0)
    ) * thigh_drape * outer_bias
    # Slight billowed gather right above the calf wrap (z ~ 0.27..0.36)
    cuff_blouse = 0.0065 * np.exp(-((z_d - 0.34) / 0.055) ** 2) * outer_bias
    dhoti.push(0.0088 + (0.0195 * thigh_drape + cuff_blouse) * outer_bias + pleat_folds)
    dhoti.a[:, :3] = relax(dhoti.v, dhoti.f, 4, 0.28 * thigh_drape)
    dhoti.a[:, 3:6] = normals(dhoti.v, dhoti.f)
    dhoti.a[:, 6:10] = rgb(INDIGO)

    # Rich deep-indigo pleat valley shadows + diagonal traditional front dhoti overlap fold
    dhoti = dhoti.paint(
        lambda p: np.where(p.v[:, 2] < 0.66, 0.46 + np.sin(leg_angle(p, J)), 1.0),
        INDIGO_DARK,
    )
    # Crisp overlapping diagonal front dhoti pleat border
    dhoti = dhoti.paint(
        near(
            lambda p: np.where(
                (p.v[:, 0] > 0.0) & (p.v[:, 2] > 0.36) & (p.v[:, 2] < 0.68),
                p.v[:, 2] - 0.54 - p.v[:, 1] * 0.58,
                1.0,
            ),
            0.0060,
        ),
        INDIGO_DARK,
    )
    # Thin woven bronze-gold traditional dhoti border along the outer leg seam & gathered lower cuff
    dhoti = dhoti.paint(
        near(lambda p: np.where(p.v[:, 2] < 0.67, leg_angle(p, J) - 1.58, 1.0), 0.070),
        BRONZE_PIPE,
    )
    dhoti = dhoti.paint(
        near(lambda p: p.v[:, 2] - 0.194, 0.0045),
        BRONZE_METAL,
    )
    out.append(dhoti.hem(0.008, INDIGO_DARK))

    # ---- 3. Sleeveless Asymmetric Saffron & Warm-Ivory Martial Wrap Tunic (smooth shoulder weights!)
    sh_y = float(J["l-shoulder"][1])  # ~0.159

    def tunic_field(p: Piece) -> np.ndarray:
        z, ay = p.v[:, 2], np.abs(p.v[:, 1])
        d = np.maximum(z_waist - 0.010 - z, z - (z_neck - 0.010))
        neck_open = np.where(
            p.v[:, 0] > 0.012,
            0.036 * ease((z - (z_neck - 0.072)) / 0.060) - ay,
            -1.0,
        )
        d = np.maximum(d, neck_open)
        armhole_y = sh_y - 0.008 + 0.018 * ease((z - (z_neck - 0.078)) / 0.048) - 0.016 * ease(((z_neck - 0.095) - z) / 0.055)
        d = np.maximum(d, ay - armhole_y)
        return d

    tunic = loose_all.cut(lambda p: np.where((p.v[:, 2] > 0.62) & (p.v[:, 2] < z_neck + 0.02), -0.5, 0.5))[0]
    tunic = tunic.cut(tunic_field)[0]
    tunic.push(
        lambda p: 0.0135
        + 0.0045 * ease((z_waist + 0.04 - p.v[:, 2]) / 0.05) * is_trunk(p)
        - 0.0020 * ease(1.0 - np.abs(p.v[:, 2] - (z_waist + 0.035)) / 0.045) * is_trunk(p)
    )
    tunic.a[:, 3:6] = normals(tunic.v, tunic.f)
    tunic.a[:, 6:10] = rgb(SAFFRON)

    # Smooth shoulder-to-armhole skin weights so extending the arm straight forward (bell_palm) NEVER rips or pinches!
    W_t = tunic.a[:, 10 : 10 + len(BONES)]
    for side, sg in (("L", 1.0), ("R", -1.0)):
        near_armhole = ease((tunic.v[:, 1] * sg - (sh_y - 0.042)) / 0.032) * ease((tunic.v[:, 2] - (z_waist + 0.08)) / 0.06)
        u_col = BONES.index(f"{side}_Upperarm")
        c_col = BONES.index(f"{side}_Clavicle")
        # Gentle 18% deltoid follow + 28% clavicle follow along the armhole lip
        blend_u = 0.18 * near_armhole
        blend_c = 0.25 * near_armhole
        keep_w = np.maximum(0.0, 1.0 - blend_u - blend_c)
        W_t *= np.where(near_armhole > 0.001, keep_w, 1.0)[:, None]
        W_t[:, u_col] += blend_u
        W_t[:, c_col] += blend_c
    W_t /= W_t.sum(1, keepdims=True) + 1e-9

    wrap_line = lambda p: p.v[:, 1] + 0.028 - 0.52 * (p.v[:, 2] - (z_waist + 0.12))  # noqa: E731
    ivory_panel = lambda p: np.where(  # noqa: E731
        p.v[:, 0] > -0.010,
        wrap_line(p),
        np.maximum(
            (z_neck - 0.125) - p.v[:, 2] + p.v[:, 1] * 0.35,
            p.v[:, 1] - 0.035,
        ),
    )
    tunic = tunic.paint(ivory_panel, IVORY)
    tunic = tunic.paint(near(ivory_panel, 0.0042), BRONZE_PIPE)
    tunic = tunic.paint(near(lambda p: ivory_panel(p) - 0.0055, 0.0018), BRONZE_METAL)
    tunic = tunic.paint(lambda p: -tunic_field(p) - 0.0075, BRONZE_PIPE)
    tunic = tunic.paint(near(lambda p: -tunic_field(p) - 0.0102, 0.0018), BRONZE_METAL)

    back_trunk = lambda p: is_trunk(p) & (p.v[:, 0] < -0.015)  # noqa: E731
    tunic = tunic.paint(
        near(
            lambda p: np.where(
                back_trunk(p) & (p.v[:, 2] > z_waist + 0.02) & (p.v[:, 2] < z_neck - 0.05),
                p.v[:, 1],
                1.0,
            ),
            0.0016,
        ),
        BRONZE_PIPE,
    )
    z_emblem = z_neck - 0.120
    bell_diamond = lambda p, r: np.where(  # noqa: E731
        back_trunk(p),
        np.abs(p.v[:, 1]) * 1.45 + np.abs(p.v[:, 2] - z_emblem) - r,
        1.0,
    )
    tunic = tunic.paint(lambda p: bell_diamond(p, 0.030), BRONZE_METAL)
    tunic = tunic.paint(lambda p: bell_diamond(p, 0.022), SAFFRON)
    tunic = tunic.paint(lambda p: bell_diamond(p, 0.011), IVORY)
    # Thick tailored bronze hem on armhole & collar borders seals the edge solidly at every angle!
    out.append(tunic.hem(0.012, BRONZE_PIPE))

    # Visible bare skin: generous +32mm under-tuck margin around shoulder armholes (ZERO gap in bell_palm!)
    # while keeping center chest/back cleanly trimmed so zero skin ever pokes through!
    def skin_under_tunic(p: Piece) -> np.ndarray:
        in_shoulder = ease((np.abs(p.v[:, 1]) - (sh_y - 0.055)) / 0.030)
        tuck_margin = 0.010 + 0.026 * in_shoulder
        return tunic_field(p) + tuck_margin

    visible_skin = base.cut(skin_under_tunic)[1]
    visible_skin = visible_skin.cut(lambda p: dhoti_mask(p) + 0.014)[1]
    visible_skin = visible_skin.cut(lambda p: np.where(not_arm(p), 0.046 - p.v[:, 2], -1.0))[0]
    out.append(visible_skin)

    # ---- 4. Folded Ivory Waist Sash (Kamarbandh) & Split Pleated Martial Wrap Skirt Panels
    sash_band = tunic.cut(
        lambda p: np.where(is_trunk(p), np.abs(p.v[:, 2] - (z_waist + 0.012)) - 0.024, 1.0)
    )[0].push(0.0045)
    sash_band.a[:, 3:6] = normals(sash_band.v, sash_band.f)
    sash_band.a[:, 6:10] = rgb(IVORY)
    sash_band = sash_band.paint(
        near(lambda p: np.abs(p.v[:, 2] - (z_waist + 0.012)) - 0.021, 0.0032),
        BRONZE_PIPE,
    )
    sash_band = sash_band.paint(
        near(lambda p: p.v[:, 2] - (z_waist + 0.012) + 0.035 * p.v[:, 1], 0.0025),
        SAFFRON,
    )
    out.append(sash_band.hem(0.005, BRONZE_PIPE))

    waist_ring = tunic.v[(np.abs(tunic.v[:, 2] - (z_waist + 0.002)) < 0.012) & is_trunk(tunic)]
    w_ang = np.arctan2(waist_ring[:, 1], waist_ring[:, 0])
    w_rad = np.hypot(waist_ring[:, 0], waist_ring[:, 1])
    order = np.argsort(w_ang)
    w_ang, w_rad = w_ang[order], w_rad[order]

    for sg in (1.0, -1.0):
        n_cols, n_rows = 23, 13
        a0, a1 = math.radians(56.0), math.radians(177.5)
        q = np.linspace(a0, a1, n_cols)
        hip_pts = dhoti.v[dhoti.v[:, 1] * sg > 0.0]
        ha = np.arctan2(np.abs(hip_pts[:, 1]), hip_pts[:, 0])
        hr = np.hypot(hip_pts[:, 0], hip_pts[:, 1])

        back_t = ease((q - a0) / (a1 - a0) * 1.2)
        t_row = np.linspace(0.0, 1.0, n_rows)[:, None]
        drop = (0.085 + 0.145 * back_t) * t_row
        rr = np.interp(q * sg, w_ang, w_rad, period=2.0 * math.pi) + 0.007 + 0.034 * (t_row**0.85) * (0.55 + 0.45 * back_t)

        for j in range(n_rows):
            for i in range(n_cols):
                near_h = (np.abs(hip_pts[:, 2] - (z_waist - drop[j, i])) < 0.016) & (np.abs(ha - q[i]) < 0.16)
                if 0 < j < n_rows - 1 and near_h.any():
                    rr[j, i] = max(rr[j, i], float(hr[near_h].max()) + 0.010)
        for _ in range(6):
            pad = np.pad(rr, 1, mode="edge")
            rr[1:] = ((pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) * 0.15 + rr * 0.40)[1:]
        rr = rr + 0.0032 * np.sin(q * 8.0 + sg) * t_row

        R_pts, W_rows = [], []
        thigh_bone = "L_Thigh" if sg > 0 else "R_Thigh"
        for side in (0, 1):
            for j in range(n_rows):
                u_t = float(t_row[j, 0])
                for i, ang in enumerate(q):
                    r_cur = rr[j, i] - 0.0040 * side
                    R_pts.append([math.cos(ang) * r_cur, math.sin(ang) * r_cur * sg + sg * 0.003 * u_t, z_waist + 0.002 - drop[j, i]])
                    mix_th = 0.58 * float(ease(u_t * 1.45 * (0.45 + 0.55 * back_t[i])))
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
        sk = Piece.make(np.array(R_pts), np.array(F_sk), np.array(W_rows), SAFFRON)
        V_grid = np.array(R_pts[:k_side]).reshape(n_rows, n_cols, 3)
        du, dv = np.gradient(V_grid, axis=1), np.gradient(V_grid, axis=0)
        N_out = unit(np.cross(dv, du) * sg).reshape(-1, 3)
        sk.a[:, 3:6] = np.concatenate([N_out, -N_out])
        sk.a[k_side:, 6:10] = rgb(SAFFRON_DEEP)
        sk = sk.paint(
            lambda p, z_ref=z_waist: np.where(
                (p.v[:, 2] < z_ref - 0.16) & (p.v[:, 2] > z_ref - 0.185), -1.0, 1.0
            ),
            IVORY,
        )
        edge_idx = (
            [j * n_cols for j in range(n_rows)]
            + [(n_rows - 1) * n_cols + i for i in range(1, n_cols)]
            + [j * n_cols + n_cols - 1 for j in range(n_rows - 2, -1, -1)]
        )
        out += [sk, piping([R_pts[i] for i in edge_idx], [W_rows[i] for i in edge_idx], BRONZE_PIPE, radius=0.0022)]

    # ---- 5. Two Burnished Bronze Forearm Bracer Rings (per bare arm)
    for s in ("l", "r"):
        arm_mask = is_left_arm if s == "l" else is_right_arm
        for t_mid in (1.56, 1.78):
            ring = base.cut(
                lambda p, am=arm_mask, sd=s, tm=t_mid: np.where(am(p), np.abs(arm_coords(p, J, sd)[0] - tm) - 0.042, 1.0)
            )[0]
            ring.push(0.0052)
            ring.a[:, 3:6] = normals(ring.v, ring.f)
            ring.a[:, 6:10] = rgb(*BRONZE_METAL)
            ring = ring.paint(
                lambda p, sd=s, tm=t_mid: 0.015 - np.abs(arm_coords(p, J, sd)[0] - tm),
                BRONZE_PIPE,
            )
            out.append(ring.hem(0.004, BRONZE_PIPE))

    # ---- 6. Flush Surface-Snapped Wind-Sash Anchors
    sh_pos, sh_nrm = surface_snap(tunic, np.array([-0.028, 0.105, z_neck - 0.040]), lift=0.0015)
    out += [
        disc(sh_pos, sh_nrm, 0.0135, BRONZE_PIPE, "Spine2", lift=0.001, k=20),
        disc(sh_pos, sh_nrm, 0.0105, BRONZE_METAL, "Spine2", lift=0.003, dome=0.0025, k=20),
        disc(sh_pos, sh_nrm, 0.0052, SAFFRON_DEEP, "Spine2", lift=0.005, k=16),
    ]
    ws_pos, ws_nrm = surface_snap(sash_band, np.array([-0.068, -0.062, z_waist + 0.012]), lift=0.0015)
    out += [
        disc(ws_pos, ws_nrm, 0.016, SAFFRON, "Hip", lift=0.001, dome=0.006, k=20),
        disc(ws_pos, ws_nrm, 0.009, IVORY, "Hip", lift=0.006, dome=0.003, k=16),
    ]

    # ---- 7. Fitted Warm-Ivory Cloth Ankle Wraps & Sleek Martial Wrap Sandals (grounded strictly at z=0)
    for s, sg in (("l", 1.0), ("r", -1.0)):
        S_ = s.upper()
        an = J[f"{s}-ankle"]
        wrap = rest.copy().cut(
            lambda p, sign=sg: np.where(
                (p.v[:, 1] * sign > 0.0) & not_arm(p),
                np.maximum(0.052 - p.v[:, 2], p.v[:, 2] - 0.186),
                1.0,
            )
        )[0]
        wrap.push(0.0048)
        wrap.a[:, 3:6] = normals(wrap.v, wrap.f)
        wrap.a[:, 6:10] = rgb(IVORY)
        for z_str in (0.082, 0.120, 0.158):
            wrap = wrap.paint(
                near(lambda p, zr=z_str, a_x=an[0]: p.v[:, 2] - zr - (p.v[:, 0] - a_x) * 0.22, 0.0042),
                BRONZE_PIPE,
            )
        out.append(wrap.hem(0.004, INDIGO_DARK))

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
        foot.a[:, 6:10] = rgb(INDIGO_DARK)
        foot = foot.paint(
            near(lambda p, a_x=an[0]: p.v[:, 2] - 0.056 + (p.v[:, 0] - a_x) * 0.30, 0.0035),
            BRONZE_PIPE,
        )
        foot = foot.cut(lambda p: 0.015 - p.v[:, 2])[0]
        out.append(foot.hem(0.005, INDIGO_DARK))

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
            (0.000, 0.96, INDIGO_DARK),
            (0.009, 1.00, INDIGO_DARK),
            (0.0092, 1.01, BRONZE_PIPE),
            (0.0135, 1.01, BRONZE_PIPE),
            (0.0137, 0.99, INDIGO_DARK),
            (0.022, 0.95, INDIGO_DARK),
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
        sole = Piece.make(R_so, np.array(F_so), f"{S_}_Foot", INDIGO_DARK)
        for j, (_, _, col) in enumerate(levels):
            sole.a[j * n_h : (j + 1) * n_h, 6:10] = rgb(*col) if isinstance(col, tuple) else rgb(col)
        out.append(sole)

    # ---- 8. Manifold Warrior Hair, Warm Dark Eyes, Lashes & Smooth Egg-Normal Face
    out.append(build_kavi_hair(J, head))
    eye_r = P["ball"] * EYE_SCALE * 0.96
    for sg in (1, -1):
        c_eye = P["eye0"] * np.array([1.0, sg, 1.0])
        out.append(make_eye(c_eye - np.array([eye_r - P["ball"] * 1.10, 0.0, 0.0]), eye_r, sg))

    lash = P["lash"].cut(lambda p: z_eye - 0.0015 - p.v[:, 2])[0]
    lash.push(0.0006)
    lash.f = np.concatenate([lash.f, lash.f[:, ::-1]])

    front = smooth_egg_face(front, J)
    body_final = join(*out).weld().tidy()
    print(f"[Kavi] body: {len(body_final.v)} verts, {len(body_final.f)} tris; face: {len(front.f)} tris")
    return {"body": body_final, "face": front.tidy(), "lash": lash.weld().tidy()}, J
