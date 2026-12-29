"""Build calibrated adult MakeHuman CC0 base bodies for AMBAR's Kavi and Storm-Warden.

Usage:
    python build_body.py <mpfb2_dir> <faceunits_dir> <out.npz> [--variant kavi|warden]

Variants:
  - `kavi` (Option C — Monsoon Ascetic):
      26yo lean athletic Rajasthani fighter, standing height 1.1800, ~7.4 heads tall,
      hand length ~10.5%, chiseled adult jawline.
  - `warden` (Option A — Bell-Foundry Marshal):
      48yo heavier, broader-shouldered, thicker-chested veteran marshal
      (~1.05x height = 1.2400, ~1.22x torso/shoulder breadth, aged square jaw,
      deeper brow — ZERO twin face or body with Kavi!).
"""
from __future__ import annotations

import argparse
import gzip
import json
from pathlib import Path

import numpy as np


def both(path: str, weight: float) -> dict[str, float]:
    folder, leaf = path.rsplit("/", 1)
    return {f"{folder}/l-{leaf}": weight, f"{folder}/r-{leaf}": weight}


# ---- KAVI (Option C: 26yo lean athletic Rajasthani monsoon ascetic)
KAVI_MACRO = {
    "universal-male-young-maxmuscle-averageweight": 0.62,
    "asian-male-young": 0.44,
    "african-male-young": 0.24,
    "caucasian-male-young": 0.32,
    "proportions/male-young-maxmuscle-averageweight-idealproportions": 0.90,
}
KAVI_FACE = {
    **both("eyes/eye-scale-incr", 0.50),
    **both("eyes/eye-height1-incr", 0.18),
    **both("eyes/eye-height2-incr", 0.42),
    **both("eyes/eye-height3-incr", 0.24),
    **both("eyes/eye-bag-decr", 0.90),
    **both("eyes/eye-bag-in", 0.45),
    **both("eyes/eye-eyefold-up", 0.50),
    **both("eyes/eye-trans-out", 0.08),
    "head/head-oval": 0.16,
    "head/head-square": 0.48,
    "head/head-rectangular": 0.14,
    "head/head-fat-decr": 0.72,
    "neck/neck-double-decr": 0.92,
    "chin/chin-prominent-incr": 0.56,
    "chin/chin-bones-incr": 0.78,
    "chin/chin-width-incr": 0.44,
    "chin/chin-height-incr": 0.10,
    "chin/chin-jaw-drop-decr": 0.30,
    **both("cheek/cheek-bones-incr", 0.70),
    **both("cheek/cheek-volume-decr", 0.44),
    **both("cheek/cheek-inner-decr", 0.30),
    "nose/nose-scale-horiz-decr": 0.08,
    "nose/nose-scale-vert-decr": 0.04,
    "nose/nose-volume-decr": 0.08,
    "eyebrows/eyebrows-trans-up": 0.16,
    "mouth/mouth-angles-up": 0.08,
    "mouth/mouth-lowerlip-volume-incr": 0.12,
}
KAVI_BUILD = {
    "torso/measure-shoulder-dist-incr": 0.55,
    "torso/torso-vshape-incr": 0.55,
    "torso/measure-waist-circ-decr": 0.45,
    "torso/torso-muscle-pectoral-incr": 0.22,
    "torso/torso-muscle-dorsi-incr": 0.32,
    "hip/hip-scale-horiz-decr": 0.42,
    "buttocks/buttocks-volume-decr": 0.38,
    "neck/measure-neck-circ-incr": 0.25,
    "stomach/stomach-tone-incr": 0.45,
    "breast/nipple-size-decr": 1.0,
    "breast/nipple-point-decr": 1.0,
    **both("arms/upperarm-shoulder-muscle-incr", 0.45),
    **both("arms/upperarm-muscle-incr", 0.38),
    **both("arms/lowerarm-muscle-incr", 0.34),
    **both("legs/upperleg-muscle-incr", 0.32),
    **both("legs/upperleg-fat-decr", 0.38),
    **both("legs/lowerleg-muscle-incr", 0.28),
}

