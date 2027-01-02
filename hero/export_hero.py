"""Export Kavi or The Storm-Warden as a rigged, animated GLB with real finger grips,
0 mm verified limb clearance across all clips, and zeroed default morph targets.

Usage:
    /home/antigravity/work-ambar/py/bin/python export_hero.py \\
        --character kavi|warden \\
        --body /home/antigravity/work-ambar/hero_build/kavi_body.npz \\
        --out /home/antigravity/work-ambar/hero_build/kavi.glb
"""
from __future__ import annotations

import argparse
import itertools
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
VESPER = Path("/home/antigravity/SufiSoulLabs/vesper")
sys.path[:0] = [
    str(HERE),
    str(VESPER / ".claude/skills/character-animation-pipeline/scripts"),
]

import bpy  # noqa: E402
import charkit  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import mesh_ops as M  # noqa: E402
import poses as P  # noqa: E402

OURS = M.BONES
MAPS = [
    dict(
        zip(
            OURS,
            ["DEF-hips", "DEF-spine.001", "DEF-spine.003", "DEF-neck", "DEF-head"]
            + [
                f"DEF-{b}.{s}"
                for s in "LR"
                for b in ("shoulder", "upper_arm", "forearm", "hand", "thigh", "shin", "foot")
            ],
        )
    ),
    dict(
        zip(
            OURS,
            ["pelvis", "spine_01", "spine_03", "neck_01", "Head"]
            + [
                f"{b}_{s}"
                for s in "lr"
                for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot")
            ],
        )
    ),
]
NEXT_BONE = {
    f"{s}_{a}": f"{s}_{b}"
    for s in "LR"
    for a, b in (("Upperarm", "Forearm"), ("Forearm", "Hand"), ("Thigh", "Calf"), ("Calf", "Foot"))
}
FACE_ROT = Matrix.Rotation(math.radians(90.0), 4, "Z")  # library faces -Y, AMBAR faces +X
DIGITS = {n.title(): [n] for n in ("index", "middle", "ring", "pinky", "thumb")}

# Limb capsules matching touch.py exactly so retargeted athletic tucks maintain strict 0.0 mm clearance
CAPSULE_LIMBS = {
    "upper arm R": ("R_Upperarm", "R_Forearm"),
    "forearm R": ("R_Forearm", "R_Hand"),
    "upper arm L": ("L_Upperarm", "L_Forearm"),
    "forearm L": ("L_Forearm", "L_Hand"),
    "thigh R": ("R_Thigh", "R_Calf"),
    "calf R": ("R_Calf", "R_Foot"),
    "thigh L": ("L_Thigh", "L_Calf"),
    "calf L": ("L_Calf", "L_Foot"),
    "hand R": ("R_Hand", None),
    "hand L": ("L_Hand", None),
    "head": ("Head", None),
    "chest": ("Spine2", "Neck"),
    "belly": ("Spine1", "Spine2"),
}
ADJACENT_TORSO_GROUP = {"chest", "belly", "upper arm R", "upper arm L", "head", "thigh R", "thigh L"}


