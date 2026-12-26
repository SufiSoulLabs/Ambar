"""Build Kavi's CC0 MakeHuman base body at 7.4-head heroic athletic proportions.

Usage:
    /home/antigravity/work-ambar/py/bin/python build_body.py \\
        /home/antigravity/work-ambar/anny/anny/data/mpfb2 \\
        /home/antigravity/work-ambar/anny/anny/data/faceunits01/targets/faceunits \\
        /home/antigravity/work-ambar/hero_build/kavi_body.npz

Conventions:
    Faces +X, left +Y, up +Z, feet grounded strictly at z = 0.0.
    Total standing height is calibrated to 1.18 units (~1.83 m at 1.55 Three.js scale,
    or 1.75 m at 1.48 scale) with:
      - Head height ratio: ~7.4 heads tall (both crown-to-chin and 2*(eye-to-chin))
      - Shoulder breadth:  ~2.4 head-heights across outer deltoids
      - Hip joint height:  ~53.5% of total height, narrow athletic waist & hips
      - Hand length:       ~10.5% of total height
"""
from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

import numpy as np


def both(group_and_name: str, weight: float) -> dict[str, float]:
    group, name = group_and_name.split("/", 1)
    return {f"{group}/l-{name}": weight, f"{group}/r-{name}": weight}


# Original adult South-Asian / Indian athletic male build (distinct from Vesper)
MACRO = {
    "universal-male-young-maxmuscle-averageweight": 0.60,
    "asian-male-young": 0.44,
    "african-male-young": 0.24,
    "caucasian-male-young": 0.32,
    "proportions/male-young-maxmuscle-averageweight-idealproportions": 0.90,
}

# Adult noble face (calm open eyes, level brows, sculptural jaw/cheekbones, zero baby cheeks or scowl)
FACE = {
    **both("eyes/eye-scale-incr", 0.52),
    **both("eyes/eye-height1-incr", 0.22),
    **both("eyes/eye-height2-incr", 0.48),
    **both("eyes/eye-height3-incr", 0.28),
    **both("eyes/eye-bag-decr", 1.00),
    **both("eyes/eye-bag-in", 0.50),
    **both("eyes/eye-eyefold-up", 0.55),
    **both("eyes/eye-trans-out", 0.08),
    "head/head-oval": 0.18,
    "head/head-square": 0.44,
    "head/head-rectangular": 0.14,
    "head/head-fat-decr": 0.68,
    "neck/neck-double-decr": 0.90,
    "chin/chin-prominent-incr": 0.52,
    "chin/chin-bones-incr": 0.74,
    "chin/chin-width-incr": 0.42,
    "chin/chin-height-incr": 0.08,
    "chin/chin-jaw-drop-decr": 0.28,
    **both("cheek/cheek-bones-incr", 0.68),
    **both("cheek/cheek-volume-decr", 0.42),
    **both("cheek/cheek-inner-decr", 0.30),
    "nose/nose-scale-horiz-decr": 0.08,
    "nose/nose-scale-vert-decr": 0.04,
    "nose/nose-volume-decr": 0.10,
    "eyebrows/eyebrows-trans-up": 0.22,
    "mouth/mouth-angles-up": 0.16,
    "mouth/mouth-lowerlip-volume-incr": 0.14,
}

# Athletic V-taper: wide shoulders (~2.4 head-heights), narrow hips, martial forearms & legs
ATHLETIC = {
    "torso/torso-vshape-incr": 0.68,
    "torso/torso-muscle-dorsi-incr": 0.52,
    "torso/measure-shoulder-dist-incr": 0.40,
    "torso/torso-muscle-pectoral-incr": 0.20,
    "breast/nipple-size-decr": 1.00,
    "breast/nipple-point-decr": 1.00,
    "hip/hip-scale-horiz-decr": 0.56,
    "buttocks/buttocks-volume-decr": 0.42,
    "neck/measure-neck-circ-incr": 0.28,
    "stomach/stomach-tone-incr": 0.55,
    **both("arms/upperarm-shoulder-muscle-incr", 0.48),
    **both("arms/upperarm-muscle-incr", 0.44),
    **both("arms/lowerarm-muscle-incr", 0.40),
    **both("legs/upperleg-fat-decr", 0.45),
    **both("legs/lowerleg-muscle-incr", 0.30),
}

