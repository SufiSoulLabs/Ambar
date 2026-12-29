"""Bespoke held poses, impact reactions, and recorded mocap retargeting config for AMBAR.

Coordinate frame in charkit (Blender +X forward, +Y left, +Z up):
  - `foot_l` / `foot_r`: (x, y, z, toe_up_deg) in rig world space
  - `hand_l` / `hand_r`: (x, y, z) wrist offset from shoulder (scaled by arm_scale)
  - All standing poses enforce grounded masculine martial posture (`carried()`):
    level hips, feet shoulder-width apart, straight back, palms toward thighs when hanging,
    half-closed relaxed hands unless an open palm is the gesture's meaning.
  - Every pose is verified by `touch.py` for 0 mm limb self-intersection.
"""
from __future__ import annotations


def F(x: float, y: float, z: float, toe: float = 0.0) -> tuple[float, float, float, float]:
    return (x, y, z, toe)


FIST = dict(grip_l=0.95, grip_r=0.95)

# ---- 1. Bespoke Held Poses (10 required poses across Kavi & The Storm-Warden)
P: dict[str, dict] = {
    # Kavi idle: calm, grounded martial artist — level hips, shoulder-width feet, straight back,
    # arms relaxed naturally at sides (hanging palms automatically turned toward thighs by solver)
    "idle": dict(
        hip=(0.0, 0.0, -0.004),
        lean=-1,
        curl=-4,
        hips=(0, -8),
        chest=(0, 10),
        head=(2, 6, 0),
        foot_l=F(0.055, 0.088, 0.055, 0),
        foot_r=F(-0.045, -0.088, 0.055, 0),
        hand_l=(0.032, 0.068, -0.155),
        hand_r=(-0.012, -0.068, -0.165),
        elbows=0.45,
        grip_l=0.44,
        grip_r=0.46,
        roll_l=58,
        roll_r=58,
    ),
    # Kavi combat guard: wide athletic martial stance, lead left hand up guarding centerline,
    # rear right fist chambered cleanly clear of ribs
    "combat_guard": dict(
        hang=0,
        hip=(-0.010, 0.0, -0.072),
        lean=10,
        curl=4,
        hips=(0, -20),
        chest=(0, -28),
        head=(-6, 24, 0),
        foot_l=F(0.115, 0.095, 0.055, 0),
        foot_r=F(-0.125, -0.095, 0.055, -8),
        hand_l=(0.140, 0.032, -0.020),
        hand_r=(0.075, -0.072, -0.068),
        elbows=0.40,
        grip_l=0.78,
        grip_r=0.95,
        roll_l=35,
        roll_r=25,
    ),
    # Kavi deflect stance: true Sekiro diagonal forearm parry guard raised across chest/brow
    # showcasing twin bronze bracers, rear right fist coiled tight near ribs ready for counter-strike
    "deflect_stance": dict(
        hang=0,
        hip=(-0.018, 0.0, -0.092),
        lean=12,
        curl=4,
        hips=(0, -24),
        chest=(0, -34),
        head=(-4, 30, 0),
        foot_l=F(0.145, 0.102, 0.055, 0),
        foot_r=F(-0.145, -0.100, 0.055, -10),
        hand_l=(0.142, -0.006, 0.095),
        hand_r=(0.045, -0.092, -0.092),
        elbows=0.58,
        grip_l=0.92,
        grip_r=0.98,
        roll_l=-18,
        roll_r=30,
    ),
    # Kavi wind_glide: balanced chest-lifted monsoon soar — chest opens first, neck neutral (NEVER craned straight up!),
    # arms swept out-and-back catching the wind, legs trailing asymmetrically behind
    "wind_glide": dict(
        hang=0,
        hip=(0.0, 0.0, 0.045),
        lean=44,
        curl=-16,
        hips=(0, 6),
        chest=(0, -4),
        head=(-8, 0, 0),
        foot_r=F(-0.36, -0.068, 0.28, -48),
        foot_l=F(-0.28, 0.072, 0.36, -42),
        hand_r=(-0.070, -0.152, -0.015),
        hand_l=(-0.062, 0.158, -0.005),
        elbows=0.35,
        grip_l=0.18,
        grip_r=0.18,
        roll_l=18,
        roll_r=18,
    ),
    # Kavi fall_dive: true streamlined headfirst-downward aerial dive (pitched past horizontal,
    # head aimed calmly toward landing stone, arms tucked sleekly back along ribs, legs trailing high behind)
    "fall_dive": dict(
        hang=0,
        hip=(0.0, 0.0, 0.10),
        lean=106,
        curl=-6,
        hips=(0, 6),
        chest=(0, -8),
        head=(-28, 0, 0),
        foot_r=F(-0.44, -0.070, 0.62, -60),
        foot_l=F(-0.50, 0.074, 0.72, -66),
        hand_r=(-0.115, -0.102, 0.085),
        hand_l=(-0.100, 0.108, 0.060),
        elbows=0.25,
        grip_l=0.72,
        grip_r=0.72,
        roll_l=20,
        roll_r=20,
    ),
    # Kavi bell_palm: grounded deep lunge thrusting open right palm squarely into the Great Bronze Bell,
    # left fist chambered cleanly back at waist, one long heroic line from rear heel to right palm!
    "bell_palm": dict(
        hang=0,
        hip=(0.025, 0.0, -0.115),
        lean=18,
        curl=-4,
        hips=(0, 22),
        chest=(0, 34),
        head=(-14, -28, 0),
        foot_l=F(0.185, 0.095, 0.055, 0),
        foot_r=F(-0.195, -0.090, 0.075, -24),
        hand_r=(0.175, -0.022, 0.025),
        hand_l=(-0.085, 0.095, -0.095),
        elbows=0.35,
        grip_r=0.04,
        grip_l=0.90,
        roll_r=95,
        roll_l=20,
    ),
    # Kavi kneel_dawn: serene grounded dawn pose on left knee with right knee raised, straight noble spine,
    # right forearm resting calmly across/near his raised right knee, left hand relaxed low beside hip/stone
    # (natural front/3/4 silhouette for Title C, ZERO scarecrow splay, 0 mm overlap in touch.py!)
    "kneel_dawn": dict(
        hang=0,
        hip=(-0.022, 0.0, -0.222),
        lean=7,
        curl=3,
        hips=(0, -6),
        chest=(0, -8),
        head=(-12, 6, 0),
        foot_r=F(0.155, -0.098, 0.055, 0),
        foot_l=F(-0.255, 0.094, 0.070, -58),
        hand_r=(0.128, 0.004, -0.058),
        hand_l=(-0.010, 0.040, -0.158),
        elbows=0.36,
        knees=0.85,
        knee_l=-0.55,
        knee_r=0.65,
        grip_l=0.32,
        grip_r=0.26,
        roll_l=54,
        roll_r=36,
    ),
    # Storm-Warden idle: commanding, unhurried 1.0x rival bearing — upright wide stance,
    # chin subtly down behind bronze mask, left hand poised clear behind waist, right arm hanging steady
    "warden_idle": dict(
        hang=0,
        hip=(-0.004, 0.0, -0.004),
        lean=-2,
        curl=-5,
        hips=(0, 10),
        chest=(0, -10),
        head=(8, -6, 0),
        foot_l=F(-0.040, 0.092, 0.055, 0),
        foot_r=F(0.060, -0.092, 0.055, 0),
        hand_l=(-0.095, 0.082, -0.125),
        hand_r=(0.018, -0.072, -0.165),
        elbows=0.55,
        grip_l=0.68,
        grip_r=0.58,
        roll_l=-35,
        roll_r=60,
    ),
    # Storm-Warden warn: lethal asymmetric martial coil (NO scarecrow twinning!) — sunk into front knee,
    # lead open left hand measuring calmly forward, rear right fist coiled tight by hip ready to strike
    "warden_warn": dict(
        hang=0,
        hip=(0.015, 0.0, -0.102),
        lean=14,
        curl=2,
        hips=(0, -24),
        chest=(0, -42),
        head=(2, 36, 0),
        foot_l=F(0.165, 0.105, 0.055, 0),
        foot_r=F(-0.180, -0.095, 0.068, -18),
        hand_l=(0.168, 0.022, -0.005),
        hand_r=(-0.068, -0.098, -0.118),
        elbows=0.38,
        grip_l=0.14,
        grip_r=0.98,
        roll_l=85,
        roll_r=18,
    ),
    # Storm-Warden stagger: grounded asymmetric trunk recoil after player deflect (NO scarecrow arms, ZERO collar clipping!)
    "warden_stagger": dict(
        hang=0,
        hip=(-0.045, 0.0, -0.090),
        lean=-10,
        curl=-4,
        hips=(0, 12),
        chest=(0, 22),
        head=(-10, -14, 2),
        foot_l=F(0.125, 0.105, 0.055, 0),
        foot_r=F(-0.145, -0.105, 0.055, -10),
        hand_l=(0.125, 0.068, -0.072),
        hand_r=(-0.112, -0.118, -0.122),
        elbows=0.42,
        grip_l=0.52,
        grip_r=0.28,
        roll_l=30,
        roll_r=65,
    ),
}