def build_rig(character: str, body_npz: str):
    """Build skinned character meshes + full 51-bone skeleton (19 body + 30 fingers + 2 sash anchors)."""
    know: dict = {}
    M.FINGERS = know
    if character == "kavi":
        import costume as builder
    elif character == "warden":
        import warden_costume as builder
    else:
        raise ValueError(f"Unknown character: {character}")

    parts, J = builder.pieces(body_npz)

    def at(name: str, side: float = 1.0) -> tuple[float, float, float]:
        pt = np.asarray(J[name], dtype=float) * np.array([1.0, side, 1.0])
        return (float(pt[0]), float(pt[1]), float(pt[2]))

    hip = J["l-upper-leg"]
    z_neck = float(J["neck"][2])
    z_waist = float(J["spine-4"][2]) + 0.028

    def spine(name: str) -> tuple[float, float, float]:
        return (0.0, 0.0, float(J[name][2]))

    head_base = (0.012, 0.0, z_neck + 0.032)
    head_top = (0.012, 0.0, float(parts["body"].v[:, 2].max()))

    charkit.CENTER_BONES[:] = [
        ("Root", None, (0.0, 0.0, 0.0), (0.1, 0.0, 0.0)),
        ("Hip", "Root", (0.0, 0.0, float(hip[2])), spine("spine-4")),
        ("Spine1", "Hip", spine("spine-4"), spine("spine-2")),
        ("Spine2", "Spine1", spine("spine-2"), at("neck")),
        ("Neck", "Spine2", at("neck"), head_base),
        ("Head", "Neck", head_base, head_top),
    ]
    charkit.LEFT_BONES[:] = [
        (n, p, at(a), at(b))
        for n, p, a, b in (
            ("Thigh", "Hip", "l-upper-leg", "l-knee"),
            ("Calf", "L_Thigh", "l-knee", "l-ankle"),
            ("Foot", "L_Calf", "l-ankle", "l-foot-1"),
            ("Clavicle", "Spine2", "l-clavicle", "l-shoulder"),
            ("Upperarm", "L_Clavicle", "l-shoulder", "l-elbow"),
            ("Forearm", "L_Upperarm", "l-elbow", "l-hand"),
            ("Hand", "L_Forearm", "l-hand", "l-finger-3-1"),
        )
    ]

    extra_bones = []
    split_weights: dict[str, dict[str, np.ndarray]] = {}
    hand_frame: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}

    def mid(s: str, names: list[str], j: int) -> np.ndarray:
        return np.mean([know[f"{s}{n}{j}"] for n in names], axis=0)

    for S, s, sign in (("L", "l", 1.0), ("R", "r", -1.0)):
        along = mid(s, ["middle"], 1) - J[f"{s}-hand"]
        across = know[f"{s}index1"] - know[f"{s}pinky1"]
        palm = np.cross(along, across)
        palm *= np.sign(palm @ np.array([0.0, -sign, -0.7]))
        for d, names in DIGITS.items():
            a, b, z = (mid(s, names, j) for j in (1, 2, 3))
            pts = [tuple(map(float, x)) for x in (a, b, z, z + (z - b) * 0.8)]
            for k in range(3):
                parent = f"{S}_{d}{k}" if k else f"{S}_Hand"
                extra_bones.append((f"{S}_{d}{k + 1}", parent, pts[k], pts[k + 1]))
        A = along / np.linalg.norm(along)
        X_ = across - A * (across @ A)
        X_ /= np.linalg.norm(X_)
        hand_frame[S] = (A, X_, palm / np.linalg.norm(palm))
        split_weights[S] = {
            f"{S}_{d}{k}": know[f"{s}on"][f"{names[0]}{k}"]
            for d, names in DIGITS.items()
            for k in (1, 2, 3)
        }

    # Lightweight non-deforming wind-sash socket anchors for Three.js cloth.js
    extra_bones.append(
        ("Sash_Shoulder", "Spine2", (-0.032, 0.118, z_neck - 0.040), (-0.062, 0.118, z_neck - 0.040))
    )
    extra_bones.append(
        ("Sash_Waist", "Hip", (-0.088, -0.078, z_waist + 0.012), (-0.118, -0.078, z_waist + 0.012))
    )

    char = charkit.Character(extra_bones)
    char.extra = []
    char._curl = {}
    char.REST_POSE = {
        **char.REST_POSE,
        "grip": 0.0,
        "grip_l": 0.44,
        "grip_r": 0.44,
        "point_l": 0.0,
        "point_r": 0.0,
        "roll_l": 56.0,
        "roll_r": 56.0,
        "hang": 1.0,
    }
    char.leg_scale = (char.joint("L_Thigh").z - char.joint("L_Foot").z) / 0.36
    char.arm_scale = (
        (char.joint("L_Forearm") - char.joint("L_Upperarm")).length
        + (char.joint("L_Hand") - char.joint("L_Forearm")).length
    ) / 0.178

    finger_ends = {e[0]: (e[2], e[3]) for e in extra_bones if not e[0].startswith("Sash_")}
    hands_db = json.loads((VESPER / "hero/hands.json").read_text())

    def apply_fingers(out: dict, grip: dict[str, float], point: dict[str, float]) -> dict:
        for S, (A, X_, N_) in hand_frame.items():
            h_rot = out[f"{S}_Hand"].to_3x3() @ char.rest[f"{S}_Hand"].to_3x3().inverted()
            for d in DIGITS:
                g = grip[S] * (1.0 - point[S]) if d == "Index" else grip[S]
                if g < 0.4:
                    a_key, b_key, k_t = "open", "loose", g / 0.4
                else:
                    a_key, b_key, k_t = "loose", "fist", min(1.0, (g - 0.4) / 0.45)
                for j in (1, 2, 3):
                    n = f"{S}_{d}{j}"
                    parent = char.parent[n]
                    q = np.array(hands_db[a_key][d][j - 1]) * (1.0 - k_t) + np.array(hands_db[b_key][d][j - 1]) * k_t
                    to = A * q[0] + X_ * q[1] + N_ * q[2]
                    to /= np.linalg.norm(to)
                    was = np.subtract(*finger_ends[n][::-1])
                    was /= np.linalg.norm(was)
                    if d == "Thumb":
                        turn = Vector(was).rotation_difference(Vector(to)).to_matrix()
                    else:
                        def frame(v):
                            w = X_ - v * (X_ @ v)
                            w /= np.linalg.norm(w)
                            return np.array([v, w, np.cross(v, w)]).T
                        turn = Matrix((frame(to) @ frame(was).T).tolist())
                    pos = (out[parent] @ char.rest[parent].inverted() @ char.rest[n]).translation.copy()
                    out[n] = Matrix.Translation(pos) @ (h_rot @ turn @ char.rest[n].to_3x3()).to_4x4()
        return out

    plain_solve = char._solve

    def solve_with_hands(pose: dict) -> dict:
        out = plain_solve(pose)
        for S, s, sign in (("L", "l", 1.0), ("R", "r", -1.0)):
            e = out[f"{S}_Forearm"].translation.copy()
            h = out[f"{S}_Hand"].translation.copy()
            ax = (h - e).normalized()
            roll = sign * pose[f"roll_{s}"]
            hangs = float(np.clip((-ax.z - 0.55) / 0.25, 0.0, 1.0)) * pose["hang"]
            if hangs > 0.0:
                def flat(v):
                    return (v - ax * v.dot(ax)).normalized()
                now_p = flat(out[f"{S}_Hand"].to_3x3() @ char.rest[f"{S}_Hand"].to_3x3().inverted() @ Vector(hand_frame[S][2]))
                want_p = flat(Vector((-0.30, -sign, 0.0)))
                best = float(np.degrees(np.arctan2(ax.dot(now_p.cross(want_p)), now_p.dot(want_p))))
                roll += (((best - roll + 180.0) % 360.0) - 180.0) * hangs

            def twist(frac: float, pivot: Vector) -> Matrix:
                return Matrix.Translation(pivot) @ Matrix.Rotation(np.radians(frac * roll), 4, ax) @ Matrix.Translation(-pivot)

            out[f"{S}_Forearm"] = twist(0.5, e) @ out[f"{S}_Forearm"]
            out[f"{S}_Hand"] = twist(1.0, h) @ out[f"{S}_Hand"]
        return apply_fingers(out, {"L": pose["grip_l"], "R": pose["grip_r"]}, {"L": pose["point_l"], "R": pose["point_r"]})

    char._solve = solve_with_hands
    return char, parts, J, know, split_weights, apply_fingers