# Facial expression morph targets (effort is a focused set jaw, never an angry villain scowl)
EXPRESSION_UNITS = {
    "blink": ["eyeBlinkLeft", "eyeBlinkRight"],
    "effort": [
        "browDownLeft",
        "browDownRight",
        "eyeSquintLeft",
        "eyeSquintRight",
        "mouthStretchLeft",
        "mouthStretchRight",
        "mouthPressLeft",
        "mouthPressRight",
    ],
    "smile": [
        "mouthSmileLeft",
        "mouthSmileRight",
        "cheekSquintLeft",
        "cheekSquintRight",
        "browInnerUp",
    ],
    "awe": ["eyeWideLeft", "eyeWideRight", "browInnerUp", "jawOpen"],
}


def load_target(path: Path) -> tuple[np.ndarray, np.ndarray]:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt") as fh:
        rows = [line.split() for line in fh if line.strip() and not line.startswith("#")]
    if not rows:
        print(f"WARN empty target: {path.name}")
        return np.zeros(0, dtype=int), np.zeros((0, 3), dtype=float)
    arr = np.array(rows, dtype=float)
    return arr[:, 0].astype(int), arr[:, 1:4]


def find_chin_z(body_v: np.ndarray, joints: dict[str, np.ndarray]) -> float:
    """Locate the true anatomical bottom of the chin (excluding throat/neck)."""
    eye_z = float(joints["l-eye"][2])
    eye_x = float(joints["l-eye"][0])
    # Chin protrudes forward near eye_x along the midline, strictly above neck joint
    chin_pts = body_v[
        (body_v[:, 0] > eye_x + 0.005)
        & (np.abs(body_v[:, 1]) < 0.018)
        & (body_v[:, 2] > joints["neck"][2])
        & (body_v[:, 2] < eye_z - 0.04)
    ]
    return float(chin_pts[:, 2].min())


def load_base_and_targets(data_dir: Path, units_dir: Path):
    verts, faces = [], []
    with open(data_dir / "3dobjs/base.obj") as fh:
        for line in fh:
            parts = line.split()
            if parts[:1] == ["v"]:
                verts.append([float(x) for x in parts[1:4]])
            elif parts[:1] == ["f"]:
                faces.append([int(q.split("/")[0]) - 1 for q in parts[1:]])
    V = np.array(verts, dtype=float)

    morphs = {f"macrodetails/{k}": v for k, v in MACRO.items()}
    morphs.update(FACE)
    morphs.update(ATHLETIC)

    for name, weight in morphs.items():
        path = data_dir / "targets" / f"{name}.target.gz"
        if not path.exists():
            print(f"WARN missing target: {name}")
            continue
        idx, delta = load_target(path)
        V[idx] += delta * weight

    shapes = {}
    for key, names in EXPRESSION_UNITS.items():
        disp = np.zeros_like(V)
        for unit_name in names:
            path = units_dir / f"{unit_name}.target"
            idx, delta = load_target(path)
            scale = 0.30 if unit_name == "jawOpen" else 0.28 if unit_name.startswith("browDown") else 0.85
            disp[idx] += delta * scale
        shapes[key] = disp

    # Convert MakeHuman (X right, Y up, Z front, decimeters) -> AMBAR (+X front, +Y left, +Z up, meters)
    def to_ambar(arr: np.ndarray) -> np.ndarray:
        return arr[:, [2, 0, 1]] * 0.1

    groups = json.load(open(data_dir / "mesh_metadata/basemesh_vertex_groups.json"))

    def group_ids(name: str) -> np.ndarray:
        return np.concatenate([np.arange(a, b + 1) for a, b in groups[name]])

    V = to_ambar(V)
    joints = {name[6:]: V[group_ids(name)].mean(0) for name in groups if name.startswith("joint-")}
    weights_raw = json.load(open(data_dir / "rigs/standard/weights.game_engine.json"))["weights"]
    shapes_ambar = {k: to_ambar(d) for k, d in shapes.items()}
    return V, faces, joints, weights_raw, shapes_ambar, group_ids


