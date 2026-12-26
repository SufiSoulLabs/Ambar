"""The Storm-Warden's distinct same-size rival costume (exact 1.0x Kavi skeleton scale).

Polish Wave 2 (#47):
  - Smooth closed manifold swept hair with spherical outward normals (ZERO white Fresnel hair static!).
  - Physical 3D forged bronze mask brow-arch, angular temple side-frames, and sculpted nose-bridge
    relief rising cleanly off the brow (so Phase 1/2 reads as forged bronze armor, never flat facepaint!).
  - Torso-locked flared storm collar base (`z_neck - 0.016`, weighted cleanly to Spine2) eliminating
    collar-through-shoulder clipping in `warden_stagger`!
  - Tailored martial trouser drape (not tight sci-fi catsuit) + baked calm heavy eyelids (0.38x blink).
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
CHARCOAL = "#1f2433"
CHARCOAL_MID = "#2c3347"
CHARCOAL_DEEP = "#141824"
VERDIGRIS_LINING = "#274c49"
VERDIGRIS_TRIM = ("#529b8e", 0.45)
VERDIGRIS_HI = ("#8ce0d0", 0.55)
BRONZE_METAL = ("#b8844a", 0.55)
BRONZE_RIM = ("#d8ab6e", 0.55)
BRONZE_DARK = "#593e24"
SKIN = "#a66c4c"
HAIR = "#161924"
HAIR_SHEEN = "#38425c"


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


def build_warden_hair_and_mask_relief(joints: dict[str, np.ndarray], head: Piece) -> Piece:
    """Manifold swept-back storm-slate hair + physical 3D forged bronze brow/nose/temple mask relief."""
    x0 = float(joints["head"][0])
    z_eye = float(joints["l-eye"][2])
    skull_c = np.array([x0 - 0.014, 0.0, z_eye + 0.020])
    W = "Head"
    out: list[Piece] = []

    def sheen(piece: Piece) -> Piece:
        return piece.paint(
            lambda p: np.where(p.n[:, 2] > 0.55, 0.74 - p.n[:, 2] - 0.06 * np.sin(p.v[:, 0] * 80.0), 1.0),
            HAIR_SHEEN,
        )

    # 1. Single continuous closed manifold swept hair cap covering temples & cascading cleanly into collar
    def hairline_z(p: Piece) -> np.ndarray:
        x, ay = p.v[:, 0], np.abs(p.v[:, 1])
        front_h = z_eye + 0.040 - 0.008 * ease((ay - 0.022) / 0.025)
        sideburn = -0.036 * ease((ay - 0.042) / 0.012) * ease((x - (x0 - 0.005)) / 0.018) * ease((x0 + 0.050 - x) / 0.018)
        side_drop = -0.032 * ease((x0 + 0.020 - x) / 0.045)
        nape_drop = -0.072 * ease((x0 - 0.020 - x) / 0.032)
        return front_h + sideburn + side_drop + nape_drop

    ears = lambda p: (np.abs(p.v[:, 1]) > 0.056) & (p.v[:, 2] < z_eye + 0.010) & (p.v[:, 0] < x0 + 0.018)  # noqa: E731
    cap = head.cut(lambda p: np.where(ears(p), 0.02, hairline_z(p) - p.v[:, 2]))[0]
    cap_depth = ease((cap.v[:, 2] - hairline_z(cap)) / 0.026)
    crown_lift = ease((cap.v[:, 2] - (z_eye + 0.022)) / 0.046)
    back_sweep = 0.014 * ease((x0 - 0.012 - cap.v[:, 0]) / 0.055) * cap_depth
    cap.push(0.0040 + 0.0105 * cap_depth + 0.0100 * crown_lift + back_sweep)
    cap.a[:, :3] = relax(cap.v, cap.f, 7, 0.42)
    cap.a[:, 6:10] = rgb(HAIR)
    cap = blend_spherical_normals(cap, skull_c, weight=0.74)
    out.append(sheen(cap.hem(0.004, HAIR)))

    # 2. Physical 3D Forged Bronze Brow-Diadem, Angular Winged Brow-Ridge, Nose-Bridge Crest & Temple Guards!
    # Gives Phase 1 & Phase 2 real forged 3D relief & metallic edge catchlights (never flat facepaint!),
    # while framing his serene unmasked eyes/cheeks regally in Phase 3.
    # (a) Swept forged bronze upper diadem hugging forehead & temples
    q = np.radians(np.linspace(-78.0, 78.0, 29))
    band_pts = []
    for a in q:
        probe = np.array([x0 + 0.018 + 0.078 * math.cos(a), 0.068 * math.sin(a), z_eye + 0.039 + 0.009 * (math.cos(a) ** 3)])
        snapped, _ = surface_snap(head, probe, lift=0.0042)
        band_pts.append(snapped)
    radii_band = [(0.0042 + 0.0034 * (math.cos(a) ** 4), 0.0034) for a in q]
    out.append(tube(band_pts, radii_band, W, BRONZE_METAL, n=8, sub=1))

    # (b) Real 3D hammered-bronze winged brow arches & angular temple cheek-guards (4mm sculpted relief!)
    for sg in (-1.0, 1.0):
        brow_probes = [
            np.array([x0 + 0.095, sg * 0.004, z_eye + 0.018]),
            np.array([x0 + 0.088, sg * 0.022, z_eye + 0.024]),
            np.array([x0 + 0.068, sg * 0.044, z_eye + 0.022]),
            np.array([x0 + 0.046, sg * 0.056, z_eye + 0.006]),
            np.array([x0 + 0.038, sg * 0.055, z_eye - 0.016]),
        ]
        b_pts = [surface_snap(head, p, lift=0.0040)[0] for p in brow_probes]
        b_rad = [(0.0038, 0.0030), (0.0046, 0.0034), (0.0044, 0.0032), (0.0036, 0.0028), (0.0020, 0.0018)]
        out.append(tube(b_pts, b_rad, W, BRONZE_RIM, n=8, sub=2))

    # (c) Real 3D forged bronze upper nose-bridge keel connecting the brow arches to the forehead diamond
    nose_probes = [
        np.array([x0 + 0.098, 0.0, z_eye + 0.048]),
        np.array([x0 + 0.096, 0.0, z_eye + 0.026]),
        np.array([x0 + 0.094, 0.0, z_eye + 0.011]),
        np.array([x0 + 0.098, 0.0, z_eye - 0.004]),
    ]
    n_pts = [surface_snap(head, p, lift=0.0046)[0] for p in nose_probes]
    n_rad = [(0.0030, 0.0026), (0.0044, 0.0036), (0.0036, 0.0034), (0.0020, 0.0024)]
    out.append(tube(n_pts, n_rad, W, BRONZE_RIM, n=8, sub=2, flat=(0.0, 1.0, 0.0)))

    # (d) Raised central verdigris-silver monsoon-bell forehead crest jewel
    crest_pos, crest_nrm = surface_snap(head, np.array([x0 + 0.098, 0.0, z_eye + 0.047]), lift=0.0062)
    out += [
        disc(crest_pos, crest_nrm, 0.0102, BRONZE_DARK, W, lift=0.0005, k=6),
        disc(crest_pos, crest_nrm, 0.0076, VERDIGRIS_HI, W, lift=0.0028, dome=0.0028, k=6),
    ]
    return join(*out)


def pieces(npz_path: str) -> tuple[dict[str, Piece], dict[str, np.ndarray]]:
    """Build The Storm-Warden's complete skinned body, face, and lash meshes at exact 1.0x hero height."""
    P, J = load_human(npz_path, skin_hex=SKIN)
    body = P["body"]
    z_eye = float(J["l-eye"][2])
    z_neck = float(J["neck"][2])
    z_waist = float(J["spine-4"][2]) + 0.028

    def not_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand", "R_Upperarm", "R_Forearm", "R_Hand") < 0.30

    def is_left_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "L_Upperarm", "L_Forearm", "L_Hand") > 0.26

    def is_right_arm(p: Piece) -> np.ndarray:
        return bone_weight(p, "R_Upperarm", "R_Forearm", "R_Hand") > 0.26

    def is_trunk(p: Piece) -> np.ndarray:
        return ~is_left_arm(p) & ~is_right_arm(p)

    # ---- 1. Head split (same UV face geometry as Kavi so warden-face.webp + warden-break.webp align 100%)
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
        - 0.034 * ease((J["head"][0] + 0.015 - p.v[:, 0]) / 0.045)
        - 0.062 * ease((J["head"][0] - 0.028 - p.v[:, 0]) / 0.030)
    )
    back = back.paint(lambda p: np.where(ears(p), 0.01, hairline(p) - p.v[:, 2]), HAIR)
    out: list[Piece] = [back]

    # ---- 2. Tailored Storm Martial Trousers, Gloved Hands, Forearms & Throat
    suit = rest.copy()
    suit.a[:, 6:10] = rgb(CHARCOAL_DEEP)
    # Give lower trousers subtle tailored martial trouser drape (never tight catsuit!)
    leg_drape = np.where(not_arm(suit), ease((suit.v[:, 2] - 0.28) / 0.14) * ease((0.68 - suit.v[:, 2]) / 0.10), 0.0)
    ang_l = leg_angle(suit, J)
    outer_l = 0.25 + 0.75 * ease((np.sin(ang_l) + 0.45) / 0.90)
    suit.push(0.0085 * leg_drape * outer_l)
    suit.a[:, 3:6] = normals(suit.v, suit.f)
    suit = suit.paint(lambda p: -(p.v[:, 2] - (z_neck - 0.014) + np.clip(p.v[:, 0], 0.0, 1.0) * 0.20), SKIN)
    suit = suit.paint(
        near(lambda p: np.where((p.v[:, 2] < 0.72) & (p.v[:, 2] > 0.28) & not_arm(p), leg_angle(p, J) - 1.58, 1.0), 0.060),
        VERDIGRIS_TRIM,
    )

    loose = rest.copy()
    keep_head = 1.0 - ease((rest.v[:, 2] - z_neck) / 0.02)
    U = relax(rest.v, rest.f, 32, 0.54 * keep_head)
    U = iron(U, rest.f, low=z_waist + 0.01, high=z_neck - 0.01, wide=0.16)
    loose.a[:, :3] = U
    loose.a[:, 3:6] = normals(U, rest.f)

    # ---- 3. Long-Sleeved Charcoal-Indigo Storm Tunic
    def tunic_field(p: Piece) -> np.ndarray:
        z = p.v[:, 2]
        d = np.maximum(z_waist - 0.025 - z, z - (z_neck - 0.005))
        d = np.where(is_left_arm(p), (arm_coords(p, J, "l")[0] - 1.48) * 0.10, d)
        d = np.where(is_right_arm(p), (arm_coords(p, J, "r")[0] - 1.48) * 0.10, d)
        return d

    tunic = loose.cut(lambda p: np.where((p.v[:, 2] > 0.60) & (p.v[:, 2] < z_neck + 0.02), -0.5, 0.5))[0]
    tunic = tunic.cut(tunic_field)[0]
    tunic.push(
        lambda p: 0.0130
        + 0.0060 * ease((z_waist + 0.03 - p.v[:, 2]) / 0.06) * is_trunk(p)
        - 0.0025 * (is_left_arm(p) | is_right_arm(p))
    )
    tunic.a[:, 3:6] = normals(tunic.v, tunic.f)
    tunic.a[:, 6:10] = rgb(CHARCOAL)

    front_chest = lambda p: is_trunk(p) & (p.v[:, 0] > 0.012) & (p.v[:, 2] > z_waist - 0.02)  # noqa: E731
    slant = lambda z: -0.025 + 0.055 * np.clip((z_neck - z) / (z_neck - z_waist), 0.0, 1.0)  # noqa: E731
    tunic = tunic.paint(lambda p: np.where(front_chest(p), slant(p.v[:, 2]) - p.v[:, 1], 1.0), CHARCOAL_MID)
    tunic = tunic.paint(
        near(lambda p: np.where(front_chest(p), p.v[:, 1] - slant(p.v[:, 2]), 1.0), 0.0034),
        VERDIGRIS_HI,
    )
    for s, am in (("l", is_left_arm), ("r", is_right_arm)):
        tunic = tunic.paint(
            near(lambda p, sd=s, mask=am: np.where(mask(p), arm_coords(p, J, sd)[0] - 1.44, 1.0), 0.028),
            VERDIGRIS_TRIM,
        )
    back_trunk = lambda p: is_trunk(p) & (p.v[:, 0] < -0.018)  # noqa: E731
    tunic = tunic.paint(
        near(
            lambda p: np.where(
                back_trunk(p) & (p.v[:, 2] > z_waist) & (p.v[:, 2] < z_neck - 0.14),
                p.v[:, 1],
                1.0,
            ),
            0.0020,
        ),
        VERDIGRIS_TRIM,
    )
    out.append(tunic.hem(0.009, VERDIGRIS_LINING))

    visible_suit = suit.cut(
        lambda p: np.where(
            bone_weight(p, "L_Hand", "R_Hand") > 0.20,
            -1.0,
            np.where(
                (is_left_arm(p) & (arm_coords(p, J, "l")[0] > 1.38))
                | (is_right_arm(p) & (arm_coords(p, J, "r")[0] > 1.38))
                | (not_arm(p) & (p.v[:, 2] > 0.25) & (p.v[:, 2] < z_waist + 0.02))
                | (not_arm(p) & (p.v[:, 2] > z_neck - 0.045)),
                -1.0,
                1.0,
            ),
        )
    )[0]
    out.append(visible_suit)

    # ---- 4. Broad Sculpted Layered Shoulder Mantle
    def mantle_field(p: Piece) -> np.ndarray:
        z, x, y = p.v[:, 2], p.v[:, 0], np.abs(p.v[:, 1])
        low_z = np.where(
            x < 0.0,
            z_neck - 0.190 + 0.34 * y,
            z_neck - 0.105 + 0.18 * y,
        )
        d = np.maximum(low_z - z, z - (z_neck - 0.002))
        d = np.where(is_left_arm(p), np.maximum(d, (arm_coords(p, J, "l")[0] - 0.54) * 0.12), d)
        d = np.where(is_right_arm(p), np.maximum(d, (arm_coords(p, J, "r")[0] - 0.54) * 0.12), d)
        return d

    mantle = loose.cut(lambda p: np.where((p.v[:, 2] > 0.74) & (p.v[:, 2] < z_neck + 0.02), -0.5, 0.5))[0]
    mantle = mantle.cut(mantle_field)[0]
    mantle.push(
        lambda p: 0.0215
        + 0.0065 * ease((np.abs(p.v[:, 1]) - 0.08) / 0.10) * ease((p.v[:, 2] - (z_neck - 0.10)) / 0.06)
    )
    mantle.a[:, 3:6] = normals(mantle.v, mantle.f)
    mantle.a[:, 6:10] = rgb(CHARCOAL)
    mantle = mantle.paint(lambda p: -mantle_field(p) - 0.0085, VERDIGRIS_HI)
    mantle = mantle.paint(near(lambda p: -mantle_field(p) - 0.0155, 0.0022), VERDIGRIS_TRIM)
    out.append(mantle.hem(0.007, VERDIGRIS_LINING))

    for sg in (1.0, -1.0):
        clasp_o, clasp_n = surface_snap(mantle, np.array([0.055, sg * 0.072, z_neck - 0.048]), lift=0.002)
        out += [
            disc(clasp_o, clasp_n, 0.013, BRONZE_DARK, "Spine2", lift=0.001, k=16),
            disc(clasp_o, clasp_n, 0.010, BRONZE_METAL, "Spine2", lift=0.003, dome=0.0025, k=16),
            disc(clasp_o, clasp_n, 0.0045, VERDIGRIS_HI, "Spine2", lift=0.005, k=12),
        ]

    # ---- 5. Tall Flared Architectural Storm Collar — Spine2-anchored base (ZERO shoulder clipping in warden_stagger!)
    q = np.radians(np.linspace(40.0, 320.0, 49))
    m_col = len(q)
    rows_c = 8
    R_col = []
    W_col_rows = []
    for side in (0, 1):
        for j in range(rows_c):
            t = j / (rows_c - 1)
            # Clean fitted neck-ring at base flaring gracefully above the clavicles so shoulders never clip!
            r = 1.0 + 0.36 * (t**1.45) - 0.075 * side
            neck_share = 0.28 * float(ease((t - 0.25) / 0.75))
            w_row = np.zeros(len(BONES))
            w_row[BONES.index("Neck")] = neck_share
            w_row[BONES.index("Spine2")] = 1.0 - neck_share
            for a in q:
                back_f = 0.5 - 0.5 * math.cos(a)
                R_col.append(
                    [
                        J["neck"][0] - 0.005 + math.cos(a) * 0.050 * r,
                        math.sin(a) * 0.049 * r,
                        z_neck - 0.016 + t * (0.040 + 0.044 * back_f) - 0.012 * math.cos(a),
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
    F_col += [
        tri
        for i, fl in ((0, 0), (m_col - 1, 1))
        for j in range(rows_c - 1)
        for pair in [
            (
                (j * m_col + i, (j + 1) * m_col + i, (rows_c + j) * m_col + i),
                ((j + 1) * m_col + i, (rows_c + j + 1) * m_col + i, (rows_c + j) * m_col + i),
            )
        ]
        for tri in (pair if fl else [y[::-1] for y in pair])
    ]
    W_col = np.array(W_col_rows)
    collar = Piece.make(np.array(R_col), np.array(F_col), W_col, CHARCOAL)
    collar.a[rows_c * m_col :, 6:10] = rgb(VERDIGRIS_LINING)
    col_edge = [j * m_col for j in range(rows_c)] + [e_top + i for i in range(1, m_col)] + [j * m_col + m_col - 1 for j in range(rows_c - 2, -1, -1)]
    out += [collar, piping([R_col[i] for i in col_edge], [W_col[i] for i in col_edge], VERDIGRIS_HI, radius=0.0022)]

    # ---- 6. Slim Sculpted Storm Belt + Long Sweeping Split Storm Coat-Tails
    belt = tunic.cut(
        lambda p: np.where(is_trunk(p), np.abs(p.v[:, 2] - (z_waist + 0.008)) - 0.015, 1.0)
    )[0].push(0.0048)
    belt.a[:, 3:6] = normals(belt.v, belt.f)
    belt.a[:, 6:10] = rgb(CHARCOAL_DEEP)
    belt = belt.paint(near(lambda p: np.abs(p.v[:, 2] - (z_waist + 0.008)) - 0.013, 0.0022), BRONZE_METAL)
    out.append(belt.hem(0.005, CHARCOAL_DEEP))
    buckle_o, buckle_n = surface_snap(belt, np.array([0.12, 0.0, z_waist + 0.008]), lift=0.002)
    out += [
        disc(buckle_o, buckle_n, 0.018, BRONZE_METAL, "Hip", lift=0.001, dome=0.003, k=20),
        disc(buckle_o, buckle_n, 0.009, VERDIGRIS_HI, "Hip", lift=0.004, dome=0.002, k=6),
    ]

    waist_ring = tunic.v[(np.abs(tunic.v[:, 2] - (z_waist - 0.004)) < 0.014) & is_trunk(tunic)]
    w_ang = np.arctan2(waist_ring[:, 1], waist_ring[:, 0])
    w_rad = np.hypot(waist_ring[:, 0], waist_ring[:, 1])
    order = np.argsort(w_ang)
    w_ang, w_rad = w_ang[order], w_rad[order]

    for sg in (1.0, -1.0):
        n_cols, n_rows = 25, 15
        a0, a1 = math.radians(48.0), math.radians(178.5)
        q = np.linspace(a0, a1, n_cols)
        hip_pts = suit.v[(suit.v[:, 1] * sg > 0.0) & not_arm(suit)]
        ha = np.arctan2(np.abs(hip_pts[:, 1]), hip_pts[:, 0])
        hr = np.hypot(hip_pts[:, 0], hip_pts[:, 1])

        back_t = ease((q - a0) / (a1 - a0) * 1.15)
        t_row = np.linspace(0.0, 1.0, n_rows)[:, None]
        drop = (0.135 + 0.235 * back_t) * t_row
        rr = np.interp(q * sg, w_ang, w_rad, period=2.0 * math.pi) + 0.006 + 0.038 * (t_row**0.82) * (0.55 + 0.45 * back_t)

        for j in range(n_rows):
            for i in range(n_cols):
                near_h = (np.abs(hip_pts[:, 2] - (z_waist - drop[j, i])) < 0.016) & (np.abs(ha - q[i]) < 0.15)
                if 1 < j < n_rows - 1 and near_h.any():
                    rr[j, i] = max(rr[j, i], float(hr[near_h].max()) + 0.013)
        for _ in range(7):
            pad = np.pad(rr, 1, mode="edge")
            rr[1:] = ((pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) * 0.15 + rr * 0.40)[1:]
        rr = rr + 0.0040 * np.sin(q * 7.0 + sg) * t_row

        R_pts, W_rows = [], []
        thigh_bone = "L_Thigh" if sg > 0 else "R_Thigh"
        for side in (0, 1):
            for j in range(n_rows):
                u_t = float(t_row[j, 0])
                for i, ang in enumerate(q):
                    r_cur = rr[j, i] - 0.0042 * side
                    R_pts.append([math.cos(ang) * r_cur, math.sin(ang) * r_cur * sg + sg * 0.004 * u_t, z_waist - 0.002 - drop[j, i]])
                    mix_th = 0.64 * float(ease(u_t * 1.45 * (0.42 + 0.58 * back_t[i])))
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
        sk = Piece.make(np.array(R_pts), np.array(F_sk), np.array(W_rows), CHARCOAL)
        V_grid = np.array(R_pts[:k_side]).reshape(n_rows, n_cols, 3)
        du, dv = np.gradient(V_grid, axis=1), np.gradient(V_grid, axis=0)
        N_out = unit(np.cross(dv, du) * sg).reshape(-1, 3)
        sk.a[:, 3:6] = np.concatenate([N_out, -N_out])
        sk.a[k_side:, 6:10] = rgb(VERDIGRIS_LINING)
        edge_idx = (
            [j * n_cols for j in range(n_rows)]
            + [(n_rows - 1) * n_cols + i for i in range(1, n_cols)]
            + [j * n_cols + n_cols - 1 for j in range(n_rows - 2, -1, -1)]
        )
        out += [sk, piping([R_pts[i] for i in edge_idx], [W_rows[i] for i in edge_idx], VERDIGRIS_TRIM, radius=0.0023)]

    # ---- 7. Hammered Bronze Forearm Vambraces
    for s in ("l", "r"):
        am = is_left_arm if s == "l" else is_right_arm
        vamb = rest.copy().cut(
            lambda p, mask=am, sd=s: np.where(mask(p), np.abs(arm_coords(p, J, sd)[0] - 1.67) - 0.24, 1.0)
        )[0]
        vamb.push(lambda p, sd=s: 0.0085 + 0.0045 * ease((1.62 - arm_coords(p, J, sd)[0]) / 0.18))
        vamb.a[:, 3:6] = normals(vamb.v, vamb.f)
        vamb.a[:, 6:10] = rgb(*BRONZE_METAL)
        vamb = vamb.paint(
            near(lambda p, sd=s: np.abs(arm_coords(p, J, sd)[0] - 1.67) - 0.21, 0.024),
            VERDIGRIS_HI,
        )
        out.append(vamb.hem(0.007, BRONZE_DARK))

    # ---- 8. Tall Fitted Dark Storm Shin Guards / Martial Boots (strictly grounded at z = 0.000)
    for s, sg in (("l", 1.0), ("r", -1.0)):
        S_ = s.upper()
        kn = J[f"{s}-knee"]
        cut_z = lambda p, k=kn: k[2] - 0.032 + 0.015 * ease((p.v[:, 0] - k[0]) / 0.03) - 0.010 * ease((k[0] - p.v[:, 0]) / 0.03)  # noqa: E731
        boot = rest.copy().cut(
            lambda p, sign=sg, cz=cut_z: np.where((p.v[:, 1] * sign > 0.0) & not_arm(p), p.v[:, 2] - cz(p), 1.0)
        )[0]
        Q = relax(boot.v, boot.f, 14, 0.48 * ease((0.085 - boot.v[:, 2]) / 0.04) + 0.12)
        Q[:, 2] = np.maximum(Q[:, 2], 0.011)
        boot.a[:, :3] = Q
        boot.a[:, 3:6] = normals(Q, boot.f)
        toe = ease((Q[:, 0] - 0.06) / 0.06)
        boot.push(0.0088 + 0.0028 * toe + 0.0040 * ease((Q[:, 2] - cut_z(boot) + 0.05) / 0.05))
        boot.a[:, 2] = np.maximum(boot.a[:, 2], 0.013)
        boot.a[:, 3:6] = normals(boot.v, boot.f)
        boot.a[:, 6:10] = rgb(CHARCOAL_DEEP)
        boot = boot.paint(lambda p, cz=cut_z: cz(p) - 0.010 - p.v[:, 2], VERDIGRIS_TRIM)
        boot = boot.paint(near(lambda p, cz=cut_z: cz(p) - 0.022 - p.v[:, 2], 0.0025), BRONZE_METAL)
        boot = boot.cut(lambda p: 0.019 - p.v[:, 2])[0]
        out.append(boot.hem(0.008, CHARCOAL_DEEP))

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
            (0.000, 0.97, CHARCOAL_DEEP),
            (0.011, 1.01, CHARCOAL_DEEP),
            (0.0112, 1.02, VERDIGRIS_TRIM),
            (0.0155, 1.02, VERDIGRIS_TRIM),
            (0.0157, 1.00, CHARCOAL_DEEP),
            (0.026, 0.96, CHARCOAL_DEEP),
        ]
        n_h = 40
        R_so = np.array(
            [
                [*(c_xy + (h - c_xy) * k), z + 0.009 * ease((h[0] - c_xy[0] - 0.055) / 0.04) * (z < 0.012)]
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
        sole = Piece.make(R_so, np.array(F_so), f"{S_}_Foot", CHARCOAL_DEEP)
        for j, (_, _, col) in enumerate(levels):
            sole.a[j * n_h : (j + 1) * n_h, 6:10] = rgb(*col) if isinstance(col, tuple) else rgb(col)
        out.append(sole)

    # ---- 9. Manifold Swept Hair, Physical 3D Forged Bronze Mask Relief, Storm-Slate Eyes & Heavy-Lidded Face
    out.append(build_warden_hair_and_mask_relief(J, head))
    eye_r = P["ball"] * EYE_SCALE * 0.96
    for sg in (1, -1):
        c_eye = P["eye0"] * np.array([1.0, sg, 1.0])
        out.append(
            make_eye(
                c_eye - np.array([eye_r - P["ball"] * 1.10, 0.0, 0.0]),
                eye_r,
                sg,
                iris_mid="#4a6d78",
                iris_light="#88b8c4",
                iris_dark="#1c2c34",
            )
        )

    lash = P["lash"].cut(lambda p: z_eye - 0.0015 - p.v[:, 2])[0]
    lash.push(0.0006)
    lash.f = np.concatenate([lash.f, lash.f[:, ::-1]])

    # Bake calm heavy eyelids (0.38 * blink) into the Storm-Warden's Basis face & lashes
    blink_col = 10 + len(BONES)
    for part_mesh in (front, lash):
        blink_d = part_mesh.a[:, blink_col : blink_col + 3].copy()
        part_mesh.a[:, :3] += blink_d * 0.38
        part_mesh.a[:, blink_col : blink_col + 3] = blink_d * 0.62

    front = smooth_egg_face(front, J)
    body_final = join(*out).weld().tidy()
    print(f"[Storm-Warden] body: {len(body_final.v)} verts, {len(body_final.f)} tris; face: {len(front.f)} tris")
    return {"body": body_final, "face": front.tidy(), "lash": lash.weld().tidy()}, J