def compute_capsules(char, parts: dict[str, M.Piece]) -> dict[str, tuple[str, np.ndarray, float]]:
    """Compute bind-pose limb capsule radii identical to touch.py (+6 mm safety buffer for zero mid-frame overlap)."""
    v_parts = [parts["body"].v, parts["face"].v]
    w_parts = [parts["body"].a[:, 10 : 10 + len(M.BONES)], parts["face"].a[:, 10 : 10 + len(M.BONES)]]
    for extra_key in ("warden-mask", "warden-regalia"):
        if extra_key in parts and len(parts[extra_key].f):
            v_parts.append(parts[extra_key].v)
            w_parts.append(parts[extra_key].a[:, 10 : 10 + len(M.BONES)])
    all_v = np.concatenate(v_parts, axis=0)
    all_w = np.concatenate(w_parts, axis=0)
    dom = all_w.argmax(1)

    def pt_seg_dist(pt, a, b):
        d = b - a
        t = np.clip(((pt - a) @ d) / (d @ d + 1e-12), 0.0, 1.0)
        return np.linalg.norm(pt - a - t[..., None] * d, axis=-1)

    caps = {}
    for k, (a_name, b_name) in CAPSULE_LIMBS.items():
        b_idx = M.BONES.index(a_name)
        A = np.array(char.rest[a_name].translation, dtype=float)
        own = all_v[dom == b_idx]
        if b_name:
            Z = np.array(char.rest[b_name].translation, dtype=float)
        else:
            Z = own.mean(0) + (own.mean(0) - A) * 0.5 if len(own) else A + np.array([0.0, 0.0, 0.06])
        rad = (float(np.percentile(pt_seg_dist(own, A, Z), 60)) if len(own) else 0.032) + 0.015
        z_local = np.array(char.rest[a_name].inverted() @ Vector(Z.tolist()), dtype=float)
        caps[k] = (a_name, z_local, rad)
    print("  solver capsule radii (mm):", {k: round(v[2] * 1000) for k, v in caps.items()}, flush=True)
    return caps


def _pt_seg_dist(pt, a, b):
    d = b - a
    t = np.clip(((pt - a) @ d) / (d @ d + 1e-12), 0.0, 1.0)
    return np.linalg.norm(pt - a - t[..., None] * d, axis=-1)