# ---- 2. Three-Direction Combat Hit Reactions (frame 0 ALREADY bent for hitstop freeze frames!)
HIT_FOLD = (
    dict(
        hang=0,
        hip=(-0.045, 0.0, 0.010),
        lean=18,
        curl=36,
        hips=(0, -8),
        chest=(0, -18),
        head=(-4, 12, 6),
        foot_r=F(0.105, -0.085, 0.075, -10),
        foot_l=F(0.045, 0.088, 0.065, -14),
        hand_r=(0.115, -0.092, -0.055),
        hand_l=(0.105, 0.095, -0.035),
        elbows=0.65,
        grip_l=0.20,
        grip_r=0.20,
        roll_l=10,
        roll_r=10,
    ),
    dict(
        hang=0,
        hip=(-0.020, 0.0, 0.015),
        lean=-18,
        curl=-8,
        hips=(0, 8),
        chest=(0, 18),
        head=(-18, -12, -6),
        foot_r=F(0.135, -0.088, 0.095, -18),
        foot_l=F(-0.025, 0.092, 0.055, -24),
        hand_r=(0.050, -0.135, 0.015),
        hand_l=(-0.025, 0.142, -0.045),
        elbows=0.60,
        grip_l=0.25,
        grip_r=0.25,
        roll_l=10,
        roll_r=10,
    ),
)

