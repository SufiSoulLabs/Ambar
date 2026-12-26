"""Shared mesh, rigging, cloth-tailoring, and anatomy utilities for AMBAR characters.

Clean, readable, zero-dependency NumPy geometry module used by both Kavi (`costume.py`)
and The Storm-Warden (`warden_costume.py`). Both characters share the exact same
skeleton scale (1.0x hero height) and face UV coordinate frame.

Conventions:
  - Coordinate frame: +X forward, +Y left, +Z up; standing feet at z = 0.0.
  - Vertex color alpha encodes material shine/specularity: `alpha = 1.0 - shine`
    (0.0 = matte cloth/skin, 0.4 = crisp eye colors, 0.55 = metallic bronze/silver).
"""
from __future__ import annotations

import math
import numpy as np

# Standard 19-bone game rig (fingers and cloth anchors are added cleanly in export_hero.py)
BONES = [
    "Hip",
    "Spine1",
    "Spine2",
    "Neck",
    "Head",
] + [
    f"{side}_{part}"
    for side in ("L", "R")
    for part in ("Clavicle", "Upperarm", "Forearm", "Hand", "Thigh", "Calf", "Foot")
]

MAKEHUMAN_TO_BONE: dict[str, dict[str, float]] = {
    "pelvis": {"Hip": 1.0},
    "Root": {"Hip": 1.0},
    "spine_01": {"Spine1": 1.0},
    "spine_02": {"Spine1": 0.45, "Spine2": 0.55},
    "spine_03": {"Spine2": 1.0},
    "neck_01": {"Neck": 1.0},
    "head": {"Head": 1.0},
}
for _s in ("l", "r"):
    _S = _s.upper()
    for _mh, _ours in (
        ("clavicle", "Clavicle"),
        ("upperarm", "Upperarm"),
        ("lowerarm", "Forearm"),
        ("hand", "Hand"),
        ("thigh", "Thigh"),
        ("calf", "Calf"),
        ("foot", "Foot"),
        ("ball", "Foot"),
    ):
        MAKEHUMAN_TO_BONE[f"{_mh}_{_s}"] = {f"{_S}_{_ours}": 1.0}
    for _f in ("thumb", "index", "middle", "ring", "pinky"):
        for _k in (1, 2, 3):
            MAKEHUMAN_TO_BONE[f"{_f}_0{_k}_{_s}"] = {f"{_S}_Hand": 1.0}

# Subtle adult heroic eye enlargement (refined vs cartoony)
EYE_SCALE = 1.26

# Global dict populated by load_human() when building finger bones
FINGERS: dict | None = None


def unit(arr: np.ndarray) -> np.ndarray:
    return arr / (np.linalg.norm(arr, axis=-1, keepdims=True) + 1e-12)