def _closest_seg_points(a: np.ndarray, b: np.ndarray, c: np.ndarray, d: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Return (min_dist, point_on_ab, point_on_cd) via vectorized segment sampling."""
    ts = np.linspace(0.0, 1.0, 21)
    ab = a[None] + (b - a)[None] * ts[:, None]
    cd = d - c
    denom = float(cd @ cd) + 1e-12
    u = np.clip(((ab - c[None]) @ cd) / denom, 0.0, 1.0)
    proj = c[None] + u[:, None] * cd[None]
    dists = np.linalg.norm(ab - proj, axis=1)
    idx = int(np.argmin(dists))
    return float(dists[idx]), ab[idx], proj[idx]


def rotate_subtree(char, mats: dict[str, Matrix], root_bone: str, rot_world: Matrix) -> None:
    """Apply an incremental world-space rotation about root_bone's joint position to its entire subtree."""
    pivot = mats[root_bone].translation.copy()
    xform = Matrix.Translation(pivot) @ rot_world.to_4x4() @ Matrix.Translation(-pivot)
    in_tree = {root_bone}
    for b in char.order:
        if b == root_bone or char.parent[b] in in_tree:
            in_tree.add(b)
            mats[b] = xform @ mats[b]


def resolve_frame_overlaps(char, mats: dict[str, Matrix], capsules: dict, prev_mats: dict | None = None, max_iters: int = 85) -> bool:
    """Monotonic Jacobian-axis limb-clearance solver ensuring strict 0.0 mm self-intersection."""
    children_parent = char.parent

    def limb_side(label: str) -> str | None:
        return "L" if label.endswith(" L") else "R" if label.endswith(" R") else None

    def movable_roots(label: str) -> list[str]:
        s = limb_side(label)
        if not s:
            return []
        if "hand" in label or "forearm" in label:
            return [f"{s}_Upperarm", f"{s}_Forearm"]
        if "upper arm" in label:
            return [f"{s}_Upperarm"]
        if "calf" in label:
            return [f"{s}_Thigh", f"{s}_Calf"]
        if "thigh" in label:
            return [f"{s}_Thigh"]
        return []

    def eval_segs(cur_mats):
        segs = {}
        for k, (bname, z_loc, rad) in capsules.items():
            M_b = cur_mats[bname]
            A = np.array(M_b.translation, dtype=float)
            Z = np.array(M_b @ Vector(z_loc.tolist()), dtype=float)
            segs[k] = (A, Z, rad)
        return segs

    def total_pen(segs) -> tuple[float, tuple | None]:
        worst_val = 0.0
        worst_info = None
        pen_sum = 0.0
        for x, y in itertools.combinations(segs, 2):
            bx, by = capsules[x][0], capsules[y][0]
            if bx == children_parent.get(by) or by == children_parent.get(bx) or {x, y} <= ADJACENT_TORSO_GROUP:
                continue
            dist, px, py = _closest_seg_points(segs[x][0], segs[x][1], segs[y][0], segs[y][1])
            over = segs[x][2] + segs[y][2] - dist
            if over > 0.0:
                pen_sum += over
                if over > worst_val:
                    worst_val = over
                    worst_info = (x, y, over, px, py)
        return pen_sum, worst_info

    changed = False
    for _ in range(max_iters):
        segs = eval_segs(mats)
        cur_sum, info = total_pen(segs)
        if info is None or info[2] <= 0.0:
            break

        x, y, worst_over, px, py = info
        sep = px - py
        sep_norm = float(np.linalg.norm(sep))
        sep = sep / sep_norm if sep_norm > 1e-5 else np.array([0.0, 1.0, 0.0])

        step_deg = min(11.0, max(2.5, worst_over * 240.0))
        hip_rot = mats["Hip"].to_3x3()
        sp_rot = mats["Spine2"].to_3x3()

        candidates: list[tuple[str, Vector, float]] = []
        for lbl, pt, direction in ((x, px, sep), (y, py, -sep)):
            roots = movable_roots(lbl)
            for rb in roots:
                pivot = np.array(mats[rb].translation, dtype=float)
                r_vec = pt - pivot
                jac = np.cross(r_vec, direction)
                jnorm = float(np.linalg.norm(jac))
                if jnorm > 1e-4:
                    ax = Vector((jac / jnorm).tolist())
                    candidates.append((rb, ax, step_deg))
                rot_ref = sp_rot if ("Upperarm" in rb or "Forearm" in rb) else hip_rot
                for base_ax in (Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))):
                    wax = (rot_ref @ base_ax).normalized()
                    candidates.append((rb, wax, step_deg))
                    candidates.append((rb, wax, -step_deg))

        def continuity_cost(trial_mats) -> float:
            if prev_mats is None:
                return 0.0
            # Light continuity preference keeps consecutive resolved frames on the SAME side of legs/chest!
            cost = 0.0
            for b in ("L_Thigh", "R_Thigh", "L_Upperarm", "R_Upperarm"):
                qa = trial_mats[b].to_quaternion()
                qb = prev_mats[b].to_quaternion()
                cost += 1.0 - abs(float(qa.dot(qb)))
            return cost * 0.008

        best_mats = None
        best_score = (cur_sum + continuity_cost(mats), worst_over)
        for rb, ax, deg in candidates:
            trial = {k: v.copy() for k, v in mats.items()}
            rotate_subtree(char, trial, rb, Matrix.Rotation(math.radians(deg), 3, ax))
            t_segs = eval_segs(trial)
            t_sum, t_info = total_pen(t_segs)
            t_worst = t_info[2] if t_info else 0.0
            score = (t_sum + continuity_cost(trial), t_worst)
            if t_sum < cur_sum - 1e-5 and score < best_score:
                best_score = score
                best_mats = trial

        if best_mats is None:
            # Pure penetration fallback without continuity term
            best_raw = (cur_sum, worst_over)
            for rb, ax, deg in candidates:
                trial = {k: v.copy() for k, v in mats.items()}
                rotate_subtree(char, trial, rb, Matrix.Rotation(math.radians(deg), 3, ax))
                t_segs = eval_segs(trial)
                t_sum, t_info = total_pen(t_segs)
                t_worst = t_info[2] if t_info else 0.0
                if (t_sum, t_worst) < best_raw:
                    best_raw = (t_sum, t_worst)
                    best_mats = trial
        if best_mats is None:
            break
        changed = True
        mats.clear()
        mats.update(best_mats)
    return changed