HIT_WHIP = (
    dict(
        hang=0,
        hip=(-0.010, 0.015, 0.005),
        lean=6,
        curl=4,
        hips=(0, -26),
        chest=(-8, -56),
        head=(-6, -52, -18),
        foot_r=F(-0.095, -0.088, 0.065, -20),
        foot_l=F(0.085, 0.092, 0.065, -10),
        hand_r=(-0.075, -0.132, -0.055),
        hand_l=(0.105, 0.085, -0.045),
        elbows=0.65,
        grip_l=0.30,
        grip_r=0.20,
        roll_l=10,
        roll_r=10,
    ),
    dict(
        hang=0,
        hip=(-0.020, 0.020, 0.005),
        lean=18,
        curl=14,
        hips=(0, -38),
        chest=(-8, -72),
        head=(10, -36, -20),
        foot_r=F(-0.135, -0.088, 0.075, -28),
        foot_l=F(0.095, 0.092, 0.075, -16),
        hand_r=(-0.115, -0.115, -0.030),
        hand_l=(0.065, 0.088, -0.115),
        elbows=0.65,
        grip_l=0.38,
        grip_r=0.30,
        roll_l=10,
        roll_r=10,
    ),
)

HIT_LIFTED = (
    dict(
        hang=0,
        hip=(-0.010, 0.0, 0.055),
        lean=-10,
        curl=-22,
        hips=(0, 8),
        chest=(-4, -12),
        head=(-40, 8, 4),
        foot_r=F(-0.035, -0.078, 0.060, -56),
        foot_l=F(-0.095, 0.082, 0.095, -54),
        hand_r=(0.005, -0.125, -0.115),
        hand_l=(0.025, 0.120, -0.125),
        elbows=0.45,
        grip_l=0.22,
        grip_r=0.22,
        roll_l=30,
        roll_r=30,
    ),
    dict(
        hang=0,
        hip=(-0.030, 0.0, 0.055),
        lean=-24,
        curl=-18,
        hips=(0, 10),
        chest=(-6, -16),
        head=(-36, 10, 6),
        foot_r=F(0.105, -0.085, 0.125, -36),
        foot_l=F(0.015, 0.088, 0.075, -52),
        hand_r=(0.055, -0.135, 0.035),
        hand_l=(0.035, 0.140, 0.015),
        elbows=0.45,
        grip_l=0.22,
        grip_r=0.22,
        roll_l=10,
        roll_r=10,
    ),
)

TAKEN = {"hit": HIT_FOLD, "whip": HIT_WHIP, "lifted": HIT_LIFTED}