def calibrate_proportions(V: np.ndarray, joints: dict[str, np.ndarray], shapes: dict[str, np.ndarray], body_ids: np.ndarray, target_height: float = 1.18, target_heads: float = 7.40):
    """Apply athletic leg proportioning and exact 7.4-head skull calibration."""
    hip_z = float(joints["l-upper-leg"][2])
    leg_stretch = 1.005

    def stretch_legs(pts: np.ndarray) -> np.ndarray:
        p = np.array(pts, dtype=float)
        z = p[..., 2]
        p[..., 2] = np.where(z < hip_z, hip_z + (z - hip_z) * leg_stretch, z)
        return p

    V = stretch_legs(V)
    joints = {n: stretch_legs(p) for n, p in joints.items()}

    # Ground and measure raw head height
    floor_z = float(V[body_ids, 2].min())
    V[:, 2] -= floor_z
    for n in joints:
        joints[n][2] -= floor_z

    neck = joints["neck"].copy()
    body_v = V[body_ids]
    top_z = float(body_v[:, 2].max())
    chin_z = find_chin_z(body_v, joints)
    raw_height = top_z
    raw_head_h = top_z - chin_z
    desired_head_h = raw_height / target_heads
    head_scale = float(np.clip(desired_head_h / raw_head_h, 0.85, 1.06))

    def scale_head_smooth(pts: np.ndarray) -> np.ndarray:
        p = np.array(pts, dtype=float)
        z = p[..., 2]
        t = np.clip((z - neck[2] - 0.015) / 0.040, 0.0, 1.0)[..., None]
        t = t * t * (3.0 - 2.0 * t)
        return p + (p - neck) * t * (head_scale - 1.0)

    V = scale_head_smooth(V)
    joints = {n: scale_head_smooth(p) for n, p in joints.items()}

    # Final uniform normalization so standing height = target_height with feet at z = 0.0
    z_min = float(V[body_ids, 2].min())
    z_max = float(V[body_ids, 2].max())
    norm_scale = target_height / (z_max - z_min)
    V[:, 2] -= z_min
    V *= norm_scale
    for n in joints:
        joints[n][2] -= z_min
        joints[n] *= norm_scale

    shapes_out = {n: d * (norm_scale * head_scale) for n, d in shapes.items()}
    return V, joints, shapes_out, head_scale