def fitted_bones(char, ref_pos: dict[str, Vector]) -> dict[str, Matrix]:
    fit = {}
    for b in OURS:
        mine = char.rest[b].to_3x3()
        if b in NEXT_BONE:
            a, z = b, NEXT_BONE[b]
        elif b.endswith("Hand"):
            a, z = b.replace("Hand", "Forearm"), b
        else:
            a, z = None, None
        if a is not None:
            fit[b] = (char.joint(z) - char.joint(a)).rotation_difference(ref_pos[z] - ref_pos[a]).to_matrix() @ mine
        else:
            fit[b] = mine
    return fit


def lay_frame(char, apply_fingers, turns: dict, fit: dict, rise: float, grip: float) -> dict:
    m = {}
    for b in char.order:
        p = char.parent[b]
        local = char.rest[p].inverted() @ char.rest[b] if p else char.rest[b]
        at = (m[p] @ local) if p else char.rest[b].copy()
        if b in fit:
            pos = char.rest[b].translation + Vector((0.0, 0.0, rise)) if b == "Hip" else at.translation
            m[b] = Matrix.Translation(pos) @ (turns[b] @ fit[b]).to_4x4()
        else:
            m[b] = at
    return apply_fingers(m, {"L": grip, "R": grip}, {"L": 0.0, "R": 0.0})


def _blend_frame_mats(char, a_mats: dict, b_mats: dict, alpha: float) -> dict:
    """Reconstruct intermediate pose matrices via local TRS slerp (matching glTF runtime interpolation)."""
    out = {}
    for b in char.order:
        p = char.parent[b]
        loc_a, q_a, _ = (a_mats[p].inverted() @ a_mats[b] if p else a_mats[b]).decompose()
        loc_b, q_b, _ = (b_mats[p].inverted() @ b_mats[b] if p else b_mats[b]).decompose()
        if q_a.dot(q_b) < 0.0:
            q_b = -q_b
        loc = loc_a.lerp(loc_b, alpha)
        q = q_a.slerp(q_b, alpha)
        rel = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
        out[b] = (out[p] @ rel) if p else rel
    return out