AIR_POSES = {"wind_glide", "fall_dive"}
OPEN_HAND_POSES = {"wind_glide", "bell_palm", "kneel_dawn", "warden_warn", "warden_stagger"}


def enforce_masculine_bearing(name: str, pose: dict) -> dict:
    """Enforce level hips, shoulder-width stance, straight back (anti-catwalk / anti-feminine hip tilt)."""
    up = name in AIR_POSES
    k = dict(pose)
    wide = 0.062 if up else 0.085
    k["hip"] = (k["hip"][0], k["hip"][1] * 0.25, k["hip"][2])
    k["hips"] = (0.0, k["hips"][1])
    k["chest"] = (k["chest"][0] * 0.25, k["chest"][1])
    k["head"] = (k["head"][0], k["head"][1], k["head"][2] * 0.35)
    for fk, sign in (("foot_l", 1.0), ("foot_r", -1.0)):
        x, y, z, toe = k[fk]
        k[fk] = (x, sign * max(abs(y), wide), z, toe)
    if name not in OPEN_HAND_POSES:
        for gk in ("grip_l", "grip_r"):
            if gk in k:
                k[gk] = max(k[gk], 0.42)
    return k


for _n in list(P):
    if _n not in {"kneel_dawn"}:
        P[_n] = enforce_masculine_bearing(_n, P[_n])


def pose_keys(name: str) -> tuple[dict[int, dict], int, bool]:
    """Return (keyframes_dict, length_frames, is_loop) at 24 fps for any bespoke pose or hit reaction."""
    if name in TAKEN:
        a, b = TAKEN[name]
        rec = {
            **b,
            "lean": b["lean"] * 0.5,
            "curl": 6,
            "head": (4, b["head"][1] * 0.4, 0),
        }
        return {0: a, 3: a, 9: b, 20: rec}, 20, False

    k = P[name]
    if name in ("idle", "warden_idle"):
        breath = {
            **k,
            "curl": k["curl"] - 2.5,
            "shoulder_l": (0, 2.5),
            "shoulder_r": (0, 2.5),
            "head": (k["head"][0] + 1.5, k["head"][1], k["head"][2]),
        }
        return {0: k, 32: breath, 72: k}, 72, True

    if name in AIR_POSES:
        def shift(v, dx, dy, dz, dt=None):
            if dt is not None:
                return (v[0] + dx, v[1] + dy, v[2] + dz, v[3] + dt)
            return (v[0] + dx, v[1] + dy, v[2] + dz)

        sway = {
            **k,
            "curl": k["curl"] + 2.5,
            "hand_r": shift(k["hand_r"], 0.007, -0.005, 0.012),
            "hand_l": shift(k["hand_l"], -0.005, 0.005, -0.010),
            "foot_l": shift(k["foot_l"], -0.008, 0.0, 0.014, -3),
            "foot_r": shift(k["foot_r"], 0.006, 0.0, -0.012, 3),
        }
        return {0: k, 12: sway, 24: k}, 24, True

    if name == "warden_warn":
        coil = {**k, "hip": (k["hip"][0] - 0.008, 0.0, k["hip"][2] - 0.010), "chest": (0, k["chest"][1] - 4)}
        return {0: k, 14: coil, 28: k}, 28, True

    if name == "warden_stagger":
        sway = {**k, "lean": k["lean"] - 3, "chest": (0, k["chest"][1] + 5)}
        return {0: k, 14: sway, 28: k}, 28, True

    if name == "bell_palm":
        # Hold the majestic open-palm strike steady with a tiny resonant follow-through breath
        press = {**k, "hip": (k["hip"][0] + 0.008, 0.0, k["hip"][2] - 0.006), "hand_r": (k["hand_r"][0] + 0.008, k["hand_r"][1], k["hand_r"][2])}
        return {0: k, 12: press, 24: k}, 24, True

    return {0: k, 16: {**k, "curl": k.get("curl", 0) + 2.0}, 32: k}, 32, True