# ---- STORM-WARDEN / IRON-RINGER (Option A: 48yo heavy broad-shouldered Bell-Foundry Marshal)
WARDEN_MACRO = {
    "universal-male-old-maxmuscle-averageweight": 0.56,
    "universal-male-old-maxmuscle-maxweight": 0.44,
    "asian-male-old": 0.44,
    "african-male-old": 0.24,
    "caucasian-male-old": 0.32,
    "proportions/male-old-maxmuscle-averageweight-idealproportions": 0.42,
}
WARDEN_FACE = {
    **both("eyes/eye-scale-incr", 0.52),
    **both("eyes/eye-height1-incr", 0.42),
    **both("eyes/eye-height2-incr", 0.72),
    **both("eyes/eye-height3-incr", 0.48),
    **both("eyes/eye-eyefold-up", 0.65),
    **both("eyes/eye-bag-decr", 0.55),
    **both("eyes/eye-trans-out", 0.10),
    "head/head-age-incr": 0.55,
    "head/head-square": 0.78,
    "head/head-rectangular": 0.36,
    "head/head-scale-horiz-incr": 0.32,
    "head/head-scale-depth-incr": 0.18,
    "neck/measure-neck-circ-incr": 0.72,
    "neck/neck-double-decr": 0.35,
    "chin/chin-prominent-incr": 0.72,
    "chin/chin-bones-incr": 0.94,
    "chin/chin-width-incr": 0.80,
    "chin/chin-height-incr": 0.22,
    **both("cheek/cheek-bones-incr", 0.78),
    "nose/nose-volume-incr": 0.28,
    "nose/nose-scale-horiz-incr": 0.24,
    "eyebrows/eyebrows-trans-down": 0.12,
    "mouth/mouth-lowerlip-volume-incr": 0.10,
}
WARDEN_BUILD = {
    "torso/measure-shoulder-dist-incr": 1.00,
    "torso/torso-scale-horiz-incr": 0.92,
    "torso/torso-scale-depth-incr": 0.85,
    "torso/measure-bust-circ-incr": 0.85,
    "torso/measure-frontchest-dist-incr": 0.78,
    "torso/measure-waist-circ-incr": 0.52,
    "torso/measure-hips-circ-incr": 0.40,
    "torso/torso-muscle-pectoral-incr": 0.74,
    "torso/torso-muscle-dorsi-incr": 0.82,
    "breast/nipple-size-decr": 1.0,
    "breast/nipple-point-decr": 1.0,
    **both("arms/upperarm-shoulder-muscle-incr", 0.90),
    **both("arms/upperarm-muscle-incr", 0.85),
    **both("arms/lowerarm-muscle-incr", 0.75),
    **both("legs/upperleg-muscle-incr", 0.72),
    **both("legs/lowerleg-muscle-incr", 0.55),
}

# ARKit facial expression units in faceunits01 (zeroed by default in GLB!)
UNITS = {
    "blink": ["eyeBlinkLeft", "eyeBlinkRight"],
    "effort": [
        "browDownLeft", "browDownRight", "eyeSquintLeft", "eyeSquintRight",
        "noseSneerLeft", "noseSneerRight", "mouthStretchLeft", "mouthStretchRight",
        "mouthPressLeft", "mouthPressRight",
    ],
    "smile": ["mouthSmileLeft", "mouthSmileRight", "cheekSquintLeft", "cheekSquintRight", "browInnerUp"],
    "awe": ["eyeWideLeft", "eyeWideRight", "browInnerUp", "jawOpen"],
}