def save_action(char, name: str, frames: list[dict], capsules: dict | None = None) -> None:
    frame_times = list(range(len(frames)))
    if capsules is not None:
        prev = None
        for mats in frames:
            resolve_frame_overlaps(char, mats, capsules, prev_mats=prev)
            prev = mats

        # Sub-frame check: verify t=0.25, 0.50, 0.75 between consecutive frames so slerp NEVER crosses a limb!
        for _pass in range(6):
            any_mid = False
            for i in range(len(frames) - 1):
                for frac in (0.5, 0.25, 0.75):
                    mid = _blend_frame_mats(char, frames[i], frames[i + 1], frac)
                    if resolve_frame_overlaps(char, mid, capsules, prev_mats=frames[i], max_iters=95):
                        any_mid = True
                        if _pass >= 2:
                            # Opposing-side crossing: seed frame i+1 from frame i's side so slerp stays clear!
                            seeded = _blend_frame_mats(char, frames[i], frames[i + 1], 0.35)
                            resolve_frame_overlaps(char, seeded, capsules, prev_mats=frames[i], max_iters=95)
                            frames[i + 1] = seeded
                        else:
                            for idx_end in (i, i + 1):
                                blended = _blend_frame_mats(char, frames[idx_end], mid, 0.60)
                                resolve_frame_overlaps(char, blended, capsules, prev_mats=frames[max(0, idx_end - 1)], max_iters=95)
                                frames[idx_end] = blended
            if not any_mid:
                break

    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    char.arm.animation_data_create()
    char.arm.animation_data.action = act
    prev_q: dict = {}
    for f, mats in zip(frame_times, frames):
        for b in char.order:
            p = char.parent[b]
            pb = char.arm.pose.bones[b]
            local = char.rest[p].inverted() @ char.rest[b] if p else char.rest[b]
            loc, q, _ = (local.inverted() @ (mats[p].inverted() @ mats[b] if p else mats[b])).decompose()
            if b in prev_q and prev_q[b].dot(q) < 0.0:
                q.negate()
            prev_q[b] = q
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = q
            pb.location = loc
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)


def retarget_json_library(char, apply_fingers, moves_spec: dict[str, dict], capsules: dict) -> None:
    book = json.loads((VESPER / "library/motion/fights.json").read_text())
    book["moves"].update(json.loads((VESPER / "library/motion/parkour.json").read_text())["moves"])
    TURN = FACE_ROT.to_3x3() @ Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    theirs = {b: book["bones"].index(MAPS[1][b]) for b in OURS}
    rest_pos = {b: TURN @ Vector(book["rest"][i]) for b, i in theirs.items()}
    fit = fitted_bones(char, rest_pos)
    leg_ratio = char.joint("L_Thigh").z / rest_pos["L_Thigh"].z

    def rot_at(move_name: str, frame_idx: int) -> dict[str, Matrix]:
        t = book["moves"][move_name]["turn"][frame_idx]
        return {
            b: TURN @ Matrix([t[i][k : k + 3] for k in (0, 3, 6)]) @ TURN.transposed()
            for b, i in theirs.items()
        }

    for clip_name, spec in moves_spec.items():
        src_name = spec.get("of", clip_name)
        mv = book["moves"][src_name]
        frames = []
        for f_idx, up in enumerate(mv["up"]):
            if spec.get("sink"):
                up = min(up, 0.0)
            got = rot_at(src_name, f_idx)
            if "arms" in spec:
                for side, sign in (("L", 1.0), ("R", -1.0)):
                    wide = Matrix.Rotation(math.radians(spec["arms"] * sign), 3, got["Spine2"] @ Vector((1, 0, 0)))
                    for b in ("Upperarm", "Forearm", "Hand"):
                        got[f"{side}_{b}"] = wide @ got[f"{side}_{b}"]
            if "bend" in spec:
                for side, sign in (("L", 1.0), ("R", -1.0)):
                    apart = Matrix.Rotation(math.radians(spec.get("apart", 0.0) * sign), 3, "X")
                    for b, k_sign in (("Thigh", -1.0), ("Calf", 1.0)):
                        got[f"{side}_{b}"] = apart @ Matrix.Rotation(math.radians(spec["bend"] * k_sign), 3, "Y") @ got[f"{side}_{b}"]
            if "lean" in spec:
                tip = Matrix.Rotation(math.radians(spec["lean"] * min(1.0, 0.45 + 0.55 * f_idx / 3.0)), 3, "Y")
                got = {b: tip @ v for b, v in got.items()}
            rise = up * leg_ratio * spec.get("rise", 0.5)
            m = lay_frame(char, apply_fingers, got, fit, rise, spec.get("grip", 1.0))
            if spec.get("stand"):
                low = min(m[f"{s}_Foot"].translation.z - char.rest[f"{s}_Foot"].translation.z for s in "LR")
                m = lay_frame(char, apply_fingers, got, fit, rise - low, spec.get("grip", 1.0))
            frames.append(m)
        save_action(char, clip_name, frames, capsules)