def ease(t: np.ndarray | float) -> np.ndarray | float:
    x = np.clip(t, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def near(fn, half_width: float):
    """Pair of signed fields defining a crisp stripe where |fn(p)| < half_width."""
    return (lambda p: fn(p) - half_width, lambda p: -fn(p) - half_width)


def rgb(hex_color: str, shine: float = 0.0) -> np.ndarray:
    """Convert sRGB hex to linear RGBA with alpha = 1 - shine."""
    h = hex_color.lstrip("#")
    srgb = np.array([int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=float)
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    return np.array([linear[0], linear[1], linear[2], 1.0 - shine], dtype=float)


def normals(V: np.ndarray, F: np.ndarray) -> np.ndarray:
    face_n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    out = np.zeros_like(V)
    for k in range(3):
        np.add.at(out, F[:, k], face_n)
    return unit(out)


class Piece:
    """Triangle mesh carrying position(3), normal(3), linear RGBA(4), bone weights, and morph deltas."""

    def __init__(self, attrs: np.ndarray, faces: np.ndarray):
        self.a = attrs
        self.f = faces

    @property
    def v(self) -> np.ndarray:
        return self.a[:, :3]

    @property
    def n(self) -> np.ndarray:
        return self.a[:, 3:6]

    @staticmethod
    def make(V, F, W, color, N=None, shapes=None) -> "Piece":
        V = np.asarray(V, dtype=float)
        F = np.asarray(F, dtype=int)
        N = normals(V, F) if N is None else np.asarray(N, dtype=float)
        if isinstance(W, str):
            weights = np.zeros((len(V), len(BONES)), dtype=float)
            weights[:, BONES.index(W)] = 1.0
            W = weights
        rgba = rgb(*color) if isinstance(color, tuple) else rgb(color)
        cols = np.tile(rgba, (len(V), 1))
        morphs = np.zeros((len(V), 12), dtype=float) if shapes is None else shapes
        return Piece(np.concatenate([V, N, cols, W, morphs], axis=1), F)

    def copy(self) -> "Piece":
        return Piece(self.a.copy(), self.f.copy())

    def tidy(self) -> "Piece":
        if not len(self.f):
            return Piece(self.a[:0].copy(), np.zeros((0, 3), dtype=int))
        used, inv = np.unique(self.f, return_inverse=True)
        return Piece(self.a[used], inv.reshape(-1, 3))

    def cut(self, field) -> tuple["Piece", "Piece"]:
        """Exact triangle-splitting cut along field(p) == 0. Returns (inside < 0, outside >= 0)."""
        if isinstance(field, tuple):
            inside, outs = self, []
            for fn in field:
                inside, out = inside.cut(fn)
                outs.append(out)
            non_empty = [o for o in outs if len(o.f)]
            return inside, join(*non_empty) if non_empty else outs[0]
        if not len(self.f):
            return self, self
        d = np.asarray(field(self), dtype=float)
        d = np.where(np.abs(d) < 1e-7, 1e-7, d)
        side = d < 0.0
        count_in = side[self.f].sum(1)
        inn_tris = [self.f[count_in == 3]]
        out_tris = [self.f[count_in == 0]]
        new_verts = []
        seen: dict[tuple[int, int], int] = {}
        n0 = len(self.a)

        def split_edge(i: int, j: int) -> int:
            key = (min(i, j), max(i, j))
            if key not in seen:
                t = d[key[0]] / (d[key[0]] - d[key[1]])
                new_verts.append(self.a[key[0]] * (1.0 - t) + self.a[key[1]] * t)
                seen[key] = n0 + len(new_verts) - 1
            return seen[key]

        A, B = [], []
        for tri in self.f[(count_in == 1) | (count_in == 2)]:
            one_in = side[tri].sum() == 1
            idx = next(q for q in range(3) if side[tri[q]] == one_in)
            p, q, r = int(tri[idx]), int(tri[(idx + 1) % 3]), int(tri[(idx + 2) % 3])
            x, y = split_edge(p, q), split_edge(p, r)
            if one_in:
                A.append((p, x, y))
                B.extend([(x, q, r), (x, r, y)])
            else:
                B.append((p, x, y))
                A.extend([(x, q, r), (x, r, y)])

        attrs = np.concatenate([self.a, new_verts]) if new_verts else self.a

        def pack(kept, extra_tris):
            f_arr = np.concatenate([*kept, np.array(extra_tris, dtype=int).reshape(-1, 3)])
            return Piece(attrs, f_arr).tidy()

        return pack(inn_tris, A), pack(out_tris, B)

    def paint(self, field, color) -> "Piece":
        """Cut crisp vertex-color seam along field == 0 and paint the inside region."""
        if isinstance(field, tuple):
            mesh = self
            for fn in field:
                mesh = join(*mesh.cut(fn)).weld()
            centers = Piece(mesh.a[mesh.f].mean(1), np.zeros((0, 3), dtype=int))
            on = np.all([fn(centers) < 0.0 for fn in field], axis=0)
            inn = Piece(mesh.a, mesh.f[on]).tidy()
            out = Piece(mesh.a, mesh.f[~on]).tidy()
        else:
            inn, out = self.cut(field)
        if len(inn.f):
            inn.a[:, 6:10] = rgb(*color) if isinstance(color, tuple) else rgb(color)
        return join(inn, out)

    def weld(self) -> "Piece":
        if not len(self.f):
            return self
        _, first, inv = np.unique(np.round(self.a, 5), axis=0, return_index=True, return_inverse=True)
        faces = inv.reshape(-1)[self.f]
        valid = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
        return Piece(self.a[first], faces[valid])

    def push(self, amount) -> "Piece":
        by = np.asarray(amount(self) if callable(amount) else amount, dtype=float)
        self.a[:, :3] += self.n * (by[:, None] if by.ndim else by)
        return self

    def finer(self, times: int = 1) -> "Piece":
        cur = self
        for _ in range(times):
            seen: dict[tuple[int, int], int] = {}
            new_verts, new_faces = [], []
            n0 = len(cur.a)

            def mid(i: int, j: int) -> int:
                k = (min(i, j), max(i, j))
                if k not in seen:
                    new_verts.append((cur.a[i] + cur.a[j]) * 0.5)
                    seen[k] = n0 + len(new_verts) - 1
                return seen[k]

            for p, q, r in cur.f:
                x, y, z = mid(int(p), int(q)), mid(int(q), int(r)), mid(int(r), int(p))
                new_faces.extend([(p, x, z), (x, q, y), (z, y, r), (x, y, z)])
            cur = Piece(np.concatenate([cur.a, new_verts]), np.array(new_faces, dtype=int))
        return cur

    def hem(self, depth: float, color) -> "Piece":
        """Turn open boundary edges inward to give garments crisp physical thickness."""
        edges = np.concatenate([self.f[:, [0, 1]], self.f[:, [1, 2]], self.f[:, [2, 0]]])
        keys = np.sort(edges, axis=1)
        _, idx, counts = np.unique(keys, axis=0, return_index=True, return_counts=True)
        boundary = edges[idx[counts == 1]]
        if not len(boundary):
            return self
        u, inv = np.unique(boundary, return_inverse=True)
        inv = inv.reshape(-1, 2)
        top = self.a[u].copy()
        low = self.a[u].copy()
        low[:, :3] -= low[:, 3:6] * depth
        m = len(u)
        rim_faces = np.concatenate(
            [
                np.stack([inv[:, 1], inv[:, 0], inv[:, 0] + m], axis=1),
                np.stack([inv[:, 1], inv[:, 0] + m, inv[:, 1] + m], axis=1),
            ]
        )
        rim = Piece(np.concatenate([top, low]), rim_faces)
        rim.a[:, 6:10] = rgb(*color) if isinstance(color, tuple) else rgb(color)
        return join(self, rim)


def join(*pieces: Piece) -> Piece:
    valid = [p for p in pieces if len(p.f)]
    if not valid:
        return pieces[0]
    offsets = np.cumsum([0] + [len(p.a) for p in valid])
    return Piece(
        np.concatenate([p.a for p in valid]),
        np.concatenate([p.f + offsets[i] for i, p in enumerate(valid)]),
    )


def relax(V: np.ndarray, F: np.ndarray, times: int, amount=0.5) -> np.ndarray:
    edges = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    out = V.copy()
    deg = np.zeros(len(out))
    np.add.at(deg, edges[:, 0], 1)
    np.add.at(deg, edges[:, 1], 1)
    amt = np.asarray(amount)
    factor = amt[:, None] if amt.ndim else amt
    for _ in range(times):
        acc = np.zeros_like(out)
        np.add.at(acc, edges[:, 0], out[edges[:, 1]])
        np.add.at(acc, edges[:, 1], out[edges[:, 0]])
        out += (acc / np.maximum(deg, 1.0)[:, None] - out) * factor
    return out


def iron(V: np.ndarray, F: np.ndarray, low: float = 0.76, high: float = 0.99, wide: float = 0.16, size: float = 0.022) -> np.ndarray:
    """Area-weighted Gaussian surface ironing over the front chest for clean tailoring."""
    N = normals(V, F)
    front_idx = np.where(
        (V[:, 0] > 0.02)
        & (V[:, 2] > low - 0.03)
        & (V[:, 2] < high + 0.03)
        & (np.abs(V[:, 1]) < wide + 0.02)
        & (N[:, 0] > -0.1)
    )[0]
    if not len(front_idx):
        return V.copy()
    P = V[front_idx, 1:]
    area = np.zeros(len(V))
    tri_a = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
    for k in range(3):
        np.add.at(area, F[:, k], tri_a)
    D2 = ((P[:, None] - P[None]) ** 2).sum(2)
    G = np.exp(-D2 / (2.0 * size * size)) * area[front_idx][None]
    G /= G.sum(1, keepdims=True) + 1e-12
    q = np.stack([G @ V[front_idx, 0], G @ P[:, 0], G @ P[:, 1]], axis=1)
    slope = np.stack(
        [
            (G * (P[None, :, k] - q[:, None, k + 1])).dot(V[front_idx, 0])
            / ((G * (P[None, :, k] - q[:, None, k + 1]) ** 2).sum(1) + 1e-9)
            for k in (0, 1)
        ],
        axis=1,
    )
    x_fit = q[:, 0] + (slope * (P - q[:, 1:])).sum(1)
    t = ease(
        np.minimum(
            np.minimum((P[:, 1] - low) / 0.03, (high - P[:, 1]) / 0.03),
            np.minimum((wide - np.abs(P[:, 0])) / 0.03, (N[front_idx, 0] + 0.1) / 0.4),
        )
    )
    out = V.copy()
    out[front_idx, 0] += (x_fit - out[front_idx, 0]) * t
    return out


def plain_chest(V: np.ndarray, F: np.ndarray, z_low: float = 0.76, z_high: float = 0.99, wide: float = 0.155) -> np.ndarray:
    """Smooth anatomical chest bumps into one clean tailored front plane."""
    N = normals(V, F)
    on = (V[:, 0] > 0.012) & (N[:, 0] > 0.15) & (V[:, 2] > z_low) & (V[:, 2] < z_high) & (np.abs(V[:, 1]) < wide)
    y = V[:, 1] / max(wide, 1e-3)
    z = (V[:, 2] - 0.5 * (z_low + z_high)) / max(0.5 * (z_high - z_low), 1e-3)
    basis = np.stack([np.ones_like(y), z, z * z, y * y, y * y * z, y**4], axis=1)
    coeff = np.linalg.lstsq(basis[on], V[on, 0], rcond=None)[0]
    edge = np.minimum(
        np.minimum((V[:, 2] - z_low) / 0.03, (z_high - V[:, 2]) / 0.03),
        np.minimum((wide - np.abs(V[:, 1])) / 0.03, (N[:, 0] - 0.15) / 0.25),
    )
    t = np.where(on, ease(edge), 0.0)
    out = V.copy()
    out[:, 0] += (basis @ coeff - out[:, 0]) * t
    return iron(relax(out, F, 6, 0.5 * t), F, low=z_low, high=z_high, wide=wide)


def tube(P, R, W, color, n: int = 10, sub: int = 1, flat=(0.0, 0.0, 1.0)) -> Piece:
    """Swept Catmull-Rom tube through points P with elliptical radii R = [(across, thick)]."""
    P = np.asarray(P, dtype=float)
    R = np.asarray(R, dtype=float)
    m = len(P)
    t = np.linspace(0, m - 1, (m - 1) * sub + 1)
    i = np.clip(t.astype(int), 0, m - 2)
    u = (t - i)[:, None]

    def g(k):
        return P[np.clip(k, 0, m - 1)]

    C = 0.5 * (
        2 * g(i)
        + (g(i + 1) - g(i - 1)) * u
        + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * u**2
        + (3 * g(i) - g(i - 1) - 3 * g(i + 1) + g(i + 2)) * u**3
    )
    S = R[i] * (1.0 - u) + R[i + 1] * u
    T = unit(np.gradient(C, axis=0))
    flat_v = np.broadcast_to(np.asarray(flat, dtype=float), T.shape)
    A = unit(np.cross(T, flat_v))
    # Fallback when T is nearly parallel to flat
    bad = np.linalg.norm(np.cross(T, flat_v), axis=-1) < 1e-4
    if np.any(bad):
        alt = np.broadcast_to(np.array([1.0, 0.0, 0.0]), T.shape)
        A[bad] = unit(np.cross(T[bad], alt[bad]))
    B = np.cross(A, T)
    q = np.linspace(0, 2.0 * math.pi, n, endpoint=False)
    V = (
        C[:, None]
        + A[:, None] * (np.cos(q)[None, :, None] * S[:, None, :1])
        + B[:, None] * (np.sin(q)[None, :, None] * S[:, None, 1:])
    ).reshape(-1, 3)
    k = len(C)
    F = [
        tri
        for r in range(k - 1)
        for c in range(n)
        for tri in (
            (r * n + c, r * n + (c + 1) % n, (r + 1) * n + c),
            (r * n + (c + 1) % n, (r + 1) * n + (c + 1) % n, (r + 1) * n + c),
        )
    ]
    V = np.concatenate([V, C[:1], C[-1:]])
    F += [(k * n, (c + 1) % n, c) for c in range(n)]
    F += [(k * n + 1, (k - 1) * n + c, (k - 1) * n + (c + 1) % n) for c in range(n)]
    F = np.array(F, dtype=int)
    N = normals(V, F)
    centers = V[: k * n].reshape(k, n, 3).mean(1).repeat(n, 0)
    if ((V[: k * n] - centers) * N[: k * n]).sum() < 0:
        F = F[:, ::-1]
    return Piece.make(V, F, W, color)


def piping(P, W, color, radius: float = 0.0022, n: int = 6) -> Piece:
    """Crisp sewn cord piping along a garment edge (stays razor-sharp under LOD)."""
    P = np.asarray(P, dtype=float)
    W = np.asarray(W, dtype=float)
    cord = tube(P, [(radius, radius)] * len(P), "Hip", color, n=n)
    nearest = np.linalg.norm(cord.v[:, None] - P[None], axis=2).argmin(1)
    cord.a[:, 10 : 10 + len(BONES)] = W[nearest]
    return cord


def disc(o, n, r: float, color, W, lift: float = 0.0, dome: float = 0.0, inner: float = 0.0, shift=(0.0, 0.0), k: int = 32, up=(0.0, 0.0, 1.0), arc=None) -> Piece:
    n = unit(np.asarray(n, dtype=float))
    up_v = np.asarray(up, dtype=float)
    if abs(np.dot(n, up_v)) > 0.98:
        up_v = np.array([1.0, 0.0, 0.0])
    s = unit(np.cross(up_v, n))
    u = np.cross(n, s)
    rows = 5
    q0, q1 = arc or (0.0, 2.0 * math.pi)
    m = k + 1
    V, F = [], []
    for j in range(rows):
        t = inner + (1.0 - inner) * j / (rows - 1)
        for a in np.linspace(q0, q1, m):
            V.append(o + n * (lift + dome * (1.0 - t * t)) + s * (math.cos(a) * t * r + shift[0]) + u * (math.sin(a) * t * r + shift[1]))
    for j in range(rows - 1):
        for i in range(k):
            a, b, c, d = j * m + i, j * m + i + 1, (j + 1) * m + i, (j + 1) * m + i + 1
            F += [(a, c, b), (b, c, d)]
    return Piece.make(np.array(V), np.array(F), W, color, np.tile(n, (len(V), 1)))


def bone_weight(piece: Piece, *names: str) -> np.ndarray:
    cols = [10 + BONES.index(b) for b in names]
    return piece.a[:, cols].sum(1)


def arm_coords(piece: Piece, joints: dict[str, np.ndarray], side: str) -> tuple[np.ndarray, np.ndarray]:
    """Return (t along arm [0=shoulder, 1=elbow, 2=wrist], angle around arm)."""
    a, b, c = joints[f"{side}-shoulder"], joints[f"{side}-elbow"], joints[f"{side}-hand"]
    t = ((piece.v - a) @ (b - a)) / ((b - a) @ (b - a))
    u = ((piece.v - b) @ (c - b)) / ((c - b) @ (c - b))
    t = np.where(u > 0.0, 1.0 + u, np.minimum(t, 1.0))
    ax = unit(c - a)
    e1 = unit(np.cross(ax, np.array([0.0, 0.0, 1.0])))
    e2 = np.cross(ax, e1)
    ref = np.where(t[:, None] < 1.0, a + (b - a) * t[:, None], b + (c - b) * (t[:, None] - 1.0))
    r = piece.v - ref
    return t, np.arctan2(r @ e2, r @ e1)


def leg_angle(piece: Piece, joints: dict[str, np.ndarray]) -> np.ndarray:
    """Angle around whichever leg a vertex belongs to: 0 front, pi/2 outer, pi back."""
    out = np.zeros(len(piece.v))
    for s, sg in (("l", 1.0), ("r", -1.0)):
        a, b, c = joints[f"{s}-upper-leg"], joints[f"{s}-knee"], joints[f"{s}-ankle"]
        z = piece.v[:, 2]
        t = np.clip((a[2] - z) / (a[2] - b[2]), -1.0, 1.0)[:, None]
        u = np.clip((b[2] - z) / (b[2] - c[2]), 0.0, 1.0)[:, None]
        ax = np.where(z[:, None] > b[2], a + (b - a) * t, b + (c - b) * u)
        r = piece.v - ax
        out = np.where(piece.v[:, 1] * sg > 0.0, np.arctan2(r[:, 1] * sg, r[:, 0] + 0.006), out)
    return out


def make_eye(
    center: np.ndarray,
    radius: float,
    side: int,
    iris_mid: str = "#5b321b",
    iris_light: str = "#9a5d2e",
    iris_dark: str = "#26120c",
    ink: str = "#12101a",
) -> Piece:
    """Sculpted expressive eye with shine=0.4 tag so shaders preserve iris crispness."""
    look = unit(np.array([1.0, 0.02 * side, 0.0]))
    s = unit(np.cross(np.array([0.0, 0.0, 1.0]), look))
    u = np.cross(look, s)
    q = np.linspace(0.0, 2.0 * math.pi, 37)
    out = []

    def ring(a0: float, a1: float, color, n: int = 5) -> Piece:
        V = [
            center + radius * (look * math.cos(a) + (s * math.cos(t) + u * math.sin(t)) * math.sin(a))
            for a in np.radians(np.linspace(a0, a1, n))
            for t in q
        ]
        m = len(q)
        F = [
            tri
            for j in range(n - 1)
            for i in range(m - 1)
            for tri in (
                (j * m + i, (j + 1) * m + i, j * m + i + 1),
                (j * m + i + 1, (j + 1) * m + i, (j + 1) * m + i + 1),
            )
        ]
        V_arr = np.array(V)
        return Piece.make(V_arr, np.array(F), "Head", color, unit(unit(V_arr - center) + look * 2.2))

    iris = (
        ring(14, 33, (iris_mid, 0.4))
        .paint(lambda p: p.v[:, 2] - center[2] + radius * 0.14, (iris_light, 0.4))
        .paint(lambda p: radius * 0.24 - p.v[:, 2] + center[2], (iris_dark, 0.4))
    )
    sclera = ring(36, 100, ("#fbf6ec", 0.4), n=10).paint(
        lambda p: -(p.v[:, 2] - center[2] - radius * 0.40), ("#d3c5c6", 0.4)
    )
    out += [ring(0, 14, (ink, 0.4)), iris, ring(33, 36, (iris_dark, 0.4)), sclera]
    for y, z, k in ((0.22, 0.24, 0.15), (-0.18, -0.22, 0.07)):
        d = unit(look + s * y + u * z)
        out.append(disc(center + d * radius * 1.012, d, radius * k, ("#ffffff", 0.4), "Head", k=12))
    return join(*out)


def warp_face_subtle(pts: np.ndarray, joints: dict[str, np.ndarray], eye_scale: float = EYE_SCALE) -> np.ndarray:
    """Subtle heroic eye-socket opening (adult, never childish anime proportion)."""
    p = np.array(pts, dtype=float)
    for center, rad, scale in (
        (joints["l-eye"], 0.032, eye_scale),
        (joints["r-eye"], 0.032, eye_scale),
    ):
        d = p - center
        t = ease(1.0 - np.linalg.norm(d * [0.55, 1.0, 1.05], axis=1) / rad)[:, None]
        q = np.where(p[:, :1] > -0.02, t, 0.0)
        p += d * q * (scale - 1.0) * [0.45, 1.0, 1.0]
    return p


def smooth_egg_face(front: Piece, joints: dict[str, np.ndarray]) -> Piece:
    """Replace harsh anatomical face creases with clean egg-normal shading."""
    front = front.weld()
    v = front.v
    e = joints["l-eye"]
    # Relax under-eye orbital creases so painterly shading stays smooth and youthful-adult
    under = np.minimum(
        1.0,
        np.maximum(
            0.0,
            1.0 - np.hypot((np.abs(v[:, 1]) - abs(e[1])) / 0.024, (v[:, 2] - e[2] + 0.022) / 0.012),
        )
        * 2.2,
    )
    front.a[:, :3] = relax(v, front.f, 36, 0.5 * under)

    # Blend smooth ellipsoid normals across cheeks/forehead while keeping crisp nose bridge
    center = np.array([joints["head"][0] - 0.004, 0.0, e[2] - 0.010])
    egg_n = unit((front.v - center) * [1.0 / 0.078**2, 1.0 / 0.064**2, 1.0 / 0.096**2])
    own_n = normals(front.v, front.f)
    nose = np.clip(1.0 - np.hypot(front.v[:, 1] / 0.015, (front.v[:, 2] - e[2] + 0.026) / 0.022), 0.0, 1.0)[:, None]
    keep = ease((front.v[:, 2] - e[2] + 0.084) / 0.020)[:, None]
    blend = (0.84 - 0.30 * nose) * keep
    front.a[:, 3:6] = unit(egg_n * blend + own_n * (1.0 - blend))
    # Fade facial morph targets cleanly before the neck cut so zero seam ever opens
    front.a[:, 10 + len(BONES) :] *= ease((front.v[:, 2] - front.v[:, 2].min() - 0.002) / 0.022)[:, None]
    return front


def face_uv_frame(joints: dict[str, np.ndarray]) -> dict[str, float]:
    """Canonical millimeter face projection anchored strictly to the measured eye line."""
    eye_z = float(joints["l-eye"][2])
    return {
        "W": 164.0,           # mm width
        "H": 180.0,           # mm height
        "z_base": eye_z - 0.098,  # eye sits at +98 mm above z_base (y = -98 in SVG viewBox)
        "E": -98.0,
    }


def face_uv(pts: np.ndarray, joints: dict[str, np.ndarray]) -> np.ndarray:
    f = face_uv_frame(joints)
    u = (pts[:, 1] * 1000.0 + f["W"] * 0.5) / f["W"]
    v = (pts[:, 2] - f["z_base"]) * 1000.0 / f["H"]
    return np.stack([np.clip(u, 0.002, 0.998), np.clip(v, 0.002, 0.998)], axis=1)


def load_human(npz_path: str, skin_hex: str = "#b27048", eye_scale: float = EYE_SCALE) -> tuple[dict, dict[str, np.ndarray]]:
    """Load calibrated MakeHuman base body, record finger joints, and prepare tailored skin mesh."""
    fingers = FINGERS
    raw = np.load(npz_path)
    joints = {str(k): v.astype(float).copy() for k, v in zip(raw["joints"], raw["joint_at"])}
    src_bones = [str(b) for b in raw["bones"]]

    remap = np.zeros((len(src_bones), len(BONES)), dtype=float)
    for i, b in enumerate(src_bones):
        for target_bone, weight in MAKEHUMAN_TO_BONE.get(b, {}).items():
            remap[i, BONES.index(target_bone)] = weight

    parts: dict = {}
    for key in ("body", "lash"):
        V = raw[f"{key}_v"].astype(float)
        W = raw[f"{key}_w"].astype(float)
        W /= W.sum(1, keepdims=True) + 1e-9
        if key == "body":
            # Gentle neutral rest bend (6 deg) so real hands.json finger rigs pose cleanly
            for s, curl_deg in (("l", 6.0), ("r", 6.0)):
                hand = joints[f"{s}-hand"]
                sg = 1.0 if s == "l" else -1.0
                along = unit(joints[f"{s}-finger-3-1"] - hand)
                across = unit(joints[f"{s}-finger-2-1"] - joints[f"{s}-finger-5-1"])
                palm = unit(np.cross(along, across)) * sg
                axis = unit(np.cross(along, palm))
                base = {}
                for f_idx, fname in enumerate(("thumb", "index", "middle", "ring", "pinky"), 1):
                    R, T = np.eye(3), np.zeros(3)
                    for j in (1, 2, 3):
                        ang = math.radians(curl_deg * ((0.35, 0.5, 0.6)[j - 1] if f_idx == 1 else (0.9, 1.25, 1.0)[j - 1]))
                        K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
                        rot = np.eye(3) + math.sin(ang) * K + (1.0 - math.cos(ang)) * (K @ K)
                        origin = joints[f"{s}-finger-{f_idx}-{j}"]
                        T = R @ (origin - rot @ origin) + T
                        R = R @ rot
                        base[src_bones.index(f"{fname}_0{j}_{s}")] = (R.copy(), T.copy())
                out_v = V * (1.0 - W[:, list(base)].sum(1, keepdims=True))
                for b_idx, (R, T) in base.items():
                    out_v += (V @ R.T + T) * W[:, b_idx : b_idx + 1]
                V = out_v
                hand_cols = [
                    i
                    for i, b in enumerate(src_bones)
                    if b.endswith("_" + s) and b.split("_")[0] in ("hand", "thumb", "index", "middle", "ring", "pinky")
                ]
                hand_mask = W[:, hand_cols].sum(1)
                if fingers is not None:
                    for f_idx, fname in enumerate(("thumb", "index", "middle", "ring", "pinky"), 1):
                        for j in (1, 2, 3):
                            origin = joints[f"{s}-finger-{f_idx}-{j}"]
                            R, T = base[src_bones.index(f"{fname}_0{j}_{s}")]
                            knuckle = R @ origin + T
                            fingers[f"{s}{fname}{j}"] = warp_face_subtle(knuckle[None], joints, eye_scale)[0]
                    fingers[f"{s}on"] = {
                        f"{fname}{j}": W[:, src_bones.index(f"{fname}_0{j}_{s}")]
                        for fname in ("thumb", "index", "middle", "ring", "pinky")
                        for j in (1, 2, 3)
                    }
                    fingers[f"{s}all"] = hand_mask
            V = plain_chest(V, raw["body_f"], z_low=float(joints["spine-4"][2]) + 0.04, z_high=float(joints["neck"][2]) - 0.015)

        weights = W @ remap
        weights /= weights.sum(1, keepdims=True) + 1e-9
        Q = warp_face_subtle(V, joints, eye_scale)
        if key == "body" and fingers is not None:
            fingers["at"] = Q
        shapes = np.concatenate(
            [warp_face_subtle(V + raw[f"{key}_{sname}"], joints, eye_scale) - Q for sname in ("blink", "effort", "smile", "awe")],
            axis=1,
        )
        parts[key] = Piece.make(Q, raw[f"{key}_f"], weights, skin_hex, None, shapes)

    eye_l = raw["eyeL_v"].astype(float)
    parts["ball"] = float(np.linalg.norm(eye_l - eye_l.mean(0), axis=1).max())
    parts["eye0"] = eye_l.mean(0)
    parts["teeth_z"] = float(raw["teeth_v"][:, 2].mean())
    return parts, joints