def print_anthropometrics(V: np.ndarray, W: np.ndarray, bone_names: list[str], joints: dict[str, np.ndarray], body_ids: np.ndarray) -> None:
    bv = V[body_ids]
    bw = W[body_ids]
    H = float(bv[:, 2].max() - bv[:, 2].min())
    eye_z = float(joints["l-eye"][2])
    top_z = float(bv[:, 2].max())
    chin_z = find_chin_z(bv, joints)
    head_crown_chin = top_z - chin_z
    head_eye_chin = 2.0 * (eye_z - chin_z)

    # Outer deltoid shoulder breadth right at shoulder joint height (above upperarm slope)
    sh_z = float(joints["l-shoulder"][2])
    sh_pts = bv[(bv[:, 2] >= sh_z + 0.005) & (bv[:, 2] <= sh_z + 0.032)]
    sh_w = float(np.ptp(sh_pts[:, 1]))
    hip_z = float(joints["l-upper-leg"][2])
    hip_pts = bv[(np.abs(bv[:, 2] - hip_z) < 0.025) & (np.abs(bv[:, 1]) < 0.16)]
    hip_w = float(np.ptp(hip_pts[:, 1]))

    hand_cols = [
        i
        for i, b in enumerate(bone_names)
        if b.endswith("_l") and b.split("_")[0] in ("hand", "thumb", "index", "middle", "ring", "pinky")
    ]
    hand_pts = bv[bw[:, hand_cols].sum(1) > 0.5]
    hand_len = float(np.linalg.norm(hand_pts - joints["l-hand"], axis=1).max())

    print("=== KAVI ANTHROPOMETRIC VERIFICATION ===")
    print(f"  Standing height      : {H:.4f} (z: {bv[:,2].min():.4f} .. {top_z:.4f})")
    print(f"  Chin z / Eye z       : {chin_z:.4f} / {eye_z:.4f}")
    print(f"  Head crown-to-chin   : {head_crown_chin:.4f} -> {H / head_crown_chin:.2f} heads (target 7.40)")
    print(f"  Head 2*(eye-to-chin) : {head_eye_chin:.4f} -> {H / head_eye_chin:.2f} heads")
    print(f"  Deltoid breadth      : {sh_w:.4f} ({sh_w / head_crown_chin:.2f} head-heights, target ~2.4)")
    print(f"  Hip outer breadth    : {hip_w:.4f} (shoulder/hip ratio {sh_w / hip_w:.2f})")
    print(f"  Hip joint share      : {hip_z / H * 100:.1f}% of height")
    print(f"  Hand length          : {hand_len:.4f} ({hand_len / H * 100:.2f}% of height, target ~10.5%)")
    for name in ("l-shoulder", "l-elbow", "l-hand", "l-upper-leg", "l-knee", "l-ankle", "neck", "head", "head-2", "l-eye", "mouth"):
        print(f"  joint {name:12s}: {joints[name].round(4)}")


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("Usage: build_body.py MPFB2_DIR FACEUNITS_DIR OUT.npz")
    mpfb2_dir, units_dir, out_path = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    out_path.parent.mkdir(parents=True, exist_ok=True)

    V, F, joints, weights_raw, shapes, group_ids = load_base_and_targets(mpfb2_dir, units_dir)
    body_ids = group_ids("body")
    V, joints, shapes, head_scale = calibrate_proportions(V, joints, shapes, body_ids, target_height=1.18, target_heads=7.40)
    print(f"Head calibration scale applied above neck: {head_scale:.4f}")

    bone_names = sorted(weights_raw)
    W = np.zeros((len(V), len(bone_names)), dtype=np.float32)
    for col, name in enumerate(bone_names):
        for vi, weight in weights_raw[name]:
            W[int(vi), col] = weight

    # Fine-tune hand length to ~10.5% of standing height (avoiding oversized hands)
    H = float(V[body_ids, 2].max() - V[body_ids, 2].min())
    for side in ("l", "r"):
        cols = [
            i
            for i, b in enumerate(bone_names)
            if b.endswith(f"_{side}") and b.split("_")[0] in ("hand", "thumb", "index", "middle", "ring", "pinky")
        ]
        mask = W[:, cols].sum(1)
        wrist = joints[f"{side}-hand"]
        hand_pts = V[body_ids][W[body_ids][:, cols].sum(1) > 0.5]
        cur_len = float(np.linalg.norm(hand_pts - wrist, axis=1).max())
        target_len = H * 0.105
        hand_grow = (target_len / cur_len) - 1.0
        V = V + (V - wrist) * (hand_grow * mask[:, None])
        for jname, jpos in joints.items():
            if jname.startswith(f"{side}-finger-"):
                joints[jname] = wrist + (jpos - wrist) * (1.0 + hand_grow)

    print_anthropometrics(V, W, bone_names, joints, body_ids)

    keep = {
        "body": body_ids,
        "eyeL": group_ids("helper-l-eye"),
        "eyeR": group_ids("helper-r-eye"),
        "lash": np.concatenate([group_ids(f"helper-{s}-eyelashes-{k}") for s in "lr" for k in (1, 2)]),
        "teeth": group_ids("helper-upper-teeth"),
    }
    out = {}
    for key, idx in keep.items():
        remap = -np.ones(len(V), dtype=int)
        remap[idx] = np.arange(len(idx))
        quads = [[remap[a] for a in face] for face in F if all(remap[a] >= 0 for a in face)]
        tris = [
            t
            for q in quads
            for t in ([q[:3]] if len(q) == 3 else [[q[0], q[1], q[2]], [q[0], q[2], q[3]]])
        ]
        out[f"{key}_v"] = V[idx]
        out[f"{key}_f"] = np.array(tris, dtype=np.int32)
        out[f"{key}_w"] = W[idx]
        for sname, disp in shapes.items():
            out[f"{key}_{sname}"] = disp[idx].astype(np.float32)

    np.savez_compressed(
        out_path,
        bones=bone_names,
        joints=list(joints.keys()),
        joint_at=np.array(list(joints.values()), dtype=float),
        **out,
    )
    print(f"Saved {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