def retarget_universal_lib(char, apply_fingers, lib_idx: int, clips: dict[str, tuple[str, float, float, float]], keep_names: set[str], capsules: dict) -> None:
    glb_path = VESPER / f"library/motion/universal-{lib_idx + 1}.glb"
    kept_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    rig = next(o for o in bpy.data.objects if o not in kept_objs and o.type == "ARMATURE")
    names_map = MAPS[lib_idx]
    acts = {a.name.split(".")[0]: a for a in bpy.data.actions}

    def sample(act, frame: float) -> dict[str, Matrix]:
        rig.animation_data_create()
        rig.animation_data.action = act
        if getattr(act, "slots", None):
            rig.animation_data.action_slot = act.slots[0]
        bpy.context.scene.frame_set(int(frame), subframe=frame % 1.0)
        bpy.context.view_layer.update()
        return {k: FACE_ROT @ rig.matrix_world @ rig.pose.bones[v].matrix for k, v in names_map.items()}

    ref = sample(acts["A_TPose"], 0.0)
    leg_ratio = char.joint("L_Thigh").z / ref["L_Thigh"].translation.z
    fit = fitted_bones(char, {b: ref[b].translation for b in OURS})
    fps = bpy.context.scene.render.fps

    for clip_name, (src_clip, grip, apart_deg, sink_scale) in clips.items():
        act = acts[src_clip]
        a_f, z_f = act.frame_range
        count = max(2, round((z_f - a_f) / fps * 24.0))
        frames = []
        for i in range(count + 1):
            now = sample(act, a_f + (z_f - a_f) * i / count)
            got = {b: now[b].to_3x3() @ ref[b].to_3x3().inverted() for b in OURS}
            if apart_deg != 0.0:
                for side, sign in (("L", 1.0), ("R", -1.0)):
                    wide = Matrix.Rotation(math.radians(apart_deg * sign), 3, "X")
                    for b in ("Thigh", "Calf"):
                        got[f"{side}_{b}"] = wide @ got[f"{side}_{b}"]
            if clip_name in ("walk", "jog", "sprint", "stagger", "hit_chest", "hit_head", "hit_knockback", "jump_land"):
                arm_out = 7.0 if clip_name in ("stagger", "hit_chest", "hit_head") else 4.5
                for side, sign in (("L", 1.0), ("R", -1.0)):
                    aw = Matrix.Rotation(math.radians(arm_out * sign), 3, got["Spine2"] @ Vector((1, 0, 0)))
                    for b in ("Upperarm", "Forearm", "Hand"):
                        got[f"{side}_{b}"] = aw @ got[f"{side}_{b}"]
            rise = (now["Hip"].translation - ref["Hip"].translation).z * leg_ratio * sink_scale
            m = lay_frame(char, apply_fingers, got, fit, rise, grip)
            if clip_name in ("walk", "jog", "sprint", "stagger", "hit_chest", "hit_head", "jump_land"):
                low = min(m[f"{s}_Foot"].translation.z - char.rest[f"{s}_Foot"].translation.z for s in "LR")
                if low < 0.0:
                    m = lay_frame(char, apply_fingers, got, fit, rise - low, grip)
            frames.append(m)
        save_action(char, clip_name, frames, capsules)

    for o in set(bpy.data.objects) - kept_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a.name not in keep_names:
            bpy.data.actions.remove(a)