def load_target(path: Path) -> tuple[np.ndarray, np.ndarray]:
    if not path.exists():
        print(f"WARN missing target: {path}")
        return np.zeros(0, dtype=int), np.zeros((0, 3), dtype=float)
    raw = gzip.open(path, "rt") if path.suffix == ".gz" else open(path)
    rows = [line.split() for line in raw if line.strip() and not line.startswith("#")]
    if not rows:
        return np.zeros(0, dtype=int), np.zeros((0, 3), dtype=float)
    arr = np.array(rows, dtype=float)
    return arr[:, 0].astype(int), arr[:, 1:4]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mpfb2_dir")
    ap.add_argument("faceunits_dir")
    ap.add_argument("out_npz")
    ap.add_argument("--variant", choices=("kavi", "warden"), default="kavi")
    args = ap.parse_args()

    mpfb = Path(args.mpfb2_dir)
    units_dir = Path(args.faceunits_dir)
    out_path = Path(args.out_npz)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    is_warden = args.variant == "warden"
    macro_t = WARDEN_MACRO if is_warden else KAVI_MACRO
    face_t = WARDEN_FACE if is_warden else KAVI_FACE
    build_t = WARDEN_BUILD if is_warden else KAVI_BUILD
    target_height = 1.2400 if is_warden else 1.1800
    target_heads = 7.15 if is_warden else 7.40
    leg_elong = 1.03 if is_warden else 1.06

    V_list, F_list = [], []
    for line in open(mpfb / "3dobjs/base.obj"):
        p = line.split()
        if p[:1] == ["v"]:
            V_list.append([float(x) for x in p[1:4]])
        elif p[:1] == ["f"]:
            F_list.append([int(q.split("/")[0]) - 1 for q in p[1:]])
    V = np.array(V_list, dtype=float)

    for rel, w in {**{f"macrodetails/{k}": v for k, v in macro_t.items()}, **face_t, **build_t}.items():
        if not w:
            continue
        p = mpfb / "targets" / f"{rel}.target.gz"
        idx, delta = load_target(p)
        if len(idx):
            V[idx] += delta * w

    shapes = {}
    for sname, unames in UNITS.items():
        D = np.zeros_like(V)
        for un in unames:
            idx, delta = load_target(units_dir / f"{un}.target")
            wt = 0.35 if un == "jawOpen" else 0.35 if un.startswith("browDown") else 0.50 if un.startswith("noseSneer") else 1.0
            if len(idx):
                D[idx] += delta * wt
        shapes[sname] = D

    # Convert MakeHuman (+Z fwd, +X left, +Y up, decimetres) -> AMBAR (+X fwd, +Y left, +Z up, metres)
    turn = lambda a: a[:, [2, 0, 1]] * 0.1  # noqa: E731
    V = turn(V)
    shapes = {k: turn(d) for k, d in shapes.items()}

    vgroups = json.loads((mpfb / "mesh_metadata/basemesh_vertex_groups.json").read_text())
    ids = lambda n: np.concatenate([np.arange(a, b + 1) for a, b in vgroups[n]])  # noqa: E731
    J_pre = {n[6:]: V[ids(n)].mean(0) for n in vgroups if n.startswith("joint-")}
    body_ids = ids("body")

    # Proportions: elongate legs gently below hip, ground feet at z=0, normalize to target_height
    hip_z = float(J_pre["l-upper-leg"][2])
    floor_z = float(V[body_ids, 2].min())
    V[:, 2] = np.where(V[:, 2] < hip_z, hip_z + (V[:, 2] - hip_z) * leg_elong, V[:, 2])
    V[:, 2] -= hip_z + (floor_z - hip_z) * leg_elong
    base_scale = target_height / float(V[body_ids, 2].max())
    V *= base_scale
    shapes = {k: d * base_scale for k, d in shapes.items()}

    # Reinforce Storm-Warden Option A's heavy barrel-chest & broad shoulders (~1.22x Kavi breadth!)
    if is_warden:
        J_mid = {n[6:]: V[ids(n)].mean(0) for n in vgroups if n.startswith("joint-")}
        nk_z = float(J_mid["neck"][2])
        hp_z = float(J_mid["l-upper-leg"][2])
        t_up = np.clip((V[:, 2] - hp_z) / max(1e-4, nk_z - hp_z), 0.0, 1.0)
        t_up = t_up * t_up * (3.0 - 2.0 * t_up)
        fade_neck = np.clip((nk_z + 0.015 - V[:, 2]) / 0.048, 0.0, 1.0)
        broad_w = t_up * fade_neck
        V[:, 1] *= 1.0 + 0.12 * broad_w
        V[:, 0] *= 1.0 + 0.11 * broad_w

    # Calibrate crown-to-chin head height smoothly above neck
    J_mid = {n[6:]: V[ids(n)].mean(0) for n in vgroups if n.startswith("joint-")}
    neck = J_mid["neck"].copy()
    bv = V[body_ids]
    chin_pts = bv[(bv[:, 0] > 0.055) & (np.abs(bv[:, 1]) < 0.025) & (bv[:, 2] > neck[2] - 0.01) & (bv[:, 2] < J_mid["l-eye"][2] - 0.04)]
    chin_z = float(chin_pts[:, 2].min())
    head_h = float(bv[:, 2].max()) - chin_z
    desired_head_h = target_height / target_heads
    head_scale = desired_head_h / head_h

    if abs(head_scale - 1.0) > 0.005:
        w_h = np.clip((V[:, 2] - (neck[2] - 0.015)) / 0.035, 0.0, 1.0)
        w_h = w_h * w_h * (3.0 - 2.0 * w_h)
        V = V + (V - neck[None]) * (head_scale - 1.0) * w_h[:, None]
        V[:, 2] -= float(V[body_ids, 2].min())
        s2 = target_height / float(V[body_ids, 2].max())
        V *= s2
        shapes = {k: d * (head_scale * s2) for k, d in shapes.items()}
        print(f"[{args.variant}] Head calibration scale applied above neck: {head_scale:.4f}")

    # Load game-engine skin weights & compute final joint centers
    w_raw = json.loads((mpfb / "rigs/standard/weights.game_engine.json").read_text())["weights"]
    names = sorted(w_raw)
    W = np.zeros((len(V), len(names)), dtype=np.float32)
    for col, bname in enumerate(names):
        for vi, wt in w_raw[bname]:
            W[int(vi), col] = wt
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

    J = {n[6:]: V[ids(n)].mean(0) for n in vgroups if n.startswith("joint-")}

    # Anthropometric report
    bv = V[body_ids]
    top_z = float(bv[:, 2].max())
    eye_z = float(J["l-eye"][2])
    chin_pts = bv[(bv[:, 0] > 0.055) & (np.abs(bv[:, 1]) < 0.025) & (bv[:, 2] > J["neck"][2] - 0.01) & (bv[:, 2] < eye_z - 0.04)]
    chin_z = float(chin_pts[:, 2].min())
    head_h = top_z - chin_z
    sh_z = float(J["l-shoulder"][2])
    sh_pts = bv[(bv[:, 2] > sh_z + 0.005) & (bv[:, 2] < sh_z + 0.035)]
    shoulder_w = float(sh_pts[:, 1].max() - sh_pts[:, 1].min())
    hip_z_f = float(J["l-upper-leg"][2])
    hip_pts = bv[(bv[:, 2] > hip_z_f - 0.02) & (bv[:, 2] < hip_z_f + 0.02) & (np.abs(bv[:, 1]) < 0.25)]
    hip_w = float(hip_pts[:, 1].max() - hip_pts[:, 1].min())
    hand_cols = [i for i, b in enumerate(names) if b.endswith("_l") and b.split("_")[0] in ("hand", "thumb", "index", "middle", "ring", "pinky")]
    hand_pts = V[W[:, hand_cols].sum(1) > 0.5]
    hand_len = float(np.linalg.norm(hand_pts - J["l-hand"], axis=1).max())

    print(f"=== {args.variant.upper()} ANTHROPOMETRIC VERIFICATION ===")
    print(f"  Standing height      : {top_z:.4f} (z: {bv[:,2].min():.4f} .. {top_z:.4f})")
    print(f"  Chin z / Eye z       : {chin_z:.4f} / {eye_z:.4f}")
    print(f"  Head crown-to-chin   : {head_h:.4f} -> {top_z / head_h:.2f} heads (target {target_heads:.2f})")
    print(f"  Deltoid breadth      : {shoulder_w:.4f} (shoulder joint span = {2*J['l-shoulder'][1]:.4f})")
    print(f"  Hip outer breadth    : {hip_w:.4f} (shoulder/hip ratio {shoulder_w / hip_w:.2f})")
    print(f"  Hip joint share      : {100 * hip_z_f / top_z:.1f}% of height")
    print(f"  Hand length          : {hand_len:.4f} ({100 * hand_len / top_z:.2f}% of height)")

    keep = {
        "body": body_ids,
        "eyeL": ids("helper-l-eye"),
        "eyeR": ids("helper-r-eye"),
        "lash": np.concatenate([ids(f"helper-{s}-eyelashes-{k}") for s in "lr" for k in (1, 2)]),
        "teeth": ids("helper-upper-teeth"),
    }
    out = {}
    for key, idx in keep.items():
        remap = -np.ones(len(V), dtype=int)
        remap[idx] = np.arange(len(idx))
        kept_f = [[remap[a] for a in face] for face in F_list if all(remap[a] >= 0 for a in face)]
        tris = [t for f in kept_f for t in ([f[:3]] if len(f) == 3 else [[f[0], f[1], f[2]], [f[0], f[2], f[3]]])]
        out[f"{key}_v"] = V[idx].astype(np.float32)
        out[f"{key}_f"] = np.array(tris, dtype=np.int32)
        out[f"{key}_w"] = W[idx].astype(np.float32)
        for sname, delta in shapes.items():
            out[f"{key}_{sname}"] = delta[idx].astype(np.float32)

    np.savez_compressed(
        out_path,
        bones=np.array(names),
        joints=np.array(list(J.keys())),
        joint_at=np.array(list(J.values()), dtype=np.float32),
        **out,
    )
    print(f"Saved {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
