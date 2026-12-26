"""Capsule limb self-intersection checker for AMBAR characters (GLB or packed JS).

Usage:
    /home/antigravity/work-ambar/py/bin/python touch.py hero-data.js [clip1,clip2] [--threshold 0] [--fail-above 0]

Each limb segment is wrapped in a capsule sized to the 60th percentile vertex radius of
its skinned mesh. Every non-adjacent limb pair is sampled across 20 time steps per clip.
"""
from __future__ import annotations

import argparse
import base64
import gzip
import itertools
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

LIMBS = {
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


def load_glb_bytes(path: Path) -> bytes:
    if path.suffix.lower() == ".glb":
        return path.read_bytes()
    text = path.read_text()
    match = re.search(r'"([A-Za-z0-9+/=]{1000,})"', text)
    if not match:
        raise ValueError(f"Could not find base64 payload in {path}")
    return gzip.decompress(base64.b64decode(match.group(1)))


def check_file(path: Path, want: list[str] | None = None, threshold_mm: float = 0.0, samples: int = 20):
    raw = load_glb_bytes(path)
    chunk_len = struct.unpack("<I", raw[12:16])[0]
    J = json.loads(raw[20 : 20 + chunk_len])
    B = raw[28 + chunk_len :]

    def acc(i: int) -> np.ndarray:
        a = J["accessors"][i]
        v = J["bufferViews"][a["bufferView"]]
        dtype = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4", 5120: "i1", 5122: "<i2"}[a["componentType"]]
        comp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        offset = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        item_bytes = np.dtype(dtype).itemsize * comp
        stride = v.get("byteStride", item_bytes)
        buf = np.frombuffer(B, "u1", count=stride * (a["count"] - 1) + item_bytes, offset=offset)
        arr = np.lib.stride_tricks.as_strided(buf, (a["count"], item_bytes), (stride, 1)).copy().view(dtype)
        arr = arr.reshape(a["count"], comp)
        if a.get("normalized") and dtype in ("u1", "<u2"):
            return arr / {"u1": 255.0, "<u2": 65535.0}[dtype]
        return arr

    nodes = J["nodes"]
    parent = {child: idx for idx, node in enumerate(nodes) for child in node.get("children", [])}
    skin = J["skins"][0]
    joints = skin["joints"]
    node_by_name = {nodes[j]["name"]: j for j in joints}

    def trs_mat(t, r, s):
        x, y, z, w = r
        R = np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        )
        M = np.eye(4)
        M[:3, :3] = R * np.array(s)
        M[:3, 3] = t
        return M

    def world_mats(pose):
        W = {}

        def get(i: int):
            if i not in W:
                node = nodes[i]
                p = pose.get(i, {})
                L = trs_mat(
                    p.get("translation", node.get("translation", [0, 0, 0])),
                    p.get("rotation", node.get("rotation", [0, 0, 0, 1])),
                    p.get("scale", node.get("scale", [1, 1, 1])),
                )
                W[i] = get(parent[i]) @ L if i in parent else L
            return W[i]

        for j in range(len(nodes)):
            get(j)
        return W

    inv_bind = acc(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    bind = {j: np.linalg.inv(inv_bind[k]) for k, j in enumerate(joints)}

    pts_list, dom_list = [], []
    for node in nodes:
        if "mesh" in node and "skin" in node:
            for prim in J["meshes"][node["mesh"]]["primitives"]:
                attrs = prim["attributes"]
                pts_list.append(acc(attrs["POSITION"]))
                q = acc(attrs["JOINTS_0"])
                w = acc(attrs["WEIGHTS_0"])
                dom_list.append(q[np.arange(len(q)), w.argmax(1)])
    P_all = np.concatenate(pts_list)
    D_all = np.concatenate(dom_list).astype(int)

    def pt_seg_dist(pt, a, b):
        d = b - a
        t = np.clip(((pt - a) @ d) / (d @ d + 1e-12), 0.0, 1.0)
        return np.linalg.norm(pt - a - t[..., None] * d, axis=-1)

    capsules = {}
    for k, (a_name, b_name) in LIMBS.items():
        j_a = node_by_name[a_name]
        A = bind[j_a][:3, 3]
        own = P_all[D_all == joints.index(j_a)]
        if b_name:
            Z = bind[node_by_name[b_name]][:3, 3]
        elif len(own):
            Z = own.mean(0) + (own.mean(0) - A) * 0.5
        else:
            Z = A + np.array([0.0, 0.0, 0.06])
        radius = float(np.percentile(pt_seg_dist(own, A, Z), 60)) if len(own) else 0.03
        capsules[k] = (j_a, np.linalg.inv(bind[j_a]) @ np.append(Z, 1.0), radius)

    def seg_seg_dist(a, b, c, d):
        t = np.linspace(0.0, 1.0, 25)[:, None]
        x = a + (b - a) * t
        return float(pt_seg_dist(x, c, d).min())

    print(f"=== touch.py report: {path.name} ===")
    print("capsule radii (mm):", {k: round(v[2] * 1000.0) for k, v in capsules.items()})

    worst_global = 0.0
    offenders = []
    results = []

    for anim in J["animations"]:
        if want and anim["name"] not in want:
            continue
        channels = [
            (
                ch["target"]["node"],
                ch["target"]["path"],
                acc(anim["samplers"][ch["sampler"]]["input"])[:, 0],
                acc(anim["samplers"][ch["sampler"]]["output"]),
            )
            for ch in anim["channels"]
            if ch["target"]["path"] != "weights"
        ]
        end = max(c[2][-1] for c in channels)
        worst_clip: dict[tuple[str, str], tuple[float, float]] = {}

        for t in np.linspace(0.0, end, samples):
            pose = {}
            for node_i, p_type, ti, out in channels:
                idx = int(np.clip(np.searchsorted(ti, t) - 1, 0, max(0, len(ti) - 2)))
                frac = 0.0 if len(ti) < 2 else float(np.clip((t - ti[idx]) / (ti[idx + 1] - ti[idx]), 0.0, 1.0))
                a_v, b_v = out[idx], out[min(idx + 1, len(out) - 1)]
                if p_type == "rotation" and float(a_v @ b_v) < 0.0:
                    b_v = -b_v
                val = a_v + (b_v - a_v) * frac
                pose.setdefault(node_i, {})[p_type] = val / np.linalg.norm(val) if p_type == "rotation" else val

            W = world_mats(pose)
            segs = {k: (W[j][:3, 3], (W[j] @ z_loc)[:3], rad) for k, (j, z_loc, rad) in capsules.items()}
            for x, y in itertools.combinations(segs, 2):
                if (
                    capsules[x][0] == parent.get(capsules[y][0])
                    or capsules[y][0] == parent.get(capsules[x][0])
                    or {x, y} <= ADJACENT_TORSO_GROUP
                ):
                    continue
                overlap_m = segs[x][2] + segs[y][2] - seg_seg_dist(*segs[x][:2], *segs[y][:2])
                overlap_mm = overlap_m * 1000.0
                if overlap_mm > threshold_mm and overlap_mm > worst_clip.get((x, y), (0.0, 0.0))[0]:
                    worst_clip[(x, y)] = (overlap_mm, float(t))

        max_clip_mm = max((o for o, _ in worst_clip.values()), default=0.0)
        worst_global = max(worst_global, max_clip_mm)
        if worst_clip:
            detail = "; ".join(
                f"{x} in {y} {o:.1f} mm at {ts:.2f}s"
                for (x, y), (o, ts) in sorted(worst_clip.items(), key=lambda q: -q[1][0])
            )
            offenders.append((anim["name"], max_clip_mm, detail))
        else:
            detail = "0.0 mm (clear)"
        results.append((anim["name"], max_clip_mm, detail))
        print(f"  {anim['name']:16s}: {detail}")

    print(
        f"SUMMARY ({path.name}): {len(results)} clips checked, "
        f"{len(offenders)} clips > {threshold_mm:.1f} mm, max overlap = {worst_global:.1f} mm"
    )
    return worst_global, offenders


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("input", help="Path to .glb or packed .js file")
    ap.add_argument("clips", nargs="?", default="", help="Optional comma-separated clip names")
    ap.add_argument("--threshold", type=float, default=0.0, help="Report overlaps > threshold mm (default 0.0)")
    ap.add_argument("--fail-above", type=float, default=None, help="Exit 1 if max overlap > value mm")
    args = ap.parse_args()

    want = [c for c in args.clips.split(",") if c] if args.clips else None
    worst_mm, _ = check_file(Path(args.input), want=want, threshold_mm=args.threshold)
    if args.fail_above is not None and worst_mm > args.fail_above:
        sys.exit(1)


if __name__ == "__main__":
    main()