# ---- 3. Recorded Athletic & Parkour Clips (from vesper/library/motion/ fights.json & parkour.json)
# Grounded strikes end in G and pin lowest foot firmly on floor (stand=1).
# Elbows pushed slightly outward where athletic build is broader than CMU actor so 0 mm overlap holds!
RECORDED_FIGHTS: dict[str, dict] = {
    "crossG": dict(of="cross", grip=1.0, rise=1.0, stand=1, bend=12, apart=6, lean=8, arms=6),
    "hookG": dict(of="hook", grip=1.0, rise=1.0, stand=1, bend=12, apart=6, lean=5, arms=8),
    "upperG": dict(of="upper", grip=1.0, rise=1.0, stand=1, bend=10, apart=6, arms=8),
    "roundG": dict(of="round", grip=1.0, rise=1.0, stand=1, arms=12),
    "sideG": dict(of="side", grip=1.0, rise=1.0, stand=1, arms=10),
    "blockG": dict(of="block", grip=1.0, rise=1.0, stand=1, bend=12, apart=6, arms=16),
    "flying_kick": dict(of="kick", grip=0.95, rise=0.45, arms=10),
    "heel": dict(of="heel", grip=0.95, rise=0.45, arms=24),
    "scythe": dict(of="scythe", grip=0.95, rise=0.45, arms=10),
    "guard": dict(of="guard", grip=1.0, rise=1.0, stand=1, bend=18, apart=7, arms=10),
    "getup": dict(of="getup", grip=0.60, rise=1.0, stand=1, arms=10),
    "swing": dict(of="swing", grip=1.0, rise=1.0, stand=1, bend=6, apart=9, arms=10),
    "swung": dict(of="swung", grip=0.40, rise=1.0, arms=12),
}

RECORDED_PARKOUR: dict[str, dict] = {
    "hand": dict(of="hand", grip=0.12, rise=0.0, arms=10),      # 1-hand vault
    "kong": dict(of="kong", grip=0.12, rise=0.0, arms=14),     # 2-hand vault
    "legs": dict(of="legs", grip=0.12, rise=0.0, arms=10),      # legs-first vault
    "dive": dict(of="dive", grip=0.20, rise=1.0, sink=1, arms=12),  # dive-roll
    "off": dict(of="off", grip=0.55, rise=0.0, arms=10),       # wall backflip
    "bound": dict(of="bound", grip=0.70, rise=0.0, arms=8),    # running leap (left)
    "boundR": dict(of="boundR", grip=0.70, rise=0.0, arms=8),  # running leap (right)
    "turn": dict(of="turn", grip=0.60, rise=0.0, arms=14),     # side-flip dodge
    "front": dict(of="front", grip=0.70, rise=0.0, arms=26),   # front flip
    "back": dict(of="back", grip=0.60, rise=0.0, arms=12),     # back flip
}

# Universal Animation Library 1 & 2 clips (Quaternius CC0)
# Walk uses Walk_Loop + 5 deg outward leg separation (NEVER Walk_Formal_Loop!)
UNIVERSAL_CLIPS = {
    0: {
        "walk": ("Walk_Loop", 0.45, 5.0, 1.0),
        "jog": ("Jog_Fwd_Loop", 0.64, 3.5, 1.0),
        "sprint": ("Sprint_Loop", 0.74, 2.5, 1.0),
        "roll": ("Roll", 0.80, 0.0, 1.0),
        "hit_chest": ("Hit_Chest", 0.35, 3.0, 1.0),
        "hit_head": ("Hit_Head", 0.35, 3.0, 1.0),
    },
    1: {
        "jump": ("NinjaJump_Start", 0.70, 0.0, 1.0),
        "jump_air": ("NinjaJump_Idle_Loop", 0.55, 0.0, 1.0),
        "jump_land": ("NinjaJump_Land", 0.65, 3.0, 1.0),
        "slide": ("Slide_Loop", 0.60, 0.0, 1.0),
        "ledge_climb": ("ClimbUp_1m_RM", 0.85, 0.0, 0.0),
        "hit_knockback": ("Hit_Knockback", 0.35, 3.0, 0.15),
        "stagger": ("Idle_Shield_Break", 0.45, 5.0, 1.0),
    },
}

# Subset of clips baked onto The Storm-Warden (keeps warden-data.js lean while supporting all boss/enemy moves!)
WARDEN_BESPOKE = {"warden_idle", "warden_warn", "warden_stagger", "kneel_dawn", "idle", "hit", "whip", "lifted"}
WARDEN_FIGHTS = set(RECORDED_FIGHTS.keys())
WARDEN_PARKOUR = {"dive", "turn", "back", "bound"}
WARDEN_UNIVERSAL = {"walk", "jog", "sprint", "jump", "jump_air", "jump_land", "hit_chest", "hit_head", "hit_knockback", "stagger"}