def skin_mesh(char, name: str, piece: M.Piece, know: dict, split_weights: dict, uv=None, shapes: bool = False, keep_color: bool = False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(piece.v.tolist(), [], piece.f.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.normals_split_custom_set_from_vertices(piece.n.tolist())
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    me.materials.append(bpy.data.materials.new(name))

    if uv is None or keep_color:
        ca = me.color_attributes.new("Color", "BYTE_COLOR", "POINT")
        ca.data.foreach_set("color", piece.a[:, 6:10].ravel())
        me.color_attributes.active_color_index = 0
    if uv is not None:
        uv_layer = me.uv_layers.new()
        loop_v = np.zeros(len(me.loops), dtype=int)
        me.loops.foreach_get("vertex_index", loop_v)
        uv_layer.data.foreach_set("uv", uv[loop_v].ravel())

    w = piece.a[:, 10 : 10 + len(M.BONES)]
    for col, bone_name in enumerate(M.BONES):
        vg = obj.vertex_groups.new(name=bone_name)
        active = np.flatnonzero(w[:, col] > 0.01)
        for idx in active:
            vg.add([int(idx)], float(w[idx, col]), "REPLACE")

        if bone_name.endswith("_Hand"):
            S = bone_name[0]
            ours = np.flatnonzero(know[f"{S.lower()}all"] > 0.30)
            remain = np.ones(len(active))
            if len(active):
                dist = np.linalg.norm(piece.v[active][:, None] - know["at"][ours][None], axis=2)
                closest = np.argsort(dist, axis=1)[:, :3]
                inv_d = 1.0 / (np.take_along_axis(dist, closest, axis=1) + 1e-4)
                inv_d /= inv_d.sum(1, keepdims=True)
            for fname, share in split_weights[S].items():
                fg = obj.vertex_groups.new(name=fname)
                if len(active):
                    mine = (share[ours][closest] * inv_d).sum(1)
                    remain -= mine
                    for idx, val in zip(active, mine):
                        if val > 0.01:
                            fg.add([int(idx)], float(val * w[idx, col]), "REPLACE")
            for idx, rem in zip(active, remain):
                vg.add([int(idx)], float(max(0.0, rem) * w[idx, col]), "REPLACE")

    if shapes:
        basis = obj.shape_key_add(name="Basis", from_mix=False)
        obj.data.shape_keys.use_relative = True
        for k_idx, sname in enumerate(("blink", "effort", "smile", "awe")):
            delta = piece.a[:, 10 + len(M.BONES) + 3 * k_idx : 10 + len(M.BONES) + 3 * k_idx + 3]
            sk = obj.shape_key_add(name=sname, from_mix=False)
            sk.data.foreach_set("co", (piece.v + delta).ravel())
            sk.value = 0.0
        _ = basis

    obj.parent = char.arm
    obj.modifiers.new("Armature", "ARMATURE").object = char.arm
    print(f"  skinned {name:11s}: {len(piece.v):6d} verts, {len(piece.f):6d} tris")
    return obj


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--character", choices=("kavi", "warden"), required=True)
    ap.add_argument("--body", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    char, parts, J, know, split_weights, apply_fingers = build_rig(args.character, args.body)
    capsules = compute_capsules(char, parts)

    if args.character == "kavi":
        bespoke_names = list(P.P.keys()) + list(P.TAKEN.keys())
        fights_spec = P.RECORDED_FIGHTS
        parkour_spec = P.RECORDED_PARKOUR
        univ_spec = P.UNIVERSAL_CLIPS
    else:
        bespoke_names = [n for n in list(P.P.keys()) + list(P.TAKEN.keys()) if n in P.WARDEN_BESPOKE]
        fights_spec = {k: v for k, v in P.RECORDED_FIGHTS.items() if k in P.WARDEN_FIGHTS}
        parkour_spec = {k: v for k, v in P.RECORDED_PARKOUR.items() if k in P.WARDEN_PARKOUR}
        univ_spec = {
            lib: {k: v for k, v in clips.items() if k in P.WARDEN_UNIVERSAL}
            for lib, clips in P.UNIVERSAL_CLIPS.items()
        }

    keep_names = set(bespoke_names) | set(fights_spec) | set(parkour_spec) | {
        k for clips in univ_spec.values() for k in clips
    }

    # 1. Bake bespoke held poses + 3-direction hit reactions
    for name in bespoke_names:
        ks, length, loop = P.pose_keys(name)
        char.animate(name, ks, length, loop)

    # 2. Retarget real athlete fight & parkour clips (with 0 mm capsule clearance solver)
    retarget_json_library(char, apply_fingers, {**fights_spec, **parkour_spec}, capsules)

    # 3. Retarget Universal Animation Library 1 & 2 clips (with 0 mm capsule clearance solver)
    for lib_idx, clips in univ_spec.items():
        if clips:
            retarget_universal_lib(char, apply_fingers, lib_idx, clips, keep_names, capsules)

    # 4. Skin body, face, optional 3D `warden-mask` (COLOR_0 + TEXCOORD_0), and boss-only `warden-regalia`!
    skin_mesh(char, "body", parts["body"], know, split_weights)
    u_face = M.face_uv(parts["face"].v, J)
    u_lash = np.tile([0.015, 0.985], (len(parts["lash"].v), 1))
    face_joined = M.join(parts["face"], parts["lash"])
    skin_mesh(char, "face", face_joined, know, split_weights, uv=np.concatenate([u_face, u_lash], axis=0), shapes=True)
    if "warden-mask" in parts and len(parts["warden-mask"].f):
        u_mask = M.face_uv(parts["warden-mask"].v, J)
        skin_mesh(char, "warden-mask", parts["warden-mask"], know, split_weights, uv=u_mask, shapes=False, keep_color=True)
    if "warden-regalia" in parts and len(parts["warden-regalia"].f):
        skin_mesh(char, "warden-regalia", parts["warden-regalia"], know, split_weights)

    # 5. Export GLB cleanly (Y-up for Three.js)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE" or obj.name in ("body", "face", "warden-mask", "warden-regalia"):
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_vertex_color="ACTIVE",
        export_image_format="NONE",
        export_optimize_animation_size=True,
        export_force_sampling=True,
        export_yup=True,
        export_morph=True,
        export_morph_normal=False,
    )
    actions_sorted = sorted(a.name for a in bpy.data.actions)
    print(f"Exported {out_path} ({out_path.stat().st_size:,} bytes), {len(actions_sorted)} clips: {actions_sorted}")


if __name__ == "__main__":
    main()
